// A small self-contained 3D stage that shows one or two athletes wearing gear. Used by the shop
// (try on gear) and by the versus screen before a match. It owns its WebGL context and draws only
// while it is on screen.
import { Scene, PerspectiveCamera, WebGLRenderer, HemisphereLight, DirectionalLight, Group, MathUtils } from 'three';
import { Athlete, gearLook, stagePose } from './renderer3d.js';

const SKINS = [
  { skin: '#E2AE88', hair: '#18110C' },
  { skin: '#D29C74', hair: '#2B1B12', shorts: '#F2F2F2', shoe: '#1E2430' },
];
const FOV = 26;

export class PreviewStage {
  // opts: { count: 1|2, draggable }
  constructor(canvas, { count = 1, draggable = false } = {}) {
    this.canvas = canvas;
    this.count = count;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(FOV, 1, 0.1, 50);
    this.scene.add(new HemisphereLight(0xffffff, 0x445566, 1.5));
    const key = new DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 4, 2.5);
    this.scene.add(key);
    const rim = new DirectionalLight(0x9fd8ff, 1.1);
    rim.position.set(-3, 2.5, -3);
    this.scene.add(rim);
    this.slots = [];
    this.clock = 0;
    this.yaw = 0;
    this.dragYaw = 0;
    this.visible = true;
    this.raf = 0;
    this.last = 0;
    this.dead = false;

    if (draggable) {
      let x = null;
      canvas.style.touchAction = 'pan-y';
      canvas.addEventListener('pointerdown', (e) => {
        x = e.clientX;
        canvas.setPointerCapture?.(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (x == null) return;
        this.dragYaw += (e.clientX - x) * 0.012;
        x = e.clientX;
      });
      const up = () => (x = null);
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', up);
    }
    this.io = new IntersectionObserver(([e]) => (this.visible = e.isIntersecting), { threshold: 0 });
    this.io.observe(canvas);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // looks: [{ shirt, shorts, shoes, racket, racketAccent } | null], names: [string], colors: [string]
  setLooks(looks, names = [], colors = []) {
    this.slots.forEach((a) => {
      this.scene.remove(a.holder);
      a.dispose();
    });
    this.slots = [];
    for (let i = 0; i < this.count; i++) {
      const a = new Athlete({ name: names[i] || '', color: colors[i] || '#10B981', ...SKINS[i % 2], ...gearLook(looks?.[i]) });
      a.holder = new Group();
      a.holder.add(a.root);
      this.scene.add(a.holder);
      this.slots.push(a);
    }
    this.layout();
  }

  layout() {
    const gap = this.count === 2 ? 0.95 : 0;
    this.slots.forEach((a, i) => {
      // screen right is -z here, so slot 0 (you) stands on the left
      a.holder.position.set(0, 0, this.count === 2 ? (i === 0 ? gap : -gap) : 0);
      a.baseYaw = this.count === 2 ? (i === 0 ? -0.3 : 0.3) : 0;
    });
  }

  resize() {
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    const halfH = 1.28;
    const halfW = this.count === 2 ? 1.75 : 0.85;
    const t = Math.tan(MathUtils.degToRad(FOV / 2));
    const dist = Math.max(halfH / t, halfW / (t * aspect));
    this.camera.position.set(dist, 1.0, 0);
    this.camera.lookAt(0, 1.0, 0);
    this.camera.updateProjectionMatrix();
  }

  loop(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible || document.hidden) {
      this.last = now;
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    this.clock += dt;
    const sway = this.count === 1 ? Math.sin(this.clock * 0.6) * 0.35 : Math.sin(this.clock * 0.8) * 0.06;
    this.slots.forEach((a, i) => {
      a.holder.rotation.y = (a.baseYaw || 0) + sway * (i === 1 ? -1 : 1) + this.dragYaw;
      stagePose(a, this.clock + i * 0.9, dt);
    });
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.io.disconnect();
    this.ro.disconnect();
    this.slots.forEach((a) => a.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}
