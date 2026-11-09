// El daño y el susto, en el cuerpo de la protagonista. Cuando algo te muerde (el ratón del baño,
// la muñeca del dormitorio): un quejido suyo, el borde de la vista que se enrojece y late con el
// corazón, la luz que se va un instante, el corazón en la garganta y, después, la respiración
// temblona. Para un susto sin herida (la puerta del baño que revienta), solo el borde que se
// oscurece, una inspiración brusca y el corazón. Cada latido se nota también, flojito, en los dos
// mandos. Sin textos.
//
//   const hurt = new Hurt({ camera, renderer, audio, interaction })
//   hurt.hit({ strength = 1 })        te han hecho daño (0..1: el ratón ~0,6; la muñeca, 1)
//   hurt.startle({ strength = 1 })    solo el susto
//   hurt.update(dt)                   cada fotograma (también en pausa: se apaga solo)
//
// El velo es una esfera pegada a la cámara (como el fundido a negro de hud.js): en VR va con la
// cabeza. Lo de bajar la luz es la exposición del tone mapping (un uniform: no recompila nada).
// Ajustes: TUNING.hurt (y el volumen, TUNING.sound.mix.hurt).
import * as THREE from 'three';
import { TUNING } from '../tuning.js';

const VS = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
// borde rojo con venillas (ruido), que late; y un oscurecido del borde aparte
const FS = /* glsl */`
  uniform float uRed, uDark, uTime;
  varying vec3 vDir;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    vec3 d = normalize(vDir);
    float c = -d.z; // 1 en el centro de la vista
    float edge = smoothstep(0.94, 0.42, c);
    vec2 q = d.xy * 5.5; // (sin atan: no deja costura en ningún lado)
    float veins = 0.6 * noise(q * 2.2 + vec2(0.0, uTime * 0.15)) + 0.4 * noise(q * 7.0);
    float red = uRed * clamp(edge * (0.7 + 0.6 * veins), 0.0, 1.0);
    float dark = uDark * edge;
    float a = clamp(max(red, dark) + uRed * 0.1, 0.0, 0.94);
    vec3 col = vec3(0.34, 0.0, 0.01) * (red / max(a, 1e-3));
    gl_FragColor = vec4(col * a, a); // premultiplicado
  }`;

export class Hurt {
  constructor({ camera, renderer, audio, interaction = null }) {
    this.renderer = renderer;
    this.audio = audio;
    this.interaction = interaction; // (para notar los latidos en las manos)
    this.mat = new THREE.ShaderMaterial({
      name: 'hurtVeil',
      uniforms: { uRed: { value: 0 }, uDark: { value: 0 }, uTime: { value: 0 } },
      vertexShader: VS, fragmentShader: FS,
      transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, side: THREE.BackSide, fog: false, toneMapped: false,
    });
    this.veil = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), this.mat);
    this.veil.renderOrder = 998; // bajo el fundido (1000) y los avisos (999)
    this.veil.frustumCulled = false;
    this.veil.visible = false;
    camera.add(this.veil);
    this.baseExposure = renderer.toneMappingExposure;
    this.red = 0; // lo rojo del borde (se apaga despacio)
    this.dark = 0; // lo oscuro del borde
    this.dim = 0; // la luz que se va
    this.beats = []; // latidos pendientes (s desde ahora) para el pulso del velo
    this.t = 0;
    this.voiceCool = 0;
  }

  // te han hecho daño
  hit({ strength = 1 } = {}) {
    const T = TUNING.hurt, k = Math.max(0.2, Math.min(1, strength));
    this.red = Math.max(this.red, T.red * k);
    this.dim = Math.max(this.dim, T.dim * k);
    this.dark = Math.max(this.dark, 0.25 * k);
    if (this.voiceCool <= 0) { // un quejido (no uno encima de otro)
      this.say('hurt', T.groanGain * (0.75 + 0.25 * k), 0.03);
      this.say('breath_fear', T.breathGain * k, 0.9 + 0.3 * k);
      this.voiceCool = 1.4;
    }
    this.heart(k);
  }

  // solo el susto (sin herida)
  startle({ strength = 1, gasp = true, delay = 0 } = {}) {
    const T = TUNING.hurt, k = Math.max(0.2, Math.min(1, strength));
    this.dark = Math.max(this.dark, T.startleDark * k);
    this.dim = Math.max(this.dim, T.dim * 0.5 * k);
    if (gasp && this.voiceCool <= 0) { this.say('gasp', T.gaspGain * k, delay); this.voiceCool = 1; }
    this.heart(k * 0.8, delay + 0.25);
  }

  // una voz de la protagonista (sin posición: es la tuya)
  say(kind, gain, when) {
    if (!(gain > 0)) return;
    this.audio?.samples?.play(kind, null, { gain, when, cat: 'hurt' });
  }

  // el corazón: se oye y el velo late con él
  heart(k, when = 0.2) {
    const T = TUNING.hurt, beats = Math.round(5 + 3 * k), bpm0 = 128 + 20 * k, bpm1 = 86;
    this.audio?.sfx?.heartbeat?.({ beats, bpm0, bpm1, gain: T.heartGain * k, when });
    this.beats.length = 0;
    let t = when;
    for (let i = 0; i < beats; i++) {
      const u = beats > 1 ? i / (beats - 1) : 0;
      this.beats.push({ at: t, k: 1 - 0.6 * u });
      t += 60 / (bpm0 + (bpm1 - bpm0) * u);
    }
  }

  update(dt) {
    const T = TUNING.hurt;
    this.t += dt;
    this.voiceCool -= dt;
    // cada latido aviva un poco el borde y se nota en las manos
    let pulse = 0;
    for (const b of this.beats) {
      const was = b.at;
      b.at -= dt;
      if (was >= 0 && b.at < 0) for (const h of this.interaction?.hands || []) if (h.connected) h.haptic(T.heartHaptic * b.k, 22);
      if (b.at < 0 && b.at > -0.25) pulse = Math.max(pulse, b.k * Math.sin(Math.PI * (-b.at / 0.25)));
    }
    if (this.beats.length && this.beats[this.beats.length - 1].at < -0.3) this.beats.length = 0;
    this.red *= Math.exp(-dt / T.redFade);
    this.dark *= Math.exp(-dt / 0.55);
    this.dim *= Math.exp(-dt / 0.35);
    const red = this.red * (0.75 + 0.45 * pulse), dark = Math.min(0.9, this.dark + 0.15 * pulse * Math.min(1, this.red * 3 + this.dark * 2));
    this.mat.uniforms.uRed.value = red;
    this.mat.uniforms.uDark.value = dark;
    this.mat.uniforms.uTime.value = this.t;
    this.veil.visible = red > 0.004 || dark > 0.004;
    this.renderer.toneMappingExposure = this.baseExposure * (1 - this.dim);
  }
}
