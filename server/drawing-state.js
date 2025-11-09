// server/drawing-state.js
// Maintains a deterministic, append-only op log and current strokes map.
// Undo/Redo are represented as ops that flip stroke 'visible' flags.
// Strokes are immutable once created except for appending points.

const { v4: uuidv4 } = require('uuid');

class DrawingState {
  constructor() {
    this.opLog = []; // {id, type, payload, ts}
    this.strokes = new Map(); // strokeId -> {stroke data, visible}
    this.opIndex = 0;
  }

  applyOp(op) {
    op.id = ++this.opIndex;
    op.ts = Date.now();
    // normalize payload: ensure strokeId exists for begin
    if (op.type === 'begin_stroke') {
      const strokeId = op.payload.strokeId || uuidv4();
      const stroke = {
        id: strokeId,
        userId: op.payload.userId,
        color: op.payload.color,
        width: op.payload.width,
        points: op.payload.points || [],
        closed: false
      };
      this.strokes.set(strokeId, { stroke, visible: true });
      op.payload.strokeId = strokeId;
    } else if (op.type === 'append_points') {
      const s = this.strokes.get(op.payload.strokeId);
      if (s) {
        s.stroke.points.push(...(op.payload.points || []));
      } else {
        // if unknown stroke (rare), ignore or log
      }
    } else if (op.type === 'end_stroke') {
      const s = this.strokes.get(op.payload.strokeId);
      if (s) s.stroke.closed = true;
    } else if (op.type === 'undo') {
      const target = this.strokes.get(op.payload.targetStrokeId);
      if (target) target.visible = false;
    } else if (op.type === 'redo') {
      const target = this.strokes.get(op.payload.targetStrokeId);
      if (target) target.visible = true;
    } else {
      // unknown op type
    }

    this.opLog.push(op);
    return op;
  }

  getStrokesSnapshot() {
    // return list of strokes with visible flags
    const out = [];
    for (const [id, entry] of this.strokes) {
      out.push({
        id,
        stroke: entry.stroke,
        visible: entry.visible
      });
    }
    return out;
  }

  getOpIndex() {
    return this.opIndex;
  }
}

module.exports = DrawingState;
