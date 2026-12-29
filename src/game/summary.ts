import { DifficultyPreset, GameMode, GameOverReason, GamePhase } from './types';

export interface RunSummaryInput {
  phase: GamePhase;
  gameMode: GameMode;
  difficulty: DifficultyPreset;
  reason: GameOverReason;
  distance: number;
  escapeTime: number;
  topSpeedKmh: number;
  nearMissCount: number;
  highestCombo: number;
  wipeoutsSurvived: number;
  isNewBest: boolean;
  isNewBestTime: boolean;
}

export interface PerformanceBadge {
  label: string;
  tone: 'gold' | 'amber' | 'ice' | 'rose';
}

export function formatSummaryTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatSummaryDistance(meters: number): string {
  const rounded = Math.max(0, Math.round(Number.isFinite(meters) ? meters : 0));
  return `${rounded.toLocaleString('en-US')}m`;
}

export function getRunPerformanceBadge(stats: RunSummaryInput): PerformanceBadge {
  if (stats.phase === 'victory') {
    return { label: 'ALPINE SURVIVOR', tone: 'gold' };
  }
  if (stats.distance < 250) {
    return { label: 'BURIED ALIVE', tone: 'rose' };
  }
  if (stats.nearMissCount >= 5) {
    return { label: 'POWDER GHOST', tone: 'ice' };
  }
  if (stats.wipeoutsSurvived >= 2) {
    return { label: 'UNBREAKABLE', tone: 'amber' };
  }
  if (stats.topSpeedKmh >= 105) {
    return { label: 'TERMINAL CARVER', tone: 'amber' };
  }
  if (stats.distance >= 1000) {
    return { label: 'PEAK RUNNER', tone: 'ice' };
  }
  return { label: 'SNOW CHASER', tone: 'ice' };
}

export function getRunOutcomeSubtitle(stats: RunSummaryInput): string {
  const modeLabel = stats.gameMode === 'escape' ? 'Escape 2,000m' : 'Endless';
  const diffLabel = stats.difficulty === 'chill' ? 'Chill' : 'Extreme';
  if (stats.phase === 'victory') {
    return `Alpine Rescue Village · ${diffLabel}`;
  }
  const cause =
    stats.reason === 'abyss'
      ? 'Lost on the Slope'
      : stats.reason === 'crash'
        ? 'High-Speed Impact'
        : 'Caught by Avalanche';
  return `${cause} · ${modeLabel} (${diffLabel})`;
}

export function buildShareText(stats: RunSummaryInput): string {
  const modeTag = stats.gameMode.toUpperCase();
  const diffTag = stats.difficulty.toUpperCase();
  const emblem = stats.phase === 'victory' ? '🏆' : '❄️';
  const distStr = formatSummaryDistance(stats.distance);
  const timeStr = formatSummaryTime(stats.escapeTime);
  const recordTag =
    stats.phase === 'victory'
      ? stats.isNewBestTime
        ? ' · NEW BEST'
        : ''
      : stats.isNewBest
        ? ' · NEW BEST'
        : '';

  return [
    `🎿 GLACIER BREAK — ${modeTag} (${diffTag}) ${emblem}${recordTag}`,
    `📏 ${distStr} (${timeStr}) | ⚡ Top: ${Math.round(stats.topSpeedKmh)} km/h`,
    `🌲 Near-Misses: ${stats.nearMissCount} | 💥 Wipeouts Survived: ${stats.wipeoutsSurvived}`,
  ].join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy execCommand fallback
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
