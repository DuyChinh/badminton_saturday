import { useId, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import AthleteStage from './AthleteStage';
import { lookOf, SLOTS } from '../../game/gearUtil';

// In-game gear shop. Data comes from GET /api/game/shop; buying and equipping go through the
// onBuy / onEquip callbacks the page passes in. Brand marks and gear art are drawn here in SVG,
// no logo files are used.

const TABS = [
  { id: 'racket', label: 'Vợt' },
  { id: 'shoes', label: 'Giày' },
  { id: 'shirt', label: 'Áo' },
  { id: 'shorts', label: 'Quần' },
];

const BRANDS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'yonex', label: 'Yonex' },
  { id: 'lining', label: 'Li-Ning' },
  { id: 'victor', label: 'Victor' },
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

const STARTER = { racket: 'basic-racket', shoes: 'basic-shoes', shirt: 'basic-shirt', shorts: 'basic-shorts' };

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
    <svg width={(h * 34) / 20} height={h} viewBox="0 0 34 20" role="img" aria-label="CLB" className="shop-brandmark">
      <rect x="0.5" y="0.5" width="33" height="19" rx="4" fill="#4B5563" stroke="rgba(255,255,255,0.2)" />
      <text x="17" y="14" textAnchor="middle" fill="#E5E7EB" fontFamily="'Helvetica Neue', Arial, sans-serif" fontWeight="800" fontSize="10.5" letterSpacing="0.8">
        CLB
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Gear illustrations

function RacketArt({ color, accent, id }) {
  const light = shade(color, 0.35);
  const dark = shade(color, -0.35);
  const stringX = [];
  const stringY = [];
  for (let x = 45; x <= 75; x += 3) stringX.push(x);
  for (let y = 9; y <= 56; y += 3) stringY.push(y);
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

function ShoeArt({ color, accent, id }) {
  const light = shade(color, 0.4);
  const dark = shade(color, -0.25);
  const isLight = luminance(color) > 0.7;
  const lace = isLight ? shade(accent, -0.1) : '#F8FAFC';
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
      {/* outsole */}
      <path d="M12 85 L108 85 Q113 85 111.5 89 Q110 93 103 93 L21 93 Q12 93 12 88 Z" fill="#3A2A22" />
      <path d="M20 93 L103 93" stroke="rgba(255,255,255,0.12)" strokeWidth="0.6" />
      {/* midsole */}
      <path d="M12 75 L110 75 Q114 80 109 85 L14 85 Q9.5 80 12 75 Z" fill={`url(#${id}-mid)`} />
      <path d="M40 79 Q62 82 96 78" fill="none" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
      {/* upper */}
      <path
        d="M13 75 Q11 57 19 47 L33 43.5 Q44 42 50 49 Q60 57 76 59.5 L95 63.5 Q109 67 110.5 75 Z"
        fill={`url(#${id}-upper)`}
        stroke="rgba(0,0,0,0.18)"
        strokeWidth="0.5"
      />
      {/* heel counter */}
      <path d="M13 75 Q11 57 19 47 L25 46 Q22 61 28 75 Z" fill={dark} opacity="0.85" />
      <path d="M17 52 L22 50" stroke={accent} strokeWidth="2" strokeLinecap="round" />
      {/* toe cap */}
      <path d="M91 62.8 Q108 66 110.5 75 L88 75 Q85.5 68 91 62.8 Z" fill={shade(color, isLight ? -0.08 : 0.12)} />
      <path d="M88 75 Q85.5 68 91 62.8" fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth="0.6" />
      {/* side stripe */}
      <path d="M30 71 Q58 73 90 57 L93 59 Q62 77 30 74.5 Z" fill={accent} />
      <path d="M36 66 Q56 66 78 57.5 L80 59 Q58 69 36 68.6 Z" fill={accent} opacity="0.55" />
      {/* collar */}
      <path d="M20 47.5 Q34 42 49 50 Q36 46.5 21 50.5 Z" fill="#111827" opacity="0.7" />
      {/* laces */}
      {[0, 1, 2, 3, 4].map((i) => {
        const x = 52 + i * 5.2;
        const y = 51.2 + i * 1.9;
        return <path key={i} d={`M${x} ${y} L${x + 4.5} ${y + 4.4}`} stroke={lace} strokeWidth="1.5" strokeLinecap="round" />;
      })}
      {/* highlight */}
      <path d="M24 50 Q40 47 52 55" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.9" strokeLinecap="round" />
    </>
  );
}

function ShirtArt({ color, accent, id }) {
  const light = shade(color, 0.3);
  const dark = shade(color, -0.3);
  return (
    <>
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.55" stopColor={color} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <path d="M37 24 L50 19 Q60 27 70 19 L83 24 L105 39 L95 55 L84 49 L84 101 Q60 105 36 101 L36 49 L25 55 L15 39 Z" />
        </clipPath>
        <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <ellipse cx="60" cy="108" rx="30" ry="3.5" fill="#000" opacity="0.3" filter={`url(#${id}-blur)`} />
      <path
        d="M37 24 L50 19 Q60 27 70 19 L83 24 L105 39 L95 55 L84 49 L84 101 Q60 105 36 101 L36 49 L25 55 L15 39 Z"
        fill={`url(#${id}-body)`}
      />
      <g clipPath={`url(#${id}-clip)`}>
        {/* side panels */}
        <path d="M36 52 L43 50 L43 104 L36 104 Z" fill={accent} opacity="0.9" />
        <path d="M84 52 L77 50 L77 104 L84 104 Z" fill={accent} opacity="0.9" />
        {/* sleeve cuffs */}
        <path d="M14 41 L26 57 L30 54.5 L18 38 Z" fill={accent} />
        <path d="M106 41 L94 57 L90 54.5 L102 38 Z" fill={accent} />
        {/* soft fold shading */}
        <path d="M46 60 Q60 66 74 60 L74 104 L46 104 Z" fill="rgba(0,0,0,0.08)" />
        <path d="M40 30 Q48 28 52 40" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" strokeLinecap="round" />
      </g>
      {/* polo collar + placket */}
      <path d="M49 18.5 Q60 26.5 71 18.5 L74 21 L64 33 L60 28 L56 33 L46 21 Z" fill={accent} />
      <path d="M58.2 28.5 L61.8 28.5 L61.8 42 L58.2 42 Z" fill={shade(color, -0.15)} />
      <circle cx="60" cy="33" r="0.9" fill={accent} />
      <circle cx="60" cy="38" r="0.9" fill={accent} />
      <path d="M37 24 L50 19 Q60 27 70 19 L83 24 L105 39 L95 55 L84 49 L84 101 Q60 105 36 101 L36 49 L25 55 L15 39 Z" fill="none" stroke="rgba(0,0,0,0.2)" strokeWidth="0.6" />
    </>
  );
}

function ShortsArt({ color, accent, id }) {
  const light = shade(color, 0.28);
  const dark = shade(color, -0.3);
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
      {/* drawstring */}
      <path d="M57 37 Q55 44 53 47 M63 37 Q65 44 67 47" fill="none" stroke={accent} strokeWidth="1.1" strokeLinecap="round" />
      <path d={outline} fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="0.6" />
    </>
  );
}

export function GearArt({ item, size = 120 }) {
  const id = useSvgId();
  if (!item) return null;
  const color = item.look?.color || '#9CA3AF';
  const accent = item.look?.accent || '#E5E7EB';
  const Art = { racket: RacketArt, shoes: ShoeArt, shirt: ShirtArt, shorts: ShortsArt }[item.type] || RacketArt;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={item.name} className="shop-art">
      <Art color={color} accent={accent} id={id} />
    </svg>
  );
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

function SpecPanel({ item, caps }) {
  const rows = SPEC_ROWS[item.type] || [];
  const bars = SPEC_BARS[item.type] || [];
  return (
    <div className="shop-spec">
      <div className="shop-spec-title">Thông số</div>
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

function ProductCard({ item, caps, state, coins, hasPlayer, busy, onBuy, onEquip, onNeedPlayer, onTry, onTryEnd, trying }) {
  const [open, setOpen] = useState(false);
  const color = item.look?.color || '#9CA3AF';
  const accent = item.look?.accent || '#E5E7EB';
  const free = !item.price;
  const toggle = () => setOpen((o) => !o);

  let button;
  if (state === 'equipped') {
    button = (
      <button type="button" className="shop-btn shop-btn-equipped" disabled>
        ✓ Đang dùng
      </button>
    );
  } else if (state === 'owned') {
    button = (
      <button type="button" className="btn-secondary shop-btn" disabled={busy} onClick={() => onEquip(item)}>
        {busy ? 'Đang trang bị…' : 'Trang bị'}
      </button>
    );
  } else if (!hasPlayer) {
    button = (
      <button type="button" className="btn-primary btn-quiet shop-btn" onClick={onNeedPlayer}>
        {free ? 'Nhận miễn phí' : `Mua · ${fmt(item.price)} xu`}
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
      <button type="button" className="btn-primary btn-quiet shop-btn" disabled={busy} onClick={() => onBuy(item)}>
        {busy ? 'Đang mua…' : free ? 'Nhận miễn phí' : `Mua · ${fmt(item.price)} xu`}
      </button>
    );
  }

  return (
    <article
      className={`shop-card ${open ? 'is-open' : ''} ${state === 'equipped' ? 'is-equipped' : ''} ${trying ? 'is-trying' : ''}`}
      style={{ '--shop-c': color, '--shop-a': accent }}
      onMouseEnter={() => onTry?.(item)}
      onMouseLeave={() => {
        setOpen(false);
        onTryEnd?.();
      }}
      onFocus={() => onTry?.(item)}
      onClick={() => onTry?.(item, true)}
    >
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
            <BrandMark brand={item.brand} size={16} />
            {state === 'equipped' && <span className="shop-tag shop-tag-on">Đang dùng</span>}
            {state === 'owned' && <span className="shop-tag">Đã có</span>}
          </div>
          <GearArt item={item} size={120} />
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
        <SpecPanel item={item} caps={caps} />
      </div>
      <div className="shop-foot">{button}</div>
    </article>
  );
}

// ---------------------------------------------------------------------------

const errMsg = (err) => err?.response?.data?.message || err?.message || 'Có lỗi xảy ra, thử lại sau.';

export default function ShopPanel({ shop, hasPlayer, onBuy, onEquip, onNeedPlayer }) {
  const [tab, setTab] = useState('racket');
  const [brand, setBrand] = useState('all');
  const [busyId, setBusyId] = useState(null);
  // try-on: hovering a card previews it on the figure; tapping pins it (touch has no hover)
  const [hover, setHover] = useState(null);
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

  const stateOf = (it) => {
    if (!hasPlayer) return 'shop';
    if (equipped[it.type] === it.id) return 'equipped';
    if (owned.has(it.id) || !it.price) return 'owned';
    return 'shop';
  };

  const catalogMap = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const worn = { ...equipped, ...pinned, ...(hover ? { [hover.type]: hover.id } : {}) };
  const looks = useMemo(() => [lookOf(worn, catalogMap)], [worn.racket, worn.shoes, worn.shirt, worn.shorts, catalogMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const tryingOn = SLOTS.filter((s) => worn[s] !== equipped[s]);
  const tryItem = (it, pin) => (pin ? setPinned((p) => (p[it.type] === it.id ? { ...p, [it.type]: undefined } : { ...p, [it.type]: it.id })) : setHover(it));
  const resetTry = () => {
    setPinned({});
    setHover(null);
  };

  const run = async (item, fn, okText) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await fn?.(item.id);
      toast.success(okText);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  };

  const buy = (item) => (hasPlayer ? run(item, onBuy, `Đã mua ${item.name}`) : onNeedPlayer?.());
  const equip = (item) => run(item, onEquip, `Đã trang bị ${item.name}`);

  return (
    <section className="glass-card p-5 shop-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-main leading-tight">Cửa hàng</h2>
          <p className="text-sm text-muted mt-0.5">Thắng trận để nhận xu, sắm đồ xịn từ các hãng.</p>
        </div>
        {hasPlayer && (
          <div className="shop-coins" title="Số xu của bạn">
            <span aria-hidden="true">💰</span>
            <span className="font-display tabular-nums">{fmt(coins)}</span>
            <span className="shop-coins-unit">xu</span>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-surface p-1 border border-border-color" role="tablist" aria-label="Loại đồ">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === tab}
              onClick={() => setTab(t.id)}
              className={`shop-focus rounded-lg px-3.5 py-1.5 text-sm font-bold transition-colors cursor-pointer ${
                t.id === tab ? 'bg-primary text-white shadow' : 'text-muted hover:text-main'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Lọc theo hãng">
          {BRANDS.map((b) => (
            <button
              key={b.id}
              type="button"
              aria-pressed={b.id === brand}
              onClick={() => setBrand(b.id)}
              className={`shop-filter shop-focus ${b.id === brand ? 'is-active' : ''}`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)] lg:items-start">
      <aside className="shop-fitting lg:sticky lg:top-[92px]">
        <div className="shop-fitting-stage">
          <AthleteStage looks={looks} names={['Bạn']} colors={['#10B981']} draggable />
          {tryingOn.length > 0 && <span className="shop-fitting-badge">XEM THỬ</span>}
        </div>
        <ul className="shop-fitting-list">
          {SLOTS.map((s) => {
            const it = catalogMap.get(worn[s]);
            const mine = worn[s] === equipped[s];
            return (
              <li key={s} className={mine ? '' : 'is-try'}>
                <span className="shop-fitting-slot">{TABS.find((t) => t.id === s)?.label}</span>
                <span className="shop-fitting-name">{it?.name || '—'}</span>
              </li>
            );
          })}
        </ul>
        {tryingOn.length > 0 ? (
          <button type="button" className="btn-secondary shop-btn mt-2" onClick={resetTry}>Bỏ xem thử</button>
        ) : (
          <p className="mt-2 text-[11px] text-muted leading-snug">Rê chuột hoặc chạm vào món đồ để mặc thử. Kéo ngang để xoay nhân vật.</p>
        )}
      </aside>
      <div className="min-w-0">
      {visible.length === 0 ? (
        <div className="py-10 text-center text-sm text-muted">Chưa có món nào của hãng này trong mục này.</div>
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
              onTryEnd={() => setHover(null)}
              trying={pinned[it.type] === it.id}
            />
          ))}
        </div>
      )}
      </div>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-muted">
        Di chuột hoặc chạm vào món đồ để xem thông số. Thông số tham khảo. Chỉ số đồ có tác dụng khi đấu máy và đấu giao hữu, không
        áp dụng cho trận xếp hạng.
      </p>
    </section>
  );
}
