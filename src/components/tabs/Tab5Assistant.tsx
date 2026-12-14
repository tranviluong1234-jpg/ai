import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  VolumeX,
  Pause,
  Play,
  BellOff,
  Trash2,
  CheckCircle2,
  XCircle,
  Music2,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { GlassButton } from '../glass/LiquidGlassUI';
import { SilverStudioMic3D } from '../glass/Icons3D';
import {
  speechController,
  triggerGentleVibration,
  ttsManager,
  VOICE_PRESETS,
} from '../../core/bridge/nativeBridge';
import {
  executeConfirmedAction,
  processAssistantCommand,
  type AssistantPendingAction,
} from '../../core/ai/assistantEngine';
import { mediaManager, type MediaState } from '../../core/media/mediaManager';
import { appErrorManager } from '../../core/errors/appErrorManager';
import { repository } from '../../core/db/repository';
import { formatVND } from '../../core/money/viMoneyReader';
import type {
  AppSettings,
  AssistantConversation,
  NotificationHistory,
  Order,
  Product,
  TabId,
  WarrantyRecord,
} from '../../types/domain';

interface Tab5AssistantProps {
  conversations: AssistantConversation[];
  orders: Order[];
  products: Product[];
  warranties: WarrantyRecord[];
  notifications: NotificationHistory[];
  settings: AppSettings;
  isBottomNavHidden?: boolean;
  onNavigateTab: (tab: TabId) => void;
  onOpenWebUrl: (url: string) => void;
}

const BASE_SUGGESTIONS = [
  'Xem doanh thu, lợi nhuận và công nợ',
  'Kiểm tra kho máy còn hàng',
  'Đọc 3 thông báo gần nhất',
  'Dự báo thời tiết hôm nay',
  'Phát nhạc không lời thư giãn',
  'Tạo đơn hàng máy may da Juki 18 triệu',
];

export const Tab5Assistant: React.FC<Tab5AssistantProps> = ({
  conversations,
  orders,
  products,
  warranties,
  notifications,
  settings,
  isBottomNavHidden = false,
  onNavigateTab,
  onOpenWebUrl,
}) => {
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [wakeWordDraft, setWakeWordDraft] = useState(settings.wakeWord);
  const [pendingAction, setPendingAction] = useState<AssistantPendingAction | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const [ttsStatus, setTtsStatus] = useState(() => ttsManager.getStatus());
  const [mediaState, setMediaState] = useState<MediaState>(() => mediaManager.getState());
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const [viewportKeyboardGap, setViewportKeyboardGap] = useState(0);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setWakeWordDraft(settings.wakeWord);
  }, [settings.wakeWord]);

  useEffect(() => {
    const unsubTts = ttsManager.subscribe(setTtsStatus);
    const unsubMedia = mediaManager.subscribe(setMediaState);
    return () => {
      unsubTts();
      unsubMedia();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const syncViewport = () => {
      const gap = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setViewportKeyboardGap(gap > 80 ? gap : 0);
    };
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, []);

  useEffect(() => {
    if (conversations.length === 0 && !isThinking) return;
    const box = chatScrollRef.current;
    if (box) {
      box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }, [conversations.length, isThinking]);

  // Dynamic smart suggestions computed from user habits + real SQLite operational records
  const smartHabitSuggestions = useMemo(() => {
    const list: string[] = [];

    // 1. Recurring user intent from conversation history
    const freqMap = new Map<string, number>();
    for (const c of conversations) {
      if (c.role === 'user' && c.text.trim().length >= 5) {
        const clean = c.text.trim();
        freqMap.set(clean, (freqMap.get(clean) ?? 0) + 1);
      }
    }
    const topRepeated = Array.from(freqMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([text]) => text);
    for (const q of topRepeated) {
      if (!list.includes(q)) list.push(q);
    }

    // 2. Unread notifications waiting
    const unreadNotifs = notifications.filter((n) => !n.isRead).length;
    if (unreadNotifs > 0) {
      list.push(`Đọc ${Math.min(5, unreadNotifs)} thông báo mới chưa đọc`);
    }

    // 3. Real unpaid customer debt
    const totalDebt = orders
      .filter((o) => !o.isQuote && o.status !== 'cancelled')
      .reduce((sum, o) => sum + Math.max(0, o.debtAmount), 0);
    if (totalDebt > 0) {
      list.push(`Kiểm tra công nợ đang còn (${formatVND(totalDebt)})`);
    }

    // 4. Expiring warranties within 30 days
    const expWar = warranties.filter((w) => {
      const diff = (new Date(w.endDate).getTime() - Date.now()) / 86_400_000;
      return diff >= 0 && diff <= 30;
    });
    if (expWar.length > 0) {
      list.push(`Xem ${expWar.length} máy sắp hết bảo hành`);
    }

    // 5. Stock aging or top machine brand in stock
    const inStockBrands = products.filter((p) => p.status === 'in_stock' && p.brand.trim());
    if (inStockBrands.length > 0) {
      const brand = inStockBrands[0].brand;
      list.push(`Kiểm tra máy ${brand} còn trong kho`);
    }

    for (const base of BASE_SUGGESTIONS) {
      if (list.length >= 6) break;
      if (!list.includes(base)) list.push(base);
    }

    return list.slice(0, 6);
  }, [conversations, notifications, orders, warranties, products]);

  const submitCommand = async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    setInput('');
    setVoiceError('');
    setIsThinking(true);

    try {
      await repository.addConversation({
        role: 'user',
        text,
        timestamp: new Date().toISOString(),
      });

      const res = await processAssistantCommand(text);
      await repository.addConversation({
        role: 'assistant',
        text: res.replyText,
        intent: res.intent,
        actionSummary: res.actionSummary,
        timestamp: new Date().toISOString(),
      });

      triggerGentleVibration(20);
      ttsManager.enqueue({
        text: res.replyText,
        priority: 'assistant',
        rate: settings.ttsRate,
        volume: settings.ttsVolume,
        voiceId: settings.ttsVoiceId,
      });

      if (res.pendingConfirmation) {
        setPendingAction(res.pendingConfirmation);
      }
      if (res.openUrlInWebTab) {
        onOpenWebUrl(res.openUrlInWebTab);
      }
      if (res.navigateToTab) {
        onNavigateTab(res.navigateToTab);
      }
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Trợ lý AI', err, {
        fallbackAction: 'xử lý câu lệnh trợ lý',
        settings,
        priority: 'critical',
      });
      setVoiceError(entry.userMessage);
    } finally {
      setIsThinking(false);
    }
  };

  const toggleMic = () => {
    if (isListening) {
      speechController.stopListening();
      setIsListening(false);
      return;
    }
    setVoiceError('');
    const started = speechController.startListening({
      wakeWord: settings.wakeWord,
      onTranscript: (text, isFinal) => {
        setInput(text);
        if (isFinal && text.trim()) {
          setIsListening(false);
          speechController.stopListening();
          void submitCommand(text);
        }
      },
      onWakeWordDetected: () => {
        triggerGentleVibration(35);
      },
      onError: (msg) => {
        setVoiceError(msg);
        setIsListening(false);
        appErrorManager.reportValidation('Micro Trợ lý', msg, msg, settings, true);
      },
      onEnd: () => {
        setIsListening(false);
      },
    });
    if (started) {
      setIsListening(true);
    } else {
      const reason = speechController.getSupportReason();
      setVoiceError(reason);
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    try {
      const outcome = await executeConfirmedAction(action);
      const msg =
        typeof outcome === 'string'
          ? outcome
          : `Đã lưu ${outcome.isQuote ? 'báo giá' : 'đơn hàng'} ${outcome.orderCode}.`;
      await repository.addConversation({
        role: 'assistant',
        text: msg,
        intent: 'confirmed_action',
        timestamp: new Date().toISOString(),
      });
      ttsManager.enqueue({
        text: msg,
        priority: 'assistant',
        rate: settings.ttsRate,
        volume: settings.ttsVolume,
        voiceId: settings.ttsVoiceId,
      });
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Xác nhận thao tác AI', err, {
        fallbackAction: 'lưu thao tác từ Trợ lý',
        settings,
        priority: 'critical',
      });
      setVoiceError(entry.userMessage);
    }
  };

  const micStatusLabel = isListening
    ? 'Đang lắng nghe giọng nói...'
    : speechController.isSupported()
      ? 'Sẵn sàng — Chạm quả cầu 3D để nói'
      : 'Chờ nhập lệnh (Preview chưa hỗ trợ Micro trình duyệt)';

  const ttsStatusLabel = ttsStatus.isSpeaking
    ? ttsStatus.activeStream === 'notification'
      ? 'Đang đọc thông báo...'
      : ttsStatus.activeStream === 'assistant'
        ? 'Trợ lý đang trả lời...'
        : 'Đang đọc tiếng Việt...'
    : ttsStatus.isPaused
      ? 'Đang tạm dừng đọc'
      : ttsStatus.hasDeferredNotification
        ? 'Có thông báo chờ đọc tiếp'
        : 'Sẵn sàng (1 hàng đợi chuẩn)';

  const mediaStatusLabel = mediaState.isPlaying
    ? `Đang phát: ${mediaState.title || 'Media'}`
    : mediaState.pausedByTts
      ? `Tạm dừng nhạc nhường TTS · ${mediaState.title || 'Media'}`
      : `Đã dừng · Âm lượng ${Math.round(mediaState.volume * 100)}%`;

  const isTouchLike =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches || window.innerWidth < 768);
  const keyboardRaised = Boolean(
    isBottomNavHidden || viewportKeyboardGap > 0 || (isTouchLike && isComposerFocused)
  );

  return (
    <div className="space-y-3 pb-4">
      {/* Clean Borderless 3D Liquid Glass Hero (no heavy blue container box) */}
      <div className="pt-1 pb-2 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900">
              Trợ lý AI Vĩ Lương
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-600">
              Từ khóa đánh thức: <strong className="text-slate-900">{settings.wakeWord}</strong> · Giọng nói &amp; Điều phối 9 tab
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {!ttsStatus.isSpeaking && !ttsStatus.isPaused && ttsStatus.hasReplayable && (
              <GlassButton size="sm" onClick={() => ttsManager.replayLast()}>
                <RotateCcw className="w-3.5 h-3.5" />
                Phát lại
              </GlassButton>
            )}
            {(ttsStatus.isSpeaking || ttsStatus.isPaused) && (
              <GlassButton
                size="sm"
                selected
                onClick={() => (ttsStatus.isPaused ? ttsManager.resume() : ttsManager.pause())}
              >
                {ttsStatus.isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {ttsStatus.isPaused ? 'Tiếp tục' : 'Tạm dừng'}
              </GlassButton>
            )}
            {(ttsStatus.activeStream === 'notification' || ttsStatus.hasDeferredNotification) && (
              <GlassButton size="sm" onClick={() => ttsManager.cancelStream('notification')}>
                <BellOff className="w-3.5 h-3.5" />
                Dừng TB
              </GlassButton>
            )}
            <GlassButton size="sm" onClick={() => ttsManager.stopAll(true)}>
              <VolumeX className="w-3.5 h-3.5" />
              Dừng nói
            </GlassButton>
            <GlassButton
              size="sm"
              onClick={() => {
                if (conversations.length > 0) void repository.clearConversations();
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa chat
            </GlassButton>
          </div>
        </div>

        {/* 3D Water-Droplet Sphere Orb + Animated 3D Pulse Rings + Left-to-Right Orbital Musical Notes */}
        <div className="relative flex flex-col items-center justify-center pt-1 pb-1">
          <div className="relative flex items-center justify-center w-52 h-36">
            {isListening && (
              <>
                <span className="orb-ring-pulse absolute w-28 h-28 rounded-full border-2 border-sky-400/80 pointer-events-none" />
                <span
                  className="orb-ring-pulse absolute w-28 h-28 rounded-full border-2 border-cyan-400/75 pointer-events-none"
                  style={{ animationDelay: '0.6s' }}
                />
                <span
                  className="orb-ring-pulse absolute w-28 h-28 rounded-full border border-sky-300/65 pointer-events-none"
                  style={{ animationDelay: '1.2s' }}
                />
                <span
                  className="note-orbit-ltr absolute text-sky-600 drop-shadow-[0_2px_8px_rgba(56,189,248,0.65)] pointer-events-none select-none flex items-center gap-1"
                  aria-hidden="true"
                >
                  <Music2 className="w-4 h-4 text-amber-500" />
                  <span className="text-sm font-bold">♪</span>
                </span>
                <span
                  className="note-orbit-ltr absolute text-sky-700 drop-shadow-[0_2px_8px_rgba(14,165,233,0.55)] pointer-events-none select-none flex items-center gap-1"
                  style={{ animationDelay: '0.9s' }}
                  aria-hidden="true"
                >
                  <span className="text-base font-bold">♫</span>
                </span>
                <span
                  className="note-orbit-ltr absolute text-cyan-600 drop-shadow-[0_2px_8px_rgba(56,189,248,0.55)] pointer-events-none select-none"
                  style={{ animationDelay: '1.8s' }}
                  aria-hidden="true"
                >
                  <Music2 className="w-3.5 h-3.5 text-sky-600" />
                </span>
              </>
            )}

            <button
              type="button"
              onClick={toggleMic}
              onMouseDown={() => triggerGentleVibration(15)}
              aria-label={isListening ? 'Đang nghe lệnh — chạm để dừng' : 'Chạm quả cầu 3D để bật Micro'}
              className={`liquid-ai-orb w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center cursor-pointer transition-transform duration-200 active:scale-95 ${
                isListening ? 'orb-listening-3d scale-105 ring-4 ring-sky-300/80' : 'hover:scale-105'
              }`}
            >
              <SilverStudioMic3D className="w-16 h-16 sm:w-[70px] sm:h-[70px] relative z-10 drop-shadow-[0_4px_10px_rgba(15,23,42,0.28)]" />
            </button>
          </div>

          <p className="text-center text-xs sm:text-sm font-bold text-slate-800">
            {isListening
              ? 'Đang lắng nghe tiếng Việt... Hãy nói lệnh của bạn'
              : isThinking
                ? 'Trợ lý đang suy nghĩ và kiểm tra dữ liệu thực tế...'
                : 'Chạm quả cầu 3D để bật Micro hoặc chọn gợi ý bên dưới'}
          </p>

          {isListening && (
            <div className="flex items-center justify-center gap-1.5 h-7 mt-1.5" aria-label="Sóng âm thanh đang hoạt động">
              {[0, 0.1, 0.22, 0.06, 0.18, 0.12, 0.26, 0.08, 0.16].map((delay, i) => (
                <span
                  key={i}
                  className="voice-bar w-1.5 h-6 rounded-full bg-sky-500 shadow-[0_0_8px_rgba(14,165,233,0.65)] inline-block"
                  style={{ animationDelay: `${delay}s` }}
                />
              ))}
            </div>
          )}

          {/* Compact Translucent Frosted Status Strip */}
          <div className="w-full mt-2.5 liquid-glass-card rounded-2xl px-3.5 py-2 text-[11px] sm:text-xs text-slate-700 space-y-0.5">
            <div className="truncate">
              <strong className="text-slate-900">Mic:</strong> {micStatusLabel}
            </div>
            <div className="truncate">
              <strong className="text-slate-900">TTS:</strong> {ttsStatusLabel}
            </div>
            <div className="truncate">
              <strong className="text-slate-900">Nhạc:</strong> {mediaStatusLabel}
            </div>
          </div>

          {voiceError && (
            <div className="w-full mt-2 text-xs font-medium text-rose-900 bg-rose-50/95 px-3 py-2 rounded-2xl border border-rose-200">
              {voiceError}
            </div>
          )}
        </div>

        {/* Compact Wake Word & TTS Voice Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={wakeWordDraft}
              onChange={(e) => setWakeWordDraft(e.target.value)}
              placeholder="Từ khóa đánh thức"
              className="flex-1 min-w-0 rounded-xl bg-white/90 border border-white px-3 py-1.5 text-xs font-semibold text-slate-900 min-h-[38px]"
            />
            <GlassButton
              size="sm"
              selected
              onClick={() =>
                void repository.saveSettings({
                  ...settings,
                  wakeWord: wakeWordDraft.trim() || 'OK trợ lý',
                })
              }
            >
              Lưu từ khóa
            </GlassButton>
          </div>
          <select
            value={settings.ttsVoiceId}
            onChange={(e) =>
              void repository.saveSettings({ ...settings, ttsVoiceId: e.target.value })
            }
            className="rounded-xl bg-white/90 border border-white text-slate-900 px-3 py-1.5 text-xs font-semibold min-h-[38px]"
          >
            {VOICE_PRESETS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pending Confirmation Gate */}
      {pendingAction && (
        <div className="liquid-glass-card rounded-3xl p-3.5 border-2 border-amber-400/70 space-y-2">
          <div className="font-display font-bold text-sm text-slate-900">
            Xác nhận thao tác dữ liệu
          </div>
          <p className="text-xs sm:text-sm text-slate-700">{pendingAction.summary}</p>
          <div className="flex items-center gap-2">
            <GlassButton size="sm" selected onClick={() => void handleConfirmAction()}>
              <CheckCircle2 className="w-4 h-4" />
              Xác nhận thực hiện
            </GlassButton>
            <GlassButton size="sm" onClick={() => setPendingAction(null)}>
              <XCircle className="w-4 h-4" />
              Hủy bỏ
            </GlassButton>
          </div>
        </div>
      )}

      {/* Smart Habit-Based Suggestions derived from real SQLite data */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 px-1">
          <Sparkles className="w-3.5 h-3.5 text-sky-600" />
          <span>Gợi ý thông minh theo thói quen &amp; số liệu thực tế</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {smartHabitSuggestions.map((q) => (
            <GlassButton key={q} size="sm" onClick={() => void submitCommand(q)}>
              {q}
            </GlassButton>
          ))}
        </div>
      </div>

      {/* Conversation History */}
      <div className="liquid-glass-card rounded-3xl p-3.5 sm:p-4 space-y-2.5">
        <div ref={chatScrollRef} className="max-h-[280px] overflow-y-auto space-y-2 pr-1">
          {conversations.length === 0 ? (
            <div className="text-xs sm:text-sm text-slate-600 text-center py-4">
              Xin chào! Bạn có thể hỏi doanh thu, tồn kho, bảo hành, đọc thông báo, tìm đường hoặc tạo đơn hàng bằng giọng nói hoặc văn bản.
            </div>
          ) : (
            conversations.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'liquid-glass-active text-white'
                      : 'bg-white/90 border border-white text-slate-900'
                  }`}
                >
                  <div className="whitespace-pre-line">{msg.text}</div>
                  <div
                    className={`text-[10px] mt-1 ${
                      msg.role === 'user' ? 'text-white/80' : 'text-slate-500'
                    }`}
                  >
                    {new Date(msg.timestamp).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {msg.actionSummary ? ` · ${msg.actionSummary}` : ''}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Keyboard-aware Liquid Glass Composer Bar (sticky above bottom nav normally; fixed above keyboard when mobile soft keyboard is open) */}
      <div
        className={`transition-all duration-150 ${
          keyboardRaised
            ? 'fixed left-0 right-0 z-50 px-3 sm:px-6'
            : 'sticky bottom-[calc(86px+env(safe-area-inset-bottom))] z-30 pt-1'
        }`}
        style={
          keyboardRaised
            ? { bottom: `${Math.max(8, viewportKeyboardGap + 8)}px` }
            : undefined
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitCommand(input);
          }}
          className="max-w-6xl mx-auto liquid-floating-bubble rounded-2xl p-2 flex items-center gap-2"
        >
          <input
            ref={chatInputRef}
            type="text"
            placeholder="Nhập lệnh hoặc hỏi Trợ lý Vĩ Lương..."
            value={input}
            onFocus={() => setIsComposerFocused(true)}
            onBlur={() => {
              window.setTimeout(() => setIsComposerFocused(false), 120);
            }}
            onChange={(e) => setInput(e.target.value)}
            className="flex-1 min-w-0 rounded-xl bg-white/95 border border-white px-3.5 py-2 text-sm text-slate-900 min-h-[42px]"
          />
          <GlassButton type="submit" selected disabled={isThinking}>
            <Send className="w-4 h-4" />
            Gửi
          </GlassButton>
        </form>
      </div>
    </div>
  );
};
