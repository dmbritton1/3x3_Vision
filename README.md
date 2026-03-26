# Rubik's Cube Solver

A web-based Rubik's Cube solver with a 3D interactive interface, webcam scanning, and optimal solution generation via the Kociemba algorithm.

---

## Features

- **3D Cube Visualization** — Interactive Three.js rendered cube with orbit controls
- **Webcam Scanner** — Scan all 6 faces using your webcam with real-time color detection
- **Optimal Solver** — Generates solutions using the two-phase Kociemba algorithm
- **Scrambler** — Produces random-state WCA-style scrambles
- **Manual Controls** — Apply any move (clockwise and counter-clockwise) via UI buttons

---

## Project Structure

```
rubiks-solver/
├── launcher.py          # Entry point — installs dependencies and starts the server
├── requirements.txt     # Python dependencies
├── backend/
│   ├── server.py        # Flask API server
│   └── scanner.py       # OpenCV webcam scanner
└── frontend/
    ├── main.html        # UI layout
    ├── style.css        # Glass UI styling
    └── script.js        # Three.js cube + app logic
```

---

## Setup & Usage

### Prerequisites

- Python 3.8+
- A webcam (required for scanning only)

### Run

```bash
python launcher.py
```

This will automatically install all dependencies and open the app at `http://127.0.0.1:5002`.


### Cube String Format

The `/solve` endpoint accepts a 54-character string representing the cube state, in the order: **U R F D L B** (9 stickers each), using the characters `U R F D L B`.

Example:
```json
{ "cubeString": "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB" }
```

---

## Scanning a Cube

1. Click **Scan** in the UI — a webcam window will open
2. Hold each face up to the camera as instructed (6 faces total)
3. Press **Space** to capture each face once all 9 colors are detected
4. Press **Q** to quit without saving

**Scan order:** White → Green → Yellow → Blue → Red → Orange

---

## Dependencies

| Package | Purpose |
|---------|---------|
| `flask` | Web server |
| `flask-cors` | Cross-origin requests |
| `opencv-python` | Webcam capture and color detection |
| `numpy` | HSV color averaging |
| `kociemba` | Two-phase optimal solving algorithm |
