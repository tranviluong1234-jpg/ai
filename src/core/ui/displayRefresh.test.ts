import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSliderStepValue,
  getAnimScaleForRefreshHz,
  quantizeRefreshRateHz,
} from './displayRefresh';

describe('Display Refresh Rate (60/90/120Hz) & Smooth Slider Math', () => {
  it('quantizes frame interval milliseconds into 60Hz, 90Hz, and 120Hz cleanly', () => {
    assert.equal(quantizeRefreshRateHz(8.33), 120);
    assert.equal(quantizeRefreshRateHz(11.1), 90);
    assert.equal(quantizeRefreshRateHz(16.67), 60);
    assert.equal(quantizeRefreshRateHz(0), 60);
    assert.equal(quantizeRefreshRateHz(Number.NaN), 60);
  });

  it('computes tighter animation duration scales on higher refresh displays', () => {
    assert.ok(getAnimScaleForRefreshHz(120) < getAnimScaleForRefreshHz(90));
    assert.ok(getAnimScaleForRefreshHz(90) < getAnimScaleForRefreshHz(60));
    assert.equal(getAnimScaleForRefreshHz(60), 1);
  });

  it('snaps slider ratios accurately within bounds without value jumping', () => {
    assert.equal(computeSliderStepValue(0, 0.35, 0.95, 0.01), 0.35);
    assert.equal(computeSliderStepValue(1, 0.35, 0.95, 0.01), 0.95);
    assert.equal(computeSliderStepValue(0.5, 0.35, 0.95, 0.01), 0.65);
    assert.equal(computeSliderStepValue(-0.4, 0, 1, 0.05), 0);
    assert.equal(computeSliderStepValue(1.5, 0, 1, 0.05), 1);
  });
});
