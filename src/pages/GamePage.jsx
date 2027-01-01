import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/axios';
import MatchView from '../components/game/MatchView';
import TrainingView from '../components/game/TrainingView';
import Leaderboard, { Avatar, TierBadge } from '../components/game/Leaderboard';
import IdentityGate from '../components/game/IdentityGate';
import ShopPanel, { GearArt } from '../components/game/ShopPanel';
import ArenaScreen from '../components/game/ArenaScreen';
import TournamentScreen from '../components/game/TournamentScreen';
import PracticeScreen from '../components/game/PracticeScreen';
import OnlineLobbyScreen from '../components/game/OnlineLobbyScreen';
import ClubScreen from '../components/game/ClubScreen';
import ProfileScreen from '../components/game/ProfileScreen';
import MatchHistoryScreen from '../components/game/MatchHistoryScreen';
import TournamentAwardsModal from '../components/game/TournamentAwardsModal';
import AthleteStage from '../components/game/AthleteStage';
import DailyModal from '../components/game/DailyModal';
import GameIcon from '../components/game/GameIcon';
import HowToPlayContent from '../components/game/HowToPlayContent';
import { getGuest, registerGuest, clearGuest, guestHeaders } from '../game/guest';
import { BOT_LEVELS } from '../game/ai';
import {
  MAX_TOURNAMENT_STARS,
  tournamentByLevel,
  tournamentById,
  totalStarsOf,
  tournamentStatus,
  highestUnlockedLevel,
} from '../game/tournaments';
import {
  loadTourStore,
  saveTourStore,
  createTournamentRun,
  getNextUserMatch,
  recordTournamentMatchResult,
  finalizeAndResetRun,
} from '../game/tournamentEngine';
import { FORMATS } from '../game/physics';
import { findPlayerCountry, pickSameCountryPartner } from '../game/flags';
import { connectGame, closeGame } from '../game/net';
import { tierOf } from '../game/ranks';
import { lookOf, STARTER_LOOK } from '../game/gearUtil';
import { menuAudio } from '../game/menuAudio';

const FORMAT_ORDER = ['quick', 'standard', 'bo3'];
const FORMAT_SHORT = { quick: '11 điểm', standard: '21 điểm', bo3: 'BO3 · 11đ' };
const FORMAT_BADGE = { quick: '11', standard: '21', bo3: 'BO3' };
const HUB_ICONS = {
  shop: '/icon_game_01.webp',
  format: '/icon_game_02.webp',
  bot: '/icon_game_03.webp',
  tournament: '/tournament_icon.webp',
  trophy: '/icon_game_04.webp',
  friends: '/icon_game_05.webp',
  play: '/icon_game_06.webp',
  history: '/icon_game_07.webp',
  profile: '/icon_game_08.webp',
  online: '/icon_game_09.webp',
  coins: '/icon_game_10.webp',
};
const roomLink = (code) => `${window.location.origin}/game?room=${code}`;
const watchLink = (matchId) => `${window.location.origin}/game?watch=${matchId}`;
const hasZeroMatches = (p) =>
  !p ||
  ((p.wins || 0) === 0 &&
    (p.losses || 0) === 0 &&
    (p.botLosses || 0) === 0 &&
    !(p.botWins || []).some((w) => w > 0));
const isTutorialDoneFor = (id) => {
  try {
    if (id && localStorage.getItem(`game_tutorial_done:${id}`) === '1') return true;
    return localStorage.getItem('game_tutorial_done') === '1';
  } catch {
    return false;
  }
};
const markTutorialDoneFor = (id) => {
  try {
    localStorage.setItem('game_tutorial_done', '1');
    localStorage.setItem('game_help_seen', '1');
    if (id) localStorage.setItem(`game_tutorial_done:${id}`, '1');
  } catch {
    /* ignore storage errors */
  }
};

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
  const [matchType, setMatchType] = useState(() => (localStorage.getItem('game_match_type') === 'doubles' ? 'doubles' : 'singles'));
  const [partnerBotLevel, setPartnerBotLevel] = useState(0); // 0 = same level as opponents, 1..5 = custom
  const [selectedBotLevel, setDefaultBotLevel] = useState(1);
  const botLevelInitRef = useRef(false); // true once the default is final or the player has chosen
  const setSelectedBotLevel = (lvl) => {
    botLevelInitRef.current = true;
    setDefaultBotLevel(lvl);
  };
  const selectMatchType = (t) => {
    const next = t === 'doubles' ? 'doubles' : 'singles';
    setMatchType(next);
    try {
      localStorage.setItem('game_match_type', next);
    } catch {
      /* ignore */
    }
  };
  // Full-screen view navigation stack: [] = 3D Lobby Home; last item = active full screen
  const [screenStack, setScreenStack] = useState([]);
  const modal = screenStack.length ? screenStack[screenStack.length - 1] : null;
  const setModal = useCallback((next) => {
    if (!next) {
      setScreenStack([]);
      return;
    }
    setScreenStack((prev) => (prev[prev.length - 1] === next ? prev : [...prev, next]));
  }, []);
  const goBack = useCallback(() => {
    setScreenStack((prev) => (prev.length > 0 ? prev.slice(0, -1) : []));
  }, []);
  const goHome = useCallback(() => {
    setScreenStack([]);
  }, []);
  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [myRank, setMyRank] = useState(null);
  const autoTrainedRef = useRef(false);
  const afterTrainingRef = useRef(null);
  const [recent, setRecent] = useState([]);
  const [board, setBoard] = useState([]);
  const [records, setRecords] = useState({});
  const [lobby, setLobby] = useState({ players: [], queue: 0, matches: 0, liveMatches: [] });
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
  const [pendingWatch, setPendingWatch] = useState(() => (searchParams.get('watch') || '').trim() || null);
  // Player clubs: an invite code from /game?club=CODE, and the last club the server said has changed.
  const [clubCode, setClubCode] = useState(() => (searchParams.get('club') || '').trim().toUpperCase().slice(0, 6) || null);
  const [clubChange, setClubChange] = useState(null);
  const [nickOpen, setNickOpen] = useState(false);
  // Shop: catalog for everyone, plus coins / owned / equipped for the current player.
  const [shop, setShop] = useState(null);
  const [shopFailed, setShopFailed] = useState(false);
  const [shirtOrder, setShirtOrder] = useState([]);
  const [switchingShirt, setSwitchingShirt] = useState(false);
  const [inviteFilter, setInviteFilter] = useState('');
  // Persistent BWF World Tour state (active runs, history, best stars) + focused tournament hub + awards ceremony
  const [tourStore, setTourStore] = useState(() => loadTourStore('guest'));
  const [focusedTournamentId, setFocusedTournamentId] = useState(null);
  const [awardRun, setAwardRun] = useState(null);

  // Fullscreen state + F11 hint
  const [isFullscreen, setIsFullscreen] = useState(() =>
    Boolean(document.fullscreenElement || window.innerHeight >= window.screen.height - 4)
  );
  const [fsHintDismissed, setFsHintDismissed] = useState(() => localStorage.getItem('game_fs_hint_v1') === '1');
  const [isTouchDevice, setIsTouchDevice] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
  );

  useEffect(() => {
    const syncFs = () => {
      const fs = Boolean(document.fullscreenElement || window.innerHeight >= window.screen.height - 4);
      setIsFullscreen(fs);
      setIsTouchDevice(Boolean(window.matchMedia?.('(pointer: coarse)').matches));
    };
    document.addEventListener('fullscreenchange', syncFs);
    window.addEventListener('resize', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      window.removeEventListener('resize', syncFs);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        screen.orientation?.unlock?.();
      } else {
        await document.documentElement.requestFullscreen();
        if (window.matchMedia?.('(pointer: coarse)').matches) {
          await screen.orientation?.lock?.('landscape').catch(() => {});
        }
      }
    } catch {
      toast('Nhấn phím F11 trên bàn phím để mở toàn màn hình nhé!', { icon: '🖥️' });
    }
  };

  // Lobby music and button clicks. Matches and training have their own arena sound, so the music
  // only plays while no match is on; browsers allow it from the first tap or key press.
  const [muted, setMuted] = useState(() => localStorage.getItem('game_muted') === '1');
  const toggleMuted = () => {
    menuAudio.setMuted(!muted);
    setMuted(!muted);
  };
  const inMatch = !!active;
  useEffect(() => {
    if (!inMatch) setMuted(menuAudio.syncMuted());
    menuAudio.setMusic(!inMatch);
    return () => menuAudio.setMusic(false);
  }, [inMatch]);
  useEffect(() => {
    if (inMatch) return undefined;
    const onKey = () => menuAudio.unlock();
    const onClick = (e) => {
      menuAudio.unlock();
      const el = e.target.closest?.('button, a, [role="button"]');
      if (el && !el.disabled) menuAudio.click();
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [inMatch]);
  useEffect(() => {
    const onVis = () => menuAudio.pauseForHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const dismissFsHint = () => {
    setFsHintDismissed(true);
    localStorage.setItem('game_fs_hint_v1', '1');
  };

  useEffect(() => {
    api
      .get('/members')
      .then((r) =>
        setClubNames(
          (r.data.data || [])
            .filter((m) => typeof m.name === 'string' && m.name.trim())
            .map((m) => ({ id: String(m._id || m.id || ''), name: m.name, avatarUrl: m.avatarUrl }))
        )
      )
      .catch(() => {});
  }, []);

  // Default pick for "play the bot while you wait": the highest level already beaten, at least 2.
  const comfyLevel = Math.max(2, ...(profile?.botWins || []).map((w, i) => (w > 0 ? i + 1 : 0)));

  // Default tournament: the highest one unlocked. Profile and coins arrive in any order, so it stays
  // provisional until both are here (or for good if the shop request fails).
  useEffect(() => {
    if (botLevelInitRef.current || !profile) return;
    setDefaultBotLevel(
      highestUnlockedLevel({ botWins: profile.botWins, coins: shop?.coins ?? 0, tourStarsById: tourStore.bestStars }),
    );
    if (shop) botLevelInitRef.current = true;
  }, [profile, shop, tourStore.bestStars]);

  const loadBoard = useCallback(() => {
    api
      .get('/game/leaderboard')
      .then((r) => {
        setBoard(r.data.data || []);
        setRecords(r.data.records || {});
      })
      .catch(() => {});
  }, []);

  const reclaimRef = useRef(null);

  const loadMe = useCallback(() => {
    if (!hasPlayer) {
      setProfileLoaded(false);
      return;
    }
    api
      .get('/game/me', { headers: guestHeaders(guestPlayer) })
      .then((r) => {
        reclaimRef.current = null;
        setProfile(r.data.profile);
        setMyRank(r.data.rank);
        setRecent(r.data.recent || []);
        setProfileLoaded(true);
      })
      .catch((err) => {
        // If this browser holds a stale/merged guest token, auto-reclaim the unified profile by name once.
        if (err?.response?.data?.code === 'GUEST_INVALID' && guestPlayer?.name && reclaimRef.current !== guestPlayer.token) {
          reclaimRef.current = guestPlayer.token;
          registerGuest(guestPlayer.name, { fresh: true })
            .then((g) => setGuest(g))
            .catch(() => {
              clearGuest();
              setGuest(null);
            });
        } else {
          setProfileLoaded(true);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPlayer, guestPlayer?.token]);

  const loadShop = useCallback(() => {
    api
      .get('/game/shop', { headers: guestHeaders(guestPlayer) })
      .then((r) => setShop(r.data))
      .catch(() => setShopFailed(true));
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

  // What the player wears. Until the server answers, the outfit remembered from last time; null when
  // there is nothing to go by yet, so the lobby waits instead of showing somebody else's shirt.
  const lookKey = `game_last_look:${isMember ? user?.id || user?._id : guestPlayer?.id || 'guest'}`;
  const wornLook = useMemo(() => lookOf(shop?.equipped, catalog), [shop?.equipped, catalog]);
  const lastLook = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(lookKey) || 'null');
    } catch {
      return null;
    }
  }, [lookKey]);
  useEffect(() => {
    if (!wornLook) return;
    try {
      localStorage.setItem(lookKey, JSON.stringify(wornLook));
    } catch {
      /* storage full or blocked: only costs the head start next time */
    }
  }, [wornLook, lookKey]);
  const myLook = useMemo(() => {
    const look = wornLook || (!shop && lastLook) || (shop || shopFailed ? STARTER_LOOK : null);
    return look && [look];
  }, [wornLook, lastLook, shop, shopFailed]);

  const setCoins = (c) => setShop((cur) => (cur ? { ...cur, coins: c } : cur));
  const buyItem = async (itemId) => {
    const r = await api.post('/game/shop/buy', { itemId }, { headers: guestHeaders(guestPlayer) });
    setShop((cur) => (cur ? { ...cur, coins: r.data.coins, owned: r.data.owned, equipped: r.data.equipped } : cur));
    socketRef.current?.emit('me:refresh');
  };
  // Daily check-in: the server owns the state; older servers do not send it, and then nothing shows.
  const [dailyOpen, setDailyOpen] = useState(false);
  const daily = hasPlayer ? shop?.daily : null;
  const claimDaily = async () => {
    try {
      const r = await api.post('/game/daily', {}, { headers: guestHeaders(guestPlayer) });
      setShop((cur) => (cur ? { ...cur, coins: r.data.coins, daily: r.data.daily } : cur));
      menuAudio.coin();
      toast.success(`Điểm danh thành công, +${r.data.gained} xu!`);
    } catch (err) {
      if (err?.response?.data?.code === 'DAILY_CLAIMED') loadShop(); // claimed on another device
      throw err;
    }
  };
  const equipItem = async (itemId, slot) => {
    const r = await api.post('/game/shop/equip', { itemId, slot }, { headers: guestHeaders(guestPlayer) });
    setShop((cur) => (cur ? { ...cur, owned: r.data.owned || cur.owned, equipped: r.data.equipped } : cur));
    socketRef.current?.emit('me:refresh');
  };

  // Keep the 2 equipped shirts (Áo chính / Áo phụ) in a stable visual order on the Hub so toggling
  // between them highlights the clicked shirt without jumping positions.
  useEffect(() => {
    const primary = shop?.equipped?.shirt;
    const alt = shop?.equipped?.shirtAlt;
    if (!primary || !alt || primary === alt) return;
    setShirtOrder((prev) => {
      if (prev.length === 2 && prev.includes(primary) && prev.includes(alt)) return prev;
      return [primary, alt];
    });
  }, [shop?.equipped?.shirt, shop?.equipped?.shirtAlt]);

  const hubShirts = useMemo(
    () => shirtOrder.map((id) => catalog.get(id)).filter(Boolean),
    [shirtOrder, catalog]
  );

  const selectPrimaryShirt = async (item) => {
    if (!item || switchingShirt) return;
    if (!hasPlayer) {
      setGate({});
      return;
    }
    const curPrimary = shop?.equipped?.shirt;
    if (curPrimary === item.id) return;
    const prevEquipped = shop?.equipped;
    setSwitchingShirt(true);
    // Optimistically swap so the 3D athlete puts on the chosen shirt immediately.
    setShop((cur) => {
      if (!cur?.equipped) return cur;
      return {
        ...cur,
        equipped: {
          ...cur.equipped,
          shirt: item.id,
          shirtAlt: cur.equipped.shirt === item.id ? cur.equipped.shirtAlt : cur.equipped.shirt,
        },
      };
    });
    try {
      await equipItem(item.id, 'shirt');
      toast.success(`Áo chính: ${item.name}`);
    } catch (err) {
      setShop((cur) => (cur ? { ...cur, equipped: prevEquipped } : cur));
      toast.error(err?.response?.data?.message || 'Không đổi được áo chính');
    } finally {
      setSwitchingShirt(false);
    }
  };

  // Connect to /game when we have a player (member or named guest).
  useEffect(() => {
    if (!hasPlayer) {
      closeGame();
      socketRef.current = null;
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
        setRoom(null);
        setSearching(null);
        setOutgoing(null);
        setIncoming(null);
      },
      connect_error: (err) => {
        setConn('error');
        setConnError(
          err?.message === 'AUTH_REQUIRED'
            ? guestPlayer
              ? 'Hồ sơ khách không còn hợp lệ, hãy đổi tên để tạo lại.'
              : 'Phiên đăng nhập hết hạn, hãy đăng nhập lại.'
            : 'Không kết nối được máy chủ game. Đang thử lại…'
        );
      },
      lobby: (d) => setLobby(d),
      'club:changed': (d) => setClubChange(d),
      'session:replaced': () => {
        replaced = true;
        toast.error('Bạn vừa mở game ở tab khác.');
        setConn('error');
        setConnError('Phiên chơi đã chuyển sang tab khác.');
      },
      'room:updated': (r) => {
        setRoom(r);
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
        setModal(null);
        const isDbl = start.matchType === 'doubles';
        const youTeam = (start.you ?? 0) & 1;
        const opp = isDbl ? start.players[youTeam ^ 1] : start.players[1 - start.you];
        const opp2 = isDbl ? start.players[(youTeam ^ 1) | 2] : null;
        const partner = isDbl ? start.players[(start.you ?? 0) ^ 2] : null;
        setActive({
          mode: 'online',
          matchType: isDbl ? 'doubles' : 'singles',
          key: `${start.id}-${Date.now()}`,
          online: { socket, start },
          roundLabel: start.cup ? `${start.cup.name} · ${start.cup.round}` : null,
          partner: partner ? { name: partner.name, avatarUrl: partner.avatarUrl, rating: partner.rating } : null,
          opponent: { name: opp?.name || 'Đối thủ', avatarUrl: opp?.avatarUrl, rating: opp?.rating },
          opponent2: opp2 ? { name: opp2.name, avatarUrl: opp2.avatarUrl, rating: opp2.rating } : null,
        });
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

  // Tell the lobby while we're in a bot or training match so nobody sends a challenge mid-rally.
  useEffect(() => {
    const s = socketRef.current;
    if (s?.connected) s.emit('presence', { busy: active?.mode === 'bot' || active?.mode === 'training' });
  }, [active]);

  // Opened from a shared /game?room=CODE link: ask for a name first if needed, then join as soon as connected.
  useEffect(() => {
    if (!pendingRoom) return;
    if (!hasPlayer) {
      setGate({});
      return;
    }
    if (conn !== 'on' || !socketRef.current) return;
    const code = pendingRoom;
    setPendingRoom(null);
    setSearchParams({}, { replace: true });
    socketRef.current.emit('room:join', { code }, (r) => {
      if (!r?.ok) toast.error(r?.message || 'Không vào được phòng');
      else if (r.room) {
        setRoom(r.room);
        setModal('online');
      }
    });
  }, [pendingRoom, hasPlayer, conn, setSearchParams, setModal]);

  // Opened from a shared /game?watch=MATCH_ID link: ask for a name first if needed, then join as spectator.
  useEffect(() => {
    if (!pendingWatch) return;
    if (!hasPlayer) {
      setGate({});
      return;
    }
    if (conn !== 'on' || !socketRef.current) return;
    const matchId = pendingWatch;
    setPendingWatch(null);
    setSearchParams({}, { replace: true });
    socketRef.current.emit('spectate:join', { matchId }, (r) => {
      if (!r?.ok) {
        toast.error(r?.message || 'Trận đấu đã kết thúc hoặc không tồn tại');
        setModal('online');
        return;
      }
      setRoom(null);
      setSearching(null);
      setOutgoing(null);
      setIncoming(null);
      setChallengeTarget(null);
      setModal(null);
      setActive({
        mode: 'spectate',
        matchType: r.state?.matchType === 'doubles' ? 'doubles' : 'singles',
        key: `spectate-${r.state.id}-${Date.now()}`,
        online: { socket: socketRef.current, start: r.state },
      });
    });
  }, [pendingWatch, hasPlayer, conn, setSearchParams, setModal]);

  // Opened from a shared /game?club=CODE link: show the club screen with the code filled in.
  useEffect(() => {
    if (!clubCode) return;
    autoTrainedRef.current = true; // the invite comes first, the tutorial can wait
    setSearchParams({}, { replace: true });
    setModal('club');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live countdowns for matchmaking and invites.
  useEffect(() => {
    if (!searching && !incoming && !outgoing) return undefined;
    const t = setInterval(() => {
      if (searching) setSearchSecs(Math.floor((Date.now() - searching) / 1000));
      if (incoming && Date.now() >= incoming.until) setIncoming(null);
      if (outgoing && Date.now() >= outgoing.until) setOutgoing(null);
    }, 300);
    return () => clearInterval(t);
  }, [searching, incoming, outgoing]);

  const myId = isMember ? String(user?.id || user?._id || '') : guestPlayer ? String(guestPlayer.id) : '';
  const tourPlayerKey = myId || 'guest';

  // Load persisted tournament progress & history for the active player
  useEffect(() => {
    setTourStore(loadTourStore(tourPlayerKey));
  }, [tourPlayerKey]);

  const updateTourStore = useCallback(
    (updater) => {
      setTourStore((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        saveTourStore(tourPlayerKey, next);
        return next;
      });
    },
    [tourPlayerKey],
  );

  const others = useMemo(() => lobby.players.filter((p) => p.userId !== myId), [lobby.players, myId]);

  const startTraining = useCallback((afterFn = null) => {
    afterTrainingRef.current = typeof afterFn === 'function' ? afterFn : null;
    setModal(null);
    setActive({ mode: 'training', key: `training-${Date.now()}` });
  }, [setModal]);

  // First-time players with 0 recorded matches are routed straight into Interactive 3D Training once.
  useEffect(() => {
    if (!hasPlayer || !profileLoaded || active || pendingRoom || pendingWatch || autoTrainedRef.current) return;
    if (!isTutorialDoneFor(myId) && hasZeroMatches(profile)) {
      autoTrainedRef.current = true;
      startTraining();
    }
  }, [hasPlayer, profileLoaded, active, pendingRoom, pendingWatch, myId, profile, startTraining]);

  // Pick a real Vietnamese or international pro player from the tournament's official roster (no "bot" suffix!)
  const pickBot = (lvl, used = new Set()) => {
    const safeLvl = Math.max(1, Math.min(BOT_LEVELS.length, Number(lvl) || 1));
    const tour = tournamentByLevel(safeLvl);
    const roster = (tour?.roster || []).filter((p) => !used.has(p.name));
    if (roster.length) {
      const pick = roster[Math.floor(Math.random() * roster.length)];
      used.add(pick.name);
      const info = pick.country ? { country: pick.country, flag: pick.flag } : findPlayerCountry(pick.name);
      return { name: pick.name, country: info.country, flag: info.flag };
    }
    const levelNames = (BOT_LEVELS[safeLvl - 1]?.bots || []).filter((n) => !used.has(n));
    const fallbackPool = levelNames.length ? levelNames : BOT_LEVELS.flatMap((l) => l.bots).filter((n) => !used.has(n));
    const name = fallbackPool.length ? fallbackPool[Math.floor(Math.random() * fallbackPool.length)] : 'Nguyễn Tiến Minh';
    used.add(name);
    const info = findPlayerCountry(name);
    return { name, country: info.country, flag: info.flag };
  };

  const startTournamentMatch = (tour, run, nextMatch, mt = matchType) => {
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
    const lvl = tour.level;
    setModal(null);
    setSelectedBotLevel(lvl);
    const used = new Set([me.name, nextMatch.opponent.name]);
    const oppCountry = nextMatch.opponent.country || findPlayerCountry(nextMatch.opponent.name).country;
    const oppFlag = nextMatch.opponent.flag || findPlayerCountry(nextMatch.opponent.name).flag;
    const opp1 = { name: nextMatch.opponent.name, country: oppCountry, flag: oppFlag };
    if (mt === 'doubles') {
      const pLvl = partnerBotLevel > 0 ? partnerBotLevel : lvl;
      // Same-country rule: user's doubles partner is ALWAYS Vietnamese (VIE),
      // and the opponent pair are ALWAYS two male pros from the SAME country!
      const partner =
        nextMatch.userPartner && !used.has(nextMatch.userPartner.name)
          ? { ...nextMatch.userPartner, country: 'VIE', flag: '🇻🇳' }
          : pickSameCountryPartner('VIE', used, `${tour.id}:${me.name}`);
      used.add(partner.name);
      const opp2 =
        nextMatch.opponentPartner && nextMatch.opponentPartner.country === oppCountry && !used.has(nextMatch.opponentPartner.name)
          ? { ...nextMatch.opponentPartner }
          : pickSameCountryPartner(oppCountry, used, `${tour.id}:${opp1.name}`);
      used.add(opp2.name);
      setActive({
        mode: 'bot',
        matchType: 'doubles',
        level: lvl,
        partnerLevel: pLvl,
        format,
        tournamentId: tour.id,
        roundLabel: nextMatch.roundLabel,
        key: `tour-2v2-${tour.id}-${nextMatch.roundCode}-${Date.now()}`,
        partner,
        opponent: opp1,
        opponent2: opp2,
      });
    } else {
      setActive({
        mode: 'bot',
        matchType: 'singles',
        level: lvl,
        format,
        tournamentId: tour.id,
        roundLabel: nextMatch.roundLabel,
        key: `tour-${tour.id}-${nextMatch.roundCode}-${Date.now()}`,
        opponent: opp1,
      });
    }
  };

  const openOrStartTournament = (tour) => {
    requirePlayer(() => {
      const existing = tourStore.activeRuns?.[tour.id];
      if (!existing || existing.phase === 'finished') {
        const fresh = createTournamentRun(tour, me.name);
        updateTourStore((prev) => ({
          ...prev,
          activeRuns: { ...(prev.activeRuns || {}), [tour.id]: fresh },
        }));
      }
      setSelectedBotLevel(tour.level);
      setFocusedTournamentId(tour.id);
      if (modal !== 'bots') setModal('bots');
    });
  };

  const resetTournamentRun = (tournamentId) => {
    const tour = tournamentById(tournamentId);
    const fresh = createTournamentRun(tour, me.name);
    updateTourStore((prev) => ({
      ...prev,
      activeRuns: { ...(prev.activeRuns || {}), [tournamentId]: fresh },
    }));
    toast.success(`Đã làm mới giải ${tour.name}!`);
  };

  const startBot = (lvl, mt = matchType) => {
    const targetTour = tournamentByLevel(lvl);
    const tStatus = tournamentStatus(targetTour, {
      botWins: profile?.botWins,
      coins: shop?.coins ?? 0,
      tourStarsById: tourStore.bestStars,
    });
    if (!tStatus.unlocked) {
      toast.error(
        `Cần ${targetTour.reqStars} ★ và ${targetTour.reqCoins.toLocaleString('vi-VN')} xu để tham dự ${targetTour.name}!`,
        { icon: '🔒' },
      );
      setFocusedTournamentId(null);
      setModal('bots');
      return;
    }
    // Launch directly into the next scheduled match of this tournament (creating a fresh run if none exists)
    let run = tourStore.activeRuns?.[targetTour.id];
    if (!run || run.phase === 'finished') {
      run = createTournamentRun(targetTour, me.name);
      updateTourStore((prev) => ({
        ...prev,
        activeRuns: { ...(prev.activeRuns || {}), [targetTour.id]: run },
      }));
    }
    const nextMatch = getNextUserMatch(run);
    if (nextMatch) {
      startTournamentMatch(targetTour, run, nextMatch, mt);
    } else {
      setFocusedTournamentId(targetTour.id);
      setModal('bots');
    }
  };

  // keepOpponent: play the same chosen opponent again instead of drawing a random one
  const startPracticeBot = (lvl, mt = matchType, keepOpponent = null) => {
    requirePlayer(() => {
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
      const safeLvl = Math.max(1, Math.min(BOT_LEVELS.length, Number(lvl) || 1));
      const botMeta = BOT_LEVELS[safeLvl - 1] || BOT_LEVELS[0];
      const used = new Set([me.name]);
      const opp1 = keepOpponent || pickBot(safeLvl, used);
      used.add(opp1.name);
      const opponentPicked = Boolean(keepOpponent);

      setModal(null);
      if (mt === 'doubles') {
        const pLvl = partnerBotLevel > 0 ? partnerBotLevel : safeLvl;
        const partner = pickSameCountryPartner('VIE', used, `practice:${safeLvl}:${Date.now()}`);
        used.add(partner.name);
        const opp2 = pickSameCountryPartner(opp1.country, used, `practice-opp:${safeLvl}:${opp1.name}:${Date.now()}`);
        setActive({
          mode: 'bot',
          isPractice: true,
          matchType: 'doubles',
          level: safeLvl,
          partnerLevel: pLvl,
          format,
          roundLabel: `Tập luyện · Cấp ${safeLvl} (${botMeta.name})`,
          key: `practice-2v2-${safeLvl}-${Date.now()}`,
          partner,
          opponent: opp1,
          opponent2: opp2,
          opponentPicked,
        });
      } else {
        setActive({
          mode: 'bot',
          isPractice: true,
          matchType: 'singles',
          level: safeLvl,
          format,
          roundLabel: `Tập luyện · Cấp ${safeLvl} (${botMeta.name})`,
          key: `practice-1v1-${safeLvl}-${Date.now()}`,
          opponent: opp1,
          opponentPicked,
        });
      }
    });
  };

  // Practice only: the player swaps the opponent on the ready screen (same level, same match)
  const choosePracticeOpponent = (p) =>
    setActive((cur) => {
      if (!cur?.isPractice || cur.opponent?.name === p.name) return cur;
      const next = { ...cur, opponent: { name: p.name, country: p.country, flag: p.flag }, opponentPicked: true };
      if (cur.matchType === 'doubles') {
        next.opponent2 = pickSameCountryPartner(
          p.country,
          new Set([me.name, cur.partner?.name, p.name]),
          `practice-opp:${cur.level}:${p.name}:${Date.now()}`,
        );
      }
      return next;
    });

  // Anyone can open the hub; playing needs an identity (account or a name).
  const requirePlayer = (fn) => {
    if (hasPlayer) fn();
    else setGate({ pending: fn });
  };
  const playBot = (lvl, mt = matchType) =>
    requirePlayer(() => {
      if (!isTutorialDoneFor(myId) && hasZeroMatches(profile) && !autoTrainedRef.current) {
        autoTrainedRef.current = true;
        startTraining(() => startBot(lvl, mt));
        return;
      }
      startBot(lvl, mt);
    });

  const submitGuest = async (name) => {
    const g = await registerGuest(name);
    const pending = gate?.pending;
    setGuest(g);
    setGate(null);
    toast.success(
      g.resumed
        ? `Chào mừng ${g.name} quay lại! Đã tải lại hồ sơ của bạn.`
        : `Chào ${g.name}! Thành tích của bạn sẽ được lưu.`
    );
    if (!g.resumed && !isTutorialDoneFor(String(g.id)) && !pendingRoom && !pendingWatch) {
      autoTrainedRef.current = true;
      startTraining(pending || null);
      return;
    }
    if (pending) pending();
  };

  const findMatch = () => {
    if (!hasPlayer) {
      setGate({});
      return;
    }
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('queue:join', {}, (r) => {
      if (r?.ok) {
        setSearching(Date.now());
        setSearchSecs(0);
        setModal(null);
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
      setModal(null);
    });
  };

  const playCupMatch = (cupId, matchId) => {
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('cup:play', { cupId, matchId }, (r) => {
      if (!r?.ok) toast.error(r?.message || 'Không gọi được đối thủ');
      else if (!r.started) setOutgoing({ id: r.id, to: r.to, until: Date.now() + r.ttl });
    });
  };

  const createRoom = (roomMatchType = 'singles') => {
    if (!hasPlayer) {
      setGate({});
      return;
    }
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('room:create', { format, ranked: false, matchType: roomMatchType, botLevel: selectedBotLevel || 3 }, (r) => {
      if (!r?.ok) return toast.error(r?.message || 'Không tạo được phòng');
      setRoom(r);
    });
  };

  const swapRoomSeat = (seat) => {
    socketRef.current?.emit('room:swap-seat', { seat }, (r) => {
      if (r && !r.ok && r.message) toast.error(r.message);
    });
  };

  const setRoomBotLevel = (lvl) => {
    socketRef.current?.emit('room:set-bot-level', { level: lvl });
  };

  const startDoublesRoom = () => {
    socketRef.current?.emit('room:start', {}, (r) => {
      if (r && !r.ok) toast.error(r.message || 'Không thể bắt đầu trận');
    });
  };

  const closeRoom = () => {
    socketRef.current?.emit('room:close');
    setRoom(null);
  };

  const joinRoom = (code) => {
    if (!hasPlayer) {
      setGate({});
      return;
    }
    const c = String(code || '').trim().toUpperCase();
    if (c.length < 4) return toast.error('Nhập mã phòng gồm 5 ký tự');
    const s = socketRef.current;
    if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
    s.emit('room:join', { code: c }, (r) => {
      if (!r?.ok) toast.error(r?.message || 'Không vào được phòng');
      else if (r.room) setRoom(r.room);
    });
  };

  // Copy (or share on phones) a room link; creates the room first if needed.
  const shareRoom = async (to) => {
    const send = async (code) => {
      const text = `${to ? `${to}, ` : ''}vào đánh cầu với mình nhé! Mã phòng: ${code}`;
      const url = roomLink(code);
      try {
        if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
          await navigator.share({ title: 'Đấu cầu 3D', text, url });
        } else {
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

  const handleTournamentResult = (tourId, result) => {
    if (!tourId || !result) return;
    const prevRun = tourStore.activeRuns?.[tourId];
    if (!prevRun || prevRun.phase === 'finished') return;

    const games = Array.isArray(result.games) ? result.games : [];
    const myPoints = games.reduce((sum, g) => sum + Number(g?.[0] || 0), 0);
    const oppPoints = games.reduce((sum, g) => sum + Number(g?.[1] || 0), 0);
    const scoreText = games.length ? games.map((g) => `${g[0]}-${g[1]}`).join(' · ') : '';

    const nextRun = recordTournamentMatchResult(prevRun, {
      won: !!result.won,
      myPoints,
      oppPoints,
      scoreText,
      matchCoins: result.coinsGained || 0,
    });

    // Kept outside the run, so match history still knows the round after the run is reset
    const logged = nextRun.recentLogs?.[0];
    if (logged) logged.at = Date.now();
    updateTourStore((prev) => ({
      ...prev,
      activeRuns: { ...(prev.activeRuns || {}), [tourId]: nextRun },
      matchLog: logged
        ? [{ ...logged, tournamentId: tourId }, ...(prev.matchLog || [])].slice(0, 60)
        : prev.matchLog || [],
    }));

    if (nextRun.phase === 'finished') {
      setAwardRun(nextRun);
    } else {
      setFocusedTournamentId(tourId);
      setModal('bots');
      if (prevRun.phase === 'group' && nextRun.phase === 'semifinal') {
        toast.success('Chúc mừng! Bạn đã vượt qua Vòng bảng vào BÁN KẾT!', { duration: 4000 });
      } else if (prevRun.phase === 'semifinal' && nextRun.phase === 'final') {
        toast.success('Xuất sắc! Bạn đã giành vé vào CHUNG KẾT!', { duration: 4000 });
      }
    }
  };

  const watchMatch = useCallback(
    (matchId) => {
      if (!matchId) return;
      if (!hasPlayer) {
        setGate({ pending: () => setPendingWatch(matchId) });
        return;
      }
      const s = socketRef.current;
      if (!s?.connected) return toast.error('Chưa kết nối được máy chủ game');
      s.emit('spectate:join', { matchId }, (r) => {
        if (!r?.ok || !r.state) {
          toast.error(r?.message || 'Không vào xem được trận đấu');
          return;
        }
        setRoom(null);
        setSearching(null);
        setOutgoing(null);
        setIncoming(null);
        setChallengeTarget(null);
        setModal(null);
        setActive({
          mode: 'spectate',
          matchType: r.state.matchType === 'doubles' ? 'doubles' : 'singles',
          key: `spectate-${r.state.id}-${Date.now()}`,
          online: { socket: s, start: r.state },
        });
      });
    },
    [hasPlayer, setModal]
  );

  const shareWatch = async (matchId) => {
    if (!matchId) return;
    const url = watchLink(matchId);
    const text = 'Vào khán đài xem trận cầu lông 3D trực tiếp cùng mình nhé!';
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Khán đài Đấu cầu 3D', text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        toast.success('Đã chép link xem trực tiếp, gửi bạn bè vào cổ vũ nhé!');
      }
    } catch {
      /* share sheet closed */
    }
  };

  const exitMatch = (result = null) => {
    const wasSpectate = active?.mode === 'spectate';
    const spectateMatchId = wasSpectate ? active?.online?.start?.id : null;
    const finishedTourId = active?.tournamentId;
    const wasPractice = !!active?.isPractice;
    const wasCup = !!active?.online?.start?.cup;
    if (wasSpectate && spectateMatchId) {
      socketRef.current?.emit('spectate:leave', { matchId: spectateMatchId });
    }
    setActive(null);
    loadMe();
    loadBoard();
    loadShop();
    if (wasCup && !wasSpectate) {
      setModal('club');
    } else if (wasSpectate) {
      setModal('online');
    } else if (finishedTourId && result) {
      handleTournamentResult(finishedTourId, result);
    } else if (finishedTourId) {
      // Stopped mid-match: return cleanly to Tournament Hub with progress preserved!
      setFocusedTournamentId(finishedTourId);
      setModal('bots');
    } else if (wasPractice) {
      setModal('practice');
    }
  };

  const cycleFormat = () => {
    const idx = FORMAT_ORDER.indexOf(format);
    setFormat(FORMAT_ORDER[(idx + 1) % FORMAT_ORDER.length]);
  };

  const me = guestPlayer
    ? { name: guestPlayer.name, avatarUrl: '', rating: profile?.rating, country: 'VIE', flag: '🇻🇳' }
    : { name: profile?.nickname || user?.name || user?.username || 'Khách', avatarUrl: user?.avatarUrl, rating: profile?.rating, country: 'VIE', flag: '🇻🇳' };

  const onlineById = new Map(others.map((p) => [p.userId, p]));
  const boardById = useMemo(
    () => new Map((board || []).map((r) => [String(r.memberId || r._id || ''), r])),
    [board]
  );
  const invitees = clubNames
    .filter((m) => m.id && m.id !== myId)
    .filter((m) => !inviteFilter.trim() || m.name.toLowerCase().includes(inviteFilter.trim().toLowerCase()))
    .sort((a, b) => Number(onlineById.has(b.id)) - Number(onlineById.has(a.id)) || a.name.localeCompare(b.name, 'vi'));

  const tier = tierOf(profile?.rating ?? 1000);
  const currentBot = BOT_LEVELS[selectedBotLevel - 1] || BOT_LEVELS[0];
  const currentBotCoins = shop?.botCoins?.[selectedBotLevel - 1];

  if (active?.mode === 'training') {
    return (
      <TrainingView
        key={active.key}
        me={me}
        gear={shop?.equipped ? { stats: gearStats, ids: shop.equipped } : null}
        catalog={catalog}
        onComplete={(next) => {
          markTutorialDoneFor(myId);
          toast.success('Chúc mừng bạn tốt nghiệp sân luyện tập! 🏆');
          const after = afterTrainingRef.current;
          afterTrainingRef.current = null;
          if (next === 'play') {
            if (after) after();
            else startBot(selectedBotLevel);
          } else {
            setActive(null);
          }
        }}
        onSkip={() => {
          markTutorialDoneFor(myId);
          afterTrainingRef.current = null;
          setActive(null);
        }}
      />
    );
  }

  if (active) {
    return (
      <MatchView
        key={active.key}
        mode={active.mode}
        matchType={active.matchType || 'singles'}
        level={active.level}
        partnerLevel={active.partnerLevel}
        format={active.format}
        me={me}
        partner={active.partner}
        opponent={active.opponent}
        opponent2={active.opponent2}
        online={active.online}
        loggedIn={hasPlayer}
        guestToken={guestPlayer?.token}
        gear={shop?.equipped ? { stats: gearStats, ids: shop.equipped } : null}
        catalog={catalog}
        owned={shop?.owned}
        caps={shop?.caps}
        rewards={shop ? { botCoins: shop.botCoins, onlineCoins: shop.onlineCoins } : null}
        coins={shop?.coins ?? 0}
        revivePrice={shop?.revivePrice ?? 10}
        onCoins={setCoins}
        onExit={exitMatch}
        onWatchMatch={watchMatch}
        onShareWatch={shareWatch}
        tournamentRound={active.roundLabel || null}
        isPractice={!!active.isPractice}
        opponentChoices={active.isPractice ? tournamentByLevel(active.level).roster.filter((p) => p.name !== me.name && p.name !== active.partner?.name) : null}
        onChooseOpponent={active.isPractice ? choosePracticeOpponent : null}
        onPlayAgain={(lvl) => {
          loadMe();
          if (active.isPractice) {
            const nextLvl = lvl || active.level || 1;
            const keep = active.opponentPicked && nextLvl === active.level ? active.opponent : null;
            startPracticeBot(nextLvl, active.matchType || matchType, keep);
          } else {
            playBot(lvl || active.level || selectedBotLevel, active.matchType || matchType);
          }
        }}
      />
    );
  }

  // Unmount the Lobby 3D arena while any full-screen view is active so GPU stays light & Shop 3D owns the WebGL context.
  const showHubArena = !modal;
  const totalStars = totalStarsOf(profile?.botWins, tourStore.bestStars);
  const currentTour = tournamentByLevel(selectedBotLevel);
  const playerLevel = Math.max(
    1,
    Math.min(
      99,
      highestUnlockedLevel({ botWins: profile?.botWins, coins: shop?.coins ?? 0, tourStarsById: tourStore.bestStars }) +
        Math.floor(totalStars / 3),
    ),
  );
  const screenNavProps = {
    coins: shop?.coins ?? 0,
    stars: totalStars,
    isFullscreen,
    onToggleFullscreen: toggleFullscreen,
    onBack: goBack,
    onHome: goHome,
    onNavigate: setModal,
    muted,
    onToggleMuted: toggleMuted,
  };

  return (
    <div className="hub-root game-skin">
      {/* 3D Badminton Arena + Rotatable Athlete */}
      <div className="hub-stage-wrap">
        {showHubArena && (
          <AthleteStage
            count={1}
            looks={myLook}
            names={[me.name]}
            colors={['#10B981']}
            draggable
            arena
          />
        )}
      </div>
      <div className="hub-vignette" aria-hidden="true" />

      {/* ===== TOP HUD BAR (ARCADE SPORTS ROYAL BLUE GLOSSY HEADER) ===== */}
      <header className="hub-topbar">
        {/* Left: Glossy < CLB pill + Gold-trimmed Player Profile Pill */}
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to="/"
            className="hub-pill hub-pill-blue h-10 sm:h-11 px-3 sm:px-4 text-xs sm:text-sm font-black shrink-0"
            title="Thoát game, về trang web"
          >
            <svg className="w-4 h-4 shrink-0 text-cyan-200" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            <span className="hub-clb-text hidden sm:inline tracking-wider">Thoát</span>
          </Link>

          {hasPlayer ? (
            <button
              type="button"
              onClick={() => setModal('profile')}
              className="hub-pill hub-pill-gold h-10 sm:h-11 pl-1.5 pr-3.5 sm:pr-4 text-left cursor-pointer min-w-0 max-w-[205px] sm:max-w-[270px]"
              title="Xem hồ sơ & thống kê"
            >
              <Avatar src={user?.avatarUrl} name={me.name} size={34} ring="#FDE047" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs sm:text-sm font-black text-white truncate leading-snug py-0.5 drop-shadow">{me.name}</span>
                  {myRank && <span className="text-[11px] font-black text-amber-300 shrink-0">#{myRank}</span>}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[10.5px] font-black leading-none whitespace-nowrap text-amber-300">
                    <GameIcon name="trophy" /> {profile?.rating ?? 1000}
                  </span>
                  <span className="hidden sm:block flex-1 h-2 rounded-full bg-slate-950/65 border border-sky-300/35 overflow-hidden min-w-[60px]">
                    <span
                      className="block h-full rounded-full shadow-[0_0_8px_rgba(34,211,238,0.85)]"
                      style={{
                        width: `${Math.max(16, tier.progress * 100)}%`,
                        background: 'linear-gradient(90deg, #22D3EE, #34D399, #86EFAC)',
                      }}
                    />
                  </span>
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setGate({})}
              className="hub-pill hub-pill-gold h-10 sm:h-11 px-3.5 sm:px-4 text-xs sm:text-sm font-black cursor-pointer"
            >
              <span><GameIcon name="user" /></span>
              <span className="truncate">Đặt tên / Đăng nhập</span>
            </button>
          )}
        </div>

        {/* Right: Glossy Coins + Online (with emerald +) + Luyện tập + Cách chơi + Fullscreen */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setModal('shop')}
            className="hub-pill hub-pill-gold h-10 sm:h-11 pl-2 pr-1.5 sm:pl-2.5 sm:pr-2 cursor-pointer"
            title="Xu của bạn — bấm để mở Cửa hàng"
          >
            <img
              src={HUB_ICONS.coins}
              alt=""
              className="w-7 h-7 sm:w-8 sm:h-8 -my-1 object-contain drop-shadow-[0_2px_6px_rgba(250,204,21,0.55)] shrink-0"
              draggable="false"
            />
            <span className="font-mono text-xs sm:text-sm font-black text-amber-200 tabular-nums drop-shadow">
              {(shop?.coins ?? 0).toLocaleString('vi-VN')}
            </span>
            <span className="hub-plus-dot" aria-hidden="true">+</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('online')}
            className="hub-pill hub-pill-cyan h-10 sm:h-11 pl-2.5 pr-1.5 sm:pl-3 sm:pr-2 cursor-pointer"
            title="Sảnh người chơi đang online"
          >
            <span className="text-sm sm:text-base leading-none drop-shadow-[0_0_8px_rgba(56,189,248,0.8)] shrink-0" aria-hidden="true">
              <GameIcon name="users" className="text-cyan-200" />
            </span>
            <span className={`w-2 h-2 rounded-full shrink-0 ${conn === 'on' ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]' : 'bg-amber-400'}`} />
            <span className="text-xs sm:text-sm font-black text-white tabular-nums">{lobby.players.length}</span>
            <span className="hidden md:inline text-xs text-cyan-100 font-extrabold">online</span>
            {lobby.matches > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/30 border border-rose-300/60 px-1.5 py-0.5 text-[10px] font-black text-rose-100 leading-none">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                <span>{lobby.matches} LIVE</span>
              </span>
            )}
            <span className="hub-plus-dot hidden sm:inline-flex" aria-hidden="true">+</span>
          </button>

          <button
            type="button"
            onClick={() => startTraining()}
            className="hub-cap-btn hub-pill hub-pill-blue h-10 sm:h-11 px-2.5 sm:px-3.5 text-xs font-black text-sky-50 cursor-pointer"
            title="Vào sân luyện tập kỹ thuật 3D cùng HLV"
          >
            <span className="text-sm leading-none shrink-0"><GameIcon name="cap" /></span>
            <span className="hidden min-[1700px]:inline">Luyện tập</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('guide')}
            className="hub-pill hub-pill-blue h-10 sm:h-11 px-2.5 sm:px-3.5 text-xs font-black text-sky-50 cursor-pointer"
            title="Xem cách chơi, phím tắt và mẹo chỉnh hướng cầu"
          >
            <span className="inline-flex w-5 h-5 rounded-full bg-cyan-300/25 border border-cyan-200/70 text-white text-xs font-black items-center justify-center leading-none shrink-0">
              ?
            </span>
            <span className="hidden min-[1700px]:inline">Cách chơi</span>
          </button>

          <button
            type="button"
            onClick={toggleMuted}
            className="hub-pill hub-pill-circle hub-pill-blue h-10 w-10 sm:h-11 sm:w-11 justify-center text-sm sm:text-base text-white cursor-pointer"
            title={muted ? 'Bật nhạc và âm thanh' : 'Tắt nhạc và âm thanh'}
            aria-label={muted ? 'Bật nhạc và âm thanh' : 'Tắt nhạc và âm thanh'}
          >
            <GameIcon name={muted ? 'mute' : 'sound'} />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className={`hub-pill hub-pill-circle h-10 w-10 sm:h-11 sm:w-11 justify-center text-sm sm:text-base font-black cursor-pointer ${
              isFullscreen ? 'hub-pill-emerald text-emerald-200' : 'hub-pill-blue text-white'
            }`}
            title={isFullscreen ? 'Thoát toàn màn hình (F11 / Esc)' : 'Mở toàn màn hình (F11)'}
            aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Mở toàn màn hình'}
          >
            <GameIcon name={isFullscreen ? 'shrink' : 'expand'} />
          </button>
        </div>
      </header>

      {/* ===== TOP-CENTER: F11 BAR + LUXURY GOLDEN RECORD BANNER + LEVEL SHIELD ===== */}
      {((!isFullscreen && !fsHintDismissed) || records.smash || hasPlayer) && (
        <div className="hub-top-center px-3">
          {!isFullscreen && !fsHintDismissed && (
            <div className="hub-fs-banner">
              <span className="truncate flex items-center gap-1.5">
                <span aria-hidden="true"><GameIcon name="sound" /></span>
                {isTouchDevice ? (
                  <span>Bấm <b>Toàn màn hình</b> để xoay ngang chơi sân 3D đã hơn</span>
                ) : (
                  <span>Nhấn <kbd className="px-1.5 py-0.5 rounded bg-white/15 border border-white/20 font-mono font-black text-amber-300">F11</kbd> hoặc mở toàn màn hình để chơi đã hơn</span>
                )}
              </span>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="shrink-0 rounded-full bg-gradient-to-b from-emerald-300 via-emerald-500 to-emerald-600 hover:brightness-110 text-slate-950 font-black px-3 py-0.5 text-[11px] cursor-pointer shadow-[0_2px_8px_rgba(16,185,129,0.55)] border border-emerald-200/70"
              >
                Mở ngay
              </button>
              <button
                type="button"
                onClick={dismissFsHint}
                className="shrink-0 text-slate-300 hover:text-white px-0.5 cursor-pointer font-bold"
                aria-label="Ẩn gợi ý"
              >
                <GameIcon name="close" />
              </button>
            </div>
          )}

          {records.smash && (
            <div className="hub-record-stack">
              <div className="hub-record-ribbon">
                <GameIcon name="bolt" className="text-amber-200" />
                <span>Kỷ lục CLB:</span>
                <b className="text-white font-mono">{records.smash.kmh} km/h</b>
                <span className="opacity-95 truncate max-w-[140px]">- {records.smash.name}</span>
              </div>
              <div className="hub-level-shield">
                <GameIcon name="star" className="text-amber-300" />
                <span>Lv. {playerLevel}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== LEFT FLOATING RAIL ===== */}
      <aside className="hub-side-rail hub-side-left" aria-label="Tiện ích bên trái">
        <button type="button" onClick={() => setModal('leaderboard')} className="hub-side-tile">
          <img
            src={HUB_ICONS.trophy}
            alt=""
            className="hub-side-icon -mt-1 drop-shadow-[0_6px_14px_rgba(250,204,21,0.55)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Bảng XH</span>
        </button>
        <button type="button" onClick={() => setModal('recent')} className="hub-side-tile">
          <img
            src={HUB_ICONS.history}
            alt=""
            className="hub-side-icon drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Lịch sử</span>
        </button>
        <button type="button" onClick={() => (hasPlayer ? setModal('profile') : setGate({}))} className="hub-side-tile">
          <img
            src={HUB_ICONS.profile}
            alt=""
            className="hub-side-icon drop-shadow-[0_6px_12px_rgba(250,204,21,0.5)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Hồ sơ</span>
        </button>
        {daily && (
          <button type="button" onClick={() => setDailyOpen(true)} className="hub-side-tile" title="Điểm danh nhận xu mỗi ngày">
            <span className="hub-side-icon hub-side-glyph"><GameIcon name="gift" /></span>
            <span className="hub-side-tile-label">Điểm danh</span>
            {!daily.claimed && <span className="hub-side-badge">+{daily.rewards[daily.day]}</span>}
          </button>
        )}
      </aside>

      {/* ===== RIGHT FLOATING RAIL ===== */}
      <aside className="hub-side-rail hub-side-right" aria-label="Tiện ích bên phải">
        <button type="button" onClick={() => setModal('online')} className="hub-side-tile">
          <img
            src={HUB_ICONS.online}
            alt=""
            className="hub-side-icon -mt-1 drop-shadow-[0_4px_14px_rgba(56,189,248,0.65)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Online</span>
          {others.length > 0 && <span className="hub-side-badge">{others.length}</span>}
        </button>
        <button type="button" onClick={() => setModal('club')} className="hub-side-tile" title="Tạo CLB của bạn và tổ chức giải đấu">
          <span className="hub-side-icon hub-side-glyph"><GameIcon name="users" /></span>
          <span className="hub-side-tile-label">CLB</span>
        </button>
        <button type="button" onClick={() => setModal('bots')} className="hub-side-tile">
          <img
            src={HUB_ICONS.tournament}
            alt=""
            className="hub-side-icon drop-shadow-[0_4px_14px_rgba(250,204,21,0.55)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Giải đấu</span>
          {totalStars > 0 && <span className="hub-side-badge">{totalStars} ★</span>}
        </button>
        <button
          type="button"
          onClick={() => setModal('practice')}
          className="hub-side-tile"
          title="Tập luyện cùng Bot — chọn tự do 1 trong 5 độ khó"
        >
          <img
            src={HUB_ICONS.bot}
            alt=""
            className="hub-side-icon drop-shadow-[0_4px_12px_rgba(56,189,248,0.55)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Tập luyện</span>
          <span className="hub-side-badge is-info">{BOT_LEVELS.length} Cấp</span>
        </button>

        {hubShirts.length === 2 && (
          <div className="hub-jersey-card" role="group" aria-label="Chọn áo chính">
            <span className="hub-jersey-title">Áo chính</span>
            <div className="hub-jersey-grid">
              {hubShirts.map((shirt) => {
                const isPrimary = shop?.equipped?.shirt === shirt.id;
                return (
                  <button
                    key={shirt.id}
                    type="button"
                    disabled={switchingShirt}
                    onClick={() => selectPrimaryShirt(shirt)}
                    aria-pressed={isPrimary}
                    title={isPrimary ? `${shirt.name} (Đang là áo chính)` : `${shirt.name} — Bấm để đặt làm áo chính`}
                    className={`hub-jersey-btn ${isPrimary ? 'is-primary' : ''}`}
                  >
                    <span className="hub-jersey-art">
                      <GearArt item={shirt} size={42} />
                    </span>
                    <span className={`hub-jersey-tag ${isPrimary ? 'is-primary' : ''}`}>
                      {isPrimary ? 'CHÍNH' : 'PHỤ'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </aside>

      {/* ===== FLOATING LIVE QUEUE / ROOM STATUS ABOVE BOTTOM DOCK ===== */}
      {(searching || room) && (
        <div className="pointer-events-none absolute left-0 right-0 bottom-[132px] sm:bottom-[112px] z-20 flex justify-center px-3">
          {searching ? (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-amber-300/70 bg-[#0B3A8C]/95 backdrop-blur-md px-4 py-2.5 shadow-2xl">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span className="text-xs sm:text-sm font-bold text-white">
                Đang tìm đối thủ xếp hạng… <span className="font-mono text-emerald-300">{searchSecs}s</span>
              </span>
              <button type="button" onClick={cancelFind} className="rounded-lg border border-white/20 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                Huỷ
              </button>
              {searchSecs >= 25 && (
                <button
                  type="button"
                  onClick={() => {
                    cancelFind();
                    playBot(comfyLevel);
                  }}
                  className="rounded-lg bg-emerald-500 text-slate-950 px-2.5 py-1 text-xs font-black cursor-pointer"
                >
                  Đánh máy chờ
                </button>
              )}
            </div>
          ) : (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-sky-300/70 bg-[#0B3A8C]/95 backdrop-blur-md px-4 py-2.5 shadow-2xl">
              <span className="text-xs font-bold text-sky-300">PHÒNG</span>
              <span className="font-mono text-lg font-black tracking-[0.2em] text-white select-all">{room.code}</span>
              <button type="button" onClick={() => shareRoom()} className="rounded-lg bg-sky-500 text-slate-950 px-2.5 py-1 text-xs font-black cursor-pointer">
                <GameIcon name="link" /> Gửi link
              </button>
              <button type="button" onClick={closeRoom} className="rounded-lg border border-white/20 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                Đóng
              </button>
            </div>
          )}
        </div>
      )}

      {/* Subtle 360° drag-to-rotate hint */}
      {!searching && !room && (
        <div className="hub-rotate-hint">
          <span>Kéo để xoay nhân vật 360°</span>
        </div>
      )}

      {/* ===== BOTTOM 6-CARD ARCADE ACTION DOCK (SHOP | 4 GLOSSY CARDS | PLAY) ===== */}
      <footer className="hub-bottom">
        {/* 1. Big Left Emerald Glossy Button: SHOP */}
        <button type="button" onClick={() => setModal('shop')} className="hub-btn-shop">
          <span className="hub-hot-badge">HOT</span>
          <svg
            viewBox="0 0 24 24"
            className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 text-white drop-shadow-[0_4px_8px_rgba(0,45,18,0.5)]"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="9" cy="20" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="18" cy="20" r="1.5" fill="currentColor" stroke="none" />
            <path d="M2.5 4h2.5l2.4 11.2a1.8 1.8 0 001.8 1.4h8.9a1.8 1.8 0 001.7-1.3L21.5 7H6.2" />
          </svg>
          <span className="font-display text-xl sm:text-2xl font-black tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,45,15,0.65)]">
            SHOP
          </span>
        </button>

        {/* 2-5. Center 4 Glossy Royal-Blue Beveled Game Cards */}
        <div className="hub-slots">
          {/* Card 2: Court Mode 1v1 / 2v2 quick toggle */}
          <button
            type="button"
            onClick={() => selectMatchType(matchType === 'doubles' ? 'singles' : 'doubles')}
            onContextMenu={(e) => {
              e.preventDefault();
              cycleFormat();
            }}
            className={`hub-slot ${matchType === 'doubles' ? 'is-cyan' : ''}`}
            title="Bấm để chuyển nhanh giữa Đánh Đơn 1v1 và Đánh Đôi 2v2"
          >
            <span className="hub-slot-icon">
              <img src={HUB_ICONS.format} alt="" className="hub-slot-img" draggable="false" />
              <span className={`absolute -bottom-0.5 -right-0.5 px-1.5 py-0.5 rounded-full text-[8.5px] font-black leading-none shadow border ${matchType === 'doubles' ? 'bg-cyan-300 text-slate-950 border-white' : 'bg-emerald-400 text-slate-950 border-emerald-100'}`}>
                {matchType === 'doubles' ? '2V2' : FORMAT_BADGE[format] || '11'}
              </span>
            </span>
            <span className="hub-slot-body">
              <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300">Chế độ sân</span>
              <span className="font-display text-xs sm:text-sm font-black text-white leading-tight">
                {matchType === 'doubles' ? 'Đánh Đôi 2v2' : 'Đánh Đơn 1v1'}
              </span>
              <span className="text-[10px] text-sky-100/85 hidden lg:inline font-semibold">
                {matchType === 'doubles' ? 'Bạn + 1 Bot vs 2 Bot ↻' : 'Bấm đổi sang 2v2 ↻'}
              </span>
            </span>
          </button>

          {/* Card 3: Active BWF Tournament Card */}
          <button
            type="button"
            onClick={() => setModal('bots')}
            className="hub-slot is-active"
            title="Mở hệ thống 5 Giải Đấu Quốc Tế (Vietnam Open → World Cup)"
          >
            <span className="hub-slot-icon flex-col">
              <span className="text-2xl sm:text-3xl leading-none drop-shadow">{currentTour.flag}</span>
              <span className="mt-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 text-[8.5px] font-black leading-none shadow border border-amber-100/70">
                <GameIcon name="star" /> {totalStars}/{MAX_TOURNAMENT_STARS}
              </span>
            </span>
            <span className="hub-slot-body">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 truncate">
                Giải đấu<span className="hidden min-[1700px]:inline"> · {currentTour.tier}</span>
              </span>
              <span className="hub-slot-tour font-display text-xs sm:text-sm font-black text-white truncate max-w-full">
                {currentTour.name}
              </span>
              <span className="hub-slot-sub text-[10px] text-amber-200 font-bold hidden lg:inline truncate">
                {FORMAT_SHORT[format]} · +{currentBot.points}đ{currentBotCoins != null ? ` · +${currentBotCoins} xu` : ''}
              </span>
            </span>
          </button>

          {/* Card 4: Quick Ranked Matchmaking */}
          <button
            type="button"
            onClick={searching ? cancelFind : findMatch}
            disabled={hasPlayer && conn !== 'on'}
            className="hub-slot"
            title="Tìm trận xếp hạng 1v1 (ELO)"
          >
            <span className="hub-slot-icon">
              <img src={HUB_ICONS.trophy} alt="" className="hub-slot-img" draggable="false" />
            </span>
            <span className="hub-slot-body">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                {searching ? 'Đang ghép' : 'Xếp hạng'}
              </span>
              <span className="font-display text-xs sm:text-sm font-black text-white leading-tight">
                {searching ? `${searchSecs}s · Huỷ` : 'Tìm trận'}
              </span>
              <span className="mt-0.5 hidden lg:inline-block w-fit rounded-full bg-slate-950/45 border border-sky-300/25 px-2 py-0.5 text-[9.5px] font-bold text-sky-100">
                1v1 · 11đ
              </span>
            </span>
          </button>

          {/* Card 5: Private room / friends */}
          <button
            type="button"
            onClick={() => setModal('online')}
            className="hub-slot"
            title="Tạo phòng riêng hoặc nhập mã mời bạn bè"
          >
            <span className="hub-slot-icon">
              <img src={HUB_ICONS.friends} alt="" className="hub-slot-img" draggable="false" />
            </span>
            <span className="hub-slot-body">
              <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-cyan-300">
                <span>Bạn bè</span>
                {(room || others.length > 0) && <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shadow-[0_0_8px_#f43f5e]" />}
              </span>
              <span className="font-display text-xs sm:text-sm font-black text-white leading-tight">
                {room ? room.code : 'Phòng riêng'}
              </span>
              <span className="text-[10px] text-sky-100/85 hidden lg:inline font-semibold">Giao hữu</span>
            </span>
          </button>
        </div>

        {/* 6. Big Right Blazing Gold-Orange Button: PLAY */}
        <button type="button" onClick={() => playBot(selectedBotLevel)} className="hub-btn-play">
          <img
            src={HUB_ICONS.play}
            alt=""
            className="hub-play-burst object-contain"
            draggable="false"
          />
          <span className="flex items-center gap-1.5 font-display text-2xl sm:text-3xl font-black leading-none tracking-wide text-[#2A1402] drop-shadow-[0_1.5px_0_rgba(255,251,235,0.75)]">
            <img src={HUB_ICONS.play} alt="" className="hub-play-inline-icon object-contain" draggable="false" />
            <span>PLAY</span>
          </span>
          <span className="hub-play-sub">
            {currentTour.flag} {currentTour.name}
            <span className="hub-play-format"> · {matchType === 'doubles' ? '2v2' : '1v1'} · {FORMAT_SHORT[format]}</span>
          </span>
        </button>
      </footer>

      {/* ===================================================================== */}
      {/* FULL-SCREEN ARENA VIEWS (WITH BACK & HOME NAVIGATION)                 */}
      {/* ===================================================================== */}

      {/* 1. SHOP FULL SCREEN */}
      {modal === 'shop' && shop?.items && (
        <ArenaScreen
          screenId="shop"
          title="Cửa hàng trang bị"
          subtitle="Sắm vợt, giày, áo, quần từ các hãng & xoay thử 360° trực tiếp"
          icon={HUB_ICONS.shop}
          maxWidth="max-w-none"
          {...screenNavProps}
        >
          <ShopPanel
            shop={shop}
            playerName={me.name}
            hasPlayer={hasPlayer}
            onBuy={buyItem}
            onEquip={equipItem}
            onNeedPlayer={() => setGate({})}
          />
        </ArenaScreen>
      )}

      {/* 2. BWF WORLD TOUR — 5 TOURNAMENTS FULL SCREEN */}
      {modal === 'bots' && (
        <ArenaScreen
          screenId="bots"
          title="Giải đấu Quốc tế"
          subtitle="Vietnam Open → Malaysia Open → China Open → Asian Cup → BWF World Cup"
          icon={HUB_ICONS.tournament}
          maxWidth="max-w-7xl"
          fullStage
          {...screenNavProps}
        >
          <TournamentScreen
            botWins={profile?.botWins}
            coins={shop?.coins ?? 0}
            botCoins={shop?.botCoins}
            tourStore={tourStore}
            focusedTournamentId={focusedTournamentId}
            onFocusTournament={setFocusedTournamentId}
            selectedLevel={selectedBotLevel}
            matchType={matchType}
            partnerBotLevel={partnerBotLevel}
            format={format}
            onSelectMatchType={selectMatchType}
            onSelectPartnerBotLevel={setPartnerBotLevel}
            onSelectFormat={setFormat}
            onStartOrResumeTournament={openOrStartTournament}
            onPlayNextTournamentMatch={(tour, run, nextMatch) =>
              requirePlayer(() => startTournamentMatch(tour, run, nextMatch))
            }
            onResetTournamentRun={resetTournamentRun}
            onPreviewAwards={(tour) => {
              const r0 = tour.roster?.[0] || { name: 'Nguyễn Tiến Minh', flag: '🇻🇳' };
              const r1 = tour.roster?.[1] || { name: 'Lê Đức Phát', flag: '🇻🇳' };
              setAwardRun({
                id: `preview-${tour.id}`,
                tournamentId: tour.id,
                isPreview: true,
                placement: 'champion',
                userWins: (tour.groupMatches || 2) + 2,
                userLosses: 0,
                coinsEarned: tour.prizePool?.champion || 180,
                starsEarned: tour.starReward?.champion || 3,
                podium: {
                  first: { name: me.name || 'Bạn', flag: '🇻🇳', isUser: true },
                  second: { name: r0.name, flag: r0.flag, isUser: false },
                  third: { name: r1.name, flag: r1.flag, isUser: false },
                },
              });
            }}
          />
        </ArenaScreen>
      )}

      {/* 2B. FREE PRACTICE VS BOT (5 DIFFICULTY LEVELS) FULL SCREEN */}
      {modal === 'practice' && (
        <ArenaScreen
          screenId="practice"
          title="Tập luyện"
          subtitle="Chọn tự do 1 trong 5 cấp độ khó để rèn kỹ thuật đập cầu, phông cầu và đánh đôi cùng Bot"
          icon={HUB_ICONS.bot}
          maxWidth="max-w-6xl"
          {...screenNavProps}
        >
          <PracticeScreen
            matchType={matchType}
            format={format}
            partnerBotLevel={partnerBotLevel}
            profile={profile}
            botCoins={shop?.botCoins}
            onSelectMatchType={selectMatchType}
            onSelectFormat={setFormat}
            onSelectPartnerBotLevel={setPartnerBotLevel}
            onStartPracticeBot={startPracticeBot}
            onStartBasicTraining={() => startTraining()}
          />
        </ArenaScreen>
      )}

      {/* INTERNATIONAL BWF PODIUM AWARDS CEREMONY MODAL */}
      {awardRun && (
        <TournamentAwardsModal
          run={awardRun}
          userLook={myLook?.[0] || null}
          onConfirm={() => {
            const finished = awardRun;
            setAwardRun(null);
            if (finished.isPreview) return;
            updateTourStore((prev) => finalizeAndResetRun(prev, finished));
            setFocusedTournamentId(null);
            setModal('bots');
            toast.success('Đã lưu lịch sử giải đấu & làm mới bảng đấu!');
          }}
        />
      )}

      {/* 3. ONLINE LOBBY & PRIVATE ROOMS FULL SCREEN */}
      {modal === 'online' && (
        <ArenaScreen
          screenId="online"
          title="Online & Phòng riêng"
          subtitle="Tìm trận xếp hạng ELO, tạo phòng giao hữu hoặc thách đấu thành viên CLB"
          icon={HUB_ICONS.online}
          maxWidth="max-w-6xl"
          fullStage
          {...screenNavProps}
        >
          <OnlineLobbyScreen
            hasPlayer={hasPlayer}
            isAuthenticated={isAuthenticated}
            myId={myId}
            conn={conn}
            connError={connError}
            lobby={lobby}
            others={others}
            invitees={invitees}
            onlineById={onlineById}
            boardById={boardById}
            searching={searching}
            searchSecs={searchSecs}
            outgoing={outgoing}
            room={room}
            roomCode={roomCode}
            inviteFilter={inviteFilter}
            comfyLevel={comfyLevel}
            onOpenGate={() => setGate({})}
            onFindMatch={findMatch}
            onCancelFind={cancelFind}
            onPlayBotWait={(lvl) => {
              cancelFind();
              playBot(lvl);
            }}
            onCreateRoom={createRoom}
            onJoinRoom={joinRoom}
            onRoomCodeChange={setRoomCode}
            onSwapRoomSeat={swapRoomSeat}
            onSetRoomBotLevel={setRoomBotLevel}
            onStartDoublesRoom={startDoublesRoom}
            onShareRoom={shareRoom}
            onCloseRoom={closeRoom}
            onChallenge={setChallengeTarget}
            onWatchMatch={watchMatch}
            onInviteFilterChange={setInviteFilter}
          />
        </ArenaScreen>
      )}

      {/* 3B. PLAYER CLUBS & THEIR CUPS FULL SCREEN */}
      {modal === 'club' && (
        <ArenaScreen
          screenId="club"
          title="Câu lạc bộ"
          subtitle="Tạo CLB, mời bạn bè và tổ chức giải đấu online"
          icon={<GameIcon name="users" className="text-amber-300" />}
          maxWidth="max-w-6xl"
          {...screenNavProps}
        >
          <ClubScreen
            hasPlayer={hasPlayer}
            isMember={isMember}
            myId={myId}
            headers={guestHeaders(guestPlayer)}
            lobby={lobby}
            conn={conn}
            change={clubChange}
            inviteCode={clubCode}
            outgoing={outgoing}
            onInviteUsed={() => setClubCode(null)}
            onOpenGate={() => setGate({ pending: () => setModal('club') })}
            onPlayCupMatch={playCupMatch}
            onWatchMatch={watchMatch}
          />
        </ArenaScreen>
      )}

      {/* 4. LEADERBOARD FULL SCREEN */}
      {modal === 'leaderboard' && (
        <ArenaScreen
          screenId="leaderboard"
          title="Bảng xếp hạng CLB"
          subtitle="Cập nhật trực tiếp sau mỗi trận đấu"
          icon={HUB_ICONS.trophy}
          maxWidth="max-w-5xl"
          {...screenNavProps}
        >
          <Leaderboard board={board} records={records} myId={myId} myRank={myRank} profile={profile} isMember={hasPlayer} />
        </ArenaScreen>
      )}

      {/* 5. RECENT MATCHES FULL SCREEN */}
      {modal === 'recent' && (
        <ArenaScreen
          screenId="recent"
          title="Lịch sử trận gần đây"
          subtitle="10 trận đấu gần nhất của bạn"
          icon={HUB_ICONS.history}
          maxWidth="max-w-6xl"
          fullStage
          {...screenNavProps}
        >
          <MatchHistoryScreen
            recent={recent}
            myId={myId}
            hasPlayer={hasPlayer}
            tourStore={tourStore}
            onOpenGate={() => setGate({})}
            onGoPlay={() => setModal('bots')}
          />
        </ArenaScreen>
      )}

      {/* 6. PLAYER PROFILE FULL SCREEN */}
      {modal === 'profile' && hasPlayer && (
        <ArenaScreen
          screenId="profile"
          title="Hồ sơ tay vợt"
          subtitle="Thành tích, điểm hạng, cúp giải đấu và biệt danh trên sân"
          icon={HUB_ICONS.profile}
          maxWidth="max-w-5xl"
          fullStage
          {...screenNavProps}
        >
          <ProfileScreen
            me={me}
            user={user}
            isMember={isMember}
            guestPlayer={guestPlayer}
            profile={profile}
            myRank={myRank}
            tier={tier}
            coins={shop?.coins}
            coinsIcon={HUB_ICONS.coins}
            totalStars={totalStars}
            tourBestStars={tourStore.bestStars}
            onEditNickname={() => setNickOpen(true)}
            onOpenTournament={(lvl) => {
              setSelectedBotLevel(lvl);
              setModal('bots');
            }}
            onRenameGuest={() => {
              setModal(null);
              setGate({ rename: true });
            }}
          />
        </ArenaScreen>
      )}

      {/* 7. HOW TO PLAY FULL SCREEN */}
      {modal === 'guide' && (
        <ArenaScreen
          screenId="guide"
          title="Cách chơi & Hướng dẫn"
          subtitle="Phím điều khiển, kỹ thuật đánh cầu và luật thi đấu"
          icon={HUB_ICONS.play}
          maxWidth="max-w-4xl"
          {...screenNavProps}
        >
          <div className="glass-card p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4">
              <div>
                <div className="font-display text-base font-extrabold text-emerald-300">Sân luyện tập tương tác 3D</div>
                <div className="text-xs text-muted mt-0.5">
                  Thực hành từng động tác (Di chuyển, Phông, Bỏ nhỏ, Đập, Nhảy đập) và đấu thực chiến 2 quả cùng HLV.
                </div>
              </div>
              <button
                type="button"
                onClick={() => startTraining()}
                className="btn-primary px-4 py-2 text-xs sm:text-sm font-extrabold shrink-0 cursor-pointer"
              >
                <GameIcon name="shuttle" /> Luyện tập ngay
              </button>
            </div>
            <HowToPlayContent
              isTouch={isTouchDevice}
              revivePrice={shop?.revivePrice ?? 10}
              variant="hub"
              onClose={goBack}
            />
          </div>
        </ArenaScreen>
      )}

      {/* Challenge setup */}
      {challengeTarget && (
        <div className="modal-overlay" style={{ zIndex: 75 }} onClick={() => setChallengeTarget(null)}>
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
              <button type="button" onClick={() => setChallengeTarget(null)} className="btn-secondary flex-1 cursor-pointer">
                Huỷ
              </button>
              <button type="button" onClick={sendChallenge} className="btn-primary flex-1">
                Gửi lời thách đấu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Waiting for an answer */}
      {outgoing && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[75] rounded-2xl border border-border-color bg-card shadow-2xl px-4 py-3 flex items-center gap-3 animate-slide-up">
          <span className="text-xl"><GameIcon name="clock" /></span>
          <div className="text-sm text-main">
            Đang chờ <b>{outgoing.to.name}</b> nhận lời… {Math.max(0, Math.ceil((outgoing.until - Date.now()) / 1000))}s
          </div>
          <button
            type="button"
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
            <div className="text-4xl mb-2"><GameIcon name="swords" /></div>
            <div className="flex justify-center mb-2">
              <Avatar src={incoming.from.avatarUrl} name={incoming.from.name} size={56} />
            </div>
            <div className="font-display text-xl font-extrabold text-main">{incoming.from.name}</div>
            <div className="flex justify-center mt-1">
              <TierBadge rating={incoming.from.rating} />
            </div>
            <div className="text-sm text-muted mt-2">
              {incoming.cup ? `gọi bạn vào trận ${incoming.cup.round} · ${incoming.cup.name}` : 'thách đấu bạn'} · {FORMATS[incoming.format]?.label}
              {!incoming.cup && ` · ${incoming.ranked ? 'tính hạng' : 'giao hữu'}`}
            </div>
            <div className="mt-3 h-1.5 rounded-full bg-surface overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${Math.max(0, (incoming.until - Date.now()) / incoming.ttl) * 100}%` }} />
            </div>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => respond(false)} className="btn-secondary flex-1 cursor-pointer">
                Từ chối
              </button>
              <button type="button" onClick={() => respond(true)} className="btn-primary flex-1">
                Chiến luôn!
              </button>
            </div>
          </div>
        </div>
      )}

      {dailyOpen && daily && <DailyModal daily={daily} onClaim={claimDaily} onClose={() => setDailyOpen(false)} />}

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
    <div className="modal-overlay" style={{ zIndex: 80 }} onClick={onClose}>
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
        {error && <div className="mt-2 text-xs text-danger">{error}</div>}
        <div className="mt-4 flex gap-2">
          {current && (
            <button type="button" disabled={busy} onClick={() => submit('')} className="btn-secondary px-3 text-sm cursor-pointer">
              Bỏ
            </button>
          )}
          <button type="button" onClick={onClose} className="btn-secondary flex-1 text-sm cursor-pointer">
            Huỷ
          </button>
          <button type="submit" disabled={busy || value.trim().length < 2} className="btn-primary flex-1 text-sm disabled:opacity-50">
            Lưu
          </button>
        </div>
      </form>
    </div>
  );
}
