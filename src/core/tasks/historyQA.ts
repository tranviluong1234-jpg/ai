import { repository } from '../db/repository';
import { extractMonetaryAmounts, formatVND } from '../money/viMoneyReader';
import type { NotificationHistory } from '../../types/domain';

export interface HistoryQAResponse {
  answer: string;
  matchedNotifications: NotificationHistory[];
  disambiguationNames?: string[];
  usedExternalAI: boolean;
}

function normalizeVn(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export async function queryNotificationHistoryByText(
  question: string,
  selectedPersonFilter?: string
): Promise<HistoryQAResponse> {
  const q = question.trim();
  if (!q) {
    return {
      answer: 'Vui lòng nhập câu hỏi cần tra cứu trong lịch sử thông báo.',
      matchedNotifications: [],
      usedExternalAI: false,
    };
  }

  const norm = normalizeVn(q);
  const [notifications, analyses, orders, tasks] = await Promise.all([
    repository.getNotifications(),
    repository.getAnalyses(),
    repository.getOrders(),
    repository.getTasks(),
  ]);

  if (notifications.length === 0) {
    return {
      answer: 'Không tìm thấy dữ liệu vì lịch sử thông báo hiện đang trống.',
      matchedNotifications: [],
      usedExternalAI: false,
    };
  }

  const now = new Date();
  const todayPrefix = now.toISOString().slice(0, 10);
  const yesterdayDate = new Date(now.getTime() - 86_400_000);
  const yesterdayPrefix = yesterdayDate.toISOString().slice(0, 10);
  const monthPrefix = now.toISOString().slice(0, 7);

  let timeScope = notifications;
  let timeLabel = 'toàn bộ lịch sử';
  if (/hom nay/.test(norm)) {
    timeScope = notifications.filter((n) => n.receivedAt.startsWith(todayPrefix));
    timeLabel = 'hôm nay';
  } else if (/hom qua/.test(norm)) {
    timeScope = notifications.filter((n) => n.receivedAt.startsWith(yesterdayPrefix));
    timeLabel = 'hôm qua';
  } else if (/thang nay/.test(norm)) {
    timeScope = notifications.filter((n) => n.receivedAt.startsWith(monthPrefix));
    timeLabel = 'tháng này';
  }

  // Check if user asks about a specific person or same-name disambiguation
  const personMatch = q.match(/(?:anh|chi|chú|cô|bạn|khách)\s+([A-ZÀ-Ỹa-zà-ỹ0-9]+)/i);
  const targetPerson = selectedPersonFilter || (personMatch ? personMatch[0].trim() : '');

  if (targetPerson && !selectedPersonFilter) {
    const pNorm = normalizeVn(targetPerson);
    const matchingSenders = Array.from(
      new Set(
        timeScope
          .map((n) => n.sender?.trim())
          .filter((s): s is string => Boolean(s) && normalizeVn(s).includes(pNorm))
      )
    );
    if (matchingSenders.length > 1) {
      return {
        answer: `Tìm thấy ${matchingSenders.length} người có tên khớp "${targetPerson}". Vui lòng chọn đúng người bên dưới để xem chính xác:`,
        matchedNotifications: [],
        disambiguationNames: matchingSenders,
        usedExternalAI: false,
      };
    }
  }

  // Filter by specific selected person if disambiguated
  if (selectedPersonFilter) {
    const selNorm = normalizeVn(selectedPersonFilter);
    timeScope = timeScope.filter((n) =>
      normalizeVn(`${n.sender} ${n.content}`).includes(selNorm)
    );
  }

  // Query 1: Unconfirmed deposit orders ("đơn hàng nào chưa xác nhận tiền cọc" / "chưa tạo đơn")
  if (/(chua xac nhan tien coc|chua tao don|coc chua)/.test(norm)) {
    const unconfirmedTasks = tasks.filter(
      (t) => t.kind === 'deposit' && t.status === 'pending' && !t.orderId
    );
    if (unconfirmedTasks.length === 0) {
      return {
        answer: 'Không tìm thấy thông báo tiền cọc nào đang chờ xác nhận tạo đơn.',
        matchedNotifications: [],
        usedExternalAI: false,
      };
    }
    const matchedIds = new Set(unconfirmedTasks.map((t) => t.notificationId).filter(Boolean));
    const matched = notifications.filter((n) => matchedIds.has(n.id));
    const lines = unconfirmedTasks.map(
      (t) =>
        `• ${t.customerName || 'Chưa rõ khách'}: ${t.amount ? formatVND(t.amount) : 'Chưa rõ số tiền'} (Nguồn: ${
          t.sourceApp || 'Thông báo'
        } lúc ${new Date(t.sourceTime || t.createdAt).toLocaleString('vi-VN')})`
    );
    return {
      answer: `Tìm thấy ${unconfirmedTasks.length} khoản cọc chưa xác nhận tạo đơn:\n${lines.join('\n')}`,
      matchedNotifications: matched,
      usedExternalAI: false,
    };
  }

  // Query 2: Potential leads unanswered ("khách nào hỏi mua máy chưa trả lời")
  if (/(hoi mua may|khach tiem nang|chua tra loi)/.test(norm)) {
    const leadIds = new Set(
      analyses
        .filter((a) => a.kind === 'potential_lead')
        .map((a) => a.notificationId)
    );
    const matched = timeScope.filter((n) => leadIds.has(n.id));
    if (matched.length === 0) {
      return {
        answer: `Không tìm thấy thông báo khách hỏi mua máy nào trong ${timeLabel}.`,
        matchedNotifications: [],
        usedExternalAI: false,
      };
    }
    const lines = matched.slice(0, 8).map(
      (n) =>
        `• ${n.sender || n.appName} (${n.appName} · ${new Date(n.receivedAt).toLocaleString('vi-VN')}): "${n.content}"`
    );
    return {
      answer: `Tìm thấy ${matched.length} thông báo hỏi mua máy trong ${timeLabel}:\n${lines.join('\n')}`,
      matchedNotifications: matched,
      usedExternalAI: false,
    };
  }

  // Query 3: Specific amount search (e.g., "tìm thông báo chuyển khoản 5 triệu")
  const askedAmounts = extractMonetaryAmounts(q);
  if (askedAmounts.length > 0 && /(chuyen khoan|coc|tim|khoan tien|bao nhieu)/.test(norm)) {
    const targetAmt = askedAmounts[0].numericValue;
    const matched = timeScope.filter((n) => {
      const found = extractMonetaryAmounts(`${n.title} ${n.content}`);
      return found.some((a) => a.numericValue === targetAmt);
    });
    if (matched.length === 0) {
      return {
        answer: `Không tìm thấy thông báo nào có số tiền ${formatVND(targetAmt)} trong ${timeLabel}.`,
        matchedNotifications: [],
        usedExternalAI: false,
      };
    }
    const lines = matched.slice(0, 8).map(
      (n) =>
        `• [${n.appName}] ${n.sender ? n.sender + ' - ' : ''}${new Date(n.receivedAt).toLocaleString('vi-VN')}: ${n.content}`
    );
    return {
      answer: `Tìm thấy ${matched.length} thông báo khớp số tiền ${formatVND(targetAmt)} (${timeLabel}):\n${lines.join('\n')}`,
      matchedNotifications: matched,
      usedExternalAI: false,
    };
  }

  // Query 4: Transfers / deposits in period or by person
  if (/(chuyen tien|tien coc|khoan tien|da chuyen|ai chuyen)/.test(norm)) {
    const analysisMap = new Map(analyses.map((a) => [a.notificationId, a]));
    const matched = timeScope.filter((n) => {
      const a = analysisMap.get(n.id);
      const isMoney =
        a?.kind === 'deposit' ||
        (a?.kind === 'bank_cashflow' && a.cashDirection === 'in') ||
        /(chuyen|coc|ck|\+)/.test(normalizeVn(n.content));
      if (!isMoney) return false;
      if (targetPerson) {
        return normalizeVn(`${n.sender} ${n.content}`).includes(normalizeVn(targetPerson));
      }
      return true;
    });

    if (matched.length === 0) {
      return {
        answer: `Không tìm thấy thông báo chuyển tiền hay đặt cọc nào${
          targetPerson ? ` liên quan đến "${targetPerson}"` : ''
        } trong ${timeLabel}.`,
        matchedNotifications: [],
        usedExternalAI: false,
      };
    }

    let knownTotal = 0;
    const lines = matched.slice(0, 10).map((n) => {
      const amounts = extractMonetaryAmounts(`${n.title} ${n.content}`);
      const amt = amounts[0]?.numericValue;
      if (amt) knownTotal += amt;
      const linkedOrder = orders.find((o) => o.sourceNotificationId === n.id);
      return `• ${n.sender || n.appName} (${n.appName} · ${new Date(n.receivedAt).toLocaleString('vi-VN')}): ${
        amt ? formatVND(amt) : 'Chưa nhận diện rõ số tiền'
      }${linkedOrder ? ` [Đã tạo đơn ${linkedOrder.orderCode}]` : ''} — "${n.content}"`;
    });

    return {
      answer: `Tìm thấy ${matched.length} thông báo tiền vào/cọc trong ${timeLabel}${
        knownTotal > 0 ? ` (tổng các khoản đọc được trên thông báo: ${formatVND(knownTotal)}, không tự suy đoán nếu chưa đối chiếu)` : ''
      }:\n${lines.join('\n')}`,
      matchedNotifications: matched,
      usedExternalAI: false,
    };
  }

  // Query 5: Delivery / repair schedules ("ai hẹn giao máy")
  if (/(hen giao|giao may|hen sua|bao hanh)/.test(norm)) {
    const matched = timeScope.filter((n) =>
      /(giao may|hen giao|sua may|bao hanh|bao duong)/.test(normalizeVn(n.content))
    );
    if (matched.length === 0) {
      return {
        answer: `Không tìm thấy thông báo hẹn giao máy hoặc sửa chữa nào trong ${timeLabel}.`,
        matchedNotifications: [],
        usedExternalAI: false,
      };
    }
    const lines = matched.slice(0, 8).map(
      (n) => `• ${n.sender || n.appName} (${n.appName} · ${new Date(n.receivedAt).toLocaleString('vi-VN')}): "${n.content}"`
    );
    return {
      answer: `Tìm thấy ${matched.length} thông báo liên quan lịch giao/sửa máy trong ${timeLabel}:\n${lines.join('\n')}`,
      matchedNotifications: matched,
      usedExternalAI: false,
    };
  }

  // General keyword search across local notification history
  const stopWords = new Set(['tim', 'thong', 'bao', 'co', 'nao', 'khong', 'trong', 'thang', 'nay', 'hom', 'qua', 'ai', 'cho', 'toi', 'la', 'gi']);
  const tokens = norm
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  const matched =
    tokens.length === 0
      ? timeScope.slice(0, 8)
      : timeScope.filter((n) => {
          const hay = normalizeVn(`${n.appName} ${n.sender} ${n.title} ${n.content}`);
          return tokens.every((t) => hay.includes(t));
        });

  if (matched.length === 0) {
    return {
      answer: `Không tìm thấy thông báo nào khớp với "${q}" trong ${timeLabel}.`,
      matchedNotifications: [],
      usedExternalAI: false,
    };
  }

  const lines = matched.slice(0, 8).map(
    (n) => `• [${n.appName}] ${n.sender ? n.sender + ' · ' : ''}${new Date(n.receivedAt).toLocaleString('vi-VN')}: "${n.content}"`
  );
  return {
    answer: `Tìm thấy ${matched.length} thông báo phù hợp trong dữ liệu nội bộ (${timeLabel}):\n${lines.join('\n')}`,
    matchedNotifications: matched,
    usedExternalAI: false,
  };
}
