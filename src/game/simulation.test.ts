import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSimulation,
  getSlabUnder,
  getStatsSnapshot,
  handleTreeCollision,
  isWindScouredHardpack,
  resetSimulation,
  spawnFallingTree,
  spawnRollingBoulder,
  spawnTrailFork,
  stepSimulation,
  triggerPolePush,
  triggerWhiteoutGust,
  triggerWipeoutTap,
} from './simulation';
import { InputState, SIM_CONSTANTS } from './types';

function neutralInput(overrides: Partial<InputState> = {}): InputState {
  return {
    steer: 0,
    tuck: false,
    brake: false,
    jumpHeld: false,
    jumpJustPressed: false,
    lookBehind: false,
    ...overrides,
  };
}

test('player survives first 4 seconds with no input', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  for (let i = 0; i < 120; i++) {
    stepSimulation(sim, neutralInput(), 1 / 30);
  }
  assert.equal(sim.phase, 'playing');
  assert.ok(sim.distance > 40, 'expected player to glide downhill');
  assert.ok(sim.waveZ > sim.playerZ, 'collapse wave should still be behind');
});

test('weighted slab cracks immediately and breaks after ~0.7 seconds', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  const startSlab = getSlabUnder(sim, 0, 0);
  assert.ok(startSlab, 'slab should exist at origin');
  assert.equal(startSlab.state, 'solid');

  // Freeze player on top of startSlab while advancing crack timer
  stepSimulation(sim, neutralInput(), 0.016);
  assert.equal(startSlab.state, 'cracking');

  // Advance just under CRACK_DURATION (0.5 + 0.15 = 0.65 < 0.70)
  startSlab.crackTimer = 0.5;
  sim.playerZ = -40; // step away so wave doesn't interfere
  sim.waveZ = 40;
  for (let i = 0; i < 3; i++) {
    stepSimulation(sim, neutralInput(), 0.05);
  }
  assert.equal(startSlab.state, 'cracking');

  // Cross CRACK_DURATION threshold (0.65 + 0.10 = 0.75 > 0.70)
  for (let i = 0; i < 2; i++) {
    stepSimulation(sim, neutralInput(), 0.05);
  }
  assert.equal(startSlab.state, 'falling');
  assert.ok(startSlab.fallY < 0, 'falling slab should descend into the abyss');
});

test('tuck increases speed and brake lowers speed', () => {
  const tuckSim = createSimulation();
  tuckSim.phase = 'playing';
  const brakeSim = createSimulation();
  brakeSim.phase = 'playing';

  for (let i = 0; i < 90; i++) {
    stepSimulation(tuckSim, neutralInput({ tuck: true }), 0.03);
    stepSimulation(brakeSim, neutralInput({ brake: true }), 0.03);
  }

  assert.ok(
    tuckSim.speed > brakeSim.speed + 12,
    `expected tuck speed (${tuckSim.speed}) to greatly exceed brake (${brakeSim.speed})`
  );
});

test('jump leaves ground cleanly and lands back on solid glacier', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  stepSimulation(sim, neutralInput({ jumpJustPressed: true, jumpHeld: true }), 0.02);
  assert.equal(sim.grounded, false);
  assert.ok(sim.velY > 0);

  // Run until landing
  let landed = false;
  for (let i = 0; i < 120; i++) {
    stepSimulation(sim, neutralInput({ jumpHeld: true }), 0.02);
    if (sim.events.some((e) => e.type === 'land')) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(sim.grounded, true);
});

test('chasing collapse wave catches slow player and triggers gameover', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.waveZ = sim.playerZ + 3.0;
  sim.speed = 6.0;

  let caught = false;
  for (let i = 0; i < 60; i++) {
    stepSimulation(sim, neutralInput({ brake: true }), 0.04);
    if (sim.reason === 'caught') {
      caught = true;
      break;
    }
  }
  assert.equal(caught, true);
  assert.equal(sim.reason, 'caught');
  assert.equal(sim.phase, 'gameover');
});

test('falling into abyss triggers gameover and reset restores clean state', () => {
  const sim = createSimulation(120);
  sim.phase = 'playing';
  sim.grounded = false;
  sim.playerY = -SIM_CONSTANTS.FALL_DEATH_DEPTH - 0.5;
  sim.distance = 250;

  stepSimulation(sim, neutralInput(), 0.02);
  assert.equal(sim.phase, 'gameover');
  assert.equal(sim.reason, 'abyss');
  assert.equal(sim.isNewBest, true);
  assert.equal(sim.bestDistance, 250);

  resetSimulation(sim, sim.bestDistance);
  assert.equal(sim.playerX, 0);
  assert.equal(sim.playerZ, 0);
  assert.equal(sim.distance, 0);
  assert.equal(sim.reason, null);
  assert.equal(sim.bestDistance, 250);
  const stats = getStatsSnapshot(sim);
  assert.equal(stats.altitudeRemaining, SIM_CONSTANTS.START_ALTITUDE);
});

test('Tier 1 deep snow mound applies heavy nonlinear drag without killing player', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 28;
  sim.obstacles.push({
    id: 9999,
    kind: 'boulder',
    x: 0,
    z: sim.playerZ - 0.5,
    radius: 1.2,
    length: 1.0,
    rotationY: 0,
    hit: false,
    scale: 1,
  });

  stepSimulation(sim, neutralInput(), 0.03);
  assert.equal(sim.phase, 'playing', 'deep snow mound must not kill player');
  assert.equal(sim.inDeepSnow, true);
  assert.ok(sim.speed < 18, `expected heavy deep-snow drag to sharply cut speed, got ${sim.speed}`);
  assert.ok(sim.events.some((e) => e.type === 'deep_snow_enter'));
});

test('near-miss on obstacle at high speed triggers boost, combo x2, bonus score, and event', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 24;
  sim.obstacles.push({
    id: 9998,
    kind: 'boulder',
    x: 2.8, // core radius 1.15 -> margin ~1.65m (inside 1.0..2.2m near-miss window)
    z: sim.playerZ - 0.1,
    radius: 1.15,
    length: 1.0,
    rotationY: 0,
    hit: false,
    scale: 1,
  });

  stepSimulation(sim, neutralInput(), 0.02);
  const ev = sim.events.find((e) => e.type === 'near_miss');
  assert.ok(ev, 'expected near_miss event');
  assert.equal(ev.combo, 2);
  assert.equal(sim.comboMultiplier, 2);
  assert.ok(sim.boostTimer > 2.0, 'expected boost timer near 2.2s');
  assert.ok(sim.score >= 240, 'expected bonus score awarded for near miss');
  assert.ok(sim.nearMissBannerTimer > 0);
  assert.equal(sim.nearMissBannerCombo, 2);
});

test('near-miss does not trigger below 45 km/h (12.5 m/s)', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 10; // 36 km/h < 45 km/h
  sim.obstacles.push({
    id: 9997,
    kind: 'boulder',
    x: 2.7,
    z: sim.playerZ - 0.1,
    radius: 1.15,
    length: 1.0,
    rotationY: 0,
    hit: false,
    scale: 1,
  });

  stepSimulation(sim, neutralInput(), 0.02);
  assert.equal(sim.events.some((e) => e.type === 'near_miss'), false);
  assert.equal(sim.comboMultiplier, 1);
  assert.equal(sim.boostTimer, 0);
});

test('crossing personal best > 100m emits new_record exactly once', () => {
  const sim = createSimulation(120);
  sim.phase = 'playing';
  sim.playerZ = -119.8;
  sim.distance = 119.8;
  sim.speed = 25;

  stepSimulation(sim, neutralInput(), 0.03);
  assert.equal(
    sim.events.filter((e) => e.type === 'new_record').length,
    1,
    'expected new_record event upon passing 120m'
  );
  assert.ok(sim.newRecordBannerTimer > 0);

  stepSimulation(sim, neutralInput(), 0.03);
  assert.equal(
    sim.events.filter((e) => e.type === 'new_record').length,
    0,
    'expected new_record event not to repeat'
  );
});

test('pole-push grants forward speed burst, sets 0.8s cooldown, and blocks repeat during cooldown', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 12.0; // low speed recovery scenario
  sim.grounded = true;

  const fired = triggerPolePush(sim);
  assert.equal(fired, true);
  assert.ok(sim.speed > 17.5, `expected speed boost after pole push, got ${sim.speed}`);
  assert.equal(sim.polePushCooldown, SIM_CONSTANTS.POLE_PUSH_COOLDOWN);
  assert.ok(sim.polePushAnimTimer > 0);
  assert.ok(sim.events.some((e) => e.type === 'pole_push'));

  // Blocked immediately during cooldown
  assert.equal(triggerPolePush(sim), false);

  // Advance just past 0.8s cooldown
  for (let i = 0; i < 20; i++) {
    stepSimulation(sim, neutralInput(), 0.045);
  }
  assert.equal(sim.polePushCooldown, 0);
  assert.equal(triggerPolePush(sim), true);
});

test('pole-push does not trigger while fully airborne past coyote time', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.grounded = false;
  sim.coyoteTimer = 0;
  assert.equal(triggerPolePush(sim), false);
});

test('high fallen trunk lets tucking/crouching player pass cleanly underneath with whoosh event', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 20;
  const ft = spawnFallingTree(sim, 'high', -1, -1.0);
  ft.fallProgress = 1;
  ft.landed = true;
  sim.playerX = ft.baseX + 5.0; // inside trunk span across run
  sim.playerZ = -0.7;

  stepSimulation(sim, neutralInput({ crouch: true }), 0.025);
  assert.equal(ft.hit, false);
  assert.equal(ft.resolved, true);
  assert.ok(sim.events.some((e) => e.type === 'duck_under'));
  assert.ok(sim.duckUnderBannerTimer > 0);
});

test('low fallen log rewards clean jump bonus when airborne over log', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 20;
  const ft = spawnFallingTree(sim, 'low', 1, -1.0);
  ft.fallProgress = 1;
  ft.landed = true;
  sim.playerX = ft.baseX - 5.0;
  sim.playerZ = -0.7;
  sim.grounded = false;
  sim.playerY = 1.1; // clearly above 0.6m low log
  sim.velY = 1.5;

  stepSimulation(sim, neutralInput(), 0.025);
  assert.equal(ft.hit, false);
  assert.equal(ft.resolved, true);
  assert.ok(sim.events.some((e) => e.type === 'clean_jump'));
  assert.ok(sim.speed > 22.5, `expected clean jump speed bonus, got ${sim.speed}`);
  assert.ok(sim.cleanJumpBannerTimer > 0);
});

test('overtaking snow boulder travels faster than avalanche wall and reports rear warning lane', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 18;
  const b = spawnRollingBoulder(sim, 'left');
  assert.ok(b.speed > sim.waveSpeed, 'boulder must overtake avalanche wall');
  assert.ok(b.radius * 2 >= 1.4 && b.radius * 2 <= 2.1, 'boulder width should be ~1.4-2.0m');

  const stats = getStatsSnapshot(sim);
  assert.equal(stats.rearBoulderWarning, true);
  assert.equal(stats.rearBoulderLane, 'left');
  assert.ok(stats.rearBoulderDist > 0);
});

test('forked trail shortcut increases speed, spawns exit ramp, and tracks shortcutActive', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  const rampsBefore = sim.ramps.length;
  const fork = spawnTrailFork(sim, -20, 1);
  assert.equal(sim.ramps.length, rampsBefore + 1, 'expected shortcut exit kicker ramp');

  sim.playerZ = fork.startZ - 40;
  sim.playerX = fork.shortcutOffsetX;
  sim.speed = 20;
  for (let i = 0; i < 12; i++) {
    stepSimulation(sim, neutralInput(), 0.04);
  }
  assert.equal(sim.inShortcut, true);
  assert.ok(sim.speed > 23.5, `expected steep shortcut speed surge, got ${sim.speed}`);
  assert.equal(getStatsSnapshot(sim).shortcutActive, true);
});

test('whiteout wind gust ramps smoothly up and clears back to 0 after ~3.5 seconds', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  triggerWhiteoutGust(sim);
  assert.ok(sim.events.some((e) => e.type === 'whiteout_start'));

  // Mid-gust peak (~1.75s)
  for (let i = 0; i < 35; i++) {
    stepSimulation(sim, neutralInput(), 0.05);
  }
  assert.ok(sim.whiteoutIntensity > 0.9, `expected peak whiteout intensity, got ${sim.whiteoutIntensity}`);

  // After full duration clears (~2.0s more)
  for (let i = 0; i < 45; i++) {
    stepSimulation(sim, neutralInput(), 0.05);
  }
  assert.equal(sim.whiteoutIntensity, 0);
  assert.equal(sim.whiteoutTimer, 0);
});

test('high-speed carving separates heading from velocity vector and builds skid slip', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 25; // 90 km/h > 70 km/h
  for (let i = 0; i < 12; i++) {
    stepSimulation(sim, neutralInput({ steer: 1 }), 0.04);
  }
  assert.ok(sim.headingYaw > 0.35, `expected skis to turn right, got headingYaw=${sim.headingYaw}`);
  assert.ok(sim.slipAmount > 0.34, `expected aggressive high-speed carve to skid, got slipAmount=${sim.slipAmount}`);
  assert.equal(getStatsSnapshot(sim).skidding, true);

  // Confirm deterministic wind-scoured hardpack helper exists and stays in [0,1]
  const hp = isWindScouredHardpack(0, -140);
  assert.ok(hp >= 0 && hp <= 1);
});

test('Tier 2 fallen log hit triggers wipeout slide, interactive tap recovery, and 1.2s grace', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 20;
  sim.waveZ = 42;
  sim.obstacles.push({
    id: 8801,
    kind: 'log',
    x: 0,
    z: sim.playerZ - 0.5,
    radius: 0.6,
    length: 3.8,
    rotationY: 0,
    hit: false,
    scale: 1,
  });

  stepSimulation(sim, neutralInput(), 0.03);
  assert.equal(sim.wipeoutPhase, 'sliding');
  assert.ok(sim.events.some((e) => e.type === 'wipeout_start'));
  const waveStart = sim.waveZ;

  // Advance past slide into get-up phase
  for (let i = 0; i < 30; i++) {
    stepSimulation(sim, neutralInput(), 0.045);
  }
  assert.equal(sim.wipeoutPhase, 'getup');
  assert.ok(sim.waveZ < waveStart - 10, 'avalanche must keep advancing relentlessly during wipeout');

  // Tap recovery boost shaves time off get-up
  assert.equal(triggerWipeoutTap(sim), true);
  assert.ok(sim.wipeoutTapBoost >= SIM_CONSTANTS.WIPEOUT_TAP_SHAVE);

  // Finish standing up and confirm 1.2s grace invulnerability
  let recovered = false;
  for (let i = 0; i < 35; i++) {
    stepSimulation(sim, neutralInput(), 0.04);
    if (sim.events.some((e) => e.type === 'wipeout_recover')) {
      recovered = true;
      break;
    }
  }
  assert.equal(recovered, true);
  assert.equal(sim.wipeoutPhase, 'none');
  assert.ok(sim.invulnTimer >= 1.0, `expected ~1.2s grace after wipeout, got ${sim.invulnTimer}`);
});

test('Tier 3 glancing tree impact deflects sideways and cuts speed ~40% without death', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 25;
  sim.playerX = 0.85; // grazing outer edge of trunk at x=0 (hitRadius ~1.27)
  sim.playerZ = 0;

  const outcome = handleTreeCollision(sim, 0, 0, 0.85);
  assert.equal(outcome, 'glancing');
  assert.equal(sim.phase, 'playing');
  assert.equal(sim.crashActive, false);
  assert.ok(Math.abs(sim.speed - 15) < 0.5, `expected ~40% speed drop from 25 -> 15, got ${sim.speed}`);
  assert.ok(sim.velX > 5, 'expected sideways deflection velocity');
  assert.ok(sim.glancingTimer > 1.0);
  assert.ok(sim.events.some((e) => e.type === 'glancing_hit'));
});

test('Tier 4 direct high-speed rock impact (> 60 km/h) triggers fatal crash and gameover', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.speed = 24; // 86 km/h > 60 km/h
  sim.obstacles.push({
    id: 8802,
    kind: 'rock',
    x: 0,
    z: sim.playerZ - 0.5,
    radius: 0.95,
    length: 1.0,
    rotationY: 0,
    hit: false,
    scale: 1,
  });

  stepSimulation(sim, neutralInput(), 0.03);
  assert.equal(sim.crashActive, true);
  assert.ok(sim.events.some((e) => e.type === 'fatal_crash'));

  // Advance past hitstop + burial duration
  for (let i = 0; i < 35; i++) {
    stepSimulation(sim, neutralInput(), 0.04);
  }
  assert.equal(sim.phase, 'gameover');
  assert.equal(sim.reason, 'crash');
});

test('hard landing without tucking triggers stumble with 25% speed loss', () => {
  const sim = createSimulation();
  sim.phase = 'playing';
  sim.grounded = false;
  sim.playerY = 0.25;
  sim.velY = -10.5; // high impact ~0.75
  sim.speed = 24;

  stepSimulation(sim, neutralInput({ tuck: false }), 0.04);
  assert.equal(sim.grounded, true);
  assert.ok(sim.stumbleTimer > 0.3, 'expected stumble timer after hard untucked landing');
  assert.ok(sim.events.some((e) => e.type === 'stumble'));
  assert.ok(sim.speed < 19.5, `expected ~25% speed loss from hard landing, got ${sim.speed}`);
});

test('avalanche speed scales relentlessly higher past 300m, 700m, and 1200m tiers', () => {
  const makeAt = (dist: number) => {
    const s = createSimulation();
    s.phase = 'playing';
    s.time = 15;
    s.distance = dist;
    s.playerZ = -dist;
    s.waveZ = -dist + 22;
    stepSimulation(s, neutralInput(), 0.02);
    return s.waveSpeed;
  };
  const v100 = makeAt(100);
  const v350 = makeAt(350);
  const v750 = makeAt(750);
  const v1250 = makeAt(1250);
  assert.ok(v350 > v100 + 2, `expected faster wave at 350m (${v350}) vs 100m (${v100})`);
  assert.ok(v750 > v350 + 4, `expected faster wave at 750m (${v750}) vs 350m (${v350})`);
  assert.ok(v1250 > v750 + 5, `expected faster wave at 1250m (${v1250}) vs 750m (${v750})`);
});





