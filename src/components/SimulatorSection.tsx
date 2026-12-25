import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { DhakaIntersectionEngine } from '../sim/engine';
import {
  APPROACH_IDS,
  APPROACHES,
  DENSITY_PROFILES,
  type ApproachId,
  type ControllerMode,
  type SimulationSnapshot,
  type SpeedMultiplier,
  type TrafficDensity,
} from '../sim/types';
import { IntersectionCanvas } from './IntersectionCanvas';

const SPEED_OPTIONS: readonly SpeedMultiplier[] = [0.5, 1, 2];
const DENSITY_OPTIONS: readonly TrafficDensity[] = ['low', 'moderate', 'rush', 'gridlock'];

export function SimulatorSection() {
  const engineRef = useRef<DhakaIntersectionEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new DhakaIntersectionEngine({
      seed: 20261224,
      mode: 'ai_cfcc',
      density: 'rush',
      speedMultiplier: 1,
      seedInitialTraffic: true,
      autoTraffic: true,
    });
  }

  const snapshotRef = useRef<SimulationSnapshot>(engineRef.current.getSnapshot());
  const [hud, setHud] = useState<SimulationSnapshot>(() => snapshotRef.current);
  const [showCctvOverlay, setShowCctvOverlay] = useState(true);
  const [activeKeyFlash, setActiveKeyFlash] = useState<ApproachId | null>(null);

  const sectionRef = useRef<HTMLElement | null>(null);

  // Sync physics loop via rAF and throttle React HUD updates to ~10 Hz (only when in viewport)
  useEffect(() => {
    const engine = engineRef.current!;
    const el = sectionRef.current;
    let lastTs = performance.now();
    let hudTimer = 0;
    let rafId = 0;
    let active = true;

    const tick = (ts: number) => {
      if (!active) {
        rafId = 0;
        return;
      }
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;
      engine.step(dt);
      const next = engine.getSnapshot();
      snapshotRef.current = next;

      hudTimer += dt;
      if (hudTimer >= 0.12) {
        hudTimer = 0;
        setHud(next);
      }
      rafId = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        if (visible && !active) {
          active = true;
          lastTs = performance.now();
          rafId = requestAnimationFrame(tick);
        } else if (!visible && active) {
          active = false;
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { threshold: 0.02 }
    );
    if (el) io.observe(el);
    rafId = requestAnimationFrame(tick);

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      io.disconnect();
    };
  }, []);

  const flashApproach = useCallback((id: ApproachId) => {
    setActiveKeyFlash(id);
    window.setTimeout(() => {
      setActiveKeyFlash((prev) => (prev === id ? null : prev));
    }, 220);
  }, []);

  const handleDispatch = useCallback(
    (approach: ApproachId, count = 1) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.queueAmbulance(approach, count);
      const next = engine.getSnapshot();
      snapshotRef.current = next;
      setHud(next);
      flashApproach(approach);
    },
    [flashApproach]
  );

  const handleDispatchRandom = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const chosen = engine.queueRandomAmbulance();
    const next = engine.getSnapshot();
    snapshotRef.current = next;
    setHud(next);
    flashApproach(chosen);
  }, [flashApproach]);

  const handleModeChange = useCallback((mode: ControllerMode) => {
    const engine = engineRef.current!;
    engine.setMode(mode);
    const next = engine.getSnapshot();
    snapshotRef.current = next;
    setHud(next);
  }, []);

  const handleSpeedChange = useCallback((speed: SpeedMultiplier) => {
    const engine = engineRef.current!;
    engine.setSpeedMultiplier(speed);
    const next = engine.getSnapshot();
    snapshotRef.current = next;
    setHud(next);
  }, []);

  const handleDensityChange = useCallback((density: TrafficDensity) => {
    const engine = engineRef.current!;
    engine.setDensity(density);
    const next = engine.getSnapshot();
    snapshotRef.current = next;
    setHud(next);
  }, []);

  const handleTogglePause = useCallback(() => {
    const engine = engineRef.current!;
    engine.togglePaused();
    const next = engine.getSnapshot();
    snapshotRef.current = next;
    setHud(next);
  }, []);

  const handleReset = useCallback(() => {
    const engine = engineRef.current!;
    engine.reset();
    const next = engine.getSnapshot();
    snapshotRef.current = next;
    setHud(next);
  }, []);

  const handleScenario = useCallback(
    (preset: 'green_clear' | '4e_vs_1n' | 'ns_convoy' | 'four_way_surge') => {
      const engine = engineRef.current!;
      engine.triggerScenario(preset);
      const next = engine.getSnapshot();
      snapshotRef.current = next;
      setHud(next);
    },
    []
  );

  // Keyboard shortcuts: 1, 2, 3, 4 spawn specific lanes; Space spawns random approach
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        e.preventDefault();
        handleDispatch(Number(e.key) as ApproachId, 1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        handleDispatchRandom();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDispatch, handleDispatchRandom]);

  const nsBr = hud.signal.nsBreakdown;
  const ewBr = hud.signal.ewBreakdown;
  const maxAmbScale = Math.max(4, nsBr.ambCount, ewBr.ambCount);

  const holdLabelMap: Record<typeof hud.signal.holdStatusKind, string> = {
    idle: 'Balanced Cycle',
    active_amb_clear: 'Clearing Active First',
    tail_grace: `Tail Grace ${hud.signal.tailGraceRemaining.toFixed(1)}s`,
    imminent_finish: 'Finishing Imminent',
    convoy_priority: 'Convoy Switch',
    batch_cap_rotate: 'Batch Cap Rotate',
    fixed: 'Fixed Timer',
  };
  const holdLabel = holdLabelMap[hud.signal.holdStatusKind];

  const phaseText =
    hud.signal.phase === 'ALL_RED'
      ? 'All-Red Box Clearance'
      : hud.signal.phase === 'AMBER'
        ? `${hud.signal.activeAxis === 'NS' ? 'North-South' : 'East-West'} Amber Clearing`
        : `${hud.signal.activeAxis === 'NS' ? 'North-South' : 'East-West'} Green Active`;

  const phaseColor =
    hud.signal.phase === 'ALL_RED'
      ? 'text-[#EF4444]'
      : hud.signal.phase === 'AMBER'
        ? 'text-[#F59E0B]'
        : 'text-[#10B981]';

  return (
    <section
      ref={sectionRef}
      id="simulator"
      className="scroll-mt-16 border-b border-slate-400/12 bg-[#070B11] py-16 lg:py-22"
    >
      <div className="mx-auto max-w-[1360px] px-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs font-medium text-[#06B6D4] tracking-wide mb-2">
              01. Live Intersection Engine
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 [text-wrap:balance]">
              Live Dhaka Intersection Simulator
            </h2>
            <p className="mt-2.5 text-sm sm:text-[15px] text-slate-400 max-w-[64ch]">
              Press keys <strong className="text-slate-200 font-semibold">1</strong> to{' '}
              <strong className="text-slate-200 font-semibold">4</strong> or click directly on any road arm to dispatch ambulances. Press{' '}
              <strong className="text-slate-200 font-semibold">Space</strong> for random dispatch.
            </p>
          </div>

          <div
            role="group"
            aria-label="Signal controller mode"
            className="inline-flex items-center p-1 rounded-lg bg-[#0D1420] border border-slate-400/15 self-start lg:self-auto"
          >
            <button
              type="button"
              onClick={() => handleModeChange('ai_cfcc')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.mode === 'ai_cfcc'
                  ? 'bg-[#06B6D4] text-[#041016]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              AI Clear-First (CFCC)
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('fixed_timer')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.mode === 'fixed_timer'
                  ? 'bg-[#EF4444] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Fixed Timer
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Interactive Canvas Stage (~66%) */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs">
              <div className="flex items-center gap-3">
                <span
                  data-testid="sim-phase-label"
                  className={`font-mono-num font-semibold ${phaseColor}`}
                >
                  {phaseText}
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-400 font-mono-num">
                  {hud.signal.phaseElapsed.toFixed(1)}s phase
                </span>
              </div>

              <div className="flex items-center gap-4 text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-mono-num text-[#10B981]">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span data-testid="sim-collisions">
                    {hud.metrics.collisionsDetected} collisions
                  </span>
                </span>
                <span className="text-slate-600">·</span>
                <span data-testid="sim-overlaps" className="font-mono-num text-slate-300">
                  {hud.metrics.overlapsDetected} overlaps
                </span>
              </div>
            </div>

            <IntersectionCanvas
              snapshotRef={snapshotRef}
              showCctvOverlay={showCctvOverlay}
              onDispatchApproach={(id) => handleDispatch(id, 1)}
            />

            {/* Decision log readout directly beneath the stage */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-400/12 pt-4 px-1">
              <p className="text-xs text-slate-300 leading-relaxed">
                <span className="text-slate-500 font-medium">Controller reasoning: </span>
                {hud.signal.lastSwitchReason}
              </p>
              <button
                type="button"
                onClick={() => setShowCctvOverlay((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-[#06B6D4] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                {showCctvOverlay ? (
                  <>
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    CCTV Overlay On
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    CCTV Overlay Off
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Control & Live CCTV Telemetry Deck (~34%) */}
          <div className="lg:col-span-4 flex flex-col gap-6 rounded-xl border border-slate-400/14 bg-[#0D1420] p-6">
            {/* Dispatch Controls */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  Dispatch Ambulances
                </h3>
                <span className="text-xs text-slate-500 font-mono-num">
                  Keys 1–4 · Space
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {APPROACH_IDS.map((id) => {
                  const meta = APPROACHES[id];
                  const r = hud.cameraReadings[id];
                  const flashing = activeKeyFlash === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleDispatch(id, 1)}
                      className={`flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        flashing
                          ? 'bg-[#06B6D4]/25 border-[#06B6D4] text-white'
                          : 'bg-[#121C2C] border-slate-400/15 hover:border-[#06B6D4]/60 text-slate-200'
                      }`}
                    >
                      <span className="text-xs font-semibold whitespace-nowrap">
                        <span className="font-mono-num text-[#06B6D4]">{id}</span>{' '}
                        {meta.shortName}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        {r.ambCount + r.pendingAmbSpawns}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleDispatchRandom}
                className="mt-2.5 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#06B6D4] text-[#041016] text-xs font-semibold hover:bg-[#22D3EE] transition-colors cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                Dispatch Random Ambulance (Space)
              </button>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleScenario('green_clear')}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-[#10B981] border border-[#10B981]/45 bg-[#10B981]/10 rounded-md hover:bg-[#10B981]/20 transition-colors cursor-pointer"
                >
                  Green-Clear Demo
                </button>
                <button
                  type="button"
                  onClick={() => handleScenario('4e_vs_1n')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-300 border border-slate-400/20 rounded-md hover:border-[#06B6D4]/60 hover:text-slate-100 transition-colors cursor-pointer"
                >
                  4 East vs 1 North
                </button>
                <button
                  type="button"
                  onClick={() => handleScenario('ns_convoy')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-300 border border-slate-400/20 rounded-md hover:border-[#06B6D4]/60 hover:text-slate-100 transition-colors cursor-pointer"
                >
                  N + S Convoy
                </button>
                <button
                  type="button"
                  onClick={() => handleScenario('four_way_surge')}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-300 border border-slate-400/20 rounded-md hover:border-[#06B6D4]/60 hover:text-slate-100 transition-colors cursor-pointer"
                >
                  4-Way Surge
                </button>
              </div>
            </div>

            {/* Playback & Speed Controls */}
            <div className="border-t border-slate-400/12 pt-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  Simulation Speed
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    aria-label={hud.paused ? 'Resume simulation' : 'Pause simulation'}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-200 border border-slate-400/20 hover:bg-white/5 cursor-pointer"
                  >
                    {hud.paused ? (
                      <>
                        <Play className="w-3 h-3" aria-hidden="true" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Pause className="w-3 h-3" aria-hidden="true" />
                        Pause
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Reset simulation"
                    className="inline-flex items-center justify-center p-1.5 rounded-md text-slate-400 border border-slate-400/20 hover:text-slate-100 hover:bg-white/5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div
                role="group"
                aria-label="Simulation speed multiplier"
                className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#090F1A]"
              >
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => handleSpeedChange(sp)}
                    className={`py-1.5 text-xs font-mono-num font-semibold rounded-md transition-colors cursor-pointer ${
                      hud.speedMultiplier === sp
                        ? 'bg-[#1E293B] text-[#06B6D4]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            {/* Traffic Density */}
            <div className="border-t border-slate-400/12 pt-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  Traffic Density
                </h3>
                <span className="text-xs text-slate-400">
                  {DENSITY_PROFILES[hud.density].label}
                </span>
              </div>
              <div
                role="group"
                aria-label="Traffic density selector"
                className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#090F1A]"
              >
                {DENSITY_OPTIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDensityChange(d)}
                    className={`py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      hud.density === d
                        ? 'bg-[#1E293B] text-slate-100'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {d === 'rush' ? 'Rush' : DENSITY_PROFILES[d].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-400/12 pt-5">
              <div className="flex items-center justify-between mb-3 gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  CCTV Axis Queue (CFCC)
                </h3>
                {(nsBr.batchCapReached || ewBr.batchCapReached) ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F59E0B]">
                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                    Batch Cap
                  </span>
                ) : (
                  <span className="text-[11px] font-mono-num text-[#06B6D4]">
                    {holdLabel}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-300">
                      North–South · {nsBr.ambCount} amb · {nsBr.maxWaitSec.toFixed(1)}s wait
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-400">
                      {hud.signal.activeAxis === 'NS' && hud.signal.phase === 'GREEN'
                        ? nsBr.ambCount > 0
                          ? 'GREEN · CLEARING'
                          : hud.signal.tailGraceRemaining > 0
                            ? 'GREEN · GRACE'
                            : 'GREEN'
                        : nsBr.ambCount > 0
                          ? `${nsBr.minBlockersAhead} ahead`
                          : 'WAIT'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#090F1A] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-transform duration-150 origin-left ${
                        hud.signal.activeAxis === 'NS' && hud.signal.phase === 'GREEN'
                          ? 'bg-[#10B981]'
                          : 'bg-[#06B6D4]'
                      }`}
                      style={{
                        transform: `scaleX(${nsBr.ambCount === 0 ? 0.02 : Math.min(1, nsBr.ambCount / maxAmbScale)})`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-300">
                      East–West · {ewBr.ambCount} amb · {ewBr.maxWaitSec.toFixed(1)}s wait
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-400">
                      {hud.signal.activeAxis === 'EW' && hud.signal.phase === 'GREEN'
                        ? ewBr.ambCount > 0
                          ? 'GREEN · CLEARING'
                          : hud.signal.tailGraceRemaining > 0
                            ? 'GREEN · GRACE'
                            : 'GREEN'
                        : ewBr.ambCount > 0
                          ? `${ewBr.minBlockersAhead} ahead`
                          : 'WAIT'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#090F1A] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-transform duration-150 origin-left ${
                        hud.signal.activeAxis === 'EW' && hud.signal.phase === 'GREEN'
                          ? 'bg-[#10B981]'
                          : 'bg-[#06B6D4]'
                      }`}
                      style={{
                        transform: `scaleX(${ewBr.ambCount === 0 ? 0.02 : Math.min(1, ewBr.ambCount / maxAmbScale)})`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Live Numeric Readouts */}
            <div className="grid grid-cols-3 gap-3 border-t border-slate-400/12 pt-5 text-left">
              <div>
                <p
                  data-testid="sim-cleared"
                  className="font-mono-num text-xl font-semibold text-slate-50"
                >
                  {hud.metrics.ambulancesCleared}
                </p>
                <p className="text-[11px] text-slate-400">Cleared</p>
              </div>
              <div>
                <p className="font-mono-num text-xl font-semibold text-[#06B6D4]">
                  {hud.metrics.avgAmbulanceWaitSec.toFixed(1)}s
                </p>
                <p className="text-[11px] text-slate-400">Avg Wait</p>
              </div>
              <div>
                <p className="font-mono-num text-xl font-semibold text-slate-50">
                  {hud.metrics.maxAmbulanceWaitSec.toFixed(1)}s
                </p>
                <p className="text-[11px] text-slate-400">Max Wait</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
