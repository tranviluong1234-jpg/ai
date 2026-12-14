import { buildApiUrl } from '../core/location/geoContacts';

export interface VietnamBank {
  code: string;
  shortName: string;
  fullName: string;
  bin: string;
  logo: string;
}

const BANK_CACHE_KEY = 'viluong_vietqr_banks_cache_v1';
const BANK_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Official VietQR metadata & official CDN logo URLs as immediate offline seed (never fake SVG drawings)
export const SEED_VIETNAM_BANKS: VietnamBank[] = [
  { code: 'VCB', shortName: 'Vietcombank', fullName: 'Ngân hàng TMCP Ngoại thương Việt Nam', bin: '970436', logo: 'https://api.vietqr.io/img/VCB.png' },
  { code: 'TCB', shortName: 'Techcombank', fullName: 'Ngân hàng TMCP Kỹ thương Việt Nam', bin: '970407', logo: 'https://api.vietqr.io/img/TCB.png' },
  { code: 'MB', shortName: 'MBBank', fullName: 'Ngân hàng TMCP Quân đội', bin: '970422', logo: 'https://api.vietqr.io/img/MB.png' },
  { code: 'BIDV', shortName: 'BIDV', fullName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam', bin: '970418', logo: 'https://api.vietqr.io/img/BIDV.png' },
  { code: 'ICB', shortName: 'VietinBank', fullName: 'Ngân hàng TMCP Công thương Việt Nam', bin: '970415', logo: 'https://api.vietqr.io/img/ICB.png' },
  { code: 'ACB', shortName: 'ACB', fullName: 'Ngân hàng TMCP Á Châu', bin: '970416', logo: 'https://api.vietqr.io/img/ACB.png' },
  { code: 'VPB', shortName: 'VPBank', fullName: 'Ngân hàng TMCP Việt Nam Thịnh Vượng', bin: '970432', logo: 'https://api.vietqr.io/img/VPB.png' },
  { code: 'TPB', shortName: 'TPBank', fullName: 'Ngân hàng TMCP Tiên Phong', bin: '970423', logo: 'https://api.vietqr.io/img/TPB.png' },
  { code: 'STB', shortName: 'Sacombank', fullName: 'Ngân hàng TMCP Sài Gòn Thương Tín', bin: '970403', logo: 'https://api.vietqr.io/img/STB.png' },
  { code: 'VBA', shortName: 'Agribank', fullName: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam', bin: '970405', logo: 'https://api.vietqr.io/img/VBA.png' },
  { code: 'VIB', shortName: 'VIB', fullName: 'Ngân hàng TMCP Quốc tế Việt Nam', bin: '970441', logo: 'https://api.vietqr.io/img/VIB.png' },
  { code: 'HDB', shortName: 'HDBank', fullName: 'Ngân hàng TMCP Phát triển Nhà Thành phố Hồ Chí Minh', bin: '970437', logo: 'https://api.vietqr.io/img/HDB.png' },
  { code: 'SHB', shortName: 'SHB', fullName: 'Ngân hàng TMCP Sài Gòn - Hà Nội', bin: '970443', logo: 'https://api.vietqr.io/img/SHB.png' },
  { code: 'MSB', shortName: 'MSB', fullName: 'Ngân hàng TMCP Hàng Hải', bin: '970426', logo: 'https://api.vietqr.io/img/MSB.png' },
  { code: 'OCB', shortName: 'OCB', fullName: 'Ngân hàng TMCP Phương Đông', bin: '970448', logo: 'https://api.vietqr.io/img/OCB.png' },
  { code: 'LPB', shortName: 'LPBank', fullName: 'Ngân hàng TMCP Lộc Phát Việt Nam', bin: '970449', logo: 'https://api.vietqr.io/img/LPB.png' },
  { code: 'EIB', shortName: 'Eximbank', fullName: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam', bin: '970431', logo: 'https://api.vietqr.io/img/EIB.png' },
  { code: 'SEAB', shortName: 'SeABank', fullName: 'Ngân hàng TMCP Đông Nam Á', bin: '970440', logo: 'https://api.vietqr.io/img/SEAB.png' },
  { code: 'SCB', shortName: 'SCB', fullName: 'Ngân hàng TMCP Sài Gòn', bin: '970429', logo: 'https://api.vietqr.io/img/SCB.png' },
  { code: 'BAB', shortName: 'BacABank', fullName: 'Ngân hàng TMCP Bắc Á', bin: '970409', logo: 'https://api.vietqr.io/img/BAB.png' },
  { code: 'ABB', shortName: 'ABBANK', fullName: 'Ngân hàng TMCP An Bình', bin: '970425', logo: 'https://api.vietqr.io/img/ABB.png' },
  { code: 'NAB', shortName: 'NamABank', fullName: 'Ngân hàng TMCP Nam Á', bin: '970428', logo: 'https://api.vietqr.io/img/NAB.png' },
  { code: 'PGB', shortName: 'PGBank', fullName: 'Ngân hàng TMCP Thịnh vượng và Phát triển', bin: '970430', logo: 'https://api.vietqr.io/img/PGB.png' },
  { code: 'VAB', shortName: 'VietABank', fullName: 'Ngân hàng TMCP Việt Á', bin: '970427', logo: 'https://api.vietqr.io/img/VAB.png' },
  { code: 'BVB', shortName: 'BVBank', fullName: 'Ngân hàng TMCP Bản Việt', bin: '970454', logo: 'https://api.vietqr.io/img/VCCB.png' },
  { code: 'KLB', shortName: 'KienLongBank', fullName: 'Ngân hàng TMCP Kiên Long', bin: '970452', logo: 'https://api.vietqr.io/img/KLB.png' },
  { code: 'SGICB', shortName: 'SaigonBank', fullName: 'Ngân hàng TMCP Sài Gòn Công Thương', bin: '970400', logo: 'https://api.vietqr.io/img/SGICB.png' },
  { code: 'NCB', shortName: 'NCB', fullName: 'Ngân hàng TMCP Quốc Dân', bin: '970419', logo: 'https://api.vietqr.io/img/NCB.png' },
  { code: 'CAKE', shortName: 'CAKE', fullName: 'TMCP Việt Nam Thịnh Vượng - Ngân hàng số CAKE by VPBank', bin: '546034', logo: 'https://api.vietqr.io/img/CAKE.png' },
  { code: 'Ubank', shortName: 'Ubank', fullName: 'TMCP Việt Nam Thịnh Vượng - Ngân hàng số Ubank by VPBank', bin: '546035', logo: 'https://api.vietqr.io/img/UBANK.png' },
  { code: 'TIMO', shortName: 'Timo', fullName: 'Ngân hàng số Timo by Ban Viet Bank', bin: '963388', logo: 'https://vietqr.net/portal-service/resources/icons/TIMO.png' },
  { code: 'SHBVN', shortName: 'ShinhanBank', fullName: 'Ngân hàng TNHH MTV Shinhan Việt Nam', bin: '970424', logo: 'https://api.vietqr.io/img/SHBVN.png' },
  { code: 'HSBC', shortName: 'HSBC', fullName: 'Ngân hàng TNHH MTV HSBC Việt Nam', bin: '458761', logo: 'https://api.vietqr.io/img/HSBC.png' },
  { code: 'WVN', shortName: 'Woori', fullName: 'Ngân hàng TNHH MTV Woori Việt Nam', bin: '970457', logo: 'https://api.vietqr.io/img/WVN.png' },
  { code: 'PBVN', shortName: 'PublicBank', fullName: 'Ngân hàng TNHH MTV Public Việt Nam', bin: '970439', logo: 'https://api.vietqr.io/img/PBVN.png' },
  { code: 'CIMB', shortName: 'CIMB', fullName: 'Ngân hàng TNHH MTV CIMB Việt Nam', bin: '422589', logo: 'https://api.vietqr.io/img/CIMB.png' },
];

// Backward-compatible alias for legacy bank codes (e.g. VTB -> ICB, AGR -> VBA)
const CODE_ALIAS: Record<string, string> = {
  VTB: 'ICB',
  AGR: 'VBA',
  SEA: 'SEAB',
  SGB: 'SGICB',
  PUB: 'PBVN',
  UBANK: 'Ubank',
};

let currentBanks: VietnamBank[] = readCachedBanks() ?? [...SEED_VIETNAM_BANKS];
let fetchPromise: Promise<VietnamBank[]> | null = null;
const bankListeners = new Set<(list: VietnamBank[]) => void>();

function readCachedBanks(): VietnamBank[] | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(BANK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; items?: VietnamBank[] };
    if (Array.isArray(parsed.items) && parsed.items.length > 0) {
      return parsed.items;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function writeCachedBanks(items: VietnamBank[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      BANK_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), items })
    );
  } catch {
    // ignore quota error
  }
}

export function getVietnamBanksSnapshot(): VietnamBank[] {
  return currentBanks;
}

export function findBankByCode(bankCode: string): VietnamBank | undefined {
  const clean = (bankCode || '').trim().toUpperCase();
  const aliased = CODE_ALIAS[clean] || clean;
  return (
    currentBanks.find((b) => b.code.toUpperCase() === clean) ||
    currentBanks.find((b) => b.code.toUpperCase() === aliased.toUpperCase())
  );
}

export function subscribeVietnamBanks(fn: (list: VietnamBank[]) => void): () => void {
  bankListeners.add(fn);
  fn(currentBanks);
  return () => bankListeners.delete(fn);
}

export async function refreshOfficialVietQrBanks(serverBaseUrl?: string): Promise<VietnamBank[]> {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(BANK_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { savedAt?: number; items?: VietnamBank[] };
        if (
          parsed.savedAt &&
          Date.now() - parsed.savedAt < BANK_CACHE_TTL_MS &&
          Array.isArray(parsed.items) &&
          parsed.items.length >= 25
        ) {
          currentBanks = parsed.items;
          for (const fn of bankListeners) fn(currentBanks);
          return currentBanks;
        }
      }
    } catch {
      // ignore
    }
  }

  if (fetchPromise) return fetchPromise;

  fetchPromise = (async () => {
    let loaded: VietnamBank[] = [];

    // 1. Try app backend /api/banks (cached proxy to https://api.vietqr.io/v2/banks)
    try {
      const res = await fetch(buildApiUrl('/api/banks', serverBaseUrl));
      if (res.ok) {
        const json = (await res.json()) as { items?: VietnamBank[] };
        if (Array.isArray(json.items) && json.items.length > 0) {
          loaded = json.items;
        }
      }
    } catch {
      // fall through to direct VietQR API for standalone APK
    }

    // 2. Direct VietQR API v2 fallback (public CORS endpoint)
    if (loaded.length === 0) {
      try {
        const direct = await fetch('https://api.vietqr.io/v2/banks');
        if (direct.ok) {
          const json = (await direct.json()) as {
            data?: Array<{
              code?: string;
              shortName?: string;
              short_name?: string;
              name?: string;
              bin?: string;
              logo?: string;
            }>;
          };
          loaded = (Array.isArray(json.data) ? json.data : [])
            .filter((b) => b.code && b.logo)
            .map((b) => ({
              code: String(b.code).toUpperCase(),
              shortName: String(b.shortName || b.short_name || b.code),
              fullName: String(b.name || b.shortName || b.code),
              bin: String(b.bin || ''),
              logo: String(b.logo || ''),
            }));
        }
      } catch {
        // retain seed/cache
      }
    }

    if (loaded.length > 0) {
      currentBanks = loaded;
      writeCachedBanks(loaded);
      for (const fn of bankListeners) fn(currentBanks);
    }

    return currentBanks;
  })();

  try {
    return await fetchPromise;
  } finally {
    fetchPromise = null;
  }
}

export const VIETNAM_BANKS = SEED_VIETNAM_BANKS;
