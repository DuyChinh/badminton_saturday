// Stylized Athletic 3D Badminton Athlete, Hierarchical Joint Rig, Real-Time Animation State Machine,
// and Smash Motion Trail.
//
// Coordinate convention (matches physics & Renderer3D):
//   +X = forward (toward net)
//   +Y = up
//   +Z = athlete's RIGHT side (racket side for right-handed player)
//   -Z = athlete's LEFT side (non-racket balance arm)
//
// Hierarchy Rig:
//   root
//    └── hips
//         ├── spine -> chest
//         │     ├── neck -> head (hair, headband, facial features)
//         │     ├── shoulderR -> upperArmR (sleeve) -> forearmR (wristband) -> wristR -> racketPivot -> racket
//         │     └── shoulderL -> upperArmL (sleeve) -> forearmL -> wristL (hand)
//         ├── hipR -> thighR (shorts leg) -> shinR (sock) -> footR (3D badminton shoe)
//         └── hipL -> thighL (shorts leg) -> shinL (sock, optional knee brace) -> footL (3D badminton shoe)

import {
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  LatheGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  PlaneGeometry,
  BufferGeometry,
  BufferAttribute,
  Vector2,
  Vector3,
  Quaternion,
  Euler,
  Matrix4,
  Color,
  DoubleSide,
  AdditiveBlending,
} from 'three';
import { P } from './engine.js';
import {
  SIGNATURE_KITS,
  createJerseyTexture,
  createSleeveTexture,
  createShortsTexture,
  createRacketStringTexture,
} from './jerseyTextures.js';

export const WAIST = 0.92;
export const ARM_U = 0.285;
export const ARM_F = 0.265;
export const THIGH = 0.445;
export const SHIN = 0.445;
export const ANKLE = 0.085;

// Local offsets inside chest / hips
export const SHOULDER_R = new Vector3(0, 0.415, 0.205);
export const SHOULDER_L = new Vector3(0, 0.415, -0.205);
const HIP_OFFSET_R = new Vector3(0, -0.055, 0.105);
const HIP_OFFSET_L = new Vector3(0, -0.055, -0.105);

// IK pole hints in chest / root space
const POLE_R_LOW = new Vector3(-0.35, -0.55, 0.72);
const POLE_R_HIGH = new Vector3(-0.3, 0.24, 1.0);
const POLE_R_BACKHAND = new Vector3(0.55, -0.1, -0.8);
const POLE_L_LOW = new Vector3(-0.35, -0.55, -0.72);
const POLE_L_HIGH = new Vector3(-0.3, 0.24, -1.0);

const DOWN = new Vector3(0, -1, 0);
const UP = new Vector3(0, 1, 0);
const FWD = new Vector3(1, 0, 0);

// Reusable scratch math objects (zero GC churn per frame)
const tA = new Vector3();
const tB = new Vector3();
const tC = new Vector3();
const tD = new Vector3();
const tE = new Vector3();
const MID = new Vector3();
const END = new Vector3();
const POLE = new Vector3();
const bX = new Vector3();
const bY = new Vector3();
const bZ = new Vector3();
const bM = new Matrix4();
const qTmp = new Quaternion();
const qUpper = new Quaternion();
const qUpperInv = new Quaternion();
const qLower = new Quaternion();
const qChain = new Quaternion();
const qChainInv = new Quaternion();
const qWorld = new Quaternion();
const qTarget = new Quaternion();
const eTmp = new Euler(0, 0, 0, 'YXZ');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const damp = (dt, rate) => 1 - Math.exp(-Math.max(0, dt) * rate);

// ------------------------------------------------------------------ gear look mapper

export function gearLook(l) {
  if (!l) return {};
  const o = {};
  if (l.shirt) o.shirt = l.shirt;
  if (l.shirtAccent) o.shirtAccent = l.shirtAccent;
  if (l.shirtAccent2) o.shirtAccent2 = l.shirtAccent2;
  if (l.shirtBrand) o.shirtBrand = l.shirtBrand;
  if (l.shirtPattern) o.shirtPattern = l.shirtPattern;
  if (l.shirtKit) o.shirtKit = l.shirtKit;
  if (l.shorts) o.shorts = l.shorts;
  if (l.shortsAccent) o.shortsAccent = l.shortsAccent;
  if (l.shortsBrand) o.shortsBrand = l.shortsBrand;
  if (l.shortsPattern) o.shortsPattern = l.shortsPattern;
  if (l.shortsIsStarter != null) o.shortsIsStarter = l.shortsIsStarter;
  if (l.shoes) o.shoe = l.shoes;
  if (l.shoeAccent) o.shoeAccent = l.shoeAccent;
  if (l.shoesIsStarter != null) o.shoesIsStarter = l.shoesIsStarter;
  if (l.racket) o.racketColor = l.racket;
  if (l.racketAccent) o.racketAccent = l.racketAccent;
  if (l.racketBrand) o.racketBrand = l.racketBrand;
  return o;
}

// ------------------------------------------------------------------ sculpted anatomical geometries

function makeLathe(profile, segs = 18) {
  const pts = profile.map(([r, y]) => new Vector2(Math.max(0.0005, r), y));
  const geo = new LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  return geo;
}

// Athletic V-tapered torso (chest + lat contour + narrow athletic waist, y from 0 to 0.48)
// LatheGeometry naturally maps u in [0..0.5] to front (+X) and [0.5..1] to back (-X), v=0 bottom -> v=1 top.
function makeTorsoGeo() {
  const profile = [
    [0.145, 0.0],
    [0.142, 0.07],
    [0.138, 0.14], // lean athletic waist
    [0.150, 0.23], // ribcage flare
    [0.168, 0.33], // broad chest / lats
    [0.175, 0.40], // upper chest & deltoid shelf
    [0.140, 0.455], // trapezius slope
    [0.068, 0.478], // collar rim
  ];
  const geo = makeLathe(profile, 28);
  // Flatten front-to-back (X) slightly and widen shoulders (Z) for athletic proportions
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = clamp(y / 0.478, 0, 1);
    const sx = lerp(0.76, 0.68, smooth(t));
    const sz = lerp(1.06, 1.24, Math.sin(t * Math.PI * 0.85));
    // Slight chest projection in front (+X) at mid-upper torso
    const chestBump = x > 0 ? Math.sin(clamp((t - 0.35) / 0.55, 0, 1) * Math.PI) * 0.016 : 0;
    pos.setXYZ(i, x * sx + chestBump, y, z * sz);
  }
  geo.computeVertexNormals();
  return geo;
}

// Smooth tapered upper arm (deltoid -> bicep -> clean elbow taper, NO sphere joint!)
function makeUpperArmGeo(len) {
  return makeLathe([
    [0.036, -len - 0.014], // smooth overlap inside elbow
    [0.039, -len * 0.86],
    [0.044, -len * 0.52],  // toned bicep peak
    [0.049, -len * 0.20],  // deltoid fullness
    [0.052, -0.012],
    [0.036, 0.016],        // shoulder socket cap
  ], 16);
}

// Fitted athletic short sleeve wrapping seamlessly over upper arm
function makeSleeveGeo() {
  return makeLathe([
    [0.056, -0.155], // crisp sleeve hem
    [0.057, -0.145],
    [0.060, -0.08],
    [0.063, -0.015],
    [0.052, 0.02],
  ], 18);
}

// Smooth tapered forearm (muscular upper forearm tapering cleanly to slender wrist)
function makeForearmGeo(len) {
  return makeLathe([
    [0.025, -len - 0.005], // wrist
    [0.029, -len * 0.72],
    [0.039, -len * 0.25],  // brachioradialis fullness
    [0.040, -0.012],
    [0.034, 0.014],        // seamless elbow transition
  ], 16);
}

// Sculpted athletic thigh (toned quad/hamstring tapering cleanly to knee — NO sphere!)
function makeThighGeo(len) {
  return makeLathe([
    [0.051, -len - 0.016], // continuous knee cap overlap
    [0.054, -len * 0.84],
    [0.069, -len * 0.52],  // athletic quadricep curve
    [0.079, -len * 0.20],
    [0.082, -0.01],
    [0.062, 0.025],
  ], 18);
}

// Tailored badminton shorts leg (slightly flared athletic cut)
function makeShortsLegGeo() {
  return makeLathe([
    [0.084, -0.235], // hem just above knee
    [0.086, -0.17],
    [0.090, -0.06],
    [0.093, 0.02],
  ], 18);
}

// Sculpted athletic calf (gastrocnemius contour tapering smoothly to slender Achilles ankle)
function makeShinGeo(len) {
  return makeLathe([
    [0.033, -len - 0.008], // slender ankle
    [0.037, -len * 0.78],
    [0.056, -len * 0.36],  // athletic calf muscle curve
    [0.053, -len * 0.14],
    [0.052, -0.01],
    [0.044, 0.018],        // seamless knee socket overlap
  ], 16);
}

// Sculpted athletic head (oval cranium tapering to defined chin & jawline)
function makeHeadGeo() {
  const geo = makeLathe([
    [0.001, 0.004], // chin tip
    [0.044, 0.022], // jawline
    [0.072, 0.056], // cheeks
    [0.088, 0.105], // temples
    [0.093, 0.155], // upper cranium
    [0.082, 0.198],
    [0.048, 0.224],
    [0.001, 0.232], // crown
  ], 22);
  // Subtle front-back oval elongation
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const jawForward = y < 0.07 ? (0.07 - y) * 0.18 : 0;
    pos.setXYZ(i, x * 1.06 + jawForward, y, z * 0.92);
  }
  geo.computeVertexNormals();
  return geo;
}

// Multi-part sculpted 3D badminton court shoe (replaces crude BoxGeometry!)
function buildBadmintonShoe(shoeM, soleM, accentM, sockM) {
  const foot = new Group();
  const cast = (m) => {
    m.castShadow = true;
    return m;
  };

  // Non-marking court outsole (contoured heel-to-toe)
  const outsole = new Mesh(
    makeLathe([
      [0.042, 0.0],
      [0.056, 0.022],
      [0.052, 0.025],
    ], 14),
    soleM
  );
  outsole.scale.set(2.45, 1, 1.02);
  outsole.position.set(0.058, -ANKLE, 0);
  foot.add(outsole);

  // Cushioned midsole (white EVA/Power Cushion rim)
  const midM = new MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.55 });
  const midsole = cast(new Mesh(new CylinderGeometry(0.054, 0.058, 0.026, 16), midM));
  midsole.scale.set(2.35, 1, 0.98);
  midsole.position.set(0.056, -ANKLE + 0.032, 0);
  foot.add(midsole);

  // Sculpted shoe upper (aerodynamic low-cut court silhouette)
  const upper = cast(new Mesh(new SphereGeometry(0.058, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), shoeM));
  upper.scale.set(2.25, 1.18, 0.94);
  upper.position.set(0.052, -ANKLE + 0.036, 0);
  foot.add(upper);

  // Heel counter collar
  const collar = cast(new Mesh(new CylinderGeometry(0.044, 0.052, 0.052, 14), shoeM));
  collar.scale.set(1.25, 1, 0.94);
  collar.position.set(-0.01, -ANKLE + 0.068, 0);
  foot.add(collar);

  // Dynamic side accent swoosh bar on both flanks
  for (const s of [-1, 1]) {
    const stripe = new Mesh(new PlaneGeometry(0.115, 0.018), accentM);
    stripe.position.set(0.052, -ANKLE + 0.062, s * 0.054);
    stripe.rotation.y = s > 0 ? 0 : Math.PI;
    stripe.rotation.z = s > 0 ? -0.16 : 0.16;
    foot.add(stripe);
  }

  // Tongue & crisp laces on instep
  const tongue = new Mesh(new CylinderGeometry(0.026, 0.032, 0.065, 10), accentM);
  tongue.rotation.z = -0.68;
  tongue.position.set(0.065, -ANKLE + 0.088, 0);
  foot.add(tongue);

  // Ankle sock cuff inside collar
  const ankleCuff = new Mesh(new CylinderGeometry(0.038, 0.037, 0.035, 12), sockM);
  ankleCuff.position.set(0, -ANKLE + 0.095, 0);
  foot.add(ankleCuff);

  return foot;
}

// Sculpted stylized athletic hair + sport headband + expressive face
function buildHeadFeatures(head, skinM, hairM, bandM) {
  const cast = (m) => {
    m.castShadow = true;
    return m;
  };

  // Sculpted head base
  const skull = cast(new Mesh(makeHeadGeo(), skinM));
  head.add(skull);

  // Subtle nose bridge
  const nose = new Mesh(new CylinderGeometry(0.007, 0.011, 0.032, 6), skinM);
  nose.position.set(0.092, 0.095, 0);
  nose.rotation.z = -0.22;
  head.add(nose);

  // Ears
  for (const s of [-1, 1]) {
    const ear = new Mesh(new SphereGeometry(0.018, 8, 8), skinM);
    ear.scale.set(0.55, 1.25, 0.65);
    ear.position.set(-0.005, 0.105, s * 0.082);
    head.add(ear);
  }

  // Expressive athletic eyes + determined eyebrows
  const scleraM = new MeshBasicMaterial({ color: '#F8FAFC' });
  const irisM = new MeshBasicMaterial({ color: '#18110C' });
  const browM = new MeshStandardMaterial({ color: hairM.color, roughness: 0.9 });
  for (const s of [-1, 1]) {
    const eyeWhite = new Mesh(new SphereGeometry(0.013, 8, 8), scleraM);
    eyeWhite.scale.set(0.5, 0.72, 1.05);
    eyeWhite.position.set(0.086, 0.118, s * 0.031);
    head.add(eyeWhite);
    const pupil = new Mesh(new SphereGeometry(0.0075, 8, 8), irisM);
    pupil.position.set(0.092, 0.118, s * 0.031);
    head.add(pupil);
    const brow = new Mesh(new CylinderGeometry(0.004, 0.0035, 0.030, 6), browM);
    brow.rotation.x = Math.PI / 2;
    brow.rotation.z = s * 0.12;
    brow.position.set(0.090, 0.136, s * 0.032);
    head.add(brow);
  }

  // Layered Athletic Swept Hair (volumetric crown + textured side-swept quiff + clean nape taper)
  const hairCrown = cast(new Mesh(new SphereGeometry(0.098, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), hairM));
  hairCrown.position.set(-0.012, 0.145, 0);
  hairCrown.scale.set(1.08, 0.96, 0.98);
  head.add(hairCrown);

  // Back & side tapered fade hair
  const hairBack = cast(new Mesh(new SphereGeometry(0.094, 16, 12, Math.PI * 0.55, Math.PI * 0.9, Math.PI * 0.2, Math.PI * 0.55), hairM));
  hairBack.position.set(-0.018, 0.125, 0);
  hairBack.scale.set(1.04, 1.02, 0.96);
  head.add(hairBack);

  // Athletic swept front quiff tufts (distinct stylized sports anime / pro-athlete silhouette!)
  const tufts = [
    { pos: [0.052, 0.212, -0.022], rot: [0.18, 0.2, -0.45], scale: [0.056, 0.032, 0.034] },
    { pos: [0.062, 0.202, 0.015], rot: [-0.15, -0.15, -0.52], scale: [0.052, 0.028, 0.032] },
    { pos: [0.024, 0.228, 0.004], rot: [0.08, 0.05, -0.28], scale: [0.062, 0.030, 0.044] },
    { pos: [-0.025, 0.222, 0.032], rot: [-0.2, 0.1, 0.15], scale: [0.052, 0.026, 0.036] },
    { pos: [-0.025, 0.222, -0.032], rot: [0.2, -0.1, 0.15], scale: [0.052, 0.026, 0.036] },
  ];
  const tuftGeo = new SphereGeometry(1, 10, 8);
  for (const tf of tufts) {
    const m = cast(new Mesh(tuftGeo, hairM));
    m.position.set(...tf.pos);
    m.rotation.set(...tf.rot);
    m.scale.set(...tf.scale);
    head.add(m);
  }

  // Sleek sport headband resting just below front quiff
  const band = new Mesh(new TorusGeometry(0.091, 0.012, 8, 28), bandM);
  band.rotation.x = Math.PI / 2;
  band.rotation.y = 0.09;
  band.position.set(-0.004, 0.168, 0);
  band.scale.set(1.06, 0.94, 1.35);
  head.add(band);
}

// Detailed Isometric Badminton Racket
function buildProRacket(racketColor, racketAccent, racketBrand) {
  const r = new Group();
  const frameM = new MeshStandardMaterial({ color: racketColor, roughness: 0.28, metalness: 0.45 });
  const gripM = new MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.85 });
  const accM = new MeshStandardMaterial({ color: racketAccent, roughness: 0.3, metalness: 0.2 });
  const capM = new MeshStandardMaterial({ color: '#111827', roughness: 0.5 });

  // Overgrip handle + butt cap
  const grip = new Mesh(new CylinderGeometry(0.0145, 0.016, 0.195, 10), gripM);
  grip.position.y = -0.04;
  r.add(grip);
  const butt = new Mesh(new CylinderGeometry(0.017, 0.016, 0.016, 10), accM);
  butt.position.y = 0.058;
  r.add(butt);
  // Cone cap
  const cone = new Mesh(new CylinderGeometry(0.006, 0.0145, 0.042, 10), capM);
  cone.position.y = -0.155;
  r.add(cone);
  // Ultra-slim carbon shaft with accent band
  const shaft = new Mesh(new CylinderGeometry(0.0048, 0.0052, 0.225, 8), frameM);
  shaft.position.y = -0.28;
  r.add(shaft);
  const shaftBand = new Mesh(new CylinderGeometry(0.0056, 0.0056, 0.045, 8), accM);
  shaftBand.position.y = -0.26;
  r.add(shaftBand);
  // T-joint throat
  const throat = new Mesh(new CylinderGeometry(0.009, 0.006, 0.036, 8), accM);
  throat.position.y = -0.39;
  r.add(throat);

  // Isometric racket head frame (subtle isometric squared-top oval!)
  const headGeo = new TorusGeometry(0.102, 0.0072, 8, 36);
  const hp = headGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i);
    let y = hp.getY(i);
    const z = hp.getZ(i);
    // Stretch vertically + slightly widen upper shoulders for authentic isometric Yonex/Li-Ning silhouette
    y *= 1.25;
    if (y < -0.02) x *= 1.045;
    hp.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  const head = new Mesh(headGeo, frameM);
  head.position.y = -0.52;
  head.castShadow = true;
  r.add(head);

  // Accent crown strip at 12 o'clock on frame
  const crown = new Mesh(new TorusGeometry(0.104, 0.0078, 6, 16, Math.PI * 0.45), accM);
  crown.rotation.z = Math.PI * 1.275;
  crown.position.y = -0.52;
  crown.scale.set(1.03, 1.25, 1.02);
  r.add(crown);

  // Stringbed with fine string grid + brand stencil CanvasTexture
  const stringTex = createRacketStringTexture(racketBrand, racketAccent);
  const strings = new Mesh(
    new PlaneGeometry(0.196, 0.246),
    new MeshBasicMaterial({ map: stringTex, transparent: true, opacity: 0.72, side: DoubleSide, depthWrite: false })
  );
  strings.position.y = -0.52;
  r.add(strings);

  // Anchor markers for Smash Motion Trail (inner and outer edges of racket head)
  const tipInner = new Group();
  tipInner.position.set(0, -0.43, 0);
  const tipOuter = new Group();
  tipOuter.position.set(0, -0.65, 0);
  r.add(tipInner, tipOuter);

  return { group: r, tipInner, tipOuter };
}

// ------------------------------------------------------------------ Smash Motion Trail Ribbon

const TRAIL_SEGS = 12;

class RacketTrail {
  constructor(colorHex = '#FACC15') {
    this.count = TRAIL_SEGS;
    this.head = 0;
    this.activePts = 0;
    this.innerPts = Array.from({ length: TRAIL_SEGS }, () => new Vector3());
    this.outerPts = Array.from({ length: TRAIL_SEGS }, () => new Vector3());
    this.strengths = new Float32Array(TRAIL_SEGS);

    const verts = new Float32Array(TRAIL_SEGS * 2 * 3);
    const cols = new Float32Array(TRAIL_SEGS * 2 * 3);
    const indices = [];
    for (let i = 0; i < TRAIL_SEGS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    this.geo = new BufferGeometry();
    this.geo.setAttribute('position', new BufferAttribute(verts, 3));
    this.geo.setAttribute('color', new BufferAttribute(cols, 3));
    this.geo.setIndex(indices);

    this.baseColor = new Color(colorHex);
    this.hotColor = new Color('#FFFFFF').lerp(this.baseColor, 0.35);

    this.mat = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: AdditiveBlending,
      side: DoubleSide,
      depthWrite: false,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  push(pInner, pOuter, intensity) {
    // Shift history back by 1 slot (only 12 slots -> ultra fast, zero allocs)
    for (let i = this.count - 1; i > 0; i--) {
      this.innerPts[i].copy(this.innerPts[i - 1]);
      this.outerPts[i].copy(this.outerPts[i - 1]);
      this.strengths[i] = this.strengths[i - 1] * 0.78;
    }
    this.innerPts[0].copy(pInner);
    this.outerPts[0].copy(pOuter);
    this.strengths[0] = intensity;
    this.activePts = Math.min(this.count, this.activePts + 1);

    let maxS = 0;
    for (let i = 0; i < this.activePts; i++) maxS = Math.max(maxS, this.strengths[i]);
    if (maxS < 0.03 || this.activePts < 2) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;

    const pos = this.geo.attributes.position.array;
    const col = this.geo.attributes.color.array;
    for (let i = 0; i < this.count; i++) {
      const idx = Math.min(i, this.activePts - 1);
      const fade = (1 - i / (this.count - 1)) * this.strengths[idx];
      const pi = this.innerPts[idx];
      const po = this.outerPts[idx];
      const v0 = i * 6;
      pos[v0] = pi.x; pos[v0 + 1] = pi.y; pos[v0 + 2] = pi.z;
      pos[v0 + 3] = po.x; pos[v0 + 4] = po.y; pos[v0 + 5] = po.z;

      // Outer edge brighter hot core, inner edge tinted accent
      col[v0] = this.baseColor.r * fade * 0.55;
      col[v0 + 1] = this.baseColor.g * fade * 0.55;
      col[v0 + 2] = this.baseColor.b * fade * 0.55;
      col[v0 + 3] = this.hotColor.r * fade;
      col[v0 + 4] = this.hotColor.g * fade;
      col[v0 + 5] = this.hotColor.b * fade;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  clear() {
    this.activePts = 0;
    this.strengths.fill(0);
    this.mesh.visible = false;
  }
}

// ------------------------------------------------------------------ Biomechanical Swing Keyframes

export const READY = {
  hand: new Vector3(0.33, 0.34, 0.29),
  dir: new Vector3(0.34, 0.91, 0.22).normalize(),
  handL: new Vector3(0.28, 0.22, -0.27),
  hipYaw: -0.06,
  spineYaw: -0.04,
  lean: 0.14,
  wristSnap: 0.0,
};

// 3-Phase Overhead Smash & Clear (Preparation Trophy Pose -> Explosive Whip + Wrist Snap -> Follow-through)
const SMASH_KEYS = [
  // Phase 1: Sideways coil, left hand points at shuttle, right elbow back, wrist cocked back
  { t: 0.0, hand: new Vector3(-0.14, 0.52, 0.34), dir: new Vector3(-0.32, -0.84, 0.44).normalize(), handL: new Vector3(0.32, 0.78, -0.08), hipYaw: -0.34, spineYaw: -0.58, lean: -0.14, wristSnap: -0.78, trail: 0.0 },
  { t: 0.055, hand: new Vector3(-0.12, 0.62, 0.29), dir: new Vector3(-0.20, -0.95, 0.24).normalize(), handL: new Vector3(0.34, 0.85, -0.06), hipYaw: -0.15, spineYaw: -0.45, lean: -0.18, wristSnap: -0.85, trail: 0.45 },
  // Phase 2: Kinetic chain whip — hips lead, chest whips, arm extends, explosive wrist snap at sweet spot!
  { t: P.sweet, contact: true, handL: new Vector3(0.08, 0.16, -0.30), hipYaw: 0.24, spineYaw: 0.14, lean: 0.14, wristSnap: 0.68, trail: 1.0 },
  // Phase 3: Cross-body follow-through & deceleration
  { t: 0.20, hand: new Vector3(0.30, 0.02, -0.22), dir: new Vector3(0.28, -0.82, -0.50).normalize(), handL: new Vector3(-0.04, 0.08, -0.32), hipYaw: 0.36, spineYaw: 0.24, lean: 0.28, wristSnap: 0.35, trail: 0.55 },
  { t: P.swingTime, ...READY, trail: 0.0 },
];

// Overhead Clear / Soft Drop (slightly less violent arch & wrist snap than full Smash)
const CLEAR_KEYS = [
  { t: 0.0, hand: new Vector3(-0.10, 0.54, 0.33), dir: new Vector3(-0.28, -0.88, 0.38).normalize(), handL: new Vector3(0.30, 0.74, -0.10), hipYaw: -0.26, spineYaw: -0.46, lean: -0.08, wristSnap: -0.55, trail: 0.0 },
  { t: 0.06, hand: new Vector3(-0.08, 0.62, 0.28), dir: new Vector3(-0.16, -0.96, 0.22).normalize(), handL: new Vector3(0.32, 0.80, -0.08), hipYaw: -0.12, spineYaw: -0.36, lean: -0.10, wristSnap: -0.60, trail: 0.2 },
  { t: P.sweet, contact: true, handL: new Vector3(0.12, 0.20, -0.28), hipYaw: 0.18, spineYaw: 0.10, lean: 0.10, wristSnap: 0.38, trail: 0.5 },
  { t: 0.21, hand: new Vector3(0.28, 0.10, -0.14), dir: new Vector3(0.32, -0.75, -0.45).normalize(), handL: new Vector3(0.02, 0.12, -0.30), hipYaw: 0.24, spineYaw: 0.16, lean: 0.20, wristSnap: 0.18, trail: 0.15 },
  { t: P.swingTime, ...READY, trail: 0.0 },
];

// Backhand Clear / Defense (Flexible back/shoulder turn + crisp wrist flick!)
const BACKHAND_KEYS = [
  // Phase 1: Turn back/shoulder toward net, racket elbow tucks across chest, wrist cocked
  { t: 0.0, hand: new Vector3(0.10, 0.32, -0.16), dir: new Vector3(-0.42, 0.52, -0.74).normalize(), handL: new Vector3(-0.14, 0.18, -0.34), hipYaw: 0.42, spineYaw: 0.52, lean: 0.18, wristSnap: -0.68, trail: 0.0 },
  { t: 0.055, hand: new Vector3(0.18, 0.42, -0.22), dir: new Vector3(-0.15, 0.68, -0.72).normalize(), handL: new Vector3(-0.22, 0.16, -0.36), hipYaw: 0.50, spineYaw: 0.58, lean: 0.16, wristSnap: -0.75, trail: 0.3 },
  // Phase 2: Crisp backhand elbow extension & supinating wrist flick!
  { t: P.sweet, contact: true, handL: new Vector3(-0.28, 0.20, -0.32), hipYaw: 0.34, spineYaw: 0.32, lean: 0.14, wristSnap: 0.72, trail: 0.85 },
  // Phase 3: Whip recovery back to net
  { t: 0.21, hand: new Vector3(0.32, 0.50, -0.06), dir: new Vector3(0.45, 0.76, -0.46).normalize(), handL: new Vector3(-0.08, 0.18, -0.30), hipYaw: 0.12, spineYaw: 0.08, lean: 0.16, wristSnap: 0.25, trail: 0.35 },
  { t: P.swingTime, ...READY, trail: 0.0 },
];

// Underhand Lift / Net Drive / Forehand Lunge Recovery
const UNDER_KEYS = [
  { t: 0.0, hand: new Vector3(-0.16, 0.04, 0.38), dir: new Vector3(-0.56, -0.34, 0.75).normalize(), handL: new Vector3(-0.18, 0.18, -0.34), hipYaw: -0.24, spineYaw: -0.28, lean: 0.18, wristSnap: -0.48, trail: 0.0 },
  { t: P.sweet, contact: true, handL: new Vector3(-0.34, 0.18, -0.36), hipYaw: 0.06, spineYaw: 0.08, lean: 0.26, wristSnap: 0.45, trail: 0.35 },
  { t: 0.21, hand: new Vector3(0.34, 0.56, 0.08), dir: new Vector3(0.42, 0.88, -0.18).normalize(), handL: new Vector3(-0.12, 0.20, -0.34), hipYaw: 0.16, spineYaw: 0.14, lean: 0.16, wristSnap: 0.15, trail: 0.15 },
  { t: P.swingTime, ...READY, trail: 0.0 },
];

const DEF_OVER = new Vector3(0.3, 0.95, 0.05).normalize();
const DEF_UNDER = new Vector3(0.85, -0.3, 0.35).normalize();
const DEF_BACKHAND = new Vector3(0.55, 0.45, -0.70).normalize();

function sampleSwing(keys, t, cHand, cDir, out) {
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1].t) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const u = smooth(clamp((t - k0.t) / Math.max(1e-4, k1.t - k0.t), 0, 1));
  out.hand.lerpVectors(k0.contact ? cHand : k0.hand, k1.contact ? cHand : k1.hand, u);
  out.dir.lerpVectors(k0.contact ? cDir : k0.dir, k1.contact ? cDir : k1.dir, u).normalize();
  out.handL.lerpVectors(k0.handL, k1.handL, u);
  out.hipYaw = lerp(k0.hipYaw, k1.hipYaw, u);
  out.spineYaw = lerp(k0.spineYaw, k1.spineYaw, u);
  out.lean = lerp(k0.lean, k1.lean, u);
  out.wristSnap = lerp(k0.wristSnap || 0, k1.wristSnap || 0, u);
  out.trail = lerp(k0.trail || 0, k1.trail || 0, u);
}

// ------------------------------------------------------------------ Two-bone IK & Orientation

function solveIK(S, T, a, b, pole, mid, end) {
  tB.subVectors(T, S);
  let d = tB.length();
  if (d < 1e-5) {
    tB.set(0, -1, 0);
    d = 0.1;
  } else tB.divideScalar(d);
  d = clamp(d, Math.abs(a - b) + 0.02, (a + b) * 0.996);
  end.copy(S).addScaledVector(tB, d);
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  tC.copy(pole).addScaledVector(tB, -pole.dot(tB));
  if (tC.lengthSq() < 1e-6) tC.set(1, 0, 0);
  tC.normalize();
  mid.copy(S).addScaledVector(tB, a * cosA).addScaledVector(tC, a * sinA);
}

// Build orientation quaternion whose -Y points along dir and +Z aligns cleanly with normalHint.
function basisQuat(dir, normalHint, outQ) {
  bY.copy(dir).normalize().negate();
  bZ.copy(normalHint).addScaledVector(bY, -normalHint.dot(bY));
  if (bZ.lengthSq() < 1e-4) bZ.set(0, 0, 1).addScaledVector(bY, -bY.z);
  bZ.normalize();
  bX.crossVectors(bY, bZ);
  bM.makeBasis(bX, bY, bZ);
  outQ.setFromRotationMatrix(bM);
  return outQ;
}

// ------------------------------------------------------------------ Athlete Class

export class Athlete {
  constructor({
    name = '',
    color = '#10B981',
    skin = '#E2AE88',
    hair = '#18110C',
    shirt = null,
    shirtAccent = null,
    shirtAccent2 = null,
    shirtBrand = 'basic',
    shirtPattern = null,
    shirtKit = null,
    shorts = '#141B26',
    shortsAccent = null,
    shortsBrand = null,
    shortsPattern = null,
    shortsIsStarter = true,
    racket = true,
    shoe = '#F4F6F8',
    shoeAccent = null,
    shoesIsStarter = true,
    racketColor = '#1C1F24',
    racketAccent = null,
    racketBrand = 'basic',
  } = {}) {
    this.root = new Group();
    this.racketColor = racketColor;
    this.racketAccent = racketAccent || color;
    this.racketBrand = racketBrand || 'basic';

    const kitKey = shirtKit || (SIGNATURE_KITS[shirtPattern] ? shirtPattern : null);
    const sig = kitKey ? SIGNATURE_KITS[kitKey] : null;

    // Coordinate matching shorts/shoes automatically if player wears a signature kit with starter shorts/shoes
    const resolvedShorts = sig && shortsIsStarter ? sig.shorts : shorts;
    const resolvedShortsAccent = sig && shortsIsStarter ? sig.shortsAccent : (shortsAccent || shirtAccent || color);
    const resolvedShortsBrand = sig && shortsIsStarter ? sig.brand : (shortsBrand || shirtBrand);
    const resolvedShoe = sig && shoesIsStarter ? sig.shoe : shoe;
    const resolvedShoeAccent = sig && shoesIsStarter ? sig.shoeAccent : (shoeAccent || color);
    const bandColor = sig ? sig.headband : color;
    const wristColor = sig ? sig.wristband : (shirtAccent || color);

    const shirtColor = shirt || color;
    const jerseyTex = createJerseyTexture({
      name,
      brand: shirtBrand,
      color: shirtColor,
      accent: shirtAccent || '#FFFFFF',
      accent2: shirtAccent2,
      pattern: shirtPattern,
      kit: kitKey,
    });
    const sleeveTex = createSleeveTexture({
      brand: shirtBrand,
      color: shirtColor,
      accent: shirtAccent || '#FFFFFF',
      accent2: shirtAccent2,
      pattern: shirtPattern,
      kit: kitKey,
    });
    const shortsTex = createShortsTexture({
      brand: resolvedShortsBrand,
      color: resolvedShorts,
      accent: resolvedShortsAccent,
      pattern: shortsPattern,
      kit: sig && shortsIsStarter ? kitKey : null,
    });

    const torsoM = new MeshStandardMaterial({ map: jerseyTex, roughness: 0.56, metalness: 0.04 });
    const sleeveM = new MeshStandardMaterial({ map: sleeveTex, roughness: 0.56, metalness: 0.04 });
    const shortsM = new MeshStandardMaterial({ map: shortsTex, roughness: 0.72 });
    const skinM = new MeshStandardMaterial({ color: skin, roughness: 0.62 });
    const hairM = new MeshStandardMaterial({ color: hair, roughness: 0.88 });
    const sockM = new MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.88 });
    const shoeM = new MeshStandardMaterial({ color: resolvedShoe, roughness: 0.44 });
    const soleM = new MeshStandardMaterial({ color: '#8C5A2B', roughness: 0.65 }); // classic gum rubber court outsole
    const shoeAccM = new MeshStandardMaterial({ color: resolvedShoeAccent, roughness: 0.4 });
    const bandM = new MeshStandardMaterial({ color: bandColor, roughness: 0.52 });
    const wristM = new MeshStandardMaterial({ color: wristColor, roughness: 0.52 });
    const braceM = new MeshStandardMaterial({ color: '#18181B', roughness: 0.75 });

    const cast = (m) => {
      m.castShadow = true;
      return m;
    };

    // ---- 1. HIPS (Root of lower & upper body hierarchy) ----
    this.hips = new Group();
    this.hips.position.y = WAIST;
    this.root.add(this.hips);
    // Keep alias `pelvis` for any external readers
    this.pelvis = this.hips;

    const pelvisMesh = cast(new Mesh(makeLathe([
      [0.148, -0.135],
      [0.158, -0.055],
      [0.149, 0.045],
      [0.142, 0.075],
    ], 22), shortsM));
    pelvisMesh.scale.set(0.76, 1, 1.08);
    this.hips.add(pelvisMesh);

    // ---- 2. SPINE -> CHEST (Torso) ----
    this.spine = new Group();
    this.spine.position.y = 0.045;
    this.hips.add(this.spine);

    this.chest = new Group();
    this.spine.add(this.chest);
    // Keep alias `torso`
    this.torso = this.chest;

    const torsoMesh = cast(new Mesh(makeTorsoGeo(), torsoM));
    this.chest.add(torsoMesh);

    // ---- 3. NECK -> HEAD ----
    this.neck = new Group();
    this.neck.position.set(0, 0.465, 0);
    this.chest.add(this.neck);

    const neckMesh = cast(new Mesh(new CylinderGeometry(0.046, 0.056, 0.095, 14), skinM));
    neckMesh.position.y = 0.036;
    this.neck.add(neckMesh);

    this.head = new Group();
    this.head.position.set(0, 0.072, 0);
    this.neck.add(this.head);
    buildHeadFeatures(this.head, skinM, hairM, bandM);

    // ---- 4. ARMS: Shoulder -> UpperArm -> Forearm -> Wrist -> Racket ----
    const makeArm = (side, withRacket) => {
      const shoulder = new Group();
      shoulder.position.copy(side > 0 ? SHOULDER_R : SHOULDER_L);
      this.chest.add(shoulder);

      const upperArm = new Group();
      shoulder.add(upperArm);
      upperArm.add(cast(new Mesh(makeUpperArmGeo(ARM_U), skinM)));
      const sleeve = cast(new Mesh(makeSleeveGeo(), sleeveM));
      upperArm.add(sleeve);

      const forearm = new Group();
      forearm.position.set(0, -ARM_U, 0);
      upperArm.add(forearm);
      forearm.add(cast(new Mesh(makeForearmGeo(ARM_F), skinM)));

      if (withRacket) {
        const wristband = new Mesh(new CylinderGeometry(0.0305, 0.0285, 0.055, 14), wristM);
        wristband.position.y = -ARM_F + 0.045;
        forearm.add(wristband);
      }

      const wrist = new Group();
      wrist.position.set(0, -ARM_F, 0);
      forearm.add(wrist);

      // Sculpted athletic hand (palm + fingers instead of a raw ball)
      const palm = cast(new Mesh(new SphereGeometry(0.034, 12, 10), skinM));
      palm.scale.set(0.85, 1.18, 0.65);
      palm.position.y = -0.024;
      wrist.add(palm);

      let racketObj = null;
      if (withRacket) {
        const racketPivot = new Group();
        racketPivot.position.set(0, -0.028, 0);
        wrist.add(racketPivot);
        racketObj = buildProRacket(this.racketColor, this.racketAccent, this.racketBrand);
        racketPivot.add(racketObj.group);
        return { shoulder, upperArm, forearm, wrist, racketPivot, ...racketObj };
      }
      return { shoulder, upperArm, forearm, wrist };
    };

    this.armR = makeArm(1, racket);
    this.armL = makeArm(-1, false);

    // ---- 5. LEGS: Hip -> Thigh -> Shin -> Foot ----
    const makeLeg = (side) => {
      const hip = new Group();
      hip.position.copy(side > 0 ? HIP_OFFSET_R : HIP_OFFSET_L);
      this.hips.add(hip);

      const thigh = new Group();
      hip.add(thigh);
      thigh.add(cast(new Mesh(makeThighGeo(THIGH), skinM)));
      const shortsLeg = cast(new Mesh(makeShortsLegGeo(), shortsM));
      thigh.add(shortsLeg);

      const shin = new Group();
      shin.position.set(0, -THIGH, 0);
      thigh.add(shin);
      shin.add(cast(new Mesh(makeShinGeo(SHIN), skinM)));

      // Athletic knee compression sleeve on non-dominant left knee for Hỏa Long / Xích Long kits
      if (side < 0 && sig?.kneeBrace) {
        const brace = new Mesh(new CylinderGeometry(0.055, 0.051, 0.115, 14), braceM);
        brace.position.y = -0.025;
        shin.add(brace);
      }

      // Ribbed badminton crew sock
      const sock = new Mesh(new CylinderGeometry(0.044, 0.036, 0.145, 14), sockM);
      sock.position.y = -SHIN + 0.085;
      shin.add(sock);
      const sockRing = new Mesh(new CylinderGeometry(0.045, 0.0445, 0.014, 14), shoeAccM);
      sockRing.position.y = -SHIN + 0.142;
      shin.add(sockRing);

      const foot = new Group();
      foot.position.set(0, -SHIN, 0);
      shin.add(foot);
      foot.add(buildBadmintonShoe(shoeM, soleM, shoeAccM, sockM));

      return { hip, thigh, shin, foot };
    };

    this.legR = makeLeg(1);
    this.legL = makeLeg(-1);

    // ---- 6. SMASH MOTION TRAIL (lives in root space so it arcs cleanly around athlete) ----
    this.trail = racket ? new RacketTrail(sig?.trailColor || this.racketAccent) : null;
    if (this.trail) this.root.add(this.trail.mesh);

    // ---- 7. ANIMATION STATE MACHINE STATE ----
    this.state = 'READY';
    this.clock = 0;
    this.cur = null;
    this.tgt = this.blankPose();
    this.cHand = READY.hand.clone();
    this.cDir = READY.dir.clone();
    this.hasContact = false;
    this.cDist = 0;
    this.cLx = 1;
    this.cLz = 0;
    this.cBackhand = false;
  }

  blankPose() {
    return {
      state: 'READY',
      hand: READY.hand.clone(),
      dir: READY.dir.clone(),
      handL: READY.handL.clone(),
      hipYaw: 0,
      spineYaw: 0,
      yaw: 0, // legacy compatibility alias (combined yaw if set directly by umpire/external)
      lean: READY.lean,
      side: 0,
      pelvisH: WAIST - 0.045,
      offX: 0,
      offZ: 0,
      headUp: 0,
      headYaw: 0,
      wristSnap: 0,
      trail: 0,
      backhand: false,
      breath: 0,
      footR: new Vector3(0.11, 0, 0.21),
      footL: new Vector3(-0.13, 0, -0.21),
      footPitchR: 0,
      footPitchL: 0,
      kneeX: 0,
      kneeZ: 0,
    };
  }

  // Smooth exponential damping + state transition interpolation
  blend(dt, fast = false) {
    const T = this.tgt;
    this.state = T.state || 'READY';
    if (!this.cur) {
      this.cur = this.blankPose();
      Object.assign(this.cur, {
        ...T,
        hand: T.hand.clone(),
        dir: T.dir.clone(),
        handL: T.handL.clone(),
        footR: T.footR.clone(),
        footL: T.footL.clone(),
      });
      return;
    }
    const C = this.cur;
    const ka = damp(dt, fast ? 42 : 13);
    const kb = damp(dt, fast ? 24 : 14);
    const kf = damp(dt, fast ? 28 : 18);

    C.hand.lerp(T.hand, ka);
    C.dir.lerp(T.dir, ka).normalize();
    C.handL.lerp(T.handL, ka);
    C.hipYaw = lerp(C.hipYaw, T.hipYaw, kb);
    C.spineYaw = lerp(C.spineYaw, T.spineYaw, ka);
    C.yaw = lerp(C.yaw, T.yaw, kb);
    C.lean = lerp(C.lean, T.lean, kb);
    C.side = lerp(C.side, T.side, kb);
    C.pelvisH = lerp(C.pelvisH, T.pelvisH, kb);
    C.offX = lerp(C.offX, T.offX, kb);
    C.offZ = lerp(C.offZ, T.offZ, kb);
    C.headUp = lerp(C.headUp, T.headUp, kb);
    C.headYaw = lerp(C.headYaw, T.headYaw, kb);
    C.wristSnap = lerp(C.wristSnap, T.wristSnap, ka);
    C.trail = lerp(C.trail, T.trail, damp(dt, 28));
    C.breath = lerp(C.breath, T.breath, damp(dt, 10));
    C.backhand = T.backhand;
    C.kneeX = lerp(C.kneeX, T.kneeX, kb);
    C.kneeZ = lerp(C.kneeZ, T.kneeZ, kb);
    C.footR.lerp(T.footR, kf);
    C.footL.lerp(T.footL, kf);
    C.footPitchR = lerp(C.footPitchR, T.footPitchR, kf);
    C.footPitchL = lerp(C.footPitchL, T.footPitchL, kf);
  }

  // Apply blended pose to the TRUE hierarchical joint tree with smooth quaternion slerp
  apply(dt = 0.016, fast = false) {
    const c = this.cur;
    const qs = damp(dt, fast ? 45 : 22);

    // 1. HIPS position & independent hip twist
    const totalHipYaw = c.hipYaw + c.yaw * 0.4;
    const totalSpineYaw = c.spineYaw + c.yaw * 0.6;
    this.hips.position.set(c.offX, c.pelvisH, c.offZ);
    eTmp.set(0, totalHipYaw, 0, 'YXZ');
    qTarget.setFromEuler(eTmp);
    this.hips.quaternion.slerp(qTarget, qs);

    // 2. SPINE -> CHEST (independent torso coil, forward lean, lateral tilt, subtle breathing lift)
    this.spine.position.y = 0.045 + c.breath * 0.006;
    eTmp.set(c.side, totalSpineYaw, -c.lean, 'YZX');
    qTarget.setFromEuler(eTmp);
    this.spine.quaternion.slerp(qTarget, qs);
    const chestScale = 1 + c.breath * 0.014;
    this.chest.scale.set(chestScale, 1, 1 + c.breath * 0.008);

    // 3. NECK -> HEAD tracking
    eTmp.set(0, c.headYaw, c.headUp, 'YXZ');
    qTarget.setFromEuler(eTmp);
    this.head.quaternion.slerp(qTarget, qs);

    // 4. RIGHT ARM (Hierarchical IK in chest space: shoulderR -> upperArmR -> forearmR -> wristR)
    const hiR = smooth(clamp((c.hand.y - 0.28) / 0.36, 0, 1));
    if (c.backhand) {
      POLE.copy(POLE_R_BACKHAND);
    } else {
      POLE.lerpVectors(POLE_R_LOW, POLE_R_HIGH, hiR);
    }
    solveIK(SHOULDER_R, c.hand, ARM_U, ARM_F, POLE, MID, END);
    tD.subVectors(MID, SHOULDER_R).normalize();
    basisQuat(tD, POLE, qUpper);
    this.armR.upperArm.quaternion.slerp(qUpper, qs);

    // Forearm local rotation relative to upperArm
    qUpperInv.copy(this.armR.upperArm.quaternion).invert();
    tE.subVectors(END, MID).normalize().applyQuaternion(qUpperInv);
    qLower.setFromUnitVectors(DOWN, tE);
    this.armR.forearm.quaternion.slerp(qLower, qs);

    // Wrist & Racket orientation (including realistic wrist cocking & smash snap!)
    qChain.copy(this.armR.upperArm.quaternion).multiply(this.armR.forearm.quaternion);
    qChainInv.copy(qChain).invert();
    basisQuat(c.dir, FWD, qWorld);
    if (Math.abs(c.wristSnap) > 0.001) {
      // Snap rotates racket face sharply forward/down in racket plane
      eTmp.set(0, c.backhand ? c.wristSnap * 0.4 : 0, -c.wristSnap * 0.65, 'XYZ');
      qTmp.setFromEuler(eTmp);
      qWorld.multiply(qTmp);
    }
    qTarget.copy(qChainInv).multiply(qWorld);
    this.armR.wrist.quaternion.slerp(qTarget, qs);

    // 5. LEFT ARM (Hierarchical IK in chest space: shoulderL -> upperArmL -> forearmL)
    const hiL = smooth(clamp((c.handL.y - 0.28) / 0.36, 0, 1));
    POLE.lerpVectors(POLE_L_LOW, POLE_L_HIGH, hiL);
    solveIK(SHOULDER_L, c.handL, ARM_U, ARM_F, POLE, MID, END);
    tD.subVectors(MID, SHOULDER_L).normalize();
    basisQuat(tD, POLE, qUpper);
    this.armL.upperArm.quaternion.slerp(qUpper, qs);

    qUpperInv.copy(this.armL.upperArm.quaternion).invert();
    tE.subVectors(END, MID).normalize().applyQuaternion(qUpperInv);
    qLower.setFromUnitVectors(DOWN, tE);
    this.armL.forearm.quaternion.slerp(qLower, qs);

    // 6. LEGS (Hierarchical IK in hips space: hip -> thigh -> shin -> foot)
    // Convert root-space foot target into hips local space so hips yaw/height moves legs cleanly!
    const hipsQuatInv = qChainInv.copy(this.hips.quaternion).invert();
    for (const [leg, footRoot, footPitch, hipOff, s] of [
      [this.legR, c.footR, c.footPitchR, HIP_OFFSET_R, 1],
      [this.legL, c.footL, c.footPitchL, HIP_OFFSET_L, -1],
    ]) {
      // Ankle target in hips-local space
      tA.set(footRoot.x - c.offX, footRoot.y + ANKLE - c.pelvisH, footRoot.z - c.offZ).applyQuaternion(hipsQuatInv);
      POLE.set(1 + c.kneeX, 0.05, 0.24 * s + c.kneeZ).applyQuaternion(hipsQuatInv);
      solveIK(hipOff, tA, THIGH, SHIN, POLE, MID, END);

      tD.subVectors(MID, hipOff).normalize();
      basisQuat(tD, POLE, qUpper);
      leg.thigh.quaternion.slerp(qUpper, qs);

      qUpperInv.copy(leg.thigh.quaternion).invert();
      tE.subVectors(END, MID).normalize().applyQuaternion(qUpperInv);
      qLower.setFromUnitVectors(DOWN, tE);
      leg.shin.quaternion.slerp(qLower, qs);

      // Keep court shoe flat on ground (or angled during lunge/jump toe-off)
      qChain.copy(this.hips.quaternion).multiply(leg.thigh.quaternion).multiply(leg.shin.quaternion);
      qChain.invert();
      eTmp.set(0, s * 0.1, footPitch, 'YXZ');
      qWorld.setFromEuler(eTmp);
      qTarget.copy(qChain).multiply(qWorld);
      leg.foot.quaternion.slerp(qTarget, qs);
    }

    // 7. Update Smash Motion Trail Ribbon in athlete root space
    if (this.trail && this.armR.tipInner) {
      this.root.updateMatrixWorld(true);
      this.armR.tipInner.getWorldPosition(tA);
      this.armR.tipOuter.getWorldPosition(tB);
      this.root.worldToLocal(tA);
      this.root.worldToLocal(tB);
      this.trail.push(tA, tB, c.trail);
    }
  }

  // ---- Real-Time Badminton State Machine Driver (called by Renderer3D each frame) ----
  updateMatchPose(p, sh, engine, isFrame, dt, time) {
    this.clock += dt;
    const dir = p.dir;
    this.root.position.set(p.x, p.y, p.z ?? 0);
    this.root.rotation.y = dir > 0 ? 0 : Math.PI;

    const lvx = p.vx * dir;
    const lvz = (p.vz || 0) * dir;
    const speed = Math.hypot(lvx, lvz);
    const air = p.y > 0.03;
    const shActive = sh.active || engine.phase === 'serve';
    const slx = (sh.x - p.x) * dir;
    const slz = ((sh.z ?? 0) - (p.z ?? 0)) * dir;
    const sly = sh.y - p.y;

    const T = this.tgt;
    const sw = p.swing;
    const serving = !isFrame && engine.phase === 'serve' && engine.score.server === p.idx && !sw;
    const receiving = !isFrame && engine.phase === 'serve' && engine.score.server !== p.idx;

    // Breathing + subtle ready-stance rhythm bounce
    const breath = Math.sin(this.clock * 2.4);
    const bounce = speed < 0.3 && !air && !sw ? Math.abs(Math.sin(this.clock * 3.4)) : 0;

    // Reset defaults to READY STANCE (low center of gravity, knees bent, racket poised in front)
    T.state = speed > 0.35 ? 'RUN' : 'READY';
    T.hand.copy(READY.hand);
    T.hand.y += breath * 0.014 + bounce * 0.008;
    T.dir.copy(READY.dir);
    T.handL.copy(READY.handL);
    T.handL.y += breath * 0.01;
    T.breath = breath;
    T.wristSnap = 0;
    T.trail = 0;
    T.backhand = false;
    T.yaw = 0;

    const trackYaw = shActive ? clamp(-Math.atan2(slz, Math.max(0.6, slx)), -0.7, 0.7) * 0.45 : 0;
    let hipYaw = READY.hipYaw + trackYaw * 0.45;
    let spineYaw = READY.spineYaw + trackYaw * 0.55;
    let lean = READY.lean + (receiving ? 0.06 : 0);
    let side = 0;
    let pelvisH = WAIST - 0.055 - (receiving ? 0.05 : 0) - bounce * 0.014;
    let lunge = 0;
    let headUp = shActive ? clamp(Math.atan2(sly - 1.62, Math.max(0.4, Math.hypot(slx, slz))) * 0.85, -0.45, 0.78) : 0;

    if (receiving) {
      T.hand.set(0.32, 0.44, 0.28);
      T.dir.set(0.36, 0.90, 0.16).normalize();
    }

    // ---- Swing State Transitions: SMASH / CLEAR / BACKHAND / LUNGE-UNDER ----
    if (sw) {
      const under = sw.style === 'under';
      const isPower = sw.kind === 'power' || sw.attack;
      if (sw.t <= P.sweet + 0.014 || !this.hasContact) {
        // Detect backhand when shuttle is clearly on the athlete's left (-Z) side
        this.cBackhand = shActive && slz < -0.16 && (!under || slz < -0.24);
        const contactYaw = this.cBackhand ? 0.42 : under ? 0.08 : 0.26;
        this.computeContact(slx, sly - WAIST, slz, under, this.cBackhand, shActive, contactYaw);
        this.hasContact = true;
      }

      const backhand = this.cBackhand;
      let keys;
      if (backhand) {
        T.state = 'BACKHAND';
        keys = BACKHAND_KEYS;
      } else if (under) {
        T.state = 'LUNGE';
        keys = UNDER_KEYS;
      } else if (isPower) {
        T.state = 'SMASH';
        keys = SMASH_KEYS;
      } else {
        T.state = 'CLEAR';
        keys = CLEAR_KEYS;
      }

      sampleSwing(keys, sw.t, this.cHand, this.cDir, T);
      hipYaw = T.hipYaw + trackYaw * 0.25;
      spineYaw = T.spineYaw + trackYaw * 0.25;
      lean = T.lean;
      T.backhand = backhand;
      if (sw.kind === 'soft') {
        hipYaw *= 0.65;
        spineYaw *= 0.65;
        T.trail *= 0.25;
      }

      // Dynamic forehand/backhand lunge extension when reaching for low/wide shuttle
      if (under || (backhand && this.cDist > 0.65)) {
        const env = sw.t < P.sweet ? sw.t / Math.max(0.01, P.sweet) : sw.t < 0.24 ? 1 : 1 - (sw.t - 0.24) / 0.08;
        lunge = clamp((this.cDist - 0.45) / 0.62, 0, 1) * clamp(env, 0, 1);
      }
    } else {
      this.hasContact = false;
      this.cBackhand = false;
      if (serving) {
        T.state = 'SERVE';
        T.hand.set(-0.14, 0.05, 0.36);
        T.dir.set(-0.5, -0.5, 0.7).normalize();
        hipYaw = -0.16;
        spineYaw = -0.18;
        tD.set(slx, sly - WAIST + 0.05, slz).applyAxisAngle(UP, -(hipYaw + spineYaw));
        T.handL.copy(tD);
        headUp = -0.25;
      } else if (p.celebrate > 0) {
        T.state = 'CELEBRATE';
        T.hand.set(0.08, 0.92, 0.24);
        T.dir.set(0.1, 0.99, 0.1).normalize();
        T.handL.set(0.24, 0.34 + 0.16 * Math.abs(Math.sin(time * 11)), -0.24);
        lean = -0.05;
        hipYaw = 0;
        spineYaw = 0;
        headUp = 0.28;
      } else if (p.slump > 0) {
        T.state = 'SLUMP';
        T.hand.set(0.06, -0.32, 0.26);
        T.dir.set(0.15, -0.95, 0.25).normalize();
        T.handL.set(0.06, -0.32, -0.26);
        lean = 0.42;
        headUp = -0.55;
        hipYaw = 0;
        spineYaw = 0;
      }
    }

    // ---- Lower Body Footwork, Deep 90-Degree Lunge, & Jump Smash Leg Tuck ----
    const phi = (p.run || 0) * 1.7;
    const mv = speed > 0.25;
    const ux = mv ? lvx / speed : 0;
    const uz = mv ? lvz / speed : 0;
    const A = Math.min(0.35, speed * 0.075);
    const H = Math.min(0.15, speed * 0.035);
    const s1 = Math.sin(phi);
    const c1 = Math.cos(phi);

    T.footPitchR = 0;
    T.footPitchL = 0;

    if (serving) {
      T.footR.set(-0.18, 0, 0.18);
      T.footL.set(0.22, 0, -0.10);
    } else {
      T.footR.set(0.11 + ux * A * s1, Math.max(0, c1) * H, 0.22 + uz * A * s1);
      T.footL.set(-0.13 - ux * A * s1, Math.max(0, -c1) * H, -0.22 - uz * A * s1);
      if (mv) {
        T.footPitchR = c1 > 0 ? -0.22 * c1 : 0;
        T.footPitchL = c1 < 0 ? 0.22 * c1 : 0;
      }
    }

    pelvisH -= 0.038 * Math.abs(s1) * Math.min(1, speed / 2);
    lean += clamp(lvx * 0.036, -0.12, 0.17);
    side += clamp(lvz * 0.032, -0.15, 0.15);
    T.kneeX = 0;
    T.kneeZ = 0;
    T.offX = 0;
    T.offZ = 0;

    // Deep Athletic Lunge (~90° front knee bend, trailing rear leg, rear balance arm!)
    if (lunge > 0.01) {
      const lx = this.cLx;
      const lz = this.cLz;
      T.footR.x += lx * 0.88 * lunge;
      T.footR.z += lz * 0.78 * lunge;
      T.footR.y = 0;
      T.footL.x -= lx * 0.34 * lunge;
      T.footL.z -= lz * 0.22 * lunge;
      T.footPitchR = 0.08 * lunge; // heel-first lunge plant
      T.footPitchL = -0.45 * lunge; // trailing rear toe drag
      pelvisH -= 0.29 * lunge;
      lean += 0.36 * lunge * Math.max(0.25, lx);
      side += lz * 0.28 * lunge;
      T.offX = lx * 0.28 * lunge;
      T.offZ = lz * 0.22 * lunge;
      T.kneeX = lx * 1.15 * lunge;
      T.kneeZ = lz * 1.15 * lunge;
      // Counterweight left arm swings cleanly behind body
      T.handL.lerp(tE.set(-0.36, 0.16, -0.36), lunge * 0.85);
    }

    // Jump Smash airborne biomechanics (explosive scissor-kick & knee tuck!)
    if (air) {
      T.footR.y = 0.22;
      T.footL.y = 0.16;
      T.footPitchR = -0.48;
      T.footPitchL = -0.38;
      if (sw && sw.style !== 'under') {
        const scissor = smooth(clamp(sw.t / Math.max(0.01, P.sweet), 0, 1));
        T.footR.x = lerp(-0.28, 0.18, scissor);
        T.footL.x = lerp(0.22, -0.26, scissor);
        T.kneeX = -0.25;
      }
    }

    T.hipYaw = hipYaw;
    T.spineYaw = spineYaw;
    T.lean = lean;
    T.side = side;
    T.pelvisH = pelvisH;
    T.headUp = headUp;
    T.headYaw = shActive ? clamp(-Math.atan2(slz, Math.max(0.3, slx)) - (hipYaw + spineYaw), -0.95, 0.95) * 0.78 : 0;

    this.blend(dt, !!sw);
    this.apply(dt, !!sw);
  }

  computeContact(x, y, z, under, backhand, active, yawAtContact) {
    tD.set(x, y, z).applyAxisAngle(UP, -yawAtContact).sub(SHOULDER_R);
    const d = tD.length();
    if (!active || d > 2.3 || d < 0.05) {
      tD.copy(backhand ? DEF_BACKHAND : under ? DEF_UNDER : DEF_OVER);
    } else {
      tD.divideScalar(d);
    }
    if (!under && !backhand && tD.y < 0.35) {
      tD.y = 0.35;
      tD.normalize();
    }
    if (under) {
      tD.y = clamp(tD.y, -0.85, 0.55);
      tD.normalize();
    }
    if (tD.x < -0.2) {
      tD.x = -0.2;
      tD.normalize();
    }
    this.cDir.copy(tD);
    this.cHand.copy(SHOULDER_R).addScaledVector(tD, 0.51);
    const hd = Math.hypot(x, z);
    this.cDist = active ? hd : 0;
    if (hd > 0.01) {
      this.cLx = x / hd;
      this.cLz = z / hd;
    }
  }

  dispose() {
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
  }
}

// ------------------------------------------------------------------ Stage / Hub / Shop Preview Pose

// Smooth Ready Stance with lifelike breathing, subtle weight-shift micro-bounce, and head scan.
// Optional `pose` lets previews showcase 'ready' | 'smash' | 'lunge' | 'backhand'.
export function stagePose(a, t, dt, pose = 'ready') {
  const T = a.tgt;
  const breath = Math.sin(t * 2.1);
  const bounce = Math.abs(Math.sin(t * 2.9));
  T.breath = breath;
  T.yaw = 0;
  T.wristSnap = 0;
  T.trail = 0;
  T.backhand = false;
  T.offX = 0;
  T.offZ = 0;
  T.kneeX = 0;
  T.kneeZ = 0;
  T.footPitchR = 0;
  T.footPitchL = 0;

  if (pose === 'smash') {
    const cycle = (t % 1.4) / 1.4;
    const swT = cycle * P.swingTime;
    sampleSwing(SMASH_KEYS, swT, new Vector3(0.28, 0.88, 0.22), DEF_OVER, T);
    T.pelvisH = WAIST - 0.04 + Math.sin(cycle * Math.PI) * 0.22;
    T.footR.set(-0.18 + cycle * 0.28, Math.sin(cycle * Math.PI) * 0.2, 0.20);
    T.footL.set(0.18 - cycle * 0.28, Math.sin(cycle * Math.PI) * 0.16, -0.20);
    T.headUp = 0.28;
    T.headYaw = 0;
    a.blend(dt, true);
    a.apply(dt, true);
    return;
  }

  if (pose === 'lunge') {
    T.state = 'LUNGE';
    T.hand.set(0.56, 0.06, 0.28);
    T.dir.set(0.84, -0.18, 0.42).normalize();
    T.handL.set(-0.36, 0.18, -0.36);
    T.hipYaw = 0.08;
    T.spineYaw = 0.12;
    T.lean = 0.34;
    T.side = 0.06;
    T.pelvisH = WAIST - 0.30 + breath * 0.008;
    T.offX = 0.22;
    T.offZ = 0.10;
    T.footR.set(0.76, 0, 0.36);
    T.footL.set(-0.36, 0, -0.26);
    T.footPitchL = -0.42;
    T.kneeX = 1.0;
    T.kneeZ = 0.4;
    T.headUp = -0.10;
    T.headYaw = -0.12;
    a.blend(dt, false);
    a.apply(dt, false);
    return;
  }

  if (pose === 'backhand') {
    T.state = 'BACKHAND';
    T.hand.set(0.24, 0.34, -0.26);
    T.dir.set(0.42, 0.48, -0.76).normalize();
    T.handL.set(-0.26, 0.16, -0.32);
    T.hipYaw = 0.36;
    T.spineYaw = 0.42;
    T.lean = 0.18;
    T.side = -0.06;
    T.pelvisH = WAIST - 0.10 + breath * 0.008;
    T.footR.set(0.22, 0, 0.16);
    T.footL.set(-0.18, 0, -0.24);
    T.wristSnap = 0.35;
    T.backhand = true;
    T.headUp = 0.04;
    T.headYaw = -0.45;
    a.blend(dt, false);
    a.apply(dt, false);
    return;
  }

  // Default: Athletic Ready Stance (low center of gravity, knees bent, breathing & subtle bounce)
  T.state = 'READY';
  T.hand.set(0.34, 0.38 + breath * 0.016 + bounce * 0.008, 0.28);
  T.dir.set(0.32, 0.91, 0.22).normalize();
  T.handL.set(0.28, 0.21 + breath * 0.012, -0.28);
  T.hipYaw = -0.08 + Math.sin(t * 0.7) * 0.04;
  T.spineYaw = -0.06 + Math.sin(t * 0.7) * 0.05;
  T.lean = 0.13 + breath * 0.012;
  T.side = Math.sin(t * 1.1) * 0.025;
  T.pelvisH = WAIST - 0.065 - bounce * 0.014 + breath * 0.006;
  T.footR.set(0.12, 0, 0.23);
  T.footL.set(-0.14, 0, -0.23);
  T.headUp = 0.04 + Math.sin(t * 0.9) * 0.04;
  T.headYaw = Math.sin(t * 0.75) * 0.14;
  a.blend(dt, false);
  a.apply(dt, false);
}
