// Motor de animação: monta cada cena em 3D (bonecos em bloco) a partir de uma descrição em JSON.
// Tudo é função do tempo t, então o mesmo pedido gera sempre o mesmo vídeo.
import * as THREE from './vendor/three.module.js';
import { buildPlace, isPlace } from './places.js';
import { Crowd } from './crowd.js';
import { Human, Dragon, Beast } from './actors.js';
import { Effects } from './effects.js';
import { rng, hash, ease, lerp, clamp } from './util.js';

let renderer, scene, camera, W, H, shot, out, octx, small, sctx;

// alta = placa de vídeo (mais sombra, relevo, brilho e suavização); baixa = processador
window.setup = (w, h, high = false) => {
  W = w; H = h; globalThis.HIGH = high;
  if (renderer) { renderer.dispose(); renderer.forceContextLoss(); }
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(high ? 1.5 : 1);
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  (document.getElementById('palco') || document.body).replaceChildren(renderer.domElement);
  {
    out = new OffscreenCanvas(w, h); octx = out.getContext('2d', { alpha: false }); octx.imageSmoothingQuality = 'high';
    small = new OffscreenCanvas(w >> 2, h >> 2); sctx = small.getContext('2d');
  }
  return true;
};
window.gpuName = () => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); };

const LIGHT = {
  day:    { top: '#2f7fe0', bot: '#bfe4ff', sun: '#fff1d6', si: 3.0, amb: '#bcd4ff', ground: '#8a7a66', ai: 1.7, fog: '#bfe0f7', dir: [6, 11, 8] },
  sunset: { top: '#4b3a8c', bot: '#ffab6b', sun: '#ffb46b', si: 3.1, amb: '#d9a6d8', ground: '#7a4a42', ai: 1.5, fog: '#f0a37a', dir: [-8, 6, 7] },
  night:  { top: '#0b1238', bot: '#3c4f9c', sun: '#cfdcff', si: 2.7, amb: '#8ea2ea', ground: '#4a4a72', ai: 2.5, fog: '#1c2654', dir: [5, 10, 7] },
  storm:  { top: '#23283d', bot: '#6b7698', sun: '#dbe4fb', si: 2.5, amb: '#a3afd2', ground: '#565a70', ai: 2.3, fog: '#3a4159', dir: [-5, 10, 7] },
};

function skyDome(l) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'), k = g.createLinearGradient(0, 0, 0, 256);
  k.addColorStop(0, l.top); k.addColorStop(.42, l.top); k.addColorStop(.56, l.bot); k.addColorStop(1, l.bot);
  g.fillStyle = k; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.SphereGeometry(180, 24, 24),
    new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, toneMapped: false }));
}

function dispose(root) {
  root.traverse(o => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) if (m) { if (!m.map?.userData.keep) m.map?.dispose(); m.dispose(); }
  });
}

window.loadShot = (spec) => {
  if (scene) { dispose(scene); scene.environment?.dispose(); }
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(38, W / H, .1, 400);
  const r = rng(hash(spec.seed + ''));
  const time = LIGHT[spec.time] ? spec.time : 'day';
  const l = LIGHT[time];
  scene.add(skyDome(l));
  const flying = spec.action === 'fly';
  // 'sky' é só para voo: sem dragão, ninguém fica parado no ar
  const place = flying ? 'sky' : spec.place === 'sky' || !isPlace(spec.place) ? 'mountain' : spec.place;
  const env = buildPlace(place, time, rng(hash(place + spec.placeSeed)));
  scene.add(env.group);
  scene.fog = new THREE.Fog(env.indoor ? env.fog : l.fog, env.indoor ? 30 : 34, env.indoor ? 90 : 150);
  scene.add(new THREE.HemisphereLight(env.indoor ? (time === 'day' ? '#fff0dc' : '#d8c6e6') : l.amb, env.indoor ? '#7a6052' : l.ground, env.indoor ? 1.9 : l.ai));
  const sun = new THREE.DirectionalLight(env.indoor ? (time === 'day' ? '#ffe9c8' : '#ffc98f') : l.sun, env.indoor ? 2.6 : l.si);
  sun.position.set(...l.dir).multiplyScalar(2);
  sun.castShadow = true; sun.shadow.mapSize.set(HIGH ? 3072 : 1024, HIGH ? 3072 : 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 17, bottom: -11, near: 1, far: 64 });
  scene.add(sun, sun.target);
  // luz de recorte por trás: separa o boneco do fundo
  const rim = new THREE.DirectionalLight(time === 'night' || time === 'storm' ? '#9db8ff' : '#ffffff', 1.9);
  rim.position.set(-6, 9, -10); scene.add(rim);

  if (HIGH) { // luz do céu refletida nos materiais
    const pm = new THREE.PMREMGenerator(renderer), s2 = new THREE.Scene(); s2.add(skyDome(env.indoor ? { top: '#6a5a66', bot: '#c9a988' } : l));
    scene.environment = pm.fromScene(s2, .04).texture; scene.environmentIntensity = .38; dispose(s2); pm.dispose();
  }

  const cast = spec.actors.slice(0, 4);
  const people = cast.filter(a => a.kind !== 'dragon');
  const dragons = cast.filter(a => a.kind === 'dragon');
  const actors = [];
  const n = people.length;
  const gap = n === 2 ? 1.75 : 2.5;
  people.forEach((a, i) => {
    const A = a.kind === 'animal' ? new Beast(a) : new Human(a);
    let x = n === 1 ? 0 : (i - (n - 1) / 2) * gap * (n === 2 ? 2 : 1);
    if (n === 2) x = i ? 1.6 : -1.6;
    if (dragons.length && !flying && n === 1) x = -1.7;
    if (n === 2 && spec.action === 'fight') x *= 1.4;
    A.home = new THREE.Vector3(x, 0, n >= 3 && i === 1 ? .9 : 0);
    A.face = n === 1 ? (dragons.length ? .45 : 0) : clamp(-x * .24, -.6, .6);
    if (n === 2 && (spec.action === 'fight' || spec.action === 'argue')) A.face = i ? -1.05 : 1.05;
    A.index = i; actors.push(A); scene.add(A.root);
  });
  dragons.forEach((a, i) => {
    const D = new Dragon(a);
    if (flying) {
      D.home = new THREE.Vector3(i ? 5.5 : 0, i ? 1.6 : 0, i ? -7 : 0); D.face = .35;
    } else if (n) {
      D.home = new THREE.Vector3(dragons.length > 1 ? (i ? 5 : -4.8) : n > 1 ? .4 : 3.5, 0, (n > 1 ? -8 : -7) * Math.max(.75, D.size) - i); D.face = dragons.length > 1 ? (i ? -.4 : .4) : -.35;
    } else {
      D.home = new THREE.Vector3(dragons.length > 1 ? (i ? 3.4 : -3.2) : 0, 0, -3.4 - i * 2.4); D.face = dragons.length > 1 ? (i ? -.35 : .35) : .3;
    }
    D.index = i; actors.push(D); scene.add(D.root);
  });
  if (flying && dragons.length) {        // montaria: a primeira pessoa vai no dragão
    const d = actors.find(a => a.kind === 'dragon');
    actors.filter(a => a.kind === 'human').forEach((h, i) => {
      scene.remove(h.root); d.seat.add(h.root); h.root.scale.setScalar(.62 / d.size);
      h.home.set(0, 0, -i * 1.6); h.face = 0; h.riding = true;
    });
  }
  if (spec.prop && spec.prop !== 'none' && spec.action !== 'read') actors.find(a => a.kind === 'human')?.hold(spec.prop);
  // quem não fala vira o rosto para quem fala
  const people3 = actors.filter(a => a.kind === 'human');
  people3.slice(1).forEach(a => { const d = people3[0].home.clone().sub(a.home); a.lookYaw = clamp(Math.atan2(d.x, d.z) - a.face, -.45, .45); });
  const crowd = new Crowd(spec, env, rng(hash('gente' + spec.seed)), scene, actors, flying);
  // sombra de contato: assenta os pés no chão
  if (!flying) for (const a of [...actors, ...crowd.list]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, toneMapped: false })); b.rotation.x = -Math.PI / 2; b.scale.set(a.kind === 'dragon' ? 8 : 3.6, a.kind === 'dragon' ? 11 : 2.8, 1); b.renderOrder = 1; scene.add(b); a.blob = b; }
  const fx = new Effects(spec.effect, scene, r, { time, indoor: env.indoor, actors, flying });
  const dur = spec.duration;
  // planos longos ganham um segundo enquadramento, no ritmo de ~2 s por corte
  const cams = [spec.camera];
  if (dur > 3.4) cams.push({ wide: 'medium', closeup: 'medium', medium: 'closeup', low: 'closeup', orbit: 'closeup', push: 'wide' }[spec.camera] || 'closeup');
  if (dur > 6.2) cams.push('low');
  shot = { spec, env, actors, crowd, fx, sun, dur, cams, r0: r(), side: r() < .5 ? -1 : 1, si: l.si };
  return true;
};

let blobTex;
function blob() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), k = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  k.addColorStop(0, 'rgba(15,10,30,.62)'); k.addColorStop(.55, 'rgba(15,10,30,.28)'); k.addColorStop(1, 'rgba(15,10,30,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128);
  blobTex = new THREE.CanvasTexture(c); blobTex.userData.keep = true; return blobTex;
}

// some com figurante ou coadjuvante que entrar entre a câmera e o assunto
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function clearView(pos, look, lead) {
  const { actors, crowd } = shot; _a.copy(look).sub(pos); const L = _a.length(); _a.normalize();
  for (const c of [...crowd.list, ...actors]) {
    if (c === lead || c.kind === 'dragon' || c.riding) continue;
    _b.copy(c.root.position).setY(2.6 * (c.size || 1)).sub(pos); const along = _b.dot(_a), off = Math.sqrt(Math.max(0, _b.lengthSq() - along * along));
    const main = actors.includes(c), hide = along > -1.5 && (along < L - 1.6 && off < (main ? 1.25 : 2.1) || _b.length() < 4.4);
    if (hide) c.root.visible = false;
    if (c.blob) c.blob.visible = c.root.visible;
  }
}

function frameCamera(t) {
  const { actors, cams, dur, side, spec, env } = shot;
  const seg = dur / cams.length, k = Math.min(cams.length - 1, Math.floor(t / seg));
  const u = clamp((t - k * seg) / seg, 0, 1), kind = cams[k];
  const humans = actors.filter(a => a.kind !== 'dragon'), dragons = actors.filter(a => a.kind === 'dragon');
  const flying = spec.action === 'fly';
  const lead = humans.length ? humans[k % humans.length] : dragons[0];
  const look = new THREE.Vector3(), pos = new THREE.Vector3();
  let fov = 38;
  // com três pessoas, o close mostra só quem está em foco
  shot.crowd.list.forEach(a => { a.root.visible = true; });
  humans.forEach(a => { a.root.visible = !(kind === 'closeup' && humans.length > 2 && !flying && a !== lead); });
  if (!actors.length) { // cena só de cenário
    pos.set(side * lerp(5, 2.5, u), lerp(5.5, 4, u), lerp(17, 13.5, u)); look.set(0, 4, -4);
  } else if (flying) {
    const a = .35 + side * lerp(.55, .25, ease(u));
    const d = kind === 'closeup' ? 17 : 25;
    dragons[0] ? look.copy(dragons[0].root.position) : look.copy(lead.root.position).setY(lead.root.position.y + 3);
    look.y += dragons[0] ? 3.9 : 0;
    pos.set(look.x + Math.sin(a) * d, look.y + lerp(1.2, 5, u), look.z + Math.cos(a) * d);
  } else if (!humans.length) {
    const d0 = dragons[k % dragons.length], s = d0.size, h = d0.headPos(new THREE.Vector3());
    if (kind === 'closeup') { // rosto do dragão, com um pouco do pescoço
      const a = d0.face + side * lerp(.5, .3, ease(u)), d = lerp(11.5, 10, ease(u)) * Math.max(s, .75);
      look.copy(h).add(new THREE.Vector3(0, -1.1 * s, 0));
      pos.set(look.x + Math.sin(a) * d, look.y + .4, look.z + Math.cos(a) * d);
    } else {
      look.set(0, 4.6 * s, -2.5);
      const d = 20 * Math.max(s, .8) * (dragons.length > 1 ? 1.15 : 1), a = side * lerp(.42, .12, ease(u));
      pos.set(Math.sin(a) * d, (kind === 'low' ? 1.2 : 3.6), Math.cos(a) * d * lerp(1, .9, u));
    }
  } else {
    const h = lead.headPos(new THREE.Vector3());
    const mid = new THREE.Vector3(); humans.forEach(a => mid.add(a.root.position)); mid.divideScalar(humans.length);
    const n = humans.length;
    if (kind === 'closeup') {
      look.copy(h).add(new THREE.Vector3(0, -.45, 0));
      const a = lead.root.rotation.y * .72 + side * .2;
      const d = lerp(8.6, 7.5, ease(u));
      pos.set(look.x + Math.sin(a) * d, look.y + .35, look.z + Math.cos(a) * d);
    } else {
      const spread = n === 1 ? 1 : n === 2 ? 1.2 : 1.7;
      look.set(mid.x, 2.95 + mid.y, mid.z);
      if (dragons.length) { look.x = lerp(mid.x, dragons.length > 1 ? 0 : dragons[0].home.x, .42); look.y = 4.2; }
      const base = (spec.action === 'fall' ? 1.25 : 1) * (dragons.length ? 20.5 : kind === 'wide' ? 22 : 13.4 * spread);
      const a = side * (kind === 'orbit' ? lerp(.75, -.15, ease(u)) : lerp(.24, .1, u));
      const d = kind === 'push' ? lerp(base * 1.3, base * .85, ease(u)) : lerp(base, base * .93, u);
      const y = kind === 'low' ? .8 : kind === 'wide' ? 6.6 : 4;
      pos.set(look.x + Math.sin(a) * d, y + mid.y, look.z + Math.cos(a) * d);
      if (kind === 'low') look.y += .9;
    }
  }
  // pequeno "soco" de zoom na entrada de cada plano e tremor em impacto
  fov += 3.5 * Math.exp(-(t - k * seg) * 9);
  const sh = shot.fx.shake(t) + (spec.action === 'fight' ? .02 : 0);
  pos.x += Math.sin(t * 31) * sh; pos.y += Math.cos(t * 27) * sh;
  if (env.bound) { pos.x = clamp(pos.x, -env.bound, env.bound); pos.z = Math.min(pos.z, 24); }
  clearView(pos, look, lead);
  camera.position.copy(pos); camera.fov = fov; camera.updateProjectionMatrix();
  // legenda ocupa a faixa abaixo do centro: sobe um pouco o assunto no quadro
  camera.lookAt(look);
  camera.setViewOffset(W, H, 0, Math.round(H * (kind === 'closeup' ? .01 : -.045)), W, H);
}

function draw(t) {
  const { spec, env, actors, crowd, fx, sun, si, dur } = shot;
  const ctx = { t, dur, action: spec.action, emotion: spec.emotion, n: actors.filter(a => a.kind !== 'dragon').length, actors };
  actors.forEach(a => a.pose(ctx));
  crowd.update(t, dur);
  for (const a of [...actors, ...crowd.list]) if (a.blob) { const p = a.root.position; a.blob.position.set(p.x, .035, p.z - (a.kind === 'dragon' ? 1 : 0)); }
  scene.updateMatrixWorld();
  env.update?.(t);
  fx.update(t);
  sun.intensity = si + fx.flash(t) * 7;
  frameCamera(t);
  renderer.render(scene, camera);
}

function finish() { // brilho nas luzes e leve escurecido nas bordas
  octx.globalCompositeOperation = 'source-over'; octx.globalAlpha = 1; octx.drawImage(renderer.domElement, 0, 0, W, H);
  if (HIGH) {
  sctx.filter = 'brightness(.62) contrast(3) blur(5px)'; sctx.drawImage(renderer.domElement, 0, 0, small.width, small.height); sctx.filter = 'none';
  octx.globalCompositeOperation = 'screen'; octx.globalAlpha = .26; octx.drawImage(small, 0, 0, W, H);
  octx.globalCompositeOperation = 'source-over'; octx.globalAlpha = 1;
  }
  const v = octx.createRadialGradient(W / 2, H * .47, H * .33, W / 2, H * .47, H * .64); v.addColorStop(0, 'rgba(8,4,24,0)'); v.addColorStop(1, 'rgba(8,4,24,.36)'); octx.fillStyle = v; octx.fillRect(0, 0, W, H);
}

window.renderFrame = (t) => { draw(t); return renderer.domElement.toDataURL('image/jpeg', .94).slice(23); };
window.renderBlob = (t) => { draw(t); finish(); return out.convertToBlob({ type: 'image/jpeg', quality: .95 }); };
window.engineReady = true;
