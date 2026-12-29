export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover' | 'victory';

export type GameMode = 'escape' | 'endless';

export type DifficultyPreset = 'chill' | 'extreme';

export type PlayMode = 'desktop' | 'vr';

export type TouchControlsMode = 'auto' | 'on' | 'off';

export type GameOverReason = 'caught' | 'abyss' | 'crash' | null;

export type SlabState = 'solid' | 'cracking' | 'falling' | 'crevasse';

export type ObstacleKind = 'boulder' | 'log' | 'rock';

export type WipeoutPhase = 'none' | 'sliding' | 'getup';

export interface ObstacleData {
  id: number;
  kind: ObstacleKind;
  x: number;
  z: number;
  radius: number;
  length: number;
  rotationY: number;
  hit: boolean;
  nearMissed?: boolean;
  scale: number;
}

export interface RampData {
  id: number;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
}

export interface SlabData {
  id: number;
  row: number;
  col: number;
  x: number;
  z: number;
  state: SlabState;
  crackTimer: number; // 0..CRACK_DURATION while cracking
  fallY: number;
  fallVelY: number;
  rotX: number;
  rotZ: number;
  rotVelX: number;
  rotVelZ: number;
  tint: number;
  isIcePatch: boolean; // exposed translucent cyan glacial ice vs powdery snow cover
  variant: number;
}

export type FallingTreeVariant = 'high' | 'low';

export interface FallingTreeData {
  id: number;
  variant: FallingTreeVariant;
  side: -1 | 1; // -1 starts on left edge, +1 starts on right edge
  baseX: number;
  z: number;
  fallProgress: number; // 0 (upright) -> 1 (toppled across trail)
  fallDuration: number;
  spanWidth: number;
  clearanceY: number; // 1.35m for 'high' (duck under), 0.60m for 'low' (jump over)
  landed: boolean;
  resolved: boolean;
  hit: boolean;
}

export type BoulderLane = 'left' | 'center' | 'right';

export interface RollingBoulderData {
  id: number;
  lane: BoulderLane;
  offsetX: number;
  x: number;
  z: number;
  radius: number; // 0.72..0.98 (1.44m..1.96m wide)
  speed: number;
  rotX: number;
  rotZ: number;
  hit: boolean;
  passed: boolean;
}

export interface TrailForkData {
  id: number;
  startZ: number; // entry Z (larger/uphill)
  endZ: number; // rejoin Z (smaller/downhill, startZ - 180)
  shortcutSide: -1 | 1; // -1 = left shortcut, +1 = right shortcut
  dividerCenterOffset: number; // offset from trail center dividing wide vs shortcut
  shortcutOffsetX: number; // center X offset of narrow steep shortcut lane
  shortcutHalfW: number; // tight lane half width
}

export interface InputState {
  steer: number; // -1 (left) to +1 (right)
  tuck: boolean;
  crouch?: boolean;
  brake: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  lookBehind: boolean;
}

export interface SimEvent {
  type:
    | 'crack'
    | 'slab_break'
    | 'jump'
    | 'land'
    | 'ramp_launch'
    | 'obstacle_hit'
    | 'near_miss'
    | 'new_record'
    | 'pole_push'
    | 'tree_crack'
    | 'tree_fall_land'
    | 'duck_under'
    | 'clean_jump'
    | 'boulder_launch'
    | 'boulder_hit'
    | 'whiteout_start'
    | 'deep_snow_enter'
    | 'wipeout_start'
    | 'wipeout_recover'
    | 'wipeout_getup_tap'
    | 'glancing_hit'
    | 'stumble'
    | 'fatal_crash'
    | 'victory_start'
    | 'victory'
    | 'gameover';
  intensity: number;
  x?: number;
  z?: number;
  reason?: GameOverReason;
  combo?: number;
  source?: 'tree' | 'obstacle' | 'rock' | 'log' | 'boulder' | 'landing';
  lane?: BoulderLane;
  variant?: FallingTreeVariant;
}

export interface SimStatsSnapshot {
  distance: number; // meters skied downhill
  altitudeRemaining: number; // meters remaining from peak (counts down cleanly from 4000m or shows drop)
  altitudeDropped: number;
  speedKmh: number;
  topSpeedKmh: number;
  dangerProximity: number; // 0 (safe) to 1 (imminent catch)
  waveDistanceBehind: number; // meters behind player
  airborne: boolean;
  lookingBehind: boolean;
  reason: GameOverReason;
  isNewBest: boolean;
  bestDistance: number;
  score: number;
  comboMultiplier: number;
  boostActive: boolean;
  nearMissBannerTimer: number;
  nearMissBannerCombo: number;
  newRecordBannerTimer: number;
  cleanJumpBannerTimer: number;
  duckUnderBannerTimer: number;
  rearBoulderWarning: boolean;
  rearBoulderLane: BoulderLane | null;
  rearBoulderDist: number;
  shortcutActive: boolean;
  whiteoutIntensity: number; // 0 (clear) .. 1 (peak whiteout gust)
  polePushCooldownNorm: number; // 0 when ready, 1..0 cooling down
  wipeoutActive: boolean;
  wipeoutPhase: WipeoutPhase;
  wipeoutRecoveryProgress: number; // 0..1 across full wipeout
  inDeepSnow: boolean;
  onHardpack: boolean;
  skidding: boolean;
  stumbleTimer: number;
  glancingTimer: number;
  crashBurialProgress: number; // 0..1 during fatal crash sequence
  gameMode: GameMode;
  difficulty: DifficultyPreset;
  distanceToVillage: number; // 2000..0 countdown in escape mode
  escapeProgress: number; // 0..1 in escape mode
  escapeTime: number; // elapsed seconds (frozen on crossing 2,000m)
  bestEscapeTime: number; // seconds, 0 if none recorded yet
  isNewBestTime: boolean;
  victoryBraking: boolean;
  nearMissCount: number;
  highestCombo: number;
  wipeoutsSurvived: number;
}

export interface HudSnapshot extends SimStatsSnapshot {
  phase: GamePhase;
  mode: PlayMode;
  muted: boolean;
  masterVolume: number; // 0..1
  mouseSensitivity: number; // 0.3..2.2
  invertLookY: boolean;
  touchControlsMode: TouchControlsMode;
  touchControlsVisible: boolean;
  gogglesEnabled: boolean;
  vrSupported: boolean;
  inVr: boolean;
  pointerLocked: boolean;
  tucking: boolean;
  braking: boolean;
}

export const SIM_CONSTANTS = {
  SLOPE_GRADE: 0.24, // meters dropped per meter downhill (-Z)
  START_ALTITUDE: 4200,
  GRID_COLS: 6,
  GRID_ROWS: 40,
  SLAB_WIDTH: 4.6,
  SLAB_LENGTH: 6.0,
  SLAB_GAP: 0.14,
  HALF_COURSE_WIDTH: (6 * 4.6) / 2 - 0.85,
  CRACK_DURATION: 0.7, // seconds before a weighted slab breaks away
  EYE_HEIGHT: 1.65,
  TUCK_EYE_DROP: 0.34,
  GRAVITY: 22.0,
  JUMP_SPEED: 8.6,
  RAMP_LAUNCH_SPEED: 11.4,
  COYOTE_TIME: 0.12,
  JUMP_BUFFER: 0.12,
  MIN_SPEED: 6.0,
  BASE_CRUISE_SPEED: 20.5,
  TUCK_TARGET_SPEED: 34.5,
  BRAKE_TARGET_SPEED: 7.5,
  MAX_SPEED: 46.0,
  WAVE_START_OFFSET: 28.0,
  WAVE_BASE_SPEED: 12.2,
  WAVE_MAX_SPEED: 32.5,
  FALL_DEATH_DEPTH: 4.8,
  SAFE_START_ROWS: 6,
  NEAR_MISS_MIN_SPEED_MS: 12.5, // 45 km/h
  NEAR_MISS_MARGIN_MIN: 1.0,
  NEAR_MISS_MARGIN_MAX: 2.2,
  BOOST_DURATION: 2.2,
  BOOST_SPEED_MULT: 1.18, // +18% temporary adrenaline boost
  COMBO_DECAY_WINDOW: 4.6,
  RECORD_FLAG_MIN_DISTANCE: 100,
  POLE_PUSH_COOLDOWN: 0.8,
  POLE_PUSH_SPEED_IMPULSE: 4.8,
  POLE_PUSH_ANIM_DURATION: 0.42,
  HEARTBEAT_TRIGGER_DIST: 18.0,
  GOGGLE_AVALANCHE_DIST: 20.0,
  FALLING_TREE_FIRST_DIST: 150,
  FALLING_TREE_INTERVAL_MIN: 180,
  FALLING_TREE_INTERVAL_MAX: 280,
  FALLING_TREE_SPAWN_AHEAD: 55,
  FALLING_TREE_HIGH_CLEARANCE: 1.35,
  FALLING_TREE_LOW_HEIGHT: 0.6,
  CLEAN_JUMP_BONUS_SPEED: 4.2,
  CLEAN_JUMP_BONUS_SCORE: 200,
  FORK_FIRST_DIST: 360,
  FORK_INTERVAL: 400,
  FORK_LENGTH: 180,
  FORK_SHORTCUT_SPEED_BONUS: 9.5,
  WHITEOUT_START_DIST: 350,
  WHITEOUT_DURATION: 3.5,
  HARDPACK_GRIP_MULT: 0.5,
  DEEP_SNOW_DRAG_RATE: 3.8,
  DEEP_SNOW_SPEED_KEEP: 0.58, // ~42% speed drop on heavy snow mound plow
  WIPEOUT_SLIDE_DURATION: 1.1,
  WIPEOUT_GETUP_DURATION: 1.0,
  WIPEOUT_TAP_SHAVE: 0.4,
  WIPEOUT_GRACE_DURATION: 1.2,
  FATAL_CRASH_SPEED_MS: 16.67, // ~60 km/h
  WIPEOUT_TREE_SPEED_MAX_MS: 15.28, // ~55 km/h
  CRASH_BURIAL_DURATION: 0.9,
  ESCAPE_DISTANCE: 2000,
  VILLAGE_VALLEY_START: 1800,
  VICTORY_BRAKE_DURATION: 1.9,
} as const;
