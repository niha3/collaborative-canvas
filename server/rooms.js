// server/rooms.js
const DrawingState = require('./drawing-state');

const rooms = new Map();

function getRoom(roomId = 'default') {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, new Room(roomId));
  }
  return rooms.get(roomId);
}

class Room {
  constructor(id) {
    this.id = id;
    this.state = new DrawingState();
    this.users = new Map(); // socketId -> userName
  }

  addUser(socketId, userName) {
    this.users.set(socketId, { userName, color: this.assignColor(socketId) });
  }

  removeUser(socketId) {
    this.users.delete(socketId);
  }

  getUserList() {
    const list = [];
    for (const [id, info] of this.users) {
      list.push({ userId: id, userName: info.userName, color: info.color });
    }
    return list;
  }

  getAllStrokes() {
    return this.state.getStrokesSnapshot();
  }

  getOpIndex() {
    return this.state.getOpIndex();
  }

  assignColor(socketId) {
    // deterministic color by hash (simple)
    const colors = ['#e6194b','#3cb44b','#ffe119','#4363d8','#f58231','#911eb4','#46f0f0','#f032e6','#bcf60c','#fabebe'];
    let n = 0;
    for (let i = 0; i < socketId.length; i++) n += socketId.charCodeAt(i);
    return colors[n % colors.length];
  }

  // operations layered to state
  createStrokeOp(payload) {
    return this.state.applyOp({ type: 'begin_stroke', payload });
  }

  appendPointsOp(payload) {
    return this.state.applyOp({ type: 'append_points', payload });
  }

  endStrokeOp(payload) {
    return this.state.applyOp({ type: 'end_stroke', payload });
  }

  undoOp({ userId, targetStrokeId }) {
    return this.state.applyOp({ type: 'undo', payload: { userId, targetStrokeId } });
  }

  redoOp({ userId, targetStrokeId }) {
    return this.state.applyOp({ type: 'redo', payload: { userId, targetStrokeId } });
  }
}

module.exports = { getRoom };
