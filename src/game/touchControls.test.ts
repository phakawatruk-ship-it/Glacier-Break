import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCarveHoldSteer,
  detectMobileOrTouchDevice,
  getMobileCappedPixelRatio,
  getNextTouchControlsMode,
  resolveTouchControlsVisible,
  shouldShowRotateHint,
} from './touchControls';

test('detectMobileOrTouchDevice distinguishes mobile/coarse touch devices from desktop', () => {
  assert.equal(
    detectMobileOrTouchDevice({ maxTouchPoints: 0, coarsePointer: false, userAgent: 'Mozilla/5.0 Macintosh' }),
    false
  );
  assert.equal(
    detectMobileOrTouchDevice({ maxTouchPoints: 5, coarsePointer: true, userAgent: 'Mozilla/5.0' }),
    true
  );
  assert.equal(
    detectMobileOrTouchDevice({ maxTouchPoints: 0, coarsePointer: false, userAgent: 'iPhone OS 17_0' }),
    true
  );
  // Touch-screen laptop with fine pointer stays desktop by default
  assert.equal(
    detectMobileOrTouchDevice({ maxTouchPoints: 10, coarsePointer: false, userAgent: 'Windows NT 10.0' }),
    false
  );
});

test('resolveTouchControlsVisible respects Auto/On/Off and always hides in VR', () => {
  assert.equal(resolveTouchControlsVisible('auto', true, false), true);
  assert.equal(resolveTouchControlsVisible('auto', false, false), false);
  assert.equal(resolveTouchControlsVisible('on', false, false), true);
  assert.equal(resolveTouchControlsVisible('off', true, false), false);

  // WebXR VR always hides 2D touch controls
  assert.equal(resolveTouchControlsVisible('on', true, true), false);
  assert.equal(resolveTouchControlsVisible('auto', true, true), false);
});

test('getNextTouchControlsMode cycles cleanly auto -> on -> off -> auto', () => {
  assert.equal(getNextTouchControlsMode('auto'), 'on');
  assert.equal(getNextTouchControlsMode('on'), 'off');
  assert.equal(getNextTouchControlsMode('off'), 'auto');
});

test('computeCarveHoldSteer resolves multi-touch left/right presses cleanly', () => {
  assert.equal(computeCarveHoldSteer(false, false), 0);
  assert.equal(computeCarveHoldSteer(true, false), -1);
  assert.equal(computeCarveHoldSteer(false, true), 1);
  assert.equal(computeCarveHoldSteer(true, true), 0);
});

test('shouldShowRotateHint triggers only on narrow undismissed portrait screens', () => {
  assert.equal(shouldShowRotateHint(390, 844, false), true);
  assert.equal(shouldShowRotateHint(390, 844, true), false);
  assert.equal(shouldShowRotateHint(844, 390, false), false);
  assert.equal(shouldShowRotateHint(1024, 1366, false), false);
});

test('getMobileCappedPixelRatio caps mobile at 1.5, desktop at 2, and software GL at 1', () => {
  assert.equal(getMobileCappedPixelRatio(3, true, false), 1.5);
  assert.equal(getMobileCappedPixelRatio(1.2, true, false), 1.2);
  assert.equal(getMobileCappedPixelRatio(3, false, false), 2);
  assert.equal(getMobileCappedPixelRatio(3, false, true), 1);
});
