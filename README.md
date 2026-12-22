# Autonomous City 3D — Autonomous Self-Driving World

An interactive 3D procedural smart city simulation built with **Three.js** and **Vite**. The simulation features autonomous vehicle fleets, multi-perspective camera systems, real-time LiDAR and radar perception telemetry, crosswalk-obedient pedestrian agents, dynamic 3-phase traffic signals, customizable HUD color themes, and manual driving mode with Autonomous Emergency Braking (AEB).

---

## World Simulation in Every Mode

### 1. Bright Day Mode
![Autonomous City — Bright Day Mode](public/images/city_day_mode.jpg)

* **Lighting & Atmosphere**: High-altitude directional sunlight (`0xfff8eb` at 1.55 intensity) with soft hemisphere sky ambient fill and procedural skybox.
* **City Environment**: Crisp visibility over the 5×5 procedural road grid, showing continuous double yellow center lines, white dashed lane dividers, stop lines, pedestrian crosswalks, urban park with animated tiered fountain, and reflective glass skyscrapers.
* **Traffic Dynamics**: Full autonomous vehicle fleet (sedans, Waymo-style robotaxis, electric pod shuttles, and first-responder ambulances) navigating through intersections.

---

### 2. Golden Sunset Mode
![Autonomous City — Golden Sunset Mode](public/images/city_sunset_mode.jpg)

* **Lighting & Atmosphere**: Warm low-angle golden sun (`0xf97316` at 1.2 intensity) casting elongated volumetric shadows across avenue asphalt. Sky transitions into a deep violet-to-amber gradient.
* **Visual Highlights**: Running lights, early headlight engagement, reflective windows tinted with warm bronze reflections, and glowing brake lights during intersection deceleration.

---

### 3. Cyberpunk Night Mode
![Autonomous City — Cyberpunk Night Mode](public/images/city_night_mode.jpg)

* **Lighting & Atmosphere**: Deep midnight navy atmosphere (`0x070c18`) illuminated by procedural building window maps with varied warm and cyan office lighting.
* **City Illumination**: Commercial storefront neon signs (*Cyber Motors*, *Quantum AI*, *Neo Mobility*), warm lamppost point lights casting illumination pools on the streets, glowing traffic light bulbs (Red, Amber, Green), and spinning cyan rooftop LiDAR sensors on autonomous cars.

---

### 4. Rain & Wet Asphalt Mode
![Autonomous City — Rain & Wet Asphalt Mode](public/images/city_rain_mode.jpg)

* **Weather Effects**: Overcast stormy atmosphere with 1,800 animated rain drop particles falling across the city volume.
* **Road Shader Dynamics**: Road asphalt roughness drops to `0.28` and metalness increases to `0.35`, producing specular wet road reflections of headlights, brake lights, and neon storefront signs.
* **Pedestrian Behavior**: Pedestrians walk cautiously across crosswalks, with vehicles adapting their following distance for wet stopping conditions.

---

### 5. Driver Cockpit / First-Person POV
![Driver Cockpit View](public/images/cockpit_drive_view.jpg)

* **First-Person Immersion**: Camera mounts to the vehicle hood/windshield with forward-facing perspective aligned with travel vector.
* **Cockpit Telemetry**: Digital speedometer readout in km/h and mph, throttle and brake application bars, steering angle dial, and front obstacle radar distance.
* **Manual Override**: Press **Drive Car (WASD)** to take manual steering, throttle, and braking control of the vehicle with on-screen pedals and keyboard controls.

---

### 6. 360° LiDAR & Radar Perception Telemetry
![LiDAR & Radar Perception Visualization](public/images/lidar_sensor_view.jpg)

* **360° LiDAR Ray Sweep**: 12 rotating dynamic laser lines continuously sweeping the perimeter, calculating distance to vehicles, obstacles, and curbs.
* **Forward Radar Frustum**: Color-coded detection cone:
  * 🟢 **Green**: Open clear lane ahead.
  * 🟡 **Amber**: Leading vehicle or pedestrian tracked within following distance.
  * 🔴 **Red**: Critical collision avoidance or red traffic light deceleration.
* **Projected Path Ribbon**: Spline path projected onto the asphalt showing the car's upcoming lane trajectory and turning curve.
* **Ground Range Ring**: Glowing holographic perimeter ring underneath the chassis.

---

### 7. HUD Customization Color Themes
![HUD Customization Color Themes](public/images/hud_theme_showcase.jpg)

The HUD features a live **Theme Selector** in the top panel with instant styling transitions saved to `localStorage`:

| Theme Name | Accent Color | Aesthetic Description |
| :--- | :--- | :--- |
| **Cyber Cyan** *(Default)* | `#38bdf8` | Modern aerospace cyber telemetry with frosted midnight glass panels. |
| **Cyberpunk Neon Green** | `#4ade80` | High-voltage Matrix-inspired neon green HUD with glowing digital indicators. |
| **Tesla Minimalist White** | `#ffffff` | Clean Apple/Tesla monochrome design with satin white typography and frosted zinc cards. |
| **Amber Military / Tactical** | `#f59e0b` | High-contrast aviation FLIR tactical amber dials with olive-slate backdrops. |
| **Synthwave Sunset** | `#f43f5e` | Neon magenta and purple synthwave retro-futuristic command center styling. |

---

## Autonomous Driving Intelligence & Pedestrians

### 1. Dynamic 3-Phase Traffic Light Controller
Every intersection operates an automated signal cycle with real-world transition safety:
* **Phase 1: North-South Green** (6.5s) — NS vehicles cruise; EW vehicles stop behind stop line.
* **Phase 2: North-South Amber** (2.0s) — NS vehicles decelerate if >6m away; clear if already in intersection.
* **Phase 3: All-Red Clearance 1** (0.6s) — Intersection clears of all moving traffic.
* **Phase 4: East-West Green** (6.5s) — EW vehicles proceed through intersection.
* **Phase 5: East-West Amber** (2.0s) — EW vehicles decelerate smoothly.
* **Phase 6: All-Red Clearance 2** (0.6s) — Safety buffer before NS cycle restarts.
* **Manual Override**: Click any traffic signal in the 3D scene to force-toggle its phase.

### 2. Pedestrian Crosswalk & Sidewalk AI
* **Sidewalk Navigation**: Pedestrian agents with animated leg and arm swinging navigate sidewalk circuits around blocks.
* **Crosswalk Waiting & Obedience**:
  * When arriving at a zebra crosswalk, pedestrians check the traffic light signal for that street axis.
  * If vehicle traffic has a green light, pedestrians halt at the curb, look left and right, and wait patiently (amber/red indicator overhead).
  * When the vehicle light turns Red (pedestrian Walk signal activates), pedestrians step down and cross the zebra stripes.
* **Vehicle Yielding**: Autonomous vehicles detect crossing pedestrians within 14m. If a pedestrian is on the crosswalk ahead, the car decelerates to `0 km/h`, illuminates brake lights, and displays `YIELDING (PEDESTRIAN)`.
* **Pedestrian Reaction**: If a vehicle approaches close to the crosswalk, the pedestrian alerts with a red indicator and accelerates their stride to clear the crossing.

### 3. Vehicle Models & Emergency Priority
* **Sedan AI**: Aerodynamic electric sedan with rooftop LiDAR puck and front vision sensors.
* **Cyber Robotaxi**: Multi-sensor roof rack with 3 spinning LiDAR pucks and side radar pods.
* **Autonomous Pod Shuttle**: Glass-cabin passenger micro-shuttle with perimeter LED halo.
* **Emergency Ambulance**: High-priority responder with flashing red/blue strobe lights and synthesized siren. When active, all nearby autonomous cars yield and slow down.

---

## Interactive Camera Perspectives

| Mode | Key | Description |
| :--- | :---: | :--- |
| **Orbit** | `C` | Free 3D orbital camera with smooth damping, scroll zoom, and right-click panning. |
| **Chase** | `C` | Dynamic third-person trailing camera following the active vehicle with speed-responsive distance. |
| **Cockpit** | `C` | First-person driver hood/cockpit perspective looking down the street. |
| **Drone** | `C` | 90° straight top-down satellite view of the full 5×5 city grid. |
| **CCTV** | `C` | Cycles through 4 fixed surveillance cameras positioned at major city intersections. |

---

## Controls & Keyboard Shortcuts

* `WASD` / `Arrow Keys`: Drive active vehicle in **Manual Mode**
* `Space`: Handbrake (in Manual Mode) / Pause simulation
* `Tab` / `Shift+Tab`: Cycle to next / previous vehicle
* `C`: Cycle camera perspective (Orbit → Chase → Cockpit → Drone → CCTV)
* `L`: Toggle 360° LiDAR Scan Rays
* `R`: Toggle Forward Radar Frustum Cone
* `N`: Cycle weather & lighting presets (Day → Sunset → Night → Rain)
* `H`: Honk vehicle horn
* `Click any Car`: Focus and follow that vehicle in Chase mode
* `Click any Pedestrian`: Focus camera on that pedestrian
* `Click any Traffic Light`: Manually force that intersection's signal phase
* `Click on Mini-Map`: Jump the camera directly to that intersection

---

## Procedural Web Audio Synthesis

The simulation includes a zero-dependency Web Audio API synthesizer:
* **Electric Motor Whine**: Triangle wave with lowpass filtering whose frequency scales dynamically from `50 Hz` to `160 Hz` based on followed vehicle speed.
* **Turn Signal Clicks**: Synthesized mechanical blinker click-clack when cars signal before intersection turns.
* **LiDAR Pings**: High-frequency sonar chimes upon obstacle acquisition.
* **Vehicle Horn & Siren**: Dual-frequency harmonic horn and alternating emergency siren.

---

## Project Structure

```text
├── index.html          # Command center HUD layout, telemetry gauges, radar
├── style.css           # Glassmorphic UI styling & dynamic CSS theme variables
├── vite.config.js      # Vite bundler configuration (host 0.0.0.0, port 3000)
├── package.json        # Dependencies (Three.js, Lucide) and build scripts
├── src/
│   ├── main.js         # Master loop, camera controllers, HUD telemetry, raycasting
│   ├── world.js        # 5×5 procedural city, road network, traffic lights, weather
│   ├── cars.js         # Autonomous AI driving, Ackermann steering, sensors, AEB
│   ├── pedestrians.js  # Animated pedestrian agents, crosswalk checking, reactions
│   ├── minimap.js      # 2D live radar canvas showing moving vehicles & lights
│   └── audio.js        # Procedural Web Audio API sound synthesizer
└── public/
    └── images/         # High-resolution simulation showcase screenshots
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Start development server on port 3000
npm run dev

# Build production bundle
npm run build
```
Open `http://localhost:3000` in your web browser.
