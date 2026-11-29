const socket = io();

const CFG = { w: 800, h: 400, pw: 10, ph: 80, bs: 10 };
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const appState = {
  roomId: null,
  role: null,
  status: 'waiting',
  game: null,
  pollingEnabled: false,
  pollingTimer: null,
  pollingReqs: 0,
  lastWsUpdateAt: 0,
  lastPollingUpdateAt: 0,
  pollingLagMs: 0
};

const fpsCounter = {
  frames: 0,
  lastSampleTime: performance.now(),
  value: 0
};

function updateFps() {
  fpsCounter.frames++;
  const now = performance.now();
  const elapsed = now - fpsCounter.lastSampleTime;
  if (elapsed >= 500) {
    fpsCounter.value = Math.round((fpsCounter.frames * 1000) / elapsed);
    fpsCounter.frames = 0;
    fpsCounter.lastSampleTime = now;
  }
}

function showError(msg) {
  const el = document.getElementById('errBox');
  el.textContent = msg;
  el.style.display = 'block';
  setTimeout(() => (el.style.display = 'none'), 3500);
}

function getStoredToken(roomId) {
  return sessionStorage.getItem(`pong_token_${roomId}`) || null;
}

function saveStoredToken(roomId, token) {
  if (roomId && token) sessionStorage.setItem(`pong_token_${roomId}`, token);
}

// --- RENDERIZACAO ---
function render(state) {

  updateFps();

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, CFG.w, CFG.h);

  ctx.strokeStyle = '#1f2937';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(CFG.w / 2, 0);
  ctx.lineTo(CFG.w / 2, CFG.h);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`FPS: ${fpsCounter.value}`, 18, 22);

  if (!state) return;

  ctx.fillStyle = '#fff';
  ctx.fillRect(0, state.p1.y, CFG.pw, CFG.ph);
  ctx.fillRect(CFG.w - CFG.pw, state.p2.y, CFG.pw, CFG.ph);
  ctx.fillRect(state.ball.x, state.ball.y, CFG.bs, CFG.bs);

  document.getElementById('hudScore').textContent = `Placar: ${state.score.p1} x ${state.score.p2}`;
  document.getElementById('hudWins').textContent = `Sessao: ${state.sessionWins.p1} x ${state.sessionWins.p2}`;
}

function appendChatLine(msg) {
  const box = document.getElementById('chatMessages');
  const div = document.createElement('div');
  div.textContent = `[${msg.ts}] ${msg.sender}: ${msg.text}`;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

// --- COMUNICACAO & CONTROLES ---
function sendMove(direction) {
  if (appState.pollingEnabled) return;
  if (appState.role !== 'Jogador 1' && appState.role !== 'Jogador 2') return;
  if (appState.status !== 'playing') return;
  socket.emit('player_input', { direction });
}

function joinRoom(presetId = null) {
  const roomId = (presetId || document.getElementById('roomInput').value).trim();
  const nickname = document.getElementById('nickInput').value.trim();
  if (!roomId) return showError('Informe o codigo da sala.');
  document.getElementById('roomInput').value = roomId;
  socket.emit('join_room', {
    roomId,
    nickname,
    token: getStoredToken(roomId)
  });
}

function setPollingMode(enabled) {
  appState.pollingEnabled = enabled;
  clearInterval(appState.pollingTimer);
  const btn = document.getElementById('togglePollingBtn');

  if (!enabled) {
    btn.textContent = 'Comparativo: Modo WS (Alternar p/ HTTP Polling)';
    document.getElementById('benchInfo').textContent = '';
    return;
  }

  btn.textContent = 'Comparativo: Modo HTTP Polling ATIVO (Voltar p/ WS)';
  appState.pollingReqs = 0;

  // Polling a cada 250ms para demonstrar atraso e contagem de requisicoes
  appState.pollingTimer = setInterval(async () => {
    if (!appState.roomId) return;
    const t0 = performance.now();
    try {
      const resp = await fetch(`/api/polling/state?roomId=${encodeURIComponent(appState.roomId)}`);
      const data = await resp.json();
      const rtt = Math.round(performance.now() - t0);
      appState.pollingReqs = data.requestsCount || appState.pollingReqs + 1;
      appState.pollingLagMs = Math.max(250 - 33, rtt);

      if (data.found && data.state) {
        appState.game = data.state;
        render(data.state);
      }
      document.getElementById('benchInfo').textContent =
        `Polling HTTP -> Requisicoes totais: ${appState.pollingReqs} | Atraso estimado vs WS (~33ms/tick): ~${appState.pollingLagMs} ms`;
    } catch (_) {
      // Ignora falha pontual no comparativo
    }
  }, 250);
}

// Eventos UI
document.getElementById('joinBtn').onclick = () => joinRoom();
document.getElementById('rematchBtn').onclick = () => {
  document.getElementById('rematchBtn').disabled = true;
  socket.emit('request_rematch');
};
document.getElementById('togglePollingBtn').onclick = () => setPollingMode(!appState.pollingEnabled);

function sendChat() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;
  socket.emit('chat_message', { text });
  input.value = '';
}
document.getElementById('sendChatBtn').onclick = sendChat;
document.getElementById('chatInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChat();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp') { e.preventDefault(); sendMove(-1); }
  if (e.key === 'ArrowDown') { e.preventDefault(); sendMove(1); }
});
document.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') sendMove(0);
});

// --- CONTROLE TOUCHSCREEN (CELULAR) ---
let lastTouchY = null;

function handleTouchStart(e) {
  if (appState.pollingEnabled) return;
  if (appState.role !== 'Jogador 1' && appState.role !== 'Jogador 2') return;
  if (appState.status !== 'playing') return;
  if (!e.touches || e.touches.length === 0) return;

  e.preventDefault();
  lastTouchY = e.touches[0].clientY;
}

function handleTouchMove(e) {
  if (appState.pollingEnabled) return;
  if (appState.role !== 'Jogador 1' && appState.role !== 'Jogador 2') return;
  if (appState.status !== 'playing') return;
  if (!e.touches || e.touches.length === 0 || lastTouchY === null) return;

  e.preventDefault();
  const currentY = e.touches[0].clientY;
  const deltaY = currentY - lastTouchY;
  const deadZone = 4; // Evita oscilação por micro-tremores do dedo

  if (deltaY < -deadZone) {
    sendMove(-1);
    lastTouchY = currentY;
  } else if (deltaY > deadZone) {
    sendMove(1);
    lastTouchY = currentY;
  }
}

function handleTouchEnd(e) {
  e.preventDefault();
  lastTouchY = null;
  sendMove(0);
}

canvas.style.touchAction = 'none';
canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });

// Eventos Socket.IO
socket.on('ping_check', (p) => socket.emit('pong_check', p));
socket.on('latency_update', (p) => {
  document.getElementById('hudPing').textContent = `Latencia: ${p.rttMs} ms`;
});

socket.on('rooms_list', (list) => {
  const el = document.getElementById('roomsList');
  if (!list || !list.length) {
    el.textContent = 'Nenhuma';
    return;
  }
  el.innerHTML = '';
  list.forEach((r) => {
    const b = document.createElement('button');
    b.textContent = `${r.roomId} (${r.players}/2)`;
    b.style.marginRight = '6px';
    b.onclick = () => joinRoom(r.roomId);
    el.appendChild(b);
  });
});

socket.on('room_joined', (data) => {
  appState.roomId = data.roomId;
  appState.role = data.role;
  appState.game = data.state;
  appState.status = data.state.status;
  if (data.token) saveStoredToken(data.roomId, data.token);

  document.getElementById('lobbyCard').style.display = 'none';
  document.getElementById('gameCard').style.display = 'block';
  document.getElementById('chatCard').style.display = 'block';
  document.getElementById('hudRoom').textContent = `Sala: ${data.roomId}`;
  document.getElementById('hudRole').textContent = `Papel: ${data.role} (${data.nickname})`;
  document.getElementById('touchPad').style.display =
    (data.role === 'Jogador 1' || data.role === 'Jogador 2') ? '' : 'none';

  const chatBox = document.getElementById('chatMessages');
  chatBox.innerHTML = '';
  (data.chat || []).forEach(appendChatLine);

  document.getElementById('statusBox').textContent =
    data.reconnected ? 'Papel retomado apos reconexao!' : 'Aguardando oponente...';
  render(data.state);
});

socket.on('status_change', (data) => {
  appState.status = data.status;
  if (data.sessionWins) {
    document.getElementById('hudWins').textContent = `Sessao: ${data.sessionWins.p1} x ${data.sessionWins.p2}`;
  }
  if (data.message) {
    document.getElementById('statusBox').textContent = data.message;
  } else if (data.status === 'playing') {
    document.getElementById('rematchBtn').style.display = 'none';
    document.getElementById('statusBox').textContent = 'Partida em andamento (primeiro a 5 pontos)';
  } else if (data.status === 'waiting') {
    document.getElementById('statusBox').textContent = 'Aguardando oponente...';
  }
});

socket.on('game_update', (state) => {
  if (appState.pollingEnabled) return;
  appState.lastWsUpdateAt = performance.now();
  appState.game = state;
  render(state);
});

socket.on('game_over', (data) => {
  appState.status = 'game_over';
  render({
    ...(appState.game || {}),
    score: data.score,
    sessionWins: data.sessionWins
  });
  document.getElementById('statusBox').textContent = `Fim de jogo! Vencedor: ${data.winner}`;
  if (appState.role === 'Jogador 1' || appState.role === 'Jogador 2') {
    const btn = document.getElementById('rematchBtn');
    btn.style.display = 'inline-block';
    btn.disabled = false;
  }
});

socket.on('rematch_status', (v) => {
  document.getElementById('statusBox').textContent =
    `Revanche -> J1: ${v.rematchVotes.p1 ? 'Aceitou' : 'Pendente'} | J2: ${v.rematchVotes.p2 ? 'Aceitou' : 'Pendente'}`;
});

socket.on('opponent_disconnected', (data) => {
  appState.status = 'opponent_disconnected';
  document.getElementById('rematchBtn').style.display = 'none';
  document.getElementById('statusBox').textContent =
    `Oponente desconectado (${data.disconnectedRole}).`;
});

socket.on('chat_message', appendChatLine);
socket.on('action_rejected', (d) => showError(d.message));