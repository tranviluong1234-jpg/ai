import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, ShoppingBag, X } from 'lucide-react';
import {
  createDefaultSettings,
  repository,
} from './core/db/repository';
import {
  initGoogleAuth,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  type GoogleAccountState,
} from './core/sync/googleWorkspaceSync';
import {
  floatingAlertManager,
  isNativeAndroidApk,
  ttsManager,
  type DepositFloatingAlertData,
  type FloatingAlert,
} from './core/bridge/nativeBridge';
import { shouldHideBottomNavForVirtualKeyboard } from './core/bridge/runtimeEnv';
import { appErrorManager } from './core/errors/appErrorManager';
import { processIncomingNotification } from './core/tasks/taskAnalyzer';
import { formatVND } from './core/money/viMoneyReader';
import { useApplyLiquidTheme } from './components/glass/LiquidGlassUI';
import { TabIcon3D } from './components/glass/Icons3D';
import { PersistentMediaPlayer } from './components/media/PersistentMediaPlayer';
import defaultBrandLogo from './assets/images/brand_logo_viluong_1797144662812.jpg';
import { Tab1Overview } from './components/tabs/Tab1Overview';
import { Tab2Orders, type OrderDraftPrefill } from './components/tabs/Tab2Orders';
import { Tab3Customers } from './components/tabs/Tab3Customers';
import { Tab4Inventory } from './components/tabs/Tab4Inventory';
import { Tab5Assistant } from './components/tabs/Tab5Assistant';
import { Tab6Web } from './components/tabs/Tab6Web';
import { Tab7NotificationReader } from './components/tabs/Tab7NotificationReader';
import { Tab8HistoryAndTasks } from './components/tabs/Tab8HistoryAndTasks';
import { Tab9Settings } from './components/tabs/Tab9Settings';
import type {
  AppSettings,
  AssistantConversation,
  AssistantTask,
  BrowserHistoryEntry,
  Customer,
  Employee,
  Expense,
  InventoryTransaction,
  NotificationHistory,
  Order,
  Payment,
  Product,
  Supplier,
  SyncLog,
  TabId,
  WarrantyRecord,
} from './types/domain';

interface TabDef {
  id: TabId;
  label: string;
}

const TABS: TabDef[] = [
  { id: 'overview', label: 'Tổng quan' },
  { id: 'orders', label: 'Đơn hàng' },
  { id: 'customers', label: 'Khách' },
  { id: 'inventory', label: 'Kho hàng' },
  { id: 'assistant', label: 'Trợ lý AI' },
  { id: 'web', label: 'Web' },
  { id: 'notifications', label: 'Đọc TB' },
  { id: 'history', label: 'Lịch sử' },
  { id: 'settings', label: 'Cài đặt' },
];

function shouldIgnoreSwipeTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'OPTION' ||
    tag === 'BUTTON' ||
    tag === 'A' ||
    tag === 'LABEL' ||
    tag === 'IFRAME'
  ) {
    return true;
  }
  if (
    el.closest(
      'input, textarea, select, button, a, label, iframe, [role="dialog"], [role="slider"], [role="switch"], [role="button"], .overflow-x-auto, .no-swipe'
    )
  ) {
    return true;
  }
  return false;
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('assistant');

  // Shared SQLite-backed state
  const [settings, setSettings] = useState<AppSettings>(createDefaultSettings);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [warranties, setWarranties] = useState<WarrantyRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationHistory[]>([]);
  const [tasks, setTasks] = useState<AssistantTask[]>([]);
  const [conversations, setConversations] = useState<AssistantConversation[]>([]);
  const [browserHistory, setBrowserHistory] = useState<BrowserHistoryEntry[]>([]);
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [syncQueueCount, setSyncQueueCount] = useState(0);
  const [employees, setEmployees] = useState<Employee[]>([]);

  // Cross-tab workflow states
  const [orderPrefill, setOrderPrefill] = useState<OrderDraftPrefill | null>(null);
  const [pendingWebUrl, setPendingWebUrl] = useState<string | null>(null);
  const [googleAccount, setGoogleAccount] = useState<GoogleAccountState | null>(null);
  const [floatingAlert, setFloatingAlert] = useState<FloatingAlert | null>(null);
  const [isKeyboardActive, setIsKeyboardActive] = useState(false);

  // Horizontal swipe gesture tracking + coalesced SQLite reload guards
  const swipeStartRef = useRef<{ x: number; y: number; time: number; ignore: boolean } | null>(null);
  const baseViewportHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 800
  );
  const reloadInFlightRef = useRef(false);
  const reloadQueuedRef = useRef(false);

  useApplyLiquidTheme(settings.themeColor, settings.glassOpacity, settings.reduceMotion);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let blurTimer: number | null = null;
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      if (el.tagName === 'TEXTAREA') return true;
      if (el.tagName === 'INPUT') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['range', 'checkbox', 'radio', 'file', 'button', 'submit', 'color'].includes(type);
      }
      return Boolean(el.isContentEditable);
    };

    const syncViewportKeyboard = (forceFocused?: boolean) => {
      const vv = window.visualViewport;
      const currentH = vv ? vv.height : window.innerHeight;
      const focusedEditable =
        typeof forceFocused === 'boolean' ? forceFocused : isEditableTarget(document.activeElement);
      const hasCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
      const nativeApk = isNativeAndroidApk();

      if (!focusedEditable) {
        baseViewportHeightRef.current = currentH;
      } else if (currentH > baseViewportHeightRef.current) {
        baseViewportHeightRef.current = currentH;
      }

      const visualViewportGap = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      setIsKeyboardActive(
        shouldHideBottomNavForVirtualKeyboard({
          viewportWidth: window.innerWidth,
          viewportHeight: currentH,
          visualViewportGap,
          baselineHeight: baseViewportHeightRef.current,
          focusedEditable,
          hasCoarsePointer,
          isNativeApk: nativeApk,
        })
      );
    };

    const onFocusIn = (ev: FocusEvent) => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (isEditableTarget(ev.target)) {
        syncViewportKeyboard(true);
      }
    };

    const onFocusOut = () => {
      blurTimer = window.setTimeout(() => syncViewportKeyboard(false), 120);
    };

    const onResize = () => syncViewportKeyboard();

    syncViewportKeyboard();
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', onResize);
    window.addEventListener('resize', onResize);

    return () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const loadAllFromSqlite = useCallback(async () => {
    if (reloadInFlightRef.current) {
      reloadQueuedRef.current = true;
      return;
    }
    reloadInFlightRef.current = true;
    try {
      do {
        reloadQueuedRef.current = false;
        const [
          st,
          ord,
          cus,
          prd,
          sup,
          txs,
          pay,
          exp,
          war,
          ntf,
          tsk,
          conv,
          webH,
          sLogs,
          qCnt,
          emps,
        ] = await Promise.all([
          repository.getSettings(),
          repository.getOrders(),
          repository.getCustomers(),
          repository.getProducts(),
          repository.getSuppliers(),
          repository.getInventoryTransactions(),
          repository.getPayments(),
          repository.getExpenses(),
          repository.getWarranties(),
          repository.getNotifications(),
          repository.getTasks(),
          repository.getConversations(),
          repository.getBrowserHistory(),
          repository.getSyncLogs(),
          repository.getSyncQueueCount(),
          repository.getEmployees(),
        ]);

        setSettings(st);
        setOrders(ord);
        setCustomers(cus);
        setProducts(prd);
        setSuppliers(sup);
        setTransactions(txs);
        setPayments(pay);
        setExpenses(exp);
        setWarranties(war);
        setNotifications(ntf);
        setTasks(tsk);
        setConversations(conv);
        setBrowserHistory(webH);
        setSyncLogs(sLogs);
        setSyncQueueCount(qCnt);
        setEmployees(emps);
      } while (reloadQueuedRef.current);
    } catch (err) {
      console.error('[ViLuong] Failed to refresh state from SQLite:', err);
    } finally {
      reloadInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        await repository.init();
        if (!mounted) return;
        await loadAllFromSqlite();
        if (mounted) setReady(true);
      } catch (err: unknown) {
        if (mounted) {
          setInitError(err instanceof Error ? err.message : 'Không thể khởi tạo cơ sở dữ liệu.');
        }
      }
    })();

    const unsubRepo = repository.subscribe(() => {
      void loadAllFromSqlite();
    });
    const unsubAuth = initGoogleAuth((acc) => {
      setGoogleAccount(acc);
    });
    const unsubAlert = floatingAlertManager.subscribe((alt) => {
      setFloatingAlert(alt);
    });

    const handleNativeNotification = (ev: Event) => {
      const detail = (ev as CustomEvent<{ packageName?: string; title?: string; content?: string; postTime?: number }>).detail;
      if (!detail?.content) return;
      void (async () => {
        const currentSettings = await repository.getSettings();
        const rule = currentSettings.notificationApps.find((a) => a.packageName === detail.packageName);
        const appName = rule?.appName || detail.title || detail.packageName || 'Ứng dụng';
        const category = rule?.category || 'other';
        const { notification, isDuplicate } = await repository.addNotification({
          packageName: detail.packageName || 'android.notification',
          appName,
          sender: detail.title || '',
          title: detail.title || appName,
          content: detail.content || '',
          receivedAt: detail.postTime ? new Date(detail.postTime).toISOString() : new Date().toISOString(),
          isRead: false,
          category,
        });
        if (!isDuplicate) {
          const processed = await processIncomingNotification(notification);
          if (processed.isDepositAlert) {
            floatingAlertManager.showDepositAlert({
              notificationId: notification.id,
              taskId: processed.task?.id,
              customerName: processed.task?.customerName || processed.analysis.detectedCustomerName,
              phone: processed.task?.phone || processed.analysis.detectedPhone,
              address: processed.task?.address || processed.analysis.detectedAddress,
              amount: processed.task?.amount || processed.analysis.detectedAmount,
              bankName: processed.task?.detectedBank || processed.analysis.detectedBank,
              machineHint: processed.task?.machineHint || processed.analysis.detectedMachine,
              sourceApp: notification.appName,
              sourceCategory: notification.category,
              receivedAt: notification.receivedAt,
              originalContent: notification.content,
              workflowStatus: processed.task?.workflowStatus,
              confirmedFields: processed.task?.confirmedFields || processed.analysis.confirmedFields || [],
              unconfirmedFields: processed.task?.unconfirmedFields || processed.analysis.unconfirmedFields || [],
            });
          }
        }
        const hour = new Date().getHours();
        const isAllowedByMasterAndHour =
          currentSettings.notificationsEnabled &&
          (currentSettings.readInDndHours || currentSettings.activeHours.includes(hour));
        if (!isDuplicate && (!rule || rule.enabled) && isAllowedByMasterAndHour) {
          const speechParts: string[] = [];
          if (currentSettings.readAppName) speechParts.push(`Thông báo từ ${notification.appName}`);
          if (currentSettings.readSender && notification.sender) speechParts.push(`của ${notification.sender}`);
          if (currentSettings.readContent) speechParts.push(notification.content);
          ttsManager.enqueue({
            text: speechParts.join(', '),
            priority: 'notification',
            rate: currentSettings.ttsRate,
            volume: currentSettings.ttsVolume,
            voiceId: currentSettings.ttsVoiceId,
          });
        }
      })();
    };
    window.addEventListener('viluong-native-notification', handleNativeNotification);

    return () => {
      mounted = false;
      unsubRepo();
      unsubAuth();
      unsubAlert();
      window.removeEventListener('viluong-native-notification', handleNativeNotification);
    };
  }, [loadAllFromSqlite]);

  const handleGoogleLogin = async () => {
    try {
      const acc = await signInWithGoogleWorkspace();
      setGoogleAccount(acc);
      floatingAlertManager.show('Google Workspace', `Đã đăng nhập ${acc.email || ''}`, 'info');
    } catch (err: unknown) {
      appErrorManager.reportError('Google Workspace', err, {
        fallbackAction: 'đăng nhập Google Workspace',
        settings,
      });
    }
  };

  const handleGoogleLogout = async () => {
    await signOutGoogleWorkspace();
    setGoogleAccount(null);
    floatingAlertManager.show('Google Workspace', 'Đã đăng xuất tài khoản Google.', 'info');
  };

  const handleCreateOrderFromDepositBubble = async (data: DepositFloatingAlertData) => {
    try {
      const dup = await repository.findOrderBySourceNotification(data.notificationId);
      if (dup) {
        floatingAlertManager.show(
          'Đơn hàng đã tồn tại',
          `Thông báo này đã tạo đơn ${dup.orderCode} trước đó.`,
          'warning'
        );
        return;
      }
      setOrderPrefill({
        taskId: data.taskId,
        customerName: data.customerName || '',
        customerPhone: data.phone || '',
        customerAddress: data.address || '',
        depositAmount: data.amount || 0,
        bankName: data.bankName || '',
        notes: `${data.originalContent} (Từ ${data.sourceApp}${data.bankName ? ' · ' + data.bankName : ''})`,
        sourceNotificationId: data.notificationId,
        items: data.machineHint
          ? [
              {
                id: `ITM-${Date.now()}`,
                name: data.machineHint,
                quantity: 1,
                costPrice: 0,
                unitPrice: 0,
              },
            ]
          : undefined,
      });
      floatingAlertManager.setMinimized(true);
      setActiveTab('orders');
    } catch (err: unknown) {
      appErrorManager.reportError('Tạo đơn từ cọc', err, {
        fallbackAction: 'mở mẫu đơn từ thông báo cọc',
        settings,
      });
    }
  };

  const commitSwipe = (dx: number, dy: number, elapsedMs: number) => {
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    // Responsive horizontal swipe across 9 tabs without colliding with vertical scrolling
    if (absDx < 52) return;
    if (absDy > absDx * 0.72) return;
    if (elapsedMs > 900) return;

    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (dx < 0 && idx < TABS.length - 1) {
      setActiveTab(TABS[idx + 1].id);
    } else if (dx > 0 && idx > 0) {
      setActiveTab(TABS[idx - 1].id);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
      ignore: shouldIgnoreSwipeTarget(e.target),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.ignore || e.changedTouches.length === 0) return;
    commitSwipe(
      e.changedTouches[0].clientX - start.x,
      e.changedTouches[0].clientY - start.y,
      Date.now() - start.time
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    swipeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
      ignore: shouldIgnoreSwipeTarget(e.target),
    };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.ignore) return;
    commitSwipe(e.clientX - start.x, e.clientY - start.y, Date.now() - start.time);
  };

  if (!ready) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="liquid-glass-card rounded-3xl px-6 py-5 text-center space-y-3 max-w-md">
          <div className="font-display font-bold text-lg text-slate-900">
            Vĩ Lương Business
          </div>
          {initError ? (
            <>
              <div className="text-xs text-rose-700">{initError}</div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="liquid-glass-active min-h-[40px] px-4 py-2 rounded-2xl text-xs font-semibold cursor-pointer"
              >
                <span className="relative z-10">Thử tải lại</span>
              </button>
            </>
          ) : (
            <div className="text-xs text-slate-600">Đang khởi tạo cơ sở dữ liệu SQLite...</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-dvh flex flex-col pt-[env(safe-area-inset-top)] ${
        isKeyboardActive ? 'pb-4' : 'pb-[calc(98px+env(safe-area-inset-bottom))]'
      }`}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {/* 3D Liquid Glass Top Bar (Respects Android status bar) */}
      <header className="sticky top-0 z-30 px-3 sm:px-6 py-2.5 backdrop-blur-2xl bg-white/48 border-b border-white/80 shadow-[0_6px_24px_-8px_rgba(15,23,42,0.12)]">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={
                settings.companyLogoDataUrl && settings.companyLogoDataUrl !== '__NONE__'
                  ? settings.companyLogoDataUrl
                  : defaultBrandLogo
              }
              alt="Logo Vĩ Lương Business"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-2xl object-cover border-2 border-white shadow-md shrink-0"
            />
            <span className="font-display font-bold text-base sm:text-lg text-slate-900 truncate">
              Vĩ Lương Business
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('assistant')}
              className="liquid-glass-active min-h-[40px] px-3.5 py-1.5 rounded-2xl text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <TabIcon3D tabId="assistant" className="w-5 h-5 relative z-10" />
              <span className="relative z-10">{settings.wakeWord}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Single App-Created Floating Alert / Interactive Deposit Bubble */}
      {floatingAlert && (
        <div
          className={`fixed top-[calc(64px+env(safe-area-inset-top))] z-40 ${
            floatingAlert.depositData && floatingAlert.minimized
              ? 'right-3 max-w-xs'
              : 'left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-lg'
          }`}
        >
          {floatingAlert.depositData ? (
            floatingAlert.minimized ? (
              <div className="liquid-floating-bubble rounded-full px-3.5 py-2 flex items-center gap-2 border border-white/90 shadow-xl">
                <button
                  type="button"
                  onClick={() => floatingAlertManager.setMinimized(false)}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <div className="text-[11px] font-bold text-slate-900 truncate">
                    Cọc: {floatingAlert.depositData.customerName || 'Chưa rõ'} ·{' '}
                    {floatingAlert.depositData.amount
                      ? formatVND(floatingAlert.depositData.amount)
                      : 'Chưa rõ'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => floatingAlertManager.setMinimized(false)}
                  aria-label="Mở rộng bong bóng cọc"
                  className="liquid-glass-active px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                >
                  <Maximize2 className="w-3 h-3 relative z-10" />
                  <span className="relative z-10">Mở</span>
                </button>
                <button
                  type="button"
                  onClick={() => floatingAlertManager.dismiss()}
                  aria-label="Đóng bong bóng cọc"
                  className="liquid-glass-idle w-7 h-7 rounded-full inline-flex items-center justify-center text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 relative z-10" />
                </button>
              </div>
            ) : (
              <div
                role="region"
                aria-label="Bong bóng phát hiện chuyển khoản đặt cọc"
                className="liquid-floating-bubble rounded-3xl p-4 space-y-2.5 border border-white/90 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-sky-700">
                      {floatingAlert.title}
                    </div>
                    <div className="font-display font-bold text-sm text-slate-900 mt-0.5">
                      {floatingAlert.depositData.customerName || 'Khách chưa rõ tên'}
                      {floatingAlert.depositData.phone ? ` · ${floatingAlert.depositData.phone}` : ''}
                    </div>
                  </div>
                  {typeof floatingAlert.depositData.amount === 'number' &&
                    floatingAlert.depositData.amount > 0 && (
                      <div className="font-mono-num text-sm font-extrabold text-emerald-700 shrink-0">
                        {formatVND(floatingAlert.depositData.amount)}
                      </div>
                    )}
                </div>

                <div className="text-xs text-slate-700 bg-white/75 rounded-2xl px-3 py-2 border border-white line-clamp-2">
                  {floatingAlert.depositData.originalContent}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {floatingAlert.depositData.bankName && (
                    <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-900 font-semibold">
                      NH: {floatingAlert.depositData.bankName}
                    </span>
                  )}
                  {floatingAlert.depositData.machineHint && (
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 font-semibold">
                      Máy: {floatingAlert.depositData.machineHint}
                    </span>
                  )}
                  {floatingAlert.depositData.unconfirmedFields.slice(0, 2).map((u) => (
                    <span
                      key={u}
                      className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 font-medium"
                    >
                      Chưa xác nhận: {u}
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCreateOrderFromDepositBubble(floatingAlert.depositData!)}
                    className="liquid-glass-active min-h-[36px] px-3 py-1.5 rounded-2xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShoppingBag className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">Tạo đơn hàng</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => floatingAlertManager.setMinimized(true)}
                    className="liquid-glass-idle min-h-[36px] px-3 py-1.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">Thu gọn</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => floatingAlertManager.dismiss()}
                    className="liquid-glass-idle min-h-[36px] px-3 py-1.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">Đóng</span>
                  </button>
                </div>
              </div>
            )
          ) : (
            <div className="liquid-floating-bubble rounded-3xl p-3.5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display font-bold text-xs text-slate-900">
                  {floatingAlert.title}
                </div>
                <div className="text-xs text-slate-700 mt-0.5 line-clamp-2">
                  {floatingAlert.body}
                </div>
              </div>
              <button
                type="button"
                onClick={() => floatingAlertManager.dismiss()}
                aria-label="Đóng thông báo nổi"
                className="liquid-glass-idle min-h-[32px] min-w-[32px] rounded-xl inline-flex items-center justify-center text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4 relative z-10" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Persistent Media Player (Mounted above tab panels so switching tabs or backgrounding NEVER resets track/timestamp) */}
      <PersistentMediaPlayer
        activeTab={activeTab}
        isKeyboardActive={isKeyboardActive}
        onOpenWebTab={() => setActiveTab('web')}
      />

      {/* Main Content Container (Swipeable left/right across all 9 tabs) */}
      <main
        key={activeTab}
        className={
          activeTab === 'web'
            ? 'tab-panel-enter flex-1 flex flex-col w-full px-1.5 sm:px-3 py-1.5'
            : 'tab-panel-enter flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4'
        }
      >
        {activeTab === 'overview' && (
          <Tab1Overview
            orders={orders}
            customers={customers}
            products={products}
            payments={payments}
            expenses={expenses}
            warranties={warranties}
            settings={settings}
            onNavigateOrders={() => setActiveTab('orders')}
          />
        )}
        {activeTab === 'orders' && (
          <Tab2Orders
            orders={orders}
            customers={customers}
            products={products}
            settings={settings}
            prefillDraft={orderPrefill}
            onClearPrefill={() => setOrderPrefill(null)}
          />
        )}
        {activeTab === 'customers' && (
          <Tab3Customers
            customers={customers}
            orders={orders}
            products={products}
            warranties={warranties}
            settings={settings}
          />
        )}
        {activeTab === 'inventory' && (
          <Tab4Inventory
            products={products}
            suppliers={suppliers}
            transactions={transactions}
            wakeWord={settings.wakeWord}
            settings={settings}
          />
        )}
        {activeTab === 'assistant' && (
          <Tab5Assistant
            conversations={conversations}
            orders={orders}
            products={products}
            warranties={warranties}
            notifications={notifications}
            settings={settings}
            isBottomNavHidden={isKeyboardActive}
            onNavigateTab={setActiveTab}
            onOpenWebUrl={(url) => setPendingWebUrl(url)}
          />
        )}
        {activeTab === 'web' && (
          <Tab6Web
            initialUrl={pendingWebUrl}
            onConsumeInitialUrl={() => setPendingWebUrl(null)}
            browserHistory={browserHistory}
            products={products}
            settings={settings}
            onNavigateInventory={() => setActiveTab('inventory')}
          />
        )}
        {activeTab === 'notifications' && (
          <Tab7NotificationReader
            settings={settings}
            notifications={notifications}
            onOpenHistoryTab={() => setActiveTab('history')}
          />
        )}
        {activeTab === 'history' && (
          <Tab8HistoryAndTasks
            notifications={notifications}
            tasks={tasks}
            customers={customers}
            orders={orders}
            settings={settings}
            onCreateOrderFromTask={(prefill) => {
              setOrderPrefill(prefill);
              setActiveTab('orders');
            }}
          />
        )}
        {activeTab === 'settings' && (
          <Tab9Settings
            settings={settings}
            googleAccount={googleAccount}
            onGoogleLogin={handleGoogleLogin}
            onGoogleLogout={handleGoogleLogout}
            syncLogs={syncLogs}
            syncQueueCount={syncQueueCount}
            employees={employees}
          />
        )}
      </main>

      {/* 9-Tab 3D Liquid Glass Bottom Bar (Auto-hides while soft keyboard/typing is open) */}
      {!isKeyboardActive && (
        <nav
          aria-label="Điều hướng 9 tab"
          className="fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] px-1 sm:px-4 pt-1.5 backdrop-blur-xl bg-white/70 border-t border-white/90 shadow-[0_-10px_34px_rgba(15,23,42,0.12)]"
        >
        <div className="max-w-5xl mx-auto grid grid-cols-9 items-end gap-0.5 sm:gap-1.5">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const isCenterAI = tab.id === 'assistant';

            if (isCenterAI) {
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className="flex flex-col items-center justify-end pb-1 -mt-8 cursor-pointer focus-visible:outline-2 rounded-full group"
                >
                  <div
                    className={`liquid-ai-orb relative w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center transition-all duration-200 ${
                      isActive
                        ? 'scale-110 ring-4 ring-white/90'
                        : 'hover:scale-105 ring-2 ring-white/80'
                    }`}
                  >
                    <TabIcon3D tabId="assistant" active={isActive} className="w-12 h-12 sm:w-14 sm:h-14 relative z-10 drop-shadow-md" />
                  </div>
                  <span
                    className={`mt-1 text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap truncate max-w-full ${
                      isActive ? 'text-sky-700' : 'text-slate-800'
                    }`}
                  >
                    {tab.label}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-2xl min-h-[60px] transition-all duration-150 cursor-pointer focus-visible:outline-2 ${
                  isActive ? 'liquid-glass-active scale-[1.03]' : 'hover:bg-white/45'
                }`}
              >
                <div
                  className={`relative z-10 w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center transition-transform ${
                    isActive
                      ? 'scale-105 drop-shadow-[0_4px_8px_rgba(0,0,0,0.22)]'
                      : 'drop-shadow-[0_4px_6px_rgba(15,23,42,0.14)]'
                  }`}
                >
                  <TabIcon3D tabId={tab.id} active={isActive} className="w-8 h-8 sm:w-9 sm:h-9" />
                </div>
                <span
                  className={`relative z-10 mt-1 text-[9.5px] sm:text-[11px] font-bold whitespace-nowrap truncate max-w-full ${
                    isActive ? 'text-white drop-shadow-sm' : 'text-slate-800'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
      )}
    </div>
  );
}
