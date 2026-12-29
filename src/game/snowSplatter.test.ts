import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSnowSplatterClumps, stepSnowSplatterClumps } from './snowSplatter';

test('generateSnowSplatterClumps spawns 12 to 22 clumps scaled by intensity and speed', () => {
  const light = generateSnowSplatterClumps(0.25, 25);
  const heavy = generateSnowSplatterClumps(1.5, 100);

  assert.ok(light.length >= 12 && light.length <= 22, `expected 12..22, got ${light.length}`);
  assert.ok(heavy.length >= 12 && heavy.length <= 22, `expected 12..22, got ${heavy.length}`);
  assert.ok(heavy.length > light.length, `heavy (${heavy.length}) should exceed light (${light.length})`);

  for (const c of heavy) {
    assert.ok(c.life >= 2.8 && c.life <= 3.8, `life out of range: ${c.life}`);
    assert.ok(c.shearDuration >= 1.25 && c.shearDuration <= 1.55, `shear out of range: ${c.shearDuration}`);
    assert.ok(c.lobes.length >= 7, `expected organic lobe count >= 7, got ${c.lobes.length}`);
    assert.ok(c.specks.length >= 2, `expected spray specks >= 2, got ${c.specks.length}`);
    assert.ok(c.baseAlpha > 0 && c.baseAlpha <= 1, `alpha out of range: ${c.baseAlpha}`);
  }
});

test('generateSnowSplatterClumps biases heavier clumps toward bottom and outer edges', () => {
  let edgeOrBottom = 0;
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const clumps = generateSnowSplatterClumps(1, 70);
    for (const c of clumps) {
      total++;
      if (c.y >= 0.6 || c.x <= 0.26 || c.x >= 0.74) {
        edgeOrBottom++;
      }
      if (c.isCenterBlotch) {
        assert.ok(c.baseAlpha <= 0.5, 'center blotches must remain semi-translucent');
      }
    }
  }
  assert.ok(
    edgeOrBottom / total >= 0.7,
    `expected >=70% edge/bottom concentration, got ${(edgeOrBottom / total * 100).toFixed(1)}%`
  );
});

test('stepSnowSplatterClumps slides outward/downward faster at higher ski speeds during shear phase', () => {
  const base = generateSnowSplatterClumps(1, 60)[0];
  const slowClump = structuredClone(base);
  const fastClump = structuredClone(base);

  const slowX0 = slowClump.x;
  const slowY0 = slowClump.y;
  const fastX0 = fastClump.x;
  const fastY0 = fastClump.y;

  const slowActive = stepSnowSplatterClumps([slowClump], 0.2, 35);
  const fastActive = stepSnowSplatterClumps([fastClump], 0.2, 105);

  assert.equal(slowActive, true);
  assert.equal(fastActive, true);

  const slowDisp = Math.hypot(slowClump.x - slowX0, slowClump.y - slowY0);
  const fastDisp = Math.hypot(fastClump.x - fastX0, fastClump.y - fastY0);
  assert.ok(fastDisp > slowDisp, `expected faster displacement (${fastDisp}) > slow (${slowDisp})`);
  assert.ok(fastClump.y > fastY0, 'expected downward slide during shear phase');
  if (base.x < 0.5) {
    assert.ok(fastClump.x < fastX0, 'expected left-side clumps to slide left');
  } else {
    assert.ok(fastClump.x > fastX0, 'expected right-side clumps to slide right');
  }
});

test('stepSnowSplatterClumps clears stackable splatters completely within 3.8s and idles cleanly', () => {
  const empty: ReturnType<typeof generateSnowSplatterClumps> = [];
  assert.equal(stepSnowSplatterClumps(empty, 0.016, 60), false);

  const stacked = [
    ...generateSnowSplatterClumps(1, 60),
    ...generateSnowSplatterClumps(0.8, 75),
  ];
  const initialCount = stacked.length;
  assert.ok(initialCount >= 24 && initialCount <= 44);

  // Advance 4.0 seconds total at low ski speed (worst-case clear time)
  for (let i = 0; i < 80; i++) {
    stepSnowSplatterClumps(stacked, 0.05, 30);
  }
  assert.equal(stacked.length, 0, 'all clumps should melt and clear within ~3.8s');
  assert.equal(stepSnowSplatterClumps(stacked, 0.016, 60), false);
});
