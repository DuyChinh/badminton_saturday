// Helpers shared by the shop preview, versus screen, and match renderer.
export const SLOTS = ['racket', 'shoes', 'shirt', 'shorts'];

function hexToRgb(hex) {
  let h = String(hex || '#FFFFFF').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function colorDistance(hexA, hexB) {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) * 0.55;
}

// Pick a non-clashing shirt + matching kit for Bot matches (Home player keeps their chosen shirt).
export function pickContrastingBotGear(playerIds, catalog, seed = 1) {
  if (!catalog) return null;
  const myShirt = catalog.get(playerIds?.shirt);
  const myColor = myShirt?.look?.color || '#F8FAFC';
  const shirts = [];
  for (const it of catalog.values()) {
    if (it.type === 'shirt' && it.id !== playerIds?.shirt) shirts.push(it);
  }
  const contrasting = shirts.filter((s) => colorDistance(myColor, s.look?.color) >= 145);
  const pool = contrasting.length ? contrasting : shirts;
  if (!pool.length) return null;
  const chosen = pool[Math.abs(Math.floor(seed)) % pool.length];
  return {
    racket: 'basic-racket',
    shoes: 'basic-shoes',
    shirt: chosen.id,
    shorts: 'basic-shorts',
  };
}

// slot -> item id map  =>  colours, kit textures, and brand marks the 3D athlete wears.
export function lookOf(ids, catalog) {
  if (!ids || !catalog) return null;
  const it = (slot) => catalog.get(ids[slot]);
  const shirt = it('shirt');
  const shorts = it('shorts');
  const shoes = it('shoes');
  const racket = it('racket');
  return {
    shirtId: shirt?.id,
    shirt: shirt?.look?.color,
    shirtAccent: shirt?.look?.accent,
    shirtAccent2: shirt?.look?.accent2,
    shirtBrand: shirt?.brand,
    shirtPattern: shirt?.look?.pattern,
    shirtKit: shirt?.look?.kit,
    shirtIsStarter: !shirt || shirt.id === 'basic-shirt',
    shortsId: shorts?.id,
    shorts: shorts?.look?.color,
    shortsAccent: shorts?.look?.accent,
    shortsBrand: shorts?.brand,
    shortsPattern: shorts?.look?.pattern,
    shortsIsStarter: !shorts || shorts.id === 'basic-shorts',
    shoes: shoes?.look?.color,
    shoeAccent: shoes?.look?.accent,
    shoesIsStarter: !shoes || shoes.id === 'basic-shoes',
    racketId: racket?.id,
    racket: racket?.look?.color,
    racketAccent: racket?.look?.accent,
    racketBrand: racket?.brand,
  };
}

// Summed stat bonuses of a worn set, capped like the server does.
export function statsOf(ids, catalog, caps) {
  const total = { power: 0, control: 0, speed: 0, endurance: 0 };
  if (!ids || !catalog) return total;
  for (const slot of SLOTS) {
    for (const [k, v] of Object.entries(catalog.get(ids[slot])?.stats || {})) total[k] = (total[k] || 0) + v;
  }
  for (const k of Object.keys(total)) total[k] = Math.min(caps?.[k] ?? Infinity, total[k]);
  return total;
}
