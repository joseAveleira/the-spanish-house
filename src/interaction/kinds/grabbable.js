// Lo que se coge con la mano y se cae al soltarlo (viene a la mano y la mano lo rodea).
//
// Al soltarlo cae como un sólido de verdad (su caja orientada, con el peso repartido): se lleva la
// velocidad y el giro de la mano (lo que lanzas va girando; lo que sueltas sin más, casi nada), el
// aire lo frena (los papeles planean meciéndose y bajan de plano), choca con el suelo, con lo
// que hay encima de los muebles y con las paredes por sus puntos de verdad (las esquinas de la
// caja; lo redondo, un octógono, y rueda), rebota un poco según su material y su tamaño, roza, se
// vuelca hasta quedar sobre la cara en la que se apoya (lo largo acaba tumbado; si el centro queda
// fuera del borde, se cae) y se queda quieto. Lo que dejas despacio, casi derecho y a pocos cm de
// una superficie se queda como lo dejas (en VR las cosas se colocan).
// Las cosas clave (TUNING.physics.keyItems) que acaban donde no se alcanzan (debajo o dentro de un
// mueble, fuera de las habitaciones, bajo el suelo, muy altas) parpadean al rato y vuelven,
// parpadeando, al último sitio bueno donde estuvieron (de donde las cogiste, o donde empezaron).
// Ajustes: TUNING.physics. Lo comparten las piezas de kinds/ que se cogen (muñeca, llave inglesa,
// pomo, llave, escopeta) y los papeles que se leen.
import * as THREE from 'three';
import { TUNING } from '../../tuning.js';
import { Interactable } from './base.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _r = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3();
const _h = new THREE.Vector3(), _c0 = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _q0 = new THREE.Quaternion();
const _m4 = new THREE.Matrix4(), _m4b = new THREE.Matrix4();
const _box = new THREE.Box3(), _gb = new THREE.Box3();
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const DEG = Math.PI / 180;
const OCT = 8, OCT_R = 1 / Math.cos(Math.PI / OCT); // lo redondo: octógono circunscrito (sus caras tocan el cilindro)
const CEIL = 2.55; // techo para lo que se lanza hacia arriba
const HAND_R = 0.045; // la esfera del puño (handcollide.js)
// contactos de un paso (compartidos: los objetos se simulan de uno en uno)
const MAXC = 220;
const CR = new Float32Array(MAXC * 3), CN = new Float32Array(MAXC * 3), CD = new Float32Array(MAXC), CJ = new Float32Array(MAXC), CB = new Float32Array(MAXC), CK = new Float32Array(MAXC);
let nC = 0;
const ease = (u) => 1 - (1 - u) * (1 - u);
const clamp = THREE.MathUtils.clamp;

// una pieza blanda (la cinta de la llave): no cuenta para la caja del objeto
const isSoft = (m, T) => T.softParts.test(m.material?.name || '');
// ¿está en la escena? (un sitio bueno dentro de un cajón que ya no existe no vale)
const inScene = (n) => { while (n) { if (n.isScene) return true; n = n.parent; } return false; };

export class Grabbable extends Interactable {
  constructor({ id, object, home, label = 'coger', radius, upright = true, sound = 'wood', world, audio, onGrab, onDrop, grips = null }) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const handle = new THREE.Object3D();
    super({ id, label, radius: radius ?? Math.max(0.08, Math.min(0.2, size.length() * 0.5)), handle, grips, gripNode: object });
    this.attachMode = 'object'; // lo que se coge va a la mano
    this.object = object;
    this.home = home;
    this.upright = upright; // true · 'flat' (de plano: papeles, foto, rosario) · false
    this.sound = sound;
    this.world = world; // { supportAt(x, z, maxY), clampInside(p, m) }
    this.audio = audio;
    this.onGrabCb = onGrab;
    this.onDropCb = onDrop;
    object.updateWorldMatrix(true, true);
    const local = box.getCenter(new THREE.Vector3());
    object.worldToLocal(local);
    handle.position.copy(local);
    object.add(handle);
    // formas con el centro 'auto': el centro de su caja
    for (const s of this.grips || []) { if (s.auto) { s.c.copy(local); if (s.at) s.at.copy(local); } }
    // distancia del origen a la base, en reposo (en mundo: el objeto puede estar dentro de un cajón)
    this.bottom = object.getWorldPosition(new THREE.Vector3()).y - box.min.y;
    // 'flat': giro que lleva su eje más fino a la vertical (virgin.js lo usa para el rosario)
    if (upright === 'flat') {
      const lb = new THREE.Box3(), inv = new THREE.Matrix4().copy(object.matrixWorld).invert();
      object.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); lb.union(o.geometry.boundingBox.clone().applyMatrix4(_m4.multiplyMatrices(inv, o.matrixWorld))); } });
      const s = lb.getSize(_v);
      const thin = s.x <= s.y && s.x <= s.z ? 'x' : s.y <= s.z ? 'y' : 'z';
      this.flatQ = new THREE.Quaternion().setFromUnitVectors(_w.set(0, 0, 0).setComponent('xyz'.indexOf(thin), 1), new THREE.Vector3(0, 1, 0));
    }
    this.vel = new THREE.Vector3(); // velocidad del centro (mundo, m/s)
    this.spin = new THREE.Vector3(); // velocidad de giro (mundo, rad/s)
    this.falling = false; // suelto y moviéndose (quien lo pare a mano, lo pone a false)
    this.flatOff = 0.002; // (de antes: ya no hace falta para posarlo, se mide su caja)
    // estado de la simulación (todo creado aquí: nada nuevo en cada fotograma)
    this.ph = {
      mode: null, // null · 'fly' (cae) · 'settle' (se asienta en su cara)
      t: 0, st: 0, dur: 0, still: 0, calm: 0, snd: -9, kicks: 0, tips: 0, ground: false,
      c: new THREE.Vector3(), q: new THREE.Quaternion(), cp: new THREE.Vector3(), qp: new THREE.Quaternion(),
      c0: new THREE.Vector3(), q0: new THREE.Quaternion(), c1: new THREE.Vector3(), q1: new THREE.Quaternion(),
      cl: new THREE.Vector3(), inv: new THREE.Vector3(), size: new THREE.Vector3(), scale: 1,
      pts: null, n: 0, nc: 0, faces: null, nf: 0, thin: 1, paper: 0, round: -1, tall: false, e: 0.3, mu: 0.5,
      sig: -1, meshes: [], f1: Math.random() * 6.28, f2: Math.random() * 6.28,
      pm: new THREE.Matrix4(), pqi: new THREE.Quaternion(),
    };
    object.traverse((m) => { if (m.isMesh) this.ph.meshes.push(m); });
    this.measure();
    this.good = null; // último sitio bueno: { parent, p, q, pose } (coordenadas de su padre)
    this.rescue = null; // la vuelta a su sitio (parpadeando)
    this.hspin = new THREE.Vector3(); // giro de la mano que lo lleva (suavizado)
    this.hq = new THREE.Quaternion();
    this.hqOk = false;
  }

  // ------------------------------------------------------------------ su forma
  // La caja del objeto en sus propios ejes (sin las piezas blandas, si tiene otras: la cinta de la
  // llave), sus puntos de choque, las caras sobre las que se queda y su material. Se rehace si
  // cambia su geometría (un papel doblado que se despliega al cogerlo).
  measure() {
    const P = this.ph, o = this.object, T = TUNING.physics;
    let sig = 0, solid = 0;
    for (const m of P.meshes) if (m.visible) { sig += m.geometry.id * 7 + 1; if (!isSoft(m, T)) solid++; }
    if (P.pts && sig === P.sig) return;
    P.sig = sig;
    o.updateWorldMatrix(true, true);
    _m4.copy(o.matrixWorld).invert();
    _box.makeEmpty();
    for (const m of P.meshes) {
      if (!m.visible || (solid && isSoft(m, T))) continue;
      let bb; // (instanciado, como las cuentas del rosario: la caja de todas sus piezas)
      if (m.isInstancedMesh) { if (!m.boundingBox) m.computeBoundingBox(); bb = m.boundingBox; } else { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); bb = m.geometry.boundingBox; }
      _gb.copy(bb).applyMatrix4(_m4b.multiplyMatrices(_m4, m.matrixWorld));
      _box.union(_gb);
    }
    if (_box.isEmpty()) _box.set(_v.set(-0.02, -0.02, -0.02), _w.set(0.02, 0.02, 0.02));
    o.getWorldScale(_v);
    P.scale = (_v.x + _v.y + _v.z) / 3;
    _box.getCenter(P.cl);
    const s = _box.getSize(P.size).multiplyScalar(P.scale).max(_v.set(0.002, 0.002, 0.002));
    const mn = Math.min(s.x, s.y, s.z), mx = Math.max(s.x, s.y, s.z), md = s.x + s.y + s.z - mn - mx;
    P.thin = s.x <= s.y && s.x <= s.z ? 0 : s.y <= s.z ? 1 : 2;
    // papel: de cara frena mucho (planea); grueso o pequeño, no
    const pk = T.paper?.[this.id];
    P.paper = pk != null ? pk : this.sound === 'paper' && mn <= 0.0105 && md >= 0.05 ? T.paper?.default ?? 9 : 0;
    const ra = T.round?.[this.id];
    P.round = ra ? 'xyz'.indexOf(ra) : -1;
    P.tall = !P.paper && this.upright !== 'flat' && mx >= 1.6 * md;
    const mat = P.paper ? 'paper' : T.restitution[this.sound] != null ? this.sound : 'wood';
    P.e = T.restitution[mat] * clamp(0.18 / mx, 0.55, 1); // lo grande rebota menos
    P.mu = T.friction[mat];
    // inercia de una caja (por kg)
    const ix = (s.y * s.y + s.z * s.z) / 12, iy = (s.x * s.x + s.z * s.z) / 12, iz = (s.x * s.x + s.y * s.y) / 12;
    P.inv.set(1 / Math.max(ix, 1e-6), 1 / Math.max(iy, 1e-6), 1 / Math.max(iz, 1e-6));
    const pts = [], faces = [];
    const hx = s.x / 2, hy = s.y / 2, hz = s.z / 2, H = [hx, hy, hz];
    const flat = this.upright === 'flat' || P.paper > 0;
    if (P.round >= 0) {
      // lo redondo: aros de 8 puntos (los de los extremos primero: son sus «esquinas»)
      const a = P.round, b = (a + 1) % 3, c = (a + 2) % 3, L = s.getComponent(a);
      const R = Math.max(s.getComponent(b), s.getComponent(c)) / 2 * OCT_R;
      const rings = Math.max(2, Math.ceil(L / 0.1) + 1), us = [0, 1];
      for (let j = 1; j < rings - 1; j++) us.push(j / (rings - 1));
      for (const u of us) {
        for (let i = 0; i < OCT; i++) {
          const ang = (i + 0.5) * (2 * Math.PI / OCT), p = [0, 0, 0];
          p[a] = (u - 0.5) * L; p[b] = Math.cos(ang) * R; p[c] = Math.sin(ang) * R;
          pts.push(p);
        }
      }
      P.nc = 2 * OCT;
      for (let i = 0; i < OCT; i++) { const ang = i * (2 * Math.PI / OCT), f = [0, 0, 0]; f[b] = Math.cos(ang); f[c] = Math.sin(ang); faces.push(f); }
      for (const sg of [-1, 1]) { const f = [0, 0, 0]; f[a] = sg; faces.push(f); }
    } else {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push([sx * hx, sy * hy, sz * hz]);
      P.nc = 8;
      // aristas largas: un punto cada ≤ 10 cm (se apoya en un borde aunque sus esquinas queden fuera)
      for (let a = 0; a < 3; a++) {
        const L = s.getComponent(a), k = Math.ceil(L / 0.1);
        if (L <= 0.12) continue;
        const b = (a + 1) % 3, c = (a + 2) % 3;
        for (let j = 1; j < k; j++) {
          for (const sb of [-1, 1]) for (const sc of [-1, 1]) { const p = [0, 0, 0]; p[a] = -H[a] + (j * L) / k; p[b] = sb * H[b]; p[c] = sc * H[c]; pts.push(p); }
        }
      }
      // las caras anchas de lo plano: una rejilla (se queda encima de algo más pequeño que él)
      if (flat) {
        const a = P.thin, b = (a + 1) % 3, c = (a + 2) % 3, kb = Math.ceil(s.getComponent(b) / 0.1), kc = Math.ceil(s.getComponent(c) / 0.1);
        for (let i = 1; i < kb; i++) {
          for (let j = 1; j < kc; j++) {
            for (const sa of [-1, 1]) { const p = [0, 0, 0]; p[a] = sa * H[a]; p[b] = -H[b] + (i * 2 * H[b]) / kb; p[c] = -H[c] + (j * 2 * H[c]) / kc; pts.push(p); }
          }
        }
      }
      for (let a = 0; a < 3; a++) {
        if (flat && a !== P.thin) continue;
        for (const sg of [-1, 1]) { const f = [0, 0, 0]; f[a] = sg; faces.push(f); }
      }
    }
    P.n = Math.min(pts.length, MAXC - 12);
    P.pts = new Float32Array(P.n * 3);
    for (let i = 0; i < P.n; i++) P.pts.set(pts[i], i * 3);
    P.nf = faces.length;
    P.faces = new Float32Array(faces.flat());
  }

  // ------------------------------------------------------------------ agarre
  onGrab(h, plan) {
    this.takeGood();
    this.falling = false;
    this.hqOk = false;
    this.hspin.set(0, 0, 0);
    if (plan && h.rig) {
      // el objeto va a la mano: de donde está a como lo rodea la mano (grips.js), en 0,1 s
      h.rig.root.attach(this.object);
      const o = this.object;
      _m4.copy(plan.rootW).invert().multiply(o.matrixWorld); // el objeto visto desde la mano planeada
      const to = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
      _m4.decompose(to.p, to.q, to.s);
      this.snap = { t: 0, p0: o.position.clone(), q0: o.quaternion.clone(), p1: to.p, q1: to.q };
    } else {
      h.point.attach(this.object);
      this.snap = null;
    }
    h.haptic(0.25, 25);
    this.onGrabCb?.(this);
  }

  onHold(h, dt) {
    this.trackHand(h, dt);
    const s = this.snap;
    if (!s || s.t >= 1) return;
    s.t = Math.min(1, s.t + dt / 0.1);
    const k = 1 - (1 - s.t) * (1 - s.t);
    this.object.position.lerpVectors(s.p0, s.p1, k);
    this.object.quaternion.slerpQuaternions(s.q0, s.q1, k);
  }

  // el giro de la mano mientras lo lleva (para soltarlo con el mismo giro)
  trackHand(h, dt) {
    if (!(dt > 0) || !h.quaternion) return;
    if (this.hqOk) {
      _q.copy(h.quaternion).multiply(_qi.copy(this.hq).invert());
      if (_q.w < 0) { _q.x = -_q.x; _q.y = -_q.y; _q.z = -_q.z; _q.w = -_q.w; }
      const s = Math.sqrt(_q.x * _q.x + _q.y * _q.y + _q.z * _q.z);
      if (s > 1e-7) _v.set(_q.x / s, _q.y / s, _q.z / s).multiplyScalar((2 * Math.atan2(s, _q.w)) / dt);
      else _v.set(0, 0, 0);
      this.hspin.lerp(_v, Math.min(1, dt * 18));
    }
    this.hq.copy(h.quaternion);
    this.hqOk = true;
  }

  onRelease(h) {
    const T = TUNING.physics;
    this.snap = null;
    this.home.attach(this.object);
    this.vel.copy(h.velocity).multiplyScalar(TUNING.interaction.throwScale);
    this.spin.copy(this.hspin).multiplyScalar(T.throwSpin);
    // el centro no está en la mano: si la muñeca gira, va más deprisa (un lanzamiento de muñeca)
    if (h.position && this.spin.lengthSq() > 0.01) {
      this.object.updateWorldMatrix(true, false);
      _p.copy(this.ph.cl).applyMatrix4(this.object.matrixWorld);
      this.vel.add(_v.crossVectors(this.spin, _r.subVectors(_p, h.position)));
    }
    this.falling = true;
    this.released();
  }

  // empieza a caer (o se queda, si lo has dejado con cuidado)
  released() {
    this.startSim();
    this.tryPlace();
  }

  // en pantalla: E lo coge (flota delante) y E lo suelta
  onUse(sys) {
    if (sys.desktopHeld === this) {
      this.home.attach(this.object);
      sys.desktopHeld = null;
      this.held = null;
      this.vel.set(0, 0, 0);
      const k = TUNING.physics.dropSpin; // soltarlo sin más: casi sin giro (pero no como un robot)
      this.spin.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
      this.falling = true;
      this.released();
      return;
    }
    if (sys.desktopHeld) return;
    this.takeGood();
    this.falling = false; // si aún caía, deja de caer: ya está en la mano
    this.vel.set(0, 0, 0);
    sys.desktopHold.attach(this.object);
    this.object.position.set(0, 0, 0);
    this.held = sys.desktopHand;
    sys.desktopHeld = this;
    this.onGrabCb?.(this);
  }

  // ------------------------------------------------------------------ cada fotograma
  update(dt) {
    this.keepTrack(dt);
    if (!this.falling) { this.ph.mode = null; return; }
    if (!this.ph.mode) this.startSim(); // (un guion lo ha soltado: vel y spin ya puestos)
    this.simulate(dt);
  }

  // su sitio bueno y la vuelta a él (lo comparten las piezas que llevan su propia caída)
  keepTrack(dt) {
    if (this.rescue) this.runRescue(dt);
    else if (!this.good && this.enabled && !this.held && !this.falling && this.canKeep()) this.keepGood(); // donde empieza
  }

  // empieza a simular desde donde está ahora
  startSim() {
    const P = this.ph, o = this.object;
    this.measure();
    this.cacheParent();
    o.updateWorldMatrix(true, false);
    o.matrixWorld.decompose(_v, P.q, _w);
    P.c.copy(P.cl).multiplyScalar(P.scale).applyQuaternion(P.q).add(_v);
    P.mode = 'fly';
    P.t = 0; P.still = 0; P.calm = 0; P.snd = -9; P.kicks = 0; P.tips = 0; P.ground = false;
    this.outOfFurniture();
  }

  // soltado con el centro dentro de un mueble (por debajo de su tapa; en pantalla, pegado al armario):
  // sale por el lado más cercano, para no perderse dentro
  outOfFurniture() {
    const P = this.ph, c = P.c, boxes = this.handBoxes();
    if (!boxes) return;
    const r = Math.min(P.size.x, P.size.y, P.size.z) / 2 + 0.02;
    for (let k = 0; k < boxes.length; k++) {
      const b = boxes[k];
      if (c.x <= b.x0 + 0.01 || c.x >= b.x1 - 0.01 || c.z <= b.z0 + 0.01 || c.z >= b.z1 - 0.01 || c.y >= b.y1 - 0.01) continue;
      const d0 = c.x - b.x0, d1 = b.x1 - c.x, d2 = c.z - b.z0, d3 = b.z1 - c.z, m = Math.min(d0, d1, d2, d3);
      if (m === d0) c.x = b.x0 - r; else if (m === d1) c.x = b.x1 + r; else if (m === d2) c.z = b.z0 - r; else c.z = b.z1 + r;
    }
  }

  cacheParent() {
    const par = this.object.parent, P = this.ph;
    if (!par) { P.pm.identity(); P.pqi.identity(); return; }
    par.updateWorldMatrix(true, false);
    P.pm.copy(par.matrixWorld).invert();
    par.getWorldQuaternion(P.pqi).invert();
  }

  // el objeto con su centro en c y girado q (mundo), en coordenadas de su padre
  putAt(c, q) {
    const P = this.ph, o = this.object;
    _v.copy(P.cl).multiplyScalar(P.scale).applyQuaternion(q);
    o.position.copy(c).sub(_v).applyMatrix4(P.pm);
    o.quaternion.copy(P.pqi).multiply(q);
  }

  simulate(dt) {
    const P = this.ph, T = TUNING.physics;
    if (P.mode === 'settle') { this.runSettle(dt); return; }
    const n = Math.min(6, Math.max(1, Math.ceil(dt / T.substep))), h = dt / n;
    for (let i = 0; i < n; i++) this.step(h, T);
    this.putAt(P.c, P.q);
    // quieto un momento (apoyado y casi sin moverse): se asienta (o, si se ha quedado de canto, se vuelca)
    const v2 = this.vel.lengthSq(), w2 = this.spin.lengthSq();
    const slow = P.ground && v2 < T.sleepSpeed * T.sleepSpeed && w2 < T.sleepSpin * T.sleepSpin;
    P.still = slow ? P.still + dt : 0;
    P.calm = P.ground && v2 < 0.12 && w2 < 6 ? P.calm + dt : 0; // ya sin botar (aunque aún se balancee)
    if (P.calm > T.tipTime && this.tipOver()) { P.calm = -0.3; return; }
    if (P.t > T.maxTime || P.c.y < -1 || P.still > T.sleepTime) this.beginSettle();
  }

  // Se ha quedado de canto (sobre una base estrecha para lo alto que es: una botella de pie, la
  // escopeta sobre el lomo): el empujón justo para que se vuelque sobre una cara ancha, como haría
  // de verdad. Lo que dejas tú con cuidado no pasa por aquí.
  tipOver() {
    const P = this.ph, T = TUNING.physics, s = P.size;
    if (this.upright === 'flat' || P.paper || P.tips >= 3) return false;
    let best = -2, bi = 0;
    for (let i = 0; i < P.nf; i++) { const d = -_n.fromArray(P.faces, i * 3).applyQuaternion(P.q).y; if (d > best) { best = d; bi = i; } }
    if (best < Math.cos(T.settleTilt * DEG)) return false; // apoyado torcido en dos sitios: así se queda
    let narrow, height, k;
    _n.fromArray(P.faces, bi * 3).applyQuaternion(P.q); // la cara de abajo (mundo)
    if (P.round >= 0) {
      if (bi < OCT) return false; // tumbado sobre su costado
      const a = P.round;
      narrow = Math.max(s.getComponent((a + 1) % 3), s.getComponent((a + 2) % 3)) / 2;
      height = s.getComponent(a) / 2;
      k = (a + 1) % 3;
      // hacia donde se inclina (o hacia cualquier lado)
      _e2.set(0, 0, 0).setComponent(a, 1).applyQuaternion(P.q).setY(0);
      if (_e2.lengthSq() < 1e-6) _e2.set(Math.random() - 0.5, 0, Math.random() - 0.5);
      _e2.normalize();
      _e1.crossVectors(UP, _e2);
    } else {
      const fl = _t.fromArray(P.faces, bi * 3);
      const a = Math.abs(fl.x) > 0.5 ? 0 : Math.abs(fl.y) > 0.5 ? 1 : 2, b = (a + 1) % 3, c = (a + 2) % 3;
      narrow = Math.min(s.getComponent(b), s.getComponent(c)) / 2;
      height = s.getComponent(a) / 2;
      k = s.getComponent(b) > s.getComponent(c) ? b : c; // a lo largo del canto largo de la base
      _e1.set(0, 0, 0).setComponent(k, 1).applyQuaternion(P.q); // eje del vuelco
      _e2.set(0, 0, 0).setComponent(k === b ? c : b, Math.random() < 0.5 ? -1 : 1).applyQuaternion(P.q); // hacia dónde
    }
    if (narrow >= T.precarious * height) return false;
    // gira sobre el canto de ese lado (el canto no se mueve: el centro sube por encima de él), con
    // bastante más de lo justo para pasarlo (de verdad no se habría quedado así ni un momento)
    const d = Math.hypot(narrow, height), ie = 1 / P.inv.getComponent(k) + d * d;
    let wv = T.tipBoost * Math.sqrt((2 * T.gravity * (d - height)) / ie);
    _p.copy(P.c).addScaledVector(_n, height).addScaledVector(_e2, narrow); // el canto
    _r.subVectors(P.c, _p);
    if (_a.crossVectors(_e1, _r).dot(_e2) < 0) wv = -wv; // que el centro vaya hacia ese canto
    this.spin.copy(_e1).multiplyScalar(wv);
    this.vel.crossVectors(this.spin, _r);
    P.tips++;
    P.still = 0;
    return true;
  }

  // ------------------------------------------------------------------ un paso de la simulación
  step(h, T) {
    const P = this.ph, v = this.vel, w = this.spin;
    P.cp.copy(P.c);
    P.qp.copy(P.q);
    P.t += h;
    v.y -= T.gravity * h;
    if (P.paper) this.aero(h, T);
    else {
      v.multiplyScalar(Math.max(0, 1 - T.linDrag * h));
      w.multiplyScalar(Math.max(0, 1 - (T.angDrag + (P.round >= 0 && P.ground ? T.rollDrag : 0)) * h)); // (lo que rueda, frena)
    }
    P.c.addScaledVector(v, h);
    // giro: q += ½·h·(ω, 0)·q
    const q = P.q, hx = w.x * h * 0.5, hy = w.y * h * 0.5, hz = w.z * h * 0.5, x = q.x, y = q.y, z = q.z, qw = q.w;
    q.set(x + hx * qw + hy * z - hz * y, y + hy * qw + hz * x - hx * z, z + hz * qw + hx * y - hy * x, qw - hx * x - hy * y - hz * z).normalize();
    this.contacts();
    this.solve(T);
  }

  // un papel en el aire: de cara frena mucho y de canto poco (así planea hacia donde está ladeado),
  // el aire lo pone de cara a donde va (se mece como una hoja) y aletea un poco
  aero(h, T) {
    const P = this.ph, v = this.vel, w = this.spin;
    _n.set(0, 0, 0).setComponent(P.thin, 1).applyQuaternion(P.q);
    const vn = v.dot(_n);
    _t.copy(v).addScaledVector(_n, -vn);
    const vt = _t.length(), kN = P.paper, kT = kN * T.paperEdge;
    v.addScaledVector(_n, -kN * vn * Math.abs(vn) * h).addScaledVector(_t, -kT * vt * h);
    const sp = v.length();
    if (sp > 0.03) {
      w.addScaledVector(_a.crossVectors(_n, v), T.paperTurn * v.dot(_n) * h);
      const f = T.paperFlutter * Math.min(1.5, sp) * h;
      _e1.set(0, 0, 0).setComponent((P.thin + 1) % 3, 1).applyQuaternion(P.q);
      _e2.set(0, 0, 0).setComponent((P.thin + 2) % 3, 1).applyQuaternion(P.q);
      w.addScaledVector(_e1, f * Math.sin(P.t * 7.3 + P.f1)).addScaledVector(_e2, f * Math.sin(P.t * 5.1 + P.f2));
    }
    // el giro se apaga: de canto deprisa (no da vueltas sin fin), en su plano menos (gira al caer)
    const wn = w.dot(_n);
    w.addScaledVector(_n, -wn).multiplyScalar(Math.exp(-T.paperTumbleDrag * h)).addScaledVector(_n, wn * Math.exp(-T.paperSpinDrag * h));
  }

  // los puntos que tocan algo: suelo y superficies (de los muebles, la balda…), techo, paredes y
  // costados de los muebles (solo si el punto entra desde fuera, por debajo de su tapa)
  contacts() {
    const P = this.ph, q = P.q, c = P.c, sup = this.world?.supportAt, clampIn = this.world?.clampInside;
    const boxes = this.handBoxes(), dyn = this.sys?.collider?.house?.colliders?.dynamic;
    nC = 0;
    P.ground = false;
    // (al soltarlo, la mano puede haberlo hundido algo en la mesa: la mesa cuenta igual)
    const slack = P.t < 0.1 ? 0.1 : 0.004;
    for (let i = 0; i < P.n; i++) {
      _r.fromArray(P.pts, i * 3).applyQuaternion(q);
      const px = c.x + _r.x, py = c.y + _r.y, pz = c.z + _r.z;
      _p.fromArray(P.pts, i * 3).applyQuaternion(P.qp).add(P.cp); // donde estaba al empezar el paso
      const g = sup ? sup(px, pz, Math.max(py, _p.y) + slack) : 0;
      if (py < g) { this.addContact(_r, 0, 1, 0, g - py); P.ground = true; }
      else if (py > CEIL) this.addContact(_r, 0, -1, 0, py - CEIL);
      if (i >= P.nc) continue;
      // paredes: lo que la casa no deja pasar (clampInside), como una pared contra la que rebota
      if (clampIn) {
        _h.set(px, py, pz);
        clampIn(_h, 0.012);
        const dx = _h.x - px, dz = _h.z - pz, d = Math.hypot(dx, dz);
        if (d > 1e-5) this.addContact(_r, dx / d, 0, dz / d, d);
      }
      if (boxes) for (let k = 0; k < boxes.length; k++) this.sideHit(boxes[k], boxes[k].y1, px, py, pz);
      if (dyn) for (let k = 0; k < dyn.length; k++) if (!dyn[k].pushable) this.sideHit(dyn[k], 2.2, px, py, pz);
    }
  }

  // un punto que entra en la planta de un mueble por un costado (por debajo de su tapa): choca
  sideHit(b, top, px, py, pz) {
    if (px <= b.x0 || px >= b.x1 || pz <= b.z0 || pz >= b.z1 || py >= top - 0.003) return;
    const ox = _p.x < b.x0 ? b.x0 - _p.x : _p.x > b.x1 ? _p.x - b.x1 : 0, oz = _p.z < b.z0 ? b.z0 - _p.z : _p.z > b.z1 ? _p.z - b.z1 : 0;
    if (ox <= 0 && oz <= 0) return; // ya estaba dentro (cayó por arriba): no es un costado
    if (ox >= oz) { if (_p.x < b.x0) this.addContact(_r, -1, 0, 0, px - b.x0); else this.addContact(_r, 1, 0, 0, b.x1 - px); }
    else if (_p.z < b.z0) this.addContact(_r, 0, 0, -1, pz - b.z0);
    else this.addContact(_r, 0, 0, 1, b.z1 - pz);
  }

  addContact(r, nx, ny, nz, d) {
    if (nC >= MAXC) return;
    const k = nC * 3;
    CR[k] = r.x; CR[k + 1] = r.y; CR[k + 2] = r.z;
    CN[k] = nx; CN[k + 1] = ny; CN[k + 2] = nz;
    CD[nC] = d;
    nC++;
  }

  // inversa de la inercia en mundo aplicada a x → out
  iinv(x, out) {
    const P = this.ph;
    out.copy(x).applyQuaternion(_qi.copy(P.q).invert());
    out.x *= P.inv.x; out.y *= P.inv.y; out.z *= P.inv.z;
    return out.applyQuaternion(P.q);
  }

  // 1 / (masa efectiva) en la dirección d, en el punto r (por kg)
  kInv(r, d) { return 1 + d.dot(_b.crossVectors(this.iinv(_a.crossVectors(r, d), _b), r)); }

  impulse(r, j) {
    this.vel.add(j);
    this.spin.add(this.iinv(_a.crossVectors(r, j), _b));
  }

  // choques: impulsos en cada punto (rebote si llega deprisa, roce) y sacarlo de lo que ha atravesado
  solve(T) {
    const P = this.ph, v = this.vel, w = this.spin;
    if (!nC) return;
    let hit = 0;
    for (let k = 0; k < nC; k++) {
      _r.fromArray(CR, k * 3); _n.fromArray(CN, k * 3);
      const vn = _v.crossVectors(w, _r).add(v).dot(_n);
      CB[k] = vn < -T.bounceMin ? -P.e * vn : 0; // velocidad de salida que se busca
      CJ[k] = 0;
      CK[k] = 1 / this.kInv(_r, _n);
      if (-vn > hit) hit = -vn;
    }
    // un golpe: suena (uno por bote, más flojo cada vez) y, si es alto y delgado, se desequilibra
    if (hit > T.soundMin && P.t - P.snd > T.soundGap) { P.snd = P.t; this.landFx(hit); }
    if (P.tall && hit > 1.2 && P.kicks < 2) {
      P.kicks++;
      const k = T.tallTopple * Math.min(3, hit), a = Math.random() * Math.PI * 2;
      w.x += Math.cos(a) * k; w.z += Math.sin(a) * k;
    }
    for (let it = 0; it < T.iterations; it++) {
      for (let k = 0; k < nC; k++) {
        _r.fromArray(CR, k * 3); _n.fromArray(CN, k * 3);
        let vp = _v.crossVectors(w, _r).add(v);
        const vn = vp.dot(_n);
        const j0 = CJ[k], j1 = Math.max(0, j0 + (CB[k] - vn) * CK[k]), dj = j1 - j0;
        CJ[k] = j1;
        if (dj !== 0) this.impulse(_r, _t.copy(_n).multiplyScalar(dj));
        // roce: frena el deslizamiento en el punto (como mucho μ veces lo que empuja)
        vp = _v.crossVectors(w, _r).add(v);
        _t.copy(vp).addScaledVector(_n, -vp.dot(_n));
        const lt = _t.length();
        if (lt < 1e-6 || j1 <= 0) continue;
        _t.multiplyScalar(-1 / lt);
        const jt = Math.min(lt / this.kInv(_r, _t), P.mu * j1);
        this.impulse(_r, _t.multiplyScalar(jt));
      }
    }
    // sacarlo de lo que se ha metido (lo más hondo en cada sentido)
    let up = 0, dn = 0, xp = 0, xn = 0, zp = 0, zn = 0;
    for (let k = 0; k < nC; k++) {
      const d = Math.max(0, CD[k] - 0.0005), nx = CN[k * 3], ny = CN[k * 3 + 1], nz = CN[k * 3 + 2];
      if (ny > 0.5) up = Math.max(up, d * ny); else if (ny < -0.5) dn = Math.max(dn, -d * ny);
      if (nx > 0) xp = Math.max(xp, d * nx); else xn = Math.max(xn, -d * nx);
      if (nz > 0) zp = Math.max(zp, d * nz); else zn = Math.max(zn, -d * nz);
    }
    P.c.x += xp - xn; P.c.y += up - dn; P.c.z += zp - zn;
  }

  // las cajas de los muebles para las manos (las mismas que usa la mano: handcollide.js)
  handBoxes() {
    const b = this.sys?.collider?.boxes;
    if (b) return b;
    return Grabbable.env?.boxes?.() || null;
  }

  // ------------------------------------------------------------------ asentarse
  // Dónde se queda (c1, q1): sobre la cara que mira más hacia abajo (de plano lo plano), con su
  // punto más bajo encima de lo más alto que tenga debajo; si está apoyado en dos sitios (torcido,
  // contra algo), tal cual. force: alinear la cara aunque esté torcido. Devuelve lo torcido (rad).
  settleTarget(c, q, c1, q1, force = false, slack = 0.03) {
    const P = this.ph, T = TUNING.physics, sup = this.world?.supportAt;
    let best = -2, bi = 0;
    for (let i = 0; i < P.nf; i++) {
      const d = -_n.fromArray(P.faces, i * 3).applyQuaternion(q).y;
      if (d > best) { best = d; bi = i; }
    }
    const tilt = Math.acos(clamp(best, -1, 1));
    q1.copy(q);
    c1.copy(c);
    if (!force && tilt > T.settleTilt * DEG && this.upright !== 'flat' && !P.paper) return tilt;
    _n.fromArray(P.faces, bi * 3).applyQuaternion(q);
    q1.premultiply(_q.setFromUnitVectors(_n, DOWN));
    let lo = Infinity, cur = Infinity;
    for (let i = 0; i < P.n; i++) {
      const y = _r.fromArray(P.pts, i * 3).applyQuaternion(q1).y;
      if (y < lo) lo = y;
      const yc = _r.fromArray(P.pts, i * 3).applyQuaternion(q).y;
      if (yc < cur) cur = yc;
    }
    // lo más alto que tiene debajo (sin pasar de donde está ahora su punto más bajo)
    let g = 0;
    for (let i = 0; i < P.n; i++) {
      _r.fromArray(P.pts, i * 3).applyQuaternion(q1);
      if (_r.y > lo + 0.004) continue;
      const s = sup ? sup(c.x + _r.x, c.z + _r.z, c.y + cur + slack) : 0;
      if (s > g) g = s;
    }
    c1.y = g - lo + 0.0005;
    // sin meterse en las paredes al tumbarse
    const clampIn = this.world?.clampInside;
    if (clampIn) {
      let dx = 0, dz = 0;
      for (let i = 0; i < P.nc; i++) {
        _r.fromArray(P.pts, i * 3).applyQuaternion(q1).add(c1);
        _h.copy(_r);
        clampIn(_h, 0.012);
        if (Math.abs(_h.x - _r.x) > Math.abs(dx)) dx = _h.x - _r.x;
        if (Math.abs(_h.z - _r.z) > Math.abs(dz)) dz = _h.z - _r.z;
      }
      c1.x += dx; c1.z += dz;
    }
    return tilt;
  }

  beginSettle() {
    const P = this.ph;
    this.settleTarget(P.c, P.q, P.c1, P.q1);
    P.c0.copy(P.c);
    P.q0.copy(P.q);
    P.dur = 0.05 + P.q.angleTo(P.q1) * 0.4 + Math.min(0.12, P.c0.distanceTo(P.c1) * 3);
    P.st = 0;
    P.mode = 'settle';
  }

  runSettle(dt) {
    const P = this.ph;
    P.st += dt;
    const u = Math.min(1, P.st / P.dur), k = ease(u);
    P.c.lerpVectors(P.c0, P.c1, k);
    P.q.slerpQuaternions(P.q0, P.q1, k);
    this.putAt(P.c, P.q);
    if (u >= 1) this.finishRest();
  }

  // dejarlo con cuidado: despacio, casi derecho (sobre una de sus caras) y a pocos cm de algo
  tryPlace() {
    const P = this.ph, T = TUNING.physics.place;
    if (P.mode !== 'fly' || this.vel.length() > T.speed || this.spin.length() > T.spin) return false;
    const tilt = this.settleTarget(P.c, P.q, P.c1, P.q1, true, 0.1);
    if (tilt > T.tilt * DEG) return false;
    const gap = P.c.y - P.c1.y;
    if (gap > T.gap || gap < -0.1) return false; // (la mano lo puede hundir un poco en la mesa)
    // con el centro encima de lo que lo sostiene (si no, se vuelca: que caiga)
    const lo = P.c1.y - this.halfDown(P.q1);
    const g = this.world?.supportAt?.(P.c1.x, P.c1.z, lo + 0.006) ?? 0;
    if (g < lo - 0.01) return false;
    P.c0.copy(P.c);
    P.q0.copy(P.q);
    P.dur = 0.07 + Math.max(0, gap) * 2;
    P.st = 0;
    P.mode = 'settle';
    if (gap > 0.015) this.landFx(0.5);
    return true;
  }

  // del centro a su punto más bajo, girado q
  halfDown(q) {
    const P = this.ph;
    let lo = 0;
    for (let i = 0; i < P.n; i++) { const y = _r.fromArray(P.pts, i * 3).applyQuaternion(q).y; if (y < lo) lo = y; }
    return -lo;
  }

  // ya quieto: suelta la sombra y, si es una cosa clave y no se alcanza, a su sitio
  finishRest() {
    this.ph.mode = null;
    this.falling = false;
    this.vel.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.onDropCb?.(this);
    if (this.reachable()) { if (this.canKeep()) this.keepGood(); }
    else if (this.isKey()) this.startRescue();
  }

  // ------------------------------------------------------------------ su sitio bueno
  isKey() { return TUNING.physics.keyItems.includes(this.id); }
  canKeep() { return !this.frozen; }

  keepGood() {
    const o = this.object;
    if (!o.parent) return;
    const g = this.good || (this.good = { parent: null, p: new THREE.Vector3(), q: new THREE.Quaternion(), pose: null });
    g.parent = o.parent;
    g.p.copy(o.position);
    g.q.copy(o.quaternion);
    g.pose = this.pose ?? null;
  }

  // lo coges de donde estaba quieto: ese es su sitio bueno (si desde ahí se alcanza)
  takeGood() {
    this.stopRescue();
    if (!this.falling && !this.ph.mode && this.canKeep() && this.object.parent && this.reachable()) this.keepGood();
  }

  // ¿lo alcanza la mano desde donde está? (VR: la mano no entra en los muebles ni atraviesa paredes)
  // c, q: su centro y su giro en el mundo (por omisión, donde está ahora)
  reachable(c = null, q = null) {
    const P = this.ph, T = TUNING.physics, env = Grabbable.env;
    if (!c) {
      this.object.updateWorldMatrix(true, false);
      this.object.matrixWorld.decompose(_v, _q0, _w);
      q = _q0;
      c = _c0.copy(P.cl).multiplyScalar(P.scale).applyQuaternion(q).add(_v);
    }
    if (c.y < -0.05) return false; // bajo el suelo
    if (env?.inRooms && !env.inRooms(c, 0)) return false; // fuera de las habitaciones
    let lo = Infinity;
    for (let i = 0; i < P.n; i++) { const y = c.y + _r.fromArray(P.pts, i * 3).applyQuaternion(q).y; if (y < lo) lo = y; }
    if (lo > T.reachTop) return false; // muy alto (encima del armario)
    const boxes = this.handBoxes() || [];
    for (let i = -1; i < P.nc; i++) {
      if (i < 0) _a.copy(c);
      else _a.fromArray(P.pts, i * 3).applyQuaternion(q).add(c);
      if (this.touchable(_a, boxes)) return true;
    }
    return false;
  }

  // ¿puede la mano ponerse cerca de p (a menos de reach) sin meterse en un mueble ni en la pared?
  touchable(p, boxes) {
    const R = TUNING.physics.reach;
    const y = Math.max(p.y, HAND_R);
    if (this.handFits(p, p.x, y, p.z, boxes, R)) return true;
    for (let k = 0; k < boxes.length; k++) {
      const b = boxes[k];
      if (p.x < b.x0 - R - HAND_R || p.x > b.x1 + R + HAND_R || p.z < b.z0 - R - HAND_R || p.z > b.z1 + R + HAND_R || p.y > b.y1 + R + HAND_R) continue;
      const o = HAND_R + 0.005;
      if (this.handFits(p, p.x, b.y1 + o, p.z, boxes, R) || this.handFits(p, b.x0 - o, y, p.z, boxes, R) || this.handFits(p, b.x1 + o, y, p.z, boxes, R) ||
        this.handFits(p, p.x, y, b.z0 - o, boxes, R) || this.handFits(p, p.x, y, b.z1 + o, boxes, R)) return true;
    }
    return false;
  }

  handFits(p, x, y, z, boxes, R) {
    _h.set(x, y, z);
    if (_h.distanceTo(p) > R || y > TUNING.physics.reachTop + 0.1) return false;
    const env = Grabbable.env;
    if (env?.inRooms && !env.inRooms(_h, HAND_R - 0.01)) return false;
    for (let k = 0; k < boxes.length; k++) {
      const b = boxes[k];
      if (x > b.x0 - HAND_R && x < b.x1 + HAND_R && z > b.z0 - HAND_R && z < b.z1 + HAND_R && y < b.y1 + HAND_R) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ la vuelta a su sitio
  startRescue() {
    const o = this.object;
    this.rescue = { t: 0, phase: 0, parent: o.parent, at: o.position.clone() };
  }

  stopRescue() {
    if (!this.rescue) return;
    this.rescue = null;
    this.object.visible = true;
  }

  // espera un poco, parpadea donde está, aparece en su sitio parpadeando y se queda
  runRescue(dt) {
    const R = this.rescue, o = this.object, T = TUNING.physics;
    if (this.held || this.falling || o.parent !== R.parent || o.position.distanceToSquared(R.at) > 1e-4) { this.stopRescue(); return; } // (lo ha cogido o movido otro)
    R.t += dt;
    if (R.phase === 0) { if (R.t >= T.rescueDelay) { R.phase = 1; R.t = 0; } return; }
    // parpadeo irregular (en su sitio, cada vez más encendido)
    const u = R.t / T.blinkTime, on = R.phase === 1 ? 0.5 : 0.62 - 0.45 * u;
    o.visible = (R.t * 17 + 0.5 * Math.sin(R.t * 43)) % 1 > on;
    if (R.t < T.blinkTime) return;
    if (R.phase === 1) {
      this.goBack();
      R.phase = 2;
      R.t = 0;
      R.parent = o.parent;
      R.at.copy(o.position);
      return;
    }
    o.visible = true;
    this.rescue = null;
    Grabbable.env?.markShadowsNear?.(o.getWorldPosition(_v), 2); // (ya visible: que salga su sombra)
  }

  goBack() {
    const o = this.object, g = this.good, env = Grabbable.env;
    env?.markShadowsNear?.(o.getWorldPosition(_v), 2);
    if (g && g.parent && inScene(g.parent)) {
      g.parent.add(o);
      o.position.copy(g.p);
      o.quaternion.copy(g.q);
      if (g.pose && 'pose' in this) this.pose = g.pose;
    } else this.nearbySpot();
    o.updateMatrixWorld(true);
    o.getWorldPosition(_v);
    env?.markShadowsNear?.(_v, 2);
    if (!this.audio?.sfx?.dustSift?.(_v, { gain: 0.3 })) this.audio?.sfx?.glassTinkle?.(_v, 0.08);
  }

  // sin sitio conocido: en el suelo libre más cercano (fuera del mueble) o, si no, a tus pies
  nearbySpot() {
    const P = this.ph, o = this.object, boxes = this.handBoxes() || [];
    this.home.attach(o);
    this.cacheParent();
    o.updateWorldMatrix(true, false);
    o.matrixWorld.decompose(_v, P.q, _w);
    P.c.copy(P.cl).multiplyScalar(P.scale).applyQuaternion(P.q).add(_v);
    const ext = Math.max(P.size.x, P.size.y, P.size.z) / 2 + 0.08;
    const tryAt = (x, z) => {
      _c0.set(x, Math.min(P.c.y, 2.0), z);
      this.world?.clampInside?.(_c0, 0.05);
      this.settleTarget(_c0, P.q, P.c1, P.q1, true);
      return this.reachable(P.c1, P.q1);
    };
    let ok = false;
    for (let k = 0; k < boxes.length && !ok; k++) {
      const b = boxes[k], c = P.c;
      if (c.x < b.x0 - 0.02 || c.x > b.x1 + 0.02 || c.z < b.z0 - 0.02 || c.z > b.z1 + 0.02) continue;
      const opts = [[b.x0 - ext, c.z, c.x - b.x0], [b.x1 + ext, c.z, b.x1 - c.x], [c.x, b.z0 - ext, c.z - b.z0], [c.x, b.z1 + ext, b.z1 - c.z]].sort((m, n) => m[2] - n[2]);
      for (const [x, z] of opts) if ((ok = tryAt(x, z))) break;
    }
    if (!ok) ok = tryAt(P.c.x, P.c.z);
    const pl = this.sys?.player;
    if (!ok && pl?.head) tryAt(pl.head.x + pl.viewDir.x * 0.5, pl.head.z + pl.viewDir.z * 0.5);
    this.putAt(P.c1, P.q1);
  }

  // ------------------------------------------------------------------ sonido de cada golpe
  landFx(speed) {
    if (speed < 0.4) return;
    const p = this.object.getWorldPosition(_w);
    const s = this.audio?.sfx;
    const g = Math.min(1, speed / 4);
    if (this.sound === 'glass') s?.glassTinkle?.(p, g);
    else if (this.sound === 'paper') s?.plasterTick?.(p, { gain: 0.06 + 0.25 * g });
    else if (this.sound === 'metal') s?.latchClick?.(p, { gain: 0.15 + 0.5 * g });
    else this.audio?.thud?.(p, 0.1 + g * 0.4);
  }
}

// Lo que la casa comparte con lo que cae (context.js): inRooms(p, m), boxes(), markShadowsNear(p, r)
Grabbable.env = null;
