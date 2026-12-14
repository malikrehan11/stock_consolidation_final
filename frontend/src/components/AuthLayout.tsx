import { ReactNode, useRef, useState } from "react";
import { EyeIcon, EyeOffIcon } from "./Icons";

interface AuthLayoutProps {
  footer: ReactNode;
  children: ReactNode;
  onFocusForm?: () => void;
  navButtonLabel?: string;
}

export function GlowingCandlestickLogo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="logoBarCyan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
        <linearGradient id="logoBarEmerald" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>
      <line x1="8" y1="10" x2="8" y2="24" stroke="#38BDF8" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="6" y="13" width="4" height="7" rx="1" fill="url(#logoBarCyan)" />
      <line x1="16" y1="7" x2="16" y2="25" stroke="#34D399" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="14" y="10" width="4" height="10" rx="1" fill="url(#logoBarEmerald)" />
      <line x1="24" y1="5" x2="24" y2="22" stroke="#6EE7B7" strokeWidth="1.5" strokeLinecap="round" />
      <rect x="22" y="8" width="4" height="9" rx="1" fill="url(#logoBarCyan)" />
    </svg>
  );
}

export function AuthErrorBanner({ message }: { message: string }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="mb-3 flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-200"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mt-0.5 h-4 w-4 shrink-0 text-rose-300"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
      <span className="leading-snug">{message}</span>
    </div>
  );
}

export function SpinnerIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4Z"
      />
    </svg>
  );
}

export function TerminalIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="m8 10 3 2.5L8 15M13 15h3" />
    </svg>
  );
}

interface GlassInputProps {
  id: string;
  type: "text" | "email" | "password";
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete?: string;
  disabled?: boolean;
  required?: boolean;
  minLength?: number;
  ariaLabel: string;
  inputRef?: React.RefObject<HTMLInputElement>;
  rightSlot?: ReactNode;
}

export function GlassInput({
  id,
  type,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled = false,
  required = false,
  minLength,
  ariaLabel,
  inputRef,
  rightSlot,
}: GlassInputProps) {
  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        required={required}
        minLength={minLength}
        aria-label={ariaLabel}
        className={`auth-input w-full rounded-xl border border-white/15 bg-slate-950/70 py-2.5 pl-4 text-sm text-white placeholder:text-slate-400 transition focus:border-[#34D399] focus:outline-none focus:ring-2 focus:ring-[#34D399]/20 disabled:cursor-not-allowed disabled:opacity-60 ${
          rightSlot ? "pr-11" : "pr-4"
        }`}
      />
      {rightSlot}
    </div>
  );
}

interface GlassPasswordInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  disabled?: boolean;
  minLength?: number;
}

export function GlassPasswordInput({
  id,
  value,
  onChange,
  placeholder = "Password",
  autoComplete = "current-password",
  disabled = false,
  minLength,
}: GlassPasswordInputProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <GlassInput
      id={id}
      type={showPassword ? "text" : "password"}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      autoComplete={autoComplete}
      disabled={disabled}
      required
      minLength={minLength}
      ariaLabel="Password"
      rightSlot={
        <button
          type="button"
          onClick={() => setShowPassword((prev) => !prev)}
          disabled={disabled}
          aria-label={showPassword ? "Hide password" : "Show password"}
          aria-pressed={showPassword}
          className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 transition-colors hover:text-white focus:text-[#34D399] focus:outline-none disabled:pointer-events-none"
        >
          {showPassword ? <EyeIcon className="h-4 w-4" /> : <EyeOffIcon className="h-4 w-4" />}
        </button>
      }
    />
  );
}

const SPARKLINE_CANDLES = [
  { x: 12, wt: 26, wb: 36, bt: 28, bh: 5, bull: true },
  { x: 24, wt: 24, wb: 35, bt: 26, bh: 5, bull: false },
  { x: 36, wt: 22, wb: 32, bt: 24, bh: 5, bull: true },
  { x: 48, wt: 20, wb: 30, bt: 22, bh: 5, bull: true },
  { x: 60, wt: 19, wb: 28, bt: 21, bh: 4, bull: false },
  { x: 72, wt: 18, wb: 27, bt: 20, bh: 4, bull: false },
  { x: 84, wt: 18, wb: 26, bt: 20, bh: 4, bull: true },
  { x: 96, wt: 17, wb: 25, bt: 19, bh: 4, bull: false },
  { x: 108, wt: 15, wb: 24, bt: 17, bh: 4, bull: true },
  { x: 120, wt: 12, wb: 22, bt: 14, bh: 5, bull: true },
  { x: 132, wt: 13, wb: 23, bt: 15, bh: 4, bull: false },
  { x: 144, wt: 9, wb: 18, bt: 11, bh: 5, bull: true },
  { x: 156, wt: 6, wb: 15, bt: 8, bh: 5, bull: true },
  { x: 168, wt: 4, wb: 12, bt: 6, bh: 5, bull: true },
];

const NAV_LINKS = ["Screener", "Strategies", "Crossovers", "Delta Crypto", "Pricing", "Docs"];

export default function AuthLayout({
  footer,
  children,
  onFocusForm,
  navButtonLabel = "Login",
}: AuthLayoutProps) {
  const formCardRef = useRef<HTMLDivElement>(null);
  const [showSignalsHint, setShowSignalsHint] = useState(false);

  const focusAuthCard = () => {
    if (onFocusForm) {
      onFocusForm();
      return;
    }
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const firstInput = formCardRef.current?.querySelector("input");
    if (firstInput instanceof HTMLInputElement) {
      firstInput.focus();
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#0B1B22] text-white md:h-screen md:overflow-hidden">
      {/* Full-Bleed 3D Bull & Candlestick Background */}
      <img
        src="/hero-bull-bg.png"
        alt=""
        className="pointer-events-none fixed inset-0 z-0 h-full w-full select-none object-cover object-center"
      />

      {/* Subtle Dark-Teal Edge Vignette for Crisp Typography & Form Contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-r from-[#0B1B22]/85 via-transparent to-[#0B1B22]/75"
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 flex h-16 items-center justify-between border-b border-white/10 px-6 sm:px-8">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4">
          {/* Left: Candlestick SVG + Title + Pill */}
          <div className="flex items-center gap-3">
            <GlowingCandlestickLogo className="h-7 w-7 shrink-0" />
            <span className="text-sm font-bold tracking-tight text-white sm:text-base">
              Consolidation Scanner
            </span>
            <span className="hidden rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300 sm:inline-block">
              LIVE INTRADAY 5M–15M
            </span>
          </div>

          {/* Center Navigation Links */}
          <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
            {NAV_LINKS.map((label) => (
              <button
                key={label}
                type="button"
                onClick={focusAuthCard}
                className="text-xs font-medium text-slate-300 transition hover:text-white focus:outline-none"
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-3.5">
            <span className="hidden items-center gap-2 text-[11px] font-medium tracking-wider text-slate-200 sm:inline-flex">
              <span>NSE LIVE • UPSTOX</span>
              <span className="h-2 w-2 rounded-full bg-[#10B981] shadow-[0_0_8px_#10B981]" />
            </span>

            <button
              type="button"
              onClick={focusAuthCard}
              className="rounded-lg border border-white/25 bg-white/5 px-4 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/25"
            >
              {navButtonLabel}
            </button>
          </div>
        </div>
      </header>

      {/* Three-Column 100vh Overlay Grid */}
      <main className="relative z-10 mx-auto grid max-w-[1440px] grid-cols-1 items-center gap-6 px-6 py-8 sm:px-8 md:h-[calc(100vh-4rem)] md:grid-cols-12 md:py-0">
        {/* Left Column: Hero Copy & Primary CTAs */}
        <section className="md:col-span-4">
          <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight text-white xl:text-5xl">
            <span className="block">Consolidation</span>
            <span className="block">Scanner</span>
          </h1>

          <p className="mt-3 text-xs font-bold uppercase tracking-[0.18em] text-[#34D399]">
            LIVE INTRADAY 5M–15M TERMINAL
          </p>

          <p className="mt-3.5 max-w-sm text-xs leading-relaxed text-slate-200/90 xl:text-sm">
            Spot tight base breakouts before the crowd. Real-time VCP contraction, volume dry-up,
            and MA crossover detection on NSE &amp; Delta Crypto.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={focusAuthCard}
              className="rounded-full bg-white px-5 py-3 text-xs font-semibold text-slate-950 shadow-[0_0_25px_rgba(255,255,255,0.28)] transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-white/60"
            >
              Access Terminal →
            </button>

            <button
              type="button"
              onClick={() => setShowSignalsHint((prev) => !prev)}
              className="rounded-full border border-white/20 bg-white/5 px-5 py-3 text-xs font-medium text-white backdrop-blur-sm transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/25"
            >
              View live signals
            </button>
          </div>

          {showSignalsHint && (
            <div className="mt-3.5 max-w-sm rounded-xl border border-emerald-400/25 bg-[#0F232B]/80 p-3 text-xs text-slate-200 backdrop-blur-md">
              <div className="flex items-center justify-between font-semibold text-[#34D399]">
                <span>Live Intraday Radar</span>
                <span className="tabular-nums">5m • 10m • 15m</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                Sign in on the terminal card to inspect live EMA 9/21 crossovers and consolidation
                breakout alerts across 29 NSE equities.
              </p>
            </div>
          )}
        </section>

        {/* Center Column: Transparent Window with Subtle Floating Glass Telemetry Pills */}
        <section className="pointer-events-none relative hidden h-full md:col-span-4 md:block">
          <div className="absolute left-[14%] top-[28%] rounded-lg border border-emerald-400/35 bg-[#0F232B]/70 px-3 py-1 text-xs font-bold tabular-nums text-white shadow-lg backdrop-blur-md">
            94/100
          </div>

          <div className="absolute right-[4%] top-[18%] rounded-lg border border-white/20 bg-[#0F232B]/75 px-3 py-1 text-[10px] font-semibold tracking-wider text-slate-100 shadow-lg backdrop-blur-md">
            5M BREAKOUT
          </div>

          <div className="absolute right-[4%] top-[43%] rounded-md border border-cyan-400/25 bg-[#0F232B]/65 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 backdrop-blur-sm">
            EMA 9
          </div>

          <div className="absolute right-[4%] top-[52%] rounded-md border border-amber-400/25 bg-[#0F232B]/65 px-2 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-sm">
            EMA 21
          </div>
        </section>

        {/* Right Column: Frosted-Glass Login / Register Card */}
        <section className="md:col-span-4">
          <div
            ref={formCardRef}
            className="rounded-2xl border border-white/15 bg-[#0F232B]/75 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.55)] backdrop-blur-xl"
          >
            {/* Top Mini Ticker Header */}
            <div className="mb-4 rounded-xl border border-white/10 bg-slate-950/50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">RELIANCE</span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-[#34D399]">
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  >
                    <path d="M2 11 6 7l3 3 5-5M11 5h3v3" />
                  </svg>
                  +2.84%
                </span>
              </div>
              <p className="mt-0.5 text-[11px] tabular-nums text-slate-300/80">
                94/100 Breakout Score • 5M Crossover
              </p>

              {/* Compact Ticker Sparkline */}
              <svg viewBox="0 0 180 40" fill="none" className="mt-2 h-9 w-full" aria-hidden="true">
                <rect
                  x="66"
                  y="14"
                  width="52"
                  height="13"
                  rx="2"
                  fill="rgba(52, 211, 153, 0.08)"
                  stroke="rgba(52, 211, 153, 0.35)"
                  strokeDasharray="2 2"
                  strokeWidth="0.8"
                />
                {SPARKLINE_CANDLES.map((c) => {
                  const color = c.bull ? "#34D399" : "#F59E0B";
                  return (
                    <g key={c.x}>
                      <line x1={c.x} y1={c.wt} x2={c.x} y2={c.wb} stroke={color} strokeWidth="1" />
                      <rect x={c.x - 2.2} y={c.bt} width="4.4" height={c.bh} rx="0.8" fill={color} />
                    </g>
                  );
                })}
                <path
                  d="M10 34 C44 29, 86 24, 122 20 C142 18, 158 13, 172 9"
                  stroke="#F59E0B"
                  strokeWidth="1.1"
                  strokeLinecap="round"
                />
                <path
                  d="M10 32 C44 27, 86 22, 122 17 C144 14, 158 9, 172 5"
                  stroke="#34D399"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            {/* Real Functional Auth Form */}
            {children}

            {/* Bottom Strategy Tag Pills */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-md border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-medium tracking-wider text-slate-300">
                MA CROSSOVER
              </span>
              <span className="rounded-md border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-medium tracking-wider text-slate-300">
                VCP COMPRESSION
              </span>
            </div>

            <div className="mt-3.5 border-t border-white/10 pt-3 text-center text-xs text-slate-300">
              {footer}
            </div>
          </div>
        </section>
      </main>

      {/* Bottom-Right Watermark */}
      <div className="pointer-events-none fixed bottom-4 right-8 z-10 select-none text-[11px] font-semibold uppercase tracking-[0.2em] text-white/50">
        CONSOLIDATION SCANNER / DEVELOPED BY RM
      </div>
    </div>
  );
}
