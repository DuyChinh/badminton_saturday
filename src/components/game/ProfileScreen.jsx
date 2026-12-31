import GameIcon from './GameIcon';
import { Link } from 'react-router-dom';
import { TOURNAMENTS, MAX_TOURNAMENT_STARS, tournamentStatus } from '../../game/tournaments';
import { TierBadge } from './Leaderboard';

const HEX_CLIP = 'polygon(50% 2%, 94% 25%, 94% 75%, 50% 98%, 6% 75%, 6% 25%)';

function ProfileHexAvatar({ src, name, accent = '#34D399' }) {
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  return (
    <div
      className="relative shrink-0 w-16 h-16 sm:w-[68px] sm:h-[68px] p-[2.5px] flex items-center justify-center"
      style={{
        clipPath: HEX_CLIP,
        background: `linear-gradient(145deg, ${accent}, #94A3B8 55%, rgba(255,255,255,0.28))`,
        filter: `drop-shadow(0 0 12px ${accent}55)`,
      }}
    >
      <div
        className="w-full h-full flex items-center justify-center overflow-hidden"
        style={{
          clipPath: HEX_CLIP,
          background: 'radial-gradient(circle at 35% 30%, #15433b 0%, #091d25 70%, #06121c 100%)',
        }}
      >
        {src ? (
          <img src={src} alt={name} className="w-full h-full object-cover" />
        ) : (
          <span className="font-display text-2xl sm:text-[28px] font-black text-emerald-300 drop-shadow">
            {initial}
          </span>
        )}
      </div>
    </div>
  );
}

export default function ProfileScreen({
  me,
  user,
  isMember,
  guestPlayer,
  profile,
  myRank,
  tier,
  coins,
  coinsIcon,
  totalStars,
  tourBestStars,
  onEditNickname,
  onOpenTournament,
  onRenameGuest,
}) {
  const rating = profile?.rating ?? 1000;
  const pct = Math.max(4, Math.min(100, Math.round((tier?.progress ?? 0) * 100)));

  return (
    <div className="flex-1 flex items-center justify-center py-2">
      <div
        className="relative w-full max-w-[800px] overflow-hidden rounded-3xl border-2 border-sky-300/70 p-5 sm:p-7 shadow-2xl space-y-5"
        style={{
          background: 'var(--panel-bg)',
          backdropFilter: 'blur(16px)',
          boxShadow: 'var(--panel-shadow)',
        }}
      >
        {/* Subtle top-center studio rim gleam */}
        <div
          className="pointer-events-none absolute top-0 left-16 right-16 h-[2px] opacity-85"
          style={{ background: 'linear-gradient(90deg, transparent, #FDE047, transparent)' }}
          aria-hidden="true"
        />

        {/* 1. HEADER: Hex Avatar + Name + ELO + Big Gold Rank */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <ProfileHexAvatar src={user?.avatarUrl} name={me.name} accent={tier?.color || '#34D399'} />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-2xl sm:text-[28px] font-black text-white truncate">
                  {me.name}
                </h2>
                {isMember && (
                  <button
                    type="button"
                    onClick={onEditNickname}
                    className="shrink-0 rounded-lg border border-amber-300/60 bg-amber-300/15 hover:bg-amber-300/25 px-2.5 py-1 text-[11px] font-extrabold text-amber-100 transition-colors cursor-pointer"
                  >
                    <GameIcon name="edit" /> {profile?.nickname ? 'Sửa biệt danh' : 'Đặt biệt danh'}
                  </button>
                )}
              </div>
              {isMember && profile?.nickname && (
                <div className="text-xs text-sky-100/75 font-semibold mt-0.5">{user?.name}</div>
              )}
              <div className="mt-1.5 flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex items-center rounded-full bg-[#051F5C]/55 border border-white/14 px-2.5 py-0.5">
                  <TierBadge rating={rating} small />
                </span>
                <span className="font-mono text-sm sm:text-[15px] font-extrabold text-amber-300 tracking-wide">
                  {rating} ELO
                </span>
              </div>
            </div>
          </div>

          {myRank != null && (
            <div className="text-right shrink-0 pl-2">
              <div className="text-[10.5px] font-black uppercase tracking-[0.18em] text-sky-100/75">HẠNG</div>
              <div
                className="font-display text-3xl sm:text-4xl font-black text-amber-300 leading-none mt-0.5"
                style={{ textShadow: '0 0 22px rgba(251, 191, 36, 0.55)' }}
              >
                #{myRank}
              </div>
            </div>
          )}
        </div>

        {/* 2. TIER PROGRESS BAR */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-sky-100 tracking-wide uppercase">
              Bạn đang ở bậc: <b className="text-white font-black">{tier.name.toUpperCase()}</b>
            </span>
            {tier.next ? (
              <span className="flex items-center gap-2 font-semibold text-sky-100">
                <span>
                  Còn <b className="text-white font-mono">{tier.toNext}</b> điểm lên {tier.next.name}
                </span>
                <span className="text-slate-600">|</span>
                <span className="font-black uppercase tracking-wider" style={{ color: tier.next.color || '#FACC15' }}>
                  {tier.next.name} {tier.next.icon}
                </span>
              </span>
            ) : (
              <span className="font-black text-amber-300">ĐỈNH CAO THÁCH ĐẤU!</span>
            )}
          </div>
          <div className="relative h-2.5 w-full rounded-full bg-[#051F5C]/55 border border-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${pct}%`,
                background: 'linear-gradient(90deg, #10B981 0%, #34D399 58%, #A7F3D0 92%, #FEF08A 100%)',
                boxShadow: '0 0 14px rgba(52, 211, 153, 0.85)',
              }}
            />
          </div>
        </div>

        {/* 3. COINS REWARD BAR */}
        {coins != null && (
          <div
            className="flex items-center justify-between rounded-xl border border-white/14 px-4 py-3"
            style={{
              background: 'linear-gradient(90deg, rgba(251, 191, 36, 0.10) 0%, rgba(5, 31, 92, 0.6) 45%, rgba(251, 191, 36, 0.12) 100%)',
            }}
          >
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-300 text-xs font-black flex items-center justify-center">
                $
              </span>
              <span className="text-xs font-black uppercase tracking-[0.14em] text-slate-100">TIỀN THƯỞNG</span>
            </div>
            <div className="inline-flex items-center gap-2 font-mono text-base sm:text-lg font-black text-amber-300 tabular-nums">
              {coinsIcon && <img src={coinsIcon} alt="" className="w-5 h-5 object-contain drop-shadow" draggable="false" />}
              <span>{coins.toLocaleString('vi-VN')} xu</span>
            </div>
          </div>
        )}

        {/* 4. THREE HIGH-CONTRAST STAT CARDS */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
          <div className="rounded-2xl border border-white/12 bg-[#051F5C]/55 px-3 py-3.5 text-center shadow-inner">
            <div className="font-mono text-xl sm:text-2xl font-black tracking-tight text-white tabular-nums">
              <span className="text-emerald-400">{profile?.wins ?? 0}</span>
              <span className="text-sky-200/60 mx-1">-</span>
              <span>{profile?.losses ?? 0}</span>
            </div>
            <div className="mt-1.5 inline-flex items-center justify-center gap-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.1em] text-sky-100/75">
              <span className="text-emerald-400" aria-hidden="true">✓</span>
              <span>THẮNG - THUA</span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/12 bg-[#051F5C]/55 px-3 py-3.5 text-center shadow-inner">
            <div className="font-mono text-xl sm:text-2xl font-black text-orange-400 tabular-nums flex items-center justify-center gap-1">
              <span className="text-lg sm:text-xl leading-none" aria-hidden="true"><GameIcon name="flame" /></span>
              <span>{profile?.streak ?? 0}</span>
            </div>
            <div className="mt-1.5 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.1em] text-sky-100/75">
              CHUỖI THẮNG
            </div>
          </div>

          <div className="rounded-2xl border border-white/12 bg-[#051F5C]/55 px-3 py-3.5 text-center shadow-inner">
            <div className="font-mono text-xl sm:text-2xl font-black text-sky-300 tabular-nums flex items-center justify-center gap-1.5">
              <span className="text-base sm:text-lg leading-none" aria-hidden="true"><GameIcon name="shuttle" /></span>
              <span>{profile?.maxSmash || '–'}</span>
            </div>
            <div className="mt-1.5 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.1em] text-sky-100/75">
              ĐẬP KM/H
            </div>
          </div>
        </div>

        {/* 5. BWF TOURNAMENT ACHIEVEMENTS (5 HORIZONTAL CARDS) */}
        <div className="pt-2 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-xs sm:text-sm font-black uppercase tracking-[0.12em] text-white">
              <span className="text-amber-300" aria-hidden="true"><GameIcon name="trophy" /></span>
              <span>THÀNH TÍCH GIẢI ĐẤU BWF</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#051F5C]/55 border border-white/15 px-3 py-1 text-xs font-mono font-extrabold text-amber-300 tabular-nums">
              <span>★</span>
              <span className="text-white">{totalStars}</span>
              <span className="text-sky-100/75">/ {MAX_TOURNAMENT_STARS}</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {TOURNAMENTS.map((t) => {
              const st = tournamentStatus(t, {
                botWins: profile?.botWins,
                coins: coins ?? 0,
                tourStarsById: tourBestStars,
              });
              const isMaxed = st.stars >= t.maxStars;
              const hasProgress = st.unlocked && st.stars > 0 && !isMaxed;

              let cardStyle;
              if (isMaxed) {
                cardStyle = {
                  background: 'radial-gradient(100% 90% at 50% 15%, rgba(251, 191, 36, 0.28), rgba(44, 30, 12, 0.85) 80%)',
                  borderColor: 'rgba(251, 191, 36, 0.72)',
                  boxShadow: '0 0 22px rgba(251, 191, 36, 0.22), inset 0 1px 0 rgba(254, 240, 138, 0.35)',
                };
              } else if (hasProgress) {
                cardStyle = {
                  background: 'radial-gradient(100% 90% at 50% 15%, rgba(56, 189, 248, 0.28), rgba(8, 42, 107, 0.9) 80%)',
                  borderColor: 'rgba(56, 189, 248, 0.72)',
                  boxShadow: '0 0 22px rgba(56, 189, 248, 0.22), inset 0 1px 0 rgba(186, 230, 253, 0.35)',
                };
              } else if (st.unlocked) {
                cardStyle = {
                  background: 'linear-gradient(180deg, rgba(23, 89, 196, 0.6), rgba(7, 35, 98, 0.85))',
                  borderColor: 'rgba(255, 255, 255, 0.22)',
                };
              } else {
                cardStyle = {
                  background: 'rgba(5, 31, 92, 0.55)',
                  borderColor: 'rgba(255, 255, 255, 0.10)',
                };
              }

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenTournament?.(t.level)}
                  className={`rounded-2xl border p-3 text-center transition-all duration-200 hover:-translate-y-0.5 cursor-pointer flex flex-col items-center justify-center min-h-[104px] ${
                    !st.unlocked ? 'opacity-65 hover:opacity-90' : ''
                  }`}
                  style={cardStyle}
                >
                  <div className="text-2xl leading-none drop-shadow">
                    {st.unlocked ? t.flag : <GameIcon name="lock" />}
                  </div>
                  <div className={`text-[11.5px] font-extrabold mt-2 leading-tight line-clamp-2 min-[769px]:line-clamp-1 ${st.unlocked ? 'text-white' : 'text-sky-100/75'}`}>
                    {t.name}
                  </div>
                  <div className="mt-1 text-[11px] font-mono font-extrabold tabular-nums">
                    <span className={st.stars > 0 ? 'text-amber-300' : 'text-sky-200/60'}>★ {st.stars}</span>
                    <span className="text-sky-100/75"> / {t.maxStars}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 6. GUEST ACCOUNT STATUS BANNER */}
        {guestPlayer && (
          <div className="rounded-2xl border border-white/12 bg-[#051F5C]/55 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-sky-100 leading-relaxed">
              <span className="mt-0.5 w-5 h-5 rounded-full bg-sky-400/20 border border-sky-400/50 text-sky-300 text-[11px] font-black flex items-center justify-center shrink-0">
                i
              </span>
              <p className="m-0">
                Bạn đang chơi với tên <b className="text-white">{guestPlayer.name}</b> (khách). Thành tích vẫn được lưu;{' '}
                <b className="text-sky-300">đăng nhập</b> để gắn với tài khoản CLB và không lo mất khi đổi máy.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/login"
                className="rounded-xl px-4 py-2 text-xs font-black text-slate-950 transition-all hover:brightness-110 shadow-[0_4px_16px_rgba(245,158,11,0.4)] cursor-pointer"
                style={{ background: 'linear-gradient(180deg, #FDE047, #F59E0B)' }}
              >
                Đăng nhập
              </Link>
              <button
                type="button"
                onClick={onRenameGuest}
                className="rounded-xl border border-white/18 bg-white/[0.07] hover:bg-white/[0.14] px-3.5 py-2 text-xs font-extrabold text-white transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <span>Đổi tên</span>
                <span aria-hidden="true"><GameIcon name="edit" /></span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
