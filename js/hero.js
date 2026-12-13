/*
 * A live 3D bin packing animation, in the spirit of
 * https://github.com/skjolber/3d-bin-container-packing
 *
 * Each load picks a container, packs a random set of boxes, then drops them in
 * one by one in loading order. A wireframe "ghost" shows where the next box
 * goes before it falls. When the container is loaded it empties and repeats.
 *
 * Usage:
 *
 *   import { createHero } from './js/hero.js';
 *
 *   const hero = createHero(document.querySelector('canvas'), {
 *     onLoad: ({ width, height, depth, total }) => {},
 *     onProgress: ({ landed, total, volume, fill }) => {},
 *   });
 *   hero.repack();   // empty the container and start a new load
 *   hero.dispose();  // stop, remove listeners and free GPU memory
 *
 * The canvas is sized to its container element (by default its parent); give
 * the container a size with CSS. Throws if WebGL is unavailable.
 * Needs ./packing.js and ./vendor/three.min.js next to this file.
 */
import * as THREE from './vendor/three.min.js';
import { pack } from './packing.js';

export const DEFAULTS = Object.freeze({
  /** Element whose size and visibility drive the canvas. Defaults to the canvas' parent. */
  container: null,
  /** Container sizes to choose from, in box units: [width, height, depth]. */
  containers: [[10, 6, 7], [11, 5, 7], [9, 6, 6], [10, 5, 8], [8, 6, 7]],
  /** Box colours with relative weights. */
  palette: [['#ece8e1', 3], ['#cfc8bc', 2], ['#9aa4b5', 2], ['#56647d', 2], ['#ff4a3d', 1.6], ['#ffb547', 0.7]],
  /** How much of the container volume to offer the packer, as a [min, max] fraction. */
  load: [0.72, 0.92],
  /** Animation timing in milliseconds. */
  timing: { stagger: 95, ghost: 160, fall: 430, settle: 200, fade: 260, hold: 3200, clearStagger: 16, clear: 460 },
  /**
   * Where the scene sits in the canvas, given its size in CSS pixels.
   * x / y: shift of the scene centre right / up, as a fraction of the canvas width / height.
   * width / height: the largest fraction of the view the scene may fill horizontally / vertically.
   */
  layout: () => ({ x: 0, y: 0, width: 0.8, height: 0.8 }),
  /** Tilt the scene towards the mouse pointer. */
  parallax: true,
  /** null follows prefers-reduced-motion; true shows a still, fully packed frame; false always animates. */
  reducedMotion: null,
  maxPixelRatio: 2,
  /** Called when a new load starts: { width, height, depth, total, volume }. */
  onLoad: null,
  /** Called whenever a box lands: { landed, total, volume, fill }, where fill is 0..1. */
  onProgress: null,
});

const GAP = 0.06; // visual gap between neighbouring boxes
const VIEW_DIR = new THREE.Vector3(1, 0.78, 1.25).normalize();

export function createHero(canvas, options = {}) {
  const opts = { ...DEFAULTS, ...options, timing: { ...DEFAULTS.timing, ...options.timing } };
  const T = opts.timing;
  const host = opts.container ?? canvas.parentElement;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.maxPixelRatio));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const sceneRadius = Math.hypot(...[0, 1, 2].map((i) => Math.max(...opts.containers.map((c) => c[i])))) / 2;

  scene.add(new THREE.HemisphereLight(0xe4e9ff, 0x1b1f2a, 1.35));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(10, 16, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 3;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xff5a48, 0.45); // warm accent on the front faces
  rim.position.set(-8, 2, 12);
  scene.add(rim);

  // rig: pointer parallax + idle sway. world: the container, offset so it is centred.
  const rig = new THREE.Group();
  const world = new THREE.Group();
  rig.add(world);
  scene.add(rig);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.38 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.24;
  ground.receiveShadow = true;
  world.add(ground);

  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32 }),
  );
  world.add(frame);

  const plate = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x1d2230, roughness: 0.85 }));
  plate.receiveShadow = true;
  plate.castShadow = true;
  world.add(plate);
  const grid = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08 }),
  );
  world.add(grid);

  const materials = opts.palette.map(([color]) => new THREE.MeshStandardMaterial({ color, roughness: 0.52 }));
  const totalWeight = opts.palette.reduce((sum, [, weight]) => sum + weight, 0);
  const pickMaterial = () => {
    let r = Math.random() * totalWeight;
    for (let i = 0; i < materials.length; i++) if ((r -= opts.palette[i][1]) <= 0) return materials[i];
    return materials[0];
  };

  const boxGeometries = new Map();
  const ghostGeometries = new Map();
  const cached = (map, key, make) => map.get(key) ?? map.set(key, make()).get(key);

  let load = null;

  function buildContainer(W, H, D) {
    world.position.y = -H / 2;
    frame.scale.set(W, H, D);
    frame.position.set(0, H / 2, 0);

    plate.geometry.dispose();
    plate.geometry = new THREE.RoundedBoxGeometry(W + 0.5, 0.22, D + 0.5, 2, 0.06);
    plate.position.y = -0.11;

    const points = [];
    for (let x = 0; x <= W; x++) points.push(x - W / 2, 0.004, -D / 2, x - W / 2, 0.004, D / 2);
    for (let z = 0; z <= D; z++) points.push(-W / 2, 0.004, z - D / 2, W / 2, 0.004, z - D / 2);
    grid.geometry.dispose();
    grid.geometry = new THREE.BufferGeometry();
    grid.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  }

  function clearLoad() {
    if (!load) return;
    for (const box of load.boxes) {
      world.remove(box.mesh, box.ghost);
      box.ghost.material.dispose();
    }
  }

  function newLoad() {
    clearLoad();
    const [W, H, D] = opts.containers[Math.floor(Math.random() * opts.containers.length)];
    buildContainer(W, H, D);

    const [minLoad, maxLoad] = opts.load;
    const boxes = pack(W, H, D, minLoad + Math.random() * (maxLoad - minLoad)).map((p, i) => {
      const key = `${p.w}x${p.h}x${p.d}`;
      const mesh = new THREE.Mesh(
        cached(boxGeometries, key, () => new THREE.RoundedBoxGeometry(p.w - GAP, p.h - GAP, p.d - GAP, 2, 0.08)),
        pickMaterial(),
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const ghost = new THREE.LineSegments(
        cached(ghostGeometries, key, () => new THREE.EdgesGeometry(new THREE.BoxGeometry(p.w - 0.02, p.h - 0.02, p.d - 0.02))),
        new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
      );
      const cx = p.x + p.w / 2 - W / 2;
      const cy = p.y + p.h / 2;
      const cz = p.z + p.d / 2 - D / 2;
      mesh.position.set(cx, cy, cz);
      ghost.position.set(cx, cy, cz);
      mesh.visible = false;
      ghost.visible = false;
      world.add(mesh, ghost);
      return { ...p, cy, mesh, ghost, volume: p.w * p.h * p.d, start: i * T.stagger, drop: H + 2.5 + p.h / 2 - cy };
    });

    const lastLanding = (boxes.length - 1) * T.stagger + T.ghost + T.fall;
    load = { volume: W * H * D, boxes, t: 0, phase: 'fill', clearT: 0, landed: -1, lastLanding };
    opts.onLoad?.({ width: W, height: H, depth: D, total: boxes.length, volume: load.volume });
    report(0, 0);
  }

  function report(landed, volume) {
    if (landed === load.landed) return;
    load.landed = landed;
    opts.onProgress?.({ landed, total: load.boxes.length, volume, fill: volume / load.volume });
  }

  function animateFill() {
    let landed = 0;
    let volume = 0;
    for (const box of load.boxes) {
      const { mesh, ghost } = box;
      const local = load.t - box.start;
      if (local < 0) {
        mesh.visible = ghost.visible = false;
        continue;
      }
      const falling = local - T.ghost;
      const sinceLanding = falling - T.fall;

      const opacity = falling < 0 ? 0.85 * (local / T.ghost)
        : sinceLanding < 0 ? 0.85
        : 0.85 * (1 - sinceLanding / T.fade);
      ghost.visible = opacity > 0;
      ghost.material.opacity = Math.max(0, opacity);

      mesh.visible = falling >= 0;
      if (falling < 0) continue;
      if (sinceLanding < 0) {
        const k = falling / T.fall;
        mesh.position.y = box.cy + box.drop * (1 - k * k);
        mesh.scale.set(1, 1, 1);
        continue;
      }
      // a little squash as it lands, keeping the bottom on the floor
      const squash = sinceLanding < T.settle ? Math.sin((Math.PI * sinceLanding) / T.settle) : 0;
      const sy = 1 - 0.09 * squash;
      mesh.scale.set(1 + 0.035 * squash, sy, 1 + 0.035 * squash);
      mesh.position.y = box.cy - ((1 - sy) * box.h) / 2;
      landed++;
      volume += box.volume;
    }
    report(landed, volume);
  }

  function animateClear() {
    const n = load.boxes.length;
    let done = true;
    load.boxes.forEach((box, i) => {
      const local = load.clearT - (n - 1 - i) * T.clearStagger; // top layer leaves first
      const k = THREE.MathUtils.clamp(local / T.clear, 0, 1);
      if (k < 1) done = false;
      box.ghost.visible = false;
      box.mesh.visible = k < 1;
      box.mesh.scale.setScalar(1 - k * k);
      box.mesh.position.y = box.cy + 3 * k * k;
    });
    if (done) newLoad();
  }

  function step(dt) {
    if (load.phase === 'fill') {
      load.t += dt;
      animateFill();
      if (load.t > load.lastLanding + T.settle + T.hold) load.phase = 'clear';
    } else {
      load.clearT += dt;
      animateClear();
    }
  }

  function layout() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const place = { ...DEFAULTS.layout(), ...opts.layout({ width: w, height: h }) };
    const vTan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const half = Math.min(Math.atan(vTan * place.height), Math.atan(vTan * camera.aspect * place.width));
    camera.position.copy(VIEW_DIR).multiplyScalar(sceneRadius / Math.sin(half));
    camera.lookAt(0, 0, 0);
    camera.setViewOffset(w, h, -w * place.x, h * place.y, w, h);
    camera.updateProjectionMatrix();
  }

  // --- pointer parallax and idle sway
  const pointer = { x: 0, y: 0 };
  function onPointerMove(e) {
    if (e.pointerType !== 'mouse') return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  }
  if (opts.parallax) window.addEventListener('pointermove', onPointerMove, { passive: true });

  let elapsed = 0;
  function sway(dt) {
    elapsed += dt / 1000;
    const ease = 1 - Math.exp(-dt / 400);
    rig.rotation.y += (-0.15 + Math.sin(elapsed * 0.17) * 0.32 + pointer.x * 0.35 - rig.rotation.y) * ease;
    rig.rotation.x += (pointer.y * 0.07 - rig.rotation.x) * ease;
  }

  // --- loop: only while the container is on screen and the tab is visible
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isStill = () => (opts.reducedMotion ?? motionQuery.matches) === true;
  let still = isStill();
  let onScreen = true;
  let disposed = false;
  let last;

  function frameTick(time) {
    const dt = last === undefined ? 16 : Math.min(50, time - last);
    last = time;
    step(dt);
    sway(dt);
    renderer.render(scene, camera);
  }

  function renderStill() {
    load.t = load.lastLanding + T.settle + T.fade; // fully loaded, no motion
    load.phase = 'fill';
    animateFill();
    rig.rotation.set(0, -0.15, 0);
    renderer.render(scene, camera);
  }

  function sync() {
    if (disposed) return;
    last = undefined;
    renderer.setAnimationLoop(onScreen && !document.hidden && !still ? frameTick : null);
  }

  function onMotionChange() {
    still = isStill();
    if (still) renderStill();
    sync();
  }

  const visibility = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    sync();
  });
  visibility.observe(host);
  const resize = new ResizeObserver(() => {
    layout();
    if (still) renderStill();
  });
  resize.observe(host);
  document.addEventListener('visibilitychange', sync);
  if (opts.reducedMotion === null) motionQuery.addEventListener('change', onMotionChange);

  layout();
  newLoad();
  if (still) renderStill();
  sync();

  return {
    /** Empty the container and start a new load. */
    repack() {
      if (disposed) return;
      if (still) {
        newLoad();
        renderStill();
      } else if (load.phase === 'fill') {
        load.phase = 'clear';
        load.clearT = 0;
      }
    },
    /** Stop the animation, remove all listeners and free GPU resources. */
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      visibility.disconnect();
      resize.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motionQuery.removeEventListener('change', onMotionChange);
      window.removeEventListener('pointermove', onPointerMove);
      clearLoad();
      scene.traverse((object) => {
        object.geometry?.dispose();
        if (object.material) [object.material].flat().forEach((m) => m.dispose());
      });
      [...boxGeometries.values(), ...ghostGeometries.values()].forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
    },
  };
}
