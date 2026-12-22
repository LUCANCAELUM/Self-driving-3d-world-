import { getGPSCoordinates, getStreetLocation } from './traffic.js';

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class ReplayBuffer {
  constructor(maxDurationSec = 15, sampleIntervalSec = 0.2) {
    this.sampleInterval = sampleIntervalSec;
    this.maxFrames = Math.ceil(maxDurationSec / sampleIntervalSec);
    this.frames = [];
    this._accum = 0;
    this.active = false;
    this.playing = false;
    this.playbackRate = 1.0;
    this.cursor = 0; // floating-point index for smooth interpolation
    this._pendingIncident = null;
  }

  markIncident(label, kind = 'warn') {
    if (this.active) return;
    if (this.frames.length > 0) {
      this.frames[this.frames.length - 1].incident = { label, kind };
    } else {
      this._pendingIncident = { label, kind };
    }
  }

  getIncidentMarkers() {
    const out = [];
    for (let i = 0; i < this.frames.length; i++) {
      if (this.frames[i].incident) {
        out.push({ index: i, ...this.frames[i].incident });
      }
    }
    return out;
  }

  record(dt, cars, pedestrians, world, weather, followedIndex) {
    if (this.active) return;
    this._accum += dt;
    if (this._accum < this.sampleInterval) return;
    this._accum = 0;

    const frame = {
      t: performance.now(),
      weather,
      followedIndex,
      incident: this._pendingIncident,
      cars: cars.map((c) => ({
        id: c.id,
        x: c.mesh.position.x,
        y: c.mesh.position.y,
        z: c.mesh.position.z,
        rotY: c.mesh.rotation.y,
        speed: c.speed,
        steeringAngle: c.steeringAngle,
        throttle: c.throttle,
        brake: c.brake,
        isBraking: c.isBraking,
        aiState: c.aiState,
        nearestObstacleDist: c.nearestObstacleDist,
        blinkerActive: c.blinkerActive,
      })),
      peds: pedestrians.map((p) => ({
        id: p.id,
        x: p.mesh.position.x,
        z: p.mesh.position.z,
        rotY: p.mesh.rotation.y,
        state: p.state,
      })),
      lights: Array.from(world.trafficLights.entries()).map(([key, light]) => [key, light.state, light.timer]),
    };
    this._pendingIncident = null;

    this.frames.push(frame);
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  enter(startIndex = null) {
    if (this.frames.length < 2) return false;
    this.active = true;
    this.playing = true;
    this.cursor = startIndex !== null
      ? Math.max(0, Math.min(this.frames.length - 1, startIndex))
      : 0;
    return true;
  }

  exit() {
    this.active = false;
    this.playing = false;
    this.cursor = Math.max(0, this.frames.length - 1);
  }

  setCursor(idx) {
    if (this.frames.length === 0) return;
    this.cursor = Math.max(0, Math.min(this.frames.length - 1, idx));
  }

  setPlaybackRate(rate) {
    this.playbackRate = Math.max(0.25, Math.min(2.0, rate));
  }

  stepFrame(delta) {
    if (this.frames.length === 0) return;
    this.playing = false;
    this.cursor = Math.max(0, Math.min(this.frames.length - 1, Math.round(this.cursor) + delta));
  }

  jumpToPrevIncident() {
    const markers = this.getIncidentMarkers();
    if (markers.length === 0) return null;
    // Find latest marker earlier than current position (leaving ~1.4s lead-in)
    const leadFrames = Math.round(1.4 / this.sampleInterval);
    let chosen = markers[markers.length - 1];
    for (let i = markers.length - 1; i >= 0; i--) {
      if (markers[i].index - leadFrames < this.cursor - 2) {
        chosen = markers[i];
        break;
      }
    }
    const targetIdx = Math.max(0, chosen.index - leadFrames);
    this.setCursor(targetIdx);
    this.playing = true;
    return chosen;
  }

  step(rawDt, cars, pedestrians, world) {
    if (!this.active || this.frames.length === 0) return null;
    if (this.playing) {
      this.cursor += (rawDt * this.playbackRate) / this.sampleInterval;
      if (this.cursor >= this.frames.length - 1) {
        this.cursor = 0; // loop smoothly for incident review
      }
    }
    const baseIdx = Math.floor(this.cursor);
    const nextIdx = Math.min(this.frames.length - 1, baseIdx + 1);
    const alpha = Math.max(0, Math.min(1, this.cursor - baseIdx));
    this.applyInterpolated(this.frames[baseIdx], this.frames[nextIdx], alpha, cars, pedestrians, world);
    return this.frames[baseIdx];
  }

  applyFrame(frame, cars, pedestrians, world) {
    this.applyInterpolated(frame, frame, 0, cars, pedestrians, world);
  }

  applyInterpolated(frameA, frameB, alpha, cars, pedestrians, world) {
    if (!frameA) return;
    const b = frameB || frameA;

    const carMap = new Map(cars.map((c) => [c.id, c]));
    const bCarMap = new Map(b.cars.map((c) => [c.id, c]));
    for (const snapA of frameA.cars) {
      const car = carMap.get(snapA.id);
      if (!car) continue;
      const snapB = bCarMap.get(snapA.id) || snapA;
      car.mesh.position.set(
        snapA.x + (snapB.x - snapA.x) * alpha,
        snapA.y + (snapB.y - snapA.y) * alpha,
        snapA.z + (snapB.z - snapA.z) * alpha
      );
      car.mesh.rotation.y = lerpAngle(snapA.rotY, snapB.rotY, alpha);
      car.speed = snapA.speed + (snapB.speed - snapA.speed) * alpha;
      car.steeringAngle = snapA.steeringAngle + (snapB.steeringAngle - snapA.steeringAngle) * alpha;
      car.throttle = snapA.throttle;
      car.brake = snapA.brake;
      car.isBraking = snapA.isBraking;
      car.aiState = snapA.aiState;
      car.nearestObstacleDist = snapA.nearestObstacleDist;
      car.blinkerActive = snapA.blinkerActive;
      car.brakeLightMat?.color.setHex(snapA.isBraking || snapA.brake > 0.1 ? 0xff1e1e : 0x7f1d1d);
      if (car.frontWheelSteerGroups) {
        for (const sg of car.frontWheelSteerGroups) sg.rotation.y = car.steeringAngle;
      }
      if (car.sensorVis.path) car.updatePathLine();
    }

    const pedMap = new Map(pedestrians.map((p) => [p.id, p]));
    const bPedMap = new Map(b.peds.map((p) => [p.id, p]));
    const flash = Math.sin(performance.now() * 0.016) > 0;
    for (const snapA of frameA.peds) {
      const ped = pedMap.get(snapA.id);
      if (!ped) continue;
      const snapB = bPedMap.get(snapA.id) || snapA;
      ped.mesh.position.x = snapA.x + (snapB.x - snapA.x) * alpha;
      ped.mesh.position.z = snapA.z + (snapB.z - snapA.z) * alpha;
      ped.mesh.rotation.y = lerpAngle(snapA.rotY, snapB.rotY, alpha);
      ped.state = snapA.state;
      const isJay = snapA.state === 'JAYWALKING';
      if (ped.jaywalkRing) ped.jaywalkRing.visible = isJay;
      if (isJay) {
        ped.alertMat.color.setHex(flash ? 0xef4444 : 0xf43f5e);
        ped.alertMat.opacity = 1.0;
      } else if (snapA.state === 'WALKING_SIDEWALK') {
        ped.alertMat.opacity = 0;
      }
    }

    for (const [key, state, timer] of frameA.lights) {
      const light = world.trafficLights.get(key);
      if (!light) continue;
      light.state = state;
      light.timer = timer;
      world.applyTrafficBulbColors(light);
    }
  }

  getOffsetSeconds() {
    if (this.frames.length === 0) return 0;
    const remaining = Math.max(0, this.frames.length - 1 - this.cursor);
    return -(remaining * this.sampleInterval);
  }

  getBufferedSeconds() {
    return Math.max(0, (this.frames.length - 1) * this.sampleInterval);
  }
}

// Render the live WebGL canvas + baked Dashcam OSD telemetry directly to a downloadable PNG
export function exportDashcamPNG(renderer, scene, camera, targetCar, elapsedSec, isReplay = false) {
  renderer.render(scene, camera);
  const glCanvas = renderer.domElement;
  const w = glCanvas.width;
  const h = glCanvas.height;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  ctx.drawImage(glCanvas, 0, 0, w, h);

  const scale = Math.max(0.7, w / 1280);

  // Subtle top & bottom windshield vignette
  const topGrad = ctx.createLinearGradient(0, 0, 0, 95 * scale);
  topGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, 95 * scale);

  const botGrad = ctx.createLinearGradient(0, h - 115 * scale, 0, h);
  botGrad.addColorStop(0, 'rgba(0,0,0,0)');
  botGrad.addColorStop(1, 'rgba(0,0,0,0.8)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, h - 115 * scale, w, 115 * scale);

  const pad = 26 * scale;
  ctx.textBaseline = 'middle';

  // REC dot & timer
  ctx.fillStyle = isReplay ? '#f59e0b' : '#ef4444';
  ctx.beginPath();
  ctx.arc(pad + 8 * scale, pad + 8 * scale, 7 * scale, 0, Math.PI * 2);
  ctx.fill();

  const sec = Math.max(0, Math.floor(elapsedSec));
  const hh = String(Math.floor(sec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');

  ctx.font = `bold ${Math.round(16 * scale)}px monospace`;
  ctx.fillText(isReplay ? 'REPLAY' : 'REC', pad + 22 * scale, pad + 8 * scale);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(`${hh}:${mm}:${ss}`, pad + (isReplay ? 94 : 66) * scale, pad + 8 * scale);

  // Timestamp top-right
  const now = new Date();
  const stamp = `${now.toISOString().replace('T', ' ').slice(0, 19)}.${String(now.getMilliseconds()).padStart(3, '0')}`;
  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'right';
  ctx.font = `bold ${Math.round(15 * scale)}px monospace`;
  ctx.fillText(stamp, w - pad, pad + 8 * scale);

  // Subtle center crosshair
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = Math.max(1, scale);
  const cx = w / 2;
  const cy = h / 2;
  const arm = 36 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy);
  ctx.lineTo(cx + arm, cy);
  ctx.moveTo(cx, cy - arm);
  ctx.lineTo(cx, cy + arm);
  ctx.stroke();

  if (targetCar) {
    const gps = getGPSCoordinates(targetCar.mesh.position.x, targetCar.mesh.position.z);
    const street = getStreetLocation(targetCar.mesh.position.x, targetCar.mesh.position.z).toUpperCase();
    const kmh = Math.round(Math.abs(targetCar.speed) * 3.6);
    const mph = Math.round(kmh * 0.621371);
    const deg = Math.round(((targetCar.mesh.rotation.y * 180) / Math.PI + 360) % 360);
    const cards = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const card = cards[Math.floor(((deg + 22.5) % 360) / 45)];

    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.font = `bold ${Math.round(14 * scale)}px monospace`;
    ctx.fillText(`LAT: ${gps.latStr} · LON: ${gps.lonStr} · ALT: ${gps.alt}m`, pad, h - pad - 44 * scale);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(16 * scale)}px sans-serif`;
    ctx.fillText(street, pad, h - pad - 22 * scale);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `${Math.round(12 * scale)}px monospace`;
    ctx.fillText(`HDG: ${String(deg).padStart(3, '0')}° [${card}] · STATE: ${targetCar.aiState}`, pad, h - pad);

    // Speed box bottom-right
    const boxW = 148 * scale;
    const boxH = 54 * scale;
    const bx = w - pad - boxW;
    const by = h - pad - boxH - 18 * scale;
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = Math.max(1, scale);
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#4ade80';
    ctx.font = `bold ${Math.round(32 * scale)}px monospace`;
    ctx.fillText(String(kmh), bx + 78 * scale, by + 30 * scale);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(12 * scale)}px monospace`;
    ctx.fillText('KM/H', bx + 84 * scale, by + 22 * scale);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `${Math.round(11 * scale)}px monospace`;
    ctx.fillText(`${mph} MPH`, bx + 84 * scale, by + 40 * scale);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fef08a';
    ctx.font = `bold ${Math.round(12 * scale)}px monospace`;
    ctx.fillText(`UNIT #${String(targetCar.id).padStart(2, '0')} [${targetCar.modelType.toUpperCase()}-AV]`, w - pad, h - pad);
  }

  const link = document.createElement('a');
  const fileStamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  link.download = `autonomous-city-dashcam-${fileStamp}.png`;
  link.href = out.toDataURL('image/png');
  link.click();
}
