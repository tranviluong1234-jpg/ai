export type DisplayRefreshHz = 60 | 90 | 120;

export function quantizeRefreshRateHz(avgFrameMs: number): DisplayRefreshHz {
  if (!Number.isFinite(avgFrameMs) || avgFrameMs <= 0) return 60;
  if (avgFrameMs <= 9.8) return 120;
  if (avgFrameMs <= 13.5) return 90;
  return 60;
}

export function getAnimScaleForRefreshHz(hz: DisplayRefreshHz): number {
  if (hz === 120) return 0.78;
  if (hz === 90) return 0.88;
  return 1;
}

export function computeSliderStepValue(
  ratio: number,
  min: number,
  max: number,
  step: number
): number {
  const safeRatio = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0));
  const span = max - min || 1;
  const safeStep = step > 0 ? step : 0.01;
  const raw = min + safeRatio * span;
  const steps = Math.round((raw - min) / safeStep);
  const snapped = min + steps * safeStep;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(4));
}

let cachedHzPromise: Promise<DisplayRefreshHz> | null = null;
let lastDetectedHz: DisplayRefreshHz = 60;

export function getLastDetectedRefreshHz(): DisplayRefreshHz {
  return lastDetectedHz;
}

/**
 * Finite one-shot display refresh rate detector (measures 12 animation frames max, never loops).
 * Updates `--refresh-hz` and `--glass-anim-scale` on `document.documentElement`.
 */
export function detectDisplayRefreshRate(): Promise<DisplayRefreshHz> {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return Promise.resolve(60);
  }
  if (cachedHzPromise) return cachedHzPromise;

  cachedHzPromise = new Promise<DisplayRefreshHz>((resolve) => {
    const deltas: number[] = [];
    let prevTs: number | null = null;
    let frameCount = 0;

    const finish = (hz: DisplayRefreshHz) => {
      lastDetectedHz = hz;
      try {
        const root = document.documentElement;
        root.style.setProperty('--refresh-hz', String(hz));
        root.style.setProperty('--glass-anim-scale', String(getAnimScaleForRefreshHz(hz)));
        root.dataset.refreshHz = String(hz);
      } catch {
        // ignore in non-DOM test contexts
      }
      resolve(hz);
    };

    const tick = (ts: number) => {
      if (prevTs !== null) {
        const dt = ts - prevTs;
        if (dt > 3 && dt < 45) {
          deltas.push(dt);
        }
      }
      prevTs = ts;
      frameCount += 1;

      if (frameCount >= 12) {
        if (deltas.length < 4) {
          finish(60);
          return;
        }
        const sorted = [...deltas].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        finish(quantizeRefreshRateHz(median));
        return;
      }

      window.requestAnimationFrame(tick);
    };

    window.requestAnimationFrame(tick);
  });

  return cachedHzPromise;
}
