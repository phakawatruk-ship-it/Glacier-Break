import React from 'react';
import { formatSummaryDistance, formatSummaryTime } from '../game/summary';
import { HudSnapshot, TouchControlsMode } from '../game/types';

interface PauseSettingsModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onToTitle: () => void;
  onToggleMute: () => void;
  onMasterVolumeChange: (volume: number) => void;
  onMouseSensitivityChange: (sensitivity: number) => void;
  onToggleGoggles: () => void;
  onToggleInvertLookY: () => void;
  onTouchControlsModeChange: (mode: TouchControlsMode) => void;
}

export const PauseSettingsModal: React.FC<PauseSettingsModalProps> = ({
  hud,
  onResume,
  onRestart,
  onToTitle,
  onToggleMute,
  onMasterVolumeChange,
  onMouseSensitivityChange,
  onToggleGoggles,
  onToggleInvertLookY,
  onTouchControlsModeChange,
}) => {
  const volumePct = hud.muted ? 0 : Math.round(hud.masterVolume * 100);

  return (
    <div
      className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-[#181d2a]/48 p-4 sm:p-6"
      data-testid="pause-settings-modal"
    >
      <div className="alpine-panel-modal flex w-full max-w-[390px] flex-col gap-4 rounded-xl p-6 sm:p-7">
        {/* Header */}
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-light uppercase tracking-[0.26em] text-[#f8f4ee]">
            Paused
          </h2>
          <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-[#c7cfdc]">
            {hud.gameMode === 'escape' ? 'Escape' : 'Endless'} · {hud.difficulty}
          </span>
        </div>

        {/* Compact Run Snapshot */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-md border border-white/10 bg-white/5 px-2.5 py-2 text-center">
            <div className="text-[8px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Distance
            </div>
            <div className="tabular-nums mt-0.5 text-sm font-semibold text-[#faf7f2]">
              {formatSummaryDistance(hud.distance)}
            </div>
          </div>
          <div className="rounded-md border border-white/10 bg-white/5 px-2.5 py-2 text-center">
            <div className="text-[8px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Time
            </div>
            <div className="tabular-nums mt-0.5 text-sm font-semibold text-[#faf7f2]">
              {formatSummaryTime(hud.escapeTime)}
            </div>
          </div>
          <div className="rounded-md border border-white/10 bg-white/5 px-2.5 py-2 text-center">
            <div className="text-[8px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Top Speed
            </div>
            <div className="tabular-nums mt-0.5 text-sm font-semibold text-[#faf7f2]">
              {hud.topSpeedKmh}
              <span className="ml-0.5 text-[8px] font-normal text-[#c7cfdc]">km/h</span>
            </div>
          </div>
        </div>

        {/* Settings Controls */}
        <div className="flex flex-col gap-3 rounded-lg border border-white/10 bg-white/[0.04] p-3.5">
          {/* Master Volume + Mute */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.16em]">
              <label htmlFor="settings-volume" className="text-[#dce2ec]">
                Master Volume
              </label>
              <div className="flex items-center gap-2">
                <span className="tabular-nums text-[#f5d8b4]">{volumePct}%</span>
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={hud.muted}
                  aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                  data-testid="settings-mute-toggle"
                  className={`cursor-pointer rounded border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] transition-colors ${
                    hud.muted
                      ? 'border-[#e05f43]/65 bg-[#8d3324]/45 text-[#fbd8cf]'
                      : 'border-white/20 bg-white/10 text-[#f5f2ed] hover:bg-white/18'
                  }`}
                >
                  {hud.muted ? 'Muted' : 'Mute'}
                </button>
              </div>
            </div>
            <input
              id="settings-volume"
              data-testid="settings-volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={hud.muted ? 0 : hud.masterVolume}
              onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-[#e5a468]"
            />
          </div>

          {/* Mouse Look Sensitivity */}
          {!hud.inVr && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.16em]">
                <label htmlFor="settings-sensitivity" className="text-[#dce2ec]">
                  Mouse Look Sensitivity
                </label>
                <span className="tabular-nums text-[#f5d8b4]" data-testid="settings-sens-value">
                  {hud.mouseSensitivity.toFixed(1)}x
                </span>
              </div>
              <input
                id="settings-sensitivity"
                data-testid="settings-sens-slider"
                type="range"
                min={0.3}
                max={2.2}
                step={0.1}
                value={hud.mouseSensitivity}
                onChange={(e) => onMouseSensitivityChange(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-[#e5a468]"
              />
            </div>
          )}

          {/* Toggle Pills */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            {!hud.inVr && (
              <button
                type="button"
                onClick={onToggleGoggles}
                aria-pressed={hud.gogglesEnabled}
                data-testid="settings-goggles-toggle"
                className={`flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-2 text-[10px] font-medium uppercase tracking-[0.12em] transition-colors ${
                  hud.gogglesEnabled
                    ? 'border-[#f5d5c0]/55 bg-white/14 text-[#fdfaf6]'
                    : 'border-white/14 bg-white/[0.04] text-[#9aa4b5] hover:bg-white/10'
                }`}
              >
                <span>Goggles</span>
                <span className={hud.gogglesEnabled ? 'text-[#f5d8b4]' : 'text-[#8792a6]'}>
                  {hud.gogglesEnabled ? 'On' : 'Off'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleInvertLookY}
              aria-pressed={hud.invertLookY}
              data-testid="settings-invert-y-toggle"
              className={`flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-2 text-[10px] font-medium uppercase tracking-[0.12em] transition-colors ${
                hud.invertLookY
                  ? 'border-[#f5d5c0]/55 bg-white/14 text-[#fdfaf6]'
                  : 'border-white/14 bg-white/[0.04] text-[#9aa4b5] hover:bg-white/10'
              } ${hud.inVr ? 'col-span-2' : ''}`}
            >
              <span>Invert Y</span>
              <span className={hud.invertLookY ? 'text-[#f5d8b4]' : 'text-[#8792a6]'}>
                {hud.invertLookY ? 'On' : 'Off'}
              </span>
            </button>
          </div>

          {/* Touch Controls: Auto / On / Off */}
          {!hud.inVr && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#dce2ec]">
                Touch Controls
              </span>
              <div
                className="flex items-center gap-0.5 rounded-md border border-white/12 bg-white/[0.04] p-0.5"
                role="group"
                aria-label="Touch controls mode"
              >
                {(['auto', 'on', 'off'] as TouchControlsMode[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    data-testid={`settings-touch-${opt}`}
                    aria-pressed={hud.touchControlsMode === opt}
                    onClick={() => onTouchControlsModeChange(opt)}
                    className={`cursor-pointer rounded px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] transition-colors ${
                      hud.touchControlsMode === opt
                        ? 'bg-[#f8f4ee] text-[#1e2433]'
                        : 'text-[#c7cfdc] hover:bg-white/10'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Navigation Actions */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="cursor-pointer rounded-md border border-[#f5d5c0]/50 bg-[#c95d3a] py-2.5 text-xs font-semibold uppercase tracking-[0.22em] text-[#fdfaf6] hover:bg-[#d86944]"
          >
            Resume
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="cursor-pointer rounded-md border border-white/20 bg-white/8 py-2.5 text-[11px] font-medium uppercase tracking-[0.16em] text-[#f5f2ed] hover:bg-white/15"
            >
              Restart Run
            </button>
            <button
              type="button"
              onClick={onToTitle}
              className="cursor-pointer rounded-md border border-white/14 bg-white/[0.04] py-2.5 text-[11px] font-medium uppercase tracking-[0.16em] text-[#dce2ec] hover:bg-white/12 hover:text-white"
            >
              Back to Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
