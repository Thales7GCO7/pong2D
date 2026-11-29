const { GAME_CONFIG } = require('./config');

function createRoundState(existingWins = { p1: 0, p2: 0 }) {
  return {
    version: 1,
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

function resetBall(state, serveDirection = 1) {
  state.ball.x = GAME_CONFIG.width / 2 - GAME_CONFIG.ballSize / 2;
  state.ball.y = GAME_CONFIG.height / 2 - GAME_CONFIG.ballSize / 2;
  state.ball.vx = GAME_CONFIG.ballSpeed * serveDirection;
  state.ball.vy = (Math.random() > 0.5 ? 1 : -1) * GAME_CONFIG.ballSpeed;
}

function validateAndApplyInput(state, playerSlot, payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, reason: 'Payload de movimento invalido.' };
  }
  if (state.status !== 'playing') {
    return { ok: false, reason: 'A partida nao esta em andamento.' };
  }
  if (playerSlot !== 'p1' && playerSlot !== 'p2') {
    return { ok: false, reason: 'Espectadores nao podem mover raquetes.' };
  }
  const direction = payload.direction;
  if (direction !== -1 && direction !== 0 && direction !== 1) {
    return { ok: false, reason: 'Direcao invalida (-1, 0 ou 1).' };
  }

  state[playerSlot].move = direction;
  return { ok: true };
}

function stepPhysics(state) {
  state.version++;

  const hitMargin = GAME_CONFIG.paddleHitMargin ?? 2;
  const prevBallX = state.ball.x;
  const prevBallY = state.ball.y;

  state.p1.y += state.p1.move * GAME_CONFIG.paddleSpeed;
  state.p2.y += state.p2.move * GAME_CONFIG.paddleSpeed;

  state.p1.y = Math.max(0, Math.min(GAME_CONFIG.height - GAME_CONFIG.paddleHeight, state.p1.y));
  state.p2.y = Math.max(0, Math.min(GAME_CONFIG.height - GAME_CONFIG.paddleHeight, state.p2.y));

  state.ball.x += state.ball.vx;
  state.ball.y += state.ball.vy;

  // Teto e chão
  if (state.ball.y <= 0) {
    state.ball.y = 0;
    state.ball.vy = Math.abs(state.ball.vy);
  } else if (state.ball.y + GAME_CONFIG.ballSize >= GAME_CONFIG.height) {
    state.ball.y = GAME_CONFIG.height - GAME_CONFIG.ballSize;
    state.ball.vy = -Math.abs(state.ball.vy);
  }

  // Raquete 1 (esquerda)
  const p1Top = state.p1.y + hitMargin;
  const p1Bottom = state.p1.y + GAME_CONFIG.paddleHeight - hitMargin;
  const crossedP1Front =
    state.ball.vx < 0 &&
    prevBallX >= GAME_CONFIG.paddleWidth &&
    state.ball.x <= GAME_CONFIG.paddleWidth &&
    prevBallY + GAME_CONFIG.ballSize > p1Top &&
    prevBallY < p1Bottom;

  if (
    crossedP1Front &&
    state.ball.y + GAME_CONFIG.ballSize >= p1Top &&
    state.ball.y <= p1Bottom
  ) {
    state.ball.x = GAME_CONFIG.paddleWidth;
    state.ball.vx = Math.abs(state.ball.vx);
  }

  // Raquete 2 (direita)
  const rightPaddleX = GAME_CONFIG.width - GAME_CONFIG.paddleWidth;
  const p2Top = state.p2.y + hitMargin;
  const p2Bottom = state.p2.y + GAME_CONFIG.paddleHeight - hitMargin;
  const crossedP2Front =
    state.ball.vx > 0 &&
    prevBallX + GAME_CONFIG.ballSize <= rightPaddleX &&
    state.ball.x + GAME_CONFIG.ballSize >= rightPaddleX &&
    prevBallY + GAME_CONFIG.ballSize > p2Top &&
    prevBallY < p2Bottom;

  if (
    crossedP2Front &&
    state.ball.y + GAME_CONFIG.ballSize >= p2Top &&
    state.ball.y <= p2Bottom
  ) {
    state.ball.x = rightPaddleX - GAME_CONFIG.ballSize;
    state.ball.vx = -Math.abs(state.ball.vx);
  }

  // Pontuação
  if (state.ball.x + GAME_CONFIG.ballSize < 0) {
    state.score.p2++;
    resetBall(state, -1);
  } else if (state.ball.x > GAME_CONFIG.width) {
    state.score.p1++;
    resetBall(state, 1);
  }

  if (state.score.p1 >= GAME_CONFIG.winScore || state.score.p2 >= GAME_CONFIG.winScore) {
    const winnerSlot = state.score.p1 >= GAME_CONFIG.winScore ? 'p1' : 'p2';
    state.sessionWins[winnerSlot]++;
    state.status = 'game_over';
    return {
      gameOver: true,
      winnerSlot,
      winnerRole: winnerSlot === 'p1' ? 'Jogador 1' : 'Jogador 2'
    };
  }

  return { gameOver: false };
}

function applyRematchVote(state, playerSlot) {
  if (state.status !== 'game_over') return false;
  if (playerSlot !== 'p1' && playerSlot !== 'p2') return false;

  state.rematchVotes[playerSlot] = true;
  if (state.rematchVotes.p1 && state.rematchVotes.p2) {
    const savedWins = { ...state.sessionWins };
    const next = createRoundState(savedWins);
    next.status = 'playing';
    Object.assign(state, next);
    return true;
  }
  return false;
}

module.exports = {
  createRoundState,
  validateAndApplyInput,
  stepPhysics,
  applyRematchVote
};