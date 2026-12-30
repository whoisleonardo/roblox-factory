import * as THREE from './vendor/three.module.js';
export const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, u) => a + (b - a) * u;
export const ease = u => u * u * (3 - 2 * u);
export const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .62, metalness: 0, ...o });
export const glow = (color, i = 1.6) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, roughness: .5 });
export function mesh(geo, m, x = 0, y = 0, z = 0, parent, shadow = true) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = shadow; parent?.add(o); return o;
}
// caixa com cantos arredondados
export function rbox(w, h, d, r = .12, s = 3) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  const g = new THREE.BoxGeometry(w, h, d, s * 2, s * 2, s * 2), p = g.attributes.position, nn = g.attributes.normal, uv = g.attributes.uv;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const snap = (a, half) => { // concentra a malha nos cantos
    const u = a / half, k = Math.round((u + 1) * s); const i = Math.min(k, 2 * s - k);
    const e = i >= s ? 0 : half - r + r * Math.cos((i / s) * Math.PI / 2 + 0) * 1; return i >= s ? 0 : Math.sign(u) * (i === 0 ? half : e);
  };
  for (let i = 0; i < p.count; i++) {
    v.set(snap(p.getX(i), w / 2), snap(p.getY(i), h / 2), snap(p.getZ(i), d / 2));
    const nx = nn.getX(i), ny = nn.getY(i), nz = nn.getZ(i), X = v.x / w, Y = v.y / h, Z = v.z / d; // textura sem distorcer nos cantos
    uv.setXY(i, .5 + (nx ? -nx * Z : nz ? nz * X : X), .5 + (ny ? -ny * Z : Y));
    c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r));
    n.copy(v).sub(c);
    if (n.lengthSq() > 1e-9) { n.normalize(); v.copy(c).addScaledVector(n, r); nn.setXYZ(i, n.x, n.y, n.z); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
export function shade(hex, k) { const c = new THREE.Color(hex), h = {}; c.getHSL(h); return '#' + c.setHSL(h.h, h.s, clamp(h.l * k, 0, 1)).getHexString(); }

// ------------------------------------------------------------------ texturas desenhadas em canvas
const cache = {};
export function paint(key, size, draw, rep = 1, srgb = true) {
  const id = key + rep;
  if (cache[id]) return cache[id];
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size, rng(hash(key)));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.userData.keep = true;                       // compartilhada entre cenas
  return cache[id] = t;
}
export const speckle = (g, s, r, n, a = .12, max = 3) => { for (let i = 0; i < n; i++) { g.fillStyle = r() < .5 ? `rgba(0,0,0,${a * r()})` : `rgba(255,255,255,${a * r()})`; const w = 1 + r() * max; g.fillRect(r() * s, r() * s, w, w); } };
const tone = (hex, k) => shade(hex, k);
export const TEX = {
  stone: (c, rep, n = 4) => paint('stone' + c + n, 512, (g, s, r) => { g.fillStyle = tone(c, .62); g.fillRect(0, 0, s, s); const h = s / n; for (let j = 0; j < n; j++) for (let i = -1; i < n; i++) { const w = h * 1, x = i * w + (j % 2) * w / 2; g.fillStyle = tone(c, .86 + r() * .28); g.beginPath(); g.roundRect(x + 4, j * h + 4, w - 8, h - 8, 12); g.fill(); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 14, j * h + 9); g.lineTo(x + w - 14, j * h + 9); g.stroke(); if (r() < .3) { g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 2; g.beginPath(); let px = x + r() * w, py = j * h + 10; g.moveTo(px, py); for (let k = 0; k < 4; k++) g.lineTo(px += (r() - .5) * 30, py += h * .18); g.stroke(); } } speckle(g, s, r, 2600); }, rep),
  cobble: (c, rep) => paint('cobble' + c, 512, (g, s, r) => { g.fillStyle = tone(c, .58); g.fillRect(0, 0, s, s); for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { g.fillStyle = tone(c, .82 + r() * .36); g.beginPath(); g.ellipse((i + .5 + (j % 2) * .5) * s / 9 % s, (j + .5) * s / 9, s / 21 + r() * 5, s / 23 + r() * 4, r(), 0, 7); g.fill(); } speckle(g, s, r, 2500); }, rep),
  wood: (c, rep, n = 5) => paint('wood' + c + n, 512, (g, s, r) => { const h = s / n; for (let j = 0; j < n; j++) { g.fillStyle = tone(c, .86 + r() * .26); g.fillRect(0, j * h, s, h); for (let k = 0; k < 9; k++) { g.strokeStyle = `rgba(40,18,5,${.07 + r() * .12})`; g.lineWidth = 1 + r() * 2; g.beginPath(); const y = j * h + r() * h; g.moveTo(0, y); g.bezierCurveTo(s * .3, y + (r() - .5) * 16, s * .6, y + (r() - .5) * 16, s, y); g.stroke(); } g.fillStyle = 'rgba(20,8,2,.55)'; g.fillRect(0, j * h, s, 4); const x = r() * s; g.fillRect(x, j * h, 4, h); for (const d of [-12, 14]) { g.beginPath(); g.arc(x + d, j * h + h / 2, 3, 0, 7); g.fill(); } } }, rep),
  grass: (c, rep) => paint('grass' + c, 512, (g, s, r) => { g.fillStyle = c; g.fillRect(0, 0, s, s); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${r() < .5 ? '255,255,150' : '0,40,20'},${.05 + r() * .07})`; g.beginPath(); g.ellipse(r() * s, r() * s, 30 + r() * 70, 20 + r() * 50, r() * 3, 0, 7); g.fill(); } for (let i = 0; i < 4200; i++) { const x = r() * s, y = r() * s; g.strokeStyle = tone(c, .7 + r() * .75); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 7, y - 5 - r() * 9); g.stroke(); } }, rep),
  dirt: (c, rep) => paint('dirt' + c, 512, (g, s, r) => { g.fillStyle = c; g.fillRect(0, 0, s, s); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${r() < .5 ? '255,240,210' : '30,15,5'},${.04 + r() * .08})`; g.beginPath(); g.ellipse(r() * s, r() * s, 20 + r() * 60, 10 + r() * 30, r() * 3, 0, 7); g.fill(); } speckle(g, s, r, 7000, .2, 4); for (let i = 0; i < 70; i++) { g.fillStyle = tone(c, .7 + r() * .7); g.beginPath(); g.ellipse(r() * s, r() * s, 3 + r() * 6, 2 + r() * 4, r() * 3, 0, 7); g.fill(); } }, rep),
  roof: (c, rep) => paint('roof' + c, 256, (g, s, r) => { g.fillStyle = tone(c, .6); g.fillRect(0, 0, s, s); for (let j = 0; j < 9; j++) for (let i = -1; i < 8; i++) { g.fillStyle = tone(c, .85 + r() * .35); g.beginPath(); g.roundRect(i * 36 + (j % 2) * 18, j * 30 - 6, 33, 34, 9); g.fill(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.stroke(); } }, rep),
  plaster: (c, rep) => paint('plaster' + c, 256, (g, s, r) => { g.fillStyle = c; g.fillRect(0, 0, s, s); speckle(g, s, r, 2600, .1, 5); for (let i = 0; i < 5; i++) { const x = r() * s, y = r() * s; g.fillStyle = 'rgba(120,60,40,.28)'; for (let k = 0; k < 3; k++) g.fillRect(x + (k % 2) * 12, y + k * 9, 20, 7); } }, rep),
};
export const texMat = (t, o = {}) => new THREE.MeshStandardMaterial({ map: t, roughness: .82, ...(globalThis.HIGH ? { bumpMap: t, bumpScale: 1.1 } : {}), ...o });

// ------------------------------------------------------------------ junta malhas paradas para desenhar rápido
const M4 = THREE.Matrix4;
export function bake(root, pivots = []) {
  root.updateMatrixWorld(true);
  const set = new Set([root, ...pivots]), buckets = new Map(), gone = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.live) return;
    const m = o.material;
    if (Array.isArray(m) || m.transparent || !m.isMeshStandardMaterial) return;
    let p = o.parent; while (p && !set.has(p)) { if (p.userData.live) return; p = p.parent; }
    if (!p) return;
    const lit = m.emissive && m.emissive.getHex() !== 0;
    const key = [p.uuid, m.map?.uuid || '', lit ? m.uuid : '', m.flatShading, m.side, (m.roughness * 4 | 0), (m.metalness * 4 | 0), o.castShadow].join();
    if (!buckets.has(key)) buckets.set(key, { p, m, list: [], shadow: o.castShadow });
    buckets.get(key).list.push(o); gone.push(o);
  });
  const c = new THREE.Color(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const { p, m, list, shadow } of buckets.values()) {
    const inv = new M4().copy(p.matrixWorld).invert(), parts = list.map(o => ({ g: o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, x: new M4().multiplyMatrices(inv, o.matrixWorld), c: o.material.color }));
    const n = parts.reduce((s, q) => s + q.g.attributes.position.count, 0);
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), U = new Float32Array(n * 2); let i = 0;
    for (const { g, x, c: col } of parts) {
      const a = g.attributes; nm.getNormalMatrix(x);
      for (let k = 0; k < a.position.count; k++, i++) {
        v.fromBufferAttribute(a.position, k).applyMatrix4(x); P.set([v.x, v.y, v.z], i * 3);
        if (a.normal) { v.fromBufferAttribute(a.normal, k).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3); }
        C.set([col.r, col.g, col.b], i * 3); if (a.uv) U.set([a.uv.getX(k), a.uv.getY(k)], i * 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    const k = m.clone(); k.color.set('#ffffff'); k.vertexColors = true;
    const o = new THREE.Mesh(g, k); o.castShadow = shadow; o.receiveShadow = true; p.add(o);
  }
  gone.forEach(o => { o.removeFromParent(); o.geometry.dispose(); });
  return root;
}
