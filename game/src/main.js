// 启动和主循环：每帧读输入、按固定 1/60 秒推进世界、画出来。
// 四个界面：标题、游玩、暂停、结束。
// ?seed=N 固定随机种子；?shot=day|night|craft|end（加 &seed=N）摆好场景、
// 画两遍、置 window.__shotReady，截图工具等它再拍。
import { BEST_KEY, DAY_LENGTH, RECIPES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRAFT, EVENT_DENIED, EVENT_EAT, EVENT_FISH, EVENT_HIT, EVENT_HURT, EVENT_NIGHT, EVENT_DAWN, EVENT_OVER, EVENT_PICKUP, EVENT_STRIKE, EVENT_TRAP, EVENT_WOLF_DIE } from './world.js';
import { ACTION_CONFIRM, ACTION_CRAFT_TOGGLE, ACTION_GUIDE, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createJournal } from './journal.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import {
  playChop, playCraft, playDawn, playDenied, playEat, playHowl, playHurt,
  playPickup, playSplash, playStrike, playTrapSnap, playWolfDown, toggleMute, unlockAudio,
} from './audio.js';

/** 帧之间最多补的时间：切走回来不把欠的步数一次补完。 */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
// 调试图玩用：浏览器控制台里读 window.__ember.state 就能看到全部状态。
window.__ember = world;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // 存储被关了（隐私窗口）：最好成绩只留这一次。
  }
}

/** 截图模式：摆好场景画两遍，等 __shotReady 再拍。 */
function runShot(name) {
  const scene = stageShot(name, world);
  const ui = makeUi(scene.craftOpen, 0, scene.best);
  // 两次绘制传同一个经过时间：以前用 performance.now()，
  // 同种子的雨线、云和摆动两次画得不一样，“固定同一帧”并不固定。
  const t = world.state.elapsed;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui, t);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else if (scene.ready) window.__shotReady = true;
    else {
      // 条件没凑齐不算拍好：截图工具会超时报错，而不是悄悄交一张坏图。
      console.error(`shot not ready: ${name} — ${scene.reason}`);
      window.__shotError = scene.reason;
    }
  }
  requestAnimationFrame(paint);
}

/** 给渲染器拼界面用的派生值：亮度、黄昏/夜里、时钟字串、互动提示、合成判定。 */
function makeUi(craftOpen, hurtFlash, best, extra = {}) {
  // 昼夜直接问世界，不在这里再算一遍：以前两处各写一份，改一处漏一处。
  const hit = world.resolveInteraction();
  return {
    craftOpen, hurtFlash, best,
    light: world.lightLevel(),
    dusk: world.isDusk(),
    night: world.isNight(),
    timeLabel: world.timeLabel(),
    hint: hit ? hit.label : null,
    craftChecks: RECIPES.map((recipe) => world.checkCraft(recipe.id)),
    nights: Math.max(0, world.state.day - 1),
    // 今日目标直接从世界状态读：篝火有没有、木矛有没有、熬过第一夜没有。
    objectives: {
      fire: world.state.campfires.length > 0,
      spear: world.state.inv.spear > 0,
      trap: world.state.trapsBuilt > 0,
      fish: world.state.fishCaught > 0,
      night: world.state.day > 1,
    },
    // 日志给的东西：事件流、黎明小结、今晚狼情、指南、疾跑——截图模式不传，就都不画。
    feed: extra.feed ?? null,
    dawnSummary: extra.dawnSummary ?? null,
    forecast: extra.forecast ?? null,
    guide: extra.guide ?? null,
    guideOpen: extra.guideOpen ?? false,
    sprinting: extra.sprinting ?? false,
  };
}

function runGame() {
  const input = createInput(canvas);
  const journal = createJournal();
  const guide = journal.guide();
  // 调试图玩用：控制台里读 window.__ember.journal 能看到日志和黎明小结。
  window.__ember.journal = journal;
  let screen = SCREEN_TITLE;
  let best = readBest();
  let craftOpen = false;
  let guideOpen = false;
  let dawnSummary = null;
  let dawnUntil = 0;
  let lastMove = { x: 0, y: 0, sprint: false };
  let hurtFlash = 0;
  let accumulator = 0;
  let last = performance.now();

  // 屏幕阅读器（以及看页面文字的人）能听到界面变化和受伤。
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    unlockAudio();
    world.reset();
    journal.start(world.state);
    craftOpen = false;
    guideOpen = false;
    dawnSummary = null;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('开始求生。白天采集，夜里点起篝火。');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.day > best) {
      best = world.state.day;
      saveBest(best);
    }
    announce(`倒在第 ${world.state.day} 天，熬过 ${world.state.day - 1} 夜，得分 ${world.state.score}。`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = toggleMute();
      announce(muted ? '已静音。' : '声音已开。');
    }
    // H 开关指南：指南开着时世界停住，专心看；再按 H 或 Esc 关掉。
    if (actions & ACTION_GUIDE && screen === SCREEN_PLAY) {
      guideOpen = !guideOpen;
      announce(guideOpen ? '求生指南。' : '继续求生。');
    }
    if (actions & ACTION_PAUSE && guideOpen && screen === SCREEN_PLAY) {
      guideOpen = false;
      announce('继续求生。');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY && !guideOpen) {
      screen = SCREEN_PAUSED;
      announce('已暂停。');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('继续求生。');
    }
    if (actions & ACTION_CRAFT_TOGGLE && screen === SCREEN_PLAY) craftOpen = !craftOpen;
  }

  function handleEvents(events) {
    if (events & EVENT_OVER) endGame();
    if (events & EVENT_HURT) {
      hurtFlash = 1;
      playHurt();
      announce(`被狼咬了！还剩 ${Math.ceil(world.state.health)} 血。`);
    }
    if (events & EVENT_PICKUP) playPickup();
    else if (events & EVENT_FISH) playSplash();
    else if (events & EVENT_CRAFT) playCraft();
    else if (events & EVENT_EAT) playEat();
    else if (events & EVENT_TRAP) playTrapSnap();
    else if (events & EVENT_WOLF_DIE) playWolfDown();
    if (events & EVENT_WOLF_DIE) journal.note('打死了一只狼');
    if (events & EVENT_TRAP) journal.note('陷阱扎死了一只狼');
    if (events & EVENT_FISH) journal.note('钓上一条鱼');
    if (events & EVENT_NIGHT) {
      playHowl();
      journal.note('天黑了，野狼出没');
      announce('天黑了，野狼出没！快回到篝火边。');
    }
    if (events & EVENT_DAWN) {
      playDawn();
      // 黎明小结在屏幕上挂六秒：昨夜干了什么，一眼看完。
      const summary = journal.dawn(world.state);
      if (summary) {
        dawnSummary = summary;
        dawnUntil = performance.now() / 1000 + 6;
        announce(`第 ${world.state.day} 天，天亮了。${summary.lines.join('，')}。`);
      } else {
        announce(`第 ${world.state.day} 天，天亮了。`);
      }
    }
    if (events & EVENT_DENIED) playDenied();
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // 标题背后：世界自己慢慢转（树摆、水动、时间走），但不扣血不刷狼。
      world.state.clock = (world.state.clock + STEP) % DAY_LENGTH;
      return;
    }
    const move = input.direction();
    lastMove = move;
    const once = input.takeOnce();
    const events = world.step(STEP, move.x, move.y, once.interact || once.craft || once.eat ? once : null, move.sprint);
    // 刺狼和砍树是两种声音：以前所有 EVENT_HIT 都播砍树声，矛扎中狼听着像在砍柴。
    if (events & EVENT_STRIKE) playStrike();
    else if (events & EVENT_HIT) playChop();
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += dt;
    last = now;
    // 受伤红晕按秒衰减：以前每渲染帧减 0.03，高刷屏上一闪就没了。
    if (hurtFlash > 0) hurtFlash = Math.max(0, hurtFlash - dt * 2.2);
    handleActions();
    // 指南开着时世界停住：只画界面，不推进时间、不扣血、不刷狼。
    if ((screen === SCREEN_TITLE || screen === SCREEN_PLAY) && !guideOpen) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    // 黎明小结只挂六秒：过期就不再画，免得一直挡着画面。
    const showingDawn = dawnSummary && performance.now() / 1000 < dawnUntil ? dawnSummary : null;
    renderer.draw(world.state, screen, makeUi(craftOpen, hurtFlash, best, {
      feed: journal.feed,
      dawnSummary: showingDawn,
      forecast: journal.forecast(world.state.day).text,
      guide,
      guideOpen,
      sprinting: lastMove.sprint,
    }), now / 1000);
  }

  // 切走标签就暂停，免得回来发现人已经被狼咬死了。
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('已暂停。');
    }
  });

  announce('余烬岛。按空格或点击开始。');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
