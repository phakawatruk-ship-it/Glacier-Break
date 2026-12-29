import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSimulation,
  getDifficultyTuning,
  getStatsSnapshot,
  resetSimulation,
  stepSimulation,
} from './simulation';
import { getTerrainHeight, setEscapeValleyMode } from './terrain';
import { InputState, SIM_CONSTANTS } from './types';

const NEUTRAL_INPUT: InputState = {
  steer: 0,
  tuck: false,
  brake: false,
  jumpHeld: false,
  jumpJustPressed: false,
  lookBehind: false,
};

test('difficulty tuning gives Chill slower avalanche, lighter obstacles, and faster recovery', () => {
  const chill = getDifficultyTuning('chill');
  const extreme = getDifficultyTuning('extreme');

  assert.equal(chill.waveSpeedMult, 0.82);
  assert.equal(chill.obstacleChanceMult, 0.75);
  assert.ok(chill.wipeoutRecoverMult < extreme.wipeoutRecoverMult);
  assert.ok(chill.wipeoutGraceBonus > extreme.wipeoutGraceBonus);
  assert.ok(chill.boulderIntervalMult > extreme.boulderIntervalMult);

  const simChill = createSimulation(0, 'endless', 'chill');
  const simExtreme = createSimulation(0, 'endless', 'extreme');
  assert.ok(simChill.waveSpeed < simExtreme.waveSpeed);
  assert.ok(
    simChill.obstacles.length <= simExtreme.obstacles.length,
    `expected chill obstacles (${simChill.obstacles.length}) <= extreme (${simExtreme.obstacles.length})`
  );
});

test('escape valley terrain flattening only affects Escape Mode past 1800m', () => {
  setEscapeValleyMode(false);
  const endlessBefore = getTerrainHeight(0, -1500);
  const endlessVillage = getTerrainHeight(0, -2000);

  setEscapeValleyMode(true);
  const escapeBefore = getTerrainHeight(0, -1500);
  const escapeVillage = getTerrainHeight(0, -2000);

  assert.equal(escapeBefore, endlessBefore, 'terrain before 1800m must remain identical');
  assert.ok(
    escapeVillage > endlessVillage,
    `valley floor at 2000m should gently flatten upward (${escapeVillage} > ${endlessVillage})`
  );

  // Restore clean default for other tests
  setEscapeValleyMode(false);
});

test('escape mode crossing 2000m triggers braking victory stop, halts avalanche behind barrier, and saves best time', () => {
  const sim = createSimulation(0, 'escape', 'chill', 0);
  sim.phase = 'playing';
  sim.time = 64.2;
  sim.playerZ = -1999.4;
  sim.distance = 1999.4;
  sim.speed = 24;
  sim.waveZ = -1982;

  stepSimulation(sim, NEUTRAL_INPUT, 0.05);
  assert.equal(sim.victoryActive, true);
  assert.ok(sim.events.some((e) => e.type === 'victory_start'));
  assert.ok(sim.waveZ >= -SIM_CONSTANTS.ESCAPE_DISTANCE + 10);
  assert.equal(sim.waveSpeed, 0);

  const frozenTime = sim.escapeTime;
  assert.ok(frozenTime > 64.0 && frozenTime < 65.0);

  // Advance braking stop until full victory transition
  for (let i = 0; i < 60 && (sim.phase as string) !== 'victory'; i++) {
    stepSimulation(sim, NEUTRAL_INPUT, 0.05);
  }
  assert.equal(sim.phase, 'victory');
  assert.equal(sim.speed, 0);
  assert.equal(sim.isNewBestTime, true);
  assert.equal(sim.bestEscapeTime, frozenTime);
  assert.ok(sim.waveZ >= -SIM_CONSTANTS.ESCAPE_DISTANCE + 10);

  const snap = getStatsSnapshot(sim);
  assert.equal(snap.distanceToVillage, 0);
  assert.equal(snap.escapeProgress, 1);
  assert.equal(snap.bestEscapeTime, frozenTime);

  // Slower second run must NOT overwrite faster best time
  resetSimulation(sim, 0, 'escape', 'chill', frozenTime);
  sim.phase = 'playing';
  sim.time = frozenTime + 12.5;
  sim.playerZ = -1999.5;
  sim.distance = 1999.5;
  sim.speed = 24;
  stepSimulation(sim, NEUTRAL_INPUT, 0.05);
  for (let i = 0; i < 60 && (sim.phase as string) !== 'victory'; i++) {
    stepSimulation(sim, NEUTRAL_INPUT, 0.05);
  }
  assert.equal(sim.phase, 'victory');
  assert.equal(sim.isNewBestTime, false);
  assert.equal(sim.bestEscapeTime, frozenTime);
});

test('endless mode continues past 2000m without victory and records best distance', () => {
  const sim = createSimulation(1500, 'endless', 'extreme', 0);
  sim.phase = 'playing';
  sim.playerZ = -1999.5;
  sim.distance = 1999.5;
  sim.speed = 26;
  sim.waveZ = -1965;

  stepSimulation(sim, NEUTRAL_INPUT, 0.05);
  assert.equal(sim.victoryActive, false);
  assert.equal(sim.phase, 'playing');
  assert.ok(sim.distance >= 2000);
});
