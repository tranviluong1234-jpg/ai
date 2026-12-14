/**
 * Vietnamese Money & Number Parser + Natural Speech Text Transformer
 * Shared independent text-processing module for Notification Reader, AI Core, and Business Core.
 */

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function readThreeDigits(num: number, readZeroHundreds: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const units = num % 10;
  const parts: string[] = [];

  if (hundreds > 0 || readZeroHundreds) {
    parts.push(`${DIGITS[hundreds]} trăm`);
  }

  if (tens === 0) {
    if (units > 0) {
      if (hundreds > 0 || readZeroHundreds) {
        parts.push('linh');
      }
      parts.push(DIGITS[units]);
    }
  } else if (tens === 1) {
    parts.push('mười');
    if (units === 5) {
      parts.push('lăm');
    } else if (units > 0) {
      parts.push(DIGITS[units]);
    }
  } else {
    parts.push(`${DIGITS[tens]} mươi`);
    if (units === 1) {
      parts.push('mốt');
    } else if (units === 4) {
      parts.push('tư');
    } else if (units === 5) {
      parts.push('lăm');
    } else if (units > 0) {
      parts.push(DIGITS[units]);
    }
  }

  return parts.join(' ').trim();
}

export function numberToVietnameseWords(value: number): string {
  if (!Number.isFinite(value)) return '';
  if (value === 0) return 'không';

  const isNegative = value < 0;
  const abs = Math.round(Math.abs(value));
  if (abs === 0) return 'không';

  const scales = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
  const groups: number[] = [];
  let remaining = abs;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const groupVal = groups[i];
    if (groupVal === 0) continue;
    const hasHigherGroup = i < groups.length - 1;
    const groupText = readThreeDigits(groupVal, hasHigherGroup);
    const scale = scales[i] || '';
    words.push(scale ? `${groupText} ${scale}` : groupText);
  }

  const result = words.join(' ').replace(/\s+/g, ' ').trim();
  return isNegative ? `âm ${result}` : result;
}

export function formatVND(amount: number): string {
  const safe = Math.round(Number.isFinite(amount) ? amount : 0);
  const sign = safe < 0 ? '-' : '';
  const absStr = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${absStr} VND`;
}

export interface DetectedAmountMatch {
  raw: string;
  numericValue: number;
  spokenText: string;
  hasExplicitCurrencyUnit: boolean;
  startIndex: number;
  endIndex: number;
}

const PROTECTED_CONTEXT_BEFORE =
  /(?:sđt|sdt|so\s*dt|số\s*đt|điện\s*thoại|dien\s*thoai|dt|tel|phone|hotline|liên\s*hệ|lien\s*he|lh|zalo|otp|ma\s*otp|mã\s*otp|mã\s*xác\s*thực|ma\s*xac\s*thuc|mã\s*xác\s*nhận|ma\s*xac\s*nhan|mã\s*gd|ma\s*gd|mã\s*giao\s*dịch|ma\s*giao\s*dich|giao\s*dịch|giao\s*dich|ref|ft|trace|stk|so\s*tk|số\s*tài\s*khoản|so\s*tai\s*khoan|tài\s*khoản|tai\s*khoan|tk|cccd|cmnd|mã\s*đơn|ma\s*don|mã\s*máy|ma\s*may|model|seri|serial|ngày|ngay|sl|số\s*lượng|so\s*luong)\s*[:#\-]?\s*$/i;

const MONEY_CONTEXT_BEFORE =
  /(?:cọc|coc|đặt\s*cọc|dat\s*coc|chuyển\s*khoản|chuyen\s*khoan|ck|thanh\s*toán|thanh\s*toan|trả|tra|nhận|nhan|thu|chi|nợ|no|còn\s*thiếu|con\s*thieu|giá|gia|báo\s*giá|bao\s*gia|tiền|tien|phí|phi|số\s*dư|so\s*du|biến\s*động|bien\s*dong|\+|\-)\s*[:#]?\s*$/i;

const UNIT_MULTIPLIER: Record<string, number> = {
  tỷ: 1_000_000_000,
  ty: 1_000_000_000,
  triệu: 1_000_000,
  trieu: 1_000_000,
  tr: 1_000_000,
  nghìn: 1_000,
  nghin: 1_000,
  ngàn: 1_000,
  ngan: 1_000,
  k: 1_000,
};

function isProtectedToken(fullText: string, start: number, end: number, raw: string): boolean {
  const before = fullText.slice(Math.max(0, start - 36), start);
  const after = fullText.slice(end, Math.min(fullText.length, end + 16));

  // Dates like 12/04/2026 or 12-04-2026 or 05.05.2026
  if (/^[\/\-]\d/.test(after) || /\d[\/\-]$/.test(before)) return true;
  if (/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(raw.trim())) return true;

  // Phone numbers starting with 0 or +84 with >= 9 digits and no currency suffix
  const digitsOnly = raw.replace(/\D/g, '');
  const hasCurrencyOrAbbr = /(?:đ|₫|vnd|vnđ|đồng|dong|tr|triệu|trieu|tỷ|ty|k|nghìn|ngàn)/i.test(raw);
  if (!hasCurrencyOrAbbr) {
    if (/^(?:0|\+?84)\d{8,10}$/.test(digitsOnly) && !raw.includes('.')) return true;
    if (/^0\d{2,3}[\.\s\-]\d{3}[\.\s\-]\d{3,4}$/.test(raw.trim())) return true;
  }

  // Protected identifier context (OTP, STK, Ma GD, SĐT, CCCD, SL)
  if (!hasCurrencyOrAbbr && PROTECTED_CONTEXT_BEFORE.test(before)) {
    return true;
  }

  // Quantity followed by unit words (e.g. "5 máy", "10 cái")
  if (!hasCurrencyOrAbbr && /^\s*(?:máy|cái|chiếc|bộ|thùng|túi|đôi|ngày|tháng|năm|giờ|phút)\b/i.test(after)) {
    return true;
  }

  return false;
}

function parseAbbreviatedMoney(
  wholeStr: string,
  sep: string | undefined,
  fracStr: string | undefined,
  unitRaw: string,
  suffixAfterUnit: string | undefined,
  currencyRaw: string | undefined
): { numericValue: number; spokenText: string; hasExplicitCurrency: boolean } | null {
  const unitKey = unitRaw.toLowerCase();
  const multiplier = UNIT_MULTIPLIER[unitKey];
  if (!multiplier) return null;

  const wholeClean = wholeStr.replace(/\./g, '');
  const whole = Number.parseInt(wholeClean, 10);
  if (!Number.isFinite(whole)) return null;

  let total = whole * multiplier;

  // e.g., 5tr5 -> 5 * 1_000_000 + 5 * 100_000 = 5_500_000
  // e.g., 2k5 -> 2 * 1_000 + 5 * 100 = 2_500
  // e.g., 5tr50 -> 5_500_000? Wait: 5tr500 -> 5_500_000, 1,5tr -> 1_500_000
  if (suffixAfterUnit && suffixAfterUnit.length > 0) {
    const subDigits = suffixAfterUnit;
    const subVal = Number.parseInt(subDigits, 10);
    if (Number.isFinite(subVal)) {
      const subScale = multiplier / Math.pow(10, subDigits.length);
      total += Math.round(subVal * subScale);
    }
  } else if (fracStr && fracStr.length > 0) {
    const fracNum = Number.parseFloat(`0.${fracStr}`);
    if (Number.isFinite(fracNum)) {
      total += Math.round(fracNum * multiplier);
    }
  }

  const hasExplicitCurrency = Boolean(currencyRaw && /^(?:đ|₫|vnd|vnđ|đồng|dong)$/i.test(currencyRaw.trim()));
  const spokenBase = numberToVietnameseWords(total);
  const spokenText = hasExplicitCurrency ? `${spokenBase} đồng` : spokenBase;

  return {
    numericValue: total,
    spokenText,
    hasExplicitCurrency,
  };
}

function parseStandardOrGroupedNumber(
  numStr: string,
  currencyRaw: string | undefined,
  hasMoneyContext: boolean
): { numericValue: number; spokenText: string; hasExplicitCurrency: boolean; isMoney: boolean } | null {
  const isThousandGrouped = /^\d{1,3}(?:\.\d{3})+$/.test(numStr);
  const isCommaGrouped = /^\d{1,3}(?:,\d{3})+$/.test(numStr);
  const isPlainDigits = /^\d+$/.test(numStr);

  let numericValue = 0;
  if (isThousandGrouped) {
    numericValue = Number.parseInt(numStr.replace(/\./g, ''), 10);
  } else if (isCommaGrouped) {
    numericValue = Number.parseInt(numStr.replace(/,/g, ''), 10);
  } else if (isPlainDigits) {
    numericValue = Number.parseInt(numStr, 10);
  } else {
    return null;
  }

  if (!Number.isFinite(numericValue)) return null;

  const hasExplicitCurrency = Boolean(currencyRaw && currencyRaw.trim().length > 0);
  const isMoney = hasExplicitCurrency || isThousandGrouped || isCommaGrouped || hasMoneyContext;

  const spokenBase = numberToVietnameseWords(numericValue);
  // Rule 5: Do NOT add "đồng" when there is no explicit currency unit
  const spokenText = hasExplicitCurrency ? `${spokenBase} đồng` : spokenBase;

  return {
    numericValue,
    spokenText,
    hasExplicitCurrency,
    isMoney,
  };
}

/**
 * Extracts monetary values from text (for Task Assistant / Bank parsing / Order detection).
 * Strictly filters out phones, OTPs, account numbers, transaction IDs, and dates.
 */
export function extractMonetaryAmounts(text: string): DetectedAmountMatch[] {
  if (!text) return [];
  const matches: DetectedAmountMatch[] = [];
  const usedRanges: Array<[number, number]> = [];

  const overlaps = (s: number, e: number) => usedRanges.some(([a, b]) => s < b && e > a);

  // Pass 1: Abbreviated Vietnamese money: 5tr5, 1,5tr, 250k, 2k5, 10 tỷ, 1,2 tỷ, 5 triệu đồng
  const abbrRegex =
    /(?<![\dA-Za-zÀ-ỹ])(\d+(?:\.\d{3})*)(?:([,\.])(\d{1,3}))?\s*(tỷ|ty|triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k)(\d{1,3})?(?:\s*(đồng|dong|vnđ|vnd|₫|đ))?(?![A-Za-zÀ-ỹ\d])/gi;

  let m: RegExpExecArray | null;
  while ((m = abbrRegex.exec(text)) !== null) {
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    if (overlaps(start, end)) continue;
    if (isProtectedToken(text, start, end, raw)) continue;

    // Avoid matching "1.500" without unit as abbreviated if sep was dot without decimal meaning
    const parsed = parseAbbreviatedMoney(m[1], m[2], m[3], m[4], m[5], m[6]);
    if (!parsed) continue;

    usedRanges.push([start, end]);
    matches.push({
      raw,
      numericValue: parsed.numericValue,
      spokenText: parsed.spokenText,
      hasExplicitCurrencyUnit: parsed.hasExplicitCurrency,
      startIndex: start,
      endIndex: end,
    });
  }

  // Pass 2: Standard / thousand-grouped numbers with optional currency unit
  const stdRegex =
    /(?<![\dA-Za-zÀ-ỹ\.\-\/])(\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+|\d+)(?:\s*(đồng|dong|vnđ|vnd|₫|đ))?(?![\dA-Za-zÀ-ỹ])/gi;

  while ((m = stdRegex.exec(text)) !== null) {
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    if (overlaps(start, end)) continue;
    if (isProtectedToken(text, start, end, raw)) continue;

    const before = text.slice(Math.max(0, start - 32), start);
    const hasMoneyContext = MONEY_CONTEXT_BEFORE.test(before);
    const parsed = parseStandardOrGroupedNumber(m[1], m[2], hasMoneyContext);
    if (!parsed || !parsed.isMoney) continue;

    // Plain digits without unit and without money context -> NOT money
    if (/^\d+$/.test(m[1]) && !parsed.hasExplicitCurrency && !hasMoneyContext) {
      continue;
    }

    usedRanges.push([start, end]);
    matches.push({
      raw,
      numericValue: parsed.numericValue,
      spokenText: parsed.spokenText,
      hasExplicitCurrencyUnit: parsed.hasExplicitCurrency,
      startIndex: start,
      endIndex: end,
    });
  }

  return matches.sort((a, b) => a.startIndex - b.startIndex);
}

/**
 * Converts a full Vietnamese text string (e.g. notification message, SMS, Zalo)
 * into natural spoken Vietnamese text:
 * - Monetary amounts -> natural Vietnamese money words (without digit-by-digit reading)
 * - Plain standalone numbers (500, 1500, 123456) -> natural Vietnamese numbers (without "đồng")
 * - Phones, OTPs, account numbers, transaction codes, dates -> left intact!
 */
export function normalizeTextForVietnameseSpeech(text: string): string {
  if (!text) return '';

  // First protect & convert explicit/context money & thousand-grouped numbers
  const moneyMatches = extractMonetaryAmounts(text);
  let cursor = 0;
  const segments: string[] = [];

  const convertPlainSegment = (segment: string): string => {
    // Convert plain standalone numbers (not phones/OTP/dates/account codes) to natural number words
    return segment.replace(/(?<![\dA-Za-zÀ-ỹ\.\-\/])(\d+)(?![\dA-Za-zÀ-ỹ])/g, (match, num, offset) => {
      const before = segment.slice(Math.max(0, offset - 32), offset);
      const after = segment.slice(offset + match.length, Math.min(segment.length, offset + match.length + 12));

      if (/^[\/\-]\d/.test(after) || /\d[\/\-]$/.test(before)) return match;
      if (PROTECTED_CONTEXT_BEFORE.test(before)) return match;
      if (/^(?:0|\+?84)\d{8,10}$/.test(match)) return match;
      if (match.length > 9) return match; // long ID/account code

      const val = Number.parseInt(match, 10);
      if (!Number.isFinite(val)) return match;
      return numberToVietnameseWords(val);
    });
  };

  for (const item of moneyMatches) {
    if (item.startIndex > cursor) {
      segments.push(convertPlainSegment(text.slice(cursor, item.startIndex)));
    }
    segments.push(item.spokenText);
    cursor = item.endIndex;
  }

  if (cursor < text.length) {
    segments.push(convertPlainSegment(text.slice(cursor)));
  }

  return segments.join('').replace(/\s+/g, ' ').trim();
}
