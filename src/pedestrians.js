import * as THREE from 'three';
import { GRID_COUNT, BLOCK_SIZE, ROAD_WIDTH, gridCoord } from './world.js';

const PEDESTRIAN_COLORS = [
  { shirt: 0x3b82f6, pants: 0x1e293b },
  { shirt: 0xef4444, pants: 0x334155 },
  { shirt: 0x10b981, pants: 0x0f172a },
  { shirt: 0xf59e0b, pants: 0x1f2937 },
  { shirt: 0x8b5cf6, pants: 0x1e293b },
  { shirt: 0xec4899, pants: 0x374151 },
];

export class PedestrianSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.pedestrians = [];

    this.spawnPedestrians(18);
  }

  spawnPedestrians(count) {
    for (let i = 0; i < count; i++) {
      const ped = this.createPedestrian(i);
      this.pedestrians.push(ped);
    }
  }

  createPedestrian(id) {
    const group = new THREE.Group();
    const style = PEDESTRIAN_COLORS[id % PEDESTRIAN_COLORS.length];

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.8 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: style.shirt, roughness: 0.7 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: style.pants, roughness: 0.8 });

    // Head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.35, 0.32), skinMat);
    head.position.y = 1.62;
    head.castShadow = true;
    group.add(head);

    // Torso / Shirt
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.65, 0.32), shirtMat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    group.add(torso);

    // Left Leg
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.75, 0.22), pantsMat);
    leftLeg.position.set(-0.16, 0.42, 0);
    leftLeg.castShadow = true;
    group.add(leftLeg);

    // Right Leg
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.75, 0.22), pantsMat);
    rightLeg.position.set(0.16, 0.42, 0);
    rightLeg.castShadow = true;
    group.add(rightLeg);

    // Left Arm
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.16), shirtMat);
    leftArm.position.set(-0.35, 1.12, 0);
    leftArm.castShadow = true;
    group.add(leftArm);

    // Right Arm
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.16), shirtMat);
    rightArm.position.set(0.35, 1.12, 0);
    rightArm.castShadow = true;
    group.add(rightArm);

    // Pick random block sidewalk perimeter
    const bx = Math.floor(Math.random() * (GRID_COUNT - 1));
    const bz = Math.floor(Math.random() * (GRID_COUNT - 1));
    const cx = (gridCoord(bx) + gridCoord(bx + 1)) / 2;
    const cz = (gridCoord(bz) + gridCoord(bz + 1)) / 2;
    const halfBlock = (BLOCK_SIZE - ROAD_WIDTH) / 2 - 0.9;

    const angle = Math.random() * Math.PI * 2;
    group.position.set(cx + Math.cos(angle) * halfBlock, 0.28, cz + Math.sin(angle) * halfBlock);
    this.scene.add(group);

    return {
      id,
      mesh: group,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      speed: 1.2 + Math.random() * 0.7,
      heading: angle + Math.PI / 2,
      animTime: Math.random() * 10,
      bx,
      bz,
      cx,
      cz,
      halfBlock,
      isCrossing: false,
      crossingProgress: 0,
    };
  }

  update(dt) {
    for (const p of this.pedestrians) {
      p.animTime += dt * p.speed * 6.0;

      // Leg and arm swinging animation
      const swing = Math.sin(p.animTime) * 0.45;
      p.leftLeg.rotation.x = swing;
      p.rightLeg.rotation.x = -swing;
      p.leftArm.rotation.x = -swing * 0.9;
      p.rightArm.rotation.x = swing * 0.9;

      // Walking movement along sidewalk circuit
      p.heading += dt * 0.08 * (p.id % 2 === 0 ? 1 : -1);
      p.mesh.rotation.y = p.heading;

      const forwardX = Math.sin(p.heading);
      const forwardZ = Math.cos(p.heading);

      p.mesh.position.x += forwardX * p.speed * dt;
      p.mesh.position.z += forwardZ * p.speed * dt;

      // Keep pedestrians inside city boundary
      const maxCoord = gridCoord(GRID_COUNT - 1) + 8;
      const minCoord = gridCoord(0) - 8;
      if (p.mesh.position.x > maxCoord || p.mesh.position.x < minCoord) {
        p.heading += Math.PI;
      }
      if (p.mesh.position.z > maxCoord || p.mesh.position.z < minCoord) {
        p.heading += Math.PI;
      }
    }
  }
}
