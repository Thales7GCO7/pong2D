const crypto = require('crypto');
const { createRoundState } = require('./gameEngine');
const { GAME_CONFIG } = require('./config');

const rooms = {};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ensureRoom(roomId) {
  if (!rooms[roomId]) {
    rooms[roomId] = {
      p1: null,
      p2: null,
      names: { p1: null, p2: null },
      tokens: { p1: null, p2: null },
      pendingTimers: { p1: null, p2: null },
      spectators: [],
      chat: [],
      state: createRoundState(),
      loop: null
    };
  }
  return rooms[roomId];
}

function getRoomsSummary() {
  return Object.entries(rooms).map(([roomId, room]) => ({
    roomId,
    players: (room.p1 ? 1 : 0) + (room.p2 ? 1 : 0),
    spectators: room.spectators.length,
    status: room.state.status
  }));
}

function assignOrReconnect(roomId, socket, nickname, token, onGraceExpired) {
  const room = ensureRoom(roomId);

  // 1. Tenta reconexao pelo token guardado em sessionStorage
  if (token && typeof token === 'string') {
    for (const slot of ['p1', 'p2']) {
      if (room.tokens[slot] === token) {
        if (room.pendingTimers[slot]) {
          clearTimeout(room.pendingTimers[slot]);
          room.pendingTimers[slot] = null;
        }
        room[slot] = socket.id;
        room.names[slot] = nickname || room.names[slot];
        socket.join(roomId);
        socket.roomId = roomId;
        socket.slot = slot;
        socket.role = slot === 'p1' ? 'Jogador 1' : 'Jogador 2';
        socket.nickname = room.names[slot];
        socket.token = token;

        if (room.p1 && room.p2 && room.state.status !== 'game_over') {
          room.state.status = 'playing';
        }
        return { room, reconnected: true, token };
      }
    }
  }

  // 2. Nova entrada: atribui Jogador 1, Jogador 2 ou Espectador
  let slot = null;
  let role = 'Espectador';
  let assignedToken = null;

  if (!room.p1) {
    slot = 'p1';
    role = 'Jogador 1';
    assignedToken = crypto.randomUUID();
    room.p1 = socket.id;
    room.names.p1 = nickname;
    room.tokens.p1 = assignedToken;
  } else if (!room.p2) {
    slot = 'p2';
    role = 'Jogador 2';
    assignedToken = crypto.randomUUID();
    room.p2 = socket.id;
    room.names.p2 = nickname;
    room.tokens.p2 = assignedToken;
  } else {
    room.spectators.push(socket.id);
  }

  socket.join(roomId);
  socket.roomId = roomId;
  socket.slot = slot;
  socket.role = role;
  socket.nickname = nickname;
  socket.token = assignedToken;

  // Armazena callback de expiracao caso o jogador recarregue/caia e nao volte
  if (slot && typeof onGraceExpired === 'function') {
    socket.onGraceExpired = () => onGraceExpired(roomId, slot);
  }

  return { room, reconnected: false, token: assignedToken };
}

function appendChatMessage(roomId, sender, rawText) {
  const room = rooms[roomId];
  if (!room) return null;
  const cleanText = escapeHtml(String(rawText).trim()).slice(0, 240);
  if (!cleanText) return null;

  const entry = {
    id: crypto.randomUUID().slice(0, 8),
    sender: escapeHtml(sender || 'Anonimo'),
    text: cleanText,
    ts: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  };
  room.chat.push(entry);
  if (room.chat.length > 50) room.chat.shift();
  return entry;
}

function cleanupRoomIfEmpty(roomId, stopLoopFn) {
  const room = rooms[roomId];
  if (!room) return;
  const hasPending = Boolean(room.pendingTimers.p1 || room.pendingTimers.p2);
  if (!room.p1 && !room.p2 && room.spectators.length === 0 && !hasPending) {
    stopLoopFn(room);
    delete rooms[roomId];
  }
}

module.exports = {
  rooms,
  escapeHtml,
  ensureRoom,
  getRoomsSummary,
  assignOrReconnect,
  appendChatMessage,
  cleanupRoomIfEmpty,
  GAME_CONFIG
};