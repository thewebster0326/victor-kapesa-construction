import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createHouse } from './house.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Page: quote form, header, photo tilt ---------- */
const services = ['Building', 'Roofing', 'Plastering', 'Skimming', 'Ceilings', 'Painting', 'Paving', 'Home renovations'];
$('#chips').innerHTML = services.map((s) => `<label><input type="checkbox" name="service" value="${s}"><span>${s}</span></label>`).join('');
$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target), jobs = f.getAll('service').join(', '), details = f.get('details').trim();
  const text = [`Hi Victor, my name is ${f.get('name').trim()} and I'm in ${f.get('area').trim()}.`, jobs && `I need a quote for: ${jobs}.`, details].filter(Boolean).join('\n');
  const url = `https://wa.me/27736747342?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener');
});
if (!still && matchMedia('(hover: hover)').matches) $$('.photos figure').forEach((f) => {
  f.addEventListener('pointermove', (e) => {
    const r = f.getBoundingClientRect();
    f.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`);
    f.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 12}deg`);
  });
  f.addEventListener('pointerleave', () => { f.style.setProperty('--rx', '0deg'); f.style.setProperty('--ry', '0deg'); });
});

/* ---------- Timeline: what the house looks like at each section ---------- */
const bare = { walls: 0, roof: 0, plaster: 0, skim: 0, ceil: 0, paint: 0, pave: 0, ext: 0, dusk: 0, scaf: 0 };
const done = { walls: 1, roof: 1, plaster: 1, skim: 1, ceil: 1, paint: 1, pave: 1, ext: 1, dusk: 0, scaf: 0 };
const cam = (az, el, dist, ty = 1.4) => ({ az, el, dist, ty });
const keys = [
  { at: 0, ...done, ...cam(0.62, 0.3, 28) },
  { at: 0.42, ...bare, ...cam(0.72, 0.42, 26) },
  { at: 1, ...bare, walls: 1, scaf: 1, ...cam(0.6, 0.3, 23) },
  { at: 2, ...bare, walls: 1, scaf: 1, roof: 1, ...cam(0.95, 0.5, 24, 2) },
  { at: 3, ...bare, walls: 1, scaf: 1, roof: 1, plaster: 1, ...cam(0.42, 0.2, 21, 1.9) },
  { at: 4, ...bare, walls: 1, scaf: 1, roof: 0.4, plaster: 1, skim: 1, ceil: 0.62, ...cam(0.5, 0.92, 22, 2.3) },
  { at: 5, ...done, pave: 0, ext: 0, ...cam(0.55, 0.24, 22, 1.7) },
  { at: 6, ...done, ext: 0, ...cam(0.36, 0.44, 26, 1.7) },
  { at: 7, ...done, ...cam(0.74, 0.3, 26.5) },
  { at: 8, ...done, dusk: 1, ...cam(0.66, 0.24, 26) },
  { at: 9, ...done, dusk: 1, ...cam(0.5, 0.2, 26) },
];
function sample(s) {
  let i = keys.findIndex((k) => k.at > s);
  if (i < 1) i = i === 0 ? 1 : keys.length - 1;
  const a = keys[i - 1], b = keys[i], raw = clamp((s - a.at) / (b.at - a.at)), r = {};
  // The build finishes a little before the section is centred, then holds while you read.
  const work = clamp((raw - 0.06) / 0.8), move = smooth(raw);
  for (const k in a) r[k] = a[k] + (b[k] - a[k]) * (k in cam(0, 0, 0) ? move : work);
  return r;
}

const sections = $$('[data-stage]');
let centres = [], vh = innerHeight;
function measure() {
  vh = innerHeight;
  centres = sections.map((el) => {
    const r = el.getBoundingClientRect(), top = r.top + scrollY;
    if (el.dataset.stage === 'hero') return vh / 2;
    if (el.dataset.stage === 'quote') return top + vh * 0.5;
    return top + r.height / 2;
  });
}
function position() {
  const y = scrollY + vh / 2;
  for (let i = centres.length - 1; i >= 0; i--) if (y >= centres[i]) {
    return i === centres.length - 1 ? i : i + (y - centres[i]) / (centres[i + 1] - centres[i]);
  }
  return 0;
}

const top = $('.top'), rail = $('.rail'), railLinks = $$('.rail a'), copies = $$('.stage .copy');
const workEl = $('#work'), quoteEl = $('#quote');
function chrome(s, dusk) {
  const w = workEl.getBoundingClientRect(), qTop = quoteEl.getBoundingClientRect().top;
  top.classList.toggle('solid', w.top < 70);
  rail.classList.toggle('on', s > 0.5 && w.top > vh - 60);
  railLinks.forEach((a, i) => a.style.setProperty('--f', clamp(s - i)));
  copies.forEach((c, i) => {
    const d = Math.abs(s - i), o = i === copies.length - 1 && s > i ? 1 : 1 - clamp((d - 0.3) / 0.16);
    c.style.opacity = o; c.style.visibility = o < 0.02 ? 'hidden' : 'visible';
  });
  document.documentElement.style.setProperty('--night', dusk);
  return w.top > 0 || w.bottom < vh || qTop < vh;
}

/* ---------- 3D ---------- */
measure();
addEventListener('load', measure);
document.fonts?.ready.then(measure);

let gl;
try { gl = new THREE.WebGLRenderer({ canvas: $('#scene'), alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { /* page still works without 3D */ }

if (!gl) {
  const tick = () => { const s = position(); chrome(s, sample(s).dusk); };
  addEventListener('scroll', tick, { passive: true }); addEventListener('resize', () => { measure(); tick(); }); tick();
} else {
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
  gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 200);
  scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
  const sun = new THREE.DirectionalLight('#fff1d8', 3.2), fill = new THREE.HemisphereLight('#cfe0ff', '#b49a78', 0.9);
  sun.position.set(-7, 13, 11); sun.target.position.set(1.5, 0, 0); sun.castShadow = true;
  const mob = innerWidth < 760;
  sun.shadow.mapSize.setScalar(mob ? 1024 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -10, near: 1, far: 40 });
  scene.add(sun, sun.target, fill);
  const house = createHouse(scene), noon = new THREE.Color('#fff1d8'), moon = new THREE.Color('#8fa8ff');

  let portrait = false, fit = 1;
  const resize = () => {
    const w = document.documentElement.clientWidth, h = innerHeight;
    gl.setPixelRatio(Math.min(devicePixelRatio, mob ? 1.75 : 2)); gl.setSize(w, h, false);
    camera.aspect = w / h; portrait = w <= 760 || w / h <= 1;
    fit = portrait ? Math.max(1.55, 0.92 / camera.aspect) : Math.max(1.08, 1.75 / camera.aspect);
    if (portrait) camera.setViewOffset(w, h, 0, h * 0.2, w, h); else camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    measure(); dirty = true;
  };
  let dirty = true, eased = position(), spin = 0, spinTo = 0;
  let lastW = innerWidth;
  // Mobile address bars fire height-only resizes; ignoring small ones avoids a jump.
  addEventListener('resize', () => { if (innerWidth !== lastW || Math.abs(innerHeight - vh) > 140) { lastW = innerWidth; resize(); } });
  resize();

  // Drag sideways anywhere on the scene to turn the house.
  let drag = null;
  addEventListener('pointerdown', (e) => { if (!e.target.closest('a,button,input,textarea,label,p,h1,h2,.work,.panel,header,footer')) drag = { x: e.clientX, from: spinTo }; });
  addEventListener('pointermove', (e) => { if (drag) { spinTo = drag.from - (e.clientX - drag.x) * 0.006; } });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { drag = null; });

  let swapT = 1;
  $$('.swatches button').forEach((b) => {
    b.style.setProperty('--c', b.dataset.c);
    b.addEventListener('click', () => {
      $$('.swatches button').forEach((o) => o.setAttribute('aria-pressed', o === b));
      if (swapT < 1) house.swap(null, 1);
      swapT = still ? 1 : 0; house.swap(b.dataset.c, swapT); dirty = true;
    });
  });

  // One opening moment: the house builds itself, unless the visitor has already scrolled.
  let intro = still || scrollY > 40 ? 1 : 0, lastS = -1, prev = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    const target = position();
    eased = still ? target : eased + (target - eased) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - eased) < 0.0004) eased = target;
    if (intro < 1) intro = scrollY > 40 ? 1 : Math.min(1, intro + dt / 5.2);
    if (!drag && Math.abs(target - lastS) > 0.002) spinTo *= 0.9;
    lastS = target;
    const ds = spinTo - spin; spin += ds * (still ? 1 : 1 - Math.exp(-dt * 9));
    if (swapT < 1) { swapT = Math.min(1, swapT + dt / 1.3); house.swap(null, swapT); dirty = true; }

    const state = sample(eased);
    if (intro < 1) {
      const p = (a, b) => smooth(clamp((intro - a) / (b - a)));
      Object.assign(state, { walls: p(0, 0.45), roof: p(0.3, 0.66), plaster: p(0.42, 0.68), skim: 1, ceil: p(0.45, 0.6), paint: p(0.58, 0.84), pave: p(0.55, 0.95), ext: p(0.5, 1) });
      state.az += (1 - smooth(intro)) * -0.7;
    }
    const seen = chrome(eased, state.dusk);
    const sig = eased + spin * 7 + (intro < 1 ? now : 0);
    if (!seen || (!dirty && sig === frame.sig)) return;
    frame.sig = Math.abs(ds) > 0.0005 ? NaN : sig; dirty = false;

    house.apply(state);
    const d = state.dist * fit, az = state.az + spin, tx = 1.5;
    camera.position.set(tx + Math.sin(az) * Math.cos(state.el) * d, state.ty + Math.sin(state.el) * d, 0.9 + Math.cos(az) * Math.cos(state.el) * d);
    camera.lookAt(tx, state.ty, 0.9);
    sun.intensity = 3.2 - state.dusk * 2.75; sun.color.lerpColors(noon, moon, state.dusk);
    fill.intensity = 0.9 - state.dusk * 0.6; scene.environmentIntensity = 0.42 - state.dusk * 0.3;
    $('.mountain').style.setProperty('--my', `${clamp((state.el - 0.3) * 60, -3, 45)}vh`);
    document.body.classList.toggle('dark', state.dusk > 0.5);
    gl.render(scene, camera);
  };
  requestAnimationFrame(frame);
}
