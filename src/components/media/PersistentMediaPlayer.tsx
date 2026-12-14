import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Headphones,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Square,
  Video,
} from 'lucide-react';
import { GlassButton, GlassVolumeSlider } from '../glass/LiquidGlassUI';
import { mediaManager, type MediaState } from '../../core/media/mediaManager';
import type { TabId } from '../../types/domain';

interface PersistentMediaPlayerProps {
  activeTab: TabId;
  isKeyboardActive: boolean;
  onOpenWebTab: () => void;
}

function formatMediaTime(sec: number): string {
  const s = Math.floor(sec || 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const PersistentMediaPlayer: React.FC<PersistentMediaPlayerProps> = ({
  activeTab,
  isKeyboardActive,
  onOpenWebTab,
}) => {
  const [mediaState, setMediaState] = useState<MediaState>(() => mediaManager.getState());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const youtubeIframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    return mediaManager.subscribe(setMediaState);
  }, []);

  useEffect(() => {
    mediaManager.registerVideoElement(videoRef.current);
    return () => {
      mediaManager.registerVideoElement(null);
    };
  }, [mediaState.activeKind]);

  useEffect(() => {
    mediaManager.registerYouTubeIframe(youtubeIframeRef.current);
    return () => {
      mediaManager.registerYouTubeIframe(null);
    };
  }, [mediaState.activeKind, mediaState.sourceUrl]);

  if (!mediaState.activeKind) {
    return null;
  }

  const isExpandedInWeb =
    activeTab === 'web' &&
    !mediaState.minimized &&
    (mediaState.viewMode === 'music' || mediaState.viewMode === 'video');

  return (
    <section
      aria-label={isExpandedInWeb ? 'Trình phát Media' : 'Trình phát thu nhỏ'}
      data-media-mode={isExpandedInWeb ? 'expanded' : 'mini'}
      className={
        isExpandedInWeb
          ? 'w-full max-w-6xl mx-auto px-2 sm:px-6 pt-2 pb-1 z-20'
          : `fixed inset-x-2 mx-auto z-30 max-w-3xl transition-transform duration-150 ${
              isKeyboardActive
                ? 'bottom-3'
                : 'bottom-[calc(86px+env(safe-area-inset-bottom))]'
            }`
      }
    >
      <div
        className={`liquid-floating-bubble ${
          isExpandedInWeb ? 'rounded-3xl p-3.5 sm:p-4 space-y-3' : 'rounded-2xl p-2 sm:px-3 sm:py-2'
        }`}
      >
        {/* Top / Mini Control Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {!isExpandedInWeb && mediaState.activeKind === 'youtube' ? (
              <div className="w-12 h-8 rounded-lg overflow-hidden bg-slate-950 shrink-0 border border-white/50">
                <iframe
                  ref={youtubeIframeRef}
                  title={mediaState.title || 'Trình phát nhạc / video'}
                  src={mediaState.sourceUrl}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0 pointer-events-none"
                />
              </div>
            ) : !isExpandedInWeb && mediaState.activeKind === 'video' ? (
              <div className="w-12 h-8 rounded-lg overflow-hidden bg-slate-950 shrink-0 border border-white/50">
                <video
                  ref={videoRef}
                  src={mediaState.sourceUrl}
                  playsInline
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    mediaManager.syncVideoProgress(v.currentTime, v.duration, !v.paused);
                  }}
                  onEnded={() => mediaManager.syncVideoProgress(0, mediaState.duration, false)}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : mediaState.activeKind === 'video' || mediaState.viewMode === 'video' ? (
              <Video className="w-5 h-5 text-indigo-600 shrink-0" />
            ) : (
              <Music className="w-5 h-5 text-blue-600 shrink-0" />
            )}

            <div className="min-w-0 flex-1">
              <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {mediaState.title || 'Đang phát Media'}
              </div>
              {!isExpandedInWeb && (
                <div className="text-[10px] text-slate-600 truncate">
                  {mediaState.backgroundMode
                    ? mediaState.backgroundNotice || 'Đang phát nền · giữ nguyên bài'
                    : mediaState.isPlaying
                      ? 'Đang phát'
                      : 'Đã tạm dừng'}
                  {mediaState.duration > 0
                    ? ` · ${formatMediaTime(mediaState.currentTime)} / ${formatMediaTime(mediaState.duration)}`
                    : ''}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {isExpandedInWeb && (
              <GlassButton
                size="sm"
                onClick={() => mediaManager.goBackMode()}
                aria-label="Quay lại chế độ trước"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Quay lại</span>
              </GlassButton>
            )}

            {mediaState.playlist.length > 1 && (
              <>
                <GlassButton
                  size="sm"
                  onClick={() => mediaManager.playPlaylistStep(-1)}
                  aria-label="Bài trước"
                >
                  <ChevronLeft className="w-4 h-4" />
                </GlassButton>
                <GlassButton
                  size="sm"
                  onClick={() => mediaManager.playPlaylistStep(1)}
                  aria-label="Bài tiếp theo"
                >
                  <ChevronRight className="w-4 h-4" />
                </GlassButton>
              </>
            )}

            <GlassButton
              size="sm"
              selected={mediaState.isPlaying}
              onClick={() => mediaManager.togglePlayPause(true)}
              aria-label={mediaState.isPlaying ? 'Tạm dừng phát' : 'Tiếp tục phát'}
            >
              {mediaState.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span className={isExpandedInWeb ? '' : 'hidden sm:inline'}>
                {mediaState.isPlaying ? 'Tạm dừng' : 'Phát'}
              </span>
            </GlassButton>

            {isExpandedInWeb ? (
              <>
                <GlassButton
                  size="sm"
                  selected={mediaState.backgroundMode}
                  onClick={() => mediaManager.enterBackgroundMode()}
                >
                  <Headphones className="w-3.5 h-3.5" />
                  Nghe nền
                </GlassButton>
                <GlassButton
                  size="sm"
                  onClick={() => mediaManager.setMinimized(true)}
                  aria-label="Thu nhỏ trình phát"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Thu nhỏ</span>
                </GlassButton>
                {mediaState.watchUrl && (
                  <a
                    href={mediaState.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-glass-idle min-h-[36px] px-2.5 py-1.5 rounded-2xl inline-flex items-center gap-1 text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10 hidden sm:inline">YouTube</span>
                  </a>
                )}
              </>
            ) : (
              <GlassButton
                size="sm"
                onClick={() => {
                  mediaManager.expandPlayer();
                  onOpenWebTab();
                }}
                aria-label="Mở rộng trình phát"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mở</span>
              </GlassButton>
            )}

            <GlassButton
              size="sm"
              onClick={() => mediaManager.stopAll()}
              aria-label="Đóng trình phát"
            >
              <Square className="w-3.5 h-3.5" />
              {isExpandedInWeb && <span className="hidden sm:inline">Đóng</span>}
            </GlassButton>
          </div>
        </div>

        {/* Expanded Player Surface (Single mounted YouTube/Video element — never duplicated!) */}
        {isExpandedInWeb && (
          <div className="space-y-3">
            {mediaState.backgroundNotice && (
              <div className="rounded-2xl bg-sky-50/90 border border-sky-200 px-3 py-1.5 text-[11px] font-medium text-sky-900">
                {mediaState.backgroundNotice}
              </div>
            )}

            {mediaState.activeKind === 'youtube' && (
              <div className="space-y-2.5">
                <div className="rounded-2xl overflow-hidden bg-slate-950 aspect-video max-h-[340px] w-full border border-white/40 shadow-lg">
                  <iframe
                    ref={youtubeIframeRef}
                    title={mediaState.title || 'Trình phát nhạc / video'}
                    src={mediaState.sourceUrl}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>

                {mediaState.playlist.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {mediaState.playlist.map((track, idx) => {
                      const current = idx === mediaState.currentTrackIndex;
                      return (
                        <button
                          key={track.videoId}
                          type="button"
                          onClick={() =>
                            mediaManager.playYouTubeTrack(
                              track,
                              mediaState.playlist,
                              mediaState.viewMode === 'video' ? 'video' : 'music'
                            )
                          }
                          className={`shrink-0 w-44 rounded-2xl p-1.5 text-left transition-all cursor-pointer ${
                            current ? 'liquid-glass-active' : 'liquid-glass-idle'
                          }`}
                        >
                          <img
                            src={track.thumbnail}
                            alt={track.title}
                            className="w-full h-20 object-cover rounded-xl mb-1 relative z-10"
                          />
                          <div
                            className={`text-[11px] font-bold line-clamp-2 relative z-10 ${
                              current ? 'text-white' : 'text-slate-800'
                            }`}
                          >
                            {track.title}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {mediaState.activeKind === 'video' && (
              <div className="rounded-2xl overflow-hidden bg-slate-950 border border-white/30">
                <video
                  ref={videoRef}
                  src={mediaState.sourceUrl}
                  controls
                  playsInline
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    mediaManager.syncVideoProgress(v.currentTime, v.duration, !v.paused);
                  }}
                  onEnded={() => mediaManager.syncVideoProgress(0, mediaState.duration, false)}
                  className="w-full max-h-[320px] object-contain"
                />
              </div>
            )}

            {(mediaState.activeKind === 'audio' || mediaState.activeKind === 'video') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <GlassVolumeSlider
                  label="Tiến trình phát"
                  min={0}
                  max={Math.max(1, mediaState.duration || 1)}
                  step={1}
                  value={mediaState.currentTime}
                  valueText={`${formatMediaTime(mediaState.currentTime)} / ${formatMediaTime(mediaState.duration)}`}
                  onChange={(t) => mediaManager.seek(t)}
                />
                <GlassVolumeSlider
                  label="Âm lượng Media"
                  min={0}
                  max={1}
                  step={0.05}
                  value={mediaState.volume}
                  onChange={(v) => mediaManager.setVolume(v)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
