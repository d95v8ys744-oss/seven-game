const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 遊戲常數與地圖定義
// ==========================================
const MAP_W = 1400;
const MAP_H = 900;
const CHAR_R = 18;
const MOVE_SPEED = 220; // px/s

const COLORS = [
  { id: 'slate', hex: '#60a5fa', name: '霧藍' },
  { id: 'coral', hex: '#fb7185', name: '珊瑚' },
  { id: 'mint', hex: '#34d399', name: '薄荷' },
  { id: 'amber', hex: '#fbbf24', name: '琥珀' },
  { id: 'violet', hex: '#a78bfa', name: '紫羅蘭' },
  { id: 'teal', hex: '#2dd4bf', name: '青綠' },
  { id: 'rose', hex: '#f472b6', name: '玫瑰' }
];

// 第一階段生活空間：牆壁與障礙物
const PHASE1_WALLS = [
  // 外牆
  { x: 0, y: 0, w: 1400, h: 24 },
  { x: 0, y: 876, w: 1400, h: 24 },
  { x: 0, y: 0, w: 24, h: 900 },
  { x: 1376, y: 0, w: 24, h: 900 },
  // 內部隔間牆 (留有寬敞通道)
  { x: 460, y: 24, w: 20, h: 230 },
  { x: 460, y: 340, w: 20, h: 90 },
  { x: 920, y: 24, w: 20, h: 220 },
  { x: 920, y: 330, w: 20, h: 100 },
  { x: 24, y: 420, w: 280, h: 20 },
  { x: 400, y: 420, w: 240, h: 20 },
  { x: 760, y: 420, w: 260, h: 20 },
  { x: 1120, y: 420, w: 256, h: 20 },
  { x: 460, y: 540, w: 20, h: 336 },
  { x: 920, y: 560, w: 20, h: 316 },
  // 家具障礙物 (不可穿越)
  { x: 150, y: 160, w: 160, h: 70 },  // 客廳沙發
  { x: 180, y: 260, w: 100, h: 50 },  // 茶幾
  { x: 600, y: 130, w: 180, h: 65 },  // 廚房中島
  { x: 1100, y: 140, w: 140, h: 60 }, // 書房書桌
  { x: 130, y: 630, w: 140, h: 70 },  // 洗衣區長桌
  { x: 620, y: 640, w: 150, h: 80 },  // 花園花圃
  { x: 1100, y: 650, w: 110, h: 60 }  // 電子門禁控制台
];

const PHASE1_ZONES = [
  { id: 'living', name: '客廳', x: 24, y: 24, w: 436, h: 396 },
  { id: 'kitchen', name: '廚房', x: 480, y: 24, w: 440, h: 396 },
  { id: 'study', name: '書房', x: 940, y: 24, w: 436, h: 396 },
  { id: 'laundry', name: '洗衣區', x: 24, y: 440, w: 436, h: 436 },
  { id: 'garden', name: '花園', x: 480, y: 440, w: 440, h: 436 },
  { id: 'trash', name: '垃圾集中區', x: 940, y: 440, w: 436, h: 200 },
  { id: 'gate', name: '電子門禁區', x: 940, y: 640, w: 436, h: 236 }
];

// 互動點
const INTERACT_POINTS = {
  trash_pickup: { id: 'trash_pickup', x: 560, y: 260, label: '拿取垃圾', zone: 'kitchen' },
  trash_bin: { id: 'trash_bin', x: 1260, y: 500, label: '投入垃圾桶', zone: 'trash' },
  gate_panel: { id: 'gate_panel', x: 1155, y: 745, label: '電子門禁密碼', zone: 'gate' },
  dishes: { id: 'dishes', x: 690, y: 80, label: '清洗餐具', zone: 'kitchen' },
  books: { id: 'books', x: 1290, y: 120, label: '整理書籍', zone: 'study' },
  flower: { id: 'flower', x: 695, y: 755, label: '澆花', zone: 'garden' },
  parcel_pickup: { id: 'parcel_pickup', x: 100, y: 120, label: '拿取包裹', zone: 'living' },
  parcel_drop: { id: 'parcel_drop', x: 1020, y: 260, label: '送達包裹', zone: 'study' },
  power_panel: { id: 'power_panel', x: 350, y: 540, label: '設備開關順序', zone: 'laundry' },
  laundry_machine: { id: 'laundry_machine', x: 120, y: 790, label: '放入洗衣機', zone: 'laundry' }
};

// NPC 巡邏節點 (避開障礙物)
const NPC_WAYPOINTS = [
  { x: 120, y: 120 }, { x: 360, y: 220 }, { x: 360, y: 340 },
  { x: 560, y: 280 }, { x: 700, y: 260 }, { x: 850, y: 180 },
  { x: 1020, y: 280 }, { x: 1280, y: 130 }, { x: 1280, y: 300 },
  { x: 120, y: 520 }, { x: 340, y: 560 }, { x: 150, y: 780 },
  { x: 560, y: 520 }, { x: 700, y: 760 }, { x: 860, y: 600 },
  { x: 1060, y: 500 }, { x: 1260, y: 500 }, { x: 1155, y: 750 }
];

// 第一階段出生點
const SPAWN_POINTS_P1 = [
  { x: 110, y: 100 }, { x: 380, y: 120 }, { x: 700, y: 340 },
  { x: 1020, y: 120 }, { x: 380, y: 740 }, { x: 550, y: 560 }, { x: 1030, y: 760 }
];

// 第二階段鬼抓人地圖 (獨立迷宮空間，多條通道)
const TAG_W = 1100;
const TAG_H = 740;
const TAG_WALLS = [
  { x: 0, y: 0, w: 1100, h: 24 },
  { x: 0, y: 716, w: 1100, h: 24 },
  { x: 0, y: 0, w: 24, h: 740 },
  { x: 1076, y: 0, w: 24, h: 740 },
  // 十字與 L 型掩體，保留充足迴旋與逃脫通道
  { x: 180, y: 140, w: 160, h: 40 },
  { x: 180, y: 140, w: 40, h: 150 },
  { x: 760, y: 140, w: 160, h: 40 },
  { x: 880, y: 140, w: 40, h: 150 },
  { x: 180, y: 560, w: 160, h: 40 },
  { x: 180, y: 450, w: 40, h: 150 },
  { x: 760, y: 560, w: 160, h: 40 },
  { x: 880, y: 450, w: 40, h: 150 },
  { x: 450, y: 260, w: 200, h: 40 },
  { x: 450, y: 440, w: 200, h: 40 },
  { x: 350, y: 340, w: 40, h: 60 },
  { x: 710, y: 340, w: 40, h: 60 }
];
const TAG_SPAWNS = [
  { x: 100, y: 100 },
  { x: 1000, y: 640 }
];

// ==========================================
// 輔助函式
// ==========================================
function genCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function rectCircleCollide(rx, ry, rw, rh, cx, cy, cr) {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < cr * cr;
}

function moveWithCollision(ent, dx, dy, walls, mapW, mapH) {
  let nx = Math.max(CHAR_R, Math.min(mapW - CHAR_R, ent.x + dx));
  let blockedX = false;
  for (const w of walls) {
    if (rectCircleCollide(w.x, w.y, w.w, w.h, nx, ent.y, CHAR_R)) {
      blockedX = true;
      break;
    }
  }
  if (!blockedX) ent.x = nx;

  let ny = Math.max(CHAR_R, Math.min(mapH - CHAR_R, ent.y + dy));
  let blockedY = false;
  for (const w of walls) {
    if (rectCircleCollide(w.x, w.y, w.w, w.h, ent.x, ny, CHAR_R)) {
      blockedY = true;
      break;
    }
  }
  if (!blockedY) ent.y = ny;
}

// 任務生成器
function generateTasksForPlayer() {
  const pool = [
    () => ({
      id: 'trash',
      type: 'trash',
      title: '倒垃圾',
      desc: '到廚房拿取垃圾，再丟到垃圾集中區',
      step: 0,
      done: false,
      points: ['trash_pickup', 'trash_bin']
    }),
    () => {
      const code = String(Math.floor(1000 + Math.random() * 9000));
      return {
        id: 'gate',
        type: 'gate',
        title: '輸入電子門禁密碼',
        desc: `前往電子門禁區輸入密碼：${code}`,
        code,
        step: 0,
        done: false,
        points: ['gate_panel']
      };
    },
    () => ({
      id: 'dishes',
      type: 'dishes',
      title: '清洗餐具',
      desc: '前往廚房水槽將餐具洗淨',
      step: 0,
      done: false,
      points: ['dishes']
    }),
    () => ({
      id: 'books',
      type: 'books',
      title: '整理書籍',
      desc: '前往書房依編號 1→2→3→4 排列書籍',
      step: 0,
      done: false,
      points: ['books']
    }),
    () => ({
      id: 'flower',
      type: 'flower',
      title: '澆花',
      desc: '前往花園完成澆水動作',
      step: 0,
      done: false,
      points: ['flower']
    }),
    () => ({
      id: 'parcel',
      type: 'parcel',
      title: '運送包裹',
      desc: '從客廳拿取包裹，送到書房',
      step: 0,
      done: false,
      points: ['parcel_pickup', 'parcel_drop']
    }),
    () => {
      const order = shuffle([1, 2, 3, 4]);
      return {
        id: 'power',
        type: 'power',
        title: '設備開關順序',
        desc: `前往洗衣區依序按下：${order.join(' → ')}`,
        order,
        step: 0,
        done: false,
        points: ['power_panel']
      };
    },
    () => ({
      id: 'laundry',
      type: 'laundry',
      title: '放進洗衣機',
      desc: '前往洗衣區將衣物投入洗衣機並啟動',
      step: 0,
      done: false,
      points: ['laundry_machine']
    })
  ];

  const count = 1 + Math.floor(Math.random() * 3); // 1~3 個任務
  return shuffle(pool).slice(0, count).map(fn => fn());
}

// ==========================================
// 房間狀態管理
// ==========================================
const rooms = new Map();

function createRoom(hostId, hostName) {
  let code = genCode();
  while (rooms.has(code)) code = genCode();
  const room = {
    code,
    hostId,
    phase: 'lobby', // lobby, play, meeting, revote, announce, tag, gameover
    round: 1,
    timer: 0,
    phaseEndsAt: 0,
    swapTimer: 15,
    swapGraceUntil: 0,
    players: new Map(), // socketId -> { id, name, color, num, alive, isNPC: false, x, y, vx, vy, tasks, voted, voteTarget, acting }
    npcs: [],           // array of NPC objects
    votes: {},          // voterNum -> targetNum
    tieCandidates: [],
    lastAnnounce: null,
    tagGhostId: null,
    winnerNum: null,
    winnerText: ''
  };
  room.players.set(hostId, {
    id: hostId,
    name: hostName || '玩家1',
    color: COLORS[0].hex,
    num: null,
    alive: true,
    isNPC: false,
    x: 0, y: 0, vx: 0, vy: 0,
    tasks: [],
    voted: false,
    voteTarget: null,
    acting: false,
    input: { dx: 0, dy: 0 }
  });
  rooms.set(code, room);
  return room;
}

function getAllCharacters(room) {
  const list = [];
  for (const p of room.players.values()) list.push(p);
  for (const n of room.npcs) list.push(n);
  return list.sort((a, b) => (a.num || 0) - (b.num || 0));
}

function getAliveHumans(room) {
  return [...room.players.values()].filter(p => p.alive);
}

function emitLobby(room) {
  const list = [...room.players.values()].map((p, idx) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    isHost: p.id === room.hostId
  }));
  io.to(room.code).emit('lobby_update', {
    code: room.code,
    hostId: room.hostId,
    players: list,
    count: list.length
  });
}

function startGame(room) {
  room.round = 1;
  room.winnerNum = null;
  room.winnerText = '';
  room.lastAnnounce = null;
  room.tieCandidates = [];

  // 隨機分配 1~7 號給 4 真人 + 3 NPC
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7]);
  const spawns = shuffle(SPAWN_POINTS_P1);
  let i = 0;

  for (const p of room.players.values()) {
    p.num = nums[i];
    p.alive = true;
    p.x = spawns[i].x;
    p.y = spawns[i].y;
    p.acting = false;
    p.voted = false;
    p.voteTarget = null;
    p.input = { dx: 0, dy: 0 };
    p.tasks = generateTasksForPlayer();
    i++;
  }

  // 生成 3 名 NPC (外觀顏色與真人相似，隨機挑選)
  const usedColors = new Set([...room.players.values()].map(p => p.color));
  const availColors = COLORS.map(c => c.hex).filter(h => !usedColors.has(h));
  const npcColors = availColors.length >= 3 ? shuffle(availColors) : COLORS.map(c => c.hex);

  room.npcs = [];
  for (let k = 0; k < 3; k++) {
    const wp = NPC_WAYPOINTS[Math.floor(Math.random() * NPC_WAYPOINTS.length)];
    room.npcs.push({
      id: `npc_${k}`,
      num: nums[i],
      color: npcColors[k % npcColors.length],
      alive: true,
      isNPC: true,
      x: spawns[i].x,
      y: spawns[i].y,
      target: { ...wp },
      pauseUntil: 0,
      acting: false,
      lastWpChange: Date.now()
    });
    i++;
  }

  startPlayPhase(room);
}

function startPlayPhase(room) {
  room.phase = 'play';
  room.timer = 60;
  room.phaseEndsAt = Date.now() + 60000;
  room.votes = {};
  room.tieCandidates = [];

  for (const p of room.players.values()) {
    p.voted = false;
    p.voteTarget = null;
    if (p.alive) {
      p.tasks = generateTasksForPlayer();
      const sp = SPAWN_POINTS_P1[Math.floor(Math.random() * SPAWN_POINTS_P1.length)];
      p.x = sp.x;
      p.y = sp.y;
    }
  }
  for (const n of room.npcs) {
    if (n.alive) {
      n.acting = false;
      n.pauseUntil = Date.now() + Math.random() * 1500;
    }
  }

  io.to(room.code).emit('phase_change', {
    phase: 'play',
    round: room.round,
    timer: 60,
    mapW: MAP_W,
    mapH: MAP_H,
    walls: PHASE1_WALLS,
    zones: PHASE1_ZONES,
    interactPoints: INTERACT_POINTS
  });

  sendPrivateState(room);
}

function sendPrivateState(room) {
  for (const p of room.players.values()) {
    io.to(p.id).emit('private_state', {
      num: p.num,
      alive: p.alive,
      tasks: p.tasks,
      voted: p.voted
    });
  }
}

function checkEndOrNext(room) {
  const aliveHumans = getAliveHumans(room);
  if (aliveHumans.length === 0) {
    room.phase = 'gameover';
    room.winnerNum = null;
    room.winnerText = '沒有真人玩家存活，無人獲勝';
    io.to(room.code).emit('game_over', {
      winnerNum: null,
      text: room.winnerText
    });
    return true;
  }
  if (aliveHumans.length === 1) {
    room.phase = 'gameover';
    room.winnerNum = aliveHumans[0].num;
    room.winnerText = `${aliveHumans[0].num} 號玩家獲得最終勝利！`;
    io.to(room.code).emit('game_over', {
      winnerNum: aliveHumans[0].num,
      text: room.winnerText
    });
    return true;
  }
  if (aliveHumans.length === 2) {
    startTagPhase(room, aliveHumans);
    return true;
  }
  return false;
}

function endPlayPhase(room) {
  // 任務失敗淘汰判定 (僅針對真人玩家，NPC不受影響)
  const failedNums = [];
  for (const p of room.players.values()) {
    if (p.alive) {
      const allDone = p.tasks.every(t => t.done);
      if (!allDone) {
        p.alive = false;
        failedNums.push(p.num);
        io.to(p.id).emit('eliminated', { reason: '未在時間內完成全部任務' });
      }
    }
  }
  sendPrivateState(room);

  if (checkEndOrNext(room)) return;

  // 進入秘密會議
  room.phase = 'meeting';
  room.timer = 30;
  room.phaseEndsAt = Date.now() + 30000;
  room.votes = {};
  room.tieCandidates = [];
  for (const p of room.players.values()) {
    p.voted = false;
    p.voteTarget = null;
  }

  const aliveChars = getAllCharacters(room)
    .filter(c => c.alive)
    .map(c => ({ num: c.num, color: c.color }));

  io.to(room.code).emit('phase_change', {
    phase: 'meeting',
    round: room.round,
    timer: 30,
    aliveChars,
    failedNums,
    isRevote: false
  });
}

function tallyVotes(room) {
  const counts = {};
  for (const targetNum of Object.values(room.votes)) {
    counts[targetNum] = (counts[targetNum] || 0) + 1;
  }

  // 若沒人投票，從存活候選人中隨機淘汰一位
  const entries = Object.entries(counts);
  let topTargets = [];
  if (entries.length === 0) {
    const aliveNums = (room.phase === 'revote' && room.tieCandidates.length > 0)
      ? room.tieCandidates
      : getAllCharacters(room).filter(c => c.alive).map(c => c.num);
    topTargets = [aliveNums[Math.floor(Math.random() * aliveNums.length)]];
  } else {
    const maxV = Math.max(...entries.map(e => e[1]));
    topTargets = entries.filter(e => e[1] === maxV).map(e => Number(e[0]));
  }

  // 平票：若尚未重投，觸發 15 秒重新投票
  if (topTargets.length > 1 && room.phase === 'meeting') {
    room.phase = 'revote';
    room.timer = 15;
    room.phaseEndsAt = Date.now() + 15000;
    room.votes = {};
    room.tieCandidates = topTargets;
    for (const p of room.players.values()) {
      p.voted = false;
      p.voteTarget = null;
    }
    const aliveChars = getAllCharacters(room)
      .filter(c => c.alive && topTargets.includes(c.num))
      .map(c => ({ num: c.num, color: c.color }));

    io.to(room.code).emit('phase_change', {
      phase: 'revote',
      round: room.round,
      timer: 15,
      aliveChars,
      isRevote: true,
      tieCandidates: topTargets
    });
    sendPrivateState(room);
    return;
  }

  // 決定淘汰者 (若重投仍平票，隨機選最高票之一)
  const victimNum = topTargets[Math.floor(Math.random() * topTargets.length)];
  const victim = getAllCharacters(room).find(c => c.num === victimNum);
  let roleText = 'NPC';
  if (victim) {
    victim.alive = false;
    roleText = victim.isNPC ? 'NPC' : '真人玩家';
    if (!victim.isNPC) {
      io.to(victim.id).emit('eliminated', { reason: '你在秘密會議中被投票淘汰' });
    }
  }

  const remainHumans = getAliveHumans(room).length;
  room.phase = 'announce';
  room.timer = 5;
  room.phaseEndsAt = Date.now() + 5000;
  room.lastAnnounce = {
    victimNum,
    roleText,
    remainHumans
  };

  io.to(room.code).emit('phase_change', {
    phase: 'announce',
    timer: 5,
    announce: room.lastAnnounce
  });
  sendPrivateState(room);
}

function startTagPhase(room, aliveHumans) {
  room.phase = 'tag';
  room.timer = 15;
  room.swapTimer = 15;
  room.swapGraceUntil = Date.now() + 2000; // 開始前也給 2 秒準備緩衝

  const p0 = aliveHumans[0];
  const p1 = aliveHumans[1];
  p0.x = TAG_SPAWNS[0].x; p0.y = TAG_SPAWNS[0].y;
  p1.x = TAG_SPAWNS[1].x; p1.y = TAG_SPAWNS[1].y;
  p0.input = { dx: 0, dy: 0 };
  p1.input = { dx: 0, dy: 0 };

  room.tagGhostId = Math.random() < 0.5 ? p0.id : p1.id;

  io.to(room.code).emit('phase_change', {
    phase: 'tag',
    mapW: TAG_W,
    mapH: TAG_H,
    walls: TAG_WALLS,
    ghostId: room.tagGhostId,
    ghostNum: room.players.get(room.tagGhostId).num,
    swapTimer: 15,
    grace: true
  });
}

// ==========================================
// 遊戲主迴圈 (20Hz 模擬)
// ==========================================
const TICK_MS = 50;
setInterval(() => {
  const now = Date.now();
  const dt = TICK_MS / 1000;

  for (const room of rooms.values()) {
    if (room.phase === 'lobby' || room.phase === 'gameover') continue;

    // 自由活動階段
    if (room.phase === 'play') {
      // 更新真人位置
      for (const p of room.players.values()) {
        if (!p.alive) continue;
        const dx = p.input.dx;
        const dy = p.input.dy;
        const len = Math.hypot(dx, dy);
        if (len > 0) {
          moveWithCollision(p, (dx / len) * MOVE_SPEED * dt, (dy / len) * MOVE_SPEED * dt, PHASE1_WALLS, MAP_W, MAP_H);
        }
      }

      // 更新 NPC AI
      for (const n of room.npcs) {
        if (!n.alive) continue;
        if (now < n.pauseUntil) {
          continue;
        }
        n.acting = false;
        const dist = Math.hypot(n.target.x - n.x, n.target.y - n.y);
        if (dist < 22 || now - n.lastWpChange > 9000) {
          // 短暫停留並模擬執行任務動作
          n.pauseUntil = now + 1500 + Math.random() * 2500;
          n.acting = Math.random() < 0.7;
          n.target = { ...NPC_WAYPOINTS[Math.floor(Math.random() * NPC_WAYPOINTS.length)] };
          n.lastWpChange = now;
        } else {
          const speed = MOVE_SPEED * (0.92 + Math.random() * 0.14);
          const vx = ((n.target.x - n.x) / dist) * speed * dt;
          const vy = ((n.target.y - n.y) / dist) * speed * dt;
          const oldX = n.x, oldY = n.y;
          moveWithCollision(n, vx, vy, PHASE1_WALLS, MAP_W, MAP_H);
          // 若卡住則換目標
          if (Math.hypot(n.x - oldX, n.y - oldY) < 0.5) {
            n.target = { ...NPC_WAYPOINTS[Math.floor(Math.random() * NPC_WAYPOINTS.length)] };
            n.lastWpChange = now;
          }
        }
      }

      room.timer = Math.max(0, Math.ceil((room.phaseEndsAt - now) / 1000));
      io.to(room.code).emit('world_state', {
        phase: 'play',
        timer: room.timer,
        chars: getAllCharacters(room).filter(c => c.alive).map(c => ({
          num: c.num,
          color: c.color,
          x: Math.round(c.x),
          y: Math.round(c.y),
          acting: !!c.acting
        }))
      });

      if (now >= room.phaseEndsAt) {
        endPlayPhase(room);
      }
    }

    // 秘密會議 / 重投
    else if (room.phase === 'meeting' || room.phase === 'revote') {
      room.timer = Math.max(0, Math.ceil((room.phaseEndsAt - now) / 1000));
      const aliveHumans = getAliveHumans(room);
      const votedCount = aliveHumans.filter(p => p.voted).length;
      io.to(room.code).emit('timer_tick', {
        phase: room.phase,
        timer: room.timer,
        votedCount,
        totalVoters: aliveHumans.length
      });
      if (now >= room.phaseEndsAt || votedCount >= aliveHumans.length) {
        tallyVotes(room);
      }
    }

    // 淘汰公告 (5 秒)
    else if (room.phase === 'announce') {
      room.timer = Math.max(0, Math.ceil((room.phaseEndsAt - now) / 1000));
      io.to(room.code).emit('timer_tick', { phase: 'announce', timer: room.timer });
      if (now >= room.phaseEndsAt) {
        if (!checkEndOrNext(room)) {
          room.round++;
          startPlayPhase(room);
        }
      }
    }

    // 最終階段：鬼抓人
    else if (room.phase === 'tag') {
      const aliveHumans = getAliveHumans(room);
      if (aliveHumans.length < 2) {
        checkEndOrNext(room);
        continue;
      }

      for (const p of aliveHumans) {
        const dx = p.input.dx;
        const dy = p.input.dy;
        const len = Math.hypot(dx, dy);
        if (len > 0) {
          const speed = p.id === room.tagGhostId ? MOVE_SPEED * 1.06 : MOVE_SPEED;
          moveWithCollision(p, (dx / len) * speed * dt, (dy / len) * speed * dt, TAG_WALLS, TAG_W, TAG_H);
        }
      }

      // 每 15 秒交換鬼身分
      room.swapTimer -= dt;
      if (room.swapTimer <= 0) {
        room.swapTimer = 15;
        room.swapGraceUntil = now + 2000; // 2 秒不能抓人的緩衝時間
        room.tagGhostId = aliveHumans.find(p => p.id !== room.tagGhostId).id;
        io.to(room.code).emit('tag_swap', {
          ghostId: room.tagGhostId,
          ghostNum: room.players.get(room.tagGhostId).num,
          grace: true
        });
      }

      const inGrace = now < room.swapGraceUntil;
      const p0 = aliveHumans[0];
      const p1 = aliveHumans[1];

      // 碰撞判定 (非緩衝期且鬼碰到逃跑者)
      if (!inGrace && Math.hypot(p0.x - p1.x, p0.y - p1.y) < CHAR_R * 2) {
        const winner = room.players.get(room.tagGhostId);
        const loser = aliveHumans.find(p => p.id !== room.tagGhostId);
        loser.alive = false;
        room.phase = 'gameover';
        room.winnerNum = winner.num;
        room.winnerText = `${winner.num} 號玩家抓住了對手，獲得最終勝利！`;
        io.to(loser.id).emit('eliminated', { reason: '你在鬼抓人中被抓住了' });
        io.to(room.code).emit('game_over', {
          winnerNum: winner.num,
          text: room.winnerText
        });
        continue;
      }

      io.to(room.code).emit('world_state', {
        phase: 'tag',
        swapTimer: Math.max(0, Math.ceil(room.swapTimer)),
        grace: inGrace,
        ghostId: room.tagGhostId,
        chars: aliveHumans.map(p => ({
          id: p.id,
          num: p.num,
          color: p.color,
          x: Math.round(p.x),
          y: Math.round(p.y),
          isGhost: p.id === room.tagGhostId
        }))
      });
    }
  }
}, TICK_MS);

// ==========================================
// Socket.IO 事件處理
// ==========================================
io.on('connection', (socket) => {
  let currentRoomCode = null;

  socket.on('create_room', ({ name }) => {
    const room = createRoom(socket.id, (name || '').trim().slice(0, 10) || '玩家1');
    currentRoomCode = room.code;
    socket.join(room.code);
    emitLobby(room);
  });

  socket.on('join_room', ({ code, name }) => {
    const c = (code || '').trim().toUpperCase();
    const room = rooms.get(c);
    if (!room) return socket.emit('error_msg', '找不到此房間代碼');
    if (room.phase !== 'lobby') return socket.emit('error_msg', '遊戲已經開始，無法加入');
    if (room.players.size >= 4) return socket.emit('error_msg', '房間已滿（4/4）');

    const usedColors = new Set([...room.players.values()].map(p => p.color));
    const pickColor = (COLORS.find(cl => !usedColors.has(cl.hex)) || COLORS[0]).hex;

    room.players.set(socket.id, {
      id: socket.id,
      name: (name || '').trim().slice(0, 10) || `玩家${room.players.size + 1}`,
      color: pickColor,
      num: null,
      alive: true,
      isNPC: false,
      x: 0, y: 0, vx: 0, vy: 0,
      tasks: [],
      voted: false,
      voteTarget: null,
      acting: false,
      input: { dx: 0, dy: 0 }
    });
    currentRoomCode = c;
    socket.join(c);
    emitLobby(room);
  });

  socket.on('select_color', ({ color }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.phase !== 'lobby') return;
    const p = room.players.get(socket.id);
    if (!p) return;
    if (COLORS.some(c => c.hex === color)) {
      p.color = color;
      emitLobby(room);
    }
  });

  socket.on('start_game', () => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.phase !== 'lobby') return;
    if (room.hostId !== socket.id) return;
    if (room.players.size !== 4) return socket.emit('error_msg', '需要 4 名玩家全部加入才能開始');
    startGame(room);
  });

  socket.on('restart_game', () => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.phase !== 'gameover') return;
    if (room.hostId !== socket.id) return;
    if (room.players.size < 2) {
      room.phase = 'lobby';
      emitLobby(room);
      return;
    }
    startGame(room);
  });

  socket.on('input', ({ dx, dy }) => {
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const p = room.players.get(socket.id);
    if (!p || !p.alive) return;
    p.input = { dx: Number(dx) || 0, dy: Number(dy) || 0 };
  });

  socket.on('set_acting', ({ acting }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.phase !== 'play') return;
    const p = room.players.get(socket.id);
    if (p && p.alive) p.acting = !!acting;
  });

  // 伺服器端任務驗證
  socket.on('complete_task_step', ({ taskId, pointId, payload }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.phase !== 'play') return;
    const p = room.players.get(socket.id);
    if (!p || !p.alive) return;

    const task = p.tasks.find(t => t.id === taskId && !t.done);
    if (!task) return;
    const expectedPoint = task.points[task.step];
    if (expectedPoint !== pointId) return;

    const pt = INTERACT_POINTS[pointId];
    if (!pt || Math.hypot(p.x - pt.x, p.y - pt.y) > 95) {
      return socket.emit('error_msg', '距離互動點太遠');
    }

    // 驗證任務輸入
    if (task.type === 'gate' && payload !== task.code) {
      return socket.emit('task_feedback', { ok: false, msg: '密碼錯誤，請再試一次' });
    }
    if (task.type === 'power' && JSON.stringify(payload) !== JSON.stringify(task.order)) {
      return socket.emit('task_feedback', { ok: false, msg: '開關順序錯誤' });
    }

    task.step++;
    if (task.step >= task.points.length) {
      task.done = true;
    }
    p.acting = false;
    socket.emit('task_feedback', { ok: true, msg: task.done ? '任務完成！' : '步驟完成，請前往下一個地點' });
    sendPrivateState(room);
  });

  // 投票驗證
  socket.on('cast_vote', ({ targetNum }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || (room.phase !== 'meeting' && room.phase !== 'revote')) return;
    const p = room.players.get(socket.id);
    if (!p || !p.alive || p.voted) return;
    const tNum = Number(targetNum);
    if (tNum === p.num) return; // 不能投給自己
    const target = getAllCharacters(room).find(c => c.num === tNum && c.alive);
    if (!target) return;
    if (room.phase === 'revote' && !room.tieCandidates.includes(tNum)) return;

    p.voted = true;
    p.voteTarget = tNum;
    room.votes[p.num] = tNum;
    sendPrivateState(room);
  });

  socket.on('disconnect', () => {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    room.players.delete(socket.id);
    if (room.players.size === 0) {
      rooms.delete(currentRoomCode);
      return;
    }
    if (room.hostId === socket.id) {
      room.hostId = room.players.keys().next().value;
    }
    if (room.phase === 'lobby') {
      emitLobby(room);
    } else if (room.phase !== 'gameover') {
      checkEndOrNext(room);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`SEVEN server listening on http://localhost:${PORT}`);
});
