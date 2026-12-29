import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { GlacierAudioEngine } from './audio';
import {
  AlpineVillageHandle,
  createAlpineRescueVillage,
  createAvalancheSnowBoulder,
  createFallenLog,
  createFallingSnowTree,
  createPersonalBestGate,
  createRescueFlare,
  createSharedMaterials,
  createShortcutSign,
  createSkiAssembly,
  createSkiPole,
  createSkyDome,
  createSlalomMarkerPole,
  createSnowCoveredRock,
  createSnowDriftObstacle,
  createSnowKickerRamp,
  createSnowMonsterVariants,
  createSnowMoundGeometry,
  createWarmGlowTexture,
  PersonalBestGateHandle,
  RescueFlareHandle,
  SharedMaterials,
  SnowMonsterVariant,
} from './models';
import {
  createSimulation,
  getStatsSnapshot,
  getTerrainHeight,
  getTerrainSlopeOffset,
  getTrailCenterX,
  groundBaseY,
  handleTreeCollision,
  isWindScouredHardpack,
  resetSimulation,
  seededRand,
  SimulationState,
  stepSimulation,
  triggerNearMiss,
  triggerPolePush,
  triggerWipeoutTap,
} from './simulation';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { SnowSplatterSystem } from './snowSplatter';
import {
  computeCarveHoldSteer,
  detectMobileOrTouchDevice,
  getMobileCappedPixelRatio,
  resolveTouchControlsVisible,
} from './touchControls';
import {
  DifficultyPreset,
  GameMode,
  GamePhase,
  HudSnapshot,
  InputState,
  PlayMode,
  SIM_CONSTANTS,
  TouchControlsMode,
} from './types';

// Pre-allocated math helpers to avoid per-frame GC allocations
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _headEuler = new THREE.Euler(0, 0, 0, 'YXZ');

interface TreeInstanceData {
  variant: number;
  side: number; // -1 left, +1 right
  offsetFromTrail: number;
  z: number;
  scale: number;
  scaleY: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  slotIndex: number; // index inside variant's InstancedMesh
}

interface HorizonTreeData {
  variant: number;
  localX: number;
  localZ: number;
  scale: number;
  scaleY: number;
  rotY: number;
  slotIndex: number;
}

interface MoundInstanceData {
  side: number;
  offsetFromTrail: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
}

interface FractureDecal {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  boundId: number;
}

interface TumblingChunk {
  active: boolean;
  fromWave: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  scale: number;
  age: number;
  maxAge: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGoggleSplash?: (kind: 'near_miss' | 'land' | 'avalanche', intensity: number) => void;
  onSnowSplatter?: (intensity: number, speedKmh: number) => void;
  onSnowSplatterSpeed?: (speedKmh: number) => void;
  onClearSnowSplatter?: () => void;
}

const BEST_STORAGE_KEY = 'glacier_break_best_m';
const BEST_DIST_KEY = (d: DifficultyPreset) => `glacier_break_best_m_${d}`;
const BEST_TIME_KEY = (d: DifficultyPreset) => `glacier_break_best_time_${d}`;
const GAME_MODE_STORAGE_KEY = 'glacier_break_game_mode';
const DIFFICULTY_STORAGE_KEY = 'glacier_break_difficulty';
const GOGGLES_STORAGE_KEY = 'glacier_break_goggles';
const VOLUME_STORAGE_KEY = 'glacier_break_volume';
const SENSITIVITY_STORAGE_KEY = 'glacier_break_sensitivity';
const INVERT_Y_STORAGE_KEY = 'glacier_break_invert_y';
const TOUCH_CONTROLS_STORAGE_KEY = 'glacier_break_touch_controls';

// Continuous single-level terrain mesh parameters
const TERRAIN_WIDTH = 176;
const TERRAIN_LENGTH = 264;
const TERRAIN_SEGS_X = 88;
const TERRAIN_SEGS_Z = 104;
const TERRAIN_DZ = TERRAIN_LENGTH / TERRAIN_SEGS_Z;

export class GlacierGameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private playerRig: THREE.Group;
  private cameraHead: THREE.Group;
  private skisGroup: THREE.Group;
  private leftSki: THREE.Group;
  private rightSki: THREE.Group;
  private polesGroup: THREE.Group;
  private leftPole: THREE.Group;
  private rightPole: THREE.Group;
  private sunLight: THREE.DirectionalLight;
  private sunTarget: THREE.Object3D;
  private sunDir: THREE.Vector3;
  private skyDome: THREE.Mesh;

  private textures: ProceduralTextureSet;
  private materials: SharedMaterials;
  private audio: GlacierAudioEngine;
  private sim: SimulationState;

  // Seamless continuous undulating snow terrain
  private terrainMesh: THREE.Mesh;
  private terrainGeo: THREE.PlaneGeometry;
  private terrainAnchorZ = Number.NaN;

  // Dynamic gameplay entity pools
  private fractureDecals = new Map<number, FractureDecal>();
  private fractureGeo: THREE.PlaneGeometry;
  private obstacleMeshes = new Map<number, THREE.Group>();
  private rampMeshes = new Map<number, THREE.Group>();
  private fallingTreeMeshes = new Map<number, { root: THREE.Group; pivot: THREE.Group }>();
  private rollingBoulderMeshes = new Map<number, THREE.Group>();
  private forkMeshes = new Map<number, THREE.Group>();
  private slalomPairs: {
    z: number;
    left: { group: THREE.Group; pennant: THREE.Mesh };
    right: { group: THREE.Group; pennant: THREE.Mesh };
  }[] = [];
  private recordGate: PersonalBestGateHandle | null = null;
  private villageHandle: AlpineVillageHandle | null = null;
  private rescueFlares: RescueFlareHandle[] = [];
  private warmGlowTex: THREE.CanvasTexture | null = null;
  private passedTreeIds = new Set<number>();

  // Organic Zao "snow monster" trees (4 procedural variants x InstancedMesh)
  private monsterVariants: SnowMonsterVariant[] = [];
  private treeSnowMeshes: THREE.InstancedMesh[] = [];
  private treeBranchMeshes: THREE.InstancedMesh[] = [];
  private treeData: TreeInstanceData[] = [];
  private horizonTreeData: HorizonTreeData[] = [];
  private readonly treeCount = 196;
  private readonly horizonTreeCount = 54;

  // Instanced soft wind-sculpted snow mounds tucked into berms
  private moundData: MoundInstanceData[] = [];
  private moundMesh!: THREE.InstancedMesh;
  private readonly moundCount = 84;

  // Massive rolling white snow avalanche behind player
  private waveGroup: THREE.Group;
  private waveChunksMesh: THREE.InstancedMesh;
  private readonly waveChunkCount = 72;
  private chunks: TumblingChunk[] = [];
  private burstChunkCursor = 48;
  private waveMistPoints: THREE.Points;
  private waveMistPos: Float32Array;
  private waveMistVel: Float32Array;
  private readonly waveMistCount = 168;

  // Powdery snow spray particles
  private sprayPoints: THREE.Points;
  private sprayPos: Float32Array;
  private sprayVel: Float32Array;
  private sprayLife: Float32Array;
  private sprayCursor = 0;
  private readonly sprayCount = 160;

  // Subtle sunlit drifting snowflakes + dense whiteout crosswind gust sheet
  private snowPoints: THREE.Points;
  private snowPos: Float32Array;
  private readonly snowCount = 180;
  private gustSnowPoints: THREE.Points;
  private gustSnowPos: Float32Array;
  private readonly gustSnowCount = 260;
  private baseFogColor = new THREE.Color(0xdad4df);
  private whiteoutFogColor = new THREE.Color(0xebe4df);
  private workFogColor = new THREE.Color(0xdad4df);

  // Subtle high-speed wind streaks
  private windLines: THREE.LineSegments;
  private windLinePos: Float32Array;
  private windLineSpeed: Float32Array;
  private readonly windLineCount = 44;

  // Subtle cool periwinkle indented carving ski trails
  private trailMeshL: THREE.Mesh;
  private trailMeshR: THREE.Mesh;
  private trailPosL: Float32Array;
  private trailPosR: Float32Array;
  private readonly trailSegments = 34;
  private trailAccum = 0;

  // State & Input
  private mode: PlayMode = 'desktop';
  private selectedGameMode: GameMode = 'escape';
  private selectedDifficulty: DifficultyPreset = 'extreme';
  private bestDistances: Record<DifficultyPreset, number> = { chill: 0, extreme: 0 };
  private bestEscapeTimes: Record<DifficultyPreset, number> = { chill: 0, extreme: 0 };
  private victorySprayAccum = 0;
  private vrSupported = false;
  private inVr = false;
  private vrButtonEl: HTMLElement | null = null;
  private pointerLocked = false;
  private lookBehindHeld = false;
  private lookBehindToggle = false;
  private lookBehindAngle = 0;
  private freeYaw = 0;
  private freePitch = -0.11;
  private keys = new Set<string>();
  private jumpQueued = false;
  private touchActive = false;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchSteer = 0;
  private touchLeftHeld = false;
  private touchRightHeld = false;
  private touchTuckHeld = false;
  private touchLookBackHeld = false;
  private isMobileDevice = false;
  private touchControlsMode: TouchControlsMode = 'auto';
  private dragLooking = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private gogglesEnabled = true;
  private mouseSensitivity = 1.0;
  private invertLookY = false;
  private goggleAvalancheAccum = 0;
  private xrControllers: THREE.Group[] = [];
  private prevXrCtrlPos: (THREE.Vector3 | null)[] = [null, null];
  private vrStandingY = 1.65;
  private boulderTrailAccum = 0;

  // WebXR VR camera-attached organic snow splatter CanvasTexture plane (mirrors Desktop overlay)
  private vrSplatterCanvas: HTMLCanvasElement;
  private vrSplatterTex: THREE.CanvasTexture;
  private vrSplatterMesh: THREE.Mesh;
  private vrSplatterSystem: SnowSplatterSystem;

  // Loop & lifecycle
  private frameId = 0;
  private running = true;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private slopePitch = Math.atan(SIM_CONSTANTS.SLOPE_GRADE);
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    // 1. Detect software WebGL strictly from renderer string (affects rendering cost only)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Initialize WebGLRenderer with ACESFilmicToneMapping & WebXR enabled
    const renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    this.isMobileDevice = detectMobileOrTouchDevice();
    renderer.setPixelRatio(
      getMobileCappedPixelRatio(window.devicePixelRatio || 1, this.isMobileDevice, this.isSoftwareGl)
    );
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.xr.enabled = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    if (typeof navigator !== 'undefined' && 'xr' in navigator && navigator.xr) {
      navigator.xr
        .isSessionSupported('immersive-vr')
        .then((supported) => {
          this.vrSupported = supported;
          this.emitHud(true);
        })
        .catch(() => {
          this.vrSupported = false;
        });
    }

    renderer.xr.addEventListener('sessionstart', () => {
      document.exitPointerLock?.();
      this.inVr = true;
      this.mode = 'vr';
      this.freeYaw = 0;
      this.freePitch = 0;
      this.lookBehindToggle = false;
      this.lookBehindHeld = false;
      this.touchLeftHeld = false;
      this.touchRightHeld = false;
      this.touchTuckHeld = false;
      this.touchLookBackHeld = false;
      this.keys.clear();
      this.emitHud(true);
    });
    renderer.xr.addEventListener('sessionend', () => {
      this.inVr = false;
      this.touchLeftHeld = false;
      this.touchRightHeld = false;
      this.touchTuckHeld = false;
      this.touchLookBackHeld = false;
      this.emitHud(true);
    });

    // 3. Scene, Warm-Lavender Horizon Haze & Very Subtle Environment Fill (matte snow)
    const scene = new THREE.Scene();
    const hazeColor = 0xdad4df;
    scene.background = new THREE.Color(hazeColor);
    scene.fog = new THREE.FogExp2(hazeColor, 0.0085);
    this.scene = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.16;
    pmrem.dispose();

    // 4. Camera & First-Person playerRig
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(70, width / height, 0.08, 650);
    this.camera = camera;

    const playerRig = new THREE.Group();
    const cameraHead = new THREE.Group();
    cameraHead.position.set(0, SIM_CONSTANTS.EYE_HEIGHT, 0);
    cameraHead.add(camera);
    playerRig.add(cameraHead);
    scene.add(playerRig);
    this.playerRig = playerRig;
    this.cameraHead = cameraHead;

    // 4b. WebXR VR camera-attached snow-splatter CanvasTexture plane (hidden unless inVr && active)
    this.vrSplatterCanvas = document.createElement('canvas');
    this.vrSplatterCanvas.width = 512;
    this.vrSplatterCanvas.height = 288;
    this.vrSplatterSystem = new SnowSplatterSystem(this.vrSplatterCanvas);
    this.vrSplatterTex = new THREE.CanvasTexture(this.vrSplatterCanvas);
    this.vrSplatterTex.colorSpace = THREE.SRGBColorSpace;
    const vrSplatterMat = new THREE.MeshBasicMaterial({
      map: this.vrSplatterTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    const vrSplatterPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.68), vrSplatterMat);
    vrSplatterPlane.position.set(0, 0, -0.58);
    vrSplatterPlane.renderOrder = 999;
    vrSplatterPlane.visible = false;
    camera.add(vrSplatterPlane);
    this.vrSplatterMesh = vrSplatterPlane;

    // 5. Golden-Hour Lighting Rig (low warm raking sun casting long diagonal periwinkle shadows)
    this.sunDir = new THREE.Vector3(-0.72, 0.21, -0.66).normalize();

    const hemi = new THREE.HemisphereLight(0xc9d8ef, 0x8fa0ba, 1.05);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xffe3bc, 1.75);
    sunLight.position.copy(this.sunDir).multiplyScalar(92);
    sunLight.castShadow = !this.isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 210;
    const d = 44;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.045;
    const sunTarget = new THREE.Object3D();
    scene.add(sunTarget);
    sunLight.target = sunTarget;
    scene.add(sunLight);
    this.sunLight = sunLight;
    this.sunTarget = sunTarget;

    // Soft cool lavender bounce from opposite sky
    const coolFill = new THREE.DirectionalLight(0xb8c9e8, 0.38);
    coolFill.position.set(45, 22, 42);
    scene.add(coolFill);

    // 6. Golden-Hour Procedural Sky Dome
    this.skyDome = createSkyDome(this.sunDir);
    scene.add(this.skyDome);

    // 7. Procedural High-Res Snow Textures & Pure Matte Materials
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.materials = createSharedMaterials(this.textures, this.sunDir);
    this.audio = new GlacierAudioEngine();

    // 8. Visible First-Person 3D Skis & Ski Poles
    this.skisGroup = new THREE.Group();
    this.skisGroup.rotation.x = -this.slopePitch;
    this.leftSki = createSkiAssembly(this.textures, this.materials);
    this.leftSki.position.set(-0.18, 0.02, -0.18);
    this.rightSki = createSkiAssembly(this.textures, this.materials);
    this.rightSki.position.set(0.18, 0.02, -0.18);
    this.skisGroup.add(this.leftSki, this.rightSki);
    playerRig.add(this.skisGroup);

    this.polesGroup = new THREE.Group();
    this.leftPole = createSkiPole(this.materials);
    this.leftPole.position.set(-0.48, 1.18, -0.36);
    this.leftPole.rotation.set(-0.68, 0.24, 0.34);
    this.rightPole = createSkiPole(this.materials);
    this.rightPole.position.set(0.48, 1.18, -0.36);
    this.rightPole.rotation.set(-0.68, -0.24, -0.34);
    this.polesGroup.add(this.leftPole, this.rightPole);
    playerRig.add(this.polesGroup);

    // Track WebXR hand controllers (used for physical downward/backward pole-push swing in VR)
    for (let i = 0; i < 2; i++) {
      const ctrl = renderer.xr.getController(i);
      playerRig.add(ctrl);
      this.xrControllers.push(ctrl);
    }

    // 9. Seamless Single-Level Undulating Snowfield Mesh (zero walls, zero grid, zero ice)
    this.terrainGeo = new THREE.PlaneGeometry(
      TERRAIN_WIDTH,
      TERRAIN_LENGTH,
      TERRAIN_SEGS_X,
      TERRAIN_SEGS_Z
    );
    this.terrainGeo.rotateX(-Math.PI / 2);
    const vertCount = this.terrainGeo.attributes.position.count;
    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
    this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.materials.snowTerrain);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.frustumCulled = false;
    scene.add(this.terrainMesh);

    const sw = SIM_CONSTANTS.SLAB_WIDTH - 0.1;
    const sl = SIM_CONSTANTS.SLAB_LENGTH - 0.1;
    this.fractureGeo = new THREE.PlaneGeometry(sw, sl);

    // 10. Dense Organic Zao "Snow Monster" Forest + Distant Valley Horizon Treeline + Snow Mounds
    this.initSnowMonsters();
    this.initSnowMounds();

    // 11. Massive Rolling White Snow Avalanche Visuals (behind waveZ — NO blue ice)
    this.waveGroup = new THREE.Group();
    scene.add(this.waveGroup);

    const chunkGeo = new THREE.DodecahedronGeometry(1.08, 1);
    const cPos = chunkGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const vz = cPos.getZ(i);
      const n = 0.78 + 0.34 * Math.sin(vx * 3.1 + vy * 2.2) * Math.cos(vz * 2.7);
      cPos.setXYZ(i, vx * n * 1.15, vy * n * 0.85, vz * n);
    }
    chunkGeo.computeVertexNormals();

    this.waveChunksMesh = new THREE.InstancedMesh(
      chunkGeo,
      this.materials.packedSnowChunk,
      this.waveChunkCount
    );
    this.waveChunksMesh.frustumCulled = false;
    this.waveChunksMesh.castShadow = !this.isSoftwareGl;
    this.waveChunksMesh.receiveShadow = true;
    scene.add(this.waveChunksMesh);

    this.chunks = [];
    for (let i = 0; i < this.waveChunkCount; i++) {
      const fromWave = i < this.burstChunkCursor;
      const chunk: TumblingChunk = {
        active: fromWave,
        fromWave,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        avx: 0,
        avy: 0,
        avz: 0,
        scale: 1,
        age: 0,
        maxAge: 2.5,
      };
      if (fromWave) {
        this.respawnWaveChunk(chunk, i, true);
      }
      this.chunks.push(chunk);
    }

    // Thick billowing wall of white snow-dust plumes
    this.waveMistPos = new Float32Array(this.waveMistCount * 3);
    this.waveMistVel = new Float32Array(this.waveMistCount * 3);
    for (let i = 0; i < this.waveMistCount; i++) {
      this.waveMistPos[i * 3] = (Math.random() - 0.5) * 52;
      this.waveMistPos[i * 3 + 1] = Math.random() * 17 - 1.5;
      this.waveMistPos[i * 3 + 2] = Math.random() * 20 - 3;
      this.waveMistVel[i * 3] = (Math.random() - 0.5) * 2.8;
      this.waveMistVel[i * 3 + 1] = 2.6 + Math.random() * 5.2;
      this.waveMistVel[i * 3 + 2] = -1.8 - Math.random() * 3.0;
    }
    const waveMistGeo = new THREE.BufferGeometry();
    waveMistGeo.setAttribute('position', new THREE.BufferAttribute(this.waveMistPos, 3));
    const waveMistMat = new THREE.PointsMaterial({
      map: this.textures.mistSprite,
      color: 0xf4f2f4,
      size: 18.5,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.waveMistPoints = new THREE.Points(waveMistGeo, waveMistMat);
    this.waveMistPoints.frustumCulled = false;
    this.waveGroup.add(this.waveMistPoints);

    // 12. Soft White Powdery Spray Ring Buffer
    this.sprayPos = new Float32Array(this.sprayCount * 3);
    this.sprayVel = new Float32Array(this.sprayCount * 3);
    this.sprayLife = new Float32Array(this.sprayCount);
    for (let i = 0; i < this.sprayCount; i++) {
      this.sprayPos[i * 3 + 1] = -9999;
    }
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3));
    const sprayMat = new THREE.PointsMaterial({
      map: this.textures.mistSprite,
      color: 0xf8f5f0,
      size: 0.92,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    this.sprayPoints = new THREE.Points(sprayGeo, sprayMat);
    this.sprayPoints.frustumCulled = false;
    scene.add(this.sprayPoints);

    // 13. Subtle Sunlit Drifting Snowflakes
    this.snowPos = new Float32Array(this.snowCount * 3);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 46;
      this.snowPos[i * 3 + 1] = Math.random() * 18 - 1;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * 58;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      map: this.textures.mistSprite,
      color: 0xfff8ef,
      size: 0.16,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    scene.add(this.snowPoints);

    // 13b. Dense angled crosswind snow sheets activated smoothly during Whiteout Wind Gusts
    this.gustSnowPos = new Float32Array(this.gustSnowCount * 3);
    for (let i = 0; i < this.gustSnowCount; i++) {
      this.gustSnowPos[i * 3] = (Math.random() - 0.5) * 34;
      this.gustSnowPos[i * 3 + 1] = Math.random() * 14 - 1.5;
      this.gustSnowPos[i * 3 + 2] = -Math.random() * 30 + 4;
    }
    const gustGeo = new THREE.BufferGeometry();
    gustGeo.setAttribute('position', new THREE.BufferAttribute(this.gustSnowPos, 3));
    const gustMat = new THREE.PointsMaterial({
      map: this.textures.mistSprite,
      color: 0xf9f5f0,
      size: 0.42,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.gustSnowPoints = new THREE.Points(gustGeo, gustMat);
    this.gustSnowPoints.frustumCulled = false;
    scene.add(this.gustSnowPoints);

    // 13c. Regular pairs of Alpine Slalom Guide Flags lining outer edges of main ski run
    for (let i = 0; i < 10; i++) {
      const colorVar: 'red' | 'orange' = i % 2 === 0 ? 'red' : 'orange';
      const left = createSlalomMarkerPole(colorVar, -1, this.materials);
      const right = createSlalomMarkerPole(colorVar, 1, this.materials);
      const z = -12 - i * 26;
      scene.add(left.group, right.group);
      this.slalomPairs.push({ z, left, right });
    }

    // 14. Delicate High-Speed Wind Streaks
    this.windLinePos = new Float32Array(this.windLineCount * 6);
    this.windLineSpeed = new Float32Array(this.windLineCount);
    for (let i = 0; i < this.windLineCount; i++) {
      this.resetWindStreak(i, true);
    }
    const windGeo = new THREE.BufferGeometry();
    windGeo.setAttribute('position', new THREE.BufferAttribute(this.windLinePos, 3));
    const windMat = new THREE.LineBasicMaterial({
      color: 0xf6f4f8,
      transparent: true,
      opacity: 0.2,
    });
    this.windLines = new THREE.LineSegments(windGeo, windMat);
    this.windLines.frustumCulled = false;
    scene.add(this.windLines);

    // 15. Subtle Cool Periwinkle Indented Ski Carving Trails (NO glowing cyan)
    const buildTrail = () => {
      const positions = new Float32Array((this.trailSegments + 1) * 2 * 3);
      const indices: number[] = [];
      for (let i = 0; i < this.trailSegments; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const dIdx = a + 3;
        indices.push(a, b, c, b, dIdx, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9fb0cc,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, positions };
    };
    const tl = buildTrail();
    const tr = buildTrail();
    this.trailMeshL = tl.mesh;
    this.trailPosL = tl.positions;
    this.trailMeshR = tr.mesh;
    this.trailPosR = tr.positions;
    this.clearTrails();

    // 16. Load per-mode/difficulty personal bests, mode selections & goggles preference
    try {
      const legacyBest = Number(localStorage.getItem(BEST_STORAGE_KEY) || 0) || 0;
      this.bestDistances.chill = Number(localStorage.getItem(BEST_DIST_KEY('chill')) || 0) || 0;
      this.bestDistances.extreme =
        Number(localStorage.getItem(BEST_DIST_KEY('extreme')) || 0) || legacyBest;
      this.bestEscapeTimes.chill = Number(localStorage.getItem(BEST_TIME_KEY('chill')) || 0) || 0;
      this.bestEscapeTimes.extreme =
        Number(localStorage.getItem(BEST_TIME_KEY('extreme')) || 0) || 0;
      const savedMode = localStorage.getItem(GAME_MODE_STORAGE_KEY);
      if (savedMode === 'escape' || savedMode === 'endless') {
        this.selectedGameMode = savedMode;
      }
      const savedDiff = localStorage.getItem(DIFFICULTY_STORAGE_KEY);
      if (savedDiff === 'chill' || savedDiff === 'extreme') {
        this.selectedDifficulty = savedDiff;
      }
      const savedGoggles = localStorage.getItem(GOGGLES_STORAGE_KEY);
      if (savedGoggles === '0' || savedGoggles === 'false') {
        this.gogglesEnabled = false;
      }
      const savedVol = localStorage.getItem(VOLUME_STORAGE_KEY);
      if (savedVol !== null) {
        const parsedVol = Number(savedVol);
        if (Number.isFinite(parsedVol)) {
          this.audio.setMasterVolume(parsedVol);
        }
      }
      const savedSens = localStorage.getItem(SENSITIVITY_STORAGE_KEY);
      if (savedSens !== null) {
        const parsedSens = Number(savedSens);
        if (Number.isFinite(parsedSens)) {
          this.mouseSensitivity = Math.max(0.3, Math.min(2.2, parsedSens));
        }
      }
      const savedInvert = localStorage.getItem(INVERT_Y_STORAGE_KEY);
      if (savedInvert === '1' || savedInvert === 'true') {
        this.invertLookY = true;
      }
      const savedTouch = localStorage.getItem(TOUCH_CONTROLS_STORAGE_KEY);
      if (savedTouch === 'auto' || savedTouch === 'on' || savedTouch === 'off') {
        this.touchControlsMode = savedTouch;
      }
    } catch {
      // ignore storage errors
    }
    this.sim = createSimulation(
      this.bestDistances[this.selectedDifficulty],
      this.selectedGameMode,
      this.selectedDifficulty,
      this.bestEscapeTimes[this.selectedDifficulty]
    );
    this.warmGlowTex = createWarmGlowTexture();
    this.syncRecordGate();
    this.syncEscapeVillage();
    this.updateContinuousTerrain(0);
    this.syncWorldVisuals(0);

    if (!this.isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    try {
      this.vrButtonEl = VRButton.createButton(renderer);
    } catch {
      this.vrButtonEl = null;
    }

    document.body.dataset.state = 'title';
    this.emitHud(true);
    this.lastTime = performance.now();
    this.loop();
  }

  /**
   * Recomputes the seamless undulating snow terrain mesh anchored in world Z rows
   * so world-space carving ruts & shadows stay rock-solid with zero shimmering.
   */
  private updateContinuousTerrain(centerZ: number): void {
    const snappedZ = Math.round((centerZ - 92) / TERRAIN_DZ) * TERRAIN_DZ;
    if (snappedZ === this.terrainAnchorZ) return;
    this.terrainAnchorZ = snappedZ;

    const pos = this.terrainGeo.attributes.position;
    const uv = this.terrainGeo.attributes.uv;
    const col = this.terrainGeo.attributes.color;

    const tileW = 24.0;
    const tileL = 34.0;

    for (let i = 0; i < pos.count; i++) {
      const localX = pos.getX(i);
      const localZ = pos.getZ(i);
      const worldX = localX;
      const worldZ = localZ + snappedZ;
      const worldY = getTerrainHeight(worldX, worldZ);

      pos.setY(i, worldY);
      // World-space UVs keep carving ruts locked cleanly to the mountain
      uv.setXY(i, worldX / tileW, worldZ / tileL);

      // Gentle tonal modulation: warm bright groomed center, subtle wind-scoured matte compressed patches (NO blue ice), soft cool-white forest banks
      const distFromTrail = Math.abs(worldX - getTrailCenterX(worldZ));
      const outer = Math.max(0, Math.min(1, (distFromTrail - 9.5) / 14.0));
      const hardpack = isWindScouredHardpack(worldX, worldZ);
      const r = 1.0 - outer * 0.05 - hardpack * 0.045;
      const g = 0.995 - outer * 0.03 - hardpack * 0.042;
      const b = 0.99 + outer * 0.01 - hardpack * 0.032;
      col.setXYZ(i, r, g, b);
    }

    pos.needsUpdate = true;
    uv.needsUpdate = true;
    col.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();
    this.terrainMesh.position.set(0, 0, snappedZ);
  }

  private initSnowMonsters(): void {
    this.monsterVariants = createSnowMonsterVariants();
    const numVariants = this.monsterVariants.length;

    // Assign tree instances across the 4 procedural variants
    this.treeData = [];
    this.horizonTreeData = [];
    const variantCounts = new Array<number>(numVariants).fill(0);

    for (let i = 0; i < this.treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const bandRoll = seededRand(i * 5.7 + 1.3);
      // Dense hugging foreground wall + deep overlapping mid/outer forest
      let offsetFromTrail: number;
      if (bandRoll < 0.44) {
        offsetFromTrail = 12.2 + seededRand(i * 11.1) * 5.2;
      } else if (bandRoll < 0.78) {
        offsetFromTrail = 17.0 + seededRand(i * 13.7) * 12.0;
      } else {
        offsetFromTrail = 28.5 + seededRand(i * 17.3) * 20.0;
      }

      const z = 48 - (i / this.treeCount) * 268;
      const variant = Math.floor(seededRand(i * 23.9 + 4.1) * numVariants) % numVariants;
      const scale = 0.86 + seededRand(i * 19.1) * 0.48;
      const scaleY = scale * (0.88 + seededRand(i * 29.3) * 0.34);
      const rotY = seededRand(i * 31.7) * Math.PI * 2;
      const tiltX = (seededRand(i * 37.1) - 0.5) * 0.085;
      const tiltZ = (seededRand(i * 41.3) - 0.5) * 0.095;

      this.treeData.push({
        variant,
        side,
        offsetFromTrail,
        z,
        scale,
        scaleY,
        rotY,
        tiltX,
        tiltZ,
        slotIndex: variantCounts[variant]++,
      });
    }

    // Distant hazy horizon silhouette arc closing the far end of the ski valley smoothly
    for (let i = 0; i < this.horizonTreeCount; i++) {
      const t = (i / (this.horizonTreeCount - 1)) * 2 - 1; // -1..1
      const localX = t * 76 + (seededRand(i * 7.1 + 99) - 0.5) * 4.5;
      const localZ = -182 - (1 - t * t) * 26 - seededRand(i * 13.3 + 55) * 28;
      const variant = Math.floor(seededRand(i * 19.7 + 77) * numVariants) % numVariants;
      const scale = 0.96 + seededRand(i * 3.9 + 88) * 0.68;
      this.horizonTreeData.push({
        variant,
        localX,
        localZ,
        scale,
        scaleY: scale * (0.9 + seededRand(i * 27.1 + 12) * 0.3),
        rotY: seededRand(i * 43.1) * Math.PI * 2,
        slotIndex: variantCounts[variant]++,
      });
    }

    this.treeSnowMeshes = [];
    this.treeBranchMeshes = [];
    for (let v = 0; v < numVariants; v++) {
      const count = Math.max(1, variantCounts[v]);
      const snowMesh = new THREE.InstancedMesh(
        this.monsterVariants[v].snowGeo,
        this.materials.snowMonster,
        count
      );
      snowMesh.frustumCulled = false;
      snowMesh.castShadow = !this.isSoftwareGl;
      snowMesh.receiveShadow = true;
      this.scene.add(snowMesh);
      this.treeSnowMeshes.push(snowMesh);

      const branchMesh = new THREE.InstancedMesh(
        this.monsterVariants[v].branchGeo,
        this.materials.branchMuted,
        count
      );
      branchMesh.frustumCulled = false;
      branchMesh.castShadow = false;
      branchMesh.receiveShadow = true;
      this.scene.add(branchMesh);
      this.treeBranchMeshes.push(branchMesh);
    }

    this.updateSnowMonsters();
  }

  private updateSnowMonsters(): void {
    const pZ = this.sim ? this.sim.playerZ : 0;

    for (let i = 0; i < this.treeCount; i++) {
      const td = this.treeData[i];
      if (td.z > pZ + 52) {
        td.z -= 268;
        this.passedTreeIds.delete(i);
      } else if (td.z < pZ - 216) {
        td.z += 268;
        this.passedTreeIds.delete(i);
      }
      let offsetFromTrail = td.offsetFromTrail;
      // Smoothly open the forest into the scenic Alpine Rescue Village valley past 1,800m
      if (this.sim && this.sim.gameMode === 'escape' && td.z < -1790) {
        const vt = Math.min(1, (-1790 - td.z) / 185);
        offsetFromTrail += vt * vt * (3 - 2 * vt) * 26.0;
      }
      const x = getTrailCenterX(td.z) + td.side * offsetFromTrail;
      // Seat deeply inside undulating snowbanks (-0.55m sink) so zero trees ever float
      const y = getTerrainHeight(x, td.z) - 0.55;

      _pos.set(x, y, td.z);
      _euler.set(td.tiltX, td.rotY, td.tiltZ);
      _quat.setFromEuler(_euler);
      _scale.set(td.scale, td.scaleY, td.scale);
      _mat4.compose(_pos, _quat, _scale);

      this.treeSnowMeshes[td.variant].setMatrixAt(td.slotIndex, _mat4);
      this.treeBranchMeshes[td.variant].setMatrixAt(td.slotIndex, _mat4);
    }

    // Horizon treeline gently tracks ahead of player dissolving into peach-lavender fog
    for (let i = 0; i < this.horizonTreeCount; i++) {
      const hd = this.horizonTreeData[i];
      const worldZ = pZ + hd.localZ;
      const worldX = getTrailCenterX(worldZ) + hd.localX;
      const worldY = getTerrainHeight(worldX, worldZ) - 0.65;

      _pos.set(worldX, worldY, worldZ);
      _euler.set(0, hd.rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(hd.scale, hd.scaleY, hd.scale);
      _mat4.compose(_pos, _quat, _scale);

      this.treeSnowMeshes[hd.variant].setMatrixAt(hd.slotIndex, _mat4);
      this.treeBranchMeshes[hd.variant].setMatrixAt(hd.slotIndex, _mat4);
    }

    for (let v = 0; v < this.monsterVariants.length; v++) {
      this.treeSnowMeshes[v].instanceMatrix.needsUpdate = true;
      this.treeBranchMeshes[v].instanceMatrix.needsUpdate = true;
    }
  }

  private initSnowMounds(): void {
    const moundGeo = createSnowMoundGeometry();
    this.moundMesh = new THREE.InstancedMesh(moundGeo, this.materials.snowSolid, this.moundCount);
    this.moundMesh.frustumCulled = false;
    this.moundMesh.receiveShadow = true;
    this.moundMesh.castShadow = !this.isSoftwareGl;
    this.scene.add(this.moundMesh);

    this.moundData = [];
    for (let i = 0; i < this.moundCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const offsetFromTrail = 10.6 + seededRand(i * 9.7) * 9.5;
      const z = 44 - (i / this.moundCount) * 252;
      const baseScale = 0.85 + seededRand(i * 21.3) * 1.15;
      this.moundData.push({
        side,
        offsetFromTrail,
        z,
        scaleX: baseScale * (0.95 + seededRand(i * 5.9) * 0.55),
        scaleY: baseScale * (0.58 + seededRand(i * 11.7) * 0.52),
        scaleZ: baseScale * (1.1 + seededRand(i * 17.9) * 0.72),
        rotY: (seededRand(i * 23.3) - 0.5) * 0.65,
      });
    }
    this.updateSnowMounds();
  }

  private updateSnowMounds(): void {
    const pZ = this.sim ? this.sim.playerZ : 0;
    for (let i = 0; i < this.moundCount; i++) {
      const md = this.moundData[i];
      if (md.z > pZ + 52) {
        md.z -= 252;
      } else if (md.z < pZ - 200) {
        md.z += 252;
      }
      let offset = md.offsetFromTrail;
      if (this.sim && this.sim.gameMode === 'escape' && md.z < -1790) {
        const vt = Math.min(1, (-1790 - md.z) / 180);
        offset += vt * vt * (3 - 2 * vt) * 24.0;
      }
      const x = getTrailCenterX(md.z) + md.side * offset;
      const y = getTerrainHeight(x, md.z) - 0.22;
      _pos.set(x, y, md.z);
      _euler.set(-this.slopePitch, md.rotY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(md.scaleX, md.scaleY, md.scaleZ);
      _mat4.compose(_pos, _quat, _scale);
      this.moundMesh.setMatrixAt(i, _mat4);
    }
    this.moundMesh.instanceMatrix.needsUpdate = true;
  }

  private respawnWaveChunk(chunk: TumblingChunk, idx: number, scatterProgress = false): void {
    const wz = this.sim ? this.sim.waveZ : SIM_CONSTANTS.WAVE_START_OFFSET;
    const trailX = getTrailCenterX(wz);
    const normX = (idx / Math.max(1, this.burstChunkCursor - 1)) * 2 - 1;
    const spreadX = (Math.random() - 0.5) * 5.0;
    const x = trailX + normX * 19.5 + spreadX;
    const wy = getTerrainHeight(x, wz);

    chunk.active = true;
    chunk.fromWave = true;
    chunk.x = x;
    chunk.y = wy + 0.6 + Math.random() * 4.2;
    chunk.z = wz + (Math.random() - 0.5) * 7.5;
    chunk.scale = 0.68 + Math.random() * 1.55;

    const spinFactor = 1.65 / Math.max(0.65, chunk.scale);
    chunk.vx = (Math.random() - 0.5) * 7.2;
    chunk.vy = 3.2 + Math.random() * 9.5;
    chunk.vz = -2.2 + (Math.random() - 0.5) * 5.8;
    chunk.rx = Math.random() * Math.PI * 2;
    chunk.ry = Math.random() * Math.PI * 2;
    chunk.rz = Math.random() * Math.PI * 2;
    chunk.avx = (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 3.8) * spinFactor;
    chunk.avy = (Math.random() - 0.5) * 4.6 * spinFactor;
    chunk.avz = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3.6) * spinFactor;
    chunk.age = 0;
    chunk.maxAge = 2.4 + Math.random() * 1.3;

    if (scatterProgress) {
      const simT = Math.random() * 1.4;
      chunk.x += chunk.vx * simT;
      chunk.y += chunk.vy * simT - 0.5 * 19.5 * simT * simT;
      chunk.z += chunk.vz * simT;
      chunk.rx += chunk.avx * simT;
      chunk.ry += chunk.avy * simT;
      chunk.rz += chunk.avz * simT;
      chunk.vy -= 19.5 * simT;
      chunk.age = simT;
    }
  }

  private spawnSnowBreakChunks(x: number, z: number, count = 4): void {
    const wy = getTerrainHeight(x, z);
    for (let k = 0; k < count; k++) {
      const c = this.chunks[this.burstChunkCursor];
      this.burstChunkCursor++;
      if (this.burstChunkCursor >= this.waveChunkCount) {
        this.burstChunkCursor = 48;
      }
      c.active = true;
      c.fromWave = false;
      c.x = x + (Math.random() - 0.5) * 3.2;
      c.y = wy + 0.1 + Math.random() * 0.4;
      c.z = z + (Math.random() - 0.5) * 3.8;
      c.scale = 0.36 + Math.random() * 0.58;
      const spinFactor = 1.9 / Math.max(0.5, c.scale);
      c.vx = (Math.random() - 0.5) * 7.2;
      c.vy = 2.0 + Math.random() * 5.0;
      c.vz = (Math.random() - 0.5) * 6.5;
      c.rx = Math.random() * Math.PI * 2;
      c.ry = Math.random() * Math.PI * 2;
      c.rz = Math.random() * Math.PI * 2;
      c.avx = (Math.random() - 0.5) * 6.8 * spinFactor;
      c.avy = (Math.random() - 0.5) * 5.8 * spinFactor;
      c.avz = (Math.random() - 0.5) * 6.8 * spinFactor;
      c.age = 0;
      c.maxAge = 2.2;
    }
  }

  private resetWindStreak(i: number, randomZ = false): void {
    const x = (Math.random() - 0.5) * 14;
    const y = Math.random() * 6 - 0.5;
    const z = randomZ ? -Math.random() * 34 : -26 - Math.random() * 14;
    const len = 1.4 + Math.random() * 2.0;
    this.windLineSpeed[i] = 28 + Math.random() * 20;
    this.windLinePos[i * 6] = x;
    this.windLinePos[i * 6 + 1] = y;
    this.windLinePos[i * 6 + 2] = z;
    this.windLinePos[i * 6 + 3] = x;
    this.windLinePos[i * 6 + 4] = y;
    this.windLinePos[i * 6 + 5] = z - len;
  }

  private clearTrails(): void {
    const pZ = this.sim ? this.sim.playerZ : 0;
    const pY = getTerrainHeight(0, pZ);
    for (let i = 0; i <= this.trailSegments; i++) {
      for (const arr of [this.trailPosL, this.trailPosR]) {
        const base = i * 6;
        arr[base] = 0;
        arr[base + 1] = pY - 99;
        arr[base + 2] = pZ;
        arr[base + 3] = 0;
        arr[base + 4] = pY - 99;
        arr[base + 5] = pZ;
      }
    }
    this.trailMeshL.geometry.attributes.position.needsUpdate = true;
    this.trailMeshR.geometry.attributes.position.needsUpdate = true;
  }

  private pushTrailSample(): void {
    const px = this.sim.playerX;
    const pz = this.sim.playerZ;
    const py = getTerrainHeight(px, pz) + 0.045;
    const hw = 0.095;

    const shiftAndWrite = (arr: Float32Array, offsetX: number) => {
      for (let i = this.trailSegments; i > 0; i--) {
        const dst = i * 6;
        const src = (i - 1) * 6;
        for (let k = 0; k < 6; k++) arr[dst + k] = arr[src + k];
      }
      arr[0] = px + offsetX - hw;
      arr[1] = py;
      arr[2] = pz + 0.3;
      arr[3] = px + offsetX + hw;
      arr[4] = py;
      arr[5] = pz + 0.3;
    };

    if (this.sim.grounded) {
      shiftAndWrite(this.trailPosL, -0.18);
      shiftAndWrite(this.trailPosR, 0.18);
    } else {
      shiftAndWrite(this.trailPosL, -999);
      shiftAndWrite(this.trailPosR, -999);
    }
    this.trailMeshL.geometry.attributes.position.needsUpdate = true;
    this.trailMeshR.geometry.attributes.position.needsUpdate = true;
  }

  private spawnSprayBurst(x: number, y: number, z: number, count: number, vxBase: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const idx = this.sprayCursor;
      this.sprayCursor = (this.sprayCursor + 1) % this.sprayCount;
      this.sprayPos[idx * 3] = x + (Math.random() - 0.5) * 0.45;
      this.sprayPos[idx * 3 + 1] = y + 0.1 + Math.random() * 0.25;
      this.sprayPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.45;
      this.sprayVel[idx * 3] = vxBase + (Math.random() - 0.5) * 4.2;
      this.sprayVel[idx * 3 + 1] = 1.4 + Math.random() * 3.4;
      this.sprayVel[idx * 3 + 2] = speed * 0.18 + (Math.random() - 0.5) * 3.2;
      this.sprayLife[idx] = 0.45 + Math.random() * 0.45;
    }
  }

  private spawnTreeSnowShake(x: number, z: number, count: number): void {
    const baseY = getTerrainHeight(x, z);
    const toTrailX = Math.sign(this.sim.playerX - x) || 1;
    for (let i = 0; i < count; i++) {
      const idx = this.sprayCursor;
      this.sprayCursor = (this.sprayCursor + 1) % this.sprayCount;
      this.sprayPos[idx * 3] = x + toTrailX * (0.4 + Math.random() * 1.4);
      this.sprayPos[idx * 3 + 1] = baseY + 1.8 + Math.random() * 5.2;
      this.sprayPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 1.8;
      this.sprayVel[idx * 3] = toTrailX * (0.8 + Math.random() * 2.8) + (Math.random() - 0.5) * 1.6;
      this.sprayVel[idx * 3 + 1] = -0.4 + Math.random() * 1.6;
      this.sprayVel[idx * 3 + 2] = this.sim.speed * 0.14 + (Math.random() - 0.5) * 2.6;
      this.sprayLife[idx] = 0.7 + Math.random() * 0.65;
    }
  }

  /**
   * Spawns a dense 3D powder explosion erupting upward right off the ski tips across the lower camera view.
   */
  private spawnSkiTipPowderExplosion(intensity = 1): void {
    const px = this.sim.playerX;
    const pz = this.sim.playerZ;
    const groundY = getTerrainHeight(px, pz);
    const count = Math.min(54, Math.max(28, Math.round(36 * Math.max(0.75, intensity))));

    for (let i = 0; i < count; i++) {
      const idx = this.sprayCursor;
      this.sprayCursor = (this.sprayCursor + 1) % this.sprayCount;
      const side = i % 2 === 0 ? -1 : 1;
      // Erupt directly from the left & right ski tips ahead of player's feet
      this.sprayPos[idx * 3] = px + side * (0.16 + Math.random() * 0.34);
      this.sprayPos[idx * 3 + 1] = groundY + 0.08 + Math.random() * 0.28;
      this.sprayPos[idx * 3 + 2] = pz - 1.15 - Math.random() * 0.65;
      // Billow upward across lower camera view and fan gently outward
      this.sprayVel[idx * 3] = side * (0.9 + Math.random() * 2.8) + (Math.random() - 0.5) * 1.2;
      this.sprayVel[idx * 3 + 1] = 3.2 + Math.random() * 4.6 * Math.max(0.75, intensity);
      this.sprayVel[idx * 3 + 2] = -this.sim.speed * (0.28 + Math.random() * 0.24) + (Math.random() - 0.5) * 2.4;
      this.sprayLife[idx] = 0.52 + Math.random() * 0.58;
    }
  }

  private syncRecordGate(): void {
    const best = Math.round(this.sim.bestDistance);
    const shouldShow =
      this.sim.gameMode === 'endless' && best > SIM_CONSTANTS.RECORD_FLAG_MIN_DISTANCE;
    if (shouldShow) {
      if (!this.recordGate || Math.round(this.recordGate.distanceMeters) !== best) {
        if (this.recordGate) {
          this.scene.remove(this.recordGate.group);
          this.recordGate.dispose();
        }
        this.recordGate = createPersonalBestGate(best, this.materials);
        this.scene.add(this.recordGate.group);
      }
      const gateZ = -best;
      const gateX = getTrailCenterX(gateZ);
      const hw = this.recordGate.halfWidth;
      this.recordGate.group.position.set(gateX, 0, gateZ);
      this.recordGate.setPoleGroundY(
        getTerrainHeight(gateX - hw, gateZ),
        getTerrainHeight(gateX + hw, gateZ)
      );
    } else if (this.recordGate) {
      this.scene.remove(this.recordGate.group);
      this.recordGate.dispose();
      this.recordGate = null;
    }
  }

  private syncEscapeVillage(): void {
    const wantVillage = this.selectedGameMode === 'escape';
    if (wantVillage) {
      if (!this.villageHandle && this.warmGlowTex) {
        const villageZ = -SIM_CONSTANTS.ESCAPE_DISTANCE;
        const villageX = getTrailCenterX(villageZ);
        this.villageHandle = createAlpineRescueVillage(
          this.materials,
          (wx, wz) => getTerrainHeight(wx, wz),
          villageZ,
          villageX,
          this.warmGlowTex
        );
        this.scene.add(this.villageHandle.group);

        // Place realistic warm glowing red rescue flares lining the valley approach (1,800m..1,990m)
        this.rescueFlares = [];
        for (let d = 1800; d <= 1986; d += 22) {
          const fz = -d;
          const tx = getTrailCenterX(fz);
          const wideSpread = 9.2 + Math.min(1, (d - 1800) / 180) * 1.6;
          for (const side of [-1, 1]) {
            const fx = tx + side * wideSpread;
            const flare = createRescueFlare(this.materials, this.warmGlowTex);
            flare.group.position.set(fx, getTerrainHeight(fx, fz), fz);
            this.scene.add(flare.group);
            this.rescueFlares.push(flare);
          }
        }
      }
    } else {
      if (this.villageHandle) {
        this.scene.remove(this.villageHandle.group);
        this.villageHandle.dispose();
        this.villageHandle = null;
      }
      for (let i = 0; i < this.rescueFlares.length; i++) {
        this.scene.remove(this.rescueFlares[i].group);
      }
      this.rescueFlares = [];
    }
  }

  private checkTreeNearMisses(): void {
    if (this.sim.phase !== 'playing' || this.sim.crashActive) return;

    const pX = this.sim.playerX;
    const pZ = this.sim.playerZ;
    for (let i = 0; i < this.treeCount; i++) {
      const td = this.treeData[i];
      if (td.offsetFromTrail > 16.2) continue;
      if (Math.abs(pZ - td.z) > 2.4) continue;

      const treeX = getTrailCenterX(td.z) + td.side * td.offsetFromTrail;
      const coreR = 0.85 * td.scale;

      // Check physical trunk collision first (Tier 3 glancing / Tier 2 wipeout / Tier 4 fatal crash)
      if (!this.passedTreeIds.has(i)) {
        const hitKind = handleTreeCollision(this.sim, treeX, td.z, coreR);
        if (hitKind !== 'none') {
          this.passedTreeIds.add(i);
          this.spawnTreeSnowShake(treeX, td.z, 26);
          break;
        }
      }

      if (this.passedTreeIds.has(i)) continue;
      if (this.sim.speed <= SIM_CONSTANTS.NEAR_MISS_MIN_SPEED_MS) continue;
      if (pZ > td.z + 0.6) continue;

      const dist = Math.hypot(pX - treeX, pZ - td.z);
      const margin = dist - coreR;
      if (
        margin >= SIM_CONSTANTS.NEAR_MISS_MARGIN_MIN &&
        margin <= SIM_CONSTANTS.NEAR_MISS_MARGIN_MAX
      ) {
        this.passedTreeIds.add(i);
        triggerNearMiss(this.sim, treeX, td.z, 'tree');
        break;
      }
    }
  }

  // Public API called by React UI
  public startGame(): void {
    this.audio.setPaused(false);
    this.audio.unlock();
    this.keys.clear();
    this.jumpQueued = false;
    this.lookBehindHeld = false;
    this.lookBehindToggle = false;
    this.lookBehindAngle = 0;
    this.touchLeftHeld = false;
    this.touchRightHeld = false;
    this.touchTuckHeld = false;
    this.touchLookBackHeld = false;
    this.freeYaw = 0;
    this.freePitch = this.inVr ? 0 : -0.11;
    this.passedTreeIds.clear();
    this.goggleAvalancheAccum = 0;
    this.victorySprayAccum = 0;
    this.prevXrCtrlPos = [null, null];
    this.vrSplatterSystem.clear();
    this.vrSplatterMesh.visible = false;
    this.callbacks.onClearSnowSplatter?.();
    resetSimulation(
      this.sim,
      this.bestDistances[this.selectedDifficulty],
      this.selectedGameMode,
      this.selectedDifficulty,
      this.bestEscapeTimes[this.selectedDifficulty]
    );
    this.sim.phase = 'playing';
    this.syncRecordGate();
    this.syncEscapeVillage();
    this.clearTrails();
    this.terrainAnchorZ = Number.NaN;
    this.updateContinuousTerrain(this.sim.playerZ);
    this.syncWorldVisuals(0);
    document.body.dataset.state = 'playing';
    this.emitHud(true);
  }

  public setPhase(phase: GamePhase): void {
    if (phase === 'title') {
      document.exitPointerLock?.();
      this.audio.setPaused(false);
      this.sim.phase = 'title';
      this.passedTreeIds.clear();
      this.victorySprayAccum = 0;
      this.vrSplatterSystem.clear();
      this.vrSplatterMesh.visible = false;
      this.callbacks.onClearSnowSplatter?.();
      resetSimulation(
        this.sim,
        this.bestDistances[this.selectedDifficulty],
        this.selectedGameMode,
        this.selectedDifficulty,
        this.bestEscapeTimes[this.selectedDifficulty]
      );
      this.syncRecordGate();
      this.syncEscapeVillage();
      this.lookBehindHeld = false;
      this.lookBehindToggle = false;
      this.touchLeftHeld = false;
      this.touchRightHeld = false;
      this.touchTuckHeld = false;
      this.touchLookBackHeld = false;
      this.clearTrails();
      document.body.dataset.state = 'title';
      this.emitHud(true);
    } else if (phase === 'paused' && this.sim.phase === 'playing') {
      document.exitPointerLock?.();
      this.sim.phase = 'paused';
      this.audio.setPaused(true);
      this.keys.clear();
      this.touchLeftHeld = false;
      this.touchRightHeld = false;
      this.touchTuckHeld = false;
      this.touchLookBackHeld = false;
      document.body.dataset.state = 'paused';
      this.emitHud(true);
    } else if (phase === 'playing' && this.sim.phase === 'paused') {
      this.audio.setPaused(false);
      this.audio.unlock();
      this.keys.clear();
      this.sim.phase = 'playing';
      document.body.dataset.state = 'playing';
      this.emitHud(true);
    }
  }

  public togglePause(): void {
    if (this.sim.phase === 'playing') {
      this.setPhase('paused');
    } else if (this.sim.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  public setMode(mode: PlayMode): void {
    this.mode = mode;
    this.emitHud(true);
  }

  public setGameMode(gameMode: GameMode): void {
    this.selectedGameMode = gameMode;
    this.sim.gameMode = gameMode;
    try {
      localStorage.setItem(GAME_MODE_STORAGE_KEY, gameMode);
    } catch {
      // ignore storage errors
    }
    this.syncRecordGate();
    this.syncEscapeVillage();
    this.emitHud(true);
  }

  public setDifficulty(difficulty: DifficultyPreset): void {
    this.selectedDifficulty = difficulty;
    this.sim.difficulty = difficulty;
    this.sim.bestDistance = this.bestDistances[difficulty];
    this.sim.bestEscapeTime = this.bestEscapeTimes[difficulty];
    try {
      localStorage.setItem(DIFFICULTY_STORAGE_KEY, difficulty);
    } catch {
      // ignore storage errors
    }
    this.syncRecordGate();
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.emitHud(true);
  }

  public setMasterVolume(volume: number): void {
    this.audio.unlock();
    this.audio.setMasterVolume(volume);
    try {
      localStorage.setItem(VOLUME_STORAGE_KEY, String(this.audio.getMasterVolume()));
    } catch {
      // ignore storage quota errors
    }
    this.emitHud(true);
  }

  public setMouseSensitivity(sensitivity: number): void {
    this.mouseSensitivity = Math.max(0.3, Math.min(2.2, Number.isFinite(sensitivity) ? sensitivity : 1.0));
    try {
      localStorage.setItem(SENSITIVITY_STORAGE_KEY, String(this.mouseSensitivity));
    } catch {
      // ignore storage quota errors
    }
    this.emitHud(true);
  }

  public toggleInvertLookY(): void {
    this.invertLookY = !this.invertLookY;
    try {
      localStorage.setItem(INVERT_Y_STORAGE_KEY, this.invertLookY ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
    this.emitHud(true);
  }

  public toggleLookBehind(): void {
    this.lookBehindToggle = !this.lookBehindToggle;
    this.emitHud(true);
  }

  public setTouchSteer(val: number): void {
    this.touchSteer = Math.max(-1, Math.min(1, val));
  }

  public setTouchCarveLeft(held: boolean): void {
    this.audio.unlock();
    this.touchLeftHeld = held;
  }

  public setTouchCarveRight(held: boolean): void {
    this.audio.unlock();
    this.touchRightHeld = held;
  }

  public setTouchTuck(held: boolean): void {
    this.audio.unlock();
    this.touchTuckHeld = held;
  }

  public setTouchLookBack(held: boolean): void {
    this.touchLookBackHeld = held;
    this.emitHud(true);
  }

  public setTouchControlsMode(mode: TouchControlsMode): void {
    this.touchControlsMode = mode;
    try {
      localStorage.setItem(TOUCH_CONTROLS_STORAGE_KEY, mode);
    } catch {
      // ignore storage quota errors
    }
    this.emitHud(true);
  }

  public triggerJump(): void {
    this.audio.unlock();
    this.jumpQueued = true;
  }

  public toggleGoggles(): void {
    this.gogglesEnabled = !this.gogglesEnabled;
    try {
      localStorage.setItem(GOGGLES_STORAGE_KEY, this.gogglesEnabled ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
    this.emitHud(true);
  }

  public triggerPolePush(): void {
    this.audio.unlock();
    if (this.sim.wipeoutPhase !== 'none') {
      triggerWipeoutTap(this.sim);
    } else {
      triggerPolePush(this.sim);
    }
  }

  public async enterVr(): Promise<void> {
    this.audio.unlock();
    this.mode = 'vr';
    if (this.vrButtonEl) {
      this.vrButtonEl.click();
    } else if (navigator.xr && this.vrSupported) {
      try {
        const session = await navigator.xr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor', 'bounded-floor'],
        });
        await this.renderer.xr.setSession(session);
      } catch {
        // Gracefully remain in VR-ready desktop preview if session refused
      }
    }
    this.emitHud(true);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.renderer.domElement.addEventListener('touchmove', this.onTouchMove, { passive: true });
    this.renderer.domElement.addEventListener('touchend', this.onTouchEnd);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('touchstart', this.onTouchStart);
    this.renderer.domElement.removeEventListener('touchmove', this.onTouchMove);
    this.renderer.domElement.removeEventListener('touchend', this.onTouchEnd);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (this.sim.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.sim.phase === 'playing' || this.sim.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (
      code === 'KeyR' &&
      (this.sim.phase === 'gameover' || this.sim.phase === 'victory' || this.sim.phase === 'paused')
    ) {
      this.startGame();
      return;
    }

    if (code === 'Space' && !e.repeat && this.sim.phase === 'playing') {
      this.jumpQueued = true;
    }
    if (code === 'KeyE' && !e.repeat && this.sim.phase === 'playing') {
      this.triggerPolePush();
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.lookBehindHeld = true;
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.lookBehindHeld = false;
    }
    this.keys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.lookBehindHeld = false;
    this.touchActive = false;
    this.touchSteer = 0;
    this.touchLeftHeld = false;
    this.touchRightHeld = false;
    this.touchTuckHeld = false;
    this.touchLookBackHeld = false;
    this.dragLooking = false;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.onWindowBlur();
    }
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud(true);
  };

  private onPointerLockError = (): void => {
    // Gracefully ignore pointer-lock rejections inside sandboxed iframes/mobile browsers
    this.pointerLocked = false;
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.audio.unlock();
    if (this.sim.phase !== 'playing') return;
    if (e.button === 2) {
      this.lookBehindHeld = true;
      return;
    }
    if (e.button === 0 && !this.inVr) {
      this.triggerPolePush();
      this.dragLooking = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      try {
        if (this.renderer.domElement.requestPointerLock && !this.pointerLocked) {
          const maybePromise = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        }
      } catch {
        // Ignore if blocked in sandboxed iframe
      }
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.lookBehindHeld = false;
    }
    if (e.button === 0) {
      this.dragLooking = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.sim.phase !== 'playing' || this.inVr) return;
    let dx = 0;
    let dy = 0;
    if (this.pointerLocked) {
      dx = e.movementX;
      dy = e.movementY;
    } else if (this.dragLooking) {
      dx = e.clientX - this.lastDragX;
      dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
    } else {
      return;
    }

    const lookScale = 0.0028 * this.mouseSensitivity;
    const ySign = this.invertLookY ? 1 : -1;
    this.freeYaw = Math.max(-0.85, Math.min(0.85, this.freeYaw - dx * lookScale));
    this.freePitch = Math.max(-1.18, Math.min(0.45, this.freePitch + dy * lookScale * ySign));
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onTouchStart = (e: TouchEvent): void => {
    this.audio.unlock();
    if (this.sim.phase !== 'playing' || e.touches.length === 0) return;
    this.touchActive = true;
    this.touchStartX = e.touches[0].clientX;
    this.touchStartY = e.touches[0].clientY;
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (!this.touchActive || this.sim.phase !== 'playing' || e.touches.length === 0) return;
    const dx = e.touches[0].clientX - this.touchStartX;
    const dy = e.touches[0].clientY - this.touchStartY;
    this.touchSteer = Math.max(-1, Math.min(1, dx / 70));
    if (dy < -55) {
      this.jumpQueued = true;
      this.touchStartY = e.touches[0].clientY;
    }
  };

  private onTouchEnd = (): void => {
    this.touchActive = false;
    this.touchSteer = 0;
  };

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private sampleInput(): InputState {
    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;

    if (this.touchActive && Math.abs(this.touchSteer) > 0.05) {
      steer = this.touchSteer;
    }
    const holdSteer = computeCarveHoldSteer(this.touchLeftHeld, this.touchRightHeld);
    if (holdSteer !== 0) {
      steer = holdSteer;
    }

    let tuck = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchTuckHeld;
    let crouch =
      this.keys.has('KeyC') ||
      this.keys.has('ControlLeft') ||
      this.keys.has('ArrowDown') ||
      this.touchTuckHeld;
    const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    let jumpJustPressed = this.jumpQueued;
    this.jumpQueued = false;

    if (this.inVr) {
      // Detect physical VR crouch below calibrated standing headset height
      const headY = this.camera.position.y;
      if (headY > this.vrStandingY) {
        this.vrStandingY += (headY - this.vrStandingY) * 0.08;
      }
      if (headY > 0.25 && headY < this.vrStandingY - 0.28) {
        crouch = true;
      }

      const session = this.renderer.xr.getSession();
      let foundStick = false;
      if (session) {
        for (const source of session.inputSources) {
          const gp = source.gamepad;
          if (!gp) continue;
          if (gp.axes.length >= 2) {
            const ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0];
            if (Math.abs(ax) > 0.14) {
              steer = Math.max(-1, Math.min(1, ax));
              foundStick = true;
            }
            const ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1];
            if (ay < -0.5) tuck = true;
          }
          if (gp.buttons[0]?.pressed && !this.keys.has('__vrTrigger')) {
            jumpJustPressed = true;
            this.keys.add('__vrTrigger');
          } else if (!gp.buttons[0]?.pressed) {
            this.keys.delete('__vrTrigger');
          }
        }
      }
      if (!foundStick) {
        _headEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
        if (Math.abs(_headEuler.z) > 0.09) {
          steer = Math.max(-1, Math.min(1, -_headEuler.z * 2.2));
        }
      }
    }

    return {
      steer,
      tuck,
      crouch,
      brake,
      jumpHeld: this.keys.has('Space'),
      jumpJustPressed,
      lookBehind: this.lookBehindHeld || this.lookBehindToggle || this.touchLookBackHeld,
    };
  }

  private syncWorldVisuals(dt: number): void {
    const pZ = this.sim.playerZ;
    const pX = this.sim.playerX;
    const pY = getTerrainHeight(pX, pZ);

    // Update continuous terrain anchor only when crossing a row step
    this.updateContinuousTerrain(pZ);

    // Subtle hairline periwinkle snowpack fracture decals ONLY for actively cracking spots behind/under player
    const activeDecals = new Set<number>();
    for (let i = 0; i < this.sim.slabs.length; i++) {
      const s = this.sim.slabs[i];
      if (s.state !== 'cracking' && !(s.state === 'falling' && s.z > this.sim.playerZ && s.z < this.sim.waveZ + 6)) {
        continue;
      }
      activeDecals.add(s.id);
      let decal = this.fractureDecals.get(s.id);
      if (!decal) {
        const mat = this.materials.snowFractureOverlay.clone();
        const mesh = new THREE.Mesh(this.fractureGeo, mat);
        mesh.rotation.x = -Math.PI / 2 - this.slopePitch;
        this.scene.add(mesh);
        decal = { mesh, mat, boundId: s.id };
        this.fractureDecals.set(s.id, decal);
      }
      const p = Math.min(1, s.crackTimer / SIM_CONSTANTS.CRACK_DURATION);
      decal.mat.opacity = s.state === 'cracking' ? 0.25 + p * 0.45 : 0.65;
      decal.mesh.position.set(s.x, getTerrainHeight(s.x, s.z) + 0.04, s.z);
    }
    for (const [id, decal] of this.fractureDecals.entries()) {
      if (!activeDecals.has(id)) {
        this.scene.remove(decal.mesh);
        decal.mat.dispose();
        this.fractureDecals.delete(id);
      }
    }

    // Sync pure-snow drift mounds & snow-dusted fallen logs seated strictly to getTerrainHeight
    const activeObsIds = new Set<number>();
    for (let i = 0; i < this.sim.obstacles.length; i++) {
      const obs = this.sim.obstacles[i];
      activeObsIds.add(obs.id);
      let mesh = this.obstacleMeshes.get(obs.id);
      if (!mesh) {
        mesh =
          obs.kind === 'boulder'
            ? createSnowDriftObstacle(this.materials, obs.id * 1.7)
            : obs.kind === 'rock'
              ? createSnowCoveredRock(this.materials, obs.id * 1.93)
              : createFallenLog(this.materials, obs.length);
        mesh.scale.setScalar(obs.scale);
        this.scene.add(mesh);
        this.obstacleMeshes.set(obs.id, mesh);
      }
      mesh.visible = obs.kind === 'boulder' ? true : !obs.hit;
      mesh.position.set(obs.x, getTerrainHeight(obs.x, obs.z), obs.z);
      mesh.rotation.set(-this.slopePitch, obs.rotationY, 0);
    }
    for (const [id, mesh] of this.obstacleMeshes.entries()) {
      if (!activeObsIds.has(id)) {
        this.scene.remove(mesh);
        this.obstacleMeshes.delete(id);
      }
    }

    // Sync smooth packed-snow kicker ramps
    const activeRampIds = new Set<number>();
    for (let i = 0; i < this.sim.ramps.length; i++) {
      const r = this.sim.ramps[i];
      activeRampIds.add(r.id);
      let mesh = this.rampMeshes.get(r.id);
      if (!mesh) {
        mesh = createSnowKickerRamp(this.materials, r.width, r.length, r.height);
        this.scene.add(mesh);
        this.rampMeshes.set(r.id, mesh);
      }
      mesh.position.set(r.x, getTerrainHeight(r.x, r.z), r.z);
      mesh.rotation.x = -this.slopePitch;
    }
    for (const [id, mesh] of this.rampMeshes.entries()) {
      if (!activeRampIds.has(id)) {
        this.scene.remove(mesh);
        this.rampMeshes.delete(id);
      }
    }

    // Sync Dynamic Falling Snow Trees (pivoted at outer snowbank edge, toppling smoothly across run)
    const activeTreeIds = new Set<number>();
    for (let i = 0; i < this.sim.fallingTrees.length; i++) {
      const ft = this.sim.fallingTrees[i];
      activeTreeIds.add(ft.id);
      let entry = this.fallingTreeMeshes.get(ft.id);
      if (!entry) {
        entry = createFallingSnowTree(ft.variant, ft.side, ft.spanWidth, this.materials);
        this.scene.add(entry.root);
        this.fallingTreeMeshes.set(ft.id, entry);
      }
      const groundY = getTerrainHeight(ft.baseX, ft.z);
      entry.root.position.set(ft.baseX, groundY, ft.z);
      entry.root.rotation.set(-this.slopePitch, 0, 0);
      // Gravity-accelerated topple ease (slow crack tilt -> crisp slam into snow)
      const ease = ft.fallProgress * ft.fallProgress;
      entry.pivot.rotation.z = ft.side * (Math.PI / 2) * ease;
    }
    for (const [id, entry] of this.fallingTreeMeshes.entries()) {
      if (!activeTreeIds.has(id)) {
        this.scene.remove(entry.root);
        this.fallingTreeMeshes.delete(id);
      }
    }

    // Sync Overtaking Avalanche Packed-Snow Boulders tumbling downhill faster than avalanche wall
    const activeBoulderIds = new Set<number>();
    this.boulderTrailAccum += dt;
    const emitDust = this.boulderTrailAccum >= 0.065;
    if (emitDust) this.boulderTrailAccum = 0;

    for (let i = 0; i < this.sim.rollingBoulders.length; i++) {
      const b = this.sim.rollingBoulders[i];
      activeBoulderIds.add(b.id);
      let mesh = this.rollingBoulderMeshes.get(b.id);
      if (!mesh) {
        mesh = createAvalancheSnowBoulder(b.radius, this.materials, b.id * 1.93);
        this.scene.add(mesh);
        this.rollingBoulderMeshes.set(b.id, mesh);
      }
      mesh.visible = !b.hit;
      const by = getTerrainHeight(b.x, b.z) + b.radius * 0.85;
      mesh.position.set(b.x, by, b.z);
      mesh.rotation.set(b.rotX, 0, b.rotZ);
      if (emitDust && !b.hit && Math.abs(b.z - pZ) < 65) {
        this.spawnSprayBurst(b.x, by - b.radius * 0.55, b.z + b.radius * 0.6, 3, 0, b.speed * 0.45);
      }
    }
    for (const [id, mesh] of this.rollingBoulderMeshes.entries()) {
      if (!activeBoulderIds.has(id)) {
        this.scene.remove(mesh);
        this.rollingBoulderMeshes.delete(id);
      }
    }

    // Recycle & align Alpine Slalom Guide Flag pairs strictly to undulating terrain height
    for (let i = 0; i < this.slalomPairs.length; i++) {
      const pair = this.slalomPairs[i];
      if (pair.z > pZ + 28) {
        pair.z -= 260;
      } else if (pair.z < pZ - 232) {
        pair.z += 260;
      }
      const tx = getTrailCenterX(pair.z);
      let flagHalfW = 9.8;
      if (this.sim.gameMode === 'escape' && pair.z < -1790) {
        flagHalfW += Math.min(1, (-1790 - pair.z) / 180) * 6.2;
      }
      const lx = tx - flagHalfW;
      const rx = tx + flagHalfW;
      pair.left.group.position.set(lx, getTerrainHeight(lx, pair.z), pair.z);
      pair.right.group.position.set(rx, getTerrainHeight(rx, pair.z), pair.z);
      const flutter = Math.sin(this.sim.time * (5.5 + this.sim.whiteoutIntensity * 14) + i) *
        (0.08 + this.sim.whiteoutIntensity * 0.25);
      pair.left.pennant.rotation.y = 0.15 + flutter;
      pair.right.pennant.rotation.y = Math.PI - 0.15 + flutter;
    }

    // Sync Forked Path divider rock/snow-monster ridge islands & shortcut entrance signage
    const activeForkIds = new Set<number>();
    for (let i = 0; i < this.sim.forks.length; i++) {
      const f = this.sim.forks[i];
      activeForkIds.add(f.id);
      let fg = this.forkMeshes.get(f.id);
      if (!fg) {
        fg = new THREE.Group();
        const entryTx = getTrailCenterX(f.startZ - 14);
        // Sculpted dividing snow-and-rock ridge spine studded with snow-monster trees
        const ridgeSteps = 10;
        for (let s = 0; s < ridgeSteps; s++) {
          const t = s / (ridgeSteps - 1);
          const rz = f.startZ - 24 - t * (SIM_CONSTANTS.FORK_LENGTH - 48);
          const rx = getTrailCenterX(rz) + f.dividerCenterOffset;
          const ry = getTerrainHeight(rx, rz);

          const mound = new THREE.Mesh(
            new THREE.DodecahedronGeometry(2.15 + (s % 2) * 0.35, 1),
            this.materials.snowSolid
          );
          mound.scale.set(1.05, 0.72, 2.65);
          mound.position.set(rx, ry + 0.15, rz);
          mound.receiveShadow = true;
          mound.castShadow = true;
          fg.add(mound);

          // Cluster snow-monster pines along divider spine so fork reads unmistakably from 100m away
          if (s % 2 === 0 && this.monsterVariants.length > 0) {
            const mv = this.monsterVariants[s % this.monsterVariants.length];
            const treeSnow = new THREE.Mesh(mv.snowGeo, this.materials.snowMonster);
            const treeBr = new THREE.Mesh(mv.branchGeo, this.materials.branchMuted);
            const sc = 0.72 + (s % 3) * 0.14;
            treeSnow.scale.set(sc, sc * 0.95, sc);
            treeBr.scale.set(sc, sc * 0.95, sc);
            treeSnow.position.set(rx, ry - 0.35, rz);
            treeBr.position.set(rx, ry - 0.35, rz);
            treeSnow.castShadow = !this.isSoftwareGl;
            fg.add(treeSnow, treeBr);
          }
        }

        // Vivid Shortcut Entrance marker sign positioned right beside the narrow pine corridor
        const signZ = f.startZ - 14;
        const signX = entryTx + f.shortcutOffsetX;
        const sign = createShortcutSign(this.materials);
        sign.position.set(signX, getTerrainHeight(signX, signZ), signZ);
        fg.add(sign);

        this.scene.add(fg);
        this.forkMeshes.set(f.id, fg);
      }
    }
    for (const [id, fg] of this.forkMeshes.entries()) {
      if (!activeForkIds.has(id)) {
        this.scene.remove(fg);
        this.forkMeshes.delete(id);
      }
    }

    // Smoothly thicken golden-white alpine haze during Brief Whiteout Wind Gusts
    const wo = this.sim.whiteoutIntensity;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = 0.0085 + wo * 0.0375;
      this.workFogColor.copy(this.baseFogColor).lerp(this.whiteoutFogColor, wo);
      this.scene.fog.color.copy(this.workFogColor);
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this.workFogColor);
      }
    }

    // Anchor sky dome & update snow monster trees + berms + record flag flutter
    this.skyDome.position.set(pX, pY, pZ);
    this.updateSnowMonsters();
    this.updateSnowMounds();
    this.recordGate?.updateFlutter(this.sim.time);
    this.villageHandle?.update(this.sim.time);
    for (let i = 0; i < this.rescueFlares.length; i++) {
      const f = this.rescueFlares[i];
      const pulse = 0.86 + Math.sin(this.sim.time * 10.2 + i * 1.7) * 0.12 + Math.cos(this.sim.time * 17.5 + i) * 0.06;
      f.halo.material.opacity = Math.min(1, 0.82 * pulse);
      const sc = 2.25 * pulse;
      f.halo.scale.set(sc, sc, 1);
    }

    // Tight high-res directional shadow frustum tracks player so diagonal tree shadows stay razor crisp
    const targetZ = pZ - 20;
    const targetY = groundBaseY(targetZ);
    this.sunTarget.position.set(pX, targetY, targetZ);
    this.sunLight.position
      .copy(this.sunTarget.position)
      .addScaledVector(this.sunDir, 96);

    // Update billowing white snow avalanche behind player
    this.updateWaveVisuals(dt);
  }

  private updateWaveVisuals(dt: number): void {
    const wz = this.sim.waveZ;
    const wx = getTrailCenterX(wz);
    const wy = getTerrainHeight(wx, wz);
    this.waveGroup.position.set(wx, wy, wz);

    // Rigid-body tumbling matte-white packed snow chunks
    const gravity = 19.5;
    for (let i = 0; i < this.waveChunkCount; i++) {
      const c = this.chunks[i];
      if (!c.active) {
        _pos.set(0, -9999, 0);
        _scale.set(0.001, 0.001, 0.001);
        _quat.identity();
        _mat4.compose(_pos, _quat, _scale);
        this.waveChunksMesh.setMatrixAt(i, _mat4);
        continue;
      }

      if (dt > 0) {
        c.age += dt;
        c.vy -= gravity * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;

        // Bounce lightly off snow surface instead of disappearing into a pit
        const groundY = getTerrainHeight(c.x, c.z) + c.scale * 0.45;
        if (c.y < groundY && c.vy < 0) {
          c.y = groundY;
          c.vy = -c.vy * 0.34;
          c.vx *= 0.85;
          c.vz -= 2.4;
        }

        const drag = Math.exp(-0.22 * dt);
        c.avx *= drag;
        c.avy *= drag;
        c.avz *= drag;
        c.rx += c.avx * dt;
        c.ry += c.avy * dt;
        c.rz += c.avz * dt;
      }

      if (c.age > c.maxAge || c.z > this.sim.waveZ + 22) {
        if (c.fromWave) {
          this.respawnWaveChunk(c, i, false);
        } else {
          c.active = false;
        }
      }

      const fade = THREE.MathUtils.clamp((c.maxAge - c.age) / 0.5, 0.01, 1.0);
      _pos.set(c.x, c.y, c.z);
      _euler.set(c.rx, c.ry, c.rz);
      _quat.setFromEuler(_euler);
      const s = c.scale * fade;
      _scale.set(s * 1.2, s * 0.85, s);
      _mat4.compose(_pos, _quat, _scale);
      this.waveChunksMesh.setMatrixAt(i, _mat4);
    }
    this.waveChunksMesh.instanceMatrix.needsUpdate = true;

    // Towering billowing wall of matte white snow-dust plumes
    for (let i = 0; i < this.waveMistCount; i++) {
      this.waveMistPos[i * 3] += this.waveMistVel[i * 3] * dt;
      this.waveMistPos[i * 3 + 1] += this.waveMistVel[i * 3 + 1] * dt;
      this.waveMistPos[i * 3 + 2] += this.waveMistVel[i * 3 + 2] * dt;
      if (this.waveMistPos[i * 3 + 1] > 21.0) {
        this.waveMistPos[i * 3] = (Math.random() - 0.5) * 52;
        this.waveMistPos[i * 3 + 1] = -1.5 + Math.random() * 4.5;
        this.waveMistPos[i * 3 + 2] = Math.random() * 18 - 2;
      }
    }
    this.waveMistPoints.geometry.attributes.position.needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    if (this.sim.phase === 'playing' && this.sim.grounded) {
      const skidBoost = this.sim.slipAmount * 3.8 + (this.sim.wipeoutPhase !== 'none' ? 3.5 : 0);
      const intensity =
        Math.abs(this.sim.carveAngle) * 2.5 +
        this.sim.brakeAmount * 3.0 +
        skidBoost +
        (this.sim.speed > 26 ? 0.8 : 0.28);
      if (Math.random() < intensity * dt * 20) {
        const dir = -Math.sign(this.sim.carveAngle || 1) * (1.8 + Math.abs(this.sim.carveAngle) * 4.4 + this.sim.slipAmount * 3.2);
        this.spawnSprayBurst(
          this.sim.playerX + (this.sim.carveAngle >= 0 ? -0.22 : 0.22),
          getTerrainHeight(this.sim.playerX, this.sim.playerZ),
          this.sim.playerZ - 0.5,
          this.sim.slipAmount > 0.35 || this.sim.wipeoutPhase !== 'none' ? 4 : 2,
          dir,
          this.sim.speed
        );
      }
    }

    for (let i = 0; i < this.sprayCount; i++) {
      if (this.sprayLife[i] <= 0) continue;
      this.sprayLife[i] -= dt;
      if (this.sprayLife[i] <= 0) {
        this.sprayPos[i * 3 + 1] = -9999;
        continue;
      }
      this.sprayVel[i * 3 + 1] -= 9.5 * dt;
      this.sprayPos[i * 3] += this.sprayVel[i * 3] * dt;
      this.sprayPos[i * 3 + 1] += this.sprayVel[i * 3 + 1] * dt;
      this.sprayPos[i * 3 + 2] += this.sprayVel[i * 3 + 2] * dt;
    }
    this.sprayPoints.geometry.attributes.position.needsUpdate = true;

    const pX = this.sim.playerX;
    const pY = getTerrainHeight(pX, this.sim.playerZ);
    const pZ = this.sim.playerZ;
    this.snowPoints.position.set(pX, pY, pZ);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPos[i * 3 + 1] -= (2.2 + (i % 5) * 0.35) * dt;
      this.snowPos[i * 3] += Math.sin(this.sim.time * 0.9 + i) * 0.45 * dt;
      if (this.sim.phase === 'playing') {
        this.snowPos[i * 3 + 2] += this.sim.speed * 0.5 * dt;
      }
      if (this.snowPos[i * 3 + 1] < -2) this.snowPos[i * 3 + 1] = 16;
      if (this.snowPos[i * 3 + 2] > 18) this.snowPos[i * 3 + 2] = -40;
    }
    this.snowPoints.geometry.attributes.position.needsUpdate = true;

    // Crosswind whiteout snow sheets sweeping diagonally across camera during gusts
    const gustMat = this.gustSnowPoints.material as THREE.PointsMaterial;
    const wo = this.sim.whiteoutIntensity;
    gustMat.opacity = wo * 0.85;
    this.gustSnowPoints.visible = wo > 0.02;
    if (this.gustSnowPoints.visible) {
      this.gustSnowPoints.position.set(pX, pY + 1.5, pZ);
      for (let i = 0; i < this.gustSnowCount; i++) {
        this.gustSnowPos[i * 3] += (22 + wo * 16) * dt;
        this.gustSnowPos[i * 3 + 1] -= (3.2 + wo * 4.5) * dt;
        this.gustSnowPos[i * 3 + 2] += (this.sim.speed * 0.65 + 12) * dt;
        if (this.gustSnowPos[i * 3] > 17) this.gustSnowPos[i * 3] = -17;
        if (this.gustSnowPos[i * 3 + 1] < -2) this.gustSnowPos[i * 3 + 1] = 12;
        if (this.gustSnowPos[i * 3 + 2] > 4) this.gustSnowPos[i * 3 + 2] = -26;
      }
      this.gustSnowPoints.geometry.attributes.position.needsUpdate = true;
    }

    const speedNorm = Math.max(0, Math.min(1, (this.sim.speed - 12) / 28));
    const windMat = this.windLines.material as THREE.LineBasicMaterial;
    windMat.opacity = this.sim.phase === 'playing' ? speedNorm * 0.32 : 0.04;
    this.windLines.position.set(pX, pY + 1.5, pZ);
    for (let i = 0; i < this.windLineCount; i++) {
      const adv = (this.windLineSpeed[i] + this.sim.speed * 0.9) * dt;
      this.windLinePos[i * 6 + 2] += adv;
      this.windLinePos[i * 6 + 5] += adv;
      if (this.windLinePos[i * 6 + 2] > 4) {
        this.resetWindStreak(i, false);
      }
    }
    this.windLines.geometry.attributes.position.needsUpdate = true;
  }

  private updateCameraAndEquipment(dt: number, input: InputState): void {
    const pZ = this.sim.playerZ;
    const pY = groundBaseY(pZ) + this.sim.playerY;

    if (this.sim.phase === 'title') {
      // Low golden-hour ski-run vista mirroring the attached reference photo framing:
      // snow monsters framing left & right, long diagonal periwinkle shadows crossing the groomed snow,
      // warm peach-gold & hazy lavender sunset sky glowing directly above the distant treeline.
      const t = this.sim.time;
      this.skisGroup.visible = false;
      this.polesGroup.visible = false;
      const camX = getTrailCenterX(pZ) + Math.sin(t * 0.2) * 1.4;
      const camY = getTerrainHeight(camX, pZ + 1.5) + 2.15 + Math.sin(t * 0.3) * 0.14;
      this.playerRig.position.set(camX, camY, pZ + 1.5);
      this.playerRig.rotation.set(0, 0, 0);
      this.cameraHead.position.set(0, 0, 0);
      this.cameraHead.rotation.set(0, 0, 0);
      this.camera.rotation.set(0, 0, 0);
      const lookZ = pZ - 76;
      const lookX = getTrailCenterX(lookZ) + Math.sin(t * 0.15) * 1.2;
      const lookY = getTerrainHeight(lookX, lookZ) + 4.8;
      this.camera.lookAt(lookX, lookY, lookZ);
      return;
    }

    this.skisGroup.visible = true;
    this.polesGroup.visible = true;

    // Wipeout drop & scramble curve (0 = standing, 1 = flat sliding on snow)
    let wipeoutDrop = 0;
    let wipeoutRoll = 0;
    let wipeoutPitch = 0;
    if (this.sim.wipeoutPhase !== 'none') {
      const slideDur = SIM_CONSTANTS.WIPEOUT_SLIDE_DURATION;
      const getUpDur = Math.max(0.32, SIM_CONSTANTS.WIPEOUT_GETUP_DURATION - this.sim.wipeoutTapBoost * 0.45);
      const wt = this.sim.wipeoutTimer;
      if (wt < slideDur) {
        const p = wt / slideDur;
        wipeoutDrop = Math.min(1, p * 4.5);
        wipeoutRoll = this.sim.wipeoutRollDir * Math.sin(p * Math.PI * 1.45) * 0.72;
        wipeoutPitch = -0.26 * Math.sin(Math.min(1, p * 2.0) * Math.PI * 0.5);
      } else {
        const p = Math.min(1, (wt - slideDur) / getUpDur);
        const ease = 1 - p * p;
        wipeoutDrop = ease;
        wipeoutRoll = this.sim.wipeoutRollDir * 0.34 * Math.sin(ease * Math.PI * 0.5);
        wipeoutPitch = -0.18 * ease;
      }
    }

    const crashP = this.sim.crashActive
      ? Math.min(1, this.sim.crashBurialTimer / SIM_CONSTANTS.CRASH_BURIAL_DURATION)
      : 0;

    // VR Comfort Mode: never violently roll/spin the XR camera — smoothly drop playerRig toward snow level
    const vrRigDrop = this.inVr ? wipeoutDrop * 0.96 + crashP * 1.15 : 0;
    this.playerRig.position.set(this.sim.playerX, pY - vrRigDrop, pZ);

    const bob =
      this.sim.grounded && this.sim.wipeoutPhase === 'none'
        ? Math.sin(this.sim.distance * 0.85) * 0.028 + Math.sin(this.sim.time * 2.4) * 0.012
        : 0;
    const eyeY = this.inVr
      ? SIM_CONSTANTS.EYE_HEIGHT
      : Math.max(
          0.32,
          SIM_CONSTANTS.EYE_HEIGHT -
            this.sim.tuckAmount * SIM_CONSTANTS.TUCK_EYE_DROP -
            this.sim.landingSquash * 0.28 -
            wipeoutDrop * 1.28 -
            crashP * 1.32 +
            bob
        );

    this.cameraHead.position.set(0, eyeY, 0);

    const edgeTilt = -this.sim.carveAngle * 0.44;
    const brakeWedge = this.sim.brakeAmount * 0.34;
    const airPitch = this.sim.grounded ? 0 : THREE.MathUtils.clamp(this.sim.velY * 0.03, -0.22, 0.26);
    const deepSnowSink = this.sim.inDeepSnow ? -0.11 : 0;

    this.skisGroup.position.set(0, deepSnowSink, 0);
    this.skisGroup.rotation.x = -this.slopePitch + airPitch;
    if (crashP > 0) {
      // Tier 4 Fatal Crash: skis detach & tumble physically forward ahead of camera
      this.leftSki.position.set(-0.22 - crashP * 0.85, 0.04 + Math.sin(crashP * Math.PI) * 1.25, -0.18 - crashP * 6.4);
      this.rightSki.position.set(0.22 + crashP * 0.72, 0.04 + Math.sin(crashP * Math.PI) * 1.05, -0.18 - crashP * 5.8);
      this.leftSki.rotation.set(-crashP * 6.2, crashP * 2.4, crashP * 3.8);
      this.rightSki.rotation.set(-crashP * 5.1, -crashP * 2.8, -crashP * 4.2);
    } else if (wipeoutDrop > 0.02) {
      // Tier 2 Wipeout: skis flop/cross awkwardly in front of the player
      this.leftSki.position.set(-0.14 + wipeoutDrop * 0.08, 0.05 + wipeoutDrop * 0.14, -0.18 - wipeoutDrop * 0.2);
      this.rightSki.position.set(0.14 - wipeoutDrop * 0.09, 0.08 + wipeoutDrop * 0.18, -0.18 - wipeoutDrop * 0.12);
      this.leftSki.rotation.set(wipeoutDrop * 0.45, -wipeoutDrop * 0.58 + Math.sin(this.sim.time * 12) * 0.14 * wipeoutDrop, edgeTilt + wipeoutDrop * 0.65);
      this.rightSki.rotation.set(-wipeoutDrop * 0.32, wipeoutDrop * 0.64 - Math.cos(this.sim.time * 11) * 0.14 * wipeoutDrop, edgeTilt - wipeoutDrop * 0.55);
    } else {
      // Realistic ski yaw reflecting separated heading direction vs travel drift
      const skiYaw = -this.sim.headingYaw * 0.28;
      this.leftSki.rotation.set(0, -brakeWedge + skiYaw, edgeTilt);
      this.rightSki.rotation.set(0, brakeWedge + skiYaw, edgeTilt);
      this.leftSki.position.set(-0.18 - this.sim.brakeAmount * 0.08, 0.02, -0.18);
      this.rightSki.position.set(0.18 + this.sim.brakeAmount * 0.08, 0.02, -0.18);
    }

    const poleSwing = Math.sin(this.sim.distance * 0.6) * 0.04;
    const tuckPole = this.sim.tuckAmount * 0.34;
    // Dynamic 3D pole-push thrust animation: plant forward/down -> thrust back -> recover
    let pushPitch = 0;
    let pushZ = 0;
    let pushY = 0;
    let pushSpread = 0;
    if (this.sim.polePushAnimTimer > 0) {
      const p = 1 - this.sim.polePushAnimTimer / SIM_CONSTANTS.POLE_PUSH_ANIM_DURATION;
      if (p < 0.3) {
        const k = p / 0.3;
        pushPitch = k * 0.42; // lift grips / angle tips down into snow
        pushZ = -k * 0.14;
        pushY = k * 0.06;
        pushSpread = k * 0.04;
      } else if (p < 0.72) {
        const k = (p - 0.3) / 0.42;
        pushPitch = 0.42 - k * 1.18; // swing poles hard backward pushing player forward
        pushZ = -0.14 + k * 0.44;
        pushY = 0.06 - k * 0.22;
        pushSpread = 0.04 + k * 0.07;
      } else {
        const k = (p - 0.72) / 0.28;
        const ease = 1 - k * k;
        pushPitch = -0.76 * ease;
        pushZ = 0.3 * ease;
        pushY = -0.16 * ease;
        pushSpread = 0.11 * ease;
      }
    }
    this.leftPole.position.set(-0.48 - pushSpread - wipeoutDrop * 0.18, 1.18 - wipeoutDrop * 0.35, -0.36);
    this.rightPole.position.set(0.48 + pushSpread + wipeoutDrop * 0.16, 1.18 - wipeoutDrop * 0.32, -0.36);
    this.leftPole.rotation.set(
      -0.68 - tuckPole + poleSwing + pushPitch + wipeoutDrop * 0.85,
      0.24 - wipeoutDrop * 0.5,
      0.34 + edgeTilt * 0.4 + wipeoutDrop * 0.65
    );
    this.rightPole.rotation.set(
      -0.68 - tuckPole - poleSwing + pushPitch + wipeoutDrop * 0.75,
      -0.24 + wipeoutDrop * 0.55,
      -0.34 + edgeTilt * 0.4 - wipeoutDrop * 0.62
    );
    this.polesGroup.position.set(
      0,
      -this.sim.tuckAmount * 0.22 - this.sim.landingSquash * 0.14 + pushY - crashP * 0.85,
      pushZ
    );

    const targetLookBehind = input.lookBehind ? Math.PI : 0;
    this.lookBehindAngle += (targetLookBehind - this.lookBehindAngle) * (1 - Math.exp(-24 * dt));

    if (!this.inVr) {
      const shakePower = this.sim.trauma * this.sim.trauma;
      const shakeX = Math.sin(this.sim.time * 52) * shakePower * 0.15;
      const shakeY = Math.cos(this.sim.time * 61) * shakePower * 0.13;
      const carveRoll = -this.sim.carveAngle * 0.065;

      const lookBackBlend = this.lookBehindAngle / Math.PI;
      const pitch =
        this.freePitch +
        lookBackBlend * 0.38 -
        this.slopePitch * (1 - lookBackBlend * 1.15) +
        wipeoutPitch -
        crashP * 0.28;

      this.cameraHead.rotation.order = 'YXZ';
      this.cameraHead.rotation.set(
        pitch + shakeY,
        this.freeYaw + this.lookBehindAngle + shakeX,
        (carveRoll + wipeoutRoll + crashP * this.sim.wipeoutRollDir * 0.52) * (1 - lookBackBlend)
      );
      this.camera.rotation.set(0, 0, 0);

      const targetFov =
        70 +
        Math.max(0, (this.sim.speed - 18) * 0.68) +
        this.sim.tuckAmount * 3.5 +
        (this.sim.boostTimer > 0 ? 5.5 : 0) -
        (this.sim.inDeepSnow ? 2.8 : 0);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-6 * dt));
        this.camera.updateProjectionMatrix();
      }
    } else {
      this.cameraHead.rotation.set(0, 0, 0);
    }
  }

  private consumeSimEvents(): void {
    for (let i = 0; i < this.sim.events.length; i++) {
      const ev = this.sim.events[i];
      switch (ev.type) {
        case 'crack':
          this.audio.playIceCrack(ev.intensity);
          break;
        case 'slab_break':
          this.audio.playSlabBreak(ev.intensity);
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z), ev.z, 10, 0, 4);
            this.spawnSnowBreakChunks(ev.x, ev.z, 4);
          }
          break;
        case 'jump':
          this.audio.playJump();
          break;
        case 'ramp_launch':
          this.audio.playRampLaunch();
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 1.0, ev.z, 14, 0, this.sim.speed);
          }
          break;
        case 'land':
          this.audio.playLand(ev.intensity);
          this.callbacks.onGoggleSplash?.('land', Math.max(0.45, ev.intensity));
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z), ev.z, 14, 0, this.sim.speed * 0.6);
          }
          break;
        case 'obstacle_hit':
          this.audio.playObstacleHit();
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.5, ev.z, 18, 0, 8);
          }
          break;
        case 'near_miss':
          this.audio.playNearMiss(ev.combo ?? 2);
          this.callbacks.onGoggleSplash?.('near_miss', 1);
          if (ev.x !== undefined && ev.z !== undefined) {
            if (ev.source === 'tree') {
              this.spawnTreeSnowShake(ev.x, ev.z, 26);
            } else {
              this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.4, ev.z, 18, 0, 10);
            }
          }
          break;
        case 'new_record':
          this.audio.playNewRecord();
          this.spawnSprayBurst(this.sim.playerX - 1.8, this.sim.playerY + 0.8, this.sim.playerZ - 1.5, 10, -2.0, 10);
          this.spawnSprayBurst(this.sim.playerX + 1.8, this.sim.playerY + 0.8, this.sim.playerZ - 1.5, 10, 2.0, 10);
          break;
        case 'pole_push':
          this.audio.playPolePush();
          {
            const gy = getTerrainHeight(this.sim.playerX, this.sim.playerZ - 0.5);
            this.spawnSprayBurst(this.sim.playerX - 0.68, gy, this.sim.playerZ - 0.55, 8, -1.6, this.sim.speed * 0.35);
            this.spawnSprayBurst(this.sim.playerX + 0.68, gy, this.sim.playerZ - 0.55, 8, 1.6, this.sim.speed * 0.35);
          }
          break;
        case 'tree_crack':
          this.audio.playTreeCrack();
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnTreeSnowShake(ev.x, ev.z, 28);
          }
          break;
        case 'tree_fall_land':
          this.audio.playTreeThud();
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.4, ev.z, 24, 0, 8);
          }
          break;
        case 'duck_under':
          this.audio.playDuckWhoosh();
          break;
        case 'clean_jump':
          this.audio.playCleanJump();
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.5, ev.z, 12, 0, this.sim.speed * 0.5);
          }
          break;
        case 'boulder_hit':
          this.audio.playObstacleHit();
          this.callbacks.onGoggleSplash?.('land', 1.0);
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.8, ev.z, 28, 0, 12);
          }
          break;
        case 'deep_snow_enter': {
          this.audio.playDeepSnowPlow(ev.intensity);
          this.callbacks.onGoggleSplash?.('land', Math.min(1, 0.7 + ev.intensity * 0.3));
          // Dense 3D powder explosion erupting straight upward off ski tips across lower camera view
          this.spawnSkiTipPowderExplosion(ev.intensity);
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.35, ev.z, 26, 0, this.sim.speed * 0.55);
          }
          // Stackable organic snow splatter on goggles (Desktop 2D Canvas OR VR camera-attached CanvasTexture)
          const impactKmh = Math.round(ev.intensity * 22 * 3.6);
          if (this.inVr) {
            this.vrSplatterSystem.addSplatter(ev.intensity, impactKmh);
            this.vrSplatterTex.needsUpdate = true;
            this.vrSplatterMesh.visible = true;
          } else {
            this.callbacks.onSnowSplatter?.(ev.intensity, impactKmh);
          }
          break;
        }
        case 'wipeout_start':
          this.audio.playWipeoutThud();
          this.callbacks.onGoggleSplash?.('near_miss', 1.0);
          this.callbacks.onGoggleSplash?.('land', 1.0);
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.4, ev.z, 32, 0, 10);
          }
          break;
        case 'glancing_hit':
          this.audio.playGlancingHit();
          this.callbacks.onGoggleSplash?.('near_miss', 1.0);
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnTreeSnowShake(ev.x, ev.z, 24);
          }
          break;
        case 'stumble':
          this.audio.playStumble();
          this.callbacks.onGoggleSplash?.('land', 0.85);
          break;
        case 'fatal_crash':
          this.audio.playFatalCrash();
          this.callbacks.onGoggleSplash?.('near_miss', 1.0);
          this.callbacks.onGoggleSplash?.('land', 1.0);
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.6, ev.z, 38, 0, 12);
          }
          break;
        case 'victory_start':
          this.audio.playVictoryFanfare();
          if (ev.x !== undefined && ev.z !== undefined) {
            this.spawnSprayBurst(ev.x, getTerrainHeight(ev.x, ev.z) + 0.5, ev.z, 34, 0, this.sim.speed * 0.65);
          }
          this.emitHud(true);
          break;
        case 'victory':
          document.exitPointerLock?.();
          document.body.dataset.state = 'victory';
          if (this.sim.bestEscapeTime > 0) {
            this.bestEscapeTimes[this.selectedDifficulty] = this.sim.bestEscapeTime;
            try {
              localStorage.setItem(
                BEST_TIME_KEY(this.selectedDifficulty),
                String(this.sim.bestEscapeTime)
              );
            } catch {
              // ignore storage quota errors
            }
          }
          this.emitHud(true);
          break;
        case 'gameover':
          document.exitPointerLock?.();
          this.audio.playGameOver();
          document.body.dataset.state = 'gameover';
          if (this.sim.gameMode === 'endless') {
            this.bestDistances[this.selectedDifficulty] = this.sim.bestDistance;
            try {
              localStorage.setItem(
                BEST_DIST_KEY(this.selectedDifficulty),
                String(this.sim.bestDistance)
              );
              if (this.selectedDifficulty === 'extreme') {
                localStorage.setItem(BEST_STORAGE_KEY, String(this.sim.bestDistance));
              }
            } catch {
              // ignore storage quota errors
            }
          }
          this.emitHud(true);
          break;
      }
    }
  }

  private emitHud(force = false): void {
    const stats = getStatsSnapshot(this.sim);
    stats.lookingBehind =
      this.lookBehindHeld || this.lookBehindToggle || this.touchLookBackHeld;
    const snapshot: HudSnapshot = {
      ...stats,
      phase: this.sim.phase,
      mode: this.mode,
      muted: this.audio.isMuted(),
      masterVolume: this.audio.getMasterVolume(),
      mouseSensitivity: this.mouseSensitivity,
      invertLookY: this.invertLookY,
      touchControlsMode: this.touchControlsMode,
      touchControlsVisible: resolveTouchControlsVisible(
        this.touchControlsMode,
        this.isMobileDevice,
        this.inVr
      ),
      gogglesEnabled: this.gogglesEnabled,
      vrSupported: this.vrSupported,
      inVr: this.inVr,
      pointerLocked: this.pointerLocked,
      tucking: this.sim.tuckAmount > 0.35,
      braking: this.sim.brakeAmount > 0.35,
    };
    if (force || this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.callbacks.onHudUpdate(snapshot);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!this.running) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    const input = this.sampleInput();
    stepSimulation(this.sim, input, dt);

    // Track WebXR hand-controller downward/backward swing velocity to physically trigger pole-push boost
    if (this.inVr && this.sim.phase === 'playing' && dt > 0.002) {
      let swingDetected = false;
      for (let i = 0; i < this.xrControllers.length; i++) {
        const ctrl = this.xrControllers[i];
        const curr = ctrl.position;
        if (curr.lengthSq() < 1e-6) continue;
        const prev = this.prevXrCtrlPos[i];
        if (prev) {
          const vy = (curr.y - prev.y) / dt;
          const vz = (curr.z - prev.z) / dt; // +Z is backward toward player/rear
          if ((vy < -1.05 && vz > 0.45) || vz > 1.35 || vy < -1.55) {
            swingDetected = true;
          }
          prev.copy(curr);
        } else {
          this.prevXrCtrlPos[i] = curr.clone();
        }
      }
      if (swingDetected) {
        if (this.sim.wipeoutPhase !== 'none') {
          triggerWipeoutTap(this.sim);
        } else {
          triggerPolePush(this.sim);
        }
      }
    }

    this.checkTreeNearMisses();
    this.consumeSimEvents();

    if (this.sim.phase === 'playing') {
      this.trailAccum += dt;
      if (this.trailAccum >= 0.036) {
        this.trailAccum = 0;
        this.pushTrailSample();
      }
      if (this.sim.victoryActive && this.sim.speed > 1.2) {
        this.victorySprayAccum += dt;
        if (this.victorySprayAccum >= 0.055) {
          this.victorySprayAccum = 0;
          const vy = getTerrainHeight(this.sim.playerX, this.sim.playerZ) + 0.18;
          this.spawnSprayBurst(this.sim.playerX - 0.55, vy, this.sim.playerZ - 0.7, 7, -2.5, this.sim.speed * 0.4);
          this.spawnSprayBurst(this.sim.playerX + 0.55, vy, this.sim.playerZ - 0.7, 7, 2.5, this.sim.speed * 0.4);
        }
      }
    }

    this.syncWorldVisuals(dt);
    this.updateParticles(dt);
    this.updateCameraAndEquipment(dt, input);

    // Drive Desktop wind-shear speed & lazy WebXR VR snow-splatter CanvasTexture updates
    const currSpeedKmh = this.sim.speed * 3.6;
    if (this.inVr) {
      if (this.vrSplatterSystem.hasActive()) {
        const res = this.vrSplatterSystem.step(dt, currSpeedKmh);
        if (res.changed) {
          this.vrSplatterTex.needsUpdate = true;
        }
        this.vrSplatterMesh.visible = res.active;
      } else {
        this.vrSplatterMesh.visible = false;
      }
    } else {
      this.vrSplatterMesh.visible = false;
      this.callbacks.onSnowSplatterSpeed?.(currSpeedKmh);
    }

    const gap = Math.max(0, this.sim.waveZ - this.sim.playerZ);
    // Mist/frost droplets hit ski goggles periodically when avalanche closes within 20m
    if (this.sim.phase === 'playing' && gap <= SIM_CONSTANTS.GOGGLE_AVALANCHE_DIST) {
      const closeness = Math.max(0, Math.min(1, 1 - gap / SIM_CONSTANTS.GOGGLE_AVALANCHE_DIST));
      const splashInterval = 0.9 - closeness * 0.48;
      this.goggleAvalancheAccum += dt;
      if (this.goggleAvalancheAccum >= splashInterval) {
        this.goggleAvalancheAccum = 0;
        this.callbacks.onGoggleSplash?.('avalanche', 0.35 + closeness * 0.65);
      }
    } else {
      this.goggleAvalancheAccum = 0;
    }

    // Compute closest overtaking rear boulder directional audio params
    let boulderProx = 0;
    let boulderPan = 0;
    for (let i = 0; i < this.sim.rollingBoulders.length; i++) {
      const b = this.sim.rollingBoulders[i];
      if (b.hit) continue;
      const dZ = b.z - this.sim.playerZ;
      if (dZ > -6 && dZ < 58) {
        const p = Math.max(0, Math.min(1, 1 - Math.abs(dZ) / 58));
        if (p > boulderProx) {
          boulderProx = p;
          boulderPan = Math.max(-0.9, Math.min(0.9, (b.x - this.sim.playerX) / 5.5));
        }
      }
    }

    this.audio.updateContinuous({
      playing: this.sim.phase === 'playing',
      speedNorm: Math.max(0, Math.min(1, (this.sim.speed - 6) / 34)),
      carveAmount: this.sim.victoryActive ? Math.min(1, this.sim.speed / 14) : Math.abs(this.sim.carveAngle),
      onIce: false,
      grounded: this.sim.grounded,
      dangerProximity: this.sim.victoryActive ? 0 : Math.max(0, Math.min(1, 1 - gap / 32)),
      waveGap: this.sim.victoryActive ? 99 : gap,
      boulderProximity: this.sim.victoryActive ? 0 : boulderProx,
      boulderPan,
      whiteoutIntensity: this.sim.whiteoutIntensity,
      skidIntensity: this.sim.slipAmount,
      inDeepSnow: this.sim.inDeepSnow,
      onHardpack: this.sim.onHardpack,
      glancingMuffle: Math.min(1, this.sim.glancingTimer / 1.4),
      lookingBehind: this.lookBehindAngle > Math.PI * 0.45,
      time: this.sim.time,
    });

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    this.emitHud(false);
  };

  private loop(): void {
    if (this.isSoftwareGl) {
      const step = () => {
        if (!this.running) return;
        this.tick(performance.now());
        this.afterDraw(step);
      };
      this.frameId = requestAnimationFrame(step);
    } else {
      this.renderer.setAnimationLoop((time) => {
        if (!this.running) return;
        this.tick(time);
      });
    }
  }

  public dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.audio.dispose();
    this.textures.dispose();
    this.materials.dispose();
    this.vrSplatterTex.dispose();
    this.vrSplatterMesh.geometry.dispose();
    (this.vrSplatterMesh.material as THREE.Material).dispose();
    this.terrainGeo.dispose();
    this.fractureGeo.dispose();
    this.moundMesh.geometry.dispose();
    this.waveChunksMesh.geometry.dispose();
    if (this.recordGate) {
      this.scene.remove(this.recordGate.group);
      this.recordGate.dispose();
      this.recordGate = null;
    }
    if (this.villageHandle) {
      this.scene.remove(this.villageHandle.group);
      this.villageHandle.dispose();
      this.villageHandle = null;
    }
    this.warmGlowTex?.dispose();
    this.warmGlowTex = null;
    for (const mv of this.monsterVariants) {
      mv.snowGeo.dispose();
      mv.branchGeo.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
