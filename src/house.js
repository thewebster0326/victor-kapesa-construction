import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Units are roughly metres. The main house is gable-fronted, facing +z.
const W = 5.4, D = 7, H = 2.8, RISE = 2.3, T = 0.24;
const EX = { x0: W / 2, x1: 6.3, z0: -3, z1: 1.4, h: 2.3 };
const COURSE = 0.19, BRICK = 0.46;

const clamp = (v) => Math.min(1, Math.max(0, v));
const span = (v, a, b) => clamp((v - a) / (b - a));
const out = (t) => 1 - (1 - t) ** 3;
const smooth = (t) => t * t * (3 - 2 * t);
// Repeatable jitter keeps the model identical on every visit.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;

/** Wall coat that rises as plaster, gets skimmed inside and rolled with paint outside. */
function coatMaterial(u) {
  const m = std('#ffffff', { side: THREE.DoubleSide, roughness: 0.92 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vSide;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz; vSide=normal.z;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW; varying float vSide;
        uniform float uPlaster,uSkim,uPaint,uSwap; uniform vec3 uOld,uNew; ${NOISE}`)
      .replace('#include <color_fragment>', `
        float along = vW.x - vW.z;
        float n = vn(vec2(along*2.2, vW.y*2.2));
        if (vW.y > uPlaster*6. - .4 + n*.35) discard;
        float grain = vn(vec2(along*9., vW.y*9.))*.5 + vn(vec2(along*38., vW.y*38.))*.5;
        vec3 plaster = vec3(.43,.42,.40)*(.82+.32*grain);
        vec3 c;
        if (vSide < -.5) {
          c = mix(plaster, vec3(.90,.89,.86), step(vW.y + n*.4, uSkim*6.));
        } else {
          float band = floor(along/.42);
          float d = along + 7. + (h21(vec2(band,3.))-.5)*.9 + vW.y*.12;
          c = mix(plaster, uOld, step(d, uPaint*20.));
          c = mix(c, uNew, step(d, uSwap*20.));
        }
        diffuseColor.rgb = c;`);
  };
  return m;
}

/** Mortar core, revealed by height so it tracks the courses being laid. */
function mortarMaterial(level) {
  const m = std('#b9b1a4', { side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLevel = level;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvY=(modelMatrix*vec4(transformed,1.)).y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vY; uniform float uLevel;')
      .replace('#include <color_fragment>', 'if (vY > uLevel) discard;');
  };
  return m;
}

function wallShape({ L, h, rise = 0, holes = [] }, grow) {
  const s = new THREE.Shape();
  s.moveTo(-grow.end, 0); s.lineTo(L + grow.end, 0); s.lineTo(L + grow.end, h);
  if (rise) s.lineTo(L / 2, h + rise);
  s.lineTo(-grow.end, h);
  for (const [a, b, c, d] of holes) {
    const g = grow.hole, p = new THREE.Path();
    const lo = c === 0 ? 0.001 : c - g;
    p.moveTo(a - g, lo); p.lineTo(b + g, lo); p.lineTo(b + g, d + g); p.lineTo(a - g, d + g);
    s.holes.push(p);
  }
  return s;
}
const slab = (shape, t) => new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2);

function wallFrame(def) {
  const g = new THREE.Group();
  g.position.set(...def.at);
  g.rotation.y = def.rot;
  g.updateMatrix();
  return g;
}

function brickList(defs, list) {
  const top = Math.max(...defs.map((d) => d.h + (d.rise || 0)));
  for (const def of defs) {
    const frame = wallFrame(def);
    const { L, h, rise = 0, holes = [] } = def;
    for (let r = 0; r * COURSE < h + rise - 0.05; r++) {
      const v = (r + 0.5) * COURSE;
      let lo = 0, hi = L;
      if (v > h) { const half = ((h + rise - v - COURSE / 2) * L) / 2 / rise; lo = L / 2 - half; hi = L / 2 + half; }
      for (let u = r % 2 ? -BRICK / 2 : 0; u < hi; u += BRICK) {
        let parts = [[Math.max(u, lo), Math.min(u + BRICK, hi)]];
        for (const [a, b, c, d] of holes) {
          if (v < c || v > d) continue;
          parts = parts.flatMap(([p, q]) => (q <= a || p >= b ? [[p, q]] : [[p, a], [b, q]]));
        }
        for (const [p, q] of parts) {
          if (q - p < 0.07) continue;
          list.push({
            pos: new THREE.Vector3((p + q) / 2, v, 0).applyMatrix4(frame.matrix),
            quat: frame.quaternion.clone(), len: q - p - 0.02,
            order: (v / top) * 0.93 + rnd() * 0.07,
          });
        }
      }
    }
  }
  return list;
}

/** Instanced pieces that drop into place in order; only rewritten when progress changes. */
class Pieces {
  constructor(geo, mat, list, { drop = 1.6, window = 0.12, tint } = {}) {
    this.list = list; this.drop = drop; this.window = window; this.last = -1;
    this.mesh = new THREE.InstancedMesh(geo, mat, list.length);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    list.forEach((_, i) => this.mesh.setColorAt(i, c.set(tint[Math.floor(rnd() * tint.length)]).multiplyScalar(0.9 + rnd() * 0.2)));
  }
  set(p) {
    if (Math.abs(p - this.last) < 1e-4) return;
    this.last = p;
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
    this.list.forEach((b, i) => {
      const t = clamp((p * (1 + this.window) - b.order) / this.window), e = out(t);
      pos.copy(b.pos); pos.y += (1 - e) * this.drop;
      const s = t <= 0 ? 0 : 0.4 + 0.6 * e;
      sc.set(b.len * s, s, s);
      this.mesh.setMatrixAt(i, m.compose(pos, b.quat, sc));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = p > 0.001;
  }
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export function createHouse(scene) {
  const root = new THREE.Group();
  scene.add(root);

  const alu = std('#2b3440', { roughness: 0.45, metalness: 0.5 });
  const timber = std('#c99c62');
  const steel = std('#33475f', { roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide });
  const white = std('#f4f3ef');
  const red = std('#c92424', { roughness: 0.5 });
  const glass = std('#9dbfe0', { roughness: 0.08, metalness: 0.35, emissive: '#ffa13d', emissiveIntensity: 0 });
  // Three window groups that can be lit separately: front rooms, upstairs and sides, extension.
  const panes = [glass, glass.clone(), glass.clone()];

  /* Plot */
  const plate = (w, d, r, h, mat, y) => {
    const s = new THREE.Shape(), x = w / 2, z = d / 2;
    s.moveTo(-x + r, -z); s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r); s.lineTo(x, z - r);
    s.quadraticCurveTo(x, z, x - r, z); s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r);
    s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 }), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(1.6, y, 1.4); m.receiveShadow = true;
    root.add(m);
  };
  const ground = std('#b3935f');
  const sand = new THREE.Color('#b3935f'), lawn = new THREE.Color('#5f8238');
  plate(13.2, 12.8, 1.1, 0.22, ground, -0.36);
  plate(13.2, 12.8, 1.1, 0.75, std('#6d4a30'), -1.12);
  root.add(box(W + 0.5, 0.16, D + 0.5, std('#a9a9a6'), 0, -0.07, 0));

  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const g2 = tile.getContext('2d');
  g2.fillStyle = '#7f8791'; g2.fillRect(0, 0, 128, 128); g2.fillStyle = '#a4abb4'; g2.fillRect(2, 2, 124, 124);
  const tileTex = new THREE.CanvasTexture(tile);
  tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.repeat.set(8, 11); tileTex.colorSpace = THREE.SRGBColorSpace; tileTex.anisotropy = 4;
  const floor = box(W - 2 * T, 0.03, D - 2 * T, std('#ffffff', { map: tileTex, roughness: 0.25 }), 0, 0.03, 0);
  root.add(floor);

  /* Walls: [u0, u1, v0, v1] openings, u running left to right seen from outside */
  const q = Math.PI / 2;
  const main = [
    { at: [-W / 2, 0, D / 2 - T / 2], rot: 0, L: W, h: H, rise: RISE, holes: [[2.15, 3.25, 0, 2.15], [0.55, 1.6, 0.85, 2.15], [3.8, 4.85, 0.85, 2.15], [2.25, 3.15, 3.1, 4]] },
    { at: [W / 2 - T / 2, 0, D / 2 - T], rot: q, L: D - 2 * T, h: H, holes: [[0.55, 1.65, 0.85, 2.15], [3.6, 5, 0.85, 2.15]] },
    { at: [W / 2, 0, -D / 2 + T / 2], rot: 2 * q, L: W, h: H, rise: RISE, holes: [[1.9, 3.5, 0.85, 2.15]] },
    { at: [-W / 2 + T / 2, 0, -D / 2 + T], rot: -q, L: D - 2 * T, h: H, holes: [[0.9, 2.1, 0.85, 2.15], [4.2, 5.4, 0.85, 2.15]] },
  ];
  const EW = EX.x1 - EX.x0, ED = EX.z1 - EX.z0;
  const ext = [
    { at: [EX.x0 + 0.04, 0, EX.z1 - T / 2], rot: 0, L: EW - 0.04, h: EX.h, holes: [[0.4, 3.2, 0, 2]] },
    { at: [EX.x1 - T / 2, 0, EX.z1 - T], rot: q, L: ED - 2 * T, h: EX.h, holes: [[1.2, 2.8, 0.85, 1.95]] },
    { at: [EX.x1, 0, EX.z0 + T / 2], rot: 2 * q, L: EW - 0.04, h: EX.h },
  ];

  const brickTint = ['#a9573c', '#b5654a', '#98492f', '#bf7455', '#8d4a36'];
  const brickGeo = new THREE.BoxGeometry(1, COURSE - 0.02, T);
  const brickMat = std('#ffffff', { roughness: 0.95 });
  const mkBricks = (defs) => { const p = new Pieces(brickGeo, brickMat, brickList(defs, []), { tint: brickTint }); root.add(p.mesh); return p; };
  const bricks = mkBricks(main), extBricks = mkBricks(ext);

  const cOld = { value: new THREE.Color('#f3eee2') }, cNew = { value: new THREE.Color('#f3eee2') }, uSwap = { value: 0 };
  const uni = () => ({ uPlaster: { value: 0 }, uSkim: { value: 0 }, uPaint: { value: 0 }, uSwap, uOld: cOld, uNew: cNew });
  const uMain = uni(), uExt = uni(), lvMain = { value: 0 }, lvExt = { value: 0 };
  const coats = [];
  const windows = [], extWindows = [];
  const dress = (defs, coat, mortar, units, group) => {
    for (const [di, def] of defs.entries()) {
      const f = wallFrame(def);
      const core = new THREE.Mesh(slab(wallShape(def, { end: -0.02, hole: 0.015 }), T - 0.05), mortar);
      core.receiveShadow = true;
      const skin = new THREE.Mesh(slab(wallShape(def, { end: 0, hole: -0.025 }), T + 0.07), coat);
      skin.receiveShadow = true; coats.push(skin);
      f.add(core, skin);
      for (const [hi, [a, b, c, d]] of (def.holes || []).entries()) {
        const w = b - a, h = d - c, unit = new THREE.Group();
        unit.position.set((a + b) / 2, c, 0);
        const door = c === 0 && w < 1.5;
        const fr = 0.07;
        unit.add(box(w, fr, 0.12, alu, 0, h - fr / 2, 0), box(fr, h, 0.12, alu, -w / 2 + fr / 2, h / 2, 0), box(fr, h, 0.12, alu, w / 2 - fr / 2, h / 2, 0));
        if (door) {
          unit.add(box(w - 0.12, h - 0.08, 0.07, red, 0, h / 2 - 0.03, 0), box(0.04, 0.5, 0.06, alu, w / 2 - 0.2, h / 2, 0.07));
        } else {
          unit.add(box(w, fr, 0.12, alu, 0, fr / 2, 0));
          const n = Math.max(2, Math.round(w / 0.75));
          for (let i = 1; i < n; i++) unit.add(box(0.05, h, 0.09, alu, -w / 2 + (w * i) / n, h / 2, 0));
          const pane = box(w - 0.1, h - 0.1, 0.03, panes[group(di, hi)], 0, h / 2, 0); pane.castShadow = false;
          unit.add(pane);
          if (c > 0) unit.add(box(w + 0.16, 0.07, 0.2, white, 0, -0.05, 0.14));
        }
        f.add(unit); units.push(unit);
      }
      root.add(f);
    }
  };
  dress(main, coatMaterial(uMain), mortarMaterial(lvMain), windows, (di, hi) => (di === 0 && hi < 3 ? 0 : 1));
  dress(ext, coatMaterial(uExt), mortarMaterial(lvExt), extWindows, () => 2);

  // Inside dividing wall, visible when the roof sheets are off.
  const uIn = { ...uMain, uPaint: { value: 0 }, uSwap: { value: 0 } };
  const inner = new THREE.Mesh(slab(wallShape({ L: W - 2 * T, h: 2.6, holes: [[3, 3.95, 0, 2.05]] }, { end: 0, hole: 0 }), 0.14), coatMaterial({ ...uIn, uPaint: uMain.uSkim, uOld: { value: new THREE.Color('#e9e7e0') } }));
  inner.position.set(-W / 2 + T, 0, -0.4); inner.receiveShadow = true; root.add(inner);

  /* Ceiling boards */
  const boards = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 3; c++) {
    const m = box(1.6, 0.04, 1.05, white, -1.63 + c * 1.63, 0, -2.68 + r * 1.07);
    root.add(m); boards.push({ m, order: (r * 3 + c) / 18 });
  }

  /* Roof */
  const theta = Math.atan2(RISE, W / 2), slope = (W / 2 + 0.38) / Math.cos(theta), ridgeY = H + RISE + 0.1;
  const trusses = [];
  for (let i = 0; i < 8; i++) {
    const t = new THREE.Group();
    for (const s of [1, -1]) {
      const r = box(slope, 0.13, 0.07, timber, (s * slope * Math.cos(theta)) / 2, (-slope * Math.sin(theta)) / 2 - 0.03, 0);
      r.rotation.z = -s * theta; t.add(r);
      const web = box(1.35, 0.09, 0.06, timber, s * 0.75, -1.72, 0); web.rotation.z = s * 0.95; t.add(web);
    }
    t.add(box(W, 0.13, 0.07, timber, 0, -RISE - 0.02, 0), box(0.1, RISE, 0.06, timber, 0, -RISE / 2, 0));
    t.position.set(0, ridgeY, -D / 2 + T + 0.12 + (i * (D - 2 * T - 0.24)) / 7);
    root.add(t); trusses.push(t);
  }
  const N = 8, len = D + 0.7, sw = len / N, prof = new THREE.Shape(), ribs = 4, rw = sw / ribs;
  const topLine = [];
  for (let i = 0; i < ribs; i++) topLine.push([i * rw, 0], [i * rw + rw * 0.52, 0], [i * rw + rw * 0.62, 0.06], [i * rw + rw * 0.9, 0.06]);
  topLine.push([sw, 0]);
  topLine.forEach(([x, y], i) => (i ? prof.lineTo(x, y) : prof.moveTo(x, y)));
  [...topLine].reverse().forEach(([x, y]) => prof.lineTo(x, y - 0.02));
  const sheetGeo = new THREE.ExtrudeGeometry(prof, { depth: slope, bevelEnabled: false });
  sheetGeo.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)));
  const sheets = [], trims = [];
  for (const side of [0, 1]) {
    const turn = new THREE.Group(); turn.position.y = ridgeY + 0.07; turn.rotation.y = side * Math.PI;
    const tilt = new THREE.Group(); tilt.rotation.z = -theta; turn.add(tilt); root.add(turn);
    for (let i = 0; i < N; i++) {
      const m = new THREE.Mesh(sheetGeo, steel); m.castShadow = m.receiveShadow = true;
      m.position.z = len / 2 - i * sw; tilt.add(m);
      sheets.push({ m, order: ((side ? N - 1 - i : i) + side * 0.5) / N });
    }
    for (const z of [len / 2, -len / 2]) { const b = box(slope, 0.24, 0.05, white, slope / 2, -0.09, z); tilt.add(b); trims.push(b); }
    const gut = box(0.13, 0.13, len, white, slope + 0.05, -0.04, 0); tilt.add(gut); trims.push(gut);
  }
  const cap = box(0.34, 0.07, len, steel, 0, ridgeY + 0.13, 0); root.add(cap); trims.push(cap);
  const chimney = new THREE.Group();
  chimney.add(box(0.7, 1.7, 0.7, std('#a9573c'), 0, 0, 0), box(0.84, 0.12, 0.84, white, 0, 0.88, 0));
  chimney.position.set(-1.35, 4.85, -1.4); root.add(chimney);

  /* Extension roof, deck and slab */
  const exSlab = box(EW + 0.1, 0.16, ED + 0.3, std('#a9a9a6'), EX.x0 + EW / 2, -0.07, (EX.z0 + EX.z1) / 2);
  const exFloor = box(EW - T, 0.03, ED - T, std('#d9d5cb'), EX.x0 + EW / 2, 0.03, (EX.z0 + EX.z1) / 2);
  const exRoof = new THREE.Group();
  const fascia = new THREE.Mesh(new RoundedBoxGeometry(EW + 0.42, 0.24, ED + 0.95, 2, 0.03), white);
  fascia.castShadow = fascia.receiveShadow = true;
  exRoof.add(fascia, box(EW + 0.2, 0.05, ED + 0.7, steel, 0, 0.13, 0));
  exRoof.position.set(EX.x0 + EW / 2 + 0.24, 0, (EX.z0 + EX.z1) / 2 + 0.25);
  const deck = new THREE.Group();
  for (let i = 0; i < 12; i++) deck.add(box(EW - 0.1, 0.1, 0.155, timber, EX.x0 + EW / 2 + 0.1, -0.04, EX.z1 + 0.26 + i * 0.17));
  root.add(exSlab, exFloor, exRoof, deck);

  /* Paving, in 90-degree herringbone */
  const cell = 0.27, pv = [], nx = 32, nz = 13, px = -2.75, pz = 4.05;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const k = (((i - j) % 4) + 4) % 4;
    const flat = k === 0 && i + 1 < nx, up = k === 3 && j + 1 < nz;
    if (!flat && !up) continue;
    pv.push({
      pos: new THREE.Vector3(px + (i + (flat ? 1 : 0.5)) * cell, -0.1, pz + (j + (up ? 1 : 0.5)) * cell),
      quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), flat ? 0 : q), len: 1,
      order: ((i / nx) * 0.75 + (j / nz) * 0.25) * 0.96 + rnd() * 0.04,
    });
  }
  const pavers = new Pieces(new THREE.BoxGeometry(cell * 2 - 0.025, 0.1, cell - 0.025), std('#ffffff'), pv,
    { drop: 0.9, tint: ['#9a9da3', '#83878f', '#b0aeaa', '#747982'] });
  root.add(pavers.mesh);
  const kerbs = new THREE.Group(), kx = px + (nx * cell) / 2, kz = pz + (nz * cell) / 2, kmat = std('#d6d6d2');
  kerbs.add(box(nx * cell + 0.24, 0.16, 0.12, kmat, kx, -0.09, pz + nz * cell + 0.07), box(0.12, 0.16, nz * cell, kmat, px - 0.07, -0.09, kz), box(0.12, 0.16, nz * cell, kmat, px + nx * cell + 0.07, -0.09, kz));
  const bed = box(nx * cell, 0.06, nz * cell, std('#75777b'), kx, -0.13, kz);
  root.add(kerbs, bed);

  /* Garden */
  const plants = [];
  const leaf = [std('#5d7d46', { flatShading: true }), std('#6f9152', { flatShading: true }), std('#7f9f86', { flatShading: true })];
  const tree = (x, z, s) => {
    const g = new THREE.Group(), trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 1.5, 7), std('#7a5a41'));
    trunk.position.y = 0.7; trunk.castShadow = true; g.add(trunk);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + rnd() * 0.28, 1), leaf[i % 2]);
      m.position.set((rnd() - 0.5) * 1.2, 1.7 + rnd() * 0.95, (rnd() - 0.5) * 1.2); m.castShadow = m.receiveShadow = true; g.add(m);
    }
    g.position.set(x, -0.15, z); g.userData.s = s; root.add(g); plants.push(g);
  };
  const aloe = (x, z, s) => {
    const g = new THREE.Group(), geo = new THREE.ConeGeometry(0.07, 0.75, 5).translate(0, 0.37, 0);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(geo, leaf[2]); m.rotation.set(0.35 + (i % 3) * 0.35, i * 2.4, 0, 'YXZ'); m.castShadow = true; g.add(m);
    }
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.5, 6), red); spike.position.y = 0.95; g.add(spike);
    g.position.set(x, -0.14, z); g.userData.s = s; root.add(g); plants.push(g);
  };
  tree(-4.4, -2.6, 1.35); tree(7.5, -3.9, 1.1); tree(-4.1, 4.6, 0.7);
  aloe(-3.6, 1.2, 1); aloe(-3.75, 2.6, 0.75); aloe(-1.9, 3.8, 0); aloe(7.3, 1.2, 1.05); aloe(7.5, 2.9, 0.8);

  /* Scaffolding on the side the extension will later occupy */
  const scaf = new THREE.Group(), pole = std('#8c97a3', { metalness: 0.6, roughness: 0.4 });
  const lifts = [];
  for (let i = 0; i < 4; i++) for (const x of [3.05, 4.05]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.6, 8), pole); c.position.set(x, 1.65, -2.9 + i * 1.95); c.castShadow = true; scaf.add(c);
  }
  for (const y of [1.2, 2.5]) {
    const lift = new THREE.Group();
    for (const x of [3.05, 4.05]) lift.add(box(0.05, 0.05, 6.1, pole, x, 0, 0.02), box(0.05, 0.05, 6.1, pole, x, 0.75, 0.02));
    for (let i = 0; i < 3; i++) lift.add(box(0.29, 0.05, 5.9, timber, 3.23 + i * 0.32, 0.06, 0.02));
    lift.position.y = y; scaf.add(lift); lifts.push(lift);
  }
  root.add(scaf);

  /* Lights that come on at dusk */
  const lamps = [[0, 1.8, 1.4], [4.5, 1.6, -0.6], [0, 1.9, 4.4]].map(([x, y, z]) => {
    const l = new THREE.PointLight('#ffb765', 0, 9, 1.6); l.position.set(x, y, z); root.add(l); return l;
  });

  const place = (o, t, y, drop) => { const e = out(clamp(t)); o.visible = t > 0.001; o.position.y = y + (1 - e) * drop; };
  const pop = (o, t, s = 1) => { const e = smooth(clamp(t)); o.visible = e * s > 0.001; o.scale.setScalar(Math.max(e * s, 0.001)); };

  return {
    root,
    swap(color, t) { if (color) { cNew.value.set(color); } uSwap.value = t; if (t >= 1) { cOld.value.copy(cNew.value); uSwap.value = 0; } },
    apply(s) {
      bricks.set(s.walls); lvMain.value = Math.max(0, s.walls * 1.1 - 0.06) * (H + RISE) - 0.02;
      uMain.uPlaster.value = s.plaster; uMain.uSkim.value = s.skim; uMain.uPaint.value = s.paint;
      windows.forEach((w, i) => { const t = smooth(span(s.plaster, 0.45 + i * 0.03, 0.75 + i * 0.03)); w.visible = t > 0; w.scale.set(1, Math.max(t, 0.001), 1); });
      inner.visible = s.plaster > 0;
      trusses.forEach((t, i) => place(t, span(s.roof, i * 0.035, i * 0.035 + 0.15), ridgeY, 3));
      sheets.forEach(({ m, order }) => {
        const t = span(s.roof, 0.42 + order * 0.36, 0.56 + order * 0.36), e = out(t);
        m.visible = t > 0; m.position.x = (1 - e) * -1.5; m.position.y = (1 - e) * 3;
      });
      trims.forEach((m) => { const t = smooth(span(s.roof, 0.9, 1)); m.visible = t > 0; m.scale.z = m.scale.x = Math.max(t, 0.001); });
      place(chimney, span(s.roof, 0.85, 1), 4.85, 2);
      boards.forEach(({ m, order }) => place(m, span(s.ceil, order * 0.8, order * 0.8 + 0.2), 2.72, 2.4));
      pavers.set(s.pave); { const t = smooth(span(s.pave, 0, 0.18)); bed.visible = t > 0; bed.scale.x = Math.max(t, 0.001); bed.position.x = px + (nx * cell * t) / 2; } pop(kerbs, span(s.pave, 0.6, 0.9)); kerbs.scale.x = kerbs.scale.z = 1;
      ground.color.lerpColors(sand, lawn, smooth(span(s.pave, 0.35, 1)));
      plants.forEach((p, i) => pop(p, span(s.pave, 0.45 + i * 0.04, 0.72 + i * 0.04), p.userData.s));
      scaf.visible = s.scaf > 0.01; scaf.scale.y = Math.max(s.scaf, 0.01);
      const e = s.ext;
      place(exSlab, span(e, 0, 0.1), -0.07, -0.3); exFloor.visible = e > 0.1;
      const b = span(e, 0.06, 0.5); extBricks.set(b); lvExt.value = Math.max(0, b * 1.1 - 0.06) * EX.h - 0.02;
      uExt.uPlaster.value = span(e, 0.45, 0.68) * 0.5; uExt.uSkim.value = span(e, 0.6, 0.8); uExt.uPaint.value = span(e, 0.64, 0.92);
      place(exRoof, span(e, 0.6, 0.8), EX.h + 0.12, 3);
      extWindows.forEach((w) => { const t = smooth(span(e, 0.76, 0.94)); w.visible = t > 0; w.scale.set(1, Math.max(t, 0.001), 1); });
      deck.children.forEach((m, i) => place(m, span(e, 0.8 + i * 0.01, 0.89 + i * 0.01), -0.04, 0.8));
      const [front, upper, side, porch] = s.lights ?? [1, 1, 1, 1];
      [front, upper, side].forEach((v, i) => { panes[i].emissiveIntensity = s.dusk * 1.15 * v; });
      const li = s.dusk * 14;
      lamps[0].intensity = li * front; lamps[1].intensity = li * side; lamps[2].intensity = li * 0.6 * porch;
    },
  };
}
