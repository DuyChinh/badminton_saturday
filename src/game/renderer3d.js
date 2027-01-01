// Broadcast-style 3D view: camera behind the local player's baseline looking down the court.
// World axes match the physics: x along the court (local player at x < 0), y up, z across
// (screen right). Athletes are procedural and posed every frame with two-bone IK.
import {
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  Color,
  Fog,
  AmbientLight,
  HemisphereLight,
  DirectionalLight,
  SpotLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  CapsuleGeometry,
  SphereGeometry,
  CylinderGeometry,
  LatheGeometry,
  BoxGeometry,
  PlaneGeometry,
  TorusGeometry,
  CircleGeometry,
  RingGeometry,
  CanvasTexture,
  SRGBColorSpace,
  RepeatWrapping,
  Vector2,
  Vector3,
  Quaternion,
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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF, NET_H, SHORT_SERVICE, DOUBLES_LONG_SERVICE, SINGLES_Z, DOUBLES_Z } from './physics.js';
import { SHOT_INFO } from './shots.js';
import { UNIFORM_SKY, UNIFORM_WHITE, PlayerRig, gearLook, stagePose, setMaxAnisotropy } from './athleteRig.js';
import { drawCountryFlag } from './flags.js';

export { PlayerRig, PlayerRig as Athlete, gearLook, stagePose };

const deg = Math.PI / 180;
const FONT = '"Bricolage Grotesque", system-ui, sans-serif';
const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const v3 = (x, y, z) => new Vector3(x, y, z);

const UP = v3(0, 1, 0);
const tD = new Vector3();
const tQ = new Quaternion();
const tHandPos = new Vector3();
const tHandQuat = new Quaternion();
const tTrA = new Vector3();
const tTrB = new Vector3();
const tTrDir = new Vector3();
const tTrSide = new Vector3();
const tTrCam = new Vector3();

function textTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ Pro BWF Goose-Feather Shuttlecock

function buildShuttlecock() {
  const root = new Group();
  const spin = new Group();
  root.add(spin);

  // 1. Seamless PU-leather cork head (LatheGeometry, y = -0.0135 bottom dome to y = +0.0115 top cap)
  const corkPts = [];
  const domeSteps = 10;
  for (let i = 0; i <= domeSteps; i++) {
    const a = (i / domeSteps) * (Math.PI / 2);
    const r = Math.max(0.0001, Math.sin(a) * 0.0135);
    const y = -Math.cos(a) * 0.0135;
    corkPts.push(new Vector2(r, y));
  }
  corkPts.push(new Vector2(0.0133, 0.0045));
  corkPts.push(new Vector2(0.0128, 0.0112));
  corkPts.push(new Vector2(0.0118, 0.0118));
  corkPts.push(new Vector2(0.0001, 0.0118));
  const corkGeo = new LatheGeometry(corkPts, 28);
  const corkMat = new MeshStandardMaterial({
    color: '#FBFBF8',
    roughness: 0.34,
    metalness: 0.04,
    emissive: '#FFFFFF',
    emissiveIntensity: 0.12,
  });
  const corkMesh = new Mesh(corkGeo, corkMat);
  corkMesh.castShadow = true;
  spin.add(corkMesh);

  // 2. Signature tournament emerald & metallic gold foil collar band around upper cork
  const bandTex = textTexture(256, 64, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#047857');
    grd.addColorStop(0.5, '#10B981');
    grd.addColorStop(1, '#065F46');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // Crisp metallic gold upper & lower borders
    g.fillStyle = '#FDE047';
    g.fillRect(0, 2, w, 6);
    g.fillRect(0, h - 8, w, 6);
    g.fillStyle = '#FEF9C3';
    g.fillRect(0, 3, w, 2);
    g.fillRect(0, h - 7, w, 2);
    // Subtle diagonal foil sheen & club typography
    g.fillStyle = 'rgba(255,255,255,0.16)';
    for (let x = -h; x < w + h; x += 28) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 12, h);
      g.lineTo(x + 26, 0);
      g.lineTo(x + 14, 0);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#FEF3C7';
    g.font = '800 18px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SATURDAY  ★  PRO AS-50', w / 2, h / 2 + 1);
  });
  bandTex.wrapS = RepeatWrapping;
  const bandGeo = new CylinderGeometry(0.01305, 0.01355, 0.0068, 28, 1, true);
  const bandMat = new MeshStandardMaterial({
    map: bandTex,
    roughness: 0.30,
    metalness: 0.32,
    emissive: '#065F46',
    emissiveIntensity: 0.18,
  });
  const bandMesh = new Mesh(bandGeo, bandMat);
  bandMesh.position.y = 0.0076;
  spin.add(bandMesh);

  // Inner cork top BWF medallion (visible when looking down the open feather cone!)
  const medTex = textTexture(128, 128, (g, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    g.fillStyle = '#F5F1E6';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#059669';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(cx, cy, 46, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = '#EAB308';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(cx, cy, 34, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#059669';
    g.beginPath();
    g.arc(cx, cy, 18, 0, Math.PI * 2);
    g.fill();
  });
  const medMesh = new Mesh(
    new CircleGeometry(0.0102, 24),
    new MeshStandardMaterial({ map: medTex, roughness: 0.55, emissive: '#FFFFFF', emissiveIntensity: 0.08 })
  );
  medMesh.rotation.x = -Math.PI / 2;
  medMesh.position.y = 0.0121;
  spin.add(medMesh);

  // Glossy white resin glue bead where the 16 quills root into the cork rim
  const glueBead = new Mesh(
    new TorusGeometry(0.0113, 0.0014, 8, 28),
    new MeshStandardMaterial({ color: '#F8F7F2', roughness: 0.26, metalness: 0.04, emissive: '#FFFFFF', emissiveIntensity: 0.14 })
  );
  glueBead.rotation.x = Math.PI / 2;
  glueBead.position.y = 0.0116;
  spin.add(glueBead);

  // 3. 16 Goose Feather Quills + 16 Overlapping Asymmetric Goose Feather Vanes (true BWF cone)
  const N = 16;
  const rBase = 0.0104;
  const yBase = 0.0098;
  const rTop = 0.0332;
  const yTop = 0.0758;
  const dr = rTop - rBase;
  const dy = yTop - yBase;
  const quillLen = Math.hypot(dr, dy);
  const flareAngle = Math.atan2(dr, dy); // ~19 deg outward flare

  // High-resolution procedural goose-feather vane texture (crisp alpha cutout + diagonal barbs + ivory rachis)
  const featherTex = textTexture(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // Asymmetric real goose-feather outline (wider trailing edge on right, narrower leading edge on left)
    const drawShape = () => {
      g.beginPath();
      g.moveTo(w * 0.42, h * 0.99);
      // Left (leading) edge: slimmer curve
      g.bezierCurveTo(w * 0.24, h * 0.84, w * 0.14, h * 0.48, w * 0.16, h * 0.16);
      // Asymmetric diagonal-rounded natural feather tip
      g.bezierCurveTo(w * 0.18, h * 0.04, w * 0.44, h * 0.01, w * 0.68, h * 0.03);
      g.bezierCurveTo(w * 0.86, h * 0.05, w * 0.94, h * 0.15, w * 0.92, h * 0.30);
      // Right (trailing) edge: fuller plumage tapering smoothly to base
      g.bezierCurveTo(w * 0.90, h * 0.56, w * 0.78, h * 0.84, w * 0.52, h * 0.99);
      g.closePath();
    };

    g.save();
    drawShape();
    g.clip();

    // Pure bright snow-white plumage with subtle warm ivory shading near base
    const bodyGrd = g.createLinearGradient(0, h, 0, 0);
    bodyGrd.addColorStop(0, '#EFECE2');
    bodyGrd.addColorStop(0.22, '#FBFBF8');
    bodyGrd.addColorStop(0.65, '#FFFFFF');
    bodyGrd.addColorStop(1, '#F8FAFC');
    g.fillStyle = bodyGrd;
    g.fillRect(0, 0, w, h);

    // Delicate diagonal feather barbs radiating from central rachis
    const rachisX = (y) => w * (0.45 + 0.02 * Math.sin((y / h) * Math.PI));
    g.lineWidth = 1.4;
    for (let y = h * 0.96; y > h * 0.05; y -= 5.5) {
      const rx = rachisX(y);
      g.strokeStyle = 'rgba(203, 213, 225, 0.42)';
      // Left barbs
      g.beginPath();
      g.moveTo(rx, y);
      g.quadraticCurveTo(rx - 38, y - 16, rx - 82, y - 42);
      g.stroke();
      // Right barbs
      g.beginPath();
      g.moveTo(rx, y);
      g.quadraticCurveTo(rx + 56, y - 20, rx + 124, y - 50);
      g.stroke();
    }

    // Subtle soft shading near trailing edge for crisp shingle separation between adjacent feathers
    const edgeGrd = g.createLinearGradient(0, 0, w, 0);
    edgeGrd.addColorStop(0, 'rgba(203, 213, 225, 0.22)');
    edgeGrd.addColorStop(0.18, 'rgba(255, 255, 255, 0)');
    edgeGrd.addColorStop(0.84, 'rgba(255, 255, 255, 0)');
    edgeGrd.addColorStop(1, 'rgba(186, 200, 218, 0.34)');
    g.fillStyle = edgeGrd;
    g.fillRect(0, 0, w, h);

    // Bright ivory central rachis (quill shaft running through the vane)
    g.strokeStyle = '#F3EFE4';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(w * 0.46, h);
    g.quadraticCurveTo(w * 0.47, h * 0.5, w * 0.44, h * 0.06);
    g.stroke();
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(w * 0.45, h);
    g.quadraticCurveTo(w * 0.46, h * 0.5, w * 0.435, h * 0.06);
    g.stroke();

    // Two subtle natural micro-splits on the right trailing vane edge
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    for (const ny of [0.34, 0.62]) {
      g.beginPath();
      g.moveTo(w, h * ny);
      g.lineTo(w * 0.78, h * (ny + 0.032));
      g.lineTo(w, h * (ny + 0.018));
      g.closePath();
      g.fill();
    }
    g.restore();
  });

  // Build 16 quills + 16 curved shingled feather vanes and merge into 2 lightweight draw calls
  const quillParts = [];
  const vaneParts = [];
  const baseQuill = new CylinderGeometry(0.00044, 0.00095, quillLen, 6, 1);
  baseQuill.translate(0, quillLen / 2, 0);

  // Curved single feather vane patch (starts at 36% up the quill -> open lattice below, lush crown above!)
  const vaneH = 0.046;
  const vaneW = 0.0198;
  const baseVane = new PlaneGeometry(vaneW, vaneH, 4, 8);
  const vp = baseVane.attributes.position;
  for (let k = 0; k < vp.count; k++) {
    const x = vp.getX(k);
    const y = vp.getY(k);
    const u = clamp(x / (vaneW * 0.5), -1, 1); // -1..1
    const v = clamp((y + vaneH * 0.5) / vaneH, 0, 1); // 0..1
    // Gentle inward camber across width + subtle graceful outward flare near tip
    const zCurve = -0.0018 * (1 - u * u) + 0.0022 * Math.pow(v, 2.2);
    vp.setXYZ(k, x + 0.0012, y, zCurve);
  }
  baseVane.computeVertexNormals();
  // Position vane along upper 64% of the quill
  baseVane.translate(0, quillLen * 0.37 + vaneH * 0.5, 0.0004);
  // Shingle twist (+17 deg) around quill axis so each feather overlaps its neighbor clockwise
  baseVane.rotateY(17 * deg);

  const dummy = new Object3D();
  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2;
    dummy.position.set(Math.sin(theta) * rBase, yBase, Math.cos(theta) * rBase);
    dummy.rotation.set(0, theta, 0);
    dummy.rotateX(flareAngle);
    dummy.updateMatrix();

    const qg = baseQuill.clone();
    qg.applyMatrix4(dummy.matrix);
    quillParts.push(qg);

    const vg = baseVane.clone();
    vg.applyMatrix4(dummy.matrix);
    vaneParts.push(vg);
  }
  baseQuill.dispose();
  baseVane.dispose();

  const mergedQuills = mergeGeometries(quillParts, false);
  for (const g of quillParts) g.dispose();
  const quillsMesh = new Mesh(
    mergedQuills,
    new MeshStandardMaterial({
      color: '#F4F1E8',
      roughness: 0.44,
      metalness: 0.02,
      emissive: '#FFFFFF',
      emissiveIntensity: 0.2,
    })
  );
  quillsMesh.castShadow = true;
  spin.add(quillsMesh);

  const mergedVanes = mergeGeometries(vaneParts, false);
  for (const g of vaneParts) g.dispose();
  const vanesMesh = new Mesh(
    mergedVanes,
    new MeshStandardMaterial({
      map: featherTex,
      alphaTest: 0.36,
      side: DoubleSide,
      roughness: 0.52,
      metalness: 0.0,
      emissive: '#F4F7FF',
      emissiveIntensity: 0.30,
    })
  );
  vanesMesh.castShadow = true;
  spin.add(vanesMesh);

  // 4. Twin woven cotton stitching rings binding the 16 quills (classic BWF double-stitch look)
  const stitchTex = textTexture(256, 32, (g, w, h) => {
    g.fillStyle = '#F3F1EA';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#94A3B8';
    for (let i = 0; i < 16; i++) {
      const x = (i / 16) * w;
      g.fillRect(x, 0, 3, h);
      g.fillStyle = 'rgba(148,163,184,0.38)';
      g.fillRect(x + 6, 0, 2, h);
      g.fillStyle = '#94A3B8';
    }
  });
  stitchTex.wrapS = RepeatWrapping;
  const stitchMat = new MeshStandardMaterial({
    map: stitchTex,
    roughness: 0.48,
    metalness: 0.0,
    emissive: '#E2E8F0',
    emissiveIntensity: 0.16,
  });
  for (const [yPos, rad, tube] of [
    [0.0224, 0.0149, 0.0011],
    [0.0346, 0.0191, 0.00125],
  ]) {
    const ring = new Mesh(new TorusGeometry(rad, tube, 6, 32), stitchMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = yPos;
    spin.add(ring);
  }

  return { root, spin };
}

// ------------------------------------------------------------------ Tournament Officials & Chairs

function buildUmpireChair(tabletTex) {
  const frameM = new MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.36, metalness: 0.42 });
  const rubberM = new MeshStandardMaterial({ color: '#1E293B', roughness: 0.88 });
  const padM = new MeshStandardMaterial({ color: '#2563eb', roughness: 0.68, metalness: 0.0 });
  const trimM = new MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45, metalness: 0.1 });
  const deskM = new MeshStandardMaterial({ color: '#94a3b8', roughness: 0.42, metalness: 0.35 });

  const chair = new Group();
  const seatY = 1.46;

  // 4 sturdy splayed tubular A-frame legs (wider at bottom for BWF stability)
  const legDefs = [
    [-0.27, -0.25, -0.35, -0.34],
    [0.27, -0.25, 0.35, -0.34],
    [-0.27, 0.25, -0.33, 0.34],
    [0.27, 0.25, 0.33, 0.34],
  ];
  const legGeo = new CylinderGeometry(0.022, 0.024, 1, 8);
  const footGeo = new CylinderGeometry(0.036, 0.04, 0.03, 8);
  const vA = new Vector3();
  const vB = new Vector3();
  const vDir = new Vector3();
  const qLeg = new Quaternion();

  for (const [tx, tz, bx, bz] of legDefs) {
    vA.set(bx, 0.015, bz);
    vB.set(tx, seatY, tz);
    const len = vA.distanceTo(vB);
    vDir.subVectors(vB, vA).normalize();
    qLeg.setFromUnitVectors(UP, vDir);
    const leg = new Mesh(legGeo, frameM);
    leg.position.copy(vA).add(vB).multiplyScalar(0.5);
    leg.scale.set(1, len, 1);
    leg.quaternion.copy(qLeg);
    leg.castShadow = true;
    chair.add(leg);

    const foot = new Mesh(footGeo, rubberM);
    foot.position.set(bx, 0.015, bz);
    chair.add(foot);
  }

  // Horizontal cross-bracing on left, right, and rear
  const braceH = [0.42, 0.92];
  for (const bh of braceH) {
    const t = bh / seatY;
    const xW = lerp(0.68, 0.54, t);
    const zW = lerp(0.68, 0.50, t);
    const sideBarGeo = new CylinderGeometry(0.014, 0.014, zW, 6);
    for (const sx of [-1, 1]) {
      const sb = new Mesh(sideBarGeo, frameM);
      sb.rotation.x = Math.PI / 2;
      sb.position.set(sx * (xW / 2), bh, 0);
      chair.add(sb);
    }
  }

  // Built-in 5-rung climbing ladder on the rear face (-Z away from court)
  for (let r = 0; r < 5; r++) {
    const ry = 0.24 + r * 0.24;
    const t = ry / seatY;
    const wBar = lerp(0.70, 0.54, t);
    const rz = -lerp(0.34, 0.25, t);
    const rung = new Mesh(new CylinderGeometry(0.015, 0.015, wBar, 6), frameM);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, ry, rz);
    chair.add(rung);
  }

  // Elevated footrest bar in front (+Z toward court)
  const footRest = new Mesh(new BoxGeometry(0.54, 0.035, 0.14), deskM);
  footRest.position.set(0, 1.12, 0.37);
  chair.add(footRest);

  // Padded ergonomic seat cushion + tall contoured backrest + subtle BWF accent trim
  const seat = new Mesh(new BoxGeometry(0.56, 0.06, 0.42), padM);
  seat.position.set(0, seatY - 0.02, -0.03);
  seat.castShadow = true;
  chair.add(seat);

  const back = new Mesh(new BoxGeometry(0.54, 0.56, 0.07), padM);
  back.position.set(0, seatY + 0.31, -0.24);
  back.rotation.x = -0.08;
  back.castShadow = true;
  chair.add(back);

  const backTrim = new Mesh(new BoxGeometry(0.545, 0.035, 0.075), trimM);
  backTrim.position.set(0, seatY + 0.56, -0.26);
  chair.add(backTrim);

  // Armrests on both sides
  for (const sx of [-1, 1]) {
    const post = new Mesh(new CylinderGeometry(0.015, 0.015, 0.26, 6), frameM);
    post.position.set(sx * 0.28, seatY + 0.13, 0.10);
    chair.add(post);
    const arm = new Mesh(new BoxGeometry(0.06, 0.035, 0.44), padM);
    arm.position.set(sx * 0.28, seatY + 0.26, -0.02);
    chair.add(arm);
  }

  // Front scoring desk tray + angled digital scoring tablet + gooseneck mic + bottle
  const tray = new Mesh(new BoxGeometry(0.62, 0.035, 0.24), deskM);
  tray.position.set(0, seatY + 0.29, 0.30);
  chair.add(tray);

  const tabletBezel = new Mesh(new BoxGeometry(0.28, 0.02, 0.20), rubberM);
  tabletBezel.position.set(0, seatY + 0.34, 0.30);
  tabletBezel.rotation.x = -0.34;
  chair.add(tabletBezel);

  const tabletScreen = new Mesh(
    new PlaneGeometry(0.25, 0.17),
    new MeshBasicMaterial({ map: tabletTex, toneMapped: false })
  );
  tabletScreen.position.set(0, seatY + 0.352, 0.295);
  tabletScreen.rotation.x = -Math.PI / 2 - 0.34;
  chair.add(tabletScreen);

  // Small microphone stand on right edge of tray
  const micStem = new Mesh(new CylinderGeometry(0.005, 0.006, 0.18, 5), frameM);
  micStem.position.set(-0.24, seatY + 0.38, 0.27);
  micStem.rotation.x = -0.25;
  chair.add(micStem);
  const micHead = new Mesh(new SphereGeometry(0.016, 6, 5), rubberM);
  micHead.position.set(-0.24, seatY + 0.46, 0.24);
  chair.add(micHead);

  // Small water bottle on left edge of tray
  const bottle = new Mesh(new CylinderGeometry(0.026, 0.028, 0.15, 7), trimM);
  bottle.position.set(0.24, seatY + 0.38, 0.30);
  chair.add(bottle);

  return chair;
}

// Shared low BWF folding judge chair assets (silver tubular frame + royal blue cushions)
function createOfficialChairAssets() {
  return {
    chairFrameM: new MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.38, metalness: 0.42 }),
    chairSeatM: new MeshStandardMaterial({ color: '#2563eb', roughness: 0.72, metalness: 0.0 }),
    chairTrimM: new MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5, metalness: 0.1 }),
    legGeo: new CylinderGeometry(0.016, 0.016, 0.38, 6),
    seatGeo: new BoxGeometry(0.46, 0.04, 0.36),
    backGeo: new BoxGeometry(0.45, 0.44, 0.042),
    backTrimGeo: new BoxGeometry(0.455, 0.028, 0.048),
  };
}

function buildLowJudgeChair(A) {
  const chair = new Group();
  const seatY = 0.37;
  for (const [dx, dz] of [
    [-0.20, -0.17],
    [0.20, -0.17],
    [-0.20, 0.14],
    [0.20, 0.14],
  ]) {
    const leg = new Mesh(A.legGeo, A.chairFrameM);
    leg.position.set(dx, seatY / 2, dz);
    chair.add(leg);
  }
  const seat = new Mesh(A.seatGeo, A.chairSeatM);
  seat.position.set(0, seatY, -0.02);
  seat.castShadow = !isMobile;
  chair.add(seat);

  const back = new Mesh(A.backGeo, A.chairSeatM);
  back.position.set(0, seatY + 0.24, -0.20);
  back.rotation.x = -0.10;
  chair.add(back);

  const trim = new Mesh(A.backTrimGeo, A.chairTrimM);
  trim.position.set(0, seatY + 0.44, -0.22);
  chair.add(trim);
  return chair;
}

// ------------------------------------------------------------------ Manual 3D Flip Scoreboard & Table

function makeFlipCardTexture(val, bgHex, borderHex, isSet) {
  const w = isSet ? 128 : 256;
  const h = isSet ? 192 : 300;
  return textTexture(w, h, (g, cw, ch) => {
    g.fillStyle = bgHex;
    g.fillRect(0, 0, cw, ch);
    // Subtle card gradient sheen & binder holes at top
    const grd = g.createLinearGradient(0, 0, 0, ch);
    grd.addColorStop(0, 'rgba(255,255,255,0.16)');
    grd.addColorStop(0.48, 'rgba(255,255,255,0.02)');
    grd.addColorStop(0.5, 'rgba(0,0,0,0.22)');
    grd.addColorStop(1, 'rgba(0,0,0,0.08)');
    g.fillStyle = grd;
    g.fillRect(0, 0, cw, ch);

    g.strokeStyle = borderHex;
    g.lineWidth = isSet ? 6 : 8;
    g.strokeRect(4, 4, cw - 8, ch - 8);

    // Top ring holes
    g.fillStyle = '#0f172a';
    const holeR = isSet ? 7 : 10;
    for (const hx of [cw * 0.28, cw * 0.72]) {
      g.beginPath();
      g.arc(hx, isSet ? 18 : 22, holeR, 0, Math.PI * 2);
      g.fill();
    }

    // Crisp bold score numeral
    const txt = isSet ? String(val) : String(val).padStart(2, '0');
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 ${isSet ? 106 : 162}px ${FONT}`;
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = 10;
    g.fillText(txt, cw / 2, ch * 0.56);
    g.shadowBlur = 0;
  });
}

function buildFlipScoreboard() {
  const root = new Group();
  const frameM = new MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.36, metalness: 0.45 });
  const deskM = new MeshStandardMaterial({ color: '#1e293b', roughness: 0.55, metalness: 0.2 });
  const accentM = new MeshStandardMaterial({ color: '#10b981', roughness: 0.4, metalness: 0.15 });
  const boardBodyM = new MeshStandardMaterial({ color: '#0f172a', roughness: 0.55, metalness: 0.25 });
  const ringM = new MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.75 });
  const cardBackM = new MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.7, metalness: 0.0 });

  // Small official scorer table (1.16m x 0.54m, top at y = 0.74m)
  const tableH = 0.74;
  const legGeo = new CylinderGeometry(0.017, 0.017, tableH, 6);
  for (const [lx, lz] of [
    [-0.52, -0.22],
    [0.52, -0.22],
    [-0.52, 0.22],
    [0.52, 0.22],
  ]) {
    const leg = new Mesh(legGeo, frameM);
    leg.position.set(lx, tableH / 2, lz);
    root.add(leg);
  }
  const top = new Mesh(new BoxGeometry(1.18, 0.042, 0.54), deskM);
  top.position.set(0, tableH, 0);
  top.castShadow = !isMobile;
  top.receiveShadow = true;
  root.add(top);

  const frontSkirt = new Mesh(new BoxGeometry(1.12, 0.26, 0.025), deskM);
  frontSkirt.position.set(0, tableH - 0.15, 0.24);
  root.add(frontSkirt);

  const frontTrim = new Mesh(new BoxGeometry(1.12, 0.03, 0.03), accentM);
  frontTrim.position.set(0, tableH - 0.04, 0.245);
  root.add(frontTrim);

  // Desktop manual flip-scoreboard A-frame resting cleanly on front of table
  const boardGroup = new Group();
  boardGroup.position.set(0, tableH + 0.021, 0.06);
  root.add(boardGroup);

  const basePlate = new Mesh(new BoxGeometry(1.02, 0.024, 0.26), boardBodyM);
  basePlate.position.set(0, 0.012, 0);
  boardGroup.add(basePlate);

  // Tilted A-frame panels (front tilted slightly back so elevated camera reads scores effortlessly)
  const tilt = -0.18;
  const frontFrame = new Group();
  frontFrame.position.set(0, 0.22, 0.03);
  frontFrame.rotation.x = tilt;
  boardGroup.add(frontFrame);

  const backing = new Mesh(new BoxGeometry(0.98, 0.42, 0.028), boardBodyM);
  backing.castShadow = !isMobile;
  frontFrame.add(backing);

  const rearProp = new Mesh(new BoxGeometry(0.96, 0.41, 0.022), boardBodyM);
  rearProp.position.set(0, 0.21, -0.055);
  rearProp.rotation.x = 0.24;
  boardGroup.add(rearProp);

  // Metallic binder rings along top spine
  const ringGeo = new TorusGeometry(0.022, 0.0045, 6, 14);
  for (const rx of [-0.39, -0.23, -0.10, -0.04, 0.04, 0.10, 0.23, 0.39]) {
    const ring = new Mesh(ringGeo, ringM);
    ring.position.set(rx, 0.215, 0.005);
    ring.rotation.y = Math.PI / 2;
    frontFrame.add(ring);
  }

  // "SETS" label plate below the 2 small set cards
  const setsLabelTex = textTexture(160, 44, (g, w, h) => {
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#94a3b8';
    g.font = `800 22px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('VÁN · SETS', w / 2, h / 2 + 1);
  });
  const setsLabel = new Mesh(
    new PlaneGeometry(0.24, 0.065),
    new MeshBasicMaterial({ map: setsLabelTex, toneMapped: false })
  );
  setsLabel.position.set(0, -0.135, 0.017);
  frontFrame.add(setsLabel);

  const texCache = new Map();
  const getTex = (slotKey, val, bgHex, borderHex, isSet) => {
    const k = `${slotKey}:${val}`;
    if (!texCache.has(k)) texCache.set(k, makeFlipCardTexture(val, bgHex, borderHex, isSet));
    return texCache.get(k);
  };

  // Build 4 physical flip-card slots: Blue big (p0), Blue set (g0), Red set (g1), Red big (p1)
  const slotDefs = [
    { key: 'p0', x: -0.31, y: -0.01, w: 0.30, h: 0.35, bg: '#1d4ed8', border: '#60a5fa', isSet: false },
    { key: 'g0', x: -0.068, y: 0.045, w: 0.125, h: 0.21, bg: '#1e3a8a', border: '#93c5fd', isSet: true },
    { key: 'g1', x: 0.068, y: 0.045, w: 0.125, h: 0.21, bg: '#991b1b', border: '#fca5a5', isSet: true },
    { key: 'p1', x: 0.31, y: -0.01, w: 0.30, h: 0.35, bg: '#dc2626', border: '#fca5a5', isSet: false },
  ];

  const slots = {};
  for (const def of slotDefs) {
    const initTex = getTex(def.key, 0, def.bg, def.border, def.isSet);
    const backMat = new MeshStandardMaterial({ map: initTex, roughness: 0.55, metalness: 0.0 });
    const frontMat = new MeshStandardMaterial({ map: initTex, roughness: 0.55, metalness: 0.0 });

    const backMesh = new Mesh(new PlaneGeometry(def.w, def.h), backMat);
    backMesh.position.set(def.x, def.y, 0.017);
    frontFrame.add(backMesh);

    // Top-hinged pivot so card physically flips upward over the binder rings via rotation.x
    const flipPivot = new Group();
    flipPivot.position.set(def.x, def.y + def.h / 2, 0.022);
    frontFrame.add(flipPivot);

    const frontMesh = new Mesh(new PlaneGeometry(def.w, def.h), frontMat);
    frontMesh.position.set(0, -def.h / 2, 0.001);
    flipPivot.add(frontMesh);

    const rearMesh = new Mesh(new PlaneGeometry(def.w, def.h), cardBackM);
    rearMesh.position.set(0, -def.h / 2, -0.001);
    rearMesh.rotation.y = Math.PI;
    flipPivot.add(rearMesh);

    slots[def.key] = {
      def,
      value: 0,
      target: 0,
      flipping: false,
      t: 0,
      dur: 0.44,
      backMat,
      frontMat,
      flipPivot,
    };
  }

  const triggerSlot = (key, nextVal) => {
    const s = slots[key];
    if (!s || s.target === nextVal) return false;
    const prevVal = s.target;
    s.target = nextVal;
    s.backMat.map = getTex(s.def.key, nextVal, s.def.bg, s.def.border, s.def.isSet);
    s.backMat.needsUpdate = true;
    s.frontMat.map = getTex(s.def.key, prevVal, s.def.bg, s.def.border, s.def.isSet);
    s.frontMat.needsUpdate = true;
    s.flipping = true;
    s.t = 0;
    s.flipPivot.rotation.x = 0;
    return true;
  };

  return {
    root,
    setScore(p0, p1, g0, g1) {
      const fp0 = triggerSlot('p0', p0);
      const fg0 = triggerSlot('g0', g0);
      const fp1 = triggerSlot('p1', p1);
      const fg1 = triggerSlot('g1', g1);
      if (fp0 || fg0) return 0;
      if (fp1 || fg1) return 1;
      return -1;
    },
    update(dt) {
      for (const s of Object.values(slots)) {
        if (!s.flipping) continue;
        s.t += dt;
        const u = Math.min(1, s.t / s.dur);
        // Smooth ease-in-out physical card flip up and over the top rings
        const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        s.flipPivot.rotation.x = -eased * Math.PI;
        if (u >= 1) {
          s.flipping = false;
          s.value = s.target;
          s.flipPivot.rotation.x = 0;
          s.frontMat.map = getTex(s.def.key, s.target, s.def.bg, s.def.border, s.def.isSet);
          s.frontMat.needsUpdate = true;
        }
      }
    },
    dispose() {
      setsLabelTex.dispose();
      for (const tex of texCache.values()) tex.dispose();
      texCache.clear();
    },
  };
}

// ------------------------------------------------------------------ Digital Arena LED Scoreboard

function buildDigitalScoreboard() {
  const root = new Group();
  const pillarM = new MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.65 });
  const cabinetM = new MeshStandardMaterial({ color: '#0f172a', roughness: 0.45, metalness: 0.55 });
  const bezelM = new MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.6 });
  const glowTrimM = new MeshBasicMaterial({ color: '#FACC15', toneMapped: false });

  // Two freestanding dark metallic columns rising from arena floor (straddling the LED ribbon cleanly)
  const colH = 2.66;
  const colGeo = new BoxGeometry(0.16, colH, 0.16);
  const footGeo = new BoxGeometry(0.36, 0.06, 0.36);
  for (const cx of [-1.72, 1.72]) {
    const col = new Mesh(colGeo, pillarM);
    col.position.set(cx, colH / 2, -0.08);
    root.add(col);
    const foot = new Mesh(footGeo, bezelM);
    foot.position.set(cx, 0.03, -0.08);
    root.add(foot);
  }

  // Main LED scoreboard cabinet centered at y = 1.84m (bottom y = 1.06m, cleanly above 0.76m ribbon)
  const boardY = 1.84;
  const cabW = 4.66;
  const cabH = 1.56;
  const cabinet = new Mesh(new BoxGeometry(cabW, cabH, 0.24), cabinetM);
  cabinet.position.set(0, boardY, 0);
  cabinet.castShadow = !isMobile;
  root.add(cabinet);

  // Subtle metallic frame edges + glowing gold LED top/bottom bars
  const trimTop = new Mesh(new BoxGeometry(cabW + 0.04, 0.045, 0.26), glowTrimM);
  trimTop.position.set(0, boardY + cabH / 2 + 0.015, 0);
  root.add(trimTop);
  const trimBot = new Mesh(new BoxGeometry(cabW + 0.04, 0.045, 0.26), glowTrimM);
  trimBot.position.set(0, boardY - cabH / 2 - 0.015, 0);
  root.add(trimBot);

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 336;
  const ctx = canvas.getContext('2d');
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;

  const screen = new Mesh(
    new PlaneGeometry(4.42, 1.38),
    new MeshBasicMaterial({ map: tex, toneMapped: false })
  );
  screen.position.set(0, boardY, 0.126);
  root.add(screen);

  const state = {
    names: ['Bạn', 'Đối thủ'],
    countries: ['VIE', 'VIE'],
    p0: 0,
    p1: 0,
    g0: 0,
    g1: 0,
    server: 0,
    flash0: 0,
    flash1: 0,
    dirty: true,
  };

  const fitName = (g, txt, maxW) => {
    const s = String(txt || '').trim() || 'PLAYER';
    if (g.measureText(s).width <= maxW) return s;
    let out = s;
    while (out.length > 2 && g.measureText(`${out}…`).width > maxW) out = out.slice(0, -1);
    return `${out}…`;
  };

  const redraw = () => {
    const g = ctx;
    const w = canvas.width;
    const h = canvas.height;

    // Deep LED matrix background
    g.fillStyle = '#040911';
    g.fillRect(0, 0, w, h);

    // Subtle LED scanlines
    g.fillStyle = 'rgba(255,255,255,0.025)';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);

    // Outer LED border
    g.strokeStyle = '#38BDF8';
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);

    // Top arena header bar
    g.fillStyle = '#0B3A92';
    g.fillRect(14, 14, w - 28, 52);
    g.fillStyle = '#FDE047';
    g.font = `800 24px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SATURDAY ARENA  ·  LIVE DIGITAL SCOREBOARD', w / 2, 41);

    // Left (Player 0) & Right (Opponent 1) name headers + serving dot
    const drawSide = (idx, x0, panelW, accentHex, flashK) => {
      const cx = x0 + panelW / 2;
      const isSrv = state.server === idx;
      const scoreVal = idx === 0 ? state.p0 : state.p1;

      // Name bar
      g.fillStyle = 'rgba(15, 23, 42, 0.92)';
      g.fillRect(x0, 78, panelW, 56);
      g.fillStyle = accentHex;
      g.fillRect(x0, 78, 8, 56);

      // Serving glowing dot
      if (isSrv) {
        g.save();
        g.shadowColor = '#facc15';
        g.shadowBlur = 16;
        g.fillStyle = '#facc15';
        g.beginPath();
        g.arc(x0 + 30, 106, 10, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else {
        g.fillStyle = 'rgba(148,163,184,0.22)';
        g.beginPath();
        g.arc(x0 + 30, 106, 8, 0, Math.PI * 2);
        g.fill();
      }

      // Crisp vector national flag badge right beside the serving dot
      drawCountryFlag(g, state.countries[idx] || 'VIE', x0 + 46, 92, 42, 28);

      g.fillStyle = '#f8fafc';
      g.font = `800 28px ${FONT}`;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      const label = fitName(g, state.names[idx], panelW - (isSrv ? 182 : 112));
      g.fillText(label, x0 + 98, 107);

      if (isSrv) {
        g.fillStyle = '#fde047';
        g.font = `800 16px ${FONT}`;
        g.textAlign = 'right';
        g.fillText('GIAO', x0 + panelW - 14, 107);
      }

      // Main LED score cell
      const boxY = 146;
      const boxH = 166;
      g.fillStyle = flashK > 0.01 ? `rgba(250, 204, 21, ${0.28 * flashK})` : '#02060d';
      g.fillRect(x0, boxY, panelW, boxH);
      g.strokeStyle = flashK > 0.01 ? '#fde047' : 'rgba(52, 211, 153, 0.55)';
      g.lineWidth = flashK > 0.01 ? 5 : 3;
      g.strokeRect(x0 + 1.5, boxY + 1.5, panelW - 3, boxH - 3);

      // Giant bright golden-white LED digits
      g.save();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `900 132px "JetBrains Mono", ${FONT}`;
      g.shadowColor = flashK > 0.01 ? '#fde047' : 'rgba(250, 204, 21, 0.65)';
      g.shadowBlur = 18 + flashK * 24;
      g.fillStyle = flashK > 0.01 ? '#ffffff' : '#fef08a';
      g.fillText(String(scoreVal).padStart(2, '0'), cx, boxY + boxH / 2 + 5);
      g.restore();
    };

    drawSide(0, 28, 396, '#10b981', state.flash0);
    drawSide(1, w - 28 - 396, 396, '#f97316', state.flash1);

    // Center SETS / VÁN column
    const midX = w / 2;
    g.fillStyle = '#071722';
    g.fillRect(midX - 78, 96, 156, 216);
    g.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    g.lineWidth = 3;
    g.strokeRect(midX - 78, 96, 156, 216);

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#38bdf8';
    g.font = `800 20px ${FONT}`;
    g.fillText('VÁN · SETS', midX, 128);

    g.fillStyle = '#ffffff';
    g.font = `900 50px "JetBrains Mono", ${FONT}`;
    g.fillText(`${state.g0} - ${state.g1}`, midX, 206);

    g.fillStyle = '#34d399';
    g.font = `800 20px ${FONT}`;
    g.fillText('VS', midX, 280);

    tex.needsUpdate = true;
    state.dirty = false;
  };

  redraw();

  return {
    root,
    setNames(names, countries) {
      const n0 = names?.[0] || 'Bạn';
      const n1 = names?.[1] || 'Đối thủ';
      const c0 = countries?.[0] || state.countries[0] || 'VIE';
      const c1 = countries?.[1] || state.countries[1] || 'VIE';
      if (state.names[0] !== n0 || state.names[1] !== n1 || state.countries[0] !== c0 || state.countries[1] !== c1) {
        state.names = [n0, n1];
        state.countries = [c0, c1];
        state.dirty = true;
      }
    },
    sync(p0, p1, g0, g1, server) {
      if (p0 > state.p0 || g0 > state.g0) state.flash0 = 1.0;
      if (p1 > state.p1 || g1 > state.g1) state.flash1 = 1.0;
      if (p0 !== state.p0 || p1 !== state.p1 || g0 !== state.g0 || g1 !== state.g1 || server !== state.server) {
        state.p0 = p0;
        state.p1 = p1;
        state.g0 = g0;
        state.g1 = g1;
        state.server = server;
        state.dirty = true;
      }
    },
    update(dt) {
      if (state.flash0 > 0) {
        state.flash0 = Math.max(0, state.flash0 - dt * 1.25);
        state.dirty = true;
      }
      if (state.flash1 > 0) {
        state.flash1 = Math.max(0, state.flash1 - dt * 1.25);
        state.dirty = true;
      }
      if (state.dirty) redraw();
    },
    dispose() {
      tex.dispose();
    },
  };
}

// ------------------------------------------------------------------ Sculpted Seated Human Crowd Geometries (60 FPS InstancedMesh)

function prepCrowdPart(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  geo.dispose();
  return g;
}

// Simplified spectators (about 1/4 of the triangles, same silhouette): on phones, and on computers
// that cannot keep up. In the stands they are only a few dozen pixels tall.
function buildCrowdGeometriesLite() {
  const merge = (parts) => {
    const list = parts.map(prepCrowdPart);
    const g = mergeGeometries(list, false);
    for (const p of list) p.dispose();
    return g;
  };
  const sides = (make) => [-1, 1].flatMap(make);

  const pelvis = new SphereGeometry(0.13, 6, 4);
  pelvis.scale(1.25, 0.64, 0.8);
  pelvis.translate(0, 0.085, -0.02);
  const legsGeo = merge([pelvis, ...sides((sx) => {
    const thigh = new CylinderGeometry(0.068, 0.057, 0.38, 5, 1, true);
    thigh.rotateX(Math.PI / 2);
    thigh.translate(sx * 0.092, 0.095, 0.15);
    const calf = new CylinderGeometry(0.056, 0.038, 0.42, 5);
    calf.translate(sx * 0.092, -0.07, 0.305);
    const shoe = new SphereGeometry(0.05, 5, 3);
    shoe.scale(0.75, 0.6, 1.7);
    shoe.translate(sx * 0.092, -0.255, 0.355);
    return [thigh, calf, shoe];
  })]);

  const trunk = new LatheGeometry([
    new Vector2(0.125, -0.15),
    new Vector2(0.120, -0.04),
    new Vector2(0.160, 0.14),
    new Vector2(0.148, 0.20),
    new Vector2(0.060, 0.245),
  ], 8);
  trunk.scale(1.16, 1.0, 0.78);
  const torsoGeo = merge([trunk, ...sides((sx) => {
    const sleeve = new CylinderGeometry(0.056, 0.048, 0.19, 5);
    sleeve.rotateZ(sx * 0.24);
    sleeve.translate(sx * 0.186, 0.145, 0);
    return [sleeve];
  })]);

  const neck = new CylinderGeometry(0.042, 0.052, 0.09, 5, 1, true);
  neck.translate(0, -0.085, -0.006);
  const cranium = new SphereGeometry(0.094, 8, 6);
  cranium.scale(0.9, 1.12, 0.98);
  cranium.translate(0, 0.002, 0.002);
  const headGeo = merge([neck, cranium]);

  const crown = new SphereGeometry(0.103, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.56);
  crown.scale(0.95, 1.05, 1.02);
  crown.translate(0, 0.018, -0.006);
  const backHair = new SphereGeometry(0.095, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.62);
  backHair.rotateX(-0.95);
  backHair.translate(0, 0.005, -0.018);
  const hairGeo = merge([crown, backHair]);

  const buildArm = (sx) => {
    const upper = new CylinderGeometry(0.039, 0.033, 0.17, 5, 1, true);
    upper.rotateZ(sx * 0.14);
    upper.translate(sx * 0.012, -0.08, 0);
    const forearm = new CylinderGeometry(0.033, 0.026, 0.19, 5, 1, true);
    forearm.rotateX(-0.62);
    forearm.translate(sx * 0.016, -0.222, 0.052);
    const hand = new SphereGeometry(0.032, 4, 3);
    hand.translate(sx * 0.012, -0.292, 0.104);
    return merge([upper, forearm, hand]);
  };
  return { legsGeo, torsoGeo, headGeo, hairGeo, armLGeo: buildArm(1), armRGeo: buildArm(-1) };
}

function buildCrowdGeometries() {
  // 1) Seated human lower body: sculpted hips/pelvis + bent thighs + knees + calves + shoes (static matrix!)
  const legParts = [];
  const pelvis = new CapsuleGeometry(0.115, 0.08, 3, 7);
  pelvis.rotateZ(Math.PI / 2);
  pelvis.scale(1.0, 0.72, 0.85);
  pelvis.translate(0, 0.085, -0.02);
  legParts.push(prepCrowdPart(pelvis));

  for (const sx of [-1, 1]) {
    const thigh = new CylinderGeometry(0.068, 0.056, 0.34, 7);
    thigh.rotateX(Math.PI / 2);
    thigh.translate(sx * 0.092, 0.095, 0.13);
    legParts.push(prepCrowdPart(thigh));

    const knee = new SphereGeometry(0.057, 7, 6);
    knee.translate(sx * 0.092, 0.092, 0.29);
    legParts.push(prepCrowdPart(knee));

    const calf = new CylinderGeometry(0.052, 0.038, 0.35, 7);
    calf.translate(sx * 0.092, -0.085, 0.305);
    legParts.push(prepCrowdPart(calf));

    const shoe = new CapsuleGeometry(0.036, 0.10, 2, 6);
    shoe.rotateX(Math.PI / 2);
    shoe.scale(1.05, 0.78, 1.0);
    shoe.translate(sx * 0.092, -0.255, 0.355);
    legParts.push(prepCrowdPart(shoe));
  }
  const legsGeo = mergeGeometries(legParts, false);
  for (const p of legParts) p.dispose();

  // 2) Anatomical sculpted torso + sloped shoulders + short-sleeve caps (NO boxy rectangles!)
  const torsoParts = [];
  const profile = [
    new Vector2(0.001, -0.15),
    new Vector2(0.125, -0.14),
    new Vector2(0.120, -0.04),
    new Vector2(0.145, 0.06),
    new Vector2(0.160, 0.14),
    new Vector2(0.148, 0.20),
    new Vector2(0.072, 0.24),
    new Vector2(0.001, 0.245),
  ];
  const trunk = new LatheGeometry(profile, 10);
  trunk.scale(1.16, 1.0, 0.78);
  torsoParts.push(prepCrowdPart(trunk));

  for (const sx of [-1, 1]) {
    const deltoid = new SphereGeometry(0.062, 7, 6);
    deltoid.scale(0.95, 1.0, 0.92);
    deltoid.translate(sx * 0.172, 0.178, -0.005);
    torsoParts.push(prepCrowdPart(deltoid));

    const sleeve = new CylinderGeometry(0.052, 0.046, 0.125, 7);
    sleeve.rotateZ(sx * 0.24);
    sleeve.translate(sx * 0.194, 0.125, 0.0);
    torsoParts.push(prepCrowdPart(sleeve));
  }
  const torsoGeo = mergeGeometries(torsoParts, false);
  for (const p of torsoParts) p.dispose();

  // 3) Anatomical human head: neck + cranium + jawline + nose bridge + ears
  const headParts = [];
  const neck = new CylinderGeometry(0.042, 0.052, 0.09, 7);
  neck.translate(0, -0.085, -0.006);
  headParts.push(prepCrowdPart(neck));

  const cranium = new SphereGeometry(0.094, 10, 8);
  cranium.scale(0.92, 1.05, 0.98);
  cranium.translate(0, 0.012, 0);
  headParts.push(prepCrowdPart(cranium));

  const jaw = new SphereGeometry(0.066, 8, 6);
  jaw.scale(0.84, 0.88, 0.94);
  jaw.translate(0, -0.032, 0.018);
  headParts.push(prepCrowdPart(jaw));

  const nose = new SphereGeometry(0.016, 5, 4);
  nose.translate(0, -0.004, 0.092);
  headParts.push(prepCrowdPart(nose));

  for (const sx of [-1, 1]) {
    const ear = new SphereGeometry(0.020, 6, 5);
    ear.scale(0.5, 1.15, 0.72);
    ear.translate(sx * 0.087, 0.004, -0.002);
    headParts.push(prepCrowdPart(ear));
  }
  const headGeo = mergeGeometries(headParts, false);
  for (const p of headParts) p.dispose();

  // 4) Sculpted contoured human hairdo (crown + back hair + subtle front fringe)
  const hairParts = [];
  const crown = new SphereGeometry(0.101, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
  crown.scale(0.95, 1.05, 1.02);
  crown.translate(0, 0.018, -0.006);
  hairParts.push(prepCrowdPart(crown));

  const backHair = new SphereGeometry(0.093, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62);
  backHair.rotateX(-0.95);
  backHair.translate(0, 0.005, -0.018);
  hairParts.push(prepCrowdPart(backHair));

  const fringe = new SphereGeometry(0.052, 7, 5);
  fringe.scale(1.38, 0.45, 0.62);
  fringe.translate(0, 0.086, 0.044);
  hairParts.push(prepCrowdPart(fringe));

  const hairGeo = mergeGeometries(hairParts, false);
  for (const p of hairParts) p.dispose();

  // 5) Anatomical bent arms + hands (origin at shoulder pivot, facing +Z)
  const buildArm = (sx) => {
    const parts = [];
    const upper = new CylinderGeometry(0.039, 0.033, 0.16, 7);
    upper.rotateZ(sx * 0.14);
    upper.translate(sx * 0.012, -0.08, 0.0);
    parts.push(prepCrowdPart(upper));

    const elbow = new SphereGeometry(0.033, 6, 5);
    elbow.translate(sx * 0.022, -0.158, 0.005);
    parts.push(prepCrowdPart(elbow));

    const forearm = new CylinderGeometry(0.032, 0.025, 0.165, 7);
    forearm.rotateX(-0.62);
    forearm.translate(sx * 0.016, -0.222, 0.052);
    parts.push(prepCrowdPart(forearm));

    const hand = new SphereGeometry(0.030, 6, 5);
    hand.scale(0.75, 1.1, 0.95);
    hand.translate(sx * 0.012, -0.292, 0.104);
    parts.push(prepCrowdPart(hand));

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
  };

  return {
    legsGeo,
    torsoGeo,
    headGeo,
    hairGeo,
    armLGeo: buildArm(1),
    armRGeo: buildArm(-1),
  };
}

// ------------------------------------------------------------------ renderer

// Automatic quality: when a device cannot keep up, lower the resolution step by step, as long as that
// really helps. Remembered for the next match of this visit.
const PIXEL_STEPS = [1, 0.85, 0.72, 0.6];
const SLOW_FRAME_MS = 21; // below about 48 frames a second
const auto = { step: 0, lite: isMobile, locked: false };

export class Renderer3D {
  constructor(container) {
    this.container = container;
    const dprCap = isMobile ? 1.5 : 2;
    this.dprCap = dprCap;
    this.gl = new WebGLRenderer({ antialias: !isMobile || (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    this.gl.debug.checkShaderErrors = import.meta.env.DEV; // the check blocks until every shader is compiled
    this.gl.outputColorSpace = SRGBColorSpace;
    this.gl.toneMapping = ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.3;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFSoftShadowMap;
    setMaxAnisotropy(this.gl.capabilities.getMaxAnisotropy());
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
    this.crowdFrame = 0;
    this.umpireSignal = { dir: 0, t: 0 };
    this.officials = [];
    this.officialFrame = 0;
    this.lastScoreKey = '';
    this.crowdFlashes = [];
    this.texts = [];
    this.names = ['Bạn', 'Đối thủ'];
    this.colors = ['#10B981', '#FF7A45'];
    this.courts = null;
    this.serveSide = null;
    this.landMark = null;
    this.prevReplay = false;

    this.speed = { last: 0, sum: 0, n: 0, from: performance.now() + 5000, before: 0 };
    this.warmT0 = 0; // when shader preparation started
    this.warm = false;
    this.frameNo = 0;
    this.athletes = []; // filled by setPlayers()
    this.buildScene();
  }

  // looks[i] (optional): { shirt, shorts, shoes, racket, racketAccent } colours from equipped gear
  // Supports both 2-player singles and 4-player doubles ([0: You, 1: OppA, 2: Partner, 3: OppB]).
  setPlayers(names, colors, looks, opts = {}) {
    this.names = names;
    const fallbackCols = ['#10B981', '#FF7A45', '#38BDF8', '#FB7185'];
    this.colors = names.map((_, i) => (colors && colors[i]) || fallbackCols[i % fallbackCols.length]);
    if (looks) this.looks = looks;
    const L = this.looks || [];
    for (const a of this.athletes) {
      this.scene.remove(a.root);
      a.dispose();
    }
    this.athletes = names.map((nm, i) => new PlayerRig({
      name: nm,
      color: this.colors[i],
      isBot: (i & 1) === 1,
      ...gearLook(L[i]),
    }));
    for (const a of this.athletes) this.scene.add(a.root);

    // Rebuild floor rings to match exact athlete count (2 in singles, 4 in doubles)
    for (const r of this.playerRings || []) {
      this.scene.remove(r);
      r.geometry?.dispose();
      r.material?.dispose();
    }
    this.playerRings = names.map((_, i) => {
      const r = new Mesh(
        new RingGeometry(0.34, 0.4, 40),
        new MeshBasicMaterial({ color: this.colors[i], transparent: true, opacity: i === 0 ? 0.65 : 0.42, depthWrite: false })
      );
      r.rotation.x = -Math.PI / 2;
      r.position.y = 0.012;
      this.scene.add(r);
      return r;
    });

    const boardNames = opts.teamLabels || (names.length >= 4
      ? [`${names[0]} / ${names[2]}`, `${names[1]} / ${names[3]}`]
      : [names[0], names[1]]);
    this.digitalBoard?.setNames(boardNames, opts.teamCountries);
  }

  pixelRatio() {
    return Math.max(0.75, Math.min(this.askedDpr || 1, this.dprCap) * PIXEL_STEPS[auto.step]);
  }

  // Crowd detail and shadow rate; cheap to switch during a match.
  applyLite() {
    this.gl.shadowMap.autoUpdate = !(auto.lite && auto.step > 0);
    if (this.crowdLite === auto.lite) return;
    this.crowdLite = auto.lite;
    const g = auto.lite ? buildCrowdGeometriesLite() : buildCrowdGeometries();
    const layers = [this.crowdLegs, this.crowdTorsos, this.crowdHeads, this.crowdHair, this.crowdArmsL, this.crowdArmsR];
    [g.legsGeo, g.torsoGeo, g.headGeo, g.hairGeo, g.armLGeo, g.armRGeo].forEach((geo, i) => {
      layers[i].geometry.dispose();
      layers[i].geometry = geo;
    });
  }

  // Averages two seconds of frames at a time and lowers the quality one step when they are slow.
  watchSpeed() {
    const s = this.speed;
    const now = performance.now();
    const gap = now - s.last;
    s.last = now;
    if (gap > 250 || now < s.from) {
      s.sum = s.n = 0; // just opened, tab hidden, or a one-off stall
      return;
    }
    s.sum += gap;
    s.n++;
    if (s.sum < 2000) return;
    const avg = s.sum / s.n;
    s.sum = s.n = 0;
    if (s.before) {
      // No real gain: the screen or the processor is the limit, so give the sharpness back.
      const helped = avg < s.before * 0.93;
      s.before = 0;
      if (!helped) {
        auto.step--;
        auto.locked = true;
        this.gl.setPixelRatio(this.pixelRatio());
        this.applyLite();
        return;
      }
    }
    if (auto.locked || avg < SLOW_FRAME_MS || auto.step >= PIXEL_STEPS.length - 1) return;
    auto.step++;
    auto.lite = true;
    s.before = avg;
    s.from = now + 600;
    this.gl.setPixelRatio(this.pixelRatio());
    this.applyLite();
  }

  // Shaders compile in the background on the first frames; drawing before they are done would freeze.
  shadersReady() {
    if (this.warm) return true;
    const now = performance.now();
    if (!this.warmT0) {
      this.warmT0 = now;
      this.gl.compile(this.scene, this.camera);
      return false;
    }
    this.warm = now - this.warmT0 > 2500 || this.gl.info.programs.every((p) => p.isReady());
    return this.warm;
  }

  resize(w, h, dpr) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.askedDpr = dpr;
    this.gl.setPixelRatio(this.pixelRatio());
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
    for (const a of this.athletes || []) {
      this.scene.remove(a.root);
      a.dispose();
    }
    if (this.umpire) {
      this.scene.remove(this.umpire.root);
      this.umpire.dispose();
    }
    for (const off of this.officials || []) {
      if (off.rig) {
        this.scene.remove(off.rig.root);
        off.rig.dispose();
      }
    }
    this.flipScoreboard?.dispose();
    this.digitalBoard?.dispose();
    this.scene.traverse((o) => {
      if (o.geometry && !o.isSkinnedMesh) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      }
    });
    this.ledTex?.dispose();
    this.tabletTex?.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
    this.gl.domElement.remove();
    this.overlay.remove();
  }

  // ------------------------------------------------------------------ scenery

  buildScene() {
    const S = this.scene;
    S.background = new Color('#0A2F78');
    // Soft arena depth fog pushed well behind the stands so bleachers & crowd stay bright and clear
    S.fog = new Fog('#0C3A90', 26, 64);

    // Bright, even BWF broadcast lighting: illuminates athlete skin, jerseys, stands, and officials cleanly
    S.add(new HemisphereLight(0xffffff, 0xb9d3ff, 1.3));
    S.add(new AmbientLight(0xffffff, 0.7));

    const sun = new DirectionalLight('#FFFFFF', 1.25);
    sun.position.set(-5, 16, 5);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    const sm = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(sm, sm);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 7, bottom: -7, near: 2, far: 35 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    S.add(sun, sun.target);

    // Camera-side angled directional key light: lights local player's back jersey AND Bot's face/chest
    const camFill = new DirectionalLight(0xffffff, 1.0);
    camFill.position.set(-11, 7.5, 2.5);
    camFill.target.position.set(0, 1.0, 0);
    S.add(camFill, camFill.target);

    // 2 Overhead BWF Broadcast Spotlights gently highlighting both court halves (no extra shadow maps -> 60 FPS)
    for (const sx of [-3.1, 3.1]) {
      const spot = new SpotLight('#FFFDF7', 18, 24, 0.78, 0.8, 1.3);
      spot.position.set(sx, 12.2, 0);
      spot.target.position.set(sx, 0, 0);
      spot.castShadow = false;
      S.add(spot, spot.target);
    }

    // Subtle far-side counter fill so opponent's back and sideline officials stay well-lit
    const fill = new DirectionalLight('#F8FAFC', 0.55);
    fill.position.set(10, 11, -5);
    S.add(fill);

    // arena floor: the same royal blue as the lobby hall, so the emerald court mat pops
    const floorTex = textTexture(512, 512, (g, w, h) => {
      g.fillStyle = '#0A3280';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 64; i++) {
        g.fillStyle = `rgba(255,255,255,${0.008 + Math.random() * 0.015})`;
        g.fillRect(0, i * 8, w, 1);
      }
    });
    floorTex.wrapS = floorTex.wrapT = RepeatWrapping;
    floorTex.repeat.set(8, 6);
    const floor = new Mesh(new PlaneGeometry(90, 60), new MeshStandardMaterial({ map: floorTex, roughness: 0.82 }));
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
      // blue run-off with a soft lit centre, emerald playing area with a sheen towards the net
      const runoff = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.58);
      runoff.addColorStop(0, '#1750B0');
      runoff.addColorStop(1, '#0B3788');
      g.fillStyle = runoff;
      g.fillRect(0, 0, w, h);
      const play = g.createLinearGradient(cx(-HALF), 0, cx(HALF), 0);
      play.addColorStop(0, '#0C6A49');
      play.addColorStop(0.5, '#128058');
      play.addColorStop(1, '#0C6A49');
      g.fillStyle = play;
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
        g.fillStyle = 'rgba(255,255,255,0.34)';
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
    const postM = new MeshStandardMaterial({ color: '#F2B71D', roughness: 0.4, metalness: 0.3 });
    for (const s of [-1, 1]) {
      const post = new Mesh(new CylinderGeometry(0.024, 0.024, NET_H, 10), postM);
      post.position.set(0, NET_H / 2, s * (DOUBLES_Z + 0.02));
      post.castShadow = true;
      S.add(post);
      const base = new Mesh(new BoxGeometry(0.5, 0.06, 0.22), postM);
      base.position.set(0, 0.03, s * (DOUBLES_Z + 0.08));
      S.add(base);
    }

    // ===== STANDS & LOW-POLY ANIMATED INSTANCED CROWD =====
    // Stands pushed outward slightly so LED boards sit flush at the foot of the bleachers,
    // leaving wide BWF-standard sideline & baseline corridors for officials.
    const standM = new MeshStandardMaterial({ color: '#123F8E', roughness: 0.85, metalness: 0.0 });
    const allChairs = [];
    const occupied = [];
    const ROWS = 6;
    const step = isMobile ? 0.84 : 0.74;
    const SIDE_Z0 = 7.25;
    const FAR_X0 = 10.55;

    for (let r = 0; r < ROWS; r++) {
      const hgt = (r + 1) * 0.48;
      // Left (-Z) and Right (+Z) side stands
      for (const s of [-1, 1]) {
        const zRow = s * (SIDE_Z0 + r * 0.88);
        const b = new Mesh(new BoxGeometry(20.6, hgt, 0.88), standM);
        b.position.set(0, hgt / 2, zRow);
        S.add(b);
        const baseYaw = s < 0 ? 0 : Math.PI; // facing +Z (left stand) or -Z (right stand)
        for (let x = -9.4; x <= 9.4; x += step) {
          const sx = x + (Math.random() - 0.5) * 0.08;
          const seatPos = { x: sx, y: hgt, z: zRow, yaw: baseYaw, row: r };
          allChairs.push(seatPos);
          // Leave ~12–14% seats naturally empty
          if (Math.random() > 0.13) occupied.push(seatPos);
        }
      }
      // Far end stand (+X)
      const xRow = FAR_X0 + r * 0.88;
      const e = new Mesh(new BoxGeometry(0.88, hgt, 15.2), standM);
      e.position.set(xRow, hgt / 2, 0);
      S.add(e);
      const farYaw = -Math.PI / 2; // facing -X toward court
      for (let z = -6.8; z <= 6.8; z += step) {
        const sz = z + (Math.random() - 0.5) * 0.08;
        const seatPos = { x: xRow, y: hgt, z: sz, yaw: farYaw, row: r };
        allChairs.push(seatPos);
        if (Math.random() > 0.13) occupied.push(seatPos);
      }
    }

    // Static stadium bucket seats (2 InstancedMeshes, matrices built ONCE -> zero per-frame CPU cost)
    const seatMat = new MeshStandardMaterial({ color: '#134596', roughness: 0.78, metalness: 0.0 });
    const seatBackMat = new MeshStandardMaterial({ color: '#1A55AE', roughness: 0.75, metalness: 0.0 });
    const seatPanIM = new InstancedMesh(new BoxGeometry(0.46, 0.06, 0.42), seatMat, allChairs.length);
    const seatBackIM = new InstancedMesh(new BoxGeometry(0.46, 0.36, 0.06), seatBackMat, allChairs.length);
    const dummy = new Object3D();
    for (let i = 0; i < allChairs.length; i++) {
      const ch = allChairs[i];
      const sinY = Math.sin(ch.yaw);
      const cosY = Math.cos(ch.yaw);
      dummy.rotation.set(0, ch.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(ch.x, ch.y + 0.03, ch.z);
      dummy.updateMatrix();
      seatPanIM.setMatrixAt(i, dummy.matrix);

      dummy.position.set(ch.x - sinY * 0.19, ch.y + 0.21, ch.z - cosY * 0.19);
      dummy.updateMatrix();
      seatBackIM.setMatrixAt(i, dummy.matrix);
    }
    seatPanIM.instanceMatrix.needsUpdate = true;
    seatBackIM.instanceMatrix.needsUpdate = true;
    S.add(seatPanIM, seatBackIM);

    // Sculpted seated low-poly human spectators (6 InstancedMesh layers -> locked 60 FPS!)
    const nCrowd = occupied.length;
    this.crowdLite = auto.lite;
    const crowdGeos = auto.lite ? buildCrowdGeometriesLite() : buildCrowdGeometries();
    const legM = new MeshStandardMaterial({ roughness: 0.86, metalness: 0.0 });
    const torsoM = new MeshStandardMaterial({ roughness: 0.76, metalness: 0.0 });
    const headM = new MeshStandardMaterial({ roughness: 0.75, metalness: 0.0 });
    const hairM = new MeshStandardMaterial({ roughness: 0.84, metalness: 0.0 });
    const armM = new MeshStandardMaterial({ roughness: 0.75, metalness: 0.0 });

    this.crowdLegs = new InstancedMesh(crowdGeos.legsGeo, legM, nCrowd);
    this.crowdTorsos = new InstancedMesh(crowdGeos.torsoGeo, torsoM, nCrowd);
    this.crowdHeads = new InstancedMesh(crowdGeos.headGeo, headM, nCrowd);
    this.crowdHair = new InstancedMesh(crowdGeos.hairGeo, hairM, nCrowd);
    this.crowdArmsL = new InstancedMesh(crowdGeos.armLGeo, armM, nCrowd);
    this.crowdArmsR = new InstancedMesh(crowdGeos.armRGeo, armM, nCrowd);

    // Mostly club blues and neutrals with a few warm accents: the stands read as one crowd and
    // the players stay the brightest thing on screen
    const crowdShirts = [
      '#1E3A8A', '#1E3A8A', '#24508F', '#24508F', '#3B6FB5', '#3B6FB5', '#5B8FCB',
      '#C9D3E0', '#C9D3E0', '#94A3B8', '#475569', '#334155', '#B9473F', '#C99A3A',
    ];
    const pantsPalette = ['#1e293b', '#334155', '#1e3a5f', '#27272a', '#374151', '#1f2937'];
    const skins = ['#f5cba7', '#e5b887', '#d4a373'];
    const hairs = ['#1c1917', '#292524', '#3f2e21', '#1e293b', '#44362e'];
    const col = new Color();

    this.crowd = occupied.map((s, i) => {
      // Stands sit in softer light than the court and fall off towards the back rows
      const rowDim = 0.8 - s.row * 0.06;
      const sc = 0.92 + Math.random() * 0.14;

      // Static seated lower body (built once -> zero per-frame CPU overhead)
      dummy.position.set(s.x, s.y + 0.04, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      this.crowdLegs.setMatrixAt(i, dummy.matrix);

      col.set(pantsPalette[(Math.random() * pantsPalette.length) | 0]).multiplyScalar(rowDim);
      this.crowdLegs.setColorAt(i, col);

      const shirtCol = crowdShirts[(Math.random() * crowdShirts.length) | 0];
      col.set(shirtCol).multiplyScalar(rowDim);
      this.crowdTorsos.setColorAt(i, col);

      const skinCol = skins[(Math.random() * skins.length) | 0];
      col.set(skinCol).multiplyScalar(Math.min(1, rowDim + 0.06));
      this.crowdHeads.setColorAt(i, col);
      this.crowdArmsL.setColorAt(i, col);
      this.crowdArmsR.setColorAt(i, col);

      col.set(hairs[(Math.random() * hairs.length) | 0]).multiplyScalar(Math.min(1, rowDim + 0.04));
      this.crowdHair.setColorAt(i, col);

      return {
        x: s.x,
        y: s.y,
        z: s.z,
        yaw: s.yaw,
        sinY: Math.sin(s.yaw),
        cosY: Math.cos(s.yaw),
        scale: sc,
        ph: Math.random() * 6.28,
        sp: 2.2 + Math.random() * 2.4,
        fan: Math.random(),
        curHeadYaw: 0,
      };
    });
    this.crowdLegs.instanceMatrix.needsUpdate = true;
    S.add(this.crowdLegs, this.crowdTorsos, this.crowdHeads, this.crowdHair, this.crowdArmsL, this.crowdArmsR);
    this.dummy = dummy;

    // walls and a big screen at the far end
    const wallM = new MeshStandardMaterial({ color: '#10409A', roughness: 0.95 });
    const far = new Mesh(new PlaneGeometry(42, 14), wallM);
    far.position.set(16.8, 7, 0);
    far.rotation.y = -Math.PI / 2;
    S.add(far);
    for (const s of [-1, 1]) {
      const side = new Mesh(new PlaneGeometry(52, 14), wallM);
      side.position.set(0, 7, s * 13.2);
      side.rotation.y = s > 0 ? Math.PI : 0;
      S.add(side);
    }
    const screenTex = textTexture(1024, 384, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, w, h);
      grd.addColorStop(0, '#0B49B4');
      grd.addColorStop(1, '#062468');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.textAlign = 'center';
      g.fillStyle = '#FDE047';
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
    screen.position.set(16.7, 5.1, 0);
    screen.rotation.y = -Math.PI / 2;
    S.add(screen);

    // ceiling light rigs + subtle downward BWF spotlight cone haze
    const lampM = new MeshBasicMaterial({ color: '#FFF8E6', toneMapped: false });
    const beamM = new MeshBasicMaterial({
      color: '#CFE8FF',
      transparent: true,
      opacity: 0.032,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const beamGeo = new CylinderGeometry(0.45, 2.8, 9.5, 10, 1, true);
    for (const x of [-5.5, -1.8, 1.8, 5.5]) {
      for (const z of [-4.2, 4.2]) {
        const lamp = new Mesh(new BoxGeometry(1.4, 0.08, 0.5), lampM);
        lamp.position.set(x, 11.8, z);
        S.add(lamp);
      }
    }
    // Floodlight banks above the stands, like the lobby hall (lamps are one InstancedMesh)
    const bankPos = [];
    for (const s of [-1, 1]) for (const x of [-5, 1, 7]) bankPos.push([x, 8.6, s * 12.6, s > 0 ? Math.PI : 0]);
    for (const z of [-8.4, 8.4]) bankPos.push([16.2, 8.6, z, -Math.PI / 2]);
    const COLS = 5;
    const ROWS_L = 2;
    const bulbs = new InstancedMesh(new CircleGeometry(0.2, 16), new MeshBasicMaterial({ color: '#FFFFFF', toneMapped: false, fog: false }), bankPos.length * COLS * ROWS_L);
    const frameM = new MeshStandardMaterial({ color: '#0A2A66', roughness: 0.6 });
    const haloTex = textTexture(128, 128, (g, w) => {
      const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      grd.addColorStop(0, 'rgba(225,240,255,0.75)');
      grd.addColorStop(0.35, 'rgba(150,200,255,0.24)');
      grd.addColorStop(1, 'rgba(120,180,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, w);
    });
    const haloM = new SpriteMaterial({ map: haloTex, blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    let bi = 0;
    for (const [x, y, z, ry] of bankPos) {
      const frame = new Mesh(new BoxGeometry(2.7, 1.2, 0.16), frameM);
      frame.position.set(x, y, z);
      frame.rotation.y = ry;
      S.add(frame);
      const halo = new Sprite(haloM);
      halo.scale.set(6.4, 4.2, 1);
      halo.position.set(x + Math.sin(ry) * 0.4, y, z + Math.cos(ry) * 0.4);
      S.add(halo);
      for (let r = 0; r < ROWS_L; r++) {
        for (let c = 0; c < COLS; c++) {
          const off = (c - (COLS - 1) / 2) * 0.51;
          dummy.position.set(x + Math.cos(ry) * off + Math.sin(ry) * 0.1, y + (r - 0.5) * 0.52, z - Math.sin(ry) * off + Math.cos(ry) * 0.1);
          dummy.rotation.set(0, ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bulbs.setMatrixAt(bi++, dummy.matrix);
        }
      }
    }
    S.add(bulbs);
    for (const bx of [-3.1, 3.1]) {
      const cone = new Mesh(beamGeo, beamM);
      cone.position.set(bx, 7.1, 0);
      S.add(cone);
    }

    // LED boards pushed flush right against the foot of the stands for wide BWF sideline corridors
    this.ledTex = textTexture(1024, 96, (g, w, h) => {
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1D6BE8');
      bg.addColorStop(1, '#0A3A9C');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#FACC15';
      g.fillRect(0, 0, w, 5);
      g.fillRect(0, h - 5, w, 5);
      g.textBaseline = 'middle';
      g.font = `800 52px ${FONT}`;
      const parts = [
        ['SATURDAY BADMINTON CLUB', '#FFFFFF'],
        ['  ✦  ', '#FDE68A'],
        ['ĐẤU CẦU', '#FDE047'],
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
    board(13.5, 9.95, 0, -Math.PI / 2);
    board(19.8, 0, -6.68, 0);
    board(19.8, 0, 6.68, Math.PI);

    // ===== DIGITAL ARENA LED SCOREBOARD (CENTERED BEHIND FAR BASELINE, FACING PLAYER CAMERA) =====
    this.digitalBoard = buildDigitalScoreboard();
    this.digitalBoard.root.position.set(9.82, 0, 0);
    this.digitalBoard.root.rotation.y = -Math.PI / 2;
    this.digitalBoard.setNames(this.names);
    S.add(this.digitalBoard.root);

    // ===== MAIN UMPIRE (HIGH BWF CHAIR, LEFT OF NET) =====
    this.tabletCanvas = document.createElement('canvas');
    this.tabletCanvas.width = 256;
    this.tabletCanvas.height = 160;
    this.tabletTex = new CanvasTexture(this.tabletCanvas);
    this.tabletTex.colorSpace = SRGBColorSpace;
    this.drawUmpireTablet(0, 0);

    const umpireZ = -DOUBLES_Z - 1.25;
    const chair = buildUmpireChair(this.tabletTex);
    chair.position.set(0, 0, umpireZ);
    S.add(chair);

    this.umpire = new PlayerRig({
      name: 'UMPIRE',
      color: '#f8fafc',
      ...UNIFORM_WHITE,
      racket: false,
      isUmpire: true,
    });
    this.umpire.root.position.set(0, 1.09, umpireZ + 0.03);
    this.umpire.root.rotation.y = -Math.PI / 2; // facing +Z across net
    this.umpire.tgt.headYaw = 0;
    this.umpire.tgt.headUp = 0;
    this.umpire.tgt.pointDir = 0;
    this.umpire.blend(0.016, false);
    this.umpire.apply(0.016, true);
    S.add(this.umpire.root);

    // ===== REAL 3D HUMAN OFFICIALS (SERVICE JUDGE + SCOREKEEPER + 4 LINE JUDGES) =====
    // Every official clones the exact same 3D human FBX/GLB model (SkeletonUtils.clone via PlayerRig)
    // in unified bright BWF tournament uniforms.
    const chairAssets = createOfficialChairAssets();
    this.officials = [];
    const lowSeatRigY = 0.0;
    const addOfficial = (x, z, chairYaw, role, uniform) => {
      const ch = buildLowJudgeChair(chairAssets);
      ch.position.set(x, 0, z);
      ch.rotation.y = chairYaw;
      S.add(ch);

      const rig = new PlayerRig({
        name: role.toUpperCase(),
        color: uniform.shirt,
        ...uniform,
        racket: false,
        isUmpire: true,
        castShadow: !isMobile || role === 'service' || role === 'scorer',
      });
      // Slight forward offset (+0.04m along chair facing) so back clears backrest & thighs sit cleanly on top of cushion
      const fwdOff = 0.04;
      rig.root.position.set(x + Math.sin(chairYaw) * fwdOff, lowSeatRigY, z + Math.cos(chairYaw) * fwdOff);
      rig.root.rotation.y = chairYaw - Math.PI / 2;
      rig.tgt.headYaw = 0;
      rig.tgt.headUp = 0;
      rig.tgt.officialSignal = 'none';
      rig.blend(0.016, false);
      rig.apply(0.016, true);
      S.add(rig.root);

      const entry = {
        rig,
        x,
        z,
        baseYaw: chairYaw,
        role,
        signal: 'none',
        signalT: 0,
        flipT: 0,
        flipDur: 0.62,
        flipSide: 0,
        yaw: 0,
      };
      this.officials.push(entry);
      return entry;
    };


    // 1) Service Judge seated opposite the Main Umpire at the right net post
    addOfficial(0, DOUBLES_Z + 1.35, Math.PI, 'service', UNIFORM_SKY);

    // 2) Manual Flip Scoreboard Table + Scorekeeper Official right beside the net (right sideline)
    const scorerYaw = Math.PI + 0.34; // angled toward court & player camera for clear scoreboard view
    const deskX = 1.82;
    const deskZ = DOUBLES_Z + 1.24;
    this.flipScoreboard = buildFlipScoreboard();
    this.flipScoreboard.root.position.set(deskX, 0, deskZ);
    this.flipScoreboard.root.rotation.y = scorerYaw;
    S.add(this.flipScoreboard.root);

    // Seat the Scorekeeper directly behind the desk facing the flip scoreboard & court
    const seatBackOff = 0.56;
    const scorerX = deskX - Math.sin(scorerYaw) * seatBackOff;
    const scorerZ = deskZ - Math.cos(scorerYaw) * seatBackOff;
    this.scorerOfficial = addOfficial(scorerX, scorerZ, scorerYaw, 'scorer', UNIFORM_SKY);

    // 3) 4 Line Judges seated neatly at the baseline / sideline corners inside the BWF corridor
    addOfficial(HALF + 1.15, -DOUBLES_Z - 1.10, -Math.PI * 0.34, 'line', UNIFORM_WHITE);
    addOfficial(HALF + 1.15, DOUBLES_Z + 1.10, -Math.PI * 0.66, 'line', UNIFORM_WHITE);
    // On touch screens the near pair would sit right under the joystick and the stroke buttons
    if (!isMobile && !window.matchMedia?.('(pointer: coarse)').matches) {
      addOfficial(-HALF + 0.45, -DOUBLES_Z - 1.65, 0.48, 'line', UNIFORM_WHITE);
      addOfficial(-HALF + 0.45, DOUBLES_Z + 1.65, Math.PI - 0.48, 'line', UNIFORM_WHITE);
    }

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

    // Pro BWF 16-feather goose shuttlecock
    const shuttleBuilt = buildShuttlecock();
    this.shuttle = shuttleBuilt.root;
    this.shuttleSpin = shuttleBuilt.spin;
    this.shuttleWasActive = false;
    this.shuttle.scale.setScalar(isMobile ? 2.3 : 1.95);
    S.add(this.shuttle);
    const glowTex = textTexture(64, 64, (g, w) => {
      const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      grd.addColorStop(0, 'rgba(255,255,255,0.95)');
      grd.addColorStop(0.38, 'rgba(255,250,224,0.36)');
      grd.addColorStop(1, 'rgba(255,250,224,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, w);
    });
    this.glowTex = glowTex;
    this.glow = new Sprite(new SpriteMaterial({ map: glowTex, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.28 }));
    this.glow.scale.setScalar(0.22);
    S.add(this.glow);
    this.shadow = new Mesh(new CircleGeometry(0.06, 20), new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.013;
    S.add(this.shadow);

    // Smooth tapered aerodynamic 3D ribbon trail + impact particles
    this.TRAIL_N = 24;
    this.trailGeo = new BufferGeometry();
    this.trailGeo.setAttribute('position', new BufferAttribute(new Float32Array(this.TRAIL_N * 2 * 3), 3));
    this.trailGeo.setAttribute('color', new BufferAttribute(new Float32Array(this.TRAIL_N * 2 * 3), 3));
    const trailIdx = [];
    for (let i = 0; i < this.TRAIL_N - 1; i++) {
      const a = i * 2;
      trailIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.trailGeo.setIndex(trailIdx);
    this.trail = new Mesh(
      this.trailGeo,
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      })
    );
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

    // Phone / camera flash sparkles in the stands (1 draw call, triggered on points & smashes)
    this.FLASH_MAX = 28;
    this.flashGeo = new BufferGeometry();
    this.flashGeo.setAttribute('position', new BufferAttribute(new Float32Array(this.FLASH_MAX * 3), 3));
    this.flashGeo.setAttribute('color', new BufferAttribute(new Float32Array(this.FLASH_MAX * 3), 3));
    this.flashPts = new Points(
      this.flashGeo,
      new PointsMaterial({ size: 0.55, map: glowTex, vertexColors: true, blending: AdditiveBlending, depthWrite: false, transparent: true })
    );
    this.flashPts.frustumCulled = false;
    S.add(this.flashPts);

    // Populate initial crowd matrices immediately so frame 0 is fully posed
    this.updateCrowd(0.016, null);
  }

  drawUmpireTablet(p0, p1) {
    if (!this.tabletCanvas || !this.tabletTex) return;
    const g = this.tabletCanvas.getContext('2d');
    const w = this.tabletCanvas.width;
    const h = this.tabletCanvas.height;
    g.fillStyle = '#071426';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#0F2A47';
    g.fillRect(8, 8, w - 16, 36);
    g.fillStyle = '#38BDF8';
    g.font = `800 18px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('BWF · LIVE SCORE', w / 2, 32);
    g.fillStyle = '#10B981';
    g.fillRect(16, 56, 98, 86);
    g.fillStyle = '#F97316';
    g.fillRect(142, 56, 98, 86);
    g.fillStyle = '#FFFFFF';
    g.font = `900 44px ${FONT}`;
    g.fillText(String(p0).padStart(2, '0'), 65, 114);
    g.fillText(String(p1).padStart(2, '0'), 191, 114);
    this.tabletTex.needsUpdate = true;
  }

  updateScoreboards(engine, dt) {
    const sc = engine?.score;
    if (sc) {
      const p0 = sc.points?.[0] ?? 0;
      const p1 = sc.points?.[1] ?? 0;
      const g0 = sc.games?.[0] ?? 0;
      const g1 = sc.games?.[1] ?? 0;
      const srv = sc.server ?? 0;
      const key = `${p0}:${p1}:${g0}:${g1}:${srv}`;
      if (key !== this.lastScoreKey) {
        this.lastScoreKey = key;
        this.drawUmpireTablet(p0, p1);
        this.digitalBoard?.sync(p0, p1, g0, g1, srv);
        const flippedSide = this.flipScoreboard?.setScore(p0, p1, g0, g1);
        if (flippedSide >= 0 && this.scorerOfficial) {
          this.scorerOfficial.flipT = this.scorerOfficial.flipDur;
          this.scorerOfficial.flipSide = flippedSide;
        }
      }
    }
    this.flipScoreboard?.update(dt);
    this.digitalBoard?.update(dt);
  }

  triggerCrowdFlashes(count = 8) {
    if (!this.crowd?.length) return;
    for (let i = 0; i < count && this.crowdFlashes.length < this.FLASH_MAX; i++) {
      const c = this.crowd[(Math.random() * this.crowd.length) | 0];
      this.crowdFlashes.push({
        x: c.x + c.sinY * 0.24,
        y: c.y + 0.62 + Math.random() * 0.15,
        z: c.z + c.cosY * 0.24,
        t: -Math.random() * 0.35, // slight stagger so flashes twinkle naturally across the stands
        life: 0.22 + Math.random() * 0.18,
      });
    }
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
        this.triggerCrowdFlashes(d.shot === 'jumpSmash' ? 14 : 9);
      }
      this.excite = Math.min(1, this.excite + 0.05 + (d.rally > 8 ? 0.05 : 0));
    } else if (type === 'callout') {
      const a = this.athletes[d.player];
      const pos = a?.root?.position;
      if (pos && d.text) {
        this.texts.push({ x: pos.x, y: 2.1, z: pos.z, text: d.text, color: '#38BDF8', t: 0, life: 1.05, size: 0.9, glow: true });
      }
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
      this.crowdWave = 1.85;
      this.triggerCrowdFlashes(12);
      // Main Umpire points arm toward the winning player (-1 = near player 0, +1 = far opponent 1)
      if (d.winner === 0 || d.winner === 1) {
        this.umpireSignal = { dir: d.winner === 0 ? -1 : 1, t: 2.2 };
      }
      // Nearest Line Judges perform IN / OUT arm signal
      if (d.reason === 'out' || d.reason === 'in') {
        for (const off of this.officials) {
          if (off.role !== 'line') continue;
          const dist = Math.hypot(off.x - x, off.z - z);
          if (dist < 6.5) {
            off.signal = d.reason;
            off.signalT = 1.8;
          }
        }
      }
    } else if (type === 'over') {
      this.crowdWave = 3.2;
      this.excite = 1;
      this.triggerCrowdFlashes(22);
      if (d.winner !== 0 && !d.spectator) return;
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
    const sh = frame ? frame.s : engine.shuttleView();
    const players = frame
      ? frame.p.map((fp, i) => ({
          ...engine.players[i],
          x: fp.x,
          y: fp.y,
          z: fp.z ?? 0,
          vx: fp.vx,
          vy: fp.vy ?? 0,
          vz: fp.vz ?? 0,
          run: fp.run,
          swing: fp.sw != null ? { t: fp.sw, kind: fp.k, style: fp.st || 'over', shot: fp.sh || null, airborne: fp.y > 0.03 || fp.sh === 'jumpSmash' } : null,
          celebrate: 0,
          slump: 0,
          onGround: fp.y <= 0.001,
        }))
      : engine.players;
    if (frame && !this.prevReplay) for (const a of this.athletes) a.hasContact = false;
    this.prevReplay = !!frame;

    players.forEach((p, i) => this.athletes[i] && this.poseAthlete(this.athletes[i], p, sh, engine, !!frame, dt));
    this.updateScoreboards(engine, dt);
    this.updateOfficials(sh, engine, dt);

    this.updateShuttle(sh, engine, frame, dt);
    this.updateMarkers(engine, players, sh, frame, opts, dt);
    this.updateCrowd(dt, sh);
    this.updateParticles(dt);
    for (const t of this.ledBoards) t.offset.x = (t.offset.x + dt * 0.035) % 1;
    this.updateCamera(engine, players, sh, frame, replay, dt, opts.camMode || 'team0');

    this.watchSpeed();
    this.frameNo++;
    if (!this.gl.shadowMap.autoUpdate) this.gl.shadowMap.needsUpdate = (this.frameNo & 1) === 0;
    if (this.shadersReady()) this.gl.render(this.scene, this.camera);
    this.drawOverlay(engine, sh, frame, replay, dt);
    this.excite = Math.max(0.08, this.excite - dt * 0.03);
  }

  poseAthlete(a, p, sh, engine, isFrame, dt) {
    a.updateMatchPose(p, sh, engine, isFrame, dt, this.time);
  }

  updateShuttle(sh, engine, frame, dt = 0.016) {
    const visible = sh.active || engine.phase === 'serve' || (frame && frame.s.active);
    this.shuttle.visible = visible;
    this.glow.visible = visible;
    this.shadow.visible = visible;
    this.trail.visible = visible && sh.active && !sh.landed && !frame;
    if (!visible) {
      this.shuttleWasActive = false;
      return;
    }
    let sx = sh.x;
    let sy = sh.y;
    let sz = sh.z ?? 0;

    // During SERVE_READY, lock shuttlecock directly to the server's left-hand bone (Player & Bot)
    // and feed the exact world release coordinates back to the engine so swing contact has zero snap.
    const isServeReady = engine.phase === 'serve' && !frame;
    if (isServeReady) {
      this.shuttleWasActive = false;
      const srvIdx = engine.score.serverSlot ?? engine.score.server;
      const srvRig = this.athletes[srvIdx];
      if (srvRig?.getLeftHandShuttleTransform(tHandPos, tHandQuat, this.shuttle.scale.x)) {
        this.shuttle.position.copy(tHandPos);
        this.shuttle.quaternion.copy(tHandQuat);
        sx = tHandPos.x;
        sy = tHandPos.y;
        sz = tHandPos.z;
        engine.setServeHandPos?.(srvIdx, tHandPos.x, tHandPos.y - 0.01, tHandPos.z);
      } else {
        this.shuttle.position.set(sx, sy + 0.01, sz);
        this.shuttle.quaternion.setFromUnitVectors(UP, UP);
      }
    } else {
      this.shuttle.position.set(sx, sy + 0.01, sz);
      const sp = Math.hypot(sh.vx, sh.vy, sh.vz ?? 0);
      if (sp > 0.2) {
        tD.set(-sh.vx, -sh.vy, -(sh.vz ?? 0)).divideScalar(sp);
        tQ.setFromUnitVectors(UP, tD);
        if (this.shuttleWasActive) {
          this.shuttle.quaternion.slerp(tQ, clamp(dt * 30, 0.28, 0.72));
        } else {
          this.shuttle.quaternion.copy(tQ);
        }
        // Natural clockwise axial spin driven by the 16 shingled goose feathers
        if (this.shuttleSpin && !sh.landed) {
          this.shuttleSpin.rotation.y += clamp(sp * 2.1, 8, 44) * dt;
        }
      }
      this.shuttleWasActive = true;
    }

    // Subtle crisp visibility halo centered along shuttle midpoint (never obscures feathers/cork)
    const strong = sh.shot === 'smash' || sh.shot === 'jumpSmash' || sh.shot === 'kill';
    tD.set(0, 0.032 * this.shuttle.scale.x, 0).applyQuaternion(this.shuttle.quaternion);
    this.glow.position.copy(this.shuttle.position).add(tD);
    this.glow.scale.setScalar(strong ? 0.30 : 0.21);
    this.glow.material.opacity = isServeReady ? 0.16 : strong ? 0.42 : 0.24;
    this.glow.material.color.set(strong ? '#FDBA74' : '#FFFFFF');

    this.shadow.position.set(sx, 0.013, sz);
    this.shadow.material.opacity = clamp(0.5 - sy * 0.05, 0.12, 0.5);
    this.shadow.scale.setScalar(1 + sy * 0.12);

    // Smooth tapered aerodynamic 3D ribbon trail
    if (this.trail.visible) {
      const pos = this.trailGeo.attributes.position.array;
      const colA = this.trailGeo.attributes.color.array;
      const tr = engine.trail;
      const n = this.TRAIL_N;
      const have = Math.floor(tr.length / 3);
      if (have < 2) {
        this.trail.visible = false;
      } else {
        const count = Math.min(n, have);
        const startIdx = have - count;
        const maxHalfW = strong ? 0.088 : 0.042;
        tTrCam.copy(this.camera.position);
        for (let i = 0; i < n; i++) {
          const k = i < n - count ? 0 : clamp((i - (n - count)) / Math.max(1, count - 1), 0, 1);
          const src = Math.min(have - 1, Math.max(startIdx, startIdx + Math.max(0, i - (n - count))));
          const px = tr[src * 3];
          const py = tr[src * 3 + 1];
          const pz = tr[src * 3 + 2];
          tTrA.set(px, py, pz);
          const nextSrc = Math.min(have - 1, src + 1);
          const prevSrc = Math.max(startIdx, src - 1);
          tTrB.set(tr[nextSrc * 3] - tr[prevSrc * 3], tr[nextSrc * 3 + 1] - tr[prevSrc * 3 + 1], tr[nextSrc * 3 + 2] - tr[prevSrc * 3 + 2]);
          if (tTrB.lengthSq() < 1e-6) tTrB.set(1, 0, 0);
          tTrDir.subVectors(tTrCam, tTrA);
          tTrSide.crossVectors(tTrB, tTrDir);
          if (tTrSide.lengthSq() < 1e-6) tTrSide.set(0, 0, 1);
          else tTrSide.normalize();

          const hw = i < n - count ? 0 : maxHalfW * Math.pow(k, 1.25);
          const vi = i * 6;
          pos[vi] = px + tTrSide.x * hw;
          pos[vi + 1] = py + tTrSide.y * hw;
          pos[vi + 2] = pz + tTrSide.z * hw;
          pos[vi + 3] = px - tTrSide.x * hw;
          pos[vi + 4] = py - tTrSide.y * hw;
          pos[vi + 5] = pz - tTrSide.z * hw;

          const fade = i < n - count ? 0 : Math.pow(k, 1.25) * (strong ? 0.96 : 0.62);
          const r = fade * (strong ? 1.0 : 0.88);
          const g = fade * (strong ? 0.52 + 0.42 * k : 0.97);
          const b = fade * (strong ? 0.14 + 0.34 * k : 1.0);
          colA[vi] = r;
          colA[vi + 1] = g;
          colA[vi + 2] = b;
          colA[vi + 3] = r;
          colA[vi + 4] = g;
          colA[vi + 5] = b;
        }
        this.trailGeo.attributes.position.needsUpdate = true;
        this.trailGeo.attributes.color.needsUpdate = true;
      }
    }
  }

  updateMarkers(engine, players, sh, frame, opts, dt) {
    players.forEach((p, i) => {
      const r = this.playerRings[i];
      if (!r) return;
      r.position.x = p.x;
      r.position.z = p.z ?? 0;
      r.material.opacity = i === 0 ? 0.65 : (i & 1) === 0 ? 0.48 : 0.36;
    });
    // service court the serve must land in (exact BWF singles vs doubles dimensions)
    const c = this.courts;
    const zone = this.serveZone;
    zone.visible = !frame && engine.phase === 'serve' && !!c;
    if (zone.visible) {
      const recv = engine.players[engine.score.receiverSlot ?? (1 - engine.score.server)] || engine.players[1 - engine.score.server];
      const longLine = engine.isDoubles ? DOUBLES_LONG_SERVICE : HALF;
      const sideW = engine.isDoubles ? DOUBLES_Z : SINGLES_Z;
      const len = longLine - SHORT_SERVICE;
      zone.scale.set(len, sideW, 1);
      zone.position.set(recv.side * (SHORT_SERVICE + len / 2), 0.01, (c.targetSign * sideW) / 2);
      zone.material.opacity = 0.1 + 0.07 * Math.sin(this.time * 4);
    }
    const s = engine.shuttle;
    const pr = this.predictRing;
    pr.visible = !!(opts.assist && !frame && s.active && !s.landed && s.lastHitter != null && (s.lastHitter & 1) === 1 && s.predict && !s.predict.net);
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

  updateOfficials(sh, engine, dt) {
    // 1) Main Umpire: track shuttle smoothly + raise arm pointing toward point winner
    const uZ = -DOUBLES_Z - 1.25;
    if (this.umpireSignal.t > 0) {
      this.umpireSignal.t = Math.max(0, this.umpireSignal.t - dt);
      if (this.umpireSignal.t === 0) this.umpireSignal.dir = 0;
    }
    const sx = sh.x ?? 0;
    const sy = sh.y ?? 1.4;
    const sz = sh.z ?? 0;
    const dZ = Math.max(0.6, sz - uZ);
    if (this.umpireSignal.dir !== 0) {
      this.umpire.tgt.headYaw = this.umpireSignal.dir * 0.45;
      this.umpire.tgt.headUp = 0.05;
      this.umpire.tgt.pointDir = this.umpireSignal.dir;
    } else {
      this.umpire.tgt.headYaw = clamp(Math.atan2(sx, dZ) * 0.72, -0.78, 0.78);
      this.umpire.tgt.headUp = clamp(Math.atan2(sy - 2.3, Math.hypot(sx, dZ)) * 0.65, -0.35, 0.42);
      this.umpire.tgt.pointDir = 0;
    }
    this.umpire.blend(dt, false);
    this.umpire.apply(dt, false);

    // 2) Service Judge, Scorekeeper & 4 Line Judges (all real 3D PlayerRig clones)
    this.officialFrame++;
    const mobileSkip = isMobile && (this.officialFrame & 1) === 1;
    const kHead = 1 - Math.exp(-dt * 8);

    for (const off of this.officials) {
      if (off.signalT > 0) {
        off.signalT = Math.max(0, off.signalT - dt);
        if (off.signalT === 0) off.signal = 'none';
      }
      if (off.flipT > 0) {
        off.flipT = Math.max(0, off.flipT - dt);
      }

      // Skip bone updates every other frame on mobile when idle to guarantee locked 60 FPS
      if (mobileSkip && off.signal === 'none' && off.flipT <= 0) continue;

      let tx = sx;
      let tz = sz;
      if (off.role === 'service' && engine.phase === 'serve') {
        const srv = engine.players[engine.score.serverSlot ?? engine.score.server];
        if (srv) {
          tx = srv.x;
          tz = srv.z ?? 0;
        }
      }
      const worldAng = Math.atan2(tx - off.x, tz - off.z);
      let rel = worldAng - off.baseYaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      const targetYaw = off.flipT > 0 ? 0 : clamp(rel * 0.65, -0.72, 0.72);
      off.yaw = lerp(off.yaw, targetYaw, kHead);

      const rig = off.rig;
      rig.tgt.headYaw = off.yaw;
      rig.tgt.headUp = off.flipT > 0 ? -0.18 : clamp(Math.atan2(sy - 1.35, Math.max(1.2, Math.hypot(tx - off.x, tz - off.z))) * 0.55, -0.25, 0.38);
      rig.tgt.pointDir = 0;

      if (off.flipT > 0) {
        rig.tgt.officialSignal = 'flip';
        rig.tgt.flipPhase = 1 - off.flipT / off.flipDur;
        rig.tgt.flipSide = off.flipSide;
      } else {
        rig.tgt.officialSignal = off.signal;
      }

      rig.blend(dt, false);
      rig.apply(dt, false);
    }
  }

  updateCrowd(dt, sh) {
    if (this.crowdWave > 0) this.crowdWave = Math.max(0, this.crowdWave - dt);
    this.updateCrowdFlashes(dt);

    // On mobile, update instanced crowd matrices at 30 Hz for locked 60 FPS
    this.crowdFrame++;
    if (isMobile && (this.crowdFrame & 1) === 1 && this.crowdFrame > 2) return;

    const o = this.dummy;
    const amp = 0.012 + this.excite * 0.032;
    const wave = this.crowdWave;
    const waveK = Math.min(1, wave);
    const sx = sh?.x ?? 0;
    const sz = sh?.z ?? 0;
    const trackActive = !!(sh && (sh.active || Math.abs(sx) > 0.2));
    const headLerp = isMobile ? 0.22 : 0.14;

    for (let i = 0; i < this.crowd.length; i++) {
      const c = this.crowd[i];
      const sc = c.scale;
      const cheering = wave > 0 && c.fan > 0.2;
      let bob = Math.sin(this.time * c.sp + c.ph) * amp;
      if (cheering) {
        bob += Math.max(0, Math.sin(this.time * 9.5 + c.ph)) * 0.11 * waveK + 0.05 * waveK;
      }

      const baseY = c.y + 0.25 * sc + bob;
      // 1) Sculpted anatomical Torso + Sloped Shoulders + Short Sleeves
      o.position.set(c.x, baseY, c.z);
      o.rotation.set(cheering ? 0.08 * waveK : 0, c.yaw, 0);
      o.scale.set(sc, sc, sc);
      o.updateMatrix();
      this.crowdTorsos.setMatrixAt(i, o.matrix);

      // 2) Sculpted Head + Hair smoothly rotating to track shuttle across the court
      let wantYaw = 0;
      if (trackActive) {
        const wAng = Math.atan2(sx - c.x, sz - c.z);
        let rel = wAng - c.yaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        wantYaw = clamp(rel * 0.55, -0.52, 0.52);
      }
      c.curHeadYaw = lerp(c.curHeadYaw, wantYaw, headLerp);
      const headYaw = c.yaw + c.curHeadYaw;
      const headY = baseY + 0.34 * sc;
      o.position.set(c.x, headY, c.z);
      o.rotation.set(0, headYaw, 0);
      o.scale.set(sc, sc, sc);
      o.updateMatrix();
      this.crowdHeads.setMatrixAt(i, o.matrix);
      this.crowdHair.setMatrixAt(i, o.matrix);

      // 3) Sculpted Bent Arms + Hands: resting naturally on lap, or raised overhead & clapping on points
      const shY = baseY + 0.175 * sc;
      const sideOff = 0.185 * sc;
      const rx = c.cosY * sideOff;
      const rz = -c.sinY * sideOff;

      let armPitch = -0.15 + Math.sin(this.time * c.sp + c.ph) * 0.05;
      let armSpread = 0.06;
      if (cheering) {
        const clap = Math.sin(this.time * 13 + c.ph);
        // Swing arms up in front of chest/head and clap inward rhythmically
        armPitch = lerp(-0.15, -2.05 + clap * 0.14, waveK);
        armSpread = lerp(0.06, 0.28 + clap * 0.22, waveK);
      }

      // Left arm (+local X)
      o.position.set(c.x + rx, shY, c.z + rz);
      o.rotation.set(armPitch, c.yaw, armSpread, 'YXZ');
      o.scale.set(sc, sc, sc);
      o.updateMatrix();
      this.crowdArmsL.setMatrixAt(i, o.matrix);

      // Right arm (-local X)
      o.position.set(c.x - rx, shY, c.z - rz);
      o.rotation.set(armPitch, c.yaw, -armSpread, 'YXZ');
      o.updateMatrix();
      this.crowdArmsR.setMatrixAt(i, o.matrix);
    }

    this.crowdTorsos.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;
    this.crowdHair.instanceMatrix.needsUpdate = true;
    this.crowdArmsL.instanceMatrix.needsUpdate = true;
    this.crowdArmsR.instanceMatrix.needsUpdate = true;
  }

  updateCrowdFlashes(dt) {
    if (!this.flashGeo) return;
    const pos = this.flashGeo.attributes.position.array;
    const col = this.flashGeo.attributes.color.array;
    const keep = [];
    for (const f of this.crowdFlashes) {
      f.t += dt;
      if (f.t < f.life) keep.push(f);
    }
    this.crowdFlashes = keep;
    for (let i = 0; i < this.FLASH_MAX; i++) {
      const f = keep[i];
      if (f && f.t >= 0) {
        const k = Math.sin((f.t / f.life) * Math.PI); // smooth quick camera-flash spike
        pos[i * 3] = f.x;
        pos[i * 3 + 1] = f.y;
        pos[i * 3 + 2] = f.z;
        col[i * 3] = k;
        col[i * 3 + 1] = k * 0.97;
        col[i * 3 + 2] = k * 0.88;
      } else {
        pos[i * 3 + 1] = -20;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
      }
    }
    this.flashGeo.attributes.position.needsUpdate = true;
    this.flashGeo.attributes.color.needsUpdate = true;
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

  updateCamera(engine, players, sh, frame, replay, dt, camMode = 'team0') {
    const k = this.portraitK || 0;
    const isTeam1Cam = camMode === 'team1';
    const isBroadcastCam = camMode === 'broadcast';
    const me = isTeam1Cam ? (players[1] || players[0]) : players[0];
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
    } else if (isBroadcastCam) {
      // Spectator TV Broadcast camera: high sideline angle showing both halves of the court
      const aspect = this.camera.aspect || 1.6;
      const trackX = sh.active ? sh.x : 0;
      px = clamp(trackX * 0.22, -2.1, 2.1);
      py = lerp(5.3, 7.6, k);
      pz = lerp(-12.2, -16.8, k);
      lx = clamp(trackX * 0.32, -2.4, 2.4);
      ly = 1.15;
      lz = 0.2;
      const dist = Math.hypot(pz - lz, py - ly);
      const halfSpan = 7.7;
      const needH = 2 * Math.atan(halfSpan / Math.max(4, dist));
      const fovFromW = (2 * Math.atan(Math.tan(needH / 2) / aspect)) / deg;
      let shuttleFov = 0;
      if (sh.active && sh.y > 3.2) {
        const dy = sh.y + 0.8 - ly;
        shuttleFov = (2 * Math.atan(dy / Math.max(4, dist))) / deg + 16;
      }
      const wantFov = clamp(Math.max(this.minFov || 44, fovFromW, shuttleFov), 44, 78);
      this.camFov = lerp(this.camFov || wantFov, wantFov, 1 - Math.exp(-dt * 4));
      if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
        this.camera.fov = this.camFov;
        this.camera.updateProjectionMatrix();
      }
      rate = 3.8;
    } else {
      const sign = isTeam1Cam ? -1 : 1; // +1 = behind Team 0 (x < 0 looking +x), -1 = behind Team 1 (x > 0 looking -x)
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
        px = sign * (-HALF - back + clamp(sign * me.x + 3.3, -1.5, 2.5) * 0.22);
        py = hgt;
        const ang = (x, y) => Math.atan2(y - py, Math.max(0.5, (x - px) * sign));
        let lo = Math.min(ang(-sign * (HALF + 0.35), 0), ang(me.x - sign * 0.4, 0));
        let hi = ang(sign * (HALF + 1.2), 2.3);
        if (shuttleUp) {
          lo = Math.min(lo, ang(sh.x, Math.max(0, sh.y - 0.4)));
          hi = Math.max(hi, ang(sh.x, sh.y + 0.7));
        }
        // the court must also fit side to side at the near baseline (wider in doubles)
        const nearD = Math.hypot(-sign * HALF - px, py);
        const halfW = engine.isDoubles ? 3.72 : 3.3;
        const needH = 2 * Math.atan((halfW + Math.abs(this.camZ)) / nearD);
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
      lx = px + sign * Math.cos(pitch) * 10;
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
    const LINES = { back: 'BIÊN CUỐI', longServe: 'VẠCH GIAO DÀI ĐÔI', side: 'BIÊN DỌC', short: 'VẠCH GIAO', centre: 'VẠCH GIỮA' };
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
