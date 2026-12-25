import { useEffect, useRef } from 'react';
import {
  APPROACH_IDS,
  APPROACHES,
  GEOMETRY,
  getVehicleWorldPose,
  type ApproachId,
  type SimulationSnapshot,
  type Vehicle,
} from '../sim/types';

interface IntersectionCanvasProps {
  snapshotRef: React.RefObject<SimulationSnapshot>;
  showCctvOverlay: boolean;
  onDispatchApproach: (approach: ApproachId) => void;
  activeFlashCountRef?: React.RefObject<number>;
}

/**
 * Clickable road entry pad bounds in world meters for each approach (inbound side).
 */
function hitTestApproachPad(wx: number, wy: number): ApproachId | null {
  const hw = GEOMETRY.ROAD_HALF_WIDTH + 1.5;
  if (Math.abs(wx) <= hw && wy <= -14 && wy >= -52) return 1; // North inbound
  if (Math.abs(wy) <= hw && wx >= 14 && wx <= 52) return 2; // East inbound
  if (Math.abs(wx) <= hw && wy >= 14 && wy <= 52) return 3; // South inbound
  if (Math.abs(wy) <= hw && wx <= -14 && wx >= -52) return 4; // West inbound
  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawSignalHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  state: 'GREEN' | 'AMBER' | 'RED',
  label: string,
  scale: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Housing shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  drawRoundedRect(ctx, -1.6 * scale + 2, -3.0 * scale + 2, 3.2 * scale, 6.0 * scale, 0.7 * scale);
  ctx.fill();

  // Housing body
  ctx.fillStyle = '#0B1220';
  ctx.strokeStyle = 'rgba(148,163,184,0.38)';
  ctx.lineWidth = Math.max(1, 0.2 * scale);
  drawRoundedRect(ctx, -1.6 * scale, -3.0 * scale, 3.2 * scale, 6.0 * scale, 0.7 * scale);
  ctx.fill();
  ctx.stroke();

  const colors: { key: 'RED' | 'AMBER' | 'GREEN'; yOff: number; active: string; dim: string }[] = [
    { key: 'RED', yOff: -1.75, active: '#ef4444', dim: '#3b1518' },
    { key: 'AMBER', yOff: 0, active: '#f59e0b', dim: '#3b2b10' },
    { key: 'GREEN', yOff: 1.75, active: '#10b981', dim: '#0d3126' },
  ];

  for (const lamp of colors) {
    const isOn = lamp.key === state;
    if (isOn) {
      ctx.beginPath();
      ctx.arc(0, lamp.yOff * scale, 1.35 * scale, 0, Math.PI * 2);
      ctx.fillStyle = `${lamp.active}44`;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, lamp.yOff * scale, 0.78 * scale, 0, Math.PI * 2);
    ctx.fillStyle = isOn ? lamp.active : lamp.dim;
    ctx.fill();
  }
  ctx.restore();

  // Upright crisp label
  ctx.save();
  ctx.font = `600 ${Math.max(9, Math.round(1.45 * scale))}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const badgeColor =
    state === 'GREEN' ? '#10b981' : state === 'AMBER' ? '#f59e0b' : '#ef4444';
  const lx = x + (x < 0 ? -3.4 : 3.4) * scale;
  const ly = y;
  ctx.fillStyle = 'rgba(7, 11, 17, 0.88)';
  const tw = ctx.measureText(label).width + 8;
  drawRoundedRect(ctx, lx - tw / 2, ly - 8, tw, 16, 4);
  ctx.fill();
  ctx.strokeStyle = badgeColor;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(label, lx, ly + 0.5);
  ctx.restore();
}

function drawVehicle(
  ctx: CanvasRenderingContext2D,
  v: Vehicle,
  scale: number,
  timeSec: number,
  showCctvOverlay: boolean
) {
  const pose = getVehicleWorldPose(v.approach, v.laneIndex, v.s);
  const px = pose.x * scale;
  const py = pose.y * scale;
  const L = v.length * scale;
  const W = v.width * scale;

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(pose.angle);

  // Soft 2.5D extruded drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  drawRoundedRect(ctx, -L / 2 + 2.2, -W / 2 + 2.6, L, W, Math.min(5, W * 0.25));
  ctx.fill();

  // Body base
  ctx.fillStyle = v.bodyColor;
  drawRoundedRect(ctx, -L / 2, -W / 2, L, W, Math.min(5, W * 0.24));
  ctx.fill();

  // Crisp subtle edge for figure-ground separation
  ctx.strokeStyle = v.type === 'ambulance' ? 'rgba(255,255,255,0.9)' : 'rgba(15,23,42,0.75)';
  ctx.lineWidth = v.type === 'ambulance' ? 1.2 : 0.9;
  ctx.stroke();

  if (v.type === 'ambulance') {
    // Red emergency side stripes
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-L * 0.42, -W * 0.44, L * 0.62, W * 0.14);
    ctx.fillRect(-L * 0.42, W * 0.30, L * 0.62, W * 0.14);

    // Cab windshield
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, L * 0.16, -W * 0.36, L * 0.18, W * 0.72, 2);
    ctx.fill();

    // Roof medical cross
    ctx.fillStyle = '#dc2626';
    const cx = -L * 0.12;
    const arm = Math.max(3, W * 0.3);
    const thick = Math.max(1.8, W * 0.12);
    ctx.fillRect(cx - arm / 2, -thick / 2, arm, thick);
    ctx.fillRect(cx - thick / 2, -arm / 2, thick, arm);

    // Alternating red/blue roof strobe lightbar
    const phase = Math.floor(timeSec * 8 + v.id) % 2;
    const barX = L * 0.08;
    const barW = Math.max(2.5, L * 0.08);
    ctx.fillStyle = phase === 0 ? 'rgba(239, 68, 68, 0.32)' : 'rgba(59, 130, 246, 0.32)';
    ctx.beginPath();
    ctx.arc(barX, -W * 0.18, barW * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = phase === 0 ? '#ef4444' : '#3b82f6';
    ctx.fillRect(barX - barW / 2, -W * 0.32, barW, W * 0.28);

    ctx.fillStyle = phase === 1 ? 'rgba(239, 68, 68, 0.32)' : 'rgba(59, 130, 246, 0.32)';
    ctx.beginPath();
    ctx.arc(barX, W * 0.18, barW * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = phase === 1 ? '#ef4444' : '#3b82f6';
    ctx.fillRect(barX - barW / 2, W * 0.04, barW, W * 0.28);

    // Gentle expanding optical beacon ring on ambulances inside CCTV zone
    if (showCctvOverlay && v.inCameraZone) {
      const pulse = (timeSec * 1.4 + v.id * 0.3) % 1;
      ctx.beginPath();
      ctx.arc(0, 0, L * 0.55 + pulse * 14, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(6, 182, 212, ${(1 - pulse) * 0.45})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  } else if (v.type === 'bus') {
    // Dhaka city bus roof AC unit & windows
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, L * 0.32, -W * 0.4, L * 0.13, W * 0.8, 2);
    ctx.fill();
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(-L * 0.25, -W * 0.28, L * 0.22, W * 0.56);
    ctx.fillRect(L * 0.04, -W * 0.28, L * 0.18, W * 0.56);
  } else if (v.type === 'cng') {
    // Green Dhaka CNG auto-rickshaw canopy
    ctx.fillStyle = '#064e3b';
    drawRoundedRect(ctx, -L * 0.32, -W * 0.38, L * 0.56, W * 0.76, 3);
    ctx.fill();
  } else if (v.type === 'motorcycle') {
    // Rider helmet accent
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, W * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Sedan cabin & windshield
    ctx.fillStyle = '#0f172a';
    drawRoundedRect(ctx, -L * 0.22, -W * 0.36, L * 0.46, W * 0.72, 2.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(241,245,249,0.22)';
    drawRoundedRect(ctx, -L * 0.14, -W * 0.30, L * 0.24, W * 0.60, 2);
    ctx.fill();
  }

  // Headlights (front)
  ctx.fillStyle = '#fef9c3';
  const hlSize = Math.max(1.6, W * 0.16);
  ctx.fillRect(L / 2 - 1.2, -W * 0.36, 1.5, hlSize);
  ctx.fillRect(L / 2 - 1.2, W * 0.36 - hlSize, 1.5, hlSize);

  // Brake lights (rear)
  if (v.braking || v.v < 0.2) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
    ctx.fillRect(-L / 2 - 2.6, -W * 0.42, 4.2, hlSize * 1.6);
    ctx.fillRect(-L / 2 - 2.6, W * 0.42 - hlSize * 1.6, 4.2, hlSize * 1.6);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-L / 2 - 0.8, -W * 0.36, 1.8, hlSize * 1.1);
    ctx.fillRect(-L / 2 - 0.8, W * 0.36 - hlSize * 1.1, 1.8, hlSize * 1.1);
  }

  ctx.restore();

  // CCTV bounding box drawn upright for ambulances in detection zone
  if (showCctvOverlay && v.type === 'ambulance' && v.inCameraZone) {
    const bw = Math.max(Math.abs(Math.cos(pose.angle)) * L + Math.abs(Math.sin(pose.angle)) * W, 18) + 8;
    const bh = Math.max(Math.abs(Math.sin(pose.angle)) * L + Math.abs(Math.cos(pose.angle)) * W, 18) + 8;
    ctx.save();
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(px - bw / 2, py - bh / 2, bw, bh);

    // Corner ticks
    const tick = 5;
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px - bw / 2, py - bh / 2 + tick);
    ctx.lineTo(px - bw / 2, py - bh / 2);
    ctx.lineTo(px - bw / 2 + tick, py - bh / 2);
    ctx.moveTo(px + bw / 2 - tick, py - bh / 2);
    ctx.lineTo(px + bw / 2, py - bh / 2);
    ctx.lineTo(px + bw / 2, py - bh / 2 + tick);
    ctx.moveTo(px - bw / 2, py + bh / 2 - tick);
    ctx.lineTo(px - bw / 2, py + bh / 2);
    ctx.lineTo(px - bw / 2 + tick, py + bh / 2);
    ctx.moveTo(px + bw / 2 - tick, py + bh / 2);
    ctx.lineTo(px + bw / 2, py + bh / 2);
    ctx.lineTo(px + bw / 2, py + bh / 2 - tick);
    ctx.stroke();

    // Wait timer tag
    const tag = `AMB ${v.detectedTime.toFixed(1)}s`;
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(tag).width + 6;
    ctx.fillStyle = 'rgba(6, 182, 212, 0.92)';
    ctx.fillRect(px - bw / 2, py - bh / 2 - 13, tw, 12);
    ctx.fillStyle = '#041016';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(tag, px - bw / 2 + 3, py - bh / 2 - 7);
    ctx.restore();
  }
}

export function IntersectionCanvas({
  snapshotRef,
  showCctvOverlay,
  onDispatchApproach,
}: IntersectionCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef(showCctvOverlay);
  overlayRef.current = showCctvOverlay;

  const hoverApproachRef = useRef<ApproachId | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    let lastDrawKey = '';
    let inViewport = true;
    let loopRunning = false;
    let disposed = false;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.max(300, Math.floor(Math.min(rect.width, rect.height || rect.width)));
      canvas.width = Math.floor(size * dpr);
      canvas.height = Math.floor(size * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lastDrawKey = '';
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const render = () => {
      const snap = snapshotRef.current;
      const drawKey = `${snap.paused ? 1 : 0}|${snap.simTime.toFixed(3)}|${snap.vehicles.length}|${snap.signal.phase}|${snap.signal.activeAxis}|${overlayRef.current ? 1 : 0}|${hoverApproachRef.current ?? 0}|${canvas.width}`;
      if (snap.paused && drawKey === lastDrawKey) {
        if (inViewport && !disposed) {
          rafId = requestAnimationFrame(render);
        } else {
          loopRunning = false;
        }
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = canvas.width / dpr;
      const half = size / 2;
      const scale = size / (GEOMETRY.WORLD_HALF_SPAN * 2); // px per meter
      const rw = GEOMETRY.ROAD_HALF_WIDTH * scale;
      const boxEdge = GEOMETRY.BOX_OUT_S * scale;
      const stopOff = Math.abs(GEOMETRY.STOP_LINE_S) * scale;
      const camStart = Math.abs(GEOMETRY.CAM_START_S) * scale;

      ctx.save();
      ctx.clearRect(0, 0, size, size);

      // 1. Urban architectural background ground
      ctx.fillStyle = '#090F1A';
      ctx.fillRect(0, 0, size, size);

      ctx.translate(half, half);

      // 2. Quadrant city blocks with subtle raised sidewalk & architectural depth
      const blockInset = rw + 2.2 * scale;
      const blockSpan = half - blockInset + 4;
      const quadrants = [
        { x: -half - 4, y: -half - 4 },
        { x: blockInset, y: -half - 4 },
        { x: -half - 4, y: blockInset },
        { x: blockInset, y: blockInset },
      ];
      for (const q of quadrants) {
        ctx.fillStyle = '#111A29';
        drawRoundedRect(ctx, q.x, q.y, blockSpan, blockSpan, GEOMETRY.CURB_RADIUS * scale);
        ctx.fill();
        ctx.strokeStyle = 'rgba(148,163,184,0.16)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Inner building footprint inset for 2.5D architectural depth
        const pad = 5.5 * scale;
        ctx.fillStyle = '#0C1320';
        drawRoundedRect(
          ctx,
          q.x + pad,
          q.y + pad,
          Math.max(10, blockSpan - pad * 2),
          Math.max(10, blockSpan - pad * 2),
          3.2 * scale
        );
        ctx.fill();
        ctx.strokeStyle = 'rgba(148,163,184,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 3. Asphalt carriageway roads
      ctx.fillStyle = '#182130';
      ctx.fillRect(-rw, -half, rw * 2, size);
      ctx.fillRect(-half, -rw, size, rw * 2);

      // Subtle central conflict box surface contrast
      ctx.fillStyle = '#151D2B';
      ctx.fillRect(-boxEdge, -boxEdge, boxEdge * 2, boxEdge * 2);

      // 4. Active green corridor lane glow (strictly on green axis)
      if (snap.signal.phase === 'GREEN') {
        const isNS = snap.signal.activeAxis === 'NS';
        ctx.save();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
        if (isNS) {
          ctx.fillRect(-rw, -half, rw * 2, size);
        } else {
          ctx.fillRect(-half, -rw, size, rw * 2);
        }

        // Subtle scrolling directional chevrons on green inbound lanes
        const chevronOffset = (snap.simTime * 16) % 28;
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.34)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const id of APPROACH_IDS) {
          const meta = APPROACHES[id];
          if (meta.axis !== snap.signal.activeAxis) continue;
          for (const laneIdx of [0, 1] as const) {
            for (let dist = -46; dist <= -15; dist += 10) {
              const sPos = dist + (chevronOffset / 28) * 10;
              if (sPos > -13) continue;
              const pose = getVehicleWorldPose(id, laneIdx, sPos);
              ctx.save();
              ctx.translate(pose.x * scale, pose.y * scale);
              ctx.rotate(pose.angle);
              ctx.beginPath();
              ctx.moveTo(-4, -5);
              ctx.lineTo(3, 0);
              ctx.lineTo(-4, 5);
              ctx.stroke();
              ctx.restore();
            }
          }
        }
        ctx.restore();
      }

      // 5. ALL-RED clearance box indicator
      if (snap.signal.phase === 'ALL_RED') {
        ctx.save();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.6)';
        ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.fillRect(-boxEdge + 2, -boxEdge + 2, boxEdge * 2 - 4, boxEdge * 2 - 4);
        ctx.strokeRect(-boxEdge + 2, -boxEdge + 2, boxEdge * 2 - 4, boxEdge * 2 - 4);
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 6. Central raised median dividers (stops at crosswalk)
      const medianHalf = (GEOMETRY.MEDIAN_WIDTH / 2) * scale;
      ctx.fillStyle = '#2A3648';
      ctx.fillRect(-medianHalf, -half, medianHalf * 2, half - stopOff);
      ctx.fillRect(-medianHalf, stopOff, medianHalf * 2, half - stopOff);
      ctx.fillRect(-half, -medianHalf, half - stopOff, medianHalf * 2);
      ctx.fillRect(stopOff, -medianHalf, half - stopOff, medianHalf * 2);

      // Yellow median edge lines (clean civil engineering markings)
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-medianHalf, -half);
      ctx.lineTo(-medianHalf, -stopOff);
      ctx.moveTo(medianHalf, -half);
      ctx.lineTo(medianHalf, -stopOff);
      ctx.moveTo(-medianHalf, stopOff);
      ctx.lineTo(-medianHalf, half);
      ctx.moveTo(medianHalf, stopOff);
      ctx.lineTo(medianHalf, half);
      ctx.moveTo(-half, -medianHalf);
      ctx.lineTo(-stopOff, -medianHalf);
      ctx.moveTo(-half, medianHalf);
      ctx.lineTo(-stopOff, medianHalf);
      ctx.moveTo(stopOff, -medianHalf);
      ctx.lineTo(half, -medianHalf);
      ctx.moveTo(stopOff, medianHalf);
      ctx.lineTo(half, medianHalf);
      ctx.stroke();

      // 7. Dashed lane dividers between lane 0 and lane 1
      const laneDivOff = (GEOMETRY.MEDIAN_WIDTH / 2 + GEOMETRY.LANE_WIDTH) * scale;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      for (const sign of [-1, 1]) {
        ctx.moveTo(sign * laneDivOff, -half);
        ctx.lineTo(sign * laneDivOff, -stopOff);
        ctx.moveTo(sign * laneDivOff, stopOff);
        ctx.lineTo(sign * laneDivOff, half);
        ctx.moveTo(-half, sign * laneDivOff);
        ctx.lineTo(-stopOff, sign * laneDivOff);
        ctx.moveTo(stopOff, sign * laneDivOff);
        ctx.lineTo(half, sign * laneDivOff);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // 8. Zebra crosswalks & painted stop lines (inbound LHT half only!)
      ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
      const zebraLen = 2.6 * scale;
      const zebraCenter = 9.1 * scale;
      for (let t = -rw + 1.1 * scale; t <= rw - 1.1 * scale; t += 1.6 * scale) {
        ctx.fillRect(t - 0.35 * scale, -zebraCenter - zebraLen / 2, 0.7 * scale, zebraLen);
        ctx.fillRect(t - 0.35 * scale, zebraCenter - zebraLen / 2, 0.7 * scale, zebraLen);
        ctx.fillRect(-zebraCenter - zebraLen / 2, t - 0.35 * scale, zebraLen, 0.7 * scale);
        ctx.fillRect(zebraCenter - zebraLen / 2, t - 0.35 * scale, zebraLen, 0.7 * scale);
      }

      // Stop lines colored subtly by active signal state (inbound LHT lanes)
      const nsColor =
        snap.signal.activeAxis === 'NS'
          ? snap.signal.phase === 'GREEN'
            ? '#10b981'
            : snap.signal.phase === 'AMBER'
              ? '#f59e0b'
              : '#ef4444'
          : '#ef4444';
      const ewColor =
        snap.signal.activeAxis === 'EW'
          ? snap.signal.phase === 'GREEN'
            ? '#10b981'
            : snap.signal.phase === 'AMBER'
              ? '#f59e0b'
              : '#ef4444'
          : '#ef4444';

      ctx.lineWidth = Math.max(3, 0.55 * scale);
      // Lane 1 (North -> South, inbound is +x side, y = -stopOff)
      ctx.strokeStyle = nsColor;
      ctx.beginPath();
      ctx.moveTo(medianHalf, -stopOff);
      ctx.lineTo(rw, -stopOff);
      // Lane 3 (South -> North, inbound is -x side, y = +stopOff)
      ctx.moveTo(-rw, stopOff);
      ctx.lineTo(-medianHalf, stopOff);
      ctx.stroke();

      // Lane 2 (East -> West, inbound is +y side, x = +stopOff)
      ctx.strokeStyle = ewColor;
      ctx.beginPath();
      ctx.moveTo(stopOff, medianHalf);
      ctx.lineTo(stopOff, rw);
      // Lane 4 (West -> East, inbound is -y side, x = -stopOff)
      ctx.moveTo(-stopOff, -rw);
      ctx.lineTo(-stopOff, -medianHalf);
      ctx.stroke();

      // 9. Optional CCTV optical detection zone polygons
      if (overlayRef.current) {
        ctx.save();
        for (const id of APPROACH_IDS) {
          const reading = snap.cameraReadings[id];
          const isHover = hoverApproachRef.current === id;
          const hasAmb = reading.ambCount > 0;
          const fillAlpha = isHover ? 0.14 : hasAmb ? 0.11 : 0.04;
          ctx.fillStyle = reading.starvationUrgent
            ? `rgba(245, 158, 11, ${fillAlpha + 0.04})`
            : hasAmb
              ? `rgba(6, 182, 212, ${fillAlpha + 0.02})`
              : `rgba(148, 163, 184, ${fillAlpha})`;
          ctx.strokeStyle = reading.starvationUrgent
            ? 'rgba(245, 158, 11, 0.72)'
            : hasAmb
              ? 'rgba(6, 182, 212, 0.65)'
              : 'rgba(148, 163, 184, 0.24)';
          ctx.lineWidth = hasAmb || isHover ? 1.6 : 1;
          ctx.setLineDash([5, 4]);

          const zoneLen = camStart - stopOff;
          if (id === 1) {
            ctx.fillRect(medianHalf, -camStart, rw - medianHalf, zoneLen);
            ctx.strokeRect(medianHalf, -camStart, rw - medianHalf, zoneLen);
          } else if (id === 2) {
            ctx.fillRect(stopOff, medianHalf, zoneLen, rw - medianHalf);
            ctx.strokeRect(stopOff, medianHalf, zoneLen, rw - medianHalf);
          } else if (id === 3) {
            ctx.fillRect(-rw, stopOff, rw - medianHalf, zoneLen);
            ctx.strokeRect(-rw, stopOff, rw - medianHalf, zoneLen);
          } else {
            ctx.fillRect(-camStart, -rw, zoneLen, rw - medianHalf);
            ctx.strokeRect(-camStart, -rw, zoneLen, rw - medianHalf);
          }
        }
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 10. Draw vehicles (regular first, ambulances on top for crystal clarity)
      const regularVehicles = snap.vehicles.filter((v) => v.type !== 'ambulance');
      const ambulances = snap.vehicles.filter((v) => v.type === 'ambulance');
      for (const v of regularVehicles) {
        drawVehicle(ctx, v, scale, snap.simTime, overlayRef.current);
      }
      for (const v of ambulances) {
        drawVehicle(ctx, v, scale, snap.simTime, overlayRef.current);
      }

      // 11. Draw Traffic Signal Heads on Driver's Left Side (Authentic LHT Placement!)
      const nsLamp: 'GREEN' | 'AMBER' | 'RED' =
        snap.signal.activeAxis === 'NS'
          ? snap.signal.phase === 'ALL_RED'
            ? 'RED'
            : snap.signal.phase
          : 'RED';
      const ewLamp: 'GREEN' | 'AMBER' | 'RED' =
        snap.signal.activeAxis === 'EW'
          ? snap.signal.phase === 'ALL_RED'
            ? 'RED'
            : snap.signal.phase
          : 'RED';

      drawSignalHead(ctx, rw + 2.8 * scale, -stopOff - 2.6 * scale, 0, nsLamp, '1·N', scale);
      drawSignalHead(ctx, stopOff + 2.6 * scale, rw + 2.8 * scale, Math.PI / 2, ewLamp, '2·E', scale);
      drawSignalHead(ctx, -rw - 2.8 * scale, stopOff + 2.6 * scale, Math.PI, nsLamp, '3·S', scale);
      drawSignalHead(ctx, -stopOff - 2.6 * scale, -rw - 2.8 * scale, -Math.PI / 2, ewLamp, '4·W', scale);

      // 12. Clickable Road Entry Key Badges & CCTV Camera Counts on all 4 arms
      const pads: { id: ApproachId; x: number; y: number; title: string }[] = [
        { id: 1, x: (medianHalf + rw) / 2, y: -half + 24, title: '1 · N' },
        { id: 2, x: half - 34, y: (medianHalf + rw) / 2, title: '2 · E' },
        { id: 3, x: -(medianHalf + rw) / 2, y: half - 24, title: '3 · S' },
        { id: 4, x: -half + 34, y: -(medianHalf + rw) / 2, title: '4 · W' },
      ];

      for (const pad of pads) {
        const pulse = snap.lastSpawnPulse[pad.id];
        const reading = snap.cameraReadings[pad.id];
        const isHover = hoverApproachRef.current === pad.id;

        ctx.save();
        ctx.translate(pad.x, pad.y);
        const w = 52;
        const h = 24;
        ctx.fillStyle =
          pulse > 0.1
            ? `rgba(6, 182, 212, ${0.45 + pulse * 0.45})`
            : isHover
              ? 'rgba(18, 28, 44, 0.96)'
              : 'rgba(7, 11, 17, 0.88)';
        drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 6);
        ctx.fill();
        ctx.strokeStyle =
          pulse > 0.1 || isHover
            ? '#22d3ee'
            : reading.ambCount > 0
              ? '#06b6d4'
              : 'rgba(148,163,184,0.34)';
        ctx.lineWidth = pulse > 0.1 ? 2 : 1.2;
        ctx.stroke();

        ctx.font = '600 10.5px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = pulse > 0.35 ? '#041016' : '#f1f5f9';
        ctx.fillText(pad.title, 0, 0.5);
        ctx.restore();

        // Compact CCTV count callout near stop line when overlay is on & ambulances present
        if (overlayRef.current && (reading.ambCount > 0 || reading.pendingAmbSpawns > 0)) {
          const cx =
            pad.id === 1
              ? rw + 22
              : pad.id === 2
                ? stopOff + 46
                : pad.id === 3
                  ? -rw - 22
                  : -stopOff - 46;
          const cy =
            pad.id === 1
              ? -stopOff - 46
              : pad.id === 2
                ? rw + 22
                : pad.id === 3
                  ? stopOff + 46
                  : -rw - 22;

          const countText = `AMB ${reading.ambCount}${reading.pendingAmbSpawns > 0 ? `+${reading.pendingAmbSpawns}` : ''}`;
          ctx.save();
          ctx.font = '600 10px "IBM Plex Mono", monospace';
          const tw = Math.max(54, ctx.measureText(countText).width + 12);
          ctx.fillStyle = reading.starvationUrgent
            ? 'rgba(245, 158, 11, 0.94)'
            : 'rgba(6, 182, 212, 0.94)';
          drawRoundedRect(ctx, cx - tw / 2, cy - 10, tw, 20, 5);
          ctx.fill();
          ctx.fillStyle = '#041016';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(countText, cx, cy + 0.5);
          ctx.restore();
        }
      }

      // 13. Central conflict-box status stamp during ALL-RED
      if (snap.signal.phase === 'ALL_RED') {
        ctx.save();
        ctx.font = '600 10px "IBM Plex Mono", monospace';
        const txt = snap.metrics.boxVehicleCount > 0 ? 'CLEARING BOX' : 'ALL-RED SAFE';
        const tw = ctx.measureText(txt).width + 14;
        ctx.fillStyle = 'rgba(127, 29, 29, 0.9)';
        drawRoundedRect(ctx, -tw / 2, -10, tw, 20, 4);
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#fef2f2';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, 0, 0.5);
        ctx.restore();
      }

      ctx.restore();
      lastDrawKey = drawKey;
      if (inViewport && !disposed) {
        rafId = requestAnimationFrame(render);
      } else {
        loopRunning = false;
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        inViewport = visible;
        if (visible && !loopRunning && !disposed) {
          lastDrawKey = '';
          loopRunning = true;
          rafId = requestAnimationFrame(render);
        }
      },
      { threshold: 0.05 }
    );
    io.observe(canvas);

    // Draw initial frame immediately
    loopRunning = true;
    rafId = requestAnimationFrame(render);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
    };
  }, [snapshotRef]);

  const toWorld = (clientX: number, clientY: number): { wx: number; wy: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const size = rect.width;
    if (size <= 0) return null;
    const nx = clientX - rect.left - size / 2;
    const ny = clientY - rect.top - rect.height / 2;
    const scale = size / (GEOMETRY.WORLD_HALF_SPAN * 2);
    return { wx: nx / scale, wy: ny / scale };
  };

  return (
    <div className="relative aspect-square w-full max-w-[680px] mx-auto select-none">
      <canvas
        ref={canvasRef}
        data-testid="dhaka-sim-canvas"
        aria-label="Interactive four-way Dhaka intersection simulation canvas. Click any approach road (1 North, 2 East, 3 South, 4 West) to dispatch an ambulance."
        onPointerMove={(e) => {
          const w = toWorld(e.clientX, e.clientY);
          hoverApproachRef.current = w ? hitTestApproachPad(w.wx, w.wy) : null;
          e.currentTarget.style.cursor = hoverApproachRef.current ? 'pointer' : 'default';
        }}
        onPointerLeave={() => {
          hoverApproachRef.current = null;
        }}
        onClick={(e) => {
          const w = toWorld(e.clientX, e.clientY);
          if (!w) return;
          const hit = hitTestApproachPad(w.wx, w.wy);
          if (hit) onDispatchApproach(hit);
        }}
        className="block h-full w-full rounded-xl border border-slate-400/18 bg-[#090F1A]"
      />
    </div>
  );
}
