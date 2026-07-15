// ============================================================
// 圆圈幸存者 —— main.js：游戏的发动机
//
// 一个游戏程序的骨架只有三件事，每秒重复约 60 次：
//   1. 处理输入（玩家按了什么键？）
//   2. 更新状态（所有东西的位置、血量怎么变？）
//   3. 画面渲染（把当前状态画到屏幕上）
// 这个循环就叫"游戏循环"，是所有游戏的心脏。
//
// 本文件排在所有 <script> 的最后：等状态（state.js）、声音（audio.js）、
// 数据表（data.js）、武器（weapons.js）、刷怪（spawn.js）、界面（ui.js）
// 都就位了，才在文件末尾"点火"启动游戏循环。
// ============================================================

// ---------- 粒子特效 ----------
// 敌人死亡时朝四面八方炸开一撮小方块。粒子不参与任何游戏规则，
// 纯粹是视觉反馈——但游戏的"打击感"大半来自这类细节。
function spawnParticles(x, y, color) {
  if (particles.length > 300) return; // 粒子上限：炸弹一口气清掉几百只怪时别把浏览器画死
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 160;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.4,
      maxLife: 0.4,
      color,
    });
  }
}

// ---------- 更新状态 ----------
// dt = 距上一帧过了多少秒。所有移动都写成"速度 * dt"，
// 无论电脑快慢、帧率高低，每秒走过的距离都一样。
//
// update 本体现在是一张"目录"：世界里每类东西各管各的小函数，
// 想找"宝石是怎么被吸过来的"直接跳 updateGems，不用在 200 行里翻。
function update(dt) {
  // 开宝箱演出期间世界冻结，只有演出自己的动画在走
  if (chestReveal) { updateChestReveal(dt); return; }
  // 只有 'playing' 状态、不在选升级、没按暂停时，世界才流动
  if (gameState !== 'playing' || pendingUpgrades || paused) return;

  survivalTime += dt;

  updatePlayerMove(dt);
  updateSpawning(dt);   // 刷怪导演（spawn.js，按波次表执行）
  updateEnemies(dt);
  updateWeapons(dt);    // 武器统一驱动器（weapons.js，含炮台）
  updateBullets(dt);
  updateGems(dt);
  updatePickups(dt);
  updateParticles(dt);
  checkLevelUp();
  checkPlayerHit(dt);
}

// --- 玩家移动 ---
function updatePlayerMove(dt) {
  let dx = 0, dy = 0;
  if (keys['w'] || keys['arrowup'])    dy -= 1;
  if (keys['s'] || keys['arrowdown'])  dy += 1;
  if (keys['a'] || keys['arrowleft'])  dx -= 1;
  if (keys['d'] || keys['arrowright']) dx += 1;

  // 触屏摇杆：摇杆的偏移量本身就是移动方向
  if (joystick.active && (joystick.dx !== 0 || joystick.dy !== 0)) {
    dx = joystick.dx;
    dy = joystick.dy;
  }

  // 斜着走时 dx、dy 同时为 1，直接移动会比横竖走快 41%（勾股定理），
  // 所以要把方向向量"归一化"——除以它的长度，变成长度为 1 的纯方向。
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    // moveSpeed() 现算：基础速度 × 被动"疾风之靴" × 商店 × 角色天赋
    player.x += (dx / len) * moveSpeed() * dt;
    player.y += (dy / len) * moveSpeed() * dt;
  }
}

// --- 敌人追击玩家 + 掉队回收 ---
function updateEnemies(dt) {
  const recycleDist = viewDist(400); // 掉队线：比出生环再远 400 像素
  for (const e of enemies) {
    let sp = e.speed;
    if (e.slowTimer > 0) { // 被"烈日领域"灼烧过：短暂减速
      e.slowTimer -= dt;
      sp *= 0.6;
    }
    const ex = player.x - e.x;
    const ey = player.y - e.y;
    const elen = Math.hypot(ex, ey);
    if (elen > 0) {
      e.x += (ex / elen) * sp * dt;
      e.y += (ey / elen) * sp * dt;
    }
    // 被甩得太远的怪不删除，而是"传送"回玩家四周的出生环重新进场。
    // 不回收的话，跑得快的玩家身后会拖着几百只永远追不上的怪，
    // 占满 400 只上限后前方就没怪可刷了——吸血鬼幸存者也是这么解决的。
    if (elen > recycleDist && !e.isFinal) {
      const a = Math.random() * Math.PI * 2;
      e.x = player.x + Math.cos(a) * viewDist();
      e.y = player.y + Math.sin(a) * viewDist();
    }
  }
}

// --- 子弹飞行 + 命中判定 ---
function updateBullets(dt) {
  for (const b of bullets) {
    if (b.gravity) b.vy += b.gravity * dt; // 飞斧：每帧给垂直速度加一点，直线就弯成了抛物线
    if (b.spin) b.angle += b.spin * dt;    // 旋转（纯视觉）
    if (b.life !== undefined) {            // 有寿命的弹（飞斧）：到点消失
      b.life -= dt;
      if (b.life <= 0) { b.hit = true; continue; }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // 穿透弹刚打中一个敌人后有一小段"免疫窗"，否则它和敌人重叠的
    // 那几帧会每帧都结算一次伤害，数值瞬间失控。
    if (b.hitCooldown > 0) { b.hitCooldown -= dt; continue; }

    for (const e of enemies) {
      if (e.dead) continue;
      // 平方距离比较：省掉开方（见 weapons.js 的性能小课堂）
      const dx = b.x - e.x, dy = b.y - e.y, rr = b.radius + e.radius;
      if (dx * dx + dy * dy < rr * rr) {
        hurtEnemy(e, b.damage);
        if (b.pierce > 0) {
          b.pierce -= 1;        // 还有穿透次数：继续飞
          b.hitCooldown = 0.12;
        } else {
          b.hit = true;         // 只做标记不删除——循环里删数组元素是经典 bug
        }
        break;
      }
    }
  }
  // 标记完统一 filter 清理（"标记 + 过滤"模式）
  const cullDist = Math.hypot(canvas.width, canvas.height);
  bullets = bullets.filter(b =>
    !b.hit && Math.hypot(b.x - player.x, b.y - player.y) < cullDist
  );
  enemies = enemies.filter(e => !e.dead);
}

// --- 经验宝石：吸附 + 拾取 ---
function updateGems(dt) {
  const range = magnetRange(); // 现算：基础范围 × 被动"磁力吸盘" × 商店
  for (const g of gems) {
    const dx = player.x - g.x, dy = player.y - g.y;
    const dist = Math.hypot(dx, dy);
    // vacuum = 捡到"磁铁"道具后的全场吸附，速度比普通吸附快得多
    const pull = g.vacuum ? 900 : (dist < range ? 320 : 0);
    if (pull > 0 && dist > 0) {
      g.x += (dx / dist) * pull * dt;
      g.y += (dy / dist) * pull * dt;
    }
    if (dist < player.radius + g.radius) {
      g.taken = true;
      xp += g.value; // 宝石价值 = 敌人的 xp（坦克 2、蛮兵 3……）
      sfx.gem();
    }
  }
  gems = gems.filter(g => !g.taken);
}

// --- 地面道具：宝箱 / 鸡腿 / 磁铁 / 炸弹 / 金币 ---
function updatePickups(dt) {
  for (const p of pickups) {
    const st = PICKUP_STYLE[p.type];
    const dx = player.x - p.x, dy = player.y - p.y;
    const rr = player.radius + st.radius;
    if (dx * dx + dy * dy < rr * rr) {
      p.taken = true;
      applyPickup(p);
    }
  }
  pickups = pickups.filter(p => !p.taken);
}

function applyPickup(p) {
  if (p.type === 'chest') {
    // 奖励结算立刻发生（openChest 在 weapons.js，返回"开到了什么"），
    // 隆重的开箱演出只负责展示——逻辑与表现分离。
    const reward = openChest();
    const coins = 15 + Math.floor(survivalTime / 60) * 3; // 宝箱附赠金币，越往后越多
    goldEarned += coins;
    chestReveal = { reward, coins, coinsShown: 0, age: 0, sfxTimer: 0 };
    flashTimer = Math.max(flashTimer, 0.4);
    flashColor = '#f1c40f';
    sfx.chest();
  } else if (p.type === 'meat') {
    player.hp = Math.min(player.maxHp, player.hp + 1);
    sfx.gem();
  } else if (p.type === 'magnet') {
    for (const g of gems) g.vacuum = true; // 全场宝石飞向玩家
    sfx.gem();
  } else if (p.type === 'bomb') {
    // 视野内全体伤害 30——救急清场用
    const rSq = Math.pow(Math.hypot(canvas.width, canvas.height) / 2, 2);
    for (const e of enemies) {
      const dx = e.x - player.x, dy = e.y - player.y;
      if (dx * dx + dy * dy < rSq) hurtEnemy(e, 30);
    }
    flashTimer = 0.35;
    flashColor = '#fff';
    sfx.boom();
  } else if (p.type === 'coin') {
    goldEarned += p.value;
    sfx.coin();
  }
}

// --- 粒子飞散 + 全屏闪光倒计时 ---
function updateParticles(dt) {
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  particles = particles.filter(p => p.life > 0);
  if (flashTimer > 0) flashTimer -= dt;
}

// --- 开宝箱演出的动画（世界此时已冻结，只有它在动） ---
function updateChestReveal(dt) {
  chestReveal.age += dt;
  // 金币滚动：0.9 秒内从 0 匀速滚到总额
  const target = Math.floor(Math.min(1, chestReveal.age / 0.9) * chestReveal.coins);
  // "叮"声限流：数字每帧都在涨，但音效最快 0.06 秒一声——
  // 不限流的话 60 帧/秒 就是 60 声/秒，哗啦啦会变成刺耳的蜂鸣
  chestReveal.sfxTimer -= dt;
  if (target > chestReveal.coinsShown && chestReveal.sfxTimer <= 0) {
    sfx.coin();
    chestReveal.sfxTimer = 0.06;
  }
  chestReveal.coinsShown = target;
}

// --- 升级判定 ---
function checkLevelUp() {
  if (xp < xpToNext) return;
  xp -= xpToNext; // 多出来的经验保留，不浪费
  level += 1;
  // 经验曲线改成了线性。为什么？旧版每次升级都是大幅强化（伤害+1 就是
  // +100%），奖励指数级变强，需求也得指数上涨（×1.4）才压得住；
  // 现在一次升级只是几十张卡里的一小步，奖励是线性的，需求线性才匹配——
  // 配合波次表递增的怪物供给，全程保持约 20~30 秒一级的稳定节奏。
  xpToNext = 5 + (level - 1) * 4;
  pendingUpgrades = buildUpgradeChoices(); // 动态卡池：根据你有什么生成选项
  selectedCard = 1;
  sfx.levelup();
  // pendingUpgrades 一旦非 null，update 开头就会 return——游戏自动暂停了
}

// --- 玩家被撞 ---
function checkPlayerHit(dt) {
  if (player.invincibleTimer > 0) {
    player.invincibleTimer -= dt;
    return;
  }
  for (const e of enemies) {
    const dx = player.x - e.x, dy = player.y - e.y, rr = player.radius + e.radius;
    if (dx * dx + dy * dy < rr * rr) {
      player.hp -= 1;
      player.invincibleTimer = 1; // 受伤后 1 秒无敌
      sfx.hurt();
      if (player.hp === 1) announce('lowHp');
      if (player.hp <= 0) endRun(false);
      break;
    }
  }
}

// --- 一局结束（win = true 通关 / false 阵亡），结算并写入存档 ---
function endRun(win) {
  gameState = win ? 'victory' : 'over';
  // 结算金币：局内捡的 + 存活时间奖励（每 10 秒 1 枚，死得早也有收益）+ 通关大奖
  goldEarned += Math.floor(survivalTime / 10) + (win ? 100 : 0);
  goldEarned = Math.floor(goldEarned * (1 + 0.10 * shopLevel('greed'))); // 商店"战利品协议"
  meta.gold += goldEarned;
  if (win) meta.wins += 1;
  newRecord = survivalTime > meta.bestTime;
  if (newRecord) meta.bestTime = survivalTime;
  saveMeta(); // 只在结算时写存档——localStorage 写入不便宜，别每帧都存
  announce(win ? 'victory' : (newRecord ? 'record' : 'defeat'));
}

// ---------- 画面渲染 ----------
// 每帧都先清空整个画布再重画所有东西——比追踪"哪里变了"简单得多。
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // ---- 摄像机 ----
  // translate 把画笔原点平移，让玩家的世界坐标正好落在屏幕中心。
  // save/restore 之间画的是"世界"，restore 之后画的是 HUD 和菜单。
  const camX = player.x - canvas.width / 2;
  const camY = player.y - canvas.height / 2;
  ctx.save();
  ctx.translate(-camX, -camY);

  // 背景网格：无限世界的"参照物"，只画视野内的几十条线
  const GRID = 80;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  for (let gx = Math.floor(camX / GRID) * GRID; gx <= camX + canvas.width; gx += GRID) {
    ctx.beginPath();
    ctx.moveTo(gx, camY);
    ctx.lineTo(gx, camY + canvas.height);
    ctx.stroke();
  }
  for (let gy = Math.floor(camY / GRID) * GRID; gy <= camY + canvas.height; gy += GRID) {
    ctx.beginPath();
    ctx.moveTo(camX, gy);
    ctx.lineTo(camX + canvas.width, gy);
    ctx.stroke();
  }

  // 经验宝石：青色小圆，价值高的更大更深
  for (const g of gems) {
    ctx.fillStyle = g.value >= 2 ? '#00b8e6' : '#00d2ff';
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 地面道具：彩色圆 + 汉字图标（外观表在 data.js）
  ctx.textAlign = 'center';
  for (const p of pickups) {
    const st = PICKUP_STYLE[p.type];
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, st.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a2e';
    ctx.font = `bold ${st.radius + 1}px sans-serif`;
    ctx.fillText(st.char, p.x, p.y + st.radius * 0.4);
  }

  // 子弹：普通弹是圆，带 spin 的（飞斧）画成旋转的方块
  for (const b of bullets) {
    if (b.spin) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      ctx.fillStyle = b.color;
      ctx.fillRect(-b.radius, -b.radius, b.radius * 2, b.radius * 2);
      ctx.restore();
    } else {
      ctx.fillStyle = b.color || '#f1c40f';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 粒子：随剩余寿命淡出；带 bolt 字段的画成"从天而降的闪电竖线"
  for (const p of particles) {
    ctx.globalAlpha = p.life / p.maxLife;
    if (p.bolt) {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - p.bolt);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
  }
  ctx.globalAlpha = 1; // 用完必须复原！

  // 敌人：精英带金圈，Boss 头顶血条
  for (const e of enemies) {
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    ctx.fill();
    if (e.isElite) {
      ctx.strokeStyle = '#f1c40f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (e.isBoss) {
      const w = e.radius * 2.4;
      ctx.fillStyle = '#333';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 16, w, 6);
      ctx.fillStyle = '#e74c3c';
      ctx.fillRect(e.x - w / 2, e.y - e.radius - 16, w * Math.max(0, e.hp / e.maxHp), 6);
    }
  }

  // 炮台：方块 + 剩余寿命进度环（永固要塞的环永远是满的）
  for (const t of turrets) {
    ctx.fillStyle = '#16a085';
    ctx.fillRect(t.x - 10, t.y - 10, 20, 20);
    ctx.strokeStyle = '#1abc9c';
    ctx.lineWidth = 3;
    const ratio = t.permanent ? 1 : t.life / t.maxLife;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 17, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
    ctx.stroke();
  }

  // 武器的自绘钩子：光环的圈、环绕球本体（weapons.js）
  drawWeapons();

  // 玩家：颜色随角色；无敌时间内闪烁表示"受伤了"
  const flashing = player.invincibleTimer > 0 && Math.floor(player.invincibleTimer * 10) % 2 === 0;
  if (!flashing) {
    ctx.fillStyle = currentCharacter().color;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore(); // 回到屏幕坐标系——之后画的都是 HUD 和菜单

  // ---- HUD ----
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('♥'.repeat(Math.max(0, player.hp)) + '♡'.repeat(Math.max(0, player.maxHp - player.hp)), 16, 30);
  ctx.textAlign = 'center';
  ctx.fillText(`Lv.${level} · 击杀 ${killCount}`, canvas.width / 2, 30);
  ctx.textAlign = 'right';
  ctx.fillText(`${fmtTime(survivalTime)} / 15:00`, canvas.width - 16, 30);
  ctx.fillStyle = '#f7d794';
  ctx.font = '15px sans-serif';
  ctx.fillText(`金币 ${goldEarned}`, canvas.width - 16, 54);

  // 暂停按钮（触屏点它，键盘直接按 Esc）
  if (gameState === 'playing') {
    const pb = pauseBtnLayout();
    ctx.fillStyle = 'rgba(32, 35, 58, 0.8)';
    ctx.strokeStyle = '#4a5178';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(pb.x, pb.y, pb.w, pb.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ccc';
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(paused ? '▶' : 'Ⅱ', pb.x + pb.w / 2, pb.y + pb.h / 2 + 5);
  }

  // 武器栏：每把武器一个彩色圆 + 等级数字（进化了显示 ★）
  ctx.textAlign = 'center';
  weapons.forEach((w, i) => {
    const W = weaponType(w.id);
    const x = 28 + i * 44, y = 58;
    ctx.fillStyle = W.color;
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fill();
    if (w.evolved) {
      ctx.strokeStyle = '#f1c40f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#1a1a2e';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(w.evolved ? '★' : String(w.level), x, y + 4);
  });
  // 被动栏：灰色小方块 + 名字首字 + 等级
  passives.forEach((p, i) => {
    const P = passiveType(p.id);
    const x = 28 + i * 44, y = 94;
    ctx.fillStyle = '#4a5178';
    ctx.fillRect(x - 11, y - 11, 22, 22);
    ctx.fillStyle = '#fff';
    ctx.font = '12px sans-serif';
    ctx.fillText(P.name[0], x, y - 1);
    ctx.font = '9px sans-serif';
    ctx.fillText(`Lv${p.level}`, x, y + 9);
  });

  // 经验条：画布底部
  ctx.fillStyle = '#333';
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);
  ctx.fillStyle = '#00d2ff';
  ctx.fillRect(0, canvas.height - 10, canvas.width * Math.min(1, xp / xpToNext), 10);

  // 最终 Boss 在屏幕外时：屏幕边缘画指向箭头，别让玩家找不到通关目标
  const fb = enemies.find(e => e.isFinal);
  if (fb) {
    const dx = fb.x - player.x, dy = fb.y - player.y;
    if (Math.abs(dx) > canvas.width / 2 || Math.abs(dy) > canvas.height / 2) {
      const ang = Math.atan2(dy, dx);
      const edge = Math.min(canvas.width, canvas.height) / 2 - 50;
      const ax = canvas.width / 2 + Math.cos(ang) * edge;
      const ay = canvas.height / 2 + Math.sin(ang) * edge;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = '#8e44ad';
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(-10, -12);
      ctx.lineTo(-10, 12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 虚拟摇杆（触屏时显示）
  if (joystick.active) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(joystick.baseX, joystick.baseY, JOY_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(joystick.baseX + joystick.dx, joystick.baseY + joystick.dy, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // 全屏闪光（进化 / 炸弹）
  if (flashTimer > 0) {
    ctx.globalAlpha = Math.min(0.55, flashTimer);
    ctx.fillStyle = flashColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
  }

  // 全屏界面：每个函数自己判断该不该画（见 ui.js），这里无脑依次调用。
  // 顺序 = 层级：越靠后画的越在上层，开宝箱演出永远盖在最上面。
  drawUpgradeUI();
  drawEndScreen();
  drawMenuScreen();
  drawShopScreen();
  drawCharsScreen();
  drawPauseScreen();
  drawChestUI();
}

// ---------- 输入：记录键盘按住状态 ----------
window.addEventListener('keydown', e => {
  keys[e.key.toLowerCase()] = true;
  // 阻止空格/方向键的浏览器默认行为（滚动页面）
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
});
window.addEventListener('keyup',   e => { keys[e.key.toLowerCase()] = false; });

// ---------- 升级选择：A/D 移动高亮，空格确认（数字键 1/2/3 是快捷键） ----------
window.addEventListener('keydown', e => {
  if (!pendingUpgrades || chestReveal) return; // 开箱演出在最上层，先让它处理
  const k = e.key.toLowerCase();
  if (k === 'a' || k === 'arrowleft') {
    // 先加长度再取余实现"向左环绕"——JS 里负数取余还是负数，不能直接 -1 % 3
    selectedCard = (selectedCard + pendingUpgrades.length - 1) % pendingUpgrades.length;
    sfx.tick();
  } else if (k === 'd' || k === 'arrowright') {
    selectedCard = (selectedCard + 1) % pendingUpgrades.length;
    sfx.tick();
  } else if (k === ' ' || k === 'enter') {
    pendingUpgrades[selectedCard].apply();
    pendingUpgrades = null;
    sfx.confirm();
  } else if (['1', '2', '3'].includes(k)) {
    pendingUpgrades[Number(k) - 1].apply();
    pendingUpgrades = null;
    sfx.confirm();
  }
});

// ---------- 菜单 / 商店 / 选角 / 结算的键盘操作 ----------
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();

  // --- 开宝箱演出：任意确认键关闭（前 0.6 秒是保护期，防手滑瞬间跳过） ---
  if (chestReveal) {
    if (chestReveal.age > 0.6 && (k === ' ' || k === 'enter' || k === 'escape')) {
      chestReveal = null;
      sfx.confirm();
    }
    return;
  }

  // --- Esc：暂停并打开"战况一览"（武器/被动/属性/进化配方） ---
  if (gameState === 'playing' && !pendingUpgrades && k === 'escape') {
    paused = !paused;
    sfx.tick();
    return;
  }
  if (paused) return; // 暂停中屏蔽其他游戏按键，再按 Esc 恢复

  // --- 调试作弊键（开发者的工具，不是玩法）---
  // 15 分钟的内容没法每次改动都真玩 15 分钟来验证，
  // 所以留三个后门：Shift+L 秒升级 / Shift+T 快进 1 分钟 / Shift+K 清杂兵
  if (gameState === 'playing' && !pendingUpgrades && e.shiftKey) {
    if (k === 'l') { xp += xpToNext; return; }
    if (k === 't') { survivalTime += 60; return; }
    if (k === 'k') { enemies = enemies.filter(en => en.isBoss); return; }
  }

  if (gameState === 'start') {
    if (k === 'w' || k === 'arrowup')   { menuIndex = (menuIndex + 2) % 3; sfx.tick(); }
    if (k === 's' || k === 'arrowdown') { menuIndex = (menuIndex + 1) % 3; sfx.tick(); }
    if (k === ' ' || k === 'enter') menuAction(menuIndex);

  } else if (gameState === 'shop') {
    const rows = SHOP_ITEMS.length + 1; // 5 个商品 + 返回
    if (k === 'w' || k === 'arrowup')   { shopIndex = (shopIndex + rows - 1) % rows; sfx.tick(); }
    if (k === 's' || k === 'arrowdown') { shopIndex = (shopIndex + 1) % rows; sfx.tick(); }
    if (k === ' ' || k === 'enter') {
      if (shopIndex === SHOP_ITEMS.length) { gameState = 'start'; sfx.tick(); }
      else tryBuyShopItem(shopIndex);
    }
    if (k === 'escape') { gameState = 'start'; sfx.tick(); }

  } else if (gameState === 'chars') {
    const n = CHARACTERS.length + 1; // 3 张卡 + 返回
    if (k === 'a' || k === 'arrowleft')  { charIndex = (charIndex + n - 1) % n; sfx.tick(); }
    if (k === 'd' || k === 'arrowright') { charIndex = (charIndex + 1) % n; sfx.tick(); }
    if (k === ' ' || k === 'enter') {
      if (charIndex === CHARACTERS.length) { gameState = 'start'; sfx.tick(); }
      else tryPickCharacter(charIndex);
    }
    if (k === 'escape') { gameState = 'start'; sfx.tick(); }

  } else if (gameState === 'over' || gameState === 'victory') {
    if (k === 'r') startRun();
    if (k === 'escape' || k === 'm') gameState = 'start';
  }
});

// ---------- 菜单动作 ----------
function menuAction(i) {
  initAudio(); // 第一次用户操作可能就是点菜单——顺手把音频解锁了
  if (i === 0) startRun();
  else if (i === 1) { gameState = 'shop'; shopIndex = 0; sfx.confirm(); }
  else if (i === 2) {
    gameState = 'chars';
    charIndex = Math.max(0, CHARACTERS.findIndex(c => c.id === meta.character));
    sfx.confirm();
  }
}

function tryBuyShopItem(i) {
  const item = SHOP_ITEMS[i];
  const lv = shopLevel(item.id);
  if (lv >= item.maxLevel) return;
  const cost = shopCost(item);
  if (meta.gold < cost) { sfx.hurt(); return; } // 买不起：用"受伤"音效当否定反馈
  meta.gold -= cost;
  meta.shop[item.id] = lv + 1;
  saveMeta();
  sfx.buy();
}

function tryPickCharacter(i) {
  const c = CHARACTERS[i];
  if (!meta.unlockedChars.includes(c.id)) {
    if (meta.gold < c.cost) { sfx.hurt(); return; }
    meta.gold -= c.cost; // 花金币解锁，然后顺势选中
    meta.unlockedChars.push(c.id);
  }
  meta.character = c.id;
  saveMeta();
  sfx.confirm();
}

// ---------- 开始一局 ----------
// 第一次开始和"再来一局"走同一条路：resetRun 把所有局内状态归位。
function startRun() {
  initAudio(); // 音频必须由用户操作触发初始化（见 audio.js）
  resetRun();
  gameState = 'playing';
  announce('start');
}

// ---------- 触屏：按当前界面分发点按 + 虚拟摇杆 ----------
canvas.addEventListener('touchstart', e => {
  e.preventDefault(); // 阻止浏览器的双击缩放、长按菜单等默认行为
  const t = e.changedTouches[0];
  // 命中判断和绘制共用同一个布局函数——"单一事实来源"
  const hit = r => t.clientX >= r.x && t.clientX <= r.x + r.w &&
                   t.clientY >= r.y && t.clientY <= r.y + r.h;

  if (gameState === 'start') {
    for (let i = 0; i < 3; i++) {
      if (hit(menuLayout(i))) { menuIndex = i; menuAction(i); return; }
    }
    return;
  }
  if (gameState === 'shop') {
    for (let i = 0; i < SHOP_ITEMS.length; i++) {
      if (hit(shopLayout(i))) { shopIndex = i; tryBuyShopItem(i); return; }
    }
    if (hit(shopLayout(SHOP_ITEMS.length))) { gameState = 'start'; sfx.tick(); }
    return;
  }
  if (gameState === 'chars') {
    for (let i = 0; i < CHARACTERS.length; i++) {
      const c = cardLayout(i);
      if (t.clientX >= c.x && t.clientX <= c.x + c.w &&
          t.clientY >= c.y - 14 && t.clientY <= c.y + c.h) {
        charIndex = i;
        tryPickCharacter(i);
        return;
      }
    }
    if (hit(charBackLayout())) { gameState = 'start'; sfx.tick(); }
    return;
  }
  if (gameState === 'over' || gameState === 'victory') {
    if (hit(endLayout(0))) { startRun(); return; }
    if (hit(endLayout(1))) { gameState = 'start'; sfx.tick(); }
    return;
  }
  // 开宝箱演出：点击任意处关闭（0.6 秒保护期内不响应）
  if (chestReveal) {
    if (chestReveal.age > 0.6) { chestReveal = null; sfx.confirm(); }
    return;
  }
  // 暂停中：点击任意处继续
  if (paused) {
    paused = false;
    sfx.tick();
    return;
  }
  if (pendingUpgrades) {
    for (let i = 0; i < pendingUpgrades.length; i++) {
      const c = cardLayout(i);
      if (t.clientX >= c.x && t.clientX <= c.x + c.w &&
          t.clientY >= c.y - 14 && t.clientY <= c.y + c.h) {
        pendingUpgrades[i].apply();
        pendingUpgrades = null;
        sfx.confirm();
        return;
      }
    }
    return; // 点在卡牌外不做任何事，也不激活摇杆
  }
  // 游戏中：先看是不是点了右上角的暂停按钮
  if (hit(pauseBtnLayout())) {
    paused = true;
    sfx.tick();
    return;
  }
  // 手指按下的位置成为摇杆底座
  joystick.active = true;
  joystick.baseX = t.clientX;
  joystick.baseY = t.clientY;
  joystick.dx = 0;
  joystick.dy = 0;
}, { passive: false }); // passive: false 才允许在监听器里调用 preventDefault

canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  if (!joystick.active) return;
  const t = e.changedTouches[0];
  let dx = t.clientX - joystick.baseX;
  let dy = t.clientY - joystick.baseY;
  // 拖出最大半径时，把偏移量截断在圆周上（向量归一化那套数学）
  const len = Math.hypot(dx, dy);
  if (len > JOY_RADIUS) {
    dx = (dx / len) * JOY_RADIUS;
    dy = (dy / len) * JOY_RADIUS;
  }
  joystick.dx = dx;
  joystick.dy = dy;
}, { passive: false });

canvas.addEventListener('touchend', e => {
  e.preventDefault();
  joystick.active = false;
  joystick.dx = 0;
  joystick.dy = 0;
}, { passive: false });

// ---------- 游戏循环 ----------
// requestAnimationFrame：告诉浏览器"下一次刷新屏幕前，请调用我这个函数"。
// 在函数末尾再次调用它，就形成了每秒约 60 次的循环。
let lastTime = performance.now();
function gameLoop(now) {
  // dt 上限 0.05 秒：玩家切走标签页几秒再回来时，防止敌人"瞬移"到脸上
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  update(dt); // 1. + 2. 处理输入并更新状态
  draw();     // 3. 渲染

  requestAnimationFrame(gameLoop); // 预约下一帧，循环永不停止
}

// ---------- 点火 ----------
// 先把所有局内状态归位（第一次启动和重开走的是同一条 resetRun 路径），
// 再启动循环。此刻所有文件都已加载完，resetRun 里用到的函数都找得到。
resetRun();
requestAnimationFrame(gameLoop);
