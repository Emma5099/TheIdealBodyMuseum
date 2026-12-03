// The Ideal Is Made Up - walkable museum
// Three.js, no build step. Files: museum.glb (exported from Blender), body.glb (body with 5 era shapes),
// videos/2020s/NN.(mp4|webm) for the phone feed.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const R_OUT = 14, R_IN = 7, EYE = 1.62, RADIUS = 0.35;
const FEED = { tag: '2020s', clips: 12 };

const ERAS = [
  ['1600s', 'Rubens', 'Full, soft and round. Flesh signalled wealth and fertility, and painters like Rubens made abundance the standard of beauty.'],
  ['1880s', 'Victorian corset', 'A tiny waist, built by the corset, not the body. Frailty was a sign of status. Most women never had 18-inch waists: corsets were sold in many sizes.'],
  ['1900s', 'Gibson Girl', 'An illustrated woman became the norm. The S-bend corset pushed the chest forward and the hips back.'],
  ['1920s', 'Flapper', 'The curves are erased. Bound chests, straight dresses, and the first weight-loss adverts in mass media.'],
  ['1950s', 'Hourglass', "The corset returns as 'foundation garments'. Hollywood and Dior's New Look sell the hourglass again."],
  ['1960s', 'Twiggy', 'The ideal becomes a teenager: extremely thin, long legs, no waist.'],
  ['1980s', 'Athletic', 'Thin is not enough: the body must also be worked. Aerobics and supermodels make muscle a duty.'],
  ['1990s', 'Heroin chic', 'The most extreme thin ideal, sold as cool. By the mid-1990s the media ideal was clinically underweight.'],
  ['2010s', 'Slim-thick', "The first ideal built for Instagram, often through surgery. The shape borrowed from Black women's bodies that were mocked a decade earlier."],
  ['2020s', 'Ozempic era', 'Thin returns, now on prescription. In 2025, under 1% of runway models were plus-size.'],
  ['2030', 'The Frankenstein ideal', 'Every trend at once. The feed does not choose one ideal: it asks for all of them.'],
  ['YOU', 'The real body', 'Every ideal in this museum is a distortion of this body. Move the sliders.'],
].map(([tag, name, text]) => ({ tag, name, text, center: null }));

const SLIDERS = [['Rubens', 'Rubens · 1600s'], ['Corset', 'Corset · 1880s'], ['Athletic', 'Athletic · 1980s'],
                 ['HeroinChic', 'Thin · 1990s'], ['BBL', 'BBL · 2010s']];

// ---------- renderer / scene ----------
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('touch');
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.45;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdde5ee);           // sky seen through the oculus
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.7;
scene.add(new THREE.HemisphereLight(0xfff8f0, 0xa29e97, 2.1));

const camera = new THREE.PerspectiveCamera(isTouch ? 75 : 68, innerWidth / innerHeight, 0.05, 80);
camera.rotation.order = 'YXZ';
const player = { x: 0, z: 13.2, yaw: 0, pitch: 0 };

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------- loading ----------
const bar = document.querySelector('#bar i');
const enterBtn = document.getElementById('enter');
const manager = new THREE.LoadingManager();
manager.onProgress = (_, loaded, total) => { bar.style.width = `${(loaded / total) * 100}%`; };
const loader = new GLTFLoader(manager);

const colliders = [];
let feedScreens = [], videos = [], morphMesh = null;

function materialFor(m) {
  switch (m.name) {
    case 'Marble_Placeholder':
      return new THREE.MeshPhysicalMaterial({ name: m.name, color: 0xf1efea, roughness: 0.3,
        clearcoat: 0.35, clearcoatRoughness: 0.25, sheen: 0.25, sheenColor: 0xffffff });
    case 'Floor_Concrete':
      return new THREE.MeshStandardMaterial({ name: m.name, color: 0x8e8b86, roughness: 0.34, metalness: 0 });
    case 'Wall_White':
      return new THREE.MeshStandardMaterial({ name: m.name, color: 0xeceae5, roughness: 0.92 });
    case 'Light_Strip':
      return new THREE.MeshBasicMaterial({ name: m.name, color: 0xfff4e4 });
    case 'Pedestal':
      return new THREE.MeshStandardMaterial({ name: m.name, color: 0xf2f1ee, roughness: 0.6 });
    default:
      return m;
  }
}

const museumP = loader.loadAsync('./museum.glb').then((gltf) => {
  const root = gltf.scene;
  scene.add(root);
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map(materialFor) : materialFor(o.material);
    const n = o.name;
    if (/^(Wall_|Pedestal_|Bench|SLIDERS)/.test(n) || /^(Wall_|Pedestal_|Bench|SLIDERS)/.test(o.parent?.name || ''))
      colliders.push(o);
    if (n.startsWith(`SCREEN_${FEED.tag}_`)) feedScreens.push(o);
  });
  // era bodies: centre of each body + a warm spotlight
  for (const era of ERAS) {
    const body = root.getObjectByName(`ERA_BODY_${era.tag}`);
    if (!body) continue;
    const box = new THREE.Box3().setFromObject(body);
    const c = box.getCenter(new THREE.Vector3());
    era.center = c;
    era.object = body;
    const r = Math.hypot(c.x, c.z);
    const pos = r > 4 ? new THREE.Vector3(c.x * (r - 1.9) / r, 4.3, c.z * (r - 1.9) / r)
                      : new THREE.Vector3(c.x, 4.3, c.z + 2.0);
    const spot = new THREE.SpotLight(0xfff0dc, 45, 0, 0.58, 0.6, 2);
    spot.position.copy(pos);
    spot.target.position.copy(c);
    scene.add(spot, spot.target);
  }
  setupFeed();
  return root;
});

const bodyP = loader.loadAsync('./body.glb').then((gltf) => {
  let mesh = null;
  gltf.scene.traverse((o) => { if (o.isMesh && o.morphTargetDictionary) mesh = o; });
  return mesh;
}).catch(() => null);

Promise.all([museumP, bodyP]).then(([root, mesh]) => {
  const you = root.getObjectByName('ERA_BODY_YOU');
  if (mesh && you) {
    you.updateWorldMatrix(true, false);
    mesh.removeFromParent();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(you.matrixWorld);
    mesh.material = materialFor({ name: 'Marble_Placeholder' });
    scene.add(mesh);
    you.visible = false;
    morphMesh = mesh;
    buildSliders();
  }
  enterBtn.classList.add('ready');
  window.__museum.ready = true;
}).catch((e) => {
  document.querySelector('#intro p').textContent = 'Could not load the museum: ' + e.message;
});

// ---------- phone feed (videos) ----------
function setupFeed() {
  for (let i = 1; i <= FEED.clips; i++) {
    const v = document.createElement('video');
    const id = String(i).padStart(2, '0');
    for (const [ext, type] of [['mp4', 'video/mp4'], ['webm', 'video/webm']]) {
      const s = document.createElement('source');
      s.src = `./videos/${FEED.tag}/${id}.${ext}`;
      s.type = type;
      v.appendChild(s);
    }
    Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'metadata' });
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.crossOrigin = 'anonymous';
    const tex = new THREE.VideoTexture(v);
    tex.colorSpace = THREE.SRGBColorSpace;
    videos.push({ v, tex, started: false });
  }
  feedScreens.sort((a, b) => a.name.localeCompare(b.name));
  feedScreens.forEach((s, k) => {
    // clips are already cut to the screen shape: map the full video on each screen
    const g = s.geometry, p = g.attributes.position;
    g.computeBoundingBox();
    const bb = g.boundingBox, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[2 * i] = (p.getX(i) - bb.min.x) / (bb.max.x - bb.min.x || 1);
      uv[2 * i + 1] = (p.getY(i) - bb.min.y) / (bb.max.y - bb.min.y || 1);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    s.material = new THREE.MeshBasicMaterial({ map: videos[k % videos.length].tex, color: 0xe8e8e8, toneMapped: false });
  });
}

let feedPlaying = false;
function updateFeed() {
  const era = ERAS.find((e) => e.tag === FEED.tag);
  if (!era?.center) return;
  const near = Math.hypot(player.x - era.center.x, player.z - era.center.z) < 11;
  if (near === feedPlaying) return;
  feedPlaying = near;
  for (const it of videos) {
    if (near) {
      const go = () => it.v.play().catch(() => {});
      if (!it.started) {
        it.started = true;
        it.v.preload = 'auto';
        it.v.addEventListener('loadedmetadata', () => { it.v.currentTime = Math.random() * (it.v.duration || 6); go(); }, { once: true });
        it.v.load();
      } else go();
    } else it.v.pause();
  }
}

// ---------- sliders (YOU room) ----------
function buildSliders() {
  const box = document.getElementById('sl');
  for (const [key, label] of SLIDERS) {
    const idx = morphMesh.morphTargetDictionary[key];
    if (idx === undefined) continue;
    const l = document.createElement('label');
    l.innerHTML = `<span>${label}</span><span>0%</span>`;
    const r = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 1, step: 0.01, value: 0 });
    r.addEventListener('input', () => {
      morphMesh.morphTargetInfluences[idx] = +r.value;
      l.lastChild.textContent = `${Math.round(r.value * 100)}%`;
    });
    ['pointerdown', 'touchstart', 'mousedown'].forEach((ev) => r.addEventListener(ev, (e) => e.stopPropagation()));
    box.append(l, r);
  }
}

// ---------- input ----------
const keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
const hint = document.getElementById('hint');
hint.classList.add('off');

function look(dx, dy, k) {
  player.yaw -= dx * k;
  player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - dy * k));
}

let entered = false;
enterBtn.addEventListener('click', () => {
  document.getElementById('intro').classList.add('hide');
  entered = true;
  if (!isTouch) lockMouse();
  updateFeed();
});
function lockMouse() {
  try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch (e) { /* falls back to drag-to-look */ }
}
canvas.addEventListener('click', () => { if (entered && !isTouch && !document.pointerLockElement) lockMouse(); });
// fallback when pointer lock is not allowed: hold the mouse button and drag to look
let drag = null;
canvas.addEventListener('mousedown', (e) => { if (!document.pointerLockElement) drag = [e.clientX, e.clientY]; });
addEventListener('mouseup', () => { drag = null; });
document.addEventListener('pointerlockchange', () => {
  hint.textContent = document.pointerLockElement ? 'Esc to release the mouse' : 'Click, or drag, to look around';
  hint.classList.remove('off');
  clearTimeout(hint._t);
  hint._t = setTimeout(() => hint.classList.add('off'), 2500);
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) look(e.movementX, e.movementY, 0.0022);
  else if (drag) { look(e.clientX - drag[0], e.clientY - drag[1], 0.004); drag = [e.clientX, e.clientY]; }
});

// touch: joystick (left) + drag to look (anywhere else)
const stick = document.getElementById('stick'), knob = stick.querySelector('i');
const move = { x: 0, y: 0 };
let stickId = null, lookId = null, lastLook = null;
stick.addEventListener('touchstart', (e) => { stickId = e.changedTouches[0].identifier; e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  if (lookId === null) { lookId = t.identifier; lastLook = [t.clientX, t.clientY]; }
}, { passive: true });
addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === stickId) {
      const r = stick.getBoundingClientRect();
      let x = t.clientX - (r.left + r.width / 2), y = t.clientY - (r.top + r.height / 2);
      const m = Math.hypot(x, y), max = r.width / 2;
      if (m > max) { x *= max / m; y *= max / m; }
      move.x = x / max; move.y = y / max;
      knob.style.transform = `translate(${x}px, ${y}px)`;
    } else if (t.identifier === lookId) {
      look(t.clientX - lastLook[0], t.clientY - lastLook[1], 0.005);
      lastLook = [t.clientX, t.clientY];
    }
  }
}, { passive: true });
addEventListener('touchend', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === stickId) { stickId = null; move.x = move.y = 0; knob.style.transform = ''; }
    if (t.identifier === lookId) lookId = null;
  }
});

// ---------- movement + collisions ----------
const ray = new THREE.Raycaster();
const tmpO = new THREE.Vector3(), tmpD = new THREE.Vector3();
function blocked(x, z, dx, dz) {
  const len = Math.hypot(dx, dz);
  if (!len) return false;
  tmpD.set(dx / len, 0, dz / len);
  ray.far = len + RADIUS;
  for (const h of [0.35, 1.1]) {
    tmpO.set(x, h, z);
    ray.set(tmpO, tmpD);
    if (ray.intersectObjects(colliders, false).length) return true;
  }
  return false;
}
function step(dt) {
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp || keys.KeyZ) f += 1;
  if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) s += 1;
  if (keys.KeyA || keys.ArrowLeft || keys.KeyQ) s -= 1;
  f -= move.y; s += move.x;
  const m = Math.hypot(f, s);
  if (m > 1) { f /= m; s /= m; }
  const speed = (keys.ShiftLeft || keys.ShiftRight ? 3.6 : 2.0) * dt;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  const dx = (-sin * f + cos * s) * speed, dz = (-cos * f - sin * s) * speed;
  if (!blocked(player.x, player.z, dx, 0)) player.x += dx;
  if (!blocked(player.x, player.z, 0, dz)) player.z += dz;
  const r = Math.hypot(player.x, player.z), maxR = R_OUT - RADIUS;
  if (r > maxR) { player.x *= maxR / r; player.z *= maxR / r; }
}

// ---------- era card + sliders panel ----------
const card = document.getElementById('card');
const sliders = document.getElementById('sliders');
let shown = null;
function updateUI() {
  let best = null, bd = 3.6;
  for (const e of ERAS) {
    if (!e.center) continue;
    const d = Math.hypot(player.x - e.center.x, player.z - e.center.z);
    if (d < bd) { bd = d; best = e; }
  }
  if (best !== shown) {
    shown = best;
    if (best) {
      card.querySelector('.y').textContent = best.tag === 'YOU' ? 'Now' : best.tag;
      card.querySelector('h2').textContent = best.name;
      card.querySelector('p').textContent = best.text;
    }
    card.classList.toggle('on', !!best);
    sliders.classList.toggle('on', !!(best && best.tag === 'YOU' && morphMesh));
  }
}

// ---------- minimap ----------
const map = document.getElementById('map'), mc = map.getContext('2d');
function drawMap() {
  const W = map.width, k = (W / 2 - 8) / R_OUT, cx = W / 2;
  mc.clearRect(0, 0, W, W);
  mc.fillStyle = 'rgba(246,245,242,.85)';
  mc.beginPath(); mc.arc(cx, cx, W / 2 - 2, 0, 7); mc.fill();
  mc.strokeStyle = '#141414'; mc.lineWidth = 2;
  for (const r of [R_OUT, R_IN]) { mc.beginPath(); mc.arc(cx, cx, r * k, 0, 7); mc.stroke(); }
  mc.fillStyle = '#8a8780';
  for (const e of ERAS) if (e.center) { mc.beginPath(); mc.arc(cx + e.center.x * k, cx + e.center.z * k, 4, 0, 7); mc.fill(); }
  const px = cx + player.x * k, pz = cx + player.z * k;
  mc.fillStyle = '#d23c2c';
  mc.beginPath(); mc.arc(px, pz, 7, 0, 7); mc.fill();
  mc.strokeStyle = '#d23c2c'; mc.lineWidth = 3;
  mc.beginPath(); mc.moveTo(px, pz); mc.lineTo(px - Math.sin(player.yaw) * 18, pz - Math.cos(player.yaw) * 18); mc.stroke();
}

// ---------- loop ----------
let last = performance.now();
let frame = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (entered) step(dt);
  camera.position.set(player.x, EYE, player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  if ((frame++ & 7) === 0) { updateUI(); updateFeed(); }
  drawMap();
  renderer.render(scene, camera);
});

// hook for testing / deep links
window.__museum = {
  ready: false,
  setPose(x, z, yaw = 0, pitch = 0) { Object.assign(player, { x, z, yaw, pitch }); entered = true;
    document.getElementById('intro').classList.add('hide'); updateUI(); updateFeed(); },
  setMorph(name, v) { if (morphMesh) morphMesh.morphTargetInfluences[morphMesh.morphTargetDictionary[name]] = v; },
};
