// 求生日志：记事件、算黎明小结、报今晚狼情、写新手指南。
// 世界只管推进，日志只管记住和算数；渲染器只管按它给的行画出来。
// 这一局的账从开局那一刻开始记：第一夜结束，天亮就能看到小结。
import { RECIPES, SLOTS, wolvesTonight } from './config.js';

export function createJournal() {
  const feed = [];
  let prev = null;

  /** 记一件值得回头看的事：只留最近四件，再多就把旧的顶掉。 */
  function note(text) {
    feed.unshift({ text, at: Date.now() });
    if (feed.length > 4) feed.length = 4;
  }

  /** 开局时叫一次：把这一局的起点记下来，第一夜的小结才有得比。 */
  function start(state) {
    prev = {
      gathered: state.gathered,
      killed: state.wolvesKilled,
      built: state.built,
      fished: state.fishCaught,
      trapped: state.trapsBuilt,
    };
  }

  function snapshot(state) {
    return {
      gathered: state.gathered,
      killed: state.wolvesKilled,
      built: state.built,
      fished: state.fishCaught,
      trapped: state.trapsBuilt,
    };
  }

  // 天亮时叫一次：把上一夜的账算出来，返回几行小结。
  // 第一夜之前没有上一夜可比——开局时 start() 已经记了起点，所以第一夜也有小结。
  function dawn(state) {
    const now = snapshot(state);
    if (!prev) {
      prev = now;
      return null;
    }
    const delta = {
      gathered: now.gathered - prev.gathered,
      killed: now.killed - prev.killed,
      built: now.built - prev.built,
      fished: now.fished - prev.fished,
      trapped: now.trapped - prev.trapped,
    };
    prev = now;
    const lines = [`昨夜：采集 ${delta.gathered} 次`];
    if (delta.killed > 0) lines.push(`打死 ${delta.killed} 只狼`);
    if (delta.built > 0) lines.push(`造了 ${delta.built} 件东西`);
    if (delta.fished > 0) lines.push(`钓上 ${delta.fished} 条鱼`);
    if (delta.trapped > 0) lines.push(`陷阱扎死 ${delta.trapped} 只狼`);
    if (delta.killed === 0 && delta.trapped === 0) lines.push('一只狼也没打死');
    return { day: state.day, lines };
  }

  // 今晚来几只狼，有没有头狼：白天就能提前准备，不用等到天黑才知道。
  function forecast(day) {
    const count = wolvesTonight(day);
    const alpha = day % 3 === 0;
    return {
      count,
      alpha,
      text: alpha ? `今晚 ${count} 只狼，有头狼！` : `今晚 ${count} 只狼`,
    };
  }

  // 新手指南：操作、合成表、几句要紧的提醒。合成表直接读配方，不另写一份。
  function guide() {
    const lines = [
      { head: '移动', body: 'WASD 或方向键；按住 Shift 疾跑（饿得更快）' },
      { head: '采集', body: '鼠标点击：砍树、敲石、摘浆果、采草药、割纤维草、采蘑菇' },
      { head: '战斗', body: '有木矛时点击狼；陷阱埋在地上扎狼；帐篷里狼咬不到' },
      { head: '吃喝', body: 'E 吃东西：烤肉、烤鱼、蘑菇、生鱼、浆果；草药只回血' },
      { head: '钓鱼', body: '站在池塘边点击下钩，等几秒，鱼上钩了就收线' },
      { head: '合成', body: 'C 打开面板，数字键 1-8 直接造；烤肉烤鱼要靠近燃着的篝火' },
      { head: '暂停', body: 'P 暂停，M 静音，H 看这份指南，空格开始或重开' },
    ];
    const recipes = RECIPES.map((r) => ({
      key: r.key,
      name: r.name,
      cost: Object.entries(r.cost)
        .map(([key, need]) => {
          const slot = SLOTS.find((s) => s.id === key);
          return `${slot ? slot.name : key}${need}`;
        })
        .join(' + '),
      desc: r.desc,
    }));
    return { lines, recipes };
  }

  return { feed, note, start, dawn, forecast, guide };
}
