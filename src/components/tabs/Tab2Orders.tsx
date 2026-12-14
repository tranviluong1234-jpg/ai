import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Sparkles,
  Printer,
  FileText,
  Image as ImageIcon,
  Share2,
  Trash2,
  Edit3,
  ArrowRightLeft,
  Bluetooth,
  X,
  Check,
  Search,
  Play,
} from 'lucide-react';
import defaultBrandLogo from '../../assets/images/brand_logo_viluong_1797144662812.jpg';
import { GlassButton, GlassModal, GlassToggle, MoneyInput } from '../glass/LiquidGlassUI';
import {
  BankTransferIcon3D,
  CashIcon3D,
  ContactsIcon3D,
  GMapIcon3D,
  GpsLocateIcon3D,
  MediaUploadIcon3D,
  PhoneCallIcon3D,
  ZaloIcon3D,
} from '../glass/Icons3D';
import { BankLogo } from '../glass/BankLogo';
import {
  SEED_VIETNAM_BANKS,
  refreshOfficialVietQrBanks,
  subscribeVietnamBanks,
  type VietnamBank,
} from '../../data/vietnamBanks';
import { formatVND, extractMonetaryAmounts } from '../../core/money/viMoneyReader';
import { parseOrderTextWithAI } from '../../core/ai/providerManager';
import { repository, normalizePhone } from '../../core/db/repository';
import {
  getGoogleMapsUrl,
  locateCurrentGpsAddress,
  suggestAddressPlaces,
  tryPickNativeOrWebContact,
  type PlaceSuggestion,
} from '../../core/location/geoContacts';
import {
  INVOICE_TEMPLATE_OPTIONS,
  exportElementToJPG,
  exportElementToPDF,
  formatEscPosReceiptText,
  getVisibleInvoiceFields,
  resolveInvoiceLogo,
  sanitizeBrandSpelling,
  shareInvoiceToZalo,
  type InvoicePaperSize,
  type InvoiceTemplateId,
} from '../../core/export/businessExports';
import {
  checkBluetoothPrinterStatus,
  openPhoneDialer,
  printBluetoothReceipt,
  subscribeBluetoothState,
  toggleOrEnableBluetooth,
  type BluetoothSystemState,
} from '../../core/bridge/nativeBridge';
import {
  validateDepositVsTotal,
  validateNonNegativeMoney,
  validatePaymentsVsTotal,
  validatePositiveInteger,
  validateSaleVsCost,
  validateVietnamesePhone,
} from '../../core/validation/businessValidation';
import { appErrorManager } from '../../core/errors/appErrorManager';
import type {
  AppSettings,
  BankAccountInfo,
  Customer,
  Order,
  OrderItem,
  Product,
} from '../../types/domain';

export interface OrderDraftPrefill {
  taskId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  depositAmount?: number;
  bankName?: string;
  notes?: string;
  sourceNotificationId?: string;
  items?: OrderItem[];
}

interface Tab2OrdersProps {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  settings: AppSettings;
  prefillDraft: OrderDraftPrefill | null;
  onClearPrefill: () => void;
}

type PaymentFieldKind = 'deposit' | 'paid' | 'shipping';

export const Tab2Orders: React.FC<Tab2OrdersProps> = ({
  orders,
  customers,
  products,
  settings,
  prefillDraft,
  onClearPrefill,
}) => {
  const [viewMode, setViewMode] = useState<'orders' | 'quotes'>('orders');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);

  // Smart paste state
  const [pasteText, setPasteText] = useState('');
  const [parsingAI, setParsingAI] = useState(false);

  // Form fields
  const [isQuote, setIsQuote] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerLat, setCustomerLat] = useState<number | undefined>(undefined);
  const [customerLng, setCustomerLng] = useState<number | undefined>(undefined);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<PlaceSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const suggestDebounceRef = useRef<number | null>(null);

  // Deferred validation hints & confirmation overrides
  const [phoneErrorHint, setPhoneErrorHint] = useState('');
  const [confirmWarningMsg, setConfirmWarningMsg] = useState('');
  const [confirmWarningAccepted, setConfirmWarningAccepted] = useState(false);

  const [items, setItems] = useState<OrderItem[]>([
    { id: 'ITM-1', name: '', quantity: 1, costPrice: 0, unitPrice: 0 },
  ]);
  const [mediaAttachments, setMediaAttachments] = useState<string[]>([]);
  const [shippingFee, setShippingFee] = useState(0);
  const [otherCosts, setOtherCosts] = useState(0);
  const [depositAmount, setDepositAmount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);

  // Separate Cash vs Transfer for Deposit, Paid, and Shipping Fee
  const [depositMethod, setDepositMethod] = useState<'cash' | 'transfer'>('transfer');
  const [depositBankAccount, setDepositBankAccount] = useState<BankAccountInfo>(settings.defaultBankAccount);

  const [paidMethod, setPaidMethod] = useState<'cash' | 'transfer'>('transfer');
  const [paidBankAccount, setPaidBankAccount] = useState<BankAccountInfo>(settings.defaultBankAccount);

  const [shippingMethod, setShippingMethod] = useState<'cash' | 'transfer'>('cash');
  const [shippingBankAccount, setShippingBankAccount] = useState<BankAccountInfo>(settings.defaultBankAccount);

  // Floating Bank Picker Bubble State
  const [activeBankPicker, setActiveBankPicker] = useState<PaymentFieldKind | null>(null);
  const [bankSearch, setBankSearch] = useState('');

  // CRM Contacts Bubble Fallback Modal
  const [contactsModalOpen, setContactsModalOpen] = useState(false);
  const [contactSearch, setContactSearch] = useState('');

  const [warrantyMonths, setWarrantyMonths] = useState(12);
  const [deliveryDate, setDeliveryDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<Order['status']>('pending_delivery');
  const [notes, setNotes] = useState('');
  const [sourceNotificationId, setSourceNotificationId] = useState<string | undefined>(undefined);
  const [prefillTaskId, setPrefillTaskId] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState('');

  // Long-press 3D floating bubble state
  const [contextOrderId, setContextOrderId] = useState<string | null>(null);
  const longPressTimer = useRef<number | null>(null);

  // Media Lightbox Viewer
  const [viewerMediaSrc, setViewerMediaSrc] = useState<string | null>(null);

  // Live official VietQR banks
  const [vietnamBanks, setVietnamBanks] = useState<VietnamBank[]>([]);

  // Invoice Preview / Export modal
  const [previewOrder, setPreviewOrder] = useState<Order | null>(null);
  const [paperSize, setPaperSize] = useState<InvoicePaperSize>(() => {
    const opt = INVOICE_TEMPLATE_OPTIONS.find((t) => t.id === (settings.invoiceTemplate ?? 'modern'));
    return opt?.defaultPaper ?? 'A4';
  });
  const [templateStyle, setTemplateStyle] = useState<InvoiceTemplateId>(
    settings.invoiceTemplate ?? 'modern'
  );
  const [btStatus, setBtStatus] = useState('');
  const [btSystemState, setBtSystemState] = useState<BluetoothSystemState>({
    supported: false,
    systemEnabled: false,
    permissionGranted: false,
    connected: false,
    deviceName: '',
    detail: 'Đang kiểm tra trạng thái Bluetooth...',
  });
  const [exportNotice, setExportNotice] = useState('');
  const invoiceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeBluetoothState(setBtSystemState);
  }, []);

  useEffect(() => {
    void refreshOfficialVietQrBanks(settings.serverBaseUrl);
    return subscribeVietnamBanks(setVietnamBanks);
  }, [settings.serverBaseUrl]);

  useEffect(() => {
    const nextTpl = settings.invoiceTemplate ?? 'modern';
    setTemplateStyle(nextTpl);
    const opt = INVOICE_TEMPLATE_OPTIONS.find((t) => t.id === nextTpl);
    if (opt) setPaperSize(opt.defaultPaper);
  }, [settings.invoiceTemplate]);

  useEffect(() => {
    if (!contextOrderId) return;
    const dismiss = () => setContextOrderId(null);
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [contextOrderId]);

  useEffect(() => {
    if (!prefillDraft) return;
    setEditingOrder(null);
    setIsQuote(false);
    setCustomerId('');
    setCustomerName(prefillDraft.customerName || '');
    setCustomerPhone(prefillDraft.customerPhone || '');
    setCustomerAddress(prefillDraft.customerAddress || '');
    setCustomerLat(undefined);
    setCustomerLng(undefined);
    setItems(
      prefillDraft.items && prefillDraft.items.length > 0
        ? prefillDraft.items
        : [{ id: `ITM-${Date.now()}`, name: '', quantity: 1, costPrice: 0, unitPrice: 0 }]
    );
    setDepositAmount(prefillDraft.depositAmount || 0);
    setPaidAmount(prefillDraft.depositAmount || 0);
    setDepositMethod('transfer');
    setPaidMethod('transfer');
    setShippingMethod('cash');
    const bankCatalog = vietnamBanks.length > 0 ? vietnamBanks : SEED_VIETNAM_BANKS;
    const matchedBank = prefillDraft.bankName
      ? bankCatalog.find((b) => {
          const q = prefillDraft.bankName!.trim().toLowerCase();
          return (
            b.shortName.toLowerCase() === q ||
            b.code.toLowerCase() === q ||
            b.fullName.toLowerCase().includes(q)
          );
        })
      : undefined;
    const prefillBank = prefillDraft.bankName
      ? {
          ...settings.defaultBankAccount,
          bankCode: matchedBank?.code || settings.defaultBankAccount.bankCode,
          bankName: matchedBank?.shortName || prefillDraft.bankName,
        }
      : settings.defaultBankAccount;
    setDepositBankAccount(prefillBank);
    setPaidBankAccount(prefillBank);
    setShippingBankAccount(settings.defaultBankAccount);
    setNotes(prefillDraft.notes || '');
    setSourceNotificationId(prefillDraft.sourceNotificationId);
    setPrefillTaskId(prefillDraft.taskId);
    setMediaAttachments([]);
    setFormError('');
    setPhoneErrorHint('');
    setConfirmWarningMsg('');
    setConfirmWarningAccepted(false);
    setAddressSuggestions([]);
    setFormOpen(true);
    onClearPrefill();
  }, [prefillDraft, onClearPrefill, settings.defaultBankAccount, vietnamBanks]);

  const openCreateForm = (quoteMode = false) => {
    setEditingOrder(null);
    setIsQuote(quoteMode);
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setCustomerLat(undefined);
    setCustomerLng(undefined);
    setGpsStatus('');
    setAddressSuggestions([]);
    setItems([{ id: `ITM-${Date.now()}`, name: '', quantity: 1, costPrice: 0, unitPrice: 0 }]);
    setMediaAttachments([]);
    setShippingFee(0);
    setOtherCosts(0);
    setDepositAmount(0);
    setPaidAmount(0);
    setDepositMethod('transfer');
    setDepositBankAccount(settings.defaultBankAccount);
    setPaidMethod('transfer');
    setPaidBankAccount(settings.defaultBankAccount);
    setShippingMethod('cash');
    setShippingBankAccount(settings.defaultBankAccount);
    setActiveBankPicker(null);
    setWarrantyMonths(12);
    setDeliveryDate(new Date().toISOString().slice(0, 10));
    setStatus(quoteMode ? 'quote' : 'pending_delivery');
    setNotes('');
    setSourceNotificationId(undefined);
    setPrefillTaskId(undefined);
    setFormError('');
    setPhoneErrorHint('');
    setConfirmWarningMsg('');
    setConfirmWarningAccepted(false);
    setFormOpen(true);
  };

  const openEditForm = (ord: Order) => {
    setContextOrderId(null);
    setEditingOrder(ord);
    setIsQuote(ord.isQuote);
    setCustomerId(ord.customerId);
    setCustomerName(ord.customerName);
    setCustomerPhone(ord.customerPhone);
    setCustomerAddress(ord.customerAddress);
    setCustomerLat(ord.customerLat);
    setCustomerLng(ord.customerLng);
    setGpsStatus('');
    setAddressSuggestions([]);
    setItems(ord.items.length > 0 ? ord.items : [{ id: 'ITM-1', name: '', quantity: 1, costPrice: 0, unitPrice: 0 }]);
    setMediaAttachments(ord.mediaAttachments || []);
    setShippingFee(ord.shippingFee);
    setOtherCosts(ord.otherCosts);
    setDepositAmount(ord.depositAmount);
    setPaidAmount(ord.paidAmount);
    const fallbackBank = ord.bankAccount || settings.defaultBankAccount;
    setDepositMethod(ord.depositMethod || (ord.paymentMethod === 'cash' ? 'cash' : 'transfer'));
    setDepositBankAccount(ord.depositBankAccount || fallbackBank);
    setPaidMethod(ord.paidMethod || (ord.paymentMethod === 'cash' ? 'cash' : 'transfer'));
    setPaidBankAccount(ord.paidBankAccount || fallbackBank);
    setShippingMethod(ord.shippingMethod || 'cash');
    setShippingBankAccount(ord.shippingBankAccount || fallbackBank);
    setActiveBankPicker(null);
    setWarrantyMonths(ord.warrantyMonths);
    setDeliveryDate(ord.deliveryDate);
    setStatus(ord.status);
    setNotes(ord.notes);
    setSourceNotificationId(ord.sourceNotificationId);
    setPrefillTaskId(undefined);
    setFormError('');
    setPhoneErrorHint('');
    setConfirmWarningMsg('');
    setConfirmWarningAccepted(false);
    setFormOpen(true);
  };

  const handleAddressTyping = (val: string) => {
    setCustomerAddress(val);
    if (suggestDebounceRef.current) {
      window.clearTimeout(suggestDebounceRef.current);
    }
    if (val.trim().length < 3) {
      setAddressSuggestions([]);
      setSuggestLoading(false);
      return;
    }
    setSuggestLoading(true);
    suggestDebounceRef.current = window.setTimeout(async () => {
      try {
        const list = await suggestAddressPlaces(val, settings.serverBaseUrl);
        setAddressSuggestions(list);
      } catch {
        setAddressSuggestions([]);
      } finally {
        setSuggestLoading(false);
      }
    }, 380);
  };

  const handlePickContact = async () => {
    try {
      const res = await tryPickNativeOrWebContact();
      if (res.status === 'picked') {
        if (res.contact.name) setCustomerName(res.contact.name);
        if (res.contact.phone) {
          setCustomerPhone(res.contact.phone);
          setPhoneErrorHint('');
        }
      } else if (res.status === 'needs_crm_picker') {
        setContactSearch('');
        setContactsModalOpen(true);
      }
    } catch (err: unknown) {
      appErrorManager.reportError('Danh bạ', err, { fallbackAction: 'chọn liên hệ từ danh bạ', settings });
    }
  };

  const handleLocateGps = async () => {
    setLocatingGps(true);
    setGpsStatus('Đang định vị GPS...');
    try {
      const res = await locateCurrentGpsAddress(settings.serverBaseUrl);
      setCustomerAddress(res.address);
      setCustomerLat(res.lat);
      setCustomerLng(res.lng);
      setAddressSuggestions([]);
      setGpsStatus(`Đã bắt tọa độ GPS (${res.lat.toFixed(4)}, ${res.lng.toFixed(4)})`);
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Định vị GPS', err, {
        fallbackAction: 'bắt vị trí GPS hiện tại',
        settings,
      });
      setGpsStatus(entry.userMessage);
    } finally {
      setLocatingGps(false);
    }
  };

  const handleSmartParse = async () => {
    if (!pasteText.trim()) return;
    setParsingAI(true);
    setFormError('');
    try {
      const parsed = await parseOrderTextWithAI(pasteText, settings.serverBaseUrl, settings.aiProviders);
      if (parsed.customerName) setCustomerName(parsed.customerName);
      if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
      if (parsed.customerAddress) setCustomerAddress(parsed.customerAddress);
      if (typeof parsed.depositAmount === 'number' && parsed.depositAmount > 0) {
        setDepositAmount(parsed.depositAmount);
        setPaidAmount(parsed.depositAmount);
      }
      if (parsed.notes) setNotes(parsed.notes);
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        setItems(
          parsed.items.map((it, idx) => ({
            id: `ITM-${Date.now()}-${idx}`,
            name: it.name || 'Máy móc ngành giày da',
            quantity: Math.max(1, it.quantity || 1),
            costPrice: 0,
            unitPrice: Math.max(0, it.unitPrice || 0),
          }))
        );
      }
    } catch {
      const amounts = extractMonetaryAmounts(pasteText);
      const phoneMatch = pasteText.match(/(?:\+?84|0)(?:3|5|7|8|9)\d[\d\.\-\s]{7,10}/);
      if (phoneMatch) setCustomerPhone(phoneMatch[0].replace(/[\.\-\s]/g, ''));
      if (amounts[0]) {
        if (/cọc|coc/i.test(pasteText)) {
          setDepositAmount(amounts[0].numericValue);
          setPaidAmount(amounts[0].numericValue);
        } else {
          setItems((prev) => [
            { ...prev[0], name: pasteText.slice(0, 50), unitPrice: amounts[0].numericValue },
          ]);
        }
      }
      setNotes(pasteText);
    } finally {
      setParsingAI(false);
    }
  };

  const handleMediaFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setMediaAttachments((prev) => [...prev, reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleSelectExistingCustomer = (cid: string) => {
    setCustomerId(cid);
    const c = customers.find((x) => x.id === cid);
    if (c) {
      setCustomerName(c.name);
      setCustomerPhone(c.phone);
      setCustomerAddress(c.address);
    }
  };

  const handleSelectInventoryProduct = (idx: number, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx
          ? {
              ...it,
              productId: prod.id,
              machineCode: prod.machineCode,
              name: prod.name,
              model: prod.model,
              costPrice: prod.costPrice,
              unitPrice: prod.sellPrice,
            }
          : it
      )
    );
    if (prod.images?.length > 0 && mediaAttachments.length === 0) {
      setMediaAttachments(prod.images.slice(0, 3));
    }
  };

  const saveBankAccountToSettings = (acc: BankAccountInfo) => {
    if (!acc.accountNumber.trim()) return;
    const exists = settings.savedBankAccounts.some(
      (b) => b.bankCode === acc.bankCode && b.accountNumber === acc.accountNumber
    );
    if (!exists) {
      void repository.saveSettings({
        ...settings,
        savedBankAccounts: [acc, ...settings.savedBankAccounts].slice(0, 12),
      });
    }
  };

  const subtotal = items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  const costTotal = items.reduce((s, it) => s + it.costPrice * it.quantity, 0);
  const estimatedDebt = Math.max(0, subtotal - paidAmount);
  const estimatedProfit = subtotal - costTotal - shippingFee - otherCosts;

  const deriveCombinedPaymentMethod = (): Order['paymentMethod'] => {
    const hasCash =
      (depositAmount > 0 && depositMethod === 'cash') ||
      (paidAmount > 0 && paidMethod === 'cash');
    const hasTransfer =
      (depositAmount > 0 && depositMethod === 'transfer') ||
      (paidAmount > 0 && paidMethod === 'transfer');
    if (hasCash && hasTransfer) return 'mixed';
    if (hasCash) return 'cash';
    return 'transfer';
  };

  const validatePhoneOnBlur = (phoneStr: string): boolean => {
    const check = validateVietnamesePhone(phoneStr, false);
    if (!check.valid) {
      setPhoneErrorHint(check.errorMessage || 'Số điện thoại chưa hợp lệ.');
      appErrorManager.reportValidation(
        'Kiểm tra SĐT',
        check.errorMessage || 'Số điện thoại không hợp lệ.',
        check.spokenMessage,
        settings,
        true
      );
      return false;
    }
    setPhoneErrorHint('');
    return true;
  };

  const evaluateDeferredFinancialWarnings = (speak = true): { blockingError?: string; warningMsg?: string } => {
    const validItems = items.filter((i) => i.name.trim());
    const warnings: string[] = [];

    for (const it of validItems) {
      const qtyCheck = validatePositiveInteger(it.quantity, `Số lượng máy "${it.name}"`, 1);
      if (!qtyCheck.valid) {
        return { blockingError: qtyCheck.errorMessage };
      }
      const priceCheck = validateSaleVsCost(it.unitPrice, it.costPrice);
      if (!priceCheck.valid) {
        return { blockingError: priceCheck.errorMessage };
      }
      if (priceCheck.severity === 'warning_confirmable' && priceCheck.errorMessage) {
        warnings.push(priceCheck.errorMessage);
      }
    }

    const shipCheck = validateNonNegativeMoney(shippingFee, 'Phí vận chuyển');
    if (!shipCheck.valid) return { blockingError: shipCheck.errorMessage };

    const depCheck = validateDepositVsTotal(depositAmount, subtotal);
    if (!depCheck.valid) return { blockingError: depCheck.errorMessage };
    if (depCheck.severity === 'warning_confirmable' && depCheck.errorMessage) {
      warnings.push(depCheck.errorMessage);
    }

    const payCheck = validatePaymentsVsTotal(paidAmount, subtotal, depositAmount);
    if (!payCheck.valid) return { blockingError: payCheck.errorMessage };
    if (payCheck.severity === 'warning_confirmable' && payCheck.errorMessage) {
      warnings.push(payCheck.errorMessage);
    }

    const combinedWarning = warnings.join(' ');
    if (combinedWarning && speak) {
      setConfirmWarningMsg(combinedWarning);
      appErrorManager.reportValidation('Cảnh báo tài chính', combinedWarning, combinedWarning, settings, true);
    } else if (!combinedWarning) {
      setConfirmWarningMsg('');
    }
    return { warningMsg: combinedWarning || undefined };
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!customerName.trim()) {
      const msg = 'Vui lòng nhập tên khách hàng.';
      setFormError(msg);
      appErrorManager.reportValidation('Đơn hàng', msg, 'Anh vui lòng nhập tên khách hàng trước khi lưu đơn.', settings, true);
      return;
    }

    if (customerPhone.trim() && !validatePhoneOnBlur(customerPhone)) {
      setFormError('Số điện thoại chưa đúng chuẩn Việt Nam (vẫn giữ nguyên giá trị để bạn chỉnh sửa).');
      return;
    }

    if (items.every((i) => !i.name.trim())) {
      const msg = 'Vui lòng nhập ít nhất 1 sản phẩm / máy móc.';
      setFormError(msg);
      appErrorManager.reportValidation('Đơn hàng', msg, 'Anh vui lòng nhập ít nhất một tên máy móc trước khi lưu.', settings, true);
      return;
    }

    const finCheck = evaluateDeferredFinancialWarnings(!confirmWarningAccepted);
    if (finCheck.blockingError) {
      setFormError(finCheck.blockingError);
      appErrorManager.reportValidation('Đơn hàng', finCheck.blockingError, finCheck.blockingError, settings, true);
      return;
    }
    if (finCheck.warningMsg && !confirmWarningAccepted) {
      setConfirmWarningMsg(finCheck.warningMsg);
      setFormError('Có cảnh báo giá/thanh toán bên dưới. Hãy kiểm tra lại hoặc tích Xác nhận tiếp tục.');
      return;
    }

    const combinedMethod = deriveCombinedPaymentMethod();
    const primaryBank =
      paidMethod === 'transfer'
        ? paidBankAccount
        : depositMethod === 'transfer'
          ? depositBankAccount
          : shippingMethod === 'transfer'
            ? shippingBankAccount
            : undefined;

    try {
      const savedOrder = await repository.saveOrder({
        id: editingOrder?.id,
        orderCode: editingOrder?.orderCode,
        isQuote,
        customerId,
        customerName,
        customerPhone,
        customerAddress,
        customerLat,
        customerLng,
        items: items.filter((i) => i.name.trim()),
        mediaAttachments,
        shippingFee,
        otherCosts,
        depositAmount,
        paidAmount,
        paymentMethod: combinedMethod,
        bankAccount: primaryBank,
        depositMethod,
        depositBankAccount: depositMethod === 'transfer' ? depositBankAccount : undefined,
        paidMethod,
        paidBankAccount: paidMethod === 'transfer' ? paidBankAccount : undefined,
        shippingMethod,
        shippingBankAccount: shippingMethod === 'transfer' ? shippingBankAccount : undefined,
        warrantyMonths,
        deliveryDate,
        orderDate: editingOrder?.orderDate || new Date().toISOString().slice(0, 10),
        status: isQuote ? 'quote' : status,
        notes,
        sourceNotificationId,
        signatureDataUrl: settings.companySignatureDataUrl,
      });
      if (!editingOrder && (prefillTaskId || sourceNotificationId)) {
        await repository.markTaskOrderCreated(prefillTaskId || sourceNotificationId!, savedOrder.id);
      }
      setPrefillTaskId(undefined);
      setFormOpen(false);
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Lưu đơn hàng', err, {
        fallbackAction: 'lưu đơn hàng vào SQLite',
        settings,
      });
      setFormError(entry.userMessage);
    }
  };

  const startLongPress = (id: string) => {
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current);
    longPressTimer.current = window.setTimeout(() => {
      setContextOrderId(id);
    }, 480);
  };

  const cancelLongPress = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const filtered = orders.filter((o) => {
    if (viewMode === 'orders' && o.isQuote) return false;
    if (viewMode === 'quotes' && !o.isQuote) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      o.orderCode.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.includes(q) ||
      o.items.some((i) => i.name.toLowerCase().includes(q))
    );
  });

  const applySelectedBank = (b: VietnamBank) => {
    const updater = (prev: BankAccountInfo): BankAccountInfo => ({
      ...prev,
      bankCode: b.code,
      bankName: b.shortName,
    });
    if (activeBankPicker === 'deposit') setDepositBankAccount(updater);
    else if (activeBankPicker === 'paid') setPaidBankAccount(updater);
    else if (activeBankPicker === 'shipping') setShippingBankAccount(updater);
    setActiveBankPicker(null);
  };

  const getActivePickerBankCode = (): string => {
    if (activeBankPicker === 'deposit') return depositBankAccount.bankCode;
    if (activeBankPicker === 'paid') return paidBankAccount.bankCode;
    if (activeBankPicker === 'shipping') return shippingBankAccount.bankCode;
    return '';
  };

  const filteredBanksForModal = vietnamBanks.filter((b) => {
    if (!bankSearch.trim()) return true;
    const q = bankSearch.toLowerCase();
    return (
      b.shortName.toLowerCase().includes(q) ||
      b.code.toLowerCase().includes(q) ||
      b.fullName.toLowerCase().includes(q)
    );
  });

  const renderPaymentMethodSection = (
    field: PaymentFieldKind,
    title: string,
    amount: number,
    onChangeAmount: (val: number) => void,
    method: 'cash' | 'transfer',
    setMethod: (m: 'cash' | 'transfer') => void,
    bank: BankAccountInfo,
    setBank: React.Dispatch<React.SetStateAction<BankAccountInfo>>
  ) => {
    return (
      <div className="p-3.5 rounded-3xl liquid-glass-card space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-bold text-slate-800">{title} (VND)</label>
          <div className="flex items-center gap-1.5">
            <GlassButton
              size="sm"
              selected={method === 'cash'}
              onClick={() => {
                setMethod('cash');
                if (activeBankPicker === field) setActiveBankPicker(null);
              }}
            >
              <CashIcon3D className="w-4 h-4" />
              Tiền mặt
            </GlassButton>
            <GlassButton
              size="sm"
              selected={method === 'transfer'}
              onClick={() => {
                setMethod('transfer');
                setBankSearch('');
                setActiveBankPicker(field);
              }}
            >
              <BankTransferIcon3D className="w-4 h-4" />
              Chuyển khoản
            </GlassButton>
          </div>
        </div>

        <MoneyInput
          value={amount}
          onValueChange={onChangeAmount}
          onBlurValidate={() => {
            evaluateDeferredFinancialWarnings(true);
          }}
          placeholder="Nhập số tiền (VD: 5.000.000)"
        />

        {method === 'transfer' && (
          <div className="space-y-2.5 pt-1">
            {/* Selected Bank + Account Bubble */}
            <div className="liquid-floating-bubble rounded-3xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBankSearch('');
                    setActiveBankPicker(field);
                  }}
                  className="flex items-center gap-2.5 text-left cursor-pointer group"
                >
                  <BankLogo bankCode={bank.bankCode} bankShortName={bank.bankName} size="md" />
                  <div>
                    <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                      {bank.bankName} ({bank.bankCode})
                    </div>
                    <div className="text-[11px] text-blue-700 font-semibold">
                      Bấm chọn ngân hàng Việt Nam (VietQR)
                    </div>
                  </div>
                </button>

                {settings.savedBankAccounts.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {settings.savedBankAccounts.slice(0, 3).map((saved, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setBank(saved)}
                        className="liquid-glass-idle px-2 py-1 rounded-xl text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <BankLogo
                          bankCode={saved.bankCode}
                          bankShortName={saved.bankName}
                          size="sm"
                          className="!w-5 !h-5 !rounded-md"
                        />
                        <span>{saved.accountNumber.slice(-4)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Account Number + Account Holder Bubble Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Số tài khoản nhận/chuyển..."
                  value={bank.accountNumber}
                  onChange={(e) => setBank((prev) => ({ ...prev, accountNumber: e.target.value }))}
                  className="rounded-2xl bg-white/95 border border-white px-3 py-2 text-xs font-mono-num font-bold shadow-inner"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Tên chủ tài khoản..."
                    value={bank.accountHolder}
                    onChange={(e) => setBank((prev) => ({ ...prev, accountHolder: e.target.value }))}
                    className="flex-1 min-w-0 rounded-2xl bg-white/95 border border-white px-3 py-2 text-xs font-semibold shadow-inner"
                  />
                  {bank.accountNumber.trim() && (
                    <GlassButton
                      size="sm"
                      onClick={() => saveBankAccountToSettings(bank)}
                      title="Lưu tài khoản này dùng lại"
                    >
                      Lưu TK
                    </GlassButton>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Đơn hàng &amp; Báo giá
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Bấm giữ vào đơn đã lưu để mở bóng bóng 3D Sửa / Xóa
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GlassButton size="sm" onClick={() => openCreateForm(true)}>
              <FileText className="w-4 h-4" />
              Tạo báo giá
            </GlassButton>
            <GlassButton size="sm" selected onClick={() => openCreateForm(false)}>
              <Plus className="w-4 h-4" />
              Tạo đơn mới
            </GlassButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            size="sm"
            selected={viewMode === 'orders'}
            onClick={() => setViewMode('orders')}
          >
            Đơn hàng ({orders.filter((o) => !o.isQuote).length})
          </GlassButton>
          <GlassButton
            size="sm"
            selected={viewMode === 'quotes'}
            onClick={() => setViewMode('quotes')}
          >
            Báo giá ({orders.filter((o) => o.isQuote).length})
          </GlassButton>
          <input
            type="search"
            placeholder="Tìm mã đơn, tên khách, SĐT, tên máy..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[200px] rounded-2xl bg-white/85 border border-white px-3.5 py-2 text-sm min-h-[42px]"
          />
        </div>
      </div>

      {/* Saved Orders List */}
      {filtered.length === 0 ? (
        <div className="liquid-glass-card rounded-3xl p-8 text-center space-y-3">
          <p className="text-sm text-slate-600">
            Chưa có {viewMode === 'quotes' ? 'báo giá' : 'đơn hàng'} nào phù hợp.
          </p>
          <GlassButton selected onClick={() => openCreateForm(viewMode === 'quotes')}>
            <Plus className="w-4 h-4" />
            Tạo {viewMode === 'quotes' ? 'báo giá' : 'đơn hàng'} đầu tiên
          </GlassButton>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => {
            const cleanPhone = normalizePhone(ord.customerPhone || '');
            const mapsUrl = getGoogleMapsUrl(ord.customerAddress, ord.customerLat, ord.customerLng);

            return (
              <div
                key={ord.id}
                onPointerDown={() => startLongPress(ord.id)}
                onPointerUp={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextOrderId(ord.id);
                }}
                className="liquid-glass-card rounded-3xl p-4 sm:p-5 relative select-none space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-num font-bold text-slate-900">{ord.orderCode}</span>
                      <span>·</span>
                      <span>{ord.orderDate}</span>
                      <span>·</span>
                      <span className="font-semibold text-blue-700">
                        {ord.isQuote
                          ? 'Báo giá'
                          : ord.status === 'delivered'
                            ? 'Đã giao'
                            : ord.status === 'pending_delivery'
                              ? 'Chờ giao'
                              : 'Đã hủy'}
                      </span>
                    </div>

                    <div className="font-display text-base sm:text-lg font-bold text-slate-900">
                      {ord.customerName}
                    </div>

                    <div className="text-xs sm:text-sm font-mono-num font-semibold text-slate-700">
                      SĐT: {ord.customerPhone || 'Chưa có SĐT'}
                    </div>

                    {ord.customerAddress && (
                      <div className="text-xs text-slate-600 leading-relaxed">
                        Địa chỉ: {ord.customerAddress}
                      </div>
                    )}
                  </div>

                  <div className="text-right space-y-0.5 shrink-0">
                    <div className="font-mono-num text-base sm:text-lg font-bold text-slate-900">
                      {formatVND(ord.totalAmount)}
                    </div>
                    {ord.shippingFee > 0 && (
                      <div className="font-mono-num text-[11px] text-slate-600">
                        Phí VC: {formatVND(ord.shippingFee)}
                      </div>
                    )}
                    {ord.paidAmount > 0 && (
                      <div className="font-mono-num text-xs text-emerald-700 font-semibold">
                        Đã thu: {formatVND(ord.paidAmount)}
                      </div>
                    )}
                    {ord.debtAmount > 0 && (
                      <div className="font-mono-num text-xs font-bold text-rose-700">
                        Còn nợ: {formatVND(ord.debtAmount)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Machine Name Row + Compact 4 Circular Icon-Only Actions (Zalo, Gọi, Map, Hóa đơn) */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="text-sm font-medium text-slate-800 min-w-0 truncate">
                    {ord.items.map((it) => `${it.name} (x${it.quantity})`).join(', ')}
                  </div>

                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    {cleanPhone.length >= 9 && (
                      <a
                        href={`https://zalo.me/${cleanPhone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Nhắn Zalo"
                        aria-label="Nhắn Zalo"
                        onClick={(e) => e.stopPropagation()}
                        className="liquid-glass-idle w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0"
                      >
                        <ZaloIcon3D className="w-4 h-4 relative z-10" />
                      </a>
                    )}
                    {ord.customerPhone && (
                      <button
                        type="button"
                        title="Gọi điện"
                        aria-label="Gọi điện"
                        onClick={(e) => {
                          e.stopPropagation();
                          const res = openPhoneDialer(ord.customerPhone);
                          if (!res.ok) {
                            appErrorManager.reportUnsupportedOnPreview('Gọi điện', settings);
                          }
                        }}
                        className="liquid-glass-idle w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <PhoneCallIcon3D className="w-4 h-4 relative z-10" />
                      </button>
                    )}
                    {(ord.customerAddress || (ord.customerLat && ord.customerLng)) && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Mở Google Maps"
                        aria-label="Mở Google Maps"
                        onClick={(e) => e.stopPropagation()}
                        className="liquid-glass-idle w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0"
                      >
                        <GMapIcon3D className="w-4 h-4 relative z-10" />
                      </a>
                    )}
                    <button
                      type="button"
                      title="Xem / In hóa đơn"
                      aria-label="Xem / In hóa đơn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewOrder(ord);
                      }}
                      className="liquid-glass-idle w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Printer className="w-4 h-4 relative z-10 text-slate-800" />
                    </button>
                    {ord.isQuote && (
                      <button
                        type="button"
                        title="Chuyển báo giá thành đơn hàng"
                        aria-label="Chuyển báo giá thành đơn hàng"
                        onClick={(e) => {
                          e.stopPropagation();
                          void repository.convertQuoteToOrder(ord.id);
                        }}
                        className="liquid-glass-active w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <ArrowRightLeft className="w-4 h-4 relative z-10 text-white" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Machine Photos / Videos Attached on Saved Order Card */}
                {ord.mediaAttachments && ord.mediaAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {ord.mediaAttachments.map((src, idx) => {
                      const isVid = src.startsWith('data:video');
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setViewerMediaSrc(src);
                          }}
                          className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-white shadow-md cursor-pointer hover:scale-105 transition-transform"
                        >
                          {isVid ? (
                            <div className="w-full h-full bg-slate-900 flex items-center justify-center">
                              <Play className="w-5 h-5 text-white" />
                            </div>
                          ) : (
                            <img src={src} alt="Ảnh máy" className="w-full h-full object-cover" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Centered Translucent Long-Press Overlay (Zero Layout Shift) */}
                {contextOrderId === ord.id && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (e.target === e.currentTarget) setContextOrderId(null);
                    }}
                    className="absolute inset-0 z-30 rounded-3xl bg-slate-950/15 backdrop-blur-[3px] flex items-center justify-center p-3"
                  >
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="liquid-floating-bubble rounded-2xl p-2.5 flex items-center gap-2 border border-white/90 shadow-2xl"
                    >
                      <GlassButton size="sm" selected onClick={() => openEditForm(ord)}>
                        <Edit3 className="w-4 h-4" />
                        Sửa đơn
                      </GlassButton>
                      <GlassButton
                        size="sm"
                        onClick={() => {
                          setContextOrderId(null);
                          void repository.deleteOrder(ord.id);
                        }}
                        className="!text-rose-700"
                      >
                        <Trash2 className="w-4 h-4" />
                        Xóa đơn
                      </GlassButton>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Smart Order Modal */}
      <GlassModal
        open={formOpen}
        title={
          editingOrder
            ? `Chỉnh sửa ${isQuote ? 'báo giá' : 'đơn hàng'} ${editingOrder.orderCode}`
            : isQuote
              ? 'Tạo báo giá mới'
              : 'Tạo đơn hàng thông minh'
        }
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveOrder} className="space-y-4">
          {/* Smart AI Text Paste */}
          <div className="p-3.5 rounded-3xl liquid-glass-card space-y-2">
            <label className="block text-xs font-bold text-slate-800">
              Dán văn bản Zalo / SMS để AI phân tích tự động (Gemini thật)
            </label>
            <textarea
              rows={2}
              placeholder="Ví dụ: Anh Hùng 0909123456 ở 120 Lê Văn Quới đặt 1 máy may da Juki 1541 giá 18tr5, cọc 5tr..."
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              className="w-full rounded-2xl bg-white/95 border border-white px-3.5 py-2.5 text-sm shadow-inner"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                Bóc tách tự động tên khách, SĐT, địa chỉ, tên máy, giá &amp; tiền cọc.
              </span>
              <GlassButton size="sm" selected onClick={handleSmartParse} disabled={parsingAI}>
                <Sparkles className="w-4 h-4" />
                {parsingAI ? 'Đang phân tích...' : 'AI Tạo đơn thông minh'}
              </GlassButton>
            </div>
          </div>

          {/* Customer Info with 3D Contacts Picker & Google Maps + GPS Locate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chọn nhanh từ khách hàng đã lưu (tùy chọn)
              </label>
              <select
                value={customerId}
                onChange={(e) => handleSelectExistingCustomer(e.target.value)}
                className="w-full rounded-2xl bg-white/95 border border-white px-3.5 py-2.5 text-sm shadow-inner"
              >
                <option value="">-- Nhập khách mới hoặc bấm nút Danh bạ bên dưới --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tên khách hàng *</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  placeholder="Nhập tên khách..."
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="flex-1 min-w-0 rounded-2xl bg-white/95 border border-white px-3.5 py-2.5 text-sm shadow-inner"
                />
                <button
                  type="button"
                  onClick={() => void handlePickContact()}
                  title="Nhập từ Danh bạ"
                  className="liquid-glass-idle min-h-[44px] min-w-[44px] px-2.5 rounded-2xl inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ContactsIcon3D className="w-6 h-6 relative z-10" />
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại</label>
              <div className="flex items-center gap-2">
                <input
                  type="tel"
                  placeholder="0909..."
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  onBlur={() => {
                    if (customerPhone.trim()) validatePhoneOnBlur(customerPhone);
                    else setPhoneErrorHint('');
                  }}
                  className="flex-1 min-w-0 rounded-2xl bg-white/95 border border-white px-3.5 py-2.5 text-sm font-mono-num shadow-inner"
                />
                <button
                  type="button"
                  onClick={() => void handlePickContact()}
                  title="Chọn số từ Danh bạ"
                  className="liquid-glass-idle min-h-[44px] min-w-[44px] px-2.5 rounded-2xl inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ContactsIcon3D className="w-6 h-6 relative z-10" />
                </button>
              </div>
              {phoneErrorHint && (
                <p className="text-[11px] font-semibold text-rose-700 mt-1">{phoneErrorHint}</p>
              )}
            </div>

            <div className="sm:col-span-2 space-y-1.5 relative">
              <label className="block text-xs font-semibold text-slate-700">
                Địa chỉ giao máy (gõ để hiện gợi ý địa điểm Google Maps)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Nhập địa chỉ (VD: KCN Tân Bình, TP.HCM)..."
                  value={customerAddress}
                  onFocus={(e) => {
                    e.currentTarget.scrollIntoView({ block: 'center', behavior: 'smooth' });
                  }}
                  onChange={(e) => handleAddressTyping(e.target.value)}
                  className="flex-1 min-w-0 rounded-2xl bg-white/95 border border-white px-3.5 py-2.5 text-sm shadow-inner"
                />
                <button
                  type="button"
                  onClick={() => void handleLocateGps()}
                  disabled={locatingGps}
                  title="Bắt định vị GPS hiện tại"
                  className="liquid-glass-idle min-h-[44px] px-3 rounded-2xl inline-flex items-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer"
                >
                  <GpsLocateIcon3D className="w-5 h-5 relative z-10" />
                  <span className="relative z-10 hidden sm:inline">{locatingGps ? 'Đang định vị...' : 'GPS'}</span>
                </button>
                <a
                  href={getGoogleMapsUrl(customerAddress, customerLat, customerLng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Mở trên Google Maps"
                  className="liquid-glass-idle min-h-[44px] min-w-[44px] px-2.5 rounded-2xl inline-flex items-center justify-center shrink-0"
                >
                  <GMapIcon3D className="w-6 h-6 relative z-10" />
                </a>
              </div>
              {(suggestLoading || addressSuggestions.length > 0) && (
                <div className="liquid-floating-bubble rounded-2xl p-1.5 space-y-1 max-h-40 overflow-y-auto z-40">
                  {suggestLoading ? (
                    <div className="px-3 py-2 text-xs text-slate-600">Đang tìm gợi ý địa chỉ...</div>
                  ) : (
                    addressSuggestions.map((sug) => (
                      <button
                        key={sug.id}
                        type="button"
                        onClick={() => {
                          setCustomerAddress(sug.displayName);
                          setCustomerLat(sug.lat);
                          setCustomerLng(sug.lng);
                          setAddressSuggestions([]);
                          setGpsStatus(`Đã chọn từ bản đồ (${sug.lat.toFixed(4)}, ${sug.lng.toFixed(4)})`);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-sky-50 text-xs text-slate-800 flex items-start gap-2 cursor-pointer"
                      >
                        <GMapIcon3D className="w-4 h-4 shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{sug.displayName}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
              {gpsStatus && <div className="text-[11px] font-medium text-blue-800">{gpsStatus}</div>}
            </div>
          </div>

          {/* Multi-product Items + Photo/Video Upload right next to Machine Name */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Danh sách máy móc / sản phẩm</span>
              <GlassButton
                size="sm"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { id: `ITM-${Date.now()}`, name: '', quantity: 1, costPrice: 0, unitPrice: 0 },
                  ])
                }
              >
                <Plus className="w-4 h-4" />
                Thêm máy
              </GlassButton>
            </div>

            {items.map((item, idx) => (
              <div
                key={item.id}
                className="p-3.5 rounded-3xl liquid-glass-card space-y-2.5"
              >
                <select
                  value={item.productId || ''}
                  onChange={(e) => handleSelectInventoryProduct(idx, e.target.value)}
                  className="w-full rounded-2xl bg-white/95 border border-white px-3 py-2 text-xs shadow-inner"
                >
                  <option value="">-- Chọn từ kho (nếu có) --</option>
                  {products
                    .filter((p) => p.status === 'in_stock' || p.id === item.productId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        [{p.machineCode}] {p.name} ({formatVND(p.sellPrice)})
                      </option>
                    ))}
                </select>

                {/* Machine Name + Direct Photo & Video Upload Button right next to it */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Tên máy / model (VD: Máy may da trụ đứng Juki)..."
                    value={item.name}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                      )
                    }
                    className="flex-1 min-w-0 rounded-2xl bg-white/95 border border-white px-3.5 py-2.5 text-sm shadow-inner"
                  />
                  <label
                    title="Tải ảnh và video máy từ bộ nhớ"
                    className="liquid-glass-idle min-h-[44px] px-3 rounded-2xl inline-flex items-center gap-1.5 text-xs font-bold shrink-0 cursor-pointer"
                  >
                    <MediaUploadIcon3D className="w-6 h-6 relative z-10" />
                    <span className="relative z-10 hidden sm:inline">Ảnh / Video</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,video/*"
                      onChange={handleMediaFiles}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Attached thumbnails shown right below the machine name */}
                {idx === 0 && mediaAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {mediaAttachments.map((src, i) => (
                      <div key={i} className="relative w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-sm">
                        {src.startsWith('data:video') ? (
                          <video src={src} className="w-full h-full object-cover" />
                        ) : (
                          <img src={src} alt="Đính kèm" className="w-full h-full object-cover" />
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setMediaAttachments((prev) => prev.filter((_, j) => j !== i))
                          }
                          aria-label="Xóa tệp đính kèm"
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] cursor-pointer shadow"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">Số lượng</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={item.quantity > 0 ? String(item.quantity) : ''}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        setItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, quantity: raw ? Number(raw) : 0 } : x))
                        );
                      }}
                      onBlur={() => {
                        if (item.quantity < 1) {
                          setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: 1 } : x)));
                        }
                      }}
                      className="w-full rounded-2xl bg-white/95 border border-white px-2.5 py-2 text-sm font-mono-num shadow-inner"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">Giá vốn (VND)</label>
                    <MoneyInput
                      value={item.costPrice}
                      onValueChange={(nextVal) =>
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, costPrice: nextVal } : x)))
                      }
                      onBlurValidate={() => evaluateDeferredFinancialWarnings(true)}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">Giá bán (VND)</label>
                    <MoneyInput
                      value={item.unitPrice}
                      onValueChange={(nextVal) =>
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, unitPrice: nextVal } : x)))
                      }
                      onBlurValidate={() => evaluateDeferredFinancialWarnings(true)}
                      placeholder="VD: 18.000.000"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Separate Cash vs Bank Transfer for Deposit, Paid Amount, and Shipping Fee */}
          <div className="space-y-3">
            {renderPaymentMethodSection(
              'deposit',
              'Tiền nhận cọc',
              depositAmount,
              (val) => {
                setDepositAmount(val);
                if (paidAmount < val) setPaidAmount(val);
              },
              depositMethod,
              setDepositMethod,
              depositBankAccount,
              setDepositBankAccount
            )}

            {renderPaymentMethodSection(
              'paid',
              'Tiền thanh toán',
              paidAmount,
              setPaidAmount,
              paidMethod,
              setPaidMethod,
              paidBankAccount,
              setPaidBankAccount
            )}

            {renderPaymentMethodSection(
              'shipping',
              'Phí vận chuyển',
              shippingFee,
              setShippingFee,
              shippingMethod,
              setShippingMethod,
              shippingBankAccount,
              setShippingBankAccount
            )}
          </div>

          {/* Other costs, Warranty & Delivery date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chi phí khác (VND)</label>
              <MoneyInput
                value={otherCosts}
                onValueChange={setOtherCosts}
                placeholder="0"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bảo hành (tháng)</label>
              <input
                type="text"
                inputMode="numeric"
                value={warrantyMonths > 0 ? String(warrantyMonths) : ''}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '');
                  setWarrantyMonths(digits ? Number(digits) : 0);
                }}
                placeholder="12"
                className="w-full rounded-2xl bg-white/95 border border-white px-3 py-2 text-sm font-mono-num shadow-inner"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ngày giao máy</label>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full rounded-2xl bg-white/95 border border-white px-3 py-2 text-sm shadow-inner"
              />
            </div>
          </div>

          {/* Status & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!isQuote && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Trạng thái đơn</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as Order['status'])}
                  className="w-full rounded-2xl bg-white/95 border border-white px-3 py-2 text-sm shadow-inner"
                >
                  <option value="pending_delivery">Chờ giao máy</option>
                  <option value="delivered">Đã giao máy</option>
                  <option value="cancelled">Đã hủy</option>
                </select>
              </div>
            )}
            <div className={isQuote ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-2xl bg-white/95 border border-white px-3 py-2 text-sm shadow-inner"
              />
            </div>
          </div>

          {/* Financial Summary with explicit Shipping Fee */}
          <div className="p-3 rounded-2xl liquid-glass-card grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div>
              <div className="text-slate-600">Tổng tiền hàng</div>
              <strong className="font-mono-num text-sm text-slate-900">{formatVND(subtotal)}</strong>
            </div>
            <div>
              <div className="text-slate-600">Phí vận chuyển</div>
              <strong className="font-mono-num text-sm text-slate-900">{formatVND(shippingFee)}</strong>
            </div>
            <div>
              <div className="text-slate-600">Còn nợ</div>
              <strong className="font-mono-num text-sm text-rose-700">{formatVND(estimatedDebt)}</strong>
            </div>
            <div>
              <div className="text-slate-600">Lợi nhuận dự kiến</div>
              <strong className="font-mono-num text-sm text-emerald-700">{formatVND(estimatedProfit)}</strong>
            </div>
          </div>

          {confirmWarningMsg && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 space-y-2 text-xs text-amber-900">
              <div className="font-semibold">{confirmWarningMsg}</div>
              <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmWarningAccepted}
                  onChange={(e) => setConfirmWarningAccepted(e.target.checked)}
                  className="w-4 h-4 accent-amber-600"
                />
                <span>Xác nhận số liệu trên là đúng ý tôi và cho phép lưu</span>
              </label>
            </div>
          )}

          {formError && <p className="text-xs font-semibold text-rose-700">{formError}</p>}

          <div className="flex justify-end gap-2">
            <GlassButton onClick={() => setFormOpen(false)}>Hủy</GlassButton>
            <GlassButton type="submit" selected>
              <Check className="w-4 h-4" />
              {editingOrder ? 'Cập nhật' : isQuote ? 'Lưu báo giá' : 'Lưu đơn hàng'}
            </GlassButton>
          </div>
        </form>
      </GlassModal>

      {/* CRM Contacts Quick-Pick Modal (Fallback when native Contacts API unavailable on Desktop) */}
      <GlassModal
        open={contactsModalOpen}
        title="Chọn khách hàng từ Danh bạ CRM"
        onClose={() => setContactsModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3">
          <input
            type="search"
            placeholder="Tìm tên hoặc số điện thoại..."
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            className="w-full rounded-2xl bg-white border border-slate-300 px-3.5 py-2 text-sm"
          />
          {customers.length === 0 ? (
            <p className="text-xs text-slate-600 text-center py-6">
              Chưa có số khách hàng nào trong danh bạ nội bộ.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-2">
              {customers
                .filter((c) => {
                  const q = contactSearch.toLowerCase();
                  return (
                    !q ||
                    c.name.toLowerCase().includes(q) ||
                    c.phone.includes(q)
                  );
                })
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      handleSelectExistingCustomer(c.id);
                      setContactsModalOpen(false);
                    }}
                    className="liquid-glass-idle w-full p-3 rounded-2xl flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="relative z-10 min-w-0">
                      <div className="font-bold text-sm text-slate-900 truncate">{c.name}</div>
                      <div className="text-xs font-mono-num text-slate-600">{c.phone}</div>
                    </div>
                    <ContactsIcon3D className="w-6 h-6 relative z-10 shrink-0" />
                  </button>
                ))}
            </div>
          )}
        </div>
      </GlassModal>

      {/* Attached Machine Photo/Video Lightbox */}
      <GlassModal
        open={Boolean(viewerMediaSrc)}
        title="Hình ảnh / Video máy móc"
        onClose={() => setViewerMediaSrc(null)}
        maxWidthClass="max-w-2xl"
      >
        {viewerMediaSrc && (
          <div className="flex justify-center">
            {viewerMediaSrc.startsWith('data:video') ? (
              <video src={viewerMediaSrc} controls autoPlay className="w-full max-h-[65dvh] rounded-2xl bg-black" />
            ) : (
              <img src={viewerMediaSrc} alt="Chi tiết máy" className="max-w-full max-h-[65dvh] rounded-2xl object-contain" />
            )}
          </div>
        )}
      </GlassModal>

      {/* Keyboard-Safe Top-Anchored Official VietQR Bank Picker Modal */}
      <GlassModal
        open={activeBankPicker !== null}
        align="top"
        title="Chọn ngân hàng Việt Nam (VietQR)"
        onClose={() => setActiveBankPicker(null)}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3">
          <div className="sticky top-0 z-10 bg-white/85 backdrop-blur-md p-1 rounded-2xl">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                placeholder="Tìm tất cả ngân hàng Việt Nam (VCB, MB, ACB, MoMo...)"
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
                className="w-full rounded-2xl bg-white border border-slate-200 pl-9 pr-3 py-2 text-sm shadow-inner"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[52dvh] overflow-y-auto pr-1">
            {filteredBanksForModal.map((b) => {
              const selected = getActivePickerBankCode().toUpperCase() === b.code.toUpperCase();
              return (
                <button
                  key={b.code}
                  type="button"
                  onClick={() => applySelectedBank(b)}
                  className={`p-2 rounded-2xl flex flex-col items-center gap-1.5 text-center transition-all cursor-pointer ${
                    selected ? 'liquid-glass-active scale-[1.02]' : 'liquid-glass-idle'
                  }`}
                >
                  <div className="relative z-10">
                    <BankLogo
                      bankCode={b.code}
                      bankShortName={b.shortName}
                      logoUrl={b.logo}
                      size="md"
                    />
                  </div>
                  <span
                    className={`relative z-10 text-[11px] font-bold leading-tight line-clamp-2 ${
                      selected ? 'text-white' : 'text-slate-800'
                    }`}
                  >
                    {b.shortName}
                  </span>
                </button>
              );
            })}
            {filteredBanksForModal.length === 0 && (
              <div className="col-span-full py-6 text-center text-xs text-slate-500">
                Không tìm thấy ngân hàng phù hợp với "{bankSearch}".
              </div>
            )}
          </div>
        </div>
      </GlassModal>

      {/* Invoice Preview / PDF / JPG / Zalo / Bluetooth Modal — 6 Persistent Templates & Strict Non-Zero Rendering */}
      <GlassModal
        open={Boolean(previewOrder)}
        title={`Xem trước hóa đơn · ${previewOrder?.orderCode ?? ''}`}
        onClose={() => {
          setPreviewOrder(null);
          setExportNotice('');
          setBtStatus('');
        }}
        maxWidthClass="max-w-3xl"
      >
        {previewOrder && (() => {
          const vis = getVisibleInvoiceFields(previewOrder);
          const companyTitle = sanitizeBrandSpelling(settings.companyName || 'VĨ LƯƠNG MACHINERY');
          const companyAddr = sanitizeBrandSpelling(settings.companyAddress || '');
          const invoiceLogo = resolveInvoiceLogo(settings, defaultBrandLogo);
          const signerName = sanitizeBrandSpelling(settings.invoiceSignerName || 'Trần Vĩ Lương');
          const isK80 = paperSize === 'K80' || templateStyle === 'k80';
          const isA5 = paperSize === 'A5' || templateStyle === 'a5';

          const containerCls =
            isK80
              ? 'max-w-[300px] p-3 text-[9.5px] leading-snug'
              : isA5
                ? 'max-w-[500px] p-3.5 text-[10.5px] leading-snug'
                : 'max-w-[650px] p-5 text-[11px] leading-snug';

          const frameCls =
            templateStyle === 'classic'
              ? 'border-2 border-slate-800 rounded-none font-serif'
              : templateStyle === 'minimal'
                ? 'border border-slate-200 rounded-lg'
                : 'border border-slate-200 rounded-xl shadow-sm';

          const headerCls =
            templateStyle === 'professional'
              ? 'bg-slate-900 text-white rounded-xl p-3 border-b-0'
              : templateStyle === 'modern'
                ? 'bg-gradient-to-r from-sky-50 to-blue-50/70 rounded-xl p-3 border border-sky-200'
                : templateStyle === 'classic'
                  ? 'border-b-2 border-double border-slate-800 pb-2.5'
                  : 'border-b border-slate-300 pb-2.5';

          const shopNameSizeCls = isK80
            ? 'text-[14px]'
            : isA5
              ? 'text-[16px]'
              : 'text-[18px] sm:text-[20px]';

          return (
            <div className="space-y-3.5">
              {/* 6 Live Persistent Templates + Paper Size Controls */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {INVOICE_TEMPLATE_OPTIONS.map((tpl) => (
                    <GlassButton
                      key={tpl.id}
                      size="sm"
                      selected={templateStyle === tpl.id}
                      title={tpl.description}
                      onClick={() => {
                        setTemplateStyle(tpl.id);
                        setPaperSize(tpl.defaultPaper);
                        void repository.saveSettings({
                          ...settings,
                          invoiceTemplate: tpl.id,
                        });
                      }}
                    >
                      {tpl.label}
                    </GlassButton>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 mr-1">Khổ giấy:</span>
                  {(['A4', 'A5', 'K80'] as InvoicePaperSize[]).map((sz) => (
                    <GlassButton
                      key={sz}
                      size="sm"
                      selected={paperSize === sz}
                      onClick={() => setPaperSize(sz)}
                    >
                      Khổ {sz}
                    </GlassButton>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto bg-slate-100 rounded-2xl p-3">
                <div
                  ref={invoiceRef}
                  className={`bg-white text-slate-900 mx-auto ${frameCls} ${containerCls}`}
                >
                  {/* Header with Full Unclipped Shop Name & Custom/Default Logo */}
                  <div className={`flex items-start justify-between gap-3 ${headerCls}`}>
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {invoiceLogo && (
                        <img
                          src={invoiceLogo}
                          alt={companyTitle}
                          referrerPolicy="no-referrer"
                          className={`${
                            isK80 ? 'w-10 h-10' : 'w-12 h-12'
                          } rounded-xl object-cover border border-slate-200/80 bg-white shrink-0`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className={`font-display font-extrabold tracking-tight leading-tight break-words ${shopNameSizeCls}`}>
                          {companyTitle}
                        </div>
                        {companyAddr && (
                          <div
                            className={`text-[9.5px] leading-snug ${
                              templateStyle === 'professional' ? 'text-slate-200' : 'text-slate-600'
                            }`}
                          >
                            {companyAddr}
                          </div>
                        )}
                        {settings.companyPhone && (
                          <div
                            className={`text-[9.5px] font-mono-num ${
                              templateStyle === 'professional' ? 'text-slate-200' : 'text-slate-600'
                            }`}
                          >
                            ĐT: {settings.companyPhone}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Customer Info — Strictly Hide Empty Fields */}
                  <div
                    className={`my-2 py-1.5 space-y-0.5 text-[10px] ${
                      templateStyle === 'professional'
                        ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200'
                        : 'border-b border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[9.5px] text-slate-500">
                      <span className="font-mono-num font-bold text-slate-700">
                        {previewOrder.isQuote ? `Báo giá ${previewOrder.orderCode}` : previewOrder.orderCode}
                      </span>
                      <span>Ngày: {previewOrder.orderDate}</span>
                    </div>
                    <div>
                      <strong>Khách hàng:</strong> {previewOrder.customerName}
                      {vis.hasPhone ? ` · ${previewOrder.customerPhone}` : ''}
                    </div>
                    {vis.hasAddress && (
                      <div>
                        <strong>Địa chỉ:</strong> {previewOrder.customerAddress}
                      </div>
                    )}
                    {(vis.hasDeliveryDate || vis.hasWarranty) && (
                      <div className={templateStyle === 'professional' ? 'sm:col-span-2' : ''}>
                        {vis.hasDeliveryDate && (
                          <span>
                            <strong>Ngày giao:</strong> {previewOrder.deliveryDate}
                          </span>
                        )}
                        {vis.hasDeliveryDate && vis.hasWarranty && ' · '}
                        {vis.hasWarranty && (
                          <span>
                            <strong>Bảo hành:</strong> {previewOrder.warrantyMonths} tháng
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Product Items Table */}
                  <table
                    className={`w-full my-2 border-collapse text-left ${
                      templateStyle === 'classic' ? 'border border-slate-400' : ''
                    }`}
                  >
                    <thead>
                      <tr
                        className={`text-[9.5px] uppercase ${
                          templateStyle === 'classic'
                            ? 'bg-slate-100 border-b border-slate-400 text-slate-800'
                            : 'border-b border-slate-300 text-slate-600'
                        }`}
                      >
                        <th className={`py-1 px-1.5 ${templateStyle === 'classic' ? 'border-r border-slate-300' : ''}`}>
                          Tên máy / Hàng hóa
                        </th>
                        <th className={`py-1 px-1 text-center w-9 ${templateStyle === 'classic' ? 'border-r border-slate-300' : ''}`}>
                          SL
                        </th>
                        <th className={`py-1 px-1.5 text-right ${templateStyle === 'classic' ? 'border-r border-slate-300' : ''}`}>
                          Đơn giá
                        </th>
                        <th className="py-1 px-1.5 text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {previewOrder.items.map((it) => (
                        <tr key={it.id}>
                          <td className={`py-1 px-1.5 font-medium ${templateStyle === 'classic' ? 'border-r border-slate-300' : ''}`}>
                            {it.name}
                          </td>
                          <td className={`py-1 px-1 text-center font-mono-num ${templateStyle === 'classic' ? 'border-r border-slate-300' : ''}`}>
                            {it.quantity}
                          </td>
                          <td className={`py-1 px-1.5 text-right font-mono-num ${templateStyle === 'classic' ? 'border-r border-slate-300' : ''}`}>
                            {formatVND(it.unitPrice)}
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono-num font-semibold">
                            {formatVND(it.unitPrice * it.quantity)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {!isK80 && templateStyle !== 'minimal' && previewOrder.mediaAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 my-2">
                      {previewOrder.mediaAttachments
                        .filter((s) => s.startsWith('data:image'))
                        .slice(0, 4)
                        .map((img, i) => (
                          <img
                            key={i}
                            src={img}
                            alt="Ảnh máy"
                            className="w-12 h-12 object-cover rounded-lg border border-slate-200"
                          />
                        ))}
                    </div>
                  )}

                  {/* Financial Summary — Strictly Hide Any Zero / Empty Row */}
                  <div className="border-t border-slate-300 pt-2 space-y-0.5 text-right text-[10.5px]">
                    {previewOrder.totalAmount > 0 && (
                      <div>
                        Tổng tiền hàng:{' '}
                        <strong className="font-mono-num">{formatVND(previewOrder.totalAmount)}</strong>
                      </div>
                    )}
                    {vis.hasShippingFee && (
                      <div>
                        Phí vận chuyển:{' '}
                        <strong className="font-mono-num">{formatVND(previewOrder.shippingFee)}</strong>
                      </div>
                    )}
                    {vis.hasOtherCosts && (
                      <div>
                        Chi phí khác:{' '}
                        <strong className="font-mono-num">{formatVND(previewOrder.otherCosts)}</strong>
                      </div>
                    )}
                    {vis.hasDeposit && (
                      <div>
                        Tiền đặt cọc:{' '}
                        <strong className="font-mono-num text-blue-700">
                          {formatVND(previewOrder.depositAmount)}
                        </strong>
                      </div>
                    )}
                    {vis.hasPaid && (
                      <div>
                        Đã thanh toán:{' '}
                        <strong className="font-mono-num text-emerald-700">
                          {formatVND(previewOrder.paidAmount)}
                        </strong>
                      </div>
                    )}
                    {vis.hasDebt && (
                      <div>
                        Còn lại:{' '}
                        <strong className="font-mono-num text-rose-700">
                          {formatVND(previewOrder.debtAmount)}
                        </strong>
                      </div>
                    )}
                  </div>

                  {vis.hasNotes && (
                    <div className="mt-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-[10px] text-slate-700">
                      <strong>Ghi chú:</strong> {previewOrder.notes}
                    </div>
                  )}

                  {vis.hasBankAccount && previewOrder.bankAccount && (
                    <div className="mt-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-[10px] flex flex-wrap items-center gap-1.5">
                      <span className="font-bold">{previewOrder.bankAccount.bankName}:</span>
                      <span className="font-mono-num font-bold">
                        {previewOrder.bankAccount.accountNumber}
                      </span>
                      {previewOrder.bankAccount.accountHolder && (
                        <span>· {previewOrder.bankAccount.accountHolder}</span>
                      )}
                    </div>
                  )}

                  {/* Enlarged Signature Image (+20-30%) & Bold Signer Name */}
                  <div className="mt-4 grid grid-cols-2 gap-3 text-center text-[10.5px] text-slate-700 pt-2.5 border-t border-dashed border-slate-300">
                    <div className="flex flex-col items-center justify-between min-h-[124px]">
                      <div className="font-bold">Khách hàng ký nhận</div>
                      <div className="w-36 border-b border-slate-300 pt-16 text-[9.5px] text-slate-400">
                        (Ký &amp; ghi rõ họ tên)
                      </div>
                    </div>
                    <div className="flex flex-col items-center justify-between min-h-[124px]">
                      <div className="font-bold">Đại diện {companyTitle}</div>
                      {settings.companySignatureDataUrl ? (
                        <img
                          src={settings.companySignatureDataUrl}
                          alt="Chữ ký đại diện"
                          className="h-28 sm:h-32 w-auto max-w-[240px] mx-auto my-1 object-contain"
                        />
                      ) : (
                        <div className="w-36 border-b border-slate-300 pt-12 text-[9.5px] text-slate-400">
                          (Ký &amp; đóng dấu)
                        </div>
                      )}
                      <div className="text-sm font-bold text-slate-900 mt-0.5">{signerName}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <GlassButton
                  size="sm"
                  selected
                  onClick={async () => {
                    if (!invoiceRef.current) return;
                    try {
                      await exportElementToPDF(invoiceRef.current, previewOrder.orderCode, paperSize);
                      setExportNotice(`Đã xuất PDF khổ ${paperSize}.`);
                    } catch (err: unknown) {
                      const entry = appErrorManager.reportError('Xuất PDF', err, { fallbackAction: 'xuất hóa đơn PDF', settings });
                      setExportNotice(entry.userMessage);
                    }
                  }}
                >
                  <FileText className="w-4 h-4" />
                  Xuất PDF
                </GlassButton>
                <GlassButton
                  size="sm"
                  onClick={async () => {
                    if (!invoiceRef.current) return;
                    try {
                      await exportElementToJPG(invoiceRef.current, previewOrder.orderCode);
                      setExportNotice('Đã xuất ảnh JPG hóa đơn.');
                    } catch (err: unknown) {
                      const entry = appErrorManager.reportError('Xuất JPG', err, { fallbackAction: 'xuất ảnh JPG hóa đơn', settings });
                      setExportNotice(entry.userMessage);
                    }
                  }}
                >
                  <ImageIcon className="w-4 h-4" />
                  Xuất JPG
                </GlassButton>
                <GlassButton
                  size="sm"
                  onClick={async () => {
                    try {
                      const res = await shareInvoiceToZalo(previewOrder, invoiceRef.current);
                      setExportNotice(res.message);
                    } catch (err: unknown) {
                      const entry = appErrorManager.reportError('Chia sẻ Zalo', err, { fallbackAction: 'chia sẻ hóa đơn qua Zalo', settings });
                      setExportNotice(entry.userMessage);
                    }
                  }}
                >
                  <Share2 className="w-4 h-4" />
                  Chia sẻ Zalo
                </GlassButton>
                <GlassButton
                  size="sm"
                  onClick={async () => {
                    const st = await checkBluetoothPrinterStatus();
                    setBtStatus(st.detail);
                    if (!btSystemState.systemEnabled) {
                      const toggled = await toggleOrEnableBluetooth(true);
                      setBtStatus(toggled.message);
                    }
                  }}
                >
                  <Bluetooth className="w-4 h-4" />
                  Kiểm tra máy in
                </GlassButton>
                <GlassButton
                  size="sm"
                  onClick={async () => {
                    if (!btSystemState.systemEnabled) {
                      const enabled = await toggleOrEnableBluetooth(true);
                      setBtStatus(enabled.message);
                      if (!enabled.systemEnabled) return;
                    }
                    const text = formatEscPosReceiptText(
                      previewOrder,
                      companyTitle,
                      settings.companyPhone
                    );
                    const res = await printBluetoothReceipt(text);
                    setBtStatus(res.message);
                    if (!res.ok) {
                      appErrorManager.reportValidation('In Bluetooth', res.message, res.message, settings, true);
                    }
                  }}
                >
                  <Printer className="w-4 h-4" />
                  In Bluetooth
                </GlassButton>
              </div>
              {/* Synchronized Bluetooth Quick Settings Switch */}
              <div className="p-2.5 rounded-2xl bg-white/75 border border-white flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Bluetooth className={`w-3.5 h-3.5 ${btSystemState.systemEnabled ? 'text-sky-600' : 'text-slate-400'}`} />
                    <span>
                      Bluetooth hệ thống: {btSystemState.systemEnabled ? 'Đang BẬT' : 'Đang TẮT'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {btSystemState.detail}
                  </div>
                </div>
                <GlassToggle
                  checked={btSystemState.systemEnabled}
                  ariaLabel="Bật hoặc tắt Bluetooth đồng bộ Quick Settings"
                  onChange={async (nextVal) => {
                    const res = await toggleOrEnableBluetooth(nextVal);
                    setBtStatus(res.message);
                  }}
                />
              </div>
              {(exportNotice || btStatus) && (
                <div className="text-xs font-medium text-slate-700 bg-white/70 rounded-xl p-2.5 border border-white">
                  {exportNotice} {btStatus}
                </div>
              )}
            </div>
          );
        })()}
      </GlassModal>
    </div>
  );
};
