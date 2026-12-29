import React, { useEffect, useState } from 'react';
import { shouldShowRotateHint } from '../game/touchControls';
import { DifficultyPreset, GameMode, PlayMode } from '../game/types';

function formatRunTime(seconds: number): string {
  if (seconds <= 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds * 10) % 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

interface TitleScreenProps {
  mode: PlayMode;
  gameMode: GameMode;
  difficulty: DifficultyPreset;
  vrSupported: boolean;
  bestDistance: number;
  bestEscapeTime: number;
  onSelectMode: (mode: PlayMode) => void;
  onSelectGameMode: (gameMode: GameMode) => void;
  onSelectDifficulty: (difficulty: DifficultyPreset) => void;
  onStart: () => void;
  onEnterVr: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  mode,
  gameMode,
  difficulty,
  vrSupported,
  bestDistance,
  bestEscapeTime,
  onSelectMode,
  onSelectGameMode,
  onSelectDifficulty,
  onStart,
  onEnterVr,
}) => {
  const [rotateDismissed, setRotateDismissed] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const showRotateHint = shouldShowRotateHint(
    viewport.width,
    viewport.height,
    rotateDismissed
  );

  return (
    <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-between px-4 py-6 sm:px-6 sm:py-11">
      {/* Dismissible narrow-portrait hint pill */}
      {showRotateHint && (
        <div
          className="pointer-events-auto alpine-panel fixed left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-[#f5efe6]"
          data-testid="rotate-hint-pill"
          role="status"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-[#f5d8b4]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="7" y="2" width="10" height="20" rx="2" />
            <path d="M12 18h.01" />
          </svg>
          <span className="whitespace-nowrap">Rotate to Landscape for Best View</span>
          <button
            type="button"
            onClick={() => setRotateDismissed(true)}
            aria-label="Dismiss rotate hint"
            data-testid="rotate-hint-dismiss"
            className="ml-0.5 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-[#c7cfdc] hover:bg-white/15 hover:text-white"
          >
            ×
          </button>
        </div>
      )}

      {/* Minimalist frosted typography over calm lavender-peach sky */}
      <div className="flex flex-col items-center gap-3 pt-8 sm:pt-7">
        {/* Fine-line alpine ridge mark */}
        <svg
          viewBox="0 0 120 26"
          className="h-5 w-24 opacity-90 drop-shadow-[0_2px_10px_rgba(32,36,54,0.35)]"
          aria-hidden="true"
        >
          <path
            d="M 8 22 L 42 5 L 58 14 L 78 3 L 112 22"
            fill="none"
            stroke="#fdf9f3"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="22" y1="22" x2="98" y2="22" stroke="#f2d2a8" strokeWidth="1" opacity="0.8" />
        </svg>

        <h1 className="alpine-title-shadow text-center font-light uppercase tracking-[0.28em] text-[#fdfaf6] text-[clamp(2rem,5.4vw,4.1rem)] leading-none">
          Glacier <span className="font-semibold text-[#f8e7d1]">Break</span>
        </h1>

        {gameMode === 'escape' && bestEscapeTime > 0 && (
          <div
            className="alpine-hint-shadow tabular-nums pt-0.5 text-[11px] font-medium uppercase tracking-[0.26em] text-[#f5efe8]/90"
            data-testid="title-best"
          >
            Best {difficulty} · {formatRunTime(bestEscapeTime)}
          </div>
        )}
        {gameMode === 'endless' && bestDistance > 0 && (
          <div
            className="alpine-hint-shadow tabular-nums pt-0.5 text-[11px] font-medium uppercase tracking-[0.26em] text-[#f5efe8]/90"
            data-testid="title-best"
          >
            Best {difficulty} · {bestDistance} m
          </div>
        )}
      </div>

      {/* Subtle bottom focal action area leaving the snow monsters & shadows unobstructed */}
      <div
        className="pointer-events-auto fixed inset-x-0 bottom-0 flex flex-col items-center gap-3 px-6 pb-7 pt-20 sm:pb-9"
        style={{
          background:
            'linear-gradient(to top, rgba(28, 33, 46, 0.58) 0%, rgba(28, 33, 46, 0.2) 60%, rgba(28, 33, 46, 0) 100%)',
        }}
      >
        {/* Sleek frosted-glass MODE & DIFFICULTY segmented pill selectors */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <div
            className="alpine-panel flex items-center gap-1 rounded-full p-1"
            role="group"
            aria-label="Game mode selector"
          >
            <button
              type="button"
              data-testid="mode-escape"
              onClick={() => onSelectGameMode('escape')}
              aria-pressed={gameMode === 'escape'}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors ${
                gameMode === 'escape'
                  ? 'bg-[#f8f4ee] text-[#1e2433]'
                  : 'text-[#ece9e4] hover:bg-white/10'
              }`}
            >
              Escape (2,000m)
            </button>
            <button
              type="button"
              data-testid="mode-endless"
              onClick={() => onSelectGameMode('endless')}
              aria-pressed={gameMode === 'endless'}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors ${
                gameMode === 'endless'
                  ? 'bg-[#f8f4ee] text-[#1e2433]'
                  : 'text-[#ece9e4] hover:bg-white/10'
              }`}
            >
              Endless
            </button>
          </div>

          <div
            className="alpine-panel flex items-center gap-1 rounded-full p-1"
            role="group"
            aria-label="Difficulty selector"
          >
            <button
              type="button"
              data-testid="diff-chill"
              onClick={() => onSelectDifficulty('chill')}
              aria-pressed={difficulty === 'chill'}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors ${
                difficulty === 'chill'
                  ? 'bg-[#dcebf7] text-[#1c2b3a]'
                  : 'text-[#ece9e4] hover:bg-white/10'
              }`}
            >
              Chill
            </button>
            <button
              type="button"
              data-testid="diff-extreme"
              onClick={() => onSelectDifficulty('extreme')}
              aria-pressed={difficulty === 'extreme'}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors ${
                difficulty === 'extreme'
                  ? 'bg-[#f6cbb5] text-[#2a1914]'
                  : 'text-[#ece9e4] hover:bg-white/10'
              }`}
            >
              Extreme
            </button>
          </div>
        </div>

        <div
          className="alpine-panel flex items-center gap-1 rounded-md p-1"
          role="group"
          aria-label="Play mode selector"
        >
          <button
            type="button"
            onClick={() => onSelectMode('desktop')}
            aria-pressed={mode === 'desktop'}
            className={`cursor-pointer rounded px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.18em] transition-colors ${
              mode === 'desktop'
                ? 'bg-[#f8f4ee] text-[#1e2433]'
                : 'text-[#ece9e4] hover:bg-white/10'
            }`}
          >
            Desktop
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('vr')}
            aria-pressed={mode === 'vr'}
            className={`cursor-pointer rounded px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.18em] transition-colors ${
              mode === 'vr'
                ? 'bg-[#f8f4ee] text-[#1e2433]'
                : 'text-[#ece9e4] hover:bg-white/10'
            }`}
          >
            VR
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="cursor-pointer rounded-md border border-[#f5d5c0]/60 bg-[#c95d3a] px-11 py-3 text-sm font-semibold uppercase tracking-[0.24em] text-[#fdfaf6] shadow-[0_8px_24px_rgba(22,26,38,0.34)] transition-all hover:bg-[#d86944] active:scale-[0.98]"
          >
            Start Run
          </button>

          {(mode === 'vr' || vrSupported) && (
            vrSupported ? (
              <button
                type="button"
                onClick={onEnterVr}
                data-testid="enter-vr-btn"
                className="flex cursor-pointer items-center gap-2 rounded-md border border-[#f5d8b4]/80 bg-[#f5d8b4]/20 px-6 py-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#fdf6ea] shadow-[0_0_20px_rgba(245,216,180,0.32)] transition-colors hover:bg-[#f5d8b4]/32"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <rect x="2" y="7" width="20" height="10" rx="2.5" />
                  <circle cx="8" cy="12" r="1.2" fill="currentColor" />
                  <circle cx="16" cy="12" r="1.2" fill="currentColor" />
                </svg>
                <span>Enter VR</span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                data-testid="vr-unavailable-btn"
                title="Open this HTTPS link on a VR headset browser for VR mode"
                aria-label="VR mode requires a WebXR headset browser"
                className="alpine-panel cursor-not-allowed rounded-md px-5 py-3 text-[11px] font-medium uppercase tracking-[0.16em] text-[#b9c2d1] opacity-80"
              >
                VR Headset Needed
              </button>
            )
          )}
        </div>

        {mode === 'vr' && !vrSupported && (
          <p
            className="alpine-hint-shadow text-center text-[10px] font-medium tracking-[0.06em] text-[#f5d8b4]/95"
            data-testid="vr-tooltip-hint"
          >
            Open this HTTPS link on a VR headset browser for VR mode
          </p>
        )}

        <p className="alpine-hint-shadow text-center text-[11px] font-normal tracking-[0.12em] text-[#f2eee8]/90">
          {mode === 'vr'
            ? 'Thumbstick or Head-Tilt Steer · Swing Poles Down/Back to Push · Trigger Jump'
            : 'A/D Steer · W Tuck · S Brake · E / Click Push · Space Jump · Shift Look Back'}
        </p>
      </div>
    </div>
  );
};

