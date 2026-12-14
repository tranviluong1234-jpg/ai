import { repository, createId, normalizePhone } from '../db/repository';
import { extractMonetaryAmounts, formatVND } from '../money/viMoneyReader';
import type {
  AnalysisKind,
  AssistantTask,
  Customer,
  DepositWorkflowStatus,
  NotificationAnalysis,
  NotificationCategory,
  NotificationHistory,
} from '../../types/domain';

function normalizeVn(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const GENERIC_SYSTEM_SENDERS = new Set([
  'ngan hang',
  'bank',
  'vietcombank',
  'vcb',
  'techcombank',
  'tcb',
  'mb',
  'mb bank',
  'mbbank',
  'bidv',
  'acb',
  'vietinbank',
  'tpbank',
  'vpbank',
  'sacombank',
  'agribank',
  'hdbank',
  'shb',
  'vib',
  'ocb',
  'msb',
  'momo',
  'zalopay',
  'sms',
  'zalo',
  'messenger',
  'he thong',
  'thong bao',
  'bien dong so du',
]);

export function isGenericSystemSender(sender?: string, appName?: string): boolean {
  const s = normalizeVn((sender || '').trim());
  const a = normalizeVn((appName || '').trim());
  if (!s) return true;
  if (GENERIC_SYSTEM_SENDERS.has(s)) return true;
  if (a && s === a && GENERIC_SYSTEM_SENDERS.has(a)) return true;
  return /^(?:ngan hang|bien dong|tin nhan|thong bao|otp|vcb|tcb|bidv|acb|mb\b)/i.test(s);
}

function extractPhone(text: string): string | undefined {
  const re = /(?:^|[^\d])((?:\+?84|0)(?:3|5|7|8|9)\d[\d.\-\s]{7,10})(?=$|[^\d])/g;
  for (const m of text.matchAll(re)) {
    const norm = normalizePhone(m[1]);
    if (norm.length === 10) {
      return norm;
    }
  }
  return undefined;
}

export function extractBankName(notif: Pick<NotificationHistory, 'appName' | 'sender' | 'title' | 'content' | 'category'>): string | undefined {
  const hay = `${notif.appName} ${notif.sender} ${notif.title} ${notif.content}`;
  const bankPatterns: Array<[RegExp, string]> = [
    [/\b(vietcombank|vcb)\b/i, 'Vietcombank'],
    [/\b(techcombank|tcb)\b/i, 'Techcombank'],
    [/\b(mb\s?bank|mbbank|\bmb\b)\b/i, 'MB Bank'],
    [/\bbidv\b/i, 'BIDV'],
    [/\b(vietinbank|ipay)\b/i, 'VietinBank'],
    [/\bacb\b/i, 'ACB'],
    [/\btpbank\b/i, 'TPBank'],
    [/\bvpbank\b/i, 'VPBank'],
    [/\bsacombank\b/i, 'Sacombank'],
    [/\bagribank\b/i, 'Agribank'],
    [/\bhdbank\b/i, 'HDBank'],
    [/\bmomo\b/i, 'MoMo'],
    [/\bzalopay\b/i, 'ZaloPay'],
  ];
  for (const [re, label] of bankPatterns) {
    if (re.test(hay)) return label;
  }
  if (notif.category === 'bank' && notif.appName.trim()) {
    return notif.appName.trim();
  }
  return undefined;
}

function extractAddress(text: string): string | undefined {
  const explicit = text.match(
    /(?:địa chỉ|dia chi|giao ở|giao o|giao về|giao ve|giao tại|giao tai|nhận tại|nhan tai|ở tại|o tai)\s*[:\-]?\s*([^\n;!?]{6,75})/i
  );
  if (explicit) {
    return explicit[1].trim().replace(/[.,]+$/, '');
  }
  const locationHint = text.match(
    /\b((?:kcn|khu công nghiệp|quốc lộ|ql\d+|đường|duong)\s+[A-ZÀ-Ỹa-zà-ỹ0-9\s,.\-\/]{4,55})/i
  );
  if (locationHint) {
    return locationHint[1].trim().replace(/[.,]+$/, '');
  }
  return undefined;
}

function extractMachineHint(text: string): string | undefined {
  const norm = normalizeVn(text);
  const patterns = [
    /(?:máy|may)\s+(?:may|dập|dap|cắt|cat|ép|ep|lạng|lang|gò|go|cán|can|đóng|dong|bấm|bam|thùa|thua|vắt sổ|vat so)[^\n,.;!?]{0,36}/i,
    /\b(?:juki|brother|siruba|jack|pfaff|durkopp|mitsubishi|golden wheel|sunstar|taking|typical|kingtex|shing ray|hikari)\s*[a-z0-9\-]*/i,
    /\b(?:giày da|giay da|ba lô|ba lo|balo|túi xách|tui xach|ví da|vi da)\b/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const cleaned = m[0]
        .replace(/\s+(?:qua|tại|tai|sđt|sdt|dt|đt|giao|chuyển|chuyen|ck|ngân hàng|ngan hang)\b.*$/i, '')
        .trim();
      if (cleaned) return cleaned;
    }
  }
  if (/(may|giay da|ba lo|tui xach)/.test(norm)) {
    return 'Thiết bị ngành giày da / ba lô / túi xách';
  }
  return undefined;
}

const NON_NAME_MEMO_WORDS = new Set([
  'dat',
  'dat coc',
  'coc',
  'thanh toan',
  'thanh',
  'chuyen',
  'chuyen khoan',
  'nhan',
  'tra',
  'tra no',
  'may',
  'mua',
  'mua may',
  'khach',
  'noi dung',
]);

function extractCustomerName(notif: NotificationHistory): string | undefined {
  if (notif.sender && notif.sender.trim() && !isGenericSystemSender(notif.sender, notif.appName)) {
    return notif.sender.trim();
  }
  const prefixMatch = notif.content.match(/^([A-ZÀ-Ỹa-zà-ỹ0-9\s]{2,28})\s*:/);
  if (prefixMatch) {
    const candidate = prefixMatch[1].trim();
    if (!isGenericSystemSender(candidate, notif.appName) && !NON_NAME_MEMO_WORDS.has(normalizeVn(candidate))) {
      return candidate;
    }
  }
  const ndMatch = notif.content.match(
    /(?:ND|Nội dung|KH|Khách)\s*[:\-]?\s*([A-ZÀ-Ỹa-zà-ỹ\s]{2,24}?)(?:\s+(?:coc|cọc|ck|chuyen|chuyển|tra|trả|may|máy)|[.,;]|$)/i
  );
  if (ndMatch) {
    const candidate = ndMatch[1].trim();
    const normCand = normalizeVn(candidate);
    if (
      !isGenericSystemSender(candidate, notif.appName) &&
      !NON_NAME_MEMO_WORDS.has(normCand) &&
      normCand.length >= 3
    ) {
      return candidate;
    }
  }
  return undefined;
}

function buildFieldAudit(fields: {
  customer?: string;
  phone?: string;
  amount?: number;
  bank?: string;
  machine?: string;
  address?: string;
}): { confirmedFields: string[]; unconfirmedFields: string[] } {
  const confirmedFields: string[] = [];
  const unconfirmedFields: string[] = [];

  if (fields.customer) confirmedFields.push(`Khách: ${fields.customer}`);
  else unconfirmedFields.push('Tên khách hàng');

  if (fields.phone) confirmedFields.push(`SĐT: ${fields.phone}`);
  else unconfirmedFields.push('Số điện thoại');

  if (typeof fields.amount === 'number' && fields.amount > 0) {
    confirmedFields.push(`Số tiền: ${formatVND(fields.amount)}`);
  } else {
    unconfirmedFields.push('Số tiền cọc / thanh toán');
  }

  if (fields.bank) confirmedFields.push(`Ngân hàng: ${fields.bank}`);

  if (fields.machine) confirmedFields.push(`Máy: ${fields.machine}`);
  else unconfirmedFields.push('Tên máy cụ thể');

  if (fields.address) confirmedFields.push(`Địa chỉ: ${fields.address}`);
  else unconfirmedFields.push('Địa chỉ giao hàng');

  unconfirmedFields.push('Tổng giá đơn hàng');

  return { confirmedFields, unconfirmedFields };
}

export function deriveDepositWorkflowStatus(analysis: Pick<
  NotificationAnalysis,
  'kind' | 'detectedCustomerName' | 'detectedPhone' | 'detectedAmount' | 'detectedMachine' | 'detectedAddress'
>): DepositWorkflowStatus {
  if (analysis.kind !== 'deposit' && analysis.kind !== 'bank_cashflow') {
    return 'cho_xu_ly';
  }
  const hasCoreIdentity = Boolean(analysis.detectedCustomerName || analysis.detectedPhone);
  const hasAmount = typeof analysis.detectedAmount === 'number' && analysis.detectedAmount > 0;
  const hasMachine = Boolean(analysis.detectedMachine);
  if (hasCoreIdentity && hasAmount && hasMachine) {
    return 'cho_tao_don';
  }
  if (hasAmount || hasCoreIdentity) {
    return 'cho_bo_sung';
  }
  return 'cho_xu_ly';
}

export function classifyNotificationRuleBased(notif: NotificationHistory): NotificationAnalysis {
  const full = `${notif.sender ? notif.sender + ': ' : ''}${notif.title} ${notif.content}`;
  const norm = normalizeVn(full);
  const amounts = extractMonetaryAmounts(full);
  const primaryAmount = amounts[0]?.numericValue;
  const customer = extractCustomerName(notif);
  const phone = extractPhone(full);
  const machine = extractMachineHint(full);
  const detectedBank = extractBankName(notif);
  const detectedAddress = extractAddress(notif.content);

  let kind: AnalysisKind = 'none';
  let cashDirection: 'in' | 'out' | undefined;
  let suggestedActionTitle = '';
  let summary = '';
  let confidence = 0.6;

  // 1. Bank cashflow or transfer notification
  if (
    notif.category === 'bank' ||
    /(so du|bien dong|\+[\d\.]+|\-[\d\.]+|tai khoan.*vnd|phi giao dich)/i.test(norm)
  ) {
    const isOut = /(^|\s)\-\s*\d|chuyen di|thanh toan ra|rut tien|phi giao dich|tru tien/.test(norm);
    cashDirection = isOut ? 'out' : 'in';

    if (/(coc|dat coc)/.test(norm) && !isOut && primaryAmount) {
      kind = 'deposit';
      confidence = 0.92;
      suggestedActionTitle = `Tạo đơn hàng mới cho khách ${customer || 'chưa rõ tên'}`;
      summary = `Nhận tiền cọc ${formatVND(primaryAmount)} qua ${notif.appName}${customer ? ` (${customer})` : ''}. Chưa tạo đơn.`;
    } else {
      kind = 'bank_cashflow';
      confidence = 0.88;
      const dirLabel = cashDirection === 'out' ? 'Tiền ra / phí' : 'Tiền vào';
      suggestedActionTitle = `Đối chiếu ${dirLabel.toLowerCase()} ${primaryAmount ? formatVND(primaryAmount) : ''} với đơn hàng`;
      summary = `${dirLabel}${primaryAmount ? ': ' + formatVND(primaryAmount) : ''} từ ${notif.appName}. Đề xuất đối chiếu sổ thu chi.`;
    }
  }
  // 2. Deposit message (Zalo / SMS / Messenger)
  else if (/(coc|dat coc|chuyen khoan coc|ck coc|da ck|chuyen khoan\s*\d)/.test(norm)) {
    kind = 'deposit';
    cashDirection = 'in';
    confidence = 0.9;
    suggestedActionTitle = customer
      ? `Có thể bạn cần tạo đơn hàng mới cho khách ${customer}.`
      : 'Phát hiện tin nhắn đặt cọc — kiểm tra tạo đơn hàng';
    summary = `${customer ? customer + ' ' : ''}nhắn đặt cọc${primaryAmount ? ' ' + formatVND(primaryAmount) : ''}${machine ? ' · ' + machine : ''} qua ${notif.appName}.`;
  }
  // 3. Receivable / Deferred payment
  else if (/(hen tra|con thieu|tra sau|thanh toan sau|no lai|chuyen mot phan|phan con lai)/.test(norm)) {
    kind = 'receivable';
    confidence = 0.85;
    suggestedActionTitle = `Nhắc công nợ / đối chiếu thanh toán ${customer ? 'khách ' + customer : ''}`;
    summary = `Khách nhắc khoản thanh toán còn lại${primaryAmount ? ' (' + formatVND(primaryAmount) + ')' : ''}. Không tự đổi công nợ.`;
  }
  // 4. Delivery, repair, maintenance, warranty schedule
  else if (/(giao may|hen giao|sua may|bao hanh|bao duong|kiem tra may|lich sua)/.test(norm)) {
    kind = 'schedule';
    confidence = 0.84;
    suggestedActionTitle = `Tạo lịch hẹn giao máy / sửa chữa / bảo hành${customer ? ' cho ' + customer : ''}`;
    summary = `Phát hiện lịch hẹn kỹ thuật${machine ? ': ' + machine : ''} từ ${notif.appName}.`;
  }
  // 5. Potential lead (asking price, machine availability, shipping, repair/warranty)
  else if (
    /(bao nhieu|gia bao|xin gia|con may|tinh trang may|mua may|hoi mua|may may|may dap|may cat|may ep|may lang|giay da|ba lo|tui xach|van chuyen|ship)/.test(
      norm
    )
  ) {
    kind = 'potential_lead';
    confidence = 0.8;
    suggestedActionTitle = `Lưu khách hàng tiềm năng & nhắc liên hệ${customer ? ' ' + customer : ''}`;
    summary = `Khách hỏi thông tin${machine ? ' về ' + machine : ' máy móc / giá bán'} qua ${notif.appName}.`;
  }

  const audit = buildFieldAudit({
    customer,
    phone,
    amount: primaryAmount,
    bank: detectedBank,
    machine,
    address: detectedAddress,
  });

  return {
    id: createId('ANA'),
    notificationId: notif.id,
    kind,
    detectedCustomerName: customer,
    detectedPhone: phone,
    detectedAmount: primaryAmount,
    detectedMachine: machine,
    detectedBank,
    detectedAddress,
    originalContent: notif.content,
    confirmedFields: audit.confirmedFields,
    unconfirmedFields: audit.unconfirmedFields,
    cashDirection,
    suggestedActionTitle,
    summary,
    confidence,
    analyzedAt: new Date().toISOString(),
    contentHash: notif.contentHash,
  };
}

export function isVerifiedFollowUpTaskMatch(
  existingTask: AssistantTask,
  incoming: {
    phone?: string;
    senderHandle?: string;
    sourceCategory: NotificationCategory;
    receivedAt: string;
  }
): boolean {
  if (
    existingTask.status !== 'pending' ||
    existingTask.workflowStatus === 'da_tao_don' ||
    existingTask.workflowStatus === 'da_xu_ly'
  ) {
    return false;
  }
  if (existingTask.kind !== 'deposit' && existingTask.kind !== 'bank_cashflow') {
    return false;
  }

  // Keep follow-up matching scoped within 7 days to avoid merging unrelated old tasks
  const ageMs = Math.abs(
    new Date(incoming.receivedAt).getTime() - new Date(existingTask.updatedAt || existingTask.createdAt).getTime()
  );
  if (Number.isFinite(ageMs) && ageMs > 7 * 86_400_000) {
    return false;
  }

  const taskPhone = normalizePhone(existingTask.phone || '');
  const inPhone = normalizePhone(incoming.phone || '');

  // Never merge conflicting phone numbers
  if (taskPhone.length >= 8 && inPhone.length >= 8 && taskPhone !== inPhone) {
    return false;
  }
  if (taskPhone.length >= 8 && inPhone.length >= 8 && taskPhone === inPhone) {
    return true;
  }

  // Verified source + non-generic handle match ONLY (never name-only across different sources!)
  const inHandle = (incoming.senderHandle || '').trim();
  if (!inHandle || isGenericSystemSender(inHandle, '')) {
    return false;
  }
  const sameSource = existingTask.sourceCategory === incoming.sourceCategory;
  const taskHandle = (existingTask.customerName || '').trim().toLowerCase();
  return Boolean(sameSource && taskHandle && taskHandle === inHandle.toLowerCase());
}

export function mergeFollowUpIntoTask(
  existingTask: AssistantTask,
  notif: NotificationHistory,
  analysis: NotificationAnalysis
): AssistantTask {
  const nextCustomer = existingTask.customerName || analysis.detectedCustomerName;
  const nextPhone = existingTask.phone || analysis.detectedPhone;
  const nextAddress = existingTask.address || analysis.detectedAddress;
  const nextMachine = existingTask.machineHint || analysis.detectedMachine;
  const nextBank = existingTask.detectedBank || analysis.detectedBank;
  const nextAmount = existingTask.amount || analysis.detectedAmount;
  const audit = buildFieldAudit({
    customer: nextCustomer,
    phone: nextPhone,
    amount: nextAmount,
    bank: nextBank,
    machine: nextMachine,
    address: nextAddress,
  });

  const mergedIds = Array.from(
    new Set([...(existingTask.mergedNotificationIds ?? []), existingTask.notificationId, notif.id].filter(Boolean))
  ) as string[];

  const followUpLine = `Bổ sung (${notif.appName}): ${notif.content}`;
  const nextDesc = existingTask.description.includes(notif.content)
    ? existingTask.description
    : `${existingTask.description} | ${followUpLine}`;

  const nextStatus = deriveDepositWorkflowStatus({
    kind: existingTask.kind === 'deposit' || analysis.kind === 'deposit' ? 'deposit' : 'bank_cashflow',
    detectedCustomerName: nextCustomer,
    detectedPhone: nextPhone,
    detectedAmount: nextAmount,
    detectedMachine: nextMachine,
    detectedAddress: nextAddress,
  });

  return {
    ...existingTask,
    kind: existingTask.kind === 'deposit' || analysis.kind === 'deposit' ? 'deposit' : existingTask.kind,
    customerName: nextCustomer,
    phone: nextPhone,
    address: nextAddress,
    machineHint: nextMachine,
    detectedBank: nextBank,
    amount: nextAmount,
    description: nextDesc,
    confirmedFields: audit.confirmedFields,
    unconfirmedFields: audit.unconfirmedFields,
    workflowStatus: nextStatus,
    mergedNotificationIds: mergedIds,
    updatedAt: new Date().toISOString(),
  };
}

export async function processIncomingNotification(notif: NotificationHistory): Promise<{
  analysis: NotificationAnalysis;
  task: AssistantTask | null;
  customer: Customer | null;
  isDepositAlert: boolean;
}> {
  const existingAnalysis = await repository.getAnalysisByNotificationId(notif.id);
  const analysis =
    existingAnalysis && existingAnalysis.contentHash === notif.contentHash
      ? existingAnalysis
      : classifyNotificationRuleBased(notif);

  if (!existingAnalysis || existingAnalysis.contentHash !== notif.contentHash) {
    await repository.saveAnalysis(analysis);
  }

  const verifiedSender = !isGenericSystemSender(notif.sender, notif.appName) ? notif.sender.trim() : '';
  const customerNameCandidate = analysis.detectedCustomerName || verifiedSender || undefined;
  let customer: Customer | null = null;
  if (customerNameCandidate || (analysis.detectedPhone && analysis.detectedPhone.length >= 8)) {
    customer = await repository.upsertCustomerFromSource({
      name: customerNameCandidate,
      phone: analysis.detectedPhone,
      address: analysis.detectedAddress,
      source: notif.category,
      handle: verifiedSender || undefined,
      timestamp: notif.receivedAt,
      note: `[${notif.appName}] ${notif.content.slice(0, 120)}`,
    });
  }

  const [existingTasks, existingOrders] = await Promise.all([
    repository.getTasks(),
    repository.getOrders(),
  ]);

  // Check if follow-up enriches an existing open deposit task
  const followUpTarget = existingTasks.find((t) =>
    isVerifiedFollowUpTaskMatch(t, {
      phone: analysis.detectedPhone,
      senderHandle: verifiedSender,
      sourceCategory: notif.category,
      receivedAt: notif.receivedAt,
    })
  );

  let task: AssistantTask | null =
    existingTasks.find(
      (t) => t.notificationId === notif.id || t.mergedNotificationIds?.includes(notif.id)
    ) ?? null;

  if (!task && followUpTarget && (analysis.detectedAddress || analysis.detectedMachine || analysis.detectedAmount || analysis.detectedPhone)) {
    task = mergeFollowUpIntoTask(followUpTarget, notif, analysis);
    if (customer && !task.customerId) {
      task.customerId = customer.id;
    }
    await repository.saveTask(task);
  } else if (!task && analysis.kind !== 'none') {
    const linkedOrder = existingOrders.find((o) => o.sourceNotificationId === notif.id);
    const now = new Date().toISOString();
    const wfStatus: DepositWorkflowStatus = linkedOrder
      ? 'da_tao_don'
      : deriveDepositWorkflowStatus(analysis);
    task = {
      id: createId('TSK'),
      notificationId: notif.id,
      mergedNotificationIds: [notif.id],
      orderId: linkedOrder?.id,
      customerId: customer?.id,
      kind: analysis.kind,
      title: analysis.suggestedActionTitle,
      description: analysis.summary,
      amount: analysis.detectedAmount,
      customerName: analysis.detectedCustomerName,
      phone: analysis.detectedPhone,
      address: analysis.detectedAddress,
      machineHint: analysis.detectedMachine,
      detectedBank: analysis.detectedBank,
      originalContent: notif.content,
      confirmedFields: analysis.confirmedFields,
      unconfirmedFields: analysis.unconfirmedFields,
      workflowStatus: wfStatus,
      sourceCategory: notif.category,
      sourceApp: notif.appName,
      sourceTime: notif.receivedAt,
      status: linkedOrder ? 'done' : 'pending',
      createdAt: now,
      updatedAt: now,
    };
    await repository.saveTask(task);
  }

  const isDepositAlert =
    analysis.kind === 'deposit' ||
    (analysis.kind === 'bank_cashflow' &&
      analysis.cashDirection === 'in' &&
      typeof analysis.detectedAmount === 'number' &&
      analysis.detectedAmount > 0);

  return { analysis, task, customer, isDepositAlert };
}

export async function analyzePendingNotifications(): Promise<{
  newlyAnalyzed: number;
  tasksCreated: number;
}> {
  const notifications = await repository.getNotifications();
  const tasksBefore = await repository.getTasks();
  let newlyAnalyzed = 0;

  for (const notif of notifications) {
    const existingAnalysis = await repository.getAnalysisByNotificationId(notif.id);
    if (existingAnalysis && existingAnalysis.contentHash === notif.contentHash) {
      continue;
    }
    await processIncomingNotification(notif);
    newlyAnalyzed++;
  }

  const tasksAfter = await repository.getTasks();
  return {
    newlyAnalyzed,
    tasksCreated: Math.max(0, tasksAfter.length - tasksBefore.length),
  };
}
