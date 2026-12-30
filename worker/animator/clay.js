// Peças de massinha: tudo redondo, liso e um pouco brilhante.
import * as THREE from './vendor/three.module.js';
import { mesh, mat, glow, shade, clamp } from './util.js';

export const SKIN = { light: '#f0b98f', tan: '#cf8a55', brown: '#9a5a34', dark: '#5f3722', pale: '#f4d2bd' };
export const COLOR = {
  black: '#2a2733', white: '#f1eee9', gray: '#8f93a3', silver: '#c9cede', red: '#d8333f', blue: '#2f6fe0', navy: '#27408c', green: '#2f9e5c',
  yellow: '#f7c531', orange: '#ef7a26', purple: '#7b45cc', pink: '#f0648f', brown: '#7a4a2a', blonde: '#eebd4e', gold: '#e8ad2c', teal: '#17a08c', ginger: '#b5481f',
};
export const HAIRC = { ...COLOR, black: '#231b1d', brown: '#4d2c1c', ginger: '#a8431c', white: '#efeae4' };
export const color = (n, d) => COLOR[n] || d;
export const R = { x: 1.32, y: 1.2, z: 1.2 };            // raios da cabeça
export const clay = (c, o = {}) => mat(c, { roughness: .52, ...o });
export const ell = (w, h, d, q = 18) => new THREE.SphereGeometry(.5, q, Math.ceil(q * .75)).scale(w, h, d);
export const cap = (r, len, q = 14) => new THREE.CapsuleGeometry(r, len, 5, q);
export const ring = (r, t, q = 26) => new THREE.TorusGeometry(r, t, 9, q);
// cone de ponta redonda
export const drop = (r, h, q = 12) => new THREE.LatheGeometry([[0, 0], [r * .45, .015 * h], [r * .8, .06 * h], [r, h * .18], [r * .86, h * .35], [r * .55, h * .68], [r * .26, h * .93], [0, h]].map(p => new THREE.Vector2(...p)), q).translate(0, -h / 2, 0);
export const tear = (r, h) => new THREE.LatheGeometry([...Array(15)].map((_, i) => { const u = i / 14; return new THREE.Vector2(i === 14 ? 0 : r * 1.35 * Math.pow(Math.sin(Math.PI * u), .8) * Math.pow(1 - u, .45), u * h); }), 14).translate(0, -h / 2, 0);
export function tube(pts, r, q = 10) {
  const g = new THREE.Group(), c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  return { geo: new THREE.TubeGeometry(c, 14, r, q), a: pts[0], b: pts[pts.length - 1], r, g };
}
export function rope(parent, pts, r, m) { // tubo com pontas arredondadas
  const t = tube(pts, r); mesh(t.geo, m, 0, 0, 0, parent); for (const p of [t.a, t.b]) mesh(new THREE.SphereGeometry(r, 10, 8), m, ...p, parent);
}
// ponto na superfície da cabeça: az = lado, el = altura, k = afastamento
export const onHead = (az, el, k = 1) => [Math.sin(az) * Math.cos(el) * R.x * k, Math.sin(el) * R.y * k, Math.cos(az) * Math.cos(el) * R.z * k];

const pole = (r, ang, q = 28) => new THREE.SphereGeometry(r, q, 10, 0, 6.2832, 0, ang).rotateX(Math.PI / 2);
export class Eye {
  constructor(parent, [x, y, z], r, s, o) {
    const live = m => { m.userData.live = true; return m; }, q = o.lite ? 14 : 30;
    this.s = s; this.r = r; const g = this.g = new THREE.Group(); g.position.set(x, y, z); g.scale.set(1, 1.04, .66); g.rotation.y = s * (o.yaw ?? .3); parent.add(g);
    live(mesh(new THREE.SphereGeometry(r, q, q * .7 | 0), new THREE.MeshStandardMaterial({ color: o.white || '#ffffff', roughness: .12 }), 0, 0, 0, g));
    const i = this.iris = new THREE.Group(); g.add(i);
    const ic = o.glow ? glow(o.iris, 2.2) : new THREE.MeshStandardMaterial({ color: o.iris, roughness: .15 });
    live(mesh(pole(r * 1.012, .66, q), new THREE.MeshStandardMaterial({ color: shade(o.iris, .45), roughness: .15 }), 0, 0, 0, i, false));
    live(mesh(pole(r * 1.018, .58, q), ic, 0, 0, 0, i, false));
    if (o.slit) { const p = live(mesh(pole(r * 1.028, .5, q), new THREE.MeshStandardMaterial({ color: '#0b0a10', roughness: .1 }), 0, 0, 0, i, false)); p.scale.x = .3; }
    else live(mesh(pole(r * 1.026, .37, q), new THREE.MeshStandardMaterial({ color: '#0b0a10', roughness: .1 }), 0, 0, 0, i, false));
    this.dot = live(mesh(pole(r * 1.036, .13, 14), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 0, 0, 0, i, false)); this.dot.rotation.set(-.3, .26, 0);
    // pálpebras: duas cascas que giram sobre o globo
    const half = up => { const h = new THREE.SphereGeometry(r * 1.055, q, 9, 0, 6.2832, up ? 0 : Math.PI / 2, Math.PI / 2); return h; };
    this.tilt = new THREE.Group(); g.add(this.tilt);
    this.up = new THREE.Group(); this.low = new THREE.Group(); this.tilt.add(this.up, this.low);
    const lid = new THREE.MeshStandardMaterial({ color: o.lid, roughness: .52, side: 2 }), line = new THREE.MeshStandardMaterial({ color: '#1a1015', roughness: .6 });
    live(mesh(half(true), lid, 0, 0, 0, this.up)); live(mesh(half(false), lid, 0, 0, 0, this.low));
    live(mesh(new THREE.TorusGeometry(r * 1.06, r * .034, 6, q, Math.PI).rotateX(Math.PI / 2), line, 0, 0, 0, this.up, false));
    if (o.lash) for (let k = 0; k < 3; k++) { const a = .62 + k * .3, c = live(mesh(drop(.045, .34, 6), line, s * Math.sin(a) * r * 1.13, .05 + k * .015, Math.cos(a) * r * 1.13, this.up, false)); c.rotation.z = -s * (1.25 - k * .22); c.rotation.x = .5; }
    this.set(-.62, .95, 0);
  }
  set(up, low, tilt) { this.up.rotation.x = up; this.low.rotation.x = low; this.tilt.rotation.z = this.s * tilt; }
  look(yaw, pitch, k = 1) { this.iris.rotation.set(-pitch, yaw - this.g.rotation.y * .8, 0); this.iris.children.forEach(c => { c.scale.z = 1; }); this.iris.scale.set(1, 1, 1); this.pup = k; }
}

export function brow(parent, s, m, thick = .075) {
  const g = new THREE.Group(); parent.add(g); rope(g, [[-.33, -.03, -.05], [-.1, .06, .05], [.12, .06, .05], [.33, -.05, -.05]], thick, m); g.children.forEach(c => { c.userData.live = true; }); g.rotation.y = s * .34; return g;
}

export function hand(parent, m, s, lite) {
  mesh(ell(.46, .42, .36, lite ? 10 : 16), m, 0, -.12, 0, parent);
  const n = lite ? 3 : 4;
  for (let i = 0; i < n; i++) { const u = (i / (n - 1) - .5) * 2, f = mesh(cap(lite ? .1 : .083, .12, lite ? 7 : 10), m, u * .165, -.33 + Math.abs(u) * .035, .02, parent); f.rotation.z = u * .2; f.rotation.x = -.18; }
  const t = mesh(cap(.085, .1, lite ? 7 : 10), m, -s * .24, -.14, .1, parent); t.rotation.z = -s * .75;
}

export function shoe(parent, c, sole, y, boot, lite) {
  const m = clay(c, { roughness: .4 }), q = lite ? 12 : 20;
  mesh(ell(.7, .5, .72, q), m, 0, y + .06, .02, parent); mesh(ell(.76, .42, .78, q), m, 0, y - .02, .34, parent);
  mesh(ell(.82, .2, 1.24, q), clay(sole), 0, y - .17, .19, parent);
  if (boot) mesh(cap(.32, .2, 12), m, 0, y + .28, -.04, parent);
  else if (!lite) for (let i = 0; i < 3; i++) { const l = mesh(cap(.035, .24, 7), clay('#f5f1ea'), 0, y + .235 - i * .055, .16 + i * .13, parent); l.rotation.z = Math.PI / 2; l.rotation.y = (i % 2 ? .22 : -.22); }
}

// ------------------------------------------------------------------ cabelo
export function hair(H, a, r, o) {
  const st = a.hairStyle || (a.gender === 'female' ? 'long' : 'short'); if (st === 'bald' || o.none) return {};
  const lite = o.lite, base = HAIRC[a.hairColor] || HAIRC.brown, m = clay(base, { roughness: .72 }), tip = a.hairTips ? clay(HAIRC[a.hairTips] || '#fff', { roughness: .72 }) : null, q = lite ? 7 : 12;
  const long = st === 'long' || (a.hairLong && ['curly', 'spiky', 'short'].includes(st)), fem = a.gender === 'female';
  const shell = mesh(new THREE.SphereGeometry(1, lite ? 18 : 34, lite ? 9 : 16, 0, 6.2832, 0, 1.3), m, 0, 0, 0, H); shell.scale.set(R.x * 1.035, R.y * 1.04, R.z * 1.045); shell.rotation.x = -.55;
  const back = mesh(ell(2.62, 1.9, 1.5, lite ? 14 : 24), m, 0, .02, -.5, H);
  const ball = (p, k, mm = m) => mesh(new THREE.SphereGeometry(k, q, q - 3), mm, ...p, H);
  // direção espalhada por igual na parte de cima da cabeça, sem invadir a testa
  const top = o.hat ? .5 : 2; const spread = (n, low, front) => { const out = []; for (let i = 0; i < n * 2.4 && out.length < n; i++) { const y = 1 - (i + .5) / (n * 1.55) * (1 - low), an = i * 2.39996, w = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.sin(an) * w, z = Math.cos(an) * w; if (y < low) break; if (y > top || z > .18 && y < front) continue; out.push([x, y, z]); } return out; };
  const at = ([x, y, z], k) => [x * R.x * k, y * R.y * k, z * R.z * k];
  if (st === 'curly') {
    for (const d of spread(lite ? 34 : 104, -.25, .62)) { const k = (lite ? .27 : .19) + r() * .07; ball(at(d, 1.06 + r() * .07), k); if (!lite && r() < .5) { ball(at([d[0] + (r() - .5) * .16, d[1] + .1, d[2]], 1.2 + r() * .06), k * .86); if (r() < .4) ball(at([d[0] + (r() - .5) * .3, d[1] + .16, d[2]], 1.32 + r() * .05), k * .74, tip || m); } }
    if (a.hairLong) for (let i = 0; i < (lite ? 12 : 44); i++) { const an = 1.15 + r() * 3.98, y = .2 - r() * 1.75; ball([Math.sin(an) * (R.x + .12), y, Math.cos(an) * (R.z + .05)], .22 + r() * .09, tip && y < -.9 ? tip : m); }
  } else if (st === 'spiky') {
    for (const d of spread(lite ? 16 : 44, -.45, .58)) { const n = lite ? 3 : 5, lean = [(r() - .5) * .5 + d[0] * .25, .35 + r() * .25, (r() - .5) * .4 + d[2] * .25]; for (let k = 0; k < n; k++) { const f = k / n; ball(at(d, 1.02).map((v, i) => v + lean[i] * f * 1.25), .25 - f * .13, tip && k >= n - 2 ? tip : m); } }
  } else { // cabelo liso: gomos grossos penteados para o lado
    const sd = r() < .5 ? 1 : -1, n = lite ? 5 : 8;
    for (let i = 0; i < n; i++) { const az = -.98 + i / (n - 1) * 1.96, el = .78 - Math.abs(az) * .16, p = onHead(az, el, 1.045), c = mesh(ell(.62, .36, .4, lite ? 8 : 14), tip && !long && i % 2 ? tip : m, ...p, H); c.rotation.set(-.35, az, sd * -.42 - az * .3); }
    if (!lite) for (const d of spread(15, .52, .66)) { const c = mesh(ell(.78, .4, .66, 12), m, ...at(d, 1.02), H); c.lookAt(H.localToWorld(new THREE.Vector3(...at(d, 3)))); c.rotation.z += sd * .5; }
    if (!long && st === 'short') for (const s of [-1, 1]) mesh(ell(.34, .7, .62, 10), m, s * 1.27, .22, -.12, H);
  }
  if (long && st !== 'curly') {
    const n = lite ? 7 : 13; for (let i = 0; i < n; i++) { const an = 1.28 + i / (n - 1) * 3.72, x = Math.sin(an) * 1.24, z = Math.cos(an) * 1.02 - .1, len = fem ? 1.75 + r() * .25 : 1.1 + r() * .2; const c = mesh(cap(.25, len, lite ? 7 : 11), m, x, .15 - len / 2, z, H); c.rotation.z = x * .06; if (tip) mesh(cap(.265, len * .3, lite ? 7 : 11), tip, x * 1.03, .15 - len * .98, z, H); }
    if (fem) for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) mesh(ell(.52, .62, .6, 12), m, s * (1.12 + i * .07), .72 - i * .3, .5 - i * .03, H); const c = mesh(cap(.24, 1.2, 11), m, s * 1.32, -.6, .42, H); c.rotation.z = s * .05; if (tip) mesh(cap(.255, .42, 11), tip, s * 1.33, -1.12, .42, H); }
  }
  const res = {}, tie = clay(color(a.outfit === 'red' ? 'gold' : 'red'));
  if (st === 'braid') for (const s of fem && !lite ? [1, -1] : [1]) for (let i = 0; i < 9; i++) { const u = i / 8, w = .5 - u * .16, c = mesh(ell(w, .3, w * .9, lite ? 8 : 14), i > 5 && tip ? tip : m, s * (1.3 + Math.sin(u * 3) * .06), .12 - i * .235, .3 + Math.min(1, u * 1.6) * .32, H); c.rotation.z = s * (i % 2 ? .2 : -.2); if (i === 8) mesh(ell(.32, .16, .3, 10), tie, s * 1.3, -1.9, .62, H); }
  if (st === 'bun') { mesh(ell(1, .92, .95, 18), m, 0, 1.36, -.35, H); const t = mesh(ring(.36, .085), tie, 0, 1.02, -.3, H); t.rotation.x = Math.PI / 2 - .3; }
  if (st === 'ponytail') { const T = res.tail = new THREE.Group(); T.position.set(0, .72, -1.12); H.add(T); mesh(ring(.27, .09), tie, 0, 0, -.06, T); for (let i = 0; i < 7; i++) { const u = i / 6, w = (.52 + Math.sin(u * 2.6) * .22) * (1 - u * .35); mesh(ell(w, .5, w, lite ? 8 : 14), tip && i > 3 ? tip : m, 0, -.02 - i * .27, -.24 - Math.sin(u * 2.4) * .26, T); } }
  return res;
}

// ------------------------------------------------------------------ corpo em ovo com a roupa pintada
const PROFILE = new THREE.SplineCurve([[.02, -.22], [.5, -.19], [.82, .04], [.95, .42], [.91, .8], [.77, 1.14], [.6, 1.42], [.5, 1.62], [.02, 1.74]].map(p => new THREE.Vector2(...p)));
export const torso = q => new THREE.LatheGeometry(PROFILE.getSpacedPoints(q > 20 ? 22 : 12), q).rotateY(Math.PI);
export function outfit(wear, top, two, trim, seed) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), X = 512, dk = shade(top, .72), lt = shade(top, 1.28);
  g.fillStyle = top; g.fillRect(0, 0, 1024, 512); g.lineCap = g.lineJoin = 'round';
  const seam = (pts, col = dk, w = 6) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(X + x, y) : g.moveTo(X + x, y)); g.stroke(); };
  const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(X + x, y)); g.fill(); };
  const dot = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(X + x, y, r, 0, 7); g.fill(); };
  if (wear === 'suit' || wear === 'jacket') {
    const sh = two || (wear === 'suit' ? '#f6f3ee' : '#f1ece2'), end = wear === 'suit' ? 285 : 470;
    poly([[-92, 60], [92, 60], [wear === 'suit' ? 0 : 58, end], [wear === 'suit' ? 0 : -58, end]], sh); poly([[-92, 60], [-150, 90], [-70, 190], [wear === 'suit' ? 0 : -50, end]], dk); poly([[92, 60], [150, 90], [70, 190], [wear === 'suit' ? 0 : 50, end]], dk);
    if (wear === 'suit') { seam([[0, 285], [0, 470]], shade(top, .55), 5); dot(14, 330, 9, shade(top, .4)); dot(14, 390, 9, shade(top, .4)); } else { seam([[-58, 180], [-58, 470]], '#c9ccd6', 7); seam([[58, 180], [58, 470]], '#c9ccd6', 7); }
    for (const s of [-1, 1]) seam([[s * 100, 350], [s * 190, 335]], shade(top, .6), 8);
  } else if (wear === 'uniform') {
    seam([[0, 60], [0, 470]], trim, 12); for (const s of [-1, 1]) { seam([[s * 70, 80], [s * 105, 260], [s * 80, 450]], trim, 6); for (let i = 0; i < 4; i++) dot(s * 38, 150 + i * 62, 10, trim); }
  } else if (wear === 'armor') {
    g.fillStyle = lt; g.beginPath(); g.ellipse(X, 215, 205, 135, 0, 0, 7); g.fill(); seam([[0, 90], [0, 345]], dk, 9); seam([[-205, 215], [-120, 335], [0, 352], [120, 335], [205, 215]], trim, 12); for (let i = 0; i < 3; i++) seam([[-230, 395 + i * 30], [230, 395 + i * 30]], dk, 7); for (const s of [-1, 1]) dot(s * 150, 150, 11, trim);
  } else if (wear === 'dress') { poly([[-80, 60], [80, 60], [0, 165]], lt); seam([[-300, 330], [300, 330]], trim, 22); dot(0, 330, 20, shade(trim, 1.2)); }
  else if (wear === 'robe') { poly([[-34, 60], [34, 60], [34, 512], [-34, 512]], two || dk); seam([[-34, 60], [-34, 512]], trim, 7); seam([[34, 60], [34, 512]], trim, 7); seam([[-512, 372], [512, 372]], trim, 20); }
  else if (seed % 3 === 0) { g.fillStyle = two || lt; for (const y of [175, 260, 345]) g.fillRect(0, y, 1024, 34); }
  else if (seed % 3 === 1) { // estampa de estrela
    g.fillStyle = two || '#fff4dc'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 30 : 66; g.lineTo(X + Math.cos(a) * q, 230 + Math.sin(a) * q); } g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ------------------------------------------------------------------ boca, bochecha e sardas pintadas numa casca sobre o rosto
export function facePatch(H, evil) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const geo = new THREE.SphereGeometry(1, 36, 28, Math.PI / 2 - .95, 1.9, .95, 1.65); geo.scale(R.x * 1.006, R.y * 1.006, R.z * 1.006);
  const m = mesh(geo, new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .55, polygonOffset: true, polygonOffsetFactor: -2 }), 0, 0, 0, H, false); m.receiveShadow = true; m.userData.live = true;
  return { g: c.getContext('2d'), t };
}
export function paintMouth(g, emo, open, o) { // open: 0 fechada, 1 meio, 2 aberta
  g.clearRect(0, 0, 512, 512); g.lineCap = g.lineJoin = 'round'; const X = 256, Y = 330, ink = '#2a1116';
  if (!o.evil) for (const s of [-1, 1]) { const x = X + s * 178, k = g.createRadialGradient(x, 218, 4, x, 218, 46), a = o.female ? .62 : .3; k.addColorStop(0, `rgba(238,84,96,${a})`); k.addColorStop(.6, `rgba(238,84,96,${a * .6})`); k.addColorStop(1, 'rgba(238,84,96,0)'); g.fillStyle = k; g.beginPath(); g.ellipse(x, 218, 46, 34, 0, 0, 7); g.fill(); }
  if (o.freckles) { g.fillStyle = 'rgba(120,58,28,.62)'; for (const s of [-1, 1]) for (const [x, y] of [[112, 192], [140, 178], [168, 190], [124, 216], [154, 212]]) { g.beginPath(); g.ellipse(X + s * x, y, 5.5, 6.5, 0, 0, 7); g.fill(); } }
  const hole = (path, teeth, tongue) => { g.fillStyle = ink; g.fill(path); g.save(); g.clip(path); if (teeth) { g.fillStyle = '#fff8ee'; g.beginPath(); g.roundRect(X - 60, Y - 70, 120, teeth, 14); g.fill(); } if (tongue) { g.fillStyle = '#d8384a'; g.beginPath(); g.ellipse(X, Y + tongue, 44, 34, 0, 0, 7); g.fill(); } g.restore(); g.strokeStyle = shade(o.skin, .5); g.lineWidth = 5; g.stroke(path); };
  const line = (pts, w = 10) => { g.strokeStyle = ink; g.lineWidth = w; g.beginPath(); g.moveTo(...pts[0]); g.quadraticCurveTo(...pts[1], ...pts[2]); g.stroke(); };
  const P = new Path2D();
  if (open) {
    const big = open === 2;
    if (emo === 'happy' || emo === 'smirk') { const h = big ? 104 : 62; P.moveTo(X - 74, Y - 32); P.quadraticCurveTo(X, Y - 14, X + 74, Y - 32); P.bezierCurveTo(X + 62, Y + h * .7, X - 62, Y + h * .7, X - 74, Y - 32); P.closePath(); hole(P, 56, big ? 52 : 34); }
    else if (emo === 'angry' || emo === 'determined') { const h = big ? 44 : 26; P.moveTo(X - 62, Y + h); P.bezierCurveTo(X - 58, Y - h * 1.7, X + 58, Y - h * 1.7, X + 62, Y + h); P.quadraticCurveTo(X, Y + h * .35, X - 62, Y + h); P.closePath(); hole(P, big ? 52 : 46, big ? 40 : 0); }
    else if (emo === 'sad' || emo === 'scared') { P.ellipse(X, Y + 6, big ? 58 : 44, big ? 44 : 24, 0, 0, 7); hole(P, big ? 46 : 0, big ? 50 : 30); }
    else { P.ellipse(X, Y, big ? 42 : 34, big ? 54 : 30, 0, 0, 7); hole(P, 0, big ? 58 : 34); }
  } else if (emo === 'happy') line([[X - 78, Y - 26], [X, Y + 46], [X + 78, Y - 26]]);
  else if (emo === 'smirk') line([[X - 46, Y + 8], [X + 30, Y + 20], [X + 74, Y - 32]]);
  else if (emo === 'sad') line([[X - 56, Y + 26], [X, Y - 34], [X + 56, Y + 26]]);
  else if (emo === 'angry') line([[X - 58, Y + 20], [X, Y - 22], [X + 58, Y + 20]], 12);
  else if (emo === 'scared') { g.strokeStyle = ink; g.lineWidth = 10; g.beginPath(); for (let i = 0; i <= 8; i++) g.lineTo(X - 64 + i * 16, Y + (i % 2 ? -12 : 12)); g.stroke(); }
  else if (emo === 'shocked') { P.ellipse(X, Y, 24, 32, 0, 0, 7); hole(P, 0, 0); }
  else line([[X - 40, Y], [X, Y + 3], [X + 40, Y - 1]]);
}
