/*
 * Hero: a live 3D bin packing animation, in the spirit of
 * https://github.com/skjolber/3d-bin-container-packing
 *
 * Each load: pick a container, pack a random set of boxes, then drop them in
 * one by one in loading order. A wireframe "ghost" shows where the next box
 * goes before it falls. When the container is loaded it empties and repeats.
 */
import * as THREE from './vendor/three.min.js';
import { pack } from './packing.js';

const hero = document.getElementById('top');
const canvas = document.getElementById('hero-canvas');
const ui = {
  dims: document.getElementById('hud-dims'),
  boxes: document.getElementById('hud-boxes'),
  fill: document.getElementById('hud-fill'),
  bar: document.getElementById('hud-bar'),
  repack: document.getElementById('hud-repack'),
};

const CONTAINERS = [[10, 6, 7], [11, 5, 7], [9, 6, 6], [10, 5, 8], [8, 6, 7]];
const PALETTE = [
  ['#ece8e1', 3], ['#cfc8bc', 2], ['#9aa4b5', 2], ['#56647d', 2], ['#ff4a3d', 1.6], ['#ffb547', 0.7],
];
const GAP = 0.06; // visual gap between neighbouring boxes
const TIMING = { stagger: 95, ghost: 160, fall: 430, settle: 200, fade: 260, hold: 3200, clearStagger: 16, clear: 460 };
const VIEW_DIR = new THREE.Vector3(1, 0.78, 1.25).normalize();
const SCENE_RADIUS = 7.2;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (err) {
  hero.classList.add('no-webgl');
  console.info('WebGL unavailable, hero stays static.', err);
}

if (renderer) start();

function start() {
  const mobile = window.matchMedia('(max-width: 899px)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);

  scene.add(new THREE.HemisphereLight(0xe4e9ff, 0x1b1f2a, 1.35));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(10, 16, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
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

  const plateMaterial = new THREE.MeshStandardMaterial({ color: 0x1d2230, roughness: 0.85 });
  const gridMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08 });
  let plate = null;
  let grid = null;

  const materials = PALETTE.map(([color]) => new THREE.MeshStandardMaterial({ color, roughness: 0.52 }));
  const totalWeight = PALETTE.reduce((sum, [, weight]) => sum + weight, 0);
  const pickMaterial = () => {
    let r = Math.random() * totalWeight;
    for (let i = 0; i < PALETTE.length; i++) if ((r -= PALETTE[i][1]) <= 0) return materials[i];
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

    if (plate) plate.geometry.dispose();
    else {
      plate = new THREE.Mesh(undefined, plateMaterial);
      plate.receiveShadow = true;
      plate.castShadow = true;
      world.add(plate);
    }
    plate.geometry = new THREE.RoundedBoxGeometry(W + 0.5, 0.22, D + 0.5, 2, 0.06);
    plate.position.y = -0.11;

    const points = [];
    for (let x = 0; x <= W; x++) points.push(x - W / 2, 0.004, -D / 2, x - W / 2, 0.004, D / 2);
    for (let z = 0; z <= D; z++) points.push(-W / 2, 0.004, z - D / 2, W / 2, 0.004, z - D / 2);
    if (grid) {
      grid.geometry.dispose();
      grid.geometry = new THREE.BufferGeometry();
    } else {
      grid = new THREE.LineSegments(new THREE.BufferGeometry(), gridMaterial);
      world.add(grid);
    }
    grid.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  }

  function newLoad() {
    if (load) {
      for (const box of load.boxes) {
        world.remove(box.mesh, box.ghost);
        box.ghost.material.dispose();
      }
    }
    const [W, H, D] = CONTAINERS[Math.floor(Math.random() * CONTAINERS.length)];
    buildContainer(W, H, D);

    const boxes = pack(W, H, D, 0.72 + Math.random() * 0.2).map((p, i) => {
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
      return { ...p, cy, mesh, ghost, volume: p.w * p.h * p.d, start: i * TIMING.stagger, drop: H + 2.5 + p.h / 2 - cy };
    });

    const lastLanding = (boxes.length - 1) * TIMING.stagger + TIMING.ghost + TIMING.fall;
    load = { W, H, D, volume: W * H * D, boxes, t: 0, phase: 'fill', clearT: 0, landed: -1, lastLanding };
    ui.dims.textContent = `${W} × ${H} × ${D}`;
    updateHud(0, 0);
  }

  function updateHud(landed, volume) {
    if (landed === load.landed) return;
    load.landed = landed;
    const fill = Math.round((100 * volume) / load.volume);
    ui.boxes.textContent = `${landed} / ${load.boxes.length}`;
    ui.fill.textContent = `${fill}%`;
    ui.bar.style.transform = `scaleX(${volume / load.volume})`;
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
      const falling = local - TIMING.ghost;
      const sinceLanding = falling - TIMING.fall;

      const opacity = falling < 0 ? 0.85 * (local / TIMING.ghost)
        : sinceLanding < 0 ? 0.85
        : 0.85 * (1 - sinceLanding / TIMING.fade);
      ghost.visible = opacity > 0;
      ghost.material.opacity = Math.max(0, opacity);

      mesh.visible = falling >= 0;
      if (falling < 0) continue;
      if (sinceLanding < 0) {
        const k = falling / TIMING.fall;
        mesh.position.y = box.cy + box.drop * (1 - k * k);
        mesh.scale.set(1, 1, 1);
        continue;
      }
      // a little squash as it lands, keeping the bottom on the floor
      const squash = sinceLanding < TIMING.settle ? Math.sin((Math.PI * sinceLanding) / TIMING.settle) : 0;
      const sy = 1 - 0.09 * squash;
      mesh.scale.set(1 + 0.035 * squash, sy, 1 + 0.035 * squash);
      mesh.position.y = box.cy - ((1 - sy) * box.h) / 2;
      landed++;
      volume += box.volume;
    }
    updateHud(landed, volume);
  }

  function animateClear() {
    const n = load.boxes.length;
    let done = true;
    load.boxes.forEach((box, i) => {
      const local = load.clearT - (n - 1 - i) * TIMING.clearStagger; // top layer leaves first
      const k = THREE.MathUtils.clamp(local / TIMING.clear, 0, 1);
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
      if (load.t > load.lastLanding + TIMING.settle + TIMING.hold) load.phase = 'clear';
    } else {
      load.clearT += dt;
      animateClear();
    }
  }

  // --- layout: scene to the right of the text on wide screens, above it on narrow ones
  function layout() {
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const wide = w >= 900;
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
    const half = wide ? Math.min(vHalf * 0.64, Math.atan(Math.tan(hHalf) * 0.44)) : Math.min(vHalf * 0.5, hHalf * 0.9);
    camera.position.copy(VIEW_DIR).multiplyScalar(SCENE_RADIUS / Math.sin(half));
    camera.lookAt(0, 0, 0);
    if (wide) camera.setViewOffset(w, h, -w * 0.23, h * 0.03, w, h);
    else camera.setViewOffset(w, h, 0, h * 0.27, w, h);
    camera.updateProjectionMatrix();
  }

  // --- pointer parallax
  const pointer = { x: 0, y: 0 };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  let elapsed = 0;
  function sway(dt) {
    elapsed += dt / 1000;
    const ease = 1 - Math.exp(-dt / 400);
    rig.rotation.y += (-0.15 + Math.sin(elapsed * 0.17) * 0.32 + pointer.x * 0.35 - rig.rotation.y) * ease;
    rig.rotation.x += (pointer.y * 0.07 - rig.rotation.x) * ease;
  }

  // --- loop: only while the hero is on screen and the tab is visible
  let still = reducedMotion.matches;
  let onScreen = true;
  let last;

  function frameTick(time) {
    const dt = last === undefined ? 16 : Math.min(50, time - last);
    last = time;
    step(dt);
    sway(dt);
    renderer.render(scene, camera);
  }

  function renderStill() {
    load.t = load.lastLanding + TIMING.settle + TIMING.fade; // fully loaded, no motion
    animateFill();
    rig.rotation.set(0, -0.15, 0);
    renderer.render(scene, camera);
  }

  function sync() {
    last = undefined;
    renderer.setAnimationLoop(onScreen && !document.hidden && !still ? frameTick : null);
  }

  ui.repack.addEventListener('click', () => {
    if (still) {
      newLoad();
      renderStill();
    } else if (load.phase === 'fill') {
      load.phase = 'clear';
      load.clearT = 0;
    }
  });

  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    sync();
  }).observe(hero);
  document.addEventListener('visibilitychange', sync);
  reducedMotion.addEventListener('change', () => {
    still = reducedMotion.matches;
    if (still) renderStill();
    sync();
  });
  new ResizeObserver(() => {
    layout();
    if (still) renderStill();
  }).observe(hero);

  layout();
  newLoad();
  if (still) renderStill();
  sync();
  requestAnimationFrame(() => hero.classList.add('is-3d'));
}
