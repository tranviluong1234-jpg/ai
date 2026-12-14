import assert from 'node:assert/strict';
import {
  extractMonetaryAmounts,
  formatVND,
  normalizeTextForVietnameseSpeech,
  numberToVietnameseWords,
} from './viMoneyReader.ts';

function runTests() {
  // 1. Thousand-grouped numbers (without unit -> no "đồng")
  assert.equal(normalizeTextForVietnameseSpeech('500.000'), 'năm trăm nghìn');
  assert.equal(normalizeTextForVietnameseSpeech('50.000'), 'năm mươi nghìn');
  assert.equal(normalizeTextForVietnameseSpeech('1.000.000'), 'một triệu');
  assert.equal(normalizeTextForVietnameseSpeech('5.000.000'), 'năm triệu');
  assert.equal(normalizeTextForVietnameseSpeech('25.500.000'), 'hai mươi lăm triệu năm trăm nghìn');
  assert.equal(normalizeTextForVietnameseSpeech('100.000.000'), 'một trăm triệu');

  // 2. Explicit currency units -> includes "đồng"
  assert.equal(normalizeTextForVietnameseSpeech('500.000đ'), 'năm trăm nghìn đồng');
  assert.equal(normalizeTextForVietnameseSpeech('500.000 Đ'), 'năm trăm nghìn đồng');
  assert.equal(normalizeTextForVietnameseSpeech('500.000₫'), 'năm trăm nghìn đồng');
  assert.equal(normalizeTextForVietnameseSpeech('500.000 VND'), 'năm trăm nghìn đồng');
  assert.equal(normalizeTextForVietnameseSpeech('500.000 VNĐ'), 'năm trăm nghìn đồng');
  assert.equal(normalizeTextForVietnameseSpeech('5.000.000 đồng'), 'năm triệu đồng');

  // 3. Abbreviated Vietnamese money
  assert.equal(normalizeTextForVietnameseSpeech('5tr'), 'năm triệu');
  assert.equal(normalizeTextForVietnameseSpeech('5 triệu'), 'năm triệu');
  assert.equal(normalizeTextForVietnameseSpeech('5tr5'), 'năm triệu năm trăm nghìn');
  assert.equal(normalizeTextForVietnameseSpeech('1tr2'), 'một triệu hai trăm nghìn');
  assert.equal(normalizeTextForVietnameseSpeech('250k'), 'hai trăm năm mươi nghìn');
  assert.equal(normalizeTextForVietnameseSpeech('2k5'), 'hai nghìn năm trăm');
  assert.equal(normalizeTextForVietnameseSpeech('1,5tr'), 'một triệu năm trăm nghìn');
  assert.equal(normalizeTextForVietnameseSpeech('10 tỷ'), 'mười tỷ');
  assert.equal(normalizeTextForVietnameseSpeech('1,2 tỷ'), 'một tỷ hai trăm triệu');

  // 4. Plain numbers without unit/currency
  assert.equal(normalizeTextForVietnameseSpeech('500'), 'năm trăm');
  assert.equal(normalizeTextForVietnameseSpeech('1500'), 'một nghìn năm trăm');
  assert.equal(
    normalizeTextForVietnameseSpeech('123456'),
    'một trăm hai mươi ba nghìn bốn trăm năm mươi sáu'
  );

  // 5. Protected tokens: Phone, OTP, Transaction ID, Account Number, Date must NOT become money!
  const protectedMsg =
    'Ma OTP: 482910. STK: 1903456789012. SDT: 0909123456. Ngay 12/04/2026. Ma GD: 99887766. Nhan coc 5tr5.';
  const extracted = extractMonetaryAmounts(protectedMsg);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].numericValue, 5_500_000);

  const spokenProtected = normalizeTextForVietnameseSpeech(protectedMsg);
  assert.ok(spokenProtected.includes('482910'), 'OTP must remain intact');
  assert.ok(spokenProtected.includes('1903456789012'), 'STK must remain intact');
  assert.ok(spokenProtected.includes('0909123456'), 'Phone must remain intact');
  assert.ok(spokenProtected.includes('12/04/2026'), 'Date must remain intact');
  assert.ok(spokenProtected.includes('99887766'), 'Transaction code must remain intact');
  assert.ok(spokenProtected.includes('năm triệu năm trăm nghìn'), 'Deposit 5tr5 must be spoken naturally');

  // 6. Bank SMS extraction
  const bankMsg =
    'TK 19033888999 +12.500.000 VND luc 14:20 12/12/2026. ND: Anh Hung coc may may da Juki 1541. So du: 85.000.000 VND';
  const bankAmounts = extractMonetaryAmounts(bankMsg);
  assert.equal(bankAmounts.length, 2);
  assert.equal(bankAmounts[0].numericValue, 12_500_000);
  assert.equal(bankAmounts[1].numericValue, 85_000_000);

  assert.equal(formatVND(5000000), '5.000.000 VND');
  assert.equal(numberToVietnameseWords(1005000), 'một triệu không trăm linh năm nghìn');

  console.log('All Vietnamese money reader tests passed (100%).');
}

runTests();
