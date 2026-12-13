import api from '../api/axios';

// A visitor without a club account plays under a name; the server stores their results
// like a member's and gives back a game-only token that we keep in this browser.
const KEY = 'game_guest';

export function getGuest() {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) || 'null');
    return g?.token && g?.name && g?.id ? g : null;
  } catch {
    return null;
  }
}

export function clearGuest() {
  localStorage.removeItem(KEY);
}

// Creates the guest, resumes an existing guest with the same name, or renames the current one.
// Throws an Error with a Vietnamese message.
export async function registerGuest(name, { fresh = false } = {}) {
  const old = fresh ? null : getGuest();
  try {
    const res = await api.post('/game/guest', { name }, old ? { headers: { 'X-Game-Guest': old.token } } : undefined);
    const g = { token: res.data.token, id: res.data.guest.id, name: res.data.guest.name, resumed: !!res.data.resumed };
    localStorage.setItem(KEY, JSON.stringify({ token: g.token, id: g.id, name: g.name }));
    return g;
  } catch (err) {
    throw new Error(err.response?.data?.message || 'Không tạo được hồ sơ, thử lại nhé');
  }
}

// Extra headers for game API calls made as a guest (members are covered by the normal login header).
export const guestHeaders = (guest) => (guest ? { 'X-Game-Guest': guest.token } : undefined);
