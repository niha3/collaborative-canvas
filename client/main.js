// client/main.js
// glue code: UI controls + canvas + websocket

const socket = WS.connect();

const canvasEl = document.getElementById('canvas');
const cwrap = document.getElementById('canvas-wrap');
canvasEl.width = cwrap.clientWidth;
canvasEl.height = cwrap.clientHeight;

const collab = new CollaborativeCanvas(canvasEl, {
  color: '#000',
  width: 3,
  onBeginSend: (payload) => socket.emit('begin_stroke', payload),
  onAppendSend: (payload) => socket.emit('add_points', payload),
  onEndSend: (payload) => socket.emit('end_stroke', payload)
});

let myColor = '#000';
let myWidth = 3;
let currentStrokeId = null;

// UI elements
const colorEl = document.getElementById('color');
const widthEl = document.getElementById('width');
const brushBtn = document.getElementById('brush');
const eraserBtn = document.getElementById('eraser');
const undoBtn = document.getElementById('undo');
const redoBtn = document.getElementById('redo');
const usersEl = document.getElementById('users');
const roomInput = document.getElementById('room');
const nameInput = document.getElementById('name');
const joinBtn = document.getElementById('join');

let roomId = 'default';
let userName = 'Anonymous';

// control events
colorEl.addEventListener('input', (e)=> { myColor = e.target.value; });
widthEl.addEventListener('input', (e)=> { myWidth = parseInt(e.target.value,10); });

brushBtn.addEventListener('click', ()=> { /* brush mode */ });
eraserBtn.addEventListener('click', ()=> { myColor = '#ffffff'; });

joinBtn.addEventListener('click', () => {
  roomId = roomInput.value || 'default';
  userName = nameInput.value || 'Anonymous';
  socket.emit('join', { roomId, userName });
});

// pointer events
let isPointerDown = false;
function generateStrokeId() { return 's-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,8); }

canvasEl.addEventListener('pointerdown', (e) => {
  canvasEl.setPointerCapture(e.pointerId);
  isPointerDown = true;
  const loc = collab.pointerToLocal(e);
  currentStrokeId = generateStrokeId();
  collab.beginLocalStroke({ color: myColor, width: myWidth, strokeId: currentStrokeId });
  // first point
  collab.addLocalPoint(loc);
  // notify cursors
  socket.emit('cursor_move', { x: loc.x, y: loc.y, action: 'down' });
});

canvasEl.addEventListener('pointermove', (e) => {
  const loc = collab.pointerToLocal(e);
  socket.emit('cursor_move', { x: loc.x, y: loc.y, action: 'move' });
  if (!isPointerDown) return;
  collab.addLocalPoint(loc);
});

canvasEl.addEventListener('pointerup', (e) => {
  canvasEl.releasePointerCapture(e.pointerId);
  isPointerDown = false;
  collab.endLocalStroke();
  socket.emit('cursor_move', { action: 'up' });
});

undoBtn.addEventListener('click', () => {
  // ask server to undo last stroke by this user; client-side we don't decide target stroke id
  // For simplicity, server will accept a targetStrokeId if provided; otherwise server can undo last stroke by user.
  socket.emit('undo', { });
});

redoBtn.addEventListener('click', () => {
  socket.emit('redo', { });
});

// socket handlers
WS.on('room_state', ({ strokes, opIndex }) => {
  // reset local strokes and apply
  collab.strokes.clear();
  for (const s of strokes) {
    collab.strokes.set(s.id, { stroke: s.stroke, visible: s.visible });
  }
  collab.scheduleRedraw();
});

WS.on('op', (op) => {
  collab.applyOp(op);
});

WS.on('users', (list) => {
  usersEl.innerText = 'Users: ' + list.map(u=>u.userName).join(', ');
  // show cursors container (we'll receive cursor_move)
  // for more advanced UI, also assign colors
});

// cursor move
WS.on('cursor_move', ({ userId, x, y, action }) => {
  // show cursor bubble
  const cursors = document.getElementById('cursors');
  let el = document.getElementById('cursor-' + userId);
  if (!el) {
    el = document.createElement('div');
    el.id = 'cursor-' + userId;
    el.className = 'cursor';
    el.style.background = 'rgba(0,0,0,0.6)';
    el.innerText = userId.slice(0,4);
    cursors.appendChild(el);
  }
  if (action === 'up') {
    el.style.display = 'none';
    return;
  }
  el.style.display = 'block';
  el.style.left = x + 'px';
  el.style.top = y + 'px';
});
