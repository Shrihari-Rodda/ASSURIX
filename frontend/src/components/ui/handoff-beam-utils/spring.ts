export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
}

export interface SpringState {
  x: number;
  v: number;
}

export function stepSpring(s: SpringState, target: number, cfg: SpringConfig, dt: number): void {
  const force = -cfg.stiffness * (s.x - target) - cfg.damping * s.v;
  const accel = force / (cfg.mass || 1);
  s.v += accel * dt;
  s.x += s.v * dt;
}
