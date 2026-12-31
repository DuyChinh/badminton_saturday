import GameIcon from './GameIcon';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import AthleteStage from './AthleteStage';
import GearInspectModal from './GearInspectModal';
import { lookOf, SLOTS } from '../../game/gearUtil';

// In-game gear shop. Data comes from GET /api/game/shop; buying and equipping go through the
// onBuy / onEquip callbacks the page passes in. Brand marks and gear art are drawn here in SVG,
// no logo files are used.

const TABS = [
  { id: 'racket', label: 'Vợt', icon: 'shuttle' },
  { id: 'shoes', label: 'Giày', icon: 'shoe' },
  { id: 'shirt', label: 'Áo', icon: 'shirt' },
  { id: 'shorts', label: 'Quần', icon: 'shorts' },
];

const RARITY_META = {
  common: { key: 'common', label: 'Phổ biến' },
  rare: { key: 'rare', label: 'Hiếm' },
  epic: { key: 'epic', label: 'Sử thi' },
  legendary: { key: 'legendary', label: 'Huyền thoại' },
};

function rarityOf(item) {
  const p = Number(item?.price || 0);
  if (p <= 0) return RARITY_META.common;
  switch (item?.type) {
    case 'racket':
      if (p >= 1450) return RARITY_META.legendary;
      if (p >= 1150) return RARITY_META.epic;
      if (p >= 800) return RARITY_META.rare;
      return RARITY_META.common;
    case 'shoes':
      if (p >= 850) return RARITY_META.legendary;
      if (p >= 700) return RARITY_META.epic;
      if (p >= 400) return RARITY_META.rare;
      return RARITY_META.common;
    case 'shirt':
      if (p >= 420) return RARITY_META.legendary;
      if (p >= 340) return RARITY_META.epic;
      if (p >= 250) return RARITY_META.rare;
      return RARITY_META.common;
    case 'shorts':
      if (p >= 180) return RARITY_META.legendary;
      if (p >= 160) return RARITY_META.epic;
      if (p >= 120) return RARITY_META.rare;
      return RARITY_META.common;
    default:
      return RARITY_META.common;
  }
}

const BRANDS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'yonex', label: 'Yonex' },
  { id: 'lining', label: 'Li-Ning' },
  { id: 'victor', label: 'Victor' },
  { id: 'basic', label: 'Club' },
];

const STAT_LABEL = { power: 'Lực', control: 'Kiểm soát', speed: 'Tốc độ', endurance: 'Bền sức' };
const STAT_ORDER = ['power', 'control', 'speed', 'endurance'];
const DEFAULT_CAPS = { power: 4, control: 4, speed: 5, endurance: 18 };

const SPEC_ROWS = {
  racket: [
    ['weight', 'Trọng lượng'],
    ['balance', 'Điểm cân bằng'],
    ['flex', 'Độ cứng'],
    ['tension', 'Sức căng tối đa'],
    ['style', 'Lối chơi'],
  ],
  shoes: [
    ['weight', 'Trọng lượng'],
    ['cushion', 'Đệm'],
    ['sole', 'Đế'],
  ],
  shirt: [
    ['fabric', 'Chất liệu'],
    ['fit', 'Form'],
  ],
  shorts: [
    ['fabric', 'Chất liệu'],
    ['fit', 'Form'],
  ],
};

const SPEC_BARS = {
  racket: ['power', 'control', 'endurance'],
  shoes: ['speed', 'endurance'],
  shirt: ['endurance'],
  shorts: ['endurance'],
};

const STARTER = { racket: 'basic-racket', shoes: 'basic-shoes', shirt: 'basic-shirt', shirtAlt: 'starter-shirt-navy', shorts: 'basic-shorts' };

const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');

// ---------------------------------------------------------------------------
// Colour helpers

function parseHex(hex) {
  let h = String(hex || '#888888').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [136, 136, 136];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// amt > 0 mixes toward white, amt < 0 toward black.
function shade(hex, amt) {
  const target = amt > 0 ? 255 : 0;
  const t = Math.min(1, Math.abs(amt));
  const out = parseHex(hex).map((c) => Math.round(c + (target - c) * t));
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex) {
  const [r, g, b] = parseHex(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function useSvgId() {
  return `g${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

// ---------------------------------------------------------------------------
// Brand marks (redrawn wordmarks, not the real logo files)

export function BrandMark({ brand, size = 18 }) {
  const h = size;
  if (brand === 'yonex') {
    return (
      <svg width={(h * 74) / 20} height={h} viewBox="0 0 74 20" role="img" aria-label="Yonex" className="shop-brandmark">
        <rect x="0.5" y="0.5" width="73" height="19" rx="4" fill="#FFFFFF" />
        <path d="M5 15.5 L11 4.5 L14 4.5 L8 15.5 Z" fill="#1FA64A" />
        <text
          x="15"
          y="14.6"
          fill="#0B3D91"
          fontFamily="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="12.5"
          textLength="53"
          lengthAdjust="spacingAndGlyphs"
        >
          YONEX
        </text>
      </svg>
    );
  }
  if (brand === 'lining') {
    return (
      <svg width={(h * 82) / 20} height={h} viewBox="0 0 82 20" role="img" aria-label="Li-Ning" className="shop-brandmark">
        <rect x="0.5" y="0.5" width="81" height="19" rx="4" fill="#FFFFFF" />
        <path d="M4 15 C8 15 11 13 13 9.5 C14.5 7 16 5 19 4.4 C16.6 6.4 15.6 9 14.2 11.6 C12.6 14.6 9.4 16.2 4 15 Z" fill="#E60012" />
        <text
          x="21"
          y="14.4"
          fill="#E60012"
          fontFamily="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
          fontWeight="900"
          fontSize="11.5"
          textLength="56"
          lengthAdjust="spacingAndGlyphs"
        >
          LI-NING
        </text>
      </svg>
    );
  }
  if (brand === 'victor') {
    return (
      <svg width={(h * 78) / 20} height={h} viewBox="0 0 78 20" role="img" aria-label="Victor" className="shop-brandmark">
        <rect x="0.5" y="0.5" width="77" height="19" rx="4" fill="#0A2A6B" />
        <path d="M0.5 4.5 Q0.5 0.5 4.5 0.5 L13 0.5 L7 19.5 L4.5 19.5 Q0.5 19.5 0.5 15.5 Z" fill="#D7141A" />
        <rect x="0.5" y="0.5" width="77" height="19" rx="4" fill="none" stroke="rgba(255,255,255,0.25)" />
        <text
          x="15"
          y="14.4"
          fill="#FFFFFF"
          fontFamily="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
          fontWeight="900"
          fontSize="11.5"
          textLength="57"
          lengthAdjust="spacingAndGlyphs"
          letterSpacing="1"
        >
          VICTOR
        </text>
      </svg>
    );
  }
  return (
    <svg width={(h * 64) / 20} height={h} viewBox="0 0 64 20" role="img" aria-label="Club" className="shop-brandmark">
      <rect x="0.5" y="0.5" width="63" height="19" rx="4" fill="#064E3B" stroke="rgba(52,211,153,0.55)" />
      {/* Mini shuttlecock crest */}
      <path d="M8.5 5.2 L12.5 5.2 L11.4 11.4 L9.6 11.4 Z" fill="#34D399" />
      <circle cx="10.5" cy="13.2" r="2.1" fill="#FACC15" />
      <text
        x="17"
        y="14.2"
        fill="#ECFDF5"
        fontFamily="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
        fontWeight="900"
        fontSize="11"
        textLength="41"
        lengthAdjust="spacingAndGlyphs"
        letterSpacing="0.8"
      >
        CLUB
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Mini brand emblem drawn directly onto gear (jersey chest, racket strings, shoes, shorts)

function BrandEmblem({ brand, x = 0, y = 0, scale = 1, ink = '#FFFFFF', accent = null, withText = false, verticalStencil = false }) {
  if (brand === 'yonex') {
    const c1 = accent || ink;
    const rot = verticalStencil ? ' rotate(90)' : '';
    return (
      <g transform={`translate(${x} ${y}) scale(${scale})${rot}`}>
        {/* authentic Yonex YY emblem: two bottom circles + two flat-topped downward triangles */}
        <circle cx="-4.6" cy="1.3" r="1.75" fill={ink} />
        <path d="M-4.3 -3.2 L0.8 -3.2 L-1.75 1.8 Z" fill={ink} />
        <circle cx="1.0" cy="1.3" r="1.75" fill={c1} />
        <path d="M1.3 -3.2 L6.4 -3.2 L3.85 1.8 Z" fill={c1} />
        {withText && !verticalStencil && (
          <text x="0" y="7.5" textAnchor="middle" fill={ink} fontFamily="'Arial Black', Arial, sans-serif" fontWeight="900" fontStyle="italic" fontSize="3.4" letterSpacing="0.3">
            YONEX
          </text>
        )}
      </g>
    );
  }
  if (brand === 'lining') {
    return (
      <g transform={`translate(${x} ${y}) scale(${scale})`}>
        {/* stylized Li-Ning curved wing/swoosh */}
        <path
          d="M-7.5 2.4 C-3.2 2.6 -0.2 0.6 1.8 -3.2 C3.1 -5.5 4.8 -6.8 7.5 -7.2 C4.9 -5.1 3.7 -2.4 2.2 0.4 C0.4 3.7 -3.2 5.2 -7.5 2.4 Z"
          fill={ink}
        />
        <path
          d="M-5.2 4.6 C-1.4 4.4 2.2 2.6 5.6 -1.4 C3.6 2.8 0.2 5.6 -5.2 4.6 Z"
          fill={accent || ink}
          opacity="0.9"
        />
        {withText && (
          <text x="0" y="9.4" textAnchor="middle" fill={ink} fontFamily="'Arial Black', Arial, sans-serif" fontWeight="900" fontSize="3.1" letterSpacing="0.2">
            LI-NING
          </text>
        )}
      </g>
    );
  }
  if (brand === 'victor') {
    return (
      <g transform={`translate(${x} ${y}) scale(${scale})`}>
        {/* stylized Victor double-V wing crest */}
        <path d="M-7 -5.5 L-3.6 -5.5 L0 2.6 L3.6 -5.5 L7 -5.5 L1.5 5.4 L-1.5 5.4 Z" fill={ink} />
        <path d="M-3.1 -5.5 L0 0.8 L3.1 -5.5 L1.2 -5.5 L0 -2.6 L-1.2 -5.5 Z" fill={accent || ink} />
        {withText && (
          <text x="0" y="9.5" textAnchor="middle" fill={ink} fontFamily="'Arial Black', Arial, sans-serif" fontWeight="900" fontSize="3.2" letterSpacing="0.4">
            VICTOR
          </text>
        )}
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-6.5" y="-4" width="13" height="8" rx="2.2" fill="none" stroke={ink} strokeWidth="1.1" />
      <text x="0" y="1.6" textAnchor="middle" fill={ink} fontFamily="'Arial Black', Arial, sans-serif" fontWeight="900" fontSize="4.6">
        SDC
      </text>
    </g>
  );
}

// ---------------------------------------------------------------------------
// Gear illustrations

function RacketArt({ color, accent, brand, id }) {
  const light = shade(color, 0.35);
  const dark = shade(color, -0.35);
  const stringX = [];
  const stringY = [];
  for (let x = 45; x <= 75; x += 3) stringX.push(x);
  for (let y = 9; y <= 56; y += 3) stringY.push(y);
  const stencilColor = brand === 'lining' ? '#EF4444' : brand === 'yonex' ? '#FFFFFF' : brand === 'victor' ? '#F8FAFC' : accent;
  return (
    <>
      <defs>
        <linearGradient id={`${id}-frame`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.5" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={`${id}-grip`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2A2F36" />
          <stop offset="0.45" stopColor="#4B5360" />
          <stop offset="1" stopColor="#1B1F25" />
        </linearGradient>
        <clipPath id={`${id}-head`}>
          <ellipse cx="60" cy="32" rx="15.6" ry="22.6" />
        </clipPath>
        <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <ellipse cx="60" cy="106" rx="34" ry="4" fill="#000" opacity="0.28" filter={`url(#${id}-blur)`} />
      <g transform="translate(60 58) scale(1.14) rotate(-35) translate(-60 -60)">
        {/* strings */}
        <ellipse cx="60" cy="32" rx="15.6" ry="22.6" fill="rgba(255,255,255,0.04)" />
        <g clipPath={`url(#${id}-head)`} stroke="rgba(255,255,255,0.5)" strokeWidth="0.45">
          {stringX.map((x) => (
            <line key={`x${x}`} x1={x} y1="8" x2={x} y2="56" />
          ))}
          {stringY.map((y) => (
            <line key={`y${y}`} x1="43" y1={y} x2="77" y2={y} />
          ))}
        </g>
        {/* stringbed brand stencil */}
        {brand && brand !== 'basic' && (
          <g opacity="0.82">
            <BrandEmblem brand={brand} x={60} y={33} scale={1.55} ink={stencilColor} accent={stencilColor} verticalStencil={brand === 'yonex'} />
          </g>
        )}
        {/* frame */}
        <ellipse cx="60" cy="32" rx="17.6" ry="24.6" fill="none" stroke={`url(#${id}-frame)`} strokeWidth="3.6" />
        <ellipse cx="60" cy="32" rx="18.8" ry="25.8" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.5" />
        <path d="M47.5 14 A17.6 24.6 0 0 1 72.5 14" fill="none" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M43.2 40 A17.6 24.6 0 0 0 46 48" fill="none" stroke={accent} strokeWidth="1.2" strokeLinecap="round" />
        <path d="M76.8 40 A17.6 24.6 0 0 1 74 48" fill="none" stroke={accent} strokeWidth="1.2" strokeLinecap="round" />
        {/* T-joint and throat */}
        <path d="M51 53.5 Q57 58 59 64 L61 64 Q63 58 69 53.5 Q64 56.5 60 56.8 Q56 56.5 51 53.5 Z" fill={`url(#${id}-frame)`} />
        {/* shaft */}
        <rect x="58.9" y="63" width="2.2" height="30" rx="1" fill={`url(#${id}-frame)`} />
        <rect x="58.9" y="70" width="2.2" height="7" fill={accent} />
        <rect x="59.4" y="63" width="0.6" height="30" fill="rgba(255,255,255,0.45)" />
        {/* grip */}
        <path d="M57.4 92 L62.6 92 L63.4 111 L56.6 111 Z" fill={`url(#${id}-grip)`} />
        {[95, 99, 103, 107].map((y) => (
          <line key={y} x1="56.9" y1={y + 2} x2="63.1" y2={y - 1.2} stroke="rgba(255,255,255,0.22)" strokeWidth="0.7" />
        ))}
        <rect x="56" y="110" width="8" height="4" rx="1.4" fill={color} />
        <rect x="56" y="110" width="8" height="1.2" rx="0.6" fill={accent} />
      </g>
    </>
  );
}

function ShoeArt({ color, accent, brand, id }) {
  const light = shade(color, 0.4);
  const dark = shade(color, -0.25);
  const isLight = luminance(color) > 0.68;
  const lace = isLight ? shade(accent, -0.1) : '#F8FAFC';
  const emblemInk = isLight ? '#111827' : '#FFFFFF';
  return (
    <>
      <defs>
        <linearGradient id={`${id}-upper`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.6" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={`${id}-mid`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#D5DAE1" />
        </linearGradient>
        <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <ellipse cx="62" cy="96" rx="48" ry="4" fill="#000" opacity="0.3" filter={`url(#${id}-blur)`} />
      {/* outsole (gum court rubber) */}
      <path d="M12 85 L108 85 Q113 85 111.5 89 Q110 93 103 93 L21 93 Q12 93 12 88 Z" fill="#8C5A2B" />
      <path d="M20 93 L103 93" stroke="rgba(255,255,255,0.18)" strokeWidth="0.6" />
      {/* midsole */}
      <path d="M12 75 L110 75 Q114 80 109 85 L14 85 Q9.5 80 12 75 Z" fill={`url(#${id}-mid)`} />
      <path d="M36 79 Q62 82.5 96 78" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" />
      {/* upper */}
      <path
        d="M13 75 Q11 57 19 47 L33 43.5 Q44 42 50 49 Q60 57 76 59.5 L95 63.5 Q109 67 110.5 75 Z"
        fill={`url(#${id}-upper)`}
        stroke="rgba(0,0,0,0.18)"
        strokeWidth="0.5"
      />
      {/* heel counter */}
      <path d="M13 75 Q11 57 19 47 L26 46 Q23 61 29 75 Z" fill={dark} opacity="0.88" />
      <path d="M17 52 L22 50" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
      {/* toe cap */}
      <path d="M91 62.8 Q108 66 110.5 75 L88 75 Q85.5 68 91 62.8 Z" fill={shade(color, isLight ? -0.08 : 0.14)} />
      <path d="M88 75 Q85.5 68 91 62.8" fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth="0.6" />
      {/* dynamic side stripe */}
      <path d="M29 71 Q58 73 90 57 L93 59.2 Q62 77 29 74.5 Z" fill={accent} />
      <path d="M35 66 Q56 66 78 57.5 L80 59 Q58 69 35 68.6 Z" fill={accent} opacity="0.5" />
      {/* collar */}
      <path d="M20 47.5 Q34 42 49 50 Q36 46.5 21 50.5 Z" fill="#111827" opacity="0.72" />
      {/* laces */}
      {[0, 1, 2, 3, 4].map((i) => {
        const x = 52 + i * 5.2;
        const y = 51.2 + i * 1.9;
        return <path key={i} d={`M${x} ${y} L${x + 4.5} ${y + 4.4}`} stroke={lace} strokeWidth="1.5" strokeLinecap="round" />;
      })}
      {/* brand emblem on side quarter */}
      {brand && brand !== 'basic' && (
        <BrandEmblem brand={brand} x={41} y={62} scale={0.78} ink={emblemInk} accent={accent} />
      )}
      {/* highlight */}
      <path d="M24 50 Q40 47 52 55" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" strokeLinecap="round" />
    </>
  );
}

function ShirtArt({ color, accent, accent2, pattern, collar, brand, id }) {
  const light = shade(color, 0.24);
  const dark = shade(color, -0.28);
  const sec = accent2 || shade(accent, 0.35);
  const isLight = luminance(color) > 0.65;
  const logoInk = brand === 'lining'
    ? (luminance(color) < 0.25 && color.toLowerCase() !== '#c8102e' ? '#FFFFFF' : isLight ? '#E60012' : '#FFFFFF')
    : brand === 'yonex'
      ? (isLight ? '#0B3D91' : '#FFFFFF')
      : brand === 'victor'
        ? (isLight ? '#0A2A6B' : '#FFFFFF')
        : (isLight ? '#065F46' : '#FFFFFF');
  const logoAccent = brand === 'yonex' ? '#22C55E' : brand === 'lining' ? '#FCD34D' : brand === 'victor' ? '#EF4444' : accent;

  // Athletic tailored badminton jersey silhouette
  const silhouette =
    'M38 22 L49 18 Q60 25 71 18 L82 22 L106 38 L97 56 L85 49 L83 102 Q60 106 37 102 L35 49 L23 56 L14 38 Z';

  return (
    <>
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.52" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={`${id}-accent`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={accent} />
          <stop offset="1" stopColor={sec} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <path d={silhouette} />
        </clipPath>
        <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <ellipse cx="60" cy="109" rx="31" ry="3.5" fill="#000" opacity="0.32" filter={`url(#${id}-blur)`} />
      <path d={silhouette} fill={`url(#${id}-body)`} />

      <g clipPath={`url(#${id}-clip)`}>
        {/* Distinct Pro Badminton Jersey Geometric Patterns — ZERO cartoon S-curve! */}
        {pattern === 'diagonal' && (
          <>
            <path d="M12 86 L98 26 L112 38 L26 100 Z" fill={`url(#${id}-accent)`} opacity="0.28" />
            <path d="M18 96 L104 36 L110 43 L24 103 Z" fill={accent} opacity="0.72" />
            <path d="M26 104 L108 46 L112 50 L30 108 Z" fill={sec} opacity="0.75" />
          </>
        )}
        {pattern === 'chevron' && (
          <>
            <path d="M28 48 L60 70 L92 48 L92 59 L60 81 L28 59 Z" fill={accent} opacity="0.82" />
            <path d="M28 65 L60 87 L92 65 L92 73 L60 95 L28 73 Z" fill={sec} opacity="0.58" />
            <path d="M28 36 L60 58 L92 36 L92 41 L60 63 L28 41 Z" fill={accent} opacity="0.32" />
          </>
        )}
        {pattern === 'wave' && (
          <>
            <path d="M14 68 Q38 52 62 66 T108 58 L108 108 L14 108 Z" fill={accent} opacity="0.24" />
            <path d="M14 76 Q42 60 66 74 T108 66 L108 79 Q66 87 42 73 T14 87 Z" fill={`url(#${id}-accent)`} opacity="0.78" />
            <path d="M14 89 Q44 75 70 87 T108 81 L108 89 Q70 95 44 83 T14 95 Z" fill={sec} opacity="0.62" />
          </>
        )}
        {pattern === 'geo' && (
          <>
            <polygon points="34,20 74,20 50,62 34,48" fill={accent} opacity="0.18" />
            <polygon points="62,56 96,36 96,74 72,88" fill={accent} opacity="0.48" />
            <polygon points="34,74 68,54 88,106 34,106" fill={sec} opacity="0.26" />
            <path d="M34 74 L92 40" stroke={accent} strokeWidth="2.4" opacity="0.88" />
            <path d="M38 80 L94 47" stroke={sec} strokeWidth="1.2" opacity="0.82" />
          </>
        )}
        {(pattern === 'lightning' || pattern === 'thunderbolt') && (
          <>
            <path d="M74 20 L48 56 L62 56 L42 104 L76 50 L62 50 Z" fill={`url(#${id}-accent)`} opacity="0.72" />
            <path d="M84 26 L62 56 L72 56 L54 102" fill="none" stroke={sec} strokeWidth="2" opacity="0.85" />
            <path d="M36 28 L52 46 L36 62 Z" fill={accent} opacity="0.24" />
          </>
        )}
        {(pattern === 'kim-phuong' || pattern === 'hoa-phuong') && (
          <>
            {pattern === 'kim-phuong' && (
              <path d="M14 18 L106 18 L106 44 Q60 54 14 44 Z" fill="#F8FAFC" />
            )}
            <path d="M60 56 Q44 40 36 44 Q42 54 56 62 Z" fill={`url(#${id}-accent)`} opacity="0.92" />
            <path d="M60 56 Q76 40 84 44 Q78 54 64 62 Z" fill={`url(#${id}-accent)`} opacity="0.92" />
            <path d="M60 62 Q48 52 38 56 Q46 64 58 68 Z" fill={sec} opacity="0.78" />
            <path d="M60 62 Q72 52 82 56 Q74 64 62 68 Z" fill={sec} opacity="0.78" />
            <path d="M60 44 L57 62 L60 98 L63 62 Z" fill={accent} />
            <path d="M59 68 Q52 82 48 96 M61 68 Q68 82 72 96" stroke={sec} strokeWidth="1.6" strokeLinecap="round" fill="none" />
          </>
        )}
        {pattern === 'bach-ho' && (
          <>
            <path d="M35 42 L56 50 L44 55 L35 50 Z" fill={accent} opacity="0.88" />
            <path d="M35 58 L54 67 L43 71 L35 66 Z" fill={sec} opacity="0.82" />
            <path d="M85 40 L63 51 L75 55 L85 48 Z" fill={accent} opacity="0.88" />
            <path d="M85 56 L62 69 L75 72 L85 64 Z" fill={accent} opacity="0.74" />
            <path d="M84 74 L66 86 L77 88 L84 82 Z" fill={sec} opacity="0.78" />
          </>
        )}
        {pattern === 'prism' && (
          <>
            <polygon points="36,36 60,26 52,58" fill={accent} opacity="0.34" />
            <polygon points="60,26 84,42 52,58" fill={accent} opacity="0.54" />
            <polygon points="36,68 52,58 64,86 36,96" fill={accent} opacity="0.46" />
            <polygon points="52,58 84,42 84,78 64,86" fill={accent} opacity="0.66" />
            <polygon points="36,84 54,104 36,104" fill={sec} opacity="0.56" />
            <polygon points="84,74 84,104 64,98" fill={sec} opacity="0.66" />
          </>
        )}
        {pattern === 'kinetic' && (
          <>
            <path d="M36 44 L54 54 L46 60 L36 52 Z" fill={sec} opacity="0.38" />
            <path d="M84 44 L66 54 L74 60 L84 52 Z" fill={sec} opacity="0.38" />
            <path d="M36 68 L52 78 L46 104 L36 104 Z" fill={accent} opacity="0.48" />
            <path d="M84 68 L68 78 L74 104 L84 104 Z" fill={accent} opacity="0.48" />
            <path d="M44 104 L50 72 M76 104 L70 72" stroke={accent} strokeWidth="2" />
          </>
        )}
        {pattern === 'solar-wave' && (
          <>
            <path d="M34 62 Q60 48 86 62 L86 106 L34 106 Z" fill={accent} opacity="0.88" />
            <path d="M34 54 Q60 42 86 54" fill="none" stroke={sec} strokeWidth="2" opacity="0.72" />
            <path d="M34 62 Q60 50 86 62" fill="none" stroke={sec} strokeWidth="1.6" opacity="0.56" />
            <path d="M34 70 Q60 58 86 70" fill="none" stroke={sec} strokeWidth="1.2" opacity="0.42" />
          </>
        )}
        {pattern === 'ink-wash' && (
          <>
            <path d="M35 88 Q52 68 74 52 Q64 78 44 102 Z" fill={accent} opacity="0.78" />
            <path d="M36 74 Q48 64 58 58" stroke={accent} strokeWidth="3.5" strokeLinecap="round" opacity="0.55" />
            <path d="M35 58 L46 66 L39 74 Z" fill={sec} opacity="0.9" />
            <path d="M85 78 L74 88 L85 96 Z" fill={sec} opacity="0.85" />
          </>
        )}
        {pattern === 'cyber-pulse' && (
          <>
            <rect x="34" y="64" width="52" height="40" fill={accent} opacity="0.22" />
            <path d="M34 62 L44 62 L48 50 L53 74 L58 42 L63 78 L68 52 L73 68 L77 62 L86 62" fill="none" stroke={sec} strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M34 66 L44 66 L48 56 L53 76 L58 48 L63 80 L68 58 L73 70 L77 66 L86 66" fill="none" stroke={accent} strokeWidth="1.5" opacity="0.85" />
          </>
        )}
        {pattern === 'jade-horizon' && (
          <>
            <path d="M36 52 L54 70 L46 104 L36 104 Z" fill={sec} opacity="0.85" />
            <path d="M84 52 L66 70 L74 104 L84 104 Z" fill={sec} opacity="0.85" />
            <path d="M36 52 L54 70 L46 104 M84 52 L66 70 L74 104" fill="none" stroke={accent} strokeWidth="1.8" />
          </>
        )}
        {pattern === 'aero-frost' && (
          <>
            <polygon points="36,36 72,28 48,66" fill={accent} opacity="0.45" />
            <polygon points="84,40 52,66 84,82" fill={accent} opacity="0.58" />
            <polygon points="36,78 66,64 56,104 36,104" fill={sec} opacity="0.28" />
            <path d="M38 68 L82 42 M42 84 L82 62" stroke="#FFFFFF" strokeWidth="1.8" opacity="0.85" />
          </>
        )}
        {/* Sharp athletic flame & geometric scale shards for Dragon / Long Phượng / Starter Club kits */}
        {(!pattern || pattern === 'hoa-long' || pattern === 'thanh-long' || pattern === 'long-phuong' || pattern === 'xich-long' || pattern === 'hac-long' || pattern === 'dragon') && (
          <>
            {/* Crisp layered flame-wing shards rising diagonally from lower-left hem to right shoulder */}
            <polygon points="36,104 66,58 84,46 84,78 56,104" fill={accent} opacity="0.32" />
            <polygon points="44,104 72,62 84,54 84,68 58,104" fill={`url(#${id}-accent)`} opacity="0.82" />
            <polygon points="36,92 58,68 64,74 42,104 36,104" fill={sec} opacity="0.65" />
            <path d="M40 94 L82 46" stroke={sec} strokeWidth="2.2" opacity="0.88" />
            <path d="M50 100 L84 62" stroke={accent} strokeWidth="1.8" opacity="0.85" />
            {/* Shoulder speed slash */}
            <path d="M76 22 L98 38 L92 46 L72 30 Z" fill={sec} opacity="0.58" />
          </>
        )}

        {/* Raglan shoulder accent panels */}
        <path d="M14 38 L38 22 L45 25 L23 47 Z" fill={accent} opacity="0.86" />
        <path d="M106 38 L82 22 L75 25 L97 47 Z" fill={accent} opacity="0.86" />

        {/* Side athletic contour panels */}
        <path d="M35 50 Q41 74 37 104 L33 104 L33 50 Z" fill={accent} opacity="0.95" />
        <path d="M85 50 Q79 74 83 104 L87 104 L87 50 Z" fill={accent} opacity="0.95" />

        {/* Sleeve cuffs */}
        <path d="M13 39 L25 57 L29.5 54.5 L17.5 36.5 Z" fill={accent} />
        <path d="M107 39 L95 57 L90.5 54.5 L102.5 36.5 Z" fill={accent} />

        {/* Subtle athletic draping & highlights */}
        <path d="M44 58 Q60 66 76 58 L76 105 L44 105 Z" fill="rgba(0,0,0,0.07)" />
        <path d="M41 29 Q47 32 49 44" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.1" strokeLinecap="round" />
        <path d="M36 99 Q60 103 84 99" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="0.9" />
      </g>

      {/* Collar style: vneck, polo, or crew */}
      {collar === 'polo' ? (
        <>
          <path d="M48 18 Q60 25.5 72 18 L75 21 L64.5 32.5 L60 27.5 L55.5 32.5 L45 21 Z" fill={accent} />
          <path d="M58.3 28 L61.7 28 L61.7 41.5 L58.3 41.5 Z" fill={shade(color, -0.18)} />
          <circle cx="60" cy="32.5" r="0.9" fill={accent} />
          <circle cx="60" cy="37.5" r="0.9" fill={accent} />
        </>
      ) : collar === 'crew' ? (
        <>
          <path d="M48 18 Q60 28 72 18 L73.5 20.5 Q60 32 46.5 20.5 Z" fill={accent} />
          <path d="M50 18.5 Q60 25 70 18.5" fill="none" stroke={sec} strokeWidth="0.9" />
        </>
      ) : (
        <>
          {/* Modern V-neck tournament collar */}
          <path d="M48 18 L60 31.5 L72 18 L74 20.5 L60 35.5 L46 20.5 Z" fill={accent} />
          <path d="M50.5 18.5 L60 29 L69.5 18.5" fill="none" stroke={sec} strokeWidth="1" />
        </>
      )}

      {/* Compact brand logo on left chest (viewer's right) */}
      <BrandEmblem brand={brand} x={71.5} y={42.5} scale={0.84} ink={pattern === 'kim-phuong' ? '#0B3D91' : logoInk} accent={logoAccent} withText />

      {/* Subtle hem tag on opposite side */}
      <rect x="41" y="94" width="6.5" height="2.4" rx="1" fill={accent} opacity="0.85" />

      {/* Crisp jersey outline */}
      <path d={silhouette} fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="0.65" />
    </>
  );
}

function ShortsArt({ color, accent, brand, id }) {
  const light = shade(color, 0.28);
  const dark = shade(color, -0.3);
  const isLight = luminance(color) > 0.65;
  const logoInk = isLight ? '#111827' : '#FFFFFF';
  const outline = 'M30 28 L90 28 L97 92 L66 96 L60 58 L54 96 L23 92 Z';
  return (
    <>
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.55" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <path d={outline} />
        </clipPath>
        <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <ellipse cx="60" cy="102" rx="36" ry="3.5" fill="#000" opacity="0.3" filter={`url(#${id}-blur)`} />
      <path d={outline} fill={`url(#${id}-body)`} />
      <g clipPath={`url(#${id}-clip)`}>
        {/* waistband */}
        <rect x="20" y="28" width="80" height="9" fill={dark} />
        <path d="M20 37 L100 37" stroke="rgba(255,255,255,0.18)" strokeWidth="0.6" />
        {/* side stripes */}
        <path d="M29 37 L34 37 L28.5 96 L23 96 Z" fill={accent} />
        <path d="M91 37 L86 37 L91.5 96 L97 96 Z" fill={accent} />
        {/* hems */}
        <path d="M22 88 L55 91.5 L54.5 96 L22 92.5 Z" fill="rgba(0,0,0,0.18)" />
        <path d="M98 88 L65 91.5 L65.5 96 L98 92.5 Z" fill="rgba(0,0,0,0.18)" />
        {/* crotch fold + highlight */}
        <path d="M60 37 L60 58" stroke="rgba(0,0,0,0.25)" strokeWidth="0.8" />
        <path d="M38 42 Q42 60 38 82" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.1" strokeLinecap="round" />
      </g>
      {/* brand emblem on lower hem */}
      {brand && brand !== 'basic' && (
        <BrandEmblem brand={brand} x={79} y={81} scale={0.78} ink={logoInk} accent={accent} />
      )}
      {/* drawstring */}
      <path d="M57 37 Q55 44 53 47 M63 37 Q65 44 67 47" fill="none" stroke={accent} strokeWidth="1.1" strokeLinecap="round" />
      <path d={outline} fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="0.6" />
    </>
  );
}

// Real 2048x2048 jersey artwork PNGs organized by brand in /public/gear/{club,yonex,lining,victor} — 37/37 complete!
const VIP_JERSEY_IMAGES = {
  // Club Starter Collection (6/6 — basic-shirt uses hoa-long)
  'starter-shirt-navy': '/gear/club/player_starter-navy_club.webp',
  'starter-shirt-crimson': '/gear/club/player_starter-crimson_club.webp',
  'starter-shirt-emerald': '/gear/club/player_starter-emerald_club.webp',
  'starter-shirt-obsidian': '/gear/club/player_starter-obsidian_club.webp',
  'starter-shirt-sky': '/gear/club/player_starter-sky_club.webp',
  // Yonex Collection (9/9)
  'hoa-long': '/gear/yonex/player_hoa-long.webp',
  'kim-phuong': '/gear/yonex/player_kim-phuong.webp',
  'thanh-long': '/gear/yonex/player_thanh-long.webp',
  'long-phuong': '/gear/yonex/player_long-phuong.webp',
  'yonex-all-england': '/gear/yonex/player_yonex-all-england_yonex.webp',
  'yonex-japan-red': '/gear/yonex/player_yonex-japan-red.webp',
  'yonex-obsidian-gold': '/gear/yonex/player_yonex-obsidian-gold.webp',
  'yonex-tour-shirt': '/gear/yonex/player_yonex-tour-shirt.webp',
  'yonex-lime-shirt': '/gear/yonex/player_yonex-lime-shirt.webp',
  // Li-Ning Collection (13/13)
  'xich-long': '/gear/lining/player_xich-long_li_ning.webp',
  'bach-ho': '/gear/lining/player_bach-ho_li_ning.webp',
  'hoa-phuong': '/gear/lining/player_hoa-phuong_li_ning.webp',
  'hac-long': '/gear/lining/player_hac-long_li_ning.webp',
  'ink-wash': '/gear/lining/player_thuy-mac_li-ning.webp',
  'cyber-pulse': '/gear/lining/player_cyber-pulse_li_ning.webp',
  'jade-horizon': '/gear/lining/player_jade-horizon_li_ning.webp',
  'aero-frost': '/gear/lining/player_aero-frost_li-ning.webp',
  'lining-dragon-black': '/gear/lining/player_lining-dragon-black.webp',
  'lining-royal-gold': '/gear/lining/player_lining-royal-gold.webp',
  'lining-white-crimson': '/gear/lining/player_lining-white-crimson.webp',
  'lining-jade-pro': '/gear/lining/player_lining-jade-pro.webp',
  'lining-team-shirt': '/gear/lining/player_lining-team-shirt.webp',
  // Victor Collection (9/9)
  'thunderbolt': '/gear/victor/player_thunderbolt_victor.webp',
  'prism': '/gear/victor/player_aura-prism_victor.webp',
  'kinetic': '/gear/victor/player_carbon-kinetic_victor.webp',
  'solar-wave': '/gear/victor/player_solar-wave_victor.webp',
  'victor-tty-white': '/gear/victor/player_victor-tty-white.webp',
  'victor-stealth-purple': '/gear/victor/player_victor-stealth-purple.webp',
  'victor-denmark-red': '/gear/victor/player_victor-denmark-red.webp',
  'victor-aurora-teal': '/gear/victor/player_victor-aurora-teal.webp',
  'victor-pro-shirt': '/gear/victor/player_victor-pro-shirt.webp',
};

// Real 2048x2048 shorts artwork PNGs — 12/12 complete!
const SHORTS_IMAGES = {
  'basic-shorts': '/gear/club/shorts_basic_club.webp',
  'yonex-shorts-hoa-long': '/gear/yonex/shorts_yonex-hoa-long.webp',
  'yonex-shorts-long-phuong': '/gear/yonex/shorts_yonex-long-phuong.webp',
  'yonex-shorts': '/gear/yonex/shorts_yonex-tour-black.webp',
  'yonex-shorts-white': '/gear/yonex/shorts_yonex-tour-white.webp',
  'yonex-shorts-navy': '/gear/yonex/shorts_yonex-pro-navy.webp',
  'lining-shorts-xich-long': '/gear/lining/shorts_lining-xich-long.webp',
  'lining-shorts-hac-long': '/gear/lining/shorts_lining-hac-long.webp',
  'lining-shorts': '/gear/lining/shorts_lining-white.webp',
  'lining-shorts-black': '/gear/lining/shorts_lining-pro-black.webp',
  'victor-shorts': '/gear/victor/shorts_victor-navy.webp',
  'victor-shorts-white': '/gear/victor/shorts_victor-crown-white.webp',
};

// Real 2048x2048 shoe artwork PNGs — 19/19 complete!
const SHOE_IMAGES = {
  // Club Basic (1/1)
  'basic-shoes': '/gear/club/shoe_basic.webp',
  // Yonex (6/6)
  'yonex-aerus-z2': '/gear/yonex/shoe_yonex-aerus-z2.webp',
  'yonex-comfort-z3': '/gear/yonex/shoe_yonex-comfort-z3.webp',
  'yonex-pc-65z3': '/gear/yonex/shoe_yonex-pc-65z3.webp',
  'yonex-eclipsion-z3': '/gear/yonex/shoe_yonex-eclipsion-z3.webp',
  'yonex-cascade-drive': '/gear/yonex/shoe_yonex-cascade-drive.webp',
  'yonex-strider-flow': '/gear/yonex/shoe_yonex-strider-flow.webp',
  // Li-Ning (6/6)
  'lining-blade-pro': '/gear/lining/shoe_lining-blade-pro.webp',
  'lining-shadow-3': '/gear/lining/shoe_lining-shadow-3.webp',
  'lining-yunting-2': '/gear/lining/shoe_lining-yunting-2.webp',
  'lining-saga-2-pro': '/gear/lining/shoe_lining-saga-2-pro.webp',
  'lining-ultra-fly': '/gear/lining/shoe_lining-ultra-fly.webp',
  'lining-ranger': '/gear/lining/shoe_lining-ranger.webp',
  // Victor (6/6)
  'victor-p9200tty': '/gear/victor/shoe_victor-p9200tty.webp',
  'victor-s82-3': '/gear/victor/shoe_victor-s82-3.webp',
  'victor-p8500-2': '/gear/victor/shoe_victor-p8500-2.webp',
  'victor-a970ace': '/gear/victor/shoe_victor-a970ace.webp',
  'victor-a170-2': '/gear/victor/shoe_victor-a170-2.webp',
  'victor-a362': '/gear/victor/shoe_victor-a362.webp',
};

// Real 2048x2048 racket artwork PNGs — 25/25 complete! (diagonal 45°, transparent exterior + transparent stringbed cells)
const RACKET_IMAGES = {
  // Club Basic (1/1)
  'basic-racket': '/gear/club/racket_basic.webp',
  // Yonex (8/8)
  'yonex-astrox-100zz': '/gear/yonex/racket_yonex-astrox-100zz.webp',
  'yonex-nanoflare-1000z': '/gear/yonex/racket_yonex-nanoflare-1000z.webp',
  'yonex-astrox-99-pro': '/gear/yonex/racket_yonex-astrox-99-pro.webp',
  'yonex-astrox-88d-pro': '/gear/yonex/racket_yonex-astrox-88d-pro.webp',
  'yonex-nanoflare-800-pro': '/gear/yonex/racket_yonex-nanoflare-800-pro.webp',
  'yonex-arcsaber-11-pro': '/gear/yonex/racket_yonex-arcsaber-11-pro.webp',
  'yonex-astrox-77-pro': '/gear/yonex/racket_yonex-astrox-77-pro.webp',
  'yonex-nanoflare-001': '/gear/yonex/racket_yonex-nanoflare-001.webp',
  // Li-Ning (8/8)
  'lining-axforce-90-dragon': '/gear/lining/racket_lining-axforce-90-dragon.webp',
  'lining-axforce-100': '/gear/lining/racket_lining-axforce-100.webp',
  'lining-bladex-900-sun': '/gear/lining/racket_lining-bladex-900-sun.webp',
  'lining-halbertec-9000': '/gear/lining/racket_lining-halbertec-9000.webp',
  'lining-halbertec-8000': '/gear/lining/racket_lining-halbertec-8000.webp',
  'lining-aeronaut-9000': '/gear/lining/racket_lining-aeronaut-9000.webp',
  'lining-tectonic-7': '/gear/lining/racket_lining-tectonic-7.webp',
  'lining-windstorm-72': '/gear/lining/racket_lining-windstorm-72.webp',
  // Victor (8/8)
  'victor-thruster-ryuga-metallic': '/gear/victor/racket_victor-thruster-ryuga-metallic.webp',
  'victor-thruster-ryuga-2': '/gear/victor/racket_victor-thruster-ryuga-2.webp',
  'victor-auraspeed-90k-metallic': '/gear/victor/racket_victor-auraspeed-90k-metallic.webp',
  'victor-thruster-f-ultra': '/gear/victor/racket_victor-thruster-f-ultra.webp',
  'victor-auraspeed-100x': '/gear/victor/racket_victor-auraspeed-100x.webp',
  'victor-drive-x-10-metallic': '/gear/victor/racket_victor-drive-x-10-metallic.webp',
  'victor-jetspeed-s12': '/gear/victor/racket_victor-jetspeed-s12.webp',
  'victor-brave-sword-12': '/gear/victor/racket_victor-brave-sword-12.webp',
};

const transparentJerseyCache = new Map();
const transparentJerseyPending = new Map();

function loadTransparentJerseyDataUrl(url, isRacket = false) {
  const cacheKey = isRacket ? `${url}|racket` : url;
  if (transparentJerseyCache.has(cacheKey)) return Promise.resolve(transparentJerseyCache.get(cacheKey));
  if (transparentJerseyPending.has(cacheKey)) return transparentJerseyPending.get(cacheKey);

  const p = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const S = Math.min(1024, img.naturalWidth || 1024);
        const c = document.createElement('canvas');
        c.width = S;
        c.height = S;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, S, S);
        const im = g.getImageData(0, 0, S, S);
        const d = im.data;
        const visited = new Uint8Array(S * S);
        const queue = new Int32Array(S * S);
        let head = 0;
        let tail = 0;

        const isOuterWhite = (idx) => {
          const o = idx * 4;
          if (d[o + 3] < 30) return true;
          const r = d[o];
          const gr = d[o + 1];
          const b = d[o + 2];
          const maxC = Math.max(r, gr, b);
          const minC = Math.min(r, gr, b);
          return minC > 224 && maxC - minC < 24;
        };

        const pushIfBg = (x, y) => {
          const idx = y * S + x;
          if (visited[idx] || !isOuterWhite(idx)) return;
          visited[idx] = 1;
          queue[tail++] = idx;
        };

        for (let x = 0; x < S; x++) {
          pushIfBg(x, 0);
          pushIfBg(x, S - 1);
        }
        for (let y = 0; y < S; y++) {
          pushIfBg(0, y);
          pushIfBg(S - 1, y);
        }

        // BFS flood-fill exterior white background from all 4 borders only (preserves internal white stitching & logos!)
        while (head < tail) {
          const idx = queue[head++];
          d[idx * 4 + 3] = 0;
          const x = idx % S;
          const y = (idx - x) / S;
          if (x > 0) pushIfBg(x - 1, y);
          if (x < S - 1) pushIfBg(x + 1, y);
          if (y > 0) pushIfBg(x, y - 1);
          if (y < S - 1) pushIfBg(x, y + 1);
        }

        // For diagonal rackets (head top-right, white grip bottom-left): make pure white stringbed cells
        // see-through inside the upper-right head zone while preserving the solid white overgrip at bottom-left!
        if (isRacket) {
          const minHeadX = Math.floor(S * 0.44);
          const maxHeadY = Math.floor(S * 0.56);
          for (let y = 0; y < maxHeadY; y++) {
            for (let x = minHeadX; x < S; x++) {
              const idx = y * S + x;
              if (visited[idx]) continue;
              const o = idx * 4;
              const r = d[o];
              const gr = d[o + 1];
              const b = d[o + 2];
              const minC = Math.min(r, gr, b);
              const maxC = Math.max(r, gr, b);
              if (minC > 226 && maxC - minC < 18) {
                d[o + 3] = 0;
                visited[idx] = 1;
              } else if (minC > 195 && maxC - minC < 18) {
                d[o + 3] = Math.round(((235 - minC) / 40) * 255);
              }
            }
          }
        }

        // Erode / defringe 1px inward along exterior boundary so dark shorts & jerseys never show white speckles/halos
        const borderIdx = [];
        for (let y = 1; y < S - 1; y++) {
          for (let x = 1; x < S - 1; x++) {
            const idx = y * S + x;
            if (visited[idx]) continue;
            if (visited[idx - 1] || visited[idx + 1] || visited[idx - S] || visited[idx + S]) {
              borderIdx.push(idx);
            }
          }
        }
        for (let i = 0; i < borderIdx.length; i++) {
          const idx = borderIdx[i];
          const o = idx * 4;
          const minC = Math.min(d[o], d[o + 1], d[o + 2]);
          const maxC = Math.max(d[o], d[o + 1], d[o + 2]);
          // Fully clear 1px anti-aliased bright fringe and feather remaining edge cleanly
          if (minC > 185 && maxC - minC < 30) {
            d[o + 3] = 0;
            visited[idx] = 1;
          } else {
            d[o + 3] = Math.min(d[o + 3], 180);
          }
        }
        // Second 1px feather pass on the newly exposed interior edge for smooth anti-aliasing
        for (let y = 1; y < S - 1; y++) {
          for (let x = 1; x < S - 1; x++) {
            const idx = y * S + x;
            if (visited[idx]) continue;
            if (visited[idx - 1] || visited[idx + 1] || visited[idx - S] || visited[idx + S]) {
              const o = idx * 4;
              const minC = Math.min(d[o], d[o + 1], d[o + 2]);
              const maxC = Math.max(d[o], d[o + 1], d[o + 2]);
              if (minC > 210 && maxC - minC < 24) {
                d[o + 3] = Math.round(((255 - minC) / 45) * 200);
              }
            }
          }
        }

        g.putImageData(im, 0, 0);
        const outUrl = c.toDataURL('image/png');
        transparentJerseyCache.set(cacheKey, outUrl);
        resolve(outUrl);
      } catch {
        resolve(url);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

  transparentJerseyPending.set(cacheKey, p);
  return p;
}

function VipJerseyImage({ src: fullSrc, alt, size, fallback, isRacket = false }) {
  // Cards and pickers use the 640px copy; only the big inspector loads full-size artwork.
  const src = size <= 160 ? fullSrc.replace(/\.webp$/, '.thumb.webp') : fullSrc;
  const cacheKey = isRacket ? `${src}|racket` : src;
  const [cleanSrc, setCleanSrc] = useState(() => transparentJerseyCache.get(cacheKey) || null);
  useEffect(() => {
    let alive = true;
    const cached = transparentJerseyCache.get(cacheKey);
    if (cached) {
      setCleanSrc(cached);
      return undefined;
    }
    loadTransparentJerseyDataUrl(src, isRacket).then((out) => {
      if (alive && out) setCleanSrc(out);
    });
    return () => {
      alive = false;
    };
  }, [src, isRacket, cacheKey]);

  if (!cleanSrc) return fallback;
  return (
    <img
      src={cleanSrc}
      alt={alt}
      width={size}
      height={size}
      className="shop-art shop-art-vip"
      loading="eager"
      draggable={false}
    />
  );
}

export function GearArt({ item, size = 120 }) {
  const id = useSvgId();
  if (!item) return null;
  const color = item.look?.color || '#9CA3AF';
  const accent = item.look?.accent || '#E5E7EB';
  const accent2 = item.look?.accent2;
  const pattern = item.look?.pattern;
  const collar = item.look?.collar;
  const Art = { racket: RacketArt, shoes: ShoeArt, shirt: ShirtArt, shorts: ShortsArt }[item.type] || RacketArt;
  const svgFallback = (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={item.name} className="shop-art">
      <Art color={color} accent={accent} accent2={accent2} pattern={pattern} collar={collar} brand={item.brand} id={id} />
    </svg>
  );

  if (item.type === 'shirt') {
    const vipUrl = VIP_JERSEY_IMAGES[item.id] || VIP_JERSEY_IMAGES[item.look?.kit] || VIP_JERSEY_IMAGES[item.look?.pattern];
    if (vipUrl) {
      return <VipJerseyImage src={vipUrl} alt={item.name} size={size} fallback={svgFallback} />;
    }
  }
  if (item.type === 'shorts') {
    const shortsUrl = SHORTS_IMAGES[item.id];
    if (shortsUrl) {
      return <VipJerseyImage src={shortsUrl} alt={item.name} size={size} fallback={svgFallback} />;
    }
  }
  if (item.type === 'shoes') {
    const shoeUrl = SHOE_IMAGES[item.id];
    if (shoeUrl) {
      return <VipJerseyImage src={shoeUrl} alt={item.name} size={size} fallback={svgFallback} />;
    }
  }
  if (item.type === 'racket') {
    const racketUrl = RACKET_IMAGES[item.id];
    if (racketUrl) {
      return <VipJerseyImage src={racketUrl} alt={item.name} size={size} fallback={svgFallback} isRacket />;
    }
  }
  return svgFallback;
}

// ---------------------------------------------------------------------------
// Card

function StatChips({ stats }) {
  const keys = STAT_ORDER.filter((k) => stats?.[k]);
  if (!keys.length) return <span className="shop-chip shop-chip-muted">Đồ cơ bản</span>;
  return keys.map((k) => (
    <span key={k} className={`shop-chip shop-chip-${k}`}>
      {STAT_LABEL[k]} +{stats[k]}%
    </span>
  ));
}

function SpecPanel({ item, caps, onInspect }) {
  const rows = SPEC_ROWS[item.type] || [];
  const bars = SPEC_BARS[item.type] || [];
  return (
    <div className="shop-spec">
      <div className="shop-spec-head">
        <div className="shop-spec-title">Thông số</div>
        <button
          type="button"
          className="shop-inspect-btn is-spec"
          onClick={(e) => {
            e.stopPropagation();
            onInspect?.(item);
          }}
          title="Phóng to & xoay 360°"
          aria-label={`Phóng to & xoay 360° ${item.name}`}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m21 21-4.3-4.3" />
            <path d="M11 8v6M8 11h6" />
          </svg>
          <span>360°</span>
        </button>
      </div>
      <dl className="shop-spec-list">
        {rows.map(([k, label]) => (
          <div key={k} className="shop-spec-row">
            <dt>{label}</dt>
            <dd>{item.specs?.[k] || '—'}</dd>
          </div>
        ))}
      </dl>
      <div className="shop-bars">
        {bars.map((k) => {
          const v = item.stats?.[k] || 0;
          const cap = caps[k] || DEFAULT_CAPS[k] || 1;
          const pct = Math.max(0, Math.min(100, (v / cap) * 100));
          return (
            <div key={k} className="shop-bar">
              <div className="shop-bar-head">
                <span>{STAT_LABEL[k]}</span>
                <span className="shop-bar-val">{v ? `+${v}%` : '—'}</span>
              </div>
              <div className="shop-bar-track">
                <div className={`shop-bar-fill shop-bar-${k}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ProductCard({ item, caps, state, coins, hasPlayer, busy, onBuy, onEquip, onNeedPlayer, onTry, onTryEnd, onInspect, trying }) {
  const [open, setOpen] = useState(false);
  const color = item.look?.color || '#38BDF8';
  const accent = item.look?.accent || '#E0F2FE';
  const free = !item.price;
  const rarity = rarityOf(item);
  const toggle = () => setOpen((o) => !o);

  let button;
  if (state === 'equipped') {
    button = (
      <button type="button" className="shop-btn shop-btn-equipped" disabled title={item.type === 'shirt' ? 'Áo chính (Sân nhà)' : 'Đang sử dụng'}>
        {item.type === 'shirt' ? '✓ Áo chính' : '✓ Đang dùng'}
      </button>
    );
  } else if (state === 'equipped-alt') {
    button = (
      <button type="button" className="shop-btn shop-btn-equip cursor-pointer" disabled={busy} onClick={() => onEquip(item, 'shirt')}>
        {busy ? 'Đang đổi…' : 'Chọn Áo chính'}
      </button>
    );
  } else if (state === 'owned') {
    button =
      item.type === 'shirt' ? (
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" className="shop-btn shop-btn-equip !px-1.5 !text-[11px] cursor-pointer" disabled={busy} onClick={() => onEquip(item, 'shirt')}>
            {busy ? '…' : 'Áo chính'}
          </button>
          <button type="button" className="shop-btn shop-btn-alt !px-1.5 !text-[11px] cursor-pointer" disabled={busy} onClick={() => onEquip(item, 'shirtAlt')}>
            {busy ? '…' : 'Áo phụ'}
          </button>
        </div>
      ) : (
        <button type="button" className="shop-btn shop-btn-equip cursor-pointer" disabled={busy} onClick={() => onEquip(item)}>
          {busy ? 'Đang trang bị…' : 'Trang bị'}
        </button>
      );
  } else if (!hasPlayer) {
    button = (
      <button type="button" className="shop-btn shop-btn-buy cursor-pointer" onClick={onNeedPlayer}>
        {free ? (
          'Nhận miễn phí'
        ) : (
          <>
            <span>Mua ngay</span>
            <span className="arcade-coin-dot !w-4 !h-4 !text-[9px]" aria-hidden="true">₫</span>
          </>
        )}
      </button>
    );
  } else if (coins < item.price) {
    button = (
      <button type="button" className="shop-btn shop-btn-short" disabled title={`Cần thêm ${fmt(item.price - coins)} xu`}>
        Thiếu xu
      </button>
    );
  } else {
    button = (
      <button type="button" className="shop-btn shop-btn-buy cursor-pointer" disabled={busy} onClick={() => onBuy(item)}>
        {busy ? (
          'Đang mua…'
        ) : free ? (
          'Nhận miễn phí'
        ) : (
          <>
            <span>Mua ngay</span>
            <span className="arcade-coin-dot !w-4 !h-4 !text-[9px]" aria-hidden="true">₫</span>
          </>
        )}
      </button>
    );
  }

  return (
    <article
      className={`shop-card is-rarity-${rarity.key} ${open ? 'is-open' : ''} ${state === 'equipped' ? 'is-equipped' : ''} ${trying ? 'is-trying' : ''}`}
      style={{ '--shop-c': color, '--shop-a': accent }}
      onMouseEnter={() => onTry?.(item)}
      onMouseLeave={() => {
        setOpen(false);
        onTryEnd?.();
      }}
      onFocus={() => onTry?.(item)}
      onClick={() => onTry?.(item, true)}
    >
      {state === 'equipped' && (
        <span className="shop-equipped-check" title={item.type === 'shirt' ? 'Đang chọn làm Áo chính' : 'Đang sử dụng'} aria-hidden="true">
          ✓
        </span>
      )}
      <div
        className="shop-body"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${item.name}: xem thông số`}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggle();
          } else if (e.key === 'Escape') setOpen(false);
        }}
      >
        <div className="shop-stage">
          <div className="shop-stage-top">
            <div className="shop-badge-stack">
              <span className={`shop-rarity-badge is-${rarity.key}`}>{rarity.label}</span>
              <span className="shop-brand-pill">
                <BrandMark brand={item.brand} size={14} />
              </span>
            </div>
            {state === 'equipped-alt' && <span className="shop-tag !bg-sky-400/30 !text-sky-100 !border-sky-300/60">Áo phụ</span>}
            {state === 'owned' && <span className="shop-tag">Đã có</span>}
          </div>
          <GearArt item={item} size={120} />
          <button
            type="button"
            className="shop-inspect-btn is-stage"
            onClick={(e) => {
              e.stopPropagation();
              onInspect?.(item);
            }}
            title="Phóng to & xoay 360°"
            aria-label={`Phóng to & xoay 360° ${item.name}`}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
              <path d="M11 8v6M8 11h6" />
            </svg>
            <span>360°</span>
          </button>
          <span className="shop-info-hint" aria-hidden="true">
            i
          </span>
        </div>
        <div className="shop-meta">
          <div className="shop-name" title={item.name}>
            {item.name}
          </div>
          <div className={`shop-price ${free ? 'is-free' : ''}`}>
            {free ? (
              'Miễn phí'
            ) : (
              <>
                <span className="font-display tabular-nums">{fmt(item.price)}</span> <span className="shop-price-unit">xu</span>
              </>
            )}
          </div>
          <div className="shop-chips">
            <StatChips stats={item.stats} />
          </div>
        </div>
        <SpecPanel item={item} caps={caps} onInspect={onInspect} />
      </div>
      <div className="shop-foot" onClick={(e) => e.stopPropagation()}>
        {button}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------

const errMsg = (err) => err?.response?.data?.message || err?.message || 'Có lỗi xảy ra, thử lại sau.';

const POSE_OPTIONS = [
  { id: 'ready', label: 'Thủ cầu' },
  { id: 'smash', label: 'Đập cầu' },
  { id: 'lunge', label: 'Rướn cứu' },
  { id: 'backhand', label: 'Trái tay' },
];

const ZOOM_PRESETS = [
  { id: 'full', label: 'Toàn thân', zoom: 1.0, focusY: 1.0, focusZ: 0, resetYaw: false },
  { id: 'racket', label: 'Vợt', zoom: 1.95, focusY: 1.38, focusZ: 0.34, resetYaw: true },
  { id: 'shirt', label: 'Áo', zoom: 1.9, focusY: 1.24, focusZ: 0, resetYaw: false },
  { id: 'shorts', label: 'Quần', zoom: 2.15, focusY: 0.78, focusZ: 0, resetYaw: false },
  { id: 'shoes', label: 'Giày', zoom: 2.35, focusY: 0.24, focusZ: 0, resetYaw: false },
];

export default function ShopPanel({ shop, playerName = 'Bạn', hasPlayer, onBuy, onEquip, onNeedPlayer }) {
  const [tab, setTab] = useState('racket');
  const [brand, setBrand] = useState('all');
  const [pose, setPose] = useState('ready');
  const [stageView, setStageView] = useState({ zoom: 1.0, focusY: 1.0, focusZ: 0, resetYaw: false, preset: 'full', seq: 0 });
  const [liveZoom, setLiveZoom] = useState(1.0);
  const [busyId, setBusyId] = useState(null);
  const [inspectItem, setInspectItem] = useState(null);

  const selectZoomPreset = (p) => {
    if (p.id === 'racket' && pose !== 'ready') setPose('ready');
    setStageView((prev) => ({
      zoom: p.zoom,
      focusY: p.focusY,
      focusZ: p.focusZ ?? 0,
      resetYaw: Boolean(p.resetYaw),
      preset: p.id,
      seq: prev.seq + 1,
    }));
    setLiveZoom(p.zoom);
  };
  const nudgeZoom = (delta) => {
    const next = Math.max(1.0, Math.min(2.6, Number((liveZoom + delta).toFixed(2))));
    const nextFocusY = next <= 1.02 ? 1.0 : stageView.focusY;
    const nextFocusZ = next <= 1.02 ? 0 : stageView.focusZ;
    setStageView((prev) => ({
      zoom: next,
      focusY: nextFocusY,
      focusZ: nextFocusZ,
      resetYaw: false,
      preset: next <= 1.02 ? 'full' : prev.preset,
      seq: prev.seq + 1,
    }));
    setLiveZoom(next);
  };
  // try-on: hovering a card previews it on the figure; tapping pins it (touch has no hover)
  const [hover, setHoverNow] = useState(null);
  // Short delay: moving the mouse across other cards (or the gaps between them) must not flash
  // those shirts, or the equipped one, before the card the player stops on
  const hoverTimer = useRef(0);
  const setHover = (it, wait = 0) => {
    clearTimeout(hoverTimer.current);
    if (wait) hoverTimer.current = setTimeout(() => setHoverNow(it), wait);
    else setHoverNow(it);
  };
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const [pinned, setPinned] = useState({});

  const items = useMemo(() => shop?.items || [], [shop]);
  const caps = { ...DEFAULT_CAPS, ...(shop?.caps || {}) };
  const coins = shop?.coins ?? 0;
  const owned = useMemo(() => new Set(shop?.owned || []), [shop]);
  const equipped = { ...STARTER, ...(shop?.equipped || {}) };

  const visible = useMemo(
    () => items.filter((it) => it.type === tab && (brand === 'all' || it.brand === brand)),
    [items, tab, brand],
  );

  const brandCounts = useMemo(() => {
    const counts = { all: 0, yonex: 0, lining: 0, victor: 0, basic: 0 };
    for (const it of items) {
      if (it.type !== tab) continue;
      counts.all += 1;
      if (counts[it.brand] !== undefined) counts[it.brand] += 1;
    }
    return counts;
  }, [items, tab]);

  const stateOf = (it) => {
    if (!hasPlayer) return 'shop';
    if (equipped[it.type] === it.id) return 'equipped';
    if (it.type === 'shirt' && equipped.shirtAlt === it.id) return 'equipped-alt';
    if (owned.has(it.id) || !it.price) return 'owned';
    return 'shop';
  };

  const catalogMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const worn = { ...equipped, ...pinned, ...(hover ? { [hover.type]: hover.id } : {}) };
  const looks = useMemo(() => [lookOf(worn, catalogMap)], [worn.racket, worn.shoes, worn.shirt, worn.shorts, catalogMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const tryingOn = SLOTS.filter((s) => worn[s] !== equipped[s]);
  const tryItem = (it, pin) => {
    if (pin) setHover(it); // a click shows the item at once
    return pin
      ? setPinned((p) => {
          if (p[it.type] === it.id) {
            const next = { ...p };
            delete next[it.type];
            return next;
          }
          return { ...p, [it.type]: it.id };
        })
      : setHover(it, 140);
  };
  const resetTry = () => {
    setPinned({});
    setHover(null);
  };

  const run = async (item, fn, okText) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await fn?.(item.id);
      setPinned((p) => {
        if (!(item.type in p)) return p;
        const next = { ...p };
        delete next[item.type];
        return next;
      });
      toast.success(okText);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const buy = (item) => (hasPlayer ? run(item, onBuy, `Đã mua ${item.name}`) : onNeedPlayer?.());
  const equip = (item, slot) =>
    run(
      item,
      (id) => onEquip?.(id, slot),
      slot === 'shirtAlt' ? `Đã đặt ${item.name} làm Áo phụ (Sân khách)` : `Đã trang bị ${item.name}`,
    );

  return (
    <section className="shop-panel arcade-shop-shell">
      <div className="shop-layout grid gap-4 lg:grid-cols-[316px_minmax(0,1fr)] xl:grid-cols-[336px_minmax(0,1fr)] lg:items-start">
        {/* Left Glossy Beveled Blue Preview & Equipped Panel */}
        <aside className="shop-fitting lg:sticky lg:top-[84px]">
          {/* Category Tabs inside Left Panel (Active = Vibrant Golden-Amber) */}
          <div className="shop-cat-tabs" role="tablist" aria-label="Loại đồ">
            {TABS.map((t) => {
              const active = t.id === tab;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`shop-cat-tab shop-focus cursor-pointer ${active ? 'is-active' : ''}`}
                >
                  <span className="shop-cat-ico" aria-hidden="true"><GameIcon name={t.icon} /></span>
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="shop-fitting-stage">
            <AthleteStage
              looks={looks}
              names={[playerName || 'Bạn']}
              colors={['#22D3EE']}
              pose={pose}
              view={stageView}
              onZoomChange={(z) => setLiveZoom(z)}
              draggable
              zoomable
            />
            {tryingOn.length > 0 && <span className="shop-fitting-badge">XEM THỬ</span>}
            <div className="shop-zoom-controls" role="group" aria-label="Phóng to thu nhỏ 3D">
              <button
                type="button"
                className="shop-zoom-btn"
                onClick={() => nudgeZoom(-0.3)}
                disabled={liveZoom <= 1.01}
                title="Thu nhỏ"
                aria-label="Thu nhỏ"
              >
                −
              </button>
              <button
                type="button"
                className="shop-zoom-readout tabular-nums"
                onClick={() => selectZoomPreset(ZOOM_PRESETS[0])}
                title="Đưa về toàn thân (1.0×)"
              >
                {liveZoom.toFixed(1)}×
              </button>
              <button
                type="button"
                className="shop-zoom-btn"
                onClick={() => nudgeZoom(0.3)}
                disabled={liveZoom >= 2.59}
                title="Phóng to"
                aria-label="Phóng to"
              >
                +
              </button>
            </div>
          </div>

          {/* Quick Camera Zoom Presets */}
          <div className="shop-pose-row mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Góc nhìn chi tiết">
            {ZOOM_PRESETS.map((z) => {
              const active = stageView.preset === z.id && (z.id !== 'full' ? liveZoom > 1.15 : liveZoom <= 1.15);
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => selectZoomPreset(z)}
                  className={`shop-quick-pill flex-auto cursor-pointer ${active ? 'is-active' : ''}`}
                >
                  {z.label}
                </button>
              );
            })}
          </div>

          {/* Quick 3D Pose Presets */}
          <div className="shop-pose-row mt-1.5 grid grid-cols-4 gap-1.5" role="group" aria-label="Tư thế xem thử 3D">
            {POSE_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPose(p.id)}
                className={`shop-quick-pill is-pose cursor-pointer ${pose === p.id ? 'is-active' : ''}`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Equipped Gear Summary Table */}
          <ul className="shop-fitting-list">
            {SLOTS.map((s) => {
              const it = catalogMap.get(worn[s]);
              const mine = worn[s] === equipped[s];
              return (
                <li key={s} className={mine ? '' : 'is-try'}>
                  <span className="shop-fitting-slot">{s === 'shirt' ? 'Áo chính' : TABS.find((t) => t.id === s)?.label}</span>
                  <span className="shop-fitting-name">{it?.name || '—'}</span>
                </li>
              );
            })}
            {equipped.shirtAlt && (
              <li
                className="cursor-pointer hover:bg-white/10"
                title="Nhấn để xem thử Áo phụ (dùng khi trùng màu áo đối thủ)"
                onClick={() => {
                  const alt = catalogMap.get(equipped.shirtAlt);
                  if (alt) tryItem(alt, true);
                }}
              >
                <span className="shop-fitting-slot !text-sky-300">Áo phụ</span>
                <span className="shop-fitting-name">{catalogMap.get(equipped.shirtAlt)?.name || '—'}</span>
              </li>
            )}
          </ul>

          {tryingOn.length > 0 ? (
            <button type="button" className="shop-btn shop-btn-equip mt-2.5 cursor-pointer" onClick={resetTry}>
              Bỏ xem thử
            </button>
          ) : (
            <p className="shop-fitting-hint">
              <span className="shop-fitting-hint-ico" aria-hidden="true">i</span>
              <span>Chạm hoặc di chuột vào món đồ để mặc thử. Kéo ngang để xoay nhân vật.</span>
            </p>
          )}
        </aside>

        {/* Right Column: Brand Filters + Glossy Beveled Item Grid */}
        <div className="min-w-0 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-end gap-2" role="group" aria-label="Lọc theo hãng">
            {BRANDS.map((b) => {
              const active = b.id === brand;
              const count = brandCounts[b.id] ?? 0;
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBrand(b.id)}
                  className={`shop-brand-badge shop-brand-${b.id} shop-focus ${active ? 'is-active' : ''}`}
                >
                  {b.id === 'all' ? (
                    <span className="shop-brand-all-label">⊞ {b.label}</span>
                  ) : (
                    <BrandMark brand={b.id} size={17} />
                  )}
                  <span className="shop-brand-count tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          {visible.length === 0 ? (
            <div className="arcade-empty-panel py-12 text-center text-sm text-sky-100/80">
              Chưa có món nào của hãng này trong mục này.
            </div>
          ) : (
            <div className="shop-grid">
              {visible.map((it) => (
                <ProductCard
                  key={it.id}
                  item={it}
                  caps={caps}
                  state={stateOf(it)}
                  coins={coins}
                  hasPlayer={hasPlayer}
                  busy={busyId === it.id}
                  onBuy={buy}
                  onEquip={equip}
                  onNeedPlayer={onNeedPlayer}
                  onTry={tryItem}
                  onTryEnd={() => setHover(null, 220)}
                  onInspect={(item) => setInspectItem(item)}
                  trying={pinned[it.type] === it.id}
                />
              ))}
            </div>
          )}

          <p className="mt-1 text-[11px] leading-relaxed text-sky-100/70">
            Chạm hoặc di chuột vào món đồ để xem thông số. Thông số tham khảo. Chỉ số đồ có tác dụng khi đấu máy và đấu giao hữu, không
            áp dụng cho trận xếp hạng.
          </p>
        </div>
      </div>

      {inspectItem && (
        <GearInspectModal
          item={inspectItem}
          state={stateOf(inspectItem)}
          coins={coins}
          hasPlayer={hasPlayer}
          caps={caps}
          busy={busyId === inspectItem.id}
          playerName={playerName}
          equipped={equipped}
          catalogMap={catalogMap}
          BrandMark={BrandMark}
          GearArt={GearArt}
          specRows={SPEC_ROWS}
          specBars={SPEC_BARS}
          statLabel={STAT_LABEL}
          defaultCaps={DEFAULT_CAPS}
          onClose={() => setInspectItem(null)}
          onBuy={buy}
          onEquip={equip}
        />
      )}
    </section>
  );
}
