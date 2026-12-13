import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Engine } from '../../game/engine';
import { Renderer3D } from '../../game/renderer3d';
import { ArenaAudio } from '../../game/audio';
import { Bot, BOT_LEVELS, MAX_BOT_LEVEL } from '../../game/ai';
import { FORMATS } from '../../game/physics';
import { commentate, streakLine } from '../../game/commentary';
import { getRtt } from '../../game/net';
import { tierOf } from '../../game/ranks';
import api from '../../api/axios';
import VictoryCelebration from './VictoryCelebration';
import VersusIntro from './VersusIntro';
import { lookOf, statsOf, pickContrastingBotGear } from '../../game/gearUtil';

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
// Stroke buttons (same layout on phone and PC): [action, label, key hint, size classes, idle bg, lit bg]
const STROKES = [
  ['soft', 'NHẸ', 'K', 'w-14 h-14 text-[11px] font-bold', 'rgba(167,139,250,0.42)', 'rgba(167,139,250,0.9)'],
  ['jump', 'NHẢY', 'Space', 'w-14 h-14 text-[11px] font-bold', 'rgba(255,255,255,0.14)', 'rgba(255,255,255,0.45)'],
  ['power', 'PHÔNG', 'J', 'w-[124px] h-16 text-[15px] font-extrabold justify-self-end', 'rgba(56,189,248,0.42)', 'rgba(56,189,248,0.9)'],
  ['smash', 'ĐẬP', 'L', 'w-[76px] h-16 text-[15px] font-extrabold', 'rgba(255,122,69,0.6)', 'rgba(255,122,69,0.98)'],
];
const STROKE_GRID = { gridTemplateAreas: '"soft jump" "power smash"' };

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
export default function MatchView({ mode, level = 1, format = 'quick', me, opponent, online, onExit, onPlayAgain, loggedIn, guestToken, gear, catalog, coins: coinsIn = 0, revivePrice = 120, onCoins, caps, rewards }) {
  const wrapRef = useRef(null);
  const keysRef = useRef({ up: false, down: false, left: false, right: false });
  const joyRef = useRef({ x: 0, y: 0 });
  const joyOrigin = useRef(null);
  const [joy, setJoy] = useState(null);
  const engineRef = useRef(null);
  const rendererRef = useRef(null);
  const audioRef = useRef(null);
  const botRef = useRef(null);
  const seqRef = useRef(0);
  const youRef = useRef(online?.start?.you ?? 0);
  const namesRef = useRef([me.name, opponent.name]);

  const [score, setScore] = useState(() => {
    if (online?.start?.resumed) {
      const s = online.start;
      const y = s.you ?? 0;
      return {
        points: [s.points?.[y] ?? 0, s.points?.[1 - y] ?? 0],
        games: [s.games?.[y] ?? 0, s.games?.[1 - y] ?? 0],
        server: s.server === y ? 0 : 1,
        status: [null, null],
      };
    }
    return { points: [0, 0], games: [0, 0], server: 0, status: [null, null] };
  });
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
  const [assist, setAssist] = useState(mode === 'bot' && level === 1);
  const [paused, setPaused] = useState(false);
  const [intro, setIntro] = useState(() => !online?.start?.resumed); // versus splash during the opening countdown
  const endIntro = useCallback(() => setIntro(false), []);
  const [webglError, setWebglError] = useState(false);
  const [oppOffline, setOppOffline] = useState(null);
  const [emotes, setEmotes] = useState([]);
  const [showHelp, setShowHelp] = useState(() => localStorage.getItem('game_help_seen') !== '1');
  const [rematchAsked, setRematchAsked] = useState(false);
  const [oppRematch, setOppRematch] = useState(false);
  const [netLost, setNetLost] = useState(false);
  const [orphaned, setOrphaned] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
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
  const colors = ['#10B981', botInfo?.color || '#FF7A45'];
  const botGearRef = useRef(null);
  if (mode === 'bot' && !botGearRef.current && catalog) {
    botGearRef.current = pickContrastingBotGear(gear?.ids, catalog, (level || 1) + (opponent?.name?.length || 0));
  }

  // Data for the versus splash: gear looks, a stat comparison and what the win pays.
  // Home player always keeps their chosen jersey; Away player / Bot automatically switches if colors clash!
  const [introData] = useState(() => {
    const ranked = mode === 'online' && !!online?.start?.ranked;
    const youIdx = online?.start?.you ?? 0;
    const myIds = online?.start ? online.start.players[youIdx]?.gear || gear?.ids : gear?.ids;
    const oppIds = online?.start ? online.start.players[1 - youIdx]?.gear : botGearRef.current;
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
    return {
      me,
      opp: { name: opponent?.name || 'Đối thủ', avatarUrl: opponent?.avatarUrl, rating: mode === 'online' ? opponent?.rating : null },
      looks: [lookOf(myIds, catalog), lookOf(oppIds, catalog)],
      stats: [withGear(myIds), oppStats],
      subtitle: mode === 'bot' ? `Đấu máy · ${botInfo?.name}` : ranked ? 'Xếp hạng' : 'Giao hữu',
      prize,
    };
  });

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
    const youIdx = online?.start?.you ?? 0;
    const myGear = online?.start ? online.start.players[youIdx]?.gear || gear?.ids : gear?.ids;
    const oppGear = online?.start ? online.start.players[1 - youIdx]?.gear : botGearRef.current;
    renderer.setPlayers(namesRef.current, colors, [lookOf(myGear, catalog), lookOf(oppGear, catalog)]);
    const socket = online?.socket;
    const you = youRef.current;
    const mir = you === 0 ? 1 : -1;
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
          setScore({ points: [...eng.score.points], games: [...eng.score.games], server: d.server, status: st });
          setRally(0);
          lastServer = d.server;
          if (st[d.server] === 'match' || st[1 - d.server] === 'match') flashBanner({ text: 'MATCH POINT', kind: 'hot' }, 1500);
          else if (st[d.server] === 'game' || st[1 - d.server] === 'game') flashBanner({ text: 'GAME POINT', kind: 'hot' }, 1500);
          break;
        }
        case 'swing':
          if (d.player === 0) audio.swing();
          break;
        case 'hit':
          audio.hit(d.shot, d.perfect);
          setRally(d.rally);
          break;
        case 'land':
          if (d.net) audio.net();
          else audio.land();
          break;
        case 'point': {
          const youWon = d.winner === 0;
          if (youWon) audio.cheer(Math.min(1, 0.45 + d.rally * 0.04));
          else audio.groan();
          setScore((s) => ({ ...s, points: [...d.points], games: [...d.games], server: d.winner, status: d.status || [null, null] }));
          const c = commentate(d, namesRef.current, 0);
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
          flashBanner({ text: 'REVIVE!', sub: `${namesRef.current[d.player]} uống Revive, hồi đầy thể lực`, kind: 'info' }, 1800);
          break;
        default:
          break;
      }
    };

    const onLocalHit = (h) => {
      if (!socket) return;
      socket.emit('match:hit', { ...h, x: h.x * mir, z: h.z * mir, vx: h.vx * mir, vz: h.vz * mir, seq: seqRef.current });
    };

    const engine = new Engine({ mode: mode === 'online' ? 'online' : 'local', format: online?.start?.format || format, firstServer: Math.random() < 0.5 ? 0 : 1, onEvent, onLocalHit });
    engineRef.current = engine;
    // Gear stats count in bot and friendly matches, not in ranked ones.
    if (gear?.stats && !(mode === 'online' && online?.start?.ranked)) engine.setGear(0, gear.stats);
    if (online?.start?.resumed) {
      const s = online.start;
      engine.score.points = [s.points[you], s.points[1 - you]];
      engine.score.games = [s.games[you], s.games[1 - you]];
      engine.phaseT = 2.5;
    }
    if (mode === 'bot') {
      const bot = new Bot(level, 1);
      bot.attach(engine);
      engine.players[1].autoRevive = true; // the bot drinks its own Revive when worn out
      botRef.current = bot;
    }

    const finishBot = async (d) => {
      const st = d.stats[0];
      const won = d.winner === 0;
      const res = { won, games: d.score.history.map((g) => [...g]), stats: d.stats, longestRally: d.longestRally };
      setResult(res);
      if (loggedIn) {
        try {
          const r = await api.post('/game/bot-result', {
            level,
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
      const L = (i) => (i === you ? 0 : 1);
      handlers['match:serve'] = (d) => {
        seqRef.current = d.seq;
        engine.score.points = [d.points[you], d.points[1 - you]];
        engine.score.games = [d.games[you], d.games[1 - you]];
        engine.startServe(L(d.server));
      };
      handlers['match:hit'] = (h) => {
        seqRef.current = h.seq;
        if (h.hitter === you) return;
        const forward = Math.round(((h.lag + getRtt() / 2) / 1000) * 120);
        engine.applyRemoteHit({ ...h, x: h.x * mir, z: (h.z || 0) * mir, vx: h.vx * mir, vz: (h.vz || 0) * mir }, forward);
      };
      handlers['match:point'] = (p) => {
        const pts = [p.points[you], p.points[1 - you]];
        const games = [p.games[you], p.games[1 - you]];
        engine.applyServerPoint({
          winner: L(p.winner),
          reason: p.reason,
          hitter: p.hitter == null ? null : L(p.hitter),
          landX: p.landX == null ? null : p.landX * mir,
          landZ: p.landZ == null ? null : p.landZ * mir,
          margin: p.margin,
          line: p.line,
          points: pts,
          games,
          history: (p.history || []).map((g) => [g[you], g[1 - you]]),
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
        const won = r.winner === you;
        renderer.event('over', { winner: won ? 0 : 1 });
        if (won) audio.cheer(1);
        else audio.groan();
        setResult({
          won,
          online: true,
          endedBy: r.endedBy,
          ranked: r.ranked,
          delta: r.deltas[you],
          rating: r.ratings[you],
          games: (r.games?.length ? r.games : [r.points]).map((g) => [g[you], g[1 - you]]),
          stats: [r.stats[you], r.stats[1 - you]].map((s, i) => ({ ...s, perfects: engine.stats[i].perfects })),
          longestRally: r.longestRally,
          ...(pendingCoinsGained != null ? { coinsGained: pendingCoinsGained } : {}),
        });
      };
      handlers['match:pos'] = (p) => engine.setRemote({ ...p, x: p.x * mir, z: (p.z || 0) * mir });
      handlers['match:revive'] = (d) => engine.drinkRevive(d.from === you ? 0 : 1);
      handlers['match:coins'] = (d) => {
        pendingCoinsGained = d.gained;
        setResult((cur) => (cur ? { ...cur, coinsGained: d.gained } : cur));
        setCoins(d.coins);
        onCoins?.(d.coins);
      };
      handlers['match:emote'] = (e) => {
        const key = Math.random();
        const side = e.from === you ? 0 : 1;
        setEmotes((cur) => [...cur.slice(-4), { key, e: e.e, side }]);
        setTimeout(() => setEmotes((cur) => cur.filter((x) => x.key !== key)), 2200);
      };
      handlers['match:opponent-offline'] = (d) => setOppOffline(d.seconds);
      handlers['match:opponent-online'] = () => setOppOffline(null);
      handlers['match:rematch-requested'] = () => setOppRematch(true);
      let orphanTimer = null;
      handlers.disconnect = () => {
        clearTimeout(orphanTimer);
        orphanTimer = null;
        if (!finished) setNetLost(true);
      };
      handlers.connect = () => {
        setNetLost(false);
        clearTimeout(orphanTimer);
        // A live match is re-sent as match:start (the parent remounts us). Silence means it is gone.
        if (!finished) orphanTimer = setTimeout(() => setOrphaned(true), 5000);
      };
      handlers.__cleanup = () => clearTimeout(orphanTimer);
      Object.entries(handlers).forEach(([ev, fn]) => ev !== '__cleanup' && socket.on(ev, fn));
      posTimer = setInterval(() => {
        const s = engine.snapshotForNet();
        socket.volatile.emit('match:pos', { ...s, x: s.x * mir, z: s.z * mir });
      }, 50);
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
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const eng = engineRef.current;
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
      if (!eng.paused) {
        const slow = mode === 'bot' && renderer.hitStop > 0 ? 0.15 : 1;
        if (botRef.current) botRef.current.update(eng, dt * slow);
        eng.update(dt * slow);
        audio.setTension(Math.min(1, eng.rallyHits / 16) * (eng.phase === 'rally' ? 1 : 0.4));
      }
      renderer.draw(eng, dt, { assist: assistRef.current });
      barT += dt;
      if (barT > 0.15) {
        barT = 0;
        const [a, b] = eng.players;
        const nb = [{ e: Math.round(a.energy), b: Math.round(a.breath) }, { e: Math.round(b.energy), b: Math.round(b.breath) }];
        setBars((cur) => (cur[0].e === nb[0].e && cur[0].b === nb[0].b && cur[1].e === nb[1].e && cur[1].b === nb[1].b ? cur : nb));
        const cr = eng.canRevive(0);
        setCanRevive((c) => (c === cr ? c : cr));
      }
      if (!!eng.replay !== replayShown) {
        replayShown = !!eng.replay;
        setReplayOn(replayShown);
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
      if (e.code === 'Escape' && mode === 'bot' && !finished) {
        setPaused((p) => !p);
        return;
      }
      if (e.code === 'KeyR' && !e.repeat && !finished) {
        e.preventDefault();
        setReviveOpen((o) => !o);
        return;
      }
      // S during a replay skips it (in the end-of-match reel: skips the whole reel)
      if (e.code === 'KeyS' && !e.repeat && engineRef.current?.replay) {
        e.preventDefault();
        engineRef.current.skipReplay();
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
      if (mode === 'online' && !finished) e.preventDefault();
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
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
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
    if (engineRef.current) engineRef.current.paused = mode === 'bot' && !result && (paused || showHelp || showGuide || reviveOpen);
  }, [paused, showHelp, showGuide, reviveOpen, result, mode]);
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
        <VersusIntro me={introData.me} opp={introData.opp} colors={colors} looks={introData.looks} stats={introData.stats} subtitle={introData.subtitle} prize={introData.prize} seconds={3} onDone={endIntro} />
      )}

      {/* Scoreboard */}
      <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-10 pointer-events-none">
        <div className="rounded-xl overflow-hidden border border-white/10 shadow-2xl" style={{ background: 'rgba(6,14,11,0.88)', backdropFilter: 'blur(8px)' }}>
          <div className="px-3 py-1 text-[10px] font-bold tracking-[0.18em] text-emerald-300/80 bg-emerald-500/10 flex items-center gap-2 max-w-[300px] sm:max-w-none flex-wrap leading-snug">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            {mode === 'online' ? (online?.start?.ranked ? 'XẾP HẠNG' : 'GIAO HỮU') : `ĐẤU MÁY · ${botInfo?.name.toUpperCase()}`} · {fmt.label.toUpperCase()}
          </div>
          {[0, 1].map((i) => (
            <div key={i} className={`flex items-center gap-2 px-2.5 py-1.5 ${i === 0 ? 'border-b border-white/5' : ''}`}>
              <span className={`w-2 h-2 rounded-full ${score.server === i ? 'bg-yellow-300 shadow-[0_0_8px_#fde047]' : 'bg-transparent'}`} />
              <Avatar src={i === 0 ? me.avatarUrl : opponent.avatarUrl} name={names[i]} color={colors[i]} size={22} />
              <span className="flex flex-col min-w-0">
                <span className="text-[13px] font-semibold text-white max-w-[150px] sm:max-w-[220px] break-words leading-tight">{names[i]}</span>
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
        {rally >= 4 && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold text-white" style={{ background: rally >= 15 ? 'rgba(255,61,90,0.85)' : 'rgba(16,185,129,0.8)' }}>
            RALLY <span className="font-mono text-[13px]">{rally}</span>
            {rally >= 15 && ' 🔥'}
          </div>
        )}
      </div>

      {/* Top-right controls */}
      <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-10 flex flex-col sm:flex-row gap-1.5">
        {mode === 'bot' && (
          <button onClick={() => setAssist((a) => !a)} className={`game-btn ${assist ? 'ring-1 ring-yellow-300/70' : ''}`} title="Hiện điểm rơi của cầu">
            🎯
          </button>
        )}
        {document.fullscreenEnabled && (
          <button onClick={toggleFullscreen} className="game-btn" title="Toàn màn hình">
            ⛶
          </button>
        )}
        <button onClick={() => setVoice((v) => !v)} className={`game-btn ${voice ? '' : 'opacity-50'}`} title="Giọng trọng tài">
          🎙️
        </button>
        <button onClick={() => setMuted((m) => !m)} className="game-btn" title="Âm thanh">
          {muted ? '🔇' : '🔊'}
        </button>
        {mode === 'bot' && !result && (
          <button onClick={togglePause} className="game-btn" title="Tạm dừng (Esc)">
            ⏸
          </button>
        )}
        {!result && (
          <button onClick={() => setReviveOpen(true)} className={`game-btn ${canRevive ? 'ring-1 ring-sky-300/70' : 'opacity-60'}`} title="Revive: hồi đầy thể lực (R)">
            🧃
          </button>
        )}
        <button onClick={() => setShowGuide(true)} className="game-btn font-bold" title="Hướng dẫn">
          ?
        </button>
        <button onClick={leave} className="game-btn" title="Rời trận">
          ✕
        </button>
      </div>

      {/* Emotes */}
      {mode === 'online' && !result && (
        <div className="absolute top-[260px] sm:top-14 right-2 sm:right-3 z-10 flex flex-col gap-1">
          {EMOTES.map((e) => (
            <button key={e} onClick={() => sendEmote(e)} className="w-8 h-8 rounded-lg bg-black/40 hover:bg-black/70 text-[16px]">
              {e}
            </button>
          ))}
        </div>
      )}
      {emotes.map((em) => (
        <div key={em.key} className="absolute z-20 text-5xl pointer-events-none animate-[popIn_0.4s_ease-out]" style={{ top: '18%', left: em.side === 0 ? '22%' : '72%' }}>
          {em.e}
        </div>
      ))}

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
      {isTouch && !result && (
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
          <div className="absolute bottom-4 right-3 z-10 grid grid-cols-2 gap-2 items-end justify-items-center" style={STROKE_GRID}>
            {STROKES.map(([a, label, , size, bg, lit]) => (
              <button
                key={a}
                onPointerDown={pressPad(a)}
                onContextMenu={(e) => e.preventDefault()}
                className={`touch-pad ${size} text-center`}
                style={{ gridArea: a, background: held[a] ? lit : bg }}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}

      {/* PC controls: D-pad bottom-left, stroke buttons bottom-right. Lit while held by key or mouse. */}
      {!isTouch && !result && (
        <>
          <div className="absolute left-4 bottom-4 z-10 grid grid-cols-3 grid-rows-2 gap-1.5">
            {DPAD.map(([d, arrow, hint, cell]) => (
              <button
                key={d}
                tabIndex={-1}
                onPointerDown={dirDown(d)}
                onPointerUp={dirUp(d)}
                onPointerCancel={dirUp(d)}
                onPointerLeave={dirUp(d)}
                onContextMenu={(e) => e.preventDefault()}
                className={`pc-pad w-12 h-12 rounded-xl flex-col leading-none ${held[d] ? 'pad-on' : ''}`}
                style={{ gridArea: cell }}
                title={`Di chuyển (${hint})`}
              >
                <span className="text-[15px]">{arrow}</span>
                <span className="mt-0.5 text-[9px] font-bold text-white/60">{hint}</span>
              </button>
            ))}
          </div>
          <div className="absolute bottom-4 right-4 z-10 grid grid-cols-2 gap-2 items-end justify-items-center" style={STROKE_GRID}>
            {STROKES.map(([a, label, hint, size, bg, lit]) => (
              <button
                key={a}
                tabIndex={-1}
                onPointerDown={pressPad(a)}
                onContextMenu={(e) => e.preventDefault()}
                className={`touch-pad pc-pad ${size} flex-col text-center ${held[a] ? 'pad-on' : ''}`}
                style={{ gridArea: a, background: held[a] ? lit : bg }}
              >
                <span>{label}</span>
                <span className="mt-1 text-[9px] font-bold text-white/65">{hint}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* First-time help */}
      {showHelp && !result && (
        <div className="absolute inset-x-0 bottom-24 sm:bottom-8 z-30 flex justify-center px-3">
          <div className="max-w-xl rounded-2xl border border-white/15 bg-black/80 backdrop-blur px-4 py-3 text-[13px] text-white/90 shadow-2xl">
            <div className="font-bold text-emerald-300 mb-1">Cách chơi</div>
            <ul className="space-y-0.5">
              <li><b>Di chuyển</b>: {isTouch ? 'kéo bên trái màn hình' : 'W A S D / mũi tên'}</li>
              <li><b className="text-sky-300">Phông cầu</b>{isTouch ? '' : ' (J)'} · <b className="text-violet-300">Đánh nhẹ, bỏ nhỏ</b>{isTouch ? '' : ' (K)'}</li>
              <li><b className="text-orange-300">Đập cầu</b>{isTouch ? '' : ' (L)'} khi cầu cao</li>
            </ul>
            <p className="mt-1 text-white/70">Bấm đúng lúc cầu tới vợt để ra <b className="text-yellow-200">PERFECT</b>. Xem thêm ở nút <b>?</b></p>
            <button onClick={dismissHelp} className="mt-2 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-black">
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
              <div className="font-display text-xl font-extrabold text-emerald-300">Hướng dẫn</div>
              <button onClick={() => setShowGuide(false)} className="game-btn" title="Đóng (Esc)">
                ✕
              </button>
            </div>
            <div className="px-5 pb-5 text-[13px] text-white/85 space-y-3">
              <div>
                <div className="font-bold text-white mb-1">Điều khiển</div>
                <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
                  {[
                    ['Di chuyển', isTouch ? 'kéo bên trái màn hình' : 'W A S D / ↑ ← ↓ →', 'text-emerald-200'],
                    ['Phông cầu', isTouch ? 'nút PHÔNG' : 'J / Z', 'text-sky-300'],
                    ['Đánh nhẹ, bỏ nhỏ', isTouch ? 'nút NHẸ' : 'K / X', 'text-violet-300'],
                    ['Đập cầu', isTouch ? 'nút ĐẬP' : 'L', 'text-orange-300'],
                    ['Nhảy', isTouch ? 'nút NHẢY' : 'Space', 'text-white'],
                    ['Uống Revive', isTouch ? 'nút 🧃' : 'R', 'text-sky-300'],
                    ...(isTouch ? [] : [['Tạm dừng / đóng', 'Esc', 'text-white/70']]),
                  ].map(([what, key, color]) => (
                    <div key={what} className="contents">
                      <b className={color}>{what}</b>
                      <span className="font-mono text-white/80">({key})</span>
                    </div>
                  ))}
                  {!isTouch && (
                    <span className="col-span-2 mt-1 text-white/60">
                      Có thể bấm chuột vào các nút mũi tên (góc trái dưới) và nút đánh (góc phải dưới); nút sáng lên khi đang được bấm.
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="font-bold text-white mb-1">Mẹo chơi</div>
                <ul className="space-y-1 list-disc pl-5 text-white/75">
                  <li>Bấm đánh đúng lúc cầu tới vợt để ra <b className="text-yellow-200">PERFECT</b>.</li>
                  <li><b className="text-orange-300">Đập, tạt, chặt</b>: giữ lên ({isTouch ? 'kéo lên' : 'W / ↑'}) khi đánh.</li>
                  <li><b className="text-sky-300">Phông cao an toàn</b>: giữ xuống ({isTouch ? 'kéo xuống' : 'S / ↓'}) khi đánh.</li>
                  <li><b>Đưa cầu dọc biên</b>: giữ trái / phải ({isTouch ? 'kéo sang bên' : 'A / D'}) khi đánh.</li>
                  <li><b className="text-red-400">Jump smash</b>: nhảy ({isTouch ? 'NHẢY' : 'Space'}) rồi bấm Phông ({isTouch ? 'PHÔNG' : 'J'}) hoặc Đập ({isTouch ? 'ĐẬP' : 'L'}) khi cầu cao.</li>
                  <li><b className="text-amber-300">Thể lực</b> (thanh cam dưới tên): tụt dần cả trận. Dưới một nửa là chạy chậm, đánh yếu đi.</li>
                  <li><b className="text-sky-300">Hơi</b> (thanh xanh): tụt trong pha cầu dài, càng cạn cầu càng yếu và dễ hỏng; hồi đầy khi sang điểm mới.</li>
                  <li><b className="text-sky-300">Revive</b>: {revivePrice} xu, hồi đầy cả hai thanh. Mỗi ván 1 chai, uống khi cầu đã chết.</li>
                  <li>Giao cầu chéo sân vào ô sáng vàng.</li>
                  <li>Cầu sắp ra ngoài? Cứ để rơi.</li>
                </ul>
              </div>
              {mode === 'bot' && !result && <div className="text-[11px] text-white/45">Trận đấu đang tạm dừng trong lúc xem hướng dẫn.</div>}
              <button onClick={() => setShowGuide(false)} className="btn-primary w-full">
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}

      {oppOffline != null && !result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
          <div className="rounded-2xl bg-black/85 border border-white/10 px-6 py-5 text-center text-white">
            <div className="text-lg font-bold">Đối thủ mất kết nối</div>
            <div className="text-sm text-white/70 mt-1">Chờ kết nối lại… {oppOffline}s, sau đó bạn được xử thắng.</div>
          </div>
        </div>
      )}

      {(netLost || orphaned) && !result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60">
          <div className="rounded-2xl bg-black/85 border border-white/10 px-6 py-5 text-center text-white max-w-xs">
            {orphaned ? (
              <>
                <div className="text-lg font-bold">Trận đấu đã bị huỷ</div>
                <div className="text-sm text-white/70 mt-1">Máy chủ vừa khởi động lại nên trận này không còn. Không ai bị trừ điểm.</div>
                <button onClick={() => onExit?.(null)} className="btn-primary mt-4 w-full">Về sảnh</button>
              </>
            ) : (
              <>
                <div className="text-lg font-bold">Mất kết nối…</div>
                <div className="text-sm text-white/70 mt-1">Đang kết nối lại. Bạn có 20 giây trước khi bị xử thua.</div>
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
            <div className="relative px-6 pt-6 pb-5 text-center" style={{ background: result.won ? 'linear-gradient(135deg, rgba(16,185,129,0.35), rgba(253,230,138,0.15))' : 'linear-gradient(135deg, rgba(255,107,107,0.25), rgba(124,58,237,0.15))' }}>
              <div className="text-5xl mb-1">{result.won ? '🏆' : '💔'}</div>
              <div className="font-display text-3xl font-extrabold">{result.won ? 'CHIẾN THẮNG!' : 'THUA RỒI…'}</div>
              <div className="text-sm text-white/75 mt-1">
                {result.endedBy === 'forfeit' ? (result.won ? 'Đối thủ bỏ cuộc' : 'Bạn đã rời trận') : result.won ? 'Một trận đấu đáng nhớ!' : 'Phục thù ngay thôi!'}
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
              {result.online && result.ranked && (
                <RatingChange delta={result.delta} rating={result.rating} />
              )}
              {result.coinsGained > 0 && (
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
              {mode === 'bot' ? (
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
                  className="w-full rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5"
                >
                  🎬 Xem lại pha hay ({engineRef.current.highlights.length})
                </button>
              )}
              <button onClick={() => onExit?.(result)} className="w-full rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5">
                Về sảnh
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
function ReviveBottle() {
  return (
    <svg width="64" height="96" viewBox="0 0 64 96" aria-hidden="true" className="shrink-0 drop-shadow-[0_8px_18px_rgba(56,189,248,0.45)]">
      <defs>
        <linearGradient id="rvBody" x1="0" x2="1">
          <stop offset="0" stopColor="#E6F6FF" />
          <stop offset="0.45" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#CFE9F7" />
        </linearGradient>
        <linearGradient id="rvLabel" x1="0" x2="1">
          <stop offset="0" stopColor="#0369A1" />
          <stop offset="1" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <rect x="22" y="2" width="20" height="12" rx="3" fill="#0284C7" />
      <rect x="22" y="10" width="20" height="3" fill="#0369A1" />
      <path d="M24 14 h16 v6 c0 3 10 6 10 16 v48 c0 6 -4 10 -10 10 h-16 c-6 0 -10 -4 -10 -10 v-48 c0 -10 10 -13 10 -16 z" fill="url(#rvBody)" stroke="#BAE6FD" strokeWidth="1" />
      <rect x="14" y="44" width="36" height="28" fill="url(#rvLabel)" />
      <text x="32" y="58" textAnchor="middle" fontSize="11" fontWeight="900" fontStyle="italic" fill="#FFFFFF" fontFamily="system-ui, sans-serif">Revive</text>
      <text x="32" y="67" textAnchor="middle" fontSize="5" fontWeight="700" fill="#BAE6FD" fontFamily="system-ui, sans-serif">ISOTONIC</text>
      <rect x="18" y="24" width="4" height="56" rx="2" fill="#FFFFFF" opacity="0.7" />
    </svg>
  );
}
