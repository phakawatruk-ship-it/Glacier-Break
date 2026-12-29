import React, { useEffect, useState } from 'react';
import {
  buildShareText,
  copyTextToClipboard,
  formatSummaryDistance,
  formatSummaryTime,
  getRunOutcomeSubtitle,
  getRunPerformanceBadge,
} from '../game/summary';
import { HudSnapshot } from '../game/types';

interface PostRunSummaryCardProps {
  hud: HudSnapshot;
  onPlayAgain: () => void;
  onChangeMode: () => void;
}

const BADGE_TONE_CLASSES: Record<'gold' | 'amber' | 'ice' | 'rose', string> = {
  gold: 'border-[#f2c179]/65 bg-[#f2c179]/18 text-[#fae4be]',
  amber: 'border-[#e5a468]/60 bg-[#c95d3a]/28 text-[#f9dfd0]',
  ice: 'border-[#d6dce6]/45 bg-white/10 text-[#edf2f8]',
  rose: 'border-[#e05f43]/60 bg-[#8d3324]/35 text-[#fbd8cf]',
};

export const PostRunSummaryCard: React.FC<PostRunSummaryCardProps> = ({
  hud,
  onPlayAgain,
  onChangeMode,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const isVictory = hud.phase === 'victory';
  const isNewRecord = isVictory ? hud.isNewBestTime : hud.isNewBest;

  const badge = getRunPerformanceBadge(hud);
  const subtitle = getRunOutcomeSubtitle(hud);

  const handleShareCopy = async () => {
    const text = buildShareText(hud);
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
    }
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-[#181d2a]/55 p-4 sm:p-6"
      data-testid={isVictory ? 'victory-modal' : 'gameover-modal'}
    >
      <div
        className={`alpine-panel-modal flex w-full max-w-[460px] flex-col items-center gap-5 rounded-xl p-6 text-center sm:p-7 ${
          isVictory ? 'border border-[#f2c179]/45' : ''
        }`}
      >
        {/* Dynamic Performance Badge + Outcome Subtitle */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span
              className={`rounded-full border px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] ${BADGE_TONE_CLASSES[badge.tone]}`}
              data-testid="summary-badge"
            >
              {badge.label}
            </span>
            {isNewRecord && (
              <span
                className="rounded-full border border-[#f5d8b4]/75 bg-[#e5a468]/25 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#fdf2dc] shadow-[0_0_16px_rgba(242,193,121,0.42)]"
                data-testid="summary-new-best"
              >
                New Best
              </span>
            )}
          </div>

          <h2 className="text-2xl font-light uppercase tracking-[0.2em] text-[#fdfaf6]">
            {isVictory ? 'Safe Zone Reached' : 'Run Ended'}
          </h2>
          <div className="text-[10px] font-medium uppercase tracking-[0.22em] text-[#d2d9e6]">
            {subtitle}
          </div>
        </div>

        {/* Clean 2x3 Stats Grid */}
        <div className="grid w-full grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded-md border border-white/10 bg-white/6 px-3 py-2.5">
            <div className="text-[9px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Distance
            </div>
            <div
              className="tabular-nums mt-1 text-lg font-semibold leading-tight text-[#fdfaf6]"
              data-testid="summary-distance"
            >
              {formatSummaryDistance(hud.distance)}
            </div>
          </div>

          <div className="rounded-md border border-white/10 bg-white/6 px-3 py-2.5">
            <div className="text-[9px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Time
            </div>
            <div
              className="tabular-nums mt-1 text-lg font-semibold leading-tight text-[#fdfaf6]"
              data-testid={isVictory ? 'victory-time' : 'summary-time'}
            >
              {formatSummaryTime(hud.escapeTime)}
            </div>
          </div>

          <div className="rounded-md border border-white/10 bg-white/6 px-3 py-2.5">
            <div className="text-[9px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Top Speed
            </div>
            <div
              className="tabular-nums mt-1 text-lg font-semibold leading-tight text-[#fdfaf6]"
              data-testid="summary-top-speed"
            >
              {hud.topSpeedKmh}
              <span className="ml-0.5 text-[9px] font-normal text-[#c7cfdc]">km/h</span>
            </div>
          </div>

          <div className="rounded-md border border-white/10 bg-white/6 px-3 py-2.5">
            <div className="text-[9px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Near-Misses
            </div>
            <div
              className="tabular-nums mt-1 flex items-baseline justify-center gap-1.5 text-lg font-semibold leading-tight text-[#f5d8b4]"
              data-testid="summary-near-misses"
            >
              <span>{hud.nearMissCount}</span>
              {hud.highestCombo > 1 && (
                <span className="text-[9px] font-semibold uppercase tracking-[0.08em] text-[#d6dce6]">
                  x{hud.highestCombo}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-md border border-white/10 bg-white/6 px-3 py-2.5">
            <div className="text-[9px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              Wipeouts
            </div>
            <div
              className="tabular-nums mt-1 text-lg font-semibold leading-tight text-[#fdfaf6]"
              data-testid="summary-wipeouts"
            >
              {hud.wipeoutsSurvived}
              <span className="ml-1 text-[9px] font-normal uppercase text-[#c7cfdc]">saved</span>
            </div>
          </div>

          <div className="rounded-md border border-white/10 bg-white/6 px-3 py-2.5">
            <div className="text-[9px] font-medium uppercase tracking-[0.16em] text-[#c7cfdc]">
              {hud.gameMode === 'escape' ? 'Best Time' : 'Best Dist'}
            </div>
            <div className="tabular-nums mt-1 text-lg font-semibold leading-tight text-[#f5d8b4]">
              {hud.gameMode === 'escape'
                ? hud.bestEscapeTime > 0
                  ? formatSummaryTime(hud.bestEscapeTime)
                  : '--:--.-'
                : formatSummaryDistance(hud.bestDistance)}
            </div>
          </div>
        </div>

        {/* One-Click Share Button */}
        <button
          type="button"
          onClick={handleShareCopy}
          data-testid="copy-share-btn"
          className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border py-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] transition-colors ${
            copied
              ? 'border-[#f5d8b4]/75 bg-[#f2c179]/24 text-[#fdf2dc]'
              : 'border-white/22 bg-white/8 text-[#f5f2ed] hover:bg-white/16'
          }`}
        >
          {copied ? (
            <>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>Copied!</span>
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>Copy Result to Share</span>
            </>
          )}
        </button>

        {/* Primary / Secondary Actions */}
        <div className="flex w-full gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 cursor-pointer rounded-md border border-[#f5d5c0]/50 bg-[#c95d3a] py-3 text-xs font-semibold uppercase tracking-[0.22em] text-[#fdfaf6] hover:bg-[#d86944]"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onChangeMode}
            className="cursor-pointer rounded-md border border-white/20 bg-white/8 px-4 py-3 text-[11px] font-medium uppercase tracking-[0.18em] text-[#f5f2ed] hover:bg-white/16"
          >
            Change Mode
          </button>
        </div>
      </div>
    </div>
  );
};
