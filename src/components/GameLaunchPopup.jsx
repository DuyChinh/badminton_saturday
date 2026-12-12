import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { useAuth } from '../contexts/AuthContext';

const SEEN_KEY = 'game_launch_popup_seen';

const FEATURES = [
  ['🤖', 'Đấu với máy', '5 cấp từ dễ tới khó, thắng được cộng điểm hạng'],
  ['⚔️', 'Solo online', 'Thách đấu người đang online, có tính hạng'],
  ['🏆', 'Leo hạng', 'Từ Đồng lên Thách đấu, bảng xếp hạng CLB'],
  ['⚡', 'Kỷ lục đập cầu', 'Ai đập nhanh nhất Thứ Bảy?'],
];

const MEDALS = ['#E8C14A', '#C4CCD4', '#D08B57'];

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
      <div className="launch-card" role="dialog" aria-modal="true" aria-labelledby="launch-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="launch-close" onClick={close} aria-label="Đóng">
          ✕
        </button>

        <div className="launch-visual">
          <img src="/game/launch-hero.jpg" alt="Một pha cầu trong game Đấu cầu 3D" className="launch-shot" />
          <div className="launch-visual-fade" />
          <span className="launch-live">
            <i /> LIVE · SATURDAY ARENA
          </span>
          <span className="launch-float launch-float-a">⚡ ĐẬP CẦU 286 km/h</span>
          <span className="launch-float launch-float-b">PERFECT!</span>
        </div>

        <div className="launch-body">
          <span className="launch-eyebrow">
            <i /> Mới ra mắt
          </span>
          <h2 id="launch-title" className="launch-title">
            Đấu Cầu <span>3D</span>
          </h2>
          <p className="launch-lead">
            Sân cầu lông 3D của CLB, chơi ngay trên web. Đánh với máy, solo với thành viên đang online và leo bảng xếp hạng Thứ Bảy.
          </p>

          <ul className="launch-features">
            {FEATURES.map(([icon, title, desc]) => (
              <li key={title}>
                <span className="launch-feature-icon">{icon}</span>
                <span>
                  <b>{title}</b>
                  <small>{desc}</small>
                </span>
              </li>
            ))}
          </ul>

          <div className="launch-top">
            <div className="launch-top-label">Đang dẫn đầu bảng xếp hạng</div>
            {top && top.length > 0 ? (
              <div className="launch-top-list">
                {top.map((r, i) => (
                  <div key={r.memberId} className="launch-top-item">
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
              <span>🏸 Vào chơi ngay</span>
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
    </div>,
    document.body
  );
};

export default GameLaunchPopup;
