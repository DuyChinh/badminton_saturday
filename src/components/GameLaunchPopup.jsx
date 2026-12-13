import { useEffect, useState } from 'react';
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
  { left: '16%', top: '24%', size: 15, delay: '0s', dur: '2.8s', tone: 'gold' },
  { left: '72%', top: '16%', size: 12, delay: '0.9s', dur: '3.2s', tone: 'mint' },
  { left: '46%', top: '46%', size: 18, delay: '1.6s', dur: '2.5s', tone: 'gold' },
  { left: '84%', top: '58%', size: 13, delay: '0.4s', dur: '3.4s', tone: 'white' },
  { left: '26%', top: '66%', size: 11, delay: '2.1s', dur: '2.9s', tone: 'mint' },
  { left: '60%', top: '76%', size: 14, delay: '1.2s', dur: '3.1s', tone: 'gold' },
];

// Soft rising arena motes on the 3D court panel
const MOTES = [
  { left: '18%', size: 4, delay: '0s', dur: '5.5s', tone: 'gold' },
  { left: '34%', size: 3, delay: '1.4s', dur: '6.4s', tone: 'mint' },
  { left: '52%', size: 5, delay: '0.7s', dur: '5.8s', tone: 'gold' },
  { left: '68%', size: 3, delay: '2.3s', dur: '6.8s', tone: 'mint' },
  { left: '82%', size: 4, delay: '1.8s', dur: '5.2s', tone: 'gold' },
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
      <div className="launch-shell" onClick={(e) => e.stopPropagation()}>
        <div className="launch-card" role="dialog" aria-modal="true" aria-labelledby="launch-title">
          <div className="launch-sheen" aria-hidden="true" />
          <button type="button" className="launch-close" onClick={close} aria-label="Đóng">
            ✕
          </button>

          <div className="launch-visual">
            <img src="/game/launch-hero.jpg" alt="Một pha cầu trong game Đấu cầu 3D" className="launch-shot" />
            <div className="launch-beams" aria-hidden="true" />
            <div className="launch-visual-fade" aria-hidden="true" />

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
                <b>286 km/h</b>
              </span>
            </div>

            <div className="launch-arena-tags" aria-hidden="true">
              <span>3D REALTIME</span>
              <span>PVP &amp; AI</span>
            </div>
          </div>

          <div className="launch-body">
            <div className="launch-body-glow" aria-hidden="true" />

            <span className="launch-eyebrow">
              <i />
              <span>Mới ra mắt · Độc quyền CLB</span>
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
              Sân cầu lông 3D của CLB, chơi ngay trên web. Đánh với máy, solo với thành viên đang online và leo bảng xếp hạng Thứ Bảy.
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
