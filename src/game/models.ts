import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ProceduralTextureSet } from './textures';

export interface SharedMaterials {
  snowTerrain: THREE.MeshStandardMaterial;
  snowMonster: THREE.MeshStandardMaterial;
  snowSolid: THREE.MeshStandardMaterial;
  packedSnowChunk: THREE.MeshStandardMaterial;
  snowFractureOverlay: THREE.MeshBasicMaterial;
  branchMuted: THREE.MeshStandardMaterial;
  metalEdge: THREE.MeshStandardMaterial;
  bindingDark: THREE.MeshStandardMaterial;
  bindingAccent: THREE.MeshStandardMaterial;
  gripRubber: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  heartwood: THREE.MeshStandardMaterial;
  markerAccent: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export interface SnowMonsterVariant {
  snowGeo: THREE.BufferGeometry;
  branchGeo: THREE.BufferGeometry;
}

/**
 * Adds subtle sun-facing isotropic micro-glitter snow crystal sparkles on matte upward snow surfaces.
 */
export function applySnowSparkleShader(
  material: THREE.MeshStandardMaterial,
  sunDir: THREE.Vector3,
  sparkleIntensity = 0.85
): void {
  const dir = sunDir.clone().normalize();
  material.userData.uSunDir = { value: dir };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = material.userData.uSunDir;
    shader.uniforms.uSparkleIntensity = { value: sparkleIntensity };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSparkleWorldPos;
        varying vec3 vSparkleWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 spWorldPos = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          spWorldPos = instanceMatrix * spWorldPos;
        #endif
        spWorldPos = modelMatrix * spWorldPos;
        vSparkleWorldPos = spWorldPos.xyz;
        vec3 spNormal = objectNormal;
        #ifdef USE_INSTANCING
          spNormal = mat3( instanceMatrix ) * spNormal;
        #endif
        vSparkleWorldNormal = normalize( mat3( modelMatrix ) * spNormal );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uSparkleIntensity;
        varying vec3 vSparkleWorldPos;
        varying vec3 vSparkleWorldNormal;

        float snowHash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        vec3 snowHash3(vec3 p) {
          return vec3(
            snowHash(p + vec3(1.7, 9.2, 3.1)),
            snowHash(p + vec3(8.3, 2.8, 5.7)),
            snowHash(p + vec3(5.1, 4.4, 2.3))
          );
        }`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 spViewDir = normalize(cameraPosition - vSparkleWorldPos);
          vec3 spSunDir = normalize(uSunDir);
          vec3 spN = normalize(vSparkleWorldNormal);
          float spDist = length(cameraPosition - vSparkleWorldPos);
          float spFade = smoothstep(68.0, 5.0, spDist);
          float spSunFacing = smoothstep(0.02, 0.42, dot(spN, spSunDir));
          float spUpMask = smoothstep(0.45, 0.85, spN.y);

          vec3 spHalf = normalize(spSunDir + spViewDir);

          // 3D isotropic pinpoint crystal dots (no square pixels or stretching)
          vec3 pA = vSparkleWorldPos * 36.0;
          vec3 cellA = floor(pA);
          vec3 fA = fract(pA) - 0.5;
          vec3 rndA = snowHash3(cellA);
          float dotMaskA = smoothstep(0.30, 0.04, length(fA - (rndA - 0.5) * 0.34));
          vec3 microNA = normalize(spN + (rndA - 0.5) * 1.15);
          float glintA = pow(max(dot(microNA, spHalf), 0.0), 76.0) * dotMaskA * step(0.68, rndA.x);

          vec3 pB = vSparkleWorldPos * 68.0 + 13.7;
          vec3 cellB = floor(pB);
          vec3 fB = fract(pB) - 0.5;
          vec3 rndB = snowHash3(cellB);
          float dotMaskB = smoothstep(0.32, 0.05, length(fB - (rndB - 0.5) * 0.30));
          vec3 microNB = normalize(spN + (rndB - 0.5) * 1.3);
          float glintB = pow(max(dot(microNB, spHalf), 0.0), 90.0) * dotMaskB * step(0.73, rndB.y);

          float totalGlint = (glintA * 1.9 + glintB * 2.4) * spFade * spSunFacing * spUpMask * uSparkleIntensity;
          vec3 glintColor = mix(vec3(1.0, 0.94, 0.84), vec3(0.86, 0.91, 1.0), rndA.z);
          outgoingLight += glintColor * totalGlint;
        }
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () => `snow-micro-glitter-v3-${sparkleIntensity.toFixed(2)}`;
}

/**
 * Soft fluffy snow shader for Zao snow-monster trees:
 * - Multi-scale 3D normal noise breaking up any clay/sphere smoothness
 * - Wrapped diffuse lift for airy, translucent powder look
 * - Warm peach subsurface rim light on the sun side
 * - Cool lavender-blue subsurface scatter tint in shadowed undersides
 * - Subtle pinpoint sun-facing snow crystal sparkles on upper crests
 */
export function applyFluffySnowShader(
  material: THREE.MeshStandardMaterial,
  sunDir: THREE.Vector3,
  sparkleIntensity = 0.4
): void {
  const dir = sunDir.clone().normalize();
  material.userData.uSunDir = { value: dir };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = material.userData.uSunDir;
    shader.uniforms.uSparkleIntensity = { value: sparkleIntensity };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFluffWorldPos;
        varying vec3 vFluffWorldNormal;
        varying float vFluffLocalY;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 flWorldPos = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          flWorldPos = instanceMatrix * flWorldPos;
        #endif
        flWorldPos = modelMatrix * flWorldPos;
        vFluffWorldPos = flWorldPos.xyz;
        vec3 flNormal = objectNormal;
        #ifdef USE_INSTANCING
          flNormal = mat3( instanceMatrix ) * flNormal;
        #endif
        vFluffWorldNormal = normalize( mat3( modelMatrix ) * flNormal );
        vFluffLocalY = transformed.y;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uSparkleIntensity;
        varying vec3 vFluffWorldPos;
        varying vec3 vFluffWorldNormal;
        varying float vFluffLocalY;

        float flHash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        vec3 flHash3(vec3 p) {
          return vec3(
            flHash(p + vec3(1.7, 9.2, 3.1)),
            flHash(p + vec3(8.3, 2.8, 5.7)),
            flHash(p + vec3(5.1, 4.4, 2.3))
          );
        }

        float flValueNoise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          vec3 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(
              mix(flHash(i + vec3(0.0, 0.0, 0.0)), flHash(i + vec3(1.0, 0.0, 0.0)), u.x),
              mix(flHash(i + vec3(0.0, 1.0, 0.0)), flHash(i + vec3(1.0, 1.0, 0.0)), u.x),
              u.y
            ),
            mix(
              mix(flHash(i + vec3(0.0, 0.0, 1.0)), flHash(i + vec3(1.0, 0.0, 1.0)), u.x),
              mix(flHash(i + vec3(0.0, 1.0, 1.0)), flHash(i + vec3(1.0, 1.0, 1.0)), u.x),
              u.y
            ),
            u.z
          );
        }`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 flViewDir = normalize(cameraPosition - vFluffWorldPos);
          vec3 flSunDir = normalize(uSunDir);
          vec3 flBaseN = normalize(vFluffWorldNormal);
          float flDist = length(cameraPosition - vFluffWorldPos);

          // Multi-scale procedural 3D normal noise for soft fluffy rime snow texture
          vec3 pMed = vFluffWorldPos * 1.45;
          vec3 pFine = vFluffWorldPos * 5.2;
          float eps = 0.08;
          float n0 = flValueNoise(pMed);
          vec3 gradMed = vec3(
            flValueNoise(pMed + vec3(eps, 0.0, 0.0)) - n0,
            flValueNoise(pMed + vec3(0.0, eps, 0.0)) - n0,
            flValueNoise(pMed + vec3(0.0, 0.0, eps)) - n0
          ) / eps;

          float nf0 = flValueNoise(pFine);
          vec3 gradFine = vec3(
            flValueNoise(pFine + vec3(eps, 0.0, 0.0)) - nf0,
            flValueNoise(pFine + vec3(0.0, eps, 0.0)) - nf0,
            flValueNoise(pFine + vec3(0.0, 0.0, eps)) - nf0
          ) / eps;

          float noiseFade = smoothstep(95.0, 12.0, flDist);
          vec3 nPerturb = (gradMed * 0.24 + gradFine * 0.095) * noiseFade;
          vec3 flN = normalize(flBaseN + nPerturb);

          float ndotl = dot(flN, flSunDir);
          // Soft wrapped light falloff so snow looks pillowy instead of hard clay spheres
          float wrapSun = clamp((ndotl + 0.58) / 1.58, 0.0, 1.0);
          float backWrap = clamp((dot(-flSunDir, flN) + 0.3) / 1.3, 0.0, 1.0);

          // Powdery fluffy sheen + warm peach subsurface rim light on sun-facing edges
          float ndotv = max(dot(flN, flViewDir), 0.0);
          float fresnel = pow(1.0 - ndotv, 2.0);
          float forwardTrans = pow(max(dot(flViewDir, -flSunDir), 0.0), 2.4);
          float sunSideMask = smoothstep(-0.28, 0.62, ndotl);
          float heightGlow = smoothstep(0.5, 11.0, vFluffLocalY);

          vec3 peachSSS = vec3(1.0, 0.78, 0.60);
          float rimAmount = (fresnel * (0.34 + 0.66 * sunSideMask) + forwardTrans * fresnel * 0.6) * (0.65 + 0.35 * heightGlow);
          // Soft velvety backlit powder lift along outer edges
          vec3 sssWarm = peachSSS * (rimAmount * 0.32 + wrapSun * (1.0 - ndotv) * 0.09);

          // Cool lavender-blue subsurface scatter softly filling shadowed undersides
          vec3 lavenderSSS = vec3(0.67, 0.74, 0.92);
          float underMask = smoothstep(0.38, -0.58, flN.y);
          float shadowMask = smoothstep(0.34, -0.42, ndotl);
          float coolFactor = clamp(underMask * 0.62 + shadowMask * 0.52, 0.0, 1.0);

          // Blend wrapped albedo + cool lavender underside bounce so dark creases disappear softly
          vec3 targetShadowTint = diffuseColor.rgb * lavenderSSS * 1.18;
          outgoingLight = mix(outgoingLight, targetShadowTint, coolFactor * 0.36);
          // Subtle soft lift from internal snow scattering (eliminates harsh dark terminator bands)
          outgoingLight += mix(lavenderSSS, vec3(0.98, 0.94, 0.90), wrapSun) * (0.085 + 0.065 * (1.0 - underMask));
          // Gently push subtle warm peach rim along sunlit silhouettes
          outgoingLight += sssWarm * smoothstep(140.0, 16.0, flDist);
          // Subtle micro-fluff variation from noise so silhouettes never feel flat
          outgoingLight *= (0.955 + (n0 - 0.5) * 0.09 + (nf0 - 0.5) * 0.045);

          // Tiny crisp sunlit diamond glints on upward fluffy crests
          float spFade = smoothstep(56.0, 5.0, flDist);
          float spSunFacing = smoothstep(0.05, 0.48, ndotl);
          float spUpMask = smoothstep(0.45, 0.85, flN.y);
          vec3 spHalf = normalize(flSunDir + flViewDir);
          vec3 pA = vFluffWorldPos * 38.0;
          vec3 fA = fract(pA) - 0.5;
          vec3 rndA = flHash3(floor(pA));
          float dotMaskA = smoothstep(0.30, 0.05, length(fA - (rndA - 0.5) * 0.32));
          vec3 microNA = normalize(flN + (rndA - 0.5) * 1.15);
          float glintA = pow(max(dot(microNA, spHalf), 0.0), 78.0) * dotMaskA * step(0.7, rndA.x);
          outgoingLight += mix(vec3(1.0, 0.92, 0.8), vec3(0.88, 0.92, 1.0), rndA.z) * glintA * 1.5 * spFade * spSunFacing * spUpMask * uSparkleIntensity;
        }
        #include <opaque_fragment>`
      );
  };
  material.customProgramCacheKey = () => `snow-monster-fluffy-sss-v1-${sparkleIntensity.toFixed(2)}`;
}

export function createSharedMaterials(
  textures: ProceduralTextureSet,
  sunDir: THREE.Vector3
): SharedMaterials {
  // Pure matte snow terrain material (0.82-0.94 roughness, zero glassy sheen)
  const snowTerrain = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.snowAlbedo,
    bumpMap: textures.snowBump,
    bumpScale: 0.14,
    roughnessMap: textures.snowRoughness,
    roughness: 0.90,
    metalness: 0.0,
    vertexColors: true,
  });
  applySnowSparkleShader(snowTerrain, sunDir, 0.92);

  // Heavy fluffy snow encrusting Zao snow monsters (custom bent canopy normals + fluffy SSS shader)
  const snowMonster = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    bumpMap: textures.snowBump,
    bumpScale: 0.16,
    roughnessMap: textures.snowRoughness,
    roughness: 0.95,
    metalness: 0.0,
    vertexColors: true,
  });
  applyFluffySnowShader(snowMonster, sunDir, 0.38);

  // Pure matte snow for mounds, drift boulders, and snow kicker ramps (no vertexColors required)
  const snowSolid = new THREE.MeshStandardMaterial({
    color: 0xf5f1eb,
    bumpMap: textures.snowBump,
    bumpScale: 0.12,
    roughnessMap: textures.snowRoughness,
    roughness: 0.92,
    metalness: 0.0,
  });
  applySnowSparkleShader(snowSolid, sunDir, 0.55);

  // Jagged matte-white packed snow chunks (avalanche & snowpack break bursts — NO blue ice)
  const packedSnowChunk = new THREE.MeshStandardMaterial({
    color: 0xf2f0ee,
    bumpMap: textures.snowBump,
    bumpScale: 0.16,
    roughness: 0.91,
    metalness: 0.0,
    flatShading: true,
  });

  // Faint periwinkle hairline snowpack fracture overlay
  const snowFractureOverlay = new THREE.MeshBasicMaterial({
    map: textures.snowFractureOverlay,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Desaturated muted olive-grey pine twigs peeking inside shaded undersides
  const branchMuted = new THREE.MeshStandardMaterial({
    color: 0x4f5443,
    roughness: 0.95,
    metalness: 0.0,
  });

  const metalEdge = new THREE.MeshStandardMaterial({
    color: 0xd4dce6,
    roughness: 0.28,
    metalness: 0.85,
  });

  const bindingDark = new THREE.MeshStandardMaterial({
    color: 0x222832,
    roughness: 0.62,
    metalness: 0.18,
  });

  const bindingAccent = new THREE.MeshStandardMaterial({
    color: 0xc85332,
    roughness: 0.46,
    metalness: 0.12,
  });

  const gripRubber = new THREE.MeshStandardMaterial({
    color: 0x1c2129,
    roughness: 0.9,
    metalness: 0.04,
  });

  const bark = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.0,
  });

  const heartwood = new THREE.MeshStandardMaterial({
    color: 0x7c6750,
    roughness: 0.9,
    metalness: 0.0,
  });

  const markerAccent = new THREE.MeshStandardMaterial({
    color: 0xc85c3a,
    roughness: 0.58,
    metalness: 0.05,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });

  return {
    snowTerrain,
    snowMonster,
    snowSolid,
    packedSnowChunk,
    snowFractureOverlay,
    branchMuted,
    metalEdge,
    bindingDark,
    bindingAccent,
    gripRubber,
    bark,
    heartwood,
    markerAccent,
    contactShadow,
    dispose: () => {
      snowTerrain.dispose();
      snowMonster.dispose();
      snowSolid.dispose();
      packedSnowChunk.dispose();
      snowFractureOverlay.dispose();
      branchMuted.dispose();
      metalEdge.dispose();
      bindingDark.dispose();
      bindingAccent.dispose();
      gripRubber.dispose();
      bark.dispose();
      heartwood.dispose();
      markerAccent.dispose();
      contactShadow.dispose();
    },
  };
}

/**
 * Helper to normalize any BufferGeometry into non-indexed with position/normal/uv/color for safe merging.
 */
function normalizeForMerge(raw: THREE.BufferGeometry, ensureColor = false): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (ensureColor && !g.attributes.color) {
    const count = g.attributes.position.count;
    const cols = new Float32Array(count * 3);
    cols.fill(1);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && !(ensureColor && key === 'color')) {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/**
 * Generates a ruffled, shaggy drooping snow-laden bough lobe with per-vertex AO
 * (warm cream upper outer crests, soft cool periwinkle shaded undersides & crevices).
 */
function makeSnowLobe(
  rx: number,
  ry: number,
  rz: number,
  x: number,
  y: number,
  z: number,
  seed: number,
  detailW = 10,
  detailH = 8,
  droop = 0.42,
  heightNorm = 0.5
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, detailW, detailH);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cTop = new THREE.Color(0xfdf8f1);
  const cMid = new THREE.Color(0xebeaf0);
  const cUnder = new THREE.Color(0xcbd3e5);
  const cCrevice = new THREE.Color(0xb8c2da);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);
    const origY = vy;

    // Multi-frequency shaggy rime-snow crust displacement (no smooth soap-bubble spheres)
    const n1 = Math.sin(vx * 3.4 + seed) * Math.cos(vy * 3.1 - seed * 0.7) * Math.sin(vz * 3.7 + seed * 1.1);
    const n2 = Math.cos(vx * 6.8 - vz * 5.9 + seed * 2.3) * 0.45;
    const n3 = Math.sin(vx * 11.2 + vy * 8.4 - vz * 9.5 + seed * 0.9) * 0.22;
    const bump = 1.0 + n1 * 0.24 + n2 * 0.14 + n3 * 0.08;

    // Ruffled drooping skirt edges mimicking snow draped over downward-angled pine boughs
    const ang = Math.atan2(vz, vx);
    const ruffle = vy < 0.15 ? 1.0 + Math.sin(ang * 5.0 + seed) * 0.18 + Math.cos(ang * 9.0 - seed) * 0.09 : 1.0;
    const sag = vy < 0.05 ? (0.05 - vy) * 0.34 * droop * ruffle : 0;
    const flare = vy < 0.18 ? 1.0 + (0.18 - vy) * 0.36 : 1.0;

    // Slight pinch at very top of lobe for organic frosted pinnacle peaks
    const pinch = vy > 0.35 ? 1.0 - (vy - 0.35) * 0.42 : 1.0;

    vx = vx * rx * bump * flare * ruffle * pinch;
    vy = (vy - sag) * ry * bump;
    vz = vz * rz * bump * flare * ruffle * pinch;

    pos.setXYZ(i, vx + x, vy + y, vz + z);

    // Rich vertical + underside AO baked cleanly into vertex colors
    const upT = THREE.MathUtils.clamp((origY + 0.85) / 1.75, 0, 1);
    const treeLift = 0.25 + heightNorm * 0.75;
    if (upT > 0.55) {
      tmp.copy(cMid).lerp(cTop, (upT - 0.55) / 0.45);
    } else if (upT > 0.22) {
      tmp.copy(cUnder).lerp(cMid, (upT - 0.22) / 0.33);
    } else {
      tmp.copy(cCrevice).lerp(cUnder, upT / 0.22);
    }
    // Gentle airy depth falloff so inner crevices stay soft & powdery, never dark clay seams
    tmp.multiplyScalar(0.91 + treeLift * 0.11);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return normalizeForMerge(geo, true);
}

/**
 * Builds 4 distinct organic Zao "snow monster" (juhyo) tree variations:
 * 85-95% buried in thick asymmetric bulbous matte-white snow lobes with only faint muted olive-grey
 * evergreen branch tufts recessed deeply into the lower shaded undersides.
 */
export function createSnowMonsterVariants(): SnowMonsterVariant[] {
  const variants: SnowMonsterVariant[] = [];

  const rand = (s: number) => {
    const v = Math.sin(s * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  const configs = [
    // Variant 0: Tall slender slightly leaning lumpy snow-monster tower (iconic left silhouette)
    { height: 15.2, baseR: 2.35, leanX: 0.72, leanZ: -0.25, spirePower: 0.58, rings: 9, seed: 11.3 },
    // Variant 1: Classic tall pointed snow-laden conifer spire (iconic right silhouette)
    { height: 17.6, baseR: 2.85, leanX: -0.32, leanZ: 0.18, spirePower: 0.88, rings: 10, seed: 27.9 },
    // Variant 2: Broad dense heavily encrusted double-shouldered snow monster
    { height: 13.4, baseR: 3.35, leanX: 0.22, leanZ: 0.28, spirePower: 0.72, rings: 8, seed: 43.7 },
    // Variant 3: Asymmetric sweeping wind-sculpted alpine juhyo spire
    { height: 16.0, baseR: 2.65, leanX: -0.68, leanZ: -0.22, spirePower: 0.82, rings: 9, seed: 61.1 },
  ];

  for (let vIdx = 0; vIdx < configs.length; vIdx++) {
    const cfg = configs[vIdx];
    const snowParts: THREE.BufferGeometry[] = [];
    const branchParts: THREE.BufferGeometry[] = [];

    // Ground-hugging flared snow skirt mounds so every tree sits deeply buried in the snowbank
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2 + rand(cfg.seed + s * 3.1) * 0.6;
      const dist = cfg.baseR * (0.4 + rand(cfg.seed + s * 7.3) * 0.36);
      snowParts.push(
        makeSnowLobe(
          cfg.baseR * 0.56,
          1.4 + rand(cfg.seed + s * 2.1) * 0.6,
          cfg.baseR * 0.52,
          Math.cos(ang) * dist,
          0.7,
          Math.sin(ang) * dist,
          cfg.seed + s * 13.7,
          9,
          7,
          0.45,
          0.08
        )
      );
    }

    // Main irregular stacked shaggy snow-draped conifer bough tiers + recessed olive-grey twigs
    for (let r = 0; r < cfg.rings; r++) {
      const t = r / (cfg.rings - 1); // 0 bottom .. 1 crown
      const y = 1.6 + t * (cfg.height - 2.5);
      const centerX = cfg.leanX * Math.pow(t, 1.35) + Math.sin(t * Math.PI * 2.1 + cfg.seed) * 0.28;
      const centerZ = cfg.leanZ * Math.pow(t, 1.35) + Math.cos(t * Math.PI * 1.7 + cfg.seed) * 0.22;

      const radiusAtH = cfg.baseR * Math.pow(1 - t * 0.85, cfg.spirePower);
      const lobeCount = t > 0.78 ? 2 : t > 0.5 ? 3 : 4;

      // Central cohesive mass preventing gaps
      snowParts.push(
        makeSnowLobe(
          radiusAtH * (0.76 + rand(cfg.seed + r * 5.1) * 0.22),
          1.35 + (1 - t) * 0.55,
          radiusAtH * (0.76 + rand(cfg.seed + r * 9.3) * 0.22),
          centerX,
          y,
          centerZ,
          cfg.seed + r * 17.3,
          9,
          7,
          0.35,
          t
        )
      );

      // Asymmetric ruffled drooping snow-encrusted boughs
      for (let k = 0; k < lobeCount; k++) {
        const ang =
          r * 2.15 + (k / lobeCount) * Math.PI * 2 + (rand(cfg.seed + r * 11 + k * 5) - 0.5) * 0.68;
        const reach = radiusAtH * (0.52 + rand(cfg.seed + r * 3.7 + k * 9.1) * 0.42);
        const lx = centerX + Math.cos(ang) * reach;
        const lz = centerZ + Math.sin(ang) * reach;
        const ly = y - 0.28 + (rand(cfg.seed + k * 13.3 + r) - 0.5) * 0.52;

        snowParts.push(
          makeSnowLobe(
            radiusAtH * (0.54 + rand(cfg.seed + k * 4.3 + r * 2) * 0.24),
            0.9 + (1 - t) * 0.52,
            radiusAtH * (0.48 + rand(cfg.seed + k * 8.1 + r * 3) * 0.24),
            lx,
            ly,
            lz,
            cfg.seed + r * 31.1 + k * 19.7,
            9,
            7,
            0.62,
            t
          )
        );

        // Subtle muted olive-grey evergreen needle tufts clearly peeking beneath snow lips
        if (t < 0.78 && rand(cfg.seed + r * 19 + k * 7) > 0.22) {
          const twig = new THREE.ConeGeometry(radiusAtH * 0.34, 1.15, 6);
          twig.rotateX(Math.PI * 0.86 + rand(cfg.seed + r + k) * 0.25);
          twig.rotateY(ang);
          twig.translate(
            lx * 0.88 + centerX * 0.12,
            ly - 0.52 - (1 - t) * 0.25,
            lz * 0.88 + centerZ * 0.12
          );
          branchParts.push(normalizeForMerge(twig));
        }
      }
    }

    // Irregular pointed ruffled snow crown spire
    const tipY = cfg.height - 0.35;
    const tipX = cfg.leanX + Math.sin(cfg.seed) * 0.22;
    const tipZ = cfg.leanZ + Math.cos(cfg.seed) * 0.16;
    snowParts.push(
      makeSnowLobe(
        vIdx === 0 ? 0.62 : 0.42,
        vIdx === 0 ? 1.45 : 1.85,
        vIdx === 0 ? 0.58 : 0.4,
        tipX,
        tipY,
        tipZ,
        cfg.seed + 99.7,
        8,
        6,
        0.22,
        1.0
      )
    );

    const snowGeo = mergeGeometries(snowParts, false);
    const branchGeo =
      branchParts.length > 0
        ? mergeGeometries(branchParts, false)
        : normalizeForMerge(new THREE.BoxGeometry(0.1, 0.1, 0.1));

    snowParts.forEach((g) => g.dispose());
    branchParts.forEach((g) => g.dispose());

    if (!snowGeo || !branchGeo) {
      throw new Error('Failed to merge snow monster geometries');
    }

    // Bend merged vertex normals strongly toward the tree's unified outward/upward canopy axis.
    // This eliminates harsh individual sphere/clay-ball shading seams so each tree reads as one lush fluffy snow mass.
    const pos = snowGeo.attributes.position;
    const norm = snowGeo.attributes.normal;
    const vN = new THREE.Vector3();
    const canopyN = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const tH = THREE.MathUtils.clamp(py / cfg.height, 0, 1);
      const spineX = cfg.leanX * Math.pow(tH, 1.35);
      const spineZ = cfg.leanZ * Math.pow(tH, 1.35);
      const spineY = py * 0.48;

      canopyN.set(px - spineX, (py - spineY) * 0.56 + 0.72, pz - spineZ);
      if (canopyN.lengthSq() > 1e-6) {
        canopyN.normalize();
      } else {
        canopyN.set(0, 1, 0);
      }

      vN.set(norm.getX(i), norm.getY(i), norm.getZ(i)).normalize();
      // Keep 26% local ruffled lobe shape, 74% unified fluffy canopy direction
      vN.lerp(canopyN, 0.74).normalize();
      norm.setXYZ(i, vN.x, vN.y, vN.z);
    }
    norm.needsUpdate = true;

    variants.push({ snowGeo, branchGeo });
  }

  return variants;
}

/**
 * Builds a detailed composite 3D ski (curved rockered tip, metallic edges, bindings, boot toe).
 * Ski points forward along -Z, centered near the boot/binding at origin.
 */
export function createSkiAssembly(
  textures: ProceduralTextureSet,
  materials: SharedMaterials
): THREE.Group {
  const group = new THREE.Group();

  const shape = new THREE.Shape();
  shape.moveTo(-0.72, 0.02);
  shape.quadraticCurveTo(-0.62, 0.0, -0.45, 0.0);
  shape.lineTo(0.88, 0.0);
  shape.quadraticCurveTo(1.18, 0.02, 1.38, 0.24);
  shape.lineTo(1.34, 0.268);
  shape.quadraticCurveTo(1.14, 0.055, 0.86, 0.032);
  shape.lineTo(-0.46, 0.032);
  shape.quadraticCurveTo(-0.62, 0.032, -0.71, 0.048);
  shape.closePath();

  const skiWidth = 0.135;
  const deckGeo = new THREE.ExtrudeGeometry(shape, {
    depth: skiWidth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 16,
  });
  deckGeo.translate(0, 0, -skiWidth / 2);
  deckGeo.rotateY(Math.PI / 2);

  const posAttr = deckGeo.attributes.position;
  const uvAttr = deckGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const pz = posAttr.getZ(i);
    const u = (px + skiWidth * 0.6) / (skiWidth * 1.2);
    const v = 1 - (pz + 1.42) / 2.2;
    uvAttr.setXY(i, u, v);
  }
  uvAttr.needsUpdate = true;

  const topMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.skiTopSheet,
    roughness: 0.34,
    metalness: 0.18,
  });
  const deckMesh = new THREE.Mesh(deckGeo, topMat);
  deckMesh.castShadow = true;
  group.add(deckMesh);

  const edgeGeo = new THREE.BoxGeometry(0.012, 0.012, 1.46);
  const edgeL = new THREE.Mesh(edgeGeo, materials.metalEdge);
  edgeL.position.set(-skiWidth / 2 - 0.006, 0.006, -0.2);
  const edgeR = new THREE.Mesh(edgeGeo, materials.metalEdge);
  edgeR.position.set(skiWidth / 2 + 0.006, 0.006, -0.2);
  group.add(edgeL, edgeR);

  const tipCap = new THREE.Mesh(
    new THREE.TorusGeometry(0.042, 0.01, 6, 12, Math.PI),
    materials.metalEdge
  );
  tipCap.rotation.x = -Math.PI * 0.28;
  tipCap.position.set(0, 0.242, -1.355);
  group.add(tipCap);

  const riser = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.022, 0.48),
    materials.bindingDark
  );
  riser.position.set(0, 0.044, -0.14);
  group.add(riser);

  const toeBlock = new THREE.Mesh(
    new THREE.BoxGeometry(0.088, 0.056, 0.115),
    materials.bindingDark
  );
  toeBlock.position.set(0, 0.072, -0.32);
  const toeWingL = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.032, 0.068),
    materials.metalEdge
  );
  toeWingL.position.set(-0.048, 0.068, -0.31);
  toeWingL.rotation.y = 0.25;
  const toeWingR = toeWingL.clone();
  toeWingR.position.x = 0.048;
  toeWingR.rotation.y = -0.25;
  const toeCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.056, 0.016, 0.052),
    materials.bindingAccent
  );
  toeCap.position.set(0, 0.104, -0.33);
  group.add(toeBlock, toeWingL, toeWingR, toeCap);

  const heelTower = new THREE.Mesh(
    new THREE.BoxGeometry(0.082, 0.095, 0.12),
    materials.bindingDark
  );
  heelTower.position.set(0, 0.09, 0.08);
  const heelLever = new THREE.Mesh(
    new THREE.BoxGeometry(0.064, 0.02, 0.095),
    materials.bindingAccent
  );
  heelLever.position.set(0, 0.11, 0.16);
  heelLever.rotation.x = -0.35;
  group.add(heelTower, heelLever);

  const bootSole = new THREE.Mesh(
    new THREE.BoxGeometry(0.112, 0.078, 0.29),
    new THREE.MeshStandardMaterial({
      color: 0x262f3b,
      roughness: 0.48,
      metalness: 0.12,
    })
  );
  bootSole.position.set(0, 0.096, -0.11);
  const bootBuckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.124, 0.014, 0.025),
    materials.metalEdge
  );
  bootBuckle.position.set(0, 0.118, -0.15);
  group.add(bootSole, bootBuckle);

  return group;
}

/**
 * Builds a composite 5-part alpine ski pole held in the skier's hand.
 */
export function createSkiPole(materials: SharedMaterials): THREE.Group {
  const group = new THREE.Group();

  const shaftGeo = new THREE.CylinderGeometry(0.011, 0.006, 1.24, 10);
  shaftGeo.rotateX(Math.PI / 2);
  const shaft = new THREE.Mesh(shaftGeo, materials.metalEdge);
  shaft.position.z = -0.62;
  group.add(shaft);

  const gripGeo = new THREE.CylinderGeometry(0.019, 0.016, 0.18, 10);
  gripGeo.rotateX(Math.PI / 2);
  const grip = new THREE.Mesh(gripGeo, materials.gripRubber);
  grip.position.z = -0.02;
  group.add(grip);

  const pommel = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 10, 8),
    materials.bindingAccent
  );
  pommel.position.z = 0.07;
  group.add(pommel);

  const strap = new THREE.Mesh(
    new THREE.TorusGeometry(0.042, 0.007, 6, 12),
    materials.bindingAccent
  );
  strap.position.set(0, -0.03, 0.03);
  strap.rotation.x = Math.PI / 3;
  group.add(strap);

  const basket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.046, 0.012, 10),
    materials.bindingDark
  );
  basket.rotation.x = Math.PI / 2;
  basket.position.z = -1.12;
  group.add(basket);

  return group;
}

/**
 * Builds a sculpted pure-snow drift boulder / hardpack mound obstacle (NO blue ice).
 */
export function createSnowDriftObstacle(
  materials: SharedMaterials,
  seed: number
): THREE.Group {
  const group = new THREE.Group();

  const mainGeo = new THREE.SphereGeometry(1.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const pos = mainGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      0.9 +
      0.2 * Math.sin(vx * 2.4 + seed) * Math.cos(vz * 2.0 - seed * 0.7) +
      0.08 * Math.sin(vy * 3.8 + seed);
    pos.setXYZ(i, vx * n * 1.15, Math.max(-0.18, vy * n * 0.95 - 0.1), vz * n * 1.08);
  }
  mainGeo.computeVertexNormals();

  const mainMesh = new THREE.Mesh(mainGeo, materials.snowSolid);
  mainMesh.position.y = 0.02;
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  group.add(mainMesh);

  // Subtle dark rock-tip peeking through wind-scoured leeward face for crisp silhouette readability
  const rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x5c5d63,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.position.set(0.48, 0.34, 0.18);
  rock.rotation.set(0.3, seed, -0.2);
  rock.scale.set(1.1, 0.75, 0.85);
  rock.castShadow = true;
  group.add(rock);

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.65, 16), materials.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  return group;
}

/**
 * Builds a fallen snow-dusted alpine pine log spanning horizontally across X.
 */
export function createFallenLog(
  materials: SharedMaterials,
  length: number
): THREE.Group {
  const group = new THREE.Group();

  // Slightly warmer weathered grey-brown alpine bark (avoids stark black silhouettes on snow)
  const softBarkMat = new THREE.MeshStandardMaterial({
    color: 0x766e64,
    bumpMap: materials.bark.bumpMap,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.0,
  });

  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.38, length, 10);
  trunkGeo.rotateZ(Math.PI / 2);
  const trunk = new THREE.Mesh(trunkGeo, softBarkMat);
  trunk.position.y = 0.2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const capGeo = new THREE.CircleGeometry(0.27, 10);
  const capL = new THREE.Mesh(capGeo, materials.heartwood);
  capL.rotation.y = -Math.PI / 2;
  capL.position.set(-length / 2 - 0.01, 0.2, 0);
  const capR = new THREE.Mesh(new THREE.CircleGeometry(0.37, 10), materials.heartwood);
  capR.rotation.y = Math.PI / 2;
  capR.position.set(length / 2 + 0.01, 0.2, 0);
  group.add(capL, capR);

  // Thick rounded fluffy snow drift blanketing the top & front edge of the log
  const snowGeo = new THREE.CylinderGeometry(0.32, 0.38, length * 1.04, 10);
  snowGeo.rotateZ(Math.PI / 2);
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf4f0ea,
    bumpMap: materials.snowTerrain.bumpMap,
    bumpScale: 0.1,
    roughness: 0.92,
    metalness: 0.0,
  });
  const snow = new THREE.Mesh(snowGeo, snowMat);
  snow.scale.set(1, 0.68, 1.24);
  snow.position.y = 0.44;
  snow.receiveShadow = true;
  group.add(snow);

  const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 0.65, 6), softBarkMat);
  branch.position.set(0.55, 0.48, 0.24);
  branch.rotation.set(0.65, 0, -0.3);
  group.add(branch);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(length + 0.6, 1.5),
    materials.contactShadow
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  return group;
}

/**
 * Builds a smooth groomed packed-snow kicker ramp with subtle weathered alpine marker poles.
 */
export function createSnowKickerRamp(
  materials: SharedMaterials,
  width: number,
  length: number,
  height: number
): THREE.Group {
  const group = new THREE.Group();

  const shape = new THREE.Shape();
  shape.moveTo(-length / 2, -0.15);
  shape.quadraticCurveTo(-length * 0.1, height * 0.16, length / 2, height);
  shape.lineTo(length / 2, -0.15);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.12,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);

  const mesh = new THREE.Mesh(geo, materials.snowSolid);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Subtle wooden bamboo alpine ski markers flanking the launch lip
  const poleGeo = new THREE.CylinderGeometry(0.028, 0.032, 1.55, 6);
  const flagGeo = new THREE.BoxGeometry(0.38, 0.24, 0.03);
  for (const side of [-1, 1]) {
    const px = side * (width / 2 + 0.28);
    const pole = new THREE.Mesh(poleGeo, materials.bark);
    pole.position.set(px, height + 0.45, -length / 2 + 0.24);
    pole.castShadow = true;
    const flag = new THREE.Mesh(flagGeo, materials.markerAccent);
    flag.position.set(px + side * 0.16, height + 1.05, -length / 2 + 0.24);
    group.add(pole, flag);
  }

  return group;
}

/**
 * Generates a soft wind-sculpted alpine snow mound geometry for instancing along berm transitions.
 */
export function createSnowMoundGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const windCurve = 1.0 + 0.18 * Math.sin(vz * 2.4 + vx * 1.1);
    const ridgeBoost = Math.max(0, 1.0 - Math.abs(vx) * 0.85) * 0.14 * vy;
    pos.setXYZ(
      i,
      vx * 1.45 * windCurve,
      Math.max(-0.18, vy * 0.65 + ridgeBoost - 0.1),
      vz * 2.15
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom GLSL golden-hour late-afternoon sky dome matching the reference photo:
 * - Pale cool lavender-blue zenith (#b2bed4)
 * - Soft hazy slate-purple distant cloud band (#8c8b9c) low-mid horizon
 * - Warm muted peach-gold glow (#f2d6b3) low near the treeline
 */
export function createSkyDome(sunDir: THREE.Vector3): THREE.Mesh {
  const geo = new THREE.SphereGeometry(520, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uZenithColor: { value: new THREE.Color(0x9eb0cf) },
      uMidSkyColor: { value: new THREE.Color(0xbcc6d8) },
      uHorizonHaze: { value: new THREE.Color(0xdad4df) },
      uPeachGlow: { value: new THREE.Color(0xf2d2a8) },
      uCloudSlate: { value: new THREE.Color(0x888799) },
      uLowerColor: { value: new THREE.Color(0xcbd3e3) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonHaze;
      uniform vec3 uPeachGlow;
      uniform vec3 uCloudSlate;
      uniform vec3 uLowerColor;
      varying vec3 vWorldDir;

      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
          mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        // Shift effective horizon downward so downhill slope views never hit a hard flat seam at h=0
        float h = d.y + 0.17;
        vec3 sky;

        vec3 base = mix(uHorizonHaze, uMidSkyColor, smoothstep(-0.08, 0.32, h));
        sky = mix(base, uZenithColor, smoothstep(0.26, 0.88, h));

        // Soft hazy low-altitude slate-purple cloud streak along mid-right horizon
        float az = atan(d.x, -d.z);
        float n1 = skyNoise(vec2(az * 2.5 + 1.2, h * 15.0));
        float n2 = skyNoise(vec2(az * 5.4 - 2.1, h * 28.0)) * 0.5;
        float cloudDensity = smoothstep(0.44, 0.90, n1 * 0.7 + n2 * 0.5);
        float cloudBand = smoothstep(0.02, 0.10, h) * smoothstep(0.32, 0.13, h);
        float rightBias = smoothstep(-0.35, 0.55, d.x);
        sky = mix(sky, uCloudSlate, cloudBand * cloudDensity * (0.28 + rightBias * 0.44));

        // Continuous warm muted peach-gold horizon band flowing seamlessly behind the distant trees
        float sunDot = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
        float peachBand = smoothstep(0.34, 0.0, h) * smoothstep(-0.36, -0.04, h) * (0.44 + 0.56 * pow(sunDot, 1.4));
        sky = mix(sky, uPeachGlow, peachBand * 0.82);

        // Gently blend far below horizon into soft cool lavender haze
        sky = mix(sky, uLowerColor, smoothstep(-0.14, -0.45, h));

        // Soft diffused late-afternoon golden sun veil
        float sunAmt = max(dot(d, uSunDir), 0.0);
        sky += uPeachGlow * pow(sunAmt, 6.5) * 0.25;
        sky += vec3(1.0, 0.95, 0.85) * smoothstep(0.992, 0.999, sunAmt) * 0.45;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

export interface PersonalBestGateHandle {
  group: THREE.Group;
  distanceMeters: number;
  halfWidth: number;
  setPoleGroundY: (leftWorldY: number, rightWorldY: number) => void;
  updateFlutter: (time: number) => void;
  dispose: () => void;
}

/**
 * Builds a realistic alpine slalom marker gate planted across the trail at the player's
 * personal best distance: bamboo poles, fluttering bright crimson pennants, and a crisp
 * floating world-space CanvasTexture label reading "BEST: XXXm".
 */
export function createPersonalBestGate(
  distanceMeters: number,
  materials: SharedMaterials
): PersonalBestGateHandle {
  const group = new THREE.Group();
  const halfWidth = 4.4;

  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0xb89660,
    roughness: 0.72,
    metalness: 0.04,
  });
  const nodeMat = new THREE.MeshStandardMaterial({
    color: 0x6f5732,
    roughness: 0.85,
    metalness: 0.0,
  });
  const crimsonFlagMat = new THREE.MeshStandardMaterial({
    color: 0xc92a32,
    roughness: 0.86,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // Tapered bamboo pole assembly with subtle joint rings + snow mound base collar
  const makePoleAssembly = (side: -1 | 1) => {
    const holder = new THREE.Group();
    const poleH = 3.85;
    const poleGeo = new THREE.CylinderGeometry(0.036, 0.052, poleH, 8);
    poleGeo.translate(0, poleH * 0.5 - 0.15, 0);
    const pole = new THREE.Mesh(poleGeo, bambooMat);
    pole.castShadow = true;
    holder.add(pole);

    // Subtle bamboo joint nodes
    const nodeGeo = new THREE.TorusGeometry(0.045, 0.009, 5, 8);
    nodeGeo.rotateX(Math.PI / 2);
    for (const ny of [0.75, 1.55, 2.35, 3.15]) {
      const node = new THREE.Mesh(nodeGeo, nodeMat);
      node.position.y = ny;
      holder.add(node);
    }

    // Small snow collar anchored around pole base
    const collarGeo = new THREE.SphereGeometry(0.32, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const collar = new THREE.Mesh(collarGeo, materials.snowSolid);
    collar.scale.set(1.2, 0.55, 1.2);
    collar.position.y = -0.05;
    holder.add(collar);

    // Subdivided fluttering crimson pennant pointing inward/windward
    const flagW = 1.65;
    const flagH = 0.72;
    const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 10, 4);
    const fPos = flagGeo.attributes.position;
    // Taper into classic triangular alpine pennant tip along +X
    for (let i = 0; i < fPos.count; i++) {
      const x = fPos.getX(i) + flagW * 0.5; // 0 at pole .. flagW at tip
      const t = x / flagW;
      const y = fPos.getY(i) * (1 - t * 0.76);
      fPos.setXYZ(i, x, y, 0);
    }
    flagGeo.computeVertexNormals();
    const flag = new THREE.Mesh(flagGeo, crimsonFlagMat);
    flag.position.set(0.03, poleH - 0.52, 0);
    // Point left pole pennant right (+X), right pole pennant left (-X) or both wind-blown right
    flag.rotation.y = side === -1 ? 0.12 : Math.PI - 0.12;
    flag.castShadow = true;
    holder.add(flag);

    // Top crimson finial knob
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), crimsonFlagMat);
    cap.position.y = poleH - 0.12;
    holder.add(cap);

    holder.position.x = side * halfWidth;
    group.add(holder);
    return { holder, flagGeo, flagBase: new Float32Array(fPos.array as Float32Array) };
  };

  const leftPole = makePoleAssembly(-1);
  const rightPole = makePoleAssembly(1);

  // Crisp floating world-space CanvasTexture label ("BEST: XXXm")
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 512;
  labelCanvas.height = 128;
  const ctx = labelCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);

  // Sleek translucent frosted dark slate pill with crimson hairline border
  const r = 20;
  const x = 18;
  const y = 18;
  const w = 476;
  const h = 92;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(26, 30, 44, 0.84)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(209, 52, 60, 0.92)';
  ctx.stroke();

  ctx.fillStyle = '#fdfaf6';
  ctx.font = '700 48px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`BEST: ${Math.round(distanceMeters)}m`, 256, 65);

  const labelTex = new THREE.CanvasTexture(labelCanvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  labelTex.needsUpdate = true;

  const spriteMat = new THREE.SpriteMaterial({
    map: labelTex,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.scale.set(5.4, 1.35, 1);
  labelSprite.position.set(0, 4.9, 0);
  group.add(labelSprite);

  return {
    group,
    distanceMeters,
    halfWidth,
    setPoleGroundY: (leftWorldY: number, rightWorldY: number) => {
      leftPole.holder.position.y = leftWorldY;
      rightPole.holder.position.y = rightWorldY;
      labelSprite.position.y = Math.max(leftWorldY, rightWorldY) + 4.85;
    },
    updateFlutter: (time: number) => {
      for (const p of [leftPole, rightPole]) {
        const attr = p.flagGeo.attributes.position;
        const base = p.flagBase;
        for (let i = 0; i < attr.count; i++) {
          const bx = base[i * 3];
          const by = base[i * 3 + 1];
          const t = Math.max(0, bx / 1.65);
          const wave =
            Math.sin(bx * 4.2 - time * 9.5) * 0.14 * t +
            Math.sin(bx * 8.6 - time * 15.2 + by * 2.5) * 0.045 * t;
          attr.setZ(i, wave);
        }
        attr.needsUpdate = true;
      }
    },
    dispose: () => {
      bambooMat.dispose();
      nodeMat.dispose();
      crimsonFlagMat.dispose();
      labelTex.dispose();
      spriteMat.dispose();
      leftPole.flagGeo.dispose();
      rightPole.flagGeo.dispose();
    },
  };
}

/**
 * Builds a dynamic tall snow-laden pine pivoted at its stump base so it smoothly topples sideways
 * across the trail. Uses matching matte bark and pure matte snow materials (zero ice/gloss).
 * - 'high': rests atop a sculpted snowbank leaving a clear ~1.35m ski-through gap beneath the trunk.
 * - 'low': rests low (~0.60m) across the snow run to carve around or cleanly jump over.
 */
export function createFallingSnowTree(
  variant: 'high' | 'low',
  side: -1 | 1,
  spanWidth: number,
  materials: SharedMaterials
): { root: THREE.Group; pivot: THREE.Group } {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  // Stump pivot elevation so after rotating ~90 deg sideways the trunk underside clears snow cleanly
  const trunkRadius = variant === 'high' ? 0.34 : 0.28;
  const pivotBaseY = variant === 'high' ? 1.35 + trunkRadius : 0.28;
  pivot.position.y = pivotBaseY;

  const softBarkMat = new THREE.MeshStandardMaterial({
    color: 0x6f665c,
    bumpMap: materials.bark.bumpMap,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.0,
  });
  const matteSnowCapMat = new THREE.MeshStandardMaterial({
    color: 0xf4f0ea,
    bumpMap: materials.snowTerrain.bumpMap,
    bumpScale: 0.12,
    roughness: 0.92,
    metalness: 0.0,
  });

  // Sculpted snowbank support mound under outer edge stump so high trunks look naturally propped up
  if (variant === 'high') {
    const bankGeo = new THREE.SphereGeometry(1.9, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const bank = new THREE.Mesh(bankGeo, materials.snowSolid);
    bank.scale.set(1.25, 0.92, 1.05);
    bank.position.set(0, -0.1, 0);
    bank.receiveShadow = true;
    bank.castShadow = true;
    root.add(bank);
  }

  // Ground stump anchor
  const stumpGeo = new THREE.CylinderGeometry(trunkRadius * 0.95, trunkRadius * 1.18, pivotBaseY + 0.3, 9);
  const stump = new THREE.Mesh(stumpGeo, softBarkMat);
  stump.position.y = (pivotBaseY - 0.1) * 0.5;
  stump.castShadow = true;
  root.add(stump);

  // Main trunk extending upward along +Y (rotates horizontally across trail around Z axis)
  const trunkLen = spanWidth + 1.2;
  const trunkGeo = new THREE.CylinderGeometry(trunkRadius * 0.62, trunkRadius, trunkLen, 10);
  trunkGeo.translate(0, trunkLen * 0.5, 0);
  const trunk = new THREE.Mesh(trunkGeo, softBarkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  pivot.add(trunk);

  // Thick fluffy matte snow blanket along the upper edge of the trunk (aligned toward sky after fall)
  const snowSideX = side; // when pivot rotates by side * (PI/2), local +side X points straight UP (+Y)
  const snowCapGeo = new THREE.CylinderGeometry(
    trunkRadius * 0.72,
    trunkRadius * 1.1,
    trunkLen * 0.98,
    9
  );
  snowCapGeo.translate(snowSideX * trunkRadius * 0.56, trunkLen * 0.49, 0);
  const snowCap = new THREE.Mesh(snowCapGeo, matteSnowCapMat);
  snowCap.receiveShadow = true;
  pivot.add(snowCap);

  // Heavy snow-monster bough clumps near outer end so it reads unambiguously as a pine tree
  for (let i = 0; i < 4; i++) {
    const t = 0.56 + i * 0.12;
    const lobeR = (1.15 - i * 0.18) * (variant === 'high' ? 0.92 : 0.72);
    const lobe = new THREE.Mesh(
      new THREE.DodecahedronGeometry(lobeR, 1),
      materials.snowSolid
    );
    lobe.scale.set(0.85, 1.15, 1.0);
    lobe.position.set(
      snowSideX * (0.28 + (i % 2) * 0.25),
      trunkLen * t,
      (i % 2 === 0 ? -1 : 1) * 0.45
    );
    lobe.castShadow = true;
    lobe.receiveShadow = true;
    pivot.add(lobe);

    // Subtle olive-grey branch undersides
    const twig = new THREE.Mesh(
      new THREE.ConeGeometry(lobeR * 0.45, 0.95, 6),
      materials.branchMuted
    );
    twig.position.set(-snowSideX * 0.22, trunkLen * t - 0.1, (i % 2 === 0 ? 1 : -1) * 0.3);
    twig.rotation.z = side * Math.PI * 0.65;
    pivot.add(twig);
  }

  // Soft stretched contact shadow stripe directly on the snow run for crisp depth/clearance reading
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(spanWidth, 1.25),
    materials.contactShadow
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(-side * spanWidth * 0.5, 0.04, 0);
  root.add(shadow);

  root.add(pivot);
  return { root, pivot };
}

/**
 * Builds a large jagged packed-snow boulder (~1.4m–2.0m wide) that tumbles downhill
 * faster than the avalanche wall. Pure matte snow with tiny embedded granite flecks.
 */
export function createAvalancheSnowBoulder(
  radius: number,
  materials: SharedMaterials,
  seed: number
): THREE.Group {
  const group = new THREE.Group();

  const geo = new THREE.DodecahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      0.86 +
      0.16 * Math.sin(vx * 3.1 + seed) * Math.cos(vy * 2.9 - seed * 0.7) +
      0.1 * Math.cos(vz * 4.2 + seed * 1.3);
    pos.setXYZ(i, vx * n, vy * n * 0.96, vz * n);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xeef1f5,
    bumpMap: materials.snowTerrain.bumpMap,
    bumpScale: 0.18,
    roughness: 0.92,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Subtle dark alpine rock crevices embedded deep in snow so rapid tumbling rotation reads unmistakably
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x5c5e66,
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });
  for (let i = 0; i < 4; i++) {
    const ang = seed + i * 1.65;
    const phi = 0.6 + (i % 3) * 0.65;
    const rPos = radius * 0.78;
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(radius * 0.24, 0),
      rockMat
    );
    rock.position.set(
      Math.cos(ang) * Math.sin(phi) * rPos,
      Math.cos(phi) * rPos,
      Math.sin(ang) * Math.sin(phi) * rPos
    );
    rock.rotation.set(ang, phi, seed);
    group.add(rock);
  }

  return group;
}

/**
 * Builds a realistic alpine slalom guide pole (red or vivid orange) planted in a soft matte snow collar
 * with a small reflective top band & fluttering pennant so trail curvature reads clearly even in whiteout gusts.
 */
export function createSlalomMarkerPole(
  colorVariant: 'red' | 'orange',
  side: -1 | 1,
  materials: SharedMaterials
): { group: THREE.Group; pennant: THREE.Mesh } {
  const group = new THREE.Group();
  const mainHex = colorVariant === 'red' ? 0xc82c2c : 0xdf6422;
  const emissiveHex = colorVariant === 'red' ? 0x3b0909 : 0x3a1806;

  const poleMat = new THREE.MeshStandardMaterial({
    color: mainHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.22,
    roughness: 0.56,
    metalness: 0.08,
  });
  const collarReflectMat = new THREE.MeshStandardMaterial({
    color: 0xf7f5f2,
    emissive: 0xd8cfc4,
    emissiveIntensity: 0.16,
    roughness: 0.45,
    metalness: 0.12,
  });
  const flagMat = new THREE.MeshStandardMaterial({
    color: mainHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.3,
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  // Soft snow collar anchored around base
  const snowCollar = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
    materials.snowSolid
  );
  snowCollar.scale.set(1.25, 0.5, 1.25);
  snowCollar.position.y = -0.04;
  group.add(snowCollar);

  const poleH = 2.45;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.036, poleH, 8),
    poleMat
  );
  pole.position.y = poleH * 0.5 - 0.12;
  pole.castShadow = true;
  group.add(pole);

  // Subtle crisp white reflective marker band near top for whiteout visibility
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.031, 0.22, 8),
    collarReflectMat
  );
  band.position.y = poleH - 0.42;
  group.add(band);

  // Small crisp alpine pennant pointing slightly inward toward the ski run
  const flagGeo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    0, 0.2, 0,
    0, -0.2, 0,
    0.72, 0.02, 0,
  ]);
  flagGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  flagGeo.computeVertexNormals();
  const pennant = new THREE.Mesh(flagGeo, flagMat);
  pennant.position.set(0.02, poleH - 0.3, 0);
  pennant.rotation.y = side === -1 ? 0.15 : Math.PI - 0.15;
  group.add(pennant);

  return { group, pennant };
}

/**
 * Builds a compact floating world-space CanvasTexture sign marking the risky forest shortcut entrance.
 */
export function createShortcutSign(materials: SharedMaterials): THREE.Group {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xb89660,
    roughness: 0.78,
    metalness: 0.02,
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 3.2, 8), poleMat);
  pole.position.y = 1.45;
  pole.castShadow = true;
  group.add(pole);

  const collar = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55),
    materials.snowSolid
  );
  collar.scale.set(1.2, 0.55, 1.2);
  collar.position.y = -0.05;
  group.add(collar);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(28, 32, 46, 0.88)';
  ctx.strokeStyle = 'rgba(223, 100, 34, 0.95)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(14, 18, 484, 92, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fdfaf6';
  ctx.font = '700 40px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SHORTCUT · STEEP', 256, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      fog: false,
    })
  );
  sprite.scale.set(3.9, 0.98, 1);
  sprite.position.set(0, 3.65, 0);
  group.add(sprite);

  return group;
}

/**
 * Builds a low snow-covered alpine granite rock hazard seated solidly in the snow.
 * Uses matte slate stone and soft matte snow cap (zero glossy ice).
 */
export function createSnowCoveredRock(
  materials: SharedMaterials,
  seed: number
): THREE.Group {
  const group = new THREE.Group();

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x525660,
    roughness: 0.94,
    metalness: 0.04,
  });

  const geo = new THREE.DodecahedronGeometry(0.95, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = 0.78 + 0.34 * Math.sin(vx * 2.9 + seed) * Math.cos(vz * 2.6 - seed * 0.7);
    // Slightly low wide profile so it reads clearly as a jagged alpine rock protruding through snow
    pos.setXYZ(i, vx * n * 1.18, Math.max(-0.32, vy * n * 0.76), vz * n * 0.95);
  }
  geo.computeVertexNormals();

  const rock = new THREE.Mesh(geo, rockMat);
  rock.position.y = 0.34;
  rock.castShadow = true;
  rock.receiveShadow = true;
  group.add(rock);

  // Matte powdery snow drift cap dusted across the upper facets
  const capGeo = new THREE.SphereGeometry(0.86, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const capPos = capGeo.attributes.position;
  for (let i = 0; i < capPos.count; i++) {
    const vx = capPos.getX(i);
    const vy = capPos.getY(i);
    const vz = capPos.getZ(i);
    const bump = 0.92 + 0.14 * Math.sin(vx * 3.8 + seed * 1.3) * Math.cos(vz * 3.2);
    capPos.setXYZ(i, vx * 1.12 * bump, vy * 0.55 * bump, vz * 0.92 * bump);
  }
  capGeo.computeVertexNormals();

  const cap = new THREE.Mesh(capGeo, materials.snowSolid);
  cap.position.y = 0.62;
  cap.receiveShadow = true;
  cap.castShadow = true;
  group.add(cap);

  return group;
}

export interface RescueFlareHandle {
  group: THREE.Group;
  halo: THREE.Sprite;
  tipMat: THREE.MeshStandardMaterial;
}

/**
 * Builds a realistic alpine red rescue flare seated in a small snow collar,
 * glowing warmly along the valley approach trail edges (1,800m–2,000m).
 */
export function createRescueFlare(
  materials: SharedMaterials,
  haloTexture: THREE.Texture
): RescueFlareHandle {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x8f201e,
    roughness: 0.58,
    metalness: 0.22,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xffd0b0,
    emissive: 0xff3b1f,
    emissiveIntensity: 3.1,
    roughness: 0.35,
  });

  // Soft snow collar anchoring flare upright in snowbank
  const collar = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
    materials.snowSolid
  );
  collar.scale.set(1.25, 0.52, 1.25);
  collar.position.y = -0.05;
  group.add(collar);

  const stick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.046, 0.92, 8),
    bodyMat
  );
  stick.position.y = 0.38;
  group.add(stick);

  const tip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.044, 0.16, 8),
    tipMat
  );
  tip.position.y = 0.88;
  group.add(tip);

  const haloMat = new THREE.SpriteMaterial({
    map: haloTexture,
    color: 0xff5a33,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 0.96, 0);
  halo.scale.set(2.35, 2.35, 1);
  group.add(halo);

  return { group, halo, tipMat };
}

export interface AlpineVillageHandle {
  group: THREE.Group;
  update: (time: number) => void;
  dispose: () => void;
}

/**
 * Helper to create a soft radial glow texture for warm amber windows, lanterns, and red rescue flares.
 */
export function createWarmGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,248,232,1)');
  g.addColorStop(0.28, 'rgba(255,176,102,0.72)');
  g.addColorStop(0.62, 'rgba(255,96,46,0.22)');
  g.addColorStop(1, 'rgba(255,60,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the photorealistic procedural Alpine Rescue Village & Safety Gate positioned at 2,000m:
 * - Tall reinforced stone & snow avalanche deflection barrier protecting the village flanks
 * - Heavy timber "SAFE ZONE" finish arch with fluttering pennants & warm amber lanterns
 * - Cozy timber A-frame ski lodges with snow-laden roofs & glowing warm-amber windows
 */
export function createAlpineRescueVillage(
  materials: SharedMaterials,
  groundAt: (worldX: number, worldZ: number) => number,
  centerZ: number,
  centerX: number,
  glowTexture: THREE.Texture
): AlpineVillageHandle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const timberDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x4b3828,
      bumpMap: materials.bark.bumpMap,
      bumpScale: 0.12,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  const timberWarmMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f4f36,
      bumpMap: materials.bark.bumpMap,
      bumpScale: 0.09,
      roughness: 0.86,
      metalness: 0.02,
    })
  );
  const stoneMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x636772,
      roughness: 0.95,
      metalness: 0.04,
      flatShading: true,
    })
  );
  const windowGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffe0aa,
      emissive: 0xffa642,
      emissiveIntensity: 1.9,
      roughness: 0.28,
      metalness: 0.05,
    })
  );
  const lanternGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffb34e,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    })
  );
  const pennantRedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc93b32,
      roughness: 0.82,
      side: THREE.DoubleSide,
    })
  );
  const pennantGoldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdfa24e,
      roughness: 0.78,
      side: THREE.DoubleSide,
    })
  );

  const archBaseY = groundAt(centerX, centerZ);
  const pennants: { mesh: THREE.Mesh; phase: number; baseRotY: number }[] = [];
  const lanternHalos: { sprite: THREE.Sprite; phase: number }[] = [];

  // 1. "SAFE ZONE" Heavy Timber Alpine Finish Arch (centered at centerX, centerZ)
  const archHalfW = 7.4;
  const archH = 6.2;

  for (const side of [-1, 1]) {
    const px = centerX + side * archHalfW;
    const py = groundAt(px, centerZ);

    const footing = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 1.8, 1.55)), stoneMat);
    footing.position.set(px, py + 0.55, centerZ);
    footing.castShadow = true;
    footing.receiveShadow = true;
    group.add(footing);

    const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, archH + 0.8, 0.68)), timberDarkMat);
    post.position.set(px, py + archH * 0.5 + 0.2, centerZ);
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);

    const brace = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 2.3, 0.32)), timberWarmMat);
    brace.position.set(px - side * 0.95, py + archH - 0.85, centerZ);
    brace.rotation.z = side * 0.68;
    group.add(brace);

    const lanternArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.12, 0.12)), stoneMat);
    lanternArm.position.set(px - side * 0.62, py + 4.05, centerZ + 0.35);
    const lanternGlass = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.42, 0.28)), lanternGlowMat);
    lanternGlass.position.set(px - side * 0.86, py + 3.74, centerZ + 0.35);
    const halo = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: glowTexture,
          color: 0xffc272,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    halo.position.set(px - side * 0.86, py + 3.74, centerZ + 0.35);
    halo.scale.set(2.9, 2.9, 1);
    lanternHalos.push({ sprite: halo, phase: side * 1.4 });
    group.add(lanternArm, lanternGlass, halo);

    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(0.95, 1.05, 4)), materials.snowSolid);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(px, py + archH + 1.15, centerZ);
    group.add(cap);

    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.045, 2.2, 6)), timberWarmMat);
    pole.position.set(px, py + archH + 2.2, centerZ);
    const flagGeo = track(new THREE.PlaneGeometry(1.75, 0.68, 6, 2));
    const flag = new THREE.Mesh(flagGeo, side === -1 ? pennantRedMat : pennantGoldMat);
    flag.position.set(px + side * -0.88, py + archH + 2.95, centerZ);
    const baseRotY = side === -1 ? 0.08 : Math.PI - 0.08;
    flag.rotation.y = baseRotY;
    pennants.push({ mesh: flag, phase: side * 2.1, baseRotY });
    group.add(pole, flag);
  }

  const beam = new THREE.Mesh(track(new THREE.BoxGeometry(archHalfW * 2 + 2.1, 0.72, 0.78)), timberDarkMat);
  beam.position.set(centerX, archBaseY + archH + 0.25, centerZ);
  beam.castShadow = true;
  group.add(beam);

  const archSnowCap = new THREE.Mesh(
    track(new THREE.BoxGeometry(archHalfW * 2 + 2.5, 0.42, 1.25)),
    materials.snowSolid
  );
  archSnowCap.position.set(centerX, archBaseY + archH + 0.76, centerZ);
  archSnowCap.receiveShadow = true;
  group.add(archSnowCap);

  const signCanvas = document.createElement('canvas');
  signCanvas.width = 1024;
  signCanvas.height = 256;
  const sCtx = signCanvas.getContext('2d')!;
  sCtx.fillStyle = '#2d231d';
  sCtx.fillRect(0, 0, 1024, 256);
  sCtx.strokeStyle = '#dfa24e';
  sCtx.lineWidth = 14;
  sCtx.strokeRect(18, 18, 988, 220);
  sCtx.fillStyle = '#fdf8ef';
  sCtx.font = '800 92px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('SAFE ZONE', 512, 108);
  sCtx.fillStyle = '#f2c179';
  sCtx.font = '600 44px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  sCtx.fillText('ALPINE RESCUE VILLAGE · 2,000M', 512, 186);

  const signTex = track(new THREE.CanvasTexture(signCanvas));
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMat = track(
    new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.68,
      metalness: 0.05,
    })
  );
  const signBoard = new THREE.Mesh(track(new THREE.BoxGeometry(9.2, 2.05, 0.24)), signMat);
  signBoard.position.set(centerX, archBaseY + archH - 0.55, centerZ + 0.45);
  signBoard.castShadow = true;
  group.add(signBoard);

  for (let i = 0; i < 9; i++) {
    const t = (i / 8) * 2 - 1;
    const gx = centerX + t * (archHalfW - 1.4);
    const sag = (1 - t * t) * 0.42;
    const tri = new THREE.Mesh(
      track(new THREE.ConeGeometry(0.28, 0.56, 3)),
      i % 2 === 0 ? pennantRedMat : pennantGoldMat
    );
    tri.rotation.x = Math.PI;
    tri.position.set(gx, archBaseY + archH - 1.72 - sag, centerZ + 0.42);
    pennants.push({ mesh: tri, phase: i * 0.9, baseRotY: 0 });
    group.add(tri);
  }

  // 2. Tall Reinforced Stone & Snow Avalanche Deflection Barrier
  for (const side of [-1, 1]) {
    for (let s = 0; s < 5; s++) {
      const segZ = centerZ + 8.5 - s * 4.4;
      const segX = centerX + side * (8.6 + s * 4.2);
      const segY = groundAt(segX, segZ);

      const wallH = 5.4 - s * 0.35;
      const block = new THREE.Mesh(track(new THREE.BoxGeometry(6.4, wallH, 2.3)), stoneMat);
      block.position.set(segX, segY + wallH * 0.38, segZ);
      block.rotation.y = side * -0.58;
      block.castShadow = true;
      block.receiveShadow = true;
      group.add(block);

      const berm = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 2.2, 3.1)), materials.snowSolid);
      berm.position.set(segX, segY + wallH * 0.72, segZ + 0.35);
      berm.rotation.set(0.32, side * -0.58, 0);
      berm.receiveShadow = true;
      group.add(berm);
    }
  }

  const barrierBackZ = centerZ + 11.2;
  const barrierBackY = groundAt(centerX, barrierBackZ);
  const stopGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd0b0,
      emissive: 0xff4924,
      emissiveIntensity: 1.5,
      roughness: 0.45,
    })
  );
  for (const side of [-1, 1]) {
    const bx = centerX + side * 6.8;
    const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 8, 6)), stopGlowMat);
    beacon.position.set(bx, barrierBackY + 4.9, barrierBackZ - 1.8);
    group.add(beacon);
  }

  const plazaLight = new THREE.PointLight(0xffb45c, 2.6, 38, 1.4);
  plazaLight.position.set(centerX, archBaseY + 5.2, centerZ - 6.0);
  group.add(plazaLight);

  // 3. Warm Timber A-Frame Alpine Ski Lodges with Snow-Laden Roofs & Glowing Windows
  const buildAFrameLodge = (lx: number, lz: number, scale: number, yaw: number) => {
    const ly = groundAt(lx, lz);
    const lodge = new THREE.Group();
    lodge.position.set(lx, ly - 0.35, lz);
    lodge.rotation.y = yaw;
    lodge.scale.setScalar(scale);

    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(8.4, 2.2, 10.6)), stoneMat);
    plinth.position.y = 0.25;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    lodge.add(plinth);

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-4.1, 0);
    gableShape.lineTo(4.1, 0);
    gableShape.lineTo(0, 7.6);
    gableShape.closePath();

    const bodyGeo = track(
      new THREE.ExtrudeGeometry(gableShape, {
        depth: 9.8,
        bevelEnabled: false,
      })
    );
    bodyGeo.translate(0, 0, -4.9);
    const body = new THREE.Mesh(bodyGeo, timberDarkMat);
    body.position.y = 1.2;
    body.castShadow = true;
    body.receiveShadow = true;
    lodge.add(body);

    for (const side of [-1, 1]) {
      const roofSlope = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 9.2, 11.4)), timberWarmMat);
      roofSlope.position.set(side * 2.48, 4.95, 0);
      roofSlope.rotation.z = side * 0.49;
      roofSlope.castShadow = true;
      lodge.add(roofSlope);

      const snowBlanket = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 9.3, 11.6)), materials.snowSolid);
      snowBlanket.position.set(side * 2.86, 5.2, 0);
      snowBlanket.rotation.z = side * 0.49;
      snowBlanket.receiveShadow = true;
      lodge.add(snowBlanket);
    }

    const upperWin = new THREE.Mesh(track(new THREE.PlaneGeometry(2.6, 2.2)), windowGlowMat);
    upperWin.position.set(0, 4.8, 4.96);
    lodge.add(upperWin);

    for (const wx of [-1.8, 0, 1.8]) {
      const lowWin = new THREE.Mesh(track(new THREE.PlaneGeometry(1.15, 1.55)), windowGlowMat);
      lowWin.position.set(wx, 2.55, 4.96);
      lodge.add(lowWin);
    }
    const muntinV = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 2.25, 0.1)), timberDarkMat);
    muntinV.position.set(0, 4.8, 4.99);
    const muntinH = new THREE.Mesh(track(new THREE.BoxGeometry(2.65, 0.12, 0.1)), timberDarkMat);
    muntinH.position.set(0, 4.8, 4.99);
    lodge.add(muntinV, muntinH);

    const wHalo = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: glowTexture,
          color: 0xffaa4d,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );
    wHalo.position.set(0, 4.0, 5.5);
    wHalo.scale.set(7.5, 6.2, 1);
    lanternHalos.push({ sprite: wHalo, phase: lx * 0.2 });
    lodge.add(wHalo);

    const chimney = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 3.2, 1.1)), stoneMat);
    chimney.position.set(1.7, 7.6, -1.8);
    chimney.castShadow = true;
    const cCap = new THREE.Mesh(track(new THREE.BoxGeometry(1.35, 0.35, 1.35)), materials.snowSolid);
    cCap.position.set(1.7, 9.25, -1.8);
    lodge.add(chimney, cCap);

    const porch = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.32, 2.1)), timberWarmMat);
    porch.position.set(0, 1.32, 5.85);
    lodge.add(porch);

    group.add(lodge);
  };

  buildAFrameLodge(centerX - 15.5, centerZ - 16.5, 1.05, 0.42);
  buildAFrameLodge(centerX + 16.0, centerZ - 19.0, 1.12, -0.45);
  buildAFrameLodge(centerX - 19.0, centerZ - 36.5, 0.92, 0.28);
  buildAFrameLodge(centerX + 17.5, centerZ - 38.5, 1.0, -0.32);

  return {
    group,
    update: (time: number) => {
      for (let i = 0; i < pennants.length; i++) {
        const p = pennants[i];
        p.mesh.rotation.y = p.baseRotY + Math.sin(time * 5.2 + p.phase) * 0.16;
      }
      for (let i = 0; i < lanternHalos.length; i++) {
        const l = lanternHalos[i];
        const flicker = 0.9 + Math.sin(time * 6.5 + l.phase) * 0.08 + Math.sin(time * 13.1 + l.phase) * 0.04;
        l.sprite.material.opacity = Math.min(0.95, 0.62 * flicker);
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}





