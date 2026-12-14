export interface ViLuongNativeBridge {
  speak?: (text: string, rate: number, pitch: number, volume: number) => void;
  speakWithId?: (text: string, rate: number, pitch: number, volume: number, utteranceId: string) => void;
  stopSpeak?: () => void;
  isTtsSpeaking?: () => boolean;
  requestMediaAudioFocus?: () => boolean;
  abandonMediaAudioFocus?: () => void;
  setLockScreenAssistantMode?: (enabled: boolean) => void;
  startAssistantService?: () => void;
  stopAssistantService?: () => void;
  openSystemSettings?: (action: string) => void;
  openApp?: (packageName: string) => boolean;
  pickContact?: () => void;
  dialPhone?: (phone: string) => void;
  requestRuntimePermissions?: () => void;
  printBluetoothReceipt?: (text: string) => string | Promise<{ ok: boolean; message: string }>;
  checkBluetoothPrinter?: () => string | Promise<{ connected: boolean; deviceName?: string }>;
  getBluetoothStatusJson?: () => string;
  enableSystemBluetooth?: () => string;
  openBluetoothSettings?: () => void;
  getPermissionsStatus?: () => Promise<Record<string, string>>;
  getPermissionsStatusJson?: () => string;
}

declare global {
  interface Window {
    ViLuongBridge?: ViLuongNativeBridge;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

export type RuntimeEnvironmentKind = 'android_apk' | 'web_preview';

export function detectRuntimeEnvironment(win?: {
  Capacitor?: Window['Capacitor'];
  ViLuongBridge?: ViLuongNativeBridge;
}): RuntimeEnvironmentKind {
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!w) return 'web_preview';

  try {
    const capNative = Boolean(
      w.Capacitor?.isNativePlatform?.() || w.Capacitor?.getPlatform?.() === 'android'
    );
    const capExplicitWeb =
      w.Capacitor?.isNativePlatform?.() === false && w.Capacitor?.getPlatform?.() === 'web';
    const hasBridge = Boolean(w.ViLuongBridge && typeof w.ViLuongBridge === 'object');

    if (capNative || (hasBridge && !capExplicitWeb)) {
      return 'android_apk';
    }
  } catch {
    return 'web_preview';
  }
  return 'web_preview';
}

export function isCapacitorAndroid(): boolean {
  return detectRuntimeEnvironment() === 'android_apk';
}

export function isNativeAndroidApk(): boolean {
  return detectRuntimeEnvironment() === 'android_apk';
}

export function isPreviewEnvironment(): boolean {
  return detectRuntimeEnvironment() === 'web_preview';
}

export function getNativeBridge(): ViLuongNativeBridge | null {
  if (!isNativeAndroidApk() || typeof window === 'undefined') return null;
  try {
    return window.ViLuongBridge ?? null;
  } catch {
    return null;
  }
}

export function withSafeTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = globalThis.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

export interface BottomNavKeyboardPolicyInput {
  viewportWidth: number;
  viewportHeight: number;
  visualViewportGap: number;
  baselineHeight: number;
  focusedEditable: boolean;
  hasCoarsePointer: boolean;
  isNativeApk: boolean;
}

export function shouldHideBottomNavForVirtualKeyboard(input: BottomNavKeyboardPolicyInput): boolean {
  const isTouchOrNarrow =
    input.isNativeApk || input.hasCoarsePointer || input.viewportWidth < 768;
  if (!isTouchOrNarrow) {
    // Desktop / AI Studio Preview iframe does not use an OS soft keyboard
    return false;
  }
  if (input.visualViewportGap > 120) {
    return true;
  }
  if (input.focusedEditable) {
    return true;
  }
  const shrunk = input.baselineHeight - input.viewportHeight;
  return input.isNativeApk && shrunk > 160;
}

