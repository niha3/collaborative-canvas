// client/canvas.js
// Responsible for local drawing, smoothing, batching and applying remote ops.
// Uses stroke-based ops: begin_stroke, append_points, end_stroke, undo, redo

class CollaborativeCanvas {
  constructor(canvasEl, options = {}) {
    this.canvas = canvasEl;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    this.dpr = window.devicePixelRatio || 1;
    this.resize();
    window.addEventListener('resize', () => this.resize());

    this.isDrawing = false;
    this.currentStroke = null;
    this.userColor = options.color || '#000';
    this.userWidth = options.width || 3;
    this.strokeBuffer = []; // batch points before sending
    this.sendThrottleMs = 30;

    this.strokes = new Map(); // strokeId -> stroke data + visible flag
    this.opQueue = []; // to apply in order (if needed)
    this.drawAnimationScheduled = false;

    // smoothing
    this.lastPoint = null;
    this.maxPointsPerBatch = 50;

    // event callbacks
    this.onBeginSend = options.onBeginSend || (()=>{});
    this.onAppendSend = options.onAppendSend || (()=>{});
    this.onEndSend = options.onEndSend || (()=>{});
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.floor(rect.width * this.dpr);
    this.canvas.height = Math.floor(rect.height * this.dpr);
    this.canvas.style.width = rect.width + 'px';
    this.canvas.style.height = rect.height + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.redrawAll();
  }

  pointerToLocal(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left), y: (e.clientY - rect.top), t: Date.now() };
  }

  beginLocalStroke({ color, width, strokeId }) {
    this.isDrawing = true;
    this.currentStroke = {
      id: strokeId,
      color, width, points: []
    };
    this.strokeBuffer = [];
    this.lastSend = 0;
    this.onBeginSend({ strokeId: this.currentStroke.id, color, width, points: [] });
  }

  addLocalPoint(pt) {
    if (!this.currentStroke) return;
    this.currentStroke.points.push(pt);
    this.strokeBuffer.push(pt);
    // draw incrementally to get immediate feedback
    this.drawStrokeSegment(this.currentStroke, pt);

    const now = Date.now();
    if (now - this.lastSend > this.sendThrottleMs || this.strokeBuffer.length >= this.maxPointsPerBatch) {
      this.onAppendSend({ strokeId: this.currentStroke.id, points: this.strokeBuffer.splice(0) });
      this.lastSend = now;
    }
  }

  endLocalStroke() {
    if (!this.currentStroke) return;
    // flush buffer
    if (this.strokeBuffer.length) {
      this.onAppendSend({ strokeId: this.currentStroke.id, points: this.strokeBuffer.splice(0) });
    }
    this.onEndSend({ strokeId: this.currentStroke.id });
    this.strokes.set(this.currentStroke.id, { stroke: this.currentStroke, visible: true });
    this.currentStroke = null;
    this.isDrawing = false;
  }

  // Remote op application
  applyOp(op) {
    // op: { id, type, payload }
    if (op.type === 'begin_stroke') {
      const s = {
        id: op.payload.strokeId,
        color: op.payload.color,
        width: op.payload.width,
        points: op.payload.points || [],
        closed: false
      };
      this.strokes.set(s.id, { stroke: s, visible: true });
      this.scheduleRedraw();
    } else if (op.type === 'append_points') {
      const entry = this.strokes.get(op.payload.strokeId);
      if (entry) {
        entry.stroke.points.push(...(op.payload.points || []));
        this.scheduleRedraw();
      } else {
        // Out-of-order: create placeholder
        const s = { id: op.payload.strokeId, color: '#000', width: 3, points: op.payload.points || [], closed: false };
        this.strokes.set(s.id, { stroke: s, visible: true });
        this.scheduleRedraw();
      }
    } else if (op.type === 'end_stroke') {
      const entry = this.strokes.get(op.payload.strokeId);
      if (entry) entry.stroke.closed = true;
      this.scheduleRedraw();
    } else if (op.type === 'undo') {
      const entry = this.strokes.get(op.payload.targetStrokeId);
      if (entry) entry.visible = false;
      this.scheduleRedraw();
    } else if (op.type === 'redo') {
      const entry = this.strokes.get(op.payload.targetStrokeId);
      if (entry) entry.visible = true;
      this.scheduleRedraw();
    }
  }

  scheduleRedraw() {
    if (this.drawAnimationScheduled) return;
    this.drawAnimationScheduled = true;
    requestAnimationFrame(() => {
      this.drawAnimationScheduled = false;
      this.redrawAll();
    });
  }

  redrawAll() {
    // clear
    this.ctx.clearRect(0,0,this.canvas.width/this.dpr, this.canvas.height/this.dpr);
    // draw visible strokes in insertion order
    // Map preserves insertion order
    for (const [, entry] of this.strokes) {
      if (!entry.visible) continue;
      this.drawFullStroke(entry.stroke);
    }
  }

  drawFullStroke(stroke) {
    if (!stroke.points || stroke.points.length === 0) return;
    const ctx = this.ctx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    const p0 = stroke.points[0];
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < stroke.points.length; i++) {
      const p = stroke.points[i];
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  drawStrokeSegment(stroke, newPoint) {
    // draw last segment from second-last to last
    const pts = stroke.points;
    if (pts.length < 2) {
      // draw a dot
      const ctx = this.ctx;
      ctx.fillStyle = stroke.color;
      ctx.beginPath();
      ctx.arc(newPoint.x, newPoint.y, stroke.width/2, 0, Math.PI*2);
      ctx.fill();
      return;
    }
    const ctx = this.ctx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    const a = pts[pts.length-2];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(newPoint.x, newPoint.y);
    ctx.stroke();
  }

  // helper to find a stroke id to undo (simple: undo last visible stroke by user)
  findLastVisibleStrokeByUser(userId) {
    // iterate in reverse op insertion order: Map has insertion order, but we don't have op order here explicitly.
    const arr = Array.from(this.strokes.values()).reverse();
    for (const entry of arr) {
      if (!entry.visible) continue;
      if (entry.stroke.userId === userId) return entry.stroke.id;
    }
    // fallback: last visible
    for (const [id, entry] of Array.from(this.strokes).reverse()) {
      if (entry.visible) return id;
    }
    return null;
  }
}
