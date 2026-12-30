import * as THREE from './vendor/three.module.js';
import { glow, mesh, lerp, clamp } from './util.js';

const P = { // partículas: quantidade, cor(es), tamanho
  fire: { n: 90, c: ['#ff5a1f', '#ffb02e', '#ffe27a'], s: .22 }, sparkles: { n: 60, c: ['#fff3a8', '#ffffff', '#ffd34d'], s: .13 }, rain: { n: 260, c: ['#a9c8ff'], s: .05 },
  snow: { n: 170, c: ['#ffffff'], s: .11 }, smoke: { n: 34, c: ['#6b6b78', '#4c4c5a'], s: .7 }, dark: { n: 80, c: ['#7a1230', '#2a0a1c', '#c4183c'], s: .12 }, magic: { n: 80, c: ['#6fd8ff', '#b48cff', '#ffffff'], s: .1 }, hearts: { n: 24, c: ['#ff6b9d', '#ff9dbf'], s: .24 },
};
const heart = () => { const h = new THREE.Shape(); h.moveTo(0, -.75); h.bezierCurveTo(-1.3, .2, -.75, 1.05, 0, .4); h.bezierCurveTo(.75, 1.05, 1.3, .2, 0, -.75); return new THREE.ExtrudeGeometry(h, { depth: .3, bevelEnabled: true, bevelSize: .1, bevelThickness: .1, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -.15); };
export class Effects {
  constructor(type, scene, r, o) {
    this.type = type; this.o = o; this.g = new THREE.Group(); scene.add(this.g); this.bolts = [];
    const d = P[type];
    if (d) {
      this.d = d; const lit = ['smoke', 'snow', 'rain'].includes(type);
      const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: type === 'smoke' ? .38 : type === 'rain' ? .5 : .95, toneMapped: lit });
      const geo = type === 'rain' ? new THREE.BoxGeometry(.6, 16, .6) : type === 'smoke' ? new THREE.SphereGeometry(.6, 14, 10) : type === 'hearts' ? heart() : new THREE.SphereGeometry(.62, 10, 8);
      this.im = new THREE.InstancedMesh(geo, m, d.n); this.im.frustumCulled = false; this.q = [];
      const c = new THREE.Color();
      for (let i = 0; i < d.n; i++) { this.q.push([r(), r(), r(), r(), r()]); this.im.setColorAt(i, c.set(d.c[i % d.c.length])); }
      this.g.add(this.im);
      if (['fire', 'magic', 'dark'].includes(type)) { this.l = new THREE.PointLight(d.c[0], 60, 22); this.l.position.set(0, 3, 2.5); this.g.add(this.l); }
    }
    if (type === 'lightning') {
      this.times = [.12, .55, 1.25, 2.1, 3.2, 4.4, 5.6].map(x => x + r() * .15);
      this.times.forEach((_, k) => { const b = new THREE.Group(), m = glow('#cfe4ff', 5); let x = (k % 2 ? 1 : -1) * (2.6 + r() * 3.5), y = 21, z = -5 - r() * 5; while (y > 0) { const nx = x + (r() - .5) * 2.4, ny = y - 1.5 - r(), v = new THREE.Vector3(nx - x, ny - y, 0), L = v.length(); const s = mesh(new THREE.BoxGeometry(.17, L * 1.05, .17), m, (x + nx) / 2, (y + ny) / 2, z, b, false); s.rotation.z = Math.atan2(v.y, v.x) - Math.PI / 2; if (r() < .35) { const f = mesh(new THREE.BoxGeometry(.08, 1.9, .08), m, nx + .6, ny - .6, z, b, false); f.rotation.z = .8; } x = nx; y = ny; } b.visible = false; this.g.add(b); this.bolts.push(b); });
    }
    this.M = new THREE.Object3D();
  }
  flash(t) { return this.type === 'lightning' ? Math.max(0, ...this.times.map(a => t >= a ? Math.exp(-(t - a) * 9) : 0)) : 0; }
  shake(t) { return this.type === 'lightning' ? this.flash(t) * .16 : this.type === 'dark' || this.type === 'fire' ? .02 : 0; }
  update(t) {
    this.bolts.forEach((b, i) => { const k = t - this.times[i]; b.visible = k >= 0 && k < .2 && !(k > .07 && k < .1); });
    if (!this.im) return;
    const T = this.type, s = this.d.s, fy = this.o.flying ? 6 : 0, lead = this.o.actors[0]?.root.position;
    this.q.forEach(([a, b, c, d, e], i) => {
      const o = this.M; let k = (t * (.35 + d * .5) + e) % 1, z = s;
      if (T === 'rain') { k = (t * (2 + d * .5) + e) % 1; o.position.set((a - .5) * 20, 14 - k * 15, (b - .5) * 20); }
      else if (T === 'snow') { k = (t * (.09 + d * .06) + e) % 1; o.position.set((a - .5) * 18 + Math.sin(t + i) * .5, 13 - k * 14, 4.5 - b * 16); }
      else if (T === 'fire') { const sd = i % 2 ? 1 : -1; o.position.set(sd * (3.6 + a * 4) + Math.sin(t * 5 + i) * .2, k * (3 + c * 3), -5 + b * 5); z = s * (1.5 - k * 1.4) * (1 + c); }
      else if (T === 'smoke') { o.position.set((a - .5) * 14, k * 4 + fy, -5 + b * 5); z = s * (1 + k * 1.8); }
      else if (T === 'sparkles' || T === 'hearts') { o.position.set((a - .5) * 8, .6 + b * 6 + k * 1.2 + fy, (c - .5) * 5 + .5); z = s * Math.sin(k * Math.PI) * (.7 + d); }
      else { const an = a * 6.283 + t * (1.4 + d * 2), R = T === 'dark' ? lerp(5, .6, k) : lerp(.5, 3.2, k); o.position.set((lead?.x || 0) + Math.cos(an) * R, .3 + b * 5.5 + (T === 'magic' ? k * 1.2 : 0) + fy, Math.sin(an) * R); z = s * Math.sin(k * Math.PI) * (.8 + c); }
      if (T === 'hearts') o.rotation.set(0, Math.sin(t * 2 + i) * .6, Math.sin(t * 1.3 + i) * .3); else o.rotation.set(T === 'rain' ? 0 : t * 2 + i, T === 'rain' ? 0 : i, T === 'rain' ? .06 : .78); o.scale.setScalar(Math.max(z, .001)); o.updateMatrix(); this.im.setMatrixAt(i, o.matrix);
    });
    this.im.instanceMatrix.needsUpdate = true; if (this.l) this.l.intensity = 60 + Math.sin(t * 17) * 14 + Math.sin(t * 29) * 9;
  }
}
