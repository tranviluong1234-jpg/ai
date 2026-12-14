import { floatingAlertManager, ttsManager } from '../bridge/nativeBridge';
import type { AppSettings } from '../../types/domain';

export type ActionStatusState =
  | 'idle'
  | 'loading'
  | 'success'
  | 'failed'
  | 'needs_permission'
  | 'needs_input'
  | 'unsupported_device';

export interface AppErrorLogEntry {
  id: string;
  scope: string;
  rawMessage: string;
  userTitle: string;
  userMessage: string;
  spokenMessage: string;
  status: ActionStatusState;
  occurredAt: string;
}

interface TranslatedError {
  title: string;
  message: string;
  spoken: string;
  status: ActionStatusState;
}

class AppErrorManager {
  private logs: AppErrorLogEntry[] = [];
  private listeners = new Set<() => void>();
  private lastSpokenSignature = '';
  private lastSpokenAt = 0;

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getLogs(): AppErrorLogEntry[] {
    return this.logs;
  }

  clearLogs(): void {
    this.logs = [];
    for (const fn of this.listeners) fn();
  }

  translateError(raw: unknown, fallbackAction = 'thực hiện thao tác'): TranslatedError {
    const rawMsg = raw instanceof Error ? raw.message : String(raw || '');
    const lower = rawMsg.toLowerCase();

    if (
      lower.includes('not-allowed') ||
      lower.includes('permission') ||
      lower.includes('quyền') ||
      lower.includes('denied')
    ) {
      return {
        title: 'Thiếu quyền hệ thống',
        message: rawMsg || `Ứng dụng chưa được cấp quyền cần thiết để ${fallbackAction}. Hãy mở Cài đặt quyền để bật lại.`,
        spoken: `Ứng dụng chưa có quyền cần thiết để ${fallbackAction}. Anh hãy kiểm tra và cấp quyền giúp em.`,
        status: 'needs_permission',
      };
    }

    if (
      lower.includes('network') ||
      lower.includes('failed to fetch') ||
      lower.includes('econnrefused') ||
      lower.includes('enotfound') ||
      lower.includes('offline')
    ) {
      return {
        title: 'Không có kết nối mạng',
        message: 'Không kết nối được tới máy chủ hoặc dịch vụ trực tuyến. Kiểm tra Wi-Fi / 4G rồi thử lại.',
        spoken: 'Hiện không có kết nối mạng ổn định. Anh vui lòng kiểm tra lại kết nối rồi thử lại.',
        status: 'failed',
      };
    }

    if (lower.includes('401') || lower.includes('api_key') || lower.includes('unauthorized')) {
      return {
        title: 'Chưa xác thực API hoặc tài khoản',
        message: 'API Key hoặc phiên đăng nhập không hợp lệ hoặc chưa được cấu hình.',
        spoken: 'Khóa kết nối hoặc phiên đăng nhập chưa hợp lệ. Anh kiểm tra lại trong mục Cài đặt.',
        status: 'needs_input',
      };
    }

    if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota')) {
      return {
        title: 'Quá giới hạn lượt gọi AI',
        message: 'Hệ thống đang chạm giới hạn tạm thời. Đợi khoảng 30 giây hoặc đổi sang nhà cung cấp dự phòng.',
        spoken: 'Dịch vụ đang quá tải tạm thời. Anh vui lòng đợi một lát rồi thử lại.',
        status: 'failed',
      };
    }

    if (lower.includes('timeout') || lower.includes('abort') || lower.includes('quá thời gian')) {
      return {
        title: 'Quá thời gian phản hồi',
        message: `Yêu cầu ${fallbackAction} mất quá nhiều thời gian. Hãy thử lại khi mạng ổn định hơn.`,
        spoken: `Thao tác ${fallbackAction} bị quá thời gian chờ. Anh thử lại giúp em nhé.`,
        status: 'failed',
      };
    }

    if (
      lower.includes('unsupported') ||
      lower.includes('không hỗ trợ') ||
      lower.includes('android đã cài đặt')
    ) {
      return {
        title: 'Cần ứng dụng Android cài đặt',
        message: rawMsg || 'Chức năng này cần chạy trên ứng dụng Android đã cài đặt để kiểm tra đầy đủ.',
        spoken: 'Chức năng này cần chạy trên ứng dụng Android đã cài đặt trên điện thoại.',
        status: 'unsupported_device',
      };
    }

    const cleanMsg = rawMsg.trim() || `Không thể ${fallbackAction}. Vui lòng kiểm tra dữ liệu và thử lại.`;
    return {
      title: `Lỗi khi ${fallbackAction}`,
      message: cleanMsg,
      spoken: cleanMsg.length <= 180 ? cleanMsg : `Đã xảy ra lỗi khi ${fallbackAction}. Anh kiểm tra lại thông tin giúp em.`,
      status: 'failed',
    };
  }

  private pushLog(entry: AppErrorLogEntry): void {
    this.logs = [entry, ...this.logs].slice(0, 60);
    for (const fn of this.listeners) fn();
  }

  private speakSafely(spokenText: string, priority: 'critical' | 'validation', settings?: AppSettings): void {
    const now = Date.now();
    // Deduplicate identical error speech within 4 seconds
    if (spokenText === this.lastSpokenSignature && now - this.lastSpokenAt < 4000) {
      return;
    }
    this.lastSpokenSignature = spokenText;
    this.lastSpokenAt = now;
    ttsManager.enqueue({
      text: spokenText,
      priority,
      rate: settings?.ttsRate ?? 1.0,
      volume: settings?.ttsVolume ?? 0.9,
      voiceId: settings?.ttsVoiceId ?? 'vi-VN-standard-female',
    });
  }

  reportError(
    scope: string,
    raw: unknown,
    options?: {
      fallbackAction?: string;
      settings?: AppSettings;
      speak?: boolean;
      priority?: 'critical' | 'validation';
    }
  ): AppErrorLogEntry {
    const translated = this.translateError(raw, options?.fallbackAction ?? scope);
    const entry: AppErrorLogEntry = {
      id: `ERR-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      scope,
      rawMessage: raw instanceof Error ? raw.message : String(raw || ''),
      userTitle: translated.title,
      userMessage: translated.message,
      spokenMessage: translated.spoken,
      status: translated.status,
      occurredAt: new Date().toISOString(),
    };
    this.pushLog(entry);
    floatingAlertManager.show(entry.userTitle, entry.userMessage, 'warning');
    if (options?.speak !== false) {
      this.speakSafely(entry.spokenMessage, options?.priority ?? 'validation', options?.settings);
    }
    return entry;
  }

  reportValidation(
    scope: string,
    userMessage: string,
    spokenMessage?: string,
    settings?: AppSettings,
    speak = true
  ): AppErrorLogEntry {
    const entry: AppErrorLogEntry = {
      id: `VAL-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      scope,
      rawMessage: userMessage,
      userTitle: 'Kiểm tra thông tin',
      userMessage,
      spokenMessage: spokenMessage || userMessage,
      status: 'needs_input',
      occurredAt: new Date().toISOString(),
    };
    this.pushLog(entry);
    floatingAlertManager.show(entry.userTitle, entry.userMessage, 'warning');
    if (speak) {
      this.speakSafely(entry.spokenMessage, 'validation', settings);
    }
    return entry;
  }

  reportUnsupportedOnPreview(featureName: string, settings?: AppSettings, speak = true): AppErrorLogEntry {
    const message = `${featureName}: Chức năng này cần chạy trên ứng dụng Android đã cài đặt để kiểm tra đầy đủ.`;
    const entry: AppErrorLogEntry = {
      id: `PREV-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      scope: featureName,
      rawMessage: message,
      userTitle: 'Giới hạn Web Preview',
      userMessage: message,
      spokenMessage: message,
      status: 'unsupported_device',
      occurredAt: new Date().toISOString(),
    };
    this.pushLog(entry);
    floatingAlertManager.show(entry.userTitle, message, 'info');
    if (speak) {
      this.speakSafely(message, 'validation', settings);
    }
    return entry;
  }
}

export const appErrorManager = new AppErrorManager();
