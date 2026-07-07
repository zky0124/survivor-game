// ============================================================
// weapons.js —— 武器部门：多武器系统 / 被动道具 / 进化 / 升级卡池
//
// 【图纸 vs 实例】这是"类"思想的雏形：
//   WEAPON_TYPES 是"图纸"（每种武器的数值表 + 行为函数，全局只有一份）；
//   weapons 数组里放的是"实例"（照图纸造出来的那一把，记着自己的等级、
//   开火倒计时等私有数据）。升级 = 实例的 level+1，读图纸的下一行数值。
//
// 【行为函数放进数据表】每种武器的差异用三个可选"钩子"表达：
//   fire(w, s)      开火型：每 s.interval 秒被叫一次（返回 true 才算开了火）
//   update(w, s, dt) 持续型：每帧被叫（环绕球的旋转）
//   draw(w, s)      需要自己画东西的武器（光环的圈、环绕球本体）
// 逻辑代码只管按表调用钩子，根本不知道每把武器具体干了什么——
// 加新武器 = 往表里添一行，主循环一个字不用改。
// ============================================================

// ---------- 找最近的敌人 ----------
// 性能小课堂：比较距离远近不需要真开平方！比较 dx²+dy² 和比较
// √(dx²+dy²) 结论一样，但开方（sqrt）很贵、乘法很便宜。
// 每帧要做几万次距离比较，这个优化很划算。最后只开一次方返回真距离。
function nearestEnemyTo(x, y) {
  let nearest = null;
  let bestSq = Infinity;
  for (const e of enemies) {
    if (e.dead) continue;
    const dx = e.x - x, dy = e.y - y;
    const sq = dx * dx + dy * dy;
    if (sq < bestSq) {
      bestSq = sq;
      nearest = e;
    }
  }
  return { nearest, dist: Math.sqrt(bestSq) };
}

// ---------- 乘区函数（被动 + 商店 + 角色的加成汇合点） ----------
// 【现算不改值】旧升级卡直接改数值（player.speed *= 1.15），重开时得手工
// 恢复，容易漏。新被动改成"每次用的时候现场算"：基础值 × 各种加成。
// 好处：加成天生不需要"恢复"——resetRun 清空 passives 数组，加成自然归零。
function passiveLevel(id) {
  const p = passives.find(p => p.id === id);
  return p ? p.level : 0;
}
function damageMult() {
  return (1 + 0.15 * passiveLevel('power'))      // 被动"重型弹头"
       * (1 + 0.05 * shopLevel('damage'))        // 商店"火力校准"
       * (currentCharacter().mods.damage || 1);  // 角色天赋
}
function cooldownMult() {
  return Math.pow(0.92, passiveLevel('cooldown')); // 每级 -8%，乘法叠加防止减到 0
}
function areaMult() {
  return 1 + 0.12 * passiveLevel('area');
}
function moveSpeed() {
  return BASE.playerSpeed
       * (1 + 0.10 * passiveLevel('speed'))
       * (1 + 0.05 * shopLevel('speed'))
       * (currentCharacter().mods.speed || 1);
}
function magnetRange() {
  return (BASE.magnet + 40 * passiveLevel('magnet'))
       * (1 + 0.15 * shopLevel('magnet'));
}

// ---------- 公共伤害出口 ----------
// 所有武器造成伤害都走这一个函数：扣血、判死、掉落、特效、音效一条龙。
// "掉什么"全部收在 dropLoot 一个口子里，以后加新掉落物只改一处。
function hurtEnemy(e, dmg) {
  e.hp -= dmg;
  if (e.hp <= 0 && !e.dead) {
    e.dead = true;
    killCount += 1;
    dropLoot(e);
    spawnParticles(e.x, e.y, e.color);
    if (e.isBoss) spawnParticles(e.x, e.y, '#f1c40f'); // Boss 死亡双倍排面
    sfx.kill();
    if (e.isFinal) endRun(true); // 最终 Boss 倒下 = 通关！（endRun 在 main.js）
  }
}

function dropLoot(e) {
  if (e.isFinal) return; // 最终 Boss 不掉东西——奖励是通关本身
  // 宝箱：精英和 Boss 必掉（进化的钥匙）
  if (e.dropsChest) {
    pickups.push({ x: e.x, y: e.y, type: 'chest' });
  }
  // 经验宝石：价值 = 敌人的 xp（坦克 2、蛮兵 3……价值高的画大一号）
  const gemCount = e.isBoss ? 10 : (e.isElite ? 4 : 1);
  for (let i = 0; i < gemCount; i++) {
    gems.push({
      x: e.x + (Math.random() - 0.5) * 70,
      y: e.y + (Math.random() - 0.5) * 70,
      radius: (e.xp || 1) >= 2 ? 8 : 6,
      value: e.xp || 1,
    });
  }
  // 金币：精英/Boss 必掉大额，普通怪 2% 掉 1 枚
  if (e.isBoss)       pickups.push({ x: e.x + 20, y: e.y, type: 'coin', value: 15 });
  else if (e.isElite) pickups.push({ x: e.x + 20, y: e.y, type: 'coin', value: 10 });
  else if (Math.random() < 0.02) pickups.push({ x: e.x, y: e.y, type: 'coin', value: 1 });
  // 地面道具：普通怪 1.2% 掉落，种类加权——鸡腿常见、磁铁次之、炸弹稀有。
  // 炸弹一响清全场太痛快，掉太多反而把游戏节奏（和宝石收入）炸没了。
  else if (Math.random() < 0.012) {
    const roll = Math.random();
    const type = roll < 0.45 ? 'meat' : (roll < 0.82 ? 'magnet' : 'bomb');
    pickups.push({ x: e.x, y: e.y, type });
  }
}

// ---------- 武器图纸表 ----------
// levels 每级一行"完整属性"（不是增量）：想知道 Lv5 什么样，看第 5 行；
// 调平衡直接改数字。note 一鱼两吃：既是设计备忘，也是升级卡上的文案。
// evolvedOnly: true 的行是进化形态——永不进入卡池，只能靠开宝箱进化获得。
const WEAPON_LIMIT = 4;  // 武器槽上限
const PASSIVE_LIMIT = 4; // 被动槽上限

// 直射弹系列共用的开火逻辑（进化形态也用它，只是数值和颜色不同）。
// this 指向武器图纸本身——用图纸的颜色画子弹。
function blasterFire(w, s) {
  const { nearest } = nearestEnemyTo(player.x, player.y);
  if (!nearest) return false; // 没有敌人就不开火（也不重置冷却，见 updateWeapons）
  const baseAngle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
  const spread = 0.15; // 相邻两发子弹的夹角（弧度，约 8.6 度）
  for (let i = 0; i < s.count; i++) {
    const angle = baseAngle + (i - (s.count - 1) / 2) * spread;
    bullets.push({
      x: player.x, y: player.y,
      vx: Math.cos(angle) * s.speed,
      vy: Math.sin(angle) * s.speed,
      radius: 5,
      damage: s.damage * damageMult(),
      pierce: s.pierce || 0, // 还能穿透几个敌人（0 = 碰到第一个就消失）
      color: this.color,
    });
  }
  sfx.shoot();
  return true;
}

// 环绕球系列共用：每 0.4 秒一次"伤害节拍"。
// 为什么不每帧结算？接触型武器每帧都碰着敌人，逐帧扣血会一秒打 60 下，
// 数值瞬间失控。改成节拍制，伤害多高一目了然、可控可调。
function orbitUpdate(w, s, dt) {
  w.angle += s.spin * dt; // 球围着玩家公转
  w.tickTimer -= dt;
  if (w.tickTimer > 0) return;
  w.tickTimer = 0.4;
  const dist = s.dist * areaMult();
  for (let i = 0; i < s.count; i++) {
    const a = w.angle + (i / s.count) * Math.PI * 2; // 球均匀分布在圆周上
    const bx = player.x + Math.cos(a) * dist;
    const by = player.y + Math.sin(a) * dist;
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - bx, dy = e.y - by, rr = s.size + e.radius;
      if (dx * dx + dy * dy < rr * rr) hurtEnemy(e, s.damage * damageMult());
    }
  }
}
function orbitDraw(w, s) {
  const dist = s.dist * areaMult();
  ctx.fillStyle = this.color;
  for (let i = 0; i < s.count; i++) {
    const a = w.angle + (i / s.count) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(player.x + Math.cos(a) * dist, player.y + Math.sin(a) * dist, s.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

// 光环系列共用：fire 钩子当"伤害节拍"用（interval 就是节拍间隔）
function auraFire(w, s) {
  const r = s.radius * areaMult();
  for (const e of enemies) {
    if (e.dead) continue;
    const dx = e.x - player.x, dy = e.y - player.y, rr = r + e.radius;
    if (dx * dx + dy * dy < rr * rr) {
      hurtEnemy(e, s.damage * damageMult());
      if (s.slow) e.slowTimer = 0.5; // 进化形态：圈内敌人被减速
    }
  }
  return true; // 圈里没人也算"开了火"——否则敌人一进圈就瞬间挨打，不公平
}
function auraDraw(w, s) {
  const r = s.radius * areaMult();
  ctx.fillStyle = this.fill;
  ctx.beginPath();
  ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = this.color;
  ctx.lineWidth = 2;
  ctx.stroke();
}

// 飞斧系列共用：往斜上方抛，受重力下坠，画出抛物线，可穿透
function axeFire(w, s) {
  for (let i = 0; i < s.count; i++) {
    bullets.push({
      x: player.x, y: player.y,
      vx: (Math.random() - 0.5) * 260,        // 左右随机散开
      vy: -480 - Math.random() * 120,         // 向上抛出
      gravity: 900,                            // 每秒下坠加速度（updateBullets 处理）
      radius: 9,
      damage: s.damage * damageMult(),
      pierce: s.pierce,
      life: 2.5,                               // 2.5 秒后消失（抛物线早已飞出屏幕）
      spin: 8, angle: Math.random() * Math.PI, // 旋转（纯视觉）
      color: this.color,
    });
  }
  sfx.shoot();
  return true;
}

// 落雷系列共用：随机点名视野内的敌人，落点小范围溅射
function thunderFire(w, s) {
  const rangeSq = Math.pow(Math.hypot(canvas.width, canvas.height) / 2, 2);
  const inView = enemies.filter(e => {
    if (e.dead) return false;
    const dx = e.x - player.x, dy = e.y - player.y;
    return dx * dx + dy * dy < rangeSq; // 只劈看得见的敌人，别浪费在屏幕外
  });
  if (inView.length === 0) return false;
  const aoe = s.aoe * areaMult();
  for (let i = 0; i < s.count; i++) {
    const target = inView[Math.floor(Math.random() * inView.length)];
    for (const e of enemies) {
      if (e.dead) continue;
      const dx = e.x - target.x, dy = e.y - target.y;
      if (dx * dx + dy * dy < aoe * aoe) hurtEnemy(e, s.damage * damageMult());
    }
    // 闪电视觉：一道从天而降的亮线（bolt 字段的粒子会被画成竖线）+ 落点碎光
    particles.push({ x: target.x, y: target.y, vx: 0, vy: 0, life: 0.25, maxLife: 0.25, color: '#f7ef8a', bolt: 420 });
    spawnParticles(target.x, target.y, '#f7ef8a');
  }
  sfx.thunder();
  return true;
}

// 炮台系列共用：fire = 部署一座（各级数值见等级表）
function turretFire(w, s) {
  deployTurret(s);
  return true;
}

const WEAPON_TYPES = [
  {
    id: 'blaster', name: '直射弹', desc: '自动射向最近的敌人', color: '#f1c40f',
    rarity: 'common', maxLevel: 8, evolvesWith: 'power',
    levels: [
      { damage: 2, interval: 0.45, count: 1, speed: 420, note: '' },
      { damage: 3, interval: 0.45, count: 1, speed: 420, note: '伤害 +1' },
      { damage: 3, interval: 0.45, count: 2, speed: 420, note: '多射一发' },
      { damage: 4, interval: 0.40, count: 2, speed: 420, note: '伤害 +1，射速提升' },
      { damage: 4, interval: 0.40, count: 3, speed: 460, note: '多射一发，弹速提升' },
      { damage: 5, interval: 0.35, count: 3, speed: 460, note: '伤害 +1，射速提升' },
      { damage: 5, interval: 0.35, count: 4, speed: 500, note: '多射一发，弹速提升' },
      { damage: 6, interval: 0.30, count: 4, speed: 500, note: '伤害 +1，射速提升' },
    ],
    fire: blasterFire,
  },
  {
    id: 'orbit', name: '环绕球', desc: '围绕自身旋转的护体法球', color: '#48dbfb',
    rarity: 'common', maxLevel: 8, evolvesWith: 'magnet',
    levels: [
      { count: 1, damage: 3, dist: 70,  size: 10, spin: 2.2, note: '' },
      { count: 2, damage: 3, dist: 70,  size: 10, spin: 2.2, note: '多一颗球' },
      { count: 2, damage: 4, dist: 80,  size: 10, spin: 2.4, note: '伤害 +1，范围更大' },
      { count: 3, damage: 4, dist: 80,  size: 11, spin: 2.4, note: '多一颗球' },
      { count: 3, damage: 6, dist: 90,  size: 11, spin: 2.7, note: '伤害 +2，转速更快' },
      { count: 4, damage: 6, dist: 90,  size: 12, spin: 2.7, note: '多一颗球' },
      { count: 4, damage: 7, dist: 100, size: 12, spin: 3.0, note: '伤害 +1，范围更大' },
      { count: 4, damage: 8, dist: 110, size: 13, spin: 3.3, note: '伤害 +1，范围与转速提升' },
    ],
    update: orbitUpdate, draw: orbitDraw,
  },
  {
    id: 'aura', name: '灼烧光环', desc: '持续灼烧身边的敌人', color: '#e056fd', fill: 'rgba(224, 86, 253, 0.10)',
    rarity: 'rare', maxLevel: 8, evolvesWith: 'area',
    levels: [
      { radius: 80,  damage: 1, interval: 0.75, note: '' },
      { radius: 90,  damage: 1, interval: 0.70, note: '范围更大，灼烧更快' },
      { radius: 95,  damage: 2, interval: 0.70, note: '伤害 +1' },
      { radius: 105, damage: 2, interval: 0.65, note: '范围更大，灼烧更快' },
      { radius: 115, damage: 2, interval: 0.60, note: '范围更大，灼烧更快' },
      { radius: 125, damage: 3, interval: 0.55, note: '伤害 +1，灼烧更快' },
      { radius: 135, damage: 3, interval: 0.50, note: '范围更大，灼烧更快' },
      { radius: 150, damage: 3, interval: 0.50, note: '范围大幅提升' },
    ],
    fire: auraFire, draw: auraDraw,
  },
  {
    id: 'axe', name: '飞斧', desc: '抛出划出弧线的穿透飞斧', color: '#e67e22',
    rarity: 'common', maxLevel: 8, evolvesWith: 'speed',
    levels: [
      { count: 1, damage: 5,  pierce: 2, interval: 1.10, note: '' },
      { count: 1, damage: 6,  pierce: 2, interval: 1.00, note: '伤害 +1，出手更快' },
      { count: 2, damage: 6,  pierce: 3, interval: 1.00, note: '多一把斧头，穿透 +1' },
      { count: 2, damage: 8,  pierce: 3, interval: 0.95, note: '伤害 +2' },
      { count: 2, damage: 9,  pierce: 4, interval: 0.90, note: '伤害 +1，穿透 +1' },
      { count: 3, damage: 9,  pierce: 4, interval: 0.85, note: '多一把斧头' },
      { count: 3, damage: 11, pierce: 5, interval: 0.80, note: '伤害 +2，穿透 +1' },
      { count: 4, damage: 12, pierce: 5, interval: 0.70, note: '多一把斧头，伤害 +1' },
    ],
    fire: axeFire,
  },
  {
    id: 'thunder', name: '落雷', desc: '天雷随机劈向敌人并溅射', color: '#f7ef8a',
    rarity: 'rare', maxLevel: 8, evolvesWith: 'cooldown',
    levels: [
      { count: 1, damage: 8,  aoe: 50, interval: 1.50, note: '' },
      { count: 1, damage: 10, aoe: 55, interval: 1.40, note: '伤害与范围提升' },
      { count: 2, damage: 10, aoe: 55, interval: 1.40, note: '多一道雷' },
      { count: 2, damage: 12, aoe: 60, interval: 1.30, note: '伤害与范围提升' },
      { count: 3, damage: 12, aoe: 60, interval: 1.25, note: '多一道雷' },
      { count: 3, damage: 14, aoe: 65, interval: 1.20, note: '伤害与范围提升' },
      { count: 4, damage: 14, aoe: 65, interval: 1.15, note: '多一道雷' },
      { count: 4, damage: 16, aoe: 70, interval: 1.10, note: '伤害与范围提升' },
    ],
    fire: thunderFire,
  },
  {
    id: 'turret', name: '自动炮台', desc: '定期在脚下部署自动炮台', color: '#16a085',
    rarity: 'epic', maxLevel: 8, evolvesWith: 'maxhp',
    levels: [
      { interval: 8.0, life: 12, tDamage: 2, tRate: 0.70, note: '' },
      { interval: 7.5, life: 12, tDamage: 3, tRate: 0.65, note: '炮弹伤害 +1，射速提升' },
      { interval: 7.0, life: 13, tDamage: 3, tRate: 0.60, note: '部署更快，炮台更耐久' },
      { interval: 6.5, life: 13, tDamage: 4, tRate: 0.60, note: '炮弹伤害 +1' },
      { interval: 6.0, life: 14, tDamage: 4, tRate: 0.55, note: '部署与射速提升' },
      { interval: 5.5, life: 14, tDamage: 5, tRate: 0.50, note: '炮弹伤害 +1' },
      { interval: 5.0, life: 15, tDamage: 5, tRate: 0.50, note: '部署更快，炮台更耐久' },
      { interval: 4.5, life: 15, tDamage: 6, tRate: 0.45, note: '全面强化' },
    ],
    fire: turretFire,
  },

  // ===== 进化形态（evolvedOnly：不进卡池，开宝箱质变获得） =====
  {
    id: 'blaster_evo', name: '荷电粒子炮', desc: '穿透 3 个敌人的三连光束', color: '#00f5d4',
    rarity: 'epic', maxLevel: 1, evolvedOnly: true,
    levels: [{ damage: 10, interval: 0.30, count: 3, speed: 560, pierce: 3, note: '' }],
    fire: blasterFire,
  },
  {
    id: 'orbit_evo', name: '星环', desc: '六颗巨球组成的行星环', color: '#a29bfe',
    rarity: 'epic', maxLevel: 1, evolvedOnly: true,
    levels: [{ count: 6, damage: 10, dist: 130, size: 16, spin: 3.5, note: '' }],
    update: orbitUpdate, draw: orbitDraw,
  },
  {
    id: 'aura_evo', name: '烈日领域', desc: '巨大灼烧领域，圈内敌人减速', color: '#ff9f43', fill: 'rgba(255, 159, 67, 0.12)',
    rarity: 'epic', maxLevel: 1, evolvedOnly: true,
    levels: [{ radius: 190, damage: 5, interval: 0.50, slow: true, note: '' }],
    fire: auraFire, draw: auraDraw,
  },
  {
    id: 'axe_evo', name: '回旋巨斧', desc: '无限穿透的巨斧风暴', color: '#d63031',
    rarity: 'epic', maxLevel: 1, evolvedOnly: true,
    levels: [{ count: 3, damage: 14, pierce: 999, interval: 0.80, note: '' }], // 999 穿透 ≈ 无限
    fire: axeFire,
  },
  {
    id: 'thunder_evo', name: '天罚风暴', desc: '六道巨雷的大范围轰炸', color: '#74b9ff',
    rarity: 'epic', maxLevel: 1, evolvedOnly: true,
    levels: [{ count: 6, damage: 16, aoe: 110, interval: 1.00, note: '' }],
    fire: thunderFire,
  },
  {
    id: 'turret_evo', name: '永固要塞', desc: '永久存在的要塞炮台（最多两座）', color: '#1abc9c',
    rarity: 'epic', maxLevel: 1, evolvedOnly: true,
    levels: [{ interval: 6.0, life: 9999, tDamage: 6, tRate: 0.35, permanent: true, note: '' }],
    fire: turretFire,
  },
];

function weaponType(id) { return WEAPON_TYPES.find(t => t.id === id); }

// 造一个武器实例。baseId 记住"出厂型号"：进化后 id 会换成进化形态，
// 但 baseId 不变——卡池靠它查重，防止进化后原型武器又出现在卡池里。
function makeWeapon(id) {
  return { id, baseId: id, level: 1, timer: 0, angle: 0, tickTimer: 0, evolved: false };
}

// ---------- 武器统一驱动器 ----------
// 主循环每帧只调这一个函数：遍历所有武器实例，按图纸调钩子。
function updateWeapons(dt) {
  for (const w of weapons) {
    const W = weaponType(w.id);
    const s = W.levels[w.level - 1]; // 当前等级那一行数值
    if (W.update) W.update(w, s, dt);
    if (W.fire) {
      w.timer -= dt;
      // fire 返回 false（比如没有敌人可打）就不重置冷却——
      // 敌人一出现立刻补上这一发，不浪费玩家的时间
      if (w.timer <= 0 && W.fire(w, s)) {
        w.timer = s.interval * cooldownMult();
      }
    }
  }
  updateTurrets(dt);
}

// 武器的自绘钩子（光环的圈、环绕球本体），draw() 世界层每帧调用
function drawWeapons() {
  for (const w of weapons) {
    const W = weaponType(w.id);
    if (W.draw) W.draw(w, W.levels[w.level - 1]);
  }
}

// ---------- 炮台 ----------
function deployTurret(s) {
  // 播报只在"场上还没有炮台"时触发一次——炮台现在每几秒就部署一座，
  // 每次都喊"建造完毕"会吵死人，还会打断更重要的 Boss 警报
  const first = turrets.length === 0;
  turrets.push({
    x: player.x, y: player.y, // 部署在玩家当前脚下——放哪里就成了玩家的策略选择
    radius: 11,
    fireTimer: 0,
    life: s.life, maxLife: s.life,
    damage: s.tDamage,
    rate: s.tRate,
    permanent: s.permanent || false,
  });
  // 永固要塞：最多两座，超编就拆最旧的那座
  if (s.permanent) {
    const perms = turrets.filter(t => t.permanent);
    if (perms.length > 2) turrets.splice(turrets.indexOf(perms[0]), 1);
  }
  if (first) announce('turret');
}

function updateTurrets(dt) {
  for (const t of turrets) {
    if (!t.permanent) t.life -= dt;
    t.fireTimer -= dt;
    if (t.fireTimer <= 0 && enemies.length > 0) {
      const { nearest, dist } = nearestEnemyTo(t.x, t.y);
      if (!nearest) continue;
      bullets.push({
        x: t.x, y: t.y,
        vx: ((nearest.x - t.x) / dist) * 420,
        vy: ((nearest.y - t.y) / dist) * 420,
        radius: 5,
        damage: t.damage * damageMult(), // 炮台也吃全局伤害加成
        color: '#1abc9c',
      });
      sfx.shoot();
      t.fireTimer = t.rate;
    }
  }
  turrets = turrets.filter(t => t.permanent || t.life > 0);
}

// ---------- 被动道具表 ----------
// 五个名字继承自旧升级卡，老玩家零学习成本。效果全部通过上面的乘区函数生效，
// 唯一的例外是"生命勋章"——它需要立刻改 maxHp，所以给它一个 onLevel 钩子。
const PASSIVE_TYPES = [
  { id: 'power',    name: '重型弹头', desc: '所有武器伤害 +15%/级',  rarity: 'common', maxLevel: 5 },
  { id: 'cooldown', name: '急速扳机', desc: '所有武器冷却 -8%/级',   rarity: 'common', maxLevel: 5 },
  { id: 'speed',    name: '疾风之靴', desc: '移动速度 +10%/级',      rarity: 'common', maxLevel: 5 },
  { id: 'magnet',   name: '磁力吸盘', desc: '宝石吸附范围 +40/级',   rarity: 'common', maxLevel: 5 },
  { id: 'area',     name: '放大镜',   desc: '攻击范围 +12%/级',      rarity: 'rare',   maxLevel: 5 },
  { id: 'maxhp',    name: '生命勋章', desc: '最大生命 +1 并回满血',  rarity: 'rare',   maxLevel: 5,
    onLevel: () => { player.maxHp += 1; player.hp = player.maxHp; } },
];
function passiveType(id) { return PASSIVE_TYPES.find(p => p.id === id); }

// 获得/升级被动：没有就 push 新实例，有就 +1 级；即时型钩子最后触发
function gainPassive(id) {
  const p = passives.find(p => p.id === id);
  if (p) p.level += 1;
  else passives.push({ id, level: 1 });
  const hook = passiveType(id).onLevel;
  if (hook) hook();
}

// ---------- 进化配方表 ----------
// VS 的招牌系统：武器满级 + 持有对应被动（任意级）→ 开宝箱时质变。
// from 用 baseId 匹配（原型），into 是进化形态的 id。
const EVOLUTIONS = [
  { from: 'blaster', needs: 'power',    into: 'blaster_evo' },
  { from: 'orbit',   needs: 'magnet',   into: 'orbit_evo'   },
  { from: 'aura',    needs: 'area',     into: 'aura_evo'    },
  { from: 'axe',     needs: 'speed',    into: 'axe_evo'     },
  { from: 'thunder', needs: 'cooldown', into: 'thunder_evo' },
  { from: 'turret',  needs: 'maxhp',    into: 'turret_evo'  },
];

// 开宝箱：优先触发进化；没有可进化的就随机强化一项；全满了就回满血。
// 返回"开到了什么"的描述对象 { kind, name, desc, color }——
// 逻辑与表现分离：这里只管结算，隆重的开箱演出交给 chestReveal（main.js/ui.js）。
function openChest() {
  for (const w of weapons) {
    const W = weaponType(w.id);
    if (!w.evolved && w.level >= W.maxLevel) {
      const recipe = EVOLUTIONS.find(r => r.from === w.baseId && passiveLevel(r.needs) > 0);
      if (recipe) {
        // 进化的全部实现就这三行：实例换图纸。等级回 1（进化形态只有一级，
        // 数值已经是完全体），evolved 标记防止重复进化。
        w.id = recipe.into;
        w.level = 1;
        w.evolved = true;
        announce('evolve');
        flashTimer = 0.8;
        flashColor = '#f1c40f';
        const into = weaponType(recipe.into);
        return { kind: 'evolve', name: into.name, desc: into.desc, color: into.color };
      }
    }
  }
  // 兜底：随机把一个没满级的武器或被动 +1 级——宝箱永远不落空。
  // 候选闭包执行后各自返回描述对象，供开箱演出展示。
  const candidates = [];
  for (const w of weapons) {
    if (!w.evolved && w.level < weaponType(w.id).maxLevel) {
      candidates.push(() => {
        w.level += 1;
        const W = weaponType(w.id);
        return { kind: 'upgrade', name: W.name, desc: `武器等级提升至 Lv${w.level}`, color: W.color };
      });
    }
  }
  for (const p of passives) {
    if (p.level < passiveType(p.id).maxLevel) {
      candidates.push(() => {
        gainPassive(p.id);
        return { kind: 'upgrade', name: passiveType(p.id).name, desc: `被动等级提升至 Lv${p.level}`, color: '#8f98a8' };
      });
    }
  }
  if (candidates.length > 0) {
    sfx.levelup();
    return candidates[Math.floor(Math.random() * candidates.length)]();
  }
  player.hp = player.maxHp; // 真的全满了：回满血也不错
  sfx.gem();
  return { kind: 'heal', name: '完全修复', desc: '生命全部回复', color: '#2ecc71' };
}

// ---------- 动态升级卡池 ----------
// 旧版是 7 张固定卡；现在卡池根据"你有什么"现场生成：
//   已有武器 → "+1 级"卡（文案直接用等级表下一行的 note）
//   武器槽没满 → 没拥有的新武器卡
//   被动同理。全满了 → 兜底补给卡，保证永远凑得齐三张。
// 生成的卡保持旧卡的 { name, desc, rarity, apply } 形状，
// 所以选卡的键盘/触屏/绘制代码一行都不用改——接口不变，实现随便换。
function buildUpgradeChoices() {
  const pool = [];
  for (const w of weapons) {
    const W = weaponType(w.id);
    if (w.level < W.maxLevel) {
      pool.push({
        name: W.name, tag: `Lv${w.level} → ${w.level + 1}`,
        desc: W.levels[w.level].note, // 下一级那行的 note 就是卡面文案
        rarity: W.rarity,
        apply: () => { w.level += 1; },
      });
    }
  }
  if (weapons.length < WEAPON_LIMIT) {
    for (const W of WEAPON_TYPES) {
      if (W.evolvedOnly) continue;
      if (weapons.some(w => w.baseId === W.id)) continue; // baseId 查重：进化了也不再上架
      pool.push({
        name: W.name, tag: '新武器！', desc: W.desc, rarity: W.rarity,
        apply: () => { weapons.push(makeWeapon(W.id)); },
      });
    }
  }
  for (const P of PASSIVE_TYPES) {
    const lv = passiveLevel(P.id);
    if (lv > 0 && lv < P.maxLevel) {
      pool.push({ name: P.name, tag: `Lv${lv} → ${lv + 1}`, desc: P.desc, rarity: P.rarity,
        apply: () => gainPassive(P.id) });
    } else if (lv === 0 && passives.length < PASSIVE_LIMIT) {
      pool.push({ name: P.name, tag: '新被动', desc: P.desc, rarity: P.rarity,
        apply: () => gainPassive(P.id) });
    }
  }
  if (pool.length < 3) { // 一切都满了：兜底补给卡
    pool.push({ name: '战地口粮', tag: '补给', desc: '回复 1 点生命', rarity: 'common',
      apply: () => { player.hp = Math.min(player.maxHp, player.hp + 1); } });
    pool.push({ name: '战利品',   tag: '补给', desc: '金币 +25', rarity: 'common',
      apply: () => { goldEarned += 25; } });
    pool.push({ name: '经验胶囊', tag: '补给', desc: '经验 +20', rarity: 'common',
      apply: () => { xp += 20; } });
  }
  return pickWeighted(pool, 3);
}

// 按稀有度加权抽 n 张不重复的卡（不放回抽样）。
// 旧版叫 pickUpgrades 且池子写死；现在池子作为参数传入，谁都能用它抽奖。
function pickWeighted(pool, n) {
  const rest = [...pool];
  const picked = [];
  while (picked.length < n && rest.length > 0) {
    let roll = Math.random() * rest.reduce((sum, u) => sum + RARITY[u.rarity].weight, 0);
    for (let i = 0; i < rest.length; i++) {
      roll -= RARITY[rest[i].rarity].weight;
      if (roll <= 0) {
        picked.push(rest.splice(i, 1)[0]);
        break;
      }
    }
  }
  return picked;
}
