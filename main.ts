// 余烬岛的交卷程序（Node 22，只用标准库）。
// 它把本目录的 game/ 和 screenshots/ 原样拷到 /output，
// 再用 kit 自带的库写 /output/dossier.json（评委读的那份摘要）。
// 本地跑：mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// 两次运行必须写出完全相同的字节，否则平台拒收。
// 交卷的截图是开场后重拍的：同一段自动驾驶、同一个种子，
// 每次都按场面条件定格（人、燃火、活狼同框才算拍好）。

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// 门禁自己的上限（见 kit 的 gate 说明）：文字 160 KiB；截图最多 4 张、
// 每张最多 256 KiB；game/ 最多 993 个文件目录、共 48 MiB，路径最多 1000 字节。
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier 只报第一个拒绝原因；下面把所有原因一次打出来，本地就能修。
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- 拒绝原因汇总：这段是每个 make.fun 游戏 kit 的 main.ts 都有的样板 ----

import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES } from './vendor/makefun-game.ts';

/**
 * buildDossier 会拒绝 `dir` 下的每一条原因，各写一行：
 * 超了上限的（`dossier cap:`，带路径和实测值）或违反了别的规则的（`dossier:`）。
 * 只读目录列表和每张截图头 8 个字节。
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} 读不出来`);
      return [];
    }
  };

  // 整棵树按 buildDossier 的走法：每个文件、目录、链接都算一个条目，文件大小求和。
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ 缺了或不是目录（它是静态文件目录，index.html 在它根上）`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} 的路径有 ${n(pathBytes)} 字节（上限 ${n(maxPathBytes)}）`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} 是符号链接或特殊文件（${root}/ 里只能是普通文件和目录）`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ……还有 ${n(longPaths.length - 5)} 条 ${root}/ 下的路径超 ${n(maxPathBytes)} 字节`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/（${n(count)}）`);
      found.push(`dossier cap: ${root}/ 有 ${n(entries)} 个文件和目录（上限 ${n(maxEntries)}）${most.length > 0 ? `；最多的在 ${most.join('、')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path}（${n(f.bytes)} 字节）`);
      found.push(`dossier cap: ${root}/ 的文件共 ${n(total)} 字节（上限 ${n(maxTreeBytes)}）；最大的：${largest.join('、')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html 是个目录，不是页面`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html 缺了（浏览器打开的页面，在 ${root}/ 根上）`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html 有 ${n(index.bytes)} 字节（上限 ${n(INDEX_HTML_MAX_BYTES)}）`);
  }

  // screenshots/：按名字排序的普通文件（点开头的不算），和 buildDossier 读的一样。
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ 缺了或不是目录（放 PNG 或 JPEG 截图，第一张按名字是封面）');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ 里没有图（第一张按名字是封面）');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ 有 ${n(shots.length)} 个文件（上限 ${n(maxShots)}）：${shots.join('、')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}：名字只能是字母、数字和 . _ -，1 到 128 个字符，不以 . 或 - 开头`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} 有 ${n(bytes)} 字节（上限 ${n(maxShotBytes)}）`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} 既不是 PNG 也不是 JPEG（screenshots/ 里只放图）`);
      }
    }
  }
  return found;
}

/** buildDossier 拒绝时 main.ts 在 stderr 打的：所有原因，再加它自己的原话。 */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // 走一半文件没了：下面 buildDossier 的原话还指得出拒绝原因。
  }
  if (found.length === 0) return `main.ts: 没写出 dossier.json：${err.message}`;
  return [
    `main.ts: 没写出 dossier.json：buildDossier 拒绝了这份交卷（${found.length === 1 ? '1 条原因' : `${found.length} 条原因`}）：`,
    ...found.map((line) => `  ${line}`),
    `（buildDossier 只报了它先碰到的那条：${err.message}）`,
  ].join('\n');
}
