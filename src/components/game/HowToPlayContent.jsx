import GameIcon from './GameIcon';
// Shared "Cách chơi & Hướng dẫn" content used in both the Game Hub modal and in-match help dialog
// so control tips and aiming mechanics always stay 100% in sync.

const isTouchDefault =
  typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

export default function HowToPlayContent({
  isTouch = isTouchDefault,
  revivePrice = 10,
  variant = 'hub', // 'hub' (theme-aware card) | 'match' (dark translucent in-match overlay)
  pausedNote = false,
  onClose,
}) {
  const dark = variant === 'match';
  const headingCls = dark ? 'font-bold text-white mb-1.5' : 'font-bold text-main mb-1.5';
  const bodyCls = dark ? 'text-white/80' : 'text-muted';
  const cardCls = dark
    ? 'rounded-xl border border-white/10 bg-white/5 p-3'
    : 'rounded-xl border border-border-color bg-surface p-3.5';
  const highlightCardCls = dark
    ? 'rounded-xl border border-emerald-400/35 bg-emerald-400/10 p-3'
    : 'rounded-xl border border-primary/35 bg-primary/10 p-3.5';
  const kbdCls = dark
    ? 'inline-block px-1.5 py-0.5 rounded bg-white/15 border border-white/15 font-mono text-[11px] font-bold text-white'
    : 'inline-block px-1.5 py-0.5 rounded bg-card border border-border-color font-mono text-[11px] font-bold text-main';

  const controls = [
    ['Di chuyển', isTouch ? 'Kéo nửa trái màn hình' : 'W A S D / ↑ ← ↓ →', dark ? 'text-emerald-300' : 'text-primary'],
    ['Phông cầu', isTouch ? 'Nút PHÔNG' : 'J / Z', dark ? 'text-sky-300' : 'text-sky-500'],
    ['Đánh nhẹ, bỏ nhỏ', isTouch ? 'Nút NHẸ' : 'K / X', dark ? 'text-violet-300' : 'text-violet-500'],
    ['Đập cầu (Smash)', isTouch ? 'Nút ĐẬP' : 'L', dark ? 'text-orange-300' : 'text-orange-500'],
    ['Nhảy (Jump Smash)', isTouch ? 'Nút NHẢY' : 'Space', dark ? 'text-white' : 'text-main'],
    ['Uống Revive', isTouch ? 'Nút chai Revive' : 'R', dark ? 'text-sky-300' : 'text-sky-500'],
    ...(isTouch ? [] : [['Tạm dừng / đóng', 'Esc', dark ? 'text-white/70' : 'text-muted']]),
  ];

  return (
    <div className={`text-[13px] space-y-3.5 ${bodyCls}`}>
      {/* 1. Controls */}
      <div className={cardCls}>
        <div className={headingCls}><GameIcon name="gamepad" /> Điều khiển</div>
        <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 items-center">
          {controls.map(([what, key, color]) => (
            <div key={what} className="contents">
              <b className={color}>{what}</b>
              <span className={`font-mono text-xs ${dark ? 'text-white/85' : 'text-main'}`}>{key}</span>
            </div>
          ))}
        </div>
        {!isTouch && (
          <p className={`mt-2 text-xs leading-relaxed ${dark ? 'text-white/60' : 'text-muted'}`}>
            Có thể bấm chuột trực tiếp vào các nút mũi tên (góc trái dưới) và nút đánh (góc phải dưới); nút sáng lên khi đang bấm.
          </p>
        )}
      </div>

      {/* 2. Directional aiming (Tap-to-Aim + Swing Aim) */}
      <div className={highlightCardCls}>
        <div className={`font-bold mb-1.5 ${dark ? 'text-emerald-300' : 'text-primary'}`}>
          <GameIcon name="target" /> Chỉnh hướng cầu (không cần giữ phím!)
        </div>
        <ul className="space-y-1.5 list-disc pl-5 leading-relaxed">
          <li>
            <b className={dark ? 'text-white' : 'text-main'}>Bỏ nhỏ / đánh sang trái hoặc phải</b>:{' '}
            {isTouch ? (
              <>
                chỉ cần <b>gạt nhẹ sang trái / phải rồi thả</b> và bấm đánh (<b>NHẸ / PHÔNG / ĐẬP</b>) trong vòng <b>0.4 giây</b> — nhân vật đứng vững, không bị trượt lệch khỏi cầu!
              </>
            ) : (
              <>
                chỉ cần <b>nhấn nhả nhanh</b> <kbd className={kbdCls}>A</kbd> (trái) hoặc <kbd className={kbdCls}>D</kbd> (phải) rồi bấm <kbd className={kbdCls}>K</kbd> / <kbd className={kbdCls}>J</kbd> / <kbd className={kbdCls}>L</kbd> trong vòng <b>0.4 giây</b> — <b>không cần giữ phím</b> nên nhân vật không bị trượt khỏi cầu.
              </>
            )}
          </li>
          <li>
            <b className={dark ? 'text-white' : 'text-main'}>Đổi hướng khi đang vung vợt</b>: bấm đánh trước rồi gõ nhanh hướng ({isTouch ? 'trái / phải' : <><kbd className={kbdCls}>A</kbd> / <kbd className={kbdCls}>D</kbd></>}) trước lúc vợt chạm cầu vẫn ăn hướng chuẩn xác.
          </li>
          <li>
            <b className={dark ? 'text-orange-300' : 'text-orange-500'}>Đập, tạt, chặt sát lưới</b>: nhấn nhanh hoặc giữ {isTouch ? <b>lên</b> : <kbd className={kbdCls}>W / ↑</kbd>} rồi bấm đánh.
          </li>
          <li>
            <b className={dark ? 'text-sky-300' : 'text-sky-500'}>Phông cao an toàn</b>: nhấn nhanh hoặc giữ {isTouch ? <b>xuống</b> : <kbd className={kbdCls}>S / ↓</kbd>} rồi bấm đánh.
          </li>
          <li>
            <b className={dark ? 'text-white' : 'text-main'}>Đánh giữa sân</b>: không bấm hướng (hoặc thả phím quá 0.4 giây).
          </li>
        </ul>
      </div>

      {/* 3. Match tips & stamina */}
      <div className={cardCls}>
        <div className={headingCls}><GameIcon name="bulb" /> Mẹo thi đấu & Thể lực</div>
        <ul className="space-y-1.5 list-disc pl-5 leading-relaxed">
          <li>
            Bấm đánh đúng lúc cầu tới vợt để ra <b className={dark ? 'text-yellow-200' : 'text-amber-500'}>PERFECT</b> (cầu đi hiểm, nhanh và ít hao hơi).
          </li>
          <li>
            <b className={dark ? 'text-red-400' : 'text-rose-500'}>Jump Smash</b>: nhảy ({isTouch ? <b>NHẢY</b> : <kbd className={kbdCls}>Space</kbd>}) rồi bấm <b>Đập</b> ({isTouch ? <b>ĐẬP</b> : <kbd className={kbdCls}>L</kbd>}) hoặc <b>Phông</b> ({isTouch ? <b>PHÔNG</b> : <kbd className={kbdCls}>J</kbd>}) khi cầu cao.
          </li>
          <li>
            <b className={dark ? 'text-amber-300' : 'text-amber-500'}>Thể lực</b> (thanh cam dưới tên): tụt dần cả trận; dưới một nửa là chạy chậm và đánh yếu hơn.
          </li>
          <li>
            <b className={dark ? 'text-sky-300' : 'text-sky-500'}>Hơi</b> (thanh xanh): tụt trong pha cầu dài, càng cạn cầu càng dễ hỏng; hồi đầy khi sang điểm mới.
          </li>
          <li>
            <b className={dark ? 'text-sky-300' : 'text-sky-500'}>Revive</b>: {revivePrice} xu, hồi đầy cả hai thanh. Mỗi ván tối đa 1 chai, uống khi cầu đã chết.
          </li>
          <li>
            <b className={dark ? 'text-white' : 'text-main'}>Giao cầu</b>: đánh chéo sân vào ô sáng vàng (nhấn nhanh {isTouch ? <b>trái / phải</b> : <><kbd className={kbdCls}>A</kbd> / <kbd className={kbdCls}>D</kbd></>} trước khi giao để lái sát biên hoặc gần vạch giữa).
          </li>
          <li>Cầu sắp ra ngoài biên? Cứ để rơi tự nhiên.</li>
        </ul>
      </div>

      {/* 4. Modes overview (shown on Hub modal) */}
      {variant === 'hub' && (
        <div className={cardCls}>
          <div className={headingCls}><GameIcon name="trophy" /> Chế độ & Trang bị</div>
          <ul className="space-y-1.5 list-disc pl-5 leading-relaxed">
            <li>
              <b className={dark ? 'text-white' : 'text-main'}>Đấu Máy (5 cấp độ)</b>: thắng cộng điểm hạng & xu (thua không bị trừ điểm), mở khoá dần tới cấp 5.
            </li>
            <li>
              <b className={dark ? 'text-white' : 'text-main'}>Xếp hạng 1v1 & Phòng riêng</b>: ghép trận tính ELO hoặc tạo mã phòng 5 ký tự mời bạn bè đánh giao hữu.
            </li>
            <li>
              <b className={dark ? 'text-white' : 'text-main'}>Cửa hàng & 2 Áo đấu</b>: dùng xu mua vợt, giày, áo, quần tăng chỉ số; đổi nhanh <b>Áo chính / Áo phụ</b> ngay cột phải màn hình chính.
            </li>
          </ul>
        </div>
      )}

      {pausedNote && (
        <div className="text-[11px] text-white/50">Trận đấu đang tạm dừng trong lúc xem hướng dẫn.</div>
      )}

      {onClose && (
        <button type="button" onClick={onClose} className="btn-primary w-full cursor-pointer">
          Đã hiểu
        </button>
      )}
    </div>
  );
}
