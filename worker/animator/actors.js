// Elenco: bonecos de massinha (cabeção, olho saltado, mão gordinha), dragões e bichos.
import * as THREE from './vendor/three.module.js';
import { mesh, mat, glow, rbox, shade, hash, rng, clamp, lerp, ease, bake } from './util.js';
import { SKIN, COLOR, HAIRC, color, R as HR, clay, ell, cap, ring, drop, tear, rope, onHead, Eye, brow, hand, shoe, hair, torso, outfit, facePatch, paintMouth } from './clay.js';
export { color };

// pálpebras (up/low), inclinação delas, altura e giro da sobrancelha
const FACE = {
  neutral: { up: -.5, low: .95, tilt: 0, by: 0, br: -.05 }, happy: { up: -.66, low: .56, tilt: -.05, by: .1, br: -.12 }, smirk: { up: -.16, low: .75, tilt: .08, by: .02, br: .1 },
  angry: { up: -.14, low: .7, tilt: .34, by: -.1, br: .46 }, determined: { up: -.28, low: .85, tilt: .22, by: -.06, br: .32 }, suspicious: { up: -.04, low: .42, tilt: .1, by: -.05, br: .16 },
  sad: { up: -.3, low: .8, tilt: -.34, by: .05, br: -.42 }, scared: { up: -.95, low: 1.2, tilt: -.16, by: .16, br: -.36 }, shocked: { up: -1.15, low: 1.3, tilt: 0, by: .25, br: -.14 },
};
const second = a => color(a.outfit2, shade(color(a.outfit, '#444'), .6));
const SCALE = 1.12;
export class Human {
  constructor(a, lite = false) {
    this.kind = 'human'; this.spec = a; this.lite = lite; this.size = a.age === 'child' ? .74 : { short: .92, tall: 1.09 }[a.height] || 1;
    const seed = hash(a.name), r = rng(seed); this.phase = r() * 6; this.sleepy = r() * .5;
    this.acc = a.accessories || [a.accessory]; const has = k => this.acc.includes(k), q = lite ? 14 : 26, fem = a.gender === 'female';
    const evil = a.kind === 'monster', wear = evil ? 'robe' : a.outfitStyle || 'casual', two = a.outfit2 && !evil ? color(a.outfit2) : null;
    const skin = evil ? '#8a7aa0' : SKIN[a.skin] || SKIN.light, top = evil ? '#2a2038' : color(a.outfit, '#2b62d9'), trim = a.trim ? color(a.trim) : ['uniform', 'armor', 'dress', 'robe'].includes(wear) ? COLOR.gold : shade(top, 1.35);
    const mS = clay(skin), mT = clay(top), mTrim = clay(trim), gold = mat('#f0b832', { metalness: .3, roughness: .35 });
    const bare = wear === 'dress', pants = bare ? skin : two && wear !== 'jacket' && wear !== 'suit' ? two : wear === 'casual' || wear === 'jacket' ? ['#3b5fa8', '#3a3a4c', '#6a5038'][seed % 3] : shade(top, .62), mP = clay(pants);
    this.root = new THREE.Group(); const b = this.body = new THREE.Group(); this.root.add(b); b.scale.setScalar(this.size * SCALE);
    // pernas curtas com joelho e tênis gordo
    const foot = wear === 'armor' || wear === 'uniform' ? '#35303c' : evil ? '#1c1626' : ['#e8433f', '#f4f1ea', '#3a78e0', '#f2b632', '#4a4256'][seed % 5], boot = ['armor', 'uniform', 'robe'].includes(wear);
    this.knees = []; this.legs = [-1, 1].map(s => {
      const p = new THREE.Group(); p.position.set(s * .42, 1.28, 0); b.add(p); mesh(cap(.3, .4, q), mP, 0, -.2, 0, p);
      const k = new THREE.Group(); k.position.y = -.5; p.add(k); this.knees.push(k); mesh(cap(.27, .32, q), mP, 0, -.17, 0, k);
      if (!boot && !bare) { const c = mesh(ring(.27, .07, q), clay(shade(pants, 1.25)), 0, -.36, 0, k); c.rotation.x = Math.PI / 2; } if (bare) mesh(cap(.285, .06, q), clay('#f6f2ea'), 0, -.36, 0, k);
      shoe(k, foot, boot ? shade(foot, .6) : foot === '#f4f1ea' ? '#d8433f' : '#f7f4ee', -.54, boot, lite); return p; });
    // tronco em ovo, roupa pintada e detalhes gordinhos por cima
    const T = this.torso = new THREE.Group(); T.position.y = 1.28; b.add(T);
    mesh(torso(lite ? 18 : 40), new THREE.MeshStandardMaterial({ map: outfit(wear, top, two, trim, seed), roughness: .58 }), 0, 0, 0, T);
    const on = (x, y, k = 0) => { const y0 = clamp(y, 0, 1.6), rad = .95 - Math.pow(Math.abs(y0 - .42) / 1.25, 2) * .5; return [x, y, Math.sqrt(Math.max(.01, rad * rad - x * x)) + k]; };
    if (wear === 'casual' && seed % 3 === 2 || wear === 'jacket') { // moletom / jaqueta: gola em rolo, cordão, bolso
      const c = mesh(ring(.62, .17, q), clay(shade(top, .86)), 0, 1.3, .02, T); c.rotation.x = Math.PI / 2 + .22;
      const hd = mesh(ell(1.35, .75, .7, q), mT, 0, 1.18, -.52, T); hd.rotation.x = .3;
      if (wear === 'casual') { for (const s of [-1, 1]) { rope(T, [on(s * .2, 1.12, .06), on(s * .22, .92, .06), on(s * .2, .74, .05)], .035, clay('#f7f3ec')); } const k = mesh(ell(.98, .44, .2, q), clay(shade(top, .88)), ...on(0, .36, -.02), T); k.rotation.x = .02; }
    } else if (wear === 'casual') { const c = mesh(ring(.56, .085, q), clay(shade(top, .75)), 0, 1.36, .02, T); c.rotation.x = Math.PI / 2 + .1; }
    if (wear === 'suit') { const tie = clay(two ? shade(two, .6) : '#cf2f3a'); for (const s of [-1, 1]) { const w = mesh(ell(.3, .24, .16, 14), tie, ...on(s * .15, 1.18, .1), T); w.rotation.z = s * .3; } mesh(ell(.14, .16, .16, 12), tie, ...on(0, 1.18, .13), T); }
    if (wear === 'uniform' || wear === 'armor' || a.role === 'royal') for (const s of [-1, 1]) { const o = mesh(ell(wear === 'armor' ? .78 : .56, wear === 'armor' ? .6 : .26, wear === 'armor' ? .84 : .6, q), wear === 'armor' ? mat(shade(top, 1.3), { metalness: .25, roughness: .35 }) : gold, s * .8, 1.36, 0, T); o.rotation.z = -s * .45; }
    if (wear === 'uniform') mesh(ring(.55, .1, q), clay(shade(top, .7)), 0, 1.36, .02, T).rotation.x = Math.PI / 2 + .1;
    if (wear === 'armor' || wear === 'uniform' || wear === 'robe') { const c = mesh(ring(.93, .085, q), wear === 'robe' ? mTrim : clay('#4a2f22'), 0, .3, 0, T); c.rotation.x = Math.PI / 2; mesh(rbox(.34, .28, .14, .07), gold, 0, .3, .97, T); }
    if (wear === 'dress' || wear === 'robe') { const L = wear === 'robe', w = L ? 1.12 : 1.3, y = L ? -.86 : -.42, pf = new THREE.SplineCurve([[.8, .62], [.96, .34], [(w + .96) / 2, (y + .34) / 2], [w, y + .05], [w - .06, y - .05], [w - .3, y + .04]].map(v => new THREE.Vector2(...v))); const g = new THREE.LatheGeometry(pf.getPoints(16).reverse(), lite ? 18 : 40); mesh(g, new THREE.MeshStandardMaterial({ color: top, roughness: .58, side: 2 }), 0, 0, 0, T); mesh(ring(w - .03, .07, q), mTrim, 0, y, 0, T).rotation.x = Math.PI / 2; }
    if (wear === 'dress') for (const s of [-1, 1]) mesh(ell(.52, .46, .52, q), mT, s * .74, 1.24, 0, T);
    // braços finos com cotovelo e mão de cinco dedos
    const short = wear === 'dress' || (wear === 'casual' && seed % 3 === 0), mA = short ? mS : mT; this.elbows = []; this.hands = [];
    this.arms = [-1, 1].map(s => {
      const p = new THREE.Group(); p.position.set(s * .7, 1.2, 0); T.add(p); mesh(ell(.56, .54, .54, q), mT, 0, 0, 0, p); mesh(cap(.2, .42, q), mA, 0, -.3, 0, p); if (short && wear !== 'dress') mesh(cap(.25, .16, q), mT, 0, -.16, 0, p);
      const e = new THREE.Group(); e.position.y = -.6; p.add(e); this.elbows.push(e); mesh(cap(.19, .34, q), mA, 0, -.2, 0, e); if (!short) mesh(ring(.19, .075, q), clay(wear === 'casual' || wear === 'jacket' ? shade(top, .8) : trim), 0, -.42, 0, e).rotation.x = Math.PI / 2;
      const h = new THREE.Group(); h.position.y = -.5; e.add(h); this.hands.push(h); hand(h, wear === 'armor' ? clay('#5a4636') : mS, s, lite); return p; });
    // cabeça enorme, direto no tronco
    this.head = new THREE.Group(); this.head.position.y = 1.5; T.add(this.head); const H = this.skull = new THREE.Group(); H.position.y = .98; this.head.add(H);
    const hd = mesh(new THREE.SphereGeometry(1, lite ? 24 : 52, lite ? 18 : 38), mS, 0, 0, 0, H); hd.scale.set(HR.x, HR.y, HR.z);
    const hooded = has('hood') || evil; if (!hooded && !has('pointed_ears')) for (const s of [-1, 1]) { mesh(ell(.3, .46, .36, 12), mS, s * 1.32, -.08, .02, H); if (!lite) mesh(ell(.12, .26, .2, 10), clay(shade(skin, .82)), s * 1.44, -.08, .08, H); }
    if (!evil) mesh(ell(.27, .22, .24, 14), clay(shade(skin, .93)), 0, -.13, HR.z + .04, H);
    const er = a.age === 'child' ? .47 : .45, hc = HAIRC[a.hairColor] || HAIRC.brown;
    this.eyes = [-1, 1].map(s => new Eye(H, [s * .5, .13, .89], er, s, { lite, lash: fem && !evil, lid: shade(skin, .9), iris: evil ? '#ff3a1c' : color(a.eyes, ['#3f7fe0', '#7a4a24', '#2f9e5c', '#7b4fc8'][seed % 4]), white: evil ? '#2a1420' : '#ffffff', glow: evil, slit: evil }));
    const bm = clay(evil ? '#1c1626' : a.hairStyle === 'bald' && a.hairColor === 'white' ? '#d8d3cc' : shade(hc, .8), { roughness: .75 }); this.brows = [-1, 1].map(s => brow(H, s, bm, fem ? .058 : .088));
    this.patch = facePatch(H, evil); this.faceOpt = { evil, skin, female: fem, freckles: has('freckles') };
    if (!lite) { const w = new THREE.MeshStandardMaterial({ color: '#4fb4f5', roughness: .08, emissive: '#2a86d8', emissiveIntensity: .35 }); this.tears = [0, 1].map(() => { const o = mesh(tear(.11, .3), w, 0, 0, 0, H, false); o.userData.live = true; o.visible = false; return o; }); }
    const hr = hair(H, a, rng(seed + 5), { lite, none: hooded || evil, hat: has('hat') }); this.tail = hr.tail;
    this.extras(a, clay(trim), gold, evil, skin, clay(hc, { roughness: .75 }), q);
    this.riding = false; if (this.cape) this.cape.userData.live = true;
    bake(this.root, [b, ...this.legs, ...this.knees, T, ...this.arms, ...this.elbows, ...this.hands, this.head, H, ...(this.tail ? [this.tail] : [])]);
  }
  extras(a, m2, gold, evil, skin, hm, q) {
    const H = this.skull, T = this.torso, has = k => this.acc.includes(k), P = onHead;
    if (has('mustache')) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) mesh(ell(.3 - i * .035, .22 - i * .03, .22, 12), hm, ...P(s * (.09 + i * .14), -.27 - i * i * .012, 1.05), H);
    if (has('beard')) for (let j = 0; j < 3; j++) for (let i = 0; i < 9 - j; i++) { const u = (i / (8 - j) - .5) * 2, k = P(u * (1.4 - j * .3), -.9 - j * .2 + Math.abs(u) * (j ? .3 : .74), 1.03 + j * .05); mesh(new THREE.SphereGeometry(.23 - j * .02, 12, 9), hm, ...k, H); }
    if (has('hat')) { const m = clay(second(a)); mesh(ell(3.1, .22, 3, q), m, 0, .82, -.05, H); mesh(cap(.86, .3, q), m, 0, 1.12, -.08, H); const c = mesh(ring(.89, .1, q), gold, 0, .98, -.08, H); c.rotation.x = Math.PI / 2; }
    if (has('eyepatch')) { const m = clay('#1b1822'), o = mesh(ell(.98, .92, .3, 18), m, .52, .13, 1.12, H); o.rotation.y = .4; const c = mesh(ring(1.27, .045, 40), m, 0, .3, 0, H); c.scale.set(1.04, .96, 1); c.rotation.set(Math.PI / 2 - .12, .3, 0); }
    if (has('necklace')) { const o = mesh(ring(.62, .06, q), gold, 0, 1.12, .12, T); o.rotation.x = 1.15; mesh(ell(.24, .3, .16, 14), glow('#58c8ff', .7), 0, .86, .92, T); }
    if (has('headband')) { const o = mesh(ring(1.27, .13, 40), clay(a.outfit === 'red' ? '#f3f1ec' : '#d8333f'), 0, .62, 0, H); o.scale.set(.94, .87, 1); o.rotation.x = Math.PI / 2 - .1; }
    if (has('horns')) for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * .7, 1.02, .42); g.rotation.z = -s * .42; g.scale.setScalar(1.45); H.add(g); for (let i = 0; i < 5; i++) { const o = mesh(ell(.4 - i * .06, .32, .4 - i * .06, 14), clay(i % 2 ? '#d9c7a0' : '#f0e4c8'), s * i * i * .02, i * .19, 0, g); } }
    if (has('pointed_ears')) for (const s of [-1, 1]) { const o = mesh(drop(.24, .95, 14), clay(skin), s * 1.5, .16, -.02, H); o.scale.z = .6; o.rotation.z = -s * 1.05; }
    if (has('glasses')) { const g = clay('#241f2b', { roughness: .25 }); for (const s of [-1, 1]) { const o = mesh(ring(.52, .065, 32), g, s * .55, .12, 1.2, H); o.rotation.y = s * .3; const t = mesh(cap(.04, .75, 8), g, s * 1.2, .18, .62, H); t.rotation.set(Math.PI / 2, 0, s * .28); } const n = mesh(cap(.05, .06, 8), g, 0, .16, 1.32, H); n.rotation.z = Math.PI / 2; }
    if (has('crown')) { const y = 1.12, c = mesh(ring(.7, .13, 32), gold, 0, y, -.05, H); c.rotation.x = Math.PI / 2; for (let i = 0; i < 7; i++) { const an = i / 7 * 6.283, x = Math.sin(an) * .7, z = Math.cos(an) * .7 - .05; mesh(drop(.18, .5, 10), gold, x, y + .28, z, H); mesh(new THREE.SphereGeometry(.09, 10, 8), clay(i % 2 ? '#e8384a' : '#3f8ff0', { roughness: .2 }), x, y + .56, z, H); } }
    if (has('scar')) { const m = clay('#b04a44'); rope(H, [P(.62, .52, 1.012), P(.66, .2, 1.03), P(.6, -.34, 1.012)], .03, m); for (const e of [.52, -.26]) { const o = mesh(cap(.025, .16, 6), m, ...P(.62, e, 1.015), H); o.rotation.z = Math.PI / 2; } }
    if (has('hood') || evil) { const m = new THREE.MeshStandardMaterial({ color: evil ? '#2a2038' : shade(color(a.outfit, '#333'), .72), roughness: .65, side: 2 }), g = new THREE.SphereGeometry(1, 34, 20, 0, 6.2832, 0, 1.95); g.rotateX(-1.12); const o = mesh(g, m, 0, .03, -.06, H); o.scale.set(HR.x * 1.12, HR.y * 1.15, HR.z * 1.12); const rim = mesh(ring(Math.sin(1.95), .11, 40), m, 0, 0, 0, H); const n = new THREE.Vector3(0, Math.cos(1.12), -Math.sin(1.12)); rim.scale.set(HR.x * 1.12, HR.y * 1.15, 1); rim.position.set(n.x, n.y * Math.cos(1.95) * HR.y * 1.15 + .03, n.z * Math.cos(1.95) * HR.z * 1.12 - .06); rim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); }
    if (has('cape') || evil || a.role === 'royal') { const m = new THREE.MeshStandardMaterial({ color: evil ? '#1e172a' : a.capeColor ? color(a.capeColor) : shade(color(a.outfit, '#333'), .8), roughness: .7, side: 2 }); this.capeG = new THREE.PlaneGeometry(2.3, 2.45, 10, 12); this.capeG.translate(0, -1.225, 0); this.cape = mesh(this.capeG, m, 0, 1.36, -.5, T); this.capeBase = this.capeG.attributes.position.array.slice(); const c = mesh(ring(.64, .12, q), clay(evil ? '#1e172a' : a.capeColor ? color(a.capeColor) : shade(color(a.outfit, '#333'), .8)), 0, 1.34, 0, T); c.rotation.x = Math.PI / 2 + .12; mesh(ell(.2, .2, .14, 12), gold, 0, 1.24, .68, T); }
    if (a.role === 'mage') mesh(new THREE.SphereGeometry(.24, 14, 12), glow('#6fd8ff', 2.4), 0, -.5, .1, this.hands[1], false);
  }
  // objeto da cena, segurado à frente do peito
  hold(name) {
    const g = this.prop = new THREE.Group(), w = mat('#8a5a34'), st = mat('#cfd6e4', { metalness: .55, roughness: .3 }), au = mat('#f0b93a', { metalness: .4, roughness: .35 });
    const make = {
      egg: () => { const e = mesh(new THREE.SphereGeometry(.62, 22, 18), mat('#d8433f', { roughness: .35 }), 0, 0, 0, g); e.scale.y = 1.32; for (let i = 0; i < 9; i++) { const a = i * 2.4, y = -.5 + i * .13, q = Math.sqrt(Math.max(0, 1 - (y / .84) ** 2)) * .6; mesh(new THREE.SphereGeometry(.1, 8, 6), au, Math.cos(a) * q, y, Math.sin(a) * q, g); } },
      sword: () => { mesh(rbox(.2, 2.7, .08, .04), st, 0, 1.6, 0, g); mesh(rbox(.9, .16, .2, .05), au, 0, .22, 0, g); mesh(rbox(.18, .6, .18, .05), w, 0, -.12, 0, g); },
      letter: () => { mesh(rbox(1.25, .85, .06, .03), mat('#f7efd9'), 0, 0, 0, g); mesh(new THREE.CylinderGeometry(.16, .16, .1, 14), mat('#b3263a'), 0, -.02, .06, g).rotation.x = Math.PI / 2; for (const s of [-1, 1]) { const f = mesh(cap(.025, .68, 6), clay('#c9b78e'), s * .3, .19, .035, g); f.rotation.z = -s * 1.02; } },
      key: () => { mesh(new THREE.TorusGeometry(.27, .09, 10, 20), au, 0, .42, 0, g); mesh(rbox(.14, .95, .14, .04), au, 0, -.25, 0, g); mesh(rbox(.36, .13, .13, .03), au, .15, -.6, 0, g); mesh(rbox(.28, .13, .13, .03), au, .12, -.38, 0, g); },
      potion: () => { mesh(new THREE.SphereGeometry(.42, 18, 14), glow('#58e08a', .9), 0, -.1, 0, g); mesh(new THREE.CylinderGeometry(.15, .15, .42, 12), mat('#d8eef5'), 0, .42, 0, g); mesh(new THREE.CylinderGeometry(.18, .18, .16, 12), w, 0, .68, 0, g); },
      flower: () => { mesh(rbox(.1, 1.2, .1, .03), mat('#3f9a4a'), 0, -.4, 0, g); for (let i = 0; i < 6; i++) mesh(new THREE.SphereGeometry(.2, 10, 8), mat('#ef5f8f'), Math.cos(i * 1.047) * .27, .35 + Math.sin(i * 1.047) * .27, 0, g); mesh(new THREE.SphereGeometry(.17, 10, 8), au, 0, .35, .08, g); },
      phone: () => { mesh(rbox(.62, 1.15, .1, .08), mat('#1c1c26'), 0, 0, 0, g); mesh(rbox(.52, .98, .04, .03), glow('#8fd0ff', .9), 0, 0, -.05, g, false); },
      map: () => { mesh(rbox(1.7, 1.15, .05, .02), mat('#e8d3a0'), 0, 0, 0, g); for (let i = 0; i < 4; i++) mesh(rbox(.3, .06, .03, .01), mat('#a8553a'), -.5 + i * .3, -.25 + (i % 2) * .25, .04, g, false); },
      crystal: () => { mesh(new THREE.OctahedronGeometry(.55, 0), glow('#7fd8ff', 1.2), 0, 0, 0, g).scale.y = 1.4; },
      ring: () => { mesh(new THREE.TorusGeometry(.3, .08, 10, 24), au, 0, 0, 0, g); mesh(new THREE.OctahedronGeometry(.18, 0), glow('#ff6b8a', .8), 0, .38, 0, g); },
      box: () => { mesh(rbox(1.15, .85, .95, .06), w, 0, 0, 0, g); mesh(rbox(1.2, .14, 1, .04), au, 0, .1, 0, g); },
      torch: () => { mesh(rbox(.18, 1.3, .18, .05), w, 0, -.3, 0, g); mesh(drop(.32, .95, 14), glow('#ff9a30', 2.8), 0, .75, 0, g, false); },
    }[name];
    if (!make) { this.prop = null; return; }
    make(); this.oneHand = ['sword', 'torch', 'key', 'flower', 'phone', 'ring', 'potion'].includes(name);
    if (this.oneHand) { g.scale.setScalar(.82); g.position.set(0, -.26, .16); g.rotation.set(1.75, 0, -.24); if (name === 'phone') g.rotation.set(1.6, Math.PI, 0); this.hands[1].add(g); } else { g.position.set(0, .74, 1.62); this.torso.add(g); }
  }
  headPos(v) { return this.skull.getWorldPosition(v); }
  pose({ t, dur, action, emotion, n }) {
    const [L, R] = this.arms, [l, r] = this.legs, p = t + this.phase, i = this.index || 0, s = Math.sin, lead = i === 0;
    const u = clamp(t / dur, 0, 1), base = this.home; this.root.position.copy(base); this.root.rotation.set(0, this.face, 0);
    for (const g of [L, R, l, r, this.torso, this.head]) g.rotation.set(0, 0, 0);
    this.body.position.y = 0; this.body.rotation.set(0, 0, 0);
    let talk = lead, emo = emotion || 'neutral'; const breathe = s(p * 2.1) * .02;
    this.torso.scale.y = 1 + breathe * .4; L.rotation.z = -.07 - breathe; R.rotation.z = .07 + breathe; this.head.rotation.y = s(p * .9) * .1; this.head.rotation.x = s(p * 1.7) * .03;
    const walk = (f, amp) => { l.rotation.x = s(p * f) * amp; r.rotation.x = -s(p * f) * amp; L.rotation.x = -s(p * f) * amp * .9; R.rotation.x = s(p * f) * amp * .9; this.body.position.y = Math.abs(s(p * f)) * .14; };
    const act = this.riding ? 'ride' : action;
    switch (act) {
      case 'walk': walk(7, .62); this.root.position.z = base.z + lerp(-1.8, 1.6, u); if (n === 1) this.root.rotation.y = .22; break;
      case 'run': walk(12.5, 1.05); this.torso.rotation.x = .2; this.root.position.z = base.z + lerp(-3.6, 2, u); talk = false; if (n === 1) this.root.rotation.y = .3 * (1 - u); break;
      case 'fight': {
        const k = p * 5.2 + i * Math.PI, hit = Math.max(0, s(k)) ** 2; (i % 2 ? L : R).rotation.x = -1.5 * hit - .5; (i % 2 ? R : L).rotation.x = -1.05; this.torso.rotation.y = (i % 2 ? -1 : 1) * hit * .5; this.torso.rotation.x = .12 + hit * .12;
        l.rotation.x = -.35; r.rotation.x = .4; this.root.position.x = base.x - Math.sign(base.x) * hit * .3; if (n === 1) { this.root.rotation.y = .55; this.root.position.z = base.z + hit * .5; } if (emo === 'neutral') emo = 'angry'; break; }
      case 'point': R.rotation.x = -1.52 + s(p * 6) * .05; R.rotation.y = -.15; this.torso.rotation.y = .16; if (!lead) { R.rotation.x = 0; this.torso.rotation.x = -.06; if (emo === 'angry') emo = 'scared'; } break;
      case 'argue': R.rotation.x = -.95 + s(p * 7) * .5; L.rotation.x = -.6 + s(p * 7 + 2) * .4; this.torso.rotation.x = .1; this.head.rotation.x = s(p * 8) * .07; talk = Math.floor(t / .9) % Math.max(n, 1) === i; break;
      case 'cheer': { const j = Math.abs(s(p * 6)); this.body.position.y = j * .75; L.rotation.x = R.rotation.x = -2.75 + s(p * 12) * .16; L.rotation.z = -.15; R.rotation.z = .15; l.rotation.x = -j * .3; r.rotation.x = j * .3; if (emo === 'neutral') emo = 'happy'; break; }
      case 'cry': this.head.rotation.x = .22 + s(p * 9) * .035; L.rotation.x = R.rotation.x = -1.5; L.rotation.z = .42; R.rotation.z = -.42; this.torso.rotation.x = .14 + s(p * 9) * .02; if (!lead) { this.head.rotation.x = .1; L.rotation.set(-.2, 0, -.07); R.rotation.set(-1.15, 0, -.35); } else emo = 'sad'; break;
      case 'shock': { const k = ease(clamp(t / .28, 0, 1)); this.torso.rotation.x = -.16 * k; L.rotation.x = R.rotation.x = -1.1 * k; L.rotation.z = -.75 * k; R.rotation.z = .75 * k; this.body.position.y = s(clamp(t / .35, 0, 1) * Math.PI) * .45; this.head.rotation.y = 0; if (!['scared', 'sad'].includes(emo)) emo = 'shocked'; break; }
      case 'fall': { const k = clamp((t - dur * .18) / .5, 0, 1), e = k * k; if (lead) { this.body.rotation.x = -1.42 * e; this.body.position.y = .5 * e + s(k * Math.PI) * .5; L.rotation.x = R.rotation.x = -2.3 * k; l.rotation.x = -.5 * k; emo = 'shocked'; } else { R.rotation.x = -.9; } break; }
      case 'kneel': { l.rotation.x = -1.45; r.rotation.x = .75; this.body.position.y = -.62 * this.size; this.head.rotation.x = .28; R.rotation.x = -.85; R.rotation.z = -.35; if (!lead) { l.rotation.x = r.rotation.x = 0; this.body.position.y = 0; R.rotation.set(0, 0, .07); } break; }
      case 'read': L.rotation.x = R.rotation.x = -1.12; L.rotation.z = .3; R.rotation.z = -.3; this.head.rotation.x = .3; this.book(); break;
      case 'magic': { const k = ease(clamp(t / .5, 0, 1)); if (lead) { R.rotation.x = lerp(0, -2.75, k) + s(p * 9) * .05; L.rotation.x = -.7 * k; L.rotation.z = -.4 * k; this.torso.rotation.x = -.1 * k; this.body.position.y = .25 * k + s(p * 3) * .08; if (emo === 'neutral') emo = 'determined'; } else { L.rotation.x = R.rotation.x = -1.5; this.torso.rotation.x = -.14; if (emo !== 'happy') emo = 'shocked'; } break; }
      case 'sneak': walk(3.2, .4); this.torso.rotation.x = .32; this.body.position.y -= .12; L.rotation.x = -.7; R.rotation.x = -.9; this.head.rotation.y = s(p * 2.4) * .55; this.root.position.z = base.z + lerp(-1, 1, u); talk = false; if (emo === 'neutral') emo = 'suspicious'; break;
      case 'hug': if (n >= 2 && i < 2) { this.root.position.x = base.x * lerp(1, .84, ease(clamp(t / .7, 0, 1))); this.root.rotation.y = i ? -1.25 : 1.25; L.rotation.x = R.rotation.x = -1.35; L.rotation.z = .25; R.rotation.z = -.25; this.head.rotation.z = (i ? 1 : -1) * .12; } else { L.rotation.x = R.rotation.x = -1.3; } talk = false; break;
      case 'ride': l.rotation.x = r.rotation.x = -.7; l.rotation.z = -.42; r.rotation.z = .42; this.root.position.y = base.y - 1.2 * this.root.scale.x; L.rotation.x = -.9; R.rotation.x = u > .45 ? lerp(-.9, -2.8, ease(clamp((u - .45) * 4, 0, 1))) : -.9; this.torso.rotation.x = .12; talk = false; break;
      case 'idle2': talk = false; L.rotation.x = s(p * 1.2) * .06; R.rotation.x = -s(p * 1.2) * .06; this.head.rotation.y = s(p * .8) * .3; break;
      case 'sit': l.rotation.x = r.rotation.x = -1.45; this.body.position.y = -.5 * this.size; L.rotation.x = R.rotation.x = -.85 + s(p * 1.3) * .06; L.rotation.z = .16; R.rotation.z = -.16; this.head.rotation.x = .16 + s(p * .7) * .1; break;
      default: // conversar
        if (lead) { R.rotation.x = -.55 + s(p * 4.2) * .3; R.rotation.z = .12; L.rotation.x = -.3 + s(p * 3.1) * .2; this.torso.rotation.y = s(p * 1.6) * .06; }
    }
    if (this.prop && !this.riding) {
      if (this.oneHand) { if (!['fight', 'magic', 'point', 'cheer'].includes(action)) { R.rotation.x = -.95 + s(p * 2.2) * .05; R.rotation.z = .3; } }
      else { L.rotation.x = R.rotation.x = -1.12; L.rotation.z = .3; R.rotation.z = -.3; }
    }
    if (!lead && this.lookYaw && !['run', 'walk', 'fall', 'sit', 'cry', 'fight'].includes(act)) { // quem ouve olha para quem fala e reage
      this.head.rotation.y = this.lookYaw + s(p * 1.1) * .06; this.head.rotation.x += Math.max(0, s(p * 2.6)) * .1; this.torso.rotation.y += this.lookYaw * .15;
    }
    // o braço contorna a barriga quando está solto e a cabeça quando está erguido
    for (const [g, d] of [[L, -1], [R, 1]]) { const c = Math.cos(g.rotation.x); g.rotation.z += d * (c > 0 ? .34 * c : -.62 * c); }
    const el = { point: [.35, .06], cheer: [.25, .25], cry: lead ? [.75, .75] : [.3, .5], read: [.55, .55], fight: [.9, .9], argue: [.75, .9], magic: [.6, .15], shock: [.9, .9], hug: [.6, .6], run: [1.35, 1.35], walk: [.45, .45], sit: [.5, .5], sneak: [1, 1.1] }[act] || [.35 + (lead ? .25 : 0), lead ? .85 + s(p * 4.2 + 1) * .25 : .35];
    if (act === 'fight') el[i % 2 ? 0 : 1] = lerp(1.25, .1, Math.max(0, s(p * 5.2 + i * Math.PI)) ** 2);
    if (this.prop && !this.riding) { if (this.oneHand) el[1] = action === 'fight' ? .35 : .55; else el[0] = el[1] = .5; }
    this.elbows.forEach((g, k) => { g.rotation.x = -el[k]; });
    this.knees.forEach((g, k) => { const a = this.legs[k].rotation.x; g.rotation.x = act === 'sit' ? 1.4 : act === 'ride' ? .8 : act === 'kneel' && lead ? (k ? .85 : 1.45) : act === 'run' ? .35 + Math.max(0, a) * .95 : Math.abs(a) * .55; });
    if (this.tail) this.tail.rotation.x = -.1 + s(p * 3) * .12;
    if (this.cape) { const a = this.capeG.attributes.position, b = this.capeBase, w = action === 'run' || action === 'fly' ? 1.7 : .5; for (let k = 0; k < a.count; k++) { const y = -b[k * 3 + 1], x = b[k * 3]; a.setX(k, x * (.62 + y * .2)); a.setZ(k, -Math.sin(Math.min(y, 1.3) / 1.3 * 1.57) * .52 + x * x * .22 - y * .1 * w - Math.abs(s(p * 3.2 + y * 1.3 + x)) * .1 * y * w); } a.needsUpdate = true; this.capeG.computeVertexNormals(); }
    this.face3d(t, p, emo, talk, lead);
  }
  face3d(t, p, emo, talk, lead) {
    const s = Math.sin, F = FACE[emo] || FACE.neutral, w = s(p * 15) + s(p * 9.7) * .7, open = this.lite ? (emo === 'shocked' ? 1 : 0) : talk ? (w > .75 ? 2 : w > -.15 ? 1 : 0) : emo === 'shocked' ? 1 : 0;
    const blink = (p % 3.1) < .13, sac = Math.floor(p / 1.3), gx = this.lookYaw && !talk ? this.lookYaw * .7 : (rng(sac * 7 + 3)() - .5) * .22, gy = emo === 'sad' ? -.14 : (rng(sac * 5 + 1)() - .5) * .1;
    const tired = this.lite && emo === 'neutral' ? this.sleepy : 0;
    for (const e of this.eyes) { if (blink) e.set(.34, .1, 0); else e.set(F.up + tired, F.low, F.tilt); e.look(gx, gy); }
    for (const [k, b] of this.brows.entries()) { const d = k ? 1 : -1; b.position.set(d * .56, .69 + F.by + (talk && !this.lite ? s(p * 3.3) * .02 : 0), 1.0 - F.by * .4); b.rotation.z = d * F.br; }
    if (this.tears) this.tears.forEach((o, k) => { const u = (t * .8 + k * .5) % 1; o.visible = emo === 'sad'; o.position.set((k ? 1 : -1) * (.62 + u * .1), -.24 - u * .62, 1.12 - u * u * .34); o.scale.setScalar(.6 + Math.min(1, u * 4) * .5); });
    const key = emo + open; if (key !== this.faceKey) { paintMouth(this.patch.g, emo, open, this.faceOpt); this.patch.t.needsUpdate = true; this.faceKey = key; }
  }
  book() { if (this.bk) return; this.bk = new THREE.Group(); this.torso.add(this.bk); this.bk.position.set(0, .72, 1.62); this.bk.rotation.x = -.75; this.bk.scale.setScalar(.88); for (const s of [-1, 1]) { const c = mesh(rbox(.85, .16, 1.15, .07), clay('#a8323f'), s * .42, 0, 0, this.bk); c.rotation.z = s * .22; const q = mesh(rbox(.76, .16, 1.04, .07), clay('#f8efdc'), s * .4, .07, 0, this.bk); q.rotation.z = s * .22; } }
}

export class Dragon {
  constructor(a) {
    this.kind = 'dragon'; this.spec = a; this.phase = rng(hash(a.name))() * 6; this.size = a.age === 'child' ? .55 : { short: .8, tall: 1.12 }[a.height] || 1;
    const dark = a.outfit === 'black' || !COLOR[a.outfit], c = dark ? '#4b4668' : color(a.outfit), m = clay(c, { roughness: .42 }), belly = clay(dark ? '#9a8bb0' : shade(c, 1.45)), sp = clay(dark ? '#7a4fc0' : shade(c, .6)), horn = clay('#f1e4c6');
    this.root = new THREE.Group(); const b = this.body = new THREE.Group(); b.scale.setScalar(this.size); this.root.add(b);
    this.core = new THREE.Group(); this.core.position.y = 2.9; b.add(this.core); const C = this.core;
    mesh(ell(3.3, 3, 5.2, 34), m, 0, 0, 0, C); mesh(ell(2.6, 2.4, 4.6, 26), belly, 0, -.42, .22, C);
    for (let i = 0; i < 4; i++) mesh(drop(.36, .85), sp, 0, 1.72 - Math.abs(i - 1.4) * .16, 1.5 - i * 1.05, C);
    this.seat = new THREE.Group(); this.seat.position.set(0, 1.6, .9); C.add(this.seat);
    const chain = (n, z, step, w0, w1, up) => { let par = C; const out = []; for (let i = 0; i < n; i++) { const g = new THREE.Group(); g.position.set(0, i ? 0 : up, i ? step : z); par.add(g); const w = lerp(w0, w1, i / (n - 1)); mesh(ell(w, w, Math.abs(step) * 1.75, 20), m, 0, 0, step / 2, g); mesh(drop(w * .22, w * .55, 10), sp, 0, w * .62, step / 2, g); out.push(g); par = g; } return out; };
    this.neck = chain(4, 1.9, .92, 1.75, 1.3, .5); this.tailc = chain(7, -2.1, -1.05, 1.7, .45, .05);
    const tip = mesh(drop(.6, 1.3), sp, 0, 0, -1.5, this.tailc[6]); tip.rotation.x = -Math.PI / 2; tip.scale.x = .5;
    const h = this.head = new THREE.Group(); h.position.z = .95; this.neck[3].add(h);
    mesh(ell(2.5, 2.1, 2.2, 32), m, 0, .35, .4, h); mesh(ell(1.75, 1.05, 1.75, 26), m, 0, .02, 1.5, h);
    this.jaw = new THREE.Group(); this.jaw.position.set(0, -.3, .6); h.add(this.jaw); mesh(ell(1.55, .55, 1.95, 22), belly, 0, -.12, .8, this.jaw); mesh(ell(.8, .16, 1.3, 14), clay('#e2475a'), 0, .14, .85, this.jaw);
    this.eyes = [-1, 1].map(s => new Eye(h, [s * .68, .82, 1.02], .5, s, { lid: shade(c, .86), iris: color(a.eyes, dark ? '#f7b52a' : '#38d07c'), slit: true, yaw: .5 }));
    this.brows = [-1, 1].map(s => { const g = brow(h, s, sp, .13); g.position.set(s * .72, 1.4, 1.12); return g; });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) mesh(ell(.48 - i * .075, .4, .48 - i * .075, 14), horn, s * (.62 + i * .07), 1.3 + i * .2, -.15 - i * .24, h);
      mesh(ell(.2, .16, .16, 10), clay('#17131f'), s * .3, .28, 2.26, h, false); const e = mesh(drop(.26, .9), sp, s * 1.4, .55, -.1, h); e.rotation.z = -s * 1.2; e.scale.z = .5;
      for (let i = 0; i < 3; i++) { const q = mesh(drop(.1, .3, 8), horn, s * (.6 - i * .12), -.4, 1.5 + i * .32, h); q.rotation.x = Math.PI; }
    }
    this.legs = [[-1, 1.4], [1, 1.4], [-1, -1.4], [1, -1.4]].map(([s, z]) => { const p = new THREE.Group(); p.position.set(s * 1.25, -.5, z); C.add(p); mesh(ell(1.3, 1.8, 1.5, 20), m, 0, -.5, 0, p); mesh(cap(.42, .8, 16), m, 0, -1.4, .08, p); mesh(ell(1.15, .7, 1.4, 18), m, 0, -2.1, .28, p); for (let i = -1; i < 2; i++) mesh(ell(.24, .26, .34, 10), horn, i * .32, -2.22, .92, p); return p; });
    const mem = new THREE.MeshStandardMaterial({ color: dark ? '#9a5fd0' : shade(c, 1.3), roughness: .55, side: 2 });
    const fan = (pts, s) => { const sh = new THREE.Shape(); sh.moveTo(0, 0); for (const q of pts) q.length === 2 ? sh.lineTo(q[0], q[1]) : sh.quadraticCurveTo(...q); const g = new THREE.ExtrudeGeometry(sh, { depth: .06, bevelEnabled: false, curveSegments: 10 }); g.rotateX(-Math.PI / 2); g.scale(s, 1, 1); return g; };
    const flip = g => { const i = g.attributes.position; for (let k = 0; k < i.count; k++) i.setZ(k, i.getZ(k)); g.computeVertexNormals(); return g; };
    this.wings = [-1, 1].map(s => { const p = new THREE.Group(); p.position.set(s * 1.15, 1.05, 1); C.add(p); const b1 = mesh(cap(.22, 3.7, 12), m, s * 2, 0, 0, p); b1.rotation.z = Math.PI / 2; mesh(ell(.62, .62, .62, 14), m, s * 4, 0, 0, p);
      mesh(flip(fan([[4, 0], [3.7, 3.8], [2, 2.7, 0, 3.1]], s)), mem, 0, -.03, 0, p); const q = new THREE.Group(); q.position.x = s * 4; p.add(q); const b2 = mesh(cap(.17, 4, 12), m, s * 2.1, 0, -.4, q); b2.rotation.set(0, s * .19, Math.PI / 2);
      mesh(flip(fan([[4.3, .85], [3, 2, 2.5, 3.3], [1, 2.8, -.4, 3.8]], s)), mem, 0, -.03, 0, q); mesh(drop(.2, .7), horn, 0, .45, .1, q); return { p, q, s }; });
    bake(this.root, [b, C, this.seat, ...this.neck, ...this.tailc, h, this.jaw, ...this.legs, ...this.wings.flatMap(w => [w.p, w.q])]);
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
    const bl = (p % 3.4) < .13, low = emotion === 'sad' || emotion === 'scared'; if (low && !fly) this.head.rotation.x += .16;
    this.wings.forEach(w => { w.p.rotation.order = 'ZYX'; w.p.rotation.x = fly ? -.3 : -1.05; }); this.eyes.forEach(e => { bl ? e.set(.34, .1, 0) : e.set(wild ? -.1 : low ? -.22 : -.36, .95, wild ? .36 : low ? -.36 : .1); e.look(0, 0); }); this.brows.forEach((g, i) => { g.rotation.z = (i ? 1 : -1) * (wild ? .5 : low ? -.45 : .18); });
  }
}

export class Beast {
  constructor(a) {
    this.kind = 'animal'; this.phase = rng(hash(a.name))() * 6; this.size = 1; const c = color(a.outfit, '#c98a4b'), m = clay(c, { roughness: .6 }), d = clay(shade(c, .68)), l = clay(shade(c, 1.45)), k = clay('#1c1720', { roughness: .2 });
    this.root = new THREE.Group(); const b = this.body = new THREE.Group(); this.root.add(b); mesh(ell(1.7, 1.55, 2.3, 26), m, 0, 1.3, -.1, b); mesh(ell(1.25, 1.15, 1.6, 20), l, 0, 1.12, .28, b);
    this.legs = [[-1, .55], [1, .55], [-1, -.75], [1, -.75]].map(([s, z]) => { const p = new THREE.Group(); p.position.set(s * .5, .95, z); b.add(p); mesh(cap(.24, .5, 14), m, 0, -.35, 0, p); mesh(ell(.56, .36, .7, 14), d, 0, -.76, .1, p); return p; });
    const h = this.head = new THREE.Group(); h.position.set(0, 2.55, .85); b.add(h); mesh(ell(2.1, 1.85, 1.75, 34), m, 0, 0, 0, h);
    for (const s of [-1, 1]) { mesh(ell(.62, .5, .5, 16), l, s * .22, -.36, .84, h); const e = mesh(drop(.36, .85, 14), d, s * .74, .98, -.08, h); e.scale.z = .6; e.rotation.z = -s * .35; } mesh(ell(.34, .26, .24, 14), k, 0, -.13, 1.03, h); mesh(ell(.3, .24, .16, 12), clay('#ee6a7c'), 0, -.6, .84, h);
    this.eyes = [-1, 1].map(s => new Eye(h, [s * .42, .22, .6], .33, s, { lid: shade(c, .86), iris: color(a.eyes, '#5a3418') }));
    this.tl = new THREE.Group(); this.tl.position.set(0, 1.55, -1.15); b.add(this.tl); for (let i = 0; i < 5; i++) mesh(ell(.4 - i * .035, .4 - i * .035, .45, 12), i > 3 ? l : m, 0, i * i * .07, -.05 - i * .24, this.tl);
    bake(this.root, [b, ...this.legs, h, this.tl]);
  }
  headPos(v) { return this.head.getWorldPosition(v); }
  pose({ t, action, emotion }) { const p = t + this.phase, s = Math.sin, mv = ['walk', 'run', 'fight', 'cheer'].includes(action), F = FACE[emotion] || FACE.neutral; this.root.position.copy(this.home); this.root.rotation.y = this.face + .3; this.legs.forEach((g, i) => g.rotation.x = mv ? s(p * 9 + (i % 3 ? Math.PI : 0)) * .6 : 0); this.body.position.y = mv ? Math.abs(s(p * 9)) * .2 : 0; this.tl.rotation.y = s(p * 10) * .5; this.head.rotation.z = s(p * 1.8) * .12; const bl = (p % 2.9) < .12; this.eyes.forEach(e => { bl ? e.set(.34, .1, 0) : e.set(F.up - .15, F.low, F.tilt); e.look(0, 0); }); }
}
