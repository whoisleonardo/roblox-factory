// Figurantes: gente (ou bicho) vivendo a cena atrás dos personagens principais.
import * as THREE from './vendor/three.module.js';
import { Human, Beast, Dragon } from './actors.js';
import { lerp, clamp } from './util.js';

const pick = (r, a) => a[Math.floor(r() * a.length)];
const HAIR = ['black', 'brown', 'brown', 'blonde', 'ginger', 'gray', 'black'], SKIN = ['light', 'tan', 'brown', 'dark', 'pale'], CUT = { female: ['long', 'bun', 'ponytail', 'curly', 'braid', 'short'], male: ['short', 'spiky', 'curly', 'short', 'bald'] };
const WEAR = {
  students: r => ({ outfit: pick(r, ['navy', 'black', 'navy']), outfitStyle: pick(r, ['uniform', 'jacket']), trim: 'silver', role: 'student' }),
  soldiers: r => ({ outfit: pick(r, ['silver', 'gray', 'navy', 'red']), outfitStyle: 'armor', role: 'soldier', accessories: r() < .3 ? ['cape'] : [] }),
  guards: r => ({ outfit: 'navy', trim: 'gold', outfitStyle: 'armor', role: 'soldier', gender: 'male' }),
  villagers: r => ({ outfit: pick(r, ['green', 'brown', 'orange', 'teal', 'red', 'yellow', 'purple', 'white']), outfitStyle: pick(r, ['casual', 'casual', 'dress', 'robe', 'jacket']), accessories: r() < .3 ? [pick(r, ['hat', 'beard', 'glasses', 'headband'])] : [] }),
  nobles: r => ({ outfit: pick(r, ['purple', 'red', 'navy', 'gold', 'teal', 'white']), trim: 'gold', outfitStyle: pick(r, ['suit', 'dress', 'robe']), accessories: r() < .4 ? [pick(r, ['necklace', 'cape', 'mustache'])] : [] }),
  children: r => ({ age: 'child', outfit: pick(r, ['yellow', 'orange', 'pink', 'blue', 'green']), outfitStyle: 'casual' }),
  monsters: () => ({ kind: 'monster', outfit: 'black' }),
};

function person(kind, r, i) {
  if (kind === 'animals') return new Beast({ name: 'bicho' + i, outfit: pick(r, ['brown', 'gray', 'orange', 'white']) });
  const w = WEAR[kind](r), gender = w.gender || (w.outfitStyle === 'dress' ? 'female' : w.outfitStyle === 'suit' ? 'male' : r() < .5 ? 'female' : 'male');
  const h = new Human({ name: 'figurante' + i + r().toFixed(4), kind: 'human', skin: pick(r, SKIN), hairColor: pick(r, HAIR), hairStyle: pick(r, CUT[gender]), eyes: 'brown', height: pick(r, ['short', 'average', 'tall', 'average']), accessories: [], ...w, gender });
  h.lite = true; return h;
}

export class Crowd {
  constructor(spec, env, r, scene, actors, flying) {
    this.list = []; this.go = []; this.scene = scene;
    let kind = spec.crowd || 'auto';
    if (flying || kind === 'none' || (kind === 'auto' && !env.crowd?.length)) { if (flying) this.escort(r, spec); return; }
    if (kind === 'dragons') { this.escort(r, spec, true); kind = 'auto'; if (!env.crowd?.length) return; }
    const mood = spec.crowdMood && spec.crowdMood !== 'auto' ? spec.crowdMood : env.mood || 'life';
    const named = kind !== 'auto', groups = named ? [kind] : env.crowd;
    let n = Math.max(named ? 6 : 0, env.few ?? 4); if (['cheer', 'panic', 'fight', 'march'].includes(mood)) n = Math.max(n, 8);
    n = Math.min(n, HIGH ? 12 : 6); if (kind === 'animals') n = Math.min(n, 3);
    const seats = mood === 'life' || mood === 'watch' ? (env.seats || []).slice() : [], bigs = actors.filter(a => a.kind === 'dragon');
    const taken = actors.map(a => [a.home.x, a.home.z, a.kind === 'dragon' ? 4.4 : 1.7]);
    const free = (x, z, m = 1.35) => taken.every(([a, b, q]) => Math.hypot(a - x, b - z) > Math.max(q, m)) && !(env.solid || []).some(o => x > o[0] - .75 && x < o[1] + .75 && z > o[2] - .75 && z < o[3] + .75);
    const [zn, zf] = env.lane ? [env.lane[1], env.lane[2]] : [-4.4, env.minz ?? -11], xm = env.lane ? 1.7 : Math.min(8.6, (env.bound || 12) - .4);
    const spot = (m) => { for (let k = 0; k < 60; k++) { const z = lerp(zn, zf, r()), w = Math.min(xm, 2.6 + -z * .62), x = (r() * 2 - 1) * w; if (Math.abs(x) < 1.9 && z > -5.6 && !env.lane) continue; if (free(x, z, m)) { taken.push([x, z, 1.35]); return [x, z]; } } return null; };
    const add = (h, x, z, face) => { h.home = new THREE.Vector3(x, 0, z); h.face = face; h.index = 1; scene.add(h.root); this.list.push(h); return h; };
    const still = (h, action, emotion = 'neutral', lead = false) => { h.index = lead ? 0 : 1; this.go.push((t, dur) => h.pose({ t, dur, action, emotion, n: 2 })); };
    // caminha entre dois pontos, virando na ponta
    const stroll = (h, x0, x1, z, sp, action = 'walk', emotion = 'neutral') => { const L = Math.abs(x1 - x0) || 1, off = r() * L * 2; this.go.push((t, dur) => { h.home.set(0, 0, z); h.pose({ t, dur, action, emotion, n: 2 }); const u = (off + t * sp) % (2 * L), f = u < L; h.root.position.x = x0 + (x1 - x0) * (f ? u / L : 2 - u / L); h.root.position.z = z; h.root.rotation.y = (f === x1 > x0 ? 1 : -1) * Math.PI / 2; }); };
    const towards = (x, z) => clamp(Math.atan2(-x, 1.5 - z), -1.5, 1.5);
    let i = 0; const make = () => person(pick(r, groups), r, i++);
    if (env.lineup && !['panic', 'fight'].includes(mood)) { const [xs, z, q] = env.lineup; for (const x of xs) for (let k = 0; k < (HIGH ? 2 : 1); k++) { const h = person('guards', r, i++); add(h, x, z + k * q, x > 0 ? -.5 : .5); still(h, 'idle2'); if (!h.held) h.hold?.('sword'); } }
    if (mood === 'march') { const h0 = Math.ceil(n / 2); for (let k = 0; k < n; k++) { const row = Math.floor(k / 3), h = add(make(), 0, 0, 0), x = (k % 3 - 1) * 1.9 - 5.2, z = -4.4 - row * 2.1; this.go.push((t, dur) => { h.home.set(x, 0, z); h.phase = 0; h.pose({ t, dur, action: 'walk', emotion: 'determined', n: 2 }); h.root.position.set(x + t * 1.5, 0, z); h.root.rotation.y = Math.PI / 2; }); } return; }
    if (mood === 'panic') { for (let k = 0; k < n; k++) { const h = add(make(), 0, 0, 0), dir = k % 2 ? 1 : -1, z = lerp(zn - .4, zf, k / n), sp = 4 + r() * 2.4, x0 = -dir * (4 + r() * 9); this.go.push((t, dur) => { h.home.set(0, 0, z); h.pose({ t, dur, action: 'run', emotion: 'scared', n: 2 }); const x = x0 + dir * t * sp; h.root.position.set(((x + 13) % 26 + 26) % 26 - 13, 0, z); h.root.rotation.y = dir * Math.PI / 2; }); } return; }
    if (mood === 'fight') { for (let k = 0; k < Math.floor(n / 2); k++) { const s = spot(3); if (!s) break; const a = add(person(pick(r, groups), r, i++), s[0] - 1.25, s[1], Math.PI / 2 - .2), foe = spec.crowd === 'monsters' || r() < .35 && spec.crowd !== 'students' ? 'monsters' : pick(r, groups), b = add(person(foe, r, i++), s[0] + 1.25, s[1], -Math.PI / 2 + .2); b.index = 0; a.hold?.('sword'); if (b.kind === 'human') b.hold?.('sword'); for (const h of [a, b]) this.go.push((t, dur) => { const x = h.home.x; h.pose({ t, dur, action: 'fight', emotion: 'angry', n: 2 }); h.root.position.x = x + Math.sin(t * 2.4 + h.phase) * .2; h.root.rotation.y = h.face; }); } return; }
    if (mood === 'cheer' || mood === 'watch') { for (let k = 0; k < n; k++) { const s = spot(); if (!s) break; const h = add(make(), s[0], s[1], towards(...s)); still(h, mood === 'cheer' ? (k % 3 ? 'cheer' : 'idle2') : 'idle2', mood === 'cheer' ? 'happy' : spec.emotion === 'happy' ? 'happy' : pick(r, ['shocked', 'suspicious', 'neutral', 'scared'])); } return; }
    // vida normal do lugar: sentados, duplas conversando e gente passando
    for (const s of seats.sort(() => r() - .5).slice(0, Math.max(2, n))) { const h = add(make(), s[0], s[1], s[2]); taken.push([s[0], s[1], 1.3]); still(h, 'sit'); if (r() < .5) h.book?.(); }
    let left = n - this.list.length, tries = 0;
    while (left > 0 && tries++ < 20) {
      const q = r();
      if (q < .45 && left > 1) { const s = spot(2.4); if (!s) continue; const a = add(make(), s[0] - .95, s[1], 1.05), b = add(make(), s[0] + .95, s[1], -1.05); still(a, 'talk', pick(r, ['happy', 'neutral', 'smirk']), true); still(b, 'talk', pick(r, ['happy', 'neutral', 'shocked'])); left -= 2; }
      else if (q < .8) { const z = lerp(zn - .8, zf, r()); let x0 = -xm, x1 = xm; if (!env.lane) { const cx = (r() < .5 ? -1 : 1) * xm * .6; if (!free(cx, z)) continue; x0 = x1 = cx; while (x0 > -xm && free(x0 - .5, z, 1)) x0 -= .5; while (x1 < xm && free(x1 + .5, z, 1)) x1 += .5; if (x1 - x0 < 2.5) continue; } const h = add(make(), x0, z, 0); if (h.kind !== 'animal' && r() < .3) h.hold?.(pick(r, ['box', 'letter', 'flower', 'map'])); taken.push([(x0 + x1) / 2, z, .8]); stroll(h, x0, x1, z, 1.3 + r() * .7); left--; }
      else { const s = spot(); if (!s) continue; const h = add(make(), s[0], s[1], towards(...s) * .6 + (r() - .5)); still(h, 'idle2', pick(r, ['neutral', 'happy', 'suspicious'])); left--; }
    }
  }
  // dragões ao longe, dando escala ao céu
  escort(r, spec, ground) {
    for (let k = 0; k < (HIGH ? 3 : 1); k++) { const d = new Dragon({ name: 'dragao' + k, outfit: pick(r, ['red', 'green', 'blue', 'brown', 'purple']), eyes: 'gold' }); const side = k % 2 ? 1 : -1, x = side * (11 + r() * 9), y = (ground ? 12 : 1) + r() * 7, z = -20 - r() * 16; d.home = new THREE.Vector3(x, y - 6, z); d.face = ground ? -side * 1.2 : .35; this.scene.add(d.root); this.list.push(d); this.go.push((t, dur) => { d.pose({ t, dur, action: 'fly', emotion: 'neutral' }); d.root.position.x += ground ? -side * t * 3 : 0; }); }
  }
  update(t, dur) { this.go.forEach(f => f(t, dur)); }
}
