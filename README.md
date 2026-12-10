<p align="center"><img src="public/assets/brand/logo.svg" alt="The Spanish House · Valdeperal, noche de Ánimas, 1974" width="560"></p>

# The Spanish House — demo VR de terror atmosférico

Casa de pueblo española, noche de Ánimas (2 de noviembre de 1974). Un zaguán, un pasillo, el
baño y el dormitorio donde se veló a la abuela. (Antes se llamaba «Ánimas».) Hecho con **three.js + WebXR**: se juega desde el
navegador de las **Meta Quest 3** sin instalar nada en las gafas.

**Jugar:** https://joseaveleira.es/spanish-house/ · **Tráiler:** https://youtu.be/Qu-d1Mbe7ps

En español y en inglés: elige el idioma del navegador; se cambia en la pantalla de inicio o con
`?lang=es` / `?lang=en`.

Está hecho con ayuda de IA (Claude) y el código es abierto (licencia MIT, ver [LICENSE](LICENSE)):
si quieres trastear, hacer tu propia casa o un mod, adelante. Ponle otro nombre, eso sí.

## Arrancar

```bash
npm install        # solo la primera vez
npm run dev        # servidor https en el puerto 5173 (para las Quest)
```

En las Quest 3 (mismo Wi-Fi que el PC):

1. Abre el navegador y ve a `https://IP-DEL-PC:5173` (la IP sale en la consola, p. ej. `https://192.168.1.37:5173`).
2. Aviso de "conexión no privada" → *Configuración avanzada* → *Continuar* (el certificado es local).
3. Pulsa **Entrar en VR** y acepta el permiso de experiencia inmersiva.

Si no carga en las gafas: el Firewall de Windows debe permitir el puerto 5173 en red privada.

Para probar en el PC: `npm run dev:pc` y abre `http://localhost:5174`.

## Logo

En `public/assets/brand/`: `mark.svg` (emblema cuadrado: favicon e icono), `logo.svg` (apilado con lema),
`logo-title.svg` (apilado sin lema, el de la pantalla de inicio), `logo-wide.svg` (horizontal) y los PNG
`icon-512.png`, `icon-180.png` y `og.png` (1200×630, para redes). Es un logo tipográfico al estilo de los carteles
de cine españoles de los 70: Bodoni MT Condensed Bold para el título y Perpetua Titling MT Light para lo pequeño,
con la «O» de HOUSE convertida en un ventanuco iluminado con una silueta (ese ventanuco, solo, es el icono).
El texto va como trazados, así que los SVG no dependen de ninguna fuente. Se regeneran con
`tools/brand/gen-logo.js` (ver cabecera del archivo; `sheet` saca una hoja con las variantes descartadas).

## Controles

| | Quest 3 | PC |
|---|---|---|
| Andar | stick izquierdo | WASD / flechas |
| Girar | stick derecho (giros de 30°) | ratón |
| Coger, tirar, abrir | acerca la mano (brilla y vibra un poco) y aprieta el gatillo o el agarre | E o clic sobre lo que miras |
| Vela | botón X la apaga · para encenderla, mete la mecha en otra llama un momento | F (apaga / enciende si hay una llama o cerillas) |
| Acercar la mano (ratón del baño) | tu mano | mantener Q (va adonde apuntas) |
| Quitarte el ratón de encima | sacudir esa mano | pulsar Q varias veces |
| Golpear con la llave inglesa | moverla rápido | clic (golpe) · clic derecho (apoyarla despacio) |
| Agacharse (mirar debajo de las camas, asomarse por un hueco, coger del suelo) | agacharte de verdad, o A / pulsar el stick derecho (agachada ↔ de pie) | C (mantener) |
| Disparar la escopeta | gatillo · apunta hacia donde apunta el mando (cogida con el gatillo, no se cae al soltarlo: para dejarla, aprieta y suelta el agarre) | clic (al centro de la vista) |
| Golpear con el barrote | moverlo rápido | clic, mirando a lo que quieres golpear |
| Menú | botón Meta | Esc |

**La vela**: la palmatoria va en la mano izquierda, con el índice en el aro y el pulgar encima,
así que se inclina con la muñeca (con un poco de holgura: los temblores no la mueven). La llama
siempre sube recta, se ladea a contraviento cuando mueves la vela o andas y tiembla más cuanto
más deprisa. Se apaga si la sacudes fuerte, si la vuelcas o con la onda de una bombilla que
revienta (y si la soplas: botón X). Se enciende como de verdad: metiendo la mecha en otra llama
un momento (la vela de la mesilla, la lamparilla de ánimas o las velas de la cómoda si ya las
has encendido), con un chisporroteo en el mando, o con las cerillas del cajón de la mesilla.
Al revés también: con tu vela encendida, pon tu llama bajo la mecha de una vela apagada
(cuando está a tiro, su mecha brilla un poco). Todo se ajusta en `TUNING.candle`.

**Lo que se puede tocar**: los cordones de las bombillas (si intentas encender una
apagada… mejor no), los cajones de la mesilla y la cómoda (por sus perillas), las puertas de
arriba del armario, la puerta del dormitorio (por la manivela) y la del baño (por su roseta o
su pomo, cuando lo tiene), la contraventana,
la mecedora (por el respaldo) y objetos sueltos (despertador, gafas, recordatorio, foto,
rosario, muñeca, quinqué, jarra, orinal, cerillas; en el baño, el vaso, el jabón, el peine, la
maquinilla, la brocha, el frasco, las cuchillas, la barra de jabón y la llave inglesa).
Las puertas del pasillo y el portón están cerradas… pero se pueden probar (la mano coge la
manivela, el pomo, la llave o la tranca y las sacude; el pomo de la C, si tiras despacio,
sale). En VR, las puertas, la contraventana y las del
armario también se empujan con la mano libre (y siguen solas un poco).

**Cómo se coge cada cosa** (VR): al acercar la mano aparece un brillo cálido en el punto por
donde se va a coger (a unos 30 cm, más vivo cuanto más cerca); al llegar se aviva y el mando
da un toque suave. Al apretar, la mano se adapta a la forma: rodea la manivela, el asa de la
jarra o del orinal, el cuello del quinqué, el vaso o la cintura de la muñeca, engancha el canto
del respaldo o de la contraventana y pellizca las perillas, las gafas, la foto o la estampa por
el canto; cada dedo se cierra hasta tocar. Lo que se coge viene a la mano (y gira lo menos
posible); en puertas, cajones y cordones es la mano la que se queda en el tirador mientras tu
mano real lo mueve, y si te alejas demasiado se suelta sola.
La mano de la vela no coge nada (lleva la palmatoria).

**El primer puzle: la puerta del baño.** La puerta A está cerrada y le falta el pomo: solo
queda la roseta con su agujero cuadrado y la mirilla roja de «ocupado». Si la pruebas,
traquetea, el ratón de dentro se calla y sale lo único que se dice: «Tiene un agujero… le falta
el pomo.». Al fondo del pasillo, la puerta C (cerrada con llave) tiene un pomo de loza igual;
poco después de probar la del baño, ese pomo se mueve solo, como si lo giraran desde dentro.
- **Sacarlo** enseña a encajar sin carteles: está flojo, la mano se queda en el pomo y hay que
  tirar despacio a lo largo del cuadradillo (vibra y roza). Si das un tirón se te escurre (a la
  segunda, un «Despacio…»). Cogerlo también es probar la C: desde dentro contestan. Al salir,
  al otro lado de la puerta se cae el pomo de dentro.
- **Ponerlo**: al acercarlo a la puerta del baño brilla el agujero; con la punta cerca y bien
  alineada, la roseta lo atrapa. Se empuja hasta que asienta con un golpe seco. Y todo se calla.
- **Girarlo**: con muescas que se notan en el mando… y a medio giro, ¡pum!: un golpe tremendo
  desde dentro, la hoja salta en el marco, el pomo te sacude la mano y, tras el cristal martelé,
  un instante, la niña de la comunión (la del retrato del dormitorio) pegada al vidrio, con las
  manos enguantadas contra él (deja el vaho de su aliento). Un segundo de silencio, algo cruje al
  otro lado… y de golpe: la condena salta, el pomo da la vuelta solo en tu mano y la puerta se abre
  de un tirón desde dentro, te arranca el pomo y revienta contra la pared; algo sale del baño y te
  pasa rozando la cabeza hacia el pasillo (la ráfaga que apaga la vela), y a la protagonista se le
  escapa el aire y se le dispara el corazón. Los cristales aguantan. Dentro no hay nadie. A oscuras
  solo queda el brillo rojo de la lamparilla, con el ratón chillando.
- **Y después**: enseguida (un par de segundos), desde el rincón del fondo, entre el váter y la
  pared del lavabo, una risita contenida, como de niña escondida jugando; sale de allí mismo. Ese
  rincón se ve desde la puerta (y desde el pasillo, por el hueco). En cuanto lo miras, la niña de
  la comunión está ahí, de pie, a parpadeos durante unos segundos (si no miras, vuelve a reírse
  cada pocos segundos): destellos de luz fría que alumbran el rincón (el azulejo, el váter, el
  lavabo) y cosquillean en las manos, uno largo en el que se le ve bien la cara y se ríe, alguno
  movido, y el último se apaga despacio. Si llevas la vela encendida, al final te la apaga de un
  soplido, a tu lado.
  Pasa una sola vez (`world/house/bathgirl.js`; la figura, `fx/cornerghost.js`: la foto real del
  retrato, recortada, en una lámina abombada que te mira; su luz es la de las velas de la
  cómoda, prestada mientras parpadea, así que no añade ninguna luz a la casa).

Mientras dura el susto la casa contiene el aliento (`house.state.quiet`: ni el director ni las
zonas lanzan nada). En pantalla es lo mismo con la tecla E. Se ajusta en `TUNING.bathDoor` y
`TUNING.insert` (`src/tuning.js`; el volumen del golpe, en `TUNING.sound.mix.scare`); la niña
del rincón, en `TUNING.bathGirl` (dónde, cuándo, su luz) y el volumen de su risa en
`TUNING.sound.mix.girl`. `?bano=abierto` empieza con el pomo puesto y la puerta abierta de
pestillo; `?bano=nina`, igual pero con la niña esperando en su rincón.

**La carta del médico.** Un rato después de la niña del rincón, alguien se acerca por la calle,
da tres golpes en el portón y, tras un silencio, un sobre entra raspando por debajo de la
puerta; luego los pasos se van y, lejos, ladra un perro. En el suelo del zaguán quedan el sobre
certificado (sellos de correos, matasellos de Valdeperal del 29 de octubre del 74, la etiqueta
de «CERTIFICADO») y la carta: del médico de zona del Instituto Nacional de Previsión, Seguridad
Social, a la abuela, cinco días antes de su muerte, tecleada a máquina, con sus sellos de caucho
violeta y la rúbrica. Cuenta que fue a ver a «Amparito», que según la abuela «tose de noche», y no encontró a ninguna niña
ni consta en ningún registro; que la puerta del fondo del pasillo estaba cerrada y ella dijo no tener
la llave; que durante la visita se oyó toser tras la pared del cuarto de aseo («lo atribuyo a las
cañerías», y la abuela, a lápiz: «ES ELLA.»); y le ruega que no deje leche ante esa puerta, que
atrae a los ratones, ni rece de rodillas en el pasillo. No explica nada más: abajo, en el margen, la
abuela dibujó la muñeca boca abajo junto al rosario, con un «¡SIEMPRE!». Se lee
cogiéndola, a la luz de la vela; en pantalla, al cogerla (E), se pone delante de los ojos. Al
leerla por primera vez, unos segundos después, una risita contenida justo detrás de ti, por
encima del hombro, y la llama que se ladea (`world/house/letter.js`; el papel, los sellos y la
máquina de escribir, `world/textures/letter.js` y `world/props/letter.js`; ajustes en
`TUNING.letter`).

**El segundo puzle: el rosario y la muñeca.** Después de la niña del rincón, la primera vez que
entras en el dormitorio las velas del cuarto se encienden solas, una tras otra, y la cabeza de
porcelana de la muñeca cruje al girarse hacia ti. El rosario de la abuela cuelga del cabecero
de la cama, y la muñeca está sentada al lado, mirando.
- Si vas a cogerlo mientras te mira, **sopla**: su soplido cruza el cuarto (te pasa rozando) y
  apaga las velas una tras otra, de la más cercana a la más lejana, y al final la tuya.
- Si aun así lo coges, **salta a tu mano y te muerde**: la ves, con una luz fría y temblona, con
  la cara pegada a tu mano; chilla, el mando vibra fuerte, la protagonista se queja y se le
  enrojece y le late el borde de la vista. El rosario se te cae y ella acaba tirada, boca arriba.
- Si la dejas en otro sitio sin ponerla boca abajo, cuando no miras vuelve sola a su sitio en la
  cama.
- **Cómo se hace**: ponerla antes **boca abajo**. Lo dibujó la abuela en la carta, y en la pared,
  encima de la cama, hay arañado «QUE NO TE VEA» (solo se ve con la vela). La muñeca se queda como la sueltes (sentada,
  boca arriba o boca abajo); en VR basta girar la mano antes de soltarla y en pantalla, con ella
  en la mano, R le da la vuelta. Boca abajo no ve: el rosario se deja coger, se oye un suspiro,
  las velas del cuarto se encienden solas y, al rato, tras la puerta C, alguien vuelve a rezar. Y
  en cuanto dejas de mirar a la muñeca, ya no está boca abajo: está sentada, mirándote. Si le
  acercas el rosario, aparta la cabeza con un crujido (no lo soporta).
(`world/house/rosary.js` y `interaction/kinds/doll.js`; ajustes en `TUNING.rosary`.)
`?dormitorio` empieza directamente en esta parte: el baño ya resuelto, la carta en el zaguán y
las velas esperando a que entres.

**El tercer puzle: la Virgen castigada y la llave.** La Virgen de vestir de la cómoda, bajo su
fanal, está de cara a la pared: la abuela la castigó así (como se hacía con los santos hasta que
concedían lo pedido) y su voto se adivina. Delante del fanal, en el polvo, está limpia la silueta del
rosario: su sitio, junto a ella. Con el rosario ya tuyo, déjalo ahí (en VR se encaja solo si lo
sueltas cerca, y la silueta brilla al acercarlo; en pantalla, E mirando al fanal). Silencio; las
llamas de la cómoda se encogen y, dentro del cristal, con un roce de escayola, la Virgen se da la
vuelta a tirones hasta mirar al cuarto (y al armario de enfrente). Se queda quieta... y al acercar
la mano, ¡pum!: el fanal salta contra el mármol y de debajo de la peana sale disparada la llave de
la puerta C (de hierro, con su cinta morada) y, debajo, una nota doblada con el lápiz de la
abuela: «Madre: no te vuelvo hasta que salga. —R.». Si tardas en dejar el rosario, desde dentro
del cristal suenan dos golpecitos. El rosario vuelve a ser tuyo, «bendito»: al cogerlo se te enrolla
en la muñeca de la vela (`world/house/virgin.js`; ajustes en `TUNING.virgin`).

**El armario.** Hasta entonces sus puertas de arriba no se abren: algo las sujeta desde dentro.
Ceden una rendija de casi un palmo, negra por dentro, con un quejido; por ella sale una manita gris
de niña que se engancha al canto... y la cierra de un tirón: portazo, el armario entero se sacude,
cae polvo de la cornisa, la otra puerta traquetea y el mando te la arranca de la mano (alguna vez,
luego, un golpecito dentro). Al poco de lo de la Virgen, la de la derecha se abre sola con un
quejido y dentro suena un golpe. En la balda, a la altura de la cara, está la canana del abuelo con
sus dos últimos cartuchos; detrás, el fondo del armario está reventado: un agujero roto a lo largo
de la veta, con astillas. Al meter la mano, por el agujero sale un brazo gris de niña, con la manga
rota de su vestido metida en el agujero, y **te agarra la muñeca**: un chasquido húmedo, el mando
vibra a tirones y tu mano se va hacia el agujero (el mando se queda donde está) mientras la
protagonista grita. Si tiras, se nota: el brazo se estira y tiembla, tu mano apenas te sigue, el
mando vibra cada vez más y la madera cruje; al soltarte, el brazo se mete de golpe en el agujero
(uñas contra el borde, un golpe seco, polvo). Si no tiras, te suelta al rato. La canana te la
cuelgas al cogerla: va de la mano a la palmatoria y queda enrollada, colgada de su aro por la correa
del hombro, balanceándose bajo la vela con los cartuchos que te quedan en sus trabillas (en
pantalla: Q para meter la mano; `world/house/wardrobe.js`; ajustes en `TUNING.wardrobe`).

**Debajo de la cama.** Bajo la cama de la izquierda, junto al orinal, no hay nada... la primera vez
que miras (agachándote; en pantalla, C). La segunda, una cabeza gris oscura de ojos amarillos te
mira un segundo desde la sombra y se va arrastrándose (`world/house/underbed.js`; ajustes en
`TUNING.underbed`).

**La muñeca en el pasillo.** Ya no está en la cama: te sigue. Solo se mueve cuando no la ves (fuera
de la vista, tras un tabique, o con tu vela apagada): cada vez que te vuelves está más cerca y en
otra postura, y donde aparece suena su porcelana; la llama se inclina hacia ella y, mientras está
detrás de ti, el corazón late en los mandos (más deprisa cuanto más cerca; en cuanto la ves, nada).
Con el rosario en la muñeca no pasa de un par de metros: cada vez que lo intenta, una cuenta se raja
(chasquido y un toque en la mano de la vela) y ella vuelve atrás. Sin rosario, te alcanza y te
muerde. En la puerta C, mientras giras la llave, salta a por ti... y el rosario se rompe y te salva:
las cuentas caen al suelo y ella queda tirada boca abajo, pasillo abajo (`world/house/stalker.js`;
ajustes en `TUNING.stalker`).

**El despacho del abuelo** (tras la puerta C: la llave se mete y se gira como el pomo del baño, y la
puerta se abre sola un palmo, con un quejido). El cuarto de un hombre de caza y de mando: la cabeza
de ciervo sobre la mesa castellana y el sillón frailero, el retrato de Franco y el crucifijo, la
fila de corzos (falta uno), el jabalí, las perdices, la jaula del reclamo, la piel de lobo con la
cabeza hacia la puerta, la capa parda en su gancho (de lado parece un hombre encapuchado), la vara
de alcalde, la fusta, el reloj parado, las botas, la radio de válvulas, la máquina de escribir de oficina
(«Hispania», de los cincuenta) con una hoja puesta («Lo que está, está.»), el banderín de la mesa
(la bandera de entonces, con el águila), los diez tomos de la Gran Enciclopedia Larousse... y sus papeles, que se cogen y se leen: el libro de caza
(dentro, doblados, un telegrama y el borrador a lápiz de una partida de bautismo), la cuenta del
albañil de 1952, la hoja del padrón (con un 4 tachado y un 3) y la guía de la escopeta. En la
pared, el calendario parado en el 2 de noviembre y, clavada al lado, la esquela del abuelo. En la
pared del fondo, una puerta tapiada con yeso encima, la cruz de cal de la abuela, un detente y un
reclinatorio delante, con cabos de vela y una mariposa encendida: la alcoba de Amparo. Si llamas al tabique (E, o con la mano), contestan.
La escopeta está en su armero, vacía y **encadenada**: la cadena pasa por el guardamonte y la cierra
un candado de latón («Está encadenada con un candado.»). La llave inglesa del baño lo revienta: dos
o tres golpes (en VR, un golpe con fuerza; en pantalla, clic mirándolo con la llave en la mano), y
el candado cae al suelo y la cadena se desliza. El gancho de la canana, vacío también. (Si la noche
vuelve a empezar, el candado sigue roto.) Mientras siga encadenada, al pasar junto al baño la cisterna
alta se rellena sola y da un golpe en la tubería: la cadena se mece y la llave inglesa tiembla en la
tapa del retrete (otra vez al cabo de unos minutos, si no la coges; `TUNING.bath`).
- Sin la canana, al cogerla se abre sola (los cañones bajan, en pantalla se acerca a la vista) y se
  queda un momento abierta: las dos recámaras, vacías, negras. Se cierra con un chasquido y el
  gatillo solo hace clic. Si te cuelgas la canana con ella en la mano, se carga entonces.
- Al coger la escopeta con la canana puesta, se abre, entran los dos cartuchos y se cierra. La
  corriente cierra la puerta C de golpe (por dentro no tiene pomo: está en el suelo, desde el
  primer acto). Tras el tabique: tres golpes, una niña que tararea, uñas contra el ladrillo,
  grietas y polvo... y revienta por abajo: sale ella, **a rastras, con su vestido de comunión**,
  con una luz fría delante de la cara.
- El **primer tiro** lo esquiva de un latigazo (el plomo destroza el sitio donde estaba) y el
  estampido te deja sorda, con un pitido, y te apaga la vela. Se queda un instante quieta,
  retorcida, mirándote, y viene a por ti más deprisa; antes de saltar se encoge y chilla. El
  **segundo**, a esa distancia, la tumba (de lejos también lo esquiva). Con la escopeta vacía,
  un culatazo también vale.
- Si te alcanza: su cara contra la tuya, a negro... y se oye cómo te tabican. La noche vuelve a
  empezar: estás en la puerta del despacho, la escopeta en su sitio y el tabique entero.
- Muerta, se le cae el barrote de hierro con que rompió el tabique, se viene abajo lo que quedaba
  y, en su alcoba, su vela de comunión se enciende sola. Dentro, lo que hacía para entretenerse, a
  su altura: los palotes de los días, sus dibujos a carbón, de niña chica (su madre de la mano de
  ella vestida de comunión, corazones, el abuelo tachado a rayones, una casita con su sol con cara,
  flores, una niña saltando a la comba) y su nombre con una letra al revés; en el suelo, su rayuela
  de cal, medio borrada por sus pies descalzos, con su tejo en el 7; su muñeca de trapo en el rincón
  y unas tabas. Bajo el ventanuco, su plan: una niña que le pega a los ladrillos con una barra y
  «CON EL YERRO SALGO» (`world/house/amparo.js`). El ventanuco que daba a la calle también
  está tapiado, pero entre los ladrillos se cuela la luna (y tu llama se inclina hacia allí). Con
  el barrote, a golpes, se abre (da a la calle: enfrente, una casa encalada con la luna de cara y
  una mariposa de Ánimas tras la reja): asómate por el agujero y una manita fría te aprieta la mano
  tres veces, un soplo te apaga la vela... y suenan las campanas.
(`world/house/study.js`, `tabique.js`, `studyprops.js`, `studypapers.js`, `entities/crawler.js` y
`interaction/kinds/shotgun.js`; ajustes en `TUNING.study`, `TUNING.shotgun` y `TUNING.crawler`.)

**El daño** (`systems/hurt.js`): cuando algo te muerde (el ratón del baño o la muñeca), la
protagonista se queja (un quejido suyo, sin palabras), el borde de la vista se enrojece y late
con el corazón, la luz se va un instante, el corazón se le sube a la garganta y después le queda
la respiración temblona. En un susto sin herida (el portazo del baño), solo se le escapa el aire,
se le oscurece el borde de la vista y se le dispara el corazón. Ajustes en `TUNING.hurt` (y el
volumen, en `TUNING.sound.mix.hurt`).

**El baño** (puerta A del pasillo, cerrada al principio): de vez en cuando se oyen tras la
puerta unos arañazos sordos. Dentro está a oscuras; con la vela cerca del lavabo se ve un
ratón atrapado en la porcelana: respira, olfatea, mueve las orejas y cada poco intenta
salir, se alza, araña y resbala al fondo. Si acercas una mano te muerde (y duele: la
protagonista se queja y se le enrojece la vista) y se queda colgado de ella hasta que la
sacudes; si cae al suelo huye a la ratonera. Sobre la tapa del retrete
hay una llave inglesa oxidada: un golpe con ella lo mata (apoyarla o rozarlo, no). Todo lo
que se puede ajustar está en `TUNING.mouse` y `TUNING.bath` (`src/tuning.js`).
Sobre el lavabo, un espejo de marco de madera colgado de un clavo, roto de un golpe (le faltan
dos trozos, que están por la repisa y el suelo), y una repisa de loza de los 60-70 (canto
redondo con reborde, vidriado cuarteado, una esquina desportillada, escuadras cromadas y los
cercos de cal, óxido, jabón y colonia de lo que tiene encima) con lo de afeitarse de un hombre
de los 60: maquinilla cromada gastada, cajita de hojas y una hoja suelta oxidada, brocha, barra
de jabón de afeitar, frasco de masaje, peine roto y papelitos con sangre de los cortes; el vaso
de los dientes desportillado y con poso, y el jabón de lavar gastado en su jabonera. La
maquinilla, la brocha, el frasco, las cuchillas y la barra se pueden coger. Los envases imitan
los de entonces (colores y composición) con nombres inventados.

**Arañas**: hay unas cuantas patilargas negras a tamaño real (cuerpo de 7-8 mm, patas de 5 cm)
por la pared junto a las velas de la cómoda, junto al cuadro de las ánimas, en el techo del
pasillo y colgadas en su maraña en algunos rincones (dormitorio, zaguán, baño). Andan
despacio tanteando con las patas delanteras, pasan mucho rato quietas y, si les acercas la
llama, la mano o la cara, se quedan heladas y salen corriendo; las de la telaraña tiemblan
girando hasta volverse un borrón. Los sitios están en `src/world/house/corridor.js` (`spots`) y la
anatomía y el paso en `SPIDER` (`src/entities/spiders.js`).

**La casa, de cerca**: cada superficie responde a la luz a su manera. La cal es mate y su
enlucido ondula un poco, de modo que la vela rasante lo delata. El zócalo de almagre está
satinado, con vetas de brocha, y se queda mate en los roces y en la humedad. Los suelos están
encerados: brillan donde se pisa y se apagan junto a las paredes y bajo los muebles. Los rincones
oscurecen de verdad. Rodapié de barro cocido en el zaguán y el pasillo (el almagre monta sobre
su canto) y de pino moldurado en el dormitorio; el baño no lleva, porque el azulejo llega al suelo.
Los cuadros tienen moldura con ingletes (dorada gastada, o negra con filete), papel mate
envejecido y un cristal que solo suma brillos. En él se refleja la llama de tu vela: es una
llamita nítida, a la profundidad justa en cada ojo, que se desliza al mover la cabeza. Cuelgan
de un clavo con su cordón, separados de la pared por arriba. Su sombra se aparta de la llama y
crece al acercarla. El óleo de las ánimas tiene grietas finas, a parches, bajo el barniz, y en
el cristal martelé de la puerta B la vela salta de hoyuelo en hoyuelo. La vela de la mano tiene
el pozo derretido, goterones y el pabilo doblado con su brasa. También se han rehecho:

- los tapajuntas, con moldura de verdad, y las manivelas, de placa larga con bocallave;
- la cortina de canutillos, la lamparilla (ménsulas, puntilla de ganchillo y mariposa flotando en el aceite) y la pila de agua bendita (Virgen en calcomanía y ramito de olivo);
- el cable trenzado sobre aisladores, el interruptor de porcelana y el cubo de zinc galvanizado;
- la ratonera, que ahora es un azulejo roto.

**El perchero del zaguán**: un perchero de pie con abrigo, sombrero, bufanda y botas. De
lejos, con poca luz (sobre todo al volver por el pasillo), parece un hombre quieto junto a la
pared.

**Las manos** (VR): con guantes de lana parda (es noche de noviembre; con `?manos=piel`, sin
guantes), sueltas (la muñeca se desvanece). Los dedos siguen lo que haces con el mando: el
gatillo dobla el índice, el agarre cierra la mano y el pulgar baja cuando lo apoyas en el
joystick o los botones; al coger algo, se cierran sobre su forma. La izquierda lleva la
palmatoria. Las manos no atraviesan paredes, muebles, suelo ni techo: se quedan en la
superficie. Al tocar, el mando vibra según lo rápido que llegas (un roce suave o un golpe
seco, que suena: nudillos en la madera, golpe sordo en el yeso, tintineo en la loza) y, si
deslizas la mano apoyada, se nota el roce. Tampoco la vela puede pasar al otro lado de un
tabique.

En la muñeca izquierda, sobre la manga, se ven los **FPS** (verde ≥ 68, amarillo ≥ 55, rojo
por debajo).

**La luz**: la bombilla del zaguán agoniza y se funde al minuto y pico (antes si ya has
visto el dormitorio); entonces revive la del pasillo, parpadea un rato y también muere, y
poco después se apaga sola la vela de la mesilla. A partir de ahí solo queda tu vela: sin
ella la casa está a oscuras, y hay marcas en las paredes y el suelo que solo aparecen
cuando las alumbras de cerca. No hay sonidos de fondo en bucle: la casa está en silencio
y los ruidos son sucesos sueltos (pasos arriba, una silla, rezos, una tos, ráfagas lejanas).

## Opciones por URL

- `?lang=es` · `?lang=en` el idioma (si no, el del navegador; se recuerda lo elegido en la pantalla de inicio).
- `?autostart=pc` entra directamente en pantalla (no hay botón para jugar en el PC: es para pruebas y grabaciones).
- `?q=low` sin sombras ni reflejos y algo menos de resolución (si las Quest van justas).
- `?exp=1.2` más brillo general · `?env=0.6` más o menos luz rebotada.
- `?noevents` sin sucesos · `?debug` FPS en pantalla.
- `?manos=piel` manos desnudas en vez de los guantes de lana.
- `?bano=abierto` la puerta del baño ya con su pomo y sin pestillo (para probar el baño).
- `?bano=nina` igual, y la niña esperando en el rincón del baño: a los pocos segundos se ríe;
  abre la puerta y mira al rincón del fondo, entre el váter y el lavabo.
- `?dormitorio` el segundo acto: el baño resuelto, la carta del médico ya en el zaguán y, al
  entrar en el dormitorio, las velas que se encienden solas (el rosario y la muñeca).
- `?virgen` el rosario ya es tuyo (sobre la cómoda, junto al fanal): dejarlo junto a la Virgen, la
  llave, el armario y la muñeca por el pasillo.
- `?despacho` el final: la puerta C abierta, la canana puesta y el rosario en la muñeca (coge la
  escopeta).
- `?look=mate` estilo de imagen más fotográfico: la luz de vela menos naranja y los colores
  menos saturados, con la misma oscuridad (no cuesta rendimiento; se ajusta en `TUNING.render.mate`).

## Estructura del código

```
src/
  main.js              arranque y bucle (reparte el tiempo entre sistemas)
  tuning.js            AJUSTES: luces, tiempos de la historia, velocidades, radios…
  config.js            parámetros por URL
  core/bus.js          bus de eventos (bulb:explode, candle:out, door:locked…)
  world/
    layout.js          planta de la casa (coordenadas)
    house.js           monta la casa (llama a cada zona de house/), la anima (update) y da su API
    house/             la casa por zonas, con las herramientas comunes de context.js:
      materials.js       texturas y materiales propios de la casa
      context.js         colocar piezas, bloquear el paso, superficies, objetos que se cogen, sombras
      doors.js           puertas del pasillo (la del baño se abre), del dormitorio, portón y ventana
      bedroom.js         camas, muñeca, mesilla, armario, cómoda, mecedora, palanganero, baúl…
      pictures.js        retratos, estampas, el óleo de las Ánimas y la lamparilla
      zaguan.js          reloj, perchero, banco, jarrón, bombillas e instalación eléctrica
      corridor.js        cortina de canutillos, cocina, telarañas y arañas
      bathroom.js        el baño: lavabo, retrete, repisa, llave inglesa, ratonera y el ratón (y la cisterna que llama)
      bathdoor.js        primer puzle: la puerta sin pomo, el pomo de la C, el golpe y el portazo
      bathgirl.js        su epílogo: la risa y la niña a parpadeos en el rincón del baño
      letter.js          la carta del médico que echan por debajo del portón (se lee)
      rosary.js          segundo puzle: el rosario y la muñeca (sopla, muerde; boca abajo, no)
      virgin.js          tercer puzle: la Virgen castigada, el rosario junto a ella y la llave
      wardrobe.js        el armario: sujeto desde dentro hasta su hora, la canana del abuelo y
                         el brazo que sale del agujero y te agarra
      underbed.js        lo de debajo de la cama 1 (la segunda vez que miras)
      stalker.js         la muñeca que te sigue por el pasillo (y el rosario que la frena)
      study.js           el despacho tras la puerta C, la alcoba tapiada y el final (la escopeta,
                         ella, los tiros, el barrote, el ventanuco)
      tabique.js         huecos tapiados de ladrillo, enlucidos y pintados como la pared, que se
                         agrietan y revientan
      studyprops.js      muebles y trofeos del despacho (las piezas, en props/study.js)
      studypapers.js     los papeles del despacho, que se leen (textures/study.js)
      lighting.js        luces, sombras, haz de luna, polvo en la luz y luz rebotada
      candles.js         las llamas que encienden tu vela (y las que enciendes tú; y las del
                         dormitorio que encienden y apagan los guiones)
    grips-data.js      por dónde se coge cada cosa (formas de interaction/grips.js)
    architecture.js    paredes, suelos, techos, vigas (y cómo responde cada material: userData.ovl)
    materials.js       materiales PBR y withOverlay: manchas, brillo (alfa = rugosidad), cavidad,
                       ondulación del enlucido, oclusión especular y antidestellos para VR
    skirting.js        rodapiés: barro cocido (zaguán, pasillo) y pino moldurado (dormitorio)
    textures.js        texturas pintadas por código; por familias en textures/ (common, walls,
                       fabric, devotion, photos, misc; letter: la carta y el sobre, con la
                       máquina de escribir de public/assets/fonts; study: los papeles del
                       despacho, con la letra a mano de La Belle Aurore)
    props.js           atrezo procedural; por familias en props/ (religious, beds, furniture,
                       candles, doors, fixtures, small, bathknob: pomo y rosetas; letter: la
                       hoja doblada en tres y el sobre; key: la llave de la C; shotgun: la
                       escopeta paralela y los cartuchos; canana; study: el despacho)
    models.js          carga de modelos (Poly Haven y Blender)
    reveals-data.js    marcas que solo se ven con la vela (dónde y qué dicen)
    decor.js           estampas y fotos de época (moldura, cristal, clavo y cordón) y el papel de los cajones
    bathprops.js       espejo roto, repisa de loza, útiles de afeitar, vaso, jabón, cubo, ratonera
    basin.js           forma analítica de la cubeta del lavabo (contacto y choques)
    fx.js              llamas, polvo en la luz, haz de luna
  entities/bulb.js     bombillas: parpadeo, agonía, revivir, reventar
  entities/mouse.js    el ratón: conducta, mordisco, sacudidas, caída, huida, muerte
  entities/spiders.js  arañas patilargas: paso 4+4 con IK, tanteo, huida, temblor en la telaraña
  entities/crawler.js  Amparo a rastras: salir del boquete, arrastrarse, esquivar, saltar, caer
  fx/fur.js            pelaje por capas (barato en Quest)
  fx/look.js           estilo de imagen (?look=mate): gradación de color dentro del tone mapping
  audio/bathsfx.js     uñas sobre porcelana, roces, chillidos, mordisco, llave inglesa, la cisterna
  audio/samples.js     grabaciones reales (public/assets/sounds, manifest.json)
  interaction/
    interaction.js     qué tiene a mano cada mano (alcance, brillo, vibración), coger y soltar
    hands.js           mandos: botones, vibración, choques y dónde va el modelo de la mano
    grips.js           agarres: coloca la mano en la forma y cierra cada dedo hasta tocar
    kinds/             tipos de objetos (uno por archivo): base, cordón, cajón, puerta,
                       objeto que se coge (grabbable: cae, rebota y se posa como un sólido;
                       si lo dejas con cuidado, se queda como lo dejas; las cosas clave que
                       acaban donde no se alcanzan parpadean y vuelven a su sitio:
                       TUNING.physics), mecedora, llave inglesa, pieza que se encaja
                       (insertable: se saca, se mete en su agujero y se gira), la muñeca (doll:
                       se queda sentada, boca arriba o boca abajo, según la sueltes) y la
                       escopeta (shotgun: apunta con el rayo del mando, gatillo, retroceso)
    handmodel.js       mano realista: posturas de los dedos (POSES), encaje en el mando, guantes
    handcollide.js     choques de las manos con paredes, muebles, suelo y techo
  systems/
    player.js          jugador y colisiones
    candle.js          la palmatoria: inclinación, llama, apagarse, encender por contacto
    director.js        historia (bombillas) y sucesos cuando no miras
    zones.js           sonidos por zonas que reaccionan a la mirada
    ambience.js        sonidos sueltos y sutiles en distintas zonas de la casa
    audio.js           motor de audio 3D; audio/sfx.js efectos sintetizados
    hud.js             fundidos, avisos, FPS
    hurt.js            el daño y el susto: quejido, borde rojo que late, corazón, respiración
  fx/particles.js      polvo que cae, chispas, cristales, humo
  fx/glassghost.js     la niña pegada al cristal martelé de la puerta del baño (y su vaho)
  fx/cornerghost.js    la niña de pie en un rincón (foto recortada en lámina abombada, luz propia)
  fx/reveal.js         marcas reveladas por la luz de la vela
tools/blender/         scripts de Blender que generan los modelos de public/assets/blender
tools/handlab/         taller de manos: las enseña sobre el mando real para ajustar posturas
                       (con el servidor en marcha: http://localhost:5174/tools/handlab/)
tools/spiderlab/       taller de arañas: de cerca, andando, huyendo y en su telaraña
tools/ghostlab/        taller de la niña del cristal: la puerta del baño en el golpe, congelable
                       (http://localhost:5174/tools/ghostlab/)
```

**Para añadir mecánicas**: un objeto nuevo que se usa con la mano es una clase en
`interaction/kinds/` que extiende `Interactable` (`base.js`: `onGrab/onHold/onRelease`, `onUse`
para la pantalla, `update`), con sus `grips` (formas de `interaction/grips.js`, mejor en
`world/grips-data.js`) y `attachMode` (`'hand'` si la mano se queda en él, `'object'` si viene a
la mano). Se crea en su zona de `world/house/` con `addI(...)` (o `grabbable(...)` para lo que
solo se coge). Para llaves, pomos o cualquier pieza que va en un agujero está `Insertable`
(`kinds/insertable.js`: clavada → suelta → metida → girada, con `onFree`, `onSeat` y `onLatch`);
`world/house/bathdoor.js` es el ejemplo completo, con su secuencia de susto. Si el objeto es
necesario para avanzar, añade su id a `TUNING.physics.keyItems` (si se pierde, vuelve).
Una habitación nueva tiene que estar en `rooms` de `world/house/context.js` (si no, lo que cae
en ella salta a otra). Los sucesos se
avisan por el bus (`core/bus.js`: `interact:grab`, `candle:lit`, `bathdoor:burst`…) y los
números van en `tuning.js`.

## Créditos

- Modelos y texturas PBR: [Poly Haven](https://polyhaven.com) (CC0).
- Muñeca, crucificado, Virgen, colcha, paños, mantón, perchero con abrigo (el «hombre» del
  zaguán), ratón, lavabo, retrete y llave inglesa: modelados con Blender para esta demo
  (`tools/blender/`).
- Sonidos: grabaciones de [Freesound](https://freesound.org), casi todas CC0; la lista
  completa, con enlaces, recortes y licencias, está en `public/assets/sounds/CREDITS.md`.
  Con licencia **CC BY 4.0** (recortados para el juego):
  - «Blowing Candle (SoundAction 322)» de alexarje — https://freesound.org/s/863300/
  - «Antique Clock Ticking then Strikes Once» de iainmccurdy — https://freesound.org/s/646411/
  - «Rats Gnawing, Scratching, Squeaking and Scuttling» de iainmccurdy — https://freesound.org/s/640245/
  - «Rat Scurry» de alexyquest42 — https://freesound.org/s/630473/
  - «196kHzSpanner.wav» de digifishmusic — https://freesound.org/s/54362/
  - La voz de la protagonista (quejidos, respiración y gritos): «WIT8 - pain», «WIT4 - distress»,
    «WIT3 - struggle», «WIT2 - breath», «WIT1 - rapid breathing», «WIT6 - scream "Nein"» y
    «WIT7 - scream "Hilfe"», made by Phantastonia (actriz: A. Begau) — https://freesound.org/s/615023/,
    /615021/, /615014/, /615015/, /615017/, /615019/ y /615018/
  - «Bricks Falling 2.wav» de Benboncan — https://freesound.org/s/77086/
  - «20101031.shots.close.wav» de dobroide — https://freesound.org/s/108043/
  - «Child's scream 8» de J.Zazvurek — https://freesound.org/s/166625/
  - «Ceramic scratch» de Mafon2 — https://freesound.org/s/349913/
- Manos: modelo «generic-hand» de [WebXR Input Profiles](https://github.com/immersive-web/webxr-input-profiles)
  (licencia MIT, © 2019 Amazon; `public/assets/hands/LICENSE.md`). El taller de manos usa
  también su modelo del mando Touch Plus.
- Imágenes de época (detalle y enlaces en `public/assets/images/credits.json`):
  - Retratos de estudio y foto de boda: Ajuntament de Girona — CRDI (Public Domain Mark).
  - «Retrato de primera comunión» (ATHA-BAR-NV-017-056 y 058): Lorenzo Elorza, colección
    Baraibar-Elorza, Photo Araba / Archivo del Territorio Histórico de Álava — **CC BY 4.0**.
  - «Almas do Purgatório» (atr. António Joaquim Padrão, c. 1765) y cromolitografías de
    Weiszflog Irmãos (c. 1919): dominio público.
  - Estampa del calendario: Iglesia de Santos Justo y Pastor, Aldeyuso — Fundación Joaquín
    Díaz, **CC BY-SA 3.0**.
  - Estampa del calendario del despacho: «Vista panorámica, Mota del Marqués (Valladolid)» —
    Fundación Joaquín Díaz / Cayetano Enríquez, **CC BY-SA 3.0**.
  - Retrato de Franco del despacho (1950, MUE-120370): Biblioteca Virtual de Defensa, CC0.
  - La casa de enfrente que se ve por el ventanuco: «Casa de Era (Pobladura de Aliste)», de
    Tamorlan, **CC BY 3.0** (modificada: pasada a noche, sin antena ni contador, con luz en el ventanuco).
  - «La Voz de la Verdad» (Lugo, 1926) y pliego de ánimas (Lérida, s. XVIII): dominio público.
- Fuente de la máquina de escribir de la carta: «Courier Prime» (© The Courier Prime Project
  Authors), con licencia SIL Open Font License 1.1 (`public/assets/fonts/courier-prime/`).
- Letra a mano de los papeles del despacho: «La Belle Aurore» (© 2010 Kimberly Geswein), con
  licencia SIL Open Font License 1.1 (`public/assets/fonts/la-belle-aurore/`).
- La carta, el sobre, sus sellos (de correos y de caucho) y el lápiz de la abuela son inventados
  y se pintan por código.
- Todo lo demás (texturas de paredes, arañas, telarañas, efectos y los sonidos que no son
  grabaciones, como la ráfaga que pasa rozando o el corazón) es procedural.

Hay imágenes de reserva en `public/assets/images` (las `*_alt` —la de la comunión se usa en
un susto—, el exvoto y las fotos de la ermita y del cementerio): para colgar otra, edita
`WALL_PRINTS` en `src/world/decor.js`.

## Idiomas

`src/i18n.js` decide el idioma (`?lang`, lo elegido en la pantalla de inicio o el navegador) y da
`t('español', 'English')` para los textos sueltos y `tHint()` para las pistas de interacción
(las etiquetas `label: 'coger la muñeca'` se escriben en español y se traducen al enseñarlas).
La pantalla de inicio se traduce en `src/pagetext.js`. Los documentos que se leen (la carta, la
nota del rosario, el telegrama, el recordatorio…) tienen su versión en inglés en
`src/world/textures/`; los impresos de época y las etiquetas se quedan en español a propósito.

## Licencia

El código y lo hecho para esta demo (scripts de Blender y lo que generan, texturas pintadas por
código) van con licencia **MIT** ([LICENSE](LICENSE); detalle en [NOTICE.md](NOTICE.md)). Lo de terceros conserva su licencia:
sonidos en `public/assets/sounds/CREDITS.md`, imágenes en `public/assets/images/credits.json`,
manos en `public/assets/hands/LICENSE.md`, fuentes con su `OFL.txt` y modelos de Poly Haven (CC0).
El nombre «The Spanish House» y su logo no entran en la licencia.
