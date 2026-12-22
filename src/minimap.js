import { GRID_COUNT, BLOCK_SIZE, ROAD_WIDTH, WORLD_HALF, gridCoord } from './world.js';

export class MiniMap {
  constructor(canvasId, world, onIntersectionClick = null) {
    this.canvas = document.getElementById(canvasId);
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.world = world;
    this.onIntersectionClick = onIntersectionClick;
    this.heatmapMode = false;

    this.width = this.canvas.width = 176;
    this.height = this.canvas.height = 176;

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
      if (closest && minD < 20) {
        this.onIntersectionClick(closest);
      }
    });
  }

  toggleHeatmap() {
    this.heatmapMode = !this.heatmapMode;
    return this.heatmapMode;
  }

  worldToMap(wx, wz) {
    const x = ((wx / this.bound) * 0.5 + 0.5) * this.width;
    const y = ((wz / this.bound) * 0.5 + 0.5) * this.height;
    return { x, y };
  }

  update(cars, followedIndex = 0, trafficEngine = null, hazards = [], jaywalkers = []) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // City Ground Background
    ctx.fillStyle = this.heatmapMode ? '#070b14' : '#0f172a';
    ctx.fillRect(0, 0, this.width, this.height);

    // Roads Grid
    for (let i = 0; i < GRID_COUNT; i++) {
      const coord = gridCoord(i);

      // In heatmap mode, thoroughfares reflect their traffic volume
      if (this.heatmapMode && trafficEngine) {
        const hCount = trafficEngine.corridorStats.horizontal[i] || 0;
        const vCount = trafficEngine.corridorStats.vertical[i] || 0;

        // Horizontal road corridor color
        ctx.strokeStyle = hCount > 4 ? 'rgba(239, 68, 68, 0.75)' : (hCount > 2 ? 'rgba(245, 158, 11, 0.65)' : 'rgba(34, 197, 94, 0.45)');
        ctx.lineWidth = hCount > 3 ? 5 : 4;
      } else {
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 4;
      }

      // Horizontal road
      const p1 = this.worldToMap(-this.bound, coord);
      const p2 = this.worldToMap(this.bound, coord);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Vertical road corridor color
      if (this.heatmapMode && trafficEngine) {
        const vCount = trafficEngine.corridorStats.vertical[i] || 0;
        ctx.strokeStyle = vCount > 4 ? 'rgba(239, 68, 68, 0.75)' : (vCount > 2 ? 'rgba(245, 158, 11, 0.65)' : 'rgba(34, 197, 94, 0.45)');
        ctx.lineWidth = vCount > 3 ? 5 : 4;
      }

      const p3 = this.worldToMap(coord, -this.bound);
      const p4 = this.worldToMap(coord, this.bound);
      ctx.beginPath();
      ctx.moveTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.stroke();
    }

    // Heatmap Glowing Density Clouds at Intersections
    if (this.heatmapMode && trafficEngine) {
      for (const stat of trafficEngine.intersectionStats.values()) {
        const p = this.worldToMap(stat.cx, stat.cz);
        const d = stat.density; // 0 to 1

        if (d > 0.15) {
          const radius = 10 + d * 16;
          const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, radius);

          if (d > 0.65) {
            // Severe Congestion / Queue
            grad.addColorStop(0, 'rgba(239, 68, 68, 0.85)');
            grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.45)');
            grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          } else if (d > 0.35) {
            // Moderate Density
            grad.addColorStop(0, 'rgba(245, 158, 11, 0.8)');
            grad.addColorStop(0.5, 'rgba(234, 179, 8, 0.35)');
            grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
          } else {
            // Flowing Traffic
            grad.addColorStop(0, 'rgba(34, 197, 94, 0.75)');
            grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.3)');
            grad.addColorStop(1, 'rgba(34, 197, 94, 0)');
          }

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Traffic Lights Dots at Intersections
    for (const [key, light] of this.world.trafficLights.entries()) {
      const p = this.worldToMap(light.cx, light.cz);
      let col = '#22c55e';
      if (light.state.includes('AMBER')) col = '#f59e0b';
      else if (light.state.includes('RED')) col = '#ef4444';

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.heatmapMode ? 1.6 : 2.0, 0, Math.PI * 2);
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
      ctx.arc(p.x, p.y, isFollowed ? 3.0 : (this.heatmapMode ? 2.0 : 2.2), 0, Math.PI * 2);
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

    // Active Roadblocks & Hazards
    for (const h of hazards) {
      const p = this.worldToMap(h.x, h.z);
      ctx.strokeStyle = h.type === 'stalled' ? '#ef4444' : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - 3.5, p.y - 3.5);
      ctx.lineTo(p.x + 3.5, p.y + 3.5);
      ctx.moveTo(p.x + 3.5, p.y - 3.5);
      ctx.lineTo(p.x - 3.5, p.y + 3.5);
      ctx.stroke();
    }

    // Active Jaywalking Incidents (pulsing red alert circles)
    if (jaywalkers.length > 0) {
      const pulse = 3.5 + (Math.sin(performance.now() * 0.012) * 0.5 + 0.5) * 4.5;
      for (const ped of jaywalkers) {
        const p = this.worldToMap(ped.mesh.position.x, ped.mesh.position.z);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Heatmap Overlay Banner at the top of the Mini-Map
    if (this.heatmapMode && trafficEngine) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(0, 0, this.width, 22);

      const cong = trafficEngine.overallCongestion;
      ctx.fillStyle = cong > 55 ? '#ef4444' : (cong > 30 ? '#f59e0b' : '#22c55e');
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`🔥 TRAFFIC: ${cong}%`, 6, 14);

      // Busiest spot summary at bottom of map
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(0, this.height - 18, this.width, 18);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '8px -apple-system, sans-serif';
      const b = trafficEngine.busiestIntersection;
      ctx.fillText(`Busiest: ${b.name.slice(0, 18)} (${b.count} cars)`, 4, this.height - 6);
    }
  }
}
