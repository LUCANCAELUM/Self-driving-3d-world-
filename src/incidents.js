import * as THREE from 'three';
import { GRID_COUNT, ROAD_WIDTH, LANE_OFFSET, WORLD_HALF, gridCoord } from './world.js';
import { getStreetLocation } from './traffic.js';

export const HAZARD_TYPES = ['barrier', 'stalled', 'cone'];

function createStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#f97316';
  for (let x = -64; x < 192; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 40, 64);
    ctx.lineTo(x + 24, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class IncidentManager {
  constructor(scene, world, onEvent = null) {
    this.scene = scene;
    this.world = world;
    this.onEvent = onEvent;
    this.hazards = [];
    this.nextId = 1;
    this.placementMode = null; // null | 'barrier' | 'stalled' | 'cone' | 'remove'
    this.events = [];
    this.stripeTex = createStripeTexture();
    this._beaconTimer = 0;

    // Translucent placement ghost cursor
    this.ghostMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.6, 2.3, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.ghostMesh.rotation.x = -Math.PI / 2;
    this.ghostMesh.position.y = 0.14;
    this.ghostMesh.visible = false;
    this.scene.add(this.ghostMesh);
  }

  logEvent(message, severity = 'info') {
    const now = new Date();
    const time = now.toTimeString().slice(0, 8);
    this.events.unshift({ id: Date.now() + Math.random(), time, message, severity });
    if (this.events.length > 6) this.events.length = 6;
    if (this.onEvent) this.onEvent(this.events);
  }

  setPlacementMode(mode) {
    this.placementMode = this.placementMode === mode ? null : mode;
    if (this.ghostMesh) {
      this.ghostMesh.visible = Boolean(this.placementMode && this.placementMode !== 'remove');
      const col = (this.placementMode === 'stalled' || this.placementMode === 'jaywalk')
        ? 0xef4444
        : (this.placementMode === 'cone' ? 0xfacc15 : 0xf97316);
      this.ghostMesh.material.color.setHex(col);
    }
    return this.placementMode;
  }

  // Snap any clicked ground point to the nearest road lane center and return orientation
  snapToRoad(wx, wz) {
    let bestGx = 0;
    let bestGz = 0;
    let minDx = Infinity;
    let minDz = Infinity;

    for (let i = 0; i < GRID_COUNT; i++) {
      const c = gridCoord(i);
      const dx = Math.abs(wx - c);
      const dz = Math.abs(wz - c);
      if (dx < minDx) {
        minDx = dx;
        bestGx = i;
      }
      if (dz < minDz) {
        minDz = dz;
        bestGz = i;
      }
    }

    const roadX = gridCoord(bestGx);
    const roadZ = gridCoord(bestGz);

    // Must be near a road segment
    if (minDx > ROAD_WIDTH * 1.4 && minDz > ROAD_WIDTH * 1.4) {
      return null;
    }

    const maxExtent = WORLD_HALF - 4;
    if (minDz <= minDx) {
      // Horizontal (East-West) road along Z = roadZ
      const x = THREE.MathUtils.clamp(wx, -maxExtent, maxExtent);
      const laneSign = wz >= roadZ ? 1 : -1;
      return {
        x,
        z: roadZ + laneSign * LANE_OFFSET,
        axis: 'x',
        rotY: Math.PI / 2,
      };
    } else {
      // Vertical (North-South) road along X = roadX
      const z = THREE.MathUtils.clamp(wz, -maxExtent, maxExtent);
      const laneSign = wx >= roadX ? 1 : -1;
      return {
        x: roadX + laneSign * LANE_OFFSET,
        z,
        axis: 'z',
        rotY: 0,
      };
    }
  }

  updateGhost(wx, wz) {
    if (!this.placementMode || this.placementMode === 'remove') {
      this.ghostMesh.visible = false;
      return;
    }
    const snap = this.snapToRoad(wx, wz);
    if (!snap) {
      this.ghostMesh.visible = false;
      return;
    }
    this.ghostMesh.visible = true;
    this.ghostMesh.position.set(snap.x, 0.14, snap.z);
  }

  placeHazard(type, wx, wz) {
    const snap = this.snapToRoad(wx, wz);
    if (!snap) return null;

    // Prevent stacking on top of an existing hazard
    for (const h of this.hazards) {
      if (Math.hypot(h.x - snap.x, h.z - snap.z) < 3.6) {
        return null;
      }
    }

    const id = this.nextId++;
    const group = new THREE.Group();
    const beacons = [];

    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });

    if (type === 'barrier') {
      // Striped concrete jersey barrier
      const barrierMat = new THREE.MeshStandardMaterial({
        map: this.stripeTex,
        roughness: 0.6,
        metalness: 0.1,
      });
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.05, 0.62), barrierMat);
      wall.position.y = 0.54;
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);

      // Base feet
      for (const ox of [-1.2, 1.2]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.9), darkMat);
        foot.position.set(ox, 0.11, 0);
        group.add(foot);
      }

      // Flashing amber work-zone beacons
      for (const ox of [-1.45, 1.45]) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.35, 6), darkMat);
        stem.position.set(ox, 1.2, 0);
        group.add(stem);

        const bMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), bMat);
        bulb.position.set(ox, 1.42, 0);
        group.add(bulb);
        beacons.push(bMat);
      }

      // Flanking traffic cones
      for (const [cx, cz] of [[-2.0, 1.3], [2.0, 1.3], [-2.0, -1.3], [2.0, -1.3]]) {
        group.add(this.createConeMesh(cx, cz, coneMat, whiteMat));
      }
    } else if (type === 'stalled') {
      // Stalled dark compact car with hazard lights & reflective triangle
      const chassisMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.35 });
      const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.12 });

      const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.72, 4.1), chassisMat);
      body.position.y = 0.68;
      body.castShadow = true;
      group.add(body);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 2.2), glassMat);
      cabin.position.set(0, 1.3, -0.15);
      cabin.castShadow = true;
      group.add(cabin);

      // Wheels
      const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
      wheelGeo.rotateZ(Math.PI / 2);
      for (const [wxOff, wzOff] of [[-1.02, 1.25], [1.02, 1.25], [-1.02, -1.25], [1.02, -1.25]]) {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.position.set(wxOff, 0.36, wzOff);
        group.add(w);
      }

      // Hazard corner blinkers
      for (const [bx, bz] of [[-0.82, 2.08], [0.82, 2.08], [-0.82, -2.08], [0.82, -2.08]]) {
        const bMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.1), bMat);
        lamp.position.set(bx, 0.72, bz);
        group.add(lamp);
        beacons.push(bMat);
      }

      // Roadside warning triangle behind stalled vehicle
      const tri = new THREE.Mesh(
        new THREE.ConeGeometry(0.45, 0.72, 3),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      tri.position.set(0, 0.36, -3.1);
      group.add(tri);
    } else {
      // Cone zone / spill hazard
      const spill = new THREE.Mesh(
        new THREE.CircleGeometry(2.05, 22),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        })
      );
      spill.rotation.x = -Math.PI / 2;
      spill.position.y = 0.05;
      group.add(spill);

      const positions = [[-1.2, -1.0], [1.2, -1.0], [0, 0], [-1.2, 1.0], [1.2, 1.0]];
      for (const [cx, cz] of positions) {
        group.add(this.createConeMesh(cx, cz, coneMat, whiteMat));
      }

      const bMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), bMat);
      beacon.position.set(0, 1.15, 0);
      group.add(beacon);
      beacons.push(bMat);
    }

    // Subtle glowing ground hazard perimeter ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: type === 'stalled' ? 0xef4444 : 0xf59e0b,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.35, 2.7, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);

    group.position.set(snap.x, 0, snap.z);
    group.rotation.y = snap.rotY;
    group.userData = { isHazard: true, hazardId: id };
    this.scene.add(group);

    const hazard = {
      id,
      type,
      x: snap.x,
      z: snap.z,
      axis: snap.axis,
      rotY: snap.rotY,
      radius: type === 'stalled' ? 3.2 : 2.8,
      mesh: group,
      beacons,
      ringMat,
      street: getStreetLocation(snap.x, snap.z),
    };

    this.hazards.push(hazard);
    const label = type === 'barrier' ? 'Roadblock' : (type === 'stalled' ? 'Stalled vehicle' : 'Cone hazard');
    this.logEvent(`${label} placed at ${hazard.street}`, type === 'stalled' ? 'warn' : 'info');
    return hazard;
  }

  createConeMesh(x, z, coneMat, whiteMat) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.85, 10), coneMat);
    cone.position.y = 0.425;
    cone.castShadow = true;
    g.add(cone);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.18, 10), whiteMat);
    stripe.position.y = 0.52;
    g.add(stripe);

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.06, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
    );
    base.position.y = 0.03;
    g.add(base);

    g.position.set(x, 0, z);
    return g;
  }

  removeHazard(hazardId) {
    const idx = this.hazards.findIndex((h) => h.id === hazardId);
    if (idx === -1) return false;
    const [removed] = this.hazards.splice(idx, 1);
    this.scene.remove(removed.mesh);
    this.logEvent(`Cleared ${removed.type} at ${removed.street}`, 'clear');
    return true;
  }

  clearAll() {
    for (const h of this.hazards) {
      this.scene.remove(h.mesh);
    }
    this.hazards.length = 0;
    this.logEvent('All roadblocks and hazards cleared', 'clear');
  }

  update(dt) {
    this._beaconTimer += dt * 4.2;
    const flashOn = Math.sin(this._beaconTimer * Math.PI) > 0;
    const pulse = 0.35 + (Math.sin(this._beaconTimer * 1.3) * 0.5 + 0.5) * 0.4;

    for (const h of this.hazards) {
      const activeHex = h.type === 'stalled' ? 0xf59e0b : (h.type === 'cone' ? 0xfacc15 : 0xf97316);
      for (const bMat of h.beacons) {
        bMat.color.setHex(flashOn ? activeHex : 0x3b1f08);
      }
      h.ringMat.opacity = pulse;
    }
  }
}
