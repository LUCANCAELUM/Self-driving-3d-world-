import * as THREE from 'three';
import { GRID_COUNT, BLOCK_SIZE, ROAD_WIDTH, gridCoord } from './world.js';

// Pedestrian Clothing Styles
const PEDESTRIAN_STYLES = [
  { shirt: 0x3b82f6, pants: 0x1e293b, skin: 0xfbbf24, hair: 0x451a03, name: 'Alex' },
  { shirt: 0xef4444, pants: 0x334155, skin: 0xfcd34d, hair: 0x1c1917, name: 'Jordan' },
  { shirt: 0x10b981, pants: 0x0f172a, skin: 0xd97706, hair: 0x78350f, name: 'Taylor' },
  { shirt: 0xf59e0b, pants: 0x1f2937, skin: 0xfef08a, hair: 0x92400e, name: 'Morgan' },
  { shirt: 0x8b5cf6, pants: 0x1e293b, skin: 0xfbbf24, hair: 0x171717, name: 'Casey' },
  { shirt: 0xec4899, pants: 0x374151, skin: 0xfde047, hair: 0x581c87, name: 'Riley' },
  { shirt: 0x06b6d4, pants: 0x0f172a, skin: 0xb45309, hair: 0x0f172a, name: 'Sam' },
  { shirt: 0xf8fafc, pants: 0x475569, skin: 0xfbbf24, hair: 0xb45309, name: 'Quinn' },
];

export class PedestrianSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.pedestrians = [];
    this.nextPedId = 1;
    this.isRain = false;
    this._toTarget = new THREE.Vector3();

    // Spawn initial diverse crowd around sidewalks and intersections
    this.spawnBatch(24);
  }

  setRainMode(isRain) {
    this.isRain = Boolean(isRain);
    for (const ped of this.pedestrians) {
      if (ped.umbrella) {
        ped.umbrella.visible = this.isRain;
      }
    }
  }

  spawnBatch(count) {
    for (let i = 0; i < count; i++) {
      this.spawnPedestrian();
    }
  }

  spawnPedestrian() {
    if (this.pedestrians.length >= 60) return;
    const ped = this.createPedestrian(this.nextPedId++);
    this.pedestrians.push(ped);
    return ped;
  }

  removePedestrian() {
    if (this.pedestrians.length <= 2) return;
    const removed = this.pedestrians.pop();
    this.scene.remove(removed.mesh);
  }

  createPedestrian(id) {
    const group = new THREE.Group();
    group.userData.pedestrian = null; // assigned below
    const style = PEDESTRIAN_STYLES[id % PEDESTRIAN_STYLES.length];

    const skinMat = new THREE.MeshStandardMaterial({ color: style.skin, roughness: 0.75 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: style.shirt, roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: style.pants, roughness: 0.8 });
    const hairMat = new THREE.MeshStandardMaterial({ color: style.hair, roughness: 0.85 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), skinMat);
    head.position.y = 1.62;
    head.castShadow = true;
    group.add(head);

    // Hair cap
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.34), hairMat);
    hair.position.set(0, 1.76, -0.01);
    group.add(hair);

    // Torso / Shirt
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.64, 0.3), shirtMat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    group.add(torso);

    // Optional backpack on some pedestrians
    if (id % 3 === 0) {
      const backpack = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.44, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
      );
      backpack.position.set(0, 1.16, -0.22);
      backpack.castShadow = true;
      group.add(backpack);
    }

    // Left Leg & Shoe
    const leftLegGroup = new THREE.Group();
    leftLegGroup.position.set(-0.16, 0.8, 0);
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.75, 0.2), pantsMat);
    leftLeg.position.y = -0.38;
    leftLeg.castShadow = true;
    leftLegGroup.add(leftLeg);
    const leftShoe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.26), shoeMat);
    leftShoe.position.set(0, -0.72, 0.04);
    leftLegGroup.add(leftShoe);
    group.add(leftLegGroup);

    // Right Leg & Shoe
    const rightLegGroup = new THREE.Group();
    rightLegGroup.position.set(0.16, 0.8, 0);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.75, 0.2), pantsMat);
    rightLeg.position.y = -0.38;
    rightLeg.castShadow = true;
    rightLegGroup.add(rightLeg);
    const rightShoe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.26), shoeMat);
    rightShoe.position.set(0, -0.72, 0.04);
    rightLegGroup.add(rightShoe);
    group.add(rightLegGroup);

    // Left Arm
    const leftArmGroup = new THREE.Group();
    leftArmGroup.position.set(-0.33, 1.4, 0);
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.55, 0.14), shirtMat);
    leftArm.position.y = -0.28;
    leftArm.castShadow = true;
    leftArmGroup.add(leftArm);
    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skinMat);
    leftHand.position.y = -0.58;
    leftArmGroup.add(leftHand);
    group.add(leftArmGroup);

    // Right Arm
    const rightArmGroup = new THREE.Group();
    rightArmGroup.position.set(0.33, 1.4, 0);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.55, 0.14), shirtMat);
    rightArm.position.y = -0.28;
    rightArm.castShadow = true;
    rightArmGroup.add(rightArm);
    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skinMat);
    rightHand.position.y = -0.58;
    rightArmGroup.add(rightHand);
    group.add(rightArmGroup);

    // Overhead Alert / Reaction Marker (shows when yielding/crossing/waiting)
    const alertMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 });
    const alertMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), alertMat);
    alertMesh.position.y = 2.15;
    group.add(alertMesh);

    // Rain Umbrella (shown only in rain mode)
    const umbrellaColors = [0xef4444, 0x38bdf8, 0xf59e0b, 0x10b981, 0xec4899, 0x8b5cf6, 0xf8fafc];
    const umbrella = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), poleMat);
    pole.position.set(0.28, 1.85, 0.1);
    umbrella.add(pole);

    const canopyMat = new THREE.MeshStandardMaterial({
      color: umbrellaColors[id % umbrellaColors.length],
      roughness: 0.45,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45),
      canopyMat
    );
    canopy.position.set(0.22, 1.88, 0.06);
    canopy.rotation.z = 0.08;
    canopy.castShadow = true;
    umbrella.add(canopy);
    umbrella.visible = this.isRain;
    group.add(umbrella);

    // Pulsing ground alert ring (visible only while jaywalking mid-block)
    const jaywalkRingMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const jaywalkRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.35, 24), jaywalkRingMat);
    jaywalkRing.rotation.x = -Math.PI / 2;
    jaywalkRing.position.y = -0.18;
    jaywalkRing.visible = false;
    group.add(jaywalkRing);

    // Spawn Location: Assign to a random intersection or block sidewalk
    const gx = Math.floor(Math.random() * GRID_COUNT);
    const gz = Math.floor(Math.random() * GRID_COUNT);

    // Pick an intersection crosswalk corner
    const cx = gridCoord(gx);
    const cz = gridCoord(gz);
    const cornerOffsetX = (ROAD_WIDTH / 2 + 1.2) * (Math.random() > 0.5 ? 1 : -1);
    const cornerOffsetZ = (ROAD_WIDTH / 2 + 1.2) * (Math.random() > 0.5 ? 1 : -1);

    group.position.set(cx + cornerOffsetX, 0.28, cz + cornerOffsetZ);
    this.scene.add(group);

    const pedData = {
      id,
      name: `${style.name} #${id}`,
      mesh: group,
      head,
      leftLegGroup,
      rightLegGroup,
      leftArmGroup,
      rightArmGroup,
      alertMesh,
      alertMat,
      umbrella,
      jaywalkRing,
      jaywalkRingMat,
      isTempJaywalker: false,
      speed: 1.35 + Math.random() * 0.55,
      animTime: Math.random() * 20,
      state: 'WALKING_SIDEWALK', // 'WALKING_SIDEWALK' | 'WAITING_AT_CROSSWALK' | 'CROSSING_ROAD' | 'JAYWALKING'
      gx,
      gz,
      crossingAxis: 'x', // 'x' (crossing East-West road) or 'z' (crossing North-South road)
      crosswalkDir: 1, // 1 or -1
      startPos: new THREE.Vector3(),
      targetPos: new THREE.Vector3(),
      waitTimer: 0,
      lookTimer: 0,
    };

    group.userData.pedestrian = pedData;
    this.pickNextGoal(pedData);
    return pedData;
  }

  pickNextGoal(ped) {
    // Decide whether to walk along sidewalk or cross at the nearby crosswalk
    const willCross = Math.random() < 0.65;

    const cx = gridCoord(ped.gx);
    const cz = gridCoord(ped.gz);

    if (willCross) {
      // Pick crosswalk axis: 'z' (crossing the North-South road) or 'x' (crossing the East-West road)
      ped.crossingAxis = Math.random() > 0.5 ? 'z' : 'x';
      const halfRoad = ROAD_WIDTH / 2 + 1.3;

      if (ped.crossingAxis === 'x') {
        // Crossing from -halfRoad to +halfRoad (or vice versa) on East-West axis
        const sideZ = cz + (Math.random() > 0.5 ? 1 : -1) * (ROAD_WIDTH / 2 + 1.2);
        const startX = cx - halfRoad;
        const endX = cx + halfRoad;

        // Determine current closer side
        const fromLeft = Math.abs(ped.mesh.position.x - startX) < Math.abs(ped.mesh.position.x - endX);
        ped.startPos.set(fromLeft ? startX : endX, 0.28, sideZ);
        ped.targetPos.set(fromLeft ? endX : startX, 0.28, sideZ);
      } else {
        // Crossing North-South axis
        const sideX = cx + (Math.random() > 0.5 ? 1 : -1) * (ROAD_WIDTH / 2 + 1.2);
        const startZ = cz - halfRoad;
        const endZ = cz + halfRoad;

        const fromTop = Math.abs(ped.mesh.position.z - startZ) < Math.abs(ped.mesh.position.z - endZ);
        ped.startPos.set(sideX, 0.28, fromTop ? startZ : endZ);
        ped.targetPos.set(sideX, 0.28, fromTop ? endZ : startZ);
      }

      ped.state = 'WAITING_AT_CROSSWALK';
      ped.waitTimer = 0;
    } else {
      // Walk along sidewalk to adjacent intersection corner
      const dir = Math.floor(Math.random() * 4);
      const targetGx = THREE.MathUtils.clamp(ped.gx + (dir === 0 ? 1 : (dir === 2 ? -1 : 0)), 0, GRID_COUNT - 1);
      const targetGz = THREE.MathUtils.clamp(ped.gz + (dir === 1 ? 1 : (dir === 3 ? -1 : 0)), 0, GRID_COUNT - 1);

      ped.gx = targetGx;
      ped.gz = targetGz;

      const tcx = gridCoord(targetGx);
      const tcz = gridCoord(targetGz);
      const signX = ped.mesh.position.x > cx ? 1 : -1;
      const signZ = ped.mesh.position.z > cz ? 1 : -1;

      ped.targetPos.set(
        tcx + signX * (ROAD_WIDTH / 2 + 1.3),
        0.28,
        tcz + signZ * (ROAD_WIDTH / 2 + 1.3)
      );
      ped.state = 'WALKING_SIDEWALK';
    }
  }

  getJaywalkers() {
    return this.pedestrians.filter((p) => p.state === 'JAYWALKING');
  }

  // Launch a single mid-block jaywalker crossing across the road at (wx, wz)
  triggerJaywalker(wx, wz, axis = 'x', onCleared = null) {
    // Reuse a non-jaywalking pedestrian or spawn a fresh one if all busy
    let ped = this.pedestrians.find((p) => p.state !== 'JAYWALKING');
    if (!ped) {
      ped = this.createPedestrian(this.nextPedId++);
      this.pedestrians.push(ped);
    }

    const halfCross = ROAD_WIDTH / 2 + 1.45;
    const fromPositive = Math.random() > 0.5;
    const sideSign = fromPositive ? 1 : -1;

    if (axis === 'x') {
      // Road runs East-West, so jaywalker darts North-South across it
      const roadZ = gridCoord(this._nearestGridIndex(wz));
      ped.mesh.position.set(wx, 0.28, roadZ + sideSign * halfCross);
      ped.targetPos.set(wx, 0.28, roadZ - sideSign * halfCross);
      ped.gx = this._nearestGridIndex(wx);
      ped.gz = this._nearestGridIndex(roadZ);
    } else {
      // Road runs North-South, so jaywalker darts East-West across it
      const roadX = gridCoord(this._nearestGridIndex(wx));
      ped.mesh.position.set(roadX + sideSign * halfCross, 0.28, wz);
      ped.targetPos.set(roadX - sideSign * halfCross, 0.28, wz);
      ped.gx = this._nearestGridIndex(roadX);
      ped.gz = this._nearestGridIndex(wz);
    }

    ped.state = 'JAYWALKING';
    ped.onJaywalkCleared = onCleared;
    ped.alertMat.color.setHex(0xef4444);
    ped.alertMat.opacity = 1.0;
    ped.jaywalkRing.visible = true;
    return ped;
  }

  // Launch multiple mid-block jaywalkers simultaneously across central avenues
  triggerJaywalkSurge(count = 5, onCleared = null) {
    const spots = [
      { x: gridCoord(1) + 12, z: gridCoord(2), axis: 'x' },
      { x: gridCoord(2), z: gridCoord(1) + 11, axis: 'z' },
      { x: gridCoord(2) + 11, z: gridCoord(2), axis: 'x' },
      { x: gridCoord(2), z: gridCoord(2) + 11, axis: 'z' },
      { x: gridCoord(3) - 10, z: gridCoord(2), axis: 'x' },
      { x: gridCoord(2), z: gridCoord(3) - 10, axis: 'z' },
    ];
    const launched = [];
    for (let i = 0; i < Math.min(count, spots.length); i++) {
      const s = spots[i];
      launched.push(this.triggerJaywalker(s.x, s.z, s.axis, onCleared));
    }
    return launched;
  }

  clearJaywalkers() {
    for (const ped of this.pedestrians) {
      if (ped.state === 'JAYWALKING') {
        ped.state = 'WALKING_SIDEWALK';
        ped.jaywalkRing.visible = false;
        ped.alertMat.opacity = 0;
        ped.onJaywalkCleared = null;
        this.pickNextGoal(ped);
      }
    }
  }

  _nearestGridIndex(coord) {
    let best = 0;
    let minD = Infinity;
    for (let i = 0; i < GRID_COUNT; i++) {
      const d = Math.abs(coord - gridCoord(i));
      if (d < minD) {
        minD = d;
        best = i;
      }
    }
    return best;
  }

  update(dt, allCars = []) {
    for (const ped of this.pedestrians) {
      ped.animTime += dt;

      if (ped.state === 'WAITING_AT_CROSSWALK') {
        this.updateWaiting(dt, ped);
      } else if (ped.state === 'CROSSING_ROAD') {
        this.updateCrossing(dt, ped, allCars);
      } else if (ped.state === 'JAYWALKING') {
        this.updateJaywalking(dt, ped, allCars);
      } else if (ped.state === 'WALKING_SIDEWALK') {
        this.updateWalking(dt, ped);
      }
    }
  }

  updateJaywalking(dt, ped, allCars) {
    this._toTarget.subVectors(ped.targetPos, ped.mesh.position);
    const dist = this._toTarget.length();

    if (dist < 0.65) {
      ped.state = 'WALKING_SIDEWALK';
      ped.jaywalkRing.visible = false;
      ped.alertMat.opacity = 0;
      const cb = ped.onJaywalkCleared;
      ped.onJaywalkCleared = null;
      this.pickNextGoal(ped);
      if (cb) cb(ped);
      return;
    }

    const walkAngle = Math.atan2(this._toTarget.x, this._toTarget.z);
    ped.mesh.rotation.y = walkAngle;

    // Urgent mid-block darting speed (even faster if a car is closing in)
    let carClose = false;
    for (const car of allCars) {
      if (ped.mesh.position.distanceTo(car.mesh.position) < 9.5 && Math.abs(car.speed) > 1.0) {
        carClose = true;
        break;
      }
    }
    const dashSpeed = ped.speed * (carClose ? 2.1 : 1.65);
    const step = dashSpeed * dt;
    ped.mesh.position.x += Math.sin(walkAngle) * step;
    ped.mesh.position.z += Math.cos(walkAngle) * step;

    // Rapid running animation
    const swing = Math.sin(ped.animTime * dashSpeed * 7.4) * 0.72;
    ped.leftLegGroup.rotation.x = swing;
    ped.rightLegGroup.rotation.x = -swing;
    ped.leftArmGroup.rotation.x = -swing * 1.05;
    ped.rightArmGroup.rotation.x = swing * 1.05;

    // Flashing red/magenta alert beacon and pulsing ground ring
    const flash = Math.sin(ped.animTime * 16.0) > 0;
    ped.alertMat.opacity = 1.0;
    ped.alertMat.color.setHex(flash ? 0xef4444 : 0xf43f5e);
    ped.alertMesh.scale.setScalar(flash ? 1.35 : 0.95);
    const ringScale = 0.85 + (Math.sin(ped.animTime * 8.0) * 0.5 + 0.5) * 0.75;
    ped.jaywalkRing.scale.set(ringScale, ringScale, 1);
    ped.jaywalkRingMat.opacity = flash ? 0.9 : 0.45;
  }

  updateWaiting(dt, ped) {
    ped.waitTimer += dt;
    ped.lookTimer += dt * 2.0;

    // Idle weight-shift animation
    ped.leftLegGroup.rotation.x = 0;
    ped.rightLegGroup.rotation.x = 0;
    ped.leftArmGroup.rotation.x = Math.sin(ped.lookTimer) * 0.05;
    ped.rightArmGroup.rotation.x = -Math.sin(ped.lookTimer) * 0.05;

    // Look left and right checking for oncoming vehicles
    ped.head.rotation.y = Math.sin(ped.lookTimer * 1.5) * 0.55;

    // Orient towards crosswalk target
    this._toTarget.subVectors(ped.targetPos, ped.mesh.position);
    ped.mesh.rotation.y = Math.atan2(this._toTarget.x, this._toTarget.z);

    // Check Traffic Signal for Pedestrian Crossing:
    // When cars on the crossing road axis have RED (or all-red), pedestrian WALK signal is ON!
    const light = this.world.trafficLights.get(`${ped.gx},${ped.gz}`);
    let canCross = false;

    if (light) {
      const s = light.state;
      if (ped.crossingAxis === 'x') {
        // Pedestrian is crossing East-West road.
        // Cars moving East-West are STOPPED when EW is Red (i.e. NS_GREEN, NS_AMBER, ALL_RED)
        canCross = s.startsWith('NS') || s.startsWith('ALL_RED');
      } else {
        // Pedestrian is crossing North-South road.
        // Cars moving North-South are STOPPED when NS is Red (i.e. EW_GREEN, EW_AMBER, ALL_RED)
        canCross = s.startsWith('EW') || s.startsWith('ALL_RED');
      }
    } else {
      canCross = true;
    }

    // Indicator above pedestrian head: Amber/Red while waiting, Green when walk signal activates
    ped.alertMat.opacity = 0.85;
    ped.alertMat.color.setHex(canCross ? 0x22c55e : 0xf59e0b);

    if (canCross) {
      ped.state = 'CROSSING_ROAD';
      ped.alertMat.opacity = 0;
      ped.head.rotation.y = 0;
    }
  }

  updateCrossing(dt, ped, allCars) {
    this._toTarget.subVectors(ped.targetPos, ped.mesh.position);
    const dist = this._toTarget.length();

    if (dist < 0.6) {
      // Finished crossing! Step onto destination sidewalk curb
      ped.state = 'WALKING_SIDEWALK';
      ped.alertMat.opacity = 0;
      this.pickNextGoal(ped);
      return;
    }

    // Orient toward target
    const walkAngle = Math.atan2(this._toTarget.x, this._toTarget.z);
    ped.mesh.rotation.y = walkAngle;

    // Check for oncoming autonomous vehicles approaching crosswalk
    let oncomingCarNear = false;
    for (const car of allCars) {
      const d = ped.mesh.position.distanceTo(car.mesh.position);
      if (d < 5.5 && Math.abs(car.speed) > 1.2) {
        oncomingCarNear = true;
        break;
      }
    }

    // Pedestrian reaction to oncoming car:
    let currentSpeed = ped.speed;
    if (oncomingCarNear) {
      // Alerted: quickens pace to safely clear the road!
      currentSpeed = ped.speed * 1.5;
      ped.alertMat.opacity = 1;
      ped.alertMat.color.setHex(0xef4444); // Red warning indicator
    } else {
      ped.alertMat.opacity = 0;
    }

    // Walk forward along crosswalk
    const step = currentSpeed * dt;
    ped.mesh.position.x += Math.sin(walkAngle) * step;
    ped.mesh.position.z += Math.cos(walkAngle) * step;

    // Crosswalk walking animation (faster swing if startled)
    const swingFreq = currentSpeed * 6.5;
    const swing = Math.sin(ped.animTime * swingFreq) * 0.55;
    ped.leftLegGroup.rotation.x = swing;
    ped.rightLegGroup.rotation.x = -swing;
    ped.leftArmGroup.rotation.x = -swing * 0.9;
    ped.rightArmGroup.rotation.x = swing * 0.9;
  }

  updateWalking(dt, ped) {
    this._toTarget.subVectors(ped.targetPos, ped.mesh.position);
    const dist = this._toTarget.length();

    if (dist < 0.8) {
      this.pickNextGoal(ped);
      return;
    }

    const walkAngle = Math.atan2(this._toTarget.x, this._toTarget.z);
    ped.mesh.rotation.y = walkAngle;

    const step = ped.speed * dt;
    ped.mesh.position.x += Math.sin(walkAngle) * step;
    ped.mesh.position.z += Math.cos(walkAngle) * step;

    // Normal sidewalk walking stride
    const swing = Math.sin(ped.animTime * ped.speed * 5.2) * 0.42;
    ped.leftLegGroup.rotation.x = swing;
    ped.rightLegGroup.rotation.x = -swing;
    ped.leftArmGroup.rotation.x = -swing * 0.8;
    ped.rightArmGroup.rotation.x = swing * 0.8;
  }
}
