const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const GAME_CONFIG = {
    width: 1000,
    height: 600,
    paddleWidth: 10,
    paddleHeight: 80,
    ballSize: 10,
    paddleSpeed: 10,
    ballSpeed: 5,
    winScore: 5,
    fps: 60
};

// Estrutura em memória para salas e partidas simultâneas
const rooms = {};

function createRoundState(existingWins = { p1: 0, p2: 0 }) {
    return {
        p1: { y: GAME_CONFIG.height / 2 - GAME_CONFIG.paddleHeight / 2, move: 0 },
        p2: { y: GAME_CONFIG.height / 2 - GAME_CONFIG.paddleHeight / 2, move: 0 },
        ball: {
            x: GAME_CONFIG.width / 2 - GAME_CONFIG.ballSize / 2,
            y: GAME_CONFIG.height / 2 - GAME_CONFIG.ballSize / 2,
            vx: GAME_CONFIG.ballSpeed,
            vy: GAME_CONFIG.ballSpeed
        },
        score: { p1: 0, p2: 0 },
        sessionWins: { ...existingWins },
        status: 'waiting', // 'waiting' | 'playing' | 'game_over' | 'opponent_disconnected'
        rematchVotes: { p1: false, p2: false }
    };
}

function stopGameLoop(room) {
    if (room && room.loop) {
        clearInterval(room.loop);
        room.loop = null;
    }
}

function resetBall(state, serveDirection = 1) {
    state.ball.x = GAME_CONFIG.width / 2 - GAME_CONFIG.ballSize / 2;
    state.ball.y = GAME_CONFIG.height / 2 - GAME_CONFIG.ballSize / 2;
    state.ball.vx = GAME_CONFIG.ballSpeed * serveDirection;
    state.ball.vy = (Math.random() > 0.5 ? 1 : -1) * GAME_CONFIG.ballSpeed;
}

function getRoomsSummary() {
    return Object.entries(rooms).map(([roomId, room]) => {
        const playerCount = (room.p1 ? 1 : 0) + (room.p2 ? 1 : 0);
        return {
            roomId,
            players: playerCount,
            spectators: room.spectators.length,
            status: room.state.status
        };
    });
}

function broadcastRoomsList() {
    io.emit('rooms_list', getRoomsSummary());
}

function startGameLoop(roomId) {
    const room = rooms[roomId];
    if (!room || room.loop) return;

    room.state.status = 'playing';
    room.state.rematchVotes = { p1: false, p2: false };

    io.to(roomId).emit('status_change', {
        status: 'playing',
        message: 'Partida em andamento! Primeiro a 5 pontos vence.',
        sessionWins: room.state.sessionWins
    });

    room.loop = setInterval(() => {
        if (!rooms[roomId] || !room.p1 || !room.p2) {
            stopGameLoop(room);
            return;
        }

        const state = room.state;

        // 1. Atualiza raquetes a partir do input validado
        state.p1.y += state.p1.move * GAME_CONFIG.paddleSpeed;
        state.p2.y += state.p2.move * GAME_CONFIG.paddleSpeed;

        state.p1.y = Math.max(0, Math.min(GAME_CONFIG.height - GAME_CONFIG.paddleHeight, state.p1.y));
        state.p2.y = Math.max(0, Math.min(GAME_CONFIG.height - GAME_CONFIG.paddleHeight, state.p2.y));

        // 2. Atualiza posição da bola
        state.ball.x += state.ball.vx;
        state.ball.y += state.ball.vy;

        // 3. Colisão com teto e chão
        if (state.ball.y <= 0) {
            state.ball.y = 0;
            state.ball.vy *= -1;
        } else if (state.ball.y + GAME_CONFIG.ballSize >= GAME_CONFIG.height) {
            state.ball.y = GAME_CONFIG.height - GAME_CONFIG.ballSize;
            state.ball.vy *= -1;
        }

        // 4. Colisão com Raquete 1 (esquerda)
        if (
            state.ball.vx < 0 &&
            state.ball.x <= GAME_CONFIG.paddleWidth &&
            state.ball.x + GAME_CONFIG.ballSize >= 0 &&
            state.ball.y + GAME_CONFIG.ballSize >= state.p1.y &&
            state.ball.y <= state.p1.y + GAME_CONFIG.paddleHeight
        ) {
            state.ball.x = GAME_CONFIG.paddleWidth;
            state.ball.vx = Math.abs(state.ball.vx);
        }

        // 5. Colisão com Raquete 2 (direita)
        const rightPaddleX = GAME_CONFIG.width - GAME_CONFIG.paddleWidth;
        if (
            state.ball.vx > 0 &&
            state.ball.x + GAME_CONFIG.ballSize >= rightPaddleX &&
            state.ball.x <= GAME_CONFIG.width &&
            state.ball.y + GAME_CONFIG.ballSize >= state.p2.y &&
            state.ball.y <= state.p2.y + GAME_CONFIG.paddleHeight
        ) {
            state.ball.x = rightPaddleX - GAME_CONFIG.ballSize;
            state.ball.vx = -Math.abs(state.ball.vx);
        }

        // 6. Pontuação
        if (state.ball.x + GAME_CONFIG.ballSize < 0) {
            state.score.p2++;
            resetBall(state, -1);
        } else if (state.ball.x > GAME_CONFIG.width) {
            state.score.p1++;
            resetBall(state, 1);
        }

        // 7. Condição de vitória (5 pontos)
        if (state.score.p1 >= GAME_CONFIG.winScore || state.score.p2 >= GAME_CONFIG.winScore) {
            stopGameLoop(room);
            state.status = 'game_over';

            const winnerRole = state.score.p1 >= GAME_CONFIG.winScore ? 'Jogador 1' : 'Jogador 2';
            if (winnerRole === 'Jogador 1') {
                state.sessionWins.p1++;
            } else {
                state.sessionWins.p2++;
            }

            io.to(roomId).emit('game_update', state);
            io.to(roomId).emit('game_over', {
                winner: winnerRole,
                score: state.score,
                sessionWins: state.sessionWins
            });
            console.log(`[LOG] Fim da partida na sala ${roomId}. Vencedor: ${winnerRole}`);
            broadcastRoomsList();
            return;
        }

        // 8. Difunde o estado atualizado para todos na sala
        io.to(roomId).emit('game_update', state);
    }, 1000 / GAME_CONFIG.fps);
}

function rejectAction(socket, reason, detail = '') {
    console.warn(`[LOG] Jogada/ação rejeitada (${socket.id}): ${reason} ${detail}`);
    socket.emit('action_rejected', { message: reason });
}

io.on('connection', (socket) => {
    console.log(`[LOG] Novo usuário conectado: ${socket.id}`);
    socket.emit('rooms_list', getRoomsSummary());

    socket.on('list_rooms', () => {
        socket.emit('rooms_list', getRoomsSummary());
    });

    socket.on('join_room', (rawData) => {
        try {
            if (!rawData || typeof rawData !== 'object') {
                return rejectAction(socket, 'Payload inválido ao entrar na sala.');
            }

            const roomId = typeof rawData.roomId === 'string' ? rawData.roomId.trim() : '';
            const nicknameRaw = typeof rawData.nickname === 'string' ? rawData.nickname.trim() : '';
            const nickname = nicknameRaw ? nicknameRaw.slice(0, 20) : `Usuário_${socket.id.slice(0, 4)}`;

            if (!roomId || roomId.length > 30) {
                return rejectAction(socket, 'Código da sala inválido (use entre 1 e 30 caracteres).');
            }

            // Se o socket já estava em outra sala, limpa antes de entrar na nova
            if (socket.roomId && rooms[socket.roomId]) {
                handleLeaveOrDisconnect(socket, false);
            }

            if (!rooms[roomId]) {
                rooms[roomId] = {
                    p1: null,
                    p2: null,
                    names: { p1: null, p2: null },
                    spectators: [],
                    state: createRoundState(),
                    loop: null
                };
            }

            const room = rooms[roomId];
            socket.join(roomId);

            let role = 'Espectador';
            if (!room.p1) {
                room.p1 = socket.id;
                room.names.p1 = nickname;
                role = 'Jogador 1';
            } else if (!room.p2) {
                room.p2 = socket.id;
                room.names.p2 = nickname;
                role = 'Jogador 2';
            } else {
                room.spectators.push(socket.id);
                role = 'Espectador';
            }

            socket.roomId = roomId;
            socket.role = role;
            socket.nickname = nickname;

            socket.emit('room_joined', {
                roomId,
                role,
                nickname,
                names: room.names,
                state: room.state
            });

            console.log(`[LOG] Conexão ${socket.id} (${nickname}) entrou na sala "${roomId}" como ${role}.`);

            if (room.p1 && room.p2) {
                startGameLoop(roomId);
            } else {
                room.state.status = 'waiting';
                io.to(roomId).emit('status_change', {
                    status: 'waiting',
                    message: 'Aguardando oponente...',
                    sessionWins: room.state.sessionWins
                });
            }

            broadcastRoomsList();
        } catch (err) {
            console.error(`[ERRO] Falha em join_room (${socket.id}):`, err.message);
            rejectAction(socket, 'Erro interno ao processar entrada na sala.');
        }
    });

    socket.on('player_input', (rawData) => {
        try {
            if (!rawData || typeof rawData !== 'object') {
                return rejectAction(socket, 'Formato de movimento inválido.');
            }

            const roomId = socket.roomId;
            const room = roomId ? rooms[roomId] : null;

            if (!room) {
                return rejectAction(socket, 'Você não está em uma sala ativa.');
            }

            if (room.state.status !== 'playing') {
                return rejectAction(socket, 'A partida não está em andamento.');
            }

            const isP1 = socket.id === room.p1;
            const isP2 = socket.id === room.p2;

            if (!isP1 && !isP2) {
                return rejectAction(socket, 'Espectadores não podem movimentar raquetes.');
            }

            const direction = rawData.direction;
            if (direction !== -1 && direction !== 0 && direction !== 1) {
                return rejectAction(socket, 'Direção inválida. Use -1 (subir), 1 (descer) ou 0 (parar).');
            }

            if (isP1) {
                room.state.p1.move = direction;
            } else if (isP2) {
                room.state.p2.move = direction;
            }
        } catch (err) {
            console.error(`[ERRO] Falha em player_input (${socket.id}):`, err.message);
            rejectAction(socket, 'Erro ao processar comando de movimento.');
        }
    });

    socket.on('request_rematch', () => {
        try {
            const roomId = socket.roomId;
            const room = roomId ? rooms[roomId] : null;

            if (!room) {
                return rejectAction(socket, 'Sala não encontrada para revanche.');
            }

            if (room.state.status !== 'game_over') {
                return rejectAction(socket, 'A revanche só pode ser solicitada ao final da partida.');
            }

            if (socket.id !== room.p1 && socket.id !== room.p2) {
                return rejectAction(socket, 'Apenas os jogadores ativos podem solicitar revanche.');
            }

            if (socket.id === room.p1) {
                room.state.rematchVotes.p1 = true;
            } else if (socket.id === room.p2) {
                room.state.rematchVotes.p2 = true;
            }

            console.log(`[LOG] ${socket.role} (${socket.id}) pediu revanche na sala "${roomId}".`);

            io.to(roomId).emit('rematch_status', {
                rematchVotes: room.state.rematchVotes
            });

            // Inicia nova partida assim que ambos os jogadores aceitarem
            if (room.state.rematchVotes.p1 && room.state.rematchVotes.p2 && room.p1 && room.p2) {
                const savedWins = { ...room.state.sessionWins };
                room.state = createRoundState(savedWins);
                console.log(`[LOG] Revanche iniciada na sala "${roomId}". Placar da sessão:`, savedWins);
                startGameLoop(roomId);
                broadcastRoomsList();
            }
        } catch (err) {
            console.error(`[ERRO] Falha em request_rematch (${socket.id}):`, err.message);
            rejectAction(socket, 'Erro ao processar pedido de revanche.');
        }
    });

    function handleLeaveOrDisconnect(sock, isDisconnect = true) {
        const roomId = sock.roomId;
        if (!roomId || !rooms[roomId]) return;

        const room = rooms[roomId];
        const wasP1 = room.p1 === sock.id;
        const wasP2 = room.p2 === sock.id;

        if (wasP1) {
            room.p1 = null;
            room.names.p1 = null;
        } else if (wasP2) {
            room.p2 = null;
            room.names.p2 = null;
        } else {
            room.spectators = room.spectators.filter((id) => id !== sock.id);
        }

        if (isDisconnect) {
            console.log(`[LOG] Desconexão: ${sock.id} (${sock.nickname || 'sem apelido'}) saiu da sala "${roomId}".`);
        }

        // Se um dos jogadores saiu, encerra/pausa o loop imediatamente e notifica a sala
        if (wasP1 || wasP2) {
            stopGameLoop(room);
            room.state.p1.move = 0;
            room.state.p2.move = 0;
            room.state.rematchVotes = { p1: false, p2: false };
            room.state.status = 'opponent_disconnected';

            io.to(roomId).emit('opponent_disconnected', {
                disconnectedRole: wasP1 ? 'Jogador 1' : 'Jogador 2',
                status: 'opponent_disconnected',
                message: 'Oponente desconectado. Partida encerrada/pausada.',
                sessionWins: room.state.sessionWins
            });
        }

        // Remove sala vazia da memória para liberar recursos
        if (!room.p1 && !room.p2 && room.spectators.length === 0) {
            stopGameLoop(room);
            delete rooms[roomId];
            console.log(`[LOG] Sala "${roomId}" removida da memória (sem participantes).`);
        }

        sock.leave(roomId);
        sock.roomId = null;
        sock.role = null;
        broadcastRoomsList();
    }

    socket.on('disconnect', () => {
        handleLeaveOrDisconnect(socket, true);
    });
});

// Proteção global para erros inesperados não derrubarem o processo
process.on('uncaughtException', (err) => {
    console.error('[ERRO CRÍTICO] uncaughtException:', err);
});

process.on('unhandledRejection', (reason) => {
    console.error('[ERRO CRÍTICO] unhandledRejection:', reason);
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Pong 2D rodando em http://localhost:${PORT}`);
});