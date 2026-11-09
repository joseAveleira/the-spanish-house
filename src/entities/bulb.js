// Bombilla desnuda colgando del techo, con cordón para tirar.
// Estados: 'on' | 'dying' | 'reviving' | 'off' (apagada por ti) | 'dead' (fundida)
//          | 'surge' (subida de tensión) | 'broken' (reventada)
// Tirar del cordón: si está encendida, se apaga; si intentas encenderla,
// sube de tensión y revienta (fogonazo, chispas, cristales).
// Varias bombillas comparten UNA PointLight (BulbLightBroker): no cambia el
// número de luces (no se recompilan shaders) ni el coste en las Quest.
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import { PullCord } from '../interaction/kinds.js';
import { makeFlicker } from '../world/fx.js';
import { lathe, mesh, tube } from '../world/geometry.js';
import { replaceMaterial, findByName } from '../world/models.js';
import { noise1D } from '../lib/noise.js';

const rand = (a, b) => a + Math.random() * (b - a);

// Portalámparas colgante de baquelita (E27), con el origen en el borde de abajo. Perfil de
// abajo arriba (con el sólido a la izquierda, para que las caras miren hacia fuera): techo
// del hueco, pared del hueco, anillo roscado, cuerpo, hombro y capuchón del cable.
function lampholderGeometry() {
  const thread = [];
  for (let y = 0.002; y < 0.016; y += 0.004) thread.push([0.021, y], [0.021, y + 0.002], [0.0203, y + 0.003]);
  return lathe([
    [0, 0.008], [0.0148, 0.008], [0.0148, 0], [0.0205, 0],
    ...thread, [0.021, 0.019],
    [0.0186, 0.0205], [0.0186, 0.046], [0.0178, 0.051], [0.0158, 0.055], [0.012, 0.058],
    [0.0068, 0.06], [0.0062, 0.068], [0.0048, 0.071], [0, 0.0715],
  ], 20);
}
const FLASH_COLOR = new THREE.Color(0xe8eeff);
const WARM = new THREE.Color(TUNING.light.bulbColor);

export class HangingBulb {
  constructor({ id, x, z, ceilingY, models, R, audio, bus, fx, initial = 'on', staticParent, dynParent, autoBursts = false, seed = 1 }) {
    this.id = id;
    this.audio = audio;
    this.bus = bus;
    this.fx = fx;
    this.state = initial;
    this.level = initial === 'on' ? 1 : 0;
    this.glow = 0;
    this.flash = 0;
    this.prog = null;
    this.autoBursts = autoBursts;
    this.nextBurst = rand(...TUNING.bulbs.burstEvery);
    this.burstUntil = 0;
    this.t = 0;
    this.flicker = makeFlicker(11 + seed * 7, { speed: 6, depth: 0.08 });
    this.n1 = noise1D(seed * 13 + 1);
    this.n2 = noise1D(seed * 13 + 2);

    // --- fijo: florón de porcelana en el techo, cable trenzado y portalámparas colgante
    // de baquelita con la cadenita del interruptor saliendo por un lado (estático)
    const S = staticParent;
    const rose = new THREE.Group();
    rose.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.025, 20), R.simple.porcelain, 0, -0.0125, 0));
    rose.position.set(x, ceilingY, z);
    S.add(rose);
    const LB = 2.24; // borde de abajo del portalámparas (donde entra la bombilla)
    S.add(mesh(tube([[x, ceilingY - 0.02, z], [x + 0.004, ceilingY - 0.15, z], [x, LB + 0.075, z]], 0.0045, 12, 5), R.mats.cable));
    // sin sombra: la luz está justo debajo y el portalámparas pintaría un disco negro en el techo
    // (los lotes estáticos solo respetan noShadow del material, no castShadow de cada pieza)
    const bake = R.mats.bakelite || (R.mats.bakelite = new THREE.MeshStandardMaterial({ name: 'bakelite', color: 0x1c130e, roughness: 0.42, envMapIntensity: 0.3 }));
    bake.userData.noShadow = true;
    S.add(mesh(lampholderGeometry(), bake, x, LB, z, { cast: false }));
    // botón del interruptor: un cilindrito que sale de lado, y de él cuelga la cadenita
    S.add(mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.012, 12), bake, x + 0.024, LB + 0.036, z, { rz: Math.PI / 2, cast: false }));
    const chainSrc = findByName(models.pull_chain_light_socket, /socket_chain/i); // (/chain/ también casa con el modelo entero)
    let chain = null;
    if (chainSrc) {
      chain = chainSrc.clone();
      chain.position.set(0, 0, 0);
      chain.rotation.set(0, 0, 0);
      chain.updateMatrixWorld(true);
      const b0 = new THREE.Box3().setFromObject(chain); // arriba de la cadena → bajo el botón
      chain.position.set(x + 0.028 - (b0.min.x + b0.max.x) / 2, LB + 0.031 - b0.max.y, z - (b0.min.z + b0.max.z) / 2);
      chain.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.material = R.mats.pullChain || (R.mats.pullChain = Object.assign(o.material.clone(), { name: 'pullChain' }));
        o.material.userData.noShadow = true;
      });
      S.add(chain);
      chain.updateMatrixWorld(true);
    }

    // --- bombilla (dinámica: su cristal cambia), enroscada 1,5 cm dentro del portalámparas
    const bulb = models.lightbulb_01.clone();
    bulb.rotation.x = Math.PI;
    bulb.position.set(x, LB + 0.015 - 0.0169, z); // 0,0169: del origen del modelo al final del casquillo
    bulb.userData.dynamic = true;
    dynParent.add(bulb);
    this.glassMat = new THREE.MeshStandardMaterial({
      name: `bulbGlass_${id}`, color: 0xfff2d8, roughness: 0.08, emissive: 0xffb060, emissiveIntensity: 0, transparent: true, opacity: 0.92,
    });
    replaceMaterial(bulb, /glass/i, () => this.glassMat);
    this.baseMats = [];
    replaceMaterial(bulb, /base/i, (m) => { const c = m.clone(); this.baseMats.push(c); return c; });
    bulb.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.bulb = bulb;
    const box = new THREE.Box3().setFromObject(bulb);
    this.position = box.getCenter(new THREE.Vector3());
    this.lightPos = this.position.clone().add(new THREE.Vector3(0, -0.06, 0));

    // corona de cristal roto (aparece al reventar)
    const crown = new THREE.Group();
    const shardGeo = new THREE.BufferGeometry();
    shardGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.006, 0, 0, 0.006, 0, 0, 0, -0.03, 0], 3));
    shardGeo.computeVertexNormals();
    const shardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const s = new THREE.Mesh(shardGeo, shardMat);
      s.position.set(Math.cos(a) * 0.017, 0, Math.sin(a) * 0.017);
      s.rotation.set(0.25 + Math.random() * 0.3, -a + Math.PI / 2, 0);
      s.scale.y = 0.5 + Math.random() * 0.9;
      crown.add(s);
    }
    crown.position.set(x, box.max.y - 0.03, z);
    crown.visible = false;
    dynParent.add(crown);
    this.crown = crown;

    // --- cordón con perilla de porcelana (se agarra), atado al final de la cadenita
    const attach = new THREE.Group();
    if (chain) {
      const cb = new THREE.Box3().setFromObject(chain);
      attach.position.set((cb.min.x + cb.max.x) / 2, cb.min.y + 0.004, (cb.min.z + cb.max.z) / 2);
    } else attach.position.set(x + 0.028, LB + 0.031, z);
    attach.userData.dynamic = true;
    dynParent.add(attach);
    const cordGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 5, 1, true);
    cordGeo.translate(0, -0.5, 0);
    const cord = new THREE.Mesh(cordGeo, R.mats.cord || (R.mats.cord = new THREE.MeshStandardMaterial({ name: 'cord', color: 0x7a6a56, roughness: 1 })));
    attach.add(cord);
    // (el perfil, de abajo arriba: al revés el torno deja las caras hacia dentro)
    const knob = new THREE.Mesh(lathe([[0, -0.004], [0.008, 0.0], [0.0115, 0.008], [0.011, 0.016], [0.006, 0.026], [0, 0.028]], 22), R.simple.porcelain);
    knob.geometry.translate(0, -0.028, 0);
    attach.add(knob);
    const length = Math.max(0.3, attach.position.y - 1.78);
    this.cord = new PullCord({ id: `cord-${id}`, cord, knob, length, onPull: () => this.pull() });
    this.cord.update(0, 0);
  }

  // emisión efectiva (para el reparto de la luz compartida)
  emission() {
    return Math.max(this.level, this.flash);
  }

  // ---- programas de la historia ----
  burst(duration = 1.2) {
    if (this.state === 'on') this.burstUntil = this.t + duration;
  }

  die() {
    if (this.state !== 'on' && this.state !== 'reviving') return;
    this.state = 'dying';
    this.prog = { t: 0, dur: TUNING.bulbs.dieDuration, popped: false };
  }

  revive() {
    if (this.state !== 'dead') return;
    this.state = 'reviving';
    this.prog = { t: 0, dur: rand(...TUNING.bulbs.corridorFlickerFor) };
    this.bus?.emit('bulb:revived', { id: this.id, position: this.position });
  }

  pull() {
    this.audio?.sfx?.chainClick?.(this.position);
    if (this.state === 'broken' || this.state === 'surge') return;
    if (this.state === 'on' || this.state === 'dying' || this.state === 'reviving') {
      this.state = 'off';
      this.level = 0;
      this.glow = 0.6;
      this.prog = null;
      this.bus?.emit('bulb:off', { id: this.id, position: this.position });
      return;
    }
    // apagada o fundida: al intentar encenderla, revienta
    this.state = 'surge';
    this.prog = { t: 0, dur: TUNING.bulbs.surgeTime };
    this.audio?.sfx?.bulbSurge?.(this.position);
    this.bus?.emit('bulb:surge', { id: this.id, position: this.position });
  }

  explode() {
    this.state = 'broken';
    this.level = 0;
    this.flash = TUNING.light.bulbSurgePeak * 1.6;
    this.glow = 1;
    this.glassMat.visible = false;
    this.crown.visible = true;
    const p = this.position;
    this.fx?.flash?.({ position: p, color: 0xe8eeff, size: 1.8, duration: 0.16 });
    this.fx?.sparks?.({ position: p, count: 55, speed: 2.8 });
    this.fx?.glassShards?.({ position: p, count: 28, speed: 1.7, onLand: (q, s) => this.audio?.sfx?.glassTinkle?.(q, Math.min(1, s / 3)) });
    this.audio?.sfx?.bulbPop?.(p);
    this.audio?.sfx?.glassShatter?.(p);
    this.fizzAt = this.t + 0.18;
    this.cord.kick(1.8);
    this.bus?.emit('bulb:explode', { id: this.id, position: p });
  }

  update(dt, t) {
    this.t += dt;
    const T = this.t;
    if (this.fizzAt && T >= this.fizzAt) { this.fizzAt = 0; this.audio?.sfx?.fizz?.(this.position); }
    this.flash = Math.max(0, this.flash - dt * 60);

    switch (this.state) {
      case 'on': {
        let L = this.flicker(t);
        if (this.autoBursts && T > this.nextBurst) {
          this.burst(rand(0.5, 2.0));
          this.nextBurst = T + rand(...TUNING.bulbs.burstEvery);
        }
        if (T < this.burstUntil) {
          const k = Math.sin(T * 61) * Math.sin(T * 23.7 + 1) + Math.sin(T * 7.3);
          L = k > 0.35 ? 1.05 : k > -0.2 ? 0.25 : 0;
        }
        this.level = L;
        this.glow = Math.max(this.glow, L);
        break;
      }
      case 'dying': {
        const p = this.prog;
        p.t += dt;
        const u = p.t / p.dur;
        const f = 4 + u * 18;
        const n = this.n1(T * f);
        let L = n > 0.25 + u * 0.6 ? 1 : n > 0.12 + u * 0.5 ? 0.3 : 0;
        if (!p.popped && u > 0.92) { p.popped = true; this.flash = 1.6; const sx = this.audio?.sfx; (sx?.bulbDie || sx?.fizz)?.call(sx, this.position); }
        if (u >= 1) {
          this.state = 'dead';
          L = 0;
          this.glow = 1;
          this.prog = null;
          this.bus?.emit('bulb:died', { id: this.id, position: this.position });
        }
        this.level = L;
        if (L > 0) this.glow = Math.max(this.glow, L);
        break;
      }
      case 'reviving': {
        const p = this.prog;
        p.t += dt;
        let L = 0.32 + 0.38 * this.n1(T * 2.2);
        if (this.n2(T * 5.5) > 0.72) L = 0;
        if (this.n2(T * 0.9 + 7) > 0.88) L = 1.05;
        this.level = L;
        this.glow = Math.max(this.glow, L);
        if (p.t >= p.dur) this.die();
        break;
      }
      case 'surge': {
        const p = this.prog;
        p.t += dt;
        const u = Math.min(1, p.t / p.dur);
        this.level = 0.2 + u * u * TUNING.light.bulbSurgePeak;
        this.glow = 1;
        if (u >= 1) this.explode();
        break;
      }
      default:
        this.level = 0;
    }
    // el filamento se enfría poco a poco
    if (this.level < 0.05) this.glow = Math.max(0, this.glow - dt * 0.6);
    const e = Math.max(this.level, this.flash * 0.6);
    this.glassMat.emissiveIntensity = 3 * e + 0.25 * this.glow;
    this.glassMat.emissive.setRGB(1, 0.69 - (1 - Math.min(1, e)) * 0.25, 0.38 - (1 - Math.min(1, e)) * 0.2);
    for (const m of this.baseMats) if ('emissiveIntensity' in m) m.emissiveIntensity = 0.4 * e + 0.6 * this.glow;
  }
}

// Una sola luz para todas las bombillas: se va a la que más emite.
export class BulbLightBroker {
  constructor(light, audio) {
    this.light = light;
    this.audio = audio;
    this.base = TUNING.light.bulb;
    this.owner = null;
  }

  update(bulbs) {
    let best = null, L = 0;
    for (const b of bulbs) {
      const e = b.emission();
      if (e > L) { L = e; best = b; }
    }
    if (best && best !== this.owner) {
      this.owner = best;
      this.light.position.copy(best.lightPos);
      if (this.light.castShadow) this.light.shadow.needsUpdate = true;
    }
    this.light.intensity = this.base * L;
    const flashing = best && best.flash > best.level;
    this.light.color.copy(flashing ? FLASH_COLOR : WARM);
    const flick = best && (best.state === 'dying' || best.state === 'reviving' || best.t < best.burstUntil || best.state === 'surge');
    this.audio?.setBuzz?.(best ? best.position : null, best ? Math.min(1.5, best.level) : 0, flick ? 1 : 0, best?.state === 'surge');
    return L;
  }
}
