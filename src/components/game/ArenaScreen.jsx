import { useEffect } from 'react';
import { MAX_TOURNAMENT_STARS } from '../../game/tournaments';

const QUICK_TABS = [
  { id: 'bots', label: 'Giải đấu', emoji: '🏆' },
  { id: 'practice', label: 'Tập luyện', emoji: '🏸' },
  { id: 'shop', label: 'Cửa hàng', emoji: '🛒' },
  { id: 'online', label: 'Online', emoji: '🌐' },
  { id: 'leaderboard', label: 'BXH', emoji: '📊' },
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
      {/* Vibrant Arcade Blue Stadium Backdrop (shared across all screens) */}
      <div className="arena-screen-bg" aria-hidden="true">
        <div className="tour-arena-stage-bg">
          <svg viewBox="0 0 1440 820" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
            <defs>
              <linearGradient id="arcadeBgSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0f3264" />
                <stop offset="42%" stopColor="#1a5496" />
                <stop offset="76%" stopColor="#14447d" />
                <stop offset="100%" stopColor="#0c2b52" />
              </linearGradient>
              <radialGradient id="arcadeCenterGlow" cx="50%" cy="32%" r="58%">
                <stop offset="0%" stopColor="#7dd3fc" stopOpacity="0.34" />
                <stop offset="48%" stopColor="#38bdf8" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#0f3264" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="arcadeBeamL" x1="0.16" y1="0" x2="0.66" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.36" />
                <stop offset="45%" stopColor="#7dd3fc" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="arcadeBeamR" x1="0.84" y1="0" x2="0.34" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.36" />
                <stop offset="45%" stopColor="#7dd3fc" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="arcadeCourtFloor" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#187a68" stopOpacity="0.72" />
                <stop offset="45%" stopColor="#1f927a" stopOpacity="0.82" />
                <stop offset="100%" stopColor="#0f5349" stopOpacity="0.96" />
              </linearGradient>
              <pattern id="arcadeNetMesh" width="14" height="14" patternUnits="userSpaceOnUse">
                <path d="M 14 0 L 0 0 0 14" fill="none" stroke="#f1f5f9" strokeOpacity="0.22" strokeWidth="0.9" />
              </pattern>
              <filter id="arcadeArenaBlur" x="-5%" y="-5%" width="110%" height="110%">
                <feGaussianBlur stdDeviation="2.0" />
              </filter>
            </defs>
            <rect width="1440" height="820" fill="url(#arcadeBgSky)" />

            {/* Softly blurred lively stadium bleachers, crowd accents, court & net */}
            <g filter="url(#arcadeArenaBlur)">
              <g opacity="0.62" fill="#133d73" stroke="#3b82f6" strokeOpacity="0.32" strokeWidth="1.2">
                <polygon points="0,165 375,288 375,545 0,675" />
                <polygon points="1440,165 1065,288 1065,545 1440,675" />
                <rect x="375" y="288" width="690" height="202" fill="#103666" />
                {[0, 1, 2, 3, 4, 5, 6].map((row) => (
                  <g key={row} opacity={0.68 - row * 0.05}>
                    <line x1="0" y1={202 + row * 44} x2="375" y2={308 + row * 25} stroke="#60a5fa" strokeOpacity="0.42" strokeDasharray="16 8" strokeWidth="4" />
                    <line x1="1440" y1={202 + row * 44} x2="1065" y2={308 + row * 25} stroke="#60a5fa" strokeOpacity="0.42" strokeDasharray="16 8" strokeWidth="4" />
                    <line x1="375" y1={308 + row * 25} x2="1065" y2={308 + row * 25} stroke="#93c5fd" strokeOpacity="0.32" strokeDasharray="14 8" strokeWidth="3" />
                  </g>
                ))}
              </g>

              {/* Soft colorful crowd bokeh highlights in the stands */}
              <g opacity="0.38">
                {[
                  [90, 290, '#facc15'], [155, 315, '#fb7185'], [230, 340, '#38bdf8'], [305, 365, '#4ade80'],
                  [1350, 290, '#f97316'], [1285, 315, '#38bdf8'], [1210, 340, '#facc15'], [1135, 365, '#a855f7'],
                  [460, 348, '#facc15'], [565, 342, '#38bdf8'], [680, 354, '#fb7185'], [810, 346, '#4ade80'], [940, 352, '#f97316'],
                ].map(([cx, cy, fill], i) => (
                  <circle key={i} cx={cx} cy={cy} r="7" fill={fill} />
                ))}
              </g>

              {/* Perspective vibrant emerald badminton court in lower area */}
              <g opacity="0.92">
                <polygon points="240,515 1200,515 1440,820 0,820" fill="url(#arcadeCourtFloor)" />
                {/* Side sponsor boards */}
                <polygon points="200,515 246,515 142,610 95,610" fill="#1d4ed8" opacity="0.65" />
                <polygon points="1194,515 1240,515 1345,610 1298,610" fill="#1d4ed8" opacity="0.65" />
                {/* Crisp white court lines */}
                <g stroke="#ecfdf5" strokeOpacity="0.46" strokeWidth="2.4" fill="none">
                  <polygon points="370,545 1070,545 1310,820 130,820" />
                  <line x1="415" y1="545" x2="205" y2="820" />
                  <line x1="1025" y1="545" x2="1235" y2="820" />
                  <line x1="720" y1="545" x2="720" y2="820" />
                  <line x1="312" y1="628" x2="1128" y2="628" />
                  <line x1="224" y1="736" x2="1216" y2="736" />
                </g>
                {/* Badminton net mesh + white tape + posts */}
                <rect x="315" y="446" width="810" height="74" fill="url(#arcadeNetMesh)" />
                <rect x="315" y="446" width="810" height="74" fill="#e0f2fe" fillOpacity="0.06" />
                <line x1="315" y1="446" x2="1125" y2="446" stroke="#ffffff" strokeOpacity="0.54" strokeWidth="3.5" />
                <rect x="310" y="444" width="6" height="108" fill="#93c5fd" opacity="0.72" />
                <rect x="294" y="540" width="38" height="16" rx="3" fill="#1e40af" opacity="0.85" />
                <rect x="1124" y="444" width="6" height="108" fill="#93c5fd" opacity="0.72" />
                <rect x="1108" y="540" width="38" height="16" rx="3" fill="#1e40af" opacity="0.85" />
              </g>
            </g>

            {/* Volumetric overhead stadium spotlight beams & floodlight clusters */}
            <polygon points="90,0 410,0 810,700 240,700" fill="url(#arcadeBeamL)" />
            <polygon points="1030,0 1350,0 1200,700 630,700" fill="url(#arcadeBeamR)" />
            <ellipse cx="720" cy="300" rx="690" ry="340" fill="url(#arcadeCenterGlow)" />

            {/* Overhead stadium floodlight banks */}
            {[230, 1210].map((bx, idx) => (
              <g key={bx} transform={`translate(${bx}, 86) rotate(${idx === 0 ? 22 : -22})`} opacity="0.88">
                <rect x="-64" y="-15" width="128" height="30" rx="8" fill="#12396b" stroke="#93c5fd" strokeOpacity="0.6" strokeWidth="1.5" />
                {[-44, -22, 0, 22, 44].map((lx) => (
                  <g key={lx}>
                    <circle cx={lx} cy="-4" r="5" fill="#ffffff" />
                    <circle cx={lx} cy="6" r="4" fill="#bae6fd" />
                  </g>
                ))}
              </g>
            ))}
          </svg>
          <div className="tour-arena-vignette" />
        </div>
      </div>

      {/* Shared Arcade Sports Glossy Blue Top Header */}
      <header className="arena-screen-topbar">
        <div className="arena-screen-topbar-inner">
          {/* Left: Glossy Blue Circle Back + Icon + Bold Title + Dot Matrix Accent */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBack}
              className="arcade-circle-btn shrink-0"
              title="Quay lại màn hình trước (Esc)"
              aria-label="Quay lại"
            >
              <svg className="w-5 h-5 text-white drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 12H5m0 0l6 6m-6-6l6-6" />
              </svg>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              {icon &&
                (typeof icon === 'string' && icon.startsWith('/') ? (
                  <img
                    src={icon}
                    alt=""
                    className="w-9 h-9 sm:w-10 sm:h-10 object-contain shrink-0 drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]"
                    draggable="false"
                  />
                ) : (
                  <span className="text-2xl sm:text-3xl leading-none shrink-0 drop-shadow">{icon}</span>
                ))}
              <div className="min-w-0 flex items-center gap-3">
                <div className="min-w-0">
                  <h1 className="arcade-header-title text-sm sm:text-xl font-black text-white m-0 uppercase tracking-wide truncate">
                    {title}
                  </h1>
                  {subtitle && (
                    <p className="hidden 2xl:block text-[11px] text-sky-100/75 m-0 leading-snug truncate">
                      {subtitle}
                    </p>
                  )}
                </div>
                <div className="arcade-title-dots hidden lg:block shrink-0" aria-hidden="true" />
              </div>
            </div>
          </div>

          {/* Center-Right: Glossy Beveled Pill Tab Bar with Golden-Amber Active Tab */}
          {onNavigate && (
            <nav className="arcade-tab-bar hidden xl:flex items-center shrink-0" aria-label="Chuyển nhanh">
              {QUICK_TABS.map((tab) => {
                const active = screenId === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onNavigate(tab.id)}
                    className={`arcade-tab-btn cursor-pointer ${active ? 'is-active' : ''}`}
                  >
                    <span className="arcade-tab-ico" aria-hidden="true">{tab.emoji}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right: Stars Pill (+) | Coins Pill (+) | Fullscreen | Glossy Blue Circle Home */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate?.('bots')}
              className="arcade-res-pill is-stars"
              title={`Tổng số sao giải đấu: ${stars}/${MAX_TOURNAMENT_STARS} ★ — bấm để vào Giải đấu`}
            >
              <span className="arcade-res-ico text-amber-300" aria-hidden="true">★</span>
              <span className="font-mono text-xs sm:text-sm font-black text-white tabular-nums">
                {stars}
                <span className="hidden sm:inline text-[11px] font-bold text-sky-200/75">/{MAX_TOURNAMENT_STARS}</span>
              </span>
              <span className="arcade-res-plus" aria-hidden="true">+</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate?.('shop')}
              className="arcade-res-pill is-coins"
              title="Số xu hiện có — bấm để vào Cửa hàng"
            >
              <span className="arcade-coin-dot" aria-hidden="true">₫</span>
              <span className="font-mono text-xs sm:text-sm font-black text-white tabular-nums">
                {Number(coins || 0).toLocaleString('vi-VN')}
              </span>
              <span className="arcade-res-plus" aria-hidden="true">+</span>
            </button>

            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="hidden sm:inline-flex arcade-circle-btn is-sm"
                title={isFullscreen ? 'Thu nhỏ màn hình (F11)' : 'Toàn màn hình (F11)'}
                aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
              >
                <span className="text-sm leading-none text-white">{isFullscreen ? '⤓' : '⛶'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onHome}
              className="arcade-circle-btn is-home shrink-0"
              title="Về màn hình chính (Sảnh 3D)"
              aria-label="Home"
            >
              <svg className="w-5 h-5 text-white drop-shadow" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 3.2 3 10.6a1 1 0 0 0 .64 1.77H5v7.63a1 1 0 0 0 1 1h4.5v-5.5h3V21H18a1 1 0 0 0 1-1v-7.63h1.36a1 1 0 0 0 .64-1.77L12 3.2Z" />
              </svg>
            </button>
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
          <div className={`w-full ${maxWidth} mx-auto px-3 sm:px-5 lg:px-7 py-4 sm:py-5`}>
            {children}
          </div>
        )}
      </main>
    </div>
  );
}
