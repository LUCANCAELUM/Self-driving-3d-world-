import { GRID_COUNT, BLOCK_SIZE, ROAD_WIDTH, WORLD_HALF, gridCoord } from './world.js';

// Realistic Street Names for the 5x5 Grid
export const AVENUE_NAMES = [
  '1st Avenue (West)',
  'Robotics Avenue',
  'Central Metro Boulevard',
  'Innovation Avenue',
  '5th Avenue (East)',
];

export const STREET_NAMES = [
  'Quantum Parkway (North)',
  'Silicon Boulevard',
  'Grand Center Way',
  'Parkview Drive',
  'Cyber Highway (South)',
];

// Base GPS reference coordinates (San Francisco Autonomous Testing Zone)
const BASE_LAT = 37.7749;
const BASE_LON = -122.4194;
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LON = 88200;

export function getGPSCoordinates(worldX, worldZ) {
  // Convert 3D world meters to GPS latitude & longitude
  const lat = BASE_LAT - (worldZ / METERS_PER_DEG_LAT);
  const lon = BASE_LON + (worldX / METERS_PER_DEG_LON);

  const latDeg = Math.floor(Math.abs(lat));
  const latMin = Math.floor((Math.abs(lat) - latDeg) * 60);
  const latSec = (((Math.abs(lat) - latDeg) * 60 - latMin) * 60).toFixed(1);
  const latStr = `${latDeg}°${latMin}'${latSec}"${lat >= 0 ? 'N' : 'S'}`;

  const lonDeg = Math.floor(Math.abs(lon));
  const lonMin = Math.floor((Math.abs(lon) - lonDeg) * 60);
  const lonSec = (((Math.abs(lon) - lonDeg) * 60 - lonMin) * 60).toFixed(1);
  const lonStr = `${lonDeg}°${lonMin}'${lonSec}"${lon >= 0 ? 'E' : 'W'}`;

  const alt = (14.2 + (Math.sin(worldX * 0.02) + Math.cos(worldZ * 0.02)) * 3.5).toFixed(1);

  return { lat, lon, latStr, lonStr, alt };
}

export function getStreetLocation(worldX, worldZ) {
  // Find nearest intersection or road
  let nearestGx = 0;
  let nearestGz = 0;
  let minDx = 999;
  let minDz = 999;

  for (let i = 0; i < GRID_COUNT; i++) {
    const c = gridCoord(i);
    const dx = Math.abs(worldX - c);
    const dz = Math.abs(worldZ - c);
    if (dx < minDx) {
      minDx = dx;
      nearestGx = i;
    }
    if (dz < minDz) {
      minDz = dz;
      nearestGz = i;
    }
  }

  const avenue = AVENUE_NAMES[nearestGx] || `Avenue ${nearestGx + 1}`;
  const street = STREET_NAMES[nearestGz] || `Street ${nearestGz + 1}`;

  if (minDx < ROAD_WIDTH * 0.8 && minDz < ROAD_WIDTH * 0.8) {
    return `${avenue} @ ${street}`;
  } else if (minDx < minDz) {
    return `${avenue} (near ${street})`;
  } else {
    return `${street} (near ${avenue})`;
  }
}

export class TrafficDensityEngine {
  constructor(world) {
    this.world = world;
    this.intersectionStats = new Map(); // "gx,gz" -> { count, queued, density (0..1), color }
    this.corridorStats = {
      horizontal: new Array(GRID_COUNT).fill(0), // x-roads (E-W)
      vertical: new Array(GRID_COUNT).fill(0),   // z-roads (N-S)
    };
    this.overallCongestion = 0;
    this.busiestIntersection = { name: 'Metro Center', count: 0, gx: 2, gz: 2 };
  }

  update(cars) {
    // Reset counters
    this.corridorStats.horizontal.fill(0);
    this.corridorStats.vertical.fill(0);

    for (let gx = 0; gx < GRID_COUNT; gx++) {
      for (let gz = 0; gz < GRID_COUNT; gz++) {
        this.intersectionStats.set(`${gx},${gz}`, {
          gx,
          gz,
          cx: gridCoord(gx),
          cz: gridCoord(gz),
          carCount: 0,
          queuedCount: 0,
          density: 0,
          weight: 0,
        });
      }
    }

    // Accumulate vehicles
    for (const car of cars) {
      const p = car.mesh.position;
      const isQueued = car.isBraking || Math.abs(car.speed) < 1.2;

      // Assign to closest intersection within radius
      let closestKey = null;
      let minD = 999;

      for (let gx = 0; gx < GRID_COUNT; gx++) {
        for (let gz = 0; gz < GRID_COUNT; gz++) {
          const cx = gridCoord(gx);
          const cz = gridCoord(gz);
          const d = Math.hypot(p.x - cx, p.z - cz);

          if (d < minD && d < BLOCK_SIZE * 0.65) {
            minD = d;
            closestKey = `${gx},${gz}`;
          }
        }
      }

      if (closestKey) {
        const stat = this.intersectionStats.get(closestKey);
        stat.carCount++;
        if (isQueued) stat.queuedCount++;
        stat.weight += isQueued ? 1.7 : 1.0;
      }

      // Check corridor thoroughfares
      for (let i = 0; i < GRID_COUNT; i++) {
        const c = gridCoord(i);
        if (Math.abs(p.z - c) < ROAD_WIDTH * 0.7) {
          this.corridorStats.horizontal[i]++;
        }
        if (Math.abs(p.x - c) < ROAD_WIDTH * 0.7) {
          this.corridorStats.vertical[i]++;
        }
      }
    }

    // Calculate normalized density (0 to 1) for each intersection
    let maxWeight = 0;
    let busiest = null;
    let totalWeight = 0;

    for (const stat of this.intersectionStats.values()) {
      // Density scale: 0 to 6 vehicles
      const normalized = Math.min(1.0, stat.weight / 5.5);
      stat.density = normalized;
      totalWeight += stat.weight;

      if (stat.weight > maxWeight) {
        maxWeight = stat.weight;
        busiest = stat;
      }
    }

    // Overall City Congestion Percentage
    const maxCapacity = GRID_COUNT * GRID_COUNT * 2.8;
    this.overallCongestion = Math.min(100, Math.round((totalWeight / maxCapacity) * 100));

    if (busiest) {
      const ave = AVENUE_NAMES[busiest.gx] || `Ave ${busiest.gx + 1}`;
      const str = STREET_NAMES[busiest.gz] || `St ${busiest.gz + 1}`;
      this.busiestIntersection = {
        name: `${ave} & ${str}`,
        count: busiest.carCount,
        queued: busiest.queuedCount,
        density: busiest.density,
        gx: busiest.gx,
        gz: busiest.gz,
      };
    }
  }

  getIntersectionDensity(gx, gz) {
    const s = this.intersectionStats.get(`${gx},${gz}`);
    return s ? s.density : 0;
  }
}
