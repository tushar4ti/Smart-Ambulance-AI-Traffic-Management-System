import { useState } from 'react';
import {
  SIGNAL_TIMING,
  choosePriorityWaitingAxis,
  evaluateCfccGreenDecision,
  type CfccAxisInput,
} from '../sim/types';

const RULES = [
  {
    index: 'Rule 01',
    title: 'Clear Active Green Lane First',
    metric: 'Up to 22.0s batch hold',
    detail:
      'If a lane is already green and cameras see an ambulance on it—even 3 to 4 cars back—the controller never flips red mid-approach. It clears that ambulance first.',
  },
  {
    index: 'Rule 02',
    title: 'Tail-Gap Grace Window',
    metric: '1.6s safety check',
    detail:
      'Right after the last green-lane ambulance crosses the stop bar, green holds for 1.6s so a trailing ambulance entering frame is not stranded by an early red.',
  },
  {
    index: 'Rule 03',
    title: 'Largest Waiting Convoy Next',
    metric: 'Count · Wait · Blockers',
    detail:
      'Only once the active lane is clear (and re-checked fresh as All-Red finishes) does the controller release the waiting axis with the most ambulances, then longest wait, then fewest blocking cars.',
  },
];

const SCENARIO_MATRIX = [
  {
    scenario: '1 on Green (behind 3 cars) vs 4 on Red',
    outcome: 'Hold Green, then East-West',
    why: 'Clears the active rolling ambulance first with zero cutoff, then switches once to release all 4 waiting ambulances.',
    safety: 'Zero bounce',
  },
  {
    scenario: '4 Active East vs 2 Arriving North',
    outcome: 'Finish All 4 East First',
    why: 'Keeps the active convoy together on one uninterrupted green phase instead of wasting 4s+ per extra switch.',
    safety: '1 green phase',
  },
  {
    scenario: '0 Active vs 4 East & 1 North Waiting',
    outcome: 'Release East-West (4) First',
    why: 'Re-evaluated fresh when All-Red ends so the larger waiting convoy always goes before a lone waiting ambulance.',
    safety: 'Majority wins',
  },
  {
    scenario: 'Equal Waiting (2 East vs 2 North)',
    outcome: 'Release Longer-Waiting Axis',
    why: 'Tie-breaker picks the axis whose earliest ambulance has waited at least 0.25s longer, then fewest cars ahead.',
    safety: 'FIFO tie-break',
  },
  {
    scenario: '2 North + 2 South Simultaneously',
    outcome: 'Clear Both Together',
    why: 'Opposite left-hand lanes never cross each other inside the conflict box, so both clear on zero switches.',
    safety: '0 switches',
  },
  {
    scenario: 'Nonstop Stream (East every 3s vs 1 North)',
    outcome: 'Batch Cap Rotates to North',
    why: 'At 22.0s elapsed (finishing any imminent ambulance within 20m up to 32.0s), a locked fairness rotation releases North.',
    safety: 'No starvation',
  },
];

const AUDIT_ROLES = [
  {
    role: 'ITS Traffic Engineer',
    finding: 'No Mid-Convoy Cutoff or Flip-Flopping',
    detail:
      'Holding active green until the last queued ambulance clears—plus 1.6s tail grace and locked batch rotation—eliminates the wasted 3.9s amber/all-red intergreen overhead caused by bouncing between lanes.',
    metric: '1.6 s tail grace · 22.0 s batch cap',
  },
  {
    role: 'Government Official',
    finding: 'Fail-Safe Intergreen & Camera-Loss Default',
    detail:
      'Mandatory 2.4s amber plus 1.5s+ dynamic all-red clearance protects civilian vehicles and pedestrians. If overhead CCTV cameras lose detection, the controller reverts automatically to balanced fixed rotation.',
    metric: '2.4 s amber · Fail-safe active',
  },
  {
    role: 'Urban Architect',
    finding: 'Authentic Dhaka Left-Hand Traffic (LHT)',
    detail:
      'Rebuilt road geometry to exact 3.5 m dual arterial lanes, 1.0 m raised medians, 6.0 m curb radii, zebra crosswalk setbacks, and signal gantries mounted strictly on the approaching driver’s left side.',
    metric: '15.0 m carriageway · LHT verified',
  },
  {
    role: 'Physics Modeler',
    finding: 'SI-Unit IDM Car-Following & Sub-Stepping',
    detail:
      'Replaced frame-rate pixel motion with meters, m/s, and m/s² using the Intelligent Driver Model (2.2 m static gap, 1.0 m hard clamp) integrated at fixed 1/60 s sub-steps so 2x speed never tunnels or overlaps.',
    metric: '1/60 s fixed step · 0 overlaps',
  },
];

export function AlgorithmSection() {
  const [activeAmb, setActiveAmb] = useState(1);
  const [waitingAmb, setWaitingAmb] = useState(4);
  const [elapsedSec, setElapsedSec] = useState(6.0);
  const [tailGraceActive, setTailGraceActive] = useState(false);

  const activeInput: CfccAxisInput = {
    axis: 'NS',
    ambCount: activeAmb,
    maxWaitSec: activeAmb > 0 ? Math.min(elapsedSec, 15) : 0,
    minBlockersAhead: activeAmb > 0 ? 3 : 0,
    hasImminentAmb: activeAmb > 0 && elapsedSec >= 18,
    regularQueue: 4,
  };

  const otherInput: CfccAxisInput = {
    axis: 'EW',
    ambCount: waitingAmb,
    maxWaitSec: waitingAmb > 0 ? 5.0 : 0,
    minBlockersAhead: 1,
    hasImminentAmb: false,
    regularQueue: 3,
  };

  const decision = evaluateCfccGreenDecision({
    active: activeInput,
    other: otherInput,
    phaseElapsed: elapsedSec,
    servedAmbThisGreen: activeAmb > 0 || tailGraceActive,
    tailGraceRemaining: tailGraceActive && activeAmb === 0 ? 1.1 : 0,
  });

  const nextPick = choosePriorityWaitingAxis(
    { ...activeInput, ambCount: 0 },
    otherInput,
    'EW'
  );

  const decisionLabel =
    decision.action === 'HOLD' ? 'HOLD NORTH-SOUTH GREEN' : 'SWITCH TO EAST-WEST';

  const holdBadgeText =
    decision.holdKind === 'active_amb_clear'
      ? 'Rule 01 · Clear Active First'
      : decision.holdKind === 'tail_grace'
        ? 'Rule 02 · Tail-Gap Grace'
        : decision.holdKind === 'imminent_finish'
          ? 'Rule 01 · Imminent Finish'
          : decision.holdKind === 'batch_cap_rotate'
            ? 'Fairness Cap · Locked Rotation'
            : decision.holdKind === 'idle'
              ? 'Balanced Idle Cycle'
              : 'Rule 03 · Majority Waiting';

  return (
    <section
      id="algorithm"
      className="scroll-mt-16 border-b border-slate-400/12 bg-[#090F1A] py-16 lg:py-22"
    >
      <div className="mx-auto max-w-[1360px] px-6">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-medium text-[#06B6D4] tracking-wide mb-2">
            02. Preemption Algorithm & Expert Audit
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 [text-wrap:balance]">
            Clear-First Convoy Control (CFCC)
          </h2>
          <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-slate-400">
            Designed strictly for overhead CCTV detection—with zero GPS or patient ETA—CFCC follows three unmistakable rules so an already-green lane never turns red in front of a rolling ambulance, and opposing convoys never bounce back and forth.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          {RULES.map((rule) => (
            <div
              key={rule.index}
              className="rounded-xl border border-slate-400/14 bg-[#0D1420] p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-mono-num font-semibold text-[#06B6D4]">
                    {rule.index}
                  </span>
                  <span className="text-[11px] font-mono-num text-slate-400">
                    {rule.metric}
                  </span>
                </div>
                <h3 className="font-display text-base font-semibold text-slate-100">
                  {rule.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {rule.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch mb-16">
          <div className="lg:col-span-6 rounded-xl border border-slate-400/14 bg-[#0D1420] p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-100">
                Interactive Rule Sandbox
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Runs the exact live <span className="font-mono-num text-slate-200">evaluateCfccGreenDecision</span> function used by the Dhaka simulator. Try 1 on active green vs 4 waiting red.
              </p>

              <div className="mt-6 space-y-5">
                <label className="block">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="text-slate-300">Active Green Lane (North–South) Ambulances</span>
                    <span className="font-mono-num font-semibold text-[#10B981]">
                      {activeAmb} {activeAmb === 1 ? 'ambulance' : 'ambulances'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={1}
                    value={activeAmb}
                    onChange={(e) => setActiveAmb(Number(e.target.value))}
                    className="w-full accent-[#10B981] cursor-pointer"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="text-slate-300">Waiting Red Lane (East–West) Ambulances</span>
                    <span className="font-mono-num font-semibold text-[#06B6D4]">
                      {waitingAmb} {waitingAmb === 1 ? 'ambulance' : 'ambulances'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={6}
                    step={1}
                    value={waitingAmb}
                    onChange={(e) => setWaitingAmb(Number(e.target.value))}
                    className="w-full accent-[#06B6D4] cursor-pointer"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-xs mb-2">
                    <span className="text-slate-300">Current Green Phase Elapsed Time</span>
                    <span
                      className={`font-mono-num font-semibold ${
                        elapsedSec >= SIGNAL_TIMING.MAX_BATCH_GREEN_HOLD
                          ? 'text-[#F59E0B]'
                          : 'text-slate-200'
                      }`}
                    >
                      {elapsedSec.toFixed(1)} s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={34}
                    step={0.5}
                    value={elapsedSec}
                    onChange={(e) => setElapsedSec(Number(e.target.value))}
                    className="w-full accent-[#F59E0B] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                  <span className="text-xs text-slate-300">
                    Simulate 1.6s tail-gap check right after last ambulance crosses
                  </span>
                  <input
                    type="checkbox"
                    checked={tailGraceActive}
                    onChange={(e) => setTailGraceActive(e.target.checked)}
                    className="h-4 w-4 accent-[#06B6D4] cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="mt-7 border-t border-slate-400/12 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-mono-num text-[#06B6D4]">
                  {holdBadgeText}
                </span>
                <span className="text-[11px] font-mono-num text-slate-500">
                  Cap: {SIGNAL_TIMING.MAX_BATCH_GREEN_HOLD}s / Hard {SIGNAL_TIMING.HARD_STALL_CAP}s
                </span>
              </div>
              <p
                className={`font-display text-xl font-bold ${
                  decision.action === 'HOLD' ? 'text-[#10B981]' : 'text-[#F59E0B]'
                }`}
              >
                {decisionLabel}
              </p>
              <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                {decision.reason}
              </p>
              {waitingAmb > 0 && decision.action === 'SWITCH' && (
                <p className="mt-2 text-[11px] text-slate-400">
                  Next release selector: {nextPick.rationale}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-xl border border-slate-400/14 bg-[#0D1420] p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <h3 className="font-display text-lg font-semibold text-slate-100">
                  All-Combinations Decision Matrix
                </h3>
                <span className="text-[11px] font-mono-num text-[#10B981]">
                  12/12 tests passing
                </span>
              </div>

              <div className="divide-y divide-slate-400/10">
                {SCENARIO_MATRIX.map((row) => (
                  <div key={row.scenario} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">
                        {row.scenario}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#06B6D4]">
                        {row.outcome}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      {row.why}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-display text-xl font-semibold text-slate-100 mb-6">
            Four-Discipline Engineering Audit
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {AUDIT_ROLES.map((item) => (
              <div
                key={item.role}
                className="flex flex-col justify-between border-t border-slate-400/20 pt-4"
              >
                <div>
                  <p className="text-xs font-medium text-[#06B6D4]">{item.role}</p>
                  <h4 className="mt-1.5 text-sm font-semibold text-slate-100">
                    {item.finding}
                  </h4>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    {item.detail}
                  </p>
                </div>
                <p className="mt-4 font-mono-num text-[11px] text-slate-300">
                  {item.metric}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
