const socket = io();

const COLORS = [
  '#60a5fa', '#fb7185', '#34d399', '#fbbf24', '#a78bfa', '#2dd4bf', '#f472b6'
];

// 狀態
let state = {
  screen: 'home',
  isHost: false,
  myId: null,
  myNum: null,
  myAlive: true,
  myColor: COLORS[0],
  tasks: [],
  voted: false,
  phase: 'lobby',
  round: 1,
  mapW: 1400,
  mapH: 900,
  walls: [],
  zones: [],
  interactPoints: {},
  chars: [],
  ghostId: null,
  grace: false,
  activeTask: null,
  activePointId: null
};

const keys = {};
let joyInput = { dx: 0, dy: 0 };
let lastInputSent = { dx: 0, dy: 0 };

// 簡易提示音 (Web Audio API，無須外部素材)
function playBeep(freq = 660, duration = 0.25) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = 0.12;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) {}
}

// DOM
const screens = {
  home: document.getElementById('screen-home'),
  lobby: document.getElementById('screen-lobby'),
  game: document.getElementById('screen-game'),
  meeting: document.getElementById('screen-meeting'),
  announce: document.getElementById('screen-announce'),
  gameover: document.getElementById('screen-gameover')
};

function showScreen(name) {
  state.screen = name;
  Object.entries(screens).forEach(([k, el]) => {
    el.classList.toggle('active', k === name);
  });
}

// 首頁事件
document.getElementById('btn-open-join').onclick = () => {
  document.getElementById('join-panel').classList.toggle('hidden');
};
document.getElementById('btn-create').onclick = () => {
  const name = document.getElementById('input-name').value.trim();
  socket.emit('create_room', { name });
};
document.getElementById('btn-join').onclick = () => {
  const name = document.getElementById('input-name').value.trim();
  const code = document.getElementById('input-code').value.trim().toUpperCase();
  socket.emit('join_room', { code, name });
};
document.getElementById('btn-start').onclick = () => {
  socket.emit('start_game');
};
document.getElementById('btn-restart').onclick = () => {
  socket.emit('restart_game');
};

// 大廳顏色選擇器
const colorPicker = document.getElementById('color-picker');
COLORS.forEach(hex => {
  const dot = document.createElement('div');
  dot.className = 'color-dot';
  dot.style.background = hex;
  dot.onclick = () => socket.emit('select_color', { color: hex });
  colorPicker.appendChild(dot);
});

socket.on('connect', () => {
  state.myId = socket.id;
});

socket.on('error_msg', (msg) => {
  document.getElementById('home-error').textContent = msg;
  document.getElementById('lobby-error').textContent = msg;
  setTimeout(() => {
    document.getElementById('home-error').textContent = '';
    document.getElementById('lobby-error').textContent = '';
  }, 3000);
});

socket.on('lobby_update', (data) => {
  showScreen('lobby');
  state.isHost = data.hostId === state.myId;
  document.getElementById('lobby-code').textContent = data.code;
  document.getElementById('lobby-count').textContent = `${data.count} / 4`;

  const list = document.getElementById('lobby-players');
  list.innerHTML = '';
  data.players.forEach(p => {
    if (p.id === state.myId) state.myColor = p.color;
    const row = document.createElement('div');
    row.className = 'player-item';
    row.innerHTML = `<div class="player-swatch" style="background:${p.color}"></div><div>${p.name}</div>${p.isHost ? '<span class="host-tag">房主</span>' : ''}`;
    list.appendChild(row);
  });

  [...colorPicker.children].forEach((dot, i) => {
    dot.classList.toggle('selected', COLORS[i] === state.myColor);
  });

  const btnStart = document.getElementById('btn-start');
  if (state.isHost) {
    btnStart.classList.remove('hidden');
    btnStart.disabled = data.count !== 4;
    btnStart.textContent = data.count === 4 ? '開始遊戲' : `等待 4 位玩家加入 (${data.count}/4)`;
  } else {
    btnStart.classList.add('hidden');
  }
});

socket.on('private_state', (data) => {
  state.myNum = data.num;
  state.myAlive = data.alive;
  state.tasks = data.tasks || [];
  state.voted = !!data.voted;
  document.getElementById('hud-me').textContent = state.myAlive ? `你是 ${state.myNum} 號` : `${state.myNum} 號（已淘汰）`;
  document.getElementById('spectate-banner').classList.toggle('hidden', state.myAlive);
  renderTaskList();
});

socket.on('eliminated', ({ reason }) => {
  state.myAlive = false;
  closeTaskModal();
  document.getElementById('spectate-banner').textContent = `你被淘汰了（${reason}）— 觀戰模式`;
  document.getElementById('spectate-banner').classList.remove('hidden');
});

socket.on('phase_change', (data) => {
  state.phase = data.phase;
  closeTaskModal();

  if (data.phase === 'play') {
    state.round = data.round;
    state.mapW = data.mapW;
    state.mapH = data.mapH;
    state.walls = data.walls;
    state.zones = data.zones;
    state.interactPoints = data.interactPoints;
    document.getElementById('task-panel').classList.remove('hidden');
    document.getElementById('tag-banner').classList.add('hidden');
    document.getElementById('hud-phase').textContent = `第 ${data.round} 回合 • 自由活動`;
    document.getElementById('hud-timer').textContent = `${data.timer}s`;
    showScreen('game');
  } else if (data.phase === 'meeting' || data.phase === 'revote') {
    document.getElementById('meeting-title').textContent = data.isRevote ? '平票！重新投票' : '秘密會議';
    document.getElementById('meeting-sub').textContent = data.isRevote
      ? '最高票出現平手，請在 15 秒內於平票者中重新投票。'
      : '隱藏地圖中。請投票選出你懷疑的角色（不能投給自己）。';
    document.getElementById('meeting-timer').textContent = `${data.timer}s`;
    const failEl = document.getElementById('meeting-failed');
    if (data.failedNums && data.failedNums.length > 0) {
      failEl.textContent = `未完成任務淘汰：${data.failedNums.join('、')} 號`;
      failEl.classList.remove('hidden');
    } else {
      failEl.classList.add('hidden');
    }
    renderVoteGrid(data.aliveChars || []);
    showScreen('meeting');
  } else if (data.phase === 'announce') {
    const a = data.announce;
    document.getElementById('announce-victim').textContent = `今天被淘汰的是 ${a.victimNum} 號`;
    document.getElementById('announce-role').textContent = `${a.victimNum} 號的身分是 ${a.roleText}`;
    document.getElementById('announce-remain').textContent = `場上還有 ${a.remainHumans} 名玩家`;
    document.getElementById('announce-timer').textContent = data.timer;
    showScreen('announce');
  } else if (data.phase === 'tag') {
    state.mapW = data.mapW;
    state.mapH = data.mapH;
    state.walls = data.walls;
    state.zones = [];
    state.interactPoints = {};
    state.ghostId = data.ghostId;
    state.grace = data.grace;
    document.getElementById('task-panel').classList.add('hidden');
    document.getElementById('hud-phase').textContent = '最終階段 • 鬼抓人';
    document.getElementById('tag-banner').classList.remove('hidden');
    updateTagBanner(data.ghostId, data.grace);
    playBeep(520, 0.3);
    showScreen('game');
  }
});

socket.on('tag_swap', ({ ghostId, grace }) => {
  state.ghostId = ghostId;
  state.grace = grace;
  playBeep(880, 0.35);
  updateTagBanner(ghostId, grace);
});

function updateTagBanner(ghostId, grace) {
  const el = document.getElementById('tag-banner');
  if (!state.myAlive) {
    el.textContent = '觀戰中：兩名玩家進行最終鬼抓人';
    return;
  }
  const amGhost = ghostId === state.myId;
  if (amGhost) {
    el.textContent = grace ? '你是鬼！（2 秒緩衝，準備抓人）' : '你是鬼！快抓住藍色標記的對手';
    el.style.color = '#fb7185';
  } else {
    el.textContent = grace ? '你是逃跑者！（2 秒緩衝，快拉開距離）' : '你是逃跑者！躲避紅色標記的鬼';
    el.style.color = '#60a5fa';
  }
}

socket.on('world_state', (data) => {
  state.chars = data.chars || [];
  if (data.phase === 'play') {
    document.getElementById('hud-timer').textContent = `${data.timer}s`;
  } else if (data.phase === 'tag') {
    document.getElementById('hud-timer').textContent = `換鬼 ${data.swapTimer}s`;
    state.ghostId = data.ghostId;
    state.grace = data.grace;
    updateTagBanner(data.ghostId, data.grace);
  }
});

socket.on('timer_tick', (data) => {
  if (data.phase === 'meeting' || data.phase === 'revote') {
    document.getElementById('meeting-timer').textContent = `${data.timer}s`;
    document.getElementById('vote-status').textContent = state.voted
      ? `已完成投票 (${data.votedCount}/${data.totalVoters})`
      : `等待投票 (${data.votedCount}/${data.totalVoters})`;
  } else if (data.phase === 'announce') {
    document.getElementById('announce-timer').textContent = data.timer;
  }
});

socket.on('task_feedback', ({ ok, msg }) => {
  const el = document.getElementById('modal-task-msg');
  el.textContent = msg;
  el.style.color = ok ? '#34d399' : '#fb7185';
  if (ok) {
    playBeep(740, 0.15);
    setTimeout(closeTaskModal, 700);
  }
});

socket.on('game_over', ({ winnerNum, text }) => {
  document.getElementById('gameover-title').textContent = winnerNum ? `${winnerNum} 號獲勝！` : '遊戲結束';
  document.getElementById('gameover-text').textContent = text;
  document.getElementById('btn-restart').classList.toggle('hidden', !state.isHost);
  document.getElementById('gameover-hint').classList.toggle('hidden', state.isHost);
  showScreen('gameover');
});

// 渲染任務清單
function renderTaskList() {
  const el = document.getElementById('task-list');
  el.innerHTML = '';
  if (!state.tasks.length) return;
  state.tasks.forEach(t => {
    const div = document.createElement('div');
    div.className = 'task-item' + (t.done ? ' done' : '');
    const stepText = t.points.length > 1 ? ` (${t.step}/${t.points.length})` : '';
    div.innerHTML = `<div class="task-item-title">${t.title}${stepText}</div><div class="task-item-desc">${t.desc}</div>`;
    el.appendChild(div);
  });
}

// 渲染投票介面
function renderVoteGrid(chars) {
  const grid = document.getElementById('vote-grid');
  grid.innerHTML = '';
  chars.forEach(c => {
    const btn = document.createElement('button');
    btn.className = 'vote-card';
    const isMe = c.num === state.myNum;
    btn.disabled = !state.myAlive || state.voted || isMe;
    btn.innerHTML = `<div class="vote-avatar" style="background:${c.color}">${c.num}</div><div>${c.num} 號${isMe ? '（自己）' : ''}</div>`;
    btn.onclick = () => {
      if (btn.disabled) return;
      socket.emit('cast_vote', { targetNum: c.num });
      state.voted = true;
      [...grid.children].forEach(b => (b.disabled = true));
    };
    grid.appendChild(btn);
  });
}

// 尋找附近可互動任務點
function findNearbyTask() {
  if (state.phase !== 'play' || !state.myAlive) return null;
  const me = state.chars.find(c => c.num === state.myNum);
  if (!me) return null;
  for (const t of state.tasks) {
    if (t.done) continue;
    const pid = t.points[t.step];
    const pt = state.interactPoints[pid];
    if (pt && Math.hypot(me.x - pt.x, me.y - pt.y) < 80) {
      return { task: t, point: pt };
    }
  }
  return null;
}

// 打開任務互動介面
function openTaskModal() {
  const hit = findNearbyTask();
  if (!hit) return;
  const { task, point } = hit;
  state.activeTask = task;
  state.activePointId = point.id;
  socket.emit('set_acting', { acting: true });

  document.getElementById('modal-task-title').textContent = `${task.title} — ${point.label}`;
  document.getElementById('modal-task-msg').textContent = '';
  const body = document.getElementById('modal-task-body');
  body.innerHTML = '';

  if (task.type === 'gate') {
    let entered = '';
    const display = document.createElement('div');
    display.className = 'code-box';
    display.textContent = '----';
    body.appendChild(document.createTextNode(`你的隨機密碼：${task.code}`));
    body.appendChild(display);
    const grid = document.createElement('div');
    grid.className = 'num-grid';
    ['1','2','3','4','5','6','7','8','9','清除','0','確認'].forEach(k => {
      const b = document.createElement('button');
      b.className = 'num-btn';
      b.textContent = k;
      b.onclick = () => {
        if (k === '清除') entered = '';
        else if (k === '確認') socket.emit('complete_task_step', { taskId: task.id, pointId: point.id, payload: entered });
        else if (entered.length < 4) entered += k;
        display.textContent = entered.padEnd(4, '-');
      };
      grid.appendChild(b);
    });
    body.appendChild(grid);
  } else if (task.type === 'power' || task.type === 'books') {
    const seq = task.type === 'power' ? task.order : [1, 2, 3, 4];
    const hint = document.createElement('p');
    hint.textContent = `請依序點擊：${seq.join(' → ')}`;
    hint.style.textAlign = 'center';
    body.appendChild(hint);
    let pressed = [];
    const grid = document.createElement('div');
    grid.className = 'seq-grid';
    [1,2,3,4].forEach(n => {
      const b = document.createElement('button');
      b.className = 'seq-btn';
      b.textContent = task.type === 'books' ? `書 ${n}` : `開關 ${n}`;
      b.onclick = () => {
        if (pressed.includes(n)) return;
        pressed.push(n);
        b.classList.add('pressed');
        if (pressed.length === 4) {
          if (task.type === 'books' && JSON.stringify(pressed) !== JSON.stringify([1,2,3,4])) {
            document.getElementById('modal-task-msg').textContent = '順序錯誤，請重試';
            pressed = [];
            [...grid.children].forEach(c => c.classList.remove('pressed'));
            return;
          }
          socket.emit('complete_task_step', { taskId: task.id, pointId: point.id, payload: pressed });
          pressed = [];
          [...grid.children].forEach(c => c.classList.remove('pressed'));
        }
      };
      grid.appendChild(b);
    });
    body.appendChild(grid);
  } else {
    const btn = document.createElement('button');
    btn.className = 'btn primary';
    btn.style.width = '100%';
    btn.textContent = `執行：${point.label}`;
    btn.onclick = () => {
      socket.emit('complete_task_step', { taskId: task.id, pointId: point.id });
    };
    body.appendChild(btn);
  }

  document.getElementById('modal-task').classList.remove('hidden');
}

function closeTaskModal() {
  document.getElementById('modal-task').classList.add('hidden');
  state.activeTask = null;
  socket.emit('set_acting', { acting: false });
}

document.getElementById('btn-close-task').onclick = closeTaskModal;
document.getElementById('btn-interact').onclick = openTaskModal;

// 鍵盤操作
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  if (k === 'e' && state.screen === 'game') openTaskModal();
  if (k === 'escape') closeTaskModal();
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});

// 手機虛擬搖桿
const joyZone = document.getElementById('joystick-zone');
const joyStick = document.getElementById('joystick-stick');
let joyActive = false, joyOrigin = { x: 0, y: 0 };

joyZone.addEventListener('touchstart', (e) => {
  joyActive = true;
  const r = joyZone.getBoundingClientRect();
  joyOrigin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, { passive: false });

joyZone.addEventListener('touchmove', (e) => {
  if (!joyActive) return;
  e.preventDefault();
  const t = e.touches[0];
  let dx = t.clientX - joyOrigin.x;
  let dy = t.clientY - joyOrigin.y;
  const max = 36;
  const dist = Math.hypot(dx, dy);
  if (dist > max) { dx = (dx / dist) * max; dy = (dy / dist) * max; }
  joyStick.style.transform = `translate(${dx}px, ${dy}px)`;
  joyInput = { dx: dx / max, dy: dy / max };
}, { passive: false });

joyZone.addEventListener('touchend', () => {
  joyActive = false;
  joyStick.style.transform = 'translate(0px, 0px)';
  joyInput = { dx: 0, dy: 0 };
});

// 輸入同步 (20Hz)
setInterval(() => {
  if (state.screen !== 'game' || !state.myAlive || state.activeTask) {
    if (lastInputSent.dx !== 0 || lastInputSent.dy !== 0) {
      lastInputSent = { dx: 0, dy: 0 };
      socket.emit('input', lastInputSent);
    }
    return;
  }
  let dx = joyInput.dx;
  let dy = joyInput.dy;
  if (keys['w'] || keys['arrowup']) dy -= 1;
  if (keys['s'] || keys['arrowdown']) dy += 1;
  if (keys['a'] || keys['arrowleft']) dx -= 1;
  if (keys['d'] || keys['arrowright']) dx += 1;

  if (dx !== lastInputSent.dx || dy !== lastInputSent.dy) {
    lastInputSent = { dx, dy };
    socket.emit('input', lastInputSent);
  }
}, 50);

// Canvas 繪圖迴圈
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function draw() {
  requestAnimationFrame(draw);
  if (state.screen !== 'game') return;

  const vw = canvas.width, vh = canvas.height;
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, vw, vh);

  // 攝影機跟隨自己或地圖中心
  const me = state.chars.find(c => c.num === state.myNum) || state.chars[0];
  const scale = Math.min(1.05, Math.max(0.55, vw / 1100));
  const camX = me ? me.x : state.mapW / 2;
  const camY = me ? me.y : state.mapH / 2;

  ctx.save();
  ctx.translate(vw / 2, vh / 2);
  ctx.scale(scale, scale);
  ctx.translate(-camX, -camY);

  // 地板底色
  ctx.fillStyle = state.phase === 'tag' ? '#172033' : '#1e293b';
  ctx.fillRect(0, 0, state.mapW, state.mapH);

  // 第一階段區域標示
  if (state.phase === 'play') {
    const zoneColors = ['#1e293b', '#223047', '#1c2b3d', '#1f2e3a', '#1b3530', '#2b2535', '#1f2438'];
    state.zones.forEach((z, idx) => {
      ctx.fillStyle = zoneColors[idx % zoneColors.length];
      ctx.fillRect(z.x, z.y, z.w, z.h);
      ctx.fillStyle = 'rgba(226,232,240,0.22)';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(z.name, z.x + z.w / 2, z.y + z.h / 2);
    });
  }

  // 牆壁與障礙物
  ctx.fillStyle = '#475569';
  state.walls.forEach(w => {
    ctx.fillRect(w.x, w.y, w.w, w.h);
  });

  // 繪製自己尚未完成的任務目標點
  if (state.phase === 'play' && state.myAlive) {
    state.tasks.forEach(t => {
      if (t.done) return;
      const pid = t.points[t.step];
      const pt = state.interactPoints[pid];
      if (!pt) return;
      const pulse = 18 + Math.sin(Date.now() / 220) * 4;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pulse, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
      ctx.fill();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pt.label, pt.x, pt.y - 26);
    });
  }

  // 繪製角色 (外觀、速度一致，僅顯示編號)
  state.chars.forEach(c => {
    ctx.beginPath();
    ctx.arc(c.x, c.y, 18, 0, Math.PI * 2);
    ctx.fillStyle = c.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    // 編號
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(c.num), c.x, c.y);

    // 模擬動作氣泡
    if (c.acting && state.phase === 'play') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('...', c.x, c.y - 28);
    }

    // 鬼抓人標記
    if (state.phase === 'tag') {
      const isGhost = c.isGhost;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 24);
      ctx.lineTo(c.x - 8, c.y - 36);
      ctx.lineTo(c.x + 8, c.y - 36);
      ctx.closePath();
      ctx.fillStyle = isGhost ? '#fb7185' : '#60a5fa';
      ctx.fill();
    }
  });

  ctx.restore();

  // 更新互動按鈕狀態
  const btn = document.getElementById('btn-interact');
  btn.classList.toggle('ready', !!findNearbyTask());
}
draw();
