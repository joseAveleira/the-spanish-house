// Debajo de la cama 1 (la de la izquierda según entras), junto al orinal.
//
// La primera vez que te agachas a mirar debajo no hay nada (solo el orinal y el polvo); al apartarte,
// cruje el somier, flojito. La segunda vez (después de apartar la vista y pasados unos segundos), una
// cabeza gris oscura de ojos amarillos, tumbada de lado en el suelo y medio en sombra, te está
// mirando: un estertor húmedo ahí mismo, un toque en los dos mandos, el susto (con tu respiración
// cortada y el corazón) y, en cuanto la llama se agacha, se mete en lo oscuro con un arañazo y ya no
// está. Pasa una sola vez. Avisa por el bus: 'underbed:look' (la primera) y 'underbed:seen'.
//
// «Mirar debajo»: la colcha cuelga hasta ~15 cm del suelo por los dos lados largos. Cuenta si la
// línea de tu ojo a donde iría su cara pasa por debajo de ese bajo, esa cara queda en el centro de la
// vista y hay línea de visión (L.lineOfSight). La cara se pone donde miras, a la profundidad a la que
// sus ojos se te ven (más adentro cuanto más agachado), lejos del orinal y de lo que haya caído
// debajo, con la coronilla hacia donde hay sitio y girada hacia ti. En pantalla no hay agacharse: solo
// se ve si bajas la cámara (player.eyeHeight), como en las pruebas.
//
// Modelo: public/assets/blender/underbed_head.glb (tools/blender/underbed): dos llamadas (piel y pelo),
// oculta hasta que sale (se precompila en prewarm). Sin luces nuevas: los iris llevan un brillo
// propio muy tenue (emisivo). Ajustes: TUNING.underbed.
import * as THREE from 'three';
import * as L from '../layout.js';
import { TUNING } from '../../tuning.js';
import { findByName } from '../models.js';

const Z0 = L.BED1_Z - 0.43, Z1 = L.BED1_Z + 0.44; // el bajo de la colcha: lado del baúl-ventana (sur) y lado de la mesilla (norte)
const FOOT = 3.08, HEAD_END = 4.95; // x: los pies de la cama y la pared del cabecero
const EYE_Y = 0.094; // m: sus ojos sobre el suelo (en el modelo: el nodo ub_eyes)

export function buildUnderbed(H, ctx = {}) {
  const { audio, bus, dynRoot, extra, interactables, state: houseState } = H;
  const T = TUNING.underbed;
  const root = extra?.underbed_head || null;
  const st = {
    state: root ? 'idle' : 'off', // idle → looking1 → armed → show → done
    clock: 0, look: 0, away: 0, armedAt: 0, creakAt: Infinity, showT: 0,
    player: null, interaction: null, hurt: null, warm: null,
  };
  const eyesL = new THREE.Vector3(0, EYE_Y, 0), mouthL = new THREE.Vector3(0.06, 0.098, 0.015);
  if (root) {
    root.name = 'underbed-head';
    root.visible = false;
    root.userData.dynamic = true;
    root.traverse((o) => {
      if (!o.isMesh) return;
      // sus texturas, subidas ya (si no, se suben en el fotograma en que aparece: un tirón en el susto)
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (o.material?.[k]) H.renderer?.initTexture?.(o.material[k]);
      o.castShadow = false; // (las sombras son estáticas; sí recibe la de la cama)
      o.receiveShadow = true;
      const m = o.material;
      m.envMapIntensity = 0.25; // debajo de la cama apenas llega el rebote de la habitación
      if (m.emissiveMap) m.emissiveIntensity = T.eyeGlow;
    });
    const e = findByName(root, /ub_eyes/), mo = findByName(root, /ub_mouth/);
    if (e) eyesL.copy(e.position);
    if (mo) mouthL.copy(mo.position);
    root.position.set(4.0, 0, Z0 + 0.2);
    dynRoot.add(root);
  }
  // lo que puede estar debajo de la cama (el orinal, y la muñeca o el rosario si han caído allí)
  const obstacles = ['chamber-pot'].map((id) => interactables?.find((i) => i.id === id)).concat([ctx.dollItem, ctx.rosaryItem]).filter(Boolean);

  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); };
  const _d = new THREE.Vector3(), _o = new THREE.Vector3(), _p = new THREE.Vector3();
  const aim = new THREE.Vector3(); // dónde iría su cara (los ojos) para la mirada de ahora
  const look = { inward: 1 };

  // aparta la x de la cara de lo que haya debajo, cerca de esa profundidad
  function avoid(x, z) {
    for (const it of obstacles) {
      it.object.getWorldPosition(_o);
      if (_o.x < FOOT || _o.x > HEAD_END || _o.z < Z0 || _o.z > Z1 || _o.y > 0.3 || Math.abs(_o.z - z) > 0.3) continue;
      if (Math.abs(x - _o.x) < 0.28) {
        const s = x >= _o.x ? 1 : -1;
        let nx = _o.x + s * 0.28;
        if (nx < T.span[0] || nx > T.span[1]) nx = _o.x - s * 0.28; // (no cabe por ese lado: por el otro)
        x = THREE.MathUtils.clamp(nx, T.span[0], T.span[1]);
      }
    }
    return x;
  }

  // ¿estás mirando debajo de la cama? Deja en 'aim' dónde iría su cara
  function lookUnder() {
    const p = st.player;
    if (!p?.head) return false;
    const E = p.head, D = p.viewDir;
    if (E.x < L.BED.x0 || E.x > L.BED.x1 || E.y > 1.1) return false;
    let hemZ, inward;
    if (E.z < Z0 - 0.02) { hemZ = Z0; inward = 1; } else if (E.z > Z1 + 0.02 && E.z < L.BED2_Z - 0.4) { hemZ = Z1; inward = -1; } else return false;
    const a = (hemZ - E.z) * inward; // m de tu ojo al bajo de la colcha (en z)
    const dz = D.z * inward;
    if (a > T.maxDist || dz < 0.05) return false;
    const tH = a / dz;
    const hy = E.y + D.y * tH, hx = E.x + D.x * tH; // por dónde cruza la vista el plano del bajo
    if (hy < -0.02 || hy > T.hemY + 0.12 || hx < FOOT || hx > HEAD_END) return false;
    // hasta qué profundidad se le verían los dos ojos (el de arriba y su ceja) por debajo del bajo
    const mg = 0.008, top = eyesL.y + 0.032;
    let dMax = 9;
    if (E.y > T.hemY - mg) { const q = (E.y - T.hemY + mg) / (E.y - top); dMax = q >= 1 ? 0 : a * (1 / q - 1); }
    if (dMax < T.depth[0] + 0.01) return false;
    // y hasta dónde llega tu mirada a la altura de sus ojos
    let dRay = T.depth[1];
    if (D.y < -1e-3) dRay = (E.z + D.z * ((eyesL.y - E.y) / D.y) - hemZ) * inward;
    const d = Math.max(T.depth[0], Math.min(T.depth[1], dMax - 0.01, dRay));
    const z = hemZ + inward * d;
    const x = avoid(THREE.MathUtils.clamp(E.x + D.x * ((z - E.z) / D.z), T.span[0], T.span[1]), z);
    aim.set(x, eyesL.y, z);
    look.inward = inward;
    if (_d.subVectors(aim, E).normalize().dot(D) < T.seeCos) return false;
    return L.lineOfSight(E, aim);
  }

  // la cara hacia ti; la coronilla hacia donde hay sitio (si no, el modelo se refleja)
  function face(E) {
    _p.set(E.x - root.position.x, 0, E.z - root.position.z);
    if (_p.lengthSq() < 1e-6) return;
    root.rotation.y = Math.atan2(_p.x, _p.z);
  }
  function place(E) {
    const x = aim.x, z = aim.z;
    let plus = HEAD_END - x, minus = x - FOOT; // sitio para el pelo, más allá de la coronilla
    for (const it of obstacles) {
      it.object.getWorldPosition(_o);
      if (_o.x < FOOT || _o.x > HEAD_END || _o.z < Z0 || _o.z > Z1 || _o.y > 0.3 || Math.abs(_o.z - z) > 0.35) continue;
      if (_o.x > x) plus = Math.min(plus, _o.x - x - 0.1); else minus = Math.min(minus, x - _o.x - 0.1);
    }
    const crown = plus >= minus ? 1 : -1;
    root.position.set(x, 0, z); // (el origen del modelo está en el suelo, bajo sus ojos)
    face(E);
    // sin reflejar, la coronilla (-X del modelo) queda hacia -cos(ry) en x
    root.scale.x = -Math.cos(root.rotation.y) * crown >= 0 ? 1 : -1;
    root.updateMatrixWorld(true);
  }

  // el estertor: aire que sale a tirones por una garganta encharcada (sintetizado una vez)
  let raspBuf = null;
  function rasp() {
    if (!audio?.started) return null;
    if (!raspBuf) {
      raspBuf = audio.buf(1.3, (d, sr, n) => {
        let a1 = 0, a2 = 0, b1 = 0, pop = 0, ph = 0;
        for (let i = 0; i < n; i++) {
          const t = i / sr;
          const env = Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.15) / 0.36) * (1 + 0.4 * Math.sin(t * 8.5));
          ph += (31 + 13 * Math.sin(t * 7.3)) / sr; // el gorgoteo de la flema
          const flutter = 0.4 + 0.6 * Math.pow(Math.max(0, Math.sin(ph * 2 * Math.PI)), 1.5);
          const w = Math.random() * 2 - 1;
          a1 += (w - a1) * 0.2; a2 += (a1 - a2) * 0.32; // el aire por la garganta (grave)
          b1 += (w - b1) * 0.6; // y el siseo
          if (Math.random() < 0.0006 * env) pop = 1; // burbujas de flema que revientan (graves, cortas)
          pop *= 0.9965;
          d[i] = (a2 * 1.5 * flutter + (b1 - a1) * 0.1 * flutter + pop * Math.sin(i * (5800 / sr)) * 0.6) * env;
        }
      });
    }
    return raspBuf;
  }

  function startShow() {
    const E = st.player.head;
    st.state = 'show';
    st.showT = 0;
    hold(T.show + 2.5);
    place(E);
    root.visible = true;
    root.localToWorld(_p.copy(mouthL));
    const b = rasp();
    if (b) audio.play(b, _p.clone(), { gain: T.raspGain, ref: 0.45, roll: 1.4, lowpass: 2600, cat: 'scare' });
    bus?.emit('underbed:seen', { position: root.position.clone() });
  }

  function runShow(dt) {
    const E = st.player.head;
    const t0 = st.showT;
    st.showT += dt;
    const t = st.showT;
    if (t0 < 0.1 && t >= 0.1) {
      st.hurt?.startle?.({ strength: T.startle });
      for (const h of st.interaction?.hands || []) if (h.connected) h.haptic?.(0.6, 90);
    }
    if (t0 < 0.3 && t >= 0.3) for (const h of st.interaction?.hands || []) if (h.connected) h.haptic?.(0.3, 60);
    if (t < T.show) { face(E); return; }
    // la llama se agacha y ella se mete en lo oscuro, hacia el fondo (con un arañazo en la tarima)
    if (t0 < T.show) {
      bus?.emit('house:gust', { position: E.clone(), radius: 1.2, strength: 0.2, delay: 0 });
      audio?.samples?.play('claw_scratch', root.position.clone(), { gain: 0.3, ref: 0.5, cat: 'scare', rate: 1.15 });
    }
    root.position.z += look.inward * dt * 1.6;
    if (t > T.show + 0.13) {
      root.visible = false;
      st.state = 'done';
    }
  }

  function update(dt, t, playing = true) {
    if (!playing || st.state === 'off' || st.state === 'done') return;
    st.clock += dt;
    if (st.state === 'show') { runShow(dt); return; }
    const seeing = lookUnder();
    st.look = seeing ? st.look + dt : 0;
    st.away = seeing ? 0 : st.away + dt;
    if (st.state === 'idle' && st.look >= T.lookMin) {
      st.state = 'looking1';
      bus?.emit('underbed:look', {});
    } else if (st.state === 'looking1' && st.away >= T.lookAway) {
      // primera mirada: nada. Al apartarte, el somier cruje flojito
      st.state = 'armed';
      st.armedAt = st.clock;
      rasp(); // (el estertor, hecho ya: en el momento de verla no da tiempo)
      st.creakAt = st.clock + 1.2;
    } else if (st.state === 'armed') {
      if (st.clock >= st.creakAt) {
        st.creakAt = Infinity;
        audio?.creak?.(_p.set(ctx.bedX ?? 3.97, 0.35, L.BED1_Z), T.creakGain);
      }
      if (st.clock - st.armedAt >= T.rearm && st.look >= T.lookMin * 0.7 && !(houseState.quiet > 0)) startShow();
    }
  }

  return {
    get state() { return { state: st.state, look: +st.look.toFixed(2), clock: +st.clock.toFixed(2) }; },
    root, update,
    connect({ interaction, player, hurt }) { st.interaction = interaction; st.player = player; st.hurt = hurt; },
    prewarm(on) {
      if (!root) return;
      if (on) { st.warm = root.visible; root.visible = true; } else if (st.warm !== null) { root.visible = st.warm; st.warm = null; }
    },
    // para pruebas: dónde iría la cara si mirases debajo ahora, y que salga ya
    debugLook() { const ok = lookUnder(); return { ok, aim: aim.toArray().map((v) => +v.toFixed(3)) }; },
    debugShow() { if (root && st.player && st.state !== 'show') { if (!lookUnder()) aim.set(4.0, eyesL.y, Z0 + 0.15); startShow(); } },
  };
}
