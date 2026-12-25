import {
  APPROACH_IDS,
  APPROACHES,
  DENSITY_PROFILES,
  GEOMETRY,
  PHYSICS,
  SIGNAL_TIMING,
  VEHICLE_SPECS,
  choosePriorityWaitingAxis,
  evaluateCfccGreenDecision,
  type ApproachId,
  type AxisId,
  type AxisScoreBreakdown,
  type CameraApproachReading,
  type ControllerMode,
  type SignalDecisionLog,
  type SignalPhase,
  type SignalState,
  type SimulationMetrics,
  type SimulationSnapshot,
  type SpeedMultiplier,
  type TrafficDensity,
  type Vehicle,
  type VehicleType,
} from './types';

export interface EngineOptions {
  seed?: number;
  mode?: ControllerMode;
  density?: TrafficDensity;
  speedMultiplier?: SpeedMultiplier;
  seedInitialTraffic?: boolean;
  /** Disable automatic background regular traffic spawning (useful for pure algorithm unit tests) */
  autoTraffic?: boolean;
}

const SEDAN_TINTS = ['#64748b', '#475569', '#3b82f6', '#94a3b8', '#78716c', '#0ea5e9'];
const MAX_DECISION_LOG = 8;

function oppositeAxis(axis: AxisId): AxisId {
  return axis === 'NS' ? 'EW' : 'NS';
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function pickRegularVehicleType(rng: () => number): VehicleType {
  const r = rng();
  if (r < 0.34) return 'car';
  if (r < 0.62) return 'cng';
  if (r < 0.80) return 'motorcycle';
  return 'bus';
}

function emptyAxisBreakdown(axis: AxisId): AxisScoreBreakdown {
  return {
    axis,
    ambCount: 0,
    maxWaitSec: 0,
    minLeadDistToStop: null,
    minBlockersAhead: 0,
    hasImminentAmb: false,
    regularQueue: 0,
    batchCapReached: false,
  };
}

export class DhakaIntersectionEngine {
  private rng: () => number;
  private nextVehicleId = 1;
  private nextLogId = 1;
  private simTime = 0;
  private simAccumulator = 0;
  private paused = false;
  private speedMultiplier: SpeedMultiplier;
  private mode: ControllerMode;
  private density: TrafficDensity;
  private autoTraffic: boolean;
  private cameraEnabled = true;

  private vehicles: Vehicle[] = [];
  /** Off-screen pending spawn queues per approach (ensures rapid 1-4 taps never overlap) */
  private pendingAmbQueue: Record<ApproachId, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  private spawnPulse: Record<ApproachId, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };

  private signal: SignalState;
  private pendingForcedRotation = false;
  private cameraReadings: Record<ApproachId, CameraApproachReading>;
  private metrics: SimulationMetrics;
  private decisionLog: SignalDecisionLog[] = [];

  constructor(options: EngineOptions = {}) {
    this.rng = createSeededRandom(options.seed ?? 20261224);
    this.mode = options.mode ?? 'ai_cfcc';
    this.density = options.density ?? 'rush';
    this.speedMultiplier = options.speedMultiplier ?? 1;
    this.autoTraffic = options.autoTraffic ?? true;

    this.signal = {
      activeAxis: 'NS',
      phase: 'GREEN',
      phaseElapsed: 0,
      pendingNextAxis: null,
      fixedCycleTimer: 0,
      servedAmbThisGreen: false,
      tailGraceRemaining: 0,
      holdStatusKind: 'idle',
      nsBreakdown: emptyAxisBreakdown('NS'),
      ewBreakdown: emptyAxisBreakdown('EW'),
      lastSwitchReason: 'Normal cycle active on North-South corridor.',
      cameraFallbackActive: false,
    };

    this.cameraReadings = this.createEmptyReadings();
    this.metrics = this.createEmptyMetrics();

    if (options.seedInitialTraffic ?? true) {
      this.seedInitialTraffic();
    }

    this.updateCameraReadings();
    this.updateMetricsBoxState();
  }

  private createEmptyReadings(): Record<ApproachId, CameraApproachReading> {
    const out = {} as Record<ApproachId, CameraApproachReading>;
    for (const id of APPROACH_IDS) {
      out[id] = {
        approach: id,
        ambCount: 0,
        maxWaitSec: 0,
        leadAmbDistToStop: null,
        blockingVehiclesAhead: 0,
        regularQueue: 0,
        pendingAmbSpawns: 0,
        score: 0,
        starvationUrgent: false,
      };
    }
    return out;
  }

  private createEmptyMetrics(): SimulationMetrics {
    return {
      ambulancesCleared: 0,
      activeAmbulances: 0,
      pendingAmbulances: 0,
      totalAmbulanceWaitSec: 0,
      avgAmbulanceWaitSec: 0,
      maxAmbulanceWaitSec: 0,
      regularCleared: 0,
      overlapsDetected: 0,
      collisionsDetected: 0,
      boxOccupiedBy: null,
      boxVehicleCount: 0,
    };
  }

  private pushLog(
    axis: AxisId,
    phase: SignalPhase,
    kind: SignalDecisionLog['kind'],
    reason: string
  ): void {
    this.signal.lastSwitchReason = reason;
    this.decisionLog.unshift({
      id: this.nextLogId++,
      simTime: this.simTime,
      axis,
      phase,
      kind,
      reason,
    });
    if (this.decisionLog.length > MAX_DECISION_LOG) {
      this.decisionLog.length = MAX_DECISION_LOG;
    }
  }

  public reset(options?: Partial<EngineOptions>): void {
    if (options?.seed !== undefined) this.rng = createSeededRandom(options.seed);
    if (options?.mode !== undefined) this.mode = options.mode;
    if (options?.density !== undefined) this.density = options.density;
    if (options?.speedMultiplier !== undefined) this.speedMultiplier = options.speedMultiplier;
    if (options?.autoTraffic !== undefined) this.autoTraffic = options.autoTraffic;

    this.simTime = 0;
    this.simAccumulator = 0;
    this.vehicles = [];
    this.pendingAmbQueue = { 1: 0, 2: 0, 3: 0, 4: 0 };
    this.spawnPulse = { 1: 0, 2: 0, 3: 0, 4: 0 };
    this.decisionLog = [];
    this.pendingForcedRotation = false;
    this.metrics = this.createEmptyMetrics();
    this.cameraReadings = this.createEmptyReadings();
    this.signal = {
      activeAxis: 'NS',
      phase: 'GREEN',
      phaseElapsed: 0,
      pendingNextAxis: null,
      fixedCycleTimer: 0,
      servedAmbThisGreen: false,
      tailGraceRemaining: 0,
      holdStatusKind: 'idle',
      nsBreakdown: emptyAxisBreakdown('NS'),
      ewBreakdown: emptyAxisBreakdown('EW'),
      lastSwitchReason: 'Simulation reset. North-South corridor active.',
      cameraFallbackActive: false,
    };

    if (options?.seedInitialTraffic ?? true) {
      this.seedInitialTraffic();
    }

    this.updateCameraReadings();
    this.updateMetricsBoxState();
  }

  public setMode(mode: ControllerMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.pushLog(
      this.signal.activeAxis,
      this.signal.phase,
      mode === 'ai_cfcc' ? 'preempt' : 'fixed',
      mode === 'ai_cfcc'
        ? 'Switched to Clear-First Convoy Control (CFCC).'
        : 'Switched to Traditional Fixed Timer cycle.'
    );
  }

  public setDensity(density: TrafficDensity): void {
    this.density = density;
  }

  public setSpeedMultiplier(speed: SpeedMultiplier): void {
    this.speedMultiplier = speed;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public togglePaused(): void {
    this.paused = !this.paused;
  }

  /** Simulates camera loss / fail-safe fallback testing */
  public setCameraEnabled(enabled: boolean): void {
    this.cameraEnabled = enabled;
    this.signal.cameraFallbackActive = !enabled;
  }

  /** Queue an ambulance on a specific approach (1=North, 2=East, 3=South, 4=West) */
  public queueAmbulance(approach: ApproachId, count = 1): void {
    const safeCount = Math.max(1, Math.min(8, Math.floor(count)));
    this.pendingAmbQueue[approach] += safeCount;
    this.spawnPulse[approach] = 1.0;
    // Immediately attempt placement if lane entry slot is free
    this.drainPendingAmbulances();
    this.updateCameraReadings();
  }

  /** Queue an ambulance on a random approach (Spacebar handler) */
  public queueRandomAmbulance(): ApproachId {
    const idx = Math.floor(this.rng() * APPROACH_IDS.length);
    const chosen = APPROACH_IDS[idx];
    this.queueAmbulance(chosen, 1);
    return chosen;
  }

  /** Scenario preset helper for clean judge demos */
  public triggerScenario(
    preset: '4e_vs_1n' | 'ns_convoy' | 'four_way_surge' | 'green_clear'
  ): void {
    if (preset === 'green_clear') {
      // Reproduce the exact real-world case: 1 amb rolling behind cars on GREEN lane, 4 arriving on RED lane
      const activeArm: ApproachId = this.signal.activeAxis === 'NS' ? 1 : 2;
      const redArm: ApproachId = this.signal.activeAxis === 'NS' ? 2 : 1;
      const activeLabel = APPROACHES[activeArm].shortName;
      const redLabel = APPROACHES[redArm].shortName;
      this.queueAmbulance(activeArm, 1);
      this.queueAmbulance(redArm, 4);
      this.pushLog(
        this.signal.activeAxis,
        this.signal.phase,
        'clearance',
        `Green-Clear demo: 1 amb on green ${activeLabel} clears FIRST before 4 waiting on ${redLabel}.`
      );
    } else if (preset === '4e_vs_1n') {
      this.queueAmbulance(1, 1);
      this.queueAmbulance(2, 4);
      this.pushLog(
        this.signal.activeAxis,
        this.signal.phase,
        'preempt',
        'Scenario triggered: 4 ambulances East vs 1 ambulance North.'
      );
    } else if (preset === 'ns_convoy') {
      this.queueAmbulance(1, 2);
      this.queueAmbulance(3, 2);
      this.pushLog(
        this.signal.activeAxis,
        this.signal.phase,
        'preempt',
        'Scenario triggered: Opposite North & South convoys (non-conflicting axis).'
      );
    } else {
      this.queueAmbulance(1, 2);
      this.queueAmbulance(2, 2);
      this.queueAmbulance(3, 1);
      this.queueAmbulance(4, 2);
      this.pushLog(
        this.signal.activeAxis,
        this.signal.phase,
        'preempt',
        'Scenario triggered: 4-way simultaneous ambulance surge.'
      );
    }
  }

  private seedInitialTraffic(): void {
    const profile = DENSITY_PROFILES[this.density];
    for (const approach of APPROACH_IDS) {
      const count = profile.initialQueuePerApproach;
      for (let i = 0; i < count; i++) {
        const laneIndex: 0 | 1 = (i % 2) as 0 | 1;
        const type = pickRegularVehicleType(this.rng);
        const spec = VEHICLE_SPECS[type];
        // Place neatly spaced behind the stop line inside the visible road
        const row = Math.floor(i / 2);
        const s = GEOMETRY.STOP_LINE_S - spec.length / 2 - 2.0 - row * 11.5;
        if (s > GEOMETRY.SPAWN_S + spec.length && this.isPositionClear(approach, laneIndex, s, spec.length)) {
          this.vehicles.push(this.createVehicle(type, approach, laneIndex, s, 0));
        }
      }
    }
  }

  private createVehicle(
    type: VehicleType,
    approach: ApproachId,
    laneIndex: 0 | 1,
    s: number,
    initialSpeed: number
  ): Vehicle {
    const spec = VEHICLE_SPECS[type];
    const tintIndex = Math.floor(this.rng() * SEDAN_TINTS.length);
    return {
      id: this.nextVehicleId++,
      type,
      approach,
      laneIndex,
      s,
      v: initialSpeed,
      a: 0,
      length: spec.length,
      width: spec.width,
      cruiseSpeed: spec.cruiseSpeed,
      maxAccel: spec.maxAccel,
      comfortDecel: spec.comfortDecel,
      maxDecel: spec.maxDecel,
      bodyColor: type === 'car' ? SEDAN_TINTS[tintIndex] : spec.bodyColor,
      braking: false,
      committed: false,
      detectedTime: 0,
      waitTime: 0,
      clearedBox: false,
      inCameraZone: s >= GEOMETRY.CAM_START_S && s <= GEOMETRY.CAM_END_S,
      tintIndex,
    };
  }

  private getLaneVehiclesSorted(approach: ApproachId, laneIndex: 0 | 1): Vehicle[] {
    return this.vehicles
      .filter((v) => v.approach === approach && v.laneIndex === laneIndex)
      .sort((a, b) => b.s - a.s); // Front-most vehicle first
  }

  private isPositionClear(
    approach: ApproachId,
    laneIndex: 0 | 1,
    s: number,
    length: number,
    minGap: number = PHYSICS.SPAWN_CLEARANCE_GAP
  ): boolean {
    const half = length / 2;
    for (const v of this.vehicles) {
      if (v.approach !== approach || v.laneIndex !== laneIndex) continue;
      const dist = Math.abs(v.s - s) - (v.length / 2 + half);
      if (dist < minGap) return false;
    }
    return true;
  }

  private chooseLaneForSpawn(approach: ApproachId, type: VehicleType): 0 | 1 | null {
    const spec = VEHICLE_SPECS[type];
    const spawnS = GEOMETRY.SPAWN_S;

    // Count vehicles in camera/approach zone per lane for smart lane choice
    const countLane = (lane: 0 | 1) =>
      this.vehicles.filter(
        (v) => v.approach === approach && v.laneIndex === lane && v.s < GEOMETRY.STOP_LINE_S + 2
      ).length;

    const clear0 = this.isPositionClear(approach, 0, spawnS, spec.length);
    const clear1 = this.isPositionClear(approach, 1, spawnS, spec.length);

    if (!clear0 && !clear1) return null;
    if (clear0 && !clear1) return 0;
    if (!clear0 && clear1) return 1;

    const q0 = countLane(0);
    const q1 = countLane(1);

    if (type === 'ambulance') {
      // Ambulances choose the lane with fewer vehicles blocking ahead (tie -> inner fast lane 0)
      return q0 <= q1 ? 0 : 1;
    }
    if (type === 'bus' || type === 'cng') {
      // Heavy/slow Dhaka vehicles prefer outer curb lane (1) when not heavily overloaded
      return q1 <= q0 + 1 ? 1 : 0;
    }
    return q0 <= q1 ? 0 : 1;
  }

  private drainPendingAmbulances(): void {
    for (const approach of APPROACH_IDS) {
      while (this.pendingAmbQueue[approach] > 0) {
        const lane = this.chooseLaneForSpawn(approach, 'ambulance');
        if (lane === null) break;
        const spec = VEHICLE_SPECS.ambulance;
        const isGreen =
          this.signal.phase === 'GREEN' &&
          this.signal.activeAxis === APPROACHES[approach].axis;
        const initialV = isGreen ? spec.cruiseSpeed * 0.72 : spec.cruiseSpeed * 0.45;
        // Start slightly inside spawn so camera detects quickly while staying cleanly behind viewport edge
        this.vehicles.push(this.createVehicle('ambulance', approach, lane, GEOMETRY.SPAWN_S, initialV));
        this.pendingAmbQueue[approach] -= 1;
      }
    }
  }

  private spawnBackgroundTraffic(dt: number): void {
    if (!this.autoTraffic) return;
    const profile = DENSITY_PROFILES[this.density];
    const pSpawn = profile.arrivalRatePerApproach * dt;

    for (const approach of APPROACH_IDS) {
      // Do not overcrowd an approach beyond its physical queue limit
      const queuedCount = this.vehicles.filter(
        (v) => v.approach === approach && v.s < GEOMETRY.STOP_LINE_S + 2
      ).length;
      if (queuedCount >= profile.maxQueuedPerApproach) continue;

      if (this.rng() < pSpawn) {
        const type = pickRegularVehicleType(this.rng);
        const lane = this.chooseLaneForSpawn(approach, type);
        if (lane !== null) {
          const spec = VEHICLE_SPECS[type];
          this.vehicles.push(
            this.createVehicle(type, approach, lane, GEOMETRY.SPAWN_S, spec.cruiseSpeed * 0.65)
          );
        }
      }
    }
  }

  /** Advance simulation by real frame delta seconds, sub-stepping at FIXED_DT for determinism */
  public step(realDt: number): void {
    if (this.paused) return;
    const clampedRealDt = Math.min(Math.max(realDt, 0), 0.05);

    // Decay spawn pulse visuals smoothly in real time
    for (const id of APPROACH_IDS) {
      this.spawnPulse[id] = Math.max(0, this.spawnPulse[id] - clampedRealDt * 2.2);
    }

    this.simAccumulator += clampedRealDt * this.speedMultiplier;

    let steps = 0;
    const maxStepsPerCall = 12;
    while (this.simAccumulator >= PHYSICS.FIXED_DT && steps < maxStepsPerCall) {
      this.fixedTick(PHYSICS.FIXED_DT);
      this.simAccumulator -= PHYSICS.FIXED_DT;
      steps++;
    }
  }

  /** Run exactly N fixed ticks (useful for deterministic headless testing) */
  public stepTicks(count: number): void {
    for (let i = 0; i < count; i++) {
      this.fixedTick(PHYSICS.FIXED_DT);
    }
  }

  private fixedTick(dt: number): void {
    this.simTime += dt;

    // 1. Drain queued ambulances cleanly & spawn regular traffic
    this.drainPendingAmbulances();
    this.spawnBackgroundTraffic(dt);

    // 2. Refresh CCTV camera observations (strictly visible zone only)
    this.updateCameraReadings();

    // 3. Evaluate Signal Controller (CFCC AI vs Fixed Timer) + Safe Interlock
    this.updateSignalController(dt);

    // 4. Refresh box occupancy before moving vehicles
    this.updateMetricsBoxState();

    // 5. Integrate IDM car-following physics + dilemma-zone stop line + hard overlap clamp
    this.updateVehiclesPhysics(dt);

    // 6. Verify invariants (overlaps === 0, perpendicular collisions === 0)
    this.verifySafetyInvariants();

    // 7. Recompute CCTV readings & metrics after movement
    this.updateCameraReadings();
    this.updateMetricsBoxState();
  }

  private isVehicleInConflictBox(v: Vehicle, margin = 0.0): boolean {
    const half = v.length / 2;
    return v.s + half > GEOMETRY.BOX_IN_S - margin && v.s - half < GEOMETRY.BOX_OUT_S + margin;
  }

  private getConflictBoxAxes(margin = 0.35): { ns: number; ew: number } {
    let ns = 0;
    let ew = 0;
    for (const v of this.vehicles) {
      if (this.isVehicleInConflictBox(v, margin)) {
        if (APPROACHES[v.approach].axis === 'NS') ns++;
        else ew++;
      }
    }
    return { ns, ew };
  }

  private updateCameraReadings(): void {
    const readings = this.createEmptyReadings();

    for (const approach of APPROACH_IDS) {
      const r = readings[approach];
      r.pendingAmbSpawns = this.pendingAmbQueue[approach];

      if (!this.cameraEnabled) continue;

      const ambsInZone: Vehicle[] = [];
      let leadAmbDist: number | null = null;
      let leadAmbS = -Infinity;
      let leadAmbLane: 0 | 1 = 0;

      for (const v of this.vehicles) {
        const front = v.s + v.length / 2;
        const inZone =
          v.approach === approach &&
          front >= GEOMETRY.CAM_START_S &&
          front <= GEOMETRY.STOP_LINE_S + PHYSICS.COMMIT_TOLERANCE;

        if (v.approach === approach) {
          v.inCameraZone = inZone;
        }

        if (!inZone) continue;

        if (v.type === 'ambulance') {
          ambsInZone.push(v);
          r.ambCount += 1;
          if (v.detectedTime > r.maxWaitSec) r.maxWaitSec = v.detectedTime;
          const distToStop = Math.max(0, GEOMETRY.STOP_LINE_S - front);
          if (leadAmbDist === null || distToStop < leadAmbDist) {
            leadAmbDist = distToStop;
            leadAmbS = v.s;
            leadAmbLane = v.laneIndex;
          }
        } else {
          r.regularQueue += 1;
        }
      }

      if (ambsInZone.length > 0) {
        // Count regular vehicles physically between the leading ambulance and the stop line in its lane
        let blockers = 0;
        for (const v of this.vehicles) {
          if (
            v.approach === approach &&
            v.laneIndex === leadAmbLane &&
            v.type !== 'ambulance' &&
            v.s > leadAmbS &&
            v.s <= GEOMETRY.STOP_LINE_S + PHYSICS.COMMIT_TOLERANCE
          ) {
            blockers++;
          }
        }
        r.blockingVehiclesAhead = blockers;
        r.leadAmbDistToStop = leadAmbDist;
      }

      r.score = r.ambCount * 100 + r.maxWaitSec;
      r.starvationUrgent =
        r.ambCount > 0 && r.maxWaitSec >= SIGNAL_TIMING.MAX_BATCH_GREEN_HOLD;
    }

    this.cameraReadings = readings;

    // Aggregate NS (1 + 3) and EW (2 + 4) axis breakdowns
    this.signal.nsBreakdown = this.aggregateAxisBreakdown('NS', [1, 3]);
    this.signal.ewBreakdown = this.aggregateAxisBreakdown('EW', [2, 4]);
  }

  private aggregateAxisBreakdown(
    axis: AxisId,
    arms: [ApproachId, ApproachId]
  ): AxisScoreBreakdown {
    const a = this.cameraReadings[arms[0]];
    const b = this.cameraReadings[arms[1]];
    const ambCount = a.ambCount + b.ambCount;
    const maxWaitSec = Math.max(a.maxWaitSec, b.maxWaitSec);
    const regularQueue = a.regularQueue + b.regularQueue;

    // Best (fewest blockers & closest) leading ambulance across both arms on this axis
    let minBlockers = Infinity;
    let minLeadDist: number | null = null;
    if (a.ambCount > 0) {
      minBlockers = Math.min(minBlockers, a.blockingVehiclesAhead);
      if (a.leadAmbDistToStop !== null) {
        minLeadDist = minLeadDist === null ? a.leadAmbDistToStop : Math.min(minLeadDist, a.leadAmbDistToStop);
      }
    }
    if (b.ambCount > 0) {
      minBlockers = Math.min(minBlockers, b.blockingVehiclesAhead);
      if (b.leadAmbDistToStop !== null) {
        minLeadDist = minLeadDist === null ? b.leadAmbDistToStop : Math.min(minLeadDist, b.leadAmbDistToStop);
      }
    }
    if (!Number.isFinite(minBlockers)) minBlockers = 0;

    const hasImminentAmb =
      minLeadDist !== null && minLeadDist <= SIGNAL_TIMING.IMMINENT_DIST_M;
    const isActiveAxis = this.signal.activeAxis === axis && this.signal.phase === 'GREEN';
    const otherAxisCount =
      axis === 'NS'
        ? this.cameraReadings[2].ambCount + this.cameraReadings[4].ambCount
        : this.cameraReadings[1].ambCount + this.cameraReadings[3].ambCount;
    const batchCapReached =
      isActiveAxis &&
      ambCount > 0 &&
      otherAxisCount > 0 &&
      this.signal.phaseElapsed >= SIGNAL_TIMING.MAX_BATCH_GREEN_HOLD;

    return {
      axis,
      ambCount,
      maxWaitSec,
      minLeadDistToStop: minLeadDist,
      minBlockersAhead: minBlockers,
      hasImminentAmb,
      regularQueue,
      batchCapReached,
    };
  }

  private initiateAxisSwitch(nextAxis: AxisId, kind: SignalDecisionLog['kind'], reason: string): void {
    if (this.signal.phase !== 'GREEN' || this.signal.activeAxis === nextAxis) return;
    this.signal.phase = 'AMBER';
    this.signal.phaseElapsed = 0;
    this.signal.pendingNextAxis = nextAxis;
    this.signal.servedAmbThisGreen = false;
    this.signal.tailGraceRemaining = 0;
    this.pushLog(this.signal.activeAxis, 'AMBER', kind, reason);
  }

  private updateSignalController(dt: number): void {
    this.signal.phaseElapsed += dt;
    this.signal.fixedCycleTimer += dt;

    // Mandatory AMBER clearance interval
    if (this.signal.phase === 'AMBER') {
      if (this.signal.phaseElapsed >= SIGNAL_TIMING.AMBER_DURATION) {
        this.signal.phase = 'ALL_RED';
        this.signal.phaseElapsed = 0;
      }
      return;
    }

    // Mandatory ALL-RED intergreen interval: NEVER release cross traffic until box is physically empty
    if (this.signal.phase === 'ALL_RED') {
      const box = this.getConflictBoxAxes(0.45);
      const boxEmpty = box.ns === 0 && box.ew === 0;
      if (this.signal.phaseElapsed >= SIGNAL_TIMING.ALL_RED_MIN_DURATION && boxEmpty) {
        let target = this.signal.pendingNextAxis ?? oppositeAxis(this.signal.activeAxis);

        // Fresh convoy evaluation right when releasing green, EXCEPT when honoring a forced batch-cap rotation
        if (this.mode === 'ai_cfcc' && this.cameraEnabled) {
          if (this.pendingForcedRotation) {
            this.pushLog(
              target,
              'GREEN',
              'starvation',
              `Fairness rotation released ${target === 'EW' ? 'East-West' : 'North-South'} to prevent starvation.`
            );
          } else {
            const ns = this.signal.nsBreakdown;
            const ew = this.signal.ewBreakdown;
            if (ns.ambCount > 0 || ew.ambCount > 0) {
              const pick = choosePriorityWaitingAxis(ns, ew, target);
              target = pick.winner;
              this.pushLog(target, 'GREEN', 'preempt', `Released ${target === 'EW' ? 'East-West' : 'North-South'}: ${pick.rationale}`);
            }
          }
        }
        this.pendingForcedRotation = false;

        this.signal.activeAxis = target;
        this.signal.phase = 'GREEN';
        this.signal.phaseElapsed = 0;
        this.signal.pendingNextAxis = null;
        this.signal.fixedCycleTimer = 0;
        this.signal.servedAmbThisGreen = false;
        this.signal.tailGraceRemaining = 0;
      }
      return;
    }

    // GREEN phase decision logic
    const active = this.signal.activeAxis;
    const other = oppositeAxis(active);
    const activeBr = active === 'NS' ? this.signal.nsBreakdown : this.signal.ewBreakdown;
    const otherBr = other === 'NS' ? this.signal.nsBreakdown : this.signal.ewBreakdown;
    const otherLabel = other === 'NS' ? 'North-South' : 'East-West';

    // Mode 1: Traditional Fixed Timer (ignores CCTV emergency detection)
    if (this.mode === 'fixed_timer' || !this.cameraEnabled) {
      this.signal.holdStatusKind = 'fixed';
      if (this.signal.phaseElapsed >= SIGNAL_TIMING.FIXED_GREEN_DURATION) {
        const reason = !this.cameraEnabled
          ? `Fail-safe fallback: CCTV offline, rotating to ${otherLabel}.`
          : `Fixed timer expired (${SIGNAL_TIMING.FIXED_GREEN_DURATION}s). Rotating to ${otherLabel}.`;
        this.initiateAxisSwitch(other, 'fixed', reason);
      }
      return;
    }

    // Track whether this GREEN phase is actively clearing ambulances & refresh tail grace timer
    if (activeBr.ambCount > 0) {
      this.signal.servedAmbThisGreen = true;
      this.signal.tailGraceRemaining = SIGNAL_TIMING.GREEN_TAIL_GRACE;
    } else if (this.signal.servedAmbThisGreen && this.signal.tailGraceRemaining > 0) {
      this.signal.tailGraceRemaining = Math.max(0, this.signal.tailGraceRemaining - dt);
    }

    // Mode 2: Clear-First Convoy Control (CFCC) — single shared source of truth
    const decision = evaluateCfccGreenDecision({
      active: activeBr,
      other: otherBr,
      phaseElapsed: this.signal.phaseElapsed,
      servedAmbThisGreen: this.signal.servedAmbThisGreen,
      tailGraceRemaining: this.signal.tailGraceRemaining,
    });

    this.signal.holdStatusKind = decision.holdKind;
    this.signal.lastSwitchReason = decision.reason;

    if (decision.action === 'SWITCH') {
      this.pendingForcedRotation = decision.holdKind === 'batch_cap_rotate';
      this.initiateAxisSwitch(other, decision.logKind, decision.reason);
    }
  }

  private computeIdmAcceleration(
    v: Vehicle,
    gap: number,
    deltaV: number,
    minGap: number = PHYSICS.IDM_MIN_GAP
  ): number {
    const v0 = v.cruiseSpeed;
    const freeRoadTerm = 1 - Math.pow(Math.max(0, v.v) / Math.max(v0, 0.1), 4);
    if (!Number.isFinite(gap)) {
      return v.maxAccel * freeRoadTerm;
    }
    const safeGap = Math.max(gap, 0.15);
    const sStar =
      minGap +
      Math.max(
        0,
        v.v * PHYSICS.IDM_TIME_HEADWAY +
          (v.v * deltaV) / (2 * Math.sqrt(v.maxAccel * v.comfortDecel))
      );
    const interactionTerm = Math.pow(sStar / safeGap, 2);
    const rawA = v.maxAccel * (freeRoadTerm - interactionTerm);
    return Math.max(-v.maxDecel, Math.min(v.maxAccel, rawA));
  }

  private updateVehiclesPhysics(dt: number): void {
    const boxAxes = this.getConflictBoxAxes(0.2);

    for (const approach of APPROACH_IDS) {
      const axis = APPROACHES[approach].axis;
      const axisSignal: SignalPhase =
        this.signal.activeAxis === axis ? this.signal.phase : 'ALL_RED';
      const perpInBox = axis === 'NS' ? boxAxes.ew > 0 : boxAxes.ns > 0;

      for (const laneIndex of [0, 1] as const) {
        const laneVehicles = this.getLaneVehiclesSorted(approach, laneIndex);

        // Pass 1: Compute IDM accelerations and integrate forward
        for (let i = 0; i < laneVehicles.length; i++) {
          const v = laneVehicles[i];
          const frontBumper = v.s + v.length / 2;

          // Mark committed once front bumper crosses stop-line commit tolerance
          if (!v.committed && frontBumper > GEOMETRY.STOP_LINE_S + PHYSICS.COMMIT_TOLERANCE) {
            v.committed = true;
          }

          // Update CCTV wait/detection timers strictly before crossing stop line
          if (!v.committed && frontBumper >= GEOMETRY.CAM_START_S) {
            v.detectedTime += dt;
            if (v.v < 1.2) {
              v.waitTime += dt;
            }
          }

          // Determine leader obstacle (physical vehicle ahead in same lane)
          let leaderGap = Infinity;
          let leaderDeltaV = 0;
          if (i > 0) {
            const leader = laneVehicles[i - 1];
            leaderGap = leader.s - leader.length / 2 - frontBumper;
            leaderDeltaV = v.v - leader.v;
          }

          let a = this.computeIdmAcceleration(v, leaderGap, leaderDeltaV);

          // Determine stop-line signal obstacle for uncommitted vehicles
          if (!v.committed) {
            const distToStop = GEOMETRY.STOP_LINE_S - frontBumper;
            let mustStopAtLine = false;

            if (axisSignal === 'ALL_RED') {
              mustStopAtLine = true;
            } else if (axisSignal === 'AMBER') {
              // Dilemma-zone physics: stop safely if stopping distance fits before line
              const dStop =
                (v.v * v.v) / (2 * v.comfortDecel) + v.v * PHYSICS.REACTION_TIME;
              mustStopAtLine = distToStop >= dStop - 0.25 || v.v < 1.2;
            } else if (perpInBox && distToStop >= -0.2) {
              // Hard failsafe interlock: never enter conflict box while perpendicular car is inside
              mustStopAtLine = true;
            }

            if (mustStopAtLine && distToStop >= -0.6) {
              const virtualGap = Math.max(0.05, distToStop);
              // Use tight stop-line min gap (0.4m) so cars queue flush behind the painted stop bar
              const stopA = this.computeIdmAcceleration(v, virtualGap, v.v, 0.35);
              a = Math.min(a, stopA);
              // Force smooth full stop when creeping right at stop bar
              if (distToStop < 0.75 && v.v < 1.4) {
                a = Math.min(a, -v.comfortDecel);
              }
            }
          }

          // Boost priority clearance slightly once committed or on active green ambulance corridor
          v.a = a;
          v.braking = a < -0.6;
          v.v = Math.max(0, Math.min(v.cruiseSpeed, v.v + a * dt));
          v.s += v.v * dt;

          // Prevent uncommitted bumper creep over the stop line when stopped at red
          if (
            !v.committed &&
            (axisSignal === 'ALL_RED' || (axisSignal === 'AMBER' && v.v < 0.4) || perpInBox)
          ) {
            const maxFront = GEOMETRY.STOP_LINE_S;
            if (v.s + v.length / 2 > maxFront) {
              v.s = maxFront - v.length / 2;
              v.v = 0;
              v.braking = true;
            }
          }
        }

        // Pass 2: Hard non-overlap positional clamp invariant (front-to-back)
        for (let i = 1; i < laneVehicles.length; i++) {
          const leader = laneVehicles[i - 1];
          const follower = laneVehicles[i];
          const maxAllowedS =
            leader.s - leader.length / 2 - follower.length / 2 - PHYSICS.HARD_MIN_GAP;
          if (follower.s > maxAllowedS) {
            follower.s = maxAllowedS;
            follower.v = Math.min(follower.v, Math.max(0, leader.v));
            follower.braking = true;
          }
        }

        // Record clearing metrics when rear bumper leaves the conflict box
        for (const v of laneVehicles) {
          if (!v.clearedBox && v.s - v.length / 2 > GEOMETRY.BOX_OUT_S) {
            v.clearedBox = true;
            if (v.type === 'ambulance') {
              this.metrics.ambulancesCleared += 1;
              this.metrics.totalAmbulanceWaitSec += v.detectedTime;
              if (v.detectedTime > this.metrics.maxAmbulanceWaitSec) {
                this.metrics.maxAmbulanceWaitSec = v.detectedTime;
              }
              this.metrics.avgAmbulanceWaitSec =
                this.metrics.totalAmbulanceWaitSec / this.metrics.ambulancesCleared;
            } else {
              this.metrics.regularCleared += 1;
            }
          }
        }
      }
    }

    // Remove vehicles cleanly after despawn coordinate
    this.vehicles = this.vehicles.filter((v) => v.s <= GEOMETRY.DESPAWN_S);
  }

  private verifySafetyInvariants(): void {
    // 1. Check same-lane longitudinal overlap
    for (const approach of APPROACH_IDS) {
      for (const laneIndex of [0, 1] as const) {
        const sorted = this.getLaneVehiclesSorted(approach, laneIndex);
        for (let i = 1; i < sorted.length; i++) {
          const leader = sorted[i - 1];
          const follower = sorted[i];
          const bumperGap =
            leader.s - leader.length / 2 - (follower.s + follower.length / 2);
          if (bumperGap < -0.01) {
            this.metrics.overlapsDetected += 1;
          }
        }
      }
    }

    // 2. Check cross-axis simultaneous occupancy inside conflict box
    const box = this.getConflictBoxAxes(-0.2);
    if (box.ns > 0 && box.ew > 0) {
      this.metrics.collisionsDetected += 1;
    }
  }

  private updateMetricsBoxState(): void {
    const box = this.getConflictBoxAxes(0.2);
    this.metrics.boxVehicleCount = box.ns + box.ew;
    if (box.ns > 0 && box.ew === 0) this.metrics.boxOccupiedBy = 'NS';
    else if (box.ew > 0 && box.ns === 0) this.metrics.boxOccupiedBy = 'EW';
    else this.metrics.boxOccupiedBy = null;

    this.metrics.activeAmbulances = this.vehicles.filter(
      (v) => v.type === 'ambulance' && !v.clearedBox
    ).length;
    this.metrics.pendingAmbulances =
      this.pendingAmbQueue[1] +
      this.pendingAmbQueue[2] +
      this.pendingAmbQueue[3] +
      this.pendingAmbQueue[4];
  }

  public getSnapshot(): SimulationSnapshot {
    return {
      simTime: this.simTime,
      paused: this.paused,
      speedMultiplier: this.speedMultiplier,
      mode: this.mode,
      density: this.density,
      cameraReadings: {
        1: { ...this.cameraReadings[1] },
        2: { ...this.cameraReadings[2] },
        3: { ...this.cameraReadings[3] },
        4: { ...this.cameraReadings[4] },
      },
      signal: {
        ...this.signal,
        nsBreakdown: { ...this.signal.nsBreakdown },
        ewBreakdown: { ...this.signal.ewBreakdown },
      },
      vehicles: this.vehicles,
      metrics: { ...this.metrics },
      decisionLog: this.decisionLog,
      lastSpawnPulse: { ...this.spawnPulse },
    };
  }
}
