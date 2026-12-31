import GameIcon from './GameIcon';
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
  ['power', 'PHÔNG', 'J', 'is-orb is-power'],
  ['smash', 'ĐẬP', 'L', 'is-orb is-smash'],
  ['soft', 'NHẸ', 'K', 'is-orb is-soft'],
  ['jump', 'NHẢY', 'SPACE', 'is-oval is-jump'],
];

const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
const JOY_R = 54;
// Drop the trailing keyboard hint, e.g. "(J)", on touch screens
const stripKeys = (text) => (isTouch ? text.replace(/ \((J|K|L|Space \+ L)\)$/, '') : text);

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
    hint: isTouch
      ? 'Gạt nhanh sang trái hoặc phải trước khi bấm NHẸ để lái cầu sang hai góc.'
      : 'Có thể gõ nhanh A hoặc D trước khi bấm K để lái cầu sang góc trái/phải.',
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
      shoesId: 'lining-yunting-2',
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
      flashBanner(toastTitle, stripKeys(toastSub), 'good', 1700);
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
              advanceStep(2, 'PHÔNG CẦU CHUẨN!', 'Tiếp theo: Đánh nhẹ / Bỏ nhỏ (K)');
            } else {
              flashBanner('THỬ LẠI VỚI PHÍM J!', isTouch ? 'Bước này hãy bấm nút PHÔNG nhé' : 'Bước này hãy bấm phím J (Phông cầu) nhé', 'info', 1500);
            }
          } else if (curId === 'soft') {
            if (lastSwingKind === 'soft') {
              advanceStep(3, 'BỎ NHỎ MƯỢT MÀ!', 'Tiếp theo: Đập cầu tấn công (L)');
            } else {
              flashBanner('THỬ LẠI VỚI PHÍM K!', isTouch ? 'Bước này hãy bấm nút NHẸ nhé' : 'Bước này hãy bấm phím K (Đánh nhẹ / Bỏ nhỏ) nhé', 'info', 1500);
            }
          } else if (curId === 'smash') {
            if (lastSwingAttack || d.shot === 'smash' || d.shot === 'jumpSmash' || d.shot === 'kill') {
              advanceStep(4, 'CÚ ĐẬP UY LỰC!', 'Tiếp theo: Nhảy đập Jump Smash (Space + L)');
            } else {
              flashBanner('HÃY BẤM ĐẬP CẦU (L)!', isTouch ? 'Bước này hãy bấm nút ĐẬP khi cầu cao nhé' : 'Bước này hãy bấm phím L để đập cầu nhé', 'info', 1500);
            }
          } else if (curId === 'jumpSmash') {
            if (airborneNow) {
              advanceStep(5, 'JUMP SMASH ĐỈNH CAO!', 'Bước cuối: Đánh thực chiến 2 quả với đối thủ');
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
            d.winner === 0 ? 'ĂN ĐIỂM! (1/2)' : 'TỐT LẮM! (1/2)',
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
            advanceStep(1, 'DI CHUYỂN LINH HOẠT!', 'Tiếp theo: Tập Phông cầu (J)');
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
      <div className="game-skin fixed inset-0 z-[85] bg-black/95 flex items-center justify-center p-6">
        <div className="glass-card max-w-sm w-full p-6 text-center space-y-4">
          <div className="text-4xl"><GameIcon name="shuttle" /></div>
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
    <div className="game-skin fixed inset-0 z-[85] bg-black select-none touch-none" style={{ WebkitUserSelect: 'none' }}>
      <div ref={wrapRef} className="absolute inset-0" />

      {/* Top-left Training Coach Mission Card */}
      <div className={`absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 z-20 max-w-[332px] sm:max-w-[404px] pointer-events-none ${isTouch ? 'hud-tutorial-touch' : ''}`}>
        <div className="hud-tutorial-card">
          <div className="hud-tutorial-top flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.14em] text-cyan-200 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse" />
              SÂN LUYỆN TẬP TÂN THỦ
            </span>
            <span className="font-mono text-xs font-black text-amber-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
              {completed ? '6/6' : `${stepIdx + 1}/${TRAINING_STEPS.length}`}
            </span>
          </div>

          {/* 6-step golden-orange arcade progress bar */}
          <div className="mt-2 grid grid-cols-6 gap-1 rounded-full bg-slate-950/60 p-0.5 border border-white/15">
            {TRAINING_STEPS.map((st, idx) => (
              <div
                key={st.id}
                className={`h-2 rounded-full transition-all ${
                  completed || idx < stepIdx
                    ? 'bg-gradient-to-r from-emerald-400 to-teal-300 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                    : idx === stepIdx
                      ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 shadow-[0_0_10px_rgba(251,191,36,0.85)]'
                      : 'bg-white/12'
                }`}
              />
            ))}
          </div>

          <div className="mt-2.5 font-display text-[15px] sm:text-[17px] font-black text-white leading-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
            {stripKeys(curStep.title)}
          </div>
          <div className="mt-1 text-xs sm:text-[13px] font-semibold text-sky-100/95 leading-snug">
            {curStep.instruction}
          </div>

          {/* Step 1: 4-direction glossy keycaps (W ▲, A ◀, S ▼, D ▶) */}
          {curStep.id === 'move' && (
            <div className="mt-2.5 flex items-center gap-2 flex-wrap">
              {[
                ['up', isTouch ? 'Lên' : 'W', '▲'],
                ['left', isTouch ? 'Trái' : 'A', '◀'],
                ['down', isTouch ? 'Xuống' : 'S', '▼'],
                ['right', isTouch ? 'Phải' : 'D', '▶'],
              ].map(([k, keyLbl, arrow]) => (
                <span
                  key={k}
                  className={`hud-tutorial-keycap ${dirsDone[k] ? 'is-done' : ''}`}
                >
                  {dirsDone[k] ? '✓' : keyLbl} <span>{arrow}</span>
                </span>
              ))}
            </div>
          )}

          {/* Step 6: 2-point sparring live progress */}
          {curStep.id === 'sparring' && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-slate-950/55 border border-amber-300/45 px-3 py-1.5">
              <span className="text-xs font-extrabold text-amber-200">
                Tiến độ thực chiến: <b className="font-mono text-sm text-white">{sparringCount}/2</b> quả
              </span>
              <span className="font-mono text-xs font-black text-emerald-300">
                {sparringScore[0]} - {sparringScore[1]}
              </span>
            </div>
          )}

          <div className="hud-tutorial-hint mt-2.5 pt-2 border-t border-sky-300/15 text-[11.5px] font-semibold text-sky-200/85 leading-snug">
            <GameIcon name="bulb" /> {curStep.hint}
          </div>
        </div>
      </div>

      {/* Top-right Controls (Audio + Glossy Skip Pill) */}
      <div className="absolute top-2.5 right-2.5 sm:top-3.5 sm:right-3.5 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="hud-audio-pill"
          title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
        >
          <GameIcon name={muted ? 'mute' : 'sound'} />
        </button>
        {!completed && (
          <button
            type="button"
            onClick={() => onSkip?.()}
            className="hud-skip-btn"
          >
            <span>Bỏ qua</span>
            <span className="text-base leading-none text-amber-300">›</span>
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
          <div className="absolute right-4 bottom-5 z-10 hud-skill-grid">
            {STROKES.map(([a, label, , variant]) => {
              const glow = highlighted.has(a);
              return (
                <button
                  key={a}
                  type="button"
                  onPointerDown={press(a)}
                  style={{ gridArea: a }}
                  className={`hud-skill-btn ${variant} ${glow ? 'is-guide' : ''}`}
                >
                  <span className="hud-skill-label">{label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* PC glossy 3D Arcade Sports pads with tutorial highlight */}
      {!isTouch && !completed && (
        <>
          <div className="absolute left-5 bottom-5 z-10 grid grid-cols-3 grid-rows-2 gap-2">
            {DPAD.map(([dir, arrow, keyHint, area]) => (
              <button
                key={dir}
                type="button"
                onPointerDown={moveStart(dir)}
                onPointerUp={moveEnd(dir)}
                onPointerLeave={moveEnd(dir)}
                onPointerCancel={moveEnd(dir)}
                style={{ gridArea: area }}
                className={`hud-dpad-btn ${held[dir] ? 'is-held' : ''} ${
                  highlighted.has(dir) && !dirsDone[dir] ? 'is-guide' : ''
                }`}
              >
                <span className="hud-dpad-arrow">{arrow}</span>
                <span className="hud-dpad-key">{keyHint}</span>
              </button>
            ))}
          </div>
          <div className="absolute right-5 bottom-5 z-10 hud-skill-grid">
            {STROKES.map(([a, label, keyHint, variant]) => {
              const glow = highlighted.has(a);
              return (
                <button
                  key={a}
                  type="button"
                  onPointerDown={pressPad(a)}
                  style={{ gridArea: a }}
                  className={`hud-skill-btn ${variant} ${held[a] ? 'is-held' : ''} ${glow ? 'is-guide' : ''}`}
                >
                  <span className="hud-skill-label">{label}</span>
                  <span className="hud-key-pill">{keyHint}</span>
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
            className="max-w-md w-full game-panel max-h-[94dvh] overflow-y-auto p-5 sm:p-6 text-center text-white"
          >
            <div className="text-5xl"><GameIcon name="trophy" /></div>
            <div className="mt-2 inline-block rounded-full bg-emerald-400/20 border border-emerald-400/40 px-3 py-0.5 text-[11px] font-extrabold tracking-[0.16em] text-emerald-300">
              TỐT NGHIỆP LUYỆN TẬP
            </div>
            <h2 className="mt-3 font-display text-2xl sm:text-3xl font-black text-white">
              Sẵn sàng ra sân!
            </h2>
            <p className="mt-2 text-sm text-sky-100 leading-relaxed">
              Bạn đã thành thạo đủ các kỹ thuật: <b>Di chuyển, Phông cầu, Bỏ nhỏ, Đập cầu, Nhảy đập</b> và hoàn thành <b>2 quả thực chiến</b> ({sparringScore[0]} - {sparringScore[1]}).
            </p>
            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => onComplete?.('play')}
                className="btn-primary flex-1 py-3 text-base font-extrabold cursor-pointer"
              >
                <GameIcon name="shuttle" /> Vào trận ngay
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
