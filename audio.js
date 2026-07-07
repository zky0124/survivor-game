// ============================================================
// audio.js —— 音效合成 + 语音播报（自成一体的"声音部门"）
// 这个文件不依赖游戏逻辑，别的文件只管调 sfx.xxx() 和 announce()。
// ============================================================

// ---------- 音效 ----------
// 一个音频文件都不用：Web Audio API 可以直接用代码"合成"声音。
// 原理：oscillator（振荡器）产生指定频率的声波，gain 节点控制音量衰减。
// 频率从高滑向低，听起来像"击中"；从低滑向高，听起来像"获得"——
// 红白机时代的音效就是这么做出来的。
let audioCtx = null; // 不能现在就创建——浏览器规定见下方 initAudio 处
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
  tick:    () => playSound(900, 900,  0.05, 'square',   0.05),
  confirm: () => playSound(523, 1046, 0.15, 'sine',     0.08),
  thunder: () => playSound(1400, 90,  0.22, 'sawtooth', 0.09), // 落雷：高频劈到低频
  boom:    () => playSound(160, 40,   0.45, 'sawtooth', 0.15), // 炸弹：低沉的轰
  coin:    () => playSound(988, 1319, 0.08, 'square',   0.06), // 金币：马里奥式两连音
  buy:     () => playSound(392, 784,  0.20, 'triangle', 0.09), // 购买成功
  chest:   () => playSound(392, 1046, 0.50, 'triangle', 0.10), // 开宝箱：上扬的小号声
};

// ---------- 语音播报 ----------
// 播报优先用 sounds/ 文件夹里的音频文件（免费授权的播报语音包），
// 文件不存在就退回浏览器自带的文字转语音（Web Speech API）。
// 这叫"优雅降级"：首选方案不可用时自动落到备用方案，功能不中断。
const VOICE_LINES = {
  start:     { text: '作战开始',                 file: 'sounds/start.ogg'     },
  turret:    { text: '炮台建造完毕',             file: 'sounds/turret.ogg'    },
  boss:      { text: '警告，敌方巨型单位来袭',     file: 'sounds/boss.wav'      },
  elite:     { text: '警告，精英单位出现',        file: 'sounds/elite.wav'     },
  evolve:    { text: '武器进化完成',             file: 'sounds/evolve.ogg'    },
  finalBoss: { text: '警告，检测到超巨型单位',    file: 'sounds/finalboss.wav' },
  victory:   { text: '任务完成',                 file: 'sounds/victory.ogg'   },
  lowHp:     { text: '警告，生命值临界',          file: 'sounds/lowhp.wav'     },
  defeat:    { text: '任务失败',                 file: 'sounds/defeat.ogg'    },
  record:    { text: '任务失败，但创下了新纪录',   file: 'sounds/record.ogg'    },
};
// 预加载音频。文件不存在时控制台会出现 404 提示，无害——ready 保持 false，播报走 TTS。
// （ogg 来自 Kenney 语音包，wav 来自 DROID 语音包，授权署名见 README）
const voiceClips = {};
for (const [key, line] of Object.entries(VOICE_LINES)) {
  const clip = new Audio(line.file);
  clip.addEventListener('canplaythrough', () => { clip.ready = true; }, { once: true });
  voiceClips[key] = clip;
}

function announce(key) {
  const clip = voiceClips[key];
  if (clip && clip.ready) {
    clip.currentTime = 0; // 倒回开头（短时间内连续触发时能重新播放）
    clip.play();
    return;
  }
  if (!('speechSynthesis' in window)) return; // 老浏览器没有 TTS，静默跳过
  const u = new SpeechSynthesisUtterance(VOICE_LINES[key].text);
  u.lang = 'zh-CN';
  u.rate = 1.15;  // 语速略快
  u.pitch = 0.7;  // 音调压低，更像军事播报
  u.volume = 0.9;
  speechSynthesis.cancel(); // 新播报打断旧播报，避免台词排队积压
  speechSynthesis.speak(u);
}

// ---------- 音频初始化 ----------
// 浏览器规定：网页必须等用户主动操作（按键/触摸）后才允许发声，
// 所以 AudioContext 的创建收在这个函数里，由"开始游戏"的操作触发。
function initAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}
