import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CityWorld, gridCoord, GRID_COUNT } from './world.js';
import { AutonomousCar } from './cars.js';
import { PedestrianSystem } from './pedestrians.js';
import { MiniMap } from './minimap.js';
import { sound } from './audio.js';
import { TrafficDensityEngine, AVENUE_NAMES, STREET_NAMES, getGPSCoordinates, getStreetLocation } from './traffic.js';
import { IncidentManager } from './incidents.js';
import { ReplayBuffer, exportDashcamPNG } from './replay.js';

const container = document.getElementById('canvas-container');

// Detect software WebGL rasterizers so shadows/AA degrade gracefully without altering scene content
function detectSoftwareGl() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const unmasked = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|software|mesa offscreen/i.test(unmasked);
  } catch {
    return false;
  }
}

const isSoftwareGl = detectSoftwareGl();

// Renderer setup with ACESFilmicToneMapping for rich visual fidelity
const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

// Scene & Sky Setup
const scene = new THREE.Scene();

// Procedural studio/city reflections for metallic vehicles, glass, and wet asphalt
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
roomEnv.dispose();
pmremGenerator.dispose();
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
const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
const world = new CityWorld(scene, maxAnisotropy);
const pedestrianSystem = new PedestrianSystem(scene, world);
const trafficEngine = new TrafficDensityEngine(world);
const replayBuffer = new ReplayBuffer(15, 0.2);

const incidentsFeed = document.getElementById('incidents-feed');
const hazardCountBadge = document.getElementById('hazard-count-badge');

function renderIncidentFeed(events) {
  if (!incidentsFeed) return;
  incidentsFeed.replaceChildren();
  if (!events || events.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'incident-empty';
    empty.textContent = 'No active incidents.';
    incidentsFeed.appendChild(empty);
    return;
  }
  for (const ev of events) {
    const row = document.createElement('div');
    row.className = 'incident-item';
    const timeEl = document.createElement('span');
    timeEl.className = 'incident-time';
    timeEl.textContent = ev.time;
    const msgEl = document.createElement('span');
    if (ev.severity === 'alert') msgEl.className = 'incident-alert';
    else if (ev.severity === 'warn') msgEl.className = 'incident-warn';
    else if (ev.severity === 'clear') msgEl.className = 'incident-clear';
    msgEl.textContent = ev.message;
    row.append(timeEl, msgEl);
    incidentsFeed.appendChild(row);
  }
}

function updateHazardBadge() {
  if (!hazardCountBadge) return;
  const count = incidentManager.hazards.length + pedestrianSystem.getJaywalkers().length;
  hazardCountBadge.textContent = String(count);
}

let lastStampedIncidentRef = null;
const incidentManager = new IncidentManager(scene, world, (events) => {
  renderIncidentFeed(events);
  updateHazardBadge();
  const newest = events?.[0];
  if (newest && newest !== lastStampedIncidentRef && (newest.severity === 'warn' || newest.severity === 'alert')) {
    lastStampedIncidentRef = newest;
    replayBuffer.markIncident(newest.message, newest.severity);
  }
});

// Autonomous Fleet
const cars = [];
let nextCarId = 1;
let followedIndex = 0;
let cameraMode = 'orbit'; // 'orbit' | 'chase' | 'cockpit' | 'dashcam' | 'top' | 'cctv'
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

// Dashcam OSD Elements
const dashcamOsd = document.getElementById('dashcam-osd');
const dashcamRecDot = document.getElementById('dashcam-rec-dot');
const dashcamRecText = document.getElementById('dashcam-rec-text');
const dashcamTimer = document.getElementById('dashcam-timer');
const dashcamTimestamp = document.getElementById('dashcam-timestamp');
const dashcamGps = document.getElementById('dashcam-gps');
const dashcamStreet = document.getElementById('dashcam-street');
const dashcamGforce = document.getElementById('dashcam-gforce');
const dashcamSpeed = document.getElementById('dashcam-speed');
const dashcamMph = document.getElementById('dashcam-mph');
const dashcamVehTag = document.getElementById('dashcam-veh-tag');

// Cockpit Interior & AR Windshield OSD Elements
const cockpitOsd = document.getElementById('cockpit-osd');
const cockpitArSpeedVal = document.getElementById('cockpit-ar-speed-val');
const cockpitArMode = document.getElementById('cockpit-ar-mode');
const cockpitArDist = document.getElementById('cockpit-ar-dist');
const cockpitGear = document.getElementById('cockpit-gear');
const cockpitStateText = document.getElementById('cockpit-state-text');
const cockpitSteerVal = document.getElementById('cockpit-steer-val');
const cockpitYokeSvg = document.getElementById('cockpit-yoke-svg');

// Traffic Operations Heatmap Analytics Elements
const heatmapPanel = document.getElementById('heatmap-panel');
const heatmapCongestionVal = document.getElementById('heatmap-congestion-val');
const heatmapBarFill = document.getElementById('heatmap-bar-fill');
const heatmapCorridors = document.getElementById('heatmap-corridors');
const heatmapBusiestName = document.getElementById('heatmap-busiest-name');
const heatmapBusiestCount = document.getElementById('heatmap-busiest-count');

// Heatmap Toggle Buttons
const btnToggleHeatmap = document.getElementById('btn-toggle-heatmap');
const btnBarHeatmap = document.getElementById('btn-bar-heatmap');

// Zen Mode, Collapsible Panels, Incidents & Replay DOM Elements
const btnZenMode = document.getElementById('btn-zen-mode');
const btnZenExit = document.getElementById('btn-zen-exit');
const toastBanner = document.getElementById('toast-banner');
const placementBanner = document.getElementById('placement-banner');
const placementBannerText = document.getElementById('placement-banner-text');
const btnPlacementDone = document.getElementById('btn-placement-done');
const hazardToolButtons = document.querySelectorAll('[data-hazard-tool]');
const scenarioButtons = document.querySelectorAll('[data-scenario]');

const replayBar = document.getElementById('replay-bar');
const replayBadge = document.getElementById('replay-badge');
const btnReplayIncident = document.getElementById('btn-replay-incident');
const btnReplayPlay = document.getElementById('btn-replay-play');
const replayMarkers = document.getElementById('replay-markers');
const replayScrubber = document.getElementById('replay-scrubber');
const btnReplayRate = document.getElementById('btn-replay-rate');
const replayTime = document.getElementById('replay-time');
const btnReplayExit = document.getElementById('btn-replay-exit');
const btnReplayExport = document.getElementById('btn-replay-export');
const btnReplayToggle = document.getElementById('btn-replay-toggle');
const btnSnapshot = document.getElementById('btn-snapshot');

let toastTimer = null;
function showToast(msg) {
  if (!toastBanner) return;
  toastBanner.textContent = msg;
  toastBanner.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastBanner.style.display = 'none';
  }, 2200);
}

// Collapsible Panel Logic (persisted in localStorage)
const COLLAPSE_KEY = 'autonomous-city-collapsed';
let collapsedPanels = {};
try {
  collapsedPanels = JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}') || {};
} catch {
  collapsedPanels = {};
}

function applyPanelCollapse(panelId, isCollapsed) {
  const panel = document.querySelector(`.collapsible-panel[data-panel="${panelId}"]`);
  const btn = document.querySelector(`.panel-collapse-btn[data-collapse="${panelId}"]`);
  if (panel) panel.classList.toggle('collapsed', isCollapsed);
  if (btn) btn.textContent = isCollapsed ? '+' : '−';
}

Object.entries(collapsedPanels).forEach(([id, state]) => applyPanelCollapse(id, Boolean(state)));
document.querySelectorAll('.panel-collapse-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.collapse;
    const next = !collapsedPanels[id];
    collapsedPanels[id] = next;
    applyPanelCollapse(id, next);
    try {
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsedPanels));
    } catch {}
    sound.playClick();
  });
});

// Zen Mode Toggle
function setZenMode(enabled) {
  document.body.classList.toggle('zen-mode', enabled);
  if (btnZenExit) btnZenExit.style.display = enabled ? 'inline-flex' : 'none';
  if (enabled && incidentManager.placementMode) {
    setHazardTool(null);
  }
}

btnZenMode?.addEventListener('click', () => {
  sound.playClick();
  setZenMode(true);
});
btnZenExit?.addEventListener('click', () => {
  sound.playClick();
  setZenMode(false);
});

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
  car.setWeatherMode(currentWeather);
  car.onHazardEvent = (msg, kind) => {
    incidentManager.logEvent(msg, kind === 'jaywalk' ? 'alert' : 'warn');
    if (kind === 'jaywalk') sound.playHorn();
  };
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

  const isFollowMode = mode === 'chase' || mode === 'cockpit' || mode === 'dashcam';
  if (btnNextCar) btnNextCar.style.display = isFollowMode ? 'inline-flex' : 'none';
  if (btnPrevCar) btnPrevCar.style.display = isFollowMode ? 'inline-flex' : 'none';

  if (dashcamOsd) {
    dashcamOsd.style.display = mode === 'dashcam' ? 'flex' : 'none';
  }
  if (cockpitOsd) {
    cockpitOsd.style.display = mode === 'cockpit' ? 'flex' : 'none';
  }
  if (replayBar && !replayBuffer.active) {
    replayBar.style.display = mode === 'dashcam' ? 'flex' : 'none';
  }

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
  pedestrianSystem.setRainMode(preset === 'rain');
  cars.forEach((c) => c.setWeatherMode(preset));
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

// Heatmap Toggle Logic
function toggleHeatmapHandler() {
  sound.playClick();
  const on = minimap.toggleHeatmap();
  world.setHeatmapVisible(on);
  if (on) world.updateHeatmap(trafficEngine);
  if (heatmapPanel) heatmapPanel.style.display = on ? 'block' : 'none';
  btnToggleHeatmap?.classList.toggle('active', on);
  btnBarHeatmap?.classList.toggle('active', on);
}
btnToggleHeatmap?.addEventListener('click', toggleHeatmapHandler);
btnBarHeatmap?.addEventListener('click', toggleHeatmapHandler);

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

// Hazard Placement Tool Controls
function setHazardTool(tool) {
  const active = tool === null
    ? (incidentManager.placementMode = null)
    : incidentManager.setPlacementMode(tool);
  if (tool === null && incidentManager.ghostMesh) {
    incidentManager.ghostMesh.visible = false;
  }
  hazardToolButtons.forEach((b) => b.classList.toggle('active', b.dataset.hazardTool === active));
  if (placementBanner) {
    if (active) {
      placementBanner.style.display = 'flex';
      if (placementBannerText) {
        placementBannerText.textContent = active === 'remove'
          ? 'Click any road hazard to remove it'
          : `Click any road lane to place ${active}`;
      }
    } else {
      placementBanner.style.display = 'none';
    }
  }
  renderer.domElement.style.cursor = active ? 'crosshair' : '';
}

hazardToolButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.playClick();
    setHazardTool(btn.dataset.hazardTool);
  });
});

btnPlacementDone?.addEventListener('click', () => {
  sound.playClick();
  setHazardTool(null);
});

// Interactive AV Scenario Presets
function applyScenario(id) {
  sound.playClick();
  if (id === 'clear') {
    incidentManager.clearAll();
    pedestrianSystem.clearJaywalkers();
    updateHazardBadge();
    showToast('All roadblocks and jaywalkers cleared');
    return;
  }

  incidentManager.clearAll();
  pedestrianSystem.clearJaywalkers();
  if (id === 'workzone') {
    setWeather('day');
    incidentManager.placeHazard('barrier', gridCoord(1) + 12, gridCoord(2) + 2.5);
    incidentManager.placeHazard('cone', gridCoord(2) + 2.5, gridCoord(1) + 10);
    incidentManager.placeHazard('barrier', gridCoord(3) - 10, gridCoord(2) - 2.5);
    incidentManager.logEvent('Scenario active: Work Zone Detours', 'warn');
    showToast('Scenario: Work Zone (3 roadblocks)');
  } else if (id === 'storm') {
    setWeather('rain');
    incidentManager.placeHazard('stalled', gridCoord(2) + 11, gridCoord(2) + 2.5);
    incidentManager.placeHazard('barrier', gridCoord(1) + 2.5, gridCoord(2) - 11);
    spawnCar('emergency');
    if (!world.heatmapVisible) toggleHeatmapHandler();
    incidentManager.logEvent('Scenario active: Emergency Storm', 'warn');
    showToast('Scenario: Emergency Storm');
  } else if (id === 'rush') {
    setWeather('night');
    while (cars.length < 32) spawnCar();
    incidentManager.placeHazard('stalled', gridCoord(2) + 2.5, gridCoord(2) + 11);
    incidentManager.placeHazard('cone', gridCoord(3) + 10, gridCoord(1) + 2.5);
    if (!world.heatmapVisible) toggleHeatmapHandler();
    incidentManager.logEvent('Scenario active: Night Rush Hour', 'warn');
    showToast('Scenario: Night Rush Hour');
  } else if (id === 'jaywalk') {
    const launched = pedestrianSystem.triggerJaywalkSurge(5, (ped) => {
      incidentManager.logEvent(`${ped.name} cleared roadway`, 'clear');
      updateHazardBadge();
    });
    spawnCar('emergency');
    if (!world.heatmapVisible) toggleHeatmapHandler();
    incidentManager.logEvent(`ALERT: ${launched.length} jaywalkers darting across avenues!`, 'alert');
    sound.playHorn();
    showToast('Emergency Alert: Jaywalking surge active!');
  }
  updateHazardBadge();
}

scenarioButtons.forEach((btn) => {
  btn.addEventListener('click', () => applyScenario(btn.dataset.scenario));
});

// Dashcam Snapshot Export & 15-Second Replay Buffer Controls
function triggerSnapshot() {
  const targetCar = cars[followedIndex] || cars[0];
  exportDashcamPNG(renderer, scene, camera, targetCar, clock.getElapsedTime(), replayBuffer.active);
  sound.playClick();
  showToast('Dashcam PNG snapshot exported');
}

btnSnapshot?.addEventListener('click', triggerSnapshot);
btnReplayExport?.addEventListener('click', triggerSnapshot);

const REPLAY_RATES = [0.25, 0.5, 1.0, 2.0];
let lastMarkerSignature = '';

function enterReplayAt(startIndex = null, toastMsg = 'Dashcam replay active') {
  if (!replayBuffer.enter(startIndex)) {
    showToast('Buffering replay frames… wait 1s');
    if (replayBar) replayBar.style.display = 'flex';
    return false;
  }
  if (replayBar) replayBar.style.display = 'flex';
  btnReplayToggle?.classList.add('active');
  syncReplayUI();
  if (toastMsg) showToast(toastMsg);
  return true;
}

function exitReplay() {
  replayBuffer.exit();
  btnReplayToggle?.classList.remove('active');
  if (replayBar && cameraMode !== 'dashcam') replayBar.style.display = 'none';
  syncReplayUI();
  showToast('Returned to live simulation');
}

function syncReplayUI() {
  if (!replayBar) return;
  const maxIdx = Math.max(0, replayBuffer.frames.length - 1);
  if (replayScrubber) {
    replayScrubber.max = String(maxIdx);
    replayScrubber.value = String(replayBuffer.active ? replayBuffer.cursor : maxIdx);
  }
  if (replayBadge) {
    const bufSec = Math.round(replayBuffer.getBufferedSeconds());
    replayBadge.textContent = replayBuffer.active ? 'REPLAY' : `BUF ${bufSec}s`;
    replayBadge.classList.toggle('is-replay', replayBuffer.active);
  }
  if (btnReplayPlay) {
    btnReplayPlay.textContent = replayBuffer.playing ? 'Pause' : 'Play';
  }
  if (btnReplayRate) {
    btnReplayRate.textContent = `${replayBuffer.playbackRate}x`;
  }
  if (replayTime) {
    replayTime.textContent = replayBuffer.active
      ? `${replayBuffer.getOffsetSeconds().toFixed(1)}s`
      : 'LIVE';
  }

  const markers = replayBuffer.getIncidentMarkers();
  if (btnReplayIncident) {
    btnReplayIncident.disabled = markers.length === 0;
  }
  if (replayMarkers) {
    const sig = `${maxIdx}:${markers.map((m) => `${m.index}:${m.kind}`).join(',')}`;
    if (sig !== lastMarkerSignature) {
      lastMarkerSignature = sig;
      replayMarkers.replaceChildren();
      const denom = Math.max(1, maxIdx);
      const leadFrames = Math.round(1.4 / replayBuffer.sampleInterval);
      for (const m of markers) {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `replay-marker ${m.kind === 'alert' ? 'is-alert' : 'is-warn'}`;
        dot.style.left = `${(m.index / denom) * 100}%`;
        dot.title = `${m.label} (click to replay)`;
        dot.setAttribute('aria-label', `Jump to incident: ${m.label}`);
        dot.addEventListener('click', (ev) => {
          ev.stopPropagation();
          sound.playClick();
          enterReplayAt(Math.max(0, m.index - leadFrames), `Incident: ${m.label}`);
        });
        replayMarkers.appendChild(dot);
      }
    }
  }
}

btnReplayToggle?.addEventListener('click', () => {
  sound.playClick();
  if (replayBar && replayBar.style.display === 'flex' && !replayBuffer.active) {
    replayBar.style.display = 'none';
    btnReplayToggle.classList.remove('active');
    return;
  }
  if (replayBuffer.active) {
    exitReplay();
    return;
  }
  enterReplayAt(null, 'Dashcam replay active — ←/→ step frames');
});

btnReplayIncident?.addEventListener('click', () => {
  sound.playClick();
  if (replayBuffer.frames.length < 2) {
    showToast('Buffering replay frames… wait 1s');
    return;
  }
  if (!replayBuffer.active) {
    replayBuffer.active = true;
    replayBuffer.cursor = replayBuffer.frames.length - 1;
  }
  const hit = replayBuffer.jumpToPrevIncident();
  if (!hit) {
    showToast('No incident markers in buffer yet');
    return;
  }
  if (replayBar) replayBar.style.display = 'flex';
  btnReplayToggle?.classList.add('active');
  syncReplayUI();
  showToast(`Replaying: ${hit.label}`);
});

btnReplayPlay?.addEventListener('click', () => {
  sound.playClick();
  if (!replayBuffer.active) {
    enterReplayAt();
  } else {
    replayBuffer.playing = !replayBuffer.playing;
    syncReplayUI();
  }
});

btnReplayRate?.addEventListener('click', () => {
  sound.playClick();
  const idx = REPLAY_RATES.indexOf(replayBuffer.playbackRate);
  const next = REPLAY_RATES[(idx + 1) % REPLAY_RATES.length];
  replayBuffer.setPlaybackRate(next);
  syncReplayUI();
  showToast(`Replay speed: ${next}x`);
});

btnReplayExit?.addEventListener('click', () => {
  sound.playClick();
  exitReplay();
});

replayScrubber?.addEventListener('input', (e) => {
  const idx = parseFloat(e.target.value);
  if (!replayBuffer.active && replayBuffer.frames.length >= 2) {
    replayBuffer.active = true;
    btnReplayToggle?.classList.add('active');
  }
  replayBuffer.playing = false;
  replayBuffer.setCursor(idx);
  const baseIdx = Math.floor(replayBuffer.cursor);
  const nextIdx = Math.min(replayBuffer.frames.length - 1, baseIdx + 1);
  const alpha = Math.max(0, Math.min(1, replayBuffer.cursor - baseIdx));
  replayBuffer.applyInterpolated(
    replayBuffer.frames[baseIdx],
    replayBuffer.frames[nextIdx],
    alpha,
    cars,
    pedestrianSystem.pedestrians,
    world
  );
  syncReplayUI();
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
    const modes = ['orbit', 'chase', 'cockpit', 'dashcam', 'top', 'cctv'];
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
  if (e.key === 'z' || e.key === 'Z') {
    setZenMode(!document.body.classList.contains('zen-mode'));
  }
  if (e.key === 'p' || e.key === 'P') {
    if (replayBuffer.active) {
      exitReplay();
    } else if (replayBuffer.getIncidentMarkers().length > 0 && replayBuffer.frames.length >= 2) {
      replayBuffer.active = true;
      replayBuffer.cursor = replayBuffer.frames.length - 1;
      const hit = replayBuffer.jumpToPrevIncident();
      if (replayBar) replayBar.style.display = 'flex';
      btnReplayToggle?.classList.add('active');
      syncReplayUI();
      showToast(hit ? `Replaying: ${hit.label}` : 'Dashcam replay active');
    } else {
      enterReplayAt(null, 'Dashcam replay active — ←/→ step frames');
    }
  }
  if (replayBuffer.active && !(car && car.isManual)) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      replayBuffer.stepFrame(-1);
      syncReplayUI();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      replayBuffer.stepFrame(1);
      syncReplayUI();
    }
  }
  if (e.key === 'Escape' && incidentManager.placementMode) {
    setHazardTool(null);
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

// Click & Hover Interaction in 3D Scene (including road hazard placement/removal)
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _planeHit = new THREE.Vector3();

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!incidentManager.placementMode || incidentManager.placementMode === 'remove') return;
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  if (raycaster.ray.intersectPlane(groundPlane, _planeHit)) {
    incidentManager.updateGhost(_planeHit.x, _planeHit.z);
  }
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  // Road Hazard Placement Mode
  if (incidentManager.placementMode) {
    if (incidentManager.placementMode === 'remove') {
      const hits = raycaster.intersectObjects(scene.children, true);
      for (const hit of hits) {
        let obj = hit.object;
        while (obj && !obj.userData?.isHazard) obj = obj.parent;
        if (obj && obj.userData?.isHazard) {
          incidentManager.removeHazard(obj.userData.hazardId);
          if (hazardCountBadge) hazardCountBadge.textContent = String(incidentManager.hazards.length);
          sound.playClick();
          return;
        }
      }
      return;
    }

    if (raycaster.ray.intersectPlane(groundPlane, _planeHit)) {
      if (incidentManager.placementMode === 'jaywalk') {
        const snap = incidentManager.snapToRoad(_planeHit.x, _planeHit.z);
        if (snap) {
          const ped = pedestrianSystem.triggerJaywalker(snap.x, snap.z, snap.axis, (p) => {
            incidentManager.logEvent(`${p.name} cleared roadway`, 'clear');
            updateHazardBadge();
          });
          const loc = getStreetLocation(snap.x, snap.z);
          incidentManager.logEvent(`Jaywalker incident at ${loc}`, 'alert');
          updateHazardBadge();
          updateFleetCounter();
          sound.playHorn();
          showToast(`Jaywalker (${ped.name}) darting across road!`);
        } else {
          showToast('Click directly on a road segment');
        }
        return;
      }

      const placed = incidentManager.placeHazard(incidentManager.placementMode, _planeHit.x, _planeHit.z);
      if (placed) {
        updateHazardBadge();
        sound.playClick();
        showToast(`Placed ${placed.type} on road`);
      } else {
        showToast('Click directly on an open road lane');
      }
      return;
    }
  }

  // 1. Check if clicked a traffic light pole/signal head, hazard, car, or pedestrian
  const allHits = raycaster.intersectObjects(scene.children, true);
  for (const hit of allHits) {
    let obj = hit.object;
    while (obj && !obj.userData?.isTrafficLight && !obj.userData?.isHazard && !obj.userData?.car && !obj.userData?.pedestrian) obj = obj.parent;

    if (obj && obj.userData?.isHazard) {
      const h = incidentManager.hazards.find((item) => item.id === obj.userData.hazardId);
      if (h) {
        controls.target.set(h.x, 1, h.z);
        showToast(`${h.type} at ${h.street} — use Remove tool to clear`);
        sound.playClick();
      }
      return;
    }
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
const _camGoal = new THREE.Vector3();
const _camLook = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const dt = paused ? 0 : rawDt * simSpeed;

  if (replayBuffer.active) {
    replayBuffer.step(rawDt, cars, pedestrianSystem.pedestrians, world);
  } else if (dt > 0) {
    world.update(dt);
    incidentManager.update(dt);
    pedestrianSystem.update(dt, cars);
    trafficEngine.update(cars);
    world.updateHeatmap(trafficEngine);
    for (const car of cars) {
      car.update(dt, cars, pedestrianSystem.pedestrians, incidentManager.hazards);
    }
    replayBuffer.record(dt, cars, pedestrianSystem.pedestrians, world, currentWeather, followedIndex);
  }

  // Active Vehicle Camera Tracking
  const targetCar = cars[followedIndex] || cars[0];
  if (targetCar) {
    const p = targetCar.mesh.position;
    const angle = targetCar.mesh.rotation.y;
    const fwdX = Math.sin(angle);
    const fwdZ = Math.cos(angle);

    if (cameraMode === 'chase') {
      _camGoal.set(p.x - fwdX * 12.0, p.y + 6.5, p.z - fwdZ * 12.0);
      _camLook.set(p.x, p.y + 1.4, p.z);
      camera.position.lerp(_camGoal, Math.min(1, rawDt * 5.0));
      controls.target.lerp(_camLook, Math.min(1, rawDt * 6.5));
    } else if (cameraMode === 'cockpit') {
      // First-person hood/driver POV
      _camGoal.set(p.x + fwdX * 1.2, p.y + 1.6, p.z + fwdZ * 1.2);
      _camLook.set(p.x + fwdX * 24.0, p.y + 1.2, p.z + fwdZ * 24.0);
      camera.position.lerp(_camGoal, Math.min(1, rawDt * 14.0));
      controls.target.lerp(_camLook, Math.min(1, rawDt * 14.0));
    } else if (cameraMode === 'dashcam') {
      // Forward-Facing Dashboard Camera View (windshield interior mount looking ahead)
      _camGoal.set(p.x + fwdX * 0.85, p.y + 1.52, p.z + fwdZ * 0.85);
      _camLook.set(p.x + fwdX * 35.0, p.y + 1.35, p.z + fwdZ * 35.0);
      camera.position.lerp(_camGoal, Math.min(1, rawDt * 16.0));
      controls.target.lerp(_camLook, Math.min(1, rawDt * 16.0));
    }

    // Engine Audio Pitch
    const speedRatio = Math.abs(targetCar.speed) / (targetCar.maxSpeed || 1);
    sound.updateMotorPitch(speedRatio);
  }

  controls.update();
  renderer.render(scene, camera);

  // Update MiniMap with traffic density heatmap, active hazards & jaywalkers
  const activeJaywalkers = pedestrianSystem.getJaywalkers();
  minimap.update(cars, followedIndex, trafficEngine, incidentManager.hazards, activeJaywalkers);

  // Periodically Update HUD & Telemetry Data
  uiTimer += rawDt;
  if (uiTimer > 0.12) {
    uiTimer = 0;
    updateTelemetry(targetCar);
    updateHazardBadge();
    if (replayBar && replayBar.style.display === 'flex') {
      syncReplayUI();
    }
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

  // Forward-Facing Dashboard Camera OSD Overlay Telemetry
  if (cameraMode === 'dashcam' && dashcamOsd) {
    const now = new Date();
    const dateStr = now.toISOString().replace('T', ' ').slice(0, 19);
    const msStr = String(now.getMilliseconds()).padStart(3, '0');
    if (dashcamTimestamp) dashcamTimestamp.textContent = `${dateStr}.${msStr}`;

    const isReplay = replayBuffer.active;
    if (dashcamRecDot) dashcamRecDot.classList.toggle('is-replay', isReplay);
    if (dashcamRecText) {
      dashcamRecText.classList.toggle('is-replay', isReplay);
      dashcamRecText.textContent = isReplay ? 'REPLAY' : 'REC';
    }
    if (isReplay) {
      if (dashcamTimer) {
        dashcamTimer.textContent = `${replayBuffer.getOffsetSeconds().toFixed(1)}s · ${replayBuffer.playbackRate}x`;
      }
    } else {
      const simSec = Math.floor(clock.getElapsedTime());
      const hh = String(Math.floor(simSec / 3600)).padStart(2, '0');
      const mm = String(Math.floor((simSec % 3600) / 60)).padStart(2, '0');
      const ss = String(simSec % 60).padStart(2, '0');
      if (dashcamTimer) dashcamTimer.textContent = `${hh}:${mm}:${ss}`;
    }

    const gps = getGPSCoordinates(targetCar.mesh.position.x, targetCar.mesh.position.z);
    if (dashcamGps) dashcamGps.textContent = `LAT: ${gps.latStr} · LON: ${gps.lonStr} · ALT: ${gps.alt}m`;

    const street = getStreetLocation(targetCar.mesh.position.x, targetCar.mesh.position.z);
    if (dashcamStreet) dashcamStreet.textContent = street.toUpperCase();

    // Accelerometer & Compass Heading
    const deg = Math.round(((targetCar.mesh.rotation.y * 180) / Math.PI + 360) % 360);
    const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const card = cardinals[Math.floor(((deg + 22.5) % 360) / 45)];
    const gx = (targetCar.steeringAngle * (targetCar.speed / 8.0)).toFixed(2);
    const gz = ((targetCar.throttle - targetCar.brake) * 0.45).toFixed(2);
    if (dashcamGforce) dashcamGforce.textContent = `G-FORCE: ${gx >= 0 ? '+' : ''}${gx}X  ${gz >= 0 ? '+' : ''}${gz}Z · HDG: ${String(deg).padStart(3, '0')}° [${card}]`;

    if (dashcamSpeed) dashcamSpeed.textContent = String(carKmh);
    if (dashcamMph) dashcamMph.textContent = `${carMph} MPH`;
    if (dashcamVehTag) dashcamVehTag.textContent = `UNIT #${String(targetCar.id).padStart(2, '0')} [${targetCar.modelType.toUpperCase()}-AV]`;
  }

  // Driver Cockpit Steering Yoke & AR Windshield Telemetry
  if (cameraMode === 'cockpit' && cockpitOsd) {
    const steerDeg = Math.round((targetCar.steeringAngle * 180) / Math.PI);
    if (cockpitArSpeedVal) cockpitArSpeedVal.textContent = String(carKmh);
    if (cockpitArMode) cockpitArMode.textContent = targetCar.isManual ? 'MANUAL DRIVE' : 'AP ENGAGED';
    if (cockpitArDist) {
      cockpitArDist.textContent = targetCar.nearestObstacleDist < 50
        ? `LEAD ${targetCar.nearestObstacleDist.toFixed(1)}M`
        : 'LANE CLEAR';
    }
    if (cockpitGear) {
      cockpitGear.textContent = targetCar.speed < -0.2 ? 'R' : (Math.abs(targetCar.speed) < 0.2 ? 'P' : 'D');
    }
    if (cockpitStateText) cockpitStateText.textContent = targetCar.aiState;
    if (cockpitSteerVal) cockpitSteerVal.textContent = `${steerDeg > 0 ? '+' : ''}${steerDeg}°`;
    if (cockpitYokeSvg) {
      const yokeRot = THREE.MathUtils.clamp(-steerDeg * 1.4, -48, 48);
      cockpitYokeSvg.style.transform = `rotate(${yokeRot.toFixed(1)}deg)`;
    }
  }

  // Live Traffic Operations Analytics Panel (Heatmap Mode)
  if (world.heatmapVisible && heatmapPanel) {
    const pct = trafficEngine.overallCongestion || 0;
    if (heatmapCongestionVal) heatmapCongestionVal.textContent = `${pct}%`;
    if (heatmapBarFill) heatmapBarFill.style.width = `${pct}%`;

    if (heatmapCorridors) {
      const ranked = [];
      for (let i = 0; i < GRID_COUNT; i++) {
        ranked.push({ label: STREET_NAMES[i] || `Street ${i + 1}`, count: trafficEngine.corridorStats.horizontal[i] || 0 });
        ranked.push({ label: AVENUE_NAMES[i] || `Avenue ${i + 1}`, count: trafficEngine.corridorStats.vertical[i] || 0 });
      }
      ranked.sort((a, b) => b.count - a.count);
      const top3 = ranked.slice(0, 3);
      const maxCount = Math.max(1, top3[0]?.count || 1);

      heatmapCorridors.replaceChildren();
      for (const item of top3) {
        const row = document.createElement('div');
        row.className = 'heatmap-corridor-row';

        const meta = document.createElement('div');
        meta.className = 'heatmap-corridor-meta';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = item.label.replace(/\s*\([^)]*\)/, '');
        const countSpan = document.createElement('span');
        countSpan.textContent = `${item.count} cars`;
        meta.append(nameSpan, countSpan);

        const track = document.createElement('div');
        track.className = 'heatmap-corridor-track';
        const fill = document.createElement('div');
        fill.className = 'heatmap-corridor-fill';
        fill.style.width = `${Math.round((item.count / maxCount) * 100)}%`;
        fill.style.background = item.count > 4 ? '#ef4444' : (item.count > 2 ? '#f59e0b' : '#22c55e');
        track.appendChild(fill);

        row.append(meta, track);
        heatmapCorridors.appendChild(row);
      }
    }

    if (heatmapBusiestName && trafficEngine.busiestIntersection) {
      heatmapBusiestName.textContent = trafficEngine.busiestIntersection.name;
    }
    if (heatmapBusiestCount && trafficEngine.busiestIntersection) {
      const bi = trafficEngine.busiestIntersection;
      heatmapBusiestCount.textContent = `${bi.count} vehicles (${bi.queued || 0} queued)`;
    }
  }
}

// Start Main Animation Loop
animate();
