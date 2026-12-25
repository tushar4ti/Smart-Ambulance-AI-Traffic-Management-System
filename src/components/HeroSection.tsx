import { ArrowRight, Play } from 'lucide-react';
import heroIntersectionImg from '../assets/images/hero_dhaka_intersection_1798174363610.jpg';

interface HeroSectionProps {
  onOpenSimulator: () => void;
  onJumpTheater: () => void;
}

export function HeroSection({ onOpenSimulator, onJumpTheater }: HeroSectionProps) {
  return (
    <section
      id="top"
      className="relative overflow-hidden border-b border-slate-400/12 bg-architectural-grid"
    >
      <div className="mx-auto max-w-[1360px] px-6 py-16 lg:py-22">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#06B6D4] tracking-wide mb-4">
              Dhaka Emergency Mobility · CCTV Signal Preemption
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight text-slate-50 leading-[1.08] [text-wrap:balance]">
              Smart Ambulance AI Traffic Control
            </h1>
            <p className="mt-5 text-[15px] leading-relaxed text-slate-300 max-w-[54ch]">
              Using overhead intersection cameras alone—with zero GPS dependency—our controller detects queued ambulances from all four directions, resolves competing approaches by real emergency pressure, and clears a collision-free corridor before arrival.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenSimulator}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#041016] bg-[#06B6D4] rounded-md hover:bg-[#22D3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#06B6D4]"
              >
                Open Live Simulator
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onJumpTheater}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-200 border border-slate-400/25 rounded-md hover:border-slate-300/45 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Explore 3D Theater
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 flex">
            <div className="relative w-full overflow-hidden rounded-xl border border-slate-400/18 bg-[#0D1420] min-h-[280px] lg:min-h-[390px]">
              <img
                src={heroIntersectionImg}
                alt="3D architectural view of a futuristic smart four-way Dhaka intersection with overhead CCTV gantries and an illuminated emerald emergency corridor"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B11]/95 via-[#070B11]/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-4 p-5 text-xs text-slate-200">
                <span>4-Way Left-Hand Traffic · Dual-Lane Arterial Model</span>
                <span className="font-mono-num text-[#10B981]">
                  Clear-First Interlock · Zero Collision Guarantee
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 border-t border-slate-400/14 pt-8 gap-6">
          <div>
            <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-slate-50">
              0
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Overlaps & Cross-Axis Collisions
            </p>
          </div>
          <div>
            <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-[#10B981]">
              CCTV-Only
            </p>
            <p className="mt-1 text-xs text-slate-400">
              No GPS, ETA, or Patient Data Required
            </p>
          </div>
          <div>
            <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-[#06B6D4]">
              1.6s / 22s
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Tail-Gap Grace & Max Batch Hold
            </p>
          </div>
          <div>
            <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-slate-50">
              2.4s + 1.5s
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Amber + Dynamic All-Red Box Clear
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
