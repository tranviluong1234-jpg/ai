import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectRuntimeEnvironment,
  shouldHideBottomNavForVirtualKeyboard,
} from './runtimeEnv';

describe('Runtime environment isolation & bottom nav keyboard policy', () => {
  it('identifies web_preview when Capacitor and ViLuongBridge are absent', () => {
    assert.equal(detectRuntimeEnvironment({}), 'web_preview');
    assert.equal(detectRuntimeEnvironment(undefined), 'web_preview');
  });

  it('identifies web_preview when Capacitor explicitly reports web platform', () => {
    assert.equal(
      detectRuntimeEnvironment({
        Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
        ViLuongBridge: {},
      }),
      'web_preview'
    );
  });

  it('identifies android_apk when Capacitor is native Android or ViLuongBridge is injected natively', () => {
    assert.equal(
      detectRuntimeEnvironment({
        Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
      }),
      'android_apk'
    );
    assert.equal(
      detectRuntimeEnvironment({
        ViLuongBridge: { speak: () => undefined },
      }),
      'android_apk'
    );
  });

  it('NEVER hides bottom navigation on desktop Preview even when viewport shrinks or input focuses', () => {
    assert.equal(
      shouldHideBottomNavForVirtualKeyboard({
        viewportWidth: 1200,
        viewportHeight: 600,
        visualViewportGap: 0,
        baselineHeight: 900,
        focusedEditable: false,
        hasCoarsePointer: false,
        isNativeApk: false,
      }),
      false
    );

    assert.equal(
      shouldHideBottomNavForVirtualKeyboard({
        viewportWidth: 1200,
        viewportHeight: 760,
        visualViewportGap: 0,
        baselineHeight: 900,
        focusedEditable: true,
        hasCoarsePointer: false,
        isNativeApk: false,
      }),
      false
    );
  });

  it('hides bottom navigation on mobile/APK when editable input is focused or soft keyboard opens', () => {
    assert.equal(
      shouldHideBottomNavForVirtualKeyboard({
        viewportWidth: 390,
        viewportHeight: 844,
        visualViewportGap: 0,
        baselineHeight: 844,
        focusedEditable: false,
        hasCoarsePointer: true,
        isNativeApk: false,
      }),
      false
    );

    assert.equal(
      shouldHideBottomNavForVirtualKeyboard({
        viewportWidth: 390,
        viewportHeight: 844,
        visualViewportGap: 0,
        baselineHeight: 844,
        focusedEditable: true,
        hasCoarsePointer: true,
        isNativeApk: false,
      }),
      true
    );

    assert.equal(
      shouldHideBottomNavForVirtualKeyboard({
        viewportWidth: 412,
        viewportHeight: 540,
        visualViewportGap: 280,
        baselineHeight: 860,
        focusedEditable: false,
        hasCoarsePointer: true,
        isNativeApk: true,
      }),
      true
    );
  });
});
