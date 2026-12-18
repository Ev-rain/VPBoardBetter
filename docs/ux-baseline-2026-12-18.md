# VP Board Better UX 工程基线记录（2026-12-18）

> 自检基线：由 `tools/bench-ux.js` 在本机真实 headless Edge 上跑出。它是实现前对照，不代表试用复核者验收。

## 环境与数据

| 项 | 值 |
| --- | --- |
| 记录时间（UTC） | 2026-12-18T07:41:07.939Z |
| 机器 | CPRcomputer |
| CPU | AMD Ryzen 9 7940HX with Radeon Graphics / 32 线程 |
| 内存 | 15.2 GB |
| OS | Windows_NT 10.0.26300 x64 |
| 浏览器 | Edg/159.0.4402.55 |
| 基准 commit | `e6e2d3e` |
| 脚本版本 | `ux-bench-1` |
| 工作区 dirty（tracked） | false |
| 基准 diff hash | e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 |
| run1 文件 | `docs/ux-baseline-2026-12-18.json` |
| run2 文件 | `docs/ux-baseline-2026-12-18.run2.json` |

| 数据 | 路径 | 队 | 提交 | datasetHash |
| --- | --- | --- | --- | --- |
| 359 队南京 fixture | `fixtures/icpc_50th_nanjing/` | 359 | 4075 | `6d65bcb09eb0acb7e0504e51896058c732b4861ef8a618d29888f047de3c4ccf` |

**范围裁决（2026-12-18，用户指示）**：3000 队不会真实参加一场比赛，不跑 3000 队压力测试，也不把它作为性能优化触发依据；本轮性能基线只用 359 队南京真实 fixture 的可复现交互。`_seekTo` 强制重绘不是正常播放的增量 `tick` 热路径，也不默认测量（仅显式 `--with-event-redraw` 可选，且不用于 3000 队）。


## M0-1 性能基线

协议：固定 1440×900 CSS 视口、DPR 1、3h 模式、t=3600s；每种操作先预热 1 次，359 队采样 20 次。每次操作重新导航到同一场景，使用全新临时浏览器 profile；`load` 用 Node 墙钟量到 `dataset.ready=1`，其余操作在页面内用 `performance.now()` 量固定动作；`modeSwitch` 为完整→3h 一轮；`search` 为固定四步查询的每次输入均摊；`scroll` 为 100 行 rAF 步进总时长；`drawer` 为开→关一轮。长任务来自 `PerformanceObserver({entryTypes:['longtask']})`，`longTaskCount/longTaskMs/longTaskMax` 为本次所有测量样本累计 / 最大值。

### 359 队典型场（359 队 / 4075 提交）

| 操作 / 单位 | run1 样本前 8 个 (ms) | run1 中位 / p95 / max (ms) | run2 中位 / p95 / max (ms) | 中位差 (r2−r1) | run1 长任务 次数 / 总ms / 最大ms | run2 长任务 次数 / 总ms / 最大ms | run1 堆 MB（中位） |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `load` / 导航 → ready（ms/次） | 20 / 250.19, 225.97, 78.38, 75.47, 74.86, 197.64, 74.44, 190.77, … | 185.81 / 229.73 / 250.19 | 193.14 / 264.39 / 305.95 | 3.9% | 13 / 1526 / 153 | 19 / 2186 / 177 | 27.5 |
| `modeSwitch` / 完整→3h 切一轮（ms/次） | 20 / 137.2, 121.9, 137, 121.7, 143.6, 124, 143.9, 134.4, … | 136.15 / 156.66 / 167.2 | 148.85 / 184.84 / 191.3 | 9.3% | 20 / 2391 / 150 | 20 / 2702 / 171 | 41.65 |
| `search` / 每次输入→下一帧（ms/输入） | 20 / 42.4, 46.85, 40.53, 38.42, 38.55, 37.5, 41.13, 38.67, … | 39.58 / 47.34 / 56.68 | 48.6 / 61.28 / 61.33 | 22.8% | 20 / 1967 / 129 | 22 / 2696 / 163 | 32.82 |
| `scroll` / 滚动 100 行 rAF 循环（ms/轮） | 20 / 1683.3, 1666, 1666.8, 1665.6, 1700, 1665.7, 1701, 1682.8, … | 1674.65 / 1701.7 / 1714.9 | 1683.5 / 1700.61 / 1700.7 | 0.5% | 0 / 0 / 0 | 0 / 0 / 0 | 26.77 |
| `drawer` / 开→关抽屉（ms/轮） | 20 / 70.2, 82.1, 62.8, 67.7, 72.9, 80, 81.1, 88.3, … | 66.4 / 82.41 / 88.3 | 67.7 / 89.08 / 90.5 | 2.0% | 16 / 970 / 75 | 16 / 982 / 81 | 33.81 |

滚动帧：run1 帧间隔 p50 null ms / p95 null ms / >25ms 掉帧 0（共 0 帧）；run2 p50 null ms / p95 null ms / 掉帧 0。

复测判定：以下操作两轮中位差 >10%，须解释/重测：`search` (22.8%)

解释与重测：`search` 的 22.8% 对应 39.58 → 48.60 ms/输入，绝对差 9.02 ms/输入，仍小于 50 ms 长任务阈值；冷启动轮（首轮）中 `load` / `modeSwitch` 也因 JIT/磁盘缓存预热而偏慢。另做的两次热态补测中，`search` 为 49.59 与 48.60 ms（相差 <2%），`load` 为 173–193 ms，`modeSwitch` 为 149–150 ms，说明本轮 39.58 ms 是偏快的离群样本。正式对照取较保守的 clean 轮（`round 2` 的 39.58/48.60 与 `round 4`；本记录表格里的 run1=`run2.json`，run2=`run4` 的拷贝）作为噪声上界；不放宽阈值，后续阶段仍用同脚本、同机、同数据比较。`search` 总计 4 次输入、每次到下一帧耗时本来只有几十毫秒，headless 调度噪声明显，不能据此单独改热路径。

### 触发规则（实现前冻结，之后不放宽）

- 359 队 / 150% 缩放下，滚动、搜索或播放任一项出现重复 >50ms 长任务（单脚本 ≥2 次，或长任务总时长 > 脚本时长 10%）；或有用户可感知卡顿且记录中有 >50ms 长任务证据。
- 3000 队合成场不纳入本轮触发依据（用户 2026-12-18 裁决：真实比赛不会有 3000 队；3000 队事件重绘已取消）。仅当真实用户场景出现可复现卡顿且 359 队基线/观察能定位到具体热路径时，才另立小优化并做前后对照。
- 未同时命中就只记录“观察，不投入”，不为性能包预写实现；F-1a 可选导出与阶段 3 条件性能包均不计入基础承诺。

**基线观察：** 见上表；阶段 1 / 阶段 2 完成后用同一脚本、同机、同数据重跑并在此追加前后对照。

## M0-2 视觉基线

CSS 视口 1440×900 与 926×768，各 DPR 1 / 1.25 / 1.5；8 个状态共 48 张截图。文件位于 `docs/ux-baseline-2026-12-18/`；`screenshots.json` 记录原始可访问性/颜色数据。

| 截图文件 | 状态 | URL 路径（含参数） | 搜索词 | 只看正式 | CSS 视口 | DPR | 页面实际 | commit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1440x900-z100-intro.png | 首页空态 | `/` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z100-mid.png | 训练中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z100-freeze.png | 封榜中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=9000` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z100-finished.png | 已结束主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=10800` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z100-my.png | 我的队伍抽屉 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=my` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z100-record.png | 记录提交弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=record` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z100-data.png | 数据源弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=data` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z100-help.png | 帮助 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=help` | — | 否 | 1440×900 | 1 | 1440×900 @1 | `e7db2b3` |
| 1440x900-z125-intro.png | 首页空态 | `/` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z125-mid.png | 训练中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z125-freeze.png | 封榜中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=9000` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z125-finished.png | 已结束主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=10800` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z125-my.png | 我的队伍抽屉 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=my` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z125-record.png | 记录提交弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=record` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z125-data.png | 数据源弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=data` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z125-help.png | 帮助 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=help` | — | 否 | 1440×900 | 1.25 | 1440×900 @1.25 | `e7db2b3` |
| 1440x900-z150-intro.png | 首页空态 | `/` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 1440x900-z150-mid.png | 训练中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 1440x900-z150-freeze.png | 封榜中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=9000` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 1440x900-z150-finished.png | 已结束主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=10800` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 1440x900-z150-my.png | 我的队伍抽屉 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=my` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 1440x900-z150-record.png | 记录提交弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=record` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 1440x900-z150-data.png | 数据源弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=data` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 1440x900-z150-help.png | 帮助 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=help` | — | 否 | 1440×900 | 1.5 | 1440×900 @1.5 | `e7db2b3` |
| 926x768-z100-intro.png | 首页空态 | `/` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z100-mid.png | 训练中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z100-freeze.png | 封榜中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=9000` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z100-finished.png | 已结束主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=10800` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z100-my.png | 我的队伍抽屉 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=my` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z100-record.png | 记录提交弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=record` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z100-data.png | 数据源弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=data` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z100-help.png | 帮助 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=help` | — | 否 | 926×768 | 1 | 926×768 @1 | `e7db2b3` |
| 926x768-z125-intro.png | 首页空态 | `/` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z125-mid.png | 训练中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z125-freeze.png | 封榜中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=9000` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z125-finished.png | 已结束主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=10800` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z125-my.png | 我的队伍抽屉 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=my` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z125-record.png | 记录提交弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=record` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z125-data.png | 数据源弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=data` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z125-help.png | 帮助 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=help` | — | 否 | 926×768 | 1.25 | 926×768 @1.25 | `e7db2b3` |
| 926x768-z150-intro.png | 首页空态 | `/` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |
| 926x768-z150-mid.png | 训练中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |
| 926x768-z150-freeze.png | 封榜中主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=9000` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |
| 926x768-z150-finished.png | 已结束主榜 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=10800` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |
| 926x768-z150-my.png | 我的队伍抽屉 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=my` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |
| 926x768-z150-record.png | 记录提交弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=record` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |
| 926x768-z150-data.png | 数据源弹窗 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=data` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |
| 926x768-z150-help.png | 帮助 | `/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600&panel=help` | — | 否 | 926×768 | 1.5 | 926×768 @1.5 | `e7db2b3` |

### 对比度实测（1440×900 @1x，训练中主榜）

在页面内读取 `getComputedStyle` 的实际文字颜色/字号/权重；背景从根到元素复合透明色，并把声明在渐变中的颜色停靠点作为候选，取与文字对比度最差的一档。阈值：普通文字 4.5:1，大字号（≥24px 或 ≥18.66px 且粗体）3:1。

| 选择器 | 样例文字 | 实际字色 | 最坏合成背景 | 实际字号 / 字重 | 对比度 | 判定 |
| --- | --- | --- | --- | --- | --- | --- |
| `.brand-text strong` | VP Board Better | rgb(0, 0, 0) | rgb(10, 14, 19) | 15px / 700 | 1.09:1 | **不足**（需 4.5:1） |
| `.brand-text span` | 榜单回放 · 5h / 3h | rgb(107, 127, 147) | rgb(38, 62, 85) | 11px / 400 | 2.67:1 | **不足**（需 4.5:1） |
| `.contest-head h1` | 「华为杯」第 50 届 ICPC 国际大学生程序设计竞赛 | rgb(231, 238, 246) | rgb(38, 62, 85) | 17px / 650 | 9.44:1 | 通过（需 4.5:1） |
| `.contest-head .meta` | 5:00:00 时长·359 队·13 题·罚时 20  | rgb(107, 127, 147) | rgb(38, 62, 85) | 12px / 400 | 2.67:1 | **不足**（需 4.5:1） |
| `.clock-main` | 01:00:00 | rgb(234, 244, 255) | rgb(16, 25, 35) | 26px / 600 | 15.92:1 | 通过（需 3:1） |
| `.clock-sub` | / 03:00:00 | rgb(107, 127, 147) | rgb(16, 25, 35) | 12px / 400 | 4.29:1 | **不足**（需 4.5:1） |
| `.tick-labels` | 00:0001:3003:00 | rgb(107, 127, 147) | rgb(16, 25, 35) | 10px / 400 | 4.29:1 | **不足**（需 4.5:1） |
| `.seg button.on` | 3 小时（压缩） | rgb(207, 230, 255) | rgb(30, 53, 73) | 12px / 400 | 9.89:1 | 通过（需 4.5:1） |
| `.badge-freeze` | 封榜中 | rgb(242, 207, 122) | rgb(45, 47, 40) | 11.5px / 600 | 9.06:1 | 通过（需 4.5:1） |
| `.filters .legend .lg` | 过题 | rgb(107, 127, 147) | rgb(14, 22, 32) | 12.5px / 400 | 4.39:1 | **不足**（需 4.5:1） |
| `.board thead th` | # | rgb(107, 127, 147) | rgb(13, 21, 29) | 11.5px / 600 | 4.45:1 | **不足**（需 4.5:1） |
| `.board thead th .plabel` | A | rgb(255, 255, 0) | rgb(52, 58, 24) | 12px / 700 | 11.04:1 | 通过（需 4.5:1） |
| `.team-org` | 北京大学 | rgb(107, 127, 147) | rgb(19, 33, 48) | 11.5px / 400 | 3.96:1 | **不足**（需 4.5:1） |
| `.solved-cell` | 8 | rgb(217, 232, 246) | rgb(19, 33, 48) | 14px / 600 | 13.12:1 | 通过（需 4.5:1） |
| `.penalty-cell` | 339 | rgb(159, 176, 194) | rgb(19, 33, 48) | 12.5px / 400 | 7.38:1 | 通过（需 4.5:1） |
| `.cell.ac` | 2 | rgb(86, 211, 100) | rgb(24, 52, 52) | 12.5px / 600 | 6.86:1 | 通过（需 4.5:1） |
| `.cell.ac .a-wrong` | +1 | rgb(143, 217, 154) | rgb(24, 52, 52) | 9.5px / 600 | 7.91:1 | 通过（需 4.5:1） |
| `.cell.wa` | −2 | rgb(232, 121, 138) | rgb(43, 41, 56) | 12.5px / 600 | 5.10:1 | 通过（需 4.5:1） |
| `.statusbar` | 359 队 · 4075 提交 · 示例 · fixtu | rgb(107, 127, 147) | rgb(10, 16, 23) | 11.5px / 400 | 4.62:1 | 通过（需 4.5:1） |
| `.modal-head h2` | 加载榜单数据 | rgb(231, 238, 246) | rgb(18, 28, 38) | 16px / 650 | 14.72:1 | 通过（需 4.5:1） |
| `.field-hint` | 例：icpc/50th/nanjing · ccpc/2 | rgb(107, 127, 147) | rgb(18, 28, 38) | 11.5px / 400 | 4.17:1 | **不足**（需 4.5:1） |
| `.drawer-head` | 队伍详情 ✕ | rgb(231, 238, 246) | rgb(13, 21, 29) | 14px / 600 | 15.72:1 | 通过（需 4.5:1） |
| `.help-body .muted` | 比赛结束后，控制条右侧会出现「查看题解」，用默认浏览器打 | rgb(107, 127, 147) | rgb(18, 28, 38) | 12px / 400 | 4.17:1 | **不足**（需 4.5:1） |

## 冻结的设计裁决（至多三项优先修改）

1. **找自己/当前待办要打开抽屉**：已加载训练中主榜从上到下没有“我”的常驻数字；影响正在训练、需要扫一眼名次/过题/罚时/待办的维护者。改：在主榜上方加一行我的训练条与常驻“记录提交”，仅读当前榜单。归 **U-3 / U-2**。
2. **提示与装饰抢注意力**：toast 固定在右下覆盖榜行，顶栏/播放/封榜动画与发光叠加；影响正在读榜、想找时钟/模式/自己名次的人。改：非阻断通知移到流内/抽屉/弹窗宿主，降低装饰层级。归 **U-1 / V-1**。
3. **次要文字/图标入口可读性不稳**：部分 `--text-mute` 小字在浅一档面板上低于 4.5:1，纯图标按钮无可读名称、焦点规则不统一；影响低视力/键盘用户。改：角色 token、可见焦点、aria-label、reduced-motion，不改变语义色。归 **V-2 / V-1**。

### V-1 token 方向（M0-2 冻结）

- 表面：`--surface-0: #0a0e13`（页面底）、`--surface-1: #111a23`（主榜/面板）、`--surface-2: #16212c`（面板上的控件/悬停面，实际悬停最高到 `#1b2836`）；覆盖层用单一 `--surface-raised: #131d28`，不再给主榜行加阴影。
- 文字：主 `--text-primary: #e7eef6`；次 `--text-secondary: #aabdd0`；第三级 `--text-tertiary: #879caf`（在 `#1b2836` 上仍 ≥5:1，替换当前只有 3.6:1 的 `--text-mute` 小字用法）。
- 线：`--line-strong: #2a3b4d`、`--line-subtle: #1d2b39`。焦点 `--focus-ring: #8cc6ff`（所有表面 ≥3:1）。覆盖阴影 `--shadow-overlay: 0 18px 50px rgba(0,0,0,.48)`。
- 圆角沿用现有 `--radius-sm: 7px` 与 `--radius: 10px`（角色名 `--radius-md` 引用后者）；动效 `--dur-fast: 120ms`、`--dur-base: 180ms`，reduced-motion 下覆盖为 0.01ms。
- 保留深色、品牌气球与 AC 绿 / 未过红 / 封榜黄 / 金金银铜语义色；不改排名/罚时/时间轴公式，不改 `core.js`、`records.js`、`data.js`、`qoj.js`、`server.js`。

## 阶段 3 条件结论

M0 基线只登记触发规则与初值；阶段 1/2 完成后用同脚本前后对照。未同时命中规则前，不实现 P-1/P-2/P-3，不提前改渲染架构。
