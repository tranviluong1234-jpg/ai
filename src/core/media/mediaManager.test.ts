import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectWebViewMode,
  evaluateBackgroundPlaybackCapability,
  mediaManager,
  toEmbeddableMapsUrl,
  toPlayableYouTubeEmbedUrl,
} from './mediaManager';

describe('Media Manager & Smart Tab 6 Workspace Modes', () => {
  it('detects all 5 Tab 6 workspace modes accurately from user commands and URLs', () => {
    assert.equal(detectWebViewMode('tìm đường đến khu công nghiệp tân bình'), 'maps');
    assert.equal(detectWebViewMode('phát nhạc bolero thư giãn'), 'music');
    assert.equal(detectWebViewMode('mở video hướng dẫn sửa máy may juki'), 'video');
    assert.equal(detectWebViewMode('máy may da trụ đứng juki'), 'products');
    assert.equal(detectWebViewMode('https://google.com'), 'browser');
  });

  it('preserves full YouTube video embed without converting to shorts or preview', () => {
    const embed = toPlayableYouTubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(
      embed,
      'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&enablejsapi=1&playsinline=1'
    );
    assert.ok(!embed.includes('/shorts/'));
  });

  it('generates iframe-safe Google Maps embed URL alongside external URL', () => {
    const maps = toEmbeddableMapsUrl('KCN Tân Bình, TP.HCM');
    assert.ok(maps.embedUrl.includes('output=embed'));
    assert.ok(maps.externalUrl.includes('google.com/maps/search'));
  });

  it('reports honest background playback capability for audio vs embedded YouTube', () => {
    const audioWeb = evaluateBackgroundPlaybackCapability('audio', false);
    assert.equal(audioWeb.supported, true);
    assert.equal(audioWeb.osBackgroundSupported, true);

    const ytWeb = evaluateBackgroundPlaybackCapability('youtube', false);
    assert.equal(ytWeb.supported, true);
    assert.equal(ytWeb.inAppSupported, true);
    assert.equal(ytWeb.osBackgroundSupported, false);
    assert.ok(ytWeb.message.toLowerCase().includes('youtube'));

    const idle = evaluateBackgroundPlaybackCapability(null, false);
    assert.equal(idle.supported, false);
  });

  it('keeps the exact current track and switches into background mini-bar when Nghe nền is triggered', () => {
    mediaManager.playYouTubeTrack(
      {
        videoId: 'abcDEF12345',
        title: 'Nhạc Không Lời Làm Việc',
        embedUrl: 'https://www.youtube.com/embed/abcDEF12345',
        watchUrl: 'https://www.youtube.com/watch?v=abcDEF12345',
        thumbnail: 'https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg',
      },
      [],
      'music'
    );
    const beforeUrl = mediaManager.getState().sourceUrl;
    const cap = mediaManager.enterBackgroundMode();
    assert.equal(cap.supported, true);
    const afterState = mediaManager.getState();
    assert.equal(afterState.backgroundMode, true);
    assert.equal(afterState.minimized, true);
    assert.equal(afterState.sourceUrl, beforeUrl);
    assert.equal(afterState.title, 'Nhạc Không Lời Làm Việc');
    mediaManager.stopAll();
  });
});
