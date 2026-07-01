# Rope Cutting

**Made by Vansh Oberoi**

A fully local browser game inspired by rope-cutting physics: cut ropes with your mouse/touchpad or with a live camera AR fingertip slash. It uses no paid APIs, no cloud backend, and no API keys.

## Features

- Camera AR mode using `getUserMedia` and an in-browser fingertip tracker.
- Mousepad/touch mode for laptops, desktops, and phones.
- Real rope constraint physics, candy gravity, bumpers, bubbles, hazards, stars, portals, win/fail states.
- 200 generated levels stored in a local JS database.
- Endless mode with fresh procedural rounds.
- High-detail canvas rendering with pseudo-3D candy, anchors, ropes, mascot, particles, and transitions.
- Sound effects generated locally using the Web Audio API.
- Local progress saving through `localStorage`.

## Run locally

Because browsers require a secure/local origin for camera access, run it through a local server instead of double-clicking the HTML file.

### Option 1: Python

```bash
cd rope-cutting-game
python -m http.server 8080
```

Open:

```text
http://localhost:8080
```

### Option 2: Node

```bash
cd rope-cutting-game
npx serve .
```

## Camera AR instructions

1. Click **Camera AR**.
2. Allow camera permission.
3. Hold your index finger inside the glowing reticle.
4. Click **Finger Lock**.
5. Move your finger across a rope to cut it.

Good lighting and a plain background improve detection. The tracker is fully local and does not upload camera frames anywhere.

## Controls

- Slash rope: mouse drag, touch drag, or camera finger motion.
- Restart: `R`.
- Next level: `N`.
- Play/pause start: `Space`.

## Project structure

```text
rope-cutting-game/
├── index.html
├── styles.css
├── README.md
├── assets/
│   └── logo.svg
└── src/
    ├── levels.js
    └── game.js
```

## Notes

This is a local web game. It does not use the official Cut the Rope branding, characters, or assets. All visuals, levels, audio effects, and game objects are original/procedurally drawn.
