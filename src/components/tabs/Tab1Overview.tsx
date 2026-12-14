import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Wallet,
  Package,
  AlertCircle,
  FileSpreadsheet,
  Plus,
  Trash2,
  Lightbulb,
  CloudSun,
  Volume2,
  MapPin,
} from 'lucide-react';
import { GlassButton, GlassModal, MoneyInput } from '../glass/LiquidGlassUI';
import { formatVND } from '../../core/money/viMoneyReader';
import { exportBusinessReportExcel } from '../../core/export/businessExports';
import { repository } from '../../core/db/repository';
import { fetchRealWeatherSnapshot, type WeatherForecastSnapshot } from '../../core/weather/weatherService';
import { locateCurrentGpsAddress } from '../../core/location/geoContacts';
import { ttsManager } from '../../core/bridge/nativeBridge';
import { appErrorManager } from '../../core/errors/appErrorManager';
import type { AppSettings, Customer, Expense, Order, Payment, Product, WarrantyRecord } from '../../types/domain';

interface Tab1OverviewProps {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  payments: Payment[];
  expenses: Expense[];
  warranties: WarrantyRecord[];
  settings: AppSettings;
  onNavigateOrders: () => void;
}

export const Tab1Overview: React.FC<Tab1OverviewProps> = ({
  orders,
  customers,
  products,
  payments,
  expenses,
  warranties,
  settings,
  onNavigateOrders,
}) => {
  const [weatherSnap, setWeatherSnap] = useState<WeatherForecastSnapshot | null>(null);
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [weatherErr, setWeatherErr] = useState('');
  const now = new Date();
  const [filterMode, setFilterMode] = useState<'all' | 'year' | 'month' | 'day'>('month');
  const [filterYear, setFilterYear] = useState<string>(String(now.getFullYear()));
  const [filterMonth, setFilterMonth] = useState<string>(now.toISOString().slice(0, 7));
  const [filterDay, setFilterDay] = useState<string>(now.toISOString().slice(0, 10));

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<Expense['category']>('operation');
  const [expAmount, setExpAmount] = useState(0);
  const [expMethod, setExpMethod] = useState<'cash' | 'transfer'>('cash');
  const [expDate, setExpDate] = useState(now.toISOString().slice(0, 10));

  const matchesDateFilter = (isoDate: string) => {
    if (filterMode === 'all') return true;
    if (filterMode === 'year') return isoDate.startsWith(filterYear);
    if (filterMode === 'month') return isoDate.startsWith(filterMonth);
    return isoDate.startsWith(filterDay);
  };

  const stats = useMemo(() => {
    const validOrders = orders.filter(
      (o) => !o.isQuote && o.status !== 'cancelled' && matchesDateFilter(o.orderDate)
    );
    const filteredExpenses = expenses.filter((e) => matchesDateFilter(e.expenseDate));
    const filteredPayments = payments.filter((p) => matchesDateFilter(p.paidAt));

    const totalRevenue = validOrders.reduce((s, o) => s + o.totalAmount, 0);
    const orderLevelProfit = validOrders.reduce((s, o) => s + o.profit, 0);
    const totalStandaloneExpenses = filteredExpenses.reduce((s, e) => s + e.amount, 0);
    // Strict profit rule: Revenue - Cost - Related Order Costs - Standalone Operating Expenses
    // Deposits are NEVER counted as profit; only recognized in cashflow received
    const netProfit = orderLevelProfit - totalStandaloneExpenses;
    const totalDebt = orders
      .filter((o) => !o.isQuote && o.status !== 'cancelled')
      .reduce((s, o) => s + Math.max(0, o.debtAmount), 0);

    const machinesSold = validOrders.reduce(
      (s, o) => s + o.items.reduce((q, i) => q + i.quantity, 0),
      0
    );
    const machinesInStock = products.filter((p) => p.status === 'in_stock').length;
    const pendingDelivery = orders.filter(
      (o) => !o.isQuote && o.status === 'pending_delivery'
    ).length;
    const unpaidOrders = orders.filter(
      (o) => !o.isQuote && o.status !== 'cancelled' && o.debtAmount > 0
    ).length;

    const cashIn = filteredPayments
      .filter((p) => p.method === 'cash')
      .reduce((s, p) => s + p.amount, 0);
    const bankIn = filteredPayments
      .filter((p) => p.method === 'transfer')
      .reduce((s, p) => s + p.amount, 0);

    return {
      totalRevenue,
      netProfit,
      totalExpenses:
        totalStandaloneExpenses +
        validOrders.reduce((s, o) => s + o.shippingFee + o.otherCosts, 0),
      totalDebt,
      machinesSold,
      machinesInStock,
      pendingDelivery,
      unpaidOrders,
      cashIn,
      bankIn,
      validOrders,
      filteredExpenses,
    };
  }, [orders, expenses, payments, products, filterMode, filterYear, filterMonth, filterDay]);

  // 6-month chart data computed from actual orders & expenses
  const chartData = useMemo(() => {
    const months: Array<{ key: string; label: string; revenue: number; profit: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `T${d.getMonth() + 1}`;
      const mOrders = orders.filter(
        (o) => !o.isQuote && o.status !== 'cancelled' && o.orderDate.startsWith(key)
      );
      const mExp = expenses
        .filter((e) => e.expenseDate.startsWith(key))
        .reduce((s, e) => s + e.amount, 0);
      const revenue = mOrders.reduce((s, o) => s + o.totalAmount, 0);
      const profit = mOrders.reduce((s, o) => s + o.profit, 0) - mExp;
      months.push({ key, label, revenue, profit });
    }
    const maxVal = Math.max(
      1,
      ...months.map((m) => Math.max(m.revenue, Math.abs(m.profit)))
    );
    return { months, maxVal };
  }, [orders, expenses]);

  // Real data-driven business suggestions
  const suggestions = useMemo(() => {
    const list: string[] = [];
    const oldStock = products.filter((p) => {
      if (p.status !== 'in_stock') return false;
      const days = (Date.now() - new Date(p.importDate).getTime()) / 86_400_000;
      return days >= 60;
    });
    if (oldStock.length > 0) {
      list.push(
        `Có ${oldStock.length} máy tồn kho trên 60 ngày (${oldStock
          .slice(0, 2)
          .map((m) => m.name)
          .join(', ')}). Nên đẩy báo giá hoặc ưu đãi giao lắp.`
      );
    }
    if (stats.unpaidOrders > 0) {
      list.push(
        `Đang có ${stats.unpaidOrders} đơn chưa thu đủ với tổng công nợ ${formatVND(
          stats.totalDebt
        )}. Kiểm tra lịch hẹn thu tiền tại tab Đơn hàng.`
      );
    }
    if (stats.pendingDelivery > 0) {
      list.push(`Có ${stats.pendingDelivery} đơn đang chờ giao máy cho khách.`);
    }
    const expiringWarranties = warranties.filter((w) => {
      const diff = (new Date(w.endDate).getTime() - Date.now()) / 86_400_000;
      return diff >= 0 && diff <= 30;
    });
    if (expiringWarranties.length > 0) {
      list.push(
        `Có ${expiringWarranties.length} máy sắp hết bảo hành trong 30 ngày tới — nên nhắn chăm sóc và bảo dưỡng định kỳ.`
      );
    }
    if (list.length === 0) {
      list.push(
        orders.length === 0
          ? 'Chưa có đơn hàng nào. Hãy tạo đơn đầu tiên hoặc nhập máy vào kho để hệ thống tự động phân tích doanh thu và lợi nhuận.'
          : 'Các chỉ số vận hành hiện tại ổn định: tồn kho và công nợ đều trong tầm kiểm soát.'
      );
    }
    return list;
  }, [products, stats, warranties, orders.length]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim()) {
      appErrorManager.reportValidation(
        'Ghi chi phí',
        'Vui lòng nhập tên khoản chi.',
        'Anh vui lòng nhập tên khoản chi trước khi lưu.',
        settings,
        true
      );
      return;
    }
    if (!Number.isFinite(expAmount) || expAmount <= 0) {
      appErrorManager.reportValidation(
        'Ghi chi phí',
        'Số tiền chi phải lớn hơn 0 đồng.',
        'Số tiền chi phí chưa hợp lệ, vui lòng nhập lớn hơn không.',
        settings,
        true
      );
      return;
    }
    try {
      await repository.saveExpense({
        title: expTitle.trim(),
        category: expCategory,
        amount: expAmount,
        method: expMethod,
        expenseDate: expDate,
        notes: '',
      });
      setExpTitle('');
      setExpAmount(0);
      setExpenseModalOpen(false);
    } catch (err: unknown) {
      appErrorManager.reportError('Ghi chi phí', err, { fallbackAction: 'lưu khoản chi phí', settings });
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Date Filter + Export */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Tổng quan kinh doanh
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Vĩ Lương Business · Số liệu thực tế từ SQLite nội bộ
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton size="sm" onClick={() => setExpenseModalOpen(true)}>
              <Plus className="w-4 h-4" />
              Ghi chi phí
            </GlassButton>
            <GlassButton
              size="sm"
              selected
              onClick={() => {
                try {
                  exportBusinessReportExcel({
                    orders,
                    customers,
                    products,
                    payments,
                    expenses,
                  });
                } catch (err: unknown) {
                  appErrorManager.reportError('Xuất Excel', err, {
                    fallbackAction: 'xuất báo cáo Excel',
                    settings,
                  });
                }
              }}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Xuất Excel
            </GlassButton>
          </div>
        </div>

        {/* Date filter bar */}
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'day', 'month', 'year'] as const).map((mode) => (
            <GlassButton
              key={mode}
              size="sm"
              selected={filterMode === mode}
              onClick={() => setFilterMode(mode)}
            >
              {mode === 'all'
                ? 'Tất cả'
                : mode === 'day'
                  ? 'Theo ngày'
                  : mode === 'month'
                    ? 'Theo tháng'
                    : 'Theo năm'}
            </GlassButton>
          ))}
          {filterMode === 'day' && (
            <input
              type="date"
              value={filterDay}
              onChange={(e) => setFilterDay(e.target.value)}
              className="liquid-glass-idle rounded-xl px-3 py-2 text-xs font-medium min-h-[40px]"
            />
          )}
          {filterMode === 'month' && (
            <input
              type="month"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="liquid-glass-idle rounded-xl px-3 py-2 text-xs font-medium min-h-[40px]"
            />
          )}
          {filterMode === 'year' && (
            <input
              type="number"
              min={2020}
              max={2035}
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className="liquid-glass-idle rounded-xl px-3 py-2 text-xs font-medium w-28 min-h-[40px]"
            />
          )}
        </div>

        {/* Live GPS Weather & Voice Alert Briefing */}
        <div className="p-3.5 rounded-2xl bg-white/60 border border-white space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <CloudSun className="w-4 h-4 text-sky-600" />
              <span>
                {weatherSnap
                  ? weatherSnap.summaryText
                  : `Thời tiết ${settings.weatherCity} & Cảnh báo thời gian thực`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <GlassButton
                size="sm"
                onClick={async () => {
                  setWeatherBusy(true);
                  setWeatherErr('');
                  try {
                    const gps = await locateCurrentGpsAddress(settings.serverBaseUrl);
                    const updatedSettings = {
                      ...settings,
                      weatherLat: gps.lat,
                      weatherLon: gps.lng,
                      weatherCity: gps.city || settings.weatherCity,
                    };
                    await repository.saveSettings(updatedSettings);
                    const snap = await fetchRealWeatherSnapshot(updatedSettings, orders, warranties);
                    setWeatherSnap(snap);
                  } catch (err: unknown) {
                    const entry = appErrorManager.reportError('GPS Vị trí', err, {
                      fallbackAction: 'bắt vị trí GPS thời tiết',
                      settings,
                    });
                    setWeatherErr(entry.userMessage);
                  } finally {
                    setWeatherBusy(false);
                  }
                }}
                disabled={weatherBusy}
              >
                <MapPin className="w-3.5 h-3.5" />
                GPS Vị trí
              </GlassButton>
              <GlassButton
                size="sm"
                selected
                onClick={async () => {
                  setWeatherBusy(true);
                  setWeatherErr('');
                  try {
                    const snap = await fetchRealWeatherSnapshot(settings, orders, warranties);
                    setWeatherSnap(snap);
                    ttsManager.enqueue({
                      text: snap.spokenBriefing,
                      priority: 'assistant',
                      rate: settings.ttsRate,
                      volume: settings.ttsVolume,
                      voiceId: settings.ttsVoiceId,
                    });
                  } catch (err: unknown) {
                    const entry = appErrorManager.reportError('Thời tiết & Cảnh báo', err, {
                      fallbackAction: 'tải dự báo thời tiết',
                      settings,
                    });
                    setWeatherErr(entry.userMessage);
                  } finally {
                    setWeatherBusy(false);
                  }
                }}
                disabled={weatherBusy}
              >
                <Volume2 className="w-3.5 h-3.5" />
                {weatherBusy ? 'Đang tải...' : 'Đọc thời tiết & Cảnh báo'}
              </GlassButton>
            </div>
          </div>
          {weatherSnap && weatherSnap.alerts.length > 0 && (
            <div className="text-xs text-amber-800 space-y-1">
              {weatherSnap.alerts.map((al, i) => (
                <div key={i}>• {al}</div>
              ))}
            </div>
          )}
          {weatherErr && <div className="text-xs text-rose-700">{weatherErr}</div>}
        </div>
      </div>

      {/* 8 KPI Cards (Revenue vs Profit strictly separated!) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Tổng doanh thu</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 font-mono-num text-lg sm:text-xl font-bold text-slate-900">
            {formatVND(stats.totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Giá trị bán đơn đã chốt
          </div>
        </div>

        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Lợi nhuận thực</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div
            className={`mt-2 font-mono-num text-lg sm:text-xl font-bold ${
              stats.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatVND(stats.netProfit)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Bán − Vốn − Chi phí
          </div>
        </div>

        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Tổng chi phí</span>
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono-num text-lg sm:text-xl font-bold text-slate-900">
            {formatVND(stats.totalExpenses)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Vận chuyển &amp; vận hành
          </div>
        </div>

        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Công nợ khách</span>
            <AlertCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 font-mono-num text-lg sm:text-xl font-bold text-rose-700">
            {formatVND(stats.totalDebt)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.unpaidOrders} đơn chưa thu đủ
          </div>
        </div>

        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-600">Số máy đã bán</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-slate-900">
            {stats.machinesSold}
          </div>
        </div>

        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Máy tồn kho</span>
            <Package className="w-4 h-4 text-slate-600" />
          </div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-slate-900">
            {stats.machinesInStock}
          </div>
        </div>

        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-600">Đơn chưa giao</div>
          <div className="mt-1.5 font-mono-num text-2xl font-bold text-amber-700">
            {stats.pendingDelivery}
          </div>
        </div>

        <div className="liquid-glass-card rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-600">Tiền mặt / CK đã thu</div>
          <div className="mt-1 font-mono-num text-xs font-semibold text-slate-800 space-y-0.5">
            <div>TM: {formatVND(stats.cashIn)}</div>
            <div>CK: {formatVND(stats.bankIn)}</div>
          </div>
        </div>
      </div>

      {/* Revenue vs Profit Chart + Real Business Suggestions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-base font-bold text-slate-900">
              Biểu đồ Doanh thu &amp; Lợi nhuận (6 tháng gần nhất)
            </h2>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" />
                Doanh thu
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                Lợi nhuận
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-2 sm:gap-4 items-end h-48 pt-4 border-b border-slate-900/10 pb-2">
            {chartData.months.map((m) => {
              const revH = Math.round((m.revenue / chartData.maxVal) * 140);
              const profH = Math.round((Math.max(0, m.profit) / chartData.maxVal) * 140);
              return (
                <div key={m.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="flex items-end gap-1 h-[145px]">
                    <div
                      title={`Doanh thu ${m.label}: ${formatVND(m.revenue)}`}
                      className="w-4 sm:w-6 rounded-t-lg bg-gradient-to-t from-blue-600 to-sky-400 transition-all"
                      style={{ height: `${Math.max(4, revH)}px` }}
                    />
                    <div
                      title={`Lợi nhuận ${m.label}: ${formatVND(m.profit)}`}
                      className="w-4 sm:w-6 rounded-t-lg bg-gradient-to-t from-emerald-600 to-teal-400 transition-all"
                      style={{ height: `${Math.max(4, profH)}px` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-slate-700 font-mono-num">
                    {m.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Business Insights */}
        <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Lightbulb className="w-5 h-5 text-amber-600" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Gợi ý kinh doanh
              </h2>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-700">
              {suggestions.map((s, idx) => (
                <li
                  key={idx}
                  className="p-3 rounded-2xl bg-white/60 border border-white/80 leading-relaxed"
                >
                  {s}
                </li>
              ))}
            </ul>
          </div>
          <GlassButton selected onClick={onNavigateOrders} className="w-full">
            Đi tới Quản lý đơn hàng
          </GlassButton>
        </div>
      </div>

      {/* Expense List for Period */}
      {stats.filteredExpenses.length > 0 && (
        <div className="liquid-glass-card rounded-3xl p-4 sm:p-5">
          <h2 className="font-display text-base font-bold text-slate-900 mb-3">
            Chi phí đã ghi nhận ({stats.filteredExpenses.length})
          </h2>
          <div className="divide-y divide-slate-900/10">
            {stats.filteredExpenses.map((exp) => (
              <div key={exp.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">{exp.title}</div>
                  <div className="text-xs text-slate-500">
                    {exp.expenseDate} · {exp.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono-num text-sm font-bold text-slate-900">
                    {formatVND(exp.amount)}
                  </span>
                  <button
                    type="button"
                    aria-label="Xóa chi phí"
                    onClick={() => {
                      void repository.deleteExpense(exp.id).catch((err: unknown) => {
                        appErrorManager.reportError('Xóa chi phí', err, {
                          fallbackAction: 'xóa khoản chi phí',
                          settings,
                        });
                      });
                    }}
                    className="min-h-[36px] min-w-[36px] rounded-xl text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <GlassModal
        open={expenseModalOpen}
        title="Ghi nhận chi phí mới"
        onClose={() => setExpenseModalOpen(false)}
      >
        <form onSubmit={handleSaveExpense} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tên khoản chi</label>
            <input
              type="text"
              required
              placeholder="Ví dụ: Thuê xe tải giao máy Bình Dương"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              className="w-full rounded-xl bg-white/80 border border-slate-300 px-3 py-2.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Số tiền (VND)</label>
              <MoneyInput
                value={expAmount}
                onValueChange={setExpAmount}
                placeholder="500.000"
                required
                ariaLabel="Số tiền chi phí"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày chi</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full rounded-xl bg-white/80 border border-slate-300 px-3 py-2.5 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <GlassButton
              selected={expMethod === 'cash'}
              onClick={() => setExpMethod('cash')}
              className="w-full"
            >
              Tiền mặt
            </GlassButton>
            <GlassButton
              selected={expMethod === 'transfer'}
              onClick={() => setExpMethod('transfer')}
              className="w-full"
            >
              Chuyển khoản
            </GlassButton>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <GlassButton onClick={() => setExpenseModalOpen(false)}>Hủy</GlassButton>
            <GlassButton type="submit" selected>
              Lưu chi phí
            </GlassButton>
          </div>
        </form>
      </GlassModal>
    </div>
  );
};
