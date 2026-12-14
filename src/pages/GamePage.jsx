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
import TournamentAwardsModal from '../components/game/TournamentAwardsModal';
import AthleteStage from '../components/game/AthleteStage';
import HowToPlayContent from '../components/game/HowToPlayContent';
import { getGuest, registerGuest, clearGuest, guestHeaders } from '../game/guest';
import { BOT_LEVELS } from '../game/ai';
import {
  TOURNAMENTS,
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
import { lookOf } from '../game/gearUtil';

const STATUS_LABEL = {
  idle: 'Sẵn sàng',
  queue: 'Đang tìm trận',
  match: 'Đang thi đấu',
  bot: 'Đang đấu máy',
  room: 'Đang chờ trong phòng',
};
const FORMAT_ORDER = ['quick', 'standard', 'bo3'];
const FORMAT_SHORT = { quick: '11 điểm', standard: '21 điểm', bo3: 'BO3 · 11đ' };
const FORMAT_BADGE = { quick: '11', standard: '21', bo3: 'BO3' };
const HUB_ICONS = {
  shop: '/icon_game_01.png',
  format: '/icon_game_02.png',
  bot: '/icon_game_03.png',
  tournament: '/tournament_icon.png',
  trophy: '/icon_game_04.png',
  friends: '/icon_game_05.png',
  play: '/icon_game_06.png',
  history: '/icon_game_07.png',
  profile: '/icon_game_08.png',
  online: '/icon_game_09.png',
  coins: '/icon_game_10.png',
};
const roomLink = (code) => `${window.location.origin}/game?room=${code}`;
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
  const [selectedBotLevel, setSelectedBotLevel] = useState(1);
  const selectMatchType = (t) => {
    const next = t === 'doubles' ? 'doubles' : 'singles';
    setMatchType(next);
    try {
      localStorage.setItem('game_match_type', next);
    } catch {
      /* ignore */
    }
  };
  const botLevelInitRef = useRef(false);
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

  useEffect(() => {
    if (!botLevelInitRef.current && profile) {
      botLevelInitRef.current = true;
      const unlocked = highestUnlockedLevel({ botWins: profile.botWins, coins: shop?.coins ?? 0 });
      setSelectedBotLevel(unlocked);
    }
  }, [profile, shop?.coins]);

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

  const myLook = useMemo(() => [lookOf(shop?.equipped, catalog)], [shop?.equipped, catalog]);

  const setCoins = (c) => setShop((cur) => (cur ? { ...cur, coins: c } : cur));
  const buyItem = async (itemId) => {
    const r = await api.post('/game/shop/buy', { itemId }, { headers: guestHeaders(guestPlayer) });
    setShop((cur) => (cur ? { ...cur, coins: r.data.coins, owned: r.data.owned, equipped: r.data.equipped } : cur));
    socketRef.current?.emit('me:refresh');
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
    if (!hasPlayer || !profileLoaded || active || pendingRoom || autoTrainedRef.current) return;
    if (!isTutorialDoneFor(myId) && hasZeroMatches(profile)) {
      autoTrainedRef.current = true;
      startTraining();
    }
  }, [hasPlayer, profileLoaded, active, pendingRoom, myId, profile, startTraining]);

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

  const startPracticeBot = (lvl, mt = matchType) => {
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
      const opp1 = pickBot(safeLvl, used);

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
        });
      }
    });
  };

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
    if (!g.resumed && !isTutorialDoneFor(String(g.id)) && !pendingRoom) {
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

    updateTourStore((prev) => ({
      ...prev,
      activeRuns: { ...(prev.activeRuns || {}), [tourId]: nextRun },
    }));

    if (nextRun.phase === 'finished') {
      setAwardRun(nextRun);
    } else {
      setFocusedTournamentId(tourId);
      setModal('bots');
      if (prevRun.phase === 'group' && nextRun.phase === 'semifinal') {
        toast.success('🔥 Chúc mừng! Bạn đã vượt qua Vòng bảng vào BÁN KẾT!', { duration: 4000 });
      } else if (prevRun.phase === 'semifinal' && nextRun.phase === 'final') {
        toast.success('🏆 Xuất sắc! Bạn đã giành vé vào CHUNG KẾT!', { duration: 4000 });
      }
    }
  };

  const exitMatch = (result = null) => {
    const finishedTourId = active?.tournamentId;
    const wasPractice = !!active?.isPractice;
    setActive(null);
    loadMe();
    loadBoard();
    loadShop();
    if (finishedTourId && result) {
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
        caps={shop?.caps}
        rewards={shop ? { botCoins: shop.botCoins, onlineCoins: shop.onlineCoins } : null}
        coins={shop?.coins ?? 0}
        revivePrice={shop?.revivePrice ?? 10}
        onCoins={setCoins}
        onExit={exitMatch}
        tournamentRound={active.roundLabel || null}
        isPractice={!!active.isPractice}
        onPlayAgain={(lvl) => {
          loadMe();
          if (active.isPractice) {
            startPracticeBot(lvl || active.level || 1, active.matchType || matchType);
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
  const screenNavProps = {
    coins: shop?.coins ?? 0,
    stars: totalStars,
    isFullscreen,
    onToggleFullscreen: toggleFullscreen,
    onBack: goBack,
    onHome: goHome,
    onNavigate: setModal,
  };

  return (
    <div className="hub-root">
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

      {/* ===== TOP HUD BAR ===== */}
      <header className="hub-topbar">
        {/* Left: Back to club + Gold-trimmed Player Profile Pill */}
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to="/"
            className="hub-pill h-10 sm:h-11 px-2.5 sm:px-3.5 text-xs sm:text-sm font-extrabold shrink-0"
            title="Quay lại trang CLB"
          >
            <svg className="w-4 h-4 shrink-0 text-sky-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            <span className="hidden sm:inline tracking-wide">CLB</span>
          </Link>

          {hasPlayer ? (
            <button
              type="button"
              onClick={() => setModal('profile')}
              className="hub-pill hub-pill-gold h-10 sm:h-11 pl-1.5 pr-3 sm:pr-4 text-left cursor-pointer min-w-0 max-w-[195px] sm:max-w-[260px]"
              title="Xem hồ sơ & thống kê"
            >
              <Avatar src={user?.avatarUrl} name={me.name} size={32} ring="#F5C542" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs sm:text-sm font-extrabold text-white truncate leading-tight">{me.name}</span>
                  {myRank && <span className="text-[10px] font-black text-amber-300 shrink-0">#{myRank}</span>}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-[10.5px] font-extrabold leading-none whitespace-nowrap" style={{ color: tier.color }}>
                    {tier.icon} {profile?.rating ?? 1000}
                  </span>
                  <span className="hidden sm:block flex-1 h-1.5 rounded-full bg-black/45 border border-white/15 overflow-hidden min-w-[54px]">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(12, tier.progress * 100)}%`, background: 'linear-gradient(90deg, #34D399, #86EFAC)' }} />
                  </span>
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setGate({})}
              className="hub-pill hub-pill-gold h-10 sm:h-11 px-3 sm:px-4 text-xs sm:text-sm font-extrabold cursor-pointer"
            >
              <span>👤</span>
              <span className="truncate">Đặt tên / Đăng nhập</span>
            </button>
          )}
        </div>

        {/* Right: Gold Coins + Emerald Online + Fullscreen (F11) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setModal('shop')}
            className="hub-pill hub-pill-gold h-10 sm:h-11 px-2.5 sm:px-3.5 cursor-pointer"
            title="Xu của bạn — bấm để mở Cửa hàng"
          >
            <img
              src={HUB_ICONS.coins}
              alt=""
              className="w-7 h-7 sm:w-8 sm:h-8 -my-1 object-contain drop-shadow-[0_2px_6px_rgba(245,197,66,0.45)] shrink-0"
              draggable="false"
            />
            <span className="font-mono text-xs sm:text-sm font-black text-amber-300 tabular-nums">
              {(shop?.coins ?? 0).toLocaleString('vi-VN')}
            </span>
            <span className="hidden sm:inline-flex w-5 h-5 rounded-md bg-gradient-to-b from-emerald-400 to-emerald-600 text-white text-xs font-black items-center justify-center shadow">+</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('online')}
            className="hub-pill hub-pill-emerald h-10 sm:h-11 px-2.5 sm:px-3.5 cursor-pointer"
            title="Sảnh người chơi đang online"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${conn === 'on' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            <span className="text-xs sm:text-sm font-extrabold text-emerald-300 tabular-nums">{lobby.players.length}</span>
            <span className="hidden md:inline text-xs text-emerald-100/90 font-bold">online</span>
          </button>

          <button
            type="button"
            onClick={() => startTraining()}
            className="hub-pill h-10 sm:h-11 px-2.5 sm:px-3.5 text-xs font-extrabold text-emerald-200 cursor-pointer"
            title="Vào sân luyện tập kỹ thuật 3D cùng HLV"
          >
            <span className="text-sm leading-none shrink-0">🎓</span>
            <span className="hidden sm:inline">Luyện tập</span>
          </button>

          <button
            type="button"
            onClick={() => setModal('guide')}
            className="hub-pill h-10 sm:h-11 px-2.5 sm:px-3.5 text-xs font-extrabold text-sky-100 cursor-pointer"
            title="Xem cách chơi, phím tắt và mẹo chỉnh hướng cầu"
          >
            <span className="inline-flex w-5 h-5 rounded-full bg-sky-400/25 border border-sky-300/60 text-sky-200 text-xs font-black items-center justify-center leading-none shrink-0">
              ?
            </span>
            <span className="hidden sm:inline">Cách chơi</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className={`hub-pill h-10 sm:h-11 px-2.5 sm:px-3.5 text-xs font-extrabold cursor-pointer ${
              isFullscreen ? 'hub-pill-emerald text-emerald-300' : 'text-white'
            }`}
            title={isFullscreen ? 'Thoát toàn màn hình (F11 / Esc)' : 'Mở toàn màn hình để chơi (F11)'}
          >
            <span className="text-sm sm:text-base leading-none">{isFullscreen ? '⤓' : '⛶'}</span>
            <span className="hidden sm:inline">{isFullscreen ? 'Thu nhỏ' : 'F11'}</span>
          </button>
        </div>
      </header>

      {/* ===== TOP-CENTER: F11 BANNER + ATTACHED GOLDEN CLUB SMASH RIBBON ===== */}
      {((!isFullscreen && !fsHintDismissed) || records.smash) && (
        <div className="hub-top-center px-3">
          {!isFullscreen && !fsHintDismissed && (
            <div className="hub-fs-banner">
              <span className="truncate">
                {isTouchDevice ? (
                  <>💡 Bấm <b>Toàn màn hình</b> để xoay ngang chơi sân 3D đã hơn</>
                ) : (
                  <>💡 Nhấn <kbd className="px-1.5 py-0.5 rounded bg-white/15 border border-white/15 font-mono font-bold text-amber-300">F11</kbd> hoặc mở toàn màn hình để chơi đã hơn</>
                )}
              </span>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="shrink-0 rounded-full bg-gradient-to-b from-emerald-400 to-emerald-600 hover:brightness-110 text-slate-950 font-black px-2.5 py-0.5 text-[11px] cursor-pointer shadow"
              >
                Mở ngay
              </button>
              <button
                type="button"
                onClick={dismissFsHint}
                className="shrink-0 text-slate-400 hover:text-white px-0.5 cursor-pointer font-bold"
                aria-label="Ẩn gợi ý"
              >
                ✕
              </button>
            </div>
          )}

          {records.smash && (
            <div className="hub-record-ribbon">
              <span>⚡</span>
              <span>Kỷ lục CLB:</span>
              <b className="text-white font-mono">{records.smash.kmh} km/h</b>
              <span className="opacity-90 truncate max-w-[140px]">· {records.smash.name}</span>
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
            className="hub-side-icon -mt-2.5 drop-shadow-[0_6px_12px_rgba(245,184,46,0.48)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Bảng XH</span>
        </button>
        <button type="button" onClick={() => setModal('recent')} className="hub-side-tile">
          <img
            src={HUB_ICONS.history}
            alt=""
            className="hub-side-icon drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Lịch sử</span>
        </button>
        <button type="button" onClick={() => (hasPlayer ? setModal('profile') : setGate({}))} className="hub-side-tile">
          <img
            src={HUB_ICONS.profile}
            alt=""
            className="hub-side-icon drop-shadow-[0_4px_10px_rgba(245,158,11,0.45)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Hồ sơ</span>
        </button>
      </aside>

      {/* ===== RIGHT FLOATING RAIL ===== */}
      <aside className="hub-side-rail hub-side-right" aria-label="Tiện ích bên phải">
        <button type="button" onClick={() => setModal('online')} className="hub-side-tile">
          <img
            src={HUB_ICONS.online}
            alt=""
            className="hub-side-icon -mt-2 drop-shadow-[0_4px_12px_rgba(56,189,248,0.5)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Online</span>
          {others.length > 0 && <span className="hub-side-badge">{others.length}</span>}
        </button>
        <button type="button" onClick={() => setModal('bots')} className="hub-side-tile">
          <img
            src={HUB_ICONS.tournament}
            alt=""
            className="hub-side-icon drop-shadow-[0_4px_12px_rgba(245,184,46,0.5)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Giải đấu</span>
          <span className="hub-side-badge !bg-amber-400 !text-slate-950">★{totalStars}</span>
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
            className="hub-side-icon drop-shadow-[0_4px_10px_rgba(52,211,153,0.48)]"
            draggable="false"
          />
          <span className="hub-side-tile-label">Tập luyện</span>
          <span className="hub-side-badge !bg-emerald-400 !text-slate-950">5 Cấp</span>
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
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-emerald-400/60 bg-[#071A2F]/94 backdrop-blur-md px-4 py-2.5 shadow-2xl">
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
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-sky-400/60 bg-[#071A2F]/94 backdrop-blur-md px-4 py-2.5 shadow-2xl">
              <span className="text-xs font-bold text-sky-300">🏠 PHÒNG</span>
              <span className="font-mono text-lg font-black tracking-[0.2em] text-white select-all">{room.code}</span>
              <button type="button" onClick={() => shareRoom()} className="rounded-lg bg-sky-500 text-slate-950 px-2.5 py-1 text-xs font-black cursor-pointer">
                🔗 Gửi link
              </button>
              <button type="button" onClick={closeRoom} className="rounded-lg border border-white/20 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                Đóng
              </button>
            </div>
          )}
        </div>
      )}

      {/* Subtle curved 360° drag-to-rotate indicator beneath athlete */}
      {!searching && !room && (
        <div className="hub-rotate-hint">
          <svg width="160" height="16" viewBox="0 0 160 16" fill="none" aria-hidden="true" className="opacity-70">
            <path d="M18 4 C 46 14, 114 14, 142 4" stroke="rgba(226,232,240,0.75)" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M23 1 L16 4 L22 8" stroke="rgba(226,232,240,0.85)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M137 1 L144 4 L138 8" stroke="rgba(226,232,240,0.85)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Kéo nhân vật để xoay 360°</span>
        </div>
      )}

      {/* ===== BOTTOM ACTION DOCK (SHOP | 4 BEVELED GAME CARDS | PLAY) ===== */}
      <footer className="hub-bottom">
        {/* Big Left Green Button: SHOP */}
        <button type="button" onClick={() => setModal('shop')} className="hub-btn-shop">
          <span className="hub-hot-badge">HOT</span>
          <img
            src={HUB_ICONS.shop}
            alt=""
            className="w-12 h-12 sm:w-16 sm:h-16 -my-3 -ml-2 shrink-0 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.48)]"
            draggable="false"
          />
          <span className="font-display text-lg sm:text-2xl font-black tracking-wide text-amber-50">SHOP</span>
        </button>

        {/* Center 4 Horizontal Game Cards */}
        <div className="hub-slots">
          {/* Slot 1: Singles / Doubles quick toggle (with format badge) */}
          <button
            type="button"
            onClick={() => selectMatchType(matchType === 'doubles' ? 'singles' : 'doubles')}
            onContextMenu={(e) => {
              e.preventDefault();
              cycleFormat();
            }}
            className={`hub-slot ${matchType === 'doubles' ? 'ring-1 ring-sky-400/70' : ''}`}
            title="Bấm để chuyển nhanh giữa Đánh Đơn 1v1 và Đánh Đôi 2v2"
          >
            <span className="hub-slot-icon">
              <img src={HUB_ICONS.format} alt="" className="hub-slot-img" draggable="false" />
              <span className={`absolute -bottom-0.5 -right-0.5 px-1.5 py-0.5 rounded-full text-[8.5px] font-black leading-none shadow border ${matchType === 'doubles' ? 'bg-sky-400 text-slate-950 border-sky-100' : 'bg-emerald-400 text-slate-950 border-emerald-100'}`}>
                {matchType === 'doubles' ? '2V2' : FORMAT_BADGE[format] || '1V1'}
              </span>
            </span>
            <span className="hub-slot-body">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">Chế độ sân</span>
              <span className="font-display text-xs sm:text-sm font-black text-white leading-tight">
                {matchType === 'doubles' ? 'Đánh Đôi 2v2' : 'Đánh Đơn 1v1'}
              </span>
              <span className="text-[10px] text-slate-300/80 hidden lg:inline">
                {matchType === 'doubles' ? 'Bạn + 1 Bot vs 2 Bot ↻' : 'Bấm đổi sang 2v2 ↻'}
              </span>
            </span>
          </button>

          {/* Slot 2: BWF World Tour Tournament Picker */}
          <button
            type="button"
            onClick={() => setModal('bots')}
            className="hub-slot is-active"
            title="Mở hệ thống 5 Giải Đấu Quốc Tế (Vietnam Open → World Cup)"
          >
            <span className="hub-slot-icon flex-col">
              <span className="text-2xl sm:text-3xl leading-none drop-shadow">{currentTour.flag}</span>
              <span className="mt-0.5 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[8.5px] font-black leading-none shadow">
                ★ {totalStars}/{MAX_TOURNAMENT_STARS}
              </span>
            </span>
            <span className="hub-slot-body">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                Giải đấu · {currentTour.tier}
              </span>
              <span className="font-display text-xs sm:text-sm font-black text-white leading-tight truncate max-w-full">
                {currentTour.name}
              </span>
              <span className="text-[10px] text-amber-200 font-bold hidden lg:inline">
                {FORMAT_SHORT[format]} · +{currentBot.points}đ{currentBotCoins != null ? ` · +${currentBotCoins} xu` : ''}
              </span>
            </span>
          </button>

          {/* Slot 3: Quick Ranked Matchmaking */}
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
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                {searching ? 'Đang ghép' : 'Xếp hạng'}
              </span>
              <span className="font-display text-xs sm:text-sm font-black text-white leading-tight">
                {searching ? `${searchSecs}s · Huỷ` : '⚔️ Tìm trận'}
              </span>
              <span className="mt-0.5 hidden lg:inline-block w-fit rounded-full bg-black/35 border border-white/15 px-2 py-0.5 text-[9.5px] font-bold text-slate-200">
                1v1 · 11đ
              </span>
            </span>
          </button>

          {/* Slot 4: Private room / friends */}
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
              <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                <span>Bạn bè</span>
                {(room || others.length > 0) && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />}
              </span>
              <span className="font-display text-xs sm:text-sm font-black text-white leading-tight">
                {room ? `🏠 ${room.code}` : '🏠 Phòng riêng'}
              </span>
              <span className="text-[10px] text-slate-300/80 hidden lg:inline">🤝 Giao hữu</span>
            </span>
          </button>
        </div>

        {/* Big Right Gold Button: PLAY */}
        <button type="button" onClick={() => playBot(selectedBotLevel)} className="hub-btn-play">
          <img
            src={HUB_ICONS.play}
            alt=""
            className="hub-play-burst object-contain"
            draggable="false"
          />
          <span className="flex items-center gap-1.5 font-display text-xl sm:text-2xl font-black leading-none text-amber-950 drop-shadow-[0_1px_0_rgba(255,255,255,0.6)]">
            <img src={HUB_ICONS.play} alt="" className="hub-play-inline-icon object-contain" draggable="false" />
            <span>PLAY</span>
          </span>
          <span className="hub-play-sub">
            {currentTour.flag} {currentTour.name} · {matchType === 'doubles' ? '2v2' : '1v1'} · {FORMAT_SHORT[format]}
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
          maxWidth="max-w-5xl"
          {...screenNavProps}
        >
          {/* Mode, Partner Level & Format Controls */}
          <div className="rounded-2xl border border-white/15 bg-[#06152B]/85 backdrop-blur-md p-4 shadow-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">Chế độ:</span>
                <div className="inline-flex rounded-xl bg-black/45 border border-white/15 p-1 text-xs font-extrabold">
                  <button
                    type="button"
                    onClick={() => selectMatchType('singles')}
                    className={`rounded-lg px-3 py-1.5 cursor-pointer transition-colors ${
                      matchType !== 'doubles' ? 'bg-emerald-400 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    🏸 Đánh Đơn (1v1)
                  </button>
                  <button
                    type="button"
                    onClick={() => selectMatchType('doubles')}
                    className={`rounded-lg px-3 py-1.5 cursor-pointer transition-colors ${
                      matchType === 'doubles' ? 'bg-sky-400 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    👥 Đánh Đôi (2v2 · Cùng QG)
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => startTraining()}
                className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-xs font-extrabold text-emerald-200 transition-colors cursor-pointer"
              >
                🎓 Sân tập cơ bản cùng HLV →
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300 mr-1">Thể thức:</span>
                {FORMAT_ORDER.map((fid) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setFormat(fid)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                      format === fid
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-white/5 text-slate-300 border-white/15 hover:text-white'
                    }`}
                  >
                    {FORMATS[fid].label}
                  </button>
                ))}
              </div>

              {matchType === 'doubles' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300 mr-1">🤝 Bot đồng đội:</span>
                  {[
                    [0, 'Cùng cấp đối thủ'],
                    [1, 'Cấp 1'],
                    [2, 'Cấp 2'],
                    [3, 'Cấp 3'],
                    [4, 'Cấp 4'],
                    [5, 'Cấp 5'],
                  ].map(([lv, lbl]) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setPartnerBotLevel(lv)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                        partnerBotLevel === lv
                          ? 'bg-sky-400 text-slate-950 border-sky-300'
                          : 'bg-white/5 text-slate-300 border-white/15 hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5 Bot Difficulty Cards — All Unlocked for Free Practice */}
          <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {BOT_LEVELS.map((lv) => {
              const winsCount = Number(profile?.botWins?.[lv.id - 1] || 0);
              const coinReward = shop?.botCoins?.[lv.id - 1];
              const tourRef = tournamentByLevel(lv.id);
              return (
                <article
                  key={lv.id}
                  onClick={() => startPracticeBot(lv.id, matchType)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      startPracticeBot(lv.id, matchType);
                    }
                  }}
                  className="group rounded-2xl border border-white/15 bg-gradient-to-br from-[#0A203E]/95 to-[#061224]/95 hover:border-emerald-400/60 p-4 shadow-xl transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
                  style={{ boxShadow: `inset 0 1px 0 rgba(255,255,255,0.08)` }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[10.5px] font-black uppercase tracking-wider text-slate-950"
                        style={{ backgroundColor: lv.color }}
                      >
                        Độ khó {lv.id} / 5
                      </span>
                      <span className="text-amber-300 text-xs tracking-widest" aria-label={`${lv.id} sao`}>
                        {'★'.repeat(lv.id)}
                        <span className="text-white/20">{'★'.repeat(5 - lv.id)}</span>
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-black text-white mt-2.5 group-hover:text-emerald-300 transition-colors">
                      {lv.name}
                    </h3>
                    <p className="text-xs text-slate-300/85 mt-1 leading-relaxed">{lv.desc}</p>

                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {(tourRef?.roster || []).slice(0, 3).map((p) => (
                        <span
                          key={p.name}
                          className="rounded-md bg-white/[0.06] border border-white/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-200"
                        >
                          {p.flag} {p.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <div className="text-[11px] font-bold text-slate-300">
                      {winsCount > 0 ? (
                        <span className="text-emerald-300">✓ Đã thắng {winsCount} lần</span>
                      ) : (
                        <span className="text-slate-400">Chưa thắng</span>
                      )}
                      {coinReward != null && (
                        <span className="ml-2 text-amber-300 font-mono">+{coinReward} xu</span>
                      )}
                    </div>
                    <span className="rounded-lg bg-emerald-400 group-hover:bg-emerald-300 text-slate-950 px-3 py-1.5 text-xs font-black shadow">
                      Đấu tập →
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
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
          title="Đấu Online & Phòng riêng"
          subtitle="Tìm trận xếp hạng ELO, tạo phòng giao hữu hoặc thách đấu thành viên CLB"
          icon={HUB_ICONS.online}
          maxWidth="max-w-4xl"
          {...screenNavProps}
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <span className="text-xs font-bold text-muted">
              {lobby.players.length} người online{lobby.matches > 0 ? ` · ${lobby.matches} trận đang diễn ra` : ''}
            </span>
            <span
              className={`text-[11px] font-bold rounded-full px-2.5 py-1 ${
                conn === 'on' ? 'bg-primary/15 text-primary' : conn === 'off' ? 'bg-surface text-muted' : 'bg-warn/15 text-warn'
              }`}
            >
              {conn === 'on' ? '● Đã kết nối' : conn === 'off' ? 'Cần có tên' : conn === 'error' ? 'Lỗi kết nối' : 'Đang kết nối…'}
            </span>
          </div>

          {!hasPlayer ? (
            <div className="flex flex-col items-center justify-center text-center rounded-2xl bg-surface p-6">
              <div className="text-4xl mb-2">🏸</div>
              <div className="font-bold text-main">Đăng nhập hoặc đặt tên để đấu online</div>
              <p className="text-sm text-muted mt-1">Tìm trận xếp hạng, thách đấu bạn bè, leo từ Đồng lên Thách đấu.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {!isAuthenticated && (
                  <Link to="/login" className="btn-primary">
                    Đăng nhập (khuyên dùng)
                  </Link>
                )}
                <button type="button" onClick={() => setGate({})} className="btn-secondary cursor-pointer">
                  Đặt tên để chơi
                </button>
              </div>
            </div>
          ) : (
            <>
              {connError && <div className="mb-3 rounded-xl bg-warn/10 border border-warn/30 px-3 py-2 text-sm text-warn">{connError}</div>}

              {searching ? (
                <div className="rounded-2xl border border-primary/40 bg-primary/10 p-4 text-center">
                  <div className="font-bold text-main">Đang tìm đối thủ cân sức… {searchSecs}s</div>
                  <div className="text-xs text-muted mt-0.5">
                    {lobby.queue > 1 ? `${lobby.queue} người đang chờ ghép` : 'Mời bạn bè vào game để ghép nhanh hơn'}
                  </div>
                  <div className="mt-3 flex gap-2 justify-center">
                    <button type="button" onClick={cancelFind} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
                      Huỷ tìm trận
                    </button>
                    {searchSecs >= 25 && (
                      <button
                        type="button"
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
                <button type="button" onClick={findMatch} disabled={conn !== 'on'} className="btn-primary w-full py-3 text-base disabled:opacity-50">
                  ⚔️ Tìm trận xếp hạng (1 ván · 11 điểm)
                </button>
              )}

              {/* Private room (Singles 1v1 or Doubles 2v2 with flexible 2-4 players + auto-bot fill) */}
              {room ? (
                <div className="mt-4 rounded-2xl border border-sky-400/40 bg-sky-400/10 p-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-bold tracking-[0.14em] text-muted">
                      {room.matchType === 'doubles' ? '👥 PHÒNG ĐÁNH ĐÔI 2V2' : 'PHÒNG CỦA BẠN'} · {FORMATS[room.format]?.label}
                    </div>
                    <span className="text-[11px] text-sky-300 font-semibold">
                      {room.matchType === 'doubles'
                        ? `${(room.seats || []).filter(Boolean).length}/4 người trong phòng`
                        : 'Đang chờ người vào…'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="font-mono text-3xl font-extrabold tracking-[0.3em] text-main select-all">{room.code}</div>
                    <span className="relative flex w-3 h-3">
                      <span className="absolute inset-0 rounded-full bg-sky-400 animate-ping" />
                      <span className="relative w-3 h-3 rounded-full bg-sky-400" />
                    </span>
                  </div>

                  {room.matchType === 'doubles' && (
                    <div className="mt-3 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { label: 'ĐỘI A (XANH)', color: 'border-emerald-400/35 bg-emerald-500/10', seats: [0, 2] },
                          { label: 'ĐỘI B (CAM)', color: 'border-orange-400/35 bg-orange-500/10', seats: [1, 3] },
                        ].map((team) => (
                          <div key={team.label} className={`rounded-xl border p-2.5 ${team.color}`}>
                            <div className="text-[10px] font-extrabold tracking-wider text-muted mb-1.5">{team.label}</div>
                            <div className="space-y-1.5">
                              {team.seats.map((seatIdx) => {
                                const p = room.seats?.[seatIdx];
                                return p ? (
                                  <div key={seatIdx} className="flex items-center gap-2 rounded-lg bg-black/25 px-2 py-1.5 text-xs font-bold text-main">
                                    <Avatar src={p.avatarUrl} name={p.name} size={22} />
                                    <span className="truncate flex-1">{p.name}{p.userId === room.host ? ' 👑' : ''}</span>
                                  </div>
                                ) : (
                                  <button
                                    key={seatIdx}
                                    type="button"
                                    onClick={() => swapRoomSeat(seatIdx)}
                                    className="w-full text-left rounded-lg border border-dashed border-white/20 hover:border-sky-300/60 hover:bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-muted transition-colors cursor-pointer"
                                  >
                                    🤖 Ghế trống (Bot Cấp {room.botLevel || 3}) · Bấm để chuyển
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>

                      {room.host === myId && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="font-bold text-muted">Cấp Bot bù chỗ trống:</span>
                          {[1, 2, 3, 4, 5].map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => setRoomBotLevel(lvl)}
                              className={`rounded-full px-2 py-0.5 font-bold border cursor-pointer ${
                                (room.botLevel || 3) === lvl ? 'bg-sky-400 text-slate-950 border-transparent' : 'border-border-color text-main'
                              }`}
                            >
                              C{lvl}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    {room.matchType === 'doubles' && room.host === myId && (
                      <button
                        type="button"
                        onClick={startDoublesRoom}
                        disabled={(room.seats || []).filter(Boolean).length < 2}
                        className="btn-primary flex-1 py-2 text-sm disabled:opacity-45"
                      >
                        ▶ Bắt đầu trận 2v2
                      </button>
                    )}
                    <button type="button" onClick={() => shareRoom()} className="btn-primary flex-1 py-2 text-sm">
                      🔗 Gửi link mời
                    </button>
                    <button type="button" onClick={closeRoom} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
                      {room.host === myId ? 'Đóng phòng' : 'Rời phòng'}
                    </button>
                  </div>
                  <div className="mt-2 text-[11px] text-muted">
                    {room.matchType === 'doubles'
                      ? 'Phòng Đôi 2–4 người: bấm vào ghế trống để đổi đội (2 người cùng phe đánh 2 Bot, hoặc 1+Bot vs 1+Bot, hoặc đủ 4 người). Ghế trống tự bù Bot khi bắt đầu!'
                      : 'Giao hữu, không tính hạng. Ai mở link hoặc nhập mã trước sẽ vào đấu với bạn.'}
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  <div className="grid sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => createRoom('singles')}
                      disabled={conn !== 'on' || !!searching}
                      className="btn-secondary px-3 py-2 text-sm cursor-pointer disabled:opacity-50"
                    >
                      🏠 Tạo phòng Đơn 1v1
                    </button>
                    <button
                      type="button"
                      onClick={() => createRoom('doubles')}
                      disabled={conn !== 'on' || !!searching}
                      className="btn-secondary px-3 py-2 text-sm cursor-pointer disabled:opacity-50 border-sky-400/40 text-sky-300"
                    >
                      👥 Tạo phòng Đôi 2v2
                    </button>
                  </div>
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
                      placeholder="Nhập mã phòng (5 ký tự)"
                      className="input-field min-w-0 flex-1 py-2 font-mono tracking-[0.2em] uppercase"
                      aria-label="Mã phòng"
                    />
                    <button type="submit" disabled={conn !== 'on' || roomCode.length < 5} className="btn-primary px-4 py-2 text-sm disabled:opacity-50">
                      Vào
                    </button>
                  </form>
                </div>
              )}

              {/* Online players */}
              <div className="mt-5 text-xs font-bold tracking-[0.14em] text-muted">ĐANG ONLINE ({others.length})</div>
              <div className="mt-2 max-h-[240px] overflow-y-auto space-y-1.5">
                {others.length === 0 && <div className="text-sm text-muted text-center py-5">Chưa có ai khác. Rủ hội vào đánh nào!</div>}
                {others.map((p) => (
                  <div key={p.userId} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2">
                    <div className="relative">
                      <Avatar src={p.avatarUrl} name={p.name} size={34} />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--bg-surface)] ${
                          p.status === 'idle' ? 'bg-emerald-400' : p.status === 'match' ? 'bg-red-400' : 'bg-yellow-400'
                        }`}
                      />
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
                      type="button"
                      disabled={(p.status !== 'idle' && p.status !== 'room') || !!outgoing || !!searching}
                      onClick={() => setChallengeTarget(p)}
                      className="rounded-lg bg-primary/15 text-primary px-3 py-1.5 text-xs font-bold hover:bg-primary/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Thách đấu
                    </button>
                  </div>
                ))}
              </div>

              {/* Invite club members */}
              {invitees.length > 0 && (
                <details className="mt-4 group">
                  <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-bold tracking-[0.14em] text-muted">
                    <span>MỜI THÀNH VIÊN CLB ({invitees.length})</span>
                    <span className="transition-transform group-open:rotate-180">▾</span>
                  </summary>
                  <input value={inviteFilter} onChange={(e) => setInviteFilter(e.target.value)} placeholder="Tìm thành viên…" className="input-field mt-2 py-2 text-sm" />
                  <div className="mt-2 max-h-[220px] overflow-y-auto space-y-1.5">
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
                              type="button"
                              disabled={(on.status !== 'idle' && on.status !== 'room') || !!outgoing || !!searching}
                              onClick={() => setChallengeTarget(on)}
                              className="rounded-lg bg-primary/15 text-primary px-3 py-1.5 text-xs font-bold hover:bg-primary/25 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                            >
                              Thách đấu
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => shareRoom(m.name)}
                              disabled={conn !== 'on'}
                              className="rounded-lg border border-border-color px-3 py-1.5 text-xs font-bold text-main hover:bg-surface-hover cursor-pointer disabled:opacity-40"
                            >
                              🔗 Gửi link
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </>
          )}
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
          maxWidth="max-w-4xl"
          {...screenNavProps}
        >
          {!hasPlayer ? (
            <div className="text-sm text-muted py-8 text-center">Đăng nhập hoặc đặt tên để lưu và xem lịch sử thi đấu của bạn.</div>
          ) : recent.length === 0 ? (
            <div className="text-sm text-muted py-8 text-center">Chưa có trận nào. Ra sân thôi!</div>
          ) : (
            <div className="space-y-1.5">
              {recent.map((m) => {
                const rawIdx = m.players.findIndex((p) => String(p.member) === myId);
                const myIdx = rawIdx >= 0 ? rawIdx : 0;
                const isDbl = m.matchType === 'doubles' || m.players.length >= 4;
                const myTeam = m.players[myIdx]?.team ?? (myIdx & 1);
                const won = m.winner === myTeam;
                const g = (m.games || []).map((x) => (myTeam === 0 ? x : [x[1], x[0]]));
                let title;
                if (isDbl) {
                  const partner = m.players.find((p, i) => i !== myIdx && (p.team ?? (i & 1)) === myTeam);
                  const opps = m.players.filter((p, i) => (p.team ?? (i & 1)) !== myTeam);
                  const oppLabel = opps.map((o) => o.name || `Bot C${o.bot || 1}`).join(' & ');
                  title = `👥 Đôi${partner?.name ? ` (+${partner.name})` : ''} vs ${oppLabel}`;
                } else {
                  const opp = m.players[1 - myIdx] || {};
                  title = m.mode === 'bot' ? `🤖 ${opp.name && !/^Bot cấp \d$/.test(opp.name) ? opp.name : BOT_LEVELS[(opp.bot || 1) - 1]?.bots[0]}` : `vs ${opp.name}`;
                }
                return (
                  <div key={m._id} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2.5">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold ${won ? 'bg-primary/20 text-primary' : 'bg-danger/15 text-danger'}`}>
                      {won ? 'T' : 'B'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-main break-words leading-snug">{title}</div>
                      <div className="text-[11px] text-muted font-mono">
                        {g.map((x) => x.join('-')).join(' · ')} {m.endedBy === 'forfeit' ? '· bỏ cuộc' : ''}
                      </div>
                    </div>
                    {m.mode === 'pvp' && rawIdx >= 0 && m.players[myIdx]?.ratingDelta !== 0 && (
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
        </ArenaScreen>
      )}

      {/* 6. PLAYER PROFILE FULL SCREEN */}
      {modal === 'profile' && hasPlayer && (
        <ArenaScreen
          screenId="profile"
          title="Hồ sơ tay vợt"
          subtitle="Thành tích, điểm hạng, cúp giải đấu và biệt danh trên sân"
          icon={HUB_ICONS.profile}
          maxWidth="max-w-4xl"
          {...screenNavProps}
        >
          <div className="glass-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Avatar src={user?.avatarUrl} name={me.name} size={56} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="font-bold text-main text-lg break-words leading-snug">{me.name}</div>
                {isMember && (
                  <button
                    type="button"
                    onClick={() => setNickOpen(true)}
                    className="shrink-0 rounded-md px-2 py-0.5 text-xs font-bold text-primary hover:bg-primary/10 cursor-pointer"
                  >
                    ✏️ {profile?.nickname ? 'Sửa' : 'Biệt danh'}
                  </button>
                )}
              </div>
              {isMember && profile?.nickname && <div className="text-xs text-muted">{user?.name}</div>}
              <div className="flex items-center gap-2 mt-1">
                <TierBadge rating={profile?.rating ?? 1000} />
                <span className="font-mono text-sm text-main font-bold">{profile?.rating ?? 1000}</span>
              </div>
            </div>
            {myRank && (
              <div className="text-right">
                <div className="text-[10px] text-muted font-bold">HẠNG</div>
                <div className="font-display text-2xl font-extrabold text-main">#{myRank}</div>
              </div>
            )}
          </div>

          <div className="mt-4">
            <div className="flex justify-between text-xs text-muted mb-1">
              <span>{tier.name}</span>
              <span>{tier.next ? `còn ${tier.toNext} điểm lên ${tier.next.name}` : 'Đỉnh cao!'}</span>
            </div>
            <div className="h-2.5 rounded-full bg-surface overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${tier.progress * 100}%`, background: tier.color }} />
            </div>
          </div>

          {shop?.coins != null && (
            <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-300/30 bg-amber-300/10 px-3.5 py-2.5">
              <span className="text-xs font-bold tracking-[0.12em] text-muted">TIỀN THƯỞNG</span>
              <span className="inline-flex items-center gap-1.5 font-mono font-extrabold text-amber-500 dark:text-amber-300">
                <img src={HUB_ICONS.coins} alt="" className="w-5 h-5 object-contain" draggable="false" />
                {shop.coins.toLocaleString('vi-VN')} xu
              </span>
            </div>
          )}

          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-surface py-2.5">
              <div className="font-mono font-bold text-main">{profile?.wins ?? 0}-{profile?.losses ?? 0}</div>
              <div className="text-[10px] text-muted font-semibold">THẮNG-THUA</div>
            </div>
            <div className="rounded-xl bg-surface py-2.5">
              <div className="font-mono font-bold text-main">{profile?.streak ? `🔥${profile.streak}` : '0'}</div>
              <div className="text-[10px] text-muted font-semibold">CHUỖI THẮNG</div>
            </div>
            <div className="rounded-xl bg-surface py-2.5">
              <div className="font-mono font-bold text-main">{profile?.maxSmash || '–'}</div>
              <div className="text-[10px] text-muted font-semibold">ĐẬP KM/H</div>
            </div>
          </div>

          {/* Tournament Trophy Cabinet inside Profile */}
          <div className="mt-5 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">🏆 Thành tích Giải đấu BWF</span>
              <span className="text-xs font-bold text-slate-300 tabular-nums">★ {totalStars} / {MAX_TOURNAMENT_STARS}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {TOURNAMENTS.map((t) => {
                const st = tournamentStatus(t, { botWins: profile?.botWins, coins: shop?.coins ?? 0 });
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setModal('bots')}
                    className={`rounded-xl border p-2.5 text-center transition-colors cursor-pointer ${
                      st.conquered
                        ? 'border-amber-400/40 bg-amber-400/10 hover:bg-amber-400/15'
                        : 'border-white/10 bg-white/[0.03] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <div className="text-xl leading-none">{st.unlocked ? t.flag : '🔒'}</div>
                    <div className="text-[11px] font-extrabold text-white mt-1 truncate">{t.name}</div>
                    <div className="text-[10.5px] font-bold text-amber-300 mt-0.5 tabular-nums">
                      ★ {st.stars}/{t.maxStars}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {guestPlayer && (
            <div className="mt-4 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-muted leading-relaxed">
              Bạn đang chơi với tên <b className="text-main">{guestPlayer.name}</b> (khách). Thành tích vẫn được lưu; <b className="text-primary">đăng nhập</b> để gắn với tài khoản CLB và không lo mất khi đổi máy.
              <div className="mt-2.5 flex gap-2">
                <Link to="/login" className="btn-primary px-3 py-1.5 text-xs">
                  Đăng nhập
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setModal(null);
                    setGate({ rename: true });
                  }}
                  className="btn-secondary px-3 py-1.5 text-xs cursor-pointer"
                >
                  Đổi tên
                </button>
              </div>
            </div>
          )}
          </div>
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
                <div className="font-display text-base font-extrabold text-emerald-300">🎓 Sân luyện tập tương tác 3D</div>
                <div className="text-xs text-muted mt-0.5">
                  Thực hành từng động tác (Di chuyển, Phông, Bỏ nhỏ, Đập, Nhảy đập) và đấu thực chiến 2 quả cùng HLV.
                </div>
              </div>
              <button
                type="button"
                onClick={() => startTraining()}
                className="btn-primary px-4 py-2 text-xs sm:text-sm font-extrabold shrink-0 cursor-pointer"
              >
                🏸 Luyện tập ngay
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
          <span className="text-xl">⏳</span>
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
