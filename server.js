const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const { GAME_CONFIG } = require('./src/config');
const { validateAndApplyInput, stepPhysics, applyRematchVote } = require('./src/gameEngine');
const {
  rooms,
  getRoomsSummary,
  assignOrReconnect,
  appendChatMessage,
  cleanupRoomIfEmpty
} = require('./src/roomManager');
const { attachPollingRoutes } = require('./src/pollingDemo');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 5000,
  pingTimeout: 4000
});

app.use(express.static(path.join(__dirname, 'public')));
attachPollingRoutes(app);

function stopGameLoop(room) {
  if (room && room.loop) {
    clearInterval(room.loop);
    room.loop = null;
  }
}

function broadcastRoomsList() {
  io.emit('rooms_list', getRoomsSummary());
}

function startGameLoop(roomId) {
  const room = rooms[roomId];
  if (!room || room.loop) return;

  room.state.status = 'playing';
  io.to(roomId).emit('status_change', {
    status: 'playing',
    sessionWins: room.state.sessionWins
  });

  room.loop = setInterval(() => {
    if (!rooms[roomId] || !room.p1 || !room.p2) {
      stopGameLoop(room);
      return;
    }

    const outcome = stepPhysics(room.state);
    io.to(roomId).emit('game_update', room.state);

    if (outcome.gameOver) {
      stopGameLoop(room);
      io.to(roomId).emit('game_over', {
        winner: outcome.winnerRole,
        score: room.state.score,
        sessionWins: room.state.sessionWins
      });
      console.log(`[LOG] Fim da partida na sala "${roomId}". Vencedor: ${outcome.winnerRole}`);
      broadcastRoomsList();
    }
  }, 1000 / GAME_CONFIG.fps);
}

function rejectAction(socket, message) {
  console.warn(`[LOG] Rejeitado (${socket.id}): ${message}`);
  socket.emit('action_rejected', { message });
}

function finalizePlayerRemoval(roomId, slot) {
  const room = rooms[roomId];
  if (!room) return;

  room[slot] = null;
  room.names[slot] = null;
  room.tokens[slot] = null;
  room.pendingTimers[slot] = null;

  stopGameLoop(room);
  room.state.p1.move = 0;
  room.state.p2.move = 0;
  room.state.rematchVotes = { p1: false, p2: false };
  room.state.status = 'opponent_disconnected';

  io.to(roomId).emit('opponent_disconnected', {
    disconnectedRole: slot === 'p1' ? 'Jogador 1' : 'Jogador 2',
    status: 'opponent_disconnected',
    sessionWins: room.state.sessionWins
  });

  cleanupRoomIfEmpty(roomId, stopGameLoop);
  broadcastRoomsList();
}

// Heartbeat aplicacional para medir latencia (RTT) e detectar clientes inativos
setInterval(() => {
  const now = Date.now();
  for (const [id, sock] of io.sockets.sockets) {
    if (sock.lastPongAt && now - sock.lastPongAt > 12000) {
      console.warn(`[HEARTBEAT] Cliente inativo encerrado: ${id}`);
      sock.disconnect(true);
      continue;
    }
    sock.emit('ping_check', { sentAt: now });
  }
}, 3000);

io.on('connection', (socket) => {
  socket.lastPongAt = Date.now();
  console.log(`[LOG] Conectado: ${socket.id}`);
  socket.emit('rooms_list', getRoomsSummary());

  socket.on('pong_check', (payload) => {
    socket.lastPongAt = Date.now();
    if (payload && typeof payload.sentAt === 'number') {
      const rtt = Math.max(0, Date.now() - payload.sentAt);
      socket.emit('latency_update', { rttMs: rtt });
    }
  });

  socket.on('join_room', (rawData) => {
    try {
      if (!rawData || typeof rawData !== 'object') {
        return rejectAction(socket, 'Payload invalido ao entrar na sala.');
      }
      const roomId = typeof rawData.roomId === 'string' ? rawData.roomId.trim() : '';
      const nickRaw = typeof rawData.nickname === 'string' ? rawData.nickname.trim() : '';
      const nickname = nickRaw ? nickRaw.slice(0, 20) : `User_${socket.id.slice(0, 4)}`;
      const token = typeof rawData.token === 'string' ? rawData.token : null;

      if (!roomId || roomId.length > 30) {
        return rejectAction(socket, 'Codigo de sala invalido.');
      }

      const { room, reconnected, token: issuedToken } = assignOrReconnect(
        roomId,
        socket,
        nickname,
        token,
        finalizePlayerRemoval
      );

      socket.emit('room_joined', {
        roomId,
        role: socket.role,
        slot: socket.slot,
        nickname: socket.nickname,
        token: issuedToken,
        reconnected,
        chat: room.chat,
        state: room.state
      });

      console.log(
        `[LOG] ${socket.id} (${socket.nickname}) ${reconnected ? 'reconectou' : 'entrou'} na sala "${roomId}" como ${socket.role}.`
      );

      if (room.p1 && room.p2) {
        startGameLoop(roomId);
      } else {
        room.state.status = 'waiting';
        io.to(roomId).emit('status_change', {
          status: 'waiting',
          sessionWins: room.state.sessionWins
        });
      }
      broadcastRoomsList();
    } catch (err) {
      console.error('[ERRO] join_room:', err.message);
      rejectAction(socket, 'Erro interno ao entrar na sala.');
    }
  });

  socket.on('player_input', (rawData) => {
    try {
      const room = socket.roomId ? rooms[socket.roomId] : null;
      if (!room) return rejectAction(socket, 'Voce nao esta em uma sala.');
      const res = validateAndApplyInput(room.state, socket.slot, rawData);
      if (!res.ok) return rejectAction(socket, res.reason);
    } catch (err) {
      console.error('[ERRO] player_input:', err.message);
      rejectAction(socket, 'Erro ao processar jogada.');
    }
  });

  socket.on('chat_message', (rawData) => {
    try {
      if (!rawData || typeof rawData.text !== 'string' || !socket.roomId) return;
      const entry = appendChatMessage(socket.roomId, socket.nickname || socket.role, rawData.text);
      if (entry) {
        io.to(socket.roomId).emit('chat_message', entry);
      }
    } catch (err) {
      console.error('[ERRO] chat_message:', err.message);
    }
  });

  socket.on('request_rematch', () => {
    try {
      const room = socket.roomId ? rooms[socket.roomId] : null;
      if (!room) return rejectAction(socket, 'Sala nao encontrada.');
      if (room.state.status !== 'game_over') {
        return rejectAction(socket, 'Revanche disponivel apenas ao fim da partida.');
      }
      if (socket.slot !== 'p1' && socket.slot !== 'p2') {
        return rejectAction(socket, 'Apenas jogadores podem pedir revanche.');
      }

      const started = applyRematchVote(room.state, socket.slot);
      io.to(socket.roomId).emit('rematch_status', { rematchVotes: room.state.rematchVotes });

      if (started && room.p1 && room.p2) {
        startGameLoop(socket.roomId);
        broadcastRoomsList();
      }
    } catch (err) {
      console.error('[ERRO] request_rematch:', err.message);
      rejectAction(socket, 'Erro ao processar revanche.');
    }
  });

  socket.on('disconnect', () => {
    const roomId = socket.roomId;
    const slot = socket.slot;
    console.log(`[LOG] Desconectado: ${socket.id} (${socket.role || 'sem papel'})`);

    if (!roomId || !rooms[roomId]) return;
    const room = rooms[roomId];

    if (slot === 'p1' || slot === 'p2') {
      room[slot] = null;
      stopGameLoop(room);
      room.state.p1.move = 0;
      room.state.p2.move = 0;

      // Janela de tolerancia para reconexao apos reload da pagina
      room.pendingTimers[slot] = setTimeout(() => {
        finalizePlayerRemoval(roomId, slot);
      }, GAME_CONFIG.reconnectGraceMs);

      io.to(roomId).emit('status_change', {
        status: 'waiting',
        message: `${socket.role} desconectou. Aguardando reconexao (${GAME_CONFIG.reconnectGraceMs / 1000}s)...`,
        sessionWins: room.state.sessionWins
      });
    } else {
      room.spectators = room.spectators.filter((id) => id !== socket.id);
      cleanupRoomIfEmpty(roomId, stopGameLoop);
    }

    broadcastRoomsList();
  });
});

process.on('uncaughtException', (err) => console.error('[CRITICO]', err));
process.on('unhandledRejection', (err) => console.error('[CRITICO]', err));

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});