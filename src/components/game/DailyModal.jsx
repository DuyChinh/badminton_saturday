import { useState } from 'react';
import GameIcon from './GameIcon';

const COIN = '/icon_game_10.webp';

// Seven-day check-in. `daily` comes from the server: { rewards, day, streak, claimed }.
export default function DailyModal({ daily, onClaim, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const claim = async () => {
    setBusy(true);
    setError('');
    try {
      await onClaim();
    } catch (err) {
      setError(err?.response?.data?.message || 'Chưa nhận được quà, bạn thử lại nhé');
    }
    setBusy(false);
  };

  return (
    <div className="hub-modal-backdrop" onClick={onClose}>
      <div className="daily-panel" role="dialog" aria-modal="true" aria-labelledby="daily-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="daily-close" aria-label="Đóng">
          <GameIcon name="close" />
        </button>
        <h2 id="daily-title" className="daily-title">Điểm danh hằng ngày</h2>
        <p className="daily-sub">
          {daily.streak > 0 ? `Bạn đã vào sân ${daily.streak} ngày liên tiếp. ` : ''}
          Đủ 7 ngày liền nhận {daily.rewards[6]} xu, nghỉ một ngày thì tính lại từ đầu.
        </p>
        <ol className="daily-grid">
          {daily.rewards.map((coins, i) => {
            const done = i < daily.day || (i === daily.day && daily.claimed);
            const today = i === daily.day && !daily.claimed;
            return (
              <li key={i} className={`daily-cell ${done ? 'is-done' : ''} ${today ? 'is-today' : ''} ${i === 6 ? 'is-big' : ''}`}>
                <span className="daily-day">{today ? 'Hôm nay' : `Ngày ${i + 1}`}</span>
                <img src={COIN} alt="" className="daily-coin" draggable="false" />
                <b className="daily-amount">+{coins}</b>
                {done && <span className="daily-check"><GameIcon name="check" /></span>}
              </li>
            );
          })}
        </ol>
        {error && <p className="daily-error" role="alert">{error}</p>}
        {daily.claimed ? (
          <button type="button" onClick={onClose} className="btn-secondary w-full">Đã nhận, hẹn bạn ngày mai</button>
        ) : (
          <button type="button" onClick={claim} disabled={busy} className="btn-primary w-full disabled:opacity-60">
            {busy ? 'Đang nhận…' : `Nhận ${daily.rewards[daily.day]} xu`}
          </button>
        )}
      </div>
    </div>
  );
}
