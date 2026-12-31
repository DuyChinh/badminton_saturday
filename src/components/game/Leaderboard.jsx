import GameIcon from './GameIcon';
import { useMemo, useState } from 'react';
import { tierOf } from '../../game/ranks';

export function Avatar({ src, name, size = 36, ring }) {
  const style = { width: size, height: size, boxShadow: ring ? `0 0 0 3px ${ring}` : undefined };
  if (src) return <img src={src} alt="" className="rounded-full object-cover shrink-0" style={style} />;
  return (
    <span className="rounded-full bg-primary/15 text-primary flex items-center justify-center font-bold shrink-0" style={{ ...style, fontSize: size * 0.4 }}>
      {(name || '?').charAt(0).toUpperCase()}
    </span>
  );
}

export function TierBadge({ rating, small }) {
  const t = tierOf(rating);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-bold whitespace-nowrap ${small ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'}`}
      style={{ color: t.color, background: `color-mix(in srgb, ${t.color} 16%, transparent)` }}
    >
      {t.icon} {t.name}
    </span>
  );
}

function GuestChip() {
  return <span className="ml-1.5 inline-block whitespace-nowrap rounded border border-border-color bg-surface px-1 text-[10px] font-bold text-muted align-middle">Khách</span>;
}

const MEDALS = ['#E8C14A', '#C4CCD4', '#D08B57'];

const TABS = [
  {
    id: 'rating',
    label: 'Điểm hạng',
    col: 'Điểm',
    unit: 'điểm',
    value: (r) => r.rating,
    sort: (a, b) => b.rating - a.rating || b.wins - a.wins,
    keep: () => true,
    sub: (r) => `Cao nhất ${r.peakRating ?? r.rating}`,
  },
  {
    id: 'smash',
    label: 'Đập nhanh nhất',
    col: 'Km/h',
    unit: 'km/h',
    value: (r) => r.maxSmash,
    sort: (a, b) => b.maxSmash - a.maxSmash,
    keep: (r) => r.maxSmash > 0,
    sub: (r) => `${r.rating} điểm hạng`,
  },
  {
    id: 'streak',
    label: 'Chuỗi thắng',
    col: 'Chuỗi',
    unit: 'trận',
    value: (r) => r.bestStreak || 0,
    sort: (a, b) => (b.bestStreak || 0) - (a.bestStreak || 0) || b.rating - a.rating,
    keep: (r) => (r.bestStreak || 0) > 0,
    sub: (r) => (r.streak > 0 ? `Đang thắng ${r.streak} trận` : 'Kỷ lục chuỗi thắng'),
  },
];

const winRate = (r) => {
  const n = r.wins + r.losses;
  return n ? Math.round((r.wins / n) * 100) : 0;
};

function Form({ r }) {
  if (r.streak >= 2) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/12 px-1.5 py-0.5 text-[11px] font-extrabold text-orange-500">
        <GameIcon name="flame" /> {r.streak} thắng
      </span>
    );
  }
  return <span className="text-[11px] text-muted">—</span>;
}

function Podium({ rows, tab, myId }) {
  // Visual order 2 · 1 · 3, with the champion raised in the middle.
  const order = [rows[1], rows[0], rows[2]];
  const heights = ['h-16', 'h-24', 'h-12'];
  const ranks = [2, 1, 3];
  return (
    <div className="grid grid-cols-3 items-end gap-2 sm:gap-4 px-1 pt-2 pb-1">
      {order.map((r, i) => {
        const rank = ranks[i];
        const color = MEDALS[rank - 1];
        if (!r) return <div key={rank} />;
        const mine = String(r.memberId) === myId;
        return (
          <div key={r.memberId} className="flex flex-col items-center text-center min-w-0">
            <div className="relative">
              {rank === 1 && <div className="absolute -top-5 left-1/2 -translate-x-1/2 text-xl"><GameIcon name="crown" /></div>}
              <Avatar src={r.avatarUrl} name={r.name} size={rank === 1 ? 64 : 52} ring={color} />
              <span
                className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full px-2 text-[11px] font-black text-black shadow"
                style={{ background: color }}
              >
                {rank}
              </span>
            </div>
            <div className={`mt-3 w-full break-words leading-snug text-sm font-bold ${mine ? 'text-primary' : 'text-main'}`} title={r.name}>
              {r.name}
              {r.guest && <GuestChip />}
            </div>
            {r.realName && <div className="w-full break-words leading-snug text-[10px] text-muted -mt-0.5">{r.realName}</div>}
            <div className="font-display text-lg sm:text-xl font-black text-main tabular-nums leading-tight">
              {tab.value(r)}
              <span className="ml-1 text-[11px] font-semibold text-muted">{tab.unit}</span>
            </div>
            <div className="mt-0.5 mb-2">
              <TierBadge rating={r.rating} small />
            </div>
            <div
              className={`w-full ${heights[i]} rounded-t-xl border border-b-0 border-border-color`}
              style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${color} 30%, transparent), color-mix(in srgb, ${color} 6%, transparent))` }}
            />
          </div>
        );
      })}
    </div>
  );
}

function Row({ r, rank, tab, mine }) {
  const wr = winRate(r);
  return (
    <div
      className={`grid grid-cols-[2.25rem_minmax(0,1fr)_auto] sm:grid-cols-[2.5rem_minmax(0,1fr)_4.5rem_7rem_5.5rem_5rem] items-center gap-2 sm:gap-3 px-3 py-2.5 border-t border-border-color/70 ${
        mine ? 'bg-primary/10' : 'hover:bg-surface/70'
      }`}
    >
      <span className="text-center font-display font-black text-muted tabular-nums">{rank}</span>
      <div className="flex items-center gap-2.5 min-w-0">
        <Avatar src={r.avatarUrl} name={r.name} size={34} />
        <div className="min-w-0">
          <div className={`break-words leading-snug text-sm font-semibold ${mine ? 'text-primary' : 'text-main'}`}>
            {r.name}
            {r.guest && <GuestChip />}
            {mine && <span className="ml-1.5 rounded bg-primary/20 px-1 text-[10px] font-bold text-primary align-middle">BẠN</span>}
          </div>
          {r.realName && <div className="break-words leading-snug text-[10px] text-muted leading-tight">{r.realName}</div>}
          <div className="flex items-center gap-1.5 mt-0.5">
            <TierBadge rating={r.rating} small />
            <span className="sm:hidden text-[11px] text-muted tabular-nums">
              {r.wins}T-{r.losses}B · {wr}%
            </span>
          </div>
        </div>
      </div>
      <span className="hidden sm:block text-center text-sm tabular-nums text-main">
        {r.wins}
        <span className="text-muted">–</span>
        {r.losses}
      </span>
      <div className="hidden sm:flex items-center gap-2">
        <div className="h-1.5 flex-1 rounded-full bg-surface overflow-hidden">
          <div className="h-full rounded-full bg-primary" style={{ width: `${wr}%` }} />
        </div>
        <span className="w-9 text-right text-xs font-semibold tabular-nums text-main">{wr}%</span>
      </div>
      <span className="hidden sm:block">
        <Form r={r} />
      </span>
      <span className="text-right font-display text-base font-black tabular-nums text-main">
        {tab.value(r)}
        <span className="ml-0.5 text-[10px] font-semibold text-muted">{tab.id === 'rating' ? '' : tab.unit}</span>
      </span>
    </div>
  );
}

export default function Leaderboard({ board, records, myId, myRank, profile, isMember, limit = 20 }) {
  const [tabId, setTabId] = useState('rating');
  const tab = TABS.find((t) => t.id === tabId);
  const rows = useMemo(() => board.filter(tab.keep).sort(tab.sort), [board, tab]);
  const top = rows.slice(0, 3);
  const rest = rows.slice(3, limit);
  const myIndex = rows.findIndex((r) => String(r.memberId) === myId);
  const meOutside = isMember && myIndex >= limit;
  const totalMatches = board.reduce((n, r) => n + r.wins + r.losses, 0) / 2;

  return (
    <section className="glass-card p-0 overflow-hidden">
      <div className="px-5 pt-5 pb-4 border-b border-border-color" style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--primary) 12%, transparent), transparent 65%)' }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-extrabold tracking-[0.2em] text-primary">SATURDAY ARENA</div>
            <h2 className="font-display text-2xl font-black text-main leading-tight">Bảng xếp hạng</h2>
            <p className="text-xs text-muted mt-0.5">
              {board.length} tay vợt · {Math.round(totalMatches)} trận xếp hạng · cập nhật sau mỗi trận
            </p>
          </div>
          {records?.smash && (
            <div className="flex items-center gap-2 rounded-xl border border-border-color bg-surface/70 px-3 py-2">
              <span className="text-xl"><GameIcon name="bolt" /></span>
              <div className="leading-tight">
                <div className="text-[10px] font-bold tracking-wider text-muted">KỶ LỤC ĐẬP CẦU CLB</div>
                <div className="text-sm font-bold text-main">
                  <span className="font-display tabular-nums">{records.smash.kmh}</span> km/h · <span className="text-muted font-semibold">{records.smash.name}</span>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="mt-4 inline-flex rounded-xl bg-surface p-1 border border-border-color">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTabId(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                t.id === tabId ? 'bg-primary text-white shadow' : 'text-muted hover:text-main'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <div className="text-4xl mb-2"><GameIcon name="trophy" /></div>
          <div className="font-bold text-main">Bảng vàng còn trống</div>
          <div className="text-sm text-muted mt-1">Thắng một trận xếp hạng online để ghi tên mình lên đây.</div>
        </div>
      ) : (
        <>
          <div className="px-4 sm:px-6 pt-6">
            <Podium rows={top} tab={tab} myId={myId} />
          </div>
          {rest.length > 0 && (
            <div className="mt-1">
              <div className="hidden sm:grid grid-cols-[2.5rem_minmax(0,1fr)_4.5rem_7rem_5.5rem_5rem] gap-3 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted bg-surface/60">
                <span className="text-center">#</span>
                <span>Tay vợt</span>
                <span className="text-center">T–B</span>
                <span>Tỉ lệ thắng</span>
                <span>Phong độ</span>
                <span className="text-right">{tab.col}</span>
              </div>
              {rest.map((r, i) => (
                <Row key={r.memberId} r={r} rank={i + 4} tab={tab} mine={String(r.memberId) === myId} />
              ))}
            </div>
          )}
          {meOutside && (
            <div className="border-t-2 border-dashed border-border-color">
              <Row r={rows[myIndex]} rank={myIndex + 1} tab={tab} mine />
            </div>
          )}
        </>
      )}

      {isMember && profile && myIndex < 0 && tab.id === 'rating' && (
        <div className="px-5 py-3 border-t border-border-color text-xs text-muted">
          {myRank ? `Bạn đang hạng #${myRank}.` : 'Bạn chưa có trận xếp hạng nào.'} Tìm trận xếp hạng để leo bảng.
        </div>
      )}
    </section>
  );
}
