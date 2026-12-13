import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../contexts/AuthContext';

const SEEN_KEY = 'game_launch_popup_seen';

const FEATURES = [
  ['🤖', 'Đấu với máy', '5 cấp từ dễ tới khó, thắng được cộng điểm hạng', 'emerald'],
  ['⚔️', 'Solo online', 'Thách đấu người đang online, có tính hạng', 'amber'],
  ['🏆', 'Leo hạng', 'Từ Đồng lên Thách đấu, bảng xếp hạng CLB', 'gold'],
  ['⚡', 'Kỷ lục đập cầu', 'Ai đập nhanh nhất Thứ Bảy?', 'cyan'],
];

const MEDALS = [
  'linear-gradient(135deg, #FFF3B0 0%, #F5C542 52%, #C98A16 100%)',
  'linear-gradient(135deg, #F8FAFC 0%, #CBD5E1 55%, #94A3B8 100%)',
  'linear-gradient(135deg, #FDBA74 0%, #D97736 55%, #9A4A1C 100%)',
];

// Deterministic 4-point star sparkles across the visual & header
const SPARKLES = [
  { left: '12%', top: '20%', size: 16, delay: '0s', dur: '2.6s', tone: 'gold' },
  { left: '76%', top: '14%', size: 13, delay: '0.8s', dur: '3.0s', tone: 'mint' },
  { left: '49%', top: '34%', size: 19, delay: '1.4s', dur: '2.4s', tone: 'gold' },
  { left: '86%', top: '52%', size: 14, delay: '0.4s', dur: '3.2s', tone: 'white' },
  { left: '22%', top: '64%', size: 12, delay: '2.0s', dur: '2.8s', tone: 'mint' },
  { left: '64%', top: '72%', size: 15, delay: '1.1s', dur: '2.9s', tone: 'gold' },
  { left: '36%', top: '16%', size: 11, delay: '1.7s', dur: '3.3s', tone: 'white' },
  { left: '78%', top: '82%', size: 13, delay: '0.2s', dur: '2.7s', tone: 'mint' },
];

// Soft rising arena glitter motes on the 3D court panel
const MOTES = [
  { left: '14%', size: 4, delay: '0s', dur: '5.2s', tone: 'gold' },
  { left: '28%', size: 3, delay: '1.2s', dur: '6.0s', tone: 'mint' },
  { left: '44%', size: 5, delay: '0.5s', dur: '5.4s', tone: 'gold' },
  { left: '58%', size: 3, delay: '2.1s', dur: '6.4s', tone: 'white' },
  { left: '72%', size: 4, delay: '1.5s', dur: '5.0s', tone: 'mint' },
  { left: '86%', size: 4, delay: '0.9s', dur: '5.8s', tone: 'gold' },
];

// Celebratory floating confetti glints around the popup overlay
const CONFETTI = [
  { left: '8%', top: '18%', w: 9, h: 4, rot: 25, delay: '0s', dur: '4.4s', color: '#fde68a' },
  { left: '14%', top: '76%', w: 8, h: 4, rot: -35, delay: '1.1s', dur: '5.0s', color: '#34d399' },
  { left: '28%', top: '9%', w: 10, h: 4, rot: 42, delay: '0.6s', dur: '4.6s', color: '#38bdf8' },
  { left: '72%', top: '8%', w: 9, h: 4, rot: -20, delay: '1.5s', dur: '4.8s', color: '#fb923c' },
  { left: '88%', top: '24%', w: 10, h: 4, rot: 30, delay: '0.3s', dur: '4.2s', color: '#fde68a' },
  { left: '92%', top: '72%', w: 8, h: 4, rot: -45, delay: '1.8s', dur: '5.2s', color: '#6ee7b7' },
];

const SparkleStar = ({ className = '', style }) => (
  <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true">
    <path
      d="M12 1.5L14.3 9.7L22.5 12L14.3 14.3L12 22.5L9.7 14.3L1.5 12L9.7 9.7Z"
      fill="currentColor"
    />
  </svg>
);

/**
 * Launch announcement for the 3D badminton game, shown in the site's opening-popup slot
 * when the admin config says kind = "game-launch" and the popup is live. Each visitor sees it
 * once per browser session, never on /game itself; the admin preview opens it any time.
 */
const GameLaunchPopup = () => {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [cfgOpen, setCfgOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [top, setTop] = useState(null);
  const [disabling, setDisabling] = useState(false);
  const [smashKmh, setSmashKmh] = useState(286);
  const shellRef = useRef(null);

  const onGamePage = location.pathname.startsWith('/game');
  const open = preview || (cfgOpen && !onGamePage);

  useEffect(() => {
    let alive = true;
    api
      .get('/popup-config')
      .then((res) => {
        const cfg = res.data?.data;
        if (!alive || !cfg?.visible || cfg.kind !== 'game-launch') return;
        if (sessionStorage.getItem(SEEN_KEY) === '1') return;
        setCfgOpen(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onUpdated = (e) => {
      const cfg = e.detail;
      if (cfg && (!cfg.visible || cfg.kind !== 'game-launch')) setCfgOpen(false);
    };
    const onPreview = () => setPreview(true);
    window.addEventListener('badminton:popup-config-updated', onUpdated);
    window.addEventListener('badminton:preview-game-popup', onPreview);
    return () => {
      window.removeEventListener('badminton:popup-config-updated', onUpdated);
      window.removeEventListener('badminton:preview-game-popup', onPreview);
    };
  }, []);

  useEffect(() => {
    if (!open || top) return;
    api
      .get('/game/leaderboard')
      .then((r) => setTop((r.data?.data || []).slice(0, 3)))
      .catch(() => setTop([]));
  }, [open, top]);

  // Smoothly count up the smash speed readout when the popup appears
  useEffect(() => {
    if (!open) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setSmashKmh(286);
      return undefined;
    }
    let raf = 0;
    const t0 = performance.now();
    const dur = 950;
    const tick = (now) => {
      const u = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - u, 3);
      setSmashKmh(Math.round(140 + 146 * eased));
      if (u < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const handleCardMove = (e) => {
    const el = shellRef.current;
    if (!el || window.innerWidth <= 760) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    el.style.setProperty('--rx', `${((0.5 - py) * 4.2).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((px - 0.5) * 4.8).toFixed(2)}deg`);
  };

  const handleCardLeave = () => {
    const el = shellRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  const close = () => {
    sessionStorage.setItem(SEEN_KEY, '1');
    setCfgOpen(false);
    setPreview(false);
  };

  const play = () => {
    close();
    navigate('/game');
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const disableForEveryone = async () => {
    if (disabling) return;
    setDisabling(true);
    try {
      const res = await api.put('/popup-config', { isActive: false });
      window.dispatchEvent(new CustomEvent('badminton:popup-config-updated', { detail: res.data.data }));
      close();
      toast.success('Đã tắt popup mở đầu');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không thể tắt popup lúc này');
    } finally {
      setDisabling(false);
    }
  };

  if (!open) return null;

  return createPortal(
    <div className="launch-overlay" onClick={close}>
      <div className="launch-aurora" aria-hidden="true" />
      <div className="launch-confetti" aria-hidden="true">
        {CONFETTI.map((c, idx) => (
          <span
            key={idx}
            className="launch-confetti-bit"
            style={{
              left: c.left,
              top: c.top,
              width: c.w,
              height: c.h,
              background: c.color,
              '--rot': `${c.rot}deg`,
              animationDelay: c.delay,
              animationDuration: c.dur,
            }}
          />
        ))}
      </div>

      <div
        ref={shellRef}
        className="launch-shell"
        onClick={(e) => e.stopPropagation()}
        onMouseMove={handleCardMove}
        onMouseLeave={handleCardLeave}
      >
        <div className="launch-card" role="dialog" aria-modal="true" aria-labelledby="launch-title">
          <div className="launch-holo" aria-hidden="true" />
          <div className="launch-sheen" aria-hidden="true" />
          <button type="button" className="launch-close" onClick={close} aria-label="Đóng">
            ✕
          </button>

          <div className="launch-visual">
            <img src="/game/launch-hero.jpg?v=3" alt="Pha nhảy đập cầu trên sân Đấu Cầu 3D chuẩn BWF" className="launch-shot" />
            <div className="launch-beams" aria-hidden="true" />
            <div className="launch-visual-fade" aria-hidden="true" />

            {/* Subtle kinetic glowing shuttle arc sweeping across the court */}
            <svg className="launch-arc" viewBox="0 0 420 260" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="launchArcGrad" x1="0" y1="1" x2="1" y2="0">
                  <stop offset="0%" stopColor="rgba(253,230,138,0)" />
                  <stop offset="55%" stopColor="rgba(253,230,138,0.85)" />
                  <stop offset="100%" stopColor="rgba(52,211,153,0.95)" />
                </linearGradient>
              </defs>
              <path
                d="M 150 205 Q 205 110 245 128"
                fill="none"
                stroke="url(#launchArcGrad)"
                strokeWidth="2.8"
                strokeLinecap="round"
                className="launch-arc-path"
              />
            </svg>

            <div className="launch-sparkles" aria-hidden="true">
              {SPARKLES.map((s, idx) => (
                <SparkleStar
                  key={idx}
                  className={`launch-star launch-star-${s.tone}`}
                  style={{
                    left: s.left,
                    top: s.top,
                    width: s.size,
                    height: s.size,
                    animationDelay: s.delay,
                    animationDuration: s.dur,
                  }}
                />
              ))}
              {MOTES.map((m, idx) => (
                <span
                  key={idx}
                  className={`launch-mote launch-mote-${m.tone}`}
                  style={{
                    left: m.left,
                    width: m.size,
                    height: m.size,
                    animationDelay: m.delay,
                    animationDuration: m.dur,
                  }}
                />
              ))}
            </div>

            <span className="launch-live">
              <i /> LIVE · SATURDAY ARENA
            </span>

            <div className="launch-float launch-float-b">
              <SparkleStar className="launch-float-star" />
              <span>PERFECT!</span>
            </div>

            <div className="launch-float launch-float-a">
              <span className="launch-float-bolt">⚡</span>
              <span>
                <small>SMASH SPEED</small>
                <b>{smashKmh} km/h</b>
              </span>
            </div>

            <div className="launch-arena-tags" aria-hidden="true">
              <span>BWF 3D ARENA</span>
              <span>BẢNG LED LIVE</span>
              <span>PVP &amp; AI</span>
            </div>
          </div>

          <div className="launch-body">
            <div className="launch-body-glow" aria-hidden="true" />

            <span className="launch-eyebrow">
              <i />
              <span>Mới ra mắt · Đồ họa 3D nâng cấp</span>
              <SparkleStar className="launch-eyebrow-star" />
            </span>

            <h2 id="launch-title" className="launch-title">
              Đấu Cầu{' '}
              <span className="launch-title-3d">
                3D
                <SparkleStar className="launch-title-glint" />
              </span>
            </h2>

            <p className="launch-lead">
              Sân đấu chuẩn BWF với VĐV &amp; tổ trọng tài 3D chân thực, bảng tỉ số LED live và khán đài cuồng nhiệt — chơi ngay trên web!
            </p>

            <ul className="launch-features">
              {FEATURES.map(([icon, title, desc, tone], idx) => (
                <li key={title} className={`launch-feat-${tone}`} style={{ '--i': idx }}>
                  <span className="launch-feature-icon">{icon}</span>
                  <span>
                    <b>{title}</b>
                    <small>{desc}</small>
                  </span>
                </li>
              ))}
            </ul>

            <div className="launch-top">
              <div className="launch-top-head">
                <span className="launch-top-label">🏆 Đang dẫn đầu bảng xếp hạng</span>
                <span className="launch-top-pill">TOP 3</span>
              </div>
              {top && top.length > 0 ? (
                <div className="launch-top-list">
                  {top.map((r, i) => (
                    <div key={r.memberId} className={`launch-top-item${i === 0 ? ' is-first' : ''}`}>
                      <span className="launch-rank" style={{ background: MEDALS[i] }}>
                        {i + 1}
                      </span>
                      {r.avatarUrl ? <img src={r.avatarUrl} alt="" /> : <span className="launch-initial">{(r.name || '?').charAt(0)}</span>}
                      <span className="launch-top-name">{r.name}</span>
                      <span className="launch-top-pts">{r.rating}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="launch-top-empty">{top ? 'Bảng vàng còn trống. Người đầu tiên lên đỉnh sẽ là bạn?' : 'Đang tải…'}</div>
              )}
            </div>

            <div className="launch-actions">
              <button type="button" className="launch-cta" onClick={play}>
                <span className="launch-cta-inner">
                  <SparkleStar className="launch-cta-spark" />
                  <span>🏸 Vào chơi ngay</span>
                  <span className="launch-cta-arrow" aria-hidden="true">→</span>
                </span>
              </button>
              <button type="button" className="launch-later" onClick={close}>
                Để sau
              </button>
            </div>
            <div className="launch-foot">Chơi trên máy tính và điện thoại · Không cần cài đặt</div>
            {isAdmin && (
              <button type="button" className="launch-admin" onClick={disableForEveryone} disabled={disabling}>
                {disabling ? 'Đang tắt…' : 'Admin: tắt popup này cho mọi người'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default GameLaunchPopup;
