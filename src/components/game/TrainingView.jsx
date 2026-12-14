import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Engine } from '../../game/engine';
import { Renderer3D } from '../../game/renderer3d';
import { ArenaAudio } from '../../game/audio';
import { Bot } from '../../game/ai';
import { simulateFlight } from '../../game/physics';
import { lookOf } from '../../game/gearUtil';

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
const DPAD = [
  ['up', '▲', 'W', '1 / 2'],
  ['left', '◀', 'A', '2 / 1'],
  ['down', '▼', 'S', '2 / 2'],
  ['right', '▶', 'D', '2 / 3'],
];
const STROKES = [
  ['soft', 'NHẸ', 'K', 'w-14 h-14 text-[11px] font-bold', 'rgba(167,139,250,0.42)', 'rgba(167,139,250,0.92)'],
  ['jump', 'NHẢY', 'Space', 'w-14 h-14 text-[11px] font-bold', 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.5)'],
  ['power', 'PHÔNG', 'J', 'w-[124px] h-16 text-[15px] font-extrabold justify-self-end', 'rgba(56,189,248,0.42)', 'rgba(56,189,248,0.92)'],
  ['smash', 'ĐẬP', 'L', 'w-[76px] h-16 text-[15px] font-extrabold', 'rgba(255,122,69,0.62)', 'rgba(255,122,69,0.98)'],
];
const STROKE_GRID = { gridTemplateAreas: '"soft jump" "power smash"' };

const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
const JOY_R = 54;

const TRAINING_STEPS = [
  {
    id: 'move',
    short: 'Di chuyển',
    title: 'Bước 1/6 · Di chuyển trên sân',
    instruction: isTouch
      ? 'Kéo nửa trái màn hình để chạy thử đủ 4 hướng Lên · Xuống · Trái · Phải'
      : 'Dùng phím W A S D (hoặc mũi tên) để di chuyển đủ 4 hướng trên sân',
    hint: 'Di chuyển linh hoạt giúp bạn luôn đón cầu đúng nhịp.',
    highlight: ['up', 'down', 'left', 'right'],
  },
  {
    id: 'power',
    short: 'Phông cầu',
    title: 'Bước 2/6 · Phông cầu (J)',
    instruction: isTouch
      ? 'Đứng vào vòng vàng rồi bấm nút PHÔNG khi cầu tới tầm vợt'
      : 'Chạy tới vòng vàng, chờ cầu gần tới vợt rồi bấm J (hoặc Z) để phông cầu qua lưới',
    hint: 'Phông cầu đưa cầu sâu cuối sân đối thủ để lấy lại thế cân bằng.',
    highlight: ['power'],
  },
  {
    id: 'soft',
    short: 'Bỏ nhỏ / Nhẹ',
    title: 'Bước 3/6 · Đánh nhẹ & Bỏ nhỏ (K)',
    instruction: isTouch
      ? 'Đón cầu và bấm nút NHẸ để đánh nhẹ / bỏ nhỏ sát lưới'
      : 'Chờ cầu tới tầm rồi bấm K (hoặc X) để đánh nhẹ / bỏ nhỏ qua lưới',
    hint: 'Có thể gõ nhanh A hoặc D trước khi bấm K để lái cầu sang góc trái/phải.',
    highlight: ['soft'],
  },
  {
    id: 'smash',
    short: 'Đập cầu',
    title: 'Bước 4/6 · Đập cầu tấn công (L)',
    instruction: isTouch
      ? 'HLV đang lốp cầu cao — đứng đúng vòng vàng rồi bấm nút ĐẬP!'
      : 'HLV đang lốp cầu cao — chạy vào vòng vàng rồi bấm L để đập cầu uy lực!',
    hint: 'Đập đúng điểm ngọt sẽ ra cú SMASH cực nhanh kèm hiệu ứng PERFECT.',
    highlight: ['smash'],
  },
  {
    id: 'jumpSmash',
    short: 'Nhảy đập',
    title: 'Bước 5/6 · Nhảy đập Jump Smash (Space + L)',
    instruction: isTouch
      ? 'Khi cầu cao gần rơi xuống tầm đầu, bấm NHẢY rồi bấm ĐẬP ngay trên không!'
      : 'Khi cầu cao sắp rơi tới, bấm Space để nhảy lên rồi bấm L ngay trên không!',
    hint: 'Jump Smash là chiêu mạnh nhất game, cầu cắm gắt và khó đỡ nhất.',
    highlight: ['jump', 'smash'],
  },
  {
    id: 'sparring',
    short: 'Đấu 2 quả',
    title: 'Bước 6/6 · Thực chiến 2 quả với đối thủ',
    instruction: isTouch
      ? 'Bấm PHÔNG hoặc NHẸ để giao cầu, sau đó đánh hoàn thành 2 quả với HLV!'
      : 'Bấm J hoặc K để giao cầu chéo sân và đánh hết 2 quả với đối thủ để tốt nghiệp!',
    hint: 'Cầu giao phải rơi vào ô vàng chéo sân. Đánh hết 2 quả là hoàn thành luyện tập!',
    highlight: ['power', 'soft', 'smash'],
  },
];

export default function TrainingView({ me, gear, catalog, onComplete, onSkip }) {
  const wrapRef = useRef(null);
  const engineRef = useRef(null);
  const rendererRef = useRef(null);
  const audioRef = useRef(null);
  const keysRef = useRef({ up: false, down: false, left: false, right: false });
  const joyRef = useRef({ x: 0, y: 0 });
  const joyOrigin = useRef(null);
  const [joy, setJoy] = useState(null);

  const stepRef = useRef(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [dirsDone, setDirsDone] = useState({ up: false, down: false, left: false, right: false });
  const dirsRef = useRef({ up: false, down: false, left: false, right: false });
  const [sparringScore, setSparringScore] = useState([0, 0]);
  const [sparringCount, setSparringCount] = useState(0);
  const sparringCountRef = useRef(0);
  const [completed, setCompleted] = useState(false);
  const completedRef = useRef(false);
  const [banner, setBanner] = useState(null);
  const [webglError, setWebglError] = useState(false);
  const [muted, setMuted] = useState(() => localStorage.getItem('game_muted') === '1');
  const [held, setHeld] = useState({});
  const heldRef = useRef({});
  const flashTimers = useRef({});
  const mouseDirs = useRef({});

  const markHeld = useCallback((a, v) => {
    if (!!heldRef.current[a] === v) return;
    heldRef.current = { ...heldRef.current, [a]: v };
    setHeld(heldRef.current);
  }, []);
  const clearHeld = useCallback(() => {
    heldRef.current = {};
    setHeld({});
  }, []);
  const flashPad = useCallback(
    (a) => {
      markHeld(a, true);
      clearTimeout(flashTimers.current[a]);
      flashTimers.current[a] = setTimeout(() => markHeld(a, false), 150);
    },
    [markHeld]
  );

  const flashBanner = useCallback((text, sub = '', tone = 'good', ms = 1600) => {
    const key = Math.random();
    setBanner({ text, sub, tone, key });
    setTimeout(() => setBanner((cur) => (cur && cur.key === key ? null : cur)), ms);
  }, []);

  useEffect(() => {
    const audio = new ArenaAudio();
    audio.setMuted(muted);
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

    const myLook = lookOf(gear?.ids, catalog);
    const coachLook = {
      shirtId: 'starter-shirt-navy',
      shirt: '#183C84',
      shirtAccent: '#38BDF8',
      shirtAccent2: '#FACC15',
      shirtIsStarter: false,
      shorts: '#0F172A',
      shortsIsStarter: false,
      shoes: '#38BDF8',
      shoesIsStarter: false,
      racket: '#0A3D91',
      racketAccent: '#38BDF8',
      racketBrand: 'lining',
    };
    renderer.setPlayers([me?.name || 'Bạn', 'HLV Thứ Bảy'], ['#10B981', '#38BDF8'], [myLook, coachLook]);

    const bot = new Bot(1, 1);
    let feedTimer = 0.65;
    let stepCooldown = 0;
    let lastSwingKind = null;
    let lastSwingAttack = false;
    let lastHitWasAirborne = false;
    let movedDist = 0;
    let lastP0X = -3.3;
    let lastP0Z = 0;

    const advanceStep = (nextIdx, toastTitle, toastSub) => {
      stepRef.current = nextIdx;
      setStepIdx(nextIdx);
      stepCooldown = 0.95;
      feedTimer = 1.05;
      audio.countdownBeep(true);
      flashBanner(toastTitle, toastSub, 'good', 1700);
      const eng = engineRef.current;
      if (!eng) return;

      if (nextIdx === 5) {
        // Transition seamlessly into 2-point live sparring vs Coach Bot
        eng.mode = 'local';
        eng.localSlots.add(1);
        eng.replay = null;
        eng.judgeTimer = -1;
        eng.nextTimer = -1;
        eng.score.points = [0, 0];
        eng.score.games = [0, 0];
        eng.score.history = [];
        eng.score.over = false;
        eng.score.winner = null;
        sparringCountRef.current = 0;
        setSparringCount(0);
        setSparringScore([0, 0]);
        bot.attach(eng);
        eng.players[0].energy = 100;
        eng.players[0].breath = 100;
        eng.players[1].energy = 100;
        eng.players[1].breath = 100;
        eng.startServe(0);
        flashBanner('THỰC CHIẾN 2 QUẢ!', 'Bấm J hoặc K để giao cầu chéo sân', 'hot', 2200);
      }
    };

    const solveFeed = (x0, y0, targetX, angleDeg) => {
      const ang = (angleDeg * Math.PI) / 180;
      let lo = 6;
      let hi = 50;
      for (let i = 0; i < 22; i++) {
        const mid = (lo + hi) / 2;
        const vx = -Math.cos(ang) * mid;
        const vy = Math.sin(ang) * mid;
        const f = simulateFlight(x0, y0, 0, vx, vy, 0);
        if (f.net || f.x > targetX) lo = mid;
        else hi = mid;
      }
      const speed = hi;
      return {
        vx: -Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        vz: 0,
        speed,
        perfect: false,
        shot: 'lift',
      };
    };

    const feedDrillShuttle = (eng, stepId) => {
      const coach = eng.players[1];
      coach.x = 3.2;
      coach.z = 0;
      coach.y = 0;
      coach.vx = 0;
      coach.vz = 0;
      coach.swing = { t: 0.08, kind: 'power', hit: true, style: 'under' };

      // Exact physics-solved gentle lob right into the player's comfort zone!
      let targetX = -3.3;
      let angleDeg = 40;
      if (stepId === 'soft') {
        targetX = -2.45;
        angleDeg = 36;
      } else if (stepId === 'smash') {
        targetX = -3.1;
        angleDeg = 48;
      } else if (stepId === 'jumpSmash') {
        targetX = -3.0;
        angleDeg = 52;
      }
      const plan = solveFeed(2.8, 1.35, targetX, angleDeg);
      eng.phase = 'rally';
      eng.shuttle.x = 2.8;
      eng.shuttle.y = 1.35;
      eng.shuttle.z = 0;
      eng.launch(coach, plan, false);
    };

    const onEvent = (type, d) => {
      renderer.event(type, d);
      const eng = engineRef.current;
      if (!eng) return;

      if (type === 'swing' && d.player === 0) {
        audio.swing();
        const sw = eng.players[0].swing;
        lastSwingKind = sw?.kind || null;
        lastSwingAttack = !!sw?.attack;
        lastHitWasAirborne = !eng.players[0].onGround;
      } else if (type === 'hit') {
        audio.hit(d.shot, d.perfect);
        if (d.player === 0 && stepRef.current >= 1 && stepRef.current <= 4 && stepCooldown <= 0) {
          const curId = TRAINING_STEPS[stepRef.current].id;
          const airborneNow = !eng.players[0].onGround || lastHitWasAirborne || d.shot === 'jumpSmash';
          if (curId === 'power') {
            if (lastSwingKind === 'power' && !lastSwingAttack) {
              advanceStep(2, '✅ PHÔNG CẦU CHUẨN!', 'Tiếp theo: Đánh nhẹ / Bỏ nhỏ (K)');
            } else {
              flashBanner('THỬ LẠI VỚI PHÍM J!', isTouch ? 'Bước này hãy bấm nút PHÔNG nhé' : 'Bước này hãy bấm phím J (Phông cầu) nhé', 'info', 1500);
            }
          } else if (curId === 'soft') {
            if (lastSwingKind === 'soft') {
              advanceStep(3, '✅ BỎ NHỎ MƯỢT MÀ!', 'Tiếp theo: Đập cầu tấn công (L)');
            } else {
              flashBanner('THỬ LẠI VỚI PHÍM K!', isTouch ? 'Bước này hãy bấm nút NHẸ nhé' : 'Bước này hãy bấm phím K (Đánh nhẹ / Bỏ nhỏ) nhé', 'info', 1500);
            }
          } else if (curId === 'smash') {
            if (lastSwingAttack || d.shot === 'smash' || d.shot === 'jumpSmash' || d.shot === 'kill') {
              advanceStep(4, '💥 CÚ ĐẬP UY LỰC!', 'Tiếp theo: Nhảy đập Jump Smash (Space + L)');
            } else {
              flashBanner('HÃY BẤM ĐẬP CẦU (L)!', isTouch ? 'Bước này hãy bấm nút ĐẬP khi cầu cao nhé' : 'Bước này hãy bấm phím L để đập cầu nhé', 'info', 1500);
            }
          } else if (curId === 'jumpSmash') {
            if (airborneNow) {
              advanceStep(5, '🔥 JUMP SMASH ĐỈNH CAO!', 'Bước cuối: Đánh thực chiến 2 quả với đối thủ');
            } else {
              flashBanner('HÃY NHẢY LÊN TRƯỚC!', isTouch ? 'Bấm NHẢY trước rồi bấm ĐẬP trên không' : 'Bấm Space để nhảy rồi bấm L khi đang trên không', 'info', 1600);
            }
          }
        }
      } else if (type === 'land') {
        if (d.net) audio.net();
        else audio.land();
        if (stepRef.current >= 1 && stepRef.current <= 4) {
          // Drill mode: auto-feed next shuttle smoothly
          feedTimer = 1.0;
        }
      } else if (type === 'point' && stepRef.current === 5) {
        // Keep sparring transitions crisp without slow-mo replay hijack
        eng.replay = null;
        const nextCount = sparringCountRef.current + 1;
        sparringCountRef.current = nextCount;
        setSparringCount(nextCount);
        setSparringScore([...d.points]);
        if (d.winner === 0) audio.cheer(0.7);
        else audio.groan();

        if (nextCount >= 2 && !completedRef.current) {
          completedRef.current = true;
          eng.paused = true;
          setTimeout(() => {
            eng.nextTimer = -1;
            eng.replay = null;
            renderer.event('over', { winner: 0 });
            audio.cheer(1);
            setCompleted(true);
          }, 950);
        } else {
          flashBanner(
            d.winner === 0 ? '🎯 ĂN ĐIỂM! (1/2)' : '👍 TỐT LẮM! (1/2)',
            'Còn 1 quả nữa là hoàn thành luyện tập!',
            d.winner === 0 ? 'good' : 'info',
            1600
          );
        }
      }
    };

    // Start in 'online' mode with localSlots=[0] during drills so engine doesn't score points during free drills
    const engine = new Engine({
      mode: 'online',
      matchType: 'singles',
      format: 'quick',
      firstServer: 0,
      localSlots: [0],
      onEvent,
    });
    engineRef.current = engine;
    if (gear?.stats) engine.setGear(0, gear.stats);
    // Skip 3-2-1 countdown in training so user can practice immediately!
    engine.phase = 'rally';
    engine.phaseT = 3.5;
    engine.players[0].x = -3.3;
    engine.players[0].z = 0;
    engine.players[1].x = 3.3;
    engine.players[1].z = 0;
    engine.players[1].tx = 3.3;
    engine.players[1].tz = 0;

    const resize = () => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      renderer.resize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapRef.current);

    let raf = 0;
    let last = performance.now();
    const lastMove = { mx: 0, mz: 0 };

    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const eng = engineRef.current;
      const k = keysRef.current;
      const j = joyRef.current;
      const inp0 = eng.inputs[0];
      const mx = Math.max(-1, Math.min(1, (k.up ? 1 : 0) - (k.down ? 1 : 0) + j.y));
      const mz = Math.max(-1, Math.min(1, (k.right ? 1 : 0) - (k.left ? 1 : 0) + j.x));
      if (mx !== lastMove.mx || mz !== lastMove.mz) {
        inp0.mx = lastMove.mx = mx;
        inp0.mz = lastMove.mz = mz;
      }

      if (!completedRef.current && !eng.paused) {
        if (stepCooldown > 0) stepCooldown = Math.max(0, stepCooldown - dt);

        if (stepRef.current === 0) {
          // Step 1: track all 4 movement directions + distance moved
          const d = dirsRef.current;
          let changed = false;
          if (mx > 0.35 && !d.up) { d.up = true; changed = true; }
          if (mx < -0.35 && !d.down) { d.down = true; changed = true; }
          if (mz < -0.35 && !d.left) { d.left = true; changed = true; }
          if (mz > 0.35 && !d.right) { d.right = true; changed = true; }
          if (changed) setDirsDone({ ...d });

          const p0 = eng.players[0];
          movedDist += Math.hypot(p0.x - lastP0X, p0.z - lastP0Z);
          lastP0X = p0.x;
          lastP0Z = p0.z;
          if (d.up && d.down && d.left && d.right && movedDist >= 1.4) {
            advanceStep(1, '✅ DI CHUYỂN LINH HOẠT!', 'Tiếp theo: Tập Phông cầu (J)');
          }
        } else if (stepRef.current >= 1 && stepRef.current <= 4) {
          // Keep infinite energy & breath during drills so player can practice comfortably
          eng.players[0].energy = 100;
          eng.players[0].breath = 100;
          eng.players[1].tx = 3.2;
          eng.players[1].tz = 0;

          if ((!eng.shuttle.active || eng.shuttle.landed) && stepCooldown <= 0) {
            feedTimer -= dt;
            if (feedTimer <= 0) {
              feedDrillShuttle(eng, TRAINING_STEPS[stepRef.current].id);
              feedTimer = 1.4;
            }
          }
        } else if (stepRef.current === 5) {
          // Live 2-point sparring against Coach Bot
          bot.update(eng, dt);
        }

        eng.update(dt);
      }

      renderer.draw(eng, dt, { assist: true });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    const down = (e) => {
      const a = KEYMAP[e.code];
      audio.unlock();
      if (!a || completedRef.current) return;
      e.preventDefault();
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
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blurKeys);
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    audio.unlock();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blurKeys);
      window.removeEventListener('pointerdown', unlock);
      Object.values(timers).forEach(clearTimeout);
      audio.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
    localStorage.setItem('game_muted', muted ? '1' : '0');
  }, [muted]);

  // Controls
  const press = (a) => (e) => {
    e.preventDefault();
    audioRef.current?.unlock();
    const inp = engineRef.current?.inputs[0];
    if (inp) inp[a] = true;
  };
  const pressPad = (a) => (e) => {
    press(a)(e);
    flashPad(a);
  };
  const moveStart = (dir) => (e) => {
    e.preventDefault();
    audioRef.current?.unlock();
    mouseDirs.current[dir] = true;
    keysRef.current[dir] = true;
    markHeld(dir, true);
  };
  const moveEnd = (dir) => () => {
    if (!mouseDirs.current[dir]) return;
    mouseDirs.current[dir] = false;
    keysRef.current[dir] = false;
    markHeld(dir, false);
  };
  const joyDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    audioRef.current?.unlock();
    joyOrigin.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setJoy({ ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 });
  };
  const joyMove = (e) => {
    const o = joyOrigin.current;
    if (!o || e.pointerId !== o.id) return;
    const dx = e.clientX - o.x;
    const dy = e.clientY - o.y;
    const d = Math.hypot(dx, dy);
    const c = d > JOY_R ? JOY_R / d : 1;
    joyRef.current = { x: (dx * c) / JOY_R, y: (-dy * c) / JOY_R };
    setJoy({ ox: o.x, oy: o.y, dx: dx * c, dy: dy * c });
  };
  const joyUp = (e) => {
    if (joyOrigin.current?.id !== e.pointerId) return;
    joyOrigin.current = null;
    joyRef.current = { x: 0, y: 0 };
    setJoy(null);
  };

  const curStep = TRAINING_STEPS[stepIdx] || TRAINING_STEPS[0];
  const highlighted = new Set(curStep.highlight || []);

  if (webglError) {
    return createPortal(
      <div className="fixed inset-0 z-[85] bg-black/95 flex items-center justify-center p-6">
        <div className="glass-card max-w-sm w-full p-6 text-center space-y-4">
          <div className="text-4xl">🏸</div>
          <h3 className="text-lg font-bold text-main m-0">Không khởi tạo được đồ họa 3D</h3>
          <button type="button" onClick={() => onSkip?.()} className="btn-primary w-full py-2.5 text-sm">
            Quay lại sảnh
          </button>
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[85] bg-black select-none touch-none" style={{ WebkitUserSelect: 'none' }}>
      <div ref={wrapRef} className="absolute inset-0" />

      {/* Top-left Training Coach Mission Card */}
      <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-20 max-w-[330px] sm:max-w-[400px] pointer-events-none">
        <div
          className="rounded-2xl border border-emerald-400/35 px-3.5 py-3 shadow-2xl text-white"
          style={{ background: 'rgba(5, 16, 13, 0.88)', backdropFilter: 'blur(10px)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              SÂN LUYỆN TẬP TÂN THỦ
            </span>
            <span className="font-mono text-[11px] font-extrabold text-amber-300">
              {completed ? '6/6' : `${stepIdx + 1}/${TRAINING_STEPS.length}`}
            </span>
          </div>

          {/* 6-step progress pills */}
          <div className="mt-2 grid grid-cols-6 gap-1">
            {TRAINING_STEPS.map((st, idx) => (
              <div
                key={st.id}
                className={`h-1.5 rounded-full transition-all ${
                  completed || idx < stepIdx
                    ? 'bg-emerald-400'
                    : idx === stepIdx
                      ? 'bg-amber-300 shadow-[0_0_8px_#fde047]'
                      : 'bg-white/15'
                }`}
              />
            ))}
          </div>

          <div className="mt-2.5 font-display text-sm sm:text-base font-extrabold text-white leading-tight">
            {curStep.title}
          </div>
          <div className="mt-1 text-xs sm:text-[13px] text-emerald-100/90 leading-snug">
            {curStep.instruction}
          </div>

          {/* Step 1: 4-direction live checklist */}
          {curStep.id === 'move' && (
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-bold">
              {[
                ['up', '▲ Lên (W)'],
                ['down', '▼ Xuống (S)'],
                ['left', '◀ Trái (A)'],
                ['right', '▶ Phải (D)'],
              ].map(([k, lbl]) => (
                <span
                  key={k}
                  className={`rounded-lg px-2 py-0.5 border transition-colors ${
                    dirsDone[k]
                      ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200'
                      : 'bg-white/5 border-white/15 text-white/55'
                  }`}
                >
                  {dirsDone[k] ? '✓ ' : ''}
                  {lbl.split(' ')[0]}
                </span>
              ))}
            </div>
          )}

          {/* Step 6: 2-point sparring live progress */}
          {curStep.id === 'sparring' && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-white/8 border border-amber-300/30 px-3 py-1.5">
              <span className="text-xs font-bold text-amber-200">
                Tiến độ thực chiến: <b className="font-mono text-sm text-white">{sparringCount}/2</b> quả
              </span>
              <span className="font-mono text-xs font-extrabold text-emerald-300">
                {sparringScore[0]} - {sparringScore[1]}
              </span>
            </div>
          )}

          <div className="mt-2 text-[11px] text-white/60 leading-snug">💡 {curStep.hint}</div>
        </div>
      </div>

      {/* Top-right Controls (Audio + Skip) */}
      <div className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="game-btn text-sm"
          title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
        {!completed && (
          <button
            type="button"
            onClick={() => onSkip?.()}
            className="rounded-xl px-3 h-9 text-xs font-bold text-white/80 hover:text-white bg-black/55 hover:bg-black/75 border border-white/15 backdrop-blur cursor-pointer"
          >
            Bỏ qua ›
          </button>
        )}
      </div>

      {/* Center feedback banner */}
      {banner && !completed && (
        <div key={banner.key} className="absolute inset-x-0 top-[25%] z-20 flex flex-col items-center pointer-events-none px-4 text-center">
          <div
            className="font-display font-extrabold tracking-tight animate-[popIn_0.35s_ease-out]"
            style={{
              fontSize: 'clamp(24px, 4.6vw, 46px)',
              color: banner.tone === 'hot' ? '#FDE68A' : banner.tone === 'info' ? '#7DD3FC' : '#34D399',
              textShadow: '0 4px 24px rgba(0,0,0,0.8)',
            }}
          >
            {banner.text}
          </div>
          {banner.sub && (
            <div className="mt-1 text-sm sm:text-base font-semibold text-white/90" style={{ textShadow: '0 2px 10px rgba(0,0,0,0.85)' }}>
              {banner.sub}
            </div>
          )}
        </div>
      )}

      {/* Touch controls */}
      {isTouch && !completed && (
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
                <div className="absolute rounded-full bg-white/75 shadow-lg" style={{ width: 46, height: 46, left: JOY_R - 23 + joy.dx, top: JOY_R - 23 + joy.dy }} />
              </div>
            ) : (
              <div
                className={`absolute left-6 bottom-6 pointer-events-none w-[104px] h-[104px] rounded-full border-2 border-dashed flex items-center justify-center text-[10px] font-bold ${
                  curStep.id === 'move'
                    ? 'border-amber-300 bg-amber-400/15 text-amber-200 animate-pulse'
                    : 'border-white/25 text-white/45'
                }`}
              >
                DI CHUYỂN
              </div>
            )}
          </div>
          <div className="absolute right-4 bottom-5 z-10 grid gap-2.5 items-end justify-items-end" style={STROKE_GRID}>
            {STROKES.map(([a, label, , size, bg]) => {
              const glow = highlighted.has(a);
              return (
                <button
                  key={a}
                  onPointerDown={press(a)}
                  style={{ gridArea: a, background: bg }}
                  className={`${size} rounded-full border text-white backdrop-blur active:scale-95 shadow-lg ${
                    glow ? 'border-amber-300 ring-4 ring-amber-300/60 animate-pulse' : 'border-white/20'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* PC clickable pads with glowing tutorial highlight on the target key */}
      {!isTouch && !completed && (
        <>
          <div className="absolute left-5 bottom-5 z-10 grid grid-cols-3 grid-rows-2 gap-1.5">
            {DPAD.map(([dir, arrow, keyHint, area]) => (
              <button
                key={dir}
                type="button"
                onPointerDown={moveStart(dir)}
                onPointerUp={moveEnd(dir)}
                onPointerLeave={moveEnd(dir)}
                onPointerCancel={moveEnd(dir)}
                style={{ gridArea: area }}
                className={`pc-pad w-12 h-12 rounded-xl flex flex-col items-center justify-center ${held[dir] ? 'pad-on' : ''} ${
                  highlighted.has(dir) && !dirsDone[dir] ? 'ring-2 ring-amber-300 shadow-[0_0_16px_rgba(253,224,71,0.6)]' : ''
                }`}
              >
                <span className="text-sm leading-none">{arrow}</span>
                <span className="text-[9px] font-mono opacity-65 mt-0.5">{keyHint}</span>
              </button>
            ))}
          </div>
          <div className="absolute right-5 bottom-5 z-10 grid gap-2.5 items-end justify-items-end" style={STROKE_GRID}>
            {STROKES.map(([a, label, keyHint, size, bg, lit]) => {
              const glow = highlighted.has(a);
              return (
                <button
                  key={a}
                  type="button"
                  onPointerDown={pressPad(a)}
                  style={{ gridArea: a, background: held[a] ? lit : bg }}
                  className={`pc-pad ${size} rounded-full border text-white backdrop-blur shadow-lg flex flex-col items-center justify-center leading-tight ${
                    held[a] ? 'pad-on' : ''
                  } ${glow ? 'border-amber-300 ring-4 ring-amber-300/65 shadow-[0_0_24px_rgba(253,224,71,0.55)]' : 'border-white/20'}`}
                >
                  <span>{label}</span>
                  <span className="text-[9px] font-mono opacity-75">{keyHint}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Completion Celebration Modal */}
      {completed && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/72 backdrop-blur-sm p-4">
          <div
            className="max-w-md w-full rounded-3xl border border-emerald-400/45 p-6 text-center text-white shadow-2xl"
            style={{ background: 'linear-gradient(160deg, rgba(12,33,26,0.96), rgba(6,16,12,0.96))' }}
          >
            <div className="text-5xl">🏆</div>
            <div className="mt-2 inline-block rounded-full bg-emerald-400/20 border border-emerald-400/40 px-3 py-0.5 text-[11px] font-extrabold tracking-[0.16em] text-emerald-300">
              TỐT NGHIỆP LUYỆN TẬP
            </div>
            <h2 className="mt-3 font-display text-2xl sm:text-3xl font-black text-white">
              Sẵn sàng ra sân!
            </h2>
            <p className="mt-2 text-sm text-emerald-100/80 leading-relaxed">
              Bạn đã thành thạo đủ các kỹ thuật: <b>Di chuyển, Phông cầu, Bỏ nhỏ, Đập cầu, Nhảy đập</b> và hoàn thành <b>2 quả thực chiến</b> ({sparringScore[0]} - {sparringScore[1]}).
            </p>
            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => onComplete?.('play')}
                className="btn-primary flex-1 py-3 text-base font-extrabold cursor-pointer"
              >
                🏸 Vào trận ngay
              </button>
              <button
                type="button"
                onClick={() => onComplete?.('hub')}
                className="btn-secondary px-5 py-3 text-sm font-bold cursor-pointer"
              >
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
