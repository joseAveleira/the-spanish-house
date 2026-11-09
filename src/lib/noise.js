// Aleatoriedad con semilla y ruido sencillo (para texturas y parpadeos).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ruido de valor 2D. `period` permite que sea repetible (texturas que enlosan).
export function valueNoise2D(seed, period = 256) {
  const rnd = mulberry32(seed);
  const N = 256;
  const vals = new Float32Array(N * N);
  for (let i = 0; i < vals.length; i++) vals[i] = rnd();
  const P = Math.max(1, Math.min(period, N));
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % P) + P) % P, y0 = ((yi % P) + P) % P;
    const x1 = (x0 + 1) % P, y1 = (y0 + 1) % P;
    const a = vals[y0 * N + x0], b = vals[y0 * N + x1];
    const c = vals[y1 * N + x0], d = vals[y1 * N + x1];
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

export function fbm(noise, x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
  let amp = 0.5, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * f, y * f);
    norm += amp;
    amp *= gain;
    f *= lacunarity;
  }
  return sum / norm;
}

// Ruido 1D suave en [0,1], para parpadeos de luces y llamas.
export function noise1D(seed) {
  const rnd = mulberry32(seed);
  const N = 1024;
  const v = new Float32Array(N);
  for (let i = 0; i < N; i++) v[i] = rnd();
  return (t) => {
    const i = Math.floor(t);
    const f = t - i;
    const a = v[((i % N) + N) % N];
    const b = v[(((i + 1) % N) + N) % N];
    const u = f * f * (3 - 2 * f);
    return a + (b - a) * u;
  };
}
