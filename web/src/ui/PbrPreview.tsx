import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { fetchRawResponse } from '@/api/endpoints';
import type { PathRef } from '@/api/wire';
import { Notice } from './common';

type Channel = 'lit' | 'albedo' | 'normal' | 'roughness' | 'height';
type Shape = 'sphere' | 'plane' | 'cube';

function siblingName(rel: string, suffix: string) {
  return rel.replace(/_diff(\.[^.]+)$/i, `_${suffix}$1`);
}

async function loadTexture(file: PathRef): Promise<THREE.Texture | null> {
  try {
    const response = await fetchRawResponse(file);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const texture = await new Promise<THREE.Texture>((resolve, reject) => {
      new THREE.TextureLoader().load(url, (loaded) => {
        loaded.colorSpace = THREE.SRGBColorSpace;
        URL.revokeObjectURL(url);
        resolve(loaded);
      }, undefined, (error) => {
        URL.revokeObjectURL(url);
        reject(error);
      });
    });
    return texture;
  } catch {
    return null;
  }
}

export default function PbrPreview({ file }: { file: PathRef }) {
  const host = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const sunRef = useRef<THREE.DirectionalLight | null>(null);
  const texturesRef = useRef<Record<string, THREE.Texture | null>>({});
  const error = '';
  const [channel, setChannel] = useState<Channel>('lit');
  const [shape, setShape] = useState<Shape>('sphere');
  const [wireframe, setWireframe] = useState(false);
  const [tile, setTile] = useState(false);
  const [azimuth, setAzimuth] = useState(215);
  const [elevation, setElevation] = useState(10);
  const [status, setStatus] = useState('Loading PBR maps.');

  const render = () => rendererRef.current?.render(sceneRef.current!, cameraRef.current!);

  useEffect(() => {
    const mount = host.current;
    if (!mount) return;
    let active = true;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111927');
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    mount.append(renderer.domElement);
    const orbit = new OrbitControls(camera, renderer.domElement);
    const resize = new ResizeObserver(() => {
      camera.aspect = mount.clientWidth / Math.max(1, mount.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      render();
    });
    resize.observe(mount);

    const ambient = new THREE.AmbientLight(0xffffff, 0.35);
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    scene.add(ambient, sun);
    const geometry = shape === 'plane' ? new THREE.PlaneGeometry(2, 2, 128, 128)
      : shape === 'cube' ? new THREE.BoxGeometry(1.5, 1.5, 1.5, 64, 64, 64)
      : new THREE.SphereGeometry(1, 128, 128);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, wireframe });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    camera.position.set(0, 0, 3.2);
    orbit.target.set(0, 0, 0);
    orbit.update();

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    orbitRef.current = orbit;
    materialRef.current = material;
    sunRef.current = sun;
    texturesRef.current = {};

    const baseRel = file.rel.replace(/_(diff|nor_gl|rough|disp)(\.[^.]+)$/i, '_diff$2');
    const maps = {
      albedo: siblingName(baseRel, 'diff'),
      normal: siblingName(baseRel, 'nor_gl'),
      roughness: siblingName(baseRel, 'rough'),
      height: siblingName(baseRel, 'disp'),
    };
    void (async () => {
      const textures = texturesRef.current;
      textures.albedo = await loadTexture({ root_id: file.root_id, rel: maps.albedo });
      textures.normal = await loadTexture({ root_id: file.root_id, rel: maps.normal });
      textures.roughness = await loadTexture({ root_id: file.root_id, rel: maps.roughness });
      textures.height = await loadTexture({ root_id: file.root_id, rel: maps.height });
      if (!active) return;
      for (const texture of Object.values(textures)) {
        if (!texture) continue;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(tile ? 2 : 1, tile ? 2 : 1);
      }
      applyChannel(channel);
      setStatus(textures.albedo ? 'PBR maps loaded.' : 'Diffuse map could not be loaded.');
      render();
    })();

    const applyLight = () => {
      const light = sunRef.current;
      if (!light) return;
      const phi = THREE.MathUtils.degToRad(90 - elevation);
      const theta = THREE.MathUtils.degToRad(azimuth);
      light.position.set(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta),
      ).multiplyScalar(4);
      render();
    };
    applyLight();

    function applyChannel(value: Channel) {
      const mat = materialRef.current;
      const textures = texturesRef.current;
      if (!mat) return;
      mat.map = null;
      mat.normalMap = null;
      mat.roughnessMap = null;
      mat.displacementMap = null;
      mat.color.set(0xffffff);
      if (value === 'lit' || value === 'albedo') mat.map = textures.albedo ?? null;
      if (value === 'lit' || value === 'normal') mat.normalMap = textures.normal ?? null;
      if (value === 'lit' || value === 'roughness') mat.roughnessMap = textures.roughness ?? null;
      if (value === 'lit' || value === 'height') mat.displacementMap = textures.height ?? null;
      if (value === 'normal') { mat.map = null; mat.roughnessMap = null; mat.displacementMap = null; }
      if (value === 'roughness') { mat.map = null; mat.normalMap = null; mat.displacementMap = null; }
      if (value === 'height') { mat.map = null; mat.normalMap = null; mat.roughnessMap = null; }
      mat.displacementScale = 0.08;
      mat.needsUpdate = true;
      render();
    };
    // expose applyChannel via ref by storing on material userData
    (material as any).__applyChannel = applyChannel;

    orbit.addEventListener('change', render);
    const animate = () => { if (active) { render(); requestAnimationFrame(animate); } };
    animate();

    return () => {
      active = false;
      resize.disconnect();
      orbit.dispose();
      geometry.dispose();
      material.dispose();
      Object.values(texturesRef.current).forEach(texture => texture?.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      orbitRef.current = null;
      materialRef.current = null;
      sunRef.current = null;
      texturesRef.current = {};
    };
  }, [file, shape, tile]);

  useEffect(() => {
    const material = materialRef.current as any;
    if (material?.__applyChannel) material.__applyChannel(channel);
  }, [channel]);

  useEffect(() => {
    if (materialRef.current) materialRef.current.wireframe = wireframe;
    render();
  }, [wireframe]);

  useEffect(() => {
    const light = sunRef.current;
    if (!light) return;
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    light.position.set(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta),
    ).multiplyScalar(4);
    render();
  }, [azimuth, elevation]);

  if (error) return <Notice>{error}</Notice>;
  return <div className="space-y-3">
    <div className="toolbar">
      <label>Shape <select className="input w-auto" value={shape} onChange={e => setShape(e.target.value as Shape)}><option value="sphere">Sphere</option><option value="plane">Plane</option><option value="cube">Cube</option></select></label>
      <label>Channel <select className="input w-auto" value={channel} onChange={e => setChannel(e.target.value as Channel)}><option value="lit">Lit PBR</option><option value="albedo">Albedo</option><option value="normal">OpenGL normal</option><option value="roughness">Roughness</option><option value="height">Height / disp</option></select></label>
      <label className="toolbar"><input type="checkbox" checked={wireframe} onChange={e => setWireframe(e.target.checked)} />Wireframe</label>
      <label className="toolbar"><input type="checkbox" checked={tile} onChange={e => setTile(e.target.checked)} />2x2 tile seam check</label>
      <label>Light azimuth <input type="range" min="0" max="360" value={azimuth} onChange={e => setAzimuth(Number(e.target.value))} /></label>
      <label>Light elevation <input type="range" min="-90" max="90" value={elevation} onChange={e => setElevation(Number(e.target.value))} /></label>
    </div>
    <p className="muted">{status}</p>
    <div ref={host} className="h-96 overflow-hidden rounded-md bg-ink-950" />
  </div>;
}