import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FORMATS } from '../../game/physics';
import { Avatar, TierBadge } from './Leaderboard';

const STATUS_LABEL = {
  idle: 'Sẵn sàng',
  queue: 'Đang tìm trận',
  match: 'Đang thi đấu',
  spectate: 'Đang xem trận',
  bot: 'Đang đấu máy',
  room: 'Đang chờ trong phòng',
};

const HEX_CLIP = 'polygon(50% 0%, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%)';

function HexAvatar({ src, name, status = 'idle' }) {
  const ringColor =
    status === 'idle'
      ? '#34D399'
      : status === 'match'
        ? '#FB7185'
        : status === 'spectate'
          ? '#38BDF8'
          : '#FBBF24';
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';

  return (
    <div className="relative shrink-0 w-12 h-12 flex items-center justify-center">
      {/* Outer glowing hexagonal border */}
      <div
        className="w-12 h-12 p-[2px] flex items-center justify-center"
        style={{
          clipPath: HEX_CLIP,
          background: `linear-gradient(135deg, ${ringColor}, rgba(255,255,255,0.28))`,
          filter: `drop-shadow(0 0 8px ${ringColor}66)`,
        }}
      >
        <div
          className="w-full h-full flex items-center justify-center overflow-hidden bg-[#0c2136]"
          style={{ clipPath: HEX_CLIP }}
        >
          {src ? (
            <img src={src} alt={name} className="w-full h-full object-cover" />
          ) : (
            <span className="font-display text-lg font-black text-emerald-300">{initial}</span>
          )}
        </div>
      </div>
      {/* Live status indicator dot */}
      <span
        className="absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#081728]"
        style={{ backgroundColor: ringColor, boxShadow: `0 0 8px ${ringColor}` }}
      />
    </div>
  );
}

export default function OnlineLobbyScreen({
  hasPlayer,
  isAuthenticated,
  myId,
  conn,
  connError,
  lobby,
  others,
  invitees,
  onlineById,
  boardById,
  searching,
  searchSecs,
  outgoing,
  room,
  roomCode,
  inviteFilter,
  comfyLevel,
  onOpenGate,
  onFindMatch,
  onCancelFind,
  onPlayBotWait,
  onCreateRoom,
  onJoinRoom,
  onRoomCodeChange,
  onSwapRoomSeat,
  onSetRoomBotLevel,
  onStartDoublesRoom,
  onShareRoom,
  onCloseRoom,
  onChallenge,
  onWatchMatch,
  onInviteFilterChange,
}) {
  const [clubOpen, setClubOpen] = useState(true);
  const liveMatches = lobby?.liveMatches || [];

  if (!hasPlayer) {
    return (
      <div className="flex-1 flex items-center justify-center py-8">
        <div
          className="max-w-md w-full rounded-2xl border border-white/15 p-7 text-center shadow-2xl"
          style={{
            background: 'linear-gradient(160deg, rgba(10, 25, 45, 0.90), rgba(5, 14, 28, 0.94))',
            backdropFilter: 'blur(14px)',
          }}
        >
          <div className="text-5xl mb-3">🏸</div>
          <h2 className="font-display text-xl font-black text-white">Đăng nhập hoặc đặt tên để đấu Online</h2>
          <p className="text-sm text-slate-300/85 mt-2 leading-relaxed">
            Tìm trận xếp hạng ELO, tạo phòng Đơn/Đôi giao hữu, thách đấu thành viên CLB và leo từ Đồng lên Thách đấu.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {!isAuthenticated && (
              <Link to="/login" className="btn-primary px-5 py-2.5 text-sm font-extrabold">
                Đăng nhập (khuyên dùng)
              </Link>
            )}
            <button
              type="button"
              onClick={onOpenGate}
              className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 px-5 py-2.5 text-sm font-extrabold text-white transition-colors cursor-pointer"
            >
              Đặt tên để chơi
            </button>
          </div>
        </div>
      </div>
    );
  }

  const connBadge =
    conn === 'on'
      ? { label: 'Đã kết nối', dot: 'bg-emerald-400 shadow-[0_0_8px_#34d399]', cls: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300' }
      : conn === 'off'
        ? { label: 'Cần có tên', dot: 'bg-slate-400', cls: 'bg-white/10 border-white/15 text-slate-300' }
        : conn === 'error'
          ? { label: 'Lỗi kết nối', dot: 'bg-rose-400', cls: 'bg-rose-500/15 border-rose-400/40 text-rose-300' }
          : { label: 'Đang kết nối…', dot: 'bg-amber-400 animate-pulse', cls: 'bg-amber-500/15 border-amber-400/40 text-amber-300' };

  return (
    <div className="w-full grid lg:grid-cols-[1.06fr_0.94fr] gap-5 items-start py-1">
      {/* ==================== LEFT COLUMN: RANKED MATCHMAKING & PRIVATE ROOMS ==================== */}
      <section
        className="rounded-2xl border border-white/14 p-4 sm:p-5 shadow-2xl space-y-4"
        style={{
          background: 'linear-gradient(165deg, rgba(11, 26, 46, 0.86), rgba(6, 15, 29, 0.90))',
          backdropFilter: 'blur(14px)',
          boxShadow: '0 20px 50px rgba(2, 8, 22, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
        }}
      >
        {/* Top Online Count + Live Connection Status Pill */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-slate-100">
            <span className="text-sky-300" aria-hidden="true">👥</span>
            <span>
              {lobby.players.length} người online
              {lobby.matches > 0 && (
                <span className="text-slate-400 font-bold"> · {lobby.matches} trận đang đấu</span>
              )}
            </span>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${connBadge.cls}`}>
            <span className={`w-2 h-2 rounded-full ${connBadge.dot}`} />
            <span>{connBadge.label}</span>
          </span>
        </div>

        {connError && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3.5 py-2.5 text-xs font-bold text-amber-200">
            ⚠️ {connError}
          </div>
        )}

        {/* Main Ranked Matchmaking CTA or Active Queue Card */}
        {searching ? (
          <div
            className="rounded-2xl border border-emerald-400/55 p-4 text-center space-y-2.5 shadow-lg"
            style={{
              background: 'radial-gradient(110% 100% at 50% 0%, rgba(16, 185, 129, 0.25), rgba(6, 22, 24, 0.92))',
            }}
          >
            <div className="inline-flex items-center gap-2 text-sm sm:text-base font-black text-emerald-200">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span>Đang tìm đối thủ cân sức…</span>
              <span className="font-mono text-amber-300">{searchSecs}s</span>
            </div>
            <div className="text-xs text-slate-300/85">
              {lobby.queue > 1 ? `${lobby.queue} người đang chờ ghép trận` : 'Mời bạn bè vào game để ghép nhanh hơn'}
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onCancelFind}
                className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 px-4 py-2 text-xs font-extrabold text-white transition-colors cursor-pointer"
              >
                Huỷ tìm trận
              </button>
              {searchSecs >= 25 && (
                <button
                  type="button"
                  onClick={() => onPlayBotWait(comfyLevel)}
                  className="rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 px-4 py-2 text-xs font-black shadow cursor-pointer hover:brightness-110"
                >
                  🏸 Đánh với máy trong lúc chờ
                </button>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onFindMatch}
            disabled={conn !== 'on'}
            className="group relative w-full overflow-hidden rounded-2xl border border-emerald-300/80 px-5 py-4 text-center transition-all duration-200 hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            style={{
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.85) 0%, rgba(5, 150, 105, 0.92) 50%, rgba(16, 185, 129, 0.85) 100%)',
              boxShadow: '0 0 28px rgba(16, 185, 129, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
            }}
          >
            {/* Subtle diagonal shimmer highlight */}
            <span
              className="pointer-events-none absolute inset-0 opacity-30 group-hover:opacity-50 transition-opacity"
              style={{
                background: 'radial-gradient(60% 100% at 15% 20%, rgba(167, 243, 208, 0.65), transparent 65%), radial-gradient(60% 100% at 88% 85%, rgba(110, 231, 183, 0.55), transparent 65%)',
              }}
            />
            <div className="relative z-10 flex items-center justify-center gap-2 font-display text-base sm:text-lg font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
              <span>⚔️</span>
              <span>Tìm trận xếp hạng (1 ván · 11 điểm)</span>
            </div>
            <div className="relative z-10 mt-1 text-[11.5px] font-bold text-emerald-50/90">
              Hệ thống tìm trận ELO · Sẵn sàng thi đấu
            </div>
          </button>
        )}

        {/* Active Private Room OR 2 Room Mode Cards + Join Code Input */}
        {room ? (
          <div
            className="rounded-2xl border border-sky-400/45 p-4 space-y-3"
            style={{
              background: 'linear-gradient(160deg, rgba(14, 42, 74, 0.72), rgba(7, 22, 42, 0.88))',
            }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-black uppercase tracking-[0.14em] text-sky-300">
                {room.matchType === 'doubles' ? '👥 PHÒNG ĐÁNH ĐÔI 2V2' : '🏠 PHÒNG ĐƠN 1V1'} · {FORMATS[room.format]?.label}
              </span>
              <span className="text-[11px] text-emerald-300 font-bold">
                {room.matchType === 'doubles'
                  ? `${(room.seats || []).filter(Boolean).length}/4 người trong phòng`
                  : 'Đang chờ người vào…'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div className="font-mono text-3xl font-black tracking-[0.3em] text-white select-all drop-shadow">
                {room.code}
              </div>
              <span className="relative flex w-3 h-3">
                <span className="absolute inset-0 rounded-full bg-sky-400 animate-ping" />
                <span className="relative w-3 h-3 rounded-full bg-sky-400" />
              </span>
            </div>

            {room.matchType === 'doubles' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'ĐỘI A (XANH)', color: 'border-emerald-400/35 bg-emerald-500/10', seats: [0, 2] },
                    { label: 'ĐỘI B (CAM)', color: 'border-orange-400/35 bg-orange-500/10', seats: [1, 3] },
                  ].map((team) => (
                    <div key={team.label} className={`rounded-xl border p-2.5 ${team.color}`}>
                      <div className="text-[10px] font-extrabold tracking-wider text-slate-300 mb-1.5">{team.label}</div>
                      <div className="space-y-1.5">
                        {team.seats.map((seatIdx) => {
                          const p = room.seats?.[seatIdx];
                          return p ? (
                            <div key={seatIdx} className="flex items-center gap-2 rounded-lg bg-black/35 px-2 py-1.5 text-xs font-bold text-white">
                              <Avatar src={p.avatarUrl} name={p.name} size={22} />
                              <span className="truncate flex-1">{p.name}{p.userId === room.host ? ' 👑' : ''}</span>
                            </div>
                          ) : (
                            <button
                              key={seatIdx}
                              type="button"
                              onClick={() => onSwapRoomSeat(seatIdx)}
                              className="w-full text-left rounded-lg border border-dashed border-white/25 hover:border-sky-300/70 hover:bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors cursor-pointer"
                            >
                              🤖 Trống (Bot C{room.botLevel || 3}) · Đổi ghế
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {room.host === myId && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-slate-300">Cấp Bot bù chỗ trống:</span>
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onSetRoomBotLevel(lvl)}
                        className={`rounded-full px-2.5 py-0.5 font-extrabold border cursor-pointer transition-colors ${
                          (room.botLevel || 3) === lvl
                            ? 'bg-sky-400 text-slate-950 border-sky-300'
                            : 'border-white/20 text-slate-200 hover:border-white/40'
                        }`}
                      >
                        C{lvl}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {room.matchType === 'doubles' && room.host === myId && (
                <button
                  type="button"
                  onClick={onStartDoublesRoom}
                  disabled={(room.seats || []).filter(Boolean).length < 2}
                  className="btn-primary flex-1 py-2 text-xs sm:text-sm font-extrabold disabled:opacity-45 cursor-pointer"
                >
                  ▶ Bắt đầu trận 2v2
                </button>
              )}
              <button
                type="button"
                onClick={() => onShareRoom()}
                className="flex-1 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black py-2 px-3 text-xs sm:text-sm shadow transition-colors cursor-pointer"
              >
                🔗 Gửi link mời
              </button>
              <button
                type="button"
                onClick={onCloseRoom}
                className="rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 px-4 py-2 text-xs sm:text-sm font-bold text-white cursor-pointer"
              >
                {room.host === myId ? 'Đóng phòng' : 'Rời phòng'}
              </button>
            </div>
            <div className="text-[11px] text-slate-300/80 leading-relaxed">
              {room.matchType === 'doubles'
                ? 'Phòng Đôi 2–4 người: bấm vào ghế trống để đổi đội. Ghế trống tự bù Bot khi bắt đầu!'
                : 'Giao hữu, không tính hạng. Ai mở link hoặc nhập mã trước sẽ vào đấu ngay với bạn.'}
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Two Side-by-Side Mode Cards: Singles 1v1 (Gold/Bronze) & Doubles 2v2 (Sky Blue) */}
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onCreateRoom('singles')}
                disabled={conn !== 'on' || !!searching}
                className="group relative overflow-hidden rounded-2xl border border-amber-300/40 hover:border-amber-300/80 p-4 text-center transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex flex-col items-center justify-center min-h-[136px]"
                style={{
                  background: 'radial-gradient(100% 90% at 50% 15%, rgba(245, 158, 11, 0.22), rgba(18, 20, 26, 0.88) 72%)',
                  boxShadow: 'inset 0 1px 0 rgba(254, 240, 138, 0.22)',
                }}
              >
                {/* Badminton Racket Icon */}
                <svg viewBox="0 0 48 48" className="w-11 h-11 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.5)] group-hover:scale-105 transition-transform" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <ellipse cx="29" cy="17" rx="10" ry="12" transform="rotate(38 29 17)" />
                  <path d="M23 11 L35 23 M26 9 L37 20 M21 15 L32 26 M33 9 L21 21 M36 13 L25 24" strokeWidth="1" opacity="0.55" />
                  <line x1="21" y1="26" x2="11" y2="38" strokeWidth="2.6" strokeLinecap="round" />
                  <line x1="14" y1="35" x2="9" y2="41" strokeWidth="4.5" strokeLinecap="round" />
                </svg>
                <div className="mt-2.5 font-display text-sm sm:text-[15px] font-black text-white">
                  <span className="text-amber-300/75 mr-1">[</span>
                  🏠 Tạo phòng Đơn 1v1
                  <span className="text-amber-300/75 ml-1">]</span>
                </div>
                <div className="mt-1 text-[11.5px] text-slate-300/80">
                  Tạo trận đấu giao hữu cá nhân
                </div>
              </button>

              <button
                type="button"
                onClick={() => onCreateRoom('doubles')}
                disabled={conn !== 'on' || !!searching}
                className="group relative overflow-hidden rounded-2xl border border-sky-400/45 hover:border-sky-300/85 p-4 text-center transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer flex flex-col items-center justify-center min-h-[136px]"
                style={{
                  background: 'radial-gradient(100% 90% at 50% 15%, rgba(56, 189, 248, 0.25), rgba(10, 24, 42, 0.90) 72%)',
                  boxShadow: 'inset 0 1px 0 rgba(186, 230, 253, 0.25)',
                }}
              >
                {/* Doubles Duo Icon */}
                <svg viewBox="0 0 48 48" className="w-11 h-11 text-sky-300 drop-shadow-[0_0_12px_rgba(56,189,248,0.55)] group-hover:scale-105 transition-transform" fill="currentColor" aria-hidden="true">
                  <circle cx="19" cy="17" r="6" />
                  <path d="M9 36 C9 29, 13 25, 19 25 C25 25, 29 29, 29 36 Z" />
                  <circle cx="32" cy="19" r="5" opacity="0.72" />
                  <path d="M27 36 C27 30.5, 30 27, 34 27 C38.5 27, 41 30.5, 41 36 Z" opacity="0.72" />
                </svg>
                <div className="mt-2.5 font-display text-sm sm:text-[15px] font-black text-white">
                  <span className="text-sky-300/75 mr-1">[</span>
                  👥 Tạo phòng Đôi 2v2
                  <span className="text-sky-300/75 ml-1">]</span>
                </div>
                <div className="mt-1 text-[11.5px] text-slate-300/80">
                  Đấu cặp cùng đồng đội
                </div>
              </button>
            </div>

            {/* Room Code Input + Prominent Cyan Join Button */}
            <form
              className="flex items-center gap-2 pt-1"
              onSubmit={(e) => {
                e.preventDefault();
                onJoinRoom(roomCode);
              }}
            >
              <div className="relative flex-1 min-w-0">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm" aria-hidden="true">
                  ⌨️
                </span>
                <input
                  value={roomCode}
                  onChange={(e) => onRoomCodeChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
                  placeholder="NHẬP MÃ PHÒNG (5 KÝ TỰ)"
                  className="w-full rounded-xl bg-black/45 border border-white/15 focus:border-sky-400/75 focus:outline-none pl-9 pr-3 py-2.5 text-xs sm:text-sm font-mono font-bold tracking-[0.22em] text-white placeholder:text-slate-400/80 placeholder:tracking-[0.12em] uppercase transition-colors"
                  aria-label="Mã phòng"
                />
              </div>
              <button
                type="submit"
                disabled={conn !== 'on' || roomCode.length < 5}
                className="rounded-xl px-5 py-2.5 text-xs sm:text-sm font-black uppercase tracking-wider text-white border border-sky-300/70 transition-all hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
                style={{
                  background: 'linear-gradient(135deg, #38BDF8, #0284C7)',
                  boxShadow: '0 4px 16px rgba(14, 165, 233, 0.4)',
                }}
              >
                VÀO →
              </button>
            </form>
          </div>
        )}
      </section>

      {/* ==================== RIGHT COLUMN: LIVE MATCHES, ONLINE PLAYERS & CLUB INVITE ==================== */}
      <div className="space-y-4">
        {/* Card 0: TRẬN ĐANG DIỄN RA (SPECTATOR MODE) */}
        <section
          className="rounded-2xl border border-rose-400/30 p-4 sm:p-5 shadow-2xl"
          style={{
            background: 'linear-gradient(165deg, rgba(24, 15, 36, 0.88), rgba(7, 15, 29, 0.92))',
            backdropFilter: 'blur(14px)',
            boxShadow: '0 20px 50px rgba(2, 8, 22, 0.52), inset 0 1px 0 rgba(251, 113, 133, 0.16)',
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2 font-display text-xs sm:text-sm font-black uppercase tracking-[0.12em] text-white">
              <span className={`w-2.5 h-2.5 rounded-full ${liveMatches.length > 0 ? 'bg-rose-500 animate-pulse shadow-[0_0_10px_#f43f5e]' : 'bg-slate-500'}`} />
              <span>KHÁN ĐÀI TRỰC TIẾP ({liveMatches.length})</span>
            </div>
            <span className="text-[11px] font-bold text-rose-200/80">Chế độ khán giả</span>
          </div>

          <div className="mt-3 max-h-[240px] overflow-y-auto space-y-2.5 pr-0.5">
            {liveMatches.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/12 bg-black/25 py-5 px-4 text-center text-xs text-slate-400">
                Chưa có trận online nào đang diễn ra. Khi có cặp đấu, bạn có thể bấm vào xem trực tiếp tại đây!
              </div>
            ) : (
              liveMatches.map((m) => {
                const isDbl = m.matchType === 'doubles';
                const t0 = isDbl
                  ? `${m.players[0]?.name || 'Đội A'} / ${m.players[2]?.name || ''}`
                  : m.players[0]?.name || 'Tay vợt 1';
                const t1 = isDbl
                  ? `${m.players[1]?.name || 'Đội B'} / ${m.players[3]?.name || ''}`
                  : m.players[1]?.name || 'Tay vợt 2';
                const isMyMatch = m.players.some((pl) => pl.userId === myId);
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-rose-400/30 px-3.5 py-2.5 transition-colors hover:border-rose-300/65 space-y-2"
                    style={{
                      background: 'linear-gradient(135deg, rgba(244, 63, 94, 0.14), rgba(10, 18, 34, 0.88))',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px] font-extrabold">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 border border-rose-400/45 px-2 py-0.5 text-rose-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                          LIVE
                        </span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200">
                          {isDbl ? 'ĐÔI 2V2' : 'ĐƠN 1V1'}
                        </span>
                        <span className="text-slate-300">
                          {m.ranked ? '⚔️ Xếp hạng' : '🤝 Giao hữu'} · {FORMATS[m.format]?.label || m.format}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-sky-200 shrink-0">
                        <span>👁️</span>
                        <span className="font-mono">{m.spectators || 0}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div className="min-w-0 flex-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Avatar src={m.players[0]?.avatarUrl} name={t0} size={24} />
                          <span className="text-xs sm:text-sm font-black text-emerald-200 truncate">{t0}</span>
                        </div>
                        <div className="rounded-lg bg-black/55 border border-white/12 px-2.5 py-1 text-center font-mono text-xs sm:text-sm font-black text-amber-200 shrink-0">
                          {m.points?.[0] ?? 0} – {m.points?.[1] ?? 0}
                          {(m.games?.[0] > 0 || m.games?.[1] > 0) && (
                            <span className="ml-1.5 text-[10px] text-sky-300">({m.games[0]}-{m.games[1]})</span>
                          )}
                        </div>
                        <div className="flex items-center justify-end gap-1.5 min-w-0">
                          <span className="text-xs sm:text-sm font-black text-orange-200 truncate text-right">{t1}</span>
                          <Avatar src={m.players[1]?.avatarUrl} name={t1} size={24} />
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={conn !== 'on' || isMyMatch}
                        onClick={() => onWatchMatch?.(m.id)}
                        className="rounded-xl border border-sky-300/75 bg-gradient-to-r from-sky-500 to-cyan-500 hover:brightness-110 text-slate-950 px-3 py-1.5 text-xs font-black tracking-wide shadow-[0_0_16px_rgba(56,189,248,0.35)] transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 flex items-center gap-1"
                      >
                        <span>👁️</span>
                        <span>Vào xem</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Card 1: ĐANG ONLINE */}
        <section
          className="rounded-2xl border border-white/14 p-4 sm:p-5 shadow-2xl"
          style={{
            background: 'linear-gradient(165deg, rgba(11, 26, 46, 0.86), rgba(6, 15, 29, 0.90))',
            backdropFilter: 'blur(14px)',
            boxShadow: '0 20px 50px rgba(2, 8, 22, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2 font-display text-xs sm:text-sm font-black uppercase tracking-[0.12em] text-white">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span>ĐANG ONLINE ({others.length})</span>
            </div>
          </div>

          <div className="mt-3 max-h-[250px] overflow-y-auto space-y-2.5 pr-0.5">
            {others.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/12 bg-black/25 py-7 px-4 text-center text-xs sm:text-sm text-slate-400">
                Chưa có người chơi nào khác online. Rủ hội vào sân ngay nhé!
              </div>
            ) : (
              others.map((p) => {
                const canChallenge = (p.status === 'idle' || p.status === 'room') && !outgoing && !searching;
                const canWatch = p.status === 'match' && !!p.matchId && conn === 'on';
                return (
                  <div
                    key={p.userId}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                      canWatch
                        ? 'border-rose-400/35 hover:border-rose-300/65'
                        : 'border-emerald-400/25 hover:border-emerald-400/50'
                    }`}
                    style={{
                      background: canWatch
                        ? 'linear-gradient(135deg, rgba(244, 63, 94, 0.14), rgba(7, 20, 34, 0.84))'
                        : 'linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(7, 20, 34, 0.82))',
                    }}
                  >
                    <HexAvatar src={p.avatarUrl} name={p.name} status={p.status} />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            p.status === 'idle'
                              ? 'bg-emerald-400'
                              : p.status === 'match'
                                ? 'bg-rose-400 animate-pulse'
                                : p.status === 'spectate'
                                  ? 'bg-sky-400'
                                  : 'bg-amber-400'
                          }`}
                        />
                        <span
                          className={
                            p.status === 'idle'
                              ? 'text-emerald-300'
                              : p.status === 'match'
                                ? 'text-rose-300'
                                : p.status === 'spectate'
                                  ? 'text-sky-300'
                                  : 'text-slate-300'
                          }
                        >
                          {STATUS_LABEL[p.status] || 'Online'}
                        </span>
                      </div>
                      <div className="font-display text-sm sm:text-base font-black text-white truncate mt-0.5">
                        {p.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="inline-flex items-center rounded-md bg-black/45 border border-white/12 px-1.5 py-0.5">
                          <TierBadge rating={p.rating} small />
                        </span>
                        {p.guest && (
                          <span className="rounded-md bg-white/10 border border-white/15 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                            Khách
                          </span>
                        )}
                      </div>
                    </div>

                    {canWatch ? (
                      <button
                        type="button"
                        onClick={() => onWatchMatch?.(p.matchId)}
                        className="rounded-xl border border-sky-300/75 bg-sky-500/25 hover:bg-sky-500/40 text-sky-100 px-3.5 py-2 text-xs font-black tracking-wide shadow-[0_0_14px_rgba(56,189,248,0.28)] transition-all cursor-pointer shrink-0 flex items-center gap-1.5"
                      >
                        <span aria-hidden="true">👁️</span>
                        <span>Xem trận</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canChallenge}
                        onClick={() => onChallenge(p)}
                        className="rounded-xl border border-emerald-400/70 bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-100 px-3.5 py-2 text-xs font-black tracking-wide shadow-[0_0_14px_rgba(52,211,153,0.22)] transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0 flex items-center gap-1.5"
                      >
                        <span>Thách đấu</span>
                        <span aria-hidden="true">⚔️</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Card 2: MỜI THÀNH VIÊN CLB (Collapsible Accordion) */}
        {invitees.length > 0 && (
          <section
            className="rounded-2xl border border-white/14 p-4 sm:p-5 shadow-2xl"
            style={{
              background: 'linear-gradient(165deg, rgba(11, 26, 46, 0.86), rgba(6, 15, 29, 0.90))',
              backdropFilter: 'blur(14px)',
              boxShadow: '0 20px 50px rgba(2, 8, 22, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
            }}
          >
            <button
              type="button"
              onClick={() => setClubOpen((v) => !v)}
              aria-expanded={clubOpen}
              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div>
                <div className="flex items-center gap-2 font-display text-xs sm:text-sm font-black uppercase tracking-[0.12em] text-white">
                  <span className="text-sky-300" aria-hidden="true">👥</span>
                  <span>MỜI THÀNH VIÊN CLB ({invitees.length})</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Danh sách thành viên câu lạc bộ đang hoạt động
                </div>
              </div>
              <span
                className={`w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 transition-transform duration-200 ${
                  clubOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              >
                ⌄
              </span>
            </button>

            {clubOpen && (
              <div className="mt-3 pt-3 border-t border-white/10 space-y-2.5">
                <input
                  value={inviteFilter}
                  onChange={(e) => onInviteFilterChange(e.target.value)}
                  placeholder="Tìm thành viên CLB…"
                  className="w-full rounded-xl bg-black/40 border border-white/12 focus:border-sky-400/65 focus:outline-none px-3 py-2 text-xs text-white placeholder:text-slate-400"
                />

                <div className="max-h-[235px] overflow-y-auto space-y-2 pr-0.5">
                  {invitees.map((m) => {
                    const on = onlineById.get(m.id);
                    const boardRow = boardById?.get(m.id);
                    const rating = on?.rating ?? boardRow?.rating ?? null;
                    const canChallenge = on && (on.status === 'idle' || on.status === 'room') && !outgoing && !searching;
                    const statusText = on
                      ? on.status === 'idle'
                        ? 'Đang rảnh'
                        : STATUS_LABEL[on.status] || 'Online'
                      : 'Offline';

                    return (
                      <div
                        key={m.id}
                        className="flex items-center gap-2.5 rounded-xl bg-black/35 border border-white/10 hover:border-white/22 px-3 py-2 transition-colors"
                      >
                        <span className="text-base leading-none shrink-0" aria-hidden="true">🇻🇳</span>
                        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                          <span className="font-extrabold text-white truncate max-w-[140px] sm:max-w-[170px]">{m.name}</span>
                          {rating != null && (
                            <>
                              <span className="text-slate-500">·</span>
                              <TierBadge rating={rating} small />
                            </>
                          )}
                          <span className="text-slate-500">·</span>
                          <span
                            className={`text-[11px] font-bold ${
                              on?.status === 'idle'
                                ? 'text-emerald-300'
                                : on
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                            }`}
                          >
                            {statusText}
                          </span>
                        </div>

                        {on && on.status === 'match' && on.matchId ? (
                          <button
                            type="button"
                            disabled={conn !== 'on'}
                            onClick={() => onWatchMatch?.(on.matchId)}
                            title={`Xem ${m.name} thi đấu trực tiếp`}
                            className="w-8 h-8 rounded-lg border border-sky-400/60 bg-sky-500/20 hover:bg-sky-500/38 text-sky-200 font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            👁️
                          </button>
                        ) : on ? (
                          <button
                            type="button"
                            disabled={!canChallenge}
                            onClick={() => onChallenge(on)}
                            title="Thách đấu ngay"
                            className="w-8 h-8 rounded-lg border border-emerald-400/50 bg-emerald-500/18 hover:bg-emerald-500/35 text-emerald-200 font-black text-sm flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            +
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onShareRoom(m.name)}
                            disabled={conn !== 'on'}
                            title={`Gửi link phòng cho ${m.name}`}
                            className="w-8 h-8 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-sky-500/25 hover:border-sky-400/55 text-slate-200 hover:text-sky-200 text-xs flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                          >
                            👤+
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
