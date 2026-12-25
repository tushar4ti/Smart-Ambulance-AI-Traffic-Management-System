import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Pause, Play, RotateCcw } from 'lucide-react';

const TOTAL_DURATION = 34.0;

interface StoryBeat {
  start: number;
  end: number;
  kicker: string;
  title: string;
  body: string;
  accentHex: string;
}

const STORY_BEATS: readonly StoryBeat[] = [
  {
    start: 0.0,
    end: 5.5,
    kicker: 'Incoming Traffic · CCTV Only',
    title: 'Cameras spot ambulances on two crossing roads',
    body: 'North already has a green light with 1 ambulance rolling behind 2 regular cars. At the same moment, 4 ambulances pull up to the red light on East. No GPS or patient data is used—only overhead cameras.',
    accentHex: '#06B6D4',
  },
  {
    start: 5.5,
    end: 11.5,
    kicker: 'Holding Active Green',
    title: 'First, let the rolling North ambulance finish',
    body: 'Instead of slamming red on a lane that is already green, the controller holds North green so both regular cars and the ambulance behind them pass straight through while the 4 East ambulances wait safely at the red gate.',
    accentHex: '#10B981',
  },
  {
    start: 11.5,
    end: 14.2,
    kicker: 'Tail-Gap Safety Check',
    title: 'Pause 1.6 seconds to check for trailing ambulances',
    body: 'Right after the North ambulance clears the stop bar, green lingers briefly so another ambulance entering the camera zone would not get stranded. Finding none, North shifts safely toward amber.',
    accentHex: '#F59E0B',
  },
  {
    start: 14.2,
    end: 17.6,
    kicker: 'All-Red Interlock',
    title: 'Lock every road until the center box is empty',
    body: 'All four stop bars lock red for at least 1.5 seconds until cameras confirm zero vehicles remain inside the crossing zone—eliminating side-impact crashes before switching.',
    accentHex: '#EF4444',
  },
  {
    start: 17.6,
    end: 29.0,
    kicker: 'Convoy Green Wave',
    title: 'Release all 4 East ambulances together in one wave',
    body: 'With the crossing clear and East holding the largest waiting convoy, the East-West corridor lights up emerald and moves all 4 ambulances straight through without stopping, while opposite West traffic flows alongside.',
    accentHex: '#10B981',
  },
  {
    start: 29.0,
    end: TOTAL_DURATION,
    kicker: 'Sequence Complete',
    title: 'All 5 ambulances cleared with a single signal switch',
    body: 'Zero cutoffs, zero bouncing between lanes, and zero collisions. Once the final ambulance leaves the camera zone, the intersection returns smoothly to balanced normal flow.',
    accentHex: '#06B6D4',
  },
];

interface CameraKeyframe {
  t: number;
  pos: [number, number, number];
  look: [number, number, number];
}

const CAMERA_KEYFRAMES: readonly CameraKeyframe[] = [
  { t: 0.0, pos: [28, 30, 32], look: [8, 0.8, -2] },
  { t: 5.5, pos: [24, 24, 26], look: [6, 0.8, -4] },
  { t: 8.8, pos: [19, 17, 15], look: [4, 1.0, -3] },
  { t: 11.5, pos: [21, 18, 22], look: [3, 0.8, 12] },
  { t: 14.2, pos: [8, 28, 28], look: [1, 0.6, 2] },
  { t: 17.6, pos: [-14, 29, 22], look: [0, 0.5, 0] },
  { t: 21.0, pos: [-16, 15, 22], look: [8, 1.0, 3.6] },
  { t: 25.5, pos: [-26, 15, 19], look: [-4, 1.0, 3.6] },
  { t: 29.5, pos: [-24, 26, 28], look: [-6, 0.6, 2] },
  { t: TOTAL_DURATION, pos: [28, 30, 32], look: [8, 0.8, -2] },
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = clamp01((x - edge0) / Math.max(edge1 - edge0, 1e-6));
  return u * u * (3 - 2 * u);
}

/** Smooth continuous distance traveled starting at rest, accelerating gently to cruiseSpeed */
function easeInCruise(t: number, tStart: number, tRamp: number, cruiseSpeed: number): number {
  if (t <= tStart) return 0;
  const elapsed = t - tStart;
  if (elapsed < tRamp) {
    const u = elapsed / tRamp;
    // Cubic integral of smooth accel ramp (continuous position & velocity)
    return cruiseSpeed * tRamp * (u * u * (1 - u / 3)) * 0.75;
  }
  const rampDist = cruiseSpeed * tRamp * (2 / 3) * 0.75;
  return rampDist + cruiseSpeed * (elapsed - tRamp);
}

/** Smooth continuous approach from startPos slowing down cleanly to rest at stopPos */
function easeApproachStop(t: number, tStart: number, tArrive: number, startPos: number, stopPos: number): number {
  const u = clamp01((t - tStart) / Math.max(tArrive - tStart, 1e-6));
  // Smooth ease-out (starts fast, settles cleanly to zero velocity at stopPos)
  const eased = 1 - Math.pow(1 - u, 2.6);
  return startPos + (stopPos - startPos) * eased;
}

function sampleCamera(t: number, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION, t));
  let a = CAMERA_KEYFRAMES[0];
  let b = CAMERA_KEYFRAMES[CAMERA_KEYFRAMES.length - 1];
  for (let i = 0; i < CAMERA_KEYFRAMES.length - 1; i++) {
    if (clamped >= CAMERA_KEYFRAMES[i].t && clamped <= CAMERA_KEYFRAMES[i + 1].t) {
      a = CAMERA_KEYFRAMES[i];
      b = CAMERA_KEYFRAMES[i + 1];
      break;
    }
  }
  const u = smoothstep(a.t, b.t, clamped);
  outPos.set(
    a.pos[0] + (b.pos[0] - a.pos[0]) * u,
    a.pos[1] + (b.pos[1] - a.pos[1]) * u,
    a.pos[2] + (b.pos[2] - a.pos[2]) * u
  );
  outLook.set(
    a.look[0] + (b.look[0] - a.look[0]) * u,
    a.look[1] + (b.look[1] - a.look[1]) * u,
    a.look[2] + (b.look[2] - a.look[2]) * u
  );
}

function getBeatIndex(t: number): number {
  for (let i = 0; i < STORY_BEATS.length; i++) {
    if (t < STORY_BEATS[i].end) return i;
  }
  return STORY_BEATS.length - 1;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = String(
      ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function createRoadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#182130';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 22 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgb(${v},${v + 6},${v + 15})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function createRoadMarkingsTexture(): THREE.CanvasTexture {
  const size = 1024;
  const span = 100;
  const toPx = (m: number) => ((m + span / 2) / span) * size;
  const toW = (m: number) => (m / span) * size;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const fillWorldRect = (x: number, z: number, w: number, d: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(toPx(x - w / 2), toPx(z - d / 2), toW(w), toW(d));
  };

  const white = 'rgba(226, 232, 240, 0.88)';
  const amber = 'rgba(245, 158, 11, 0.92)';
  const boxCyan = 'rgba(56, 189, 248, 0.45)';

  for (const s of [-1, 1]) {
    fillWorldRect(-0.35, s * 31, 0.24, 38, amber);
    fillWorldRect(0.35, s * 31, 0.24, 38, amber);
    fillWorldRect(-7.2, s * 31, 0.2, 38, white);
    fillWorldRect(7.2, s * 31, 0.2, 38, white);

    fillWorldRect(s * 31, -0.35, 38, 0.24, amber);
    fillWorldRect(s * 31, 0.35, 38, 0.24, amber);
    fillWorldRect(s * 31, -7.2, 38, 0.2, white);
    fillWorldRect(s * 31, 7.2, 38, 0.2, white);

    for (let dist = 14; dist <= 47; dist += 6.2) {
      for (const laneOff of [-3.75, 3.75]) {
        fillWorldRect(laneOff, s * dist, 0.16, 2.9, white);
        fillWorldRect(s * dist, laneOff, 2.9, 0.16, white);
      }
    }

    fillWorldRect(s === -1 ? 3.85 : -3.85, s * 11.4, 6.8, 0.5, white);
    fillWorldRect(s * 11.4, s === 1 ? 3.85 : -3.85, 0.5, 6.8, white);

    for (let p = -6.0; p <= 6.0; p += 1.5) {
      fillWorldRect(p, s * 9.5, 0.78, 2.4, white);
      fillWorldRect(s * 9.5, p, 2.4, 0.78, white);
    }

    fillWorldRect(0, s * 7.6, 15.2, 0.18, boxCyan);
    fillWorldRect(s * 7.6, 0, 0.18, 15.2, boxCyan);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCorridorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.36)';
  ctx.fillRect(0, 8, 256, 112);
  ctx.fillStyle = 'rgba(52, 211, 153, 0.96)';
  ctx.fillRect(0, 2, 256, 10);
  ctx.fillRect(0, 116, 256, 10);
  ctx.strokeStyle = 'rgba(167, 243, 208, 0.98)';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const offset of [64, 192]) {
    ctx.beginPath();
    ctx.moveTo(offset + 28, 26);
    ctx.lineTo(offset - 22, 64);
    ctx.lineTo(offset + 28, 102);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(9, 1);
  return tex;
}

function createAmbulanceMesh(
  bodyMat: THREE.MeshStandardMaterial,
  stripeMat: THREE.MeshStandardMaterial,
  glassMat: THREE.MeshStandardMaterial,
  wheelMat: THREE.MeshStandardMaterial,
  redBeaconMat: THREE.MeshStandardMaterial,
  blueBeaconMat: THREE.MeshStandardMaterial,
  headlightMat: THREE.MeshStandardMaterial,
  taillightMat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();

  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.88, 4.9), bodyMat);
  hull.position.set(0, 1.28, -0.15);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.02, 0.96), bodyMat);
  hood.position.set(0, 0.86, 2.7);
  hood.castShadow = true;
  group.add(hood);

  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.28, 0.2), wheelMat);
  fBumper.position.set(0, 0.45, 3.16);
  const rBumper = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.28, 0.18), wheelMat);
  rBumper.position.set(0, 0.45, -2.6);
  group.add(fBumper, rBumper);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.1), glassMat);
  windshield.position.set(0, 1.56, 2.34);
  windshield.rotation.x = -0.18;
  group.add(windshield);

  const sideWinGeo = new THREE.BoxGeometry(0.06, 0.56, 1.15);
  const sideWinL = new THREE.Mesh(sideWinGeo, glassMat);
  sideWinL.position.set(-1.06, 1.56, 1.48);
  const sideWinR = sideWinL.clone();
  sideWinR.position.x = 1.06;
  group.add(sideWinL, sideWinR);

  const stripeL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 4.82), stripeMat);
  stripeL.position.set(-1.07, 1.02, -0.15);
  const stripeR = stripeL.clone();
  stripeR.position.x = 1.07;
  group.add(stripeL, stripeR);

  const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.26), stripeMat);
  crossA.position.set(0, 2.24, -0.7);
  const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.95), stripeMat);
  crossB.position.set(0, 2.24, -0.7);
  group.add(crossA, crossB);

  const lightBase = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.36), wheelMat);
  lightBase.position.set(0, 2.25, 1.52);
  const redBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.3), redBeaconMat);
  redBar.position.set(-0.4, 2.34, 1.52);
  const blueBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.3), blueBeaconMat);
  blueBar.position.set(0.4, 2.34, 1.52);
  group.add(lightBase, redBar, blueBar);

  const hlGeo = new THREE.BoxGeometry(0.42, 0.18, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-0.68, 0.78, 3.19);
  const hlR = hlL.clone();
  hlR.position.x = 0.68;
  const tlL = new THREE.Mesh(hlGeo, taillightMat);
  tlL.position.set(-0.74, 0.85, -2.62);
  const tlR = tlL.clone();
  tlR.position.x = 0.74;
  group.add(hlL, hlR, tlL, tlR);

  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wy, wz] of [
    [-1.02, 0.42, 1.65],
    [1.02, 0.42, 1.65],
    [-1.02, 0.42, -1.55],
    [1.02, 0.42, -1.55],
  ] as [number, number, number][]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    group.add(w);
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(2.7, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(0.56, 1.24, 1);
  shadow.position.y = 0.03;
  group.add(shadow);

  return group;
}

function createSedanMesh(
  color: number,
  glassMat: THREE.MeshStandardMaterial,
  wheelMat: THREE.MeshStandardMaterial,
  headlightMat: THREE.MeshStandardMaterial,
  taillightMat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.3,
    metalness: 0.45,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.72, 4.16), paint);
  base.position.y = 0.68;
  base.castShadow = true;
  group.add(base);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.58, 2.04), glassMat);
  cabin.position.set(0, 1.26, -0.15);
  group.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.08, 1.48), paint);
  roof.position.set(0, 1.56, -0.2);
  group.add(roof);

  const hlGeo = new THREE.BoxGeometry(0.36, 0.14, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-0.62, 0.74, 2.1);
  const hlR = hlL.clone();
  hlR.position.x = 0.62;
  const tlL = new THREE.Mesh(hlGeo, taillightMat);
  tlL.position.set(-0.62, 0.74, -2.1);
  const tlR = tlL.clone();
  tlR.position.x = 0.62;
  group.add(hlL, hlR, tlL, tlR);

  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-0.92, 1.28],
    [0.92, 1.28],
    [-0.92, -1.25],
    [0.92, -1.25],
  ]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.34, wz);
    group.add(w);
  }

  return group;
}

export function ThreeTheater() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelNorthRef = useRef<HTMLDivElement | null>(null);
  const labelEastRef = useRef<HTMLDivElement | null>(null);
  const labelBoxRef = useRef<HTMLDivElement | null>(null);
  const labelGantryRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const timeTextRef = useRef<HTMLSpanElement | null>(null);
  const fadeCurtainRef = useRef<HTMLDivElement | null>(null);

  const [beatIdx, setBeatIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const storyTRef = useRef(0);
  const playingRef = useRef(true);
  const beatRef = useRef(0);
  const userOrbitRef = useRef(false);
  playingRef.current = playing;

  const handleSeek = (fraction: number) => {
    const nextT = clamp01(fraction) * TOTAL_DURATION;
    storyTRef.current = nextT;
    userOrbitRef.current = false;
    const nextBeat = getBeatIndex(nextT);
    if (nextBeat !== beatRef.current) {
      beatRef.current = nextBeat;
      setBeatIdx(nextBeat);
    }
  };

  const handleReplay = () => {
    storyTRef.current = 0;
    userOrbitRef.current = false;
    beatRef.current = 0;
    setBeatIdx(0);
    setPlaying(true);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(280, container.clientHeight);
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b11);
    scene.fog = new THREE.FogExp2(0x070b11, 0.0105);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 260);
    const initCam = new THREE.Vector3();
    const initLook = new THREE.Vector3();
    sampleCamera(0, initCam, initLook);
    camera.position.copy(initCam);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 12;
    controls.maxDistance = 76;
    controls.target.copy(initLook);
    controls.update();

    controls.addEventListener('start', () => {
      userOrbitRef.current = true;
    });

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    keyLight.position.set(28, 42, 22);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      const d = 42;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x06b6d4, 0.7);
    rimLight.position.set(-30, 18, -26);
    scene.add(rimLight);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: 0x09101c, roughness: 0.94, metalness: 0.05 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(180, 36, 0x0e7490, 0x1e293b);
    grid.position.y = 0.015;
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const gm of gridMats) {
      gm.transparent = true;
      gm.opacity = 0.28;
    }
    scene.add(grid);

    const roadTex = createRoadTexture();
    roadTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roadTex,
      roughness: 0.85,
      metalness: 0.08,
    });

    const nsRoad = new THREE.Mesh(new THREE.BoxGeometry(15, 0.06, 180), roadMat);
    nsRoad.position.y = 0.03;
    nsRoad.receiveShadow = true;
    const ewRoad = new THREE.Mesh(new THREE.BoxGeometry(180, 0.06, 15), roadMat);
    ewRoad.position.y = 0.035;
    ewRoad.receiveShadow = true;
    scene.add(nsRoad, ewRoad);

    const markingsTex = createRoadMarkingsTexture();
    markingsTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const markingsMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: markingsTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const markingsPlane = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), markingsMat);
    markingsPlane.rotation.x = -Math.PI / 2;
    markingsPlane.position.y = 0.074;
    scene.add(markingsPlane);

    const blockMat = new THREE.MeshStandardMaterial({ color: 0x111a2a, roughness: 0.7, metalness: 0.25 });
    const podiumMat = new THREE.MeshStandardMaterial({ color: 0x162235, roughness: 0.76, metalness: 0.18 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78, metalness: 0.15 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0891b2,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.7,
    });

    for (const [px, pz] of [
      [-18.5, -18.5],
      [18.5, -18.5],
      [-18.5, 18.5],
      [18.5, 18.5],
    ] as [number, number][]) {
      const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(22, 0.28, 22), curbMat);
      sidewalk.position.set(px, 0.14, pz);
      sidewalk.receiveShadow = true;
      scene.add(sidewalk);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(22.14, 0.08, 22.14), winMat);
      trim.position.set(px, 0.17, pz);
      scene.add(trim);
    }

    for (const [cx, cz, size, bh] of [
      [-29, -29, 12, 19],
      [29, -29, 13, 24],
      [-29, 29, 11, 14],
      [29, 29, 11, 16],
    ] as [number, number, number, number][]) {
      const podium = new THREE.Mesh(new THREE.BoxGeometry(size + 3.2, 2.4, size + 3.2), podiumMat);
      podium.position.set(cx, 1.32, cz);
      podium.castShadow = true;
      podium.receiveShadow = true;
      scene.add(podium);

      const tower = new THREE.Mesh(new THREE.BoxGeometry(size, bh, size), blockMat);
      tower.position.set(cx, bh / 2 + 2.4, cz);
      tower.castShadow = true;
      tower.receiveShadow = true;
      scene.add(tower);

      for (const ratio of [0.38, 0.72, 0.96]) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(size + 0.18, 0.24, size + 0.18), winMat);
        band.position.set(cx, 2.4 + bh * ratio, cz);
        scene.add(band);
      }
    }

    // Animated emerald corridors
    const ewCorridorTex = createCorridorTexture();
    ewCorridorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const ewCorridorMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: ewCorridorTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const ewCorridorStrip = new THREE.Mesh(new THREE.PlaneGeometry(130, 3.8), ewCorridorMat);
    ewCorridorStrip.rotation.x = -Math.PI / 2;
    ewCorridorStrip.position.set(0, 0.088, 3.6);
    scene.add(ewCorridorStrip);

    const nsCorridorTex = createCorridorTexture();
    nsCorridorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const nsCorridorMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: nsCorridorTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const nsCorridorStrip = new THREE.Mesh(new THREE.PlaneGeometry(130, 3.8), nsCorridorMat);
    nsCorridorStrip.rotation.x = -Math.PI / 2;
    nsCorridorStrip.rotation.z = Math.PI / 2;
    nsCorridorStrip.position.set(3.6, 0.09, 0);
    scene.add(nsCorridorStrip);

    // Opposite West -> East secondary subtle lane wash during EW green wave
    const westWashMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const westWash = new THREE.Mesh(new THREE.PlaneGeometry(130, 3.2), westWashMat);
    westWash.rotation.x = -Math.PI / 2;
    westWash.position.set(0, 0.086, -3.6);
    scene.add(westWash);

    // Physical glowing stop-bar laser gates
    const gateMatE = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const gateMatW = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const gateMatN = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const gateMatS = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });

    const gateE = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 6.8), gateMatE);
    gateE.position.set(11.4, 1.15, 3.6);
    const gateW = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 6.8), gateMatW);
    gateW.position.set(-11.4, 1.15, -3.6);
    const gateN = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 0.2), gateMatN);
    gateN.position.set(3.6, 1.15, -11.4);
    const gateS = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 0.2), gateMatS);
    gateS.position.set(-3.6, 1.15, 11.4);
    scene.add(gateE, gateW, gateN, gateS);

    // Conflict box safety highlight
    const allRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, depthWrite: false });
    const conflictOverlay = new THREE.Mesh(new THREE.PlaneGeometry(14.8, 14.8), allRedMat);
    conflictOverlay.rotation.x = -Math.PI / 2;
    conflictOverlay.position.y = 0.095;
    scene.add(conflictOverlay);

    const conflictFrameMat = new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0 });
    const frameGroup = new THREE.Group();
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.24, 0.35), conflictFrameMat);
    fTop.position.set(0, 0.16, -7.5);
    const fBot = fTop.clone();
    fBot.position.z = 7.5;
    const fLeft = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.24, 15.2), conflictFrameMat);
    fLeft.position.set(-7.5, 0.16, 0);
    const fRight = fLeft.clone();
    fRight.position.x = 7.5;
    frameGroup.add(fTop, fBot, fLeft, fRight);
    scene.add(frameGroup);

    // Overhead gantries & dynamic signal lamps
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.3, metalness: 0.85 });
    const ewLampMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 });
    const nsLampMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 2.2 });

    const gantryE = new THREE.Group();
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 8.0, 0.5), steelMat);
    postL.position.set(11.6, 4.0, -8.5);
    const postR = postL.clone();
    postR.position.z = 8.5;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 17.6), steelMat);
    beam.position.set(11.6, 7.8, 0);
    const lampE = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.96, 1.9), ewLampMat);
    lampE.position.set(11.9, 7.15, 3.6);
    const camPodE = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.55, 16), steelMat);
    camPodE.position.set(12.2, 7.35, 3.6);
    camPodE.rotation.z = -0.42;
    gantryE.add(postL, postR, beam, lampE, camPodE);
    scene.add(gantryE);

    const nsPost = new THREE.Mesh(new THREE.BoxGeometry(0.48, 7.4, 0.48), steelMat);
    nsPost.position.set(8.5, 3.7, -11.6);
    const nsArm = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.42, 0.42), steelMat);
    nsArm.position.set(5.6, 7.1, -11.6);
    const nsHead = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.92, 0.42), nsLampMat);
    nsHead.position.set(3.6, 6.65, -11.88);
    const camPodN = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 0.5, 16), steelMat);
    camPodN.position.set(3.6, 6.95, -12.1);
    camPodN.rotation.x = 0.42;
    scene.add(nsPost, nsArm, nsHead, camPodN);

    const coneMatE = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
    const coneMatN = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });

    const scanConeE = new THREE.Mesh(new THREE.ConeGeometry(5.2, 8.0, 24, 1, true), coneMatE);
    scanConeE.position.set(14.8, 3.6, 3.6);
    scanConeE.rotation.z = 0.46;
    scene.add(scanConeE);

    const scanConeN = new THREE.Mesh(new THREE.ConeGeometry(5.0, 7.8, 24, 1, true), coneMatN);
    scanConeN.position.set(3.6, 3.5, -14.8);
    scanConeN.rotation.x = -0.46;
    scene.add(scanConeN);

    // Shared vehicle materials
    const ambBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.2 });
    const ambStripeMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.15 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88, metalness: 0.1 });
    const redBeaconMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.5 });
    const blueBeaconMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 2.5 });
    const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 2.0 });
    const taillightMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.6 });

    // Single connected cast of vehicles — ZERO teleporting anywhere in the 34s film
    const eastAmbs: THREE.Group[] = [];
    for (let i = 0; i < 4; i++) {
      const amb = createAmbulanceMesh(
        ambBodyMat,
        ambStripeMat,
        glassMat,
        wheelMat,
        redBeaconMat,
        blueBeaconMat,
        headlightMat,
        taillightMat
      );
      amb.rotation.y = -Math.PI / 2;
      amb.position.set(28 + i * 8, 0.06, 3.6);
      scene.add(amb);
      eastAmbs.push(amb);
    }

    const northCar1 = createSedanMesh(0x3b82f6, glassMat, wheelMat, headlightMat, taillightMat);
    northCar1.position.set(3.6, 0.06, -15.5);
    const northCar2 = createSedanMesh(0xd97706, glassMat, wheelMat, headlightMat, taillightMat);
    northCar2.position.set(3.6, 0.06, -22.2);
    const northAmb = createAmbulanceMesh(
      ambBodyMat,
      ambStripeMat,
      glassMat,
      wheelMat,
      redBeaconMat,
      blueBeaconMat,
      headlightMat,
      taillightMat
    );
    northAmb.position.set(3.6, 0.06, -29.8);
    scene.add(northCar1, northCar2, northAmb);

    // Westbound sedan obeying exact EW signal (waits behind West red gate, then flows during EW green wave)
    const westCar = createSedanMesh(0x64748b, glassMat, wheelMat, headlightMat, taillightMat);
    westCar.rotation.y = Math.PI / 2;
    westCar.position.set(-14.6, 0.06, -3.6);
    scene.add(westCar);

    const projVec = new THREE.Vector3();
    const targetCamPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    let lastTime = performance.now();
    let simClock = 0;
    let frameId = 0;
    let disposed = false;

    const placePin = (
      el: HTMLDivElement | null,
      wx: number,
      wy: number,
      wz: number,
      text: string,
      tone: 'cyan' | 'green' | 'red' | 'amber',
      visible: boolean
    ) => {
      if (!el) return;
      if (!visible) {
        el.style.opacity = '0';
        return;
      }
      projVec.set(wx, wy, wz).project(camera);
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (projVec.z > 1 || projVec.z < -1) {
        el.style.opacity = '0';
        return;
      }
      const rawX = (projVec.x * 0.5 + 0.5) * cw;
      const rawY = (-projVec.y * 0.5 + 0.5) * ch;
      const x = Math.max(116, Math.min(cw - 116, rawX));
      const y = Math.max(70, Math.min(ch - 122, rawY));
      el.style.opacity = '1';
      el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -100%)`;
      if (el.dataset.tone !== tone) {
        el.dataset.tone = tone;
        const border =
          tone === 'green'
            ? 'rgba(16,185,129,0.75)'
            : tone === 'red'
              ? 'rgba(239,68,68,0.8)'
              : tone === 'amber'
                ? 'rgba(245,158,11,0.8)'
                : 'rgba(6,182,212,0.8)';
        const color =
          tone === 'green'
            ? '#6ee7b7'
            : tone === 'red'
              ? '#fca5a5'
              : tone === 'amber'
                ? '#fcd34d'
                : '#67e8f9';
        el.style.borderColor = border;
        el.style.color = color;
      }
      if (el.textContent !== text) {
        el.textContent = text;
      }
    };

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(280, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 90);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 140);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let inViewport = false;
    let loopRunning = false;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        inViewport = visible;
        if (visible && !loopRunning && !disposed) {
          lastTime = performance.now();
          loopRunning = true;
          tick();
        }
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const tick = () => {
      if (disposed || !inViewport) {
        loopRunning = false;
        return;
      }
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      simClock += dt;

      if (playingRef.current) {
        storyTRef.current += dt;
        if (storyTRef.current >= TOTAL_DURATION) {
          storyTRef.current = 0;
          userOrbitRef.current = false;
        }
      }

      const t = storyTRef.current;

      // Update caption beat only when crossing a transition boundary
      const nextBeat = getBeatIndex(t);
      if (nextBeat !== beatRef.current) {
        beatRef.current = nextBeat;
        setBeatIdx(nextBeat);
      }

      // Direct DOM progress bar & timer updates (zero 60Hz React re-renders)
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${t / TOTAL_DURATION})`;
      }
      if (timeTextRef.current) {
        const secs = Math.floor(t);
        timeTextRef.current.textContent = `${secs}s / ${TOTAL_DURATION}s`;
      }
      // Subtle seamless cinema loop fade on start/end
      if (fadeCurtainRef.current) {
        const fadeIn = 1 - smoothstep(0.0, 0.7, t);
        const fadeOut = smoothstep(TOTAL_DURATION - 0.85, TOTAL_DURATION, t);
        fadeCurtainRef.current.style.opacity = String(Math.max(fadeIn, fadeOut) * 0.88);
      }

      // Smooth cinematic camera glide unless user drags manually
      if (!userOrbitRef.current) {
        sampleCamera(t, targetCamPos, targetLook);
        const alpha = isSoftwareGl ? 1 - Math.exp(-9.0 * dt) : 1 - Math.exp(-4.0 * dt);
        camera.position.lerp(targetCamPos, alpha);
        controls.target.lerp(targetLook, alpha);
      }
      controls.update();

      // Continuous alternating emergency roof strobes
      const strobe = Math.floor(simClock * 6) % 2 === 0;
      redBeaconMat.emissiveIntensity = strobe ? 3.2 : 0.35;
      blueBeaconMat.emissiveIntensity = strobe ? 0.35 : 3.2;

      // ---------------- SINGLE CONTINUOUS PHYSICAL CHOREOGRAPHY ----------------
      // North group: rolls softly at t=0..5.5, then clears continuously south (+z) through the box
      const nRoll = easeApproachStop(t, 0.0, 5.2, 0, 3.2);
      const nClear = easeInCruise(t, 5.0, 2.2, 10.2);
      northCar1.position.z = -15.5 + nRoll + nClear;
      northCar2.position.z = -22.2 + nRoll * 0.96 + easeInCruise(t, 5.3, 2.2, 10.2);
      northAmb.position.z = -29.8 + nRoll * 0.94 + easeInCruise(t, 5.6, 2.2, 10.5);

      // East 4-ambulance convoy: arrives & halts cleanly behind red gate by t=5.4, then releases at t=17.8
      const stopXs = [15.0, 22.8, 30.6, 38.4];
      const startXs = [29.0, 37.0, 45.0, 53.0];
      for (let i = 0; i < 4; i++) {
        const approachX = easeApproachStop(t, 0.0, 5.4 + i * 0.25, startXs[i], stopXs[i]);
        const launchDist = easeInCruise(t, 17.7 + i * 0.22, 2.3, 11.4);
        eastAmbs[i].position.x = approachX - launchDist;
      }

      // West regular car: holds behind red gate until EW green wave at t=17.9, then drives East (+x)
      westCar.position.x = -14.6 + easeInCruise(t, 17.9, 2.4, 9.6);

      // ---------------- SIGNAL LAMPS, CORRIDORS & LASER GATES ----------------
      const isNsGreen = t < 13.0;
      const isNsAmber = t >= 13.0 && t < 14.3;
      const isAllRed = t >= 14.3 && t < 17.6;
      const isEwGreen = t >= 17.6 && t < 30.2;
      const isEndIdle = t >= 30.2;

      if (isNsGreen) {
        nsLampMat.color.setHex(0x10b981);
        nsLampMat.emissive.setHex(0x10b981);
        ewLampMat.color.setHex(0xef4444);
        ewLampMat.emissive.setHex(0xef4444);

        const nsGlow =
          t < 5.5
            ? 0.34
            : t < 11.5
              ? 0.34 + 0.58 * smoothstep(5.5, 6.2, t)
              : 0.92 - 0.5 * smoothstep(11.5, 12.2, t);
        nsCorridorMat.opacity = nsGlow;
        nsCorridorTex.offset.x = (simClock * (t < 5.5 ? 0.5 : 1.45)) % 1;
        ewCorridorMat.opacity = 0.0;
        westWashMat.opacity = 0.0;

        gateMatE.opacity = 0.56;
        gateMatW.opacity = 0.46;
        gateMatN.opacity = 0.0;
        gateMatS.opacity = 0.0;
        allRedMat.opacity = 0.0;
        conflictFrameMat.opacity = 0.0;
        coneMatE.opacity = t < 5.5 ? 0.28 : 0.12;
        coneMatN.opacity = t < 5.5 || t >= 11.5 ? 0.28 : 0.14;
      } else if (isNsAmber) {
        nsLampMat.color.setHex(0xf59e0b);
        nsLampMat.emissive.setHex(0xf59e0b);
        ewLampMat.color.setHex(0xef4444);
        ewLampMat.emissive.setHex(0xef4444);

        nsCorridorMat.opacity = 0.42 * (1 - smoothstep(13.0, 14.0, t));
        ewCorridorMat.opacity = 0.0;
        gateMatE.opacity = 0.56;
        gateMatW.opacity = 0.46;
        gateMatN.opacity = 0.32;
        gateMatS.opacity = 0.32;
        allRedMat.opacity = 0.08;
        conflictFrameMat.opacity = 0.42;
        coneMatE.opacity = 0.16;
        coneMatN.opacity = 0.24;
      } else if (isAllRed) {
        nsLampMat.color.setHex(0xef4444);
        nsLampMat.emissive.setHex(0xef4444);
        ewLampMat.color.setHex(0xef4444);
        ewLampMat.emissive.setHex(0xef4444);

        nsCorridorMat.opacity = 0.0;
        ewCorridorMat.opacity = 0.0;
        westWashMat.opacity = 0.0;
        gateMatE.opacity = 0.6;
        gateMatW.opacity = 0.56;
        gateMatN.opacity = 0.56;
        gateMatS.opacity = 0.56;
        allRedMat.opacity = 0.24 + Math.sin(simClock * 4.0) * 0.06;
        conflictFrameMat.opacity = 0.9;
        coneMatE.opacity = 0.14;
        coneMatN.opacity = 0.14;
      } else if (isEwGreen) {
        nsLampMat.color.setHex(0xef4444);
        nsLampMat.emissive.setHex(0xef4444);
        ewLampMat.color.setHex(0x10b981);
        ewLampMat.emissive.setHex(0x10b981);

        nsCorridorMat.opacity = 0.0;
        ewCorridorMat.opacity = 0.94 * smoothstep(17.6, 18.4, t);
        ewCorridorTex.offset.x = (simClock * 1.55) % 1;
        westWashMat.opacity = 0.22 * smoothstep(17.6, 18.4, t);

        gateMatE.opacity = 0.0;
        gateMatW.opacity = 0.0;
        gateMatN.opacity = 0.54;
        gateMatS.opacity = 0.54;
        allRedMat.opacity = 0.0;
        conflictFrameMat.opacity = 0.0;
        coneMatE.opacity = 0.1;
        coneMatN.opacity = 0.1;
      } else if (isEndIdle) {
        nsLampMat.color.setHex(0x10b981);
        nsLampMat.emissive.setHex(0x10b981);
        ewLampMat.color.setHex(0xef4444);
        ewLampMat.emissive.setHex(0xef4444);
        ewCorridorMat.opacity = 0.94 * (1 - smoothstep(30.2, 31.2, t));
        westWashMat.opacity = 0.22 * (1 - smoothstep(30.2, 31.2, t));
        nsCorridorMat.opacity = 0.16;
        gateMatE.opacity = 0.26;
        gateMatW.opacity = 0.26;
        gateMatN.opacity = 0.0;
        gateMatS.opacity = 0.0;
        allRedMat.opacity = 0.0;
        conflictFrameMat.opacity = 0.0;
        coneMatE.opacity = 0.18;
        coneMatN.opacity = 0.18;
      }

      // ---------------- CONTEXTUAL 3D FLOATING CALLOUT PINS ----------------
      if (t < 5.5) {
        placePin(labelGantryRef.current, 11.6, 9.2, 3.6, 'CCTV · NO GPS', 'cyan', true);
        placePin(labelNorthRef.current, 3.6, 3.8, northAmb.position.z, 'NORTH (GREEN) · 1 AMB ROLLING', 'green', true);
        placePin(labelEastRef.current, Math.min(28, eastAmbs[0].position.x + 4), 4.0, 3.6, 'EAST (RED) · 4 AMBULANCES ARRIVING', 'red', true);
        placePin(labelBoxRef.current, 0, 1.8, 0, '', 'cyan', false);
      } else if (t < 11.5) {
        placePin(labelGantryRef.current, 11.6, 9.2, 3.6, '', 'cyan', false);
        placePin(labelNorthRef.current, 3.6, 3.8, Math.max(-24, Math.min(26, northAmb.position.z)), 'NORTH · CLEARING FIRST', 'green', true);
        placePin(labelEastRef.current, 18.8, 3.9, 3.6, 'EAST · HELD AT RED GATE (4)', 'red', true);
        placePin(labelBoxRef.current, 0, 1.8, 0, '', 'cyan', false);
      } else if (t < 14.2) {
        placePin(labelGantryRef.current, 11.6, 9.2, 3.6, '', 'cyan', false);
        placePin(labelNorthRef.current, 3.6, 3.5, -18, 'TAIL-GAP CHECK · 1.6s', 'amber', true);
        placePin(labelEastRef.current, 18.8, 3.9, 3.6, 'EAST · 4 READY TO ROLL', 'amber', true);
        placePin(labelBoxRef.current, 0, 1.8, 0, '', 'cyan', false);
      } else if (t < 17.6) {
        placePin(labelGantryRef.current, 11.6, 9.2, 3.6, '', 'cyan', false);
        placePin(labelNorthRef.current, 3.6, 3.4, -18, 'NORTH LOCKED RED', 'red', true);
        placePin(labelEastRef.current, 19.5, 3.9, 3.6, 'EAST · 4 READY', 'amber', true);
        placePin(labelBoxRef.current, 0, 2.2, 0, 'ALL-RED · BOX EMPTY & SAFE', 'red', true);
      } else if (t < 29.0) {
        placePin(labelGantryRef.current, 11.6, 9.2, 3.6, '', 'cyan', false);
        placePin(labelNorthRef.current, 3.6, 3.4, -18, 'NORTH · LOCKED RED', 'red', true);
        const leadAnchor = Math.max(-18, Math.min(18, eastAmbs[1].position.x));
        placePin(labelEastRef.current, leadAnchor, 4.1, 3.6, 'EAST · 4-AMB GREEN WAVE', 'green', true);
        placePin(labelBoxRef.current, 0, 1.8, 0, '', 'cyan', false);
      } else {
        placePin(labelGantryRef.current, 11.6, 9.2, 3.6, '', 'cyan', false);
        placePin(labelNorthRef.current, 3.6, 3.5, -18, '', 'green', false);
        placePin(labelEastRef.current, 0, 3.5, 0, '', 'green', false);
        placePin(labelBoxRef.current, 0, 2.4, 0, '5 CLEARED · 1 SWITCH · 0 COLLISIONS', 'cyan', true);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    renderer.render(scene, camera);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      io.disconnect();
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      roadTex.dispose();
      markingsTex.dispose();
      ewCorridorTex.dispose();
      nsCorridorTex.dispose();
      renderer.dispose();
    };
  }, []);

  const currentBeat = STORY_BEATS[beatIdx];

  return (
    <section
      id="theater"
      className="scroll-mt-16 border-b border-slate-400/12 bg-[#070B11] py-16 lg:py-22"
    >
      <div className="mx-auto max-w-[1360px] px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium text-[#06B6D4] tracking-wide mb-2">
              03. Continuous 3D Walkthrough
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50">
              Watch the Entire Preemption Sequence
            </h2>
            <p className="mt-2 text-sm text-slate-400 max-w-[66ch]">
              One uninterrupted film following the exact same intersection, cars, and ambulances from initial CCTV detection through safe clearance. Drag anytime to look around, or scrub the timeline below.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setPlaying((v) => !v)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#06B6D4] text-[#041016] hover:bg-[#22D3EE] transition-colors cursor-pointer whitespace-nowrap"
            >
              {playing ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  Pause Film
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Play Film
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay 3D sequence from beginning"
              className="inline-flex items-center justify-center p-2 rounded-md border border-slate-400/25 text-slate-300 hover:text-white hover:border-[#06B6D4]/60 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="relative h-[490px] sm:h-[560px] w-full overflow-hidden rounded-xl border border-slate-400/18 bg-[#070B11]">
          {webglError ? (
            <div className="flex h-full w-full items-center justify-center p-8 text-center">
              <div>
                <p className="font-display text-lg font-semibold text-slate-100">
                  3D View Unavailable
                </p>
                <p className="mt-2 text-sm text-slate-400 max-w-md">
                  Your browser could not initialize a WebGL context. Use the interactive Dhaka Simulator above for the complete live experience.
                </p>
              </div>
            </div>
          ) : (
            <div
              ref={mountRef}
              data-testid="three-theater-canvas"
              className="h-full w-full"
            />
          )}

          {/* Subtle seamless cinema loop curtain */}
          <div
            ref={fadeCurtainRef}
            className="pointer-events-none absolute inset-0 bg-[#070B11]"
            style={{ opacity: 0 }}
          />

          {/* 3D-projected floating pins anchored directly to moving vehicles & crossing box */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              ref={labelGantryRef}
              className="absolute top-0 left-0 rounded border bg-[#070B11]/92 px-2.5 py-1 font-mono-num text-[10px] font-semibold tracking-wide whitespace-nowrap transition-opacity duration-200"
              style={{ opacity: 0 }}
            />
            <div
              ref={labelNorthRef}
              className="absolute top-0 left-0 rounded border bg-[#070B11]/92 px-2.5 py-1 font-mono-num text-[10px] font-semibold tracking-wide whitespace-nowrap transition-opacity duration-200"
              style={{ opacity: 0 }}
            />
            <div
              ref={labelEastRef}
              className="absolute top-0 left-0 rounded border bg-[#070B11]/92 px-2.5 py-1 font-mono-num text-[10px] font-semibold tracking-wide whitespace-nowrap transition-opacity duration-200"
              style={{ opacity: 0 }}
            />
            <div
              ref={labelBoxRef}
              className="absolute top-0 left-0 rounded border bg-[#070B11]/92 px-3 py-1 font-mono-num text-[11px] font-bold tracking-wide whitespace-nowrap transition-opacity duration-200"
              style={{ opacity: 0 }}
            />
          </div>

          {/* Single connected bottom caption + continuous timeline scrubber (NO numbered step buttons) */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#070B11] via-[#070B11]/95 to-transparent px-5 sm:px-7 pt-14 pb-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-3.5">
              <div className="max-w-2xl">
                <p
                  data-testid="theater-beat-kicker"
                  className="text-[11px] font-mono-num font-semibold tracking-wide"
                  style={{ color: currentBeat.accentHex }}
                >
                  {currentBeat.kicker}
                </p>
                <h3
                  data-testid="theater-beat-title"
                  className="mt-0.5 font-display text-base sm:text-lg font-semibold text-slate-50"
                >
                  {currentBeat.title}
                </h3>
                <p className="mt-1 text-xs sm:text-[13px] leading-relaxed text-slate-300">
                  {currentBeat.body}
                </p>
              </div>
              <span
                ref={timeTextRef}
                data-testid="theater-clock"
                className="font-mono-num text-xs text-slate-400 whitespace-nowrap self-start sm:self-end"
              >
                0s / {TOTAL_DURATION}s
              </span>
            </div>

            {/* Single sleek clickable progress bar */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="3D walkthrough timeline progress"
              aria-valuemin={0}
              aria-valuemax={TOTAL_DURATION}
              aria-valuenow={Math.round(storyTRef.current)}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                handleSeek((e.clientX - rect.left) / rect.width);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') handleSeek((storyTRef.current + 2) / TOTAL_DURATION);
                if (e.key === 'ArrowLeft') handleSeek((storyTRef.current - 2) / TOTAL_DURATION);
              }}
              className="group relative h-2.5 w-full cursor-pointer rounded-full bg-slate-700/60 overflow-hidden"
            >
              <div
                ref={progressFillRef}
                className="h-full w-full origin-left rounded-full bg-[#06B6D4]"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
