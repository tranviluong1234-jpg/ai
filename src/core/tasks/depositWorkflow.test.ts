import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyNotificationRuleBased,
  deriveDepositWorkflowStatus,
  isGenericSystemSender,
  isVerifiedFollowUpTaskMatch,
  mergeFollowUpIntoTask,
} from './taskAnalyzer';
import type { AssistantTask, NotificationHistory } from '../../types/domain';

describe('Deposit Detection, Audit Honesty & Safe Customer/Task Merging', () => {
  it('extracts bank, address, confirmed fields, and keeps missing info unconfirmed', () => {
    const notif: NotificationHistory = {
      id: 'NTF-DEP-100',
      packageName: 'com.zing.zalo',
      appName: 'Zalo',
      sender: 'Chị Lan',
      title: 'Zalo',
      content: 'Chị cọc 5 triệu qua Vietcombank mua máy may da Juki, giao về 45 KCN Tân Bình nhé.',
      receivedAt: '2026-12-14T10:00:00.000Z',
      isRead: false,
      category: 'zalo',
      contentHash: 'hash-100',
    };

    const res = classifyNotificationRuleBased(notif);
    assert.equal(res.kind, 'deposit');
    assert.equal(res.detectedCustomerName, 'Chị Lan');
    assert.equal(res.detectedAmount, 5_000_000);
    assert.equal(res.detectedBank, 'Vietcombank');
    assert.ok(res.detectedAddress?.includes('KCN Tân Bình'));
    assert.ok(res.confirmedFields?.some((f) => f.includes('Vietcombank')));
    assert.ok(res.unconfirmedFields?.includes('Số điện thoại'));
    assert.ok(res.unconfirmedFields?.includes('Tổng giá đơn hàng'));
    assert.equal(deriveDepositWorkflowStatus(res), 'cho_tao_don');
  });

  it('never invents fake customer names for generic bank notifications without explicit customer info', () => {
    assert.equal(isGenericSystemSender('Vietcombank', 'Vietcombank'), true);
    assert.equal(isGenericSystemSender('Techcombank', 'Techcombank'), true);
    assert.equal(isGenericSystemSender('Anh Hùng', 'Zalo'), false);

    const bankMsg: NotificationHistory = {
      id: 'NTF-BNK-1',
      packageName: 'com.VCB',
      appName: 'Vietcombank',
      sender: 'Vietcombank',
      title: 'Biến động số dư',
      content: 'TK 1903456789012 +3.000.000 VND. ND: dat coc may',
      receivedAt: '2026-12-14T10:05:00.000Z',
      isRead: false,
      category: 'bank',
      contentHash: 'hash-bank-1',
    };
    const res = classifyNotificationRuleBased(bankMsg);
    assert.equal(res.detectedCustomerName, undefined);
    assert.equal(deriveDepositWorkflowStatus(res), 'cho_bo_sung');
  });

  it('matches follow-up messages strictly by verified phone or same-source handle and never by name across sources', () => {
    const baseTask: AssistantTask = {
      id: 'TSK-1',
      notificationId: 'NTF-1',
      mergedNotificationIds: ['NTF-1'],
      kind: 'deposit',
      title: 'Cọc máy',
      description: 'Anh Minh cọc 5 triệu',
      amount: 5_000_000,
      customerName: 'Anh Minh',
      phone: '0909123456',
      sourceCategory: 'zalo',
      sourceApp: 'Zalo',
      sourceTime: '2026-12-14T10:00:00.000Z',
      workflowStatus: 'cho_bo_sung',
      status: 'pending',
      createdAt: '2026-12-14T10:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
    };

    // Matching phone succeeds even across channels
    assert.equal(
      isVerifiedFollowUpTaskMatch(baseTask, {
        phone: '+84909123456',
        senderHandle: 'Minh Khach',
        sourceCategory: 'sms',
        receivedAt: '2026-12-14T10:05:00.000Z',
      }),
      true
    );

    // Same name across DIFFERENT source WITHOUT matching phone must NOT merge!
    assert.equal(
      isVerifiedFollowUpTaskMatch(baseTask, {
        phone: undefined,
        senderHandle: 'Anh Minh',
        sourceCategory: 'messenger',
        receivedAt: '2026-12-14T10:05:00.000Z',
      }),
      false
    );

    // Conflicting phones must NEVER merge
    assert.equal(
      isVerifiedFollowUpTaskMatch(baseTask, {
        phone: '0911222333',
        senderHandle: 'Anh Minh',
        sourceCategory: 'zalo',
        receivedAt: '2026-12-14T10:05:00.000Z',
      }),
      false
    );

    // Follow-up enrichment adds machine + address while keeping original notification id
    const followUpNotif: NotificationHistory = {
      id: 'NTF-2',
      packageName: 'com.zing.zalo',
      appName: 'Zalo',
      sender: 'Anh Minh',
      title: 'Zalo',
      content: 'Giao về KCN Sóng Thần 2, máy may da Juki 1541 nhé em, SĐT 0909123456',
      receivedAt: '2026-12-14T10:08:00.000Z',
      isRead: false,
      category: 'zalo',
      contentHash: 'hash-2',
    };
    const followAnalysis = classifyNotificationRuleBased(followUpNotif);
    const merged = mergeFollowUpIntoTask(baseTask, followUpNotif, followAnalysis);
    assert.equal(merged.mergedNotificationIds?.length, 2);
    assert.ok(merged.address?.includes('Sóng Thần'));
    assert.ok(merged.machineHint?.toLowerCase().includes('juki'));
    assert.equal(merged.workflowStatus, 'cho_tao_don');
  });
});
