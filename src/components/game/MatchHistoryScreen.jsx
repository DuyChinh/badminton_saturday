import GameIcon from './GameIcon';
import { useCallback, useMemo, useState } from 'react';
import { BOT_LEVELS } from '../../game/ai';
import { findPlayerCountry } from '../../game/flags';
import { tournamentById, tournamentByLevel } from '../../game/tournaments';

function formatRelativeTime(iso) {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Hôm qua';
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return new Date(ts).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

function WinRateRing({ pct = 0 }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const winLen = (Math.max(0, Math.min(100, pct)) / 100) * c;
  const lossLen = Math.max(0, c - winLen);

  return (
    <div className="relative w-11 h-11 shrink-0 flex items-center justify-center" aria-hidden="true">
      <svg viewBox="0 0 42 42" className="w-11 h-11 -rotate-90">
        <circle cx="21" cy="21" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="3.8" />
        {lossLen > 0.5 && (
          <circle
            cx="21"
            cy="21"
            r={r}
            fill="none"
            stroke="#ef4444"
            strokeOpacity="0.72"
            strokeWidth="3.8"
            strokeDasharray={`${lossLen} ${c}`}
            strokeDashoffset={-winLen}
            strokeLinecap="round"
          />
        )}
        {winLen > 0.5 && (
          <circle
            cx="21"
            cy="21"
            r={r}
            fill="none"
            stroke="#10b981"
            strokeWidth="3.8"
            strokeDasharray={`${winLen} ${c}`}
            strokeLinecap="round"
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 text-emerald-300" fill="currentColor">
          <rect x="2.5" y="9" width="2.4" height="5" rx="0.8" opacity="0.65" />
          <rect x="6.8" y="5.5" width="2.4" height="8.5" rx="0.8" opacity="0.85" />
          <rect x="11.1" y="2.5" width="2.4" height="11.5" rx="0.8" />
        </svg>
      </span>
    </div>
  );
}

const TOUR_LOG_WINDOW_MS = 30 * 60 * 1000;

export default function MatchHistoryScreen({
  recent = [],
  myId = '',
  hasPlayer = false,
  tourStore = null,
  onOpenGate,
  onGoPlay,
}) {
  const [resultFilter, setResultFilter] = useState('all'); // 'all' | 'win' | 'loss'
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'singles' | 'doubles'

  // Build quick lookup from local tournament recentLogs so tournament matches show exact stage (Vòng bảng / Bán kết / Chung kết)
  const tourLogIndex = useMemo(() => {
    const map = new Map();
    const runs = Object.values(tourStore?.activeRuns || {});
    for (const run of runs) {
      const tour = run?.level ? tournamentByLevel(run.level) : null;
      for (const log of run?.recentLogs || []) {
        if (log.at) continue; // timestamped entries are matched through matchLog
        const key = `${String(log.p2 || '').trim()}|${String(log.score || '').trim()}`;
        if (!map.has(key)) {
          map.set(key, {
            round: log.round || 'Vòng bảng',
            city: tour?.city || '',
            tourName: tour?.name || '',
          });
        }
      }
    }
    return map;
  }, [tourStore]);

  // Timestamped log that outlives a finished or reset run. A practice match against the same opponent
  // with the same score is told apart by when it was played.
  const findTourLog = useCallback(
    (opponent, score, createdAt) => {
      const log = (tourStore?.matchLog || []).find(
        (l) =>
          String(l.p2 || '').trim() === opponent &&
          String(l.score || '').trim() === score &&
          Math.abs(l.at - new Date(createdAt).getTime()) < TOUR_LOG_WINDOW_MS,
      );
      if (!log) return null;
      const tour = tournamentById(log.tournamentId);
      return { round: log.round || 'Vòng bảng', city: tour?.city || '', tourName: tour?.name || '' };
    },
    [tourStore],
  );

  // Normalize all existing recent matches while preserving 100% of original fields
  const normalized = useMemo(() => {
    return (recent || []).map((m, idx) => {
      const players = Array.isArray(m.players) ? m.players : [];
      const rawIdx = players.findIndex((p) => String(p.member) === String(myId));
      const myIdx = rawIdx >= 0 ? rawIdx : 0;
      const isDoubles = m.matchType === 'doubles' || players.length >= 4;
      const myTeam = players[myIdx]?.team ?? (myIdx & 1);
      const won = m.winner === myTeam;
      const games = (m.games || []).map((x) => (myTeam === 0 ? x : [x[1], x[0]]));
      const scoreCompact = games.map((x) => `${x[0]}-${x[1]}`).join(' · ');
      const scoreDisplay = games.length ? games.map((x) => `${x[0]} - ${x[1]}`).join('  ·  ') : '0 - 0';

      let partner = null;
      let opponents = [];
      let botLevel = null;

      if (isDoubles) {
        const pObj = players.find((p, i) => i !== myIdx && (p.team ?? (i & 1)) === myTeam);
        if (pObj?.name) {
          const pInfo = findPlayerCountry(pObj.name, 'VIE');
          partner = { name: pObj.name, flag: pInfo.flag, country: pInfo.country };
        }
        const rawOpps = players.filter((p, i) => (p.team ?? (i & 1)) !== myTeam);
        opponents = rawOpps.map((o, oi) => {
          if (o.bot && !botLevel) botLevel = o.bot;
          const cleanName =
            o.name && !/^Bot cấp \d/.test(o.name)
              ? o.name
              : BOT_LEVELS[(o.bot || 1) - 1]?.bots?.[oi] || `Bot Cấp ${o.bot || 1}`;
          const cInfo = findPlayerCountry(cleanName, 'VIE');
          return { name: cleanName, flag: cInfo.flag, country: cInfo.country };
        });
      } else {
        const opp = players[1 - myIdx] || {};
        if (opp.bot) botLevel = opp.bot;
        const cleanName =
          m.mode === 'bot'
            ? opp.name && !/^Bot cấp \d$/.test(opp.name)
              ? opp.name
              : BOT_LEVELS[(opp.bot || 1) - 1]?.bots?.[0] || 'Đối thủ'
            : opp.name || 'Đối thủ';
        const cInfo = findPlayerCountry(cleanName, 'VIE');
        opponents = [{ name: cleanName, flag: cInfo.flag, country: cInfo.country }];
      }

      // Build clean mode/stage label for right column
      let modeLabel = '';
      if (m.mode === 'pvp') {
        const delta = rawIdx >= 0 ? Number(players[myIdx]?.ratingDelta || 0) : 0;
        modeLabel = delta !== 0 ? 'Đấu Online · Xếp hạng' : 'Đấu Online · Giao hữu';
      } else {
        const mainOppName = opponents[0]?.name || '';
        const tourMatch =
          findTourLog(mainOppName, scoreCompact, m.createdAt) || tourLogIndex.get(`${mainOppName}|${scoreCompact}`);
        const lvlMeta = BOT_LEVELS[(botLevel || 1) - 1];
        const tourMeta = botLevel ? tournamentByLevel(botLevel) : null;
        if (tourMatch) {
          modeLabel = `Giải đấu · ${tourMatch.round}${tourMatch.city ? ` · ${tourMatch.city}` : ''}`;
        } else if (lvlMeta) {
          modeLabel = `Tập luyện · ${lvlMeta.name}${tourMeta?.name ? ` · ${tourMeta.name}` : ''}`;
        } else {
          modeLabel = 'Đấu máy';
        }
      }

      const ratingDelta = m.mode === 'pvp' && rawIdx >= 0 ? Number(players[myIdx]?.ratingDelta || 0) : 0;

      return {
        id: m._id || `match-${idx}`,
        won,
        isDoubles,
        partner,
        opponents,
        scoreDisplay,
        mode: m.mode,
        modeLabel,
        ratingDelta,
        forfeit: m.endedBy === 'forfeit',
        relTime: formatRelativeTime(m.createdAt),
      };
    });
  }, [recent, myId, tourLogIndex, findTourLog]);

  // Aggregate summary stats from the full recent list
  const summary = useMemo(() => {
    const total = normalized.length;
    const wins = normalized.filter((m) => m.won).length;
    const losses = total - wins;
    const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;

    // Current active streak (from newest match) + longest win streak in recent history
    let curWinStreak = 0;
    for (const m of normalized) {
      if (m.won) curWinStreak++;
      else break;
    }
    let bestWinStreak = 0;
    let runW = 0;
    for (const m of normalized) {
      if (m.won) {
        runW++;
        if (runW > bestWinStreak) bestWinStreak = runW;
      } else {
        runW = 0;
      }
    }
    let curLossStreak = 0;
    for (const m of normalized) {
      if (!m.won) curLossStreak++;
      else break;
    }

    let streakText = '';
    let streakTone = 'neutral'; // 'win' | 'loss' | 'neutral'
    if (curWinStreak >= 2) {
      streakText = `${curWinStreak} THẮNG LIÊN TIẾP`;
      streakTone = 'win';
    } else if (bestWinStreak >= 2) {
      streakText = `${bestWinStreak} THẮNG LIÊN TIẾP`;
      streakTone = 'win';
    } else if (curLossStreak >= 2) {
      streakText = `${curLossStreak} THUA LIÊN TIẾP`;
      streakTone = 'loss';
    } else if (wins > 0) {
      streakText = '1 THẮNG';
      streakTone = 'win';
    }

    return { total, wins, losses, winRate, streakText, streakTone };
  }, [normalized]);

  const filtered = useMemo(() => {
    return normalized.filter((m) => {
      if (resultFilter === 'win' && !m.won) return false;
      if (resultFilter === 'loss' && m.won) return false;
      if (typeFilter === 'singles' && m.isDoubles) return false;
      if (typeFilter === 'doubles' && !m.isDoubles) return false;
      return true;
    });
  }, [normalized, resultFilter, typeFilter]);

  if (!hasPlayer) {
    return (
      <div className="w-full max-w-2xl mx-auto my-auto game-panel p-8 text-center">
        <div className="text-4xl mb-3 text-amber-300"><GameIcon name="scroll" /></div>
        <h2 className="font-display text-lg font-black text-white">Chưa có hồ sơ thi đấu</h2>
        <p className="text-sm text-slate-300/80 mt-1.5">
          Đăng nhập hoặc đặt tên tay vợt để lưu và theo dõi toàn bộ lịch sử trận đấu của bạn.
        </p>
        {onOpenGate && (
          <button
            type="button"
            onClick={onOpenGate}
            className="mt-5 btn-primary text-sm"
          >
            Đặt tên / Đăng nhập ngay
          </button>
        )}
      </div>
    );
  }

  if (normalized.length === 0) {
    return (
      <div className="w-full max-w-2xl mx-auto my-auto game-panel p-8 text-center">
        <div className="text-4xl mb-3 text-amber-300"><GameIcon name="shuttle" /></div>
        <h2 className="font-display text-lg font-black text-white">Chưa có trận đấu nào</h2>
        <p className="text-sm text-slate-300/80 mt-1.5">
          Hãy ra sân thi đấu trận đầu tiên — tỷ số, tỷ lệ thắng và chuỗi thắng sẽ hiển thị tại đây!
        </p>
        {onGoPlay && (
          <button
            type="button"
            onClick={onGoPlay}
            className="mt-5 btn-primary text-sm"
          >
            Ra sân thi đấu ngay
          </button>
        )}
      </div>
    );
  }

  const isAllActive = resultFilter === 'all' && typeFilter === 'all';

  return (
    <div className="w-full flex flex-col gap-3.5 pb-6">
      {/* 1. GLASSMORPHISM SUMMARY & QUICK-FILTER BAR */}
      <section
        className="rounded-2xl border border-white/12 bg-[#0D398E]/85 backdrop-blur-md px-4 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.45)] flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
        aria-label="Tóm tắt thành tích và bộ lọc"
      >
        {/* Summary Metrics */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          {/* Win Rate */}
          <div className="flex items-center gap-3">
            <WinRateRing pct={summary.winRate} />
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">Tỷ lệ thắng</div>
              <div className="font-display text-xl font-black text-white leading-tight tabular-nums">
                {summary.winRate}%
              </div>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-white/12" aria-hidden="true" />

          {/* W - L Record */}
          <div>
            <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
              <span aria-hidden="true"><GameIcon name="swords" /></span>
              <span>Thành tích</span>
            </div>
            <div className="font-display text-lg font-black leading-tight tabular-nums mt-0.5">
              <span className="text-emerald-300">{summary.wins}T</span>
              <span className="text-slate-400 mx-1.5">-</span>
              <span className="text-rose-300">{summary.losses}B</span>
            </div>
          </div>

          {summary.streakText && (
            <>
              <div className="hidden sm:block h-8 w-px bg-white/12" aria-hidden="true" />
              <div>
                <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  <span aria-hidden="true"><GameIcon name="flame" /></span>
                  <span>Chuỗi</span>
                </div>
                <div
                  className={`font-display text-base sm:text-lg font-black leading-tight tracking-wide mt-0.5 ${
                    summary.streakTone === 'win'
                      ? 'text-amber-300'
                      : summary.streakTone === 'loss'
                        ? 'text-rose-300'
                        : 'text-white'
                  }`}
                >
                  {summary.streakText}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Quick Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc lịch sử trận đấu">
          <button
            type="button"
            onClick={() => {
              setResultFilter('all');
              setTypeFilter('all');
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border transition-all cursor-pointer ${
              isAllActive
                ? 'bg-emerald-400/20 text-emerald-200 border-emerald-400/70 shadow-[0_0_16px_rgba(16,185,129,0.28)]'
                : 'bg-white/[0.04] text-slate-300 border-white/12 hover:bg-white/10 hover:text-white'
            }`}
          >
            Tất cả ({summary.total})
          </button>

          <button
            type="button"
            onClick={() => setResultFilter((cur) => (cur === 'win' ? 'all' : 'win'))}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border transition-all cursor-pointer ${
              resultFilter === 'win'
                ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/75 shadow-[0_0_14px_rgba(16,185,129,0.3)]'
                : 'bg-white/[0.04] text-slate-300 border-white/12 hover:bg-white/10 hover:text-white'
            }`}
          >
            Thắng ({summary.wins})
          </button>

          <button
            type="button"
            onClick={() => setResultFilter((cur) => (cur === 'loss' ? 'all' : 'loss'))}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border transition-all cursor-pointer ${
              resultFilter === 'loss'
                ? 'bg-rose-500/25 text-rose-200 border-rose-400/75 shadow-[0_0_14px_rgba(239,68,68,0.28)]'
                : 'bg-white/[0.04] text-slate-300 border-white/12 hover:bg-white/10 hover:text-white'
            }`}
          >
            Thua ({summary.losses})
          </button>

          <span className="hidden sm:inline-block h-5 w-px bg-white/12 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setTypeFilter((cur) => (cur === 'singles' ? 'all' : 'singles'))}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border transition-all cursor-pointer ${
              typeFilter === 'singles'
                ? 'bg-sky-500/25 text-sky-200 border-sky-400/75 shadow-[0_0_14px_rgba(56,189,248,0.28)]'
                : 'bg-white/[0.04] text-slate-300 border-white/12 hover:bg-white/10 hover:text-white'
            }`}
          >
            Đơn 1v1
          </button>

          <button
            type="button"
            onClick={() => setTypeFilter((cur) => (cur === 'doubles' ? 'all' : 'doubles'))}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold border transition-all cursor-pointer ${
              typeFilter === 'doubles'
                ? 'bg-sky-500/25 text-sky-200 border-sky-400/75 shadow-[0_0_14px_rgba(56,189,248,0.28)]'
                : 'bg-white/[0.04] text-slate-300 border-white/12 hover:bg-white/10 hover:text-white'
            }`}
          >
            Đôi 2v2
          </button>
        </div>
      </section>

      {/* 2. RESULT-CODED HORIZONTAL MATCH CARDS */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/12 bg-[#0D398E]/85 backdrop-blur-md py-10 px-4 text-center">
          <div className="text-sm font-bold text-slate-300">Không có trận nào khớp với bộ lọc hiện tại.</div>
          <button
            type="button"
            onClick={() => {
              setResultFilter('all');
              setTypeFilter('all');
            }}
            className="mt-3 rounded-lg border border-emerald-400/45 bg-emerald-400/15 hover:bg-emerald-400/25 px-3.5 py-1.5 text-xs font-extrabold text-emerald-200 cursor-pointer"
          >
            Hiện tất cả ({summary.total})
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((m) => {
            const accentHex = m.won ? '#10b981' : '#ef4444';
            const cardBg = m.won
              ? 'linear-gradient(90deg, rgba(16, 185, 129, 0.20) 0%, rgba(13, 62, 142, 0.82) 36%, rgba(9, 42, 108, 0.88) 100%)'
              : 'linear-gradient(90deg, rgba(239, 68, 68, 0.20) 0%, rgba(42, 18, 28, 0.76) 36%, rgba(9, 42, 108, 0.88) 100%)';
            const cardBorder = m.won ? 'rgba(16, 185, 129, 0.34)' : 'rgba(239, 68, 68, 0.32)';

            return (
              <article
                key={m.id}
                className="mh-card relative rounded-xl overflow-hidden backdrop-blur-md transition-all hover:brightness-110 shadow-[0_8px_24px_rgba(0,0,0,0.34)]"
                style={{
                  background: cardBg,
                  border: `1px solid ${cardBorder}`,
                }}
              >
                {/* Crisp 4px Left Accent Bar */}
                <span
                  className="absolute left-0 top-0 bottom-0 w-1"
                  style={{ backgroundColor: accentHex, boxShadow: `0 0 12px ${accentHex}` }}
                  aria-hidden="true"
                />

                <div className="pl-4 pr-4 py-2.5 sm:py-3 grid grid-cols-1 md:grid-cols-[minmax(0,1.45fr)_auto_minmax(0,1fr)] items-center gap-2.5 md:gap-4">
                  {/* LEFT COLUMN: Result Badge + Flags & Opponent Name(s) + Format Subtitle */}
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-[66px] shrink-0 text-center rounded-md py-1 text-[11px] font-black tracking-[0.08em] border ${
                        m.won
                          ? 'bg-emerald-500/18 text-emerald-300 border-emerald-400/50'
                          : 'bg-rose-500/18 text-rose-300 border-rose-400/50'
                      }`}
                    >
                      {m.won ? 'THẮNG' : 'THUA'}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm sm:text-[15px] font-extrabold text-white leading-snug">
                        {m.opponents.map((opp, oi) => (
                          <span key={`${opp.name}-${oi}`} className="inline-flex items-center gap-1.5 min-w-0">
                            {oi > 0 && <span className="text-slate-400 font-bold">/</span>}
                            <span className="text-base leading-none shrink-0" title={opp.country}>
                              {opp.flag}
                            </span>
                            <span className="truncate">{opp.name}</span>
                          </span>
                        ))}
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] font-semibold text-slate-300/80">
                        <span className="inline-flex items-center gap-1">
                          <span aria-hidden="true"><GameIcon name={m.isDoubles ? 'users' : 'shuttle'} /></span>
                          <span>{m.isDoubles ? 'Đôi 2v2' : 'Đơn 1v1'}</span>
                        </span>
                        {m.isDoubles && m.partner && (
                          <span className="text-sky-300/90 truncate">
                            · cùng {m.partner.flag} {m.partner.name}
                          </span>
                        )}
                        {m.forfeit && (
                          <span className="rounded bg-rose-500/20 border border-rose-400/35 px-1.5 py-0.2 text-[10px] font-bold text-rose-200">
                            Bỏ cuộc
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* CENTER COLUMN: Prominent Scoreboard Pill */}
                  <div className="flex items-center justify-between md:justify-center gap-2 pl-[78px] md:pl-0">
                    <span
                      className={`inline-flex items-center justify-center min-w-[82px] rounded-lg px-3 py-1 font-mono text-sm sm:text-[15px] font-black tracking-wide tabular-nums border shadow-inner ${
                        m.won
                          ? 'bg-emerald-500/18 text-emerald-200 border-emerald-400/45'
                          : 'bg-rose-500/18 text-rose-200 border-rose-400/45'
                      }`}
                    >
                      {m.scoreDisplay}
                    </span>

                    {/* Mobile-only compact timestamp next to score */}
                    {m.relTime && (
                      <span className="md:hidden text-[11px] font-semibold text-slate-400 shrink-0">{m.relTime}</span>
                    )}
                  </div>

                  {/* RIGHT COLUMN: Mode Label + ELO Delta + Relative Time */}
                  <div className="flex items-center justify-between md:justify-end gap-3 pl-[78px] md:pl-0 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-300/90 font-semibold truncate">{m.modeLabel}</span>
                      {m.ratingDelta !== 0 && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-black border shrink-0 ${
                            m.ratingDelta > 0
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                              : 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                          }`}
                        >
                          {m.ratingDelta > 0 ? `+${m.ratingDelta}` : m.ratingDelta} ELO
                        </span>
                      )}
                    </div>

                    {m.relTime && (
                      <span className="hidden md:inline-block text-[11.5px] font-semibold text-slate-400 whitespace-nowrap shrink-0 min-w-[78px] text-right">
                        {m.relTime}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
