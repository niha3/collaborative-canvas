// client/websocket.js
// Thin socket wrapper
const WS = (function(){
  let socket = null;
  function connect(serverUrl) {
    socket = io(serverUrl);
    return socket;
  }
  function on(event, cb) {
    if (!socket) throw new Error('socket not connected');
    socket.on(event, cb);
  }
  function emit(event, payload) {
    if (!socket) throw new Error('socket not connected');
    socket.emit(event, payload);
  }
  function getSocket() { return socket; }
  return { connect, on, emit, getSocket };
})();
