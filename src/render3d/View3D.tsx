/**
 * 3D viewport (CONCEPT.md §8). Mounts a Three.js WebGL renderer with the official
 * OrbitControls (r160+, touch + pinch) and rebuilds the scene group from the
 * store whenever the model changes — so 2D edits update 3D live (invariant #5).
 * `touch-action: none` keeps gestures owned by the canvas (invariant #8).
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useSceneStore } from '../app/store.ts';
import { buildScene } from './scene.ts';

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
  });
}

export function View3D(): JSX.Element {
  const scene = useSceneStore((s) => s.scene);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const threeSceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);
  const framedRef = useRef(false);

  // One-time init: renderer, camera, controls, lights, grid, render loop.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const width = mount.clientWidth || 1;
    const height = mount.clientHeight || 1;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.display = 'block';
    mount.appendChild(renderer.domElement);

    const s = new THREE.Scene();
    s.background = new THREE.Color('#171a1f');

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 5000);
    camera.position.set(30, 28, 42);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02; // don't go under the ground

    s.add(new THREE.HemisphereLight('#cfe0ff', '#20241c', 0.9));
    const sun = new THREE.DirectionalLight('#fff6e6', 1.7);
    sun.position.set(45, 70, 25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    const d = 120;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.far = 400;
    s.add(sun);
    s.add(sun.target);

    const grid = new THREE.GridHelper(400, 400, 0x30373a, 0x23282b);
    (grid.material as THREE.Material).opacity = 0.4;
    (grid.material as THREE.Material).transparent = true;
    grid.position.y = -0.02;
    s.add(grid);

    rendererRef.current = renderer;
    threeSceneRef.current = s;
    cameraRef.current = camera;
    controlsRef.current = controls;

    let raf = 0;
    const animate = (): void => {
      raf = requestAnimationFrame(animate);
      controls.update();
      renderer.render(s, camera);
    };
    animate();

    const onResize = (): void => {
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      if (groupRef.current) disposeGroup(groupRef.current);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  // Rebuild the model group whenever the scene changes; frame the camera once.
  useEffect(() => {
    const s = threeSceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!s || !camera || !controls) return;

    if (groupRef.current) {
      s.remove(groupRef.current);
      disposeGroup(groupRef.current);
    }
    const group = buildScene(scene);
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.receiveShadow = true;
    });
    groupRef.current = group;
    s.add(group);

    if (!framedRef.current) {
      const box = new THREE.Box3().setFromObject(group);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3()).length() || 30;
        controls.target.copy(center);
        camera.position.set(
          center.x + size * 0.6,
          center.y + size * 0.5,
          center.z + size * 0.7,
        );
        camera.near = size / 100;
        camera.far = size * 20;
        camera.updateProjectionMatrix();
        controls.update();
        framedRef.current = true;
      }
    }
  }, [scene]);

  return (
    <div
      ref={mountRef}
      className="cad-canvas"
      style={{ width: '100%', height: '100%', background: '#171a1f' }}
    />
  );
}
