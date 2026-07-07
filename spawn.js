// ============================================================
// spawn.js —— 刷怪导演：按波次表指挥什么时候、在哪里、放什么怪
// 旧版是"公式生成难度"（间隔随时间缩短）；现在是"剧本演出"——
// data.js 的 WAVES 表一分钟一行，这里负责照着剧本执行。
// ============================================================

// 视野外出生距离：屏幕对角线的一半 + 余量，保证怪永远从看不见的地方进场
function viewDist(extra = 60) {
  return Math.hypot(canvas.width, canvas.height) / 2 + extra;
}

// ---------- 通用出生函数 ----------
// 旧版 spawnEnemy 只会"随机角度刷一只随机怪"；一般化之后，
// 普通刷怪/精英/环形怪潮全都是它的调用者，只是参数不同。
// 极坐标思路：角度 + 距离，再用 cos/sin 转回 x/y 坐标。
function spawnEnemyAt(typeId, angle, dist, opts = {}) {
  const type = ENEMY_TYPES[typeId];
  const hp = opts.hpOverride || Math.ceil(type.hp * currentWave().hpMul);
  enemies.push({
    x: player.x + Math.cos(angle) * dist,
    y: player.y + Math.sin(angle) * dist,
    radius: type.radius * (opts.sizeMul || 1),
    speed: (type.speedMin + Math.random() * (type.speedMax - type.speedMin)) * (opts.speedMul || 1),
    hp, maxHp: hp,
    color: type.color,
    xp: type.xp,
    slowTimer: 0,                          // 被"烈日领域"减速的剩余时间
    isElite: opts.isElite || false,
    dropsChest: opts.dropsChest || false,
  });
}

// ---------- 精英怪 ----------
// 放大版的普通怪：体型 1.8 倍、更慢但更硬，死后必掉宝箱（进化的钥匙）。
function spawnElite(typeId) {
  spawnEnemyAt(typeId, Math.random() * Math.PI * 2, viewDist(80), {
    sizeMul: 1.8,
    speedMul: 0.75,
    hpOverride: Math.ceil(30 * currentWave().hpMul + level * 2),
    isElite: true,
    dropsChest: true,
  });
  announce('elite');
}

// ---------- Boss ----------
// 血量由波次表的 event 直接指定（策划手排），不再用公式算。
function spawnBoss(hp) {
  const angle = Math.random() * Math.PI * 2;
  enemies.push({
    x: player.x + Math.cos(angle) * viewDist(120),
    y: player.y + Math.sin(angle) * viewDist(120),
    radius: 34, speed: 45,
    hp, maxHp: hp,
    color: '#c0392b',
    xp: 2, slowTimer: 0,
    isBoss: true, dropsChest: true,
  });
  announce('boss');
}

// ---------- 最终 Boss（第 15 分钟，杀死即通关） ----------
function spawnFinalBoss(hp) {
  const angle = Math.random() * Math.PI * 2;
  enemies.push({
    x: player.x + Math.cos(angle) * viewDist(150),
    y: player.y + Math.sin(angle) * viewDist(150),
    radius: 44, speed: 60,
    hp, maxHp: hp,
    color: '#8e44ad',
    xp: 0, slowTimer: 0,
    isBoss: true, isFinal: true, // isFinal：死亡时触发通关（见 hurtEnemy）
  });
  announce('finalBoss');
}

// ---------- 整点事件 ----------
function triggerWaveEvent(ev) {
  if (!ev) return;
  if (ev.type === 'elite') spawnElite(ev.enemy);
  if (ev.type === 'boss') spawnBoss(ev.hp);
  if (ev.type === 'finalBoss') spawnFinalBoss(ev.hp);
  if (ev.type === 'ring') {
    // 环形怪潮：均分 360 度、同一距离同时进场，从四面八方合围——
    // 还是那套极坐标出生代码，只是角度从"随机"换成"均匀分布"。
    for (let i = 0; i < ev.count && enemies.length < 400; i++) {
      spawnEnemyAt(ev.enemy, (i / ev.count) * Math.PI * 2, viewDist(0) * 0.9);
    }
  }
}

// ---------- 刷怪主逻辑（main.js 的 update 每帧调用） ----------
function updateSpawning(dt) {
  const wave = currentWave();

  // 常规刷怪：间隔和每波只数直接查表
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    for (let i = 0; i < wave.batch && enemies.length < 400; i++) {
      // 400 只上限是"性能保险丝"：防止极端情况下敌人堆积拖垮浏览器
      spawnEnemyAt(pickEnemyTypeId(), Math.random() * Math.PI * 2, viewDist());
    }
    spawnTimer = wave.interval;
  }

  // 整点事件：跨入新的一分钟的那一帧触发一次。
  // 用"上一帧的分钟数"对比检测跨越；调试键快进 60 秒时会直接跳到
  // 落点分钟、只触发落点分钟的事件（跳过中间的）——这是刻意行为，
  // 不然快进 5 分钟瞬间连开 5 场 Boss 战就乱套了。
  const minute = Math.floor(survivalTime / 60);
  if (minute !== lastMinute) {
    lastMinute = minute;
    triggerWaveEvent(currentWave().event);
  }
}
