// ============================================================
// data.js —— 策划数值总表
// 这类"表"是游戏的数值设定集：调平衡只改这里的数字，不碰逻辑代码。
// 表里所有数值都是"起始值"，欢迎乱改玩玩找手感。
// ============================================================

// ---------- 基础数值 ----------
// 玩家的"出厂设置"。移动速度/吸附范围不再直接存在 player 身上，
// 而是每次用时从这里现算（基础值 × 被动 × 商店加成），见 weapons.js 的乘区函数。
const BASE = {
  playerSpeed: 240, // 每秒移动像素
  magnet: 90,       // 宝石吸附范围
};

// ---------- 敌人种类 ----------
// 从"数组 + appearAt/weight"改成了"按 id 索引的对象"：
// 什么时候出现、出现比例，全部交给下面的波次表 WAVES 按分钟指挥，
// 敌人表只负责描述"这种怪长什么样、多能打"。xp = 死后掉的宝石价值。
const ENEMY_TYPES = {
  grunt:  { name: '杂兵',   color: '#e74c3c', radius: 12, speedMin: 70,  speedMax: 110, hp: 2,  xp: 1 },
  runner: { name: '疾跑者', color: '#e67e22', radius: 9,  speedMin: 150, speedMax: 190, hp: 1,  xp: 1 },
  tank:   { name: '坦克',   color: '#9b59b6', radius: 20, speedMin: 40,  speedMax: 55,  hp: 8,  xp: 2 },
  swarm:  { name: '蜂群',   color: '#f39c12', radius: 6,  speedMin: 120, speedMax: 155, hp: 1,  xp: 1 },
  brute:  { name: '蛮兵',   color: '#c0392b', radius: 16, speedMin: 85,  speedMax: 100, hp: 14, xp: 3 },
};

// ---------- 波次表：一局 15 分钟的"导演剧本" ----------
// 一分钟一行。这是吸血鬼幸存者难度设计的核心：难度不是一条公式曲线，
// 而是策划一分钟一分钟"手排"出来的——哪分钟出什么怪、出多快、多硬，
// 哪分钟给你来一场从四面八方合围的怪潮（ring），全部写在表里。
//   interval = 刷怪间隔（秒）    batch = 每次刷几只
//   hpMul    = 血量倍率（老怪后期不报废的关键：杂兵 ×7 血照样有威胁）
//   types    = 本分钟的怪池及权重（加权随机）
//   event    = 跨入本分钟那一刻触发一次的大事件
// 【调优记录】实测反馈：前 8 分钟太空旷、Boss 太脆——前段刷怪提速约 50%，
// 全体 Boss 血量翻倍以上，最终 Boss 1500 → 3500。
const WAVES = [
  { m: 0,  interval: 0.80, batch: 1, hpMul: 1.0, types: { grunt: 5 },                               event: null },
  { m: 1,  interval: 0.65, batch: 1, hpMul: 1.0, types: { grunt: 5, runner: 2 },                    event: null },
  { m: 2,  interval: 0.60, batch: 2, hpMul: 1.2, types: { grunt: 5, runner: 3 },                    event: { type: 'elite', enemy: 'tank' } },
  { m: 3,  interval: 0.55, batch: 2, hpMul: 1.4, types: { grunt: 4, runner: 3, tank: 1 },           event: { type: 'boss', hp: 140 } },
  { m: 4,  interval: 0.55, batch: 3, hpMul: 1.6, types: { grunt: 4, runner: 3, tank: 2 },           event: { type: 'ring', enemy: 'swarm', count: 30 } },
  { m: 5,  interval: 0.55, batch: 3, hpMul: 1.9, types: { grunt: 3, runner: 3, tank: 2, swarm: 2 }, event: { type: 'elite', enemy: 'grunt' } },
  { m: 6,  interval: 0.50, batch: 4, hpMul: 2.2, types: { grunt: 3, runner: 3, tank: 2, swarm: 3 }, event: { type: 'boss', hp: 350 } },
  { m: 7,  interval: 0.50, batch: 4, hpMul: 2.6, types: { runner: 3, tank: 2, swarm: 5 },           event: { type: 'ring', enemy: 'runner', count: 24 } },
  { m: 8,  interval: 0.50, batch: 4, hpMul: 3.0, types: { runner: 3, tank: 3, swarm: 4, brute: 1 }, event: { type: 'elite', enemy: 'brute' } },
  { m: 9,  interval: 0.45, batch: 5, hpMul: 3.5, types: { runner: 3, tank: 3, swarm: 4, brute: 1 }, event: { type: 'boss', hp: 700 } },
  { m: 10, interval: 0.45, batch: 5, hpMul: 4.0, types: { runner: 2, tank: 3, swarm: 5, brute: 2 }, event: { type: 'ring', enemy: 'swarm', count: 40 } },
  { m: 11, interval: 0.42, batch: 5, hpMul: 4.6, types: { tank: 3, swarm: 5, brute: 2 },            event: { type: 'elite', enemy: 'tank' } },
  { m: 12, interval: 0.40, batch: 6, hpMul: 5.2, types: { tank: 3, swarm: 5, brute: 3 },            event: { type: 'boss', hp: 1300 } },
  { m: 13, interval: 0.38, batch: 6, hpMul: 6.0, types: { tank: 2, swarm: 6, brute: 3 },            event: { type: 'elite', enemy: 'brute' } },
  { m: 14, interval: 0.35, batch: 7, hpMul: 7.0, types: { swarm: 6, brute: 4 },                     event: { type: 'ring', enemy: 'brute', count: 20 } },
  // 第 15 分钟：最终 Boss 登场，杂兵放缓——舞台留给主角
  { m: 15, interval: 0.80, batch: 2, hpMul: 7.0, types: { swarm: 4, brute: 2 },                     event: { type: 'finalBoss', hp: 3500 } },
];

// 当前处于哪一分钟的波次；超过 15 分钟就一直用最后一行
function currentWave() {
  return WAVES[Math.min(Math.floor(survivalTime / 60), WAVES.length - 1)];
}

// 从当前波次的怪池里加权随机抽一种怪（转盘算法，和抽卡同一套思路）
function pickEnemyTypeId() {
  const entries = Object.entries(currentWave().types); // {grunt:5,...} → [['grunt',5],...]
  let roll = Math.random() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [id, w] of entries) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return entries[entries.length - 1][0]; // 浮点数误差的兜底
}

// ---------- 稀有度表 ----------
// 杀戮尖塔式——越强的升级越难抽到。weight 用的还是加权随机那套。
const RARITY = {
  common: { label: '普通', color: '#95a5a6', weight: 60 },
  rare:   { label: '稀有', color: '#3498db', weight: 30 },
  epic:   { label: '史诗', color: '#f1c40f', weight: 10 },
};

// ---------- 角色表 ----------
// mods 是对基础数值的修正：damage/speed 是乘法倍率，maxHp 是加减。
// weapon = 初始武器 id（对应 weapons.js 的 WEAPON_TYPES）。
const CHARACTERS = [
  { id: 'circle',   name: '小圆',   color: '#2ecc71', weapon: 'blaster', cost: 0,
    mods: {},                           bonus: '均衡型，无特长' },
  { id: 'triangle', name: '小三角', color: '#e67e22', weapon: 'axe',     cost: 100,
    mods: { damage: 1.2, maxHp: -1 },   bonus: '伤害 +20%，生命 -1' },
  { id: 'square',   name: '小方',   color: '#3498db', weapon: 'turret',  cost: 200,
    mods: { maxHp: 1, speed: 0.9 },     bonus: '生命 +1，移速 -10%' },
];
function currentCharacter() {
  return CHARACTERS.find(c => c.id === meta.character) || CHARACTERS[0];
}

// ---------- 商店表（局外永久强化） ----------
// 定价公式：base × 1.6^已购级数，越买越贵（和经验曲线一个道理：
// 永久强化是指数收益，所以价格也得指数上涨来平衡）。
const SHOP_ITEMS = [
  { id: 'hp',     name: '强化机体',   desc: '初始生命 +1',       maxLevel: 3, base: 30 },
  { id: 'damage', name: '火力校准',   desc: '全部伤害 +5%/级',   maxLevel: 5, base: 25 },
  { id: 'speed',  name: '轻量装甲',   desc: '移动速度 +5%/级',   maxLevel: 3, base: 20 },
  { id: 'magnet', name: '吸附线圈',   desc: '吸附范围 +15%/级',  maxLevel: 3, base: 15 },
  { id: 'greed',  name: '战利品协议', desc: '结算金币 +10%/级',  maxLevel: 5, base: 25 },
];
function shopLevel(id) { return meta.shop[id] || 0; }
function shopCost(item) { return Math.floor(item.base * Math.pow(1.6, shopLevel(item.id))); }

// ---------- 地面道具的外观表 ----------
// 不用图片素材：彩色圆 + 一个汉字就是图标。想换外观改这里。
const PICKUP_STYLE = {
  chest:  { color: '#f1c40f', char: '箱', radius: 13 },
  meat:   { color: '#e74c3c', char: '肉', radius: 10 },
  magnet: { color: '#3498db', char: '磁', radius: 10 },
  bomb:   { color: '#e67e22', char: '爆', radius: 10 },
  coin:   { color: '#f7d794', char: '金', radius: 7  },
};
