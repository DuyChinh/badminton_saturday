import { CanvasTexture, SRGBColorSpace, LinearFilter } from 'three';
import { TOURNAMENTS } from './tournaments';

export const COUNTRY_EMOJI = {
  VIE: '🇻🇳',
  SGP: '🇸🇬',
  MAS: '🇲🇾',
  JPN: '🇯🇵',
  TPE: '🇹🇼',
  THA: '🇹🇭',
  CHN: '🇨🇳',
  INA: '🇮🇩',
  IND: '🇮🇳',
  DEN: '🇩🇰',
};

export function countryEmoji(code) {
  return COUNTRY_EMOJI[String(code || 'VIE').toUpperCase()] || '🇻🇳';
}

export const COUNTRY_MALE_PROS = {
  VIE: ['Nguyễn Tiến Minh', 'Lê Đức Phát', 'Nguyễn Hải Đăng', 'Phạm Cao Cường', 'Trần Quốc Việt', 'Nguyễn Đình Hoàng'],
  SGP: ['Loh Kean Yew', 'Jason Teh', 'Terry Hee', 'Loh Kean Hean'],
  MAS: ['Lee Zii Jia', 'Ng Tze Yong', 'Lee Chong Wei', 'Leong Jun Hao', 'Cheam June Wei', 'Aaron Chia', 'Soh Wooi Yik'],
  JPN: ['Kento Momota', 'Kodai Naraoka', 'Kenta Nishimoto', 'Koo Takahashi', 'Takuro Hoki', 'Yugo Kobayashi'],
  TPE: ['Chou Tien Chen', 'Wang Tzu Wei', 'Chi Yu Jen', 'Lee Yang', 'Wang Chi-Lin'],
  THA: ['Kunlavut Vitidsarn', 'Kantaphon Wangcharoen', 'Dechapol Puavaranukroh', 'Supak Jomkoh'],
  CHN: ['Shi Yuqi', 'Li Shifeng', 'Lin Dan', 'Chen Long', 'Lu Guangzu', 'Weng Hongyang', 'Liang Weikeng', 'Wang Chang'],
  INA: ['Anthony Ginting', 'Jonatan Christie', 'Taufik Hidayat', 'Fajar Alfian', 'Muhammad Rian Ardianto'],
  IND: ['Lakshya Sen', 'HS Prannoy', 'Satwiksairaj Rankireddy', 'Chirag Shetty'],
  DEN: ['Viktor Axelsen', 'Anders Antonsen', 'Peter Gade', 'Kim Astrup', 'Anders Skaarup Rasmussen'],
};

// Resolve any pro player's country & flag from the official tournament rosters + doubles partner pools
const ROSTER_BY_NAME = new Map();
for (const [code, names] of Object.entries(COUNTRY_MALE_PROS)) {
  for (const name of names) {
    ROSTER_BY_NAME.set(name, { country: code, flag: countryEmoji(code) });
  }
}
for (const t of TOURNAMENTS) {
  for (const p of t.roster || []) {
    if (!ROSTER_BY_NAME.has(p.name)) {
      ROSTER_BY_NAME.set(p.name, { country: p.country || 'VIE', flag: p.flag || countryEmoji(p.country) });
    }
  }
}

export function findPlayerCountry(name, fallback = 'VIE') {
  const hit = ROSTER_BY_NAME.get(String(name || '').trim());
  if (hit) return hit;
  const code = String(fallback || 'VIE').toUpperCase();
  return { country: code, flag: countryEmoji(code) };
}

function hashStr(s) {
  let h = 2166136261 >>> 0;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// Deterministically pick a real male doubles partner from the EXACT SAME country!
export function pickSameCountryPartner(country, excludeNames = new Set(), seedStr = '') {
  const code = String(country || 'VIE').toUpperCase();
  const pool = COUNTRY_MALE_PROS[code] || COUNTRY_MALE_PROS.VIE;
  const excluded = excludeNames instanceof Set ? excludeNames : new Set(excludeNames || []);
  const available = pool.filter((n) => !excluded.has(n));
  const list = available.length ? available : pool;
  const name = list[hashStr(`${code}:${seedStr}`) % list.length] || pool[0];
  return { name, country: code, flag: countryEmoji(code) };
}

function drawStar(g, cx, cy, rOuter, rInner, color) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
}

// Crisp vector national flag renderer for HTML5 Canvas (3D Scoreboard + 3D Jersey Print)
export function drawCountryFlag(g, country, x, y, w, h, border = true) {
  const code = String(country || 'VIE').toUpperCase();
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  if (code === 'VIE') {
    g.fillStyle = '#DA251D';
    g.fillRect(x, y, w, h);
    drawStar(g, x + w * 0.5, y + h * 0.52, h * 0.30, h * 0.12, '#FFFF00');
  } else if (code === 'JPN') {
    g.fillStyle = '#FFFFFF';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#BC002D';
    g.beginPath();
    g.arc(x + w * 0.5, y + h * 0.5, h * 0.28, 0, Math.PI * 2);
    g.fill();
  } else if (code === 'INA') {
    g.fillStyle = '#CE1126';
    g.fillRect(x, y, w, h * 0.5);
    g.fillStyle = '#FFFFFF';
    g.fillRect(x, y + h * 0.5, w, h * 0.5);
  } else if (code === 'SGP') {
    g.fillStyle = '#EF3340';
    g.fillRect(x, y, w, h * 0.5);
    g.fillStyle = '#FFFFFF';
    g.fillRect(x, y + h * 0.5, w, h * 0.5);
    // White crescent + 5 tiny stars in upper-left canton
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(x + w * 0.22, y + h * 0.25, h * 0.16, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#EF3340';
    g.beginPath();
    g.arc(x + w * 0.26, y + h * 0.25, h * 0.14, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      drawStar(g, x + w * 0.33 + Math.cos(a) * h * 0.08, y + h * 0.25 + Math.sin(a) * h * 0.08, h * 0.036, h * 0.015, '#FFFFFF');
    }
  } else if (code === 'MAS') {
    const stripes = 14;
    const sh = h / stripes;
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 === 0 ? '#CC0001' : '#FFFFFF';
      g.fillRect(x, y + i * sh, w, sh + 0.5);
    }
    g.fillStyle = '#010066';
    g.fillRect(x, y, w * 0.52, h * 0.57);
    g.fillStyle = '#FFCC00';
    g.beginPath();
    g.arc(x + w * 0.21, y + h * 0.285, h * 0.17, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#010066';
    g.beginPath();
    g.arc(x + w * 0.25, y + h * 0.285, h * 0.145, 0, Math.PI * 2);
    g.fill();
    drawStar(g, x + w * 0.34, y + h * 0.285, h * 0.12, h * 0.055, '#FFCC00');
  } else if (code === 'THA') {
    g.fillStyle = '#A51931';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#F4F5F8';
    g.fillRect(x, y + h * 0.17, w, h * 0.66);
    g.fillStyle = '#2D2A4A';
    g.fillRect(x, y + h * 0.33, w, h * 0.34);
  } else if (code === 'CHN') {
    g.fillStyle = '#DE2910';
    g.fillRect(x, y, w, h);
    drawStar(g, x + w * 0.18, y + h * 0.28, h * 0.17, h * 0.068, '#FFDE00');
    const pts = [
      [0.34, 0.13],
      [0.40, 0.23],
      [0.40, 0.36],
      [0.34, 0.46],
    ];
    for (const [px, py] of pts) {
      drawStar(g, x + w * px, y + h * py, h * 0.058, h * 0.024, '#FFDE00');
    }
  } else if (code === 'TPE') {
    g.fillStyle = '#FE0000';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#000095';
    g.fillRect(x, y, w * 0.5, h * 0.5);
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(x + w * 0.25, y + h * 0.25, h * 0.14, 0, Math.PI * 2);
    g.fill();
  } else if (code === 'IND') {
    g.fillStyle = '#FF9933';
    g.fillRect(x, y, w, h / 3);
    g.fillStyle = '#FFFFFF';
    g.fillRect(x, y + h / 3, w, h / 3);
    g.fillStyle = '#138808';
    g.fillRect(x, y + (h * 2) / 3, w, h / 3);
    g.strokeStyle = '#000080';
    g.lineWidth = Math.max(1.5, h * 0.035);
    g.beginPath();
    g.arc(x + w * 0.5, y + h * 0.5, h * 0.12, 0, Math.PI * 2);
    g.stroke();
  } else if (code === 'DEN') {
    g.fillStyle = '#C8102E';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#FFFFFF';
    g.fillRect(x + w * 0.29, y, w * 0.13, h);
    g.fillRect(x, y + h * 0.42, w, h * 0.16);
  } else {
    g.fillStyle = '#1E3A8A';
    g.fillRect(x, y, w, h);
    drawStar(g, x + w * 0.5, y + h * 0.5, h * 0.26, h * 0.11, '#FACC15');
  }

  g.restore();
  if (border) {
    // Crisp thin border for scoreboard badges
    g.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    g.lineWidth = Math.max(1, h * 0.045);
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }
}

const flagPatchTexCache = new Map();

export function getFlagPatchTexture(country) {
  const code = String(country || 'VIE').toUpperCase();
  if (flagPatchTexCache.has(code)) return flagPatchTexCache.get(code);

  const W = 128;
  const H = 84;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  // Print edge-to-edge directly as sublimated jersey ink (no white sticker border!)
  drawCountryFlag(g, code, 0, 0, W, H, false);
  // Subtle micro-mesh polyester knit grain so the flag looks printed directly into the jersey fabric
  g.fillStyle = 'rgba(0, 0, 0, 0.11)';
  for (let y = 0; y < H; y += 3) {
    g.fillRect(0, y, W, 1);
  }

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  flagPatchTexCache.set(code, tex);
  return tex;
}
