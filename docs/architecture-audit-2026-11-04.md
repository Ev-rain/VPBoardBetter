# VPBoardBetter 架构 / 缓存 / 内存审查

> **历史快照**：本文基于 2026-11-04 的 1.1.1 代码，之后已修复其中多项性能与缓存问题；请勿把以下“当前”结论直接当作最新实现。新的工程方案见 [工程方案书（2026-12-18）](engineering-solution-2026-12-18.md)。

- 审查对象：`D:\study\project\XcpcBoard`（v1.1.1，部署副本 `D:\CPR\APP\VPBoardBetter`）
- 审查范围：`assets/core.js`、`assets/app.js`、`assets/data.js`、`server.js`、`qoj-cdp.js`、`index.html`、`assets/style.css`
- 方法：逐行读热路径 + Node 基准（359 / 1000 / 2000 / 3000 队合成数据）+ 本机磁盘与缓存文件核对
- 原则：先确认“时间花在哪、内存被谁持有”，再谈重构；不以“看起来更高级”为目标

---

## 0. 结论先行

1. **榜单计算本身不慢，慢的是“每秒把同一个纯函数全量重算一遍”。**
   359 队 / 4075 提交时一次 `computeStandings` 约 0.14 ms，一次完整 tick 约 0.34 ms；到 3000 队 / 12 万提交时才变成 7.6 ms / 10.1 ms。1 Hz 下 10 ms 并非灾难，但它每秒新建约 3.9 万个 cell 和 3000 个 row 对象，5 小时回放累计约 7 亿个 cell 对象，GC 压力与卡顿会随规模线性增长。

2. **当前最大的内存浪费不是算法，而是“同一份提交存了两遍”。**
   `dataset.runs` 是规范化的 run 对象，`buildView` 又把每条复制成带虚拟时间 `t` 的新对象，`byTeam` 再持一份指针数组。实测 3000 队 / 12 万提交时 dataset + view 共约 **38 MB（331 B/run）**，其中 view 的复制约占 21.6 MB。`toVirtual` 是单调映射，dataset 已按 realTs 排序，这次复制 + 再排序在数学上是多余的。

3. **数据层实际上没有 HTTP 缓存。**
   `data.js` 的 `fetchText` 固定使用 `cache: 'no-store'`，每次刷新都会重新下载并重新解析 `run.json`；而 `docs/DEVELOPMENT.md` 写的是“靠浏览器 HTTP 缓存，不重复下载 490 KB 的 run.json”。文档与实现矛盾。加载时还同时持有 team/run 两份完整文本，再叠加两份解析对象，峰值远高于常驻值。

4. **全表 DOM 常驻是第二块内存。**
   每队 `4 + P` 个元素，3000 队 × 13 题约 **5.1 万个节点**；没有虚拟滚动、没有 `content-visibility`、没有行回收。搜索时还会把不在结果中的行 `remove()` 并从 `rowCache` 删除，清空搜索后全部重建——每敲一个键都在销毁/重建大量 DOM。

5. **服务端比赛列表是“冷启动一次性抓 470 场 config”，且没有并发去重。**
   `_boards.cache.json` 当前 470 条、54 KB；冷缓存要拉 GitHub tree 再对每场依次试两个 host 的 `config.json`（各 12 s 超时），12 并发、无 in-flight 去重。前端给 `/api/boards` 设了 150 s 超时，说明作者已经知道它慢。

6. **QOJ / 抽屉 / 偏好写入是次要但明确的“每秒垃圾制造机”。**
   抽屉打开时每秒重建整段 `innerHTML`（含全部提交记录，滚动位置丢失）；播放时每帧重设 `savePrefs` 的 350 ms 定时器，进度实际上不会定期落盘；QOJ 日志 `textContent +=` 无上限；CDP 的 pending Map 没有超时/关闭清理。

**一句话：** 当前架构是“数据对象 → 每秒全量计算 → 全表 diff → 全表 DOM”的单向管道；应改成“单一数据源 → 事件索引 → 只更新变化部分 → 窗口化渲染”，并把缓存放在“字节 → 解析结果 → 计算索引 → DOM”的正确层级上。

---

## 1. 测量基线

环境：Node v24.18.0 / V8 13.6，`node --expose-gc tools/_audit-bench.js`（临时基准脚本，未纳入版本）。浏览器端数值会因 DOM/GC 更高，但比例关系一致。

| 规模 | buildDataset | buildView | computeStandings（结束态） | 一次 tick（standings + firstMap + 全表签名） | dataset+view |
|---|---:|---:|---:|---:|---:|
| 359 队 / 4,075 runs / 13 题 | 1.14 ms / +0.7 MB | 0.51 ms / +0.8 MB | 0.131 ms | 0.338 ms | 约 1.5 MB |
| 1,000 队 / 25,000 runs | 10.1 ms / +3.0 MB | 4.4 ms / +5.2 MB | 1.17 ms | 1.68 ms | 8.2 MB |
| 2,000 队 / 60,000 runs | 26.3 ms / +7.1 MB | 6.9 ms / +11.7 MB | 3.21 ms | 5.27 ms | 18.8 MB |
| 3,000 队 / 120,000 runs | 47.4 ms / +16.3 MB | 18.3 ms / +21.6 MB | 7.60 ms | 10.13 ms | 37.9 MB |

补充：

- fixture 三份 JSON 共 664 KB（run.json 479 KB），三份 `JSON.parse` 合计 2.44 ms。
- 保留 50 份 359 队 standings 快照增加 14.0 MB，即 **286 KB/份**；3000 队规模按比例约 2.4 MB/份。当前只保留一份，但每秒都会重新分配。
- 3000 队时每秒分配约 `3000 × 13 = 39,000` 个 cell、`3000` 个 row、`3000` 条签名字符串；5 小时回放约 7 亿个 cell 对象、5400 万条签名。
- 每队 DOM 约 `4 + 13 = 17` 个元素；3000 队约 5.1 万节点，尚未计文本节点与样式对象。

---

## 2. 当前数据流

```
payload (config/team/run JSON)
  └─ normalizeRuns          每条 run 一个对象（teamId 字符串、p、realTs、st...）
      └─ dataset.runs      按 realTs 排序
          └─ buildView     复制每条 run，计算 t，再按 t 排序
              ├─ view.runs
              └─ byTeam: Map<teamId, Array<Array<run>>>
                  └─ computeStandings(elapsed, frozen)   每秒全量
                      ├─ 每队每题从头扫描到 elapsed
                      ├─ 新建 P 个 cell + 1 个 row
                      ├─ 全量 rows.sort
                      └─ 再遍历赋 rank / medal
                          └─ renderBoard
                              ├─ firstMap 全量扫
                              ├─ 每行 rowSignature 字符串比较
                              ├─ updateRow（每格比较 cls|text|title）
                              ├─ insertBefore 重排
                              └─ 抽屉打开时整段 innerHTML 重建
```

内存所有权：

| 持有者 | 内容 | 是否必要 |
|---|---|---|
| `state.dataset.runs` | 规范化 run 对象，切模式时重建 view 的源 | 必要，但与 view 重复 |
| `state.view.runs` | 每条 run 的副本 + 虚拟时间 | **可去掉** |
| `state.view.byTeam` | teamId → 题号 → run 指针数组 | 必要，但可改成整数索引 |
| `state.standings` | 当前 rows/cells | 必要，但可复用 |
| `state.rowCache` | 每队 tr + 4 + P 个元素 | 全量常驻，可窗口化 |
| `state.dataset` 的其余字段 | teams / contest / myRuns / 状态栏计数 | 必要（runs 计数可单独存） |

---

## 3. 问题清单

### P0-1 每秒全量重算，且没有“事件”概念

证据：

- `assets/core.js:412-492`：`computeStandings` 每次从 `byTeam` 扫描所有队、所有题，直到 `run.t > elapsed`；每条 run 都可能被重复扫描。
- `assets/core.js:443-455`：每格 `new` 一个对象；`assets/core.js:458-461`：每队 `new` 一个 row。
- `assets/app.js:588-687`：`renderBoard` 的 key 包含 `floor(elapsed/1000)`，所以播放时每秒必进一次完整流程。
- `assets/app.js:612-622`：`firstMap` 又全量扫一遍所有 rows × cells。
- `assets/app.js:637-640`：每行生成 `rowSignature` 长字符串，再和上一秒比较。

影响：

- 3000 队 / 12 万提交：10.1 ms/tick，39k cell + 3k row 分配；1 Hz 下 CPU 占比不高，但每秒一次 10 ms 主线程任务会与滚动/抽屉/输入竞争，GC 峰值会放大卡顿。
- 大多数秒其实没有新提交（或只有个位数提交），却仍然重算全部 T×P 个格子。这是“用时间驱动状态”，而不是“用事件驱动状态”。

### P0-2 run 对象存两遍，且复制/排序在数学上多余

证据：

- `assets/core.js:345-409`：`buildView` 先 `teams.slice()`，再把 `dataset.runs` 逐条复制成 `{teamId, p, t, realTs, st, raw, manual}`（362-370），`myRuns` 再复制（371-380），最后 `runs.sort((a,b)=>a.t-b.t)`。
- `assets/core.js:301-343`：`toVirtual` 是单调递增的分段函数（3h 抛物线导数在区间内为正，封榜段线性），而 `normalizeRuns` 已按 `realTs` 排序（core.js:211-269）。因此 `t` 的顺序与 `realTs` 相同，复制后排序完全不必要。
- 实测 331 B/run；12 万提交时 dataset + view 约 38 MB，view 复制约 21.6 MB。

影响：

- 常驻内存直接接近翻倍；切模式时还要再复制一遍、再排序一遍（18.3 ms / 21.6 MB 的瞬时峰值）。
- `teamId` 是字符串，12 万条 run 各存一份引用；如果 JSON 解析产生的是不同字符串实例，实际内存还会更高。改成 team 整数索引收益明显。

### P0-3 全表 DOM 常驻 + 搜索时销毁/重建行

证据：

- `assets/app.js:465-501`：每队创建 `tr` + 4 个 td + P 个 `td.p-cell > span.cell`。
- `assets/app.js:631-652`：`rowCache` 常驻所有队伍；只有不在 `kept` 中才 `remove()` + `delete`。
- `assets/app.js:647-652` 与 `654-668`：搜索过滤后，不在结果中的行被删除；无结果时直接 `rowCache.clear()`。
- `assets/app.js:1269-1272`：搜索框每次 `input` 都 `renderBoard(true)`，绕过签名跳过。
- `assets/style.css:450-520`：`.board-wrap` 是滚动容器，`table-layout: fixed`，行高 38px，无虚拟滚动/`content-visibility`。

影响：

- 3000 队约 5.1 万节点常驻；这是渲染进程内存的大头之一。
- 搜索“abc”的过程中，每敲一个键都可能删除数千行、清空缓存；退格/清空再全部重建。计算量之外，这是最明显的交互卡顿来源。

### P0-4 `no-store` + 文本/对象双份，加载峰值高

证据：

- `assets/data.js:16-25`：`fetch(url, { cache: 'no-store', credentials: 'omit' })`。
- `assets/data.js:100-125`：先 `await fetchText(config)` 并 parse；再 `Promise.allSettled([fetchText(team), fetchText(run)])`，两份完整文本同时驻留；随后才依次 parse。`results` 数组在函数返回前一直持有文本。
- `assets/data.js:149-159`：直连失败后走 `/api/proxy`，同样的“文本 → parse”再来一遍。
- `docs/DEVELOPMENT.md` 声称靠浏览器 HTTP 缓存复用 490 KB 的 run.json，与实现矛盾。

影响：

- 每次刷新/重开都重新下载 run.json（fixture 479 KB，真实比赛可能数十 MB），并重新解析。
- 峰值 = 两份文本 + 两份解析树 + 随后构建的 dataset；对大 run.json 是最容易 OOM 的时刻。
- `no-store` 还使“切回最近比赛”无法利用 HTTP 缓存，用户体验和流量都差。

### P1-1 抽屉每秒整段重建

证据：

- `assets/app.js:704-707`：`teamRuns` 每次都 `view.runs.filter` 全表扫描。
- `assets/app.js:731-803`：`renderTeamDrawer` 拼整段 HTML（含该队全部提交）后 `innerHTML`。
- `assets/app.js:805-812`：`updateDrawerStats` 每次调用都 `renderTeamDrawer(row)`。
- `assets/app.js:673-677`：`renderBoard` 每秒调用 `updateDrawerStats`。

影响：

- 每秒重新解析 HTML、销毁/重建抽屉 DOM，滚动位置丢失；提交多的队伍（几十条）会产生持续垃圾。
- 正确做法是：结构只建一次，更新头部统计；新提交 append；滚动位置保持。

### P1-2 播放时每帧重设 `savePrefs` 定时器，进度不会定期保存

证据：

- `assets/app.js:93-106`：`savePrefs` 先 `clearTimeout(saveTimer)`，再设 350 ms 定时器。
- `assets/app.js:217-236`：`tick` 播放时每帧调用 `savePrefs()`。连续播放时每 16 ms 就重置一次，350 ms 定时器永远不会触发；只有暂停/结束/掉帧超过 350 ms 时才真正 `localStorage.setItem`。

影响：

- 不是 I/O 频繁，而是相反：**播放中的进度不会定期落盘**，异常退出会丢进度；同时每帧白白创建/清理一个定时器。
- 如果目标是“定期保存”，应改成节流（例如最多每 5 s 写一次），而不是 debounce；另外在 `visibilitychange`/`beforeunload`/暂停时强制保存。

### P1-3 服务端比赛列表冷启动慢、无并发去重

证据：

- `server.js:139-166`：GitHub tree + 12 并发逐场抓 config，每场两个 host，各 12 s 超时。
- `server.js:168-184`：内存 TTL 6 h，成功后同步写 `_boards.cache.json`；无 in-flight promise 去重。并发冷请求会各自完整重建。
- 当前缓存 470 条 / 54 KB；按 12 并发、每场 1–2 个请求，冷启动至少数十秒，遇到超时可达数分钟。
- `assets/app.js:2055-2057`：前端给 `/api/boards` 150 s 超时。

影响：

- 首次打开比赛选择器可能长时间空白/转圈；多标签/重复点击会放大为多份重复抓取。
- 缓存策略只做了“整表 6 h”，没有做“增量元数据”：tree 里没变的路径不该再抓 config。

### P1-4 `/api/proxy` 整包缓冲，无流式/无缓存

证据：

- `server.js:80-119`：响应 chunk 收集到数组，`Buffer.concat(chunks).toString('utf8')`，上限 30 MB。
- `server.js:356-369`：`/api/proxy` 直接回传，`Cache-Control: no-store`。

影响：

- 大 run.json 会整包驻留 Node 内存，并把 Buffer 再转成字符串（至少两份）；并发时可能 OOM。
- 只在直连失败时使用，优先级低于 P0，但代理本可以流式 `pipe` 并做 ETag 缓存。

### P1-5 QOJ 日志、toast 定时器、CDP pending 的慢性泄漏

证据：

- `assets/app.js:1504-1510`：`qojLog` 用 `pre.textContent +=` 无上限追加；隐藏面板时也继续增长。
- `assets/app.js:35-49`：`toastTimer` 数组只 push，不清理已触发的定时器。
- `qoj-cdp.js:182-194`：`pending` Map 只增不减；`send` 返回的 Promise 没有超时/拒绝路径。
- `qoj-cdp.js:301-306`：`evaluate` 用 `Promise.race` 超时，但底层 `send` 的 pending 项不会删除；超时后还会杀浏览器。

影响：

- 长会话/多次 QOJ 操作下，日志 DOM 和 pending 项持续增长；WS 断开后 pending Promise 永远不 settle。
- 修复成本低：日志截断到最近 N 行（或仅面板可见时更新）、toast 触发后从数组移除、`send` 增加超时并在 close 时 reject/clear。

### P2 其他

- `assets/app.js` 2235 行，状态、时钟、渲染、抽屉、QOJ 全在一个 IIFE；`core.js` 纯逻辑可测，但渲染层没有边界。建议后续拆 `model / board-view / drawer / qoj-ui`（原生 ESM 即可，无需构建）。
- `assets/app.js:531-534`：`updateRow` 每行再循环 P 题算一遍 scaled 罚时；可在 `computeStandings` 里直接产出，省一次 O(P)。
- `server.js:226-280`：静态 gzip 首次 miss 用 `gzipSync` 同步压缩；app.js 84 KB → 23 KB，只有几毫秒，优先级低；可在构建时预压缩。
- `/api/qoj/*` 每次响应附 160 行 `cdp.log()`；调试期可接受，生产应只在 `/api/qoj/log` 提供。
- `qoj-cdp.js:23` 固定 9333 端口；`killPortListener` 会杀掉任何占用该端口的进程，存在误杀风险。
- `qoj-cdp.js:163/297`：`hideWindow`/`killBrowserProcesses` 用 `spawnSync` PowerShell，最长 20 s 阻塞事件循环；启动阶段会拖慢所有 HTTP 请求。

---

## 4. 根因（原理层）

1. **把“时间”当成了“状态变化”。**
   榜单是 `(dataset, elapsed, frozen, filters)` 的纯函数，但只有“新提交跨过 elapsed”或“封榜/筛选变化”才会改变结果。当前实现用 1 Hz 时钟驱动全量纯函数，等于把 O(events) 的问题做成了 O(T×P×ticks)。

2. **没有区分“事实”和“派生”。**
   run 是事实，virtual time 是派生；standings/cell 是派生；DOM 是派生的派生。当前每一层都保存一份独立对象，且派生层反复重建。正确的所有权是：事实只存一份，派生可重算、可丢弃、可缓存，但必须有版本号。

3. **用字符串和对象表达本可以是整数的事实。**
   teamId、status、language、题号都可以是整数/枚举；hot path 只需要 `teamIdx, p, t, st`。对象图适合抽屉详情，不适合每秒扫描的全表。

4. **缓存层级错位。**
   静态资源做了 ETag/gzip（正确），但数据层 `no-store`（等于没有缓存）；服务端做了整表 6 h 缓存（粗），但没有增量/单飞；客户端没有“解析结果”缓存。缓存应该按“字节 → 解析对象 → 计算索引 → DOM”分层，每层用自己的失效键。

5. **渲染没有“窗口”概念。**
   表格是固定行高、固定列宽的，天然适合窗口化；当前却把整个数据集映射成 DOM。数据规模增长时，内存和布局成本都线性增长。

---

## 5. 方案

### 方案 A：事件驱动增量引擎（架构终态，推荐作为目标）

核心改动：

1. **单一 run store**
   - `normalizeRuns` 产出唯一数组，按 `realTs` 排序；`toVirtual` 单调，直接在原对象上写 `t`，不再复制、不再排序。
   - `teamId` 映射为整数索引；`st`/`language` 用枚举；hot path 可用 `Int32Array/Float64Array` 存 `teamIdx, p, t, realTs, st`。
   - `byTeam` 改为 CSR（offset + runIdx），或 `byTeamProblem` 的 offset 数组。

2. **事件游标**
   - 维护 `cursor` 指向下一条未应用的 run；`advance(toT)` 只处理 `(prevT, toT]` 内的 run，更新受影响队伍的 `solved/penalty/lastAc/cells`。
   - 播放时每秒平均事件数 = R / 时长；12 万提交 / 5 h ≈ 6.7 条/秒，而不是 3.9 万个格子。
   - 回退/拖动/切模式/封榜切换：从最近的干净状态全量重建（3000 队约 7.6 ms，完全可接受），不需要复杂 checkpoint。

3. **排名**
   - 先做“脏队伍更新 + 全量 `rows.sort`”。3000 行排序约几万次比较，成本远低于重扫 3.9 万格；不要一上来做插入式排名。
   - 如果 profiling 显示排序/名次文本更新占比高，再把“名次变化”与“格子变化”分开：只更新 rank 文本，不重写整行。

4. **时钟与渲染分离**
   - `requestAnimationFrame` 只更新进度条/时钟（可 4 Hz）；榜单状态用 `version` 驱动，只有 `advance()` 产生事件或筛选变化才渲染。
   - 去掉 `rowSignature` 字符串；每行存 `version`，脏行才更新。
   - `firstMap` 在 `computeStandings` 的同一次循环里产出（注意 `officialOnly` 会改变“第一血”的语义，需按当前筛选口径计算）。

5. **搜索**
   - 搜索只改变可见性，不改变 standings；用 `hidden` class 或窗口化过滤，不要删除 `rowCache`。
   - 输入 debounce 100–150 ms；不要每键 `force` 全量更新。

6. **可选窗口化**
   - 超过阈值（如 600 队）启用固定行高窗口：上下 spacer row + 可视区行；滚动时复用行节点。
   - 注意 `nth-child(even)` 条纹、`selected` 滚动定位、sticky 表头。

预期：

- 3000 队 tick 从 10.1 ms 降到亚毫秒级；每秒分配从 4 万对象降到个位数～几十个。
- 常驻内存：去掉 view 复制省约 21.6 MB；对象改整数/typed array 后可再降；DOM 窗口化后从 5 万节点降到约 500–1000。
- 代价：core/app 数据模型与渲染边界都要改，需要“新实现 vs 旧实现”的黄金测试；复杂度最高。

### 方案 B：索引化重算 + 对象复用（低风险，推荐先落地）

核心改动：

1. 预计算每队每题的 `times[]`、`prefixWrong[]`、`firstAc`；`computeStandings` 用二分/线性索引定位 `elapsed`，不再从头扫 run。
2. 复用 `cells` 数组与 cell 对象；`rows` 也复用；去掉每秒 new。
3. `firstMap` 在计算循环内产出；去掉 `renderBoard` 的二次全表扫描。
4. 全局事件时间表：如果 `(prevElapsed, elapsed]` 没有 run，且 frozen/筛选未变，直接跳过 `computeStandings`。
5. 单 store（同 A 的第 1 点）；先不做事件游标。
6. 搜索改为隐藏而非删除；抽屉改为增量更新；prefs 降频。

预期：

- 3000 队 tick 约 1–2 ms（仍 O(T×P)，但无扫描、无分配、静默秒直接跳过）。
- 内存：去掉 view 复制 + 复用对象，约降 50–60%；实现风险低，可增量上线。
- 这是 A 的踏脚石：索引结构、单 store、firstMap、搜索修复都可直接复用。

### 方案 C：服务端二进制事件包（数据层极致，暂不必要）

核心改动：

- 服务端把 run.json 规范化为紧凑二进制：`teamIdx, p, t, st, realTs, id`，按时间排序；客户端 `ArrayBuffer` 解码为 typed array，跳过 JSON parse。
- 可缓存到磁盘（按 run.json ETag/内容哈希），二次打开直接读二进制；服务端也可预计算“每秒事件 delta”。
- 适合超大归档/低配机器；但引入自定义格式、版本兼容、服务端解析峰值；对当前 470 场列表和本地单机场景收益不如 A/B 直接。

### 方案对比

| | A 事件驱动 | B 索引化重算 | C 二进制数据层 |
|---|---|---|---|
| 改动面 | core + app 数据模型/渲染 | core 计算 + 少量 app | server + data + core |
| 风险 | 中高 | 低中 | 中 |
| 3000 队 tick | 亚毫秒 | 约 1–2 ms | 取决于客户端 |
| 常驻内存 | 最低（可 typed array） | 中（约降 50%） | 低 |
| 加载/解析 | 仍受 JSON 限制 | 同 A/B | 显著改善 |
| 适合 | 长期架构、超大比赛 | 快速止血、渐进重构 | 超大归档/网络受限 |

**建议：B 作为第一阶段（低风险、可测量），A 作为热路径终态；C 暂不做。** 如果目标规模长期在 1000 队以内，B 加缓存/DOM 治理已经足够，不必为 A 的复杂度买单。

---

## 6. 推荐路线

### Phase 1：低风险、确定收益（先做）

- 去掉 `no-store`，改用默认缓存 + ETag/条件请求；`loadBase` 顺序 parse / 直接用 `res.json()`，及时释放文本；加 1 场比赛的解析结果内存 LRU（可选）。
- `buildView` 改为原地写 `t`、共享 `dataset.runs`，去掉复制与二次排序；状态栏单独存 run 数量。
- `firstMap` 移入 `computeStandings` 同一次循环；`updateRow` 的 scaled 罚时预计算。
- 搜索改为 `hidden` 过滤 + debounce，不再删 `rowCache`。
- 抽屉结构只建一次，更新 stats / append 新提交，保持滚动。
- `savePrefs` 改为节流（最多 5 s 一次）+ 暂停/隐藏/退出强制保存；QOJ 日志截断；toast 定时器清理；CDP `send` 超时 + close 清理。
- 服务端 `/api/boards` 单飞 + 增量元数据（tree diff，只抓新增 path）+ stale-while-revalidate；`/api/proxy` 改 `pipe` 流式 + 短 TTL/ETag 缓存（可后置）。

### Phase 2：热路径（B → A）

- 预计算 per-team/problem 索引与 prefix；事件时间表跳过静默秒；复用 cell/row。
- 单 store + team 整数索引；必要时 typed array。
- 事件游标 + 脏行更新 + 全量排序；时钟/渲染分离。
- 黄金测试：同一 dataset 在多个时间点，新旧 `computeStandings` 输出逐字段一致；增量回放每 N 秒与全量重建对拍。

### Phase 3：可选

- 大队伍数窗口化渲染；app.js 拆 ESM 模块；服务端二进制事件包（仅当加载/内存仍是瓶颈）。

---

## 7. 验证与指标

**正确性**

- 以当前 `core.computeStandings` 为 oracle，对 fixture + 合成数据在 `[0, 10%, freeze-1s, freeze, freeze+1s, end]` 比较 rows/cells/rank/medal。
- 增量实现：从 0 播放到结束，每隔 N 秒与全量重建对拍；随机 seek 后对拍。
- `buildTimeMap` 单调性 + `toReal(toVirtual(r)) ≈ r` 属性测试（现有 `tools/test-curve.js` 扩展）。
- `officialOnly` 切换时 first-blood 语义保持与旧实现一致。

**性能**

- Node：`--expose-gc` 测 heap delta、每次 tick 的分配量、p50/p95；规模 359/1000/3000。
- 浏览器：CDP `Runtime.getHeapUsage`、`Performance.getMetrics`、DOM 节点数、long task；5 小时回放的 GC 次数与最大暂停。
- 加载：冷/热刷新传输字节、`DOMContentLoaded`、`loadBase` 耗时、峰值 heap。
- 服务端：`/api/boards` 冷/温/并发延迟；单飞后并发请求只触发一次构建；`/api/proxy` 大文件峰值 RSS。

**验收目标（建议）**

- 3000 队 / 12 万提交：播放 tick p95 < 2 ms；常驻 heap 比现在降 50%+；无 >50 ms 的 GC 暂停。
- 359 队：搜索输入无可见卡顿；抽屉打开时滚动位置不跳；刷新不再重复下载 run.json（304/缓存命中）。
- `/api/boards` 温启动 < 1 s；并发冷启动只构建一次。

---

## 8. 待确认

1. 目标规模：长期最大多少队/多少提交？是否经常有 3000 队级比赛？这决定 A 是否值得。
2. 是否接受分阶段：先 B（低风险）+ 缓存/内存治理，再视 profiling 决定 A？
3. 是否允许改数据格式/增加构建步骤？如果坚持零依赖、零构建，A 的 typed array 仍可在运行时构造，C 则不适合。

**已确认（m00206）**：目标规模 ≤400 队；采用 B + Phase 1 分阶段落地；继续零依赖、零构建。

> 审查阶段未改产品代码；临时基准脚本 `tools/_audit-bench.js` 不在交付范围内，确认后可删除。实施记录见下一节。

---

## 9. 实施记录（2026-11-04，B + Phase 1）

用户选定目标规模 ≤400 队，采用 B（索引化/轻量重算）+ Phase 1（低风险缓存/内存/UI 治理）。本轮已落地：

- `assets/core.js`：`buildView` 不再复制普通 run 对象；无手动提交时 `view.runs === dataset.runs`，有手动提交时只复制引用数组；`t` 原地重算。`computeStandings` 在扫描 AC 时顺带生成 `firstMap`；新增 `hasRunsBetween()` 供安静秒复用判断。
- `assets/app.js`：榜单按 `view + elapsed + frozen + onlyOfficial` 复用；搜索改为 `tr.hidden` 过滤，不销毁 `rowCache`；`firstMap` 不再全表二次扫描；播放进度改为 5 秒节流 + 暂停/结束/pagehide 立即落盘；抽屉重建保存/恢复滚动位置；QOJ 日志限制 200 行；toast 定时器数组移除。
- `assets/data.js`：在线数据 `cache: 'no-store'` → `'no-cache'`（保留条件请求）；`team.json` / `run.json` 用 `res.json()` 直接解析，避免完整文本与对象双份驻留。
- `server.js`：`/api/boards` 增加 in-flight 单飞；`buildBoardIndex(prevList)` 按 path 复用已有名称/日期，只抓新增或缺失的 config；启动时若内存为空先读 `_boards.cache.json`。顺带修复比赛名称解析：`contest_name` 可能是 `{texts:{'zh-CN':...,en:...}}`，旧代码 `String(...)` 会让列表显示 `[object Object]`；旧缓存中的该值会在下次重建时重新抓取。
- `docs/DEVELOPMENT.md`：缓存与渲染说明同步更新。
- 新增 `tools/test-app.js`、`tools/test-data.js`；`tools/test-core.js` 增加视图复用/事件查询/firstMap 断言。

**验证结果**：`node tools/test-core.js`、`test-data.js`、`test-app.js`、`test-curve.js`、`test-ui.js` 全部通过；`node --check` 覆盖 app/core/data/server。浏览器自动化在本会话受 DSH 低完整性限制（Edge 子进程 mojo 被拒绝），未执行真实浏览器截图/手测；需在普通桌面会话补一次播放、搜索、抽屉滚动与数据刷新检查。

**未纳入本轮**：A 的事件驱动终态、C 的二进制数据层、`updateRow` 的 scaled 罚时预计算、抽屉结构增量更新、CDP `send` 超时清理、`/api/proxy` 流式转发、窗口化渲染。当前目标 ≤400 队，以上留到规模或 profiling 证明需要时再做。
