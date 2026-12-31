import GameIcon from './GameIcon';
import { useState } from 'react';
import { BOT_LEVELS } from '../../game/ai';
import { FORMATS } from '../../game/physics';
import { tournamentByLevel } from '../../game/tournaments';

const FORMAT_ORDER = ['quick', 'standard', 'bo3'];

const PRACTICE_THEMES = {
  1: {
    image: '/images/tiers/tier_1_moi_cam_vot.png',
    imgClass: 'right-[-4px] bottom-[-6px] h-[96%] w-[56%] object-contain object-bottom',
    accent: '#34D399',
    badgeBg: 'linear-gradient(135deg, #34D399, #10B981)',
    titleColor: '#4ADE80',
    border: 'rgba(52, 211, 153, 0.42)',
    topBar: 'linear-gradient(90deg, transparent, #34D399, transparent)',
    bg: 'radial-gradient(110% 95% at 88% 40%, rgba(16, 185, 129, 0.24) 0%, rgba(17, 76, 172, 0.95) 56%, rgba(7, 38, 102, 0.98) 100%)',
    scrim: 'linear-gradient(90deg, rgba(8, 42, 110, 0.84) 0%, rgba(8, 42, 110, 0.56) 46%, rgba(8, 42, 110, 0.08) 78%, transparent 100%)',
    btnBg: 'linear-gradient(135deg, #34D399, #10B981)',
    btnShadow: '0 6px 20px rgba(16, 185, 129, 0.45)',
    silhouetteColor: '#34D399',
    baseOpacity: 'opacity-45 group-hover:opacity-65',
  },
  2: {
    image: '/images/tiers/tier_2_tap_su.png',
    imgClass: 'right-[-6px] bottom-[2px] h-[94%] w-[64%] object-contain object-right-bottom',
    accent: '#38BDF8',
    badgeBg: 'linear-gradient(135deg, #38BDF8, #0EA5E9)',
    titleColor: '#38BDF8',
    border: 'rgba(56, 189, 248, 0.44)',
    topBar: 'linear-gradient(90deg, transparent, #38BDF8, transparent)',
    bg: 'radial-gradient(110% 95% at 88% 40%, rgba(14, 165, 233, 0.26) 0%, rgba(17, 76, 172, 0.95) 56%, rgba(7, 38, 102, 0.98) 100%)',
    scrim: 'linear-gradient(90deg, rgba(8, 42, 110, 0.84) 0%, rgba(8, 42, 110, 0.56) 44%, rgba(8, 42, 110, 0.08) 76%, transparent 100%)',
    btnBg: 'linear-gradient(135deg, #67E8F9, #0EA5E9)',
    btnShadow: '0 6px 20px rgba(14, 165, 233, 0.45)',
    silhouetteColor: '#38BDF8',
    baseOpacity: 'opacity-45 group-hover:opacity-65',
  },
  3: {
    image: '/images/tiers/tier_3_phong_trao.png',
    imgClass: 'right-[-4px] bottom-[-6px] h-[96%] w-[56%] object-contain object-bottom',
    accent: '#FACC15',
    badgeBg: 'linear-gradient(135deg, #FDE047, #F59E0B)',
    titleColor: '#FDE047',
    border: 'rgba(250, 204, 21, 0.46)',
    topBar: 'linear-gradient(90deg, transparent, #FACC15, transparent)',
    bg: 'radial-gradient(110% 95% at 88% 40%, rgba(234, 179, 8, 0.24) 0%, rgba(17, 76, 172, 0.95) 56%, rgba(7, 38, 102, 0.98) 100%)',
    scrim: 'linear-gradient(90deg, rgba(8, 42, 110, 0.85) 0%, rgba(8, 42, 110, 0.58) 46%, rgba(8, 42, 110, 0.1) 78%, transparent 100%)',
    btnBg: 'linear-gradient(135deg, #FDE047, #F59E0B)',
    btnShadow: '0 6px 20px rgba(245, 158, 11, 0.45)',
    silhouetteColor: '#FACC15',
    baseOpacity: 'opacity-42 group-hover:opacity-62',
  },
  4: {
    image: '/images/tiers/tier_4_chuyen_nghiep.png',
    imgClass: 'right-[-6px] bottom-[-4px] h-[98%] w-[58%] object-contain object-bottom',
    accent: '#FB923C',
    badgeBg: 'linear-gradient(135deg, #FB923C, #EA580C)',
    titleColor: '#FB923C',
    border: 'rgba(251, 146, 60, 0.5)',
    topBar: 'linear-gradient(90deg, transparent, #F97316, transparent)',
    bg: 'radial-gradient(110% 95% at 88% 40%, rgba(234, 88, 12, 0.28) 0%, rgba(17, 76, 172, 0.95) 56%, rgba(7, 38, 102, 0.98) 100%)',
    scrim: 'linear-gradient(90deg, rgba(8, 42, 110, 0.85) 0%, rgba(8, 42, 110, 0.58) 46%, rgba(8, 42, 110, 0.1) 78%, transparent 100%)',
    btnBg: 'linear-gradient(135deg, #FDBA74, #EA580C)',
    btnShadow: '0 6px 22px rgba(234, 88, 12, 0.5)',
    silhouetteColor: '#FB923C',
    baseOpacity: 'opacity-45 group-hover:opacity-65',
  },
  5: {
    image: '/images/tiers/tier_5_huyen_thoai.png',
    imgClass: 'right-[-6px] bottom-[-4px] h-[98%] w-[60%] object-contain object-bottom',
    accent: '#FACC15',
    badgeBg: 'linear-gradient(135deg, #FDE047, #F59E0B)',
    titleColor: '#FEF08A',
    border: 'rgba(250, 204, 21, 0.62)',
    topBar: 'linear-gradient(90deg, #A855F7, #FDE047, #A855F7)',
    bg: 'radial-gradient(110% 95% at 82% 40%, rgba(168, 85, 247, 0.34) 0%, rgba(17, 76, 172, 0.95) 52%, rgba(7, 38, 102, 0.98) 100%)',
    scrim: 'linear-gradient(90deg, rgba(8, 42, 110, 0.86) 0%, rgba(8, 42, 110, 0.56) 46%, rgba(8, 42, 110, 0.08) 78%, transparent 100%)',
    btnBg: 'linear-gradient(135deg, #FEF08A, #F59E0B)',
    btnShadow: '0 6px 24px rgba(250, 204, 21, 0.55)',
    silhouetteColor: '#E9D5FF',
    baseOpacity: 'opacity-52 group-hover:opacity-74',
    isLegend: true,
  },
};

const SILHOUETTE_MASK =
  'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 20%, rgba(0,0,0,0.95) 48%, #000 100%)';

function FallbackSilhouette({ color }) {
  return (
    <svg
      viewBox="0 0 180 170"
      className="pointer-events-none select-none absolute -right-2 -bottom-2 w-40 h-40 opacity-[0.22] group-hover:opacity-[0.34] transition-all duration-300 group-hover:scale-[1.03]"
      aria-hidden="true"
    >
      <circle cx="106" cy="52" r="11" fill={color} />
      <path
        d="M106 64 C96 76, 94 96, 96 114 L80 154 L94 158 L106 122 L122 156 L136 152 L118 110 C122 92, 116 76, 106 64 Z"
        fill={color}
      />
      <path d="M98 72 L74 48 L70 34 M114 74 L142 54 L154 42" fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="64" cy="22" rx="12" ry="17" transform="rotate(-24 64 22)" fill="none" stroke={color} strokeWidth="2.8" />
      <line x1="71" y1="38" x2="78" y2="54" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

function TierSilhouette({ theme, alt }) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'loaded' | 'error'

  return (
    <>
      {/* Safe minimal fallback shown while image loads or if image fails */}
      {status !== 'loaded' && <FallbackSilhouette color={theme.silhouetteColor} />}

      {status !== 'error' && (
        <img
          src={theme.image}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable="false"
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
          className={`pointer-events-none select-none absolute mix-blend-screen transition-all duration-300 ease-out group-hover:scale-[1.035] group-hover:translate-x-[3px] group-hover:-translate-y-[2px] ${theme.imgClass} ${
            status === 'loaded' ? theme.baseOpacity : 'opacity-0'
          }`}
          style={{
            WebkitMaskImage: SILHOUETTE_MASK,
            maskImage: SILHOUETTE_MASK,
            filter: theme.isLegend
              ? 'drop-shadow(0 0 18px rgba(192, 132, 252, 0.55))'
              : `drop-shadow(0 0 14px ${theme.accent}44)`,
          }}
        />
      )}

      {/* Subtle left-side readability scrim keeping text, badges & buttons 100% crisp */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: theme.scrim }}
        aria-hidden="true"
      />
    </>
  );
}

export default function PracticeScreen({
  matchType,
  format,
  partnerBotLevel,
  profile,
  botCoins,
  onSelectMatchType,
  onSelectFormat,
  onSelectPartnerBotLevel,
  onStartPracticeBot,
  onStartBasicTraining,
}) {
  return (
    <div className="space-y-5">
      {/* Top Glass Filter Bar */}
      <div
        className="rounded-2xl border-2 border-sky-300/70 px-4 sm:px-5 py-3.5 sm:py-4 shadow-2xl space-y-3"
        style={{
          background: 'var(--panel-bg)',
          backdropFilter: 'blur(12px)',
        }}
      >
        {/* Row 1: Mode Switcher + Basic Coach Training CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-sky-100/90">Chế độ:</span>
            <div className="inline-flex items-center rounded-xl bg-[#051F5C]/55 border border-white/12 p-1 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => onSelectMatchType('singles')}
                className={`rounded-lg px-3.5 py-1.5 cursor-pointer transition-all flex items-center gap-1.5 ${
                  matchType !== 'doubles'
                    ? 'bg-gradient-to-r from-emerald-400 to-emerald-500 text-slate-950 shadow-[0_2px_12px_rgba(52,211,153,0.45)]'
                    : 'text-sky-100 hover:text-white'
                }`}
              >
                <span><GameIcon name="shuttle" /></span>
                <span>Đánh Đơn (1v1)</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectMatchType('doubles')}
                className={`rounded-lg px-3.5 py-1.5 cursor-pointer transition-all flex items-center gap-1.5 ${
                  matchType === 'doubles'
                    ? 'bg-gradient-to-r from-sky-400 to-cyan-400 text-slate-950 shadow-[0_2px_12px_rgba(56,189,248,0.45)]'
                    : 'text-sky-100 hover:text-white'
                }`}
              >
                <span><GameIcon name="users" /></span>
                <span>Đánh Đôi (2v2 · Cùng QG)</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onStartBasicTraining}
            className="rounded-xl border border-sky-400/45 bg-sky-500/12 hover:bg-sky-500/22 hover:border-sky-300/70 px-3.5 py-2 text-xs font-extrabold text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.16)] transition-all cursor-pointer flex items-center gap-1.5"
          >
            <span><GameIcon name="cap" /></span>
            <span>Sân tập cơ bản cùng HLV →</span>
          </button>
        </div>

        {/* Row 2: Match Format & Optional Doubles Partner Level */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-3 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-sky-100/90 mr-0.5">Thể thức:</span>
            {FORMAT_ORDER.map((fid) => {
              const active = format === fid;
              return (
                <button
                  key={fid}
                  type="button"
                  onClick={() => onSelectFormat(fid)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-extrabold border transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-400/18 text-amber-200 border-amber-400/80 shadow-[0_0_12px_rgba(251,191,36,0.25)]'
                      : 'bg-white/[0.04] text-sky-100 border-white/12 hover:border-white/30 hover:text-white'
                  }`}
                >
                  {FORMATS[fid].label}
                </button>
              );
            })}
          </div>

          {matchType === 'doubles' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black uppercase tracking-[0.12em] text-sky-300 mr-1">Bot đồng đội:</span>
              {[
                [0, 'Cùng cấp đối thủ'],
                [1, 'Cấp 1'],
                [2, 'Cấp 2'],
                [3, 'Cấp 3'],
                [4, 'Cấp 4'],
                [5, 'Cấp 5'],
              ].map(([lv, lbl]) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => onSelectPartnerBotLevel(lv)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition-all cursor-pointer ${
                    partnerBotLevel === lv
                      ? 'bg-sky-400/20 text-sky-200 border-sky-400/80 shadow-[0_0_10px_rgba(56,189,248,0.25)]'
                      : 'bg-white/[0.04] text-sky-100 border-white/12 hover:border-white/30 hover:text-white'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 5 Minimalist Silhouette Difficulty Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {BOT_LEVELS.map((lv) => {
          const theme = PRACTICE_THEMES[lv.id] || PRACTICE_THEMES[1];
          const winsCount = Number(profile?.botWins?.[lv.id - 1] || 0);
          const coinReward = botCoins?.[lv.id - 1];
          const tourRef = tournamentByLevel(lv.id);

          return (
            <div
              key={lv.id}
              onClick={() => onStartPracticeBot(lv.id, matchType)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onStartPracticeBot(lv.id, matchType);
                }
              }}
              className="group relative overflow-hidden rounded-2xl p-4 sm:p-5 flex flex-col justify-between transition-all duration-250 hover:-translate-y-1 cursor-pointer select-none"
              style={{
                background: theme.bg,
                border: `1.5px solid ${theme.border}`,
                boxShadow: theme.isLegend
                  ? '0 14px 36px rgba(168, 85, 247, 0.28), inset 0 1px 0 rgba(254, 240, 138, 0.35)'
                  : '0 12px 30px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
              }}
            >
              {/* Luminous top rim highlight bar */}
              <div
                className="pointer-events-none absolute top-0 left-6 right-6 h-[2px] opacity-90 z-10"
                style={{ background: theme.topBar }}
              />

              {/* Right-side seamlessly blended tier silhouette image + readability scrim */}
              <TierSilhouette theme={theme} alt="" />

              {/* Foreground Header, Description & Roster Chips */}
              <div className="relative z-10">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10.5px] font-black uppercase tracking-[0.08em] text-slate-950 shadow-sm"
                    style={{ background: theme.badgeBg }}
                  >
                    Độ khó {lv.id} / 5
                  </span>
                  <span className="text-amber-300 text-sm tracking-[0.14em] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]" aria-label={`${lv.id} trên 5 sao`}>
                    {'★'.repeat(lv.id)}
                    <span className="text-white/25">{'★'.repeat(5 - lv.id)}</span>
                  </span>
                </div>

                <h3
                  className="font-display text-xl font-black uppercase tracking-wide mt-3 flex items-center gap-1.5 drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]"
                  style={{ color: theme.titleColor }}
                >
                  <span>{lv.name}</span>
                  {theme.isLegend && (
                    <span className="text-base leading-none drop-shadow-[0_0_8px_rgba(250,204,21,0.7)]" aria-hidden="true">
                      <GameIcon name="crown" />
                    </span>
                  )}
                </h3>

                <p className="text-[12.5px] text-slate-100/90 mt-1.5 leading-relaxed max-w-[78%] min-h-[38px] drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {lv.desc}
                </p>

                {/* Roster preview chips */}
                <div className="mt-3 flex flex-wrap gap-1.5 max-w-[82%]">
                  {(tourRef?.roster || []).slice(0, 3).map((p) => (
                    <span
                      key={p.name}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-950/78 border border-white/15 px-2 py-0.5 text-[11px] font-semibold text-slate-100 backdrop-blur-sm shadow-sm"
                    >
                      <span>{p.flag}</span>
                      <span>{p.name}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Card Footer: Wins/Coins + Prominent Cursor-Pointer CTA Button */}
              <div className="relative z-10 mt-5 pt-3 border-t border-white/12 flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-200 flex flex-wrap items-center gap-x-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  {winsCount > 0 ? (
                    <span className="text-emerald-300">✓ Đã thắng {winsCount} lần</span>
                  ) : (
                    <span className="text-sky-100/85">Chưa thắng:</span>
                  )}
                  {coinReward != null && (
                    <span className="font-mono font-extrabold text-amber-300">+{coinReward} xu</span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartPracticeBot(lv.id, matchType);
                  }}
                  className="rounded-xl px-3.5 py-2 text-xs font-black uppercase tracking-wider text-slate-950 transition-all duration-150 group-hover:brightness-110 active:scale-95 cursor-pointer shrink-0"
                  style={{
                    background: theme.btnBg,
                    boxShadow: theme.btnShadow,
                  }}
                >
                  ĐẤU TẬP →
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
