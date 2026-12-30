// Vietnamese match commentary from a judged point. Returns a banner or null.
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function commentate(pt, names, youIdx = 0) {
  const w = names[pt.winner];
  const l = names[1 - pt.winner];
  const isSpectator = youIdx < 0;
  const youWon = !isSpectator && pt.winner === youIdx;
  const tone = isSpectator ? (pt.reason === 'in' ? 'hot' : 'info') : youWon ? 'good' : 'bad';

  if (pt.matchWon) {
    if (isSpectator) return { title: `${w.toUpperCase()} THẮNG!`, sub: 'Trận đấu kết thúc', tone: 'hot', big: true };
    return { title: youWon ? 'CHIẾN THẮNG!' : 'THẤT BẠI', sub: `${w} thắng trận`, tone, big: true };
  }
  if (pt.gameWon) return { title: 'KẾT THÚC VÁN', sub: `${w} thắng ván đấu`, tone, big: true };

  if (pt.reason === 'delay') return { title: 'GIAO CẦU QUÁ GIỜ', sub: `${l} bị phạt lỗi trì hoãn`, tone };
  if (pt.reason === 'short') return { title: 'GIAO CẦU NGẮN!', sub: 'Cầu không qua vạch giao cầu ngắn', tone };
  if (pt.reason === 'wrongCourt') return { title: 'GIAO SAI Ô!', sub: 'Giao cầu phải chéo sân, vào ô đối diện', tone };
  if (pt.reason === 'out') {
    if (pt.margin != null && pt.margin < 0.06) return { title: 'RA NGOÀI TRONG GANG TẤC!', sub: `Chỉ ${Math.max(1, Math.round(pt.margin * 1000))} mm`, tone };
    if (pt.line === 'side') return { title: pick(['RA BIÊN DỌC!', 'CẦU CHỆCH BIÊN!']), sub: `${l} đánh hỏng`, tone };
    return { title: pick(['CẦU RA NGOÀI!', 'QUÁ TAY RỒI!', 'DÀI QUÁ!']), sub: `${l} đánh hỏng`, tone };
  }
  if (pt.reason === 'net') return { title: pick(['CẦU VÀO LƯỚI!', 'LƯỚI!', 'KHÔNG QUA ĐƯỢC LƯỚI']), sub: `${l} đánh hỏng`, tone };

  if (pt.rally >= 20) return { title: 'PHA CẦU MÃN NHÃN!', sub: `${pt.rally} lần chạm cầu · ${w} giành điểm`, tone, big: true };
  if (pt.margin != null && pt.margin > -0.05) return { title: 'TRONG SÂN! SÁT VẠCH!', sub: `Cách vạch ${Math.max(1, Math.round(-pt.margin * 1000))} mm`, tone };
  switch (pt.shot) {
    case 'jumpSmash':
      return { title: pick(['JUMP SMASH CHẾT NGƯỜI!', 'CÚ ĐẬP SẤM SÉT!', 'KHÔNG THỂ CẢN PHÁ!']), sub: `${w} ghi điểm`, tone };
    case 'smash':
      return { title: pick(['ĐẬP CẦU UY LỰC!', 'QUÁ NHANH, QUÁ NGUY HIỂM!']), sub: `${w} ghi điểm`, tone };
    case 'kill':
      return { title: pick(['CHẶN LƯỚI ĐẸP MẮT!', 'BẮT LƯỚI QUÁ NHANH!']), sub: `${w} ghi điểm`, tone };
    case 'drop':
    case 'slice':
      return { title: pick(['BỎ NHỎ TINH TẾ!', 'CHẶT CẦU ĐẲNG CẤP!', 'ĐẶT CẦU QUÁ KHÉO!']), sub: `${l} đứng nhìn`, tone };
    case 'net':
      return { title: pick(['CẦU LƯỚI THẦN SẦU!', 'MỀM MẠI NHƯ LỤA!']), sub: `${l} không kịp lên lưới`, tone };
    case 'clear':
    case 'attackClear':
    case 'lift':
      return { title: pick(['PHÔNG CẦU SÂU!', 'ĐẨY CẦU KỊCH BIÊN!']), sub: `${l} bó tay`, tone };
    case 'drive':
      return { title: 'TẠT CẦU CỰC CĂNG!', sub: `${w} ghi điểm`, tone };
    case 'serveHigh':
    case 'serveShort':
      return { title: 'ACE!', sub: `${w} ghi điểm trực tiếp từ giao cầu`, tone };
    default:
      return null;
  }
}

export function streakLine(streak, names) {
  if (!streak || streak.n < 4) return null;
  return `${names[streak.who]} thắng ${streak.n} điểm liên tiếp!`;
}
