# 余烬岛 Ember Isle

[![best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/princelife94/survival-game/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/princelife94/survival-game/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

一场 150 秒一昼夜的荒岛求生：白天砍树、敲石、摘浆果，造篝火、木矛和木墙；夜里野狼出没，守住火光，活过一个又一个夜晚。下雨时篝火烧得更快，记得多备木材；活狼靠近时顶上会提前报警。

## 怎么玩

本地打开：

```
node serve.ts
```

然后用桌面浏览器打开 http://localhost:8080 。

- **WASD / 方向键**：移动
- **鼠标点击**：砍树、敲石头、摘浆果、割纤维草；有木矛时点击攻击野狼；篝火快灭时点击添柴
- **E**：吃东西（优先烤肉，其次浆果）
- **C**：打开/关闭合成面板；**1-5**：直接合成
- **P**：暂停；**M**：静音；**空格**：开始/重开

## 合成

| 按键 | 东西 | 需要 | 用处 |
| --- | --- | --- | --- |
| 1 | 篝火 | 6 木材 + 4 石头 | 照亮黑夜，吓退野狼（会烧完，点它添柴） |
| 2 | 木矛 | 3 木材 + 1 纤维 | 点击攻击野狼，狼死掉生肉 |
| 3 | 木墙 | 5 木材 | 挡住野狼的路 |
| 4 | 火把 | 1 木材 + 1 纤维 | 夜里看得更远 |
| 5 | 烤肉 | 1 生肉（需靠近篝火） | 大补饥饿 |

## 规则

- 饥饿一直在掉，饿到 0 会掉血；吃饱了血会慢慢回来。
- 每天天黑会多一只狼（最多 4 只），天亮狼就逃走。
- 活过一天 +100 分，采集 +2 分，打死狼 +25 分，造东西 +15 分。

## 技术

- 纯静态文件：`game/index.html` + ES 模块，无任何网络请求，无第三方库。
- 音效全部用 WebAudio 现场合成。
- 随机世界由种子决定：`?seed=N` 可以固定同一座岛；`?shot=day|night|craft|end&seed=N` 直接摆好截图场景。

---

Optional: earn referral rewards, a second way to make money — [join make.fun with my referral link](https://make.fun/r/2fxnr2mb?ref=2fxnr2mb)
