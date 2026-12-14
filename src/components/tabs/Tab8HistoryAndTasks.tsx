import React, { useMemo, useState } from 'react';
import {
  Search,
  Trash2,
  ChevronDown,
  ChevronRight,
  Sparkles,
  CheckCircle2,
  XCircle,
  ShoppingBag,
  Eye,
  Send,
} from 'lucide-react';
import { GlassButton, GlassModal } from '../glass/LiquidGlassUI';
import { NotificationAppIcon3D } from '../glass/Icons3D';
import { formatVND } from '../../core/money/viMoneyReader';
import { repository } from '../../core/db/repository';
import { analyzePendingNotifications } from '../../core/tasks/taskAnalyzer';
import { queryNotificationHistoryByText, type HistoryQAResponse } from '../../core/tasks/historyQA';
import { appErrorManager } from '../../core/errors/appErrorManager';
import type { OrderDraftPrefill } from './Tab2Orders';
import type {
  AppSettings,
  AssistantTask,
  Customer,
  DepositWorkflowStatus,
  NotificationCategory,
  NotificationHistory,
  Order,
} from '../../types/domain';

interface Tab8HistoryAndTasksProps {
  notifications: NotificationHistory[];
  tasks: AssistantTask[];
  customers?: Customer[];
  orders?: Order[];
  settings: AppSettings;
  onCreateOrderFromTask: (prefill: OrderDraftPrefill) => void;
}

const WORKFLOW_STATUS_LABELS: Record<DepositWorkflowStatus, string> = {
  cho_xu_ly: 'Chờ xử lý',
  cho_bo_sung: 'Chờ bổ sung thông tin',
  cho_tao_don: 'Chờ tạo đơn',
  da_tao_don: 'Đã tạo đơn',
  da_xu_ly: 'Đã xử lý',
};

const SOURCE_LABELS: Record<NotificationCategory, string> = {
  zalo: 'Zalo',
  messenger: 'Messenger',
  sms: 'SMS',
  bank: 'Ngân hàng',
  other: 'Khác',
};

export const Tab8HistoryAndTasks: React.FC<Tab8HistoryAndTasksProps> = ({
  notifications,
  tasks,
  customers = [],
  orders = [],
  settings,
  onCreateOrderFromTask,
}) => {
  const [activeSection, setActiveSection] = useState<'tasks' | 'sources' | 'history' | 'qa'>('tasks');
  const [sourceFilter, setSourceFilter] = useState<'all' | NotificationCategory>('all');
  const [sourceSearch, setSourceSearch] = useState('');
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editCustName, setEditCustName] = useState('');
  const [editCustSource, setEditCustSource] = useState<NotificationCategory>('zalo');

  // History filters & pagination
  const [groupMode, setGroupMode] = useState<'day' | 'month' | 'year'>('day');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [appFilter, setAppFilter] = useState<string>('all');
  const [keyword, setKeyword] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(30);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Bulk delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<{
    label: string;
    action: () => Promise<void>;
  } | null>(null);

  // Original notification viewer modal
  const [viewingNotif, setViewingNotif] = useState<NotificationHistory | null>(null);

  // Task assistant state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState('');
  const [taskFilter, setTaskFilter] = useState<'pending' | 'all'>('pending');

  // Keyboard History Q&A state
  const [qaInput, setQaInput] = useState('');
  const [qaResult, setQaResult] = useState<HistoryQAResponse | null>(null);

  const handleAnalyzeNotifications = async () => {
    setAnalyzing(true);
    try {
      const res = await analyzePendingNotifications();
      setAnalysisStatus(
        res.newlyAnalyzed > 0
          ? `Đã phân tích ${res.newlyAnalyzed} thông báo mới và gợi ý ${res.tasksCreated} công việc.`
          : 'Tất cả thông báo hiện tại đã được phân tích (chống phân tích lặp).'
      );
    } catch (err: unknown) {
      appErrorManager.reportError('Phân tích thông báo', err, {
        fallbackAction: 'phân tích lịch sử thông báo',
        settings,
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOpenOriginalNotification = (notifId?: string) => {
    if (!notifId) return;
    const found = notifications.find((n) => n.id === notifId);
    if (found) {
      setViewingNotif(found);
      if (!found.isRead) void repository.markNotificationRead(found.id);
    }
  };

  const handleCreateOrderFromTask = async (task: AssistantTask) => {
    try {
      // Anti-duplication check before opening order form
      if (task.notificationId) {
        const existing = await repository.findOrderBySourceNotification(task.notificationId);
        if (existing) {
          setAnalysisStatus(`Thông báo này đã tạo đơn ${existing.orderCode} trước đó.`);
          return;
        }
      }
      onCreateOrderFromTask({
        taskId: task.id,
        customerName: task.customerName || '',
        customerPhone: task.phone || '',
        customerAddress: task.address || '',
        depositAmount: task.amount || 0,
        bankName: task.detectedBank || '',
        notes: `${task.description} (Từ ${task.sourceApp || 'Thông báo'})`,
        sourceNotificationId: task.notificationId,
        items: task.machineHint
          ? [
              {
                id: `ITM-${Date.now()}`,
                name: task.machineHint,
                quantity: 1,
                costPrice: 0,
                unitPrice: 0,
              },
            ]
          : undefined,
      });
    } catch (err: unknown) {
      appErrorManager.reportError('Tạo đơn từ gợi ý', err, {
        fallbackAction: 'tạo đơn hàng từ thông báo',
        settings,
      });
    }
  };

  const handleChangeWorkflowStatus = async (task: AssistantTask, nextWorkflow: DepositWorkflowStatus) => {
    const nextTaskStatus =
      nextWorkflow === 'da_tao_don' || nextWorkflow === 'da_xu_ly' ? 'done' : 'pending';
    await repository.saveTask({
      ...task,
      workflowStatus: nextWorkflow,
      status: nextTaskStatus,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveCustomerSourceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    await repository.updateCustomerClassification(editingCustomer.id, {
      name: editCustName,
      primarySource: editCustSource,
    });
    setEditingCustomer(null);
  };

  const handleAskQA = async (question: string, selectedPerson?: string) => {
    if (!question.trim()) {
      appErrorManager.reportValidation(
        'Hỏi đáp lịch sử',
        'Vui lòng nhập câu hỏi tìm kiếm lịch sử.',
        'Anh vui lòng nhập câu hỏi tìm kiếm lịch sử trước khi hỏi.',
        settings,
        true
      );
      return;
    }
    try {
      const res = await queryNotificationHistoryByText(question, selectedPerson);
      setQaResult(res);
    } catch (err: unknown) {
      appErrorManager.reportError('Hỏi đáp lịch sử', err, {
        fallbackAction: 'truy vấn lịch sử thông báo',
        settings,
      });
    }
  };

  const uniqueApps = useMemo(
    () => Array.from(new Set(notifications.map((n) => n.appName))),
    [notifications]
  );

  const groupedNotifications = useMemo(() => {
    const filtered = notifications
      .filter((n) => {
        if (appFilter !== 'all' && n.appName !== appFilter) return false;
        if (!keyword.trim()) return true;
        const q = keyword.toLowerCase();
        return (
          n.appName.toLowerCase().includes(q) ||
          n.sender.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortOrder === 'newest'
          ? b.receivedAt.localeCompare(a.receivedAt)
          : a.receivedAt.localeCompare(b.receivedAt)
      )
      .slice(0, visibleLimit);

    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayStr = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

    const groups = new Map<string, { label: string; rawKey: string; items: NotificationHistory[] }>();
    for (const n of filtered) {
      let rawKey = n.receivedAt.slice(0, 10);
      let label = rawKey;
      if (groupMode === 'day') {
        if (rawKey === todayStr) label = `Hôm nay (${rawKey})`;
        else if (rawKey === yesterdayStr) label = `Hôm qua (${rawKey})`;
        else label = `Ngày ${rawKey}`;
      } else if (groupMode === 'month') {
        rawKey = n.receivedAt.slice(0, 7);
        label = `Tháng ${rawKey}`;
      } else {
        rawKey = n.receivedAt.slice(0, 4);
        label = `Năm ${rawKey}`;
      }

      const existing = groups.get(rawKey) ?? { label, rawKey, items: [] };
      existing.items.push(n);
      groups.set(rawKey, existing);
    }

    return Array.from(groups.values());
  }, [notifications, appFilter, keyword, sortOrder, visibleLimit, groupMode]);

  const visibleTasks = tasks.filter((t) =>
    taskFilter === 'pending' ? t.status === 'pending' : true
  );

  return (
    <div className="space-y-4">
      {/* Header & Sub-navigation */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Lịch sử &amp; Trợ lý công việc
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Phân tích cọc, khách tiềm năng, công nợ, tiền vào/ra &amp; hỏi đáp lịch sử bằng bàn phím
            </p>
          </div>
          <GlassButton
            size="sm"
            selected
            onClick={() => void handleAnalyzeNotifications()}
            disabled={analyzing}
          >
            <Sparkles className="w-4 h-4" />
            {analyzing ? 'Đang phân tích...' : 'Phân tích thông báo'}
          </GlassButton>
        </div>

        <div className="flex flex-wrap gap-2">
          <GlassButton
            size="sm"
            selected={activeSection === 'tasks'}
            onClick={() => setActiveSection('tasks')}
          >
            Trợ lý công việc ({tasks.filter((t) => t.status === 'pending').length})
          </GlassButton>
          <GlassButton
            size="sm"
            selected={activeSection === 'sources'}
            onClick={() => setActiveSection('sources')}
          >
            Khách theo nguồn ({customers.length})
          </GlassButton>
          <GlassButton
            size="sm"
            selected={activeSection === 'history'}
            onClick={() => setActiveSection('history')}
          >
            Lịch sử thông báo ({notifications.length})
          </GlassButton>
          <GlassButton
            size="sm"
            selected={activeSection === 'qa'}
            onClick={() => setActiveSection('qa')}
          >
            Hỏi đáp lịch sử (Bàn phím)
          </GlassButton>
        </div>

        {analysisStatus && (
          <div className="text-xs font-medium text-slate-800 bg-white/75 rounded-xl px-3 py-2 border border-white">
            {analysisStatus}
          </div>
        )}
      </div>

      {/* SECTION D: TRỢ LÝ CÔNG VIỆC THÔNG MINH */}
      {activeSection === 'tasks' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <GlassButton
              size="sm"
              selected={taskFilter === 'pending'}
              onClick={() => setTaskFilter('pending')}
            >
              Chưa xử lý ({tasks.filter((t) => t.status === 'pending').length})
            </GlassButton>
            <GlassButton
              size="sm"
              selected={taskFilter === 'all'}
              onClick={() => setTaskFilter('all')}
            >
              Tất cả ({tasks.length})
            </GlassButton>
          </div>

          {visibleTasks.length === 0 ? (
            <div className="liquid-glass-card rounded-3xl p-8 text-center space-y-3">
              <p className="text-sm text-slate-600">
                Chưa có công việc gợi ý. Nhấn <strong>Phân tích thông báo</strong> để quét lịch sử thông báo hiện có.
              </p>
            </div>
          ) : (
            visibleTasks.map((task) => {
              const wfStatus: DepositWorkflowStatus =
                task.workflowStatus ||
                (task.orderId
                  ? 'da_tao_don'
                  : task.status === 'done'
                    ? 'da_xu_ly'
                    : 'cho_xu_ly');
              const isActionableOrder =
                (task.kind === 'deposit' ||
                  task.kind === 'potential_lead' ||
                  task.kind === 'bank_cashflow') &&
                wfStatus !== 'da_tao_don' &&
                task.status !== 'dismissed';

              return (
                <div key={task.id} className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>
                          {task.kind === 'deposit'
                            ? 'Tiền cọc / Đặt máy'
                            : task.kind === 'potential_lead'
                              ? 'Khách hàng tiềm năng'
                              : task.kind === 'receivable'
                                ? 'Khoản phải thu'
                                : task.kind === 'bank_cashflow'
                                  ? 'Biến động ngân hàng'
                                  : 'Lịch giao / sửa / bảo hành'}
                          {task.sourceApp ? ` · ${task.sourceApp}` : ''}
                          {task.detectedBank ? ` (${task.detectedBank})` : ''}
                          {task.sourceTime
                            ? ` · ${new Date(task.sourceTime).toLocaleString('vi-VN')}`
                            : ''}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                            wfStatus === 'da_tao_don'
                              ? 'bg-emerald-100 text-emerald-800'
                              : wfStatus === 'da_xu_ly'
                                ? 'bg-slate-200 text-slate-700'
                                : wfStatus === 'cho_tao_don'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {WORKFLOW_STATUS_LABELS[wfStatus]}
                        </span>
                        {task.mergedNotificationIds && task.mergedNotificationIds.length > 1 && (
                          <span className="text-[11px] font-semibold text-blue-700">
                            · Gộp {task.mergedNotificationIds.length} tin
                          </span>
                        )}
                      </div>
                      <div className="font-display text-base font-bold text-slate-900">
                        {task.title}
                      </div>
                      <p className="text-sm text-slate-700">{task.description}</p>
                      {task.address && (
                        <div className="text-xs text-slate-600">
                          Địa chỉ nhận/giao: <strong>{task.address}</strong>
                        </div>
                      )}
                      {((task.confirmedFields && task.confirmedFields.length > 0) ||
                        (task.unconfirmedFields && task.unconfirmedFields.length > 0)) && (
                        <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                          {(task.confirmedFields ?? []).slice(0, 4).map((f) => (
                            <span
                              key={f}
                              className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium"
                            >
                              Đã có: {f}
                            </span>
                          ))}
                          {(task.unconfirmedFields ?? []).slice(0, 3).map((f) => (
                            <span
                              key={f}
                              className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-medium"
                            >
                              Chưa xác nhận: {f}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    {typeof task.amount === 'number' && task.amount > 0 && (
                      <div className="font-mono-num text-base font-bold text-emerald-700 shrink-0">
                        {formatVND(task.amount)}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/10">
                    <div className="flex flex-wrap items-center gap-2">
                      {isActionableOrder && (
                        <GlassButton
                          size="sm"
                          selected
                          onClick={() => void handleCreateOrderFromTask(task)}
                        >
                          <ShoppingBag className="w-4 h-4" />
                          Tạo đơn hàng
                        </GlassButton>
                      )}
                      {task.notificationId && (
                        <GlassButton
                          size="sm"
                          onClick={() => handleOpenOriginalNotification(task.notificationId)}
                        >
                          <Eye className="w-4 h-4" />
                          Xem nội dung gốc
                        </GlassButton>
                      )}
                      {task.status === 'pending' && (
                        <>
                          <GlassButton
                            size="sm"
                            onClick={() => void handleChangeWorkflowStatus(task, 'da_xu_ly')}
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                            Đánh dấu đã xử lý
                          </GlassButton>
                          <GlassButton
                            size="sm"
                            onClick={() =>
                              void repository.saveTask({
                                ...task,
                                status: 'dismissed',
                                updatedAt: new Date().toISOString(),
                              })
                            }
                          >
                            <XCircle className="w-4 h-4 text-slate-600" />
                            Bỏ qua
                          </GlassButton>
                        </>
                      )}
                    </div>

                    <select
                      aria-label="Trạng thái quy trình cọc"
                      value={wfStatus}
                      onChange={(e) =>
                        void handleChangeWorkflowStatus(task, e.target.value as DepositWorkflowStatus)
                      }
                      className="liquid-glass-idle rounded-xl px-2.5 py-1.5 text-xs font-semibold min-h-[34px]"
                    >
                      {(Object.keys(WORKFLOW_STATUS_LABELS) as DepositWorkflowStatus[]).map((k) => (
                        <option key={k} value={k}>
                          {WORKFLOW_STATUS_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SECTION: PHÂN LOẠI KHÁCH HÀNG THEO NGUỒN TIN NHẮN */}
      {activeSection === 'sources' && (
        <div className="space-y-3">
          <div className="liquid-glass-card rounded-3xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  placeholder="Tìm tên khách hàng hoặc SĐT theo nguồn..."
                  value={sourceSearch}
                  onChange={(e) => setSourceSearch(e.target.value)}
                  className="w-full rounded-xl bg-white/90 border border-white pl-9 pr-3 py-2 text-sm min-h-[40px]"
                />
              </div>
              {(['all', 'zalo', 'messenger', 'sms', 'bank', 'other'] as const).map((src) => (
                <GlassButton
                  key={src}
                  size="sm"
                  selected={sourceFilter === src}
                  onClick={() => setSourceFilter(src)}
                >
                  {src === 'all' ? 'Tất cả nguồn' : SOURCE_LABELS[src]}
                </GlassButton>
              ))}
            </div>
          </div>

          {customers
            .filter((c) => {
              const custSources = c.sources ?? (c.primarySource ? [c.primarySource] : ['other']);
              if (sourceFilter !== 'all' && !custSources.includes(sourceFilter)) return false;
              if (!sourceSearch.trim()) return true;
              const q = sourceSearch.toLowerCase();
              return (
                c.name.toLowerCase().includes(q) ||
                c.phone.includes(q) ||
                c.address.toLowerCase().includes(q)
              );
            })
            .map((cust) => {
              const custSources =
                cust.sources && cust.sources.length > 0
                  ? cust.sources
                  : [cust.primarySource || 'other'];
              const custOrderCount = orders.filter((o) => o.customerId === cust.id && !o.isQuote).length;
              return (
                <div
                  key={cust.id}
                  className="liquid-glass-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-slate-900">
                        {cust.name}
                      </span>
                      {custSources.map((src) => (
                        <span
                          key={src}
                          className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-900 text-[11px] font-bold"
                        >
                          {SOURCE_LABELS[src]}
                        </span>
                      ))}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                      <span className="font-mono-num">{cust.phone || 'Chưa có SĐT'}</span>
                      <span>Đơn đã tạo: <strong>{custOrderCount}</strong></span>
                      <span>Tương tác: <strong>{cust.interactionCount ?? 0}</strong></span>
                    </div>
                    {cust.address && (
                      <div className="text-xs text-slate-600">{cust.address}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <GlassButton
                      size="sm"
                      onClick={() => {
                        setEditingCustomer(cust);
                        setEditCustName(cust.name);
                        setEditCustSource(cust.primarySource || custSources[0] || 'other');
                      }}
                    >
                      Sửa tên / nguồn
                    </GlassButton>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* SECTION A, B, C: FULL NOTIFICATION HISTORY + GROUPING + SAFE AUTO-DELETE */}
      {activeSection === 'history' && (
        <div className="space-y-3">
          <div className="liquid-glass-card rounded-3xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  placeholder="Lọc theo từ khóa..."
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  className="w-full rounded-xl bg-white/85 border border-white pl-9 pr-3 py-2 text-sm min-h-[40px]"
                />
              </div>
              <select
                value={appFilter}
                onChange={(e) => setAppFilter(e.target.value)}
                className="liquid-glass-idle rounded-xl px-3 py-2 text-xs font-semibold min-h-[40px]"
              >
                <option value="all">Tất cả ứng dụng</option>
                {uniqueApps.map((app) => (
                  <option key={app} value={app}>
                    {app}
                  </option>
                ))}
              </select>
              <GlassButton
                size="sm"
                selected={sortOrder === 'newest'}
                onClick={() => setSortOrder('newest')}
              >
                Mới nhất trước
              </GlassButton>
              <GlassButton
                size="sm"
                selected={sortOrder === 'oldest'}
                onClick={() => setSortOrder('oldest')}
              >
                Cũ nhất trước
              </GlassButton>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/10">
              <div className="flex flex-wrap items-center gap-2">
                {(['day', 'month', 'year'] as const).map((g) => (
                  <GlassButton
                    key={g}
                    size="sm"
                    selected={groupMode === g}
                    onClick={() => setGroupMode(g)}
                  >
                    {g === 'day' ? 'Theo ngày' : g === 'month' ? 'Theo tháng' : 'Theo năm'}
                  </GlassButton>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-semibold text-slate-700">Tự động xóa:</label>
                <select
                  value={settings.autoDeleteDays}
                  onChange={(e) =>
                    void repository.saveSettings({
                      ...settings,
                      autoDeleteDays: Number(e.target.value) as AppSettings['autoDeleteDays'],
                    })
                  }
                  className="liquid-glass-idle rounded-xl px-3 py-1.5 text-xs font-semibold min-h-[38px]"
                >
                  <option value={0}>Không tự động xóa</option>
                  <option value={7}>7 ngày</option>
                  <option value={15}>15 ngày</option>
                  <option value={30}>30 ngày</option>
                  <option value={60}>60 ngày</option>
                  <option value={90}>90 ngày</option>
                </select>
                {notifications.length > 0 && (
                  <GlassButton
                    size="sm"
                    onClick={() =>
                      setConfirmDelete({
                        label: `Xóa toàn bộ ${notifications.length} thông báo? Đơn hàng, khách hàng và công việc đã xác nhận vẫn được giữ nguyên.`,
                        action: () => repository.clearAllNotifications(),
                      })
                    }
                    className="!text-rose-700"
                  >
                    <Trash2 className="w-4 h-4" />
                    Xóa toàn bộ
                  </GlassButton>
                )}
              </div>
            </div>
          </div>

          {groupedNotifications.length === 0 ? (
            <div className="liquid-glass-card rounded-3xl p-8 text-center text-sm text-slate-600">
              Không có thông báo nào phù hợp.
            </div>
          ) : (
            groupedNotifications.map((group) => {
              const collapsed = Boolean(collapsedGroups[group.rawKey]);
              return (
                <div key={group.rawKey} className="liquid-glass-card rounded-3xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [group.rawKey]: !collapsed,
                        }))
                      }
                      className="flex items-center gap-2 font-display font-bold text-sm text-slate-900 cursor-pointer"
                    >
                      {collapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                      <span>
                        {group.label} ({group.items.length})
                      </span>
                    </button>
                    <GlassButton
                      size="sm"
                      onClick={() =>
                        setConfirmDelete({
                          label: `Xóa nhóm thông báo "${group.label}"? Dữ liệu kinh doanh đã xác nhận vẫn an toàn.`,
                          action: async () => {
                            await repository.deleteNotificationsByDate(group.rawKey);
                          },
                        })
                      }
                      className="!text-rose-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Xóa nhóm
                    </GlassButton>
                  </div>

                  {!collapsed && (
                    <div className="divide-y divide-slate-900/10">
                      {group.items.map((n) => (
                        <div key={n.id} className="py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                              <NotificationAppIcon3D
                                packageName={n.packageName}
                                category={n.category}
                                appName={n.appName}
                                className="w-7 h-7 shrink-0"
                              />
                              <span>{n.appName}</span>
                              {n.sender && <span>· {n.sender}</span>}
                              <span>·</span>
                              <span className="font-mono-num text-slate-500">
                                {new Date(n.receivedAt).toLocaleString('vi-VN')}
                              </span>
                            </div>
                            <p className="text-sm text-slate-900">{n.content}</p>
                          </div>
                          <button
                            type="button"
                            aria-label="Xóa thông báo này"
                            onClick={() => void repository.deleteNotification(n.id)}
                            className="min-h-[36px] min-w-[36px] rounded-xl text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {notifications.length > visibleLimit && (
            <div className="text-center">
              <GlassButton onClick={() => setVisibleLimit((v) => v + 30)}>
                Tải thêm lịch sử
              </GlassButton>
            </div>
          )}
        </div>
      )}

      {/* SECTION E: KEYBOARD HISTORY Q&A */}
      {activeSection === 'qa' && (
        <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-slate-900">
              Hỏi đáp lịch sử thông báo bằng bàn phím
            </h2>
            <p className="text-xs text-slate-600">
              Tìm kiếm nội bộ trực tiếp trên SQLite · Không gửi toàn bộ lịch sử ra ngoài · Không bịa dữ liệu
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAskQA(qaInput);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              placeholder="Ví dụ: Tháng này ai chuyển tiền cọc máy cho tôi?"
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              className="flex-1 rounded-xl bg-white/90 border border-white px-3.5 py-2.5 text-sm min-h-[44px]"
            />
            <GlassButton type="submit" selected>
              <Send className="w-4 h-4" />
              Hỏi
            </GlassButton>
          </form>

          <div className="flex flex-wrap gap-2">
            {[
              'Tháng này ai chuyển tiền cọc máy cho tôi?',
              'Có khách nào hỏi mua máy chưa trả lời không?',
              'Tìm thông báo chuyển khoản 5 triệu',
              'Có đơn hàng nào chưa xác nhận tiền cọc không?',
            ].map((sample) => (
              <GlassButton
                key={sample}
                size="sm"
                onClick={() => {
                  setQaInput(sample);
                  void handleAskQA(sample);
                }}
              >
                {sample}
              </GlassButton>
            ))}
          </div>

          {qaResult && (
            <div className="p-4 rounded-2xl bg-white/80 border border-white space-y-3">
              <div className="text-sm text-slate-900 whitespace-pre-line leading-relaxed">
                {qaResult.answer}
              </div>

              {qaResult.disambiguationNames && qaResult.disambiguationNames.length > 1 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {qaResult.disambiguationNames.map((name) => (
                    <GlassButton
                      key={name}
                      size="sm"
                      selected
                      onClick={() => void handleAskQA(qaInput, name)}
                    >
                      Chọn: {name}
                    </GlassButton>
                  ))}
                </div>
              )}

              {qaResult.matchedNotifications.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-900/10">
                  <div className="text-xs font-bold text-slate-700">
                    Mở nhanh thông báo gốc:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {qaResult.matchedNotifications.map((n) => (
                      <GlassButton
                        key={n.id}
                        size="sm"
                        onClick={() => setViewingNotif(n)}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {n.appName} · {n.sender || 'Thông báo'}
                      </GlassButton>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      <GlassModal
        open={Boolean(confirmDelete)}
        title="Xác nhận xóa lịch sử thông báo"
        onClose={() => setConfirmDelete(null)}
        maxWidthClass="max-w-md"
      >
        {confirmDelete && (
          <div className="space-y-4">
            <p className="text-sm text-slate-800">{confirmDelete.label}</p>
            <div className="flex justify-end gap-2">
              <GlassButton onClick={() => setConfirmDelete(null)}>Hủy</GlassButton>
              <GlassButton
                selected
                onClick={async () => {
                  try {
                    await confirmDelete.action();
                    setConfirmDelete(null);
                  } catch (err: unknown) {
                    appErrorManager.reportError('Xóa lịch sử thông báo', err, {
                      fallbackAction: 'xóa thông báo',
                      settings,
                    });
                  }
                }}
              >
                Xác nhận xóa
              </GlassButton>
            </div>
          </div>
        )}
      </GlassModal>

      {/* Original Notification Modal */}
      <GlassModal
        open={Boolean(viewingNotif)}
        title={`Thông báo gốc · ${viewingNotif?.appName ?? ''}`}
        onClose={() => setViewingNotif(null)}
        maxWidthClass="max-w-lg"
      >
        {viewingNotif && (
          <div className="space-y-2.5 text-sm text-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <NotificationAppIcon3D
                packageName={viewingNotif.packageName}
                category={viewingNotif.category}
                appName={viewingNotif.appName}
                className="w-7 h-7 shrink-0"
              />
              <div>
                Người gửi: <strong>{viewingNotif.sender || 'Không rõ'}</strong> · Thời gian gốc:{' '}
                <span className="font-mono-num">
                  {new Date(viewingNotif.receivedAt).toLocaleString('vi-VN')}
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white border border-slate-200 leading-relaxed">
              {viewingNotif.content}
            </div>
          </div>
        )}
      </GlassModal>

      {/* Edit Customer Name & Source Modal */}
      <GlassModal
        open={Boolean(editingCustomer)}
        title="Chỉnh sửa tên & nguồn khách hàng"
        onClose={() => setEditingCustomer(null)}
        maxWidthClass="max-w-md"
      >
        {editingCustomer && (
          <form onSubmit={(e) => void handleSaveCustomerSourceEdit(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên khách hàng
              </label>
              <input
                type="text"
                required
                value={editCustName}
                onChange={(e) => setEditCustName(e.target.value)}
                className="w-full rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nguồn tin nhắn chính
              </label>
              <select
                value={editCustSource}
                onChange={(e) => setEditCustSource(e.target.value as NotificationCategory)}
                className="w-full rounded-2xl bg-white border border-slate-300 px-3 py-2 text-sm"
              >
                {(Object.keys(SOURCE_LABELS) as NotificationCategory[]).map((src) => (
                  <option key={src} value={src}>
                    {SOURCE_LABELS[src]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <GlassButton onClick={() => setEditingCustomer(null)}>Hủy</GlassButton>
              <GlassButton type="submit" selected>
                Lưu phân loại
              </GlassButton>
            </div>
          </form>
        )}
      </GlassModal>
    </div>
  );
};
