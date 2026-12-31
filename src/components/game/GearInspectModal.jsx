import GameIcon from './GameIcon';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import AthleteStage from './AthleteStage';
import { RacketShowcaseStage } from '../../game/preview3d';
import { lookOf } from '../../game/gearUtil';

const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

const ITEM_FOCUS_PRESET = {
  shirt: { zoom: 1.9, focusY: 1.24, focusZ: 0 },
  shorts: { zoom: 2.15, focusY: 0.78, focusZ: 0 },
  shoes: { zoom: 2.35, focusY: 0.24, focusZ: 0 },
  racket: { zoom: 1.0, focusY: 1.0, focusZ: 0 },
};

const POSE_OPTIONS = [
  { id: 'ready', label: 'Thủ cầu' },
  { id: 'smash', label: 'Đập cầu' },
  { id: 'lunge', label: 'Rướn cứu' },
  { id: 'backhand', label: 'Trái tay' },
];

function Racket3DCanvas({ racketId, color, accent, brand, autoSpin, zoomCmd, onZoomChange }) {
  const boxRef = useRef(null);
  const stageRef = useRef(null);
  const onZoomRef = useRef(onZoomChange);
  onZoomRef.current = onZoomChange;

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    boxRef.current.appendChild(canvas);
    let st = null;
    try {
      st = new RacketShowcaseStage(canvas, {
        racketId,
        color,
        accent,
        brand,
        onZoomChange: (z) => onZoomRef.current?.(z),
      });
      st.setAutoSpin(autoSpin);
    } catch {
      canvas.remove();
      return undefined;
    }
    stageRef.current = st;
    return () => {
      st.dispose();
      canvas.remove();
      stageRef.current = null;
    };
  }, [racketId, color, accent, brand]);

  useEffect(() => {
    stageRef.current?.setAutoSpin(autoSpin);
  }, [autoSpin]);

  useEffect(() => {
    if (!zoomCmd) return;
    if (zoomCmd.reset) stageRef.current?.reset();
    else stageRef.current?.setZoom(zoomCmd.zoom);
  }, [zoomCmd?.seq]);

  return <div ref={boxRef} className="w-full h-full" />;
}

export default function GearInspectModal({
  item,
  state,
  coins,
  hasPlayer = true,
  caps,
  busy,
  playerName,
  equipped,
  catalogMap,
  BrandMark,
  GearArt,
  specRows,
  specBars,
  statLabel,
  defaultCaps,
  onClose,
  onBuy,
  onEquip,
}) {
  const [viewMode, setViewMode] = useState('3d'); // '3d' | 'hd'
  const [autoSpin, setAutoSpin] = useState(true);
  const [pose, setPose] = useState('ready');

  const basePreset = ITEM_FOCUS_PRESET[item.type] || ITEM_FOCUS_PRESET.shirt;
  const [athleteView, setAthleteView] = useState({ ...basePreset, seq: 0 });
  const [racketZoomCmd, setRacketZoomCmd] = useState({ zoom: 1.0, reset: false, seq: 0 });
  const [liveZoom, setLiveZoom] = useState(item.type === 'racket' ? 1.0 : basePreset.zoom);

  // Interactive HD artwork zoom + 3D tilt/pan state
  const [hdZoom, setHdZoom] = useState(1.0);
  const [hdTilt, setHdTilt] = useState({ rx: 0, ry: 0, tx: 0, ty: 0 });
  const dragRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const previewLooks = useMemo(() => {
    const worn = { ...equipped, [item.type]: item.id };
    return [lookOf(worn, catalogMap)];
  }, [equipped, item, catalogMap]);

  const rows = specRows[item.type] || [];
  const bars = specBars[item.type] || [];
  const free = !item.price;
  const shortCoins = hasPlayer && state === 'shop' && coins < item.price;

  const nudgeZoom = (delta) => {
    if (viewMode === 'hd') {
      const next = Math.max(1.0, Math.min(3.0, Number((hdZoom + delta).toFixed(2))));
      setHdZoom(next);
      if (next <= 1.02) setHdTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
      return;
    }
    if (item.type === 'racket') {
      const next = Math.max(0.85, Math.min(2.8, Number((liveZoom + delta).toFixed(2))));
      setLiveZoom(next);
      setRacketZoomCmd((prev) => ({ zoom: next, reset: false, seq: prev.seq + 1 }));
    } else {
      const next = Math.max(1.0, Math.min(2.8, Number((liveZoom + delta).toFixed(2))));
      setLiveZoom(next);
      setAthleteView((prev) => ({
        ...prev,
        zoom: next,
        focusY: next <= 1.02 ? 1.0 : prev.focusY,
        focusZ: next <= 1.02 ? 0 : prev.focusZ,
        seq: prev.seq + 1,
      }));
    }
  };

  const resetZoom = () => {
    if (viewMode === 'hd') {
      setHdZoom(1.0);
      setHdTilt({ rx: 0, ry: 0, tx: 0, ty: 0 });
      return;
    }
    if (item.type === 'racket') {
      setLiveZoom(1.0);
      setRacketZoomCmd((prev) => ({ zoom: 1.0, reset: true, seq: prev.seq + 1 }));
    } else {
      setLiveZoom(basePreset.zoom);
      setAthleteView((prev) => ({ ...basePreset, seq: prev.seq + 1 }));
    }
  };

  const toggleFullBody = () => {
    const isFull = liveZoom <= 1.1;
    const next = isFull ? basePreset : { zoom: 1.0, focusY: 1.0, focusZ: 0 };
    setLiveZoom(next.zoom);
    setAthleteView((prev) => ({ ...next, seq: prev.seq + 1 }));
  };

  const onHdPointerDown = (e) => {
    dragRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onHdPointerMove = (e) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    if (hdZoom > 1.08) {
      setHdTilt((t) => ({
        ...t,
        tx: Math.max(-140, Math.min(140, t.tx + dx)),
        ty: Math.max(-140, Math.min(140, t.ty + dy)),
      }));
    } else {
      setHdTilt((t) => ({
        ...t,
        ry: Math.max(-32, Math.min(32, t.ry + dx * 0.35)),
        rx: Math.max(-24, Math.min(24, t.rx - dy * 0.35)),
      }));
    }
  };
  const onHdPointerUp = () => {
    dragRef.current = null;
  };
  const onHdWheel = (e) => {
    e.preventDefault();
    nudgeZoom(e.deltaY < 0 ? 0.25 : -0.25);
  };

  const currentZoomLabel = viewMode === 'hd' ? hdZoom : liveZoom;

  const modalNode = (
    <div
      className="game-skin fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Xem chi tiết 360° ${item.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto game-panel text-white"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark brand={item.brand} size={20} />
            <h3 className="inspect-name font-display text-lg font-extrabold truncate">{item.name}</h3>
            {state === 'equipped' && (
              <span className="shop-tag shop-tag-on">{item.type === 'shirt' ? 'Áo chính' : 'Đang dùng'}</span>
            )}
            {state === 'equipped-alt' && (
              <span className="shop-tag !bg-sky-500/25 !text-sky-200 !border-sky-400/40">Áo phụ</span>
            )}
            {state === 'owned' && <span className="shop-tag">Đã có</span>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="h-9 w-9 shrink-0 rounded-lg border border-white/15 bg-white/5 text-white/80 hover:bg-white/15 hover:text-white cursor-pointer flex items-center justify-center font-bold"
          >
            <GameIcon name="close" />
          </button>
        </div>

        {/* Body */}
        <div className="inspect-body grid md:grid-cols-[1.25fr_0.95fr]">
          {/* Left: Interactive 360° 3D / HD Viewer */}
          <div className="relative p-4 border-b md:border-b-0 md:border-r border-white/10 flex flex-col gap-2.5">
            <div
              className="inspect-stage relative h-[320px] sm:h-[400px] rounded-xl overflow-hidden border border-white/10"
              style={{
                background:
                  'radial-gradient(85% 70% at 50% 60%, rgba(56, 189, 248, 0.55), rgba(6, 30, 88, 0.95) 78%)',
              }}
            >
              {/* Mode switcher (3D 360° vs HD 2048px) */}
              <div className="absolute top-2.5 left-2.5 z-10 inline-flex rounded-full bg-[#051F5C]/85 p-0.5 border border-white/15 backdrop-blur">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('3d');
                    setLiveZoom(item.type === 'racket' ? 1.0 : basePreset.zoom);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold transition-colors cursor-pointer ${
                    viewMode === '3d' ? 'bg-amber-300 text-[#2A1402]' : 'text-white/75 hover:text-white'
                  }`}
                >
                  3D 360°
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('hd')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold transition-colors cursor-pointer ${
                    viewMode === 'hd' ? 'bg-amber-300 text-[#2A1402]' : 'text-white/75 hover:text-white'
                  }`}
                >
                  Ảnh HD
                </button>
              </div>

              {/* Zoom controls */}
              <div className="shop-zoom-controls" role="group" aria-label="Phóng to thu nhỏ">
                <button
                  type="button"
                  className="shop-zoom-btn"
                  onClick={() => nudgeZoom(-0.3)}
                  title="Thu nhỏ"
                  aria-label="Thu nhỏ"
                >
                  −
                </button>
                <button
                  type="button"
                  className="shop-zoom-readout tabular-nums"
                  onClick={resetZoom}
                  title="Đưa về góc mặc định"
                >
                  {currentZoomLabel.toFixed(1)}×
                </button>
                <button
                  type="button"
                  className="shop-zoom-btn"
                  onClick={() => nudgeZoom(0.3)}
                  title="Phóng to"
                  aria-label="Phóng to"
                >
                  +
                </button>
              </div>

              {/* Active Stage */}
              {viewMode === '3d' ? (
                item.type === 'racket' ? (
                  <Racket3DCanvas
                    racketId={item.id}
                    color={item.look?.color}
                    accent={item.look?.accent}
                    brand={item.brand}
                    autoSpin={autoSpin}
                    zoomCmd={racketZoomCmd}
                    onZoomChange={(z) => setLiveZoom(z)}
                  />
                ) : (
                  <AthleteStage
                    looks={previewLooks}
                    names={[playerName || 'Bạn']}
                    colors={['#22D3EE']}
                    pose={pose}
                    view={athleteView}
                    onZoomChange={(z) => setLiveZoom(z)}
                    draggable
                    zoomable
                  />
                )
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center select-none touch-none"
                  style={{ perspective: '900px', cursor: hdZoom > 1.08 ? 'move' : 'grab' }}
                  onPointerDown={onHdPointerDown}
                  onPointerMove={onHdPointerMove}
                  onPointerUp={onHdPointerUp}
                  onPointerCancel={onHdPointerUp}
                  onWheel={onHdWheel}
                >
                  <div
                    style={{
                      transform: `translate(${hdTilt.tx}px, ${hdTilt.ty}px) scale(${hdZoom}) rotateX(${hdTilt.rx}deg) rotateY(${hdTilt.ry}deg)`,
                      transition: dragRef.current ? 'none' : 'transform 0.2s ease-out',
                    }}
                    className="w-[74%] max-w-[300px] flex items-center justify-center"
                  >
                    <GearArt item={item} size={280} />
                  </div>
                </div>
              )}

              {/* Bottom interaction hint */}
              <div className="pointer-events-none absolute bottom-2 inset-x-0 flex justify-center">
                <span className="rounded-full bg-[#051F5C]/80 border border-sky-300/40 px-3 py-0.5 text-[11px] font-semibold text-white/75 backdrop-blur">
                  {viewMode === '3d'
                    ? `Kéo để xoay 360° · ${isTouch ? 'Bấm + / −' : 'Cuộn chuột'} để phóng to`
                    : hdZoom > 1.08
                      ? `Kéo để di chuyển ảnh · ${isTouch ? 'Bấm + / −' : 'Cuộn chuột'} để zoom`
                      : `Kéo để nghiêng góc nhìn · ${isTouch ? 'Bấm + / −' : 'Cuộn chuột'} để phóng to`}
                </span>
              </div>
            </div>

            {/* Viewer quick controls */}
            {viewMode === '3d' && item.type === 'racket' && (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAutoSpin((s) => !s)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold border cursor-pointer transition-colors ${
                    autoSpin
                      ? 'bg-amber-300 text-[#2A1402] border-amber-200'
                      : 'bg-white/5 text-white/70 border-white/15 hover:text-white'
                  }`}
                >
                  {autoSpin ? '⟳ Đang tự xoay 360°' : '⟳ Bật tự xoay'}
                </button>
                <button
                  type="button"
                  onClick={resetZoom}
                  className="rounded-lg px-3 py-1.5 text-xs font-bold border border-white/15 bg-white/5 text-white/75 hover:text-white cursor-pointer"
                >
                  Đặt lại góc nhìn
                </button>
              </div>
            )}

            {viewMode === '3d' && item.type !== 'racket' && (
              <div className="inspect-poses flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  {POSE_OPTIONS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPose(p.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border cursor-pointer transition-colors ${
                        pose === p.id
                          ? 'bg-amber-300 text-[#2A1402] border-amber-200'
                          : 'bg-white/5 text-white/70 border-white/15 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={toggleFullBody}
                  className="rounded-lg px-2.5 py-1 text-[11px] font-bold border border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                >
                  {liveZoom <= 1.1 ? 'Cận cảnh' : 'Toàn thân'}
                </button>
              </div>
            )}
          </div>

          {/* Right: Specs, Stats & Buy/Equip */}
          <div className="p-5 flex flex-col gap-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-100/80">Giá bán</div>
              <div className={`mt-0.5 text-2xl font-display font-black ${free ? 'text-emerald-300' : 'text-amber-300'}`}>
                {free ? 'Miễn phí' : `${Number(item.price || 0).toLocaleString('vi-VN')} xu`}
              </div>
            </div>

            {rows.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-[#051F5C]/60 p-3.5">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-amber-300 mb-2">
                  Thông số kỹ thuật
                </div>
                <dl className="space-y-1.5 text-xs">
                  {rows.map(([k, label]) => (
                    <div key={k} className="flex items-baseline justify-between gap-3 border-b border-dashed border-white/10 pb-1.5 last:border-b-0 last:pb-0">
                      <dt className="text-sky-100/85">{label}</dt>
                      <dd className="font-bold text-right text-white">{item.specs?.[k] || '—'}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {bars.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-sky-100/85">
                  Chỉ số cộng thêm
                </div>
                {bars.map((k) => {
                  const v = item.stats?.[k] || 0;
                  const cap = caps[k] || defaultCaps[k] || 1;
                  const pct = Math.max(0, Math.min(100, (v / cap) * 100));
                  return (
                    <div key={k}>
                      <div className="flex justify-between text-xs font-bold mb-1">
                        <span className="text-white/75">{statLabel[k]}</span>
                        <span className="tabular-nums text-white">{v ? `+${v}%` : '—'}</span>
                      </div>
                      <div className="shop-bar-track">
                        <div className={`shop-bar-fill shop-bar-${k}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-auto pt-2">
              {item.type === 'shirt' && state !== 'shop' ? (
                <div className="grid grid-cols-2 gap-2">
                  {state === 'equipped' ? (
                    <button type="button" disabled className="shop-btn shop-btn-equipped">
                      <GameIcon name="check" /> Áo chính
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-primary shop-btn"
                      disabled={busy}
                      onClick={() => onEquip?.(item, 'shirt')}
                    >
                      {busy ? 'Đang mặc…' : 'Chọn Áo chính'}
                    </button>
                  )}
                  {state === 'equipped-alt' ? (
                    <button
                      type="button"
                      disabled
                      className="shop-btn shop-btn-equipped !border-sky-400/50 !text-sky-300 !bg-sky-500/15"
                    >
                      <GameIcon name="check" /> Áo phụ
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary shop-btn"
                      disabled={busy}
                      onClick={() => onEquip?.(item, 'shirtAlt')}
                    >
                      {busy ? '…' : 'Đặt Áo phụ'}
                    </button>
                  )}
                </div>
              ) : state === 'equipped' ? (
                <button type="button" disabled className="shop-btn shop-btn-equipped">
                  <GameIcon name="check" /> Đang mặc
                </button>
              ) : state === 'owned' ? (
                <button
                  type="button"
                  className="btn-secondary shop-btn"
                  disabled={busy}
                  onClick={() => onEquip?.(item)}
                >
                  {busy ? 'Đang mặc…' : 'Mặc trang bị này'}
                </button>
              ) : shortCoins ? (
                <button type="button" disabled className="shop-btn shop-btn-short">
                  Thiếu xu (cần {Number(item.price || 0).toLocaleString('vi-VN')} xu)
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary shop-btn"
                  disabled={busy}
                  onClick={() => onBuy?.(item)}
                >
                  {busy ? 'Đang mua…' : free ? 'Nhận miễn phí' : `Mua ngay · ${Number(item.price || 0).toLocaleString('vi-VN')} xu`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
