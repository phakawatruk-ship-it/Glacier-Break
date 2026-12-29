import { TouchControlsMode } from './types';

export interface DeviceProbeEnv {
  maxTouchPoints?: number;
  coarsePointer?: boolean;
  userAgent?: string;
}

export function detectMobileOrTouchDevice(env?: DeviceProbeEnv): boolean {
  const maxTouchPoints =
    env?.maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);

  const coarsePointer =
    env?.coarsePointer ??
    (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false);

  const userAgent =
    env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  const isMobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    userAgent
  );

  return isMobileUa || (maxTouchPoints > 0 && coarsePointer);
}

export function resolveTouchControlsVisible(
  mode: TouchControlsMode,
  autoDetectedTouch: boolean,
  inVr: boolean
): boolean {
  if (inVr) return false;
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return autoDetectedTouch;
}

export function getNextTouchControlsMode(current: TouchControlsMode): TouchControlsMode {
  if (current === 'auto') return 'on';
  if (current === 'on') return 'off';
  return 'auto';
}

export function computeCarveHoldSteer(leftHeld: boolean, rightHeld: boolean): number {
  if (leftHeld && !rightHeld) return -1;
  if (rightHeld && !leftHeld) return 1;
  return 0;
}

export function shouldShowRotateHint(
  viewportWidth: number,
  viewportHeight: number,
  dismissed: boolean
): boolean {
  if (dismissed) return false;
  return viewportHeight > viewportWidth && viewportWidth < 768;
}

export function getMobileCappedPixelRatio(
  devicePixelRatio: number,
  isMobile: boolean,
  isSoftwareGl: boolean
): number {
  if (isSoftwareGl) return 1;
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(dpr, isMobile ? 1.5 : 2);
}
