// 余烬岛的规则与状态，不含任何绘制，也不认识浏览器：
// 玩家、岛屿、资源、野狼、昼夜、天气、采集与建造都在这里。
// step() 每 1/60 秒推进一次，返回发生了什么（位标志），调用方据此播音效、报状态。
import {
  ALPHA, BUSH, DAY_LENGTH, DUSK_START, FIELD, FIRE_PROTECT_RADIUS, FISHING, GRASS, HERB,
  MUSHROOM, NIGHT_START, PLAYER, RAIN_FUEL_MULT, RECIPES, ROCK, SCORE, SLOTS, SURVIVAL,
  TENT, TRAP, TREE, WOLF, wolvesTonight,
} from './config.js';
import { pick, range, rangeInt } from './random.js';

export const EVENT_HIT = 1; // 砍中/敲中了什么
export const EVENT_PICKUP = 2; // 拿到了资源
export const EVENT_CRAFT = 4; // 造出了东西
export const EVENT_EAT = 8; // 吃了东西
export const EVENT_WOLF_DIE = 16; // 打死了狼
export const EVENT_HURT = 32; // 玩家受伤
export const EVENT_OVER = 64; // 游戏结束
export const EVENT_DAWN = 128; // 天亮了
export const EVENT_NIGHT = 256; // 天黑了
export const EVENT_DENIED = 512; // 造不了（材料不够或没地方）
export const EVENT_STRIKE = 1024; // 木矛打中了狼（和砍树是两种声音）
export const EVENT_TRAP = 2048; // 陷阱扎中了狼（咔嚓一声，和矛声不一样）
export const EVENT_FISH = 4096; // 钓上鱼了（扑通一声，和拾取的叮声不一样）

// 岛：以场地中心为圆心的椭圆陆地，外面是水，沙滩是一圈环。
export const ISLAND = { cx: FIELD.width / 2, cy: FIELD.height / 2 + 8, rx: 606, ry: 318 };
const SAND_RING = 0.86; // 归一化距离大于它的是沙滩

/** 归一化椭圆距离：小于 1 在岛上，小于 SAND_RING 是草地。 */
export function islandDistance(x, y) {
  const dx = (x - ISLAND.cx) / ISLAND.rx;
  const dy = (y - ISLAND.cy) / ISLAND.ry;
  return Math.sqrt(dx * dx + dy * dy);
}

// 池塘是每个世界自己的（state.pond），不放在模块级：
// 否则第二个世界生成时会改掉第一个世界的池塘碰撞。
function inPond(pond, x, y) {
  const dx = (x - pond.x) / pond.rx;
  const dy = (y - pond.y) / pond.ry;
  return dx * dx + dy * dy < 1;
}

function onLand(pond, x, y) {
  return islandDistance(x, y) < 0.97 && !inPond(pond, x, y);
}

/** 把点推出池塘外（留出半径 r 的边）：池塘是水，走不进去。 */
function pushOutOfPond(pond, x, y, r) {
  const dx = (x - pond.x) / (pond.rx + r);
  const dy = (y - pond.y) / (pond.ry + r);
  const d = Math.hypot(dx, dy);
  if (d >= 1 || d === 0) return { x, y };
  return {
    x: pond.x + (dx / d) * (pond.rx + r),
    y: pond.y + (dy / d) * (pond.ry + r),
  };
}

export function createWorld(random) {
  const state = {
    day: 1,
    clock: 20, // 一天从清晨开始（秒）
    elapsed: 0,
    score: 0,
    gathered: 0,
    wolvesKilled: 0,
    built: 0,
    trapsBuilt: 0, // 埋下过陷阱没有：陷阱扎到狼就没了，今日目标不能只看地上还剩几个
    fishCaught: 0, // 钓上过鱼没有：鱼进了背包、吃了、烤了都算钓过
    health: SURVIVAL.maxHealth,
    hunger: SURVIVAL.maxHunger,
    rain: 0, // 0 晴，1 大雨
    rainTimer: 25,
    nightSpawned: false,
    player: {
      x: ISLAND.cx, y: ISLAND.cy + 60, facing: -Math.PI / 2,
      walkPhase: 0, moving: false, invulnerable: 0, swing: 0, cooldown: 0,
    },
    inv: { wood: 0, stone: 0, berry: 0, mushroom: 0, herb: 0, fiber: 0, meat: 0, fish: 0, grilled: 0, cooked: 0, spear: 0, torch: 0 },
    trees: [], rocks: [], bushes: [], grass: [], herbs: [],
    campfires: [], walls: [], wolves: [],
    traps: [], tents: [], mushrooms: [],
    fishing: null, // 下钩了就是 { x, y, wait }，没下钩是 null
    patches: [], flowers: [], stars: [],
    particles: [], floaters: [],
    pond: { x: 660, y: 250, rx: 110, ry: 62 },
  };

  // ---- 生成：地形色块、花、星星、资源，全部由种子决定 ----
  function scatter(count, minDist, place) {
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 40) {
      tries += 1;
      const angle = random() * Math.PI * 2;
      const dist = Math.sqrt(random()) * 0.93;
      const x = ISLAND.cx + Math.cos(angle) * ISLAND.rx * dist;
      const y = ISLAND.cy + Math.sin(angle) * ISLAND.ry * dist;
      if (!onLand(state.pond, x, y)) continue;
      if (Math.hypot(x - state.player.x, y - state.player.y) < 110) continue;
      let ok = true;
      for (const list of [state.trees, state.rocks, state.bushes]) {
        for (const other of list) {
          if (Math.hypot(x - other.x, y - other.y) < minDist) { ok = false; break; }
        }
        if (!ok) break;
      }
      if (!ok) continue;
      place(x, y);
      placed += 1;
    }
  }

  function generate() {
    // 池塘位置每局重抽，但只写进这个世界自己的 state.pond。
    state.pond = {
      x: ISLAND.cx - 260 + random() * 120,
      y: ISLAND.cy - 120 + random() * 60,
      rx: 95 + random() * 35,
      ry: 48 + random() * 22,
    };
    for (let i = 0; i < 46; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = Math.sqrt(random()) * 0.9;
      state.patches.push({
        x: ISLAND.cx + Math.cos(angle) * ISLAND.rx * dist,
        y: ISLAND.cy + Math.sin(angle) * ISLAND.ry * dist,
        r: 26 + random() * 60,
        tone: pick(random, [0, 1, 2]),
      });
    }
    for (let i = 0; i < 26; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = Math.sqrt(random()) * 0.9;
      const x = ISLAND.cx + Math.cos(angle) * ISLAND.rx * dist;
      const y = ISLAND.cy + Math.sin(angle) * ISLAND.ry * dist;
      if (onLand(state.pond, x, y)) state.flowers.push({ x, y, color: pick(random, ['#e8a0b4', '#f2d06b', '#c9a0e8', '#f2f2f2']) });
    }
    for (let i = 0; i < 90; i += 1) {
      state.stars.push({ x: random() * FIELD.width, y: random() * FIELD.height * 0.7, r: 0.6 + random() * 1.4, phase: random() * Math.PI * 2 });
    }
    scatter(26, 56, (x, y) => state.trees.push({ x, y, hp: TREE.hits, maxHp: TREE.hits, kind: pick(random, ['pine', 'pine', 'oak']), sway: random() * Math.PI * 2 }));
    scatter(12, 60, (x, y) => state.rocks.push({ x, y, hp: ROCK.hits, maxHp: ROCK.hits, r: 20 + random() * 12 }));
    scatter(10, 70, (x, y) => state.bushes.push({ x, y, berries: BUSH.berries, regrow: 0 }));
    scatter(18, 46, (x, y) => state.grass.push({ x, y, hp: 1 }));
    // 草药散在岛上各处，摘了能回血：被狼咬了之后不用干等着回血。
    scatter(HERB.count, HERB.minDist, (x, y) => state.herbs.push({ x, y, hp: 1 }));
    // 狼池只建一次（createWorld 里）：generate 每局只负责摆地形，
    // 不能每次都往池里追加——否则重开一局就多 6 只狼。
  }

  function reset() {
    state.day = 1;
    state.clock = 20;
    state.elapsed = 0;
    state.score = 0;
    state.gathered = 0;
    state.wolvesKilled = 0;
    state.built = 0;
    state.trapsBuilt = 0;
    state.fishCaught = 0;
    state.health = SURVIVAL.maxHealth;
    state.hunger = SURVIVAL.maxHunger;
    state.rain = 0;
    state.rainTimer = 25;
    state.nightSpawned = false;
    state.player.x = ISLAND.cx;
    state.player.y = ISLAND.cy + 60;
    state.player.facing = -Math.PI / 2;
    state.player.invulnerable = 0;
    state.player.swing = 0;
    state.player.cooldown = 0;
    state.player.moving = false;
    state.player.walkPhase = 0;
    state.inv = { wood: 0, stone: 0, berry: 0, mushroom: 0, herb: 0, fiber: 0, meat: 0, fish: 0, grilled: 0, cooked: 0, spear: 0, torch: 0 };
    state.trees = [];
    state.rocks = [];
    state.bushes = [];
    state.grass = [];
    state.herbs = [];
    state.campfires = [];
    state.walls = [];
    state.traps = [];
    state.tents = [];
    state.mushrooms = [];
    state.fishing = null;
    state.particles = [];
    state.floaters = [];
    // 装饰也要清干净再重抽：以前这里漏了，generate 每次追加，
    // 重开一局色块、花和星星就翻一倍，狼池也多 6 只。
    state.patches = [];
    state.flowers = [];
    state.stars = [];
    if (state.wolves.length === 0) {
      for (let i = 0; i < WOLF.maxPack + 2; i += 1) {
        state.wolves.push({ active: false, x: 0, y: 0, hp: WOLF.hp, biteTimer: 0, wobble: random() * Math.PI * 2, hitFlash: 0, facing: 1, alpha: false, speed: WOLF.speed, meat: WOLF.meat });
      }
    }
    for (const wolf of state.wolves) { wolf.active = false; wolf.facing = 1; }
    generate();
  }

  // ---- 小工具 ----
  function addFloater(x, y, text, color) {
    if (state.floaters.length > 24) state.floaters.shift();
    state.floaters.push({ x, y, text, life: 1.4, color: color ?? '#f2efe4' });
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      if (state.particles.length > 160) return;
      const angle = random() * Math.PI * 2;
      const v = speed * (0.4 + random() * 0.8);
      state.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 30,
        life: 0.5 + random() * 0.5, maxLife: 1, size: 2 + random() * 3, color, gravity: 160,
      });
    }
  }

  // 熄灭的火不算火：litOnly 只认 fuel > 0 的篝火。
  // 烹饪和驱狼必须用燃着的火；添柴可以找灭了的火堆。
  function nearestCampfire(x, y, maxDist, litOnly) {
    let best = null;
    let bestDist = maxDist;
    for (const fire of state.campfires) {
      if (litOnly && fire.fuel <= 0) continue;
      const d = Math.hypot(x - fire.x, y - fire.y);
      if (d < bestDist) { bestDist = d; best = fire; }
    }
    return best;
  }

  function solids() {
    const list = [];
    for (const tree of state.trees) if (tree.hp > 0) list.push({ x: tree.x, y: tree.y, r: 17 });
    for (const rock of state.rocks) if (rock.hp > 0) list.push({ x: rock.x, y: rock.y, r: rock.r });
    for (const fire of state.campfires) list.push({ x: fire.x, y: fire.y, r: 20 });
    for (const wall of state.walls) list.push({ x: wall.x, y: wall.y, r: 19 });
    return list;
  }

  // ---- 采集与攻击：一次点击做一件事 ----
  // 目标判定只在这里算一次：提示（render.js 的 nearestHint）和实际命中
  // 共用同一份答案——提示说砍树就一定砍树，不会提示刺狼却扣了两块木材去添柴。
  // 优先级：攻击距离内的狼（有矛）→ 可添柴的篝火 → 最近的资源。
  function resolveInteraction() {
    const p = state.player;
    if (state.inv.spear > 0) {
      let wolf = null;
      let bestDist = PLAYER.attackRange;
      for (const w of state.wolves) {
        if (!w.active) continue;
        const d = Math.hypot(w.x - p.x, w.y - p.y);
        if (d < bestDist) { bestDist = d; wolf = w; }
      }
      if (wolf) return { kind: 'wolf', ref: wolf, label: '点击：用木矛攻击野狼！' };
    }
    const fire = nearestCampfire(p.x, p.y, PLAYER.interactRange, false);
    if (fire && fire.fuel < 110 && state.inv.wood >= 2) {
      return { kind: 'fire', ref: fire, label: '点击：给篝火添柴（2 木材）' };
    }
    let target = null;
    let targetKind = '';
    let bestDist = PLAYER.interactRange;
    const consider = (list, kind, alive) => {
      for (const item of list) {
        if (!alive(item)) continue;
        const d = Math.hypot(item.x - p.x, item.y - p.y);
        if (d < bestDist) { bestDist = d; target = item; targetKind = kind; }
      }
    };
    consider(state.trees, 'tree', (t) => t.hp > 0);
    consider(state.rocks, 'rock', (r) => r.hp > 0);
    consider(state.bushes, 'bush', (b) => b.berries > 0);
    consider(state.grass, 'grass', (g) => g.hp > 0);
    consider(state.herbs, 'herb', (h) => h.hp > 0);
    consider(state.mushrooms, 'mushroom', () => true);
    if (!target) {
      // 附近没东西可采，又站在池塘边：那就钓鱼。
      if (!state.fishing && nearPond(p.x, p.y)) {
        const pond = state.pond;
        const ang = Math.atan2(p.y - pond.y, p.x - pond.x);
        return {
          kind: 'fish',
          ref: { x: pond.x + Math.cos(ang) * pond.rx, y: pond.y + Math.sin(ang) * pond.ry },
          label: '点击：在池塘边钓鱼',
        };
      }
      return null;
    }
    const labels = {
      tree: `点击：砍树（${target.maxHp - target.hp + 1}/${target.maxHp}）`,
      rock: `点击：敲石头（${target.maxHp - target.hp + 1}/${target.maxHp}）`,
      bush: '点击：摘浆果',
      grass: '点击：割纤维草',
      herb: '点击：采草药',
      mushroom: '点击：采蘑菇',
    };
    return { kind: targetKind, ref: target, label: labels[targetKind] };
  }

  function interact() {
    const p = state.player;
    if (p.cooldown > 0) return 0;
    const hit = resolveInteraction();
    // 没打中任何东西：不进冷却，下一点击照常。以前空挥也扣冷却，
    // 对着空气点一下要等 0.35 秒才能再点，手感上像卡住了。
    if (!hit) return 0;
    p.cooldown = PLAYER.interactCooldown;
    p.swing = 0.22;
    p.facing = Math.atan2(hit.ref.y - p.y, hit.ref.x - p.x);
    if (hit.kind === 'wolf') {
      const wolf = hit.ref;
      wolf.hp -= 1;
      wolf.hitFlash = 0.18;
      const angle = Math.atan2(wolf.y - p.y, wolf.x - p.x);
      wolf.x += Math.cos(angle) * 26;
      wolf.y += Math.sin(angle) * 26;
      burst(wolf.x, wolf.y, '#e5534b', 8, 120);
      if (wolf.hp <= 0) {
        wolf.active = false;
        state.inv.meat += wolf.meat;
        state.wolvesKilled += 1;
        state.score += SCORE.perWolf;
        addFloater(wolf.x, wolf.y - 20, `+${wolf.meat} 生肉`, '#f08a24');
        burst(wolf.x, wolf.y, '#8d9299', 14, 150);
        return EVENT_HIT | EVENT_STRIKE | EVENT_WOLF_DIE;
      }
      return EVENT_HIT | EVENT_STRIKE;
    }
    if (hit.kind === 'fire') {
      const fire = hit.ref;
      state.inv.wood -= 2;
      fire.fuel = Math.min(150, fire.fuel + 60);
      addFloater(fire.x, fire.y - 26, '添柴 +60s', '#ff9a3c');
      burst(fire.x, fire.y - 10, '#ff9a3c', 6, 60);
      return EVENT_PICKUP;
    }
    if (hit.kind === 'fish') {
      // 下钩：钩子落在水边，等几秒看鱼咬不咬钩（见 step 里的收线）。
      state.fishing = { x: hit.ref.x, y: hit.ref.y, wait: FISHING.waitSeconds };
      addFloater(p.x, p.y - 30, '下钩了，等鱼上钩……', '#7ab8c9');
      return EVENT_HIT;
    }
    const target = hit.ref;
    let events = EVENT_HIT;
    if (hit.kind === 'tree') {
      target.hp -= 1;
      burst(target.x, target.y - 10, '#8a6a3c', 7, 110);
      if (target.hp <= 0) {
        state.inv.wood += TREE.wood;
        state.gathered += 1;
        state.score += SCORE.perGather;
        addFloater(target.x, target.y - 30, `+${TREE.wood} 木材`, '#d9c08a');
        burst(target.x, target.y, '#6fa055', 12, 130);
        events |= EVENT_PICKUP;
      }
    } else if (hit.kind === 'rock') {
      target.hp -= 1;
      burst(target.x, target.y, '#a9adb3', 7, 110);
      if (target.hp <= 0) {
        state.inv.stone += ROCK.stone;
        state.gathered += 1;
        state.score += SCORE.perGather;
        addFloater(target.x, target.y - 30, `+${ROCK.stone} 石头`, '#cfd3d8');
        burst(target.x, target.y, '#8d9299', 12, 130);
        events |= EVENT_PICKUP;
      }
    } else if (hit.kind === 'bush') {
      target.berries -= 1;
      target.regrow = BUSH.regrow;
      state.inv.berry += 1;
      state.gathered += 1;
      state.score += SCORE.perGather;
      addFloater(target.x, target.y - 26, '+1 浆果', '#c23b4e');
      burst(target.x, target.y - 8, '#c23b4e', 6, 90);
      events |= EVENT_PICKUP;
    } else if (hit.kind === 'mushroom') {
      // 蘑菇是整朵拔走的，不像草那样留根：从地上拿掉，进背包。
      const at = state.mushrooms.indexOf(target);
      if (at >= 0) state.mushrooms.splice(at, 1);
      state.inv.mushroom += 1;
      state.gathered += 1;
      state.score += SCORE.perGather;
      addFloater(target.x, target.y - 26, '+1 蘑菇', '#c9a0e8');
      burst(target.x, target.y - 8, '#c9a0e8', 6, 90);
      events |= EVENT_PICKUP;
    } else if (hit.kind === 'herb') {
      // 草药连根拔起：被狼咬了就靠它回血，平时别乱吃。
      target.hp = 0;
      state.inv.herb += 1;
      state.gathered += 1;
      state.score += SCORE.perGather;
      addFloater(target.x, target.y - 26, '+1 草药', '#7ac98a');
      burst(target.x, target.y - 8, '#7ac98a', 6, 90);
      events |= EVENT_PICKUP;
    } else {
      target.hp = 0;
      state.inv.fiber += GRASS.fiber;
      state.gathered += 1;
      state.score += SCORE.perGather;
      addFloater(target.x, target.y - 22, '+1 纤维', '#b9c98a');
      burst(target.x, target.y - 6, '#8a9a4b', 6, 90);
      events |= EVENT_PICKUP;
    }
    return events;
  }

  // ---- 建造：配方 1-5 ----
  // 先问能不能造，再扣材料：checkCraft 是无副作用的同一份判定，
  // 合成面板直接拿它画“现在能不能做、差什么”，不用猜。
  function checkCraft(id) {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe) return { ok: false, reason: '没有这个配方' };
    for (const [key, need] of Object.entries(recipe.cost)) {
      const have = state.inv[key] ?? 0;
      if (have < need) {
        const name = SLOTS.find((s) => s.id === key)?.name ?? key;
        return { ok: false, reason: `缺 ${need - have} ${name}` };
      }
    }
    if (id === 'spear' && state.inv.spear > 0) return { ok: false, reason: '已有木矛' };
    if (id === 'torch' && state.inv.torch > 0) return { ok: false, reason: '已有火把' };
    const p = state.player;
    if ((id === 'cooked' || id === 'grilled') && !nearestCampfire(p.x, p.y, 230, true)) {
      return { ok: false, reason: '需靠近燃着的篝火' };
    }
    if (id === 'trap' && state.traps.length >= TRAP.maxCount) {
      return { ok: false, reason: '陷阱已经埋满了' };
    }
    if (id === 'campfire' || id === 'wall' || id === 'trap' || id === 'tent') {
      const px = p.x + Math.cos(p.facing) * 52;
      const py = p.y + Math.sin(p.facing) * 52;
      if (!onLand(state.pond, px, py)) return { ok: false, reason: '面前不是陆地' };
      for (const s of solids()) {
        if (Math.hypot(px - s.x, py - s.y) < s.r + 24) return { ok: false, reason: '面前被挡住了' };
      }
    }
    return { ok: true, reason: '' };
  }

  function craft(id) {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe) return EVENT_DENIED;
    // 判定通过才扣料：以前是先扣料、失败再退，中间任何一步漏退就吞材料。
    if (!checkCraft(id).ok) return EVENT_DENIED;
    for (const [key, need] of Object.entries(recipe.cost)) {
      state.inv[key] -= need;
    }
    const p = state.player;
    if (id === 'cooked') {
      state.inv.cooked += 1;
      addFloater(p.x, p.y - 34, '+1 烤肉', '#f08a24');
      burst(p.x, p.y - 10, '#ff9a3c', 8, 80);
      return EVENT_CRAFT;
    }
    if (id === 'grilled') {
      // 烤鱼和烤肉走同一口火：鱼进火堆，出来就是能吃的烤鱼。
      state.inv.grilled += 1;
      addFloater(p.x, p.y - 34, '+1 烤鱼', '#7ab8c9');
      burst(p.x, p.y - 10, '#ff9a3c', 8, 80);
      return EVENT_CRAFT;
    }
    if (id === 'spear') {
      state.inv.spear = 1;
      addFloater(p.x, p.y - 34, '造好了木矛！', '#f2c94c');
      return EVENT_CRAFT;
    }
    if (id === 'torch') {
      state.inv.torch = 1;
      addFloater(p.x, p.y - 34, '造好了火把！', '#f2c94c');
      return EVENT_CRAFT;
    }
    // 篝火、木墙、陷阱和帐篷落在玩家面前的空地上（位置 checkCraft 已验过）。
    const px = p.x + Math.cos(p.facing) * 52;
    const py = p.y + Math.sin(p.facing) * 52;
    if (id === 'campfire') {
      state.campfires.push({ x: px, y: py, fuel: 150, flicker: random() * 10 });
      state.built += 1;
      state.score += SCORE.perBuild;
      addFloater(px, py - 30, '篝火点燃了！', '#ff9a3c');
      burst(px, py - 8, '#ff9a3c', 16, 120);
    } else if (id === 'trap') {
      // 陷阱埋下去就看不见全貌，只留三根木刺尖：狼踩上去才知道疼。
      state.traps.push({ x: px, y: py });
      state.built += 1;
      state.trapsBuilt += 1;
      state.score += SCORE.perBuild;
      addFloater(px, py - 30, '陷阱埋好了！', '#d9c08a');
      burst(px, py - 8, '#8a6a3c', 10, 100);
    } else if (id === 'tent') {
      state.tents.push({ x: px, y: py });
      state.built += 1;
      state.score += SCORE.perBuild;
      addFloater(px, py - 30, '帐篷搭好了！', '#f2c94c');
      burst(px, py - 8, '#c98f3d', 12, 110);
    } else {
      state.walls.push({ x: px, y: py });
      state.built += 1;
      state.score += SCORE.perBuild;
      addFloater(px, py - 30, '木墙立起来了！', '#d9c08a');
      burst(px, py - 8, '#8a6a3c', 10, 100);
    }
    return EVENT_CRAFT;
  }

  // ---- 吃东西：烤肉最补，其次蘑菇和生鱼，最后浆果 ----
  function eat() {
    if (state.inv.cooked > 0) {
      state.inv.cooked -= 1;
      state.hunger = Math.min(SURVIVAL.maxHunger, state.hunger + SURVIVAL.meatHunger);
      state.health = Math.min(SURVIVAL.maxHealth, state.health + SURVIVAL.meatHealth);
      addFloater(state.player.x, state.player.y - 34, '烤肉真香！', '#f08a24');
      return EVENT_EAT;
    }
    if (state.inv.grilled > 0) {
      state.inv.grilled -= 1;
      state.hunger = Math.min(SURVIVAL.maxHunger, state.hunger + SURVIVAL.grilledHunger);
      state.health = Math.min(SURVIVAL.maxHealth, state.health + SURVIVAL.grilledHealth);
      addFloater(state.player.x, state.player.y - 34, '烤鱼真香！', '#7ab8c9');
      return EVENT_EAT;
    }
    if (state.inv.mushroom > 0) {
      state.inv.mushroom -= 1;
      state.hunger = Math.min(SURVIVAL.maxHunger, state.hunger + SURVIVAL.mushroomHunger);
      state.health = Math.min(SURVIVAL.maxHealth, state.health + SURVIVAL.mushroomHealth);
      addFloater(state.player.x, state.player.y - 34, '蘑菇还挺顶饿', '#c9a0e8');
      return EVENT_EAT;
    }
    if (state.inv.fish > 0) {
      state.inv.fish -= 1;
      state.hunger = Math.min(SURVIVAL.maxHunger, state.hunger + SURVIVAL.fishHunger);
      state.health = Math.min(SURVIVAL.maxHealth, state.health + SURVIVAL.fishHealth);
      addFloater(state.player.x, state.player.y - 34, '生鱼有点腥', '#7ab8c9');
      return EVENT_EAT;
    }
    if (state.inv.herb > 0 && state.health < SURVIVAL.maxHealth) {
      // 草药不顶饿，专治掉血：满血时不吃，留着被咬了再吃。
      state.inv.herb -= 1;
      state.health = Math.min(SURVIVAL.maxHealth, state.health + SURVIVAL.herbHealth);
      addFloater(state.player.x, state.player.y - 34, '草药敷上了', '#7ac98a');
      return EVENT_EAT;
    }
    if (state.inv.berry > 0) {
      state.inv.berry -= 1;
      state.hunger = Math.min(SURVIVAL.maxHunger, state.hunger + SURVIVAL.berryHunger);
      state.health = Math.min(SURVIVAL.maxHealth, state.health + SURVIVAL.berryHealth);
      addFloater(state.player.x, state.player.y - 34, '+饥饿', '#c23b4e');
      return EVENT_EAT;
    }
    return EVENT_DENIED;
  }

  // ---- 夜光蘑菇：天黑才长出来，摘了能吃 ----
  // 每夜在岛上撒几朵，离玩家不太近（得走过去找），也不落进池塘。
  // 满地都是就不撒了：蘑菇太多，夜里就不用冒险了。
  function spawnMushrooms() {
    if (state.mushrooms.length >= MUSHROOM.maxCount) return;
    for (let i = 0; i < MUSHROOM.perNight; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = Math.sqrt(random()) * 0.9;
      const x = ISLAND.cx + Math.cos(angle) * ISLAND.rx * dist;
      const y = ISLAND.cy + Math.sin(angle) * ISLAND.ry * dist;
      if (!onLand(state.pond, x, y)) continue;
      if (Math.hypot(x - state.player.x, y - state.player.y) < 120) continue;
      state.mushrooms.push({ x, y, phase: random() * Math.PI * 2 });
    }
  }

  // ---- 钓鱼：站在池塘边下钩，等一会儿看运气 ----
  // 点到池塘边的距离（近似）：把点换算到池塘椭圆的归一化半径上，
  // 离 1 越近越贴岸；乘上池塘的平均半轴就是大概的步数。
  function pondShoreGap(x, y) {
    const pond = state.pond;
    const dx = (x - pond.x) / pond.rx;
    const dy = (y - pond.y) / pond.ry;
    const norm = Math.sqrt(dx * dx + dy * dy);
    return Math.abs(norm - 1) * ((pond.rx + pond.ry) / 2);
  }

  function nearPond(x, y) {
    return onLand(state.pond, x, y) && pondShoreGap(x, y) < FISHING.reach;
  }

  // 狼被陷阱扎死和被矛捅死是同一套收尾：掉肉、加分、飘字。
  // 陷阱那边也走这里，免得两处各写一份、改一处漏一处。
  function killWolf(wolf) {
    wolf.active = false;
    wolf.hp = 0;
    state.wolvesKilled += 1;
    state.score += SCORE.perWolf;
    state.inv.meat += wolf.meat;
    burst(wolf.x, wolf.y, '#8d9299', 14, 150);
    addFloater(wolf.x, wolf.y - 24, `+${wolf.meat} 生肉`, '#f08a24');
  }

  // ---- 野狼：夜里从岛边摸进来 ----
  function spawnWolves() {
    const count = wolvesTonight(state.day);
    let spawned = 0;
    // 每第三夜，头一只进来的狼是头狼：更大、更快、更耐打。
    let alphaPlaced = state.day % 3 !== 0;
    for (const wolf of state.wolves) {
      if (spawned >= count) break;
      if (wolf.active) continue;
      const angle = random() * Math.PI * 2;
      wolf.x = ISLAND.cx + Math.cos(angle) * ISLAND.rx * 0.94;
      wolf.y = ISLAND.cy + Math.sin(angle) * ISLAND.ry * 0.94;
      if (!onLand(state.pond, wolf.x, wolf.y)) continue;
      const isAlpha = !alphaPlaced;
      alphaPlaced = true;
      wolf.alpha = isAlpha;
      wolf.hp = isAlpha ? ALPHA.hp : WOLF.hp;
      wolf.speed = isAlpha ? WOLF.speed * ALPHA.speedMult : WOLF.speed;
      wolf.meat = isAlpha ? ALPHA.meat : WOLF.meat;
      wolf.active = true;
      wolf.biteTimer = 0;
      spawned += 1;
    }
  }

  function stepWolves(dt) {
    const p = state.player;
    const night = isNight();
    for (const wolf of state.wolves) {
      if (!wolf.active) continue;
      if (wolf.hitFlash > 0) wolf.hitFlash -= dt;
      if (wolf.biteTimer > 0) wolf.biteTimer -= dt;
      if (!night) {
        // 天亮了：狼夹着尾巴逃回岛边，到了就消失。
        const angle = Math.atan2(wolf.y - ISLAND.cy, wolf.x - ISLAND.cx);
        wolf.x += Math.cos(angle) * wolf.speed * 1.2 * dt;
        wolf.y += Math.sin(angle) * wolf.speed * 1.2 * dt;
        wolf.facing = Math.cos(angle) >= 0 ? 1 : -1;
        if (islandDistance(wolf.x, wolf.y) > 0.98) wolf.active = false;
        continue;
      }
      const dx = p.x - wolf.x;
      const dy = p.y - wolf.y;
      const dist = Math.hypot(dx, dy) || 1;
      // 篝火边是安全区：只认燃着的火，按狼到火的距离算——
      // 以前按狼到玩家的距离判，火灭了也照样吓狼，人离火很远狼还在火边打转。
      const fire = nearestCampfire(wolf.x, wolf.y, FIRE_PROTECT_RADIUS + 40, true);
      const fireDist = fire ? Math.hypot(wolf.x - fire.x, wolf.y - fire.y) : Infinity;
      let speed = wolf.speed;
      let tx = dx / dist;
      let ty = dy / dist;
      if (fire && fireDist < FIRE_PROTECT_RADIUS) {
        // 在保护圈里：沿切线绕火走，同时往外退，挤不进火光。
        const fx = (wolf.x - fire.x) / (fireDist || 1);
        const fy = (wolf.y - fire.y) / (fireDist || 1);
        tx = -fy * 0.8 + fx * 0.6;
        ty = fx * 0.8 + fy * 0.6;
        speed *= 0.7;
        // 人离火超过 200：狼不守火了，直接扑人。
        if (Math.hypot(p.x - fire.x, p.y - fire.y) > 200) { tx = dx / dist; ty = dy / dist; speed = wolf.speed; }
      }
      wolf.wobble += dt * 2;
      // 帐篷里的人狼咬不到：狼只敢在帐篷外围打转，人一出来它们就扑上来。
      const tent = state.tents.find((t) => Math.hypot(p.x - t.x, p.y - t.y) < TENT.radius);
      if (tent) {
        const tdx = tent.x - wolf.x;
        const tdy = tent.y - wolf.y;
        const td = Math.hypot(tdx, tdy) || 1;
        const ring = TENT.radius + 24;
        if (td > ring) {
          tx = tdx / td;
          ty = tdy / td;
          speed = wolf.speed;
        } else {
          tx = (-tdy / td) * 0.9;
          ty = (tdx / td) * 0.9;
          speed = WOLF.speed * 0.6;
        }
      }
      const wob = Math.sin(wolf.wobble) * 0.3;
      const nx = tx * Math.cos(wob) - ty * Math.sin(wob);
      const ny = tx * Math.sin(wob) + ty * Math.cos(wob);
      wolf.x += nx * speed * dt;
      wolf.y += ny * speed * dt;
      wolf.facing = nx >= 0 ? 1 : -1;
      // 狼也撞不过木墙和石头，也跳不进池塘。
      const pushed = pushOutOfPond(state.pond, wolf.x, wolf.y, 12);
      wolf.x = pushed.x;
      wolf.y = pushed.y;
      for (const s of solids()) {
        const sd = Math.hypot(wolf.x - s.x, wolf.y - s.y);
        if (sd < s.r + 12 && sd > 0) {
          wolf.x = s.x + ((wolf.x - s.x) / sd) * (s.r + 12);
          wolf.y = s.y + ((wolf.y - s.y) / sd) * (s.r + 12);
        }
      }
      // 陷阱：狼一脚踩上去就扎中，陷阱报废，狼当场毙命。
      for (let i = state.traps.length - 1; i >= 0; i -= 1) {
        const trap = state.traps[i];
        if (Math.hypot(wolf.x - trap.x, wolf.y - trap.y) > TRAP.triggerRadius) continue;
        state.traps.splice(i, 1);
        wolf.hp -= TRAP.damage;
        wolf.hitFlash = 0.25;
        burst(wolf.x, wolf.y, '#e5534b', 10, 130);
        addFloater(wolf.x, wolf.y - 24, `-${TRAP.damage}`, '#e5534b');
        killWolf(wolf);
        return EVENT_HURT | EVENT_WOLF_DIE | EVENT_TRAP;
      }
      // 咬击按撞墙、撞石头之后的位置重算：以前用移动前的距离判，
      // 狼明明被墙挡在外面，却隔着墙咬到了人。
      const biteDist = Math.hypot(p.x - wolf.x, p.y - wolf.y);
      if (biteDist < WOLF.biteRange && wolf.biteTimer <= 0 && p.invulnerable <= 0 && !tent) {
        wolf.biteTimer = WOLF.biteCooldown;
        state.health -= SURVIVAL.wolfBite;
        p.invulnerable = PLAYER.invulnerable;
        const angle = Math.atan2(p.y - wolf.y, p.x - wolf.x);
        p.x += Math.cos(angle) * 22;
        p.y += Math.sin(angle) * 22;
        burst(p.x, p.y, '#e5534b', 10, 140);
        addFloater(p.x, p.y - 34, `-${SURVIVAL.wolfBite}`, '#e5534b');
        return EVENT_HURT;
      }
    }
    return 0;
  }

  // ---- 主推进 ----
  // sprint 是第五个参数：疾跑时跑得快、饿得也快；截图摆场景不传，就是不跑。
  function step(dt, moveX, moveY, action, sprint = false) {
    let events = 0;
    state.elapsed += dt;
    const prevClock = state.clock;
    state.clock += dt;
    if (state.clock >= DAY_LENGTH) {
      state.clock -= DAY_LENGTH;
      state.day += 1;
      state.score += SCORE.perDay;
      state.nightSpawned = false;
      events |= EVENT_DAWN;
      addFloater(state.player.x, state.player.y - 40, `第 ${state.day} 天`, '#f2c94c');
    }
    if (prevClock < NIGHT_START && state.clock >= NIGHT_START && !state.nightSpawned) {
      state.nightSpawned = true;
      spawnWolves();
      spawnMushrooms();
      events |= EVENT_NIGHT;
    }

    // 天气：晴一阵、雨一阵。
    state.rainTimer -= dt;
    if (state.rainTimer <= 0) {
      if (state.rain > 0) {
        state.rain = 0;
        state.rainTimer = 30 + random() * 40;
      } else {
        state.rain = random() < 0.3 ? 0.5 + random() * 0.5 : 0;
        state.rainTimer = state.rain > 0 ? 18 + random() * 22 : 25 + random() * 35;
      }
    }

    // 饥饿与生命：躲在帐篷里回血翻倍，算是一种“睡个好觉”。
    // 疾跑也饿得快：赶路的代价直接算在饥饿里，不用另设体力条。
    const running = sprint && (moveX !== 0 || moveY !== 0);
    const drain = SURVIVAL.hungerDrain * (running ? SURVIVAL.sprintHungerMult : 1);
    state.hunger = Math.max(0, state.hunger - drain * dt);
    if (state.hunger <= 0) state.health -= SURVIVAL.starveDamage * dt;
    else if (state.hunger > SURVIVAL.regenHunger && state.health < SURVIVAL.maxHealth) {
      const inside = state.tents.some((t) => Math.hypot(state.player.x - t.x, state.player.y - t.y) < TENT.radius);
      const rate = inside ? SURVIVAL.regenRate * TENT.regenMult : SURVIVAL.regenRate;
      state.health = Math.min(SURVIVAL.maxHealth, state.health + rate * dt);
    }

    // 玩家移动：疾跑按住 Shift，速度乘 1.5，饥饿已经在上面多扣了。
    const p = state.player;
    const len = Math.hypot(moveX, moveY);
    p.moving = len > 0.1;
    if (p.moving) {
      const nx = moveX / (len || 1);
      const ny = moveY / (len || 1);
      p.facing = Math.atan2(ny, nx);
      const pace = PLAYER.speed * (sprint ? PLAYER.sprintMult : 1);
      p.x += nx * pace * dt;
      p.y += ny * pace * dt;
      p.walkPhase += dt * 11;
    }
    if (p.invulnerable > 0) p.invulnerable -= dt;
    if (p.swing > 0) p.swing -= dt;
    if (p.cooldown > 0) p.cooldown -= dt;
    // 岛边和石头树木会挡住玩家，池塘也走不进去。
    if (islandDistance(p.x, p.y) > 0.96) {
      const dx = (p.x - ISLAND.cx) / ISLAND.rx;
      const dy = (p.y - ISLAND.cy) / ISLAND.ry;
      const d = Math.hypot(dx, dy) || 1;
      p.x = ISLAND.cx + (dx / d) * ISLAND.rx * 0.96;
      p.y = ISLAND.cy + (dy / d) * ISLAND.ry * 0.96;
    }
    const pushed = pushOutOfPond(state.pond, p.x, p.y, PLAYER.radius);
    p.x = pushed.x;
    p.y = pushed.y;
    for (const s of solids()) {
      const sd = Math.hypot(p.x - s.x, p.y - s.y);
      if (sd < s.r + PLAYER.radius && sd > 0) {
        p.x = s.x + ((p.x - s.x) / sd) * (s.r + PLAYER.radius);
        p.y = s.y + ((p.y - s.y) / sd) * (s.r + PLAYER.radius);
      }
    }

    // 动作：点击互动、建造、吃东西（每步只做一种，互不干扰）。
    if (action) {
      if (action.interact) events |= interact();
      else if (action.craft) events |= craft(action.craft);
      else if (action.eat) events |= eat();
    }

    // 钓鱼：钩子在水里等鱼，离远了线就断了。
    if (state.fishing) {
      const hook = state.fishing;
      hook.wait -= dt;
      const drifted = Math.hypot(p.x - hook.x, p.y - hook.y) > FISHING.reach + 40;
      if (drifted) {
        state.fishing = null;
        addFloater(p.x, p.y - 30, '线断了……', '#7ab8c9');
      } else if (hook.wait <= 0) {
        state.fishing = null;
        if (random() < FISHING.catchChance) {
          state.inv.fish += 1;
          state.fishCaught += 1;
          state.gathered += 1;
          state.score += SCORE.perGather;
          addFloater(p.x, p.y - 30, '+1 生鱼', '#7ab8c9');
          burst(p.x, p.y - 10, '#7ab8c9', 8, 90);
          events |= EVENT_FISH;
        } else {
          addFloater(p.x, p.y - 30, '鱼跑了', '#b9bfae');
        }
      }
    }

    // 浆果慢慢长回来，篝火慢慢烧完。
    for (const bush of state.bushes) {
      if (bush.berries < BUSH.berries) {
        bush.regrow -= dt;
        if (bush.regrow <= 0) {
          bush.berries += 1;
          bush.regrow = BUSH.regrow;
        }
      }
    }
    for (const fire of state.campfires) {
      // 下雨燃料烧得更快：雨夜守火得多备木材，晴天则不用。
      fire.fuel -= dt * (state.rain > 0 ? RAIN_FUEL_MULT : 1);
      fire.flicker += dt;
      if (fire.fuel <= 0) {
        fire.fuel = 0;
        if (random() < dt * 0.5) burst(fire.x, fire.y - 8, '#8d9299', 1, 30);
      }
    }

    events |= stepWolves(dt);

    // 粒子和飘字只管自己消亡。
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const pt = state.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floaters.length - 1; i >= 0; i -= 1) {
      const f = state.floaters[i];
      f.life -= dt;
      f.y -= 26 * dt;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }

    if (state.health <= 0) {
      state.health = 0;
      events |= EVENT_OVER;
    }
    return events;
  }

  // ---- 给渲染器用的派生状态 ----
  function isNight() {
    return state.clock >= NIGHT_START;
  }

  function isDusk() {
    return state.clock >= DUSK_START && state.clock < NIGHT_START;
  }

  /** 0（午夜）到 1（正午）的环境亮度。 */
  function lightLevel() {
    if (isNight()) return 0.22;
    if (isDusk()) {
      const t = (state.clock - DUSK_START) / (NIGHT_START - DUSK_START);
      return 1 - t * 0.78;
    }
    if (state.clock < 15) return 0.55 + (state.clock / 15) * 0.45;
    return 1;
  }

  /** 时钟显示：一天对应早上 6 点到次日早上 6 点。 */
  function timeLabel() {
    const hours = 6 + (state.clock / DAY_LENGTH) * 24;
    const h = Math.floor(hours) % 24;
    const m = Math.floor((hours - Math.floor(hours)) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  /** 白天进度 0-1：给太阳月亮定位用。 */
  function sunPosition() {
    return state.clock / DAY_LENGTH;
  }

  reset();
  return {
    state, reset, step, craft, eat, checkCraft, resolveInteraction,
    isNight, isDusk, lightLevel, timeLabel, sunPosition,
    islandDistance, onLand: (x, y) => onLand(state.pond, x, y),
  };
}
