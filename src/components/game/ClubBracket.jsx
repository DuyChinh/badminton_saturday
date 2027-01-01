import GameIcon from './GameIcon';

const ROUND_FROM_END = ['Chung kết', 'Bán kết', 'Tứ kết'];
const HOW = { forfeit: 'đối thủ bỏ cuộc', walkover: 'xử thắng' };

// Knockout tree of a club cup: one column per round, scrolls sideways on phones.
// live: cup match id -> running game id. onDecide: the owner gives the match to a player who showed up.
export default function ClubBracket({ cup, myId, live, canDecide = false, onWatch, onDecide }) {
  const last = Math.max(0, ...cup.matches.map((m) => m.round));
  const byId = new Map(cup.players.map((p) => [p.id, p]));
  return (
    <div className="overflow-x-auto pb-2 mt-4" tabIndex={0} role="group" aria-label="Nhánh đấu">
      <div className="flex gap-4 w-max min-w-full">
        {Array.from({ length: last + 1 }, (_, round) => (
          <div key={round} className="flex flex-col w-[216px] sm:w-[236px] shrink-0">
            <div className="text-xs font-black uppercase tracking-wider text-amber-200 mb-2">{ROUND_FROM_END[last - round] || `Vòng ${round + 1}`}</div>
            <div className="flex-1 flex flex-col justify-around gap-3">
              {cup.matches.filter((m) => m.round === round).map((m) => {
                const mine = !m.winner && (m.a === myId || m.b === myId);
                const gameId = live?.get(m.id);
                const ready = !m.winner && m.a && m.b;
                return (
                  <div key={m.id} className={`rounded-xl border bg-[#051F5C]/70 p-2 ${mine ? 'border-amber-300' : 'border-white/20'}`}>
                    {['a', 'b'].map((side, i) => {
                      const id = m[side];
                      const won = !!id && m.winner === id;
                      return (
                        <div key={side} className={`flex items-center gap-2 px-1.5 py-1 text-sm ${won ? 'font-black text-white' : m.winner ? 'text-sky-100/65' : 'font-semibold text-sky-50'}`}>
                          <span className="flex-1 min-w-0 truncate" title={byId.get(id)?.name}>
                            {id ? byId.get(id)?.name || 'Người chơi' : m.by === 'bye' ? 'Miễn vòng này' : 'Chờ kết quả'}
                          </span>
                          {m.games.map((g, k) => <span key={k} className="font-mono tabular-nums">{g[i]}</span>)}
                          {won && <span className="text-emerald-300"><GameIcon name="check" /></span>}
                          {ready && !gameId && canDecide && onDecide && (
                            <button type="button" onClick={() => onDecide(m, id)} title="Đối thủ không đến" className="rounded-md border border-white/25 px-1.5 py-0.5 text-[11px] font-bold text-sky-100 hover:bg-white/10">Xử thắng</button>
                          )}
                        </div>
                      );
                    })}
                    {HOW[m.by] && <div className="px-1.5 text-[11px] text-sky-100/80">{HOW[m.by]}</div>}
                    {gameId && !m.winner && (
                      <button type="button" onClick={() => onWatch?.(gameId)} className="w-full rounded-md bg-rose-500/25 py-1.5 mt-1 text-xs font-bold text-white">
                        <GameIcon name="eye" /> Đang đấu, xem trực tiếp
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
