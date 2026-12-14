import assert from 'node:assert/strict';
import { classifyNotificationRuleBased } from './taskAnalyzer.ts';
import { computeContentHash, normalizePhone } from '../db/repository.ts';
import type { NotificationHistory } from '../../types/domain.ts';

function runTaskTests() {
  // 1. Deposit detection from Zalo notification
  const depositNotif: NotificationHistory = {
    id: 'NTF-TEST-1',
    packageName: 'com.zing.zalo',
    appName: 'Zalo',
    sender: 'Anh A',
    title: 'Zalo',
    content: 'Anh A: Chuyển khoản cọc máy 5 triệu nhé, khi nào giao máy báo anh.',
    receivedAt: '2026-12-12T10:15:00.000Z',
    isRead: false,
    category: 'zalo',
    contentHash: computeContentHash('com.zing.zalo|Anh A|coc 5tr'),
  };

  const depositAnalysis = classifyNotificationRuleBased(depositNotif);
  assert.equal(depositAnalysis.kind, 'deposit');
  assert.equal(depositAnalysis.detectedCustomerName, 'Anh A');
  assert.equal(depositAnalysis.detectedAmount, 5_000_000);
  assert.ok(depositAnalysis.suggestedActionTitle.includes('Anh A'));

  // 2. Potential lead detection (shoe/bag sewing machine inquiry)
  const leadNotif: NotificationHistory = {
    id: 'NTF-TEST-2',
    packageName: 'com.facebook.orca',
    appName: 'Messenger',
    sender: 'Xưởng Túi Xách Minh Tâm',
    title: 'Messenger',
    content: 'Shop còn máy may da ba lô túi xách Juki 1541 không báo giá giúp mình với SĐT 0909123456',
    receivedAt: '2026-12-12T11:00:00.000Z',
    isRead: false,
    category: 'messenger',
    contentHash: computeContentHash('lead-2'),
  };

  const leadAnalysis = classifyNotificationRuleBased(leadNotif);
  assert.equal(leadAnalysis.kind, 'potential_lead');
  assert.equal(leadAnalysis.detectedPhone, '0909123456');

  // 3. Bank cashflow detection (must NOT confuse account number with amount)
  const bankNotif: NotificationHistory = {
    id: 'NTF-TEST-3',
    packageName: 'com.VCB',
    appName: 'Vietcombank',
    sender: 'Vietcombank',
    title: 'Biến động số dư',
    content: 'TK 1903456789012 +12.500.000 VND luc 14:20. ND: Thanh toan may dap. So du: 50.000.000 VND',
    receivedAt: '2026-12-12T14:20:00.000Z',
    isRead: false,
    category: 'bank',
    contentHash: computeContentHash('bank-3'),
  };

  const bankAnalysis = classifyNotificationRuleBased(bankNotif);
  assert.equal(bankAnalysis.kind, 'bank_cashflow');
  assert.equal(bankAnalysis.cashDirection, 'in');
  assert.equal(bankAnalysis.detectedAmount, 12_500_000);

  // 4. Phone normalization for duplicate customer merge
  assert.equal(normalizePhone('+84 909.123.456'), '0909123456');
  assert.equal(normalizePhone('0909-123-456'), '0909123456');

  // 5. Stable content hash for anti-duplication
  assert.equal(
    computeContentHash('com.zing.zalo|Anh A|coc 5tr'),
    computeContentHash('com.zing.zalo|Anh A|coc 5tr')
  );

  console.log('All Task Analyzer & Anti-Duplication tests passed (100%).');
}

runTaskTests();
