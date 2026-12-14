import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FORMATS } from '../../game/physics';
import {
  TOURNAMENTS,
  MAX_TOURNAMENT_STARS,
  totalStarsOf,
  tournamentStatus,
} from '../../game/tournaments';
import { sortGroupStandings, getNextUserMatch } from '../../game/tournamentEngine';

const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');

const PLACEMENT_BADGE = {
  champion: { label: '🥇 Vô địch', cls: 'bg-amber-400/20 text-amber-300 border-amber-400/45' },
  runnerUp: { label: '🥈 Á quân', cls: 'bg-slate-300/20 text-slate-200 border-slate-300/45' },
  semifinal: { label: '🥉 Bán kết', cls: 'bg-orange-400/20 text-orange-200 border-orange-400/45' },
  group: { label: 'Vòng bảng', cls: 'bg-white/10 text-slate-300 border-white/15' },
};

// Custom Esports Shield Crest SVG for each of the 5 International Tournaments
function TournamentCrest({ t, compact = false }) {
  const palettes = {
    1: { bg1: '#DC2626', bg2: '#7F1D1D', rim: '#FDE047', banner: '#FACC15', text: '#7F1D1D' },
    2: { bg1: '#2563EB', bg2: '#1E3A8A', rim: '#FDE047', banner: '#F59E0B', text: '#0F172A' },
    3: { bg1: '#E11D48', bg2: '#4C0519', rim: '#5EEAD4', banner: '#14B8A6', text: '#042F2E' },
    4: { bg1: '#D97706', bg2: '#451A03', rim: '#FDE68A', banner: '#F59E0B', text: '#451A03' },
    5: { bg1: '#7C3AED', bg2: '#1E1B4B', rim: '#FDE047', banner: '#FACC15', text: '#1E1B4B' },
  };
  const p = palettes[t.level] || palettes[1];
  const titleTop =
    t.level === 1 ? 'VIETNAM' : t.level === 2 ? 'MALAYSIA' : t.level === 3 ? 'CHINA' : t.level === 4 ? 'ASIAN' : 'WORLD';
  const titleBot = t.level <= 3 ? 'OPEN' : 'CUP';

  return (
    <svg
      viewBox="0 0 220 185"
      className={`${compact ? 'w-14' : 'w-[172px] sm:w-[198px]'} h-auto drop-shadow-[0_10px_18px_rgba(0,0,0,0.48)] select-none`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`crest-bg-${t.level}-${compact ? 'c' : 'f'}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.bg1} />
          <stop offset="100%" stopColor={p.bg2} />
        </linearGradient>
        <linearGradient id={`crest-gold-${t.level}-${compact ? 'c' : 'f'}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="50%" stopColor={p.rim} />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>
      <path
        d="M36 44 L110 24 L184 44 L176 122 C173 147 146 168 110 179 C74 168 47 147 44 122 Z"
        fill="#0B1324"
        stroke={`url(#crest-gold-${t.level}-${compact ? 'c' : 'f'})`}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M46 51 L110 34 L174 51 L167 119 C164 140 141 158 110 168 C79 158 56 140 53 119 Z"
        fill={`url(#crest-bg-${t.level}-${compact ? 'c' : 'f'})`}
      />
      <g opacity="0.22" fill="#FFFFFF">
        <polygon points="110,95 62,48 82,42" />
        <polygon points="110,95 98,38 122,38" />
        <polygon points="110,95 138,42 158,48" />
      </g>
      <g transform="translate(110, 40)">
        <path d="M-24 22 L-16 -14 L-6 -18 L6 -18 L16 -14 L24 22 Z" fill="#F8FAFC" stroke="#0B1324" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M-12 20 L-7 -16 M0 20 L0 -17 M12 20 L7 -16" stroke="#94A3B8" strokeWidth="2.2" />
        <path d="M-18 6 L18 6 M-21 15 L21 15" stroke="#0F172A" strokeWidth="2.4" />
        <path d="M-13 -16 C-13 -28 13 -28 13 -16 Z" fill="#FFFFFF" stroke="#0B1324" strokeWidth="3.5" />
        <path d="M-13 -15 L13 -15" stroke={p.rim} strokeWidth="3.2" />
      </g>
      <text
        x="110"
        y="99"
        textAnchor="middle"
        fill="#FFFFFF"
        stroke="#08101E"
        strokeWidth="7"
        paintOrder="stroke"
        fontWeight="900"
        fontSize={titleTop.length > 7 ? '27' : '31'}
        fontFamily="system-ui, -apple-system, sans-serif"
        letterSpacing="1"
      >
        {titleTop}
      </text>
      <path d="M52 108 L168 108 L162 136 L110 142 L58 136 Z" fill={p.banner} stroke="#08101E" strokeWidth="4" strokeLinejoin="round" />
      <text
        x="110"
        y="130"
        textAnchor="middle"
        fill={p.text}
        fontWeight="900"
        fontSize="21"
        fontFamily="system-ui, -apple-system, sans-serif"
        letterSpacing="2.5"
      >
        {titleBot}
      </text>
      <g fill="#FEF08A">
        <text x="90" y="159" textAnchor="middle" fontSize="11">★</text>
        <text x="110" y="163" textAnchor="middle" fontSize="14">★</text>
        <text x="130" y="159" textAnchor="middle" fontSize="11">★</text>
      </g>
    </svg>
  );
}

const POSTER_THEMES = {
  1: { grad: 'linear-gradient(180deg, #F97316 0%, #FACC15 48%, #EA580C 100%)', ribbon: 'rgba(124, 24, 12, 0.88)', ribbonText: '#FFFBEB' },
  2: { grad: 'linear-gradient(180deg, #38BDF8 0%, #2563EB 52%, #1E3A8A 100%)', ribbon: 'rgba(15, 23, 42, 0.86)', ribbonText: '#EFF6FF' },
  3: { grad: 'linear-gradient(180deg, #14B8A6 0%, #0F766E 52%, #134E4A 100%)', ribbon: 'rgba(4, 47, 46, 0.88)', ribbonText: '#F0FDFA' },
  4: { grad: 'linear-gradient(180deg, #F59E0B 0%, #D97706 52%, #78350F 100%)', ribbon: 'rgba(69, 26, 3, 0.88)', ribbonText: '#FFFBEB' },
  5: { grad: 'linear-gradient(180deg, #EC4899 0%, #7C3AED 52%, #312E81 100%)', ribbon: 'rgba(30, 27, 75, 0.90)', ribbonText: '#FAF5FF' },
};

function GroupStandingsTable({ title, group, highlightTop = 2, isDoubles = false }) {
  const rows = sortGroupStandings(group);
  return (
    <div className="rounded-2xl border border-white/15 bg-[#06152B]/88 overflow-hidden shadow-xl">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-white/[0.04]">
        <span className="font-display text-sm font-black text-white">{title}</span>
        <span className="text-[10.5px] font-bold text-emerald-300">Top {highlightTop} vào Bán kết</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-white/10">
              <th className="py-2 px-3 text-left w-8">#</th>
              <th className="py-2 px-2 text-left">{isDoubles ? 'Cặp Đôi (Cùng QG)' : 'Tay vợt'}</th>
              <th className="py-2 px-2 text-center">Trận</th>
              <th className="py-2 px-2 text-center">T-B</th>
              <th className="py-2 px-2 text-center">Hiệu số</th>
              <th className="py-2 px-3 text-right">Điểm</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const rank = i + 1;
              const q = rank <= highlightTop;
              const diff = r.pf - r.pa;
              return (
                <tr
                  key={r.id}
                  className={`border-b border-white/[0.06] last:border-b-0 ${
                    r.isUser ? 'bg-emerald-400/15' : ''
                  }`}
                >
                  <td className="py-2.5 px-3 font-mono font-black">
                    <span
                      className={`inline-flex w-5 h-5 rounded-md items-center justify-center text-[11px] ${
                        q ? 'bg-emerald-400/25 text-emerald-300' : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {rank}
                    </span>
                  </td>
                  <td className="py-2.5 px-2 font-bold text-white whitespace-nowrap">
                    <span className="mr-1.5">{r.flag}</span>
                    <span className={r.isUser ? 'text-emerald-300 font-black' : ''}>
                      {isDoubles && r.partnerName ? `${r.name} / ${r.partnerName}` : r.name}
                    </span>
                    {r.isUser && <span className="ml-1.5 text-[10px] rounded bg-emerald-400/25 px-1.5 py-0.5 text-emerald-200 font-black">BẠN</span>}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-300">{r.played}</td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-200">
                    {r.wins}-{r.losses}
                  </td>
                  <td className={`py-2.5 px-2 text-center font-mono font-bold ${diff > 0 ? 'text-emerald-300' : diff < 0 ? 'text-rose-300' : 'text-slate-400'}`}>
                    {diff > 0 ? `+${diff}` : diff}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-black text-amber-300">{r.pts}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function TournamentScreen({
  botWins = [],
  coins = 0,
  botCoins = [],
  tourStore = { activeRuns: {}, history: [], bestStars: {} },
  focusedTournamentId = null,
  onFocusTournament,
  selectedLevel = 1,
  matchType = 'singles',
  partnerBotLevel = 0,
  format = 'quick',
  onSelectMatchType,
  onSelectPartnerBotLevel,
  onSelectFormat,
  onStartOrResumeTournament,
  onPlayNextTournamentMatch,
  onResetTournamentRun,
  onPreviewAwards,
}) {
  const [activeIdx, setActiveIdx] = useState(() =>
    Math.max(0, Math.min(TOURNAMENTS.length - 1, (selectedLevel || 1) - 1)),
  );
  const [infoOpenId, setInfoOpenId] = useState(null);
  const [hubTab, setHubTab] = useState('bracket'); // 'bracket' | 'standings' | 'history'

  const totalStars = totalStarsOf(botWins, tourStore.bestStars);
  const statuses = TOURNAMENTS.map((t) => ({
    t,
    st: tournamentStatus(t, { botWins, coins, tourStarsById: tourStore.bestStars }),
    run: tourStore.activeRuns?.[t.id] || null,
  }));

  const current = statuses[activeIdx] || statuses[0];
  const currentRewardCoins = botCoins?.[current.t.level - 1] ?? [60, 120, 200, 300, 450][current.t.level - 1];

  const stepCarousel = (delta) => {
    setInfoOpenId(null);
    setActiveIdx((i) => Math.max(0, Math.min(TOURNAMENTS.length - 1, i + delta)));
  };

  useEffect(() => {
    if (focusedTournamentId) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') stepCarousel(-1);
      else if (e.key === 'ArrowRight') stepCarousel(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusedTournamentId]);

  const handleOpenTournament = (t, st) => {
    if (!st.unlocked) {
      const parts = [];
      if (st.missingStars > 0) parts.push(`thêm ${st.missingStars} ★`);
      if (st.missingCoins > 0) parts.push(`tích đủ ${fmt(t.reqCoins)} xu (thiếu ${fmt(st.missingCoins)} xu)`);
      toast.error(`Cần ${parts.join(' và ')} để mở khóa ${t.name}!`, { icon: '🔒' });
      return;
    }
    setHubTab('bracket');
    onStartOrResumeTournament?.(t);
  };

  // =========================================================================
  // VIEW B: LIVE TOURNAMENT HUB (Group Stage Standings + Bracket + History)
  // =========================================================================
  if (focusedTournamentId) {
    const focusedEntry = statuses.find((x) => x.t.id === focusedTournamentId) || statuses[0];
    const t = focusedEntry.t;
    const run = focusedEntry.run;
    const isDoubles = matchType === 'doubles';
    const nextMatch = getNextUserMatch(run);
    const tourHistory = (tourStore.history || []).filter((h) => h.tournamentId === t.id);

    return (
      <div className="w-full max-w-5xl mx-auto flex flex-col gap-4 pb-6">
        {/* Top Tournament Hub Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#06152B]/85 backdrop-blur-md px-4 py-3 shadow-xl">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onFocusTournament?.(null)}
              className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 px-3 py-2 text-xs font-extrabold text-white cursor-pointer shrink-0"
            >
              ← Chọn giải khác
            </button>
            <TournamentCrest t={t} compact />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black tracking-[0.14em] uppercase px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/35">
                  {t.flag} {t.tier}
                </span>
                <span className="text-[11px] font-bold text-slate-300 hidden sm:inline">
                  Vòng bảng {t.groupMatches} trận → Bán kết → Chung kết
                </span>
              </div>
              <h2 className="font-display text-lg sm:text-xl font-black text-white truncate mt-0.5">
                {t.name} · {t.viName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-black/40 border border-white/15 p-1">
            {[
              ['bracket', '⚔️ Sơ đồ & Trận đấu'],
              ['standings', '📊 Bảng xếp hạng'],
              ['history', `📜 Lịch sử (${tourHistory.length})`],
            ].map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setHubTab(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  hubTab === id ? 'bg-amber-400 text-slate-950 shadow' : 'text-slate-200 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: NEXT MATCH + KNOCKOUT BRACKET */}
        {hubTab === 'bracket' && run && (
          <div className="grid lg:grid-cols-[1.15fr_0.85fr] gap-4">
            {/* Next Match Hero Card */}
            <div className="rounded-2xl border-2 border-amber-300/45 bg-gradient-to-br from-[#0B254B]/95 to-[#061326]/95 p-5 shadow-2xl flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded-full bg-emerald-400/20 border border-emerald-400/45 px-3 py-1 text-xs font-black text-emerald-300">
                      {nextMatch ? nextMatch.roundLabel : 'Giải đấu đã kết thúc'}
                    </span>
                    <div className="inline-flex rounded-full bg-black/45 border border-white/15 p-0.5 text-[11px] font-extrabold">
                      <button
                        type="button"
                        onClick={() => onSelectMatchType?.('singles')}
                        className={`rounded-full px-2.5 py-0.5 cursor-pointer transition-colors ${!isDoubles ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'}`}
                      >
                        Đơn 1v1
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectMatchType?.('doubles')}
                        className={`rounded-full px-2.5 py-0.5 cursor-pointer transition-colors ${isDoubles ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'}`}
                      >
                        Đôi 2v2
                      </button>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-amber-300 tabular-nums">
                    Thành tích giải: {run.userWins}T - {run.userLosses}B
                  </span>
                </div>

                {nextMatch && (
                  <div className="mt-5 rounded-2xl border border-white/15 bg-black/35 p-5 text-center">
                    <div className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-sky-300 mb-3">
                      📍 {t.venue} · {t.city} {isDoubles ? '· ĐÔI NAM CÙNG QUỐC GIA' : ''}
                    </div>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                      <div className="flex flex-col items-center min-w-0">
                        <span className="text-3xl leading-none">🇻🇳</span>
                        <span className="font-display text-base sm:text-lg font-black text-emerald-300 mt-1.5 truncate max-w-full">
                          {run.playerName}
                        </span>
                        {isDoubles && nextMatch.userPartner && (
                          <span className="font-display text-xs sm:text-sm font-extrabold text-sky-300 mt-0.5 truncate max-w-full">
                            &amp; {nextMatch.userPartner.name}
                          </span>
                        )}
                        <span className="text-[10.5px] font-bold text-slate-400 mt-0.5">
                          {isDoubles ? 'VIE · Cặp đôi của bạn' : 'VIE · Bạn'}
                        </span>
                      </div>
                      <div className="font-display text-2xl sm:text-3xl font-black italic text-amber-300 px-2">VS</div>
                      <div className="flex flex-col items-center min-w-0">
                        <span className="text-3xl leading-none">{nextMatch.opponent.flag}</span>
                        <span className="font-display text-base sm:text-lg font-black text-white mt-1.5 truncate max-w-full">
                          {nextMatch.opponent.name}
                        </span>
                        {isDoubles && nextMatch.opponentPartner && (
                          <span className="font-display text-xs sm:text-sm font-extrabold text-orange-200 mt-0.5 truncate max-w-full">
                            &amp; {nextMatch.opponentPartner.name}
                          </span>
                        )}
                        <span className="text-[10.5px] font-bold text-slate-400 mt-0.5">
                          {nextMatch.opponent.country} · {isDoubles ? 'Đôi nam · ' : ''}{t.bot.name}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Prize Pool Preview */}
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-amber-400/12 border border-amber-400/30 py-2 px-1">
                    <div className="font-black text-amber-300">🥇 Vô địch</div>
                    <div className="text-[11px] text-white font-bold mt-0.5">+{fmt(t.prizePool.champion)} xu · +{t.starReward.champion} ★</div>
                  </div>
                  <div className="rounded-xl bg-slate-300/12 border border-slate-300/25 py-2 px-1">
                    <div className="font-black text-slate-200">🥈 Á quân</div>
                    <div className="text-[11px] text-white font-bold mt-0.5">+{fmt(t.prizePool.runnerUp)} xu · +{t.starReward.runnerUp} ★</div>
                  </div>
                  <div className="rounded-xl bg-orange-400/12 border border-orange-400/25 py-2 px-1">
                    <div className="font-black text-orange-200">🥉 Bán kết</div>
                    <div className="text-[11px] text-white font-bold mt-0.5">+{fmt(t.prizePool.semifinal)} xu · +{t.starReward.semifinal} ★</div>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-2.5">
                {nextMatch && (
                  <button
                    type="button"
                    onClick={() => onPlayNextTournamentMatch?.(t, run, nextMatch)}
                    className="tour-play-cta is-ready w-full"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="font-display text-xl font-black tracking-wide">VÀO TRẬN NGAY</span>
                      <span className="text-xl leading-none">🏸</span>
                    </span>
                    <span className="text-[11px] font-extrabold opacity-90">
                      {nextMatch.roundLabel} · {matchType === 'doubles' ? 'Đánh Đôi 2v2' : 'Đánh Đơn 1v1'} · {FORMATS[format]?.label}
                    </span>
                  </button>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300/80 pt-1">
                  <span>💾 Tiến trình giải được tự động lưu — bạn có thể dừng và quay lại bất cứ lúc nào.</span>
                  <div className="flex items-center gap-3 shrink-0">
                    {onPreviewAwards && (
                      <button
                        type="button"
                        onClick={() => onPreviewAwards(t)}
                        className="text-amber-300 hover:text-amber-200 font-extrabold underline cursor-pointer"
                      >
                        🏆 Xem thử lễ trao giải
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onResetTournamentRun?.(t.id)}
                      className="text-rose-300 hover:text-rose-200 font-bold underline cursor-pointer"
                    >
                      Làm mới giải
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Group Progress + Knockout Bracket */}
            <div className="space-y-4">
              {/* Group Schedule */}
              <div className="rounded-2xl border border-white/15 bg-[#06152B]/88 p-4 shadow-xl">
                <div className="text-xs font-black uppercase tracking-wider text-sky-300 mb-2.5">
                  Lịch thi đấu Vòng bảng ({run.userSchedule.filter((x) => x.played).length}/{run.groupMatches})
                </div>
                <div className="space-y-1.5">
                  {run.userSchedule.map((m) => (
                    <div
                      key={m.round}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs border ${
                        m.played
                          ? m.won
                            ? 'bg-emerald-400/12 border-emerald-400/30'
                            : 'bg-rose-400/12 border-rose-400/30'
                          : run.phase === 'group' && run.roundIndex + 1 === m.round
                            ? 'bg-amber-400/15 border-amber-400/45'
                            : 'bg-white/[0.03] border-white/10 opacity-75'
                      }`}
                    >
                      <span className="font-bold text-white truncate">
                        Trận {m.round}: {m.oppFlag} {isDoubles && m.oppPartnerName ? `${m.oppName} / ${m.oppPartnerName}` : m.oppName}
                      </span>
                      {m.played ? (
                        <span className={`font-mono font-black shrink-0 ml-2 ${m.won ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {m.won ? 'THẮNG' : 'THUA'} ({m.scoreText})
                        </span>
                      ) : run.phase === 'group' && run.roundIndex + 1 === m.round ? (
                        <span className="text-[10.5px] font-black text-amber-300 shrink-0 ml-2">▶ TIẾP THEO</span>
                      ) : (
                        <span className="text-[10.5px] text-slate-400 shrink-0 ml-2">Chờ đấu</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Knockout Bracket Card */}
              <div className="rounded-2xl border border-white/15 bg-[#06152B]/88 p-4 shadow-xl">
                <div className="text-xs font-black uppercase tracking-wider text-amber-300 mb-2.5">
                  🏆 Nhánh Vòng Loại Trực Tiếp
                </div>
                {run.bracket ? (
                  <div className="space-y-2 text-xs">
                    {[
                      ['Bán kết 1', run.bracket.sf1],
                      ['Bán kết 2', run.bracket.sf2],
                      ['🏆 Chung kết', run.bracket.final],
                    ].map(([label, m]) => (
                      <div key={label} className="rounded-xl border border-white/12 bg-black/30 px-3 py-2">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">{label}</div>
                        {m ? (
                          <div className="flex items-center justify-between gap-2 font-bold">
                            <span className={`truncate ${m.p1.isUser ? 'text-emerald-300 font-black' : 'text-white'}`}>
                              {m.p1.flag} {isDoubles && m.p1.partnerName ? `${m.p1.name} / ${m.p1.partnerName}` : m.p1.name}
                            </span>
                            <span className="font-mono text-amber-300 text-[11px] shrink-0">{m.score || 'vs'}</span>
                            <span className={`truncate text-right ${m.p2.isUser ? 'text-emerald-300 font-black' : 'text-white'}`}>
                              {m.p2.flag} {isDoubles && m.p2.partnerName ? `${m.p2.name} / ${m.p2.partnerName}` : m.p2.name}
                            </span>
                          </div>
                        ) : (
                          <div className="text-slate-400 italic">Chờ kết quả Bán kết</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 leading-relaxed">
                    Hoàn thành {run.groupMatches} trận vòng bảng và xếp <strong className="text-emerald-300">Top 2 Bảng A</strong> để giành vé vào <strong className="text-white">Bán kết</strong> & <strong className="text-amber-300">Chung kết</strong>!
                  </div>
                )}
              </div>
            </div>

            {/* Live Group A & Group B Standings directly visible inside the main Tournament screen! */}
            <div className="lg:col-span-2 grid md:grid-cols-2 gap-4">
              <GroupStandingsTable title="Bảng A (Bảng đấu của bạn)" group={run.groupA} highlightTop={2} isDoubles={isDoubles} />
              <GroupStandingsTable title="Bảng B (Bảng đấu còn lại)" group={run.groupB} highlightTop={2} isDoubles={isDoubles} />
            </div>
          </div>
        )}

        {/* TAB 2: OFFICIAL GROUP STANDINGS (BẢNG A & BẢNG B) */}
        {hubTab === 'standings' && run && (
          <div className="grid md:grid-cols-2 gap-4">
            <GroupStandingsTable title="Bảng A (Bảng đấu của bạn)" group={run.groupA} highlightTop={2} isDoubles={isDoubles} />
            <GroupStandingsTable title="Bảng B (Bảng đấu còn lại)" group={run.groupB} highlightTop={2} isDoubles={isDoubles} />
          </div>
        )}

        {/* TAB 3: TOURNAMENT HISTORY */}
        {hubTab === 'history' && (
          <div className="rounded-2xl border border-white/15 bg-[#06152B]/88 p-4 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base font-black text-white">Lịch sử tham dự {t.name}</h3>
              <span className="text-xs text-slate-400">{tourHistory.length} lần tham dự</span>
            </div>
            {tourHistory.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-400">
                Chưa có lịch sử hoàn thành giải {t.name}. Hãy hoàn tất giải đấu đầu tiên của bạn!
              </div>
            ) : (
              <div className="space-y-2">
                {tourHistory.map((h) => {
                  const badge = PLACEMENT_BADGE[h.placement] || PLACEMENT_BADGE.group;
                  return (
                    <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2.5">
                        <span className={`rounded-full border px-2.5 py-0.5 font-extrabold ${badge.cls}`}>{badge.label}</span>
                        <div>
                          <div className="font-bold text-white">
                            {h.wins}T - {h.losses}B {h.finalOpponent ? `· Trận cuối vs ${h.finalOpponent} (${h.finalScore})` : ''}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {new Date(h.date).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 font-mono font-black">
                        <span className="text-amber-300">+{fmt(h.coinsEarned)} 🪙</span>
                        <span className="text-sky-300">+{h.starsEarned} ★</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW A: 3-CARD COVER-FLOW TOURNAMENT POSTER CAROUSEL
  // =========================================================================
  const formatLabel = FORMATS[format]?.label || '1 ván · 11 điểm';

  return (
    <div className="tour-arcade-root">
      <div className="tour-carousel-stage">
        <button
          type="button"
          onClick={() => stepCarousel(-1)}
          disabled={activeIdx <= 0}
          className="tour-arrow tour-arrow-left"
          aria-label="Giải trước"
        >
          <svg viewBox="0 0 24 24" className="w-7 h-7 sm:w-8 sm:h-8" fill="currentColor">
            <path d="M16 4 L6 12 L16 20 Z" />
          </svg>
        </button>

        <div className="tour-carousel-track">
          {statuses.map(({ t, st, run }, idx) => {
            const offset = idx - activeIdx;
            if (Math.abs(offset) > 1) return null;
            const isCenter = offset === 0;
            const theme = POSTER_THEMES[t.level] || POSTER_THEMES[1];
            const rewardCoins = botCoins?.[t.level - 1] ?? [60, 120, 200, 300, 450][t.level - 1];
            const showInfo = infoOpenId === t.id && isCenter;
            const nextM = getNextUserMatch(run);

            return (
              <article
                key={t.id}
                onClick={() => {
                  if (!isCenter) {
                    setInfoOpenId(null);
                    setActiveIdx(idx);
                  }
                }}
                className={`tour-poster ${isCenter ? 'is-center' : offset < 0 ? 'is-left' : 'is-right'} ${
                  st.unlocked ? 'is-unlocked' : 'is-locked'
                }`}
                style={{ '--poster-bg': theme.grad, '--ribbon-bg': theme.ribbon, '--ribbon-ink': theme.ribbonText }}
              >
                <div className="tour-poster-rays" aria-hidden="true" />

                {/* Top tier badge + Star progress */}
                <div className="relative z-[2] flex items-center justify-between gap-2 px-3.5 pt-3">
                  <span className="rounded-full bg-black/45 border border-white/25 px-2.5 py-0.5 text-[10px] font-black tracking-[0.12em] text-white uppercase shadow">
                    {t.flag} {t.tier}
                  </span>
                  <div className="flex items-center gap-0.5 rounded-full bg-black/45 border border-white/20 px-2 py-0.5">
                    {Array.from({ length: t.maxStars }).map((_, sIdx) => (
                      <span
                        key={sIdx}
                        className={`text-xs leading-none ${
                          sIdx < st.stars ? 'text-amber-300 drop-shadow-[0_0_5px_rgba(251,191,36,0.8)]' : 'text-white/25'
                        }`}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                </div>

                {/* Live In-Progress Resume Ribbon */}
                {run && nextM && (
                  <div className="relative z-[3] mx-3 mt-1.5 rounded-lg bg-emerald-400 text-slate-950 px-2.5 py-1 text-[10.5px] font-black text-center shadow">
                    ▶ ĐANG THI ĐẤU · {nextM.roundLabel}
                  </div>
                )}

                {/* Crest Emblem Centerpiece */}
                <div className="relative z-[2] flex-1 flex flex-col items-center justify-center px-3 py-1">
                  <TournamentCrest t={t} />
                  <div className="text-[11px] font-extrabold text-white/95 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)] mt-0.5">
                    📍 {t.city} · {t.groupMatches} trận vòng bảng → BK → CK
                  </div>
                </div>

                {/* Slanted Game Ribbons */}
                <div className="relative z-[2] px-3 pb-3 space-y-1.5">
                  <div className="tour-ribbon">
                    <span className="text-white/85 font-bold">Cúp Vô địch:</span>
                    <span className="font-display font-black text-amber-300 tabular-nums">
                      +{fmt(t.prizePool.champion)} 🪙
                    </span>
                    <span className="text-[11px] font-extrabold text-emerald-300">+{t.starReward.champion} ★</span>
                  </div>

                  <div className="tour-ribbon">
                    {t.reqStars === 0 && t.reqCoins === 0 ? (
                      <>
                        <span className="text-white/85 font-bold">Điều kiện:</span>
                        <span className="font-extrabold text-emerald-300">Mở khóa sẵn</span>
                      </>
                    ) : (
                      <>
                        <span className="text-white/85 font-bold">Mở khóa:</span>
                        <span className={`font-black tabular-nums ${st.hasStars ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {t.reqStars} ★
                        </span>
                        <span className="text-white/40">·</span>
                        <span className={`font-black tabular-nums ${st.hasCoins ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {fmt(t.reqCoins)} 🪙
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5 px-1">
                    <span className="text-[11px] font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] truncate">
                      {formatLabel} · +{fmt(rewardCoins)} xu/trận
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInfoOpenId(showInfo ? null : t.id);
                      }}
                      className="w-6 h-6 rounded-md bg-sky-500 hover:bg-sky-400 text-white font-black text-xs flex items-center justify-center shadow border border-white/40 cursor-pointer shrink-0"
                      title="Xem danh sách tuyển thủ & thể thức giải"
                    >
                      i
                    </button>
                  </div>
                </div>

                {/* LOCKED OVERLAY */}
                {!st.unlocked && (
                  <div className="tour-lock-overlay" aria-label={`Giải ${t.name} đang khóa`}>
                    <svg viewBox="0 0 64 76" className="w-16 h-20 sm:w-20 sm:h-24 drop-shadow-[0_8px_18px_rgba(0,0,0,0.65)]">
                      <path d="M18 32 V22 C18 12 24 6 32 6 C40 6 46 12 46 22 V32" fill="none" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round" />
                      <rect x="8" y="30" width="48" height="40" rx="10" fill="#FFFFFF" stroke="#0F172A" strokeWidth="3" />
                      <circle cx="32" cy="46" r="5.5" fill="#0F172A" />
                      <path d="M29.5 49 L34.5 49 L36 60 L28 60 Z" fill="#0F172A" />
                    </svg>
                    <div className="font-display text-lg sm:text-xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] mt-1">
                      Cần {t.reqStars} ★ & {fmt(t.reqCoins)} xu
                    </div>
                    <div className="mt-1 rounded-full bg-black/65 border border-white/20 px-3 py-0.5 text-[11px] font-bold text-amber-300">
                      Hiện có: {st.totalStars}/{t.reqStars} ★ · {fmt(coins)}/{fmt(t.reqCoins)} xu
                    </div>
                  </div>
                )}

                {/* INFO OVERLAY */}
                {showInfo && (
                  <div
                    className="absolute inset-0 z-20 rounded-[18px] bg-[#061124]/95 backdrop-blur-md p-4 flex flex-col justify-between text-left"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                          {t.flag} {t.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => setInfoOpenId(null)}
                          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                      <p className="text-xs text-slate-300 mt-2 leading-relaxed">{t.tagline}</p>
                      <div className="mt-3 space-y-1.5 text-xs">
                        <div className="flex justify-between border-b border-white/10 pb-1">
                          <span className="text-slate-400">Thể thức giải</span>
                          <span className="font-extrabold text-white">{t.groupMatches} vòng bảng → BK → CK</span>
                        </div>
                        <div className="flex justify-between border-b border-white/10 pb-1 gap-2">
                          <span className="text-slate-400 shrink-0">Tuyển thủ</span>
                          <span className="font-bold text-sky-200 text-right">
                            {t.roster.slice(0, 4).map((p) => p.name).join(', ')}...
                          </span>
                        </div>
                        <div className="flex justify-between border-b border-white/10 pb-1">
                          <span className="text-slate-400">🥇 Vô địch</span>
                          <span className="font-extrabold text-amber-300">+{fmt(t.prizePool.champion)} xu · +{t.starReward.champion} ★</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">🥈 Á quân / 🥉 BK</span>
                          <span className="font-extrabold text-slate-200">
                            +{t.starReward.runnerUp} ★ / +{t.starReward.semifinal} ★
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInfoOpenId(null)}
                      className="w-full rounded-xl bg-white/10 hover:bg-white/20 py-2 text-xs font-extrabold text-white cursor-pointer"
                    >
                      Đóng thông tin
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => stepCarousel(1)}
          disabled={activeIdx >= TOURNAMENTS.length - 1}
          className="tour-arrow tour-arrow-right"
          aria-label="Giải tiếp theo"
        >
          <svg viewBox="0 0 24 24" className="w-7 h-7 sm:w-8 sm:h-8" fill="currentColor">
            <path d="M8 4 L18 12 L8 20 Z" />
          </svg>
        </button>
      </div>

      {/* Caption + 5 Tournament Step Dots */}
      <div className="flex flex-col items-center gap-2 mt-1">
        <div className="font-display text-base sm:text-lg font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)] tracking-wide">
          Chọn giải đấu · <span className="text-amber-300">{current.t.viName}</span>
        </div>
        <div className="flex items-center gap-2" role="tablist" aria-label="Danh sách 5 giải đấu">
          {statuses.map(({ t, st, run }, idx) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIdx}
              onClick={() => {
                setInfoOpenId(null);
                setActiveIdx(idx);
              }}
              className={`h-2.5 rounded-full transition-all cursor-pointer border ${
                idx === activeIdx
                  ? 'w-9 bg-amber-400 border-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.75)]'
                  : run
                    ? 'w-4 bg-emerald-400 border-emerald-200'
                    : st.unlocked
                      ? 'w-2.5 bg-emerald-400/70 border-emerald-200/40 hover:bg-emerald-300'
                      : 'w-2.5 bg-white/25 border-white/20 hover:bg-white/45'
              }`}
              title={`${t.flag} ${t.name}`}
            />
          ))}
        </div>
      </div>

      {/* Bottom Game Action Dock */}
      <div className="tour-bottom-dock">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-black/40 border-2 border-white/20 p-1 shadow-lg">
            {[
              ['singles', '🏸 1v1'],
              ['doubles', '👥 2v2'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSelectMatchType?.(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-black transition-all cursor-pointer ${
                  matchType === id
                    ? 'bg-gradient-to-b from-sky-300 to-sky-500 text-slate-950 shadow'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl bg-black/40 border-2 border-white/20 p-1 shadow-lg">
            {Object.values(FORMATS).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectFormat?.(f.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-black transition-all cursor-pointer ${
                  format === f.id
                    ? 'bg-gradient-to-b from-emerald-300 to-emerald-500 text-slate-950 shadow'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {f.id === 'quick' ? '11đ' : f.id === 'standard' ? '21đ' : 'BO3'}
              </button>
            ))}
          </div>

          {matchType === 'doubles' && (
            <select
              value={partnerBotLevel}
              onChange={(e) => onSelectPartnerBotLevel?.(Number(e.target.value))}
              aria-label="Chọn cấp đồng đội"
              className="rounded-xl bg-black/50 border-2 border-sky-400/40 px-2.5 py-2 text-xs font-extrabold text-sky-200 outline-none cursor-pointer"
            >
              <option value={0}>🤝 Đồng đội: Cùng giải</option>
              <option value={1}>🤝 Đồng đội: Vietnam</option>
              <option value={2}>🤝 Đồng đội: Malaysia</option>
              <option value={3}>🤝 Đồng đội: China</option>
              <option value={4}>🤝 Đồng đội: Asian Cup</option>
              <option value={5}>🤝 Đồng đội: World Cup</option>
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={() => handleOpenTournament(current.t, current.st)}
          className={`tour-play-cta ${current.st.unlocked ? 'is-ready' : 'is-locked'}`}
        >
          <span className="flex items-center gap-2.5">
            <span className="font-display text-xl sm:text-2xl font-black tracking-wider">
              {current.st.unlocked ? (current.run ? 'TIẾP TỤC' : 'VÀO GIẢI') : 'ĐANG KHÓA'}
            </span>
            <span className="text-xl sm:text-2xl leading-none">
              {current.st.unlocked ? '🏸' : '🔒'}
            </span>
          </span>
          <span className="text-[10.5px] font-extrabold opacity-90">
            {current.st.unlocked
              ? current.run
                ? `${getNextUserMatch(current.run)?.roundLabel || 'Đang thi đấu'}`
                : `${current.t.groupMatches} vòng bảng → BK → CK · +${fmt(currentRewardCoins)} xu`
              : `Cần ${current.t.reqStars} ★ & ${fmt(current.t.reqCoins)} xu`}
          </span>
        </button>
      </div>
    </div>
  );
}
