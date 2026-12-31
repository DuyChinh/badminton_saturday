import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

// Shown when someone who is not signed in tries to play: log in (recommended) or just pick a name.
// With `rename`, it only lets a guest change their name.
export default function IdentityGate({ rename, initialName = '', onSubmit, onClose }) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    const clean = name.replace(/\s+/g, ' ').trim();
    if (clean.length < 2) return setError('Tên cần ít nhất 2 ký tự');
    if (clean.length > 20) return setError('Tên tối đa 20 ký tự');
    setBusy(true);
    setError('');
    try {
      await onSubmit(clean);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-overlay game-skin" style={{ zIndex: 130 }} onClick={onClose}>
      <div className={`modal-content max-w-md w-full ${rename ? '' : 'gate-modal'}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {!rename && (
          <>
            <div className="text-[11px] font-extrabold tracking-[0.2em] text-primary">VÀO SÂN</div>
            <h3 className="font-display text-2xl font-extrabold text-main mt-0.5">Bạn muốn chơi bằng cách nào?</h3>

            <div className="mt-4 rounded-2xl border border-primary/40 bg-primary/10 p-4">
              <div className="flex items-center justify-between">
                <span className="font-bold text-main">Đăng nhập thành viên</span>
                <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-extrabold text-inverse">KHUYÊN DÙNG</span>
              </div>
              <p className="text-sm text-muted mt-1 mb-3">Thành tích gắn với tài khoản CLB, giữ được khi đổi máy hay xoá trình duyệt.</p>
              <Link to="/login" onClick={onClose} className="btn-primary w-full">
                Đăng nhập
              </Link>
            </div>

            <div className="gate-or my-4 flex items-center gap-3 text-[11px] font-bold tracking-widest text-muted">
              <span className="h-px flex-1 bg-border-color" /> HOẶC <span className="h-px flex-1 bg-border-color" />
            </div>
          </>
        )}

        <form onSubmit={submit}>
          <label className="block text-sm font-bold text-main mb-1.5">{rename ? 'Đổi tên hiển thị' : 'Đặt tên để chơi ngay'}</label>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            placeholder="Tên của bạn, ví dụ: Minh Smash"
            className="w-full h-12 px-4 rounded-xl bg-surface border border-border-color text-main focus:outline-none focus:border-primary"
          />
          {error && <div className="mt-2 text-sm text-danger">{error}</div>}
          {!rename && (
            <p className="mt-2 text-xs text-muted leading-relaxed">
              Kết quả, hạng và xu được lưu theo tên của bạn (kèm nhãn “Khách”). Nhập lại đúng tên đó trên máy khác sẽ tự vào lại cùng 1 hồ sơ.
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 cursor-pointer">
              Để sau
            </button>
            <button type="submit" disabled={busy} className={`${rename ? 'btn-primary' : 'btn-secondary'} flex-1 cursor-pointer disabled:opacity-60`}>
              {busy ? 'Đang lưu…' : rename ? 'Lưu tên' : 'Chơi ngay'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
