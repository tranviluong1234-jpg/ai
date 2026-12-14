import React, { useRef, useState } from 'react';
import {
  Package,
  Plus,
  Mic,
  Edit3,
  Trash2,
  MoreHorizontal,
  AlertTriangle,
  Wrench,
  Truck,
} from 'lucide-react';
import { GlassButton, GlassModal, MoneyInput } from '../glass/LiquidGlassUI';
import { formatVND } from '../../core/money/viMoneyReader';
import { repository } from '../../core/db/repository';
import { speechController } from '../../core/bridge/nativeBridge';
import { validateSaleVsCost, validateVietnamesePhone } from '../../core/validation/businessValidation';
import { appErrorManager } from '../../core/errors/appErrorManager';
import type { AppSettings, InventoryTransaction, Product, ProductStatus, Supplier } from '../../types/domain';

interface Tab4InventoryProps {
  products: Product[];
  suppliers: Supplier[];
  transactions: InventoryTransaction[];
  wakeWord: string;
  settings?: AppSettings;
}

export const Tab4Inventory: React.FC<Tab4InventoryProps> = ({
  products,
  suppliers,
  transactions,
  wakeWord,
  settings,
}) => {
  const [subTab, setSubTab] = useState<'machines' | 'suppliers' | 'logs'>('machines');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus | 'has_images'>('all');
  const [listeningVoice, setListeningVoice] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [category, setCategory] = useState<Product['category']>('sewing');
  const [manufactureYear, setManufactureYear] = useState(new Date().getFullYear());
  const [importPrice, setImportPrice] = useState(0);
  const [costPrice, setCostPrice] = useState(0);
  const [sellPrice, setSellPrice] = useState(0);
  const [condition, setCondition] = useState('Mới 95% · Đã kiểm tra kỹ thuật');
  const [specs, setSpecs] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [importDate, setImportDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierId, setSupplierId] = useState('');
  const [status, setStatus] = useState<ProductStatus>('in_stock');
  const [sellPriceHint, setSellPriceHint] = useState('');

  // Supplier modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supPhoneHint, setSupPhoneHint] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supSpec, setSupSpec] = useState('');

  // Repair log modal
  const [repairProduct, setRepairProduct] = useState<Product | null>(null);
  const [repairDesc, setRepairDesc] = useState('');
  const [repairCost, setRepairCost] = useState(0);
  const [repairTech, setRepairTech] = useState('');

  // Long press 3D bubble
  const [contextId, setContextId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const openNewMachine = () => {
    setEditing(null);
    setName('');
    setBrand('');
    setModel('');
    setCategory('sewing');
    setManufactureYear(new Date().getFullYear());
    setImportPrice(0);
    setCostPrice(0);
    setSellPrice(0);
    setCondition('Đã kiểm tra hoạt động ổn định');
    setSpecs('');
    setImages([]);
    setImportDate(new Date().toISOString().slice(0, 10));
    setSupplierId('');
    setStatus('in_stock');
    setSellPriceHint('');
    setModalOpen(true);
  };

  const openEditMachine = (p: Product) => {
    setContextId(null);
    setEditing(p);
    setName(p.name);
    setBrand(p.brand);
    setModel(p.model);
    setCategory(p.category);
    setManufactureYear(p.manufactureYear);
    setImportPrice(p.importPrice);
    setCostPrice(p.costPrice);
    setSellPrice(p.sellPrice);
    setCondition(p.condition);
    setSpecs(p.specs);
    setImages(p.images || []);
    setImportDate(p.importDate);
    setSupplierId(p.supplierId || '');
    setStatus(p.status);
    setSellPriceHint('');
    setModalOpen(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImages((prev) => [...prev, reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSellPriceBlur = (val: number) => {
    const baseCost = costPrice || importPrice;
    if (val === 0 && baseCost === 0) {
      setSellPriceHint('');
      return;
    }
    const res = validateSaleVsCost(val, baseCost);
    if (res.severity === 'warning_confirmable' || !res.valid) {
      setSellPriceHint(res.errorMessage || '');
      appErrorManager.reportValidation('Kiểm tra giá máy', res.errorMessage || '', res.spokenMessage, settings, true);
    } else {
      setSellPriceHint('');
    }
  };

  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      appErrorManager.reportValidation('Kho máy móc', 'Vui lòng nhập tên máy.', 'Anh vui lòng nhập tên máy trước khi lưu.', settings, true);
      return;
    }
    try {
      const sup = suppliers.find((s) => s.id === supplierId);
      await repository.saveProduct({
        id: editing?.id,
        machineCode: editing?.machineCode,
        name: name.trim(),
        brand,
        model,
        category,
        manufactureYear,
        importPrice,
        costPrice: costPrice || importPrice,
        sellPrice,
        condition,
        specs,
        images,
        importDate,
        supplierId: supplierId || undefined,
        supplierName: sup?.name,
        status,
        repairHistory: editing?.repairHistory || [],
      });
      setModalOpen(false);
    } catch (err: unknown) {
      appErrorManager.reportError('Lưu máy kho', err, { fallbackAction: 'lưu thông tin máy', settings });
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) {
      appErrorManager.reportValidation('Nhà cung cấp', 'Vui lòng nhập tên nhà cung cấp.', 'Anh vui lòng nhập tên nhà cung cấp.', settings, true);
      return;
    }
    const phoneCheck = validateVietnamesePhone(supPhone, false);
    if (!phoneCheck.valid) {
      setSupPhoneHint(phoneCheck.errorMessage || 'Số điện thoại không hợp lệ');
      appErrorManager.reportValidation('SĐT nhà cung cấp', phoneCheck.errorMessage || '', phoneCheck.spokenMessage, settings, true);
      return;
    }
    try {
      await repository.saveSupplier({
        name: supName.trim(),
        phone: supPhone.trim(),
        address: supAddress.trim(),
        specialties: supSpec.trim(),
        notes: '',
      });
      setSupName('');
      setSupPhone('');
      setSupPhoneHint('');
      setSupAddress('');
      setSupSpec('');
      setSupModalOpen(false);
    } catch (err: unknown) {
      appErrorManager.reportError('Lưu nhà cung cấp', err, { fallbackAction: 'lưu nhà cung cấp', settings });
    }
  };

  const handleAddRepairLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repairProduct || !repairDesc.trim()) {
      appErrorManager.reportValidation('Nhật ký sửa chữa', 'Vui lòng nhập nội dung sửa chữa.', 'Anh vui lòng nhập nội dung sửa chữa trước khi lưu.', settings, true);
      return;
    }
    try {
      const nextRepairs = [
        ...(repairProduct.repairHistory || []),
        {
          id: `REP-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          description: repairDesc.trim(),
          cost: repairCost,
          technician: repairTech.trim() || 'Kỹ thuật Vĩ Lương',
        },
      ];
      await repository.saveProduct({
        ...repairProduct,
        costPrice: repairProduct.costPrice + repairCost,
        repairHistory: nextRepairs,
      });
      setRepairProduct(null);
      setRepairDesc('');
      setRepairCost(0);
    } catch (err: unknown) {
      appErrorManager.reportError('Ghi nhận sửa chữa', err, { fallbackAction: 'lưu lịch sử sửa chữa', settings });
    }
  };

  const handleVoiceSearch = () => {
    if (listeningVoice) {
      speechController.stopListening();
      setListeningVoice(false);
      return;
    }
    setListeningVoice(true);
    const ok = speechController.startListening({
      wakeWord,
      onTranscript: (text) => setSearch(text),
      onError: (msg) => {
        setListeningVoice(false);
        appErrorManager.reportError('Tìm kiếm giọng nói kho', msg, {
          fallbackAction: 'nhận giọng nói tìm máy',
          settings,
        });
      },
      onEnd: () => setListeningVoice(false),
    });
    if (!ok) {
      setListeningVoice(false);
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

  const oldStockCount = products.filter(
    (p) =>
      p.status === 'in_stock' &&
      (Date.now() - new Date(p.importDate).getTime()) / 86_400_000 >= 60
  ).length;

  const filtered = products.filter((p) => {
    if (statusFilter === 'has_images' && p.images.length === 0) return false;
    if (statusFilter !== 'all' && statusFilter !== 'has_images' && p.status !== statusFilter)
      return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.model.toLowerCase().includes(q) ||
      p.machineCode.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Kho máy móc ({products.length})
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Máy may da, dập, cắt, ép ba lô túi xách · Tự trừ kho khi bán hàng
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton size="sm" onClick={() => setSupModalOpen(true)}>
              <Truck className="w-4 h-4" />
              Thêm nhà cung cấp
            </GlassButton>
            <GlassButton size="sm" selected onClick={openNewMachine}>
              <Plus className="w-4 h-4" />
              Nhập máy mới
            </GlassButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            size="sm"
            selected={subTab === 'machines'}
            onClick={() => setSubTab('machines')}
          >
            Máy trong kho ({products.length})
          </GlassButton>
          <GlassButton
            size="sm"
            selected={subTab === 'suppliers'}
            onClick={() => setSubTab('suppliers')}
          >
            Nhà cung cấp ({suppliers.length})
          </GlassButton>
          <GlassButton
            size="sm"
            selected={subTab === 'logs'}
            onClick={() => setSubTab('logs')}
          >
            Nhật ký kho ({transactions.length})
          </GlassButton>
        </div>

        {oldStockCount > 0 && (
          <div className="flex items-center gap-2 text-xs font-medium text-amber-800 bg-amber-50/90 border border-amber-200 rounded-xl px-3 py-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              Cảnh báo tồn kho lâu: Có {oldStockCount} máy đã nhập trên 60 ngày chưa xuất bán.
            </span>
          </div>
        )}

        {subTab === 'machines' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[200px] flex items-center gap-2">
              <input
                type="search"
                placeholder="Tìm tên máy, hãng, model, mã máy..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl bg-white/85 border border-white px-3.5 py-2 text-sm min-h-[40px]"
              />
              <GlassButton
                size="sm"
                selected={listeningVoice}
                onClick={handleVoiceSearch}
                title="Tìm máy bằng giọng nói"
              >
                <Mic className="w-4 h-4" />
                {listeningVoice ? 'Đang nghe' : 'Giọng nói'}
              </GlassButton>
            </div>
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'in_stock', label: 'Còn hàng' },
                { id: 'sold', label: 'Đã bán' },
                { id: 'repairing', label: 'Đang sửa' },
                { id: 'has_images', label: 'Có hình ảnh' },
              ] as const
            ).map((f) => (
              <GlassButton
                key={f.id}
                size="sm"
                selected={statusFilter === f.id}
                onClick={() => setStatusFilter(f.id)}
              >
                {f.label}
              </GlassButton>
            ))}
          </div>
        )}
      </div>

      {subTab === 'machines' && (
        <>
          {filtered.length === 0 ? (
            <div className="liquid-glass-card rounded-3xl p-8 text-center space-y-3">
              <Package className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm text-slate-600">Chưa có máy móc nào trong kho.</p>
              <GlassButton selected onClick={openNewMachine}>
                <Plus className="w-4 h-4" />
                Nhập máy đầu tiên
              </GlassButton>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filtered.map((p) => {
                const daysInStock = Math.floor(
                  (Date.now() - new Date(p.importDate).getTime()) / 86_400_000
                );
                return (
                  <div
                    key={p.id}
                    onPointerDown={() => startLongPress(p.id)}
                    onPointerUp={cancelLongPress}
                    onPointerLeave={cancelLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextId(p.id);
                    }}
                    className="liquid-glass-card rounded-3xl p-4 relative select-none flex flex-col justify-between gap-3"
                  >
                    <div className="flex gap-3">
                      <div className="w-20 h-20 rounded-2xl overflow-hidden bg-white/70 border border-white shrink-0 flex items-center justify-center">
                        {p.images[0] ? (
                          <img
                            src={p.images[0]}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Package className="w-7 h-7 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-mono-num font-bold text-slate-800">
                            {p.machineCode}
                          </span>
                          <span>
                            {p.status === 'in_stock'
                              ? 'Còn hàng'
                              : p.status === 'sold'
                                ? 'Đã bán'
                                : 'Đang sửa'}
                          </span>
                        </div>
                        <div className="font-display text-base font-bold text-slate-900 truncate">
                          {p.name}
                        </div>
                        <div className="text-xs text-slate-600">
                          {p.brand} · {p.model} · SX {p.manufactureYear}
                        </div>
                        <div className="text-xs font-mono-num text-slate-700">
                          Vốn: {formatVND(p.costPrice)} · Bán:{' '}
                          <strong className="text-blue-700">{formatVND(p.sellPrice)}</strong>
                        </div>
                        {p.status === 'in_stock' && daysInStock >= 60 && (
                          <div className="text-[11px] font-semibold text-amber-700">
                            Tồn kho {daysInStock} ngày
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-900/10 flex items-center justify-between gap-2">
                      <GlassButton size="sm" onClick={() => setRepairProduct(p)}>
                        <Wrench className="w-3.5 h-3.5" />
                        Bảo dưỡng / Sửa ({p.repairHistory.length})
                      </GlassButton>
                      <button
                        type="button"
                        aria-label="Sửa hoặc xóa máy"
                        onClick={() => setContextId((x) => (x === p.id ? null : p.id))}
                        className="liquid-glass-idle min-h-[38px] min-w-[38px] rounded-xl inline-flex items-center justify-center cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>

                    {contextId === p.id && (
                      <div className="absolute right-4 top-12 z-30 liquid-glass-card rounded-2xl p-2 flex items-center gap-2 shadow-2xl border border-white">
                        <GlassButton size="sm" selected onClick={() => openEditMachine(p)}>
                          <Edit3 className="w-4 h-4" />
                          Sửa máy
                        </GlassButton>
                        <GlassButton
                          size="sm"
                          onClick={() => {
                            setContextId(null);
                            void repository.deleteProduct(p.id).catch((err: unknown) => {
                              appErrorManager.reportError('Xóa máy', err, {
                                fallbackAction: 'xóa máy khỏi kho',
                                settings,
                              });
                            });
                          }}
                          className="!text-rose-700"
                        >
                          <Trash2 className="w-4 h-4" />
                          Xóa máy
                        </GlassButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {subTab === 'suppliers' && (
        <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
          {suppliers.length === 0 ? (
            <p className="text-sm text-slate-600">Chưa có nhà cung cấp nào.</p>
          ) : (
            <div className="divide-y divide-slate-900/10">
              {suppliers.map((s) => (
                <div key={s.id} className="py-3 space-y-1">
                  <div className="font-display font-bold text-slate-900">
                    {s.name} · <span className="font-mono-num text-sm">{s.phone}</span>
                  </div>
                  <div className="text-xs text-slate-600">
                    {s.address} {s.specialties ? `· Chuyên: ${s.specialties}` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'logs' && (
        <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-2">
          {transactions.length === 0 ? (
            <p className="text-sm text-slate-600">Chưa có lịch sử xuất nhập kho.</p>
          ) : (
            <div className="divide-y divide-slate-900/10">
              {transactions.map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div>
                    <div className="font-semibold text-slate-900">
                      [{tx.machineCode}] {tx.productName}
                    </div>
                    <div className="text-xs text-slate-500">{tx.note}</div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className={tx.quantityDelta > 0 ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                      {tx.quantityDelta > 0 ? `+${tx.quantityDelta}` : tx.quantityDelta}
                    </div>
                    <div className="text-[11px] text-slate-500">{tx.occurredAt.slice(0, 10)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Machine Modal */}
      <GlassModal
        open={modalOpen}
        title={editing ? `Cập nhật máy · ${editing.machineCode}` : 'Nhập máy móc mới'}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveMachine} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tên máy *</label>
              <input
                type="text"
                required
                placeholder="Ví dụ: Máy may trụ 1 kim cào bơi Juki"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Hãng sản xuất</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Model</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Năm sản xuất</label>
              <input
                type="number"
                value={manufactureYear}
                onChange={(e) => setManufactureYear(Number(e.target.value))}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày nhập kho</label>
              <input
                type="date"
                value={importDate}
                onChange={(e) => setImportDate(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Giá nhập (VND)</label>
              <MoneyInput value={importPrice} onValueChange={setImportPrice} placeholder="0" ariaLabel="Giá nhập máy" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Giá vốn (VND)</label>
              <MoneyInput value={costPrice} onValueChange={setCostPrice} placeholder="0" ariaLabel="Giá vốn máy" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Giá bán (VND)</label>
              <MoneyInput
                value={sellPrice}
                onValueChange={(v) => {
                  setSellPrice(v);
                  if (sellPriceHint) setSellPriceHint('');
                }}
                onBlurValidate={handleSellPriceBlur}
                placeholder="0"
                ariaLabel="Giá bán máy"
              />
              {sellPriceHint && (
                <div className="text-[11px] font-semibold text-amber-700 mt-1">{sellPriceHint}</div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Trạng thái</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProductStatus)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="in_stock">Còn hàng</option>
                <option value="sold">Đã bán</option>
                <option value="repairing">Đang sửa</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nhà cung cấp</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- Chọn nhà cung cấp --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tình trạng máy</label>
              <input
                type="text"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Thông số kỹ thuật</label>
              <textarea
                rows={2}
                value={specs}
                onChange={(e) => setSpecs(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nhiều ảnh sản phẩm</label>
              <input
                type="file"
                multiple
                accept="image/*"
                onChange={handleImageUpload}
                className="block w-full text-xs text-slate-600"
              />
              {images.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {images.map((src, i) => (
                    <img key={i} src={src} alt="Sản phẩm" className="w-16 h-16 rounded-xl object-cover" />
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton onClick={() => setModalOpen(false)}>Hủy</GlassButton>
            <GlassButton type="submit" selected>
              Lưu máy
            </GlassButton>
          </div>
        </form>
      </GlassModal>

      {/* Supplier Modal */}
      <GlassModal
        open={supModalOpen}
        title="Thêm nhà cung cấp"
        onClose={() => setSupModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveSupplier} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Tên nhà cung cấp *"
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
            className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="tel"
            placeholder="Số điện thoại"
            value={supPhone}
            onChange={(e) => {
              setSupPhone(e.target.value);
              if (supPhoneHint) setSupPhoneHint('');
            }}
            onBlur={() => {
              if (!supPhone.trim()) return;
              const chk = validateVietnamesePhone(supPhone, false);
              if (!chk.valid) {
                setSupPhoneHint(chk.errorMessage || '');
                appErrorManager.reportValidation('SĐT nhà cung cấp', chk.errorMessage || '', chk.spokenMessage, settings, true);
              }
            }}
            className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
          />
          {supPhoneHint && <div className="text-[11px] font-semibold text-rose-700">{supPhoneHint}</div>}
          <input
            type="text"
            placeholder="Địa chỉ"
            value={supAddress}
            onChange={(e) => setSupAddress(e.target.value)}
            className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Chuyên dòng máy (VD: Máy dập thủy lực, máy may trụ)"
            value={supSpec}
            onChange={(e) => setSupSpec(e.target.value)}
            className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <GlassButton onClick={() => setSupModalOpen(false)}>Hủy</GlassButton>
            <GlassButton type="submit" selected>
              Lưu NCC
            </GlassButton>
          </div>
        </form>
      </GlassModal>

      {/* Repair Log Modal */}
      <GlassModal
        open={Boolean(repairProduct)}
        title={`Lịch sử sửa chữa · ${repairProduct?.name ?? ''}`}
        onClose={() => setRepairProduct(null)}
        maxWidthClass="max-w-lg"
      >
        {repairProduct && (
          <div className="space-y-3">
            {repairProduct.repairHistory.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {repairProduct.repairHistory.map((r) => (
                  <div key={r.id} className="p-2.5 rounded-xl bg-white/75 text-xs flex justify-between">
                    <div>
                      <div className="font-semibold text-slate-900">{r.description}</div>
                      <div className="text-slate-500">
                        {r.date} · {r.technician}
                      </div>
                    </div>
                    <div className="font-mono-num font-bold text-slate-800">{formatVND(r.cost)}</div>
                  </div>
                ))}
              </div>
            )}
            <form onSubmit={handleAddRepairLog} className="space-y-2.5 pt-2 border-t border-slate-900/10">
              <input
                type="text"
                required
                placeholder="Nội dung sửa chữa / thay phụ tùng"
                value={repairDesc}
                onChange={(e) => setRepairDesc(e.target.value)}
                className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <MoneyInput
                  value={repairCost}
                  onValueChange={setRepairCost}
                  placeholder="Chi phí (VND)"
                  ariaLabel="Chi phí sửa chữa"
                />
                <input
                  type="text"
                  placeholder="Thợ kỹ thuật"
                  value={repairTech}
                  onChange={(e) => setRepairTech(e.target.value)}
                  className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end">
                <GlassButton type="submit" selected>
                  Ghi nhận sửa chữa
                </GlassButton>
              </div>
            </form>
          </div>
        )}
      </GlassModal>
    </div>
  );
};
