# Collaborative Canvas

A real-time multi-user drawing canvas (vanilla JS + Node.js + Socket.io).

## Quick start

1. Clone repo / copy files into `collaborative-canvas/`.
2. `cd collaborative-canvas`
3. `npm install`
4. `npm start`
5. Open `http://localhost:3000` in multiple browser tabs to test.

## Features implemented

- Brush/eraser (eraser uses white drawing)
- Stroke color and width
- Real-time synchronization (begin/append/end stroke ops)
- Cursor indicators for other users
- Global undo/redo implemented as server ops toggling stroke visibility
- Room formation via simple `room` input
- Efficient draw scheduling using `requestAnimationFrame` and throttled network sends

## How to test with multiple users

Open multiple tabs or different browsers and join the same room id (default). Drawing on one tab will appear in others in near real-time.

## Known limitations

- Undo/Redo semantics: current implementation toggles stroke `visible`. Undo without specifying a target will undo the server's simplest candidate (server can be extended to pick last stroke by user).
- Eraser implemented as white brush (no alpha mask). On non-white backgrounds, replace eraser with compositing `destination-out`.
- No authentication — users are identified by socket id.
- Persistence: room state is in-memory only. Add DB persistence for durable sessions.
- Redo stack per room is not fully tracked per-user (simplified).

## Time spent
Estimated: ~6-10 hours to build base prototype + docs.

## Files
See repository layout in ARCHITECTURE.md.
