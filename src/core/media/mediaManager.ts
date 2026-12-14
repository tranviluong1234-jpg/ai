import { getNativeBridge, isNativeAndroidApk } from '../bridge/runtimeEnv';

export type MediaKind = 'audio' | 'video' | 'youtube';
export type WebWorkspaceMode = 'music' | 'video' | 'maps' | 'browser' | 'products';

export interface MediaSearchTrack {
  videoId: string;
  title: string;
  embedUrl: string;
  watchUrl: string;
  thumbnail: string;
}

export interface BackgroundCapability {
  supported: boolean;
  inAppSupported: boolean;
  osBackgroundSupported: boolean;
  message: string;
}

export interface MediaState {
  activeKind: MediaKind | null;
  viewMode: WebWorkspaceMode;
  viewHistory: WebWorkspaceMode[];
  sourceUrl: string;
  watchUrl?: string;
  title: string;
  isPlaying: boolean;
  userManuallyPaused: boolean;
  pausedByTts: boolean;
  backgroundMode: boolean;
  minimized: boolean;
  backgroundNotice: string;
  currentTime: number;
  duration: number;
  volume: number;
  playlist: MediaSearchTrack[];
  currentTrackIndex: number;
  webUrl: string;
  externalUrl: string;
  queryLabel: string;
  productSearchQuery: string;
}

export function normalizeMediaSearchText(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function toPlayableYouTubeEmbedUrl(videoIdOrUrl: string): string {
  const idMatch =
    videoIdOrUrl.match(/(?:embed\/|watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/) ||
    (/^([a-zA-Z0-9_-]{11})$/.test(videoIdOrUrl) ? [videoIdOrUrl, videoIdOrUrl] : null);
  const videoId = idMatch?.[1];
  if (!videoId) return videoIdOrUrl;
  // Never rewrite full video to Shorts or muted preview; keep JS API enabled for pause/resume without reloading
  return `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&enablejsapi=1&playsinline=1`;
}

export function toEmbeddableMapsUrl(
  target: string | { lat: number; lng: number; label?: string }
): { embedUrl: string; externalUrl: string } {
  if (typeof target !== 'string') {
    const coords = `${target.lat},${target.lng}`;
    return {
      embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(coords)}&z=15&output=embed`,
      externalUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords)}`,
    };
  }
  const clean = target.trim() || 'TP Hồ Chí Minh';
  return {
    embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(clean)}&output=embed`,
    externalUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`,
  };
}

export function detectWebViewMode(input: string, intentHint?: string): WebWorkspaceMode {
  const hint = normalizeMediaSearchText(intentHint || '');
  if (hint === 'music' || hint === 'media_music') return 'music';
  if (hint === 'video' || hint === 'media_video') return 'video';
  if (hint === 'maps' || hint === 'maps_search' || hint === 'gps_locate') return 'maps';
  if (hint === 'products' || hint === 'product_search') return 'products';
  if (hint === 'browser' || hint === 'web_search') return 'browser';

  const raw = String(input || '').trim();
  const norm = normalizeMediaSearchText(raw);

  if (
    /maps\.google\.|google\.com\/maps|openstreetmap|chi duong|tim duong|ban do|vi tri|toa do/i.test(raw) ||
    /(chi duong|tim duong|ban do|vi tri|google map)/i.test(norm)
  ) {
    return 'maps';
  }
  if (
    /(xem phim|mo video|phat video|xem video|clip|youtube\.com\/watch)/i.test(norm) ||
    /\.(mp4|webm|m3u8)(\?|$)/i.test(raw)
  ) {
    return 'video';
  }
  if (
    /(nghe nhac|phat nhac|mo nhac|bai hat|ca nhac|audio|spotify|zingmp3)/i.test(norm) ||
    /\.(mp3|wav|aac|ogg|flac)(\?|$)/i.test(raw)
  ) {
    return 'music';
  }
  if (
    /(san pham|may may|may cat|may dap|may ep|ban ui|kho may|bao gia may|juki|brother|jack)/i.test(norm) &&
    !/^https?:\/\//i.test(raw)
  ) {
    return 'products';
  }
  return 'browser';
}

export function evaluateBackgroundPlaybackCapability(
  kind: MediaKind | null,
  isNativeApk: boolean
): BackgroundCapability {
  if (!kind) {
    return {
      supported: false,
      inAppSupported: false,
      osBackgroundSupported: false,
      message: 'Chưa có bài nhạc hoặc video nào đang phát để chuyển sang nghe nền.',
    };
  }
  if (kind === 'audio') {
    return {
      supported: true,
      inAppSupported: true,
      osBackgroundSupported: true,
      message: isNativeApk
        ? 'Đang phát nhạc nền liên tục và giữ nguyên vị trí bài hát khi chuyển tab.'
        : 'Đang phát nhạc nền khi chuyển tab trong ứng dụng (giữ nguyên bài & vị trí phát).',
    };
  }
  if (kind === 'video') {
    return {
      supported: true,
      inAppSupported: true,
      osBackgroundSupported: isNativeApk,
      message: isNativeApk
        ? 'Đang giữ nguyên video & vị trí phát ở chế độ nghe nền trong ứng dụng.'
        : 'Đang giữ nguyên video & vị trí phát khi chuyển tab trong ứng dụng.',
    };
  }
  // YouTube iframe embed: keeps playing cleanly across internal tab switches inside the single mounted host,
  // but browser/YouTube OS policies suspend iframe audio when switching away from the browser/device screen.
  return {
    supported: true,
    inAppSupported: true,
    osBackgroundSupported: false,
    message: isNativeApk
      ? 'Đang giữ nguyên bài YouTube trong ứng dụng (nguồn YouTube nhúng có thể tạm dừng nếu tắt màn hình hoặc rời app).'
      : 'Đang giữ nguyên bài YouTube khi chuyển tab. Lưu ý: nguồn YouTube nhúng không hỗ trợ phát khi rời khỏi trình duyệt/tắt màn hình.',
  };
}

class UnifiedMediaManager {
  private audioEl: HTMLAudioElement | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private youtubeIframeEl: HTMLIFrameElement | null = null;
  private wasPlayingBeforeTts = false;
  private state: MediaState = {
    activeKind: null,
    viewMode: 'browser',
    viewHistory: [],
    sourceUrl: '',
    watchUrl: undefined,
    title: '',
    isPlaying: false,
    userManuallyPaused: false,
    pausedByTts: false,
    backgroundMode: false,
    minimized: false,
    backgroundNotice: '',
    currentTime: 0,
    duration: 0,
    volume: 0.75,
    playlist: [],
    currentTrackIndex: 0,
    webUrl: 'https://www.google.com/webhp?igu=1',
    externalUrl: 'https://www.google.com/webhp?igu=1',
    queryLabel: 'Google Search',
    productSearchQuery: '',
  };
  private listeners = new Set<(s: MediaState) => void>();

  subscribe(fn: (s: MediaState) => void): () => void {
    this.listeners.add(fn);
    fn({ ...this.state });
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const snap = { ...this.state };
    for (const fn of this.listeners) fn(snap);
  }

  getState(): MediaState {
    return { ...this.state };
  }

  registerVideoElement(el: HTMLVideoElement | null): void {
    this.videoEl = el;
    if (el) {
      el.volume = this.state.volume;
      if (this.state.activeKind === 'video' && this.state.sourceUrl && el.src !== this.state.sourceUrl) {
        el.src = this.state.sourceUrl;
        if (this.state.currentTime > 0) {
          try {
            el.currentTime = this.state.currentTime;
          } catch {
            // ignore before metadata
          }
        }
      }
    }
  }

  registerYouTubeIframe(el: HTMLIFrameElement | null): void {
    this.youtubeIframeEl = el;
  }

  private sendYouTubeCommand(func: 'playVideo' | 'pauseVideo' | 'mute' | 'unMute'): void {
    if (!this.youtubeIframeEl?.contentWindow) return;
    try {
      this.youtubeIframeEl.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args: '' }),
        '*'
      );
    } catch {
      // ignore cross-origin postMessage rejection
    }
  }

  private updateMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      if (this.state.activeKind && typeof window !== 'undefined' && 'MediaMetadata' in window) {
        ms.metadata = new window.MediaMetadata({
          title: this.state.title || 'Vĩ Lương Media',
          artist: 'Trợ lý Vĩ Lương Business',
          album: this.state.viewMode === 'video' ? 'Trình phát Video' : 'Trình phát Nhạc',
        });
      }
      ms.playbackState = this.state.isPlaying ? 'playing' : 'paused';
      ms.setActionHandler('play', () => {
        if (!this.state.isPlaying) this.togglePlayPause(true);
      });
      ms.setActionHandler('pause', () => {
        if (this.state.isPlaying) this.togglePlayPause(true);
      });
    } catch {
      // ignore unsupported MediaSession actions
    }
  }

  private requestNativeFocus(): void {
    try {
      getNativeBridge()?.requestMediaAudioFocus?.();
    } catch {
      // ignore non-native bridge errors
    }
  }

  private abandonNativeFocus(): void {
    try {
      getNativeBridge()?.abandonMediaAudioFocus?.();
    } catch {
      // ignore non-native bridge errors
    }
  }

  private pushHistory(nextMode: WebWorkspaceMode): void {
    if (this.state.viewMode !== nextMode) {
      this.state.viewHistory = [...this.state.viewHistory.slice(-8), this.state.viewMode];
    }
  }

  openWorkspaceMode(
    mode: WebWorkspaceMode,
    opts?: {
      webUrl?: string;
      externalUrl?: string;
      queryLabel?: string;
      productSearchQuery?: string;
    }
  ): void {
    this.pushHistory(mode);
    this.state.viewMode = mode;
    if (opts?.webUrl) this.state.webUrl = opts.webUrl;
    if (opts?.externalUrl) this.state.externalUrl = opts.externalUrl;
    if (opts?.queryLabel) this.state.queryLabel = opts.queryLabel;
    if (typeof opts?.productSearchQuery === 'string') {
      this.state.productSearchQuery = opts.productSearchQuery;
    }
    if ((mode === 'browser' || mode === 'maps' || mode === 'products') && this.state.activeKind) {
      // Keep active media running seamlessly in minimized mini-bar rather than restarting/destroying it
      this.state.minimized = true;
    } else if (mode === 'music' || mode === 'video') {
      this.state.minimized = false;
    }
    this.emit();
  }

  goBackMode(): void {
    const prev = this.state.viewHistory[this.state.viewHistory.length - 1];
    if (prev) {
      this.state.viewHistory = this.state.viewHistory.slice(0, -1);
      this.state.viewMode = prev;
      if (prev === 'music' || prev === 'video') {
        this.state.minimized = false;
      } else if (this.state.activeKind) {
        this.state.minimized = true;
      }
    } else {
      this.state.viewMode = 'browser';
      if (this.state.activeKind) {
        this.state.minimized = true;
      }
    }
    this.emit();
  }

  playAudio(url: string, title: string, opts?: { minimize?: boolean }): void {
    this.closeVideoOnly();
    this.requestNativeFocus();

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.addEventListener('timeupdate', () => {
        if (!this.audioEl) return;
        this.state.currentTime = this.audioEl.currentTime;
        this.state.duration = Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0;
        this.emit();
      });
      this.audioEl.addEventListener('ended', () => {
        this.state.isPlaying = false;
        this.abandonNativeFocus();
        this.emit();
      });
    }

    if (this.state.sourceUrl !== url || this.state.activeKind !== 'audio') {
      this.audioEl.src = url;
      this.state.currentTime = 0;
    }
    this.pushHistory('music');
    this.audioEl.volume = this.state.volume;
    this.state.activeKind = 'audio';
    this.state.viewMode = 'music';
    this.state.sourceUrl = url;
    this.state.watchUrl = undefined;
    this.state.title = title;
    this.state.userManuallyPaused = false;
    this.state.pausedByTts = false;
    this.state.minimized = Boolean(opts?.minimize);
    this.state.backgroundNotice = '';
    void this.audioEl
      .play()
      .then(() => {
        this.state.isPlaying = true;
        this.updateMediaSession();
        this.emit();
      })
      .catch(() => {
        this.state.isPlaying = false;
        this.emit();
      });
    this.emit();
  }

  playVideo(url: string, title: string): void {
    this.stopAudioOnly();
    this.closeVideoOnly();
    this.requestNativeFocus();

    this.pushHistory('video');
    this.state.activeKind = 'video';
    this.state.viewMode = 'video';
    this.state.sourceUrl = url;
    this.state.watchUrl = undefined;
    this.state.title = title;
    this.state.userManuallyPaused = false;
    this.state.pausedByTts = false;
    this.state.minimized = false;
    this.state.backgroundNotice = '';
    this.state.currentTime = 0;
    this.state.duration = 0;
    this.state.isPlaying = true;
    this.updateMediaSession();
    this.emit();

    if (this.videoEl) {
      this.videoEl.src = url;
      this.videoEl.loop = false;
      this.videoEl.volume = this.state.volume;
      void this.videoEl.play().catch(() => {
        this.state.isPlaying = false;
        this.emit();
      });
    }
  }

  playYouTubeTrack(
    track: MediaSearchTrack,
    playlist: MediaSearchTrack[] = [],
    preferredMode: 'music' | 'video' = 'music'
  ): void {
    this.stopAudioOnly();
    this.closeVideoOnly();
    this.requestNativeFocus();

    const safePlaylist = playlist.length > 0 ? playlist : [track];
    const normalizedEmbed = toPlayableYouTubeEmbedUrl(track.embedUrl || track.videoId);
    const idx = Math.max(
      0,
      safePlaylist.findIndex((t) => t.videoId === track.videoId)
    );

    this.pushHistory(preferredMode);
    this.state.activeKind = 'youtube';
    this.state.viewMode = preferredMode;
    this.state.sourceUrl = normalizedEmbed;
    this.state.watchUrl = track.watchUrl;
    this.state.title = track.title;
    this.state.isPlaying = true;
    this.state.userManuallyPaused = false;
    this.state.pausedByTts = false;
    this.state.minimized = false;
    this.state.backgroundNotice = '';
    this.state.currentTime = 0;
    this.state.duration = 0;
    this.state.playlist = safePlaylist.map((t) => ({
      ...t,
      embedUrl: toPlayableYouTubeEmbedUrl(t.embedUrl || t.videoId),
    }));
    this.state.currentTrackIndex = idx;
    this.updateMediaSession();
    this.emit();
  }

  playPlaylistStep(delta: 1 | -1): void {
    if (this.state.playlist.length <= 1) return;
    const len = this.state.playlist.length;
    const nextIdx = (this.state.currentTrackIndex + delta + len) % len;
    const track = this.state.playlist[nextIdx];
    if (!track) return;
    const mode = this.state.viewMode === 'video' ? 'video' : 'music';
    this.playYouTubeTrack(track, this.state.playlist, mode);
  }

  enterBackgroundMode(): BackgroundCapability & { ok: boolean } {
    const cap = evaluateBackgroundPlaybackCapability(
      this.state.activeKind,
      isNativeAndroidApk()
    );
    if (!cap.inAppSupported || !this.state.activeKind) {
      this.state.backgroundNotice = cap.message;
      this.emit();
      return { ...cap, ok: false };
    }
    // Preserve exact activeKind, sourceUrl, currentTime, playlist & track without re-searching!
    this.state.backgroundMode = true;
    this.state.minimized = true;
    this.state.backgroundNotice = cap.message;
    this.emit();
    return { ...cap, ok: cap.osBackgroundSupported || cap.inAppSupported };
  }

  setMinimized(minimized: boolean): void {
    if (this.state.minimized === minimized) return;
    this.state.minimized = minimized;
    if (!minimized && this.state.activeKind) {
      this.state.viewMode = this.state.activeKind === 'video' ? 'video' : 'music';
    }
    this.emit();
  }

  expandPlayer(): void {
    if (!this.state.activeKind) return;
    this.state.minimized = false;
    this.state.viewMode = this.state.activeKind === 'video' ? 'video' : 'music';
    this.emit();
  }

  syncVideoProgress(currentTime: number, duration: number, isPlaying: boolean): void {
    this.state.currentTime = currentTime;
    this.state.duration = Number.isFinite(duration) ? duration : 0;
    this.state.isPlaying = isPlaying;
    this.updateMediaSession();
    this.emit();
  }

  togglePlayPause(isUserAction = true): void {
    if (this.state.activeKind === 'audio' && this.audioEl) {
      if (this.audioEl.paused) {
        this.state.userManuallyPaused = false;
        this.state.pausedByTts = false;
        this.requestNativeFocus();
        void this.audioEl.play();
        this.state.isPlaying = true;
      } else {
        this.audioEl.pause();
        this.state.isPlaying = false;
        if (isUserAction) this.state.userManuallyPaused = true;
      }
      this.updateMediaSession();
      this.emit();
    } else if (this.state.activeKind === 'video' && this.videoEl) {
      if (this.videoEl.paused) {
        this.state.userManuallyPaused = false;
        this.state.pausedByTts = false;
        this.requestNativeFocus();
        void this.videoEl.play();
        this.state.isPlaying = true;
      } else {
        this.videoEl.pause();
        this.state.isPlaying = false;
        if (isUserAction) this.state.userManuallyPaused = true;
      }
      this.updateMediaSession();
      this.emit();
    } else if (this.state.activeKind === 'youtube') {
      const nextPlaying = !this.state.isPlaying;
      this.sendYouTubeCommand(nextPlaying ? 'playVideo' : 'pauseVideo');
      this.state.isPlaying = nextPlaying;
      if (isUserAction) {
        this.state.userManuallyPaused = !nextPlaying;
      }
      this.updateMediaSession();
      this.emit();
    }
  }

  pauseByUser(): void {
    this.state.userManuallyPaused = true;
    this.state.pausedByTts = false;
    this.wasPlayingBeforeTts = false;
    if (this.audioEl && !this.audioEl.paused) this.audioEl.pause();
    if (this.videoEl && !this.videoEl.paused) this.videoEl.pause();
    if (this.state.activeKind === 'youtube') this.sendYouTubeCommand('pauseVideo');
    this.state.isPlaying = false;
    this.abandonNativeFocus();
    this.updateMediaSession();
    this.emit();
  }

  pauseForTts(): void {
    if (this.state.userManuallyPaused) return;
    if (this.state.activeKind === 'audio' && this.audioEl && !this.audioEl.paused) {
      this.wasPlayingBeforeTts = true;
      this.audioEl.pause();
      this.state.isPlaying = false;
      this.state.pausedByTts = true;
      this.emit();
    } else if (this.state.activeKind === 'video' && this.videoEl && !this.videoEl.paused) {
      this.wasPlayingBeforeTts = true;
      this.videoEl.pause();
      this.state.isPlaying = false;
      this.state.pausedByTts = true;
      this.emit();
    } else if (this.state.activeKind === 'youtube' && this.state.isPlaying) {
      this.wasPlayingBeforeTts = true;
      this.sendYouTubeCommand('pauseVideo');
      this.state.isPlaying = false;
      this.state.pausedByTts = true;
      this.emit();
    }
  }

  resumeAfterTts(): void {
    if (!this.wasPlayingBeforeTts || this.state.userManuallyPaused) {
      this.wasPlayingBeforeTts = false;
      if (this.state.pausedByTts) {
        this.state.pausedByTts = false;
        this.emit();
      }
      return;
    }
    this.wasPlayingBeforeTts = false;
    this.state.pausedByTts = false;
    this.resumeMediaPlayback();
  }

  pauseForVoiceCommand(): boolean {
    if (!this.state.isPlaying) return false;
    if (this.audioEl && !this.audioEl.paused) this.audioEl.pause();
    if (this.videoEl && !this.videoEl.paused) this.videoEl.pause();
    if (this.state.activeKind === 'youtube') this.sendYouTubeCommand('pauseVideo');
    this.state.isPlaying = false;
    this.emit();
    return true;
  }

  resumeAfterVoiceCommand(): void {
    if (this.state.userManuallyPaused) return;
    this.resumeMediaPlayback();
  }

  private resumeMediaPlayback(): void {
    if (this.state.activeKind === 'audio' && this.audioEl && this.audioEl.src) {
      this.requestNativeFocus();
      void this.audioEl
        .play()
        .then(() => {
          this.state.isPlaying = true;
          this.updateMediaSession();
          this.emit();
        })
        .catch(() => undefined);
    } else if (this.state.activeKind === 'video' && this.videoEl && this.videoEl.src) {
      this.requestNativeFocus();
      void this.videoEl
        .play()
        .then(() => {
          this.state.isPlaying = true;
          this.updateMediaSession();
          this.emit();
        })
        .catch(() => undefined);
    } else if (this.state.activeKind === 'youtube') {
      this.requestNativeFocus();
      this.sendYouTubeCommand('playVideo');
      this.state.isPlaying = true;
      this.updateMediaSession();
      this.emit();
    }
  }

  seek(timeSeconds: number): void {
    const safe = Math.max(0, timeSeconds);
    if (this.state.activeKind === 'audio' && this.audioEl) {
      this.audioEl.currentTime = safe;
      this.state.currentTime = safe;
      this.emit();
    } else if (this.state.activeKind === 'video' && this.videoEl) {
      this.videoEl.currentTime = safe;
      this.state.currentTime = safe;
      this.emit();
    }
  }

  setVolume(vol: number): void {
    const clamped = Math.min(1, Math.max(0, vol));
    this.state.volume = clamped;
    if (this.audioEl) this.audioEl.volume = clamped;
    if (this.videoEl) this.videoEl.volume = clamped;
    this.emit();
  }

  private stopAudioOnly(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.removeAttribute('src');
      this.audioEl.load();
    }
  }

  private closeVideoOnly(): void {
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.removeAttribute('src');
      this.videoEl.load();
    }
  }

  stopAll(): void {
    this.wasPlayingBeforeTts = false;
    this.stopAudioOnly();
    this.closeVideoOnly();
    this.abandonNativeFocus();
    this.state.activeKind = null;
    this.state.sourceUrl = '';
    this.state.watchUrl = undefined;
    this.state.title = '';
    this.state.isPlaying = false;
    this.state.pausedByTts = false;
    this.state.backgroundMode = false;
    this.state.minimized = false;
    this.state.backgroundNotice = '';
    this.state.currentTime = 0;
    this.state.duration = 0;
    this.state.userManuallyPaused = false;
    this.state.playlist = [];
    this.state.currentTrackIndex = 0;
    if (this.state.viewMode === 'music' || this.state.viewMode === 'video') {
      this.state.viewMode = 'browser';
    }
    this.updateMediaSession();
    this.emit();
  }
}

export const mediaManager = new UnifiedMediaManager();
