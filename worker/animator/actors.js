import * as THREE from './vendor/three.module.js';
import { mesh, mat, glow, rbox, shade, hash, rng, clamp, lerp, ease, bake } from './util.js';

const SKIN = { light: '#f3c9a5', tan: '#d99f72', brown: '#a56b43', dark: '#6b4229', pale: '#f5dccb' };
const COLOR = {
  black: '#2e2e3c', white: '#eeeef2', gray: '#8a90a0', silver: '#cfd5e2', red: '#d42f37', blue: '#2b62d9', navy: '#1d2f6b', green: '#2f9150',
  yellow: '#f5c02c', orange: '#ee7d28', purple: '#7a3fc4', pink: '#f07fb4', brown: '#6d4327', blonde: '#eec25c', gold: '#e6ae32', teal: '#1f9ea3', ginger: '#c9561f',
};
export const color = (n, d) => COLOR[n] || d;

// ---------------------------------------------------------------- rosto desenhado em canvas
function drawFace(g, emo, o) {
  const { mouthOpen, blink, eye, lash, evil } = o, S = 256;
  g.clearRect(0, 0, S, S); g.lineCap = 'round'; g.lineJoin = 'round';
  const wide = emo === 'shocked' || emo === 'scared';
  for (const s of [-1, 1]) {
    const x = 128 + s * 45, y = 112;
    if (blink || (emo === 'happy' && mouthOpen && !wide)) {
      g.strokeStyle = '#1a1420'; g.lineWidth = 9; g.beginPath();
      emo === 'happy' ? g.arc(x, y + 10, 19, Math.PI * 1.12, Math.PI * 1.88) : (g.moveTo(x - 19, y + 4), g.lineTo(x + 19, y + 4)); g.stroke();
    } else {
      const rx = wide ? 25 : 21, ry = wide ? 35 : emo === 'angry' || emo === 'determined' || emo === 'suspicious' ? 24 : 30;
      g.fillStyle = evil ? '#2a0508' : '#fff'; g.strokeStyle = '#1a1420'; g.lineWidth = 5;
      g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); g.stroke();
      const pr = wide ? 11 : 16;
      g.fillStyle = eye; g.beginPath(); g.ellipse(x - s * 3, y + 3, pr, pr * 1.25, 0, 0, 7); g.fill();
      g.fillStyle = evil ? '#ffb0a0' : '#120d18'; g.beginPath(); g.ellipse(x - s * 3, y + 4, pr * .55, pr * .75, 0, 0, 7); g.fill();
      if (!evil) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x - s * 3 - 5, y - 6, 5.5, 0, 7); g.fill(); }
      if (emo === 'suspicious') { g.fillStyle = o.skin; g.fillRect(x - 30, y - 40, 60, 28); g.strokeStyle = '#1a1420'; g.lineWidth = 7; g.beginPath(); g.moveTo(x - 23, y - 11); g.lineTo(x + 23, y - 11); g.stroke(); }
      if (lash) { g.strokeStyle = '#1a1420'; g.lineWidth = 6; g.beginPath(); g.moveTo(x + s * 17, y - 20); g.lineTo(x + s * 32, y - 30); g.stroke(); }
    }
    // sobrancelha: inclinação carrega a emoção
    const tilt = { angry: 15, determined: 10, sad: -13, scared: -12, shocked: -3, happy: -3, suspicious: s > 0 ? 9 : -4, smirk: s > 0 ? -7 : 6 }[emo] ?? 0;
    const by = wide ? 58 : emo === 'angry' ? 78 : 68;
    g.strokeStyle = o.brow; g.lineWidth = 12; g.beginPath(); g.moveTo(x - s * 22, by + tilt); g.lineTo(x + s * 22, by - tilt); g.stroke();
  }
  // bochecha
  if (!evil && emo !== 'angry') { g.fillStyle = 'rgba(240,90,90,.22)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 74, 152, 16, 10, 0, 0, 7); g.fill(); } }
  const my = 186; g.strokeStyle = '#1a1420'; g.lineWidth = 8;
  if (mouthOpen) {
    const hgt = wide ? 23 : 16, wid = wide ? 17 : 25;
    g.fillStyle = '#5e1520'; const M = new Path2D();
    if (emo === 'happy' || emo === 'smirk') { M.moveTo(128 - 32, my - 9); M.quadraticCurveTo(128, my - 3, 128 + 32, my - 9); M.quadraticCurveTo(128, my + 45, 128 - 32, my - 9); }
    else M.ellipse(128, my + 2, wid, hgt, 0, 0, 7);
    g.fill(M); g.save(); g.clip(M); g.fillStyle = '#fff'; g.fillRect(90, my - 24, 76, emo === 'happy' ? 25 : 16); g.fillStyle = '#e2606c'; g.beginPath(); g.ellipse(128, my + 24, 19, 11, 0, 0, 7); g.fill(); g.restore(); g.lineWidth = 6; g.stroke(M);
  } else {
    g.beginPath();
    if (emo === 'happy') g.arc(128, my - 20, 30, Math.PI * .18, Math.PI * .82);
    else if (emo === 'sad' || emo === 'scared') g.arc(128, my + 24, 26, Math.PI * 1.2, Math.PI * 1.8);
    else if (emo === 'smirk') { g.moveTo(104, my + 4); g.quadraticCurveTo(136, my + 10, 156, my - 10); }
    else if (emo === 'angry') { g.moveTo(102, my + 5); g.lineTo(119, my - 3); g.lineTo(137, my + 5); g.lineTo(154, my - 3); }
    else if (wide) g.ellipse(128, my, 11, 14, 0, 0, 7);
    else { g.moveTo(108, my); g.lineTo(148, my); }
    g.stroke();
  }
  if (o.freckles) { g.fillStyle = 'rgba(140,75,40,.6)'; for (const s of [-1, 1]) for (const [x, y] of [[36, 148], [50, 143], [64, 149], [44, 157], [58, 159]]) { g.beginPath(); g.arc(128 + s * x, y, 2.9, 0, 7); g.fill(); } }
  if (emo === 'sad') { g.fillStyle = '#7fd0ff'; g.strokeStyle = '#3a8fd0'; g.lineWidth = 3; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 55, 158, 7, 12, 0, 0, 7); g.fill(); g.stroke(); } }
}

const two2 = a => color(a.outfit2, shade(color(a.outfit, '#444'), .6));
export class Human {
  constructor(a) {
    this.kind = 'human'; this.spec = a; this.size = a.age === 'child' ? .72 : { short: .9, tall: 1.1 }[a.height] || 1;
    const r = rng(hash(a.name)); this.phase = r() * 6;
    this.acc = a.accessories || [a.accessory]; const wear = a.outfitStyle, two = a.outfit2 && a.kind !== 'monster' ? color(a.outfit2) : null;
    const evil = a.kind === 'monster', skin = evil ? '#9a8f9d' : SKIN[a.skin] || SKIN.light;
    const top = color(a.outfit, '#2b62d9'), hair = color(a.hairColor, '#6d4327');
    const mS = mat(skin), mT = mat(top), mT2 = mat(a.trim ? color(a.trim) : two || shade(top, .62)), mP = mat(evil ? '#17131d' : wear === 'dress' ? skin : two || shade(top, .38)), mB = mat('#3a2a22'), mG = mat('#e6b740', { metalness: .35, roughness: .4 });
    this.root = new THREE.Group(); const b = this.body = new THREE.Group(); this.root.add(b); b.scale.setScalar(this.size);
    const limb = (x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); b.add(p); return p; };
    // pernas
    this.legs = [-1, 1].map(s => { const p = limb(s * .52, 2); mesh(rbox(.98, 1.5, .98, .1), mP, 0, -.72, 0, p); mesh(rbox(1.04, .62, 1.14, .13), mB, 0, -1.69, .05, p); return p; });
    // tronco
    this.torso = new THREE.Group(); this.torso.position.y = 2; b.add(this.torso);
    mesh(rbox(2.06, 2.06, 1.06, .14), mT, 0, 1, 0, this.torso);
    mesh(rbox(2.12, .3, 1.14, .06), mB, 0, .16, 0, this.torso); mesh(rbox(.42, .36, .1, .05), mG, 0, .16, .58, this.torso);
    const style = hash(a.name + 'o') % 3, bar = (w, h, d, m, x, y, z, rz = 0) => { const o = mesh(rbox(w, h, d, .04), m, x, y, z, this.torso); o.rotation.z = rz; return o; };
    if (wear === 'armor') { const pl = mat(a.outfit === 'black' ? '#565a6e' : ['white', 'gray', 'silver'].includes(a.outfit) ? '#c9d0de' : shade(top, 1.25), { metalness: .55, roughness: .35 }); mesh(rbox(1.72, 1.35, .26, .12), pl, 0, 1.25, .48, this.torso); bar(.1, 1.2, .1, mT2, 0, 1.25, .62); for (const s of [-1, 1]) { mesh(rbox(1.08, .5, 1.24, .2), pl, s * 1.42, 2, 0, this.torso); bar(.8, .42, .16, pl, s * .5, -.08, .5); } }
    else if (wear === 'suit') { bar(.72, 1.75, .08, mat('#f4f4f7'), 0, 1.08, .52); bar(.24, 1.35, .08, two ? mT2 : mat('#a8232f'), 0, 1.12, .58); for (const s of [-1, 1]) bar(.3, 1.8, .12, mat(shade(top, .75)), s * .42, 1.08, .54, s * .12); }
    else if (wear === 'jacket') { bar(.66, 1.8, .08, two ? mT2 : mat(a.outfit === 'white' ? '#33364a' : '#dfe2ea'), 0, 1.06, .52); for (const s of [-1, 1]) { bar(.07, 1.75, .1, mat('#b9bfcc', { metalness: .5, roughness: .4 }), s * .36, 1.08, .55); bar(.52, .34, .2, mat(shade(top, 1.35)), s * .5, 1.9, .48, -s * .35); bar(.5, .1, .06, mat(shade(top, 1.5)), s * .7, .72, .55, s * .2); } }
    else if (wear === 'dress' || wear === 'robe') { const long = wear === 'robe'; mesh(new THREE.CylinderGeometry(1.08, long ? 1.45 : 1.7, long ? 1.95 : 1.35, 20), mT, 0, long ? -.88 : -.55, 0, this.torso); mesh(new THREE.CylinderGeometry(long ? 1.47 : 1.72, long ? 1.49 : 1.75, .16, 20), mT2, 0, long ? -1.8 : -1.2, 0, this.torso); bar(1.1, .26, .1, mT2, 0, 1.86, .52); if (long) bar(.34, 1.7, .08, mT2, 0, 1, .53); else mesh(rbox(.3, .3, .12, .1), mG, 0, 1.82, .57, this.torso); }
    else if (wear === 'casual') { bar(.9, .16, .1, mat(shade(top, .7)), 0, 1.95, .5); if (style) bar(2.09, .3, 1.09, mat(shade(top, 1.4)), 0, 1.15, 0); else mesh(rbox(.7, .7, .08, .2), mat(shade(top, 1.5)), 0, 1.2, .52, this.torso); }
    else if (wear === 'uniform' || a.role === 'royal' || a.role === 'leader') { for (const s of [-1, 1]) mesh(rbox(.75, .2, 1.2, .08), mG, s * .82, 2.06, 0, this.torso); mesh(rbox(.16, 1.5, .06, .02), mG, 0, 1.15, .55, this.torso); for (let i = 0; i < 3; i++) mesh(rbox(.16, .16, .08, .03), mG, .62, 1.6 - i * .24, .56, this.torso); }
    else if (a.role === 'warrior' || a.role === 'soldier') { mesh(rbox(1.5, 1.25, .2, .1), mat('#8b93a5', { metalness: .45, roughness: .4 }), 0, 1.25, .5, this.torso); const st = mesh(rbox(.24, 2.5, .08, .03), mB, 0, 1.02, .63, this.torso); st.rotation.z = .65; for (const s of [-1, 1]) mesh(rbox(.9, .42, 1.2, .16), mat('#8b93a5', { metalness: .45, roughness: .4 }), s * 1.42, 2, 0, this.torso); }
    else if (style === 0) { mesh(rbox(.62, 1.75, .08, .03), mat('#f1f1f4'), 0, 1.08, .52, this.torso); for (const s of [-1, 1]) { const c = mesh(rbox(.22, 1.8, .1, .04), mT2, s * .36, 1.08, .54, this.torso); c.rotation.z = s * .06; } }
    else if (style === 1) { mesh(rbox(2.1, .34, 1.1, .05), mT2, 0, 1.2, 0, this.torso); mesh(rbox(.5, .5, .1, .1), mG, 0, 1.2, .56, this.torso); }
    else { for (const s of [-1, 1]) { const c = mesh(rbox(.5, .22, .12, .05), mat('#f1f1f4'), s * .27, 1.93, .5, this.torso); c.rotation.z = -s * .5; } for (let i = 0; i < 3; i++) mesh(rbox(.13, .13, .08, .04), mG, 0, 1.55 - i * .4, .55, this.torso); }
    // braços
    this.arms = [-1, 1].map(s => { const p = new THREE.Group(); p.position.set(s * 1.54, 1.72, 0); this.torso.add(p); mesh(rbox(.98, 1.42, .98, .12), wear === 'casual' || wear === 'dress' ? mS : mT, 0, -.42, 0, p); if (wear === 'casual' || wear === 'dress') mesh(rbox(1.04, .78, 1.04, .12), mT, 0, -.08, 0, p); else mesh(rbox(1.03, .2, 1.03, .05), mT2, 0, -1.08, 0, p); mesh(rbox(.94, .62, .94, .14), mS, 0, -1.45, 0, p); return p; });
    // cabeça
    this.head = new THREE.Group(); this.head.position.y = 2.06; this.torso.add(this.head);
    const hd = mesh(rbox(1.5, 1.4, 1.36, .34, 4), mS, 0, .74, 0, this.head);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = 256;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const f = mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: -2 }), 0, .72, .69, this.head, false);
    f.receiveShadow = true;
    if (evil) f.material.emissiveMap = this.tex, f.material.emissive = new THREE.Color('#ffffff'), f.material.emissiveIntensity = .55;
    this.faceOpt = { eye: evil ? '#ff2a1a' : color(a.eyes, ['#3b6fd0', '#5a3a22', '#2f8f5b', '#6a4bb0'][hash(a.name) % 4]), brow: shade(hair, .7), lash: a.gender === 'female', evil, skin, freckles: this.acc.includes('freckles') };
    this.hair(a, mat(hair, { roughness: .75 }), hash(a.name));
    this.extras(a, mT2, mG, evil);
    this.riding = false;
    if (this.cape) this.cape.userData.live = true;
    bake(this.root, [b, ...this.legs, this.torso, ...this.arms, this.head, ...(this.tail ? [this.tail] : [])]);
  }
  hair(a, m, h) {
    const H = this.head, st = a.hairStyle || (a.gender === 'female' ? 'long' : 'short');
    if (st === 'bald' || this.acc.includes('hood') || a.kind === 'monster') return;
    const long = st === 'long' || (a.hairLong && !['bun', 'ponytail', 'braid'].includes(st)), tip = a.hairTips ? mat(color(a.hairTips), { roughness: .75 }) : null;
    mesh(rbox(1.66, .55, 1.56, .25), m, 0, 1.35, -.02, H);               // topo
    mesh(rbox(1.64, long ? 2.3 : 1.05, .42, .18), m, 0, long ? .3 : .85, -.62, H); // nuca
    for (const s of [-1, 1]) mesh(rbox(.24, long ? 1.7 : .62, .8, .1), m, s * .79, long ? .45 : .98, long ? .02 : -.18, H);
    if (long && a.gender === 'female') for (const s of [-1, 1]) { mesh(rbox(.42, 1.5, .34, .15), m, s * .74, -.35, .42, H); if (tip) mesh(rbox(.46, .72, .38, .16), tip, s * .74, -.85, .42, H); } // mechas na frente do ombro
    if (tip && long) { mesh(rbox(1.68, .8, .46, .18), tip, 0, -.5, -.62, H); for (const s of [-1, 1]) mesh(rbox(.28, .55, .84, .1), tip, s * .79, -.16, .02, H); }
    if (st === 'braid') { for (let i = 0; i < 7; i++) { const u = i / 6, o = mesh(new THREE.SphereGeometry(.27 - u * .07, 12, 10), tip && i > 3 ? tip : m, .74 + u * .1, .42 - i * .33, .22 + Math.min(1, u * 2) * .42, H); o.scale.set(1.1, .85, .9); } mesh(rbox(.3, .14, .3, .05), mat('#33262a'), .84, -1.72, .64, H); }
    const lock = (x, y, z, w, hh, d, rz, rx = 0) => { const o = mesh(rbox(w, hh, d, .13), m, x, y, z, H); o.rotation.z = rz; o.rotation.x = rx; };
    if (st === 'spiky') { for (let i = 0; i < 9; i++) { const c = mesh(new THREE.ConeGeometry(.3, .85, 5), m, (i % 3 - 1) * .5, 1.72, (Math.floor(i / 3) - 1) * .42, H); c.rotation.z = -(i % 3 - 1) * .5; c.rotation.x = (Math.floor(i / 3) - 1) * .45; } for (let i = 0; i < 4; i++) lock(-.52 + i * .35, 1.22, .7, .3, .42, .2, .3 - i * .2); }
    else if (st === 'curly') { const q = rng(h); for (let i = 0; i < 20; i++) { const an = i / 20 * 6.283 * 3; mesh(new THREE.SphereGeometry(.3 + q() * .08, 10, 8), m, Math.cos(an) * .66, 1.15 + (i / 20) * .62, Math.sin(an) * .6 - .06, H); } }
    else { const sd = h % 2 ? 1 : -1; lock(-.45 * sd, 1.22, .72, .7, .36, .2, .22 * sd); lock(.2 * sd, 1.28, .74, .72, .3, .2, -.16 * sd); lock(.62 * sd, 1.18, .68, .34, .44, .22, -.3 * sd); }
    if (tip && !long && st !== 'braid' && st !== 'ponytail') for (let i = 0; i < 4; i++) { const o = mesh(rbox(.24, .22, .22, .09), tip, -.54 + i * .36, 1.05 + (i % 2) * .04, .75, H); o.rotation.z = (i - 1.5) * .1; }
    if (st === 'bun') mesh(new THREE.SphereGeometry(.46, 14, 12), m, 0, 1.85, -.42, H);
    if (st === 'ponytail') { this.tail = new THREE.Group(); this.tail.position.set(0, 1.35, -.85); H.add(this.tail); mesh(rbox(.5, 1.7, .5, .22), m, 0, -.75, -.1, this.tail); if (tip) mesh(rbox(.54, .65, .54, .22), tip, 0, -1.35, -.1, this.tail); }
  }
  extras(a, m2, gold, evil) {
    const H = this.head, has = k => this.acc.includes(k), hairM = () => mat(color(a.hairColor, '#6d4327'), { roughness: .8 });
    if (has('mustache')) for (const s of [-1, 1]) { const o = mesh(rbox(.52, .2, .2, .09), hairM(), s * .24, .42, .74, H); o.rotation.z = -s * .22; }
    if (has('hat')) { const m = mat(two2(a)); mesh(new THREE.CylinderGeometry(1.25, 1.3, .12, 24), m, 0, 1.62, 0, H); mesh(new THREE.CylinderGeometry(.68, .78, .85, 20), m, 0, 2.05, 0, H); mesh(new THREE.CylinderGeometry(.8, .81, .18, 20), gold, 0, 1.76, 0, H); }
    if (has('eyepatch')) { const m = mat('#15151c'); mesh(rbox(.5, .46, .08, .12), m, .24, .82, .74, H, false); const o = mesh(rbox(1.56, .09, 1.44, .04), m, 0, 1.02, 0, H, false); o.rotation.z = .16; }
    if (has('necklace')) { const o = mesh(new THREE.TorusGeometry(.52, .06, 8, 24), gold, 0, 1.92, .22, this.torso); o.rotation.x = 1.05; mesh(new THREE.OctahedronGeometry(.18, 0), glow('#58c8ff', .8), 0, 1.5, .64, this.torso); }
    if (has('headband')) mesh(rbox(1.72, .22, 1.6, .06), mat(a.outfit === 'red' ? '#f1f1f4' : '#c62f38'), 0, 1.14, 0, H);
    if (has('horns')) for (const s of [-1, 1]) { const o = mesh(new THREE.ConeGeometry(.2, .85, 8), mat('#e9dcc0'), s * .5, 1.85, .2, H); o.rotation.z = -s * .4; }
    if (has('pointed_ears')) for (const s of [-1, 1]) { const o = mesh(new THREE.ConeGeometry(.17, .7, 6), mat(SKIN[a.skin] || SKIN.light), s * 1.02, .85, 0, H); o.rotation.z = -s * 1.1; }
    if (has('glasses')) { const g = mat('#15151c'); for (const s of [-1, 1]) { const o = mesh(new THREE.TorusGeometry(.25, .045, 8, 20), g, s * .26, .8, .76, H, false); } mesh(rbox(.14, .06, .06, .02), g, 0, .82, .77, H, false); }
    if (has('crown')) { mesh(new THREE.CylinderGeometry(.72, .72, .28, 18, 1, true), new THREE.MeshStandardMaterial({ color: '#f2bd38', metalness: .5, roughness: .3, side: 2 }), 0, 1.72, 0, H); for (let i = 0; i < 8; i++) mesh(new THREE.ConeGeometry(.13, .34, 4), gold, Math.cos(i * .785) * .7, 1.98, Math.sin(i * .785) * .7, H); }
    if (has('beard')) { const m = hairM(); mesh(rbox(1.3, .5, .3, .14), m, 0, .12, .64, H); mesh(rbox(.8, .4, .28, .14), m, 0, -.16, .62, H); }
    if (has('scar')) { const o = mesh(rbox(.05, .62, .03, .01), mat('#b0504a'), .36, .82, .71, H, false); o.rotation.z = -.25; }
    if (has('hood') || evil) { const m = mat(evil ? '#17131d' : shade(color(a.outfit, '#333'), .6)); mesh(rbox(1.78, .5, 1.6, .24), m, 0, 1.42, -.06, H); mesh(rbox(1.78, 1.7, .4, .18), m, 0, .72, -.68, H); for (const s of [-1, 1]) mesh(rbox(.24, 1.5, 1.3, .1), m, s * .82, .72, -.12, H); }
    if (has('cape') || evil || a.role === 'royal') { const m = new THREE.MeshStandardMaterial({ color: evil ? '#17131d' : a.capeColor ? color(a.capeColor) : shade(color(a.outfit, '#333'), .75), roughness: .8, side: 2 }); this.capeG = new THREE.PlaneGeometry(2.1, 3.3, 6, 8); this.capeG.translate(0, -1.65, 0); this.cape = mesh(this.capeG, m, 0, 1.98, -.6, this.torso); this.capeBase = this.capeG.attributes.position.array.slice(); }
    if (a.role === 'mage') this.orb = mesh(new THREE.SphereGeometry(.24, 14, 12), glow('#6fd8ff', 2.4), 0, -1.95, 0, this.arms[1], false);
  }
  // objeto da cena, segurado à frente do peito
  hold(name) {
    const g = this.prop = new THREE.Group(), w = mat('#8a5a34'), st = mat('#cfd6e4', { metalness: .55, roughness: .3 }), au = mat('#f0b93a', { metalness: .4, roughness: .35 });
    const make = {
      egg: () => { const e = mesh(new THREE.SphereGeometry(.62, 22, 18), mat('#d8433f', { roughness: .35 }), 0, 0, 0, g); e.scale.y = 1.32; for (let i = 0; i < 9; i++) { const a = i * 2.4, y = -.5 + i * .13, q = Math.sqrt(Math.max(0, 1 - (y / .84) ** 2)) * .6; mesh(new THREE.SphereGeometry(.1, 8, 6), au, Math.cos(a) * q, y, Math.sin(a) * q, g); } },
      sword: () => { mesh(rbox(.2, 2.7, .08, .04), st, 0, 1.6, 0, g); mesh(rbox(.9, .16, .2, .05), au, 0, .22, 0, g); mesh(rbox(.18, .6, .18, .05), w, 0, -.12, 0, g); },
      letter: () => { mesh(rbox(1.25, .85, .06, .03), mat('#f7efd9'), 0, 0, 0, g); mesh(new THREE.CylinderGeometry(.16, .16, .1, 14), mat('#b3263a'), 0, 0, .06, g).rotation.x = Math.PI / 2; },
      key: () => { mesh(new THREE.TorusGeometry(.27, .09, 10, 20), au, 0, .42, 0, g); mesh(rbox(.14, .95, .14, .04), au, 0, -.25, 0, g); mesh(rbox(.36, .13, .13, .03), au, .15, -.6, 0, g); mesh(rbox(.28, .13, .13, .03), au, .12, -.38, 0, g); },
      potion: () => { mesh(new THREE.SphereGeometry(.42, 18, 14), glow('#58e08a', .9), 0, -.1, 0, g); mesh(new THREE.CylinderGeometry(.15, .15, .42, 12), mat('#d8eef5'), 0, .42, 0, g); mesh(new THREE.CylinderGeometry(.18, .18, .16, 12), w, 0, .68, 0, g); },
      flower: () => { mesh(rbox(.1, 1.2, .1, .03), mat('#3f9a4a'), 0, -.4, 0, g); for (let i = 0; i < 6; i++) mesh(new THREE.SphereGeometry(.2, 10, 8), mat('#ef5f8f'), Math.cos(i * 1.047) * .27, .35 + Math.sin(i * 1.047) * .27, 0, g); mesh(new THREE.SphereGeometry(.17, 10, 8), au, 0, .35, .08, g); },
      phone: () => { mesh(rbox(.62, 1.15, .1, .08), mat('#1c1c26'), 0, 0, 0, g); mesh(rbox(.52, .98, .04, .03), glow('#8fd0ff', .9), 0, 0, -.05, g, false); },
      map: () => { mesh(rbox(1.7, 1.15, .05, .02), mat('#e8d3a0'), 0, 0, 0, g); for (let i = 0; i < 4; i++) mesh(rbox(.3, .06, .03, .01), mat('#a8553a'), -.5 + i * .3, -.25 + (i % 2) * .25, .04, g, false); },
      crystal: () => { mesh(new THREE.OctahedronGeometry(.55, 0), glow('#7fd8ff', 1.2), 0, 0, 0, g).scale.y = 1.4; },
      ring: () => { mesh(new THREE.TorusGeometry(.3, .08, 10, 24), au, 0, 0, 0, g); mesh(new THREE.OctahedronGeometry(.18, 0), glow('#ff6b8a', .8), 0, .38, 0, g); },
      box: () => { mesh(rbox(1.15, .85, .95, .06), w, 0, 0, 0, g); mesh(rbox(1.2, .14, 1, .04), au, 0, .1, 0, g); },
      torch: () => { mesh(rbox(.18, 1.3, .18, .05), w, 0, -.3, 0, g); mesh(new THREE.ConeGeometry(.3, .85, 7), glow('#ff9a30', 2.8), 0, .75, 0, g, false); },
    }[name];
    if (!make) { this.prop = null; return; }
    make(); this.oneHand = ['sword', 'torch', 'key', 'flower', 'phone', 'ring', 'potion'].includes(name);
    if (this.oneHand) { g.position.set(0, -1.62, .5); g.rotation.x = 1.25; this.arms[1].add(g); } else { g.position.set(0, .85, 1.72); this.torso.add(g); }
  }
  headPos(v) { return this.head.getWorldPosition(v).add(new THREE.Vector3(0, .72 * this.size, 0)); }
  pose({ t, dur, action, emotion, n }) {
    const [L, R] = this.arms, [l, r] = this.legs, p = t + this.phase, i = this.index || 0, s = Math.sin, lead = i === 0;
    const u = clamp(t / dur, 0, 1), base = this.home; this.root.position.copy(base); this.root.rotation.set(0, this.face, 0);
    for (const g of [L, R, l, r, this.torso, this.head]) g.rotation.set(0, 0, 0);
    this.body.position.y = 0; this.body.rotation.set(0, 0, 0);
    let talk = lead, emo = emotion; const breathe = s(p * 2.1) * .02;
    this.torso.scale.y = 1 + breathe * .4; L.rotation.z = -.07 - breathe; R.rotation.z = .07 + breathe; this.head.rotation.y = s(p * .9) * .1; this.head.rotation.x = s(p * 1.7) * .03;
    const walk = (f, amp) => { l.rotation.x = s(p * f) * amp; r.rotation.x = -s(p * f) * amp; L.rotation.x = -s(p * f) * amp * .9; R.rotation.x = s(p * f) * amp * .9; this.body.position.y = Math.abs(s(p * f)) * .14; };
    const act = this.riding ? 'ride' : action;
    switch (act) {
      case 'walk': walk(7, .62); this.root.position.z = base.z + lerp(-1.8, 1.6, u); if (n === 1) this.root.rotation.y = .22; break;
      case 'run': walk(12.5, 1.05); this.torso.rotation.x = .2; this.root.position.z = base.z + lerp(-3.6, 2, u); talk = false; if (n === 1) this.root.rotation.y = .3 * (1 - u); break;
      case 'fight': {
        const k = p * 5.2 + i * Math.PI, hit = Math.max(0, s(k)) ** 2; (i % 2 ? L : R).rotation.x = -1.5 * hit - .5; (i % 2 ? R : L).rotation.x = -1.05; this.torso.rotation.y = (i % 2 ? -1 : 1) * hit * .5; this.torso.rotation.x = .12 + hit * .12;
        l.rotation.x = -.35; r.rotation.x = .4; this.root.position.x = base.x - Math.sign(base.x) * hit * .55; if (n === 1) { this.root.rotation.y = .55; this.root.position.z = base.z + hit * .5; } if (emo === 'neutral') emo = 'angry'; break; }
      case 'point': R.rotation.x = -1.52 + s(p * 6) * .05; R.rotation.y = -.15; this.torso.rotation.y = .16; if (!lead) { R.rotation.x = 0; this.torso.rotation.x = -.06; if (emo === 'angry') emo = 'scared'; } break;
      case 'argue': R.rotation.x = -.95 + s(p * 7) * .5; L.rotation.x = -.6 + s(p * 7 + 2) * .4; this.torso.rotation.x = .1; this.head.rotation.x = s(p * 8) * .07; talk = Math.floor(t / .9) % Math.max(n, 1) === i; break;
      case 'cheer': { const j = Math.abs(s(p * 6)); this.body.position.y = j * .75; L.rotation.x = R.rotation.x = -2.75 + s(p * 12) * .16; L.rotation.z = -.3; R.rotation.z = .3; l.rotation.x = -j * .3; r.rotation.x = j * .3; if (emo === 'neutral') emo = 'happy'; break; }
      case 'cry': this.head.rotation.x = .22 + s(p * 9) * .035; L.rotation.x = R.rotation.x = -1.5; L.rotation.z = .42; R.rotation.z = -.42; this.torso.rotation.x = .14 + s(p * 9) * .02; if (!lead) { this.head.rotation.x = .1; L.rotation.set(-.2, 0, -.07); R.rotation.set(-1.15, 0, -.35); } else emo = 'sad'; break;
      case 'shock': { const k = ease(clamp(t / .28, 0, 1)); this.torso.rotation.x = -.16 * k; L.rotation.x = R.rotation.x = -1.1 * k; L.rotation.z = -.75 * k; R.rotation.z = .75 * k; this.body.position.y = s(clamp(t / .35, 0, 1) * Math.PI) * .45; this.head.rotation.y = 0; if (!['scared', 'sad'].includes(emo)) emo = 'shocked'; break; }
      case 'fall': { const k = clamp((t - dur * .18) / .5, 0, 1), e = k * k; if (lead) { this.body.rotation.x = -1.42 * e; this.body.position.y = .5 * e + s(k * Math.PI) * .5; L.rotation.x = R.rotation.x = -2.3 * k; l.rotation.x = -.5 * k; emo = 'shocked'; } else { R.rotation.x = -.9; } break; }
      case 'kneel': { l.rotation.x = -1.45; r.rotation.x = .75; this.body.position.y = -1; this.head.rotation.x = .28; R.rotation.x = -.85; R.rotation.z = -.35; if (!lead) { l.rotation.x = r.rotation.x = 0; this.body.position.y = 0; R.rotation.set(0, 0, .07); } break; }
      case 'read': L.rotation.x = R.rotation.x = -1.12; L.rotation.z = .3; R.rotation.z = -.3; this.head.rotation.x = .3; this.book(); break;
      case 'magic': { const k = ease(clamp(t / .5, 0, 1)); if (lead) { R.rotation.x = lerp(0, -2.75, k) + s(p * 9) * .05; L.rotation.x = -.7 * k; L.rotation.z = -.4 * k; this.torso.rotation.x = -.1 * k; this.body.position.y = .25 * k + s(p * 3) * .08; if (emo === 'neutral') emo = 'determined'; } else { L.rotation.x = R.rotation.x = -1.5; this.torso.rotation.x = -.14; if (emo !== 'happy') emo = 'shocked'; } break; }
      case 'sneak': walk(3.2, .4); this.torso.rotation.x = .32; this.body.position.y -= .12; L.rotation.x = -.7; R.rotation.x = -.9; this.head.rotation.y = s(p * 2.4) * .55; this.root.position.z = base.z + lerp(-1, 1, u); talk = false; if (emo === 'neutral') emo = 'suspicious'; break;
      case 'hug': if (n >= 2 && i < 2) { this.root.position.x = base.x * lerp(1, .52, ease(clamp(t / .7, 0, 1))); this.root.rotation.y = i ? -1.25 : 1.25; L.rotation.x = R.rotation.x = -1.35; L.rotation.z = .25; R.rotation.z = -.25; this.head.rotation.z = (i ? 1 : -1) * .12; } else { L.rotation.x = R.rotation.x = -1.3; } talk = false; break;
      case 'ride': l.rotation.x = r.rotation.x = -.7; l.rotation.z = -.42; r.rotation.z = .42; this.root.position.y = base.y - 1.55 * this.root.scale.x; L.rotation.x = -.9; R.rotation.x = u > .45 ? lerp(-.9, -2.8, ease(clamp((u - .45) * 4, 0, 1))) : -.9; this.torso.rotation.x = .12; talk = false; break;
      case 'idle2': talk = false; L.rotation.x = s(p * 1.2) * .06; R.rotation.x = -s(p * 1.2) * .06; this.head.rotation.y = s(p * .8) * .3; break;
      case 'sit': l.rotation.x = r.rotation.x = -1.45; this.body.position.y = -.78; L.rotation.x = R.rotation.x = -.85 + s(p * 1.3) * .06; L.rotation.z = .16; R.rotation.z = -.16; this.head.rotation.x = .16 + s(p * .7) * .1; break;
      default: // conversar
        if (lead) { R.rotation.x = -.55 + s(p * 4.2) * .3; R.rotation.z = .12; L.rotation.x = -.18 + s(p * 3.1) * .14; this.torso.rotation.y = s(p * 1.6) * .06; }
    }
    if (this.prop && !this.riding) {
      if (this.oneHand) { if (!['fight', 'magic', 'point', 'cheer'].includes(action)) { R.rotation.x = -1.25 + s(p * 2.2) * .05; R.rotation.z = -.12; } }
      else { L.rotation.x = R.rotation.x = -1.12; L.rotation.z = .3; R.rotation.z = -.3; }
    }
    if (!lead && this.lookYaw && !['run', 'walk', 'fall', 'sit', 'cry', 'fight'].includes(act)) { // quem ouve olha para quem fala e reage
      this.head.rotation.y = this.lookYaw + s(p * 1.1) * .06; this.head.rotation.x += Math.max(0, s(p * 2.6)) * .1; this.torso.rotation.y += this.lookYaw * .15;
    }
    if (this.tail) this.tail.rotation.x = -.15 + s(p * 3) * .12;
    if (this.cape) { const a = this.capeG.attributes.position, b = this.capeBase, w = action === 'run' || action === 'fly' ? 1.7 : .55; for (let k = 0; k < a.count; k++) { const y = -b[k * 3 + 1]; a.setZ(k, -y * .16 * w - Math.abs(s(p * 3.2 + y * 1.3 + b[k * 3])) * .11 * y * w); } a.needsUpdate = true; this.capeG.computeVertexNormals(); }
    const open = !this.lite && talk && s(p * 17) + s(p * 11.3) * .6 > .1, blink = !this.lite && (p % 2.7) < .11;
    const key = emo + (open || (emo === 'shocked' && lead)) + blink;
    if (key !== this.faceKey) { drawFace(this.canvas.getContext('2d'), emo, { ...this.faceOpt, mouthOpen: open || (emo === 'shocked' && lead), blink }); this.tex.needsUpdate = true; this.faceKey = key; }
  }
  book() { if (this.bk) return; this.bk = new THREE.Group(); this.torso.add(this.bk); this.bk.position.set(0, .85, 1.75); this.bk.rotation.x = -.75; for (const s of [-1, 1]) { const c = mesh(rbox(.85, .1, 1.15, .03), mat('#8c2f39'), s * .42, 0, 0, this.bk); c.rotation.z = s * .22; const q = mesh(rbox(.76, .1, 1.04, .03), mat('#f5ecd6'), s * .4, .07, 0, this.bk); q.rotation.z = s * .22; } }
}

export class Dragon {
  constructor(a) {
    this.kind = 'dragon'; this.spec = a; this.phase = rng(hash(a.name))() * 6; this.size = a.age === 'child' ? .55 : { short: .8, tall: 1.12 }[a.height] || 1;
    const c = color(a.outfit, '#1d1d26'), dark = a.outfit === 'black' || !COLOR[a.outfit];
    const m = mat(dark ? '#4a4a63' : c, { roughness: .5, metalness: .05 }), belly = mat(dark ? '#857c98' : shade(c, 1.35)), sp = mat(dark ? '#26263a' : shade(c, .55)), horn = mat('#e9dcc0');
    const eye = glow(color(a.eyes, dark ? '#f5b52c' : '#3ad07c'), 1.8);
    this.root = new THREE.Group(); const b = this.body = new THREE.Group(); b.scale.setScalar(this.size); this.root.add(b);
    this.core = new THREE.Group(); this.core.position.y = 3.1; b.add(this.core);
    mesh(rbox(2.7, 2.3, 4.6, .55), m, 0, 0, 0, this.core); mesh(rbox(2.1, .7, 4.2, .3), belly, 0, -.98, .1, this.core);
    for (let i = 0; i < 4; i++) mesh(new THREE.ConeGeometry(.3, .8, 4), sp, 0, 1.4, 1.5 - i * 1.05, this.core);
    this.seat = new THREE.Group(); this.seat.position.set(0, 1.7, .9); this.core.add(this.seat);
    const chain = (n, z, step, w0, w1, up) => { let par = this.core; const out = []; for (let i = 0; i < n; i++) { const g = new THREE.Group(); g.position.set(0, i ? 0 : up, i ? step : z); par.add(g); const w = lerp(w0, w1, i / (n - 1)); mesh(rbox(w, w, Math.abs(step) * 1.28, w * .3), m, 0, 0, step / 2, g); mesh(new THREE.ConeGeometry(w * .2, w * .55, 4), sp, 0, w * .68, step / 2, g); out.push(g); par = g; } return out; };
    this.neck = chain(4, 2, .95, 1.55, 1.05, .55); this.tailc = chain(7, -2.1, -1.05, 1.4, .3, .1);
    const tip = mesh(new THREE.ConeGeometry(.55, 1.2, 4), sp, 0, 0, -1.5, this.tailc[6]); tip.rotation.x = -Math.PI / 2;
    const h = this.head = new THREE.Group(); h.position.z = .95; this.neck[3].add(h);
    mesh(rbox(1.75, 1.35, 1.6, .38), m, 0, .2, .45, h); mesh(rbox(1.2, .66, 1.5, .24), m, 0, .12, 1.65, h);
    this.jaw = new THREE.Group(); this.jaw.position.set(0, -.28, .6); h.add(this.jaw); mesh(rbox(1.1, .32, 1.85, .14), belly, 0, -.12, .85, this.jaw);
    for (const s of [-1, 1]) {
      mesh(new THREE.SphereGeometry(.27, 14, 12), eye, s * .8, .46, .85, h, false); mesh(rbox(.07, .42, .14, .02), mat('#0b0b10'), s * 1.04, .46, .92, h, false);
      const br = mesh(rbox(.45, .2, .75, .08), sp, s * .78, .78, .8, h); br.rotation.set(.25, 0, -s * .2);
      const o = mesh(new THREE.ConeGeometry(.23, 1.35, 7), horn, s * .55, 1.1, -.25, h); o.rotation.x = -1; o.rotation.z = -s * .22; mesh(new THREE.SphereGeometry(.09, 8, 6), mat('#0b0b10'), s * .28, .42, 2.36, h, false);
      for (let i = 0; i < 3; i++) { const q = mesh(new THREE.ConeGeometry(.08, .24, 4), horn, s * .46, -.24, 1.5 + i * .34, h); q.rotation.x = Math.PI; }
    }
    this.legs = [[-1, 1.5], [1, 1.5], [-1, -1.5], [1, -1.5]].map(([s, z]) => { const p = new THREE.Group(); p.position.set(s * 1.25, -.4, z); this.core.add(p); mesh(rbox(.95, 1.5, 1.15, .3), m, 0, -.6, 0, p); mesh(rbox(.75, 1.3, .8, .2), m, 0, -1.7, .1, p); mesh(rbox(.98, .4, 1.3, .15), sp, 0, -2.5, .28, p); return p; });
    const mem = new THREE.MeshStandardMaterial({ color: dark ? '#7a5a8c' : shade(c, 1.12), roughness: .7, side: 2 });
    const tri = pts => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.computeVertexNormals(); return g; };
    this.wings = [-1, 1].map(s => { const p = new THREE.Group(); p.position.set(s * 1.1, .95, 1); this.core.add(p); const bone = mesh(rbox(4, .3, .34, .12), m, s * 2, 0, 0, p); mesh(tri([[0, 0, 0], [s * 4, 0, 0], [0, 0, -3], [s * 4, 0, 0], [s * 3.6, 0, -3.8], [0, 0, -3]]), mem, 0, 0, 0, p); const q = new THREE.Group(); q.position.x = s * 4; p.add(q); const b2 = mesh(rbox(4.4, .22, .26, .1), m, s * 2.1, 0, -.4, q); b2.rotation.y = s * .2; mesh(tri([[0, 0, 0], [s * 4.3, 0, -.85], [-s * .4, 0, -3.8], [s * 4.3, 0, -.85], [s * 2.5, 0, -3.3], [-s * .4, 0, -3.8]]), mem, 0, 0, 0, q); mesh(new THREE.ConeGeometry(.16, .6, 5), horn, 0, .3, .1, q); return { p, q, s }; });
    bake(this.root, [b, this.core, this.seat, ...this.neck, ...this.tailc, h, this.jaw, ...this.legs, ...this.wings.flatMap(w => [w.p, w.q])]);
  }
  headPos(v) { return this.head.getWorldPosition(v); }
  pose({ t, dur, action, emotion }) {
    const p = t + this.phase, s = Math.sin, fly = action === 'fly', wild = action === 'fight' || action === 'magic' || emotion === 'angry';
    this.root.position.copy(this.home); this.root.rotation.set(0, this.face, 0);
    if (fly) { this.root.position.y += 6 + s(p * 3.4) * .55; this.root.position.z += lerp(-1.5, 1.5, t / dur); this.root.rotation.z = s(p * 1.1) * .13; this.root.rotation.x = -.05; }
    this.core.position.y = 3.1 + (fly ? 0 : s(p * 1.8) * .07);
    this.legs.forEach((g, i) => g.rotation.x = fly ? .95 : 0);
    if (!fly && (action === 'walk' || action === 'run')) this.legs.forEach((g, i) => g.rotation.x = s(p * 5 + (i % 3 ? Math.PI : 0)) * .4);
    this.wings.forEach(({ p: a, q, s: d }) => { if (fly) { a.rotation.z = d * (s(p * 4.6) * .58 + .12); q.rotation.z = d * (s(p * 4.6 - .9) * .5); a.rotation.y = 0; } else { const o = wild ? .62 + s(p * 2.4) * .1 : .34 + s(p * 1.3) * .05; a.rotation.z = d * (o + .28); q.rotation.z = -d * (wild ? .35 : 1.15); a.rotation.y = d * (wild ? .1 : .5); } });
    this.neck.forEach((g, i) => { g.rotation.x = fly ? (i ? .03 : -.28) : (i < 2 ? -.52 : .4) + s(p * 1.5 + i * .5) * .035; g.rotation.y = s(p * .8 + i * .4) * .05; });
    this.head.rotation.x = fly ? .15 : .3; const roar = wild ? clamp(s(clamp(t / dur, 0, 1) * Math.PI) * 1.6, 0, 1) : 0; this.jaw.rotation.x = .1 + roar * .55; this.head.rotation.x -= roar * .35;
    this.tailc.forEach((g, i) => { g.rotation.y = s(p * 1.6 - i * .5) * .13; g.rotation.x = fly ? s(p * 3 - i * .5) * .05 : i < 3 ? -.13 : .09; });
  }
}

export class Beast {
  constructor(a) {
    this.kind = 'animal'; this.phase = rng(hash(a.name))() * 6; this.size = 1; const c = color(a.outfit, '#a8764a'), m = mat(c), d = mat(shade(c, .6)), k = mat('#15151a');
    this.root = new THREE.Group(); const b = this.body = new THREE.Group(); this.root.add(b); mesh(rbox(1.3, 1.2, 2.3, .3), m, 0, 1.55, 0, b);
    this.legs = [[-1, .75], [1, .75], [-1, -.75], [1, -.75]].map(([s, z]) => { const p = new THREE.Group(); p.position.set(s * .42, 1.1, z); b.add(p); mesh(rbox(.42, 1.15, .42, .12), d, 0, -.52, 0, p); return p; });
    const h = this.head = new THREE.Group(); h.position.set(0, 2.35, 1.25); b.add(h); mesh(rbox(1.35, 1.2, 1.1, .32), m, 0, 0, 0, h); mesh(rbox(.72, .5, .55, .18), mat(shade(c, 1.4)), 0, -.22, .7, h); mesh(rbox(.26, .18, .14, .06), k, 0, -.05, 1, h);
    for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(.14, 12, 10), k, s * .34, .16, .55, h, false); mesh(new THREE.SphereGeometry(.05, 8, 6), mat('#fff'), s * .34 - .04, .22, .67, h, false); mesh(new THREE.ConeGeometry(.28, .62, 4), d, s * .45, .78, -.1, h); }
    this.tl = new THREE.Group(); this.tl.position.set(0, 1.9, -1.1); b.add(this.tl); mesh(rbox(.3, .3, 1.2, .14), d, 0, .25, -.5, this.tl);
    bake(this.root, [b, ...this.legs, h, this.tl]);
  }
  headPos(v) { return this.head.getWorldPosition(v); }
  pose({ t, action }) { const p = t + this.phase, s = Math.sin, mv = ['walk', 'run', 'fight', 'cheer'].includes(action); this.root.position.copy(this.home); this.root.rotation.y = this.face + .3; this.legs.forEach((g, i) => g.rotation.x = mv ? s(p * 9 + (i % 3 ? Math.PI : 0)) * .6 : 0); this.body.position.y = mv ? Math.abs(s(p * 9)) * .2 : 0; this.tl.rotation.y = s(p * 10) * .5; this.head.rotation.z = s(p * 1.8) * .12; }
}
