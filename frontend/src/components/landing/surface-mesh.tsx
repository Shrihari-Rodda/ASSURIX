/**
 * Hero backdrop: a living attack-surface mesh. Nodes drift, a scan sweep
 * lights them cyan, pulses travel the edges, and the odd node flares rose
 * as a "finding". Pointer proximity brightens the graph. Pauses off-screen
 * and renders a single static frame under prefers-reduced-motion.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

interface MeshNode { x: number; y: number; vx: number; vy: number; r: number; heat: number; flare: number }
interface Pulse { a: number; b: number; t: number; speed: number }

export function SurfaceMesh({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mouse = { x: -9999, y: -9999 };
    let w = 0, h = 0, raf = 0, visible = true, sweep = 0, last = performance.now();
    let nodes: MeshNode[] = [];
    let pulses: Pulse[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = rect.width; h = rect.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.round(Math.min(120, Math.max(34, (w * h) / 15000)));
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.22, vy: (Math.random() - 0.5) * 0.22,
        r: Math.random() * 1.5 + 0.8, heat: 0, flare: 0,
      }));
      pulses = [];
      sweep = -w * 0.2;
    };

    const draw = (dt: number, animated: boolean) => {
      ctx.clearRect(0, 0, w, h);
      if (animated) {
        sweep += dt * 0.09;
        if (sweep > w * 1.2) sweep = -w * 0.2;
        if (Math.random() < 0.004 * dt * 0.06 * 16) nodes[Math.floor(Math.random() * nodes.length)].flare = 1;
        if (pulses.length < 9 && Math.random() < 0.05) {
          const a = Math.floor(Math.random() * nodes.length);
          let best = -1, bestD = 170 * 170;
          for (let j = 0; j < nodes.length; j++) {
            if (j === a) continue;
            const d = (nodes[a].x - nodes[j].x) ** 2 + (nodes[a].y - nodes[j].y) ** 2;
            if (d < bestD && Math.random() < 0.4) { best = j; bestD = d; }
          }
          if (best >= 0) pulses.push({ a, b: best, t: 0, speed: 0.0009 + Math.random() * 0.0012 });
        }
        for (const n of nodes) {
          n.x += n.vx * dt * 0.06; n.y += n.vy * dt * 0.06;
          if (n.x < -10) n.x = w + 10; if (n.x > w + 10) n.x = -10;
          if (n.y < -10) n.y = h + 10; if (n.y > h + 10) n.y = -10;
          const nearSweep = Math.abs(n.x - sweep) < 90 ? 1 - Math.abs(n.x - sweep) / 90 : 0;
          n.heat = Math.max(nearSweep, n.heat * 0.94);
          n.flare = Math.max(0, n.flare - dt * 0.0006);
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
          if (d2 > 160 * 160) continue;
          const closeness = 1 - Math.sqrt(d2) / 160;
          const mx = (a.x + b.x) / 2 - mouse.x, my = (a.y + b.y) / 2 - mouse.y;
          const m = Math.max(0, 1 - Math.sqrt(mx * mx + my * my) / 220);
          const hot = Math.max(a.heat, b.heat);
          ctx.strokeStyle = hot > 0.05
            ? `rgba(56,214,255,${0.08 + closeness * 0.25 * hot + m * 0.25})`
            : `rgba(150,160,255,${0.05 + closeness * 0.13 + m * 0.3})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }

      for (const n of nodes) {
        const m = Math.max(0, 1 - Math.hypot(n.x - mouse.x, n.y - mouse.y) / 160);
        if (n.flare > 0.02) {
          ctx.strokeStyle = `rgba(255,92,122,${n.flare * 0.7})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(n.x, n.y, 4 + (1 - n.flare) * 34, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = `rgba(255,92,122,${0.4 + n.flare * 0.6})`;
        } else if (n.heat > 0.05 || m > 0.05) {
          ctx.fillStyle = `rgba(56,214,255,${0.45 + Math.max(n.heat, m) * 0.55})`;
        } else {
          ctx.fillStyle = "rgba(190,196,255,0.45)";
        }
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r + (n.flare > 0.02 ? 1.4 : 0) + m * 1.6, 0, Math.PI * 2); ctx.fill();
      }

      pulses = pulses.filter((p) => p.t < 1);
      for (const p of pulses) {
        if (animated) p.t += dt * p.speed;
        const a = nodes[p.a], b = nodes[p.b];
        const x = a.x + (b.x - a.x) * p.t, y = a.y + (b.y - a.y) * p.t;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 12);
        g.addColorStop(0, "rgba(124,92,255,0.95)"); g.addColorStop(1, "rgba(124,92,255,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
        if (p.t > 0.98) b.heat = 1;
      }
    };

    const loop = (now: number) => {
      const dt = Math.min(48, now - last); last = now;
      if (visible) draw(dt, true);
      raf = requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left; mouse.y = e.clientY - rect.top;
    };
    const onLeave = () => { mouse.x = -9999; mouse.y = -9999; };

    resize();
    const ro = new ResizeObserver(resize); ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }); io.observe(canvas);

    if (reduced) {
      draw(16, false);
    } else {
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerleave", onLeave);
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerleave", onLeave);
    };
  }, [reduced]);

  return <canvas ref={ref} className={className} aria-hidden />;
}
