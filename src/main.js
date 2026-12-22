import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CityWorld, gridCoord, GRID_COUNT } from './world.js';
import { AutonomousCar } from './cars.js';
import { PedestrianSystem } from './pedestrians.js';
import { MiniMap } from './minimap.js';
import { sound } from './audio.js';

const container = document.getElementById('canvas-container');

// Renderer setup with ACESFilmicToneMapping for rich visual fidelity
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

// Scene & Sky Setup
const scene = new THREE.Scene();
const SKY_COLORS = {
  day: { bg: 0x87ceeb, fog: 0x87ceeb, density: 0.0035 },
  sunset: { bg: 0xfb923c, fog: 0x7c2d12, density: 0.0042 },
  night: { bg: 0x070c18, fog: 0x070c18, density: 0.0048 },
  rain: { bg: 0x1e293b, fog: 0x1e293b, density: 0.0065 },
};

scene.background = new THREE.Color(SKY_COLORS.day.bg);
scene.fog = new THREE.FogExp2(SKY_COLORS.day.fog, SKY_COLORS.day.density);

// Camera & Controls
const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.4, 500);
camera.position.set(82, 68, 86);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI / 2 - 0.03;
controls.minDistance = 4;
controls.maxDistance = 220;

// Lighting Rig
const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x223516, 0.85);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff8eb, 1.55);
sunLight.position.set(75, 120, 55);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 15;
sunLight.shadow.camera.far = 300;
const sBound = 105;
sunLight.shadow.camera.left = -sBound;
sunLight.shadow.camera.right = sBound;
sunLight.shadow.camera.top = sBound;
sunLight.shadow.camera.bottom = -sBound;
sunLight.shadow.bias = -0.0004;
scene.add(sunLight);

// Build City Environment & Systems
const world = new CityWorld(scene);
const pedestrianSystem = new PedestrianSystem(scene, world);

// Autonomous Fleet
const cars = [];
let nextCarId = 1;
let followedIndex = 0;
let cameraMode = 'orbit'; // 'orbit' | 'chase' | 'cockpit' | 'top' | 'cctv'
let cctvIndex = 0;
let simSpeed = 1.0;
let paused = false;
let currentWeather = 'day';

// CCTV fixed intersection viewpoints
const CCTV_POSITIONS = [
  { pos: new THREE.Vector3(gridCoord(1) + 8, 14, gridCoord(1) + 8), target: new THREE.Vector3(gridCoord(1), 1, gridCoord(1)) },
  { pos: new THREE.Vector3(gridCoord(2) - 8, 16, gridCoord(2) + 8), target: new THREE.Vector3(gridCoord(2), 1, gridCoord(2)) },
  { pos: new THREE.Vector3(gridCoord(3) + 8, 14, gridCoord(3) - 8), target: new THREE.Vector3(gridCoord(3), 1, gridCoord(3)) },
  { pos: new THREE.Vector3(gridCoord(1) - 8, 15, gridCoord(3) - 8), target: new THREE.Vector3(gridCoord(1), 1, gridCoord(3)) },
];

// HUD UI Element References
const statCars = document.getElementById('stat-cars');
const statPedestrians = document.getElementById('stat-pedestrians');
const statSpeed = document.getElementById('stat-speed');
const statBraking = document.getElementById('stat-braking');
const statDistance = document.getElementById('stat-distance');

const telemSpeed = document.getElementById('telem-speed');
const telemMph = document.getElementById('telem-mph');
const telemThrottle = document.getElementById('telem-throttle');
const telemBrake = document.getElementById('telem-brake');
const telemSteer = document.getElementById('telem-steer');
const telemState = document.getElementById('telem-state');
const telemObstacle = document.getElementById('telem-obstacle');
const telemCarTitle = document.getElementById('telem-car-title');
const telemBadge = document.getElementById('telem-badge');

const btnNextCar = document.getElementById('btn-next-car');
const btnPrevCar = document.getElementById('btn-prev-car');
const btnDriveToggle = document.getElementById('btn-drive-toggle');
const camButtons = document.querySelectorAll('[data-cam]');
const weatherButtons = document.querySelectorAll('[data-weather]');
const manualHelpBadge = document.getElementById('manual-help-badge');

// HUD Color Theme Selector Logic
const themePills = document.querySelectorAll('[data-theme]');
function setTheme(themeId) {
  document.documentElement.setAttribute('data-theme', themeId);
  try {
    localStorage.setItem('autonomous-city-theme', themeId);
  } catch (e) {}
  themePills.forEach((p) => p.classList.toggle('active', p.dataset.theme === themeId));
}

try {
  const savedTheme = localStorage.getItem('autonomous-city-theme') || 'default-cyan';
  setTheme(savedTheme);
} catch (e) {
  setTheme('default-cyan');
}

themePills.forEach((pill) => {
  pill.addEventListener('click', () => {
    sound.playClick();
    setTheme(pill.dataset.theme);
  });
});

function updateFleetCounter() {
  if (statCars) statCars.textContent = String(cars.length);
  if (statPedestrians && pedestrianSystem) statPedestrians.textContent = String(pedestrianSystem.pedestrians.length);
}

// Global Sensor Visualizer States
const sensorState = {
  lidar: false,
  radar: false,
  path: false,
  ring: false,
};

function applySensorToggle(type) {
  sensorState[type] = !sensorState[type];
  cars.forEach((c) => c.setSensorVis(type, sensorState[type]));
  return sensorState[type];
}

// Spawning Logic
function spawnCar(modelType = null) {
  if (cars.length >= 48) return;
  const car = new AutonomousCar(nextCarId++, scene, world, modelType);
  car.setSensorVis('lidar', sensorState.lidar);
  car.setSensorVis('radar', sensorState.radar);
  car.setSensorVis('path', sensorState.path);
  car.setSensorVis('ring', sensorState.ring);
  cars.push(car);
  updateFleetCounter();
}

function spawnEmergency() {
  spawnCar('emergency');
  sound.playClick();
}

function removeCar() {
  if (cars.length <= 1) return;
  const removed = cars.pop();
  removed.dispose();
  if (followedIndex >= cars.length) followedIndex = 0;
  updateFleetCounter();
}

// Initial vehicle fleet: 22 vehicles including Robotaxis, Sedans, Shuttles, and Ambulance
for (let i = 0; i < 22; i++) {
  spawnCar(i === 0 ? 'robotaxi' : (i === 6 ? 'emergency' : null));
}

// Camera Mode Switcher
function setCameraMode(mode) {
  cameraMode = mode;
  camButtons.forEach((b) => b.classList.toggle('active', b.dataset.cam === mode));

  const isFollowMode = mode === 'chase' || mode === 'cockpit';
  if (btnNextCar) btnNextCar.style.display = isFollowMode ? 'inline-flex' : 'none';
  if (btnPrevCar) btnPrevCar.style.display = isFollowMode ? 'inline-flex' : 'none';

  if (mode === 'top') {
    camera.position.set(0, 160, 0.1);
    controls.target.set(0, 0, 0);
  } else if (mode === 'cctv') {
    const c = CCTV_POSITIONS[cctvIndex];
    camera.position.copy(c.pos);
    controls.target.copy(c.target);
  }
}

// MiniMap Initialization
const minimap = new MiniMap('minimap-canvas', world, (intersection) => {
  // Jump camera to clicked intersection
  controls.target.set(intersection.x, 1, intersection.z);
  camera.position.set(intersection.x + 35, 32, intersection.z + 35);
  setCameraMode('orbit');
  sound.playClick();
});

camButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.playClick();
    setCameraMode(btn.dataset.cam);
  });
});

if (btnNextCar) {
  btnNextCar.addEventListener('click', () => {
    sound.playClick();
    cycleCar(1);
  });
}
if (btnPrevCar) {
  btnPrevCar.addEventListener('click', () => {
    sound.playClick();
    cycleCar(-1);
  });
}

function cycleCar(delta) {
  followedIndex = (followedIndex + delta + cars.length) % cars.length;
}

// Drive Mode Toggle
function toggleManualDrive() {
  const car = cars[followedIndex];
  if (!car) return;
  const newManual = !car.isManual;
  car.setManualMode(newManual);

  if (btnDriveToggle) {
    btnDriveToggle.classList.toggle('active', newManual);
    btnDriveToggle.textContent = newManual ? 'Exit Drive Mode' : 'Drive Car (WASD)';
  }
  if (manualHelpBadge) {
    manualHelpBadge.style.display = newManual ? 'flex' : 'none';
  }
  if (newManual && cameraMode === 'orbit') {
    setCameraMode('chase');
  }
  sound.playClick();
}

if (btnDriveToggle) {
  btnDriveToggle.addEventListener('click', toggleManualDrive);
}

// Weather / Lighting Presets
function setWeather(preset) {
  currentWeather = preset;
  weatherButtons.forEach((b) => b.classList.toggle('active', b.dataset.weather === preset));

  const cfg = SKY_COLORS[preset] || SKY_COLORS.day;
  scene.background.setHex(cfg.bg);
  scene.fog.color.setHex(cfg.fog);
  scene.fog.density = cfg.density;

  if (preset === 'day') {
    hemiLight.intensity = 0.85;
    sunLight.intensity = 1.55;
    sunLight.color.setHex(0xfff8eb);
  } else if (preset === 'sunset') {
    hemiLight.intensity = 0.55;
    sunLight.intensity = 1.2;
    sunLight.color.setHex(0xf97316);
  } else if (preset === 'night') {
    hemiLight.intensity = 0.22;
    sunLight.intensity = 0.15;
    sunLight.color.setHex(0x38bdf8);
  } else if (preset === 'rain') {
    hemiLight.intensity = 0.45;
    sunLight.intensity = 0.5;
    sunLight.color.setHex(0x94a3b8);
  }

  world.setWeather(preset);
  sound.playClick();
}

weatherButtons.forEach((b) => {
  b.addEventListener('click', () => setWeather(b.dataset.weather));
});

// Simulation Speed Slider
const speedSlider = document.getElementById('sim-speed');
const speedVal = document.getElementById('sim-speed-val');
if (speedSlider) {
  speedSlider.addEventListener('input', (e) => {
    simSpeed = parseFloat(e.target.value);
    if (speedVal) speedVal.textContent = `${simSpeed.toFixed(1)}x`;
  });
}

// Bottom Action Buttons
document.getElementById('btn-add-car')?.addEventListener('click', () => {
  sound.playClick();
  spawnCar();
});
document.getElementById('btn-remove-car')?.addEventListener('click', () => {
  sound.playClick();
  removeCar();
});
document.getElementById('btn-add-ped')?.addEventListener('click', () => {
  sound.playClick();
  pedestrianSystem.spawnPedestrian();
  updateFleetCounter();
});
document.getElementById('btn-remove-ped')?.addEventListener('click', () => {
  sound.playClick();
  pedestrianSystem.removePedestrian();
  updateFleetCounter();
});
document.getElementById('btn-emergency')?.addEventListener('click', spawnEmergency);

// Sensor Buttons
const btnLidar = document.getElementById('btn-lidar');
btnLidar?.addEventListener('click', () => {
  sound.playClick();
  const on = applySensorToggle('lidar');
  btnLidar.classList.toggle('active', on);
});

const btnRadar = document.getElementById('btn-radar');
btnRadar?.addEventListener('click', () => {
  sound.playClick();
  const on = applySensorToggle('radar');
  btnRadar.classList.toggle('active', on);
});

const btnPath = document.getElementById('btn-path');
btnPath?.addEventListener('click', () => {
  sound.playClick();
  const on = applySensorToggle('path');
  btnPath.classList.toggle('active', on);
});

const btnRing = document.getElementById('btn-ring');
btnRing?.addEventListener('click', () => {
  sound.playClick();
  const on = applySensorToggle('ring');
  btnRing.classList.toggle('active', on);
});

// Audio Toggle
const btnAudio = document.getElementById('btn-audio');
btnAudio?.addEventListener('click', () => {
  const active = sound.toggle();
  btnAudio.classList.toggle('active', active);
  btnAudio.textContent = active ? 'Audio: On' : 'Audio: Off';
});

// Pause / Resume
const btnPause = document.getElementById('btn-pause');
btnPause?.addEventListener('click', () => {
  paused = !paused;
  btnPause.textContent = paused ? 'Resume' : 'Pause';
  btnPause.classList.toggle('active', paused);
  sound.playClick();
});

// Keyboard controls
window.addEventListener('keydown', (e) => {
  const car = cars[followedIndex];

  // Manual drive WASD / Arrow keys
  if (car && car.isManual) {
    if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') car.manualInputs.forward = true;
    if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') car.manualInputs.backward = true;
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') car.manualInputs.left = true;
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') car.manualInputs.right = true;
    if (e.key === ' ') {
      e.preventDefault();
      car.manualInputs.handbrake = true;
    }
  }

  // Hotkeys
  if (e.key === 'Tab') {
    e.preventDefault();
    cycleCar(e.shiftKey ? -1 : 1);
  }
  if (e.key === 'c' || e.key === 'C') {
    const modes = ['orbit', 'chase', 'cockpit', 'top', 'cctv'];
    const idx = (modes.indexOf(cameraMode) + 1) % modes.length;
    setCameraMode(modes[idx]);
  }
  if (e.key === 'l' || e.key === 'L') {
    btnLidar?.click();
  }
  if (e.key === 'r' || e.key === 'R') {
    btnRadar?.click();
  }
  if (e.key === 'n' || e.key === 'N') {
    const order = ['day', 'sunset', 'night', 'rain'];
    const nxt = order[(order.indexOf(currentWeather) + 1) % order.length];
    setWeather(nxt);
  }
  if (e.key === 'h' || e.key === 'H') {
    sound.playHorn();
  }
});

window.addEventListener('keyup', (e) => {
  const car = cars[followedIndex];
  if (car && car.isManual) {
    if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') car.manualInputs.forward = false;
    if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') car.manualInputs.backward = false;
    if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') car.manualInputs.left = false;
    if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') car.manualInputs.right = false;
    if (e.key === ' ') car.manualInputs.handbrake = false;
  }
});

// Click Interaction in 3D Scene
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  // 1. Check if clicked a traffic light pole/signal head or car or pedestrian
  const allHits = raycaster.intersectObjects(scene.children, true);
  for (const hit of allHits) {
    let obj = hit.object;
    while (obj && !obj.userData?.isTrafficLight && !obj.userData?.car && !obj.userData?.pedestrian) obj = obj.parent;

    if (obj && obj.userData?.isTrafficLight) {
      const { gx, gz } = obj.userData;
      world.toggleIntersection(gx, gz);
      sound.playClick();
      return;
    }
    if (obj && obj.userData?.car) {
      followedIndex = cars.indexOf(obj.userData.car);
      setCameraMode('chase');
      sound.playClick();
      return;
    }
    if (obj && obj.userData?.pedestrian) {
      const pos = obj.userData.pedestrian.mesh.position;
      controls.target.set(pos.x, 1.2, pos.z);
      camera.position.set(pos.x + 9, 6, pos.z + 9);
      sound.playClick();
      return;
    }
  }
});

// Window Resize Handling
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Main Simulation Loop
const clock = new THREE.Clock();
let uiTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const dt = paused ? 0 : rawDt * simSpeed;

  if (dt > 0) {
    world.update(dt);
    pedestrianSystem.update(dt, cars);
    for (const car of cars) {
      car.update(dt, cars, pedestrianSystem.pedestrians);
    }
  }

  // Active Vehicle Camera Tracking
  const targetCar = cars[followedIndex] || cars[0];
  if (targetCar) {
    const p = targetCar.mesh.position;
    const angle = targetCar.mesh.rotation.y;

    if (cameraMode === 'chase') {
      const desiredCamPos = new THREE.Vector3(
        p.x - Math.sin(angle) * 12.0,
        p.y + 6.5,
        p.z - Math.cos(angle) * 12.0
      );
      camera.position.lerp(desiredCamPos, Math.min(1, rawDt * 5.0));
      controls.target.lerp(new THREE.Vector3(p.x, p.y + 1.4, p.z), Math.min(1, rawDt * 6.5));
    } else if (cameraMode === 'cockpit') {
      // First-person hood/driver POV
      const hoodPos = new THREE.Vector3(
        p.x + Math.sin(angle) * 1.2,
        p.y + 1.6,
        p.z + Math.cos(angle) * 1.2
      );
      const lookPos = new THREE.Vector3(
        p.x + Math.sin(angle) * 24.0,
        p.y + 1.2,
        p.z + Math.cos(angle) * 24.0
      );
      camera.position.lerp(hoodPos, Math.min(1, rawDt * 14.0));
      controls.target.lerp(lookPos, Math.min(1, rawDt * 14.0));
    }

    // Engine Audio Pitch
    const speedRatio = Math.abs(targetCar.speed) / (targetCar.maxSpeed || 1);
    sound.updateMotorPitch(speedRatio);
  }

  controls.update();
  renderer.render(scene, camera);

  // Update MiniMap
  minimap.update(cars, followedIndex);

  // Periodically Update HUD & Telemetry Data
  uiTimer += rawDt;
  if (uiTimer > 0.12) {
    uiTimer = 0;
    updateTelemetry(targetCar);
  }
}

function updateTelemetry(targetCar) {
  if (!targetCar) return;

  const totalSpeed = cars.reduce((sum, c) => sum + Math.abs(c.speed), 0);
  const avgKmh = Math.round((totalSpeed / cars.length) * 3.6);
  const brakingCount = cars.filter((c) => c.isBraking || Math.abs(c.speed) < 0.8).length;
  const totalDist = Math.round(cars.reduce((sum, c) => sum + c.distanceTraveled, 0));

  if (statSpeed) statSpeed.textContent = `${avgKmh} km/h`;
  if (statBraking) statBraking.textContent = String(brakingCount);
  if (statDistance) statDistance.textContent = `${totalDist} m`;
  if (statPedestrians) statPedestrians.textContent = String(pedestrianSystem.pedestrians.length);

  // Followed Vehicle Inspector
  const carKmh = Math.round(Math.abs(targetCar.speed) * 3.6);
  const carMph = Math.round(carKmh * 0.621371);

  if (telemSpeed) telemSpeed.textContent = String(carKmh);
  if (telemMph) telemMph.textContent = `${carMph} mph`;

  if (telemThrottle) {
    telemThrottle.style.width = `${Math.round(targetCar.throttle * 100)}%`;
  }
  if (telemBrake) {
    telemBrake.style.width = `${Math.round(targetCar.brake * 100)}%`;
  }
  if (telemSteer) {
    const deg = Math.round((targetCar.steeringAngle * 180) / Math.PI);
    telemSteer.textContent = `${deg > 0 ? '+' : ''}${deg}°`;
  }
  if (telemState) {
    telemState.textContent = targetCar.aiState;
    telemState.className = `telem-state-badge state-${targetCar.aiState.toLowerCase().replace(/[^a-z]/g, '-')}`;
  }
  if (telemObstacle) {
    telemObstacle.textContent = targetCar.nearestObstacleDist < 50
      ? `${targetCar.nearestObstacleDist.toFixed(1)} m`
      : 'Clear (No Obstacle)';
  }
  if (telemCarTitle) {
    const typeLabel = targetCar.isEmergency
      ? 'Emergency Responder'
      : (targetCar.modelType === 'robotaxi' ? 'Cyber Robotaxi' : (targetCar.modelType === 'shuttle' ? 'Autonomous Pod' : 'Sedan AI'));
    telemCarTitle.textContent = `#${targetCar.id} ${typeLabel}`;
  }
  if (telemBadge) {
    telemBadge.textContent = targetCar.isManual ? 'MANUAL' : 'AUTONOMOUS';
    telemBadge.className = `badge-pill ${targetCar.isManual ? 'pill-manual' : 'pill-auto'}`;
  }
}

// Start Main Animation Loop
animate();
