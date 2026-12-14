import { repository } from '../db/repository';
import { formatVND, extractMonetaryAmounts } from '../money/viMoneyReader';
import { callAIWithFallback } from './providerManager';
import {
  detectWebViewMode,
  mediaManager,
  toEmbeddableMapsUrl,
  type MediaSearchTrack,
  type WebWorkspaceMode,
} from '../media/mediaManager';
import { openAndroidPermissionSettings, ttsManager } from '../bridge/nativeBridge';
import { buildApiUrl, locateCurrentGpsAddress } from '../location/geoContacts';
import { fetchRealWeatherSnapshot } from '../weather/weatherService';
import type { Order, TabId } from '../../types/domain';

export interface AssistantPendingAction {
  id: string;
  kind: 'create_order_draft' | 'create_quote_draft' | 'create_task_reminder';
  summary: string;
  payload: Record<string, unknown>;
}

export interface AssistantExecutionResult {
  replyText: string;
  intent: string;
  navigateToTab?: TabId;
  openUrlInWebTab?: string;
  openWebMode?: WebWorkspaceMode;
  pendingConfirmation?: AssistantPendingAction;
  actionSummary?: string;
}

function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export async function processAssistantCommand(userText: string): Promise<AssistantExecutionResult> {
  const raw = userText.trim();
  const norm = normalizeSearch(raw);
  const settings = await repository.getSettings();

  // 1. Navigation & Media & Audio Stream Control Intents (local-first, deterministic, zero hallucination)
  if (/(dung doc thong bao|ngung doc thong bao|tat doc thong bao)/i.test(norm)) {
    ttsManager.cancelStream('notification');
    return { replyText: 'Đã dừng đọc thông báo.', intent: 'tts_stop_notifications' };
  }
  if (/(tam dung doc|tam dung noi)/i.test(norm)) {
    ttsManager.pause();
    return { replyText: 'Đã tạm dừng giọng đọc.', intent: 'tts_pause' };
  }
  if (/(tiep tuc doc|doc tiep)/i.test(norm)) {
    ttsManager.resume();
    return { replyText: 'Đang tiếp tục đọc các nội dung chờ.', intent: 'tts_resume' };
  }
  if (/(dung tro ly|im lang|dung noi)/i.test(norm)) {
    ttsManager.stopAll(true);
    return { replyText: 'Đã dừng phát giọng nói.', intent: 'tts_stop_all' };
  }
  if (/(mo tab|chuyen sang|ve tab|trang)\s*(tong quan|doanh thu|bao cao)/i.test(norm)) {
    return { replyText: 'Đã chuyển sang tab Tổng quan kinh doanh.', intent: 'navigate', navigateToTab: 'overview' };
  }
  if (/(mo tab|chuyen sang)\s*(don hang|tao don)/i.test(norm)) {
    return { replyText: 'Đã mở tab Đơn hàng.', intent: 'navigate', navigateToTab: 'orders' };
  }
  if (/(mo tab|chuyen sang)\s*(khach hang)/i.test(norm)) {
    return { replyText: 'Đã mở danh sách Khách hàng.', intent: 'navigate', navigateToTab: 'customers' };
  }
  if (/(mo tab|chuyen sang)\s*(kho hang|kho may)/i.test(norm)) {
    return { replyText: 'Đã mở Kho hàng máy móc.', intent: 'navigate', navigateToTab: 'inventory' };
  }
  if (/(mo tab|chuyen sang)\s*(thong bao|doc thong bao)/i.test(norm)) {
    return { replyText: 'Đã mở tab Đọc thông báo.', intent: 'navigate', navigateToTab: 'notifications' };
  }
  if (/(mo tab|chuyen sang)\s*(lich su|tro ly cong viec|cong viec)/i.test(norm)) {
    return { replyText: 'Đã mở tab Lịch sử thông báo và Trợ lý công việc.', intent: 'navigate', navigateToTab: 'history' };
  }
  if (/(mo tab|chuyen sang)\s*(cai dat)/i.test(norm)) {
    return { replyText: 'Đã mở Cài đặt hệ thống.', intent: 'navigate', navigateToTab: 'settings' };
  }
  if (/(mo bluetooth|cai dat bluetooth)/i.test(norm)) {
    const res = openAndroidPermissionSettings('android.settings.BLUETOOTH_SETTINGS');
    return {
      replyText: res.openedNative
        ? 'Đã mở trang cài đặt Bluetooth hệ thống.'
        : 'Đang ở chế độ Web preview. Mở cài đặt Bluetooth chỉ khả dụng trực tiếp trên thiết bị Android.',
      intent: 'system_settings',
    };
  }
  if (/(nghe nen|phat nen|thu nho trinh phat)/i.test(norm)) {
    const bgRes = mediaManager.enterBackgroundMode();
    return {
      replyText: bgRes.message,
      intent: 'media_background',
    };
  }
  if (/(dung nhac|tam dung nhac|tat nhac|tat video|dung video|dong trinh phat)/i.test(norm)) {
    mediaManager.stopAll();
    return { replyText: 'Đã dừng phát nhạc và đóng trình phát video.', intent: 'media_stop' };
  }

  // Play real Music & Video inside Tab 6 unified player (keeps full video & preserves mode)
  if (/(phat nhac|mo nhac|nghe nhac|phat video|mo video|xem video|xem phim|mo youtube|hat bai|cho nghe)/i.test(norm)) {
    const preferredMode: 'music' | 'video' =
      /(video|xem phim|mo youtube|clip)/i.test(norm) ? 'video' : 'music';
    const query =
      raw
        .replace(/(phát nhạc|mở nhạc|nghe nhạc|phát video|mở video|xem video|xem phim|mở youtube|hát bài|cho nghe)/i, '')
        .trim() || 'nhạc không lời làm việc thư giãn';
    try {
      const searchRes = await fetch(
        buildApiUrl(`/api/media/search?q=${encodeURIComponent(query)}`, settings.serverBaseUrl)
      );
      if (searchRes.ok) {
        const payload = (await searchRes.json()) as { items?: MediaSearchTrack[] };
        const tracks = payload.items ?? [];
        if (tracks.length > 0) {
          mediaManager.playYouTubeTrack(tracks[0], tracks, preferredMode);
          return {
            replyText: `Đang mở ${preferredMode === 'video' ? 'video' : 'nhạc'} "${tracks[0].title}".`,
            intent: 'media_play',
            navigateToTab: 'web',
          };
        }
      }
    } catch {
      // Fallback below
    }

    const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    mediaManager.openWorkspaceMode('browser', {
      webUrl: ytSearchUrl,
      externalUrl: ytSearchUrl,
      queryLabel: query,
    });
    return {
      replyText: `Đang mở tìm kiếm "${query}" trong trình duyệt.`,
      intent: 'media_web',
      navigateToTab: 'web',
      openUrlInWebTab: ytSearchUrl,
      openWebMode: 'browser',
    };
  }

  // GPS Location & Google Maps Lookup
  if (/(vi tri hien tai|dinh vi|toi dang o dau|bat gps)/i.test(norm)) {
    try {
      const gps = await locateCurrentGpsAddress(settings.serverBaseUrl);
      const { embedUrl, externalUrl } = toEmbeddableMapsUrl({ lat: gps.lat, lng: gps.lng, label: gps.address });
      mediaManager.openWorkspaceMode('maps', {
        webUrl: embedUrl,
        externalUrl,
        queryLabel: gps.address,
      });
      return {
        replyText: `Vị trí hiện tại của bạn là: ${gps.address} (tọa độ ${gps.lat.toFixed(4)}, ${gps.lng.toFixed(4)}).`,
        intent: 'gps_locate',
        navigateToTab: 'web',
        openUrlInWebTab: embedUrl,
        openWebMode: 'maps',
      };
    } catch (err: unknown) {
      return {
        replyText: err instanceof Error ? err.message : 'Không lấy được vị trí GPS hiện tại.',
        intent: 'gps_error',
      };
    }
  }

  if (/(tim duong|chi duong|ban do|google map)/i.test(norm)) {
    const place =
      raw.replace(/.*(?:tìm đường|chỉ đường|bản đồ|google map)\s*(?:đến|tới|đi)?/i, '').trim() ||
      'TP Hồ Chí Minh';
    const { embedUrl, externalUrl } = toEmbeddableMapsUrl(place);
    mediaManager.openWorkspaceMode('maps', {
      webUrl: embedUrl,
      externalUrl,
      queryLabel: place,
    });
    return {
      replyText: `Đang mở bản đồ chỉ đường tới ${place}.`,
      intent: 'maps_search',
      navigateToTab: 'web',
      openUrlInWebTab: embedUrl,
      openWebMode: 'maps',
    };
  }

  if (/(xo so|ket qua xo so|bong da|ket qua bong da|google|tim kiem)/i.test(norm)) {
    const query = raw.replace(/^(tìm kiếm|tra cứu|mở google|google)\s*/i, '').trim() || raw;
    const detected = detectWebViewMode(query);
    if (detected === 'products') {
      mediaManager.openWorkspaceMode('products', {
        productSearchQuery: query,
        queryLabel: query,
      });
      return {
        replyText: `Đang mở kết quả sản phẩm cho "${query}".`,
        intent: 'product_search',
        navigateToTab: 'web',
        openWebMode: 'products',
      };
    }
    const searchUrl = `https://www.google.com/search?igu=1&q=${encodeURIComponent(query)}`;
    mediaManager.openWorkspaceMode('browser', {
      webUrl: searchUrl,
      externalUrl: searchUrl,
      queryLabel: query,
    });
    return {
      replyText: `Đang mở kết quả tra cứu "${query}" trên trình duyệt.`,
      intent: 'web_search',
      navigateToTab: 'web',
      openUrlInWebTab: searchUrl,
      openWebMode: 'browser',
    };
  }

  // Load business data once for both weather alerts and business intelligence queries
  const [orders, customers, products, expenses, warranties, notifications] = await Promise.all([
    repository.getOrders(),
    repository.getCustomers(),
    repository.getProducts(),
    repository.getExpenses(),
    repository.getWarranties(),
    repository.getNotifications(),
  ]);

  // Real Weather & Alerts Briefing
  if (/(thoi tiet|du bao thoi tiet|troi mua|doc canh bao)/i.test(norm)) {
    try {
      const snap = await fetchRealWeatherSnapshot(settings, orders, warranties);
      return {
        replyText: snap.spokenBriefing,
        intent: 'weather',
      };
    } catch {
      return {
        replyText: 'Không lấy được dữ liệu dự báo thời tiết thực tế lúc này. Vui lòng kiểm tra kết nối mạng.',
        intent: 'weather_error',
      };
    }
  }

  if (/(doanh thu|loi nhuan|lai lo|chi phi|cong no|tong quan)/i.test(norm)) {
    const activeOrders = orders.filter((o) => !o.isQuote && o.status !== 'cancelled');
    const revenue = activeOrders.reduce((s, o) => s + o.totalAmount, 0);
    const profit = activeOrders.reduce((s, o) => s + o.profit, 0);
    const debt = activeOrders.reduce((s, o) => s + o.debtAmount, 0);
    const totalExpense = expenses.reduce((s, e) => s + e.amount, 0);
    const unpaidCount = activeOrders.filter((o) => o.debtAmount > 0).length;

    return {
      replyText: `Báo cáo thực tế từ SQLite: Có ${activeOrders.length} đơn hàng. Tổng doanh thu ${formatVND(
        revenue
      )}, tổng lợi nhuận gộp sau chi phí đơn là ${formatVND(profit)}, chi phí vận hành riêng ${formatVND(
        totalExpense
      )}. Công nợ khách còn thiếu ${formatVND(debt)} (${unpaidCount} đơn chưa thanh toán đủ).`,
      intent: 'query_finance',
    };
  }

  if (/(bao hanh|het bao hanh|cham soc khach|bao duong)/i.test(norm)) {
    const now = new Date();
    const soon = warranties.filter((w) => {
      const end = new Date(w.endDate);
      const diffDays = (end.getTime() - now.getTime()) / 86_400_000;
      return diffDays >= -7 && diffDays <= 30;
    });
    if (soon.length === 0) {
      return {
        replyText: `Hiện có ${warranties.length} phiếu bảo hành trong hệ thống và không có máy nào sắp hết hạn trong 30 ngày tới.`,
        intent: 'query_warranty',
      };
    }
    const listText = soon
      .slice(0, 5)
      .map((w) => `${w.customerName} (${w.machineName} · hết hạn ${w.endDate})`)
      .join('; ');
    return {
      replyText: `Có ${soon.length} lịch bảo hành cần chú ý: ${listText}.`,
      intent: 'query_warranty',
    };
  }

  if (/(doc thong bao|thong bao moi|co thong bao nao)/i.test(norm)) {
    if (notifications.length === 0) {
      return { replyText: 'Hiện chưa có thông báo nào được lưu trong lịch sử.', intent: 'read_notifications' };
    }
    const latest = notifications.slice(0, 3);
    const text = latest
      .map((n) => `${n.appName}${n.sender ? ' từ ' + n.sender : ''}: ${n.content}`)
      .join('. ');
    return {
      replyText: `3 thông báo gần nhất: ${text}`,
      intent: 'read_notifications',
    };
  }

  if (/(tim may|kho hang|ton kho|con may|may nao)/i.test(norm)) {
    const inStock = products.filter((p) => p.status === 'in_stock');
    const keyword = norm
      .replace(/(tim may|kiem tra kho|kho hang|ton kho|con may|may nao|gia bao nhieu)/g, '')
      .trim();
    if (keyword.length >= 2) {
      const matched = products.filter((p) =>
        normalizeSearch(`${p.name} ${p.brand} ${p.model} ${p.machineCode}`).includes(keyword)
      );
      if (matched.length === 0) {
        return {
          replyText: `Không tìm thấy máy nào khớp với từ khóa "${keyword}" trong kho (${inStock.length} máy đang còn hàng).`,
          intent: 'query_inventory',
        };
      }
      const summary = matched
        .slice(0, 4)
        .map(
          (m) =>
            `${m.name} (${m.model}, mã ${m.machineCode}, giá bán ${formatVND(m.sellPrice)}, trạng thái ${
              m.status === 'in_stock' ? 'Còn hàng' : m.status === 'sold' ? 'Đã bán' : 'Đang sửa'
            })`
        )
        .join('; ');
      return { replyText: `Tìm thấy ${matched.length} máy phù hợp: ${summary}.`, intent: 'query_inventory' };
    }
    return {
      replyText: `Kho hiện có tổng ${products.length} máy, trong đó ${inStock.length} máy còn hàng sẵn sàng giao.`,
      intent: 'query_inventory',
    };
  }

  if (/(don hang|tra cuu don|don chua giao)/i.test(norm)) {
    const pending = orders.filter((o) => !o.isQuote && o.status === 'pending_delivery');
    if (orders.length === 0) {
      return { replyText: 'Hiện chưa có đơn hàng nào trong cơ sở dữ liệu.', intent: 'query_orders' };
    }
    return {
      replyText: `Tổng cộng có ${orders.filter((o) => !o.isQuote).length} đơn hàng và ${
        orders.filter((o) => o.isQuote).length
      } báo giá. Hiện có ${pending.length} đơn đang chờ giao.`,
      intent: 'query_orders',
    };
  }

  if (/(khach hang|tim khach)/i.test(norm)) {
    return {
      replyText: `Hệ thống đang lưu ${customers.length} khách hàng. Bạn có thể xem chi tiết và gộp số trùng tại tab Khách hàng.`,
      intent: 'query_customers',
    };
  }

  // 3. Action requiring explicit user confirmation
  if (/(tao don|dat don|len don|tao bao gia)/i.test(norm)) {
    const isQuote = /bao gia/.test(norm);
    const amounts = extractMonetaryAmounts(raw);
    const suggestedPrice = amounts[0]?.numericValue ?? 0;

    return {
      replyText: `Tôi đã chuẩn bị nháp ${isQuote ? 'báo giá' : 'đơn hàng'} từ lệnh "${raw}". Vui lòng nhấn nút Xác nhận bên dưới để lưu hoặc mở biểu mẫu chỉnh sửa.`,
      intent: isQuote ? 'confirm_quote' : 'confirm_order',
      pendingConfirmation: {
        id: `ACT-${Date.now()}`,
        kind: isQuote ? 'create_quote_draft' : 'create_order_draft',
        summary: `${isQuote ? 'Tạo báo giá' : 'Tạo đơn hàng nháp'} (${
          suggestedPrice > 0 ? formatVND(suggestedPrice) : 'cần điền giá'
        })`,
        payload: {
          rawText: raw,
          isQuote,
          suggestedPrice,
        },
      },
    };
  }

  if (/(nhac nho|tao lich nhac|hen lich)/i.test(norm)) {
    return {
      replyText: `Bạn muốn lưu nhắc nhở: "${raw}" vào Trợ lý công việc? Vui lòng xác nhận bên dưới.`,
      intent: 'confirm_reminder',
      pendingConfirmation: {
        id: `REM-${Date.now()}`,
        kind: 'create_task_reminder',
        summary: `Lưu nhắc nhở: ${raw}`,
        payload: { title: raw },
      },
    };
  }

  // 4. Natural Gemini AI conversation
  const historyRows = await repository.getConversations();
  const chatHistory = historyRows
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-6)
    .map((m) => ({
      role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      text: m.text,
    }));

  const aggregateContext = [
    `Bạn là Trợ lý AI thông minh Vĩ Lương Business (chuyên máy móc ngành giày da, ba lô, túi xách).`,
    `Trò chuyện tự nhiên, thân thiện và súc tích bằng tiếng Việt giống Gemini.`,
    `Thống kê thực tế cửa hàng: ${orders.filter((o) => !o.isQuote).length} đơn hàng, ${products.filter((p) => p.status === 'in_stock').length} máy tồn kho, ${customers.length} khách hàng.`,
    `Không tự bịa số liệu hay thông tin khách hàng.`,
  ].join(' ');

  const aiResult = await callAIWithFallback({
    prompt: raw,
    systemInstruction: aggregateContext,
    history: chatHistory,
    providers: settings.aiProviders,
    serverBaseUrl: settings.serverBaseUrl,
  });

  if (aiResult.ok && aiResult.text) {
    return {
      replyText: aiResult.text,
      intent: 'ai_chat',
      actionSummary: `Phản hồi từ ${aiResult.model}`,
    };
  }

  return {
    replyText: `Chưa thể kết nối AI (${aiResult.error?.message || 'lỗi mạng'}). Các chức năng tra cứu nội bộ đơn hàng, kho, công nợ và đọc thông báo vẫn hoạt động bình thường offline.`,
    intent: 'ai_error',
  };
}

export async function executeConfirmedAction(action: AssistantPendingAction): Promise<Order | string> {
  if (action.kind === 'create_task_reminder') {
    const now = new Date().toISOString();
    await repository.saveTask({
      id: `TSK-${Date.now()}`,
      kind: 'care_reminder',
      title: String(action.payload.title || 'Nhắc nhở công việc'),
      description: 'Tạo từ Trợ lý AI sau khi người dùng xác nhận.',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    return 'Đã lưu nhắc nhở vào Trợ lý công việc.';
  }

  const isQuote = action.kind === 'create_quote_draft';
  const price = Number(action.payload.suggestedPrice || 0);
  const rawText = String(action.payload.rawText || '');

  const order = await repository.saveOrder({
    isQuote,
    customerId: '',
    customerName: 'Khách từ Trợ lý AI',
    customerPhone: '',
    customerAddress: '',
    items: [
      {
        id: `ITM-${Date.now()}`,
        name: rawText.slice(0, 60) || 'Máy ngành giày da / túi xách',
        quantity: 1,
        costPrice: 0,
        unitPrice: price,
      },
    ],
    mediaAttachments: [],
    shippingFee: 0,
    otherCosts: 0,
    depositAmount: 0,
    paidAmount: 0,
    paymentMethod: 'transfer',
    warrantyMonths: 12,
    deliveryDate: new Date().toISOString().slice(0, 10),
    orderDate: new Date().toISOString().slice(0, 10),
    status: isQuote ? 'quote' : 'pending_delivery',
    notes: `Tạo từ lệnh thoại: ${rawText}`,
  });

  return order;
}
