import { forwardRef, useImperativeHandle, useRef } from "react";
import {
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Cpu,
  Database,
  Globe,
  Key,
  Layers,
  Lock,
  Server,
  Settings,
  Shield,
  Terminal,
  User,
  Zap,
} from "lucide-react";
import {
  HERO_COPY,
  HERO_PHASES,
  TILE_ICONS,
  TOTAL_HERO_SECONDS,
  type TileIconKey,
} from "./hero.config";

const ICON_MAP: Record<TileIconKey, typeof Shield> = {
  shield: Shield,
  cloud: Cloud,
  key: Key,
  settings: Settings,
  cpu: Cpu,
  lock: Lock,
  zap: Zap,
  database: Database,
  terminal: Terminal,
  globe: Globe,
  server: Server,
  layers: Layers,
};

const BOKEH_ORBS = [
  { id: 0, left: "50%", top: "24%", size: 120, blur: 18, opacity: 0.42, blue: true },
  { id: 1, left: "24%", top: "36%", size: 68, blur: 12, opacity: 0.28, blue: false },
  { id: 2, left: "74%", top: "30%", size: 84, blur: 16, opacity: 0.25, blue: true },
  { id: 3, left: "36%", top: "62%", size: 46, blur: 10, opacity: 0.22, blue: false },
  { id: 4, left: "66%", top: "66%", size: 54, blur: 14, opacity: 0.24, blue: true },
  { id: 5, left: "16%", top: "20%", size: 36, blur: 9, opacity: 0.18, blue: false },
];

const TILE_LAYOUTS = [
  { x: -34, y: -22, size: 86, delay: 0.0 },
  { x: 32, y: -26, size: 96, delay: 0.08 },
  { x: -42, y: 14, size: 74, delay: 0.14 },
  { x: 38, y: 18, size: 108, delay: 0.2 },
  { x: -18, y: -34, size: 68, delay: 0.26 },
  { x: 18, y: 30, size: 82, delay: 0.32 },
  { x: -28, y: 26, size: 92, delay: 0.38 },
  { x: 26, y: -12, size: 76, delay: 0.44 },
  { x: -8, y: 22, size: 64, delay: 0.5 },
  { x: 44, y: -4, size: 88, delay: 0.56 },
  { x: -46, y: -6, size: 78, delay: 0.62 },
  { x: 8, y: -28, size: 70, delay: 0.68 },
];

export interface HeroChipsHandle {
  update: (progress: number, isMobile: boolean) => void;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function invLerp(a: number, b: number, v: number): number {
  return clamp01((v - a) / (b - a));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function power2InOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function sineInOut(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

export const HeroChips = forwardRef<HeroChipsHandle, { isMobile?: boolean }>(function HeroChips(
  { isMobile = false },
  ref,
) {
  const bokehGroupRef = useRef<HTMLDivElement>(null);
  const ghostChipRef = useRef<HTMLDivElement>(null);
  const phaseAChipRef = useRef<HTMLDivElement>(null);
  const promptGlowRef = useRef<HTMLDivElement>(null);
  const promptCardRef = useRef<HTMLDivElement>(null);
  const typedTextRef = useRef<HTMLSpanElement>(null);
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Phase C refs
  const sphereHazeRef = useRef<HTMLDivElement>(null);
  const ringsWrapRef = useRef<SVGSVGElement>(null);
  const ring1Ref = useRef<SVGEllipseElement>(null);
  const ring2Ref = useRef<SVGEllipseElement>(null);
  const ring3Ref = useRef<SVGEllipseElement>(null);
  const comet1Ref = useRef<SVGCircleElement>(null);
  const comet2Ref = useRef<SVGCircleElement>(null);
  const comet3Ref = useRef<SVGCircleElement>(null);
  const chipC1Ref = useRef<HTMLDivElement>(null);
  const chipC2Ref = useRef<HTMLDivElement>(null);

  // Phase D refs
  const orbDRef = useRef<HTMLDivElement>(null);
  const chipD1Ref = useRef<HTMLDivElement>(null);
  const chipD2Ref = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    update(p: number, mobile: boolean) {
      const blurCap = mobile ? 4 : 16;
      const cardScaleFactor = mobile ? 0.8 : 1;

      const aStart = HERO_PHASES.A.start;
      const aEnd = HERO_PHASES.A.end;
      const aMid = (aStart + aEnd) * 0.5;

      const bStart = HERO_PHASES.B.start;
      const bEnd = HERO_PHASES.B.end;

      const cStart = HERO_PHASES.C.start;
      const cEnd = HERO_PHASES.C.end;

      const dStart = HERO_PHASES.D.start;
      const dEnd = HERO_PHASES.D.end;

      // Background bokeh: scales & drifts in Phase A, fades back in at end of Phase D for seamless loop
      if (bokehGroupRef.current) {
        if (p <= aEnd + 0.03) {
          const tA = sineInOut(invLerp(aStart, aEnd, p));
          const bokehScale = lerp(1.0, 1.35, tA);
          const bokehOpacity = lerp(1, 0.12, invLerp(aMid + 0.04, aEnd + 0.03, p));
          bokehGroupRef.current.style.transform = `translate3d(0, 0, 0) scale(${bokehScale})`;
          bokehGroupRef.current.style.opacity = String(bokehOpacity);
        } else if (p >= 0.90) {
          const tLoopIn = sineInOut(invLerp(0.90, 1.0, p));
          bokehGroupRef.current.style.transform = `translate3d(0, 0, 0) scale(${lerp(0.92, 1.0, tLoopIn)})`;
          bokehGroupRef.current.style.opacity = String(tLoopIn);
        } else {
          bokehGroupRef.current.style.opacity = "0";
        }
      }

      // Phase A start ghost chip: "Containing threat..." fading out 0.00 -> 0.055
      if (ghostChipRef.current) {
        if (p <= 0.06) {
          const tOut = power2InOut(invLerp(0.0, 0.055, p));
          const op = lerp(0.55, 0, tOut);
          const bl = Math.min(blurCap, lerp(3, 10, tOut));
          const sc = lerp(0.86, 1.05, tOut) * cardScaleFactor;
          ghostChipRef.current.style.opacity = String(op);
          ghostChipRef.current.style.filter = `blur(${bl}px)`;
          ghostChipRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${sc})`;
        } else {
          ghostChipRef.current.style.opacity = "0";
        }
      }

      // Phase A: "Root cause remediated" (0 -> 5s)
      if (phaseAChipRef.current) {
        if (p <= aEnd + 0.01) {
          const firstHalf = p <= aMid;
          const t1 = power2InOut(invLerp(aStart, aMid, p));
          const t2 = power2InOut(invLerp(aMid, aEnd, p));

          const scale =
            (firstHalf ? lerp(0.35, 1.0, t1) : lerp(1.0, 1.85, t2)) *
            cardScaleFactor;
          const opacity = firstHalf ? lerp(0.3, 1.0, t1) : lerp(1.0, 0.0, t2);
          const blur = Math.min(
            blurCap,
            firstHalf ? lerp(6, 0, t1) : lerp(0, 14, t2),
          );
          const rotZ = firstHalf ? lerp(-3, 0, t1) : lerp(0, 4, t2);
          const tx = firstHalf ? 0 : lerp(0, -64, sineInOut(invLerp(aMid, aEnd, p)));
          const ty = firstHalf ? 0 : lerp(0, 44, sineInOut(invLerp(aMid, aEnd, p)));

          phaseAChipRef.current.style.opacity = String(opacity);
          phaseAChipRef.current.style.filter = `blur(${blur}px)`;
          phaseAChipRef.current.style.transform = `translate3d(calc(-50% + ${tx}px), calc(-50% + ${ty}px), 0) perspective(1200px) rotateX(8deg) rotateZ(${rotZ}deg) scale(${scale})`;
        } else {
          phaseAChipRef.current.style.opacity = "0";
        }
      }

      // Phase B: Prompt-input card (5s -> 10s)
      if (promptCardRef.current && promptGlowRef.current) {
        if (p >= bStart - 0.02 && p <= bEnd + 0.01) {
          const tIn = power2InOut(invLerp(bStart - 0.01, bStart + 0.06, p));
          const tGrow = sineInOut(invLerp(bStart, bEnd, p));
          const tOut = power2InOut(invLerp(bEnd - 0.06, bEnd, p));

          const scale = lerp(0.4, 1.38, tGrow) * cardScaleFactor;
          const opacity = p < bEnd - 0.06 ? tIn : lerp(1.0, 0.0, tOut);
          const blur = Math.min(
            blurCap,
            p < bStart + 0.06 ? lerp(8, 0, tIn) : p > bEnd - 0.06 ? lerp(0, 15, tOut) : 0,
          );

          promptCardRef.current.style.opacity = String(opacity);
          promptCardRef.current.style.filter = `blur(${blur}px)`;
          promptCardRef.current.style.transform = `translate3d(-50%, -50%, 0) perspective(1200px) rotateX(6deg) rotateZ(-2deg) scale(${scale})`;

          promptGlowRef.current.style.opacity = String(opacity * 0.9);
          promptGlowRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${lerp(0.7, 1.35, tGrow)})`;

          if (typedTextRef.current) {
            // Steady ~45ms per character real-time typing synced with Phase B
            const elapsedInB = (p - bStart) * TOTAL_HERO_SECONDS;
            const chars = Math.min(
              HERO_COPY.promptText.length,
              Math.max(0, Math.floor((elapsedInB - 0.35) / 0.045)),
            );
            typedTextRef.current.textContent = HERO_COPY.promptText.slice(0, chars);
          }
        } else {
          promptCardRef.current.style.opacity = "0";
          promptGlowRef.current.style.opacity = "0";
        }
      }

      // Phase B->C: Floating generic app tiles flying past camera
      TILE_LAYOUTS.forEach((tile, idx) => {
        const el = tileRefs.current[idx];
        if (!el) return;
        const start = bEnd - 0.11 + tile.delay * 0.09;
        const end = start + 0.09;
        if (p >= start && p <= end) {
          const t = invLerp(start, end, p);
          const fly = Math.pow(t, 1.4);
          const xVw = tile.x * lerp(0.45, 2.1, fly);
          const yVh = tile.y * lerp(0.45, 2.1, fly);
          const scale = lerp(0.28, 1.85, fly) * cardScaleFactor;
          const op = t < 0.25 ? invLerp(0, 0.25, t) : lerp(1, 0, invLerp(0.65, 1, t));
          const bl = Math.min(blurCap, t < 0.3 ? lerp(4, 0, t / 0.3) : lerp(0, 10, invLerp(0.6, 1, t)));
          el.style.opacity = String(op);
          el.style.filter = `blur(${bl}px)`;
          el.style.transform = `translate3d(calc(-50% + ${xVw}vw), calc(-50% + ${yVh}vh), 0) scale(${scale})`;
        } else {
          el.style.opacity = "0";
        }
      });

      // Phase C: Dark-navy haze + orbit rings + comet dots (10s -> 15.5s)
      if (sphereHazeRef.current) {
        const hazeIn = power2InOut(invLerp(cStart + 0.03, cStart + 0.09, p));
        const hazeOut = 1 - power2InOut(invLerp(cEnd - 0.06, cEnd, p));
        sphereHazeRef.current.style.opacity = String(hazeIn * hazeOut);
      }

      if (ringsWrapRef.current) {
        const ringsIn = power2InOut(invLerp(cStart + 0.05, cStart + 0.09, p));
        const ringsOut = 1 - power2InOut(invLerp(cEnd - 0.06, cEnd - 0.01, p));
        ringsWrapRef.current.style.opacity = String(ringsIn * ringsOut);

        const drawProg = power2InOut(invLerp(cStart + 0.05, cStart + 0.14, p));
        const dashLen = 1400;
        const setRing = (el: SVGEllipseElement | null, offsetFactor: number) => {
          if (!el) return;
          const local = clamp01(drawProg * 1.2 - offsetFactor);
          el.style.strokeDashoffset = String(dashLen * (1 - local));
        };
        setRing(ring1Ref.current, 0.0);
        setRing(ring2Ref.current, 0.12);
        setRing(ring3Ref.current, 0.22);

        const moveComet = (
          el: SVGCircleElement | null,
          rx: number,
          ry: number,
          phase: number,
          tiltRad: number,
        ) => {
          if (!el) return;
          const angle = p * Math.PI * 6.5 + phase;
          const lx = Math.cos(angle) * rx;
          const ly = Math.sin(angle) * ry;
          const cx = 300 + lx * Math.cos(tiltRad) - ly * Math.sin(tiltRad);
          const cy = 220 + lx * Math.sin(tiltRad) + ly * Math.cos(tiltRad);
          el.setAttribute("cx", cx.toFixed(1));
          el.setAttribute("cy", cy.toFixed(1));
          el.style.opacity = String(drawProg > 0.2 ? ringsOut : 0);
        };
        moveComet(comet1Ref.current, 210, 74, 0.4, -0.45);
        moveComet(comet2Ref.current, 230, 82, 2.5, 0.42);
        moveComet(comet3Ref.current, 185, 62, 4.1, 0.08);
      }

      // Phase C Chip 1: "Gathering context..."
      if (chipC1Ref.current) {
        if (p >= cStart + 0.06 && p <= cEnd) {
          const tIn = power2InOut(invLerp(cStart + 0.07, cStart + 0.11, p));
          const tOut = power2InOut(invLerp(cEnd - 0.06, cEnd - 0.01, p));
          const op = p < cEnd - 0.06 ? tIn : lerp(1, 0, tOut);
          const bl = Math.min(blurCap, p < cStart + 0.11 ? lerp(6, 0, tIn) : lerp(0, 10, tOut));
          const sc = (p < cStart + 0.11 ? lerp(0.88, 1, tIn) : lerp(1, 1.08, tOut)) * cardScaleFactor;
          chipC1Ref.current.style.opacity = String(op);
          chipC1Ref.current.style.filter = `blur(${bl}px)`;
          chipC1Ref.current.style.transform = `translate3d(-50%, -50%, 0) scale(${sc})`;
        } else {
          chipC1Ref.current.style.opacity = "0";
        }
      }

      // Phase C Chip 2: "Assembling evidence..."
      if (chipC2Ref.current) {
        if (p >= cStart + 0.11 && p <= cEnd + 0.01) {
          const tIn = power2InOut(invLerp(cStart + 0.12, cStart + 0.16, p));
          const tOut = power2InOut(invLerp(cEnd - 0.05, cEnd, p));
          const op = p < cEnd - 0.05 ? tIn : lerp(1, 0, tOut);
          const bl = Math.min(blurCap, p < cStart + 0.16 ? lerp(6, 0, tIn) : lerp(0, 10, tOut));
          const sc = (p < cStart + 0.16 ? lerp(0.88, 1, tIn) : lerp(1, 1.08, tOut)) * cardScaleFactor;
          chipC2Ref.current.style.opacity = String(op);
          chipC2Ref.current.style.filter = `blur(${bl}px)`;
          chipC2Ref.current.style.transform = `translate3d(-50%, -50%, 0) scale(${sc})`;
        } else {
          chipC2Ref.current.style.opacity = "0";
        }
      }

      // Phase D: Glowing white-blue orb (15.5s -> 20s)
      if (orbDRef.current) {
        if (p >= dStart) {
          const tD = sineInOut(invLerp(dStart, dEnd - 0.04, p));
          const tIn = power2InOut(invLerp(dStart, dStart + 0.04, p));
          const tOut = 1 - power2InOut(invLerp(dEnd - 0.05, dEnd - 0.01, p));
          const leftPct = lerp(42, 50, tD);
          const scale = lerp(0.85, 1.22, tD) * cardScaleFactor;
          orbDRef.current.style.opacity = String(tIn * tOut);
          orbDRef.current.style.left = `${leftPct}%`;
          orbDRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${scale})`;
        } else {
          orbDRef.current.style.opacity = "0";
        }
      }

      // Phase D Chip 1: "Assigning agents..." above orb
      if (chipD1Ref.current) {
        if (p >= dStart + 0.01 && p <= dStart + 0.14) {
          const tIn = power2InOut(invLerp(dStart + 0.02, dStart + 0.07, p));
          const tOut = power2InOut(invLerp(dStart + 0.09, dStart + 0.14, p));
          const op = p < dStart + 0.09 ? tIn : lerp(1, 0, tOut);
          const bl = Math.min(blurCap, p < dStart + 0.07 ? lerp(6, 0, tIn) : lerp(0, 10, tOut));
          const sc = (p < dStart + 0.07 ? lerp(0.85, 1.02, tIn) : lerp(1.02, 1.15, tOut)) * cardScaleFactor;
          chipD1Ref.current.style.opacity = String(op);
          chipD1Ref.current.style.filter = `blur(${bl}px)`;
          chipD1Ref.current.style.transform = `translate3d(-50%, -50%, 0) scale(${sc})`;
        } else {
          chipD1Ref.current.style.opacity = "0";
        }
      }

      // Phase D Chip 2: "Containing threat..." settles into exact Phase A start state (top 48%, op 0.55, blur 3, scale 0.86)
      if (chipD2Ref.current) {
        if (p >= dStart + 0.11) {
          const tIn = power2InOut(invLerp(dStart + 0.12, 1.0, p));
          const op = lerp(0, 0.55, tIn);
          const bl = Math.min(blurCap, lerp(7, 3, tIn));
          const sc = lerp(0.75, 0.86, tIn) * cardScaleFactor;
          const topPct = lerp(53, 48, tIn);
          chipD2Ref.current.style.top = `${topPct}%`;
          chipD2Ref.current.style.opacity = String(op);
          chipD2Ref.current.style.filter = `blur(${bl}px)`;
          chipD2Ref.current.style.transform = `translate3d(-50%, -50%, 0) scale(${sc})`;
        } else {
          chipD2Ref.current.style.opacity = "0";
        }
      }
    },
  }));

  return (
    <div className="pointer-events-none absolute inset-0 z-[2] overflow-hidden">
      {/* Phase A / D loop bokeh */}
      <div ref={bokehGroupRef} className="absolute inset-0 will-change-transform">
        {BOKEH_ORBS.map((orb) => (
          <div
            key={orb.id}
            style={{
              position: "absolute",
              left: orb.left,
              top: orb.top,
              width: orb.size,
              height: orb.size,
              transform: "translate(-50%, -50%)",
              borderRadius: "9999px",
              opacity: orb.opacity,
              filter: `blur(${isMobile ? Math.min(4, orb.blur) : orb.blur}px)`,
              background: orb.blue
                ? "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(74,163,255,0.65) 45%, transparent 75%)"
                : "radial-gradient(circle, rgba(255,255,255,0.8) 0%, rgba(180,215,255,0.25) 55%, transparent 75%)",
            }}
          />
        ))}
      </div>

      {/* Phase A start ghost chip */}
      <div
        ref={ghostChipRef}
        className="hero-glass-chip absolute left-1/2 top-[48%] px-5 py-2.5 text-base font-light text-white/75 opacity-0"
      >
        {HERO_COPY.phaseDChips[1]}
      </div>

      {/* Phase A: Root cause remediated */}
      <div
        ref={phaseAChipRef}
        className="hero-glass-chip absolute left-1/2 top-[44%] flex items-center gap-3 px-6 py-3.5 opacity-0"
      >
        <CheckCircle2 size={22} className="shrink-0 text-white/55" />
        <span className="whitespace-nowrap text-[22px] font-light tracking-tight text-white/85">
          {HERO_COPY.phaseAChip}
        </span>
      </div>

      {/* Phase B radial glow */}
      <div
        ref={promptGlowRef}
        className="absolute left-1/2 top-[44%] h-[520px] w-[960px] opacity-0"
        style={{
          background: "radial-gradient(ellipse at center, rgba(26,58,138,0.42) 0%, transparent 70%)",
          filter: isMobile ? "blur(4px)" : "blur(48px)",
        }}
      />

      {/* Phase B: Prompt-input glass card */}
      <div
        ref={promptCardRef}
        className="hero-prompt-card absolute left-1/2 top-[43%] flex flex-col justify-between opacity-0"
      >
        <div className="text-[clamp(22px,2.2vw,38px)] font-light leading-snug tracking-tight text-white">
          <span ref={typedTextRef} />
          <span className="hero-caret" aria-hidden />
        </div>

        <div className="flex items-center justify-between pt-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/70">
            <User size={16} />
          </div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1 text-sm font-normal text-white/45">
              Build <ChevronDown size={14} />
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/85 text-black">
              <ArrowUp size={16} />
            </div>
          </div>
        </div>
      </div>

      {/* Phase B->C: Floating generic integration tiles */}
      {TILE_LAYOUTS.map((tile, idx) => {
        const iconKey = TILE_ICONS[idx % TILE_ICONS.length];
        const Icon = ICON_MAP[iconKey];
        return (
          <div
            key={idx}
            ref={(el) => {
              tileRefs.current[idx] = el;
            }}
            className="hero-app-tile absolute left-1/2 top-[45%] flex items-center justify-center opacity-0"
            style={{ width: tile.size, height: tile.size }}
          >
            <Icon size={Math.round(tile.size * 0.42)} className="text-white/75" strokeWidth={1.5} />
          </div>
        );
      })}

      {/* Phase C: Soft dark-navy radial haze behind sphere */}
      <div
        ref={sphereHazeRef}
        className="absolute left-1/2 top-[40%] h-[52vh] w-[52vh] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0"
        style={{
          background: "radial-gradient(circle, rgba(11,26,61,0.85) 0%, rgba(47,123,255,0.16) 45%, transparent 72%)",
          filter: isMobile ? "blur(4px)" : "blur(36px)",
        }}
      />

      {/* Phase C: Glowing blue orbit rings + comet dots */}
      <svg
        ref={ringsWrapRef}
        viewBox="0 0 600 440"
        className="absolute left-1/2 top-[40%] h-[54vh] w-[74vh] max-w-[92vw] -translate-x-1/2 -translate-y-1/2 opacity-0"
        style={{ filter: "drop-shadow(0 0 10px #3b82ff)" }}
        aria-hidden
      >
        <ellipse
          ref={ring1Ref}
          cx="300"
          cy="220"
          rx="210"
          ry="74"
          fill="none"
          stroke="#4aa3ff"
          strokeWidth="1.75"
          strokeDasharray="1400"
          strokeDashoffset="1400"
          transform="rotate(-26 300 220)"
        />
        <ellipse
          ref={ring2Ref}
          cx="300"
          cy="220"
          rx="230"
          ry="82"
          fill="none"
          stroke="#2f7bff"
          strokeWidth="1.5"
          strokeDasharray="1400"
          strokeDashoffset="1400"
          transform="rotate(24 300 220)"
        />
        <ellipse
          ref={ring3Ref}
          cx="300"
          cy="220"
          rx="185"
          ry="62"
          fill="none"
          stroke="#8ff5ff"
          strokeOpacity="0.65"
          strokeWidth="1.25"
          strokeDasharray="1400"
          strokeDashoffset="1400"
          transform="rotate(5 300 220)"
        />
        <circle ref={comet1Ref} cx="300" cy="220" r="4.5" fill="#ffffff" />
        <circle ref={comet2Ref} cx="300" cy="220" r="4" fill="#8ff5ff" />
        <circle ref={comet3Ref} cx="300" cy="220" r="3.5" fill="#4aa3ff" />
      </svg>

      {/* Phase C Status Chips */}
      <div
        ref={chipC1Ref}
        className="hero-glass-chip absolute left-[40%] top-[44%] px-5 py-2.5 text-[18px] font-light text-white/85 opacity-0"
      >
        {HERO_COPY.phaseCChips[0]}
      </div>
      <div
        ref={chipC2Ref}
        className="hero-glass-chip absolute left-[65%] top-[52%] px-5 py-2.5 text-[18px] font-light text-white/85 opacity-0"
      >
        {HERO_COPY.phaseCChips[1]}
      </div>

      {/* Phase D: Glowing white-blue orb */}
      <div
        ref={orbDRef}
        className="absolute left-[42%] top-[44%] h-[74px] w-[74px] rounded-full opacity-0"
        style={{
          background:
            "radial-gradient(circle, #ffffff 0%, #8ff5ff 26%, #2f7bff 54%, transparent 74%)",
          boxShadow: "0 0 55px 14px rgba(47, 123, 255, 0.65)",
        }}
      />

      {/* Phase D Chips */}
      <div
        ref={chipD1Ref}
        className="hero-glass-chip absolute left-1/2 top-[33%] px-5 py-2.5 text-[18px] font-light text-white/85 opacity-0"
      >
        {HERO_COPY.phaseDChips[0]}
      </div>
      <div
        ref={chipD2Ref}
        className="hero-glass-chip absolute left-1/2 top-[48%] px-5 py-2.5 text-base font-light text-white/75 opacity-0"
      >
        {HERO_COPY.phaseDChips[1]}
      </div>
    </div>
  );
});
