import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tournamentById } from '../../game/tournaments';
import { CeremonyStage } from '../../game/ceremony3d';
import { menuAudio } from '../../game/menuAudio';

const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');

const PLACEMENT_META = {
  champion: {
    badge: '🥇 NHÀ VÔ ĐỊCH',
    title: 'ĐĂNG QUANG VÔ ĐỊCH!',
    color: '#FACC15',
  },
  runnerUp: {
    badge: '🥈 Á QUÂN · HUY CHƯƠNG BẠC',
    title: 'XUẤT SẮC GIÀNH NGÔI Á QUÂN!',
    color: '#E2E8F0',
  },
  semifinal: {
    badge: '🥉 HẠNG BA · HUY CHƯƠNG ĐỒNG',
    title: 'ĐOẠT HUY CHƯƠNG ĐỒNG!',
    color: '#FB923C',
  },
  group: {
    badge: 'DỪNG BƯỚC TẠI VÒNG BẢNG',
    title: 'KẾT THÚC HÀNH TRÌNH GIẢI ĐẤU',
    color: '#94A3B8',
  },
};

export default function TournamentAwardsModal({ run, userLook = null, onConfirm }) {
  const boxRef = useRef(null);
  const stageRef = useRef(null);
  const [ceremonyAct, setCeremonyAct] = useState(0);

  const t = run ? tournamentById(run.tournamentId) : null;
  const podium = run?.podium || {};

  useEffect(() => {
    if (!run || !boxRef.current) return undefined;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    boxRef.current.appendChild(canvas);
    let st = null;
    try {
      st = new CeremonyStage(canvas, {
        tournament: t,
        podium,
        userLook,
        onStageChange: (idx) => setCeremonyAct(idx),
      });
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
  }, [run?.id]);

  useEffect(() => (run ? menuAudio.playScene('awards') : undefined), [run?.id]);
  useEffect(() => menuAudio.setClimax(ceremonyAct >= 3), [ceremonyAct]); // the cup is raised

  if (!run || !t) return null;
  const meta = PLACEMENT_META[run.placement] || PLACEMENT_META.group;
  const isPodium = run.placement === 'champion' || run.placement === 'runnerUp' || run.placement === 'semifinal';

  const announcerLines = [
    `🥉 Ban tổ chức BWF đang trao Huy chương Đồng cho ${podium.third?.flag || ''} ${podium.third?.name || 'Hạng Ba'}...`,
    `🥈 Ban tổ chức BWF đang trao Huy chương Bạc cho Á quân ${podium.second?.flag || ''} ${podium.second?.name || 'Á quân'}...`,
    `🥇 Khoảnh khắc vinh quang! Trao Huy chương Vàng & Cúp Vô Địch cho ${podium.first?.flag || ''} ${podium.first?.name || 'Nhà Vô Địch'}!`,
    `🏆 ${podium.first?.name || 'Nhà Vô Địch'} nâng cao Cúp Vô Địch ${t.name} giữa rừng pháo hoa & ánh đèn sân khấu!`,
  ];

  const node = (
    <div
      className="award-root game-skin fixed inset-0 z-[130] flex items-center justify-center bg-[#031544]/85 backdrop-blur-md p-2.5 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Lễ trao giải ${t.name}`}
    >
      <div className="award-panel game-panel relative w-full max-w-4xl max-h-[95vh] overflow-y-auto text-white">
        {/* Header Bar */}
        <div className="award-head flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-sky-300/30">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-2xl leading-none">{t.flag}</span>
            <div className="min-w-0">
              <div className="text-[10.5px] font-black tracking-[0.18em] uppercase" style={{ color: meta.color }}>
                {meta.badge} · {t.name} ({t.tier})
              </div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white truncate">
                {meta.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCeremonyAct(0);
              stageRef.current?.replay();
            }}
            className="rounded-xl border border-amber-300/35 bg-amber-400/15 hover:bg-amber-400/25 px-3 py-1.5 text-xs font-extrabold text-amber-200 cursor-pointer shrink-0 transition-colors"
            title="Phát lại toàn bộ nghi thức trao huy chương & cúp"
          >
            ↺ Phát lại<span className="hidden sm:inline"> nghi thức</span>
          </button>
        </div>

        {/* LIVE 3D BWF PODIUM & MEDAL PRESENTATION STAGE */}
          {/* Top-left Ceremony Step Indicator */}
          <div className="award-steps">
            {['🥉 Đồng', '🥈 Bạc', '🥇 Vàng & Cúp', '🏆 Đăng quang'].map((lbl, idx) => (
              <span
                key={lbl}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border backdrop-blur transition-all ${
                  ceremonyAct === idx
                    ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-[0_0_12px_rgba(250,204,21,0.7)]'
                    : ceremonyAct > idx
                      ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40'
                      : 'bg-[#051F5C]/70 text-sky-100/80 border-sky-300/30'
                }`}
              >
                {lbl}
              </span>
            ))}
          </div>

        <div className="award-stage relative w-full h-[300px] sm:h-[390px] bg-[#0A3180] overflow-hidden border-b border-white/10">
          <div ref={boxRef} className="w-full h-full" />

          {/* Top-right 360° hint */}
          <div className="award-hint pointer-events-none absolute top-3 right-3 hidden sm:block rounded-full bg-black/55 border border-white/15 px-2.5 py-0.5 text-[10.5px] font-bold text-slate-200 backdrop-blur">
            ↔ Kéo để xoay sân khấu 3D
          </div>

          {/* Live Vietnamese BWF Announcer Broadcast Bar */}
          <div className="pointer-events-none absolute bottom-3 inset-x-3 flex justify-center">
            <div className="rounded-2xl bg-[#051F5C]/90 border border-amber-300/35 px-4 py-2 text-xs sm:text-sm font-bold text-amber-100 text-center backdrop-blur-md shadow-xl max-w-2xl">
              {announcerLines[ceremonyAct] || announcerLines[3]}
            </div>
          </div>
        </div>

        {/* Podium Nameplates (#2 | #1 | #3) + Rewards + Confirm CTA */}
        <div className="award-body p-4 sm:p-5 space-y-4">
          <div className="award-names grid grid-cols-3 gap-2 sm:gap-3 text-center">
            <div className={`rounded-xl border p-2.5 ${podium.second?.isUser ? 'border-emerald-400/50 bg-emerald-400/12' : 'border-slate-300/25 bg-[#051F5C]/60'}`}>
              <div className="text-[10.5px] font-black text-slate-300">🥈 Á QUÂN</div>
              <div className="font-display text-xs sm:text-sm font-black text-white mt-0.5 truncate">
                {podium.second?.flag} {podium.second?.name || '—'}
              </div>
            </div>
            <div className={`rounded-xl border-2 p-2.5 ${podium.first?.isUser ? 'border-amber-300 bg-amber-400/18 shadow-[0_0_20px_rgba(250,204,21,0.2)]' : 'border-amber-400/50 bg-amber-400/12'}`}>
              <div className="text-[10.5px] font-black text-amber-300">🥇 VÔ ĐỊCH</div>
              <div className="font-display text-xs sm:text-base font-black text-amber-200 mt-0.5 truncate">
                {podium.first?.flag} {podium.first?.name || '—'}
              </div>
            </div>
            <div className={`rounded-xl border p-2.5 ${podium.third?.isUser ? 'border-emerald-400/50 bg-emerald-400/12' : 'border-orange-400/25 bg-[#051F5C]/60'}`}>
              <div className="text-[10.5px] font-black text-orange-300">🥉 HẠNG BA</div>
              <div className="font-display text-xs sm:text-sm font-black text-white mt-0.5 truncate">
                {podium.third?.flag} {podium.third?.name || '—'}
              </div>
            </div>
          </div>

          <div className="award-rewards grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-2xl border border-amber-400/35 bg-amber-400/12 py-2.5 px-2">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200/80">Thưởng giải</div>
              <div className="font-display text-lg sm:text-xl font-black text-amber-300 mt-0.5 tabular-nums">
                +{fmt(run.coinsEarned)} <img src="/icon_game_10.webp" alt="xu" className="inline-block w-7 h-7 object-contain -my-1" draggable="false" />
              </div>
            </div>
            <div className="rounded-2xl border border-sky-400/35 bg-sky-400/12 py-2.5 px-2">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-200/80">Sao giải đấu</div>
              <div className="font-display text-lg sm:text-xl font-black text-amber-300 mt-0.5 tabular-nums">
                +{run.starsEarned} ★
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-400/35 bg-emerald-400/12 py-2.5 px-2">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200/80">Thành tích</div>
              <div className="font-display text-lg sm:text-xl font-black text-emerald-300 mt-0.5 tabular-nums">
                {run.userWins}T - {run.userLosses}B
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onConfirm}
            className="award-cta btn-primary w-full py-3 px-5 font-display text-base cursor-pointer"
          >
            {run.isPreview
              ? '✓ Đóng xem thử nghi thức trao giải'
              : isPodium
                ? '🏆 Nhận giải, Lưu lịch sử & Làm mới giải đấu'
                : '📋 Lưu lịch sử & Làm mới giải đấu'}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
