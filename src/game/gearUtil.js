// Helpers shared by the shop preview and the versus screen.
export const SLOTS = ['racket', 'shoes', 'shirt', 'shorts'];

// slot -> item id map  =>  colours, kit textures, and brand marks the 3D athlete wears.
export function lookOf(ids, catalog) {
  if (!ids || !catalog) return null;
  const it = (slot) => catalog.get(ids[slot]);
  const shirt = it('shirt');
  const shorts = it('shorts');
  const shoes = it('shoes');
  const racket = it('racket');
  return {
    shirt: shirt?.look?.color,
    shirtAccent: shirt?.look?.accent,
    shirtAccent2: shirt?.look?.accent2,
    shirtBrand: shirt?.brand,
    shirtPattern: shirt?.look?.pattern,
    shirtKit: shirt?.look?.kit,
    shorts: shorts?.look?.color,
    shortsAccent: shorts?.look?.accent,
    shortsBrand: shorts?.brand,
    shortsPattern: shorts?.look?.pattern,
    shortsIsStarter: !shorts || shorts.id === 'basic-shorts',
    shoes: shoes?.look?.color,
    shoeAccent: shoes?.look?.accent,
    shoesIsStarter: !shoes || shoes.id === 'basic-shoes',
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
