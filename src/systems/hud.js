// Fundidos a negro, cartel de controles al empezar, avisos breves y FPS en la muñeca (VR).
import * as THREE from 'three';
import { CFG } from '../config.js';
import { t as tr } from '../i18n.js';

function textCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { c, x: c.getContext('2d'), t };
}

function wrapLines(x, text, maxW) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (x.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

export class Hud {
  constructor({ scene, camera, player }) {
    this.player = player;
    const fm = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 1, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false });
    this.fadeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), fm);
    this.fadeMesh.renderOrder = 1000;
    this.fadeMesh.frustumCulled = false;
    camera.add(this.fadeMesh);
    this.intro = 1;

    // FPS en la muñeca izquierda
    this.wrist = textCanvas(256, 96);
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.03), new THREE.MeshBasicMaterial({ map: this.wrist.t, transparent: true, fog: false, toneMapped: false }));
    this.panel.visible = false;
    this.attached = false;

    // cartel de controles (en el mundo, al fondo del zaguán)
    const s = textCanvas(1024, 300);
    s.x.fillStyle = 'rgba(233,220,195,0.92)';
    s.x.textAlign = 'center';
    s.x.font = '44px Georgia, serif';
    s.x.fillText(tr('Stick izquierdo: andar  ·  Stick derecho: girar', 'Left stick: walk  ·  Right stick: turn'), 512, 80);
    s.x.fillText(tr('Gatillo o agarre: coger, tirar, abrir', 'Trigger or grip: grab, pull, open'), 512, 150);
    s.x.fillText(tr('Botón X: apagar la vela', 'X button: blow out the candle'), 512, 220);
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.32), new THREE.MeshBasicMaterial({ map: s.t, transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0 }));
    this.sign.position.set(0, 1.45, -2.05);
    this.sign.visible = false;
    scene.add(this.sign);
    this.signT = 0;

    // avisos breves: en VR un cartelito delante de la vista, en pantalla un texto
    this.tc = textCanvas(1024, 160);
    this.toastMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.097), new THREE.MeshBasicMaterial({ map: this.tc.t, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, opacity: 0 }));
    this.toastMesh.position.set(0, -0.2, -0.85);
    this.toastMesh.renderOrder = 999;
    this.toastMesh.visible = false;
    camera.add(this.toastMesh);
    this.toastT = 0;
    this.toastDur = 0;
    this.toastEl = document.getElementById('toast');

    this.fpsEl = document.getElementById('fps');
    if (CFG.debug && this.fpsEl) this.fpsEl.style.display = 'block';
    this.acc = 0;
  }

  start(vr) {
    this.intro = 1;
    this.sign.visible = vr;
    this.signT = 0;
  }

  toast(text, sec = 5) {
    if (!text) return;
    this.toastT = 0;
    this.toastDur = sec;
    const x = this.tc.x;
    x.clearRect(0, 0, 1024, 160);
    x.font = '40px Georgia, serif';
    const lines = wrapLines(x, text, 960);
    x.fillStyle = 'rgba(8,6,5,0.6)';
    x.fillRect(0, 0, 1024, 160);
    x.fillStyle = 'rgba(236,224,200,0.95)';
    x.textAlign = 'center';
    lines.slice(0, 3).forEach((l, i) => x.fillText(l, 512, 62 + i * 46 - (lines.length - 1) * 23));
    this.tc.t.needsUpdate = true;
    this.toastMesh.visible = this.player.inVR;
    if (this.toastEl && !this.player.inVR) {
      this.toastEl.textContent = text;
      this.toastEl.style.opacity = '1';
    }
  }

  update(dt, fps) {
    this.intro = Math.max(0, this.intro - dt * 0.45);
    const f = Math.max(this.intro, this.player.fade);
    this.fadeMesh.material.opacity = f;
    this.fadeMesh.visible = f > 0.002;

    if (this.sign.visible) {
      this.signT += dt;
      const o = this.signT < 1.5 ? 0 : this.signT < 3 ? (this.signT - 1.5) / 1.5 : this.signT < 13 ? 1 : Math.max(0, 1 - (this.signT - 13) / 2);
      this.sign.material.opacity = o;
      if (this.signT > 15) this.sign.visible = false;
    }

    if (this.toastDur > 0) {
      this.toastT += dt;
      const u = this.toastT;
      const o = u < 0.4 ? u / 0.4 : u < this.toastDur ? 1 : Math.max(0, 1 - (u - this.toastDur) / 0.8);
      this.toastMesh.material.opacity = o;
      if (this.toastEl && !this.player.inVR) this.toastEl.style.opacity = String(o);
      if (u > this.toastDur + 0.8) { this.toastDur = 0; this.toastMesh.visible = false; }
    }

    // FPS en el dorso de la mano izquierda, junto a la muñeca, como un reloj
    if (this.player.inVR && !this.attached) {
      const hand = this.player.interaction?.hands.find((h) => h.side === 'left' && h.rig);
      if (hand) {
        hand.rig.bones.wrist.add(this.panel);
        this.panel.position.set(0, 0.027, -0.012);
        this.panel.rotation.set(-Math.PI / 2, 0, 0);
        this.panel.scale.setScalar(0.75);
        this.panel.visible = true;
        this.attached = true;
      }
    }
    this.acc += dt;
    if (this.acc > 0.5) {
      this.acc = 0;
      const x = this.wrist.x;
      x.clearRect(0, 0, 256, 96);
      x.fillStyle = 'rgba(10,8,6,0.65)';
      x.fillRect(0, 0, 256, 96);
      x.fillStyle = fps > 68 ? '#9f9' : fps > 55 ? '#ff9' : '#f88';
      x.font = 'bold 44px monospace';
      x.fillText(`${fps.toFixed(0)} fps`, 18, 62);
      this.wrist.t.needsUpdate = true;
      if (this.fpsEl && CFG.debug) this.fpsEl.textContent = `${fps.toFixed(0)} fps`;
    }
  }
}
