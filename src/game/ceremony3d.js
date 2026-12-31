// Full 3D BWF International Medal & Trophy Podium Ceremony (`CeremonyStage`)
// Renders 3 Mixamo-rigged 3D medalists on a 3-step championship podium + a suited BWF Official Presenter
// who walks to #3 (Bronze) -> #2 (Silver) -> #1 (Gold Medal & 3D Gold Trophy handover) -> Champion Trophy Lift
// with volumetric spotlights, camera flashes, 3D metallic confetti, and 360° interactive camera orbit.

import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  PointLight,
  Group,
  Mesh,
  BoxGeometry,
  CylinderGeometry,
  TorusGeometry,
  PlaneGeometry,
  ConeGeometry,
  SphereGeometry,
  CapsuleGeometry,
  MeshStandardMaterial,
  MeshBasicMaterial,
  CanvasTexture,
  Color,
  Fog,
  DoubleSide,
  AdditiveBlending,
  ACESFilmicToneMapping,
  SRGBColorSpace,
  MathUtils,
  Vector3,
} from 'three';
import { PlayerRig, gearLook, setMaxAnisotropy } from './athleteRig.js';
import { findPlayerCountry } from './flags.js';

const OPP_KITS = [
  { shirt: '#DC2626', shirtAccent: '#FACC15', shorts: '#111827', shoe: '#F8FAFC', racket: false },
  { shirt: '#1D4ED8', shirtAccent: '#38BDF8', shorts: '#0F172A', shoe: '#F8FAFC', racket: false },
  { shirt: '#0F766E', shirtAccent: '#5EEAD4', shorts: '#0F172A', shoe: '#F8FAFC', racket: false },
];

function makeStepFrontTex(rank, label, accentHex) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, '#132C56');
  grad.addColorStop(1, '#07152D');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 192);

  // Top & bottom metallic trim bars
  g.fillStyle = accentHex;
  g.fillRect(0, 0, 256, 14);
  g.fillRect(0, 178, 256, 14);

  // Big crisp rank number
  g.font = '900 92px system-ui, -apple-system, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = accentHex;
  g.fillText(String(rank), 128, 86);

  // Rank subtitle
  g.font = '800 22px system-ui, -apple-system, sans-serif';
  g.fillStyle = '#E2E8F0';
  g.fillText(label.toUpperCase(), 128, 150);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeBackdropTex(tournament) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 1024, 512);
  grad.addColorStop(0, '#071734');
  grad.addColorStop(0.5, '#0F2E61');
  grad.addColorStop(1, '#06142C');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);

  // Subtle diagonal BWF broadcast pattern
  g.fillStyle = 'rgba(255,255,255,0.035)';
  for (let i = -200; i < 1200; i += 64) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 26, 0);
    g.lineTo(i - 94, 512);
    g.lineTo(i - 120, 512);
    g.closePath();
    g.fill();
  }

  // Subtle repeating sponsor watermark rows
  g.font = '900 20px system-ui, sans-serif';
  g.fillStyle = 'rgba(148, 197, 255, 0.14)';
  g.textAlign = 'center';
  const brands = ['YONEX', 'LI-NING', 'VICTOR', 'BWF WORLD TOUR', 'YONEX', 'LI-NING', 'VICTOR'];
  for (let row = 0; row < 4; row++) {
    const y = 66 + row * 124;
    for (let col = 0; col < brands.length; col++) {
      g.fillText(brands[(col + row) % brands.length], 76 + col * 146, y);
    }
  }

  // Gold top & bottom ceremony trim
  const goldGrad = g.createLinearGradient(0, 0, 1024, 0);
  goldGrad.addColorStop(0, '#B45309');
  goldGrad.addColorStop(0.5, '#FDE047');
  goldGrad.addColorStop(1, '#B45309');
  g.fillStyle = goldGrad;
  g.fillRect(0, 0, 1024, 12);
  g.fillRect(0, 500, 1024, 12);

  // Center official championship header
  g.textAlign = 'center';
  g.fillStyle = '#FDE047';
  g.font = '800 22px system-ui, sans-serif';
  g.fillText(`★  BWF WORLD TOUR · ${tournament?.tier || 'CHAMPIONSHIP'}  ★`, 512, 118);

  g.fillStyle = '#FFFFFF';
  g.font = '900 56px system-ui, sans-serif';
  // Split around the centre: the champion and the raised trophy stand right in front of it
  const words = (tournament?.name || 'VIETNAM OPEN').toUpperCase().split(' ');
  const last = words.pop();
  const sides = [words.join(' '), last];
  const GAP_L = 146; // wider on the left: the final camera angle moves the trophy that way
  const GAP_R = 72;
  let size = 56;
  while (size > 30 && sides.some((t) => g.measureText(t).width > 236)) {
    size -= 2;
    g.font = `900 ${size}px system-ui, sans-serif`;
  }
  g.textAlign = 'right';
  g.fillText(sides[0], 512 - GAP_L, 184);
  g.textAlign = 'left';
  g.fillText(sides[1], 512 + GAP_R, 184);

  g.fillStyle = '#93C5FD';
  g.font = '700 18px system-ui, sans-serif';
  g.textAlign = 'right';
  g.fillText('OFFICIAL MEDAL CEREMONY', 512 - GAP_L, 226, 250);
  g.textAlign = 'left';
  g.fillText(tournament?.venue || '', 512 + GAP_R, 226, 250);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function buildGoldTrophy() {
  const g = new Group();
  const goldM = new MeshStandardMaterial({ color: '#FACC15', metalness: 0.88, roughness: 0.18, emissive: '#78350F', emissiveIntensity: 0.18 });
  const baseM = new MeshStandardMaterial({ color: '#0F172A', metalness: 0.35, roughness: 0.3 });
  const trimM = new MeshStandardMaterial({ color: '#FEF08A', metalness: 0.92, roughness: 0.14 });

  // Pedestal base
  const base = new Mesh(new CylinderGeometry(0.075, 0.095, 0.07, 18), baseM);
  base.position.y = 0.035;
  g.add(base);

  const ring = new Mesh(new CylinderGeometry(0.08, 0.08, 0.012, 18), trimM);
  ring.position.y = 0.074;
  g.add(ring);

  // Stem
  const stem = new Mesh(new CylinderGeometry(0.024, 0.042, 0.11, 14), goldM);
  stem.position.y = 0.13;
  g.add(stem);

  // Flared chalice cup
  const cup = new Mesh(new CylinderGeometry(0.115, 0.048, 0.175, 22), goldM);
  cup.position.y = 0.27;
  g.add(cup);

  const lip = new Mesh(new TorusGeometry(0.115, 0.011, 10, 24), trimM);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.358;
  g.add(lip);

  // Left & right sculpted trophy handles
  const hGeo = new TorusGeometry(0.056, 0.011, 8, 18, Math.PI * 1.15);
  const hL = new Mesh(hGeo, goldM);
  hL.position.set(-0.105, 0.275, 0);
  hL.rotation.z = Math.PI * 0.45;
  g.add(hL);

  const hR = new Mesh(hGeo, goldM);
  hR.position.set(0.105, 0.275, 0);
  hR.rotation.z = -Math.PI * 1.45;
  g.add(hR);

  return g;
}

// Trophy table and where the official stands: beside each medalist, never between them and the camera
const TABLE_X = 2.4;
const SIDE_BRONZE = 1.72;
const SIDE_SILVER = -1.72;
const SIDE_GOLD = 0.56;
const faceTo = (fromX, targetX) => Math.atan2(fromX - targetX, 0.92);

// Clean stylized 3D BWF Official Presenter in a tailored dark navy suit, white shirt, crimson tie & dress shoes
function buildSuitedPresenter() {
  const root = new Group();
  const suitM = new MeshStandardMaterial({ color: '#0F172A', roughness: 0.58, metalness: 0.08 });
  const lapelM = new MeshStandardMaterial({ color: '#1E293B', roughness: 0.42, metalness: 0.14 });
  const shirtM = new MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.72, metalness: 0.0 });
  const tieM = new MeshStandardMaterial({ color: '#DC2626', roughness: 0.45, metalness: 0.1 });
  const skinM = new MeshStandardMaterial({ color: '#E2AE88', roughness: 0.65, metalness: 0.0 });
  const hairM = new MeshStandardMaterial({ color: '#181412', roughness: 0.75, metalness: 0.05 });
  const shoeM = new MeshStandardMaterial({ color: '#090D16', roughness: 0.24, metalness: 0.22 });
  const goldM = new MeshStandardMaterial({ color: '#FACC15', roughness: 0.25, metalness: 0.85 });

  // Articulated legs (full-length tailored dress trousers + polished dress shoes)
  const makeLeg = (sx) => {
    const leg = new Group();
    leg.position.set(sx * 0.105, 0.86, 0);
    const thigh = new Mesh(new CylinderGeometry(0.088, 0.072, 0.46, 14), suitM);
    thigh.position.y = -0.23;
    leg.add(thigh);
    const shin = new Mesh(new CylinderGeometry(0.072, 0.058, 0.40, 14), suitM);
    shin.position.y = -0.63;
    leg.add(shin);
    const shoe = new Mesh(new BoxGeometry(0.10, 0.07, 0.22), shoeM);
    shoe.position.set(0, -0.825, 0.045);
    leg.add(shoe);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  root.add(legL, legR);

  // Upper body pivot (for respectful bowing & presenting)
  const torso = new Group();
  torso.position.set(0, 0.86, 0);
  root.add(torso);

  const pelvis = new Mesh(new CylinderGeometry(0.175, 0.185, 0.16, 16), suitM);
  pelvis.position.y = 0.06;
  torso.add(pelvis);

  const jacket = new Mesh(new CylinderGeometry(0.205, 0.168, 0.48, 18), suitM);
  jacket.scale.set(1.0, 1.0, 0.66);
  jacket.position.y = 0.34;
  torso.add(jacket);

  // Smooth tailored rounded shoulders
  const shoulderCap = new Mesh(new SphereGeometry(0.215, 18, 14), suitM);
  shoulderCap.scale.set(1.16, 0.42, 0.66);
  shoulderCap.position.y = 0.565;
  torso.add(shoulderCap);

  // Crisp white dress shirt V-front + crimson silk tie + lapels + gold pin + pocket square
  const shirtFront = new Mesh(new BoxGeometry(0.115, 0.24, 0.03), shirtM);
  shirtFront.position.set(0, 0.48, 0.125);
  torso.add(shirtFront);

  const tieKnot = new Mesh(new BoxGeometry(0.036, 0.034, 0.022), tieM);
  tieKnot.position.set(0, 0.56, 0.142);
  torso.add(tieKnot);
  const tieBlade = new Mesh(new BoxGeometry(0.032, 0.20, 0.016), tieM);
  tieBlade.position.set(0, 0.45, 0.145);
  torso.add(tieBlade);

  const lapelGeo = new BoxGeometry(0.048, 0.24, 0.024);
  const lapL = new Mesh(lapelGeo, lapelM);
  lapL.position.set(-0.068, 0.48, 0.132);
  lapL.rotation.z = -0.22;
  torso.add(lapL);
  const lapR = new Mesh(lapelGeo, lapelM);
  lapR.position.set(0.068, 0.48, 0.132);
  lapR.rotation.z = 0.22;
  torso.add(lapR);

  const pin = new Mesh(new CylinderGeometry(0.011, 0.011, 0.008, 12), goldM);
  pin.rotation.x = Math.PI / 2;
  pin.position.set(-0.075, 0.51, 0.146);
  torso.add(pin);

  const pocketSq = new Mesh(new BoxGeometry(0.042, 0.016, 0.012), shirtM);
  pocketSq.position.set(0.095, 0.44, 0.142);
  torso.add(pocketSq);

  // Neck + sculpted head + neat formal dark hair + facial features
  const neck = new Mesh(new CylinderGeometry(0.055, 0.062, 0.10, 14), skinM);
  neck.position.y = 0.64;
  torso.add(neck);

  const head = new Group();
  head.position.set(0, 0.77, 0.01);
  const skull = new Mesh(new SphereGeometry(0.114, 20, 18), skinM);
  skull.scale.set(0.92, 1.06, 0.96);
  head.add(skull);

  const hairTop = new Mesh(new SphereGeometry(0.118, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), hairM);
  hairTop.scale.set(0.95, 1.02, 1.0);
  hairTop.position.set(0, 0.018, -0.008);
  head.add(hairTop);

  const eyeM = new MeshBasicMaterial({ color: '#111827' });
  const browM = new MeshBasicMaterial({ color: '#1F1A17' });
  for (const sx of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(0.013, 8, 8), eyeM);
    eye.position.set(sx * 0.036, 0.008, 0.104);
    head.add(eye);
    const brow = new Mesh(new BoxGeometry(0.028, 0.007, 0.008), browM);
    brow.position.set(sx * 0.036, 0.030, 0.105);
    head.add(brow);
  }
  const nose = new Mesh(new SphereGeometry(0.014, 8, 8), skinM);
  nose.scale.set(0.8, 1.1, 1.1);
  nose.position.set(0, -0.012, 0.112);
  head.add(nose);
  torso.add(head);

  // Articulated suit arms (rounded shoulder joint + full sleeves + white cuffs + hands)
  const makeArm = (sx) => {
    const arm = new Group();
    arm.position.set(sx * 0.235, 0.54, 0);
    const shoulderBall = new Mesh(new SphereGeometry(0.062, 12, 10), suitM);
    arm.add(shoulderBall);
    const upper = new Mesh(new CapsuleGeometry(0.050, 0.21, 6, 12), suitM);
    upper.position.y = -0.14;
    arm.add(upper);

    const fore = new Group();
    fore.position.set(0, -0.27, 0);
    const lower = new Mesh(new CapsuleGeometry(0.044, 0.20, 6, 12), suitM);
    lower.position.y = -0.12;
    fore.add(lower);
    const cuff = new Mesh(new CylinderGeometry(0.042, 0.040, 0.028, 12), shirtM);
    cuff.position.y = -0.24;
    fore.add(cuff);
    const hand = new Mesh(new SphereGeometry(0.040, 12, 10), skinM);
    hand.position.y = -0.285;
    fore.add(hand);

    arm.add(fore);
    return { arm, fore };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);
  torso.add(armL.arm, armR.arm);

  return { root, torso, head, legL, legR, armL, armR };
}

function buildMedalMesh(colorHex, ribbonHex = '#DC2626') {
  const g = new Group();
  const metalM = new MeshStandardMaterial({ color: colorHex, metalness: 0.85, roughness: 0.18, emissive: colorHex, emissiveIntensity: 0.22 });
  const rimM = new MeshStandardMaterial({ color: '#FEF08A', metalness: 0.92, roughness: 0.16, emissive: '#D97706', emissiveIntensity: 0.15 });
  const ribM = new MeshStandardMaterial({ color: ribbonHex, roughness: 0.55, metalness: 0.05, emissive: ribbonHex, emissiveIntensity: 0.12, side: DoubleSide });

  // Clean natural V-shaped satin ribbon draping straight from the jersey collar down to the chest medal (NO awkward collar donut!)
  const strapGeo = new BoxGeometry(0.020, 0.185, 0.006);
  const sL = new Mesh(strapGeo, ribM);
  sL.position.set(-0.036, -0.105, 0.148);
  sL.rotation.set(-0.32, 0, 0.30);
  g.add(sL);

  const sR = new Mesh(strapGeo, ribM);
  sR.position.set(0.036, -0.105, 0.148);
  sR.rotation.set(-0.32, 0, -0.30);
  g.add(sR);

  // Metallic clasp + gleaming medal disc resting naturally on mid-chest
  const clasp = new Mesh(new TorusGeometry(0.011, 0.003, 6, 12), rimM);
  clasp.position.set(0, -0.188, 0.180);
  g.add(clasp);

  const disc = new Mesh(new CylinderGeometry(0.043, 0.043, 0.011, 24), metalM);
  disc.rotation.x = Math.PI / 2;
  disc.position.set(0, -0.230, 0.182);
  g.add(disc);

  const discRim = new Mesh(new TorusGeometry(0.044, 0.0045, 8, 24), rimM);
  discRim.position.set(0, -0.230, 0.187);
  g.add(discRim);

  g.visible = false;
  return g;
}

export class CeremonyStage {
  constructor(canvas, { tournament, podium, userLook, onStageChange = null } = {}) {
    this.canvas = canvas;
    this.tournament = tournament;
    this.podium = podium || {};
    this.onStageChange = onStageChange;
    this.disposables = [];

    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.setClearColor(0x061329, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new Scene();
    this.scene.background = new Color('#061329');
    this.scene.fog = new Fog('#061329', 9, 24);
    this.camera = new PerspectiveCamera(36, 1, 0.1, 45);

    // Rich BWF Ceremony Studio Lighting (Key + Warm Gold Top + Rim + Flash)
    this.scene.add(new HemisphereLight(0xf0f9ff, 0x1e293b, 1.55));
    const key = new DirectionalLight(0xffffff, 2.55);
    key.position.set(2.8, 5.2, 4.6);
    this.scene.add(key);
    const goldTop = new DirectionalLight(0xfef08a, 1.45);
    goldTop.position.set(0, 6.0, 1.2);
    this.scene.add(goldTop);
    const rim = new DirectionalLight(0x7dd3fc, 1.85);
    rim.position.set(-3.2, 3.6, -2.5);
    this.scene.add(rim);

    this.flashLight = new PointLight(0xffffff, 0, 12, 1.4);
    this.flashLight.position.set(1.8, 2.6, 3.8);
    this.scene.add(this.flashLight);

    this.buildStageEnvironment();
    this.buildCharacters(userLook);
    this.buildConfetti();

    // Ceremony timeline state
    this.t = 0;
    this.stageIdx = -1;
    this.dragYaw = 0;
    this.targetDragYaw = 0;
    this.dead = false;
    this.last = 0;

    // Interactive 360° drag orbit
    let lx = null;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      lx = e.clientX;
      canvas.style.cursor = 'grabbing';
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (lx == null) return;
      this.targetDragYaw = MathUtils.clamp(this.targetDragYaw + (e.clientX - lx) * 0.008, -1.1, 1.1);
      lx = e.clientX;
    });
    const up = () => {
      lx = null;
      canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  track(obj) {
    if (obj) this.disposables.push(obj);
    return obj;
  }

  buildStageEnvironment() {
    // Glossy arena floor
    const floorGeo = this.track(new PlaneGeometry(22, 18));
    const floorMat = this.track(new MeshStandardMaterial({ color: '#0B1D3A', roughness: 0.35, metalness: 0.25 }));
    const floor = new Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // Emerald-navy ceremony carpet beneath podium
    const carpetGeo = this.track(new PlaneGeometry(5.6, 3.2));
    const carpetMat = this.track(new MeshStandardMaterial({ color: '#0E4F3C', roughness: 0.85, metalness: 0.0 }));
    const carpet = new Mesh(carpetGeo, carpetMat);
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.006, 0.35);
    this.scene.add(carpet);

    // 3-Step BWF Championship Podium: #1 Center (0.56m), #2 Left (0.38m), #3 Right (0.24m)
    const steps = [
      { rank: 1, label: 'Vô địch', x: 0, h: 0.56, w: 1.06, d: 0.86, z: 0, accent: '#FACC15' },
      { rank: 2, label: 'Á quân', x: -1.04, h: 0.38, w: 0.96, d: 0.80, z: 0.03, accent: '#E2E8F0' },
      { rank: 3, label: 'Hạng Ba', x: 1.04, h: 0.24, w: 0.96, d: 0.80, z: 0.03, accent: '#FB923C' },
    ];
    const sideMat = this.track(new MeshStandardMaterial({ color: '#0B1D3A', roughness: 0.4, metalness: 0.2 }));
    const topMat = this.track(new MeshStandardMaterial({ color: '#1E3A5F', roughness: 0.32, metalness: 0.25 }));

    for (const st of steps) {
      const frontTex = this.track(makeStepFrontTex(st.rank, st.label, st.accent));
      const frontMat = this.track(new MeshStandardMaterial({ map: frontTex, roughness: 0.3, metalness: 0.2 }));
      const geo = this.track(new BoxGeometry(st.w, st.h, st.d));
      const mesh = new Mesh(geo, [sideMat, sideMat, topMat, sideMat, frontMat, sideMat]);
      mesh.position.set(st.x, st.h / 2, st.z);
      this.scene.add(mesh);
    }

    // Trophy Display Pedestal Table (right side of podium — trophy rests here during #3 & #2 medal presentation!)
    const tblGeo = this.track(new BoxGeometry(0.56, 0.86, 0.56));
    const tblMat = this.track(new MeshStandardMaterial({ color: '#0A1D3D', roughness: 0.42, metalness: 0.22 }));
    const tblTrimGeo = this.track(new BoxGeometry(0.59, 0.04, 0.59));
    const tblTrimMat = this.track(new MeshStandardMaterial({ color: '#FACC15', roughness: 0.25, metalness: 0.85 }));
    const tbl = new Mesh(tblGeo, tblMat);
    tbl.position.set(TABLE_X, 0.43, 0.25);
    const tblTrim = new Mesh(tblTrimGeo, tblTrimMat);
    tblTrim.position.set(TABLE_X, 0.87, 0.25);
    this.scene.add(tbl, tblTrim);

    // Official BWF Backdrop Wall behind podium
    const wallTex = this.track(makeBackdropTex(this.tournament));
    const wallGeo = this.track(new PlaneGeometry(7.8, 3.9));
    const wallMat = this.track(new MeshStandardMaterial({ map: wallTex, roughness: 0.55, metalness: 0.08 }));
    const wall = new Mesh(wallGeo, wallMat);
    wall.position.set(0, 1.95, -1.55);
    this.scene.add(wall);

    // Volumetric Golden Spotlight Cones shining on #2, #1, #3
    const beamMat = this.track(
      new MeshBasicMaterial({
        color: '#FEF08A',
        transparent: true,
        opacity: 0.075,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    const beamGeo = this.track(new ConeGeometry(1.15, 5.2, 24, 1, true));
    for (const bx of [-1.04, 0, 1.04]) {
      const cone = new Mesh(beamGeo, beamMat);
      cone.position.set(bx, 2.75, 0.05);
      this.scene.add(cone);
    }
  }

  buildCharacters(userLook) {
    const p1 = this.podium.first || { name: 'Vô địch', isUser: true };
    const p2 = this.podium.second || { name: 'Á quân', isUser: false };
    const p3 = this.podium.third || { name: 'Hạng Ba', isUser: false };

    const kitFor = (entry, fallbackIdx) => {
      const country = entry.country || (entry.isUser ? 'VIE' : findPlayerCountry(entry.name).country);
      if (entry.isUser && userLook) return { ...gearLook(userLook), country, racket: false };
      return { ...OPP_KITS[fallbackIdx % OPP_KITS.length], country, racket: false };
    };

    // 3 Medalist Athletes facing +Z (rotation.y = -PI/2 because PlayerRig faces +X at rotation.y = 0)
    this.champ = new PlayerRig({ name: p1.name, color: '#FACC15', ...kitFor(p1, 0), castShadow: false });
    this.champ.root.position.set(0, 0.56, 0);
    this.champ.root.rotation.y = -Math.PI / 2;
    this.scene.add(this.champ.root);

    this.silver = new PlayerRig({ name: p2.name, color: '#94A3B8', ...kitFor(p2, 1), castShadow: false });
    this.silver.root.position.set(-1.04, 0.38, 0.03);
    this.silver.root.rotation.y = -Math.PI / 2;
    this.scene.add(this.silver.root);

    this.bronze = new PlayerRig({ name: p3.name, color: '#FB923C', ...kitFor(p3, 2), castShadow: false });
    this.bronze.root.position.set(1.04, 0.24, 0.03);
    this.bronze.root.rotation.y = -Math.PI / 2;
    this.scene.add(this.bronze.root);

    // Suited BWF Official Presenter (tailored formal navy-black suit, white shirt, crimson tie & dress shoes!)
    this.presenter = buildSuitedPresenter();
    this.presenter.root.position.set(1.85, 0, 1.05);
    this.presenter.root.rotation.y = Math.PI; // facing -Z toward podium
    this.scene.add(this.presenter.root);

    // 3D Medals positioned on each medalist's chest (revealed when Presenter awards them!)
    this.medalGold = buildMedalMesh('#FACC15', '#DC2626');
    this.medalGold.position.set(0, 0.56 + 1.44, 0.02);
    this.scene.add(this.medalGold);

    this.medalSilver = buildMedalMesh('#E2E8F0', '#2563EB');
    this.medalSilver.position.set(-1.04, 0.38 + 1.44, 0.05);
    this.scene.add(this.medalSilver);

    this.medalBronze = buildMedalMesh('#FB923C', '#10B981');
    this.medalBronze.position.set(1.04, 0.24 + 1.44, 0.05);
    this.scene.add(this.medalBronze);

    // Handheld presentation medal carried by Presenter ONLY during #3 Bronze & #2 Silver acts (NOT the trophy!)
    this.handMedal = buildMedalMesh('#FB923C', '#10B981');
    this.handMedal.visible = true;
    this.scene.add(this.handMedal);
    this.handMedalRibMat = this.handMedal.children[0]?.material;
    this.handMedalDiscMat = this.handMedal.children[3]?.material;

    // 3D Gold Trophy Cup (rests gleaming on display pedestal during #3 & #2, then presented ONLY to #1 Champion!)
    this.trophy = buildGoldTrophy();
    this.trophy.position.set(TABLE_X, 0.89, 0.25);
    this.scene.add(this.trophy);
  }

  buildConfetti() {
    this.confetti = [];
    const geo = this.track(new PlaneGeometry(0.065, 0.11));
    const colors = ['#FACC15', '#34D399', '#38BDF8', '#F43F5E', '#FFFFFF', '#F59E0B'];
    const mats = colors.map((c) => this.track(new MeshBasicMaterial({ color: c, side: DoubleSide })));

    for (let i = 0; i < 95; i++) {
      const m = new Mesh(geo, mats[i % mats.length]);
      m.position.set((Math.random() - 0.5) * 5.2, 3.8 + Math.random() * 3.5, (Math.random() - 0.5) * 2.6);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      m.visible = false;
      this.scene.add(m);
      this.confetti.push({
        mesh: m,
        vy: 0.75 + Math.random() * 0.95,
        vx: (Math.random() - 0.5) * 0.45,
        rx: (Math.random() - 0.5) * 5,
        ry: (Math.random() - 0.5) * 5,
      });
    }
  }

  replay() {
    this.t = 0;
    this.stageIdx = -1;
    this.targetDragYaw = 0;
    this.medalGold.visible = false;
    this.medalSilver.visible = false;
    this.medalBronze.visible = false;
    for (const c of this.confetti) {
      c.mesh.visible = false;
      c.mesh.position.y = 3.8 + Math.random() * 3.5;
    }
  }

  poseMedalist(rig, { bow = 0, cheer = 0, liftTrophy = 0, clap = 0 }, t, dt) {
    if (!rig?.pose) return;
    const breath = Math.sin(t * 2.2);
    const p = rig.pose;
    // Neutral proud upright podium stance
    p.hips = [0, 0, -0.04 * bow];
    p.spine = [0, 0, -0.14 * bow + 0.04 * liftTrophy];
    p.spine1 = [0, 0, -0.12 * bow - breath * 0.015];
    p.spine2 = [0, 0, -0.08 * bow + 0.04 * liftTrophy];
    p.head = [0, 0, -0.26 * bow + 0.16 * liftTrophy];
    p.rightUpLeg = [-0.08, 0, 0.06];
    p.rightLeg = [0, 0, -0.12];
    p.rightFoot = [0, 0, 0.06];
    p.leftUpLeg = [0.08, 0, 0.06];
    p.leftLeg = [0, 0, -0.12];
    p.leftFoot = [0, 0, 0.06];

    if (liftTrophy > 0.01) {
      // Natural athletic two-hand trophy lift in front-above head (elbows slightly bent gripping trophy base/handles)
      p.rightShoulder = [-0.10, 0.08, 0.14 * liftTrophy];
      p.rightArm = [-0.26 * liftTrophy, 0.22 * liftTrophy, 2.06 * liftTrophy];
      p.rightForeArm = [0.06 * liftTrophy, 0.26 * liftTrophy, 0.44 * liftTrophy];
      p.rightHand = [0, 0, -0.20 * liftTrophy];
      p.leftShoulder = [0.10, -0.08, 0.14 * liftTrophy];
      p.leftArm = [0.26 * liftTrophy, -0.22 * liftTrophy, 2.06 * liftTrophy];
      p.leftForeArm = [-0.06 * liftTrophy, -0.26 * liftTrophy, 0.44 * liftTrophy];
      p.leftHand = [0, 0, -0.20 * liftTrophy];
    } else if (cheer > 0.01) {
      // Natural celebratory right-hand wave
      const wave = Math.sin(t * 7.0) * 0.10;
      p.rightShoulder = [-0.08, 0.04, 0.10];
      p.rightArm = [-0.32, 0.08, 1.92 * cheer + wave];
      p.rightForeArm = [0, 0.12, 0.48];
      p.rightHand = [0, 0, 0];
      p.leftShoulder = [0, 0, 0];
      p.leftArm = [0.10, -0.06, 0.16];
      p.leftForeArm = [0, 0, 0.28];
      p.leftHand = [0, 0, 0];
    } else if (clap > 0.01) {
      // Natural chest-level clapping (forearms angle inward toward sternum)
      const beat = Math.abs(Math.sin(t * 8.5));
      p.rightShoulder = [0, 0.08, 0];
      p.rightArm = [-0.06, 0.34, 0.44];
      p.rightForeArm = [0.12, 0.68 - beat * 0.24, 1.04];
      p.rightHand = [0, 0.10, 0];
      p.leftShoulder = [0, -0.08, 0];
      p.leftArm = [0.06, -0.34, 0.44];
      p.leftForeArm = [-0.12, -0.68 + beat * 0.24, 1.04];
      p.leftHand = [0, -0.10, 0];
    } else {
      // Respectful attention stance
      p.rightShoulder = [0, 0, 0];
      p.rightArm = [-0.10, 0.06, 0.14];
      p.rightForeArm = [0, 0.06, 0.24];
      p.rightHand = [0, 0, 0];
      p.leftShoulder = [0, 0, 0];
      p.leftArm = [0.10, -0.06, 0.14];
      p.leftForeArm = [0, -0.06, 0.24];
      p.leftHand = [0, 0, 0];
    }
    rig.applyBones(1 - Math.exp(-dt * 12));
  }

  posePresenter({ walk = 0, present = 0, clap = 0 }, t, dt) {
    const pr = this.presenter;
    if (!pr?.torso) return;
    const k = 1 - Math.exp(-dt * 12);
    const step = Math.sin(t * 8.5) * walk;

    // Walking leg stride
    pr.legL.rotation.x = MathUtils.lerp(pr.legL.rotation.x, step * 0.45, k);
    pr.legR.rotation.x = MathUtils.lerp(pr.legR.rotation.x, -step * 0.45, k);
    pr.torso.rotation.x = MathUtils.lerp(pr.torso.rotation.x, 0.14 * present, k);

    let armX = -0.45;
    let armZ = 0.08;
    let foreX = -0.65;
    let foreZ = 0.0;
    if (present > 0.01) {
      // Reach both arms forward & upward smoothly to drape medal / hand over trophy
      armX = -1.28 * present;
      armZ = 0.12;
      foreX = -0.35;
    } else if (clap > 0.01) {
      const beat = Math.abs(Math.sin(t * 8.5));
      armX = -0.42;
      armZ = 0.14;
      foreX = -1.18;
      foreZ = -0.58 + beat * 0.24; // hands swing inward to clap together cleanly in front of tie!
    }
    pr.armL.arm.rotation.x = MathUtils.lerp(pr.armL.arm.rotation.x, armX, k);
    pr.armL.arm.rotation.z = MathUtils.lerp(pr.armL.arm.rotation.z, -armZ, k);
    pr.armL.fore.rotation.x = MathUtils.lerp(pr.armL.fore.rotation.x, foreX, k);
    pr.armL.fore.rotation.z = MathUtils.lerp(pr.armL.fore.rotation.z, -foreZ, k);

    pr.armR.arm.rotation.x = MathUtils.lerp(pr.armR.arm.rotation.x, armX, k);
    pr.armR.arm.rotation.z = MathUtils.lerp(pr.armR.arm.rotation.z, armZ, k);
    pr.armR.fore.rotation.x = MathUtils.lerp(pr.armR.fore.rotation.x, foreX, k);
    pr.armR.fore.rotation.z = MathUtils.lerp(pr.armR.fore.rotation.z, foreZ, k);
  }

  resize() {
    const w = this.canvas.clientWidth || 560;
    const h = this.canvas.clientHeight || 320;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  loop(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    this.t += dt;
    const t = this.t;

    // 4-Act BWF Ceremony Choreography
    let stage = 0;
    let presX = 1.04;
    let presZ = 0.95;
    let presYaw = Math.PI; // buildSuitedPresenter faces +Z locally, so PI faces -Z toward podium
    let presWalk = 0;
    let presPresent = 0;
    let presClap = 0;

    let camTargetX = 0;
    let camTargetY = 1.48;
    let camDist = 4.65;
    let camElev = 1.88;

    let bronzePose = {};
    let silverPose = {};
    let champPose = {};
    let showHandMedal = false;

    if (t < 2.2) {
      // ACT 1: Awarding #3 Bronze Medal (Presenter carries Bronze Medal ONLY; Trophy rests on display pedestal!)
      stage = 0;
      const u = MathUtils.clamp(t / 0.85, 0, 1);
      presX = MathUtils.lerp(2.6, SIDE_BRONZE, u);
      presWalk = u < 0.95 ? 1 : 0;
      presPresent = t > 0.85 ? Math.sin(MathUtils.clamp((t - 0.85) / 1.1, 0, 1) * Math.PI) : 0;
      if (t <= 1.35) {
        showHandMedal = true;
        this.handMedalDiscMat?.color.set('#FB923C');
        this.handMedalRibMat?.color.set('#10B981');
      } else {
        this.medalBronze.visible = true;
      }
      bronzePose = { bow: t > 0.9 && t < 1.75 ? 1 : 0, cheer: t >= 1.75 ? 1 : 0 };
      presYaw = Math.PI + faceTo(presX, 1.04) * u;
      camTargetX = 0.55;
      camTargetY = 1.35;
      camDist = 4.25;
    } else if (t < 4.4) {
      // ACT 2: Awarding #2 Silver Medal (Presenter carries Silver Medal ONLY; Trophy still on pedestal!)
      stage = 1;
      const dt2 = t - 2.2;
      const u = MathUtils.clamp(dt2 / 0.95, 0, 1);
      presX = MathUtils.lerp(SIDE_BRONZE, SIDE_SILVER, u);
      presWalk = u < 0.95 ? 1 : 0;
      presPresent = dt2 > 0.95 ? Math.sin(MathUtils.clamp((dt2 - 0.95) / 1.1, 0, 1) * Math.PI) : 0;
      if (dt2 <= 1.45) {
        showHandMedal = true;
        this.handMedalDiscMat?.color.set('#E2E8F0');
        this.handMedalRibMat?.color.set('#2563EB');
      } else {
        this.medalSilver.visible = true;
      }
      silverPose = { bow: dt2 > 1.0 && dt2 < 1.8 ? 1 : 0, cheer: dt2 >= 1.8 ? 1 : 0 };
      bronzePose = { clap: 1 };
      presYaw = Math.PI + faceTo(presX, -1.04) * u;
      camTargetX = -0.45;
      camTargetY = 1.45;
      camDist = 4.25;
    } else if (t < 7.2) {
      // ACT 3: Awarding #1 Gold Medal FIRST, then bringing & presenting 3D Gold Trophy!
      stage = 2;
      const dt3 = t - 4.4;
      const u = MathUtils.clamp(dt3 / 0.85, 0, 1);
      presX = MathUtils.lerp(SIDE_SILVER, SIDE_GOLD, u);
      presZ = 0.92;
      presWalk = u < 0.95 ? 1 : 0;
      presPresent = dt3 > 0.85 ? 1 : 0;
      if (dt3 <= 1.35) {
        showHandMedal = true;
        this.handMedalDiscMat?.color.set('#FACC15');
        this.handMedalRibMat?.color.set('#DC2626');
      } else {
        this.medalGold.visible = true;
      }
      champPose = { bow: dt3 > 0.9 && dt3 < 1.55 ? 1 : 0, liftTrophy: dt3 >= 2.2 ? (dt3 - 2.2) / 0.6 : 0 };
      silverPose = { clap: 1 };
      bronzePose = { clap: 1 };
      camTargetX = 0;
      presYaw = Math.PI + faceTo(presX, 0) * u;
      camTargetY = 1.66;
      camDist = 3.75;
      camElev = 1.92;
    } else {
      // ACT 4: CHAMPION TROPHY LIFT + 3D CONFETTI CELEBRATION!
      stage = 3;
      const dt4 = t - 7.2;
      const u = MathUtils.clamp(dt4 / 1.0, 0, 1);
      presX = MathUtils.lerp(SIDE_GOLD, -2.05, u);
      presZ = MathUtils.lerp(0.92, 0.55, u);
      presYaw = MathUtils.lerp(Math.PI + faceTo(SIDE_GOLD, 0), 0.32, u); // turn gracefully toward audience & podium to applaud
      presWalk = u < 0.92 ? 1 : 0;
      presClap = u >= 0.92 ? 1 : 0;
      this.medalGold.visible = true;
      this.medalSilver.visible = true;
      this.medalBronze.visible = true;
      champPose = { liftTrophy: 1 };
      silverPose = { clap: 1 };
      bronzePose = { clap: 1 };
      camTargetX = 0;
      camTargetY = 1.48;
      camDist = 5.05;
      camElev = 1.85;

      // Animate 3D metallic confetti shower!
      for (const c of this.confetti) {
        c.mesh.visible = true;
        c.mesh.position.y -= c.vy * dt;
        c.mesh.position.x += Math.sin(t * 2.5 + c.rx) * 0.35 * dt + c.vx * dt;
        c.mesh.rotation.x += c.rx * dt;
        c.mesh.rotation.y += c.ry * dt;
        if (c.mesh.position.y < 0.05) {
          c.mesh.position.y = 4.2 + Math.random() * 1.4;
          c.mesh.position.x = (Math.random() - 0.5) * 5.2;
        }
      }
    }

    if (stage !== this.stageIdx) {
      this.stageIdx = stage;
      this.onStageChange?.(stage);
    }

    // Smooth presenter transform
    this.presenter.root.position.set(presX, 0, presZ);
    this.presenter.root.rotation.y = presYaw;

    // Position handheld presentation medal in Presenter's hands during Acts 1, 2, and first half of Act 3
    this.handMedal.visible = showHandMedal;
    if (showHandMedal) {
      this.handMedal.position.set(presX + Math.sin(presYaw) * 0.28, 1.32 + presPresent * 0.24, presZ + Math.cos(presYaw) * 0.28);
    }

    // Position 3D Gold Trophy:
    // - Rests gleaming on the Trophy Pedestal Table (x = TABLE_X, y = 0.89, z = 0.25) during #3 Bronze & #2 Silver!
    // - Smoothly brought to Presenter's hands at t = 5.8s..6.6s (after Gold Medal is draped), then hoisted by Champion!
    if (t < 5.75) {
      this.trophy.position.set(TABLE_X, 0.89, 0.25);
      this.trophy.rotation.y = t * 0.8;
    } else if (t < 6.6) {
      const carryU = MathUtils.clamp((t - 5.75) / 0.55, 0, 1);
      this.trophy.position.set(
        MathUtils.lerp(TABLE_X, 0.24, carryU),
        MathUtils.lerp(0.89, 1.50, carryU),
        MathUtils.lerp(0.25, 0.56, carryU),
      );
      this.trophy.rotation.y = t * 1.2;
    } else {
      const liftU = MathUtils.clamp((t - 6.6) / 0.55, 0, 1);
      const bob = Math.sin(t * 3.4) * 0.02;
      this.trophy.position.set(
        MathUtils.lerp(0.24, 0, liftU),
        MathUtils.lerp(1.50, 0.56 + 1.72 + bob, liftU),
        MathUtils.lerp(0.56, 0.24, liftU),
      );
      this.trophy.rotation.y = t * 1.2;
    }

    // Apply poses
    this.poseMedalist(this.champ, champPose, t, dt);
    this.poseMedalist(this.silver, silverPose, t + 0.7, dt);
    this.poseMedalist(this.bronze, bronzePose, t + 1.4, dt);
    this.posePresenter({ walk: presWalk, present: presPresent, clap: presClap }, t, dt);

    // Lock each 3D medal directly onto its athlete's live neck bone + forward chest clearance
    const tmpNeck = this._tmpNeck || (this._tmpNeck = new Vector3());
    const syncMedal = (rig, medal, fallbackY) => {
      if (!medal.visible) return;
      const bone = rig?.bones?.neck || rig?.bones?.spine2;
      if (bone && rig.model) {
        rig.root.updateMatrixWorld(true);
        bone.getWorldPosition(tmpNeck);
        const safeZ = Math.max(tmpNeck.z + 0.02, rig.root.position.z + 0.025);
        medal.position.set(tmpNeck.x, tmpNeck.y - 0.015, safeZ);
      } else {
        medal.position.set(rig.root.position.x, fallbackY, rig.root.position.z + 0.03);
      }
    };
    syncMedal(this.champ, this.medalGold, 0.56 + 1.42);
    syncMedal(this.silver, this.medalSilver, 0.38 + 1.42);
    syncMedal(this.bronze, this.medalBronze, 0.24 + 1.42);

    // Subtle stadium camera flashes during Act 3 & Act 4
    if (stage >= 2 && Math.random() < 0.08) {
      this.flashLight.intensity = 4.2;
      this.flashLight.position.set((Math.random() - 0.5) * 5, 2.2 + Math.random() * 1.2, 3.6);
    } else {
      this.flashLight.intensity = MathUtils.lerp(this.flashLight.intensity, 0, 1 - Math.exp(-dt * 18));
    }

    // Narrow (portrait phone) stage: step back and stay centred so all three medalists fit
    const aspect = this.camera.aspect || 1.6;
    if (aspect < 1.6) {
      camTargetX *= 0.15;
      camDist = Math.max(camDist, 6.7 / aspect);
    }

    // Smooth cinematic camera + interactive 360° drag orbit
    this.dragYaw = MathUtils.lerp(this.dragYaw, this.targetDragYaw, 1 - Math.exp(-dt * 10));
    const autoOrbit = stage === 3 ? Math.sin((t - 6.8) * 0.45) * 0.38 : 0;
    const yaw = this.dragYaw + autoOrbit;
    const cx = camTargetX + Math.sin(yaw) * camDist;
    const cz = Math.cos(yaw) * camDist;
    const ck = 1 - Math.exp(-dt * 4.5);
    this.camera.position.x = MathUtils.lerp(this.camera.position.x || cx, cx, ck);
    this.camera.position.y = MathUtils.lerp(this.camera.position.y || camElev, camElev, ck);
    this.camera.position.z = MathUtils.lerp(this.camera.position.z || cz, cz, ck);
    this.camera.lookAt(camTargetX, camTargetY, 0);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.champ?.dispose();
    this.silver?.dispose();
    this.bronze?.dispose();
    this.presenter?.root?.traverse((o) => {
      if (o.isMesh) {
        o.geometry?.dispose();
        o.material?.dispose?.();
      }
    });
    for (const d of this.disposables) d?.dispose?.();
    this.disposables.length = 0;
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}
