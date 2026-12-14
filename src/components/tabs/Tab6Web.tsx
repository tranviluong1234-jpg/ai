import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  ExternalLink,
  Globe,
  History,
  MapPin,
  Music,
  Package,
  Search,
  Trash2,
  Video,
} from 'lucide-react';
import { GlassButton } from '../glass/LiquidGlassUI';
import {
  detectWebViewMode,
  mediaManager,
  normalizeMediaSearchText,
  toEmbeddableMapsUrl,
  type MediaSearchTrack,
  type MediaState,
  type WebWorkspaceMode,
} from '../../core/media/mediaManager';
import { repository } from '../../core/db/repository';
import { appErrorManager } from '../../core/errors/appErrorManager';
import { buildApiUrl, locateCurrentGpsAddress } from '../../core/location/geoContacts';
import { formatVND } from '../../core/money/viMoneyReader';
import type { AppSettings, BrowserHistoryEntry, Product } from '../../types/domain';

interface Tab6WebProps {
  initialUrl?: string | null;
  onConsumeInitialUrl: () => void;
  browserHistory: BrowserHistoryEntry[];
  products: Product[];
  settings?: AppSettings;
  onNavigateInventory?: () => void;
}

const MODE_LABELS: Array<{ id: WebWorkspaceMode; label: string }> = [
  { id: 'browser', label: 'Trình duyệt' },
  { id: 'music', label: 'Nhạc' },
  { id: 'video', label: 'Video' },
  { id: 'maps', label: 'Bản đồ' },
  { id: 'products', label: 'Sản phẩm' },
];

export const Tab6Web: React.FC<Tab6WebProps> = ({
  initialUrl,
  onConsumeInitialUrl,
  browserHistory,
  products,
  settings,
  onNavigateInventory,
}) => {
  const [mediaState, setMediaState] = useState<MediaState>(() => mediaManager.getState());
  const [addressDraft, setAddressDraft] = useState(() => mediaManager.getState().webUrl);
  const [mediaSearchQuery, setMediaSearchQuery] = useState('');
  const [searchingMedia, setSearchingMedia] = useState(false);

  useEffect(() => {
    return mediaManager.subscribe((st) => {
      setMediaState(st);
      if (st.viewMode === 'maps') {
        setAddressDraft(st.queryLabel || st.webUrl);
      } else if (st.viewMode === 'products') {
        setAddressDraft(st.productSearchQuery || '');
      } else if (st.viewMode === 'music' || st.viewMode === 'video') {
        setAddressDraft('');
      } else {
        setAddressDraft(st.webUrl);
      }
    });
  }, []);

  useEffect(() => {
    if (!initialUrl) return;
    const mode = detectWebViewMode(initialUrl);
    if (mode === 'maps') {
      const cleanPlace = initialUrl.includes('http') ? 'TP Hồ Chí Minh' : initialUrl;
      const maps = initialUrl.includes('output=embed')
        ? { embedUrl: initialUrl, externalUrl: initialUrl }
        : toEmbeddableMapsUrl(cleanPlace);
      mediaManager.openWorkspaceMode('maps', {
        webUrl: maps.embedUrl,
        externalUrl: maps.externalUrl,
        queryLabel: cleanPlace,
      });
    } else {
      mediaManager.openWorkspaceMode('browser', {
        webUrl: initialUrl,
        externalUrl: initialUrl,
        queryLabel: initialUrl,
      });
    }
    void repository.addBrowserHistory(initialUrl, initialUrl);
    onConsumeInitialUrl();
  }, [initialUrl, onConsumeInitialUrl]);

  const isPlayerExpanded =
    mediaState.activeKind !== null &&
    !mediaState.minimized &&
    (mediaState.viewMode === 'music' || mediaState.viewMode === 'video');

  const navigateSmartInput = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      mediaManager.openWorkspaceMode('browser', {
        webUrl: 'https://www.google.com/webhp?igu=1',
        externalUrl: 'https://www.google.com/webhp?igu=1',
        queryLabel: 'Google Search',
      });
      return;
    }

    const mode = detectWebViewMode(
      trimmed,
      mediaState.viewMode === 'music' || mediaState.viewMode === 'video' ? mediaState.viewMode : undefined
    );

    if (mode === 'maps') {
      const place = trimmed
        .replace(/^(tìm đường|chỉ đường|bản đồ|google map)\s*(đến|tới|đi)?/i, '')
        .trim() || 'TP Hồ Chí Minh';
      const maps = toEmbeddableMapsUrl(place);
      mediaManager.openWorkspaceMode('maps', {
        webUrl: maps.embedUrl,
        externalUrl: maps.externalUrl,
        queryLabel: place,
      });
      void repository.addBrowserHistory(maps.externalUrl, `Bản đồ: ${place}`).catch(() => {});
      return;
    }

    if (mode === 'music' || mode === 'video') {
      if (/\.(mp3|wav|aac|ogg|mp4|webm)(\?|$)/i.test(trimmed) && /^https?:\/\//i.test(trimmed)) {
        if (/\.(mp4|webm)(\?|$)/i.test(trimmed)) {
          mediaManager.playVideo(trimmed, trimmed);
        } else {
          mediaManager.playAudio(trimmed, trimmed);
        }
        return;
      }
      setSearchingMedia(true);
      try {
        const cleanQuery = trimmed
          .replace(/(phát nhạc|mở nhạc|nghe nhạc|phát video|mở video|xem video|xem phim)/i, '')
          .trim() || trimmed;
        const searchRes = await fetch(
          buildApiUrl(`/api/media/search?q=${encodeURIComponent(cleanQuery)}`, settings?.serverBaseUrl)
        );
        if (searchRes.ok) {
          const payload = (await searchRes.json()) as { items?: MediaSearchTrack[] };
          const tracks = payload.items ?? [];
          if (tracks.length > 0) {
            mediaManager.playYouTubeTrack(tracks[0], tracks, mode);
            return;
          }
        }
      } catch (err: unknown) {
        appErrorManager.reportError('Tìm kiếm Media', err, { fallbackAction: 'tìm nhạc/video', settings });
      } finally {
        setSearchingMedia(false);
      }
      const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`;
      mediaManager.openWorkspaceMode('browser', { webUrl: ytUrl, externalUrl: ytUrl, queryLabel: trimmed });
      return;
    }

    if (mode === 'products') {
      mediaManager.openWorkspaceMode('products', {
        productSearchQuery: trimmed,
        queryLabel: trimmed,
      });
      return;
    }

    try {
      const isDirectHttp = /^https?:\/\//i.test(trimmed);
      const isDomain = /^[a-z0-9\-]+\.[a-z]{2,}/i.test(trimmed) && !trimmed.includes(' ');
      const url = isDirectHttp
        ? trimmed
        : isDomain
          ? `https://${trimmed}`
          : `https://www.google.com/search?igu=1&q=${encodeURIComponent(trimmed)}`;
      const title = isDirectHttp || isDomain ? trimmed : `Tìm: ${trimmed}`;
      mediaManager.openWorkspaceMode('browser', { webUrl: url, externalUrl: url, queryLabel: title });
      void repository.addBrowserHistory(url, title).catch(() => {});
    } catch (err: unknown) {
      appErrorManager.reportError('Trình duyệt Web', err, { fallbackAction: 'mở trang web', settings });
    }
  };

  const handleLocateGpsOnMap = async () => {
    try {
      const gps = await locateCurrentGpsAddress(settings?.serverBaseUrl);
      const maps = toEmbeddableMapsUrl({ lat: gps.lat, lng: gps.lng });
      mediaManager.openWorkspaceMode('maps', {
        webUrl: maps.embedUrl,
        externalUrl: maps.externalUrl,
        queryLabel: gps.address,
      });
    } catch (err: unknown) {
      appErrorManager.reportError('Định vị GPS', err, { fallbackAction: 'lấy tọa độ bản đồ', settings });
    }
  };

  const matchingProducts = useMemo(() => {
    const q = normalizeMediaSearchText(mediaState.productSearchQuery);
    if (!q) return products.slice(0, 12);
    return products
      .filter((p) =>
        normalizeMediaSearchText(`${p.name} ${p.brand} ${p.model} ${p.machineCode} ${p.category}`).includes(q)
      )
      .slice(0, 20);
  }, [mediaState.productSearchQuery, products]);

  return (
    <div className="flex-1 flex flex-col gap-2.5 w-full pb-2">
      {/* Mode Switcher + Back Navigation (Zero duplicate players) */}
      <div className="liquid-glass-card rounded-2xl px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <GlassButton size="sm" onClick={() => mediaManager.goBackMode()} aria-label="Quay lại">
            <ArrowLeft className="w-3.5 h-3.5" />
            Quay lại
          </GlassButton>
          {MODE_LABELS.map((m) => (
            <GlassButton
              key={m.id}
              size="sm"
              selected={mediaState.viewMode === m.id}
              onClick={() => {
                if ((m.id === 'music' || m.id === 'video') && mediaState.activeKind) {
                  mediaManager.expandPlayer();
                }
                if (m.id === 'maps') {
                  if (!mediaState.webUrl.includes('maps.google.') || !mediaState.webUrl.includes('output=embed')) {
                    const maps = toEmbeddableMapsUrl('TP Hồ Chí Minh');
                    mediaManager.openWorkspaceMode('maps', {
                      webUrl: maps.embedUrl,
                      externalUrl: maps.externalUrl,
                      queryLabel: 'TP Hồ Chí Minh',
                    });
                    return;
                  }
                } else if (m.id === 'browser' && mediaState.webUrl.includes('maps.google.') && mediaState.webUrl.includes('output=embed')) {
                  mediaManager.openWorkspaceMode('browser', {
                    webUrl: 'https://www.google.com/webhp?igu=1',
                    externalUrl: 'https://www.google.com/webhp?igu=1',
                    queryLabel: 'Google Search',
                  });
                  return;
                }
                mediaManager.openWorkspaceMode(m.id);
              }}
            >
              {m.id === 'music' && <Music className="w-3.5 h-3.5" />}
              {m.id === 'video' && <Video className="w-3.5 h-3.5" />}
              {m.id === 'maps' && <MapPin className="w-3.5 h-3.5" />}
              {m.id === 'products' && <Package className="w-3.5 h-3.5" />}
              {m.id === 'browser' && <Globe className="w-3.5 h-3.5" />}
              {m.label}
            </GlassButton>
          ))}
        </div>

        {(mediaState.viewMode === 'maps' || mediaState.viewMode === 'browser') && (
          <a
            href={mediaState.externalUrl || mediaState.webUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="liquid-glass-idle min-h-[34px] px-3 py-1 rounded-2xl inline-flex items-center gap-1.5 text-xs font-bold"
          >
            <ExternalLink className="w-3.5 h-3.5 relative z-10" />
            <span className="relative z-10">
              {mediaState.viewMode === 'maps' ? 'Mở Google Maps' : 'Mở tab ngoài'}
            </span>
          </a>
        )}
      </div>

      {/* When Music/Video player is actively expanded above Tab 6, DO NOT render duplicate browser iframe! */}
      {isPlayerExpanded ? (
        <div className="liquid-glass-card rounded-2xl p-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>
            Đang ở chế độ <strong>{mediaState.viewMode === 'video' ? 'Trình phát Video' : 'Trình phát Nhạc'}</strong>. Nhấn <strong>Nghe nền</strong> hoặc <strong>Thu nhỏ</strong> để vừa nghe vừa xem tab khác.
          </span>
          <GlassButton size="sm" onClick={() => mediaManager.openWorkspaceMode('browser')}>
            <Globe className="w-3.5 h-3.5" />
            Chuyển sang Trình duyệt
          </GlassButton>
        </div>
      ) : (
        <>
          {/* Context-aware Search / Command Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void navigateSmartInput(addressDraft);
            }}
            className="liquid-glass-card rounded-2xl p-2 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={addressDraft}
              onChange={(e) => setAddressDraft(e.target.value)}
              placeholder={
                mediaState.viewMode === 'maps'
                  ? 'Nhập địa điểm hoặc tuyến đường cần chỉ đường...'
                  : mediaState.viewMode === 'products'
                    ? 'Nhập tên máy, thương hiệu hoặc mã máy...'
                    : mediaState.viewMode === 'music' || mediaState.viewMode === 'video'
                      ? 'Nhập tên bài hát, ca sĩ hoặc video cần phát...'
                      : 'Nhập địa chỉ web hoặc từ khóa tìm kiếm...'
              }
              aria-label="Thanh tìm kiếm thông minh"
              className="flex-1 min-w-[180px] rounded-xl bg-white/95 border border-white px-3 py-1.5 text-xs sm:text-sm text-slate-900 min-h-[38px]"
            />
            <GlassButton type="submit" size="sm" selected disabled={searchingMedia}>
              <Search className="w-3.5 h-3.5" />
              {searchingMedia ? 'Đang tìm...' : 'Đi tới'}
            </GlassButton>
            {mediaState.viewMode === 'maps' && (
              <GlassButton size="sm" onClick={() => void handleLocateGpsOnMap()}>
                <Compass className="w-3.5 h-3.5" />
                Vị trí GPS
              </GlassButton>
            )}
          </form>

          {/* 1 & 2. Music / Video Empty State or Minimized-Active Notice */}
          {(mediaState.viewMode === 'music' || mediaState.viewMode === 'video') && (
            mediaState.activeKind ? (
              <div className="liquid-glass-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-slate-900 truncate">
                    {mediaState.backgroundMode ? 'Đang phát nền: ' : 'Đang phát thu nhỏ: '}
                    {mediaState.title || 'Media đang chạy'}
                  </div>
                  <div className="text-xs text-slate-600">
                    {mediaState.backgroundNotice || 'Phiên phát vẫn đang được giữ nguyên vị trí.'}
                  </div>
                </div>
                <GlassButton size="sm" selected onClick={() => mediaManager.expandPlayer()}>
                  Mở lại trình phát đầy đủ
                </GlassButton>
              </div>
            ) : (
              <div className="liquid-glass-card rounded-3xl p-5 space-y-3 text-center">
                <div className="font-display font-bold text-sm text-slate-900">
                  {mediaState.viewMode === 'video' ? 'Trình phát Video chưa mở nguồn' : 'Trình phát Nhạc chưa mở bài hát'}
                </div>
                <p className="text-xs text-slate-600">
                  Nhập tên bài hát hoặc video vào ô phía trên, hoặc chọn nhanh gợi ý bên dưới.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <input
                    type="text"
                    value={mediaSearchQuery}
                    onChange={(e) => setMediaSearchQuery(e.target.value)}
                    placeholder="Ví dụ: nhạc không lời thư giãn..."
                    className="rounded-xl bg-white/95 border border-white px-3 py-1.5 text-xs text-slate-900 min-w-[200px]"
                  />
                  <GlassButton
                    size="sm"
                    selected
                    disabled={searchingMedia}
                    onClick={() =>
                      void navigateSmartInput(
                        mediaSearchQuery.trim() ||
                          (mediaState.viewMode === 'video'
                            ? 'phát video hướng dẫn máy may công nghiệp'
                            : 'phát nhạc không lời thư giãn')
                      )
                    }
                  >
                    {searchingMedia ? 'Đang tải...' : 'Tìm & Phát ngay'}
                  </GlassButton>
                </div>
              </div>
            )
          )}

          {/* 3. Products Search Results View */}
          {mediaState.viewMode === 'products' && (
            <div className="liquid-glass-card rounded-3xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display font-bold text-sm text-slate-900">
                  Kết quả sản phẩm kho máy ({matchingProducts.length})
                </div>
                <div className="flex items-center gap-2">
                  {onNavigateInventory && (
                    <GlassButton size="sm" onClick={onNavigateInventory}>
                      Mở Tab Kho hàng
                    </GlassButton>
                  )}
                  <GlassButton
                    size="sm"
                    onClick={() => {
                      const q = mediaState.productSearchQuery || 'máy may công nghiệp';
                      mediaManager.openWorkspaceMode('browser', {
                        webUrl: `https://www.google.com/search?igu=1&q=${encodeURIComponent(q)}`,
                        externalUrl: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
                        queryLabel: q,
                      });
                    }}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Tìm thêm trên Google
                  </GlassButton>
                </div>
              </div>

              {matchingProducts.length === 0 ? (
                <div className="text-xs text-slate-600 py-4 text-center">
                  Không tìm thấy máy phù hợp với "{mediaState.productSearchQuery}" trong kho hiện tại.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {matchingProducts.map((p) => (
                    <div key={p.id} className="rounded-2xl bg-white/85 border border-white p-3 space-y-1">
                      <div className="font-bold text-xs text-slate-900 truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-600">
                        {p.brand} · {p.model} · Mã: {p.machineCode}
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-extrabold text-sky-700">{formatVND(p.sellPrice)}</span>
                        <span className="text-[10px] font-bold text-slate-700">
                          {p.status === 'in_stock' ? 'Còn hàng' : p.status === 'sold' ? 'Đã bán' : 'Đang sửa'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4 & 5. Single Maps OR Browser Viewport (Never rendered at the same time as Media Player) */}
          {(mediaState.viewMode === 'maps' || mediaState.viewMode === 'browser') && (
            <div className="liquid-glass-card rounded-2xl overflow-hidden flex-1 flex flex-col min-h-[calc(100dvh-290px)]">
              <iframe
                title={
                  mediaState.viewMode === 'maps'
                    ? 'Bản đồ và chỉ đường Vĩ Lương'
                    : 'Trình duyệt tích hợp Vĩ Lương'
                }
                src={mediaState.webUrl}
                tabIndex={-1}
                referrerPolicy="no-referrer-when-downgrade"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="w-full flex-1 min-h-[calc(100dvh-290px)] bg-white border-0"
              />
            </div>
          )}
        </>
      )}

      {/* Browser History */}
      {browserHistory.length > 0 && mediaState.viewMode === 'browser' && (
        <div className="liquid-glass-card rounded-3xl p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display font-bold text-xs text-slate-900">
              <History className="w-4 h-4" />
              Lịch sử duyệt web ({browserHistory.length})
            </div>
            <GlassButton size="sm" onClick={() => void repository.clearBrowserHistory()}>
              <Trash2 className="w-3.5 h-3.5" /> Xóa lịch sử
            </GlassButton>
          </div>
          <div className="divide-y divide-slate-900/10 max-h-32 overflow-y-auto">
            {browserHistory.slice(0, 10).map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => void navigateSmartInput(h.url)}
                className="w-full text-left py-1.5 flex items-center justify-between gap-2 hover:bg-white/40 px-2 rounded-xl cursor-pointer"
              >
                <span className="text-xs font-medium text-slate-800 truncate">{h.title}</span>
                <span className="text-[10px] text-slate-500 shrink-0">
                  {new Date(h.visitedAt).toLocaleTimeString('vi-VN')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
