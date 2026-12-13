import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/axios';
import MatchView from '../components/game/MatchView';
import Leaderboard, { Avatar, TierBadge } from '../components/game/Leaderboard';
import IdentityGate from '../components/game/IdentityGate';
import ShopPanel from '../components/game/ShopPanel';
import GameNav from '../components/game/GameNav';
import { getGuest, registerGuest, guestHeaders } from '../game/guest';
import { BOT_LEVELS, BOT_DAILY_CAP } from '../game/ai';
import { FORMATS } from '../game/physics';
import { connectGame, closeGame } from '../game/net';
import { tierOf } from '../game/ranks';

const STATUS_LABEL = { idle: 'Sẵn sàng', queue: 'Đang tìm trận', match: 'Đang thi đấu', bot: 'Đang đấu máy', room: 'Đang chờ trong phòng' };
const roomLink = (code) => `${window.location.origin}/game?room=${code}`;

export default function GamePage() {
  const { user, isAuthenticated } = useAuth();
  const isMember = isAuthenticated && user?.role === 'user';
  // Not logged in as a member? Then the visitor plays as a guest under a chosen name.
  const [guest, setGuest] = useState(getGuest);
  const guestPlayer = isMember ? null : guest;
  const hasPlayer = isMember || !!guestPlayer;
  const [gate, setGate] = useState(null); // { pending?: () => void, rename?: boolean }

  const [active, setActive] = useState(null);
  const [format, setFormat] = useState('quick');
  const [profile, setProfile] = useState(null);
  const [myRank, setMyRank] = useState(null);
  const [recent, setRecent] = useState([]);
  const [board, setBoard] = useState([]);
  const [records, setRecords] = useState({});
  const [lobby, setLobby] = useState({ players: [], queue: 0, matches: 0 });
  const [conn, setConn] = useState(hasPlayer ? 'connecting' : 'off');
  const [connError, setConnError] = useState(null);
  const [searching, setSearching] = useState(null);
  const [searchSecs, setSearchSecs] = useState(0);
  const [incoming, setIncoming] = useState(null);
  const [outgoing, setOutgoing] = useState(null);
  const [challengeTarget, setChallengeTarget] = useState(null);
  const [challengeRanked, setChallengeRanked] = useState(true);
  const socketRef = useRef(null);
  const [clubNames, setClubNames] = useState([]);
  // Private rooms: the one I host, the code box, and a code that came in through a /game?room= link.
  const [room, setRoom] = useState(null);
  const [roomCode, setRoomCode] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingRoom, setPendingRoom] = useState(() => (searchParams.get('room') || '').toUpperCase() || null);
  const [nickOpen, setNickOpen] = useState(false);
  // Shop: catalog for everyone, plus coins / owned / equipped for the current player.
  const [shop, setShop] = useState(null);
  const [inviteFilter, setInviteFilter] = useState('');
  useEffect(() => {
    api
      .get('/members')
      .then((r) => setClubNames((r.data.data || []).filter((m) => typeof m.name === 'string' && m.name.trim()).map((m) => ({ id: String(m._id || m.id || ''), name: m.name, avatarUrl: m.avatarUrl }))))
      .catch(() => {});
  }, []);

  // Default pick for "play the bot while you wait": the highest level already beaten, at least 2.
  const comfyLevel = Math.max(2, ...(profile?.botWins || []).map((w, i) => (w > 0 ? i + 1 : 0)));

  const loadBoard = useCallback(() => {
    api
      .get('/game/leaderboard')
      .then((r) => {
        setBoard(r.data.data || []);
        setRecords(r.data.records || {});
      })
      .catch(() => {});
  }, []);

  const loadMe = useCallback(() => {
    if (!hasPlayer) return;
    api
      .get('/game/me', { headers: guestHeaders(guestPlayer) })
      .then((r) => {
        setProfile(r.data.profile);
        setMyRank(r.data.rank);
        setRecent(r.data.recent || []);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPlayer, guestPlayer?.token]);

  const loadShop = useCallback(() => {
    api
      .get('/game/shop', { headers: guestHeaders(guestPlayer) })
      .then((r) => setShop(r.data))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPlayer, guestPlayer?.token]);

  useEffect(() => {
    loadBoard();
    loadMe();
    loadShop();
  }, [loadBoard, loadMe, loadShop]);

  const catalog = useMemo(() => new Map((shop?.items || []).map((it) => [it.id, it])), [shop?.items]);
  // Summed, capped bonuses of what the player wears (the server uses the same caps).
  const gearStats = useMemo(() => {
    const total = { power: 0, control: 0, speed: 0, endurance: 0 };
    for (const id of Object.values(shop?.equipped || {})) {
      for (const [k, v] of Object.entries(catalog.get(id)?.stats || {})) total[k] = (total[k] || 0) + v;
    }
    for (const k of Object.keys(total)) total[k] = Math.min(shop?.caps?.[k] ?? 0, total[k]);
    return total;
  }, [shop?.equipped, shop?.caps, catalog]);
  const setCoins = (c) => setShop((cur) => (cur ? { ...cur, coins: c } : cur));
  const buyItem = async (itemId) => {
    const r = await api.post('/game/shop/buy', { itemId }, { headers: guestHeaders(guestPlayer) });
    setShop((cur) => ({ ...cur, coins: r.data.coins, owned: r.data.owned, equipped: r.data.equipped }));
    socketRef.current?.emit('me:refresh'); // the lobby and opponents see the new gear
  };
  const equipItem = async (itemId) => {
    const r = await api.post('/game/shop/equip', { itemId }, { headers: guestHeaders(guestPlayer) });
    setShop((cur) => ({ ...cur, equipped: r.data.equipped }));
    socketRef.current?.emit('me:refresh');
  };

  // ---- realtime lobby
  useEffect(() => {
    if (!hasPlayer) {
      setConn('off');
      return undefined;
    }
    const socket = connectGame(guestPlayer?.token);
    if (!socket) return undefined;
    socketRef.current = socket;
    setConn(socket.connected ? 'on' : 'connecting');

    let replaced = false;
    const on = {
      connect: () => {
        replaced = false;
        setConn('on');
        setConnError(null);
      },
      disconnect: (reason) => {
        if (!replaced && reason !== 'io server disconnect') {
          setConn('connecting');
        }
        setRoom(null); // the server closes the room with the connection
        setSearching(null); // the server drops the queue entry with the connection
        setOutgoing(null);
        setIncoming(null);
      },
      connect_error: (err) => {
        setConn('error');
        setConnError(err?.message === 'AUTH_REQUIRED' ? (guestPlayer ? 'Hồ sơ khách không còn hợp lệ, hãy đổi tên để tạo lại.' : 'Phiên đăng nhập hết hạn, hãy đăng nhập lại.') : 'Không kết nối được máy chủ game. Đang thử lại…');
      },
      lobby: (d) => setLobby(d),
      'session:replaced': () => {
        replaced = true;
        toast.error('Bạn vừa mở game ở tab khác.');
        setConn('error');
        setConnError('Phiên chơi đã chuyển sang tab khác.');
      },
      'room:closed': (d) => {
        setRoom(null);
        if (d?.reason === 'expired') toast('Phòng đã hết hạn sau 15 phút', { icon: '⌛' });
      },
      'match:start': (start) => {
        setRoom(null);
        setSearching(null);
        setOutgoing(null);
        setIncoming(null);
        setChallengeTarget(null);
        const opp = start.players[1 - start.you];
        setActive({ mode: 'online', key: `${start.id}-${Date.now()}`, online: { socket, start }, opponent: { name: opp.name, avatarUrl: opp.avatarUrl, rating: opp.rating } });
      },
      'invite:received': (inv) => {
        setIncoming({ ...inv, until: Date.now() + inv.ttl });
        try {
          navigator.vibrate?.(120);
        } catch {
          /* optional */
        }
      },
      'invite:closed': (d) => {
        setIncoming((cur) => (cur && cur.id === d.id ? null : cur));
        setOutgoing((cur) => {
          if (cur && cur.id === d.id) {
            if (d.reason === 'declined') toast(`${d.by || 'Đối thủ'} đã từ chối lời thách đấu`, { icon: '🙅' });
            else if (d.reason === 'expired') toast('Lời thách đấu đã hết hạn', { icon: '⌛' });
            return null;
          }
          return cur;
        });
      },
    };
    Object.entries(on).forEach(([ev, fn]) => socket.on(ev, fn));
    return () => {
      Object.entries(on).forEach(([ev, fn]) => socket.off(ev, fn));
      closeGame();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPlayer, guestPlayer?.token]);

  useEffect(() => {
    if (!searching) return undefined;
    const t = setInterval(() => setSearchSecs(Math.floor((Date.now() - searching) / 1000)), 500);
    return () => clearInterval(t);
  }, [searching]);

  const [, force] = useState(0);
  useEffect(() => {
    if (!incoming && !outgoing) return undefined;
    const t = setInterval(() => force((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [incoming, outgoing]);

  // Opened through a room link: join once connected (after picking a name if needed).
  useEffect(() => {
    if (!pendingRoom) return;
    if (!hasPlayer) {
      setGate((g) => g || {});
      return;
    }
    if (conn !== 'on') return;
    joinRoom(pendingRoom);
    setPendingRoom(null);
    searchParams.delete('room');
    setSearchParams(searchParams, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRoom, hasPlayer, conn]);

  const myId = isMember ? String(user?.id || user?._id || '') : guestPlayer?.id || '';
  const others = useMemo(() => lobby.players.filter((p) => p.userId !== myId), [lobby, myId]);
  const coinsNow = shop?.coins;
  const onlineCount = lobby.players.length;
  const navItems = useMemo(() => [
    { id: 'overview', icon: '🏟️', label: 'Tổng quan' },
    { id: 'bots', icon: '/game/icon-bot.png', label: 'Đấu với máy' },
    { id: 'online', icon: '/game/icon-online.png', label: 'Đấu online', badge: onlineCount ? `${onlineCount}` : null, badgeClass: 'bg-primary/20 text-primary' },
    { id: 'shop', icon: '🛍️', label: 'Cửa hàng', badge: coinsNow != null ? `${coinsNow} xu` : 'MỚI', badgeClass: 'bg-yellow-400/20 text-yellow-500' },
    { id: 'leaderboard', icon: '🏆', label: 'Bảng xếp hạng' },
    { id: 'recent', icon: '/game/icon-history.png', label: 'Trận gần đây' },
  ], [coinsNow, onlineCount]);

  // Let the lobby know while this member is busy with a bot match.
  const botBusy = active?.mode === 'bot';
  useEffect(() => {
    if (conn === 'on') socketRef.current?.emit('presence', { busy: botBusy });
  }, [botBusy, conn]);

  // ---- actions
  // The bot is either the level's joke name or a club member's name with " bot" added.
  // Member names are used exactly as stored: never re-spelled or given extra diacritics.
  const pickBot = (lvl) => {
    const pool = clubNames.filter((m) => m.name !== user?.name);
    if (pool.length && Math.random() < 0.65) {
      const m = pool[Math.floor(Math.random() * pool.length)];
      return { name: `${m.name} bot`, avatarUrl: m.avatarUrl };
    }
    const names = BOT_LEVELS[lvl - 1].bots;
    return { name: names[Math.floor(Math.random() * names.length)] };
  };
  const startBot = (lvl) => {
    if (searching) {
      socketRef.current?.emit('queue:leave');
      setSearching(null);
    }
    if (room) {
      socketRef.current?.emit('room:close');
      setRoom(null);
    }
    if (outgoing) {
      socketRef.current?.emit('invite:cancel', { id: outgoing.id });
      setOutgoing(null);
    }
    setActive({ mode: 'bot', level: lvl, format, key: `bot-${lvl}-${Date.now()}`, opponent: pickBot(lvl) });
  };

  // Anyone can open the hub; playing needs an identity (account or a name).
  const requirePlayer = (fn) => {
    if (hasPlayer) fn();
    else setGate({ pending: fn });
  };
  const playBot = (lvl) => requirePlayer(() => startBot(lvl));

  const submitGuest = async (name) => {
    const g = await registerGuest(name);
    const pending = gate?.pending;
    setGuest(g);
    setGate(null);
    toast.success(`Chào ${g.name}! Thành tích của bạn sẽ được lưu.`);
    if (pending) pending();
  };

  const findMatch = () => {
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('queue:join', {}, (r) => {
      if (r?.ok) {
        setSearching(Date.now());
        setSearchSecs(0);
      } else toast.error('Bạn đang bận, không thể tìm trận');
    });
  };

  const cancelFind = () => {
    socketRef.current?.emit('queue:leave');
    setSearching(null);
  };

  const sendChallenge = () => {
    const s = socketRef.current;
    const target = challengeTarget;
    if (!s || !target) return;
    s.emit('invite:send', { to: target.userId, format, ranked: challengeRanked }, (r) => {
      if (!r?.ok) {
        toast.error(r?.message || 'Không gửi được lời mời');
        return;
      }
      setOutgoing({ id: r.id, to: target, until: Date.now() + r.ttl });
      setChallengeTarget(null);
    });
  };

  const createRoom = () => {
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('room:create', { format, ranked: false }, (r) => {
      if (!r?.ok) return toast.error(r?.message || 'Không tạo được phòng');
      setRoom({ code: r.code, format: r.format });
    });
  };
  const closeRoom = () => {
    socketRef.current?.emit('room:close');
    setRoom(null);
  };
  const joinRoom = (code) => {
    const c = String(code || '').trim().toUpperCase();
    if (c.length < 4) return toast.error('Nhập mã phòng gồm 5 ký tự');
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('room:join', { code: c }, (r) => {
      if (!r?.ok) toast.error(r?.message || 'Không vào được phòng');
    });
  };
  // Copy (or share on phones) a room link; creates the room first if needed.
  const shareRoom = async (to) => {
    const send = async (code) => {
      const text = `${to ? `${to}, ` : ''}vào đánh cầu với mình nhé! Mã phòng: ${code}`;
      const url = roomLink(code);
      try {
        if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Đấu cầu 3D', text, url });
        else {
          await navigator.clipboard.writeText(`${text}\n${url}`);
          toast.success('Đã chép link phòng, gửi qua Zalo/Messenger nhé');
        }
      } catch {
        /* share sheet closed */
      }
    };
    if (room) return send(room.code);
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('room:create', { format, ranked: false }, (r) => {
      if (!r?.ok) return toast.error(r?.message || 'Không tạo được phòng');
      setRoom({ code: r.code, format: r.format });
      send(r.code);
    });
  };

  const saveNickname = async (nickname) => {
    await api.post('/game/nickname', { nickname });
    setNickOpen(false);
    socketRef.current?.emit('me:refresh');
    loadMe();
    loadBoard();
    toast.success(nickname ? `Biệt danh mới: ${nickname}` : 'Đã bỏ biệt danh');
  };

  const respond = (accept) => {
    if (!incoming) return;
    socketRef.current?.emit('invite:respond', { id: incoming.id, accept });
    setIncoming(null);
  };

  const exitMatch = () => {
    setActive(null);
    loadMe();
    loadBoard();
    loadShop();
  };

  const me = guestPlayer ? { name: guestPlayer.name, avatarUrl: '', rating: profile?.rating } : { name: profile?.nickname || user?.name || user?.username || 'Bạn', avatarUrl: user?.avatarUrl, rating: profile?.rating };
  // Club members to invite: online ones can be challenged right away, the rest get a room link.
  const onlineById = new Map(others.map((p) => [p.userId, p]));
  const invitees = clubNames
    .filter((m) => m.id && m.id !== myId)
    .filter((m) => !inviteFilter.trim() || m.name.toLowerCase().includes(inviteFilter.trim().toLowerCase()))
    .sort((a, b) => Number(onlineById.has(b.id)) - Number(onlineById.has(a.id)) || a.name.localeCompare(b.name, 'vi'));
  const tier = tierOf(profile?.rating ?? 1000);

  if (active) {
    return (
      <MatchView
        key={active.key}
        mode={active.mode}
        level={active.level}
        format={active.format}
        me={me}
        opponent={active.opponent}
        online={active.online}
        loggedIn={hasPlayer}
        guestToken={guestPlayer?.token}
        gear={shop?.equipped ? { stats: gearStats, ids: shop.equipped } : null}
        catalog={catalog}
        caps={shop?.caps}
        rewards={shop ? { botCoins: shop.botCoins, onlineCoins: shop.onlineCoins } : null}
        coins={shop?.coins ?? 0}
        revivePrice={shop?.revivePrice ?? 120}
        onCoins={setCoins}
        onExit={exitMatch}
        onPlayAgain={(lvl) => {
          loadMe();
          playBot(lvl);
        }}
      />
    );
  }

  return (
    <div className="w-full lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-6">
      <GameNav items={navItems} />
      <div className="min-w-0">
      {/* Hero */}
      <section id="overview" className="scroll-mt-[130px] lg:scroll-mt-[92px] relative overflow-hidden rounded-3xl border border-border-color mb-6" style={{ background: 'radial-gradient(120% 140% at 0% 0%, rgba(16,185,129,0.28), transparent 55%), radial-gradient(90% 120% at 100% 100%, rgba(255,122,69,0.22), transparent 60%), var(--bg-card)' }}>
        <div className="px-5 sm:px-8 py-7 sm:py-9 flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-bold tracking-[0.24em] text-primary mb-2">SATURDAY ARENA · LIVE</div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-main tracking-tight leading-[1.05]">
              Đấu trường cầu lông
            </h1>
            <p className="mt-3 text-muted max-w-xl text-[15px]">
              Đập cầu 350 km/h, bỏ nhỏ sát lưới, Hawk-Eye soi từng mm. Chọn 1 trong 5 cấp máy, tạo phòng mời bạn bè, hoặc thách đấu thành viên CLB đang online để giành hạng.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 font-semibold text-primary">
                <span className="w-2 h-2 rounded-full bg-primary animate-pulse" /> {lobby.players.length} người online
              </span>
              {lobby.matches > 0 && <span className="rounded-full bg-surface px-3 py-1 font-semibold text-main">⚔️ {lobby.matches} trận đang diễn ra</span>}
              {records.smash && (
                <span className="rounded-full bg-surface px-3 py-1 font-semibold text-main">
                  ⚡ Kỷ lục đập: <b className="text-warn">{records.smash.kmh} km/h</b> · {records.smash.name}
                </span>
              )}
            </div>
          </div>

          {hasPlayer ? (
            <div className="glass-card p-5 w-full lg:w-[340px] shrink-0">
              <div className="flex items-center gap-3">
                <Avatar src={user?.avatarUrl} name={me.name} size={48} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="font-bold text-main break-words leading-snug">{me.name}</div>
                    {isMember && (
                      <button onClick={() => setNickOpen(true)} className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/10 cursor-pointer" title="Đặt biệt danh trong game">
                        ✏️ {profile?.nickname ? 'Sửa' : 'Biệt danh'}
                      </button>
                    )}
                  </div>
                  {isMember && profile?.nickname && <div className="text-[11px] text-muted break-words leading-snug">{user?.name}</div>}
                  <div className="flex items-center gap-2 mt-0.5">
                    <TierBadge rating={profile?.rating ?? 1000} />
                    <span className="font-mono text-sm text-main font-bold">{profile?.rating ?? 1000}</span>
                  </div>
                </div>
                {myRank && <div className="ml-auto text-right"><div className="text-[10px] text-muted font-bold">HẠNG</div><div className="font-display text-2xl font-extrabold text-main">#{myRank}</div></div>}
              </div>
              <div className="mt-4">
                <div className="flex justify-between text-[11px] text-muted mb-1">
                  <span>{tier.name}</span>
                  <span>{tier.next ? `còn ${tier.toNext} điểm lên ${tier.next.name}` : 'Đỉnh cao!'}</span>
                </div>
                <div className="h-2 rounded-full bg-surface overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${tier.progress * 100}%`, background: tier.color }} />
                </div>
              </div>
              {shop?.coins != null && (
                <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2">
                  <span className="text-[11px] font-bold tracking-[0.12em] text-muted">TIỀN THƯỞNG</span>
                  <span className="font-mono font-extrabold text-amber-500 dark:text-amber-300">💰 {shop.coins.toLocaleString('vi-VN')} xu</span>
                </div>
              )}
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-surface py-2">
                  <div className="font-mono font-bold text-main">{profile?.wins ?? 0}-{profile?.losses ?? 0}</div>
                  <div className="text-[10px] text-muted font-semibold">THẮNG-THUA</div>
                </div>
                <div className="rounded-xl bg-surface py-2">
                  <div className="font-mono font-bold text-main">{profile?.streak ? `🔥${profile.streak}` : '0'}</div>
                  <div className="text-[10px] text-muted font-semibold">CHUỖI THẮNG</div>
                </div>
                <div className="rounded-xl bg-surface py-2">
                  <div className="font-mono font-bold text-main">{profile?.maxSmash || '–'}</div>
                  <div className="text-[10px] text-muted font-semibold">ĐẬP KM/H</div>
                </div>
              </div>
              {guestPlayer && (
                <div className="mt-4 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-muted leading-relaxed">
                  Bạn đang chơi với tên <b className="text-main">{guestPlayer.name}</b> (khách). Thành tích vẫn được lưu; <b className="text-primary">đăng nhập</b> để gắn với tài khoản CLB và không lo mất khi đổi máy.
                  <div className="mt-2 flex gap-2">
                    <Link to="/login" className="btn-primary px-3 py-1.5 text-xs">Đăng nhập</Link>
                    <button onClick={() => setGate({ rename: true })} className="btn-secondary px-3 py-1.5 text-xs cursor-pointer">Đổi tên</button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="glass-card p-5 w-full lg:w-[340px] shrink-0">
              <div className="font-bold text-main">Vào sân thi đấu</div>
              <p className="text-sm text-muted mt-1">
                Đăng nhập để thành tích gắn với tài khoản CLB (khuyên dùng), hoặc đặt tên để chơi ngay. Cả hai cách đều lưu kết quả và lên bảng xếp hạng.
              </p>
              {!isAuthenticated && (
                <Link to="/login" className="btn-primary mt-3 w-full">
                  Đăng nhập (khuyên dùng)
                </Link>
              )}
              <button onClick={() => setGate({})} className="btn-secondary mt-2 w-full cursor-pointer">
                Đặt tên để chơi
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Format */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <span className="text-sm font-semibold text-muted mr-1">Thể thức:</span>
        {Object.values(FORMATS).map((f) => (
          <button key={f.id} onClick={() => setFormat(f.id)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold border transition-colors cursor-pointer ${format === f.id ? 'bg-primary text-on-primary border-transparent' : 'border-border-color text-main hover:bg-surface-hover'}`}>
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-[1.25fr_1fr] gap-5 mb-6">
        {/* Bot ladder */}
        <section id="bots" className="scroll-mt-[130px] lg:scroll-mt-[92px] glass-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-xl font-extrabold text-main flex items-center gap-2.5"><img src="/game/icon-bot.png" alt="" className="h-9 w-9 object-contain shrink-0" draggable="false" />Đấu với máy</h2>
              <p className="text-sm text-muted">Chọn đối thủ vừa sức. Cấp càng cao, thắng càng được nhiều điểm hạng.</p>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {BOT_LEVELS.map((l) => {
              const wins = profile?.botWins?.[l.id - 1] || 0;
              return (
                <button
                  key={l.id}
                  onClick={() => playBot(l.id)}
                  className={`group relative text-left rounded-2xl border p-4 transition-all cursor-pointer border-border-color hover:-translate-y-0.5 hover:shadow-lg ${l.id === BOT_LEVELS.length ? 'sm:col-span-2' : ''}`}
                  style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${l.color} 16%, transparent), transparent 70%)` }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold tracking-[0.16em]" style={{ color: l.color }}>
                      CẤP {l.id}
                    </span>
                    <span className="rounded-full px-2 py-0.5 text-[11px] font-extrabold" style={{ background: `color-mix(in srgb, ${l.color} 22%, transparent)`, color: l.color }}>
                      +{l.points} điểm
                    </span>
                  </div>
                  <div className="font-display text-lg font-extrabold text-main mt-1">{l.name}</div>
                  {shop?.botCoins?.[l.id - 1] != null && (
                    <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-yellow-400/15 px-2 py-0.5 text-[11px] font-extrabold text-yellow-500">💰 +{shop.botCoins[l.id - 1]} xu mỗi trận thắng</div>
                  )}
                  <div className="text-[13px] text-muted mt-0.5 break-words leading-snug">{l.bots.join(', ')}</div>
                  <div className="text-[12px] text-muted mt-2 leading-snug">{l.desc}</div>
                  {wins > 0 && <div className="mt-2 text-[11px] font-bold text-primary">✅ Đã thắng {wins} lần</div>}
                </button>
              );
            })}
          </div>
          <div className="mt-3 text-[11px] text-muted">
            Điểm cộng khi thắng máy tối đa {BOT_DAILY_CAP}/ngày. Thua máy không bị trừ điểm.{shop?.botCoinsCap ? ` Thắng máy còn được xu để mua đồ trong cửa hàng (tối đa ${shop.botCoinsCap} xu/ngày).` : ''}{clubNames.length > 0 && ' Đôi khi bạn sẽ gặp bot mang tên thành viên CLB.'}
          </div>
        </section>

        {/* Online */}
        <section id="online" className="scroll-mt-[130px] lg:scroll-mt-[92px] glass-card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-display text-xl font-extrabold text-main flex items-center gap-2.5"><img src="/game/icon-online.png" alt="" className="h-9 w-9 object-contain shrink-0 rounded-xl" draggable="false" />Đấu online</h2>
              <p className="text-sm text-muted">Tìm trận, tạo phòng riêng hoặc mời thành viên CLB.</p>
            </div>
            <span className={`text-[11px] font-bold rounded-full px-2.5 py-1 ${conn === 'on' ? 'bg-primary/15 text-primary' : conn === 'off' ? 'bg-surface text-muted' : 'bg-warn/15 text-warn'}`}>
              {conn === 'on' ? '● Đã kết nối' : conn === 'off' ? 'Cần có tên' : conn === 'error' ? 'Lỗi kết nối' : 'Đang kết nối…'}
            </span>
          </div>

          {!hasPlayer ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center rounded-2xl bg-surface p-6">
              <div className="text-4xl mb-2">🏸</div>
              <div className="font-bold text-main">Đăng nhập hoặc đặt tên để đấu online</div>
              <p className="text-sm text-muted mt-1">Tìm trận xếp hạng, thách đấu bạn bè, leo từ Đồng lên Thách đấu.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {!isAuthenticated && <Link to="/login" className="btn-primary">Đăng nhập (khuyên dùng)</Link>}
                <button onClick={() => setGate({})} className="btn-secondary cursor-pointer">Đặt tên để chơi</button>
              </div>
            </div>
          ) : (
            <>
              {connError && <div className="mb-3 rounded-xl bg-warn/10 border border-warn/30 px-3 py-2 text-sm text-warn">{connError}</div>}
              {searching ? (
                <div className="rounded-2xl border border-primary/40 bg-primary/10 p-4 text-center">
                  <div className="relative mx-auto w-14 h-14 mb-2">
                    <span className="absolute inset-0 rounded-full border-2 border-primary/30 animate-ping" />
                    <span className="absolute inset-0 rounded-full bg-primary/20 flex items-center justify-center text-2xl">🔍</span>
                  </div>
                  <div className="font-bold text-main">Đang tìm đối thủ cân sức… {searchSecs}s</div>
                  <div className="text-xs text-muted mt-0.5">{lobby.queue > 1 ? `${lobby.queue} người đang chờ ghép` : 'Mời bạn bè vào trang này để ghép nhanh hơn'}</div>
                  <div className="mt-3 flex gap-2 justify-center">
                    <button onClick={cancelFind} className="btn-secondary px-4 py-2 text-sm cursor-pointer">Huỷ</button>
                    {searchSecs >= 25 && (
                      <button
                        onClick={() => {
                          cancelFind();
                          playBot(comfyLevel);
                        }}
                        className="btn-primary px-4 py-2 text-sm"
                      >
                        Đánh với máy trong lúc chờ
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <button onClick={findMatch} disabled={conn !== 'on'} className="btn-primary w-full py-3.5 text-base disabled:opacity-50">
                  ⚔️ Tìm trận xếp hạng
                </button>
              )}
              <div className="text-[11px] text-muted mt-1.5 text-center">Xếp hạng luôn là 1 ván 11 điểm. Thắng cộng điểm, thua trừ điểm (ELO).</div>

              {/* Private room */}
              {room ? (
                <div className="mt-4 rounded-2xl border border-sky-400/40 bg-sky-400/10 p-4">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold tracking-[0.14em] text-muted">PHÒNG CỦA BẠN · {FORMATS[room.format]?.label}</div>
                    <span className="text-[11px] text-muted">Đang chờ người vào…</span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="font-mono text-3xl font-extrabold tracking-[0.3em] text-main select-all">{room.code}</div>
                    <span className="relative flex w-3 h-3"><span className="absolute inset-0 rounded-full bg-sky-400 animate-ping" /><span className="relative w-3 h-3 rounded-full bg-sky-400" /></span>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => shareRoom()} className="btn-primary flex-1 py-2 text-sm">🔗 Gửi link mời</button>
                    <button onClick={closeRoom} className="btn-secondary px-4 py-2 text-sm cursor-pointer">Đóng phòng</button>
                  </div>
                  <div className="mt-2 text-[11px] text-muted">Giao hữu, không tính hạng. Ai mở link hoặc nhập mã trước sẽ vào đấu với bạn.</div>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
                  <button onClick={createRoom} disabled={conn !== 'on' || !!searching} className="btn-secondary px-3 py-2 text-sm cursor-pointer disabled:opacity-50">
                    🏠 Tạo phòng
                  </button>
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      joinRoom(roomCode);
                    }}
                  >
                    <input
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
                      placeholder="Mã phòng"
                      className="input-field min-w-0 flex-1 py-2 font-mono tracking-[0.2em] uppercase"
                      aria-label="Mã phòng"
                    />
                    <button type="submit" disabled={conn !== 'on' || roomCode.length < 5} className="btn-primary px-3 py-2 text-sm disabled:opacity-50">Vào</button>
                  </form>
                </div>
              )}

              <div className="mt-4 text-xs font-bold tracking-[0.14em] text-muted">ĐANG ONLINE ({others.length})</div>
              <div className="mt-2 flex-1 min-h-[120px] max-h-[300px] overflow-y-auto -mx-1 px-1 space-y-1.5">
                {others.length === 0 && <div className="text-sm text-muted text-center py-6">Chưa có ai khác. Rủ hội vào đánh nào!</div>}
                {others.map((p) => (
                  <div key={p.userId} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2">
                    <div className="relative">
                      <Avatar src={p.avatarUrl} name={p.name} size={34} />
                      <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--bg-surface)] ${p.status === 'idle' ? 'bg-emerald-400' : p.status === 'match' ? 'bg-red-400' : 'bg-yellow-400'}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-main break-words leading-snug">
                        {p.name}
                        {p.guest && <span className="ml-1.5 rounded bg-surface-hover px-1 text-[10px] font-bold text-muted align-middle border border-border-color">Khách</span>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <TierBadge rating={p.rating} small />
                        <span className="text-[11px] text-muted">{STATUS_LABEL[p.status] || ''}</span>
                      </div>
                    </div>
                    <button
                      disabled={(p.status !== 'idle' && p.status !== 'room') || !!outgoing || !!searching}
                      onClick={() => setChallengeTarget(p)}
                      className="rounded-lg bg-primary/15 text-primary px-3 py-1.5 text-xs font-bold hover:bg-primary/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Thách đấu
                    </button>
                  </div>
                ))}
              </div>

              {invitees.length > 0 && (
                <details className="mt-4 group">
                  <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-bold tracking-[0.14em] text-muted">
                    <span>MỜI THÀNH VIÊN CLB ({invitees.length})</span>
                    <span className="transition-transform group-open:rotate-180">▾</span>
                  </summary>
                  <input value={inviteFilter} onChange={(e) => setInviteFilter(e.target.value)} placeholder="Tìm thành viên…" className="input-field mt-2 py-2 text-sm" />
                  <div className="mt-2 max-h-[260px] overflow-y-auto -mx-1 px-1 space-y-1.5">
                    {invitees.map((m) => {
                      const on = onlineById.get(m.id);
                      return (
                        <div key={m.id} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-1.5">
                          <Avatar src={m.avatarUrl} name={m.name} size={28} />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-main break-words leading-snug">{m.name}</div>
                            <div className={`text-[11px] ${on ? 'text-primary' : 'text-muted'}`}>{on ? `● ${STATUS_LABEL[on.status] || 'Online'}` : 'Offline'}</div>
                          </div>
                          {on ? (
                            <button
                              disabled={(on.status !== 'idle' && on.status !== 'room') || !!outgoing || !!searching}
                              onClick={() => setChallengeTarget(on)}
                              className="rounded-lg bg-primary/15 text-primary px-3 py-1.5 text-xs font-bold hover:bg-primary/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                            >
                              Thách đấu
                            </button>
                          ) : (
                            <button onClick={() => shareRoom(m.name)} disabled={conn !== 'on'} className="rounded-lg border border-border-color px-3 py-1.5 text-xs font-bold text-main hover:bg-surface-hover cursor-pointer disabled:opacity-40">
                              🔗 Gửi link
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 text-[11px] text-muted">Người offline: gửi link phòng qua Zalo/Messenger, họ mở link là vào đấu với bạn.</div>
                </details>
              )}
            </>
          )}
        </section>
      </div>

      {/* Shop: coins from wins buy gear */}
      {shop?.items && (
        <div className="scroll-mt-[130px] lg:scroll-mt-[92px] mb-6" id="shop">
          <ShopPanel shop={shop} hasPlayer={hasPlayer} onBuy={buyItem} onEquip={equipItem} onNeedPlayer={() => setGate({})} />
        </div>
      )}

      <div className="grid xl:grid-cols-[1.6fr_1fr] gap-5 items-start">
        {/* Leaderboard */}
        <div id="leaderboard" className="scroll-mt-[130px] lg:scroll-mt-[92px]">
        <Leaderboard board={board} records={records} myId={myId} myRank={myRank} profile={profile} isMember={hasPlayer} />
        </div>

        {/* Recent */}
        <section id="recent" className="scroll-mt-[130px] lg:scroll-mt-[92px] glass-card p-5">
          <h2 className="font-display text-xl font-extrabold text-main mb-3 flex items-center gap-2.5"><img src="/game/icon-history.png" alt="" className="h-9 w-9 object-contain shrink-0" draggable="false" />Trận gần đây</h2>
          {!hasPlayer ? (
            <div className="text-sm text-muted py-8 text-center">Đăng nhập hoặc đặt tên để lưu và xem lịch sử thi đấu của bạn.</div>
          ) : recent.length === 0 ? (
            <div className="text-sm text-muted py-8 text-center">Chưa có trận nào. Ra sân thôi!</div>
          ) : (
            <div className="space-y-1.5">
              {recent.map((m) => {
                const rawIdx = m.players.findIndex((p) => String(p.member) === myId);
                const myIdx = rawIdx >= 0 ? rawIdx : 0;
                const won = m.winner === myIdx;
                const opp = m.players[1 - myIdx] || {};
                const g = (m.games || []).map((x) => (myIdx === 0 ? x : [x[1], x[0]]));
                return (
                  <div key={m._id} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold ${won ? 'bg-primary/20 text-primary' : 'bg-danger/15 text-danger'}`}>{won ? 'T' : 'B'}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-main break-words leading-snug">
                        {m.mode === 'bot' ? `🤖 ${opp.name && !/^Bot cấp \d$/.test(opp.name) ? opp.name : BOT_LEVELS[(opp.bot || 1) - 1]?.bots[0]}` : `vs ${opp.name}`}
                      </div>
                      <div className="text-[11px] text-muted font-mono">
                        {g.map((x) => x.join('-')).join(' · ')} {m.endedBy === 'forfeit' ? '· bỏ cuộc' : ''}
                      </div>
                    </div>
                    {m.mode === 'pvp' && myIdx >= 0 && m.players[myIdx].ratingDelta !== 0 && (
                      <span className={`font-mono text-sm font-bold ${m.players[myIdx].ratingDelta > 0 ? 'text-primary' : 'text-danger'}`}>
                        {m.players[myIdx].ratingDelta > 0 ? '+' : ''}
                        {m.players[myIdx].ratingDelta}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Challenge setup */}
      {challengeTarget && (
        <div className="modal-overlay" onClick={() => setChallengeTarget(null)}>
          <div className="modal-content max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <Avatar src={challengeTarget.avatarUrl} name={challengeTarget.name} size={44} />
              <div>
                <div className="text-sm text-muted">Thách đấu</div>
                <div className="font-bold text-main text-lg">{challengeTarget.name}</div>
              </div>
            </div>
            <div className="text-sm font-semibold text-main mb-2">Thể thức</div>
            <div className="flex flex-col gap-1.5 mb-4">
              {Object.values(FORMATS).map((f) => (
                <label key={f.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 cursor-pointer ${format === f.id ? 'border-primary bg-primary/10' : 'border-border-color'}`}>
                  <input type="radio" checked={format === f.id} onChange={() => setFormat(f.id)} />
                  <span className="text-sm text-main">{f.label}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-main mb-5 cursor-pointer">
              <input type="checkbox" checked={challengeRanked} onChange={(e) => setChallengeRanked(e.target.checked)} />
              Tính điểm xếp hạng
            </label>
            <div className="flex gap-2">
              <button onClick={() => setChallengeTarget(null)} className="btn-secondary flex-1 cursor-pointer">Huỷ</button>
              <button onClick={sendChallenge} className="btn-primary flex-1">Gửi lời thách đấu</button>
            </div>
          </div>
        </div>
      )}

      {/* Waiting for an answer */}
      {outgoing && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] rounded-2xl border border-border-color bg-card shadow-2xl px-4 py-3 flex items-center gap-3 animate-slide-up">
          <span className="text-xl">⏳</span>
          <div className="text-sm text-main">
            Đang chờ <b>{outgoing.to.name}</b> nhận lời… {Math.max(0, Math.ceil((outgoing.until - Date.now()) / 1000))}s
          </div>
          <button
            onClick={() => {
              socketRef.current?.emit('invite:cancel', { id: outgoing.id });
              setOutgoing(null);
            }}
            className="text-sm font-semibold text-danger cursor-pointer"
          >
            Huỷ
          </button>
        </div>
      )}

      {/* Incoming challenge */}
      {incoming && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-primary/40 bg-card p-6 text-center shadow-2xl animate-scale-up">
            <div className="text-4xl mb-2">⚔️</div>
            <div className="flex justify-center mb-2">
              <Avatar src={incoming.from.avatarUrl} name={incoming.from.name} size={56} />
            </div>
            <div className="font-display text-xl font-extrabold text-main">{incoming.from.name}</div>
            <div className="flex justify-center mt-1">
              <TierBadge rating={incoming.from.rating} />
            </div>
            <div className="text-sm text-muted mt-2">
              thách đấu bạn · {FORMATS[incoming.format]?.label} · {incoming.ranked ? 'tính hạng' : 'giao hữu'}
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-surface overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${Math.max(0, (incoming.until - Date.now()) / incoming.ttl) * 100}%` }} />
            </div>
            <div className="mt-5 flex gap-2">
              <button onClick={() => respond(false)} className="btn-secondary flex-1 cursor-pointer">Từ chối</button>
              <button onClick={() => respond(true)} className="btn-primary flex-1">Chiến luôn!</button>
            </div>
          </div>
        </div>
      )}

      {nickOpen && <NicknameModal current={profile?.nickname || ''} realName={user?.name} onSave={saveNickname} onClose={() => setNickOpen(false)} />}

      {gate && (
        <IdentityGate
          rename={!!gate.rename}
          initialName={gate.rename ? guestPlayer?.name || '' : ''}
          onSubmit={submitGuest}
          onClose={() => setGate(null)}
        />
      )}
      </div>
    </div>
  );
}

function NicknameModal({ current, realName, onSave, onClose }) {
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (nick) => {
    setBusy(true);
    setError('');
    try {
      await onSave(nick.trim());
    } catch (err) {
      setError(err?.response?.data?.message || 'Không lưu được biệt danh');
      setBusy(false);
    }
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <form
        className="modal-content max-w-sm"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          submit(value);
        }}
      >
        <div className="font-display text-xl font-extrabold text-main">Biệt danh trong game</div>
        <p className="text-sm text-muted mt-1">Hiện trên sân, sảnh online và bảng xếp hạng. Tên thật ({realName}) vẫn hiện nhỏ bên dưới trên BXH.</p>
        <input autoFocus maxLength={20} value={value} onChange={(e) => setValue(e.target.value)} placeholder="VD: Sát thủ lưới" className="input-field mt-3" />
        {error && <div className="mt-2 text-sm text-danger">{error}</div>}
        <div className="mt-4 flex gap-2">
          {current && (
            <button type="button" disabled={busy} onClick={() => submit('')} className="btn-secondary px-3 cursor-pointer">
              Bỏ biệt danh
            </button>
          )}
          <button type="button" onClick={onClose} className="btn-secondary flex-1 cursor-pointer">Huỷ</button>
          <button type="submit" disabled={busy || value.trim().length < 2} className="btn-primary flex-1 disabled:opacity-50">Lưu</button>
        </div>
      </form>
    </div>
  );
}
