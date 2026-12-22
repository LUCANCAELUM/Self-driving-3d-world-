# Autonomous City 3D — Autonomous Self-Driving Cars World

A high-performance, interactive 3D procedural smart city simulation built with Three.js and Vite, featuring autonomous self-driving vehicles, multi-camera views, real-time LiDAR & radar sensor telemetry, 3-phase traffic lights, pedestrian collision avoidance, and manual driving mode.

## Upgraded Features

- **Procedural 3D Smart City**:
  - 5×5 intersection road network with asphalt textures, double yellow continuous dividers, white dashed lane lines, stop bar lines, and zebra crosswalks.
  - Multi-tier architectural skyscrapers with procedural window textures, rooftop helipads, AC units, and radio antenna masts.
  - Commercial storefronts with illuminated neon signboards (*Cyber Motors*, *Quantum AI*, *Neo Mobility*).
  - Central urban park with animated tiered fountain, park benches, and flowering trees.
  - Perimeter mountain skyline and outer tree boundaries.
  - Atmospheric Presets: Bright Day, Golden Sunset, Cyber Night, and Rain (with active rain drop particles & wet asphalt reflections).

- **Advanced Autonomous Vehicle Fleet**:
  - Vehicle types: Autonomous Sedans, Cyber Robotaxis (Waymo/Cruise style multi-sensor roof racks), Autonomous Pod Shuttles, and First Responder Ambulances with emergency strobe lights.
  - Autonomous AI Brain:
    - 3-Phase traffic light obedience (stops smoothly on Red and Yellow, clears intersection).
    - Multi-tier forward collision avoidance & vehicle following distance.
    - Pedestrian detection: yields to pedestrians crossing the street.
    - Ackermann-like steering physics with visible front wheel turning angles and rolling wheel mechanics.
    - Blinking amber turn indicators before and during turns.
    - Dynamic brake lights illuminating when decelerating or stopped.
    - Emergency Vehicle Mode: First responder ambulances trigger nearby autonomous cars to yield.

- **Sensor Visualizations**:
  - **360° LiDAR Scan Rays**: Dynamic rotating laser scan beams that trace distance to obstacles.
  - **Forward Radar Frustum**: Color-coded detection cone (Green = Clear, Amber = Caution, Red = Braking).
  - **Trajectory Path Ribbon**: Projected neon waypoint path on the road surface.
  - **Ground Sensor Ring**: Holographic perimeter range display.

- **Interactive Controls & Cockpit Mode**:
  - **5 Camera Modes**: Orbit 3D, Chase Car, First-Person Cockpit / Hood POV, Drone Top-Down, and Intersection CCTV cameras.
  - **Manual Driving Mode**: Take manual control of any car with WASD or Arrow keys, with Autonomous Emergency Braking (AEB) assist!
  - **Live City Radar Mini-Map**: 2D real-time radar showing all moving vehicles and traffic lights; click any intersection to jump the camera there.
  - **Vehicle Inspector Telemetry**: Real-time digital speedometer (km/h & mph), throttle/brake percentage gauges, steering angle dial, and AI decision state.
  - **Procedural Audio (Web Audio API)**: Electric motor whine with pitch mapped to velocity, turn signal clicks, LiDAR pings, siren, and horn.

## Controls & Keyboard Shortcuts

- `WASD` / `Arrow Keys`: Drive selected vehicle in Manual Mode
- `Tab` / `Shift+Tab`: Cycle through vehicles
- `C`: Switch camera mode (Orbit, Chase, Cockpit, Drone, CCTV)
- `Space`: Pause / Resume simulation (or Handbrake in Manual Mode)
- `L`: Toggle 360° LiDAR Ray scan
- `R`: Toggle Forward Radar cone
- `N`: Cycle weather & lighting (Day, Sunset, Night, Rain)
- `H`: Honk vehicle horn
- `Click on any car`: Chase and inspect that vehicle
- `Click on any traffic light`: Manually toggle the signal phase
- `Click on Radar mini-map`: Jump camera to that intersection
