import { appState } from '../state/appState';

export type MeshType =
  | 'box'
  | 'bevelBox'
  | 'cyl'
  | 'cone'
  | 'hex'
  | 'camLobe'
  | 'gear'
  | 'torus'
  | 'sphere'
  | 'spring'
  | 'crankWeb'
  | 'impeller'
  | 'wankelHousing'
  | 'wankelRotor';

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

export interface ScenePart {
  type: MeshType;
  model: Float32Array;
  color: Color4;
  spec: Spec2;
  normMat?: Float32Array;
  clipSide?: string | null;
  clipLim?: number;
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

  public crankAngle = 0;
  public lastTime = performance.now();
  public pointers = new Map<number, PointerState>();
  public lastPinchDist = 0;

  public staticOpaque: ScenePart[] = [];
  public staticTrans: ScenePart[] = [];
  public envOpaque: ScenePart[] = [];

  public _normTmp = new Float32Array(9);
  public _boundMesh: MeshBuffer | null = null;
  public _staticSorted = false;
  public _needsRender = true;
  public _lastFrameMs = 0;
  public _lastRafMs = 0;
  public _rafStepMs = 16.7;
  public _loopPaused = false;
  public _lastDynoRpm = -999;

  public assemblyAnimActive = false;
  public assemblyProgress = 1.0;
  public assemblyStage = 3;
  private assemblyStartMs = 0;
  private assemblyDurationMs = 8200;
  private _animModelTmp = new Float32Array(16);
  private _animNormTmp = new Float32Array(9);
  private assemblyCallbacks?: {
    onProgress?: (progress: number, stage: number) => void;
    onComplete?: () => void;
  };

  private readonly stageId: string;
  private readonly dashboardMainId: string;

  constructor(canvas: HTMLCanvasElement, stageId: string, dashboardMainId: string) {
    this.canvas = canvas;
    this.stageId = stageId;
    this.dashboardMainId = dashboardMainId;
    this.gl = (canvas.getContext('webgl', { antialias: true, alpha: true }) ||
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
    this.bindEvents();
    this.rebuildScene();
    this.resize();
    this.loop(performance.now());
  }

  public abstract rebuildScene(): void;
  public abstract rebuildEnv(): void;
  public abstract loop(now: number): void;

  public initGL(): void {
    const gl = this.gl;
    if (!gl) return;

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
      void main() {
        if (uSpec.y < 0.0) {
          gl_FragColor = vec4(uColor.rgb * uSpec.x, uColor.a);
          return;
        }
        vec3 N = normalize(vNorm);
        vec3 V = normalize(uCamPos - vWorldPos);
        vec3 L1 = normalize(vec3(0.55, 0.88, 0.65));
        vec3 L2 = normalize(vec3(-0.78, 0.35, -0.55));
        if (uLowPerf > 0.5) {
          float d1 = max(dot(N, L1), 0.0);
          float d2 = max(dot(N, L2), 0.0);
          vec3 H1 = normalize(L1 + V);
          float sp1 = pow(max(dot(N, H1), 0.0), mix(14.0, 56.0, uSpec.x)) * (0.28 + 0.62 * uSpec.x);
          vec3 col = uColor.rgb * (0.34 + 0.62 * d1 + 0.24 * d2) + vec3(0.95, 0.97, 1.0) * sp1;
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), uColor.a);
          return;
        }
        vec3 R = reflect(-V, N);
        vec3 L3 = normalize(vec3(0.15, -0.65, 0.72));

        float metal = clamp((uSpec.x - 0.32) / 0.58, 0.0, 1.0);
        float rough = clamp(1.0 - (uSpec.y - 10.0) / 72.0, 0.08, 0.92);

        float latheGrain = sin(vWorldPos.x * 115.0 + vWorldPos.z * 28.0) * 0.5 + 0.5;
        float castNoise = fract(sin(dot(floor(vWorldPos * 90.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float microTex = mix((castNoise - 0.5) * 0.055, (latheGrain - 0.5) * 0.042, step(0.56, uSpec.x));
        vec3 baseCol = clamp(uColor.rgb * (1.0 + microTex), 0.0, 1.0);

        float vertAo = mix(0.68, 1.0, smoothstep(-1.35, 0.75, vWorldPos.y));
        float cavAo = mix(0.76, 1.0, smoothstep(-0.65, 0.45, N.y));
        float ao = vertAo * cavAo;

        float hemi = 0.5 + 0.5 * N.y;
        vec3 ambient = mix(vec3(0.22, 0.25, 0.31), vec3(0.72, 0.77, 0.85), hemi);
        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);
        float diff3 = max(dot(N, L3), 0.0);

        vec3 H1 = normalize(L1 + V);
        vec3 H2 = normalize(L2 + V);
        float shin = max(4.0, uSpec.y);
        float spec1 = pow(max(dot(N, H1), 1e-4), shin) * uSpec.x * 1.25;
        float spec2 = pow(max(dot(N, H2), 1e-4), max(2.0, shin * 0.55)) * uSpec.x * 0.50;

        float skyRef = smoothstep(0.08 - rough * 0.25, 0.85, R.y) * smoothstep(-0.2, 0.8, 1.0 - abs(R.z));
        float sideStrip = smoothstep(0.25, 0.92, abs(R.x)) * (1.0 - rough * 0.55);
        float floorBounce = smoothstep(0.15, -0.75, R.y) * 0.35;
        vec3 envCol = mix(vec3(0.12, 0.14, 0.18), vec3(0.95, 0.97, 1.0), skyRef)
                    + vec3(0.55, 0.68, 0.82) * (sideStrip * 0.28)
                    + vec3(0.32, 0.28, 0.24) * floorBounce;

        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fres = pow(clamp(1.0 - ndotv, 1e-4, 1.0), 3.0);
        vec3 F0 = mix(vec3(0.04), baseCol, metal);
        vec3 fresTint = F0 + (vec3(1.0) - F0) * fres;

        float diffGain = mix(1.0, 0.66, metal);
        vec3 specTint = mix(vec3(1.0), baseCol * 0.62 + vec3(0.38), metal);
        vec3 col = baseCol * (ambient * 0.42 + (diff1 * 0.78 + diff2 * 0.36 + diff3 * 0.20) * diffGain) * ao
                 + specTint * (spec1 * 1.15 + spec2 * 0.95)
                 + envCol * fresTint * (0.14 + 0.38 * metal) * ao
                 + vec3(0.76, 0.86, 1.0) * (fres * (0.12 + 0.18 * uSpec.x));
        gl_FragColor = vec4(col, uColor.a);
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
    };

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
      cone: this.makeMesh(this.buildCylinderData(32, 1.0, 0.54)),
      hex,
      camLobe: this.makeMesh(this.buildCamLobeData(32)),
      gear: this.makeMesh(this.buildGearData(20, 0.88, 1.04)),
      torus: this.makeMesh(this.buildTorusData(32, 16, 0.42)),
      sphere: this.makeMesh(this.buildSphereData(12, 16)),
      spring: this.makeMesh(this.buildHelixSpringData(4.0, 36, 6)),
      crankWeb: this.makeMesh(this.buildCrankWebData(36)),
      impeller: this.makeMesh(this.buildImpellerData(7)),
      wankelHousing: this.makeMesh(this.buildWankelHousingData(54)),
      wankelRotor: this.makeMesh(this.buildWankelRotorData(36)),
    };
    this.hiMeshes = this.meshes;
    this.loMeshes = {
      box,
      bevelBox: box,
      cyl: this.makeMesh(this.buildCylinderData(12, 1.0, 1.0)),
      cone: this.makeMesh(this.buildCylinderData(12, 1.0, 0.54)),
      hex,
      camLobe: this.makeMesh(this.buildCamLobeData(14)),
      gear: this.makeMesh(this.buildGearData(10, 0.88, 1.04)),
      torus: this.makeMesh(this.buildTorusData(14, 8, 0.42)),
      sphere: this.makeMesh(this.buildSphereData(6, 8)),
      spring: this.makeMesh(this.buildHelixSpringData(3.0, 12, 4)),
      crankWeb: this.makeMesh(this.buildCrankWebData(14)),
      impeller: this.makeMesh(this.buildImpellerData(5)),
      wankelHousing: this.makeMesh(this.buildWankelHousingData(24)),
      wankelRotor: this.makeMesh(this.buildWankelRotorData(16)),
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

  public buildWankelHousingData(segs: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const R = 1.0;
    const e = 0.16;
    const Ro = 1.19;
    const eo = 0.13;
    const epi = (t: number, rBase: number, eAmt: number): [number, number] => [
      rBase * Math.cos(t) + eAmt * Math.cos(3 * t),
      rBase * Math.sin(t) + eAmt * Math.sin(3 * t),
    ];
    for (let i = 0; i < segs; i++) {
      const t0 = (i / segs) * Math.PI * 2;
      const t1 = ((i + 1) / segs) * Math.PI * 2;
      const [iy0, iz0] = epi(t0, R, e);
      const [iy1, iz1] = epi(t1, R, e);
      const [oy0, oz0] = epi(t0, Ro, eo);
      const [oy1, oz1] = epi(t1, Ro, eo);

      const onLen = Math.hypot(oz1 - oz0, oy1 - oy0) || 1;
      const ony = (oz1 - oz0) / onLen;
      const onz = -(oy1 - oy0) / onLen;
      const inLen = Math.hypot(iz1 - iz0, iy1 - iy0) || 1;
      const iny = -(iz1 - iz0) / inLen;
      const inz = (iy1 - iy0) / inLen;

      const o0L: Vec3 = [-0.5, oy0, oz0];
      const o1L: Vec3 = [-0.5, oy1, oz1];
      const o1R: Vec3 = [0.5, oy1, oz1];
      const o0R: Vec3 = [0.5, oy0, oz0];
      pos.push(...o0L, ...o1L, ...o1R, ...o0L, ...o1R, ...o0R);
      for (let k = 0; k < 6; k++) norm.push(0, ony, onz);

      const i0L: Vec3 = [-0.5, iy0, iz0];
      const i1L: Vec3 = [-0.5, iy1, iz1];
      const i1R: Vec3 = [0.5, iy1, iz1];
      const i0R: Vec3 = [0.5, iy0, iz0];
      pos.push(...i0L, ...i1R, ...i1L, ...i0L, ...i0R, ...i1R);
      for (let k = 0; k < 6; k++) norm.push(0, iny, inz);

      pos.push(...i0R, ...o0R, ...o1R, ...i0R, ...o1R, ...i1R);
      for (let k = 0; k < 6; k++) norm.push(1, 0, 0);

      pos.push(...i0L, ...o1L, ...o0L, ...i0L, ...i1L, ...o1L);
      for (let k = 0; k < 6; k++) norm.push(-1, 0, 0);
    }
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
    return { pos, norm, idx };
  }

  public buildWankelRotorData(segs: number): MeshData {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    const perSide = Math.max(6, Math.round(segs / 3));
    const pts: [number, number][] = [];
    for (let k = 0; k < 3; k++) {
      const a0 = (k / 3) * Math.PI * 2;
      const a1 = ((k + 1) / 3) * Math.PI * 2;
      const ay0 = Math.cos(a0);
      const az0 = Math.sin(a0);
      const ay1 = Math.cos(a1);
      const az1 = Math.sin(a1);
      const midA = (a0 + a1) * 0.5;
      const outY = Math.cos(midA);
      const outZ = Math.sin(midA);
      for (let s = 0; s < perSide; s++) {
        const u = s / perSide;
        const bulge =
          0.13 * Math.sin(Math.PI * u) -
          0.042 * Math.pow(Math.max(0, Math.sin(Math.PI * u)), 6);
        const py = (1 - u) * ay0 + u * ay1 + outY * bulge;
        const pz = (1 - u) * az0 + u * az1 + outZ * bulge;
        pts.push([py, pz]);
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const [y0, z0] = pts[i];
      const [y1, z1] = pts[(i + 1) % pts.length];
      const nLen = Math.hypot(z1 - z0, y1 - y0) || 1;
      const ny = (z1 - z0) / nLen;
      const nz = -(y1 - y0) / nLen;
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

  public matMul(a: Float32Array, b: Float32Array): Float32Array {
    const o = new Float32Array(16);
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
    const m = new Float32Array(16);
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

    const m = new Float32Array(16);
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

    const m = new Float32Array(16);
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
    const m = new Float32Array(16);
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

  public addPart(
    targetList: ScenePart[],
    type: MeshType,
    model: Float32Array,
    color: Color4,
    spec: Spec2 = [0.48, 38]
  ): void {
    targetList.push({ type, model, color, spec });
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

    let curvePts = points;
    if (smooth && !lowPerf && points.length >= 3) {
      const maxFil = couplerIndices.length > 0 ? 0.18 : 0.24;
      curvePts = [points[0]];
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
    }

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

    targetEl.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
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
          this.targetCam.yaw += dx * 0.0085;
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
    const nextPanX = visible && isDesktop ? (compact ? 0.42 : 0.78) : 0.0;
    const nextPanY = isDesktop ? (visible ? (compact ? -0.01 : -0.05) : 0.04) : 0.12;
    this.defaultCam.panX = nextPanX;
    this.defaultCam.panY = nextPanY;
    if (Math.abs(this.targetCam.panX - prevPanX) < 0.12) {
      this.targetCam.panX = nextPanX;
      this.targetCam.panY = nextPanY;
    }
    this._needsRender = true;
  }

  public resetView(): void {
    const isDesktop = window.innerWidth > 1020;
    const dyEl = document.getElementById(this.dashboardMainId);
    const rightVis = dyEl ? !dyEl.classList.contains('dyno-hidden') : false;
    const rightCompact = dyEl ? dyEl.classList.contains('dyno-compact') : false;
    this.defaultCam.panX = rightVis && isDesktop ? (rightCompact ? 0.42 : 0.78) : 0.0;
    this.defaultCam.panY = isDesktop ? (rightVis ? (rightCompact ? -0.01 : -0.05) : 0.04) : 0.12;
    this.targetCam = { ...this.defaultCam };
    this._needsRender = true;
  }

  public resize(): void {
    const target = this.canvas.parentElement || this.canvas;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const perfOn = appState.isPerfEnabled();
    const dpr = Math.min(window.devicePixelRatio || 1, perfOn ? 1 : 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this._needsRender = true;
    }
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
    gl.uniform4fv(this.loc.uColor, color);
    gl.uniform2fv(this.loc.uSpec, spec);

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
      const damp = 1 - Math.exp(-14 * dt);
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
    return camMoving;
  }

  protected beginGLFrame(): { gl: WebGLRenderingContext; eye: Vec3; lowPerf: number } | null {
    const gl = this.gl;
    if (!gl) return null;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (!w || !h) return null;
    gl.viewport(0, 0, w, h);
    const studioOn = appState.isStudioBgEnabled();
    if (studioOn) {
      gl.clearColor(0.012, 0.014, 0.02, 1.0);
    } else {
      gl.clearColor(0, 0, 0, 0);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const dist = this.baseDist / this.cam.zoom;
    const cy = Math.cos(this.cam.pitch);
    const sy = Math.sin(this.cam.pitch);
    const cx = Math.cos(this.cam.yaw);
    const sx = Math.sin(this.cam.yaw);

    const rightX = cx;
    const rightZ = -sx;
    const tx = (this.sceneCenterX || 0) + this.cam.panX * rightX;
    const ty = this.cam.panY;
    const tz = this.cam.panX * rightZ;

    const eye: Vec3 = [tx + dist * cy * sx, ty + dist * sy, tz + dist * cy * cx];
    const proj = this.matPersp(0.68, w / h, 0.1, 80.0);
    const view = this.matLookAt(eye, [tx, ty, tz], [0, 1, 0]);
    const viewProj = this.matMul(proj, view);
    const lowPerf = appState.isPerfEnabled() ? 1.0 : 0.0;

    if (lowPerf > 0.5 && this.loMeshes) {
      this.meshes = this.loMeshes;
    } else if (this.hiMeshes) {
      this.meshes = this.hiMeshes;
    }
    this._boundMesh = null;
    gl.uniformMatrix4fv(this.loc.uViewProj, false, viewProj);
    gl.uniform3fv(this.loc.uCamPos, eye);
    gl.uniform1f(this.loc.uLowPerf, lowPerf);

    if (!this._staticSorted) {
      this._staticSorted = true;
      this.staticOpaque.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
      this.staticTrans.sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0));
    }

    return { gl, eye, lowPerf };
  }

  protected drawEnvAndStaticOpaque(eye: Vec3): void {
    const lowPerf = appState.isPerfEnabled();
    for (const item of this.envOpaque) {
      if (item.clipSide) {
        if (item.clipSide === 'negZ' && eye[2] <= (item.clipLim ?? 0)) continue;
        if (item.clipSide === 'posZ' && eye[2] >= (item.clipLim ?? 0)) continue;
        if (item.clipSide === 'negX' && eye[0] <= (item.clipLim ?? 0)) continue;
        if (item.clipSide === 'posX' && eye[0] >= (item.clipLim ?? 0)) continue;
        if (item.clipSide === 'ceil' && eye[1] >= (item.clipLim ?? 0)) continue;
        if (item.clipSide === 'floor' && eye[1] <= (item.clipLim ?? 0)) continue;
      }
      const nMat =
        item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
      const meshType = lowPerf && item.type === 'bevelBox' ? 'box' : item.type;
      this.drawItem(this.meshes[meshType], item.model, item.color, item.spec, nMat);
    }

    for (const item of this.staticOpaque) {
      const nMat =
        item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
      this.drawItem(this.meshes[item.type], item.model, item.color, item.spec, nMat);
    }
  }

  public startAssemblySequence(
    durationMs = 8200,
    callbacks?: {
      onProgress?: (progress: number, stage: number) => void;
      onComplete?: () => void;
    }
  ): void {
    this.assemblyAnimActive = true;
    this.assemblyProgress = 0;
    this.assemblyStage = 0;
    this.assemblyStartMs = performance.now();
    this.assemblyDurationMs = Math.max(1200, durationMs);
    this.assemblyCallbacks = callbacks;
    this.autoRotate = false;
    this.cam.yaw = -1.16;
    this.cam.pitch = 0.14;
    this.cam.zoom = 1.44;
    this.targetCam = {
      ...this.defaultCam,
      yaw: -1.16,
      pitch: 0.14,
      zoom: 1.44,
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
    const stage = p < 0.26 ? 0 : p < 0.56 ? 1 : p < 0.84 ? 2 : 3;
    this.assemblyStage = stage;

    const kfs = [
      { p: 0.0, yaw: -1.16, pitch: 0.14, zoom: 1.44 },
      { p: 0.26, yaw: -0.52, pitch: 0.24, zoom: 1.3 },
      { p: 0.56, yaw: 0.34, pitch: 0.44, zoom: 1.18 },
      { p: 0.82, yaw: -0.22, pitch: 0.5, zoom: 1.08 },
      { p: 1.0, yaw: this.defaultCam.yaw, pitch: this.defaultCam.pitch, zoom: this.defaultCam.zoom },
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
    this.targetCam.panX = this.defaultCam.panX;
    this.targetCam.panY = this.defaultCam.panY;

    if (!isEngineRunning) {
      const spinGain = Math.sin(Math.min(1, p * 1.15) * Math.PI * 0.5);
      this.crankAngle += dt * (4.2 * spinGain);
    }

    this._needsRender = true;
    this.assemblyCallbacks?.onProgress?.(p, stage);

    if (p >= 1) {
      this.assemblyAnimActive = false;
      this.assemblyProgress = 1.0;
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

  protected drawPartListWithAssembly(parts: ScenePart[], overrideAlpha?: number): void {
    const animating = this.assemblyAnimActive && this.assemblyProgress < 0.999;
    for (const item of parts) {
      const color =
        overrideAlpha !== undefined
          ? [item.color[0], item.color[1], item.color[2], overrideAlpha]
          : item.color;
      if (!animating) {
        const nMat =
          item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
        this.drawItem(this.meshes[item.type], item.model, color, item.spec, nMat);
        continue;
      }

      const px = item.model[12];
      const py = item.model[13];
      const pz = item.model[14];
      let startP = 0.48;
      let endP = 0.84;
      let ox = px * 0.3;
      let oy = 0.35;
      let oz = pz >= 0 ? 1.25 : -1.25;

      if (Math.abs(pz) < 0.7 && py < 0.35 && Math.abs(px) < 1.35) {
        startP = 0.04;
        endP = 0.32;
        ox = 0;
        oy = -0.45;
        oz = 0;
      } else if (Math.abs(pz) < 0.96 && Math.abs(px) < 1.45) {
        startP = 0.24;
        endP = 0.54;
        ox = 0;
        oy = 0.95;
        oz = pz * 0.35;
      }

      const localT = (this.assemblyProgress - startP) / Math.max(0.01, endP - startP);
      if (localT <= 0.001) continue;

      if (localT >= 1.0) {
        const nMat =
          item.normMat || (item.normMat = this.normalMat3(item.model, new Float32Array(9)));
        this.drawItem(this.meshes[item.type], item.model, color, item.spec, nMat);
        continue;
      }

      const easeInv = Math.pow(1.0 - localT, 3);
      this._animModelTmp.set(item.model);
      this._animModelTmp[12] = px + ox * easeInv;
      this._animModelTmp[13] = py + oy * easeInv;
      this._animModelTmp[14] = pz + oz * easeInv;
      const nMat = this.normalMat3(this._animModelTmp, this._animNormTmp);
      this.drawItem(this.meshes[item.type], this._animModelTmp, color, item.spec, nMat);
    }
  }
}
