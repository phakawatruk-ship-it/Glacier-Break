import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { SkiGogglesHandle, SkiGogglesOverlay } from './components/SkiGogglesOverlay';
import { SnowSplatterCanvas, SnowSplatterHandle } from './components/SnowSplatterCanvas';
import { TitleScreen } from './components/TitleScreen';
import { GlacierGameEngine } from './game/engine';
import {
  DifficultyPreset,
  GameMode,
  HudSnapshot,
  PlayMode,
  SIM_CONSTANTS,
  TouchControlsMode,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'desktop',
  distance: 0,
  altitudeRemaining: SIM_CONSTANTS.START_ALTITUDE,
  altitudeDropped: 0,
  speedKmh: 0,
  topSpeedKmh: 0,
  dangerProximity: 0,
  waveDistanceBehind: Math.round(SIM_CONSTANTS.WAVE_START_OFFSET),
  airborne: false,
  lookingBehind: false,
  reason: null,
  isNewBest: false,
  bestDistance: 0,
  muted: false,
  masterVolume: 0.85,
  mouseSensitivity: 1.0,
  invertLookY: false,
  touchControlsMode: 'auto',
  touchControlsVisible: false,
  gogglesEnabled: true,
  vrSupported: false,
  inVr: false,
  pointerLocked: false,
  tucking: false,
  braking: false,
  score: 0,
  comboMultiplier: 1,
  boostActive: false,
  nearMissBannerTimer: 0,
  nearMissBannerCombo: 2,
  newRecordBannerTimer: 0,
  cleanJumpBannerTimer: 0,
  duckUnderBannerTimer: 0,
  rearBoulderWarning: false,
  rearBoulderLane: null,
  rearBoulderDist: 0,
  shortcutActive: false,
  whiteoutIntensity: 0,
  polePushCooldownNorm: 0,
  wipeoutActive: false,
  wipeoutPhase: 'none',
  wipeoutRecoveryProgress: 0,
  inDeepSnow: false,
  onHardpack: false,
  skidding: false,
  stumbleTimer: 0,
  glancingTimer: 0,
  crashBurialProgress: 0,
  gameMode: 'escape',
  difficulty: 'extreme',
  distanceToVillage: SIM_CONSTANTS.ESCAPE_DISTANCE,
  escapeProgress: 0,
  escapeTime: 0,
  bestEscapeTime: 0,
  isNewBestTime: false,
  victoryBraking: false,
  nearMissCount: 0,
  highestCombo: 1,
  wipeoutsSurvived: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GlacierGameEngine | null>(null);
  const gogglesRef = useRef<SkiGogglesHandle | null>(null);
  const splatterRef = useRef<SnowSplatterHandle | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GlacierGameEngine(container, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onGoggleSplash: (kind, intensity) => {
        gogglesRef.current?.pushSplash(kind, intensity);
      },
      onSnowSplatter: (intensity, speedKmh) => {
        splatterRef.current?.addSplatter(intensity, speedKmh);
      },
      onSnowSplatterSpeed: (speedKmh) => {
        splatterRef.current?.setSpeed(speedKmh);
      },
      onClearSnowSplatter: () => {
        splatterRef.current?.clear();
      },
    });
    engineRef.current = engine;

    // Support ?autostart=1 to jump directly into active gameplay
    if (new URLSearchParams(window.location.search).get('autostart') === '1') {
      engine.startGame();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    engineRef.current?.startGame();
  }, []);

  const handleSelectMode = useCallback((mode: PlayMode) => {
    engineRef.current?.setMode(mode);
  }, []);

  const handleSelectGameMode = useCallback((gameMode: GameMode) => {
    engineRef.current?.setGameMode(gameMode);
  }, []);

  const handleSelectDifficulty = useCallback((difficulty: DifficultyPreset) => {
    engineRef.current?.setDifficulty(difficulty);
  }, []);

  const handleEnterVr = useCallback(() => {
    void engineRef.current?.enterVr();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleMasterVolumeChange = useCallback((volume: number) => {
    engineRef.current?.setMasterVolume(volume);
  }, []);

  const handleMouseSensitivityChange = useCallback((sensitivity: number) => {
    engineRef.current?.setMouseSensitivity(sensitivity);
  }, []);

  const handleToggleGoggles = useCallback(() => {
    engineRef.current?.toggleGoggles();
  }, []);

  const handleToggleInvertLookY = useCallback(() => {
    engineRef.current?.toggleInvertLookY();
  }, []);

  const handleTouchControlsModeChange = useCallback((mode: TouchControlsMode) => {
    engineRef.current?.setTouchControlsMode(mode);
  }, []);

  const handleTouchCarveLeft = useCallback((held: boolean) => {
    engineRef.current?.setTouchCarveLeft(held);
  }, []);

  const handleTouchCarveRight = useCallback((held: boolean) => {
    engineRef.current?.setTouchCarveRight(held);
  }, []);

  const handleTouchTuck = useCallback((held: boolean) => {
    engineRef.current?.setTouchTuck(held);
  }, []);

  const handleTouchPolePush = useCallback(() => {
    engineRef.current?.triggerPolePush();
  }, []);

  const handleTouchLookBack = useCallback((held: boolean) => {
    engineRef.current?.setTouchLookBack(held);
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleLookBehind = useCallback(() => {
    engineRef.current?.toggleLookBehind();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setPhase('playing');
  }, []);

  const handleToTitle = useCallback(() => {
    engineRef.current?.setPhase('title');
  }, []);

  const handleTouchJump = useCallback(() => {
    engineRef.current?.triggerJump();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b1929]">
      {/* Isolated WebGL canvas container (never re-rendered on HUD updates) */}
      <div
        ref={mountRef}
        data-testid="glacier-canvas-host"
        className="fixed inset-0 h-full w-full"
      />

      {hud.phase === 'title' && (
        <TitleScreen
          mode={hud.mode}
          gameMode={hud.gameMode}
          difficulty={hud.difficulty}
          vrSupported={hud.vrSupported}
          bestDistance={hud.bestDistance}
          bestEscapeTime={hud.bestEscapeTime}
          onSelectMode={handleSelectMode}
          onSelectGameMode={handleSelectGameMode}
          onSelectDifficulty={handleSelectDifficulty}
          onStart={handleStart}
          onEnterVr={handleEnterVr}
        />
      )}

      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <>
          <SkiGogglesOverlay
            ref={gogglesRef}
            visible={hud.gogglesEnabled}
            inVr={hud.inVr}
          />
          <SnowSplatterCanvas
            ref={splatterRef}
            visible={true}
            inVr={hud.inVr}
          />
        </>
      )}

      {hud.phase !== 'title' && (
        <HudOverlay
          hud={hud}
          onToggleMute={handleToggleMute}
          onMasterVolumeChange={handleMasterVolumeChange}
          onMouseSensitivityChange={handleMouseSensitivityChange}
          onToggleGoggles={handleToggleGoggles}
          onToggleInvertLookY={handleToggleInvertLookY}
          onTouchControlsModeChange={handleTouchControlsModeChange}
          onTouchCarveLeft={handleTouchCarveLeft}
          onTouchCarveRight={handleTouchCarveRight}
          onTouchTuck={handleTouchTuck}
          onTouchPolePush={handleTouchPolePush}
          onTouchLookBack={handleTouchLookBack}
          onTogglePause={handleTogglePause}
          onToggleLookBehind={handleToggleLookBehind}
          onRestart={handleStart}
          onResume={handleResume}
          onToTitle={handleToTitle}
          onEnterVr={handleEnterVr}
          onTouchJump={handleTouchJump}
        />
      )}
    </main>
  );
}
