import { useEffect } from 'react';
import { MAX_TOURNAMENT_STARS } from '../../game/tournaments';

const QUICK_TABS = [
  { id: 'bots', label: 'Giải đấu', emoji: '🏆' },
  { id: 'practice', label: 'Tập luyện', emoji: '🏸' },
  { id: 'shop', label: 'Cửa hàng', emoji: '🛍️' },
  { id: 'online', label: 'Online', emoji: '⚔️' },
  { id: 'leaderboard', label: 'BXH', emoji: '🏅' },
];

export default function ArenaScreen({
  screenId,
  title,
  subtitle,
  icon,
  coins = 0,
  stars = 0,
  isFullscreen = false,
  onToggleFullscreen,
  onBack,
  onHome,
  onNavigate,
  maxWidth = 'max-w-7xl',
  fullStage = false,
  children,
}) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onBack?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  return (
    <div className={`arena-screen ${fullStage ? 'is-arcade-stage' : ''}`} role="region" aria-label={title}>
      {/* Ambient BWF stadium backdrop */}
      <div className="arena-screen-bg" aria-hidden="true">
        {fullStage ? (
          <div className="tour-arena-stage-bg">
            <svg viewBox="0 0 1440 820" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
              <defs>
                <linearGradient id="tourBgSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#050c15" />
                  <stop offset="46%" stopColor="#0b1a2b" />
                  <stop offset="100%" stopColor="#06111d" />
                </linearGradient>
                <radialGradient id="tourCenterGlow" cx="50%" cy="42%" r="54%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.22" />
                  <stop offset="46%" stopColor="#0ea5e9" stopOpacity="0.07" />
                  <stop offset="100%" stopColor="#06101b" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="tourBeamL" x1="0.18" y1="0" x2="0.68" y2="1">
                  <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.30" />
                  <stop offset="48%" stopColor="#38bdf8" stopOpacity="0.09" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="tourBeamR" x1="0.82" y1="0" x2="0.32" y2="1">
                  <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.30" />
                  <stop offset="48%" stopColor="#38bdf8" stopOpacity="0.09" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="tourCourtFloor" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0d3b38" stopOpacity="0.54" />
                  <stop offset="45%" stopColor="#145a50" stopOpacity="0.66" />
                  <stop offset="100%" stopColor="#071e24" stopOpacity="0.94" />
                </linearGradient>
                <pattern id="tourNetMesh" width="14" height="14" patternUnits="userSpaceOnUse">
                  <path d="M 14 0 L 0 0 0 14" fill="none" stroke="#e2e8f0" strokeOpacity="0.16" strokeWidth="0.9" />
                </pattern>
                <filter id="tourArenaBlur" x="-5%" y="-5%" width="110%" height="110%">
                  <feGaussianBlur stdDeviation="1.4" />
                </filter>
              </defs>
              <rect width="1440" height="820" fill="url(#tourBgSky)" />

              {/* Softly blurred BWF arena stands, court & net for atmospheric spatial depth */}
              <g filter="url(#tourArenaBlur)">
                {/* Subtle tiered dark bleachers on left, right & far back */}
                <g opacity="0.54" fill="#0b1b2d" stroke="#1b3957" strokeWidth="1">
                  <polygon points="0,185 370,305 370,555 0,685" />
                  <polygon points="1440,185 1070,305 1070,555 1440,685" />
                  <rect x="370" y="305" width="700" height="195" fill="#091626" />
                  {[0, 1, 2, 3, 4, 5, 6].map((row) => (
                    <g key={row} opacity={0.58 - row * 0.05}>
                      <line x1="0" y1={220 + row * 44} x2="370" y2={322 + row * 26} stroke="#23476b" strokeDasharray="16 6" strokeWidth="3.5" />
                      <line x1="1440" y1={220 + row * 44} x2="1070" y2={322 + row * 26} stroke="#23476b" strokeDasharray="16 6" strokeWidth="3.5" />
                      <line x1="370" y1={322 + row * 26} x2="1070" y2={322 + row * 26} stroke="#1d3c5c" strokeDasharray="14 6" strokeWidth="2.5" />
                    </g>
                  ))}
                </g>

                {/* Perspective emerald badminton court in lower center */}
                <g opacity="0.88">
                  <polygon points="280,518 1160,518 1440,820 0,820" fill="url(#tourCourtFloor)" />
                  {/* Side court surround boards */}
                  <polygon points="250,518 286,518 186,610 144,610" fill="#0e3a4c" opacity="0.7" />
                  <polygon points="1154,518 1190,518 1296,610 1254,610" fill="#0e3a4c" opacity="0.7" />
                  {/* Crisp perspective court lines */}
                  <g stroke="#e2f8f3" strokeOpacity="0.28" strokeWidth="2.2" fill="none">
                    <polygon points="395,548 1045,548 1280,820 160,820" />
                    <line x1="435" y1="548" x2="230" y2="820" />
                    <line x1="1005" y1="548" x2="1210" y2="820" />
                    <line x1="720" y1="548" x2="720" y2="820" />
                    <line x1="340" y1="628" x2="1100" y2="628" />
                    <line x1="255" y1="735" x2="1185" y2="735" />
                  </g>
                  {/* Badminton net mesh + top tape + posts */}
                  <rect x="330" y="452" width="780" height="72" fill="url(#tourNetMesh)" />
                  <rect x="330" y="452" width="780" height="72" fill="#e2e8f0" fillOpacity="0.04" />
                  <line x1="330" y1="452" x2="1110" y2="452" stroke="#f8fafc" strokeOpacity="0.38" strokeWidth="3.5" />
                  {/* Left & right net posts with weighted bases */}
                  <rect x="325" y="450" width="6" height="106" fill="#475569" opacity="0.72" />
                  <rect x="308" y="544" width="38" height="16" rx="3" fill="#1e3a5f" opacity="0.82" />
                  <rect x="1109" y="450" width="6" height="106" fill="#475569" opacity="0.72" />
                  <rect x="1094" y="544" width="38" height="16" rx="3" fill="#1e3a5f" opacity="0.82" />
                </g>
              </g>

              {/* Volumetric overhead stadium spotlight beams & floodlight clusters */}
              <polygon points="110,0 410,0 790,680 260,680" fill="url(#tourBeamL)" />
              <polygon points="1030,0 1330,0 1180,680 650,680" fill="url(#tourBeamR)" />
              <ellipse cx="720" cy="360" rx="640" ry="330" fill="url(#tourCenterGlow)" />

              {/* Overhead stadium floodlight rigs */}
              {[240, 1200].map((bx, idx) => (
                <g key={bx} transform={`translate(${bx}, 86) rotate(${idx === 0 ? 24 : -24})`} opacity="0.65">
                  <rect x="-56" y="-12" width="112" height="24" rx="6" fill="#0f243a" stroke="#38bdf8" strokeOpacity="0.35" />
                  {[-38, -19, 0, 19, 38].map((lx) => (
                    <circle key={lx} cx={lx} cy="0" r="4.5" fill="#e0f2fe" />
                  ))}
                </g>
              ))}
            </svg>
            <div className="tour-arena-vignette" />
          </div>
        ) : (
          <>
            <div className="arena-screen-glow-a" />
            <div className="arena-screen-glow-b" />
            <div className="arena-screen-grid" />
          </>
        )}
      </div>

      {/* Top Navigation Bar (Back | Home | Title | Quick Switch | Stars & Coins HUD) */}
      <header className="arena-screen-topbar">
        <div className="arena-screen-topbar-inner">
          {/* Left: Back + Home */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={onBack}
              className="arena-nav-btn"
              title="Quay lại màn hình trước (Esc)"
            >
              <svg className="w-4 h-4 shrink-0 text-sky-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              <span>Quay lại</span>
            </button>

            <button
              type="button"
              onClick={onHome}
              className="arena-nav-btn arena-nav-home"
              title="Về màn hình chính (Sảnh 3D)"
            >
              <svg className="w-4 h-4 shrink-0 text-emerald-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5L12 3l9 7.5M5 9.5V20a1 1 0 001 1h4v-6h4v6h4a1 1 0 001-1V9.5" />
              </svg>
              <span className="hidden sm:inline">Home</span>
            </button>
          </div>

          {/* Center-Left: Screen Title */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {icon &&
              (typeof icon === 'string' && icon.startsWith('/') ? (
                <img src={icon} alt="" className="w-8 h-8 sm:w-9 sm:h-9 object-contain shrink-0 drop-shadow" draggable="false" />
              ) : (
                <span className="text-xl sm:text-2xl leading-none shrink-0">{icon}</span>
              ))}
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-lg font-black text-white m-0 leading-tight truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden md:block text-[11.5px] text-slate-300/75 m-0 mt-0.5 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Desktop Quick Screen Switcher */}
          {onNavigate && (
            <nav className="hidden xl:flex items-center gap-1 rounded-full bg-white/[0.04] border border-white/10 p-1 shrink-0" aria-label="Chuyển nhanh">
              {QUICK_TABS.map((tab) => {
                const active = screenId === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onNavigate(tab.id)}
                    className={`rounded-full px-3 py-1 text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-emerald-400 text-slate-950 shadow-[0_2px_10px_rgba(52,211,153,0.4)]'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <span>{tab.emoji}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right: Live Stars + Coins + Fullscreen */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate?.('bots')}
              className="arena-stat-pill is-stars"
              title={`Tổng số sao giải đấu: ${stars}/${MAX_TOURNAMENT_STARS} ★`}
            >
              <span className="text-amber-300 text-sm leading-none">★</span>
              <span className="font-mono text-xs sm:text-sm font-black text-amber-200 tabular-nums">
                {stars}
              </span>
              <span className="hidden sm:inline text-[10px] font-bold text-amber-200/70">/{MAX_TOURNAMENT_STARS}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('shop')}
              className="arena-stat-pill is-coins"
              title="Số xu hiện có — bấm để vào Cửa hàng"
            >
              <span className="text-sm leading-none">💰</span>
              <span className="font-mono text-xs sm:text-sm font-black text-amber-300 tabular-nums">
                {Number(coins || 0).toLocaleString('vi-VN')}
              </span>
            </button>

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="hidden sm:inline-flex arena-nav-btn !px-2.5"
                title={isFullscreen ? 'Thu nhỏ màn hình (F11)' : 'Toàn màn hình (F11)'}
              >
                <span className="text-sm leading-none">{isFullscreen ? '⤓' : '⛶'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Scrollable or Full-Stage Screen Content */}
      <main className={`arena-screen-body ${fullStage ? 'flex flex-col' : ''}`}>
        {fullStage ? (
          <div className="w-full max-w-6xl mx-auto flex-1 flex flex-col px-3 sm:px-6 py-3 sm:py-4">
            {children}
          </div>
        ) : (
          <div className={`w-full ${maxWidth} mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7`}>
            {children}
          </div>
        )}
      </main>
    </div>
  );
}
