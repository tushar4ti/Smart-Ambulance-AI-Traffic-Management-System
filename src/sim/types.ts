/**
 * Core types, physical SI constants, and Dhaka Left-Hand Traffic (LHT) geometry.
 * All distances are in meters (m), speeds in m/s, accelerations in m/s^2, times in s.
 */

export type ApproachId = 1 | 2 | 3 | 4;
// 1 = North (travels South +y), 2 = East (travels West -x),
// 3 = South (travels North -y), 4 = West (travels East +x)

export type AxisId = 'NS' | 'EW';
export type SignalPhase = 'GREEN' | 'AMBER' | 'ALL_RED';
export type ControllerMode = 'ai_cfcc' | 'fixed_timer';
export type TrafficDensity = 'low' | 'moderate' | 'rush' | 'gridlock';
export type SpeedMultiplier = 0.5 | 1 | 2;
export type VehicleType = 'ambulance' | 'car' | 'cng' | 'bus' | 'motorcycle';

export interface ApproachMeta {
  id: ApproachId;
  keyLabel: string;
  name: string;
  shortName: string;
  directionLabel: string;
  axis: AxisId;
  /** Unit vector pointing in direction of vehicle travel */
  dx: number;
  dy: number;
  /** Unit vector pointing to the driver's LEFT (used for LHT lane offsets) */
  leftX: number;
  leftY: number;
}

/**
 * Verified Left-Hand Traffic (LHT) coordinate frame (North-up screen: +x East, +y South):
 * - Lane 1 (North -> South, traveling +y): driver's left is +x (East / screen right)
 * - Lane 2 (East -> West, traveling -x): driver's left is +y (South / screen bottom)
 * - Lane 3 (South -> North, traveling -y): driver's left is -x (West / screen left)
 * - Lane 4 (West -> East, traveling +x): driver's left is -y (North / screen top)
 *
 * Sanity check: Opposing vehicles always pass on each other's RIGHT side.
 */
export const APPROACHES: Record<ApproachId, ApproachMeta> = {
  1: {
    id: 1,
    keyLabel: '1',
    name: 'North Approach',
    shortName: 'North',
    directionLabel: 'North → South',
    axis: 'NS',
    dx: 0,
    dy: 1,
    leftX: 1,
    leftY: 0,
  },
  2: {
    id: 2,
    keyLabel: '2',
    name: 'East Approach',
    shortName: 'East',
    directionLabel: 'East → West',
    axis: 'EW',
    dx: -1,
    dy: 0,
    leftX: 0,
    leftY: 1,
  },
  3: {
    id: 3,
    keyLabel: '3',
    name: 'South Approach',
    shortName: 'South',
    directionLabel: 'South → North',
    axis: 'NS',
    dx: 0,
    dy: -1,
    leftX: -1,
    leftY: 0,
  },
  4: {
    id: 4,
    keyLabel: '4',
    name: 'West Approach',
    shortName: 'West',
    directionLabel: 'West → East',
    axis: 'EW',
    dx: 1,
    dy: 0,
    leftX: 0,
    leftY: -1,
  },
};

export const APPROACH_IDS: readonly ApproachId[] = [1, 2, 3, 4];

/** Physical road & intersection geometry (meters) */
export const GEOMETRY = {
  /** World extent from center (0,0) to viewport edge (meters) */
  WORLD_HALF_SPAN: 52,
  /** Off-screen spawn and despawn travel coordinates along approach axis */
  SPAWN_S: -60,
  DESPAWN_S: 62,
  /** Lane width and central median separator */
  LANE_WIDTH: 3.5,
  MEDIAN_WIDTH: 1.0,
  /** Half carriageway width = 2 lanes (7.0m) + half median (0.5m) = 7.5m */
  ROAD_HALF_WIDTH: 7.5,
  /** Lateral offset from road centerline to center of each inbound LHT lane */
  LANE_CENTER_OFFSET_MEDIAN: 0.5 + 1.75, // 2.25m left of center (laneIndex = 0: fast/inner lane)
  LANE_CENTER_OFFSET_CURB: 0.5 + 3.5 + 1.75, // 5.75m left of center (laneIndex = 1: curb/outer lane)
  /** Central conflict box boundaries along s */
  BOX_IN_S: -7.5,
  BOX_OUT_S: 7.5,
  /** Stop line setback (crosswalk 3.0m + buffer 1.0m) */
  STOP_LINE_S: -11.5,
  /** Overhead CCTV camera detection zone along approach axis (covers entire visible arm) */
  CAM_START_S: -53.5,
  CAM_END_S: -11.5,
  /** Rounded sidewalk curb radius */
  CURB_RADIUS: 6.0,
} as const;

export const PHYSICS = {
  /** Fixed internal integration step for zero-tunneling determinism at 0.5x/1x/2x */
  FIXED_DT: 1 / 60,
  /** Minimum desired static bumper-to-bumper gap in meters */
  IDM_MIN_GAP: 2.2,
  /** Desired time headway in seconds */
  IDM_TIME_HEADWAY: 1.15,
  /** Hard safety clamp gap preventing any physical overlap under all conditions */
  HARD_MIN_GAP: 1.0,
  /** Hard entry headway needed before releasing a vehicle from the pending spawn buffer */
  SPAWN_CLEARANCE_GAP: 3.2,
  /** Driver reaction time for dilemma-zone amber stop/commit calculation */
  REACTION_TIME: 0.35,
  /** Tolerance past stop line where a vehicle is considered committed to clear */
  COMMIT_TOLERANCE: 0.65,
} as const;

export const SIGNAL_TIMING = {
  /** Mandatory amber clearance interval (seconds) */
  AMBER_DURATION: 2.4,
  /** Mandatory minimum all-red clearance interval (extends dynamically until box is empty) */
  ALL_RED_MIN_DURATION: 1.5,
  /** Minimum green time before preempting an empty-of-ambulances axis */
  MIN_GREEN_DURATION: 3.0,
  /** Faster preemption when active axis has zero ambulances AND zero regular cars queued */
  MIN_GREEN_EMPTY_AXIS: 1.8,
  /** Grace hold after the last green-lane ambulance crosses, catching tail ambulances entering frame */
  GREEN_TAIL_GRACE: 1.6,
  /** Maximum batch green hold while an opposing ambulance is waiting (prevents starvation) */
  MAX_BATCH_GREEN_HOLD: 22.0,
  /** Hard safety ceiling when an imminent ambulance stalls physically during extreme gridlock */
  HARD_STALL_CAP: 32.0,
  /** Distance from stop line within which an ambulance is considered imminent / actively rolling out */
  IMMINENT_DIST_M: 20.0,
  /** Fixed-timer green phase duration (seconds) */
  FIXED_GREEN_DURATION: 11.0,
  /** Normal-traffic green duration before adaptive idle rotation */
  IDLE_CYCLE_GREEN: 10.0,
} as const;

export interface VehicleSpec {
  length: number;
  width: number;
  cruiseSpeed: number;
  maxAccel: number;
  comfortDecel: number;
  maxDecel: number;
  bodyColor: string;
  accentColor: string;
  label: string;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  ambulance: {
    length: 5.4,
    width: 2.15,
    cruiseSpeed: 14.5,
    maxAccel: 3.6,
    comfortDecel: 4.2,
    maxDecel: 7.5,
    bodyColor: '#f8fafc',
    accentColor: '#ef4444',
    label: 'Ambulance',
  },
  car: {
    length: 4.4,
    width: 1.85,
    cruiseSpeed: 10.5,
    maxAccel: 2.4,
    comfortDecel: 3.4,
    maxDecel: 6.5,
    bodyColor: '#64748b',
    accentColor: '#94a3b8',
    label: 'Sedan',
  },
  cng: {
    length: 2.8,
    width: 1.4,
    cruiseSpeed: 8.8,
    maxAccel: 2.6,
    comfortDecel: 3.6,
    maxDecel: 6.2,
    bodyColor: '#16a34a',
    accentColor: '#86efac',
    label: 'CNG Auto',
  },
  bus: {
    length: 9.2,
    width: 2.45,
    cruiseSpeed: 8.0,
    maxAccel: 1.5,
    comfortDecel: 2.6,
    maxDecel: 5.5,
    bodyColor: '#d97706',
    accentColor: '#fde68a',
    label: 'City Bus',
  },
  motorcycle: {
    length: 2.1,
    width: 0.85,
    cruiseSpeed: 11.5,
    maxAccel: 3.2,
    comfortDecel: 4.0,
    maxDecel: 7.0,
    bodyColor: '#38bdf8',
    accentColor: '#e0f2fe',
    label: 'Motorcycle',
  },
};

export interface DensityProfile {
  label: string;
  /** Spawn probability rate (vehicles per second per approach across both lanes) */
  arrivalRatePerApproach: number;
  /** Initial vehicles seeded gently per approach so the intersection starts alive */
  initialQueuePerApproach: number;
  maxQueuedPerApproach: number;
}

export const DENSITY_PROFILES: Record<TrafficDensity, DensityProfile> = {
  low: {
    label: 'Low',
    arrivalRatePerApproach: 0.16,
    initialQueuePerApproach: 1,
    maxQueuedPerApproach: 6,
  },
  moderate: {
    label: 'Moderate',
    arrivalRatePerApproach: 0.30,
    initialQueuePerApproach: 2,
    maxQueuedPerApproach: 9,
  },
  rush: {
    label: 'Rush Hour',
    arrivalRatePerApproach: 0.46,
    initialQueuePerApproach: 4,
    maxQueuedPerApproach: 12,
  },
  gridlock: {
    label: 'Gridlock',
    arrivalRatePerApproach: 0.65,
    initialQueuePerApproach: 6,
    maxQueuedPerApproach: 14,
  },
};

export interface Vehicle {
  id: number;
  type: VehicleType;
  approach: ApproachId;
  /** 0 = inner/median lane, 1 = outer/curb lane */
  laneIndex: 0 | 1;
  /** 1D position of vehicle center along its travel axis (meters) */
  s: number;
  /** Current forward velocity (m/s) */
  v: number;
  /** Last applied acceleration (m/s^2) */
  a: number;
  length: number;
  width: number;
  cruiseSpeed: number;
  maxAccel: number;
  comfortDecel: number;
  maxDecel: number;
  bodyColor: string;
  /** Braking light active */
  braking: boolean;
  /** True once front bumper committed past stop line */
  committed: boolean;
  /** Time spent inside the CCTV detection zone (only observed once in zone) */
  detectedTime: number;
  /** Accumulated stationary/low-speed wait time inside detection zone */
  waitTime: number;
  /** True once counted as having cleared the intersection box */
  clearedBox: boolean;
  /** Whether currently detected inside camera zone */
  inCameraZone: boolean;
  /** Visual tint variation for regular sedans */
  tintIndex: number;
}

export interface CameraApproachReading {
  approach: ApproachId;
  ambCount: number;
  maxWaitSec: number;
  leadAmbDistToStop: number | null;
  blockingVehiclesAhead: number;
  regularQueue: number;
  pendingAmbSpawns: number;
  score: number;
  starvationUrgent: boolean;
}

export interface AxisScoreBreakdown {
  axis: AxisId;
  ambCount: number;
  maxWaitSec: number;
  minLeadDistToStop: number | null;
  minBlockersAhead: number;
  hasImminentAmb: boolean;
  regularQueue: number;
  /** True once the batch cap is reached and opposing ambulances are waiting */
  batchCapReached: boolean;
}

export type HoldReasonKind =
  | 'idle'
  | 'active_amb_clear'
  | 'tail_grace'
  | 'imminent_finish'
  | 'convoy_priority'
  | 'batch_cap_rotate'
  | 'fixed';

export interface SignalDecisionLog {
  id: number;
  simTime: number;
  reason: string;
  axis: AxisId;
  phase: SignalPhase;
  kind: 'preempt' | 'starvation' | 'clearance' | 'fixed' | 'recovery';
}

export interface SimulationMetrics {
  ambulancesCleared: number;
  activeAmbulances: number;
  pendingAmbulances: number;
  totalAmbulanceWaitSec: number;
  avgAmbulanceWaitSec: number;
  maxAmbulanceWaitSec: number;
  regularCleared: number;
  /** Invariant counters: must always stay strictly 0 */
  overlapsDetected: number;
  collisionsDetected: number;
  boxOccupiedBy: AxisId | null;
  boxVehicleCount: number;
}

export interface SignalState {
  activeAxis: AxisId;
  phase: SignalPhase;
  phaseElapsed: number;
  pendingNextAxis: AxisId | null;
  fixedCycleTimer: number;
  /** True if the current GREEN phase has served at least one ambulance */
  servedAmbThisGreen: boolean;
  /** Remaining tail-gap grace time after the last detected ambulance crossed */
  tailGraceRemaining: number;
  /** Structured label for what the controller is doing right now */
  holdStatusKind: HoldReasonKind;
  nsBreakdown: AxisScoreBreakdown;
  ewBreakdown: AxisScoreBreakdown;
  lastSwitchReason: string;
  cameraFallbackActive: boolean;
}

export interface SimulationSnapshot {
  simTime: number;
  paused: boolean;
  speedMultiplier: SpeedMultiplier;
  mode: ControllerMode;
  density: TrafficDensity;
  cameraReadings: Record<ApproachId, CameraApproachReading>;
  signal: SignalState;
  vehicles: readonly Vehicle[];
  metrics: SimulationMetrics;
  decisionLog: readonly SignalDecisionLog[];
  lastSpawnPulse: Record<ApproachId, number>;
}

/** Deterministic conversion from approach-local (s, laneIndex) to world (x, y) meters */
export function getVehicleWorldPose(
  approach: ApproachId,
  laneIndex: 0 | 1,
  s: number
): { x: number; y: number; angle: number } {
  const meta = APPROACHES[approach];
  const lateralOffset =
    laneIndex === 0
      ? GEOMETRY.LANE_CENTER_OFFSET_MEDIAN
      : GEOMETRY.LANE_CENTER_OFFSET_CURB;

  const x = meta.dx * s + meta.leftX * lateralOffset;
  const y = meta.dy * s + meta.leftY * lateralOffset;
  const angle = Math.atan2(meta.dy, meta.dx);
  return { x, y, angle };
}

export interface CfccAxisInput {
  axis: AxisId;
  ambCount: number;
  maxWaitSec: number;
  minBlockersAhead: number;
  hasImminentAmb: boolean;
  regularQueue: number;
}

/**
 * Pure Rule 3 comparator: selects which waiting axis should receive the next GREEN phase.
 * 1. Larger ambulance convoy always wins (e.g. 4 East vs 1 North -> East-West).
 * 2. Tie on count -> longer waiting ambulance wins (earliest detected).
 * 3. Tie on wait -> fewer blocking regular cars ahead wins (faster immediate clear).
 * 4. Exact tie -> larger regular queue, otherwise keep `fallbackAxis`.
 */
export function choosePriorityWaitingAxis(
  ns: CfccAxisInput,
  ew: CfccAxisInput,
  fallbackAxis: AxisId = 'EW'
): { winner: AxisId; rationale: string } {
  if (ns.ambCount > 0 && ew.ambCount === 0) {
    return {
      winner: 'NS',
      rationale: `North-South has ${ns.ambCount} waiting ambulance${ns.ambCount > 1 ? 's' : ''} (0 on East-West).`,
    };
  }
  if (ew.ambCount > 0 && ns.ambCount === 0) {
    return {
      winner: 'EW',
      rationale: `East-West has ${ew.ambCount} waiting ambulance${ew.ambCount > 1 ? 's' : ''} (0 on North-South).`,
    };
  }
  if (ew.ambCount > ns.ambCount) {
    return {
      winner: 'EW',
      rationale: `Larger waiting convoy on East-West (${ew.ambCount} vs ${ns.ambCount} ambulances).`,
    };
  }
  if (ns.ambCount > ew.ambCount) {
    return {
      winner: 'NS',
      rationale: `Larger waiting convoy on North-South (${ns.ambCount} vs ${ew.ambCount} ambulances).`,
    };
  }
  if (Math.abs(ew.maxWaitSec - ns.maxWaitSec) >= 0.25) {
    const winner = ew.maxWaitSec > ns.maxWaitSec ? 'EW' : 'NS';
    const wLabel = winner === 'EW' ? 'East-West' : 'North-South';
    const wWait = Math.max(ew.maxWaitSec, ns.maxWaitSec);
    const lWait = Math.min(ew.maxWaitSec, ns.maxWaitSec);
    return {
      winner,
      rationale: `Tie at ${ew.ambCount} each — ${wLabel} waited longer (${wWait.toFixed(1)}s vs ${lWait.toFixed(1)}s).`,
    };
  }
  if (ew.minBlockersAhead !== ns.minBlockersAhead) {
    const winner = ew.minBlockersAhead < ns.minBlockersAhead ? 'EW' : 'NS';
    const wLabel = winner === 'EW' ? 'East-West' : 'North-South';
    const few = Math.min(ew.minBlockersAhead, ns.minBlockersAhead);
    return {
      winner,
      rationale: `Tie on count & wait — ${wLabel} has fewer cars blocking (${few} ahead).`,
    };
  }
  return {
    winner: fallbackAxis,
    rationale: `Even demand — rotating cleanly to ${fallbackAxis === 'EW' ? 'East-West' : 'North-South'}.`,
  };
}

export interface CfccDecision {
  action: 'HOLD' | 'SWITCH';
  holdKind: HoldReasonKind;
  logKind: SignalDecisionLog['kind'];
  reason: string;
}

/**
 * Pure Clear-First Convoy Control (CFCC) green-phase decision function.
 * Shared verbatim between the physics engine and the Algorithm Lab UI.
 */
export function evaluateCfccGreenDecision(params: {
  active: CfccAxisInput;
  other: CfccAxisInput;
  phaseElapsed: number;
  servedAmbThisGreen: boolean;
  tailGraceRemaining: number;
}): CfccDecision {
  const { active, other, phaseElapsed, servedAmbThisGreen, tailGraceRemaining } = params;
  const activeLabel = active.axis === 'NS' ? 'North-South' : 'East-West';
  const otherLabel = other.axis === 'NS' ? 'North-South' : 'East-West';
  const hasActive = active.ambCount > 0;
  const hasOther = other.ambCount > 0;

  // No ambulances anywhere -> idle balanced rotation
  if (!hasActive && !hasOther) {
    if (phaseElapsed >= SIGNAL_TIMING.IDLE_CYCLE_GREEN) {
      return {
        action: 'SWITCH',
        holdKind: 'idle',
        logKind: 'recovery',
        reason: `No ambulances detected. Balancing regular flow to ${otherLabel}.`,
      };
    }
    return {
      action: 'HOLD',
      holdKind: 'idle',
      logKind: 'recovery',
      reason: `Normal cycle active on ${activeLabel} corridor.`,
    };
  }

  // Rule 1: Active green axis still carries an ambulance -> ALWAYS clear it first
  if (hasActive) {
    // No opposing ambulance waiting -> hold green freely until whole convoy clears
    if (!hasOther) {
      return {
        action: 'HOLD',
        holdKind: 'active_amb_clear',
        logKind: 'clearance',
        reason: `Clearing ${active.ambCount} ambulance${active.ambCount > 1 ? 's' : ''} on active ${activeLabel} green lane.`,
      };
    }

    // Opposing ambulance(s) waiting: still hold until batch cap is reached
    if (phaseElapsed < SIGNAL_TIMING.MAX_BATCH_GREEN_HOLD) {
      return {
        action: 'HOLD',
        holdKind: 'active_amb_clear',
        logKind: 'clearance',
        reason: `Rule 1 (Clear First): Holding ${activeLabel} green for ${active.ambCount} ambulance${active.ambCount > 1 ? 's' : ''} before switching to ${otherLabel} (${other.ambCount} waiting).`,
      };
    }

    // Batch cap reached: STILL finish any imminent ambulance already rolling near the stop bar
    if (active.hasImminentAmb && phaseElapsed < SIGNAL_TIMING.HARD_STALL_CAP) {
      return {
        action: 'HOLD',
        holdKind: 'imminent_finish',
        logKind: 'clearance',
        reason: `Batch cap reached, finishing imminent ${activeLabel} ambulance before clearing ${otherLabel} (${other.ambCount} waiting).`,
      };
    }

    // Safe rotation after batch cap (or extreme stall cap) prevents infinite starvation
    return {
      action: 'SWITCH',
      holdKind: 'batch_cap_rotate',
      logKind: 'starvation',
      reason: `Batch fairness cap (${SIGNAL_TIMING.MAX_BATCH_GREEN_HOLD}s): rotating to ${otherLabel} (${other.ambCount} waiting, ${other.maxWaitSec.toFixed(1)}s wait).`,
    };
  }

  // Rule 2: Active green lane just cleared an ambulance -> brief tail grace catches follower ambulances
  if (servedAmbThisGreen && tailGraceRemaining > 0 && hasOther) {
    return {
      action: 'HOLD',
      holdKind: 'tail_grace',
      logKind: 'clearance',
      reason: `Checking tail of ${activeLabel} lane (${tailGraceRemaining.toFixed(1)}s grace) before switching to ${otherLabel}.`,
    };
  }

  // Active axis has NO ambulance left -> switch cleanly to waiting convoy
  const minGreenNeeded =
    active.regularQueue === 0
      ? SIGNAL_TIMING.MIN_GREEN_EMPTY_AXIS
      : SIGNAL_TIMING.MIN_GREEN_DURATION;

  if (servedAmbThisGreen || phaseElapsed >= minGreenNeeded) {
    return {
      action: 'SWITCH',
      holdKind: 'convoy_priority',
      logKind: 'preempt',
      reason: servedAmbThisGreen
        ? `${activeLabel} lane cleared. Switching to ${otherLabel} (${other.ambCount} waiting ambulance${other.ambCount > 1 ? 's' : ''}).`
        : `${activeLabel} has no ambulance. Preempting for ${otherLabel} (${other.ambCount} ambulance${other.ambCount > 1 ? 's' : ''} detected).`,
    };
  }

  return {
    action: 'HOLD',
    holdKind: 'convoy_priority',
    logKind: 'preempt',
    reason: `Finishing minimum safe green (${phaseElapsed.toFixed(1)}/${minGreenNeeded.toFixed(1)}s) on ${activeLabel} before clearing ${otherLabel}.`,
  };
}
