import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../api/axios';
import { formatCurrency, formatDate } from '../utils/formatters';
import LuckyWheel from '../components/LuckyWheel';
import CardFlipGame from '../components/CardFlipGame';
import MysteryBoxGame from '../components/MysteryBoxGame';
import PrizePopup from '../components/PrizePopup';
import toast from 'react-hot-toast';

const CopyIcon = ({ className = 'w-4 h-4' }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <rect x="9" y="9" width="11" height="11" rx="2" strokeWidth={1.8} />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M5 15V6a2 2 0 012-2h8" />
  </svg>
);

const BackLink = () => (
  <Link to="/" className="inline-flex items-center gap-1.5 py-1 text-xs sm:text-sm font-medium text-muted hover:text-main transition-colors mb-1">
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
    Quay lại danh sách
  </Link>
);

const CONFETTI_COLORS = ['#34D399', '#5EEAD4', '#A78BFA', '#FFB45E', '#E8C14A', '#FFFFFF'];

const GAME_TABS = [
  { id: 'wheel', label: 'Vòng quay', icon: '🎡' },
  { id: 'cards', label: '5 Lá bài', icon: '🃏' },
  { id: 'boxes', label: '5 Hộp quà', icon: '🎁' },
];

const GAME_CATALOG = {
  wheel: {
    id: 'wheel',
    name: 'Vòng quay may mắn',
    actionText: 'Quay để thử vận may',
    spinningText: 'Đang quay…',
    bubbleText: 'Hãy tham gia vòng quay may mắn để test nhân phẩm, biết đâu gỡ lại được tiền cước! 🤪🏸',
  },
  cards: {
    id: 'cards',
    name: 'Lật 5 thẻ bài may mắn',
    actionText: 'Lật thẻ thử vận may',
    spinningText: 'Đang mở thẻ…',
    bubbleText: 'Chọn 1 trong 5 lá bài may mắn để test nhân phẩm, biết đâu gỡ lại được tiền cước! 🃏🏸',
  },
  boxes: {
    id: 'boxes',
    name: '5 Hộp quà bí ẩn',
    actionText: 'Mở hộp thử vận may',
    spinningText: 'Đang mở hộp…',
    bubbleText: 'Mở 1 trong 5 hộp quà may mắn để test nhân phẩm, biết đâu gỡ lại được tiền cước! 🎁🏸',
  },
};

const PaymentPage = () => {
  const { memberId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [imgLoaded, setImgLoaded] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [countdown, setCountdown] = useState(15);
  const [spinning, setSpinning] = useState(false);
  const [pendingPrize, setPendingPrize] = useState(null);
  const [spinId, setSpinId] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [selectedGame, setSelectedGame] = useState(null);
  const pendingSpin = useRef(null);
  const [popup, setPopup] = useState(null);
  const [showOdds, setShowOdds] = useState(false);

  // Fixed per mount so the pieces do not reshuffle on every re-render
  const confetti = useMemo(
    () =>
      Array.from({ length: 26 }, (_, i) => ({
        id: i,
        left: `${Math.round(Math.random() * 94 + 2)}%`,
        width: [6, 8, 10][i % 3],
        height: [10, 14, 6][i % 3],
        background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        borderRadius: i % 2 ? '50%' : '2px',
        animationDelay: `${(Math.random() * 3).toFixed(2)}s`,
        animationDuration: `${(Math.random() * 1.6 + 2.6).toFixed(2)}s`,
      })),
    []
  );

  useEffect(() => {
    setLoading(true);
    setError('');
    setData(null);
    setImgLoaded(false);
    setPaymentSuccess(false);
    setCountdown(15);
    setSpinning(false);
    setSpinId(0);
    setSelectedGame(null);
    setPendingPrize(null);
    setPopup(null);
    pendingSpin.current = null;
    fetchQR();
  }, [memberId]);

  useEffect(() => {
    if (!memberId || loading || error || paymentSuccess || !data) return;

    const intervalId = setInterval(async () => {
      try {
        const res = await api.get(`/members/${memberId}`);
        const currentMember = res.data.data;
        if (currentMember.paymentStatus === 'paid') {
          clearInterval(intervalId);
          setPaymentSuccess(true);
        }
      } catch (err) {
        console.error('Polling error:', err);
      }
    }, 3000);

    return () => clearInterval(intervalId);
  }, [memberId, loading, error, paymentSuccess, data]);

  useEffect(() => {
    let timer;
    if (paymentSuccess && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    } else if (paymentSuccess && countdown <= 0) {
      navigate('/');
    }
    return () => clearInterval(timer);
  }, [paymentSuccess, countdown, navigate]);

  const fetchQR = async () => {
    try {
      const res = await api.get(`/payments/qr/${memberId}`);
      setData(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Không thể tải thông tin thanh toán');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text, label) => {
    navigator.clipboard.writeText(text);
    toast.success(`Đã copy ${label}`);
  };

  const handleSpin = async () => {
    if (spinning) return;
    setPendingPrize(null);
    setSpinning(true);
    const currentGameType = selectedGame || data?.lucky?.gameType || 'wheel';
    try {
      const res = await api.post(`/payments/lucky-spin/${memberId}`, {
        gameType: currentGameType,
      });
      if (res.data.data.outOfTurns) {
        setSpinning(false);
        setPopup({
          isLimitReached: true,
          maxSpins: res.data.data.maxSpins || data?.lucky?.maxSpins || 1,
        });
        return;
      }
      if (res.data.data.amountTooHigh) {
        setSpinning(false);
        setPopup({
          isAmountTooHigh: true
        });
        return;
      }
      pendingSpin.current = res.data.data;
      setPendingPrize(res.data.data.prizeId);
      setSpinId((prev) => prev + 1);
    } catch (err) {
      setSpinning(false);
      setPendingPrize(null);
      toast.error(err.response?.data?.message || 'Chưa quay được, thử lại nhé');
    }
  };

  // Fired by the game once animation finishes
  const handleSpinEnd = () => {
    const payload = pendingSpin.current;
    pendingSpin.current = null;
    setSpinning(false);
    if (!payload) return;
    setPendingPrize(payload.prizeId);

    const amountChanged = payload.member.amountDue !== data?.member?.amountDue;
    if (amountChanged || payload.discount > 0) setImgLoaded(false); // the QR encodes the amount
    setData((prev) => ({
      ...prev,
      member: { ...prev.member, amountDue: payload.member.amountDue },
      payment: payload.payment,
      lucky: {
        ...prev.lucky,
        spun: (payload.spinCount ?? ((prev.lucky?.spinCount || 0) + 1)) >= (payload.maxSpins || prev.lucky?.maxSpins || 1),
        spinCount: payload.spinCount ?? ((prev.lucky?.spinCount || 0) + 1),
        maxSpins: payload.maxSpins || prev.lucky?.maxSpins || 1,
        remainingSpins: payload.remainingSpins ?? Math.max(0, (payload.maxSpins || 1) - (payload.spinCount || 1)),
        cancelled: false,
        gameType: payload.gameType || prev.lucky?.gameType || 'wheel',
        prizes: payload.prizes || prev.lucky?.prizes,
        result: {
          prizeId: payload.prizeId,
          discount: payload.totalDiscount ?? payload.discount,
          lastDiscount: payload.discount,
          originalAmountDue: payload.originalAmountDue,
        },
      },
    }));

    setPopup({
      id: payload.prizeId,
      label: payload.prizeLabel,
      kind: payload.prizeKind || (payload.prizeId === 'turn1' ? 'turn' : 'cash'),
      discount: payload.discount,
      newAmount: payload.member.amountDue,
      maxSpins: payload.maxSpins || data?.lucky?.maxSpins || 1,
    });
  };

  const handleCancelLucky = async () => {
    setCancelling(true);
    try {
      const res = await api.post(`/payments/lucky-cancel/${memberId}`);
      if (res.data.data.member.amountDue !== data?.member?.amountDue) setImgLoaded(false);
      setPendingPrize(null);
      setData((prev) => ({
        ...prev,
        member: { ...prev.member, amountDue: res.data.data.member.amountDue },
        payment: res.data.data.payment,
        // The turn stays used up — only the money goes back.
        lucky: { ...prev.lucky, prizes: res.data.data.prizes || prev.lucky?.prizes, cancelled: true, result: null },
      }));
      toast.success('Đã hoàn lại số tiền ban đầu');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Không hoàn lại được');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="app-narrow">
        <div className="glass-card p-8 text-center min-h-[360px] flex flex-col justify-center">
          <span className="w-12 h-12 border-[3px] border-primary/25 border-t-primary rounded-full animate-spin mx-auto mb-5" />
          <p className="text-muted text-sm m-0">Đang tạo mã thanh toán…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="app-narrow">
        <BackLink />
        <div className="glass-card p-8 text-center animate-fade-in mt-2">
          <span className="w-14 h-14 bg-primary/12 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <h2 className="text-xl font-bold text-main mb-2">{error}</h2>
          <p className="text-muted mb-6 text-sm">Bạn không có khoản nợ nào cần thanh toán lúc này.</p>
          <Link to="/" className="btn-secondary text-sm py-2.5 px-5">
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  if (paymentSuccess) {
    const { member, payment } = data || {};
    return (
      <div className="max-w-[460px] mx-auto w-full relative mt-4">
        <div className="relative overflow-hidden p-7 sm:p-9 pt-10 text-center animate-fade-in rounded-3xl bg-card border border-border-color shadow-2xl">
          
          {/* Decorative Badminton Icons */}
          <img src="/bad_icon01.png" alt="" className="absolute top-6 left-6 w-10 h-10 opacity-30 -rotate-12 pointer-events-none" />
          <img src="/bad_icon02.png" alt="" className="absolute top-10 right-8 w-12 h-12 opacity-30 rotate-45 pointer-events-none" />
          <img src="/bad_icon03.png" alt="" className="absolute bottom-16 left-4 w-14 h-14 opacity-25 rotate-[30deg] pointer-events-none" />
          <img src="/bad_icon04.png" alt="" className="absolute bottom-24 right-4 w-10 h-10 opacity-30 -rotate-[15deg] pointer-events-none" />
          
          {/* Confetti layer - Keep original effect */}
          <div className="confetti-layer" aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 3 }}>
            {confetti.map(({ id, ...style }) => (
              <span key={id} style={style} className="confetti" />
            ))}
          </div>

          {/* Court outline background */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[240px] h-[200px] border border-primary/20 opacity-30 pointer-events-none -mt-6">
            <div className="absolute inset-x-0 border-b border-primary/20 top-1/2"></div>
            <div className="absolute inset-y-0 border-r border-primary/20 left-1/2"></div>
            <div className="absolute inset-4 border border-primary/20"></div>
          </div>

          <div className="relative z-10">
            <span
              className="halo w-[90px] h-[90px] rounded-full flex items-center justify-center mx-auto mb-6 text-on-primary"
              style={{ background: 'var(--primary)' }}
            >
              <svg className="w-11 h-11" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3.5} d="M5 13l4 4L19 7" />
              </svg>
            </span>

            <h2 className="font-display text-[32px] sm:text-[38px] font-extrabold text-main m-0 leading-[1.1]">
              Thanh toán<br />
              <span className="grad-text">thành công!</span>
            </h2>
            
            <p className="text-muted mt-3.5 mb-7 text-[15px]">
              <strong className="text-main font-bold">{member?.name}</strong> đã thanh toán thành công.
            </p>

            <div className="text-left bg-surface/50 border border-border-light rounded-[20px] px-5 py-2 mb-7 relative overflow-hidden z-10">
              {/* Background watermark */}
              <div className="absolute -bottom-8 -right-4 opacity-[0.03] pointer-events-none">
                <svg width="120" height="120" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M14.5 22.5c-.8 0-1.5-.7-1.5-1.5v-4.8l-3.2-3.2c-.3-.3-.4-.7-.3-1.1s.4-.7.8-.8l6.4-1.6c.3-.1.6.0.8.2s.3.6.2.8l-1.6 6.4c-.1.4-.4.6-.8.8s-.8.3-1.1-.3l-3.2-3.2v4.8c0 .8-.7 1.5-1.5 1.5zm-5.7-10.3c-.3 0-.6-.1-.8-.3l-4.8-4.8c-.6-.6-.6-1.5 0-2.1s1.5-.6 2.1 0l4.8 4.8c.6.6.6 1.5 0 2.1-.3.2-.5.3-.8.3zm-3.5-3.5c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5 1.5.7 1.5 1.5-.7 1.5-1.5 1.5z" />
                </svg>
              </div>

              <div className="flex justify-between items-center py-3.5 border-b border-border-light/50">
                <span className="text-muted text-[13.5px]">Số tiền</span>
                <span className="font-extrabold text-primary text-[17px]">{formatCurrency(payment?.amount ?? member?.amountDue ?? 0)}</span>
              </div>
              <div className="flex justify-between items-center py-3.5 border-b border-border-light/50">
                <span className="text-muted text-[13.5px]">Thời gian</span>
                <span className="font-bold text-main text-[13.5px]">{formatDate(new Date())}</span>
              </div>
              <div className="flex justify-between items-center py-3.5">
                <span className="text-muted text-[13.5px]">Nội dung</span>
                <span className="font-mono font-bold text-main text-[12.5px] tracking-tight">{payment?.transferDescription || payment?.description || ''}</span>
              </div>
            </div>

            <p className="text-[15px] text-muted mb-8 leading-relaxed px-4">
              Cảm ơn bạn, chúc bạn một ngày vui vẻ và đầy ý nghĩa.
            </p>

            <Link to="/" className="btn-primary w-full h-[52px] text-[15px] flex items-center justify-center gap-2 relative z-10 shadow-lg shadow-primary/20">
              Về trang chủ ngay
              <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { member, payment, lucky } = data;
  const discount = lucky?.result?.discount ?? 0;
  const isCancelled = Boolean(lucky?.cancelled);
  const maxSpins = lucky?.maxSpins || 1;
  const spinCount = lucky?.spinCount || 0;
  const remainingSpins = lucky?.remainingSpins ?? Math.max(0, maxSpins - spinCount);
  const outOfTurns = remainingSpins <= 0;
  const hasActiveResult = Boolean(lucky?.result && !isCancelled);
  const wonPrize = lucky?.result ? lucky.prizes.find((p) => p.id === lucky.result.prizeId) : null;
  const activePrizeId = pendingPrize || lucky?.result?.prizeId || null;
  const effectiveGameType = selectedGame || lucky?.gameType || 'wheel';
  const gameInfo = GAME_CATALOG[effectiveGameType] || lucky?.gameInfo || GAME_CATALOG.wheel;

  return (
    <div className="w-full animate-slide-up">
      <BackLink />

      {/* Name, status and the wheel share one band so the game can have ample room */}
      <div className="mt-0 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[auto_1fr] xl:grid-cols-[auto_1fr_auto] items-center gap-x-6 xl:gap-x-10 2xl:gap-x-12 gap-y-3">
        <div className="lg:self-start lg:pt-1 shrink-0 min-w-fit">
          <p className="text-xs font-bold tracking-[0.16em] uppercase text-primary m-0 whitespace-nowrap">
            Hóa đơn thanh toán
          </p>
          <h1 className="font-display text-[clamp(1.35rem,2.2vw,1.9rem)] font-extrabold text-main mt-1.5 m-0 lg:whitespace-nowrap">
            {member.name}
          </h1>
          <p className="font-mono text-[13px] text-muted mt-1 m-0 whitespace-nowrap">#{member.memberCode}</p>
          <span className="mt-3 inline-flex items-center gap-2 h-8 px-3 rounded-full bg-warn/12 text-warn text-[12.5px] font-semibold whitespace-nowrap shrink-0">
            <span className="live w-2 h-2 rounded-full bg-warn shrink-0" />
            Đang chờ chuyển khoản
          </span>
        </div>

        {lucky && (
          <div className="flex flex-col items-center gap-2.5 justify-self-center w-full max-w-[880px] shrink-0">
            {/* Game Selector Tabs */}
            <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-surface/90 border border-border-color shadow-sm backdrop-blur-md mb-0.5">
              {GAME_TABS.map((tab) => {
                const isActive = effectiveGameType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (!spinning) setSelectedGame(tab.id);
                    }}
                    disabled={spinning}
                    className={`flex items-center gap-1.5 px-2 min-[390px]:px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-primary text-white shadow-md shadow-primary/25 scale-[1.02]'
                        : 'text-muted hover:text-main hover:bg-white/5'
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    <span className="text-sm">{tab.icon}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative flex justify-center w-full">
              {effectiveGameType === 'cards' ? (
                <CardFlipGame
                  prizes={lucky.prizes}
                  spinning={spinning}
                  spinId={spinId}
                  resultPrizeId={activePrizeId}
                  onSpinEnd={handleSpinEnd}
                  onPlay={handleSpin}
                  disabled={spinning}
                />
              ) : effectiveGameType === 'boxes' ? (
                <MysteryBoxGame
                  prizes={lucky.prizes}
                  spinning={spinning}
                  spinId={spinId}
                  resultPrizeId={activePrizeId}
                  onSpinEnd={handleSpinEnd}
                  onPlay={handleSpin}
                  disabled={spinning}
                />
              ) : (
                <LuckyWheel
                  prizes={lucky.prizes}
                  spinning={spinning}
                  spinId={spinId}
                  resultPrizeId={spinning ? pendingPrize : activePrizeId}
                  onSpinEnd={handleSpinEnd}
                  size="clamp(190px, 20vw, 260px)"
                />
              )}
            </div>

            {/* Action buttons area */}
            {isCancelled ? (
              <div className="flex flex-col items-center gap-1.5 text-center">
                <p className="text-[12.5px] text-muted m-0">
                  Đã hoàn lại số tiền ban đầu
                </p>
                {!outOfTurns ? (
                  <button
                    type="button"
                    onClick={handleSpin}
                    disabled={spinning}
                    className="btn-primary h-9 px-5 text-sm disabled:opacity-60 disabled:cursor-not-allowed shadow-md shadow-primary/20"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 12a8 8 0 11-2.4-5.7M20 4v5h-5" />
                    </svg>
                    {spinning ? gameInfo.spinningText : 'Cay quá, phục thù!'}
                  </button>
                ) : (
                  <span className="text-xs text-muted font-medium">Hết lượt chơi tuần này</span>
                )}
              </div>
            ) : hasActiveResult ? (
              <div className="flex flex-col items-center gap-1.5 text-center">
                <p className={`text-sm font-bold m-0 ${wonPrize?.kind === 'none' ? 'text-muted' : 'text-primary-light'}`}>
                  {wonPrize?.label}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {!outOfTurns && (
                    <button
                      type="button"
                      onClick={handleSpin}
                      disabled={spinning}
                      className="btn-primary h-9 px-5 text-[13.5px] disabled:opacity-60 disabled:cursor-not-allowed shadow-md shadow-primary/20"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 12a8 8 0 11-2.4-5.7M20 4v5h-5" />
                      </svg>
                      {spinning ? gameInfo.spinningText : discount > 0 ? 'Thử vận may tiếp' : 'Cay quá, phục thù!'}
                    </button>
                  )}
                  {discount > 0 && (
                    <button
                      type="button"
                      onClick={handleCancelLucky}
                      disabled={cancelling || spinning}
                      className="h-9 px-4 text-[13px] font-semibold text-white bg-[#ef4444] hover:bg-[#dc2626] rounded-xl shadow-md shadow-red-500/20 transition-all disabled:opacity-60 cursor-pointer flex items-center gap-1.5"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                      {cancelling ? 'Đang hoàn lại…' : 'Chê, không thèm lấy!'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {!outOfTurns ? (
                  <button
                    type="button"
                    onClick={handleSpin}
                    disabled={spinning}
                    className="btn-primary h-11 px-7 text-[14.5px] disabled:opacity-60 disabled:cursor-not-allowed shadow-lg shadow-primary/20"
                  >
                    <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 12a8 8 0 11-2.4-5.7M20 4v5h-5" />
                    </svg>
                    {spinning ? gameInfo.spinningText : gameInfo.actionText}
                  </button>
                ) : (
                  <span className="text-xs text-muted font-medium">Hết lượt chơi tuần này</span>
                )}
                {discount > 0 && (
                  <button
                    type="button"
                    onClick={handleCancelLucky}
                    disabled={cancelling || spinning}
                    className="h-11 px-5 text-[13.5px] font-semibold text-white bg-[#ef4444] hover:bg-[#dc2626] rounded-xl shadow-md shadow-red-500/20 transition-all disabled:opacity-60 cursor-pointer flex items-center gap-1.5"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    {cancelling ? 'Đang hoàn lại…' : 'Chê, không thèm lấy!'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Column 3: Humorous Speech Bubble on Desktop */}
        <div className="hidden xl:flex justify-start items-center">
          <div className="relative bg-surface/80 backdrop-blur-md border border-primary/30 p-3.5 rounded-2xl shadow-xl text-center max-w-[200px]">
            {/* Bubble tail pointing left */}
            <div className="absolute top-1/2 -left-2 -translate-y-1/2 w-4 h-4 bg-surface/90 border-l border-b border-primary/30 rotate-45" />
            <p className="text-[13px] font-medium text-main m-0 leading-relaxed">
              {gameInfo.bubbleText}
            </p>
          </div>
        </div>
      </div>

      {/* The ticket: details on the left, QR on the right */}
      <div className="glow-border mt-4 sm:mt-5 grid lg:grid-cols-[1.1fr_1fr] rounded-3xl overflow-hidden border border-border-color bg-card">
        <div className="p-7 sm:p-9 flex flex-col gap-7">
          <div>
            <p className="text-[13px] text-muted m-0">Số tiền cần thanh toán</p>
            <p className="font-display text-[clamp(2.2rem,5vw,3.4rem)] leading-[1.18] font-extrabold grad-text mt-1 m-0">
              {formatCurrency(member.amountDue)}
            </p>
            {discount > 0 && (
              <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] m-0">
                <span className="text-muted line-through">{formatCurrency(lucky.result.originalAmountDue)}</span>
                <span className="badge-paid inline-flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 12V5a1 1 0 011-1h7l8 8-8 8-8-8z" />
                    <circle cx="8.5" cy="8.5" r="1.2" strokeWidth={2} />
                  </svg>
                  {gameInfo.name || 'Mini-game may mắn'} −{formatCurrency(discount)}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => copyToClipboard(payment.bankAccount, 'số tài khoản')}
              className="flex items-center justify-between gap-4 py-3.5 border-t border-border-color text-left group cursor-pointer"
            >
              <span className="text-sm text-muted shrink-0">Số tài khoản</span>
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono text-base font-semibold text-main truncate">{payment.bankAccount}</span>
                <span className="w-9 h-9 shrink-0 rounded-lg border border-border-color flex items-center justify-center text-muted group-hover:text-primary group-hover:border-primary/40 transition-colors">
                  <CopyIcon className="w-4 h-4" />
                </span>
              </span>
            </button>

            <div className="flex items-center justify-between gap-4 py-4 border-t border-border-color">
              <span className="text-sm text-muted">Ngân hàng</span>
              <span className="text-[15px] font-semibold text-main">{payment.bankName}</span>
            </div>

            <div className="flex items-center justify-between gap-4 py-4 border-y border-border-color">
              <span className="text-sm text-muted shrink-0">Chủ tài khoản</span>
              <span className="text-[15px] font-semibold text-main text-right truncate">{payment.accountName}</span>
            </div>
          </div>

          <div className="rounded-2xl p-5 border border-primary/35 bg-primary/6">
            <p className="text-xs font-bold tracking-[0.12em] uppercase text-primary m-0">Nội dung CK · bắt buộc</p>
            <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <code className="font-mono text-lg font-semibold text-main break-all">{payment.transferDescription}</code>
              <button
                type="button"
                onClick={() => copyToClipboard(payment.transferDescription, 'nội dung CK')}
                className="btn-primary btn-quiet h-11 px-4 py-0 text-sm shrink-0"
              >
                <CopyIcon className="w-4 h-4" />
                Sao chép
              </button>
            </div>
          </div>
        </div>

        {/* Perforated edge, then the code itself */}
        <div className="ticket-cutout relative p-7 sm:p-9 bg-bg-main border-t lg:border-t-0 lg:border-l-2 border-dashed border-border-color flex flex-col items-center justify-center gap-5">
          <p className="text-sm font-semibold text-muted flex items-center gap-2.5 m-0">
            <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <rect x="7" y="2.5" width="10" height="19" rx="2.5" strokeWidth={1.8} />
              <path strokeLinecap="round" strokeWidth={1.8} d="M11 18.5h2" />
            </svg>
            Quét mã bằng app Ngân hàng
          </p>

          <div className="relative bg-white p-5 rounded-3xl shadow-xl">
            {!imgLoaded && <div className="w-[260px] h-[260px] skeleton rounded-xl" />}
            <img
              src={payment.qrUrl}
              alt="Mã QR thanh toán"
              className={`w-[260px] h-[260px] rounded-xl object-contain ${imgLoaded ? 'block' : 'hidden'}`}
              onLoad={() => setImgLoaded(true)}
            />
            {imgLoaded && <span className="scanline" aria-hidden="true" />}
          </div>

          <p className="flex items-center gap-3 px-4 py-3 rounded-xl glass-card text-[13.5px] text-muted m-0">
            <span className="w-4 h-4 shrink-0 rounded-full border-2 border-border-color border-t-primary animate-spin" />
            Đang chờ giao dịch · tự xác nhận sau 3–5 giây
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col sm:flex-row gap-4 px-6 py-5 rounded-2xl border border-warn/30 bg-warn/8">
        <span className="w-10 h-10 shrink-0 rounded-full bg-warn/15 text-warn flex items-center justify-center">
          <svg className="w-[19px] h-[19px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 3l9.5 17h-19z" />
            <path strokeLinecap="round" strokeWidth={1.9} d="M12 10v4M12 17.5v.01" />
          </svg>
        </span>
        <div className="flex flex-col gap-1.5 text-[14.5px] leading-relaxed text-muted">
          <strong className="text-[15px] text-warn">Lưu ý quan trọng</strong>
          <span>
            Sau khi thanh toán xong, vui lòng <strong className="text-main">chờ 3–5 giây</strong> để thông báo thành công
            hiện lên trên màn hình này.
          </span>
          <span>
            Vui lòng <strong className="text-main">KHÔNG</strong> thay đổi nội dung chuyển khoản để hệ thống có thể ghi
            nhận tự động.
          </span>
        </div>
      </div>

      <PrizePopup
        open={Boolean(popup)}
        prize={popup && !popup.isLimitReached && !popup.isAmountTooHigh ? { id: popup.id, label: popup.label, kind: popup.kind } : null}
        discount={popup?.discount ?? 0}
        newAmount={popup?.newAmount ?? 0}
        isLimitReached={popup?.isLimitReached}
        isAmountTooHigh={popup?.isAmountTooHigh}
        maxSpins={popup?.maxSpins || lucky?.maxSpins || 1}
        onClose={() => setPopup(null)}
        onCancel={handleCancelLucky}
      />

      {showOdds && (
        <div className="site-dialog fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in" onClick={() => setShowOdds(false)}>
          <div
            className="relative w-full max-w-[340px] max-h-[90vh] overflow-y-auto p-7 rounded-[28px] text-center animate-scale-up scrollbar-hide"
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              boxShadow: '0 30px 80px rgba(0,0,0,0.5)',
            }}
          >
            <div className="mx-auto w-14 h-14 bg-primary/15 rounded-full flex items-center justify-center mb-4">
              <span className="text-2xl drop-shadow-sm">📊</span>
            </div>
            
            <h3 className="font-display font-extrabold text-[22px] text-main m-0 mb-6">
              Tỉ lệ trúng thưởng
            </h3>
            
            <div className="flex flex-col gap-3.5 text-left">
              {lucky?.prizes.map((p) => {
                const percent = p.eligible && p.odds > 0 ? (p.odds * 100).toFixed(1) : '0.0';
                return (
                  <div key={p.id} className={`flex flex-col pb-3.5 border-b border-border-light last:border-0 last:pb-0 ${!p.eligible ? 'opacity-40 grayscale' : ''}`}>
                    <div className="flex justify-between items-center">
                      <span className="text-[15.5px] font-semibold text-main">{p.label}</span>
                      <span className="text-[16px] font-black text-primary">{percent}%</span>
                    </div>
                    {p.id === 'half' && (
                      <span className="text-[12px] text-warn mt-1 font-medium">
                        * Chỉ xuất hiện nếu Bill ≤ 40.000đ
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <button type="button" onClick={() => setShowOdds(false)} className="btn-primary w-full h-11 mt-7 text-[15px]">
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentPage;
