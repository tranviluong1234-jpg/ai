import assert from 'node:assert/strict';
import {
  AudioSpeechCoordinator,
  splitTextForWebTts,
  type CoordinatorQueueItem,
  type TtsCoordinatorDriver,
} from '../bridge/ttsCoordinator';
import { selectPreviewOrApkTtsStrategy } from '../bridge/nativeBridge';
import {
  INVOICE_TEMPLATE_OPTIONS,
  formatEscPosReceiptText,
  getVisibleInvoiceFields,
  resolveInvoiceLogo,
  sanitizeBrandSpelling,
} from '../export/businessExports';
import type { Order } from '../../types/domain';

class MockAudioDriver implements TtsCoordinatorDriver {
  clock = 1000;
  spokenOrder: string[] = [];
  stoppedCount = 0;
  mediaActiveEvents = 0;
  mediaIdleEvents = 0;
  currentSpeech: {
    item: CoordinatorQueueItem;
    onDone: () => void;
    onError: (reason?: string) => void;
  } | null = null;
  timers = new Map<number, { fn: () => void; at: number }>();
  private nextTimerId = 1;

  now(): number {
    return this.clock;
  }

  scheduleTimer(fn: () => void, ms: number): number {
    const id = this.nextTimerId++;
    this.timers.set(id, { fn, at: this.clock + ms });
    return id;
  }

  clearTimer(id: number): void {
    this.timers.delete(id);
  }

  advanceTime(ms: number): void {
    this.clock += ms;
    for (const [id, entry] of Array.from(this.timers.entries())) {
      if (entry.at <= this.clock) {
        this.timers.delete(id);
        entry.fn();
      }
    }
  }

  speak(
    item: CoordinatorQueueItem,
    onDone: () => void,
    onError: (reason?: string) => void
  ): void {
    this.spokenOrder.push(item.text);
    this.currentSpeech = { item, onDone, onError };
  }

  activeText(): string | null {
    return this.currentSpeech?.item.text ?? null;
  }

  finishCurrentSpeech(): void {
    const cur = this.currentSpeech;
    this.currentSpeech = null;
    cur?.onDone();
  }

  failCurrentSpeech(reason = 'TTS engine binder failure'): void {
    const cur = this.currentSpeech;
    this.currentSpeech = null;
    cur?.onError(reason);
  }

  stop(): void {
    this.stoppedCount++;
    this.currentSpeech = null;
  }

  onBecameActive(): void {
    this.mediaActiveEvents++;
  }

  onBecameIdle(): void {
    this.mediaIdleEvents++;
  }
}

const baseReq = (text: string, priority: 'assistant' | 'notification' | 'critical' | 'validation') => ({
  text,
  priority,
  rate: 1.0,
  volume: 1.0,
  voiceId: 'vi-VN',
});

// Scenario 1: Assistant speaks 20 consecutive responses without cutting each other off
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);

  for (let i = 1; i <= 20; i++) {
    coordinator.enqueue(baseReq(`Câu trả lời số ${i}`, 'assistant'));
  }

  assert.equal(driver.stoppedCount, 0, 'Same-priority assistant replies must NOT interrupt earlier assistant speech');
  for (let i = 1; i <= 20; i++) {
    assert.equal(driver.activeText(), `Câu trả lời số ${i}`);
    driver.finishCurrentSpeech();
  }
  assert.equal(driver.spokenOrder.length, 20);
  assert.equal(coordinator.getStatus().isSpeaking, false);
}

// Scenario 2: Continuous multi-notification queue reads sequentially & deduplicates immediate repeat
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);

  coordinator.enqueue(baseReq('Vietcombank nhận 5.000.000 đ', 'notification'));
  coordinator.enqueue(baseReq('Vietcombank nhận 5.000.000 đ', 'notification')); // immediate duplicate skipped
  coordinator.enqueue(baseReq('Zalo khách Hùng nhắn tin', 'notification'));
  coordinator.enqueue(baseReq('MBBank nhận 2.000.000 đ', 'notification'));

  assert.equal(driver.activeText(), 'Vietcombank nhận 5.000.000 đ');
  driver.finishCurrentSpeech();
  assert.equal(driver.activeText(), 'Zalo khách Hùng nhắn tin');
  driver.finishCurrentSpeech();
  assert.equal(driver.activeText(), 'MBBank nhận 2.000.000 đ');
  driver.finishCurrentSpeech();
  assert.equal(driver.spokenOrder.length, 3);
}

// Scenario 3: Assistant interrupts active notification -> preserves & resumes unfinished notification
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);

  coordinator.enqueue(baseReq('Thông báo chuyển khoản chưa đọc xong', 'notification'));
  assert.equal(driver.currentSpeech?.item.stream, 'notification');

  coordinator.enqueue(baseReq('Doanh thu hôm nay đạt 45 triệu đồng', 'assistant'));
  assert.equal(driver.stoppedCount, 1);
  assert.equal(driver.currentSpeech?.item.stream, 'assistant');
  assert.equal(coordinator.getStatus().hasDeferredNotification, true);

  driver.finishCurrentSpeech();
  assert.equal(driver.currentSpeech?.item.stream, 'notification');
  assert.equal(driver.activeText(), 'Thông báo chuyển khoản chưa đọc xong');
  driver.finishCurrentSpeech();
  assert.equal(coordinator.getStatus().hasDeferredNotification, false);
}

// Scenario 4: While assistant is speaking, incoming notification queues behind assistant
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);

  coordinator.enqueue(baseReq('Trợ lý đang báo cáo đơn hàng', 'assistant'));
  coordinator.enqueue(baseReq('Thông báo mới từ ACB', 'notification'));

  assert.equal(driver.stoppedCount, 0, 'Notification MUST NOT cut off assistant reply');
  assert.equal(driver.currentSpeech?.item.stream, 'assistant');
  driver.finishCurrentSpeech();
  assert.equal(driver.currentSpeech?.item.stream, 'notification');
  assert.equal(driver.activeText(), 'Thông báo mới từ ACB');
  driver.finishCurrentSpeech();
}

// Scenario 5: Targeted cancelStream('notification'), pause(), and resume()
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);

  coordinator.enqueue(baseReq('TB đang đọc', 'notification'));
  coordinator.enqueue(baseReq('Trợ lý trả lời', 'assistant')); // defers TB đang đọc
  coordinator.enqueue(baseReq('TB tiếp theo', 'notification'));

  coordinator.cancelStream('notification');
  assert.equal(coordinator.getStatus().hasDeferredNotification, false);
  assert.equal(driver.currentSpeech?.item.stream, 'assistant', 'Assistant keeps speaking when notification stream is cancelled');

  coordinator.pause();
  assert.equal(coordinator.getStatus().isPaused, true);
  assert.equal(driver.activeText(), null);

  coordinator.resume();
  assert.equal(coordinator.getStatus().isPaused, false);
  assert.equal(driver.activeText(), 'Trợ lý trả lời');
  driver.finishCurrentSpeech();
  assert.equal(coordinator.getStatus().isSpeaking, false, 'Cancelled notifications do not resume');
}

// Scenario 6: Exclusive Microphone lock stops TTS & enforces 320ms anti-echo cooldown on release
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);

  coordinator.enqueue(baseReq('Đọc thông báo khi chuẩn bị bấm mic', 'notification'));
  coordinator.setMicrophoneListening(true);
  assert.equal(coordinator.getStatus().micActive, true);
  assert.equal(driver.activeText(), null);
  assert.equal(coordinator.getStatus().hasDeferredNotification, true);

  // Enqueue assistant while mic closed -> must wait for 320ms echo cooldown
  coordinator.setMicrophoneListening(false);
  coordinator.enqueue(baseReq('Chào sếp Vĩ Lương', 'assistant'));
  assert.equal(driver.activeText(), null, 'Must hold TTS during 320ms echo cooldown');

  driver.advanceTime(320);
  assert.equal(driver.activeText(), 'Chào sếp Vĩ Lương');
  driver.finishCurrentSpeech();
  assert.equal(driver.activeText(), 'Đọc thông báo khi chuẩn bị bấm mic');
  driver.finishCurrentSpeech();
}

// Scenario 7: Recovery after TTS engine error continues processing remaining queue
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);
  const seenErrors: string[] = [];
  coordinator.subscribe((s) => {
    if (s.lastError) seenErrors.push(s.lastError);
  });

  coordinator.enqueue(baseReq('Câu bị lỗi', 'assistant'));
  coordinator.enqueue(baseReq('Câu kế tiếp phục hồi', 'assistant'));
  driver.failCurrentSpeech('DeadObjectException');
  assert.ok(seenErrors.includes('DeadObjectException'));
  assert.equal(driver.activeText(), 'Câu kế tiếp phục hồi');
  driver.finishCurrentSpeech();
  assert.equal(coordinator.getStatus().lastError, null);
}

// Scenario 8: Media AudioFocus lifecycle hooks fire cleanly around TTS playback
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);
  coordinator.enqueue(baseReq('Thông báo media test', 'assistant'));
  assert.equal(driver.mediaActiveEvents, 1);
  driver.finishCurrentSpeech();
  assert.equal(driver.mediaIdleEvents, 1);
}

// Scenario 9 & 10: Brand spelling sanitization, logo resolution, 6 templates, and strict empty/zero omission
{
  assert.equal(sanitizeBrandSpelling('Vĩ Lượng Business - VĨ LƯỢNG'), 'Vĩ Lương Business - VĨ LƯƠNG');
  assert.equal(INVOICE_TEMPLATE_OPTIONS.length, 6);
  assert.deepEqual(
    INVOICE_TEMPLATE_OPTIONS.map((t) => t.id),
    ['classic', 'modern', 'minimal', 'professional', 'k80', 'a5']
  );

  assert.equal(resolveInvoiceLogo({ companyLogoDataUrl: undefined }, '/default.jpg'), '/default.jpg');
  assert.equal(resolveInvoiceLogo({ companyLogoDataUrl: 'data:image/png;base64,ABC' }, '/default.jpg'), 'data:image/png;base64,ABC');
  assert.equal(resolveInvoiceLogo({ companyLogoDataUrl: '__NONE__' }, '/default.jpg'), null);

  const sparseOrder: Order = {
    id: 'ORD-1',
    orderCode: 'DH-001',
    isQuote: false,
    customerId: 'CUS-1',
    customerName: 'Anh Nam',
    customerPhone: '',
    customerAddress: '',
    items: [{ id: 'I1', name: 'Máy chặt thủy lực 25 tấn', quantity: 1, costPrice: 30000000, unitPrice: 45000000 }],
    mediaAttachments: [],
    subtotal: 45000000,
    totalAmount: 45000000,
    costTotal: 30000000,
    shippingFee: 0,
    otherCosts: 0,
    profit: 15000000,
    depositAmount: 0,
    paidAmount: 45000000,
    debtAmount: 0,
    paymentMethod: 'cash',
    warrantyMonths: 0,
    deliveryDate: '',
    orderDate: '2026-12-13',
    status: 'delivered',
    notes: '',
    createdAt: '2026-12-13T00:00:00Z',
    updatedAt: '2026-12-13T00:00:00Z',
    version: 1,
  };

  const vis = getVisibleInvoiceFields(sparseOrder);
  assert.equal(vis.hasPhone, false);
  assert.equal(vis.hasAddress, false);
  assert.equal(vis.hasDeliveryDate, false);
  assert.equal(vis.hasWarranty, false);
  assert.equal(vis.hasShippingFee, false);
  assert.equal(vis.hasOtherCosts, false);
  assert.equal(vis.hasDeposit, false);
  assert.equal(vis.hasPaid, true);
  assert.equal(vis.hasDebt, false);
  assert.equal(vis.hasNotes, false);
  assert.equal(vis.hasBankAccount, false);

  const receipt = formatEscPosReceiptText(sparseOrder, 'VĨ LƯỢNG MACHINERY', '0795678923');
  assert.match(receipt, /VĨ LƯƠNG MACHINERY/);
  assert.doesNotMatch(receipt, /Phi van chuyen|Tien coc|Con no|Bao hanh|Ngay giao|Ghi chu/);
}

// Scenario 11: splitTextForWebTts chunks Vietnamese text cleanly at <= 180 chars without truncation
{
  assert.deepEqual(splitTextForWebTts('   ', 180), []);
  assert.deepEqual(splitTextForWebTts('Xin chào sếp Vĩ Lương.', 180), ['Xin chào sếp Vĩ Lương.']);

  const longText =
    'Thông báo từ ngân hàng Vietcombank: Tài khoản công ty Vĩ Lương vừa nhận được khoản thanh toán 45.000.000 đồng từ khách hàng Anh Minh. ' +
    'Nội dung chuyển khoản: Thanh toán đơn hàng máy chặt thủy lực 25 tấn và máy lạng da cao cấp giao tại Bình Dương trong ngày hôm nay.';
  const chunks = splitTextForWebTts(longText, 120);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.length <= 120, `Chunk too long (${c.length}): ${c}`);
  }
}

// Scenario 12: replayLast() & hasReplayable state tracking in AudioSpeechCoordinator
{
  const driver = new MockAudioDriver();
  const coordinator = new AudioSpeechCoordinator(driver, 320);

  assert.equal(coordinator.getStatus().hasReplayable, false);
  assert.equal(coordinator.replayLast(), null);

  coordinator.enqueue(baseReq('Doanh thu hôm nay đạt 82 triệu đồng', 'assistant'));
  assert.equal(coordinator.getStatus().hasReplayable, true);
  driver.finishCurrentSpeech();
  assert.equal(driver.spokenOrder.length, 1);

  const replayedId = coordinator.replayLast();
  assert.ok(replayedId !== null);
  assert.equal(driver.activeText(), 'Doanh thu hôm nay đạt 82 triệu đồng');
  driver.finishCurrentSpeech();
  assert.equal(driver.spokenOrder.length, 2);
}

// Scenario 13: Strict Preview vs APK TTS engine separation
{
  // APK MUST ALWAYS select native-android regardless of browser speechSynthesis/voices
  assert.equal(
    selectPreviewOrApkTtsStrategy({
      hasNativeBridge: true,
      hasSpeechSynthesis: true,
      voices: [{ lang: 'vi-VN' }],
      webSpeechPreviouslyFailed: false,
    }),
    'native-android'
  );

  // Preview selects web-speech ONLY when Vietnamese voice exists & has not failed
  assert.equal(
    selectPreviewOrApkTtsStrategy({
      hasNativeBridge: false,
      hasSpeechSynthesis: true,
      voices: [{ lang: 'en-US' }, { lang: 'vi-VN' }],
      webSpeechPreviouslyFailed: false,
    }),
    'web-speech'
  );

  // Preview falls back to web-audio-tts when Vietnamese voice is absent
  assert.equal(
    selectPreviewOrApkTtsStrategy({
      hasNativeBridge: false,
      hasSpeechSynthesis: true,
      voices: [{ lang: 'en-US' }],
      webSpeechPreviouslyFailed: false,
    }),
    'web-audio-tts'
  );

  // Preview falls back to web-audio-tts when speechSynthesis is missing or previously stalled/blocked
  assert.equal(
    selectPreviewOrApkTtsStrategy({
      hasNativeBridge: false,
      hasSpeechSynthesis: false,
      voices: [],
    }),
    'web-audio-tts'
  );
  assert.equal(
    selectPreviewOrApkTtsStrategy({
      hasNativeBridge: false,
      hasSpeechSynthesis: true,
      voices: [{ lang: 'vi-VN' }],
      webSpeechPreviouslyFailed: true,
    }),
    'web-audio-tts'
  );
}

console.log('All AudioSpeechCoordinator & Invoice Export tests PASSED.');
