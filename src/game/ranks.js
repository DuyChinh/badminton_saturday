export const TIERS = [
  { min: -Infinity, name: 'Đồng', color: '#C98A5A', icon: '🥉' },
  { min: 950, name: 'Bạc', color: '#C4CCD4', icon: '🥈' },
  { min: 1100, name: 'Vàng', color: '#E8C14A', icon: '🥇' },
  { min: 1250, name: 'Bạch kim', color: '#5EEAD4', icon: '💠' },
  { min: 1400, name: 'Kim cương', color: '#93C5FD', icon: '💎' },
  { min: 1550, name: 'Cao thủ', color: '#A78BFA', icon: '👑' },
  { min: 1700, name: 'Thách đấu', color: '#FF6B8B', icon: '🔥' },
];

export function tierOf(rating = 1000) {
  let i = 0;
  while (i + 1 < TIERS.length && rating >= TIERS[i + 1].min) i++;
  const tier = TIERS[i];
  const next = TIERS[i + 1] || null;
  const floor = i === 0 ? 800 : tier.min;
  const progress = next ? Math.max(0, Math.min(1, (rating - floor) / (next.min - floor))) : 1;
  return { ...tier, index: i, next, progress, toNext: next ? next.min - rating : 0 };
}
