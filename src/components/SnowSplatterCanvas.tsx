import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { SnowSplatterSystem } from '../game/snowSplatter';

export interface SnowSplatterHandle {
  addSplatter: (intensity?: number, speedKmh?: number) => void;
  setSpeed: (speedKmh: number) => void;
  clear: () => void;
}

interface SnowSplatterCanvasProps {
  visible: boolean;
  inVr: boolean;
}

/**
 * Dedicated transparent full-screen HTML5 2D Canvas overlay for organic snow splatters on
 * Desktop ski goggles. Runs zero RAF ticks when no splatters are active so FPS stays locked.
 */
export const SnowSplatterCanvas = React.forwardRef<SnowSplatterHandle, SnowSplatterCanvasProps>(
  ({ visible, inVr }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const systemRef = useRef<SnowSplatterSystem | null>(null);
    const rafRef = useRef<number>(0);
    const lastTimeRef = useRef<number>(0);
    const speedRef = useRef<number>(60);

    const stopLoop = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      lastTimeRef.current = 0;
    };

    const ensureSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      // Cap backing buffer smoothly for silky FPS even on 4K/Retina displays
      const targetW = Math.min(1280, Math.max(320, window.innerWidth));
      const targetH = Math.min(720, Math.max(240, window.innerHeight));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    const runLoop = () => {
      if (rafRef.current) return;
      lastTimeRef.current = performance.now();
      const tick = (now: number) => {
        const sys = systemRef.current;
        if (!sys) {
          rafRef.current = 0;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeRef.current) / 1000));
        lastTimeRef.current = now;
        const res = sys.step(dt, speedRef.current);
        if (res.active) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = 0;
          lastTimeRef.current = 0;
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    };

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      ensureSize();
      systemRef.current = new SnowSplatterSystem(canvas);

      const onResize = () => {
        ensureSize();
        if (systemRef.current?.hasActive()) {
          systemRef.current.render();
        }
      };
      window.addEventListener('resize', onResize);
      return () => {
        stopLoop();
        window.removeEventListener('resize', onResize);
        systemRef.current?.clear();
        systemRef.current = null;
      };
    }, []);

    useEffect(() => {
      if (!visible || inVr) {
        stopLoop();
        systemRef.current?.clear();
      }
    }, [visible, inVr]);

    useImperativeHandle(
      ref,
      () => ({
        addSplatter: (intensity = 1, speedKmh = 60) => {
          if (!visible || inVr) return;
          ensureSize();
          speedRef.current = speedKmh;
          systemRef.current?.addSplatter(intensity, speedKmh);
          runLoop();
        },
        setSpeed: (speedKmh: number) => {
          speedRef.current = speedKmh;
        },
        clear: () => {
          stopLoop();
          systemRef.current?.clear();
        },
      }),
      [visible, inVr]
    );

    if (!visible || inVr) return null;

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-testid="snow-splatter-canvas"
        className="pointer-events-none fixed inset-0 h-full w-full"
      />
    );
  }
);

SnowSplatterCanvas.displayName = 'SnowSplatterCanvas';
