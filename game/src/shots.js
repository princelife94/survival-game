// 截图场景：?shot=day|night|craft|end。
// 每个场景都用游戏自己的规则往前玩一段（自动驾驶），再按场面条件定格：
// 画面里的一切——木材、篝火、野狼、血条——都是真实玩出来的状态，
// 同一个种子永远是同一帧。条件没凑齐就不算拍好（ready=false），
// 截图工具会超时报错，而不是悄悄交一张坏图。
import { NIGHT_START, PLAYER, STEP } from './config.js';
import { EVENT_DENIED, EVENT_HURT, EVENT_OVER, EVENT_PICKUP } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const SAMPLE = STEP;

/** 最近的可采集目标（树、石头、浆果丛、纤维草）。 */
function nearestResource(state) {
  const p = state.player;
  let best = null;
  let bestDist = Infinity;
  const consider = (x, y) => {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < bestDist) { bestDist = d; best = { x, y, dist: d }; }
  };
  for (const tree of state.trees) if (tree.hp > 0) consider(tree.x, tree.y);
  for (const rock of state.rocks) if (rock.hp > 0) consider(rock.x, rock.y);
  for (const bush of state.bushes) if (bush.berries > 0) consider(bush.x, bush.y);
  for (const g of state.grass) if (g.hp > 0) consider(g.x, g.y);
  return best;
}

function nearestWolf(state) {
  const p = state.player;
  let best = null;
  let bestDist = Infinity;
  for (const wolf of state.wolves) {
    if (!wolf.active) continue;
    const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
    if (d < bestDist) { bestDist = d; best = { x: wolf.x, y: wolf.y, dist: d }; }
  }
  return best;
}

function nearestCampfire(state) {
  const p = state.player;
  let best = null;
  let bestDist = Infinity;
  for (const fire of state.campfires) {
    if (fire.fuel <= 0) continue;
    const d = Math.hypot(fire.x - p.x, fire.y - p.y);
    if (d < bestDist) { bestDist = d; best = { x: fire.x, y: fire.y, dist: d }; }
  }
  return best;
}

function moveToward(state, x, y) {
  const p = state.player;
  const dx = x - p.x;
  const dy = y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/**
 * 自动驾驶一步：返回 { mx, my, action }。
 * 优先级：有矛就打狼 → 材料够了就造篝火/木矛/火把 → 走向最近的资源砍它。
 * 夜里没有矛时，躲到篝火边。
 * hunt 为 false 时不造矛、不追狼（夜里那场要留着狼给镜头看）。
 * build 为 false 时什么都不造（结算那场：不生火、不造矛，狼才能近身）。
 * sidestep 为真时先横着走开：上一步造东西被挡住了，原地再按一次也是失败。
 */
function autopilot(state, opts = {}) {
  const { hunt = true, build = true, sidestep = null } = opts;
  const p = state.player;
  const inv = state.inv;
  const wolf = nearestWolf(state);
  const fire = nearestCampfire(state);
  const night = state.clock >= NIGHT_START;

  if (sidestep) return { mx: sidestep.x, my: sidestep.y, action: null };

  // 夜里有狼：有矛就迎上去，没矛就往篝火边退。
  if (night && wolf && wolf.dist < 260) {
    if (hunt && inv.spear > 0) {
      if (wolf.dist <= PLAYER.attackRange) return { mx: 0, my: 0, action: { interact: true } };
      const move = moveToward(state, wolf.x, wolf.y);
      return { mx: move.x, my: move.y, action: null };
    }
    if (fire && fire.dist > 60) {
      const move = moveToward(state, fire.x, fire.y);
      return { mx: move.x, my: move.y, action: null };
    }
    return { mx: 0, my: 0, action: null };
  }

  // 白天：材料够了先造东西。
  if (build) {
    if (state.campfires.length === 0 && inv.wood >= 6 && inv.stone >= 4) {
      return { mx: 0, my: 0, action: { craft: 'campfire' } };
    }
    if (hunt && inv.spear === 0 && inv.wood >= 3 && inv.fiber >= 1) {
      return { mx: 0, my: 0, action: { craft: 'spear' } };
    }
    if (inv.torch === 0 && inv.wood >= 1 && inv.fiber >= 1 && state.campfires.length > 0) {
      return { mx: 0, my: 0, action: { craft: 'torch' } };
    }
    if (inv.meat >= 1 && fire && fire.dist < 220) {
      return { mx: 0, my: 0, action: { craft: 'cooked' } };
    }
  }

  // 走向最近的资源，到了就砍。
  const target = nearestResource(state);
  if (!target) return { mx: 0, my: 0, action: null };
  if (target.dist <= PLAYER.interactRange - 6) {
    return { mx: 0, my: 0, action: { interact: true } };
  }
  const move = moveToward(state, target.x, target.y);
  return { mx: move.x, my: move.y, action: null };
}

/**
 * 按自动驾驶往前玩 seconds 秒，返回这段里发生的事。
 * 造东西被挡住（EVENT_DENIED）时横着走开 0.6 秒再试：
 * 以前原地反复提交同一个失败配方，篝火落点被挡就永远造不出来。
 */
function playForward(world, seconds, opts = {}) {
  const steps = Math.floor(seconds / SAMPLE);
  const seen = { denied: 0, pickups: 0, hurt: false, over: false };
  let sidestepUntil = 0;
  for (let i = 0; i < steps; i += 1) {
    const t = i * SAMPLE;
    const sidestep = t < sidestepUntil
      ? { x: Math.cos(world.state.player.facing + Math.PI / 2), y: Math.sin(world.state.player.facing + Math.PI / 2) }
      : null;
    const a = autopilot(world.state, { ...opts, sidestep });
    const events = world.step(SAMPLE, a.mx, a.my, a.action);
    if (events & EVENT_PICKUP) seen.pickups += 1;
    if (events & EVENT_HURT) seen.hurt = true;
    if (events & EVENT_OVER) { seen.over = true; break; }
    if (a.action?.craft && (events & EVENT_DENIED)) {
      seen.denied += 1;
      sidestepUntil = t + 0.6;
    }
  }
  return seen;
}

/** 一步一步往前玩，直到 predicate 成立或 maxSeconds 用完。 */
function stepUntil(world, maxSeconds, predicate, opts = {}) {
  const steps = Math.floor(maxSeconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    const a = autopilot(world.state, opts);
    const events = world.step(SAMPLE, a.mx, a.my, a.action);
    if (events & EVENT_OVER) return { done: false, reason: 'game over before the scene was ready' };
    if (predicate(world.state)) return { done: true, reason: '' };
  }
  return { done: false, reason: 'scene condition not met in time' };
}

/** 夜里那场要的人、火、狼同框：人活着，挨着燃着的火，狼在火光边缘。 */
function nightReady(state) {
  if (state.health <= 0) return false;
  const fire = nearestCampfire(state);
  if (!fire || fire.dist > 220) return false;
  const wolf = nearestWolf(state);
  if (!wolf) return false;
  // 狼在火光边缘（离火 150-380），不在画面正中央挡人。
  const fireToWolf = Math.hypot(wolf.x - fire.x, wolf.y - fire.y);
  return fireToWolf > 150 && fireToWolf < 380;
}

/**
 * 把 world 摆成指定场景，返回要画的界面和是否打开合成面板。
 * day：正午采集，刚拿到东西、飘字还在；night：夜里篝火旁对峙野狼；
 * craft：打开合成面板，至少一项确实可造、世界里已有一件成品；
 * end：不生火不造矛、站着不动等狼来，真正被咬死后的结算画面。
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'night') {
    // 不造矛：狼留着，镜头里才有威胁；人躲在篝火边，狼在火光外徘徊。
    playForward(world, 55, { hunt: false });
    const intoNight = stepUntil(world, 150, (s) => s.clock >= NIGHT_START, { hunt: false });
    if (!intoNight.done) return { screen: SCREEN_PLAY, craftOpen: false, best: 0, ready: false, reason: intoNight.reason };
    const framed = stepUntil(world, 60, nightReady, { hunt: false });
    if (!framed.done) return { screen: SCREEN_PLAY, craftOpen: false, best: 0, ready: false, reason: 'night scene never framed: no lit fire with a wolf at its edge' };
    return { screen: SCREEN_PLAY, craftOpen: false, best: 0, ready: true, reason: '' };
  }
  if (name === 'craft') {
    playForward(world, 58);
    // 找一块能落东西的空地：自动驾驶停下时正对着刚砍的树，
    // 面前 52 像素处就是树干，篝火和木墙都立不起来——转个方向再试，
    // 实在没空位就往岛中心走几步再转。
    let placed = false;
    for (let attempt = 0; attempt < 2 && !placed; attempt += 1) {
      for (let turn = 0; turn < 8 && !placed; turn += 1) {
        world.state.player.facing = (turn * Math.PI) / 4;
        placed = world.checkCraft('campfire').ok || world.checkCraft('wall').ok;
      }
      if (!placed) playForward(world, 3);
    }
    const craftable = placed || world.checkCraft('spear').ok || world.checkCraft('torch').ok;
    if (world.state.campfires.length === 0) {
      return { screen: SCREEN_PLAY, craftOpen: true, best: 0, ready: false, reason: 'craft scene has no campfire built' };
    }
    if (!craftable) {
      return { screen: SCREEN_PLAY, craftOpen: true, best: 0, ready: false, reason: 'craft scene has nothing craftable right now' };
    }
    return { screen: SCREEN_PLAY, craftOpen: true, best: 0, ready: true, reason: '' };
  }
  if (name === 'end') {
    // 不造东西：不生火、不造矛，狼才能近身；天黑后站着不动等狼来。
    // 第一夜只有两只狼、咬一口还有 1.2 秒无敌，未必咬得死——
    // 熬过第一夜就原地等第二夜（三只狼），饥饿也见底了，一定倒下。
    playForward(world, 25, { hunt: false, build: false });
    let hurt = false;
    let dead = false;
    const steps = Math.floor(400 / SAMPLE);
    for (let i = 0; i < steps && !dead; i += 1) {
      const night = world.state.clock >= NIGHT_START;
      const pastFirstNight = world.state.day >= 2;
      const a = (night || pastFirstNight)
        ? { mx: 0, my: 0, action: null }
        : autopilot(world.state, { hunt: false, build: false });
      const events = world.step(SAMPLE, a.mx, a.my, a.action);
      if (events & EVENT_HURT) hurt = true;
      if (events & EVENT_OVER) dead = true;
    }
    if (!dead) return { screen: SCREEN_OVER, craftOpen: false, best: world.state.day, ready: false, reason: 'end scene: the player never died' };
    if (!hurt) return { screen: SCREEN_OVER, craftOpen: false, best: world.state.day, ready: false, reason: 'end scene: death was not by a wolf' };
    return { screen: SCREEN_OVER, craftOpen: false, best: world.state.day, ready: true, reason: '' };
  }
  // 默认 day：正午，背包里已有收获，刚拿到东西、飘字还在。
  const seen = playForward(world, 42);
  if (seen.pickups === 0) {
    return { screen: SCREEN_PLAY, craftOpen: false, best: 0, ready: false, reason: 'day scene: nothing gathered yet' };
  }
  return { screen: SCREEN_PLAY, craftOpen: false, best: 0, ready: true, reason: '' };
}
