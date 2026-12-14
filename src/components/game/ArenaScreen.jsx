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
        <div className="arena-screen-glow-a" />
        <div className="arena-screen-glow-b" />
        <div className={fullStage ? 'arena-screen-halftone' : 'arena-screen-grid'} />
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
