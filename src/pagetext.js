// La pantalla de inicio (index.html) está escrita en español; en inglés se cambia aquí al
// arrancar. Los títulos y descripciones para compartir el enlace se quedan como están en el
// HTML (los buscadores y las redes no ejecutan este código).
import { EN, LANG } from './i18n.js';

const EN_TEXT = {
  sub: 'Valdeperal · All Souls\' Night, 2 November 1974',
  intro: 'An atmospheric horror demo. Wear headphones and take it slowly.',
  status: 'Opening the house…',
  'btn-vr': 'Enter VR',
  'about-h': "What it's about",
  'about-p1': "Valdeperal, a village in Zamora, Spain. It is 2 November 1974, All Souls' Night, and Grandmother's wake has just been held in this house.",
  'about-p2': 'Every year, on this night, she prayed for someone behind the door at the end of the corridor. This year, no one is praying. You go in alone, a candle in your hand… and the house is not as empty as it seems.',
  'how-h': 'How to play',
  'feat-h': "What's inside",
};
const EN_HTML = {
  'help-quest': '<b>Quest 3</b> · left stick: walk · right stick: turn · trigger/grip: grab, pull, open · A or click the right stick: crouch · X: blow out the candle · wick into a flame: light it',
  'help-candle': 'If your candle goes out, dip the wick into another flame for a moment (or find some matches).',
  'how-steps': '<li>On your <b>Meta Quest 3</b>, open the browser and go to <b>joseaveleira.es/spanish-house</b>.</li>'
    + '<li>Press <b>Enter VR</b>. There is nothing to install.</li>'
    + '<li>Put on headphones and find a clear space: you can play standing or seated, and you walk with the stick.</li>',
  'feat-list': '<li><b>Your real hands:</b> pick things up, open drawers, pull light cords and turn doorknobs with your fingers.</li>'
    + '<li><b>A candle as your only light:</b> it leans as you walk, goes out if you shake it, and relights when you dip the wick into another flame.</li>'
    + "<li><b>A Spanish village house from 1974:</b> the oil lamp for the souls, the Sacred Heart, the grandparents' portraits, Grandmother's <i>detente</i>…</li>"
    + '<li><b>Scares built for VR</b> and puzzles you solve with your hands, with no signs or arrows.</li>'
    + '<li><b>Free</b>, in the browser, in English and Spanish.</li>',
};
const EN_CREDITS = `
  <summary>Credits</summary>
  <div>Models and textures: Poly Haven (CC0). Doll, religious images, fabrics, coat stand with coat, mouse, washbasin, toilet, wrench, hunting trophies and study figures: modelled in Blender for this demo.</div>
  <div>Sounds: Freesound recordings, almost all CC0 (full list in assets/sounds/CREDITS.md). Licensed CC BY 4.0 (trimmed): “Blowing Candle (SoundAction 322)” by alexarje; “Antique Clock Ticking then Strikes Once” and “Rats Gnawing, Scratching, Squeaking and Scuttling” by iainmccurdy; “Rat Scurry” by alexyquest42; “196kHzSpanner.wav” by digifishmusic; the protagonist’s voice (“WIT8 - pain”, “WIT4 - distress”, “WIT3 - struggle”, “WIT2 - breath”, “WIT1 - rapid breathing”, “WIT6 - scream "Nein"” and “WIT7 - scream "Hilfe"”), made by Phantastonia (actress: A. Begau); “Child's scream 8” by J.Zazvurek; “Ceramic scratch” by Mafon2; “Bricks Falling 2.wav” by Benboncan; “20101031.shots.close.wav” by dobroide.</div>
  <div>Hands: “generic-hand” from WebXR Input Profiles (MIT licence, © 2019 Amazon).</div>
  <div>Letter typeface: “Courier Prime” (© The Courier Prime Project Authors), SIL Open Font License 1.1. Handwriting in the study: “La Belle Aurore” (© 2010 Kimberly Geswein), SIL Open Font License 1.1.</div>
  <div>Studio portraits and wedding photo: Fotografia Unal and Col·lecció Abans, Ajuntament de Girona — CRDI (public domain).</div>
  <div>“First communion portrait” (ATHA-BAR-NV-017-056 and 058): Lorenzo Elorza, Baraibar-Elorza collection, Photo Araba / Archivo del Territorio Histórico de Álava — CC BY 4.0.</div>
  <div>“Almas do Purgatório”, attributed to António Joaquim Padrão (c. 1765), public domain. Chromolithographs by Weiszflog Irmãos (c. 1919), public domain.</div>
  <div>Calendar print: Church of Santos Justo y Pastor, Aldeyuso — Fundación Joaquín Díaz, CC BY-SA 3.0. Study calendar print: “Vista panorámica, Mota del Marqués (Valladolid)” — Fundación Joaquín Díaz / Cayetano Enríquez, CC BY-SA 3.0.</div>
  <div>Portrait of Franco (1950, MUE-120370): Biblioteca Virtual de Defensa, CC0. The house across the street: “Casa de Era (Pobladura de Aliste)” by Tamorlan, CC BY 3.0 (modified: at night).</div>
  <div>“La Voz de la Verdad” (Lugo, 1926) and the broadsheet “Lamentos de las benditas almas del Purgatorio” (Lleida, 18th c., BnF Gallica): public domain.</div>`;

export function translatePage() {
  document.documentElement.lang = LANG;
  if (!EN) return;
  document.title = 'The Spanish House · VR demo';
  for (const [id, text] of Object.entries(EN_TEXT)) { const el = document.getElementById(id); if (el) el.textContent = text; }
  for (const [id, html] of Object.entries(EN_HTML)) { const el = document.getElementById(id); if (el) el.innerHTML = html; }
  const cr = document.getElementById('credits');
  if (cr) cr.innerHTML = EN_CREDITS;
  // el tráiler en inglés (la pared, los rótulos)
  const tr = document.getElementById('trailer');
  if (tr) tr.src = tr.src.replace('trailer-es.mp4', 'trailer-en.mp4');
}
