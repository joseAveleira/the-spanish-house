// Tipos de objetos interactivos (uno por archivo). Cada uno implementa:
//   getHandle(out)     punto de referencia en el mundo (para la pantalla y los sonidos)
//   onGrab(hand, plan)/onHold(hand, dt)/onRelease(hand)   ciclo de agarre en VR
//   onUse(sys)         acción de un toque (tecla E en pantalla)
//   update(dt, t)      animación/física aunque nadie lo sujete
// y declara grips (formas de grips.js en coordenadas de gripNode): por dónde se coge, cómo se
// coloca la mano y hasta dónde se cierran los dedos.
//   attachMode 'hand': la mano se queda en el objeto (puertas, cajones, cordones…) y lo
//   mueve la mano de verdad (hand.drive); 'object': el objeto va a la mano (lo que se coge).
// Para una mecánica nueva: una clase que extienda Interactable (base.js) y sus grips.
export { Interactable, clamp, wrap, drivePos, smoothVel } from './base.js';
export { PullCord } from './cord.js';
export { Drawer } from './drawer.js';
export { HingeDoor } from './door.js';
export { Grabbable } from './grabbable.js';
export { Doll } from './doll.js';
export { RockerPush } from './rocker.js';
export { ActionSpot } from './spot.js';
export { Wrench } from './wrench.js';
export { Insertable } from './insertable.js';
export { Shotgun } from './shotgun.js';
