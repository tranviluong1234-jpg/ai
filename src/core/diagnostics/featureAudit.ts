export type ParitySupportStatus = 'preview_supported' | 'apk_only' | 'hybrid';

export interface FeatureAuditItem {
  id: string;
  feature: string;
  tab: string;
  previewStatus: ParitySupportStatus;
  apkStatus: 'supported' | 'needs_runtime_permission';
  mechanism: string;
  storageOrService: string;
}

export const PREVIEW_APK_FEATURE_MATRIX: FeatureAuditItem[] = [
  {
    id: 'ai_chat',
    feature: 'Trợ lý AI trò chuyện thông minh',
    tab: 'Trợ lý AI',
    previewStatus: 'preview_supported',
    apkStatus: 'supported',
    mechanism: 'Server proxy /api/ai/chat (Gemini) + fallback nhà cung cấp dự phòng',
    storageOrService: 'SQLite assistant_conversations',
  },
  {
    id: 'voice_mic',
    feature: 'Nhận giọng nói (Micro)',
    tab: 'Trợ lý AI / Kho',
    previewStatus: 'hybrid',
    apkStatus: 'needs_runtime_permission',
    mechanism: 'Web Speech API trên trình duyệt hỗ trợ; kiểm tra thực tế không báo ảo trên thiết bị không hỗ trợ',
    storageOrService: 'RECORD_AUDIO',
  },
  {
    id: 'tts_single_queue',
    feature: 'Đọc giọng nói TTS tiếng Việt (1 hàng đợi)',
    tab: 'Toàn ứng dụng',
    previewStatus: 'preview_supported',
    apkStatus: 'supported',
    mechanism: 'Preview: Web Speech (vi-VN) + dự phòng /api/tts Google Translate Audio · APK: chỉ dùng duy nhất NativeTtsEngine',
    storageOrService: 'TTS AudioFocus + Anti-Collision',
  },
  {
    id: 'bg_wakeword',
    feature: 'Nghe từ khóa đánh thức chạy nền',
    tab: 'Trợ lý AI / Cài đặt',
    previewStatus: 'apk_only',
    apkStatus: 'needs_runtime_permission',
    mechanism: 'AssistantForegroundService + Notification Listener',
    storageOrService: 'FOREGROUND_SERVICE_MICROPHONE',
  },
  {
    id: 'notif_listener',
    feature: 'Đọc thông báo ngân hàng/Zalo/SMS tự động',
    tab: 'Đọc TB / Lịch sử',
    previewStatus: 'hybrid',
    apkStatus: 'needs_runtime_permission',
    mechanism: 'APK nhận sự kiện hệ thống thực; Preview cho phép gửi mẫu kiểm thử luồng lọc/đọc/lưu',
    storageOrService: 'ViLuongNotificationListenerService + SQLite',
  },
  {
    id: 'orders_quotes',
    feature: 'Tạo đơn hàng, báo giá, thu tiền, chi phí, kho máy',
    tab: 'Tổng quan / Đơn hàng / Kho',
    previewStatus: 'preview_supported',
    apkStatus: 'supported',
    mechanism: 'SQLite WASM + IndexedDB + Kiểm tra SĐT/giá bán/cọc/thanh toán sau khi rời ô',
    storageOrService: 'SQLite nội bộ',
  },
  {
    id: 'gmap_suggest',
    feature: 'Gợi ý địa chỉ khi gõ & định vị GPS',
    tab: 'Đơn hàng / Khách hàng',
    previewStatus: 'preview_supported',
    apkStatus: 'needs_runtime_permission',
    mechanism: 'Proxy /api/places/suggest & /api/geocode + Geolocation GPS + liên kết Google Maps',
    storageOrService: 'ACCESS_FINE_LOCATION',
  },
  {
    id: 'invoice_export',
    feature: 'Xuất hóa đơn PDF / JPG / Excel / Chia sẻ Zalo',
    tab: 'Đơn hàng / Tổng quan',
    previewStatus: 'preview_supported',
    apkStatus: 'supported',
    mechanism: 'html2canvas + jsPDF + XLSX + Web Share / Zalo URL',
    storageOrService: 'Tải file / Share sheet',
  },
  {
    id: 'bt_escpos',
    feature: 'In nhiệt Bluetooth ESC/POS',
    tab: 'Đơn hàng',
    previewStatus: 'apk_only',
    apkStatus: 'needs_runtime_permission',
    mechanism: 'ViLuongBridge.printBluetoothReceipt (Android SPP) + Web Bluetooth nếu trình duyệt hỗ trợ',
    storageOrService: 'BLUETOOTH_CONNECT / SCAN',
  },
  {
    id: 'native_contacts',
    feature: 'Danh bạ điện thoại hệ thống',
    tab: 'Đơn hàng / Khách hàng',
    previewStatus: 'hybrid',
    apkStatus: 'needs_runtime_permission',
    mechanism: 'ViLuongBridge.pickContact trên APK · Danh bạ CRM SQLite fallback trên Preview',
    storageOrService: 'READ_CONTACTS',
  },
  {
    id: 'android_perms',
    feature: 'Cấp quyền hệ thống Android',
    tab: 'Cài đặt',
    previewStatus: 'apk_only',
    apkStatus: 'supported',
    mechanism: 'ViLuongBridge.openSystemSettings & requestRuntimePermissions',
    storageOrService: 'MainActivity Java Bridge',
  },
  {
    id: 'google_drive',
    feature: 'Đăng nhập Google & Sao lưu Drive / Calendar',
    tab: 'Cài đặt / Web / Khách',
    previewStatus: 'preview_supported',
    apkStatus: 'supported',
    mechanism: 'Google Identity OAuth2 + Drive API v3 + Calendar Events API',
    storageOrService: 'Google Drive File / Calendar',
  },
];
