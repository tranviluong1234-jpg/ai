import { sqliteAdapter } from './sqliteAdapter';
import type {
  AppSettings,
  AssistantConversation,
  AssistantTask,
  BrowserHistoryEntry,
  Customer,
  Device,
  Employee,
  Expense,
  InventoryTransaction,
  NotificationAnalysis,
  NotificationCategory,
  NotificationHistory,
  Order,
  Payment,
  Permission,
  Product,
  Role,
  Supplier,
  SyncLog,
  SyncQueueItem,
  WarrantyRecord,
} from '../../types/domain';

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 10) {
    return '0' + digits.slice(2);
  }
  return digits;
}

export function computeContentHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createDefaultSettings(): AppSettings {
  return {
    themeColor: 'blue',
    glassOpacity: 0.72,
    reduceMotion: false,
    wakeWord: 'OK trợ lý',
    ttsVoiceId: 'vi-VN-standard-female',
    ttsRate: 1.0,
    ttsVolume: 0.9,
    mediaVolume: 0.75,
    notificationsEnabled: true,
    readInDndHours: false,
    readAppName: true,
    readSender: true,
    readContent: true,
    repeatMinutes: 0,
    weatherAlertEnabled: true,
    weatherCity: 'TP. Hồ Chí Minh',
    weatherLat: 10.8231,
    weatherLon: 106.6297,
    autoDeleteDays: 0,
    activeHours: Array.from({ length: 24 }, (_, i) => i),
    notificationApps: [
      { packageName: 'com.zing.zalo', appName: 'Zalo', category: 'zalo', enabled: true },
      { packageName: 'com.facebook.orca', appName: 'Messenger', category: 'messenger', enabled: true },
      { packageName: 'com.android.mms', appName: 'Tin nhắn SMS', category: 'sms', enabled: true },
      { packageName: 'com.VCB', appName: 'Vietcombank', category: 'bank', enabled: true },
      { packageName: 'vn.com.techcombank.bb.app', appName: 'Techcombank', category: 'bank', enabled: true },
      { packageName: 'com.mbmobile', appName: 'MB Bank', category: 'bank', enabled: true },
      { packageName: 'com.vnpay.bidv', appName: 'BIDV SmartBanking', category: 'bank', enabled: true },
      { packageName: 'com.vietinbank.ipay', appName: 'VietinBank iPay', category: 'bank', enabled: true },
      { packageName: 'mobile.acb.com.vn', appName: 'ACB ONE', category: 'bank', enabled: true },
    ],
    defaultBankAccount: {
      bankCode: 'VCB',
      bankName: 'Vietcombank',
      accountNumber: '',
      accountHolder: 'TRAN VI LUONG',
    },
    savedBankAccounts: [],
    companyName: 'VĨ LƯƠNG MACHINERY',
    companyPhone: '',
    companyAddress: 'Chuyên máy móc ngành giày da, ba lô, túi xách',
    companyLogoDataUrl: '',
    invoiceTemplate: 'modern',
    invoiceSignerName: 'Trần Vĩ Lương',
    aiProviders: [
      {
        id: 'gemini-server',
        name: 'Gemini AI (Máy chủ tích hợp)',
        type: 'gemini_server',
        endpoint: '/api/ai/chat',
        model: 'gemini-4-hydrogen',
        keyPortalUrl: 'https://aistudio.google.com/apikey',
        hasCustomKey: false,
        enabled: true,
        priority: 1,
      },
      {
        id: 'openai-backup',
        name: 'OpenAI / Tương thích (Dự phòng)',
        type: 'openai_compatible',
        endpoint: 'https://api.openai.com/v1/chat/completions',
        model: 'gpt-4o-mini',
        keyPortalUrl: 'https://platform.openai.com/api-keys',
        hasCustomKey: false,
        enabled: false,
        priority: 2,
      },
      {
        id: 'groq-backup',
        name: 'Groq Cloud (Dự phòng nhanh)',
        type: 'openai_compatible',
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'llama-3.3-70b-versatile',
        keyPortalUrl: 'https://console.groq.com/keys',
        hasCustomKey: false,
        enabled: false,
        priority: 3,
      },
    ],
    serverBaseUrl: '',
    deviceId: 'DEV-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
  };
}

export interface FullBackupBundle {
  schemaVersion: number;
  exportedAt: string;
  deviceId: string;
  settings: AppSettings;
  customers: Customer[];
  suppliers: Supplier[];
  products: Product[];
  orders: Order[];
  payments: Payment[];
  expenses: Expense[];
  warranties: WarrantyRecord[];
  inventoryTransactions: InventoryTransaction[];
  notifications: NotificationHistory[];
  analyses: NotificationAnalysis[];
  tasks: AssistantTask[];
  conversations: AssistantConversation[];
  employees: Employee[];
  roles: Role[];
  devices: Device[];
  syncLogs: SyncLog[];
}

function parsePayloads<T>(rows: Array<{ payload: string }>): T[] {
  const out: T[] = [];
  for (const r of rows) {
    try {
      out.push(JSON.parse(r.payload) as T);
    } catch {
      // skip corrupt row safely
    }
  }
  return out;
}

class BusinessRepository {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    for (const fn of this.listeners) {
      fn();
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      await sqliteAdapter.init();
      await this.ensureDefaultRolesAndSettings();
      this.initialized = true;
      await this.purgeExpiredNotificationsIfConfigured(false);
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  private async ensureDefaultRolesAndSettings(): Promise<void> {
    const existingRoles = await sqliteAdapter.queryAll('SELECT id FROM roles LIMIT 1');
    const existingSettings = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM app_settings WHERE key = ?',
      ['main']
    );
    if (existingRoles.length > 0 && existingSettings) return;

    await sqliteAdapter.runInTransaction(async () => {
      if (existingRoles.length === 0) {
        const defaults: Array<{ role: Role; perms: Permission[] }> = [
          {
            role: {
              id: 'role-owner',
              code: 'owner',
              name: 'Chủ doanh nghiệp',
              permissions: ['*'],
            },
            perms: [
              { code: 'orders.write', label: 'Tạo & sửa đơn hàng', module: 'orders' },
              { code: 'orders.delete', label: 'Xóa đơn hàng', module: 'orders' },
              { code: 'finance.view', label: 'Xem lãi lỗ & doanh thu', module: 'overview' },
              { code: 'inventory.write', label: 'Quản lý kho máy móc', module: 'inventory' },
              { code: 'sync.manage', label: 'Sao lưu & khôi phục Drive', module: 'settings' },
            ],
          },
          {
            role: {
              id: 'role-sales',
              code: 'sales',
              name: 'Nhân viên kinh doanh',
              permissions: ['orders.write', 'customers.write', 'inventory.read'],
            },
            perms: [],
          },
          {
            role: {
              id: 'role-tech',
              code: 'technician',
              name: 'Kỹ thuật bảo hành',
              permissions: ['inventory.write', 'warranty.write'],
            },
            perms: [],
          },
        ];

        for (const item of defaults) {
          await sqliteAdapter.run(
            'INSERT OR IGNORE INTO roles (id, code, name, payload) VALUES (?, ?, ?, ?)',
            [item.role.id, item.role.code, item.role.name, JSON.stringify(item.role)]
          );
          for (const p of item.perms) {
            await sqliteAdapter.run(
              'INSERT OR IGNORE INTO permissions (code, label, module) VALUES (?, ?, ?)',
              [p.code, p.label, p.module]
            );
          }
        }
      }

      if (!existingSettings) {
        const def = createDefaultSettings();
        await sqliteAdapter.run(
          'INSERT INTO app_settings (key, payload, updatedAt) VALUES (?, ?, ?)',
          ['main', JSON.stringify(def), new Date().toISOString()]
        );
      }
    });
  }

  async logSync(
    entityType: string,
    entityId: string,
    action: SyncLog['action'],
    version: number,
    summary: string,
    enqueue = true
  ): Promise<void> {
    const settings = await this.getSettings();
    const now = new Date().toISOString();
    const log: SyncLog = {
      id: createId('SYNC'),
      entityType,
      entityId,
      action,
      version,
      deviceId: settings.deviceId,
      summary,
      status: enqueue ? 'queued' : 'synced',
      createdAt: now,
    };
    await sqliteAdapter.run(
      'INSERT INTO sync_logs (id, entityType, entityId, action, status, createdAt, payload) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [log.id, log.entityType, log.entityId, log.action, log.status, log.createdAt, JSON.stringify(log)]
    );

    if (enqueue) {
      const queueItem: SyncQueueItem = {
        id: createId('Q'),
        entityType,
        entityId,
        payload: JSON.stringify({ action, summary }),
        version,
        updatedAt: now,
        attempts: 0,
      };
      await sqliteAdapter.run(
        'INSERT OR REPLACE INTO sync_queue (id, entityType, entityId, payload, version, updatedAt, attempts) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          `${entityType}:${entityId}`,
          queueItem.entityType,
          queueItem.entityId,
          queueItem.payload,
          queueItem.version,
          queueItem.updatedAt,
          0,
        ]
      );
    }
  }

  async getSettings(): Promise<AppSettings> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM app_settings WHERE key = ?',
      ['main']
    );
    if (!row) return createDefaultSettings();
    const parsed = JSON.parse(row.payload) as Partial<AppSettings>;
    const merged = { ...createDefaultSettings(), ...parsed };
    if (merged.companyName) {
      merged.companyName = merged.companyName
        .replace(/VĨ LƯỢNG/g, 'VĨ LƯƠNG')
        .replace(/Vĩ Lượng/g, 'Vĩ Lương');
    }
    if (merged.companyAddress) {
      merged.companyAddress = merged.companyAddress
        .replace(/VĨ LƯỢNG/g, 'VĨ LƯƠNG')
        .replace(/Vĩ Lượng/g, 'Vĩ Lương');
    }
    if (!merged.invoiceSignerName) {
      merged.invoiceSignerName = 'Trần Vĩ Lương';
    }
    return merged;
  }

  async saveSettings(next: AppSettings): Promise<void> {
    await this.init();
    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO app_settings (key, payload, updatedAt) VALUES (?, ?, ?)',
      ['main', JSON.stringify(next), new Date().toISOString()]
    );
    this.notify();
  }

  // --- CUSTOMERS ---
  async getCustomers(): Promise<Customer[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM customers ORDER BY updatedAt DESC'
    );
    return parsePayloads<Customer>(rows);
  }

  async saveCustomer(
    input: Omit<Customer, 'id' | 'normalizedPhone' | 'createdAt' | 'updatedAt' | 'version'> & {
      id?: string;
      version?: number;
    }
  ): Promise<Customer> {
    await this.init();
    const now = new Date().toISOString();
    const norm = normalizePhone(input.phone);

    // Check existing by ID or normalized phone to prevent unintentional duplicates
    const existingById = input.id
      ? await sqliteAdapter.queryOne<{ payload: string }>('SELECT payload FROM customers WHERE id = ?', [
          input.id,
        ])
      : null;

    let existing: Customer | null = existingById ? (JSON.parse(existingById.payload) as Customer) : null;
    if (!existing && norm.length >= 8) {
      const byPhone = await sqliteAdapter.queryOne<{ payload: string }>(
        'SELECT payload FROM customers WHERE normalizedPhone = ? LIMIT 1',
        [norm]
      );
      if (byPhone) existing = JSON.parse(byPhone.payload) as Customer;
    }

    const mergedSources = Array.from(
      new Set([
        ...(existing?.sources ?? []),
        ...(existing?.primarySource ? [existing.primarySource] : []),
        ...(input.sources ?? []),
        ...(input.primarySource ? [input.primarySource] : []),
      ])
    );

    const mergedHandles = Array.from(
      new Set([...(existing?.sourceHandles ?? []), ...(input.sourceHandles ?? [])].filter(Boolean))
    );

    const customer: Customer = {
      id: existing?.id ?? input.id ?? createId('CUS'),
      name: input.name.trim() || existing?.name || 'Khách hàng mới',
      phone: input.phone.trim() || existing?.phone || '',
      normalizedPhone: norm || existing?.normalizedPhone || '',
      address: input.address.trim() || existing?.address || '',
      notes: input.notes ?? existing?.notes ?? '',
      careReminderDate: input.careReminderDate ?? existing?.careReminderDate,
      primarySource:
        input.primarySource ?? existing?.primarySource ?? mergedSources[0],
      sources: mergedSources.length > 0 ? mergedSources : undefined,
      sourceHandles: mergedHandles.length > 0 ? mergedHandles : undefined,
      interactionCount: input.interactionCount ?? existing?.interactionCount ?? 0,
      lastInteractionAt: input.lastInteractionAt ?? existing?.lastInteractionAt,
      totalSpent: input.totalSpent ?? existing?.totalSpent ?? 0,
      totalDebt: input.totalDebt ?? existing?.totalDebt ?? 0,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      version: (existing?.version ?? 0) + 1,
    };

    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO customers (id, name, phone, normalizedPhone, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        customer.id,
        customer.name,
        customer.phone,
        customer.normalizedPhone,
        JSON.stringify(customer),
        customer.version,
        customer.updatedAt,
      ]
    );
    await this.logSync(
      'customer',
      customer.id,
      existing ? 'update' : 'create',
      customer.version,
      `Khách hàng ${customer.name}`
    );
    this.notify();
    return customer;
  }

  async upsertCustomerFromSource(input: {
    name?: string;
    phone?: string;
    address?: string;
    source: NotificationCategory;
    handle?: string;
    timestamp: string;
    note?: string;
  }): Promise<Customer | null> {
    await this.init();
    const normPhone = normalizePhone(input.phone || '');
    const cleanName = (input.name || '').trim();
    const cleanHandle = (input.handle || '').trim();

    // Never create fake customer records when sender is empty/generic and no phone exists
    if (!cleanName && normPhone.length < 8) {
      return null;
    }

    const existingList = await this.getCustomers();
    let matched: Customer | undefined;

    if (normPhone.length >= 8) {
      matched = existingList.find((c) => c.normalizedPhone === normPhone);
    }
    if (!matched && cleanHandle) {
      const handleNorm = cleanHandle.toLowerCase();
      matched = existingList.find((c) => {
        // Strict: do NOT match purely on customer display name; require verified source + sourceHandle match
        // and no conflicting phone numbers
        if (normPhone.length >= 8 && c.normalizedPhone.length >= 8 && c.normalizedPhone !== normPhone) {
          return false;
        }
        const sameSource = c.primarySource === input.source || (c.sources ?? []).includes(input.source);
        const hasExactHandle = (c.sourceHandles ?? []).some((h) => h.toLowerCase() === handleNorm);
        return sameSource && hasExactHandle;
      });
    }

    const handleTag = cleanHandle ? `${input.source}:${cleanHandle}` : '';
    const nextSources = Array.from(
      new Set([...(matched?.sources ?? []), ...(matched?.primarySource ? [matched.primarySource] : []), input.source])
    );
    const nextHandles = Array.from(
      new Set([...(matched?.sourceHandles ?? []), cleanHandle, handleTag].filter(Boolean))
    );

    const saved = await this.saveCustomer({
      id: matched?.id,
      name: matched?.name || cleanName || `Khách ${normPhone}`,
      phone: matched?.phone || input.phone || '',
      address: matched?.address || input.address || '',
      notes: matched?.notes
        ? input.note && !matched.notes.includes(input.note)
          ? `${matched.notes}\n${input.note}`.slice(0, 600)
          : matched.notes
        : input.note || '',
      careReminderDate: matched?.careReminderDate,
      primarySource:
        matched?.primarySource && matched.primarySource !== 'other'
          ? matched.primarySource
          : input.source,
      sources: nextSources,
      sourceHandles: nextHandles,
      interactionCount: (matched?.interactionCount ?? 0) + 1,
      lastInteractionAt: input.timestamp,
      totalSpent: matched?.totalSpent ?? 0,
      totalDebt: matched?.totalDebt ?? 0,
    });
    return saved;
  }

  async updateCustomerClassification(
    customerId: string,
    patch: { name?: string; primarySource: NotificationCategory; sources?: NotificationCategory[] }
  ): Promise<Customer | null> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM customers WHERE id = ?',
      [customerId]
    );
    if (!row) return null;
    const existing = JSON.parse(row.payload) as Customer;
    const mergedSources = Array.from(
      new Set([...(existing.sources ?? []), ...(patch.sources ?? []), patch.primarySource])
    );
    return this.saveCustomer({
      ...existing,
      id: existing.id,
      name: patch.name?.trim() || existing.name,
      primarySource: patch.primarySource,
      sources: mergedSources,
    });
  }

  async deleteCustomer(id: string): Promise<void> {
    await this.init();
    await sqliteAdapter.run('DELETE FROM customers WHERE id = ?', [id]);
    await this.logSync('customer', id, 'delete', 1, `Xóa khách hàng ${id}`);
    this.notify();
  }

  async mergeDuplicateCustomers(): Promise<number> {
    await this.init();
    const customers = await this.getCustomers();
    const groups = new Map<string, Customer[]>();
    for (const c of customers) {
      if (!c.normalizedPhone || c.normalizedPhone.length < 7) continue;
      const list = groups.get(c.normalizedPhone) ?? [];
      list.push(c);
      groups.set(c.normalizedPhone, list);
    }

    let mergedCount = 0;
    for (const [, list] of groups) {
      if (list.length < 2) continue;
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const primary = list[0];
      const duplicates = list.slice(1);

      for (const dup of duplicates) {
        // Re-link orders & payments & warranties to primary customer
        const orders = await this.getOrders();
        for (const ord of orders) {
          if (ord.customerId === dup.id) {
            ord.customerId = primary.id;
            ord.version += 1;
            ord.updatedAt = new Date().toISOString();
            await sqliteAdapter.run(
              'UPDATE orders SET customerId = ?, payload = ?, version = ?, updatedAt = ? WHERE id = ?',
              [primary.id, JSON.stringify(ord), ord.version, ord.updatedAt, ord.id]
            );
          }
        }
        primary.notes = [primary.notes, dup.notes].filter(Boolean).join(' | ');
        if (!primary.address && dup.address) primary.address = dup.address;
        await sqliteAdapter.run('DELETE FROM customers WHERE id = ?', [dup.id]);
        mergedCount++;
      }

      primary.version += 1;
      primary.updatedAt = new Date().toISOString();
      await sqliteAdapter.run(
        'UPDATE customers SET payload = ?, version = ?, updatedAt = ? WHERE id = ?',
        [JSON.stringify(primary), primary.version, primary.updatedAt, primary.id]
      );
      await this.recalculateCustomerMetrics(primary.id);
    }

    if (mergedCount > 0) {
      this.notify();
    }
    return mergedCount;
  }

  async recalculateCustomerMetrics(customerId: string): Promise<void> {
    const row = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM customers WHERE id = ?',
      [customerId]
    );
    if (!row) return;
    const customer = JSON.parse(row.payload) as Customer;
    const orders = (await this.getOrders()).filter(
      (o) => o.customerId === customerId && !o.isQuote && o.status !== 'cancelled'
    );
    customer.totalSpent = orders.reduce((sum, o) => sum + o.paidAmount, 0);
    customer.totalDebt = orders.reduce((sum, o) => sum + Math.max(0, o.debtAmount), 0);
    customer.updatedAt = new Date().toISOString();
    await sqliteAdapter.run('UPDATE customers SET payload = ?, updatedAt = ? WHERE id = ?', [
      JSON.stringify(customer),
      customer.updatedAt,
      customer.id,
    ]);
  }

  // --- SUPPLIERS ---
  async getSuppliers(): Promise<Supplier[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM suppliers ORDER BY updatedAt DESC'
    );
    return parsePayloads<Supplier>(rows);
  }

  async saveSupplier(
    input: Omit<Supplier, 'id' | 'createdAt' | 'updatedAt' | 'version'> & { id?: string }
  ): Promise<Supplier> {
    await this.init();
    const now = new Date().toISOString();
    const existingRow = input.id
      ? await sqliteAdapter.queryOne<{ payload: string }>('SELECT payload FROM suppliers WHERE id = ?', [
          input.id,
        ])
      : null;
    const existing = existingRow ? (JSON.parse(existingRow.payload) as Supplier) : null;
    const supplier: Supplier = {
      id: existing?.id ?? input.id ?? createId('SUP'),
      name: input.name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      specialties: input.specialties.trim(),
      notes: input.notes.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      version: (existing?.version ?? 0) + 1,
    };
    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO suppliers (id, name, phone, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
      [supplier.id, supplier.name, supplier.phone, JSON.stringify(supplier), supplier.version, supplier.updatedAt]
    );
    this.notify();
    return supplier;
  }

  // --- PRODUCTS / INVENTORY ---
  async getProducts(): Promise<Product[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM products ORDER BY updatedAt DESC'
    );
    return parsePayloads<Product>(rows);
  }

  async saveProduct(
    input: Omit<Product, 'id' | 'machineCode' | 'createdAt' | 'updatedAt' | 'version'> & {
      id?: string;
      machineCode?: string;
    }
  ): Promise<Product> {
    await this.init();
    const now = new Date().toISOString();
    const existingRow = input.id
      ? await sqliteAdapter.queryOne<{ payload: string }>('SELECT payload FROM products WHERE id = ?', [
          input.id,
        ])
      : null;
    const existing = existingRow ? (JSON.parse(existingRow.payload) as Product) : null;
    const code =
      input.machineCode?.trim() ||
      existing?.machineCode ||
      `VL-${new Date().getFullYear().toString().slice(-2)}${Math.floor(1000 + Math.random() * 9000)}`;

    const product: Product = {
      id: existing?.id ?? input.id ?? createId('PRD'),
      machineCode: code,
      name: input.name.trim(),
      brand: input.brand.trim(),
      model: input.model.trim(),
      category: input.category,
      manufactureYear: input.manufactureYear,
      importPrice: input.importPrice,
      costPrice: input.costPrice,
      sellPrice: input.sellPrice,
      condition: input.condition,
      specs: input.specs,
      images: input.images,
      importDate: input.importDate || now.slice(0, 10),
      supplierId: input.supplierId,
      supplierName: input.supplierName,
      status: input.status,
      repairHistory: input.repairHistory ?? existing?.repairHistory ?? [],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      version: (existing?.version ?? 0) + 1,
    };

    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO products (id, machineCode, name, brand, model, status, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        product.id,
        product.machineCode,
        product.name,
        product.brand,
        product.model,
        product.status,
        JSON.stringify(product),
        product.version,
        product.updatedAt,
      ]
    );

    if (!existing) {
      const tx: InventoryTransaction = {
        id: createId('INV'),
        productId: product.id,
        machineCode: product.machineCode,
        productName: product.name,
        type: 'import',
        quantityDelta: 1,
        note: `Nhập kho ${product.name} (${product.machineCode})`,
        occurredAt: now,
        createdAt: now,
      };
      await sqliteAdapter.run(
        'INSERT INTO inventory_transactions (id, productId, type, quantityDelta, occurredAt, payload) VALUES (?, ?, ?, ?, ?, ?)',
        [tx.id, tx.productId, tx.type, tx.quantityDelta, tx.occurredAt, JSON.stringify(tx)]
      );
    }

    await this.logSync(
      'product',
      product.id,
      existing ? 'update' : 'create',
      product.version,
      `Máy ${product.name} (${product.machineCode})`
    );
    this.notify();
    return product;
  }

  async deleteProduct(id: string): Promise<void> {
    await this.init();
    await sqliteAdapter.run('DELETE FROM products WHERE id = ?', [id]);
    await this.logSync('product', id, 'delete', 1, `Xóa máy ${id}`);
    this.notify();
  }

  async getInventoryTransactions(): Promise<InventoryTransaction[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM inventory_transactions ORDER BY occurredAt DESC'
    );
    return parsePayloads<InventoryTransaction>(rows);
  }

  // --- ORDERS & QUOTES & PAYMENTS ---
  async getOrders(): Promise<Order[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM orders ORDER BY updatedAt DESC'
    );
    return parsePayloads<Order>(rows);
  }

  async findOrderBySourceNotification(notificationId: string): Promise<Order | null> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM orders WHERE sourceNotificationId = ? LIMIT 1',
      [notificationId]
    );
    return row ? (JSON.parse(row.payload) as Order) : null;
  }

  async saveOrder(
    input: Omit<
      Order,
      'id' | 'orderCode' | 'costTotal' | 'subtotal' | 'totalAmount' | 'debtAmount' | 'profit' | 'createdAt' | 'updatedAt' | 'version'
    > & { id?: string; orderCode?: string }
  ): Promise<Order> {
    await this.init();
    const now = new Date().toISOString();

    // Anti-duplication: never create two orders from the same notification
    if (!input.id && input.sourceNotificationId) {
      const dup = await this.findOrderBySourceNotification(input.sourceNotificationId);
      if (dup) {
        throw new Error(`Thông báo này đã được dùng để tạo đơn ${dup.orderCode} trước đó.`);
      }
    }

    const existingRow = input.id
      ? await sqliteAdapter.queryOne<{ payload: string }>('SELECT payload FROM orders WHERE id = ?', [input.id])
      : null;
    const existing = existingRow ? (JSON.parse(existingRow.payload) as Order) : null;

    // Auto-save / reuse customer
    const customer = await this.saveCustomer({
      id: input.customerId || undefined,
      name: input.customerName,
      phone: input.customerPhone,
      address: input.customerAddress,
      notes: '',
      totalSpent: 0,
      totalDebt: 0,
    });

    const subtotal = input.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
    const costTotal = input.items.reduce((s, it) => s + it.costPrice * it.quantity, 0);
    const totalAmount = Math.max(0, subtotal);
    const paidAmount = Math.max(0, input.paidAmount ?? input.depositAmount ?? 0);
    const debtAmount = Math.max(0, totalAmount - paidAmount);
    // Strict profit formula: Giá bán - Giá vốn - Chi phí liên quan (deposit is NOT profit!)
    const profit = totalAmount - costTotal - (input.shippingFee || 0) - (input.otherCosts || 0);

    let warrantyEndDate = input.warrantyEndDate;
    if (!warrantyEndDate && input.warrantyMonths > 0) {
      const start = new Date(input.orderDate || now);
      start.setMonth(start.getMonth() + input.warrantyMonths);
      warrantyEndDate = start.toISOString().slice(0, 10);
    }

    const prefix = input.isQuote ? 'BG' : 'DH';
    const orderCode =
      input.orderCode?.trim() ||
      existing?.orderCode ||
      `${prefix}-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

    const order: Order = {
      id: existing?.id ?? input.id ?? createId('ORD'),
      orderCode,
      isQuote: input.isQuote,
      convertedFromQuoteId: input.convertedFromQuoteId ?? existing?.convertedFromQuoteId,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerAddress: customer.address || input.customerAddress,
      items: input.items,
      mediaAttachments: input.mediaAttachments ?? [],
      costTotal,
      subtotal,
      shippingFee: input.shippingFee || 0,
      otherCosts: input.otherCosts || 0,
      totalAmount,
      depositAmount: input.depositAmount || 0,
      paidAmount,
      debtAmount,
      profit,
      paymentMethod: input.paymentMethod,
      bankAccount: input.bankAccount,
      depositMethod: input.depositMethod,
      depositBankAccount: input.depositBankAccount,
      paidMethod: input.paidMethod,
      paidBankAccount: input.paidBankAccount,
      shippingMethod: input.shippingMethod,
      shippingBankAccount: input.shippingBankAccount,
      customerLat: input.customerLat,
      customerLng: input.customerLng,
      warrantyMonths: input.warrantyMonths || 0,
      warrantyEndDate,
      deliveryDate: input.deliveryDate,
      orderDate: input.orderDate || now.slice(0, 10),
      status: input.isQuote ? 'quote' : input.status,
      notes: input.notes || '',
      sourceNotificationId: input.sourceNotificationId ?? existing?.sourceNotificationId,
      signatureDataUrl: input.signatureDataUrl ?? existing?.signatureDataUrl,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      version: (existing?.version ?? 0) + 1,
    };

    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO orders (id, orderCode, isQuote, customerId, status, sourceNotificationId, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        order.id,
        order.orderCode,
        order.isQuote ? 1 : 0,
        order.customerId,
        order.status,
        order.sourceNotificationId ?? null,
        JSON.stringify(order),
        order.version,
        order.updatedAt,
      ]
    );

    // If new confirmed order (not quote), update inventory status, create initial payment & warranty record
    if (!existing && !order.isQuote && order.status !== 'cancelled') {
      await this.applyInventorySale(order);

      if (order.paidAmount > 0) {
        const payment: Payment = {
          id: createId('PAY'),
          orderId: order.id,
          orderCode: order.orderCode,
          customerId: order.customerId,
          customerName: order.customerName,
          amount: order.paidAmount,
          kind: order.paidAmount >= order.totalAmount ? 'final' : 'deposit',
          method: order.paymentMethod === 'cash' ? 'cash' : 'transfer',
          bankAccount: order.bankAccount,
          paidAt: now,
          note: order.depositAmount > 0 ? `Thanh toán/cọc đơn ${order.orderCode}` : `Thanh toán đơn ${order.orderCode}`,
          sourceNotificationId: order.sourceNotificationId,
          createdAt: now,
          updatedAt: now,
          version: 1,
        };
        await sqliteAdapter.run(
          'INSERT OR IGNORE INTO payments (id, orderId, customerId, amount, sourceNotificationId, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            payment.id,
            payment.orderId,
            payment.customerId,
            payment.amount,
            payment.sourceNotificationId ?? null,
            JSON.stringify(payment),
            payment.version,
            payment.updatedAt,
          ]
        );
      }

      if (order.warrantyMonths > 0 && order.warrantyEndDate) {
        const firstMachine = order.items.map((i) => i.name).join(', ') || 'Máy móc';
        const nextMaint = new Date(order.orderDate);
        nextMaint.setMonth(nextMaint.getMonth() + Math.min(3, order.warrantyMonths));
        const warranty: WarrantyRecord = {
          id: createId('WAR'),
          orderId: order.id,
          productId: order.items[0]?.productId,
          machineName: firstMachine,
          customerId: order.customerId,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          startDate: order.orderDate,
          endDate: order.warrantyEndDate,
          nextMaintenanceDate: nextMaint.toISOString().slice(0, 10),
          type: 'warranty',
          status: 'active',
          notes: `Bảo hành ${order.warrantyMonths} tháng cho đơn ${order.orderCode}`,
          createdAt: now,
          updatedAt: now,
          version: 1,
        };
        await sqliteAdapter.run(
          'INSERT INTO warranties (id, orderId, customerId, endDate, status, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            warranty.id,
            warranty.orderId ?? null,
            warranty.customerId,
            warranty.endDate,
            warranty.status,
            JSON.stringify(warranty),
            warranty.version,
            warranty.updatedAt,
          ]
        );
      }
    }

    await this.recalculateCustomerMetrics(order.customerId);
    await this.logSync(
      'order',
      order.id,
      existing ? 'update' : 'create',
      order.version,
      `${order.isQuote ? 'Báo giá' : 'Đơn hàng'} ${order.orderCode}`
    );
    this.notify();
    return order;
  }

  private async applyInventorySale(order: Order): Promise<void> {
    const now = new Date().toISOString();
    for (const item of order.items) {
      if (!item.productId) continue;
      const row = await sqliteAdapter.queryOne<{ payload: string }>(
        'SELECT payload FROM products WHERE id = ?',
        [item.productId]
      );
      if (!row) continue;
      const product = JSON.parse(row.payload) as Product;
      if (product.status !== 'sold') {
        product.status = 'sold';
        product.version += 1;
        product.updatedAt = now;
        await sqliteAdapter.run(
          'UPDATE products SET status = ?, payload = ?, version = ?, updatedAt = ? WHERE id = ?',
          ['sold', JSON.stringify(product), product.version, product.updatedAt, product.id]
        );
        const tx: InventoryTransaction = {
          id: createId('INV'),
          productId: product.id,
          machineCode: product.machineCode,
          productName: product.name,
          type: 'sale',
          quantityDelta: -item.quantity,
          referenceId: order.id,
          note: `Xuất bán theo đơn ${order.orderCode}`,
          occurredAt: now,
          createdAt: now,
        };
        await sqliteAdapter.run(
          'INSERT INTO inventory_transactions (id, productId, type, quantityDelta, occurredAt, payload) VALUES (?, ?, ?, ?, ?, ?)',
          [tx.id, tx.productId, tx.type, tx.quantityDelta, tx.occurredAt, JSON.stringify(tx)]
        );
      }
    }
  }

  async convertQuoteToOrder(quoteId: string): Promise<Order> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ payload: string }>('SELECT payload FROM orders WHERE id = ?', [
      quoteId,
    ]);
    if (!row) throw new Error('Không tìm thấy báo giá.');
    const quote = JSON.parse(row.payload) as Order;
    return this.saveOrder({
      ...quote,
      id: undefined,
      orderCode: undefined,
      isQuote: false,
      convertedFromQuoteId: quote.id,
      status: 'pending_delivery',
    });
  }

  async deleteOrder(id: string): Promise<void> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ payload: string }>('SELECT payload FROM orders WHERE id = ?', [id]);
    const existing = row ? (JSON.parse(row.payload) as Order) : null;
    await sqliteAdapter.run('DELETE FROM orders WHERE id = ?', [id]);
    await sqliteAdapter.run('DELETE FROM payments WHERE orderId = ?', [id]);
    await sqliteAdapter.run('DELETE FROM warranties WHERE orderId = ?', [id]);
    if (existing) {
      await this.recalculateCustomerMetrics(existing.customerId);
    }
    await this.logSync('order', id, 'delete', 1, `Xóa đơn ${existing?.orderCode ?? id}`);
    this.notify();
  }

  // --- PAYMENTS ---
  async getPayments(): Promise<Payment[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM payments ORDER BY updatedAt DESC'
    );
    return parsePayloads<Payment>(rows);
  }

  async addPayment(input: {
    orderId: string;
    amount: number;
    kind: Payment['kind'];
    method: Payment['method'];
    bankAccount?: Payment['bankAccount'];
    note?: string;
    sourceNotificationId?: string;
  }): Promise<Payment> {
    await this.init();
    if (input.sourceNotificationId) {
      const dup = await sqliteAdapter.queryOne<{ payload: string }>(
        'SELECT payload FROM payments WHERE sourceNotificationId = ? LIMIT 1',
        [input.sourceNotificationId]
      );
      if (dup) {
        throw new Error('Giao dịch từ thông báo này đã được ghi nhận trước đó.');
      }
    }

    const orderRow = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM orders WHERE id = ?',
      [input.orderId]
    );
    if (!orderRow) throw new Error('Không tìm thấy đơn hàng để ghi nhận thanh toán.');
    const order = JSON.parse(orderRow.payload) as Order;
    const now = new Date().toISOString();

    const payment: Payment = {
      id: createId('PAY'),
      orderId: order.id,
      orderCode: order.orderCode,
      customerId: order.customerId,
      customerName: order.customerName,
      amount: input.amount,
      kind: input.kind,
      method: input.method,
      bankAccount: input.bankAccount,
      paidAt: now,
      note: input.note || `Thanh toán bổ sung đơn ${order.orderCode}`,
      sourceNotificationId: input.sourceNotificationId,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };

    await sqliteAdapter.run(
      'INSERT INTO payments (id, orderId, customerId, amount, sourceNotificationId, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        payment.id,
        payment.orderId,
        payment.customerId,
        payment.amount,
        payment.sourceNotificationId ?? null,
        JSON.stringify(payment),
        payment.version,
        payment.updatedAt,
      ]
    );

    order.paidAmount += input.amount;
    order.debtAmount = Math.max(0, order.totalAmount - order.paidAmount);
    order.updatedAt = now;
    order.version += 1;
    await sqliteAdapter.run('UPDATE orders SET payload = ?, version = ?, updatedAt = ? WHERE id = ?', [
      JSON.stringify(order),
      order.version,
      order.updatedAt,
      order.id,
    ]);

    await this.recalculateCustomerMetrics(order.customerId);
    await this.logSync('payment', payment.id, 'create', 1, `Thu ${input.amount} đơn ${order.orderCode}`);
    this.notify();
    return payment;
  }

  // --- EXPENSES ---
  async getExpenses(): Promise<Expense[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM expenses ORDER BY updatedAt DESC'
    );
    return parsePayloads<Expense>(rows);
  }

  async saveExpense(
    input: Omit<Expense, 'id' | 'createdAt' | 'updatedAt' | 'version'> & { id?: string }
  ): Promise<Expense> {
    await this.init();
    const now = new Date().toISOString();
    const expense: Expense = {
      id: input.id ?? createId('EXP'),
      orderId: input.orderId,
      title: input.title,
      category: input.category,
      amount: input.amount,
      method: input.method,
      expenseDate: input.expenseDate || now.slice(0, 10),
      notes: input.notes || '',
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO expenses (id, orderId, category, amount, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        expense.id,
        expense.orderId ?? null,
        expense.category,
        expense.amount,
        JSON.stringify(expense),
        expense.version,
        expense.updatedAt,
      ]
    );
    await this.logSync('expense', expense.id, 'create', 1, `Chi phí ${expense.title}`);
    this.notify();
    return expense;
  }

  async deleteExpense(id: string): Promise<void> {
    await this.init();
    await sqliteAdapter.run('DELETE FROM expenses WHERE id = ?', [id]);
    this.notify();
  }

  // --- WARRANTIES ---
  async getWarranties(): Promise<WarrantyRecord[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM warranties ORDER BY endDate ASC'
    );
    return parsePayloads<WarrantyRecord>(rows);
  }

  async saveWarranty(w: WarrantyRecord): Promise<void> {
    await this.init();
    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO warranties (id, orderId, customerId, endDate, status, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [w.id, w.orderId ?? null, w.customerId, w.endDate, w.status, JSON.stringify(w), w.version, w.updatedAt]
    );
    this.notify();
  }

  // --- NOTIFICATIONS & ANALYSIS (Safe deletion: NEVER deletes orders/customers/tasks!) ---
  async getNotifications(): Promise<NotificationHistory[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM notification_history ORDER BY receivedAt DESC'
    );
    return parsePayloads<NotificationHistory>(rows);
  }

  async addNotification(
    input: Omit<NotificationHistory, 'id' | 'contentHash'> & { id?: string }
  ): Promise<{ notification: NotificationHistory; isDuplicate: boolean }> {
    await this.init();
    const contentHash = computeContentHash(
      `${input.packageName}|${input.sender}|${input.content}|${input.receivedAt.slice(0, 16)}`
    );
    const dup = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM notification_history WHERE contentHash = ? LIMIT 1',
      [contentHash]
    );
    if (dup) {
      return { notification: JSON.parse(dup.payload) as NotificationHistory, isDuplicate: true };
    }

    const notif: NotificationHistory = {
      ...input,
      id: input.id ?? createId('NTF'),
      contentHash,
    };

    await sqliteAdapter.run(
      'INSERT INTO notification_history (id, packageName, appName, category, receivedAt, isRead, contentHash, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        notif.id,
        notif.packageName,
        notif.appName,
        notif.category,
        notif.receivedAt,
        notif.isRead ? 1 : 0,
        notif.contentHash,
        JSON.stringify(notif),
      ]
    );
    this.notify();
    return { notification: notif, isDuplicate: false };
  }

  async markNotificationRead(id: string): Promise<void> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM notification_history WHERE id = ?',
      [id]
    );
    if (!row) return;
    const notif = JSON.parse(row.payload) as NotificationHistory;
    notif.isRead = true;
    await sqliteAdapter.run(
      'UPDATE notification_history SET isRead = 1, payload = ? WHERE id = ?',
      [JSON.stringify(notif), id]
    );
    this.notify();
  }

  async deleteNotification(id: string): Promise<void> {
    await this.init();
    // ONLY removes notification_history row; NEVER deletes orders, customers, payments, or confirmed tasks!
    await sqliteAdapter.run('DELETE FROM notification_history WHERE id = ?', [id]);
    this.notify();
  }

  async deleteNotificationsByDate(datePrefix: string): Promise<number> {
    await this.init();
    const existing = await sqliteAdapter.queryAll<{ id: string }>(
      'SELECT id FROM notification_history WHERE receivedAt LIKE ?',
      [`${datePrefix}%`]
    );
    await sqliteAdapter.run('DELETE FROM notification_history WHERE receivedAt LIKE ?', [`${datePrefix}%`]);
    this.notify();
    return existing.length;
  }

  async clearAllNotifications(): Promise<void> {
    await this.init();
    await sqliteAdapter.run('DELETE FROM notification_history');
    this.notify();
  }

  async purgeExpiredNotificationsIfConfigured(notifyChanges = true): Promise<number> {
    const settings = await this.getSettings();
    if (!settings.autoDeleteDays || settings.autoDeleteDays <= 0) return 0;
    const cutoff = new Date(Date.now() - settings.autoDeleteDays * 86_400_000).toISOString();
    const expired = await sqliteAdapter.queryAll<{ id: string }>(
      'SELECT id FROM notification_history WHERE receivedAt < ?',
      [cutoff]
    );
    if (expired.length > 0) {
      await sqliteAdapter.run('DELETE FROM notification_history WHERE receivedAt < ?', [cutoff]);
      if (notifyChanges) this.notify();
    }
    return expired.length;
  }

  async getAnalyses(): Promise<NotificationAnalysis[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM notification_analysis ORDER BY analyzedAt DESC'
    );
    return parsePayloads<NotificationAnalysis>(rows);
  }

  async getAnalysisByNotificationId(notificationId: string): Promise<NotificationAnalysis | null> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ payload: string }>(
      'SELECT payload FROM notification_analysis WHERE notificationId = ?',
      [notificationId]
    );
    return row ? (JSON.parse(row.payload) as NotificationAnalysis) : null;
  }

  async saveAnalysis(analysis: NotificationAnalysis): Promise<void> {
    await this.init();
    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO notification_analysis (id, notificationId, kind, contentHash, analyzedAt, payload) VALUES (?, ?, ?, ?, ?, ?)',
      [
        analysis.id,
        analysis.notificationId,
        analysis.kind,
        analysis.contentHash,
        analysis.analyzedAt,
        JSON.stringify(analysis),
      ]
    );
  }

  // --- ASSISTANT TASKS ---
  async getTasks(): Promise<AssistantTask[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM assistant_tasks ORDER BY updatedAt DESC'
    );
    return parsePayloads<AssistantTask>(rows);
  }

  async saveTask(task: AssistantTask): Promise<void> {
    await this.init();
    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO assistant_tasks (id, notificationId, orderId, customerId, kind, status, payload, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        task.id,
        task.notificationId ?? null,
        task.orderId ?? null,
        task.customerId ?? null,
        task.kind,
        task.status,
        JSON.stringify(task),
        task.updatedAt,
      ]
    );
    this.notify();
  }

  async markTaskOrderCreated(taskIdOrNotificationId: string, orderId: string): Promise<void> {
    await this.init();
    const tasks = await this.getTasks();
    const now = new Date().toISOString();
    let changed = false;
    for (const t of tasks) {
      if (
        t.id === taskIdOrNotificationId ||
        t.notificationId === taskIdOrNotificationId ||
        t.mergedNotificationIds?.includes(taskIdOrNotificationId)
      ) {
        const updated: AssistantTask = {
          ...t,
          orderId,
          status: 'done',
          workflowStatus: 'da_tao_don',
          updatedAt: now,
        };
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO assistant_tasks (id, notificationId, orderId, customerId, kind, status, payload, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            updated.id,
            updated.notificationId ?? null,
            updated.orderId ?? null,
            updated.customerId ?? null,
            updated.kind,
            updated.status,
            JSON.stringify(updated),
            updated.updatedAt,
          ]
        );
        changed = true;
      }
    }
    if (changed) {
      this.notify();
    }
  }

  // --- ASSISTANT CONVERSATIONS ---
  async getConversations(): Promise<AssistantConversation[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM assistant_conversations ORDER BY timestamp ASC'
    );
    return parsePayloads<AssistantConversation>(rows);
  }

  async addConversation(msg: Omit<AssistantConversation, 'id'>): Promise<AssistantConversation> {
    await this.init();
    const entry: AssistantConversation = { ...msg, id: createId('MSG') };
    await sqliteAdapter.run(
      'INSERT INTO assistant_conversations (id, role, timestamp, payload) VALUES (?, ?, ?, ?)',
      [entry.id, entry.role, entry.timestamp, JSON.stringify(entry)]
    );
    this.notify();
    return entry;
  }

  async clearConversations(): Promise<void> {
    await this.init();
    await sqliteAdapter.run('DELETE FROM assistant_conversations');
    this.notify();
  }

  // --- BROWSER HISTORY ---
  async getBrowserHistory(): Promise<BrowserHistoryEntry[]> {
    await this.init();
    return sqliteAdapter.queryAll<BrowserHistoryEntry>(
      'SELECT id, url, title, visitedAt FROM browser_history ORDER BY visitedAt DESC LIMIT 100'
    );
  }

  async addBrowserHistory(url: string, title: string): Promise<void> {
    await this.init();
    await sqliteAdapter.run(
      'INSERT INTO browser_history (id, url, title, visitedAt) VALUES (?, ?, ?, ?)',
      [createId('WEB'), url, title, new Date().toISOString()]
    );
    this.notify();
  }

  async clearBrowserHistory(): Promise<void> {
    await this.init();
    await sqliteAdapter.run('DELETE FROM browser_history');
    this.notify();
  }

  // --- EMPLOYEES & DEVICES & SYNC LOGS ---
  async getEmployees(): Promise<Employee[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>('SELECT payload FROM employees');
    return parsePayloads<Employee>(rows);
  }

  async saveEmployee(emp: Omit<Employee, 'id' | 'createdAt' | 'updatedAt' | 'version'> & { id?: string }): Promise<Employee> {
    await this.init();
    const now = new Date().toISOString();
    const employee: Employee = {
      ...emp,
      id: emp.id ?? createId('EMP'),
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    await sqliteAdapter.run(
      'INSERT OR REPLACE INTO employees (id, name, phone, roleId, active, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        employee.id,
        employee.name,
        employee.phone,
        employee.roleId,
        employee.active ? 1 : 0,
        JSON.stringify(employee),
        employee.version,
        employee.updatedAt,
      ]
    );
    this.notify();
    return employee;
  }

  async getRoles(): Promise<Role[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>('SELECT payload FROM roles');
    return parsePayloads<Role>(rows);
  }

  async getSyncLogs(): Promise<SyncLog[]> {
    await this.init();
    const rows = await sqliteAdapter.queryAll<{ payload: string }>(
      'SELECT payload FROM sync_logs ORDER BY createdAt DESC LIMIT 120'
    );
    return parsePayloads<SyncLog>(rows);
  }

  async getSyncQueueCount(): Promise<number> {
    await this.init();
    const row = await sqliteAdapter.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM sync_queue');
    return row?.cnt ?? 0;
  }

  async markSyncQueueFlushed(summary: string): Promise<void> {
    await this.init();
    await sqliteAdapter.run('DELETE FROM sync_queue');
    await this.logSync('backup', 'google-drive', 'sync_drive', 1, summary, false);
    this.notify();
  }

  // --- BACKUP & RESTORE (Version-aware conflict resolution: newer never overwritten by older!) ---
  async exportFullBackup(): Promise<FullBackupBundle> {
    await this.init();
    const settings = await this.getSettings();
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      deviceId: settings.deviceId,
      settings,
      customers: await this.getCustomers(),
      suppliers: await this.getSuppliers(),
      products: await this.getProducts(),
      orders: await this.getOrders(),
      payments: await this.getPayments(),
      expenses: await this.getExpenses(),
      warranties: await this.getWarranties(),
      inventoryTransactions: await this.getInventoryTransactions(),
      notifications: await this.getNotifications(),
      analyses: await this.getAnalyses(),
      tasks: await this.getTasks(),
      conversations: await this.getConversations(),
      employees: await this.getEmployees(),
      roles: await this.getRoles(),
      devices: [],
      syncLogs: await this.getSyncLogs(),
    };
  }

  async restoreFromBackup(
    bundle: FullBackupBundle,
    mode: 'merge_newer' | 'replace_all' = 'merge_newer'
  ): Promise<{ restoredItems: number; skippedOlder: number }> {
    await this.init();
    if (!bundle || bundle.schemaVersion !== 1 || !Array.isArray(bundle.orders)) {
      throw new Error('Gói sao lưu không đúng định dạng Vĩ Lương Business.');
    }

    let restoredItems = 0;
    let skippedOlder = 0;

    const shouldApply = (existingUpdatedAt?: string, incomingUpdatedAt?: string) => {
      if (mode === 'replace_all') return true;
      if (!existingUpdatedAt) return true;
      if (!incomingUpdatedAt) return false;
      return incomingUpdatedAt >= existingUpdatedAt;
    };

    if (mode === 'replace_all') {
      const tables = [
        'customers',
        'suppliers',
        'products',
        'orders',
        'payments',
        'expenses',
        'warranties',
        'inventory_transactions',
        'notification_history',
        'notification_analysis',
        'assistant_tasks',
        'employees',
      ];
      for (const t of tables) {
        await sqliteAdapter.run(`DELETE FROM ${t}`);
      }
    }

    for (const c of bundle.customers ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM customers WHERE id = ?', [c.id]);
      if (shouldApply(ex?.updatedAt, c.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO customers (id, name, phone, normalizedPhone, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [c.id, c.name, c.phone, c.normalizedPhone, JSON.stringify(c), c.version, c.updatedAt]
        );
        restoredItems++;
      } else {
        skippedOlder++;
      }
    }

    for (const s of bundle.suppliers ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM suppliers WHERE id = ?', [s.id]);
      if (shouldApply(ex?.updatedAt, s.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO suppliers (id, name, phone, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
          [s.id, s.name, s.phone, JSON.stringify(s), s.version, s.updatedAt]
        );
        restoredItems++;
      } else skippedOlder++;
    }

    for (const p of bundle.products ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM products WHERE id = ?', [p.id]);
      if (shouldApply(ex?.updatedAt, p.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO products (id, machineCode, name, brand, model, status, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [p.id, p.machineCode, p.name, p.brand, p.model, p.status, JSON.stringify(p), p.version, p.updatedAt]
        );
        restoredItems++;
      } else skippedOlder++;
    }

    for (const o of bundle.orders ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM orders WHERE id = ?', [o.id]);
      if (shouldApply(ex?.updatedAt, o.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO orders (id, orderCode, isQuote, customerId, status, sourceNotificationId, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            o.id,
            o.orderCode,
            o.isQuote ? 1 : 0,
            o.customerId,
            o.status,
            o.sourceNotificationId ?? null,
            JSON.stringify(o),
            o.version,
            o.updatedAt,
          ]
        );
        restoredItems++;
      } else skippedOlder++;
    }

    for (const pay of bundle.payments ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM payments WHERE id = ?', [pay.id]);
      if (shouldApply(ex?.updatedAt, pay.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO payments (id, orderId, customerId, amount, sourceNotificationId, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            pay.id,
            pay.orderId,
            pay.customerId,
            pay.amount,
            pay.sourceNotificationId ?? null,
            JSON.stringify(pay),
            pay.version,
            pay.updatedAt,
          ]
        );
        restoredItems++;
      } else skippedOlder++;
    }

    for (const exp of bundle.expenses ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM expenses WHERE id = ?', [exp.id]);
      if (shouldApply(ex?.updatedAt, exp.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO expenses (id, orderId, category, amount, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [exp.id, exp.orderId ?? null, exp.category, exp.amount, JSON.stringify(exp), exp.version, exp.updatedAt]
        );
        restoredItems++;
      } else skippedOlder++;
    }

    for (const w of bundle.warranties ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM warranties WHERE id = ?', [w.id]);
      if (shouldApply(ex?.updatedAt, w.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO warranties (id, orderId, customerId, endDate, status, payload, version, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [w.id, w.orderId ?? null, w.customerId, w.endDate, w.status, JSON.stringify(w), w.version, w.updatedAt]
        );
        restoredItems++;
      } else skippedOlder++;
    }

    for (const n of bundle.notifications ?? []) {
      await sqliteAdapter.run(
        'INSERT OR IGNORE INTO notification_history (id, packageName, appName, category, receivedAt, isRead, contentHash, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [n.id, n.packageName, n.appName, n.category, n.receivedAt, n.isRead ? 1 : 0, n.contentHash, JSON.stringify(n)]
      );
      restoredItems++;
    }

    for (const t of bundle.tasks ?? []) {
      const ex = await sqliteAdapter.queryOne<{ updatedAt: string }>('SELECT updatedAt FROM assistant_tasks WHERE id = ?', [t.id]);
      if (shouldApply(ex?.updatedAt, t.updatedAt)) {
        await sqliteAdapter.run(
          'INSERT OR REPLACE INTO assistant_tasks (id, notificationId, orderId, customerId, kind, status, payload, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [
            t.id,
            t.notificationId ?? null,
            t.orderId ?? null,
            t.customerId ?? null,
            t.kind,
            t.status,
            JSON.stringify(t),
            t.updatedAt,
          ]
        );
        restoredItems++;
      } else skippedOlder++;
    }

    await sqliteAdapter.flush();
    await this.logSync(
      'backup',
      'google-drive',
      'restore_drive',
      1,
      `Khôi phục ${restoredItems} mục (bỏ qua ${skippedOlder} bản cũ hơn)`,
      false
    );
    this.notify();
    return { restoredItems, skippedOlder };
  }
}

export const repository = new BusinessRepository();
