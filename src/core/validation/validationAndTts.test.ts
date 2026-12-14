import assert from 'node:assert/strict';
import {
  validateVietnamesePhone,
  validateSaleVsCost,
  validateDepositVsTotal,
  validatePaymentsVsTotal,
  validatePositiveInteger,
} from './businessValidation';
import { appErrorManager } from '../errors/appErrorManager';

// 1. Vietnamese phone validation: preserves caller input and inspects strictly
{
  const validLocal = validateVietnamesePhone('0795678923', true);
  assert.equal(validLocal.valid, true);
  assert.equal(validLocal.normalized, '0795678923');

  const validPlus84 = validateVietnamesePhone('+84 795 678 923', true);
  assert.equal(validPlus84.valid, true);
  assert.equal(validPlus84.normalized, '0795678923');

  const validLandline = validateVietnamesePhone('02838123456', true);
  assert.equal(validLandline.valid, true);

  const otpRejected = validateVietnamesePhone('482910', true);
  assert.equal(otpRejected.valid, false);
  assert.match(otpRejected.errorMessage || '', /quá ngắn|OTP/i);

  const bankAccRejected = validateVietnamesePhone('1903456789012', true);
  assert.equal(bankAccRejected.valid, false);
  assert.match(bankAccRejected.errorMessage || '', /tài khoản/i);

  const letterRejected = validateVietnamesePhone('0909abc123', true);
  assert.equal(letterRejected.valid, false);
}

// 2. Sale vs Cost validation (warning_confirmable when below cost, error at 0 or negative)
{
  const lossSale = validateSaleVsCost(12_000_000, 15_000_000);
  assert.equal(lossSale.valid, true);
  assert.equal(lossSale.severity, 'warning_confirmable');
  assert.equal(lossSale.delta, 3_000_000);

  const zeroSale = validateSaleVsCost(0, 10_000_000);
  assert.equal(zeroSale.valid, false);
  assert.equal(zeroSale.severity, 'error');

  const okSale = validateSaleVsCost(18_000_000, 14_000_000);
  assert.equal(okSale.valid, true);
  assert.equal(okSale.severity, 'ok');
}

// 3. Deposit & Payments vs Order Total (excess, deficit, negative guard)
{
  const excessDeposit = validateDepositVsTotal(15_000_000, 10_000_000);
  assert.equal(excessDeposit.severity, 'warning_confirmable');
  assert.equal(excessDeposit.delta, 5_000_000);

  const excessPayment = validatePaymentsVsTotal(23_000_000, 20_000_000, 5_000_000);
  assert.equal(excessPayment.severity, 'warning_confirmable');
  assert.equal(excessPayment.delta, 3_000_000);

  const partialPayment = validatePaymentsVsTotal(8_000_000, 20_000_000, 5_000_000);
  assert.equal(partialPayment.severity, 'ok');
  assert.equal(partialPayment.delta, 12_000_000);

  const badQty = validatePositiveInteger(0, 'Số lượng');
  assert.equal(badQty.valid, false);
}

// 4. Unified Error Translator maps technical messages into plain Vietnamese + logs
{
  const netErr = appErrorManager.translateError(new Error('Failed to fetch'), 'kiểm tra đơn');
  assert.match(netErr.title, /mạng/i);
  assert.match(netErr.spoken, /kết nối mạng/i);

  const permErr = appErrorManager.translateError(new Error('not-allowed permission denied'), 'bật micro');
  assert.equal(permErr.status, 'needs_permission');

  const rateErr = appErrorManager.translateError(new Error('HTTP 429 Quota exceeded'), 'trò chuyện AI');
  assert.match(rateErr.title, /giới hạn/i);
}

// 5. Master & DND notification gating helper verification
{
  const shouldSpeakNotification = (
    notificationsEnabled: boolean,
    readInDndHours: boolean,
    activeHours: number[],
    hour: number
  ) => notificationsEnabled && (readInDndHours || activeHours.includes(hour));

  assert.equal(shouldSpeakNotification(false, true, [9, 10], 9), false);
  assert.equal(shouldSpeakNotification(true, false, [9, 10], 23), false);
  assert.equal(shouldSpeakNotification(true, true, [9, 10], 23), true);
  assert.equal(shouldSpeakNotification(true, false, [9, 10], 10), true);
}

console.log('All businessValidation, appErrorManager, and notification gating tests PASSED.');
