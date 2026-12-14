import { useEffect, useState } from 'react';
import AthleteStage from './AthleteStage';
import { Avatar, TierBadge } from './Leaderboard';

// Full-screen "VS" splash shown while the match counts down: both players in 3D wearing their
// gear, a stat comparison and what is at stake.
const ROWS = [
  { k: 'power', label: 'Lực đập', icon: '💥' },
  { k: 'control', label: 'Kiểm soát', icon: '🎯' },
  { k: 'speed', label: 'Tốc độ', icon: '👟' },
  { k: 'endurance', label: 'Bền sức', icon: '🫁' },
];

function Bar({ row, a, b, ca, cb }) {
  return (
    <div className="vs-row">
      <span className="vs-val" style={{ textAlign: 'left' }}>{a}</span>
      <div className="vs-track">
        <div className="vs-fill vs-fill-l" style={{ width: `${a / 2}%`, background: ca, opacity: a >= b ? 1 : 0.7 }} />
        <span className="vs-label"><span aria-hidden="true">{row.icon}</span> {row.label}</span>
        <div className="vs-fill vs-fill-r" style={{ width: `${b / 2}%`, background: cb, opacity: b >= a ? 1 : 0.7 }} />
      </div>
      <span className="vs-val" style={{ textAlign: 'right' }}>{b}</span>
    </div>
  );
}

export default function VersusIntro({ me, opp, partner = null, opp2 = null, colors, looks, stats, subtitle, prize, seconds = 3, onDone }) {
  const [left, setLeft] = useState(seconds);

  useEffect(() => {
    const t0 = performance.now();
    const id = setInterval(() => {
      const rem = seconds - (performance.now() - t0) / 1000;
      if (rem <= 0) {
        clearInterval(id);
        onDone();
      } else setLeft(Math.ceil(rem));
    }, 100);
    return () => clearInterval(id);
  }, [seconds, onDone]);

  const total = (s) => Math.round(ROWS.reduce((sum, r) => sum + s[r.k], 0) / ROWS.length);
  const isDoubles = !!(partner || opp2);

  return (
    <div className="vs-root" onClick={onDone} role="presentation">
      <div className="vs-bg" style={{ '--c0': colors[0], '--c1': colors[1] }} />
      <div className="vs-stage">
        <AthleteStage count={2} looks={[looks?.[0], looks?.[1]]} names={[me.name, opp.name]} colors={[colors[0], colors[1]]} />
      </div>

      <div className="vs-top">
        <div className="vs-title">{subtitle}</div>
        {prize && <div className="vs-prize">{prize}</div>}
      </div>

      <div className="vs-side vs-side-l">
        <Avatar src={me.avatarUrl} name={me.name} color={colors[0]} size={46} />
        <div className="vs-name">{me.flag || '🇻🇳'} {me.name}</div>
        {isDoubles && partner && (
          <div className="vs-meta" style={{ color: '#7dd3fc', fontWeight: 700 }}>
            + {partner.name}
          </div>
        )}
        {me.rating != null && (
          <div className="vs-meta"><TierBadge rating={me.rating} small /> <span>{me.rating}</span></div>
        )}
        <div className="vs-total" style={{ color: colors[0] }}>{total(stats[0])}<small>{isDoubles ? 'SỨC MẠNH ĐỘI' : 'SỨC MẠNH'}</small></div>
      </div>
      <div className="vs-side vs-side-r">
        <Avatar src={opp.avatarUrl} name={opp.name} color={colors[1]} size={46} />
        <div className="vs-name">{opp.flag || '🇻🇳'} {opp.name}</div>
        {isDoubles && opp2 && (
          <div className="vs-meta" style={{ color: '#fda4af', fontWeight: 700 }}>
            + {opp2.name}
          </div>
        )}
        {opp.rating != null && (
          <div className="vs-meta"><TierBadge rating={opp.rating} small /> <span>{opp.rating}</span></div>
        )}
        <div className="vs-total" style={{ color: colors[1] }}>{total(stats[1])}<small>{isDoubles ? 'SỨC MẠNH ĐỘI' : 'SỨC MẠNH'}</small></div>
      </div>

      <div className="vs-vs" aria-hidden="true">VS</div>

      <div className="vs-bottom">
        <div className="vs-bars">
          {ROWS.map((r) => (
            <Bar key={r.k} row={r} a={stats[0][r.k]} b={stats[1][r.k]} ca={colors[0]} cb={colors[1]} />
          ))}
        </div>
        <div className="vs-count">Trận đấu bắt đầu sau <b>{left}</b> giây…</div>
        <div className="vs-skip">Chạm để bỏ qua</div>
      </div>
    </div>
  );
}
