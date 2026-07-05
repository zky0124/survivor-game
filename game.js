// ============================================================
// 圆圈幸存者 - 完整版：卡牌升级 + 自动炮台 + Boss + 语音播报 + 最高纪录
//
// 一个游戏程序的骨架只有三件事，每秒重复约 60 次：
//   1. 处理输入（玩家按了什么键？）
//   2. 更新状态（所有东西的位置、血量怎么变？）
//   3. 画面渲染（把当前状态画到屏幕上）
// 这个循环就叫"游戏循环"，是所有游戏的心脏。
// ============================================================

// ---------- 准备画布 ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d'); // ctx 是"画笔"，之后所有绘制都靠它

// ---------- 游戏状态 ----------
// 把游戏里所有会变化的数据集中放在一起，这就是"状态"。
// 渲染永远只根据状态来画，所以只要状态对了，画面就对。

const player = {
  x: canvas.width / 2,   // 出生在画布正中央
  y: canvas.height / 2,
  radius: 14,            // 用圆形表示角色，半径也用于碰撞检测
  speed: 240,            // 每秒移动多少像素（不是每帧！原因见下面 dt 的解释）
  hp: 3,                 // 当前生命
  maxHp: 3,              // 最大生命（升级可以提高）
  magnetRange: 90,       // 宝石吸附范围（"磁力吸盘"升级可以扩大）
  invincibleTimer: 0,    // 受伤后的无敌时间（秒），防止一瞬间被扣光血
};

let enemies = [];        // 所有活着的敌人
let bullets = [];        // 所有飞行中的子弹
let gems = [];           // 掉落在地上的经验宝石
let spawnTimer = 0;      // 距离下次刷怪还有多久
let survivalTime = 0;    // 已生存时间（秒），就是你的分数
let killCount = 0;       // 击杀数
let xp = 0;              // 当前经验值
let xpToNext = 5;        // 升到下一级所需经验
let level = 1;
let turrets = [];        // 部署在场上的自动炮台
let bossTimer = 60;      // 距离下一只 Boss 出现的秒数
let particles = [];      // 击杀时飞溅的粒子（纯视觉效果）

// 最高纪录存进 localStorage——浏览器给每个网站的"小仓库"，关掉网页数据也不丢。
// 注意它只能存字符串，所以读出来要用 Number() 转回数字。
let highScore = Number(localStorage.getItem('survivor-highscore') || 0);
let newRecord = false;   // 本局是否打破了纪录

// 游戏现在有三个"大状态"，用一个变量统一管理，这叫"状态机"：
//   'start'（开始界面）→ 'playing'（游戏中）→ 'over'（结束画面）→ 按 R 回到 'playing'
// 之前用 gameOver 布尔值只能表达两种状态，状态一多就得换这种写法。
// 选升级的暂停仍由 pendingUpgrades 单独控制——它是 'playing' 内部的"小状态"。
let gameState = 'start';

// 武器属性单独放一个对象，而不是散落的变量——
// 阶段 3 做升级系统时，"升级"其实就是修改这里的数字。
const weapon = {
  fireInterval: 0.45,  // 每隔多少秒发射一发
  fireTimer: 0,        // 距离下次开火还有多久
  bulletSpeed: 420,    // 子弹飞行速度（像素/秒）
  damage: 1,           // 每发子弹造成的伤害
  bulletCount: 1,      // 每次开火射出几发（"多重射击"升级会增加它）
};

// ---------- 处理输入 ----------
// 键盘事件只在"按下/松开的那一瞬间"触发，但游戏需要知道
// "现在这颗键是不是正被按住"，所以用一个对象记录每颗键的状态。
const keys = {};
window.addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; });
window.addEventListener('keyup',   e => { keys[e.key.toLowerCase()] = false; });

// ---------- 敌人种类 ----------
// 敌人种类也做成"数据表"（和升级池同一个思路）。想加新怪，添一行就行。
// appearAt = 生存多少秒后开始出现，让难度随时间分层递进；
// weight = 出现权重，数字越大越常见。
const ENEMY_TYPES = [
  { color: '#e74c3c', radius: 12, speedMin: 70,  speedMax: 110, hp: 2, weight: 5, appearAt: 0 },  // 杂兵：均衡
  { color: '#e67e22', radius: 9,  speedMin: 150, speedMax: 190, hp: 1, weight: 3, appearAt: 20 }, // 疾跑者：快但一碰就碎
  { color: '#9b59b6', radius: 20, speedMin: 40,  speedMax: 55,  hp: 6, weight: 2, appearAt: 45 }, // 坦克：慢但很硬
];

// 加权随机：想象一个转盘，每种敌人占的扇区大小 = 它的 weight。
// 随机选一个落点，然后从头逐个减去权重，落在谁的区间里就选谁。
function pickEnemyType() {
  const available = ENEMY_TYPES.filter(t => survivalTime >= t.appearAt);
  let roll = Math.random() * available.reduce((sum, t) => sum + t.weight, 0);
  for (const t of available) {
    roll -= t.weight;
    if (roll <= 0) return t;
  }
  return available[available.length - 1]; // 浮点数误差的兜底
}

// ---------- 刷怪 ----------
// 敌人从画布边缘外随机位置出生，这样玩家不会被"凭空出现"的怪贴脸。
function spawnEnemy() {
  const side = Math.floor(Math.random() * 4); // 随机选一条边：0上 1下 2左 3右
  let x, y;
  if (side === 0)      { x = Math.random() * canvas.width; y = -20; }
  else if (side === 1) { x = Math.random() * canvas.width; y = canvas.height + 20; }
  else if (side === 2) { x = -20; y = Math.random() * canvas.height; }
  else                 { x = canvas.width + 20; y = Math.random() * canvas.height; }

  const type = pickEnemyType();
  enemies.push({
    x, y,
    radius: type.radius,
    speed: type.speedMin + Math.random() * (type.speedMax - type.speedMin),
    hp: type.hp,
    color: type.color,
  });
}

// ---------- Boss ----------
// 每 60 秒登场一次的巨型单位：血量随玩家等级水涨船高，死后掉一大堆宝石。
function spawnBoss() {
  enemies.push({
    x: Math.random() < 0.5 ? -40 : canvas.width + 40, // 从左右两侧屏幕外进场
    y: Math.random() * canvas.height,
    radius: 34,
    speed: 45,
    hp: 40 + level * 4,
    color: '#c0392b',
    isBoss: true,
  });
  announce('警告，敌方巨型单位来袭');
}

// ---------- 找最近的敌人 ----------
// 这段逻辑原本写在玩家开火的代码里，但现在炮台也需要它——
// 同一段逻辑第二次被需要，就是把它抽成公共函数的最佳时机（不要提前抽象）。
function nearestEnemyTo(x, y) {
  let nearest = null;
  let nearestDist = Infinity;
  for (const e of enemies) {
    const dist = Math.hypot(e.x - x, e.y - y);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = e;
    }
  }
  return { nearest, dist: nearestDist };
}

// ---------- 炮台 ----------
function deployTurret() {
  turrets.push({
    x: player.x, y: player.y, // 部署在玩家当前脚下——放哪里就成了玩家的策略选择
    radius: 11,
    fireTimer: 0,
    life: 12,     // 固定 12 秒后消失（时限制比血量制简单可控，见开发笔记）
    maxLife: 12,
  });
  announce('炮台建造完毕');
}

// ---------- 粒子特效 ----------
// 敌人死亡时朝四面八方炸开一撮小方块。粒子不参与任何游戏规则，
// 纯粹是视觉反馈——但游戏的"打击感"大半来自这类细节。
function spawnParticles(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;  // 随机方向（0~360 度）
    const speed = 60 + Math.random() * 160;     // 速度也随机，炸开才自然
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,  // 又是 cos/sin：角度 → 方向
      vy: Math.sin(angle) * speed,
      life: 0.4,     // 剩余寿命（秒），每帧递减
      maxLife: 0.4,  // 初始寿命，用来计算淡出比例
      color,
    });
  }
}

// ---------- 音效 ----------
// 一个音频文件都不用：Web Audio API 可以直接用代码"合成"声音。
// 原理：oscillator（振荡器）产生指定频率的声波，gain 节点控制音量衰减。
// 频率从高滑向低，听起来像"击中"；从低滑向高，听起来像"获得"——
// 红白机时代的音效就是这么做出来的。
let audioCtx = null; // 不能现在就创建——浏览器规定见下方"开始/重新开始"处
function playSound(freqStart, freqEnd, duration, waveType, volume) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = waveType; // 波形：sine 柔和 / square、sawtooth 尖锐 / triangle 居中
  osc.frequency.setValueAtTime(freqStart, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(freqEnd, audioCtx.currentTime + duration);
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}
// 音效表：起始频率、结束频率、时长、波形、音量。改这些数字就是"调音"，建议乱改玩玩。
const sfx = {
  shoot:   () => playSound(880, 440,  0.08, 'triangle', 0.03),
  kill:    () => playSound(300, 80,   0.15, 'sawtooth', 0.08),
  gem:     () => playSound(660, 1320, 0.10, 'sine',     0.06),
  hurt:    () => playSound(200, 60,   0.30, 'square',   0.12),
  levelup: () => playSound(440, 880,  0.35, 'sine',     0.10),
};

// ---------- 语音播报 ----------
// 红警2那种"Unit ready!"播报官。真正的红警音频受版权保护不能直接用，
// 但浏览器自带文字转语音（Web Speech API），压低音调后意外地有内味儿。
function announce(text) {
  if (!('speechSynthesis' in window)) return; // 老浏览器没有这功能，静默跳过
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = 1.15;  // 语速略快
  u.pitch = 0.7;  // 音调压低，更像军事播报
  u.volume = 0.9;
  speechSynthesis.cancel(); // 新播报打断旧播报，避免台词排队积压
  speechSynthesis.speak(u);
}

// ---------- 升级系统 ----------
// "数据驱动"设计：升级不是写成一堆 if/else，而是一张"表"。
// 每个升级 = 名字 + 描述 + 一个 apply 函数（选中时才执行，去修改对应数值）。
// 好处：以后想加新升级，往表里添一行就行，游戏其他代码一个字不用改。
// 商店物品、技能、成就、关卡配置……几乎所有游戏系统都用这个思路。
// 稀有度表：杀戮尖塔式——越强的升级越难抽到。weight 用的还是加权随机那套。
const RARITY = {
  common: { label: '普通', color: '#95a5a6', weight: 60 },
  rare:   { label: '稀有', color: '#3498db', weight: 30 },
  epic:   { label: '史诗', color: '#f1c40f', weight: 10 },
};

const UPGRADE_POOL = [
  { name: '急速扳机', desc: '射速提升 20%',      rarity: 'common', apply: () => { weapon.fireInterval *= 0.8; } },
  { name: '重型弹头', desc: '子弹伤害 +1',        rarity: 'common', apply: () => { weapon.damage += 1; } },
  { name: '疾风之靴', desc: '移动速度提升 15%',    rarity: 'common', apply: () => { player.speed *= 1.15; } },
  { name: '磁力吸盘', desc: '宝石吸附范围 +60',    rarity: 'common', apply: () => { player.magnetRange += 60; } },
  { name: '生命勋章', desc: '最大生命 +1 并回满血', rarity: 'rare',   apply: () => { player.maxHp += 1; player.hp = player.maxHp; } },
  { name: '多重射击', desc: '每次多射出一发子弹',  rarity: 'epic',   apply: () => { weapon.bulletCount += 1; } },
  { name: '自动炮台', desc: '脚下部署炮台 12 秒',  rarity: 'epic',   apply: () => { deployTurret(); } },
];

// 按稀有度加权抽 3 张不重复的卡：每抽中一张就从候选池里拿走（splice），
// 保证不会抽到重复的——这叫"不放回抽样"。
function pickUpgrades(n) {
  const pool = [...UPGRADE_POOL];
  const picked = [];
  while (picked.length < n && pool.length > 0) {
    let roll = Math.random() * pool.reduce((sum, u) => sum + RARITY[u.rarity].weight, 0);
    for (let i = 0; i < pool.length; i++) {
      roll -= RARITY[pool[i].rarity].weight;
      if (roll <= 0) {
        picked.push(pool.splice(i, 1)[0]);
        break;
      }
    }
  }
  return picked;
}
let pendingUpgrades = null; // 非 null 时表示"正在选升级"，游戏暂停，等玩家按 1/2/3

// ---------- 更新状态 ----------
// dt = 距上一帧过了多少秒（通常约 0.016 秒）。
// 所有移动都写成 "速度 * dt"，这样无论电脑快慢、帧率高低，
// 角色每秒走过的距离都一样——这是游戏开发最重要的习惯之一。
function update(dt) {
  // 只有 'playing' 状态且不在选升级时，世界才流动
  if (gameState !== 'playing' || pendingUpgrades) return;

  survivalTime += dt;

  // --- 玩家移动 ---
  let dx = 0, dy = 0;
  if (keys['w'] || keys['arrowup'])    dy -= 1;
  if (keys['s'] || keys['arrowdown'])  dy += 1;
  if (keys['a'] || keys['arrowleft'])  dx -= 1;
  if (keys['d'] || keys['arrowright']) dx += 1;

  // 斜着走时 dx、dy 同时为 1，直接移动会比横竖走快 41%（勾股定理），
  // 所以要把方向向量"归一化"——除以它的长度，变成长度为 1 的纯方向。
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    player.x += (dx / len) * player.speed * dt;
    player.y += (dy / len) * player.speed * dt;
  }

  // 不许走出画布（clamp：把数值限制在最小值和最大值之间）
  player.x = Math.max(player.radius, Math.min(canvas.width - player.radius, player.x));
  player.y = Math.max(player.radius, Math.min(canvas.height - player.radius, player.y));

  // --- 刷怪计时 ---
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnEnemy();
    // 刷怪间隔随时间缩短：开局 1.2 秒一只，最快 0.35 秒一只，难度慢慢上升
    spawnTimer = Math.max(0.35, 1.2 - survivalTime * 0.02);
  }

  // --- Boss 计时 ---
  bossTimer -= dt;
  if (bossTimer <= 0) {
    spawnBoss();
    bossTimer = 60;
  }

  // --- 敌人追击玩家 ---
  for (const e of enemies) {
    // 指向玩家的方向向量，同样要归一化
    const ex = player.x - e.x;
    const ey = player.y - e.y;
    const elen = Math.hypot(ex, ey);
    if (elen > 0) {
      e.x += (ex / elen) * e.speed * dt;
      e.y += (ey / elen) * e.speed * dt;
    }
  }

  // --- 自动开火 ---
  weapon.fireTimer -= dt;
  if (weapon.fireTimer <= 0 && enemies.length > 0) {
    const { nearest } = nearestEnemyTo(player.x, player.y);
    // 多重射击：以"指向敌人的角度"为中心，把 N 发子弹呈扇形展开。
    // Math.atan2(dy, dx) 把方向向量转成角度；Math.cos/sin 把角度转回方向。
    const baseAngle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
    const spread = 0.15; // 相邻两发子弹的夹角（弧度，约 8.6 度）
    for (let i = 0; i < weapon.bulletCount; i++) {
      // (i - (总数-1)/2) 让子弹以中心线对称分布：3 发时偏移量是 -1、0、+1
      const angle = baseAngle + (i - (weapon.bulletCount - 1) / 2) * spread;
      bullets.push({
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * weapon.bulletSpeed,
        vy: Math.sin(angle) * weapon.bulletSpeed,
        radius: 5,
      });
    }
    sfx.shoot();
    weapon.fireTimer = weapon.fireInterval;
  }

  // --- 炮台开火 + 倒计时 ---
  for (const t of turrets) {
    t.life -= dt;
    t.fireTimer -= dt;
    if (t.fireTimer <= 0 && enemies.length > 0) {
      const { nearest, dist } = nearestEnemyTo(t.x, t.y);
      bullets.push({
        x: t.x, y: t.y,
        vx: ((nearest.x - t.x) / dist) * weapon.bulletSpeed,
        vy: ((nearest.y - t.y) / dist) * weapon.bulletSpeed,
        radius: 5,
      });
      sfx.shoot();
      t.fireTimer = 0.7; // 炮台射速固定，但伤害共用 weapon.damage——吃"重型弹头"的强化
    }
  }
  turrets = turrets.filter(t => t.life > 0);

  // --- 子弹飞行 + 命中判定 ---
  for (const b of bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    for (const e of enemies) {
      const dist = Math.hypot(b.x - e.x, b.y - e.y);
      if (dist < b.radius + e.radius) {
        e.hp -= weapon.damage;
        b.hit = true; // 注意：这里只做标记，不直接删除，原因见下面"清理"部分
        if (e.hp <= 0) {
          e.dead = true;
          killCount += 1;
          // Boss 掉 10 颗宝石，散落在尸体周围；普通怪掉 1 颗
          const drops = e.isBoss ? 10 : 1;
          for (let i = 0; i < drops; i++) {
            gems.push({
              x: e.x + (Math.random() - 0.5) * 70,
              y: e.y + (Math.random() - 0.5) * 70,
              radius: 6,
            });
          }
          spawnParticles(e.x, e.y, e.color);          // 用敌人自己的颜色炸开
          if (e.isBoss) spawnParticles(e.x, e.y, '#f1c40f'); // Boss 死亡双倍排面
          sfx.kill();
        }
        break; // 一发子弹只命中一个敌人
      }
    }
  }

  // --- 清理子弹和敌人 ---
  // 为什么上面只做标记？因为在 for 循环里直接从数组删元素，
  // 后面的元素会整体前移，导致循环跳过下一个元素——这是极经典的 bug。
  // 标准做法：循环里只做标记，循环结束后用 filter 一次性生成"幸存者"新数组。
  bullets = bullets.filter(b =>
    !b.hit &&
    b.x > -20 && b.x < canvas.width + 20 &&  // 飞出画布的子弹也要删，
    b.y > -20 && b.y < canvas.height + 20    // 否则数组越积越大，游戏越来越卡
  );
  enemies = enemies.filter(e => !e.dead);

  // --- 经验宝石：吸附 + 拾取 ---
  for (const g of gems) {
    const dist = Math.hypot(player.x - g.x, player.y - g.y);
    if (dist < player.magnetRange) {
      // 进入吸附范围后宝石自动飞向玩家——省得一颗颗精确走位去踩，手感好很多。
      // 这类"不影响规则、只优化手感"的细节，行话叫 game feel。
      g.x += ((player.x - g.x) / dist) * 320 * dt;
      g.y += ((player.y - g.y) / dist) * 320 * dt;
    }
    if (dist < player.radius + g.radius) {
      g.taken = true;
      xp += 1;
      sfx.gem();
    }
  }
  gems = gems.filter(g => !g.taken);

  // --- 粒子飞散 ---
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  particles = particles.filter(p => p.life > 0);

  // --- 升级判定 ---
  if (xp >= xpToNext) {
    xp -= xpToNext;               // 多出来的经验保留，不浪费
    level += 1;
    xpToNext = Math.floor(xpToNext * 1.4) + 1; // 每级所需经验递增 40%，成长曲线才有节奏
    pendingUpgrades = pickUpgrades(3); // 按稀有度加权抽 3 张不重复的卡
    sfx.levelup();
    // pendingUpgrades 一旦非 null，update 开头就会 return——游戏自动暂停了
  }

  // --- 碰撞检测 ---
  // 两个圆碰到 = 圆心距离 < 两个半径之和。这是最简单也最常用的碰撞判定。
  if (player.invincibleTimer > 0) {
    player.invincibleTimer -= dt;
  } else {
    for (const e of enemies) {
      const dist = Math.hypot(player.x - e.x, player.y - e.y);
      if (dist < player.radius + e.radius) {
        player.hp -= 1;
        player.invincibleTimer = 1; // 受伤后 1 秒无敌
        sfx.hurt();
        if (player.hp === 1) announce('警告，生命值临界');
        if (player.hp <= 0) {
          gameState = 'over';
          // 结算最高纪录：破纪录才写入 localStorage
          if (survivalTime > highScore) {
            highScore = survivalTime;
            localStorage.setItem('survivor-highscore', String(highScore));
            newRecord = true;
            announce('任务失败，但创下了新纪录');
          } else {
            announce('任务失败');
          }
        }
        break;
      }
    }
  }
}

// ---------- 画面渲染 ----------
// 每帧都先清空整个画布再重画所有东西。听起来浪费，
// 但这是标准做法：比追踪"哪里变了"简单得多，性能也完全够。
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 经验宝石：青色小圆
  ctx.fillStyle = '#00d2ff';
  for (const g of gems) {
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 子弹：黄色小圆
  ctx.fillStyle = '#f1c40f';
  for (const b of bullets) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 粒子：颜色继承自被击杀的敌人，随剩余寿命淡出
  for (const p of particles) {
    ctx.globalAlpha = p.life / p.maxLife; // 全局透明度（0~1），寿命越短越透明
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
  }
  ctx.globalAlpha = 1; // 用完必须复原！否则之后画的所有东西都会跟着变透明

  // 敌人：颜色来自各自的种类
  for (const e of enemies) {
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 炮台：方块 + 一圈随剩余寿命缩短的圆环（进度环）
  for (const t of turrets) {
    ctx.fillStyle = '#16a085';
    ctx.fillRect(t.x - 10, t.y - 10, 20, 20);
    ctx.strokeStyle = '#1abc9c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    // 圆环从正上方（-90度）开始，弧长 = 剩余寿命比例 × 整圆
    ctx.arc(t.x, t.y, 17, -Math.PI / 2, -Math.PI / 2 + (t.life / t.maxLife) * Math.PI * 2);
    ctx.stroke();
  }

  // 玩家：绿色圆；无敌时间内闪烁（每 0.1 秒隐藏一下）表示"受伤了"
  const flashing = player.invincibleTimer > 0 && Math.floor(player.invincibleTimer * 10) % 2 === 0;
  if (!flashing) {
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // HUD（屏幕上的信息显示）：血量 + 生存时间
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('♥'.repeat(player.hp) + '♡'.repeat(player.maxHp - player.hp), 16, 30);
  ctx.textAlign = 'center';
  ctx.fillText(`Lv.${level} · 击杀 ${killCount}`, canvas.width / 2, 30);
  ctx.textAlign = 'right';
  ctx.fillText(survivalTime.toFixed(1) + ' 秒', canvas.width - 16, 30);

  // 经验条：画布底部，填充宽度 = 画布宽 × (当前经验 / 升级所需经验)
  ctx.fillStyle = '#333';
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);
  ctx.fillStyle = '#00d2ff';
  ctx.fillRect(0, canvas.height - 10, canvas.width * (xp / xpToNext), 10);

  // 升级三选一：杀戮尖塔式卡牌界面
  if (pendingUpgrades) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f1c40f';
    ctx.font = '40px sans-serif';
    ctx.fillText(`升级！ Lv.${level}`, canvas.width / 2, 120);
    ctx.font = '17px sans-serif';
    ctx.fillStyle = '#888';
    ctx.fillText('按数字键选择一张卡牌', canvas.width / 2, 158);

    // 三张卡牌横排；边框颜色 = 稀有度颜色，一眼看出这次抽得好不好
    const cardW = 210, cardH = 260, gap = 30;
    const startX = (canvas.width - cardW * 3 - gap * 2) / 2;
    pendingUpgrades.forEach((u, i) => {
      const x = startX + i * (cardW + gap);
      const y = 200;
      const r = RARITY[u.rarity];
      ctx.fillStyle = '#20233a';
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 12); // 圆角矩形，canvas 自带方法
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = r.color;
      ctx.font = '15px sans-serif';
      ctx.fillText(`[${i + 1}] · ${r.label}`, x + cardW / 2, y + 42);
      ctx.fillStyle = '#fff';
      ctx.font = '26px sans-serif';
      ctx.fillText(u.name, x + cardW / 2, y + 118);
      ctx.fillStyle = '#aaa';
      ctx.font = '15px sans-serif';
      ctx.fillText(u.desc, x + cardW / 2, y + 165);
    });
  }

  // 游戏结束画面
  if (gameState === 'over') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'; // 半透明黑罩住整个画面
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = '48px sans-serif';
    ctx.fillText('游戏结束', canvas.width / 2, canvas.height / 2 - 20);
    ctx.font = '24px sans-serif';
    ctx.fillText(`生存 ${survivalTime.toFixed(1)} 秒 · 击杀 ${killCount} · 按 R 重新开始`, canvas.width / 2, canvas.height / 2 + 30);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = newRecord ? '#f1c40f' : '#aaa';
    ctx.fillText(
      newRecord ? '★ 新纪录！ ★' : `最高纪录 ${highScore.toFixed(1)} 秒`,
      canvas.width / 2, canvas.height / 2 + 75
    );
  }

  // 开始界面
  if (gameState === 'start') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2ecc71';
    ctx.font = '56px sans-serif';
    ctx.fillText('圆 圈 幸 存 者', canvas.width / 2, 240);
    ctx.fillStyle = '#fff';
    ctx.font = '22px sans-serif';
    ctx.fillText('WASD / 方向键移动，武器自动开火', canvas.width / 2, 320);
    ctx.fillText('捡宝石升级 · 小心橙色疾跑者和紫色坦克', canvas.width / 2, 355);
    ctx.fillStyle = '#f1c40f';
    ctx.fillText('— 按任意键开始 —', canvas.width / 2, 430);
    if (highScore > 0) {
      ctx.fillStyle = '#888';
      ctx.font = '18px sans-serif';
      ctx.fillText(`最高纪录：${highScore.toFixed(1)} 秒`, canvas.width / 2, 480);
    }
  }
}

// ---------- 升级选择 ----------
window.addEventListener('keydown', e => {
  if (pendingUpgrades && ['1', '2', '3'].includes(e.key)) {
    pendingUpgrades[Number(e.key) - 1].apply(); // 执行选中项的 apply 函数
    pendingUpgrades = null;                     // 清空后 update 恢复运行，游戏继续
  }
});

// ---------- 开始 / 重新开始 ----------
window.addEventListener('keydown', e => {
  // 开始界面：按任意键开局。
  // 音频系统放在这里初始化是因为浏览器规定：网页必须等用户主动操作
  // （点击/按键）之后才允许发出声音——防止网页自动播放骚扰用户。
  if (gameState === 'start') {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    gameState = 'playing';
    announce('作战开始');
    return;
  }
  if (gameState === 'over' && e.key.toLowerCase() === 'r') {
    player.x = canvas.width / 2;
    player.y = canvas.height / 2;
    // 升级改过的属性也要恢复初始值——否则重开一局会带着上一局的强化，越玩越简单
    player.maxHp = 3;
    player.hp = 3;
    player.speed = 240;
    player.magnetRange = 90;
    player.invincibleTimer = 0;
    weapon.fireInterval = 0.45;
    weapon.fireTimer = 0;
    weapon.damage = 1;
    weapon.bulletCount = 1;
    enemies = [];
    bullets = [];
    gems = [];
    spawnTimer = 0;
    survivalTime = 0;
    killCount = 0;
    xp = 0;
    xpToNext = 5;
    level = 1;
    pendingUpgrades = null;
    particles = [];
    turrets = [];
    bossTimer = 60;
    newRecord = false;
    gameState = 'playing';
    announce('作战开始');
  }
});

// ---------- 游戏循环 ----------
// requestAnimationFrame 的意思是：告诉浏览器"下一次刷新屏幕前，请调用我这个函数"。
// 我们在函数末尾再次调用它，就形成了每秒约 60 次的循环。
let lastTime = performance.now();
function gameLoop(now) {
  // 计算 dt，并限制最大值：如果玩家切走了标签页几秒钟再回来，
  // dt 会突然变得很大，敌人会"瞬移"到脸上——限制在 0.05 秒以内避免这种情况。
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  update(dt); // 1. + 2. 处理输入并更新状态
  draw();     // 3. 渲染

  requestAnimationFrame(gameLoop); // 预约下一帧，循环永不停止
}
requestAnimationFrame(gameLoop);
