import { useEffect, useRef, useState } from 'react';
import AthleteStage from './AthleteStage';
import GameIcon from './GameIcon';
import { tierOf } from '../../game/ranks';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Counts up from 0 to `value`; starts again when the server's figure arrives late.
function useCountUp(value, ms = 900) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!value || reducedMotion()) {
      setN(value || 0);
      return undefined;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / ms));
      setN(Math.round(value * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return n;
}

function RankProgress({ rating, delta }) {
  const now = tierOf(rating);
  const before = tierOf(rating - delta);
  const sameTier = now.index === before.index;
  const target = now.progress * 100;
  const [pct, setPct] = useState(sameTier ? before.progress * 100 : now.index > before.index ? 0 : 100);
  useEffect(() => {
    const id = setTimeout(() => setPct(target), 350);
    return () => clearTimeout(id);
  }, [target]);
  return (
    <div className="res-rank">
      <div className="res-rank-top">
        <span className="font-black" style={{ color: now.color }}>{now.name}</span>
        <span className="font-mono font-black">
          {rating}
          {delta !== 0 && <span className={delta > 0 ? 'text-emerald-300' : 'text-rose-300'}> {delta > 0 ? `+${delta}` : delta}</span>}
        </span>
      </div>
      <div className="res-rank-track"><div style={{ width: `${Math.max(3, pct)}%` }} /></div>
      <div className="res-rank-note">
        {!sameTier
          ? now.index > before.index ? `Thăng hạng ${now.name}!` : `Rớt xuống hạng ${now.name}`
          : now.next ? `Còn ${now.toNext} điểm lên ${now.next.name}` : 'Bạn đang ở hạng cao nhất'}
      </div>
    </div>
  );
}

function subtitleOf(r) {
  if (r.spectator) return r.endedBy === 'forfeit' ? 'Trận đấu kết thúc do có người rời trận' : 'Trận đấu đã khép lại!';
  if (r.endedBy === 'forfeit') return r.won ? 'Đối thủ bỏ cuộc' : 'Bạn đã rời trận';
  return r.won ? 'Một trận đấu đáng nhớ!' : 'Thua một trận thôi, phục thù ngay nào!';
}

export default function MatchResult({ result, names, look, color, rating, isBot, onCoinTick, children }) {
  const good = result.spectator || result.won;
  const coins = useCountUp(result.coinsGained);
  const tickRef = useRef(onCoinTick);
  tickRef.current = onCoinTick;
  useEffect(() => {
    if (result.coinsGained > 0) tickRef.current?.();
  }, [result.coinsGained]);

  const [you, opp] = result.stats || [];
  const shownRating = result.rating ?? rating;
  const delta = result.online ? (result.ranked ? result.delta || 0 : 0) : result.gained || 0;
  const rows = you && opp
    ? [
        ['Cú đập', you.smashes, opp.smashes],
        ['Đập nhanh nhất', you.maxSmash ? `${you.maxSmash} km/h` : '–', opp.maxSmash ? `${opp.maxSmash} km/h` : '–'],
        ['Điểm ăn trực tiếp', you.winners, opp.winners],
        ['Lỗi tự đánh hỏng', you.errors, opp.errors],
        ['Cú PERFECT', you.perfects ?? '–', opp.perfects ?? '–'],
      ]
    : [];

  return (
    <div className={`res-root ${good ? 'is-win' : 'is-loss'}`} role="dialog" aria-modal="true" aria-labelledby="res-title">
      <div className="res-stage" aria-hidden="true">
        <div className="res-rays" />
        <AthleteStage count={1} looks={[look]} names={[names[result.spectator ? result.winner || 0 : 0]]} colors={[color]} pose={good ? 'victory' : 'defeat'} />
      </div>
      <div className="res-panel">
        <div className="res-scroll">
          <h2 id="res-title" className="res-title">
            {result.spectator ? `${result.winnerName} thắng!` : result.won ? 'Chiến thắng!' : 'Thua trận'}
          </h2>
          <p className="res-sub">{subtitleOf(result)}</p>
          <div className="res-score">
            <span className="res-score-name">{names[0]}</span>
            <span className="res-games">
              {result.games.map((g, i) => (
                <span key={i} className="res-game">
                  <b className={g[0] > g[1] ? 'is-top' : ''}>{g[0]}</b>
                  <i>–</i>
                  <b className={g[1] > g[0] ? 'is-top' : ''}>{g[1]}</b>
                </span>
              ))}
            </span>
            <span className="res-score-name is-right">{names[1]}</span>
          </div>

          {!result.spectator && (
            <div className="res-rewards">
              {result.coinsGained > 0 && (
                <div className="res-coins">
                  <img src="/icon_game_10.webp" alt="" draggable="false" />
                  <b>+{coins}</b>
                  <span>xu</span>
                </div>
              )}
              {shownRating != null && <RankProgress key={shownRating} rating={shownRating} delta={delta} />}
            </div>
          )}
          {isBot && result.won && result.saved && !(result.gained > 0) && (
            <p className="res-note">Hôm nay bạn đã nhận đủ điểm hạng từ đấu máy. Đấu online để lên hạng tiếp!</p>
          )}
          {result.saveFailed && <p className="res-note is-error"><GameIcon name="warn" /> Không lưu được kết quả lên máy chủ.</p>}

          {rows.length > 0 && (
            <div className="res-stats">
              {rows.map(([label, a, b]) => (
                <div key={label} className="contents">
                  <span>{a}</span>
                  <em>{label}</em>
                  <span className="text-right">{b}</span>
                </div>
              ))}
              <p>Rally dài nhất: {result.longestRally} lần chạm cầu</p>
            </div>
          )}
        </div>
        <div className="res-actions">{children}</div>
      </div>
    </div>
  );
}
