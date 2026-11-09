# Posibles mecánicas para Ánimas

Ideas de juego que encajan con la casa, la noche de ánimas y la VR. Las marcadas con ★ son las que más gustaron.

## Mecánicas

### 1. Lo que se mueve cuando no miras
El "hombre" del abrigo, la muñeca o la mecedora cambian de sitio solo cuando no están en tu campo de visión. Cada vez que vuelves la cabeza hacia el zaguán, el perchero está un poco más cerca; cuando lo alumbras con la vela solo es un abrigo.
- Por qué sorprende: en VR el mecanismo es girar tu propia cabeza.
- Esfuerzo: bajo (ya sabemos hacia dónde mira el jugador).

### 2. Rezar en voz alta (micrófono)
Tras la puerta C rezan el rosario. Si rezas con ellos, aunque sea murmurando, la presencia se calma. Si te callas a mitad o gritas, el rezo se corta y algo viene. De paso se puede apagar la vela soplando de verdad al micrófono.
- Por qué sorprende: nadie espera que la casa le escuche.
- Esfuerzo: medio. Las Quest piden permiso para el micrófono una vez; hay que dejar una alternativa con un botón.

### 3. La llama que señala
La llama de tu vela se inclina hacia las corrientes de aire y te lleva, sin flechas ni carteles, a lo escondido: una baldosa suelta, un hueco detrás del armario, o hacia donde está el ánima.
- Esfuerzo: bajo-medio.

### 4. ★ Santiguarse
Mojas los dedos en la pila de agua bendita y haces la señal de la cruz con la mano de verdad: frente, pecho, hombro izquierdo, hombro derecho. El juego reconoce el gesto y la presencia que tienes detrás se retira.
- Por qué sorprende: es muy de aquí y no se ha visto en juegos.
- Esfuerzo: bajo-medio. Se sigue la mano respecto a la cabeza: cuatro zonas en orden en menos de 3 segundos.

### 5. ★ Quitar el rosario de las manos de la abuela
Necesitas el rosario que tiene entre las manos. Si se lo quitas despacio, nada. Si tiras rápido, te agarra la muñeca, con vibración del mando, y tienes que calmarte hasta que te suelte.
- Aprovecha lo que ya funciona con el ratón (engancharse a la mano y la sacudida).
- Esfuerzo: medio. Hoy no hay cuerpo en la cama: habría que hacer a la abuela amortajada, con las manos a la vista.

### 6. El reloj parado a la hora de la muerte
La tradición era parar los relojes cuando alguien moría. Mueves con la mano las agujas del reloj de pie hasta la hora que pone el recordatorio, y se abre algo.
- Esfuerzo: medio. Se giran las agujas igual que se gira una puerta.

### 7. El espejo tapado
En los velatorios se tapaban los espejos para que el alma no se quedara atrapada. Si quitas el paño del espejo del dormitorio, ves la habitación como estaba en el velatorio, con gente sentada alrededor de la cama. Cuando te das la vuelta, el cuarto está vacío y se te ha apagado la vela.
- Esfuerzo: medio. Es una imagen preparada, no un reflejo de verdad, así que es barato para las gafas.

---

## Propuesta de historia: la niña emparedada

### El secreto
En los años 40 la familia tuvo una hija, **Amparo** ("Amparito"). No podía verse en el pueblo: nació "rara", o era hija de algo que no se podía contar. Su retrato de primera comunión es el que ya cuelga en la casa. La tuvieron encerrada en un cuarto al fondo del pasillo. Cuando murió, tabicaron el cuarto.

Desde entonces, cada noche de ánimas, la abuela rezaba el rosario tras la puerta C por su alma. Esta noche la abuela ha muerto y ya no reza nadie, así que la niña sale.

El nombre tiene su ironía: "amparo" significa protección.

### El recorrido, como un escape room
1. **Llegada.** Lo que ya existe: se funde la bombilla, la casa, el ratón, las arañas.
2. **Pistas.**
   - En un cajón, una foto de familia con la cara de una niña rayada. Con la vela se revela un nombre detrás: "Amparito, 1946".
   - La muñeca es suya y por eso gira la cabeza.
3. **El rosario (mecánica 5).** La abuela está amortajada con el rosario entre las manos. En la cruz cuelga una llavecita y una medalla con el nombre de la niña. Si tiras rápido, te agarra.
4. **Santiguarse (mecánica 4).** A partir de aquí, cuando la presencia se acerca (la vela tiembla y se oye una respiración detrás), tienes que santiguarte con el agua bendita de la pila del zaguán. Si no lo haces, te apaga la vela.
5. **El reloj (mecánica 6).** Paras el reloj de pie a la hora de la muerte de la abuela, que pone el recordatorio. Se abre la caja del reloj y dentro está la llave de la puerta C.
6. **La puerta C.**
   - Al abrirla, en vez de un cuarto hay un **tabique de ladrillo** con una cruz de cal pintada y un "detente" clavado.
   - El rezo se calla de golpe. Al otro lado se oye a una niña tarareando una canción de corro, y unos golpecitos.
7. **Tirar el tabique.**
   - Hay que buscar la maza del abuelo, que está en el armario del dormitorio.
   - Cada golpe fuerte saca trozos de ladrillo, levanta polvo y vibra en el mando, igual que los golpes de la llave inglesa.
   - El agujero crece hasta que puedes pasar.
8. **El cuarto de la niña.** Una habitación pequeña congelada en los 40:
   - cama de hierro y orinal;
   - un cerrojo por fuera de la puerta vieja y arañazos por dentro;
   - dibujos a carbón en la pared que solo se ven con la vela: rayas contando días, "MAMÁ", monigotes;
   - un plato seco y la ventana también tapiada.
9. **El final.**
   - Al fondo, una pared falsa de yeso agrietada. Al romperla, en el hueco aparecen los esqueletos envueltos en una sábana: la niña y alguien abrazado a ella.
   - Le pones el rosario entre las manos. La casa suspira y se apagan todas las velas menos la tuya.
   - Suena el toque de ánimas, el portón se abre solo y sales a la calle de noche.

### ¿Es viable añadir estancias?
**Sí, una o dos sin problema.** Hay sitio: al oeste del pasillo, detrás de la puerta C, queda libre una franja de unos 2,5 × 3,5 m (de z −4,5 a z −10). El cuarto de la niña cabe entero.

Lo que hace que sea viable:
- **La casa se construye por código a partir del plano** (`layout.js`). Una habitación nueva hereda sola la vela, las manos que no atraviesan paredes, las marcas que revela la vela y el sonido por zonas.
- **No hacen falta luces nuevas.** Todo se ve con la vela, que es lo que más cuesta en las Quest.
- **Las paredes y los muebles fijos se dibujan juntos** (lotes estáticos), así que una habitación más añade pocas llamadas de dibujo.
- **El cuarto oculto no existe para las gafas hasta que rompes el tabique.** Antes de eso, coste cero.

Lo que de verdad cuesta (contenido y lógica, no rendimiento):
- **El tabique que se rompe:** es la pieza técnica nueva, con ladrillos que se sueltan a golpes. Una o dos sesiones.
- **La abuela amortajada:** figura nueva hecha en Blender, con las manos a la vista. Media sesión o una.
- **Los esqueletos:** envueltos en sábana, con solo la calavera y las manos asomando. Más barato y da más miedo que un esqueleto entero.
- **La lógica de escape room:**
  - el orden de las pruebas;
  - pistas sin carteles para que nadie se atasque;
  - qué pasa si haces las cosas en otro orden.

  El sistema de sucesos que ya existe (`director.js`) sirve de base.
- **Pruebas:** cada paso necesita su prueba automática, como las del ratón o la puerta.

Lo que no recomiendo: un piso de arriba o muchas habitaciones más. Las escaleras complican la locomoción y cada estancia multiplica el contenido.

### Fases (cada una se puede jugar por separado)
1. Santiguarse y la pila de agua bendita.
2. La abuela amortajada y el rosario con agarrón.
3. El reloj y la llave.
4. La puerta C, el tabique y la maza.
5. El cuarto de la niña, el hueco de los esqueletos y el final con el portón.
