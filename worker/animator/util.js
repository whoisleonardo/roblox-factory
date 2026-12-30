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
  const g = new THREE.BoxGeometry(w, h, d, s * 2, s * 2, s * 2), p = g.attributes.position, nn = g.attributes.normal;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const snap = (a, half) => { // concentra a malha nos cantos
    const u = a / half, k = Math.round((u + 1) * s); const i = Math.min(k, 2 * s - k);
    const e = i >= s ? 0 : half - r + r * Math.cos((i / s) * Math.PI / 2 + 0) * 1; return i >= s ? 0 : Math.sign(u) * (i === 0 ? half : e);
  };
  for (let i = 0; i < p.count; i++) {
    v.set(snap(p.getX(i), w / 2), snap(p.getY(i), h / 2), snap(p.getZ(i), d / 2));
    c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r));
    n.copy(v).sub(c);
    if (n.lengthSq() > 1e-9) { n.normalize(); v.copy(c).addScaledVector(n, r); nn.setXYZ(i, n.x, n.y, n.z); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
export function shade(hex, k) { const c = new THREE.Color(hex), h = {}; c.getHSL(h); return '#' + c.setHSL(h.h, h.s, clamp(h.l * k, 0, 1)).getHexString(); }
