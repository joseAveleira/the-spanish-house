// Ajustes centralizados: todo lo que se retoca a menudo vive aquí.
// (Los parámetros por URL de config.js pueden sobrescribir algunos.)

export const TUNING = {
  render: {
    exposure: 1.0,
    fog: 0.085,
    pixelRatioMax: 1.5,
    look: 'aces', // estilo de imagen: 'aces' (cálido y saturado) o 'mate' (ver fx/look.js)
    mate: { whiteBalance: [0.93, 1.0, 1.05], gain: 0.88, saturation: 0.82 },
  },

  light: {
    bulb: 6.5, // candelas de la bombilla desnuda encendida
    bulbColor: 0xffb06a,
    bulbSurgePeak: 9, // multiplicador al subir de tensión antes de reventar
    nightCandle: 2.7, // vela de la mesilla
    lamp: 0.8, // lamparilla de ánimas (roja)
    moon: 95,
    hemi: 0.1, // relleno general (muy bajo: la casa depende de las velas)
    env: 0.28, // luz rebotada del mapa de entorno
    playerCandle: 1.35,
    playerCandleRange: 6,
    playerCandleDecay: 1.6, // < 2: cae más suave y alcanza 2-3 m (el dormitorio es grande)
    commodeCandles: 1.4, // velas de la cómoda (cuando las enciendes)
  },

  player: {
    speed: 1.2, // m/s
    furnitureRadius: 0.12,
    snapDeg: 30,
    stepLength: 0.62,
  },

  bulbs: {
    // la bombilla del zaguán muere a los X s de juego (o antes si ya has visto el dormitorio)
    zaguanDiesAfter: [55, 85],
    zaguanDiesAfterBedroom: 15,
    dieDuration: 6, // s de agonía (parpadeo creciente)
    corridorRevivesAfter: [4, 7],
    corridorFlickerFor: [16, 26],
    nightCandleOutAfter: 22, // s después de morir la del pasillo, se apaga sola la vela de la mesilla
    surgeTime: 0.4, // s de subida antes de explotar al tirar del cordón
    burstEvery: [18, 42], // parpadeos sueltos mientras vive
  },

  candle: {
    relightDistance: 0.075, // (pantalla) m entre mecha y llama para prender
    blowRadius: 5, // la explosión de una bombilla apaga tu vela si estás a menos de esto
    // VR: encender por contacto (la mecha dentro de la llama, o tu llama en otra mecha)
    touchRadius: 0.016, // m: ancho de la llama a la altura de la mecha (se abre hacia arriba)
    flameReach: 0.055, // m: la llama y el aire caliente sobre la mecha
    igniteTime: 0.35, // s dentro de la llama hasta que prende
    // la llama: se ladea a contraviento (por m/s) y se apaga si…
    leanPerSpeed: 0.55,
    swingSpeed: 3.0, // …la mueves más deprisa que esto (m/s)…
    swingTime: 0.15, // …durante tanto (s)
    tiltOutDeg: 100, // …o la vuelcas más que esto…
    tiltTime: 0.4, // …durante tanto (s)
  },

  interaction: {
    grabRadius: 0.1,
    desktopRange: 1.9,
    desktopAngleDeg: 11,
    throwScale: 1.0,
    // VR: distancias de la mano a la superficie de lo que se coge (m)
    grabReach: 0.055, // se puede coger (brillo fuerte y un toque de vibración)
    nearReach: 0.3, // empieza a brillar, más cuanto más cerca
    breakDistance: 0.4, // la mano real se aleja tanto de la puerta o el cajón que sujeta: se suelta
    grabBuffer: 0.2, // s: apretar un poco antes de llegar también coge
  },

  // piezas que se encajan (kinds/insertable.js: el pomo del baño, luego llaves…)
  insert: {
    pullSpeed: 0.08, // m/s: lo que sale como mucho al tirar de una pieza clavada
    slipLag: 0.03, // m: si la mano se adelanta más que esto a la pieza, se escurre
    captureRadius: 0.045, // m: la punta tan cerca de la boca del agujero…
    captureAngle: 40, // …y así de alineada: el agujero la atrapa
    insertSpeed: 0.22, // m/s al meterla
    releaseOut: 0.035, // m: tirando hacia fuera más que esto, sale del agujero
    maxTwist: 70, // grados que gira ya puesta
    latchAngle: 48, // grados para soltar el pestillo
    glowRadius: 0.3, // m: desde aquí brilla la boca del agujero al acercar la pieza
  },

  sound: {
    // Mezcla por tipo de sonido (multiplica a todo lo de ese tipo). El rezo (murmur) es la
    // referencia: el resto, por debajo o parecido, para que la casa suene sutil
    // Medido con mix_check (nivel real a la salida desde el pasillo, en dB respecto al
    // rezo, media de varias pasadas): los sustos claros quedan entre −1 y +3 dB, la bombilla
    // que revienta ~+6 dB y lo ambiental y tus propios pasos por debajo del rezo.
    mix: {
      default: 0.4,
      murmur: 1.0, // el rezo tras la puerta C (así está bien)
      creak: 0.24, knock: 0.15, steps: 0.048, thud: 0.063, door: 0.35, chair: 0.11, slam: 0.11, rattle: 0.72,
      voice: 0.7, // la tos de la cocina
      bulb: 0.095, glass: 0.12, bells: 0.075, clock: 0.45, wind: 1.2,
      ambient: 0.55, // goteo, autillo, perro, correteos en la pared...
      mouse: 0.7, wrench: 0.65,
      player: 0.165, // tus pasos, la cerilla, el soplido
      scare: 0.2, // el golpe en la puerta del baño y sus cristales: lo más fuerte de la casa (~+17 dB sobre el rezo, a medio metro)
      girl: 0.3, // la risa de la niña en el rincón del baño
      // (medido con act2_mix, respecto al rezo: tu quejido ~+8 dB, el susto ~+6, el corazón ~+3, la
      // respiración ~+1; el chillido de la muñeca en tu mano ~+14, como los sustos más fuertes)
      hurt: 0.1, // tu voz (quejidos, sustos, respiración) y tu corazón: sin posición, dentro de la cabeza
      doll: 0.3, // la muñeca: el chillido al morderte, su soplido y el crujido de su cabeza de porcelana
      paper: 1.0, // la carta: el sobre que entra por debajo del portón (~−2 dB) y el papel en tu mano
      street: 0.4, // pasos por la calle, tras el portón (~−6 dB desde el zaguán)
      gun: 0.4, // la escopeta: el estampido (lo más fuerte de todo), los perrillos, los cartuchos
    },
    // Entorno: lo que suena en otra habitación, tras una puerta cerrada o arriba llega
    // sordo y más bajo; lo lejano, con más reverberación de la casa
    space: { occludedGain: 0.5, occludedLowpass: 1100, wetBase: 0.2, wetPerM: 0.055, wetOccluded: 0.22, wetMax: 0.75, reverb: 0.55 },
    // cuánto les afecta el muro o la puerta de por medio (1 = todo). El rezo ya suena
    // "tras la puerta" por sí mismo, y el baño lleva su propio efecto de puerta
    occlusion: {
      murmur: 0, mouse: 0, wrench: 0, player: 0, scare: 0, doll: 0.3, paper: 0.5, street: 0.6,
      girl: 0.2, // desde el pasillo, la risa llega por la puerta abierta (casi clara)
      gun: 0,
      knock: 0.3, rattle: 0.2, // suenan en la propia puerta: se oyen bastante claros
      voice: 0.4, // la tos tras la cortina
      steps: 0.4, thud: 0.5, chair: 0.5, // los de arriba ya vienen sordos de por sí
      wind: 0.4,
      creak: 0.6, // un crujido en otra habitación: más lejos y sordo, pero que se oiga
    },
    footstepWood: 0.2, // tus propios pasos (madera / baldosa): sutiles
    footstepTile: 0.14,
    footstepLowpass: 1900,
    // relojes: el despertador del dormitorio (tic-tac rápido) y el reloj grande del zaguán
    alarmRate: 4, // tics por segundo
    alarmGain: 1.1,
    clockGain: 0.32,
    blowGain: 0.15, // soplido al apagar tu vela
    ghostBlowGain: 0.3, // soplido junto a la vela de la mesilla cuando se apaga sola
    ambientEvery: [22, 50], // s entre sonidos sueltos de ambiente (en distintas zonas)
    // retoque por tipo de grabación real (assets/sounds), medido con mix_check
    sampleTrim: {
      knock: 1, creak: 0.9, thud: 1.5, chair_drag: 1.7, door_slam: 4, cough: 0.75, handle_rattle: 0.42,
      bells: 6, wind_gust: 0.11, drip: 0.28, owl: 0.8, scurry: 1.4, bulb_pop: 2.2, claw_scratch: 0.8,
    },
  },

  // Cada cuánto pueden repetirse los sucesos (s). La primera vez es la buena; luego,
  // largas esperas para que nada suene "cada vez que pasas".
  events: {
    doorShadowEvery: [240, 420], // sombra y pasos tras el cristal de la puerta B
    knocksEvery: [300, 520], // golpes en la puerta C (después del primero)
    knocksMax: 2, // repeticiones como mucho
    rockEvery: [150, 260], // la mecedora se mece sola
    rockMax: 3,
    shutterEvery: [70, 140], // la contraventana con las ráfagas
    dollEvery: 30, // la muñeca gira la cabeza
    gustEvery: [70, 130], // ráfagas de viento lejanas
    runUpstairsAfterBulb: 9, // s tras fundirse la bombilla del zaguán: alguien corre arriba
  },

  // Baño (tras la puerta A)
  // primer puzle: la puerta del baño sin pomo (world/house/bathdoor.js)
  bathDoor: {
    stuckDepth: 0.079, // m de cuadradillo metidos en la puerta C (asoman 4 mm: está flojo)
    hintFirst: 4, // s tras probar la del baño: el pomo de la C se mueve solo por primera vez
    hintEvery: 25, // s entre una vez y otra (mientras siga allí)
    hintMax: 6,
    pumAngle: 26, // grados de giro a los que llega el golpe (entre la primera muesca y la segunda)
    ghost: 0.3, // s que se ve a la niña tras el cristal
    creakAt: 0.45, // s tras el golpe: algo se apoya al otro lado
    unlockAt: 1.0, // s tras el golpe: de golpe, la condena salta y el pomo gira solo
    turnTime: 0.14, // s que tarda el pomo en dar la vuelta hasta el pestillo (un tirón)
    zasDelay: 0.05, // s entre el clac del pestillo y el tirón
    zasSpeed: 10, // rad/s con que se abre de golpe
    blowDelay: 0.3, // s hasta que la ráfaga apaga tu vela (después de ver el portazo)
    rushGain: 0.1, // la ráfaga que sale del baño y te pasa rozando (~+7 dB sobre el rezo)
  },
  // ...y su epílogo: la niña en el rincón del baño, a parpadeos (world/house/bathgirl.js)
  bathGirl: {
    pos: [-2.1, -4.2], // x, z: el rincón entre el váter y la pared del lavabo (se ve desde la puerta)
    eyeHeight: 1.12, // m: una niña de unos 8 años
    callAt: 1.6, // s tras el portazo: la primera risita, desde el rincón (y enseguida, ella)
    callEvery: 7, // s entre risitas mientras no la miras
    callMax: 4,
    callDist: 6, // m: más lejos no se ríe (espera a que vuelvas)
    showAfter: 0.35, // s tras la primera risita en que ya puede aparecer (si miras al rincón)
    waitMax: 120, // s desde la primera risita: si no miras al rincón, se va sin dejarse ver
    seeDist: 4, // m
    seeCos: 0.62, // lo centrado que tiene que quedar el rincón en la vista (0,62 ≈ 52°)
    light: 0.5, // candelas de su luz fría en lo más vivo de un destello
  },

  // Segundo puzle: el rosario de la abuela y la muñeca (world/house/rosary.js)
  rosary: {
    reach: 0.14, // m de la mano al rosario: «vas a cogerlo» (si la muñeca te mira, sopla)
    desktopReach: 1.3, // m (en pantalla: mirándolo así de cerca)
    faceDownY: -0.55, // boca abajo = su mirada apunta hacia abajo al menos esto (componente vertical)
    blowCooldown: 6, // s entre un soplido y otro
    blowWave: 7, // m/s: lo que tarda su soplido en ir apagando las velas, de la más cercana a la más lejana
    blowGain: 0.48, // su soplido (como el de la vela de la mesilla, ~+2 dB)
    rushGain: 0.05, // ...y el aire que te pasa rozando
    shriekGain: 0.8, // su chillido al morderte
    creakGain: 0.8, // el crujido de su cabeza de porcelana
    leapTime: 0.11, // s que tarda en saltar a tu mano
    biteTime: 0.95, // s colgada de tu mano, sacudiéndose
    attackLight: 0.42, // candelas de su luz fría mientras te muerde (para que le veas la cara)
    attackCooldown: 5, // s sin volver a atacar
    returnAfter: 6, // s sin mirarla para volver sola a su sitio (si la dejas en otro sitio sin ponerla boca abajo)
    lightGap: 0.55, // s entre una vela y la siguiente cuando se encienden solas
    prayerGain: 0.3, // el rezo que vuelve tras la puerta C cuando coges el rosario como se debe
    shyDist: 1.1, // m: con el rosario en la mano así de cerca de ella, aparta la cabeza
  },

  // La Virgen castigada de cara a la pared y la llave de la C (world/house/virgin.js)
  virgin: {
    snap: 0.2, // m: el rosario, suelto así de cerca de su sitio (la silueta en el polvo), se encaja solo
    desktopReach: 1.3, // m (en pantalla: mirando al fanal así de cerca, E lo deja en su sitio)
    turnAt: 1.1, // s tras dejarlo: empieza a darse la vuelta
    turnTime: 3.2, // s que tarda en volverse (a tirones)
    bangAt: 1.0, bangMax: 6, bangReach: 0.3, // ya vuelta: el golpe, cuando acercas la mano (a menos de bangReach m), no antes de bangAt s ni después de bangMax
    hop: 0.035, // m que salta el fanal
    slide: [0.042, -0.002], // m que se corre el fanal (x, z): de lado, sin montarse en el rosario
    keyOut: 0.2, // m que sale la llave de debajo de la peana, hacia delante
    tapAfter: 90, tapEvery: 120, // s con el rosario sin dejar: dos golpecitos en el cristal del fanal (y cada tanto)
    grindGain: 0.8, // el roce de la escayola al girar
    rattleGain: 1.3, // el cristal que tiembla en el golpe
    wristAt: [0.0, -0.035, 0.02], // dónde cuelga el rosario de la palmatoria (sus coordenadas)
  },

  // El armario: la canana y la mano del agujero (world/house/wardrobe.js)
  wardrobe: {
    openDelay: 3.0, // s tras la llave: la puerta del armario se abre sola
    backInset: 0.03, // m del fondo del armario a su cara de dentro
    holeOffset: [0.06, 0.36], // m: el agujero, respecto al centro y a la balda
    holeR: 0.11, // m: su tamaño
    reach: 0.15, // m de la mano a la canana: ahí sale el brazo
    holdMin: 0.7, holdMax: 2.0, // s que te tiene como poco y como mucho
    yank: 1.1, // m/s: un tirón así hacia fuera y te suelta
    breakPull: 0.16, // m que tiras hacia atrás (tras holdMin) y te suelta
    deskBreak: 0.35, // m (en pantalla) que te apartas del armario y te suelta
    pull: 0.07, // m que se va tu mano hacia el agujero
    tug: 0.03, tugEvery: 0.36, // m y s de cada tirón
    lag: 0.55, // de lo que tiras hacia atrás, lo que tu mano no te sigue (se queda atrás)
    minFront: 0.07, // m: tu mano no pasa de aquí hacia el agujero
    shake: 0.004, // m que tiembla tu mano (más cuanto más tiras)
    stretch: 0.18, tremble: 0.006, // el brazo, tirando a tope: lo que se estira el antebrazo y lo que tiembla (m)
    shoot: 0.16, // s que tarda el brazo en salir del agujero hasta tu muñeca
    snap: 0.15, // s que tarda en meterse de golpe al soltarte
    deskDelay: 0.3, // s (en pantalla) que tarda tu mano en llegar a la canana antes de que salga
    wristBack: 0.012, // m: su mano cierra algo más arriba de tu muñeca (tapa el corte de la tuya)
    sleeveR: 0.037, bare: 0.055, // la manga rota del vestido: radio, y el codo desnudo hasta ella (m)
    // las puertas de arriba antes de la llave (las sujetan desde dentro): la rendija que ceden en el
    // canto (m; cada intento, heldGapLoss menos, hasta heldGapMin), lo deprisa que te sigue al tirar
    // (1/s), a cuántos m sale la manita, cuánto la tiene antes del tirón (s), lo que tarda en abrirse
    // en pantalla y en cerrarse de golpe (s), y la manita: lo que tarda en salir y en engancharse (s),
    // a qué altura sobre el tirador (m) y con qué rendija se suelta al cerrarse (m)
    heldGap: 0.09, heldGapMin: 0.065, heldGapLoss: 0.008, heldFollow: 12,
    fingersAt: 0.02, yankAfter: 0.42, deskOpen: 0.26, slamTime: 0.08,
    handIn: 0.09, handCurl: 0.13, heldHandY: 0.12, handHide: 0.012,
    rattleAmp: 0.009, rattleTime: 0.32, // la otra puerta, en su marco (rad, s)
    jolt: 0.004, joltDecay: 0.08, joltHz: 11, // la sacudida del armario (m, s, Hz)
    doorReach: 0.075, // m: las puertas de arriba, cerradas, se cogen desde la caja del armario (que sobresale)
    heldCreakGain: 0.3, heldThumpGain: 1.0, heldThudGain: 0.5, rattleGain: 0.45, knockGain: 0.35, snapThumpGain: 0.9,
    // la canana, ya tuya: s que tarda en ir de la mano a la palmatoria; el cuero y la hebilla; y
    // colgada del aro, el péndulo: del aro al rollo (m), lo que se frena (1/s) y el vaivén al llegar (rad/s)
    wearTime: 0.4, wearCreakGain: 0.3, buckleGain: 0.35,
    hangLen: 0.1, hangDamp: 3.2, hangKick: 2.2, hangDropVR: 0.24, // (en VR la correa, más larga: el rollo cuelga bien por debajo de la mano)
    hurt: 0.55, // fuerza del daño
    screamGain: 1.0, squelchGain: 0.9, splinterGain: 0.8,
  },

  // La muñeca que te sigue por el pasillo (world/house/stalker.js)
  stalker: {
    startDist: 4.5, // m detrás de ti al empezar (y tras morderte)
    step: 1.1, // m que se acerca cada vez que no la ves
    moveEvery: 1.4, // s sin verla para moverse
    wardDist: 2.1, // m: con el rosario no pasa de aquí...
    pushBack: 3.4, // ...y vuelve hasta aquí
    beads: 3, // veces que la frena el rosario (a la última se rompe)
    lungeDist: 0.9, // m: te alcanza
    heartFrom: 3.0, // m: desde aquí se nota el corazón en los mandos
    seeCos: 0.6, // cono de la vista en que «la ves»
    litDist: 5, // m: con tu vela encendida la ves hasta aquí (sin luz, aunque mires, se mueve)
    tickGain: 0.6, // su porcelana cuando se mueve
    biteCooldown: 7, // s sin volver a morder
  },

  // El despacho del abuelo y el final (world/house/study.js)
  study: {
    swing: 0.12, // rad que se abre sola la puerta C al girar la llave
    tease1: 6, // s dentro del despacho: dos golpecitos tras el tabique (y, si te acercas, una niña que tararea)
    climax: { knock: 2.5, hum: 5.5, scratch: 9, crack2: 11.5, crack3: 13.5, burst: 15.5 }, // s desde que cargas la escopeta
    collapseAt: 3, // s tras tumbarla: se viene abajo el tabique
    strikes: 3, // golpes con el barrote para abrir el ventanuco
    strikeReach: 0.22, strikeSpeed: 1.4, // m de la punta al ventanuco, m/s del golpe
    exitReach: 0.55, // m: la cabeza así de cerca del agujero, y sales
    glow: 0.5, // candelas de su luz fría mientras viene (prestada)
    cirioLight: 0.9, // su vela de comunión, al final
    clubSpeed: 2.2, // m/s de la boca de la escopeta vacía para que el golpe cuente
  },

  // La escopeta del abuelo (interaction/kinds/shotgun.js)
  shotgun: {
    pitch: 0, // rad: los cañones respecto al rayo del mando (0: apuntan justo hacia donde apunta el mando)
    offset: [0, -0.012, 0.05], // m: dónde queda la garganta de la culata respecto a la mano (en su marco)
    recoilPitch: 0.45, recoilYaw: 0.08, recoilBack: 0.06, recoilTime: 0.28, // el golpe del retroceso
    desktopAt: [0.12, -0.17, -0.3], // m: dónde va en pantalla (delante de la cámara)
    breakAngle: 0.62, // rad: lo que se abre en la bisagra (la boca baja y las recámaras suben)
    emptyHold: 0.8, // s: vacía y sin cartuchos, lo que se queda abierta al cogerla (las recámaras, a la vista)
    desktopLook: { at: [-0.093, 0.022, 0.236], rot: [0.22, 0.25, 0] }, // en pantalla, abierta: se acerca a la vista (m, como desktopAt; giro YXZ, rad)
    blastGain: 1.0, deafSeconds: 6, ring: 0.05, // el estampido, lo que dura la sordera y el pitido
    flashTime: 0.06, flashLight: 9, // el fogonazo: s y candelas (la bombilla del zaguán, prestada)
  },

  // Amparo, a rastras (entities/crawler.js)
  crawler: {
    emergeBack: 0.5, // m que empieza metida en el boquete
    dodgeDist: 0.8, // m del latigazo al esquivar
    hitBack: 0.6, // m que la echa atrás el tiro
    shotRange: 10, bodyRadius: 0.17, spreadDeg: 3.5, // el tiro: alcance, tamaño de su cuerpo y lo que se abre el plomo
    turnRate: 2.2, // rad/s que gira a rastras
    speed: 0.38, fastSpeed: 0.85, fastFrom: 2.6, // m/s (despacio / deprisa, lejos de ti)
    lungeDist: 1.25, // m: desde aquí salta
    headLook: 1.2, // rad que gira la cabeza hacia ti como mucho
    lungeCone: 18, // grados: mientras se encoge o salta hacia ti, un tiro así de cerca de su cabeza le da
    windup: 0.5, windupRate: 0.12, // s que se encoge antes de saltar (y a qué ritmo va el clip mientras)
    recover: 0.6, // s quieta tras esquivar el primer tiro
    closeShot: 1.7, // m: un tiro más lejos que esto, apuntándola, también lo esquiva (si no está saltando)
    gains: { crawl_drag: 0.8, bone_crack: 0.9, girl_scream: 1.0 },
  },

  // Lo que le pasa a tu cuerpo: un mordisco (el ratón, la muñeca) o un susto (systems/hurt.js)
  hurt: {
    red: 0.85, // lo rojo del borde de la vista (en un mordisco de fuerza 1)
    redFade: 1.3, // s en que se va pasando
    dim: 0.32, // cuánto baja la luz un instante
    startleDark: 0.5, // lo que se oscurece el borde en un susto
    mouse: 0.6, // fuerza del mordisco del ratón
    groanGain: 1.0, gaspGain: 0.65, breathGain: 0.55, heartGain: 0.28, // tu voz y tu corazón
    heartHaptic: 0.12, // cada latido, flojito, en los dos mandos
  },

  // La carta del médico que alguien echa por debajo del portón (world/house/letter.js)
  letter: {
    after: 14, // s tras la niña del rincón (si la casa está tranquila)
    overShoulder: 5, // s después de cogerla por primera vez: una risita detrás de ti, por encima del hombro
    shoulderGain: 0.7, // (~+3 dB: muy cerca, muy bajito)
    knockGain: 0.8, // los tres golpes en el portón (~+6 dB desde el zaguán: que se oigan desde el pasillo)
  },

  bath: {
    doorClosedGain: 0.35, // los ruidos del baño con la puerta cerrada...
    doorClosedLowpass: 1600, // ...y sordos (Hz; las uñas son agudas: menos y no se oirían)
    doorOpenAngle: 0.45, // rad abierta a partir de los cuales la puerta ya no amortigua
    // la llamada de la llave (world/house/bathroom.js): tras ver la escopeta encadenada, la cisterna se
    // rellena sola, da un golpe de ariete y la llave inglesa tiembla en la tapa del retrete
    callAfter: 4, // s desde 'study:chained', como poco
    callDist: 3.4, // m de tu cabeza a la puerta A (en el pasillo o el zaguán) para que suene; dentro, siempre
    callEvery: [130, 180], // s hasta la siguiente (mientras siga encadenada y nadie haya cogido la llave)
    callMax: 5,
    callGain: 1.0, // todo junto: el siseo, el golpe, la cadena, la llave y la gota
    wrenchShift: [0.002, 0.005], wrenchTurn: [1.5, 4], // m y grados que se corre y gira la llave cada vez...
    wrenchDrift: 0.012, wrenchTurnMax: 7, // ...y lo más lejos de donde estaba (m, grados): no se sale de la tapa
    chainKick: [10, 13], // grados que se mece la cadena con el golpe (a la vuelta, pasados ~7, su tirador da en el azulejo)
  },

  // Ratón atrapado en el lavabo
  mouse: {
    furShells: 5, // capas de pelo (en ?q=low, 3)
    furLength: 0.0028, // m
    attemptEvery: [7, 20], // s de silencio entre intentos de escapar
    scratchCycles: [2, 6], // zarpazos por intento
    walkSpeed: 0.05, // m/s al recolocarse en el fondo (el clip avanza a 0,051)
    reactDist: 0.2, // m de una mano a la boca para ponerse alerta
    biteReach: 0.065, // m de la boca a la mano para lanzarse a morder
    biteCooldown: 8, // s sin volver a morder tras soltarse
    shakeSpeed: 0.85, // m/s de pico para contar una sacudida (sensibilidad)
    shakeReversals: 4, // cambios de sentido seguidos para soltarlo
    shakeWindow: 1.5, // s en que deben ocurrir
    desktopShakeTaps: 3, // en PC: pulsaciones de Q para sacudirlo
    killSpeed: 1.2, // m/s de la llave contra el ratón para matarlo
    nudgeSpeed: 0.25, // por debajo de esto, la llave solo le molesta
    fleeSpeed: 0.7, // m/s huyendo por el suelo
    hapticBite: [0.9, 140], // vibración del mordisco (amplitud, ms)
    hapticStruggle: [0.22, 35], // vibraciones sueltas mientras cuelga
  },
  // cómo caen y se posan las cosas que sueltas (interaction/kinds/grabbable.js) y las cosas clave que,
  // si acaban donde no se alcanzan, parpadean y vuelven a su sitio
  physics: {
    gravity: 9.8,
    substep: 1 / 120, // s: paso máximo de la simulación (como mucho 6 por fotograma)
    iterations: 5, // pasadas de los choques en cada paso
    throwSpin: 1.0, // cuánto del giro de la mano se lleva lo que sueltas
    dropSpin: 0.3, // rad/s al azar al soltarlo en pantalla (casi nada)
    // rebote (lo grande rebota menos) y roce, por material (el sonido del objeto)
    restitution: { metal: 0.32, glass: 0.26, wood: 0.3, paper: 0.04 },
    friction: { metal: 0.35, glass: 0.32, wood: 0.5, paper: 0.7 },
    bounceMin: 0.45, // m/s: un choque más lento no rebota
    linDrag: 0.04, angDrag: 0.5, // 1/s: el aire con lo macizo
    // papeles: frenado de cara (1/m; una cuartilla de 80 g/m², ~9: cae a ~1 m/s), de canto (fracción),
    // el par que la pone de cara a donde va (se mece y planea), su aleteo y cómo se apaga su giro
    paper: { default: 16, letter: 15, envelope: 9, photo: 5, card: 4.5, 'gun-permit': 6 },
    paperEdge: 0.2, paperTurn: 60, paperFlutter: 8, paperTumbleDrag: 9, paperSpinDrag: 1.2,
    // lo redondo rueda (eje del cilindro en el objeto)
    round: { 'shaving-brush': 'y', 'shaving-stick': 'y', 'oil-lamp': 'y', 'bath-knob': 'z' },
    rollDrag: 6, // 1/s: lo que rueda por el suelo se para (una brocha rueda un palmo)
    softParts: /ribbon|cinta|lazo|cloth|tela/i, // piezas blandas (por el nombre del material): no cuentan para su caja
    tallTopple: 1.6, // lo alto y delgado que cae de golpe se desequilibra (rad/s por m/s)
    soundMin: 0.45, soundGap: 0.12, // m/s para que suene un golpe; s entre golpes
    sleepSpeed: 0.06, sleepSpin: 0.7, sleepTime: 0.12, maxTime: 4, // quieto un momento: se asienta
    tipTime: 0.05, tipBoost: 3, // s sobre una base estrecha antes de volcarse; y con cuánto más de lo justo
    settleTilt: 14, // grados: casi sobre una cara, se asienta en ella; más torcido (apoyado en dos sitios), tal cual
    precarious: 0.32, // de canto: la base, más estrecha que esto por lo alto que es → se vuelca (si no lo has dejado tú)
    place: { speed: 0.3, spin: 2.5, tilt: 20, gap: 0.05 }, // soltarlo despacio, casi derecho y a pocos cm: se queda
    // las cosas clave: si acaban donde no se alcanzan, parpadean y vuelven a su sitio
    keyItems: ['rosary', 'doll', 'bath-knob', 'wrench', 'matchbox', 'key-C', 'canana', 'shotgun', 'iron-bar', 'letter'],
    reachTop: 2.1, // m: más alto no se alcanza
    reach: 0.075, // m: del centro del puño a lo que coge
    rescueDelay: 1.0, blinkTime: 0.6, // s
  },
  // lo de debajo de la cama 1 (world/house/underbed.js): la primera vez que miras, nada; la segunda,
  // la cabeza un segundo
  underbed: {
    span: [3.3, 4.55], // m (x): dónde puede ponerse la cara bajo la cama (lejos de las patas y del cabecero)
    hemY: 0.15, // m: hasta dónde cuelga la colcha por los lados (lo más bajo medido)
    depth: [0.03, 0.28], // m bajo la cama (desde el bajo de la colcha) a los que se pone la cara
    lookMin: 0.35, // s mirando debajo para que cuente
    lookAway: 0.6, // s sin mirar para que esa mirada haya acabado
    rearm: 3.0, // s desde que dejas de mirar la primera vez hasta que la segunda vale
    seeCos: 0.87, // lo centrado que tiene que quedar donde iría la cara (0,87 ≈ 30°)
    maxDist: 2.0, // m de tu ojo al bajo de la colcha (más lejos no cuenta)
    show: 1.0, // s que se la ve antes de meterse en lo oscuro
    eyeGlow: 1.0, // brillo propio de los iris (emisivo: sin luces)
    creakGain: 0.35, // el crujido del somier al apartarte la primera vez
    raspGain: 1.0, // su estertor húmedo
    startle: 0.85, // tu susto (hurt.startle)
  },
  // el candado de la cadena del armero (la llave inglesa lo revienta; world/house/study.js y
  // world/props/padlock.js)
  padlock: {
    hits: 3, // golpes buenos para reventarlo (uno muy fuerte cuenta 1,5: dos bastan)
    hitSpeed: 1.3, strongSpeed: 2.8, // m/s de la cabeza de la llave hacia el candado: golpe bueno / muy fuerte
    tapSpeed: 0.35, // por debajo de hitSpeed y por encima de esto, solo suena y se mece
    reach: 0.075, // m de la cabeza de la llave al centro del candado para que cuente
    cooldown: 0.3, // s entre golpes
    desktopRange: 1.6, desktopAngle: 14, // en pantalla: el clic va al candado si está así de cerca y así de centrado (grados)
    slack: 0.012, // m que cede la escopeta encadenada al tirar de ella
    hitGain: 0.75, rattleGain: 0.4, // el golpe y la cadena (tipo 'wrench' de la mezcla)
  },
};
