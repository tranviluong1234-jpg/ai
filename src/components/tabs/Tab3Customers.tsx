import React, { useEffect, useRef, useState } from 'react';
import {
  Users,
  Plus,
  Edit3,
  Trash2,
  CalendarPlus,
  MoreHorizontal,
  GitMerge,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  MapPin,
} from 'lucide-react';
import { GlassButton, GlassModal } from '../glass/LiquidGlassUI';
import {
  ContactsIcon3D,
  GMapIcon3D,
  GpsLocateIcon3D,
  PhoneCallIcon3D,
  ZaloIcon3D,
} from '../glass/Icons3D';
import { formatVND } from '../../core/money/viMoneyReader';
import { repository } from '../../core/db/repository';
import { createWarrantyCalendarEvent, getGoogleAccessToken } from '../../core/sync/googleWorkspaceSync';
import {
  getGoogleMapsUrl,
  locateCurrentGpsAddress,
  suggestAddressPlaces,
  tryPickNativeOrWebContact,
  type PlaceSuggestion,
} from '../../core/location/geoContacts';
import { validateVietnamesePhone } from '../../core/validation/businessValidation';
import { appErrorManager } from '../../core/errors/appErrorManager';
import { openPhoneDialer } from '../../core/bridge/nativeBridge';
import type { AppSettings, Customer, NotificationCategory, Order, Product, WarrantyRecord } from '../../types/domain';

interface Tab3CustomersProps {
  customers: Customer[];
  orders: Order[];
  products?: Product[];
  warranties: WarrantyRecord[];
  settings?: AppSettings;
}

const CUSTOMER_SOURCE_LABELS: Record<NotificationCategory, string> = {
  zalo: 'Zalo',
  messenger: 'Messenger',
  sms: 'SMS',
  bank: 'Ngân hàng',
  other: 'Khác',
};

export const Tab3Customers: React.FC<Tab3CustomersProps> = ({
  customers,
  orders,
  products = [],
  warranties,
  settings,
}) => {
  const [search, setSearch] = useState('');
  const [filterBy, setFilterBy] = useState<'all' | 'debt' | 'warranty'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | NotificationCategory>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'debt' | 'spent'>('recent');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneHint, setPhoneHint] = useState('');
  const [address, setAddress] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [notes, setNotes] = useState('');
  const [careDate, setCareDate] = useState('');
  const [primarySource, setPrimarySource] = useState<NotificationCategory>('other');
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');

  // Expandable order bubble state & lightbox photo modal
  const [expandedCustIds, setExpandedCustIds] = useState<Record<string, boolean>>({});
  const [previewMedia, setPreviewMedia] = useState<{ url: string; title: string; isVideo: boolean } | null>(null);

  const [contextId, setContextId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  // Debounced Google Maps address suggestions when editing/adding customer
  useEffect(() => {
    if (!modalOpen || address.trim().length < 3) {
      setAddressSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void suggestAddressPlaces(address, settings?.serverBaseUrl)
        .then((items) => {
          setAddressSuggestions(items);
          if (items.length > 0) setShowSuggestions(true);
        })
        .catch(() => setAddressSuggestions([]));
    }, 360);
    return () => window.clearTimeout(timer);
  }, [address, modalOpen, settings?.serverBaseUrl]);

  const openNew = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setPhoneHint('');
    setAddress('');
    setAddressSuggestions([]);
    setShowSuggestions(false);
    setNotes('');
    setCareDate('');
    setPrimarySource('other');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setContextId(null);
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setPhoneHint('');
    setAddress(c.address);
    setAddressSuggestions([]);
    setShowSuggestions(false);
    setNotes(c.notes);
    setCareDate(c.careReminderDate || '');
    setPrimarySource(c.primarySource || c.sources?.[0] || 'other');
    setModalOpen(true);
  };

  const handlePickContact = async () => {
    try {
      const res = await tryPickNativeOrWebContact();
      if (res.status === 'picked') {
        if (res.contact.name) setName(res.contact.name);
        if (res.contact.phone) {
          setPhone(res.contact.phone);
          setPhoneHint('');
        }
      } else if (res.status === 'needs_crm_picker') {
        const msg =
          'Danh bạ điện thoại hệ thống cần chạy trên APK Android hoặc trình duyệt di động hỗ trợ Contact Picker.';
        setNotice(msg);
        appErrorManager.reportUnsupportedOnPreview('Danh bạ thiết bị', settings, true);
      }
    } catch (err: unknown) {
      appErrorManager.reportError('Chọn danh bạ', err, { fallbackAction: 'mở danh bạ', settings });
    }
  };

  const handleLocateGps = async () => {
    setLocating(true);
    try {
      const geo = await locateCurrentGpsAddress(settings?.serverBaseUrl);
      setAddress(geo.address);
      setShowSuggestions(false);
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Định vị GPS', err, {
        fallbackAction: 'bắt vị trí GPS',
        settings,
      });
      setNotice(entry.userMessage);
    } finally {
      setLocating(false);
    }
  };

  const handlePhoneBlur = () => {
    if (!phone.trim()) {
      setPhoneHint('');
      return;
    }
    const res = validateVietnamesePhone(phone, false);
    if (!res.valid && res.errorMessage) {
      setPhoneHint(res.errorMessage);
      appErrorManager.reportValidation('Số điện thoại khách hàng', res.errorMessage, res.spokenMessage, settings, true);
    } else {
      setPhoneHint('');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      appErrorManager.reportValidation(
        'Khách hàng',
        'Vui lòng nhập tên khách hàng.',
        'Anh vui lòng nhập tên khách hàng trước khi lưu.',
        settings,
        true
      );
      return;
    }
    const phoneCheck = validateVietnamesePhone(phone, false);
    if (!phoneCheck.valid) {
      setPhoneHint(phoneCheck.errorMessage || 'Số điện thoại chưa hợp lệ');
      appErrorManager.reportValidation(
        'Số điện thoại',
        phoneCheck.errorMessage || 'Số điện thoại chưa hợp lệ',
        phoneCheck.spokenMessage,
        settings,
        true
      );
      return;
    }

    try {
      await repository.saveCustomer({
        id: editing?.id,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        notes: notes.trim(),
        careReminderDate: careDate || undefined,
        primarySource,
        sources: Array.from(new Set([...(editing?.sources ?? []), primarySource])),
        totalSpent: editing?.totalSpent ?? 0,
        totalDebt: editing?.totalDebt ?? 0,
      });
      setModalOpen(false);
      setNotice(editing ? `Đã cập nhật khách ${name.trim()}.` : `Đã thêm khách ${name.trim()}.`);
    } catch (err: unknown) {
      appErrorManager.reportError('Lưu khách hàng', err, { fallbackAction: 'lưu khách hàng', settings });
    }
  };

  const handleMergeDuplicates = async () => {
    try {
      const merged = await repository.mergeDuplicateCustomers();
      setNotice(
        merged > 0
          ? `Đã gộp ${merged} hồ sơ khách hàng trùng số điện thoại và giữ nguyên lịch sử đơn.`
          : 'Không phát hiện khách hàng nào trùng số điện thoại.'
      );
    } catch (err: unknown) {
      appErrorManager.reportError('Gộp trùng SĐT', err, { fallbackAction: 'gộp hồ sơ trùng', settings });
    }
  };

  const handleSyncWarrantyCalendar = async (w: WarrantyRecord) => {
    if (!getGoogleAccessToken()) {
      const msg = 'Vui lòng đăng nhập Google tại tab Cài đặt hoặc tab Web để đồng bộ lịch bảo hành.';
      setNotice(msg);
      appErrorManager.reportValidation('Google Calendar', msg, msg, settings, true);
      return;
    }
    try {
      const ev = await createWarrantyCalendarEvent({
        summary: `Bảo hành máy: ${w.machineName} (${w.customerName})`,
        description: `Khách hàng: ${w.customerName} · SĐT: ${w.customerPhone} · Hết hạn: ${w.endDate}`,
        date: w.endDate,
      });
      await repository.saveWarranty({ ...w, calendarEventId: ev.id, updatedAt: new Date().toISOString() });
      setNotice(`Đã đồng bộ lịch bảo hành của ${w.customerName} lên Google Calendar.`);
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Đồng bộ Google Calendar', err, {
        fallbackAction: 'đồng bộ lịch bảo hành',
        settings,
      });
      setNotice(entry.userMessage);
    }
  };

  const handleCallCustomer = (custPhone: string) => {
    const res = openPhoneDialer(custPhone);
    if (!res.ok) {
      appErrorManager.reportValidation('Gọi điện', res.message, res.message, settings, true);
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    setContextId(null);
    try {
      await repository.deleteCustomer(id);
    } catch (err: unknown) {
      appErrorManager.reportError('Xóa khách hàng', err, { fallbackAction: 'xóa khách hàng', settings });
    }
  };

  const startLongPress = (id: string) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setContextId(id), 480);
  };
  const cancelLongPress = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const collectSoldMachineMedia = (custOrders: Order[]): Array<{ url: string; title: string; isVideo: boolean }> => {
    const seen = new Set<string>();
    const result: Array<{ url: string; title: string; isVideo: boolean }> = [];

    for (const ord of custOrders) {
      for (const attUrl of ord.mediaAttachments || []) {
        if (attUrl && !seen.has(attUrl)) {
          seen.add(attUrl);
          const isVideo =
            attUrl.startsWith('data:video/') || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(attUrl);
          result.push({
            url: attUrl,
            title: `${ord.orderCode} · ${ord.items.map((i) => i.name).join(', ')}`,
            isVideo,
          });
        }
      }
      for (const item of ord.items) {
        const matchedProd = products.find(
          (p) => (item.productId && p.id === item.productId) || p.name.toLowerCase() === item.name.toLowerCase()
        );
        if (matchedProd?.images?.length) {
          for (const imgUrl of matchedProd.images) {
            if (!seen.has(imgUrl)) {
              seen.add(imgUrl);
              result.push({
                url: imgUrl,
                title: `${ord.orderCode} · ${item.name}`,
                isVideo: false,
              });
            }
          }
        }
      }
    }
    return result;
  };

  const filtered = customers
    .filter((c) => {
      if (filterBy === 'debt' && c.totalDebt <= 0) return false;
      if (filterBy === 'warranty') {
        const hasWar = warranties.some((w) => w.customerId === c.id);
        if (!hasWar) return false;
      }
      if (sourceFilter !== 'all') {
        const custSources = c.sources ?? (c.primarySource ? [c.primarySource] : ['other']);
        if (!custSources.includes(sourceFilter)) return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === 'debt') return b.totalDebt - a.totalDebt;
      if (sortBy === 'spent') return b.totalSpent - a.totalSpent;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

  return (
    <div className="space-y-3">
      <div className="liquid-glass-card rounded-3xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900">
              Khách hàng ({customers.length})
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Chạm bong bóng số đơn để xem toàn bộ máy đã mua · Giữ thẻ để sửa/xóa
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton size="sm" onClick={() => void handleMergeDuplicates()}>
              <GitMerge className="w-4 h-4" />
              Gộp trùng SĐT
            </GlassButton>
            <GlassButton size="sm" selected onClick={openNew}>
              <Plus className="w-4 h-4" />
              Thêm khách
            </GlassButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            placeholder="Tìm tên, số điện thoại, địa chỉ..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[190px] rounded-2xl bg-white/90 border border-white px-3.5 py-2 text-sm min-h-[40px]"
          />
          {(['all', 'debt', 'warranty'] as const).map((f) => (
            <GlassButton
              key={f}
              size="sm"
              selected={filterBy === f}
              onClick={() => setFilterBy(f)}
            >
              {f === 'all' ? 'Tất cả' : f === 'debt' ? 'Có công nợ' : 'Có bảo hành'}
            </GlassButton>
          ))}
          <select
            aria-label="Lọc theo nguồn tin nhắn"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | NotificationCategory)}
            className="liquid-glass-idle rounded-2xl px-3 py-2 text-xs font-semibold min-h-[40px]"
          >
            <option value="all">Tất cả nguồn</option>
            <option value="zalo">Zalo</option>
            <option value="messenger">Messenger</option>
            <option value="sms">SMS</option>
            <option value="bank">Ngân hàng</option>
            <option value="other">Khác</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'debt' | 'spent')}
            className="liquid-glass-idle rounded-2xl px-3 py-2 text-xs font-semibold min-h-[40px]"
          >
            <option value="recent">Mới cập nhật</option>
            <option value="debt">Công nợ cao nhất</option>
            <option value="spent">Đã mua nhiều nhất</option>
          </select>
        </div>

        {notice && (
          <div className="text-xs font-medium text-slate-800 bg-white/80 rounded-2xl p-2.5 border border-white">
            {notice}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="liquid-glass-card rounded-3xl p-8 text-center space-y-3">
          <Users className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm text-slate-600">Chưa có khách hàng nào phù hợp.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((cust) => {
            const custOrders = orders
              .filter((o) => o.customerId === cust.id && !o.isQuote)
              .sort((a, b) => b.orderDate.localeCompare(a.orderDate));
            const custWarranties = warranties.filter((w) => w.customerId === cust.id);
            const soldMedia = collectSoldMachineMedia(custOrders);
            const isExpanded = Boolean(expandedCustIds[cust.id]);
            const zaloPhone = cust.normalizedPhone;

            return (
              <div
                key={cust.id}
                onPointerDown={() => startLongPress(cust.id)}
                onPointerUp={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextId(cust.id);
                }}
                className="liquid-glass-card rounded-3xl p-4 relative select-none space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-slate-900">
                        {cust.name}
                      </span>
                      {(cust.sources && cust.sources.length > 0
                        ? cust.sources
                        : cust.primarySource
                          ? [cust.primarySource]
                          : []
                      ).map((src) => (
                        <span
                          key={src}
                          className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-900 text-[10px] font-bold"
                        >
                          {CUSTOMER_SOURCE_LABELS[src]}
                        </span>
                      ))}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                      <span className="font-mono-num">{cust.phone || 'Chưa có SĐT'}</span>
                      {custOrders.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCustIds((prev) => ({
                              ...prev,
                              [cust.id]: !isExpanded,
                            }))
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                            isExpanded ? 'liquid-glass-active' : 'liquid-glass-idle !text-sky-800'
                          }`}
                        >
                          <span className="relative z-10">
                            {custOrders.length} đơn đã mua · {isExpanded ? 'Thu gọn' : 'Xem tất cả'}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5 relative z-10" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 relative z-10" />
                          )}
                        </button>
                      ) : (
                        <span>· 0 đơn đã mua</span>
                      )}
                    </div>
                    {cust.address && (
                      <div className="text-xs text-slate-600">{cust.address}</div>
                    )}
                    {cust.careReminderDate && (
                      <div className="text-xs font-medium text-amber-700">
                        Nhắc chăm sóc: {cust.careReminderDate}
                      </div>
                    )}
                  </div>

                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-sm font-bold text-emerald-700">
                      Đã thu: {formatVND(cust.totalSpent)}
                    </div>
                    {cust.totalDebt > 0 && (
                      <div className="text-xs font-semibold text-rose-700">
                        Công nợ: {formatVND(cust.totalDebt)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Sold Machine Photo / Video Strip */}
                {soldMedia.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                      Hình ảnh máy đã bán cho khách ({soldMedia.length}):
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1 no-swipe">
                      {soldMedia.map((m, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPreviewMedia(m)}
                          title={m.title}
                          className="shrink-0 w-16 h-16 rounded-2xl overflow-hidden bg-slate-900/10 border-2 border-white shadow-sm cursor-pointer hover:scale-105 transition-transform relative group"
                        >
                          {m.isVideo ? (
                            <video src={m.url} className="w-full h-full object-cover" />
                          ) : (
                            <img src={m.url} alt={m.title} className="w-full h-full object-cover" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Expanded Glass Bubble showing ALL sold orders for repeat customer */}
                {isExpanded && custOrders.length > 0 && (
                  <div className="liquid-floating-bubble rounded-2xl p-3 space-y-2 border border-white">
                    <div className="text-xs font-bold text-slate-900 flex items-center justify-between">
                      <span>Chi tiết {custOrders.length} đơn đã bán cho {cust.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCustIds((prev) => ({ ...prev, [cust.id]: false }))
                        }
                        className="text-[11px] text-sky-700 font-semibold cursor-pointer"
                      >
                        Đóng
                      </button>
                    </div>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                      {custOrders.map((ord) => (
                        <div
                          key={ord.id}
                          className="p-2.5 rounded-2xl bg-white/85 border border-white text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-num font-bold text-slate-900">
                              {ord.orderCode} · {ord.orderDate}
                            </span>
                            <span className="font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px]">
                              {ord.status === 'delivered'
                                ? 'Đã giao máy'
                                : ord.status === 'pending_delivery'
                                  ? 'Chờ giao'
                                  : ord.status === 'cancelled'
                                    ? 'Đã hủy'
                                    : 'Báo giá'}
                            </span>
                          </div>
                          <div className="text-slate-800 font-medium">
                            {ord.items.map((it) => `${it.name} (x${it.quantity})`).join(', ')}
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono-num text-[11px] text-slate-600">
                            <span>Tổng: {formatVND(ord.totalAmount)}</span>
                            {ord.shippingFee > 0 && <span>Ship: {formatVND(ord.shippingFee)}</span>}
                            <span className="text-emerald-700 font-semibold">Đã thu: {formatVND(ord.paidAmount)}</span>
                            {ord.debtAmount > 0 && (
                              <span className="text-rose-700 font-semibold">Còn nợ: {formatVND(ord.debtAmount)}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {custWarranties.length > 0 && (
                  <div className="pt-2 border-t border-slate-900/10 space-y-1.5">
                    {custWarranties.map((w) => (
                      <div
                        key={w.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 bg-white/60 rounded-2xl px-3 py-2"
                      >
                        <span>
                          Bảo hành: <strong>{w.machineName}</strong> · Hết hạn{' '}
                          <span className="font-mono-num">{w.endDate}</span>
                        </span>
                        <GlassButton
                          size="sm"
                          onClick={() => void handleSyncWarrantyCalendar(w)}
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          {w.calendarEventId ? 'Đã đồng bộ Calendar' : 'Lưu Google Calendar'}
                        </GlassButton>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick 3D contact actions */}
                <div className="pt-2.5 border-t border-slate-900/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {cust.phone && (
                      <button
                        type="button"
                        onClick={() => handleCallCustomer(cust.phone)}
                        className="liquid-glass-idle min-h-[38px] px-3 py-1.5 rounded-2xl inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer"
                      >
                        <PhoneCallIcon3D className="w-5 h-5 relative z-10" />
                        <span className="relative z-10">Gọi điện</span>
                      </button>
                    )}
                    {zaloPhone.length >= 9 && (
                      <a
                        href={`https://zalo.me/${zaloPhone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="liquid-glass-idle min-h-[38px] px-3 py-1.5 rounded-2xl inline-flex items-center gap-1.5 text-xs font-bold"
                      >
                        <ZaloIcon3D className="w-5 h-5 relative z-10" />
                        <span className="relative z-10">Mở Zalo</span>
                      </a>
                    )}
                    {cust.address && (
                      <a
                        href={getGoogleMapsUrl(cust.address)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="liquid-glass-idle min-h-[38px] px-3 py-1.5 rounded-2xl inline-flex items-center gap-1.5 text-xs font-bold"
                      >
                        <GMapIcon3D className="w-5 h-5 relative z-10" />
                        <span className="relative z-10">Bản đồ</span>
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Sửa hoặc xóa khách"
                    onClick={() => setContextId((p) => (p === cust.id ? null : cust.id))}
                    className="liquid-glass-idle min-h-[38px] min-w-[38px] rounded-2xl inline-flex items-center justify-center cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4 relative z-10" />
                  </button>
                </div>

                {contextId === cust.id && (
                  <div className="liquid-floating-bubble absolute right-4 top-12 z-30 rounded-2xl p-2 flex items-center gap-2">
                    <GlassButton size="sm" selected onClick={() => openEdit(cust)}>
                      <Edit3 className="w-4 h-4" />
                      Sửa khách
                    </GlassButton>
                    <GlassButton
                      size="sm"
                      onClick={() => void handleDeleteCustomer(cust.id)}
                      className="!text-rose-700"
                    >
                      <Trash2 className="w-4 h-4" />
                      Xóa khách
                    </GlassButton>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Media Lightbox Preview Modal */}
      <GlassModal
        open={Boolean(previewMedia)}
        title={previewMedia?.title || 'Hình ảnh máy đã bán'}
        onClose={() => setPreviewMedia(null)}
        maxWidthClass="max-w-lg"
      >
        {previewMedia && (
          <div className="rounded-2xl overflow-hidden bg-slate-950 flex items-center justify-center">
            {previewMedia.isVideo ? (
              <video src={previewMedia.url} controls autoPlay className="max-h-[65dvh] w-full object-contain" />
            ) : (
              <img src={previewMedia.url} alt={previewMedia.title} className="max-h-[65dvh] w-full object-contain" />
            )}
          </div>
        )}
      </GlassModal>

      <GlassModal
        open={modalOpen}
        title={editing ? 'Cập nhật khách hàng' : 'Thêm khách hàng mới'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tên khách hàng *</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="flex-1 min-w-0 rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => void handlePickContact()}
                title="Nhập từ Danh bạ"
                className="liquid-glass-idle min-h-[42px] min-w-[42px] rounded-2xl inline-flex items-center justify-center cursor-pointer"
              >
                <ContactsIcon3D className="w-6 h-6 relative z-10" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (phoneHint) setPhoneHint('');
                }}
                onBlur={handlePhoneBlur}
                className="w-full rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm font-mono-num"
              />
              {phoneHint && (
                <div className="text-[11px] font-semibold text-rose-700 mt-1">{phoneHint}</div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ngày nhắc chăm sóc
              </label>
              <input
                type="date"
                value={careDate}
                onChange={(e) => setCareDate(e.target.value)}
                className="w-full rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="relative">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Địa chỉ (Gõ để nhận gợi ý Google Map / Bản đồ)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setShowSuggestions(true);
                }}
                onBlur={() => {
                  window.setTimeout(() => setShowSuggestions(false), 180);
                }}
                className="flex-1 min-w-0 rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => void handleLocateGps()}
                disabled={locating}
                title="Bắt GPS"
                className="liquid-glass-idle min-h-[42px] px-3 rounded-2xl inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
              >
                <GpsLocateIcon3D className="w-5 h-5 relative z-10" />
              </button>
              <a
                href={getGoogleMapsUrl(address)}
                target="_blank"
                rel="noopener noreferrer"
                title="Mở Google Map"
                className="liquid-glass-idle min-h-[42px] min-w-[42px] rounded-2xl inline-flex items-center justify-center"
              >
                <GMapIcon3D className="w-6 h-6 relative z-10" />
              </a>
            </div>

            {showSuggestions && addressSuggestions.length > 0 && (
              <div className="liquid-floating-bubble mt-1.5 rounded-2xl p-1.5 space-y-1 max-h-44 overflow-y-auto z-30">
                {addressSuggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setAddress(item.displayName);
                      setShowSuggestions(false);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-sky-50 text-xs text-slate-800 flex items-start gap-2 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                    <span className="leading-snug">{item.displayName}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nguồn khách hàng (Zalo / Messenger / SMS / Ngân hàng)
            </label>
            <select
              value={primarySource}
              onChange={(e) => setPrimarySource(e.target.value as NotificationCategory)}
              className="w-full rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm"
            >
              {(Object.keys(CUSTOMER_SOURCE_LABELS) as NotificationCategory[]).map((src) => (
                <option key={src} value={src}>
                  {CUSTOMER_SOURCE_LABELS[src]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ghi chú / Lịch sử bảo dưỡng
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton onClick={() => setModalOpen(false)}>Hủy</GlassButton>
            <GlassButton type="submit" selected>
              Lưu khách hàng
            </GlassButton>
          </div>
        </form>
      </GlassModal>
    </div>
  );
};

