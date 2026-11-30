// 带种子的随机数：同一个种子永远生成同一个岛、同一场遭遇。
// 游戏里所有随机都走这里，截图和复现才稳定。

/** mulberry32：小而快的种子随机数发生器。 */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** 在 [min, max) 之间取一个数。 */
export function range(random, min, max) {
  return min + random() * (max - min);
}

/** 在 [min, max] 之间取一个整数。 */
export function rangeInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** 从数组里随机挑一个。 */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}
