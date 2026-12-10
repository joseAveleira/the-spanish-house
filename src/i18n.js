// Idioma del juego: español o inglés.
// Se elige así: ?lang=es|en en la dirección → lo último elegido en la pantalla de inicio
// (localStorage) → el idioma del navegador (español si empieza por «es»; si no, inglés).
// Los textos van en pares junto a donde se usan: t('Español', 'English').
// Las texturas con letra (la carta, los papeles, las marcas) se pintan al cargar, así que
// cambiar de idioma recarga la página (setLang).
const KEY = 'tsh-lang';
const OK = (l) => l === 'es' || l === 'en';

function pick() {
  const q = new URLSearchParams(location.search).get('lang');
  if (OK(q)) return q;
  try { const s = localStorage.getItem(KEY); if (OK(s)) return s; } catch { /* sin almacenamiento */ }
  const nav = (navigator.languages?.[0] || navigator.language || '').toLowerCase();
  return nav.startsWith('es') ? 'es' : 'en';
}

export const LANG = pick();
export const EN = LANG === 'en';
/** El texto en el idioma del juego. */
export const t = (es, en) => (EN ? en : es);

// Las etiquetas de lo que se usa (label: 'coger la muñeca'…) y las pistas de la pantalla se
// escriben en español por todo el código; aquí se traducen al enseñarlas (main.js → showHint).
const LABELS = {
  'usar': 'use', 'coger': 'pick up', 'tirar del cordón': 'pull the cord', 'abrir el cajón': 'open the drawer',
  'mecer la silla': 'rock the chair', 'coger el pomo': 'take the doorknob', 'poner el pomo': 'fit the doorknob',
  'probar la puerta': 'try the door', 'girar el pomo': 'turn the doorknob', 'abrir la puerta': 'open the door',
  'mover la puerta': 'move the door', 'abrir el portón': 'open the front door', 'mover la contraventana': 'move the shutter',
  'coger el jabón': 'pick up the soap', 'coger la llave inglesa': 'pick up the wrench', 'coger la muñeca': 'pick up the doll',
  'coger el rosario': 'take the rosary', 'coger las cerillas': 'pick up the matches', 'coger el despertador': 'pick up the alarm clock',
  'coger las gafas': 'pick up the glasses', 'abrir el armario': 'open the wardrobe', 'coger la foto': 'pick up the photo',
  'coger el quinqué': 'pick up the oil lamp', 'coger el recordatorio': 'pick up the memorial card', 'coger la jarra': 'pick up the jug',
  'coger el orinal': 'pick up the chamber pot', 'coger la carta': 'pick up the letter', 'coger el sobre': 'pick up the envelope',
  'llamar': 'knock', 'coger la escopeta': 'take the shotgun', 'coger el barrote': 'take the iron bar',
  'coger la libreta': 'pick up the notebook', 'coger el telegrama': 'pick up the telegram', 'coger el papel': 'pick up the paper',
  'coger la hoja': 'pick up the sheet', 'coger la cuenta': 'pick up the bill', 'coger la cartulina': 'pick up the card',
  'coger la llave': 'take the key', 'meter la llave': 'insert the key', 'coger la nota': 'pick up the note',
  'coger la canana': 'take the cartridge belt', 'coger el vaso': 'pick up the glass', 'coger el frasco': 'pick up the bottle',
  'coger la brocha': 'pick up the shaving brush', 'coger el jabón de afeitar': 'pick up the shaving soap',
  'coger la maquinilla': 'pick up the razor', 'coger las cuchillas': 'pick up the razor blades', 'coger el peine': 'pick up the comb',
  'encajarlo': 'fit it', 'soltar': 'drop', 'soltarla': 'drop it', 'golpear': 'strike', 'apoyar': 'rest it',
  'acercar la mano': 'reach out', 'disparar': 'fire', 'dejarlo junto a la Virgen': 'leave it by the Virgin',
  'soltar (boca abajo)': 'drop (face down)', 'darle la vuelta': 'turn her over', 'ponerla boca abajo': 'turn her face down',
};
const KEYS = { 'clic': 'click', 'clic dcho.': 'right-click' };
/** Una etiqueta de interacción en el idioma del juego. */
export const tLabel = (s) => (EN ? LABELS[s] ?? s : s);
/** Una pista de pantalla («E: coger la muñeca · R: …») en el idioma del juego. */
export function tHint(s) {
  if (!EN || !s) return s;
  return s.split(' · ').map((part) => {
    const m = part.match(/^([^:]+):\s(.*)$/);
    return m ? `${KEYS[m[1]] ?? m[1]}: ${tLabel(m[2])}` : tLabel(part);
  }).join(' · ');
}

/** Cambia de idioma (recarga: hay texturas con texto pintadas al cargar). */
export function setLang(lang) {
  if (!OK(lang) || lang === LANG) return;
  try { localStorage.setItem(KEY, lang); } catch { /* sin almacenamiento */ }
  const u = new URL(location.href);
  if (u.searchParams.has('lang')) u.searchParams.set('lang', lang); // (la dirección manda sobre lo guardado)
  location.replace(u.toString());
}
