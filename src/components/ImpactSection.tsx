import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

interface Corridor {
  id: string;
  name: string;
  route: string;
  distanceKm: number;
  intersections: number;
  rushStaticMin: number;
  rushAiMin: number;
  modStaticMin: number;
  modAiMin: number;
}

const CORRIDORS: readonly Corridor[] = [
  {
    id: 'uttara',
    name: 'Uttara / Airport Rd → DMCH',
    route: 'Uttara / Airport Road to Dhaka Medical College Hospital',
    distanceKm: 18.4,
    intersections: 14,
    rushStaticMin: 58,
    rushAiMin: 22,
    modStaticMin: 34,
    modAiMin: 18,
  },
  {
    id: 'mirpur',
    name: 'Mirpur-10 → Square / Heart Found.',
    route: 'Mirpur-10 Circle via Begum Rokeya Sarani',
    distanceKm: 9.6,
    intersections: 9,
    rushStaticMin: 41,
    rushAiMin: 15,
    modStaticMin: 24,
    modAiMin: 12,
  },
  {
    id: 'gulshan',
    name: 'Gulshan-1 → Evercare Hospital',
    route: 'Gulshan-1 via Pragati Sarani Link',
    distanceKm: 7.2,
    intersections: 7,
    rushStaticMin: 32,
    rushAiMin: 12,
    modStaticMin: 19,
    modAiMin: 10,
  },
  {
    id: 'jatrabari',
    name: 'Jatrabari → DMCH',
    route: 'Jatrabari Flyover to Dhaka Medical Emergency',
    distanceKm: 8.5,
    intersections: 8,
    rushStaticMin: 36,
    rushAiMin: 14,
    modStaticMin: 22,
    modAiMin: 11,
  },
];

const ROADMAP = [
  {
    phase: 'Phase 2',
    title: 'Multi-Intersection Green Wave',
    detail:
      'Chain neighboring junction CCTV cameras to pre-clear three downstream intersections in sequence before the ambulance arrives.',
  },
  {
    phase: 'Phase 3',
    title: 'Hospital ER Pre-Arrival Alert',
    detail:
      'Notify receiving trauma bays when an active emergency corridor passes the final two junctions upstream.',
  },
  {
    phase: 'Phase 4',
    title: '999 Dispatch & Adaptive Recovery',
    detail:
      'Integrate citywide ambulance routing telemetry once hardware transponders roll out across Dhaka’s fleet.',
  },
];

export function ImpactSection({ onReplaySim }: { onReplaySim: () => void }) {
  const [selectedId, setSelectedId] = useState(CORRIDORS[0].id);
  const [condition, setCondition] = useState<'rush' | 'moderate'>('rush');

  const corridor = CORRIDORS.find((c) => c.id === selectedId) ?? CORRIDORS[0];
  const staticMin = condition === 'rush' ? corridor.rushStaticMin : corridor.modStaticMin;
  const aiMin = condition === 'rush' ? corridor.rushAiMin : corridor.modAiMin;
  const savedMin = staticMin - aiMin;
  const reductionPct = Math.round((savedMin / staticMin) * 100);

  return (
    <>
      <section
        id="impact"
        className="scroll-mt-16 border-b border-slate-400/12 bg-[#090F1A] py-16 lg:py-22"
      >
        <div className="mx-auto max-w-[1360px] px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-xs font-medium text-[#06B6D4] tracking-wide mb-2">
                04. Dhaka Corridor Benchmark
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50">
                Dhaka Emergency Corridor Impact
              </h2>
              <p className="mt-2 text-sm text-slate-400 max-w-[60ch]">
                Modeled transit time comparison across major Dhaka hospital corridors under traditional fixed signals versus CCTV-preempted green waves.
              </p>
            </div>

            <div
              role="group"
              aria-label="Traffic condition benchmark"
              className="inline-flex items-center p-1 rounded-lg bg-[#0D1420] border border-slate-400/15 self-start md:self-auto"
            >
              <button
                type="button"
                onClick={() => setCondition('rush')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  condition === 'rush'
                    ? 'bg-[#1E293B] text-[#06B6D4]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Rush Hour
              </button>
              <button
                type="button"
                onClick={() => setCondition('moderate')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  condition === 'moderate'
                    ? 'bg-[#1E293B] text-[#06B6D4]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Moderate
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
            {CORRIDORS.map((c) => {
              const active = c.id === selectedId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`rounded-lg border p-4 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[#06B6D4] bg-[#0D1420]'
                      : 'border-slate-400/14 bg-[#0D1420]/55 hover:border-slate-400/35'
                  }`}
                >
                  <p className="text-[11px] font-mono-num text-slate-400">
                    {c.distanceKm} km · {c.intersections} signals
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-slate-100">
                    {c.name}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-slate-400/14 bg-[#0D1420] p-6 sm:p-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div>
                  <p className="text-xs text-slate-400">
                    {corridor.intersections} synchronized intersections · {condition === 'rush' ? 'Peak Rush Hour' : 'Moderate Traffic'}
                  </p>
                  <h3 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-50">
                    {corridor.route}
                  </h3>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-400">Traditional Fixed Signals</span>
                      <span className="font-mono-num font-semibold text-slate-200">
                        {staticMin} min
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[#090F1A] overflow-hidden">
                      <div className="h-full w-full rounded-full bg-[#EF4444]/80" />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-[#10B981] font-medium">
                        SA-ATMS CCTV Green Corridor
                      </span>
                      <span className="font-mono-num font-semibold text-[#10B981]">
                        {aiMin} min
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[#090F1A] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#10B981] transition-transform duration-300 origin-left"
                        style={{ transform: `scaleX(${aiMin / staticMin})` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-3 gap-4 border-t lg:border-t-0 lg:border-l border-slate-400/14 pt-6 lg:pt-0 lg:pl-8">
                <div>
                  <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-[#10B981]">
                    {savedMin}m
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Time Saved</p>
                </div>
                <div>
                  <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-[#06B6D4]">
                    {reductionPct}%
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Faster</p>
                </div>
                <div>
                  <p className="font-display font-mono-num text-2xl sm:text-3xl font-bold text-slate-50">
                    {corridor.intersections}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Nodes</p>
                </div>
              </div>
            </div>
            <p className="mt-6 text-[11px] text-slate-500">
              Modeled estimate based on Dhaka peak-hour queue clearance and CCTV preemption intervals.
            </p>
          </div>

          {/* Concise Future Roadmap */}
          <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-8">
            {ROADMAP.map((item) => (
              <div key={item.phase} className="border-t border-slate-400/18 pt-4">
                <p className="text-xs font-medium text-[#06B6D4]">{item.phase}</p>
                <h3 className="mt-1.5 font-display text-base font-semibold text-slate-100">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="bg-[#070B11] py-10">
        <div className="mx-auto max-w-[1360px] px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-slate-100">
              SA-ATMS Dhaka
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Smart Ambulance AI Traffic Management System · Keys 1–4 & Space active in simulator
            </p>
          </div>
          <button
            type="button"
            onClick={onReplaySim}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#06B6D4] hover:text-[#22D3EE] transition-colors cursor-pointer"
          >
            Back to Live Simulator
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </footer>
    </>
  );
}
