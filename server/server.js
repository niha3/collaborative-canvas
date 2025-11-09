// server/server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const rooms = require('./rooms');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(__dirname + '/../client'));

io.on('connection', (socket) => {
  // client must emit "join" with { roomId, userName }
  socket.on('join', ({ roomId, userName }) => {
    if (!roomId) roomId = 'default';
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.userName = userName || 'Anonymous';
    const room = rooms.getRoom(roomId);
    room.addUser(socket.id, socket.data.userName);

    // send current room state (strokes + op log cursor)
    socket.emit('room_state', {
      strokes: room.getAllStrokes(),
      opIndex: room.getOpIndex()
    });

    // notify others
    socket.to(roomId).emit('user_joined', {
      userId: socket.id,
      userName: socket.data.userName
    });

    // send user list
    io.in(roomId).emit('users', room.getUserList());
  });

  socket.on('begin_stroke', (payload) => {
    const room = rooms.getRoom(socket.data.roomId);
    const op = room.createStrokeOp({ ...payload, userId: socket.id });
    // broadcast op to others (server will also store)
    io.in(room.id).emit('op', op); // broadcast to all (including origin)
  });

  socket.on('add_points', (payload) => {
    // payload: { strokeId, points: [{x,y,t},...]} - server appends to stroke
    const room = rooms.getRoom(socket.data.roomId);
    const op = room.appendPointsOp({ ...payload, userId: socket.id });
    io.in(room.id).emit('op', op);
  });

  socket.on('end_stroke', (payload) => {
    const room = rooms.getRoom(socket.data.roomId);
    const op = room.endStrokeOp({ ...payload, userId: socket.id });
    io.in(room.id).emit('op', op);
  });

  // undo/redo are ops themselves
  socket.on('undo', ({ targetStrokeId }) => {
    const room = rooms.getRoom(socket.data.roomId);
    const op = room.undoOp({ userId: socket.id, targetStrokeId });
    io.in(room.id).emit('op', op);
  });

  socket.on('redo', ({ targetStrokeId }) => {
    const room = rooms.getRoom(socket.data.roomId);
    const op = room.redoOp({ userId: socket.id, targetStrokeId });
    io.in(room.id).emit('op', op);
  });

  // cursor broadcasting (lightweight, not stored in op log)
  socket.on('cursor_move', (payload) => {
    socket.to(socket.data.roomId).emit('cursor_move', {
      userId: socket.id,
      ...payload
    });
  });

  socket.on('request_full_sync', () => {
    const room = rooms.getRoom(socket.data.roomId);
    socket.emit('room_state', {
      strokes: room.getAllStrokes(),
      opIndex: room.getOpIndex()
    });
  });

  socket.on('disconnect', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.getRoom(roomId);
    room.removeUser(socket.id);
    io.in(roomId).emit('users', room.getUserList());
    io.in(roomId).emit('user_left', { userId: socket.id });
  });
});

server.listen(PORT, () => console.log('Server listening on', PORT));
