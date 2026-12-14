import { BOT_LEVELS } from './ai';

// BWF World Tour — 5 Progressive International Tournaments with real pro rosters,
// Group Stage (2–4 matches) -> Semifinal -> Final, and placement Star & Coin rewards.
export const TOURNAMENTS = [
  {
    id: 'vietnam-open',
    level: 1,
    name: 'Vietnam Open',
    viName: 'Việt Nam Mở Rộng',
    tier: 'BWF SUPER 100',
    flag: '🇻🇳',
    city: 'TP. Hồ Chí Minh',
    venue: 'Nhà thi đấu Nguyễn Du',
    groupMatches: 2, // 3 players per group (2 matches) -> Top 2 -> Semifinal -> Final
    reqStars: 0,
    reqCoins: 0,
    maxStars: 5,
    prizePool: { champion: 180, runnerUp: 110, semifinal: 60 },
    starReward: { champion: 3, runnerUp: 2, semifinal: 1 },
    accent: '#EF4444',
    accent2: '#F59E0B',
    bgGlow: 'rgba(239, 68, 68, 0.24)',
    tagline: 'Giải đấu khởi đầu chuyên nghiệp tại Việt Nam — 2 trận vòng bảng, bán kết và chung kết.',
    roster: [
      { name: 'Nguyễn Tiến Minh', flag: '🇻🇳', country: 'VIE', seed: 1 },
      { name: 'Lê Đức Phát', flag: '🇻🇳', country: 'VIE', seed: 2 },
      { name: 'Jason Teh', flag: '🇸🇬', country: 'SGP', seed: 3 },
      { name: 'Cheam June Wei', flag: '🇲🇾', country: 'MAS', seed: 4 },
      { name: 'Nguyễn Hải Đăng', flag: '🇻🇳', country: 'VIE', seed: 5 },
      { name: 'Koo Takahashi', flag: '🇯🇵', country: 'JPN', seed: 6 },
      { name: 'Phạm Cao Cường', flag: '🇻🇳', country: 'VIE', seed: 7 },
      { name: 'Chi Yu Jen', flag: '🇹🇼', country: 'TPE', seed: 8 },
    ],
  },
  {
    id: 'malaysia-open',
    level: 2,
    name: 'Malaysia Open',
    viName: 'Malaysia Mở Rộng',
    tier: 'BWF SUPER 500',
    flag: '🇲🇾',
    city: 'Kuala Lumpur',
    venue: 'Axiata Arena',
    groupMatches: 2, // 2 group matches -> Semifinal -> Final
    reqStars: 2,
    reqCoins: 100,
    maxStars: 5,
    prizePool: { champion: 320, runnerUp: 200, semifinal: 110 },
    starReward: { champion: 3, runnerUp: 2, semifinal: 1 },
    accent: '#3B82F6',
    accent2: '#FACC15',
    bgGlow: 'rgba(59, 130, 246, 0.24)',
    tagline: 'Đấu trường Đông Nam Á tốc độ cao — 2 trận vòng bảng, bán kết và chung kết.',
    roster: [
      { name: 'Lee Zii Jia', flag: '🇲🇾', country: 'MAS', seed: 1 },
      { name: 'Ng Tze Yong', flag: '🇲🇾', country: 'MAS', seed: 2 },
      { name: 'Loh Kean Yew', flag: '🇸🇬', country: 'SGP', seed: 3 },
      { name: 'Kunlavut Vitidsarn', flag: '🇹🇭', country: 'THA', seed: 4 },
      { name: 'Leong Jun Hao', flag: '🇲🇾', country: 'MAS', seed: 5 },
      { name: 'Kantaphon Wangcharoen', flag: '🇹🇭', country: 'THA', seed: 6 },
    ],
  },
  {
    id: 'china-open',
    level: 3,
    name: 'China Open',
    viName: 'Trung Quốc Mở Rộng',
    tier: 'BWF SUPER 1000',
    flag: '🇨🇳',
    city: 'Thường Châu',
    venue: 'Olympic Sports Center',
    groupMatches: 3, // 4 players per group (3 matches) -> Semifinal -> Final
    reqStars: 5,
    reqCoins: 250,
    maxStars: 5,
    prizePool: { champion: 520, runnerUp: 340, semifinal: 190 },
    starReward: { champion: 4, runnerUp: 2, semifinal: 1 },
    accent: '#14B8A6',
    accent2: '#F43F5E',
    bgGlow: 'rgba(20, 184, 166, 0.24)',
    tagline: 'Super 1000 khắc nghiệt — 3 trận vòng bảng, tranh vé vào bán kết và chung kết.',
    roster: [
      { name: 'Shi Yuqi', flag: '🇨🇳', country: 'CHN', seed: 1 },
      { name: 'Li Shifeng', flag: '🇨🇳', country: 'CHN', seed: 2 },
      { name: 'Kodai Naraoka', flag: '🇯🇵', country: 'JPN', seed: 3 },
      { name: 'Chou Tien Chen', flag: '🇹🇼', country: 'TPE', seed: 4 },
      { name: 'Lu Guangzu', flag: '🇨🇳', country: 'CHN', seed: 5 },
      { name: 'Weng Hongyang', flag: '🇨🇳', country: 'CHN', seed: 6 },
      { name: 'Kenta Nishimoto', flag: '🇯🇵', country: 'JPN', seed: 7 },
      { name: 'Wang Tzu Wei', flag: '🇹🇼', country: 'TPE', seed: 8 },
    ],
  },
  {
    id: 'asian-cup',
    level: 4,
    name: 'Asian Cup',
    viName: 'Cúp Vô Địch Châu Á',
    tier: 'CONTINENTAL CUP',
    flag: '🏆',
    city: 'Tokyo · Châu Á',
    venue: 'Yoyogi National Stadium',
    groupMatches: 3, // 3 group matches -> Semifinal -> Final
    reqStars: 9,
    reqCoins: 550,
    maxStars: 5,
    prizePool: { champion: 780, runnerUp: 500, semifinal: 280 },
    starReward: { champion: 4, runnerUp: 3, semifinal: 1 },
    accent: '#F59E0B',
    accent2: '#FB923C',
    bgGlow: 'rgba(245, 158, 11, 0.24)',
    tagline: 'Quy tụ cao thủ hàng đầu châu lục — 3 trận vòng bảng, bán kết và chung kết.',
    roster: [
      { name: 'Kento Momota', flag: '🇯🇵', country: 'JPN', seed: 1 },
      { name: 'Anthony Ginting', flag: '🇮🇩', country: 'INA', seed: 2 },
      { name: 'Jonatan Christie', flag: '🇮🇩', country: 'INA', seed: 3 },
      { name: 'Lakshya Sen', flag: '🇮🇳', country: 'IND', seed: 4 },
      { name: 'HS Prannoy', flag: '🇮🇳', country: 'IND', seed: 5 },
      { name: 'Kunlavut Vitidsarn', flag: '🇹🇭', country: 'THA', seed: 6 },
      { name: 'Lee Zii Jia', flag: '🇲🇾', country: 'MAS', seed: 7 },
      { name: 'Shi Yuqi', flag: '🇨🇳', country: 'CHN', seed: 8 },
    ],
  },
  {
    id: 'world-cup',
    level: 5,
    name: 'BWF World Cup',
    viName: 'Giải Vô Địch Thế Giới',
    tier: 'WORLD CHAMPIONSHIP',
    flag: '🌍',
    city: 'Paris · Chung kết',
    venue: 'Porte de la Chapelle Arena',
    groupMatches: 4, // 5 players per group (4 matches) -> Semifinal -> Final
    reqStars: 14,
    reqCoins: 1000,
    maxStars: 5,
    prizePool: { champion: 1200, runnerUp: 760, semifinal: 420 },
    starReward: { champion: 5, runnerUp: 3, semifinal: 2 },
    accent: '#F43F5E',
    accent2: '#C084FC',
    bgGlow: 'rgba(244, 63, 94, 0.28)',
    tagline: 'Đỉnh cao cầu lông thế giới — 4 trận vòng bảng nảy lửa trước khi bước vào bán kết & chung kết.',
    roster: [
      { name: 'Viktor Axelsen', flag: '🇩🇰', country: 'DEN', seed: 1 },
      { name: 'Lin Dan', flag: '🇨🇳', country: 'CHN', seed: 2 },
      { name: 'Lee Chong Wei', flag: '🇲🇾', country: 'MAS', seed: 3 },
      { name: 'Chen Long', flag: '🇨🇳', country: 'CHN', seed: 4 },
      { name: 'Taufik Hidayat', flag: '🇮🇩', country: 'INA', seed: 5 },
      { name: 'Anders Antonsen', flag: '🇩🇰', country: 'DEN', seed: 6 },
      { name: 'Peter Gade', flag: '🇩🇰', country: 'DEN', seed: 7 },
      { name: 'Kento Momota', flag: '🇯🇵', country: 'JPN', seed: 8 },
      { name: 'Shi Yuqi', flag: '🇨🇳', country: 'CHN', seed: 9 },
    ],
  },
].map((t) => {
  const bot = BOT_LEVELS[t.level - 1] || BOT_LEVELS[0];
  return { ...t, bot };
});

export const MAX_TOURNAMENT_STARS = TOURNAMENTS.reduce((sum, t) => sum + t.maxStars, 0);

export function tournamentByLevel(level) {
  return TOURNAMENTS[Math.max(0, Math.min(TOURNAMENTS.length - 1, (level || 1) - 1))];
}

export function tournamentById(id) {
  return TOURNAMENTS.find((t) => t.id === id) || TOURNAMENTS[0];
}

export function totalStarsOf(botWins = [], tourStarsById = {}) {
  return TOURNAMENTS.reduce((sum, t) => {
    const fromWins = Math.min(t.maxStars, Math.max(0, Number(botWins?.[t.level - 1] || 0)));
    const fromTour = Math.min(t.maxStars, Math.max(0, Number(tourStarsById?.[t.id] || 0)));
    return sum + Math.max(fromWins, fromTour);
  }, 0);
}

export function tournamentStatus(t, { botWins = [], coins = 0, tourStarsById = {} } = {}) {
  const wins = Number(botWins?.[t.level - 1] || 0);
  const fromTour = Number(tourStarsById?.[t.id] || 0);
  const stars = Math.min(t.maxStars, Math.max(wins, fromTour));
  const totalStars = totalStarsOf(botWins, tourStarsById);
  const conquered = wins > 0 || fromTour > 0;
  const hasStars = totalStars >= t.reqStars;
  const hasCoins = coins >= t.reqCoins;
  // Once a player has won in a tournament, it stays permanently unlocked even if they spend coins in the Shop.
  const unlocked = conquered || (hasStars && hasCoins);
  return {
    wins,
    stars,
    totalStars,
    conquered,
    hasStars,
    hasCoins,
    unlocked,
    missingStars: Math.max(0, t.reqStars - totalStars),
    missingCoins: Math.max(0, t.reqCoins - coins),
  };
}

export function highestUnlockedLevel({ botWins = [], coins = 0, tourStarsById = {} } = {}) {
  let best = 1;
  for (const t of TOURNAMENTS) {
    if (tournamentStatus(t, { botWins, coins, tourStarsById }).unlocked) best = t.level;
  }
  return best;
}
