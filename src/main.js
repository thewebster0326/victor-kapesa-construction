import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createHouse } from './house.js';
import { clamp, smooth, sample } from './timeline.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// "home" follows the scroll; a number holds the house at that stage of the timeline.
const mode = document.body.dataset.scene, home = mode === 'home', stage = home ? 0 : Number(mode ?? 0);

/* ---------- Page: menu, quote form, photo tilt ---------- */
const menuBtn = $('.menu-btn'), header = $('.top');
const setMenu = (open) => { header.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); menuBtn.textContent = open ? 'Close' : 'Menu'; };
menuBtn.addEventListener('click', () => setMenu(!header.classList.contains('open')));
const subBtn = $('.sub-btn'), subBox = $('.has-sub');
const setSub = (open) => { subBox.classList.toggle('open', open); subBtn.setAttribute('aria-expanded', open); };
subBtn.addEventListener('click', () => setSub(!subBox.classList.contains('open')));
subBox.addEventListener('focusout', (e) => { if (!subBox.contains(e.relatedTarget)) setSub(false); });
addEventListener('pointerdown', (e) => { if (!subBox.contains(e.target)) setSub(false); });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (subBox.classList.contains('open')) { setSub(false); subBtn.focus(); }
  if (header.classList.contains('open')) { setMenu(false); menuBtn.focus(); }
});
// The bar tightens up once you leave the top of the page.
const tighten = () => header.classList.toggle('solid', scrollY > 24);
addEventListener('scroll', tighten, { passive: true }); tighten();
// Contact page: each finished part of the form turns on some of the house lights.
let lightsTo = [1, 1, 1, 1];
const form = $('#form');
if (form) {
  const asked = new URLSearchParams(location.search).get('service');
  $$('[name=service]', form).forEach((i) => { i.checked = i.value === asked; });
  const compose = () => {
    const f = new FormData(form), val = (k) => (f.get(k) ?? '').trim();
    const jobs = f.getAll('service').map((j) => j.toLowerCase());
    const list = jobs.length > 1 ? `${jobs.slice(0, -1).join(', ')} and ${jobs.at(-1)}` : jobs[0];
    const [name, area, details] = ['name', 'area', 'details'].map(val);
    const hello = ['Hi Victor', name && `, my name is ${name}`, area && `${name ? ' and' : ','} I'm in ${area}`, '.'].filter(Boolean).join('');
    lightsTo = [name, area, jobs.length, details].map((v, i) => (v ? 1 : i === 3 ? 0.4 : 0));
    return [hello, list && `I need a quote for: ${list}.`, details].filter(Boolean).join('\n');
  };
  const update = () => { $('#preview').textContent = compose(); };
  form.addEventListener('input', update); update();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    window.open(`https://wa.me/27736747342?text=${encodeURIComponent(compose())}`, '_blank', 'noopener');
    $('#sent').hidden = false;
  });
}
if (!still && matchMedia('(hover: hover)').matches) $$('.photos figure, .gallery figure').forEach((f) => {
  f.addEventListener('pointermove', (e) => {
    const r = f.getBoundingClientRect();
    f.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 12}deg`);
    f.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 12}deg`);
  });
  f.addEventListener('pointerleave', () => { f.style.setProperty('--rx', '0deg'); f.style.setProperty('--ry', '0deg'); });
});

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
  if (!home) return stage;
  const y = scrollY + vh / 2;
  for (let i = centres.length - 1; i >= 0; i--) if (y >= centres[i]) {
    return i === centres.length - 1 ? i : i + (y - centres[i]) / (centres[i + 1] - centres[i]);
  }
  return 0;
}

const rail = $('.rail'), railLinks = $$('.rail a'), copies = $$('.stage .copy');
const workEl = $('#work'), quoteEl = $('#quote');
function chrome(s, dusk) {
  document.documentElement.style.setProperty('--night', dusk);
  if (!home) {
    const pinned = document.body.classList.contains('fixed');
    return pinned || scrollY < vh;
  }
  const w = workEl.getBoundingClientRect(), qTop = quoteEl.getBoundingClientRect().top;
  rail.classList.toggle('on', s > 0.5 && w.top > vh - 60);
  railLinks.forEach((a, i) => a.style.setProperty('--f', clamp(s - i)));
  copies.forEach((c, i) => {
    const d = Math.abs(s - i), o = i === copies.length - 1 && s > i ? 1 : 1 - clamp((d - 0.3) / 0.16);
    c.style.opacity = o; c.style.visibility = o < 0.02 ? 'hidden' : 'visible';
  });
  return w.top > 0 || w.bottom < vh || qTop < vh;
}

/* ---------- 3D ---------- */
measure();
addEventListener('load', measure);
document.fonts?.ready.then(measure);

let gl;
if ($('#scene')) try { gl = new THREE.WebGLRenderer({ canvas: $('#scene'), alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { /* page still works without 3D */ }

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
  addEventListener('pointerdown', (e) => { if (!e.target.closest('a,button,input,textarea,label,p,h1,h2,.work,.panel,.sheet,.cta,header,footer')) drag = { x: e.clientX, from: spinTo }; });
  addEventListener('pointermove', (e) => { if (drag) { spinTo = drag.from - (e.clientX - drag.x) * 0.006; } });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { drag = null; });

  const lights = lightsTo.map((v) => (form ? v * 0.99 : v));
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
  let intro = still || !home || scrollY > 40 ? 1 : 0, lastS = -1, prev = performance.now();
  // Service pages play their own stage once on load, and again on request.
  let run = home || still || stage === 0 || stage > 7 ? 1 : 0;
  const from = stage === 1 ? 0.42 : stage - 1;
  $('.replay')?.addEventListener('click', () => { run = 0; dirty = true; });
  if (still) $('.replay')?.remove();
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    const target = position();
    eased = still ? target : eased + (target - eased) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - eased) < 0.0004) eased = target;
    if (run < 1) { run = Math.min(1, run + dt / 4); eased = from + (stage - from) * run; }
    if (intro < 1) intro = scrollY > 40 ? 1 : Math.min(1, intro + dt / 5.2);
    if (!drag && Math.abs(target - lastS) > 0.002) spinTo *= 0.9;
    lastS = target;
    const ds = spinTo - spin; spin += ds * (still ? 1 : 1 - Math.exp(-dt * 9));
    if (swapT < 1) { swapT = Math.min(1, swapT + dt / 1.3); house.swap(null, swapT); dirty = true; }

    const state = sample(eased);
    state.lights = lights;
    lights.forEach((v, i) => {
      if (v === lightsTo[i]) return;
      const step = v + (lightsTo[i] - v) * (still ? 1 : 1 - Math.exp(-dt * 5));
      lights[i] = Math.abs(lightsTo[i] - step) < 0.004 ? lightsTo[i] : step; dirty = true;
    });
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
    gl.render(scene, camera);
  };
  requestAnimationFrame(frame);
}
