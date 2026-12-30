// Unified Mixamo-Rigged 3D Badminton Player (`PlayerRig`)
// Loads `/models/player_rigged.fbx` via FBXLoader once, automatically recovers missing textures from
// `/models/player.glb` via GLTFLoader, generates a crisp distinct Royal Navy jersey texture for the
// Opponent/Bot (recoloring ONLY cloth pixels while keeping skin/face/hair 100% natural), enforces max
// anisotropic filtering + sRGB + matte athletic cloth (metalness = 0, roughness = 0.8), attaches the
// 3D racket centered on the grip at `mixamorigRightHand`, and drives smooth 3-phase eased biomechanics
// (Spine -> RightArm -> RightForeArm -> RightHand) across Lobby, Shop, Versus, and Live Match.

import {
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  CylinderGeometry,
  TubeGeometry,
  Shape,
  ShapeGeometry,
  CatmullRomCurve3,
  RingGeometry,
  BufferGeometry,
  BufferAttribute,
  CanvasTexture,
  DataTexture,
  TextureLoader,
  Box3,
  Vector3,
  Vector4,
  Quaternion,
  Euler,
  Color,
  SRGBColorSpace,
  NoColorSpace,
  RGBAFormat,
  LinearFilter,
  LinearMipmapLinearFilter,
  DoubleSide,
  AdditiveBlending,
  MathUtils,
} from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SIGNATURE_KITS, createRacketStringTexture, createGripWrapTexture } from './jerseyTextures.js';
import { getFlagPatchTexture } from './flags.js';
import { teamOf } from './physics.js';

export const WAIST = 0.92;
const TARGET_HEIGHT = 1.75;
const FBX_URL = '/models/player_rigged.fbx';
const GLB_URL = '/models/player.glb';

// 3-phase swing durations (seconds): 120ms prep -> 100ms contact whip -> 250ms follow-through recovery
const SWING_PREP_S = 0.12;
const SWING_HIT_S = 0.10;
const SWING_RECOVER_S = 0.25;
const SWING_TOTAL_S = SWING_PREP_S + SWING_HIT_S + SWING_RECOVER_S; // 0.47s

// Reusable scratch math objects (zero per-frame allocations)
const vTmp = new Vector3();
const vTmp2 = new Vector3();
const vHandOff = new Vector3();
const vShUp = new Vector3();
const qDelta = new Quaternion();
const qLocal = new Quaternion();
const qHandWorld = new Quaternion();
const eDelta = new Euler(0, 0, 0, 'YXZ');
// Calibrated local rotation from mixamorigLeftHandIndex1 -> shuttlecock (+Y = feathers up/forward, cork tilted slightly down toward racket)
const Q_HAND_TO_SHUTTLE = new Quaternion(0.5557, -0.1771, -0.6073, -0.5394).normalize();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (dt, rate) => 1 - Math.exp(-Math.max(0, dt) * rate);

// Easing curves for natural 3-phase badminton biomechanics
const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

// ------------------------------------------------------------------ Max Anisotropy Registry

let maxAnisotropy = 16;
const trackedTextures = new Set();

export function setMaxAnisotropy(n) {
  const val = Math.min(16, Math.max(1, Math.floor(Number(n) || 1)));
  maxAnisotropy = val;
  for (const tex of trackedTextures) {
    tex.anisotropy = val;
    tex.needsUpdate = true;
  }
}

const isPow2 = (v) => v > 0 && (v & (v - 1)) === 0;

function registerTexture(tex) {
  if (!tex) return tex;
  tex.colorSpace = SRGBColorSpace;
  const img = tex.image;
  const w = img?.width || img?.naturalWidth || 0;
  const h = img?.height || img?.naturalHeight || 0;
  const pot = w === 0 || h === 0 || (isPow2(w) && isPow2(h));
  tex.anisotropy = pot ? Math.min(16, maxAnisotropy) : 1;
  tex.minFilter = pot ? LinearMipmapLinearFilter : LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = pot;
  tex.needsUpdate = true;
  trackedTextures.add(tex);
  return tex;
}

// ------------------------------------------------------------------ Gear Look Mapper

export function gearLook(l) {
  if (!l) return {};
  const o = {};
  if (l.shirtId) o.shirtId = l.shirtId;
  if (l.shirt) o.shirt = l.shirt;
  if (l.shirtAccent) o.shirtAccent = l.shirtAccent;
  if (l.shirtAccent2) o.shirtAccent2 = l.shirtAccent2;
  if (l.shirtBrand) o.shirtBrand = l.shirtBrand;
  if (l.shirtPattern) o.shirtPattern = l.shirtPattern;
  if (l.shirtKit) o.shirtKit = l.shirtKit;
  if (l.shirtIsStarter != null) o.shirtIsStarter = l.shirtIsStarter;
  if (l.shortsId) o.shortsId = l.shortsId;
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
  if (l.country) o.country = l.country;
  return o;
}

// ------------------------------------------------------------------ UV Region Mask & Dynamic Kit Recolorer
// Rasterizes the FBX mesh's own 3D vertex heights onto a 512x512 UV mask once on load so we know
// EXACTLY which pixels belong to:
//   1 = SHIRT (torso + short sleeves, excluding bare forearms & neck)
//   2 = SHORTS (pelvis + shorts legs, excluding lower thighs)
//   3 = SHOES (feet, excluding socks & gum outsole)
//   4 = HEADBAND / WRISTBAND
//   0 = SKIN / FACE / EYES / HAIR / SOCKS (NEVER recolored!)

const MASK_SIZE = 1024;
const FONT = '"Bricolage Grotesque", system-ui, -apple-system, sans-serif';

function parseHexRGB(hex) {
  let h = String(hex || '#FFFFFF').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function colorLuma(rgb) {
  return (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
}

function numberFor(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 1 + (h % 23);
}

// Exact 3D shorts cuff hem in FBX bind-pose space (after `levelShortsCuffGeometry` flattens both cuffs):
// - Outer shorts skirt hem sits flat & symmetric on both legs at y = -0.153 (painted down to -0.1545)
// - Inner bare thigh emerges cleanly from the tucked underside seam at y = -0.149 (cuts cleanly at -0.1485)
function shortsHemY(x, z) {
  const isRight = x < 0;
  const cx = isRight ? -0.0734 : 0.0695;
  const cz = isRight ? -0.0150 : -0.0203;
  const r = Math.hypot(x - cx, z - cz);
  const t = clamp((r - 0.0415) / 0.005, 0, 1);
  const s = t * t * (3 - 2 * t);
  return -0.1485 + (-0.1545 - -0.1485) * s;
}

function buildRegionMask(fbx) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = MASK_SIZE;
  c.height = MASK_SIZE;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000000';
  g.fillRect(0, 0, MASK_SIZE, MASK_SIZE);

  // Use raw mesh coordinates (FBX bind pose: height ~ [-0.50 .. +0.50], center waist ~ 0)
  const drawZone = (pos, uv, idx, i0, i1, i2) => {
    const a = idx ? idx.getX(i0) : i0;
    const b = idx ? idx.getX(i1) : i1;
    const d = idx ? idx.getX(i2) : i2;
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(d)) / 3;
    const cy = (pos.getY(a) + pos.getY(b) + pos.getY(d)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3;

    const ax = Math.abs(cx);
    let fill = null;
    let dilate = 0;
    const sleeveBottomY = 0.186 + Math.max(0, ax - 0.108) * 0.38;
    const hemY = shortsHemY(cx, cz);
    if (cy >= 0.015 && cy <= 0.285 && ax <= 0.108) {
      fill = '#FF0000'; // 1 = SHIRT core torso (100% cloth, never skin — preserves golden flames!)
      dilate = 1.0;
    } else if (
      (cy > 0.285 && cy <= 0.345 && ax <= 0.108) ||
      (cy >= sleeveBottomY && cy <= 0.340 && ax > 0.108 && ax < 0.164)
    ) {
      fill = '#FF00FF'; // 6 = SHIRT collar & short sleeves (skin-guarded for neck/biceps)
      dilate = 0;
    } else if (cy >= hemY + 0.022 && cy < 0.015 && ax < 0.145) {
      fill = '#00FF00'; // 2 = SHORTS (kept strictly above hem so straddling triangles never paint black onto bare thighs!)
      dilate = 0;
    } else if (cy >= -0.355 && cy < hemY + 0.022 && ax < 0.148) {
      fill = '#00FFFF'; // 5 = BARE LEGS (covers up past cuff lip so shader hem cuts razor-clean with zero jagged residue)
      dilate = 0;
    } else if (cy < -0.425) {
      fill = '#0000FF'; // 3 = SHOES
      dilate = 1.0;
    } else if ((cy >= 0.432 && cy <= 0.480) || (cy >= 0.036 && cy <= 0.060 && ax >= 0.195)) {
      fill = '#FFFF00'; // 4 = HEADBAND & WRISTBANDS (strictly cuff ring, never forearm skin)
      dilate = 0;
    }
    if (!fill) return;

    const u0 = uv.getX(a) * MASK_SIZE;
    const v0 = uv.getY(a) * MASK_SIZE;
    const u1 = uv.getX(b) * MASK_SIZE;
    const v1 = uv.getY(b) * MASK_SIZE;
    const u2 = uv.getX(d) * MASK_SIZE;
    const v2 = uv.getY(d) * MASK_SIZE;

    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(u0, v0);
    g.lineTo(u1, v1);
    g.lineTo(u2, v2);
    g.closePath();
    g.fill();
    if (dilate > 0) {
      g.strokeStyle = fill;
      g.lineWidth = dilate;
      g.stroke();
    }
  };

  fbx.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const pos = o.geometry.attributes?.position;
    const uv = o.geometry.attributes?.uv;
    if (!pos || !uv) return;
    const idx = o.geometry.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      drawZone(pos, uv, idx, t * 3, t * 3 + 1, t * 3 + 2);
    }
  });

  const data = g.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
  const mask = new Uint8Array(MASK_SIZE * MASK_SIZE);
  for (let i = 0; i < mask.length; i++) {
    const r = data[i * 4];
    const gr = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    if (r > 128 && gr > 128) mask[i] = 4;      // bands
    else if (r > 128 && b > 128) mask[i] = 6;  // shirt collar & sleeves (skin-guarded)
    else if (gr > 128 && b > 128) mask[i] = 5; // bare legs
    else if (r > 128) mask[i] = 1;             // shirt core torso (100% cloth)
    else if (gr > 128) mask[i] = 2;            // shorts
    else if (b > 128) mask[i] = 3;             // shoes
  }
  return mask;
}

function captureBaseImageData(srcTex) {
  if (!srcTex || !srcTex.image || typeof document === 'undefined') return null;
  const img = srcTex.image;
  const w = img.width || 1024;
  const h = img.height || 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  return { w, h, data: g.getImageData(0, 0, w, h).data };
}

// LRU cache for dynamic kit textures so hovering items in the Shop is instant (<1ms) and memory-safe
const kitTexCache = new Map();
const MAX_KIT_CACHE = 28;

function getDynamicKitTexture(tpl, opts) {
  if (!tpl.baseImg || typeof document === 'undefined') return tpl.fallbackMap || null;

  const sig = SIGNATURE_KITS[opts.shirtKit || opts.shirtPattern];
  // Only `basic-shirt` / `yonex-hoa-long` (pure white + crimson dragon) preserves the raw Hỏa Long base texture;
  // every other starter/shop/bot shirt cleanly recolors the shirt fabric, trim, and dragon motif to its exact colorway!
  const useDefaultHoaLong = !opts.isUmpire && (
    opts.shirtKit === 'hoa-long' || (opts.shirtIsStarter && (!opts.shirt || opts.shirt.toLowerCase() === '#f8fafc'))
  );

  const shirtHex = opts.isUmpire
    ? (opts.shirt || '#f8fafc')
    : opts.isBot
      ? (opts.shirt || '#14357A')
      : useDefaultHoaLong
        ? null // keep vivid original Hỏa Long white+crimson dragon
        : (sig?.base || opts.shirt || null);

  const shirtAccHex = opts.isUmpire
    ? (opts.shirtAccent || '#1e3a8a')
    : opts.isBot
      ? (opts.shirtAccent || '#38BDF8')
      : useDefaultHoaLong
        ? null
        : (sig?.accent || opts.shirtAccent || '#E11D48');

  const shirtAcc2Hex = opts.isUmpire
    ? (opts.shirtAccent2 || '#dc2626')
    : opts.isBot
      ? (opts.shirtAccent2 || '#FACC15')
      : useDefaultHoaLong
        ? null
        : (sig?.accent2 || opts.shirtAccent2 || shirtAccHex);

  const shortsHex = opts.isUmpire
    ? (opts.shorts || '#1e293b')
    : opts.isBot
      ? (opts.shorts && !opts.shortsIsStarter ? opts.shorts : '#0F2248')
      : opts.shortsIsStarter
        ? (sig?.shorts || (useDefaultHoaLong ? null : '#141B26'))
        : opts.shorts;

  const shortsAccHex = opts.isUmpire
    ? (opts.shortsAccent || '#1e3a8a')
    : opts.isBot
      ? '#38BDF8'
      : (opts.shortsAccent || sig?.shortsAccent || shirtAccHex || '#F59E0B');

  const shoeHex = opts.isUmpire
    ? (opts.shoe || '#f8fafc')
    : opts.isBot
      ? (opts.shoe && !opts.shoesIsStarter ? opts.shoe : '#1D4ED8')
      : opts.shoesIsStarter
        ? (sig?.shoe || null)
        : opts.shoe;

  const shoeAccHex = opts.isBot
    ? '#38BDF8'
    : (opts.shoeAccent || sig?.shoeAccent || shirtAccHex || '#DC2626');

  const key = [
    opts.isUmpire ? 'U' : opts.isBot ? 'B' : 'P',
    shirtHex || '-',
    shirtAccHex || '-',
    shirtAcc2Hex || '-',
    shortsHex || '-',
    shortsAccHex || '-',
    shoeHex || '-',
    shoeAccHex || '-',
  ].join('|');

  if (kitTexCache.has(key)) {
    const existing = kitTexCache.get(key);
    kitTexCache.delete(key);
    kitTexCache.set(key, existing);
    return existing;
  }

  const { w, h, data: src } = tpl.baseImg;
  const mask = tpl.regionMask;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const outImg = g.createImageData(w, h);
  const dst = outImg.data;

  const sCol = shirtHex ? parseHexRGB(shirtHex) : null;
  const sAcc = shirtAccHex ? parseHexRGB(shirtAccHex) : null;
  const sAcc2 = shirtAcc2Hex ? parseHexRGB(shirtAcc2Hex) : null;
  const shCol = shortsHex ? parseHexRGB(shortsHex) : null;
  const shAcc = shortsAccHex ? parseHexRGB(shortsAccHex) : null;
  const fCol = shoeHex ? parseHexRGB(shoeHex) : null;
  const fAcc = shoeAccHex ? parseHexRGB(shoeAccHex) : null;
  const bandCol = sAcc || (sCol && colorLuma(sCol) < 0.7 ? sCol : null);

  // Recolor a cloth pixel cleanly by tinting target RGB with the original fabric's luminance fold shading
  const shadeCloth = (targetRGB, shadeFactor, boostFloor = 0.12) => {
    const f = clamp(shadeFactor, 0.34, 1.2);
    return [
      clamp(Math.round(targetRGB[0] * f + targetRGB[0] * boostFloor), 0, 255),
      clamp(Math.round(targetRGB[1] * f + targetRGB[1] * boostFloor), 0, 255),
      clamp(Math.round(targetRGB[2] * f + targetRGB[2] * boostFloor), 0, 255),
    ];
  };

  for (let y = 0; y < h; y++) {
    const my = Math.min(MASK_SIZE - 1, Math.floor((y * MASK_SIZE) / h)) * MASK_SIZE;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const i = (rowOff + x) * 4;
      const r = src[i];
      const gr = src[i + 1];
      const b = src[i + 2];
      const a = src[i + 3];

      const luma = 0.299 * r + 0.587 * gr + 0.114 * b;
      const zone = mask ? mask[my + Math.min(MASK_SIZE - 1, Math.floor((x * MASK_SIZE) / w))] : 0;
      const maxC = Math.max(r, gr, b);
      const minC = Math.min(r, gr, b);
      const chroma = maxC - minC;

      // Strict skin-tone guard (NEVER matches core torso zone=1 or shorts zone=2!)
      const isSkin =
        zone !== 1 &&
        zone !== 2 &&
        r > 52 && r < 245 &&
        gr > 32 && gr < 205 &&
        b > 22 && b < 170 &&
        r > gr * 1.06 && r < gr * 1.82 &&
        gr > b * 1.14 && gr < b * 1.70 &&
        chroma > 14;
      // On bare legs (zone 5: thighs/knees/calves), lift ALL warm skin, knee creases, and deep
      // under-hem thigh shadows cleanly into smooth natural skin (while leaving white socks untouched).
      const isLegSkin =
        zone === 5 &&
        !(minC > 135 && chroma < 28) &&
        (luma < 105 || (r >= gr && gr >= b));

      const isLegOrangeRed =
        zone === 5 &&
        r > 95 &&
        r > b * 1.95 &&
        chroma > 34 &&
        (r > gr * 1.55 || gr > b * 1.65);

      let nr;
      let ng;
      let nb;
      if (isSkin || isLegSkin || isLegOrangeRed) {
        // Lift shadowed skin smoothly toward natural warm athletic skin (#f1c29b / #e8b48a)
        // Strip 100% of any stray crimson/orange shorts-hem flame streaks bleeding into upper thigh!
        const shade = clamp(Math.pow(Math.max(luma, isLegSkin || isLegOrangeRed ? 102 : luma) / 195, 0.55), 0.74, 1.08);
        const targetR = 241 * shade;
        const targetG = 194 * shade;
        const targetB = 155 * shade;
        const wTarget = isLegOrangeRed
          ? 1.0
          : isLegSkin
            ? clamp(0.68 + ((125 - luma) / 45) * 0.28, 0.68, 0.96)
            : 0.65;
        nr = clamp(r * (1 - wTarget) + targetR * wTarget, 0, 255);
        ng = clamp(gr * (1 - wTarget) + targetG * wTarget, 0, 255);
        nb = clamp(b * (1 - wTarget) + targetB * wTarget, 0, 255);
      } else {
        // Vivid baseline enhancement (+14% contrast, +18% saturation) with gentle shadow lift so jerseys stay bright
        nr = (r - 120) * 1.14 + 132;
        ng = (gr - 120) * 1.14 + 132;
        nb = (b - 120) * 1.14 + 132;
        const nl = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        nr = clamp(nl + (nr - nl) * 1.18, 0, 255);
        ng = clamp(nl + (ng - nl) * 1.18, 0, 255);
        nb = clamp(nl + (nb - nl) * 1.18, 0, 255);
      }
      // Original crimson/maroon fabric on shorts, collar, flanks, headband, wristband (distinctly redder than shadowed skin!)
      const isCrimson =
        !isSkin &&
        r > 42 &&
        r > gr * 1.78 &&
        r > b * 1.82 &&
        gr <= b * 1.22 &&
        chroma > 24;
      // Original fiery orange/yellow/gold dragon & flame motif (broader capture so no stray yellow stays on recolored shirts)
      const isOrangeGold =
        !isSkin &&
        !isCrimson &&
        r > 118 &&
        gr > 52 &&
        b < 118 &&
        r > b * 1.38 &&
        gr > b * 1.12 &&
        chroma > 38;
      const isWhiteFabric = !isSkin && !isCrimson && !isOrangeGold && minC > 98 && chroma < 52;

      if ((zone === 1 || (zone === 6 && !isSkin)) && sCol) {
        // SHIRT REGION: recolor base fabric, crimson trim, and orange/gold motif cleanly with zero stray colors!
        if (isOrangeGold && (sAcc2 || sAcc)) {
          const [rr, rg, rb] = shadeCloth(sAcc2 || sAcc, luma / 155, 0.10);
          nr = rr; ng = rg; nb = rb;
        } else if (isCrimson && sAcc) {
          const [rr, rg, rb] = shadeCloth(sAcc, r / 145, 0.08);
          nr = rr; ng = rg; nb = rb;
        } else if (isWhiteFabric || chroma < 68) {
          const [rr, rg, rb] = shadeCloth(sCol, luma / 225, 0.06);
          nr = rr; ng = rg; nb = rb;
        }
      } else if (zone === 2 && shCol) {
        // SHORTS REGION: recolor all shorts cloth, seams, and hem flame cleanly — zero white speckles!
        if (isOrangeGold && shAcc) {
          const [rr, rg, rb] = shadeCloth(shAcc, luma / 150, 0.10);
          nr = rr; ng = rg; nb = rb;
        } else if (isWhiteFabric && minC > 185 && chroma < 22) {
          // Small white logo patch on shorts hem
          const [rr, rg, rb] = shadeCloth(shAcc || shCol, luma / 220, 0.08);
          nr = rr; ng = rg; nb = rb;
        } else {
          const [rr, rg, rb] = shadeCloth(shCol, Math.max(r, luma) / 132, 0.06);
          nr = rr; ng = rg; nb = rb;
        }
      } else if (zone === 3 && fCol) {
        // SHOES REGION: recolor upper & stripes, preserve honey-gum brown sole!
        const isGumSole = r > 90 && r < 185 && gr > 60 && gr < 140 && b < 85 && r > b * 1.45 && !isCrimson;
        if (!isGumSole) {
          if (isCrimson && fAcc) {
            const [rr, rg, rb] = shadeCloth(fAcc, r / 140, 0.1);
            nr = rr; ng = rg; nb = rb;
          } else if (isWhiteFabric) {
            const [rr, rg, rb] = shadeCloth(fCol, luma / 220, 0.06);
            nr = rr; ng = rg; nb = rb;
          }
        }
      } else if (zone === 4 && bandCol && isCrimson) {
        // HEADBAND & WRISTBAND: coordinate with jersey accent!
        const [rr, rg, rb] = shadeCloth(bandCol, r / 145, 0.1);
        nr = rr; ng = rg; nb = rb;
      }

      dst[i] = Math.round(nr);
      dst[i + 1] = Math.round(ng);
      dst[i + 2] = Math.round(nb);
      dst[i + 3] = a;
    }
  }

  g.putImageData(outImg, 0, 0);
  const tex = new CanvasTexture(c);
  tex.flipY = false;
  registerTexture(tex);

  kitTexCache.set(key, tex);
  if (kitTexCache.size > MAX_KIT_CACHE) {
    const oldestKey = kitTexCache.keys().next().value;
    const oldestTex = kitTexCache.get(oldestKey);
    kitTexCache.delete(oldestKey);
    trackedTextures.delete(oldestTex);
    oldestTex?.dispose();
  }
  return tex;
}

// ------------------------------------------------------------------ Sublimated Back Jersey Name & Number Texture (Printed Flush Into Fabric)

const backNameTexCache = new Map();
const MAX_BACKNAME_CACHE = 48;

function getBackNamePrintTexture({ name = '', shirtColor = '#F8FAFC', accentColor = '#C8102E', brand = 'basic', isBot = false }) {
  const bare = String(name || '').replace(/\s+bot$/i, '').trim();
  const label = (bare.length > 14 ? bare.split(/\s+/).pop() : bare).toUpperCase().slice(0, 14);
  if (!label || typeof document === 'undefined') return null;

  const num = numberFor(name);
  const key = `${label}|${num}|${shirtColor}|${accentColor}|${brand}|${isBot ? 1 : 0}`;
  if (backNameTexCache.has(key)) return backNameTexCache.get(key);

  const bgRgb = parseHexRGB(isBot ? (shirtColor || '#14357A') : (shirtColor || '#F8FAFC'));
  const isLightJersey = colorLuma(bgRgb) > 0.56;
  const ink = isLightJersey ? '#111827' : '#FFFFFF';
  const outline = isLightJersey ? 'rgba(255,255,255,0.92)' : 'rgba(9,13,22,0.88)';
  const numFill = isLightJersey ? (accentColor && colorLuma(parseHexRGB(accentColor)) < 0.55 ? accentColor : '#B91C1C') : '#FACC15';

  const W = 512;
  const H = 384;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  // 100% transparent background — prints lettering directly into the jersey fabric with ZERO floating box!
  g.clearRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // Small subtle brand/club mark at upper nape
  const brandLabel = brand === 'yonex' ? 'YONEX' : brand === 'lining' ? 'LI-NING' : brand === 'victor' ? 'VICTOR' : 'SDC';
  g.font = `italic 900 22px ${FONT}`;
  g.lineJoin = 'round';
  g.lineWidth = 4;
  g.strokeStyle = outline;
  g.strokeText(brandLabel, W / 2, 40);
  g.fillStyle = numFill;
  g.fillText(brandLabel, W / 2, 40);

  // Bold Player Name across upper shoulder blades
  let size = 70;
  g.font = `900 ${size}px ${FONT}`;
  while (g.measureText(label).width > W - 40 && size > 28) {
    size -= 2;
    g.font = `900 ${size}px ${FONT}`;
  }
  g.lineWidth = 10;
  g.strokeStyle = outline;
  g.strokeText(label, W / 2, 118);
  g.fillStyle = ink;
  g.fillText(label, W / 2, 118);

  // Bold Athletic Jersey Number below name
  g.font = `900 176px ${FONT}`;
  g.lineWidth = 14;
  g.strokeStyle = outline;
  g.strokeText(String(num), W / 2, 260);
  g.fillStyle = numFill;
  g.fillText(String(num), W / 2, 260);

  // Subtle knit weave modulation inside printed ink only so it blends flush into polyester jersey
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(0, 0, 0, 0.11)';
  for (let y = 0; y < H; y += 4) {
    g.fillRect(0, y, W, 1);
  }
  g.globalCompositeOperation = 'source-over';

  const tex = new CanvasTexture(c);
  registerTexture(tex);
  backNameTexCache.set(key, tex);
  if (backNameTexCache.size > MAX_BACKNAME_CACHE) {
    const oldestKey = backNameTexCache.keys().next().value;
    const oldestTex = backNameTexCache.get(oldestKey);
    backNameTexCache.delete(oldestKey);
    trackedTextures.delete(oldestTex);
    oldestTex?.dispose();
  }
  return tex;
}

// ------------------------------------------------------------------ VIP Real-PNG Jersey Assets & Planar Projection Shader
// Uses the 4 authentic 2048x2048 jersey artwork PNGs directly from /public via Planar Projection on
// MeshStandardMaterial (onBeforeCompile) so torso artwork is ultra-crisp with zero old-dragon ghosting.

const VIP_JERSEY_SPECS = {
  // Club Starter Collection (6/6 — basic-shirt uses hoa-long)
  'starter-shirt-navy': {
    url: '/gear/club/player_starter-navy_club.png',
    rightSleeve: '#183C84',
    leftSleeve: '#183C84',
    cuff: '#38BDF8',
  },
  'starter-shirt-crimson': {
    url: '/gear/club/player_starter-crimson_club.png',
    rightSleeve: '#C91D2C',
    leftSleeve: '#C91D2C',
    cuff: '#9A121E',
  },
  'starter-shirt-emerald': {
    url: '/gear/club/player_starter-emerald_club.png',
    rightSleeve: '#117469',
    leftSleeve: '#117469',
    cuff: '#2DD4BF',
  },
  'starter-shirt-obsidian': {
    url: '/gear/club/player_starter-obsidian_club.png',
    rightSleeve: '#141822',
    leftSleeve: '#141822',
    cuff: '#F59E0B',
  },
  'starter-shirt-sky': {
    url: '/gear/club/player_starter-sky_club.png',
    rightSleeve: '#1B7EC4',
    leftSleeve: '#1B7EC4',
    cuff: '#154E8C',
  },
  // Yonex Collection (9/9)
  'hoa-long': {
    url: '/gear/yonex/player_hoa-long.png',
    rightSleeve: '#F5F6F9',
    leftSleeve: '#F5F6F9',
    cuff: '#8E131B',
  },
  'kim-phuong': {
    url: '/gear/yonex/player_kim-phuong.png',
    rightSleeve: '#F4F6FA', // iconic white right sleeve
    leftSleeve: '#142758',  // iconic navy left sleeve
    cuff: '#D4AF37',
  },
  'thanh-long': {
    url: '/gear/yonex/player_thanh-long.png',
    rightSleeve: '#75C6E8',
    leftSleeve: '#75C6E8',
    cuff: '#1A3A63',
  },
  'long-phuong': {
    url: '/gear/yonex/player_long-phuong.png',
    rightSleeve: '#132622',
    leftSleeve: '#132622',
    cuff: '#D4AF37',
  },
  'yonex-all-england': {
    url: '/gear/yonex/player_yonex-all-england_yonex.png',
    rightSleeve: '#F5F7FA',
    leftSleeve: '#F5F7FA',
    cuff: '#0B4696',
  },
  'yonex-japan-red': {
    url: '/gear/yonex/player_yonex-japan-red.png',
    rightSleeve: '#B81C22',
    leftSleeve: '#B81C22',
    cuff: '#F2C94C',
  },
  'yonex-obsidian-gold': {
    url: '/gear/yonex/player_yonex-obsidian-gold.png',
    rightSleeve: '#141B29',
    leftSleeve: '#141B29',
    cuff: '#F59E0B',
  },
  'yonex-tour-shirt': {
    url: '/gear/yonex/player_yonex-tour-shirt.png',
    rightSleeve: '#123E82',
    leftSleeve: '#123E82',
    cuff: '#38BDF8',
  },
  'yonex-lime-shirt': {
    url: '/gear/yonex/player_yonex-lime-shirt.png',
    rightSleeve: '#84CC16',
    leftSleeve: '#84CC16',
    cuff: '#131D2D',
  },
  // Li-Ning Collection (13/13)
  'xich-long': {
    url: '/gear/lining/player_xich-long_li_ning.png',
    rightSleeve: '#C4202F',
    leftSleeve: '#C4202F',
    cuff: '#8A111D',
  },
  'bach-ho': {
    url: '/gear/lining/player_bach-ho_li_ning.png',
    rightSleeve: '#F6F8FC',
    leftSleeve: '#F6F8FC',
    cuff: '#1D4ED8',
  },
  'hoa-phuong': {
    url: '/gear/lining/player_hoa-phuong_li_ning.png',
    rightSleeve: '#1D1E22',
    leftSleeve: '#1D1E22',
    cuff: '#B91C1C',
  },
  'hac-long': {
    url: '/gear/lining/player_hac-long_li_ning.png',
    rightSleeve: '#122219',
    leftSleeve: '#122219',
    cuff: '#84CC16',
  },
  'ink-wash': {
    url: '/gear/lining/player_thuy-mac_li-ning.png',
    rightSleeve: '#F5F6F8',
    leftSleeve: '#F5F6F8',
    cuff: '#C81E25',
  },
  'cyber-pulse': {
    url: '/gear/lining/player_cyber-pulse_li_ning.png',
    rightSleeve: '#141824',
    leftSleeve: '#141824',
    cuff: '#22D3EE',
  },
  'jade-horizon': {
    url: '/gear/lining/player_jade-horizon_li_ning.png',
    rightSleeve: '#145C36',
    leftSleeve: '#145C36',
    cuff: '#D4B254',
  },
  'aero-frost': {
    url: '/gear/lining/player_aero-frost_li-ning.png',
    rightSleeve: '#EFF5FC',
    leftSleeve: '#EFF5FC',
    cuff: '#1D4ED8',
  },
  'lining-dragon-black': {
    url: '/gear/lining/player_lining-dragon-black.png',
    rightSleeve: '#14161D',
    leftSleeve: '#14161D',
    cuff: '#DC2626',
  },
  'lining-royal-gold': {
    url: '/gear/lining/player_lining-royal-gold.png',
    rightSleeve: '#14171F',
    leftSleeve: '#14171F',
    cuff: '#EAB308',
  },
  'lining-white-crimson': {
    url: '/gear/lining/player_lining-white-crimson.png',
    rightSleeve: '#F8FAFC',
    leftSleeve: '#F8FAFC',
    cuff: '#DC2626',
  },
  'lining-jade-pro': {
    url: '/gear/lining/player_lining-jade-pro.png',
    rightSleeve: '#115E49',
    leftSleeve: '#115E49',
    cuff: '#2DD4BF',
  },
  'lining-team-shirt': {
    url: '/gear/lining/player_lining-team-shirt.png',
    rightSleeve: '#1D4ED8',
    leftSleeve: '#1D4ED8',
    cuff: '#DC2626',
  },
  // Victor Collection (9/9)
  'thunderbolt': {
    url: '/gear/victor/player_thunderbolt_victor.png',
    rightSleeve: '#141524',
    leftSleeve: '#141524',
    cuff: '#38BDF8',
  },
  'prism': {
    url: '/gear/victor/player_aura-prism_victor.png',
    rightSleeve: '#F7F9FB',
    leftSleeve: '#F7F9FB',
    cuff: '#2DD4BF',
  },
  'kinetic': {
    url: '/gear/victor/player_carbon-kinetic_victor.png',
    rightSleeve: '#283037',
    leftSleeve: '#283037',
    cuff: '#84CC16',
  },
  'solar-wave': {
    url: '/gear/victor/player_solar-wave_victor.png',
    rightSleeve: '#F36E16',
    leftSleeve: '#F36E16',
    cuff: '#1E3A8A',
  },
  'victor-tty-white': {
    url: '/gear/victor/player_victor-tty-white.png',
    rightSleeve: '#F8FAFC',
    leftSleeve: '#F8FAFC',
    cuff: '#4F46E5',
  },
  'victor-stealth-purple': {
    url: '/gear/victor/player_victor-stealth-purple.png',
    rightSleeve: '#201040',
    leftSleeve: '#201040',
    cuff: '#C084FC',
  },
  'victor-denmark-red': {
    url: '/gear/victor/player_victor-denmark-red.png',
    rightSleeve: '#C8192A',
    leftSleeve: '#C8192A',
    cuff: '#F8FAFC',
  },
  'victor-aurora-teal': {
    url: '/gear/victor/player_victor-aurora-teal.png',
    rightSleeve: '#0E5B58',
    leftSleeve: '#0E5B58',
    cuff: '#2DD4BF',
  },
  'victor-pro-shirt': {
    url: '/gear/victor/player_victor-pro-shirt.png',
    rightSleeve: '#172C53',
    leftSleeve: '#172C53',
    cuff: '#84CC16',
  },
};

// Real 2048x2048 shorts artwork PNGs organized by brand in /public/gear/ — 12/12 complete!
const VIP_SHORTS_SPECS = {
  'basic-shorts': '/gear/club/shorts_basic_club.png',
  'yonex-shorts-hoa-long': '/gear/yonex/shorts_yonex-hoa-long.png',
  'yonex-shorts-long-phuong': '/gear/yonex/shorts_yonex-long-phuong.png',
  'yonex-shorts': '/gear/yonex/shorts_yonex-tour-black.png',
  'yonex-shorts-white': '/gear/yonex/shorts_yonex-tour-white.png',
  'yonex-shorts-navy': '/gear/yonex/shorts_yonex-pro-navy.png',
  'lining-shorts-xich-long': '/gear/lining/shorts_lining-xich-long.png',
  'lining-shorts-hac-long': '/gear/lining/shorts_lining-hac-long.png',
  'lining-shorts': '/gear/lining/shorts_lining-white.png',
  'lining-shorts-black': '/gear/lining/shorts_lining-pro-black.png',
  'victor-shorts': '/gear/victor/shorts_victor-navy.png',
  'victor-shorts-white': '/gear/victor/shorts_victor-crown-white.png',
};

const vipTextureLoader = new TextureLoader();
const vipAssetCache = new Map();
const vipShortsCache = new Map();
let dummyWhiteTex = null;

function getDummyWhiteTexture() {
  if (!dummyWhiteTex) {
    const px = new Uint8Array([255, 255, 255, 255]);
    dummyWhiteTex = new DataTexture(px, 1, 1, RGBAFormat);
    dummyWhiteTex.colorSpace = SRGBColorSpace;
    dummyWhiteTex.minFilter = LinearFilter;
    dummyWhiteTex.magFilter = LinearFilter;
    dummyWhiteTex.generateMipmaps = false;
    dummyWhiteTex.needsUpdate = true;
  }
  return dummyWhiteTex;
}

const DEFAULT_JERSEY_CROP = new Vector4(0.225, 0.775, 0.055, 0.825);
const DEFAULT_SHORTS_CROP = new Vector4(0.115, 0.885, 0.185, 0.820);

// Auto-detect exact fabric bounds inside a 2048x2048 flat-lay shorts PNG so every brand's shorts
// (whether wide-margin or tight-margin, dark or white with dark contour) map edge-to-edge with
// their lower-left thigh brand logo centered cleanly on the front left thigh!
function detectShortsCrop(img) {
  if (typeof document === 'undefined' || !img) return DEFAULT_SHORTS_CROP.clone();
  try {
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h).data;

    const isBg = (x, y) => {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 32) return true;
      const r = data[i];
      const gr = data[i + 1];
      const b = data[i + 2];
      const minC = Math.min(r, gr, b);
      const maxC = Math.max(r, gr, b);
      return minC > 224 && maxC - minC < 24;
    };

    // 1) Top waistband edge (scan downward across central waistband strip)
    let topY = 0;
    for (let y = 0; y < h; y++) {
      let nonBg = 0;
      for (let x = Math.floor(w * 0.30); x <= Math.floor(w * 0.70); x++) if (!isBg(x, y)) nonBg++;
      if (nonBg >= w * 0.12) {
        topY = y;
        break;
      }
    }

    // 2) Bottom pant-leg hem edge (scan upward across left & right leg centers, avoiding crotch V-gap)
    let bottomY = h - 1;
    const legBands = [
      [Math.floor(w * 0.24), Math.floor(w * 0.38)],
      [Math.floor(w * 0.62), Math.floor(w * 0.76)],
    ];
    for (let y = h - 1; y >= 0; y--) {
      let hits = 0;
      for (const [x0, x1] of legBands) {
        for (let x = x0; x <= x1; x++) if (!isBg(x, y)) hits++;
      }
      if (hits >= 10) {
        bottomY = y;
        break;
      }
    }

    // 3) Widest outer left/right edges across the lower leg flare (80%..95% down from waist)
    let leftX = w - 1;
    let rightX = 0;
    const yScan0 = Math.max(topY + 4, Math.round(topY + (bottomY - topY) * 0.72));
    const yScan1 = Math.max(yScan0, bottomY - 3);
    for (let y = yScan0; y <= yScan1; y++) {
      for (let x = 0; x < w >> 1; x++) {
        if (!isBg(x, y)) {
          if (x < leftX) leftX = x;
          break;
        }
      }
      for (let x = w - 1; x >= w >> 1; x--) {
        if (!isBg(x, y)) {
          if (x > rightX) rightX = x;
          break;
        }
      }
    }

    const rawVBot = (h - 1 - bottomY) / h;
    const rawVTop = (h - 1 - topY) / h;
    const rawUMin = leftX / w;
    const rawUMax = rightX / w;
    const spanV = rawVTop - rawVBot;
    const spanU = rawUMax - rawUMin;
    if (spanV < 0.38 || spanU < 0.45) return DEFAULT_SHORTS_CROP.clone();

    // Inset strictly past the thin outer contour stroke so zero black outline leaks while keeping
    // the full hem stitch, hem trim, side pattern, and 100% of the lower-left brand logo!
    const cropVBot = rawVBot + spanV * 0.032;
    const cropVTop = rawVTop - spanV * 0.045;
    const cropUMin = rawUMin + spanU * 0.016;
    const cropUMax = rawUMax - spanU * 0.016;
    return new Vector4(cropUMin, cropUMax, cropVBot, cropVTop);
  } catch {
    return DEFAULT_SHORTS_CROP.clone();
  }
}

// Auto-detect exact fabric torso bounds inside a 2048x2048 flat-lay PNG so white/transparent outer
// margins (like Victor Solar Wave / Thunderbolt / Yonex Tour) never bleed as a white band at the hem.
function detectJerseyCrop(img) {
  if (typeof document === 'undefined' || !img) return DEFAULT_JERSEY_CROP.clone();
  try {
    const w = 256;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h).data;

    const cIdx = (2 * w + 2) * 4;
    const bgR = data[cIdx];
    const bgG = data[cIdx + 1];
    const bgB = data[cIdx + 2];
    const bgTransparent = data[cIdx + 3] < 30;
    const isBg = (x, y) => {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 30) return true;
      if (bgTransparent) return false;
      return Math.abs(data[i] - bgR) < 16 && Math.abs(data[i + 1] - bgG) < 16 && Math.abs(data[i + 2] - bgB) < 16;
    };

    const xLo = Math.floor(w * 0.38);
    const xHi = Math.floor(w * 0.62);
    const stripLen = xHi - xLo + 1;

    let bottomY = h - 1;
    for (let y = h - 1; y >= 0; y--) {
      let nonBg = 0;
      for (let x = xLo; x <= xHi; x++) if (!isBg(x, y)) nonBg++;
      if (nonBg * 100 >= stripLen * 85) {
        bottomY = y;
        break;
      }
    }

    let topY = 0;
    for (let y = 0; y < h; y++) {
      let nonBg = 0;
      for (let x = Math.floor(w * 0.35); x <= Math.floor(w * 0.65); x++) if (!isBg(x, y)) nonBg++;
      if (nonBg > w * 0.05) {
        topY = y;
        break;
      }
    }

    let leftX = 0;
    let rightX = w - 1;
    const halfW = w >> 1;
    for (const frac of [0.58, 0.72, 0.86, 0.94]) {
      const yy = Math.min(bottomY - 2, Math.max(topY + 1, Math.round(topY + (bottomY - topY) * frac)));
      let lx = 0;
      let rx = w - 1;
      for (let x = 0; x < halfW; x++) {
        if (!isBg(x, yy)) {
          lx = x;
          break;
        }
      }
      for (let x = w - 1; x >= halfW; x--) {
        if (!isBg(x, yy)) {
          rx = x;
          break;
        }
      }
      if (lx > leftX) leftX = lx;
      if (rx < rightX) rightX = rx;
    }

    const rawVMin = (h - 1 - bottomY) / h;
    const rawVMax = (h - 1 - topY) / h;
    const rawUMin = leftX / w;
    const rawUMax = rightX / w;
    const spanV = rawVMax - rawVMin;
    const spanU = rawUMax - rawUMin;
    if (spanV < 0.45 || spanU < 0.25) return DEFAULT_JERSEY_CROP.clone();

    const cropVMin = rawVMin + Math.max(0.015, spanV * 0.022);
    const cropVMax = rawVMin + spanV * 0.925;
    const cropUMin = rawUMin + Math.max(0.01, spanU * 0.022);
    const cropUMax = rawUMax - Math.max(0.01, spanU * 0.022);
    return new Vector4(cropUMin, cropUMax, cropVMin, cropVMax);
  } catch {
    return DEFAULT_JERSEY_CROP.clone();
  }
}

// Process a 2048x2048 flat-lay garment PNG at high resolution (1024x1024) using BFS flood-fill
// strictly from the 4 outer borders so internal white stitching/logos on black shorts & jerseys
// are NEVER touched, then erode/defringe 1px along the exterior outline and bleed fabric color
// outward into the exterior background so WebGL mipmaps never produce white speckles or fringes!
function buildDefringedFlatLayTexture(img) {
  if (typeof document === 'undefined' || !img) return null;
  try {
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S);
    const im = g.getImageData(0, 0, S, S);
    const d = im.data;
    const total = S * S;
    const bg = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const isOuterBg = (idx) => {
      const o = idx * 4;
      if (d[o + 3] < 32) return true;
      const r = d[o];
      const gr = d[o + 1];
      const b = d[o + 2];
      const minC = Math.min(r, gr, b);
      const maxC = Math.max(r, gr, b);
      return minC > 224 && maxC - minC < 24;
    };

    const pushBg = (x, y) => {
      const idx = y * S + x;
      if (bg[idx] || !isOuterBg(idx)) return;
      bg[idx] = 1;
      queue[tail++] = idx;
    };

    for (let x = 0; x < S; x++) {
      pushBg(x, 0);
      pushBg(x, S - 1);
    }
    for (let y = 0; y < S; y++) {
      pushBg(0, y);
      pushBg(S - 1, y);
    }

    // 1) BFS flood-fill exterior white background only (stops cleanly at the garment outline)
    while (head < tail) {
      const idx = queue[head++];
      const x = idx % S;
      const y = (idx - x) / S;
      if (x > 0) pushBg(x - 1, y);
      if (x < S - 1) pushBg(x + 1, y);
      if (y > 0) pushBg(x, y - 1);
      if (y < S - 1) pushBg(x, y + 1);
    }

    // 2) Erode / defringe 1px inward along the exterior boundary to strip white anti-aliasing halos
    const erodeList = [];
    for (let y = 1; y < S - 1; y++) {
      for (let x = 1; x < S - 1; x++) {
        const idx = y * S + x;
        if (bg[idx]) continue;
        if (bg[idx - 1] || bg[idx + 1] || bg[idx - S] || bg[idx + S]) {
          erodeList.push(idx);
        }
      }
    }
    for (let i = 0; i < erodeList.length; i++) bg[erodeList[i]] = 1;

    // 3) Outward BFS color bleed: fill exterior bg pixels with nearest clean interior fabric color
    //    so bilinear/trilinear mipmap taps near hems or between shorts legs never mix with white!
    head = 0;
    tail = 0;
    const filled = new Uint8Array(total);
    for (let y = 1; y < S - 1; y++) {
      for (let x = 1; x < S - 1; x++) {
        const idx = y * S + x;
        if (bg[idx]) continue;
        filled[idx] = 1;
        if (bg[idx - 1] || bg[idx + 1] || bg[idx - S] || bg[idx + S]) {
          queue[tail++] = idx;
        }
      }
    }
    while (head < tail) {
      const srcIdx = queue[head++];
      const so = srcIdx * 4;
      const sr = d[so];
      const sg = d[so + 1];
      const sb = d[so + 2];
      const x = srcIdx % S;
      const y = (srcIdx - x) / S;
      const spread = (nx, ny) => {
        const ni = ny * S + nx;
        if (filled[ni]) return;
        filled[ni] = 1;
        const no = ni * 4;
        d[no] = sr;
        d[no + 1] = sg;
        d[no + 2] = sb;
        d[no + 3] = 255;
        queue[tail++] = ni;
      };
      if (x > 0) spread(x - 1, y);
      if (x < S - 1) spread(x + 1, y);
      if (y > 0) spread(x, y - 1);
      if (y < S - 1) spread(x, y + 1);
    }

    g.putImageData(im, 0, 0);
    const tex = new CanvasTexture(c);
    tex.flipY = true;
    return registerTexture(tex);
  } catch {
    return null;
  }
}

function getVipJerseyAsset(vipKey) {
  const spec = VIP_JERSEY_SPECS[vipKey];
  if (!spec) return null;
  let entry = vipAssetCache.get(vipKey);
  if (entry) return entry;

  entry = {
    spec,
    texture: null,
    crop: DEFAULT_JERSEY_CROP.clone(),
    ready: false,
    listeners: new Set(),
  };

  if (typeof window !== 'undefined') {
    const tex = vipTextureLoader.load(
      spec.url,
      (loaded) => {
        entry.crop = detectJerseyCrop(loaded.image);
        const cleanTex = buildDefringedFlatLayTexture(loaded.image);
        if (cleanTex) {
          trackedTextures.delete(loaded);
          loaded.dispose();
          entry.texture = cleanTex;
        } else {
          registerTexture(loaded);
          entry.texture = loaded;
        }
        entry.ready = true;
        for (const fn of entry.listeners) fn(entry.texture, entry.crop);
        entry.listeners.clear();
      },
      undefined,
      (err) => {
        console.warn(`Failed to load VIP jersey texture ${spec.url}:`, err);
      },
    );
    registerTexture(tex);
    entry.texture = tex;
  }

  vipAssetCache.set(vipKey, entry);
  return entry;
}

function getVipShortsAsset(shortsKey) {
  const url = VIP_SHORTS_SPECS[shortsKey];
  if (!url) return null;
  let entry = vipShortsCache.get(shortsKey);
  if (entry) return entry;

  entry = {
    url,
    texture: null,
    crop: DEFAULT_SHORTS_CROP.clone(),
    ready: false,
    listeners: new Set(),
  };

  if (typeof window !== 'undefined') {
    const tex = vipTextureLoader.load(
      url,
      (loaded) => {
        entry.crop = detectShortsCrop(loaded.image);
        const cleanTex = buildDefringedFlatLayTexture(loaded.image);
        if (cleanTex) {
          trackedTextures.delete(loaded);
          loaded.dispose();
          entry.texture = cleanTex;
        } else {
          registerTexture(loaded);
          entry.texture = loaded;
        }
        entry.ready = true;
        for (const fn of entry.listeners) fn(entry.texture, entry.crop);
        entry.listeners.clear();
      },
      undefined,
      (err) => {
        console.warn(`Failed to load VIP shorts texture ${url}:`, err);
      },
    );
    registerTexture(tex);
    entry.texture = tex;
  }

  vipShortsCache.set(shortsKey, entry);
  return entry;
}

// Build a crisp 512x512 UV cloth mask once on load:
//   R = Torso cloth (strictly excluding neck skin, arms, shorts, shoes)
//   G = Short-sleeve cloth (strictly excluding bare forearms/skin)
//   B = Shorts cloth (strictly stopping at shorts hem, excluding thigh skin!)
function buildShirtMaskTexture(fbx, baseImg) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = MASK_SIZE;
  c.height = MASK_SIZE;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000000';
  g.fillRect(0, 0, MASK_SIZE, MASK_SIZE);

  const drawTri = (pos, uv, idx, i0, i1, i2) => {
    const a = idx ? idx.getX(i0) : i0;
    const b = idx ? idx.getX(i1) : i1;
    const d = idx ? idx.getX(i2) : i2;
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(d)) / 3;
    const cy = (pos.getY(a) + pos.getY(b) + pos.getY(d)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3;
    const ax = Math.abs(cx);

    // Strictly exclude neck cylinder & front throat V-opening so jersey never bleeds onto neck skin
    if (ax < 0.048 && cy > 0.312) return;
    if (ax < 0.046 && cz > 0.0 && cy > 0.292 + ax * 0.45) return;

    let fill = null;
    const sleeveBottomY = 0.188 + Math.max(0, ax - 0.108) * 0.38;
    if (cy >= 0.015 && cy <= 0.285 && ax <= 0.108) {
      fill = 'rgb(255,0,0)'; // R=255: core torso cloth (100% cloth, NEVER skin-stripped!)
    } else if (cy > 0.285 && cy <= 0.336 && ax <= 0.108) {
      fill = 'rgb(200,0,0)'; // R=200: upper collar border (skin-guarded against neck bleed)
    } else if (cy >= sleeveBottomY && cy <= 0.336 && ax > 0.108 && ax < 0.162) {
      fill = 'rgb(0,255,0)'; // G=255: short sleeve cloth (angled cleanly along cuff, skin-guarded)
    } else if (cy >= shortsHemY(cx, cz) && cy < 0.015 && ax < 0.145) {
      fill = 'rgb(0,0,255)'; // B=255: shorts cloth above exact 3D sculpted cuff hem
    }
    if (!fill) return;

    const u0 = uv.getX(a) * MASK_SIZE;
    const v0 = uv.getY(a) * MASK_SIZE;
    const u1 = uv.getX(b) * MASK_SIZE;
    const v1 = uv.getY(b) * MASK_SIZE;
    const u2 = uv.getX(d) * MASK_SIZE;
    const v2 = uv.getY(d) * MASK_SIZE;

    // Hard-edge fill with NO stroke dilation so mask never bleeds across UV seams onto skin
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(u0, v0);
    g.lineTo(u1, v1);
    g.lineTo(u2, v2);
    g.closePath();
    g.fill();
  };

  fbx.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const pos = o.geometry.attributes?.position;
    const uv = o.geometry.attributes?.uv;
    if (!pos || !uv) return;
    const idx = o.geometry.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let t = 0; t < triCount; t++) {
      drawTri(pos, uv, idx, t * 3, t * 3 + 1, t * 3 + 2);
    }
  });

  // Clean per-pixel refinement using base texture:
  //   - Core torso (R=255): 100% solid cloth (zero tan patches on golden dragon flames!)
  //   - Collar border (R=200) & Sleeves (G>0): strip skin pixels so neck & bare biceps stay crisp
  //   - Shorts (B=255): 100% solid cloth (exact smooth 3D hem plane is applied per-fragment in shader)
  if (baseImg) {
    const im = g.getImageData(0, 0, MASK_SIZE, MASK_SIZE);
    const dst = im.data;
    const src = baseImg.data;
    const sw = baseImg.w;
    const sh = baseImg.h;
    for (let y = 0; y < MASK_SIZE; y++) {
      const sy = Math.min(sh - 1, Math.floor((y / MASK_SIZE) * sh));
      for (let x = 0; x < MASK_SIZE; x++) {
        const mi = (y * MASK_SIZE + x) * 4;
        const rVal = dst[mi];
        const gVal = dst[mi + 1];
        if (!rVal && !gVal) continue;

        const sx = Math.min(sw - 1, Math.floor((x / MASK_SIZE) * sw));
        const si = (sy * sw + sx) * 4;
        const r = src[si];
        const gr = src[si + 1];
        const b = src[si + 2];
        const maxC = Math.max(r, gr, b);
        const minC = Math.min(r, gr, b);
        const chroma = maxC - minC;

        const isSkinPixel =
          r > 52 && r < 245 &&
          gr > 32 && gr < 205 &&
          b > 22 && b < 170 &&
          r > gr * 1.06 && r < gr * 1.82 &&
          gr > b * 1.14 && gr < b * 1.70 &&
          chroma > 14;

        // Collar border (R=200) & sleeves (G>0) reject skin; core torso (R=255) stays 100% solid!
        if (rVal > 0 && rVal < 230 && isSkinPixel) {
          dst[mi] = 0;
        } else if (rVal > 0) {
          dst[mi] = 255;
        }
        if (gVal > 0 && isSkinPixel) {
          dst[mi + 1] = 0;
        } else if (gVal > 0) {
          dst[mi + 1] = 255;
        }
      }
    }
    g.putImageData(im, 0, 0);
  }

  const tex = new CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = NoColorSpace;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function applyVipPlanarShader(material, tpl, vipKey, vipShortsKey, country = null, backNameTex = null, fallbackShortsColor = null) {
  const shirtAsset = vipKey ? getVipJerseyAsset(vipKey) : null;
  const shortsAsset = vipShortsKey ? getVipShortsAsset(vipShortsKey) : null;
  const flagTex = country ? getFlagPatchTexture(country) : null;
  const hasShortsHem = Boolean(shortsAsset || fallbackShortsColor);
  if ((!shirtAsset && !hasShortsHem && !flagTex && !backNameTex) || !tpl.shirtMaskTex) return null;
  const spec = shirtAsset?.spec || { rightSleeve: '#FFFFFF', leftSleeve: '#FFFFFF', cuff: '#111827' };

  const uniforms = {
    uHasVipJersey: { value: shirtAsset?.ready ? 1.0 : 0.0 },
    uJerseyMap: { value: shirtAsset?.ready && shirtAsset.texture ? shirtAsset.texture : getDummyWhiteTexture() },
    uJerseyCrop: { value: (shirtAsset?.crop || DEFAULT_JERSEY_CROP).clone() },
    uHasVipShorts: { value: shortsAsset?.ready ? 1.0 : 0.0 },
    uHasShortsHem: { value: hasShortsHem ? 1.0 : 0.0 },
    uShortsFallbackColor: { value: new Color(fallbackShortsColor || '#111827') },
    uShortsMap: { value: shortsAsset?.ready && shortsAsset.texture ? shortsAsset.texture : getDummyWhiteTexture() },
    uShortsCrop: { value: (shortsAsset?.crop || DEFAULT_SHORTS_CROP).clone() },
    uHasFlag: { value: flagTex ? 1.0 : 0.0 },
    uFlagMap: { value: flagTex || getDummyWhiteTexture() },
    uHasBackName: { value: backNameTex ? 1.0 : 0.0 },
    uBackNameMap: { value: backNameTex || getDummyWhiteTexture() },
    uShirtMask: { value: tpl.shirtMaskTex },
    uRightSleeveColor: { value: new Color(spec.rightSleeve) },
    uLeftSleeveColor: { value: new Color(spec.leftSleeve) },
    uSleeveCuffColor: { value: new Color(spec.cuff) },
  };

  let onShirtReady = null;
  if (shirtAsset && !shirtAsset.ready) {
    onShirtReady = (loadedTex, crop) => {
      uniforms.uJerseyMap.value = loadedTex;
      if (crop) uniforms.uJerseyCrop.value.copy(crop);
      uniforms.uHasVipJersey.value = 1.0;
    };
    shirtAsset.listeners.add(onShirtReady);
  }

  let onShortsReady = null;
  if (shortsAsset && !shortsAsset.ready) {
    onShortsReady = (loadedTex, crop) => {
      uniforms.uShortsMap.value = loadedTex;
      if (crop) uniforms.uShortsCrop.value.copy(crop);
      uniforms.uHasVipShorts.value = 1.0;
    };
    shortsAsset.listeners.add(onShortsReady);
  }

  material.customProgramCacheKey = () => 'athlete-vip-planar-v16';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vBindPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vBindPos = position;
#include <begin_vertex>`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vBindPos;
uniform float uHasVipJersey;
uniform sampler2D uJerseyMap;
uniform vec4 uJerseyCrop;
uniform float uHasVipShorts;
uniform float uHasShortsHem;
uniform vec3 uShortsFallbackColor;
uniform sampler2D uShortsMap;
uniform vec4 uShortsCrop;
uniform float uHasFlag;
uniform sampler2D uFlagMap;
uniform float uHasBackName;
uniform sampler2D uBackNameMap;
uniform sampler2D uShirtMask;
uniform vec3 uRightSleeveColor;
uniform vec3 uLeftSleeveColor;
uniform vec3 uSleeveCuffColor;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
if (uHasVipJersey > 0.5 || uHasShortsHem > 0.5 || uHasFlag > 0.5 || uHasBackName > 0.5) {
  vec3 origClothRgb = diffuseColor.rgb;
  vec4 vipMask = texture2D(uShirtMask, vMapUv);
  float ax = abs(vBindPos.x);

  if (uHasVipJersey > 0.5) {
    float torsoW = step(0.5, vipMask.r);
    float sleeveW = step(0.5, vipMask.g);
    // Hard neck/throat & lower-arm spatial guards so skin is 100% crisp with zero bleed
    float sleeveCutoffY = 0.188 + max(0.0, ax - 0.108) * 0.38;
    if (
      (ax < 0.048 && vBindPos.y > 0.312) ||
      (ax < 0.046 && vBindPos.z > -0.005 && vBindPos.y > 0.292 + ax * 0.45) ||
      (ax > 0.108 && vBindPos.y < sleeveCutoffY) ||
      (ax >= 0.162)
    ) {
      torsoW = 0.0;
      sleeveW = 0.0;
    }
    if (torsoW > 0.5 || sleeveW > 0.5) {
      float uNorm = clamp((vBindPos.x + 0.106) / 0.212, 0.0, 1.0);
      float vNorm = clamp((vBindPos.y - 0.015) / 0.318, 0.0, 1.0);
      float uFront = mix(uJerseyCrop.x, uJerseyCrop.y, uNorm);
      float uBack = mix(uJerseyCrop.y, uJerseyCrop.x, uNorm);
      float frontMix = smoothstep(-0.024, 0.006, vBindPos.z);
      float projU = mix(uBack, uFront, frontMix);
      float projV = mix(uJerseyCrop.z, uJerseyCrop.w, vNorm);
      vec3 torsoCol = texture2D(uJerseyMap, vec2(projU, projV)).rgb;

      vec3 sleeveCol = vBindPos.x < 0.0 ? uRightSleeveColor : uLeftSleeveColor;
      float cuffMix = smoothstep(0.142, 0.154, ax);
      sleeveCol = mix(sleeveCol, uSleeveCuffColor, cuffMix * 0.8);

      diffuseColor.rgb = torsoW > 0.5 ? torsoCol : sleeveCol;
    }
  }

  if (uHasShortsHem > 0.5) {
    // Symmetric flat tailored 3D shorts hem (matched 1:1 to levelShortsCuffGeometry):
    // - Outer shorts skirt sits cleanly flat at y = -0.153 (painted to -0.1545 so zero skin leaks on rim)
    // - Inner bare thigh emerges from tucked underside seam at y = -0.149 (cuts cleanly at -0.1485)
    float rRight = length(vec2(vBindPos.x + 0.0734, vBindPos.z + 0.0150));
    float rLeft = length(vec2(vBindPos.x - 0.0695, vBindPos.z + 0.0203));
    float rLeg = mix(rRight, rLeft, smoothstep(-0.015, 0.015, vBindPos.x));
    float hemY = mix(-0.1485, -0.1545, smoothstep(0.0415, 0.0465, rLeg));
    float shortsW =
      smoothstep(hemY - 0.0012, hemY + 0.0012, vBindPos.y) *
      (1.0 - smoothstep(0.013, 0.017, vBindPos.y)) *
      step(ax, 0.148);
    if (shortsW > 0.01) {
      if (uHasVipShorts > 0.5) {
        // Normalize cleanly onto the auto-detected flat-lay fabric box (uShortsCrop) so EVERY brand's
        // shorts (Yonex / Li-Ning / Victor / Club) display their side trim, hem stitch & lower-left logo!
        float shVNorm = clamp((vBindPos.y - hemY) / max(0.09, 0.015 - hemY), 0.0, 1.0);
        float shUSigned = clamp(vBindPos.x / 0.114, -1.0, 1.0);
        float innerMin = mix(0.14, 0.0, smoothstep(0.0, 0.38, shVNorm));
        float shUSafe = (shUSigned >= 0.0 ? 1.0 : -1.0) * max(abs(shUSigned), innerMin);
        float cropCenterU = 0.5 * (uShortsCrop.x + uShortsCrop.y);
        float cropHalfW = 0.5 * (uShortsCrop.y - uShortsCrop.x);
        float shHalfW = cropHalfW * mix(0.98, 0.74, shVNorm);
        float shUFront = cropCenterU + shUSafe * shHalfW;
        // Back mirrors logo-free right leg so the front-left brand emblem never duplicates onto the back
        float shUBack = cropCenterU - abs(shUSafe) * shHalfW;
        // Leg axis sits around z = -0.018 -> entire front hemisphere (z > -0.004) projects front artwork & logo!
        float shFrontMix = smoothstep(-0.024, -0.004, vBindPos.z);
        float shProjU = mix(shUBack, shUFront, shFrontMix);
        float spanV = uShortsCrop.w - uShortsCrop.z;
        float shProjV = mix(uShortsCrop.z + spanV * (0.018 + 0.028 * abs(shUSigned)), uShortsCrop.w, shVNorm);
        vec3 shortsCol = texture2D(uShortsMap, vec2(shProjU, shProjV)).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, shortsCol, shortsW);
      } else {
        float clothLum = dot(origClothRgb, vec3(0.299, 0.587, 0.114));
        float foldShade = mix(0.75, 1.08, clamp(clothLum * 1.6, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, uShortsFallbackColor * foldShade, shortsW);
      }
    }
  }

  // Sublimated national flag printed flush into the jersey fabric on FRONT LEFT UPPER CHEST
  // Aligned horizontally at the exact same upper-chest height as the right-chest brand logo!
  if (uHasFlag > 0.5 && vBindPos.z > 0.015 && vipMask.r > 0.5) {
    float fU = (vBindPos.x - 0.045) / 0.038;
    float fV = (vBindPos.y - 0.257) / 0.025;
    if (fU >= 0.0 && fU <= 1.0 && fV >= 0.0 && fV <= 1.0) {
      vec3 flagCol = texture2D(uFlagMap, vec2(fU, fV)).rgb;
      // Inherit subtle fabric fold/AO luminance from the jersey + matte sublimated dye factor
      float clothLum = dot(origClothRgb, vec3(0.299, 0.587, 0.114));
      float foldShade = mix(0.76, 0.96, clamp(clothLum * 1.4, 0.0, 1.0));
      vec3 printedInk = flagCol * foldShade * 0.88;
      // Soft anti-aliased edge so ink blends seamlessly into the knit fabric (zero sticker look!)
      float ex = smoothstep(0.0, 0.055, fU) * smoothstep(0.0, 0.055, 1.0 - fU);
      float ey = smoothstep(0.0, 0.075, fV) * smoothstep(0.0, 0.075, 1.0 - fV);
      float inkMask = ex * ey * 0.93;
      diffuseColor.rgb = mix(diffuseColor.rgb, printedInk, inkMask);
    }
  }

  // Sublimated player name & jersey number printed flush into the BACK UPPER TORSO (zero floating mesh box!)
  if (uHasBackName > 0.5 && vBindPos.z < -0.015 && vipMask.r > 0.5) {
    float bU = (0.088 - vBindPos.x) / 0.176;
    float bV = (vBindPos.y - 0.135) / 0.150;
    if (bU >= 0.0 && bU <= 1.0 && bV >= 0.0 && bV <= 1.0) {
      vec4 bn = texture2D(uBackNameMap, vec2(bU, bV));
      if (bn.a > 0.02) {
        float clothLum = dot(origClothRgb, vec3(0.299, 0.587, 0.114));
        float foldShade = mix(0.76, 0.96, clamp(clothLum * 1.4, 0.0, 1.0));
        vec3 printedText = bn.rgb * foldShade * 0.92;
        diffuseColor.rgb = mix(diffuseColor.rgb, printedText, bn.a * 0.94);
      }
    }
  }
}
#endif`,
      );
  };
  material.needsUpdate = true;

  return () => {
    if (onShirtReady) shirtAsset?.listeners.delete(onShirtReady);
    if (onShortsReady) shortsAsset?.listeners.delete(onShortsReady);
  };
}

// ------------------------------------------------------------------ Shared FBX + GLB Asset Loader & Cache

let cachedTemplate = null;
let loadPromise = null;

// Level the AI-sculpted jagged shorts cuffs on player_rigged.fbx into a razor-flat, symmetric
// tailored horizontal hem on both legs (outer skirt lip = -0.153, tucked underside seam = -0.149).
// Operates on welded vertex clusters so split UV seams move together with zero cracks!
function levelShortsCuffGeometry(geometry) {
  const pos = geometry?.attributes?.position;
  if (!pos || pos.count < 3) return false;

  const idx = geometry.index;
  const count = pos.count;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(count / 3);
  const clusters = new Map();
  const keys = new Array(count);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    keys[i] = k;
    let cl = clusters.get(k);
    if (!cl) {
      cl = { x, y, z, nyMin: 1, idxs: [] };
      clusters.set(k, cl);
    }
    cl.idxs.push(i);
  }

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const e1 = new Vector3();
  const e2 = new Vector3();
  const fn = new Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    fn.crossVectors(e1, e2);
    const len = fn.length();
    if (len < 1e-10) continue;
    const uny = fn.y / len;
    for (const vi of [i0, i1, i2]) {
      const cl = clusters.get(keys[vi]);
      if (uny < cl.nyMin) cl.nyMin = uny;
    }
  }

  const smoothstep = (e0, e1v, v) => {
    const t = clamp((v - e0) / (e1v - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const HEM_OUTER_Y = -0.153;
  const HEM_INNER_Y = -0.149;
  let moved = false;

  for (const cl of clusters.values()) {
    const { x, y, z, nyMin } = cl;
    const ax = Math.abs(x);
    if (y < -0.184 || y > -0.120 || ax < 0.015 || ax > 0.148) continue;

    const cx = x < 0 ? -0.0734 : 0.0695;
    const cz = x < 0 ? -0.0150 : -0.0203;
    const r = Math.hypot(x - cx, z - cz);
    const crotchW = smoothstep(0.015, 0.024, ax);
    let targetY = y;

    if (nyMin < -0.28) {
      // Cuff-lip & horizontal cuff-underside vertices: level completely flat!
      const flatY = HEM_INNER_Y + (HEM_OUTER_Y - HEM_INNER_Y) * smoothstep(0.041, 0.047, r);
      targetY = y + (flatY - y) * crotchW;
    } else if (r > 0.043 && y < HEM_OUTER_Y) {
      // Outer skirt vertices hanging below the flat hem line: lift flush to HEM_OUTER_Y
      targetY = y + (HEM_OUTER_Y - y) * crotchW;
    } else if (r <= 0.043 && y > HEM_INNER_Y && y < -0.144) {
      // Bare thigh vertices right under the cuff seam: keep tucked cleanly beneath HEM_INNER_Y
      targetY = y + (HEM_INNER_Y - y) * crotchW;
    }

    if (Math.abs(targetY - y) > 1e-5) {
      for (const vi of cl.idxs) pos.setY(vi, targetY);
      moved = true;
    }
  }

  if (moved) {
    pos.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return moved;
}

// Compute area-weighted smooth vertex normals for non-indexed FBX meshes that ship without a
// `normal` buffer (e.g. player_rigged.fbx). Missing normals default to (0,0,0) in WebGL, where
// `normalize(vec3(0.0))` evaluates to NaN on Linux/Ubuntu Mesa & OpenGL drivers -> pitch-black mesh!
function ensureSmoothVertexNormals(geometry, force = false) {
  if (!geometry || (!force && geometry.attributes?.normal)) return;
  const pos = geometry.attributes?.position;
  if (!pos || pos.count < 3) return;

  const idx = geometry.index;
  const count = pos.count;
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(count / 3);
  const accum = new Map();
  const keys = new Array(count);

  for (let i = 0; i < count; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    keys[i] = k;
    if (!accum.has(k)) accum.set(k, [0, 0, 0]);
  }

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const e1 = new Vector3();
  const e2 = new Vector3();
  const fn = new Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    fn.crossVectors(e1, e2); // area-weighted face normal
    if (!Number.isFinite(fn.x) || !Number.isFinite(fn.y) || !Number.isFinite(fn.z)) continue;
    for (const vi of [i0, i1, i2]) {
      const s = accum.get(keys[vi]);
      s[0] += fn.x;
      s[1] += fn.y;
      s[2] += fn.z;
    }
  }

  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s = accum.get(keys[i]);
    const len = Math.hypot(s[0], s[1], s[2]);
    if (len > 1e-8) {
      normals[i * 3] = s[0] / len;
      normals[i * 3 + 1] = s[1] / len;
      normals[i * 3 + 2] = s[2] / len;
    } else {
      normals[i * 3] = 0;
      normals[i * 3 + 1] = 1;
      normals[i * 3 + 2] = 0;
    }
  }
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
}

function extractGlbTextures(glbRoot) {
  const out = { map: null, normalMap: null, roughnessMap: null };
  if (!glbRoot) return out;
  glbRoot.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!out.map && m.map) out.map = m.map;
      if (!out.normalMap && m.normalMap) out.normalMap = m.normalMap;
      if (!out.roughnessMap && m.roughnessMap) out.roughnessMap = m.roughnessMap;
    }
  });
  if (out.map) registerTexture(out.map);
  return out;
}

export function loadPlayerModel() {
  if (cachedTemplate) return Promise.resolve(cachedTemplate);
  if (loadPromise) return loadPromise;

  const fbxLoader = new FBXLoader();
  const gltfLoader = new GLTFLoader();

  const loadFbx = new Promise((resolve, reject) => {
    fbxLoader.load(FBX_URL, resolve, undefined, reject);
  });
  const loadGlb = new Promise((resolve) => {
    gltfLoader.load(
      GLB_URL,
      (gltf) => resolve(gltf?.scene || null),
      undefined,
      () => resolve(null),
    );
  });

  loadPromise = Promise.all([loadFbx, loadGlb])
    .then(([fbx, glbScene]) => {
      const glbTex = extractGlbTextures(glbScene);
      let baseImg = null;
      let fallbackMap = glbTex.map || null;

      fbx.traverse((o) => {
        if (!o.isMesh) return;
        const leveled = levelShortsCuffGeometry(o.geometry);
        ensureSmoothVertexNormals(o.geometry, leveled);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const missingMap = mats.every((m) => !m || !m.map);
        if (missingMap && glbTex.map) {
          // Flip FBX V once to match glTF flipY=false UV space cleanly across all browsers
          const uv = o.geometry?.attributes?.uv;
          if (uv) {
            for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
            uv.needsUpdate = true;
          }
          if (!baseImg) baseImg = captureBaseImageData(glbTex.map);
          o.material = new MeshStandardMaterial({
            color: 0xffffff,
            map: registerTexture(glbTex.map),
            normalMap: glbTex.normalMap || null,
            roughnessMap: null,
            roughness: 0.75,
            metalness: 0.0,
          });
        } else {
          o.material = mats.map((m) => {
            if (m?.map) {
              registerTexture(m.map);
              if (!baseImg) baseImg = captureBaseImageData(m.map);
              fallbackMap = m.map;
            }
            return new MeshStandardMaterial({
              color: 0xffffff,
              map: m?.map || null,
              normalMap: m?.normalMap || null,
              roughness: 0.75,
              metalness: 0.0,
            });
          });
          if (o.material.length === 1) o.material = o.material[0];
        }
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      });

      // Build exact UV region mask & VIP torso/sleeve cloth mask from the flipped UVs & raw 3D vertex heights
      const regionMask = buildRegionMask(fbx);
      const shirtMaskTex = buildShirtMaskTexture(fbx, baseImg);

      fbx.updateMatrixWorld(true);
      const rawBox = new Box3().setFromObject(fbx);
      const rawSize = rawBox.getSize(new Vector3());
      const scale = rawSize.y > 1e-4 ? TARGET_HEIGHT / rawSize.y : 1;
      const baseY = -rawBox.min.y * scale;

      let minBoneY = Infinity;
      fbx.traverse((o) => {
        if (o.isBone && /(foot|toebase|toe_end)$/i.test(o.name.replace(/^mixamorig[:_]?/i, ''))) {
          o.getWorldPosition(vTmp);
          if (vTmp.y < minBoneY) minBoneY = vTmp.y;
        }
      });
      const footSoleOffset = Number.isFinite(minBoneY) ? Math.max(0.005, (minBoneY - rawBox.min.y) * scale) : 0.02;

      cachedTemplate = {
        scene: fbx,
        scale,
        baseY,
        footSoleOffset,
        baseImg,
        regionMask,
        shirtMaskTex,
        fallbackMap,
      };
      return cachedTemplate;
    })
    .catch((err) => {
      loadPromise = null;
      console.error('Failed to load Mixamo player FBX:', err);
      throw err;
    });

  return loadPromise;
}

if (typeof window !== 'undefined') {
  loadPlayerModel().catch(() => {});
}

// ------------------------------------------------------------------ Bone Finder & Bind-Pose Capture

function normalizeBoneKey(name) {
  return String(name || '')
    .replace(/^mixamorig\d*[:_]?/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

const BONE_ALIASES = {
  hips: ['hips'],
  spine: ['spine'],
  spine1: ['spine1'],
  spine2: ['spine2'],
  neck: ['neck'],
  head: ['head'],
  rightShoulder: ['rightshoulder'],
  rightArm: ['rightarm'],
  rightForeArm: ['rightforearm'],
  rightHand: ['righthand'],
  rightHandIndex1: ['righthandindex1'],
  rightHandIndex2: ['righthandindex2'],
  rightHandIndex3: ['righthandindex3'],
  rightHandMiddle1: ['righthandmiddle1'],
  rightHandMiddle2: ['righthandmiddle2'],
  rightHandMiddle3: ['righthandmiddle3'],
  rightHandRing1: ['righthandring1'],
  rightHandRing2: ['righthandring2'],
  rightHandRing3: ['righthandring3'],
  rightHandPinky1: ['righthandpinky1'],
  rightHandPinky2: ['righthandpinky2'],
  rightHandPinky3: ['righthandpinky3'],
  rightHandThumb1: ['righthandthumb1'],
  rightHandThumb2: ['righthandthumb2'],
  rightHandThumb3: ['righthandthumb3'],
  leftShoulder: ['leftshoulder'],
  leftArm: ['leftarm'],
  leftForeArm: ['leftforearm'],
  leftHand: ['lefthand'],
  leftHandIndex1: ['lefthandindex1'],
  rightUpLeg: ['rightupleg'],
  rightLeg: ['rightleg'],
  rightFoot: ['rightfoot'],
  rightToeBase: ['righttoebase'],
  leftUpLeg: ['leftupleg'],
  leftLeg: ['leftleg'],
  leftFoot: ['leftfoot'],
  leftToeBase: ['lefttoebase'],
};

function bindSkeletonData(model) {
  // Compute rest quaternions strictly in rig-local space (ignoring any parent/root world rotation!)
  // so seated officials, bots, and rotated preview stages all bend along exact anatomical +X/+Y/+Z axes.
  model.updateMatrixWorld(true);
  const parentInvQ = new Quaternion();
  if (model.parent) {
    model.parent.getWorldQuaternion(parentInvQ).invert();
  }
  const byNorm = new Map();
  model.traverse((o) => {
    if (o.isBone) byNorm.set(normalizeBoneKey(o.name), o);
  });

  const bones = {};
  const rest = {};
  for (const [key, aliases] of Object.entries(BONE_ALIASES)) {
    let found = null;
    for (const a of aliases) {
      if (byNorm.has(a)) {
        found = byNorm.get(a);
        break;
      }
    }
    if (!found) {
      for (const [norm, bone] of byNorm) {
        if (aliases.some((a) => norm.endsWith(a))) {
          found = bone;
          break;
        }
      }
    }
    if (found) {
      bones[key] = found;
      const worldQ = found.getWorldQuaternion(new Quaternion());
      if (model.parent) worldQ.premultiply(parentInvQ);
      rest[key] = {
        localQ: found.quaternion.clone(),
        localPos: found.position.clone(),
        worldQ,
        worldQInv: worldQ.clone().invert(),
      };
    }
  }
  return { bones, rest };
}

// Right-hand closed grip finger curl specs (in mixamorigRightHand anatomical space: +X = thumb, +Y = fingers, +Z = inner palm)
// Positive rotation around +X curls fingers smoothly from +Y INTO +Z (inner palm) to wrap tightly around the white grip.
const RIGHT_GRIP_FINGERS = [
  // 4 main fingers: proximal ~88-90°, middle ~76°, distal ~45° to wrap snugly around the palm socket
  { key: 'rightHandIndex1', axis: [1, 0, 0], angle: 88 * MathUtils.DEG2RAD },
  { key: 'rightHandIndex2', axis: [1, 0, 0], angle: 76 * MathUtils.DEG2RAD },
  { key: 'rightHandIndex3', axis: [1, 0, 0], angle: 45 * MathUtils.DEG2RAD },
  { key: 'rightHandMiddle1', axis: [1, 0, 0], angle: 90 * MathUtils.DEG2RAD },
  { key: 'rightHandMiddle2', axis: [1, 0, 0], angle: 78 * MathUtils.DEG2RAD },
  { key: 'rightHandMiddle3', axis: [1, 0, 0], angle: 45 * MathUtils.DEG2RAD },
  { key: 'rightHandRing1', axis: [1, 0, 0], angle: 90 * MathUtils.DEG2RAD },
  { key: 'rightHandRing2', axis: [1, 0, 0], angle: 78 * MathUtils.DEG2RAD },
  { key: 'rightHandRing3', axis: [1, 0, 0], angle: 45 * MathUtils.DEG2RAD },
  { key: 'rightHandPinky1', axis: [1, 0, 0], angle: 90 * MathUtils.DEG2RAD },
  { key: 'rightHandPinky2', axis: [1, 0, 0], angle: 78 * MathUtils.DEG2RAD },
  { key: 'rightHandPinky3', axis: [1, 0, 0], angle: 45 * MathUtils.DEG2RAD },
  // Thumb: adduct & curl across the opposite side of the grip to lock it in
  { key: 'rightHandThumb1', axis: [0.35, 0.72, 0.60], angle: 50 * MathUtils.DEG2RAD },
  { key: 'rightHandThumb2', axis: [0.50, 0.30, 0.81], angle: 45 * MathUtils.DEG2RAD },
  { key: 'rightHandThumb3', axis: [0.55, 0.20, 0.81], angle: 35 * MathUtils.DEG2RAD },
];

function computeRightGripQuaternions(bones, rest) {
  const rhRest = rest.rightHand;
  if (!rhRest) return [];
  const entries = [];
  const ax = new Vector3();
  const qFlex = new Quaternion();
  const qDeltaW = new Quaternion();
  for (const spec of RIGHT_GRIP_FINGERS) {
    const bone = bones[spec.key];
    const r = rest[spec.key];
    if (!bone || !r) continue;
    ax.set(spec.axis[0], spec.axis[1], spec.axis[2]).normalize();
    qFlex.setFromAxisAngle(ax, spec.angle);
    // Map RightHand-local flexion into world delta at bind pose, then into this finger bone's exact local space
    qDeltaW.copy(rhRest.worldQ).multiply(qFlex).multiply(rhRest.worldQInv);
    const qTargetLocal = r.localQ.clone().multiply(r.worldQInv).multiply(qDeltaW).multiply(r.worldQ);
    entries.push({ bone, qTargetLocal });
  }
  return entries;
}

// ------------------------------------------------------------------ Pro Tournament 3D Racket (Yonex Astrox Isometric)

// Shared parametric Isometric badminton head contour (slightly squared-off top shoulders, sleek oval throat).
// Center at (0, 0) in local head coordinates: width ~0.198m, height ~0.246m.
function isoPoint(angle, scale = 1) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Subtle superellipse / isometric squaring along upper shoulders (s > 0)
  const sq = s > 0 ? 1 + 0.065 * Math.pow(s, 1.4) * Math.pow(Math.abs(c), 0.7) : 1 - 0.03 * Math.pow(-s, 1.5);
  return [c * 0.098 * sq * scale, s * 0.123 * scale];
}

export function buildProRacket(racketColor, racketAccent, racketBrand) {
  const r = new Group();
  const useDefaultAstrox = !racketColor || racketColor === '#9CA3AF' || (racketColor === '#1C1F24' && !racketAccent);
  const frameHex = useDefaultAstrox ? '#14181F' : racketColor;
  const accentHex = useDefaultAstrox ? '#DC2626' : (racketAccent || '#DC2626');
  const trimHex = useDefaultAstrox ? '#EAB308' : accentHex;

  const frameM = new MeshStandardMaterial({ color: frameHex, roughness: 0.3, metalness: 0.4 });
  const accentM = new MeshStandardMaterial({ color: accentHex, roughness: 0.28, metalness: 0.38 });
  const goldM = new MeshStandardMaterial({ color: trimHex, roughness: 0.25, metalness: 0.5 });
  const gripTex = registerTexture(createGripWrapTexture('#F8FAFC'));
  const gripM = new MeshStandardMaterial({ map: gripTex, roughness: 0.82, metalness: 0.0 });
  const capM = new MeshStandardMaterial({ color: '#111827', roughness: 0.45, metalness: 0.15 });

  // 1. Overgrip handle centered strictly on pivot (0, 0, 0) + Crimson/Gold Butt Cap
  const grip = new Mesh(new CylinderGeometry(0.0135, 0.0148, 0.185, 14), gripM);
  grip.position.y = 0.0;
  r.add(grip);

  const gripTopBand = new Mesh(new CylinderGeometry(0.0142, 0.0142, 0.014, 14), accentM);
  gripTopBand.position.y = 0.088;
  r.add(gripTopBand);

  const buttCap = new Mesh(new CylinderGeometry(0.016, 0.0155, 0.016, 14), accentM);
  buttCap.position.y = -0.097;
  r.add(buttCap);

  const buttGoldRing = new Mesh(new CylinderGeometry(0.0164, 0.0164, 0.005, 14), goldM);
  buttGoldRing.position.y = -0.090;
  r.add(buttGoldRing);

  // 2. Tapered Cone Cap + Ultra-Slim Carbon Shaft with Red & Gold Metallic Bands
  const cone = new Mesh(new CylinderGeometry(0.0055, 0.0138, 0.044, 12), capM);
  cone.position.y = 0.115;
  r.add(cone);

  const shaft = new Mesh(new CylinderGeometry(0.0040, 0.0044, 0.232, 10), frameM);
  shaft.position.y = 0.250;
  r.add(shaft);

  const shaftStripe1 = new Mesh(new CylinderGeometry(0.0045, 0.0045, 0.036, 10), accentM);
  shaftStripe1.position.y = 0.215;
  r.add(shaftStripe1);

  const shaftStripe2 = new Mesh(new CylinderGeometry(0.0046, 0.0046, 0.012, 10), goldM);
  shaftStripe2.position.y = 0.240;
  r.add(shaftStripe2);

  // 3. Seamless Sculpted T-Joint connecting shaft smoothly into the Isometric head throat
  const headCenterY = 0.492;
  const tJointStem = new Mesh(new CylinderGeometry(0.0068, 0.0046, 0.030, 10), frameM);
  tJointStem.position.y = 0.365;
  r.add(tJointStem);

  const tJointBridge = new Mesh(new CylinderGeometry(0.0062, 0.0052, 0.044, 10), goldM);
  tJointBridge.rotation.z = Math.PI / 2;
  tJointBridge.position.y = 0.371;
  r.add(tJointBridge);

  // 4. Sleek Isometric Carbon Frame (TubeGeometry along closed parametric Isometric curve)
  const HEAD_SEGS = 48;
  const curvePts = [];
  for (let i = 0; i < HEAD_SEGS; i++) {
    const a = (i / HEAD_SEGS) * Math.PI * 2;
    const [px, py] = isoPoint(a, 1.0);
    curvePts.push(new Vector3(px, headCenterY + py, 0));
  }
  const isoCurve = new CatmullRomCurve3(curvePts, true, 'centripetal');
  const frameGeo = new TubeGeometry(isoCurve, 64, 0.0054, 10, true);
  // Subtle aero box-frame profile (slightly flatter front-to-back)
  frameGeo.scale(1, 1, 0.82);
  const frameMesh = new Mesh(frameGeo, frameM);
  frameMesh.castShadow = true;
  r.add(frameMesh);

  // Sporty Yonex Astrox-style crimson & metallic gold stripe overlays on upper & side frame arcs
  const addFrameArc = (aStart, aEnd, mat, rad = 0.0059) => {
    const pts = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const a = MathUtils.lerp(aStart, aEnd, i / steps);
      const [px, py] = isoPoint(a, 1.0);
      pts.push(new Vector3(px, headCenterY + py, 0));
    }
    const arcGeo = new TubeGeometry(new CatmullRomCurve3(pts, false), 20, rad, 8, false);
    arcGeo.scale(1, 1, 0.86);
    r.add(new Mesh(arcGeo, mat));
  };
  // Top 11–1 o'clock red crown stripe + gold shoulder accents + lower red flanks
  addFrameArc(Math.PI * 0.34, Math.PI * 0.66, accentM, 0.0058);
  addFrameArc(Math.PI * 0.14, Math.PI * 0.28, goldM, 0.0058);
  addFrameArc(Math.PI * 0.72, Math.PI * 0.86, goldM, 0.0058);
  addFrameArc(-Math.PI * 0.26, -Math.PI * 0.08, accentM, 0.0057);
  addFrameArc(Math.PI * 1.08, Math.PI * 1.26, accentM, 0.0057);

  // 5. Flush Isometric ShapeGeometry Stringbed (fits 100% INSIDE the frame — ZERO protruding corners!)
  const shape = new Shape();
  for (let i = 0; i <= HEAD_SEGS; i++) {
    const a = (i / HEAD_SEGS) * Math.PI * 2;
    const [px, py] = isoPoint(a, 0.955);
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  const stringGeo = new ShapeGeometry(shape, 1);
  // Normalize UVs smoothly from [-0.098..0.098] x [-0.123..0.123] -> [0..1] x [0..1]
  const sp = stringGeo.attributes.position;
  const suv = stringGeo.attributes.uv;
  for (let i = 0; i < sp.count; i++) {
    suv.setXY(i, (sp.getX(i) / 0.196) + 0.5, (sp.getY(i) / 0.246) + 0.5);
  }
  suv.needsUpdate = true;

  const stringTex = registerTexture(createRacketStringTexture(racketBrand, accentHex, frameHex));
  const strings = new Mesh(
    stringGeo,
    new MeshBasicMaterial({
      map: stringTex,
      transparent: true,
      opacity: 0.78,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
  strings.position.y = headCenterY;
  r.add(strings);

  const tipInner = new Group();
  tipInner.position.set(0, headCenterY - 0.09, 0);
  const tipOuter = new Group();
  tipOuter.position.set(0, headCenterY + 0.125, 0);
  r.add(tipInner, tipOuter);

  return { group: r, tipInner, tipOuter };
}

const TRAIL_SEGS = 12;

class RacketTrail {
  constructor(colorHex = '#FACC15') {
    this.count = TRAIL_SEGS;
    this.activePts = 0;
    this.innerPts = Array.from({ length: TRAIL_SEGS }, () => new Vector3());
    this.outerPts = Array.from({ length: TRAIL_SEGS }, () => new Vector3());
    this.strengths = new Float32Array(TRAIL_SEGS);

    const verts = new Float32Array(TRAIL_SEGS * 2 * 3);
    const cols = new Float32Array(TRAIL_SEGS * 2 * 3);
    const indices = [];
    for (let i = 0; i < TRAIL_SEGS - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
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
}

// ------------------------------------------------------------------ Procedural Mixamo Pose Library
// All bone deltas in COURT SPACE (+X = Forward, +Y = Up, +Z = Right), Euler(rollX, yawY, pitchZ, 'YXZ'):
// Verified with racketPivot position (0, 0.048, 0.016) & rotation (-0.708, 0.275, -0.717).

const ZERO_POSE = {
  hips: [0, 0, 0],
  spine: [0, 0, 0],
  spine1: [0, 0, 0],
  spine2: [0, 0, 0],
  neck: [0, 0, 0],
  head: [0, 0, 0],
  rightShoulder: [0, 0, 0],
  rightArm: [0, 0, 0],
  rightForeArm: [0, 0, 0],
  rightHand: [0, 0, 0],
  leftShoulder: [0, 0, 0],
  leftArm: [0, 0, 0],
  leftForeArm: [0, 0, 0],
  leftHand: [0, 0, 0],
  rightUpLeg: [0, 0, 0],
  rightLeg: [0, 0, 0],
  rightFoot: [0, 0, 0],
  leftUpLeg: [0, 0, 0],
  leftLeg: [0, 0, 0],
  leftFoot: [0, 0, 0],
  trail: 0,
};

// Ready Stance (In-Match): knees bent, torso forward, right hand neatly in front of right chest,
// racket gripped in palm pointing forward & diagonally upward (clear of face, zero wrist clipping)
const POSE_READY = {
  ...ZERO_POSE,
  hips: [0, -0.08, -0.06],
  spine: [0, -0.04, -0.08],
  spine1: [0, 0, -0.06],
  spine2: [0, 0.04, -0.05],
  head: [0, 0.06, 0.14],
  rightShoulder: [-0.06, 0.10, 0.06],
  rightArm: [-0.20, 0.16, 0.56],
  rightForeArm: [0.12, 0.18, 0.95],
  rightHand: [-0.10, -0.06, -0.16],
  leftShoulder: [0.06, -0.08, 0.06],
  leftArm: [0.18, -0.18, 0.54],
  leftForeArm: [-0.14, -0.20, 0.72],
  rightUpLeg: [-0.14, -0.06, 0.36],
  rightLeg: [0, 0, -0.58],
  rightFoot: [0, 0, 0.22],
  leftUpLeg: [0.16, 0.08, 0.24],
  leftLeg: [0, 0, -0.48],
  leftFoot: [0, 0, 0.24],
};

// Lobby Hero Stance: confident athletic stance with natural shakehands palm grip,
// racket held angled ~35-42° out to the right chest — completely clear of face & zero hand clipping!
const POSE_LOBBY = {
  ...ZERO_POSE,
  hips: [0, -0.10, -0.05],
  spine: [0, -0.04, -0.06],
  spine1: [0, 0, -0.05],
  spine2: [0, 0.04, -0.04],
  head: [0, 0.08, 0.10],
  rightShoulder: [-0.08, 0.06, 0.04],
  rightArm: [-0.32, -0.04, 0.34],
  rightForeArm: [0.02, 0.08, 0.92],
  rightHand: [-0.38, -0.14, -0.18],
  leftShoulder: [0.06, -0.08, 0.04],
  leftArm: [0.18, -0.14, 0.44],
  leftForeArm: [-0.14, -0.18, 0.62],
  rightUpLeg: [-0.14, -0.06, 0.30],
  rightLeg: [0, 0, -0.50],
  rightFoot: [0, 0, 0.20],
  leftUpLeg: [0.16, 0.08, 0.20],
  leftLeg: [0, 0, -0.40],
  leftFoot: [0, 0, 0.20],
};

// Low Reactive Defense Stance: wide stance, deep bent knees, hunched forward torso,
// racket held low in front between waist & knees ready to reflex-block smashes
const POSE_DEFENSE = {
  ...POSE_READY,
  hips: [0, -0.06, -0.14],
  spine: [0, -0.02, -0.16],
  spine1: [0, 0, -0.11],
  spine2: [0, 0.04, -0.08],
  head: [0, 0.04, 0.34],
  rightShoulder: [-0.08, 0.14, 0.02],
  rightArm: [-0.14, 0.24, 0.72],
  rightForeArm: [0.14, 0.26, 0.56],
  rightHand: [-0.08, 0.06, -0.14],
  leftShoulder: [0.08, -0.10, 0.02],
  leftArm: [0.22, -0.22, 0.58],
  leftForeArm: [-0.12, -0.22, 0.68],
  rightUpLeg: [-0.26, -0.08, 0.58],
  rightLeg: [0, 0, -0.92],
  rightFoot: [0, 0, 0.34],
  leftUpLeg: [0.26, 0.08, 0.52],
  leftLeg: [0, 0, -0.88],
  leftFoot: [0, 0, 0.34],
};

// ---- 1. JUMP SMASH (Đập cầu bật nhảy thuận tay: side-on coil + L arm high-forward -> apex Forehand overhead snap -> diagonal finish across left hip) ----
const JUMP_SMASH_PREP = {
  ...POSE_READY,
  hips: [0.05, -0.42, 0.08],
  spine: [0.04, -0.24, 0.10],
  spine1: [0.03, -0.18, 0.10],
  spine2: [0.03, -0.16, 0.09],
  head: [-0.04, 0.66, 0.28],
  rightShoulder: [-0.20, -0.22, 0.16],
  rightArm: [0.30, -0.40, 1.90], // elbow cocked high-back behind right shoulder (true archer/trophy coil)
  rightForeArm: [0.35, -0.10, 1.35],
  rightHand: [0.55, 0.96, -1.85], // racket upright behind head with FOREHAND face open toward shuttle!
  leftShoulder: [0.18, 0.20, 0.16],
  leftArm: [0.05, 0.35, 1.65], // left arm points high & forward toward shuttle for balance & aim
  leftForeArm: [0, 0.06, 0.16],
  rightUpLeg: [-0.14, -0.08, -0.44], // both legs tucked back in athletic bow arch
  rightLeg: [0, 0, -1.20],
  rightFoot: [0, 0, -0.45],
  leftUpLeg: [0.14, 0.08, 0.26],
  leftLeg: [0, 0, -1.04],
  leftFoot: [0, 0, -0.42],
  trail: 0.30,
};

const JUMP_SMASH_CONTACT = {
  ...POSE_READY,
  hips: [-0.03, 0.14, -0.05],
  spine: [-0.03, 0.10, -0.06],
  spine1: [-0.02, 0.08, -0.05],
  spine2: [-0.02, 0.06, -0.04],
  head: [0.02, -0.18, 0.22],
  rightShoulder: [-0.20, 0.10, 0.22],
  rightArm: [-0.45, -0.90, 2.40], // full overhead reach above right shoulder slightly forward
  rightForeArm: [0.02, 0.04, 0.12],
  rightHand: [-0.26, 0.74, -1.73], // explosive FOREHAND pronation snap (palm face +X=+0.85, -Y=0.53!)
  leftShoulder: [0.06, -0.14, -0.08],
  leftArm: [0.22, -0.14, 0.68], // left arm pulls down-front generating rotational torque
  leftForeArm: [-0.06, -0.22, 0.96],
  rightUpLeg: [-0.12, 0, 0.58], // mid-air scissor-kick brings right leg forward
  rightLeg: [0, 0, -0.68],
  rightFoot: [0, 0, -0.26],
  leftUpLeg: [0.14, 0, -0.48], // left leg kicks back for counter-torque
  leftLeg: [0, 0, -0.74],
  leftFoot: [0, 0, -0.42],
  trail: 1.0,
};

const JUMP_SMASH_FOLLOW = {
  ...POSE_READY,
  hips: [-0.05, 0.24, -0.14],
  spine: [-0.04, 0.16, -0.13],
  spine1: [-0.03, 0.12, -0.10],
  spine2: [-0.03, 0.08, -0.09],
  head: [0.03, -0.26, 0.16],
  rightShoulder: [0.06, 0.20, -0.06],
  rightArm: [-0.20, 0.35, 1.40], // sweeps diagonally forward-down across left hip (never behind back!)
  rightForeArm: [0.10, 0.16, 0.28],
  rightHand: [0.21, 1.29, -2.14], // clean pronated downward finish across left side
  leftShoulder: [0.06, -0.12, -0.06],
  leftArm: [0.28, -0.22, -0.38],
  leftForeArm: [0, 0, 0.42],
  rightUpLeg: [-0.12, 0, 0.48], // right leg leads forward for cushioned landing
  rightLeg: [0, 0, -0.52],
  rightFoot: [0, 0, 0.14],
  leftUpLeg: [0.16, 0, -0.24],
  leftLeg: [0, 0, -0.48],
  leftFoot: [0, 0, -0.24],
  trail: 0.48,
};

// ---- 2. STANDING SMASH (Đập cầu đứng thuận tay) ----
const SMASH_PREP = {
  ...JUMP_SMASH_PREP,
  hips: [0.04, -0.40, 0.05],
  spine: [0.04, -0.22, 0.07],
  spine1: [0.03, -0.16, 0.07],
  spine2: [0.03, -0.14, 0.06],
  head: [-0.04, 0.62, 0.24],
  rightUpLeg: [-0.16, -0.10, 0.18],
  rightLeg: [0, 0, -0.52],
  rightFoot: [0, 0, 0.22],
  leftUpLeg: [0.16, 0.10, 0.42],
  leftLeg: [0, 0, -0.52],
  leftFoot: [0, 0, 0.24],
  trail: 0.25,
};

const SMASH_CONTACT = {
  ...JUMP_SMASH_CONTACT,
  hips: [-0.03, 0.14, -0.04],
  spine: [-0.03, 0.10, -0.05],
  spine1: [-0.02, 0.08, -0.04],
  spine2: [-0.02, 0.06, -0.04],
  rightUpLeg: [-0.12, 0, 0.42],
  rightLeg: [0, 0, -0.44],
  rightFoot: [0, 0, 0.14],
  leftUpLeg: [0.14, 0, 0.06],
  leftLeg: [0, 0, -0.34],
  leftFoot: [0, 0, 0.16],
  trail: 1.0,
};

const SMASH_FOLLOW = {
  ...JUMP_SMASH_FOLLOW,
  rightUpLeg: [-0.14, 0, 0.46],
  rightLeg: [0, 0, -0.60],
  rightFoot: [0, 0, 0.20],
  leftUpLeg: [0.16, 0, -0.12],
  leftLeg: [0, 0, -0.36],
  leftFoot: [0, 0, 0.18],
  trail: 0.42,
};

// ---- 3. OVERHEAD CLEAR (Phông cầu thuận tay: tall upward stretch -> clean high Forehand contact -> diagonal wrap across left hip) ----
const CLEAR_PREP = {
  ...SMASH_PREP,
  hips: [0.04, -0.38, 0.04],
  spine: [0.03, -0.20, 0.05],
  spine1: [0.03, -0.16, 0.05],
  rightUpLeg: [-0.14, -0.08, 0.16],
  rightLeg: [0, 0, -0.42],
  leftUpLeg: [0.14, 0.08, 0.34],
  leftLeg: [0, 0, -0.42],
  trail: 0.18,
};

const CLEAR_CONTACT = {
  ...SMASH_CONTACT,
  hips: [-0.02, 0.12, 0.02],
  spine: [-0.02, 0.09, 0.04],
  spine1: [-0.02, 0.07, 0.03],
  spine2: [-0.02, 0.05, 0.03],
  head: [0.02, -0.14, 0.30], // chin lifted watching high clear
  rightShoulder: [-0.20, 0.10, 0.22],
  rightArm: [-0.45, -0.65, 2.40], // tall full overhead reach
  rightForeArm: [0.02, 0.04, 0.12],
  rightHand: [-0.29, 1.01, -1.82], // crisp high FOREHAND face driving shuttle deep & upward!
  rightUpLeg: [-0.12, 0, 0.24], // tall extended legs pushing upward
  rightLeg: [0, 0, -0.24],
  rightFoot: [0, 0, -0.14],
  leftUpLeg: [0.14, 0, 0.04],
  leftLeg: [0, 0, -0.20],
  leftFoot: [0, 0, -0.12],
  trail: 0.65,
};

const CLEAR_FOLLOW = {
  ...SMASH_FOLLOW,
  hips: [-0.05, 0.24, -0.10],
  spine: [-0.04, 0.16, -0.09],
  spine1: [-0.03, 0.12, -0.07],
  spine2: [-0.03, 0.08, -0.06],
  trail: 0.25,
};

// ---- 4. DROP SHOT / SLICE (Bỏ nhỏ: IDENTICAL Forehand smash prep to deceive -> braked soft sliced Forehand touch!) ----
const DROP_PREP = {
  ...SMASH_PREP,
  trail: 0.15,
};

const DROP_CONTACT = {
  ...SMASH_CONTACT,
  hips: [-0.02, 0.12, -0.04],
  spine: [-0.02, 0.09, -0.04],
  spine1: [-0.02, 0.07, -0.03],
  spine2: [-0.02, 0.05, -0.03],
  head: [0.01, -0.14, 0.18],
  rightShoulder: [-0.20, 0.10, 0.20],
  rightArm: [-0.20, -0.65, 2.40], // controlled overhead reach (braked before full whip)
  rightForeArm: [0.06, 0.10, 0.32],
  rightHand: [-0.24, 0.84, -1.77], // softly sliced FOREHAND face for feather-soft drop!
  rightUpLeg: [-0.12, 0, 0.34],
  rightLeg: [0, 0, -0.44],
  leftUpLeg: [0.14, 0, 0.14],
  leftLeg: [0, 0, -0.38],
  trail: 0.22,
};

const DROP_FOLLOW = {
  ...POSE_READY,
  hips: [-0.02, 0.20, -0.08],
  spine: [-0.02, 0.14, -0.08],
  spine1: [-0.01, 0.10, -0.06],
  head: [0.02, -0.20, 0.12],
  rightShoulder: [0.02, 0.24, 0.02],
  rightArm: [0.12, 0.46, 0.96], // short controlled stop in front of chest
  rightForeArm: [0.12, 0.22, 0.56],
  rightHand: [-0.14, 0.24, 0.18],
  leftArm: [0.22, -0.20, 0.28],
  leftForeArm: [0, -0.14, 0.64],
  rightUpLeg: [-0.14, 0, 0.42],
  rightLeg: [0, 0, -0.54],
  leftUpLeg: [0.14, 0, 0.08],
  leftLeg: [0, 0, -0.40],
  trail: 0.08,
};

// ---- 5. NET LIFT / UNDERARM LIFT (Vớt cầu sát lưới: deep right lunge heel-first + trailing left leg + underarm scoop) ----
const LUNGE_PREP = {
  ...POSE_READY,
  hips: [0.02, -0.22, -0.22],
  spine: [0.02, -0.14, -0.22],
  spine1: [0.01, -0.10, -0.16],
  spine2: [0.01, -0.08, -0.12],
  head: [0, 0.18, 0.38],
  rightShoulder: [-0.12, -0.16, -0.04],
  rightArm: [-0.24, -0.22, 0.38], // racket drops low near court surface
  rightForeArm: [0.12, 0.08, 0.36],
  rightHand: [0.12, 0, -0.44], // wrist laid back ready to scoop upward
  leftShoulder: [0.16, -0.28, -0.10],
  leftArm: [0.54, -0.26, -0.82], // left arm reaches wide back for balance
  leftForeArm: [-0.10, 0, 0.18],
  rightUpLeg: [-0.14, -0.06, 1.12], // long forward stride
  rightLeg: [0, 0, -1.26],
  rightFoot: [0, 0, 0.36], // HEEL-FIRST dorsiflexion on lunge entry!
  leftUpLeg: [0.18, 0.08, -0.58], // left leg stretches back
  leftLeg: [0, 0, -0.22],
  leftFoot: [0, 0, -0.54], // trailing foot dragging court
  trail: 0.12,
};

const LUNGE_CONTACT = {
  ...POSE_READY,
  hips: [0.03, 0.08, -0.25],
  spine: [0.03, 0.08, -0.24],
  spine1: [0.02, 0.05, -0.18],
  spine2: [0.02, 0.05, -0.14],
  head: [0, -0.10, 0.46],
  rightShoulder: [-0.10, 0.24, 0.06],
  rightArm: [-0.16, 0.12, 1.16], // underarm scoop upward from floor
  rightForeArm: [0.06, 0.10, 0.18],
  rightHand: [0.06, 0.06, 0.26], // crisp upward scoop flick
  leftShoulder: [0.20, -0.34, -0.12],
  leftArm: [0.60, -0.30, -0.98], // left arm wide behind for full counterbalance
  leftForeArm: [-0.10, 0, 0.14],
  rightUpLeg: [-0.14, -0.06, 1.32], // deep right-leg lunge (~95° knee bend)
  rightLeg: [0, 0, -1.48],
  rightFoot: [0, 0, 0.16], // foot rolls smoothly from heel onto flat sole
  leftUpLeg: [0.18, 0.08, -0.74], // back leg straight dragging court
  leftLeg: [0, 0, -0.18],
  leftFoot: [0, 0, -0.60],
  trail: 0.48,
};

const LUNGE_FOLLOW = {
  ...LUNGE_CONTACT,
  hips: [0.02, 0.16, -0.16],
  spine: [0.02, 0.12, -0.14],
  rightArm: [-0.10, 0.26, 1.74], // full high underarm lift follow-through
  rightForeArm: [0.10, 0.18, 0.44],
  rightHand: [0.08, 0.12, 0.38],
  rightUpLeg: [-0.14, -0.06, 0.90], // pushing off front right leg to recover
  rightLeg: [0, 0, -1.04],
  rightFoot: [0, 0, 0.12],
  leftUpLeg: [0.18, 0.08, -0.26],
  leftLeg: [0, 0, -0.34],
  leftFoot: [0, 0, -0.22],
  trail: 0.22,
};

// ---- 6. DRIVE (Tạt cầu: side-on wide stance, fast decisive horizontal chest-height whip) ----
const DRIVE_PREP = {
  ...POSE_READY,
  hips: [0.03, -0.48, -0.08],
  spine: [0.02, -0.24, -0.08],
  spine1: [0.02, -0.18, -0.06],
  spine2: [0.02, -0.14, -0.05],
  head: [0, 0.64, 0.14],
  rightShoulder: [-0.20, -0.28, 0.08],
  rightArm: [-0.74, -0.54, 0.92], // racket poised horizontally at chest level
  rightForeArm: [0.16, 0.14, 0.96],
  rightHand: [0.08, -0.24, -0.38],
  leftShoulder: [0.14, 0.08, 0.06],
  leftArm: [0.34, -0.18, 0.72],
  leftForeArm: [-0.10, -0.18, 0.76],
  rightUpLeg: [-0.26, -0.10, 0.44], // shoulder-width side-on athletic base
  rightLeg: [0, 0, -0.68],
  rightFoot: [0, 0, 0.24],
  leftUpLeg: [0.26, 0.10, 0.36],
  leftLeg: [0, 0, -0.62],
  leftFoot: [0, 0, 0.24],
  trail: 0.22,
};

const DRIVE_CONTACT = {
  ...POSE_READY,
  hips: [-0.03, 0.22, -0.09],
  spine: [-0.03, 0.18, -0.08],
  spine1: [-0.02, 0.14, -0.06],
  spine2: [-0.02, 0.12, -0.05],
  head: [0, -0.24, 0.14],
  rightShoulder: [-0.16, 0.22, 0.08],
  rightArm: [-0.34, 0.36, 1.16], // snappy flat chest-level horizontal whip
  rightForeArm: [0.04, 0.12, 0.18],
  rightHand: [0.06, 0.28, 0.24],
  leftShoulder: [0.12, -0.20, -0.04],
  leftArm: [0.38, -0.24, -0.18],
  leftForeArm: [-0.10, 0, 0.54],
  rightUpLeg: [-0.26, -0.08, 0.46],
  rightLeg: [0, 0, -0.68],
  rightFoot: [0, 0, 0.22],
  leftUpLeg: [0.26, 0.08, 0.34],
  leftLeg: [0, 0, -0.60],
  leftFoot: [0, 0, 0.22],
  trail: 0.80,
};

const DRIVE_FOLLOW = {
  ...POSE_READY,
  hips: [-0.04, 0.34, -0.09],
  spine: [-0.03, 0.20, -0.08],
  spine1: [-0.02, 0.14, -0.06],
  rightShoulder: [0.04, 0.34, 0.04],
  rightArm: [0.16, 0.78, 1.02], // compact finish ready for rapid counter-drive
  rightForeArm: [0.12, 0.24, 0.56],
  rightHand: [0.08, 0.22, 0.28],
  leftArm: [0.30, -0.22, -0.10],
  rightUpLeg: [-0.24, -0.06, 0.44],
  rightLeg: [0, 0, -0.66],
  leftUpLeg: [0.24, 0.06, 0.36],
  leftLeg: [0, 0, -0.60],
  trail: 0.28,
};

// ---- 7. DEFENSE BLOCK (Phòng thủ: compact reflex block from low crouch) ----
const DEFENSE_PREP = {
  ...POSE_DEFENSE,
  hips: [0.02, -0.14, -0.16],
  spine: [0.02, -0.08, -0.18],
  rightArm: [-0.28, 0.08, 0.66],
  rightForeArm: [0.14, 0.22, 0.68],
  rightHand: [0.06, -0.12, -0.22],
  trail: 0.12,
};

const DEFENSE_CONTACT = {
  ...POSE_DEFENSE,
  hips: [0.02, 0.10, -0.17],
  spine: [0.02, 0.08, -0.18],
  rightArm: [-0.14, 0.28, 1.04], // compact forward reflex block/cushion
  rightForeArm: [0.06, 0.14, 0.26],
  rightHand: [0.04, 0.14, 0.18],
  rightUpLeg: [-0.28, -0.08, 0.64],
  rightLeg: [0, 0, -0.98],
  leftUpLeg: [0.28, 0.08, 0.58],
  leftLeg: [0, 0, -0.92],
  trail: 0.36,
};

const DEFENSE_FOLLOW = {
  ...POSE_DEFENSE,
  hips: [0.01, 0.14, -0.15],
  spine: [0.01, 0.10, -0.16],
  rightArm: [-0.10, 0.34, 1.18],
  rightForeArm: [0.10, 0.20, 0.46],
  rightHand: [0.06, 0.12, 0.22],
  trail: 0.14,
};

// ---- 3-Phase Backhand Whip ----
const BACKHAND_PREP = {
  ...POSE_READY,
  hips: [-0.04, 0.48, -0.12],
  spine: [-0.04, 0.34, -0.10],
  spine1: [-0.03, 0.24, -0.08],
  spine2: [-0.03, 0.22, -0.06],
  head: [0, -0.72, 0.14],
  rightShoulder: [0.12, 0.50, -0.08],
  rightArm: [0.42, 0.92, 0.80],
  rightForeArm: [0.25, 0.35, 1.12],
  rightHand: [-0.20, -0.25, -0.52],
  leftArm: [0.38, -0.22, -0.35],
  leftForeArm: [0, 0, 0.55],
  rightUpLeg: [-0.10, 0.12, 0.42],
  rightLeg: [0, 0, -0.68],
  leftUpLeg: [0.22, -0.10, 0.24],
  leftLeg: [0, 0, -0.48],
  trail: 0.2,
};

const BACKHAND_CONTACT = {
  ...POSE_READY,
  hips: [-0.04, 0.42, -0.10],
  spine: [-0.04, 0.28, -0.08],
  spine1: [-0.03, 0.18, -0.06],
  spine2: [-0.03, 0.16, -0.06],
  head: [0, -0.58, 0.16],
  rightShoulder: [-0.15, 0.40, 0.08],
  rightArm: [0.28, 0.65, 1.38],
  rightForeArm: [-0.12, 0.10, 0.26],
  rightHand: [0.15, 0.25, 0.45],
  leftArm: [0.45, -0.25, -0.58],
  leftForeArm: [0, 0, 0.28],
  rightUpLeg: [-0.08, 0.12, 0.56],
  rightLeg: [0, 0, -0.78],
  leftUpLeg: [0.24, -0.08, -0.06],
  leftLeg: [0, 0, -0.38],
  trail: 0.85,
};

const BACKHAND_FOLLOW = {
  ...POSE_READY,
  hips: [-0.02, 0.18, -0.08],
  spine: [-0.02, 0.12, -0.08],
  rightArm: [-0.10, 0.36, 1.25],
  rightForeArm: [0.06, 0.20, 0.55],
  rightHand: [0.08, 0.12, 0.22],
  leftArm: [0.28, -0.20, 0.10],
  trail: 0.25,
};

// Serve Ready Stance: left arm reaches smoothly to front-center of waist/lower-chest holding shuttle,
// right hand & racket poised directly behind/slightly below the shuttle ready to sweep forward!
const POSE_SERVE = {
  ...POSE_READY,
  hips: [0, -0.16, -0.06],
  spine: [0, -0.08, -0.07],
  spine1: [0, -0.05, -0.05],
  spine2: [0, -0.03, -0.04],
  head: [0, 0.16, -0.14],
  leftShoulder: [0.06, 0.18, 0.05],
  leftArm: [-0.26, -0.46, 0.72],
  leftForeArm: [-0.14, -0.36, 0.48],
  leftHand: [0.12, 0.10, -0.12],
  rightShoulder: [-0.04, -0.04, 0.02],
  rightArm: [-0.16, -0.16, -0.16],
  rightForeArm: [0.18, 0.42, 0.64],
  rightHand: [0.12, 0.22, -0.16],
  rightUpLeg: [-0.12, -0.06, -0.14],
  rightLeg: [0, 0, -0.24],
  leftUpLeg: [0.10, 0.08, 0.26],
  leftLeg: [0, 0, -0.32],
};

// Serve Contact: left hand releases shuttle & pulls clear, right racket sweeps smoothly through release point
const SERVE_CONTACT = {
  ...POSE_READY,
  hips: [0, 0.02, -0.07],
  spine: [0, 0.02, -0.07],
  spine1: [0, 0.02, -0.05],
  spine2: [0, 0.02, -0.04],
  head: [0, -0.02, -0.04],
  leftShoulder: [0.06, -0.08, 0.02],
  leftArm: [0.22, -0.18, 0.10],
  leftForeArm: [-0.10, -0.12, 0.42],
  leftHand: [0, 0, 0],
  rightShoulder: [-0.04, 0.10, 0.04],
  rightArm: [-0.14, 0.08, 0.28],
  rightForeArm: [0.14, 0.36, 0.62],
  rightHand: [0.14, 0.18, 0.26],
  rightUpLeg: [-0.12, -0.04, 0.14],
  rightLeg: [0, 0, -0.30],
  leftUpLeg: [0.12, 0.06, 0.18],
  leftLeg: [0, 0, -0.28],
  trail: 0.45,
};

// Serve Follow-Through: natural upward serve arc before recovering to Ready Stance
const SERVE_FOLLOW = {
  ...POSE_READY,
  hips: [0, 0.12, -0.06],
  spine: [0, 0.10, -0.06],
  spine1: [0, 0.06, -0.05],
  spine2: [0, 0.04, -0.04],
  head: [0, -0.10, 0.08],
  leftShoulder: [0.06, -0.10, 0.02],
  leftArm: [0.20, -0.18, 0.26],
  leftForeArm: [-0.12, -0.16, 0.56],
  leftHand: [0, 0, 0],
  rightShoulder: [-0.06, 0.22, 0.06],
  rightArm: [-0.04, 0.30, 0.96],
  rightForeArm: [0.14, 0.38, 0.54],
  rightHand: [0.26, 0.20, -0.08],
  rightUpLeg: [-0.12, -0.04, 0.26],
  rightLeg: [0, 0, -0.42],
  leftUpLeg: [0.14, 0.06, 0.22],
  leftLeg: [0, 0, -0.38],
  trail: 0.2,
};

const POSE_CELEBRATE = {
  ...ZERO_POSE,
  hips: [0, 0, 0.04],
  spine: [0, 0, 0.06],
  spine1: [0, 0, 0.06],
  spine2: [0, 0, 0.06],
  head: [0, 0, 0.22],
  rightArm: [-0.35, 0.15, 2.45],
  rightForeArm: [0, 0.1, 0.25],
  leftArm: [0.28, -0.15, 1.15],
  leftForeArm: [0, -0.2, 1.45],
  rightUpLeg: [-0.12, 0, 0.12],
  rightLeg: [0, 0, -0.22],
  leftUpLeg: [0.12, 0, 0.12],
  leftLeg: [0, 0, -0.22],
};

const POSE_SLUMP = {
  ...ZERO_POSE,
  hips: [0, 0, -0.16],
  spine: [0, 0, -0.18],
  spine1: [0, 0, -0.16],
  spine2: [0, 0, -0.14],
  head: [0, 0, -0.42],
  rightArm: [0.06, 0.1, 0.12],
  rightForeArm: [0, 0, 0.18],
  leftArm: [-0.06, -0.1, 0.12],
  leftForeArm: [0, 0, 0.18],
  rightUpLeg: [-0.10, 0, 0.16],
  rightLeg: [0, 0, -0.28],
  leftUpLeg: [0.10, 0, 0.16],
  leftLeg: [0, 0, -0.28],
};

const POSE_SEATED = {
  ...ZERO_POSE,
  hips: [0, 0, -0.04],
  spine: [0, 0, -0.02],
  rightArm: [0.18, 0.28, 0.52],
  rightForeArm: [0, 0.35, 0.75],
  leftArm: [-0.18, -0.28, 0.52],
  leftForeArm: [0, -0.35, 0.75],
  rightUpLeg: [-0.04, 0, 1.68],
  rightLeg: [0, 0, -1.66],
  leftUpLeg: [0.04, 0, 1.68],
  leftLeg: [0, 0, -1.66],
};

const BONE_KEYS = Object.keys(ZERO_POSE).filter((k) => k !== 'trail');

function clonePose(src = POSE_READY) {
  const p = { trail: src.trail || 0 };
  for (const k of BONE_KEYS) p[k] = [...(src[k] || [0, 0, 0])];
  return p;
}

function lerpPoseInto(out, a, b, u) {
  for (const k of BONE_KEYS) {
    const va = a[k] || [0, 0, 0];
    const vb = b[k] || [0, 0, 0];
    const vo = out[k];
    vo[0] = MathUtils.lerp(va[0], vb[0], u);
    vo[1] = MathUtils.lerp(va[1], vb[1], u);
    vo[2] = MathUtils.lerp(va[2], vb[2], u);
  }
  out.trail = MathUtils.lerp(a.trail || 0, b.trail || 0, u);
}

// Technique timing & pose chains lookup for all 8 authentic badminton strokes
const SWING_SPECS = {
  jumpSmash: { prep: JUMP_SMASH_PREP, contact: JUMP_SMASH_CONTACT, follow: JUMP_SMASH_FOLLOW, base: POSE_READY, prepS: 0.115, hitS: 0.095, totalS: 0.49 },
  smash: { prep: SMASH_PREP, contact: SMASH_CONTACT, follow: SMASH_FOLLOW, base: POSE_READY, prepS: 0.115, hitS: 0.095, totalS: 0.47 },
  clear: { prep: CLEAR_PREP, contact: CLEAR_CONTACT, follow: CLEAR_FOLLOW, base: POSE_READY, prepS: 0.12, hitS: 0.10, totalS: 0.48 },
  drop: { prep: DROP_PREP, contact: DROP_CONTACT, follow: DROP_FOLLOW, base: POSE_READY, prepS: 0.12, hitS: 0.105, totalS: 0.45 },
  lunge: { prep: LUNGE_PREP, contact: LUNGE_CONTACT, follow: LUNGE_FOLLOW, base: POSE_READY, prepS: 0.115, hitS: 0.105, totalS: 0.50 },
  drive: { prep: DRIVE_PREP, contact: DRIVE_CONTACT, follow: DRIVE_FOLLOW, base: POSE_READY, prepS: 0.085, hitS: 0.080, totalS: 0.38 },
  defense: { prep: DEFENSE_PREP, contact: DEFENSE_CONTACT, follow: DEFENSE_FOLLOW, base: POSE_DEFENSE, prepS: 0.080, hitS: 0.080, totalS: 0.36 },
  backhand: { prep: BACKHAND_PREP, contact: BACKHAND_CONTACT, follow: BACKHAND_FOLLOW, base: POSE_READY, prepS: 0.11, hitS: 0.095, totalS: 0.46 },
  serve: { prep: POSE_SERVE, contact: SERVE_CONTACT, follow: SERVE_FOLLOW, base: POSE_READY, prepS: 0.10, hitS: 0.10, totalS: 0.44 },
};

// Evaluate smooth 3-phase badminton swing (Prep -> Explosive Whip/Contact -> Follow-Through & Smooth Recovery)
function evaluateThreePhaseSwing(
  out,
  elapsed,
  { prep, contact, follow, base = POSE_READY, prepS = SWING_PREP_S, hitS = SWING_HIT_S, totalS = SWING_TOTAL_S },
  trailScale = 1,
) {
  const t1 = prepS;
  const t2 = prepS + hitS;
  const recov = Math.max(0.14, totalS - t2);
  const tFollowPeak = t2 + recov * 0.38;

  if (elapsed < t1) {
    // Phase 1: Preparation (easeInOutQuad) — open elbow & racket back, coil Spine
    const u = easeInOutQuad(clamp(elapsed / Math.max(0.01, t1), 0, 1));
    lerpPoseInto(out, base, prep, u);
  } else if (elapsed < t2) {
    // Phase 2: Whip & Contact (easeOutCubic) — fast explosive forward swing + wrist snap!
    const u = easeOutCubic(clamp((elapsed - t1) / Math.max(0.01, hitS), 0, 1));
    lerpPoseInto(out, prep, contact, u);
  } else if (elapsed < tFollowPeak) {
    // Phase 3a: Inertia Follow-Through Arc (easeOutCubic)
    const u = easeOutCubic(clamp((elapsed - t2) / Math.max(0.01, tFollowPeak - t2), 0, 1));
    lerpPoseInto(out, contact, follow, u);
  } else {
    // Phase 3b: Smooth Recovery back into Base Stance (easeInOutQuad)
    const u = easeInOutQuad(clamp((elapsed - tFollowPeak) / Math.max(0.01, totalS - tFollowPeak), 0, 1));
    lerpPoseInto(out, follow, base, u);
  }
  out.trail *= trailScale;
}

// ------------------------------------------------------------------ Unified PlayerRig Class

export class PlayerRig {
  constructor({
    name = '',
    color = '#10B981',
    shirtId = null,
    shirt = null,
    shirtAccent = null,
    shirtAccent2 = null,
    shirtBrand = 'basic',
    shirtKit = null,
    shirtPattern = null,
    shirtIsStarter = false,
    shortsId = null,
    shorts = null,
    shortsAccent = null,
    shortsIsStarter = true,
    shoe = null,
    shoeAccent = null,
    shoesIsStarter = true,
    racket = true,
    racketColor = '#1C1F24',
    racketAccent = null,
    racketBrand = 'basic',
    country = null,
    isBot = false,
    isUmpire = false,
    castShadow = true,
  } = {}) {
    this.root = new Group();
    this.name = name;
    this.color = color;
    this.country = country || null;
    this.withRacket = racket;
    this.isBot = isBot;
    this.isUmpire = isUmpire;
    this.castShadow = castShadow;
    this.breathPhase = Math.random() * Math.PI * 2;
    this.racketColor = racketColor || (isBot ? '#0A3D91' : '#14181F');
    this.racketAccent = racketAccent || (isBot ? '#38BDF8' : '#DC2626');
    this.racketBrand = racketBrand || 'basic';
    this.kitOpts = {
      isBot,
      isUmpire,
      shirtId,
      shirt,
      shirtAccent,
      shirtAccent2,
      shirtBrand,
      shirtKit,
      shirtPattern,
      shirtIsStarter,
      shortsId,
      shorts,
      shortsAccent,
      shortsIsStarter,
      shoe,
      shoeAccent,
      shoesIsStarter,
    };

    const sig = SIGNATURE_KITS[shirtKit || shirtPattern];
    this.trailColor = sig?.trailColor || this.racketAccent || '#FACC15';

    this.modelWrap = new Group();
    this.root.add(this.modelWrap);

    // Distinct crisp ground ring for Opponent/Bot (no yellow tint on body!)
    if (isBot) {
      const ringM = new MeshBasicMaterial({
        color: '#EF4444',
        transparent: true,
        opacity: 0.85,
        side: DoubleSide,
        depthWrite: false,
      });
      this.botRing = new Mesh(new RingGeometry(0.32, 0.40, 40), ringM);
      this.botRing.rotation.x = -Math.PI / 2;
      this.botRing.position.y = 0.015;
      this.root.add(this.botRing);
    }

    this.trail = racket ? new RacketTrail(this.trailColor) : null;
    if (this.trail) this.root.add(this.trail.mesh);

    this.model = null;
    this.bones = null;
    this.rest = null;
    this.rightGripFingers = [];
    this.vipCleanups = [];
    this.racketObj = null;
    this.baseY = 0.875;
    this.footSoleOffset = 0.02;
    this.groundY = 0;
    this.modelScale = 1.75;
    this.disposed = false;

    // Animation State Machine + 3-Phase Swing & Authentic Footwork Trackers
    this.state = isUmpire ? 'SEATED' : 'READY';
    this.clock = 0;
    this.hasContact = false;
    this.swingAnim = null; // { type: 'jumpSmash'|'smash'|'clear'|'drop'|'lunge'|'drive'|'defense'|'backhand'|'serve', elapsed, trailScale }
    this.lastSwT = Infinity;
    this.pose = clonePose(isUmpire ? POSE_SEATED : POSE_READY);
    this.isAirborne = false;
    this.wasAirborne = false;
    this.landingTimer = 0; // smooth right-foot-first cushioned landing after Jump Smash
    this.lastShuttleSeq = -1;
    this.splitStepTimer = 0; // crisp split-step hop triggered when opponent hits shuttle
    this.hopLiftY = 0; // vertical micro-hop offset for split-step & chasse bounce
    this.prevSpeed = 0;
    this.arrivalLunge = 0; // heel-first arrival lunge blend when braking at shuttle
    this.defenseBlend = 0; // reactive low defense crouch when facing opponent smash/drive
    this.trackYaw = 0;
    this.trackPitch = 0;

    this.tgt = {
      headYaw: 0,
      headUp: 0,
      lean: 0,
      pelvisH: WAIST,
      hand: new Vector3(),
      handL: new Vector3(),
      dir: new Vector3(1, 0, 0),
      footR: new Vector3(),
      footL: new Vector3(),
    };

    if (cachedTemplate) {
      this.attachFromTemplate(cachedTemplate);
    } else {
      loadPlayerModel()
        .then((tpl) => {
          if (!this.disposed) this.attachFromTemplate(tpl);
        })
        .catch(() => {});
    }
  }

  attachFromTemplate(tpl) {
    if (this.model || this.disposed) return;

    const clone = SkeletonUtils.clone(tpl.scene);
    clone.scale.setScalar(tpl.scale);
    clone.rotation.set(0, Math.PI / 2, 0);
    clone.position.set(0, tpl.baseY, 0);

    // Generate / retrieve exact dynamic kit texture (instant try-on for any shirt, shorts, or shoes!)
    const selectedMap = getDynamicKitTexture(tpl, this.kitOpts);
    const vipKey = !this.isUmpire
      ? (VIP_JERSEY_SPECS[this.kitOpts.shirtId]
          ? this.kitOpts.shirtId
          : VIP_JERSEY_SPECS[this.kitOpts.shirtKit]
            ? this.kitOpts.shirtKit
            : VIP_JERSEY_SPECS[this.kitOpts.shirtPattern]
              ? this.kitOpts.shirtPattern
              : null)
      : null;
    const vipShortsKey = !this.isUmpire && VIP_SHORTS_SPECS[this.kitOpts.shortsId] ? this.kitOpts.shortsId : null;
    const fallbackShortsColor = !this.isUmpire ? (this.kitOpts.shorts || '#111827') : null;

    // Build sublimated back name & jersey number texture printed directly into the back jersey fabric!
    let backNameTex = null;
    if (this.name && !this.isUmpire) {
      const sig = SIGNATURE_KITS[this.kitOpts.shirtKit || this.kitOpts.shirtPattern];
      const backColor = this.isBot
        ? (this.kitOpts.shirt || '#14357A')
        : (sig?.base || (this.kitOpts.shirtIsStarter ? '#F8FAFC' : this.kitOpts.shirt) || '#F8FAFC');
      const backAccent = this.isBot
        ? (this.kitOpts.shirtAccent || '#38BDF8')
        : (sig?.accent || this.kitOpts.shirtAccent || '#C8102E');
      backNameTex = getBackNamePrintTexture({
        name: this.name,
        shirtColor: backColor,
        accentColor: backAccent,
        brand: this.kitOpts.shirtBrand,
        isBot: this.isBot,
      });
    }

    clone.traverse((o) => {
      if (!o.isMesh) return;
      const cloneMat = (m) => {
        const cm = m.clone();
        cm.color.setHex(0xffffff); // NEVER tint/muddy skin or jersey!
        cm.emissive?.setHex(0x000000);
        cm.emissiveIntensity = 0;
        cm.metalness = 0.0;
        cm.roughness = 0.75;
        if (selectedMap) cm.map = selectedMap;
        if (cm.map) registerTexture(cm.map);
        const flagCountry = !this.isUmpire ? (this.country || 'VIE') : null;
        if (vipKey || vipShortsKey || fallbackShortsColor || flagCountry || backNameTex) {
          const cleanup = applyVipPlanarShader(cm, tpl, vipKey, vipShortsKey, flagCountry, backNameTex, fallbackShortsColor);
          if (cleanup) this.vipCleanups.push(cleanup);
        }
        return cm;
      };
      o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
      o.castShadow = this.castShadow;
      o.receiveShadow = true;
      o.frustumCulled = false;
    });

    this.modelWrap.add(clone);
    this.model = clone;
    this.baseY = tpl.baseY;
    this.footSoleOffset = tpl.footSoleOffset;
    this.modelScale = tpl.scale;

    const { bones, rest } = bindSkeletonData(clone);
    this.bones = bones;
    this.rest = rest;
    this.rightGripFingers = this.withRacket && !this.isUmpire ? computeRightGripQuaternions(bones, rest) : [];

    // Attach 3D badminton racket via a scale-invariant `racketSocket` computed directly from finger bone positions
    // (mixamorigRightHandMiddle1 or fallback mixamorigRightHandIndex1) so it works identically regardless of FBX cm/m units:
    // - 92% along wrist -> knuckle vector puts the grip center right inside the middle of the closed palm (clear of wrist/wristband).
    // - +25% of palm length inward (+Z inner-palm curl side) nests the white grip snugly inside the curled fingers.
    // - In-palm rotation (0, 0, -1.22) runs the shaft cleanly across the fist without ever piercing the wrist or back of hand.
    if (this.withRacket && bones.rightHand) {
      const racketSocket = new Group();
      racketSocket.name = 'racketSocket';

      // Derive true bone world scale so racket stays exact real-world size even on cm-scaled FBX rigs
      clone.updateMatrixWorld(true);
      bones.rightHand.getWorldScale(vTmp);
      const handWorldScale = Math.max(1e-4, (vTmp.x + vTmp.y + vTmp.z) / 3);
      racketSocket.scale.setScalar(1 / handWorldScale);

      const fingerBase = bones.rightHandMiddle1 || bones.rightHandIndex1;
      if (fingerBase && fingerBase.position.lengthSq() > 1e-8) {
        const palmVec = fingerBase.position.clone();
        const palmLen = palmVec.length();
        // Measured exact center of the curled-fist cavity in mixamorigRightHand local space:
        // ~108% along wrist -> knuckle vector (centered inside the curled Index1/2/3 finger loop, completely clear of wrist),
        // +9% along +X (thumb-side palm center) and flush inside the finger wrap (z ~ 0).
        racketSocket.position.copy(palmVec).multiplyScalar(1.08);
        racketSocket.position.x += palmLen * 0.09;
      } else {
        racketSocket.position.set(0.008, 0.094, 0.0);
      }

      // Center of white overgrip (y = 0) sits strictly at racketSocket origin;
      // shaft passes naturally through the closed-fist loop angled slightly upward-forward.
      racketSocket.rotation.set(0, 0, -1.22);
      this.racketObj = buildProRacket(this.racketColor, this.racketAccent, this.racketBrand);
      racketSocket.add(this.racketObj.group);
      bones.rightHand.add(racketSocket);
    }

    this.applyBones(1.0);
  }

  applyBones(alpha) {
    if (!this.bones || !this.rest || !this.model) return;
    const p = this.pose;

    for (const key of BONE_KEYS) {
      const bone = this.bones[key];
      const r = this.rest[key];
      if (!bone || !r) continue;
      const rot = p[key];
      eDelta.set(rot[0], rot[1], rot[2], 'YXZ');
      qDelta.setFromEuler(eDelta);
      qLocal.copy(r.localQ).multiply(r.worldQInv).multiply(qDelta).multiply(r.worldQ);
      if (alpha >= 0.999) bone.quaternion.copy(qLocal);
      else bone.quaternion.slerp(qLocal, alpha);
    }

    // Lock right-hand fingers into a firm closed-fist racket grip on every frame (Lobby, Shop, Versus & Match)
    if (this.rightGripFingers.length) {
      for (const f of this.rightGripFingers) {
        f.bone.quaternion.copy(f.qTargetLocal);
      }
    }

    // Auto-grounding: keep lowest foot/toe planted strictly on y = 0 (+ subtle split-step/chasse hopLiftY)
    if (!this.isAirborne && !this.isUmpire) {
      this.modelWrap.position.y = 0;
      this.model.position.y = this.baseY;
      this.modelWrap.updateMatrixWorld(true);
      let minFootY = Infinity;
      for (const fk of ['rightToeBase', 'leftToeBase', 'rightFoot', 'leftFoot']) {
        const fb = this.bones[fk];
        if (!fb) continue;
        fb.getWorldPosition(vTmp);
        this.root.worldToLocal(vTmp);
        if (vTmp.y < minFootY) minFootY = vTmp.y;
      }
      if (Number.isFinite(minFootY)) {
        const targetOffset = this.footSoleOffset - minFootY;
        this.groundY = alpha >= 0.999 ? targetOffset : MathUtils.lerp(this.groundY, targetOffset, Math.min(1, alpha * 1.4));
        this.modelWrap.position.y = this.groundY + (this.hopLiftY || 0);
      }
    } else if (this.isAirborne && !this.isUmpire) {
      // Smoothly neutralize groundY offset in mid-air so Jump Smash takeoff & touchdown never snap
      this.groundY = MathUtils.lerp(this.groundY, 0, Math.min(1, alpha * 0.9));
      this.modelWrap.position.y = this.groundY;
    } else if (this.isUmpire) {
      this.modelWrap.position.y = -0.35;
    }

    if (this.trail && this.racketObj?.tipInner) {
      this.root.updateMatrixWorld(true);
      this.racketObj.tipInner.getWorldPosition(vTmp);
      this.racketObj.tipOuter.getWorldPosition(vTmp2);
      this.root.worldToLocal(vTmp);
      this.root.worldToLocal(vTmp2);
      this.trail.push(vTmp, vTmp2, p.trail || 0);
    }
  }

  blend(dt) {
    if (this.isUmpire) {
      this.clock += dt || 0.016;
      const breath = Math.sin(this.clock * 1.9 + this.breathPhase);
      this.pose = clonePose(POSE_SEATED);
      this.pose.spine1[2] -= breath * 0.014;
      this.pose.head[1] = clamp(this.tgt.headYaw || 0, -0.85, 0.85);
      this.pose.head[2] = clamp(this.tgt.headUp || 0, -0.4, 0.5);

      const pd = this.tgt.pointDir || 0;
      const sig = this.tgt.officialSignal || 'none';
      if (pd < -0.5) {
        // Main Umpire: point right arm cleanly toward near-court player (-X)
        this.pose.rightShoulder = [-0.08, 0.14, 0.08];
        this.pose.rightArm = [-1.08, -0.12, 1.32];
        this.pose.rightForeArm = [0, 0.06, 0.12];
        this.pose.spine2 = [0, -0.12, 0.04];
      } else if (pd > 0.5) {
        // Main Umpire: point left arm cleanly toward far-court opponent (+X)
        this.pose.leftShoulder = [0.08, -0.14, 0.08];
        this.pose.leftArm = [1.08, 0.12, 1.32];
        this.pose.leftForeArm = [0, -0.06, 0.12];
        this.pose.spine2 = [0, 0.12, 0.04];
      } else if (sig === 'out') {
        // Line Judge BWF OUT call: stretch both arms out wide horizontally
        this.pose.rightShoulder = [-0.08, 0.06, 0.08];
        this.pose.rightArm = [-1.18, -0.12, 1.24];
        this.pose.rightForeArm = [0, 0.04, 0.1];
        this.pose.leftShoulder = [0.08, -0.06, 0.08];
        this.pose.leftArm = [1.18, 0.12, 1.24];
        this.pose.leftForeArm = [0, -0.04, 0.1];
        this.pose.spine2 = [0, 0, 0.05];
      } else if (sig === 'in') {
        // Line Judge BWF IN call: lean slightly forward and point right arm clearly down at the line
        this.pose.spine = [0, 0, -0.14];
        this.pose.spine2 = [0, -0.06, -0.1];
        this.pose.rightShoulder = [-0.05, 0.12, -0.04];
        this.pose.rightArm = [-0.14, 0.12, 0.85];
        this.pose.rightForeArm = [0, 0.08, 0.12];
        this.pose.head[2] = -0.25;
      } else if (sig === 'flip') {
        // Scorekeeper reaching forward & upward over desk to flip the manual scoreboard card
        const ph = clamp(this.tgt.flipPhase || 0, 0, 1);
        const reach = Math.sin(ph * Math.PI);
        const lift = Math.sin(clamp((ph - 0.15) / 0.85, 0, 1) * Math.PI);
        const useLeft = (this.tgt.flipSide || 0) === 1;
        this.pose.spine = [0, useLeft ? 0.08 : -0.08, -0.1 * reach];
        this.pose.head[2] = -0.22 * reach;
        if (useLeft) {
          this.pose.leftShoulder = [0.05, -0.12 * reach, 0.06 * lift];
          this.pose.leftArm = [-0.08 * reach, -0.22 * reach, 0.52 + 0.72 * reach + 0.35 * lift];
          this.pose.leftForeArm = [0, -0.18 * reach, 0.75 - 0.42 * reach];
        } else {
          this.pose.rightShoulder = [-0.05, 0.12 * reach, 0.06 * lift];
          this.pose.rightArm = [0.08 * reach, 0.22 * reach, 0.52 + 0.72 * reach + 0.35 * lift];
          this.pose.rightForeArm = [0, 0.18 * reach, 0.75 - 0.42 * reach];
        }
      }
    }
    this._lastDt = dt || 0.016;
  }

  apply(dt = this._lastDt || 0.016, fast = false) {
    this.applyBones(damp(dt, fast ? 28 : 14));
  }

  // Exact world-space shuttlecock position & orientation locked directly to the left-hand bone
  // during serve preparation (fingers pinch upper feather skirt, cork hangs slightly downward toward racket).
  getLeftHandShuttleTransform(outPos, outQuat, shuttleScale = 1.8) {
    const bone = this.bones?.leftHandIndex1 || this.bones?.leftHand;
    if (!bone || !this.model) return false;
    this.root.updateMatrixWorld(true);
    bone.getWorldPosition(outPos);
    bone.getWorldQuaternion(qHandWorld);

    // Small local bone offset so the pinch point sits right between thumb & index fingertip
    const isIndex = bone === this.bones.leftHandIndex1;
    vHandOff.set(0, isIndex ? 0.006 : 0.108, 0.004).multiplyScalar(this.modelScale).applyQuaternion(qHandWorld);
    outPos.add(vHandOff);

    // Shuttle orientation follows left hand bone directly, calibrated so feathers point up/forward & cork tilts slightly down
    outQuat.copy(qHandWorld).multiply(Q_HAND_TO_SHUTTLE);

    // Offset shuttle origin (cork) below fingertips along -featherUp so fingertips grip the feather skirt (local y ~ 0.050)
    vShUp.set(0, 1, 0).applyQuaternion(outQuat);
    outPos.addScaledVector(vShUp, -0.050 * shuttleScale);
    return true;
  }

  // Map engine shot classification + context into one of the 8 authentic badminton techniques
  classifySwingType(sw, sh, shActive, slz, air) {
    if (sw.serve) return 'serve';
    const shot = sw.shot;
    const isBackhand = shActive && slz < -0.22 && shot !== 'jumpSmash' && shot !== 'smash' && shot !== 'clear' && shot !== 'attackClear';

    if (shot === 'jumpSmash' || ((air || sw.airborne) && (shot === 'smash' || sw.attack || sw.kind === 'power'))) {
      return 'jumpSmash';
    }
    if (shot === 'smash' || shot === 'kill') return 'smash';
    if (shot === 'drop' || shot === 'slice') return 'drop';
    if (shot === 'drive') return isBackhand && slz < -0.35 ? 'backhand' : 'drive';
    if (shot === 'block') return 'defense';
    if (shot === 'lift' || shot === 'net') return isBackhand && slz < -0.32 ? 'backhand' : 'lunge';
    if (shot === 'clear' || shot === 'attackClear') return 'clear';

    // Fallback when shot hasn't been predicted (e.g. legacy replay/remote packet)
    const under = sw.style === 'under';
    const isPower = sw.kind === 'power' || sw.attack;
    if (isBackhand && (!under || slz < -0.28)) return 'backhand';
    if (under) return sw.kind === 'soft' && shActive && Math.abs(sh.x) > 2.3 ? 'defense' : 'lunge';
    if (sw.kind === 'soft') return 'drop';
    return isPower ? (air ? 'jumpSmash' : 'smash') : 'clear';
  }

  // ---- Real-Time Badminton Match Animation State Machine (8 Techniques + Split-Step + Chasse Footwork) ----
  updateMatchPose(p, sh, engine, isFrame, dt, time) {
    this.clock += dt;
    const dir = p.dir;
    this.root.position.set(p.x, p.y, p.z ?? 0);
    this.root.rotation.y = dir > 0 ? 0 : Math.PI;

    const lvx = p.vx * dir;
    const lvz = (p.vz || 0) * dir;
    const speed = Math.hypot(lvx, lvz);
    const air = p.y > 0.03;
    this.isAirborne = air;

    // Detect Jump Smash touchdown -> smooth 260ms right-foot-first cushioned landing recovery (zero freeze!)
    if (this.wasAirborne && !air) {
      this.landingTimer = 0.26;
    }
    this.wasAirborne = air;
    if (this.landingTimer > 0) this.landingTimer = Math.max(0, this.landingTimer - dt);

    const shActive = sh.active || engine.phase === 'serve';
    const slx = (sh.x - p.x) * dir;
    const slz = ((sh.z ?? 0) - (p.z ?? 0)) * dir;
    const sly = sh.y - p.y;
    const distToShuttle = Math.hypot(slx, slz);
    const sw = p.swing;
    const srvSlot = engine.score.serverSlot ?? engine.score.server;
    const rcvSlot = engine.score.receiverSlot ?? (1 - engine.score.server);
    const serving = !isFrame && engine.phase === 'serve' && srvSlot === p.idx && !sw;
    const receiving = !isFrame && engine.phase === 'serve' && rcvSlot === p.idx;

    const oppHitComing =
      sh.active &&
      !sh.landed &&
      sh.lastHitter != null &&
      teamOf(sh.lastHitter) !== p.team;

    // Trigger authentic Split-Step micro-hop (240ms) right when the opponent contacts the shuttle!
    const seq = sh.seq ?? -1;
    if (seq !== this.lastShuttleSeq) {
      if (this.lastShuttleSeq !== -1 && oppHitComing && !air && !serving) {
        this.splitStepTimer = 0.24;
      }
      this.lastShuttleSeq = seq;
    }
    if (this.splitStepTimer > 0) this.splitStepTimer = Math.max(0, this.splitStepTimer - dt);

    // Reactive Defense Stance: smoothly drop into low wide defense crouch when opponent smashes or drives!
    const fastAttackIncoming =
      oppHitComing &&
      (sh.shot === 'smash' || sh.shot === 'jumpSmash' || sh.shot === 'kill' || sh.shot === 'drive') &&
      !air;
    const defTarget = fastAttackIncoming ? 1 : 0;
    this.defenseBlend = MathUtils.lerp(this.defenseBlend, defTarget, damp(dt, fastAttackIncoming ? 16 : 8));

    // Arrival Heel-First Lunge detector: braking near incoming shuttle triggers a right-leg lunge arrival
    const deceleratingNearShuttle =
      !air &&
      !serving &&
      oppHitComing &&
      distToShuttle < 2.35 &&
      sly < 1.55 &&
      this.prevSpeed > 1.75 &&
      speed < this.prevSpeed - 0.15;
    if (deceleratingNearShuttle) {
      this.arrivalLunge = Math.min(1, this.arrivalLunge + 0.55);
    } else {
      this.arrivalLunge = Math.max(0, this.arrivalLunge - dt * 3.4);
    }
    this.prevSpeed = speed;

    const breath = Math.sin(this.clock * 2.5);
    const bounce = speed < 0.3 && !air && !sw && !this.swingAnim && this.splitStepTimer <= 0 ? Math.abs(Math.sin(this.clock * 3.4)) : 0;
    this.hopLiftY = 0;

    // Detect start of a new swing (and refine mid-swing if tryContact locks in the final shot type)
    if (sw) {
      const isNewSwing = !this.swingAnim || sw.t < this.lastSwT - 0.02;
      const mappedType = this.classifySwingType(sw, sh, shActive, slz, air);
      const trailForType =
        mappedType === 'jumpSmash' || mappedType === 'smash'
          ? 1.0
          : mappedType === 'drive' || mappedType === 'backhand'
            ? 0.82
            : mappedType === 'clear'
              ? 0.65
              : mappedType === 'lunge'
                ? 0.50
                : mappedType === 'drop'
                  ? 0.24
                  : 0.35;

      if (isNewSwing) {
        const spec = SWING_SPECS[mappedType] || SWING_SPECS.clear;
        // Offset elapsed if online remote hit arrives already at sweet-spot contact
        const startElapsed = sw.t > 0.06 ? spec.prepS : 0;
        this.swingAnim = {
          type: mappedType,
          elapsed: startElapsed,
          trailScale: trailForType,
        };
      } else if (this.swingAnim && sw.shot && this.swingAnim.type !== mappedType && this.swingAnim.elapsed < 0.22) {
        // Seamless mid-swing lock-in (e.g., Smash prep seamlessly branching into deceptive Drop Shot contact!)
        this.swingAnim.type = mappedType;
        this.swingAnim.trailScale = trailForType;
      }
      this.lastSwT = sw.t;
    } else {
      this.lastSwT = Infinity;
    }

    // 1. Base Stance: READY STANCE smoothly blended with LOW DEFENSE STANCE when facing fast attacks
    if (this.defenseBlend > 0.01) {
      lerpPoseInto(this.pose, POSE_READY, POSE_DEFENSE, this.defenseBlend);
    } else {
      lerpPoseInto(this.pose, POSE_READY, POSE_READY, 1);
    }
    this.state = speed > 0.35 ? 'RUN' : this.defenseBlend > 0.45 ? 'DEFENSE' : 'READY';

    this.pose.spine1[2] -= breath * 0.02;
    this.pose.rightArm[2] += breath * 0.024;
    this.pose.leftArm[2] += breath * 0.018;
    this.pose.rightUpLeg[2] += bounce * 0.05;
    this.pose.rightLeg[2] -= bounce * 0.10;
    this.pose.leftUpLeg[2] += bounce * 0.05;
    this.pose.leftLeg[2] -= bounce * 0.10;

    if (receiving) {
      this.pose.spine[2] -= 0.09;
      this.pose.rightArm[2] += 0.16;
      this.pose.rightUpLeg[2] += 0.14;
      this.pose.rightLeg[2] -= 0.24;
      this.pose.leftUpLeg[2] += 0.14;
      this.pose.leftLeg[2] -= 0.24;
    }

    // 2. Drive Active 3-Phase Technique Swing (Jump Smash, Smash, Clear, Drop, Net Lift, Drive, Defense Block, Backhand, Serve)
    let isSwinging = false;
    let activeSpec = null;
    if (this.swingAnim) {
      isSwinging = true;
      this.swingAnim.elapsed += dt;
      const { type, elapsed, trailScale } = this.swingAnim;
      activeSpec = SWING_SPECS[type] || SWING_SPECS.clear;
      this.state = type.toUpperCase();
      evaluateThreePhaseSwing(this.pose, elapsed, activeSpec, trailScale);

      // Authentic round-the-head Forehand tilt when an overhead Smash/Clear/Drop contacts a shuttle slightly to the left (-Z):
      // Keeps 100% Forehand overhead snap instead of twisting into a backhand smash!
      if ((type === 'jumpSmash' || type === 'smash' || type === 'clear' || type === 'drop') && shActive && slz < -0.08) {
        const rth = clamp((-slz - 0.08) / 0.85, 0, 1) * Math.sin(clamp(elapsed / activeSpec.totalS, 0, 1) * Math.PI);
        this.pose.spine[0] -= rth * 0.18;
        this.pose.spine1[0] -= rth * 0.14;
        this.pose.hips[1] += rth * 0.10;
      }

      if (elapsed >= activeSpec.totalS && !sw) {
        this.swingAnim = null;
        isSwinging = false;
      }
    } else if (serving) {
      this.state = 'SERVE';
      lerpPoseInto(this.pose, POSE_SERVE, POSE_SERVE, 1);
      this.pose.spine1[2] -= breath * 0.015;
      this.pose.leftArm[2] += breath * 0.015;
      this.pose.rightArm[2] += breath * 0.015;
    } else if (p.celebrate > 0) {
      this.state = 'CELEBRATE';
      lerpPoseInto(this.pose, POSE_CELEBRATE, POSE_CELEBRATE, 1);
      this.pose.leftForeArm[2] += Math.abs(Math.sin(time * 11)) * 0.35;
    } else if (p.slump > 0) {
      this.state = 'SLUMP';
      lerpPoseInto(this.pose, POSE_SLUMP, POSE_SLUMP, 1);
    }

    // 3. Split-Step Micro-Hop & Spring-Load (triggered on opponent shuttle contact!)
    if (this.splitStepTimer > 0 && !air && !serving && !isSwinging && !(p.celebrate > 0) && !(p.slump > 0)) {
      const elapsed = 0.24 - this.splitStepTimer;
      if (elapsed < 0.09) {
        // Phase A (0–90ms): crisp vertical micro-hop widening feet
        const u = Math.sin((elapsed / 0.09) * Math.PI);
        this.hopLiftY = Math.max(this.hopLiftY, u * 0.055);
        this.pose.rightUpLeg[0] -= u * 0.14;
        this.pose.leftUpLeg[0] += u * 0.14;
        this.pose.rightLeg[2] += u * 0.18;
        this.pose.leftLeg[2] += u * 0.18;
      } else {
        // Phase B (90–240ms): elastic low knee compression ready to explode toward shuttle
        const u = Math.sin(((elapsed - 0.09) / 0.15) * Math.PI);
        this.pose.rightUpLeg[0] -= u * 0.16;
        this.pose.leftUpLeg[0] += u * 0.16;
        this.pose.rightUpLeg[2] += u * 0.22;
        this.pose.rightLeg[2] -= u * 0.40;
        this.pose.rightFoot[2] += u * 0.16;
        this.pose.leftUpLeg[2] += u * 0.22;
        this.pose.leftLeg[2] -= u * 0.40;
        this.pose.leftFoot[2] += u * 0.16;
        this.pose.spine[2] -= u * 0.09;
      }
    }

    // 4. Authentic Badminton Footwork: Chasse / Sidestep & Crossover for lateral/diagonal movement,
    // low athletic court stride for forward/backward movement (never upright jogging!)
    const inDeepLunge = this.swingAnim?.type === 'lunge';
    if (!serving && !air && speed > 0.25 && !inDeepLunge && !(p.celebrate > 0) && !(p.slump > 0)) {
      const moveBlend = clamp((speed - 0.25) / 2.0, 0, 1);
      const latRatio = Math.abs(lvz) / Math.max(0.01, speed);
      const latDir = Math.sign(lvz) || 1;
      const phi = (p.run || 0) * 1.95;
      const s1 = Math.sin(phi);
      const c1 = Math.cos(phi);

      if (latRatio > 0.42) {
        // CHASSE / SIDESTEP (+ subtle crossover at high lateral sprint)
        const chasseMix = clamp((latRatio - 0.42) / 0.35, 0, 1) * moveBlend;
        const open = (0.5 + 0.5 * s1) * chasseMix; // 0 = feet gather, 1 = wide athletic sidestep
        const cross = speed > 3.6 && latRatio > 0.65 ? clamp((speed - 3.6) / 1.5, 0, 1) * chasseMix : 0;

        // Rhythmic lateral leg abduction/adduction
        this.pose.rightUpLeg[0] -= (0.14 + open * 0.30) * chasseMix;
        this.pose.leftUpLeg[0] += (0.14 + open * 0.30) * chasseMix;
        this.pose.rightUpLeg[2] += (0.16 + c1 * 0.24 * cross) * chasseMix;
        this.pose.leftUpLeg[2] += (0.16 - c1 * 0.24 * cross) * chasseMix;
        this.pose.rightLeg[2] -= (0.20 + Math.max(0, c1) * 0.34) * chasseMix;
        this.pose.leftLeg[2] -= (0.20 + Math.max(0, -c1) * 0.34) * chasseMix;

        // Subtle chasse spring bounce (light on the balls of the feet)
        this.hopLiftY = Math.max(this.hopLiftY, Math.abs(c1) * 0.028 * chasseMix);

        // Lean smoothly into lateral movement while keeping shoulders oriented toward court
        this.pose.spine[0] += latDir * 0.14 * chasseMix;
        this.pose.spine[2] -= clamp(lvx * 0.045, -0.10, 0.16);
        if (!isSwinging) {
          // Non-racket arm balances laterally; racket stays poised up in front
          this.pose.leftArm[0] += (0.18 + open * 0.16) * chasseMix;
          this.pose.leftArm[2] -= 0.12 * chasseMix;
          this.pose.hips[1] += latDir * (0.12 + 0.14 * cross * s1) * chasseMix;
        }
      } else {
        // LOW ATHLETIC COURT STRIDE (forward/backward quick steps with low CoG)
        const stride = 0.50 * moveBlend;
        this.pose.rightUpLeg[2] += s1 * stride;
        this.pose.rightLeg[2] -= (0.12 + Math.max(0, c1) * 0.56) * moveBlend;
        // Heel-lead slightly on forward foot plant
        this.pose.rightFoot[2] += (s1 > 0 ? 0.18 * s1 : -0.22 * -s1) * moveBlend;

        this.pose.leftUpLeg[2] -= s1 * stride;
        this.pose.leftLeg[2] -= (0.12 + Math.max(0, -c1) * 0.56) * moveBlend;
        this.pose.leftFoot[2] += (s1 < 0 ? 0.18 * -s1 : -0.22 * s1) * moveBlend;

        this.pose.spine[2] -= clamp(lvx * 0.055, -0.14, 0.22);
        this.pose.spine[0] += clamp(lvz * 0.045, -0.14, 0.14);
        if (!isSwinging) {
          this.pose.leftArm[2] -= s1 * 0.24 * moveBlend;
          this.pose.hips[1] += s1 * 0.08 * moveBlend;
        }
      }
    }

    // 5. Arrival Heel-First Lunge Blend (braking cleanly onto right heel at shuttle arrival!)
    if (this.arrivalLunge > 0.04 && !air && !serving && !inDeepLunge && !(p.celebrate > 0)) {
      const lu = easeOutCubic(this.arrivalLunge) * (isSwinging ? 0.45 : 0.85);
      this.pose.rightUpLeg[2] = MathUtils.lerp(this.pose.rightUpLeg[2], 1.06, lu);
      this.pose.rightLeg[2] = MathUtils.lerp(this.pose.rightLeg[2], -1.20, lu);
      // Heel strikes court first (dorsiflexed toe up), then rolls flat as lunge settles
      const heelLead = this.arrivalLunge > 0.55 ? 0.34 : 0.14;
      this.pose.rightFoot[2] = MathUtils.lerp(this.pose.rightFoot[2], heelLead, lu);
      this.pose.leftUpLeg[2] = MathUtils.lerp(this.pose.leftUpLeg[2], -0.46, lu);
      this.pose.leftLeg[2] = MathUtils.lerp(this.pose.leftLeg[2], -0.28, lu);
      this.pose.leftFoot[2] = MathUtils.lerp(this.pose.leftFoot[2], -0.48, lu);
      this.pose.hips[2] -= 0.14 * lu;
      this.pose.spine[2] -= 0.12 * lu;
      if (!isSwinging) {
        this.pose.leftArm[2] = MathUtils.lerp(this.pose.leftArm[2], -0.58, lu);
      }
    }

    // 6. Airborne Jump Smash Physics Sync (keeps legs tucked in bow arch on rise, scissor-kicks at apex,
    // and extends right leg forward to land first on descent!)
    if (air) {
      const isJumpSmash = this.swingAnim?.type === 'jumpSmash' || this.swingAnim?.type === 'smash';
      if (!isJumpSmash) {
        // Pure jump before swinging: athletic mid-air bow arch & tucked knees waiting to smash
        const rising = (p.vy || 0) > 0;
        const arch = rising ? 1.0 : 0.45;
        this.pose.spine[2] += 0.09 * arch;
        this.pose.spine1[2] += 0.08 * arch;
        this.pose.leftArm[2] = MathUtils.lerp(this.pose.leftArm[2], 1.85, 0.55);
        this.pose.rightUpLeg[2] = rising ? -0.34 : 0.36;
        this.pose.rightLeg[2] = rising ? -1.10 : -0.62;
        this.pose.rightFoot[2] = rising ? -0.42 : 0.08;
        this.pose.leftUpLeg[2] = rising ? 0.24 : -0.26;
        this.pose.leftLeg[2] = rising ? -0.96 : -0.58;
        this.pose.leftFoot[2] = -0.38;
      } else {
        // Sync Jump Smash legs smoothly with both swing timing AND vertical velocity (vy < 0 = extend right foot to land first!)
        const descend = clamp(-(p.vy || 0) / 3.8, 0, 1);
        if (descend > 0.2) {
          const d = (descend - 0.2) / 0.8;
          this.pose.rightUpLeg[2] = MathUtils.lerp(this.pose.rightUpLeg[2], 0.50, d * 0.65);
          this.pose.rightLeg[2] = MathUtils.lerp(this.pose.rightLeg[2], -0.48, d * 0.65);
          this.pose.rightFoot[2] = MathUtils.lerp(this.pose.rightFoot[2], 0.14, d * 0.65);
          this.pose.leftUpLeg[2] = MathUtils.lerp(this.pose.leftUpLeg[2], -0.22, d * 0.65);
        }
      }
    }

    // 7. Smooth Right-Foot-First Landing Absorber (260ms elastic knee bend + slight forward lean -> ready recovery)
    if (this.landingTimer > 0 && !air && !(p.celebrate > 0)) {
      const landU = Math.sin((this.landingTimer / 0.26) * Math.PI);
      this.pose.hips[2] -= 0.12 * landU;
      this.pose.spine[2] -= 0.14 * landU;
      this.pose.rightUpLeg[2] += 0.32 * landU; // right foot absorbs forward landing
      this.pose.rightLeg[2] -= 0.44 * landU;
      this.pose.rightFoot[2] += 0.14 * landU;
      this.pose.leftUpLeg[2] -= 0.08 * landU;
      this.pose.leftLeg[2] -= 0.32 * landU;
    }

    // 8. Continuous Head & Upper-Torso Tracking toward Shuttle Trajectory
    if (shActive && !serving && !(p.celebrate > 0) && !(p.slump > 0)) {
      // Predict 80ms along shuttle flight so head & chest smoothly lead fast shots
      const leadX = slx + (sh.vx || 0) * dir * 0.08;
      const leadZ = slz + (sh.vz || 0) * dir * 0.08;
      const leadY = sly + (sh.vy || 0) * 0.06;
      const desiredYaw = clamp(-Math.atan2(leadZ, Math.max(0.45, leadX)), -0.82, 0.82);
      const desiredPitch = clamp(Math.atan2(leadY - 1.56, Math.max(0.45, Math.hypot(leadX, leadZ))) * 0.72, -0.38, 0.62);
      const tk = damp(dt, 14);
      this.trackYaw = MathUtils.lerp(this.trackYaw, desiredYaw, tk);
      this.trackPitch = MathUtils.lerp(this.trackPitch, desiredPitch, tk);

      this.pose.head[1] = MathUtils.lerp(this.pose.head[1], this.trackYaw * 0.72, isSwinging ? 0.48 : 0.78);
      this.pose.head[2] = MathUtils.lerp(this.pose.head[2], this.trackPitch, isSwinging ? 0.52 : 0.78);
      if (!isSwinging) {
        this.pose.spine2[1] += this.trackYaw * 0.18;
        this.pose.hips[1] += this.trackYaw * 0.22;
      }
    }

    // Responsive damping: ultra-crisp during Phase 2 whip/contact, buttery smooth during prep, landing, and footwork
    const prepEnd = activeSpec ? activeSpec.prepS : SWING_PREP_S;
    const hitEnd = activeSpec ? activeSpec.prepS + activeSpec.hitS : SWING_PREP_S + SWING_HIT_S;
    const inWhip = this.swingAnim && this.swingAnim.elapsed >= prepEnd && this.swingAnim.elapsed < hitEnd;
    const alpha = damp(dt, inWhip ? 38 : isSwinging ? 24 : this.splitStepTimer > 0 ? 22 : 16);
    this.applyBones(alpha);
  }

  dispose() {
    this.disposed = true;
    for (const fn of this.vipCleanups) fn();
    this.vipCleanups.length = 0;
    if (this.nameplate?.material?.map) {
      trackedTextures.delete(this.nameplate.material.map);
      this.nameplate.material.map.dispose();
    }
    this.root.traverse((o) => {
      if (o.isMesh && !o.isSkinnedMesh && o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose();
      }
    });
  }
}

export { PlayerRig as Athlete };

// ------------------------------------------------------------------ Lobby / Shop / Versus Preview Pose

export function stagePose(a, t, dt, pose = 'ready') {
  if (!a || !a.pose) return;
  a.isAirborne = false;
  a.hopLiftY = 0;
  const breath = Math.sin(t * 2.1);
  const bounce = Math.abs(Math.sin(t * 2.8));

  if (pose === 'smash' || pose === 'jumpSmash') {
    const cycle = t % 1.45;
    const spec = SWING_SPECS.jumpSmash;
    if (cycle < spec.totalS) {
      // Simulate smooth parabolic jump arc during shop/preview Jump Smash showcase
      const jumpPhase = clamp(cycle / (spec.prepS + spec.hitS + 0.14), 0, 1);
      a.hopLiftY = Math.sin(jumpPhase * Math.PI) * 0.34;
      evaluateThreePhaseSwing(a.pose, cycle, spec, 1.0);
    } else {
      lerpPoseInto(a.pose, POSE_READY, POSE_READY, 1);
    }
    a.applyBones(damp(dt, 26));
    return;
  }

  if (pose === 'lunge' || pose === 'netLift') {
    const cycle = t % 1.5;
    const spec = SWING_SPECS.lunge;
    if (cycle < spec.totalS) {
      evaluateThreePhaseSwing(a.pose, cycle, spec, 0.6);
    } else {
      lerpPoseInto(a.pose, LUNGE_CONTACT, LUNGE_CONTACT, 1);
      a.pose.spine1[2] -= breath * 0.02;
    }
    a.applyBones(damp(dt, 18));
    return;
  }

  if (pose === 'clear' || pose === 'drop' || pose === 'drive' || pose === 'defense' || pose === 'backhand') {
    const cycle = t % 1.4;
    const spec = SWING_SPECS[pose];
    if (cycle < spec.totalS) {
      evaluateThreePhaseSwing(a.pose, cycle, spec, pose === 'drop' ? 0.25 : 0.85);
    } else {
      lerpPoseInto(a.pose, spec.base, spec.base, 1);
    }
    a.applyBones(damp(dt, 24));
    return;
  }

  // Default Lobby & Shop: Hero Ready Stance with racket angled 35–42° to right (never covering face!)
  lerpPoseInto(a.pose, POSE_LOBBY, POSE_LOBBY, 1);
  a.pose.spine1[2] -= breath * 0.022;
  a.pose.rightArm[2] += breath * 0.024;
  a.pose.leftArm[2] += breath * 0.020;
  a.pose.head[1] += Math.sin(t * 0.75) * 0.14;
  a.pose.head[2] += Math.sin(t * 0.9) * 0.04;
  a.pose.rightUpLeg[2] += bounce * 0.045;
  a.pose.rightLeg[2] -= bounce * 0.09;
  a.pose.leftUpLeg[2] += bounce * 0.045;
  a.pose.leftLeg[2] -= bounce * 0.09;
  a.applyBones(damp(dt, 14));
}
