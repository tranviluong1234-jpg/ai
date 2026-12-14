import { mediaManager } from '../media/mediaManager';
import {
  AudioSpeechCoordinator,
  splitTextForWebTts,
  type CoordinatorQueueItem,
  type CoordinatorStatusSnapshot,
  type SpeechPriority,
  type SpeechQueueRequest,
  type TtsEngineKind,
} from './ttsCoordinator';
import type { DepositWorkflowStatus, NotificationCategory } from '../../types/domain';

export type { SpeechPriority, CoordinatorStatusSnapshot, TtsEngineKind };

export function selectPreviewOrApkTtsStrategy(opts: {
  hasNativeBridge: boolean;
  hasSpeechSynthesis: boolean;
  voices: Array<{ lang?: string }>;
  webSpeechPreviouslyFailed?: boolean;
}): Exclude<TtsEngineKind, null> {
  if (opts.hasNativeBridge) return 'native-android';
  if (
    opts.hasSpeechSynthesis &&
    !opts.webSpeechPreviouslyFailed &&
    opts.voices.some((v) => String(v.lang || '').toLowerCase().startsWith('vi'))
  ) {
    return 'web-speech';
  }
  return 'web-audio-tts';
}

export interface VoicePreset {
  id: string;
  label: string;
  lang: string;
  pitch: number;
  rateMultiplier: number;
  gender: 'female' | 'male';
}

export const VOICE_PRESETS: VoicePreset[] = [
  { id: 'vi-VN-standard-female', label: 'Nữ miền Nam · Chuẩn rõ ràng', lang: 'vi-VN', pitch: 1.05, rateMultiplier: 1.0, gender: 'female' },
  { id: 'vi-VN-north-female', label: 'Nữ miền Bắc · Chuyên nghiệp', lang: 'vi-VN', pitch: 1.12, rateMultiplier: 0.98, gender: 'female' },
  { id: 'vi-VN-warm-male', label: 'Nam trầm ấm · Quản lý', lang: 'vi-VN', pitch: 0.85, rateMultiplier: 0.95, gender: 'male' },
  { id: 'vi-VN-chau-tinh-tri', label: 'Nam hài hước · Phong cách Châu Tinh Trì', lang: 'vi-VN', pitch: 1.18, rateMultiplier: 1.16, gender: 'male' },
];

export interface AndroidPermissionStatus {
  key: string;
  label: string;
  description: string;
  status: 'granted' | 'denied' | 'prompt' | 'android_only';
  settingsAction: string;
}

export interface DepositFloatingAlertData {
  notificationId: string;
  taskId?: string;
  customerName?: string;
  phone?: string;
  address?: string;
  amount?: number;
  bankName?: string;
  machineHint?: string;
  sourceApp: string;
  sourceCategory: NotificationCategory;
  receivedAt: string;
  originalContent: string;
  workflowStatus?: DepositWorkflowStatus;
  confirmedFields: string[];
  unconfirmedFields: string[];
}

export interface FloatingAlert {
  id: string;
  title: string;
  body: string;
  kind: 'info' | 'warning' | 'weather' | 'task' | 'deposit';
  createdAt: number;
  minimized?: boolean;
  persistent?: boolean;
  depositData?: DepositFloatingAlertData;
}

import {
  detectRuntimeEnvironment,
  getNativeBridge,
  isCapacitorAndroid,
  isNativeAndroidApk,
  isPreviewEnvironment,
  withSafeTimeout,
  type RuntimeEnvironmentKind,
  type ViLuongNativeBridge,
} from './runtimeEnv';

export {
  detectRuntimeEnvironment,
  getNativeBridge,
  isCapacitorAndroid,
  isNativeAndroidApk,
  isPreviewEnvironment,
  type RuntimeEnvironmentKind,
  type ViLuongNativeBridge,
};

class UnifiedTtsManager {
  private readonly coordinator: AudioSpeechCoordinator;
  private nativeEventCleanup: (() => void) | null = null;
  private activeTimer: number | null = null;
  private activeAudioEl: HTMLAudioElement | null = null;
  private activeAudioObjUrl: string | null = null;
  private activeAudioAbort: AbortController | null = null;
  private webSpeechPreviouslyFailed = false;
  private currentEngine: TtsEngineKind = null;

  constructor() {
    this.coordinator = new AudioSpeechCoordinator(
      {
        speak: (item, onDone, onError) => {
          void this.dispatchUtterance(item, onDone, onError);
        },
        stop: () => this.stopNativeAndWebEngines(),
        scheduleTimer: (fn, ms) => window.setTimeout(fn, ms),
        clearTimer: (id) => window.clearTimeout(id),
        now: () => Date.now(),
        onBecameActive: () => mediaManager.pauseForTts(),
        onBecameIdle: () => mediaManager.resumeAfterTts(),
      },
      320
    );
  }

  getActiveEngine(): TtsEngineKind {
    return this.currentEngine;
  }

  private hasNativeBridgeTts(): boolean {
    const bridge = getNativeBridge();
    return Boolean(bridge && (bridge.speakWithId || bridge.speak));
  }

  private cleanupActiveAudio(): void {
    if (this.activeAudioAbort) {
      this.activeAudioAbort.abort();
      this.activeAudioAbort = null;
    }
    if (this.activeAudioEl) {
      try {
        this.activeAudioEl.onended = null;
        this.activeAudioEl.onerror = null;
        this.activeAudioEl.pause();
        this.activeAudioEl.removeAttribute('src');
        this.activeAudioEl.load();
      } catch {
        // ignore audio reset failures
      }
      this.activeAudioEl = null;
    }
    if (this.activeAudioObjUrl) {
      try {
        URL.revokeObjectURL(this.activeAudioObjUrl);
      } catch {
        // ignore
      }
      this.activeAudioObjUrl = null;
    }
  }

  private clearActiveTrackers(): void {
    if (this.activeTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.nativeEventCleanup) {
      this.nativeEventCleanup();
      this.nativeEventCleanup = null;
    }
    this.cleanupActiveAudio();
  }

  private stopNativeAndWebEngines(): void {
    this.clearActiveTrackers();
    this.currentEngine = null;
    if (typeof window === 'undefined') return;
    if (this.hasNativeBridgeTts()) {
      try {
        getNativeBridge()?.stopSpeak?.();
      } catch {
        // ignore
      }
      return;
    }
    try {
      if ('speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore blocked speechSynthesis in restricted iframe
    }
  }

  private async waitForWebSpeechVoices(timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    try {
      const synth = window.speechSynthesis;
      if (!synth) return [];
      const existing = synth.getVoices();
      if (existing.length > 0) return existing;

      return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          try {
            synth.removeEventListener?.('voiceschanged', onChanged);
          } catch {
            // ignore
          }
          try {
            resolve(synth.getVoices());
          } catch {
            resolve([]);
          }
        };
        const onChanged = () => finish();
        const timer = window.setTimeout(finish, timeoutMs);
        try {
          synth.addEventListener?.('voiceschanged', onChanged);
        } catch {
          finish();
        }
      });
    } catch {
      return [];
    }
  }

  private async playPreviewAudioChunk(
    chunkText: string,
    rate: number,
    volume: number,
    signal: AbortSignal
  ): Promise<void> {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');

    const safeVol = Math.min(1, Math.max(0, volume));
    const safeRate = Math.min(1.55, Math.max(0.75, rate));
    const directUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
      chunkText
    )}&tl=vi&client=tw-ob`;
    const proxyUrl = `/api/tts?q=${encodeURIComponent(chunkText)}&tl=vi`;

    let audioSrc: string | null = null;
    let ownsObjectUrl = false;

    const fetchTimeout = new AbortController();
    const onOuterAbort = () => fetchTimeout.abort();
    signal.addEventListener('abort', onOuterAbort, { once: true });
    const fetchTimer = window.setTimeout(() => fetchTimeout.abort(), 8_000);

    try {
      const res = await fetch(proxyUrl, { signal: fetchTimeout.signal });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('audio')) {
        const blob = await res.blob();
        if (blob.size > 0) {
          audioSrc = URL.createObjectURL(blob);
          ownsObjectUrl = true;
        }
      }
    } catch (err: unknown) {
      if (signal.aborted) throw err;
    } finally {
      window.clearTimeout(fetchTimer);
      signal.removeEventListener('abort', onOuterAbort);
    }

    if (!audioSrc) {
      audioSrc = directUrl;
    }
    if (signal.aborted) {
      if (ownsObjectUrl) URL.revokeObjectURL(audioSrc);
      throw new DOMException('Aborted', 'AbortError');
    }

    await new Promise<void>((resolve, reject) => {
      const audio = new Audio(audioSrc!);
      audio.volume = safeVol;
      audio.playbackRate = safeRate;
      this.activeAudioEl = audio;
      this.activeAudioObjUrl = ownsObjectUrl ? audioSrc : null;

      let settled = false;
      const cleanup = () => {
        window.clearTimeout(chunkTimer);
        signal.removeEventListener('abort', handleAbort);
        audio.onended = null;
        audio.onerror = null;
        if (this.activeAudioEl === audio) {
          this.activeAudioEl = null;
        }
        if (ownsObjectUrl && audioSrc) {
          try {
            URL.revokeObjectURL(audioSrc);
          } catch {
            // ignore
          }
          if (this.activeAudioObjUrl === audioSrc) {
            this.activeAudioObjUrl = null;
          }
        }
      };

      const finishOk = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };

      const finishErr = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err || 'Audio playback failed')));
      };

      const handleAbort = () => {
        try {
          audio.pause();
        } catch {
          // ignore
        }
        finishErr(new DOMException('Aborted', 'AbortError'));
      };

      signal.addEventListener('abort', handleAbort, { once: true });
      const chunkTimer = window.setTimeout(
        () => finishErr(new Error('Quá thời gian phát đoạn âm thanh giọng nói.')),
        12_000
      );

      audio.onended = () => finishOk();
      audio.onerror = () => finishErr(new Error('Không thể tải hoặc giải mã âm thanh TTS web.'));

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => finishErr(err));
      }
    });
  }

  private async runPreviewWebAudioFallback(
    item: CoordinatorQueueItem,
    effectiveRate: number,
    onDone: () => void,
    onError: (reason?: string) => void
  ): Promise<void> {
    if (this.hasNativeBridgeTts()) {
      onError('APK chỉ dùng Native Android TTS.');
      return;
    }

    this.currentEngine = 'web-audio-tts';
    const abort = new AbortController();
    this.activeAudioAbort = abort;

    const chunks = splitTextForWebTts(item.spokenText, 180);
    if (chunks.length === 0) {
      this.currentEngine = null;
      onDone();
      return;
    }

    try {
      for (const chunk of chunks) {
        if (abort.signal.aborted) return;
        await this.playPreviewAudioChunk(chunk, effectiveRate, item.volume, abort.signal);
      }
      if (!abort.signal.aborted) {
        this.currentEngine = null;
        onDone();
      }
    } catch (err: unknown) {
      if (abort.signal.aborted) return;
      this.currentEngine = null;
      const raw = err instanceof Error ? err.message : String(err || '');
      const friendly =
        raw.toLowerCase().includes('notallowed') || raw.toLowerCase().includes('user didn\'t interact')
          ? 'Trình duyệt Preview đang chặn tự động phát tiếng — bấm nút Phát lại hoặc chạm bất kỳ nút nào trên trang.'
          : raw || 'Không thể phát giọng đọc tiếng Việt trên web.';
      onError(friendly);
    } finally {
      if (this.activeAudioAbort === abort) {
        this.activeAudioAbort = null;
      }
    }
  }

  private async dispatchUtterance(
    item: CoordinatorQueueItem,
    onDone: () => void,
    onError: (reason?: string) => void
  ): Promise<void> {
    this.clearActiveTrackers();

    if (typeof window === 'undefined') {
      onDone();
      return;
    }

    const preset = VOICE_PRESETS.find((v) => v.id === item.voiceId) ?? VOICE_PRESETS[0];
    const effectiveRate = Math.min(1.8, Math.max(0.5, item.rate * preset.rateMultiplier));

    // =========================================================================
    // 1. ANDROID APK ONLY: Single Primary NativeTtsEngine (ZERO web TTS fallback)
    // =========================================================================
    if (this.hasNativeBridgeTts()) {
      this.currentEngine = 'native-android';
      let settled = false;
      const finishOnce = (err?: string) => {
        if (settled) return;
        settled = true;
        this.clearActiveTrackers();
        this.currentEngine = null;
        if (err) onError(err);
        else onDone();
      };

      const onNativeEvent = (ev: Event) => {
        const detail = (
          ev as CustomEvent<{ type?: string; utteranceId?: string; errorCode?: number }>
        ).detail;
        if (!detail?.type) return;
        // Strictly ignore stale async callbacks from an interrupted previous utterance
        if (detail.utteranceId && detail.utteranceId !== item.id) {
          return;
        }
        if (detail.type === 'done' || detail.type === 'stopped') {
          finishOnce();
        } else if (detail.type === 'error') {
          finishOnce(`Lỗi Android TTS (${detail.errorCode ?? -1})`);
        }
      };

      window.addEventListener('viluong-tts-event', onNativeEvent);
      this.nativeEventCleanup = () => window.removeEventListener('viluong-tts-event', onNativeEvent);

      const safetyMs = Math.max(12_000, Math.round((item.spokenText.length * 145) / effectiveRate));
      this.activeTimer = window.setTimeout(() => finishOnce(), safetyMs);

      const bridge = getNativeBridge();
      try {
        if (bridge?.speakWithId) {
          bridge.speakWithId(
            item.spokenText,
            effectiveRate,
            preset.pitch,
            item.volume,
            item.id
          );
        } else {
          bridge?.speak?.(item.spokenText, effectiveRate, preset.pitch, item.volume);
        }
      } catch (err: unknown) {
        finishOnce(err instanceof Error ? err.message : 'Lỗi gọi Android Native TTS');
      }
      return;
    }

    // =========================================================================
    // 2. AI STUDIO PREVIEW / WEB ONLY: Web Speech (if vi voice OK) -> /api/tts Fallback
    // =========================================================================
    const hasSpeech = 'speechSynthesis' in window;
    const voices = hasSpeech ? await this.waitForWebSpeechVoices(350) : [];
    const strategy = selectPreviewOrApkTtsStrategy({
      hasNativeBridge: false,
      hasSpeechSynthesis: hasSpeech,
      voices,
      webSpeechPreviouslyFailed: this.webSpeechPreviouslyFailed,
    });

    if (strategy === 'web-speech') {
      this.currentEngine = 'web-speech';
      let settled = false;
      let started = false;
      let startWatchdog: number | null = null;

      const clearTimers = () => {
        if (startWatchdog !== null) {
          window.clearTimeout(startWatchdog);
          startWatchdog = null;
        }
        this.clearActiveTrackers();
      };

      const finishOnce = (err?: string) => {
        if (settled) return;
        settled = true;
        clearTimers();
        this.currentEngine = null;
        if (err) onError(err);
        else onDone();
      };

      const fallbackToWebAudio = () => {
        if (settled) return;
        settled = true;
        clearTimers();
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
        this.webSpeechPreviouslyFailed = true;
        void this.runPreviewWebAudioFallback(item, effectiveRate, onDone, onError);
      };

      let utter: SpeechSynthesisUtterance;
      try {
        utter = new SpeechSynthesisUtterance(item.spokenText);
        utter.lang = 'vi-VN';
        utter.rate = effectiveRate;
        utter.pitch = preset.pitch;
        utter.volume = Math.min(1, Math.max(0, item.volume));

        const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
        if (viVoice) {
          utter.voice = viVoice;
        }
      } catch {
        fallbackToWebAudio();
        return;
      }

      utter.onstart = () => {
        started = true;
        if (startWatchdog !== null) {
          window.clearTimeout(startWatchdog);
          startWatchdog = null;
        }
      };
      utter.onend = () => finishOnce();
      utter.onerror = (ev) => {
        if (ev.error === 'canceled' || ev.error === 'interrupted') {
          finishOnce();
          return;
        }
        fallbackToWebAudio();
      };

      // If Web Speech hangs silently inside sandboxed iframe/headless browser, fall back smoothly
      startWatchdog = window.setTimeout(() => {
        if (!started) {
          fallbackToWebAudio();
        }
      }, 1100);

      const safetyMs = Math.max(8000, Math.round((item.spokenText.length * 150) / effectiveRate));
      this.activeTimer = window.setTimeout(() => finishOnce(), safetyMs);

      try {
        window.speechSynthesis.speak(utter);
      } catch {
        fallbackToWebAudio();
      }
      return;
    }

    await this.runPreviewWebAudioFallback(item, effectiveRate, onDone, onError);
  }

  subscribe(fn: (state: CoordinatorStatusSnapshot) => void): () => void {
    return this.coordinator.subscribe(fn);
  }

  getStatus(): CoordinatorStatusSnapshot {
    return this.coordinator.getStatus();
  }

  getEchoCooldownRemainingMs(): number {
    return this.coordinator.getEchoCooldownRemainingMs();
  }

  setMicrophoneListening(active: boolean): void {
    this.coordinator.setMicrophoneListening(active);
  }

  enqueue(item: SpeechQueueRequest): string | null {
    return this.coordinator.enqueue(item);
  }

  pause(): void {
    this.coordinator.pause();
  }

  resume(): void {
    this.coordinator.resume();
  }

  replayLast(): string | null {
    return this.coordinator.replayLast();
  }

  cancelStream(target: 'notification' | 'assistant' | 'all'): void {
    this.coordinator.cancelStream(target);
  }

  stopAll(clearQueue = true): void {
    this.coordinator.stopAll(clearQueue);
  }
}

export const ttsManager = new UnifiedTtsManager();

export function setNativeLockScreenAssistantMode(enabled: boolean): void {
  const bridge = getNativeBridge();
  if (!bridge) return;
  try {
    bridge.setLockScreenAssistantMode?.(enabled);
    if (enabled) {
      bridge.startAssistantService?.();
    } else {
      bridge.stopAssistantService?.();
    }
  } catch {
    // ignore non-native bridge errors
  }
}

class FloatingAlertManager {
  private current: FloatingAlert | null = null;
  private timer: number | null = null;
  private listeners = new Set<(alert: FloatingAlert | null) => void>();

  subscribe(fn: (alert: FloatingAlert | null) => void): () => void {
    this.listeners.add(fn);
    fn(this.current);
    return () => this.listeners.delete(fn);
  }

  show(title: string, body: string, kind: FloatingAlert['kind'] = 'info'): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    this.current = {
      id: `ALT-${Date.now()}`,
      title,
      body,
      kind,
      createdAt: Date.now(),
      minimized: false,
      persistent: false,
    };
    this.emit();
    this.timer = window.setTimeout(() => {
      this.dismiss();
    }, 10_000);
  }

  showDepositAlert(data: DepositFloatingAlertData): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    const amtText =
      typeof data.amount === 'number' && data.amount > 0
        ? `${data.amount.toLocaleString('vi-VN')} đ`
        : 'Chưa rõ số tiền';
    this.current = {
      id: `DEP-${Date.now()}`,
      title: `Phát hiện cọc/chuyển khoản · ${data.sourceApp}`,
      body: `${data.customerName || 'Khách chưa rõ tên'} · ${amtText}${data.machineHint ? ` · ${data.machineHint}` : ''}`,
      kind: 'deposit',
      createdAt: Date.now(),
      minimized: false,
      persistent: true,
      depositData: data,
    };
    this.emit();
  }

  setMinimized(minimized: boolean): void {
    if (!this.current) return;
    this.current = {
      ...this.current,
      minimized,
    };
    this.emit();
  }

  dismiss(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    this.current = null;
    this.emit();
  }

  private emit(): void {
    for (const fn of this.listeners) fn(this.current);
  }
}

export const floatingAlertManager = new FloatingAlertManager();

export function triggerGentleVibration(ms = 28): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore on unsupported desktop browsers
    }
  }
}

export function openPhoneDialer(phone: string): { ok: boolean; message: string } {
  const clean = phone.trim();
  if (!clean) {
    return { ok: false, message: 'Khách hàng chưa có số điện thoại để gọi.' };
  }
  const bridge = getNativeBridge();
  if (bridge?.dialPhone) {
    try {
      bridge.dialPhone(clean);
      return { ok: true, message: `Đang mở trình gọi điện Android cho số ${clean}.` };
    } catch {
      // fall through to tel link
    }
  }
  if (typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = `tel:${clean}`;
    a.click();
    return { ok: true, message: `Đã gửi lệnh gọi số ${clean}.` };
  }
  return { ok: false, message: 'Chức năng gọi điện trực tiếp cần thiết bị hỗ trợ gọi điện hoặc bản APK Android.' };
}

export async function getAndroidPermissionsReport(): Promise<AndroidPermissionStatus[]> {
  const native = isNativeAndroidApk();
  const bridge = getNativeBridge();
  let micStatus: AndroidPermissionStatus['status'] = 'prompt';
  let geoStatus: AndroidPermissionStatus['status'] = 'prompt';

  try {
    const permissions = typeof navigator !== 'undefined' ? navigator.permissions : undefined;
    if (permissions && typeof permissions.query === 'function') {
      try {
        const mic = await withSafeTimeout(
          permissions.query({ name: 'microphone' as PermissionName }),
          600,
          null
        );
        if (mic) {
          micStatus = mic.state === 'granted' ? 'granted' : mic.state === 'denied' ? 'denied' : 'prompt';
        }
      } catch {
        // ignore sandboxed iframe permissions error
      }
      try {
        const geo = await withSafeTimeout(
          permissions.query({ name: 'geolocation' as PermissionName }),
          600,
          null
        );
        if (geo) {
          geoStatus = geo.state === 'granted' ? 'granted' : geo.state === 'denied' ? 'denied' : 'prompt';
        }
      } catch {
        // ignore sandboxed iframe permissions error
      }
    }
  } catch {
    // ignore restricted navigator.permissions access
  }

  let nativeMap: Record<string, string> = {};
  if (native && bridge?.getPermissionsStatusJson) {
    try {
      nativeMap = JSON.parse(bridge.getPermissionsStatusJson()) as Record<string, string>;
    } catch {
      nativeMap = {};
    }
  } else if (native && bridge?.getPermissionsStatus) {
    nativeMap = await withSafeTimeout(bridge.getPermissionsStatus(), 800, {});
  }

  const resolveNative = (key: string): AndroidPermissionStatus['status'] => {
    const val = (nativeMap as Record<string, string>)[key];
    if (val === 'granted') return 'granted';
    if (val === 'denied') return 'denied';
    return native ? 'prompt' : 'android_only';
  };

  return [
    { key: 'microphone', label: 'Micro (Nhận lệnh giọng nói)', description: 'Ghi âm và nhận diện khẩu lệnh khi bạn nhấn hoặc giữ micro.', status: micStatus, settingsAction: 'android.settings.APPLICATION_DETAILS_SETTINGS' },
    { key: 'notification_listener', label: 'Notification Listener (Đọc thông báo)', description: 'Đọc thông báo ngân hàng, Zalo, SMS, Messenger theo khung giờ.', status: resolveNative('notification_listener'), settingsAction: 'android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS' },
    { key: 'default_assistant', label: 'Trợ lý mặc định', description: 'Mở nhanh trợ lý Vĩ Lương từ phím nguồn hoặc thao tác hệ thống.', status: resolveNative('default_assistant'), settingsAction: 'android.settings.VOICE_INPUT_SETTINGS' },
    { key: 'battery_optimization', label: 'Tối ưu hóa pin (Chạy nền ổn định)', description: 'Cho phép dịch vụ nền và đọc thông báo hoạt động liên tục.', status: resolveNative('battery_optimization'), settingsAction: 'android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS' },
    { key: 'autostart', label: 'Tự khởi chạy', description: 'Khởi động lại dịch vụ lắng nghe sau khi thiết bị bật nguồn.', status: resolveNative('autostart'), settingsAction: 'android.settings.APPLICATION_DETAILS_SETTINGS' },
    { key: 'location', label: 'Vị trí (Thời tiết & Bản đồ)', description: 'Lấy dự báo thời tiết thực tế theo khu vực hiện tại.', status: geoStatus, settingsAction: 'android.settings.LOCATION_SOURCE_SETTINGS' },
    { key: 'bluetooth', label: 'Bluetooth (In hóa đơn nhiệt)', description: 'Kết nối máy in hóa đơn Bluetooth ESC/POS.', status: resolveNative('bluetooth'), settingsAction: 'android.settings.BLUETOOTH_SETTINGS' },
    { key: 'contacts', label: 'Danh bạ', description: 'Đối chiếu tên và số điện thoại khách hàng.', status: resolveNative('contacts'), settingsAction: 'android.settings.APPLICATION_DETAILS_SETTINGS' },
    { key: 'phone', label: 'Điện thoại', description: 'Mở trình gọi điện trực tiếp cho khách hàng.', status: resolveNative('phone'), settingsAction: 'android.settings.APPLICATION_DETAILS_SETTINGS' },
    { key: 'overlay', label: 'Hiển thị trên ứng dụng khác', description: 'Bong bóng nổi trợ lý khi sử dụng đa nhiệm trên Android.', status: resolveNative('overlay'), settingsAction: 'android.settings.action.MANAGE_OVERLAY_PERMISSION' },
    { key: 'storage', label: 'Ảnh và bộ nhớ riêng', description: 'Chọn ảnh/video máy móc từ thư viện và lưu hóa đơn.', status: resolveNative('storage'), settingsAction: 'android.settings.APPLICATION_DETAILS_SETTINGS' },
    { key: 'lockscreen', label: 'Màn hình khóa', description: 'Hiển thị nhắc nhở quan trọng khi màn hình đang khóa.', status: resolveNative('lockscreen'), settingsAction: 'android.settings.SECURITY_SETTINGS' },
  ];
}

export function openAndroidPermissionSettings(action: string): { openedNative: boolean; message: string } {
  const bridge = getNativeBridge();
  if (bridge?.openSystemSettings) {
    try {
      bridge.openSystemSettings(action);
      return { openedNative: true, message: 'Đã mở trang cài đặt quyền Android để bạn xác nhận.' };
    } catch {
      // fallback below
    }
  }
  return {
    openedNative: false,
    message: 'Cài đặt quyền hệ thống: Chức năng này cần chạy trên ứng dụng Android đã cài đặt để kiểm tra đầy đủ.',
  };
}

export function requestAllNativePermissions(): { requested: boolean; message: string } {
  const bridge = getNativeBridge();
  if (bridge?.requestRuntimePermissions) {
    try {
      bridge.requestRuntimePermissions();
      return { requested: true, message: 'Đã gửi yêu cầu cấp quyền Micro, Vị trí, Danh bạ, Bluetooth, Thông báo tới Android.' };
    } catch {
      // fallback below
    }
  }
  return {
    requested: false,
    message: 'Cấp quyền hệ thống Android: Chức năng này cần chạy trên ứng dụng Android đã cài đặt để kiểm tra đầy đủ.',
  };
}

export interface BluetoothSystemState {
  supported: boolean;
  systemEnabled: boolean;
  permissionGranted: boolean;
  connected: boolean;
  deviceName: string;
  detail: string;
  stateCode?: number;
}

type NavigatorBluetoothCompat = {
  getAvailability?: () => Promise<boolean>;
  requestDevice?: (opts: { acceptAllDevices: boolean; optionalServices: string[] }) => Promise<{
    name?: string;
    gatt?: { connect: () => Promise<unknown> };
  }>;
};

function getSafeWebBluetooth(): NavigatorBluetoothCompat | null {
  try {
    if (typeof navigator === 'undefined') return null;
    const bt = (navigator as Navigator & { bluetooth?: NavigatorBluetoothCompat }).bluetooth;
    return bt && typeof bt === 'object' ? bt : null;
  } catch {
    return null;
  }
}

export async function getBluetoothSystemState(): Promise<BluetoothSystemState> {
  const bridge = getNativeBridge();
  if (bridge?.getBluetoothStatusJson) {
    try {
      const parsed = JSON.parse(bridge.getBluetoothStatusJson()) as Partial<BluetoothSystemState>;
      const systemEnabled = Boolean(parsed.systemEnabled);
      const permissionGranted = parsed.permissionGranted !== false;
      const connected = Boolean(parsed.connected);
      const deviceName = String(parsed.deviceName || '');
      const detail =
        String(parsed.detail || '') ||
        (!permissionGranted
          ? 'Chưa cấp quyền Bluetooth trên Android.'
          : !systemEnabled
            ? 'Bluetooth hệ thống đang TẮT.'
            : connected
              ? `Bluetooth đang BẬT · Sẵn sàng máy in: ${deviceName || 'ESC/POS'}`
              : 'Bluetooth đang BẬT · Chưa ghép nối máy in nhiệt.');
      return {
        supported: parsed.supported !== false,
        systemEnabled,
        permissionGranted,
        connected,
        deviceName,
        detail,
        stateCode: parsed.stateCode,
      };
    } catch {
      // fall through to browser check
    }
  }

  const bt = getSafeWebBluetooth();
  if (bt?.getAvailability) {
    try {
      const avail = await withSafeTimeout(bt.getAvailability(), 600, false);
      return {
        supported: true,
        systemEnabled: avail,
        permissionGranted: true,
        connected: false,
        deviceName: '',
        detail: avail
          ? 'Bluetooth trình duyệt sẵn sàng — nhấn In Bluetooth để chọn máy in ESC/POS.'
          : 'Bluetooth trình duyệt đang TẮT hoặc thiết bị không có bộ thu Bluetooth.',
      };
    } catch {
      // blocked by sandboxed iframe Permission-Policy
    }
  }

  return {
    supported: false,
    systemEnabled: false,
    permissionGranted: false,
    connected: false,
    deviceName: '',
    detail: 'Cần mở trên bản APK Android để đồng bộ trực tiếp với Quick Settings Bluetooth.',
  };
}

export async function toggleOrEnableBluetooth(
  targetEnabled: boolean
): Promise<{ ok: boolean; systemEnabled: boolean; message: string }> {
  const bridge = getNativeBridge();
  if (bridge) {
    if (targetEnabled && bridge.enableSystemBluetooth) {
      try {
        const res = JSON.parse(bridge.enableSystemBluetooth()) as {
          ok?: boolean;
          systemEnabled?: boolean;
          message?: string;
        };
        return {
          ok: Boolean(res.ok),
          systemEnabled: Boolean(res.systemEnabled),
          message: res.message || 'Đang mở yêu cầu bật Bluetooth hệ thống Android.',
        };
      } catch {
        // fallback below
      }
    }
    if (bridge.openBluetoothSettings) {
      try {
        bridge.openBluetoothSettings();
        return {
          ok: true,
          systemEnabled: !targetEnabled ? false : true,
          message: targetEnabled
            ? 'Đã mở bảng Quick Settings Bluetooth — vui lòng gạt BẬT để đồng bộ.'
            : 'Android yêu cầu tắt Bluetooth qua bảng Quick Settings — đã mở bảng Bluetooth hệ thống.',
        };
      } catch {
        // fallback below
      }
    }
  }

  if (targetEnabled) {
    const bt = getSafeWebBluetooth();
    if (bt?.requestDevice) {
      try {
        const dev = await bt.requestDevice({
          acceptAllDevices: true,
          optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
        });
        return {
          ok: true,
          systemEnabled: true,
          message: `Đã ghép nối thiết bị Bluetooth: ${dev.name || 'Máy in ESC/POS'}.`,
        };
      } catch {
        return {
          ok: false,
          systemEnabled: false,
          message: 'Đã hủy chọn Bluetooth hoặc Bluetooth trình duyệt đang bị chặn/tắt.',
        };
      }
    }
  }

  return {
    ok: false,
    systemEnabled: false,
    message: 'Bật/tắt Bluetooth đồng bộ Quick Settings hoạt động đầy đủ trên APK Android.',
  };
}

export function subscribeBluetoothState(
  listener: (state: BluetoothSystemState) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;

  let disposed = false;
  let debounceTimer: number | null = null;
  let lastFetchAt = 0;

  const refreshNow = () => {
    lastFetchAt = Date.now();
    void getBluetoothSystemState().then((st) => {
      if (!disposed) listener(st);
    });
  };

  const scheduleRefresh = (force = false) => {
    if (disposed) return;
    if (!force && Date.now() - lastFetchAt < 2500) return;
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      refreshNow();
    }, 120);
  };

  const onNativeBtEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<Partial<BluetoothSystemState>>).detail;
    if (detail && typeof detail.systemEnabled === 'boolean') {
      listener({
        supported: detail.supported !== false,
        systemEnabled: detail.systemEnabled,
        permissionGranted: detail.permissionGranted !== false,
        connected: Boolean(detail.connected),
        deviceName: String(detail.deviceName || ''),
        detail:
          String(detail.detail || '') ||
          (detail.systemEnabled
            ? detail.connected
              ? `Bluetooth đang BẬT · ${detail.deviceName || 'Máy in Bluetooth'}`
              : 'Bluetooth đang BẬT · Sẵn sàng kết nối máy in'
            : 'Bluetooth hệ thống đang TẮT.'),
        stateCode: detail.stateCode,
      });
      return;
    }
    scheduleRefresh(true);
  };

  const onFocus = () => scheduleRefresh(false);
  const onVisibility = () => {
    if (!document.hidden) scheduleRefresh(false);
  };

  refreshNow();
  window.addEventListener('viluong-bluetooth-state', onNativeBtEvent);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    disposed = true;
    if (debounceTimer !== null) window.clearTimeout(debounceTimer);
    window.removeEventListener('viluong-bluetooth-state', onNativeBtEvent);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export async function checkBluetoothPrinterStatus(): Promise<{ connected: boolean; detail: string }> {
  const bridge = getNativeBridge();
  if (bridge?.getBluetoothStatusJson) {
    const bt = await getBluetoothSystemState();
    return {
      connected: bt.connected,
      detail: bt.detail,
    };
  }
  if (bridge?.checkBluetoothPrinter) {
    try {
      const raw = await Promise.resolve(bridge.checkBluetoothPrinter());
      const res = typeof raw === 'string' ? (JSON.parse(raw) as { connected: boolean; deviceName?: string }) : raw;
      return {
        connected: res.connected,
        detail: res.connected ? `Đã kết nối: ${res.deviceName || 'Máy in Bluetooth'}` : 'Chưa kết nối máy in Bluetooth.',
      };
    } catch {
      // fall through
    }
  }
  const bt = getSafeWebBluetooth();
  if (bt?.getAvailability) {
    try {
      const avail = await withSafeTimeout(bt.getAvailability(), 600, false);
      return {
        connected: false,
        detail: avail
          ? 'Trình duyệt hỗ trợ Web Bluetooth — nhấn In Bluetooth để ghép nối máy in ESC/POS.'
          : 'Thiết bị chưa bật Bluetooth hoặc chưa kết nối máy in.',
      };
    } catch {
      // blocked in iframe
    }
  }
  return {
    connected: false,
    detail: 'Kiểm tra máy in Bluetooth: Chức năng này cần chạy trên ứng dụng Android đã cài đặt để kiểm tra đầy đủ.',
  };
}

export async function printBluetoothReceipt(receiptText: string): Promise<{ ok: boolean; message: string }> {
  const bridge = getNativeBridge();
  if (bridge?.printBluetoothReceipt) {
    try {
      const raw = await Promise.resolve(bridge.printBluetoothReceipt(receiptText));
      const parsed =
        typeof raw === 'string'
          ? (JSON.parse(raw) as { ok: boolean; pending?: boolean; message: string })
          : (raw as { ok: boolean; pending?: boolean; message: string });

      if (parsed.pending && typeof window !== 'undefined') {
        return await new Promise<{ ok: boolean; message: string }>((resolve) => {
          let settled = false;
          const finish = (res: { ok: boolean; message: string }) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            window.removeEventListener('viluong-bt-print-result', onResult);
            resolve(res);
          };
          const onResult = (ev: Event) => {
            const detail = (ev as CustomEvent<{ ok?: boolean; message?: string }>).detail;
            finish({
              ok: Boolean(detail?.ok),
              message: String(detail?.message || parsed.message || 'Hoàn tất tác vụ in Bluetooth.'),
            });
          };
          const timer = window.setTimeout(() => {
            finish({
              ok: false,
              message: 'Quá thời gian phản hồi từ máy in Bluetooth. Kiểm tra nguồn máy in và thử lại.',
            });
          }, 14_000);
          window.addEventListener('viluong-bt-print-result', onResult);
        });
      }

      return { ok: Boolean(parsed.ok), message: parsed.message };
    } catch (err: unknown) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Lỗi kết nối máy in Bluetooth Android.',
      };
    }
  }
  const bt = getSafeWebBluetooth();
  if (bt?.requestDevice) {
    try {
      const device = await bt.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb'],
      });
      return {
        ok: true,
        message: `Đã ghép nối thiết bị ${device.name || 'Bluetooth'}. Dữ liệu hóa đơn đã sẵn sàng gửi in.`,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Người dùng đã hủy chọn máy in Bluetooth.',
      };
    }
  }
  return {
    ok: false,
    message: 'In hóa đơn Bluetooth ESC/POS: Chức năng này cần chạy trên ứng dụng Android đã cài đặt để kiểm tra đầy đủ. Bạn có thể dùng Xuất PDF hoặc JPG trên Web Preview.',
  };
}

export class UnifiedSpeechController {
  private recognition: {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    start: () => void;
    stop: () => void;
    onstart?: (() => void) | null;
    onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
    onerror: ((ev: { error: string }) => void) | null;
    onend: (() => void) | null;
  } | null = null;
  private wasMediaPlayingBeforeListen = false;
  private active = false;
  private startDelayTimer: number | null = null;
  private startupWatchdogTimer: number | null = null;

  private getSpeechConstructor(): (new () => NonNullable<UnifiedSpeechController['recognition']>) | null {
    if (typeof window === 'undefined') return null;
    try {
      const w = window as unknown as {
        SpeechRecognition?: new () => NonNullable<UnifiedSpeechController['recognition']>;
        webkitSpeechRecognition?: new () => NonNullable<UnifiedSpeechController['recognition']>;
      };
      return w.SpeechRecognition || w.webkitSpeechRecognition || null;
    } catch {
      return null;
    }
  }

  isSupported(): boolean {
    return Boolean(this.getSpeechConstructor());
  }

  getSupportReason(): string {
    if (this.isSupported()) {
      return 'Micro nhận giọng nói sẵn sàng.';
    }
    return 'Nhận giọng nói trực tiếp chưa khả dụng trên trình duyệt này. Trên điện thoại Android APK hoặc Chrome có micro, hệ thống sẽ lắng nghe trực tiếp.';
  }

  isListening(): boolean {
    return this.active;
  }

  private clearWatchdog(): void {
    if (this.startupWatchdogTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.startupWatchdogTimer);
      this.startupWatchdogTimer = null;
    }
  }

  startListening(options: {
    wakeWord: string;
    continuousWakeMode?: boolean;
    onTranscript: (text: string, isFinal: boolean) => void;
    onWakeWordDetected?: () => void;
    onError: (msg: string) => void;
    onEnd: () => void;
  }): boolean {
    if (typeof window === 'undefined') return false;
    const Rec = this.getSpeechConstructor();
    if (!Rec) {
      options.onError(this.getSupportReason());
      return false;
    }

    // Exclusive single mic lock: terminate any active session cleanly first
    this.stopListening();

    let rec: NonNullable<UnifiedSpeechController['recognition']>;
    try {
      rec = new Rec();
      rec.lang = 'vi-VN';
      rec.continuous = Boolean(options.continuousWakeMode);
      rec.interimResults = true;
    } catch {
      options.onError('Trình duyệt Preview đang chặn Micro. Vui lòng nhập lệnh hoặc chạy trên APK Android.');
      return false;
    }

    // Pause active media & mute TTS before opening mic
    this.wasMediaPlayingBeforeListen = mediaManager.pauseForVoiceCommand();
    ttsManager.setMicrophoneListening(true);
    triggerGentleVibration(25);

    let startupConfirmed = false;
    const markStartupAlive = () => {
      startupConfirmed = true;
      this.clearWatchdog();
    };

    rec.onstart = () => {
      markStartupAlive();
    };

    rec.onresult = (ev) => {
      markStartupAlive();
      const len = ev.results.length;
      if (len === 0) return;
      const last = ev.results[len - 1];
      const transcript = last[0]?.transcript?.trim() ?? '';
      if (!transcript) return;

      if (
        options.wakeWord &&
        transcript.toLowerCase().includes(options.wakeWord.trim().toLowerCase())
      ) {
        options.onWakeWordDetected?.();
      }
      options.onTranscript(transcript, Boolean(last.isFinal));
    };

    rec.onerror = (ev) => {
      markStartupAlive();
      const map: Record<string, string> = {
        'not-allowed': 'Quyền micro bị từ chối. Vui lòng cấp quyền micro để sử dụng giọng nói.',
        'service-not-allowed': 'Dịch vụ nhận diện giọng nói bị chặn trong khung Preview.',
        'audio-capture': 'Không tìm thấy hoặc không thể truy cập thiết bị thu âm.',
        'no-speech': 'Không nghe thấy giọng nói. Vui lòng thử lại.',
        network: 'Lỗi kết nối dịch vụ nhận diện giọng nói.',
      };
      this.active = false;
      ttsManager.setMicrophoneListening(false);
      if (this.wasMediaPlayingBeforeListen) {
        mediaManager.resumeAfterVoiceCommand();
        this.wasMediaPlayingBeforeListen = false;
      }
      options.onError(map[ev.error] || `Lỗi nhận diện giọng nói: ${ev.error}`);
    };

    rec.onend = () => {
      markStartupAlive();
      this.active = false;
      ttsManager.setMicrophoneListening(false);
      if (this.wasMediaPlayingBeforeListen) {
        mediaManager.resumeAfterVoiceCommand();
        this.wasMediaPlayingBeforeListen = false;
      }
      options.onEnd();
    };

    this.recognition = rec;
    const armStartupWatchdog = () => {
      this.clearWatchdog();
      this.startupWatchdogTimer = window.setTimeout(() => {
        if (!startupConfirmed && this.recognition === rec && this.active) {
          this.stopListening();
          options.onError(
            'Micro không phản hồi trong khung Preview (trình duyệt hạn chế ghi âm). Bạn vẫn có thể gõ lệnh trực tiếp bên dưới hoặc dùng trên APK Android.'
          );
        }
      }, 2800);
    };

    const delay = ttsManager.getEchoCooldownRemainingMs();
    const bootRec = () => {
      this.startDelayTimer = null;
      if (this.recognition !== rec) return;
      try {
        rec.start();
        this.active = true;
        armStartupWatchdog();
      } catch {
        this.active = false;
        this.clearWatchdog();
        ttsManager.setMicrophoneListening(false);
        options.onError('Không thể khởi động micro lúc này.');
      }
    };

    if (delay > 30) {
      this.active = true;
      this.startDelayTimer = window.setTimeout(bootRec, delay);
      return true;
    }

    try {
      rec.start();
      this.active = true;
      armStartupWatchdog();
      return true;
    } catch {
      this.active = false;
      this.clearWatchdog();
      ttsManager.setMicrophoneListening(false);
      options.onError('Không thể khởi động micro lúc này.');
      return false;
    }
  }

  stopListening(): void {
    this.clearWatchdog();
    if (this.startDelayTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.startDelayTimer);
      this.startDelayTimer = null;
    }
    this.active = false;
    ttsManager.setMicrophoneListening(false);
    if (this.wasMediaPlayingBeforeListen) {
      mediaManager.resumeAfterVoiceCommand();
      this.wasMediaPlayingBeforeListen = false;
    }
    if (this.recognition) {
      try {
        this.recognition.onstart = null;
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
  }
}

export const speechController = new UnifiedSpeechController();
