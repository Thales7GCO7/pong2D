const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const rooms = {};

const GAME_CONFIG = {
    width: 800,
    height: 400,
    paddleWidth: 10,
    paddleHeight: 80,
    ballSize: 10,
    paddleSpeed: 8,
    ballSpeed: 5,
    fps: 30
};

function createGameState() {
    return {
        p1: { y: GAME_CONFIG.height / 2 - GAME_CONFIG.paddleHeight / 2, move: 0 },
        p2: { y: GAME_CONFIG.height / 2 - GAME_CONFIG.paddleHeight / 2, move: 0 },
        ball: { 
            x: GAME_CONFIG.width / 2, 
            y: GAME_CONFIG.height / 2, 
            vx: GAME_CONFIG.ballSpeed, 
            vy: GAME_CONFIG.ballSpeed 
        },
        score: { p1: 0, p2: 0 },
        status: 'waiting'
    };
}

function startGameLoop(roomId) {
    const room = rooms[roomId];
    if (room.loop) return;

    room.state.status = 'playing';

    
    room.loop = setInterval(() => {
        const state = room.state;

        
        state.p1.y += state.p1.move * GAME_CONFIG.paddleSpeed;
        state.p2.y += state.p2.move * GAME_CONFIG.paddleSpeed;

        
        state.p1.y = Math.max(0, Math.min(GAME_CONFIG.height - GAME_CONFIG.paddleHeight, state.p1.y));
        state.p2.y = Math.max(0, Math.min(GAME_CONFIG.height - GAME_CONFIG.paddleHeight, state.p2.y));

        
        state.ball.x += state.ball.vx;
        state.ball.y += state.ball.vy;

        
        if (state.ball.y <= 0 || state.ball.y + GAME_CONFIG.ballSize >= GAME_CONFIG.height) {
            state.ball.vy *= -1;
        }

        
        if (state.ball.x <= GAME_CONFIG.paddleWidth && 
            state.ball.y + GAME_CONFIG.ballSize >= state.p1.y && 
            state.ball.y <= state.p1.y + GAME_CONFIG.paddleHeight) {
            state.ball.vx *= -1;
            state.ball.x = GAME_CONFIG.paddleWidth;
        }

        
        if (state.ball.x + GAME_CONFIG.ballSize >= GAME_CONFIG.width - GAME_CONFIG.paddleWidth && 
            state.ball.y + GAME_CONFIG.ballSize >= state.p2.y && 
            state.ball.y <= state.p2.y + GAME_CONFIG.paddleHeight) {
            state.ball.vx *= -1;
            state.ball.x = GAME_CONFIG.width - GAME_CONFIG.paddleWidth - GAME_CONFIG.ballSize;
        }

        if (state.ball.x < 0) {
            state.score.p2++;
            resetBall(state);
        } else if (state.ball.x > GAME_CONFIG.width) {
            state.score.p1++;
            resetBall(state);
        }

        io.to(roomId).emit('game_update', state);

        if (state.score.p1 >= 5 || state.score.p2 >= 5) {
            clearInterval(room.loop);
            room.loop = null;
            state.status = 'game_over';
            io.to(roomId).emit('game_over', { 
                winner: state.score.p1 >= 5 ? 'Jogador 1' : 'Jogador 2' 
            });
        }

    }, 1000 / GAME_CONFIG.fps);
}

function resetBall(state) {
    state.ball.x = GAME_CONFIG.width / 2;
    state.ball.y = GAME_CONFIG.height / 2;
    state.ball.vx *= -1;
}

io.on('connection', (socket) => {
    console.log(`[LOG] Novo usuário conectado: ${socket.id}`);

    socket.on('join_room', (data) => {
        const roomId = data.roomId;
        
        socket.join(roomId); 

        if (!rooms[roomId]) {
            rooms[roomId] = { p1: null, 
                p2: null, 
                spectators: [],
                state: createGameState(),
                loop: null
            };
        }

        const room = rooms[roomId];
        let role = '';

        if (!room.p1) {
            room.p1 = socket.id;
            role = 'Jogador 1';
        } else if (!room.p2) {
            room.p2 = socket.id;
            role = 'Jogador 2';
        } else {
            room.spectators.push(socket.id);
            role = 'Espectador';
        }

        socket.roomId = roomId;
        socket.role = role;

        socket.emit('room_joined', { roomId: roomId, role: role });
        
        console.log(`[LOG] Usuário ${socket.id} entrou na sala ${roomId} como ${role}`);

        if (room.p1 && room.p2) {
            startGameLoop(roomId);
        }

        socket.on('player_input', (data) => {
            const room = rooms[socket.roomId];
            if (!room || room.state.status !== 'playing') return;

            if (socket.id === room.p1) {
                room.state.p1.move = data.direction;
            } else if (socket.id === room.p2) {
                room.state.p2.move = data.direction;
            }
            });
        });

        socket.on('disconnect', () => {
            console.log(`[LOG] Usuário desconectado: ${socket.id}`);
            if (socket.roomId && rooms[socket.roomId]) {
                const room = rooms[socket.roomId];
                if (room.p1 === socket.id) room.p1 = null;
                else if (room.p2 === socket.id) room.p2 = null;
                else room.spectators = room.spectators.filter(id => id !== socket.id);
            }
        });
});

const PORT = 3000;
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});