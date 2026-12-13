// Broadcast-style 3D view: camera behind the local player's baseline looking down the court.
// World axes match the physics: x along the court (local player at x < 0), y up, z across
// (screen right). Athletes are procedural and posed every frame with two-bone IK.
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Color,
  Fog,
  HemisphereLight,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  CapsuleGeometry,
  SphereGeometry,
  CylinderGeometry,
  BoxGeometry,
  PlaneGeometry,
  TorusGeometry,
  CircleGeometry,
  RingGeometry,
  CanvasTexture,
  SRGBColorSpace,
  RepeatWrapping,
  Vector3,
  Matrix4,
  InstancedMesh,
  Object3D,
  BufferGeometry,
  BufferAttribute,
  Points,
  PointsMaterial,
  AdditiveBlending,
  DoubleSide,
  ACESFilmicToneMapping,
  PCFSoftShadowMap,
  Sprite,
  SpriteMaterial,
} from 'three';
import { HALF, NET_H, SHORT_SERVICE, DOUBLES_LONG_SERVICE, SINGLES_Z, DOUBLES_Z } from './physics.js';
import { SHOT_INFO } from './shots.js';
import { P } from './engine.js';

const deg = Math.PI / 180;

// Gear colours -> Athlete options (only the ones that are set).
export function gearLook(l) {
  if (!l) return {};
  const o = {};
  if (l.shirt) o.shirt = l.shirt;
  if (l.shirtAccent) o.shirtAccent = l.shirtAccent;
  if (l.shirtBrand) o.shirtBrand = l.shirtBrand;
  if (l.shorts) o.shorts = l.shorts;
  if (l.shoes) o.shoe = l.shoes;
  if (l.shoeAccent) o.shoeAccent = l.shoeAccent;
  if (l.racket) o.racketColor = l.racket;
  if (l.racketAccent) o.racketAccent = l.racketAccent;
  return o;
}

const FONT = '"Bricolage Grotesque", system-ui, sans-serif';
const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const v3 = (x, y, z) => new Vector3(x, y, z);

// ------------------------------------------------------------------ rig helpers

const DOWN = v3(0, -1, 0);
const UP = v3(0, 1, 0);
const FWD = v3(1, 0, 0);
const tA = new Vector3();
const tB = new Vector3();
const tC = new Vector3();
const tD = new Vector3();
const MID = new Vector3();
const END = new Vector3();
const HIP = new Vector3();
const ANK = new Vector3();
const POLE = new Vector3();
const bX = new Vector3();
const bY = new Vector3();
const bZ = new Vector3();
const bM = new Matrix4();

// A limb whose pivot is the joint; the mesh hangs along -Y.
function limb(len, r, mat) {
  const g = new Group();
  const m = new Mesh(new CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 10), mat);
  m.position.y = -len / 2;
  m.castShadow = true;
  g.add(m);
  return g;
}

function point(obj, from, to) {
  obj.position.copy(from);
  tA.subVectors(to, from).normalize();
  obj.quaternion.setFromUnitVectors(DOWN, tA);
}

// Two-bone IK: elbow/knee into mid, the (reach-clamped) end into end.
function ik(S, T, a, b, pole, mid, end) {
  tB.subVectors(T, S);
  let d = tB.length();
  if (d < 1e-5) {
    tB.set(0, -1, 0);
    d = 0.1;
  } else tB.divideScalar(d);
  d = clamp(d, Math.abs(a - b) + 0.02, (a + b) * 0.995);
  end.copy(S).addScaledVector(tB, d);
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  tC.copy(pole).addScaledVector(tB, -pole.dot(tB));
  if (tC.lengthSq() < 1e-6) tC.set(1, 0, 0);
  tC.normalize();
  mid.copy(S).addScaledVector(tB, a * cosA).addScaledVector(tC, a * sinA);
}

// Point the object's -Y along dir with its +Z as close to normalHint as possible.
function orient(obj, dir, normalHint) {
  bY.copy(dir).normalize().negate();
  bZ.copy(normalHint).addScaledVector(bY, -normalHint.dot(bY));
  if (bZ.lengthSq() < 1e-4) bZ.set(0, 0, 1).addScaledVector(bY, -bY.z);
  bZ.normalize();
  bX.crossVectors(bY, bZ);
  bM.makeBasis(bX, bY, bZ);
  obj.quaternion.setFromRotationMatrix(bM);
}

const ARM_U = 0.29;
const ARM_F = 0.27;
const THIGH = 0.45;
const SHIN = 0.45;
const ANKLE = 0.075;
const WAIST = 0.9;
const SHOULDER_R = v3(0, 0.43, 0.19);
const SHOULDER_L = v3(0, 0.43, -0.19);
const POLE_R_LOW = v3(-0.35, -0.6, 0.7);
const POLE_R_HIGH = v3(-0.3, 0.2, 1);
const POLE_L_LOW = v3(-0.35, -0.6, -0.7);
const POLE_L_HIGH = v3(-0.3, 0.2, -1);

// Arm targets are in torso space (x forward, y up, z = racket side), metres from the waist.
const READY = { hand: v3(0.3, 0.3, 0.3), dir: v3(0.35, 0.9, 0.18).normalize(), handL: v3(0.26, 0.2, -0.27), yaw: 0, lean: 0.12 };
const OVER = [
  { t: 0, hand: v3(-0.06, 0.56, 0.33), dir: v3(-0.3, -0.88, 0.36).normalize(), handL: v3(0.3, 0.78, -0.1), yaw: -0.8, lean: -0.1 },
  { t: 0.06, hand: v3(-0.08, 0.64, 0.28), dir: v3(-0.15, -0.97, 0.18).normalize(), handL: v3(0.32, 0.84, -0.08), yaw: -0.6, lean: -0.12 },
  { t: P.sweet, contact: true, handL: v3(0.12, 0.2, -0.3), yaw: 0.15, lean: 0.1 },
  { t: 0.2, hand: v3(0.3, 0.06, -0.16), dir: v3(0.3, -0.8, -0.5).normalize(), handL: v3(0, 0.08, -0.3), yaw: 0.5, lean: 0.25 },
  { t: P.swingTime, ...READY },
];
const UNDER = [
  { t: 0, hand: v3(-0.16, 0.04, 0.4), dir: v3(-0.6, -0.3, 0.74).normalize(), handL: v3(0.22, 0.16, -0.34), yaw: -0.45, lean: 0.15 },
  { t: P.sweet, contact: true, handL: v3(-0.06, 0.2, -0.4), yaw: 0.05, lean: 0.25 },
  { t: 0.21, hand: v3(0.32, 0.55, 0.06), dir: v3(0.4, 0.88, -0.2).normalize(), handL: v3(0, 0.2, -0.35), yaw: 0.3, lean: 0.15 },
  { t: P.swingTime, ...READY },
];
const DEF_OVER = v3(0.3, 0.95, 0.05).normalize();
const DEF_UNDER = v3(0.85, -0.3, 0.35).normalize();

function sampleSwing(keys, t, cHand, cDir, out) {
  let i = 0;
  while (i < keys.length - 2 && t >= keys[i + 1].t) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const u = smooth(clamp((t - k0.t) / (k1.t - k0.t), 0, 1));
  out.hand.lerpVectors(k0.contact ? cHand : k0.hand, k1.contact ? cHand : k1.hand, u);
  out.dir.lerpVectors(k0.contact ? cDir : k0.dir, k1.contact ? cDir : k1.dir, u).normalize();
  out.handL.lerpVectors(k0.handL, k1.handL, u);
  out.yaw = lerp(k0.yaw, k1.yaw, u);
  out.lean = lerp(k0.lean, k1.lean, u);
}

function textTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function numberFor(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 1 + (h % 23);
}

// ------------------------------------------------------------------ athlete

export class Athlete {
  // color = the player's identity colour (headband, wristband, soles); shirt/shorts/shoe/racket*
  // come from the gear they wear.
  constructor({ name = '', color = '#10B981', skin = '#DDA67F', hair = '#1A120D', shirt = null, shirtAccent = null, shirtBrand = null, shorts = '#141B26', racket = true, shoe = '#F4F6F8', shoeAccent = null, racketColor = '#1C1F24', racketAccent = null }) {
    this.root = new Group();
    this.racketColor = racketColor;
    this.racketAccent = racketAccent || color;
    const shirtColor = shirt || color;
    const shirtM = new MeshStandardMaterial({ color: shirtColor, roughness: 0.55 });
    const shirtStripeM = new MeshStandardMaterial({ color: shirtAccent || '#FFFFFF', roughness: 0.5 });
    const skinM = new MeshStandardMaterial({ color: skin, roughness: 0.65 });
    const shortsM = new MeshStandardMaterial({ color: shorts, roughness: 0.75 });
    const sockM = new MeshStandardMaterial({ color: '#F1F3F4', roughness: 0.9 });
    const shoeM = new MeshStandardMaterial({ color: shoe, roughness: 0.45 });
    const soleM = new MeshStandardMaterial({ color: shoeAccent || color, roughness: 0.45 });
    const accentM = new MeshStandardMaterial({ color, roughness: 0.4 });
    const hairM = new MeshStandardMaterial({ color: hair, roughness: 0.95 });
    this.materials = [shirtM, shirtStripeM, skinM, shortsM, sockM, shoeM, soleM, accentM, hairM];
    const cast = (m) => {
      m.castShadow = true;
      return m;
    };

    this.pelvis = new Group();
    this.root.add(this.pelvis);
    const shortsMesh = cast(new Mesh(new CylinderGeometry(0.165, 0.185, 0.26, 16), shortsM));
    shortsMesh.position.y = -0.05;
    shortsMesh.scale.set(0.82, 1, 1.12);
    this.pelvis.add(shortsMesh);

    this.torso = new Group();
    this.torso.rotation.order = 'YZX';
    this.root.add(this.torso);
    const chest = cast(new Mesh(new CapsuleGeometry(0.16, 0.27, 6, 16), shirtM));
    chest.position.y = 0.25;
    chest.scale.set(0.72, 1, 1.18);
    this.torso.add(chest);
    // side panel stripe for a sportswear look
    const stripe = new Mesh(new CapsuleGeometry(0.162, 0.2, 4, 16, 1), shirtStripeM);
    stripe.position.y = 0.2;
    stripe.scale.set(0.2, 1, 1.19);
    this.torso.add(stripe);
    const neck = new Mesh(new CylinderGeometry(0.048, 0.056, 0.12, 10), skinM);
    neck.position.y = 0.52;
    this.torso.add(neck);
    this.head = new Group();
    this.head.position.y = 0.56;
    this.torso.add(this.head);
    const skull = cast(new Mesh(new SphereGeometry(0.1, 18, 14), skinM));
    skull.position.y = 0.1;
    skull.scale.set(1, 1.13, 0.94);
    this.head.add(skull);
    const hairCap = new Mesh(new SphereGeometry(0.107, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hairM);
    hairCap.position.set(-0.014, 0.112, 0);
    hairCap.scale.set(1.03, 1.15, 0.99);
    this.head.add(hairCap);
    const band = new Mesh(new TorusGeometry(0.098, 0.012, 6, 24), accentM);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.14;
    band.scale.set(1.02, 0.95, 1);
    this.head.add(band);
    for (const s of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.011, 6, 6), new MeshBasicMaterial({ color: '#1a1a1a' }));
      eye.position.set(0.092, 0.11, s * 0.035);
      this.head.add(eye);
    }

    // name and number on the back, brand or club mark on the front
    const num = numberFor(name);
    const shirtRgb = new Color(shirtColor);
    const isLightShirt = 0.299 * shirtRgb.r + 0.587 * shirtRgb.g + 0.114 * shirtRgb.b > 0.68;
    const inkOnShirt = isLightShirt ? '#111827' : '#FFFFFF';
    const back = textTexture(256, 160, (g, w) => {
      g.textAlign = 'center';
      g.fillStyle = inkOnShirt;
      let size = 40;
      // Shirts carry the player's name; long names (or "<name> bot") fall back to the last word.
      const bare = name.replace(/\s+bot$/i, '').trim();
      const label = (bare.length > 14 ? bare.split(/\s+/).pop() : bare).toUpperCase().slice(0, 14);
      g.font = `800 ${size}px ${FONT}`;
      while (g.measureText(label).width > w - 16 && size > 18) {
        size -= 2;
        g.font = `800 ${size}px ${FONT}`;
      }
      g.fillText(label, w / 2, 44);
      g.font = `900 92px ${FONT}`;
      g.fillText(String(num), w / 2, 140);
    });
    const backDecal = new Mesh(new PlaneGeometry(0.25, 0.156), new MeshBasicMaterial({ map: back, transparent: true, depthWrite: false }));
    backDecal.position.set(-0.118, 0.28, 0);
    backDecal.rotation.y = -Math.PI / 2;
    this.torso.add(backDecal);
    const front = textTexture(160, 80, (g, w) => {
      g.textAlign = 'center';
      if (shirtBrand === 'yonex') {
        const blue = isLightShirt ? '#0B3D91' : '#FFFFFF';
        const green = '#22C55E';
        g.fillStyle = blue;
        g.beginPath(); g.arc(w / 2 - 12, 18, 5, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(w / 2 - 22, 26); g.lineTo(w / 2 - 4, 26); g.lineTo(w / 2 - 13, 44); g.closePath(); g.fill();
        g.fillStyle = green;
        g.beginPath(); g.arc(w / 2 + 12, 18, 5, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(w / 2 + 4, 26); g.lineTo(w / 2 + 22, 26); g.lineTo(w / 2 + 13, 44); g.closePath(); g.fill();
        g.fillStyle = blue;
        g.font = `italic 900 22px ${FONT}`;
        g.fillText('YONEX', w / 2, 70);
      } else if (shirtBrand === 'lining') {
        const ink = isLightShirt ? '#E60012' : '#FFFFFF';
        g.fillStyle = ink;
        g.beginPath();
        g.moveTo(w / 2 - 34, 38);
        g.bezierCurveTo(w / 2 - 12, 40, w / 2, 30, w / 2 + 12, 16);
        g.bezierCurveTo(w / 2 + 18, 10, w / 2 + 26, 8, w / 2 + 36, 8);
        g.bezierCurveTo(w / 2 + 22, 18, w / 2 + 14, 30, w / 2 + 4, 42);
        g.bezierCurveTo(w / 2 - 8, 50, w / 2 - 24, 50, w / 2 - 34, 38);
        g.fill();
        g.font = `900 20px ${FONT}`;
        g.fillText('LI-NING', w / 2, 70);
      } else if (shirtBrand === 'victor') {
        const ink = isLightShirt ? '#0A2A6B' : '#FFFFFF';
        g.fillStyle = ink;
        g.beginPath();
        g.moveTo(w / 2 - 24, 14); g.lineTo(w / 2 - 11, 14); g.lineTo(w / 2, 38);
        g.lineTo(w / 2 + 11, 14); g.lineTo(w / 2 + 24, 14); g.lineTo(w / 2 + 6, 46);
        g.lineTo(w / 2 - 6, 46); g.closePath(); g.fill();
        g.fillStyle = '#EF4444';
        g.beginPath();
        g.moveTo(w / 2 - 10, 14); g.lineTo(w / 2, 32); g.lineTo(w / 2 + 10, 14);
        g.lineTo(w / 2 + 4, 14); g.lineTo(w / 2, 22); g.lineTo(w / 2 - 4, 14); g.closePath(); g.fill();
        g.fillStyle = ink;
        g.font = `900 20px ${FONT}`;
        g.fillText('VICTOR', w / 2, 70);
      } else {
        g.fillStyle = inkOnShirt;
        g.font = `900 38px ${FONT}`;
        g.fillText('SBC', w / 2, 52);
      }
    });
    const frontDecal = new Mesh(new PlaneGeometry(0.13, 0.065), new MeshBasicMaterial({ map: front, transparent: true, depthWrite: false }));
    frontDecal.position.set(0.118, 0.355, -0.055);
    frontDecal.rotation.y = Math.PI / 2;
    this.torso.add(frontDecal);

    const makeArm = (withRacket) => {
      const up = limb(ARM_U, 0.047, skinM);
      const sleeve = cast(new Mesh(new CylinderGeometry(0.066, 0.06, 0.13, 12), shirtM));
      sleeve.position.y = -0.05;
      up.add(sleeve);
      const fore = limb(ARM_F, 0.04, skinM);
      const hand = new Group();
      hand.add(cast(new Mesh(new SphereGeometry(0.046, 10, 8), skinM)));
      if (withRacket) {
        const wrist = new Mesh(new CylinderGeometry(0.045, 0.045, 0.05, 10), accentM);
        wrist.position.y = 0.06;
        hand.add(wrist);
        hand.add(this.buildRacket(this.racketAccent));
      }
      this.torso.add(up, fore, hand);
      return { up, fore, hand };
    };
    this.armR = makeArm(racket);
    this.armL = makeArm(false);

    const makeLeg = () => {
      const th = limb(THIGH, 0.078, skinM);
      const leg = cast(new Mesh(new CylinderGeometry(0.092, 0.088, 0.22, 12), shortsM));
      leg.position.y = -0.09;
      th.add(leg);
      const sh = limb(SHIN, 0.058, skinM);
      const sock = new Mesh(new CylinderGeometry(0.062, 0.058, 0.15, 10), sockM);
      sock.position.y = -SHIN + 0.09;
      sh.add(sock);
      const foot = new Group();
      const shoe = cast(new Mesh(new BoxGeometry(0.27, 0.085, 0.105), shoeM));
      shoe.position.set(0.055, -0.035, 0);
      foot.add(shoe);
      const sole = new Mesh(new BoxGeometry(0.275, 0.022, 0.11), soleM);
      sole.position.set(0.055, -0.075, 0);
      foot.add(sole);
      this.root.add(th, sh, foot);
      return { th, sh, foot };
    };
    this.legR = makeLeg();
    this.legL = makeLeg();

    this.cur = null;
    this.tgt = this.blankPose();
    this.cHand = READY.hand.clone();
    this.cDir = READY.dir.clone();
    this.hasContact = false;
    this.cDist = 0;
    this.cLx = 1;
    this.cLz = 0;
  }

  buildRacket(color) {
    const r = new Group();
    const frameM = new MeshStandardMaterial({ color: this.racketColor, roughness: 0.3, metalness: 0.4 });
    const gripM = new MeshStandardMaterial({ color: '#F5F5F5', roughness: 0.8 });
    const accM = new MeshStandardMaterial({ color, roughness: 0.3 });
    const grip = new Mesh(new CylinderGeometry(0.015, 0.016, 0.2, 8), gripM);
    grip.position.y = -0.04;
    r.add(grip);
    const shaft = new Mesh(new CylinderGeometry(0.0055, 0.0055, 0.24, 6), frameM);
    shaft.position.y = -0.26;
    r.add(shaft);
    const throat = new Mesh(new CylinderGeometry(0.008, 0.012, 0.05, 6), accM);
    throat.position.y = -0.37;
    r.add(throat);
    const head = new Mesh(new TorusGeometry(0.1, 0.0075, 6, 30), frameM);
    head.position.y = -0.5;
    head.scale.set(1, 1.26, 1);
    head.castShadow = true;
    r.add(head);
    const strings = new Mesh(new CircleGeometry(0.098, 24), new MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.28, side: DoubleSide, depthWrite: false }));
    strings.position.y = -0.5;
    strings.scale.set(1, 1.26, 1);
    r.add(strings);
    return r;
  }

  blankPose() {
    return {
      hand: READY.hand.clone(),
      dir: READY.dir.clone(),
      handL: READY.handL.clone(),
      yaw: 0,
      lean: 0.1,
      side: 0,
      pelvisH: WAIST,
      offX: 0,
      offZ: 0,
      headUp: 0,
      headYaw: 0,
      footR: v3(0.1, 0, 0.21),
      footL: v3(-0.12, 0, -0.21),
      kneeX: 0,
      kneeZ: 0,
    };
  }

  // Ease the current pose toward the target; arms faster while swinging.
  blend(dt, fast) {
    const T = this.tgt;
    if (!this.cur) {
      this.cur = this.blankPose();
      Object.assign(this.cur, { ...T, hand: T.hand.clone(), dir: T.dir.clone(), handL: T.handL.clone(), footR: T.footR.clone(), footL: T.footL.clone() });
      return;
    }
    const C = this.cur;
    const ka = 1 - Math.exp(-dt * (fast ? 55 : 13));
    const kb = 1 - Math.exp(-dt * 16);
    C.hand.lerp(T.hand, ka);
    C.dir.lerp(T.dir, ka).normalize();
    C.handL.lerp(T.handL, ka);
    C.yaw = lerp(C.yaw, T.yaw, ka);
    C.lean = lerp(C.lean, T.lean, kb);
    C.side = lerp(C.side, T.side, kb);
    C.pelvisH = lerp(C.pelvisH, T.pelvisH, kb);
    C.offX = lerp(C.offX, T.offX, kb);
    C.offZ = lerp(C.offZ, T.offZ, kb);
    C.headUp = lerp(C.headUp, T.headUp, kb);
    C.headYaw = lerp(C.headYaw, T.headYaw, kb);
    C.kneeX = T.kneeX;
    C.kneeZ = T.kneeZ;
    C.footR.copy(T.footR);
    C.footL.copy(T.footL);
  }

  apply() {
    const c = this.cur;
    this.pelvis.position.set(c.offX, c.pelvisH, c.offZ);
    this.pelvis.rotation.y = c.yaw * 0.4;
    this.torso.position.set(c.offX, c.pelvisH + 0.03, c.offZ);
    this.torso.rotation.set(c.side, c.yaw, -c.lean);
    this.head.rotation.set(0, c.headYaw, c.headUp);

    const hiR = smooth(clamp((c.hand.y - 0.3) / 0.35, 0, 1));
    POLE.lerpVectors(POLE_R_LOW, POLE_R_HIGH, hiR);
    ik(SHOULDER_R, c.hand, ARM_U, ARM_F, POLE, MID, END);
    point(this.armR.up, SHOULDER_R, MID);
    point(this.armR.fore, MID, END);
    this.armR.hand.position.copy(END);
    orient(this.armR.hand, c.dir, FWD);

    const hiL = smooth(clamp((c.handL.y - 0.3) / 0.35, 0, 1));
    POLE.lerpVectors(POLE_L_LOW, POLE_L_HIGH, hiL);
    ik(SHOULDER_L, c.handL, ARM_U, ARM_F, POLE, MID, END);
    point(this.armL.up, SHOULDER_L, MID);
    point(this.armL.fore, MID, END);
    this.armL.hand.position.copy(END);

    const py = c.yaw * 0.4;
    for (const [leg, foot, s] of [
      [this.legR, c.footR, 1],
      [this.legL, c.footL, -1],
    ]) {
      HIP.set(c.offX + Math.sin(py) * 0.1 * s, c.pelvisH - 0.08, c.offZ + Math.cos(py) * 0.1 * s);
      ANK.set(foot.x, foot.y + ANKLE, foot.z);
      POLE.set(1 + c.kneeX, 0, 0.2 * s + c.kneeZ);
      ik(HIP, ANK, THIGH, SHIN, POLE, MID, END);
      point(leg.th, HIP, MID);
      point(leg.sh, MID, END);
      leg.foot.position.copy(END);
      leg.foot.rotation.set(0, foot.y > 0.04 ? 0 : 0, foot.y > 0.04 ? -0.35 : 0);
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

// Idle "ready" pose for preview stages (shop, versus screen); t is seconds for a slight breathing sway.
export function stagePose(a, t, dt) {
  const T = a.tgt;
  const b = Math.sin(t * 1.6);
  T.hand.set(0.3, 0.42 + b * 0.015, 0.3);
  T.dir.set(0.3, 0.92, 0.2).normalize();
  T.handL.set(0.26, 0.2 + b * 0.01, -0.27);
  T.lean = 0.1;
  T.pelvisH = WAIST - 0.03 + b * 0.008;
  T.footR.set(0.1, 0, 0.21);
  T.footL.set(-0.12, 0, -0.21);
  T.headYaw = Math.sin(t * 0.7) * 0.12;
  a.blend(dt, false);
  a.apply();
}

// ------------------------------------------------------------------ renderer

export class Renderer3D {
  constructor(container) {
    this.container = container;
    const dprCap = isMobile ? 1.5 : 2;
    this.dprCap = dprCap;
    this.gl = new WebGLRenderer({ antialias: !isMobile || (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = SRGBColorSpace;
    this.gl.toneMapping = ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFSoftShadowMap;
    this.gl.domElement.style.cssText = 'position:absolute;inset:0;display:block;';
    container.appendChild(this.gl.domElement);
    this.overlay = document.createElement('canvas');
    this.overlay.style.cssText = 'position:absolute;inset:0;display:block;pointer-events:none;';
    container.appendChild(this.overlay);
    this.ctx = this.overlay.getContext('2d');

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(50, 1, 0.1, 120);
    this.camPos = v3(-HALF - 4.6, 4.9, 0);
    this.camLook = v3(1.2, 0, 0);
    this.camZ = 0;
    this.w = 1;
    this.h = 1;
    this.time = 0;
    this.hitStop = 0;
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '255,255,255';
    this.excite = 0.1;
    this.crowdWave = 0;
    this.texts = [];
    this.names = ['Bạn', 'Đối thủ'];
    this.colors = ['#10B981', '#FF7A45'];
    this.courts = null;
    this.serveSide = null;
    this.landMark = null;
    this.prevReplay = false;

    this.buildScene();
    this.athletes = [];
    this.setPlayers(this.names, this.colors);
  }

  // looks[i] (optional): { shirt, shorts, shoes, racket, racketAccent } colours from equipped gear
  setPlayers(names, colors, looks) {
    this.names = names;
    if (colors) this.colors = colors;
    if (looks) this.looks = looks;
    const L = this.looks || [];
    for (const a of this.athletes) {
      this.scene.remove(a.root);
      a.dispose();
    }
    this.athletes = [
      new Athlete({ name: names[0], color: this.colors[0], skin: '#E2AE88', hair: '#18110C', ...gearLook(L[0]) }),
      new Athlete({ name: names[1], color: this.colors[1], skin: '#D29C74', hair: '#2B1B12', shorts: '#F2F2F2', shoe: '#1E2430', ...gearLook(L[1]) }),
    ];
    for (const a of this.athletes) this.scene.add(a.root);
    for (const r of this.playerRings || []) r.material.color.set(this.colors[this.playerRings.indexOf(r)]);
  }

  resize(w, h, dpr) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    const pr = Math.min(dpr, this.dprCap);
    this.gl.setPixelRatio(pr);
    this.gl.setSize(this.w, this.h, false);
    this.gl.domElement.style.width = `${this.w}px`;
    this.gl.domElement.style.height = `${this.h}px`;
    this.dpr = Math.min(dpr, 2);
    this.overlay.width = Math.round(this.w * this.dpr);
    this.overlay.height = Math.round(this.h * this.dpr);
    this.overlay.style.width = `${this.w}px`;
    this.overlay.style.height = `${this.h}px`;
    this.camera.aspect = this.w / this.h;
    // 0 on a landscape screen, 1 on a tall phone in portrait: back the camera off and widen it.
    this.portraitK = clamp((1.35 - this.camera.aspect) / 0.85, 0, 1);
    this.minFov = lerp(44, 62, this.portraitK);
    this.camera.fov = this.camFov || this.minFov;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      }
    });
    this.ledTex?.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
    this.gl.domElement.remove();
    this.overlay.remove();
  }

  // ------------------------------------------------------------------ scenery

  buildScene() {
    const S = this.scene;
    S.background = new Color('#08101C');
    S.fog = new Fog('#08101C', 26, 52);

    S.add(new HemisphereLight('#E8EEFF', '#1A2A24', 1.15));
    const sun = new DirectionalLight('#FFFFFF', 2.1);
    sun.position.set(-5, 15, 5);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    const sm = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 7, bottom: -7, near: 2, far: 35 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    S.add(sun, sun.target);
    const fill = new DirectionalLight('#9FC6FF', 0.45);
    fill.position.set(8, 6, -6);
    S.add(fill);

    // arena floor
    const floorTex = textTexture(512, 512, (g, w, h) => {
      g.fillStyle = '#1A2B3F';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 64; i++) {
        g.fillStyle = `rgba(255,255,255,${0.012 + Math.random() * 0.02})`;
        g.fillRect(0, i * 8, w, 1);
      }
    });
    floorTex.wrapS = floorTex.wrapT = RepeatWrapping;
    floorTex.repeat.set(8, 6);
    const floor = new Mesh(new PlaneGeometry(90, 60), new MeshStandardMaterial({ map: floorTex, roughness: 0.75 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    S.add(floor);

    // court mat with lines
    const PX = 120;
    const MW = 17;
    const MD = 9;
    const courtTex = textTexture(MW * PX, MD * PX, (g, w, h) => {
      const cx = (x) => (x + MW / 2) * PX;
      const cz = (z) => (z + MD / 2) * PX;
      g.fillStyle = '#12583F';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1B7653';
      g.fillRect(cx(-HALF), cz(-DOUBLES_Z), 2 * HALF * PX, 2 * DOUBLES_Z * PX);
      // faint surface grain
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      g.fillStyle = 'rgba(255,255,255,0.96)';
      const lw = 0.04 * PX;
      const hLine = (x0, x1, z) => g.fillRect(cx(x0), cz(z) - lw / 2, (x1 - x0) * PX, lw);
      const vLine = (x, z0, z1) => g.fillRect(cx(x) - lw / 2, cz(z0), lw, (z1 - z0) * PX);
      for (const z of [-DOUBLES_Z, -SINGLES_Z, SINGLES_Z, DOUBLES_Z]) hLine(-HALF, HALF, z);
      for (const x of [-HALF, -DOUBLES_LONG_SERVICE, -SHORT_SERVICE, SHORT_SERVICE, DOUBLES_LONG_SERVICE, HALF]) vLine(x, -DOUBLES_Z, DOUBLES_Z);
      hLine(-HALF, -SHORT_SERVICE, 0);
      hLine(SHORT_SERVICE, HALF, 0);
      // club name on the run-off at both ends, readable from behind the near baseline
      for (const x of [-7.6, 7.6]) {
        g.save();
        g.translate(cx(x), cz(0));
        g.rotate(Math.PI / 2);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `800 ${0.42 * PX}px ${FONT}`;
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.fillText('SATURDAY BADMINTON CLUB', 0, 0);
        g.restore();
      }
    });
    courtTex.anisotropy = this.gl.capabilities.getMaxAnisotropy();
    const mat = new Mesh(new PlaneGeometry(MW, MD), new MeshStandardMaterial({ map: courtTex, roughness: 0.62 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.y = 0.004;
    mat.receiveShadow = true;
    S.add(mat);

    // net
    const netTex = textTexture(1024, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(12,14,16,0.85)';
      g.lineWidth = 1.4;
      for (let x = 0; x <= w; x += 7) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, h);
        g.stroke();
      }
      for (let y = 0; y <= h; y += 7) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y);
        g.stroke();
      }
    });
    netTex.anisotropy = 4;
    const netH = 0.76;
    const net = new Mesh(new PlaneGeometry(2 * DOUBLES_Z, netH), new MeshBasicMaterial({ map: netTex, transparent: true, side: DoubleSide, depthWrite: false }));
    net.rotation.y = Math.PI / 2;
    net.position.set(0, NET_H - netH / 2, 0);
    S.add(net);
    const whiteM = new MeshStandardMaterial({ color: '#F4F6F7', roughness: 0.5 });
    const tape = new Mesh(new BoxGeometry(0.018, 0.05, 2 * DOUBLES_Z), whiteM);
    tape.position.set(0, NET_H - 0.025, 0);
    tape.castShadow = true;
    S.add(tape);
    const postM = new MeshStandardMaterial({ color: '#0E7C5A', roughness: 0.4, metalness: 0.3 });
    for (const s of [-1, 1]) {
      const post = new Mesh(new CylinderGeometry(0.024, 0.024, NET_H, 10), postM);
      post.position.set(0, NET_H / 2, s * (DOUBLES_Z + 0.02));
      post.castShadow = true;
      S.add(post);
      const base = new Mesh(new BoxGeometry(0.5, 0.06, 0.22), postM);
      base.position.set(0, 0.03, s * (DOUBLES_Z + 0.08));
      S.add(base);
    }

    // stands with an instanced crowd
    const standM = new MeshStandardMaterial({ color: '#111B2A', roughness: 0.9 });
    const seats = [];
    const ROWS = 6;
    for (let r = 0; r < ROWS; r++) {
      const hgt = (r + 1) * 0.46;
      for (const s of [-1, 1]) {
        const b = new Mesh(new BoxGeometry(19, hgt, 0.86), standM);
        b.position.set(0, hgt / 2, s * (6.9 + r * 0.86));
        S.add(b);
        for (let x = -9; x <= 9; x += 0.72) if (Math.random() > 0.12) seats.push([x + (Math.random() - 0.5) * 0.12, hgt, s * (6.9 + r * 0.86)]);
      }
      const e = new Mesh(new BoxGeometry(0.86, hgt, 14.6), standM);
      e.position.set(10.1 + r * 0.86, hgt / 2, 0);
      S.add(e);
      for (let z = -6.6; z <= 6.6; z += 0.72) if (Math.random() > 0.12) seats.push([10.1 + r * 0.86, hgt, z + (Math.random() - 0.5) * 0.12]);
    }
    const n = seats.length;
    const bodyM = new MeshStandardMaterial({ roughness: 0.85 });
    const headM = new MeshStandardMaterial({ roughness: 0.8 });
    this.crowdBodies = new InstancedMesh(new CapsuleGeometry(0.17, 0.3, 3, 8), bodyM, n);
    this.crowdHeads = new InstancedMesh(new SphereGeometry(0.105, 8, 6), headM, n);
    const shirts = ['#10B981', '#F2F2F2', '#FF7A45', '#2F6FED', '#FDE68A', '#E23D5A', '#1F2937', '#A78BFA', '#34D399', '#F59E0B'];
    const skins = ['#E7B793', '#D19A73', '#B97E57', '#F0C8A8'];
    const col = new Color();
    this.crowd = seats.map((s, i) => {
      this.crowdBodies.setColorAt(i, col.set(shirts[(Math.random() * shirts.length) | 0]).multiplyScalar(0.55));
      this.crowdHeads.setColorAt(i, col.set(skins[(Math.random() * skins.length) | 0]).multiplyScalar(0.7));
      return { x: s[0], y: s[1], z: s[2], ph: Math.random() * 6.28, sp: 3 + Math.random() * 4, fan: Math.random() };
    });
    S.add(this.crowdBodies, this.crowdHeads);
    this.dummy = new Object3D();

    // walls and a big screen at the far end
    const wallM = new MeshStandardMaterial({ color: '#0C1522', roughness: 1 });
    const far = new Mesh(new PlaneGeometry(40, 14), wallM);
    far.position.set(16.2, 7, 0);
    far.rotation.y = -Math.PI / 2;
    S.add(far);
    for (const s of [-1, 1]) {
      const side = new Mesh(new PlaneGeometry(50, 14), wallM);
      side.position.set(0, 7, s * 12.6);
      side.rotation.y = s > 0 ? Math.PI : 0;
      S.add(side);
    }
    const screenTex = textTexture(1024, 384, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, w, h);
      grd.addColorStop(0, '#062A20');
      grd.addColorStop(1, '#0B3B2D');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.fillStyle = '#34D399';
      g.font = `900 120px ${FONT}`;
      g.fillText('SATURDAY', w / 2, 170);
      g.fillStyle = '#FFFFFF';
      g.font = `800 64px ${FONT}`;
      g.fillText('BADMINTON CLUB', w / 2, 260);
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.font = `700 34px ${FONT}`;
      g.fillText('ĐẤU CẦU THỨ BẢY · SOLO ARENA', w / 2, 330);
    });
    const screen = new Mesh(new PlaneGeometry(9, 3.4), new MeshBasicMaterial({ map: screenTex, toneMapped: false }));
    screen.position.set(16.1, 4.9, 0);
    screen.rotation.y = -Math.PI / 2;
    S.add(screen);

    // ceiling light rigs
    const lampM = new MeshBasicMaterial({ color: '#FFF8E6', toneMapped: false });
    for (const x of [-6, -2, 2, 6]) {
      for (const z of [-4.5, 4.5]) {
        const lamp = new Mesh(new BoxGeometry(1.4, 0.08, 0.5), lampM);
        lamp.position.set(x, 11.5, z);
        S.add(lamp);
      }
    }

    // LED boards around the court
    this.ledTex = textTexture(1024, 96, (g, w, h) => {
      g.fillStyle = '#05090F';
      g.fillRect(0, 0, w, h);
      g.textBaseline = 'middle';
      g.font = `800 52px ${FONT}`;
      const parts = [
        ['SATURDAY BADMINTON CLUB', '#34D399'],
        ['  ✦  ', '#FDE68A'],
        ['ĐẤU CẦU', '#FFFFFF'],
        ['  ✦  ', '#FDE68A'],
      ];
      const total = parts.reduce((n, [t]) => n + g.measureText(t).width, 0);
      const fit = Math.min(1, (w - 8) / total);
      g.setTransform(fit, 0, 0, 1, 0, 0);
      let x = 4 / fit;
      for (const [t, c] of parts) {
        g.fillStyle = c;
        g.fillText(t, x, h / 2 + 2);
        x += g.measureText(t).width;
      }
    });
    this.ledTex.wrapS = RepeatWrapping;
    this.ledBoards = [];
    const board = (len, x, z, rotY) => {
      const tex = this.ledTex.clone();
      tex.wrapS = RepeatWrapping;
      tex.repeat.set(len / 8, 1);
      tex.needsUpdate = true;
      const m = new Mesh(new PlaneGeometry(len, 0.72), new MeshBasicMaterial({ map: tex, toneMapped: false }));
      m.position.set(x, 0.4, z);
      m.rotation.y = rotY;
      S.add(m);
      const back = new Mesh(new BoxGeometry(len, 0.8, 0.12), standM);
      back.position.set(x, 0.4, z);
      back.rotation.y = rotY;
      back.translateZ(-0.07);
      S.add(back);
      this.ledBoards.push(tex);
    };
    board(13, 9.2, 0, -Math.PI / 2);
    board(17, 0, -5.4, 0);
    board(17, 0, 5.4, Math.PI);

    // umpire on a high chair, left of the net from the camera
    const chairM = new MeshStandardMaterial({ color: '#2A3747', roughness: 0.6 });
    const chair = new Group();
    for (const [dx, dz] of [
      [-0.25, -0.2],
      [0.25, -0.2],
      [-0.25, 0.2],
      [0.25, 0.2],
    ]) {
      const leg = new Mesh(new CylinderGeometry(0.03, 0.03, 1.3, 6), chairM);
      leg.position.set(dx, 0.65, dz);
      chair.add(leg);
    }
    const seat = new Mesh(new BoxGeometry(0.6, 0.06, 0.55), chairM);
    seat.position.y = 1.32;
    chair.add(seat);
    const rest = new Mesh(new BoxGeometry(0.6, 0.5, 0.05), chairM);
    rest.position.set(0, 1.6, -0.27);
    chair.add(rest);
    chair.position.set(0, 0, -DOUBLES_Z - 1.0);
    S.add(chair);
    this.umpire = new Athlete({ name: 'UMPIRE', color: '#1F3B63', skin: '#D8A27C', hair: '#3a3a3a', shorts: '#1A2230', racket: false });
    this.umpire.root.position.set(0, 1.35 - WAIST + 0.45, -DOUBLES_Z - 1.0);
    this.umpire.root.rotation.y = -Math.PI / 2;
    const ut = this.umpire.tgt;
    ut.hand.set(0.28, -0.05, 0.16);
    ut.handL.set(0.28, -0.05, -0.16);
    ut.dir.set(1, 0, 0);
    ut.lean = 0.05;
    ut.footR.set(0.48, -0.45 + 0.02, 0.12);
    ut.footL.set(0.48, -0.45 + 0.02, -0.12);
    ut.pelvisH = WAIST - 0.45 + 0.05;
    this.umpire.blend(0.016, false);
    this.umpire.apply();
    S.add(this.umpire.root);

    // court markers: player rings, landing marks, service court, prediction
    this.playerRings = [0, 1].map((i) => {
      const r = new Mesh(new RingGeometry(0.34, 0.4, 40), new MeshBasicMaterial({ color: this.colors[i], transparent: true, opacity: 0.55, depthWrite: false }));
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.012;
      S.add(r);
      return r;
    });
    this.serveZone = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: '#FDE68A', transparent: true, opacity: 0.14, depthWrite: false }));
    this.serveZone.rotation.x = -Math.PI / 2;
    this.serveZone.position.y = 0.01;
    this.serveZone.visible = false;
    S.add(this.serveZone);
    this.predictRing = new Mesh(new RingGeometry(0.15, 0.22, 32), new MeshBasicMaterial({ color: '#FDE68A', transparent: true, opacity: 0.8, depthWrite: false }));
    this.predictRing.rotation.x = -Math.PI / 2;
    this.predictRing.position.y = 0.014;
    this.predictRing.visible = false;
    S.add(this.predictRing);
    this.landRing = new Mesh(new RingGeometry(0.06, 0.13, 32), new MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.9, depthWrite: false }));
    this.landRing.rotation.x = -Math.PI / 2;
    this.landRing.position.y = 0.016;
    this.landRing.visible = false;
    S.add(this.landRing);

    // shuttle
    this.shuttle = new Group();
    const cork = new Mesh(new SphereGeometry(0.0145, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new MeshStandardMaterial({ color: '#F7F4EC', roughness: 0.5 }));
    const corkBand = new Mesh(new CylinderGeometry(0.0145, 0.0145, 0.012, 12), new MeshStandardMaterial({ color: '#E6E1D3', roughness: 0.6 }));
    corkBand.position.y = 0.006;
    const skirt = new Mesh(new CylinderGeometry(0.034, 0.013, 0.062, 16, 1, true), new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.7, side: DoubleSide, transparent: true, opacity: 0.94 }));
    skirt.position.y = 0.012 + 0.031;
    const thread = new Mesh(new TorusGeometry(0.022, 0.0016, 4, 20), new MeshBasicMaterial({ color: '#2B2B2B' }));
    thread.rotation.x = Math.PI / 2;
    thread.position.y = 0.035;
    this.shuttle.add(cork, corkBand, skirt, thread);
    this.shuttle.scale.setScalar(isMobile ? 2.2 : 1.8);
    for (const m of this.shuttle.children) m.castShadow = true;
    S.add(this.shuttle);
    const glowTex = textTexture(64, 64, (g, w) => {
      const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.35, 'rgba(255,250,220,0.45)');
      grd.addColorStop(1, 'rgba(255,250,220,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, w);
    });
    this.glowTex = glowTex;
    this.glow = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
    this.glow.scale.setScalar(0.34);
    S.add(this.glow);
    this.shadow = new Mesh(new CircleGeometry(0.06, 20), new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.013;
    S.add(this.shadow);

    // trail and particles
    const TRAIL = 22;
    this.trailGeo = new BufferGeometry();
    this.trailGeo.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL * 3), 3));
    this.trailGeo.setAttribute('color', new BufferAttribute(new Float32Array(TRAIL * 3), 3));
    this.trail = new Points(this.trailGeo, new PointsMaterial({ size: 0.07, map: glowTex, vertexColors: true, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    this.trail.frustumCulled = false;
    S.add(this.trail);
    this.PMAX = 420;
    this.parts = [];
    this.partGeo = new BufferGeometry();
    this.partGeo.setAttribute('position', new BufferAttribute(new Float32Array(this.PMAX * 3), 3));
    this.partGeo.setAttribute('color', new BufferAttribute(new Float32Array(this.PMAX * 3), 3));
    this.partPts = new Points(this.partGeo, new PointsMaterial({ size: 0.09, map: glowTex, vertexColors: true, blending: AdditiveBlending, depthWrite: false, transparent: true }));
    this.partPts.frustumCulled = false;
    S.add(this.partPts);
  }

  burst(x, y, z, n, speed, color, gravity, life, spread = 1) {
    const c = new Color(color);
    for (let i = 0; i < n && this.parts.length < this.PMAX; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const sp = speed * (0.35 + Math.random() * 0.8);
      this.parts.push({ x, y, z, vx: r * Math.cos(a) * sp * spread, vy: u * sp, vz: r * Math.sin(a) * sp * spread, t: 0, life: life * (0.6 + Math.random() * 0.6), r: c.r, g: c.g, b: c.b, grav: gravity });
    }
  }

  // ------------------------------------------------------------------ events

  event(type, d) {
    if (type === 'hit') {
      const info = SHOT_INFO[d.shot] || { label: '', color: '#fff' };
      const strong = d.shot === 'smash' || d.shot === 'jumpSmash' || d.shot === 'kill';
      const label = strong ? `${info.label} ${d.kmh} km/h` : info.label;
      this.texts.push({ x: d.x, y: d.y + 0.5, z: d.z ?? 0, text: label, color: info.color, t: 0, life: strong ? 1.3 : 0.9, size: strong ? 1.2 : 0.85 });
      if (d.perfect) this.texts.push({ x: d.x, y: d.y + 0.95, z: d.z ?? 0, text: 'PERFECT!', color: '#FDE68A', t: 0, life: 1.0, size: 1.05, glow: true });
      this.burst(d.x, d.y, d.z ?? 0, strong ? 26 : 9, strong ? 4.5 : 2.2, strong ? '#FFC27A' : '#FFFFFF', 3, strong ? 0.55 : 0.35);
      if (strong) {
        this.shake = Math.max(this.shake, d.shot === 'jumpSmash' ? 0.5 : 0.32);
        this.hitStop = 0.05;
        this.flash = 0.16;
        this.flashColor = '255,190,140';
      }
      this.excite = Math.min(1, this.excite + 0.05 + (d.rally > 8 ? 0.05 : 0));
    } else if (type === 'revive') {
      // a Revive: a burst of electrolyte blue around the player (the HUD banner says what happened)
      this.burst(d.x, 1.2, d.z ?? 0, 30, 2.6, '#7DD3FC', 2, 0.7);
    } else if (type === 'land') {
      this.landMark = { x: d.x, z: d.z ?? 0, t: 0, net: d.net, color: '#FFFFFF' };
      this.burst(d.x, 0.03, d.z ?? 0, 12, 1.6, '#DFFFEF', 5, 0.45);
    } else if (type === 'serve') {
      this.courts = d.courts;
      this.serveSide = d.server;
    } else if (type === 'point') {
      const CALLS = { out: 'OUT!', short: 'NGẮN!', net: 'LƯỚI!', delay: 'LỖI GIAO!', wrongCourt: 'SAI Ô!', in: 'IN' };
      const call = CALLS[d.reason] || '';
      const x = d.reason === 'net' ? 0 : d.landX ?? 0;
      const z = d.reason === 'net' ? 0 : d.landZ ?? 0;
      if (call) this.texts.push({ x, y: 0.9, z, text: call, color: d.reason === 'in' ? '#34D399' : '#FF6B6B', t: 0, life: 1.4, size: 1.5, glow: true });
      if (this.landMark && d.reason !== 'net') this.landMark.color = d.reason === 'in' ? '#34D399' : '#FF6B6B';
      this.excite = Math.min(1, this.excite + 0.35);
      this.crowdWave = 1.6;
    } else if (type === 'over') {
      this.crowdWave = 3;
      this.excite = 1;
      if (d.winner !== 0) return;
      const cols = ['#FDE68A', '#34D399', '#FF7A45', '#A78BFA', '#5EEAD4'];
      for (let i = 0; i < 5; i++) this.burst((Math.random() - 0.5) * 8, 5 + Math.random() * 2, (Math.random() - 0.5) * 5, 45, 2.5, cols[i], 1.2, 3.5);
    }
  }

  // ------------------------------------------------------------------ frame

  draw(engine, dt, opts = {}) {
    this.time += dt;
    if (this.hitStop > 0) this.hitStop -= dt;
    const replay = engine.replay;
    const frame = replay ? replay.frames[Math.min(replay.frames.length - 1, Math.floor(replay.pos))] : null;
    const sh = frame ? frame.s : engine.shuttle;
    const players = frame
      ? frame.p.map((fp, i) => ({
          ...engine.players[i],
          x: fp.x,
          y: fp.y,
          z: fp.z ?? 0,
          vx: fp.vx,
          vz: fp.vz ?? 0,
          run: fp.run,
          swing: fp.sw != null ? { t: fp.sw, kind: fp.k, style: fp.st || 'over' } : null,
          celebrate: 0,
          slump: 0,
          onGround: fp.y <= 0.001,
        }))
      : engine.players;
    if (frame && !this.prevReplay) for (const a of this.athletes) a.hasContact = false;
    this.prevReplay = !!frame;

    players.forEach((p, i) => this.poseAthlete(this.athletes[i], p, sh, engine, !!frame, dt));
    this.umpire.tgt.headYaw = clamp(-Math.atan2(-sh.x, (sh.z ?? 0) + DOUBLES_Z + 1), -1, 1) * 0.6;
    this.umpire.blend(dt, false);
    this.umpire.apply();

    this.updateShuttle(sh, engine, frame);
    this.updateMarkers(engine, players, sh, frame, opts, dt);
    this.updateCrowd(dt);
    this.updateParticles(dt);
    for (const t of this.ledBoards) t.offset.x = (t.offset.x + dt * 0.035) % 1;
    this.updateCamera(engine, players, sh, frame, replay, dt);

    this.gl.render(this.scene, this.camera);
    this.drawOverlay(engine, sh, frame, replay, dt);
    this.excite = Math.max(0.08, this.excite - dt * 0.03);
  }

  poseAthlete(a, p, sh, engine, isFrame, dt) {
    const dir = p.dir;
    a.root.position.set(p.x, p.y, p.z ?? 0);
    a.root.rotation.y = dir > 0 ? 0 : Math.PI;
    const lvx = p.vx * dir;
    const lvz = (p.vz || 0) * dir;
    const speed = Math.hypot(lvx, lvz);
    const air = p.y > 0.03;
    const shActive = sh.active || engine.phase === 'serve';
    const slx = (sh.x - p.x) * dir;
    const slz = ((sh.z ?? 0) - (p.z ?? 0)) * dir;
    const sly = sh.y - p.y;
    const T = a.tgt;
    const sw = p.swing;
    const serving = !isFrame && engine.phase === 'serve' && engine.score.server === p.idx && !sw;
    const receiving = !isFrame && engine.phase === 'serve' && engine.score.server !== p.idx;

    T.hand.copy(READY.hand);
    T.dir.copy(READY.dir);
    T.handL.copy(READY.handL);
    let yaw = shActive ? clamp(-Math.atan2(slz, Math.max(0.6, slx)), -0.7, 0.7) * 0.45 : 0;
    let lean = READY.lean;
    let side = 0;
    let pelvisH = WAIST - (receiving ? 0.06 : 0);
    let lunge = 0;
    let headUp = shActive ? clamp(Math.atan2(sly - 1.62, Math.max(0.4, Math.hypot(slx, slz))) * 0.8, -0.45, 0.75) : 0;
    if (receiving) T.hand.set(0.28, 0.42, 0.3);

    if (sw) {
      const under = sw.style === 'under';
      const keys = under ? UNDER : OVER;
      if (sw.t <= P.sweet + 0.012 || !a.hasContact) {
        this.contact(a, slx, sly - WAIST, slz, under, shActive, under ? 0.05 : 0.15);
        a.hasContact = true;
      }
      sampleSwing(keys, sw.t, a.cHand, a.cDir, T);
      yaw = T.yaw + yaw * 0.3;
      lean = T.lean;
      if (sw.kind === 'soft') yaw *= 0.6;
      if (under) {
        const env = sw.t < P.sweet ? sw.t / P.sweet : sw.t < 0.24 ? 1 : 1 - (sw.t - 0.24) / 0.08;
        lunge = clamp((a.cDist - 0.55) / 0.6, 0, 1) * clamp(env, 0, 1);
      }
    } else {
      a.hasContact = false;
      if (serving) {
        T.hand.set(-0.14, 0.04, 0.38);
        T.dir.set(-0.5, -0.5, 0.7).normalize();
        yaw = -0.25;
        // the other hand holds the shuttle out in front
        tD.set(slx, sly - WAIST + 0.05, slz).applyAxisAngle(UP, -yaw);
        T.handL.copy(tD);
        headUp = -0.25;
      } else if (p.celebrate > 0) {
        T.hand.set(0.06, 0.95, 0.24);
        T.dir.set(0.1, 0.99, 0.1).normalize();
        T.handL.set(0.22, 0.3 + 0.16 * Math.abs(Math.sin(this.time * 11)), -0.22);
        lean = 0;
        yaw = 0;
        headUp = 0.25;
      } else if (p.slump > 0) {
        T.hand.set(0.04, -0.36, 0.26);
        T.dir.set(0.15, -0.95, 0.25).normalize();
        T.handL.set(0.04, -0.36, -0.26);
        lean = 0.42;
        headUp = -0.55;
        yaw = 0;
      }
    }

    // legs: stance + run cycle
    const phi = (p.run || 0) * 1.7;
    const mv = speed > 0.25;
    const ux = mv ? lvx / speed : 0;
    const uz = mv ? lvz / speed : 0;
    const A = Math.min(0.34, speed * 0.075);
    const H = Math.min(0.15, speed * 0.035);
    const s1 = Math.sin(phi);
    const c1 = Math.cos(phi);
    if (serving) {
      T.footR.set(-0.16, 0, 0.17);
      T.footL.set(0.2, 0, -0.1);
    } else {
      T.footR.set(0.1 + ux * A * s1, Math.max(0, c1) * H, 0.21 + uz * A * s1);
      T.footL.set(-0.12 - ux * A * s1, Math.max(0, -c1) * H, -0.21 - uz * A * s1);
    }
    pelvisH -= 0.035 * Math.abs(s1) * Math.min(1, speed / 2);
    lean += clamp(lvx * 0.035, -0.12, 0.16);
    side += clamp(lvz * 0.03, -0.14, 0.14);
    T.kneeX = 0;
    T.kneeZ = 0;
    T.offX = 0;
    T.offZ = 0;
    if (lunge > 0) {
      const lx = a.cLx;
      const lz = a.cLz;
      T.footR.x += lx * 0.85 * lunge;
      T.footR.z += lz * 0.75 * lunge;
      T.footR.y = 0;
      T.footL.x -= lx * 0.2 * lunge;
      T.footL.z -= lz * 0.1 * lunge;
      pelvisH -= 0.27 * lunge;
      lean += 0.38 * lunge * Math.max(0.2, lx);
      side += lz * 0.3 * lunge;
      T.offX = lx * 0.28 * lunge;
      T.offZ = lz * 0.22 * lunge;
      T.kneeX = lx * lunge;
      T.kneeZ = lz * lunge;
    }
    if (air) {
      T.footR.y = 0.16;
      T.footL.y = 0.12;
      if (sw && sw.style !== 'under') {
        T.footR.x -= 0.25;
        T.footL.x += 0.2;
      }
    }
    T.yaw = yaw;
    T.lean = lean;
    T.side = side;
    T.pelvisH = pelvisH;
    T.headUp = headUp;
    T.headYaw = shActive ? clamp(-Math.atan2(slz, Math.max(0.3, slx)) - yaw, -0.9, 0.9) * 0.8 : 0;
    a.blend(dt, !!sw);
    a.apply();
  }

  // Racket contact: aim the arm and racket at the shuttle, in torso space at the contact yaw.
  contact(a, x, y, z, under, active, yawAtContact) {
    tD.set(x, y, z).applyAxisAngle(UP, -yawAtContact).sub(SHOULDER_R);
    const d = tD.length();
    if (!active || d > 2.3 || d < 0.05) tD.copy(under ? DEF_UNDER : DEF_OVER);
    else tD.divideScalar(d);
    if (!under && tD.y < 0.35) {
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
    a.cDir.copy(tD);
    a.cHand.copy(SHOULDER_R).addScaledVector(tD, 0.5);
    const hd = Math.hypot(x, z);
    a.cDist = active ? hd : 0;
    if (hd > 0.01) {
      a.cLx = x / hd;
      a.cLz = z / hd;
    }
  }

  updateShuttle(sh, engine, frame) {
    const visible = sh.active || engine.phase === 'serve' || (frame && frame.s.active);
    this.shuttle.visible = visible;
    this.glow.visible = visible;
    this.shadow.visible = visible;
    if (!visible) return;
    const z = sh.z ?? 0;
    this.shuttle.position.set(sh.x, sh.y + 0.01, z);
    const sp = Math.hypot(sh.vx, sh.vy, sh.vz ?? 0);
    if (engine.phase === 'serve' && !frame) this.shuttle.quaternion.setFromUnitVectors(UP, UP);
    else if (sp > 0.2) {
      tD.set(-sh.vx, -sh.vy, -(sh.vz ?? 0)).divideScalar(sp);
      this.shuttle.quaternion.setFromUnitVectors(UP, tD);
    }
    this.glow.position.copy(this.shuttle.position);
    this.shadow.position.set(sh.x, 0.013, z);
    this.shadow.material.opacity = clamp(0.5 - sh.y * 0.05, 0.12, 0.5);
    this.shadow.scale.setScalar(1 + sh.y * 0.12);

    // trail
    const pos = this.trailGeo.attributes.position.array;
    const colA = this.trailGeo.attributes.color.array;
    const tr = frame ? [] : engine.trail;
    const n = pos.length / 3;
    const have = Math.floor(tr.length / 3);
    const strong = sh.shot === 'smash' || sh.shot === 'jumpSmash' || sh.shot === 'kill';
    for (let i = 0; i < n; i++) {
      const src = have - n + i;
      if (src >= 0 && sh.active && !sh.landed) {
        pos[i * 3] = tr[src * 3];
        pos[i * 3 + 1] = tr[src * 3 + 1];
        pos[i * 3 + 2] = tr[src * 3 + 2];
        const k = (i / n) * 0.6;
        colA[i * 3] = k;
        colA[i * 3 + 1] = k * (strong ? 0.62 : 0.95);
        colA[i * 3 + 2] = k * (strong ? 0.35 : 0.9);
      } else {
        pos[i * 3 + 1] = -10;
      }
    }
    this.trailGeo.attributes.position.needsUpdate = true;
    this.trailGeo.attributes.color.needsUpdate = true;
  }

  updateMarkers(engine, players, sh, frame, opts, dt) {
    players.forEach((p, i) => {
      const r = this.playerRings[i];
      r.position.x = p.x;
      r.position.z = p.z ?? 0;
      r.material.opacity = i === 0 ? 0.6 : 0.35;
    });
    // service court the serve must land in
    const c = this.courts;
    const zone = this.serveZone;
    zone.visible = !frame && engine.phase === 'serve' && !!c;
    if (zone.visible) {
      const recv = engine.players[1 - engine.score.server];
      const len = HALF - SHORT_SERVICE;
      zone.scale.set(len, SINGLES_Z, 1);
      zone.position.set(recv.side * (SHORT_SERVICE + len / 2), 0.01, (c.targetSign * SINGLES_Z) / 2);
      zone.material.opacity = 0.1 + 0.07 * Math.sin(this.time * 4);
    }
    const s = engine.shuttle;
    const pr = this.predictRing;
    pr.visible = !!(opts.assist && !frame && s.active && !s.landed && s.lastHitter === 1 && s.predict && !s.predict.net);
    if (pr.visible) {
      pr.position.x = s.predict.x;
      pr.position.z = s.predict.z ?? 0;
      pr.scale.setScalar(1 + 0.15 * Math.sin(this.time * 8));
    }
    const lm = this.landMark;
    if (lm && !lm.net) {
      lm.t += dt;
      this.landRing.visible = lm.t < 2.6 && !frame;
      this.landRing.position.x = lm.x;
      this.landRing.position.z = lm.z;
      this.landRing.material.color.set(lm.color);
      this.landRing.material.opacity = clamp(1 - (lm.t - 1.8) / 0.8, 0, 0.95);
      this.landRing.scale.setScalar(1 + Math.min(1, lm.t * 4) * 0.6);
    } else this.landRing.visible = false;
  }

  updateCrowd(dt) {
    const o = this.dummy;
    if (this.crowdWave > 0) this.crowdWave = Math.max(0, this.crowdWave - dt);
    const amp = 0.015 + this.excite * 0.06;
    const wave = this.crowdWave;
    for (let i = 0; i < this.crowd.length; i++) {
      const c = this.crowd[i];
      let up = Math.sin(this.time * c.sp + c.ph) * amp;
      if (wave > 0 && c.fan > 0.25) up += Math.max(0, Math.sin(this.time * 9 + c.ph)) * 0.16 * Math.min(1, wave) + 0.1 * Math.min(1, wave);
      o.position.set(c.x, c.y + 0.32 + up, c.z);
      o.updateMatrix();
      this.crowdBodies.setMatrixAt(i, o.matrix);
      o.position.y += 0.33;
      o.updateMatrix();
      this.crowdHeads.setMatrixAt(i, o.matrix);
    }
    this.crowdBodies.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;
  }

  updateParticles(dt) {
    const pos = this.partGeo.attributes.position.array;
    const col = this.partGeo.attributes.color.array;
    const keep = [];
    for (const p of this.parts) {
      p.t += dt;
      if (p.t >= p.life) continue;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.02) {
        p.y = 0.02;
        p.vy = 0;
        p.vx *= 0.8;
        p.vz *= 0.8;
      }
      keep.push(p);
    }
    this.parts = keep;
    for (let i = 0; i < this.PMAX; i++) {
      const p = keep[i];
      if (p) {
        const k = 1 - p.t / p.life;
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.z;
        col[i * 3] = p.r * k;
        col[i * 3 + 1] = p.g * k;
        col[i * 3 + 2] = p.b * k;
      } else {
        pos[i * 3 + 1] = -10;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
      }
    }
    this.partGeo.attributes.position.needsUpdate = true;
    this.partGeo.attributes.color.needsUpdate = true;
  }

  updateCamera(engine, players, sh, frame, replay, dt) {
    const k = this.portraitK || 0;
    const me = players[0];
    let px;
    let py;
    let pz;
    let lx;
    let ly;
    let lz;
    let rate = 3.2;
    if (frame) {
      // replay: broadcast camera from the side, zooming to the line for Hawk-Eye
      const prog = replay.pos / replay.frames.length;
      const fx = clamp(sh.x, -5.5, 5.5);
      if (replay.reason === 'hawkeye' && prog > 0.5) {
        const L = replay.land;
        px = L.x - Math.sign(L.x || 1) * 1.6;
        py = 1.5;
        pz = (L.z ?? 0) - 2.8;
        lx = L.x;
        ly = 0;
        lz = L.z ?? 0;
        rate = 2.5;
      } else {
        px = fx * 0.55;
        py = 3.4 + k * 2;
        pz = -10.5 - k * 4;
        lx = fx * 0.8;
        ly = 1.2;
        lz = 0;
        rate = 4;
      }
      this.camFov = this.minFov || 46;
      if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
        this.camera.fov = this.camFov;
        this.camera.updateProjectionMatrix();
      }
    } else {
      const wantZ = clamp((me.z ?? 0) * 0.4 + (sh.active ? (sh.z ?? 0) * 0.15 : 0), -1.3, 1.3);
      this.camZ = lerp(this.camZ, wantZ, 1 - Math.exp(-dt * 3));
      // Frame the shot from geometry every frame: the near baseline (under our feet), the far
      // back wall and the shuttle must all fit. Pitch sits mid-way, fov spans them; if the span
      // is wider than maxFov the camera backs off and rises until it fits.
      let back = lerp(5.4, 8.2, k);
      let hgt = lerp(5.6, 9.4, k);
      const maxFov = lerp(74, 86, k);
      const minFov = this.minFov || 44;
      const aspect = this.camera.aspect || 1.6;
      const shuttleUp = sh.active || sh.y > 0.3;
      let pitch = 0;
      let fov = minFov;
      for (let i = 0; i < 8; i++) {
        px = -HALF - back + clamp(me.x + 3.3, -1.5, 2.5) * 0.22;
        py = hgt;
        const ang = (x, y) => Math.atan2(y - py, Math.max(0.5, x - px));
        let lo = Math.min(ang(-HALF - 0.35, 0), ang(me.x - 0.4, 0));
        let hi = ang(HALF + 1.2, 2.3);
        if (shuttleUp) {
          lo = Math.min(lo, ang(sh.x, Math.max(0, sh.y - 0.4)));
          hi = Math.max(hi, ang(sh.x, sh.y + 0.7));
        }
        // the court must also fit side to side at the near baseline
        const nearD = Math.hypot(-HALF - px, py);
        const needH = 2 * Math.atan((3.3 + Math.abs(this.camZ)) / nearD);
        const fovFromW = (2 * Math.atan(Math.tan(needH / 2) / aspect)) / deg;
        const span = (hi - lo) / deg + 5;
        pitch = (hi + lo) / 2 + 1.2 * deg; // a touch high: the HUD covers the bottom edge
        fov = Math.max(minFov, span, Math.min(fovFromW, maxFov));
        if (fov <= maxFov) break;
        // rise more than retreat: from higher up a lob is less steep and the court stays big
        back += 0.45;
        hgt += 0.9;
      }
      fov = Math.min(fov, maxFov + 6);
      this.camFov = lerp(this.camFov || fov, fov, 1 - Math.exp(-dt * 4));
      if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
        this.camera.fov = this.camFov;
        this.camera.updateProjectionMatrix();
      }
      pz = this.camZ;
      lx = px + Math.cos(pitch) * 10;
      ly = py + Math.sin(pitch) * 10;
      lz = this.camZ * 0.55;
      rate = 4.5;
    }
    const f = 1 - Math.exp(-dt * rate);
    if (!!frame !== this.wasFrame) {
      this.wasFrame = !!frame;
      this.snapCam = true;
    }
    if (this.snapCam) {
      this.camPos.set(px, py, pz);
      this.camLook.set(lx, ly, lz);
      this.snapCam = false;
    } else {
      this.camPos.lerp(tD.set(px, py, pz), f);
      this.camLook.lerp(tD.set(lx, ly, lz), f);
    }
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      const m = this.shake * 0.12;
      this.camera.position.x += (Math.random() - 0.5) * m;
      this.camera.position.y += (Math.random() - 0.5) * m;
      this.camera.position.z += (Math.random() - 0.5) * m;
      this.shake = Math.max(0, this.shake - dt * 1.8);
    }
    this.camera.lookAt(this.camLook);
  }

  project(x, y, z) {
    tD.set(x, y, z).project(this.camera);
    return [((tD.x + 1) / 2) * this.w, ((1 - tD.y) / 2) * this.h, tD.z];
  }

  // ------------------------------------------------------------------ 2D overlay

  drawOverlay(engine, sh, frame, replay, dt) {
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    this.drawTexts(g, dt);
    if (!frame) this.drawOffscreen(g, sh);
    if (this.flash > 0) {
      g.fillStyle = `rgba(${this.flashColor},${this.flash})`;
      g.fillRect(0, 0, this.w, this.h);
      this.flash = Math.max(0, this.flash - dt * 1.4);
    }
    if (frame) this.drawReplayChrome(g, replay);
  }

  drawTexts(g, dt) {
    const keep = [];
    g.textAlign = 'center';
    const base = clamp(Math.min(this.w, this.h * 1.6) * 0.03, 13, 34);
    for (const t of this.texts) {
      t.t += dt;
      if (t.t > t.life) continue;
      const k = t.t / t.life;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.5 : 1.1 - Math.min(0.1, (k - 0.15) * 0.3);
      const [sx, sy, sz] = this.project(t.x, t.y + k * 0.5, t.z);
      keep.push(t);
      if (sz > 1) continue;
      const size = Math.round(base * t.size * pop);
      const X = clamp(sx, 90, this.w - 90);
      const Y = clamp(sy, 40, this.h - 40);
      g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      g.font = `800 ${size}px ${FONT}`;
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.strokeText(t.text, X, Y);
      if (t.glow) {
        g.shadowColor = t.color;
        g.shadowBlur = 16;
      }
      g.fillStyle = t.color;
      g.fillText(t.text, X, Y);
      g.shadowBlur = 0;
    }
    g.globalAlpha = 1;
    this.texts = keep;
  }

  drawOffscreen(g, s) {
    if (!s.active || s.landed) return;
    const [x, y] = this.project(s.x, s.y, s.z ?? 0);
    if (y > 8) {
      // On screen but high and far away it is only a few pixels: ring it so the eye finds it.
      if (s.y > 3.5) {
        const a = clamp((s.y - 3.5) / 2, 0, 1) * 0.85;
        const r = 11 + Math.sin(performance.now() / 140) * 2;
        g.strokeStyle = `rgba(253,230,138,${a})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.stroke();
      }
      return;
    }
    const X = clamp(x, 20, this.w - 20);
    g.fillStyle = 'rgba(253,230,138,0.95)';
    g.beginPath();
    g.moveTo(X, 8);
    g.lineTo(X - 8, 22);
    g.lineTo(X + 8, 22);
    g.closePath();
    g.fill();
    g.font = '700 11px "JetBrains Mono", monospace';
    g.textAlign = 'center';
    g.fillText(`${s.y.toFixed(1)}m`, X, 36);
  }

  drawReplayChrome(g, replay) {
    const barH = Math.max(28, this.h * 0.07);
    g.fillStyle = 'rgba(0,0,0,0.85)';
    g.fillRect(0, 0, this.w, barH);
    g.fillRect(0, this.h - barH, this.w, barH);
    // label centred: the scoreboard covers the top-left corner
    const head = replay.reelCount ? `PHA HAY NHẤT ${replay.reelIndex + 1}/${replay.reelCount}` : replay.reason === 'hawkeye' ? 'HAWK-EYE · XEM LẠI' : 'REPLAY · QUAY CHẬM';
    g.font = `800 ${Math.round(barH * 0.42)}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tw = g.measureText(head).width;
    const blink = Math.sin(this.time * 6) > 0;
    g.fillStyle = blink ? '#FF3D5A' : 'rgba(255,61,90,0.4)';
    g.beginPath();
    g.arc(this.w / 2 - tw / 2 - 14, barH / 2, 6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#FFFFFF';
    g.fillText(head, this.w / 2 + 2, barH / 2 + 1);
    if (replay.caption && replay.reelCount) {
      // what made it a highlight, on the bottom bar
      g.font = `800 ${Math.round(barH * 0.46)}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#FDE68A';
      g.fillText(replay.caption, this.w / 2, this.h - barH / 2 + 1);
    }
    g.textBaseline = 'alphabetic';
    if (replay.reason === 'hawkeye' && replay.pos > replay.frames.length * 0.55) this.drawHawkEye(g, replay, barH);
  }

  drawHawkEye(g, r, barH) {
    const w = Math.min(260, this.w * 0.4);
    const h = w * 0.62;
    const x0 = this.w - w - 14;
    const y0 = barH + 10;
    g.fillStyle = 'rgba(6,14,11,0.92)';
    g.strokeStyle = 'rgba(94,234,212,0.6)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(x0, y0, w, h, 12);
    g.fill();
    g.stroke();
    const px = x0 + 12;
    const py = y0 + 30;
    const pw = w - 24;
    const ph = h - 44;
    g.fillStyle = '#1B7653';
    g.fillRect(px, py, pw, ph);
    const cmToPx = pw / 60;
    const lineX = px + pw / 2;
    g.fillStyle = '#FFFFFF';
    g.fillRect(lineX - 2 * cmToPx, py, 4 * cmToPx, ph);
    const inside = r.verdict === 'in';
    const marginCm = (r.margin ?? 0) * 100;
    const markX = clamp(lineX + marginCm * cmToPx, px + 8, px + pw - 8);
    const grow = Math.min(1, (r.pos / r.frames.length - 0.55) / 0.2);
    g.fillStyle = inside ? 'rgba(52,211,153,0.9)' : 'rgba(255,107,107,0.9)';
    g.beginPath();
    g.ellipse(markX, py + ph / 2, 3.5 * cmToPx * grow + 2, 2.5 * cmToPx * grow + 2, 0, 0, Math.PI * 2);
    g.fill();
    const LINES = { back: 'BIÊN CUỐI', side: 'BIÊN DỌC', short: 'VẠCH GIAO', centre: 'VẠCH GIỮA' };
    g.font = `800 13px ${FONT}`;
    g.textAlign = 'left';
    g.fillStyle = '#5EEAD4';
    g.fillText(`HAWK-EYE · ${LINES[r.line] || ''}`, x0 + 12, y0 + 20);
    g.textAlign = 'right';
    g.fillStyle = inside ? '#34D399' : '#FF6B6B';
    const mm = Math.abs(Math.round(marginCm * 10));
    g.fillText(`${inside ? 'IN' : 'OUT'} · ${mm} mm`, x0 + w - 12, y0 + 20);
  }
}
