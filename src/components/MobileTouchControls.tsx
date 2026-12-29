import React, { useState } from 'react';

interface MobileTouchControlsProps {
  polePushCooldownNorm: number; // 0 when ready, 1..0 cooling down
  lookingBehind: boolean;
  onCarveLeft: (held: boolean) => void;
  onCarveRight: (held: boolean) => void;
  onTuck: (held: boolean) => void;
  onJump: () => void;
  onPolePush: () => void;
  onLookBack: (held: boolean) => void;
}

const RING_RADIUS = 24;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const MobileTouchControls: React.FC<MobileTouchControlsProps> = ({
  polePushCooldownNorm,
  lookingBehind,
  onCarveLeft,
  onCarveRight,
  onTuck,
  onJump,
  onPolePush,
  onLookBack,
}) => {
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);
  const [tuckPressed, setTuckPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);
  const [pushPressed, setPushPressed] = useState(false);
  const [lookPressed, setLookPressed] = useState(false);

  const pushReadyNorm = Math.max(0, Math.min(1, 1 - polePushCooldownNorm));
  const ringDashOffset = RING_CIRCUMFERENCE * (1 - pushReadyNorm);
  const pushReady = polePushCooldownNorm <= 0.01;

  const stopEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20"
      data-testid="mobile-touch-controls"
      aria-label="Touch controls"
    >
      {/* BOTTOM-LEFT THUMB ZONE: Tuck/Duck above dual Left/Right carving pads */}
      <div
        className="pointer-events-auto fixed bottom-4 left-3 flex flex-col items-start gap-2.5 sm:bottom-6 sm:left-5"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingLeft: 'env(safe-area-inset-left)',
        }}
        onTouchStart={stopEvent}
        onTouchMove={stopEvent}
      >
        <button
          type="button"
          data-testid="touch-tuck-btn"
          aria-label="Hold to tuck and duck"
          aria-pressed={tuckPressed}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setTuckPressed(true);
            onTuck(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setTuckPressed(false);
            onTuck(false);
          }}
          onPointerCancel={() => {
            setTuckPressed(false);
            onTuck(false);
          }}
          className={`touch-pad-btn flex h-11 w-[132px] items-center justify-center gap-1.5 rounded-full border text-[10px] font-semibold uppercase tracking-[0.18em] transition-colors ${
            tuckPressed
              ? 'border-[#f5d5c0]/85 bg-[#c95d3a]/85 text-[#fdfaf6]'
              : 'alpine-panel opacity-85 text-[#f5efe6]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14" />
            <path d="M6 13l6 6 6-6" />
          </svg>
          <span>Tuck / Duck</span>
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="touch-left-btn"
            aria-label="Carve left"
            aria-pressed={leftPressed}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setLeftPressed(true);
              onCarveLeft(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setLeftPressed(false);
              onCarveLeft(false);
            }}
            onPointerCancel={() => {
              setLeftPressed(false);
              onCarveLeft(false);
            }}
            className={`touch-pad-btn flex h-16 w-16 items-center justify-center rounded-2xl border transition-transform active:scale-95 ${
              leftPressed
                ? 'border-[#f5d8b4]/85 bg-white/28 text-[#fdfaf6]'
                : 'alpine-panel opacity-82 text-[#f8f4ee]'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <button
            type="button"
            data-testid="touch-right-btn"
            aria-label="Carve right"
            aria-pressed={rightPressed}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setRightPressed(true);
              onCarveRight(true);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setRightPressed(false);
              onCarveRight(false);
            }}
            onPointerCancel={() => {
              setRightPressed(false);
              onCarveRight(false);
            }}
            className={`touch-pad-btn flex h-16 w-16 items-center justify-center rounded-2xl border transition-transform active:scale-95 ${
              rightPressed
                ? 'border-[#f5d8b4]/85 bg-white/28 text-[#fdfaf6]'
                : 'alpine-panel opacity-82 text-[#f8f4ee]'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </div>

      {/* BOTTOM-RIGHT THUMB ZONE: Hold Look Back above Jump + Pole Push (with cooldown ring) */}
      <div
        className="pointer-events-auto fixed bottom-4 right-3 flex flex-col items-end gap-2.5 sm:bottom-6 sm:right-5"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
        onTouchStart={stopEvent}
        onTouchMove={stopEvent}
      >
        <button
          type="button"
          data-testid="touch-lookback-btn"
          aria-label="Hold to look behind"
          aria-pressed={lookPressed || lookingBehind}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setLookPressed(true);
            onLookBack(true);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            setLookPressed(false);
            onLookBack(false);
          }}
          onPointerCancel={() => {
            setLookPressed(false);
            onLookBack(false);
          }}
          className={`touch-pad-btn flex h-11 items-center justify-center gap-1.5 rounded-full border px-4 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors ${
            lookPressed || lookingBehind
              ? 'border-[#f5d5c0]/85 bg-[#c95d3a]/85 text-[#fdfaf6]'
              : 'alpine-panel opacity-85 text-[#f5efe6]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 14L4 9l5-5" />
            <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
          </svg>
          <span>Hold: Look Back</span>
        </button>

        <div className="flex items-center gap-2.5">
          {/* Pole Push boost button with circular SVG cooldown ring */}
          <button
            type="button"
            data-testid="touch-push-btn"
            aria-label="Pole push boost"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setPushPressed(true);
              onPolePush();
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setPushPressed(false);
            }}
            onPointerCancel={() => setPushPressed(false)}
            className={`touch-pad-btn relative flex h-16 w-16 flex-col items-center justify-center rounded-full border transition-transform active:scale-95 ${
              pushPressed
                ? 'border-[#f5d8b4]/90 bg-[#e5a468]/45 text-[#fdfaf6]'
                : 'alpine-panel opacity-88 text-[#f8f4ee]'
            }`}
          >
            <svg
              viewBox="0 0 56 56"
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="28"
                cy="28"
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="3"
              />
              <circle
                cx="28"
                cy="28"
                r={RING_RADIUS}
                fill="none"
                stroke={pushReady ? '#f5d8b4' : '#a8b2c4'}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringDashOffset}
                className="transition-[stroke-dashoffset] duration-75"
              />
            </svg>
            <span className="text-[9px] font-semibold uppercase tracking-[0.14em] leading-tight">
              Push
            </span>
          </button>

          {/* Primary large Jump button */}
          <button
            type="button"
            data-testid="touch-jump-btn"
            aria-label="Jump"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setJumpPressed(true);
              onJump();
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              setJumpPressed(false);
            }}
            onPointerCancel={() => setJumpPressed(false)}
            className={`touch-pad-btn flex h-16 w-16 flex-col items-center justify-center rounded-full border transition-transform active:scale-95 ${
              jumpPressed
                ? 'border-[#f5d5c0]/90 bg-[#c95d3a]/90 text-[#fdfaf6]'
                : 'alpine-panel opacity-88 text-[#fdfaf6]'
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 19V5" />
              <path d="M6 11l6-6 6 6" />
            </svg>
            <span className="text-[9px] font-semibold uppercase tracking-[0.14em]">
              Jump
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
