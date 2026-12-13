import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api/axios';

const STATUS = {
  live: { label: 'Đang hiển thị cho mọi người', cls: 'bg-primary/15 text-primary border-primary/30', dot: '🟢' },
  disabled: { label: 'Đang tắt', cls: 'bg-surface text-muted border-border-color', dot: '⚫' },
  scheduled: { label: 'Chưa đến giờ bắt đầu', cls: 'bg-warn/15 text-warn border-warn/30', dot: '🟡' },
  expired: { label: 'Đã hết hạn', cls: 'bg-danger/15 text-danger border-danger/30', dot: '🔴' },
};

// <input type="datetime-local"> works in local time without a zone
const toInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toIso = (value) => (value ? new Date(value).toISOString() : null);

const PopupSettingsPanel = ({ onConfigChange }) => {
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [status, setStatus] = useState('live');
  const [isActive, setIsActive] = useState(true);
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [postId, setPostId] = useState('');
  const [kind, setKind] = useState('game-launch');
  const [switchingKind, setSwitchingKind] = useState(false);

  const apply = useCallback(
    (data, notify = false) => {
      setStatus(data.status || 'live');
      setIsActive(Boolean(data.isActive));
      setStartAt(toInput(data.startAt));
      setEndAt(toInput(data.endAt));
      setPostId(data.postId || '');
      setKind(data.kind || 'season-result');
      if (notify) {
        onConfigChange?.(data);
        window.dispatchEvent(new CustomEvent('badminton:popup-config-updated', { detail: data }));
      }
    },
    [onConfigChange]
  );

  useEffect(() => {
    let alive = true;
    api
      .get('/popup-config')
      .then((res) => {
        if (!alive) return;
        apply(res.data.data);
        onConfigChange?.(res.data.data);
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(
          err.response?.status === 404
            ? 'Backend chưa có API popup-config. Hãy khởi động/deploy lại backend rồi tải lại trang.'
            : 'Không tải được cấu hình popup. Kiểm tra kết nối rồi tải lại trang.'
        );
      })
      .finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [apply, onConfigChange]);

  useEffect(() => {
    const onExternalUpdate = (e) => {
      if (e.detail) apply(e.detail, false);
    };
    window.addEventListener('badminton:popup-config-updated', onExternalUpdate);
    return () => window.removeEventListener('badminton:popup-config-updated', onExternalUpdate);
  }, [apply]);

  const isBusy = saving || toggling || switchingKind;

  const handleToggleActive = async (nextValue) => {
    if (!loaded || loadError || isBusy) return;
    const targetActive = typeof nextValue === 'boolean' ? nextValue : !isActive;
    setToggling(true);
    try {
      const res = await api.put('/popup-config', { isActive: targetActive });
      apply(res.data.data, true);
      toast.success(
        targetActive
          ? 'Đã bật popup mở đầu'
          : 'Đã tắt popup mở đầu — sẽ không hiển thị nữa'
      );
    } catch (error) {
      toast.error(error.response?.data?.message || 'Lỗi khi cập nhật trạng thái popup');
    } finally {
      setToggling(false);
    }
  };

  const handleSave = async () => {
    if (isBusy) return;
    if (startAt && endAt && new Date(endAt) <= new Date(startAt)) {
      toast.error('Thời gian kết thúc phải sau thời gian bắt đầu');
      return;
    }
    setSaving(true);
    try {
      const res = await api.put('/popup-config', {
        isActive,
        startAt: toIso(startAt),
        endAt: toIso(endAt),
        postId,
      });
      apply(res.data.data, true);
      toast.success('Đã lưu cấu hình popup');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Lỗi khi lưu cấu hình popup');
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = () => {
    if (!loaded) return;
    if (kind === 'game-launch') {
      window.dispatchEvent(new CustomEvent('badminton:preview-game-popup'));
      return;
    }
    const cleanPostId = (String(postId || '').match(/[a-f0-9]{24}/i) || [''])[0].toLowerCase();
    window.dispatchEvent(
      new CustomEvent('badminton:preview-season-popup', {
        detail: { postId: cleanPostId },
      })
    );
  };

  // Switching the content takes effect right away, like the on/off switch.
  const handleKind = async (next) => {
    if (next === kind || isBusy || !loaded || loadError) return;
    setSwitchingKind(true);
    try {
      const res = await api.put('/popup-config', { kind: next });
      apply(res.data.data, true);
      toast.success(next === 'game-launch' ? 'Popup mở đầu: Ra mắt game Đấu cầu 3D' : 'Popup mở đầu: Kết quả mùa giải');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Không đổi được nội dung popup');
    } finally {
      setSwitchingKind(false);
    }
  };

  const st = STATUS[status] || STATUS.live;
  const fieldCls =
    'w-full h-11 px-3 rounded-xl bg-surface border border-border-color text-main text-sm focus:outline-none focus:border-primary';

  return (
    <div className="animate-fade-in space-y-6">
      <div className="glass-card p-6 border-l-4 border-l-primary flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-main m-0 flex items-center gap-2">
            <span>{kind === 'game-launch' ? '🏸' : '🎉'}</span> Popup mở đầu ({kind === 'game-launch' ? 'Ra mắt game Đấu cầu 3D' : 'Chúc mừng kết quả giải'})
          </h3>
          <p className="text-sm text-muted mt-1 m-0">
            Hiện mỗi lần mở trang (kể cả khách chưa đăng nhập) khi đang bật và nằm trong khoảng thời gian bên dưới.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {loaded && !loadError && (
            <span className={`px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap ${st.cls}`}>
              {st.dot} {st.label}
            </span>
          )}
          <button
            type="button"
            onClick={handlePreview}
            disabled={!loaded}
            className="btn-secondary py-1.5 px-3.5 text-xs whitespace-nowrap disabled:opacity-50"
          >
            👁️ Xem thử popup
          </button>
        </div>
      </div>

      {loadError && (
        <div className="glass-card p-4 border-l-4 border-l-danger text-sm text-main">⚠️ {loadError}</div>
      )}

      <div className={`glass-card p-6 space-y-6 ${loadError ? 'opacity-50 pointer-events-none' : ''}`}>
        {/* Content */}
        <div>
          <span className="block font-bold text-main text-base mb-2">Nội dung popup</span>
          <div className="grid sm:grid-cols-2 gap-3">
            {[
              ['game-launch', '🏸', 'Ra mắt game Đấu cầu 3D', 'Giới thiệu game, nút “Vào chơi ngay”, top bảng xếp hạng. Mỗi người thấy 1 lần mỗi phiên.'],
              ['season-result', '🎉', 'Kết quả mùa giải', 'Popup chúc mừng nhà vô địch mùa giải, hiện mỗi lần mở trang.'],
            ].map(([id, icon, title, desc]) => (
              <button
                key={id}
                type="button"
                onClick={() => handleKind(id)}
                disabled={switchingKind}
                className={`text-left rounded-2xl border p-4 transition-all cursor-pointer disabled:opacity-60 ${
                  kind === id ? 'border-primary bg-primary/10 ring-1 ring-primary/40' : 'border-border-color bg-surface/60 hover:border-primary/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-main">
                    {icon} {title}
                  </span>
                  {kind === id && <span className="text-[11px] font-bold text-primary">ĐANG DÙNG</span>}
                </div>
                <p className="text-xs text-muted mt-1.5 mb-0 leading-relaxed">{desc}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Instant On / off */}
        <div className="p-4 sm:p-5 rounded-2xl bg-surface/80 border border-border-color flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="block font-bold text-main text-base">
              Trạng thái hiển thị popup mở đầu
            </span>
            <span className="block text-xs text-muted mt-1 leading-relaxed">
              Bấm công tắc hoặc nút bên cạnh để <strong>bật / tắt ngay lập tức</strong> cho tất cả mọi người (tự động lưu, không cần bấm Lưu bên dưới).
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleActive(!isActive)}
              disabled={!loaded || Boolean(loadError) || toggling}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                isActive
                  ? 'bg-danger/15 text-danger border-danger/30 hover:bg-danger/25'
                  : 'bg-primary/15 text-primary border-primary/30 hover:bg-primary/25'
              }`}
            >
              {toggling
                ? 'Đang cập nhật…'
                : isActive
                ? '🔕 Tắt popup không hiển thị nữa'
                : '🔔 Bật lại popup mở đầu'}
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              aria-label="Bật hoặc tắt popup mở đầu"
              onClick={() => handleToggleActive(!isActive)}
              disabled={!loaded || Boolean(loadError) || toggling}
              className={`relative w-14 h-8 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                isActive ? 'bg-primary' : 'bg-surface-hover border border-border-color'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform ${
                  isActive ? 'translate-x-6' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* Window */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-main mb-1.5">Bắt đầu hiển thị</label>
            <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} className={fieldCls} />
            <div className="flex items-center justify-between mt-1.5 text-xs text-muted">
              <span>Để trống = hiển thị ngay</span>
              {startAt && (
                <button type="button" onClick={() => setStartAt('')} className="text-primary hover:underline cursor-pointer">
                  Xóa
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-main mb-1.5">Tự động tắt lúc</label>
            <input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} className={fieldCls} />
            <div className="flex items-center justify-between mt-1.5 text-xs text-muted">
              <span>Để trống = không giới hạn</span>
              {endAt && (
                <button type="button" onClick={() => setEndAt('')} className="text-primary hover:underline cursor-pointer">
                  Xóa
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Link target */}
        <div>
          <label className="block text-sm font-semibold text-main mb-1.5">Bài viết "Xem chi tiết"</label>
          <input
            type="text"
            value={postId}
            onChange={(e) => setPostId(e.target.value)}
            placeholder="Dán ID bài viết hoặc link dạng .../news?post=..."
            className={fieldCls}
          />
          <p className="text-xs text-muted mt-1.5 m-0">
            Ở Bảng tin, bấm nút 🔗 trên bài viết để lấy link, rồi dán vào đây. Để trống = chỉ mở trang Bảng tin.
          </p>
        </div>

        <button type="button" onClick={handleSave} disabled={saving || !loaded || Boolean(loadError)} className="btn-primary py-2.5 px-6 text-sm">
          {saving ? 'Đang lưu…' : 'Lưu lịch hẹn & bài viết'}
        </button>
      </div>
    </div>
  );
};

export default PopupSettingsPanel;
