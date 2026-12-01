// 音效：全部用 WebAudio 现场合成，不带任何音频文件。
// 第一次用户操作时才建 AudioContext（浏览器不让页面自己出声）。
// 每个音效就是一两个振荡器加音量包络，短、轻、不吵。

let context = null;
let master = null;
let muted = false;

function ensureContext() {
  if (context) {
    if (context.state === 'suspended') context.resume().catch(() => {});
    return true;
  }
  try {
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return false;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.35;
    master.connect(context.destination);
    return true;
  } catch {
    return false;
  }
}

/** 一声：频率 freq，持续 dur 秒，波形 type，音量 vol，可选滑到 freqEnd。 */
function tone(freq, dur, type, vol, freqEnd, delay) {
  if (muted || !ensureContext()) return;
  try {
    const start = context.currentTime + (delay ?? 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + dur);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  } catch {
    // 音频出问题不影响游戏。
  }
}

/** 用户第一次按键/点击时调用：此后音效才能出声。 */
export function unlockAudio() {
  ensureContext();
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

/** 砍树/敲石：低沉的“笃”。 */
export function playChop() {
  tone(140, 0.09, 'triangle', 0.5, 70);
  tone(90, 0.07, 'sine', 0.4, 55, 0.01);
}

/** 木矛扎中狼：短促的闷响，和砍树分开听。 */
export function playStrike() {
  tone(220, 0.08, 'triangle', 0.5, 90);
  tone(110, 0.1, 'square', 0.2, 70, 0.01);
}

/** 拿到资源：清脆的“叮”。 */
export function playPickup() {
  tone(660, 0.1, 'sine', 0.35, 880);
  tone(990, 0.12, 'sine', 0.25, 1320, 0.06);
}

/** 造出东西：两声上扬。 */
export function playCraft() {
  tone(440, 0.1, 'triangle', 0.35, 554);
  tone(554, 0.14, 'triangle', 0.35, 659, 0.08);
}

/** 吃东西：满足的“咕”。 */
export function playEat() {
  tone(300, 0.12, 'sine', 0.4, 180);
  tone(420, 0.1, 'sine', 0.3, 260, 0.1);
}

/** 受伤：闷闷的一下。 */
export function playHurt() {
  tone(160, 0.18, 'sawtooth', 0.3, 60);
}

/** 狼死了：低鸣收尾。 */
export function playWolfDown() {
  tone(220, 0.25, 'sawtooth', 0.25, 55);
}

/** 天黑了：狼嚎（远处拉长的滑音）。 */
export function playHowl() {
  tone(320, 0.7, 'sawtooth', 0.12, 480);
  tone(480, 0.5, 'sawtooth', 0.08, 380, 0.5);
}

/** 天亮了：轻快的三连音。 */
export function playDawn() {
  tone(523, 0.12, 'sine', 0.3);
  tone(659, 0.12, 'sine', 0.3, 0, 0.1);
  tone(784, 0.18, 'sine', 0.3, 0, 0.2);
}

/** 陷阱扎中狼：先“咔嚓”一声脆响，再一声闷哼。 */
export function playTrapSnap() {
  tone(1200, 0.05, 'square', 0.35, 300);
  tone(180, 0.16, 'sawtooth', 0.28, 70, 0.05);
}

/** 鱼咬钩：水面“扑通”一声，鱼上钩了。 */
export function playSplash() {
  tone(500, 0.1, 'sine', 0.3, 180);
  tone(900, 0.07, 'sine', 0.2, 400, 0.08);
}

/** 造不了：短促的“嘟”。 */
export function playDenied() {
  tone(180, 0.09, 'square', 0.18, 140);
}
