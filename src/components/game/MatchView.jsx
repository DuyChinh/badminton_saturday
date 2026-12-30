import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Engine } from '../../game/engine';
import { Renderer3D } from '../../game/renderer3d';
import { ArenaAudio } from '../../game/audio';
import { Bot, DoublesCoordinator, BOT_LEVELS, MAX_BOT_LEVEL } from '../../game/ai';
import { FORMATS, teamOf } from '../../game/physics';
import { commentate, streakLine } from '../../game/commentary';
import { getRtt } from '../../game/net';
import { tierOf } from '../../game/ranks';
import api from '../../api/axios';
import VictoryCelebration from './VictoryCelebration';
import VersusIntro from './VersusIntro';
import HowToPlayContent from './HowToPlayContent';
import { lookOf, statsOf, pickContrastingBotGear } from '../../game/gearUtil';
import { findPlayerCountry, countryEmoji } from '../../game/flags';

// Movement is relative to the screen: up = toward the net, right = screen right.
const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  KeyJ: 'power',
  KeyZ: 'power',
  KeyK: 'soft',
  KeyX: 'soft',
  KeyL: 'smash',
  Space: 'jump',
};
const MOVE_KEYS = ['up', 'down', 'left', 'right'];
// On-screen D-pad for PC (cross layout): [dir, arrow, key hint, grid cell]
const DPAD = [
  ['up', '▲', 'W', '1 / 2'],
  ['left', '◀', 'A', '2 / 1'],
  ['down', '▼', 'S', '2 / 2'],
  ['right', '▶', 'D', '2 / 3'],
];
// Glossy 3D Arcade Sports stroke buttons (identical on phone & PC): [action, label, key hint, CSS variant]
const STROKES = [
  ['power', 'PHÔNG', 'J', 'is-orb is-power'],
  ['smash', 'ĐẬP', 'L', 'is-orb is-smash'],
  ['soft', 'NHẸ', 'K', 'is-orb is-soft'],
  ['jump', 'NHẢY', 'SPACE', 'is-oval is-jump'],
];

const EMOTES = ['🔥', '👏', '😂', '😱', '💪', '🙏', '😤', '🏸'];
const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

function initials(name = '') {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function Avatar({ src, name, color, size = 28 }) {
  if (src) return <img src={src} alt="" className="rounded-full object-cover shrink-0" style={{ width: size, height: size, boxShadow: `0 0 0 2px ${color}` }} />;
  return (
    <span className="rounded-full flex items-center justify-center font-bold text-[12px] shrink-0" style={{ width: size, height: size, background: color, color: '#04231A' }}>
      {initials(name)}
    </span>
  );
}

// mode 'bot': { level, format }. mode 'online': { socket, start } where start is the server's match:start payload.
// gear: { stats: {power, control, speed, endurance}, ids: {racket, shoes, shirt, shorts} } of the local player
// catalog: Map itemId -> shop item (for colours of both players' gear); coins: balance for Revive.
export default function MatchView({
  mode,
  matchType: matchTypeProp = 'singles',
  level = 1,
  partnerLevel = null,
  format = 'quick',
  me,
  partner = null,
  opponent,
  opponent2 = null,
  online,
  onExit,
  onPlayAgain,
  onWatchMatch,
  onShareWatch,
  loggedIn,
  guestToken,
  gear,
  catalog,
  owned = [],
  coins: coinsIn = 0,
  revivePrice = 10,
  onCoins,
  caps,
  rewards,
  tournamentRound = null,
  isPractice = false,
}) {
  const isSpectator = mode === 'spectate' || !!online?.start?.spectator;
  const isOnline = mode === 'online' || isSpectator;
  const matchType = online?.start?.matchType === 'doubles' || matchTypeProp === 'doubles' ? 'doubles' : 'singles';
  const isDoubles = matchType === 'doubles';
  const effPartnerLevel = partnerLevel || level;
  const wrapRef = useRef(null);
  const keysRef = useRef({ up: false, down: false, left: false, right: false });
  const joyRef = useRef({ x: 0, y: 0 });
  const joyOrigin = useRef(null);
  const [joy, setJoy] = useState(null);
  const engineRef = useRef(null);
  const rendererRef = useRef(null);
  const audioRef = useRef(null);
  const botsRef = useRef([]);
  const seqRef = useRef(online?.start?.seq || 0);
  const youRef = useRef(isSpectator ? 0 : (online?.start?.you ?? 0));

  // Build exact canonical <-> local slot maps so local player is ALWAYS slot 0 on Team 0 (x < 0).
  // Spectators view canonical coordinates directly (Team 0 on x < 0, Team 1 on x > 0).
  const slotMapRef = useRef(null);
  if (!slotMapRef.current) {
    const you = isSpectator ? 0 : (online?.start?.you ?? 0);
    const youTeam = teamOf(you);
    if (isDoubles) {
      const toCanon = [you, youTeam ^ 1, you ^ 2, (youTeam ^ 1) | 2];
      const toLocal = [0, 0, 0, 0];
      toCanon.forEach((c, l) => {
        toLocal[c] = l;
      });
      slotMapRef.current = { toCanon, toLocal, youTeam, mir: youTeam === 0 ? 1 : -1 };
    } else {
      const toCanon = [you, 1 - you];
      const toLocal = [0, 0];
      toCanon.forEach((c, l) => {
        toLocal[c] = l;
      });
      slotMapRef.current = { toCanon, toLocal, youTeam, mir: youTeam === 0 ? 1 : -1 };
    }
  }

  const slotPlayers = useMemo(() => {
    if (online?.start?.players?.length >= 4 && isDoubles) {
      return slotMapRef.current.toCanon.map((c) => online.start.players[c]);
    }
    if (isSpectator && online?.start?.players?.length >= 2) {
      return online.start.players.slice(0, 2);
    }
    if (isDoubles) {
      return [
        me,
        opponent || { name: 'Đối thủ 1' },
        partner || { name: 'Đồng đội bot' },
        opponent2 || { name: 'Đối thủ 2' },
      ];
    }
    return [me, opponent || { name: 'Đối thủ' }];
  }, [online?.start?.players, isDoubles, isSpectator, me, opponent, partner, opponent2]);

  const teamDisplayNames = isDoubles
    ? [`${slotPlayers[0]?.name || 'Bạn'} / ${slotPlayers[2]?.name || 'Đồng đội'}`, `${slotPlayers[1]?.name || 'Đối thủ 1'} / ${slotPlayers[3]?.name || 'Đối thủ 2'}`]
    : [slotPlayers[0]?.name || 'Bạn', slotPlayers[1]?.name || 'Đối thủ'];

  const namesRef = useRef(teamDisplayNames);
  const slotNamesRef = useRef(slotPlayers.map((p) => p?.name || 'VĐV'));
  const slotCountries = useMemo(
    () =>
      slotPlayers.map((p, idx) => {
        if (p?.country) return { country: p.country, flag: p.flag || countryEmoji(p.country) };
        if (idx === 0) return { country: 'VIE', flag: '🇻🇳' };
        return findPlayerCountry(p?.name, idx === 2 ? 'VIE' : 'VIE');
      }),
    [slotPlayers]
  );
  const slotCountryCodesRef = useRef(slotCountries.map((c) => c.country));
  const teamCountryInfo = useMemo(
    () => [slotCountries[0] || { country: 'VIE', flag: '🇻🇳' }, slotCountries[1] || { country: 'VIE', flag: '🇻🇳' }],
    [slotCountries]
  );

  const [score, setScore] = useState(() => {
    if (online?.start?.resumed || isSpectator) {
      const s = online.start;
      const yt = isSpectator ? 0 : teamOf(s.you ?? 0);
      return {
        points: [s.points?.[yt] ?? 0, s.points?.[1 - yt] ?? 0],
        games: [s.games?.[yt] ?? 0, s.games?.[1 - yt] ?? 0],
        server: s.server === yt ? 0 : 1,
        serverSlot: slotMapRef.current.toLocal[s.serverSlot ?? s.server ?? 0] ?? 0,
        receiverSlot: slotMapRef.current.toLocal[s.receiverSlot ?? (1 - (s.server ?? 0))] ?? 1,
        status: [null, null],
      };
    }
    return { points: [0, 0], games: [0, 0], server: 0, serverSlot: 0, receiverSlot: 1, status: [null, null] };
  });
  const [phase, setPhase] = useState(() => (isSpectator ? (online?.start?.phase || 'rally') : 'countdown'));
  const [banner, setBanner] = useState(null);
  const [sub, setSub] = useState(null);
  const [rally, setRally] = useState(0);
  const [result, setResult] = useState(null);
  // Replays: replayOn while one is on screen (shows the skip hint); reel = end-of-match highlights.
  const [replayOn, setReplayOn] = useState(false);
  const [reel, setReel] = useState(false);
  // Stamina bars for the HUD, sampled from the engine a few times a second.
  const [bars, setBars] = useState([{ e: 100, b: 100 }, { e: 100, b: 100 }]);
  const [canRevive, setCanRevive] = useState(false);
  const [reviveOpen, setReviveOpen] = useState(false);
  const [reviveBusy, setReviveBusy] = useState(false);
  const [coins, setCoins] = useState(coinsIn);
  const [muted, setMuted] = useState(() => localStorage.getItem('game_muted') === '1');
  const [voice, setVoice] = useState(() => localStorage.getItem('game_voice') !== '0');
  // Landing-spot assist is OFF by default; automatically turns ON if the user whiffs / misses 3+ times!
  const [assist, setAssist] = useState(false);
  const autoAssistUsedRef = useRef(false);
  const userMissStreakRef = useRef(0);
  const userPendingSwingRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [intro, setIntro] = useState(() => !online?.start?.resumed && !isSpectator); // pre-match broadcast lobby & jersey selector
  const [webglError, setWebglError] = useState(false);
  const [oppOffline, setOppOffline] = useState(null);
  const [oppOfflineName, setOppOfflineName] = useState(null);
  const [emotes, setEmotes] = useState([]);
  const [showHelp, setShowHelp] = useState(() => !isSpectator && localStorage.getItem('game_help_seen') !== '1');
  const [rematchAsked, setRematchAsked] = useState(false);
  const [oppRematch, setOppRematch] = useState(false);
  const [rematchMatchId, setRematchMatchId] = useState(null);
  const [spectators, setSpectators] = useState(() => online?.start?.spectators || []);
  const [showSpectatorList, setShowSpectatorList] = useState(false);
  const [camMode, setCamMode] = useState(() => (isSpectator ? 'broadcast' : 'team0'));
  const camModeRef = useRef(camMode);
  camModeRef.current = camMode;
  const [netLost, setNetLost] = useState(false);
  const [orphaned, setOrphaned] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [aimDir, setAimDir] = useState(0); // -1 = left, 0 = center, 1 = right (live tap-to-aim indicator)
  const guideRef = useRef(false);
  guideRef.current = showGuide;
  const reviveOpenRef = useRef(false);
  reviveOpenRef.current = reviveOpen;
  const overlayBlockingRef = useRef(false);
  overlayBlockingRef.current = paused || showGuide || reviveOpen || showHelp || intro;
  const assistRef = useRef(assist);
  assistRef.current = assist;

  // Which actions are lit on the PC pads. Only set state on change, so held keys don't re-render every repeat.
  const heldRef = useRef({});
  const [held, setHeld] = useState({});
  const markHeld = useCallback((a, v) => {
    if (!!heldRef.current[a] === v) return;
    heldRef.current = { ...heldRef.current, [a]: v };
    setHeld(heldRef.current);
  }, []);
  const clearHeld = useCallback(() => {
    heldRef.current = {};
    setHeld({});
  }, []);
  const flashTimers = useRef({});
  const flashPad = useCallback(
    (a) => {
      markHeld(a, true);
      clearTimeout(flashTimers.current[a]);
      flashTimers.current[a] = setTimeout(() => markHeld(a, false), 150);
    },
    [markHeld]
  );
  const mouseDirs = useRef({});

  const fmt = FORMATS[online?.start?.format || format] || FORMATS.quick;
  const botInfo = mode === 'bot' ? BOT_LEVELS.find((l) => l.id === level) : null;
  const botColor = botInfo?.color || '#FF7A45';
  const colors = useMemo(
    () => (isDoubles ? ['#10B981', botColor, '#38BDF8', '#FB7185'] : ['#10B981', botColor]),
    [isDoubles, botColor]
  );
  const botGearRef = useRef(null);
  if (mode === 'bot' && !botGearRef.current && catalog) {
    const opp1G = pickContrastingBotGear(gear?.ids, catalog, `${level || 1}:${slotPlayers[1]?.name || 'opp1'}`);
    const opp2G = pickContrastingBotGear(gear?.ids, catalog, `${level || 1}:${slotPlayers[3]?.name || 'opp2'}:2`);
    const partnerRand = pickContrastingBotGear(gear?.ids, catalog, `partner:${slotPlayers[2]?.name || 'p2'}`);
    // Partner shares your team jersey/shorts while wielding their own unique pro racket & shoes!
    const partnerG = gear?.ids
      ? { ...gear.ids, racket: partnerRand?.racket || gear.ids.racket, shoes: partnerRand?.shoes || gear.ids.shoes }
      : partnerRand;
    botGearRef.current = isDoubles ? [gear?.ids, opp1G, partnerG, opp2G] : [gear?.ids, opp1G];
  }

  // Available shirts for live pre-match jersey selection (User: owned shirts; Bot: full catalog)
  const allShirts = useMemo(() => {
    if (!catalog) return [];
    const list = [];
    for (const it of catalog.values()) {
      if (it?.type === 'shirt') list.push(it);
    }
    return list;
  }, [catalog]);

  const userShirts = useMemo(() => {
    if (!allShirts.length) return [];
    const ids = new Set([gear?.ids?.shirt, gear?.ids?.shirtAlt, ...(owned || [])].filter(Boolean));
    const filtered = ids.size ? allShirts.filter((s) => ids.has(s.id)) : allShirts;
    const list = filtered.length ? filtered : allShirts;
    // Put currently equipped primary shirt first for clean UX
    return [...list].sort((a, b) => Number(b.id === gear?.ids?.shirt) - Number(a.id === gear?.ids?.shirt));
  }, [allShirts, gear?.ids?.shirt, gear?.ids?.shirtAlt, owned]);

  const botShirts = useMemo(() => {
    if (mode === 'bot') return allShirts;
    const oppShirtId = slotPlayers[1]?.gear?.shirt;
    const oppShirt = oppShirtId ? catalog?.get(oppShirtId) : null;
    return oppShirt ? [oppShirt] : [];
  }, [mode, allShirts, catalog, slotPlayers]);

  const [selectedUserShirt, setSelectedUserShirt] = useState(() => gear?.ids?.shirt || null);
  const [selectedBotShirt, setSelectedBotShirt] = useState(() =>
    (mode === 'bot' ? botGearRef.current?.[1]?.shirt : slotPlayers[1]?.gear?.shirt) || null
  );
  const initialShirtsRef = useRef({
    user: gear?.ids?.shirt || null,
    bot: (mode === 'bot' ? botGearRef.current?.[1]?.shirt : slotPlayers[1]?.gear?.shirt) || null,
  });

  const buildMatchGearList = useCallback(
    (uShirt, bShirt) => {
      const baseList = online?.start
        ? slotPlayers.map((pl, idx) => pl?.gear || (idx === 0 ? gear?.ids : null))
        : botGearRef.current || [gear?.ids, null];
      return baseList.map((ids, idx) => {
        const next = ids ? { ...ids } : {};
        if (idx === 0 || (isDoubles && idx === 2)) {
          if (uShirt) next.shirt = uShirt;
        } else if (mode === 'bot' && bShirt) {
          next.shirt = bShirt;
        }
        return Object.keys(next).length ? next : null;
      });
    },
    [online?.start, slotPlayers, gear?.ids, isDoubles, mode]
  );

  // Live data for the pre-match broadcast lobby: updates 3D preview & stats immediately when shirts change
  const introData = useMemo(() => {
    const ranked = mode === 'online' && !!online?.start?.ranked;
    const gearIdsList = buildMatchGearList(selectedUserShirt, selectedBotShirt);
    const myIds = gearIdsList[0];
    const oppIds = gearIdsList[1];
    const base = (v) => ({ power: v, control: v, speed: v, endurance: v });
    const withGear = (ids) => {
      if (ranked || !ids) return base(50);
      const g = statsOf(ids, catalog, caps);
      return { power: 50 + g.power * 6, control: 50 + g.control * 6, speed: 50 + g.speed * 5, endurance: 50 + Math.round(g.endurance * 1.5) };
    };
    let oppStats;
    if (mode === 'bot') {
      const b = [32, 44, 57, 70, 85][(level || 1) - 1] || 50;
      oppStats = { power: b + 4, control: b - 3, speed: b + 2, endurance: b - 2 };
    } else oppStats = withGear(oppIds);
    let prize = null;
    if (mode === 'bot') {
      const c = rewards?.botCoins?.[(level || 1) - 1];
      prize = `Thắng: +${botInfo?.points ?? 0} điểm hạng${c ? ` · +${c} xu` : ''}`;
    } else if (ranked) {
      prize = `Trận xếp hạng${rewards?.onlineCoins ? ` · thắng +${rewards.onlineCoins.ranked} xu` : ''}`;
    } else {
      prize = `Giao hữu${rewards?.onlineCoins ? ` · thắng +${rewards.onlineCoins.friendly} xu` : ''}`;
    }
    const modeTag = isDoubles ? 'Đánh Đôi 2v2 · ' : '';
    return {
      me,
      partner: isDoubles ? slotPlayers[2] : null,
      opp: {
        name: slotPlayers[1]?.name || 'Đối thủ',
        avatarUrl: slotPlayers[1]?.avatarUrl,
        rating: mode === 'online' ? slotPlayers[1]?.rating : null,
        flag: teamCountryInfo[1].flag,
        country: teamCountryInfo[1].country,
      },
      opp2: isDoubles ? slotPlayers[3] : null,
      looks: [
        { ...lookOf(myIds, catalog), country: slotCountryCodesRef.current[0] || 'VIE' },
        { ...lookOf(oppIds, catalog), country: slotCountryCodesRef.current[1] || 'VIE' },
      ],
      stats: [withGear(myIds), oppStats],
      subtitle: tournamentRound
        ? `${modeTag}${tournamentRound}`
        : mode === 'bot'
          ? `${modeTag}Đấu máy · ${botInfo?.name}`
          : `${modeTag}${ranked ? 'Xếp hạng' : 'Giao hữu'}`,
      prize,
    };
  }, [
    mode,
    online?.start?.ranked,
    buildMatchGearList,
    selectedUserShirt,
    selectedBotShirt,
    catalog,
    caps,
    level,
    rewards,
    botInfo,
    isDoubles,
    me,
    slotPlayers,
    teamCountryInfo,
    tournamentRound,
  ]);

  const endIntro = useCallback(() => {
    const changed =
      selectedUserShirt !== initialShirtsRef.current.user ||
      selectedBotShirt !== initialShirtsRef.current.bot;
    if (changed && rendererRef.current) {
      const updatedList = buildMatchGearList(selectedUserShirt, selectedBotShirt);
      rendererRef.current.setPlayers(
        slotNamesRef.current,
        colors,
        updatedList.map((ids, idx) => ({ ...lookOf(ids, catalog), country: slotCountryCodesRef.current[idx] || 'VIE' })),
        {
          teamLabels: namesRef.current,
          teamCountries: [slotCountryCodesRef.current[0] || 'VIE', slotCountryCodesRef.current[1] || 'VIE'],
        }
      );
      if (engineRef.current && updatedList[0] && !(mode === 'online' && online?.start?.ranked)) {
        engineRef.current.setGear(0, statsOf(updatedList[0], catalog, caps));
      }
      initialShirtsRef.current = { user: selectedUserShirt, bot: selectedBotShirt };
    }
    setIntro(false);
  }, [selectedUserShirt, selectedBotShirt, buildMatchGearList, colors, catalog, caps, mode, online?.start?.ranked]);

  const flashBanner = useCallback((b, ms = 1600) => {
    const key = Math.random();
    setBanner({ ...b, key });
    setTimeout(() => setBanner((cur) => (cur && cur.key === key ? null : cur)), ms);
  }, []);

  const flashSub = useCallback((text, ms = 2200) => {
    const key = Math.random();
    setSub({ text, key });
    setTimeout(() => setSub((cur) => (cur && cur.key === key ? null : cur)), ms);
  }, []);

  // ------------------------------------------------------------ engine + loop
  useEffect(() => {
    const audio = new ArenaAudio();
    audioRef.current = audio;
    let renderer;
    try {
      renderer = new Renderer3D(wrapRef.current);
    } catch {
      audio.dispose();
      setWebglError(true);
      return undefined;
    }
    rendererRef.current = renderer;
    const { toCanon, toLocal, youTeam, mir } = slotMapRef.current;
    const gearIdsList = online?.start
      ? slotPlayers.map((pl, idx) => pl?.gear || (idx === 0 ? gear?.ids : null))
      : botGearRef.current || [gear?.ids, null];
    renderer.setPlayers(
      slotNamesRef.current,
      colors,
      gearIdsList.map((ids, idx) => ({ ...lookOf(ids, catalog), country: slotCountryCodesRef.current[idx] || 'VIE' })),
      {
        teamLabels: namesRef.current,
        teamCountries: [slotCountryCodesRef.current[0] || 'VIE', slotCountryCodesRef.current[1] || 'VIE'],
      }
    );
    const socket = online?.socket;
    const you = youRef.current;
    const isOnlineHost = !isSpectator && !!(online?.start && (online.start.hostSlot ?? 0) === you);
    let lastServer = null;
    let finished = false;
    let replayShown = false;
    let barT = 0;
    // At the end, show the best moments first (skippable), then the result card.
    const startReel = () => {
      if (engineRef.current?.playReel()) setReel(true);
    };

    const onEvent = (type, d) => {
      renderer.event(type, d);
      const eng = engineRef.current;
      switch (type) {
        case 'countdown':
          audio.countdownBeep(false);
          flashBanner({ text: String(d.n), kind: 'count' }, 900);
          break;
        case 'play':
          audio.countdownBeep(true);
          audio.whistle();
          audio.say('Love all. Play!');
          flashBanner({ text: 'LOVE ALL · PLAY!', kind: 'play' }, 1300);
          break;
        case 'serve': {
          const st = [eng.status(0), eng.status(1)];
          setPhase('serve');
          setScore({
            points: [...eng.score.points],
            games: [...eng.score.games],
            server: d.server,
            serverSlot: d.serverSlot ?? d.server,
            receiverSlot: d.receiverSlot ?? (1 - d.server),
            status: st,
          });
          setRally(0);
          lastServer = d.server;
          if (st[d.server] === 'match' || st[1 - d.server] === 'match') flashBanner({ text: 'MATCH POINT', kind: 'hot' }, 1500);
          else if (st[d.server] === 'game' || st[1 - d.server] === 'game') flashBanner({ text: 'GAME POINT', kind: 'hot' }, 1500);
          break;
        }
        case 'swing':
          if (d.player === 0) {
            audio.swing();
            // Track whiffed swings: if player 0 swings while shuttle is on their side and fails to connect
            if (eng?.shuttle?.active && eng.shuttle.x < 0 && teamOf(eng.shuttle.lastHitter ?? 1) === 1) {
              if (userPendingSwingRef.current) {
                userMissStreakRef.current += 1;
              }
              userPendingSwingRef.current = true;
            }
          }
          break;
        case 'hit':
          setPhase('rally');
          audio.hit(d.shot, d.perfect);
          setRally(d.rally);
          if (d.player === 0) {
            userPendingSwingRef.current = false;
            userMissStreakRef.current = Math.max(0, userMissStreakRef.current - 1);
          }
          break;
        case 'land':
          if (d.net) audio.net();
          else audio.land();
          break;
        case 'point': {
          const youWon = d.winner === 0;
          if (isSpectator || youWon) audio.cheer(Math.min(1, 0.45 + d.rally * 0.04));
          else audio.groan();
          // Auto-enable landing-spot assist when user whiffs or misses incoming shots repeatedly (3+ misses)
          if (mode === 'bot' && !assistRef.current && !autoAssistUsedRef.current) {
            const missedIncoming = !youWon && (d.reason === 'in' || userPendingSwingRef.current);
            if (missedIncoming) {
              userMissStreakRef.current += 1;
              if (userMissStreakRef.current >= 3) {
                autoAssistUsedRef.current = true;
                setAssist(true);
                setTimeout(() => flashSub('🎯 Tự động bật hiển thị điểm rơi cầu để hỗ trợ bạn canh nhịp!'), 900);
              }
            } else if (youWon) {
              userMissStreakRef.current = 0;
            }
          }
          userPendingSwingRef.current = false;
          setScore((s) => ({ ...s, points: [...d.points], games: [...d.games], server: d.winner, status: d.status || [null, null] }));
          const c = commentate(d, namesRef.current, isSpectator ? -1 : 0);
          if (c) flashBanner({ text: c.title, sub: c.sub, kind: c.tone, big: c.big }, d.replay ? 2600 : 1800);
          const sl = streakLine(d.streak, namesRef.current);
          if (sl) setTimeout(() => flashSub(`🔥 ${sl}`), 1400);
          if (d.interval) setTimeout(() => flashBanner({ text: 'NGHỈ GIỮA HIỆP', sub: '60 giây · uống nước, lau mồ hôi', kind: 'info' }, 2200), 1900);
          // umpire: server's score first
          const sv = d.points[d.winner];
          const rv = d.points[1 - d.winner];
          if (d.matchWon) audio.say(`Game, and match, won by ${namesRef.current[d.winner]}`);
          else if (d.gameWon) audio.say(`Game. ${namesRef.current[d.winner]} wins the game.`);
          else {
            const st = d.status?.[d.winner];
            const extra = d.interval ? 'Interval' : lastServer !== d.winner ? 'Service over' : '';
            if (st) audio.say(`${extra ? `${extra}. ` : ''}${sv === rv ? `${sv} all` : `${sv}, ${st} point, ${rv}`}`);
            else audio.callScore(sv, rv, extra);
          }
          break;
        }
        case 'over':
          if (mode === 'bot' && !finished) {
            finished = true;
            startReel();
            finishBot(d);
          }
          break;
        case 'reelEnd':
          setReel(false);
          break;
        case 'revive':
          audio.cheer(0.4);
          flashBanner({ text: 'REVIVE!', sub: `${slotNamesRef.current[d.player] || namesRef.current[teamOf(d.player)]} uống Revive, hồi đầy thể lực`, kind: 'info' }, 1800);
          break;
        default:
          break;
      }
    };

    const onLocalHit = (h) => {
      if (!socket || isSpectator) return;
      const canonSlot = toCanon[h.slot ?? 0] ?? you;
      socket.emit('match:hit', { ...h, slot: canonSlot, x: h.x * mir, z: h.z * mir, vx: h.vx * mir, vz: h.vz * mir, seq: seqRef.current });
    };

    // Determine which slots are simulated locally (human slot 0 + bots in local mode, host bots in online doubles, or none when spectating)
    const hostBotLocalSlots = [];
    if (!isSpectator && mode === 'online' && isDoubles && isOnlineHost && online?.start?.players) {
      slotPlayers.forEach((pl, localIdx) => {
        if (pl?.isBot) hostBotLocalSlots.push(localIdx);
      });
    }
    const localSlots = isSpectator
      ? []
      : mode === 'online'
        ? [0, ...hostBotLocalSlots]
        : (isDoubles ? [0, 1, 2, 3] : [0, 1]);

    const engine = new Engine({
      mode: isOnline ? 'online' : 'local',
      matchType,
      format: online?.start?.format || format,
      firstServer: online?.start?.server ?? (Math.random() < 0.5 ? 0 : 1),
      localSlots,
      onEvent,
      onLocalHit,
    });
    engineRef.current = engine;
    // Gear stats count in bot and friendly matches, not in ranked ones (and never for spectators).
    if (!isSpectator && gear?.stats && !(mode === 'online' && online?.start?.ranked)) engine.setGear(0, gear.stats);
    if (online?.start?.resumed || isSpectator) {
      const s = online.start;
      engine.score.points = [s.points[youTeam], s.points[1 - youTeam]];
      engine.score.games = [s.games[youTeam], s.games[1 - youTeam]];
      engine.score.history = (s.history || []).map((g) => [g[youTeam], g[1 - youTeam]]);
      engine.score.server = s.server === youTeam ? 0 : 1;
      if (Array.isArray(s.courtSide) && s.courtSide.length === 4) {
        engine.score.courtSide = toCanon.map((c) => s.courtSide[c]);
      }
      if (isSpectator) {
        const snapPositions = () => {
          if (!Array.isArray(s.positions)) return;
          s.positions.forEach((pos, idx) => {
            if (!pos || !engine.players[idx]) return;
            engine.players[idx].x = engine.players[idx].tx = pos.x;
            engine.players[idx].z = engine.players[idx].tz = pos.z;
          });
        };
        if (s.phase === 'serve') {
          engine.phaseT = 3;
          engine.startServe(s.server ?? 0, {
            courtSide: s.courtSide,
            serverSlot: s.serverSlot,
            receiverSlot: s.receiverSlot,
          });
          snapPositions();
        } else if (s.phase === 'rally' && s.activeFlight) {
          engine.phase = 'rally';
          engine.phaseT = 3;
          snapPositions();
          const af = s.activeFlight;
          const forward = (af.elapsedTicks || 0) + Math.round((getRtt() / 2 / 1000) * 120);
          engine.applyRemoteHit({ ...af, midRally: true }, forward);
        } else if (s.phase === 'point') {
          engine.phase = 'waiting';
          engine.phaseT = 3;
          snapPositions();
        }
      } else {
        engine.phaseT = 2.5;
      }
    }
    if (mode === 'bot') {
      if (isDoubles) {
        const coord = new DoublesCoordinator([1, 2, 3]);
        const bOpp1 = new Bot(level, 1, Math.random, coord);
        const bPartner = new Bot(effPartnerLevel, 2, Math.random, coord);
        const bOpp2 = new Bot(level, 3, Math.random, coord);
        for (const b of [bOpp1, bPartner, bOpp2]) {
          b.attach(engine);
          engine.players[b.idx].autoRevive = true;
        }
        botsRef.current = [bOpp1, bPartner, bOpp2];
      } else {
        const bot = new Bot(level, 1);
        bot.attach(engine);
        engine.players[1].autoRevive = true; // the bot drinks its own Revive when worn out
        botsRef.current = [bot];
      }
    } else if (hostBotLocalSlots.length > 0) {
      const coord = new DoublesCoordinator(hostBotLocalSlots);
      const bLvl = online?.start?.botLevel || 3;
      botsRef.current = hostBotLocalSlots.map((localIdx) => {
        const b = new Bot(slotPlayers[localIdx]?.botLevel || bLvl, localIdx, Math.random, coord);
        b.attach(engine);
        engine.players[localIdx].autoRevive = true;
        return b;
      });
    }

    const finishBot = async (d) => {
      const st = d.stats[0];
      const won = d.winner === 0;
      const aggTeam = (team) => {
        const list = d.stats.filter((_, i) => teamOf(i) === team);
        return {
          smashes: list.reduce((a, b) => a + b.smashes, 0),
          maxSmash: Math.max(...list.map((b) => b.maxSmash), 0),
          winners: list.reduce((a, b) => a + b.winners, 0),
          errors: list.reduce((a, b) => a + b.errors, 0),
          perfects: list.reduce((a, b) => a + b.perfects, 0),
          points: list[0]?.points || 0,
        };
      };
      const displayStats = isDoubles ? [aggTeam(0), aggTeam(1)] : d.stats;
      const res = { won, games: d.score.history.map((g) => [...g]), stats: displayStats, longestRally: d.longestRally };
      setResult(res);
      if (loggedIn) {
        try {
          const r = await api.post('/game/bot-result', {
            level,
            matchType,
            partnerLevel: isDoubles ? effPartnerLevel : undefined,
            partnerName: isDoubles ? slotNamesRef.current[2] : undefined,
            opponentNames: isDoubles ? [slotNamesRef.current[1], slotNamesRef.current[3]] : undefined,
            won,
            format,
            botName: namesRef.current[1],
            points: d.score.history.at(-1),
            games: d.score.history,
            stats: { smashes: st.smashes, maxSmash: st.maxSmash, winners: st.winners, errors: st.errors },
            longestRally: d.longestRally,
          }, guestToken ? { headers: { 'X-Game-Guest': guestToken } } : undefined);
          setResult((cur) => ({ ...cur, gained: r.data.gained, rating: r.data.rating, capped: r.data.capped, coinsGained: r.data.coinsGained, saved: true }));
          if (r.data.coins != null) {
            setCoins(r.data.coins);
            onCoins?.(r.data.coins);
          }
        } catch {
          setResult((cur) => ({ ...cur, saveFailed: true }));
        }
      }
    };

    // ---- online wiring
    const handlers = {};
    let posTimer = null;
    if (socket) {
      const mapTeam = (t) => (t === youTeam ? 0 : 1);
      const mapSlot = (s) => (s == null ? null : toLocal[s] ?? (s === you ? 0 : 1));
      handlers['match:serve'] = (d) => {
        seqRef.current = d.seq;
        engine.score.points = [d.points[youTeam], d.points[1 - youTeam]];
        engine.score.games = [d.games[youTeam], d.games[1 - youTeam]];
        const localCourtSide = Array.isArray(d.courtSide) && d.courtSide.length === 4 ? toCanon.map((c) => d.courtSide[c]) : undefined;
        engine.startServe(mapTeam(d.server), {
          courtSide: localCourtSide,
          serverSlot: d.serverSlot != null ? mapSlot(d.serverSlot) : undefined,
          receiverSlot: d.receiverSlot != null ? mapSlot(d.receiverSlot) : undefined,
        });
      };
      handlers['match:hit'] = (h) => {
        seqRef.current = h.seq;
        const localHitter = mapSlot(h.hitter);
        const mirrored = { ...h, hitter: localHitter, x: h.x * mir, z: (h.z || 0) * mir, vx: h.vx * mir, vz: (h.vz || 0) * mir };
        const forward = Math.round(((h.lag + getRtt() / 2) / 1000) * 120);
        if (engine.localSlots.has(localHitter)) {
          engine.reconcileLocalHit(mirrored, forward);
          return;
        }
        engine.applyRemoteHit(mirrored, forward);
      };
      handlers['match:point'] = (p) => {
        const pts = [p.points[youTeam], p.points[1 - youTeam]];
        const games = [p.games[youTeam], p.games[1 - youTeam]];
        const localCourtSide = Array.isArray(p.courtSide) && p.courtSide.length === 4 ? toCanon.map((c) => p.courtSide[c]) : undefined;
        engine.applyServerPoint({
          winner: mapTeam(p.winner),
          reason: p.reason,
          hitter: p.hitter == null ? null : mapSlot(p.hitter),
          landX: p.landX == null ? null : p.landX * mir,
          landZ: p.landZ == null ? null : p.landZ * mir,
          margin: p.margin,
          line: p.line,
          points: pts,
          games,
          courtSide: localCourtSide,
          history: (p.history || []).map((g) => [g[youTeam], g[1 - youTeam]]),
          gameWon: p.gameWon,
          matchWon: p.matchWon,
          interval: p.interval,
        });
      };
      let pendingCoinsGained = null;
      handlers['match:over'] = (r) => {
        finished = true;
        setPaused(false);
        startReel();
        const won = r.winner === youTeam;
        renderer.event('over', { winner: isSpectator ? r.winner : (won ? 0 : 1), spectator: isSpectator });
        if (isSpectator || won) audio.cheer(1);
        else audio.groan();
        const sumSide = (team) => {
          const idxs = isDoubles ? [team, team + 2] : [team];
          const list = idxs.map((c) => r.stats[c]).filter(Boolean);
          return {
            smashes: list.reduce((a, b) => a + (b.smashes || 0), 0),
            maxSmash: Math.max(...list.map((b) => b.maxSmash || 0), 0),
            winners: list.reduce((a, b) => a + (b.winners || 0), 0),
            errors: list.reduce((a, b) => a + (b.errors || 0), 0),
            perfects: idxs.reduce((a, c) => a + (engine.stats[toLocal[c]]?.perfects || 0), 0),
          };
        };
        if (isSpectator) {
          setResult({
            spectator: true,
            winner: r.winner,
            winnerName: namesRef.current[r.winner] || `Đội ${r.winner + 1}`,
            online: true,
            endedBy: r.endedBy,
            ranked: r.ranked,
            games: (r.games?.length ? r.games : [r.points]).map((g) => [g[0], g[1]]),
            stats: [sumSide(0), sumSide(1)],
            longestRally: r.longestRally,
          });
          return;
        }
        setResult({
          won,
          online: true,
          endedBy: r.endedBy,
          ranked: r.ranked,
          delta: r.deltas[you],
          rating: r.ratings[you],
          games: (r.games?.length ? r.games : [r.points]).map((g) => [g[youTeam], g[1 - youTeam]]),
          stats: [sumSide(youTeam), sumSide(1 - youTeam)],
          longestRally: r.longestRally,
          ...(pendingCoinsGained != null ? { coinsGained: pendingCoinsGained } : {}),
        });
      };
      handlers['match:pos'] = (p) => {
        const localSlot = p.slot != null ? mapSlot(p.slot) : 1;
        if (engine.localSlots.has(localSlot)) return;
        engine.setRemote({ ...p, x: p.x * mir, z: (p.z || 0) * mir }, localSlot);
      };
      handlers['match:revive'] = (d) => engine.drinkRevive(mapSlot(d.from));
      handlers['match:spectators'] = (d) => setSpectators(d?.list || []);
      handlers['match:rematch-started'] = (d) => {
        if (isSpectator && d?.matchId) setRematchMatchId(d.matchId);
      };
      handlers['match:coins'] = (d) => {
        if (isSpectator) return;
        pendingCoinsGained = d.gained;
        setResult((cur) => (cur ? { ...cur, coinsGained: d.gained } : cur));
        setCoins(d.coins);
        onCoins?.(d.coins);
      };
      handlers['match:emote'] = (e) => {
        const key = Math.random();
        if (e.spectator) {
          setEmotes((cur) => [...cur.slice(-5), { key, e: e.e, spectator: true, name: e.name || 'Khán giả' }]);
        } else {
          const side = mapTeam(teamOf(e.from));
          setEmotes((cur) => [...cur.slice(-5), { key, e: e.e, side }]);
        }
        setTimeout(() => setEmotes((cur) => cur.filter((x) => x.key !== key)), 2400);
      };
      handlers['match:opponent-offline'] = (d) => {
        setOppOffline(d.seconds);
        setOppOfflineName(d.name || null);
      };
      handlers['match:opponent-online'] = (d) => {
        if (!d?.stillOffline) {
          setOppOffline(null);
          setOppOfflineName(null);
        }
      };
      handlers['match:rematch-requested'] = () => {
        if (!isSpectator) setOppRematch(true);
      };
      let orphanTimer = null;
      handlers.disconnect = () => {
        clearTimeout(orphanTimer);
        orphanTimer = null;
        if (!finished) setNetLost(true);
      };
      handlers.connect = () => {
        setNetLost(false);
        clearTimeout(orphanTimer);
        if (isSpectator) {
          if (!finished) setOrphaned(true);
          return;
        }
        // A live match is re-sent as match:start (the parent remounts us). Silence means it is gone.
        if (!finished) orphanTimer = setTimeout(() => setOrphaned(true), 5000);
      };
      handlers.__cleanup = () => clearTimeout(orphanTimer);
      Object.entries(handlers).forEach(([ev, fn]) => ev !== '__cleanup' && socket.on(ev, fn));
      if (!isSpectator) {
        posTimer = setInterval(() => {
          for (const localSlot of engine.localSlots) {
            const s = engine.snapshotForNet(localSlot);
            const canonSlot = toCanon[localSlot] ?? you;
            socket.volatile.emit('match:pos', { ...s, slot: canonSlot, x: s.x * mir, z: s.z * mir });
          }
        }, 50);
      }
    }

    // ---- sizing
    const resize = () => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      renderer.resize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapRef.current);

    // ---- loop
    let raf = 0;
    let last = performance.now();
    const lastMove = { mx: 0, mz: 0 };
    let lastAim = 0;
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const eng = engineRef.current;
      if (!isSpectator) {
        // keyboard + joystick, in screen terms: up = toward the net (+x), right = +z
        const k = keysRef.current;
        const j = joyRef.current;
        const inp0 = eng.inputs[0];
        const mx = Math.max(-1, Math.min(1, (k.up ? 1 : 0) - (k.down ? 1 : 0) + j.y));
        const mz = Math.max(-1, Math.min(1, (k.right ? 1 : 0) - (k.left ? 1 : 0) + j.x));
        // only on change, so a test harness (or future autoplay) can drive input 0 too
        if (mx !== lastMove.mx || mz !== lastMove.mz) {
          inp0.mx = lastMove.mx = mx;
          inp0.mz = lastMove.mz = mz;
        }
      }
      if (!eng.paused) {
        const slow = mode === 'bot' && renderer.hitStop > 0 ? 0.15 : 1;
        for (const bot of botsRef.current) bot.update(eng, dt * slow);
        eng.update(dt * slow);
        audio.setTension(Math.min(1, eng.rallyHits / 16) * (eng.phase === 'rally' ? 1 : 0.4));
      }
      renderer.draw(eng, dt, { assist: !isSpectator && assistRef.current, camMode: camModeRef.current });
      barT += dt;
      if (barT > 0.15) {
        barT = 0;
        const [a, b] = eng.players;
        const nb = [{ e: Math.round(a.energy), b: Math.round(a.breath) }, { e: Math.round(b.energy), b: Math.round(b.breath) }];
        setBars((cur) => (cur[0].e === nb[0].e && cur[0].b === nb[0].b && cur[1].e === nb[1].e && cur[1].b === nb[1].b ? cur : nb));
        if (!isSpectator) {
          const cr = eng.canRevive(0);
          setCanRevive((c) => (c === cr ? c : cr));
        }
      }
      if (!!eng.replay !== replayShown) {
        replayShown = !!eng.replay;
        setReplayOn(replayShown);
      }
      if (!isSpectator) {
        const p0 = eng.players[0];
        const nextAim = !eng.replay && p0.aimLatT > 0 && Math.abs(p0.aimLat) > 0.3 ? Math.sign(p0.aimLat) : 0;
        if (nextAim !== lastAim) {
          lastAim = nextAim;
          setAimDir(nextAim);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // ---- keyboard
    const down = (e) => {
      const a = KEYMAP[e.code];
      audio.unlock();
      if (e.code === 'Escape' && reviveOpenRef.current) {
        setReviveOpen(false);
        return;
      }
      if (e.code === 'Escape' && guideRef.current) {
        setShowGuide(false);
        return;
      }
      // S during a replay skips it (in the end-of-match reel: skips the whole reel)
      if (e.code === 'KeyS' && !e.repeat && engineRef.current?.replay) {
        e.preventDefault();
        engineRef.current.skipReplay();
        return;
      }
      if (isSpectator) {
        if (e.code === 'KeyC' && !e.repeat) {
          e.preventDefault();
          setCamMode((cur) => (cur === 'broadcast' ? 'team0' : cur === 'team0' ? 'team1' : 'broadcast'));
        }
        return;
      }
      if (e.code === 'Escape' && mode === 'bot' && !finished) {
        setPaused((p) => !p);
        return;
      }
      if (e.code === 'KeyR' && !e.repeat && !finished) {
        e.preventDefault();
        setReviveOpen((o) => !o);
        return;
      }
      if (!a || overlayBlockingRef.current) return;
      e.preventDefault();
      // Space/J must not also press whichever HUD button was clicked last.
      if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur();
      if (MOVE_KEYS.includes(a)) {
        keysRef.current[a] = true;
        markHeld(a, true);
      } else if (!e.repeat) {
        engine.inputs[0][a] = true;
        flashPad(a);
      }
    };
    const up = (e) => {
      const a = KEYMAP[e.code];
      if (MOVE_KEYS.includes(a)) {
        keysRef.current[a] = false;
        mouseDirs.current[a] = false;
        markHeld(a, false);
      }
    };
    const timers = flashTimers.current;
    const blurKeys = () => {
      keysRef.current = { up: false, down: false, left: false, right: false };
      mouseDirs.current = {};
      clearHeld();
    };
    window.addEventListener('blur', blurKeys);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    // The click that opened the match counts as a user gesture, so audio can start right away.
    audio.unlock();
    const warnLeave = (e) => {
      if (mode === 'online' && !isSpectator && !finished) e.preventDefault();
    };
    window.addEventListener('beforeunload', warnLeave);
    const onHidden = () => {
      if (mode === 'bot' && document.visibilityState === 'hidden' && !finished) setPaused(true);
    };
    document.addEventListener('visibilitychange', onHidden);
    if (import.meta.env.DEV) window.__gameEngine = engine;

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blurKeys);
      window.removeEventListener('pointerdown', unlock);
      if (posTimer) clearInterval(posTimer);
      if (socket) Object.entries(handlers).forEach(([ev, fn]) => (ev === '__cleanup' ? fn() : socket.off(ev, fn)));
      window.removeEventListener('beforeunload', warnLeave);
      document.removeEventListener('visibilitychange', onHidden);
      Object.values(timers).forEach(clearTimeout);
      audio.dispose();
      renderer.dispose();
      try {
        screen.orientation?.unlock?.();
      } catch {
        /* ignore */
      }
    };
    // The match is set up once per mount; parents remount with a new key for a new match.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setCoins(coinsIn);
  }, [coinsIn]);

  useEffect(() => {
    if (engineRef.current) engineRef.current.paused = mode === 'bot' && !result && (paused || showHelp || showGuide || reviveOpen || intro);
  }, [paused, showHelp, showGuide, reviveOpen, intro, result, mode]);
  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);
  useEffect(() => {
    audioRef.current?.setVoice(voice);
  }, [voice]);
  useEffect(() => {
    if (oppOffline == null || oppOffline <= 0) return;
    const t = setTimeout(() => setOppOffline((s) => (s == null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [oppOffline]);

  // ------------------------------------------------------------ controls
  const press = (a) => (e) => {
    e.preventDefault();
    audioRef.current?.unlock();
    const inp = engineRef.current?.inputs[0];
    if (inp) inp[a] = true;
  };

  // PC pads: mouse presses drive the same inputs as the keyboard and light up the same way.
  const pressPad = (a) => (e) => {
    press(a)(e);
    flashPad(a);
  };
  const dirDown = (d) => (e) => {
    e.preventDefault();
    audioRef.current?.unlock();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    mouseDirs.current[d] = true;
    keysRef.current[d] = true;
    markHeld(d, true);
  };
  const dirUp = (d) => () => {
    if (!mouseDirs.current[d]) return; // hovering off while a key holds it must not release it
    mouseDirs.current[d] = false;
    keysRef.current[d] = false;
    markHeld(d, false);
  };

  // Floating joystick: appears where the thumb lands in the left zone.
  const JOY_R = 52;
  const joyDown = (e) => {
    e.preventDefault();
    audioRef.current?.unlock();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    const j = { id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, dx: 0, dy: 0 };
    joyOrigin.current = j;
    setJoy(j);
  };
  const joyMove = (e) => {
    const o = joyOrigin.current;
    if (!o || e.pointerId !== o.id) return;
    const r = e.currentTarget.getBoundingClientRect();
    let dx = e.clientX - r.left - o.ox;
    let dy = e.clientY - r.top - o.oy;
    const d = Math.hypot(dx, dy);
    if (d > JOY_R) {
      dx = (dx / d) * JOY_R;
      dy = (dy / d) * JOY_R;
    }
    // small dead zone, then full speed from ~60% of the throw
    const m = Math.hypot(dx, dy) / JOY_R;
    const k = m < 0.15 ? 0 : Math.min(1, (m - 0.15) / 0.45) / (m || 1);
    joyRef.current = { x: (dx / JOY_R) * k, y: (-dy / JOY_R) * k };
    setJoy({ ...o, dx, dy });
  };
  const joyUp = (e) => {
    const o = joyOrigin.current;
    if (o && e.pointerId !== o.id) return;
    joyOrigin.current = null;
    joyRef.current = { x: 0, y: 0 };
    setJoy(null);
  };

  const leave = () => {
    if (isSpectator) {
      online?.socket?.emit('spectate:leave', { matchId: online?.start?.id });
      onExit?.(null);
      return;
    }
    if (mode === 'online' && !result) {
      if (!window.confirm('Rời trận bây giờ sẽ bị xử thua. Bạn chắc chứ?')) return;
      online.socket.emit('match:leave');
    }
    onExit?.(result);
  };

  const buyRevive = async () => {
    const eng = engineRef.current;
    if (!eng || reviveBusy) return;
    setReviveBusy(true);
    try {
      if (mode === 'online') {
        if (!online?.socket?.connected) throw new Error('Mất kết nối máy chủ');
        const r = await new Promise((res, rej) => {
          const t = setTimeout(() => rej(new Error('Hết thời gian chờ máy chủ')), 6000);
          online.socket.emit('match:revive', {}, (ack) => {
            clearTimeout(t);
            res(ack);
          });
        });
        if (!r?.ok) throw new Error(r?.message || 'Không mua được Revive');
        setCoins(r.coins);
        onCoins?.(r.coins);
        // the server echoes match:revive to both players, which refills the bars
      } else {
        if (!eng.canRevive(0)) throw new Error('Chỉ uống được khi cầu đã chết, mỗi ván 1 chai');
        const r = await api.post('/game/revive', {}, guestToken ? { headers: { 'X-Game-Guest': guestToken } } : undefined);
        setCoins(r.data.coins);
        onCoins?.(r.data.coins);
        eng.drinkRevive(0);
      }
      setReviveOpen(false);
    } catch (err) {
      flashSub(err?.response?.data?.message || err.message || 'Không mua được Revive');
    } finally {
      setReviveBusy(false);
    }
  };

  const togglePause = () => {
    if (mode === 'bot' && !result) setPaused((p) => !p);
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen();
        await screen.orientation?.lock?.('landscape');
      }
    } catch {
      /* not supported (iOS Safari): the rotate hint still applies */
    }
  };

  const sendEmote = (e) => online?.socket?.emit('match:emote', e);

  const requestRematch = () => {
    if (mode === 'online') {
      online.socket.emit('match:rematch', { id: online.start.id });
      setRematchAsked(true);
    } else {
      onPlayAgain?.(level);
    }
  };

  const dismissHelp = () => {
    localStorage.setItem('game_help_seen', '1');
    setShowHelp(false);
  };

  const names = namesRef.current;
  const youStats = result?.stats?.[0];
  const oppStats = result?.stats?.[1];

  if (webglError) {
    return createPortal(
      <div className="fixed inset-0 z-[80] bg-black/95 flex items-center justify-center p-6">
        <div className="glass-card max-w-sm w-full p-6 text-center space-y-4">
          <div className="text-4xl">🏸</div>
          <h3 className="text-lg font-bold text-main m-0">Không khởi tạo được đồ họa 3D</h3>
          <p className="text-sm text-muted m-0">Trình duyệt tạm thời không tạo được WebGL context. Hãy đóng bớt tab hoặc tải lại trang rồi thử lại.</p>
          <button type="button" onClick={() => onExit?.(null)} className="btn-primary w-full py-2.5 text-sm">
            Quay lại sảnh
          </button>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-black select-none touch-none" style={{ WebkitUserSelect: 'none' }}>
      <div ref={wrapRef} className="absolute inset-0" />

      {intro && !result && introData && (
        <VersusIntro
          me={introData.me}
          partner={introData.partner}
          opp={introData.opp}
          opp2={introData.opp2}
          colors={colors}
          looks={introData.looks}
          stats={introData.stats}
          subtitle={introData.subtitle}
          prize={introData.prize}
          requireReady={mode === 'bot'}
          seconds={3}
          userShirts={userShirts}
          botShirts={botShirts}
          userShirtId={selectedUserShirt}
          botShirtId={selectedBotShirt}
          onSelectUserShirt={userShirts.length > 1 ? setSelectedUserShirt : null}
          onSelectBotShirt={mode === 'bot' && botShirts.length > 1 ? setSelectedBotShirt : null}
          onCancel={mode === 'bot' ? () => onExit?.(null) : null}
          onDone={endIntro}
        />
      )}

      {/* Scoreboard */}
      <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-20 pointer-events-none">
        <div className="rounded-xl overflow-hidden border border-white/10 shadow-2xl" style={{ background: 'rgba(6,14,11,0.88)', backdropFilter: 'blur(8px)' }}>
          <div className="px-3 py-1 text-[10px] font-bold tracking-[0.18em] text-emerald-300/80 bg-emerald-500/10 flex items-center gap-2 max-w-[320px] sm:max-w-none flex-wrap leading-snug">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            {isSpectator && (
              <span className="rounded bg-rose-500/25 border border-rose-400/45 px-1.5 py-0.5 text-[9px] font-black text-rose-200 tracking-wider">
                👁 KHÁN GIẢ
              </span>
            )}
            {isDoubles && <span className="rounded bg-sky-400/25 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-200 tracking-wider">ĐÔI 2V2</span>}
            {isOnline
              ? (online?.start?.ranked ? 'XẾP HẠNG' : 'GIAO HỮU')
              : tournamentRound
                ? `${isPractice ? '🤖' : '🏆'} ${tournamentRound.toUpperCase()}`
                : `ĐẤU MÁY · ${botInfo?.name.toUpperCase()}`} · {fmt.label.toUpperCase()}
          </div>
          {[0, 1].map((i) => (
            <div key={i} className={`flex items-center gap-2 px-2.5 py-1.5 ${i === 0 ? 'border-b border-white/5' : ''}`}>
              <span className={`w-2 h-2 rounded-full ${score.server === i ? 'bg-yellow-300 shadow-[0_0_8px_#fde047]' : 'bg-transparent'}`} />
              <Avatar src={slotPlayers[i]?.avatarUrl} name={names[i]} color={colors[i]} size={22} />
              <span className="inline-flex items-center gap-1 rounded bg-white/10 border border-white/15 px-1.5 py-0.5 shrink-0">
                <span className="text-[13px] leading-none">{teamCountryInfo[i].flag}</span>
                <span className="text-[9.5px] font-black tracking-wider text-slate-200">{teamCountryInfo[i].country}</span>
              </span>
              <span className="flex flex-col min-w-0">
                <span className="text-[13px] font-semibold text-white max-w-[165px] sm:max-w-[235px] break-words leading-tight">{names[i]}</span>
                <StaminaBars e={bars[i].e} b={bars[i].b} />
              </span>
              {score.status[i] && (
                <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${score.status[i] === 'match' ? 'bg-red-500 text-white' : 'bg-yellow-400 text-black'}`}>
                  {score.status[i] === 'match' ? 'MATCH PT' : 'GAME PT'}
                </span>
              )}
              <span className="ml-auto flex items-center gap-1.5 pl-3">
                {fmt.gamesToWin > 1 && <span className="w-5 text-center text-[12px] font-bold text-white/50 font-mono">{score.games[i]}</span>}
                <span key={score.points[i]} className="w-8 text-center text-[20px] leading-none font-extrabold text-white font-mono animate-scale-up" style={{ color: score.server === i ? '#FDE68A' : '#fff' }}>
                  {score.points[i]}
                </span>
              </span>
            </div>
          ))}
        </div>
        {isOnline && (spectators.length > 0 || isSpectator) && (
          <div className="mt-1.5 relative pointer-events-auto inline-block">
            <button
              type="button"
              onClick={() => setShowSpectatorList((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 px-2.5 py-1 text-[11px] font-extrabold text-sky-100 hover:border-sky-300/70 transition-colors cursor-pointer"
              style={{ background: 'rgba(6,18,30,0.84)', backdropFilter: 'blur(6px)' }}
              title="Danh sách khán giả đang xem"
            >
              <span>👁️</span>
              <span className="font-mono">{spectators.length}</span>
              <span>khán giả</span>
            </button>
            {showSpectatorList && spectators.length > 0 && (
              <div
                className="mt-1.5 min-w-[180px] max-w-[240px] max-h-[160px] overflow-y-auto rounded-xl border border-white/15 p-2 space-y-1 shadow-2xl"
                style={{ background: 'rgba(6,14,24,0.94)', backdropFilter: 'blur(10px)' }}
              >
                <div className="text-[10px] font-black uppercase tracking-wider text-sky-300 px-1 pb-1 border-b border-white/10">
                  Đang theo dõi ({spectators.length})
                </div>
                {spectators.map((sp) => (
                  <div key={sp.userId} className="flex items-center gap-2 px-1 py-0.5 text-xs text-white/90">
                    <Avatar src={sp.avatarUrl} name={sp.name} color="#38BDF8" size={18} />
                    <span className="truncate font-semibold">{sp.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {!isSpectator && isDoubles && phase === 'serve' && !result && (
          <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold text-sky-100 border border-sky-400/35" style={{ background: 'rgba(6,18,30,0.82)' }}>
            {score.serverSlot === 0
              ? '🏸 BẠN GIAO CẦU (J/K)'
              : score.serverSlot === 2
                ? `🤝 ${slotNamesRef.current[2]} đang giao cầu…`
                : score.receiverSlot === 0
                  ? '🎯 BẠN ĐỠ GIAO CẦU'
                  : `🤝 ${slotNamesRef.current[2]} đỡ giao cầu`}
          </div>
        )}
        {rally >= 4 && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold text-white" style={{ background: rally >= 15 ? 'rgba(255,61,90,0.85)' : 'rgba(16,185,129,0.8)' }}>
            RALLY <span className="font-mono text-[13px]">{rally}</span>
            {rally >= 15 && ' 🔥'}
          </div>
        )}
      </div>

      {/* Top-right controls */}
      <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20 flex flex-col sm:flex-row gap-1.5">
        {mode === 'bot' && (
          <button
            onClick={() => setAssist((a) => !a)}
            className={`game-btn ${assist ? 'ring-1 ring-yellow-300/70' : ''}`}
            data-tip={assist ? 'Tắt điểm rơi cầu' : 'Hiện điểm rơi cầu'}
            aria-label={assist ? 'Tắt điểm rơi cầu' : 'Hiện điểm rơi cầu'}
          >
            🎯
          </button>
        )}
        {isSpectator && onShareWatch && online?.start?.id && (
          <button
            onClick={() => onShareWatch(online.start.id)}
            className="game-btn"
            data-tip="Chép link mời bạn vào xem"
            aria-label="Chép link mời bạn vào xem"
          >
            🔗
          </button>
        )}
        {document.fullscreenEnabled && (
          <button onClick={toggleFullscreen} className="game-btn" data-tip="Toàn màn hình" aria-label="Toàn màn hình">
            ⛶
          </button>
        )}
        <button
          onClick={() => setVoice((v) => !v)}
          className={`game-btn ${voice ? '' : 'opacity-55'}`}
          data-tip={voice ? 'Tắt giọng trọng tài' : 'Bật giọng trọng tài'}
          aria-label={voice ? 'Tắt giọng trọng tài' : 'Bật giọng trọng tài'}
        >
          <MicIcon off={!voice} />
        </button>
        <button
          onClick={() => setMuted((m) => !m)}
          className={`game-btn ${muted ? 'opacity-55' : ''}`}
          data-tip={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
        >
          <SpeakerIcon muted={muted} />
        </button>
        {mode === 'bot' && !result && (
          <button onClick={togglePause} className="game-btn" data-tip="Tạm dừng (Esc)" aria-label="Tạm dừng">
            ⏸
          </button>
        )}
        {!isSpectator && !result && (
          <button
            onClick={() => setReviveOpen(true)}
            className={`game-btn ${canRevive ? 'ring-1 ring-sky-300/70' : 'opacity-60'}`}
            data-tip={`Uống Revive · ${revivePrice} xu (R)`}
            aria-label={`Uống Revive · ${revivePrice} xu`}
          >
            <img
              src="/revive-bottle.png"
              alt="Revive"
              className="h-[26px] w-auto object-contain pointer-events-none drop-shadow-[0_1px_4px_rgba(56,189,248,0.65)]"
            />
          </button>
        )}
        {!isSpectator && (
          <button onClick={() => setShowGuide(true)} className="game-btn font-bold" data-tip="Hướng dẫn chơi" aria-label="Hướng dẫn chơi">
            ?
          </button>
        )}
        <button onClick={leave} className="game-btn" data-tip={isSpectator ? 'Rời chế độ xem' : 'Rời trận đấu'} aria-label={isSpectator ? 'Rời chế độ xem' : 'Rời trận đấu'}>
          ✕
        </button>
      </div>

      {/* Emotes (players + spectators cheer bar) */}
      {isOnline && !result && (
        <div className="absolute top-[260px] sm:top-14 right-2 sm:right-3 z-10 flex flex-col gap-1">
          {EMOTES.map((e) => (
            <button
              key={e}
              onClick={() => sendEmote(e)}
              title={isSpectator ? 'Cổ vũ trận đấu' : 'Gửi biểu cảm'}
              className="w-8 h-8 rounded-lg bg-black/40 hover:bg-black/70 text-[16px] cursor-pointer"
            >
              {e}
            </button>
          ))}
        </div>
      )}
      {emotes.filter((em) => !em.spectator).map((em) => (
        <div key={em.key} className="absolute z-20 text-5xl pointer-events-none animate-[popIn_0.4s_ease-out]" style={{ top: '18%', left: em.side === 0 ? '22%' : '72%' }}>
          {em.e}
        </div>
      ))}
      {emotes.some((em) => em.spectator) && (
        <div className="pointer-events-none absolute left-3 sm:left-4 bottom-20 sm:bottom-20 z-20 flex flex-col gap-1.5 items-start">
          {emotes.filter((em) => em.spectator).map((em) => (
            <div
              key={em.key}
              className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/40 bg-black/75 backdrop-blur px-3 py-1 text-xs font-bold text-white shadow-lg animate-[popIn_0.35s_ease-out]"
            >
              <span className="text-lg leading-none">{em.e}</span>
              <span className="text-sky-200 max-w-[140px] truncate">{em.name}</span>
            </div>
          ))}
        </div>
      )}

      {/* Spectator bottom camera & control dock */}
      {isSpectator && !result && !replayOn && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 sm:bottom-5 z-20 flex justify-center px-3">
          <div
            className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/15 px-2.5 py-2 shadow-2xl"
            style={{ background: 'rgba(6, 16, 26, 0.86)', backdropFilter: 'blur(12px)' }}
          >
            {[
              { id: 'broadcast', label: '📺 Góc TV' },
              { id: 'team0', label: `🎥 ${names[0].slice(0, 14)}` },
              { id: 'team1', label: `🎥 ${names[1].slice(0, 14)}` },
            ].map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => setCamMode(cam.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
                  camMode === cam.id
                    ? 'bg-sky-400 text-slate-950 shadow-[0_0_14px_rgba(56,189,248,0.45)]'
                    : 'bg-white/8 text-slate-200 hover:bg-white/15'
                }`}
                title="Đổi góc camera (phím C)"
              >
                {cam.label}
              </button>
            ))}
            <span className="hidden sm:inline-block w-px h-5 bg-white/15 mx-0.5" />
            <button
              type="button"
              onClick={leave}
              className="rounded-xl border border-rose-400/40 bg-rose-500/18 hover:bg-rose-500/30 px-3 py-1.5 text-xs font-extrabold text-rose-100 transition-colors cursor-pointer"
            >
              Rời xem
            </button>
          </div>
        </div>
      )}

      {/* Banners */}
      {banner && (
        <div key={banner.key} className="absolute inset-x-0 top-[26%] z-20 flex flex-col items-center pointer-events-none px-4 text-center">
          <div
            className="font-display font-extrabold tracking-tight animate-[popIn_0.35s_ease-out]"
            style={{
              fontSize: banner.kind === 'count' ? 'clamp(64px, 14vw, 150px)' : banner.big ? 'clamp(30px, 6vw, 64px)' : 'clamp(22px, 4.2vw, 44px)',
              color: banner.kind === 'bad' ? '#FF8A8A' : banner.kind === 'hot' ? '#FDE68A' : banner.kind === 'info' ? '#5EEAD4' : '#FFFFFF',
              textShadow: '0 4px 24px rgba(0,0,0,0.75), 0 0 2px rgba(0,0,0,0.9)',
            }}
          >
            {banner.text}
          </div>
          {banner.sub && <div className="mt-1 text-sm sm:text-base font-semibold text-white/85" style={{ textShadow: '0 2px 10px rgba(0,0,0,0.8)' }}>{banner.sub}</div>}
        </div>
      )}
      {sub && (
        <div key={sub.key} className="absolute inset-x-0 top-[44%] z-20 flex justify-center pointer-events-none">
          <div className="rounded-full bg-black/60 px-4 py-1.5 text-sm font-bold text-orange-200 animate-fade-in">{sub.text}</div>
        </div>
      )}

      {/* Touch controls: floating joystick on the left, strokes on the right */}
      {!isSpectator && isTouch && !result && (
        <>
          <div
            className="absolute left-0 bottom-0 z-10 w-1/2 h-[62%] touch-none"
            onPointerDown={joyDown}
            onPointerMove={joyMove}
            onPointerUp={joyUp}
            onPointerCancel={joyUp}
          >
            {joy ? (
              <div className="absolute pointer-events-none" style={{ left: joy.ox - JOY_R, top: joy.oy - JOY_R, width: JOY_R * 2, height: JOY_R * 2 }}>
                <div className="absolute inset-0 rounded-full border-2 border-white/30 bg-white/10" />
                <div
                  className="absolute rounded-full bg-white/70 shadow-lg"
                  style={{ width: 46, height: 46, left: JOY_R - 23 + joy.dx, top: JOY_R - 23 + joy.dy }}
                />
              </div>
            ) : (
              <div className="absolute left-6 bottom-6 pointer-events-none w-[104px] h-[104px] rounded-full border-2 border-dashed border-white/25 flex items-center justify-center text-[10px] font-bold text-white/45">
                DI CHUYỂN
              </div>
            )}
          </div>
          <div className="absolute bottom-4 right-4 z-10 hud-skill-grid">
            {STROKES.map(([a, label, hint, variant]) => (
              <button
                key={a}
                type="button"
                onPointerDown={pressPad(a)}
                onContextMenu={(e) => e.preventDefault()}
                className={`hud-skill-btn ${variant} ${held[a] ? 'is-held' : ''}`}
                style={{ gridArea: a }}
              >
                <span className="hud-skill-label">{label}</span>
                <span className="hud-key-pill">{hint}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* PC controls: Glossy 3D Arcade D-pad bottom-left, skill orbs bottom-right */}
      {!isSpectator && !isTouch && !result && (
        <>
          <div className="absolute left-5 bottom-5 z-10 grid grid-cols-3 grid-rows-2 gap-2">
            {DPAD.map(([d, arrow, hint, cell]) => (
              <button
                key={d}
                type="button"
                tabIndex={-1}
                onPointerDown={dirDown(d)}
                onPointerUp={dirUp(d)}
                onPointerCancel={dirUp(d)}
                onPointerLeave={dirUp(d)}
                onContextMenu={(e) => e.preventDefault()}
                className={`hud-dpad-btn ${held[d] ? 'is-held' : ''}`}
                style={{ gridArea: cell }}
                title={`Di chuyển (${hint})`}
              >
                <span className="hud-dpad-arrow">{arrow}</span>
                <span className="hud-dpad-key">{hint}</span>
              </button>
            ))}
          </div>
          <div className="absolute bottom-5 right-5 z-10 hud-skill-grid">
            {STROKES.map(([a, label, hint, variant]) => (
              <button
                key={a}
                type="button"
                tabIndex={-1}
                onPointerDown={pressPad(a)}
                onContextMenu={(e) => e.preventDefault()}
                className={`hud-skill-btn ${variant} ${held[a] ? 'is-held' : ''}`}
                style={{ gridArea: a }}
              >
                <span className="hud-skill-label">{label}</span>
                <span className="hud-key-pill">{hint}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* Live tap-to-aim direction cue (fades after 0.42s or right when the shot lands) */}
      {!isSpectator && aimDir !== 0 && !replayOn && !result && !showHelp && !showGuide && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 sm:bottom-5 z-20 flex justify-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-black/75 backdrop-blur-sm px-3 py-1 text-[11px] font-extrabold tracking-wide text-emerald-300 shadow-lg">
            {aimDir < 0 ? (
              <>
                <span>◀</span>
                <span>NHẮM TRÁI</span>
              </>
            ) : (
              <>
                <span>NHẮM PHẢI</span>
                <span>▶</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* First-time help */}
      {showHelp && !result && (
        <div className="absolute inset-x-0 bottom-24 sm:bottom-8 z-30 flex justify-center px-3">
          <div className="max-w-xl rounded-2xl border border-white/15 bg-black/80 backdrop-blur px-4 py-3 text-[13px] text-white/90 shadow-2xl">
            <div className="font-bold text-emerald-300 mb-1">Cách chơi</div>
            <ul className="space-y-0.5">
              <li><b>Di chuyển</b>: {isTouch ? 'kéo bên trái màn hình' : 'W A S D / mũi tên'}</li>
              <li><b className="text-sky-300">Phông cầu</b>{isTouch ? '' : ' (J)'} · <b className="text-violet-300">Đánh nhẹ, bỏ nhỏ</b>{isTouch ? '' : ' (K)'} · <b className="text-orange-300">Đập cầu</b>{isTouch ? '' : ' (L)'}</li>
              <li><b className="text-emerald-300">Chỉnh hướng</b>: {isTouch ? 'gạt nhanh trái/phải rồi thả và bấm đánh' : 'nhấn nhả nhanh A/D (hoặc W/S) rồi bấm đánh trong 0.4s — không cần giữ phím!'}</li>
            </ul>
            <p className="mt-1 text-white/70">Bấm đúng lúc cầu tới vợt để ra <b className="text-yellow-200">PERFECT</b>. Xem thêm ở nút <b>?</b></p>
            <button onClick={dismissHelp} className="mt-2 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-black cursor-pointer">
              Đã hiểu
            </button>
          </div>
        </div>
      )}

      {/* Help popup */}
      {showGuide && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/65 p-3" onClick={() => setShowGuide(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Hướng dẫn"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0D1C17] text-white shadow-2xl animate-scale-up"
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <div className="font-display text-xl font-extrabold text-emerald-300">Cách chơi & Hướng dẫn</div>
              <button onClick={() => setShowGuide(false)} className="game-btn" title="Đóng (Esc)">
                ✕
              </button>
            </div>
            <div className="px-5 pb-5">
              <HowToPlayContent
                isTouch={isTouch}
                revivePrice={revivePrice}
                variant="match"
                pausedNote={mode === 'bot' && !result}
                onClose={() => setShowGuide(false)}
              />
            </div>
          </div>
        </div>
      )}

      {oppOffline != null && !result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 pointer-events-none">
          <div className="rounded-2xl bg-black/85 border border-white/10 px-6 py-5 text-center text-white">
            <div className="text-lg font-bold">
              {isSpectator ? `${oppOfflineName || 'Người chơi'} mất kết nối` : 'Đối thủ mất kết nối'}
            </div>
            <div className="text-sm text-white/70 mt-1">
              {isSpectator
                ? `Đang chờ kết nối lại… ${oppOffline}s`
                : `Chờ kết nối lại… ${oppOffline}s, sau đó bạn được xử thắng.`}
            </div>
          </div>
        </div>
      )}

      {(netLost || orphaned) && !result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60">
          <div className="rounded-2xl bg-black/85 border border-white/10 px-6 py-5 text-center text-white max-w-xs">
            {orphaned ? (
              <>
                <div className="text-lg font-bold">{isSpectator ? 'Đã ngắt kết nối trận đấu' : 'Trận đấu đã bị huỷ'}</div>
                <div className="text-sm text-white/70 mt-1">
                  {isSpectator
                    ? 'Kết nối tới máy chủ vừa gián đoạn. Bạn có thể quay lại sảnh để vào xem lại.'
                    : 'Máy chủ vừa khởi động lại nên trận này không còn. Không ai bị trừ điểm.'}
                </div>
                <button onClick={() => onExit?.(null)} className="btn-primary mt-4 w-full">Về sảnh</button>
              </>
            ) : (
              <>
                <div className="text-lg font-bold">Mất kết nối…</div>
                <div className="text-sm text-white/70 mt-1">
                  {isSpectator ? 'Đang kết nối lại máy chủ…' : 'Đang kết nối lại. Bạn có 20 giây trước khi bị xử thua.'}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {paused && !result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60">
          <div className="rounded-2xl bg-[#0D1C17] border border-white/10 p-6 w-[280px] text-center text-white shadow-2xl">
            <div className="font-display text-2xl font-extrabold mb-4">Tạm dừng</div>
            <button onClick={togglePause} className="btn-primary w-full mb-2">Tiếp tục</button>
            <button onClick={leave} className="w-full rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5">Bỏ trận</button>
          </div>
        </div>
      )}

      {/* Fireworks and the prize-spin victory music when you win (after the highlights reel) */}
      <VictoryCelebration active={!!(result?.won && !reel)} muted={muted} />

      {/* Revive shop popup */}
      {reviveOpen && !result && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setReviveOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Revive" className="w-full max-w-sm overflow-hidden rounded-3xl border border-sky-300/30 bg-[#08141F] text-white shadow-2xl animate-scale-up">
            <div className="relative flex items-center gap-4 px-5 pt-5 pb-4" style={{ background: 'radial-gradient(120% 120% at 0% 0%, rgba(56,189,248,0.28), transparent 60%)' }}>
              <ReviveBottle />
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold tracking-[0.2em] text-sky-300">NƯỚC BÙ KHOÁNG</div>
                <div className="font-display text-2xl font-black italic tracking-tight">Revive</div>
                <div className="text-[13px] text-white/75 mt-0.5">Hồi đầy <b className="text-amber-300">thể lực</b> và <b className="text-sky-300">hơi</b> ngay lập tức.</div>
              </div>
            </div>
            <div className="px-5 pb-5">
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-white/5 py-2">
                  <div className="text-[10px] font-bold text-white/50">GIÁ</div>
                  <div className="font-mono font-extrabold text-amber-200">{revivePrice} xu</div>
                </div>
                <div className="rounded-xl bg-white/5 py-2">
                  <div className="text-[10px] font-bold text-white/50">BẠN CÓ</div>
                  <div className="font-mono font-extrabold">{coins.toLocaleString('vi-VN')} xu</div>
                </div>
              </div>
              <div className="mt-3">
                <div className="flex justify-between text-[11px] text-white/60 mb-1"><span>Thể lực của bạn</span><span className="font-mono">{bars[0].e}%</span></div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${bars[0].e}%`, background: energyColor(bars[0].e) }} /></div>
              </div>
              <div className="mt-3 text-[12px] text-white/55">Mỗi ván 1 chai. Chỉ uống được khi cầu đã chết (giữa hai điểm).{mode === 'bot' ? ' Trận đang tạm dừng.' : ''}</div>
              <div className="mt-4 flex gap-2">
                <button onClick={() => setReviveOpen(false)} className="flex-1 rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5">Để sau</button>
                <button
                  onClick={buyRevive}
                  disabled={reviveBusy || !canRevive || coins < revivePrice}
                  className="flex-1 rounded-xl py-2.5 font-extrabold text-[#04263A] disabled:opacity-45"
                  style={{ background: 'linear-gradient(135deg,#7DD3FC,#38BDF8)' }}
                >
                  {!canRevive ? 'Chưa uống được' : coins < revivePrice ? 'Thiếu xu' : reviveBusy ? 'Đang mở nắp…' : 'Mua & uống'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Replay skip hint: only while a replay is on screen */}
      {replayOn && (
        <div className="absolute inset-x-0 bottom-[11%] z-40 flex justify-center pointer-events-none">
          <button
            onClick={() => engineRef.current?.skipReplay()}
            className="pointer-events-auto rounded-full border border-white/20 bg-black/70 px-4 py-1.5 text-[13px] font-semibold text-white/90 backdrop-blur hover:bg-black/85 cursor-pointer"
          >
            {isTouch ? '⏭ Bỏ qua' : (
              <>
                Bấm <kbd className="mx-0.5 rounded bg-white/15 px-1.5 py-0.5 font-mono text-[12px] font-bold">S</kbd> để bỏ qua{reel ? ' phần xem lại' : ''}
              </>
            )}
          </button>
        </div>
      )}

      {result && !reel && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-3 overflow-y-auto">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0B1813] text-white shadow-2xl overflow-hidden animate-scale-up my-auto">
            <div
              className="relative px-6 pt-6 pb-5 text-center"
              style={{
                background:
                  result.spectator || result.won
                    ? 'linear-gradient(135deg, rgba(16,185,129,0.35), rgba(253,230,138,0.15))'
                    : 'linear-gradient(135deg, rgba(255,107,107,0.25), rgba(124,58,237,0.15))',
              }}
            >
              <div className="text-5xl mb-1">{result.spectator || result.won ? '🏆' : '💔'}</div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold">
                {result.spectator ? `${result.winnerName} THẮNG!` : result.won ? 'CHIẾN THẮNG!' : 'THUA RỒI…'}
              </div>
              <div className="text-sm text-white/75 mt-1">
                {result.spectator
                  ? result.endedBy === 'forfeit'
                    ? 'Trận đấu kết thúc do có người rời trận'
                    : 'Trận đấu đã khép lại!'
                  : result.endedBy === 'forfeit'
                    ? result.won
                      ? 'Đối thủ bỏ cuộc'
                      : 'Bạn đã rời trận'
                    : result.won
                      ? 'Một trận đấu đáng nhớ!'
                      : 'Phục thù ngay thôi!'}
              </div>
              <div className="mt-3 flex justify-center gap-2 font-mono">
                {result.games.map((g, i) => (
                  <span key={i} className="rounded-lg bg-black/40 px-3 py-1 text-lg font-bold">
                    <span className={g[0] > g[1] ? 'text-emerald-300' : ''}>{g[0]}</span>
                    <span className="text-white/40"> – </span>
                    <span className={g[1] > g[0] ? 'text-orange-300' : ''}>{g[1]}</span>
                  </span>
                ))}
              </div>
              {!result.spectator && result.online && result.ranked && (
                <RatingChange delta={result.delta} rating={result.rating} />
              )}
              {!result.spectator && result.coinsGained > 0 && (
                <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-300/15 border border-amber-300/40 px-3 py-1 text-sm font-extrabold text-amber-200">
                  💰 +{result.coinsGained} xu
                </div>
              )}
              {mode === 'bot' && result.won && result.saved && (
                <div className="mt-3 rounded-xl bg-yellow-300/15 border border-yellow-300/40 px-3 py-2 text-sm font-bold text-yellow-200">
                  {result.gained > 0
                    ? `+${result.gained} điểm hạng (cấp ${botInfo?.name}) · ${result.rating}`
                    : 'Hôm nay đã nhận đủ điểm từ đấu máy. Đấu online để lên hạng tiếp!'}
                </div>
              )}
            </div>
            {youStats && oppStats && (
              <div className="px-6 py-4">
                <div className="grid grid-cols-[1fr_auto_1fr] gap-y-1.5 text-sm">
                  <div className="font-bold text-emerald-300 break-words leading-snug">{names[0]}</div>
                  <div />
                  <div className="font-bold text-right break-words leading-snug" style={{ color: colors[1] }}>{names[1]}</div>
                  {[
                    ['Cú đập', youStats.smashes, oppStats.smashes],
                    ['Đập nhanh nhất', youStats.maxSmash ? `${youStats.maxSmash} km/h` : '–', oppStats.maxSmash ? `${oppStats.maxSmash} km/h` : '–'],
                    ['Điểm ăn trực tiếp', youStats.winners, oppStats.winners],
                    ['Lỗi tự đánh hỏng', youStats.errors, oppStats.errors],
                    ['Cú PERFECT', youStats.perfects ?? '–', oppStats.perfects ?? '–'],
                  ].map(([label, a, b]) => (
                    <div key={label} className="contents">
                      <div className="font-mono font-bold">{a}</div>
                      <div className="text-white/55 text-center px-2">{label}</div>
                      <div className="font-mono font-bold text-right">{b}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 text-center text-xs text-white/55">Rally dài nhất: {result.longestRally} lần chạm cầu</div>
                {result.saveFailed && <div className="mt-2 text-center text-xs text-orange-300">Không lưu được kết quả lên máy chủ.</div>}
              </div>
            )}
            <div className="px-6 pb-6 flex flex-col gap-2">
              {result.spectator ? (
                <>
                  {rematchMatchId && onWatchMatch && (
                    <button
                      onClick={() => onWatchMatch(rematchMatchId)}
                      className="btn-primary w-full py-3 font-extrabold cursor-pointer"
                    >
                      ▶ Xem trận tái đấu ngay!
                    </button>
                  )}
                </>
              ) : tournamentRound && !isPractice ? (
                <button onClick={() => onExit?.(result)} className="btn-primary w-full py-3 font-extrabold">
                  🏆 Tiếp tục giải đấu →
                </button>
              ) : mode === 'bot' ? (
                <>
                  {result.won && level < MAX_BOT_LEVEL && (
                    <button onClick={() => onPlayAgain?.(level + 1)} className="btn-primary w-full">
                      Đấu cấp tiếp theo: {BOT_LEVELS[level]?.name} →
                    </button>
                  )}
                  <button onClick={requestRematch} className={result.won && level < MAX_BOT_LEVEL ? 'w-full rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5' : 'btn-primary w-full'}>
                    {result.won ? 'Đánh lại' : 'Phục thù!'}
                  </button>
                </>
              ) : (
                result.endedBy !== 'forfeit' && (
                  <button onClick={requestRematch} disabled={rematchAsked} className="btn-primary w-full disabled:opacity-60">
                    {rematchAsked ? (oppRematch ? 'Đang vào trận…' : 'Đang chờ đối thủ đồng ý…') : oppRematch ? 'Đối thủ muốn tái đấu! Chấp nhận' : 'Tái đấu'}
                  </button>
                )
              )}
              {engineRef.current?.highlights?.length > 0 && (
                <button
                  onClick={() => {
                    if (engineRef.current?.playReel()) setReel(true);
                  }}
                  className="w-full rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5 cursor-pointer"
                >
                  🎬 Xem lại pha hay ({engineRef.current.highlights.length})
                </button>
              )}
              <button onClick={leave} className="w-full rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5 cursor-pointer">
                {result.spectator ? 'Về sảnh Online' : isPractice ? 'Chọn cấp Bot khác' : 'Về sảnh'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}

function RatingChange({ delta, rating }) {
  const before = tierOf(rating - delta);
  const after = tierOf(rating);
  const up = delta >= 0;
  return (
    <div className="mt-3 flex flex-col items-center gap-1">
      <div className="flex items-center gap-2 text-sm">
        <span style={{ color: after.color }} className="font-bold">
          {after.icon} {after.name}
        </span>
        <span className="font-mono text-white/80">{rating}</span>
        <span className={`font-mono font-extrabold ${up ? 'text-emerald-300' : 'text-red-300'}`}>
          {up ? '+' : ''}
          {delta}
        </span>
      </div>
      {after.index !== before.index && (
        <div className={`text-xs font-bold ${after.index > before.index ? 'text-yellow-200' : 'text-red-200'}`}>
          {after.index > before.index ? `⬆ THĂNG HẠNG ${after.name.toUpperCase()}!` : `⬇ Rớt xuống ${after.name}`}
        </div>
      )}
    </div>
  );
}

const energyColor = (e) => (e > 50 ? '#F59E0B' : e > 25 ? '#F97316' : '#EF4444');

// Two thin bars under a name: thể lực (whole match) and hơi (this rally).
function StaminaBars({ e, b }) {
  return (
    <span className="mt-0.5 flex flex-col gap-[2px] w-[96px] sm:w-[120px]" title={`Thể lực ${e}% · Hơi ${b}%`}>
      <span className="h-[4px] rounded-full bg-white/10 overflow-hidden">
        <span className="block h-full rounded-full transition-[width] duration-150" style={{ width: `${e}%`, background: energyColor(e) }} />
      </span>
      <span className="h-[3px] rounded-full bg-white/10 overflow-hidden">
        <span className="block h-full rounded-full transition-[width] duration-150" style={{ width: `${b}%`, background: b > 30 ? '#38BDF8' : '#A78BFA' }} />
      </span>
    </span>
  );
}

// A sports-drink bottle drawn in SVG (white bottle, blue cap and label).
function MicIcon({ off = false }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M12 18v3M8.5 21h7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      {off && <path d="M4 4l16 16" stroke="#F87171" strokeWidth="2.4" strokeLinecap="round" />}
    </svg>
  );
}

function SpeakerIcon({ muted = false }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 9.5h3.8L13 5.2v13.6l-5.2-4.3H4a1.2 1.2 0 0 1-1.2-1.2v-2.6A1.2 1.2 0 0 1 4 9.5Z" fill="currentColor" />
      {muted ? (
        <path d="M16.5 9.2l4.5 5.6M21 9.2l-4.5 5.6" stroke="#F87171" strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <>
          <path d="M16.3 8.8a4.6 4.6 0 0 1 0 6.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M19.2 6.2a8.2 8.2 0 0 1 0 11.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

function ReviveBottle() {
  return (
    <img
      src="/revive-bottle.png"
      alt="Chai nước Revive"
      className="h-24 w-auto shrink-0 object-contain drop-shadow-[0_8px_18px_rgba(56,189,248,0.5)]"
    />
  );
}
