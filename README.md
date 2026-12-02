# 🛫 AeroQueue — Air Traffic Control Min-Heap Game

**AeroQueue** is an interactive 2D Air Traffic Control (ATC) puzzle game built with HTML5 Canvas, CSS3, and modular JavaScript. Players schedule aircraft landings using a custom **Min-Heap Priority Queue** implemented from scratch (without `Array.prototype.sort`).

## ✨ Features

- **Custom Array-Based `MinHeap` (`minHeap.js`)**
  - Implements `insert()`, `extractMin()`, `peek()`, `update()`, `delete()`, `bubbleUp()`, `bubbleDown()`, `getOrderedPlanes()`, and `isValidHeap()`.
  - Priority key calculation (`lower priorityScore = higher priority`):
    - `EMERGENCY`: `fuel - 1000` (orders emergencies by lowest fuel first)
    - `LOW_FUEL` (`fuel <= 30%`) & `NORMAL` (`fuel > 30%`): `fuel`
- **2D Cartoon Airport Interface (`index.html`, `style.css`, `game.js`)**
  - **70% Airspace & Runway Canvas:** Circling planes with dynamic fuel bars, flashing `"EMERGENCY!"` badges, ATC control tower with rotating radar dish and blinking beacon, paved runway, smooth landing/rollout animations, and crash/explosion effects.
  - **30% HUD & Live Priority Queue Visualizer:** 3 lives (`❤️❤️❤️`), score, round/campaign counter (`15` landings in Campaign Mode or Endless Mode), survival timer, `LAND` button, pause/resume, speed controls (`1x`, `1.5x`, `2x`), toggleable **DSA Hint** mode highlighting the root `extractMin()` target, and Web Audio API sound effects with mute toggle.
- **ATC Dispatch / Heap CRUD Panel (Sandbox & DSA Testing)**
  - Collapsible bottom drawer to test **`INSERT`**, **`VIEW HEAP ARRAY [0..n-1]`**, **`UPDATE PRIORITY`** (`bubbleUp()` / `bubbleDown()`), and **`DIVERT / DELETE`** live, plus a **Sandbox Freeze** toggle to pause fuel drain and auto-spawning.
- **Final ATC Report Modal**
  - Summarizes total score, survival time, correct landings vs. wrong landings / fuel crashes, and the full step-by-step Heap Operation Log (`INSERT`, `EXTRACT-MIN`, `UPDATE`, `DELETE`).

## 🚀 Running Locally

Open `index.html` directly in any modern web browser (no build step or external assets required), or serve the folder with any static HTTP server.

## 📁 Project Structure

```text
.
├── index.html   # Layout, HUD, CRUD drawer, and Final ATC Report modal
├── style.css    # Cartoon 2D UI styling and responsive workspace
├── minHeap.js   # Custom array-based MinHeap priority queue class
├── game.js      # Simulation loop, Canvas renderer, audio, and CRUD wiring
└── README.md    # Project documentation
```
