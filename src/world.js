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

  ctx.fillStyle = isNight ? '#090d16' : (isSunset ? '#2a2030' : '#334155');
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rows = 16;
  const cols = 6;
  const padX = 10;
  const padY = 10;
  const winW = (canvas.width - padX * (cols + 1)) / cols;
  const winH = (canvas.height - padY * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const rand = Math.random();
      const isLit = rand > (isNight ? 0.35 : (isSunset ? 0.5 : 0.7));

      if (isLit) {
        if (isNight) {
          ctx.fillStyle = rand > 0.4 ? '#fef08a' : (rand > 0.2 ? '#38bdf8' : '#fed7aa');
        } else if (isSunset) {
          ctx.fillStyle = rand > 0.3 ? '#fed7aa' : '#fde047';
        } else {
          ctx.fillStyle = '#93c5fd';
        }
      } else {
        ctx.fillStyle = isNight ? '#0b1120' : (isSunset ? '#1c1917' : '#1e293b');
      }

      const x = padX + c * (winW + padX);
      const y = padY + r * (winH + padY);
      ctx.fillRect(x, y, winW, winH);

      // Window mullion border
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
    // Arrow pointing up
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

export class CityWorld {
  constructor(scene) {
    this.scene = scene;
    this.trafficLights = new Map(); // key: "gx,gz" -> light data
    this.buildingMaterials = [];
    this.neonSigns = [];
    this.streetLights = [];
    this.streetBulbs = [];
    this.fountains = [];
    this.weather = 'day';

    // Facade textures
    this.textures = {
      day: createWindowTexture('day'),
      sunset: createWindowTexture('sunset'),
      night: createWindowTexture('night'),
      rain: createWindowTexture('night'),
    };

    // Road materials
    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0x1e2229,
      roughness: 0.85,
      metalness: 0.08,
    });

    this.buildGround();
    this.buildRoads();
    this.buildBlocks();
    this.buildTrafficLights();
    this.buildPerimeterDecorations();
    this.setupRainEffect();
  }

  buildGround() {
    const groundGeo = new THREE.PlaneGeometry(WORLD_HALF * 3.8, WORLD_HALF * 3.8);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x244228,
      roughness: 0.95,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  buildRoads() {
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
    const arrowTex = createTurnArrowCanvas('straight');
    const arrowMat = new THREE.MeshBasicMaterial({
      map: arrowTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });

    const roadLength = (GRID_COUNT - 1) * BLOCK_SIZE + ROAD_WIDTH + BLOCK_SIZE;

    // Build Continuous Asphalt Grid
    for (let i = 0; i < GRID_COUNT; i++) {
      const coord = gridCoord(i);

      // East-West Road (along X)
      const roadX = new THREE.Mesh(new THREE.PlaneGeometry(roadLength, ROAD_WIDTH), this.roadMat);
      roadX.rotation.x = -Math.PI / 2;
      roadX.position.set(0, 0.01, coord);
      roadX.receiveShadow = true;
      this.scene.add(roadX);

      // North-South Road (along Z)
      const roadZ = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, roadLength), this.roadMat);
      roadZ.rotation.x = -Math.PI / 2;
      roadZ.position.set(coord, 0.012, 0);
      roadZ.receiveShadow = true;
      this.scene.add(roadZ);

      // Lane Markings between intersections
      for (let j = 0; j < GRID_COUNT - 1; j++) {
        const segStart = gridCoord(j) + ROAD_WIDTH / 2 + 2.0;
        const segEnd = gridCoord(j + 1) - ROAD_WIDTH / 2 - 2.0;

        // Double Yellow Center Lines (East-West)
        const doubleYellowX = new THREE.Mesh(new THREE.PlaneGeometry(segEnd - segStart, 0.16), yellowMat);
        doubleYellowX.rotation.x = -Math.PI / 2;
        doubleYellowX.position.set((segStart + segEnd) / 2, 0.02, coord);
        this.scene.add(doubleYellowX);

        // Double Yellow Center Lines (North-South)
        const doubleYellowZ = new THREE.Mesh(new THREE.PlaneGeometry(0.16, segEnd - segStart), yellowMat);
        doubleYellowZ.rotation.x = -Math.PI / 2;
        doubleYellowZ.position.set(coord, 0.02, (segStart + segEnd) / 2);
        this.scene.add(doubleYellowZ);

        // Dashed Lane Dividers (Right Lane / Left Lane offsets)
        for (let d = segStart + 2; d < segEnd - 2; d += 3.6) {
          // East-West Dashes (offset by +/- LANE_OFFSET / 2 if multiple lanes or road edges)
          const dashX1 = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.14), whiteMat);
          dashX1.rotation.x = -Math.PI / 2;
          dashX1.position.set(d, 0.022, coord + LANE_OFFSET * 1.5);
          this.scene.add(dashX1);

          const dashX2 = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.14), whiteMat);
          dashX2.rotation.x = -Math.PI / 2;
          dashX2.position.set(d, 0.022, coord - LANE_OFFSET * 1.5);
          this.scene.add(dashX2);

          // North-South Dashes
          const dashZ1 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.8), whiteMat);
          dashZ1.rotation.x = -Math.PI / 2;
          dashZ1.position.set(coord + LANE_OFFSET * 1.5, 0.022, d);
          this.scene.add(dashZ1);

          const dashZ2 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1.8), whiteMat);
          dashZ2.rotation.x = -Math.PI / 2;
          dashZ2.position.set(coord - LANE_OFFSET * 1.5, 0.022, d);
          this.scene.add(dashZ2);
        }

        // Painted Lane Directional Arrows
        const midPoint = (segStart + segEnd) / 2;
        const arrowMesh1 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        arrowMesh1.rotation.x = -Math.PI / 2;
        arrowMesh1.rotation.z = Math.PI / 2;
        arrowMesh1.position.set(midPoint, 0.023, coord + LANE_OFFSET);
        this.scene.add(arrowMesh1);

        const arrowMesh2 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        arrowMesh2.rotation.x = -Math.PI / 2;
        arrowMesh2.rotation.z = -Math.PI / 2;
        arrowMesh2.position.set(midPoint, 0.023, coord - LANE_OFFSET);
        this.scene.add(arrowMesh2);

        const arrowMesh3 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        arrowMesh3.rotation.x = -Math.PI / 2;
        arrowMesh3.position.set(coord - LANE_OFFSET, 0.023, midPoint);
        this.scene.add(arrowMesh3);

        const arrowMesh4 = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.2), arrowMat);
        arrowMesh4.rotation.x = -Math.PI / 2;
        arrowMesh4.rotation.z = Math.PI;
        arrowMesh4.position.set(coord + LANE_OFFSET, 0.023, midPoint);
        this.scene.add(arrowMesh4);
      }
    }

    // Stop Lines and Crosswalks at every intersection
    for (let gx = 0; gx < GRID_COUNT; gx++) {
      for (let gz = 0; gz < GRID_COUNT; gz++) {
        const cx = gridCoord(gx);
        const cz = gridCoord(gz);

        // Crosswalk Zebra Stripes
        for (const dir of [-1, 1]) {
          // North & South Crosswalks
          const crosswalkZ = cz + dir * (ROAD_WIDTH / 2 + 1.25);
          for (let s = -4.0; s <= 4.0; s += 1.3) {
            const stripeNS = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 2.2), whiteMat);
            stripeNS.rotation.x = -Math.PI / 2;
            stripeNS.position.set(cx + s, 0.025, crosswalkZ);
            this.scene.add(stripeNS);
          }

          // Solid Stop Bar Line before crosswalk
          const stopLineZ = cz + dir * (ROAD_WIDTH / 2 + 2.7);
          const stopBarX = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH / 2 - 0.4, 0.45), whiteMat);
          stopBarX.rotation.x = -Math.PI / 2;
          stopBarX.position.set(cx + dir * (ROAD_WIDTH / 4), 0.026, stopLineZ);
          this.scene.add(stopBarX);

          // East & West Crosswalks
          const crosswalkX = cx + dir * (ROAD_WIDTH / 2 + 1.25);
          for (let s = -4.0; s <= 4.0; s += 1.3) {
            const stripeEW = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.75), whiteMat);
            stripeEW.rotation.x = -Math.PI / 2;
            stripeEW.position.set(crosswalkX, 0.025, cz + s);
            this.scene.add(stripeEW);
          }

          // Solid Stop Bar Line before EW crosswalk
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
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.88,
    });
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.9,
    });
    const parkGrassMat = new THREE.MeshStandardMaterial({
      color: 0x38a149,
      roughness: 0.92,
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.9 });
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.8 }), // Cherry blossom accent
    ];

    const blockWidth = BLOCK_SIZE - ROAD_WIDTH - 0.8;
    const buildingPalettes = [
      0x475569, 0x334155, 0x1e293b, 0x0f172a, 0x64748b, 0x78716c, 0x525252, 0x0284c7, 0x0f766e
    ];

    const neonTexts = [
      'CYBER MOTORS', 'QUANTUM AI', 'NEO MOBILITY', 'METRO LABS', 'CLOUD CAFE', 'WAYPOINT'
    ];
    const neonColors = [0x38bdf8, 0x22c55e, 0xf43f5e, 0xa855f7, 0xfacc15, 0x06b6d4];

    for (let bx = 0; bx < GRID_COUNT - 1; bx++) {
      for (let bz = 0; bz < GRID_COUNT - 1; bz++) {
        const cx = (gridCoord(bx) + gridCoord(bx + 1)) / 2;
        const cz = (gridCoord(bz) + gridCoord(bz + 1)) / 2;

        // Raised Sidewalk Platform
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(blockWidth, 0.28, blockWidth),
          sidewalkMat
        );
        pad.position.set(cx, 0.14, cz);
        pad.receiveShadow = true;
        pad.castShadow = true;
        this.scene.add(pad);

        // Outer Curbs around block
        const curbRim = new THREE.Mesh(
          new THREE.BoxGeometry(blockWidth + 0.4, 0.24, blockWidth + 0.4),
          curbMat
        );
        curbRim.position.set(cx, 0.12, cz);
        curbRim.receiveShadow = true;
        this.scene.add(curbRim);

        // Parks on selected blocks
        const isCentralPark = (bx === 1 && bz === 1) || (bx === 2 && bz === 2);
        if (isCentralPark) {
          // Lush Green Park Area
          const lawn = new THREE.Mesh(
            new THREE.BoxGeometry(blockWidth - 2.8, 0.08, blockWidth - 2.8),
            parkGrassMat
          );
          lawn.position.set(cx, 0.29, cz);
          lawn.receiveShadow = true;
          this.scene.add(lawn);

          // Tiered Fountain Plaza
          const fountainBase = new THREE.Mesh(
            new THREE.CylinderGeometry(3.6, 4.0, 0.55, 24),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })
          );
          fountainBase.position.set(cx, 0.55, cz);
          fountainBase.castShadow = true;
          fountainBase.receiveShadow = true;
          this.scene.add(fountainBase);

          const fountainWater = new THREE.Mesh(
            new THREE.CylinderGeometry(3.1, 3.1, 0.15, 24),
            new THREE.MeshStandardMaterial({
              color: 0x38bdf8,
              roughness: 0.1,
              metalness: 0.35,
              transparent: true,
              opacity: 0.85,
            })
          );
          fountainWater.position.set(cx, 0.78, cz);
          this.scene.add(fountainWater);

          // Center Jet Pillar
          const jetPillar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.8, 1.0, 1.4, 16),
            new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4 })
          );
          jetPillar.position.set(cx, 1.15, cz);
          jetPillar.castShadow = true;
          this.scene.add(jetPillar);

          // Fountain water plume
          const plume = new THREE.Mesh(
            new THREE.ConeGeometry(0.5, 1.6, 12),
            new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.65 })
          );
          plume.position.set(cx, 2.4, cz);
          this.scene.add(plume);
          this.fountains.push({ water: fountainWater, plume });

          // Park Benches
          const benchMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
          for (let b = 0; b < 4; b++) {
            const angle = (b * Math.PI) / 2 + 0.4;
            const dist = 6.2;
            const bench = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 0.5), benchMat);
            bench.position.set(cx + Math.cos(angle) * dist, 0.48, cz + Math.sin(angle) * dist);
            bench.rotation.y = -angle;
            bench.castShadow = true;
            this.scene.add(bench);
          }

          // Foliage & Trees in Park
          for (let t = 0; t < 8; t++) {
            const angle = (t / 8) * Math.PI * 2 + 0.2;
            const r = 8.2 + (t % 2) * 1.5;
            this.addTree(
              cx + Math.cos(angle) * r,
              cz + Math.sin(angle) * r,
              trunkMat,
              leafMats[t % leafMats.length],
              1.0 + (t % 3) * 0.25
            );
          }
        } else {
          // Commercial & Residential Urban Buildings (2-4 per block)
          const buildingSlots = [
            [-5.5, -5.5],
            [5.5, -5.5],
            [-5.5, 5.5],
            [5.5, 5.5],
          ];

          buildingSlots.forEach(([ox, oz], slotIdx) => {
            const bw = 7.0 + Math.random() * 2.8;
            const bd = 7.0 + Math.random() * 2.8;

            // Height varies: downtown cluster in center, medium-rise around perimeter
            const centerDist = Math.hypot(bx - 1.5, bz - 1.5);
            const heightBase = centerDist < 1.0 ? 28 : (centerDist < 2.0 ? 18 : 10);
            const bh = heightBase + Math.random() * 16;

            const baseColor = buildingPalettes[(bx * 3 + bz * 2 + slotIdx) % buildingPalettes.length];
            const bMat = new THREE.MeshStandardMaterial({
              color: baseColor,
              map: this.textures.day,
              roughness: 0.55,
              metalness: 0.25,
            });
            this.buildingMaterials.push(bMat);

            const buildingMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bMat);
            buildingMesh.position.set(cx + ox, 0.28 + bh / 2, cz + oz);
            buildingMesh.castShadow = true;
            buildingMesh.receiveShadow = true;
            this.scene.add(buildingMesh);

            // Rooftop Structures: Helipads, AC Units, Towers
            if (bh > 26 && slotIdx === 0) {
              // Helipad on tall tower
              const padGeo = new THREE.CylinderGeometry(bw * 0.4, bw * 0.4, 0.3, 18);
              const padMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
              const padMesh = new THREE.Mesh(padGeo, padMat);
              padMesh.position.set(cx + ox, 0.28 + bh + 0.15, cz + oz);
              this.scene.add(padMesh);

              // Helipad 'H' Decal
              const hRing = new THREE.Mesh(
                new THREE.RingGeometry(bw * 0.25, bw * 0.32, 24),
                new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
              );
              hRing.rotation.x = -Math.PI / 2;
              hRing.position.set(cx + ox, 0.28 + bh + 0.32, cz + oz);
              this.scene.add(hRing);
            } else {
              // Rooftop AC chiller block
              const acMesh = new THREE.Mesh(
                new THREE.BoxGeometry(bw * 0.55, 1.2 + Math.random() * 1.2, bd * 0.55),
                new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
              );
              acMesh.position.set(cx + ox, 0.28 + bh + 0.7, cz + oz);
              acMesh.castShadow = true;
              this.scene.add(acMesh);

              // Radio Antenna Mast
              if (Math.random() > 0.5) {
                const ant = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.04, 0.08, 4.5, 6),
                  new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8 })
                );
                ant.position.set(cx + ox, 0.28 + bh + 3.0, cz + oz);
                this.scene.add(ant);

                const beacon = new THREE.Mesh(
                  new THREE.SphereGeometry(0.12, 6, 6),
                  new THREE.MeshBasicMaterial({ color: 0xef4444 })
                );
                beacon.position.set(cx + ox, 0.28 + bh + 5.2, cz + oz);
                this.scene.add(beacon);
              }
            }

            // Commercial Neon Signboard on storefront level
            if (slotIdx === 1 && Math.random() > 0.3) {
              const signText = neonTexts[(bx + bz) % neonTexts.length];
              const signColor = neonColors[(bx + bz) % neonColors.length];
              this.addNeonSign(cx + ox, 3.8, cz + oz + bd / 2 + 0.12, signText, signColor);
            }
          });
        }

        // Sidewalk Streetlights & Fire Hydrants
        const cOffset = blockWidth / 2 - 1.2;
        this.addStreetLight(cx - cOffset, cz - cOffset);
        this.addStreetLight(cx + cOffset, cz + cOffset);
        this.addStreetLight(cx - cOffset, cz + cOffset);
        this.addStreetLight(cx + cOffset, cz - cOffset);

        // Fire Hydrant
        this.addFireHydrant(cx + cOffset - 1.8, cz + cOffset);
      }
    }
  }

  addNeonSign(x, y, z, text, hexColor) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = `#${hexColor.toString(16).padStart(6, '0')}`;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    ctx.fillStyle = `#${hexColor.toString(16).padStart(6, '0')}`;
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    const signMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), signMat);
    signMesh.position.set(x, y, z);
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
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), bulbMat);
    bulb.position.set(x + 0.8, 5.7, z);
    this.scene.add(bulb);
    this.streetBulbs.push(bulbMat);

    // Warm street ground point light
    if (this.streetLights.length < 16) {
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

        // Materials for signal bulbs: Green, Amber, Red for both axes
        const nsRed = new THREE.MeshBasicMaterial({ color: 0x450a0a });
        const nsAmber = new THREE.MeshBasicMaterial({ color: 0x451a03 });
        const nsGreen = new THREE.MeshBasicMaterial({ color: 0x22c55e });

        const ewRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
        const ewAmber = new THREE.MeshBasicMaterial({ color: 0x451a03 });
        const ewGreen = new THREE.MeshBasicMaterial({ color: 0x052e16 });

        // Traffic Light Posts at all 4 corners of intersection
        const corners = [
          { x: cx + ROAD_WIDTH / 2 + 0.9, z: cz + ROAD_WIDTH / 2 + 0.9, axis: 'ns' },
          { x: cx - ROAD_WIDTH / 2 - 0.9, z: cz - ROAD_WIDTH / 2 - 0.9, axis: 'ns' },
          { x: cx + ROAD_WIDTH / 2 + 0.9, z: cz - ROAD_WIDTH / 2 - 0.9, axis: 'ew' },
          { x: cx - ROAD_WIDTH / 2 - 0.9, z: cz + ROAD_WIDTH / 2 + 0.9, axis: 'ew' },
        ];

        const postMeshes = [];

        corners.forEach((c) => {
          const postGroup = new THREE.Group();
          postGroup.userData = { isTrafficLight: true, gx, gz };

          // Upright pole
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 4.8, 8), poleMat);
          pole.position.set(c.x, 2.4, c.z);
          pole.castShadow = true;
          postGroup.add(pole);

          // Signal head enclosure
          const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.45, 0.48), boxMat);
          head.position.set(c.x, 4.4, c.z);
          postGroup.add(head);

          const rMat = c.axis === 'ns' ? nsRed : ewRed;
          const aMat = c.axis === 'ns' ? nsAmber : ewAmber;
          const gMat = c.axis === 'ns' ? nsGreen : ewGreen;

          // Red Bulb (top)
          const redBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), rMat);
          redBulb.position.set(c.x, 4.82, c.z);
          postGroup.add(redBulb);

          // Amber Bulb (middle)
          const amberBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), aMat);
          amberBulb.position.set(c.x, 4.4, c.z);
          postGroup.add(amberBulb);

          // Green Bulb (bottom)
          const greenBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), gMat);
          greenBulb.position.set(c.x, 3.98, c.z);
          postGroup.add(greenBulb);

          this.scene.add(postGroup);
          postMeshes.push(postGroup);
        });

        // 3-Phase State Machine:
        // Phase 0: NS Green, EW Red (6.5s)
        // Phase 1: NS Amber, EW Red (2.0s)
        // Phase 2: All-Red Clearance (0.6s)
        // Phase 3: EW Green, NS Red (6.5s)
        // Phase 4: EW Amber, NS Red (2.0s)
        // Phase 5: All-Red Clearance (0.6s)
        const cycleTotal = 6.5 + 2.0 + 0.6 + 6.5 + 2.0 + 0.6; // 18.2s
        const offset = ((gx + gz * 2) % 3) * 6.0;

        this.trafficLights.set(key, {
          gx,
          gz,
          cx,
          cz,
          timer: offset,
          cycleTotal,
          state: 'NS_GREEN', // 'NS_GREEN' | 'NS_AMBER' | 'ALL_RED_1' | 'EW_GREEN' | 'EW_AMBER' | 'ALL_RED_2'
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

  buildPerimeterDecorations() {
    // Distant mountain skyline and outer tree line
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.95,
      flatShading: true,
    });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85 });

    const radius = WORLD_HALF * 1.6;
    for (let i = 0; i < 28; i++) {
      const angle = (i / 28) * Math.PI * 2;
      const x = Math.cos(angle) * (radius + Math.random() * 20);
      const z = Math.sin(angle) * (radius + Math.random() * 20);
      const height = 30 + Math.random() * 35;
      const width = 25 + Math.random() * 20;

      const m = new THREE.Mesh(new THREE.ConeGeometry(width, height, 5), mountainMat);
      m.position.set(x, height / 2 - 2, z);
      this.scene.add(m);
    }

    // Outer tree boundary
    for (let i = 0; i < 60; i++) {
      const angle = (i / 60) * Math.PI * 2;
      const d = WORLD_HALF * 1.1 + Math.random() * 24;
      this.addTree(Math.cos(angle) * d, Math.sin(angle) * d, trunkMat, leafMat, 1.2 + Math.random() * 0.4);
    }
  }

  setupRainEffect() {
    const rainCount = 1800;
    const rainGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(rainCount * 3);

    for (let i = 0; i < rainCount * 3; i += 3) {
      positions[i] = (Math.random() - 0.5) * WORLD_HALF * 2.5;
      positions[i + 1] = Math.random() * 65;
      positions[i + 2] = (Math.random() - 0.5) * WORLD_HALF * 2.5;
    }

    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xa5f3fc,
      size: 0.35,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });

    this.rainParticles = new THREE.Points(rainGeo, rainMat);
    this.rainParticles.visible = false;
    this.scene.add(this.rainParticles);
  }

  updateTrafficLights(dt) {
    for (const light of this.trafficLights.values()) {
      if (light.manualOverride) continue;

      light.timer = (light.timer + dt) % light.cycleTotal;
      const t = light.timer;

      // Phase boundaries:
      // [0, 6.5) -> NS Green
      // [6.5, 8.5) -> NS Amber
      // [8.5, 9.1) -> All Red
      // [9.1, 15.6) -> EW Green
      // [15.6, 17.6) -> EW Amber
      // [17.6, 18.2) -> All Red
      if (t < 6.5) {
        light.state = 'NS_GREEN';
      } else if (t < 8.5) {
        light.state = 'NS_AMBER';
      } else if (t < 9.1) {
        light.state = 'ALL_RED_1';
      } else if (t < 15.6) {
        light.state = 'EW_GREEN';
      } else if (t < 17.6) {
        light.state = 'EW_AMBER';
      } else {
        light.state = 'ALL_RED_2';
      }

      this.applyTrafficBulbColors(light);
    }
  }

  applyTrafficBulbColors(light) {
    const s = light.state;

    // Reset all to dim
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

  // Returns 'GO', 'CAUTION', or 'STOP'
  canPass(gx, gz, axis) {
    const light = this.trafficLights.get(`${gx},${gz}`);
    if (!light) return 'GO';

    const s = light.state;
    if (axis === 'z') { // North-South
      if (s === 'NS_GREEN') return 'GO';
      if (s === 'NS_AMBER') return 'CAUTION';
      return 'STOP';
    } else { // East-West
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

    // Animate fountain water ripples
    for (const f of this.fountains) {
      f.water.rotation.y += dt * 0.4;
      f.plume.scale.y = 1.0 + Math.sin(Date.now() * 0.006) * 0.15;
    }

    // Animate rain drops if rain preset active
    if (this.weather === 'rain' && this.rainParticles) {
      const pos = this.rainParticles.geometry.attributes.position.array;
      for (let i = 1; i < pos.length; i += 3) {
        pos[i] -= dt * 48;
        if (pos[i] < 0) {
          pos[i] = 65;
        }
      }
      this.rainParticles.geometry.attributes.position.needsUpdate = true;
    }
  }

  setWeather(preset) {
    this.weather = preset;
    const isNight = preset === 'night' || preset === 'rain';
    const isSunset = preset === 'sunset';

    const tex = this.textures[preset] || this.textures.day;
    this.buildingMaterials.forEach((mat) => {
      mat.map = tex;
      mat.emissive.setHex(isNight ? 0x243048 : (isSunset ? 0x2d1a24 : 0x000000));
      mat.emissiveIntensity = isNight ? 0.6 : (isSunset ? 0.35 : 0);
      mat.needsUpdate = true;
    });

    // Streetlights
    this.streetLights.forEach((pl) => {
      pl.intensity = isNight ? 26 : (isSunset ? 12 : 0);
    });

    // Road wetness
    this.roadMat.roughness = preset === 'rain' ? 0.28 : 0.85;
    this.roadMat.metalness = preset === 'rain' ? 0.35 : 0.08;
    this.roadMat.needsUpdate = true;

    // Rain particles
    if (this.rainParticles) {
      this.rainParticles.visible = preset === 'rain';
    }
  }
}
