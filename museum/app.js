// The Ideal Is Made Up - walkable museum
// Three.js, no build step. Files: museum.glb (exported from Blender), body.glb (body with 5 era shapes),
// videos/2020s/NN.(mp4|webm) for the phone feed.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
if (isTouch) {
  document.body.classList.add('touch');
  document.getElementById('keys').textContent = 'Joystick to walk · swipe to look';
}
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// HQ = computer: ambient occlusion, glow, film look, spotlight shadows. Phones get the light version.
const HQ = !isTouch && !/[?&]lite/.test(location.search);
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 1.5));
renderer.shadowMap.enabled = HQ;
renderer.shadowMap.type = THREE.PCFShadowMap;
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

// Black marble with thin light veins, computed from the body's own 3D position (no texture seams)
let marbleMat = null;
function blackMarble() {
  if (marbleMat) return marbleMat;
  const m = new THREE.MeshPhysicalMaterial({ name: 'BlackMarble', color: 0x111111, roughness: 0.42,
    metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.18, envMapIntensity: 0.6 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMarble;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMarble = transformed;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vMarble;
float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * n3(p); p *= 2.07; a *= 0.5; } return s; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 p = vMarble * 3.2;
  float w = p.x * 0.8 + p.y * 1.3 + p.z * 0.5 + fbm(p * 1.6) * 3.2;
  float vein = pow(1.0 - abs(sin(w * 2.6)), 40.0);
  float fine = pow(1.0 - abs(sin((w + fbm(p * 4.0)) * 7.0)), 70.0) * 0.45;
  float cloud = fbm(p * 0.9) * 0.06;
  diffuseColor.rgb = vec3(0.018 + cloud * 0.5) + vec3(0.5, 0.49, 0.47) * clamp(vein + fine, 0.0, 1.0); }`);
  };
  return (marbleMat = m);
}

// Light oak plank floor, computed from world position (the floor mesh has no texture coordinates)
function woodFloor() {
  const m = new THREE.MeshStandardMaterial({ name: 'OakFloor', color: 0xffffff, roughness: 0.5, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWood;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWood = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWood;
float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1,0)), f.x), mix(wh(i + vec2(0,1)), wh(i + vec2(1,1)), f.x), f.y); }
float wf(vec2 p){ float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * wn(p); p *= 2.03; a *= 0.5; } return s; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec2 p = vWood.xz;
  float pw = 0.18, pl = 1.8;
  float row = floor(p.y / pw);
  float off = wh(vec2(row, 7.0)) * pl;
  float col = floor((p.x + off) / pl);
  float r = wh(vec2(row, col));
  vec2 q = vec2(fract((p.x + off) / pl), fract(p.y / pw));
  float seam = smoothstep(0.0, 0.025, q.y) * smoothstep(1.0, 0.975, q.y)
             * smoothstep(0.0, 0.004, q.x) * smoothstep(1.0, 0.996, q.x);
  float g = wf(vec2(p.x * 0.9 + r * 31.0, p.y * 28.0 + r * 13.0));
  float rings = 0.5 + 0.5 * sin(p.y * 90.0 + g * 9.0 + r * 40.0);
  vec3 oak = mix(vec3(0.46, 0.29, 0.15), vec3(0.36, 0.21, 0.10), r);
  oak *= 0.86 + 0.14 * rings;
  oak *= 0.92 + 0.16 * wf(vec2(p.x * 3.0, p.y * 3.0) + r * 5.0);
  diffuseColor.rgb = oak * mix(0.45, 1.0, seam); }`);
  };
  return m;
}

// Solid oak for benches: grain along the bench, from world position
function oakWood() {
  const m = new THREE.MeshStandardMaterial({ name: 'Oak', color: 0xffffff, roughness: 0.55 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOak;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvOak = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vOak;
float oh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float on(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(oh(i), oh(i+vec3(1,0,0)), f.x), mix(oh(i+vec3(0,1,0)), oh(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(oh(i+vec3(0,0,1)), oh(i+vec3(1,0,1)), f.x), mix(oh(i+vec3(0,1,1)), oh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 p = vOak * vec3(1.0, 18.0, 1.0);
  float g = on(p * vec3(2.0, 1.0, 2.0)) + 0.5 * on(p * 3.1);
  float rings = 0.5 + 0.5 * sin((vOak.y + vOak.x * 0.07 + vOak.z * 0.07) * 160.0 + g * 6.0);
  diffuseColor.rgb = mix(vec3(0.30, 0.17, 0.08), vec3(0.42, 0.26, 0.13), rings * 0.6 + g * 0.25); }`);
  };
  return m;
}

function materialFor(m) {
  switch (m.name) {
    case 'Marble_Placeholder':
      return blackMarble();
    case 'Floor_Concrete':
      return woodFloor();
    case 'Wall_White':
      return new THREE.MeshStandardMaterial({ name: m.name, color: 0xeceae5, roughness: 0.92 });
    case 'Light_Strip':
      return new THREE.MeshBasicMaterial({ name: m.name, color: new THREE.Color(2.6, 2.45, 2.2) });  // > 1: glows
    case 'Bench_Oak':
      return oakWood();
    case 'Pedestal':
      return new THREE.MeshStandardMaterial({ name: m.name, color: 0xf2f1ee, roughness: 0.6 });
    default:
      return m;
  }
}

const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, roughness: 0.04,
  metalness: 0, envMapIntensity: 2.2, depthWrite: false });
function glassFor(o) {
  const g = new THREE.Mesh(o.geometry, glassMat);
  g.position.set(0, 0, 0.012);            // a few millimetres in front of the print (local +Z faces the room)
  g.renderOrder = 2;
  o.add(g);
}

// visible spotlight fixtures hanging from the ceiling
const fixtureMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.35, metalness: 0.6 });
const lensMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.5) });
function addFixture(pos, target) {
  const g = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 4.5 - pos.y), fixtureMat);
  rod.position.set(pos.x, (4.5 + pos.y) / 2, pos.z);
  const can = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.24, 20, 1, true), fixtureMat);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), lensMat);
  const head = new THREE.Group();
  can.rotation.x = Math.PI / 2; lens.position.z = 0.115;
  head.add(can, lens);
  head.position.copy(pos);
  head.lookAt(target);
  g.add(rod, head);
  scene.add(g);
}
const spots = [];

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
    // shadows: bodies and furniture cast, the room receives
    const isBody = n.startsWith('ERA_BODY_') || (o.parent && o.parent.name.startsWith('ERA_BODY_'));
    o.castShadow = isBody || /^(Pedestal_|Bench|SLIDERS)/.test(n);
    o.receiveShadow = !isBody;
    // glass in front of framed photographs and the painting
    if (/^Media_(1600s|1880s|1900s|1920s)/.test(n)) glassFor(o);
  });
  // era bodies: centre of each body + a warm spotlight
  for (const era of ERAS) {
    const body = root.getObjectByName(`ERA_BODY_${era.tag}`);
    if (!body) continue;
    let box = new THREE.Box3().setFromObject(body);
    let c = box.getCenter(new THREE.Vector3());
    // make sure each era body faces the corridor (MPFB bodies face their local +Z)
    if (Math.hypot(c.x, c.z) > 4) {
      body.updateWorldMatrix(true, false);
      const q = body.getWorldQuaternion(new THREE.Quaternion());
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const want = Math.atan2(-c.x, -c.z), have = Math.atan2(f.x, f.z);
      const a = want - have;
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.05) {
        const pivot = new THREE.Vector3(c.x, 0, c.z);
        const wp = body.getWorldPosition(new THREE.Vector3()).sub(pivot).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(pivot);
        body.parent.worldToLocal(wp);
        body.position.copy(wp);
        body.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), a);
        body.updateMatrixWorld(true);
        box = new THREE.Box3().setFromObject(body);
        c = box.getCenter(new THREE.Vector3());
      }
    }
    era.center = c;
    era.object = body;
    const r = Math.hypot(c.x, c.z);
    const pos = r > 4 ? new THREE.Vector3(c.x * (r - 1.9) / r, 4.3, c.z * (r - 1.9) / r)
                      : new THREE.Vector3(c.x, 4.3, c.z + 2.0);
    const spot = new THREE.SpotLight(0xfff0dc, 45, 0, 0.58, 0.6, 2);
    spot.position.copy(pos);
    spot.target.position.copy(c);
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.02;
    spot.shadow.radius = 4;
    spot.shadow.camera.near = 0.5;
    spot.shadow.camera.far = 9;
    scene.add(spot, spot.target);
    spots.push(spot);
    addFixture(pos.clone(), c.clone());
  }
  setupFeed();
  addBarrier(root);
  return root;
});

// brass posts and black rope around the 2030 body
function addBarrier(root) {
  const era = ERAS.find((e) => e.tag === '2030');
  if (!era?.center) return;
  const c = era.center, R = 1.35, n = 6;
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a4a, roughness: 0.3, metalness: 1 });
  const rope = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.85 });
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R;
    pts.push(new THREE.Vector3(x, 0.92, z));
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 12), brass);
    post.position.set(x, 0.46, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.03, 24), brass);
    base.position.set(x, 0.015, z);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), brass);
    top.position.set(x, 0.94, z);
    for (const m of [post, base, top]) { m.castShadow = true; scene.add(m); }
    colliders.push(post);
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const mid = a.clone().lerp(b, 0.5); mid.y -= 0.16;          // the rope sags
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 16, 0.018, 8), rope);
    tube.castShadow = true;
    scene.add(tube);
  }
}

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
    mesh.castShadow = true;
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

// ---------- sound button ----------
const soundBtn = document.getElementById('sound');
function toggleSound() { try { audio.start(); } catch (err) {} soundBtn.textContent = audio.toggle() ? 'Sound on' : 'Sound off'; }
soundBtn?.addEventListener('click', (e) => { e.stopPropagation(); toggleSound(); });
addEventListener('keydown', (e) => { if (e.code === 'KeyM' && entered) toggleSound(); });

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
  try { audio.start(); } catch (e) {}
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
function endTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === stickId) { stickId = null; move.x = move.y = 0; knob.style.transform = ''; }
    if (t.identifier === lookId) lookId = null;
  }
}
addEventListener('touchend', endTouch);
addEventListener('touchcancel', endTouch);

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
const vel = { x: 0, z: 0 };
let bob = 0, stepPhase = 0;
function step(dt) {
  let f = 0, s = 0;
  if (keys.KeyW || keys.ArrowUp || keys.KeyZ) f += 1;
  if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) s += 1;
  if (keys.KeyA || keys.ArrowLeft || keys.KeyQ) s -= 1;
  f -= move.y; s += move.x;
  const m = Math.hypot(f, s);
  if (m > 1) { f /= m; s /= m; }
  const speed = (keys.ShiftLeft || keys.ShiftRight ? 3.6 : isTouch ? 2.6 : 2.0) * dt;
  const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
  // smooth start and stop
  vel.x += ((-sin * f + cos * s) * speed - vel.x) * Math.min(1, dt * 9);
  vel.z += ((-cos * f - sin * s) * speed - vel.z) * Math.min(1, dt * 9);
  const dx = vel.x, dz = vel.z;
  if (!blocked(player.x, player.z, dx, 0)) player.x += dx;
  if (!blocked(player.x, player.z, 0, dz)) player.z += dz;
  const r = Math.hypot(player.x, player.z), maxR = R_OUT - RADIUS;
  if (r > maxR) { player.x *= maxR / r; player.z *= maxR / r; }
  // head bob + footsteps, driven by distance walked
  const moved = Math.hypot(dx, dz);
  if (moved > 0.0005) {
    stepPhase += moved / 0.72 * Math.PI;                    // one step every ~72 cm
    if (stepPhase > Math.PI) { stepPhase -= Math.PI; audio.step(moved / dt); }
    bob += (Math.abs(Math.sin(stepPhase)) * 0.035 - bob) * Math.min(1, dt * 12);
  } else bob *= 1 - Math.min(1, dt * 6);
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
  mc.fillStyle = '#fff'; mc.strokeStyle = '#000'; mc.lineWidth = 4;
  mc.fillRect(2, 2, W - 4, W - 4); mc.strokeRect(2, 2, W - 4, W - 4);
  mc.lineWidth = 2;
  for (const r of [R_OUT, R_IN]) { mc.beginPath(); mc.arc(cx, cx, r * k, 0, 7); mc.stroke(); }
  mc.fillStyle = '#000';
  for (const e of ERAS) if (e.center) { mc.beginPath(); mc.arc(cx + e.center.x * k, cx + e.center.z * k, 4, 0, 7); mc.fill(); }
  const px = cx + player.x * k, pz = cx + player.z * k;
  mc.fillStyle = '#000';
  mc.fillRect(px - 7, pz - 7, 14, 14);
  mc.strokeStyle = '#000'; mc.lineWidth = 3;
  mc.beginPath(); mc.moveTo(px, pz); mc.lineTo(px - Math.sin(player.yaw) * 18, pz - Math.cos(player.yaw) * 18); mc.stroke();
}

// ---------- sound: footsteps on wood, gallery room tone, the feed's murmur ----------
const audio = (() => {
  let ctx = null, master, reverb, feedGain, on = true;
  function noiseBuffer(sec, color) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = color ? (last + 0.02 * w) / 1.02 : w; d[i] = color ? last * 3.5 : w; }
    return b;
  }
  function start() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    // a gallery-sized reverb, made from decaying noise
    reverb = ctx.createConvolver();
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    reverb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.35; reverb.connect(wet).connect(master);
    // room tone: very quiet low hum of air
    const tone = ctx.createBufferSource(); tone.buffer = noiseBuffer(4, true); tone.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    const tg = ctx.createGain(); tg.gain.value = 0.05;
    tone.connect(lp).connect(tg).connect(master); tone.start();
    // the feed: muffled voices-like murmur, louder near the 2020s phone wall
    const feed = ctx.createBufferSource(); feed.buffer = noiseBuffer(3, false); feed.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 1.2;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5; const lfoG = ctx.createGain(); lfoG.gain.value = 250;
    lfo.connect(lfoG).connect(bp.frequency); lfo.start();
    feedGain = ctx.createGain(); feedGain.gain.value = 0;
    feed.connect(bp).connect(feedGain); feedGain.connect(master); feedGain.connect(reverb); feed.start();
  }
  function step(speed) {
    if (!ctx || !on) return;
    const t = ctx.currentTime, v = Math.min(1, 0.45 + speed * 0.18);
    const src = ctx.createBufferSource(); src.buffer = stepBuf || (stepBuf = noiseBuffer(0.12, false));
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700 + Math.random() * 300;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.22 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(f).connect(g); g.connect(master); g.connect(reverb); src.start(t);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(150 + Math.random() * 30, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.08);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.16 * v, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(og); og.connect(master); og.connect(reverb); o.start(t); o.stop(t + 0.12);
  }
  let stepBuf = null;
  function update() {
    if (!ctx || !feedGain) return;
    const era = ERAS.find((e) => e.tag === FEED.tag);
    const d = era?.center ? Math.hypot(player.x - era.center.x, player.z - era.center.z) : 99;
    feedGain.gain.setTargetAtTime(on ? Math.max(0, 1 - d / 8) * 0.09 : 0, ctx.currentTime, 0.4);
  }
  function toggle() { on = !on; if (master) master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.1); return on; }
  return { start, step, update, toggle };
})();

// ---------- post-processing (computers only) ----------
let composer = null;
if (HQ) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.0, samples: 12 });
  gtao.blendIntensity = 0.9;
  composer.addPass(gtao);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.35, 2.3));
  composer.addPass(new OutputPass());
  composer.addPass(new ShaderPass({                       // lens vignette + fine film grain
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
      float r(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        float v = smoothstep(0.95, 0.35, distance(vUv, vec2(0.5)));
        c.rgb *= mix(0.78, 1.0, v);
        c.rgb += (r(vUv * 1000.0 + time) - 0.5) * 0.028;
        gl_FragColor = c; }`,
  }));
  addEventListener('resize', () => composer.setSize(innerWidth, innerHeight));
}

// only the two spotlights nearest to you cast shadows (keeps it fast)
const spotOrder = [];
function updateShadows() {
  if (!HQ || !composer || !spots.length) return;
  const d = spots.map((s, i) => [Math.hypot(s.target.position.x - player.x, s.target.position.z - player.z), i]).sort((a, b) => a[0] - b[0]);
  spots.forEach((s, i) => { s.castShadow = i === d[0][1] || i === d[1][1]; });
}

// if this computer is too slow for the effects, switch to the light version once
let qStart = 0, qFrames = 0, qDone = false;
function autoQuality(now) {
  if (qDone || !composer || !entered) return;
  if (!qStart) { qStart = now; qFrames = 0; return; }
  qFrames++;
  if (now - qStart > 2500) {
    qDone = true;
    if (qFrames / ((now - qStart) / 1000) < 28) {
      composer = null;
      renderer.shadowMap.enabled = false;
      spots.forEach((sp) => { sp.castShadow = false; });
      scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
      console.info('Museum: switched to the light version for smoother walking');
    }
  }
}

// ---------- loop ----------
let last = performance.now();
let frame = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (entered) step(dt);
  camera.position.set(player.x, EYE + bob - 0.015, player.z);
  camera.rotation.set(player.pitch, player.yaw, Math.sin(stepPhase) * bob * 0.06);
  if ((frame++ & 7) === 0) { updateUI(); updateFeed(); updateShadows(); audio.update(); }
  autoQuality(now);
  drawMap();
  if (composer) { composer.passes[composer.passes.length - 1].uniforms.time.value = now * 0.001; composer.render(); }
  else renderer.render(scene, camera);
});

// hook for testing / deep links
window.__museum = {
  ready: false,
  setPose(x, z, yaw = 0, pitch = 0) { Object.assign(player, { x, z, yaw, pitch }); entered = true;
    document.getElementById('intro').classList.add('hide'); updateUI(); updateFeed(); },
  pose() { return { ...player }; },
  setMorph(name, v) { if (morphMesh) morphMesh.morphTargetInfluences[morphMesh.morphTargetDictionary[name]] = v; },
};
