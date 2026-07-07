// ============================================================
// ui.js —— 界面：布局函数 + 各种"全屏画面"
//
// 【布局函数 = 单一事实来源】每个界面的按钮/卡牌位置都收拢在一个
// xxxLayout() 函数里，绘制和触屏命中判断共用同一套数字——两边永远
// 不会对不上。这是 cardLayout 确立的铁律，所有新界面都遵守。
// ============================================================

// ---------- 布局函数 ----------
// 升级卡牌（也复用给角色选择）：三张横排，手机窄屏自动缩小
function cardLayout(i) {
  const gap = 20;
  const w = Math.min(210, Math.floor((canvas.width - gap * 2 - 24) / 3));
  const startX = (canvas.width - w * 3 - gap * 2) / 2;
  return { x: startX + i * (w + gap), y: canvas.height / 2 - 120, w, h: 260 };
}

// 主菜单：三个竖排大按钮（高度 ≥56px，手指也能舒服点中）
function menuLayout(i) {
  return { x: canvas.width / 2 - 140, y: canvas.height / 2 - 30 + i * 82, w: 280, h: 64 };
}

// 商店：5 个商品行 + 第 6 行"返回"
function shopLayout(i) {
  const w = Math.min(480, canvas.width - 32);
  return { x: (canvas.width - w) / 2, y: 110 + i * 76, w, h: 64 };
}

// 选角界面的"返回"按钮（卡牌下方）
function charBackLayout() {
  return { x: canvas.width / 2 - 90, y: canvas.height / 2 + 170, w: 180, h: 56 };
}

// 游戏中 HUD 右上角的暂停按钮（触屏用；键盘直接按 Esc）
function pauseBtnLayout() {
  return { x: canvas.width - 52, y: 66, w: 36, h: 36 };
}

// 结算画面：两个并排按钮（再来一局 / 回主菜单）
function endLayout(i) {
  const w = 190, gap = 24;
  return { x: canvas.width / 2 - w - gap / 2 + i * (w + gap), y: canvas.height / 2 + 110, w, h: 60 };
}

// ---------- 通用小部件 ----------
// 画一个按钮：所有界面的按钮长一个样，就该是同一个函数
function drawButton(rect, label, highlighted, subLabel) {
  ctx.fillStyle = highlighted ? '#2a2f52' : '#20233a';
  ctx.strokeStyle = highlighted ? '#fff' : '#4a5178';
  ctx.lineWidth = highlighted ? 4 : 2;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = '22px sans-serif';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + (subLabel ? 0 : 8));
  if (subLabel) {
    ctx.fillStyle = '#888';
    ctx.font = '13px sans-serif';
    ctx.fillText(subLabel, rect.x + rect.w / 2, rect.y + rect.h / 2 + 20);
  }
}

// 秒数 → "M:SS"。padStart 把 "7" 补成 "07"——秒数不足两位时补零
function fmtTime(t) {
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
}

// ---------- 全屏界面 ----------
// 约定：每个界面函数自己判断现在该不该画（条件不满足直接 return），
// main.js 的 draw() 末尾无脑依次调用即可。

// 升级三选一：杀戮尖塔式卡牌界面
function drawUpgradeUI() {
  if (!pendingUpgrades) return;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f1c40f';
  ctx.font = '40px sans-serif';
  ctx.fillText(`升级！ Lv.${level}`, canvas.width / 2, canvas.height / 2 - 190);
  ctx.font = '17px sans-serif';
  ctx.fillStyle = '#888';
  ctx.fillText('A / D 选择卡牌，空格确认（手机：直接点卡牌）', canvas.width / 2, canvas.height / 2 - 155);

  pendingUpgrades.forEach((u, i) => {
    const chosen = i === selectedCard;
    const c = cardLayout(i);
    const y = c.y - (chosen ? 14 : 0); // 选中的卡上浮 14 像素
    const s = c.w / 210;               // 缩放系数：手机窄屏时字体跟着卡牌缩小
    const r = RARITY[u.rarity];
    ctx.fillStyle = chosen ? '#2a2f52' : '#20233a';
    ctx.strokeStyle = chosen ? '#fff' : r.color;
    ctx.lineWidth = chosen ? 5 : 3;
    ctx.beginPath();
    ctx.roundRect(c.x, y, c.w, c.h, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = r.color;
    ctx.font = `${Math.round(15 * s)}px sans-serif`;
    ctx.fillText(r.label, c.x + c.w / 2, y + 40);
    // tag 行：新武器！/ Lv2 → 3 / 新被动 / 补给
    if (u.tag) {
      ctx.fillStyle = u.tag.includes('新') ? '#f1c40f' : '#8f98a8';
      ctx.font = `${Math.round(14 * s)}px sans-serif`;
      ctx.fillText(u.tag, c.x + c.w / 2, y + 70);
    }
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.round(25 * s)}px sans-serif`;
    ctx.fillText(u.name, c.x + c.w / 2, y + 120);
    ctx.fillStyle = '#aaa';
    ctx.font = `${Math.round(14 * s)}px sans-serif`;
    ctx.fillText(u.desc || '', c.x + c.w / 2, y + 165);
  });
}

// 主菜单（gameState === 'start'）
function drawMenuScreen() {
  if (gameState !== 'start') return;
  const cy = canvas.height / 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#2ecc71';
  ctx.font = '56px sans-serif';
  ctx.fillText('圆 圈 幸 存 者', canvas.width / 2, cy - 150);
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  ctx.fillText('坚持 15 分钟，击败最终 Boss！', canvas.width / 2, cy - 100);
  // 金币和最高纪录
  ctx.fillStyle = '#f7d794';
  ctx.font = '18px sans-serif';
  const best = meta.bestTime > 0 ? ` · 最高纪录 ${fmtTime(meta.bestTime)}` : '';
  ctx.fillText(`金币 ${meta.gold}${best}${meta.wins > 0 ? ` · 通关 ${meta.wins} 次` : ''}`, canvas.width / 2, cy - 66);

  const labels = ['开始出击', '强化商店', '选择角色'];
  const subs = [`角色：${currentCharacter().name}`, '花金币买永久强化', ''];
  labels.forEach((label, i) => drawButton(menuLayout(i), label, i === menuIndex, subs[i]));

  ctx.fillStyle = '#666';
  ctx.font = '15px sans-serif';
  ctx.fillText('W / S 选择，空格确认（手机：直接点按钮）', canvas.width / 2, cy + 230);
}

// 强化商店（gameState === 'shop'）
function drawShopScreen() {
  if (gameState !== 'shop') return;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f1c40f';
  ctx.font = '34px sans-serif';
  ctx.fillText('强化商店', canvas.width / 2, 56);
  ctx.fillStyle = '#f7d794';
  ctx.font = '20px sans-serif';
  ctx.fillText(`金币 ${meta.gold}`, canvas.width / 2, 88);

  SHOP_ITEMS.forEach((item, i) => {
    const r = shopLayout(i);
    const lv = shopLevel(item.id);
    const maxed = lv >= item.maxLevel;
    const cost = shopCost(item);
    const chosen = i === shopIndex;
    ctx.fillStyle = chosen ? '#2a2f52' : '#20233a';
    ctx.strokeStyle = chosen ? '#fff' : '#4a5178';
    ctx.lineWidth = chosen ? 4 : 2;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    ctx.stroke();
    // 左侧：名字 + 说明
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = '19px sans-serif';
    ctx.fillText(item.name, r.x + 16, r.y + 28);
    ctx.fillStyle = '#999';
    ctx.font = '13px sans-serif';
    ctx.fillText(item.desc, r.x + 16, r.y + 50);
    // 右侧：等级点 + 价格。● 已购 ○ 未购，一眼看清进度
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f1c40f';
    ctx.font = '15px sans-serif';
    ctx.fillText('●'.repeat(lv) + '○'.repeat(item.maxLevel - lv), r.x + r.w - 16, r.y + 28);
    ctx.fillStyle = maxed ? '#666' : (meta.gold >= cost ? '#f7d794' : '#c0392b');
    ctx.font = '16px sans-serif';
    ctx.fillText(maxed ? '已满级' : `${cost} 金币`, r.x + r.w - 16, r.y + 51);
  });
  drawButton(shopLayout(SHOP_ITEMS.length), '返回主菜单', shopIndex === SHOP_ITEMS.length);
  ctx.fillStyle = '#666';
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('W / S 选择，空格购买，Esc 返回', canvas.width / 2, shopLayout(SHOP_ITEMS.length).y + 96);
}

// 选择角色（gameState === 'chars'）：复用卡牌视觉
function drawCharsScreen() {
  if (gameState !== 'chars') return;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f1c40f';
  ctx.font = '34px sans-serif';
  ctx.fillText('选择角色', canvas.width / 2, canvas.height / 2 - 170);
  ctx.fillStyle = '#f7d794';
  ctx.font = '18px sans-serif';
  ctx.fillText(`金币 ${meta.gold}`, canvas.width / 2, canvas.height / 2 - 140);

  CHARACTERS.forEach((c, i) => {
    const unlocked = meta.unlockedChars.includes(c.id);
    const isCurrent = meta.character === c.id;
    const chosen = i === charIndex;
    const box = cardLayout(i);
    const y = box.y - (chosen ? 14 : 0);
    const s = box.w / 210;
    ctx.fillStyle = chosen ? '#2a2f52' : '#20233a';
    ctx.strokeStyle = isCurrent ? '#2ecc71' : (chosen ? '#fff' : '#4a5178');
    ctx.lineWidth = chosen || isCurrent ? 4 : 2;
    ctx.beginPath();
    ctx.roundRect(box.x, y, box.w, box.h, 12);
    ctx.fill();
    ctx.stroke();
    // 角色本体预览：就是一个大号的彩色圆——所见即所得
    ctx.fillStyle = unlocked ? c.color : '#555';
    ctx.beginPath();
    ctx.arc(box.x + box.w / 2, y + 66, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `${Math.round(22 * s)}px sans-serif`;
    ctx.fillText(c.name, box.x + box.w / 2, y + 128);
    ctx.fillStyle = '#aaa';
    ctx.font = `${Math.round(13 * s)}px sans-serif`;
    ctx.fillText(`初始武器：${weaponType(c.weapon).name}`, box.x + box.w / 2, y + 156);
    ctx.fillText(c.bonus, box.x + box.w / 2, y + 178);
    ctx.font = `${Math.round(15 * s)}px sans-serif`;
    if (isCurrent) {
      ctx.fillStyle = '#2ecc71';
      ctx.fillText('✓ 当前角色', box.x + box.w / 2, y + 222);
    } else if (unlocked) {
      ctx.fillStyle = '#f1c40f';
      ctx.fillText('选择', box.x + box.w / 2, y + 222);
    } else {
      ctx.fillStyle = meta.gold >= c.cost ? '#f7d794' : '#c0392b';
      ctx.fillText(`解锁：${c.cost} 金币`, box.x + box.w / 2, y + 222);
    }
  });
  drawButton(charBackLayout(), '返回主菜单', charIndex === CHARACTERS.length);
  ctx.fillStyle = '#666';
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('A / D 选择，空格确认/解锁，Esc 返回', canvas.width / 2, charBackLayout().y + 90);
}

// 结算画面（'over' 失败 / 'victory' 通关共用一个函数，只换文案）
function drawEndScreen() {
  if (gameState !== 'over' && gameState !== 'victory') return;
  const win = gameState === 'victory';
  const cy = canvas.height / 2;
  ctx.fillStyle = win ? 'rgba(20, 30, 10, 0.7)' : 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = win ? '#f1c40f' : '#fff';
  ctx.font = '48px sans-serif';
  ctx.fillText(win ? '★ 任务完成！ ★' : '游戏结束', canvas.width / 2, cy - 90);
  if (win) {
    ctx.fillStyle = '#fff';
    ctx.font = '20px sans-serif';
    ctx.fillText('你击败了最终 Boss，从怪海里活了下来', canvas.width / 2, cy - 50);
  }
  ctx.fillStyle = '#fff';
  ctx.font = '22px sans-serif';
  ctx.fillText(`生存 ${fmtTime(survivalTime)} · 击杀 ${killCount} · 等级 ${level}`, canvas.width / 2, cy - 5);
  ctx.fillStyle = '#f7d794';
  ctx.font = '20px sans-serif';
  ctx.fillText(`获得金币 +${goldEarned}（总计 ${meta.gold}）`, canvas.width / 2, cy + 35);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = newRecord ? '#f1c40f' : '#aaa';
  ctx.fillText(newRecord ? '★ 新纪录！ ★' : `最高纪录 ${fmtTime(meta.bestTime)}`, canvas.width / 2, cy + 70);

  drawButton(endLayout(0), '再来一局', true, '按 R');
  drawButton(endLayout(1), '回主菜单', false, '按 Esc');
}

// ---------- Esc 战况一览页（暂停时显示） ----------
// 三块内容：我的武器（含各自的进化路线）、被动与属性、完整进化配方表。
// 属性数字全部现场调用乘区函数算出——显示的就是实际生效的值，永不失真。
function drawPauseScreen() {
  if (!paused || gameState !== 'playing' || pendingUpgrades || chestReveal) return;
  ctx.fillStyle = 'rgba(10, 12, 24, 0.9)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cx = canvas.width / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f1c40f';
  ctx.font = '32px sans-serif';
  ctx.fillText('战况一览（已暂停）', cx, 52);

  // 宽屏双栏；手机竖屏自动改为单栏上下排
  const twoCol = canvas.width >= 760;
  const colW = twoCol ? Math.min(360, canvas.width / 2 - 40) : Math.min(420, canvas.width - 32);
  const leftX = twoCol ? cx - colW - 20 : (canvas.width - colW) / 2;
  const rightX = twoCol ? cx + 20 : leftX;
  let y = 96;
  ctx.textAlign = 'left';

  // --- 武器（含进化路线提示） ---
  ctx.fillStyle = '#8f98a8';
  ctx.font = '15px sans-serif';
  ctx.fillText(`武器（${weapons.length}/${WEAPON_LIMIT}）`, leftX, y); y += 26;
  for (const w of weapons) {
    const W = weaponType(w.id);
    ctx.fillStyle = W.color;
    ctx.beginPath();
    ctx.arc(leftX + 9, y - 6, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '17px sans-serif';
    ctx.fillText(`${W.name}  ${w.evolved ? '★ 进化形态' : `Lv${w.level}/${W.maxLevel}`}`, leftX + 26, y);
    if (!w.evolved) {
      const r = EVOLUTIONS.find(r => r.from === w.baseId);
      if (r) {
        const ready = w.level >= W.maxLevel && passiveLevel(r.needs) > 0;
        ctx.fillStyle = ready ? '#2ecc71' : '#777';
        ctx.font = '12px sans-serif';
        ctx.fillText(ready ? `✓ 已凑齐！开宝箱进化 → ${weaponType(r.into).name}`
                           : `满级 + ${passiveType(r.needs).name} → ${weaponType(r.into).name}`,
                     leftX + 26, y + 16);
        y += 16;
      }
    }
    y += 28;
  }
  y += 6;

  // --- 被动 ---
  ctx.fillStyle = '#8f98a8';
  ctx.font = '15px sans-serif';
  ctx.fillText(`被动（${passives.length}/${PASSIVE_LIMIT}）`, leftX, y); y += 24;
  if (passives.length === 0) {
    ctx.fillStyle = '#666';
    ctx.font = '14px sans-serif';
    ctx.fillText('还没有被动道具（升级时可以选）', leftX, y);
    y += 24;
  }
  for (const p of passives) {
    const P = passiveType(p.id);
    ctx.fillStyle = '#fff';
    ctx.font = '15px sans-serif';
    ctx.fillText(`${P.name}  Lv${p.level}/${P.maxLevel}`, leftX, y);
    ctx.fillStyle = '#777';
    ctx.font = '12px sans-serif';
    ctx.fillText(P.desc, leftX + 150, y);
    y += 22;
  }
  y += 6;

  // --- 属性（乘区现算的真实生效值） ---
  ctx.fillStyle = '#8f98a8';
  ctx.font = '15px sans-serif';
  ctx.fillText('属性', leftX, y); y += 24;
  ctx.fillStyle = '#ccc';
  ctx.font = '14px sans-serif';
  const stats = [
    `生命 ${player.hp}/${player.maxHp}`,  `伤害 ×${damageMult().toFixed(2)}`,
    `冷却 ×${cooldownMult().toFixed(2)}`, `范围 ×${areaMult().toFixed(2)}`,
    `移速 ${Math.round(moveSpeed())}`,    `吸附 ${Math.round(magnetRange())}`,
  ];
  for (let i = 0; i < stats.length; i += 2) {
    ctx.fillText(stats[i], leftX, y);
    if (stats[i + 1]) ctx.fillText(stats[i + 1], leftX + 150, y);
    y += 22;
  }

  // --- 右栏：完整进化配方表 ---
  let ry = twoCol ? 96 : y + 20;
  ctx.fillStyle = '#8f98a8';
  ctx.font = '15px sans-serif';
  ctx.fillText('进化配方（武器满级 + 对应被动 → 开宝箱触发）', rightX, ry); ry += 26;
  for (const r of EVOLUTIONS) {
    const owned = weapons.some(w => w.baseId === r.from);
    const done = weapons.some(w => w.baseId === r.from && w.evolved);
    ctx.font = '14px sans-serif';
    // 绿色 = 已进化，白色 = 手上有这把武器，灰色 = 还没拿到
    ctx.fillStyle = done ? '#2ecc71' : (owned ? '#fff' : '#666');
    ctx.fillText(`${weaponType(r.from).name} + ${passiveType(r.needs).name} → ${weaponType(r.into).name}${done ? ' ✓' : ''}`, rightX, ry);
    ry += 24;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#666';
  ctx.font = '15px sans-serif';
  ctx.fillText('按 Esc 或点击屏幕继续战斗', cx, canvas.height - 26);
}

// ---------- 开宝箱演出 ----------
// 金色旋转光芒 + 弹出式卡片 + 金币滚动计数。世界此时已冻结（见 main.js update）。
function drawChestUI() {
  if (!chestReveal) return;
  const cx = canvas.width / 2, cy = canvas.height / 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 背景光芒：12 道从中心射出的长三角，随时间缓缓旋转——廉价但气派
  ctx.save();
  ctx.translate(cx, cy - 30);
  ctx.rotate(chestReveal.age * 0.5);
  ctx.fillStyle = 'rgba(241, 196, 15, 0.07)';
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(700, -46);
    ctx.lineTo(700, 46);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 卡片入场动画：前 0.25 秒从 60% 弹到 100% 大小
  const pop = Math.min(1, chestReveal.age / 0.25);
  const scale = 0.6 + 0.4 * pop;
  const w = Math.min(380, canvas.width - 40) * scale;
  const h = 250 * scale;
  ctx.fillStyle = '#20233a';
  ctx.strokeStyle = '#f1c40f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - 30 - h / 2, w, h, 16);
  ctx.fill();
  ctx.stroke();

  const r = chestReveal.reward;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f1c40f';
  ctx.font = `${Math.round(26 * scale)}px sans-serif`;
  ctx.fillText(r.kind === 'evolve' ? '✦ 武器进化！ ✦' : '宝箱开启！', cx, cy - 30 - h / 2 + 46 * scale);
  ctx.fillStyle = r.color;
  ctx.font = `bold ${Math.round(30 * scale)}px sans-serif`;
  ctx.fillText(r.name, cx, cy - 40);
  ctx.fillStyle = '#aaa';
  ctx.font = `${Math.round(15 * scale)}px sans-serif`;
  ctx.fillText(r.desc, cx, cy - 10);

  // 金币滚动计数：还在滚动时字号放大一号，配合"叮叮叮"更有进账的感觉
  const counting = chestReveal.coinsShown < chestReveal.coins;
  ctx.fillStyle = '#f7d794';
  ctx.font = `bold ${counting ? 27 : 22}px sans-serif`;
  ctx.fillText(`金币 +${chestReveal.coinsShown}`, cx, cy + 38);

  if (chestReveal.age > 0.6) {
    ctx.fillStyle = '#888';
    ctx.font = '15px sans-serif';
    ctx.fillText('空格 / 点击 继续', cx, cy - 30 + h / 2 + 36);
  }
}
