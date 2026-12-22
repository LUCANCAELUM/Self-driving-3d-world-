import * as THREE from 'three';

export const GRID_COUNT = 5;       // 5x5 intersections
export const BLOCK_SIZE = 34;      // Distance between intersection centers
export const ROAD_WIDTH = 10.4;    // Total width of road
export const LANE_OFFSET = 2.5;    // Center of each lane from road center
export const WORLD_HALF = ((GRID_COUNT - 1) * BLOCK_SIZE) / 2 + BLOCK_SIZE;

export function gridCoord(i) {
  return (i - (GRID_COUNT - 1) / 2) * BLOCK_SIZE;
}

// Generate high quality procedural window facade textures
function createWindowTexture(mode = 'day') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const isNight = mode === 'night';
  const isSunset = mode === 'sunset';

  ctx.fillStyle = isNight ? '#070b14' : (isSunset ? '#2a1f2d' : '#334155');
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle horizontal architectural floor bands
  const rows = 16;
  const cols = 6;
  const padX = 8;
  const padY = 9;
  const winW = (canvas.width - padX * (cols + 1)) / cols;
  const winH = (canvas.height - padY * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    const bandY = padY * 0.5 + r * (winH + padY);
    ctx.fillStyle = isNight ? '#0f172a' : (isSunset ? '#3b2b3d' : '#475569');
    ctx.fillRect(0, bandY - 2, canvas.width, 3);

    for (let c = 0; c < cols; c++) {
      const rand = Math.random();
      const isLit = rand > (isNight ? 0.3 : (isSunset ? 0.45 : 0.65));

      if (isLit) {
        if (isNight) {
          ctx.fillStyle = rand > 0.52 ? '#fef08a' : (rand > 0.25 ? '#38bdf8' : '#fed7aa');
        } else if (isSunset) {
          ctx.fillStyle = rand > 0.35 ? '#fb923c' : '#fde047';
        } else {
          ctx.fillStyle = rand > 0.5 ? '#bae6fd' : '#93c5fd';
        }
      } else {
        ctx.fillStyle = isNight ? '#0b1120' : (isSunset ? '#1e1624' : '#1e293b');
      }

      const x = padX + c * (winW + padX);
      const y = padY + r * (winH + padY);
      ctx.fillRect(x, y, winW, winH);

      // Subtle glass sheen diagonal on lit daytime windows
      if (!isNight && isLit) {
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + winW * 0.55, y);
        ctx.lineTo(x, y + winH * 0.7);
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, winW, winH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Generate procedural asphalt grain albedo texture
function createAsphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#20242c';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 24 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Generate procedural wet-puddle roughness map for Rain mode
function createWetRoughnessTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#888888';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 28; i++) {
    const cx = Math.random() * 256;
    const cy = Math.random() * 256;
    const r = 14 + Math.random() * 34;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, '#181818'); // glossy puddle
    g.addColorStop(0.65, '#404040');
    g.addColorStop(1, 'rgba(136,136,136,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

// Soft radial glow texture (used for street light pools and 3D heatmap hotspots)
function createRadialGlowTexture(innerRgba = 'rgba(255,228,160,0.85)', midRgba = 'rgba(255,200,110,0.3)') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.45, midRgba);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Generate arrow decals for road lanes
function createTurnArrowCanvas(type = 'straight') {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (type === 'straight') {
    ctx.beginPath();
    ctx.moveTo(32, 20);
    ctx.lineTo(32, 105);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(18, 38);
    ctx.lineTo(32, 18);
    ctx.lineTo(46, 38);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SKY_PRESETS = {
  day: {
    top: new THREE.Color(0x2563eb),
    mid: new THREE.Color(0x7dd3fc),
    bottom: new THREE.Color(0xe0f2fe),
    sunColor: new THREE.Color(0xfffbeb),
    sunDir: new THREE.Vector3(0.42, 0.72, 0.36).normalize(),
    sunGlow: 0.45,
  },
  sunset: {
    top: new THREE.Color(0x3b1d5e),
    mid: new THREE.Color(0xd94662),
    bottom: new THREE.Color(0xfbbf24),
    sunColor: new THREE.Color(0xfde68a),
    sunDir: new THREE.Vector3(-0.75, 0.14, -0.5).normalize(),
    sunGlow: 0.95,
  },
  night: {
    top: new THREE.Color(0x020617),
    mid: new THREE.Color(0x0b1736),
    bottom: new THREE.Color(0x172554),
    sunColor: new THREE.Color(0x93c5fd),
    sunDir: new THREE.Vector3(-0.5, 0.55, -0.45).normalize(),
    sunGlow: 0.25,
  },
  rain: {
    top: new THREE.Color(0x0f172a),
    mid: new THREE.Color(0x1e293b),
    bottom: new THREE.Color(0x334155),
    sunColor: new THREE.Color(0x94a3b8),
    sunDir: new THREE.Vector3(0.2, 0.8, 0.2).normalize(),
    sunGlow: 0.1,
  },
};

export class CityWorld {
  constructor(scene, maxAnisotropy = 1) {
    this.scene = scene;
    this.maxAnisotropy = maxAnisotropy;
    this.trafficLights = new Map(); // key: "gx,gz" -> light data
    this.buildingMaterials = [];
    this.neonSigns = [];
    this.towerAccentMats = [];
    this.streetLights = [];
    this.streetBulbs = [];
    this.streetGlowPools = [];
    this.fountains = [];
    this.monorailTrains = [];
    this.weather = 'day';
    this.heatmapVisible = false;
    this.heatmapGroup = new THREE.Group();
    this.heatmapGroup.visible = false;
    this.heatmapIntersections = new Map();
    this.heatmapCorridors = { horizontal: [], vertical: [] };
    this.scene.add(this.heatmapGroup);

    // Facade textures
    this.textures = {
      day: createWindowTexture('day'),
      sunset: createWindowTexture('sunset'),
      night: createWindowTexture('night'),
      rain: createWindowTexture('night'),
    };
    Object.values(this.textures).forEach((t) => {
      t.anisotropy = this.maxAnisotropy;
    });

    this.asphaltTex = createAsphaltTexture();
    this.asphaltTex.anisotropy = this.maxAnisotropy;
    this.wetRoughnessTex = createWetRoughnessTexture();
    this.streetPoolTex = createRadialGlowTexture('rgba(255,224,140,0.68)', 'rgba(255,190,90,0.22)');
    this.heatHotTex = createRadialGlowTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0.42)');

    // Road materials
    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0x242830,
      map: this.asphaltTex,
      roughness: 0.85,
      metalness: 0.08,
    });

    this.buildSkyDome();
    this.buildStars();
    this.buildGround();
    this.buildRoads();
    this.buildBlocks();
    this.buildMonorail();
    this.buildTrafficLights();
    this.buildPerimeterDecorations();
    this.buildHeatmapOverlay();
    this.setupRainEffect();
  }

  buildSkyDome() {
    const p = SKY_PRESETS.day;
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: p.top.clone() },
        uMidColor: { value: p.mid.clone() },
        uBottomColor: { value: p.bottom.clone() },
        uSunColor: { value: p.sunColor.clone() },
        uSunDir: { value: p.sunDir.clone() },
        uSunGlow: { value: p.sunGlow },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunGlow;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uBottomColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.22, 0.88, h));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 12.0) * 0.35 * uSunGlow;
          col += uSunColor * pow(sunDot, 220.0) * 1.4 * uSunGlow;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 32, 20), this.skyMat);
    this.scene.add(sky);
  }

  buildStars() {
    const count = 450;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 290;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r + 15;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 1.4,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.visible = false;
    this.scene.add(this.stars);
  }

  buildGround() {
    const groundGeo = new THREE.PlaneGeometry(WORLD_HALF * 4.5, WORLD_HALF * 4.5);
    this.groundMat = new THREE.MeshStandardMaterial({
      color: 0x26482b,
      roughness: 0.96,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  buildRoads() {
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const arrowTex = createTurnArrowCanvas('straight');
    arrowTex.anisotropy = this.maxAnisotropy;
    const arrowMat = new THREE.MeshBasicMaterial({
      map: arrowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    const roadLength = (GRID_COUNT - 1) * BLOCK_SIZE + ROAD_WIDTH + BLOCK_SIZE;

    // Build Continuous Asphalt Grid
    for (let i = 0; i < GRID_COUNT; i++) {
      const coord = gridCoord(i);

      const roadX = new THREE.Mesh(new THREE.PlaneGeometry(roadLength, ROAD_WIDTH), this.roadMat);
      roadX.rotation.x = -Math.PI / 2;
      roadX.position.set(0, 0.01, coord);
      roadX.receiveShadow = true;
      this.scene.add(roadX);

      const roadZ = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, roadLength), this.roadMat);
      roadZ.rotation.x = -Math.PI / 2;
      roadZ.position.set(coord, 0.012, 0);
      roadZ.receiveShadow = true;
      this.scene.add(roadZ);

      for (let j = 0; j < GRID_COUNT - 1; j++) {
        const segStart = gridCoord(j) + ROAD_WIDTH / 2 + 2.0;
        const segEnd = gridCoord(j + 1) - ROAD_WIDTH / 2 - 2.0;

        // Crisp double yellow center lines (East-West)
        for (const sep of [-0.14, 0.14]) {
          const dyX = new THREE.Mesh(new THREE.PlaneGeometry(segEnd - segStart, 0.12), yellowMat);
          dyX.rotation.x = -Math.PI / 2;
          dyX.position.set((segStart + segEnd) / 2, 0.02, coord + sep);
          this.scene.add(dyX);

          const dyZ = new THREE.Mesh(new THREE.PlaneGeometry(0.12, segEnd - segStart), yellowMat);
          dyZ.rotation.x = -Math.PI / 2;
          dyZ.position.set(coord + sep, 0.02, (segStart + segEnd) / 2);
          this.scene.add(dyZ);
        }

        // Dashed white lane dividers
        for (let d = segStart + 2; d < segEnd - 2; d += 3.6) {
          const dashX1 = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.13), whiteMat);
          dashX1.rotation.x = -Math.PI / 2;
          dashX1.position.set(d, 0.022, coord + LANE_OFFSET * 1.5);
          this.scene.add(dashX1);

          const dashX2 = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.13), whiteMat);
          dashX2.rotation.x = -Math.PI / 2;
          dashX2.position.set(d, 0.022, coord - LANE_OFFSET * 1.5);
          this.scene.add(dashX2);

          const dashZ1 = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 1.8), whiteMat);
          dashZ1.rotation.x = -Math.PI / 2;
          dashZ1.position.set(coord + LANE_OFFSET * 1.5, 0.022, d);
          this.scene.add(dashZ1);

          const dashZ2 = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 1.8), whiteMat);
          dashZ2.rotation.x = -Math.PI / 2;
          dashZ2.position.set(coord - LANE_OFFSET * 1.5, 0.022, d);
          this.scene.add(dashZ2);
        }

        // Painted Lane Directional Arrows
        const midPoint = (segStart + segEnd) / 2;
        const a1 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        a1.rotation.x = -Math.PI / 2;
        a1.rotation.z = Math.PI / 2;
        a1.position.set(midPoint, 0.023, coord + LANE_OFFSET);
        this.scene.add(a1);

        const a2 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        a2.rotation.x = -Math.PI / 2;
        a2.rotation.z = -Math.PI / 2;
        a2.position.set(midPoint, 0.023, coord - LANE_OFFSET);
        this.scene.add(a2);

        const a3 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        a3.rotation.x = -Math.PI / 2;
        a3.position.set(coord - LANE_OFFSET, 0.023, midPoint);
        this.scene.add(a3);

        const a4 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        a4.rotation.x = -Math.PI / 2;
        a4.rotation.z = Math.PI;
        a4.position.set(coord + LANE_OFFSET, 0.023, midPoint);
        this.scene.add(a4);
      }
    }

    // Stop Lines and Zebra Crosswalks at every intersection
    for (let gx = 0; gx < GRID_COUNT; gx++) {
      for (let gz = 0; gz < GRID_COUNT; gz++) {
        const cx = gridCoord(gx);
        const cz = gridCoord(gz);

        for (const dir of [-1, 1]) {
          const crosswalkZ = cz + dir * (ROAD_WIDTH / 2 + 1.25);
          for (let s = -4.0; s <= 4.0; s += 1.3) {
            const stripeNS = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 2.2), whiteMat);
            stripeNS.rotation.x = -Math.PI / 2;
            stripeNS.position.set(cx + s, 0.025, crosswalkZ);
            this.scene.add(stripeNS);
          }

          const stopLineZ = cz + dir * (ROAD_WIDTH / 2 + 2.7);
          const stopBarX = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH / 2 - 0.4, 0.45), whiteMat);
          stopBarX.rotation.x = -Math.PI / 2;
          stopBarX.position.set(cx + dir * (ROAD_WIDTH / 4), 0.026, stopLineZ);
          this.scene.add(stopBarX);

          const crosswalkX = cx + dir * (ROAD_WIDTH / 2 + 1.25);
          for (let s = -4.0; s <= 4.0; s += 1.3) {
            const stripeEW = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.75), whiteMat);
            stripeEW.rotation.x = -Math.PI / 2;
            stripeEW.position.set(crosswalkX, 0.025, cz + s);
            this.scene.add(stripeEW);
          }

          const stopLineX = cx + dir * (ROAD_WIDTH / 2 + 2.7);
          const stopBarZ = new THREE.Mesh(new THREE.PlaneGeometry(0.45, ROAD_WIDTH / 2 - 0.4), whiteMat);
          stopBarZ.rotation.x = -Math.PI / 2;
          stopBarZ.position.set(stopLineX, 0.026, cz - dir * (ROAD_WIDTH / 4));
          this.scene.add(stopBarZ);
        }
      }
    }
  }

  buildBlocks() {
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xa1b0c4, roughness: 0.88 });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
    const parkGrassMat = new THREE.MeshStandardMaterial({ color: 0x38a149, roughness: 0.92 });
    const planterGreenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.85 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.9 });
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.8 }),
    ];

    const blockWidth = BLOCK_SIZE - ROAD_WIDTH - 0.8;
    const buildingPalettes = [
      0x475569, 0x334155, 0x1e293b, 0x3b4e68, 0x64748b, 0x78716c, 0x4b5563, 0x0369a1, 0x0f766e,
    ];
    const neonTexts = [
      'CYBER CAFE', 'QUANTUM LINK', 'NEO-KYOTO', 'SYNERGY CORP', 'NEXUS TOWER', 'METRO LABS',
    ];
    const neonColors = [0x38bdf8, 0x22c55e, 0xf43f5e, 0xa855f7, 0xfacc15, 0x06b6d4];

    for (let bx = 0; bx < GRID_COUNT - 1; bx++) {
      for (let bz = 0; bz < GRID_COUNT - 1; bz++) {
        const cx = (gridCoord(bx) + gridCoord(bx + 1)) / 2;
        const cz = (gridCoord(bz) + gridCoord(bz + 1)) / 2;

        const pad = new THREE.Mesh(new THREE.BoxGeometry(blockWidth, 0.28, blockWidth), sidewalkMat);
        pad.position.set(cx, 0.14, cz);
        pad.receiveShadow = true;
        pad.castShadow = true;
        this.scene.add(pad);

        const curbRim = new THREE.Mesh(new THREE.BoxGeometry(blockWidth + 0.4, 0.24, blockWidth + 0.4), curbMat);
        curbRim.position.set(cx, 0.12, cz);
        curbRim.receiveShadow = true;
        this.scene.add(curbRim);

        const isCentralPark = (bx === 1 && bz === 1) || (bx === 2 && bz === 2);
        if (isCentralPark) {
          const lawn = new THREE.Mesh(new THREE.BoxGeometry(blockWidth - 2.8, 0.08, blockWidth - 2.8), parkGrassMat);
          lawn.position.set(cx, 0.29, cz);
          lawn.receiveShadow = true;
          this.scene.add(lawn);

          // Cross stone walking paths
          const pathMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 });
          const pX = new THREE.Mesh(new THREE.BoxGeometry(blockWidth - 2.8, 0.09, 2.2), pathMat);
          pX.position.set(cx, 0.3, cz);
          pX.receiveShadow = true;
          this.scene.add(pX);
          const pZ = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.09, blockWidth - 2.8), pathMat);
          pZ.position.set(cx, 0.3, cz);
          pZ.receiveShadow = true;
          this.scene.add(pZ);

          // Multi-tier glowing fountain plaza
          const fountainBase = new THREE.Mesh(
            new THREE.CylinderGeometry(3.8, 4.2, 0.55, 24),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })
          );
          fountainBase.position.set(cx, 0.55, cz);
          fountainBase.castShadow = true;
          fountainBase.receiveShadow = true;
          this.scene.add(fountainBase);

          const fountainWater = new THREE.Mesh(
            new THREE.CylinderGeometry(3.3, 3.3, 0.15, 24),
            new THREE.MeshStandardMaterial({
              color: 0x38bdf8,
              emissive: 0x0ea5e9,
              emissiveIntensity: 0.2,
              roughness: 0.08,
              metalness: 0.45,
              transparent: true,
              opacity: 0.88,
            })
          );
          fountainWater.position.set(cx, 0.78, cz);
          this.scene.add(fountainWater);

          const jetPillar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.85, 1.05, 1.5, 16),
            new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4 })
          );
          jetPillar.position.set(cx, 1.2, cz);
          jetPillar.castShadow = true;
          this.scene.add(jetPillar);

          const plume = new THREE.Mesh(
            new THREE.ConeGeometry(0.55, 1.9, 14),
            new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.72 })
          );
          plume.position.set(cx, 2.65, cz);
          this.scene.add(plume);

          const sprayRing = new THREE.Mesh(
            new THREE.RingGeometry(1.1, 1.55, 24),
            new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
          );
          sprayRing.rotation.x = -Math.PI / 2;
          sprayRing.position.set(cx, 0.88, cz);
          this.scene.add(sprayRing);
          this.fountains.push({ water: fountainWater, plume, sprayRing });

          // Park benches
          const benchMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
          for (let b = 0; b < 4; b++) {
            const angle = (b * Math.PI) / 2 + 0.78;
            const dist = 6.2;
            const bench = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 0.55), benchMat);
            bench.position.set(cx + Math.cos(angle) * dist, 0.5, cz + Math.sin(angle) * dist);
            bench.rotation.y = -angle;
            bench.castShadow = true;
            this.scene.add(bench);
          }

          // Lush park trees
          for (let t = 0; t < 8; t++) {
            const angle = (t / 8) * Math.PI * 2 + 0.3;
            const r = 8.1 + (t % 2) * 1.4;
            this.addTree(
              cx + Math.cos(angle) * r,
              cz + Math.sin(angle) * r,
              trunkMat,
              leafMats[t % leafMats.length],
              1.0 + (t % 3) * 0.25
            );
          }
        } else {
          const buildingSlots = [
            [-5.5, -5.5],
            [5.5, -5.5],
            [-5.5, 5.5],
            [5.5, 5.5],
          ];

          buildingSlots.forEach(([ox, oz], slotIdx) => {
            const bw = 7.0 + Math.random() * 2.6;
            const bd = 7.0 + Math.random() * 2.6;
            const centerDist = Math.hypot(bx - 1.5, bz - 1.5);
            const heightBase = centerDist < 1.0 ? 28 : (centerDist < 2.0 ? 18 : 10);
            const bh = heightBase + Math.random() * 17;

            const baseColor = buildingPalettes[(bx * 3 + bz * 2 + slotIdx) % buildingPalettes.length];
            const bMat = new THREE.MeshStandardMaterial({
              color: baseColor,
              map: this.textures.day,
              roughness: 0.48,
              metalness: 0.3,
            });
            this.buildingMaterials.push(bMat);

            const buildingMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bMat);
            buildingMesh.position.set(cx + ox, 0.28 + bh / 2, cz + oz);
            buildingMesh.castShadow = true;
            buildingMesh.receiveShadow = true;
            this.scene.add(buildingMesh);

            // Eco-friendly green terrace ledges on select skyscrapers (matches Day mode image!)
            if (bh > 19 && (bx + bz + slotIdx) % 2 === 0) {
              const terraceY = 0.28 + bh * 0.55;
              const terrace = new THREE.Mesh(
                new THREE.BoxGeometry(bw + 0.5, 0.45, bd + 0.5),
                planterGreenMat
              );
              terrace.position.set(cx + ox, terraceY, cz + oz);
              this.scene.add(terrace);
            }

            // Illuminated rooftop neon accent crown (glows at night/rain!)
            const accentColor = neonColors[(bx + bz + slotIdx) % neonColors.length];
            const accentMat = new THREE.MeshBasicMaterial({ color: accentColor });
            accentMat.userData = { baseColor: accentColor };
            this.towerAccentMats.push(accentMat);
            if (bh > 18) {
              const crown = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.16, 0.36, bd + 0.16), accentMat);
              crown.position.set(cx + ox, 0.28 + bh - 0.5, cz + oz);
              this.scene.add(crown);
            }

            // Upper setback / penthouse tier on taller towers
            if (bh > 24) {
              const topH = 4.5 + Math.random() * 4.5;
              const topMesh = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.72, topH, bd * 0.72), bMat);
              topMesh.position.set(cx + ox, 0.28 + bh + topH / 2, cz + oz);
              topMesh.castShadow = true;
              this.scene.add(topMesh);

              if (slotIdx === 0) {
                const padGeo = new THREE.CylinderGeometry(bw * 0.32, bw * 0.32, 0.28, 18);
                const padMesh = new THREE.Mesh(padGeo, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }));
                padMesh.position.set(cx + ox, 0.28 + bh + topH + 0.14, cz + oz);
                this.scene.add(padMesh);
                const hRing = new THREE.Mesh(
                  new THREE.RingGeometry(bw * 0.2, bw * 0.26, 24),
                  new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
                );
                hRing.rotation.x = -Math.PI / 2;
                hRing.position.set(cx + ox, 0.28 + bh + topH + 0.3, cz + oz);
                this.scene.add(hRing);
              }
            } else {
              const acMesh = new THREE.Mesh(
                new THREE.BoxGeometry(bw * 0.55, 1.1 + Math.random() * 1.1, bd * 0.55),
                new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
              );
              acMesh.position.set(cx + ox, 0.28 + bh + 0.6, cz + oz);
              acMesh.castShadow = true;
              this.scene.add(acMesh);

              if (Math.random() > 0.45) {
                const ant = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.04, 0.08, 4.5, 6),
                  new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8 })
                );
                ant.position.set(cx + ox, 0.28 + bh + 2.8, cz + oz);
                this.scene.add(ant);
                const beacon = new THREE.Mesh(
                  new THREE.SphereGeometry(0.14, 6, 6),
                  new THREE.MeshBasicMaterial({ color: 0xef4444 })
                );
                beacon.position.set(cx + ox, 0.28 + bh + 5.0, cz + oz);
                this.scene.add(beacon);
              }
            }

            // Storefront Horizontal Neon Signboard
            if (slotIdx === 1) {
              const signText = neonTexts[(bx + bz) % neonTexts.length];
              const signColor = neonColors[(bx + bz) % neonColors.length];
              this.addNeonSign(cx + ox, 4.0, cz + oz + bd / 2 + 0.14, signText, signColor, false);
            }
            // High-rise vertical cyberpunk billboard (matches Night/Rain mode images!)
            if (bh > 22 && slotIdx === 2) {
              const signText = neonTexts[(bx * 2 + bz + 1) % neonTexts.length];
              const signColor = neonColors[(bx + bz + 3) % neonColors.length];
              this.addNeonSign(cx + ox - bw / 2 - 0.16, 12.5, cz + oz, signText, signColor, true);
            }
          });
        }

        // Sidewalk Streetlights & Fire Hydrants
        const cOffset = blockWidth / 2 - 1.2;
        this.addStreetLight(cx - cOffset, cz - cOffset);
        this.addStreetLight(cx + cOffset, cz + cOffset);
        this.addStreetLight(cx - cOffset, cz + cOffset);
        this.addStreetLight(cx + cOffset, cz - cOffset);
        this.addFireHydrant(cx + cOffset - 1.8, cz + cOffset);
      }
    }
  }

  // Elevated futuristic monorail track with glowing autonomous transit train (matches Night/Rain mode images!)
  buildMonorail() {
    const railZ = gridCoord(2) - 8.2;
    const railY = 9.5;
    const span = (GRID_COUNT - 1) * BLOCK_SIZE + BLOCK_SIZE * 1.1;

    const beamMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // Main concrete/steel track girder
    const girder = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 2.2), beamMat);
    girder.position.set(0, railY, railZ);
    girder.castShadow = true;
    this.scene.add(girder);

    // Side glowing LED guide strips
    for (const sz of [-1.14, 1.14]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(span, 0.16, 0.08), glowMat);
      strip.position.set(0, railY - 0.05, railZ + sz);
      this.scene.add(strip);
    }

    // Support pylons between blocks (positioned outside road intersections)
    for (let b = 0; b < GRID_COUNT - 1; b++) {
      const px = (gridCoord(b) + gridCoord(b + 1)) / 2;
      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, railY, 10), beamMat);
      pylon.position.set(px, railY / 2, railZ);
      pylon.castShadow = true;
      this.scene.add(pylon);
    }

    // Animated sleek monorail train (3 connected glowing carriages)
    const trainGroup = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.65, roughness: 0.25 });
    const glassMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    for (let c = -1; c <= 1; c++) {
      const car = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.1, 2.0), hullMat);
      car.position.set(c * 9.2, railY + 1.5, railZ);
      car.castShadow = true;
      trainGroup.add(car);

      const band = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.75, 2.08), glassMat);
      band.position.set(c * 9.2, railY + 1.75, railZ);
      trainGroup.add(band);
    }
    this.scene.add(trainGroup);
    this.monorailTrains.push({ group: trainGroup, limit: span / 2 - 12, dir: 1, speed: 17 });
  }

  addNeonSign(x, y, z, text, hexColor, vertical = false) {
    const canvas = document.createElement('canvas');
    canvas.width = vertical ? 96 : 256;
    canvas.height = vertical ? 280 : 64;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#070c18';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const hex = `#${hexColor.toString(16).padStart(6, '0')}`;
    ctx.strokeStyle = hex;
    ctx.lineWidth = 4;
    ctx.shadowColor = hex;
    ctx.shadowBlur = 10;
    ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

    ctx.fillStyle = hex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (vertical) {
      ctx.font = 'bold 20px monospace';
      const chars = text.replace(/\s+/g, ' ').slice(0, 10).split('');
      chars.forEach((ch, idx) => {
        ctx.fillText(ch, canvas.width / 2, 28 + idx * 24);
      });
    } else {
      ctx.font = 'bold 24px monospace';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;

    const signMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(vertical ? 1.8 : 4.2, vertical ? 5.6 : 1.05),
      signMat
    );
    signMesh.position.set(x, y, z);
    if (vertical) signMesh.rotation.y = Math.PI / 2;
    this.scene.add(signMesh);
    this.neonSigns.push(signMat);
  }

  addTree(x, z, trunkMat, leafMat, scale = 1.0) {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * scale, 0.36 * scale, 2.2 * scale, 8), trunkMat);
    trunk.position.y = 1.1 * scale;
    trunk.castShadow = true;
    group.add(trunk);

    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65 * scale, 0), leafMat);
    crown.position.y = 2.9 * scale;
    crown.castShadow = true;
    group.add(crown);

    group.position.set(x, 0.28, z);
    this.scene.add(group);
  }

  addStreetLight(x, z) {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.4, 8), poleMat);
    pole.position.set(x, 2.8, z);
    pole.castShadow = true;
    this.scene.add(pole);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6), poleMat);
    arm.rotation.z = Math.PI / 3;
    arm.position.set(x + 0.45, 5.5, z);
    this.scene.add(arm);

    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), bulbMat);
    bulb.position.set(x + 0.8, 5.7, z);
    this.scene.add(bulb);
    this.streetBulbs.push(bulbMat);

    // Fast additive warm light pool on asphalt/sidewalk (active at Sunset, Night, Rain!)
    const poolMat = new THREE.MeshBasicMaterial({
      map: this.streetPoolTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x + 0.8, 0.04, z);
    this.scene.add(pool);
    this.streetGlowPools.push(poolMat);

    if (this.streetLights.length < 12) {
      const pLight = new THREE.PointLight(0xffe4a0, 0, 18, 1.8);
      pLight.position.set(x + 0.8, 5.4, z);
      this.scene.add(pLight);
      this.streetLights.push(pLight);
    }
  }

  addFireHydrant(x, z) {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4, metalness: 0.2 });
    const hydrant = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.75, 8), redMat);
    hydrant.position.set(x, 0.65, z);
    hydrant.castShadow = true;
    this.scene.add(hydrant);
  }

  buildTrafficLights() {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });

    for (let gx = 0; gx < GRID_COUNT; gx++) {
      for (let gz = 0; gz < GRID_COUNT; gz++) {
        const cx = gridCoord(gx);
        const cz = gridCoord(gz);
        const key = `${gx},${gz}`;

        const nsRed = new THREE.MeshBasicMaterial({ color: 0x450a0a });
        const nsAmber = new THREE.MeshBasicMaterial({ color: 0x451a03 });
        const nsGreen = new THREE.MeshBasicMaterial({ color: 0x22c55e });
        const ewRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
        const ewAmber = new THREE.MeshBasicMaterial({ color: 0x451a03 });
        const ewGreen = new THREE.MeshBasicMaterial({ color: 0x052e16 });

        const corners = [
          { x: cx + ROAD_WIDTH / 2 + 0.9, z: cz + ROAD_WIDTH / 2 + 0.9, axis: 'ns' },
          { x: cx - ROAD_WIDTH / 2 - 0.9, z: cz - ROAD_WIDTH / 2 - 0.9, axis: 'ns' },
          { x: cx + ROAD_WIDTH / 2 + 0.9, z: cz - ROAD_WIDTH / 2 - 0.9, axis: 'ew' },
          { x: cx - ROAD_WIDTH / 2 - 0.9, z: cz + ROAD_WIDTH / 2 + 0.9, axis: 'ew' },
        ];

        corners.forEach((c) => {
          const postGroup = new THREE.Group();
          postGroup.userData = { isTrafficLight: true, gx, gz };

          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.8, 8), poleMat);
          pole.position.set(c.x, 2.4, c.z);
          pole.castShadow = true;
          postGroup.add(pole);

          const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.45, 0.48), boxMat);
          head.position.set(c.x, 4.4, c.z);
          postGroup.add(head);

          const rMat = c.axis === 'ns' ? nsRed : ewRed;
          const aMat = c.axis === 'ns' ? nsAmber : ewAmber;
          const gMat = c.axis === 'ns' ? nsGreen : ewGreen;

          const redBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), rMat);
          redBulb.position.set(c.x, 4.82, c.z);
          postGroup.add(redBulb);

          const amberBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), aMat);
          amberBulb.position.set(c.x, 4.4, c.z);
          postGroup.add(amberBulb);

          const greenBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), gMat);
          greenBulb.position.set(c.x, 3.98, c.z);
          postGroup.add(greenBulb);

          this.scene.add(postGroup);
        });

        const cycleTotal = 6.5 + 2.0 + 0.6 + 6.5 + 2.0 + 0.6;
        const offset = ((gx + gz * 2) % 3) * 6.0;

        this.trafficLights.set(key, {
          gx,
          gz,
          cx,
          cz,
          timer: offset,
          cycleTotal,
          state: 'NS_GREEN',
          nsRed,
          nsAmber,
          nsGreen,
          ewRed,
          ewAmber,
          ewGreen,
          manualOverride: false,
        });
      }
    }
  }

  // Real-time 3D Traffic Density Heatmap overlay on the roads & intersections (matches traffic_heatmap_view.jpg!)
  buildHeatmapOverlay() {
    const roadLen = (GRID_COUNT - 1) * BLOCK_SIZE + ROAD_WIDTH;

    for (let i = 0; i < GRID_COUNT; i++) {
      const c = gridCoord(i);
      const hMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const hStrip = new THREE.Mesh(new THREE.PlaneGeometry(roadLen, ROAD_WIDTH * 0.72), hMat);
      hStrip.rotation.x = -Math.PI / 2;
      hStrip.position.set(0, 0.06, c);
      this.heatmapGroup.add(hStrip);
      this.heatmapCorridors.horizontal.push(hMat);

      const vMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const vStrip = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH * 0.72, roadLen), vMat);
      vStrip.rotation.x = -Math.PI / 2;
      vStrip.position.set(c, 0.065, 0);
      this.heatmapGroup.add(vStrip);
      this.heatmapCorridors.vertical.push(vMat);
    }

    for (let gx = 0; gx < GRID_COUNT; gx++) {
      for (let gz = 0; gz < GRID_COUNT; gz++) {
        const cx = gridCoord(gx);
        const cz = gridCoord(gz);
        const mat = new THREE.MeshBasicMaterial({
          map: this.heatHotTex,
          color: 0x22c55e,
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const disc = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), mat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(cx, 0.09, cz);
        this.heatmapGroup.add(disc);
        this.heatmapIntersections.set(`${gx},${gz}`, { mesh: disc, mat });
      }
    }
  }

  setHeatmapVisible(visible) {
    this.heatmapVisible = visible;
    this.heatmapGroup.visible = visible;
  }

  updateHeatmap(trafficEngine) {
    if (!this.heatmapVisible || !trafficEngine) return;

    for (let i = 0; i < GRID_COUNT; i++) {
      const hCount = trafficEngine.corridorStats.horizontal[i] || 0;
      const hMat = this.heatmapCorridors.horizontal[i];
      if (hCount > 4) {
        hMat.color.setHex(0xef4444);
        hMat.opacity = 0.55;
      } else if (hCount > 2) {
        hMat.color.setHex(0xf59e0b);
        hMat.opacity = 0.42;
      } else {
        hMat.color.setHex(0x22c55e);
        hMat.opacity = 0.28;
      }

      const vCount = trafficEngine.corridorStats.vertical[i] || 0;
      const vMat = this.heatmapCorridors.vertical[i];
      if (vCount > 4) {
        vMat.color.setHex(0xef4444);
        vMat.opacity = 0.55;
      } else if (vCount > 2) {
        vMat.color.setHex(0xf59e0b);
        vMat.opacity = 0.42;
      } else {
        vMat.color.setHex(0x22c55e);
        vMat.opacity = 0.28;
      }
    }

    for (const [key, stat] of trafficEngine.intersectionStats.entries()) {
      const item = this.heatmapIntersections.get(key);
      if (!item) continue;
      const d = stat.density;
      if (d > 0.65) {
        item.mat.color.setHex(0xef4444);
        item.mat.opacity = 0.85;
        const s = 1.0 + d * 0.55;
        item.mesh.scale.set(s, s, 1);
      } else if (d > 0.32) {
        item.mat.color.setHex(0xf59e0b);
        item.mat.opacity = 0.68;
        const s = 0.85 + d * 0.4;
        item.mesh.scale.set(s, s, 1);
      } else if (d > 0.08) {
        item.mat.color.setHex(0x22c55e);
        item.mat.opacity = 0.45;
        item.mesh.scale.set(0.8, 0.8, 1);
      } else {
        item.mat.opacity = 0.0;
      }
    }
  }

  buildPerimeterDecorations() {
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.95,
      flatShading: true,
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85 });

    const radius = WORLD_HALF * 1.65;
    for (let i = 0; i < 30; i++) {
      const angle = (i / 30) * Math.PI * 2;
      const x = Math.cos(angle) * (radius + Math.random() * 22);
      const z = Math.sin(angle) * (radius + Math.random() * 22);
      const height = 32 + Math.random() * 38;
      const width = 26 + Math.random() * 22;

      const m = new THREE.Mesh(new THREE.ConeGeometry(width, height, 5), mountainMat);
      m.position.set(x, height / 2 - 2, z);
      this.scene.add(m);
    }

    for (let i = 0; i < 60; i++) {
      const angle = (i / 60) * Math.PI * 2;
      const d = WORLD_HALF * 1.1 + Math.random() * 24;
      this.addTree(Math.cos(angle) * d, Math.sin(angle) * d, trunkMat, leafMat, 1.2 + Math.random() * 0.4);
    }
  }

  // Realistic falling diagonal rain streaks (matches city_rain_mode.jpg!)
  setupRainEffect() {
    const streakCount = 1100;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(streakCount * 6);
    const area = WORLD_HALF * 2.3;

    for (let i = 0; i < streakCount; i++) {
      const x = (Math.random() - 0.5) * area;
      const y = Math.random() * 68;
      const z = (Math.random() - 0.5) * area;
      const len = 2.2 + Math.random() * 1.4;
      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x + 0.3;
      positions[i * 6 + 4] = y - len;
      positions[i * 6 + 5] = z + 0.15;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xbdeafe,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    this.rainParticles = new THREE.LineSegments(geo, mat);
    this.rainParticles.visible = false;
    this.scene.add(this.rainParticles);
  }

  updateTrafficLights(dt) {
    for (const light of this.trafficLights.values()) {
      if (light.manualOverride) continue;
      light.timer = (light.timer + dt) % light.cycleTotal;
      const t = light.timer;
      if (t < 6.5) light.state = 'NS_GREEN';
      else if (t < 8.5) light.state = 'NS_AMBER';
      else if (t < 9.1) light.state = 'ALL_RED_1';
      else if (t < 15.6) light.state = 'EW_GREEN';
      else if (t < 17.6) light.state = 'EW_AMBER';
      else light.state = 'ALL_RED_2';
      this.applyTrafficBulbColors(light);
    }
  }

  applyTrafficBulbColors(light) {
    const s = light.state;
    light.nsRed.color.setHex(0x450a0a);
    light.nsAmber.color.setHex(0x451a03);
    light.nsGreen.color.setHex(0x052e16);
    light.ewRed.color.setHex(0x450a0a);
    light.ewAmber.color.setHex(0x451a03);
    light.ewGreen.color.setHex(0x052e16);

    if (s === 'NS_GREEN') {
      light.nsGreen.color.setHex(0x22c55e);
      light.ewRed.color.setHex(0xef4444);
    } else if (s === 'NS_AMBER') {
      light.nsAmber.color.setHex(0xf59e0b);
      light.ewRed.color.setHex(0xef4444);
    } else if (s === 'ALL_RED_1' || s === 'ALL_RED_2') {
      light.nsRed.color.setHex(0xef4444);
      light.ewRed.color.setHex(0xef4444);
    } else if (s === 'EW_GREEN') {
      light.ewGreen.color.setHex(0x22c55e);
      light.nsRed.color.setHex(0xef4444);
    } else if (s === 'EW_AMBER') {
      light.ewAmber.color.setHex(0xf59e0b);
      light.nsRed.color.setHex(0xef4444);
    }
  }

  canPass(gx, gz, axis) {
    const light = this.trafficLights.get(`${gx},${gz}`);
    if (!light) return 'GO';
    const s = light.state;
    if (axis === 'z') {
      if (s === 'NS_GREEN') return 'GO';
      if (s === 'NS_AMBER') return 'CAUTION';
      return 'STOP';
    } else {
      if (s === 'EW_GREEN') return 'GO';
      if (s === 'EW_AMBER') return 'CAUTION';
      return 'STOP';
    }
  }

  toggleIntersection(gx, gz) {
    const light = this.trafficLights.get(`${gx},${gz}`);
    if (!light) return;
    if (light.state.startsWith('NS')) {
      light.state = 'EW_GREEN';
      light.timer = 9.1;
    } else {
      light.state = 'NS_GREEN';
      light.timer = 0;
    }
    this.applyTrafficBulbColors(light);
    return light.state;
  }

  update(dt) {
    this.updateTrafficLights(dt);

    const now = performance.now() * 0.004;
    for (const f of this.fountains) {
      f.water.rotation.y += dt * 0.45;
      f.plume.scale.y = 1.0 + Math.sin(now) * 0.16;
      const rs = 1.0 + (Math.sin(now * 0.8) * 0.5 + 0.5) * 0.65;
      f.sprayRing.scale.set(rs, rs, 1);
    }

    // Move elevated monorail train back and forth smoothly
    for (const tr of this.monorailTrains) {
      tr.group.position.x += tr.dir * tr.speed * dt;
      if (tr.group.position.x > tr.limit) tr.dir = -1;
      if (tr.group.position.x < -tr.limit) tr.dir = 1;
    }

    // Animate rain streaks
    if (this.weather === 'rain' && this.rainParticles) {
      const pos = this.rainParticles.geometry.attributes.position.array;
      const drop = dt * 62;
      for (let i = 0; i < pos.length; i += 6) {
        pos[i + 1] -= drop;
        pos[i + 4] -= drop;
        if (pos[i + 1] < 0) {
          const h = 64 + Math.random() * 8;
          const len = 2.2 + Math.random() * 1.4;
          pos[i + 1] = h;
          pos[i + 4] = h - len;
        }
      }
      this.rainParticles.geometry.attributes.position.needsUpdate = true;
    }
  }

  setWeather(preset) {
    this.weather = preset;
    const isNight = preset === 'night' || preset === 'rain';
    const isSunset = preset === 'sunset';

    // Sky gradient dome uniforms
    const sp = SKY_PRESETS[preset] || SKY_PRESETS.day;
    this.skyMat.uniforms.uTopColor.value.copy(sp.top);
    this.skyMat.uniforms.uMidColor.value.copy(sp.mid);
    this.skyMat.uniforms.uBottomColor.value.copy(sp.bottom);
    this.skyMat.uniforms.uSunColor.value.copy(sp.sunColor);
    this.skyMat.uniforms.uSunDir.value.copy(sp.sunDir);
    this.skyMat.uniforms.uSunGlow.value = sp.sunGlow;

    if (this.stars) this.stars.visible = preset === 'night';

    const tex = this.textures[preset] || this.textures.day;
    this.buildingMaterials.forEach((mat) => {
      mat.map = tex;
      mat.emissive.setHex(isNight ? 0x1e293b : (isSunset ? 0x3b1f1c : 0x000000));
      mat.emissiveIntensity = isNight ? 0.68 : (isSunset ? 0.35 : 0);
      mat.needsUpdate = true;
    });

    // Rooftop neon trim intensity
    this.towerAccentMats.forEach((mat) => {
      mat.opacity = isNight ? 1 : 0.7;
      mat.transparent = !isNight;
    });

    // Ground tint to harmonize with lighting
    this.groundMat.color.setHex(preset === 'night' ? 0x122217 : (preset === 'rain' ? 0x18261d : (preset === 'sunset' ? 0x2c3c22 : 0x2a5430)));

    // Streetlight pools & point lights
    this.streetLights.forEach((pl) => {
      pl.intensity = isNight ? 28 : (isSunset ? 14 : 0);
    });
    this.streetGlowPools.forEach((pm) => {
      pm.opacity = preset === 'night' ? 0.8 : (preset === 'rain' ? 0.65 : (isSunset ? 0.35 : 0));
    });

    // Glossy wet asphalt puddles in Rain mode
    this.roadMat.roughness = preset === 'rain' ? 0.22 : 0.85;
    this.roadMat.metalness = preset === 'rain' ? 0.45 : 0.08;
    this.roadMat.roughnessMap = preset === 'rain' ? this.wetRoughnessTex : null;
    this.roadMat.needsUpdate = true;

    if (this.rainParticles) {
      this.rainParticles.visible = preset === 'rain';
    }
  }
}
