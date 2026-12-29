import {
  BoulderLane,
  DifficultyPreset,
  FallingTreeData,
  FallingTreeVariant,
  GameMode,
  GameOverReason,
  InputState,
  ObstacleData,
  RampData,
  RollingBoulderData,
  SIM_CONSTANTS,
  SimEvent,
  SimStatsSnapshot,
  SlabData,
  TrailForkData,
  WipeoutPhase,
} from './types';

import {
  getLocalSlopeSteepness,
  getTerrainHeight,
  getTerrainSlopeOffset,
  getTrailCenterX,
  groundBaseY,
  isWindScouredHardpack,
  setEscapeValleyMode,
} from './terrain';

export {
  getLocalSlopeSteepness,
  getTerrainHeight,
  getTerrainSlopeOffset,
  getTrailCenterX,
  groundBaseY,
  isWindScouredHardpack,
};

export function seededRand(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export interface DifficultyTuning {
  waveSpeedMult: number;
  obstacleChanceMult: number;
  wipeoutRecoverMult: number;
  wipeoutGraceBonus: number;
  boulderIntervalMult: number;
  slopeBoostAdd: number;
}

export function getDifficultyTuning(difficulty: DifficultyPreset): DifficultyTuning {
  if (difficulty === 'chill') {
    return {
      waveSpeedMult: 0.82, // ~18% slower avalanche base speed
      obstacleChanceMult: 0.75, // ~25% lighter obstacle & mound density
      wipeoutRecoverMult: 0.78, // more forgiving recovery
      wipeoutGraceBonus: 0.35,
      boulderIntervalMult: 1.35,
      slopeBoostAdd: -0.012,
    };
  }
  return {
    waveSpeedMult: 1.0,
    obstacleChanceMult: 1.0,
    wipeoutRecoverMult: 1.0,
    wipeoutGraceBonus: 0,
    boulderIntervalMult: 1.0,
    slopeBoostAdd: 0,
  };
}

export interface SimulationState {
  phase: 'title' | 'playing' | 'paused' | 'gameover' | 'victory';
  gameMode: GameMode;
  difficulty: DifficultyPreset;
  time: number;
  hitstopTimer: number;
  trauma: number;
  invulnTimer: number;
  victoryActive: boolean;
  victoryTimer: number;
  escapeTime: number;
  bestEscapeTime: number;
  isNewBestTime: boolean;

  // Player kinematics (downhill is -Z)
  playerX: number;
  playerY: number; // height offset relative to groundBaseY(playerZ)
  playerZ: number;
  velX: number;
  velY: number;
  speed: number; // downhill speed m/s (positive value moving toward -Z)
  headingYaw: number; // ski heading direction in radians (separated from velocity vector for realistic drift)
  slipAmount: number; // 0..1 lateral ski skid/drift intensity
  carveAngle: number; // smoothed -1..1 for ski edging and audio
  tuckAmount: number; // smoothed 0..1
  brakeAmount: number; // smoothed 0..1
  grounded: boolean;
  onIce: boolean;
  onHardpack: boolean; // wind-scoured matte compressed snow (50% lateral grip)
  hardpackStrength: number; // 0..1
  inDeepSnow: boolean;
  inDeepSnowTimer: number;
  wipeoutPhase: WipeoutPhase;
  wipeoutTimer: number;
  wipeoutTapBoost: number; // seconds shaved off get-up via Space/E/VR pump
  wipeoutRollDir: -1 | 1;
  stumbleTimer: number;
  glancingTimer: number;
  crashBurialTimer: number; // counts up to CRASH_BURIAL_DURATION on Tier 4 fatal crash
  crashActive: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;
  jumpCutApplied: boolean;
  lastLandImpact: number;
  landingSquash: number;
  polePushCooldown: number;
  polePushAnimTimer: number;

  // Chasing collapse wave (starts at +Z behind player, moves toward -Z)
  waveZ: number;
  waveSpeed: number;

  // Stats
  distance: number;
  topSpeedKmh: number;
  bestDistance: number;
  score: number;
  comboMultiplier: number;
  highestCombo: number;
  nearMissCount: number;
  wipeoutsSurvived: number;
  comboDecayTimer: number;
  boostTimer: number;
  nearMissBannerTimer: number;
  nearMissBannerCombo: number;
  recordBroken: boolean;
  newRecordBannerTimer: number;
  cleanJumpBannerTimer: number;
  duckUnderBannerTimer: number;
  reason: GameOverReason;
  isNewBest: boolean;

  // Recycled world grid & dynamic hazards
  slabs: SlabData[];
  obstacles: ObstacleData[];
  ramps: RampData[];
  fallingTrees: FallingTreeData[];
  nextFallingTreeDist: number;
  rollingBoulders: RollingBoulderData[];
  nextBoulderTimer: number;
  forks: TrailForkData[];
  nextForkDist: number;
  inShortcut: boolean;
  inMainFork: boolean;
  whiteoutTimer: number; // remaining seconds of active 3.5s gust
  whiteoutIntensity: number; // smooth 0..1 envelope
  nextWhiteoutDist: number;
  minRowGenerated: number;
  maxRowActive: number;
  nextEntityId: number;
  lastPlayerRow: number;
  currentSlabId: number;

  // Per-frame event queue (consumed by renderer/audio)
  events: SimEvent[];
}

function slabCenterX(col: number): number {
  const half = (SIM_CONSTANTS.GRID_COLS * SIM_CONSTANTS.SLAB_WIDTH) / 2;
  return -half + SIM_CONSTANTS.SLAB_WIDTH * (col + 0.5);
}

function slabCenterZ(row: number): number {
  // Row 0 starts at z = 0, positive rows extend downhill (-Z), negative rows extend uphill (+Z)
  return -row * SIM_CONSTANTS.SLAB_LENGTH;
}

export function createSimulation(
  bestDistance = 0,
  gameMode: GameMode = 'endless',
  difficulty: DifficultyPreset = 'extreme',
  bestEscapeTime = 0
): SimulationState {
  const state: SimulationState = {
    phase: 'title',
    gameMode,
    difficulty,
    time: 0,
    hitstopTimer: 0,
    trauma: 0,
    invulnTimer: 0,
    victoryActive: false,
    victoryTimer: 0,
    escapeTime: 0,
    bestEscapeTime,
    isNewBestTime: false,

    playerX: 0,
    playerY: 0,
    playerZ: 0,
    velX: 0,
    velY: 0,
    speed: 14.0,
    headingYaw: 0,
    slipAmount: 0,
    carveAngle: 0,
    tuckAmount: 0,
    brakeAmount: 0,
    grounded: true,
    onIce: false,
    onHardpack: false,
    hardpackStrength: 0,
    inDeepSnow: false,
    inDeepSnowTimer: 0,
    wipeoutPhase: 'none',
    wipeoutTimer: 0,
    wipeoutTapBoost: 0,
    wipeoutRollDir: 1,
    stumbleTimer: 0,
    glancingTimer: 0,
    crashBurialTimer: 0,
    crashActive: false,
    coyoteTimer: SIM_CONSTANTS.COYOTE_TIME,
    jumpBufferTimer: 0,
    jumpCutApplied: false,
    lastLandImpact: 0,
    landingSquash: 0,
    polePushCooldown: 0,
    polePushAnimTimer: 0,

    waveZ: SIM_CONSTANTS.WAVE_START_OFFSET,
    waveSpeed: SIM_CONSTANTS.WAVE_BASE_SPEED,

    distance: 0,
    topSpeedKmh: 0,
    bestDistance,
    score: 0,
    comboMultiplier: 1,
    highestCombo: 1,
    nearMissCount: 0,
    wipeoutsSurvived: 0,
    comboDecayTimer: 0,
    boostTimer: 0,
    nearMissBannerTimer: 0,
    nearMissBannerCombo: 2,
    recordBroken: false,
    newRecordBannerTimer: 0,
    cleanJumpBannerTimer: 0,
    duckUnderBannerTimer: 0,
    reason: null,
    isNewBest: false,

    slabs: [],
    obstacles: [],
    ramps: [],
    fallingTrees: [],
    nextFallingTreeDist: SIM_CONSTANTS.FALLING_TREE_FIRST_DIST,
    rollingBoulders: [],
    nextBoulderTimer: 8.0,
    forks: [],
    nextForkDist: SIM_CONSTANTS.FORK_FIRST_DIST,
    inShortcut: false,
    inMainFork: false,
    whiteoutTimer: 0,
    whiteoutIntensity: 0,
    nextWhiteoutDist: SIM_CONSTANTS.WHITEOUT_START_DIST + 45,
    minRowGenerated: -7,
    maxRowActive: -8,
    nextEntityId: 1,
    lastPlayerRow: 0,
    currentSlabId: -1,

    events: [],
  };

  resetSimulation(state, bestDistance, gameMode, difficulty, bestEscapeTime);
  return state;
}

function populateRow(state: SimulationState, row: number, recycleFrom?: SlabData[]): void {
  const z = slabCenterZ(row);
  const difficulty = Math.min(1, Math.max(0, (row - 6) / 140));
  const tuning = getDifficultyTuning(state.difficulty);
  const approxDist = Math.max(0, row * SIM_CONSTANTS.SLAB_LENGTH);
  const inVillageApproach =
    state.gameMode === 'escape' && approxDist >= SIM_CONSTANTS.VILLAGE_VALLEY_START - 20;
  const isSafe = row <= SIM_CONSTANTS.SAFE_START_ROWS || inVillageApproach;

  // Spawn occasional smooth packed-snow kicker ramps along the meandering run
  const trailX = getTrailCenterX(z);
  const hasKickerRamp =
    !isSafe &&
    row > 9 &&
    row % 11 === 0 &&
    seededRand(row * 13.7 + 1.1) < 0.72 * (state.difficulty === 'chill' ? 0.9 : 1.0);

  if (hasKickerRamp) {
    const laneOffset = (seededRand(row * 5.3 + 2.9) - 0.5) * 11.5;
    state.ramps.push({
      id: state.nextEntityId++,
      x: Math.max(-SIM_CONSTANTS.HALF_COURSE_WIDTH + 3.2, Math.min(SIM_CONSTANTS.HALF_COURSE_WIDTH - 3.2, trailX + laneOffset)),
      z,
      width: 3.6,
      length: 5.4,
      height: 1.05,
    });
  }

  for (let col = 0; col < SIM_CONSTANTS.GRID_COLS; col++) {
    const idx = col;
    const slab: SlabData = recycleFrom
      ? recycleFrom[idx]
      : {
          id: state.nextEntityId++,
          row,
          col,
          x: slabCenterX(col),
          z,
          state: 'solid',
          crackTimer: 0,
          fallY: 0,
          fallVelY: 0,
          rotX: 0,
          rotZ: 0,
          rotVelX: 0,
          rotVelZ: 0,
          tint: 0,
          isIcePatch: false,
          variant: col,
        };

    const r = seededRand(row * 31.7 + col * 17.3);

    slab.row = row;
    slab.col = col;
    slab.x = slabCenterX(col);
    slab.z = z;
    // Keep snowfield continuous and unbroken ahead of the player
    slab.state = 'solid';
    slab.crackTimer = 0;
    slab.fallY = 0;
    slab.fallVelY = 0;
    slab.rotX = 0;
    slab.rotZ = 0;
    slab.rotVelX = (r - 0.5) * 1.4;
    slab.rotVelZ = (seededRand(row * 19.1 + col * 43.2) - 0.5) * 1.2;
    slab.tint = r;
    slab.isIcePatch = false;
    slab.variant = Math.floor(r * 3) % 3;

    if (!recycleFrom) {
      state.slabs.push(slab);
    }
  }

  // Obstacles: deep snow mounds ('boulder'), fallen logs ('log'), and low snow-covered rocks ('rock')
  // Density & hazard clustering scale distinctly past 300m (row 50), 700m (row 116), and 1200m (row 200)
  const tierScale =
    approxDist >= 1200 ? 0.95 : approxDist >= 700 ? 0.65 : approxDist >= 300 ? 0.35 : 0;

  if (!isSafe && !hasKickerRamp && row % 11 !== 1 && row % 11 !== 10) {
    const baseObsChance = Math.min(0.86, 0.28 + difficulty * 0.3 + tierScale * 0.24);
    const obsChance = baseObsChance * tuning.obstacleChanceMult;
    const maxObs =
      state.difficulty === 'chill'
        ? approxDist >= 900 ? 2 : 1
        : approxDist >= 1200 ? 3 : approxDist >= 500 || difficulty > 0.42 ? 2 : 1;
    let numObs = 0;
    if (seededRand(row * 23.1) < obsChance) {
      numObs = 1;
      if (maxObs >= 2 && seededRand(row * 41.9) < (0.38 + tierScale * 0.28) * tuning.obstacleChanceMult) numObs = 2;
      if (maxObs >= 3 && seededRand(row * 61.3) < 0.32 * tuning.obstacleChanceMult) numObs = 3;
    }

    let lastCol = -10;
    for (let i = 0; i < numObs; i++) {
      const colPick = Math.floor(seededRand(row * 11.3 + i * 29.7) * SIM_CONSTANTS.GRID_COLS);
      if (Math.abs(colPick - lastCol) <= 0 && numObs < 3) continue;
      lastCol = colPick;

      const kindRoll = seededRand(row * 37.3 + colPick * 13.1 + i * 7.7);
      // After 300m mix in snow-covered rocks for Tier 2/3/4 hazard tension; cluster snow mounds
      const kind =
        approxDist >= 180 && kindRoll < 0.24 + tierScale * 0.14
          ? 'rock'
          : kindRoll < 0.64
            ? 'boulder'
            : 'log';
      const scale =
        kind === 'rock'
          ? 0.8 + seededRand(row * 53.7 + colPick * 7.1) * 0.55
          : 0.85 + seededRand(row * 53.7 + colPick * 7.1) * 0.46;
      const offsetX = (seededRand(row * 67.1 + colPick * 5.9) - 0.5) * 2.0;

      const xPos = Math.max(
        -SIM_CONSTANTS.HALF_COURSE_WIDTH + 1.5,
        Math.min(SIM_CONSTANTS.HALF_COURSE_WIDTH - 1.5, slabCenterX(colPick) + offsetX)
      );
      const zPos = z + (seededRand(row * 71.3 + colPick) - 0.5) * 1.6;

      state.obstacles.push({
        id: state.nextEntityId++,
        kind,
        x: xPos,
        z: zPos,
        radius:
          kind === 'boulder' ? 1.18 * scale : kind === 'rock' ? 0.92 * scale : 0.58 * scale,
        length: kind === 'log' ? 3.8 * scale : 1.0,
        rotationY: (seededRand(row * 19.7 + colPick * 3.3) - 0.5) * 0.72,
        hit: false,
        scale,
      });

      // Clustered deep snow mounds appear naturally alongside drift obstacles past 300m
      if (kind === 'boulder' && approxDist >= 300 && seededRand(row * 83.1 + i * 11.7) < 0.48) {
        const pairX = Math.max(
          -SIM_CONSTANTS.HALF_COURSE_WIDTH + 1.6,
          Math.min(SIM_CONSTANTS.HALF_COURSE_WIDTH - 1.6, xPos + (seededRand(row * 19.1) < 0.5 ? -2.4 : 2.4))
        );
        state.obstacles.push({
          id: state.nextEntityId++,
          kind: 'boulder',
          x: pairX,
          z: zPos + (seededRand(row * 29.3) - 0.5) * 2.2,
          radius: 1.05 * (0.85 + seededRand(row * 47.9) * 0.35),
          length: 1.0,
          rotationY: seededRand(row * 13.7) * 3.14,
          hit: false,
          scale: 0.9 + seededRand(row * 47.9) * 0.25,
        });
      }
    }
  }
}

export function resetSimulation(
  state: SimulationState,
  bestDistance = state.bestDistance,
  gameMode: GameMode = state.gameMode,
  difficulty: DifficultyPreset = state.difficulty,
  bestEscapeTime = state.bestEscapeTime
): void {
  state.gameMode = gameMode;
  state.difficulty = difficulty;
  state.bestEscapeTime = bestEscapeTime;
  state.isNewBestTime = false;
  state.victoryActive = false;
  state.victoryTimer = 0;
  state.escapeTime = 0;
  setEscapeValleyMode(gameMode === 'escape');

  state.time = 0;
  state.hitstopTimer = 0;
  state.trauma = 0;
  state.invulnTimer = 0;

  state.playerX = 0;
  state.playerY = getTerrainSlopeOffset(0, 0);
  state.playerZ = 0;
  state.velX = 0;
  state.velY = 0;
  state.speed = 14.0;
  state.headingYaw = 0;
  state.slipAmount = 0;
  state.carveAngle = 0;
  state.tuckAmount = 0;
  state.brakeAmount = 0;
  state.grounded = true;
  state.onIce = false;
  state.onHardpack = false;
  state.hardpackStrength = 0;
  state.inDeepSnow = false;
  state.inDeepSnowTimer = 0;
  state.wipeoutPhase = 'none';
  state.wipeoutTimer = 0;
  state.wipeoutTapBoost = 0;
  state.wipeoutRollDir = 1;
  state.stumbleTimer = 0;
  state.glancingTimer = 0;
  state.crashBurialTimer = 0;
  state.crashActive = false;
  state.coyoteTimer = SIM_CONSTANTS.COYOTE_TIME;
  state.jumpBufferTimer = 0;
  state.jumpCutApplied = false;
  state.lastLandImpact = 0;
  state.landingSquash = 0;
  state.polePushCooldown = 0;
  state.polePushAnimTimer = 0;

  const tuning = getDifficultyTuning(state.difficulty);
  state.waveZ = SIM_CONSTANTS.WAVE_START_OFFSET;
  state.waveSpeed = SIM_CONSTANTS.WAVE_BASE_SPEED * tuning.waveSpeedMult;

  state.distance = 0;
  state.topSpeedKmh = 0;
  state.bestDistance = bestDistance;
  state.score = 0;
  state.comboMultiplier = 1;
  state.highestCombo = 1;
  state.nearMissCount = 0;
  state.wipeoutsSurvived = 0;
  state.comboDecayTimer = 0;
  state.boostTimer = 0;
  state.nearMissBannerTimer = 0;
  state.nearMissBannerCombo = 2;
  state.recordBroken = false;
  state.newRecordBannerTimer = 0;
  state.cleanJumpBannerTimer = 0;
  state.duckUnderBannerTimer = 0;
  state.reason = null;
  state.isNewBest = false;

  state.slabs = [];
  state.obstacles = [];
  state.ramps = [];
  state.fallingTrees = [];
  state.nextFallingTreeDist = SIM_CONSTANTS.FALLING_TREE_FIRST_DIST + 20;
  state.rollingBoulders = [];
  state.nextBoulderTimer = 8.5;
  state.forks = [];
  state.nextForkDist = SIM_CONSTANTS.FORK_FIRST_DIST;
  state.inShortcut = false;
  state.inMainFork = false;
  state.whiteoutTimer = 0;
  state.whiteoutIntensity = 0;
  state.nextWhiteoutDist = SIM_CONSTANTS.WHITEOUT_START_DIST + 45;
  state.nextEntityId = 1;
  state.lastPlayerRow = 0;
  state.currentSlabId = -1;
  state.events = [];

  const startRow = -7;
  state.minRowGenerated = startRow;
  for (let i = 0; i < SIM_CONSTANTS.GRID_ROWS; i++) {
    const row = startRow + i;
    populateRow(state, row);
    state.maxRowActive = row;
  }

  // Collapse the very back 2 rows immediately for dramatic visual backdrop
  for (const slab of state.slabs) {
    if (slab.z > state.waveZ) {
      slab.state = 'falling';
      slab.fallY = -8 - (slab.z - state.waveZ) * 0.9;
      slab.rotX = 0.4;
      slab.rotZ = (slab.tint - 0.5) * 0.5;
    }
  }
}

export function getSlabUnder(state: SimulationState, x: number, z: number): SlabData | null {
  const halfCourse = (SIM_CONSTANTS.GRID_COLS * SIM_CONSTANTS.SLAB_WIDTH) / 2;
  const col = Math.floor((x + halfCourse) / SIM_CONSTANTS.SLAB_WIDTH);
  if (col < 0 || col >= SIM_CONSTANTS.GRID_COLS) return null;
  const row = Math.round(-z / SIM_CONSTANTS.SLAB_LENGTH);
  for (let i = 0; i < state.slabs.length; i++) {
    const slab = state.slabs[i];
    if (slab.row === row && slab.col === col) return slab;
  }
  return null;
}

export function getRampHeightAt(
  state: SimulationState,
  x: number,
  z: number
): { height: number; onRamp: boolean; atLip: boolean; ramp: RampData | null } {
  for (let i = 0; i < state.ramps.length; i++) {
    const r = state.ramps[i];
    const halfW = r.width / 2;
    const halfL = r.length / 2;
    if (x >= r.x - halfW && x <= r.x + halfW && z >= r.z - halfL && z <= r.z + halfL) {
      // Player travels from +Z (uphill entry) to -Z (downhill lip)
      const t = (r.z + halfL - z) / r.length; // 0 at entry, 1 at lip
      const clampedT = Math.max(0, Math.min(1, t));
      const height = r.height * clampedT * clampedT;
      return {
        height,
        onRamp: true,
        atLip: clampedT > 0.84,
        ramp: r,
      };
    }
  }
  return { height: 0, onRamp: false, atLip: false, ramp: null };
}

/**
 * Shared pure adrenaline near-miss trigger for both obstacles and inner-edge snow-monster trees.
 */
export function triggerNearMiss(
  state: SimulationState,
  x: number,
  z: number,
  source: 'tree' | 'obstacle'
): void {
  if (state.phase !== 'playing') return;
  state.boostTimer = SIM_CONSTANTS.BOOST_DURATION;
  state.nearMissCount += 1;
  state.comboMultiplier = Math.min(10, state.comboMultiplier + 1);
  if (state.comboMultiplier > state.highestCombo) {
    state.highestCombo = state.comboMultiplier;
  }
  state.comboDecayTimer = SIM_CONSTANTS.COMBO_DECAY_WINDOW;
  state.nearMissBannerTimer = 1.65;
  state.nearMissBannerCombo = state.comboMultiplier;
  state.score += 120 * state.comboMultiplier;
  // Immediate crisp adrenaline surge capped safely near boosted max
  const boostedMax = SIM_CONSTANTS.MAX_SPEED * SIM_CONSTANTS.BOOST_SPEED_MULT;
  state.speed = Math.min(boostedMax, state.speed * 1.16);
  state.trauma = Math.min(1, state.trauma + 0.14);
  state.events.push({
    type: 'near_miss',
    intensity: 0.9,
    x,
    z,
    combo: state.comboMultiplier,
    source,
  });
}

/**
 * Triggers a ski pole-push acceleration impulse (Desktop E / Left-Click or VR controller swing).
 * Returns true if the push fired, false if blocked by cooldown, airborne state, or phase.
 */
export function triggerPolePush(state: SimulationState): boolean {
  if (state.phase !== 'playing' || state.crashActive) return false;
  if (state.wipeoutPhase !== 'none') return false;
  if (state.polePushCooldown > 0) return false;
  if (!state.grounded && state.coyoteTimer <= 0) return false;

  state.polePushCooldown = SIM_CONSTANTS.POLE_PUSH_COOLDOWN;
  state.polePushAnimTimer = SIM_CONSTANTS.POLE_PUSH_ANIM_DURATION;

  const boostMult = state.boostTimer > 0 ? SIM_CONSTANTS.BOOST_SPEED_MULT : 1.0;
  const maxAllowed = SIM_CONSTANTS.MAX_SPEED * boostMult;
  // Stronger recovery burst out of low speed or deep snow mounds
  const recoveryFactor = state.inDeepSnow ? 1.35 : state.speed < 16 ? 1.25 : state.speed > 32 ? 0.6 : 1.0;
  state.speed = Math.min(
    maxAllowed,
    state.speed + SIM_CONSTANTS.POLE_PUSH_SPEED_IMPULSE * recoveryFactor
  );
  state.trauma = Math.min(1, state.trauma + 0.06);
  state.events.push({
    type: 'pole_push',
    intensity: 1,
    x: state.playerX,
    z: state.playerZ,
  });
  return true;
}

/**
 * Triggers Tier 2 Wipeout, Slide & Recovery (~2.1s: 1.1s sliding + 1.0s scrambling back up).
 */
export function triggerWipeout(
  state: SimulationState,
  source: 'rock' | 'log' | 'tree' | 'landing' | 'boulder',
  x = state.playerX,
  z = state.playerZ,
  pushDir: -1 | 1 = 1
): void {
  if (state.phase !== 'playing' || state.crashActive || state.wipeoutPhase !== 'none') return;
  state.wipeoutPhase = 'sliding';
  state.wipeoutTimer = 0;
  state.wipeoutTapBoost = 0;
  state.wipeoutRollDir = pushDir;
  state.comboMultiplier = 1;
  state.boostTimer = 0;
  state.hitstopTimer = 0.05;
  state.trauma = Math.min(1, state.trauma + 0.86);
  state.speed = Math.max(SIM_CONSTANTS.MIN_SPEED, state.speed * 0.56);
  state.velX += pushDir * 4.2;
  state.events.push({
    type: 'wipeout_start',
    intensity: 1,
    x,
    z,
    source,
  });
  state.events.push({
    type: 'obstacle_hit',
    intensity: 1,
    x,
    z,
    source,
  });
}

/**
 * Interactive get-up boost: tapping Space / E or pumping VR controllers during wipeout recovery
 * shaves ~0.4s off the standing-up duration so skilled players scramble away faster.
 */
export function triggerWipeoutTap(state: SimulationState): boolean {
  if (state.phase !== 'playing' || state.crashActive || state.wipeoutPhase === 'none') return false;
  // Allow tapping slightly before stand-up phase starts or during get-up
  if (state.wipeoutTimer < SIM_CONSTANTS.WIPEOUT_SLIDE_DURATION * 0.55) return false;
  const maxBoost = SIM_CONSTANTS.WIPEOUT_GETUP_DURATION * 0.58;
  if (state.wipeoutTapBoost >= maxBoost) return false;

  state.wipeoutTapBoost = Math.min(maxBoost, state.wipeoutTapBoost + SIM_CONSTANTS.WIPEOUT_TAP_SHAVE);
  state.wipeoutTimer += SIM_CONSTANTS.WIPEOUT_TAP_SHAVE * 0.5;
  state.trauma = Math.min(1, state.trauma + 0.08);
  state.events.push({
    type: 'wipeout_getup_tap',
    intensity: 0.7,
    x: state.playerX,
    z: state.playerZ,
  });
  return true;
}

/**
 * Triggers Tier 3 Glancing Shoulder Deflection: sharp sideways knockback, ~40% speed drop,
 * brief ear-ringing / muffled audio event, NO instant death.
 */
export function triggerGlancingHit(
  state: SimulationState,
  x: number,
  z: number,
  pushDir: -1 | 1,
  source: 'tree' | 'rock' = 'tree'
): void {
  if (state.phase !== 'playing' || state.crashActive || state.invulnTimer > 0) return;
  state.speed = Math.max(SIM_CONSTANTS.MIN_SPEED, state.speed * 0.6);
  state.velX = pushDir * Math.max(9.5, Math.abs(state.velX) + 5.8);
  state.playerX += pushDir * 0.48;
  state.trauma = Math.min(1, state.trauma + 0.76);
  state.hitstopTimer = 0.038;
  state.invulnTimer = 0.55;
  state.glancingTimer = 1.4;
  state.comboMultiplier = 1;
  state.boostTimer = 0;
  state.events.push({
    type: 'glancing_hit',
    intensity: 0.95,
    x,
    z,
    source,
  });
}

/**
 * Triggers Tier 4 Direct High-Speed Fatal Crash (> 60 km/h head-on impact):
 * violent crunch, skis detach/tumble ahead, rapid snow burial into Game Over.
 */
export function triggerFatalCrash(
  state: SimulationState,
  x: number,
  z: number,
  source: 'tree' | 'rock' | 'boulder'
): void {
  if (state.phase !== 'playing' || state.crashActive) return;
  state.crashActive = true;
  state.crashBurialTimer = 0;
  state.trauma = 1.0;
  state.hitstopTimer = 0.075;
  state.comboMultiplier = 1;
  state.boostTimer = 0;
  state.events.push({
    type: 'fatal_crash',
    intensity: 1,
    x,
    z,
    source,
  });
}

/**
 * Resolves tiered physical impact with a real snow-monster tree trunk:
 * - Outer shallow graze -> Tier 3 Glancing shoulder deflection (~40% speed drop)
 * - Direct moderate-speed hit (< 55 km/h) -> Tier 2 Wipeout & recovery
 * - Direct high-speed head-on (> 60 km/h, or >= 55 km/h dead-center) -> Tier 4 Fatal Crash
 */
export function handleTreeCollision(
  state: SimulationState,
  treeX: number,
  treeZ: number,
  coreRadius: number
): 'none' | 'glancing' | 'wipeout' | 'fatal' {
  if (state.phase !== 'playing' || state.crashActive || state.invulnTimer > 0) return 'none';
  if (state.wipeoutPhase !== 'none') return 'none';

  const dx = state.playerX - treeX;
  const dz = state.playerZ - treeZ;
  const dist = Math.hypot(dx, dz);
  const hitRadius = coreRadius + 0.42;
  if (dist > hitRadius) return 'none';

  const pushDir: -1 | 1 = dx >= 0 ? 1 : -1;
  const normalizedOffset = Math.abs(dx) / Math.max(0.1, hitRadius);

  // Outer shallow edge graze -> Tier 3 Glancing Shoulder Deflection
  if (normalizedOffset > 0.54) {
    triggerGlancingHit(state, treeX, treeZ, pushDir, 'tree');
    return 'glancing';
  }

  // Head-on core impact: check speed threshold
  if (state.speed >= SIM_CONSTANTS.FATAL_CRASH_SPEED_MS) {
    triggerFatalCrash(state, treeX, treeZ, 'tree');
    return 'fatal';
  }

  if (state.speed <= SIM_CONSTANTS.WIPEOUT_TREE_SPEED_MAX_MS) {
    triggerWipeout(state, 'tree', treeX, treeZ, pushDir);
    return 'wipeout';
  }

  // Borderline 55–60 km/h grazing core -> violent glancing deflection
  triggerGlancingHit(state, treeX, treeZ, pushDir, 'tree');
  return 'glancing';
}

/**
 * Spawns a tall snow-laden pine at the trail edge ~55m ahead that cracks and topples across the run.
 */
export function spawnFallingTree(
  state: SimulationState,
  forcedVariant?: FallingTreeVariant,
  forcedSide?: -1 | 1,
  forcedZ?: number
): FallingTreeData {
  const z = forcedZ ?? state.playerZ - SIM_CONSTANTS.FALLING_TREE_SPAWN_AHEAD;
  const trailX = getTrailCenterX(z);
  const side: -1 | 1 = forcedSide ?? (seededRand(state.nextEntityId * 7.1 + state.distance) < 0.5 ? -1 : 1);
  const variant: FallingTreeVariant =
    forcedVariant ?? (seededRand(state.nextEntityId * 13.3 + state.time) < 0.5 ? 'high' : 'low');

  const tree: FallingTreeData = {
    id: state.nextEntityId++,
    variant,
    side,
    baseX: trailX + side * 11.4,
    z,
    fallProgress: 0,
    fallDuration: 1.35,
    spanWidth: 13.4,
    clearanceY:
      variant === 'high'
        ? SIM_CONSTANTS.FALLING_TREE_HIGH_CLEARANCE
        : SIM_CONSTANTS.FALLING_TREE_LOW_HEIGHT,
    landed: false,
    resolved: false,
    hit: false,
  };
  state.fallingTrees.push(tree);
  state.events.push({
    type: 'tree_crack',
    intensity: 1,
    x: tree.baseX,
    z: tree.z,
    variant: tree.variant,
  });
  return tree;
}

/**
 * Launches a jagged packed-snow boulder tumbling downhill from behind faster than the avalanche wall.
 */
export function spawnRollingBoulder(
  state: SimulationState,
  forcedLane?: BoulderLane
): RollingBoulderData {
  const lanes: BoulderLane[] = ['left', 'center', 'right'];
  const lane: BoulderLane =
    forcedLane ?? lanes[Math.floor(seededRand(state.nextEntityId * 19.7 + state.time * 3.1) * 3) % 3];
  const offsetX = lane === 'left' ? -4.3 : lane === 'right' ? 4.3 : 0;
  const z = state.waveZ + 1.5;
  const radius = 0.72 + seededRand(state.nextEntityId * 11.9 + state.distance) * 0.26; // 1.44..1.96m wide
  const speed = Math.max(state.waveSpeed + 10.5, state.speed + 6.5);
  const boulder: RollingBoulderData = {
    id: state.nextEntityId++,
    lane,
    offsetX,
    x: getTrailCenterX(z) + offsetX,
    z,
    radius,
    speed,
    rotX: 0,
    rotZ: (seededRand(state.nextEntityId * 5.3) - 0.5) * 0.5,
    hit: false,
    passed: false,
  };
  state.rollingBoulders.push(boulder);
  state.events.push({
    type: 'boulder_launch',
    intensity: 1,
    x: boulder.x,
    z: boulder.z,
    lane: boulder.lane,
  });
  return boulder;
}

/**
 * Spawns a ~180m forked trail splitting into a wide gentle Main Slope and a tight steep Forest Shortcut.
 * Also plants an exit snow kicker ramp near the end of the shortcut.
 */
export function spawnTrailFork(
  state: SimulationState,
  forcedStartZ?: number,
  forcedSide?: -1 | 1
): TrailForkData {
  const startZ = forcedStartZ ?? state.playerZ - 110;
  const endZ = startZ - SIM_CONSTANTS.FORK_LENGTH;
  const shortcutSide: -1 | 1 =
    forcedSide ?? (seededRand(state.nextEntityId * 9.3 + state.distance) < 0.5 ? -1 : 1);

  const fork: TrailForkData = {
    id: state.nextEntityId++,
    startZ,
    endZ,
    shortcutSide,
    dividerCenterOffset: shortcutSide * 2.2,
    shortcutOffsetX: shortcutSide * 7.2,
    shortcutHalfW: 2.55,
  };
  state.forks.push(fork);

  // Place a small packed-snow kicker ramp near the shortcut exit for a dramatic high-speed rejoin
  const rampZ = endZ + 22;
  const rampX = getTrailCenterX(rampZ) + fork.shortcutOffsetX;
  state.ramps.push({
    id: state.nextEntityId++,
    x: rampX,
    z: rampZ,
    width: 3.1,
    length: 4.8,
    height: 1.0,
  });

  return fork;
}

/**
 * Triggers a dramatic 3.5-second alpine whiteout wind gust thickening fog and crosswind snow sheets.
 */
export function triggerWhiteoutGust(state: SimulationState): void {
  if (state.phase !== 'playing') return;
  state.whiteoutTimer = SIM_CONSTANTS.WHITEOUT_DURATION;
  state.events.push({
    type: 'whiteout_start',
    intensity: 1,
  });
}

function triggerGameOver(state: SimulationState, reason: GameOverReason): void {
  if (state.phase === 'gameover' || state.phase === 'victory' || state.victoryActive) return;
  state.phase = 'gameover';
  state.reason = reason;
  const finalDist = Math.round(state.distance);
  if (state.gameMode === 'endless' && finalDist > state.bestDistance) {
    state.bestDistance = finalDist;
    state.isNewBest = true;
  }
  state.events.push({ type: 'gameover', intensity: 1, reason });
}

export function stepSimulation(
  state: SimulationState,
  input: InputState,
  rawDt: number
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.events.length = 0;

  // Decay trauma & hit effects even during hitstop
  state.trauma = Math.max(0, state.trauma - dt * 1.9);
  state.landingSquash = Math.max(0, state.landingSquash - dt * 5.2);

  if (state.phase !== 'playing') {
    if (state.phase === 'title') {
      state.time += dt;
    }
    return;
  }

  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    return;
  }

  state.time += dt;
  state.invulnTimer = Math.max(0, state.invulnTimer - dt);
  state.boostTimer = Math.max(0, state.boostTimer - dt);
  state.nearMissBannerTimer = Math.max(0, state.nearMissBannerTimer - dt);
  state.newRecordBannerTimer = Math.max(0, state.newRecordBannerTimer - dt);
  state.cleanJumpBannerTimer = Math.max(0, state.cleanJumpBannerTimer - dt);
  state.duckUnderBannerTimer = Math.max(0, state.duckUnderBannerTimer - dt);
  state.polePushCooldown = Math.max(0, state.polePushCooldown - dt);
  state.polePushAnimTimer = Math.max(0, state.polePushAnimTimer - dt);
  state.stumbleTimer = Math.max(0, state.stumbleTimer - dt);
  state.glancingTimer = Math.max(0, state.glancingTimer - dt);
  state.inDeepSnowTimer = Math.max(0, state.inDeepSnowTimer - dt);
  state.inDeepSnow = state.inDeepSnowTimer > 0;

  // Tier 4 Fatal Crash rapid snow-burial countdown into Game Over
  if (state.crashActive) {
    state.crashBurialTimer += dt;
    state.speed = Math.max(0, state.speed * Math.exp(-5.2 * dt));
    state.velX *= Math.exp(-5.0 * dt);
    state.playerZ -= state.speed * dt;
    state.waveZ -= state.waveSpeed * 0.65 * dt;
    if (state.crashBurialTimer >= SIM_CONSTANTS.CRASH_BURIAL_DURATION) {
      triggerGameOver(state, 'crash');
    }
    return;
  }

  if (state.comboMultiplier > 1) {
    state.comboDecayTimer = Math.max(0, state.comboDecayTimer - dt);
    if (state.comboDecayTimer <= 0 && state.boostTimer <= 0) {
      state.comboMultiplier = 1;
    }
  }

  const tuning = getDifficultyTuning(state.difficulty);

  // Escape Mode 2,000m Victory Braking Sequence:
  // Smoothly brake player into a snow-spray ski stop while avalanche halts behind barrier.
  if (state.victoryActive) {
    state.victoryTimer += dt;
    state.speed = Math.max(0, state.speed * Math.exp(-1.95 * dt));
    state.playerZ -= state.speed * dt;
    const center = getTrailCenterX(state.playerZ);
    state.playerX += (center - state.playerX) * (1 - Math.exp(-2.8 * dt));
    state.velX *= Math.exp(-4.0 * dt);
    state.carveAngle *= Math.exp(-4.5 * dt);
    state.headingYaw *= Math.exp(-4.5 * dt);
    state.tuckAmount *= Math.exp(-6.0 * dt);
    state.brakeAmount = Math.min(1, state.brakeAmount + dt * 5.0);
    state.slipAmount = state.speed > 1.8 ? Math.min(0.85, state.speed / 16) : 0;
    state.playerY = getTerrainSlopeOffset(state.playerX, state.playerZ);
    state.grounded = true;
    state.whiteoutIntensity = Math.max(0, state.whiteoutIntensity - dt * 1.4);
    // Avalanche halts safely behind the village deflection barrier
    state.waveZ = Math.max(state.waveZ, -SIM_CONSTANTS.ESCAPE_DISTANCE + 10);
    state.waveSpeed = 0;

    if (state.victoryTimer >= SIM_CONSTANTS.VICTORY_BRAKE_DURATION || state.speed < 0.8) {
      state.speed = 0;
      state.phase = 'victory';
      if (state.bestEscapeTime <= 0 || state.escapeTime < state.bestEscapeTime) {
        state.bestEscapeTime = state.escapeTime;
        state.isNewBestTime = true;
      }
      state.events.push({ type: 'victory', intensity: 1 });
    }
    return;
  }

  const boostMult = state.boostTimer > 0 ? SIM_CONSTANTS.BOOST_SPEED_MULT : 1.0;

  // Handle Tier 2 Wipeout, Slide & Interactive Recovery state machine
  if (state.wipeoutPhase !== 'none') {
    state.wipeoutTimer += dt;
    const slideDur = SIM_CONSTANTS.WIPEOUT_SLIDE_DURATION * tuning.wipeoutRecoverMult;
    const getUpBase = SIM_CONSTANTS.WIPEOUT_GETUP_DURATION * tuning.wipeoutRecoverMult;
    const totalWipeout = slideDur + Math.max(0.28, getUpBase - state.wipeoutTapBoost * 0.45);

    if (state.wipeoutTimer >= slideDur && state.wipeoutPhase === 'sliding') {
      state.wipeoutPhase = 'getup';
    }

    // Bleed speed downhill with snow friction while sliding/scrambling
    state.speed = Math.max(
      SIM_CONSTANTS.MIN_SPEED * 1.12,
      state.speed * Math.exp(-1.18 * dt)
    );
    state.velX *= Math.exp(-2.8 * dt);
    state.slipAmount = Math.max(0.4, state.slipAmount * Math.exp(-1.8 * dt));
    state.tuckAmount *= Math.exp(-8 * dt);
    state.brakeAmount *= Math.exp(-8 * dt);

    if (state.wipeoutTimer >= totalWipeout) {
      state.wipeoutPhase = 'none';
      state.wipeoutTimer = 0;
      state.wipeoutTapBoost = 0;
      state.wipeoutsSurvived += 1;
      state.invulnTimer = SIM_CONSTANTS.WIPEOUT_GRACE_DURATION + tuning.wipeoutGraceBonus;
      state.events.push({
        type: 'wipeout_recover',
        intensity: 0.7,
        x: state.playerX,
        z: state.playerZ,
      });
    }
  } else {
    // Smooth input stances
    const targetTuck = input.tuck && !input.brake ? 1 : 0;
    const targetBrake = input.brake ? 1 : 0;
    state.tuckAmount += (targetTuck - state.tuckAmount) * (1 - Math.exp(-9 * dt));
    state.brakeAmount += (targetBrake - state.brakeAmount) * (1 - Math.exp(-10 * dt));

    // Sample wind-scoured hardpack patch under skis (pure matte white compressed snow, NO blue ice)
    const hardpack = state.grounded
      ? isWindScouredHardpack(state.playerX, state.playerZ)
      : 0;
    state.hardpackStrength = hardpack;
    state.onHardpack = hardpack > 0.35;

    // Realistic momentum-based ski carving: separate ski heading direction from velocity vector
    const steerClamped = Math.max(-1, Math.min(1, input.steer));
    const sluggishFactor = state.inDeepSnow ? 0.45 : state.stumbleTimer > 0 ? 0.65 : 1.0;
    const carveRate = (state.grounded ? 7.4 : 4.2) * sluggishFactor;
    state.carveAngle += (steerClamped - state.carveAngle) * (1 - Math.exp(-carveRate * dt));

    // Ski heading rotates toward steer command independently of momentum vector
    const targetHeading = steerClamped * (state.grounded ? 0.56 : 0.38);
    state.headingYaw += (targetHeading - state.headingYaw) * (1 - Math.exp(-8.5 * sluggishFactor * dt));

    // Lateral grip drops by ~50% on wind-scoured hardpack patches and shrinks slightly in deep powder
    const gripMult = state.onHardpack
      ? SIM_CONSTANTS.HARDPACK_GRIP_MULT
      : state.inDeepSnow
        ? 0.62
        : 1.0;

    // Desired lateral velocity comes from ski heading projected through downhill speed
    const desiredVelX =
      Math.sin(state.headingYaw) * Math.max(14.0, state.speed * 0.96) * (state.grounded ? 1.05 : 0.58);
    const highSpeedSlipDrag = state.speed > 19.4 ? 0.72 : 1.0; // > 70 km/h carving drifts wider
    const lateralGrip = state.grounded ? 5.6 * gripMult * highSpeedSlipDrag : 1.85;
    state.velX += (desiredVelX - state.velX) * (1 - Math.exp(-lateralGrip * dt));

    // Lateral skid / drift intensity between ski heading and actual velocity direction
    const velYaw = Math.atan2(state.velX, Math.max(6.0, state.speed));
    const yawDiff = Math.abs(state.headingYaw - velYaw);
    const carveAtSpeed =
      state.speed > 19.4 && Math.abs(state.carveAngle) > 0.38
        ? (Math.abs(state.carveAngle) - 0.38) * 1.15
        : 0;
    const hardpackSlip =
      state.onHardpack && Math.abs(state.carveAngle) > 0.25
        ? Math.abs(state.carveAngle) * 0.65
        : 0;
    const targetSlip = state.grounded
      ? Math.min(1, yawDiff * 2.15 + carveAtSpeed + hardpackSlip)
      : 0;
    state.slipAmount += (targetSlip - state.slipAmount) * (1 - Math.exp(-10 * dt));

    // Local slope steepness matters: steeper terrain naturally accelerates skis faster
    const localSteep = getLocalSlopeSteepness(state.playerX, state.playerZ);
    const tierDistBoost =
      state.distance >= 1200 ? 0.085 : state.distance >= 700 ? 0.055 : state.distance >= 300 ? 0.025 : 0;
    const slopeAccelBonus = (localSteep - 0.22 + tierDistBoost + tuning.slopeBoostAdd) * 18.0;

    // Speed model: base gravity + local steepness + tuck + near-miss boost + shortcut - carve/skid drag
    const skidDrag = state.slipAmount * (state.grounded ? 4.4 : 0.2);
    const carveDrag = Math.abs(state.carveAngle) * (state.grounded ? 2.6 : 0.35);
    const difficultyBoost = Math.min(9.5, state.distance * 0.0085);
    const shortcutBonus = state.inShortcut ? SIM_CONSTANTS.FORK_SHORTCUT_SPEED_BONUS : 0;

    let targetSpeed =
      SIM_CONSTANTS.BASE_CRUISE_SPEED + difficultyBoost + shortcutBonus + slopeAccelBonus * 0.7 - carveDrag - skidDrag;
    if (input.tuck && !input.brake) {
      targetSpeed =
        SIM_CONSTANTS.TUCK_TARGET_SPEED +
        difficultyBoost * 0.72 +
        shortcutBonus * 0.85 +
        slopeAccelBonus * 0.85 -
        carveDrag * 0.45 -
        skidDrag * 0.55;
    } else if (input.brake) {
      targetSpeed = SIM_CONSTANTS.BRAKE_TARGET_SPEED;
    }
    targetSpeed *= boostMult;
    const dynamicMax = (SIM_CONSTANTS.MAX_SPEED + (state.inShortcut ? 5.5 : 0)) * boostMult;
    targetSpeed = Math.max(SIM_CONSTANTS.MIN_SPEED, Math.min(dynamicMax, targetSpeed));

    const accelRate =
      input.brake
        ? 4.8
        : state.inDeepSnow
          ? 2.8
          : input.tuck
            ? 2.05 + Math.max(0, slopeAccelBonus * 0.14)
            : state.speed < targetSpeed
              ? 1.38 + Math.max(0, slopeAccelBonus * 0.1)
              : 0.92;
    if (state.grounded) {
      state.speed += (targetSpeed - state.speed) * (1 - Math.exp(-accelRate * dt));
      if (state.inDeepSnow) {
        // Heavy ongoing nonlinear drag inside deep powder mounds
        state.speed = Math.max(
          SIM_CONSTANTS.MIN_SPEED,
          state.speed - (state.speed * state.speed * 0.011 + 4.5) * dt
        );
      }
    } else {
      // Minimal air drag
      state.speed = Math.max(SIM_CONSTANTS.MIN_SPEED, state.speed - dt * 0.45);
    }
  }

  // Advance horizontal position smoothly within the organic meandering ski run
  state.playerX += state.velX * dt;
  const runCenter = getTrailCenterX(state.playerZ);
  const runHalfW = 10.8;
  if (state.playerX < runCenter - runHalfW) {
    state.playerX = runCenter - runHalfW;
    state.velX = Math.max(0, state.velX * -0.2);
  } else if (state.playerX > runCenter + runHalfW) {
    state.playerX = runCenter + runHalfW;
    state.velX = Math.min(0, state.velX * -0.2);
  }

  const prevZ = state.playerZ;
  state.playerZ -= state.speed * dt;
  const distDelta = Math.max(0, prevZ - state.playerZ);
  state.distance = Math.max(state.distance, -state.playerZ);
  state.score += distDelta * 10 * state.comboMultiplier * (state.inShortcut ? 1.5 : 1.0);

  // Detect Escape Mode 2,000m Alpine Rescue Village Victory!
  if (
    state.gameMode === 'escape' &&
    !state.victoryActive &&
    state.distance >= SIM_CONSTANTS.ESCAPE_DISTANCE
  ) {
    state.victoryActive = true;
    state.victoryTimer = 0;
    state.escapeTime = state.time;
    state.waveZ = Math.max(state.waveZ, -SIM_CONSTANTS.ESCAPE_DISTANCE + 10);
    state.waveSpeed = 0;
    state.wipeoutPhase = 'none';
    state.invulnTimer = 5.0;
    state.events.push({
      type: 'victory_start',
      intensity: 1,
      x: state.playerX,
      z: state.playerZ,
    });
    return;
  }

  // Detect crossing the personal best record marker flag mid-run (Endless Mode)
  if (
    state.gameMode === 'endless' &&
    !state.recordBroken &&
    state.bestDistance > SIM_CONSTANTS.RECORD_FLAG_MIN_DISTANCE &&
    state.distance >= state.bestDistance
  ) {
    state.recordBroken = true;
    state.newRecordBannerTimer = 2.9;
    state.events.push({
      type: 'new_record',
      intensity: 1,
      x: state.playerX,
      z: state.playerZ,
    });
  }

  const kmh = state.speed * 3.6;
  if (kmh > state.topSpeedKmh) {
    state.topSpeedKmh = kmh;
  }

  // Jump buffering & coyote time (Space also triggers wipeout recovery tap!)
  if (input.jumpJustPressed) {
    if (state.wipeoutPhase !== 'none') {
      triggerWipeoutTap(state);
    } else {
      state.jumpBufferTimer = SIM_CONSTANTS.JUMP_BUFFER;
    }
  } else {
    state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - dt);
  }

  if (state.grounded) {
    state.coyoteTimer = SIM_CONSTANTS.COYOTE_TIME;
    state.jumpCutApplied = false;
  } else {
    state.coyoteTimer = Math.max(0, state.coyoteTimer - dt);
  }

  if (state.wipeoutPhase === 'none' && state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
    state.velY = SIM_CONSTANTS.JUMP_SPEED;
    state.grounded = false;
    state.coyoteTimer = 0;
    state.jumpBufferTimer = 0;
    state.events.push({ type: 'jump', intensity: 0.75 });
  }

  // Variable jump height cut if released early while rising
  if (!state.grounded && !input.jumpHeld && state.velY > 2.0 && !state.jumpCutApplied) {
    state.velY *= 0.62;
    state.jumpCutApplied = true;
  }

  // Sample underlying snowpack slab, ramp & continuous terrain heightfield
  const slab = getSlabUnder(state, state.playerX, state.playerZ);
  const rampInfo = getRampHeightAt(state, state.playerX, state.playerZ);
  const terrainOff = getTerrainSlopeOffset(state.playerX, state.playerZ);
  const hasSupport =
    slab !== null &&
    (slab.state === 'solid' || slab.state === 'cracking');

  const floorHeight = rampInfo.onRamp
    ? terrainOff + rampInfo.height
    : hasSupport
      ? terrainOff + slab!.fallY
      : -100;

  if (state.grounded) {
    if (rampInfo.onRamp) {
      state.playerY = terrainOff + rampInfo.height;
      state.onIce = false;
      if (rampInfo.atLip) {
        state.velY = SIM_CONSTANTS.RAMP_LAUNCH_SPEED + state.speed * 0.14;
        state.grounded = false;
        state.coyoteTimer = 0;
        state.speed = Math.min(SIM_CONSTANTS.MAX_SPEED, state.speed + 3.2);
        state.events.push({
          type: 'ramp_launch',
          intensity: 1,
          x: state.playerX,
          z: state.playerZ,
        });
      }
    } else if (!hasSupport) {
      state.grounded = false;
      state.onIce = false;
    } else {
      state.playerY = terrainOff + slab!.fallY;
      state.onIce = false;
      // Trigger cracking from player weight!
      if (slab!.state === 'solid') {
        slab!.state = 'cracking';
        slab!.crackTimer = 0;
        state.currentSlabId = slab!.id;
        state.events.push({
          type: 'crack',
          intensity: 0.7 + slab!.tint * 0.3,
          x: slab!.x,
          z: slab!.z,
        });
      }
    }
  } else {
    // Airborne physics
    state.velY -= SIM_CONSTANTS.GRAVITY * dt;
    state.playerY += state.velY * dt;

    if (state.velY <= 0 && (hasSupport || rampInfo.onRamp) && state.playerY <= floorHeight && state.playerY >= floorHeight - 1.35) {
      const impact = Math.min(1, Math.abs(state.velY) / 14);
      state.playerY = floorHeight;
      state.velY = 0;
      state.grounded = true;
      state.lastLandImpact = impact;
      state.landingSquash = Math.min(1, impact * 0.85 + 0.2);
      state.trauma = Math.min(1, state.trauma + impact * 0.28);
      state.events.push({
        type: 'land',
        intensity: impact,
        x: state.playerX,
        z: state.playerZ,
      });

      // Evaluate hard landing stumble or bad sideways landing wipeout
      const sidewaysSeverity = Math.abs(state.carveAngle) + state.slipAmount * 0.65;
      if (state.wipeoutPhase === 'none' && impact > 0.66 && sidewaysSeverity > 0.88) {
        triggerWipeout(
          state,
          'landing',
          state.playerX,
          state.playerZ,
          state.carveAngle >= 0 ? 1 : -1
        );
      } else if (
        state.wipeoutPhase === 'none' &&
        impact > 0.58 &&
        (!input.tuck || Math.abs(state.carveAngle) > 0.45)
      ) {
        state.stumbleTimer = 0.55;
        state.landingSquash = 1.0;
        state.speed = Math.max(SIM_CONSTANTS.MIN_SPEED, state.speed * 0.75);
        state.trauma = Math.min(1, state.trauma + 0.42);
        state.events.push({
          type: 'stumble',
          intensity: Math.min(1, impact),
          x: state.playerX,
          z: state.playerZ,
        });
      }

      if (slab && slab.state === 'solid') {
        slab.state = 'cracking';
        slab.crackTimer = 0;
        state.events.push({
          type: 'crack',
          intensity: 0.9,
          x: slab.x,
          z: slab.z,
        });
      }
    }
  }

  // Update tiered obstacle collisions (Tier 1 Deep Snow Mound, Tier 2 Wipeout, Tier 3 Glancing, Tier 4 Fatal Crash)
  if (state.invulnTimer <= 0 && state.wipeoutPhase === 'none') {
    for (let i = 0; i < state.obstacles.length; i++) {
      const obs = state.obstacles[i];
      if (obs.hit) continue;
      const dz = Math.abs(state.playerZ - obs.z);
      if (dz > 2.4) continue;

      const terrainOffObs = getTerrainSlopeOffset(obs.x, obs.z);
      const clearanceY =
        terrainOffObs +
        (obs.kind === 'boulder'
          ? 1.25 * obs.scale
          : obs.kind === 'rock'
            ? 1.35 * obs.scale
            : 0.72 * obs.scale);
      if (state.playerY > clearanceY) continue;

      let collided = false;
      if (obs.kind === 'boulder' || obs.kind === 'rock') {
        const dx = state.playerX - obs.x;
        const distSq = dx * dx + (state.playerZ - obs.z) * (state.playerZ - obs.z);
        const hitR = obs.radius + (obs.kind === 'boulder' ? 0.6 : 0.48);
        collided = distSq < hitR * hitR;
      } else {
        // Log collision with oriented horizontal box approximation
        const halfLen = obs.length * 0.5;
        const cosR = Math.cos(-obs.rotationY);
        const sinR = Math.sin(-obs.rotationY);
        const relX = state.playerX - obs.x;
        const relZ = state.playerZ - obs.z;
        const localX = relX * cosR - relZ * sinR;
        const localZ = relX * sinR + relZ * cosR;
        collided = Math.abs(localX) < halfLen + 0.35 && Math.abs(localZ) < obs.radius + 0.45;
      }

      if (collided) {
        obs.hit = true;
        obs.nearMissed = true;
        const pushDir: -1 | 1 = state.playerX >= obs.x ? 1 : -1;

        if (obs.kind === 'boulder') {
          // Tier 1: Deep Snow Mound / Powder Drift (heavy nonlinear drag, sluggish steering, NO death)
          const preImpactSpeed = state.speed;
          const impactIntensity = Math.max(0.45, Math.min(1.4, preImpactSpeed / 22));
          state.inDeepSnow = true;
          state.inDeepSnowTimer = 0.75;
          state.speed = Math.max(
            SIM_CONSTANTS.MIN_SPEED,
            state.speed * SIM_CONSTANTS.DEEP_SNOW_SPEED_KEEP
          );
          state.velX *= 0.48;
          state.trauma = Math.min(1, state.trauma + 0.36);
          state.comboMultiplier = Math.max(1, state.comboMultiplier - 1);
          state.events.push({
            type: 'deep_snow_enter',
            intensity: impactIntensity,
            x: obs.x,
            z: obs.z,
          });
        } else if (obs.kind === 'log') {
          // Tier 2: Fallen log hit without jumping -> Wipeout, slide & recovery
          triggerWipeout(state, 'log', obs.x, obs.z, pushDir);
        } else {
          // Low snow-covered rock: edge graze = Tier 3 Glancing, head-on > 60km/h = Tier 4 Fatal Crash, else Tier 2 Wipeout
          const relOffset = Math.abs(state.playerX - obs.x) / Math.max(0.1, obs.radius + 0.48);
          if (relOffset > 0.62) {
            triggerGlancingHit(state, obs.x, obs.z, pushDir, 'rock');
          } else if (state.speed >= SIM_CONSTANTS.FATAL_CRASH_SPEED_MS) {
            triggerFatalCrash(state, obs.x, obs.z, 'rock');
          } else {
            triggerWipeout(state, 'rock', obs.x, obs.z, pushDir);
          }
        }
        break;
      } else if (
        !obs.nearMissed &&
        state.speed > SIM_CONSTANTS.NEAR_MISS_MIN_SPEED_MS &&
        state.playerZ <= obs.z + 0.8
      ) {
        // Detect close horizontal pass within 1.0m..2.2m outside the collision hitbox
        let margin = 999;
        if (obs.kind === 'boulder' || obs.kind === 'rock') {
          const dx = state.playerX - obs.x;
          const dist = Math.hypot(dx, state.playerZ - obs.z);
          margin = dist - (obs.radius + (obs.kind === 'boulder' ? 0.6 : 0.48));
        } else {
          const halfLen = obs.length * 0.5;
          const cosR = Math.cos(-obs.rotationY);
          const sinR = Math.sin(-obs.rotationY);
          const relX = state.playerX - obs.x;
          const relZ = state.playerZ - obs.z;
          const localX = relX * cosR - relZ * sinR;
          const localZ = relX * sinR + relZ * cosR;
          const dxBox = Math.max(0, Math.abs(localX) - (halfLen + 0.35));
          const dzBox = Math.max(0, Math.abs(localZ) - (obs.radius + 0.45));
          margin = Math.hypot(dxBox, dzBox);
        }
        if (
          margin >= SIM_CONSTANTS.NEAR_MISS_MARGIN_MIN &&
          margin <= SIM_CONSTANTS.NEAR_MISS_MARGIN_MAX
        ) {
          obs.nearMissed = true;
          triggerNearMiss(state, obs.x, obs.z, 'obstacle');
        }
      }
    }
  }

  // Advance the chasing collapse wave relentlessly (scales up with distance tiers 300m, 700m, 1200m)
  const rampDifficulty = Math.min(1, state.distance / 1200);
  const waveTierBonus =
    state.distance >= 1200 ? 3.2 : state.distance >= 700 ? 1.9 : state.distance >= 300 ? 0.8 : 0;
  // Keep opening ~5 seconds forgiving before pressure builds hard
  const graceFactor = Math.min(1, Math.max(0, (state.time - 1.5) / 6.5));
  const boostMultForWave = 0; // avalanche stays relentless regardless of player boost
  const targetWaveSpeed =
    (SIM_CONSTANTS.WAVE_BASE_SPEED +
      graceFactor * 5.6 +
      rampDifficulty * (SIM_CONSTANTS.WAVE_MAX_SPEED - SIM_CONSTANTS.WAVE_BASE_SPEED - 5.6) +
      waveTierBonus +
      boostMultForWave) *
    tuning.waveSpeedMult;

  // Rubber-band so player can never leave the avalanche hopelessly far behind
  const currentGap = state.waveZ - state.playerZ;
  const rubberBand = currentGap > 34 ? (currentGap - 34) * (state.difficulty === 'chill' ? 0.19 : 0.24) : 0;
  state.waveSpeed = targetWaveSpeed + rubberBand;
  state.waveZ -= state.waveSpeed * dt;
  if (state.gameMode === 'escape') {
    state.waveZ = Math.max(state.waveZ, -SIM_CONSTANTS.ESCAPE_DISTANCE + 10);
  }

  // Update slab cracking & falling + wave shatter
  for (let i = 0; i < state.slabs.length; i++) {
    const s = state.slabs[i];
    if (s.state === 'crevasse') continue;

    // If collapse wave hits this slab, shatter it immediately with strong physics tumble
    if (s.z >= state.waveZ - SIM_CONSTANTS.SLAB_LENGTH * 0.55 && s.state !== 'falling') {
      s.state = 'falling';
      s.fallVelY = -2.4 - seededRand(s.id) * 3.8;
      s.rotVelX = 1.2 + seededRand(s.id * 3.1) * 1.8;
      s.rotVelZ = (seededRand(s.id * 7.3) - 0.5) * 2.8;
      if (Math.abs(s.z - state.playerZ) < 42) {
        state.events.push({ type: 'slab_break', intensity: 0.6, x: s.x, z: s.z });
      }
    }

    if (s.state === 'cracking') {
      s.crackTimer += dt;
      // Subtle pre-break drop warning
      if (s.crackTimer > SIM_CONSTANTS.CRACK_DURATION * 0.55) {
        const t =
          (s.crackTimer - SIM_CONSTANTS.CRACK_DURATION * 0.55) /
          (SIM_CONSTANTS.CRACK_DURATION * 0.45);
        s.fallY = -0.18 * t * t;
      }
      if (s.crackTimer >= SIM_CONSTANTS.CRACK_DURATION) {
        s.state = 'falling';
        s.fallVelY = -1.9;
        s.rotVelX = (seededRand(s.id * 5.7) - 0.25) * 2.4;
        s.rotVelZ = (seededRand(s.id * 9.3) - 0.5) * 2.2;
        state.events.push({ type: 'slab_break', intensity: 0.9, x: s.x, z: s.z });
      }
    } else if (s.state === 'falling') {
      s.fallVelY -= 17.5 * dt;
      s.fallY += s.fallVelY * dt;
      s.rotX += s.rotVelX * dt;
      s.rotZ += s.rotVelZ * dt;
    }
  }

  // Recycle rows behind the camera/wave into fresh rows ahead
  const playerRow = Math.round(-state.playerZ / SIM_CONSTANTS.SLAB_LENGTH);
  state.lastPlayerRow = playerRow;
  const recycleThreshold = playerRow - 8;

  while (state.minRowGenerated < recycleThreshold) {
    const oldRow = state.minRowGenerated;
    const rowSlabs = state.slabs.filter((s) => s.row === oldRow);
    const nextRow = state.maxRowActive + 1;
    if (rowSlabs.length === SIM_CONSTANTS.GRID_COLS) {
      populateRow(state, nextRow, rowSlabs);
    } else {
      populateRow(state, nextRow);
    }
    state.minRowGenerated++;
    state.maxRowActive = nextRow;
  }

  // Dynamic Falling Snow Trees (every ~180–280m after first 150m; paused in Escape valley approach)
  const allowVillageHazards =
    state.gameMode !== 'escape' || state.distance < SIM_CONSTANTS.VILLAGE_VALLEY_START - 60;
  if (allowVillageHazards && state.distance >= state.nextFallingTreeDist) {
    spawnFallingTree(state);
    state.nextFallingTreeDist =
      state.distance +
      SIM_CONSTANTS.FALLING_TREE_INTERVAL_MIN +
      seededRand(state.nextEntityId * 27.3 + state.distance) *
        (SIM_CONSTANTS.FALLING_TREE_INTERVAL_MAX - SIM_CONSTANTS.FALLING_TREE_INTERVAL_MIN);
  }

  for (let i = 0; i < state.fallingTrees.length; i++) {
    const ft = state.fallingTrees[i];
    if (ft.fallProgress < 1) {
      ft.fallProgress = Math.min(1, ft.fallProgress + dt / ft.fallDuration);
      if (ft.fallProgress >= 1 && !ft.landed) {
        ft.landed = true;
        state.events.push({
          type: 'tree_fall_land',
          intensity: 0.95,
          x: ft.baseX - ft.side * ft.spanWidth * 0.45,
          z: ft.z,
          variant: ft.variant,
        });
      }
    }

    if (!ft.resolved && Math.abs(state.playerZ - ft.z) < 0.72) {
      const tipX = ft.baseX - ft.side * ft.spanWidth;
      const minX = Math.min(ft.baseX, tipX);
      const maxX = Math.max(ft.baseX, tipX);
      if (state.playerX >= minX && state.playerX <= maxX) {
        const terrainOffTree = getTerrainSlopeOffset(state.playerX, ft.z);
        const heightAboveGround = state.playerY - terrainOffTree;
        const isDucking = Boolean(input.tuck || input.crouch || input.brake);

        if (ft.variant === 'high') {
          if (isDucking || heightAboveGround > ft.clearanceY + 0.7) {
            ft.resolved = true;
            if (isDucking) {
              state.duckUnderBannerTimer = 1.35;
              state.score += 150;
              state.speed = Math.min(SIM_CONSTANTS.MAX_SPEED * boostMult, state.speed * 1.05);
              state.events.push({
                type: 'duck_under',
                intensity: 0.9,
                x: state.playerX,
                z: ft.z,
              });
            }
          } else if (state.invulnTimer <= 0 && state.wipeoutPhase === 'none') {
            ft.resolved = true;
            ft.hit = true;
            triggerWipeout(state, 'log', state.playerX, ft.z, ft.side);
          }
        } else {
          // Low fallen log (~0.6m high): jump cleanly over for speed bonus!
          if (!state.grounded && heightAboveGround >= 0.45) {
            ft.resolved = true;
            state.cleanJumpBannerTimer = 1.55;
            state.score += SIM_CONSTANTS.CLEAN_JUMP_BONUS_SCORE;
            state.speed = Math.min(
              SIM_CONSTANTS.MAX_SPEED * boostMult,
              state.speed + SIM_CONSTANTS.CLEAN_JUMP_BONUS_SPEED
            );
            state.events.push({
              type: 'clean_jump',
              intensity: 1,
              x: state.playerX,
              z: ft.z,
            });
          } else if (state.invulnTimer <= 0 && state.wipeoutPhase === 'none') {
            ft.resolved = true;
            ft.hit = true;
            triggerWipeout(state, 'log', state.playerX, ft.z, ft.side);
          }
        }
      }
    }
  }

  // Overtaking Avalanche Snow Boulders rolling downhill faster than avalanche wall
  state.nextBoulderTimer -= dt;
  if (
    allowVillageHazards &&
    state.nextBoulderTimer <= 0 &&
    state.time > 4.5 &&
    state.rollingBoulders.length < 2
  ) {
    spawnRollingBoulder(state);
    state.nextBoulderTimer =
      (8.5 + seededRand(state.nextEntityId * 31.3 + state.distance) * 5.0) *
      tuning.boulderIntervalMult;
  }

  for (let i = 0; i < state.rollingBoulders.length; i++) {
    const b = state.rollingBoulders[i];
    b.z -= b.speed * dt;
    b.x = getTrailCenterX(b.z) + b.offsetX;
    b.rotX -= (b.speed / Math.max(0.4, b.radius)) * dt;

    if (!b.passed && b.z < state.playerZ - 1.5) {
      b.passed = true;
    }

    if (
      !b.hit &&
      state.invulnTimer <= 0 &&
      state.wipeoutPhase === 'none' &&
      Math.abs(b.z - state.playerZ) < b.radius + 0.9
    ) {
      const terrainOffB = getTerrainSlopeOffset(b.x, b.z);
      const heightAbove = state.playerY - terrainOffB;
      const dx = state.playerX - b.x;
      const dz = state.playerZ - b.z;
      const hitR = b.radius + 0.52;
      if (heightAbove < b.radius * 1.45 && dx * dx + dz * dz < hitR * hitR) {
        b.hit = true;
        const relOffset = Math.abs(dx) / Math.max(0.1, hitR);
        // Direct high-speed hit from overtaking boulder -> Tier 4 Fatal Crash
        if (relOffset <= 0.64 && state.speed >= SIM_CONSTANTS.FATAL_CRASH_SPEED_MS) {
          triggerFatalCrash(state, b.x, b.z, 'boulder');
        } else {
          state.events.push({
            type: 'boulder_hit',
            intensity: 1,
            x: b.x,
            z: b.z,
            lane: b.lane,
          });
          triggerWipeout(state, 'boulder', b.x, b.z, dx >= 0 ? 1 : -1);
        }
      }
    }
  }

  // Forked Paths: Main Wide Slope vs. Narrow Steep Forest Shortcut (every ~400m; none entering village)
  const allowNextFork =
    state.gameMode !== 'escape' || state.nextForkDist + SIM_CONSTANTS.FORK_LENGTH < SIM_CONSTANTS.VILLAGE_VALLEY_START - 40;
  if (allowNextFork && state.distance >= state.nextForkDist - 120 && state.forks.length < 2) {
    spawnTrailFork(state, -state.nextForkDist);
    state.nextForkDist += SIM_CONSTANTS.FORK_INTERVAL;
  }

  state.inShortcut = false;
  state.inMainFork = false;
  for (let i = 0; i < state.forks.length; i++) {
    const f = state.forks[i];
    if (state.playerZ <= f.startZ - 14 && state.playerZ >= f.endZ + 14) {
      const trailX = getTrailCenterX(state.playerZ);
      const localX = state.playerX - trailX;
      const dividerX = f.dividerCenterOffset;
      const distToDivider = Math.abs(localX - dividerX);

      // Keep player softly pushed off the central rock-ridge pine island
      if (state.playerZ <= f.startZ - 26 && state.playerZ >= f.endZ + 26 && distToDivider < 1.85) {
        const pushDir = localX >= dividerX ? 1 : -1;
        state.playerX = trailX + dividerX + pushDir * 1.9;
        state.velX = pushDir * 6.5;
        if (state.invulnTimer <= 0) {
          state.speed = Math.max(SIM_CONSTANTS.MIN_SPEED, state.speed * 0.72);
          state.trauma = Math.min(1, state.trauma + 0.45);
          state.invulnTimer = 0.45;
          state.events.push({
            type: 'obstacle_hit',
            intensity: 0.75,
            x: state.playerX,
            z: state.playerZ,
          });
        }
      } else {
        const onShortcutSide =
          f.shortcutSide === -1 ? localX < dividerX : localX > dividerX;
        if (onShortcutSide) {
          state.inShortcut = true;
        } else {
          state.inMainFork = true;
        }
      }
    }
  }

  // Whiteout Wind Gusts (3.5s bursts starting after 350m; calm clear vista approaching Rescue Village)
  if (allowVillageHazards && state.distance >= state.nextWhiteoutDist && state.whiteoutTimer <= 0) {
    triggerWhiteoutGust(state);
    state.nextWhiteoutDist =
      state.distance + 260 + seededRand(state.nextEntityId * 41.7 + state.distance) * 180;
  }
  if (state.whiteoutTimer > 0) {
    state.whiteoutTimer = Math.max(0, state.whiteoutTimer - dt);
    const elapsed = SIM_CONSTANTS.WHITEOUT_DURATION - state.whiteoutTimer;
    if (elapsed < 0.85) {
      state.whiteoutIntensity = elapsed / 0.85;
    } else if (state.whiteoutTimer < 0.85) {
      state.whiteoutIntensity = state.whiteoutTimer / 0.85;
    } else {
      state.whiteoutIntensity = 1;
    }
  } else {
    state.whiteoutIntensity = 0;
  }

  // Slight extra avalanche catch-up pressure on the safe wide slope so shortcuts feel rewarding
  if (state.inMainFork && !input.tuck && state.boostTimer <= 0) {
    state.waveZ -= 1.35 * dt;
  }

  // Prune old obstacles, ramps, falling trees, forks, and far-ahead boulders
  const pruneZ = state.playerZ + 48;
  state.obstacles = state.obstacles.filter((o) => o.z < pruneZ);
  state.ramps = state.ramps.filter((r) => r.z < pruneZ);
  state.fallingTrees = state.fallingTrees.filter((t) => t.z < pruneZ);
  state.forks = state.forks.filter((f) => f.endZ < pruneZ + 40);
  state.rollingBoulders = state.rollingBoulders.filter(
    (b) => b.z > state.playerZ - 85 && b.z < state.waveZ + 12
  );

  // Check loss conditions
  if (state.playerY < -SIM_CONSTANTS.FALL_DEATH_DEPTH) {
    triggerGameOver(state, 'abyss');
    return;
  }
  if (state.waveZ <= state.playerZ + 1.4) {
    triggerGameOver(state, 'caught');
    return;
  }
}

export function getStatsSnapshot(state: SimulationState): SimStatsSnapshot {
  const waveGap = Math.max(0, state.waveZ - state.playerZ);
  const dangerProximity = Math.max(0, Math.min(1, 1 - waveGap / 32));
  const altitudeDropped = Math.round(state.distance * SIM_CONSTANTS.SLOPE_GRADE);
  const altitudeRemaining = Math.max(0, SIM_CONSTANTS.START_ALTITUDE - altitudeDropped);

  // Closest active overtaking snow boulder still behind the player within 56m
  let rearBoulderWarning = false;
  let rearBoulderLane: BoulderLane | null = null;
  let rearBoulderDist = 999;
  for (let i = 0; i < state.rollingBoulders.length; i++) {
    const b = state.rollingBoulders[i];
    if (b.hit) continue;
    const distBehind = b.z - state.playerZ;
    if (distBehind > 0 && distBehind <= 56 && distBehind < rearBoulderDist) {
      rearBoulderWarning = true;
      rearBoulderLane = b.lane;
      rearBoulderDist = Math.round(distBehind);
    }
  }

  return {
    distance: Math.round(state.distance),
    altitudeRemaining,
    altitudeDropped,
    speedKmh: Math.round(state.speed * 3.6),
    topSpeedKmh: Math.round(state.topSpeedKmh),
    dangerProximity,
    waveDistanceBehind: Math.round(waveGap),
    airborne: !state.grounded,
    lookingBehind: false,
    reason: state.reason,
    isNewBest: state.isNewBest,
    bestDistance: state.bestDistance,
    score: Math.round(state.score),
    comboMultiplier: state.comboMultiplier,
    boostActive: state.boostTimer > 0,
    nearMissBannerTimer: state.nearMissBannerTimer,
    nearMissBannerCombo: state.nearMissBannerCombo,
    newRecordBannerTimer: state.newRecordBannerTimer,
    cleanJumpBannerTimer: state.cleanJumpBannerTimer,
    duckUnderBannerTimer: state.duckUnderBannerTimer,
    rearBoulderWarning,
    rearBoulderLane,
    rearBoulderDist: rearBoulderWarning ? rearBoulderDist : 0,
    shortcutActive: state.inShortcut,
    whiteoutIntensity: state.whiteoutIntensity,
    polePushCooldownNorm: Math.max(
      0,
      Math.min(1, state.polePushCooldown / SIM_CONSTANTS.POLE_PUSH_COOLDOWN)
    ),
    wipeoutActive: state.wipeoutPhase !== 'none',
    wipeoutPhase: state.wipeoutPhase,
    wipeoutRecoveryProgress:
      state.wipeoutPhase === 'none'
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              state.wipeoutTimer /
                (SIM_CONSTANTS.WIPEOUT_SLIDE_DURATION +
                  Math.max(
                    0.32,
                    SIM_CONSTANTS.WIPEOUT_GETUP_DURATION - state.wipeoutTapBoost * 0.45
                  ))
            )
          ),
    inDeepSnow: state.inDeepSnow,
    onHardpack: state.onHardpack,
    skidding: state.slipAmount > 0.34,
    stumbleTimer: state.stumbleTimer,
    glancingTimer: state.glancingTimer,
    crashBurialProgress: state.crashActive
      ? Math.min(1, state.crashBurialTimer / SIM_CONSTANTS.CRASH_BURIAL_DURATION)
      : 0,
    gameMode: state.gameMode,
    difficulty: state.difficulty,
    distanceToVillage:
      state.gameMode === 'escape'
        ? Math.max(0, Math.round(SIM_CONSTANTS.ESCAPE_DISTANCE - state.distance))
        : 0,
    escapeProgress:
      state.gameMode === 'escape'
        ? Math.max(0, Math.min(1, state.distance / SIM_CONSTANTS.ESCAPE_DISTANCE))
        : 0,
    escapeTime: state.victoryActive || state.phase === 'victory' ? state.escapeTime : state.time,
    bestEscapeTime: state.bestEscapeTime,
    isNewBestTime: state.isNewBestTime,
    victoryBraking: state.victoryActive,
    nearMissCount: state.nearMissCount,
    highestCombo: state.highestCombo,
    wipeoutsSurvived: state.wipeoutsSurvived,
  };
}
