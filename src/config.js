const GAME_CONFIG = {
  width: 800,
  height: 400,
  paddleWidth: 10,
  paddleHeight: 80,
  ballSize: 10,
  paddleSpeed: 8,
  ballSpeed: 5,
  winScore: 5,
  fps: 30,
  reconnectGraceMs: 25000, // Tempo para retomar papel ao recarregar a pagina
  paddleHitMargin: 4
};

module.exports = { GAME_CONFIG };