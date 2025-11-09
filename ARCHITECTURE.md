# ARCHITECTURE.md

## Overview
This application is built as a thin Node.js server (Express static + Socket.io) + Vanilla JS frontend using HTML5 Canvas.

Key idea: treat every user stroke as an operation (op). The server maintains a deterministic, append-only op log and a strokes map. Clients receive ops and apply them in arrival order. Undo/redo are also ops that flip visibility on a specific strokeId.

## Data flow diagram (high level)
User input (pointer) -> local smoothing & batching -> client emits ops: begin_stroke -> append_points (batches) -> end_stroke
Server accepts ops, appends to op log, updates authoritative strokes map, broadcasts the op to all clients -> clients apply ops to local state and redraw.

## WebSocket Protocol (message types)
- `join` (client -> server): { roomId, userName }
- `room_state` (server -> client): { strokes: [{id, stroke, visible}], opIndex }
- `begin_stroke` (client -> server): { strokeId, color, width, points? }
- `add_points` (client -> server): { strokeId, points: [{x,y,t}, ...] }
- `end_stroke` (client -> server): { strokeId }
- `op` (server -> client): { id, type, payload }  // broadcast for any op
- `undo` / `redo` (client -> server): { targetStrokeId? } // server makes an op
- `cursor_move` (client -> server): { x, y, action } // lightweight, not stored in op log
- `users`, `user_joined`, `user_left` (server -> client): user presence

## Undo/Redo strategy
- **Model**: operation log based. Each `begin_stroke` creates a stroke with a unique strokeId. `append_points` and `end_stroke` update the stroke.
- **Undo/Redo**: implemented as ops (`undo` / `redo`) that flip a `visible` boolean on a stroke. These ops are appended to the server op log and broadcast like any op. This ensures global ordering and determinism.
- **Why stroke-level**: strokes are natural units for undo/redo (coherent user actions). Fine-grained undo (partial stroke) is more complex.
- **Conflict resolution**: all mutations are appended to server op log, which defines global order. Clients apply ops in received order. Undoing a stroke hides it, even if other users drew overlapping strokes — visible flags provide deterministic rendering order.
- **Edge cases**:
  - If user A undoes B's stroke: allowed. This model treats undo as a global operation (teacher/admin semantics). If per-user ownership is required, server checks can be added.
  - If a stroke arrives late (append_points before begin): server logic tolerates it by creating placeholders or by ordering ops by opId. Current implementation expects begin->append->end from same client but is robust to some reordering.

## Performance decisions
- **Batching points**: clients throttle `append_points` to ~30ms or max N points to reduce network overhead while preserving interactivity.
- **Client-side prediction**: local drawing is immediate; network ops are used to reconcile with others. No complex OT/CRDT for drawing because stroke-based ops are generally commutative (visibility and drawing data).
- **Draw scheduling**: `requestAnimationFrame` used to avoid redundant redraws during bursts.
- **Layering**: strokes drawn in insertion order give consistent stacking; if you want z-indexing, add explicit z to ops.
- **Cursor traffic**: cursor updates broadcasted to others but not stored in op log (stateless, best-effort).

## Scalability notes
- Single Node server keeps room state in memory (good for prototype). For many rooms or users:
  - Move op log + strokes to a shared DB (Redis, Postgres) or append-only event log.
  - Use sticky sessions with a load balancer or implement broadcast via Redis pub/sub (Socket.io adapter).
  - For 1000s of users per room: send deltas selectively (e.g., only to users in viewport), reduce frequency, and use presence sharding.

## Security & robustness
- Validate payload sizes on server. Limit max points per append and max stroke length.
- Reject malicious clients by limiting colors and widths.
- Consider authentication for production, and rate limit socket events per connection.

## Extensions & improvements
- Use vector tile techniques for very large canvases.
- CRDT for per-point merging (if collaborative editing of the same stroke required).
- Persistence & replay via event sourcing.
s