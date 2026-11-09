// Luces de la casa (bombilla del zaguán, vela de la mesilla, lamparilla, velas de la cómoda,
// luna y ambiente), sus sombras (estáticas: se rehacen solo si algo se mueve), el haz de
// luna, el polvo que brilla en la luz y el entorno capturado para la luz rebotada.
import * as THREE from 'three';
import * as L from '../layout.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';
import { Dust, shaftPrism } from '../fx.js';
import { BulbLightBroker } from '../../entities/bulb.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildLighting(H, { renderer, scene, world, bulbZ, candleFlame, lampFlameFx, cTop }) {
  const { lights, shadowLights, dynRoot, audio } = H;
  // ------------------------------------------------------------------- luces
  const shadow = (light, size, near, far, bias = -0.0015, normalBias = 0.02) => {
    if (!CFG.shadows) return;
    light.castShadow = true;
    light.shadow.mapSize.set(size, size);
    light.shadow.camera.near = near;
    light.shadow.camera.far = far;
    light.shadow.bias = bias;
    light.shadow.normalBias = normalBias;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    shadowLights.push(light);
  };
  lights.bulb = new THREE.PointLight(TUNING.light.bulbColor, TUNING.light.bulb, 0, 2);
  lights.bulb.position.copy(bulbZ.lightPos);
  shadow(lights.bulb, 512, 0.08, 14, -0.002, 0.03);
  lights.candle = new THREE.PointLight(0xff9548, TUNING.light.nightCandle, 0, 2);
  lights.candle.position.copy(candleFlame.group.position).add(V(-0.01, 0.012, 0));
  shadow(lights.candle, 1024, 0.03, 10, -0.0015, 0.015);
  lights.lamp = new THREE.PointLight(0xff2a12, TUNING.light.lamp, 3.5, 2);
  lights.lamp.position.copy(lampFlameFx.group.position).add(V(0.05, 0.03, 0));
  lights.commode = new THREE.PointLight(0xff9a50, 0, 6, 2);
  lights.commode.position.set(1.72, cTop + 0.32, L.BED.z1 - 0.32);
  lights.moon = new THREE.SpotLight(0x8aa0ff, TUNING.light.moon, 0, 0.17, 0.35, 2);
  lights.moon.position.set(5.77, 4.02, 1.32);
  lights.moon.target.position.set(2.4, 0, -4.9);
  shadow(lights.moon, 1024, 2.0, 12, -0.0012, 0.02);
  lights.hemi = new THREE.HemisphereLight(0x1d2639, 0x0c0907, TUNING.light.hemi);
  world.add(lights.bulb, lights.candle, lights.lamp, lights.commode, lights.moon, lights.moon.target, lights.hemi);
  const broker = new BulbLightBroker(lights.bulb, audio);

  // haz de luna y polvo
  const gap = [
    V(3.72, 2.1, L.BED.z1 - 0.03), V(4.12, 2.1, L.BED.z1 - 0.03),
    V(4.12, 1.0, L.BED.z1 - 0.03), V(3.72, 1.0, L.BED.z1 - 0.03),
  ];
  const shaft = shaftPrism(lights.moon.position, gap, 0.02, { color: 0x6f86e8, intensity: 0.14 });
  dynRoot.add(shaft);
  const dust = new Dust([
    { n: 550, x0: 0.8, x1: 4.95, y0: 0.05, y1: 2.6, z0: -7.45, z1: -2.55 },
    { n: 160, x0: -0.55, x1: 0.55, y0: 0.05, y1: 2.6, z0: -9.9, z1: -2.2 },
    { n: 90, x0: -0.95, x1: 0.95, y0: 0.05, y1: 2.6, z0: -2.2, z1: -0.05 },
  ]);
  dynRoot.add(dust.points);
  dust.uniforms.uMoonPos.value.copy(lights.moon.position);
  dust.uniforms.uMoonDir.value.subVectors(lights.moon.target.position, lights.moon.position).normalize();
  dust.uniforms.uMoonCos.value = Math.cos(0.12);

  // relleno de luz rebotada: entorno capturado desde el dormitorio
  if (CFG.quality !== 'low') {
    world.updateMatrixWorld(true);
    const pm = new THREE.PMREMGenerator(renderer);
    const envRT = pm.fromScene(scene, 0.04, 0.05, 25, { size: 128, position: V(2.6, 1.3, -5.0) });
    scene.environment = envRT.texture;
    scene.environmentIntensity = CFG.env ?? TUNING.light.env;
    scene.userData.envBase = scene.environmentIntensity;
    pm.dispose();
  }

  return { broker, shaft, dust };
}
