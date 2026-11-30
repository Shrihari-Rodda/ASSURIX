import { useEffect, useRef } from "react";
import * as THREE from "three";

interface HeroSceneProps {
  progressRef: React.MutableRefObject<number>;
  pausedRef: React.MutableRefObject<boolean>;
  isMobile: boolean;
  reducedMotion: boolean;
  onReady?: () => void;
}

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aFieldPos;
  attribute vec3 aSpherePos;
  attribute float aSize;
  attribute float aSeed;

  uniform float uProgress;
  uniform float uTime;
  uniform float uPixelRatio;

  varying float vAlpha;
  varying float vBlue;
  varying float vBlur;

  float clamp01(float v) { return clamp(v, 0.0, 1.0); }
  float invLerp(float a, float b, float v) { return clamp01((v - a) / (b - a)); }

  void main() {
    float p = uProgress;

    // 1. Field fly-through (0.35 -> 0.50)
    float tField = invLerp(0.35, 0.50, p);
    // 2. Warp / converge to sphere (0.46 -> 0.55)
    float tSphere = smoothstep(0.46, 0.55, p);
    // 3. Sphere explode (0.70 -> 0.77)
    float tExplode = smoothstep(0.70, 0.77, p);
    // 4. Phase D bokeh drift (0.75 -> 1.00)
    float tPhaseD = invLerp(0.75, 1.00, p);

    // Base field position moving toward camera
    vec3 fieldPos = aFieldPos;
    fieldPos.z = mod(aFieldPos.z + tField * 14.0 + 6.0, 14.0) - 9.0;

    // Warp stretch in Z around 0.45 -> 0.51
    float warp = sin(invLerp(0.44, 0.52, p) * 3.14159265);
    fieldPos.z += warp * (aSeed - 0.5) * 4.5;

    // Rotating Fibonacci sphere centered slightly above middle (y + 0.32)
    float rot = uTime * 0.18 + p * 2.2;
    float c = cos(rot);
    float s = sin(rot);
    vec3 sp = aSpherePos;
    vec3 rotSphere = vec3(sp.x * c - sp.z * s, sp.y + 0.32, sp.x * s + sp.z * c);

    // Blend field -> sphere
    vec3 pos = mix(fieldPos, rotSphere, tSphere);

    // Explode outward radially at end of Phase C
    vec3 radialDir = normalize(sp + vec3(0.001));
    pos += radialDir * (tExplode * (3.5 + aSeed * 3.0));
    pos.z += tExplode * 3.0;

    // Phase D slow ambient bokeh drift
    if (p > 0.75) {
      vec3 bokehPos = vec3(
        aFieldPos.x * 1.15,
        aFieldPos.y * 1.05 + sin(uTime * 0.3 + aSeed * 6.28) * 0.08,
        -2.5 - aSeed * 3.5 + tPhaseD * 1.2
      );
      pos = mix(pos, bokehPos, smoothstep(0.75, 0.82, p));
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Visibility across phases
    float visB = smoothstep(0.35, 0.40, p);
    float visD = 1.0 - smoothstep(0.95, 1.00, p);
    float activeVis = visB * visD;

    // Depth-of-field blur & point size
    float dist = max(1.0, -mvPosition.z);
    float dof = smoothstep(1.5, 6.0, abs(dist - 4.2));
    float sizeBoost = mix(1.0, 2.8, tPhaseD * step(0.75, aSeed));

    gl_PointSize = clamp((aSize * sizeBoost * (14.0 / dist)) * uPixelRatio, 1.0, 38.0);

    vAlpha = activeVis * mix(0.88, 0.32, dof) * mix(0.4, 1.0, aSeed);
    vBlue = mix(0.25, 1.0, aSeed);
    vBlur = mix(0.15, 0.85, max(dof, tPhaseD * 0.65));
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  varying float vBlue;
  varying float vBlur;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float edge = mix(0.45, 0.05, vBlur);
    float strength = smoothstep(0.5, edge, d);

    vec3 whiteCol = vec3(0.94, 0.97, 1.0);
    vec3 blueCol = vec3(0.29, 0.64, 1.0);
    vec3 col = mix(whiteCol, blueCol, vBlue * 0.65);

    gl_FragColor = vec4(col, strength * vAlpha);
  }
`;

export function HeroScene({
  progressRef,
  pausedRef,
  isMobile,
  reducedMotion,
  onReady,
}: HeroSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const count = isMobile ? 800 : 2000;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      50,
    );
    camera.position.z = 4.5;

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const geometry = new THREE.BufferGeometry();
    const fieldPos = new Float32Array(count * 3);
    const spherePos = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);

    const phi = Math.PI * (3 - Math.sqrt(5));
    const sphereRadius = 1.08;

    for (let i = 0; i < count; i++) {
      // Field scatter
      fieldPos[i * 3 + 0] = (Math.random() - 0.5) * 9.0;
      fieldPos[i * 3 + 1] = (Math.random() - 0.5) * 6.0;
      fieldPos[i * 3 + 2] = (Math.random() - 0.5) * 14.0 - 2.0;

      // Fibonacci sphere
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = phi * i;
      spherePos[i * 3 + 0] = Math.cos(theta) * r * sphereRadius;
      spherePos[i * 3 + 1] = y * sphereRadius;
      spherePos[i * 3 + 2] = Math.sin(theta) * r * sphereRadius;

      sizes[i] = 1.0 + Math.random() * 2.2;
      seeds[i] = Math.random();
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(spherePos, 3));
    geometry.setAttribute("aFieldPos", new THREE.BufferAttribute(fieldPos, 3));
    geometry.setAttribute("aSpherePos", new THREE.BufferAttribute(spherePos, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: reducedMotion ? 0.62 : progressRef.current },
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    let raf = 0;
    let notifiedReady = false;
    const start = performance.now();

    const renderFrame = () => {
      const elapsed = (performance.now() - start) * 0.001;
      material.uniforms.uTime.value = reducedMotion ? 0 : elapsed;
      material.uniforms.uProgress.value = reducedMotion
        ? 0.64
        : progressRef.current;

      renderer.render(scene, camera);

      if (!notifiedReady) {
        notifiedReady = true;
        onReady?.();
      }
    };

    const loop = () => {
      if (!pausedRef.current && !reducedMotion) {
        renderFrame();
      }
      if (!reducedMotion) {
        raf = requestAnimationFrame(loop);
      }
    };

    // Initial pre-warm frame
    renderFrame();
    if (!reducedMotion) {
      raf = requestAnimationFrame(loop);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", handleResize);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isMobile, reducedMotion, progressRef, pausedRef, onReady]);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-0"
      aria-hidden
    />
  );
}
