import { insetFraming, type ViewInset } from './viewInset';
import { appState } from '../state/appState';
import {
  INSTANCE_STRIDE_BYTES,
  packInstancedBatches,
  type PbrMaterial,
} from './pbrMaterials';
import {
  type ExhaustParticleSystem,
  PARTICLE_FLOATS,
  PARTICLE_STRIDE_BYTES,
} from './particleSystem';

export type MeshType =
  | 'box'
  | 'bevelBox'
  | 'cyl'
  | 'hollowCyl'
  | 'cone'
  | 'hex'
  | 'camLobe'
  | 'gear'
  | 'torus'
  | 'sphere'
  | 'spring'
  | 'crankWeb'
  | 'impeller';

export interface MeshData {
  pos: number[] | Float32Array;
  norm: number[] | Float32Array;
  idx: number[] | Uint16Array;
}

export interface MeshBuffer {
  posBuf: WebGLBuffer | null;
  normBuf: WebGLBuffer | null;
  idxBuf: WebGLBuffer | null;
  count: number;
}

export type MeshDictionary = Record<MeshType, MeshBuffer>;

export type Color4 = [number, number, number, number] | number[];
export type Spec2 = [number, number] | number[];
export type Vec3 = [number, number, number] | number[];

export interface PartInspectMeta {
  id: string;
  namePt: string;
  nameEn: string;
  sizePt: string;
  sizeEn: string;
  matPt: string;
  matEn: string;
  explode?: Vec3;
}

export interface ScenePart {
  type: MeshType;
  model: Float32Array;
  color: Color4;
  spec: Spec2;
  normMat?: Float32Array;
  clipSide?: string | null;
  clipLim?: number;
  meta?: PartInspectMeta;
  /** Generated mesh in world coordinates, drawn instead of `type`. */
  mesh?: MeshBuffer;
  /** Boxes that stand in for `mesh` when picking with the mouse. */
  hoverBoxes?: Float32Array[];
  cut?: SectionCut;
  /** Colour of the exposed section; defaults to a lighter shade of `color`. */
  section?: Color4;
  /** Optional explicit PBR parameters used when CAD Realism mode is active. */
  pbr?: PbrMaterial;
}

export interface InstancedBatchBuffer {
  type: MeshType;
  clipSide: string | null;
  clipLim: number;
  count: number;
  vbo: WebGLBuffer | null;
}

interface InstancedProgramLocations {
  aPos: number;
  aNorm: number;
  aInstRow0: number;
  aInstRow1: number;
  aInstRow2: number;
  aInstColor: number;
  aInstPbr: number;
  uViewProj: WebGLUniformLocation | null;
  uCamPos: WebGLUniformLocation | null;
  uCinematic: WebGLUniformLocation | null;
  uUsePbr: WebGLUniformLocation | null;
  uExposure: WebGLUniformLocation | null;
}

/** Up to two planes that slice closed solids open; shared by every part they apply to. */
export interface SectionCut {
  /** [nx, ny, nz, w]: points with n · p > w are removed. All zeros removes nothing. */
  planes: number[][];
}

export interface CamState {
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
}

export interface PointerState {
  x: number;
  y: number;
  button: number;
  shift: boolean;
}

export interface UniformLocations {
  aPos: number;
  aNorm: number;
  uViewProj: WebGLUniformLocation | null;
  uModel: WebGLUniformLocation | null;
  uNormalMat: WebGLUniformLocation | null;
  uColor: WebGLUniformLocation | null;
  uSpec: WebGLUniformLocation | null;
  uCamPos: WebGLUniformLocation | null;
  uLowPerf: WebGLUniformLocation | null;
  uCinematic: WebGLUniformLocation | null;
  uCadRealism: WebGLUniformLocation | null;
  uExposure: WebGLUniformLocation | null;
  uClipA: WebGLUniformLocation | null;
  uClipB: WebGLUniformLocation | null;
  uSection: WebGLUniformLocation | null;
}

/** Rounds the inner corners of a pipe path. */
export function filletPath(points: Vec3[], maxFil = 0.24): Vec3[] {
  const curvePts = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const pPrev = points[i - 1];
    const pCurr = points[i];
    const pNext = points[i + 1];
    const d1x = pCurr[0] - pPrev[0];
    const d1y = pCurr[1] - pPrev[1];
    const d1z = pCurr[2] - pPrev[2];
    const d2x = pNext[0] - pCurr[0];
    const d2y = pNext[1] - pCurr[1];
    const d2z = pNext[2] - pCurr[2];
    const l1 = Math.hypot(d1x, d1y, d1z);
    const l2 = Math.hypot(d2x, d2y, d2z);
    if (l1 > 0.04 && l2 > 0.04) {
      const f = Math.min(maxFil, l1 * 0.32, l2 * 0.32);
      const q0: Vec3 = [
        pCurr[0] - (d1x / l1) * f,
        pCurr[1] - (d1y / l1) * f,
        pCurr[2] - (d1z / l1) * f,
      ];
      const q1: Vec3 = [
        pCurr[0] + (d2x / l2) * f,
        pCurr[1] + (d2y / l2) * f,
        pCurr[2] + (d2z / l2) * f,
      ];
      for (let st = 0; st <= 3; st++) {
        const t = st / 3;
        const it = 1 - t;
        curvePts.push([
          it * it * q0[0] + 2 * it * t * pCurr[0] + t * t * q1[0],
          it * it * q0[1] + 2 * it * t * pCurr[1] + t * t * q1[1],
          it * it * q0[2] + 2 * it * t * pCurr[2] + t * t * q1[2],
        ]);
      }
    } else {
      curvePts.push(pCurr);
    }
  }
  curvePts.push(points[points.length - 1]);
  return curvePts;
}

export abstract class BaseMotor3DViewer {
  public readonly canvas: HTMLCanvasElement;
  public gl: WebGLRenderingContext | null;
  public prog: WebGLProgram | null = null;
  public loc!: UniformLocations;
  public meshes!: MeshDictionary;
  public hiMeshes: MeshDictionary | null = null;
  public loMeshes: MeshDictionary | null = null;

  public cutaway = true;
  public autoRotate = false;
  public defaultCam: CamState;
  public cam: CamState;
  public targetCam: CamState;
  public baseDist = 7.4;
  public sceneCenterX = 0;
  private currentBaseDist = 7.4;
  private currentSceneCenterX = 0;
  private framingInitialized = false;

  public crankAngle = 0;
  public lastTime = performance.now();
  public pointers = new Map<number, PointerState>();
  public lastPinchDist = 0;

  public staticOpaque: ScenePart[] = [];
  public staticTrans: ScenePart[] = [];
  public envOpaque: ScenePart[] = [];
  public envBatches: InstancedBatchBuffer[] = [];
  private instExt: ANGLE_instanced_arrays | null = null;
  private instProg: WebGLProgram | null = null;
  private instLoc: InstancedProgramLocations | null = null;
  private particleProg: WebGLProgram | null = null;
  private particleLoc: {
    aPosSize: number;
    aColor: number;
    aMeta: number;
    uViewProj: WebGLUniformLocation | null;
    uScalePx: WebGLUniformLocation | null;
  } | null = null;
  private particleVbo: WebGLBuffer | null = null;
  private particleVboCapFloats = 0;
  private _lastColor = [NaN, NaN, NaN, NaN];
  private _lastSpec = [NaN, NaN];
  private _pointerInsideCanvas = false;

  public _normTmp = new Float32Array(9);
  public _boundMesh: MeshBuffer | null = null;
  public _staticSorted = false;
  public _needsRender = true;
  protected sceneCenterY = 0;
  protected sceneAspect = 1.35;
  /** Off until setViewInset is called: steam and jet keep their framing. */
  private fitFreeArea = false;
  private viewInset: ViewInset = { left: 0, right: 0, bottom: 0 };
  private targetInset: ViewInset = { left: 0, right: 0, bottom: 0 };
  private cssWidth = 0;
  private cssHeight = 0;
  public _lastFrameMs = 0;
  public _lastRafMs = 0;
  public _rafStepMs = 16.7;
  public _loopPaused = false;
  public _lastDynoRpm = -999;

  public assemblyAnimActive = false;
  public assemblyProgress = 1.0;
  public assemblyStage = 3;
  private assemblyStartMs = 0;
  private assemblyDurationMs = 10500;
  private _animModelTmp = new Float32Array(16);
  private _animNormTmp = new Float32Array(9);
  private assemblyCallbacks?: {
    onProgress?: (progress: number, stage: number) => void;
    onComplete?: () => void;
  };

  public explodedView = false;
  public explodeProgress = 0.0;
  protected currentInspectMeta: PartInspectMeta | null = null;
  protected currentCut: SectionCut | null = null;
  private activeCut: number[][] | null = null;
  private hoverPool: Array<{
    type: MeshType;
    model: Float32Array;
    meta: PartInspectMeta;
    cut: number[][] | null;
  }> = [];
  private hoverCount = 0;
  private lastViewProj: Float32Array | null = null;
  private _savedViewProj = new Float32Array(16);
  private _invMatTmp = new Float32Array(16);
  private _frameMatPool: Float32Array[] = [];
  private _frameMatCursor = 0;
  private _useFrameMatPool = false;
  private hoverCallback?: (meta: PartInspectMeta | null, clientX: number, clientY: number) => void;
  private _explodeModelTmp = new Float32Array(16);
  private _explodeNormTmp = new Float32Array(9);
  /** Drawn by another viewer inside its own scene (see drawAt): no events, loop or studio of its own. */
  protected readonly embedded: boolean;
  private hostFrame: { eye: Vec3; viewProj: Float32Array; scale: number } | null = null;

  private readonly stageId: string;
  private readonly dashboardMainId: string;

  constructor(canvas: HTMLCanvasElement, stageId: string, dashboardMainId: string, embedded = false) {
    this.canvas = canvas;
    this.embedded = embedded;
    this.stageId = stageId;
    this.dashboardMainId = dashboardMainId;
    this.gl = (canvas.getContext('webgl', { antialias: true, alpha: true, stencil: true }) ||
      canvas.getContext('experimental-webgl', {
        antialias: true,
        alpha: true,
      })) as WebGLRenderingContext | null;

    const isDesktop = window.innerWidth > 1020;
    this.defaultCam = {
      yaw: -0.66,
      pitch: 0.4,
      zoom: 1.0,
      panX: 0.0,
      panY: isDesktop ? 0.04 : 0.12,
    };
    this.cam = { ...this.defaultCam };
    this.targetCam = { ...this.defaultCam };
  }

  protected initBase(): void {
    if (this.gl) {
      this.initGL();
    }
    if (this.embedded) {
      // The host asks which part is under the mouse, so parts must be recorded
      this.hoverCallback = () => {};
      this.rebuildScene();
      return;
    }
    this.bindEvents();
    this.rebuildScene();
    this.currentBaseDist = this.baseDist;
    this.currentSceneCenterX = this.sceneCenterX;
    this.framingInitialized = true;
    this.resize();
    this.loop(performance.now());
  }

  public abstract rebuildScene(): void;
  public abstract rebuildEnv(): void;
  public abstract renderGL(): void;
  public abstract loop(now: number): void;

  public initGL(): void {
    const gl = this.gl;
    if (!gl) return;

    const pbrLibGlsl = `
      float pbrD_GGX(float NdotH, float rough) {
        float a = max(0.04, rough * rough);
        float a2 = a * a;
        float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
        return a2 / max(3.14159265 * d * d, 1e-4);
      }
      float pbrG_Smith(float NdotV, float NdotL, float rough) {
        float r = rough + 1.0;
        float k = (r * r) * 0.125;
        float gv = NdotV / max(NdotV * (1.0 - k) + k, 1e-4);
        float gl = NdotL / max(NdotL * (1.0 - k) + k, 1e-4);
        return gv * gl;
      }
      vec3 pbrF_Schlick(float cosT, vec3 F0) {
        return F0 + (vec3(1.0) - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
      }
      vec3 pbrEvalLight(vec3 N, vec3 V, vec3 L, vec3 rad, vec3 albLin, float metal, float rough, float cc, vec3 F0) {
        float NdotL = max(dot(N, L), 0.0);
        if (NdotL <= 0.0) return vec3(0.0);
        float NdotV = max(dot(N, V), 1e-4);
        vec3 H = normalize(L + V);
        float NdotH = max(dot(N, H), 0.0);
        float HdotV = max(dot(H, V), 0.0);
        float D = pbrD_GGX(NdotH, rough);
        float G = pbrG_Smith(NdotV, NdotL, rough);
        vec3 F = pbrF_Schlick(HdotV, F0);
        vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-3);
        vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
        vec3 diff = kD * albLin * 0.31830989;
        vec3 outCol = (diff + spec) * rad * NdotL;
        if (cc > 0.01) {
          float Dc = pbrD_GGX(NdotH, 0.12);
          float Gc = pbrG_Smith(NdotV, NdotL, 0.12);
          vec3 Fc = pbrF_Schlick(HdotV, vec3(0.04));
          outCol += (Dc * Gc * Fc) / max(4.0 * NdotV * NdotL, 1e-3) * rad * NdotL * cc;
        }
        return outCol;
      }
      vec3 pbrStudioIBL(vec3 R, vec3 N, float rough) {
        float blur = clamp(rough, 0.04, 1.0);
        float sky = smoothstep(-0.25 - blur * 0.25, 0.78, R.y);
        vec3 base = mix(vec3(0.014, 0.017, 0.024), vec3(0.13, 0.16, 0.21), sky);
        float tubeZ = smoothstep(0.55 - blur * 0.35, 0.94, R.y) * smoothstep(0.20, 0.88, 1.0 - abs(abs(R.z) - 0.36) * 2.0);
        float tubeX = smoothstep(0.52 - blur * 0.35, 0.92, R.y) * smoothstep(0.20, 0.86, 1.0 - abs(abs(R.x) - 0.42) * 1.9);
        float sideRim = smoothstep(0.30, 0.92, abs(R.x)) * (1.0 - blur * 0.65);
        float floorBounce = smoothstep(0.10, -0.80, R.y) * 0.08;
        float sharpGain = mix(1.05, 0.14, blur);
        return base
          + vec3(1.0, 0.98, 0.95) * (tubeZ * 0.52 + tubeX * 0.36) * sharpGain
          + vec3(0.46, 0.64, 0.88) * sideRim * 0.18
          + vec3(0.20, 0.16, 0.13) * floorBounce
          + vec3(0.025, 0.032, 0.044) * (0.5 + 0.5 * N.y);
      }
      vec3 pbrAces(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }
    `;

    const vsSrc = `
      attribute vec3 aPos;
      attribute vec3 aNorm;
      uniform mat4 uViewProj;
      uniform mat4 uModel;
      uniform mat3 uNormalMat;
      varying vec3 vNorm;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWorldPos = wp.xyz;
        vNorm = normalize(uNormalMat * aNorm);
        gl_Position = uViewProj * wp;
      }
    `;
    const fsSrc = `
      precision mediump float;
      varying vec3 vNorm;
      varying vec3 vWorldPos;
      uniform vec4 uColor;
      uniform vec2 uSpec;
      uniform vec3 uCamPos;
      uniform float uLowPerf;
      uniform float uCinematic;
      uniform float uCadRealism;
      uniform float uExposure;
      uniform vec4 uClipA;
      uniform vec4 uClipB;
      uniform vec4 uSection;
      ${pbrLibGlsl}
      void main() {
        if (dot(vWorldPos, uClipA.xyz) > uClipA.w || dot(vWorldPos, uClipB.xyz) > uClipB.w) discard;
        if (uSection.a > 0.5 && !gl_FrontFacing) {
          // Back faces of a sliced solid stand in for the cut surface
          gl_FragColor = vec4(uSection.rgb, 1.0);
          return;
        }
        if (uSpec.y < 0.0) {
          gl_FragColor = vec4(uColor.rgb * uSpec.x, uColor.a);
          return;
        }
        vec3 N = normalize(vNorm);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 L1 = normalize(vec3(0.55, 0.88, 0.65));
        vec3 L2 = normalize(vec3(-0.78, 0.35, -0.55));
        float cad = clamp(uCadRealism, 0.0, 1.0);
        float cin = max(clamp(uCinematic, 0.0, 1.0), cad);
        if (uLowPerf > 0.5) {
          float d1 = max(dot(N, L1), 0.0);
          float d2 = max(dot(N, L2), 0.0);
          vec3 H1 = normalize(L1 + V);
          float sp1 = pow(max(dot(N, H1), 0.0), mix(14.0, 56.0, uSpec.x)) * (0.24 + 0.58 * uSpec.x);
          float ambLP = mix(0.34, 0.14, cin);
          float keyLP = mix(0.62, 0.52, cin);
          vec3 col = uColor.rgb * (ambLP + keyLP * d1 + 0.22 * d2) + vec3(0.95, 0.97, 1.0) * sp1;
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), uColor.a);
          return;
        }
        vec3 R = reflect(-V, N);
        vec3 L3 = normalize(vec3(0.15, -0.65, 0.72));

        // 5 physical reflection regimes derived from uSpec (reflectivity, shininess) + color chroma:
        // 1) Matte / Rubber / Carbon weave (uSpec.x < 0.28)
        // 2) Cast Metal / Raw Alloy / Iron (0.28 <= uSpec.x < 0.54)
        // 3) Clearcoat Painted / Anodized / Silicone (sat > 0.16 && uSpec.x >= 0.48)
        // 4) Brushed CNC / Billet Aluminum / Forged Steel (0.58 <= uSpec.x < 0.78, low sat)
        // 5) Mirror Chrome / Copper / Brass / Titanium Billet (uSpec.x >= 0.78)
        float maxC = max(uColor.r, max(uColor.g, uColor.b));
        float minC = min(uColor.r, min(uColor.g, uColor.b));
        float sat = maxC - minC;
        float isMatte = 1.0 - smoothstep(0.20, 0.34, uSpec.x);
        float isMirror = smoothstep(0.74, 0.86, uSpec.x);
        float isClearcoat = smoothstep(0.46, 0.62, uSpec.x) * smoothstep(0.12, 0.26, sat) * (1.0 - isMirror);
        float isBrushed = smoothstep(0.56, 0.72, uSpec.x) * (1.0 - smoothstep(0.12, 0.24, sat)) * (1.0 - isMirror);

        float metal = clamp((uSpec.x - 0.32) / 0.58, 0.0, 1.0) * (1.0 - isClearcoat * 0.75);
        float rough = clamp(1.0 - (uSpec.y - 10.0) / 72.0, 0.06, 0.94);

        float latheGrain = sin(vWorldPos.x * 135.0 + vWorldPos.z * 26.0) * 0.5 + 0.5;
        float latheFine = sin(vWorldPos.x * 310.0 + vWorldPos.y * 45.0) * 0.5 + 0.5;
        float castNoise = fract(sin(dot(floor(vWorldPos * 92.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float castNoise2 = fract(sin(dot(floor(vWorldPos * 210.0 + vec3(3.1, 7.7, 1.9)), vec3(19.31, 61.17, 47.23))) * 29173.31);
        float twill = sin((vWorldPos.x + vWorldPos.z) * 180.0) * sin((vWorldPos.x - vWorldPos.z + vWorldPos.y) * 180.0);
        float isCarbon = isMatte * (1.0 - smoothstep(0.10, 0.26, maxC));

        if (cin > 0.5) {
          // Subtle procedural micro-normal perturbation for realistic cast / CNC / carbon surfaces
          float bumpScale = mix(1.0, 1.48, cad);
          vec3 nPerturb = vec3(
            (castNoise - 0.5) * 0.08 + (latheFine - 0.5) * 0.05 * isBrushed,
            (castNoise2 - 0.5) * 0.06,
            (castNoise - 0.5) * 0.08 + twill * 0.05 * isCarbon
          ) * bumpScale;
          float bumpWeight = (1.0 - isMirror * 0.72) * (1.0 - isClearcoat * 0.65);
          N = normalize(N + nPerturb * bumpWeight);
          R = reflect(-V, N);
        }

        float microTex = mix((castNoise - 0.5) * 0.065, (latheGrain - 0.5) * 0.055, isBrushed + isMirror * 0.4);
        if (cin > 0.5) {
          microTex += (castNoise2 - 0.5) * 0.032 * (1.0 - isMirror) + twill * 0.045 * isCarbon;
        }
        vec3 baseCol = clamp(uColor.rgb * (1.0 + microTex - isMatte * 0.03), 0.0, 1.0);

        float vertAo = mix(0.62, 1.0, smoothstep(-1.35, 0.75, vWorldPos.y));
        float cavAo = mix(0.70, 1.0, smoothstep(-0.65, 0.45, N.y));
        float ao = vertAo * cavAo;

        // True Cook-Torrance GGX PBR + Studio IBL + ACES Filmic path (active ONLY in CAD Realism mode)
        if (cad > 0.5) {
          vec3 albLin = pow(max(baseCol, vec3(0.002)), vec3(2.2));
          float pbrRough = clamp(rough + (castNoise - 0.5) * 0.06 * (1.0 - isMirror) + isBrushed * (latheGrain - 0.5) * 0.08, 0.05, 0.96);
          float pbrMetal = clamp(metal, 0.0, 1.0);
          float pbrCC = clamp(isClearcoat * 0.85 + isCarbon * 0.65, 0.0, 1.0);
          vec3 F0 = mix(vec3(0.04), albLin, pbrMetal);
          vec3 L4 = normalize(vec3(0.08, 0.24, 0.96));
          vec3 Lo = vec3(0.0);
          Lo += pbrEvalLight(N, V, L1, vec3(1.18, 1.12, 1.04), albLin, pbrMetal, pbrRough, pbrCC, F0);
          Lo += pbrEvalLight(N, V, L2, vec3(0.38, 0.50, 0.66), albLin, pbrMetal, pbrRough, pbrCC, F0);
          Lo += pbrEvalLight(N, V, L3, vec3(0.16, 0.14, 0.12), albLin, pbrMetal, pbrRough, pbrCC, F0);
          Lo += pbrEvalLight(N, V, L4, vec3(0.20, 0.22, 0.26), albLin, pbrMetal, pbrRough, pbrCC, F0);
          float NdotV = max(dot(N, V), 1e-4);
          vec3 Fenv = pbrF_Schlick(NdotV, F0);
          vec3 kDenv = (vec3(1.0) - Fenv) * (1.0 - pbrMetal);
          vec3 irrad = mix(vec3(0.028, 0.034, 0.046), vec3(0.14, 0.16, 0.20), 0.5 + 0.5 * N.y);
          vec3 envRefl = pbrStudioIBL(R, N, pbrRough);
          vec3 ambPbr = (kDenv * albLin * irrad + Fenv * envRefl * mix(0.88, 0.26, pbrRough)) * pow(ao, 1.45);
          if (pbrCC > 0.01) {
            vec3 Fcc = pbrF_Schlick(NdotV, vec3(0.04));
            ambPbr += Fcc * pbrStudioIBL(R, N, 0.10) * pbrCC * 0.48 * ao;
          }
          vec3 hdr = (Lo * mix(0.58, 1.0, ao) + ambPbr) * 0.82 * uExposure;
          vec3 mapped = pow(pbrAces(hdr), vec3(0.4545));
          gl_FragColor = vec4(clamp(mapped, 0.0, 1.0), uColor.a);
          return;
        }

        float aoPow = mix(ao, pow(ao, mix(1.24, 1.48, cad)), cin);

        float hemi = 0.5 + 0.5 * N.y;
        vec3 ambient = mix(vec3(0.16, 0.19, 0.25), vec3(0.58, 0.64, 0.74), hemi);
        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);
        float diff3 = max(dot(N, L3), 0.0);
        vec3 L4 = normalize(vec3(0.08, 0.24, 0.96));
        float diffFill = max(dot(N, L4), 0.0);

        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);
        vec3 H4 = normalize(L4 + V);
        float shin = max(4.0, uSpec.y) * mix(1.0, 1.32, cin) * (1.0 + isMirror * 0.45 + isClearcoat * 0.35 - isMatte * 0.45);
        float brushAniso = 1.0 + isBrushed * (latheGrain - 0.5) * 0.42;
        float spec1 = pow(max(dot(N, H1), 1e-4), shin) * uSpec.x * (1.15 - isMatte * 0.65) * brushAniso;
        float spec2 = pow(max(dot(N, H2), 1e-4), max(2.0, shin * 0.55)) * uSpec.x * (0.48 - isMatte * 0.30);
        if (cin > 0.5) {
          // Dual-lobe microfacet specular: crisp sharp glint + realistic satin sheen + front fill specular
          float specCore = pow(max(dot(N, H1), 1e-4), shin * 2.3) * uSpec.x * (0.58 - isMatte * 0.40);
          float specBroad = pow(max(dot(N, H1), 1e-4), max(3.0, shin * 0.28)) * uSpec.x * 0.20 * (1.0 - isMatte * 0.45);
          float specFill = pow(max(dot(N, H4), 1e-4), max(4.0, shin * 0.65)) * uSpec.x * 0.24;
          spec1 = spec1 * 0.78 + specCore + specBroad + specFill;
        }

        // Softbox / horizon environment reflections tailored per material
        float skyBand = smoothstep(0.12 - rough * 0.20, 0.82, R.y) * smoothstep(-0.15, 0.75, 1.0 - abs(R.z));
        float sharpStrip = smoothstep(0.58, 0.94, abs(R.y + 0.18)) * smoothstep(0.20, 0.85, 1.0 - abs(R.z));
        float sideStrip = smoothstep(0.32, 0.94, abs(R.x)) * (1.0 - rough * 0.60);
        float floorBounce = smoothstep(0.15, -0.75, R.y) * 0.26;
        vec3 envCol = mix(vec3(0.05, 0.06, 0.09), vec3(0.92, 0.95, 1.0), skyBand)
                    + vec3(0.96, 0.98, 1.0) * (sharpStrip * (isMirror * 0.75 + isClearcoat * 0.45))
                    + vec3(0.46, 0.64, 0.84) * (sideStrip * (0.22 + isBrushed * 0.24 + isMirror * 0.30)) * brushAniso
                    + vec3(0.28, 0.22, 0.18) * floorBounce;
        if (cin > 0.5) {
          float ceilTube1 = smoothstep(0.70, 0.96, R.y) * smoothstep(0.45, 0.92, 1.0 - abs(abs(R.z) - 0.36) * 2.2);
          float warmBounce = smoothstep(0.10, 0.85, R.x) * (1.0 - rough * 0.50);
          envCol += vec3(1.0, 0.98, 0.94) * ceilTube1 * (0.28 + isMirror * 0.35 + isClearcoat * 0.24)
                  + vec3(0.76, 0.62, 0.48) * warmBounce * (0.14 + isBrushed * 0.14);
          if (cad > 0.5) {
            // CAD studio multi-bay softbox reflections balanced to preserve overall brightness
            float bayStrip = smoothstep(0.66, 0.96, R.y) * smoothstep(0.28, 0.88, 1.0 - abs(abs(R.x) - 0.42) * 2.1);
            float rimBand = smoothstep(0.80, 0.98, 1.0 - abs(R.y)) * (0.35 + 0.65 * abs(R.x));
            envCol = envCol * 0.78
                   + vec3(0.95, 0.98, 1.0) * bayStrip * (0.20 + isMirror * 0.28 + isBrushed * 0.16 + isClearcoat * 0.18)
                   + vec3(0.54, 0.72, 0.94) * rimBand * (0.10 + isMirror * 0.14 + isBrushed * 0.10);
          }
        }

        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(clamp(1.0 - ndotv, 1e-4, 1.0), mix(3.0, 3.8, cin));
        vec3 F0 = mix(vec3(0.04), baseCol, metal);
        vec3 fresTint = F0 + (vec3(1.0) - F0) * fres;

        float diffGain = mix(1.0, 0.56, metal) * (1.0 - isMirror * 0.22);
        vec3 specTint = mix(vec3(1.0), baseCol * 0.68 + vec3(0.32), metal * (1.0 - isClearcoat));

        // Realistic studio lighting in Fine Tuner mode, slightly toned down to preserve moody contrast
        vec3 ambKey = mix(ambient * 0.40, ambient * 0.25 + vec3(0.016, 0.018, 0.024), cin);
        vec3 keyTint = mix(vec3(1.0), vec3(1.03, 0.96, 0.88), cin);
        vec3 rimTint = mix(vec3(1.0), vec3(0.62, 0.82, 1.02), cin);
        vec3 keySpec = specTint * keyTint * (spec1 * mix(1.05, 1.08, cin));
        vec3 rimSpec = specTint * rimTint * (spec2 * mix(0.85, 1.02, cin));
        vec3 fresCol = mix(vec3(0.76, 0.86, 1.0), vec3(0.70, 0.84, 1.00), cin);

        float matRefl = mix(0.14 + 0.38 * metal, 0.20 + 0.42 * metal, cin);
        matRefl = mix(matRefl, 0.04, isMatte);
        matRefl += isClearcoat * 0.18 + isMirror * 0.26;
        float fresGain = mix(0.10 + 0.16 * uSpec.x, 0.13 + 0.20 * uSpec.x, cin) * (1.0 - isMatte * 0.60);

        vec3 col = baseCol * (ambKey + (diff1 * mix(0.76, 0.68, cin) * keyTint + diff2 * mix(0.34, 0.31, cin) * rimTint + diff3 * mix(0.18, 0.11, cin) + diffFill * (0.14 * cin)) * diffGain) * aoPow
                 + keySpec + rimSpec
                 + envCol * fresTint * matRefl * aoPow
                 + fresCol * (fres * fresGain);
        if (cin > 0.5) {
          if (cad > 0.5) {
            // Luminance-preserving highlight roll-off with deeper shadow micro-contrast
            col = (col * 0.94) / (col * 0.24 + vec3(0.95));
          } else {
            // Gentle highlight roll-off slightly less bright while keeping PBR contrast
            col = (col * 0.98) / (col * 0.24 + vec3(0.95));
          }
        }
        col *= mix(1.0, uExposure, 0.72);
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), uColor.a);
      }
    `;

    const compile = (type: number, src: string): WebGLShader | null => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('WebGL shader compile error:', gl.getShaderInfoLog(s));
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      this.gl = null;
      return;
    }
    const prog = gl.createProgram();
    if (!prog) {
      this.gl = null;
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('WebGL program link error:', gl.getProgramInfoLog(prog));
      this.gl = null;
      return;
    }
    gl.useProgram(prog);

    this.prog = prog;
    this.loc = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNorm: gl.getAttribLocation(prog, 'aNorm'),
      uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uNormalMat: gl.getUniformLocation(prog, 'uNormalMat'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uSpec: gl.getUniformLocation(prog, 'uSpec'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uLowPerf: gl.getUniformLocation(prog, 'uLowPerf'),
      uCinematic: gl.getUniformLocation(prog, 'uCinematic'),
      uCadRealism: gl.getUniformLocation(prog, 'uCadRealism'),
      uExposure: gl.getUniformLocation(prog, 'uExposure'),
      uClipA: gl.getUniformLocation(prog, 'uClipA'),
      uClipB: gl.getUniformLocation(prog, 'uClipB'),
      uSection: gl.getUniformLocation(prog, 'uSection'),
    };

    // Instanced PBR shader program for procedural garage rendering (CAD Realism mode)
    this.instExt = gl.getExtension('ANGLE_instanced_arrays');
    if (this.instExt) {
      const instVsSrc = `
        attribute vec3 aPos;
        attribute vec3 aNorm;
        attribute vec4 aInstRow0;
        attribute vec4 aInstRow1;
        attribute vec4 aInstRow2;
        attribute vec4 aInstColor;
        attribute vec4 aInstPbr;
        uniform mat4 uViewProj;
        varying vec3 vNorm;
        varying vec3 vWorldPos;
        varying vec4 vColor;
        varying vec4 vPbr;
        void main() {
          vec4 p4 = vec4(aPos, 1.0);
          vec3 wp = vec3(dot(aInstRow0, p4), dot(aInstRow1, p4), dot(aInstRow2, p4));
          vec3 c0 = vec3(aInstRow0.x, aInstRow1.x, aInstRow2.x);
          vec3 c1 = vec3(aInstRow0.y, aInstRow1.y, aInstRow2.y);
          vec3 c2 = vec3(aInstRow0.z, aInstRow1.z, aInstRow2.z);
          vec3 n0 = cross(c1, c2);
          vec3 n1 = cross(c2, c0);
          vec3 n2 = cross(c0, c1);
          vNorm = normalize(n0 * aNorm.x + n1 * aNorm.y + n2 * aNorm.z);
          vWorldPos = wp;
          vColor = aInstColor;
          vPbr = aInstPbr;
          gl_Position = uViewProj * vec4(wp, 1.0);
        }
      `;
      const instFsSrc = `
        precision mediump float;
        varying vec3 vNorm;
        varying vec3 vWorldPos;
        varying vec4 vColor;
        varying vec4 vPbr;
        uniform vec3 uCamPos;
        uniform float uCinematic;
        uniform float uUsePbr;
        uniform float uExposure;
        ${pbrLibGlsl}
        void main() {
          float emiss = vPbr.w;
          if (emiss > 0.01) {
            gl_FragColor = vec4(clamp(vColor.rgb * emiss, 0.0, 1.0), vColor.a);
            return;
          }
          vec3 N = normalize(vNorm);
          vec3 V = normalize(uCamPos - vWorldPos);
          vec3 L1 = normalize(vec3(0.55, 0.88, 0.65));
          vec3 L2 = normalize(vec3(-0.78, 0.35, -0.55));
          if (uUsePbr < 0.5) {
            // Fast instanced studio path for non-CAD & Lightweight modes (reduces garage to ~20 draw calls)
            float d1 = max(dot(N, L1), 0.0);
            float d2 = max(dot(N, L2), 0.0);
            float hemi = 0.5 + 0.5 * N.y;
            float amb = mix(0.16, 0.38, hemi);
            vec3 H1 = normalize(L1 + V);
            float gloss = (1.0 - clamp(vPbr.y, 0.05, 0.98));
            float sp = pow(max(dot(N, H1), 0.0), mix(10.0, 56.0, gloss)) * (0.14 + 0.42 * gloss);
            vec3 col = vColor.rgb * (amb + d1 * 0.54 + d2 * 0.22) + vec3(0.92, 0.96, 1.0) * sp;
            col *= mix(1.0, uExposure, 0.72);
            gl_FragColor = vec4(clamp(col, 0.0, 1.0), vColor.a);
            return;
          }
          float noiseA = fract(sin(dot(floor(vWorldPos * 28.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float noiseB = fract(sin(dot(floor(vWorldPos * 95.0 + vec3(2.3, 5.1, 1.7)), vec3(19.31, 61.17, 47.23))) * 29173.31);
          float metal = clamp(vPbr.x, 0.0, 1.0);
          float rough = clamp(vPbr.y + (noiseA - 0.5) * 0.05, 0.04, 0.98);
          float cc = clamp(vPbr.z, 0.0, 1.0);
          vec3 nBump = vec3(noiseB - 0.5, noiseA - 0.5, noiseB - 0.5) * 0.035 * (1.0 - cc * 0.7);
          N = normalize(N + nBump);
          vec3 R = reflect(-V, N);
          vec3 albLin = pow(max(vColor.rgb * (1.0 + (noiseA - 0.5) * 0.04), vec3(0.002)), vec3(2.2));
          vec3 F0 = mix(vec3(0.04), albLin, metal);
          vec3 L3 = normalize(vec3(0.15, -0.65, 0.72));
          vec3 L4 = normalize(vec3(0.08, 0.24, 0.96));
          vec3 Lo = vec3(0.0);
          Lo += pbrEvalLight(N, V, L1, vec3(1.05, 1.01, 0.96), albLin, metal, rough, cc, F0);
          Lo += pbrEvalLight(N, V, L2, vec3(0.32, 0.42, 0.56), albLin, metal, rough, cc, F0);
          // Skip back/fill GGX evaluations on rough matte walls for better GPU throughput
          if (rough < 0.72 || metal > 0.25 || cc > 0.15) {
            Lo += pbrEvalLight(N, V, L3, vec3(0.14, 0.13, 0.12), albLin, metal, rough, cc, F0);
            Lo += pbrEvalLight(N, V, L4, vec3(0.16, 0.18, 0.22), albLin, metal, rough, cc, F0);
          }
          float ao = mix(0.56, 1.0, smoothstep(-1.55, 1.4, vWorldPos.y));
          float NdotV = max(dot(N, V), 1e-4);
          vec3 Fenv = pbrF_Schlick(NdotV, F0);
          vec3 kDenv = (vec3(1.0) - Fenv) * (1.0 - metal);
          vec3 irrad = mix(vec3(0.022, 0.028, 0.038), vec3(0.11, 0.13, 0.16), 0.5 + 0.5 * N.y);
          vec3 envRefl = pbrStudioIBL(R, N, rough);
          vec3 amb = (kDenv * albLin * irrad + Fenv * envRefl * mix(0.82, 0.22, rough)) * ao;
          if (cc > 0.01) {
            amb += pbrF_Schlick(NdotV, vec3(0.04)) * pbrStudioIBL(R, N, 0.08) * cc * 0.50 * ao;
          }
          float cinBoost = mix(0.72, 0.78, clamp(uCinematic, 0.0, 1.0));
          vec3 mapped = pow(pbrAces((Lo * ao + amb) * cinBoost * uExposure), vec3(0.4545));
          gl_FragColor = vec4(clamp(mapped, 0.0, 1.0), vColor.a);
        }
      `;
      const ivs = compile(gl.VERTEX_SHADER, instVsSrc);
      const ifs = compile(gl.FRAGMENT_SHADER, instFsSrc);
      if (ivs && ifs) {
        const ip = gl.createProgram();
        if (ip) {
          gl.attachShader(ip, ivs);
          gl.attachShader(ip, ifs);
          gl.linkProgram(ip);
          if (gl.getProgramParameter(ip, gl.LINK_STATUS)) {
            this.instProg = ip;
            this.instLoc = {
              aPos: gl.getAttribLocation(ip, 'aPos'),
              aNorm: gl.getAttribLocation(ip, 'aNorm'),
              aInstRow0: gl.getAttribLocation(ip, 'aInstRow0'),
              aInstRow1: gl.getAttribLocation(ip, 'aInstRow1'),
              aInstRow2: gl.getAttribLocation(ip, 'aInstRow2'),
              aInstColor: gl.getAttribLocation(ip, 'aInstColor'),
              aInstPbr: gl.getAttribLocation(ip, 'aInstPbr'),
              uViewProj: gl.getUniformLocation(ip, 'uViewProj'),
              uCamPos: gl.getUniformLocation(ip, 'uCamPos'),
              uCinematic: gl.getUniformLocation(ip, 'uCinematic'),
              uUsePbr: gl.getUniformLocation(ip, 'uUsePbr'),
              uExposure: gl.getUniformLocation(ip, 'uExposure'),
            };
          } else {
            console.warn('Instanced shader link error:', gl.getProgramInfoLog(ip));
          }
        }
      }
      gl.useProgram(prog);
    }

    // GPU billboard particle shader for CAD Realism smoke, steam & backfire flames/sparks
    {
      const pVsSrc = `
        attribute vec4 aPosSize;
        attribute vec4 aColor;
        attribute vec2 aMeta;
        uniform mat4 uViewProj;
        uniform float uScalePx;
        varying vec4 vColor;
        varying vec2 vMeta;
        void main() {
          vec4 clip = uViewProj * vec4(aPosSize.xyz, 1.0);
          gl_Position = clip;
          float px = (aPosSize.w * uScalePx) / max(clip.w, 0.25);
          gl_PointSize = clamp(px, 2.0, 140.0);
          vColor = aColor;
          vMeta = aMeta;
        }
      `;
      const pFsSrc = `
        precision mediump float;
        varying vec4 vColor;
        varying vec2 vMeta;
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        void main() {
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(uv, uv);
          if (r2 > 1.0) discard;
          float r = sqrt(r2);
          float ang = vMeta.x;
          float cs = cos(ang);
          float sn = sin(ang);
          vec2 ruv = vec2(uv.x * cs - uv.y * sn, uv.x * sn + uv.y * cs);
          float kind = vMeta.y;
          if (kind < 0.5) {
            // Volumetric turbulent smoke / steam wisp
            float n1 = vnoise(ruv * 2.4 + vec2(ang * 0.7, ang * 1.1));
            float n2 = vnoise(ruv * 5.2 - vec2(ang * 1.3, ang * 0.6));
            float wisp = 0.60 + 0.40 * (n1 * 0.68 + n2 * 0.32);
            float soft = exp(-r2 * 2.65) * (1.0 - smoothstep(0.62, 1.0, r));
            float shade = 0.84 + 0.16 * clamp(-uv.y * 0.8 + 0.25, 0.0, 1.0);
            float a = clamp(soft * wisp * vColor.a, 0.0, 0.92);
            if (a < 0.005) discard;
            gl_FragColor = vec4(vColor.rgb * shade, a);
          } else if (kind < 1.5) {
            // Turbulent hot backfire flame core (additive)
            float n = vnoise(ruv * 3.8 + vec2(ang * 1.5, -ang * 1.1));
            float core = exp(-r2 * 4.8);
            float body = exp(-r2 * 2.2) * (0.65 + 0.55 * n) * (1.0 - smoothstep(0.58, 1.0, r));
            vec3 col = mix(vColor.rgb, vec3(1.0, 0.97, 0.90), core * 0.72);
            float a = clamp((body + core * 0.55) * vColor.a, 0.0, 1.0);
            if (a < 0.005) discard;
            gl_FragColor = vec4(col, a);
          } else {
            // Glowing backfire ember spark (additive)
            float glow = exp(-r2 * 7.5);
            vec3 col = mix(vColor.rgb, vec3(1.0, 0.98, 0.92), glow * 0.8);
            gl_FragColor = vec4(col, clamp(glow * vColor.a, 0.0, 1.0));
          }
        }
      `;
      const pvs = compile(gl.VERTEX_SHADER, pVsSrc);
      const pfs = compile(gl.FRAGMENT_SHADER, pFsSrc);
      if (pvs && pfs) {
        const pp = gl.createProgram();
        if (pp) {
          gl.attachShader(pp, pvs);
          gl.attachShader(pp, pfs);
          gl.linkProgram(pp);
          if (gl.getProgramParameter(pp, gl.LINK_STATUS)) {
            this.particleProg = pp;
            this.particleLoc = {
              aPosSize: gl.getAttribLocation(pp, 'aPosSize'),
              aColor: gl.getAttribLocation(pp, 'aColor'),
              aMeta: gl.getAttribLocation(pp, 'aMeta'),
              uViewProj: gl.getUniformLocation(pp, 'uViewProj'),
              uScalePx: gl.getUniformLocation(pp, 'uScalePx'),
            };
            this.particleVbo = gl.createBuffer();
          } else {
            console.warn('Particle shader link error:', gl.getProgramInfoLog(pp));
          }
        }
      }
      gl.useProgram(prog);
    }

    gl.enableVertexAttribArray(this.loc.aPos);
    gl.enableVertexAttribArray(this.loc.aNorm);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);

    const box = this.makeMesh(this.buildBoxData());
    const hex = this.makeMesh(this.buildCylinderData(6, 1.0, 1.0));
    this.meshes = {
      box,
      bevelBox: this.makeMesh(this.buildBevelBoxData(0.08)),
      cyl: this.makeMesh(this.buildCylinderData(32, 1.0, 1.0)),
      hollowCyl: this.makeMesh(this.buildHollowCylData(28, 0.78, 1.0)),
      cone: this.makeMesh(this.buildCylinderData(32, 1.0, 0.54)),
      hex,
      camLobe: this.makeMesh(this.buildCamLobeData(32)),
      gear: this.makeMesh(this.buildGearData(20, 0.88, 1.04)),
      torus: this.makeMesh(this.buildTorusData(32, 16, 0.42)),
      sphere: this.makeMesh(this.buildSphereData(12, 16)),
      spring: this.makeMesh(this.buildHelixSpringData(4.0, 36, 6)),
      crankWeb: this.makeMesh(this.buildCrankWebData(36)),
      impeller: this.makeMesh(this.buildImpellerData(7)),
    };
    this.hiMeshes = this.meshes;
    this.loMeshes = {
      box,
      bevelBox: box,
      cyl: this.makeMesh(this.buildCylinderData(12, 1.0, 1.0)),
      hollowCyl: this.makeMesh(this.buildHollowCylData(14, 0.78, 1.0)),
      cone: this.makeMesh(this.buildCylinderData(12, 1.0, 0.54)),
      hex,
      camLobe: this.makeMesh(this.buildCamLobeData(14)),
      gear: this.makeMesh(this.buildGearData(10, 0.88, 1.04)),
      torus: this.makeMesh(this.buildTorusData(14, 8, 0.42)),
      sphere: this.makeMesh(this.buildSphereData(6, 8)),
      spring: this.makeMesh(this.buildHelixSpringData(3.0, 12, 4)),
      crankWeb: this.makeMesh(this.buildCrankWebData(14)),
      impeller: this.makeMesh(this.buildImpellerData(5)),
    };
  }

  public makeMesh(data: MeshData): MeshBuffer {
    const gl = this.gl!;
    const posData = data.pos;
    const normData = data.norm;
    let idxData = data.idx;
    if (!idxData && posData) {
      const vCount = posData.length / 3;
      const arr = new Uint16Array(vCount);
      for (let i = 0; i < vCount; i++) arr[i] = i;
      idxData = arr;
    }

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      posData instanceof Float32Array ? posData : new Float32Array(posData),
      gl.STATIC_DRAW
    );

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      normData instanceof Float32Array ? normData : new Float32Array(normData),
      gl.STATIC_DRAW
    );

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      idxData instanceof Uint16Array ? idxData : new Uint16Array(idxData),
      gl.STATIC_DRAW
    );

    return { posBuf, normBuf, idxBuf, count: idxData.length };
  }

  protected releaseMesh(mesh: MeshBuffer): void {
    if (this._boundMesh === mesh) this._boundMesh = null;
    this.gl?.deleteBuffer(mesh.posBuf);
    this.gl?.deleteBuffer(mesh.normBuf);
    this.gl?.deleteBuffer(mesh.idxBuf);
  }

  public buildBoxData(): MeshData {
    const pos = [
      -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, -0.5, -0.5, -0.5,
      -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5,
      -0.5, -0.5, 0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5,
      0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, -0.5, -0.5, -0.5,
      -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -0.5,
    ];
    const norm = [
      0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 1, 0,
      0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 1, 0, 0, 1, 0, 0, 1,
      0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    ];
    const idx: number[] = [];
    for (let f = 0; f < 6; f++) {
      const o = f * 4;
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    return { pos, norm, idx };
  }

  public buildCylinderData(segs: number, rBot: number, rTop: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const slope = rBot - rTop;
    const nLen = Math.hypot(1, slope);

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = ca / nLen;
      const ny = slope / nLen;
      const nz = sa / nLen;

      pos.push(ca * rBot, -0.5, sa * rBot);
      norm.push(nx, ny, nz);
      pos.push(ca * rTop, 0.5, sa * rTop);
      norm.push(nx, ny, nz);
    }
    for (let i = 0; i < segs; i++) {
      const b0 = i * 2;
      const t0 = b0 + 1;
      const b1 = b0 + 2;
      const t1 = b0 + 3;
      idx.push(b0, t0, t1, b0, t1, b1);
    }

    const topCenter = pos.length / 3;
    pos.push(0, 0.5, 0);
    norm.push(0, 1, 0);
    const topStart = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * rTop, 0.5, Math.sin(a) * rTop);
      norm.push(0, 1, 0);
    }
    for (let i = 0; i < segs; i++) {
      idx.push(topCenter, topStart + i + 1, topStart + i);
    }

    const botCenter = pos.length / 3;
    pos.push(0, -0.5, 0);
    norm.push(0, -1, 0);
    const botStart = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * rBot, -0.5, Math.sin(a) * rBot);
      norm.push(0, -1, 0);
    }
    for (let i = 0; i < segs; i++) {
      idx.push(botCenter, botStart + i, botStart + i + 1);
    }

    return { pos, norm, idx };
  }

  public buildHollowCylData(segs: number, rInner: number, rOuter: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];

    // Outer wall
    const outStart = 0;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(ca * rOuter, -0.5, sa * rOuter);
      norm.push(ca, 0, sa);
      pos.push(ca * rOuter, 0.5, sa * rOuter);
      norm.push(ca, 0, sa);
    }
    for (let i = 0; i < segs; i++) {
      const b0 = outStart + i * 2;
      idx.push(b0, b0 + 1, b0 + 3, b0, b0 + 3, b0 + 2);
    }

    // Inner bore wall
    const inStart = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(ca * rInner, -0.5, sa * rInner);
      norm.push(-ca, 0, -sa);
      pos.push(ca * rInner, 0.5, sa * rInner);
      norm.push(-ca, 0, -sa);
    }
    for (let i = 0; i < segs; i++) {
      const b0 = inStart + i * 2;
      idx.push(b0, b0 + 3, b0 + 1, b0, b0 + 2, b0 + 3);
    }

    // Top annular cap
    const topStart = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(ca * rInner, 0.5, sa * rInner);
      norm.push(0, 1, 0);
      pos.push(ca * rOuter, 0.5, sa * rOuter);
      norm.push(0, 1, 0);
    }
    for (let i = 0; i < segs; i++) {
      const v0 = topStart + i * 2;
      idx.push(v0, v0 + 3, v0 + 1, v0, v0 + 2, v0 + 3);
    }

    // Bottom annular cap
    const botStart = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(ca * rInner, -0.5, sa * rInner);
      norm.push(0, -1, 0);
      pos.push(ca * rOuter, -0.5, sa * rOuter);
      norm.push(0, -1, 0);
    }
    for (let i = 0; i < segs; i++) {
      const v0 = botStart + i * 2;
      idx.push(v0, v0 + 1, v0 + 3, v0, v0 + 3, v0 + 2);
    }

    return { pos, norm, idx };
  }

  public buildCamLobeData(segs: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const radAt = (a: number) => 0.27 + 0.23 * Math.pow(Math.max(0, -Math.cos(a)), 2.2);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const r0 = radAt(a0);
      const r1 = radAt(a1);
      const y0 = Math.cos(a0) * r0;
      const z0 = Math.sin(a0) * r0;
      const y1 = Math.cos(a1) * r1;
      const z1 = Math.sin(a1) * r1;
      const ny0 = z1 - z0;
      const nz0 = -(y1 - y0);
      const nl = Math.hypot(ny0, nz0) || 1;
      const ny = ny0 / nl;
      const nz = nz0 / nl;
      const l0: Vec3 = [-0.5, y0, z0];
      const l1: Vec3 = [-0.5, y1, z1];
      const r1p: Vec3 = [0.5, y1, z1];
      const r0p: Vec3 = [0.5, y0, z0];
      pos.push(...l0, ...l1, ...r1p, ...l0, ...r1p, ...r0p);
      for (let k = 0; k < 6; k++) norm.push(0, ny, nz);
      pos.push(0.5, 0, 0, ...r0p, ...r1p);
      for (let k = 0; k < 3; k++) norm.push(1, 0, 0);
      pos.push(-0.5, 0, 0, ...l1, ...l0);
      for (let k = 0; k < 3; k++) norm.push(-1, 0, 0);
    }
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
    return { pos, norm, idx };
  }

  public buildGearData(teeth: number, rRoot: number, rTip: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const pts: [number, number][] = [];
    for (let t = 0; t < teeth; t++) {
      const a0 = (t / teeth) * Math.PI * 2;
      const da = (Math.PI * 2) / teeth;
      pts.push([a0 + da * 0.0, rRoot]);
      pts.push([a0 + da * 0.22, rTip]);
      pts.push([a0 + da * 0.5, rTip]);
      pts.push([a0 + da * 0.72, rRoot]);
    }
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % pts.length];
      const x0 = Math.cos(p0[0]) * p0[1];
      const z0 = Math.sin(p0[0]) * p0[1];
      const x1 = Math.cos(p1[0]) * p1[1];
      const z1 = Math.sin(p1[0]) * p1[1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const nl = Math.hypot(dx, dz) || 1;
      const nx = dz / nl;
      const nz = -dx / nl;
      const b0: Vec3 = [x0, -0.5, z0];
      const t0: Vec3 = [x0, 0.5, z0];
      const t1: Vec3 = [x1, 0.5, z1];
      const b1: Vec3 = [x1, -0.5, z1];
      pos.push(...b0, ...t0, ...t1, ...b0, ...t1, ...b1);
      for (let k = 0; k < 6; k++) norm.push(nx, 0, nz);
      pos.push(0, 0.5, 0, ...t1, ...t0);
      for (let k = 0; k < 3; k++) norm.push(0, 1, 0);
      pos.push(0, -0.5, 0, ...b0, ...b1);
      for (let k = 0; k < 3; k++) norm.push(0, -1, 0);
    }
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
    return { pos, norm, idx };
  }

  public buildTorusData(majSegs: number, minSegs: number, rTube: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const R = 1.0;
    for (let i = 0; i <= majSegs; i++) {
      const u = (i / majSegs) * Math.PI * 2;
      const cu = Math.cos(u);
      const su = Math.sin(u);
      for (let j = 0; j <= minSegs; j++) {
        const v = (j / minSegs) * Math.PI * 2;
        const cv = Math.cos(v);
        const sv = Math.sin(v);
        pos.push((R + rTube * cv) * cu, (R + rTube * cv) * su, rTube * sv);
        norm.push(cv * cu, cv * su, sv);
      }
    }
    const stride = minSegs + 1;
    for (let i = 0; i < majSegs; i++) {
      for (let j = 0; j < minSegs; j++) {
        const p00 = i * stride + j;
        const p10 = (i + 1) * stride + j;
        const p01 = p00 + 1;
        const p11 = p10 + 1;
        idx.push(p00, p10, p11, p00, p11, p01);
      }
    }
    return { pos, norm, idx };
  }

  public buildSphereData(latSegs: number, lonSegs: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= latSegs; i++) {
      const th = (i / latSegs) * Math.PI;
      const sth = Math.sin(th);
      const cth = Math.cos(th);
      for (let j = 0; j <= lonSegs; j++) {
        const ph = (j / lonSegs) * Math.PI * 2;
        const x = sth * Math.cos(ph);
        const y = cth;
        const z = sth * Math.sin(ph);
        pos.push(x, y, z);
        norm.push(x, y, z);
      }
    }
    const stride = lonSegs + 1;
    for (let i = 0; i < latSegs; i++) {
      for (let j = 0; j < lonSegs; j++) {
        const a = i * stride + j;
        const b = a + 1;
        const c = (i + 1) * stride + j;
        const d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    return { pos, norm, idx };
  }

  public pushCheckedTri(
    pos: number[],
    norm: number[],
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    outDir: Vec3
  ): void {
    const ax = p1[0] - p0[0];
    const ay = p1[1] - p0[1];
    const az = p1[2] - p0[2];
    const bx = p2[0] - p0[0];
    const by = p2[1] - p0[1];
    const bz = p2[2] - p0[2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    const d = cx * outDir[0] + cy * outDir[1] + cz * outDir[2];
    const nLen = Math.hypot(outDir[0], outDir[1], outDir[2]) || 1;
    const nx = outDir[0] / nLen;
    const ny = outDir[1] / nLen;
    const nz = outDir[2] / nLen;
    if (d >= 0) {
      pos.push(...p0, ...p1, ...p2);
    } else {
      pos.push(...p0, ...p2, ...p1);
    }
    for (let k = 0; k < 3; k++) norm.push(nx, ny, nz);
  }

  public pushCheckedQuad(
    pos: number[],
    norm: number[],
    p0: Vec3,
    p1: Vec3,
    p2: Vec3,
    p3: Vec3,
    outDir: Vec3
  ): void {
    this.pushCheckedTri(pos, norm, p0, p1, p2, outDir);
    this.pushCheckedTri(pos, norm, p0, p2, p3, outDir);
  }

  public buildBevelBoxData(bev = 0.08): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const h = 0.5;
    const d = 0.5 - Math.max(0.02, Math.min(0.18, bev));
    const faces: { n: Vec3; pts: [Vec3, Vec3, Vec3, Vec3] }[] = [
      { n: [1, 0, 0], pts: [[h, -d, d], [h, -d, -d], [h, d, -d], [h, d, d]] },
      { n: [-1, 0, 0], pts: [[-h, -d, -d], [-h, -d, d], [-h, d, d], [-h, d, -d]] },
      { n: [0, 1, 0], pts: [[-d, h, d], [d, h, d], [d, h, -d], [-d, h, -d]] },
      { n: [0, -1, 0], pts: [[-d, -h, -d], [d, -h, -d], [d, -h, d], [-d, -h, d]] },
      { n: [0, 0, 1], pts: [[-d, -d, h], [d, -d, h], [d, d, h], [-d, d, h]] },
      { n: [0, 0, -1], pts: [[d, -d, -h], [-d, -d, -h], [-d, d, -h], [d, d, -h]] },
    ];
    for (const f of faces) {
      this.pushCheckedQuad(pos, norm, f.pts[0], f.pts[1], f.pts[2], f.pts[3], f.n);
    }
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.pushCheckedQuad(
          pos,
          norm,
          [-d, sy * h, sz * d],
          [d, sy * h, sz * d],
          [d, sy * d, sz * h],
          [-d, sy * d, sz * h],
          [0, sy, sz]
        );
      }
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.pushCheckedQuad(
          pos,
          norm,
          [sx * h, -d, sz * d],
          [sx * h, d, sz * d],
          [sx * d, d, sz * h],
          [sx * d, -d, sz * h],
          [sx, 0, sz]
        );
      }
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        this.pushCheckedQuad(
          pos,
          norm,
          [sx * h, sy * d, -d],
          [sx * h, sy * d, d],
          [sx * d, sy * h, d],
          [sx * d, sy * h, -d],
          [sx, sy, 0]
        );
      }
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          this.pushCheckedTri(
            pos,
            norm,
            [sx * h, sy * d, sz * d],
            [sx * d, sy * h, sz * d],
            [sx * d, sy * d, sz * h],
            [sx, sy, sz]
          );
        }
      }
    }
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
    return { pos, norm, idx };
  }

  public buildHelixSpringData(coils = 4.0, pathSegs = 36, tubeSegs = 6): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const R = 0.84;
    const r = 0.14;
    const spine = (t: number): [number, number, number, number] => {
      const a = t * coils * Math.PI * 2;
      return [R * Math.cos(a), t - 0.5, R * Math.sin(a), a];
    };
    const rings: { p: Vec3; n: Vec3 }[][] = [];
    for (let i = 0; i <= pathSegs; i++) {
      const t = i / pathSegs;
      const [px, py, pz, a] = spine(t);
      const pPrev = spine(Math.max(0, t - 0.01));
      const pNext = spine(Math.min(1, t + 0.01));
      let tx = pNext[0] - pPrev[0];
      let ty = pNext[1] - pPrev[1];
      let tz = pNext[2] - pPrev[2];
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen;
      ty /= tLen;
      tz /= tLen;
      const rx0 = Math.cos(a);
      const ry0 = 0;
      const rz0 = Math.sin(a);
      const dot = rx0 * tx + ry0 * ty + rz0 * tz;
      let ux = rx0 - tx * dot;
      let uy = ry0 - ty * dot;
      let uz = rz0 - tz * dot;
      const uLen = Math.hypot(ux, uy, uz) || 1;
      ux /= uLen;
      uy /= uLen;
      uz /= uLen;
      const bx = ty * uz - tz * uy;
      const by = tz * ux - tx * uz;
      const bz = tx * uy - ty * ux;
      const ring: { p: Vec3; n: Vec3 }[] = [];
      for (let j = 0; j < tubeSegs; j++) {
        const ph = (j / tubeSegs) * Math.PI * 2;
        const cp = Math.cos(ph);
        const sp = Math.sin(ph);
        const nx = cp * ux + sp * bx;
        const ny = cp * uy + sp * by;
        const nz = cp * uz + sp * bz;
        ring.push({ p: [px + r * nx, py + r * ny, pz + r * nz], n: [nx, ny, nz] });
      }
      rings.push(ring);
    }
    for (let i = 0; i < pathSegs; i++) {
      for (let j = 0; j < tubeSegs; j++) {
        const jn = (j + 1) % tubeSegs;
        const v00 = rings[i][j];
        const v10 = rings[i + 1][j];
        const v11 = rings[i + 1][jn];
        const v01 = rings[i][jn];
        const avgN: Vec3 = [
          v00.n[0] + v10.n[0] + v11.n[0] + v01.n[0],
          v00.n[1] + v10.n[1] + v11.n[1] + v01.n[1],
          v00.n[2] + v10.n[2] + v11.n[2] + v01.n[2],
        ];
        this.pushCheckedQuad(pos, norm, v00.p, v10.p, v11.p, v01.p, avgN);
      }
    }
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
    return { pos, norm, idx };
  }

  public buildCrankWebData(segs = 36): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const radAt = (a: number) => {
      const dPin = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      const dCw = Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI)));
      if (dPin < 0.36) return 1.24 - dPin * 1.15;
      if (dCw < 1.18) {
        const u = dCw / 1.18;
        return 0.44 + 0.84 * Math.pow(Math.cos(u * Math.PI * 0.5), 0.55);
      }
      return 0.42;
    };
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const r0 = radAt(a0);
      const r1 = radAt(a1);
      const y0 = Math.cos(a0) * r0;
      const z0 = Math.sin(a0) * r0;
      const y1 = Math.cos(a1) * r1;
      const z1 = Math.sin(a1) * r1;
      const nl = Math.hypot(z1 - z0, y1 - y0) || 1;
      const ny = (z1 - z0) / nl;
      const nz = -(y1 - y0) / nl;
      const l0: Vec3 = [-0.5, y0, z0];
      const l1: Vec3 = [-0.5, y1, z1];
      const r1p: Vec3 = [0.5, y1, z1];
      const r0p: Vec3 = [0.5, y0, z0];
      pos.push(...l0, ...l1, ...r1p, ...l0, ...r1p, ...r0p);
      for (let k = 0; k < 6; k++) norm.push(0, ny, nz);
      pos.push(0.5, 0, 0, ...r0p, ...r1p);
      for (let k = 0; k < 3; k++) norm.push(1, 0, 0);
      pos.push(-0.5, 0, 0, ...l1, ...l0);
      for (let k = 0; k < 3; k++) norm.push(-1, 0, 0);
    }
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
    return { pos, norm, idx };
  }

  public buildImpellerData(blades = 7): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    for (let b = 0; b < blades; b++) {
      const a0 = (b / blades) * Math.PI * 2;
      const aTip = a0 + 0.38;
      const rIn = 0.24;
      const rOut = 0.96;
      const th = 0.04;
      const nx = Math.sin(a0 + 0.2);
      const nz = -Math.cos(a0 + 0.2);
      const ax = Math.cos(a0) * rIn;
      const az = Math.sin(a0) * rIn;
      const bx = Math.cos(aTip) * rOut;
      const bz = Math.sin(aTip) * rOut;
      const offX = nx * th;
      const offZ = nz * th;
      const pA: Vec3 = [ax - offX, 0.36, az - offZ];
      const pB: Vec3 = [bx - offX, -0.32, bz - offZ];
      const pC: Vec3 = [bx + offX, -0.32, bz + offZ];
      const pD: Vec3 = [ax + offX, 0.36, az + offZ];
      const bA: Vec3 = [ax - offX, -0.45, az - offZ];
      const bB: Vec3 = [bx - offX, -0.45, bz - offZ];
      const bC: Vec3 = [bx + offX, -0.45, bz + offZ];
      const bD: Vec3 = [ax + offX, -0.45, az + offZ];
      this.pushCheckedQuad(pos, norm, pA, pB, pC, pD, [nx * 0.2, 1.0, nz * 0.2]);
      this.pushCheckedQuad(pos, norm, bA, pA, pD, bD, [-Math.cos(a0), 0, -Math.sin(a0)]);
      this.pushCheckedQuad(pos, norm, bB, bC, pC, pB, [Math.cos(aTip), 0, Math.sin(aTip)]);
      this.pushCheckedQuad(pos, norm, pA, bA, bB, pB, [-nx, 0.2, -nz]);
      this.pushCheckedQuad(pos, norm, pD, pC, bC, bD, [nx, 0.2, nz]);
    }
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
    return { pos, norm, idx };
  }

  protected beginFrameMatPool(): void {
    this._useFrameMatPool = true;
    this._frameMatCursor = 0;
  }

  protected endFrameMatPool(): void {
    this._useFrameMatPool = false;
  }

  private allocMat4(): Float32Array {
    if (!this._useFrameMatPool) return new Float32Array(16);
    let m = this._frameMatPool[this._frameMatCursor];
    if (!m) {
      m = new Float32Array(16);
      this._frameMatPool.push(m);
    }
    this._frameMatCursor++;
    return m;
  }

  public matMul(a: Float32Array, b: Float32Array): Float32Array {
    const o = this.allocMat4();
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4];
      const b1 = b[c * 4 + 1];
      const b2 = b[c * 4 + 2];
      const b3 = b[c * 4 + 3];
      o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return o;
  }

  public matPersp(fov: number, aspect: number, near: number, far: number): Float32Array {
    const f = 1.0 / Math.tan(fov * 0.5);
    const nf = 1.0 / (near - far);
    const m = this.allocMat4();
    m.fill(0);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) * nf;
    m[11] = -1;
    m[14] = 2 * far * near * nf;
    return m;
  }

  public matLookAt(eye: Vec3, target: Vec3, up: Vec3): Float32Array {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len;
    zy /= len;
    zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len;
    xy /= len;
    xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const m = this.allocMat4();
    m[3] = 0;
    m[7] = 0;
    m[11] = 0;
    m[0] = xx;
    m[4] = xy;
    m[8] = xz;
    m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    m[1] = yx;
    m[5] = yy;
    m[9] = yz;
    m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    m[2] = zx;
    m[6] = zy;
    m[10] = zz;
    m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    m[15] = 1;
    return m;
  }

  public matTRS(
    tx: number,
    ty: number,
    tz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number
  ): Float32Array {
    const cx = Math.cos(rx);
    const sxr = Math.sin(rx);
    const cy = Math.cos(ry);
    const syr = Math.sin(ry);
    const cz = Math.cos(rz);
    const szr = Math.sin(rz);

    const m = this.allocMat4();
    m[3] = 0;
    m[7] = 0;
    m[11] = 0;
    m[0] = cy * cz * sx;
    m[1] = cy * szr * sx;
    m[2] = -syr * sx;
    m[4] = (sxr * syr * cz - cx * szr) * sy;
    m[5] = (sxr * syr * szr + cx * cz) * sy;
    m[6] = sxr * cy * sy;
    m[8] = (cx * syr * cz + sxr * szr) * sz;
    m[9] = (cx * syr * szr - sxr * cz) * sz;
    m[10] = cx * cy * sz;
    m[12] = tx;
    m[13] = ty;
    m[14] = tz;
    m[15] = 1;
    return m;
  }

  public matSpinX(
    tx: number,
    ty: number,
    tz: number,
    spinX: number,
    rx0: number,
    ry0: number,
    rz0: number,
    sx: number,
    sy: number,
    sz: number
  ): Float32Array {
    const local = this.matTRS(0, 0, 0, rx0, ry0, rz0, sx, sy, sz);
    const rot = this.matTRS(tx, ty, tz, spinX, 0, 0, 1, 1, 1);
    return this.matMul(rot, local);
  }

  public matAxisAngle(
    tx: number,
    ty: number,
    tz: number,
    ax: number,
    ay: number,
    az: number,
    ang: number,
    sx: number,
    sy: number,
    sz: number
  ): Float32Array {
    const len = Math.hypot(ax, ay, az) || 1;
    const x = ax / len;
    const y = ay / len;
    const z = az / len;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const t = 1 - c;
    const m = this.allocMat4();
    m[3] = 0;
    m[7] = 0;
    m[11] = 0;
    m[0] = (t * x * x + c) * sx;
    m[1] = (t * x * y + s * z) * sx;
    m[2] = (t * x * z - s * y) * sx;
    m[4] = (t * x * y - s * z) * sy;
    m[5] = (t * y * y + c) * sy;
    m[6] = (t * y * z + s * x) * sy;
    m[8] = (t * x * z + s * y) * sz;
    m[9] = (t * y * z - s * x) * sz;
    m[10] = (t * z * z + c) * sz;
    m[12] = tx;
    m[13] = ty;
    m[14] = tz;
    m[15] = 1;
    return m;
  }

  public normalMat3(m: Float32Array, out?: Float32Array): Float32Array {
    const a00 = m[0];
    const a01 = m[4];
    const a02 = m[8];
    const a10 = m[1];
    const a11 = m[5];
    const a12 = m[9];
    const a20 = m[2];
    const a21 = m[6];
    const a22 = m[10];

    const c00 = a11 * a22 - a12 * a21;
    const c01 = -(a10 * a22 - a12 * a20);
    const c02 = a10 * a21 - a11 * a20;
    const c10 = -(a01 * a22 - a02 * a21);
    const c11 = a00 * a22 - a02 * a20;
    const c12 = -(a00 * a21 - a01 * a20);
    const c20 = a01 * a12 - a02 * a11;
    const c21 = -(a00 * a12 - a02 * a10);
    const c22 = a00 * a11 - a01 * a10;

    const det = a00 * c00 + a01 * c01 + a02 * c02 || 1;
    const invDet = 1 / det;
    const dst = out || new Float32Array(9);
    dst[0] = c00 * invDet;
    dst[1] = c10 * invDet;
    dst[2] = c20 * invDet;
    dst[3] = c01 * invDet;
    dst[4] = c11 * invDet;
    dst[5] = c21 * invDet;
    dst[6] = c02 * invDet;
    dst[7] = c12 * invDet;
    dst[8] = c22 * invDet;
    return dst;
  }

  public setInspectMeta(meta: PartInspectMeta | null): void {
    this.currentInspectMeta = meta;
  }

  protected syncRenderFrameHover(viewProj: Float32Array): void {
    this._savedViewProj.set(viewProj);
    this.lastViewProj = this._savedViewProj;
    this.hoverCount = 0;
  }

  public setExplodedView(enabled: boolean): void {
    this.explodedView = enabled;
    this._needsRender = true;
    this.resumeLoop();
  }

  public setHoverInspectHandler(
    cb?: (meta: PartInspectMeta | null, clientX: number, clientY: number) => void
  ): void {
    this.hoverCallback = cb;
  }

  protected isCutawayRender(): boolean {
    return this.cutaway || (this.assemblyAnimActive && this.assemblyProgress > 0.1 && this.assemblyProgress < 0.92);
  }

  public getExplodeScale(): number {
    const p = this.explodeProgress;
    return p * p * (3 - 2 * p);
  }

  protected stepExplode(dt: number): boolean {
    const target = this.explodedView ? 1.0 : 0.0;
    const diff = target - this.explodeProgress;
    if (Math.abs(diff) > 1e-4) {
      const damp = 1 - Math.exp(-8.5 * dt);
      this.explodeProgress += diff * damp;
      return true;
    }
    this.explodeProgress = target;
    return false;
  }

  private recordHoverPart(type: MeshType, model: Float32Array, meta?: PartInspectMeta): void {
    if (!meta || !this.hoverCallback || this.assemblyAnimActive || !this._pointerInsideCanvas || this.pointers.size > 0) return;
    let slot = this.hoverPool[this.hoverCount];
    if (!slot) {
      slot = { type, model: new Float32Array(16), meta, cut: null };
      this.hoverPool.push(slot);
    }
    slot.type = type;
    slot.model.set(model);
    slot.meta = meta;
    slot.cut = this.activeCut;
    this.hoverCount++;
  }

  /** Slices what is drawn next with the part's planes, moved along with the part. */
  private beginCut(item: ScenePart, dx: number, dy: number, dz: number): void {
    if (!item.cut || !this.gl) return;
    const gl = this.gl;
    const planes = item.cut.planes.map(([x, y, z, w]) => [x, y, z, w + x * dx + y * dy + z * dz]);
    this.activeCut = planes;
    gl.uniform4fv(this.loc.uClipA, planes[0]);
    gl.uniform4fv(this.loc.uClipB, planes[1]);
    gl.uniform4fv(this.loc.uSection, this.sectionColor(item));
    gl.disable(gl.CULL_FACE);
  }

  private endCut(): void {
    if (!this.activeCut || !this.gl) return;
    const gl = this.gl;
    this.activeCut = null;
    gl.uniform4f(this.loc.uClipA, 0, 0, 0, 0);
    gl.uniform4f(this.loc.uClipB, 0, 0, 0, 0);
    gl.uniform4f(this.loc.uSection, 0, 0, 0, 0);
    gl.enable(gl.CULL_FACE);
  }

  /**
   * Paints the face that the plane z = `z` cuts through closed solids. Needed where parts overlap,
   * because there something else can stand in front of the back faces that normally show the cut.
   */
  protected capSection(items: ScenePart[], side: 1 | -1, z: number): void {
    const gl = this.gl;
    if (!gl?.getContextAttributes()?.stencil) return;
    const quad = this.matTRS(0, 0, z, 0, 0, 0, 40, 40, 0.0002);
    gl.enable(gl.STENCIL_TEST);
    gl.cullFace(gl.FRONT);
    for (const item of items) {
      // An odd number of surfaces behind the plane means the plane is inside the solid there
      gl.stencilFunc(gl.ALWAYS, 0, 1);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
      gl.colorMask(false, false, false, false);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.uniform4f(this.loc.uClipA, 0, 0, side, z * side);
      this.drawItem(item.mesh!, item.model, item.color, item.spec);
      gl.uniform4f(this.loc.uClipA, 0, 0, 0, 0);
      gl.colorMask(true, true, true, true);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);

      // Only the back of the quad is drawn, which the shader paints with the flat section colour
      gl.stencilFunc(gl.NOTEQUAL, 0, 1);
      gl.stencilOp(gl.KEEP, gl.ZERO, gl.ZERO);
      gl.uniform4fv(this.loc.uSection, this.sectionColor(item));
      this.drawItem(this.meshes.box, quad, item.color, item.spec);
      gl.uniform4f(this.loc.uSection, 0, 0, 0, 0);
    }
    gl.cullFace(gl.BACK);
    gl.disable(gl.STENCIL_TEST);
  }

  private sectionColor({ section, color: c }: ScenePart): Color4 {
    return section ?? [c[0] * 0.8 + 0.12, c[1] * 0.8 + 0.12, c[2] * 0.8 + 0.12, 1];
  }

  private recordHoverItem(item: ScenePart, model: Float32Array): void {
    if (!item.mesh) {
      this.recordHoverPart(item.type, model, item.meta);
      return;
    }
    for (const box of item.hoverBoxes ?? []) {
      const m = new Float32Array(box);
      for (const k of [12, 13, 14]) m[k] += model[k];
      this.recordHoverPart('box', m, item.meta);
    }
  }

  /** Registers a simple stand-in shape for hover picking, for meshes drawn with a null type. */
  protected recordHoverProxy(type: MeshType, model: Float32Array, meta: PartInspectMeta): void {
    const exp = this.getExplodeScale();
    if (exp > 0.001 && meta.explode) {
      model[12] += meta.explode[0] * exp;
      model[13] += meta.explode[1] * exp;
      model[14] += meta.explode[2] * exp;
    }
    this.recordHoverPart(type, model, meta);
  }

  public drawDynamicItem(
    mesh: MeshBuffer,
    type: MeshType | null,
    model: Float32Array,
    color: Color4,
    spec: Spec2,
    meta?: PartInspectMeta,
    cachedNormMat?: Float32Array
  ): void {
    const exp = this.getExplodeScale();
    if (exp > 0.001 && meta?.explode) {
      this._explodeModelTmp.set(model);
      this._explodeModelTmp[12] += meta.explode[0] * exp;
      this._explodeModelTmp[13] += meta.explode[1] * exp;
      this._explodeModelTmp[14] += meta.explode[2] * exp;
      const nMat = this.normalMat3(this._explodeModelTmp, this._explodeNormTmp);
      if (type) this.recordHoverPart(type, this._explodeModelTmp, meta);
      this.drawItem(mesh, this._explodeModelTmp, color, spec, nMat);
      return;
    }
    if (type) this.recordHoverPart(type, model, meta);
    this.drawItem(mesh, model, color, spec, cachedNormMat);
  }

  private matInvert4(m: Float32Array): Float32Array | null {
    const out = this._invMatTmp;
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(det) < 1e-8) return null;
    det = 1.0 / det;

    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }

  /** The nearest part under the mouse and how far it is, in the units of the scene it is drawn in. */
  public pickHoveredPart(clientX: number, clientY: number): { meta: PartInspectMeta; dist: number } | null {
    if (!this.lastViewProj || this.hoverCount === 0) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    if (ndcX < -1 || ndcX > 1 || ndcY < -1 || ndcY > 1) return null;

    const invVP = this.matInvert4(this.lastViewProj);
    if (!invVP) return null;

    const unproject = (zNdc: number): [number, number, number] => {
      const x = invVP[0] * ndcX + invVP[4] * ndcY + invVP[8] * zNdc + invVP[12];
      const y = invVP[1] * ndcX + invVP[5] * ndcY + invVP[9] * zNdc + invVP[13];
      const z = invVP[2] * ndcX + invVP[6] * ndcY + invVP[10] * zNdc + invVP[14];
      const w = invVP[3] * ndcX + invVP[7] * ndcY + invVP[11] * zNdc + invVP[15] || 1;
      return [x / w, y / w, z / w];
    };

    const pNear = unproject(-1);
    const pFar = unproject(1);
    let rdx = pFar[0] - pNear[0];
    let rdy = pFar[1] - pNear[1];
    let rdz = pFar[2] - pNear[2];
    const rLen = Math.hypot(rdx, rdy, rdz) || 1;
    rdx /= rLen;
    rdy /= rLen;
    rdz /= rLen;

    let bestT = Infinity;
    let bestMeta: PartInspectMeta | null = null;

    for (let i = 0; i < this.hoverCount; i++) {
      const entry = this.hoverPool[i];
      const m = entry.model;
      const sx = Math.hypot(m[0], m[1], m[2]) || 1e-4;
      const sy = Math.hypot(m[4], m[5], m[6]) || 1e-4;
      const sz = Math.hypot(m[8], m[9], m[10]) || 1e-4;

      const u0x = m[0] / sx, u0y = m[1] / sx, u0z = m[2] / sx;
      const u1x = m[4] / sy, u1y = m[5] / sy, u1z = m[6] / sy;
      const u2x = m[8] / sz, u2y = m[9] / sz, u2z = m[10] / sz;

      const isBox = entry.type === 'box' || entry.type === 'bevelBox';
      const hx = sx * (isBox ? 0.54 : 1.02);
      const hy = sy * 0.56;
      const hz = sz * (isBox ? 0.54 : 1.02);

      const ocx = m[12] - pNear[0];
      const ocy = m[13] - pNear[1];
      const ocz = m[14] - pNear[2];

      let tMin = 0;
      let tMax = bestT;
      let hit = true;

      for (let axis = 0; axis < 3; axis++) {
        const ax = axis === 0 ? u0x : axis === 1 ? u1x : u2x;
        const ay = axis === 0 ? u0y : axis === 1 ? u1y : u2y;
        const az = axis === 0 ? u0z : axis === 1 ? u1z : u2z;
        const h = axis === 0 ? hx : axis === 1 ? hy : hz;
        const e = ax * ocx + ay * ocy + az * ocz;
        const f = ax * rdx + ay * rdy + az * rdz;
        if (Math.abs(f) > 1e-5) {
          let t1 = (e - h) / f;
          let t2 = (e + h) / f;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
          }
          if (t1 > tMin) tMin = t1;
          if (t2 < tMax) tMax = t2;
          if (tMin > tMax) {
            hit = false;
            break;
          }
        } else if (-e - h > 0 || -e + h < 0) {
          hit = false;
          break;
        }
      }

      for (const [nx, ny, nz, w] of entry.cut ?? []) {
        const toPlane = w - (nx * pNear[0] + ny * pNear[1] + nz * pNear[2]);
        const speed = nx * rdx + ny * rdy + nz * rdz;
        if (Math.abs(speed) < 1e-6) hit = hit && toPlane >= 0;
        else if (speed > 0) tMax = Math.min(tMax, toPlane / speed);
        else tMin = Math.max(tMin, toPlane / speed);
      }
      if (tMin > tMax) hit = false;

      if (hit && tMin < bestT) {
        bestT = tMin;
        bestMeta = entry.meta;
      }
    }

    return bestMeta && { meta: bestMeta, dist: bestT * (this.hostFrame?.scale ?? 1) };
  }

  public addPart(
    targetList: ScenePart[],
    type: MeshType,
    model: Float32Array,
    color: Color4,
    spec: Spec2 = [0.48, 38],
    meta?: PartInspectMeta
  ): void {
    targetList.push({
      type,
      model,
      color,
      spec,
      meta: meta ?? this.currentInspectMeta ?? undefined,
      cut: this.currentCut ?? undefined,
    });
  }

  public addPipe(
    targetList: ScenePart[],
    points: Vec3[],
    radius: number,
    color: Color4,
    spec: Spec2 = [0.62, 52],
    couplerIndices: number[] = [],
    smooth = true
  ): void {
    const lowPerf = appState.isPerfEnabled();
    const C_COUPLER: Color4 = [0.14, 0.19, 0.28, 1.0];
    const C_CLAMP: Color4 = [0.82, 0.86, 0.9, 1.0];
    const addSeg = (p1: Vec3, p2: Vec3, r: number, col: Color4, sp: Spec2) => {
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const dz = p2[2] - p1[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 0.001) return;
      const uy = dy / len;
      const ux = dx / len;
      const uz = dz / len;
      const mx = (p1[0] + p2[0]) * 0.5;
      const my = (p1[1] + p2[1]) * 0.5;
      const mz = (p1[2] + p2[2]) * 0.5;
      const ax = uz;
      const az = -ux;
      const axisLen = Math.hypot(ax, az);
      const m =
        axisLen < 1e-4
          ? this.matTRS(mx, my, mz, uy < 0 ? Math.PI : 0, 0, 0, r, len, r)
          : this.matAxisAngle(
              mx,
              my,
              mz,
              ax,
              0,
              az,
              Math.acos(Math.max(-1, Math.min(1, uy))),
              r,
              len,
              r
            );
      this.addPart(targetList, 'cyl', m, col, sp);
    };

    for (const ci of couplerIndices) {
      if (ci >= 0 && ci < points.length - 1) {
        const p1 = points[ci];
        const p2 = points[ci + 1];
        const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
        if (len > 0.16) {
          const mx = (p1[0] + p2[0]) * 0.5;
          const my = (p1[1] + p2[1]) * 0.5;
          const mz = (p1[2] + p2[2]) * 0.5;
          const u: Vec3 = [(p2[0] - p1[0]) / len, (p2[1] - p1[1]) / len, (p2[2] - p1[2]) / len];
          const s0: Vec3 = [mx - u[0] * 0.06, my - u[1] * 0.06, mz - u[2] * 0.06];
          const s1: Vec3 = [mx + u[0] * 0.06, my + u[1] * 0.06, mz + u[2] * 0.06];
          addSeg(s0, s1, radius * 1.24, C_COUPLER, [0.22, 16]);
          if (!lowPerf) {
            addSeg(
              [mx - u[0] * 0.052, my - u[1] * 0.052, mz - u[2] * 0.052],
              [mx - u[0] * 0.036, my - u[1] * 0.036, mz - u[2] * 0.036],
              radius * 1.31,
              C_CLAMP,
              [0.82, 68]
            );
            addSeg(
              [mx + u[0] * 0.036, my + u[1] * 0.036, mz + u[2] * 0.036],
              [mx + u[0] * 0.052, my + u[1] * 0.052, mz + u[2] * 0.052],
              radius * 1.31,
              C_CLAMP,
              [0.82, 68]
            );
          }
        }
      }
    }

    const curvePts =
      smooth && !lowPerf && points.length >= 3
        ? filletPath(points, couplerIndices.length > 0 ? 0.18 : 0.24)
        : points;

    for (let i = 0; i < curvePts.length - 1; i++) {
      addSeg(curvePts[i], curvePts[i + 1], radius, color, spec);
      if (i > 0) {
        const p1 = curvePts[i];
        this.addPart(
          targetList,
          'sphere',
          this.matTRS(p1[0], p1[1], p1[2], 0, 0, 0, radius * 1.01, radius * 1.01, radius * 1.01),
          color,
          spec
        );
      }
    }
  }

  public samplePolyline(pts: Vec3[], t: number): { pos: Vec3; dir: Vec3 } | null {
    if (!pts || pts.length < 2) return null;
    const segLens: number[] = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(
        pts[i + 1][0] - pts[i][0],
        pts[i + 1][1] - pts[i][1],
        pts[i + 1][2] - pts[i][2]
      );
      segLens.push(len);
      total += len;
    }
    if (total < 1e-4) return { pos: pts[0], dir: [1, 0, 0] };
    const targetD = Math.max(0, Math.min(1, t)) * total;
    let acc = 0;
    for (let i = 0; i < segLens.length; i++) {
      const len = segLens[i];
      if (acc + len >= targetD || i === segLens.length - 1) {
        const lt = len > 1e-5 ? (targetD - acc) / len : 0;
        const a = pts[i];
        const b = pts[i + 1];
        const inv = len > 1e-5 ? 1 / len : 1;
        return {
          pos: [a[0] + (b[0] - a[0]) * lt, a[1] + (b[1] - a[1]) * lt, a[2] + (b[2] - a[2]) * lt],
          dir: [(b[0] - a[0]) * inv, (b[1] - a[1]) * inv, (b[2] - a[2]) * inv],
        };
      }
      acc += len;
    }
    return { pos: pts[pts.length - 1], dir: [1, 0, 0] };
  }

  public bindEvents(): void {
    const bg = document.getElementById(this.stageId);
    const targetEl = bg || this.canvas;
    targetEl.addEventListener('contextmenu', (e) => e.preventDefault());

    targetEl.addEventListener('pointerdown', (e) => {
      this.hoverCallback?.(null, 0, 0);
      if (this.assemblyAnimActive) {
        this.stopAssemblySequence(false);
      }
      try {
        targetEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
      this.pointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        button: e.button,
        shift: e.shiftKey,
      });
      if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
      this._needsRender = true;
    });

    targetEl.addEventListener('pointerenter', () => {
      this._pointerInsideCanvas = true;
      this._needsRender = true;
    });
    targetEl.addEventListener('pointermove', (e) => {
      this._pointerInsideCanvas = true;
      const prev = this.pointers.get(e.pointerId);
      if (!prev) {
        if (this.pointers.size === 0 && this.hoverCallback && !this.assemblyAnimActive) {
          if (this.hoverCount === 0) {
            this._needsRender = true;
          }
          const hit = this.pickHoveredPart(e.clientX, e.clientY);
          this.hoverCallback(hit?.meta ?? null, e.clientX, e.clientY);
        }
        return;
      }
      this.hoverCallback?.(null, 0, 0);
      this._needsRender = true;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;

      if (this.pointers.size === 1) {
        const isPan =
          prev.button === 2 ||
          prev.button === 1 ||
          e.shiftKey ||
          (e.buttons & 2) !== 0 ||
          (e.buttons & 4) !== 0;
        if (isPan) {
          const panScale = 0.0055 * (this.baseDist / this.targetCam.zoom);
          this.targetCam.panX -= dx * panScale;
          this.targetCam.panY += dy * panScale;
        } else {
          this.targetCam.yaw -= dx * 0.0085;
          this.targetCam.pitch = Math.max(
            -1.25,
            Math.min(1.42, this.targetCam.pitch + dy * 0.0085)
          );
        }
      } else if (this.pointers.size === 2) {
        const pts = Array.from(this.pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.lastPinchDist > 0) {
          const ratio = dist / this.lastPinchDist;
          this.targetCam.zoom = Math.max(0.45, Math.min(2.6, this.targetCam.zoom * ratio));
        }
        this.lastPinchDist = dist;
      }
    });

    const endPtr = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinchDist = 0;
    };
    targetEl.addEventListener('pointerup', endPtr);
    targetEl.addEventListener('pointercancel', endPtr);
    targetEl.addEventListener('pointerleave', () => {
      this._pointerInsideCanvas = false;
      this.hoverCallback?.(null, 0, 0);
    });

    targetEl.addEventListener(
      'wheel',
      (e) => {
        if (this.assemblyAnimActive) {
          this.stopAssemblySequence(false);
        }
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0011);
        this.targetCam.zoom = Math.max(0.45, Math.min(2.6, this.targetCam.zoom * factor));
        this._needsRender = true;
      },
      { passive: false }
    );

    targetEl.addEventListener('dblclick', () => this.resetView());

    window.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.resize()).observe(this.canvas.parentElement || this.canvas);
    }
  }

  public setRightPanelVisible(visible: boolean, compact = false): void {
    const isDesktop = window.innerWidth > 1020;
    const prevPanX = this.defaultCam.panX;
    const nextPanX = visible && isDesktop ? (compact ? 0.58 : 0.78) : 0.0;
    const nextPanY = isDesktop ? (visible ? (compact ? -0.02 : -0.05) : 0.04) : 0.12;
    this.defaultCam.panX = nextPanX;
    this.defaultCam.panY = nextPanY;
    if (Math.abs(this.targetCam.panX - prevPanX) < 0.12) {
      this.targetCam.panX = nextPanX;
      this.targetCam.panY = nextPanY;
    }
    this._needsRender = true;
  }

  /** Tells the camera how many CSS pixels menus cover at each side of the canvas. */
  public setViewInset(inset: Partial<ViewInset>): void {
    this.fitFreeArea = true;
    this.targetInset = { left: 0, right: 0, bottom: 0, ...inset };
    this._needsRender = true;
  }

  public resetView(): void {
    const isDesktop = window.innerWidth > 1020;
    const dyEl = document.getElementById(this.dashboardMainId);
    const rightVis = dyEl ? !dyEl.classList.contains('dyno-hidden') : false;
    const rightCompact = dyEl ? dyEl.classList.contains('dyno-compact') : false;
    this.defaultCam.panX = rightVis && isDesktop ? (rightCompact ? 0.58 : 0.78) : 0.0;
    this.defaultCam.panY = isDesktop ? (rightVis ? (rightCompact ? -0.02 : -0.05) : 0.04) : 0.12;
    this.targetCam = { ...this.defaultCam };
    this._needsRender = true;
  }

  public resize(): void {
    const target = this.canvas.parentElement || this.canvas;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.cssWidth = rect.width;
    this.cssHeight = rect.height;
    const perfOn = appState.isPerfEnabled();
    const cadOn = appState.isCadRealismEnabled();
    const dpr = Math.min(window.devicePixelRatio || 1, cadOn ? 2 : perfOn ? 1 : 1.5);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this._needsRender = true;
    }
  }

  /** Shared FPS-cap throttle honoring Settings (30 / 60 / 120 FPS). */
  protected shouldThrottleFrame(now: number): boolean {
    const cap = appState.getFpsCap();
    const minMs = cap === 30 ? 31.0 : cap === 60 ? 15.0 : 7.0;
    return Boolean(this._lastFrameMs && now - this._lastFrameMs < minMs && !this._needsRender);
  }

  protected resetUniformCache(): void {
    this._boundMesh = null;
    this._lastColor[0] = NaN;
    this._lastSpec[0] = NaN;
  }

  public drawItem(
    mesh: MeshBuffer,
    model: Float32Array,
    color: Color4,
    spec: Spec2,
    cachedNormMat?: Float32Array
  ): void {
    const gl = this.gl!;
    const nMat =
      cachedNormMat && cachedNormMat.length === 9
        ? cachedNormMat
        : this.normalMat3(model, this._normTmp);
    gl.uniformMatrix4fv(this.loc.uModel, false, model);
    gl.uniformMatrix3fv(this.loc.uNormalMat, false, nMat);
    const lc = this._lastColor;
    if (lc[0] !== color[0] || lc[1] !== color[1] || lc[2] !== color[2] || lc[3] !== color[3]) {
      lc[0] = color[0];
      lc[1] = color[1];
      lc[2] = color[2];
      lc[3] = color[3];
      gl.uniform4fv(this.loc.uColor, color);
    }
    const ls = this._lastSpec;
    if (ls[0] !== spec[0] || ls[1] !== spec[1]) {
      ls[0] = spec[0];
      ls[1] = spec[1];
      gl.uniform2fv(this.loc.uSpec, spec);
    }

    if (this._boundMesh !== mesh) {
      this._boundMesh = mesh;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
      gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
      gl.vertexAttribPointer(this.loc.aNorm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);
    }
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  public resumeLoop(): void {
    this.resize();
    this.lastTime = performance.now();
    this._needsRender = true;
    if (this._loopPaused) {
      this._loopPaused = false;
      requestAnimationFrame((t) => this.loop(t));
    }
  }

  protected stepCamera(dt: number): boolean {
    if (this.autoRotate && this.pointers.size === 0) {
      this.targetCam.yaw += dt * 0.36;
    }

    const camMoving =
      Math.abs(this.targetCam.yaw - this.cam.yaw) > 1e-4 ||
      Math.abs(this.targetCam.pitch - this.cam.pitch) > 1e-4 ||
      Math.abs(this.targetCam.zoom - this.cam.zoom) > 1e-4 ||
      Math.abs(this.targetCam.panX - this.cam.panX) > 1e-4 ||
      Math.abs(this.targetCam.panY - this.cam.panY) > 1e-4;

    if (camMoving) {
      const rate = this.assemblyAnimActive ? 15 : this.pointers.size > 0 ? 14 : 9.0;
      const damp = 1 - Math.exp(-rate * dt);
      this.cam.yaw += (this.targetCam.yaw - this.cam.yaw) * damp;
      this.cam.pitch += (this.targetCam.pitch - this.cam.pitch) * damp;
      this.cam.zoom += (this.targetCam.zoom - this.cam.zoom) * damp;
      this.cam.panX += (this.targetCam.panX - this.cam.panX) * damp;
      this.cam.panY += (this.targetCam.panY - this.cam.panY) * damp;
    } else {
      this.cam.yaw = this.targetCam.yaw;
      this.cam.pitch = this.targetCam.pitch;
      this.cam.zoom = this.targetCam.zoom;
      this.cam.panX = this.targetCam.panX;
      this.cam.panY = this.targetCam.panY;
    }

    let framingMoving = false;
    if (!this.framingInitialized) {
      this.currentBaseDist = this.baseDist;
      this.currentSceneCenterX = this.sceneCenterX;
      this.framingInitialized = true;
    } else {
      framingMoving =
        Math.abs(this.baseDist - this.currentBaseDist) > 1e-3 ||
        Math.abs(this.sceneCenterX - this.currentSceneCenterX) > 1e-3;
      if (framingMoving) {
        const framingDamp = 1 - Math.exp(-8.5 * dt);
        this.currentBaseDist += (this.baseDist - this.currentBaseDist) * framingDamp;
        this.currentSceneCenterX += (this.sceneCenterX - this.currentSceneCenterX) * framingDamp;
      } else {
        this.currentBaseDist = this.baseDist;
        this.currentSceneCenterX = this.sceneCenterX;
      }
    }

    let insetMoving = false;
    const insetDamp = 1 - Math.exp(-9.0 * dt);
    for (const side of ['left', 'right', 'bottom'] as const) {
      const diff = this.targetInset[side] - this.viewInset[side];
      if (Math.abs(diff) > 0.5) {
        this.viewInset[side] += diff * insetDamp;
        insetMoving = true;
      } else {
        this.viewInset[side] = this.targetInset[side];
      }
    }

    return camMoving || framingMoving || insetMoving;
  }

  /**
   * Draws this model inside the scene of `host`, which shares its canvas and WebGL context. `turned`
   * faces it the other way. The host must select its own shader program again afterwards.
   */
  public drawAt(
    host: BaseMotor3DViewer,
    frame: { eye: Vec3; viewProj: Float32Array },
    pos: Vec3,
    scale: number,
    turned: boolean
  ): void {
    const d = turned ? -1 : 1;
    const { eye, viewProj } = frame;
    this.cutaway = host.cutaway;
    this.beginFrameMatPool();
    const root = this.matTRS(pos[0], pos[1], pos[2], 0, turned ? Math.PI : 0, 0, scale, scale, scale);
    this.hostFrame = {
      eye: [(d * (eye[0] - pos[0])) / scale, (eye[1] - pos[1]) / scale, (d * (eye[2] - pos[2])) / scale],
      viewProj: this.matMul(viewProj, root),
      scale,
    };
    this.gl!.useProgram(this.prog);
    this.renderGL();
    this.endFrameMatPool();
  }

  protected computeCameraFraming(w: number, h: number): { eye: Vec3; viewProj: Float32Array } {
    if (this.hostFrame) return this.hostFrame;
    const exp = this.getExplodeScale();
    const effBaseDist = this.framingInitialized ? this.currentBaseDist : this.baseDist;
    const effSceneCenterX = this.framingInitialized ? this.currentSceneCenterX : this.sceneCenterX;
    const free = this.fitFreeArea
      ? insetFraming(this.viewInset, this.cssWidth, this.cssHeight, this.sceneAspect)
      : { x: 0, y: 0, distance: 1 };
    const dist = (effBaseDist / this.cam.zoom) * (1.0 + 0.72 * exp) * free.distance;
    const cy = Math.cos(this.cam.pitch);
    const sy = Math.sin(this.cam.pitch);
    const cx = Math.cos(this.cam.yaw);
    const sx = Math.sin(this.cam.yaw);

    const rightX = cx;
    const rightZ = -sx;
    const tx = (effSceneCenterX || 0) + this.cam.panX * rightX;
    const ty = this.sceneCenterY + this.cam.panY + 0.72 * exp;
    const tz = this.cam.panX * rightZ;

    const eye: Vec3 = [tx + dist * cy * sx, ty + dist * sy, tz + dist * cy * cx];
    const proj = this.matPersp(0.68, w / h, 0.04, 80.0);
    proj[8] = -free.x;
    proj[9] = -free.y;
    const view = this.matLookAt(eye, [tx, ty, tz], [0, 1, 0]);
    const viewProj = this.matMul(proj, view);
    return { eye, viewProj };
  }

  protected beginGLFrame(): {
    gl: WebGLRenderingContext;
    eye: Vec3;
    viewProj: Float32Array;
    lowPerf: number;
  } | null {
    const gl = this.gl;
    if (!gl) return null;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (!w || !h) return null;
    gl.viewport(0, 0, w, h);
    const studioOn = appState.isStudioBgEnabled();
    const cadRealism = appState.isCadRealismEnabled() ? 1.0 : 0.0;
    const cinematicOn = appState.isFineTunerEnabled() || this.assemblyAnimActive ? 1.0 : 0.0;
    if (studioOn) {
      if (cinematicOn > 0.5) {
        gl.clearColor(0.003, 0.004, 0.007, 1.0);
      } else {
        gl.clearColor(0.012, 0.014, 0.02, 1.0);
      }
    } else {
      gl.clearColor(0, 0, 0, 0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const { eye, viewProj } = this.computeCameraFraming(w, h);
    this._savedViewProj.set(viewProj);
    this.lastViewProj = this._savedViewProj;
    this.hoverCount = 0;
    const lowPerf = appState.isPerfEnabled() ? 1.0 : 0.0;

    if (lowPerf > 0.5 && this.loMeshes) {
      this.meshes = this.loMeshes;
    } else if (this.hiMeshes) {
      this.meshes = this.hiMeshes;
    }
    this.resetUniformCache();
    gl.uniformMatrix4fv(this.loc.uViewProj, false, viewProj);
    gl.uniform3fv(this.loc.uCamPos, eye);
    gl.uniform1f(this.loc.uLowPerf, lowPerf);
    if (this.loc.uCinematic) gl.uniform1f(this.loc.uCinematic, cinematicOn);
    if (this.loc.uCadRealism) gl.uniform1f(this.loc.uCadRealism, cadRealism);
    if (this.loc.uExposure) gl.uniform1f(this.loc.uExposure, appState.getGarageExposureGain());

    if (!this._staticSorted) {
      this._staticSorted = true;
      this.staticOpaque.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
      this.staticTrans.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
    }

    return { gl, eye, viewProj, lowPerf };
  }

  public clearEnvBatches(): void {
    const gl = this.gl;
    if (gl) {
      for (const b of this.envBatches) {
        if (b.vbo) gl.deleteBuffer(b.vbo);
      }
    }
    this.envBatches = [];
  }

  public hasEnv(): boolean {
    return this.envOpaque.length > 0 || this.envBatches.length > 0;
  }

  public setEnvParts(parts: ScenePart[]): void {
    this.clearEnvBatches();
    const gl = this.gl;
    // GPU-instance the studio garage in ALL modes (CAD PBR and fast non-CAD Blinn-Phong)
    if (gl && this.instExt && this.instProg && parts.length > 0) {
      const packed = packInstancedBatches(parts);
      for (const batch of packed) {
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, batch.data, gl.STATIC_DRAW);
        this.envBatches.push({
          type: batch.type,
          clipSide: batch.clipSide,
          clipLim: batch.clipLim,
          count: batch.count,
          vbo,
        });
      }
      this.envOpaque = [];
    } else {
      this.envOpaque = parts;
    }
    this._staticSorted = false;
    this._needsRender = true;
  }

  private isEnvClipped(clipSide: string | null | undefined, clipLim: number | undefined, eye: Vec3): boolean {
    if (!clipSide) return false;
    const lim = clipLim ?? 0;
    if (clipSide === 'negZ' && eye[2] <= lim) return true;
    if (clipSide === 'posZ' && eye[2] >= lim) return true;
    if (clipSide === 'negX' && eye[0] <= lim) return true;
    if (clipSide === 'posX' && eye[0] >= lim) return true;
    if (clipSide === 'ceil' && eye[1] >= lim) return true;
    if (clipSide === 'floor' && eye[1] <= lim) return true;
    return false;
  }

  protected drawEnv(eye: Vec3, viewProj?: Float32Array): void {
    const gl = this.gl;
    const lowPerf = appState.isPerfEnabled();
    if (gl && this.envBatches.length > 0 && this.instExt && this.instProg && this.instLoc) {
      const ext = this.instExt;
      const loc = this.instLoc;
      const vp = viewProj ?? this._savedViewProj;
      const cinOn = appState.isFineTunerEnabled() ? 1.0 : 0.0;
      const usePbr = appState.isCadRealismEnabled() && !lowPerf ? 1.0 : 0.0;

      gl.useProgram(this.instProg);
      gl.uniformMatrix4fv(loc.uViewProj, false, vp);
      gl.uniform3fv(loc.uCamPos, eye);
      if (loc.uCinematic) gl.uniform1f(loc.uCinematic, cinOn);
      if (loc.uUsePbr) gl.uniform1f(loc.uUsePbr, usePbr);
      if (loc.uExposure) gl.uniform1f(loc.uExposure, appState.getGarageExposureGain());

      const instAttrs: Array<[number, number]> = [
        [loc.aInstRow0, 0],
        [loc.aInstRow1, 16],
        [loc.aInstRow2, 32],
        [loc.aInstColor, 48],
        [loc.aInstPbr, 64],
      ];
      gl.enableVertexAttribArray(loc.aPos);
      gl.enableVertexAttribArray(loc.aNorm);
      for (const [aLoc] of instAttrs) {
        if (aLoc >= 0) {
          gl.enableVertexAttribArray(aLoc);
          ext.vertexAttribDivisorANGLE(aLoc, 1);
        }
      }

      for (const batch of this.envBatches) {
        if (this.isEnvClipped(batch.clipSide, batch.clipLim, eye)) continue;
        const meshType = lowPerf && batch.type === 'bevelBox' ? 'box' : batch.type;
        const mesh = this.meshes[meshType];
        if (!mesh || !batch.vbo) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
        gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
        gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);

        gl.bindBuffer(gl.ARRAY_BUFFER, batch.vbo);
        for (const [aLoc, byteOffset] of instAttrs) {
          if (aLoc >= 0) {
            gl.vertexAttribPointer(aLoc, 4, gl.FLOAT, false, INSTANCE_STRIDE_BYTES, byteOffset);
          }
        }
        ext.drawElementsInstancedANGLE(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0, batch.count);
      }

      for (const [aLoc] of instAttrs) {
        if (aLoc >= 0) {
          ext.vertexAttribDivisorANGLE(aLoc, 0);
          gl.disableVertexAttribArray(aLoc);
        }
      }
      gl.useProgram(this.prog);
      gl.enableVertexAttribArray(this.loc.aPos);
      gl.enableVertexAttribArray(this.loc.aNorm);
      this.resetUniformCache();
      return;
    }

    for (const item of this.envOpaque) {
      if (this.isEnvClipped(item.clipSide, item.clipLim, eye)) continue;
      const nMat =
        item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
      const meshType = lowPerf && item.type === 'bevelBox' ? 'box' : item.type;
      this.drawItem(this.meshes[meshType], item.model, item.color, item.spec, nMat);
    }
  }

  protected drawEnvAndStaticOpaque(eye: Vec3): void {
    this.drawEnv(eye);
    this.drawPartListWithAssembly(this.staticOpaque);
  }

  /** Renders CAD Realism volumetric smoke/steam and additive backfire flame/spark particles. */
  protected drawParticles(system: ExhaustParticleSystem, viewProj?: Float32Array): void {
    const gl = this.gl;
    if (!gl || !this.particleProg || !this.particleLoc || !this.particleVbo) return;
    const packed = system.pack();
    if (packed.smokeCount === 0 && packed.additiveCount === 0) return;

    const loc = this.particleLoc;
    const vp = viewProj ?? this._savedViewProj;
    const scalePx = Math.max(120, this.canvas.height * 1.25);

    gl.useProgram(this.particleProg);
    gl.uniformMatrix4fv(loc.uViewProj, false, vp);
    gl.uniform1f(loc.uScalePx, scalePx);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
    if (loc.aPosSize >= 0) gl.enableVertexAttribArray(loc.aPosSize);
    if (loc.aColor >= 0) gl.enableVertexAttribArray(loc.aColor);
    if (loc.aMeta >= 0) gl.enableVertexAttribArray(loc.aMeta);

    const bindStride = () => {
      if (loc.aPosSize >= 0) gl.vertexAttribPointer(loc.aPosSize, 4, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 0);
      if (loc.aColor >= 0) gl.vertexAttribPointer(loc.aColor, 4, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 16);
      if (loc.aMeta >= 0) gl.vertexAttribPointer(loc.aMeta, 2, gl.FLOAT, false, PARTICLE_STRIDE_BYTES, 32);
    };

    const uploadParticles = (arr: Float32Array, count: number) => {
      const floatCount = count * PARTICLE_FLOATS;
      if (floatCount > this.particleVboCapFloats) {
        this.particleVboCapFloats = Math.max(floatCount, 4096);
        gl.bufferData(gl.ARRAY_BUFFER, this.particleVboCapFloats * 4, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr.subarray(0, floatCount));
    };

    gl.enable(gl.BLEND);
    gl.depthMask(false);

    if (packed.smokeCount > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      uploadParticles(packed.smokeData, packed.smokeCount);
      bindStride();
      gl.drawArrays(gl.POINTS, 0, packed.smokeCount);
    }

    if (packed.additiveCount > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      uploadParticles(packed.additiveData, packed.additiveCount);
      bindStride();
      gl.drawArrays(gl.POINTS, 0, packed.additiveCount);
    }

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    if (loc.aPosSize >= 0) gl.disableVertexAttribArray(loc.aPosSize);
    if (loc.aColor >= 0) gl.disableVertexAttribArray(loc.aColor);
    if (loc.aMeta >= 0) gl.disableVertexAttribArray(loc.aMeta);

    gl.useProgram(this.prog);
    gl.enableVertexAttribArray(this.loc.aPos);
    gl.enableVertexAttribArray(this.loc.aNorm);
    this.resetUniformCache();
  }

  public startAssemblySequence(
    durationMs = 10500,
    callbacks?: {
      onProgress?: (progress: number, stage: number) => void;
      onComplete?: () => void;
    }
  ): void {
    this.hoverCallback?.(null, 0, 0);
    this.assemblyAnimActive = true;
    this.assemblyProgress = 0;
    this.assemblyStage = 0;
    this.assemblyStartMs = performance.now();
    this.assemblyDurationMs = Math.max(1200, durationMs);
    this.assemblyCallbacks = callbacks;
    this.autoRotate = false;
    this.cam.yaw = -1.38;
    this.cam.pitch = 0.14;
    this.cam.zoom = 1.52;
    this.cam.panX = -0.95;
    this.cam.panY = 0.02;
    this.targetCam = {
      ...this.defaultCam,
      yaw: -1.38,
      pitch: 0.14,
      zoom: 1.52,
      panX: -0.95,
      panY: 0.02,
    };
    this._needsRender = true;
    callbacks?.onProgress?.(0, 0);
  }

  public stopAssemblySequence(snapCamera = false): void {
    if (!this.assemblyAnimActive) return;
    this.assemblyAnimActive = false;
    this.assemblyProgress = 1.0;
    this.assemblyStage = 3;
    if (snapCamera) {
      this.resetView();
    } else {
      const tau = Math.PI * 2;
      this.cam.yaw = ((this.cam.yaw % tau) + tau) % tau;
      if (this.cam.yaw > Math.PI) this.cam.yaw -= tau;
      this.targetCam.yaw = this.cam.yaw;
    }
    const cb = this.assemblyCallbacks;
    this.assemblyCallbacks = undefined;
    this._needsRender = true;
    cb?.onComplete?.();
  }

  protected stepAssemblySequence(now: number, dt: number, isEngineRunning: boolean): boolean {
    if (!this.assemblyAnimActive) return false;
    const p = Math.max(0, Math.min(1, (now - this.assemblyStartMs) / this.assemblyDurationMs));
    this.assemblyProgress = p;
    const stage = p < 0.2 ? 0 : p < 0.54 ? 1 : p < 0.84 ? 2 : 3;
    this.assemblyStage = stage;

    const kfs = [
      { p: 0.0, yaw: -1.42, pitch: 0.12, zoom: 1.55, panX: -0.92, panY: -0.04 },
      { p: 0.14, yaw: -0.52, pitch: 0.08, zoom: 2.55, panX: -0.35, panY: 0.16 },
      { p: 0.32, yaw: 0.18, pitch: 0.05, zoom: 3.40, panX: 0.04, panY: 0.28 },
      { p: 0.50, yaw: 1.12, pitch: 0.24, zoom: 2.75, panX: 0.42, panY: 0.16 },
      { p: 0.66, yaw: 2.38, pitch: 0.30, zoom: 2.10, panX: 0.22, panY: 0.12 },
      { p: 0.80, yaw: 3.85, pitch: 0.38, zoom: 1.58, panX: -0.10, panY: 0.10 },
      {
        p: 0.91,
        yaw: 5.25,
        pitch: 0.42,
        zoom: 1.24,
        panX: this.defaultCam.panX,
        panY: this.defaultCam.panY + 0.06,
      },
      {
        p: 1.0,
        yaw: this.defaultCam.yaw + Math.PI * 2,
        pitch: this.defaultCam.pitch,
        zoom: this.defaultCam.zoom,
        panX: this.defaultCam.panX,
        panY: this.defaultCam.panY,
      },
    ];
    let idx = 0;
    while (idx < kfs.length - 2 && p > kfs[idx + 1].p) idx++;
    const a = kfs[idx];
    const b = kfs[idx + 1];
    const span = Math.max(1e-4, b.p - a.p);
    const u = Math.max(0, Math.min(1, (p - a.p) / span));
    const su = u * u * (3 - 2 * u);

    this.targetCam.yaw = a.yaw + (b.yaw - a.yaw) * su;
    this.targetCam.pitch = a.pitch + (b.pitch - a.pitch) * su;
    this.targetCam.zoom = a.zoom + (b.zoom - a.zoom) * su;
    this.targetCam.panX = a.panX + (b.panX - a.panX) * su;
    this.targetCam.panY = a.panY + (b.panY - a.panY) * su;

    if (!isEngineRunning) {
      const baseSpin = Math.sin(Math.min(1, p * 1.1) * Math.PI * 0.85);
      const revBlip = p > 0.42 && p < 0.80 ? Math.sin(((p - 0.42) / 0.38) * Math.PI) : 0;
      this.crankAngle += dt * (2.6 + 6.4 * baseSpin + 4.8 * revBlip);
    }

    this._needsRender = true;
    this.assemblyCallbacks?.onProgress?.(p, stage);

    if (p >= 1) {
      this.assemblyAnimActive = false;
      this.assemblyProgress = 1.0;
      this.cam = { ...this.defaultCam };
      this.targetCam = { ...this.defaultCam };
      const cb = this.assemblyCallbacks;
      this.assemblyCallbacks = undefined;
      cb?.onComplete?.();
    }
    return true;
  }

  protected getAssemblyReveal(startP: number, endP: number): number {
    if (!this.assemblyAnimActive || this.assemblyProgress >= 0.999) return 1.0;
    const t = (this.assemblyProgress - startP) / Math.max(0.01, endP - startP);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.pow(1 - t, 3);
  }

  protected drawPartListWithAssembly(parts: ScenePart[], overrideAlpha?: number, hover = true): void {
    const animating = this.assemblyAnimActive && this.assemblyProgress < 0.999;
    const exp = !animating ? this.getExplodeScale() : 0;
    for (const item of parts) {
      const mesh = item.mesh ?? this.meshes[item.type];
      const color =
        overrideAlpha !== undefined
          ? [item.color[0], item.color[1], item.color[2], overrideAlpha]
          : item.color;
      if (!animating) {
        if (exp > 0.001 && item.meta?.explode) {
          this._explodeModelTmp.set(item.model);
          this._explodeModelTmp[12] += item.meta.explode[0] * exp;
          this._explodeModelTmp[13] += item.meta.explode[1] * exp;
          this._explodeModelTmp[14] += item.meta.explode[2] * exp;
          const nMat = this.normalMat3(this._explodeModelTmp, this._explodeNormTmp);
          const [dx, dy, dz] = item.meta.explode;
          this.beginCut(item, dx * exp, dy * exp, dz * exp);
          if (hover) this.recordHoverItem(item, this._explodeModelTmp);
          this.drawItem(mesh, this._explodeModelTmp, color, item.spec, nMat);
        } else {
          const nMat =
            item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
          this.beginCut(item, 0, 0, 0);
          if (hover) this.recordHoverItem(item, item.model);
          this.drawItem(mesh, item.model, color, item.spec, nMat);
        }
        this.endCut();
        continue;
      }

      const px = item.model[12];
      const py = item.model[13];
      const pz = item.model[14];
      const partId = item.meta?.id || '';
      const microStagger = ((Math.abs(px * 0.19 + py * 0.13 + pz * 0.23) * 10) % 1) * 0.07;

      let startP = 0.36;
      let endP = 0.64;
      let ox = px * 0.35;
      let oy = 0.42;
      let oz = pz >= 0 ? 1.35 : -1.35;

      if (
        partId === 'ice-crank' ||
        partId === 'ice-conrod' ||
        partId === 'ice-piston' ||
        partId === 'ice-sump' ||
        partId === 'ice-flywheel' ||
        partId === 'ice-damper' ||
        partId === 'ev-rotor' ||
        partId === 'ev-shaft'
      ) {
        startP = 0.01 + microStagger;
        endP = 0.22 + microStagger;
        ox = partId === 'ice-flywheel' ? 1.1 : partId === 'ice-damper' ? -1.1 : 0;
        oy = partId === 'ice-sump' ? -0.85 : -0.42;
        oz = 0;
      } else if (
        partId === 'ice-block' ||
        partId === 'ice-head' ||
        partId === 'ice-valvetrain' ||
        partId === 'ice-timing' ||
        partId === 'ice-wankel' ||
        partId === 'ev-stator' ||
        partId === 'ev-housing'
      ) {
        startP = 0.14 + microStagger;
        endP = 0.40 + microStagger;
        ox = partId === 'ice-timing' ? -0.95 : 0;
        oy = partId === 'ice-block' ? 0.85 : 1.15;
        oz = pz * 0.32;
      } else if (
        partId === 'ice-intake' ||
        partId === 'ice-turbo' ||
        partId === 'ice-supercharger' ||
        partId === 'ice-intercooler' ||
        partId === 'ice-exhaust' ||
        partId === 'ev-inverter' ||
        partId === 'ev-battery'
      ) {
        startP = 0.36 + microStagger;
        endP = 0.66 + microStagger;
        ox = partId === 'ice-intercooler' ? -1.4 : px * 0.4;
        oy = partId === 'ice-supercharger' || partId === 'ev-inverter' ? 1.1 : 0.35;
        oz = partId === 'ice-exhaust' || partId === 'ice-turbo' ? -1.5 : 1.45;
      } else if (
        partId === 'ice-gearbox' ||
        partId === 'ice-hybrid' ||
        partId === 'ice-hybrid-motor' ||
        partId === 'ev-gearbox' ||
        partId === 'ev-diff'
      ) {
        startP = 0.56 + microStagger;
        endP = 0.84 + microStagger;
        ox = partId === 'ice-gearbox' ? 1.65 : 0.45;
        oy = partId === 'ice-hybrid' ? -0.55 : 0.25;
        oz = partId === 'ice-hybrid' ? 1.35 : pz * 0.3;
      } else if (Math.abs(pz) < 0.7 && py < 0.35 && Math.abs(px) < 1.35) {
        startP = 0.02 + microStagger;
        endP = 0.20 + microStagger;
        ox = 0;
        oy = -0.5;
        oz = 0;
      } else if (Math.abs(pz) < 0.96 && Math.abs(px) < 1.45) {
        startP = 0.14 + microStagger;
        endP = 0.36 + microStagger;
        ox = 0;
        oy = 1.05;
        oz = pz * 0.35;
      } else {
        startP += microStagger;
        endP += microStagger;
      }

      const localT = (this.assemblyProgress - startP) / Math.max(0.01, endP - startP);
      if (localT <= 0.001) continue;

      if (localT >= 1.0) {
        const nMat =
          item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
        this.beginCut(item, 0, 0, 0);
        this.drawItem(mesh, item.model, color, item.spec, nMat);
        this.endCut();
        continue;
      }

      const inv = 1.0 - localT;
      const easeInv = inv * inv * inv;
      const popScale = 0.82 + 0.18 * (1.0 - inv * inv);
      this._animModelTmp.set(item.model);
      for (let i = 0; i < 12; i++) {
        if (i % 4 !== 3) this._animModelTmp[i] *= popScale;
      }
      this._animModelTmp[12] = px + ox * easeInv;
      this._animModelTmp[13] = py + oy * easeInv;
      this._animModelTmp[14] = pz + oz * easeInv;
      const nMat = this.normalMat3(this._animModelTmp, this._animNormTmp);
      this.beginCut(item, ox * easeInv, oy * easeInv, oz * easeInv);
      this.drawItem(mesh, this._animModelTmp, color, item.spec, nMat);
      this.endCut();
    }
  }
}
