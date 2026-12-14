export type RoleType = 'owner' | 'manager' | 'sales' | 'technician';

export type ThemeColorId =
  | 'white'
  | 'blue'
  | 'teal'
  | 'purple'
  | 'indigo'
  | 'sky'
  | 'gray'
  | 'pearl';

export type TabId =
  | 'overview'
  | 'orders'
  | 'customers'
  | 'inventory'
  | 'assistant'
  | 'web'
  | 'notifications'
  | 'history'
  | 'settings';

export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  role: RoleType;
  createdAt: string;
  updatedAt: string;
}

export interface Employee {
  id: string;
  userId?: string;
  name: string;
  phone: string;
  roleId: string;
  deviceIds: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface Role {
  id: string;
  name: string;
  code: RoleType;
  permissions: string[];
}

export interface Permission {
  code: string;
  label: string;
  module: string;
}

export interface Device {
  id: string;
  name: string;
  platform: 'android' | 'web';
  employeeId?: string;
  lastActiveAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  specialties: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface RepairLog {
  id: string;
  date: string;
  description: string;
  cost: number;
  technician: string;
  notes?: string;
}

export type ProductStatus = 'in_stock' | 'sold' | 'repairing';

export interface Product {
  id: string;
  machineCode: string;
  name: string;
  brand: string;
  model: string;
  category: 'sewing' | 'cutting' | 'pressing' | 'skiving' | 'stamping' | 'other';
  manufactureYear: number;
  importPrice: number;
  costPrice: number;
  sellPrice: number;
  condition: string;
  specs: string;
  images: string[];
  importDate: string;
  supplierId?: string;
  supplierName?: string;
  status: ProductStatus;
  repairHistory: RepairLog[];
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  address: string;
  notes: string;
  careReminderDate?: string;
  primarySource?: NotificationCategory;
  sources?: NotificationCategory[];
  sourceHandles?: string[];
  interactionCount?: number;
  lastInteractionAt?: string;
  totalSpent: number;
  totalDebt: number;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface OrderItem {
  id: string;
  productId?: string;
  machineCode?: string;
  name: string;
  model?: string;
  quantity: number;
  costPrice: number;
  unitPrice: number;
}

export interface BankAccountInfo {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export type OrderStatus = 'quote' | 'pending_delivery' | 'delivered' | 'cancelled';

export interface Order {
  id: string;
  orderCode: string;
  isQuote: boolean;
  convertedFromQuoteId?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: OrderItem[];
  mediaAttachments: string[];
  costTotal: number;
  subtotal: number;
  shippingFee: number;
  otherCosts: number;
  totalAmount: number;
  depositAmount: number;
  paidAmount: number;
  debtAmount: number;
  profit: number;
  paymentMethod: 'cash' | 'transfer' | 'mixed';
  bankAccount?: BankAccountInfo;
  depositMethod?: 'cash' | 'transfer';
  depositBankAccount?: BankAccountInfo;
  paidMethod?: 'cash' | 'transfer';
  paidBankAccount?: BankAccountInfo;
  shippingMethod?: 'cash' | 'transfer';
  shippingBankAccount?: BankAccountInfo;
  customerLat?: number;
  customerLng?: number;
  warrantyMonths: number;
  warrantyEndDate?: string;
  deliveryDate: string;
  orderDate: string;
  status: OrderStatus;
  notes: string;
  sourceNotificationId?: string;
  signatureDataUrl?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface Payment {
  id: string;
  orderId: string;
  orderCode: string;
  customerId: string;
  customerName: string;
  amount: number;
  kind: 'deposit' | 'installment' | 'final' | 'refund' | 'excess';
  method: 'cash' | 'transfer';
  bankAccount?: BankAccountInfo;
  paidAt: string;
  note: string;
  sourceNotificationId?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface Expense {
  id: string;
  orderId?: string;
  title: string;
  category: 'shipping' | 'repair' | 'parts' | 'marketing' | 'operation' | 'other';
  amount: number;
  method: 'cash' | 'transfer';
  expenseDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface WarrantyRecord {
  id: string;
  orderId?: string;
  productId?: string;
  machineName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  startDate: string;
  endDate: string;
  nextMaintenanceDate?: string;
  type: 'warranty' | 'maintenance' | 'care';
  status: 'active' | 'due_soon' | 'completed' | 'expired';
  notes: string;
  calendarEventId?: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface InventoryTransaction {
  id: string;
  productId: string;
  machineCode: string;
  productName: string;
  type: 'import' | 'sale' | 'repair_out' | 'repair_in' | 'adjustment';
  quantityDelta: number;
  referenceId?: string;
  note: string;
  occurredAt: string;
  createdAt: string;
}

export type NotificationCategory = 'zalo' | 'sms' | 'messenger' | 'bank' | 'other';

export interface NotificationHistory {
  id: string;
  packageName: string;
  appName: string;
  sender: string;
  title: string;
  content: string;
  receivedAt: string;
  isRead: boolean;
  spokenAt?: string;
  category: NotificationCategory;
  contentHash: string;
}

export type AnalysisKind =
  | 'deposit'
  | 'potential_lead'
  | 'receivable'
  | 'bank_cashflow'
  | 'schedule'
  | 'none';

export interface NotificationAnalysis {
  id: string;
  notificationId: string;
  kind: AnalysisKind;
  detectedCustomerName?: string;
  detectedPhone?: string;
  detectedAmount?: number;
  detectedMachine?: string;
  detectedBank?: string;
  detectedAddress?: string;
  originalContent?: string;
  confirmedFields?: string[];
  unconfirmedFields?: string[];
  cashDirection?: 'in' | 'out';
  suggestedActionTitle: string;
  summary: string;
  confidence: number;
  analyzedAt: string;
  contentHash: string;
}

export type TaskStatus = 'pending' | 'done' | 'dismissed';

export type DepositWorkflowStatus =
  | 'cho_xu_ly'
  | 'cho_bo_sung'
  | 'cho_tao_don'
  | 'da_tao_don'
  | 'da_xu_ly';

export interface AssistantTask {
  id: string;
  notificationId?: string;
  mergedNotificationIds?: string[];
  orderId?: string;
  customerId?: string;
  kind: AnalysisKind | 'warranty_reminder' | 'care_reminder';
  title: string;
  description: string;
  amount?: number;
  customerName?: string;
  phone?: string;
  address?: string;
  machineHint?: string;
  detectedBank?: string;
  originalContent?: string;
  confirmedFields?: string[];
  unconfirmedFields?: string[];
  workflowStatus?: DepositWorkflowStatus;
  sourceCategory?: NotificationCategory;
  sourceApp?: string;
  sourceTime?: string;
  dueDate?: string;
  status: TaskStatus;
  userConfirmedData?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantConversation {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  intent?: string;
  actionSummary?: string;
  timestamp: string;
}

export interface SyncLog {
  id: string;
  entityType: string;
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'sync_drive' | 'restore_drive';
  version: number;
  deviceId: string;
  summary: string;
  status: 'queued' | 'synced' | 'conflict_resolved' | 'failed';
  createdAt: string;
}

export interface SyncQueueItem {
  id: string;
  entityType: string;
  entityId: string;
  payload: string;
  version: number;
  updatedAt: string;
  attempts: number;
}

export interface NotificationAppRule {
  packageName: string;
  appName: string;
  category: NotificationCategory;
  enabled: boolean;
}

export interface AIProviderConfig {
  id: string;
  name: string;
  type: 'gemini_server' | 'openai_compatible' | 'custom';
  endpoint: string;
  model: string;
  keyPortalUrl: string;
  hasCustomKey?: boolean;
  enabled: boolean;
  priority: number;
  lastError?: string;
  lastErrorCategory?: string;
}

export type InvoiceTemplateId =
  | 'classic'
  | 'modern'
  | 'minimal'
  | 'professional'
  | 'k80'
  | 'a5';

export interface AppSettings {
  themeColor: ThemeColorId;
  glassOpacity: number; // 0.35 to 0.95
  reduceMotion: boolean;
  wakeWord: string;
  ttsVoiceId: string;
  ttsRate: number;
  ttsVolume: number;
  mediaVolume: number;
  notificationsEnabled: boolean;
  readInDndHours: boolean;
  readAppName: boolean;
  readSender: boolean;
  readContent: boolean;
  repeatMinutes: 0 | 15 | 30;
  weatherAlertEnabled: boolean;
  weatherCity: string;
  weatherLat: number;
  weatherLon: number;
  autoDeleteDays: 0 | 7 | 15 | 30 | 60 | 90;
  activeHours: number[]; // 0..23
  notificationApps: NotificationAppRule[];
  defaultBankAccount: BankAccountInfo;
  savedBankAccounts: BankAccountInfo[];
  companyName: string;
  companyPhone: string;
  companyAddress: string;
  companyLogoDataUrl?: string;
  companySignatureDataUrl?: string;
  invoiceTemplate?: InvoiceTemplateId;
  invoiceSignerName?: string;
  aiProviders: AIProviderConfig[];
  serverBaseUrl?: string;
  deviceId: string;
}

export interface BrowserHistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: string;
}
