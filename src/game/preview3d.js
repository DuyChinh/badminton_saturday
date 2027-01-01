// A small self-contained 3D stage that shows one or two athletes wearing gear. Used by the shop
// (try on gear) and by the versus screen before a match. It owns its WebGL context and draws only
// while it is on screen.
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  PointLight,
  Group,
  MathUtils,
  CircleGeometry,
  RingGeometry,
  MeshBasicMaterial,
  Mesh,
  CanvasTexture,
  AdditiveBlending,
  DoubleSide,
  ACESFilmicToneMapping,
  SRGBColorSpace,
} from 'three';
import { PlayerRig, gearLook, kitArtReady, loadPlayerModel, stagePose, setMaxAnisotropy, buildProRacket } from './athleteRig.js';

const FOV = 26;
const ARENA_FOV = 36;

function makeContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  rad.addColorStop(0, 'rgba(2, 16, 28, 0.56)');
  rad.addColorStop(0.45, 'rgba(2, 18, 32, 0.34)');
  rad.addColorStop(0.78, 'rgba(3, 22, 36, 0.10)');
  rad.addColorStop(1, 'rgba(3, 22, 36, 0)');
  g.fillStyle = rad;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

function makeGlowDiscTexture(rgb) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(64, 64, 24, 64, 64, 62);
  rad.addColorStop(0, `rgba(${rgb}, 0.04)`);
  rad.addColorStop(0.45, `rgba(${rgb}, 0.28)`);
  rad.addColorStop(0.62, `rgba(${rgb}, 0.42)`);
  rad.addColorStop(0.78, `rgba(${rgb}, 0.14)`);
  rad.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = rad;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export class PreviewStage {
  // opts: { count: 1|2, draggable, zoomable, arena, onZoomChange }
  constructor(canvas, { count = 1, draggable = false, zoomable = false, arena = false, onZoomChange = null } = {}) {
    this.canvas = canvas;
    this.count = count;
    this.arena = arena;
    this.zoomable = zoomable && !arena;
    this.onZoomChange = onZoomChange;
    this.arenaDisposables = [];
    // Always transparent WebGL canvas so the full-screen /images/lobby_arena_bg.jpg backdrop renders seamlessly behind the 3D athletes
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = arena ? 1.22 : 1.12;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    setMaxAnisotropy(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(arena ? ARENA_FOV : FOV, 1, 0.1, 90);

    // Bright Arcade Sports Studio Lighting Rig matched to the royal-blue stadium floodlights & emerald court bounce:
    //   1) HemisphereLight (bright sky-blue overhead + turquoise court bounce below)
    //   2) Strong Key Light (clean studio white from front-top)
    //   3) Eye-Level Face Fill Light + warm front PointLight (fresh, crisp face & jersey)
    //   4) Dual Light-Blue Rim Lights (left & right back-overhead floodlight highlights)
    //   5) Back Studio Fill (keeps 360° back view jersey + name/number vivid)
    if (arena) {
      const isVs = count === 2;
      this.scene.add(new HemisphereLight(0xf0f9ff, 0x2dd4bf, isVs ? 1.4 : 1.62));
      const key = new DirectionalLight(0xffffff, 2.55);
      key.position.set(4.4, 4.7, 2.1);
      key.target.position.set(0, 1.05, 0);
      this.scene.add(key, key.target);
      // Soft front-angled eye-level fill light for fresh skin tones and vivid jersey front
      const faceFill = new DirectionalLight(0xfff9f0, 1.12);
      faceFill.position.set(3.6, 1.64, -1.2);
      faceFill.target.position.set(0, 1.5, 0);
      this.scene.add(faceFill, faceFill.target);
      const faceGlow = new PointLight(0xfffaf2, 0.95, 6.8, 1.5);
      faceGlow.position.set(1.9, 1.58, 0.55);
      this.scene.add(faceGlow);
      // Light sky-blue arena floodlight rim lights (left + right overhead) for natural stadium integration
      const rimLeft = new DirectionalLight(0x7dd3fc, 2.65);
      rimLeft.position.set(-4.0, 4.2, 2.4);
      rimLeft.target.position.set(0, 1.1, 0);
      this.scene.add(rimLeft, rimLeft.target);
      const rimRight = new DirectionalLight(0x93c5fd, 2.05);
      rimRight.position.set(-4.2, 4.0, -2.2);
      rimRight.target.position.set(0, 1.1, 0);
      this.scene.add(rimRight, rimRight.target);
      const backStudio = new DirectionalLight(0xffffff, 1.42);
      backStudio.position.set(-4.0, 2.3, 1.8);
      backStudio.target.position.set(0, 1.0, 0);
      this.scene.add(backStudio, backStudio.target);
      this.buildArenaPedestal();
    } else {
      this.scene.add(new HemisphereLight(0xf0f9ff, 0x3b4d5e, 1.25));
      const key = new DirectionalLight(0xffffff, 2.15);
      key.position.set(4.0, 4.2, 2.0);
      key.target.position.set(0, 1.05, 0);
      this.scene.add(key, key.target);
      // Dedicated eye-level face fill light in Shop 360° Try-On & Versus
      const faceFill = new DirectionalLight(0xfff7ed, 0.95);
      faceFill.position.set(3.4, 1.6, -1.15);
      faceFill.target.position.set(0, 1.5, 0);
      this.scene.add(faceFill, faceFill.target);
      const faceGlow = new PointLight(0xfff8f0, 0.8, 6.0, 1.5);
      faceGlow.position.set(1.8, 1.55, 0.5);
      this.scene.add(faceGlow);
      const rim = new DirectionalLight(0xe0f2fe, 1.85);
      rim.position.set(-3.8, 3.4, -2.0);
      rim.target.position.set(0, 1.0, 0);
      this.scene.add(rim, rim.target);
      const backStudio = new DirectionalLight(0xffffff, 1.25);
      backStudio.position.set(-3.6, 2.3, 2.0);
      backStudio.target.position.set(0, 1.0, 0);
      this.scene.add(backStudio, backStudio.target);
    }

    this.slots = [];
    this.retired = [];
    this.pose = 'ready';
    this.clock = 0;
    this.yaw = 0;
    this.dragYaw = 0;
    this.targetDragYaw = 0;
    this.baseDist = 5.5;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.focusY = 1.0;
    this.targetFocusY = 1.0;
    this.focusZ = 0.0;
    this.targetFocusZ = 0.0;
    this.visible = true;
    this.raf = 0;
    this.last = 0;
    this.dead = false;

    if (draggable) {
      let lx = null;
      let ly = null;
      canvas.style.touchAction = arena || this.zoomable ? 'none' : 'pan-y';
      canvas.style.cursor = 'grab';
      canvas.addEventListener('pointerdown', (e) => {
        lx = e.clientX;
        ly = e.clientY;
        canvas.style.cursor = 'grabbing';
        canvas.setPointerCapture?.(e.pointerId);
      });
      canvas.addEventListener('pointermove', (e) => {
        if (lx == null) return;
        this.targetDragYaw += (e.clientX - lx) * 0.012;
        if (this.zoomable && this.targetZoom > 1.04 && ly != null) {
          this.targetFocusY = MathUtils.clamp(this.targetFocusY + (e.clientY - ly) * (0.0032 / this.targetZoom), 0.18, 1.56);
        }
        lx = e.clientX;
        ly = e.clientY;
      });
      const up = () => {
        lx = null;
        ly = null;
        canvas.style.cursor = 'grab';
      };
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', up);
    }

    if (this.zoomable) {
      this._onWheel = (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.22 : -0.22;
        this.stepZoom(delta);
      };
      canvas.addEventListener('wheel', this._onWheel, { passive: false });
    }
    this.io = new IntersectionObserver(([e]) => (this.visible = e.isIntersecting), { threshold: 0 });
    this.io.observe(canvas);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // Grounded feathered contact shadow + glowing arcade pedestal ring so the 3D athlete sits
  // naturally on the foreground green badminton court of the photorealistic stadium background.
  buildArenaPedestal() {
    const track = (geo, mat, tex) => {
      if (geo) this.arenaDisposables.push(geo);
      if (mat) this.arenaDisposables.push(mat);
      if (tex) this.arenaDisposables.push(tex);
    };

    const isVs = this.count === 2;
    const g = new Group();
    const shadowTex = makeContactShadowTexture();
    track(null, null, shadowTex);

    if (isVs) {
      const ringGeo = new RingGeometry(0.47, 0.505, 64);
      const haloGeo = new CircleGeometry(0.86, 48);
      const shGeo = new CircleGeometry(0.62, 36);
      const shMat = new MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.85, depthWrite: false });
      track(ringGeo, null);
      track(haloGeo, null);
      track(shGeo, shMat);

      const spots = [
        { z: 0.86, hex: '#38BDF8', rgb: '56, 189, 248' },
        { z: -0.86, hex: '#FB7185', rgb: '251, 113, 133' },
      ];
      for (const sp of spots) {
        const sh = new Mesh(shGeo, shMat);
        sh.rotation.x = -Math.PI / 2;
        sh.position.set(0, 0.004, sp.z);
        g.add(sh);

        const haloTex = makeGlowDiscTexture(sp.rgb);
        const haloMat = new MeshBasicMaterial({
          map: haloTex,
          transparent: true,
          opacity: 0.78,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        const halo = new Mesh(haloGeo, haloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.position.set(0, 0.008, sp.z);
        g.add(halo);
        track(null, haloMat, haloTex);

        const ringMat = new MeshBasicMaterial({
          color: sp.hex,
          transparent: true,
          opacity: 0.96,
          toneMapped: false,
          side: DoubleSide,
        });
        const ring = new Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(0, 0.011, sp.z);
        g.add(ring);
        track(null, ringMat);
      }
    } else {
      // Soft feathered contact shadow directly under shoes + glowing cyan arcade pedestal halo
      const shadowGeo = new CircleGeometry(0.68, 40);
      const shadowMat = new MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.88, depthWrite: false });
      const shadow = new Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0, 0.004, 0);
      g.add(shadow);
      track(shadowGeo, shadowMat);

      const haloTex = makeGlowDiscTexture('34, 211, 238');
      const haloGeo = new CircleGeometry(1.06, 56);
      const haloMat = new MeshBasicMaterial({
        map: haloTex,
        transparent: true,
        opacity: 0.88,
        blending: AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const halo = new Mesh(haloGeo, haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(0, 0.008, 0);
      g.add(halo);
      track(haloGeo, haloMat, haloTex);

      const ringOuterGeo = new RingGeometry(0.58, 0.625, 64);
      const ringOuterMat = new MeshBasicMaterial({
        color: '#67E8F9',
        transparent: true,
        opacity: 0.95,
        toneMapped: false,
        side: DoubleSide,
      });
      const ringOuter = new Mesh(ringOuterGeo, ringOuterMat);
      ringOuter.rotation.x = -Math.PI / 2;
      ringOuter.position.set(0, 0.011, 0);
      g.add(ringOuter);
      track(ringOuterGeo, ringOuterMat);

      const ringInnerGeo = new RingGeometry(0.45, 0.472, 64);
      const ringInnerMat = new MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.62,
        toneMapped: false,
        side: DoubleSide,
      });
      const ringInner = new Mesh(ringInnerGeo, ringInnerMat);
      ringInner.rotation.x = -Math.PI / 2;
      ringInner.position.set(0, 0.010, 0);
      g.add(ringInner);
      track(ringInnerGeo, ringInnerMat);
    }

    this.scene.add(g);
  }

  // looks: [{ shirt, shorts, shoes, racket, racketAccent } | null], names: [string], colors: [string]
  // The current figures stay until the new artwork is loaded; swapping earlier would flash the
  // plain stand-in shirt first. looks = null: not known yet, so nothing changes.
  setLooks(looks, names = [], colors = []) {
    if (!looks) return;
    const token = (this.looksToken = (this.looksToken || 0) + 1);
    const kits = Array.from({ length: this.count }, (_, i) => gearLook(looks?.[i]));
    const show = () => {
      if (!this.dead && token === this.looksToken) this.buildFigures(kits, names, colors);
    };
    const wait = kitArtReady(kits);
    if (!wait) {
      show();
      return;
    }
    loadPlayerModel()?.catch?.(() => {}); // fetch the body meanwhile
    let timer = null;
    const slow = new Promise((done) => {
      timer = setTimeout(done, 15000);
    });
    Promise.race([wait, slow]).then(() => {
      clearTimeout(timer);
      show();
    });
  }

  buildFigures(kits, names, colors) {
    // Freed after the next render, so the new figure can reuse the compiled shaders
    this.slots.forEach((a) => {
      this.scene.remove(a.holder);
      this.retired.push(a);
    });
    this.slots = [];
    for (let i = 0; i < this.count; i++) {
      const a = new PlayerRig({ name: names[i] || '', color: colors[i] || '#10B981', isBot: i === 1, ...kits[i] });
      a.holder = new Group();
      a.holder.add(a.root);
      this.scene.add(a.holder);
      this.slots.push(a);
    }
    this.layout();
  }

  layout() {
    const gap = this.count === 2 ? (this.arena ? 0.86 : 0.95) : 0;
    this.slots.forEach((a, i) => {
      // screen right is -z here, so slot 0 (you) stands on the left
      a.holder.position.set(0, 0, this.count === 2 ? (i === 0 ? gap : -gap) : 0);
      a.baseYaw = this.count === 2 ? (i === 0 ? -0.24 : 0.24) : 0;
    });
  }

  resize() {
    const w = this.canvas.clientWidth || 300;
    const h = this.canvas.clientHeight || 300;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    if (this.arena && this.count === 2) {
      const portrait = aspect < 0.85;
      const t = Math.tan(MathUtils.degToRad(ARENA_FOV / 2));
      const halfH = portrait ? 2.15 : 1.72;
      const halfW = portrait ? 1.48 : 2.52;
      const dist = Math.max(halfH / t, halfW / (t * aspect));
      this.camera.position.set(dist, portrait ? 1.92 : 1.82, 0);
      this.camera.lookAt(-0.4, portrait ? 0.68 : 0.74, 0);
    } else if (this.arena) {
      const portrait = aspect < 0.85;
      const t = Math.tan(MathUtils.degToRad(ARENA_FOV / 2));
      const halfH = portrait ? 1.8 : 1.56;
      const halfW = portrait ? 1.08 : 1.15;
      const dist = Math.max(halfH / t, halfW / (t * aspect));
      // Eye-level baseline framing aligned with /images/lobby_arena_bg.jpg so feet & cyan halo sit squarely on the emerald foreground court
      this.camera.position.set(dist, portrait ? 1.62 : 1.54, 0);
      this.camera.lookAt(-0.6, portrait ? 0.78 : 0.8, 0);
    } else {
      const halfH = 1.28;
      const halfW = this.count === 2 ? 1.75 : 0.85;
      const t = Math.tan(MathUtils.degToRad(FOV / 2));
      this.baseDist = Math.max(halfH / t, halfW / (t * aspect));
      const dist = this.baseDist / this.zoom;
      this.camera.position.set(dist, this.focusY, this.focusZ);
      this.camera.lookAt(0, this.focusY, this.focusZ);
    }
    this.camera.updateProjectionMatrix();
  }

  setView(zoom, focusY, focusZ, resetYaw = false) {
    const nextZ = MathUtils.clamp(Number(zoom) || 1, 1.0, 2.8);
    this.targetZoom = nextZ;
    if (focusY != null && Number.isFinite(focusY)) {
      this.targetFocusY = MathUtils.clamp(focusY, 0.18, 1.62);
    } else if (nextZ <= 1.02) {
      this.targetFocusY = 1.0;
    }
    if (focusZ != null && Number.isFinite(focusZ)) {
      this.targetFocusZ = MathUtils.clamp(focusZ, -0.55, 0.55);
    } else if (nextZ <= 1.02) {
      this.targetFocusZ = 0.0;
    }
    if (resetYaw) {
      this.targetDragYaw = 0;
    }
    this.onZoomChange?.(Number(this.targetZoom.toFixed(2)));
  }

  stepZoom(delta) {
    const next = MathUtils.clamp(this.targetZoom + delta, 1.0, 2.8);
    this.setView(next, next <= 1.02 ? 1.0 : this.targetFocusY, next <= 1.02 ? 0.0 : this.targetFocusZ);
  }

  setPose(pose) {
    this.pose = pose || 'ready';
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

    const k = 1 - Math.exp(-dt * 10);
    this.dragYaw = MathUtils.lerp(this.dragYaw, this.targetDragYaw, 1 - Math.exp(-dt * 14));
    if (this.zoomable) {
      this.zoom = MathUtils.lerp(this.zoom, this.targetZoom, k);
      this.focusY = MathUtils.lerp(this.focusY, this.targetFocusY, k);
      this.focusZ = MathUtils.lerp(this.focusZ, this.targetFocusZ, k);
      const dist = this.baseDist / Math.max(1, this.zoom);
      this.camera.position.set(dist, this.focusY, this.focusZ);
      this.camera.lookAt(0, this.focusY, this.focusZ);
    }

    const sway = this.count === 1 ? Math.sin(this.clock * 0.6) * (this.arena ? 0.2 : this.zoom > 1.25 ? 0.06 : 0.35) : Math.sin(this.clock * 0.8) * 0.06;
    this.slots.forEach((a, i) => {
      a.holder.rotation.y = (a.baseYaw || 0) + sway * (i === 1 ? -1 : 1) + this.dragYaw;
      // A new figure starts in the pose itself instead of swinging into it from the rest pose
      const posed = a.posed;
      a.posed = Boolean(a.model);
      stagePose(a, this.clock + i * 0.9, posed ? dt : 1, this.pose);
    });
    this.renderer.render(this.scene, this.camera);
    if (this.retired.length && this.slots.every((a) => a.model)) {
      this.retired.forEach((a) => a.dispose());
      this.retired = [];
    }
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this._onWheel) this.canvas.removeEventListener('wheel', this._onWheel);
    this.io.disconnect();
    this.ro.disconnect();
    [...this.slots, ...this.retired].forEach((a) => a.dispose());
    this.arenaDisposables.forEach((d) => d.dispose?.());
    this.arenaDisposables = [];
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}

// Standalone 360° 3D Racket Studio Showcase (used inside the Shop Item Inspector modal)
export class RacketShowcaseStage {
  constructor(canvas, { racketId, color, accent, brand, onZoomChange = null } = {}) {
    this.canvas = canvas;
    this.onZoomChange = onZoomChange;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    setMaxAnisotropy(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(30, 1, 0.05, 30);

    // Balanced 4-point studio lighting so both front & back of the carbon frame & decals pop sharply
    this.scene.add(new HemisphereLight(0xffffff, 0x334155, 1.8));
    const key = new DirectionalLight(0xffffff, 2.5);
    key.position.set(2.0, 2.4, 2.8);
    this.scene.add(key);
    const backKey = new DirectionalLight(0xffffff, 2.2);
    backKey.position.set(-2.0, 2.0, -2.6);
    this.scene.add(backKey);
    const rim = new DirectionalLight(0xe0f2fe, 1.4);
    rim.position.set(-2.4, 1.2, 1.8);
    this.scene.add(rim);

    this.pivot = new Group();
    this.racket = buildProRacket(color, accent, brand, racketId);
    // Center the full 71.5cm racket vertically (butt -0.105 to tip +0.610 -> mid = +0.2525)
    this.racket.group.position.set(0, -0.2525, 0);
    this.racket.group.rotation.z = -0.34;
    this.pivot.add(this.racket.group);
    this.scene.add(this.pivot);

    this.baseDist = 1.55;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.rotY = 0.35;
    this.rotX = 0.08;
    this.targetRotY = 0.35;
    this.targetRotX = 0.08;
    this.autoSpin = true;
    this.dragging = false;
    this.dead = false;
    this.last = 0;

    let lx = null;
    let ly = null;
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', (e) => {
      lx = e.clientX;
      ly = e.clientY;
      this.dragging = true;
      canvas.style.cursor = 'grabbing';
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (lx == null) return;
      this.targetRotY += (e.clientX - lx) * 0.014;
      this.targetRotX = MathUtils.clamp(this.targetRotX + (e.clientY - ly) * 0.011, -1.25, 1.25);
      lx = e.clientX;
      ly = e.clientY;
    });
    const up = () => {
      lx = null;
      ly = null;
      this.dragging = false;
      canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    this._onWheel = (e) => {
      e.preventDefault();
      this.stepZoom(e.deltaY < 0 ? 0.22 : -0.22);
    };
    canvas.addEventListener('wheel', this._onWheel, { passive: false });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  setAutoSpin(on) {
    this.autoSpin = !!on;
  }

  setZoom(z) {
    this.targetZoom = MathUtils.clamp(Number(z) || 1, 0.85, 2.8);
    this.onZoomChange?.(Number(this.targetZoom.toFixed(2)));
  }

  stepZoom(delta) {
    this.setZoom(this.targetZoom + delta);
  }

  reset() {
    this.targetRotY = 0.35;
    this.targetRotX = 0.08;
    this.setZoom(1.0);
  }

  resize() {
    const w = this.canvas.clientWidth || 320;
    const h = this.canvas.clientHeight || 320;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    const t = Math.tan(MathUtils.degToRad(30 / 2));
    this.baseDist = Math.max(0.46 / t, 0.36 / (t * aspect));
    this.camera.position.set(0, 0, this.baseDist / this.zoom);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  loop(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    if (this.autoSpin && !this.dragging) {
      this.targetRotY += dt * 0.65;
    }
    const k = 1 - Math.exp(-dt * 12);
    this.zoom = MathUtils.lerp(this.zoom, this.targetZoom, k);
    this.rotY = MathUtils.lerp(this.rotY, this.targetRotY, k);
    this.rotX = MathUtils.lerp(this.rotX, this.targetRotX, k);
    this.pivot.rotation.set(this.rotX, this.rotY, 0);
    this.camera.position.set(0, 0, this.baseDist / Math.max(0.5, this.zoom));
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this._onWheel) this.canvas.removeEventListener('wheel', this._onWheel);
    this.ro.disconnect();
    this.racket?.cancel?.();
    this.racket?.group?.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m?.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}
