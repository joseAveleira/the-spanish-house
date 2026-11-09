// Estilo de imagen (gradación de color). No añade pasadas de render: va dentro del
// propio shader de cada material, en el paso de tone mapping, así que en las Quest
// cuesta lo mismo que el de siempre.
//
//   'aces' — el de siempre: ACES fílmico, cálido y saturado (las velas tiran a naranja)
//   'mate' — más fotográfico: el ojo se acostumbra a la luz de vela y ya no la ve tan
//            naranja (balance de blancos), AgX en vez de ACES (las luces fuertes se
//            desaturan como en una película en vez de quemarse en amarillo) y algo
//            menos de saturación. Los negros siguen negros.
import * as THREE from 'three';

export function applyLook(renderer, look, P) {
  if (look !== 'mate') {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    return 'aces';
  }
  const v = (x) => x.toFixed(4);
  const wb = P.whiteBalance; // multiplicador lineal por canal antes de comprimir
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
	color *= vec3( ${v(wb[0])}, ${v(wb[1])}, ${v(wb[2])} ) * ${v(P.gain)};
	color = AgXToneMapping( color );
	float lum = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	color = mix( vec3( lum ), color, ${v(P.saturation)} );
	return max( color, 0.0 );
}`,
  );
  renderer.toneMapping = THREE.CustomToneMapping;
  return 'mate';
}
