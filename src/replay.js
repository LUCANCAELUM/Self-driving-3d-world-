import { getGPSCoordinates, getStreetLocation } from './traffic.js';

export class ReplayBuffer {
  constructor(maxDurationSec = 15, sampleIntervalSec = 0.25) {
    this.sampleInterval = sampleIntervalSec;
    this.maxFrames = Math.ceil(maxDurationSec / sampleIntervalSec);
    this.frames = [];
    this._accum = 0;
    this.active = false;
    this.playing = false;
    this.cursor = 0;
    this._playAccum = 0;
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

    this.frames.push(frame);
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  enter() {
    if (this.frames.length < 2) return false;
    this.active = true;
    this.playing = true;
    this.cursor = 0;
    this._playAccum = 0;
    return true;
  }

  exit() {
    this.active = false;
    this.playing = false;
  }

  setCursor(idx) {
    if (this.frames.length === 0) return;
    this.cursor = Math.max(0, Math.min(this.frames.length - 1, idx));
  }

  step(rawDt, cars, pedestrians, world) {
    if (!this.active || this.frames.length === 0) return null;
    if (this.playing) {
      this._playAccum += rawDt;
      if (this._playAccum >= this.sampleInterval) {
        this._playAccum = 0;
        this.cursor = (this.cursor + 1) % this.frames.length;
      }
    }
    const frame = this.frames[this.cursor];
    this.applyFrame(frame, cars, pedestrians, world);
    return frame;
  }

  applyFrame(frame, cars, pedestrians, world) {
    if (!frame) return;

    const carMap = new Map(cars.map((c) => [c.id, c]));
    for (const snap of frame.cars) {
      const car = carMap.get(snap.id);
      if (!car) continue;
      car.mesh.position.set(snap.x, snap.y, snap.z);
      car.mesh.rotation.y = snap.rotY;
      car.speed = snap.speed;
      car.steeringAngle = snap.steeringAngle;
      car.throttle = snap.throttle;
      car.brake = snap.brake;
      car.isBraking = snap.isBraking;
      car.aiState = snap.aiState;
      car.nearestObstacleDist = snap.nearestObstacleDist;
      car.blinkerActive = snap.blinkerActive;
      car.brakeLightMat?.color.setHex(snap.isBraking || snap.brake > 0.1 ? 0xff1e1e : 0x7f1d1d);
      if (car.sensorVis.path) car.updatePathLine();
    }

    const pedMap = new Map(pedestrians.map((p) => [p.id, p]));
    for (const snap of frame.peds) {
      const ped = pedMap.get(snap.id);
      if (!ped) continue;
      ped.mesh.position.x = snap.x;
      ped.mesh.position.z = snap.z;
      ped.mesh.rotation.y = snap.rotY;
      ped.state = snap.state;
    }

    for (const [key, state, timer] of frame.lights) {
      const light = world.trafficLights.get(key);
      if (!light) continue;
      light.state = state;
      light.timer = timer;
      world.applyTrafficBulbColors(light);
    }
  }

  getOffsetSeconds() {
    if (this.frames.length === 0) return 0;
    const remaining = this.frames.length - 1 - this.cursor;
    return -(remaining * this.sampleInterval);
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
