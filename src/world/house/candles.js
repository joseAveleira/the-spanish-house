// Las llamas de la casa que encienden (o enciende) tu vela: la de la mesilla (que alguien
// apaga), la lamparilla de ánimas (siempre encendida) y las dos velas de la cómoda. Las del
// dormitorio (la de la mesilla y las de la cómoda) también las encienden y apagan los guiones
// (rosary.js): roomFlames.
import { TUNING } from '../../tuning.js';

export function makeFlameSources(H, { candleFlame, lampFlameFx, commodeCandles }) {
  const { audio, bus, fxRef } = H;
  // fuentes de llama: con ellas reenciendes tu vela (o enciendes las de la cómoda)
  const lightCommodeCandle = (c) => {
    if (c.lit) return;
    c.lit = true;
    c.flame.visible = true;
    audio?.sfx?.flameWhoosh?.(c.pos);
    bus?.emit('candle:lit', { who: 'commode', reason: 'commode', position: c.pos });
  };
  // (sound: false = sin el soplido de siempre; lo pone quien la apaga)
  const putOutCommodeCandle = (c, { sound = true } = {}) => {
    if (!c.lit) return;
    c.lit = false;
    c.flame.visible = false;
    if (sound) audio?.blowOut?.(c.pos.clone(), TUNING.sound.ghostBlowGain, 'ambient');
    fxRef.fx?.smoke?.({ position: c.pos.clone(), count: 8 });
    bus?.emit('candle:out', { who: 'commode', reason: 'blown', position: c.pos });
  };
  const night = { lit: true };
  const setNightCandle = (lit, { sound = true } = {}) => {
    if (night.lit === lit) return;
    night.lit = lit;
    candleFlame.visible = lit;
    if (lit) audio?.sfx?.flameWhoosh?.(candleFlame.group.position);
    else {
      if (sound) audio?.blowOut?.(candleFlame.group.position.clone(), TUNING.sound.ghostBlowGain, 'ambient'); // como si alguien la soplara
      fxRef.fx?.smoke?.({ position: candleFlame.group.position.clone() });
    }
    bus?.emit(lit ? 'candle:lit' : 'candle:out', { who: 'nightstand', reason: 'nightstand', position: candleFlame.group.position });
  };
  const flameSources = [
    { id: 'nightstand', pos: candleFlame.group.position, isLit: () => night.lit, ignite: () => setNightCandle(true) },
    { id: 'lamparilla', pos: lampFlameFx.group.position, isLit: () => true },
    ...commodeCandles.map((c, i) => ({ id: 'commode-' + i, pos: c.pos, isLit: () => c.lit, ignite: () => lightCommodeCandle(c) })),
  ];
  // las velas del dormitorio, para los guiones: light() / out({ sound })
  const roomFlames = [
    { id: 'nightstand', pos: candleFlame.group.position, isLit: () => night.lit, light: () => setNightCandle(true), out: (o) => setNightCandle(false, o) },
    ...commodeCandles.map((c, i) => ({ id: 'commode-' + i, pos: c.pos, isLit: () => c.lit, light: () => lightCommodeCandle(c), out: (o) => putOutCommodeCandle(c, o) })),
  ];

  return { flameSources, roomFlames, night, setNightCandle };
}
