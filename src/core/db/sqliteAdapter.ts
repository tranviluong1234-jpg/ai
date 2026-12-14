import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';

const IDB_NAME = 'viluong_business_sqlite_db';
const IDB_STORE = 'sqlite_snapshots';
const IDB_KEY = 'main_db_v1';

let sqlModulePromise: Promise<SqlJsStatic> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = globalThis.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

function openSnapshotStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

async function readSnapshotFromIndexedDB(): Promise<Uint8Array | null> {
  let idb: IDBDatabase | null = null;
  try {
    const task = (async () => {
      idb = await openSnapshotStore();
      return await new Promise<Uint8Array | null>((resolve, reject) => {
        const tx = idb!.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(IDB_KEY);
        req.onsuccess = () => {
          const val = req.result;
          resolve(val instanceof Uint8Array ? val : null);
        };
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
      });
    })().finally(() => {
      try {
        idb?.close();
      } catch {
        // ignore close error
      }
    });
    return await withTimeout(task, 1800, null);
  } catch {
    return null;
  }
}

async function writeSnapshotToIndexedDB(bytes: Uint8Array): Promise<void> {
  let idb: IDBDatabase | null = null;
  try {
    const task = (async () => {
      idb = await openSnapshotStore();
      await new Promise<void>((resolve, reject) => {
        const tx = idb!.transaction(IDB_STORE, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
        const store = tx.objectStore(IDB_STORE);
        const req = store.put(bytes, IDB_KEY);
        req.onerror = () => reject(req.error);
      });
    })().finally(() => {
      try {
        idb?.close();
      } catch {
        // ignore close error
      }
    });
    await withTimeout(task, 1800, undefined);
  } catch {
    // Keep working in-memory if IndexedDB storage is restricted
  }
}

const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  displayName TEXT NOT NULL,
  role TEXT NOT NULL,
  payload TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  roleId TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  module TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  platform TEXT NOT NULL,
  payload TEXT NOT NULL,
  lastActiveAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  normalizedPhone TEXT NOT NULL,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(normalizedPhone);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  machineCode TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  orderCode TEXT UNIQUE NOT NULL,
  isQuote INTEGER NOT NULL DEFAULT 0,
  customerId TEXT NOT NULL,
  status TEXT NOT NULL,
  sourceNotificationId TEXT,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_source_notif
  ON orders(sourceNotificationId) WHERE sourceNotificationId IS NOT NULL;

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  orderId TEXT NOT NULL,
  customerId TEXT NOT NULL,
  amount REAL NOT NULL,
  sourceNotificationId TEXT,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_source_notif
  ON payments(sourceNotificationId) WHERE sourceNotificationId IS NOT NULL;

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  orderId TEXT,
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warranties (
  id TEXT PRIMARY KEY,
  orderId TEXT,
  customerId TEXT NOT NULL,
  endDate TEXT NOT NULL,
  status TEXT NOT NULL,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id TEXT PRIMARY KEY,
  productId TEXT NOT NULL,
  type TEXT NOT NULL,
  quantityDelta INTEGER NOT NULL,
  occurredAt TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_history (
  id TEXT PRIMARY KEY,
  packageName TEXT NOT NULL,
  appName TEXT NOT NULL,
  category TEXT NOT NULL,
  receivedAt TEXT NOT NULL,
  isRead INTEGER NOT NULL DEFAULT 0,
  contentHash TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notif_received ON notification_history(receivedAt DESC);

CREATE TABLE IF NOT EXISTS notification_analysis (
  id TEXT PRIMARY KEY,
  notificationId TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL,
  contentHash TEXT NOT NULL,
  analyzedAt TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assistant_tasks (
  id TEXT PRIMARY KEY,
  notificationId TEXT,
  orderId TEXT,
  customerId TEXT,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  payload TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assistant_conversations (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_logs (
  id TEXT PRIMARY KEY,
  entityType TEXT NOT NULL,
  entityId TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_queue (
  id TEXT PRIMARY KEY,
  entityType TEXT NOT NULL,
  entityId TEXT NOT NULL,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL,
  updatedAt TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS browser_history (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  visitedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
`;

export class SQLiteAdapter {
  private db: Database | null = null;
  private initPromise: Promise<Database> | null = null;
  private persistTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private flushPromise: Promise<void> | null = null;
  private flushQueued = false;
  private transactionDepth = 0;

  private getSqlModule(): Promise<SqlJsStatic> {
    if (!sqlModulePromise) {
      const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
      sqlModulePromise = initSqlJs({
        locateFile: () => (isNode ? 'public/sql-wasm.wasm' : '/sql-wasm.wasm'),
      });
    }
    return sqlModulePromise;
  }

  async init(): Promise<Database> {
    if (this.db) return this.db;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const SQL = await this.getSqlModule();
      const savedBytes = await readSnapshotFromIndexedDB();
      let db: Database;
      let shouldScheduleSave = false;
      if (savedBytes) {
        try {
          db = new SQL.Database(savedBytes);
        } catch (err) {
          console.warn('[ViLuong] Corrupt SQLite snapshot in IndexedDB, initializing fresh database:', err);
          db = new SQL.Database();
          shouldScheduleSave = true;
        }
      } else {
        db = new SQL.Database();
        shouldScheduleSave = true;
      }
      db.run(SCHEMA_SQL);
      this.db = db;
      if (shouldScheduleSave) {
        this.scheduleFlush();
      }
      return db;
    })();

    try {
      return await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      sqlModulePromise = null;
      throw err;
    }
  }

  private scheduleFlush() {
    if (this.transactionDepth > 0) return;
    if (this.persistTimer !== null) {
      globalThis.clearTimeout(this.persistTimer);
    }
    this.persistTimer = globalThis.setTimeout(() => {
      this.persistTimer = null;
      void this.flush();
    }, 240);
  }

  async flush(): Promise<void> {
    if (!this.db) return;
    if (this.flushPromise) {
      this.flushQueued = true;
      return this.flushPromise;
    }
    this.flushPromise = (async () => {
      try {
        do {
          this.flushQueued = false;
          if (!this.db) break;
          const bytes = this.db.export();
          await writeSnapshotToIndexedDB(bytes);
        } while (this.flushQueued);
      } finally {
        this.flushPromise = null;
      }
    })();
    return this.flushPromise;
  }

  async runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const db = await this.init();
    const isOuter = this.transactionDepth === 0;
    this.transactionDepth += 1;
    if (isOuter) {
      db.run('BEGIN TRANSACTION;');
    }
    try {
      const result = await fn();
      if (isOuter) {
        db.run('COMMIT;');
      }
      return result;
    } catch (err) {
      if (isOuter) {
        try {
          db.run('ROLLBACK;');
        } catch {
          // ignore rollback errors
        }
      }
      throw err;
    } finally {
      this.transactionDepth = Math.max(0, this.transactionDepth - 1);
      if (this.transactionDepth === 0) {
        this.scheduleFlush();
      }
    }
  }

  async run(sql: string, params: Array<string | number | null> = []): Promise<void> {
    const db = await this.init();
    const stmt = db.prepare(sql);
    try {
      stmt.bind(params);
      stmt.step();
    } finally {
      stmt.free();
    }
    this.scheduleFlush();
  }

  async queryAll<T = Record<string, unknown>>(
    sql: string,
    params: Array<string | number | null> = []
  ): Promise<T[]> {
    const db = await this.init();
    const stmt = db.prepare(sql);
    const rows: T[] = [];
    try {
      stmt.bind(params);
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
    } finally {
      stmt.free();
    }
    return rows;
  }

  async queryOne<T = Record<string, unknown>>(
    sql: string,
    params: Array<string | number | null> = []
  ): Promise<T | null> {
    const rows = await this.queryAll<T>(sql, params);
    return rows[0] ?? null;
  }

  async checkIntegrity(): Promise<{ ok: boolean; detail: string }> {
    const rows = await this.queryAll<{ integrity_check: string }>('PRAGMA integrity_check;');
    const detail = rows[0]?.integrity_check ?? 'unknown';
    return { ok: detail === 'ok', detail };
  }

  async exportSqliteBytes(): Promise<Uint8Array> {
    const db = await this.init();
    return db.export();
  }

  async importSqliteBytes(bytes: Uint8Array): Promise<void> {
    const SQL = await this.getSqlModule();
    const candidate = new SQL.Database(bytes);
    const res = candidate.exec('PRAGMA integrity_check;');
    const ok = res[0]?.values?.[0]?.[0] === 'ok';
    if (!ok) {
      candidate.close();
      throw new Error('File cơ sở dữ liệu SQLite không hợp lệ hoặc bị hỏng.');
    }
    candidate.run(SCHEMA_SQL);
    if (this.db) {
      this.db.close();
    }
    this.db = candidate;
    await this.flush();
  }
}

export const sqliteAdapter = new SQLiteAdapter();
