// ============================================================
// state.js —— 画布 + 局外存档 + 所有"会变的数据"（全局状态）
//
// 【拆文件】游戏代码拆成了 7 个文件，index.html 按固定顺序引入。
// 多个 <script> 标签的执行规则：
//   1. 按出现顺序执行：前面文件声明的变量，后面的文件直接能用；
//   2. 函数体里引用的变量是"调用那一刻才去找"（晚绑定），所以
//      中间文件定义的函数可以放心引用任何文件里的东西；
//   3. 但各文件"顶层直接执行的代码"只能用排在自己前面的文件。
// 于是规矩很简单：数据声明全放这里（第一个加载），中间的文件
// 只定义函数和数据表，main.js 排最后负责"点火"启动游戏循环。
// ============================================================

// ---------- 准备画布 ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d'); // ctx 是"画笔"，之后所有绘制都靠它

// 画布铺满整个浏览器窗口，并跟随窗口缩放。
function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// ---------- 局外存档（跨局永久保存的数据） ----------
// 金币、最高纪录、商店已购等级、角色……这些"关掉网页也不能丢"的数据
// 统一放进一个 meta 对象，用 JSON 序列化后存进 localStorage 的一个键里。
// 以前只存一个最高纪录数字，现在数据多了，"一个键存一个 JSON 对象"更好管理。
const META_KEY = 'survivor-save';
const meta = {
  v: 1,               // 存档版本号：以后存档格式变了，靠它识别旧档并迁移
  gold: 0,            // 金币（局外货币）
  bestTime: 0,        // 最高纪录（生存秒数）
  wins: 0,            // 通关次数
  shop: {},           // 商店已购等级，如 { hp: 2, damage: 1 }
  character: 'circle',           // 当前选中的角色
  unlockedChars: ['circle'],     // 已解锁的角色
};

function loadMeta() {
  // try/catch 防坏档：万一存档被改坏（JSON 解析失败），就静默用默认值，
  // 绝不能让一个坏存档把整个游戏卡在打不开。
  try {
    Object.assign(meta, JSON.parse(localStorage.getItem(META_KEY) || '{}'));
    // Object.assign 是"合并"：存档里有的字段覆盖默认值，没有的保留默认值。
    // 好处：将来 meta 加新字段，老玩家的旧存档也能自动补上默认值。
  } catch (e) { /* 存档坏了就当没有 */ }
  // 旧版存档迁移：以前最高纪录单独存在 'survivor-highscore' 键里。
  // 只读取、不删除——万一玩家回退到旧版游戏，纪录还在。
  const old = Number(localStorage.getItem('survivor-highscore') || 0);
  if (old > meta.bestTime) meta.bestTime = old;
}
function saveMeta() { localStorage.setItem(META_KEY, JSON.stringify(meta)); }
loadMeta();

// ---------- 局内状态（每一局都会重置的数据） ----------
// 把游戏里所有会变化的数据集中放在一起，这就是"状态"。
// 渲染永远只根据状态来画，所以只要状态对了，画面就对。
//
// 【resetRun 单一初始化】注意下面的变量都"只声明、不赋初值"，
// 初值统一在 resetRun() 里赋。为什么？以前"声明时赋一遍初值、
// resetGame 里再抄一遍"，两处清单一旦不同步，就会出现
// "重开一局还带着上局强化"这种最阴险的 bug。
// 现在第一次启动和每次重开走的是同一条代码路径——漏写初值的话
// 第一局就会报错，当场暴露，而不是第二局才悄悄出问题。
const player = {};       // 玩家。字段和初值见 resetRun()
let enemies;             // 所有活着的敌人
let bullets;             // 所有飞行中的子弹（含飞斧等特殊弹）
let gems;                // 掉落在地上的经验宝石
let pickups;             // 地面道具：宝箱/鸡腿/磁铁/炸弹/金币
let weapons;             // 玩家装备的武器实例数组（上限 4 把）
let passives;            // 玩家持有的被动道具（上限 4 个）
let turrets;             // 部署在场上的自动炮台
let particles;           // 击杀时飞溅的粒子（纯视觉效果）
let spawnTimer;          // 距离下次刷怪还有多久
let lastMinute;          // 上一帧所处的"游戏分钟数"，用于触发整点波次事件
let survivalTime;        // 已生存时间（秒）
let killCount;           // 击杀数
let xp;                  // 当前经验值
let xpToNext;            // 升到下一级所需经验
let level;               // 当前等级
let goldEarned;          // 本局攒下的金币（结算时并入 meta.gold）
let newRecord;           // 本局是否打破了纪录
let flashTimer;          // 全屏闪光倒计时（进化/炸弹的特效）
let flashColor;          // 闪光颜色
let pendingUpgrades;     // 非 null 时表示"正在选升级"，游戏暂停
let selectedCard;        // 当前高亮的卡牌下标（0/1/2）
let paused;              // Esc 暂停 + 战况一览页的开关
let chestReveal;         // 非 null 时正在播放"开宝箱"演出（结构见 main.js 的 applyPickup）

function resetRun() {
  const ch = currentCharacter(); // 角色表在 data.js，武器工厂在 weapons.js——
                                 // resetRun 只在 main.js 加载后才被调用，晚绑定没问题
  player.x = canvas.width / 2;
  player.y = canvas.height / 2;
  player.radius = 14;
  // 最大生命 = 基础 3 + 商店"强化机体"已购级数 + 角色天赋修正
  player.maxHp = 3 + shopLevel('hp') + (ch.mods.maxHp || 0);
  player.hp = player.maxHp;
  player.invincibleTimer = 0;    // 受伤后的无敌时间（秒）
  // 注意：移动速度和吸附范围不在这里！它们改成了"用时现算"的函数
  // moveSpeed() / magnetRange()（见 weapons.js）——不产生需要恢复的修改。

  enemies = [];
  bullets = [];
  gems = [];
  pickups = [];
  turrets = [];
  particles = [];
  weapons = [makeWeapon(ch.weapon)]; // 初始武器由角色决定
  passives = [];

  spawnTimer = 0;
  lastMinute = -1;
  survivalTime = 0;
  killCount = 0;
  xp = 0;
  xpToNext = 5;
  level = 1;
  goldEarned = 0;
  newRecord = false;
  flashTimer = 0;
  flashColor = '#fff';
  pendingUpgrades = null;
  selectedCard = 1;
  paused = false;
  chestReveal = null;
}

// ---------- 大状态机 ----------
// 游戏的"大状态"：'start'（主菜单）/ 'shop'（商店）/ 'chars'（选角色）
// / 'playing'（游戏中）/ 'over'（失败）/ 'victory'（通关！）
// 选升级的暂停仍由 pendingUpgrades 单独控制——它是 'playing' 内部的"小状态"。
let gameState = 'start';
let menuIndex = 0;   // 主菜单当前高亮的按钮
let shopIndex = 0;   // 商店当前高亮的行
let charIndex = 0;   // 选角界面当前高亮的卡

// ---------- 输入状态 ----------
// 键盘事件只在"按下/松开的那一瞬间"触发，但游戏需要知道
// "现在这颗键是不是正被按住"，所以用一个对象记录每颗键的状态。
// （往这个对象里写数据的键盘监听代码在 main.js 的"输入"小节。）
const keys = {};

// 虚拟摇杆（触屏用）：手指按下的位置是"底座"，拖动偏移量就是移动方向
const joystick = { active: false, baseX: 0, baseY: 0, dx: 0, dy: 0 };
const JOY_RADIUS = 60; // 摇杆最大拖动半径（像素）
