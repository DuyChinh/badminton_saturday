import { useEffect } from 'react';
import GameIcon from './GameIcon';
import { MAX_TOURNAMENT_STARS } from '../../game/tournaments';

const QUICK_TABS = [
  { id: 'bots', label: 'Giải đấu', icon: 'trophy' },
  { id: 'practice', label: 'Tập luyện', icon: 'shuttle' },
  { id: 'shop', label: 'Cửa hàng', icon: 'cart' },
  { id: 'online', label: 'Online', icon: 'globe' },
  { id: 'club', label: 'CLB', icon: 'users' },
  { id: 'leaderboard', label: 'BXH', icon: 'chart' },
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
  muted = false,
  onToggleMuted,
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
      {/* Photorealistic 3D Stadium Backdrop (shared across all sub-screens) */}
      <div className="arena-screen-bg" aria-hidden="true">
        <div className="tour-arena-stage-bg">
          <img
            src="/images/lobby_arena_bg.jpg"
            alt=""
            className="arena-screen-photo"
            draggable="false"
          />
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

            <div className="arena-title-row flex items-center gap-2.5 min-w-0">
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
                    <span className="arcade-tab-ico" aria-hidden="true"><GameIcon name={tab.icon} /></span>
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
              <span className="arcade-res-ico text-amber-300" aria-hidden="true"><GameIcon name="star" /></span>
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

            {onToggleMuted && (
              <button
                type="button"
                onClick={onToggleMuted}
                className="hidden sm:inline-flex arcade-circle-btn is-sm"
                title={muted ? 'Bật nhạc và âm thanh' : 'Tắt nhạc và âm thanh'}
                aria-label={muted ? 'Bật nhạc và âm thanh' : 'Tắt nhạc và âm thanh'}
              >
                <GameIcon name={muted ? 'mute' : 'sound'} className="text-white" />
              </button>
            )}
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="hidden sm:inline-flex arcade-circle-btn is-sm"
                title={isFullscreen ? 'Thu nhỏ màn hình (F11)' : 'Toàn màn hình (F11)'}
                aria-label={isFullscreen ? 'Thu nhỏ màn hình' : 'Toàn màn hình'}
              >
                <GameIcon name={isFullscreen ? 'shrink' : 'expand'} className="text-white" />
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
