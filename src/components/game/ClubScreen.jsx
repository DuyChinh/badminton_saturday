import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { FORMATS } from '../../game/physics';
import GameIcon from './GameIcon';
import ClubBracket from './ClubBracket';
import { Avatar, TierBadge } from './Leaderboard';

// Keys match COLORS in the backend's GameClub model
const COLORS = {
  blue: ['#38bdf8', '#1d4ed8', 'Xanh dương'],
  emerald: ['#34d399', '#047857', 'Xanh lá'],
  violet: ['#a78bfa', '#6d28d9', 'Tím'],
  rose: ['#fb7185', '#be123c', 'Đỏ hồng'],
  amber: ['#fbbf24', '#b45309', 'Vàng cam'],
  cyan: ['#22d3ee', '#0e7490', 'Xanh ngọc'],
};
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 16;
const clubLink = (code) => `${window.location.origin}/game?club=${code}`;
const STATUS = { idle: 'Sẵn sàng', queue: 'Đang tìm trận', match: 'Đang thi đấu', spectate: 'Đang xem trận', bot: 'Đang đấu máy', room: 'Trong phòng chờ' };

const Panel = ({ as: Tag = 'section', className = '', ...props }) => (
  <Tag
    className={`rounded-2xl border-2 border-sky-300/70 p-4 sm:p-5 min-w-0 ${className}`}
    style={{ background: 'var(--panel-bg)', boxShadow: 'var(--panel-shadow)' }}
    {...props}
  />
);

function Crest({ name = '', color, size = 56 }) {
  const [from, to] = COLORS[color] || COLORS.blue;
  // Most names start with "CLB": take the letter that tells clubs apart
  const initial = (name.trim().replace(/^(clb|câu lạc bộ)(\s+cầu lông)?\s+(?=\S)/i, '').charAt(0) || '?').toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="shrink-0 flex items-center justify-center font-display font-black text-white"
      style={{
        width: size,
        height: size * 1.12,
        fontSize: size * 0.46,
        background: `linear-gradient(160deg, ${from}, ${to})`,
        clipPath: 'polygon(0 0, 100% 0, 100% 66%, 50% 100%, 0 66%)',
        paddingBottom: size * 0.14,
        textShadow: '0 2px 4px rgba(3,14,42,.55)',
      }}
    >
      {initial}
    </span>
  );
}

function ClubForm({ club, busy, onSubmit, onCancel }) {
  const [form, setForm] = useState({ name: club?.name || '', description: club?.description || '', color: club?.color || 'blue', open: club?.open || false });
  const patch = (p) => setForm((f) => ({ ...f, ...p }));
  return (
    <form
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(form);
      }}
    >
      <div className="flex items-end gap-3">
        <Crest name={form.name} color={form.color} size={48} />
        <div className="flex-1 min-w-0">
          <label htmlFor="club-name" className="block text-sm font-bold text-white mb-1.5">Tên CLB</label>
          <input id="club-name" className="input-field" required minLength={3} maxLength={30} value={form.name} onChange={(e) => patch({ name: e.target.value })} placeholder="VD: CLB Sao Mai" />
        </div>
      </div>
      <div>
        <label htmlFor="club-about" className="block text-sm font-bold text-white mb-1.5">Giới thiệu</label>
        <textarea id="club-about" className="input-field resize-none" rows={2} maxLength={160} value={form.description} onChange={(e) => patch({ description: e.target.value })} placeholder="Giờ hay chơi, ai có thể tham gia…" />
      </div>
      <div role="group" aria-label="Màu CLB" className="flex flex-wrap gap-2.5">
        {Object.entries(COLORS).map(([id, [from, to, label]]) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={form.color === id}
            onClick={() => patch({ color: id })}
            className="w-10 h-10 rounded-full"
            style={{ background: `linear-gradient(160deg, ${from}, ${to})`, boxShadow: form.color === id ? '0 0 0 3px #FDE047' : '0 0 0 2px rgba(255,255,255,.25)' }}
          />
        ))}
      </div>
      <label className="flex items-start gap-2.5 text-sm text-sky-50">
        <input type="checkbox" className="mt-0.5 w-4 h-4" checked={form.open} onChange={(e) => patch({ open: e.target.checked })} />
        <span>Ai cũng vào được, không cần mã mời</span>
      </label>
      <div className="flex gap-2.5">
        {onCancel && <button type="button" onClick={onCancel} className="btn-secondary flex-1 py-2.5">Huỷ</button>}
        <button type="submit" disabled={busy} className="btn-primary flex-1 py-2.5 disabled:opacity-60">{club ? 'Lưu' : 'Tạo CLB'}</button>
      </div>
    </form>
  );
}

export default function ClubScreen({ hasPlayer, isMember, myId, headers, lobby, conn, change, inviteCode, outgoing, onInviteUsed, onOpenGate, onPlayCupMatch, onWatchMatch }) {
  const [list, setList] = useState(null); // { mine, clubs }
  const [club, setClub] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(inviteCode || '');
  const [tab, setTab] = useState('cup');
  const [editing, setEditing] = useState(false);
  const [cupForm, setCupForm] = useState({ name: '', format: 'quick' });
  const [openCup, setOpenCup] = useState(null);
  const loadNo = useRef(0);
  const token = headers?.['X-Game-Guest'];

  const load = useCallback(async () => {
    const no = ++loadNo.current; // an older, slower answer must not replace a newer one
    const opts = token ? { headers: { 'X-Game-Guest': token } } : undefined;
    try {
      const l = (await api.get('/game/clubs', opts)).data;
      const c = l.mine ? (await api.get(`/game/clubs/${l.mine}`, opts)).data.club : null;
      if (no !== loadNo.current) return;
      setList(l);
      setClub(c?.isMember ? c : null);
      setFailed(false);
    } catch {
      if (no === loadNo.current) setFailed(true);
    }
  }, [token]);

  useEffect(() => {
    load();
    return () => {
      loadNo.current++;
    };
  }, [load, myId]);

  // Someone changed my club (or I am back online after missing changes)
  const mine = list?.mine;
  useEffect(() => {
    if (change && change.clubId === String(mine)) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [change]);
  useEffect(() => {
    if (conn === 'on') load();
  }, [conn, load]);

  const run = async (method, path, body, done) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.request({ method, url: `/game/clubs${path}`, data: body, headers });
      await load();
      done?.(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không làm được, thử lại nhé');
      load();
    } finally {
      setBusy(false);
    }
  };

  const online = useMemo(() => new Map((lobby?.players || []).map((p) => [p.userId, p])), [lobby?.players]);
  const live = useMemo(() => new Map((lobby?.liveMatches || []).filter((m) => m.cup).map((m) => [m.cup.matchId, m.id])), [lobby?.liveMatches]);

  const joinByCode = (e) => {
    e.preventDefault();
    if (!hasPlayer) return onOpenGate();
    run('post', '/join', { code }, (r) => {
      toast.success(`Chào mừng bạn đến ${r.name}!`);
      onInviteUsed?.();
    });
  };

  const share = async () => {
    const text = `Vào ${club.name} trong Đấu cầu 3D nhé! Mã mời: ${club.code}`;
    const url = clubLink(club.code);
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ title: club.name, text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        toast.success('Đã chép link mời');
      }
    } catch {
      /* share sheet closed */
    }
  };

  if (failed && !list) {
    return (
      <Panel className="text-center py-10">
        <p className="font-bold text-white m-0">Không tải được CLB</p>
        <button type="button" onClick={load} className="btn-secondary mt-4 px-6 py-2.5">Thử lại</button>
      </Panel>
    );
  }
  if (!list) return <Panel className="text-center py-10 font-bold text-sky-100">Đang tải CLB…</Panel>;

  // ---------------------------------------------------------------- no club yet
  if (!club) {
    return (
      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <div className="flex flex-col gap-5 min-w-0">
          <Panel as="form" onSubmit={joinByCode}>
            <label htmlFor="club-code" className="block font-display text-lg font-black text-white mb-2">Có mã mời?</label>
            <div className="flex gap-2.5">
              <input id="club-code" className="input-field flex-1 min-w-0 font-mono uppercase tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} required placeholder="6 KÝ TỰ" autoComplete="off" />
              <button type="submit" disabled={busy} className="btn-primary px-5 shrink-0 disabled:opacity-60">Vào CLB</button>
            </div>
          </Panel>
          <Panel>
            <h2 className="font-display text-lg font-black text-white m-0 mb-3">Tạo CLB của bạn</h2>
            {isMember ? (
              <ClubForm busy={busy} onSubmit={(f) => run('post', '', f, () => { toast.success('Đã tạo CLB. Gửi mã mời cho bạn bè nhé!'); setTab('people'); })} />
            ) : (
              <>
                <p className="text-sm text-sky-100 m-0 mb-4">Cần đăng nhập tài khoản để tạo CLB. Chơi bằng tên khách vẫn vào CLB và thi đấu được.</p>
                <Link to="/login" className="btn-secondary px-5 py-2.5">Đăng nhập</Link>
              </>
            )}
          </Panel>
        </div>
        <Panel>
          <h2 className="font-display text-lg font-black text-white m-0 mb-3">Các CLB</h2>
          {list.clubs.length === 0 && <p className="text-sm text-sky-100 m-0 py-6 text-center">Chưa có CLB nào. Hãy tạo CLB đầu tiên!</p>}
          <ul className="flex flex-col gap-2.5 list-none p-0 m-0">
            {list.clubs.map((c) => (
              <li key={c.id} className="flex items-center gap-3 rounded-xl bg-[#051F5C]/55 border border-white/15 p-3 min-w-0">
                <Crest name={c.name} color={c.color} size={40} />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-white break-words">{c.name}</div>
                  <div className="text-xs text-sky-100/85 break-words">{c.members} người{c.description && ` · ${c.description}`}</div>
                </div>
                {c.open ? (
                  <button type="button" disabled={busy} onClick={() => (hasPlayer ? run('post', '/join', { clubId: c.id }, (r) => toast.success(`Chào mừng bạn đến ${r.name}!`)) : onOpenGate())} className="btn-secondary px-4 py-2 text-sm shrink-0">Vào</button>
                ) : (
                  <span className="text-xs font-bold text-sky-200 shrink-0"><GameIcon name="lock" /> Cần mã</span>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    );
  }

  // ---------------------------------------------------------------- my club
  const base = `/${club.id}`;
  const cup = club.cups.find((c) => c.status !== 'done');
  const past = club.cups.filter((c) => c.status === 'done');
  const entered = !!cup?.players.some((p) => p.id === myId);
  const myMatch = cup?.status === 'playing' && cup.matches.find((m) => !m.winner && m.a && m.b && (m.a === myId || m.b === myId));
  const waiting = cup?.status === 'playing' && !myMatch && cup.matches.find((m) => !m.winner && (m.a === myId || m.b === myId));
  const opponent = myMatch && cup.players.find((p) => p.id === (myMatch.a === myId ? myMatch.b : myMatch.a));
  const opponentState = opponent && online.get(opponent.id);
  const nameIn = (c, id) => c.players.find((p) => p.id === id)?.name || 'Người chơi';

  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div className="flex items-start gap-3.5 flex-1 min-w-0">
            <Crest name={club.name} color={club.color} />
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-black text-white m-0 leading-tight break-words">{club.name}</h2>
              {club.description && <p className="text-sm text-sky-100 m-0 mt-1 break-words">{club.description}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-xl bg-[#051F5C]/60 border border-white/20 px-3 py-2 text-xs font-bold text-sky-100">
              Mã mời <span className="font-mono text-base font-black text-white tracking-widest select-all ml-1">{club.code}</span>
            </span>
            <button type="button" onClick={share} className="btn-primary px-4 py-2 text-sm"><GameIcon name="link" /> Mời bạn</button>
            {club.isOwner && !editing && <button type="button" onClick={() => setEditing(true)} className="btn-secondary px-4 py-2 text-sm">Sửa</button>}
          </div>
        </div>
        {editing && (
          <div className="mt-5 pt-5 border-t border-white/20 max-w-xl">
            <ClubForm club={club} busy={busy} onCancel={() => setEditing(false)} onSubmit={(f) => run('put', base, f, () => setEditing(false))} />
            <button
              type="button"
              disabled={busy}
              onClick={() => window.confirm(`Giải tán ${club.name}? Toàn bộ thành viên và giải đấu sẽ bị xoá, không khôi phục được.`) && run('delete', base, undefined, () => setEditing(false))}
              className="mt-4 text-sm font-bold text-rose-200 underline"
            >
              Giải tán CLB
            </button>
          </div>
        )}
      </Panel>

      <div role="tablist" aria-label="Nội dung CLB" className="grid grid-cols-2 gap-2 sm:max-w-md">
        {[['cup', 'Giải đấu', 'trophy'], ['people', `Thành viên (${club.people.length})`, 'users']].map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`${tab === id ? 'btn-primary' : 'btn-secondary'} py-2.5 px-3 text-sm`}>
            <GameIcon name={icon} /> {label}
          </button>
        ))}
      </div>

      {tab === 'people' && (
        <Panel>
          <ul className="grid md:grid-cols-2 gap-2.5 list-none p-0 m-0">
            {club.people.map((p) => {
              const on = online.get(p.id);
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-xl bg-[#051F5C]/55 border border-white/15 p-2.5 min-w-0">
                  <Avatar src={p.avatarUrl} name={p.name} size={38} />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm text-white break-words">
                      {p.name} {p.id === club.owner && <span className="text-amber-300" title="Chủ CLB"><GameIcon name="crown" /></span>}
                      {p.id === myId && <span className="text-xs text-sky-200"> (bạn)</span>}
                    </div>
                    <div className={`text-xs font-semibold ${on ? 'text-emerald-300' : 'text-sky-100/70'}`}>{on ? STATUS[on.status] || 'Online' : 'Offline'}</div>
                  </div>
                  <TierBadge rating={p.rating} small />
                  {club.isOwner && p.id !== club.owner && (
                    <button type="button" disabled={busy} aria-label={`Mời ${p.name} ra khỏi CLB`} title="Mời ra khỏi CLB" onClick={() => window.confirm(`Mời ${p.name} ra khỏi CLB?`) && run('delete', `${base}/members/${p.id}`)} className="w-9 h-9 rounded-lg text-rose-200 hover:bg-white/10 shrink-0">
                      <GameIcon name="close" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!club.isOwner && (
            <button type="button" disabled={busy} onClick={() => window.confirm(`Rời ${club.name}?`) && run('post', `${base}/leave`)} className="mt-4 text-sm font-bold text-rose-200 underline">Rời CLB</button>
          )}
        </Panel>
      )}

      {tab === 'cup' && (
        <>
          {!cup && club.isOwner && (
            <Panel
              as="form"
              onSubmit={(e) => {
                e.preventDefault();
                run('post', `${base}/cups`, cupForm, () => {
                  setCupForm((f) => ({ ...f, name: '' }));
                  toast.success('Đã mở đăng ký giải');
                });
              }}
            >
              <h3 className="font-display text-lg font-black text-white m-0">Tổ chức giải mới</h3>
              <p className="text-sm text-sky-100 m-0 mt-1 mb-4">Đánh đơn, loại trực tiếp, {MIN_PLAYERS}–{MAX_PLAYERS} người. Thành viên đăng ký, bạn bấm bốc thăm, tỉ số tự lưu sau mỗi trận online.</p>
              <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
                <div>
                  <label htmlFor="cup-name" className="block text-sm font-bold text-white mb-1.5">Tên giải</label>
                  <input id="cup-name" className="input-field" required minLength={3} maxLength={40} value={cupForm.name} onChange={(e) => setCupForm((f) => ({ ...f, name: e.target.value }))} placeholder="VD: Cúp tháng Giêng" />
                </div>
                <div>
                  <label htmlFor="cup-format" className="block text-sm font-bold text-white mb-1.5">Mỗi trận</label>
                  <select id="cup-format" className="input-field" value={cupForm.format} onChange={(e) => setCupForm((f) => ({ ...f, format: e.target.value }))}>
                    {Object.values(FORMATS).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                </div>
                <button type="submit" disabled={busy} className="btn-primary px-6 py-3 disabled:opacity-60">Mở đăng ký</button>
              </div>
            </Panel>
          )}
          {!cup && !club.isOwner && past.length === 0 && <Panel className="text-center py-8 text-sm text-sky-100">CLB chưa có giải nào. Khi chủ CLB mở giải, bạn đăng ký ở đây.</Panel>}

          {cup && (
            <Panel>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-black text-white m-0 break-words"><GameIcon name="trophy" className="text-amber-300" /> {cup.name}</h3>
                  <p className="text-sm text-sky-100 m-0 mt-1">{FORMATS[cup.format]?.label} · {cup.status === 'open' ? `đang nhận đăng ký ${cup.players.length}/${MAX_PLAYERS}` : 'đang thi đấu'}</p>
                </div>
                {club.isOwner && (
                  <button type="button" disabled={busy} onClick={() => window.confirm(`Huỷ giải ${cup.name}? Kết quả của giải sẽ bị xoá.`) && run('delete', `${base}/cups/${cup.id}`)} className="text-sm font-bold text-rose-200 underline">Huỷ giải</button>
                )}
              </div>

              {cup.status === 'open' ? (
                <>
                  <ul className="flex flex-wrap gap-2 list-none p-0 m-0 my-4">
                    {cup.players.length === 0 && <li className="text-sm text-sky-100">Chưa có ai đăng ký.</li>}
                    {cup.players.map((p) => (
                      <li key={p.id} className="flex items-center gap-2 rounded-full bg-[#051F5C]/60 border border-white/20 pl-1 pr-3 py-1 text-sm font-bold text-white">
                        <Avatar src={p.avatarUrl} name={p.name} size={26} /> {p.name}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" disabled={busy || (!entered && cup.players.length >= MAX_PLAYERS)} onClick={() => run('post', `${base}/cups/${cup.id}/entry`, { join: !entered })} className={`${entered ? 'btn-secondary' : 'btn-primary'} px-6 py-2.5 disabled:opacity-60`}>
                      {entered ? 'Rút đăng ký' : 'Đăng ký thi đấu'}
                    </button>
                    {club.isOwner && (
                      <button
                        type="button"
                        disabled={busy || cup.players.length < MIN_PLAYERS}
                        title={cup.players.length < MIN_PLAYERS ? `Cần ít nhất ${MIN_PLAYERS} người` : undefined}
                        onClick={() => window.confirm(`Chốt ${cup.players.length} người và bốc thăm? Sau đó không ai đăng ký thêm được.`) && run('post', `${base}/cups/${cup.id}/start`)}
                        className={`${entered ? 'btn-primary' : 'btn-secondary'} px-6 py-2.5 disabled:opacity-50`}
                      >
                        <GameIcon name="dice" /> Bốc thăm & bắt đầu
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {myMatch && (
                    <div className="my-4 rounded-xl border-2 border-amber-300 bg-amber-400/15 p-3.5 flex flex-wrap items-center gap-3">
                      <Avatar src={opponent?.avatarUrl} name={opponent?.name} size={42} />
                      <div className="flex-1 min-w-[150px]">
                        <div className="font-bold text-white break-words">Trận của bạn: gặp {opponent?.name}</div>
                        <div className={`text-xs font-semibold ${opponentState ? 'text-emerald-300' : 'text-sky-100'}`}>{opponentState ? STATUS[opponentState.status] || 'Online' : 'Đối thủ chưa online, hãy nhắn họ vào game'}</div>
                      </div>
                      <button type="button" disabled={conn !== 'on' || !opponentState || !!outgoing} onClick={() => onPlayCupMatch(cup.id, myMatch.id)} className="btn-primary px-6 py-2.5 disabled:opacity-50">
                        <GameIcon name="swords" /> {outgoing ? 'Đang chờ…' : 'Vào trận'}
                      </button>
                    </div>
                  )}
                  {waiting && <p className="my-4 text-sm font-bold text-amber-200">Bạn đã vào vòng sau, chờ đối thủ từ nhánh bên cạnh.</p>}
                  <ClubBracket cup={cup} myId={myId} live={live} canDecide={club.isOwner && !busy} onWatch={onWatchMatch} onDecide={(m, winner) => window.confirm(`Xử ${nameIn(cup, winner)} thắng trận này (đối thủ bỏ cuộc)?`) && run('post', `${base}/cups/${cup.id}/walkover`, { matchId: m.id, winner })} />
                </>
              )}
            </Panel>
          )}

          {past.length > 0 && (
            <Panel>
              <h3 className="font-display text-lg font-black text-white m-0 mb-3">Các giải đã xong</h3>
              <ul className="flex flex-col gap-2.5 list-none p-0 m-0">
                {past.map((c) => (
                  <li key={c.id} className="rounded-xl bg-[#051F5C]/55 border border-white/15 min-w-0">
                    <button type="button" aria-expanded={openCup === c.id} onClick={() => setOpenCup(openCup === c.id ? null : c.id)} className="w-full flex items-center gap-3 p-3 text-left">
                      <span className="text-2xl text-amber-300"><GameIcon name="trophy" /></span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold text-white break-words">{c.name}</span>
                        <span className="block text-xs text-sky-100 break-words">Vô địch: <b className="text-amber-200">{nameIn(c, c.champion)}</b> · {c.players.length} người · {new Date(c.finishedAt || c.createdAt).toLocaleDateString('vi-VN')}</span>
                      </span>
                      <span className="text-xs font-bold text-sky-200 shrink-0">{openCup === c.id ? 'Thu gọn' : 'Xem nhánh'}</span>
                    </button>
                    {openCup === c.id && (
                      <div className="px-3 pb-3">
                        <ClubBracket cup={c} myId={myId} live={live} />
                        {club.isOwner && <button type="button" disabled={busy} onClick={() => window.confirm(`Xoá giải ${c.name}?`) && run('delete', `${base}/cups/${c.id}`)} className="mt-3 text-sm font-bold text-rose-200 underline">Xoá giải này</button>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
