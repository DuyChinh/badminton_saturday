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
  Color,
  Fog,
  PlaneGeometry,
  BoxGeometry,
  CylinderGeometry,
  CircleGeometry,
  RingGeometry,
  MeshStandardMaterial,
  MeshBasicMaterial,
  Mesh,
  CanvasTexture,
  RepeatWrapping,
  AdditiveBlending,
  DoubleSide,
  ACESFilmicToneMapping,
  SRGBColorSpace,
} from 'three';
import { PlayerRig, gearLook, stagePose, setMaxAnisotropy, buildProRacket } from './athleteRig.js';

const FOV = 26;
const ARENA_FOV = 36;

function makeNetTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(241, 245, 249, 0.56)';
  g.lineWidth = 2.2;
  for (let i = 0; i <= 64; i += 16) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 64);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(64, i);
    g.stroke();
  }
  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(26, 4);
  return tex;
}

function makeBeamTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(219, 238, 255, 0.42)');
  grad.addColorStop(0.35, 'rgba(186, 226, 255, 0.16)');
  grad.addColorStop(1, 'rgba(186, 226, 255, 0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(38, 0);
  g.lineTo(90, 0);
  g.lineTo(128, 256);
  g.lineTo(0, 256);
  g.closePath();
  g.fill();
  return new CanvasTexture(c);
}

function makeFloodlightTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0F1D35';
  g.fillRect(0, 0, 256, 128);
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 6; col++) {
      const cx = 24 + col * 41;
      const cy = 26 + r * 38;
      const rad = g.createRadialGradient(cx, cy, 2, cx, cy, 17);
      rad.addColorStop(0, '#FFFFFF');
      rad.addColorStop(0.45, '#E0F2FE');
      rad.addColorStop(1, 'rgba(147, 197, 253, 0)');
      g.fillStyle = rad;
      g.beginPath();
      g.arc(cx, cy, 17, 0, Math.PI * 2);
      g.fill();
    }
  }
  return new CanvasTexture(c);
}

function makeBleacherTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0B1A33';
  g.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 6; row++) {
    const y = row * 21;
    g.fillStyle = row % 2 === 0 ? '#112648' : '#0E203E';
    g.fillRect(0, y, 256, 17);
    g.fillStyle = '#1C3B6B';
    for (let col = 0; col < 16; col++) {
      g.fillRect(col * 16 + 2, y + 3, 12, 10);
    }
  }
  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(8, 2);
  return tex;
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
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: !arena, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    if (arena) {
      this.renderer.setClearColor(0x0a1b34, 1);
    } else {
      this.renderer.setClearColor(0x000000, 0);
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    setMaxAnisotropy(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(arena ? ARENA_FOV : FOV, 1, 0.1, 90);

    // Balanced 4-Point Studio Lighting Rig dedicated to the athlete standing at (0, 1.0, 0):
    //   1) Key Light (clean studio white DirectionalLight, front-top)
    //   2) Face Fill Light (soft eye-level DirectionalLight + warm front PointLight eliminating dark eye-socket shadows)
    //   3) Rim Light (DirectionalLight from behind-above carving a crisp silhouette)
    //   4) Back Studio Fill (keeps 360° back view jersey + name/number vivid)
    if (arena) {
      const isVs = count === 2;
      this.scene.background = new Color(isVs ? '#071324' : '#0A1B34');
      this.scene.fog = new Fog(isVs ? '#071425' : '#0B1D38', isVs ? 10 : 11, isVs ? 28 : 32);
      this.scene.add(new HemisphereLight(0xf0f9ff, isVs ? 0x2a5649 : 0x356150, 1.25));
      const key = new DirectionalLight(0xffffff, 2.2);
      key.position.set(4.4, 4.4, 2.2);
      key.target.position.set(0, 1.05, 0);
      this.scene.add(key, key.target);
      // Soft front-angled eye-level fill light to lift shadows under brow & eye sockets
      const faceFill = new DirectionalLight(0xfff7ed, 0.95);
      faceFill.position.set(3.6, 1.62, -1.25);
      faceFill.target.position.set(0, 1.5, 0);
      this.scene.add(faceFill, faceFill.target);
      const faceGlow = new PointLight(0xfff8f0, 0.85, 6.5, 1.5);
      faceGlow.position.set(1.9, 1.56, 0.55);
      this.scene.add(faceGlow);
      const rim = new DirectionalLight(0xe0f2fe, 1.9);
      rim.position.set(-4.2, 3.8, -1.8);
      rim.target.position.set(0, 1.1, 0);
      this.scene.add(rim, rim.target);
      const backStudio = new DirectionalLight(0xffffff, 1.3);
      backStudio.position.set(-4.0, 2.4, 2.2);
      backStudio.target.position.set(0, 1.0, 0);
      this.scene.add(backStudio, backStudio.target);
      this.buildArenaBackdrop();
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

  buildArenaBackdrop() {
    const track = (geo, mat, tex) => {
      if (geo) this.arenaDisposables.push(geo);
      if (mat) this.arenaDisposables.push(mat);
      if (tex) this.arenaDisposables.push(tex);
    };

    const isVs = this.count === 2;
    const g = new Group();
    // Outer deep slate-teal stadium apron
    const outerGeo = new PlaneGeometry(54, 42);
    const outerMat = new MeshStandardMaterial({ color: isVs ? '#0C1E31' : '#173E59', roughness: 0.68, metalness: 0.08 });
    const outer = new Mesh(outerGeo, outerMat);
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(-2.2, -0.02, 0);
    g.add(outer);
    track(outerGeo, outerMat);

    // Classic BWF tournament emerald-green badminton court centered symmetrically along z = 0
    const cx = isVs ? -1.4 : -2.2;
    const courtGeo = new PlaneGeometry(13.4, 6.1);
    const courtMat = new MeshStandardMaterial({ color: isVs ? '#1E7360' : '#21876A', roughness: 0.56, metalness: 0.04 });
    const court = new Mesh(courtGeo, courtMat);
    court.rotation.x = -Math.PI / 2;
    court.position.set(cx, -0.004, 0);
    g.add(court);
    track(courtGeo, courtMat);

    // Crisp white court lines
    const lineMat = new MeshBasicMaterial({ color: '#F8FAFC', transparent: isVs, opacity: isVs ? 0.88 : 1 });
    track(null, lineMat);
    const addLine = (w, d, x, z) => {
      const geo = new PlaneGeometry(w, d);
      const m = new Mesh(geo, lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.002, z);
      g.add(m);
      track(geo);
    };
    // Doubles & singles sidelines
    addLine(13.4, 0.055, cx, 3.05);
    addLine(13.4, 0.055, cx, -3.05);
    addLine(13.4, 0.045, cx, 2.59);
    addLine(13.4, 0.045, cx, -2.59);
    // Baselines & doubles long service
    addLine(0.055, 6.1, cx - 6.7, 0);
    addLine(0.055, 6.1, cx + 6.7, 0);
    addLine(0.045, 6.1, cx - 5.94, 0);
    addLine(0.045, 6.1, cx + 5.94, 0);
    // Short service & centre lines
    addLine(0.05, 6.1, cx - 1.98, 0);
    addLine(0.05, 6.1, cx + 1.98, 0);
    addLine(4.72, 0.045, cx - 4.34, 0);
    addLine(4.72, 0.045, cx + 4.34, 0);

    // Full-width tournament net behind the athletes
    const netX = isVs ? -3.35 : -1.55;
    const postGeo = new CylinderGeometry(0.036, 0.042, 1.56, 14);
    const postMat = new MeshStandardMaterial({ color: '#4F77B4', metalness: 0.45, roughness: 0.35 });
    const baseGeo = new BoxGeometry(0.28, 0.14, 0.36);
    const baseMat = new MeshStandardMaterial({ color: '#1E3A5F', roughness: 0.55 });
    track(postGeo, postMat);
    track(baseGeo, baseMat);
    for (const pz of [-3.18, 3.18]) {
      const post = new Mesh(postGeo, postMat);
      post.position.set(netX, 0.78, pz);
      g.add(post);
      const base = new Mesh(baseGeo, baseMat);
      base.position.set(netX - 0.08, 0.07, pz);
      g.add(base);
    }

    const netTex = makeNetTexture();
    const netGeo = new PlaneGeometry(6.36, 0.78);
    const netMat = new MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.84, side: DoubleSide });
    const net = new Mesh(netGeo, netMat);
    net.rotation.y = Math.PI / 2;
    net.position.set(netX, 1.15, 0);
    g.add(net);
    track(netGeo, netMat, netTex);

    const tapeGeo = new BoxGeometry(0.036, 0.065, 6.4);
    const tapeMat = new MeshBasicMaterial({ color: '#FFFFFF' });
    const tape = new Mesh(tapeGeo, tapeMat);
    tape.position.set(netX, 1.55, 0);
    g.add(tape);
    track(tapeGeo, tapeMat);

    // Side court A-frame sponsor boards
    const boardGeo = new BoxGeometry(4.6, 0.56, 0.18);
    const boardMat = new MeshStandardMaterial({ color: isVs ? '#162638' : '#1E7A65', roughness: 0.55 });
    track(boardGeo, boardMat);
    for (const bz of [-4.15, 4.15]) {
      const board = new Mesh(boardGeo, boardMat);
      board.position.set(-4.2, 0.28, bz);
      board.rotation.x = bz < 0 ? 0.22 : -0.22;
      g.add(board);
    }

    // Tiered stadium bleachers wrapping behind the court
    const bleacherTex = makeBleacherTexture();
    const bleacherMat = new MeshStandardMaterial({
      map: bleacherTex,
      color: isVs ? '#526b8c' : '#ffffff',
      roughness: 0.85,
    });
    const backStandGeo = new PlaneGeometry(34, 6.2);
    const backStand = new Mesh(backStandGeo, bleacherMat);
    backStand.position.set(-12.5, 3.0, 0);
    backStand.rotation.y = Math.PI / 2;
    backStand.rotation.z = 0;
    g.add(backStand);
    track(backStandGeo, bleacherMat, bleacherTex);

    // Angled left/right wing bleachers for wrap-around stadium depth
    const wingGeo = new PlaneGeometry(16, 6.2);
    track(wingGeo);
    for (const side of [-1, 1]) {
      const wing = new Mesh(wingGeo, bleacherMat);
      wing.position.set(-7.2, 3.0, side * 12.2);
      wing.rotation.y = side * (Math.PI / 2 - 1.12);
      g.add(wing);
    }

    // Upper stadium dark truss band
    const roofGeo = new PlaneGeometry(40, 4);
    const roofMat = new MeshBasicMaterial({ color: '#071326' });
    const roof = new Mesh(roofGeo, roofMat);
    roof.position.set(-12.2, 7.6, 0);
    roof.rotation.y = Math.PI / 2;
    g.add(roof);
    track(roofGeo, roofMat);

    // Two dramatic stadium floodlight banks + volumetric light beams
    const floodTex = makeFloodlightTexture();
    const floodMat = new MeshBasicMaterial({ map: floodTex, toneMapped: false });
    const floodGeo = new PlaneGeometry(2.6, 1.25);
    const beamTex = makeBeamTexture();
    const beamMat = new MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.52,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const beamGeo = new PlaneGeometry(4.8, 8.8);
    track(floodGeo, floodMat, floodTex);
    track(beamGeo, beamMat, beamTex);

    for (const side of [-1, 1]) {
      const bank = new Mesh(floodGeo, floodMat);
      bank.position.set(isVs ? -9.5 : -10.5, isVs ? 4.45 : 5.45, side * (isVs ? 3.9 : 4.9));
      bank.rotation.y = Math.PI / 2 - side * 0.25;
      bank.rotation.x = 0.22;
      g.add(bank);

      const beam = new Mesh(beamGeo, beamMat);
      beam.position.set(isVs ? -7.6 : -8.2, isVs ? 2.45 : 2.75, side * (isVs ? 2.55 : 3.15));
      beam.rotation.y = Math.PI / 2 - side * 0.16;
      beam.rotation.z = side * 0.36;
      g.add(beam);
    }

    // Soft concentric ground shadow (+ crisp neon Cyan / Coral rings for Versus showcase)
    if (isVs) {
      const ringGeo = new RingGeometry(0.47, 0.505, 64);
      const haloGeo = new CircleGeometry(0.84, 48);
      const shGeo = new CircleGeometry(0.42, 36);
      const shMat = new MeshBasicMaterial({ color: '#03111E', transparent: true, opacity: 0.26 });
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
        sh.position.set(0, 0.005, sp.z);
        g.add(sh);

        const haloTex = makeGlowDiscTexture(sp.rgb);
        const haloMat = new MeshBasicMaterial({
          map: haloTex,
          transparent: true,
          opacity: 0.72,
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
      const shadowGeo = new CircleGeometry(0.68, 36);
      const shadowMat = new MeshBasicMaterial({ color: '#03111E', transparent: true, opacity: 0.42 });
      const shadow = new Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0, 0.008, 0);
      g.add(shadow);
      track(shadowGeo, shadowMat);
    }

    this.scene.add(g);
  }

  // looks: [{ shirt, shorts, shoes, racket, racketAccent } | null], names: [string], colors: [string]
  setLooks(looks, names = [], colors = []) {
    this.slots.forEach((a) => {
      this.scene.remove(a.holder);
      a.dispose();
    });
    this.slots = [];
    for (let i = 0; i < this.count; i++) {
      const a = new PlayerRig({ name: names[i] || '', color: colors[i] || '#10B981', isBot: i === 1, ...gearLook(looks?.[i]) });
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
      const halfH = portrait ? 2.15 : 1.66;
      const halfW = portrait ? 1.48 : 2.52;
      const dist = Math.max(halfH / t, halfW / (t * aspect));
      this.camera.position.set(dist, portrait ? 1.9 : 1.78, 0);
      this.camera.lookAt(-0.4, portrait ? 0.65 : 0.74, 0);
    } else if (this.arena) {
      const portrait = aspect < 0.85;
      const t = Math.tan(MathUtils.degToRad(ARENA_FOV / 2));
      const halfH = portrait ? 1.72 : 1.44;
      const halfW = portrait ? 1.05 : 1.1;
      const dist = Math.max(halfH / t, halfW / (t * aspect));
      // Symmetric straight-on framing so the net, court lines and stadium floodlights align cleanly behind the player
      this.camera.position.set(dist, portrait ? 1.52 : 1.38, 0);
      this.camera.lookAt(-0.6, portrait ? 0.85 : 0.94, 0);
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
      stagePose(a, this.clock + i * 0.9, dt, this.pose);
    });
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this._onWheel) this.canvas.removeEventListener('wheel', this._onWheel);
    this.io.disconnect();
    this.ro.disconnect();
    this.slots.forEach((a) => a.dispose());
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
