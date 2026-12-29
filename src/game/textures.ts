import * as THREE from 'three';

export interface ProceduralTextureSet {
  snowAlbedo: THREE.CanvasTexture;
  snowBump: THREE.CanvasTexture;
  snowRoughness: THREE.CanvasTexture;
  snowFractureOverlay: THREE.CanvasTexture;
  skiTopSheet: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  mistSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const a = hash(x0, y0);
  const b = hash(x1, y0);
  const c = hash(x0, y1);
  const d = hash(x1, y1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(u * freq, v * freq, freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export function createProceduralTextures(maxAnisotropy = 4): ProceduralTextureSet {
  const configure = (tex: THREE.CanvasTexture, isColor: boolean, repeatX = 1, repeatY = 1) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  // 1. HIGH-RES 1024x1024 PURE MATTE POWDERY SNOW WITH GROOMED SKI & SNOWBOARD CARVING RUTS
  const snowSize = 1024;
  const [snowAlbC, snowAlbCtx] = makeCanvas(snowSize);
  const [snowBmpC, snowBmpCtx] = makeCanvas(snowSize);
  const [snowRghC, snowRghCtx] = makeCanvas(snowSize);

  const albImg = snowAlbCtx.createImageData(snowSize, snowSize);
  const bmpImg = snowBmpCtx.createImageData(snowSize, snowSize);
  const rghImg = snowRghCtx.createImageData(snowSize, snowSize);

  for (let y = 0; y < snowSize; y++) {
    const v = y / snowSize;
    for (let x = 0; x < snowSize; x++) {
      const u = x / snowSize;
      // Soft wind-sculpted ripples + corduroy micro-grain stretched gently downhill (along V)
      const drift = fbmTile(u, v, 4, 4);
      const fineRipple = fbmTile(u * 2.0, v * 1.0, 12, 3);
      const grain = hash(x * 0.73, y * 1.19);
      const subtleCorduroy = Math.sin(u * Math.PI * 2 * 96) * 0.04;
      const hVal = Math.max(0, Math.min(1, drift * 0.62 + fineRipple * 0.34 + subtleCorduroy));

      const idx = (y * snowSize + x) * 4;

      // Pure warm off-white snow (#f8f4ee) in crests, soft cool periwinkle (#cbd6ea) in troughs
      const r = Math.min(255, Math.round(212 + hVal * 38 + (grain - 0.5) * 10));
      const g = Math.min(255, Math.round(218 + hVal * 30 + (grain - 0.5) * 10));
      const b = Math.min(255, Math.round(230 + hVal * 16 + (grain - 0.5) * 8));

      albImg.data[idx] = r;
      albImg.data[idx + 1] = g;
      albImg.data[idx + 2] = b;
      albImg.data[idx + 3] = 255;

      const bumpV = Math.max(0, Math.min(255, Math.round(hVal * 212 + grain * 42)));
      bmpImg.data[idx] = bumpV;
      bmpImg.data[idx + 1] = bumpV;
      bmpImg.data[idx + 2] = bumpV;
      bmpImg.data[idx + 3] = 255;

      // High matte roughness (0.80 - 0.94 -> 204 - 240 in 0..255) — NO glassy/icy sheen
      const roughV = Math.max(204, Math.min(242, Math.round(208 + (1 - hVal) * 26 + grain * 8)));
      rghImg.data[idx] = roughV;
      rghImg.data[idx + 1] = roughV;
      rghImg.data[idx + 2] = roughV;
      rghImg.data[idx + 3] = 255;
    }
  }
  snowAlbCtx.putImageData(albImg, 0, 0);
  snowBmpCtx.putImageData(bmpImg, 0, 0);
  snowRghCtx.putImageData(rghImg, 0, 0);

  // Layer realistic parallel & sweeping curved ski / snowboard carving ruts seamlessly tiling along V
  const drawCarveTrack = (
    baseU: number,
    ampU: number,
    freq: number,
    phase: number,
    widthPx: number,
    isDualSki: boolean
  ) => {
    const drawSingle = (offsetX: number) => {
      // Soft periwinkle shaded depression on rut groove
      const drawStroke = (ctx: CanvasRenderingContext2D, color: string, lw: number, dx = 0) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const steps = 64;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const yy = t * snowSize;
          const wave =
            Math.sin(t * Math.PI * 2 * freq + phase) * ampU +
            Math.sin(t * Math.PI * 2 * (freq * 2) + phase * 0.6) * (ampU * 0.18);
          const xx = ((baseU + wave) * snowSize + offsetX + dx + snowSize * 2) % snowSize;
          if (i === 0) {
            ctx.moveTo(xx, yy);
          } else {
            const prevT = (i - 1) / steps;
            const prevWave =
              Math.sin(prevT * Math.PI * 2 * freq + phase) * ampU +
              Math.sin(prevT * Math.PI * 2 * (freq * 2) + phase * 0.6) * (ampU * 0.18);
            const prevX = ((baseU + prevWave) * snowSize + offsetX + dx + snowSize * 2) % snowSize;
            if (Math.abs(xx - prevX) < snowSize * 0.4) {
              ctx.lineTo(xx, yy);
            } else {
              ctx.moveTo(xx, yy);
            }
          }
        }
        ctx.stroke();
      };

      // Highlighted raised snow berm on sunlit edge + cool shadowed rut groove
      drawStroke(snowAlbCtx, 'rgba(255, 252, 246, 0.36)', widthPx * 1.45, -widthPx * 0.65);
      drawStroke(snowAlbCtx, 'rgba(176, 192, 218, 0.42)', widthPx, 0);
      drawStroke(snowBmpCtx, 'rgba(235, 235, 235, 0.42)', widthPx * 1.3, -widthPx * 0.65);
      drawStroke(snowBmpCtx, 'rgba(56, 56, 56, 0.56)', widthPx, 0);
      drawStroke(snowRghCtx, 'rgba(238, 238, 238, 0.35)', widthPx * 1.2, 0);
    };

    if (isDualSki) {
      drawSingle(-5.5);
      drawSingle(5.5);
    } else {
      // Wide single snowboard carve track
      drawSingle(0);
    }
  };

  // Sweep dozens of realistic overlapping carving tracks matching reference photo grooming
  for (let i = 0; i < 24; i++) {
    const baseU = hash(i * 3.7, 1.3);
    const ampU = 0.015 + hash(i * 5.3, 2.9) * 0.055;
    const freq = hash(i, 4.1) > 0.5 ? 1 : 2;
    const phase = hash(i * 7.1, 6.2) * Math.PI * 2;
    const isDual = hash(i * 9.3, 8.7) > 0.32;
    const width = isDual ? 2.4 + hash(i, 3.3) * 1.6 : 4.2 + hash(i, 5.1) * 2.8;
    drawCarveTrack(baseU, ampU, freq, phase, width, isDual);
  }

  // Fine straight snowcat grooming tracks lightly pressed into center
  for (let g = 0; g < 16; g++) {
    const gx = ((g + 0.5) / 16) * snowSize;
    snowAlbCtx.strokeStyle = 'rgba(182, 196, 218, 0.16)';
    snowAlbCtx.lineWidth = 2;
    snowAlbCtx.beginPath();
    snowAlbCtx.moveTo(gx, 0);
    snowAlbCtx.lineTo(gx, snowSize);
    snowAlbCtx.stroke();
    snowBmpCtx.strokeStyle = 'rgba(110, 110, 110, 0.25)';
    snowBmpCtx.lineWidth = 2;
    snowBmpCtx.beginPath();
    snowBmpCtx.moveTo(gx, 0);
    snowBmpCtx.lineTo(gx, snowSize);
    snowBmpCtx.stroke();
  }

  const snowAlbedo = configure(new THREE.CanvasTexture(snowAlbC), true, 1, 1);
  const snowBump = configure(new THREE.CanvasTexture(snowBmpC), false, 1, 1);
  const snowRoughness = configure(new THREE.CanvasTexture(snowRghC), false, 1, 1);

  // 2. Subtle Matte-White Snowpack Fracture Overlay (periwinkle shadow cracks, NO glowing blue ice)
  const [crackC, crackCtx] = makeCanvas(512);
  crackCtx.clearRect(0, 0, 512, 512);
  crackCtx.lineCap = 'round';
  crackCtx.lineJoin = 'round';
  for (let i = 0; i < 8; i++) {
    let cx = 256 + (hash(i, 1.1) - 0.5) * 120;
    let cy = 256 + (hash(i, 2.2) - 0.5) * 120;
    let ang = (i / 8) * Math.PI * 2 + (hash(i, 3.3) - 0.5) * 0.4;
    crackCtx.strokeStyle = 'rgba(140, 158, 188, 0.65)';
    crackCtx.lineWidth = 3.2;
    crackCtx.beginPath();
    crackCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      ang += (hash(i * 9 + s, s) - 0.5) * 0.7;
      cx += Math.cos(ang) * 26;
      cy += Math.sin(ang) * 26;
      crackCtx.lineTo(cx, cy);
    }
    crackCtx.stroke();
  }
  const snowFractureOverlay = new THREE.CanvasTexture(crackC);
  snowFractureOverlay.colorSpace = THREE.SRGBColorSpace;
  snowFractureOverlay.needsUpdate = true;

  // 3. Sleek Alpine Racing Ski Top Sheet (clean modern charcoal/slate with muted alpine rust-orange tip)
  const [skiC, skiCtx] = makeCanvas(512);
  const skiBg = skiCtx.createLinearGradient(0, 0, 0, 512);
  skiBg.addColorStop(0, '#c85332');
  skiBg.addColorStop(0.16, '#d96942');
  skiBg.addColorStop(0.22, '#242c38');
  skiBg.addColorStop(0.75, '#19202a');
  skiBg.addColorStop(1, '#2a3444');
  skiCtx.fillStyle = skiBg;
  skiCtx.fillRect(0, 0, 512, 512);

  skiCtx.fillStyle = 'rgba(235, 240, 248, 0.72)';
  skiCtx.fillRect(240, 0, 32, 512);
  skiCtx.fillStyle = 'rgba(180, 198, 224, 0.42)';
  for (let i = 0; i < 3; i++) {
    const yy = 165 + i * 80;
    skiCtx.beginPath();
    skiCtx.moveTo(60, yy + 22);
    skiCtx.lineTo(256, yy);
    skiCtx.lineTo(452, yy + 22);
    skiCtx.lineTo(452, yy + 32);
    skiCtx.lineTo(256, yy + 10);
    skiCtx.lineTo(60, yy + 32);
    skiCtx.closePath();
    skiCtx.fill();
  }
  const skiTopSheet = new THREE.CanvasTexture(skiC);
  skiTopSheet.colorSpace = THREE.SRGBColorSpace;
  skiTopSheet.anisotropy = Math.min(8, maxAnisotropy);
  skiTopSheet.needsUpdate = true;

  // 4. Weathered Alpine Pine Bark (desaturated dark olive-brown)
  const [barkC, barkCtx] = makeCanvas(256);
  const [barkBmpC, barkBmpCtx] = makeCanvas(256);
  barkCtx.fillStyle = '#3d3930';
  barkCtx.fillRect(0, 0, 256, 256);
  barkBmpCtx.fillStyle = '#808080';
  barkBmpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const bx = hash(i, 1.3) * 256;
    const bw = 4 + hash(i, 2.7) * 14;
    const shade = Math.round(38 + hash(i, 4.1) * 34);
    barkCtx.fillStyle = `rgb(${shade + 10}, ${shade + 6}, ${Math.round(shade * 0.85)})`;
    barkCtx.fillRect(bx, 0, bw, 256);
    const bs = Math.round(60 + hash(i, 6.3) * 140);
    barkBmpCtx.fillStyle = `rgb(${bs}, ${bs}, ${bs})`;
    barkBmpCtx.fillRect(bx, 0, bw, 256);
  }
  const barkAlbedo = configure(new THREE.CanvasTexture(barkC), true, 1, 1);
  const barkBump = configure(new THREE.CanvasTexture(barkBmpC), false, 1, 1);

  // 5. Soft Fluffy Billowing Snow-Dust Plume Sprite
  const [mistC, mistCtx] = makeCanvas(128);
  const mistGrad = mistCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  mistGrad.addColorStop(0, 'rgba(248, 246, 242, 0.94)');
  mistGrad.addColorStop(0.42, 'rgba(218, 224, 238, 0.56)');
  mistGrad.addColorStop(0.75, 'rgba(186, 198, 222, 0.22)');
  mistGrad.addColorStop(1, 'rgba(180, 192, 218, 0)');
  mistCtx.fillStyle = mistGrad;
  mistCtx.fillRect(0, 0, 128, 128);
  const mistSprite = new THREE.CanvasTexture(mistC);
  mistSprite.colorSpace = THREE.SRGBColorSpace;
  mistSprite.needsUpdate = true;

  // 6. Soft Periwinkle Contact Shadow Disc (no harsh black shadows in snow)
  const [shC, shCtx] = makeCanvas(128);
  const shGrad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(128, 144, 178, 0.42)');
  shGrad.addColorStop(0.55, 'rgba(148, 164, 196, 0.2)');
  shGrad.addColorStop(1, 'rgba(168, 182, 210, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shC);
  contactShadow.needsUpdate = true;

  return {
    snowAlbedo,
    snowBump,
    snowRoughness,
    snowFractureOverlay,
    skiTopSheet,
    barkAlbedo,
    barkBump,
    mistSprite,
    contactShadow,
    dispose: () => {
      snowAlbedo.dispose();
      snowBump.dispose();
      snowRoughness.dispose();
      snowFractureOverlay.dispose();
      skiTopSheet.dispose();
      barkAlbedo.dispose();
      barkBump.dispose();
      mistSprite.dispose();
      contactShadow.dispose();
    },
  };
}
