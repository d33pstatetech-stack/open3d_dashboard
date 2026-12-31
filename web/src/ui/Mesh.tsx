import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Notice, message } from './common';
import { Glossed } from './Term';

export function validateGlb(bytes: ArrayBuffer) {
  // The viewer is offline: reject every external asset reference before invoking any loader.
  const view = new DataView(bytes);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(16, true) !== 0x4e4f534a) throw new Error('Invalid GLB header.');
  const size = view.getUint32(12, true);
  if (size > bytes.byteLength - 20) throw new Error('Truncated GLB metadata.');
  const doc: unknown = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, size)));
  const queue = [doc];
  while (queue.length) {
    const current = queue.pop();
    if (!current || typeof current !== 'object') continue;
    for (const [name, value] of Object.entries(current)) {
      if (name.toLowerCase() === 'uri' && (typeof value !== 'string' || !/^data:/i.test(value))) throw new Error('External asset references are not loaded. Export a self-contained GLB.');
      if (value && typeof value === 'object') queue.push(value);
    }
  }
}

type Stats = { min: string; max: string; size: string; triangles: number; vertices: number; meshes: number; materials: number };
const formatted = (v: THREE.Vector3) => v.toArray().map(n => Number(n.toPrecision(5))).join(' × ');
export type MeshKind = 'glb' | 'obj' | 'stl' | 'ply' | 'spz' | 'splat' | 'ksplat' | 'sog' | 'rad';
const SPLAT_KINDS = new Set(['ply', 'spz', 'splat', 'ksplat', 'sog', 'rad']);
export const LIGHTING_PRESETS = ['Studio Neutral', 'Day', 'Sunset', 'Overcast'] as const;
export default function Mesh({ bytes, kind }: { bytes: ArrayBuffer; kind: MeshKind }) {
  const host = useRef<HTMLDivElement>(null);
  const controls = useRef<{ toggleWire: (on: boolean) => void; reset: () => void; grid: (on: boolean) => void; axes: (on: boolean) => void; background: (light: boolean) => void; lighting: (preset: string) => void }>();
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState('');
  const [wire, setWire] = useState(false);
  const [grid, setGrid] = useState(true);
  const [axes, setAxes] = useState(false);
  const [light, setLight] = useState(false);
  const [lighting, setLighting] = useState<string>('Studio Neutral');
  const [clips, setClips] = useState<string[]>([]);
  const [clip, setClip] = useState('');
  const [playing, setPlaying] = useState(true);
  const [skeleton, setSkeleton] = useState(false);
  const anim = useRef<{ play: (name: string) => void; setPlaying: (on: boolean) => void; setSkeleton: (on: boolean) => void; attachProp: (b: ArrayBuffer) => Promise<void> }>();
  useEffect(() => {
    setError(''); setStats(undefined); setClips([]); setClip('');
    const mount = host.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#111927');
    const camera = new THREE.PerspectiveCamera(45, 1, .01, 1000);
    const materials = new Set<THREE.Material>();
    const gridHelper = new THREE.GridHelper(10, 10, 0x50768b, 0x303d50);
    const axesHelper = new THREE.AxesHelper(1); axesHelper.visible = false;
    const hemi = new THREE.HemisphereLight(0xffffff, 0x4b5670, 2.3);
    scene.add(gridHelper, axesHelper, hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 3); sun.position.set(3, 5, 4); scene.add(sun);
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch { gridHelper.dispose(); axesHelper.dispose(); setError('WebGL is not available. Enable hardware acceleration or download the file.'); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    mount.append(renderer.domElement);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.listenToKeyEvents(renderer.domElement);
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D viewport');
    const display = () => renderer.render(scene, camera);
    orbit.addEventListener('change', display);
    const resize = new ResizeObserver(() => { camera.aspect = mount.clientWidth / Math.max(1, mount.clientHeight); camera.updateProjectionMatrix(); renderer.setSize(mount.clientWidth, mount.clientHeight); display(); });
    resize.observe(mount);
    let active = true;
    const dispose = (model: THREE.Object3D) => model.traverse(item => {
      if (!(item instanceof THREE.Mesh || item instanceof THREE.Line || item instanceof THREE.Points)) return;
      item.geometry.dispose();
      (Array.isArray(item.material) ? item.material : [item.material]).forEach(material => {
        Object.values(material).forEach(value => { if (value instanceof THREE.Texture) { value.source.data?.close?.(); value.dispose(); } }); material.dispose();
      });
    });
    async function load() {
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(url => { if (!/^(data|blob):/i.test(url)) throw new Error('External asset references are disabled.'); return url; });
      let model: THREE.Object3D;
      let animations: THREE.AnimationClip[] = [];
      if (SPLAT_KINDS.has(kind)) {
        // Gaussian splats via Spark (eco-01). Bytes only, offline; .sog maps to pcsogs.
        const spark = await import('@sparkjsdev/spark');
        const fileType = (kind === 'sog' ? 'pcsogs' : kind) as never;
        const splat = new spark.SplatMesh({ fileBytes: bytes, fileType });
        await splat.initialized;
        model = splat as unknown as THREE.Object3D;
        const sparkRenderer = new spark.SparkRenderer({ renderer, onDirty: () => display() });
        scene.add(sparkRenderer as unknown as THREE.Object3D);
      }
      else if (kind === 'glb') { validateGlb(bytes); const gltf = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, ''); model = gltf.scene; animations = gltf.animations ?? []; }
      else if (kind === 'obj') model = new OBJLoader(manager).parse(new TextDecoder().decode(bytes));
      else model = new THREE.Mesh(new STLLoader(manager).parse(bytes), new THREE.MeshStandardMaterial({ color: '#74c7d8', side: THREE.DoubleSide }));
      if (!active) { dispose(model); return; }
      scene.add(model);
      const mixer = animations.length ? new THREE.AnimationMixer(model) : null;
      const actions = new Map<string, THREE.AnimationAction>();
      for (const c of animations) actions.set(c.name, mixer!.clipAction(c));
      const names = animations.map(c => c.name);
      setClips(names);
      let current: THREE.AnimationAction | null = null;
      const play = (name: string) => {
        const next = actions.get(name); if (!next || !mixer) return;
        const oneShot = /death|die/i.test(name);
        next.reset(); next.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity);
        next.clampWhenFinished = oneShot;
        if (current && current !== next) { next.crossFadeFrom(current, 0.25, false); }
        next.play(); current = next; setClip(name);
      };
      const skelHelper = new THREE.SkeletonHelper(model); skelHelper.visible = false; scene.add(skelHelper);
      anim.current = {
        play,
        setPlaying(on) { if (mixer) mixer.timeScale = on ? 1 : 0; },
        setSkeleton(on) { skelHelper.visible = on; },
        async attachProp(b: ArrayBuffer) {
          validateGlb(b);
          const prop = (await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(b, '')).scene;
          const bone = model.getObjectByName('RightHand') ?? model.getObjectByName('hand_r')
            ?? model.getObjectByName('mixamorig:RightHand');
          (bone ?? model).add(prop);
        },
      };
      const clock = new THREE.Clock();
      let raf = 0; void raf;
      const tick = () => { if (!active) return; raf = requestAnimationFrame(tick); mixer?.update(clock.getDelta()); display(); };
      if (mixer) { const first = names.find(n => /idle/i.test(n)) ?? names[0]; if (first) play(first); tick(); }
      const box = SPLAT_KINDS.has(kind) && 'getBoundingBox' in model ? (model as unknown as { getBoundingBox: () => THREE.Box3 }).getBoundingBox() : new THREE.Box3().setFromObject(model);
      if (box.isEmpty() || ![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) throw new Error('The file contains no valid geometry.');
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      let vertices = 0, triangles = 0, meshes = 0;
      model.traverse(item => { if (!(item instanceof THREE.Mesh)) return; meshes++; const count = item.geometry.attributes.position?.count ?? 0; vertices += count; triangles += Math.floor((item.geometry.index?.count ?? count) / 3); (Array.isArray(item.material) ? item.material : [item.material]).forEach(material => materials.add(material)); });
      setStats({ min: formatted(box.min), max: formatted(box.max), size: formatted(size), triangles, vertices, meshes, materials: materials.size });
      const radius = Math.max(size.length() / 2, .001);
      gridHelper.scale.setScalar(radius / 4);
      gridHelper.position.set(center.x, box.min.y, center.z);
      axesHelper.position.copy(gridHelper.position); axesHelper.scale.setScalar(radius);
      const reset = () => { const fov = THREE.MathUtils.degToRad(camera.fov); const minFov = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect)); camera.near = radius / 1000; camera.far = radius * 1000; camera.position.copy(center).add(new THREE.Vector3(1, .65, 1).normalize().multiplyScalar(radius / Math.sin(minFov / 2) * 1.13)); camera.updateProjectionMatrix(); orbit.target.copy(center); orbit.update(); display(); };
      controls.current = { reset, toggleWire(on) { materials.forEach(material => { if ('wireframe' in material) material.wireframe = on; }); display(); }, grid(on) { gridHelper.visible = on; display(); }, axes(on) { axesHelper.visible = on; display(); }, background(on) { scene.background = new THREE.Color(on ? '#dde8ef' : '#111927'); display(); },
        // Sky/lighting presets (eco-01). Takram atmosphere bypassed (CNF-003:
        // react>=19/R3F peers, alpha/beta); local rig behind the same selector.
        lighting(preset) {
          const rig: Record<string, { bg: string; hemi: number; sun: number; sunColor: number; pos: [number, number, number] }> = {
            'Studio Neutral': { bg: '#111927', hemi: 2.3, sun: 3, sunColor: 0xffffff, pos: [3, 5, 4] },
            Day: { bg: '#87b5d9', hemi: 2.8, sun: 4, sunColor: 0xfff4e0, pos: [5, 8, 2] },
            Sunset: { bg: '#3a2b3f', hemi: 1.2, sun: 3.5, sunColor: 0xff9a56, pos: [-6, 1.5, 2] },
            Overcast: { bg: '#9aa7b1', hemi: 3.2, sun: 0.8, sunColor: 0xdfe8ee, pos: [0, 8, 0] },
          };
          const r = rig[preset] ?? rig['Studio Neutral']!;
          scene.background = new THREE.Color(r.bg); hemi.intensity = r.hemi;
          sun.intensity = r.sun; sun.color.setHex(r.sunColor); sun.position.set(...r.pos); display();
        } };
      reset();
    }
    void load().catch(e => { if (active) setError(message(e)); });
    return () => { active = false; controls.current = undefined; resize.disconnect(); orbit.dispose(); scene.traverse(o => { const d = o as unknown as { dispose?: () => void }; if (o !== scene && typeof d.dispose === 'function' && SPLAT_KINDS.has(kind)) d.dispose(); }); dispose(scene); gridHelper.dispose(); axesHelper.dispose(); renderer.dispose(); renderer.domElement.remove(); };
  }, [bytes, kind]);
  return <div className="space-y-3">{error && <Notice>{error}</Notice>}<div ref={host} className="h-80 overflow-hidden rounded-md bg-ink-950" hidden={Boolean(error)} />{stats && !error && <>{clips.length > 0 && <div className="toolbar" aria-label="Animation clips">{clips.map(name =>
  <button key={name} className={`btn ${clip === name ? 'btn-primary' : ''}`} aria-pressed={clip === name}
    onClick={() => anim.current?.play(name)}>{name}</button>)}
  <button className="btn" onClick={() => { setPlaying(!playing); anim.current?.setPlaying(!playing); }}>{playing ? 'Pause' : 'Play'}</button>
  <label className="toolbar"><input type="checkbox" checked={skeleton} onChange={e => { setSkeleton(e.target.checked); anim.current?.setSkeleton(e.target.checked); }} />Skeleton</label>
  <label className="btn">Attach prop GLB<input type="file" accept=".glb" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) await anim.current?.attachProp(await f.arrayBuffer()); }} /></label>
</div>}<div className="toolbar"><label className="toolbar"><input type="checkbox" aria-label="Wireframe" checked={wire} onChange={e => { setWire(e.target.checked); controls.current?.toggleWire(e.target.checked); }} /><Glossed text="Wireframe" /></label><button className="btn" onClick={() => controls.current?.reset()}>Reset camera</button><button className="btn" onClick={() => controls.current?.reset()}>Fit to view</button><label className="toolbar"><input type="checkbox" checked={axes} onChange={e => { setAxes(e.target.checked); controls.current?.axes(e.target.checked); }} />Axes</label><label className="toolbar"><input type="checkbox" checked={grid} onChange={e => { setGrid(e.target.checked); controls.current?.grid(e.target.checked); }} />Grid</label><label className="toolbar"><input type="checkbox" checked={light} onChange={e => { setLight(e.target.checked); controls.current?.background(e.target.checked); }} />Light background</label><label className="toolbar">Sky / Lighting <select aria-label="Sky / Lighting preset" title="Atmospheric scattering presets. Takram atmosphere is alpha/beta and bypassed (CNF-003); local lighting rig." className="input w-auto" value={lighting} onChange={e => { setLighting(e.target.value); controls.current?.lighting(e.target.value); }}>{LIGHTING_PRESETS.map(p => <option key={p}>{p}</option>)}</select></label></div><dl className="grid-fields"><div><dt><Glossed text="Bounding box min / max" /></dt><dd>{stats.min} / {stats.max} m</dd></div><div><dt>Dimensions (W × H × D)</dt><dd>{stats.size} m</dd></div><div><dt><Glossed text="Triangles / vertices" /></dt><dd>{stats.triangles} / {stats.vertices}</dd></div><div><dt><Glossed text="Meshes / materials" /></dt><dd>{stats.meshes} / {stats.materials}</dd></div></dl></>}</div>;
}

