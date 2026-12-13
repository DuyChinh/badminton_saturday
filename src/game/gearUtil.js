// Helpers shared by the shop preview and the versus screen.
export const SLOTS = ['racket', 'shoes', 'shirt', 'shorts'];

// slot -> item id map  =>  colours and brand marks the 3D athlete wears.
export function lookOf(ids, catalog) {
  if (!ids || !catalog) return null;
  const it = (slot) => catalog.get(ids[slot]);
  return {
    shirt: it('shirt')?.look?.color,
    shirtAccent: it('shirt')?.look?.accent,
    shirtBrand: it('shirt')?.brand,
    shorts: it('shorts')?.look?.color,
    shoes: it('shoes')?.look?.color,
    shoeAccent: it('shoes')?.look?.accent,
    racket: it('racket')?.look?.color,
    racketAccent: it('racket')?.look?.accent,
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
