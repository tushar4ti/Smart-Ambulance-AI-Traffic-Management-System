import test from 'node:test';
import assert from 'node:assert/strict';
import { DhakaIntersectionEngine } from './engine';
import {
  GEOMETRY,
  SIGNAL_TIMING,
  choosePriorityWaitingAxis,
  evaluateCfccGreenDecision,
  getVehicleWorldPose,
  type CfccAxisInput,
} from './types';

function makeAxis(overrides: Partial<CfccAxisInput> & { axis: 'NS' | 'EW' }): CfccAxisInput {
  return {
    ambCount: 0,
    maxWaitSec: 0,
    minBlockersAhead: 0,
    hasImminentAmb: false,
    regularQueue: 0,
    ...overrides,
  };
}

test('Left-hand traffic (Dhaka LHT) coordinates keep opposing vehicles on driver right', () => {
  const n = getVehicleWorldPose(1, 0, -20);
  const s = getVehicleWorldPose(3, 0, -20);
  assert.ok(n.x > 0, 'North->South should be on +x side (screen right)');
  assert.ok(s.x < 0, 'South->North should be on -x side (screen left)');

  const e = getVehicleWorldPose(2, 0, -20);
  const w = getVehicleWorldPose(4, 0, -20);
  assert.ok(e.y > 0, 'East->West should be on +y side (screen bottom)');
  assert.ok(w.y < 0, 'West->East should be on -y side (screen top)');
});

test('Rule 1 pure logic: active green ambulance holds over ANY waiting opposing convoy', () => {
  const nsActive = makeAxis({ axis: 'NS', ambCount: 1, maxWaitSec: 2.0, minBlockersAhead: 3, regularQueue: 4 });
  const ewWaiting = makeAxis({ axis: 'EW', ambCount: 6, maxWaitSec: 8.0, minBlockersAhead: 0, regularQueue: 6 });

  const decision = evaluateCfccGreenDecision({
    active: nsActive,
    other: ewWaiting,
    phaseElapsed: 9.0,
    servedAmbThisGreen: true,
    tailGraceRemaining: SIGNAL_TIMING.GREEN_TAIL_GRACE,
  });

  assert.equal(decision.action, 'HOLD');
  assert.equal(decision.holdKind, 'active_amb_clear');
});

test('Rule 2 pure logic: tail-gap grace holds green briefly after last ambulance crosses', () => {
  const nsActive = makeAxis({ axis: 'NS', ambCount: 0, regularQueue: 2 });
  const ewWaiting = makeAxis({ axis: 'EW', ambCount: 4, maxWaitSec: 4.0 });

  const holdDuringGrace = evaluateCfccGreenDecision({
    active: nsActive,
    other: ewWaiting,
    phaseElapsed: 8.0,
    servedAmbThisGreen: true,
    tailGraceRemaining: 1.2,
  });
  assert.equal(holdDuringGrace.action, 'HOLD');
  assert.equal(holdDuringGrace.holdKind, 'tail_grace');

  const switchAfterGrace = evaluateCfccGreenDecision({
    active: nsActive,
    other: ewWaiting,
    phaseElapsed: 9.6,
    servedAmbThisGreen: true,
    tailGraceRemaining: 0,
  });
  assert.equal(switchAfterGrace.action, 'SWITCH');
  assert.equal(switchAfterGrace.holdKind, 'convoy_priority');
});

test('Rule 3 pure logic: majority waiting convoy wins, then longer wait, then fewer blockers', () => {
  const rMajority = choosePriorityWaitingAxis(
    makeAxis({ axis: 'NS', ambCount: 1, maxWaitSec: 12 }),
    makeAxis({ axis: 'EW', ambCount: 4, maxWaitSec: 3 }),
    'NS'
  );
  assert.equal(rMajority.winner, 'EW', '4 waiting ambulances must beat 1 waiting ambulance');

  const rWait = choosePriorityWaitingAxis(
    makeAxis({ axis: 'NS', ambCount: 2, maxWaitSec: 9.0, minBlockersAhead: 3 }),
    makeAxis({ axis: 'EW', ambCount: 2, maxWaitSec: 4.0, minBlockersAhead: 0 }),
    'EW'
  );
  assert.equal(rWait.winner, 'NS', 'Equal convoy count must pick longer-waiting axis');

  const rBlockers = choosePriorityWaitingAxis(
    makeAxis({ axis: 'NS', ambCount: 2, maxWaitSec: 5.0, minBlockersAhead: 4 }),
    makeAxis({ axis: 'EW', ambCount: 2, maxWaitSec: 5.0, minBlockersAhead: 1 }),
    'NS'
  );
  assert.equal(rBlockers.winner, 'EW', 'Equal count & wait must pick fewer blocking cars');
});

test('User scenario: active GREEN North with 1 amb behind 3 cars clears FIRST despite 4 East waiting', () => {
  const engine = new DhakaIntersectionEngine({
    seed: 101,
    mode: 'ai_cfcc',
    density: 'moderate',
    seedInitialTraffic: true,
    autoTraffic: false,
  });

  // Start on NS GREEN with 3 regular vehicles queued ahead on North
  // Trigger Green-Clear demo: 1 amb on currently GREEN North, 4 amb on RED East
  engine.triggerScenario('green_clear');

  let northClearedFirst = false;
  let eastSwitchedBeforeNorthCleared = false;
  let eastClearedAllFour = false;
  let switchesToEw = 0;
  let prevAxis: 'NS' | 'EW' = engine.getSnapshot().signal.activeAxis;

  for (let i = 0; i < 60 * 35; i++) {
    engine.stepTicks(1);
    const snap = engine.getSnapshot();

    if (snap.signal.activeAxis === 'EW' && prevAxis === 'NS') {
      switchesToEw++;
      const northAmbStillWaiting = snap.vehicles.some(
        (v) => v.approach === 1 && v.type === 'ambulance' && !v.clearedBox
      );
      if (northAmbStillWaiting || snap.cameraReadings[1].pendingAmbSpawns > 0) {
        eastSwitchedBeforeNorthCleared = true;
      }
    }
    prevAxis = snap.signal.activeAxis;

    const northAmbsRemaining =
      snap.vehicles.filter((v) => v.approach === 1 && v.type === 'ambulance' && !v.clearedBox)
        .length + snap.cameraReadings[1].pendingAmbSpawns;
    const eastAmbsRemaining =
      snap.vehicles.filter((v) => v.approach === 2 && v.type === 'ambulance' && !v.clearedBox)
        .length + snap.cameraReadings[2].pendingAmbSpawns;

    if (!northClearedFirst && northAmbsRemaining === 0 && snap.metrics.ambulancesCleared >= 1) {
      northClearedFirst = eastAmbsRemaining > 0;
    }

    if (northAmbsRemaining === 0 && eastAmbsRemaining === 0 && snap.metrics.ambulancesCleared >= 5) {
      eastClearedAllFour = true;
      break;
    }
  }

  const snap = engine.getSnapshot();
  assert.equal(
    eastSwitchedBeforeNorthCleared,
    false,
    'Active GREEN North lane must NEVER turn red while its ambulance is still queued!'
  );
  assert.equal(northClearedFirst, true, 'North ambulance on active green must clear before East convoy');
  assert.equal(eastClearedAllFour, true, 'All 4 East ambulances must clear after North clears');
  assert.equal(switchesToEw, 1, 'Should switch cleanly to East-West once (no back-and-forth bouncing)');
  assert.equal(snap.metrics.overlapsDetected, 0);
  assert.equal(snap.metrics.collisionsDetected, 0);
});

test('Convoy integrity: 4 East ambulances clear on ONE uninterrupted green phase despite 2 North arriving', () => {
  const engine = new DhakaIntersectionEngine({
    seed: 202,
    mode: 'ai_cfcc',
    density: 'low',
    seedInitialTraffic: false,
    autoTraffic: false,
  });

  // Queue 4 East ambulances immediately so controller switches to EW first
  engine.queueAmbulance(2, 4);

  // Advance until EW turns GREEN
  let ewGreen = false;
  for (let i = 0; i < 60 * 12; i++) {
    engine.stepTicks(1);
    const snap = engine.getSnapshot();
    if (snap.signal.activeAxis === 'EW' && snap.signal.phase === 'GREEN') {
      ewGreen = true;
      break;
    }
  }
  assert.equal(ewGreen, true, 'East-West must receive green for the 4 East ambulances');

  // Now inject 2 competing North ambulances mid-clearance
  engine.queueAmbulance(1, 2);

  let switchedAwayMidConvoy = false;
  let allEastCleared = false;
  for (let i = 0; i < 60 * 24; i++) {
    engine.stepTicks(1);
    const snap = engine.getSnapshot();
    const eastRemaining =
      snap.vehicles.filter((v) => v.approach === 2 && v.type === 'ambulance' && !v.clearedBox)
        .length + snap.cameraReadings[2].pendingAmbSpawns;

    if (eastRemaining > 0 && snap.signal.activeAxis === 'NS') {
      switchedAwayMidConvoy = true;
      break;
    }
    if (eastRemaining === 0) {
      allEastCleared = true;
      break;
    }
  }

  assert.equal(
    switchedAwayMidConvoy,
    false,
    'Controller must not cut off an active 4-ambulance East convoy midway'
  );
  assert.equal(allEastCleared, true, 'All 4 East ambulances must clear on one uninterrupted green');
  assert.equal(engine.getSnapshot().metrics.overlapsDetected, 0);
  assert.equal(engine.getSnapshot().metrics.collisionsDetected, 0);
});

test('Opposite convoy: 2 North + 2 South clear together on a single green phase', () => {
  const engine = new DhakaIntersectionEngine({
    seed: 303,
    mode: 'ai_cfcc',
    density: 'low',
    seedInitialTraffic: false,
    autoTraffic: false,
  });

  engine.triggerScenario('ns_convoy');

  let switches = 0;
  let prevAxis = engine.getSnapshot().signal.activeAxis;
  let clearedAll = false;
  for (let i = 0; i < 60 * 20; i++) {
    engine.stepTicks(1);
    const snap = engine.getSnapshot();
    if (snap.signal.activeAxis !== prevAxis) {
      switches++;
      prevAxis = snap.signal.activeAxis;
    }
    if (snap.metrics.ambulancesCleared >= 4) {
      clearedAll = true;
      break;
    }
  }

  assert.equal(clearedAll, true, 'All 4 N+S ambulances should clear');
  assert.equal(switches, 0, 'Non-conflicting N+S convoys should clear with zero axis switches');
  assert.equal(engine.getSnapshot().metrics.overlapsDetected, 0);
  assert.equal(engine.getSnapshot().metrics.collisionsDetected, 0);
});

test('4-way simultaneous surge clears every ambulance cleanly with zero collisions or overlaps', () => {
  const engine = new DhakaIntersectionEngine({
    seed: 404,
    mode: 'ai_cfcc',
    density: 'moderate',
    seedInitialTraffic: true,
    autoTraffic: false,
  });

  engine.triggerScenario('four_way_surge'); // 2N + 2E + 1S + 2W = 7 ambulances

  let clearedAll = false;
  for (let i = 0; i < 60 * 45; i++) {
    engine.stepTicks(1);
    const snap = engine.getSnapshot();
    if (snap.metrics.ambulancesCleared >= 7) {
      clearedAll = true;
      break;
    }
  }

  const snap = engine.getSnapshot();
  assert.equal(clearedAll, true, `Expected all 7 surge ambulances cleared, got ${snap.metrics.ambulancesCleared}`);
  assert.equal(snap.metrics.overlapsDetected, 0);
  assert.equal(snap.metrics.collisionsDetected, 0);
});

test('Batch cap prevents starvation during nonstop East stream while keeping zero collisions', () => {
  const engine = new DhakaIntersectionEngine({
    seed: 99,
    mode: 'ai_cfcc',
    density: 'low',
    seedInitialTraffic: false,
    autoTraffic: false,
  });

  // Switch East-West to active first
  engine.queueAmbulance(2, 3);
  engine.stepTicks(60 * 10);

  // Add 1 lone waiting North ambulance and continuously feed East every 3s
  engine.queueAmbulance(1, 1);

  let northCleared = false;
  for (let sec = 0; sec < 45; sec++) {
    if (sec % 3 === 0) {
      engine.queueAmbulance(2, 1);
    }
    engine.stepTicks(60);
    const snap = engine.getSnapshot();
    const northWaiting = snap.vehicles.some(
      (v) => v.approach === 1 && v.type === 'ambulance' && !v.clearedBox
    );
    if (!northWaiting && snap.cameraReadings[1].pendingAmbSpawns === 0 && snap.metrics.ambulancesCleared > 0) {
      northCleared = true;
      break;
    }
  }

  assert.equal(
    northCleared,
    true,
    `Lone North ambulance must be served via batch cap (${SIGNAL_TIMING.MAX_BATCH_GREEN_HOLD}s / hard ${SIGNAL_TIMING.HARD_STALL_CAP}s)`
  );
  const snap = engine.getSnapshot();
  assert.equal(snap.metrics.overlapsDetected, 0);
  assert.equal(snap.metrics.collisionsDetected, 0);
});

test('Zero overlaps and zero collisions under Gridlock at 0.5x, 1x, and 2x speeds', () => {
  for (const speed of [0.5, 1, 2] as const) {
    const engine = new DhakaIntersectionEngine({
      seed: 12345,
      mode: 'ai_cfcc',
      density: 'gridlock',
      speedMultiplier: speed,
      seedInitialTraffic: true,
      autoTraffic: true,
    });

    for (let sec = 0; sec < 90; sec++) {
      if (sec === 2) engine.triggerScenario('green_clear');
      if (sec === 22) engine.triggerScenario('four_way_surge');
      if (sec === 44) engine.queueAmbulance(3, 4);
      if (sec === 60) engine.queueAmbulance(4, 3);
      if (sec === 75) engine.queueRandomAmbulance();

      for (let f = 0; f < 30; f++) {
        engine.step(1 / 30);
      }
    }

    const snap = engine.getSnapshot();
    assert.equal(snap.metrics.overlapsDetected, 0, `Expected 0 overlaps at ${speed}x`);
    assert.equal(snap.metrics.collisionsDetected, 0, `Expected 0 collisions at ${speed}x`);
    assert.ok(snap.metrics.ambulancesCleared > 0, 'Expected ambulances to clear cleanly');
  }
});

test('Rapid 4x single-lane spawn queues cleanly with zero spawn overlap', () => {
  const engine = new DhakaIntersectionEngine({
    seed: 7,
    mode: 'ai_cfcc',
    density: 'low',
    seedInitialTraffic: false,
    autoTraffic: false,
  });

  engine.queueAmbulance(1, 1);
  engine.queueAmbulance(1, 1);
  engine.queueAmbulance(1, 1);
  engine.queueAmbulance(1, 1);

  engine.stepTicks(60 * 6);
  const snap = engine.getSnapshot();
  assert.equal(snap.metrics.overlapsDetected, 0);
  assert.equal(snap.metrics.collisionsDetected, 0);

  const totalNorthAmbs =
    snap.vehicles.filter((v) => v.approach === 1 && v.type === 'ambulance' && !v.clearedBox)
      .length +
    snap.cameraReadings[1].pendingAmbSpawns +
    snap.metrics.ambulancesCleared;
  assert.equal(totalNorthAmbs, 4, 'All 4 spawned ambulances must be accounted for');
});

test('Camera-offline fail-safe rotates safely back to balanced fixed timing', () => {
  const engine = new DhakaIntersectionEngine({
    seed: 5,
    mode: 'ai_cfcc',
    density: 'low',
    seedInitialTraffic: false,
    autoTraffic: false,
  });

  engine.setCameraEnabled(false);
  engine.queueAmbulance(2, 4);

  const startAxis = engine.getSnapshot().signal.activeAxis;
  engine.stepTicks(60 * 5);
  assert.equal(engine.getSnapshot().signal.activeAxis, startAxis);

  engine.stepTicks(60 * 12);
  const after = engine.getSnapshot();
  assert.equal(after.signal.cameraFallbackActive, true);
  assert.notEqual(after.signal.activeAxis, startAxis);
  assert.equal(after.metrics.collisionsDetected, 0);
  assert.ok(GEOMETRY.STOP_LINE_S < GEOMETRY.BOX_IN_S);
});
