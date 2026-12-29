/**
 * Pure simulation + 2D Canvas renderer for organic snow-splatter-on-goggles FX.
 * Shared identically by Desktop full-screen transparent canvas overlay and WebXR VR
 * camera-attached CanvasTexture plane. Zero per-frame work when inactive.
 */

export interface SnowClump {
  // Normalized screen-space center (0..1)
  x: number;
  y: number;
  vx: number;
  vy: number;
  // Base radius relative to canvas short side
  radius: number;
  // Seeded irregular lobe profile (polar radial multipliers)
  lobes: number[];
  // Tiny internal powdery spray specks (offsets in radius units)
  specks: { ox: number; oy: number; r: number; a: number }[];
  rotation: number;
  rotSpeed: number;
  baseAlpha: number;
  isCenterBlotch: boolean;
  isSpraySpeck: boolean;
  age: number; // seconds elapsed
  life: number; // 2.8..3.8s total clearing time
  shearDuration: number; // ~1.5s wind-shear slide phase before frost melt
  stretchX: number;
  stretchY: number;
  tintCool: number; // 0 = warm matte snow, 1 = slightly icy cool rim
}

export interface SnowSplatterFrameState {
  active: boolean;
  changed: boolean;
  count: number;
}

const MAX_ACTIVE_CLUMPS = 112;

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Pure clump generator for deterministic testing and identical Desktop/VR aesthetics.
 * Spawns 12..22 organic irregular snow clumps & frosty spray specks per mound hit,
 * heavily biased along the bottom and outer edges of the goggles with lighter center blotches.
 */
export function generateSnowSplatterClumps(
  intensity = 1,
  impactSpeedKmh = 60
): SnowClump[] {
  const clampedInt = Math.max(0.25, Math.min(1.5, intensity));
  const speedNorm = Math.max(0, Math.min(1, (impactSpeedKmh - 25) / 75));
  const count = Math.max(12, Math.min(22, Math.round(12 + (clampedInt * 0.65 + speedNorm * 0.35) * 10)));

  const out: SnowClump[] = [];
  for (let i = 0; i < count; i++) {
    const roll = Math.random();
    const isCenterBlotch = i >= count - Math.max(2, Math.round(count * 0.22)) && roll < 0.72;
    const isSpraySpeck = !isCenterBlotch && Math.random() < 0.3;

    let x: number;
    let y: number;
    if (isCenterBlotch) {
      // Lighter semi-translucent blotches nearer center — tense, never 100% blind
      x = randRange(0.26, 0.74);
      y = randRange(0.28, 0.68);
    } else if (roll < 0.54) {
      // Heavy concentration across bottom edge where powder erupts off ski tips
      x = randRange(0.03, 0.97);
      y = randRange(0.64, 0.99);
    } else if (roll < 0.77) {
      // Outer left goggle rim
      x = randRange(0.01, 0.25);
      y = randRange(0.14, 0.94);
    } else {
      // Outer right goggle rim
      x = randRange(0.75, 0.99);
      y = randRange(0.14, 0.94);
    }

    // Airflow shear pushes loose powder slightly downward and outward from nose center
    const outX = x < 0.5 ? -1 : 1;
    const centerDist = Math.abs(x - 0.5) * 2;
    const vx = outX * randRange(0.015, 0.055) * (0.4 + centerDist * 0.9);
    const vy = randRange(0.022, 0.072) * (isSpraySpeck ? 1.25 : 0.95);

    const radius = isSpraySpeck
      ? randRange(0.012, 0.028)
      : isCenterBlotch
        ? randRange(0.042, 0.076) * (0.85 + speedNorm * 0.3)
        : randRange(0.048, 0.118) * (0.85 + speedNorm * 0.32);

    const lobeCount = isSpraySpeck ? 7 : Math.floor(randRange(9, 13));
    const lobes: number[] = [];
    const phaseA = Math.random() * Math.PI * 2;
    const phaseB = Math.random() * Math.PI * 2;
    for (let k = 0; k < lobeCount; k++) {
      const ang = (k / lobeCount) * Math.PI * 2;
      const harmonic =
        Math.sin(ang * 2 + phaseA) * 0.16 +
        Math.cos(ang * 3 + phaseB) * 0.14 +
        randRange(-0.18, 0.22);
      lobes.push(Math.max(0.55, Math.min(1.42, 1 + harmonic)));
    }

    const speckCount = isSpraySpeck ? 2 : Math.floor(randRange(4, 9));
    const specks: { ox: number; oy: number; r: number; a: number }[] = [];
    for (let s = 0; s < speckCount; s++) {
      const sa = Math.random() * Math.PI * 2;
      const sd = randRange(0.55, 1.65);
      specks.push({
        ox: Math.cos(sa) * sd,
        oy: Math.sin(sa) * sd,
        r: randRange(0.08, 0.24),
        a: randRange(0.28, 0.72),
      });
    }

    out.push({
      x,
      y,
      vx,
      vy,
      radius,
      lobes,
      specks,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: randRange(-0.14, 0.14),
      baseAlpha: isCenterBlotch
        ? randRange(0.32, 0.5)
        : isSpraySpeck
          ? randRange(0.45, 0.75)
          : randRange(0.68, 0.9),
      isCenterBlotch,
      isSpraySpeck,
      age: 0,
      life: randRange(2.8, 3.8),
      shearDuration: randRange(1.25, 1.55),
      stretchX: randRange(0.86, 1.24),
      stretchY: randRange(0.82, 1.18),
      tintCool: Math.random(),
    });
  }

  return out;
}

/**
 * Pure two-phase step for a single list of snow clumps.
 * - Phase 1 (0..1.5s): Wind shear & slide downward/outward (slightly faster at high ski speed).
 * - Phase 2 (1.5..life): Frost melt & fade into translucent mist droplets smoothly down to 0%.
 */
export function stepSnowSplatterClumps(
  clumps: SnowClump[],
  dt: number,
  speedKmh = 60
): boolean {
  if (clumps.length === 0) return false;
  const speedScale = 1 + Math.max(0, Math.min(0.65, (speedKmh - 42) / 78));

  for (let i = clumps.length - 1; i >= 0; i--) {
    const c = clumps[i];
    c.age += dt * (c.age < c.shearDuration ? speedScale : 0.85 + speedScale * 0.15);
    if (c.age >= c.life) {
      clumps.splice(i, 1);
      continue;
    }

    if (c.age < c.shearDuration) {
      const p = c.age / c.shearDuration;
      // Strongest slide right after impact, tapering gracefully with airflow
      const easeVel = (1 - p * 0.55) * speedScale;
      c.x += c.vx * dt * easeVel;
      c.y += c.vy * dt * easeVel;
      c.rotation += c.rotSpeed * dt;
    } else {
      // Phase 2: slow viscous melt creep downward
      c.y += c.vy * dt * 0.24;
    }
  }
  return true;
}

/**
 * Traces a smooth organic irregular closed blob path around (0,0) with radius r.
 */
function traceOrganicBlob(ctx: CanvasRenderingContext2D, lobes: number[], r: number): void {
  const n = lobes.length;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rad = r * lobes[i];
    pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
  }
  ctx.beginPath();
  const last = pts[n - 1];
  const first = pts[0];
  ctx.moveTo((last.x + first.x) * 0.5, (last.y + first.y) * 0.5);
  for (let i = 0; i < n; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const mx = (curr.x + next.x) * 0.5;
    const my = (curr.y + next.y) * 0.5;
    ctx.quadraticCurveTo(curr.x, curr.y, mx, my);
  }
  ctx.closePath();
}

export class SnowSplatterSystem {
  public clumps: SnowClump[] = [];
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private dirtyClear = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  public addSplatter(intensity = 1, impactSpeedKmh = 60): void {
    const fresh = generateSnowSplatterClumps(intensity, impactSpeedKmh);
    this.clumps.push(...fresh);
    if (this.clumps.length > MAX_ACTIVE_CLUMPS) {
      this.clumps.splice(0, this.clumps.length - MAX_ACTIVE_CLUMPS);
    }
    this.dirtyClear = true;
    this.render();
  }

  public clear(): void {
    if (this.clumps.length === 0 && !this.dirtyClear) return;
    this.clumps.length = 0;
    this.dirtyClear = false;
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  public hasActive(): boolean {
    return this.clumps.length > 0 || this.dirtyClear;
  }

  public step(dt: number, speedKmh = 60): SnowSplatterFrameState {
    if (this.clumps.length === 0) {
      if (this.dirtyClear) {
        this.clear();
        return { active: false, changed: true, count: 0 };
      }
      return { active: false, changed: false, count: 0 };
    }

    stepSnowSplatterClumps(this.clumps, dt, speedKmh);
    this.render();

    if (this.clumps.length === 0) {
      this.dirtyClear = false;
    }

    return {
      active: this.clumps.length > 0,
      changed: true,
      count: this.clumps.length,
    };
  }

  public render(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (w <= 0 || h <= 0) return;

    ctx.clearRect(0, 0, w, h);
    if (this.clumps.length === 0) return;

    const shortSide = Math.min(w, h);

    for (let i = 0; i < this.clumps.length; i++) {
      const c = this.clumps[i];
      const cx = c.x * w;
      const cy = c.y * h;
      const baseR = c.radius * shortSide;

      // Compute two-phase opacity, melt thinning, and wind-shear streak elongation
      const inShear = c.age < c.shearDuration;
      const fadeIn = Math.min(1, c.age / 0.045);
      let alpha = c.baseAlpha * fadeIn;
      let meltT = 0;
      let shearStreak = 0;

      if (inShear) {
        const sp = c.age / c.shearDuration;
        shearStreak = Math.sin(sp * Math.PI * 0.5) * 0.34;
        alpha *= 1 - sp * 0.14;
      } else {
        meltT = Math.min(1, (c.age - c.shearDuration) / Math.max(0.2, c.life - c.shearDuration));
        shearStreak = 0.34 * (1 - meltT * 0.45);
        // Smooth frost melt curve down to crystal clear 0%
        alpha *= Math.pow(1 - meltT, 1.55);
      }

      if (alpha < 0.01) continue;

      const r = baseR * (1 - meltT * 0.24);
      const scaleX = c.stretchX * (1 + shearStreak * 0.22);
      const scaleY = c.stretchY * (1 + shearStreak * 0.85);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(c.rotation);
      ctx.scale(scaleX, scaleY);

      // Outer translucent icy/frost halo
      traceOrganicBlob(ctx, c.lobes, r * 1.18);
      const haloGrad = ctx.createRadialGradient(0, -r * 0.1, r * 0.08, 0, 0, r * 1.2);
      const edgeR = Math.round(218 + (1 - c.tintCool) * 14);
      const edgeG = Math.round(229 + (1 - c.tintCool) * 10);
      const edgeB = Math.round(244);
      haloGrad.addColorStop(0, `rgba(252, 250, 246, ${(alpha * (1 - meltT * 0.42)).toFixed(3)})`);
      haloGrad.addColorStop(0.55, `rgba(${edgeR}, ${edgeG}, ${edgeB}, ${(alpha * (0.62 - meltT * 0.22)).toFixed(3)})`);
      haloGrad.addColorStop(1, `rgba(${edgeR}, ${edgeG}, ${edgeB}, 0)`);
      ctx.fillStyle = haloGrad;
      ctx.fill();

      // Matte dense off-white powder core (thins into wet translucent frost during Phase 2)
      if (!c.isSpraySpeck && meltT < 0.88) {
        traceOrganicBlob(ctx, c.lobes, r * (0.76 - meltT * 0.16));
        const coreGrad = ctx.createRadialGradient(
          -r * 0.14,
          -r * 0.16,
          r * 0.04,
          0,
          r * 0.04,
          r * 0.78
        );
        const coreAlpha = alpha * (1 - meltT * 0.82) * (c.isCenterBlotch ? 0.62 : 0.92);
        coreGrad.addColorStop(0, `rgba(255, 253, 249, ${coreAlpha.toFixed(3)})`);
        coreGrad.addColorStop(0.68, `rgba(238, 241, 246, ${(coreAlpha * 0.58).toFixed(3)})`);
        coreGrad.addColorStop(1, 'rgba(222, 230, 242, 0)');
        ctx.fillStyle = coreGrad;
        ctx.fill();
      }

      // Delicate wet frost rim highlight during Phase 2 melt
      if (meltT > 0.18 && !c.isSpraySpeck) {
        const rimAlpha = Math.sin(meltT * Math.PI) * alpha * 0.42;
        if (rimAlpha > 0.015) {
          traceOrganicBlob(ctx, c.lobes, r * 0.92);
          ctx.strokeStyle = `rgba(255, 255, 255, ${rimAlpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, r * 0.045);
          ctx.stroke();
        }
      }

      // Surrounding irregular icy spray specks & powder crumbs
      for (let s = 0; s < c.specks.length; s++) {
        const sp = c.specks[s];
        const sx = sp.ox * r;
        const sy = sp.oy * r + shearStreak * r * 0.55;
        const sr = Math.max(1.2, sp.r * r);
        const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 1.45);
        const sa = alpha * sp.a;
        sg.addColorStop(0, `rgba(252, 250, 247, ${sa.toFixed(3)})`);
        sg.addColorStop(0.6, `rgba(220, 232, 246, ${(sa * 0.42).toFixed(3)})`);
        sg.addColorStop(1, 'rgba(220, 232, 246, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, sr * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }
}
