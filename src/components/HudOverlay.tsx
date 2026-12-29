import React from 'react';
import { HudSnapshot, TouchControlsMode } from '../game/types';
import { MobileTouchControls } from './MobileTouchControls';
import { PauseSettingsModal } from './PauseSettingsModal';
import { PostRunSummaryCard } from './PostRunSummaryCard';

interface HudOverlayProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onMasterVolumeChange: (volume: number) => void;
  onMouseSensitivityChange: (sensitivity: number) => void;
  onToggleGoggles: () => void;
  onToggleInvertLookY: () => void;
  onTouchControlsModeChange: (mode: TouchControlsMode) => void;
  onTouchCarveLeft: (held: boolean) => void;
  onTouchCarveRight: (held: boolean) => void;
  onTouchTuck: (held: boolean) => void;
  onTouchPolePush: () => void;
  onTouchLookBack: (held: boolean) => void;
  onTogglePause: () => void;
  onToggleLookBehind: () => void;
  onRestart: () => void;
  onResume: () => void;
  onToTitle: () => void;
  onEnterVr: () => void;
  onTouchJump: () => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  onToggleMute,
  onMasterVolumeChange,
  onMouseSensitivityChange,
  onToggleGoggles,
  onToggleInvertLookY,
  onTouchControlsModeChange,
  onTouchCarveLeft,
  onTouchCarveRight,
  onTouchTuck,
  onTouchPolePush,
  onTouchLookBack,
  onTogglePause,
  onToggleLookBehind,
  onRestart,
  onResume,
  onToTitle,
  onEnterVr,
  onTouchJump,
}) => {
  const speedNorm = Math.max(0, Math.min(1, (hud.speedKmh - 55) / 85));
  const dangerPct = Math.round(hud.dangerProximity * 100);
  const dangerColor =
    hud.dangerProximity > 0.72
      ? '#e05f43'
      : hud.dangerProximity > 0.42
        ? '#e5a468'
        : '#dfe6f2';

  const speedVignetteOpacity = hud.phase === 'playing' ? speedNorm * (hud.inVr ? 0.5 : 0.2) : 0;
  const dangerVignetteOpacity =
    hud.phase === 'playing' ? Math.max(0, hud.dangerProximity - 0.35) * 0.48 : 0;

  return (
    <div className="pointer-events-none fixed inset-0">
      {/* Subtle speed peripheral vignette */}
      <div
        className="speed-vignette fixed inset-0"
        style={{
          opacity: speedVignetteOpacity,
          background:
            'radial-gradient(circle at center, rgba(0,0,0,0) 54%, rgba(30,36,52,0.55) 100%)',
        }}
      />
      {/* Subtle avalanche proximity edge warning */}
      <div
        className="speed-vignette fixed inset-0"
        style={{
          opacity: dangerVignetteOpacity,
          background:
            'radial-gradient(circle at center, rgba(0,0,0,0) 58%, rgba(188,76,48,0.48) 100%)',
        }}
      />
      {/* Snowy comfort flash during Tier 2 Wipeout & rapid snow burial fade on Tier 4 Fatal Crash */}
      {(hud.wipeoutActive || hud.crashBurialProgress > 0) && (
        <div
          className="fixed inset-0 transition-opacity duration-75"
          style={{
            opacity: Math.min(
              0.92,
              hud.crashBurialProgress > 0
                ? hud.crashBurialProgress * 0.96
                : hud.inVr
                  ? 0.42
                  : (1 - hud.wipeoutRecoveryProgress) * 0.34
            ),
            background:
              hud.crashBurialProgress > 0
                ? 'radial-gradient(circle at center, rgba(242,239,235,0.88) 0%, rgba(214,218,228,0.98) 100%)'
                : 'radial-gradient(circle at center, rgba(248,245,240,0.08) 28%, rgba(235,232,228,0.82) 100%)',
          }}
        />
      )}

      {hud.phase === 'playing' && !hud.inVr && (
        <>
          {/* TOP-LEFT: Minimalist frosted telemetry */}
          <div className="fixed left-4 top-4 flex flex-col gap-2 sm:left-5 sm:top-5">
            <div className="alpine-panel flex items-baseline gap-4 rounded-md px-4 py-2">
              <div>
                <div className="text-[9px] font-medium uppercase tracking-[0.2em] text-[#d6dce6]">
                  Speed
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    className="tabular-nums text-2xl font-semibold leading-none text-[#faf7f2]"
                    data-testid="hud-speed"
                  >
                    {hud.speedKmh}
                  </span>
                  <span className="text-[9px] font-medium uppercase text-[#d2d8e4]">
                    km/h
                  </span>
                </div>
              </div>

              <div className="h-7 w-px bg-white/20" />

              <div>
                <div className="text-[9px] font-medium uppercase tracking-[0.2em] text-[#d6dce6]">
                  Escaped
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    className="tabular-nums text-2xl font-semibold leading-none text-[#faf7f2]"
                    data-testid="hud-distance"
                  >
                    {hud.distance}
                  </span>
                  <span className="text-[9px] font-medium uppercase text-[#d2d8e4]">
                    m
                  </span>
                </div>
              </div>

              <div className="hidden h-7 w-px bg-white/20 sm:block" />

              <div className="hidden sm:block">
                <div className="text-[9px] font-medium uppercase tracking-[0.2em] text-[#d6dce6]">
                  Altitude
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    className="tabular-nums text-xl font-medium leading-none text-[#efeae2]"
                    data-testid="hud-altitude"
                  >
                    {hud.altitudeRemaining}
                  </span>
                  <span className="text-[9px] font-medium uppercase text-[#d2d8e4]">
                    m
                  </span>
                </div>
              </div>
            </div>

            {(hud.tucking ||
              hud.braking ||
              hud.airborne ||
              hud.comboMultiplier > 1 ||
              hud.boostActive ||
              hud.shortcutActive ||
              hud.whiteoutIntensity > 0.25 ||
              hud.inDeepSnow ||
              hud.onHardpack ||
              hud.skidding ||
              hud.stumbleTimer > 0) && (
              <div className="flex flex-wrap gap-1.5">
                {hud.boostActive && (
                  <span className="rounded border border-[#f5d5c0]/60 bg-[#c95d3a]/90 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#fdfaf6]">
                    Boost
                  </span>
                )}
                {hud.comboMultiplier > 1 && (
                  <span
                    className="alpine-panel rounded px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#f5d8b4]"
                    data-testid="hud-combo"
                  >
                    x{hud.comboMultiplier} Combo
                  </span>
                )}
                {hud.tucking && (
                  <span className="alpine-panel rounded px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-[#f5efe6]">
                    Tuck
                  </span>
                )}
                {hud.braking && (
                  <span className="rounded bg-[#7c3424]/75 px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-[#fae4dc]">
                    Braking
                  </span>
                )}
                {hud.airborne && (
                  <span className="alpine-panel rounded px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-[#f8e7d1]">
                    Airborne
                  </span>
                )}
                {hud.inDeepSnow && (
                  <span
                    className="alpine-panel rounded border border-white/35 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#f0f3f8]"
                    data-testid="hud-deep-snow"
                  >
                    Deep Powder
                  </span>
                )}
                {hud.onHardpack && (
                  <span
                    className="alpine-panel rounded border border-[#d6dce6]/45 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#e6ecf5]"
                    data-testid="hud-hardpack"
                  >
                    Hardpack
                  </span>
                )}
                {hud.skidding && !hud.wipeoutActive && (
                  <span
                    className="alpine-panel rounded px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-[#f5d8b4]"
                    data-testid="hud-skid"
                  >
                    Carve Skid
                  </span>
                )}
                {hud.stumbleTimer > 0 && (
                  <span
                    className="rounded border border-[#e5a468]/65 bg-[#8a472a]/85 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#fdf6ee]"
                    data-testid="hud-stumble"
                  >
                    Stumble
                  </span>
                )}
                {hud.shortcutActive && (
                  <span
                    className="rounded border border-[#f5d5c0]/60 bg-[#df6422]/90 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#fdfaf6]"
                    data-testid="hud-shortcut"
                  >
                    Shortcut
                  </span>
                )}
                {hud.whiteoutIntensity > 0.25 && (
                  <span
                    className="alpine-panel rounded border border-white/40 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[#f7f4f0]"
                    data-testid="hud-whiteout"
                  >
                    Whiteout Gust
                  </span>
                )}
              </div>
            )}
          </div>

          {/* TOP-CENTER: Village countdown progress bar (Escape Mode) OR Avalanche proximity bar (Endless Mode) */}
          <div className="fixed left-1/2 top-4 hidden -translate-x-1/2 sm:top-5 md:block">
            {hud.gameMode === 'escape' ? (
              <div className="alpine-panel flex w-56 flex-col gap-1.5 rounded-md px-3 py-2 lg:w-60 lg:px-3.5">
                <div className="flex items-center justify-between gap-3 whitespace-nowrap text-[9px] font-medium uppercase tracking-[0.16em] lg:tracking-[0.18em]">
                  <span className="text-[#f5d8b4]" data-testid="hud-village-label">
                    {hud.victoryBraking ? 'Safe Zone!' : `Village: ${hud.distanceToVillage}m`}
                  </span>
                  <span
                    className="tabular-nums font-semibold"
                    style={{ color: dangerColor }}
                    data-testid="hud-wave-gap"
                  >
                    {hud.victoryBraking ? 'Stopped' : `${hud.waveDistanceBehind}m back`}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full transition-[width] duration-100"
                    style={{
                      width: `${Math.max(2, Math.round(hud.escapeProgress * 100))}%`,
                      background: 'linear-gradient(90deg, #e5a468 0%, #f5d8b4 60%, #ffffff 100%)',
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="alpine-panel flex w-52 flex-col gap-1.5 rounded-md px-3 py-2 lg:px-3.5">
                <div className="flex items-center justify-between gap-3 whitespace-nowrap text-[9px] font-medium uppercase tracking-[0.16em] lg:tracking-[0.18em]">
                  <span className="text-[#dce2ec]">Avalanche</span>
                  <span
                    className="tabular-nums font-semibold"
                    style={{ color: dangerColor }}
                    data-testid="hud-wave-gap"
                  >
                    {hud.waveDistanceBehind} m behind
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full transition-[width,background-color] duration-100"
                    style={{
                      width: `${Math.max(5, dangerPct)}%`,
                      backgroundColor: dangerColor,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* UPPER-CENTER: Subtle New Record banner */}
          {hud.newRecordBannerTimer > 0 && (
            <div
              className="fixed left-1/2 top-20 -translate-x-1/2 sm:top-22"
              data-testid="hud-new-record"
            >
              <div className="alpine-panel flex items-center gap-2 rounded-md border border-[#d1343c]/80 px-4 py-1.5 shadow-lg">
                <span className="h-2 w-2 rounded-full bg-[#e04850]" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#fdfaf6]">
                  New Record!
                </span>
              </div>
            </div>
          )}

          {/* CENTER-BOTTOM: Crisp Near-Miss Adrenaline Boost popup */}
          {hud.nearMissBannerTimer > 0 && (
            <div
              className="fixed bottom-20 left-1/2 -translate-x-1/2 sm:bottom-22"
              data-testid="hud-near-miss"
            >
              <div className="alpine-panel flex items-center gap-2 rounded-md border border-[#f5d5c0]/55 px-4 py-2 shadow-lg">
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#fdfaf6]">
                  Near Miss! +Boost x{hud.nearMissBannerCombo}
                </span>
              </div>
            </div>
          )}

          {/* CENTER-BOTTOM: Clean Jump / Duck Under / Wipeout Recovery prompt */}
          {hud.wipeoutActive && (
            <div
              className="fixed bottom-20 left-1/2 -translate-x-1/2 sm:bottom-22"
              data-testid="hud-wipeout-prompt"
            >
              <div className="alpine-panel flex flex-col items-center gap-1.5 rounded-md border border-[#e05f43]/80 px-5 py-2.5 shadow-lg">
                <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#fdfaf6]">
                  {hud.wipeoutPhase === 'sliding'
                    ? 'Wipeout!'
                    : hud.inVr
                      ? 'Pump Controllers to Recover!'
                      : 'Tap Space / E to Recover Faster!'}
                </span>
                <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-[#f5d8b4] transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.wipeoutRecoveryProgress * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {!hud.wipeoutActive && hud.nearMissBannerTimer <= 0 && (hud.cleanJumpBannerTimer > 0 || hud.duckUnderBannerTimer > 0) && (
            <div
              className="fixed bottom-20 left-1/2 -translate-x-1/2 sm:bottom-22"
              data-testid={hud.cleanJumpBannerTimer > 0 ? 'hud-clean-jump' : 'hud-duck-under'}
            >
              <div className="alpine-panel flex items-center gap-2 rounded-md border border-[#f5d8b4]/55 px-4 py-1.5 shadow-lg">
                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#fdfaf6]">
                  {hud.cleanJumpBannerTimer > 0 ? 'Clean Jump! +Speed' : 'Tucked Under!'}
                </span>
              </div>
            </div>
          )}

          {/* BOTTOM EDGE: Subtle directional rear overtaking snow boulder warning */}
          {hud.rearBoulderWarning && hud.rearBoulderLane && (
            <div
              className="fixed bottom-4 left-1/2 -translate-x-1/2 sm:bottom-5"
              data-testid="hud-rear-boulder-warning"
            >
              <div className="alpine-panel flex items-center gap-2 rounded-md border border-[#e05f43]/75 px-3.5 py-1.5 shadow-lg">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 text-[#f08365]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{
                    transform:
                      hud.rearBoulderLane === 'left'
                        ? 'rotate(38deg)'
                        : hud.rearBoulderLane === 'right'
                          ? 'rotate(-38deg)'
                          : 'rotate(0deg)',
                  }}
                >
                  <path d="M12 5v14" />
                  <path d="M18 13l-6 6-6-6" />
                </svg>
                <span className="tabular-nums text-[10px] font-semibold uppercase tracking-[0.18em] text-[#fae6df]">
                  Boulder {hud.rearBoulderLane} · {hud.rearBoulderDist}m
                </span>
              </div>
            </div>
          )}

          {/* TOP-RIGHT: Subtle utility icons */}
          <div className="pointer-events-auto fixed right-4 top-4 flex items-center gap-2 sm:right-5 sm:top-5">
            {hud.vrSupported && !hud.inVr && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onEnterVr();
                }}
                aria-label="Enter VR mode"
                className="alpine-panel flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-3 text-[10px] font-medium uppercase tracking-[0.16em] text-[#f8f4ee] hover:bg-white/15"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <rect x="2" y="7" width="20" height="10" rx="2.5" />
                  <path d="M9.5 17l1.2-2.5a1.5 1.5 0 0 1 2.6 0L14.5 17" />
                  <circle cx="7.5" cy="12" r="1.2" fill="currentColor" />
                  <circle cx="16.5" cy="12" r="1.2" fill="currentColor" />
                </svg>
                <span>VR</span>
              </button>
            )}

            {!hud.inVr && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleGoggles();
                }}
                aria-label={hud.gogglesEnabled ? 'Disable ski goggles FX' : 'Enable ski goggles FX'}
                aria-pressed={hud.gogglesEnabled}
                title="Goggles FX"
                className={`alpine-panel flex h-9 w-9 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-white/15 ${
                  hud.gogglesEnabled ? 'text-[#fdfaf6]' : 'text-[#9aa4b5]'
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                  <path d="M2.5 11.5C2.5 8.8 4.6 7 7.3 7h9.4c2.7 0 4.8 1.8 4.8 4.5v1.6c0 2.5-1.9 4.4-4.5 4.4-1.8 0-3-.6-3.9-1.7a1.4 1.4 0 0 0-2.2 0c-.9 1.1-2.1 1.7-3.9 1.7-2.6 0-4.5-1.9-4.5-4.4v-1.6Z" />
                  <path d="M6.5 11c.8-1 2.2-1.4 3.5-1" opacity="0.7" strokeLinecap="round" />
                  {!hud.gogglesEnabled && <line x1="3" y1="20" x2="21" y2="4" strokeLinecap="round" />}
                </svg>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              aria-pressed={hud.muted}
              title="Mute [M]"
              className="alpine-panel flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-[#f8f4ee] hover:bg-white/15"
            >
              {hud.muted ? (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  <path d="M19 5a10 10 0 0 1 0 14" />
                </svg>
              )}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="Pause and settings"
              title="Pause & Settings [Esc / P]"
              data-testid="hud-pause-btn"
              className="alpine-panel flex h-9 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[#f8f4ee] hover:bg-white/15"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>

          {/* BOTTOM-LEFT: Minimal Pole-Push readiness cue (Desktop only; touch controls have cooldown ring) */}
          {!hud.touchControlsVisible && (
            <div className="fixed bottom-4 left-4 hidden items-center gap-2 sm:bottom-5 sm:left-5 sm:flex">
              <div className="alpine-panel flex items-center gap-2 rounded-md px-3 py-1.5">
                <span className="rounded bg-white/14 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[#fdfaf6]">
                  E
                </span>
                <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#dce2ec]">
                  Pole Push
                </span>
                <div className="h-1.5 w-10 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      width: `${Math.round((1 - hud.polePushCooldownNorm) * 100)}%`,
                      backgroundColor: hud.polePushCooldownNorm <= 0.01 ? '#f5d8b4' : '#9aa4b5',
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* BOTTOM CONTROLS: Look Back toggle + compact mobile Jump (hidden when ergonomic Touch Controls pad is shown) */}
          {!hud.touchControlsVisible && (
            <div className="pointer-events-auto fixed bottom-4 right-4 flex items-center gap-2 sm:bottom-5 sm:right-5">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTouchJump();
                }}
                aria-label="Jump"
                className="alpine-panel flex h-10 cursor-pointer items-center gap-1.5 rounded-md px-4 text-[11px] font-medium uppercase tracking-[0.16em] text-[#f8f4ee] hover:bg-white/15 sm:hidden"
              >
                Jump
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleLookBehind();
                }}
                aria-pressed={hud.lookingBehind}
                aria-label={hud.lookingBehind ? 'Look forward' : 'Look behind'}
                className={`flex h-10 cursor-pointer items-center gap-2 rounded-md border px-4 text-[11px] font-medium uppercase tracking-[0.16em] transition-colors ${
                  hud.lookingBehind
                    ? 'border-[#f5d5c0]/70 bg-[#c95d3a] text-[#fdfaf6] shadow-md'
                    : 'alpine-panel text-[#f8f4ee] hover:bg-white/15'
                }`}
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 14L4 9l5-5" />
                  <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                </svg>
                <span>{hud.lookingBehind ? 'Look Forward' : 'Look Back'}</span>
              </button>
            </div>
          )}

          {/* ERGONOMIC MOBILE & TOUCHSCREEN CONTROLS (hidden automatically in VR) */}
          {hud.touchControlsVisible && (
            <MobileTouchControls
              polePushCooldownNorm={hud.polePushCooldownNorm}
              lookingBehind={hud.lookingBehind}
              onCarveLeft={onTouchCarveLeft}
              onCarveRight={onTouchCarveRight}
              onTuck={onTouchTuck}
              onJump={onTouchJump}
              onPolePush={onTouchPolePush}
              onLookBack={onTouchLookBack}
            />
          )}
        </>
      )}

      {/* PAUSE & SETTINGS MODAL */}
      {hud.phase === 'paused' && (
        <PauseSettingsModal
          hud={hud}
          onResume={onResume}
          onRestart={onRestart}
          onToTitle={onToTitle}
          onToggleMute={onToggleMute}
          onMasterVolumeChange={onMasterVolumeChange}
          onMouseSensitivityChange={onMouseSensitivityChange}
          onToggleGoggles={onToggleGoggles}
          onToggleInvertLookY={onToggleInvertLookY}
          onTouchControlsModeChange={onTouchControlsModeChange}
        />
      )}

      {/* POST-RUN SUMMARY & SHARE CARD (VICTORY + GAME OVER) */}
      {(hud.phase === 'gameover' || hud.phase === 'victory') && (
        <PostRunSummaryCard
          hud={hud}
          onPlayAgain={onRestart}
          onChangeMode={onToTitle}
        />
      )}
    </div>
  );
};
