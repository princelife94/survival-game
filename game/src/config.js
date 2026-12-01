// 余烬岛：全部可调数值和配色都集中在这里。
// 场地是固定的 1280x720 逻辑区域，渲染器按窗口等比缩放，所以没有任何规则依赖屏幕尺寸。

export const FIELD = { width: 1280, height: 720 };

// 模拟的固定步长（秒）：无论显示器刷新率多少，每秒 60 次更新。
export const STEP = 1 / 60;

// 一昼夜 150 秒：白天 0-105 秒，黄昏 105-120 秒，夜晚 120-150 秒。
export const DAY_LENGTH = 150;
export const DUSK_START = 105;
export const NIGHT_START = 120;

export const PLAYER = {
  radius: 15,
  speed: 235,
  sprintMult: 1.5, // 按住 Shift 疾跑的速度倍数
  interactRange: 92, // 能砍伐/采集的最远距离
  interactCooldown: 0.35, // 每次挥动间隔（秒）
  attackRange: 78, // 木矛攻击距离
  invulnerable: 1.2, // 被咬后无敌时间（秒）
  pickupRadius: 30,
};

export const SURVIVAL = {
  maxHealth: 100,
  maxHunger: 100,
  hungerDrain: 0.45, // 每秒掉的饥饿值（约 220 秒吃空）
  sprintHungerMult: 2.2, // 疾跑时饥饿掉得更快：赶路要付出代价
  starveDamage: 2.2, // 饥饿为 0 时每秒掉的血
  regenRate: 1.6, // 饥饿高于 60 时每秒回血
  regenHunger: 60,
  berryHunger: 26, // 浆果回的饥饿
  berryHealth: 4,
  meatHunger: 62, // 烤肉回的饥饿
  meatHealth: 12,
  mushroomHunger: 20, // 夜光蘑菇回的饥饿
  mushroomHealth: 2,
  fishHunger: 15, // 生鱼回的饥饿
  fishHealth: 0,
  herbHealth: 15, // 草药回的血（不顶饿，专治被咬）
  grilledHunger: 40, // 烤鱼回的饥饿
  grilledHealth: 6,
  wolfBite: 9, // 狼咬一次掉的血
};

export const TREE = { hits: 3, wood: 2 };
export const ROCK = { hits: 3, stone: 2 };
export const BUSH = { berries: 3, regrow: 45 }; // 浆果 45 秒长回来
export const GRASS = { fiber: 1 };

// 配方：按键、名字、消耗、产物。做出来的东西立刻生效或进背包。
export const RECIPES = [
  { key: '1', id: 'campfire', name: '篝火', cost: { wood: 6, stone: 4 }, desc: '照亮黑夜，吓退野狼' },
  { key: '2', id: 'spear', name: '木矛', cost: { wood: 3, fiber: 1 }, desc: '点击攻击野狼' },
  { key: '3', id: 'wall', name: '木墙', cost: { wood: 5 }, desc: '挡住野狼的路' },
  { key: '4', id: 'torch', name: '火把', cost: { wood: 1, fiber: 1 }, desc: '夜里视野更大' },
  { key: '5', id: 'cooked', name: '烤肉', cost: { meat: 1 }, desc: '需靠近篝火，大补饥饿' },
  { key: '6', id: 'trap', name: '尖刺陷阱', cost: { wood: 8, fiber: 4 }, desc: '埋进土里，扎伤踩中的狼' },
  { key: '7', id: 'tent', name: '帐篷', cost: { wood: 20, fiber: 10 }, desc: '躲进去狼咬不到，回血更快' },
  { key: '8', id: 'grilled', name: '烤鱼', cost: { fish: 1 }, desc: '需靠近篝火，比生鱼顶饿' },
];

// 背包格子：图标、名字、键名。
export const SLOTS = [
  { id: 'wood', name: '木材' },
  { id: 'stone', name: '石头' },
  { id: 'berry', name: '浆果' },
  { id: 'mushroom', name: '蘑菇' },
  { id: 'herb', name: '草药' },
  { id: 'fiber', name: '纤维' },
  { id: 'meat', name: '生肉' },
  { id: 'fish', name: '生鱼' },
  { id: 'grilled', name: '烤鱼' },
  { id: 'cooked', name: '烤肉' },
  { id: 'spear', name: '木矛' },
  { id: 'torch', name: '火把' },
];

// 尖刺陷阱：狼踩上去扎一下就报废，一只狼最多吃一个陷阱的伤害。
// 陷阱伤害 25，比狼 3 点血高得多，踩中就是死——陷阱是夜里保命的硬货。
export const TRAP = {
  damage: 25,
  triggerRadius: 30,
  maxCount: 6,
};

// 帐篷：躲在里面的玩家狼咬不到，饥饿高于 60 时回血翻倍。
// 狼会在帐篷外围打转，人一出来它们就扑上来。
export const TENT = {
  radius: 70,
  regenMult: 2,
};

// 夜光蘑菇：只在夜里长出来，摘了能吃；鱼：池塘边钓上来，生吃顶饿。
export const MUSHROOM = {
  perNight: 4,
  maxCount: 12,
  glowRadius: 60,
};

// 头狼：每第三夜混进狼群一只，又大又快又耐打，杀了多掉肉。
// 平时狼 3 点血，头狼 6 点；矛捅三下才死，陷阱一下还是扎得死。
export const ALPHA = {
  hp: 6,
  speedMult: 1.25,
  meat: 4,
  scale: 1.3,
};

// 草药：长在树脚下的绿叶，摘了直接吃，专治被狼咬掉的血。
export const HERB = {
  count: 6,
  minDist: 40,
};

export const FISHING = {
  waitSeconds: 2.5,
  catchChance: 0.7,
  reach: 70, // 离池塘边多远能下钩
};

export const WOLF = {
  hp: 3,
  speed: 165,
  stalkDistance: 250, // 有篝火时狼只敢在这个距离外徘徊
  biteCooldown: 1.0,
  biteRange: 34,
  meat: 2,
  maxPack: 4,
};

// 篝火的保护圈：只有燃着的火才算数，狼在圈外绕行，圈内是安全区。
// 渲染器画的光圈、狼的徘徊和烹饪的判定都用同一个半径，别各写一个数。
export const FIRE_PROTECT_RADIUS = 250;

// 下雨时篝火燃料烧得更快：雨天守火要多备木材，晴天则不用。
export const RAIN_FUEL_MULT = 1.5;

// 活狼进入这个距离就提前在 HUD 里报警，不必等它走到脸上。
export const WOLF_ALERT_RANGE = 340;

// 每过一天多一只狼（上限 4 只），夜里在岛边缘出现。
export function wolvesTonight(day) {
  return Math.min(WOLF.maxPack, 1 + day);
}

export const SCORE = {
  perDay: 100,
  perGather: 2,
  perWolf: 25,
  perBuild: 15,
};

export const PALETTE = {
  backdrop: '#0d1526',
  waterDeep: '#16324a',
  water: '#1d4a66',
  waterLight: '#2a6a8a',
  sand: '#d9c08a',
  sandDark: '#c4a96f',
  grass: '#5d8a46',
  grassLight: '#6fa055',
  grassDark: '#4c7a3a',
  grassDry: '#8a9a4b',
  pine: '#2e6b34',
  pineDark: '#245628',
  oak: '#4e8a3c',
  oakLight: '#6fae4e',
  trunk: '#6b4a2e',
  rock: '#8d9299',
  rockDark: '#6e737a',
  rockLight: '#a9adb3',
  berry: '#c23b4e',
  mushroom: '#c9a0e8', // 夜光蘑菇的紫色菌盖
  mushroomGlow: '#e8c9f2',
  herb: '#7ac98a', // 草药的绿叶
  fish: '#7ab8c9', // 生鱼的青色
  fire: '#ff9a3c',
  fireHot: '#ffd23c',
  ember: '#ff5a2a',
  wolf: '#4a4f5e',
  wolfDark: '#333743',
  playerSkin: '#e8b98a',
  playerShirt: '#3f7a5a',
  playerHat: '#c98f3d',
  panel: 'rgba(16, 22, 34, 0.88)',
  panelEdge: 'rgba(255, 255, 255, 0.14)',
  text: '#f2efe4',
  muted: '#b9bfae',
  gold: '#f2c94c',
  heart: '#e5534b',
  hunger: '#f08a24',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** 最好成绩存在本浏览器（只记天数）。 */
export const BEST_KEY = 'ember-isle.best-days';
