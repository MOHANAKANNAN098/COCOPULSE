import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface CocoPulse3DStageProps {
  variant?: 'hero' | 'auth';
  className?: string;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createCoconutHuskTexture(
  baseHex: string,
  ridgeHex: string,
  highlightHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, ridgeHex);
    grad.addColorStop(0.28, baseHex);
    grad.addColorStop(0.72, highlightHex);
    grad.addColorStop(1, ridgeHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Organic longitudinal coconut husk striations & botanical fiber texture
    for (let i = 0; i < 160; i++) {
      const x = (i * 29) % 256;
      const w = 1 + (i % 3);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(10, 35, 22, 0.14)' : 'rgba(220, 248, 170, 0.10)';
      ctx.fillRect(x, 0, w, 256);
    }

    // Subtle organic speckle grain
    for (let i = 0; i < 420; i++) {
      const x = (i * 73 + 17) % 256;
      const y = (i * 131 + 41) % 256;
      const r = 0.8 + (i % 3) * 0.6;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(8,26,18,0.09)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    grad.addColorStop(0, 'rgba(4, 16, 11, 0.68)');
    grad.addColorStop(0.55, 'rgba(6, 24, 16, 0.28)');
    grad.addColorStop(1, 'rgba(6, 24, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createSculptedCoconutGeometry(radiusScale = 1, heightScale = 1.18): THREE.BufferGeometry {
  // Organic pear-ovoid coconut silhouette via LatheGeometry
  const profile: THREE.Vector2[] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = bottom apex, 1 = top calyx stem
    const theta = t * Math.PI;
    // Slight fuller upper belly and gently tapered apex
    const belly = Math.sin(theta) * (0.86 + 0.18 * Math.sin(t * Math.PI * 0.85));
    const r = Math.max(0.002, belly * 0.64 * radiusScale);
    const y = (t - 0.5) * 1.38 * heightScale;
    profile.push(new THREE.Vector2(r, y));
  }

  const geom = new THREE.LatheGeometry(profile, 36);

  // Apply subtle natural 3-lobed triangular coconut cross-section modulation
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const radial = Math.hypot(x, z);
    if (radial > 0.01) {
      const angle = Math.atan2(z, x);
      const lobe = 1 + 0.055 * Math.cos(3 * angle);
      pos.setX(i, x * lobe);
      pos.setZ(i, z * lobe);
      pos.setY(i, y);
    }
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

function buildCoconutUnit(
  huskMat: THREE.MeshStandardMaterial,
  calyxMat: THREE.MeshStandardMaterial,
  stemMat: THREE.MeshStandardMaterial,
  scale = 1,
): THREE.Group {
  const unit = new THREE.Group();

  // Primary silhouette: sculpted 3-lobed coconut body
  const bodyGeo = createSculptedCoconutGeometry(scale, scale * 1.15);
  const bodyMesh = new THREE.Mesh(bodyGeo, huskMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  unit.add(bodyMesh);

  // Secondary detail: 6 overlapping botanical calyx sepals crowning the coconut top
  const sepalGeo = new THREE.ConeGeometry(0.19 * scale, 0.14 * scale, 5);
  sepalGeo.scale(1.35, 0.55, 0.9);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const sepal = new THREE.Mesh(sepalGeo, calyxMat);
    sepal.position.set(
      Math.cos(angle) * 0.14 * scale,
      0.74 * scale,
      Math.sin(angle) * 0.14 * scale,
    );
    sepal.rotation.y = -angle;
    sepal.rotation.z = -0.52;
    sepal.rotation.x = 0.15;
    unit.add(sepal);
  }

  // Accent detail: central woody pedicel stem stub
  const capGeo = new THREE.CylinderGeometry(0.065 * scale, 0.11 * scale, 0.16 * scale, 12);
  const capMesh = new THREE.Mesh(capGeo, stemMat);
  capMesh.position.y = 0.82 * scale;
  unit.add(capMesh);

  return unit;
}

export function CocoPulse3DStage({ variant = 'hero', className = '' }: CocoPulse3DStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);

    const width = Math.max(container.clientWidth, 240);
    const height = Math.max(container.clientHeight, 220);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(variant === 'auth' ? 0x071a12 : 0x0b2419, 0.065);

    // Studio environment reflections via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      variant === 'auth' ? 36 : 34,
      width / height,
      0.1,
      100,
    );
    camera.position.set(0, 0.65, variant === 'auth' ? 6.4 : 5.9);
    camera.lookAt(0, 0.05, 0);

    // 3-Point Warm/Cool Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xd8f8df, 0x071810, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4d6, 2.2);
    keyLight.position.set(4.5, 6.2, 4.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -3.5;
    keyLight.shadow.camera.right = 3.5;
    keyLight.shadow.camera.top = 3.5;
    keyLight.shadow.camera.bottom = -3.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x84cc16, 1.85);
    rimLight.position.set(-4.2, 2.4, -4.6);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x34d399, 1.35, 14);
    fillLight.position.set(-3.2, -1.2, 3.2);
    scene.add(fillLight);

    // Procedural Textures & PBR Materials
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const tenderTex = createCoconutHuskTexture('#2E7D32', '#174223', '#5AA832', maxAniso);
    const freshLimeTex = createCoconutHuskTexture('#4B942A', '#24521E', '#7BC138', maxAniso);
    const matureGoldenTex = createCoconutHuskTexture('#8B612B', '#4B3215', '#B58943', maxAniso);
    const shadowTex = createContactShadowTexture();

    const tenderMat = new THREE.MeshStandardMaterial({
      map: tenderTex,
      roughness: 0.42,
      metalness: 0.04,
      envMapIntensity: 0.85,
    });
    const freshLimeMat = new THREE.MeshStandardMaterial({
      map: freshLimeTex,
      roughness: 0.48,
      metalness: 0.04,
      envMapIntensity: 0.85,
    });
    const matureMat = new THREE.MeshStandardMaterial({
      map: matureGoldenTex,
      roughness: 0.72,
      metalness: 0.03,
      envMapIntensity: 0.65,
    });
    const calyxMat = new THREE.MeshStandardMaterial({
      color: 0x1e4d2b,
      roughness: 0.68,
      metalness: 0.05,
    });
    const stemMat = new THREE.MeshStandardMaterial({
      color: 0x4d3a24,
      roughness: 0.84,
      metalness: 0.02,
    });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x2a6b38,
      roughness: 0.5,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });

    // Metallic Optical AI Vision Reticle Materials
    const darkMetalMat = new THREE.MeshPhysicalMaterial({
      color: 0x163829,
      metalness: 0.88,
      roughness: 0.22,
      clearcoat: 0.6,
      clearcoatRoughness: 0.18,
    });
    const limeMetalMat = new THREE.MeshPhysicalMaterial({
      color: 0x84cc16,
      emissive: 0x3f6212,
      emissiveIntensity: 0.55,
      metalness: 0.78,
      roughness: 0.2,
      clearcoat: 0.8,
    });
    const scanSweepMat = new THREE.MeshBasicMaterial({
      color: 0xbef264,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Master Interactive Stage Group
    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // 1. Composite 3-Coconut Harvest Cluster + Central Woody Stalk
    const clusterGroup = new THREE.Group();
    heroGroup.add(clusterGroup);

    // Central curved palm peduncle stalk
    const stalkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 1.42, -0.08),
      new THREE.Vector3(0.05, 0.92, 0.02),
      new THREE.Vector3(-0.02, 0.45, 0.04),
    ]);
    const stalkGeo = new THREE.TubeGeometry(stalkCurve, 20, 0.075, 10, false);
    const stalkMesh = new THREE.Mesh(stalkGeo, stemMat);
    clusterGroup.add(stalkMesh);

    // Coconut 1 (Front-left primary tender emerald)
    const coco1 = buildCoconutUnit(tenderMat, calyxMat, stemMat, 0.95);
    coco1.position.set(-0.56, -0.05, 0.34);
    coco1.rotation.set(0.18, 0.4, -0.28);
    clusterGroup.add(coco1);

    // Coconut 2 (Front-right bright sunlit fresh green)
    const coco2 = buildCoconutUnit(freshLimeMat, calyxMat, stemMat, 0.88);
    coco2.position.set(0.58, -0.14, 0.26);
    coco2.rotation.set(0.24, -0.55, 0.32);
    clusterGroup.add(coco2);

    // Coconut 3 (Rear-top mature golden-bronze husk for visual contrast)
    const coco3 = buildCoconutUnit(matureMat, calyxMat, stemMat, 0.9);
    coco3.position.set(0.02, 0.16, -0.48);
    coco3.rotation.set(-0.26, 0.25, 0.06);
    clusterGroup.add(coco3);

    // Sculpted palm leaf blades crowning behind the stalk
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.24, 0.48, 0.02, 1.38);
    leafShape.quadraticCurveTo(-0.22, 0.48, 0, 0);
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.015,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    const frondAngles = [-0.85, -0.35, 0.35, 0.88];
    frondAngles.forEach((ang, idx) => {
      const blade = new THREE.Mesh(leafGeo, frondMat);
      blade.position.set(0, 1.05, -0.14);
      blade.rotation.set(-0.78 - (idx % 2) * 0.14, ang * 0.65, ang);
      blade.scale.setScalar(0.88 + (idx % 2) * 0.14);
      clusterGroup.add(blade);
    });

    // 2. Precision Optical AI Vision Reticle Rings
    const outerGimbal = new THREE.Group();
    outerGimbal.rotation.set(0.42, 0.15, -0.18);
    heroGroup.add(outerGimbal);

    const outerRingGeo = new THREE.TorusGeometry(1.76, 0.032, 14, 96);
    const outerRing = new THREE.Mesh(outerRingGeo, darkMetalMat);
    outerGimbal.add(outerRing);

    // 36 instanced optical calibration ticks around the outer reticle
    const tickGeo = new THREE.BoxGeometry(0.024, 0.11, 0.028);
    const tickInst = new THREE.InstancedMesh(tickGeo, limeMetalMat, 36);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 9 === 0;
      _dummy.position.set(Math.cos(a) * 1.76, Math.sin(a) * 1.76, 0);
      _dummy.rotation.set(0, 0, a + Math.PI / 2);
      _dummy.scale.set(major ? 1.5 : 0.85, major ? 1.7 : 0.8, 1);
      _dummy.updateMatrix();
      tickInst.setMatrixAt(i, _dummy.matrix);
    }
    tickInst.instanceMatrix.needsUpdate = true;
    tickInst.computeBoundingSphere();
    outerGimbal.add(tickInst);

    // Inner counter-rotating lime vision ring with 4 corner targeting arcs
    const innerGimbal = new THREE.Group();
    innerGimbal.rotation.set(-0.55, 0.3, 0.25);
    heroGroup.add(innerGimbal);

    const innerRingGeo = new THREE.TorusGeometry(1.48, 0.016, 12, 84);
    const innerRing = new THREE.Mesh(innerRingGeo, limeMetalMat);
    innerGimbal.add(innerRing);

    const bracketGeo = new THREE.TorusGeometry(1.54, 0.028, 10, 18, Math.PI * 0.22);
    for (let i = 0; i < 4; i++) {
      const bracket = new THREE.Mesh(bracketGeo, limeMetalMat);
      bracket.rotation.z = (i * Math.PI) / 2 + 0.18;
      innerGimbal.add(bracket);
    }

    // Horizontal Vision Laser Sweep Ring (glides smoothly vertically across coconuts)
    const sweepGeo = new THREE.RingGeometry(1.02, 1.24, 48);
    const sweepMesh = new THREE.Mesh(sweepGeo, scanSweepMat);
    sweepMesh.rotation.x = Math.PI / 2;
    heroGroup.add(sweepMesh);

    // 3. Grounded Contact Shadow & Topographic Pedestal Rings
    const shadowGeo = new THREE.PlaneGeometry(3.8, 3.8);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.75,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.52;
    scene.add(shadowPlane);

    const baseGridGroup = new THREE.Group();
    baseGridGroup.position.y = -1.48;
    scene.add(baseGridGroup);

    const topoRingMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    [1.2, 1.85, 2.55].forEach((r, idx) => {
      const rGeo = new THREE.RingGeometry(r, r + 0.018, 64);
      const rMesh = new THREE.Mesh(rGeo, topoRingMat);
      rMesh.rotation.x = -Math.PI / 2;
      rMesh.position.y = idx * 0.01;
      baseGridGroup.add(rMesh);
    });

    // 4. Instanced Golden-Lime Atmospheric Motes (48 subtle orbiting particles)
    const moteCount = 48;
    const moteGeo = new THREE.OctahedronGeometry(0.035, 0);
    const moteMat = new THREE.MeshStandardMaterial({
      color: 0xd9f99d,
      emissive: 0x84cc16,
      emissiveIntensity: 0.7,
      roughness: 0.25,
      metalness: 0.4,
    });
    const moteInst = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    moteInst.frustumCulled = false;

    const moteParams = Array.from({ length: moteCount }, (_, i) => ({
      radius: 1.55 + (i % 7) * 0.24,
      angle: (i / moteCount) * Math.PI * 2,
      speed: 0.14 + (i % 5) * 0.04,
      yBase: ((i % 9) - 4) * 0.26,
      phase: i * 0.7,
      scale: 0.55 + (i % 4) * 0.22,
    }));

    for (let i = 0; i < moteCount; i++) {
      _color.setHex(i % 3 === 0 ? 0xbef264 : i % 3 === 1 ? 0x4ade80 : 0xfde68a);
      moteInst.setColorAt(i, _color);
    }
    if (moteInst.instanceColor) moteInst.instanceColor.needsUpdate = true;
    scene.add(moteInst);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Smooth Interactive Pointer Parallax + Drag-to-Orbit State
    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let targetRotY = 0;
    let targetRotX = 0.08;
    let currentRotY = 0;
    let currentRotX = 0.08;
    let pointerNormX = 0;
    let pointerNormY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNormX = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      pointerNormY = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      if (isDragging) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        targetRotY += dx * 0.011;
        targetRotX = THREE.MathUtils.clamp(targetRotX + dy * 0.008, -0.55, 0.65);
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      renderer.domElement.style.cursor = 'grab';
      renderer.domElement.releasePointerCapture?.(e.pointerId);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // WebGL context loss guard
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // ResizeObserver for crisp container adaptation
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 200);
        const h = Math.max(Math.floor(entry.contentRect.height), 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Animation loop with software WebGL afterDraw pacing
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    function updateScene(elapsed: number, delta: number) {
      // Gentle showcase auto-orbit when not dragging
      if (!isDragging && !prefersReducedMotion) {
        targetRotY += delta * 0.28;
      }

      const dampX = THREE.MathUtils.clamp(targetRotX + pointerNormY * 0.14, -0.6, 0.7);
      const dampY = targetRotY + pointerNormX * 0.22;

      currentRotY = THREE.MathUtils.damp(currentRotY, dampY, 5.5, delta);
      currentRotX = THREE.MathUtils.damp(currentRotX, dampX, 5.5, delta);

      heroGroup.rotation.y = currentRotY;
      heroGroup.rotation.x = currentRotX;

      // Smooth organic levitation float
      clusterGroup.position.y = Math.sin(elapsed * 1.25) * 0.08;

      // Counter-rotating optical scanner rings
      outerGimbal.rotation.z = -0.18 + elapsed * 0.18;
      innerGimbal.rotation.z = 0.25 - elapsed * 0.34;
      innerGimbal.rotation.y = 0.3 + Math.sin(elapsed * 0.5) * 0.18;

      // Vertical laser scan sweep across the coconuts
      const sweepY = Math.sin(elapsed * 1.15) * 0.78;
      sweepMesh.position.y = sweepY;
      const sweepRadiusScale = 1 - Math.abs(sweepY) * 0.22;
      sweepMesh.scale.set(sweepRadiusScale, sweepRadiusScale, 1);

      // Update instanced atmospheric particles (zero allocations)
      for (let i = 0; i < moteCount; i++) {
        const p = moteParams[i];
        const a = p.angle + elapsed * p.speed;
        const y = p.yBase + Math.sin(elapsed * 1.1 + p.phase) * 0.16;
        _dummy.position.set(Math.cos(a) * p.radius, y, Math.sin(a) * p.radius);
        _dummy.rotation.set(elapsed * 0.6 + p.phase, elapsed * 0.4, 0);
        _dummy.scale.setScalar(p.scale);
        _dummy.updateMatrix();
        moteInst.setMatrixAt(i, _dummy.matrix);
      }
      moteInst.instanceMatrix.needsUpdate = true;
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      updateScene(elapsed, delta);
      renderer.render(scene, camera);
      if (prefersReducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    // Initial render
    updateScene(0.2, 0.016);
    renderer.render(scene, camera);
    if (!prefersReducedMotion) {
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });

      tenderTex.dispose();
      freshLimeTex.dispose();
      matureGoldenTex.dispose();
      shadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant]);

  if (webglUnavailable) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden ${className}`}
        aria-label="COCOPULSE Botanical Vision Visual"
      >
        <div className="w-40 h-40 rounded-full bg-gradient-to-br from-[#2E7D32] via-[#143D2B] to-[#84CC16] opacity-80 shadow-2xl" />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className={`relative w-full h-full select-none ${className}`}
      aria-label="Interactive 3D Coconut Cluster and AI Vision Reticle — Drag to rotate"
      title="Drag to rotate 3D Coconut Vision Model"
    />
  );
}
