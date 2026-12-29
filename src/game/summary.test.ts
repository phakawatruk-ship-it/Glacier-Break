import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSimulation,
  getStatsSnapshot,
  resetSimulation,
  stepSimulation,
  triggerNearMiss,
  triggerWipeout,
} from './simulation';
import {
  buildShareText,
  formatSummaryDistance,
  formatSummaryTime,
  getRunPerformanceBadge,
} from './summary';
import { InputState } from './types';

const NEUTRAL_INPUT: InputState = {
  steer: 0,
  tuck: false,
  brake: false,
  jumpHeld: false,
  jumpJustPressed: false,
  lookBehind: false,
};

test('simulation tracks nearMissCount, highestCombo, and wipeoutsSurvived accurately', () => {
  const sim = createSimulation(0, 'endless', 'extreme', 0);
  sim.phase = 'playing';
  sim.speed = 24;

  triggerNearMiss(sim, 0, -20, 'tree');
  triggerNearMiss(sim, 1, -40, 'obstacle');
  triggerNearMiss(sim, -1, -60, 'tree');

  let snap = getStatsSnapshot(sim);
  assert.equal(snap.nearMissCount, 3);
  assert.equal(snap.highestCombo, 4);

  // Trigger and recover from two wipeouts (combo resets, highestCombo stays 4!)
  for (let w = 0; w < 2; w++) {
    triggerWipeout(sim, 'log', 0, sim.playerZ, 1);
    for (let i = 0; i < 65 && sim.wipeoutPhase !== 'none'; i++) {
      stepSimulation(sim, NEUTRAL_INPUT, 0.05);
    }
    assert.equal(sim.wipeoutPhase, 'none');
  }

  snap = getStatsSnapshot(sim);
  assert.equal(snap.wipeoutsSurvived, 2);
  assert.equal(snap.highestCombo, 4);
  assert.equal(snap.nearMissCount, 3);

  // Reset clears run telemetry cleanly
  resetSimulation(sim);
  snap = getStatsSnapshot(sim);
  assert.equal(snap.nearMissCount, 0);
  assert.equal(snap.highestCombo, 1);
  assert.equal(snap.wipeoutsSurvived, 0);
});

test('formatSummaryTime and formatSummaryDistance format cleanly', () => {
  assert.equal(formatSummaryTime(102.4), '01:42.4');
  assert.equal(formatSummaryTime(0), '00:00.0');
  assert.equal(formatSummaryTime(9.75), '00:09.7');
  assert.equal(formatSummaryDistance(2000), '2,000m');
  assert.equal(formatSummaryDistance(412.6), '413m');
});

test('getRunPerformanceBadge selects dynamic performance titles', () => {
  const base = {
    phase: 'gameover' as const,
    gameMode: 'endless' as const,
    difficulty: 'extreme' as const,
    reason: 'caught' as const,
    distance: 620,
    escapeTime: 35.2,
    topSpeedKmh: 92,
    nearMissCount: 2,
    highestCombo: 3,
    wipeoutsSurvived: 0,
    isNewBest: false,
    isNewBestTime: false,
  };

  assert.equal(getRunPerformanceBadge({ ...base, phase: 'victory' }).label, 'ALPINE SURVIVOR');
  assert.equal(getRunPerformanceBadge({ ...base, distance: 120 }).label, 'BURIED ALIVE');
  assert.equal(getRunPerformanceBadge({ ...base, nearMissCount: 6 }).label, 'POWDER GHOST');
  assert.equal(getRunPerformanceBadge({ ...base, wipeoutsSurvived: 2 }).label, 'UNBREAKABLE');
  assert.equal(getRunPerformanceBadge({ ...base, topSpeedKmh: 112 }).label, 'TERMINAL CARVER');
});

test('buildShareText produces expected multi-line alpine summary format', () => {
  const text = buildShareText({
    phase: 'victory',
    gameMode: 'escape',
    difficulty: 'extreme',
    reason: null,
    distance: 2000,
    escapeTime: 102.4,
    topSpeedKmh: 98,
    nearMissCount: 7,
    highestCombo: 5,
    wipeoutsSurvived: 2,
    isNewBest: false,
    isNewBestTime: true,
  });

  const lines = text.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes('GLACIER BREAK — ESCAPE (EXTREME) 🏆'));
  assert.equal(lines[1], '📏 2,000m (01:42.4) | ⚡ Top: 98 km/h');
  assert.equal(lines[2], '🌲 Near-Misses: 7 | 💥 Wipeouts Survived: 2');
});
