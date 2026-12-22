import * as THREE from 'three';
import { GRID_COUNT, BLOCK_SIZE, ROAD_WIDTH, LANE_OFFSET, gridCoord } from './world.js';
import { sound } from './audio.js';

export const VEHICLE_TYPES = ['sedan', 'robotaxi', 'shuttle', 'emergency'];

const PALETTES = {
  sedan: [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0xf8fafc, 0x8b5cf6, 0x06b6d4, 0x14b8a6],
  robotaxi: [0x0284c7, 0x0f766e, 0x7c3aed, 0xd97706, 0x475569, 0x059669],
  shuttle: [0x38bdf8, 0x4ade80, 0xa855f7, 0xfbbf24],
  emergency: [0xf8fafc], // White with red/blue stripes
};

// Travel Directions: 0 = +X (East), 1 = +Z (South), 2 = -X (West), 3 = -Z (North)
export const DIRS = [
  { dx: 1, dz: 0, angle: Math.PI / 2, axis: 'x', name: 'East' },
  { dx: 0, dz: 1, angle: 0, axis: 'z', name: 'South' },
  { dx: -1, dz: 0, angle: -Math.PI / 2, axis: 'x', name: 'West' },
  { dx: 0, dz: -1, angle: Math.PI, axis: 'z', name: 'North' },
];

export function laneOffsetVec(dirIdx) {
  switch (dirIdx) {
    case 0: return { ox: 0, oz: LANE_OFFSET };   // +X -> right lane is +Z
    case 1: return { ox: -LANE_OFFSET, oz: 0 };  // +Z -> right lane is -X
    case 2: return { ox: 0, oz: -LANE_OFFSET };  // -X -> right lane is -Z
    case 3: return { ox: LANE_OFFSET, oz: 0 };   // -Z -> right lane is +X
    default: return { ox: 0, oz: 0 };
  }
}

// Shared procedural additive glow textures for headlight beams & brake pools
let _headlightPoolTex = null;
let _brakePoolTex = null;

function getHeadlightPoolTexture() {
  if (_headlightPoolTex) return _headlightPoolTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(64, 256, 64, 0);
  grad.addColorStop(0, 'rgba(255, 249, 214, 0.72)');
  grad.addColorStop(0.35, 'rgba(255, 245, 200, 0.28)');
  grad.addColorStop(1, 'rgba(255, 245, 200, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(46, 256);
  ctx.lineTo(82, 256);
  ctx.lineTo(126, 0);
  ctx.lineTo(2, 0);
  ctx.closePath();
  ctx.fill();
  _headlightPoolTex = new THREE.CanvasTexture(canvas);
  _headlightPoolTex.colorSpace = THREE.SRGBColorSpace;
  return _headlightPoolTex;
}

function getBrakePoolTexture() {
  if (_brakePoolTex) return _brakePoolTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 40, 40, 0.85)');
  grad.addColorStop(0.45, 'rgba(239, 68, 68, 0.35)');
  grad.addColorStop(1, 'rgba(239, 68, 68, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  _brakePoolTex = new THREE.CanvasTexture(canvas);
  _brakePoolTex.colorSpace = THREE.SRGBColorSpace;
  return _brakePoolTex;
}

const PATH_SEGMENTS = 14;
const BBOX_POOL_SIZE = 6;

export class AutonomousCar {
  constructor(id, scene, world, modelType = null) {
    this.id = id;
    this.scene = scene;
    this.world = world;

    // Vehicle Type
    if (!modelType) {
      if (id === 1) {
        this.modelType = 'robotaxi';
      } else if (id === 5) {
        this.modelType = 'emergency';
      } else {
        const rand = Math.random();
        this.modelType = rand < 0.45 ? 'sedan' : (rand < 0.8 ? 'robotaxi' : 'shuttle');
      }
    } else {
      this.modelType = modelType;
    }

    const colorList = PALETTES[this.modelType] || PALETTES.sedan;
    this.color = colorList[id % colorList.length];

    // Performance parameters
    this.isEmergency = this.modelType === 'emergency';
    this.maxSpeed = this.isEmergency ? 14.5 : 8.5 + Math.random() * 4.0;
    this.speed = this.maxSpeed * 0.4;
    this.throttle = 0;
    this.brake = 0;
    this.steeringAngle = 0; // Front wheel turn angle in radians
    this.isBraking = false;
    this.distanceTraveled = 0;
    this.aiState = 'CRUISING';
    this.nearestObstacleDist = 999;

    // Manual driving override
    this.isManual = false;
    this.manualInputs = { forward: false, backward: false, left: false, right: false, handbrake: false };

    // Navigation grid state
    this.gx = Math.floor(Math.random() * GRID_COUNT);
    this.gz = Math.floor(Math.random() * GRID_COUNT);
    this.dirIdx = this.pickValidDirection(this.gx, this.gz, -1);
    this.nextTurn = 'straight'; // 'straight', 'left', 'right'

    const next = this.nextGrid(this.gx, this.gz, this.dirIdx);
    this.targetGx = next.gx;
    this.targetGz = next.gz;

    // Visual options
    this.sensorVis = {
      lidar: false,
      radar: false,
      path: false,
      ring: false,
    };

    // Turn indicator blinker
    this.blinkerActive = null; // 'left' | 'right' | null
    this.blinkerTimer = 0;
    this.blinkerOn = false;

    // Strobe light timer for emergency
    this.strobeTimer = 0;
    this.strobePhase = false;

    // Smooth turning curve waypoints
    this.isTurning = false;
    this.turnProgress = 0;
    this.turnStartPos = new THREE.Vector3();
    this.turnTargetPos = new THREE.Vector3();
    this.turnStartAngle = 0;
    this.turnTargetAngle = 0;
    this.weatherMode = 'day';
    this.scanPulseTime = Math.random() * 10;
    this.hazardWaitTimer = 0;
    this.jaywalkLogCooldown = 0;
    this.onHazardEvent = null;

    this.mesh = this.buildMesh();
    this.mesh.userData.car = this;

    // Initial position on right lane
    const off = laneOffsetVec(this.dirIdx);
    this.mesh.position.set(
      gridCoord(this.gx) + off.ox,
      0.0,
      gridCoord(this.gz) + off.oz
    );
    this.mesh.rotation.y = DIRS[this.dirIdx].angle;

    this.scene.add(this.mesh);
  }

  buildMesh() {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: this.color,
      metalness: 0.55,
      roughness: 0.28,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.9,
      roughness: 0.1,
    });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });

    // Chassis dimensions based on model
    let l = 4.3, w = 2.1, h = 0.75;
    if (this.modelType === 'robotaxi') {
      l = 4.5; w = 2.2; h = 0.88;
    } else if (this.modelType === 'shuttle') {
      l = 4.8; w = 2.25; h = 1.1;
    } else if (this.modelType === 'emergency') {
      l = 4.9; w = 2.2; h = 0.95;
    }

    // Lower Chassis Body
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), bodyMat);
    chassis.position.y = 0.72;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    // Aerodynamic Bumper & Skirts
    const bumperFront = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.45, 0.4), blackMat);
    bumperFront.position.set(0, 0.52, l / 2 + 0.12);
    group.add(bumperFront);

    const bumperRear = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h * 0.45, 0.4), blackMat);
    bumperRear.position.set(0, 0.52, -l / 2 - 0.12);
    group.add(bumperRear);

    // Cabin / Greenhouse
    if (this.modelType === 'shuttle') {
      // Large boxy passenger glass capsule
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 1.25, l * 0.78), glassMat);
      cabin.position.set(0, 1.62, 0);
      cabin.castShadow = true;
      group.add(cabin);

      // Roof cap
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.18, l * 0.8), bodyMat);
      roof.position.set(0, 2.3, 0);
      group.add(roof);
    } else {
      // Slanted sleek cabin
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.7, l * 0.58), glassMat);
      cabin.position.set(0, 1.4, -0.2);
      cabin.castShadow = true;
      group.add(cabin);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.12, l * 0.52), bodyMat);
      roof.position.set(0, 1.78, -0.2);
      group.add(roof);
    }

    // Wheels: front steering assemblies & rear wheels
    this.wheels = [];
    this.frontWheelSteerGroups = [];

    const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.32, 10);
    rimGeo.rotateZ(Math.PI / 2);

    const wheelZFront = l * 0.32;
    const wheelZRear = -l * 0.32;
    const wheelX = w * 0.5 + 0.04;

    // Front Left & Right (steerable)
    [-wheelX, wheelX].forEach((xPos) => {
      const steerGroup = new THREE.Group();
      steerGroup.position.set(xPos, 0.38, wheelZFront);

      const wheelMesh = new THREE.Mesh(wheelGeo, blackMat);
      wheelMesh.castShadow = true;
      const rimMesh = new THREE.Mesh(rimGeo, chromeMat);
      wheelMesh.add(rimMesh);

      steerGroup.add(wheelMesh);
      group.add(steerGroup);

      this.frontWheelSteerGroups.push(steerGroup);
      this.wheels.push(wheelMesh);
    });

    // Rear Left & Right (fixed)
    [-wheelX, wheelX].forEach((xPos) => {
      const wheelMesh = new THREE.Mesh(wheelGeo, blackMat);
      wheelMesh.position.set(xPos, 0.38, wheelZRear);
      wheelMesh.castShadow = true;
      const rimMesh = new THREE.Mesh(rimGeo, chromeMat);
      wheelMesh.add(rimMesh);

      group.add(wheelMesh);
      this.wheels.push(wheelMesh);
    });

    // Autonomous Sensor Array & LiDAR Pucks
    this.lidarPucks = [];

    if (this.modelType === 'robotaxi' || this.modelType === 'emergency') {
      // Waymo / Cruise style roof sensor rack
      const rack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.14, l * 0.32), blackMat);
      rack.position.set(0, 1.9, -0.2);
      group.add(rack);

      // Central Spinning LiDAR
      const centerPuck = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.22, 0.25, 14),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      centerPuck.position.set(0, 2.12, -0.2);
      group.add(centerPuck);
      this.lidarPucks.push(centerPuck);

      // Flanking Auxiliary LiDARs
      [-0.45, 0.45].forEach((offset) => {
        const sidePuck = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.14, 0.16, 12),
          new THREE.MeshBasicMaterial({ color: 0x06b6d4 })
        );
        sidePuck.position.set(offset, 2.05, -0.2);
        group.add(sidePuck);
        this.lidarPucks.push(sidePuck);
      });
    } else {
      // Sleek single puck for sedan / shuttle
      const puckBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.18, 12), blackMat);
      puckBase.position.set(0, 1.92, -0.2);
      group.add(puckBase);

      const puck = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.16, 12),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      puck.position.set(0, 2.08, -0.2);
      group.add(puck);
      this.lidarPucks.push(puck);
    }

    // Emergency Flashing Strobe Bar (if emergency ambulance)
    if (this.isEmergency) {
      this.strobeRedMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      this.strobeBlueMat = new THREE.MeshBasicMaterial({ color: 0x0000ff });

      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.35), blackMat);
      lightBar.position.set(0, 2.15, 0.2);
      group.add(lightBar);

      this.strobeRed = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.28), this.strobeRedMat);
      this.strobeRed.position.set(-0.4, 2.22, 0.2);
      group.add(this.strobeRed);

      this.strobeBlue = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.28), this.strobeBlueMat);
      this.strobeBlue.position.set(0.4, 2.22, 0.2);
      group.add(this.strobeBlue);
    }

    // Headlights (Front is +Z)
    this.headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    [-w * 0.34, w * 0.34].forEach((xPos) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.08), this.headlightMat);
      hl.position.set(xPos, 0.8, l / 2 + 0.02);
      group.add(hl);
    });

    // Headlight ground beam glow pool (visible in Sunset, Night, Rain)
    this.headlightPoolMat = new THREE.MeshBasicMaterial({
      map: getHeadlightPoolTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const hlPool = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 12.5), this.headlightPoolMat);
    hlPool.rotation.x = -Math.PI / 2;
    hlPool.position.set(0, 0.055, l / 2 + 6.1);
    group.add(hlPool);

    // Taillights / Brake Lights (Rear is -Z)
    this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
    [-w * 0.34, w * 0.34].forEach((xPos) => {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.08), this.brakeLightMat);
      bl.position.set(xPos, 0.8, -l / 2 - 0.02);
      group.add(bl);
    });

    // Rear brake/taillight ground glow pool
    this.brakePoolMat = new THREE.MeshBasicMaterial({
      map: getBrakePoolTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const brPool = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 5.2), this.brakePoolMat);
    brPool.rotation.x = -Math.PI / 2;
    brPool.position.set(0, 0.055, -l / 2 - 2.3);
    group.add(brPool);

    // Amber Turn Signal Blinkers (Front & Rear corners)
    this.blinkerLeftMat = new THREE.MeshBasicMaterial({ color: 0x451a03 });
    this.blinkerRightMat = new THREE.MeshBasicMaterial({ color: 0x451a03 });

    // Left blinkers (-X side)
    const blf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.08), this.blinkerLeftMat);
    blf.position.set(-w * 0.44, 0.8, l / 2 + 0.02);
    group.add(blf);
    const blr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.08), this.blinkerLeftMat);
    blr.position.set(-w * 0.44, 0.8, -l / 2 - 0.02);
    group.add(blr);

    // Right blinkers (+X side)
    const brf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.08), this.blinkerRightMat);
    brf.position.set(w * 0.44, 0.8, l / 2 + 0.02);
    group.add(brf);
    const brr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.08), this.blinkerRightMat);
    brr.position.set(w * 0.44, 0.8, -l / 2 - 0.02);
    group.add(brr);

    // Sensor Visualizer 1: Ground Holographic Ring
    const ringGeo = new THREE.RingGeometry(2.0, 7.8, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: this.isEmergency ? 0xef4444 : 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.lidarRing = new THREE.Mesh(ringGeo, ringMat);
    this.lidarRing.rotation.x = -Math.PI / 2;
    this.lidarRing.position.y = 0.08;
    this.lidarRing.visible = false;
    group.add(this.lidarRing);

    // Sensor Visualizer 2: Forward Radar Cone
    this.radarConeMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coneGeo = new THREE.ConeGeometry(3.6, 11.5, 16, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    coneGeo.translate(0, 0, 5.75); // origin at front bumper
    this.radarCone = new THREE.Mesh(coneGeo, this.radarConeMat);
    this.radarCone.position.set(0, 0.7, l / 2);
    this.radarCone.visible = false;
    group.add(this.radarCone);

    // Sensor Visualizer 3: 360 LiDAR Rays, Concentric Pulsing Rings & Point Cloud Sweep
    this.lidarRaysGroup = new THREE.Group();
    const rayLineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 });
    this.lidarRayLines = [];
    for (let r = 0; r < 12; r++) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 2.1, -0.2),
        new THREE.Vector3(0, 0.3, 10.0),
      ]);
      const line = new THREE.Line(lineGeo, rayLineMat);
      this.lidarRaysGroup.add(line);
      this.lidarRayLines.push(line);
    }

    // Concentric pulsing cyan scan rings
    this.lidarScanRings = [];
    for (let i = 0; i < 2; i++) {
      const sGeo = new THREE.RingGeometry(0.92, 1.0, 48);
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sMesh = new THREE.Mesh(sGeo, sMat);
      sMesh.rotation.x = -Math.PI / 2;
      sMesh.position.y = 0.11;
      this.lidarRaysGroup.add(sMesh);
      this.lidarScanRings.push({ mesh: sMesh, mat: sMat, phase: i * 0.5 });
    }

    // Rotating 3D cyan LiDAR point cloud sweep (concentric rings of dots)
    const ptCount = 280;
    const ptPos = new Float32Array(ptCount * 3);
    const ptCol = new Float32Array(ptCount * 3);
    for (let i = 0; i < ptCount; i++) {
      const ring = i % 7;
      const radius = 3.2 + ring * 2.1 + (Math.random() - 0.5) * 0.45;
      const theta = (Math.floor(i / 7) / (ptCount / 7)) * Math.PI * 2 + ring * 0.11;
      ptPos[i * 3] = Math.sin(theta) * radius;
      ptPos[i * 3 + 1] = 0.18 + Math.random() * 0.25;
      ptPos[i * 3 + 2] = Math.cos(theta) * radius;
      // Bright cyan fading slightly outward
      const fade = 1.0 - (ring / 9);
      ptCol[i * 3] = 0.22 * fade;
      ptCol[i * 3 + 1] = 0.85 * fade;
      ptCol[i * 3 + 2] = 1.0 * fade;
    }
    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position', new THREE.BufferAttribute(ptPos, 3));
    ptGeo.setAttribute('color', new THREE.BufferAttribute(ptCol, 3));
    this.lidarPointCloud = new THREE.Points(
      ptGeo,
      new THREE.PointsMaterial({
        size: 0.28,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.lidarRaysGroup.add(this.lidarPointCloud);

    this.lidarRaysGroup.visible = false;
    group.add(this.lidarRaysGroup);

    // Dynamic wireframe bounding boxes for nearby detected vehicles & pedestrians (scene space)
    this.bboxPool = [];
    const carBoxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    for (let i = 0; i < BBOX_POOL_SIZE; i++) {
      const bMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
      const bLine = new THREE.LineSegments(carBoxEdges, bMat);
      bLine.visible = false;
      this.scene.add(bLine);
      this.bboxPool.push({ mesh: bLine, mat: bMat });
    }

    // Sensor Visualizer 4: Glowing Curved Trajectory Path Ribbon
    const ribbonVertCount = (PATH_SEGMENTS + 1) * 2;
    const ribbonPositions = new Float32Array(ribbonVertCount * 3);
    const ribbonColors = new Float32Array(ribbonVertCount * 3);
    const ribbonIndices = [];
    for (let i = 0; i < PATH_SEGMENTS; i++) {
      const base = i * 2;
      ribbonIndices.push(base, base + 1, base + 2);
      ribbonIndices.push(base + 1, base + 3, base + 2);
    }
    for (let i = 0; i <= PATH_SEGMENTS; i++) {
      const t = i / PATH_SEGMENTS;
      const fade = 1.0 - t * 0.82;
      for (let side = 0; side < 2; side++) {
        const idx = (i * 2 + side) * 3;
        ribbonColors[idx] = 0.2 * fade;
        ribbonColors[idx + 1] = 0.82 * fade;
        ribbonColors[idx + 2] = 1.0 * fade;
      }
    }
    const pathGeo = new THREE.BufferGeometry();
    pathGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPositions, 3));
    pathGeo.setAttribute('color', new THREE.BufferAttribute(ribbonColors, 3));
    pathGeo.setIndex(ribbonIndices);

    this.pathLine = new THREE.Mesh(
      pathGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.pathLine.visible = false;
    this.pathLine.frustumCulled = false;
    this.scene.add(this.pathLine);

    return group;
  }

  nextGrid(gx, gz, dirIdx) {
    return {
      gx: gx + DIRS[dirIdx].dx,
      gz: gz + DIRS[dirIdx].dz,
    };
  }

  isValidGrid(gx, gz) {
    return gx >= 0 && gx < GRID_COUNT && gz >= 0 && gz < GRID_COUNT;
  }

  pickValidDirection(gx, gz, currentDir) {
    const reverseDir = currentDir === -1 ? -1 : (currentDir + 2) % 4;
    const valid = [];
    for (let d = 0; d < 4; d++) {
      if (d === reverseDir) continue;
      const n = this.nextGrid(gx, gz, d);
      if (this.isValidGrid(n.gx, n.gz)) valid.push(d);
    }
    if (valid.length === 0) return reverseDir >= 0 ? reverseDir : 0;

    // Determine upcoming turn type for blinker:
    if (valid.includes(currentDir) && Math.random() < 0.6) {
      this.nextTurn = 'straight';
      return currentDir;
    }
    const chosen = valid[Math.floor(Math.random() * valid.length)];
    if (currentDir >= 0) {
      const turnDiff = (chosen - currentDir + 4) % 4;
      this.nextTurn = turnDiff === 1 ? 'right' : (turnDiff === 3 ? 'left' : 'straight');
    }
    return chosen;
  }

  setSensorVis(type, active) {
    this.sensorVis[type] = active;
    if (type === 'ring') this.lidarRing.visible = active;
    if (type === 'radar') this.radarCone.visible = active;
    if (type === 'lidar') {
      this.lidarRaysGroup.visible = active;
      if (!active && this.bboxPool) {
        this.bboxPool.forEach((b) => { b.mesh.visible = false; });
      }
    }
    if (type === 'path') this.pathLine.visible = active;
  }

  setWeatherMode(preset) {
    this.weatherMode = preset;
    const isLowLight = preset === 'night' || preset === 'rain' || preset === 'sunset';
    if (this.headlightPoolMat) {
      this.headlightPoolMat.opacity = preset === 'night' ? 0.78 : (preset === 'rain' ? 0.68 : (preset === 'sunset' ? 0.38 : 0.0));
    }
    if (this.headlightMat) {
      this.headlightMat.color.setHex(isLowLight ? 0xffffff : 0xfef9c3);
    }
  }

  setManualMode(enabled) {
    this.isManual = enabled;
    if (enabled) {
      this.aiState = 'MANUAL CONTROL';
    }
  }

  update(dt, allCars, pedestrians = [], hazards = []) {
    // Strobe lights for emergency vehicle
    if (this.isEmergency && this.strobeRed && this.strobeBlue) {
      this.strobeTimer += dt * 8.0;
      const phase = Math.floor(this.strobeTimer) % 2 === 0;
      this.strobeRed.material.color.setHex(phase ? 0xff0000 : 0x220000);
      this.strobeBlue.material.color.setHex(!phase ? 0x0088ff : 0x000022);
    }

    if (this.isManual) {
      this.updateManualPhysics(dt, allCars, hazards, pedestrians);
    } else {
      this.updateAutonomousAI(dt, allCars, pedestrians, hazards);
    }

    // Brake lights illumination & rear asphalt glow pool
    const braking = this.isBraking || this.brake > 0.1 || (this.speed < 0.6 && !this.isManual);
    this.brakeLightMat.color.setHex(braking ? 0xff1e1e : 0x7f1d1d);
    if (this.brakePoolMat) {
      const isLowLight = this.weatherMode === 'night' || this.weatherMode === 'rain' || this.weatherMode === 'sunset';
      if (braking) {
        this.brakePoolMat.opacity = isLowLight ? 0.72 : 0.25;
      } else {
        this.brakePoolMat.opacity = isLowLight ? 0.22 : 0.0;
      }
    }

    // Front wheels steering angle
    for (const sg of this.frontWheelSteerGroups) {
      sg.rotation.y = this.steeringAngle;
    }

    // Spin wheels according to speed
    const wheelRot = this.speed * dt * 2.6;
    for (const w of this.wheels) {
      w.rotation.x += wheelRot;
    }

    // Spin LiDAR sensor pucks
    for (const puck of this.lidarPucks) {
      puck.rotation.y += dt * 9.5;
    }
    if (this.lidarRing.visible) {
      this.lidarRing.rotation.z += dt * 1.8;
    }

    // Turn indicator blinkers
    if (this.blinkerActive) {
      this.blinkerTimer += dt * 3.5;
      this.blinkerOn = Math.sin(this.blinkerTimer * Math.PI) > 0;
      const activeMat = this.blinkerActive === 'left' ? this.blinkerLeftMat : this.blinkerRightMat;
      activeMat.color.setHex(this.blinkerOn ? 0xfacc15 : 0x451a03);
    } else {
      this.blinkerLeftMat.color.setHex(0x451a03);
      this.blinkerRightMat.color.setHex(0x451a03);
    }

    // Update dynamic LiDAR rays, point cloud, pulsing rings & wireframe bounding boxes if visible
    if (this.sensorVis.lidar) {
      this.scanPulseTime += dt;
      this.updateLidarRays(allCars, pedestrians, hazards);
    }

    // Update projected curved path ribbon if visible
    if (this.sensorVis.path) {
      this.updatePathLine();
    }
  }

  updateAutonomousAI(dt, allCars, pedestrians, hazards = []) {
    const dir = DIRS[this.dirIdx];
    const off = laneOffsetVec(this.dirIdx);

    const targetX = gridCoord(this.targetGx) + off.ox;
    const targetZ = gridCoord(this.targetGz) + off.oz;

    const toTargetX = targetX - this.mesh.position.x;
    const toTargetZ = targetZ - this.mesh.position.z;
    const distToIntersection = Math.hypot(toTargetX, toTargetZ);

    let desiredSpeed = this.maxSpeed;
    this.isBraking = false;
    this.aiState = 'CRUISING';
    this.nearestObstacleDist = 999;

    // 1. Activate blinker when approaching intersection to turn
    if (distToIntersection < 14.0 && distToIntersection > 2.0) {
      if (this.nextTurn === 'left') this.blinkerActive = 'left';
      else if (this.nextTurn === 'right') this.blinkerActive = 'right';
      else this.blinkerActive = null;
    } else if (distToIntersection <= 2.0) {
      this.blinkerActive = null;
    }

    // 2. Traffic Light Obedience (Green / Amber / Red)
    const stopLineDist = ROAD_WIDTH / 2 + 2.8;
    if (distToIntersection < stopLineDist + 5.5 && distToIntersection > stopLineDist - 1.5) {
      const signalState = this.world.canPass(this.targetGx, this.targetGz, dir.axis);

      if (signalState === 'STOP') {
        desiredSpeed = 0;
        this.isBraking = true;
        this.aiState = 'YIELDING (TRAFFIC LIGHT)';
      } else if (signalState === 'CAUTION') {
        // Yellow light: slow down if far enough
        if (distToIntersection > stopLineDist + 1.5) {
          desiredSpeed = 0;
          this.isBraking = true;
          this.aiState = 'STOPPING (AMBER SIGNAL)';
        }
      }
    }

    // 3. Emergency Vehicle Priority Yielding
    for (const other of allCars) {
      if (other.id === this.id || !other.isEmergency) continue;
      const dist = this.mesh.position.distanceTo(other.mesh.position);
      if (dist < 18.0) {
        desiredSpeed = Math.min(desiredSpeed, 2.5);
        this.isBraking = true;
        this.aiState = 'YIELDING (EMERGENCY VEHICLE)';
        break;
      }
    }

    // 4. Front Radar / LiDAR Collision Avoidance (Vehicles ahead)
    const forwardX = Math.sin(this.mesh.rotation.y);
    const forwardZ = Math.cos(this.mesh.rotation.y);

    for (const other of allCars) {
      if (other.id === this.id) continue;
      const ox = other.mesh.position.x - this.mesh.position.x;
      const oz = other.mesh.position.z - this.mesh.position.z;
      const dist = Math.hypot(ox, oz);
      if (dist > 14.0) continue;

      const forwardProj = ox * forwardX + oz * forwardZ;
      const lateralDist = Math.abs(ox * -forwardZ + oz * forwardX);

      // Vehicle is ahead in our travel path
      if (forwardProj > 0.8 && lateralDist < 2.5) {
        this.nearestObstacleDist = Math.min(this.nearestObstacleDist, forwardProj);
        if (forwardProj < 5.8) {
          desiredSpeed = 0;
          this.isBraking = true;
          this.aiState = 'AVOIDING COLLISION';
          break;
        } else {
          desiredSpeed = Math.min(desiredSpeed, other.speed * 0.8);
          this.isBraking = true;
          this.aiState = 'FOLLOWING VEHICLE';
        }
      }
    }

    // 5. Pedestrian Crosswalk & Emergency Jaywalker Braking
    if (this.jaywalkLogCooldown > 0) this.jaywalkLogCooldown -= dt;
    for (const ped of pedestrians) {
      const px = ped.mesh.position.x - this.mesh.position.x;
      const pz = ped.mesh.position.z - this.mesh.position.z;
      const dist = Math.hypot(px, pz);
      const isJaywalking = ped.state === 'JAYWALKING';
      if (dist > (isJaywalking ? 17.5 : 14.0)) continue;

      const forwardProj = px * forwardX + pz * forwardZ;
      const lateralDist = Math.abs(px * -forwardZ + pz * forwardX);

      if (isJaywalking && forwardProj > 0.3 && lateralDist < 4.1) {
        this.nearestObstacleDist = Math.min(this.nearestObstacleDist, forwardProj);
        desiredSpeed = 0;
        this.isBraking = true;
        this.aiState = 'EMERGENCY BRAKE (JAYWALKER)';
        if (this.jaywalkLogCooldown <= 0 && this.onHazardEvent) {
          this.jaywalkLogCooldown = 4.5;
          this.onHazardEvent(`Unit #${this.id} emergency-braked for jaywalker!`, 'jaywalk');
        }
        break;
      }

      // Check if pedestrian is in the car's lane or actively crossing the crosswalk ahead
      if (forwardProj > 0.6 && lateralDist < 3.2) {
        this.nearestObstacleDist = Math.min(this.nearestObstacleDist, forwardProj);
        if (forwardProj < 7.5 || ped.state === 'CROSSING_ROAD') {
          desiredSpeed = 0;
          this.isBraking = true;
          this.aiState = 'YIELDING (PEDESTRIAN)';
          break;
        } else {
          desiredSpeed = Math.min(desiredSpeed, 3.2);
          this.isBraking = true;
          this.aiState = 'CAUTION (PEDESTRIAN AHEAD)';
        }
      }
    }

    // 6. Roadblock & Hazard Detection + Smart U-Turn Rerouting
    let blockedByHazard = false;
    for (const h of hazards) {
      const hx = h.x - this.mesh.position.x;
      const hz = h.z - this.mesh.position.z;
      const dist = Math.hypot(hx, hz);
      if (dist > 18.0) continue;

      const forwardProj = hx * forwardX + hz * forwardZ;
      const lateralDist = Math.abs(hx * -forwardZ + hz * forwardX);
      if (forwardProj > 0.3 && lateralDist < h.radius + 0.9) {
        this.nearestObstacleDist = Math.min(this.nearestObstacleDist, forwardProj);
        if (forwardProj < 9.5) {
          desiredSpeed = 0;
          this.isBraking = true;
          this.aiState = 'AVOIDING HAZARD';
          blockedByHazard = true;
          break;
        } else {
          desiredSpeed = Math.min(desiredSpeed, 3.0);
          this.isBraking = true;
          this.aiState = 'HAZARD AHEAD (BRAKING)';
        }
      }
    }

    if (blockedByHazard) {
      this.hazardWaitTimer += dt;
      if (this.hazardWaitTimer > 0.85) {
        // Reroute: reverse direction back to previous intersection on opposite clear lane
        this.hazardWaitTimer = 0;
        const oldTargetGx = this.targetGx;
        const oldTargetGz = this.targetGz;
        const prevGx = this.gx;
        const prevGz = this.gz;
        this.dirIdx = (this.dirIdx + 2) % 4;
        this.gx = oldTargetGx;
        this.gz = oldTargetGz;
        if (this.isValidGrid(prevGx, prevGz)) {
          this.targetGx = prevGx;
          this.targetGz = prevGz;
        } else {
          const next = this.nextGrid(this.gx, this.gz, this.dirIdx);
          this.targetGx = THREE.MathUtils.clamp(next.gx, 0, GRID_COUNT - 1);
          this.targetGz = THREE.MathUtils.clamp(next.gz, 0, GRID_COUNT - 1);
        }
        const newOff = laneOffsetVec(this.dirIdx);
        if (DIRS[this.dirIdx].axis === 'x') {
          this.mesh.position.z = gridCoord(this.targetGz) + newOff.oz;
        } else {
          this.mesh.position.x = gridCoord(this.targetGx) + newOff.ox;
        }
        this.mesh.rotation.y = DIRS[this.dirIdx].angle;
        this.speed = 2.6;
        this.isBraking = false;
        this.aiState = 'REROUTING (DETOUR)';
        if (this.onHazardEvent) {
          this.onHazardEvent(`Unit #${this.id} rerouted around road hazard`);
        }
      }
    } else {
      this.hazardWaitTimer = Math.max(0, this.hazardWaitTimer - dt * 0.8);
    }

    // Update Radar Cone color based on detection
    if (this.radarConeMat) {
      if (desiredSpeed === 0 && this.isBraking) {
        this.radarConeMat.color.setHex(0xef4444); // Red warning
      } else if (this.isBraking) {
        this.radarConeMat.color.setHex(0xf59e0b); // Amber caution
      } else {
        this.radarConeMat.color.setHex(0x22c55e); // Green clear
      }
    }

    // Acceleration & Braking Dynamics
    const accelRate = desiredSpeed < this.speed ? 16.0 : 6.0;
    if (this.speed < desiredSpeed) {
      this.speed = Math.min(desiredSpeed, this.speed + accelRate * dt);
      this.throttle = (this.speed / this.maxSpeed);
      this.brake = 0;
    } else {
      this.speed = Math.max(desiredSpeed, this.speed - accelRate * dt);
      this.throttle = 0;
      this.brake = Math.min(1.0, (accelRate * dt) / 2.0);
    }

    // Intersection Waypoint Routing & Transition
    if (distToIntersection < 1.4) {
      this.gx = this.targetGx;
      this.gz = this.targetGz;
      this.dirIdx = this.pickValidDirection(this.gx, this.gz, this.dirIdx);
      const next = this.nextGrid(this.gx, this.gz, this.dirIdx);
      this.targetGx = next.gx;
      this.targetGz = next.gz;
    }

    // Smooth Steer Angle Calculation toward Target Waypoint
    const moveDirX = toTargetX / (distToIntersection || 1);
    const moveDirZ = toTargetZ / (distToIntersection || 1);
    const targetAngle = Math.atan2(moveDirX, moveDirZ);

    let angleDiff = targetAngle - this.mesh.rotation.y;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    this.steeringAngle = THREE.MathUtils.clamp(angleDiff * 1.5, -0.65, 0.65);
    this.mesh.rotation.y += angleDiff * Math.min(1, dt * 6.5);

    // Position updates
    const ds = this.speed * dt;
    this.mesh.position.x += Math.sin(this.mesh.rotation.y) * ds;
    this.mesh.position.z += Math.cos(this.mesh.rotation.y) * ds;
    this.distanceTraveled += ds;
  }

  updateManualPhysics(dt, allCars, hazards = [], pedestrians = []) {
    const inputs = this.manualInputs;

    // Acceleration / Reverse
    const maxRev = -this.maxSpeed * 0.45;
    if (inputs.forward) {
      this.speed = Math.min(this.maxSpeed, this.speed + 12.0 * dt);
      this.throttle = Math.max(0, this.speed / this.maxSpeed);
      this.brake = 0;
    } else if (inputs.backward) {
      if (this.speed > 0.5) {
        this.speed = Math.max(0, this.speed - 22.0 * dt);
        this.brake = 1.0;
        this.throttle = 0;
      } else {
        this.speed = Math.max(maxRev, this.speed - 7.0 * dt);
        this.throttle = Math.abs(this.speed / maxRev);
        this.brake = 0;
      }
    } else {
      // Natural rolling drag
      this.speed *= Math.max(0, 1 - dt * 1.5);
      this.throttle = 0;
      this.brake = 0;
    }

    if (inputs.handbrake) {
      this.speed *= Math.max(0, 1 - dt * 8.0);
      this.brake = 1.0;
    }

    // Steering input
    const maxSteer = 0.55;
    const steerSpeed = 3.5;
    if (inputs.left) {
      this.steeringAngle = THREE.MathUtils.clamp(this.steeringAngle + steerSpeed * dt, -maxSteer, maxSteer);
    } else if (inputs.right) {
      this.steeringAngle = THREE.MathUtils.clamp(this.steeringAngle - steerSpeed * dt, -maxSteer, maxSteer);
    } else {
      this.steeringAngle *= Math.max(0, 1 - dt * 5.0);
    }

    // Autonomous Emergency Braking (AEB) assist in manual mode
    const forwardX = Math.sin(this.mesh.rotation.y);
    const forwardZ = Math.cos(this.mesh.rotation.y);
    this.isBraking = inputs.backward && this.speed > 0.5;

    for (const other of allCars) {
      if (other.id === this.id) continue;
      const ox = other.mesh.position.x - this.mesh.position.x;
      const oz = other.mesh.position.z - this.mesh.position.z;
      const dist = Math.hypot(ox, oz);
      if (dist < 5.2) {
        const forwardProj = ox * forwardX + oz * forwardZ;
        if (forwardProj > 0.4 && this.speed > 0) {
          // AEB trigger
          this.speed = Math.max(0, this.speed - 30.0 * dt);
          this.isBraking = true;
          this.aiState = 'MANUAL AEB TRIGGERED!';
          break;
        }
      }
    }
    for (const h of hazards) {
      const hx = h.x - this.mesh.position.x;
      const hz = h.z - this.mesh.position.z;
      const dist = Math.hypot(hx, hz);
      if (dist < h.radius + 3.2) {
        const forwardProj = hx * forwardX + hz * forwardZ;
        if (forwardProj > 0.4 && this.speed > 0) {
          this.speed = Math.max(0, this.speed - 32.0 * dt);
          this.isBraking = true;
          this.aiState = 'MANUAL AEB (HAZARD)!';
          break;
        }
      }
    }
    for (const ped of pedestrians) {
      if (ped.state !== 'JAYWALKING') continue;
      const px = ped.mesh.position.x - this.mesh.position.x;
      const pz = ped.mesh.position.z - this.mesh.position.z;
      const dist = Math.hypot(px, pz);
      if (dist < 10.5) {
        const forwardProj = px * forwardX + pz * forwardZ;
        if (forwardProj > 0.3 && this.speed > 0) {
          this.speed = Math.max(0, this.speed - 36.0 * dt);
          this.isBraking = true;
          this.aiState = 'MANUAL AEB (JAYWALKER)!';
          break;
        }
      }
    }

    // Apply rotation and displacement
    if (Math.abs(this.speed) > 0.1) {
      const turnRate = (this.speed / 4.2) * Math.sin(this.steeringAngle);
      this.mesh.rotation.y += turnRate * dt;
    }

    const ds = this.speed * dt;
    this.mesh.position.x += Math.sin(this.mesh.rotation.y) * ds;
    this.mesh.position.z += Math.cos(this.mesh.rotation.y) * ds;
    this.distanceTraveled += Math.abs(ds);
  }

  updateLidarRays(allCars, pedestrians = [], hazards = []) {
    const rayCount = this.lidarRayLines.length;
    const baseAngle = this.lidarPucks[0] ? this.lidarPucks[0].rotation.y : 0;

    // Rotate 3D point cloud sweep
    if (this.lidarPointCloud) {
      this.lidarPointCloud.rotation.y = baseAngle * 0.25;
    }

    // Animate concentric pulsing scan rings
    if (this.lidarScanRings) {
      for (const ring of this.lidarScanRings) {
        const p = (this.scanPulseTime * 0.55 + ring.phase) % 1.0;
        const radius = 2.6 + p * 14.0;
        ring.mesh.scale.set(radius, radius, 1);
        ring.mat.opacity = (1.0 - p) * 0.65;
      }
    }

    for (let r = 0; r < rayCount; r++) {
      const angle = baseAngle + (r / rayCount) * Math.PI * 2;
      const maxRange = 14.0;

      let hitRange = maxRange;
      const rayDirX = Math.sin(this.mesh.rotation.y + angle);
      const rayDirZ = Math.cos(this.mesh.rotation.y + angle);

      for (const other of allCars) {
        if (other.id === this.id) continue;
        const ox = other.mesh.position.x - this.mesh.position.x;
        const oz = other.mesh.position.z - this.mesh.position.z;
        const dist = Math.hypot(ox, oz);
        if (dist > maxRange) continue;

        const dot = (ox * rayDirX + oz * rayDirZ) / (dist || 1);
        if (dot > 0.96) {
          hitRange = Math.min(hitRange, dist);
        }
      }

      const line = this.lidarRayLines[r];
      const localX = Math.sin(angle) * hitRange;
      const localZ = Math.cos(angle) * hitRange;
      const positions = line.geometry.attributes.position.array;
      positions[3] = localX;
      positions[4] = 0.3;
      positions[5] = localZ;
      line.geometry.attributes.position.needsUpdate = true;
    }

    // Update dynamic wireframe bounding boxes around closest detected vehicles & pedestrians
    if (this.bboxPool) {
      const candidates = [];
      for (const other of allCars) {
        if (other.id === this.id) continue;
        const dist = this.mesh.position.distanceTo(other.mesh.position);
        if (dist < 19.0) {
          candidates.push({
            kind: 'car',
            dist,
            x: other.mesh.position.x,
            y: 1.15,
            z: other.mesh.position.z,
            rotY: other.mesh.rotation.y,
            w: 2.55,
            h: other.modelType === 'shuttle' ? 2.55 : 2.1,
            l: 5.1,
          });
        }
      }
      for (const ped of pedestrians) {
        const dist = this.mesh.position.distanceTo(ped.mesh.position);
        const isJaywalking = ped.state === 'JAYWALKING';
        if (dist < (isJaywalking ? 22.0 : 16.0)) {
          candidates.push({
            kind: isJaywalking ? 'jaywalker' : 'ped',
            dist,
            x: ped.mesh.position.x,
            y: 1.25,
            z: ped.mesh.position.z,
            rotY: ped.mesh.rotation.y,
            w: isJaywalking ? 1.25 : 0.95,
            h: 2.25,
            l: isJaywalking ? 1.25 : 0.95,
          });
        }
      }
      for (const h of hazards) {
        const dist = Math.hypot(h.x - this.mesh.position.x, h.z - this.mesh.position.z);
        if (dist < 22.0) {
          candidates.push({
            kind: 'hazard',
            dist,
            x: h.x,
            y: 0.9,
            z: h.z,
            rotY: h.rotY,
            w: h.type === 'stalled' ? 2.6 : 3.9,
            h: 1.8,
            l: h.type === 'stalled' ? 4.8 : 2.6,
          });
        }
      }
      candidates.sort((a, b) => a.dist - b.dist);

      for (let i = 0; i < this.bboxPool.length; i++) {
        const box = this.bboxPool[i];
        const c = candidates[i];
        if (!c) {
          box.mesh.visible = false;
          continue;
        }
        box.mesh.visible = true;
        box.mesh.position.set(c.x, c.y, c.z);
        box.mesh.rotation.set(0, c.rotY, 0);
        box.mesh.scale.set(c.w, c.h, c.l);
        if (c.kind === 'jaywalker') {
          box.mat.color.setHex(0xef4444);
        } else if (c.kind === 'hazard') {
          box.mat.color.setHex(0xf97316);
        } else if (c.kind === 'ped') {
          box.mat.color.setHex(c.dist < 8.5 ? 0xf59e0b : 0xfacc15);
        } else {
          box.mat.color.setHex(c.dist < 7.5 ? 0xef4444 : (c.dist < 12.5 ? 0xf59e0b : 0x38bdf8));
        }
      }
    }
  }

  updatePathLine() {
    const pos = this.pathLine.geometry.attributes.position.array;
    const baseAngle = this.mesh.rotation.y;
    const halfWidth = 0.88;
    const stepDist = 1.65;

    let x = this.mesh.position.x + Math.sin(baseAngle) * 1.6;
    let z = this.mesh.position.z + Math.cos(baseAngle) * 1.6;
    let heading = baseAngle;
    const turnPerStep = this.steeringAngle * 0.19;

    for (let i = 0; i <= PATH_SEGMENTS; i++) {
      const rightX = Math.cos(heading);
      const rightZ = -Math.sin(heading);
      const idx = i * 6;
      const taper = 1.0 - (i / PATH_SEGMENTS) * 0.35;
      const w = halfWidth * taper;

      pos[idx] = x - rightX * w;
      pos[idx + 1] = 0.095;
      pos[idx + 2] = z - rightZ * w;

      pos[idx + 3] = x + rightX * w;
      pos[idx + 4] = 0.095;
      pos[idx + 5] = z + rightZ * w;

      heading += turnPerStep;
      x += Math.sin(heading) * stepDist;
      z += Math.cos(heading) * stepDist;
    }

    this.pathLine.geometry.attributes.position.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.mesh);
    if (this.pathLine) this.scene.remove(this.pathLine);
    if (this.bboxPool) {
      this.bboxPool.forEach((b) => this.scene.remove(b.mesh));
    }
  }
}
