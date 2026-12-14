import { normalizeTextForVietnameseSpeech } from '../money/viMoneyReader';

export type LegacyPriority = 'high' | 'normal';
export type SpeechPriority = 'critical' | 'assistant' | 'validation' | 'notification' | LegacyPriority;
export type SpeechStreamKind = 'critical' | 'assistant' | 'validation' | 'notification';

export const PRIORITY_RANK: Record<SpeechPriority, number> = {
  critical: 1,
  high: 2,
  assistant: 2,
  validation: 3,
  normal: 4,
  notification: 4,
};

export function normalizeStreamKind(priority: SpeechPriority): SpeechStreamKind {
  if (priority === 'high') return 'assistant';
  if (priority === 'normal') return 'notification';
  return priority;
}

export function splitTextForWebTts(input: string, maxLen = 180): string[] {
  const clean = (input || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let remaining = clean;

  while (remaining.length > maxLen) {
    let splitIdx = -1;
    for (let i = maxLen; i >= Math.max(40, Math.floor(maxLen * 0.45)); i--) {
      const ch = remaining[i - 1];
      if (ch === '.' || ch === '!' || ch === '?' || ch === ';' || ch === ',' || ch === ':') {
        splitIdx = i;
        break;
      }
    }
    if (splitIdx === -1) {
      for (let i = maxLen; i >= Math.max(40, Math.floor(maxLen * 0.45)); i--) {
        if (remaining[i - 1] === ' ') {
          splitIdx = i;
          break;
        }
      }
    }
    if (splitIdx === -1) {
      splitIdx = maxLen;
    }
    const part = remaining.slice(0, splitIdx).trim();
    if (part) chunks.push(part);
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export type TtsEngineKind = 'native-android' | 'web-speech' | 'web-audio-tts' | null;

export interface SpeechQueueRequest {
  text: string;
  priority: SpeechPriority;
  rate: number;
  volume: number;
  voiceId: string;
  onDone?: () => void;
}

export interface CoordinatorQueueItem extends SpeechQueueRequest {
  id: string;
  stream: SpeechStreamKind;
  spokenText: string;
}

export interface CoordinatorStatusSnapshot {
  isSpeaking: boolean;
  isPaused: boolean;
  queueLength: number;
  activeStream: SpeechStreamKind | null;
  hasDeferredNotification: boolean;
  hasReplayable: boolean;
  micActive: boolean;
  lastError: string | null;
}

export interface TtsCoordinatorDriver {
  speak: (
    item: CoordinatorQueueItem,
    onDone: () => void,
    onError: (reason?: string) => void
  ) => void;
  stop: () => void;
  scheduleTimer: (fn: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
  now: () => number;
  onBecameActive?: () => void;
  onBecameIdle?: () => void;
}

export class AudioSpeechCoordinator {
  private queue: CoordinatorQueueItem[] = [];
  private activeItem: CoordinatorQueueItem | null = null;
  private interruptedNotification: CoordinatorQueueItem | null = null;
  private lastSpokenRequest: SpeechQueueRequest | null = null;
  private isSpeaking = false;
  private isPaused = false;
  private micActive = false;
  private micCooldownUntil = 0;
  private lastTtsStoppedAt = 0;
  private lastError: string | null = null;
  private cooldownTimer: number | null = null;
  private statusListeners = new Set<(state: CoordinatorStatusSnapshot) => void>();
  private readonly echoCooldownMs: number;
  private readonly driver: TtsCoordinatorDriver;

  constructor(driver: TtsCoordinatorDriver, echoCooldownMs = 320) {
    this.driver = driver;
    this.echoCooldownMs = echoCooldownMs;
  }

  subscribe(fn: (state: CoordinatorStatusSnapshot) => void): () => void {
    this.statusListeners.add(fn);
    fn(this.getStatus());
    return () => this.statusListeners.delete(fn);
  }

  getStatus(): CoordinatorStatusSnapshot {
    return {
      isSpeaking: this.isSpeaking,
      isPaused: this.isPaused,
      queueLength: this.queue.length,
      activeStream: this.activeItem?.stream ?? null,
      hasDeferredNotification: this.interruptedNotification !== null,
      hasReplayable: this.lastSpokenRequest !== null,
      micActive: this.micActive,
      lastError: this.lastError,
    };
  }

  replayLast(): string | null {
    if (!this.lastSpokenRequest) return null;
    this.isPaused = false;
    return this.enqueue({ ...this.lastSpokenRequest });
  }

  getLastTtsStoppedAt(): number {
    return this.lastTtsStoppedAt;
  }

  getEchoCooldownRemainingMs(): number {
    if (this.isSpeaking) return this.echoCooldownMs;
    const elapsed = this.driver.now() - this.lastTtsStoppedAt;
    return Math.max(0, this.echoCooldownMs - elapsed);
  }

  private emitStatus(): void {
    const snap = this.getStatus();
    for (const fn of this.statusListeners) fn(snap);
  }

  setMicrophoneListening(active: boolean): void {
    if (this.cooldownTimer !== null) {
      this.driver.clearTimer(this.cooldownTimer);
      this.cooldownTimer = null;
    }

    this.micActive = active;
    if (active) {
      if (this.isSpeaking && this.activeItem) {
        if (this.activeItem.stream === 'notification' && !this.interruptedNotification) {
          this.interruptedNotification = this.activeItem;
        }
        this.activeItem = null;
        this.isSpeaking = false;
        this.lastTtsStoppedAt = this.driver.now();
        this.driver.stop();
      }
      this.emitStatus();
    } else {
      this.micCooldownUntil = this.driver.now() + this.echoCooldownMs;
      this.emitStatus();
      this.cooldownTimer = this.driver.scheduleTimer(() => {
        this.cooldownTimer = null;
        this.processNext();
      }, this.echoCooldownMs);
    }
  }

  enqueue(req: SpeechQueueRequest): string | null {
    if (!req.text || !req.text.trim()) return null;

    const stream = normalizeStreamKind(req.priority);
    const spokenText = normalizeTextForVietnameseSpeech(req.text);
    if (!spokenText.trim()) return null;

    // Avoid immediate duplicate notification stacking
    if (stream === 'notification') {
      const lastQueued = this.queue[this.queue.length - 1];
      if (
        (this.activeItem?.stream === 'notification' && this.activeItem.spokenText === spokenText) ||
        (lastQueued?.stream === 'notification' && lastQueued.spokenText === spokenText)
      ) {
        return null;
      }
    }

    const entry: CoordinatorQueueItem = {
      ...req,
      id: `TTS-${this.driver.now()}-${Math.random().toString(36).slice(2, 6)}`,
      stream,
      spokenText,
    };

    const incomingRank = PRIORITY_RANK[entry.priority] ?? 4;
    const activeRank = this.activeItem ? PRIORITY_RANK[this.activeItem.priority] ?? 4 : 99;

    // Interrupt lower-priority stream (e.g. critical interrupts all; assistant interrupts notification/validation, NOT another assistant sentence!)
    const shouldInterruptActive =
      this.isSpeaking &&
      this.activeItem !== null &&
      !this.micActive &&
      ((stream === 'critical' && this.activeItem.stream !== 'critical') ||
        (stream === 'assistant' && activeRank > 2));

    if (shouldInterruptActive && this.activeItem) {
      if (this.activeItem.stream === 'notification' && !this.interruptedNotification) {
        // Preserve unfinished notification to auto-resume after assistant reply finishes
        this.interruptedNotification = this.activeItem;
      } else if (this.activeItem.stream === 'validation') {
        this.queue.push(this.activeItem);
      }
      this.activeItem = null;
      this.isSpeaking = false;
      this.lastTtsStoppedAt = this.driver.now();
      this.driver.stop();
    }

    // Insert in strict priority order, FIFO within the same priority rank
    const insertIdx = this.queue.findIndex((q) => (PRIORITY_RANK[q.priority] ?? 4) > incomingRank);
    if (insertIdx === -1) {
      this.queue.push(entry);
    } else {
      this.queue.splice(insertIdx, 0, entry);
    }

    this.emitStatus();
    this.processNext();
    return entry.id;
  }

  pause(): void {
    if (this.isPaused) return;
    this.isPaused = true;
    if (this.isSpeaking && this.activeItem) {
      const current = this.activeItem;
      this.activeItem = null;
      this.isSpeaking = false;
      this.lastTtsStoppedAt = this.driver.now();
      if (current.stream === 'notification') {
        this.interruptedNotification = current;
      } else {
        this.queue.unshift(current);
      }
      this.driver.stop();
    }
    this.emitStatus();
  }

  resume(): void {
    if (!this.isPaused) {
      this.processNext();
      return;
    }
    this.isPaused = false;
    this.emitStatus();
    this.processNext();
  }

  cancelStream(target: 'notification' | 'assistant' | 'all'): void {
    if (target === 'all') {
      this.stopAll(true);
      return;
    }

    if (target === 'notification') {
      this.interruptedNotification = null;
    }
    this.queue = this.queue.filter((item) => item.stream !== target);

    if (this.isSpeaking && this.activeItem?.stream === target) {
      this.activeItem = null;
      this.isSpeaking = false;
      this.lastTtsStoppedAt = this.driver.now();
      this.driver.stop();
      this.emitStatus();
      this.processNext();
      return;
    }

    if (!this.isSpeaking && this.queue.length === 0 && !this.interruptedNotification) {
      this.driver.onBecameIdle?.();
    }
    this.emitStatus();
  }

  stopAll(clearQueue = true): void {
    if (this.cooldownTimer !== null) {
      this.driver.clearTimer(this.cooldownTimer);
      this.cooldownTimer = null;
    }
    if (clearQueue) {
      this.queue = [];
      this.interruptedNotification = null;
    }
    this.activeItem = null;
    this.isSpeaking = false;
    this.isPaused = false;
    this.lastTtsStoppedAt = this.driver.now();
    this.driver.stop();
    this.driver.onBecameIdle?.();
    this.emitStatus();
  }

  private processNext(): void {
    if (this.isPaused || this.isSpeaking || this.micActive) return;
    if (this.driver.now() < this.micCooldownUntil) return;

    // Restore unfinished notification only after all higher-priority items finish
    if (
      this.interruptedNotification &&
      !this.queue.some((q) => (PRIORITY_RANK[q.priority] ?? 4) < 4)
    ) {
      this.queue.unshift(this.interruptedNotification);
      this.interruptedNotification = null;
    }

    if (this.queue.length === 0) {
      this.driver.onBecameIdle?.();
      return;
    }

    const next = this.queue.shift()!;
    this.activeItem = next;
    this.lastSpokenRequest = {
      text: next.text,
      priority: next.priority,
      rate: next.rate,
      volume: next.volume,
      voiceId: next.voiceId,
    };
    this.isSpeaking = true;
    this.lastError = null;
    this.driver.onBecameActive?.();
    this.emitStatus();

    const complete = (errMsg?: string) => {
      if (this.activeItem?.id !== next.id) return;
      this.activeItem = null;
      this.isSpeaking = false;
      this.lastTtsStoppedAt = this.driver.now();
      if (errMsg) {
        this.lastError = errMsg;
      }
      this.emitStatus();
      next.onDone?.();
      this.processNext();
    };

    try {
      this.driver.speak(
        next,
        () => complete(),
        (reason) => complete(reason || 'Lỗi phát giọng đọc TTS')
      );
    } catch (err: unknown) {
      complete(err instanceof Error ? err.message : 'Lỗi bộ phát TTS');
    }
  }
}
