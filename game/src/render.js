// 只管画画：世界的状态和当前界面进来，像素出去。
// 1280x720 的逻辑场地按窗口等比缩放、居中，边上填底色。
// 昼夜靠一层“黑暗”实现：整场盖上深蓝，再在玩家、篝火、火把处挖出光洞。
import { ALPHA, DAY_LENGTH, FIELD, FIRE_PROTECT_RADIUS, FONT, PALETTE, RECIPES, SLOTS, WOLF, WOLF_ALERT_RANGE } from './config.js';
import { ISLAND, islandDistance } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL_W = 640;
const SLOT = 56;
const SLOT_GAP = 8;

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  // 黑暗层：固定 1280x720 的离屏画布，每帧重画再贴上去。
  const darkCanvas = document.createElement('canvas');
  darkCanvas.width = FIELD.width;
  darkCanvas.height = FIELD.height;
  const dark = darkCanvas.getContext('2d');
  const fonts = new Map();
  const clouds = [
    { x: 120, y: 90, s: 1.1, speed: 6 }, { x: 520, y: 170, s: 0.8, speed: 9 },
    { x: 900, y: 70, s: 1.3, speed: 5 }, { x: 1080, y: 220, s: 0.7, speed: 11 },
    { x: 300, y: 300, s: 0.9, speed: 7 },
  ];

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `600 ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = baseline ?? 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function ellipse(x, y, rx, ry) {
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
  }

  // ---------- 地形 ----------
  function drawWater(now) {
    context.fillStyle = PALETTE.waterDeep;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // 水面波光：几圈随时间扩开的浅色弧线。
    context.strokeStyle = PALETTE.waterLight;
    context.lineWidth = 2;
    for (let i = 0; i < 5; i += 1) {
      const t = ((now * 0.12 + i / 5) % 1);
      const rx = ISLAND.rx + 14 + t * 46;
      const ry = ISLAND.ry + 8 + t * 26;
      context.globalAlpha = 0.35 * (1 - t);
      context.beginPath();
      context.ellipse(ISLAND.cx, ISLAND.cy, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawLand(state, now) {
    // 沙滩环
    context.fillStyle = PALETTE.sand;
    ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx, ISLAND.ry);
    // 草地
    context.fillStyle = PALETTE.grass;
    ellipse(ISLAND.cx, ISLAND.cy, ISLAND.rx * 0.86, ISLAND.ry * 0.86);
    // 草地色块
    for (const patch of state.patches) {
      context.fillStyle = patch.tone === 0 ? PALETTE.grassLight : patch.tone === 1 ? PALETTE.grassDark : PALETTE.grassDry;
      context.globalAlpha = 0.5;
      ellipse(patch.x, patch.y, patch.r, patch.r * 0.55);
    }
    context.globalAlpha = 1;
    // 云影子落在地上：实体之前画，云体只留在天上。
    // 以前云和影子一起在实体之后画，影子会盖住树和人。
    for (const cloud of clouds) {
      const x = ((cloud.x + now * cloud.speed) % (FIELD.width + 320)) - 160;
      context.fillStyle = 'rgba(0,0,0,0.07)';
      ellipse(x + 26, cloud.y + 90, 80 * cloud.s, 22 * cloud.s);
    }
    // 池塘
    context.fillStyle = PALETTE.water;
    ellipse(state.pond.x, state.pond.y, state.pond.rx, state.pond.ry);
    context.fillStyle = PALETTE.waterLight;
    context.globalAlpha = 0.5;
    ellipse(state.pond.x - 20, state.pond.y - 10, state.pond.rx * 0.6, state.pond.ry * 0.55);
    context.globalAlpha = 1;
    // 花
    for (const flower of state.flowers) {
      context.fillStyle = flower.color;
      ellipse(flower.x, flower.y, 3, 3);
      context.fillStyle = PALETTE.grassDark;
      ellipse(flower.x + 4, flower.y + 2, 1.5, 3);
    }
  }

  // ---------- 资源与建筑 ----------
  function drawTree(tree, now) {
    const sway = Math.sin(now * 1.1 + tree.sway) * 0.03;
    context.fillStyle = 'rgba(0,0,0,0.25)';
    ellipse(tree.x + 7, tree.y + 12, 20, 8);
    context.save();
    context.translate(tree.x, tree.y);
    context.rotate(sway);
    context.fillStyle = PALETTE.trunk;
    context.fillRect(-4, -2, 8, 16);
    if (tree.kind === 'pine') {
      context.fillStyle = PALETTE.pineDark;
      context.beginPath();
      context.moveTo(-22, 2); context.lineTo(0, -46); context.lineTo(22, 2); context.closePath(); context.fill();
      context.fillStyle = PALETTE.pine;
      context.beginPath();
      context.moveTo(-17, -12); context.lineTo(0, -52); context.lineTo(17, -12); context.closePath(); context.fill();
    } else {
      context.fillStyle = PALETTE.oak;
      ellipse(-12, -16, 15, 13);
      ellipse(12, -16, 15, 13);
      ellipse(0, -26, 17, 14);
      context.fillStyle = PALETTE.oakLight;
      ellipse(-6, -24, 9, 7);
      ellipse(8, -18, 8, 6);
    }
    context.restore();
    // 被砍的进度：树干旁画小刻度。
    if (tree.hp < tree.maxHp) {
      context.fillStyle = 'rgba(0,0,0,0.45)';
      context.fillRect(tree.x - 14, tree.y - 56, 28, 5);
      context.fillStyle = PALETTE.fireHot;
      context.fillRect(tree.x - 14, tree.y - 56, 28 * (tree.hp / tree.maxHp), 5);
    }
  }

  function drawRock(rock) {
    context.fillStyle = 'rgba(0,0,0,0.25)';
    ellipse(rock.x + 4, rock.y + rock.r * 0.5, rock.r * 0.9, rock.r * 0.35);
    context.fillStyle = PALETTE.rockDark;
    context.beginPath();
    context.moveTo(rock.x - rock.r, rock.y + rock.r * 0.4);
    context.lineTo(rock.x - rock.r * 0.5, rock.y - rock.r * 0.8);
    context.lineTo(rock.x + rock.r * 0.6, rock.y - rock.r * 0.6);
    context.lineTo(rock.x + rock.r, rock.y + rock.r * 0.4);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.rockLight;
    context.beginPath();
    context.moveTo(rock.x - rock.r * 0.5, rock.y - rock.r * 0.8);
    context.lineTo(rock.x + rock.r * 0.1, rock.y - rock.r * 0.7);
    context.lineTo(rock.x - rock.r * 0.1, rock.y - rock.r * 0.1);
    context.closePath();
    context.fill();
    if (rock.hp < rock.maxHp) {
      context.fillStyle = 'rgba(0,0,0,0.45)';
      context.fillRect(rock.x - 14, rock.y - rock.r - 12, 28, 5);
      context.fillStyle = PALETTE.fireHot;
      context.fillRect(rock.x - 14, rock.y - rock.r - 12, 28 * (rock.hp / rock.maxHp), 5);
    }
  }

  function drawBush(bush) {
    context.fillStyle = 'rgba(0,0,0,0.2)';
    ellipse(bush.x + 3, bush.y + 8, 16, 6);
    context.fillStyle = PALETTE.grassDark;
    ellipse(bush.x - 8, bush.y, 12, 10);
    ellipse(bush.x + 8, bush.y, 12, 10);
    ellipse(bush.x, bush.y - 6, 13, 11);
    for (let i = 0; i < bush.berries; i += 1) {
      const angle = (i / 3) * Math.PI * 2 - 0.6;
      context.fillStyle = PALETTE.berry;
      ellipse(bush.x + Math.cos(angle) * 9, bush.y - 4 + Math.sin(angle) * 6, 3.5, 3.5);
    }
  }

  function drawGrassTuft(g) {
    context.strokeStyle = PALETTE.grassDry;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(g.x - 6, g.y + 4); context.lineTo(g.x - 8, g.y - 8);
    context.moveTo(g.x, g.y + 4); context.lineTo(g.x, g.y - 10);
    context.moveTo(g.x + 6, g.y + 4); context.lineTo(g.x + 8, g.y - 8);
    context.stroke();
  }

  function drawCampfire(fire, now) {
    context.fillStyle = 'rgba(0,0,0,0.25)';
    ellipse(fire.x + 3, fire.y + 8, 20, 7);
    // 石头圈
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      context.fillStyle = PALETTE.rock;
      ellipse(fire.x + Math.cos(a) * 17, fire.y + Math.sin(a) * 12, 5, 4);
    }
    // 木柴
    context.strokeStyle = PALETTE.trunk;
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(fire.x - 10, fire.y + 4); context.lineTo(fire.x + 10, fire.y - 4);
    context.moveTo(fire.x - 10, fire.y - 4); context.lineTo(fire.x + 10, fire.y + 4);
    context.stroke();
    if (fire.fuel > 0) {
      // 火光晕（加色混合，夜里最明显）
      const flick = 1 + Math.sin(fire.flicker * 7) * 0.12 + Math.sin(fire.flicker * 13) * 0.08;
      const glow = context.createRadialGradient(fire.x, fire.y - 6, 4, fire.x, fire.y - 6, 90 * flick);
      glow.addColorStop(0, 'rgba(255, 170, 60, 0.55)');
      glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
      context.save();
      context.globalCompositeOperation = 'lighter';
      context.fillStyle = glow;
      ellipse(fire.x, fire.y - 6, 90 * flick, 90 * flick);
      context.restore();
      // 火焰：两层泪滴
      context.fillStyle = PALETTE.ember;
      context.beginPath();
      context.moveTo(fire.x - 9, fire.y);
      context.quadraticCurveTo(fire.x - 10, fire.y - 22 * flick, fire.x, fire.y - 30 * flick);
      context.quadraticCurveTo(fire.x + 10, fire.y - 22 * flick, fire.x + 9, fire.y);
      context.closePath();
      context.fill();
      context.fillStyle = PALETTE.fireHot;
      context.beginPath();
      context.moveTo(fire.x - 5, fire.y);
      context.quadraticCurveTo(fire.x - 5, fire.y - 13 * flick, fire.x, fire.y - 19 * flick);
      context.quadraticCurveTo(fire.x + 5, fire.y - 13 * flick, fire.x + 5, fire.y);
      context.closePath();
      context.fill();
      // 燃料条（靠近时才显示）
      if (fire.fuel < 150) {
        context.fillStyle = 'rgba(0,0,0,0.5)';
        context.fillRect(fire.x - 16, fire.y - 40, 32, 5);
        context.fillStyle = PALETTE.fire;
        context.fillRect(fire.x - 16, fire.y - 40, 32 * (fire.fuel / 150), 5);
      }
    } else {
      context.fillStyle = '#5a5148';
      ellipse(fire.x, fire.y - 2, 8, 4);
    }
  }

  function drawWall(wall) {
    context.fillStyle = 'rgba(0,0,0,0.25)';
    ellipse(wall.x + 3, wall.y + 10, 18, 6);
    context.fillStyle = '#8a6a3c';
    context.fillRect(wall.x - 16, wall.y - 14, 32, 22);
    context.fillStyle = '#a8824e';
    context.fillRect(wall.x - 16, wall.y - 14, 32, 5);
    context.strokeStyle = '#6b4a2e';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(wall.x - 5, wall.y - 14); context.lineTo(wall.x - 5, wall.y + 8);
    context.moveTo(wall.x + 6, wall.y - 14); context.lineTo(wall.x + 6, wall.y + 8);
    context.stroke();
  }

  function drawTrap(trap) {
    // 埋好的陷阱：地上一个小土坑，三根削尖的木刺朝上，夜里也看得见尖。
    context.fillStyle = 'rgba(20, 14, 8, 0.55)';
    ellipse(trap.x, trap.y + 3, 16, 7);
    context.fillStyle = '#8a6a3c';
    for (let i = -1; i <= 1; i += 1) {
      context.beginPath();
      context.moveTo(trap.x + i * 9 - 4, trap.y + 6);
      context.lineTo(trap.x + i * 9, trap.y - 13);
      context.lineTo(trap.x + i * 9 + 4, trap.y + 6);
      context.closePath();
      context.fill();
    }
    context.fillStyle = '#d9c08a';
    context.beginPath();
    context.moveTo(trap.x - 4, trap.y - 6);
    context.lineTo(trap.x, trap.y - 13);
    context.lineTo(trap.x + 4, trap.y - 6);
    context.closePath();
    context.fill();
  }

  function drawTent(tent) {
    // 帐篷：两根杆子一张帆布，门口一个黑三角——躲进去狼就咬不到了。
    context.fillStyle = 'rgba(0,0,0,0.25)';
    ellipse(tent.x + 3, tent.y + 12, 26, 7);
    context.strokeStyle = '#6b4a2e';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(tent.x - 26, tent.y + 12);
    context.lineTo(tent.x, tent.y - 26);
    context.lineTo(tent.x + 26, tent.y + 12);
    context.stroke();
    context.fillStyle = '#c98f3d';
    context.beginPath();
    context.moveTo(tent.x - 26, tent.y + 12);
    context.lineTo(tent.x, tent.y - 26);
    context.lineTo(tent.x + 26, tent.y + 12);
    context.closePath();
    context.fill();
    context.fillStyle = '#3a2a18';
    context.beginPath();
    context.moveTo(tent.x - 9, tent.y + 12);
    context.lineTo(tent.x, tent.y - 8);
    context.lineTo(tent.x + 9, tent.y + 12);
    context.closePath();
    context.fill();
  }

  function drawMushroom(m, now) {
    // 夜光蘑菇：紫菌盖一明一暗地发光，夜里远远就能看见，值得冒险去摘。
    const pulse = 0.5 + 0.5 * Math.sin(now * 2 + m.phase);
    context.globalAlpha = 0.22 + 0.3 * pulse;
    context.fillStyle = PALETTE.mushroomGlow;
    ellipse(m.x, m.y, 18, 12);
    context.globalAlpha = 1;
    context.fillStyle = '#f2efe4';
    context.fillRect(m.x - 2, m.y - 2, 4, 8);
    context.fillStyle = PALETTE.mushroom;
    context.beginPath();
    context.arc(m.x, m.y - 2, 9, Math.PI, 0);
    context.fill();
    context.fillStyle = '#f2efe4';
    ellipse(m.x - 3, m.y - 5, 1.5, 1.5);
    ellipse(m.x + 4, m.y - 6, 1.5, 1.5);
  }

  function drawHerb(herb) {
    // 草药：三片绿叶贴着地，被狼咬了就靠它回血，路过别错过。
    context.fillStyle = PALETTE.herb;
    for (const [dx, dy, len] of [[-7, 4, 9], [0, -2, 11], [7, 4, 9]]) {
      context.beginPath();
      context.moveTo(herb.x + dx, herb.y + dy);
      context.lineTo(herb.x + dx - 3, herb.y + dy - len);
      context.lineTo(herb.x + dx + 3, herb.y + dy - len);
      context.closePath();
      context.fill();
    }
    context.fillStyle = '#f2efe4';
    ellipse(herb.x, herb.y - 4, 1.5, 1.5);
  }

  // ---------- 生物 ----------
  // 狼的眼睛锚点：头和眼睛只在这里算一次，夜里辉光也用它——
  // 以前 drawWolf 和 drawNight 各画一对眼，第二对落在躯干上，夜里一张狼有两张脸。
  function wolfEyeAnchor(wolf) {
    const dir = wolf.facing >= 0 ? 1 : -1;
    // 头狼个头大一圈，眼睛也往前挪一点，不然辉光落在脑门后面。
    const reach = wolf.alpha ? 22 * ALPHA.scale : 22;
    return { x: wolf.x + dir * reach, y: wolf.y - 7 };
  }

  function drawWolf(wolf, now) {
    const bob = Math.sin(now * 9 + wolf.wobble) * 2;
    const dir = wolf.facing >= 0 ? 1 : -1;
    const grow = wolf.alpha ? ALPHA.scale : 1;
    context.fillStyle = 'rgba(0,0,0,0.3)';
    ellipse(wolf.x + 4, wolf.y + 10, 18 * grow, 6 * grow);
    context.save();
    context.translate(wolf.x, wolf.y + bob);
    context.scale(1.25 * dir * grow, 1.25 * grow);
    context.fillStyle = wolf.hitFlash > 0 ? '#d8dce6' : PALETTE.wolf;
    // 身体、头、耳朵、尾巴：全部按朝右画，朝左时整个翻转。
    ellipse(0, 0, 20, 11);
    ellipse(16, -4, 10, 8);
    context.beginPath();
    context.moveTo(10, -10); context.lineTo(13, -18); context.lineTo(16, -10);
    context.closePath();
    context.fill();
    context.beginPath();
    context.moveTo(18, -10); context.lineTo(21, -18); context.lineTo(24, -10);
    context.closePath();
    context.fill();
    // 背线冷色边光：夜里也能看出狼的轮廓。
    context.strokeStyle = 'rgba(180, 200, 220, 0.35)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-18, -6);
    context.quadraticCurveTo(0, -14, 18, -8);
    context.stroke();
    context.strokeStyle = PALETTE.wolfDark;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(-18, 0); context.quadraticCurveTo(-28, -4, -24, -12);
    context.stroke();
    // 眼睛：一对，画在头上（和 wolfEyeAnchor 是同一个位置）。
    context.fillStyle = '#ff5a3c';
    ellipse(19, -6, 2.2, 2.2);
    ellipse(23, -5, 2.2, 2.2);
    // 血条
    if (wolf.hp < WOLF.hp) {
      context.fillStyle = 'rgba(0,0,0,0.5)';
      context.fillRect(-14, -26, 28, 4);
      context.fillStyle = PALETTE.heart;
      context.fillRect(-14, -26, 28 * (wolf.hp / WOLF.hp), 4);
    }
    context.restore();
  }

  function drawPlayer(p, inv, now) {
    const bob = p.moving ? Math.sin(p.walkPhase) * 2 : Math.sin(now * 2) * 0.8;
    const blink = p.invulnerable > 0 && Math.floor(p.invulnerable * 10) % 2 === 0;
    context.fillStyle = 'rgba(0,0,0,0.3)';
    ellipse(p.x + 3, p.y + 12, 14, 5);
    // 脚下的淡金圈：缩略图里也能一眼找到主角。
    context.strokeStyle = 'rgba(242, 201, 76, 0.55)';
    context.lineWidth = 2;
    context.beginPath();
    context.ellipse(p.x, p.y + 12, 19, 7, 0, 0, Math.PI * 2);
    context.stroke();
    // 受伤无敌时半透明闪烁，不再整个人消失：以前 blink 直接 return，
    // 截图正好撞上闪烁帧，画面里就只剩一块影子。
    // 透明度要在 save 之后设，restore 才能把它带回 1。
    context.save();
    if (blink) context.globalAlpha = 0.45;
    context.translate(p.x, p.y + bob * 0.4);
    context.scale(1.4, 1.4);
    // 身体：描一圈深色边，草绿上衣加暖色肩带，缩略图也分得清谁是主角。
    context.fillStyle = PALETTE.playerShirt;
    ellipse(0, 2, 13, 11);
    context.strokeStyle = 'rgba(20, 30, 20, 0.6)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.ellipse(0, 2, 13, 11, 0, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = '#c98f3d';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(-8, -4);
    context.lineTo(8, 8);
    context.stroke();
    // 头和帽子
    context.fillStyle = PALETTE.playerSkin;
    ellipse(0, -8, 9, 8);
    context.strokeStyle = 'rgba(20, 30, 20, 0.6)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.ellipse(0, -8, 9, 8, 0, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.playerHat;
    ellipse(0, -12, 10, 4);
    context.fillRect(-4, -22, 8, 10);
    // 眼睛朝向
    const ex = Math.cos(p.facing) * 3;
    const ey = Math.sin(p.facing) * 2;
    context.fillStyle = '#222';
    ellipse(-3 + ex, -9 + ey, 1.6, 1.6);
    ellipse(3 + ex, -9 + ey, 1.6, 1.6);
    // 木矛：斜挎在身后，挥动时向前刺
    if (inv.spear > 0) {
      const swing = p.swing > 0 ? (0.22 - p.swing) / 0.22 : 0;
      const angle = p.facing + (swing > 0 ? -0.9 + swing * 1.8 : 0.5);
      context.save();
      context.rotate(angle);
      context.strokeStyle = '#8a6a3c';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(-6, 6);
      context.lineTo(26, -14);
      context.stroke();
      context.fillStyle = '#cfd3d8';
      context.beginPath();
      context.moveTo(26, -14); context.lineTo(34, -18); context.lineTo(30, -10);
      context.closePath();
      context.fill();
      context.restore();
    }
    // 火把：夜里手里一点火光
    if (inv.torch > 0) {
      const fx = Math.cos(p.facing + 0.9) * 16;
      const fy = Math.sin(p.facing + 0.9) * 16;
      context.strokeStyle = '#6b4a2e';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(0, 0); context.lineTo(fx, fy);
      context.stroke();
      const fl = 1 + Math.sin(now * 9) * 0.15;
      context.fillStyle = PALETTE.fire;
      ellipse(fx, fy - 4, 4 * fl, 6 * fl);
      context.fillStyle = PALETTE.fireHot;
      ellipse(fx, fy - 3, 2.2 * fl, 3.5 * fl);
    }
    context.restore();
  }

  // ---------- 天气 ----------
  function drawClouds(now, light) {
    for (const cloud of clouds) {
      const x = ((cloud.x + now * cloud.speed) % (FIELD.width + 320)) - 160;
      const alpha = light > 0.6 ? 0.5 : 0.18;
      context.fillStyle = `rgba(255,255,255,${alpha})`;
      ellipse(x, cloud.y, 70 * cloud.s, 20 * cloud.s);
      ellipse(x - 40 * cloud.s, cloud.y + 6, 44 * cloud.s, 15 * cloud.s);
      ellipse(x + 44 * cloud.s, cloud.y + 6, 48 * cloud.s, 16 * cloud.s);
    }
  }

  function drawRain(state, now) {
    if (state.rain <= 0) return;
    context.strokeStyle = `rgba(180, 200, 220, ${0.35 * state.rain})`;
    context.lineWidth = 1.5;
    context.beginPath();
    for (let i = 0; i < 90; i += 1) {
      const x = (i * 137 + now * 40) % FIELD.width;
      const y = (i * 211 + now * 640) % FIELD.height;
      context.moveTo(x, y);
      context.lineTo(x - 6, y + 16);
    }
    context.stroke();
    // 雨点落在池塘上：几圈随雨强变化的涟漪，晴雨一眼可分。
    for (let i = 0; i < 5; i += 1) {
      const t = (now * 0.5 + i / 5) % 1;
      context.strokeStyle = `rgba(200, 220, 240, ${0.3 * state.rain * (1 - t)})`;
      context.beginPath();
      context.ellipse(state.pond.x, state.pond.y, 10 + t * 40, 6 + t * 22, 0, 0, Math.PI * 2);
      context.stroke();
    }
  }

  // ---------- 昼夜 ----------
  function drawNight(state, now) {
    const light = state.light;
    // 黄昏暖色
    if (state.dusk) {
      context.fillStyle = 'rgba(255, 120, 40, 0.10)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    if (light >= 0.97 && state.rain <= 0) return;
    // 黑暗层：盖上深蓝，再挖光洞
    const darkness = Math.max(0, (1 - light) * 0.82);
    dark.setTransform(1, 0, 0, 1, 0, 0);
    dark.clearRect(0, 0, FIELD.width, FIELD.height);
    dark.fillStyle = `rgba(7, 11, 26, ${darkness})`;
    dark.fillRect(0, 0, FIELD.width, FIELD.height);
    dark.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => {
      const g = dark.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      dark.fillStyle = g;
      dark.beginPath();
      dark.arc(x, y, r, 0, Math.PI * 2);
      dark.fill();
    };
    const p = state.player;
    hole(p.x, p.y, state.inv.torch > 0 ? 190 : 130);
    for (const fire of state.campfires) {
      // 光洞就是保护圈：洞多大，狼就被挡在多远，和 world.js 用同一个半径。
      if (fire.fuel > 0) hole(fire.x, fire.y - 6, FIRE_PROTECT_RADIUS);
    }
    dark.globalCompositeOperation = 'source-over';
    context.drawImage(darkCanvas, 0, 0);
    // 夜里星星和萤火虫
    if (light < 0.5) {
      for (const star of state.stars) {
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(now * 1.5 + star.phase));
        context.fillStyle = `rgba(255,255,255,${tw * (0.5 - light) * 1.4})`;
        ellipse(star.x, star.y, star.r, star.r);
      }
      // 野狼的眼睛穿透黑暗：黑夜里也能一眼看到威胁在哪。
      // 辉光只补在同一对眼位上，不另画一对（见 wolfEyeAnchor）。
      for (const wolf of state.wolves) {
        if (!wolf.active) continue;
        const eye = wolfEyeAnchor(wolf);
        const glow = context.createRadialGradient(eye.x, eye.y, 1, eye.x, eye.y, 16);
        glow.addColorStop(0, 'rgba(255, 90, 60, 0.85)');
        glow.addColorStop(1, 'rgba(255, 90, 60, 0)');
        context.fillStyle = glow;
        ellipse(eye.x, eye.y, 16, 16);
        context.fillStyle = '#ff6a4a';
        ellipse(eye.x - 3, eye.y, 2.4, 2.4);
        ellipse(eye.x + 3, eye.y, 2.4, 2.4);
      }
    }
  }

  // ---------- HUD ----------
  function drawHeart(x, y, size, color) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x, y + size * 0.35);
    context.bezierCurveTo(x - size, y - size * 0.5, x - size * 0.4, y - size, x, y - size * 0.35);
    context.bezierCurveTo(x + size * 0.4, y - size, x + size, y - size * 0.5, x, y + size * 0.35);
    context.closePath();
    context.fill();
  }

  function drawBar(x, y, w, h, ratio, color, label) {
    roundRect(x, y, w, h, h / 2);
    context.fillStyle = 'rgba(0,0,0,0.55)';
    context.fill();
    if (ratio > 0) {
      roundRect(x + 2, y + 2, (w - 4) * ratio, h - 4, (h - 4) / 2);
      context.fillStyle = color;
      context.fill();
    }
    text(label, x + w + 8, y + h / 2 + 5, 15, PALETTE.text, 'left', 'middle');
  }

  function drawHud(state, ui, now, screen) {
    const s = state;
    // 左上：生命、饥饿、时间
    roundRect(16, 14, 268, 96, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    drawHeart(40, 38, 11, PALETTE.heart);
    drawBar(58, 26, 150, 15, s.health / 100, PALETTE.heart, `${Math.ceil(s.health)}`);
    // 饥饿图标：一个小浆果
    context.fillStyle = PALETTE.berry;
    ellipse(40, 66, 8, 8);
    context.fillStyle = PALETTE.grassDark;
    ellipse(40, 56, 3, 4);
    drawBar(58, 58, 150, 15, s.hunger / 100, PALETTE.hunger, `${Math.ceil(s.hunger)}`);
    const sunMoon = s.night ? '月' : s.dusk ? '暮' : '日';
    const weather = s.rain > 0 ? '雨' : '晴';
    text(`${sunMoon} 第 ${s.day} 天 · ${s.timeLabel} · ${weather}`, 28, 100, 16, PALETTE.muted, 'left', 'middle');
    // 右上：分数与目标
    roundRect(FIELD.width - 216, 14, 200, 96, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.stroke();
    text(`分数 ${s.score}`, FIELD.width - 200, 44, 22, PALETTE.gold, 'left', 'middle');
    text(`最佳 ${ui.best} 天`, FIELD.width - 200, 72, 15, PALETTE.muted, 'left', 'middle');
    text(s.night ? '夜里守住篝火！' : '白天采集，夜里点火', FIELD.width - 200, 98, 14, s.night ? '#ff9a7a' : PALETTE.muted, 'left', 'middle');
    // 底部背包：名字写进格子里面，不再伸到画布外面——
    // 以前名字从 714 往下画，720 高的画布只剩 6 像素，底边被裁掉一半。
    const totalW = SLOTS.length * SLOT + (SLOTS.length - 1) * SLOT_GAP;
    const startX = (FIELD.width - totalW) / 2;
    const barY = FIELD.height - 78;
    roundRect(startX - 12, barY - 10, totalW + 24, SLOT + 20, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.stroke();
    SLOTS.forEach((slot, i) => {
      const x = startX + i * (SLOT + SLOT_GAP);
      const count = s.inv[slot.id] ?? 0;
      roundRect(x, barY, SLOT, SLOT, 9);
      context.fillStyle = count > 0 ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)';
      context.fill();
      // 有货的格子用篝火色细边，空的只剩淡影：缩略图也能分清“采到了”和“还没采”。
      context.strokeStyle = count > 0 ? 'rgba(255,154,60,0.7)' : 'rgba(255,255,255,0.08)';
      context.stroke();
      if (count === 0) context.globalAlpha = 0.3;
      drawSlotIcon(slot.id, x + SLOT / 2, barY + 22);
      context.globalAlpha = 1;
      if (count > 0) {
        text(String(count), x + SLOT - 6, barY + 16, 15, PALETTE.text, 'right', 'top');
      }
      text(slot.name, x + SLOT / 2, barY + SLOT - 5, 10, count > 0 ? PALETTE.text : PALETTE.muted, 'center', 'bottom');
    });
    // 操作提示（左上状态板下面，不挡背包）
    text('WASD/方向键移动 · 点击采集/攻击 · E 吃东西 · C 合成（1-8） · H 指南 · P 暂停 · M 静音', 16, 126, 13, 'rgba(242,239,228,0.55)', 'left', 'middle');
    // 今日目标（只在游玩时显示）：三件求生要紧事，做完就打钩。
    if (screen === SCREEN_PLAY) drawObjectives(state, ui);
    // 事件流和黎明小结（只在游玩时显示）：截图模式不传，就都不画。
    if (screen === SCREEN_PLAY) {
      drawFeed(state, ui);
      drawDawnBanner(ui);
    }
    // 疾跑提示：按住 Shift 跑的时候，背包上方飘一句，免得忘了在烧饥饿。
    if (screen === SCREEN_PLAY && ui.sprinting) {
      const label = '疾跑中 · 饥饿掉得更快';
      const w = label.length * 14 + 28;
      roundRect((FIELD.width - w) / 2, barY - 96, w, 28, 9);
      context.fillStyle = PALETTE.panel;
      context.fill();
      context.strokeStyle = PALETTE.gold;
      context.stroke();
      text(label, FIELD.width / 2, barY - 82, 13, PALETTE.gold, 'center', 'middle');
    }
    // 合成面板
    if (ui.craftOpen) drawCraftPanel(state, ui);
    // 最近的互动提示（只在游玩时显示）：和世界里实际命中的是同一份判定，
    // 不是另一套“最近目标”的猜法（见 world.js 的 resolveInteraction）。
    const hint = screen === SCREEN_PLAY ? ui.hint : null;
    if (hint) {
      const w = hint.length * 15 + 28;
      roundRect((FIELD.width - w) / 2, barY - 52, w, 34, 9);
      context.fillStyle = PALETTE.panel;
      context.fill();
      context.strokeStyle = PALETTE.panelEdge;
      context.stroke();
      text(hint, FIELD.width / 2, barY - 35, 16, PALETTE.text, 'center', 'middle');
    }
    // 狼靠近报警：活狼进了 340 还没走到脸上时，顶上先给方向——
    // 全岛一览本来就是优势，危险不该等走到 92 才报。
    if (screen === SCREEN_PLAY) {
      const alert = nearestWolfAlert(state);
      if (alert) {
        const label = `野狼靠近：${alert.dir}`;
        const w = label.length * 15 + 36;
        roundRect((FIELD.width - w) / 2, 160, w, 34, 9);
        context.fillStyle = 'rgba(60, 16, 16, 0.88)';
        context.fill();
        context.strokeStyle = 'rgba(255, 90, 60, 0.7)';
        context.stroke();
        text(label, FIELD.width / 2, 177, 16, '#ff9a7a', 'center', 'middle');
      }
    }
    // 受伤红晕
    if (ui.hurtFlash > 0) {
      context.strokeStyle = `rgba(229, 83, 75, ${ui.hurtFlash * 0.8})`;
      context.lineWidth = 26;
      context.strokeRect(0, 0, FIELD.width, FIELD.height);
    }
    // 饥饿警告（只在游玩时显示）
    if (s.hunger <= 0 && screen === SCREEN_PLAY) {
      text('你饿坏了！按 E 吃东西', FIELD.width / 2, 140, 20, '#ff9a7a', 'center', 'middle');
    }
  }

  function drawSlotIcon(id, x, y) {
    if (id === 'wood') {
      context.fillStyle = '#8a6a3c';
      context.fillRect(x - 12, y - 5, 24, 10);
      context.fillStyle = '#c9a86a';
      context.beginPath();
      context.arc(x + 12, y, 5, 0, Math.PI * 2);
      context.fill();
    } else if (id === 'stone') {
      context.fillStyle = PALETTE.rock;
      context.beginPath();
      context.moveTo(x - 10, y + 6); context.lineTo(x - 6, y - 8); context.lineTo(x + 8, y - 6); context.lineTo(x + 10, y + 6);
      context.closePath(); context.fill();
    } else if (id === 'berry') {
      context.fillStyle = PALETTE.berry;
      ellipse(x - 5, y + 2, 5, 5);
      ellipse(x + 5, y + 2, 5, 5);
      ellipse(x, y - 5, 5, 5);
    } else if (id === 'mushroom') {
      context.fillStyle = PALETTE.mushroom;
      context.beginPath();
      context.arc(x, y - 2, 9, Math.PI, 0);
      context.fill();
      context.fillStyle = '#f2efe4';
      context.fillRect(x - 2, y - 2, 4, 8);
      context.fillStyle = PALETTE.mushroomGlow;
      ellipse(x - 3, y - 5, 1.5, 1.5);
      ellipse(x + 4, y - 6, 1.5, 1.5);
    } else if (id === 'herb') {
      context.fillStyle = PALETTE.herb;
      context.beginPath();
      context.moveTo(x - 7, y + 6); context.lineTo(x - 9, y - 6); context.lineTo(x - 4, y + 4);
      context.moveTo(x, y + 6); context.lineTo(x, y - 9); context.lineTo(x + 4, y + 4);
      context.moveTo(x + 7, y + 6); context.lineTo(x + 9, y - 6); context.lineTo(x + 4, y + 4);
      context.closePath();
      context.fill();
    } else if (id === 'grilled') {
      context.fillStyle = '#a86a3c';
      ellipse(x, y, 10, 7);
      context.fillStyle = PALETTE.fish;
      ellipse(x, y, 7, 4);
      context.fillStyle = '#16324a';
      ellipse(x - 5, y - 1, 1.5, 1.5);
    } else if (id === 'fish') {
      context.fillStyle = PALETTE.fish;
      ellipse(x, y, 11, 6);
      context.beginPath();
      context.moveTo(x + 10, y);
      context.lineTo(x + 16, y - 5);
      context.lineTo(x + 16, y + 5);
      context.closePath();
      context.fill();
      context.fillStyle = '#16324a';
      ellipse(x - 5, y - 1, 1.5, 1.5);
    } else if (id === 'fiber') {
      context.strokeStyle = PALETTE.grassDry;
      context.lineWidth = 2.5;
      context.beginPath();
      context.moveTo(x - 8, y + 8); context.lineTo(x - 10, y - 8);
      context.moveTo(x, y + 8); context.lineTo(x, y - 10);
      context.moveTo(x + 8, y + 8); context.lineTo(x + 10, y - 8);
      context.stroke();
    } else if (id === 'meat') {
      context.fillStyle = '#e08a7a';
      ellipse(x, y, 10, 7);
      context.fillStyle = '#f2efe4';
      ellipse(x + 10, y - 4, 3, 3);
      ellipse(x + 12, y - 7, 2, 2);
    } else if (id === 'cooked') {
      context.fillStyle = '#a86a3c';
      ellipse(x, y, 10, 7);
      context.fillStyle = '#5a3a1e';
      ellipse(x - 4, y - 2, 2, 2);
      ellipse(x + 4, y + 1, 2, 2);
    } else if (id === 'spear') {
      context.strokeStyle = '#8a6a3c';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x - 10, y + 10); context.lineTo(x + 8, y - 8);
      context.stroke();
      context.fillStyle = '#cfd3d8';
      context.beginPath();
      context.moveTo(x + 8, y - 8); context.lineTo(x + 15, y - 12); context.lineTo(x + 12, y - 4);
      context.closePath(); context.fill();
    } else if (id === 'torch') {
      context.strokeStyle = '#6b4a2e';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(x, y + 10); context.lineTo(x, y - 2);
      context.stroke();
      context.fillStyle = PALETTE.fire;
      ellipse(x, y - 7, 5, 7);
      context.fillStyle = PALETTE.fireHot;
      ellipse(x, y - 6, 2.5, 4);
    }
  }

  function drawObjectives(state, ui) {
    // 今日目标：三件求生要紧事，做完就打钩——新手一眼知道先干什么。
    const goals = ui.objectives;
    if (!goals) return;
    const rows = [
      { done: goals.fire, label: '点起一堆篝火' },
      { done: goals.spear, label: '造出一把木矛' },
      { done: goals.trap, label: '埋下一个尖刺陷阱' },
      { done: goals.fish, label: '钓上一条鱼' },
      { done: goals.night, label: '活过第一个夜晚' },
    ];
    const x = 16;
    const y = 140;
    const h = 34 + rows.length * 26;
    roundRect(x, y, 268, h, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    text(ui.forecast ? `今日目标 · ${ui.forecast}` : '今日目标', x + 14, y + 22, 14, PALETTE.gold, 'left', 'middle');
    rows.forEach((row, i) => {
      const ry = y + 48 + i * 26;
      text(row.done ? '✓' : '○', x + 14, ry, 15, row.done ? PALETTE.gold : PALETTE.muted, 'left', 'middle');
      text(row.label, x + 36, ry, 14, row.done ? PALETTE.muted : PALETTE.text, 'left', 'middle');
    });
  }

  function drawFeed(state, ui) {
    // 事件流：最近四件值得回头看的事，旧的自动顶掉，不用翻。
    const feed = ui.feed;
    if (!feed || feed.length === 0) return;
    const x = 16;
    const y = 316;
    const h = 30 + feed.length * 22;
    roundRect(x, y, 268, h, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    text('刚才发生的事', x + 14, y + 20, 13, PALETTE.muted, 'left', 'middle');
    feed.forEach((entry, i) => {
      text(entry.text, x + 14, y + 44 + i * 22, 13, PALETTE.text, 'left', 'middle');
    });
  }

  function drawDawnBanner(ui) {
    // 黎明小结：天亮后挂六秒的横幅，昨夜干了什么一眼看完。
    // 放在报警条下面（y 210），不挡它；天亮时狼正在逃，报警条很快就没了。
    const summary = ui.dawnSummary;
    if (!summary) return;
    const lines = summary.lines;
    const w = 420;
    const h = 48 + lines.length * 24;
    const x = (FIELD.width - w) / 2;
    const y = 210;
    roundRect(x, y, w, h, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 1;
    context.stroke();
    text(`第 ${summary.day} 天，天亮了`, x + w / 2, y + 28, 17, PALETTE.gold, 'center', 'middle');
    lines.forEach((line, i) => {
      text(line, x + w / 2, y + 58 + i * 24, 14, PALETTE.text, 'center', 'middle');
    });
  }

  function drawGuidePanel(ui) {
    // 求生指南：按 H 打开的整页说明，操作、合成表、提醒都在这儿。
    // 世界在指南开着时停住，所以这里可以安心慢慢看。
    const guide = ui.guide;
    if (!guide) return;
    context.fillStyle = 'rgba(10, 14, 24, 0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 680;
    const h = 120 + guide.lines.length * 30 + guide.recipes.length * 26 + 40;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    roundRect(x, y, w, h, 16);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    text('求生指南', x + w / 2, y + 36, 26, PALETTE.gold, 'center', 'middle');
    let cy = y + 74;
    guide.lines.forEach((row) => {
      text(row.head, x + 28, cy, 15, PALETTE.gold, 'left', 'middle');
      text(row.body, x + 92, cy, 14, PALETTE.text, 'left', 'middle');
      cy += 30;
    });
    cy += 8;
    text('合成表', x + 28, cy, 15, PALETTE.gold, 'left', 'middle');
    cy += 26;
    guide.recipes.forEach((r) => {
      text(`${r.key} ${r.name}`, x + 28, cy, 14, PALETTE.text, 'left', 'middle');
      text(r.cost, x + 130, cy, 13, PALETTE.muted, 'left', 'middle');
      text(r.desc, x + w - 28, cy, 13, PALETTE.muted, 'right', 'middle');
      cy += 26;
    });
    text('按 H 或 Esc 回去继续求生', x + w / 2, y + h - 22, 14, PALETTE.muted, 'center', 'middle');
  }

  function drawCraftPanel(state, ui) {
    const panelW = 300;
    const x = FIELD.width - panelW - 16;
    const y = 126;
    const rowH = 56;
    const h = 40 + RECIPES.length * rowH + 12;
    roundRect(x, y, panelW, h, 12);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.stroke();
    text('合成（按 1-8 或点这里）', x + 16, y + 28, 17, PALETTE.text, 'left', 'middle');
    RECIPES.forEach((recipe, i) => {
      const ry = y + 44 + i * rowH;
      let afford = true;
      const costText = Object.entries(recipe.cost).map(([key, need]) => {
        const have = state.inv[key] ?? 0;
        if (have < need) afford = false;
        const name = SLOTS.find((s) => s.id === key)?.name ?? key;
        return `${name}${have}/${need}`;
      }).join(' ');
      // 能不能做按 world.js 的 checkCraft 画，不只看材料够不够：
      // 火灭了烤不了肉、面前被挡住立不起墙，面板直接写原因。
      const check = ui.craftChecks?.[i] ?? { ok: afford, reason: '' };
      if (check.ok) {
        roundRect(x + 8, ry, panelW - 16, rowH - 8, 8);
        context.fillStyle = 'rgba(242, 201, 76, 0.14)';
        context.fill();
      }
      text(`${recipe.key} ${recipe.name}`, x + 16, ry + 18, 16, check.ok ? PALETTE.text : PALETTE.muted, 'left', 'middle');
      text(costText, x + 16, ry + 38, 13, check.ok ? PALETTE.gold : '#c07070', 'left', 'middle');
      text(recipe.desc, x + panelW - 16, ry + 18, 12, PALETTE.muted, 'right', 'middle');
      if (!check.ok && check.reason) {
        text(check.reason, x + panelW - 16, ry + 38, 12, '#ff9a7a', 'right', 'middle');
      }
    });
  }

  /** 最近的活狼：进了报警圈但还没走到脸上，给一句带方向的提醒。 */
  function nearestWolfAlert(state) {
    const p = state.player;
    let best = null;
    let bestDist = WOLF_ALERT_RANGE;
    for (const wolf of state.wolves) {
      if (!wolf.active) continue;
      const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
      if (d < bestDist) { bestDist = d; best = wolf; }
    }
    if (!best) return null;
    const dx = best.x - p.x;
    const dy = best.y - p.y;
    const dir = Math.abs(dx) > Math.abs(dy)
      ? (dx < 0 ? '左侧 ←' : '右侧 →')
      : (dy < 0 ? '上方 ↑' : '下方 ↓');
    return { dir, dist: Math.round(bestDist) };
  }

  // ---------- 界面面板 ----------
  function drawCenterPanel(title, lines, prompt, accent) {
    const lineH = 30;
    const height = 150 + lines.length * lineH + 66;
    const x = (FIELD.width - PANEL_W) / 2;
    const y = (FIELD.height - height) / 2;
    roundRect(x, y, PANEL_W, height, 16);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    text(title, FIELD.width / 2, y + 68, 46, accent ?? PALETTE.text, 'center', 'middle');
    lines.forEach((line, i) => {
      text(line, FIELD.width / 2, y + 118 + i * lineH, 20, PALETTE.muted, 'center', 'middle');
    });
    text(prompt, FIELD.width / 2, y + height - 38, 20, PALETTE.gold, 'center', 'middle');
  }

  // 结算小战报：放在离玩家较远的一侧，不盖全场——
  // 以前中央大面板加 55% 暗幕，第四张图只剩分数，看不见死亡现场。
  function drawOverPanel(state, ui) {
    const w = 380;
    const h = 202;
    const onLeft = state.player.x > FIELD.width / 2;
    const x = onLeft ? 32 : FIELD.width - w - 32;
    const y = (FIELD.height - h) / 2;
    roundRect(x, y, w, h, 16);
    context.fillStyle = PALETTE.panel;
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    text('你倒下了', x + w / 2, y + 52, 40, PALETTE.heart, 'center', 'middle');
    text(`倒在第 ${state.day} 天 · 熬过 ${ui.nights} 夜 · 分数 ${state.score}`, x + w / 2, y + 96, 17, PALETTE.muted, 'center', 'middle');
    text(`采集 ${state.gathered} 次 · 造了 ${state.built} 件 · 打死 ${state.wolvesKilled} 只狼`, x + w / 2, y + 124, 17, PALETTE.muted, 'center', 'middle');
    if (ui.best > 0) text(`最好成绩：活过 ${ui.best} 天`, x + w / 2, y + 150, 15, PALETTE.muted, 'center', 'middle');
    text('按空格再来一次', x + w / 2, y + h - 22, 18, PALETTE.gold, 'center', 'middle');
  }

  // ---------- 主画 ----------
  function draw(state, screen, ui, now) {
    const s = {
      ...state,
      light: ui.light,
      dusk: ui.dusk,
      night: ui.night,
      timeLabel: ui.timeLabel,
    };
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawWater(now);
    drawLand(state, now);
    // 实体按 y 排序，近处的盖住远处的。
    const drawables = [];
    for (const bush of state.bushes) drawables.push({ y: bush.y, fn: () => drawBush(bush) });
    for (const g of state.grass) if (g.hp > 0) drawables.push({ y: g.y, fn: () => drawGrassTuft(g) });
    for (const rock of state.rocks) if (rock.hp > 0) drawables.push({ y: rock.y, fn: () => drawRock(rock) });
    for (const tree of state.trees) if (tree.hp > 0) drawables.push({ y: tree.y, fn: () => drawTree(tree, now) });
    for (const fire of state.campfires) drawables.push({ y: fire.y, fn: () => drawCampfire(fire, now) });
    for (const wall of state.walls) drawables.push({ y: wall.y, fn: () => drawWall(wall) });
    for (const trap of state.traps) drawables.push({ y: trap.y, fn: () => drawTrap(trap) });
    for (const tent of state.tents) drawables.push({ y: tent.y, fn: () => drawTent(tent) });
    for (const m of state.mushrooms) drawables.push({ y: m.y, fn: () => drawMushroom(m, now) });
    for (const h of state.herbs) if (h.hp > 0) drawables.push({ y: h.y, fn: () => drawHerb(h) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.fn();
    for (const wolf of state.wolves) if (wolf.active) drawWolf(wolf, now);
    drawPlayer(state.player, state.inv, now);
    // 钓鱼的浮漂：一条细线从玩家手里牵到水边，鱼咬钩前就这么飘着。
    if (state.fishing) {
      const hook = state.fishing;
      context.strokeStyle = 'rgba(242,239,228,0.6)';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(state.player.x, state.player.y - 20);
      context.lineTo(hook.x, hook.y);
      context.stroke();
      context.fillStyle = '#e5534b';
      ellipse(hook.x, hook.y, 4, 4);
      context.fillStyle = '#f2efe4';
      ellipse(hook.x, hook.y - 2, 2, 2);
    }
    drawClouds(now, ui.light);
    drawRain(state, now);
    drawNight(s, now);
    // 粒子与飘字画在天气和黑暗层之后、HUD 之前：夜里拾取的字当帧也能看清。
    for (const pt of state.particles) {
      context.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      context.fillStyle = pt.color;
      ellipse(pt.x, pt.y, pt.size, pt.size);
    }
    context.globalAlpha = 1;
    for (const f of state.floaters) {
      context.globalAlpha = Math.min(1, f.life);
      text(f.text, f.x, f.y, 17, f.color, 'center', 'middle');
    }
    context.globalAlpha = 1;
    drawHud(s, ui, now, screen);
    // 求生指南盖在所有界面上面：开着它的时候，世界是停住的。
    if (ui.guideOpen) drawGuidePanel(ui);
    if (screen === SCREEN_TITLE) {
      context.fillStyle = 'rgba(10, 14, 24, 0.45)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      drawCenterPanel('余烬岛', [
        '一场 150 秒一昼夜的荒岛求生',
        '白天砍树、敲石、摘浆果、采草药、钓鱼；夜里野狼出没',
        '蘑菇夜里发光，头狼更大更快；点起篝火、造出木矛、埋下陷阱、搭起帐篷',
        '活过一个又一个夜晚',
        ui.best > 0 ? `你的最好成绩：活过 ${ui.best} 天` : '你能活过几个夜晚？',
      ], '按空格或点击开始', PALETTE.fireHot);
    } else if (screen === SCREEN_PAUSED) {
      context.fillStyle = 'rgba(10, 14, 24, 0.5)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      drawCenterPanel('已暂停', ['篝火还亮着，野狼还在等。'], '按 P 继续', PALETTE.text);
    } else if (screen === SCREEN_OVER) {
      context.fillStyle = 'rgba(20, 8, 8, 0.28)';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      drawOverPanel(state, ui);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
