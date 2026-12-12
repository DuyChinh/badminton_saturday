import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Engine } from '../../game/engine';
import { Renderer } from '../../game/renderer';
import { ArenaAudio } from '../../game/audio';
import { Bot, BOT_LEVELS } from '../../game/ai';
import { FORMATS } from '../../game/physics';
import { commentate, streakLine } from '../../game/commentary';
import { getRtt } from '../../game/net';
import { tierOf } from '../../game/ranks';
import api from '../../api/axios';

const KEYMAP = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  KeyJ: 'power',
  KeyZ: 'power',
  Space: 'power',
  KeyK: 'soft',
  KeyX: 'soft',
  KeyL: 'soft',
};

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
export default function MatchView({ mode, level = 1, format = 'quick', me, opponent, online, onExit, onPlayAgain, loggedIn }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const rendererRef = useRef(null);
  const audioRef = useRef(null);
  const botRef = useRef(null);
  const seqRef = useRef(0);
  const youRef = useRef(online?.start?.you ?? 0);
  const namesRef = useRef([me.name, opponent.name]);

  const [score, setScore] = useState({ points: [0, 0], games: [0, 0], server: 0, status: [null, null] });
  const [banner, setBanner] = useState(null);
  const [sub, setSub] = useState(null);
  const [rally, setRally] = useState(0);
  const [result, setResult] = useState(null);
  const [muted, setMuted] = useState(() => localStorage.getItem('game_muted') === '1');
  const [voice, setVoice] = useState(() => localStorage.getItem('game_voice') !== '0');
  const [assist, setAssist] = useState(mode === 'bot' && level === 1);
  const [paused, setPaused] = useState(false);
  const [oppOffline, setOppOffline] = useState(null);
  const [emotes, setEmotes] = useState([]);
  const [showHelp, setShowHelp] = useState(() => localStorage.getItem('game_help_seen') !== '1');
  const [portrait, setPortrait] = useState(false);
  const [rematchAsked, setRematchAsked] = useState(false);
  const [oppRematch, setOppRematch] = useState(false);
  const [netLost, setNetLost] = useState(false);
  const [orphaned, setOrphaned] = useState(false);
  const assistRef = useRef(assist);
  assistRef.current = assist;

  const fmt = FORMATS[online?.start?.format || format] || FORMATS.quick;
  const botInfo = mode === 'bot' ? BOT_LEVELS.find((l) => l.id === level) : null;
  const colors = ['#10B981', botInfo?.color || '#FF7A45'];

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
    const renderer = new Renderer(canvasRef.current);
    rendererRef.current = renderer;
    renderer.setPlayers(namesRef.current, colors);
    const socket = online?.socket;
    const you = youRef.current;
    const mir = you === 0 ? 1 : -1;
    let lastServer = null;
    let finished = false;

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
            finishBot(d);
          }
          break;
        default:
          break;
      }
    };

    const onLocalHit = (h) => {
      if (!socket) return;
      socket.emit('match:hit', { ...h, x: h.x * mir, vx: h.vx * mir, seq: seqRef.current });
    };

    const engine = new Engine({ mode: mode === 'online' ? 'online' : 'local', format: online?.start?.format || format, firstServer: Math.random() < 0.5 ? 0 : 1, onEvent, onLocalHit });
    engineRef.current = engine;
    if (online?.start?.resumed) {
      const s = online.start;
      engine.score.points = [s.points[you], s.points[1 - you]];
      engine.score.games = [s.games[you], s.games[1 - you]];
      engine.phaseT = 2.5;
    }
    if (mode === 'bot') {
      const bot = new Bot(level, 1);
      bot.attach(engine);
      botRef.current = bot;
    }

    const finishBot = async (d) => {
      const st = d.stats[0];
      const won = d.winner === 0;
      const res = { won, games: d.score.history.map((g) => [...g]), stats: d.stats, longestRally: d.longestRally };
      setResult(res);
      const prev = Number(localStorage.getItem('game_bot_level') || 1);
      const newlyUnlocked = won && level >= prev && level < 4;
      if (newlyUnlocked) localStorage.setItem('game_bot_level', String(level + 1));
      if (loggedIn) {
        try {
          const r = await api.post('/game/bot-result', {
            level,
            won,
            format,
            points: d.score.history.at(-1),
            games: d.score.history,
            stats: { smashes: st.smashes, maxSmash: st.maxSmash, winners: st.winners, errors: st.errors },
            longestRally: d.longestRally,
          });
          setResult((cur) => ({ ...cur, unlocked: r.data.unlocked, saved: true }));
        } catch {
          setResult((cur) => ({ ...cur, saveFailed: true }));
        }
      } else if (newlyUnlocked) {
        setResult((cur) => ({ ...cur, unlocked: level + 1 }));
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
        engine.applyRemoteHit({ ...h, x: h.x * mir, vx: h.vx * mir }, forward);
      };
      handlers['match:point'] = (p) => {
        const pts = [p.points[you], p.points[1 - you]];
        const games = [p.games[you], p.games[1 - you]];
        engine.applyServerPoint({
          winner: L(p.winner),
          reason: p.reason,
          hitter: p.hitter == null ? null : L(p.hitter),
          landX: p.landX == null ? null : p.landX * mir,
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
      handlers['match:over'] = (r) => {
        finished = true;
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
        });
      };
      handlers['match:pos'] = (p) => engine.setRemote({ ...p, x: p.x * mir });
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
        if (!finished) setNetLost(true);
      };
      handlers.connect = () => {
        setNetLost(false);
        // A live match is re-sent as match:start (the parent remounts us). Silence means it is gone.
        if (!finished) orphanTimer = setTimeout(() => setOrphaned(true), 5000);
      };
      handlers.__cleanup = () => clearTimeout(orphanTimer);
      Object.entries(handlers).forEach(([ev, fn]) => ev !== '__cleanup' && socket.on(ev, fn));
      posTimer = setInterval(() => {
        const s = engine.snapshotForNet();
        socket.volatile.emit('match:pos', { ...s, x: s.x * mir });
      }, 50);
    }

    // ---- sizing
    const resize = () => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      renderer.resize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));
      setPortrait(r.height > r.width * 1.1);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapRef.current);

    // ---- loop
    let raf = 0;
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const eng = engineRef.current;
      if (!eng.paused) {
        const slow = mode === 'bot' && renderer.hitStop > 0 ? 0.15 : 1;
        if (botRef.current) botRef.current.update(eng, dt * slow);
        eng.update(dt * slow);
        audio.setTension(Math.min(1, eng.rallyHits / 16) * (eng.phase === 'rally' ? 1 : 0.4));
      }
      renderer.draw(eng, dt, { assist: assistRef.current });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // ---- keyboard
    const down = (e) => {
      const a = KEYMAP[e.code];
      audio.unlock();
      if (e.code === 'Escape' && mode === 'bot') {
        setPaused((p) => !p);
        return;
      }
      if (!a) return;
      e.preventDefault();
      // Space/J must not also press whichever HUD button was clicked last.
      if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur();
      const inp = engine.inputs[0];
      if (a === 'left' || a === 'right') inp[a] = true;
      else if (!e.repeat) inp[a] = true;
    };
    const up = (e) => {
      const a = KEYMAP[e.code];
      if (a === 'left' || a === 'right') engine.inputs[0][a] = false;
    };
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
      window.removeEventListener('pointerdown', unlock);
      if (posTimer) clearInterval(posTimer);
      if (socket) Object.entries(handlers).forEach(([ev, fn]) => (ev === '__cleanup' ? fn() : socket.off(ev, fn)));
      window.removeEventListener('beforeunload', warnLeave);
      document.removeEventListener('visibilitychange', onHidden);
      audio.dispose();
    };
    // The match is set up once per mount; parents remount with a new key for a new match.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (engineRef.current) engineRef.current.paused = mode === 'bot' && (paused || (showHelp && !result));
  }, [paused, showHelp, result, mode]);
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
  const release = (a) => (e) => {
    e.preventDefault();
    const inp = engineRef.current?.inputs[0];
    if (inp && (a === 'left' || a === 'right')) inp[a] = false;
  };

  const leave = () => {
    if (mode === 'online' && !result) {
      if (!window.confirm('Rời trận bây giờ sẽ bị xử thua. Bạn chắc chứ?')) return;
      online.socket.emit('match:leave');
    }
    onExit?.(result);
  };

  const togglePause = () => {
    if (mode === 'bot') setPaused((p) => !p);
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

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-black select-none touch-none" style={{ WebkitUserSelect: 'none' }}>
      <div ref={wrapRef} className="absolute inset-0">
        <canvas ref={canvasRef} className="block" />
      </div>

      {/* Scoreboard */}
      <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-10 pointer-events-none">
        <div className="rounded-xl overflow-hidden border border-white/10 shadow-2xl" style={{ background: 'rgba(6,14,11,0.88)', backdropFilter: 'blur(8px)' }}>
          <div className="px-3 py-1 text-[10px] font-bold tracking-[0.18em] text-emerald-300/80 bg-emerald-500/10 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            {mode === 'online' ? (online?.start?.ranked ? 'XẾP HẠNG' : 'GIAO HỮU') : `ĐẤU MÁY · ${botInfo?.name.toUpperCase()}`} · {fmt.label.toUpperCase()}
          </div>
          {[0, 1].map((i) => (
            <div key={i} className={`flex items-center gap-2 px-2.5 py-1.5 ${i === 0 ? 'border-b border-white/5' : ''}`}>
              <span className={`w-2 h-2 rounded-full ${score.server === i ? 'bg-yellow-300 shadow-[0_0_8px_#fde047]' : 'bg-transparent'}`} />
              <Avatar src={i === 0 ? me.avatarUrl : opponent.avatarUrl} name={names[i]} color={colors[i]} size={22} />
              <span className="text-[13px] font-semibold text-white max-w-[110px] sm:max-w-[160px] truncate">{names[i]}</span>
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
      <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-10 flex gap-1.5">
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
        {mode === 'bot' && (
          <button onClick={togglePause} className="game-btn" title="Tạm dừng (Esc)">
            ⏸
          </button>
        )}
        <button onClick={leave} className="game-btn" title="Rời trận">
          ✕
        </button>
      </div>

      {/* Emotes */}
      {mode === 'online' && !result && (
        <div className="absolute top-14 right-2 sm:right-3 z-10 flex flex-col gap-1">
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

      {/* Touch controls */}
      {isTouch && !result && (
        <>
          <div className="absolute bottom-3 left-3 z-10 flex gap-2">
            {[
              ['left', '◀'],
              ['right', '▶'],
            ].map(([a, label]) => (
              <button key={a} onPointerDown={press(a)} onPointerUp={release(a)} onPointerCancel={release(a)} onPointerLeave={release(a)} className="touch-pad w-16 h-16 text-2xl">
                {label}
              </button>
            ))}
          </div>
          <div className="absolute bottom-3 right-3 z-10 flex items-end gap-2">
            <button onPointerDown={press('jump')} className="touch-pad w-14 h-14 text-[11px] font-bold">
              NHẢY
            </button>
            <button onPointerDown={press('soft')} className="touch-pad w-16 h-16 text-[12px] font-bold" style={{ background: 'rgba(167,139,250,0.35)' }}>
              NHẸ
            </button>
            <button onPointerDown={press('power')} className="touch-pad w-20 h-20 text-[13px] font-extrabold" style={{ background: 'rgba(255,122,69,0.45)' }}>
              MẠNH
            </button>
          </div>
        </>
      )}

      {/* First-time help */}
      {showHelp && !result && (
        <div className="absolute inset-x-0 bottom-24 sm:bottom-8 z-30 flex justify-center px-3">
          <div className="max-w-xl rounded-2xl border border-white/15 bg-black/80 backdrop-blur px-4 py-3 text-[13px] text-white/90 shadow-2xl">
            <div className="font-bold text-emerald-300 mb-1">Cách chơi</div>
            {isTouch ? (
              <p>◀ ▶ di chuyển · <b>NHẢY</b> để bật đập · <b>MẠNH</b>: phông / đập · <b>NHẸ</b>: bỏ nhỏ / cầu lưới.</p>
            ) : (
              <p>
                <b>A D</b> / <b>← →</b> di chuyển · <b>W</b> / <b>↑</b> nhảy · <b>J</b> / <b>Space</b> đánh mạnh · <b>K</b> đánh nhẹ.
              </p>
            )}
            <p className="mt-1 text-white/70">
              Bấm đánh đúng lúc cầu tới vợt để ra <b className="text-yellow-200">PERFECT</b>. Giữ hướng <b>về phía lưới</b> khi đánh = tấn công (đập, tạt, chặt); giữ <b>lùi</b> = phông cao an toàn.
              Nhảy lên khi cầu cao rồi bấm mạnh = <b className="text-orange-300">bật nhảy đập</b>. Cầu sắp ra ngoài? Cứ để rơi.
            </p>
            <button onClick={dismissHelp} className="mt-2 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-black">
              Đã hiểu
            </button>
          </div>
        </div>
      )}

      {portrait && !result && (
        <div className="absolute inset-x-0 bottom-28 z-20 flex justify-center pointer-events-none">
          <div className="rounded-full bg-black/70 px-3 py-1.5 text-xs text-white/85">📱 Xoay ngang máy để chơi sướng hơn</div>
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

      {result && (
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
              {result.unlocked && (
                <div className="mt-3 rounded-xl bg-yellow-300/15 border border-yellow-300/40 px-3 py-2 text-sm font-bold text-yellow-200">
                  🔓 Đã mở khoá cấp {BOT_LEVELS[result.unlocked - 1]?.name}!{!loggedIn && ' (đăng nhập để lưu lên BXH)'}
                </div>
              )}
            </div>
            {youStats && oppStats && (
              <div className="px-6 py-4">
                <div className="grid grid-cols-[1fr_auto_1fr] gap-y-1.5 text-sm">
                  <div className="font-bold text-emerald-300 truncate">{names[0]}</div>
                  <div />
                  <div className="font-bold text-right truncate" style={{ color: colors[1] }}>{names[1]}</div>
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
                  {result.won && level < 4 && (
                    <button onClick={() => onPlayAgain?.(level + 1)} className="btn-primary w-full">
                      Đấu cấp tiếp theo: {BOT_LEVELS[level]?.name} →
                    </button>
                  )}
                  <button onClick={requestRematch} className={result.won && level < 4 ? 'w-full rounded-xl border border-white/15 py-2.5 font-semibold hover:bg-white/5' : 'btn-primary w-full'}>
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
