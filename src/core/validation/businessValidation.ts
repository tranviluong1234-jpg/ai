import { formatVND } from '../money/viMoneyReader';

export type ValidationSeverity = 'ok' | 'warning_confirmable' | 'error';

export interface ValidationOutcome {
  valid: boolean;
  severity: ValidationSeverity;
  normalized?: string;
  errorMessage?: string;
  spokenMessage?: string;
  delta?: number;
}

/**
 * Normalizes a Vietnamese phone number ONLY for inspection — NEVER mutates the caller's input string.
 */
export function inspectVietnamesePhone(raw: string): string {
  return (raw || '').replace(/[\s.\-()]/g, '').trim();
}

/**
 * Validates Vietnamese mobile (03/05/07/08/09 -> 10 digits, or +84/84 -> 11/12 chars)
 * and fixed landline numbers (02 -> 10-11 digits).
 * Rejects short OTP codes (4-8 digits) and bank account numbers (>= 12 digits without +84).
 */
export function validateVietnamesePhone(raw: string, required = false): ValidationOutcome {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    if (!required) return { valid: true, severity: 'ok', normalized: '' };
    return {
      valid: false,
      severity: 'error',
      errorMessage: 'Vui lòng nhập số điện thoại khách hàng.',
      spokenMessage: 'Anh vui lòng nhập số điện thoại khách hàng trước khi lưu.',
    };
  }

  if (/[a-zA-Z]/.test(trimmed)) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: 'Số điện thoại không được chứa chữ cái.',
      spokenMessage: 'Số điện thoại vừa nhập không hợp lệ vì có chứa chữ cái. Anh vui lòng kiểm tra lại.',
    };
  }

  const compact = inspectVietnamesePhone(trimmed);
  let localDigits = compact;
  if (compact.startsWith('+84')) {
    localDigits = '0' + compact.slice(3);
  } else if (compact.startsWith('84') && compact.length >= 11) {
    localDigits = '0' + compact.slice(2);
  }

  if (!/^\d+$/.test(localDigits)) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: 'Số điện thoại chứa ký tự không hợp lệ.',
      spokenMessage: 'Số điện thoại có ký tự không hợp lệ. Anh vui lòng kiểm tra lại.',
    };
  }

  if (localDigits.length >= 4 && localDigits.length <= 8) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: `Số "${trimmed}" quá ngắn (${localDigits.length} số) — có thể là mã OTP hoặc thiếu chữ số.`,
      spokenMessage: 'Số điện thoại bị thiếu chữ số. Anh vui lòng kiểm tra và nhập đủ mười số.',
    };
  }

  if (localDigits.length > 11) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: `Số "${trimmed}" có ${localDigits.length} chữ số (giống số tài khoản hơn số điện thoại).`,
      spokenMessage: 'Dãy số quá dài so với số điện thoại Việt Nam. Anh vui lòng kiểm tra lại kẻo nhầm với số tài khoản.',
    };
  }

  const isMobile = /^0(?:3\d|5[25689]|7[06789]|8[1-9]|9\d)\d{7}$/.test(localDigits);
  const isLandline = /^02\d{8,9}$/.test(localDigits);

  if (!isMobile && !isLandline) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: `Đầu số hoặc độ dài "${trimmed}" không đúng chuẩn số điện thoại Việt Nam (VD: 0909123456 hoặc +84909123456).`,
      spokenMessage: 'Số điện thoại không đúng đầu số hoặc độ dài chuẩn tại Việt Nam. Anh vui lòng kiểm tra lại.',
    };
  }

  return {
    valid: true,
    severity: 'ok',
    normalized: localDigits,
  };
}

/**
 * Checks machine sale price against cost price.
 * Never rejects loss-leading sales silently; instead returns warning_confirmable so user can confirm explicitly.
 */
export function validateSaleVsCost(unitPrice: number, costPrice: number): ValidationOutcome {
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: 'Giá bán không được là số âm.',
      spokenMessage: 'Giá bán không hợp lệ vì nhỏ hơn không.',
    };
  }

  if (unitPrice === 0) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: 'Giá bán đang bằng 0 đồng. Vui lòng nhập giá bán thực tế.',
      spokenMessage: 'Giá bán đang để không đồng. Anh vui lòng nhập giá bán trước khi lưu đơn.',
    };
  }

  if (costPrice > 0 && unitPrice < costPrice) {
    const diff = costPrice - unitPrice;
    return {
      valid: true,
      severity: 'warning_confirmable',
      delta: diff,
      errorMessage: `Giá bán (${formatVND(unitPrice)}) đang thấp hơn giá vốn (${formatVND(costPrice)}) là ${formatVND(diff)}.`,
      spokenMessage: `Cảnh báo: giá bán đang thấp hơn giá vốn ${formatVND(diff)}. Anh vui lòng kiểm tra hoặc xác nhận tiếp tục bán lỗ.`,
    };
  }

  if (costPrice === 0) {
    return {
      valid: true,
      severity: 'warning_confirmable',
      errorMessage: 'Chưa nhập giá vốn (đang bằng 0 đồng), lợi nhuận sẽ bằng toàn bộ doanh thu.',
      spokenMessage: 'Anh chưa nhập giá vốn cho máy này. Nếu đúng giá vốn bằng không thì có thể tiếp tục lưu.',
    };
  }

  return { valid: true, severity: 'ok' };
}

/**
 * Checks deposit vs total order value.
 */
export function validateDepositVsTotal(depositAmount: number, totalOrderValue: number): ValidationOutcome {
  if (!Number.isFinite(depositAmount) || depositAmount < 0) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: 'Tiền cọc không được âm.',
      spokenMessage: 'Tiền cọc không được nhỏ hơn không.',
    };
  }
  if (totalOrderValue > 0 && depositAmount > totalOrderValue) {
    const excess = depositAmount - totalOrderValue;
    return {
      valid: true,
      severity: 'warning_confirmable',
      delta: excess,
      errorMessage: `Tiền cọc (${formatVND(depositAmount)}) đang lớn hơn tổng đơn (${formatVND(totalOrderValue)}) là ${formatVND(excess)}.`,
      spokenMessage: `Tiền cọc đang lớn hơn giá trị đơn hàng ${formatVND(excess)}. Anh vui lòng xác nhận nếu có thu dư hoặc nhập lại.`,
    };
  }
  return { valid: true, severity: 'ok' };
}

/**
 * Checks total paid vs order total and deposit.
 */
export function validatePaymentsVsTotal(
  paidAmount: number,
  totalOrderValue: number,
  depositAmount = 0
): ValidationOutcome {
  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: 'Số tiền thanh toán không được âm.',
      spokenMessage: 'Số tiền thanh toán không hợp lệ.',
    };
  }

  if (depositAmount > 0 && paidAmount < depositAmount) {
    return {
      valid: true,
      severity: 'warning_confirmable',
      delta: depositAmount - paidAmount,
      errorMessage: `Số tiền đã thanh toán (${formatVND(paidAmount)}) đang nhỏ hơn tiền cọc (${formatVND(depositAmount)}).`,
      spokenMessage: 'Số tiền thanh toán đang nhỏ hơn tiền cọc đã nhận. Anh kiểm tra lại giúp em.',
    };
  }

  if (totalOrderValue > 0 && paidAmount > totalOrderValue) {
    const excess = paidAmount - totalOrderValue;
    return {
      valid: true,
      severity: 'warning_confirmable',
      delta: excess,
      errorMessage: `Tổng tiền đã thu (${formatVND(paidAmount)}) đang vượt giá trị đơn (${formatVND(totalOrderValue)}) là ${formatVND(excess)}.`,
      spokenMessage: `Tổng số tiền đã thanh toán đang vượt giá trị đơn hàng ${formatVND(excess)}. Anh vui lòng xác nhận khoản thu dư hoặc chỉnh lại.`,
    };
  }

  if (totalOrderValue > 0 && paidAmount < totalOrderValue) {
    const deficit = totalOrderValue - paidAmount;
    return {
      valid: true,
      severity: 'ok',
      delta: deficit,
      errorMessage: `Đơn hàng còn thiếu ${formatVND(deficit)}.`,
    };
  }

  return { valid: true, severity: 'ok', delta: 0 };
}

export function validatePositiveInteger(value: number, label: string, min = 1): ValidationOutcome {
  if (!Number.isFinite(value) || value < min || !Number.isInteger(value)) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: `${label} phải là số nguyên tối thiểu ${min}.`,
      spokenMessage: `${label} chưa hợp lệ, vui lòng nhập ít nhất ${min}.`,
    };
  }
  return { valid: true, severity: 'ok' };
}

export function validateNonNegativeMoney(value: number, label: string): ValidationOutcome {
  if (!Number.isFinite(value) || value < 0) {
    return {
      valid: false,
      severity: 'error',
      errorMessage: `${label} không được là số âm.`,
      spokenMessage: `${label} không hợp lệ vì nhỏ hơn không.`,
    };
  }
  return { valid: true, severity: 'ok' };
}
