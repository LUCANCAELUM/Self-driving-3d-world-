import { GRID_COUNT, BLOCK_SIZE, ROAD_WIDTH, WORLD_HALF, gridCoord } from './world.js';

export class MiniMap {
  constructor(canvasId, world, onIntersectionClick = null) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.world = world;
    this.onIntersectionClick = onIntersectionClick;

    this.width = this.canvas.width = 160;
    this.height = this.canvas.height = 160;

    // Bounds in world coordinates
    this.bound = WORLD_HALF * 1.05;

    // Click handler to jump to intersection
    this.canvas.addEventListener('click', (e) => {
      if (!this.onIntersectionClick) return;
      const rect = this.canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;

      const worldX = nx * this.bound;
      const worldZ = ny * this.bound;

      // Find closest intersection
      let closest = null;
      let minD = 999;
      for (let gx = 0; gx < GRID_COUNT; gx++) {
        for (let gz = 0; gz < GRID_COUNT; gz++) {
          const ix = gridCoord(gx);
          const iz = gridCoord(gz);
          const d = Math.hypot(worldX - ix, worldZ - iz);
          if (d < minD) {
            minD = d;
            closest = { gx, gz, x: ix, z: iz };
          }
        }
      }
      if (closest && minD < 18) {
        this.onIntersectionClick(closest);
      }
    });
  }

  worldToMap(wx, wz) {
    const x = ((wx / this.bound) * 0.5 + 0.5) * this.width;
    const y = ((wz / this.bound) * 0.5 + 0.5) * this.height;
    return { x, y };
  }

  update(cars, followedIndex = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // City Ground Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, this.width, this.height);

    // Roads Grid
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    for (let i = 0; i < GRID_COUNT; i++) {
      const coord = gridCoord(i);
      // Horizontal road
      const p1 = this.worldToMap(-this.bound, coord);
      const p2 = this.worldToMap(this.bound, coord);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Vertical road
      const p3 = this.worldToMap(coord, -this.bound);
      const p4 = this.worldToMap(coord, this.bound);
      ctx.beginPath();
      ctx.moveTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.stroke();
    }

    // Traffic Lights Dots at Intersections
    for (const [key, light] of this.world.trafficLights.entries()) {
      const p = this.worldToMap(light.cx, light.cz);
      let col = '#22c55e';
      if (light.state.includes('AMBER')) col = '#f59e0b';
      else if (light.state.includes('RED')) col = '#ef4444';

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vehicles
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      const p = this.worldToMap(car.mesh.position.x, car.mesh.position.z);
      const isFollowed = i === followedIndex;

      // Followed vehicle glow
      if (isFollowed) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Car Dot & Heading Direction
      ctx.fillStyle = car.isEmergency ? '#ef4444' : `#${car.color.toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isFollowed ? 3.0 : 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Heading indicator line
      const angle = car.mesh.rotation.y;
      const hx = p.x + Math.sin(angle) * 4.5;
      const hy = p.y + Math.cos(angle) * 4.5;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
    }
  }
}
