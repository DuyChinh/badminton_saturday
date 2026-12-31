// High-resolution (1024x1024) procedural CanvasTexture kit generator for the 3D badminton athlete.
// Torso UV layout (matching LatheGeometry / sculpted torso where athlete faces +X, right side = +Z):
//   x in [0..512]    = FRONT (center at x = 256, athlete's right chest at x ~ 172, left chest at x ~ 340)
//   x in [512..1024] = BACK  (center at x = 768, carries player name & jersey number)
//   y = 0            = collar / shoulder line, y = 1024 = bottom hem.

import { CanvasTexture, SRGBColorSpace } from 'three';

const FONT = '"Bricolage Grotesque", system-ui, -apple-system, sans-serif';

// Signature outfit palettes (also exposed so shop / preview / kit coordinator can query them)
export const SIGNATURE_KITS = {
  'hoa-long': {
    brand: 'yonex',
    base: '#F8FAFC',
    base2: '#F1F5F9',
    accent: '#C8102E',
    accent2: '#F59E0B',
    collar: '#B91C1C',
    shorts: '#7F1D1D',
    shortsAccent: '#F97316',
    shoe: '#F8FAFC',
    shoeAccent: '#C8102E',
    wristband: '#C8102E',
    headband: '#C8102E',
    kneeBrace: true,
    trailColor: '#F97316',
  },
  'kim-phuong': {
    brand: 'yonex',
    base: '#142758',
    base2: '#0D1B3E',
    accent: '#F59E0B',
    accent2: '#FDE047',
    yoke: '#F8FAFC',
    collar: '#D4A017',
    shorts: '#172554',
    shortsAccent: '#F59E0B',
    shoe: '#1E3A8A',
    shoeAccent: '#F59E0B',
    wristband: '#F59E0B',
    headband: '#142758',
    kneeBrace: false,
    trailColor: '#FDE047',
  },
  'thanh-long': {
    brand: 'yonex',
    base: '#5EB6EA',
    base2: '#2B84C6',
    accent: '#0C4A6E',
    accent2: '#E0F2FE',
    collar: '#1E40AF',
    shorts: '#1E3A8A',
    shortsAccent: '#60A5FA',
    shoe: '#1D4ED8',
    shoeAccent: '#BAE6FD',
    wristband: '#38BDF8',
    headband: '#1D4ED8',
    kneeBrace: false,
    trailColor: '#38BDF8',
  },
  'long-phuong': {
    brand: 'yonex',
    base: '#0B1E1D',
    base2: '#13322E',
    accent: '#D4AF37',
    accent2: '#FDE68A',
    collar: '#D4AF37',
    shorts: '#0E1F1D',
    shortsAccent: '#D4AF37',
    shoe: '#132A27',
    shoeAccent: '#D4AF37',
    wristband: '#D4AF37',
    headband: '#13322E',
    kneeBrace: false,
    trailColor: '#FACC15',
  },
  'xich-long': {
    brand: 'lining',
    base: '#C8102E',
    base2: '#8F0C22',
    accent: '#FACC15',
    accent2: '#F97316',
    collar: '#FACC15',
    shorts: '#141418',
    shortsAccent: '#FACC15',
    shoe: '#B91C1C',
    shoeAccent: '#FACC15',
    wristband: '#FACC15',
    headband: '#C8102E',
    kneeBrace: true,
    trailColor: '#FACC15',
  },
  'bach-ho': {
    brand: 'lining',
    base: '#F8FAFC',
    base2: '#E2E8F0',
    accent: '#1D4ED8',
    accent2: '#60A5FA',
    collar: '#1E3A8A',
    shorts: '#1E3A8A',
    shortsAccent: '#60A5FA',
    shoe: '#2563EB',
    shoeAccent: '#F8FAFC',
    wristband: '#1D4ED8',
    headband: '#1E3A8A',
    kneeBrace: false,
    trailColor: '#60A5FA',
  },
  'hoa-phuong': {
    brand: 'lining',
    base: '#141418',
    base2: '#09090B',
    accent: '#EA580C',
    accent2: '#FACC15',
    collar: '#EA580C',
    shorts: '#141418',
    shortsAccent: '#EA580C',
    shoe: '#18181B',
    shoeAccent: '#EA580C',
    wristband: '#EA580C',
    headband: '#EA580C',
    kneeBrace: false,
    trailColor: '#FB923C',
  },
  'hac-long': {
    brand: 'lining',
    base: '#0F2019',
    base2: '#173326',
    accent: '#A3E635',
    accent2: '#22C55E',
    collar: '#A3E635',
    shorts: '#102019',
    shortsAccent: '#A3E635',
    shoe: '#15231D',
    shoeAccent: '#A3E635',
    wristband: '#A3E635',
    headband: '#173326',
    kneeBrace: false,
    trailColor: '#A3E635',
  },
};

function parseHex(hex) {
  let h = String(hex || '#10B981').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [16, 185, 129];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luma(hex) {
  const [r, g, b] = parseHex(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function shade(hex, amt) {
  const t = Math.min(1, Math.abs(amt));
  const tgt = amt > 0 ? 255 : 0;
  const out = parseHex(hex).map((c) => Math.round(c + (tgt - c) * t));
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function numberFor(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 1 + (h % 23);
}

// ------------------------------------------------------------------ motif art helpers

function drawFabricMesh(g, w, h, darkFabric) {
  g.save();
  g.fillStyle = darkFabric ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.025)';
  for (let y = 0; y < h; y += 16) {
    const off = (y / 16) % 2 === 0 ? 0 : 8;
    for (let x = off; x < w; x += 16) {
      g.fillRect(x, y, 2, 2);
    }
  }
  g.restore();
}

function drawCloudSwirl(g, cx, cy, s, fill, stroke, alpha = 0.35) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.globalAlpha = alpha;
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(-60, 14);
  g.bezierCurveTo(-60, -10, -34, -18, -18, -6);
  g.bezierCurveTo(-12, -28, 20, -30, 30, -8);
  g.bezierCurveTo(48, -14, 66, 0, 56, 16);
  g.bezierCurveTo(46, 26, -46, 26, -60, 14);
  g.closePath();
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 3;
    g.stroke();
  }
  g.restore();
}

function drawFlames(g, x0, y0, w, h, c1, c2, c3, alpha = 0.85) {
  g.save();
  g.globalAlpha = alpha;
  const grad = g.createLinearGradient(x0, y0 + h, x0, y0);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.55, c2);
  grad.addColorStop(1, c3);
  g.fillStyle = grad;
  const tongues = 7;
  const step = w / tongues;
  for (let i = 0; i < tongues; i++) {
    const bx = x0 + i * step;
    const peak = h * (0.55 + 0.45 * Math.sin(i * 1.9 + 0.6) ** 2);
    const lean = (i % 2 === 0 ? 1 : -1) * step * 0.38;
    g.beginPath();
    g.moveTo(bx - step * 0.25, y0 + h);
    g.quadraticCurveTo(bx + step * 0.1, y0 + h - peak * 0.55, bx + step * 0.5 + lean, y0 + h - peak);
    g.quadraticCurveTo(bx + step * 0.85, y0 + h - peak * 0.45, bx + step * 1.18, y0 + h);
    g.closePath();
    g.fill();
  }
  g.restore();
}

// Stylized coiled Eastern Dragon painted with smooth bezier spine, scales, dorsal crest & horned head.
function drawDragon(g, cx, cy, scale, { body1, body2, belly, outline, glow, flipX = false }) {
  g.save();
  g.translate(cx, cy);
  g.scale(flipX ? -scale : scale, scale);

  // Outer aura glow
  if (glow) {
    g.save();
    g.shadowColor = glow;
    g.shadowBlur = 28;
    g.strokeStyle = glow;
    g.lineWidth = 26;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-40, 210);
    g.bezierCurveTo(105, 175, 110, 65, -20, 45);
    g.bezierCurveTo(-125, 25, -105, -80, 15, -110);
    g.bezierCurveTo(85, -130, 88, -195, 20, -210);
    g.stroke();
    g.restore();
  }

  // Sample points along the S-coiling dragon spine
  const pts = [];
  const segs = [
    [[-45, 225], [95, 195], [118, 72], [-16, 46]],
    [[-16, 46], [-126, 22], [-108, -76], [14, -108]],
    [[14, -108], [92, -128], [94, -192], [24, -214]],
  ];
  const cubic = (p0, p1, p2, p3, t) => {
    const u = 1 - t;
    return [
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ];
  };
  for (const [p0, p1, p2, p3] of segs) {
    for (let i = 0; i < 18; i++) pts.push(cubic(p0, p1, p2, p3, i / 18));
  }
  pts.push([24, -214]);

  // Flame/energy wisps around coils
  g.save();
  g.strokeStyle = body2;
  g.globalAlpha = 0.6;
  g.lineWidth = 5;
  for (let i = 6; i < pts.length - 6; i += 9) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const ang = Math.atan2(ny - y, nx - x) + (i % 2 === 0 ? 1.1 : -1.1);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(ang) * 32, y + Math.sin(ang) * 32, x + Math.cos(ang + 0.4) * 58, y + Math.sin(ang + 0.4) * 58);
    g.stroke();
  }
  g.restore();

  // Dorsal fin spines along the outside of the curve
  g.fillStyle = body2;
  for (let i = 4; i < pts.length - 4; i += 2) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const tx = nx - x;
    const ty = ny - y;
    const len = Math.hypot(tx, ty) || 1;
    const px = -ty / len;
    const py = tx / len;
    const t = i / pts.length;
    const w = (10 + 18 * Math.sin(t * Math.PI)) * 1.15;
    g.beginPath();
    g.moveTo(x + px * w * 0.5, y + py * w * 0.5);
    g.lineTo(x + px * (w + 18) - (tx / len) * 10, y + py * (w + 18) - (ty / len) * 10);
    g.lineTo(x + px * w * 0.3 + (tx / len) * 10, y + py * w * 0.3 + (ty / len) * 10);
    g.closePath();
    g.fill();
  }

  // Tapered dragon body (layered from tail to neck)
  const bodyGrad = g.createLinearGradient(-120, -220, 120, 220);
  bodyGrad.addColorStop(0, body2);
  bodyGrad.addColorStop(0.5, body1);
  bodyGrad.addColorStop(1, body2);

  for (let i = 0; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const t = i / (pts.length - 1);
    const radius = 6 + 24 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92 + 0.14);
    g.strokeStyle = outline;
    g.lineWidth = radius * 2 + 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(nx, ny);
    g.stroke();
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const t = i / (pts.length - 1);
    const radius = 6 + 24 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92 + 0.14);
    g.strokeStyle = bodyGrad;
    g.lineWidth = radius * 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(nx, ny);
    g.stroke();
  }

  // Belly highlight & scale chevrons
  for (let i = 3; i < pts.length - 4; i += 2) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const ang = Math.atan2(ny - y, nx - x);
    const t = i / pts.length;
    const r = 6 + 20 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92 + 0.14);
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.strokeStyle = belly;
    g.globalAlpha = 0.72;
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(0, 0, r * 0.65, -0.9, 0.9);
    g.stroke();
    g.restore();
  }

  // Dragon claws (front claw gripping air)
  const drawClaw = (x, y, rot) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.strokeStyle = outline;
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(28, -8);
    g.stroke();
    g.strokeStyle = body1;
    g.lineWidth = 6.5;
    g.stroke();
    g.strokeStyle = belly;
    g.lineWidth = 3.2;
    for (const a of [-0.5, 0, 0.5]) {
      g.beginPath();
      g.moveTo(26, -8);
      g.quadraticCurveTo(38, -8 + a * 18, 46, -2 + a * 26);
      g.stroke();
    }
    g.restore();
  };
  drawClaw(-48, -14, -2.5);
  drawClaw(62, 108, 0.4);

  // Fierce Stylized Dragon Head at the top coil
  g.save();
  g.translate(16, -210);
  g.rotate(-0.18);
  // Antler horns sweeping back
  g.strokeStyle = belly;
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(12, -14);
  g.quadraticCurveTo(44, -44, 72, -36);
  g.moveTo(42, -32);
  g.lineTo(54, -52);
  g.stroke();
  // Mane tufts
  g.fillStyle = body2;
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.moveTo(18 + k * 6, -8 + k * 7);
    g.lineTo(56 + k * 5, -18 + k * 10);
    g.lineTo(26 + k * 4, 8 + k * 7);
    g.closePath();
    g.fill();
  }
  // Upper snout & skull
  g.fillStyle = body1;
  g.strokeStyle = outline;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(22, -16);
  g.quadraticCurveTo(-8, -32, -44, -14);
  g.quadraticCurveTo(-60, -6, -50, 8);
  g.lineTo(-16, 6);
  g.lineTo(18, 12);
  g.closePath();
  g.fill();
  g.stroke();
  // Lower roaring jaw
  g.fillStyle = body2;
  g.beginPath();
  g.moveTo(-4, 10);
  g.lineTo(-42, 22);
  g.quadraticCurveTo(-30, 34, 4, 24);
  g.closePath();
  g.fill();
  g.stroke();
  // Fangs
  g.fillStyle = '#FFFFFF';
  g.beginPath();
  g.moveTo(-42, 6); g.lineTo(-37, 16); g.lineTo(-32, 6);
  g.moveTo(-26, 7); g.lineTo(-22, 15); g.lineTo(-18, 7);
  g.fill();
  // Glowing fierce eye
  g.fillStyle = '#FEF08A';
  g.beginPath();
  g.ellipse(-10, -10, 8, 4.2, -0.25, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#111827';
  g.beginPath();
  g.arc(-11, -10, 2.4, 0, Math.PI * 2);
  g.fill();
  // Flowing dragon whiskers
  g.strokeStyle = belly;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-44, 2);
  g.bezierCurveTo(-78, -14, -92, 16, -112, 4);
  g.moveTo(-40, 6);
  g.bezierCurveTo(-72, 24, -84, 44, -106, 36);
  g.stroke();
  g.restore();

  g.restore();
}

// Stylized Rising Phoenix with sweeping layered wings & cascading tail feathers.
function drawPhoenix(g, cx, cy, scale, { primary, secondary, highlight, outline, glow }) {
  g.save();
  g.translate(cx, cy);
  g.scale(scale, scale);

  if (glow) {
    g.save();
    g.shadowColor = glow;
    g.shadowBlur = 32;
    g.fillStyle = glow;
    g.globalAlpha = 0.25;
    g.beginPath();
    g.ellipse(0, -10, 145, 120, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // Sweeping left & right feather wings
  for (const s of [-1, 1]) {
    g.save();
    g.scale(s, 1);
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const len = 185 - i * 15;
      const ang = -0.88 + t * 1.15;
      const w = 22 - t * 8;
      g.save();
      g.translate(10, -25 + i * 8);
      g.rotate(ang);
      const grad = g.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, primary);
      grad.addColorStop(0.55, secondary);
      grad.addColorStop(1, highlight);
      g.fillStyle = grad;
      g.strokeStyle = outline;
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(0, -w * 0.45);
      g.quadraticCurveTo(len * 0.55, -w, len, -w * 0.15);
      g.quadraticCurveTo(len * 0.6, w * 0.85, 0, w * 0.45);
      g.closePath();
      g.fill();
      g.stroke();
      // Quill highlight
      g.strokeStyle = highlight;
      g.globalAlpha = 0.65;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(8, 0);
      g.quadraticCurveTo(len * 0.55, -2, len * 0.88, -1);
      g.stroke();
      g.restore();
    }
    g.restore();
  }

  // Flowing cascading tail plumes
  for (let i = -3; i <= 3; i++) {
    const spread = i * 24;
    const drop = 215 - Math.abs(i) * 18;
    const grad = g.createLinearGradient(0, 10, spread, drop);
    grad.addColorStop(0, primary);
    grad.addColorStop(0.6, secondary);
    grad.addColorStop(1, highlight);
    g.strokeStyle = grad;
    g.lineWidth = 12 - Math.abs(i) * 1.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(i * 4, 24);
    g.bezierCurveTo(spread * 0.6 + 18, drop * 0.42, spread * 0.9 - 16, drop * 0.72, spread * 1.15, drop);
    g.stroke();
    // Eye-spot on central feathers
    if (Math.abs(i) <= 2) {
      g.fillStyle = highlight;
      g.beginPath();
      g.ellipse(spread * 1.12, drop - 4, 7, 10, i * 0.15, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = primary;
      g.beginPath();
      g.ellipse(spread * 1.12, drop - 4, 3.5, 5, i * 0.15, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Phoenix torso & rising arched neck + head crest
  const torsoGrad = g.createLinearGradient(0, -130, 0, 50);
  torsoGrad.addColorStop(0, highlight);
  torsoGrad.addColorStop(0.45, secondary);
  torsoGrad.addColorStop(1, primary);
  g.fillStyle = torsoGrad;
  g.strokeStyle = outline;
  g.lineWidth = 3.2;
  g.beginPath();
  g.moveTo(0, 42);
  g.bezierCurveTo(-28, 12, -26, -42, -8, -76);
  g.bezierCurveTo(-12, -104, -4, -130, 18, -134);
  g.lineTo(36, -124); // beak
  g.lineTo(16, -114);
  g.bezierCurveTo(22, -86, 26, -34, 26, 10);
  g.closePath();
  g.fill();
  g.stroke();

  // Flowing crown plumes
  g.strokeStyle = highlight;
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    g.beginPath();
    g.moveTo(4, -128);
    g.quadraticCurveTo(-24 - k * 10, -154 + k * 8, -48 - k * 14, -138 + k * 14);
    g.stroke();
  }
  g.fillStyle = '#111827';
  g.beginPath();
  g.arc(13, -124, 3.2, 0, Math.PI * 2);
  g.fill();

  g.restore();
}

// Razor-sharp Tiger Claw Stripes (Li-Ning Bạch Hổ)
function drawTigerStripes(g, c1, c2, c3) {
  g.save();
  // Diagonal claw slashes across chest & flanks (front: x in 0..512)
  const stripes = [
    [[20, 180], [120, 225], [220, 310], [100, 268]],
    [[12, 275], [140, 330], [250, 435], [115, 378]],
    [[26, 395], [145, 445], [235, 550], [110, 490]],
    [[500, 175], [385, 240], [275, 345], [395, 290]],
    [[505, 285], [370, 355], [250, 475], [388, 405]],
    [[498, 415], [375, 485], [275, 610], [400, 535]],
    [[490, 560], [390, 645], [315, 765], [420, 680]],
    [[24, 540], [130, 620], [195, 745], [95, 665]],
    // Back slashes (x in 512..1024)
    [[525, 210], [640, 275], [700, 355], [610, 305]],
    [[1010, 210], [895, 275], [835, 355], [925, 305]],
    [[530, 620], [650, 700], [720, 820], [610, 740]],
    [[1005, 620], [885, 700], [815, 820], [925, 740]],
  ];
  for (let i = 0; i < stripes.length; i++) {
    const pts = stripes[i];
    const grad = g.createLinearGradient(pts[0][0], pts[0][1], pts[2][0], pts[2][1]);
    grad.addColorStop(0, i % 2 === 0 ? c1 : c3);
    grad.addColorStop(0.65, c2);
    grad.addColorStop(1, 'rgba(96,165,250,0.08)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    g.quadraticCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
    g.quadraticCurveTo(pts[3][0], pts[3][1], pts[0][0], pts[0][1]);
    g.closePath();
    g.fill();
  }
  // Dynamic blue athletic side panels
  g.fillStyle = c1;
  g.globalAlpha = 0.85;
  g.beginPath();
  g.moveTo(0, 480); g.quadraticCurveTo(46, 700, 18, 1024); g.lineTo(0, 1024); g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(512, 480); g.quadraticCurveTo(466, 700, 494, 1024); g.lineTo(548, 1024); g.quadraticCurveTo(558, 700, 512, 480); g.closePath();
  g.fill();
  g.restore();
}

// Crisp brand logo painted on right chest (or hem)
function pathYonexYY(g) {
  // Authentic Yonex "YY" emblem centered near (0, 0), upright horizontal orientation:
  //   - Bottom row: two circles (● ●) at left & center-right
  //   - Top row: two flat-topped downward triangles (▼ ▼) nestled upper-right of each circle
  // Rotating +90° clockwise produces the exact BWF vertical Yonex racket string stencil!
  g.beginPath();
  // Left circle
  g.moveTo(-16.5 + 6.2, 4.5);
  g.arc(-16.5, 4.5, 6.2, 0, Math.PI * 2);
  // Left downward triangle
  g.moveTo(-15.5, -11.5);
  g.lineTo(3.0, -11.5);
  g.lineTo(-6.25, 6.5);
  g.closePath();
  // Right circle
  g.moveTo(3.5 + 6.2, 4.5);
  g.arc(3.5, 4.5, 6.2, 0, Math.PI * 2);
  // Right downward triangle
  g.moveTo(4.5, -11.5);
  g.lineTo(23.0, -11.5);
  g.lineTo(13.75, 6.5);
  g.closePath();
}

export function drawBrandMarkOnCanvas(g, brand, cx, cy, scale, { lightBg, overrideColor = null }) {
  g.save();
  g.translate(cx, cy);
  g.scale(scale, scale);

  if (brand === 'yonex') {
    const primary = overrideColor || (lightBg ? '#0B3D91' : '#FFFFFF');
    const green = overrideColor || '#1FA64A';
    // Authentic YY emblem: left blue unit (circle + downward triangle) & right green unit
    g.fillStyle = primary;
    g.beginPath();
    g.arc(-16.5, -1.5, 6.0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(-15.5, -17.0);
    g.lineTo(2.8, -17.0);
    g.lineTo(-6.35, 0.5);
    g.closePath();
    g.fill();

    g.fillStyle = green;
    g.beginPath();
    g.arc(3.5, -1.5, 6.0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(4.5, -17.0);
    g.lineTo(22.8, -17.0);
    g.lineTo(13.65, 0.5);
    g.closePath();
    g.fill();

    g.fillStyle = primary;
    g.font = `italic 900 13.5px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('YONEX', 0, 19);
  } else if (brand === 'lining') {
    const ink = overrideColor || (lightBg ? '#E60012' : '#FFFFFF');
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(-28, 4);
    g.bezierCurveTo(-10, 6, 1, -2, 10, -14);
    g.bezierCurveTo(15, -20, 21, -22, 29, -23);
    g.bezierCurveTo(18, -14, 11, -4, 3, 7);
    g.bezierCurveTo(-7, 15, -20, 14, -28, 4);
    g.closePath();
    g.fill();
    g.font = `900 13px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('LI-NING', 0, 23);
  } else if (brand === 'victor') {
    const ink = overrideColor || (lightBg ? '#0A2A6B' : '#FFFFFF');
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(-20, -18); g.lineTo(-9, -18); g.lineTo(0, 4);
    g.lineTo(9, -18); g.lineTo(20, -18); g.lineTo(5, 11);
    g.lineTo(-5, 11); g.closePath(); g.fill();
    g.fillStyle = overrideColor || '#EF4444';
    g.beginPath();
    g.moveTo(-8, -18); g.lineTo(0, -1); g.lineTo(8, -18);
    g.lineTo(3, -18); g.lineTo(0, -11); g.lineTo(-3, -18); g.closePath(); g.fill();
    g.fillStyle = ink;
    g.font = `900 13px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('VICTOR', 0, 24);
  } else {
    // Crisp SDC Club Crest (Saturday Badminton Club)
    const ink = lightBg ? '#065F46' : '#FFFFFF';
    const badgeFill = lightBg ? 'rgba(6,95,70,0.12)' : 'rgba(255,255,255,0.14)';
    g.fillStyle = badgeFill;
    g.strokeStyle = ink;
    g.lineWidth = 2.8;
    // Athletic shield crest
    g.beginPath();
    g.moveTo(-24, -18);
    g.lineTo(24, -18);
    g.lineTo(24, 4);
    g.quadraticCurveTo(24, 18, 0, 24);
    g.quadraticCurveTo(-24, 18, -24, 4);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = ink;
    g.font = `900 17px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('SDC', 0, 6);
  }
  g.restore();
}

// ------------------------------------------------------------------ main 1024x1024 torso texture

export function createJerseyTexture({
  name = '',
  brand = 'basic',
  color = '#10B981',
  accent = '#FFFFFF',
  accent2 = null,
  pattern = null,
  kit = null,
}) {
  const W = 1024;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  const k = SIGNATURE_KITS[kit || pattern];
  const base = k?.base || color || '#10B981';
  const base2 = k?.base2 || shade(base, -0.14);
  const acc = k?.accent || accent || '#FFFFFF';
  const acc2 = k?.accent2 || accent2 || shade(acc, 0.25);
  const darkFabric = luma(base) < 0.52;

  // Base vertical athletic fabric gradient
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, base);
  bg.addColorStop(0.65, base);
  bg.addColorStop(1, base2);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  drawFabricMesh(g, W, H, darkFabric);

  const key = kit || pattern;

  // ---- 8 Signature Dragon / Phoenix / Tiger Kits ----
  if (key === 'hoa-long') {
    // Crimson athletic side panels + shoulder flame piping
    g.fillStyle = '#B91C1C';
    g.fillRect(0, 300, 44, H - 300);
    g.fillRect(468, 300, 88, H - 300);
    g.fillRect(980, 300, 44, H - 300);
    drawFlames(g, 20, 740, 472, 284, '#991B1B', '#EA580C', '#FACC15', 0.42);
    // Rising fiery dragon across front chest & abdomen
    drawDragon(g, 272, 540, 1.32, {
      body1: '#DC2626',
      body2: '#F97316',
      belly: '#FDE047',
      outline: '#7F1D1D',
      glow: 'rgba(249,115,22,0.45)',
    });
    // Subtle golden flame aura on lower back
    drawFlames(g, 560, 810, 416, 214, '#DC2626', '#F97316', '#FDE047', 0.32);
  } else if (key === 'kim-phuong') {
    // Crisp white shoulder yoke curving down into deep navy body (matching Option 2!)
    g.fillStyle = '#F8FAFC';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, 0);
    g.lineTo(W, 250);
    g.bezierCurveTo(870, 310, 660, 310, 512, 250);
    g.bezierCurveTo(364, 330, 148, 330, 0, 250);
    g.closePath();
    g.fill();
    // Gold yoke border trim
    g.strokeStyle = '#F59E0B';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(0, 250);
    g.bezierCurveTo(148, 330, 364, 330, 512, 250);
    g.bezierCurveTo(660, 310, 870, 310, W, 250);
    g.stroke();
    // Golden Phoenix spreading wings across front chest
    drawPhoenix(g, 256, 520, 1.18, {
      primary: '#B45309',
      secondary: '#F59E0B',
      highlight: '#FEF08A',
      outline: '#451A03',
      glow: 'rgba(250,204,21,0.4)',
    });
    // Subtle golden feather motif on lower back
    drawCloudSwirl(g, 768, 860, 1.9, '#D97706', '#FDE047', 0.2);
  } else if (key === 'thanh-long') {
    // Auspicious light clouds across sky-blue jersey
    drawCloudSwirl(g, 130, 360, 1.5, '#E0F2FE', '#38BDF8', 0.45);
    drawCloudSwirl(g, 385, 650, 1.7, '#E0F2FE', '#0284C7', 0.42);
    drawCloudSwirl(g, 165, 840, 1.8, '#BAE6FD', '#0369A1', 0.45);
    drawCloudSwirl(g, 768, 780, 2.2, '#E0F2FE', '#0284C7', 0.3);
    // Intricate Azure Dragon coiling through clouds
    drawDragon(g, 268, 540, 1.32, {
      body1: '#1D4ED8',
      body2: '#38BDF8',
      belly: '#E0F2FE',
      outline: '#0C4A6E',
      glow: 'rgba(224,242,254,0.55)',
    });
  } else if (key === 'long-phuong') {
    // Deep emerald-obsidian cloud texture
    drawCloudSwirl(g, 120, 780, 1.7, '#1B4D45', '#D4AF37', 0.45);
    drawCloudSwirl(g, 390, 820, 1.6, '#1B4D45', '#D4AF37', 0.45);
    drawCloudSwirl(g, 768, 820, 2.1, '#1B4D45', '#D4AF37', 0.3);
    // Gold Dragon on left-center + Gold Phoenix soaring on upper-right!
    drawDragon(g, 205, 595, 0.98, {
      body1: '#B8860B',
      body2: '#EAB308',
      belly: '#FEF08A',
      outline: '#422006',
      glow: 'rgba(212,175,55,0.38)',
      flipX: true,
    });
    drawPhoenix(g, 345, 425, 0.72, {
      primary: '#92400E',
      secondary: '#D4AF37',
      highlight: '#FEF08A',
      outline: '#291504',
      glow: 'rgba(253,230,138,0.32)',
    });
  } else if (key === 'xich-long') {
    // Imperial red with golden clouds & blazing hem flames
    drawCloudSwirl(g, 130, 420, 1.4, '#991B1B', '#FACC15', 0.45);
    drawCloudSwirl(g, 385, 720, 1.6, '#991B1B', '#F97316', 0.45);
    drawFlames(g, 20, 770, 472, 254, '#991B1B', '#EA580C', '#FACC15', 0.48);
    drawFlames(g, 550, 810, 434, 214, '#7F1D1D', '#EA580C', '#FACC15', 0.35);
    drawDragon(g, 272, 540, 1.32, {
      body1: '#EAB308',
      body2: '#F97316',
      belly: '#FEF9C3',
      outline: '#7C2D12',
      glow: 'rgba(250,204,21,0.52)',
    });
  } else if (key === 'bach-ho') {
    // Pure white with razor-sharp blue tiger stripes
    drawTigerStripes(g, '#1D4ED8', '#3B82F6', '#0F295C');
  } else if (key === 'hoa-phuong') {
    // Charcoal black with blazing phoenix & roaring flames from hem
    drawFlames(g, 0, 700, 512, 324, '#991B1B', '#EA580C', '#FACC15', 0.78);
    drawFlames(g, 512, 760, 512, 264, '#7F1D1D', '#EA580C', '#FACC15', 0.45);
    drawPhoenix(g, 256, 495, 1.22, {
      primary: '#DC2626',
      secondary: '#F97316',
      highlight: '#FEF08A',
      outline: '#450A0A',
      glow: 'rgba(249,115,22,0.55)',
    });
  } else if (key === 'hac-long') {
    // Dark moss-obsidian with jade clouds & neon-lime dragon
    drawCloudSwirl(g, 130, 760, 1.7, '#1B4332', '#4ADE80', 0.48);
    drawCloudSwirl(g, 395, 360, 1.5, '#1B4332', '#A3E635', 0.42);
    drawCloudSwirl(g, 768, 800, 2.2, '#1B4332', '#4ADE80', 0.35);
    drawDragon(g, 268, 540, 1.32, {
      body1: '#65A30D',
      body2: '#A3E635',
      belly: '#ECFCCB',
      outline: '#14532D',
      glow: 'rgba(163,230,53,0.48)',
    });
  } else {
    // Standard Tour / Club Patterns (diagonal, chevron, wave, geo, lightning, basic)
    g.save();
    if (pattern === 'diagonal') {
      g.fillStyle = acc;
      g.globalAlpha = 0.25;
      g.beginPath(); g.moveTo(0, 760); g.lineTo(512, 260); g.lineTo(512, 430); g.lineTo(0, 930); g.closePath(); g.fill();
      g.globalAlpha = 0.72;
      g.beginPath(); g.moveTo(0, 840); g.lineTo(512, 340); g.lineTo(512, 390); g.lineTo(0, 890); g.closePath(); g.fill();
    } else if (pattern === 'chevron') {
      g.fillStyle = acc;
      g.globalAlpha = 0.75;
      g.beginPath(); g.moveTo(40, 420); g.lineTo(256, 620); g.lineTo(472, 420); g.lineTo(472, 515); g.lineTo(256, 715); g.lineTo(40, 515); g.closePath(); g.fill();
      g.fillStyle = acc2;
      g.globalAlpha = 0.45;
      g.beginPath(); g.moveTo(40, 560); g.lineTo(256, 760); g.lineTo(472, 560); g.lineTo(472, 620); g.lineTo(256, 820); g.lineTo(40, 620); g.closePath(); g.fill();
    } else if (pattern === 'wave') {
      g.fillStyle = acc;
      g.globalAlpha = 0.6;
      g.beginPath(); g.moveTo(0, 680); g.bezierCurveTo(180, 520, 340, 760, 512, 600); g.lineTo(512, 740); g.bezierCurveTo(340, 900, 180, 660, 0, 820); g.closePath(); g.fill();
    } else if (pattern === 'geo') {
      g.fillStyle = acc;
      g.globalAlpha = 0.35;
      g.beginPath(); g.moveTo(240, 380); g.lineTo(490, 220); g.lineTo(490, 620); g.lineTo(310, 760); g.closePath(); g.fill();
      g.strokeStyle = acc; g.globalAlpha = 0.85; g.lineWidth = 14;
      g.beginPath(); g.moveTo(30, 780); g.lineTo(490, 420); g.stroke();
    } else if (pattern === 'lightning') {
      g.fillStyle = acc;
      g.globalAlpha = 0.55;
      g.beginPath(); g.moveTo(360, 180); g.lineTo(180, 520); g.lineTo(275, 520); g.lineTo(140, 920); g.lineTo(360, 460); g.lineTo(265, 460); g.closePath(); g.fill();
    } else {
      // Default Pro Geometric Athletic Pattern (emerald green SDC jersey or bot colorways!)
      const darkShard = shade(base, -0.32);
      const midShard = shade(base, -0.16);
      const brightShard = shade(base, 0.34);

      // Layered geometric low-poly athletic facets across front chest & flanks
      g.fillStyle = darkShard;
      g.globalAlpha = 0.62;
      g.beginPath(); g.moveTo(0, 640); g.lineTo(210, 460); g.lineTo(140, 1024); g.lineTo(0, 1024); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(512, 580); g.lineTo(310, 420); g.lineTo(410, 1024); g.lineTo(512, 1024); g.closePath(); g.fill();

      g.fillStyle = midShard;
      g.globalAlpha = 0.55;
      g.beginPath(); g.moveTo(140, 1024); g.lineTo(256, 560); g.lineTo(410, 1024); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(0, 260); g.lineTo(165, 360); g.lineTo(0, 520); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(512, 240); g.lineTo(355, 360); g.lineTo(512, 510); g.closePath(); g.fill();

      // Dynamic bright geometric highlight chevrons & laser lines
      g.fillStyle = brightShard;
      g.globalAlpha = 0.42;
      g.beginPath(); g.moveTo(76, 460); g.lineTo(256, 610); g.lineTo(436, 460); g.lineTo(436, 515); g.lineTo(256, 665); g.lineTo(76, 515); g.closePath(); g.fill();

      g.strokeStyle = brightShard;
      g.globalAlpha = 0.72;
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(40, 415); g.lineTo(256, 585); g.lineTo(472, 415);
      g.stroke();

      g.strokeStyle = '#FFFFFF';
      g.globalAlpha = 0.32;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(64, 380); g.lineTo(256, 530); g.lineTo(448, 380);
      g.stroke();

      // Geometric accent panels on lower back so 360-degree view looks cohesive
      g.fillStyle = darkShard;
      g.globalAlpha = 0.48;
      g.beginPath(); g.moveTo(512, 680); g.lineTo(768, 590); g.lineTo(1024, 680); g.lineTo(1024, 1024); g.lineTo(512, 1024); g.closePath(); g.fill();
      g.strokeStyle = brightShard;
      g.globalAlpha = 0.55;
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(520, 680); g.lineTo(768, 590); g.lineTo(1016, 680); g.stroke();
    }
    // Athletic side stripe panels
    g.fillStyle = acc;
    g.globalAlpha = 0.88;
    g.fillRect(0, 340, 32, H - 340);
    g.fillRect(480, 340, 64, H - 340);
    g.fillRect(992, 340, 32, H - 340);
    g.restore();
  }

  // ---- Athletic Collar Ribbing (top band) ----
  const collarColor = k?.collar || acc;
  g.fillStyle = collarColor;
  g.fillRect(0, 0, W, 56);
  // Crisp V-notch or athletic collar trim at front center (x = 256)
  g.beginPath();
  g.moveTo(186, 48);
  g.quadraticCurveTo(256, 134, 326, 48);
  g.lineTo(308, 48);
  g.quadraticCurveTo(256, 108, 204, 48);
  g.closePath();
  g.fill();
  g.strokeStyle = acc2;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(0, 56);
  g.lineTo(W, 56);
  g.stroke();

  // ---- Crisp Brand Logo on Athlete's RIGHT CHEST (x ~ 166, y ~ 238) ----
  const chestBgLight = key === 'kim-phuong' ? true : !darkFabric;
  const logoOverride =
    key === 'long-phuong'
      ? '#FDE68A'
      : key === 'hac-long'
        ? '#A3E635'
        : key === 'xich-long'
          ? '#FEF08A'
          : key === 'hoa-phuong'
            ? '#FACC15'
            : null;
  drawBrandMarkOnCanvas(g, brand, 166, 242, 1.38, { lightBg: chestBgLight, overrideColor: logoOverride });

  // ---- Player Name & Number on BACK (centered at x = 768) ----
  const num = numberFor(name);
  const backInk = darkFabric ? '#FFFFFF' : '#0F172A';
  const backStroke = darkFabric ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.65)';
  g.save();
  g.textAlign = 'center';
  const bare = String(name || '').replace(/\s+bot$/i, '').trim();
  const label = (bare.length > 14 ? bare.split(/\s+/).pop() : bare).toUpperCase().slice(0, 14);
  let fontSize = 54;
  g.font = `900 ${fontSize}px ${FONT}`;
  while (g.measureText(label).width > 340 && fontSize > 24) {
    fontSize -= 2;
    g.font = `900 ${fontSize}px ${FONT}`;
  }
  if (label) {
    g.lineWidth = 6;
    g.strokeStyle = backStroke;
    g.strokeText(label, 768, 290);
    g.fillStyle = backInk;
    g.fillText(label, 768, 290);
  }
  g.font = `900 185px ${FONT}`;
  g.lineWidth = 10;
  g.strokeStyle = backStroke;
  g.strokeText(String(num), 768, 520);
  g.fillStyle = backInk;
  g.fillText(String(num), 768, 520);
  // Subtle brand mark on upper nape of back
  drawBrandMarkOnCanvas(g, brand, 768, 126, 0.72, { lightBg: !darkFabric, overrideColor: logoOverride });
  g.restore();

  // Bottom hem stitching highlight
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(0, H - 14, W, 14);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ------------------------------------------------------------------ sleeve texture (512x512)

export function createSleeveTexture({ brand = 'basic', color = '#10B981', accent = '#FFFFFF', accent2 = null, kit = null, pattern = null }) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const k = SIGNATURE_KITS[kit || pattern];
  const base = k?.yoke || k?.base || color || '#10B981';
  const acc = k?.accent || accent || '#FFFFFF';
  const acc2 = k?.accent2 || accent2 || shade(acc, 0.2);

  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  drawFabricMesh(g, S, S, luma(base) < 0.52);

  // Dynamic shoulder pattern strip
  const key = kit || pattern;
  if (key === 'hoa-long' || key === 'xich-long' || key === 'hoa-phuong') {
    drawFlames(g, 0, 260, S, 200, acc, acc2, '#FEF08A', 0.45);
  } else if (key === 'bach-ho') {
    g.fillStyle = '#1D4ED8';
    g.globalAlpha = 0.7;
    g.beginPath(); g.moveTo(40, 120); g.lineTo(260, 220); g.lineTo(220, 265); g.lineTo(20, 175); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(310, 140); g.lineTo(480, 250); g.lineTo(445, 290); g.lineTo(280, 185); g.closePath(); g.fill();
    g.globalAlpha = 1;
  } else if (key === 'kim-phuong') {
    g.fillStyle = '#142758';
    g.fillRect(0, 290, S, 160);
  } else if (key === 'hac-long' || key === 'long-phuong' || key === 'thanh-long') {
    drawCloudSwirl(g, 256, 260, 1.5, acc2, acc, 0.3);
  }

  // Crisp athletic sleeve cuff bands
  g.fillStyle = k?.collar || acc;
  g.fillRect(0, S - 74, S, 54);
  g.fillStyle = acc2;
  g.fillRect(0, S - 84, S, 10);

  // Small brand detail on outer sleeve
  if (brand && brand !== 'basic') {
    drawBrandMarkOnCanvas(g, brand, 256, 220, 0.9, { lightBg: luma(base) > 0.55 });
  } else {
    // Subtle geometric accent on basic club sleeve
    g.fillStyle = shade(base, -0.22);
    g.globalAlpha = 0.45;
    g.beginPath();
    g.moveTo(0, 180); g.lineTo(256, 300); g.lineTo(512, 180); g.lineTo(512, 340); g.lineTo(256, 420); g.lineTo(0, 340);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ------------------------------------------------------------------ shorts texture (512x512)

export function createShortsTexture({ brand = 'basic', color = '#141B26', accent = '#374151', pattern = null, kit = null }) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const k = SIGNATURE_KITS[kit];
  const base = color || k?.shorts || '#141B26';
  const acc = accent || k?.shortsAccent || '#F59E0B';
  const darkFabric = luma(base) < 0.52;

  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  drawFabricMesh(g, S, S, darkFabric);

  // Waistband
  g.fillStyle = shade(base, -0.25);
  g.fillRect(0, 0, S, 64);
  g.fillStyle = acc;
  g.fillRect(0, 62, S, 8);

  // Flame or cloud motif on lower leg hem for signature shorts
  if (pattern === 'flame' || kit === 'hoa-long' || kit === 'xich-long' || kit === 'hoa-phuong') {
    drawFlames(g, 0, 290, S, 222, '#DC2626', acc, '#FEF08A', 0.65);
  } else if (pattern === 'cloud' || kit === 'long-phuong' || kit === 'hac-long') {
    drawCloudSwirl(g, 130, 390, 1.3, shade(base, 0.14), acc, 0.55);
    drawCloudSwirl(g, 380, 390, 1.3, shade(base, 0.14), acc, 0.55);
  } else {
    // Crisp athletic side stripes
    g.fillStyle = acc;
    g.fillRect(0, 70, 28, S - 70);
    g.fillRect(S - 28, 70, 28, S - 70);
  }

  // Brand mark on front lower hem
  if (brand && brand !== 'basic') {
    drawBrandMarkOnCanvas(g, brand, 256, 418, 0.85, { lightBg: !darkFabric });
  }

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ------------------------------------------------------------------ racket stringbed texture (512x512)

export function createRacketStringTexture(brand = 'basic', accent = '#DC2626', frameColor = '#14181F') {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);

  // Subtle translucent bed sheen so fine strings read crisply against any background
  g.fillStyle = 'rgba(255,255,255,0.05)';
  g.fillRect(0, 0, S, S);

  // Ultra-fine evenly tensioned tournament badminton string grid (22 mains x 22 crosses)
  g.strokeStyle = 'rgba(248,250,252,0.72)';
  g.lineWidth = 2.0;
  for (let i = 20; i < S; i += 22) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
  }

  // Pick high-contrast stencil color matching the racket's own palette (e.g. yellow on Nanoflare 1000Z!)
  const hexLuma = (hex) => {
    const h = String(hex || '#000').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
    if (Number.isNaN(n)) return 0;
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  };
  const stencilInk = hexLuma(accent) > 0.28 ? accent : hexLuma(frameColor) > 0.28 ? frameColor : '#DC2626';

  // Painted sports stencil in the center of the stringbed
  g.save();
  if (brand === 'yonex') {
    // Authentic BWF Yonex AC418 vertical stringbed stencil (rotated +90° clockwise, NO "YONEX" text):
    // two bold circles stacked on the left + two left-pointing triangles stacked on the right,
    // painted crisply onto the string mesh so the open string squares remain visible!
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(Math.PI / 2);
    g.scale(6.2, 6.2);
    pathYonexYY(g);
    g.clip();
    // Subtle ink halo + thick painted stencil strings matching real tournament Yonex rackets
    g.fillStyle = stencilInk;
    g.globalAlpha = 0.24;
    g.fillRect(-60, -60, 120, 120);
    g.restore();

    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(Math.PI / 2);
    g.scale(6.2, 6.2);
    pathYonexYY(g);
    g.clip();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 0.96;
    g.strokeStyle = stencilInk;
    g.lineWidth = 6.2;
    for (let i = 20; i < S; i += 22) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
    }
    g.restore();
  } else if (brand && brand !== 'basic') {
    g.globalAlpha = 0.85;
    drawBrandMarkOnCanvas(g, brand, S / 2, S / 2 + 8, 4.0, { lightBg: false, overrideColor: stencilInk });
  } else {
    g.globalAlpha = 0.85;
    g.font = '900 94px "Bricolage Grotesque", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = stencilInk;
    g.fillText('SDC', S / 2, S / 2 + 4);
  }
  g.restore();

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

// ------------------------------------------------------------------ overgrip wrap texture (256x256)

export function createGripWrapTexture(baseColor = '#F8FAFC') {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = baseColor;
  g.fillRect(0, 0, S, S);

  // Subtle diagonal spiral overgrip wrap grooves & soft perforated texture
  g.strokeStyle = 'rgba(15,23,42,0.16)';
  g.lineWidth = 4;
  for (let y = -S; y < S * 2; y += 26) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(S, y + 64);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, y + 3);
    g.lineTo(S, y + 67);
    g.stroke();
    g.strokeStyle = 'rgba(15,23,42,0.16)';
    g.lineWidth = 4;
  }

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

// ------------------------------------------------------------------ Real 2048px Racket Artwork -> 3D Planar Projection Textures
// All 25 rackets share the same 45° diagonal studio PNG layout (grip bottom-left -> head top-right).
// We rotate -45° upright, auto-crop tight bounds, clear exterior & stringbed white holes, and build:
//   - bodyTex   (512x1024, 14-pass edge-bleed around solid frame/shaft/cone/grip -> zero white seams on 3D mesh)
//   - stringTex (512x1024, transparent exterior + open string squares -> exact strings & brand stencil)

export const RACKET_ART_URLS = {
  'basic-racket': '/gear/club/racket_basic.webp',
  'yonex-astrox-100zz': '/gear/yonex/racket_yonex-astrox-100zz.webp',
  'yonex-nanoflare-1000z': '/gear/yonex/racket_yonex-nanoflare-1000z.webp',
  'yonex-astrox-99-pro': '/gear/yonex/racket_yonex-astrox-99-pro.webp',
  'yonex-astrox-88d-pro': '/gear/yonex/racket_yonex-astrox-88d-pro.webp',
  'yonex-nanoflare-800-pro': '/gear/yonex/racket_yonex-nanoflare-800-pro.webp',
  'yonex-arcsaber-11-pro': '/gear/yonex/racket_yonex-arcsaber-11-pro.webp',
  'yonex-astrox-77-pro': '/gear/yonex/racket_yonex-astrox-77-pro.webp',
  'yonex-nanoflare-001': '/gear/yonex/racket_yonex-nanoflare-001.webp',
  'lining-axforce-90-dragon': '/gear/lining/racket_lining-axforce-90-dragon.webp',
  'lining-axforce-100': '/gear/lining/racket_lining-axforce-100.webp',
  'lining-bladex-900-sun': '/gear/lining/racket_lining-bladex-900-sun.webp',
  'lining-halbertec-9000': '/gear/lining/racket_lining-halbertec-9000.webp',
  'lining-halbertec-8000': '/gear/lining/racket_lining-halbertec-8000.webp',
  'lining-aeronaut-9000': '/gear/lining/racket_lining-aeronaut-9000.webp',
  'lining-tectonic-7': '/gear/lining/racket_lining-tectonic-7.webp',
  'lining-windstorm-72': '/gear/lining/racket_lining-windstorm-72.webp',
  'victor-thruster-ryuga-metallic': '/gear/victor/racket_victor-thruster-ryuga-metallic.webp',
  'victor-thruster-ryuga-2': '/gear/victor/racket_victor-thruster-ryuga-2.webp',
  'victor-auraspeed-90k-metallic': '/gear/victor/racket_victor-auraspeed-90k-metallic.webp',
  'victor-thruster-f-ultra': '/gear/victor/racket_victor-thruster-f-ultra.webp',
  'victor-auraspeed-100x': '/gear/victor/racket_victor-auraspeed-100x.webp',
  'victor-drive-x-10-metallic': '/gear/victor/racket_victor-drive-x-10-metallic.webp',
  'victor-jetspeed-s12': '/gear/victor/racket_victor-jetspeed-s12.webp',
  'victor-brave-sword-12': '/gear/victor/racket_victor-brave-sword-12.webp',
};

const racketArtCache = new Map();

export function loadRacketArtworkTextures(racketId, anisotropy = 8) {
  const url = RACKET_ART_URLS[racketId];
  if (!url) return Promise.resolve(null);
  if (racketArtCache.has(racketId)) return racketArtCache.get(racketId);

  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        // 1. Rotate diagonal 45° PNG strictly upright onto a spacious 1280x1280 white canvas
        const SC = 1280;
        const sc = document.createElement('canvas');
        sc.width = SC;
        sc.height = SC;
        const sg = sc.getContext('2d', { willReadFrequently: true });
        sg.fillStyle = '#FFFFFF';
        sg.fillRect(0, 0, SC, SC);
        sg.save();
        sg.translate(SC / 2, SC / 2);
        sg.rotate(-Math.PI / 4);
        sg.drawImage(img, -450, -450, 900, 900);
        sg.restore();

        // 2. Scan upright canvas to find exact tight non-white bounds (head tip -> butt bottom, left -> right)
        const sIm = sg.getImageData(0, 0, SC, SC);
        const sd = sIm.data;
        let minX = SC, maxX = 0, minY = SC, maxY = 0;
        for (let y = 0; y < SC; y += 2) {
          for (let x = 0; x < SC; x += 2) {
            const o = (y * SC + x) * 4;
            const r = sd[o], g = sd[o + 1], b = sd[o + 2];
            if (Math.min(r, g, b) < 232 || Math.max(r, g, b) - Math.min(r, g, b) > 18) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX <= minX || maxY <= minY) {
          resolve(null);
          return;
        }
        // Keep exact symmetry around the detected head/racket horizontal center
        const bw = maxX - minX + 2;
        const bh = maxY - minY + 2;

        // 3. Draw normalized upright racket onto 512x1024 canvas (padX = 24 -> U_HALF = 0.453125, v = 0 butt .. 1 tip)
        const W = 512;
        const H = 1024;
        const PAD_X = 24;
        const up = document.createElement('canvas');
        up.width = W;
        up.height = H;
        const ug = up.getContext('2d', { willReadFrequently: true });
        ug.fillStyle = '#FFFFFF';
        ug.fillRect(0, 0, W, H);
        ug.drawImage(sc, minX - 1, minY - 1, bw, bh, PAD_X, 0, W - PAD_X * 2, H);

        // 4. BFS flood-fill exterior white background from borders
        const baseIm = ug.getImageData(0, 0, W, H);
        const bd = baseIm.data;
        const total = W * H;
        const exterior = new Uint8Array(total);
        const queue = new Int32Array(total);
        let head = 0;
        let tail = 0;

        const isWhiteBg = (idx) => {
          const o = idx * 4;
          const r = bd[o], g = bd[o + 1], b = bd[o + 2];
          const mx = Math.max(r, g, b);
          const mn = Math.min(r, g, b);
          return mn > 224 && mx - mn < 24;
        };
        const pushBg = (x, y) => {
          const idx = y * W + x;
          if (exterior[idx] || !isWhiteBg(idx)) return;
          exterior[idx] = 1;
          queue[tail++] = idx;
        };
        for (let x = 0; x < W; x++) {
          pushBg(x, 0);
          pushBg(x, H - 1);
        }
        for (let y = 0; y < H; y++) {
          pushBg(0, y);
          pushBg(W - 1, y);
        }
        while (head < tail) {
          const idx = queue[head++];
          bd[idx * 4 + 3] = 0;
          const x = idx % W;
          const y = (idx - x) / W;
          if (x > 0) pushBg(x - 1, y);
          if (x < W - 1) pushBg(x + 1, y);
          if (y > 0) pushBg(x, y - 1);
          if (y < H - 1) pushBg(x, y + 1);
        }

        // 5. Build stringTex: keep crisp strings & real colored stencil, clear open white cells inside head
        const strCanvas = document.createElement('canvas');
        strCanvas.width = W;
        strCanvas.height = H;
        const strCtx = strCanvas.getContext('2d');
        const strIm = new ImageData(new Uint8ClampedArray(bd), W, H);
        const stD = strIm.data;
        const maxHeadY = Math.floor(H * 0.44);
        for (let y = 0; y < maxHeadY; y++) {
          for (let x = 0; x < W; x++) {
            const idx = y * W + x;
            if (exterior[idx]) continue;
            const o = idx * 4;
            const r = stD[o], g = stD[o + 1], b = stD[o + 2];
            const mx = Math.max(r, g, b);
            const mn = Math.min(r, g, b);
            const sat = mx - mn;
            if (mn > 222 && sat < 24) {
              stD[o + 3] = 0;
            } else if (mn > 186 && sat < 24) {
              // Softly feather anti-aliased white fringe along dark string lines
              const t = (222 - mn) / 36;
              stD[o + 3] = Math.round(255 * Math.max(0, Math.min(1, t)));
            }
          }
        }
        strCtx.putImageData(strIm, 0, 0);
        const stringTex = new CanvasTexture(strCanvas);
        stringTex.colorSpace = SRGBColorSpace;
        stringTex.anisotropy = Math.max(4, anisotropy);
        stringTex.needsUpdate = true;

        // 6. Build bodyTex: clear interior stringbed holes so frame never gets white fringe, then 14-pass edge bleed
        const bodyCanvas = document.createElement('canvas');
        bodyCanvas.width = W;
        bodyCanvas.height = H;
        const bodyCtx = bodyCanvas.getContext('2d');
        const bodyIm = new ImageData(new Uint8ClampedArray(bd), W, H);
        const boD = bodyIm.data;

        const cx = W * 0.5;
        const cy = H * 0.21;
        const rx = (W - PAD_X * 2) * 0.415;
        const ry = H * 0.172;
        for (let y = 0; y < maxHeadY; y++) {
          const ny = (y - cy) / ry;
          const ny2 = ny * ny;
          if (ny2 >= 1) continue;
          for (let x = 0; x < W; x++) {
            const nx = (x - cx) / rx;
            if (nx * nx + ny2 < 1.0) {
              boD[(y * W + x) * 4 + 3] = 0;
            }
          }
        }

        // 14-pass 4-neighbor alpha dilation so rounded 3D frame/shaft/cone/grip edges stay 100% seam-free
        let cur = new Uint8ClampedArray(boD);
        let nxt = new Uint8ClampedArray(boD);
        for (let pass = 0; pass < 14; pass++) {
          nxt.set(cur);
          for (let y = 1; y < H - 1; y++) {
            const row = y * W;
            for (let x = 1; x < W - 1; x++) {
              const idx = row + x;
              const o = idx * 4;
              if (cur[o + 3] > 200) continue;
              let sr = 0, sg2 = 0, sb = 0, cnt = 0;
              const n1 = (idx - 1) * 4;
              const n2 = (idx + 1) * 4;
              const n3 = (idx - W) * 4;
              const n4 = (idx + W) * 4;
              if (cur[n1 + 3] > 200) { sr += cur[n1]; sg2 += cur[n1 + 1]; sb += cur[n1 + 2]; cnt++; }
              if (cur[n2 + 3] > 200) { sr += cur[n2]; sg2 += cur[n2 + 1]; sb += cur[n2 + 2]; cnt++; }
              if (cur[n3 + 3] > 200) { sr += cur[n3]; sg2 += cur[n3 + 1]; sb += cur[n3 + 2]; cnt++; }
              if (cur[n4 + 3] > 200) { sr += cur[n4]; sg2 += cur[n4 + 1]; sb += cur[n4 + 2]; cnt++; }
              if (cnt > 0) {
                nxt[o] = (sr / cnt) | 0;
                nxt[o + 1] = (sg2 / cnt) | 0;
                nxt[o + 2] = (sb / cnt) | 0;
                nxt[o + 3] = 255;
              }
            }
          }
          const tmp = cur;
          cur = nxt;
          nxt = tmp;
        }
        boD.set(cur);
        bodyCtx.putImageData(bodyIm, 0, 0);

        const bodyTex = new CanvasTexture(bodyCanvas);
        bodyTex.colorSpace = SRGBColorSpace;
        bodyTex.anisotropy = Math.max(4, anisotropy);
        bodyTex.needsUpdate = true;

        resolve({ bodyTex, stringTex });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

  racketArtCache.set(racketId, p);
  return p;
}
