import { useState, useEffect, useRef } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../api/axios';
import { formatCurrency, formatDate } from '../utils/formatters';
import LuckyWheel from '../components/LuckyWheel';
import CardFlipGame from '../components/CardFlipGame';
import MysteryBoxGame from '../components/MysteryBoxGame';
import PopupSettingsPanel from '../components/PopupSettingsPanel';
import toast from 'react-hot-toast';

const DEMO_PRIZES = [
  { id: 'turn1', label: '+1 Lượt chơi', short: '+1 Lượt', kind: 'turn', value: 1 },
  { id: 'cash1', label: '10.000đ', short: '10K', kind: 'cash', value: 10000 },
  { id: 'cash2', label: '2.000đ', short: '2K', kind: 'cash', value: 2000 },
  { id: 'cash3', label: '15.000đ', short: '15K', kind: 'cash', value: 15000 },
  { id: 'cash4', label: '4.000đ', short: '4K', kind: 'cash', value: 4000 },
  { id: 'cash5', label: '5.000đ', short: '5K', kind: 'cash', value: 5000 },
  { id: 'half', label: 'Giảm 50%', short: '50%', kind: 'percent', value: 50 },
  { id: 'none', label: 'Chúc bạn may mắn lần sau', short: 'Lần sau', kind: 'none', value: 0 }
];

const AdminDashboard = () => {
  const { isAdmin, isScorer, user } = useAuth();
  const [members, setMembers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('members');

  // Game Setting states
  const [gameSetting, setGameSetting] = useState(null);
  const [selectedGameMode, setSelectedGameMode] = useState('auto');
  const [selectedManualGame, setSelectedManualGame] = useState('wheel');
  const [spinsPerWeek, setSpinsPerWeek] = useState(1);
  const [previewGame, setPreviewGame] = useState('wheel');
  const [previewSpinning, setPreviewSpinning] = useState(false);
  const [previewPrize, setPreviewPrize] = useState(null);
  const [previewSpinId, setPreviewSpinId] = useState(0);
  const [savingGameSetting, setSavingGameSetting] = useState(false);

  // Opening Popup Setting states
  const [popupConfig, setPopupConfig] = useState(null);
  const [togglingPopup, setTogglingPopup] = useState(false);

  // Search
  const [memberSearch, setMemberSearch] = useState('');

  // Selection
  const [selectedMembers, setSelectedMembers] = useState([]);

  // Form states
  const [showForm, setShowForm] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formCustomSpins, setFormCustomSpins] = useState('');

  // Bulk update
  const [showBulkForm, setShowBulkForm] = useState(false);
  const [bulkAmount, setBulkAmount] = useState('');

  // Split bill
  const [showSplitForm, setShowSplitForm] = useState(false);
  const [splitTotal, setSplitTotal] = useState('');

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Avatar update
  const fileInputRef = useRef(null);
  const [avatarTarget, setAvatarTarget] = useState(null);

  // Transaction Filters
  const [txSearch, setTxSearch] = useState('');
  const [txMonth, setTxMonth] = useState('');
  const [txYear, setTxYear] = useState(new Date().getFullYear().toString());

  useEffect(() => {
    if (!isAdmin || isScorer || user?.username?.toLowerCase() === 'admin') return;
    fetchMembers();
    fetchGameSetting();
    fetchPopupConfig();
  }, [isAdmin, isScorer, user]);

  useEffect(() => {
    const onPopupUpdated = (e) => {
      if (e.detail) setPopupConfig(e.detail);
    };
    window.addEventListener('badminton:popup-config-updated', onPopupUpdated);
    return () => window.removeEventListener('badminton:popup-config-updated', onPopupUpdated);
  }, []);

  useEffect(() => {
    if (!isAdmin || isScorer || user?.username?.toLowerCase() === 'admin') return;
    fetchTransactions();
  }, [txMonth, txYear, isAdmin, isScorer, user]);

  if (!isAdmin || isScorer || user?.username?.toLowerCase() === 'admin') {
    return <Navigate to="/tournament" replace />;
  }

  const fetchPopupConfig = async () => {
    try {
      const res = await api.get('/popup-config');
      if (res.data?.success) {
        setPopupConfig(res.data.data);
      }
    } catch (error) {
      console.error('Fetch popup config error:', error);
    }
  };

  const handleQuickTogglePopup = async () => {
    if (togglingPopup) return;
    const nextActive = !(popupConfig?.isActive ?? true);
    setTogglingPopup(true);
    try {
      const res = await api.put('/popup-config', { isActive: nextActive });
      if (res.data?.success) {
        setPopupConfig(res.data.data);
        window.dispatchEvent(new CustomEvent('badminton:popup-config-updated', { detail: res.data.data }));
        toast.success(
          nextActive
            ? 'Đã bật popup mở đầu'
            : 'Đã tắt popup mở đầu — sẽ không hiển thị nữa'
        );
      }
    } catch (error) {
      toast.error(
        error.response?.status === 404
          ? 'Backend chưa có API popup-config. Hãy khởi động/deploy lại backend.'
          : error.response?.data?.message || 'Lỗi khi cập nhật trạng thái popup'
      );
    } finally {
      setTogglingPopup(false);
    }
  };

  const fetchGameSetting = async () => {
    try {
      const res = await api.get('/payments/game-setting');
      if (res.data?.success) {
        setGameSetting(res.data.data);
        setSelectedGameMode(res.data.data.mode || 'auto');
        setSelectedManualGame(res.data.data.manualGame || 'wheel');
        setSpinsPerWeek(res.data.data.spinsPerWeek || 1);
        setPreviewGame(res.data.data.activeGame || 'wheel');
      }
    } catch (error) {
      console.error('Fetch game setting error:', error);
    }
  };

  const handleSaveGameSetting = async () => {
    setSavingGameSetting(true);
    try {
      const res = await api.put('/payments/game-setting', {
        mode: selectedGameMode,
        manualGame: selectedManualGame,
        spinsPerWeek: Math.max(1, parseInt(spinsPerWeek) || 1)
      });
      if (res.data?.success) {
        setGameSetting(res.data.data);
        toast.success(`Đã lưu cấu hình trò chơi thành công! (${res.data.data.spinsPerWeek} lượt/tuần)`);
      }
    } catch (error) {
      console.error('Update game setting error:', error);
      toast.error('Lỗi khi lưu cấu hình trò chơi');
    } finally {
      setSavingGameSetting(false);
    }
  };

  const handleTestPreviewPlay = () => {
    if (previewSpinning) return;
    setPreviewSpinning(true);
    setPreviewPrize('cash2');
    setPreviewSpinId((prev) => prev + 1);
  };

  const handleTestPreviewEnd = () => {
    setPreviewSpinning(false);
    toast.success('Demo: Bạn vừa trúng 2.000đ! 🎉');
  };

  const fetchMembers = async () => {
    try {
      const res = await api.get('/members');
      setMembers(res.data.data || []);
    } catch (error) {
      toast.error('Không thể tải danh sách thành viên');
    } finally {
      setLoading(false);
    }
  };

  const fetchTransactions = async () => {
    try {
      const res = await api.get('/payments/transactions', {
        params: { search: txSearch, month: txMonth, year: txYear, limit: 100 }
      });
      setTransactions(res.data.data || []);
    } catch (error) {
      console.error('Fetch transactions error:', error);
    }
  };

  const handleTxSearch = (e) => {
    e.preventDefault();
    fetchTransactions();
  };

  const handleAvatarClick = (member) => {
    setAvatarTarget(member);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file || !avatarTarget) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ảnh không được vượt quá 5MB');
      return;
    }

    const formData = new FormData();
    formData.append('avatar', file);
    formData.append('memberId', avatarTarget._id);

    try {
      toast.loading('Đang tải ảnh lên...', { id: 'uploadAvatar' });
      await api.post('/users/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      toast.success(`Cập nhật avatar cho ${avatarTarget.name} thành công!`, { id: 'uploadAvatar' });
      fetchMembers();
    } catch (error) {
      toast.error('Lỗi khi cập nhật avatar', { id: 'uploadAvatar' });
    } finally {
      setAvatarTarget(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // ===== CRUD Operations =====
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formName.trim()) {
      toast.error('Tên thành viên là bắt buộc');
      return;
    }

    try {
      if (editingMember) {
        // Update
        const updateData = { name: formName, note: formNote };
        if (formCode.trim()) updateData.memberCode = formCode;
        if (formAmount !== '') updateData.amountDue = Number(formAmount);
        if (formUsername.trim() !== '') updateData.username = formUsername;
        if (formPassword.trim()) updateData.password = formPassword;
        if (formCustomSpins.trim() !== '') {
          updateData.customSpinsPerWeek = Math.max(1, Number(formCustomSpins));
        } else {
          updateData.customSpinsPerWeek = null;
        }
        
        await api.put(`/members/${editingMember._id}`, updateData);
        toast.success('Cập nhật thành công!');
      } else {
        // Create
        const createData = { name: formName, note: formNote };
        if (formCode.trim()) createData.memberCode = formCode;
        if (formAmount !== '') createData.amountDue = Number(formAmount);
        if (formUsername.trim()) createData.username = formUsername;
        if (formPassword.trim()) createData.password = formPassword;
        if (formCustomSpins.trim() !== '') {
          createData.customSpinsPerWeek = Math.max(1, Number(formCustomSpins));
        }
        
        await api.post('/members', createData);
        toast.success('Thêm thành viên thành công!');
      }
      resetForm();
      fetchMembers();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Có lỗi xảy ra');
    }
  };

  const handleEdit = (member) => {
    setEditingMember(member);
    setFormName(member.name);
    setFormCode(member.memberCode);
    setFormAmount(member.amountDue.toString());
    setFormNote(member.note || '');
    setFormUsername(member.username || '');
    setFormPassword(''); // don't load password
    setFormCustomSpins(member.customSpinsPerWeek !== undefined && member.customSpinsPerWeek !== null ? member.customSpinsPerWeek.toString() : '');
    setShowForm(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/members/${deleteTarget._id}`);
      toast.success('Đã xóa thành viên');
      setSelectedMembers((prev) => prev.filter((id) => id !== deleteTarget._id));
      setDeleteTarget(null);
      fetchMembers();
    } catch (error) {
      toast.error('Không thể xóa');
    }
  };

  const handleResetSpins = async (memberId, name) => {
    if (window.confirm(`Bạn có chắc chắn muốn khôi phục lượt quay cho ${name}?`)) {
      try {
        await api.put(`/members/${memberId}/reset-spins`);
        toast.success(`Đã khôi phục lượt quay cho ${name}`);
        fetchMembers();
      } catch (error) {
        toast.error('Lỗi khi khôi phục lượt quay');
      }
    }
  };

  const handleUpdateAmount = async (memberId, amount) => {
    try {
      await api.put(`/members/${memberId}`, { amountDue: Number(amount) });
      toast.success('Đã cập nhật số tiền');
      fetchMembers();
    } catch (error) {
      toast.error('Lỗi cập nhật');
    }
  };

  const handleBulkUpdate = async (e) => {
    e.preventDefault();
    if (bulkAmount === '') {
      toast.error('Vui lòng nhập số tiền');
      return;
    }
    try {
      await api.put('/members/bulk-update', {
        amountDue: Number(bulkAmount)
      });
      toast.success(`Đã cập nhật tất cả thành viên: ${formatCurrency(Number(bulkAmount))}`);
      setShowBulkForm(false);
      setBulkAmount('');
      fetchMembers();
    } catch (error) {
      toast.error('Lỗi cập nhật hàng loạt');
    }
  };

  const handleSplitBill = async (e) => {
    e.preventDefault();
    if (splitTotal === '' || selectedMembers.length === 0) {
      toast.error('Vui lòng nhập số tiền và chọn ít nhất 1 người');
      return;
    }
    try {
      const amountPerPerson = Math.ceil(Number(splitTotal) / selectedMembers.length);
      await api.put('/members/bulk-update', {
        amountDue: amountPerPerson,
        memberIds: selectedMembers,
        isAdd: true
      });
      toast.success(`Đã chia ${formatCurrency(amountPerPerson)} cho ${selectedMembers.length} người`);
      setShowSplitForm(false);
      setSplitTotal('');
      setSelectedMembers([]);
      fetchMembers();
    } catch (error) {
      toast.error('Lỗi chia tiền');
    }
  };

  const handleSelectMember = (id, checked) => {
    if (checked) {
      setSelectedMembers(prev => [...prev, id]);
    } else {
      setSelectedMembers(prev => prev.filter(mId => mId !== id));
    }
  };

  const filteredMembers = members.filter((m) => {
    const searchLower = memberSearch.toLowerCase();
    return (
      (m.name || '').toLowerCase().includes(searchLower) ||
      (m.memberCode && m.memberCode.toLowerCase().includes(searchLower))
    );
  });

  const allFilteredSelected =
    filteredMembers.length > 0 && filteredMembers.every((m) => selectedMembers.includes(m._id));

  const handleSelectAll = () => {
    const filteredIds = filteredMembers.map((m) => m._id);
    if (allFilteredSelected) {
      setSelectedMembers((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedMembers((prev) => [...new Set([...prev, ...filteredIds])]);
    }
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingMember(null);
    setFormName('');
    setFormCode('');
    setFormAmount('');
    setFormNote('');
    setFormUsername('');
    setFormPassword('');
    setFormCustomSpins('');
  };

  const unpaidCount = members.filter((m) => m.paymentStatus === 'unpaid').length;
  const paidCount = members.filter((m) => m.paymentStatus === 'paid').length;
  const totalDue = members.reduce((sum, m) => sum + m.amountDue, 0);

  return (
    <div className="w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8 animate-fade-in">
        <div>
          <h1 className="text-2xl font-bold text-main">Quản trị viên</h1>
          <p className="text-muted mt-1">Quản lý thành viên và thanh toán</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <button
            onClick={() => { setShowSplitForm(true); }}
            disabled={selectedMembers.length === 0}
            className={`text-sm py-2.5 px-4 rounded-xl font-bold transition-all shadow-md ${
              selectedMembers.length > 0 
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:shadow-lg hover:-translate-y-0.5 cursor-pointer' 
                : 'bg-surface-hover text-muted cursor-not-allowed'
            }`}
          >
            🧮 Tính tiền ({selectedMembers.length})
          </button>
          <button
            onClick={() => { setShowBulkForm(true); }}
            className="btn-secondary text-sm py-2.5 px-4"
          >
            Gán tiền tất cả
          </button>
          <button
            onClick={() => { resetForm(); setShowForm(true); }}
            className="btn-primary text-sm py-2.5 px-4"
          >
            + Thêm thành viên
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8 animate-slide-up">
        <div className="glass-card p-4 text-center">
          <p className="text-2xl font-bold text-main">{members.length}</p>
          <p className="text-xs text-muted mt-1">Tổng TV</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-2xl font-bold text-danger">{unpaidCount}</p>
          <p className="text-xs text-muted mt-1">Chưa TT</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-2xl font-bold text-success">{paidCount}</p>
          <p className="text-xs text-muted mt-1">Đã TT</p>
        </div>
        <div className="glass-card p-4 text-center">
          <p className="text-xl font-bold text-accent">{formatCurrency(totalDue)}</p>
          <p className="text-xs text-muted mt-1">Cần thu</p>
        </div>
      </div>

      {/* Tabs & Quick Opening Popup Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('members')}
            className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
              activeTab === 'members'
                ? 'bg-primary/20 text-primary-light border border-primary/30'
                : 'text-muted hover:text-main hover:bg-surface-hover'
            }`}
          >
            👥 Thành viên ({members.length})
          </button>
          <button
            onClick={() => setActiveTab('transactions')}
            className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
              activeTab === 'transactions'
                ? 'bg-primary/20 text-primary-light border border-primary/30'
                : 'text-muted hover:text-main hover:bg-surface-hover'
            }`}
          >
            📜 Lịch sử GD ({transactions.length})
          </button>
          <button
            onClick={() => setActiveTab('games')}
            className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
              activeTab === 'games'
                ? 'bg-primary/20 text-primary-light border border-primary/30'
                : 'text-muted hover:text-main hover:bg-surface-hover'
            }`}
          >
            🎮 Trò chơi tuần ({gameSetting?.activeGame === 'cards' ? 'Lật thẻ' : gameSetting?.activeGame === 'boxes' ? 'Hộp quà' : 'Vòng quay'})
          </button>
          <button
            onClick={() => setActiveTab('popup')}
            className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'popup'
                ? 'bg-primary/20 text-primary-light border border-primary/30'
                : 'text-muted hover:text-main hover:bg-surface-hover'
            }`}
          >
            <span>🎉 Popup mở đầu</span>
            {popupConfig && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  popupConfig.status === 'live'
                    ? 'bg-primary/20 text-primary'
                    : popupConfig.status === 'scheduled'
                    ? 'bg-warn/20 text-warn'
                    : popupConfig.status === 'expired'
                    ? 'bg-danger/20 text-danger'
                    : 'bg-surface text-muted border border-border-color'
                }`}
              >
                {popupConfig.status === 'live'
                  ? 'Đang bật'
                  : popupConfig.status === 'scheduled'
                  ? 'Chờ lịch'
                  : popupConfig.status === 'expired'
                  ? 'Hết hạn'
                  : 'Đã tắt'}
              </span>
            )}
          </button>
        </div>

        {popupConfig && (
          <button
            type="button"
            onClick={handleQuickTogglePopup}
            disabled={togglingPopup}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5 ${
              popupConfig.isActive
                ? 'bg-danger/15 text-danger border-danger/30 hover:bg-danger/25'
                : 'bg-surface text-muted border-border-color hover:text-main hover:bg-surface-hover'
            }`}
            title={popupConfig.isActive ? 'Tắt ngay popup mở đầu để không hiển thị khi vào trang nữa' : 'Bật lại popup mở đầu'}
          >
            {togglingPopup
              ? '⏳ Đang lưu…'
              : popupConfig.isActive
              ? '🔕 Tắt popup mở đầu'
              : '🔔 Bật lại popup mở đầu'}
          </button>
        )}
      </div>

      {/* Popup Tab */}
      {activeTab === 'popup' && <PopupSettingsPanel onConfigChange={setPopupConfig} />}

      {/* Members Tab */}
      {activeTab === 'members' && (
        <div className="animate-fade-in">
          <div className="mb-6 relative w-full sm:max-w-md">
            <input
              type="text"
              className="input-field w-full !pl-11"
              placeholder="Tìm kiếm thành viên theo tên hoặc mã..."
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
            />
            <svg className="w-5 h-5 text-muted absolute left-4 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          <div className="flex justify-between items-center mb-3 px-1">
            <div className="flex items-center gap-2">
              <input 
                type="checkbox" 
                checked={allFilteredSelected}
                onChange={handleSelectAll}
                className="w-5 h-5 rounded border-border-color text-primary focus:ring-primary cursor-pointer"
              />
              <span className="text-sm text-muted font-medium cursor-pointer select-none" onClick={handleSelectAll}>
                Chọn tất cả {filteredMembers.length > 0 ? `(${filteredMembers.length})` : ''}
              </span>
            </div>
            {selectedMembers.length > 0 && (
              <span className="text-sm font-bold text-primary-light">
                Đã chọn: {selectedMembers.length}
              </span>
            )}
          </div>

          {loading ? (
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="skeleton h-20 w-full" />
              ))}
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="glass-card p-12 text-center">
              <span className="text-5xl mb-4 block">👤</span>
              <p className="text-muted">Không tìm thấy thành viên nào</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMembers.map((member) => (
                <MemberRow
                  key={member._id}
                  member={member}
                  defaultSpinsPerWeek={spinsPerWeek || gameSetting?.spinsPerWeek || 1}
                  isSelected={selectedMembers.includes(member._id)}
                  onSelect={(checked) => handleSelectMember(member._id, checked)}
                  onEdit={() => handleEdit(member)}
                  onDelete={() => setDeleteTarget(member)}
                  onUpdateAmount={handleUpdateAmount}
                  onUpdateAvatar={() => handleAvatarClick(member)}
                  onResetSpins={() => handleResetSpins(member._id, member.name)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Transactions Tab */}
      {activeTab === 'transactions' && (
        <div className="animate-fade-in">
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-4 mb-6">
            <form onSubmit={handleTxSearch} className="flex-1 max-w-md">
              <div className="relative w-full">
                <input
                  type="text"
                  className="input-field w-full !pl-11"
                  placeholder="Tìm kiếm giao dịch..."
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                />
                <svg className="w-5 h-5 text-muted absolute left-4 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            </form>
            <div className="flex gap-4">
              <select
                className="input-field sm:w-36"
                value={txMonth}
                onChange={(e) => setTxMonth(e.target.value)}
              >
                <option value="">Mọi tháng</option>
                {[...Array(12)].map((_, i) => (
                  <option key={i+1} value={i+1}>Tháng {i+1}</option>
                ))}
              </select>
              <select
                className="input-field sm:w-36"
                value={txYear}
                onChange={(e) => setTxYear(e.target.value)}
              >
                <option value="">Mọi năm</option>
                {Array.from(
                  { length: Math.max(2026, new Date().getFullYear()) - 2024 + 1 },
                  (_, i) => String(2024 + i)
                ).map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          </div>

          {transactions.length === 0 ? (
            <div className="glass-card p-12 text-center">
              <span className="text-5xl mb-4 block">📜</span>
              <p className="text-muted">Chưa có giao dịch nào</p>
            </div>
          ) : (
            <div className="space-y-3">
              {transactions.map((tx) => (
                <div key={tx._id} className="glass-card p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        tx.status === 'success'
                          ? 'bg-success/15 border border-success/20 text-success'
                          : 'bg-warn/15 border border-warn/20 text-warn'
                      }`}>
                        {tx.memberId?.avatarUrl ? (
                          <img src={tx.memberId.avatarUrl} alt="avatar" className="w-full h-full rounded-full object-cover" />
                        ) : (
                          <span>{tx.status === 'success' ? '✅' : '⚠️'}</span>
                        )}
                      </div>
                      <div>
                        <p className="font-semibold text-main text-sm">
                          {tx.memberId?.name || tx.memberCode || 'Không xác định'}
                        </p>
                        <p className="text-xs text-muted">#{tx.memberCode || '—'}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-success">{formatCurrency(tx.amount)}</p>
                      <p className="text-xs text-muted">{formatDate(tx.transactionDate || tx.createdAt)}</p>
                    </div>
                  </div>
                  <div className="bg-dark/40 rounded-lg p-2 mt-2">
                    <p className="text-xs text-muted font-mono break-all">{tx.transactionContent}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Games Tab */}
      {activeTab === 'games' && (
        <div className="animate-fade-in space-y-6">
          {/* Current Status Banner */}
          <div className="glass-card p-6 border-l-4 border-l-primary flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl">🏸</span>
                <h3 className="text-lg font-bold text-main m-0">
                  Trò chơi đang hoạt động: <span className="text-primary font-black">{gameSetting?.gameInfo?.name || 'Vòng quay may mắn'}</span>
                </h3>
              </div>
              <p className="text-sm text-muted mt-1 m-0">
                Tuần hiện tại: <span className="font-semibold text-main">Tuần #{gameSetting?.weekNo}</span> · Chế độ:{' '}
                <span className="font-semibold text-primary-light">
                  {gameSetting?.mode === 'auto' ? '🔄 Tự động xoay tua (Thứ 2 hàng tuần)' : '✋ Cố định thủ công'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                Tỉ lệ: 75% trượt · 15% 2K · 1 lượt/tuần
              </span>
            </div>
          </div>

          {/* Mode Configuration Card */}
          <div className="glass-card p-6">
            <h4 className="text-base font-bold text-main mb-4 flex items-center gap-2">
              <span>⚙️</span> Cấu hình cơ chế trò chơi
            </h4>

            <div className="grid md:grid-cols-2 gap-4 mb-6">
              {/* Option 1: Auto Rotation */}
              <div
                onClick={() => setSelectedGameMode('auto')}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                  selectedGameMode === 'auto'
                    ? 'border-primary bg-primary/10 shadow-lg shadow-primary/10'
                    : 'border-border-color bg-surface/40 hover:border-border-color/80'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">🔄</span>
                    <span className="font-bold text-main text-base">Tự động xoay tua theo tuần (Khuyên dùng)</span>
                  </div>
                  <input
                    type="radio"
                    name="gameMode"
                    checked={selectedGameMode === 'auto'}
                    onChange={() => setSelectedGameMode('auto')}
                    className="accent-emerald-500 w-4 h-4 cursor-pointer"
                  />
                </div>
                <p className="text-xs text-muted leading-relaxed m-0 pl-8">
                  Hệ thống tự động luân phiên sang trò mới vào 00:00 mỗi Thứ 2. Tuần hoàn: 🎡 Vòng quay ➔ 🃏 Lật thẻ bài ➔ 🎁 Hộp quà ➔ Lặp lại.
                </p>
              </div>

              {/* Option 2: Manual Game Selection */}
              <div
                onClick={() => setSelectedGameMode('manual')}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                  selectedGameMode === 'manual'
                    ? 'border-primary bg-primary/10 shadow-lg shadow-primary/10'
                    : 'border-border-color bg-surface/40 hover:border-border-color/80'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">✋</span>
                    <span className="font-bold text-main text-base">Cố định trò chơi thủ công</span>
                  </div>
                  <input
                    type="radio"
                    name="gameMode"
                    checked={selectedGameMode === 'manual'}
                    onChange={() => setSelectedGameMode('manual')}
                    className="accent-emerald-500 w-4 h-4 cursor-pointer"
                  />
                </div>
                <p className="text-xs text-muted leading-relaxed m-0 pl-8">
                  Chỉ định một trò chơi cụ thể để tất cả thành viên chơi, không tự động đổi theo tuần cho đến khi bạn thay đổi lại.
                </p>
              </div>
            </div>

            {/* If Manual is chosen, display 3 game choices */}
            {selectedGameMode === 'manual' && (
              <div className="mb-6 animate-slide-up p-4 bg-surface/60 rounded-2xl border border-border-color">
                <p className="text-sm font-semibold text-main mb-3">Chọn trò chơi muốn kích hoạt cố định:</p>
                <div className="grid sm:grid-cols-3 gap-3">
                  {[
                    { id: 'wheel', name: '🎡 Vòng quay may mắn', desc: 'Vòng quay 7 ô sắc màu' },
                    { id: 'cards', name: '🃏 Lật 5 thẻ bài may mắn', desc: '5 thẻ bài ma thuật 3D xoay vòng 10s' },
                    { id: 'boxes', name: '🎁 5 Hộp quà bí ẩn', desc: '5 hộp quà rung bần bật 10s tung nắp' }
                  ].map((g) => (
                    <div
                      key={g.id}
                      onClick={() => setSelectedManualGame(g.id)}
                      className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                        selectedManualGame === g.id
                          ? 'border-primary bg-primary/20 text-main font-bold shadow-md'
                          : 'border-border-color bg-surface text-muted hover:text-main'
                      }`}
                    >
                      <p className="text-sm m-0">{g.name}</p>
                      <p className="text-[11px] text-muted m-0 mt-1">{g.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Setting: Number of Spins Per Week */}
            <div className="mb-6 p-4 sm:p-5 bg-surface/80 rounded-2xl border border-border-color shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl">🎯</span>
                    <h4 className="text-sm sm:text-base font-bold text-main m-0">Số lượt chơi mỗi tuần cho thành viên</h4>
                  </div>
                  <p className="text-xs text-muted m-0 mt-1 max-w-xl leading-relaxed">
                    Mỗi thành viên được tham gia tối đa bao nhiêu lần trong 1 tuần (áp dụng chung cho cả 3 trò chơi). Hệ thống tự động làm mới lượt chơi vào 00:00 Thứ 2 hàng tuần.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  {/* Preset buttons */}
                  <div className="flex items-center gap-1 p-1 bg-dark/60 rounded-xl border border-border-color">
                    {[1, 2, 3, 5].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setSpinsPerWeek(preset)}
                        className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          Number(spinsPerWeek) === preset
                            ? 'bg-primary text-black shadow-md shadow-primary/20'
                            : 'text-muted hover:text-main hover:bg-white/5'
                        }`}
                      >
                        {preset} lần
                      </button>
                    ))}
                  </div>

                  {/* Number input */}
                  <div className="flex items-center gap-2 bg-dark/60 border border-border-color rounded-xl px-3 py-1.5 w-28">
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={spinsPerWeek}
                      onChange={(e) => setSpinsPerWeek(Math.max(1, parseInt(e.target.value) || 1))}
                      className="bg-transparent text-main font-bold text-sm w-full outline-none text-center"
                    />
                    <span className="text-xs text-muted font-medium">lượt</span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveGameSetting}
              disabled={savingGameSetting}
              className="btn-primary py-2.5 px-6 text-sm flex items-center gap-2"
            >
              {savingGameSetting ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Đang lưu cấu hình…
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  Lưu cấu hình trò chơi
                </>
              )}
            </button>
          </div>

          {/* Live Preview & Testing Area */}
          <div className="glass-card p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h4 className="text-base font-bold text-main m-0 flex items-center gap-2">
                  <span>👀</span> Xem trước & Test trải nghiệm 3 trò chơi
                </h4>
                <p className="text-xs text-muted m-0 mt-1">
                  Thử nghiệm trực tiếp hiệu ứng quay/lật/mở hộp để kiểm tra đồ hoạ và cảm giác của người chơi.
                </p>
              </div>

              {/* Switch Preview Game */}
              <div className="flex gap-1.5 p-1 bg-surface rounded-xl border border-border-color">
                <button
                  type="button"
                  onClick={() => { setPreviewGame('wheel'); setPreviewSpinning(false); setPreviewPrize(null); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    previewGame === 'wheel' ? 'bg-primary text-black' : 'text-muted hover:text-main'
                  }`}
                >
                  🎡 Vòng quay
                </button>
                <button
                  type="button"
                  onClick={() => { setPreviewGame('cards'); setPreviewSpinning(false); setPreviewPrize(null); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    previewGame === 'cards' ? 'bg-primary text-black' : 'text-muted hover:text-main'
                  }`}
                >
                  🃏 Lật 5 thẻ
                </button>
                <button
                  type="button"
                  onClick={() => { setPreviewGame('boxes'); setPreviewSpinning(false); setPreviewPrize(null); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    previewGame === 'boxes' ? 'bg-primary text-black' : 'text-muted hover:text-main'
                  }`}
                >
                  🎁 Mở 5 hộp
                </button>
              </div>
            </div>

            {/* Interactive Preview Box */}
            <div className="bg-dark/60 rounded-2xl border border-border-color p-6 sm:p-10 flex flex-col items-center justify-center min-h-[300px]">
              <div className="mb-4">
                {previewGame === 'wheel' && (
                  <LuckyWheel
                    prizes={DEMO_PRIZES}
                    spinning={previewSpinning}
                    spinId={previewSpinId}
                    resultPrizeId={previewPrize}
                    onSpinEnd={handleTestPreviewEnd}
                    size="240px"
                  />
                )}
                {previewGame === 'cards' && (
                  <CardFlipGame
                    prizes={DEMO_PRIZES}
                    spinning={previewSpinning}
                    spinId={previewSpinId}
                    resultPrizeId={previewPrize}
                    onSpinEnd={handleTestPreviewEnd}
                    onPlay={handleTestPreviewPlay}
                  />
                )}
                {previewGame === 'boxes' && (
                  <MysteryBoxGame
                    prizes={DEMO_PRIZES}
                    spinning={previewSpinning}
                    spinId={previewSpinId}
                    resultPrizeId={previewPrize}
                    onSpinEnd={handleTestPreviewEnd}
                    onPlay={handleTestPreviewPlay}
                  />
                )}
              </div>

              <div className="flex items-center gap-3 mt-4">
                <button
                  type="button"
                  onClick={handleTestPreviewPlay}
                  disabled={previewSpinning}
                  className="btn-primary py-2 px-5 text-xs shadow-md"
                >
                  {previewSpinning ? 'Đang chạy demo…' : '▶️ Bấm chơi thử (Demo giải 2.000đ)'}
                </button>
                {previewSpinning && (
                  <button
                    type="button"
                    onClick={() => { setPreviewSpinning(false); setPreviewPrize(null); }}
                    className="btn-secondary py-2 px-4 text-xs"
                  >
                    ⏹️ Dừng lại
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== Add/Edit Form Modal ===== */}
      {showForm && (
        <div className="modal-overlay" onClick={() => resetForm()}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-main mb-5">
              {editingMember ? '✏️ Sửa thành viên' : '➕ Thêm thành viên mới'}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-muted mb-1.5">Tên thành viên *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="input-field"
                  placeholder="VD: Nguyễn Văn A"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-muted mb-1.5">
                  Mã thành viên <span className="text-muted">(tự tạo nếu bỏ trống)</span>
                </label>
                <input
                  type="text"
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                  className="input-field font-mono"
                  placeholder="VD: NGUYENVANA"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-muted mb-1.5">
                  Số tiền nợ ban đầu (đ)
                </label>
                <input
                  type="number"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  className="input-field"
                  placeholder="VD: 50000 (Bỏ trống = 0)"
                  min="0"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-muted mb-1.5">
                    Tên đăng nhập
                  </label>
                  <input
                    type="text"
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    className="input-field"
                    placeholder="VD: nguyenvana"
                    autoComplete="off"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-muted mb-1.5">
                    Mật khẩu
                  </label>
                  <input
                    type="text"
                    spellCheck={false}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    className="input-field"
                    placeholder={editingMember ? "(Bỏ trống để giữ nguyên)" : "Ít nhất 8 ký tự"}
                    autoComplete="off"
                  />
                  <p className="text-xs text-muted mt-1.5">Mật khẩu tạm: thành viên phải tự đổi khi đăng nhập.</p>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-muted mb-1.5">
                  Ghi chú
                </label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="input-field"
                  placeholder="VD: Khách của A..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-muted mb-1.5 flex items-center justify-between">
                  <span>🎯 Lượt chơi tuần này (tùy chỉnh riêng)</span>
                  <span className="text-xs text-primary-light">Mặc định: {spinsPerWeek} lượt</span>
                </label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={formCustomSpins}
                  onChange={(e) => setFormCustomSpins(e.target.value)}
                  className="input-field"
                  placeholder={`Để trống để theo mặc định (${spinsPerWeek} lượt/tuần)`}
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="submit" className="btn-primary flex-1">
                  {editingMember ? 'Cập nhật' : 'Thêm mới'}
                </button>
                <button type="button" onClick={resetForm} className="btn-secondary flex-1">
                  Hủy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===== Bulk Update Modal ===== */}
      {showBulkForm && (
        <div className="modal-overlay" onClick={() => setShowBulkForm(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-main mb-2">💰 Gán tiền cho tất cả</h3>
            <p className="text-sm text-muted mb-5">
              Cập nhật số tiền cần thanh toán cho <span className="text-main font-semibold">{members.length}</span> thành viên
            </p>
            <form onSubmit={handleBulkUpdate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-muted mb-1.5">Số tiền (đ)</label>
                <input
                  type="number"
                  value={bulkAmount}
                  onChange={(e) => setBulkAmount(e.target.value)}
                  className="input-field text-lg"
                  placeholder="VD: 50000"
                  min="0"
                  autoFocus
                />
                {bulkAmount && (
                  <p className="text-sm text-primary-light mt-2">
                    = {formatCurrency(Number(bulkAmount))} / người
                  </p>
                )}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="submit" className="btn-primary flex-1">
                  Gán cho tất cả
                </button>
                <button type="button" onClick={() => setShowBulkForm(false)} className="btn-secondary flex-1">
                  Hủy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===== Split Bill Modal ===== */}
      {showSplitForm && (
        <div className="modal-overlay" onClick={() => setShowSplitForm(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-main mb-2">🧮 Tính tiền (Chia bill)</h3>
            <p className="text-sm text-muted mb-5">
              Chia đều số tiền cho <span className="text-main font-semibold text-lg">{selectedMembers.length}</span> thành viên đã chọn
            </p>
            <form onSubmit={handleSplitBill} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-muted mb-1.5">Tổng số tiền (đ)</label>
                <input
                  type="number"
                  value={splitTotal}
                  onChange={(e) => setSplitTotal(e.target.value)}
                  className="input-field text-lg font-bold text-primary-light"
                  placeholder="VD: 150000"
                  min="0"
                  autoFocus
                />
                {splitTotal && selectedMembers.length > 0 && (
                  <div className="mt-3 p-3 bg-primary/10 border border-primary/20 rounded-xl">
                    <p className="text-sm text-muted mb-1">Mỗi người sẽ thanh toán:</p>
                    <p className="text-xl font-black text-amber-500">
                      {formatCurrency(Math.ceil(Number(splitTotal) / selectedMembers.length))}
                    </p>
                  </div>
                )}
              </div>
              <div className="flex gap-3 pt-2">
                <button type="submit" className="btn-primary flex-1 bg-gradient-to-r from-amber-500 to-orange-500 border-none shadow-md hover:shadow-lg cursor-pointer">
                  Áp dụng chia tiền
                </button>
                <button type="button" onClick={() => setShowSplitForm(false)} className="btn-secondary flex-1 cursor-pointer">
                  Hủy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===== Delete Confirm Modal ===== */}
      {deleteTarget && (
        <div className="modal-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-main mb-3">⚠️ Xác nhận xóa</h3>
            <p className="text-muted mb-6">
              Bạn chắc chắn muốn xóa <span className="text-main font-semibold">{deleteTarget.name}</span>?
              Hành động này không thể hoàn tác.
            </p>
            <div className="flex gap-3">
              <button onClick={handleDelete} className="btn-danger flex-1 py-3">
                Xóa
              </button>
              <button onClick={() => setDeleteTarget(null)} className="btn-secondary flex-1 py-3">
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden File Input for Avatar */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*"
        className="hidden"
      />
    </div>
  );
};

// ===== Member Row Component =====
const MemberRow = ({ member, defaultSpinsPerWeek = 1, isSelected, onSelect, onEdit, onDelete, onUpdateAmount, onUpdateAvatar, onResetSpins }) => {
  const [amount, setAmount] = useState(String(member.amountDue ?? 0));
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (!isEditing) {
      setAmount(String(member.amountDue ?? 0));
    }
  }, [member.amountDue, isEditing]);

  const maxSpins = member.customSpinsPerWeek || defaultSpinsPerWeek || 1;
  const spinCount = member.spinCount || 0;
  const isLimitReached = spinCount >= maxSpins;

  const handleSaveAmount = () => {
    if (amount !== String(member.amountDue ?? 0)) {
      onUpdateAmount(member._id, amount);
    }
    setIsEditing(false);
  };

  return (
    <div className={`glass-card p-4 sm:p-5 transition-colors border-2 ${isSelected ? 'border-amber-500/50 bg-amber-500/5' : 'border-transparent'}`}>
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto">
          <input 
            type="checkbox" 
            checked={isSelected}
            onChange={(e) => onSelect(e.target.checked)}
            className="w-5 h-5 rounded border-border-color text-amber-500 focus:ring-amber-500 cursor-pointer shrink-0"
          />
          <div 
            className="relative w-12 h-12 rounded-full overflow-hidden flex items-center justify-center shrink-0 group cursor-pointer border-2 border-border-color hover:border-primary transition-colors"
            onClick={onUpdateAvatar}
            title="Đổi avatar"
          >
            {member.avatarUrl ? (
              <img src={member.avatarUrl} alt={member.name} className="w-full h-full object-cover" />
            ) : (
              <div className={`w-full h-full flex items-center justify-center font-bold text-lg ${
                member.paymentStatus === 'paid' ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
              }`}>
                {member.name.charAt(0)}
              </div>
            )}
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
              <p className="font-semibold text-main truncate">{member.name}</p>
              {member.note && (
                <span className="text-xs sm:text-sm font-medium bg-amber-500/15 text-amber-500 px-2.5 py-0.5 rounded-md border border-amber-500/30">
                  {member.note}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-xs text-muted font-mono">#{member.memberCode}</p>
              {member.username && (
                <span className="text-xs font-medium bg-primary/10 text-primary-light px-2 py-0.5 rounded border border-primary/20">
                  👤 {member.username}
                </span>
              )}
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded border transition-colors ${
                  isLimitReached
                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                }`}
                title={`Đã chơi ${spinCount}/${maxSpins} lượt trong tuần`}
              >
                🎮 {spinCount}/{maxSpins} lượt{member.customSpinsPerWeek ? ' (riêng)' : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-1 sm:gap-2 w-full sm:w-auto shrink-0">
          {/* Inline amount edit */}
          {isEditing ? (
            <div className="mr-auto sm:mr-0 flex items-center gap-1">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="input-field w-20 min-[390px]:w-28 text-sm py-1.5 px-2"
                min="0"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveAmount();
                  if (e.key === 'Escape') { setIsEditing(false); setAmount(member.amountDue.toString()); }
                }}
              />
              <button onClick={handleSaveAmount} className="text-success hover:text-success/80 p-1">✓</button>
              <button onClick={() => { setIsEditing(false); setAmount(member.amountDue.toString()); }} className="text-muted hover:text-main p-1">✕</button>
            </div>
          ) : (
            <button
              onClick={() => {
                setAmount(String(member.amountDue ?? 0));
                setIsEditing(true);
              }}
              className={`mr-auto sm:mr-0 font-bold text-sm px-3 py-1.5 rounded-lg transition-colors ${
                member.paymentStatus === 'paid'
                  ? 'text-success bg-success/10 hover:bg-success/20'
                  : 'text-danger bg-danger/10 hover:bg-danger/20'
              }`}
              title="Click để sửa số tiền"
            >
              {formatCurrency(member.amountDue)}
            </button>
          )}

          <span className={`whitespace-nowrap ${member.paymentStatus === 'paid' ? 'badge-paid' : 'badge-unpaid'} ${isEditing ? 'hidden sm:inline' : ''}`}>
            {member.paymentStatus === 'paid' ? '✓ Đã TT' : 'Chưa TT'}
          </span>

          {/* Actions */}
          <button onClick={onResetSpins} className="p-2 text-muted hover:text-amber-500 transition-colors" title="Reset lượt quay">
            🔄
          </button>
          <button onClick={onEdit} className="p-2 text-muted hover:text-primary-light transition-colors" title="Sửa">
            ✏️
          </button>
          <button onClick={onDelete} className="p-2 text-muted hover:text-danger transition-colors" title="Xóa">
            🗑️
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
