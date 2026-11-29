const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createRoundState,
  validateAndApplyInput,
  stepPhysics,
  applyRematchVote
} = require('../src/gameEngine');
const { GAME_CONFIG } = require('../src/config');

test('Rejeita input quando partida nao esta em andamento', () => {
  const state = createRoundState();
  const res = validateAndApplyInput(state, 'p1', { direction: 1 });
  assert.equal(res.ok, false);
});

test('Rejeita direcao invalida e aceita direcao valida durante partida', () => {
  const state = createRoundState();
  state.status = 'playing';

  const invalid = validateAndApplyInput(state, 'p1', { direction: 99 });
  assert.equal(invalid.ok, false);
  assert.equal(state.p1.move, 0);

  const valid = validateAndApplyInput(state, 'p1', { direction: -1 });
  assert.equal(valid.ok, true);
  assert.equal(state.p1.move, -1);
});

test('Pontua quando a bola passa da raquete direita e encerra aos 5 pontos', () => {
  const state = createRoundState();
  state.status = 'playing';
  state.score.p1 = 4;
  state.ball.x = GAME_CONFIG.width + 5;
  state.ball.y = 100;
  state.ball.vx = 5;
  state.ball.vy = 0;

  const outcome = stepPhysics(state);
  assert.equal(state.score.p1, 5);
  assert.equal(outcome.gameOver, true);
  assert.equal(outcome.winnerRole, 'Jogador 1');
  assert.equal(state.sessionWins.p1, 1);
  assert.equal(state.status, 'game_over');
});

test('Revanche reinicia placar da rodada preservando vitorias da sessao', () => {
  const state = createRoundState({ p1: 2, p2: 1 });
  state.status = 'game_over';
  state.score = { p1: 5, p2: 3 };

  applyRematchVote(state, 'p1');
  assert.equal(state.status, 'game_over');

  const restarted = applyRematchVote(state, 'p2');
  assert.equal(restarted, true);
  assert.equal(state.status, 'playing');
  assert.deepEqual(state.score, { p1: 0, p2: 0 });
  assert.deepEqual(state.sessionWins, { p1: 2, p2: 1 });
});