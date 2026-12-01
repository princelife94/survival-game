// 输入：键盘移动 + 鼠标点击互动 + 快捷键建造/吃东西/暂停。
// 每一帧调用方读一次：direction() 给移动方向，takeActions() 取走这一帧按下的动作。
import { RECIPES } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_CRAFT_TOGGLE = 4;
export const ACTION_MUTE = 8;
export const ACTION_GUIDE = 16;

const MOVE_KEYS = {
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
};

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let interactQueued = false;
  let craftQueued = null;
  let eatQueued = false;
  let mouseX = 0;
  let mouseY = 0;

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    else if (event.code === 'KeyC') actions |= ACTION_CRAFT_TOGGLE;
    else if (event.code === 'KeyM') actions |= ACTION_MUTE;
    else if (event.code === 'KeyH') actions |= ACTION_GUIDE;
    else if (event.code === 'KeyE') eatQueued = true;
    else if (event.code === 'KeyF') interactQueued = true;
    else {
      const recipe = RECIPES.find((r) => r.key === event.code.replace('Digit', ''));
      if (recipe) craftQueued = recipe.id;
    }
    if (MOVE_KEYS[event.code]) event.preventDefault();
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseDown(event) {
    const rect = canvas.getBoundingClientRect();
    mouseX = event.clientX - rect.left;
    mouseY = event.clientY - rect.top;
    interactQueued = true;
  }

  function onBlur() {
    keys.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onMouseDown);

  /** 当前移动方向（已归一化到 -1..1，斜向也一样快），附带是不是在疾跑。 */
  function direction() {
    let x = 0;
    let y = 0;
    for (const code of keys) {
      const move = MOVE_KEYS[code];
      if (move) {
        x += move[0];
        y += move[1];
      }
    }
    const len = Math.hypot(x, y);
    if (len > 0) {
      x /= len;
      y /= len;
    }
    // Shift 疾跑：只在真正在跑的时候才算数，原地按着 Shift 不算。
    const sprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && len > 0;
    return { x, y, sprint };
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  /** 这一帧攒下的“做一次”的动作，读完就清空。 */
  function takeOnce() {
    const once = { interact: interactQueued, craft: craftQueued, eat: eatQueued };
    interactQueued = false;
    craftQueued = null;
    eatQueued = false;
    return once;
  }

  function mouse() {
    return { x: mouseX, y: mouseY };
  }

  return { direction, takeActions, takeOnce, mouse };
}
