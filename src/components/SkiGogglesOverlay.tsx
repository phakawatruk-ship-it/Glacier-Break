import React, { useEffect, useImperativeHandle, useRef } from 'react';

export type GoggleSplashKind = 'near_miss' | 'land' | 'avalanche';

export interface SkiGogglesHandle {
  pushSplash: (kind: GoggleSplashKind, intensity?: number) => void;
  clear: () => void;
}

interface Droplet {
  el: HTMLDivElement;
  bornAt: number;
  life: number;
  startY: number;
  driftY: number;
  scale: number;
}

interface SkiGogglesOverlayProps {
  visible: boolean;
  inVr: boolean;
}

/**
 * Lightweight, zero-backdrop-filter translucent ski-goggle frame, subtle curved
 * glass reflection, and imperative DOM pool for melting frost droplets / snow flecks.
 * Disabled automatically in VR mode for comfort.
 */
export const SkiGogglesOverlay = React.forwardRef<SkiGogglesHandle, SkiGogglesOverlayProps>(
  ({ visible, inVr }, ref) => {
    const dropletLayerRef = useRef<HTMLDivElement | null>(null);
    const dropletsRef = useRef<Droplet[]>([]);
    const rafRef = useRef<number>(0);

    const stopLoop = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };

    const runLoop = () => {
      if (rafRef.current) return;
      const tick = (now: number) => {
        const list = dropletsRef.current;
        for (let i = list.length - 1; i >= 0; i--) {
          const d = list[i];
          const t = (now - d.bornAt) / d.life;
          if (t >= 1) {
            d.el.remove();
            list.splice(i, 1);
            continue;
          }
          // Crisp appear, slow melt elongation downward, gentle fade out over 2-3s
          const fadeIn = Math.min(1, t / 0.08);
          const fadeOut = 1 - Math.pow(Math.max(0, (t - 0.35) / 0.65), 1.6);
          const opacity = fadeIn * fadeOut;
          const stretchY = 1 + t * 0.42;
          const yOff = d.driftY * Math.pow(t, 1.35);
          d.el.style.opacity = opacity.toFixed(3);
          d.el.style.transform = `translate3d(0, ${yOff.toFixed(1)}px, 0) scale(${d.scale.toFixed(3)}, ${(
            d.scale * stretchY
          ).toFixed(3)})`;
        }
        if (list.length > 0) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = 0;
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    };

    useImperativeHandle(
      ref,
      () => ({
        pushSplash: (kind: GoggleSplashKind, intensity = 0.8) => {
          if (!visible || inVr) return;
          const host = dropletLayerRef.current;
          if (!host) return;

          const count =
            kind === 'near_miss'
              ? 11
              : kind === 'land'
                ? Math.max(4, Math.round(9 * intensity))
                : Math.max(2, Math.round(5 * intensity));

          const now = performance.now();
          // Keep pool bounded so performance never degrades
          while (dropletsRef.current.length + count > 48) {
            const oldest = dropletsRef.current.shift();
            oldest?.el.remove();
          }

          for (let i = 0; i < count; i++) {
            // Place droplets mostly around outer lens bands so center sightline stays crystal clear
            const side = Math.random() < 0.5 ? 'edge-x' : 'edge-y';
            let xPct: number;
            let yPct: number;
            if (side === 'edge-x') {
              const left = Math.random() < 0.5;
              xPct = left ? 2 + Math.random() * 24 : 74 + Math.random() * 24;
              yPct = 8 + Math.random() * 82;
            } else {
              const top = Math.random() < 0.55;
              xPct = 10 + Math.random() * 80;
              yPct = top ? 3 + Math.random() * 20 : 75 + Math.random() * 20;
            }

            const isSnowFleck = kind === 'near_miss' ? Math.random() < 0.55 : Math.random() < 0.4;
            const sizePx = isSnowFleck ? 5 + Math.random() * 14 : 6 + Math.random() * 16;

            const el = document.createElement('div');
            el.style.position = 'absolute';
            el.style.left = `${xPct.toFixed(1)}%`;
            el.style.top = `${yPct.toFixed(1)}%`;
            el.style.width = `${sizePx.toFixed(1)}px`;
            el.style.height = `${sizePx.toFixed(1)}px`;
            el.style.borderRadius = isSnowFleck
              ? `${38 + Math.random() * 20}% ${50 + Math.random() * 14}% ${42 + Math.random() * 22}% ${48 + Math.random() * 14}%`
              : '50%';
            el.style.pointerEvents = 'none';
            el.style.willChange = 'transform, opacity';

            if (isSnowFleck) {
              el.style.background =
                'radial-gradient(circle at 38% 35%, rgba(255,253,249,0.72) 0%, rgba(228,236,248,0.44) 55%, rgba(210,224,242,0) 100%)';
            } else {
              el.style.background =
                'radial-gradient(circle at 32% 30%, rgba(255,255,255,0.68) 0%, rgba(215,228,244,0.22) 48%, rgba(165,184,210,0.08) 76%, rgba(255,255,255,0) 100%)';
              el.style.boxShadow =
                'inset 0 1px 1.5px rgba(255,255,255,0.55), inset 0 -1px 2px rgba(70,86,112,0.22)';
            }
            el.style.opacity = '0';
            host.appendChild(el);

            dropletsRef.current.push({
              el,
              bornAt: now,
              life: 2100 + Math.random() * 1050, // melts & fades over ~2.1–3.15s
              startY: yPct,
              driftY: isSnowFleck ? 10 + Math.random() * 22 : 24 + Math.random() * 44,
              scale: 0.9 + Math.random() * 0.25,
            });
          }

          runLoop();
        },
        clear: () => {
          stopLoop();
          dropletsRef.current.forEach((d) => d.el.remove());
          dropletsRef.current = [];
        },
      }),
      [visible, inVr]
    );

    useEffect(() => {
      if (!visible || inVr) {
        stopLoop();
        dropletsRef.current.forEach((d) => d.el.remove());
        dropletsRef.current = [];
      }
      return () => {
        stopLoop();
        dropletsRef.current.forEach((d) => d.el.remove());
        dropletsRef.current = [];
      };
    }, [visible, inVr]);

    if (!visible || inVr) return null;

    return (
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
        data-testid="ski-goggles-overlay"
      >
        {/* Subtle curved inner lens tint & dark rubberized goggle rim vignette */}
        <div
          className="fixed inset-0"
          style={{
            background:
              'radial-gradient(ellipse 96% 86% at 50% 48%, rgba(255,244,230,0) 58%, rgba(18,22,34,0.22) 82%, rgba(10,12,20,0.68) 100%)',
          }}
        />

        {/* Delicate matte ski-goggle frame curvature along top/bottom/corner edges */}
        <div
          className="fixed inset-0"
          style={{
            boxShadow:
              'inset 0 0 0 2px rgba(255,245,230,0.06), inset 0 22px 46px rgba(10,12,18,0.44), inset 0 -18px 40px rgba(10,12,18,0.34)',
            borderRadius: 'clamp(28px, 6vw, 72px)',
          }}
        />

        {/* Subtle warm-amber / cool-sky polycarbonate lens specular sheen (upper arcs) */}
        <div
          className="fixed -left-[8%] -top-[18%] h-[42%] w-[56%] rotate-[-11deg] rounded-[50%]"
          style={{
            background:
              'linear-gradient(155deg, rgba(255,244,228,0.10) 0%, rgba(210,224,248,0.03) 45%, rgba(255,255,255,0) 72%)',
          }}
        />
        <div
          className="fixed -right-[6%] -top-[14%] h-[32%] w-[44%] rotate-[12deg] rounded-[50%]"
          style={{
            background:
              'linear-gradient(205deg, rgba(255,236,214,0.075) 0%, rgba(198,214,242,0.02) 48%, rgba(255,255,255,0) 72%)',
          }}
        />

        {/* Subtle top rim highlight lip */}
        <div
          className="fixed left-1/2 top-0 h-[14vh] w-[92vw] -translate-x-1/2"
          style={{
            borderTopLeftRadius: '50% 45%',
            borderTopRightRadius: '50% 45%',
            borderTop: '1px solid rgba(255,248,236,0.12)',
          }}
        />

        {/* Melting translucent frost droplets & powdery snow flecks layer */}
        <div ref={dropletLayerRef} className="fixed inset-0" />
      </div>
    );
  }
);

SkiGogglesOverlay.displayName = 'SkiGogglesOverlay';
