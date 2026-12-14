import { useEffect, useRef } from "react";

interface AmbientDotFieldProps {
  className?: string;
}

export default function AmbientDotField({ className = "" }: AmbientDotFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let animationFrameId = 0;
    let width = 0;
    let height = 0;

    interface Dot {
      baseX: number;
      baseY: number;
      phase: number;
      speed: number;
      radius: number;
      alpha: number;
    }

    let dots: Dot[] = [];

    const initDots = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const spacing = 36;
      const nextDots: Dot[] = [];
      for (let x = spacing / 2; x < width; x += spacing) {
        for (let y = spacing / 2; y < height; y += spacing) {
          const seed = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
          const rand = seed - Math.floor(seed);
          nextDots.push({
            baseX: x,
            baseY: y,
            phase: rand * Math.PI * 2,
            speed: 0.4 + rand * 0.6,
            radius: rand > 0.8 ? 1.25 : 0.9,
            alpha: 0.08 + rand * 0.14,
          });
        }
      }
      dots = nextDots;
    };

    const draw = (timeMs: number) => {
      ctx.clearRect(0, 0, width, height);
      const t = timeMs * 0.001;

      for (const dot of dots) {
        const driftX = prefersReducedMotion ? 0 : Math.sin(t * dot.speed + dot.phase) * 1.4;
        const driftY = prefersReducedMotion ? 0 : Math.cos(t * dot.speed + dot.phase) * 1.4;
        const pulse = prefersReducedMotion
          ? dot.alpha
          : dot.alpha * (0.75 + 0.25 * Math.sin(t * 0.9 + dot.phase));

        ctx.beginPath();
        ctx.arc(dot.baseX + driftX, dot.baseY + driftY, dot.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(28, 27, 24, ${pulse.toFixed(3)})`;
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        animationFrameId = requestAnimationFrame(draw);
      }
    };

    initDots();
    animationFrameId = requestAnimationFrame(draw);

    window.addEventListener("resize", initDots);
    return () => {
      window.removeEventListener("resize", initDots);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 opacity-60 ${className}`}
    />
  );
}
