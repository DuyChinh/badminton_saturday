import { Link } from 'react-router-dom';

const NotFoundPage = () => (
  <div className="glass-card max-w-lg mx-auto my-8 sm:my-16 px-6 py-12 text-center animate-slide-up">
    <p className="font-display text-[72px] leading-none font-extrabold grad-text m-0">404</p>
    <h1 className="mt-4 text-2xl font-bold text-main">Cầu ra ngoài sân rồi!</h1>
    <p className="mt-2 text-[15px] text-muted">Trang này không tồn tại hoặc đã được chuyển đi.</p>
    <div className="mt-7 flex flex-col sm:flex-row justify-center gap-3">
      <Link to="/" className="btn-primary px-6 py-3">Về trang chủ</Link>
      <Link to="/game" className="btn-secondary px-6 py-3">Vào game Đấu cầu</Link>
    </div>
  </div>
);

export default NotFoundPage;
