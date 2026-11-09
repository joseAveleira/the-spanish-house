// Parámetros por URL (útiles para probar):
//   ?q=low        sin sombras (si las Quest van justas)
//   ?debug        muestra FPS en pantalla
//   ?noevents     desactiva los sustos/eventos
//   ?exp=1.2      exposición (brillo general)
//   ?autostart=pc arranca directamente en modo pantalla (pruebas automáticas)
//   ?cam=x,y,z,yaw,pitch  posición inicial de cámara en modo pantalla (grados)
//   ?manos=guantes  manos con guantes de lana en vez de piel (VR)
//   ?bano=abierto | ?bano=nina  la puerta del baño ya resuelta (y, con nina, la niña esperando)
//   ?dormitorio   empieza en el segundo acto: baño resuelto, la carta ya en el zaguán y las velas
//                 del dormitorio que se encienden solas al entrar (el rosario y la muñeca)
//   ?virgen       el rosario ya es tuyo (sobre la cómoda, junto al fanal): dejarlo junto a la Virgen,
//                 la llave, el armario y la muñeca por el pasillo
//   ?despacho     el final: la puerta C abierta, la canana puesta y el rosario en la muñeca
//   ?look=mate    estilo de imagen más fotográfico (menos naranja y saturado); ?look=aces, el de siempre
//                 (para afinarlo: &sat=0.75 saturación, &gain=1.3 brillo)
// En pantalla, además de WASD/ratón/E/F: Q acerca la mano (y, pulsada varias veces,
// sacude el ratón del baño); con la llave inglesa, clic = golpe y clic derecho = apoyarla.
const P = new URLSearchParams(location.search);

export const CFG = {
  debug: P.has('debug'),
  quality: P.get('q') || 'high',
  noEvents: P.has('noevents'),
  exposure: P.has('exp') ? parseFloat(P.get('exp')) : null,
  env: P.has('env') ? parseFloat(P.get('env')) : null,
  autostart: P.get('autostart'),
  cam: P.get('cam'),
  time: P.has('t') ? parseFloat(P.get('t')) : null, // fija el tiempo de animación (capturas)
  hands: P.get('manos') === 'piel' ? 'piel' : 'guantes', // ?manos=piel para verlas sin guantes
  bathOpen: ['abierto', 'nina'].includes(P.get('bano')) || P.has('dormitorio') || P.has('virgen') || P.has('despacho'), // ?bano=abierto: la puerta del baño ya con su pomo (pruebas)
  bathGirl: P.get('bano') === 'nina', // ?bano=nina: además, la niña esperando en el rincón del baño (para verla sin el puzle)
  bedroomAct: P.has('dormitorio') || P.has('virgen') || P.has('despacho'), // ?dormitorio: el segundo acto (la carta, las velas, el rosario y la muñeca)
  virginAct: P.has('virgen'), // ?virgen: el rosario ya es tuyo (sobre la cómoda): falta dejarlo junto a la Virgen
  act3: P.has('despacho'), // ?despacho: la puerta C abierta, la canana puesta y el rosario en la muñeca (el final)
  look: P.get('look'),
  lookSat: P.has('sat') ? parseFloat(P.get('sat')) : null,
  lookGain: P.has('gain') ? parseFloat(P.get('gain')) : null,
};

CFG.shadows = CFG.quality !== 'low';
