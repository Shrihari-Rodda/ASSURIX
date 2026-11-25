export function valueNoise1D(seed: number): (x: number) => number {
  const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    const a = hash(i);
    const b = hash(i + 1);
    return a + (b - a) * u;
  };
}
