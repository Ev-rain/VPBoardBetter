# VP Board Better 视觉升级（Broadcast Yellow）施工清单

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按 `docs/visual-upgrade-plan-2026-12-18.md` 的方向 A，把页面从工程减噪后的深色后台升级为「赛场转播控制台」，同时不改变排名、罚时、封榜、记录、通知与数据流程。

**Architecture:** 以 `assets/style.css` 的 token 重写与组件样式为主；`index.html` 尽量不动，`assets/app.js` 只改 `recapHtml()` 的呈现标记（不改 `VPRecap`、状态机或计算）。视觉验收放在 `tools/ux-smoke.js` 的真实浏览器断言，截图与对比度放在 `tools/bench-ux.js`，旧 10 组测试与 31 项冒烟断言不删不改，只追加。

**Tech Stack:** 原生 HTML/CSS/JS，无框架、无构建、无 npm 运行时依赖；本地 `server.js` + headless Edge CDP 验收。

**Spec:** `docs/visual-upgrade-plan-2026-12-18.md`

## 已确认口径（2026-12-18）

- [x] 品牌黄升级为主按钮、播放、进度、当前模式色；蓝色只保留焦点环、链接、信息提示。
- [x] 按 P1 / P2 / P3 截图 checkpoint 逐步确认，再做 P4 最终并排对比。
- [x] 页面代码基线 `636c541`；当前 HEAD `12ba5d1` 仅多规划文档，页面代码未变。
- [x] 工作区已有 `?? _chrome-task.cmd` 与 `?? _chrome-test.cmd`，不属于本轮，不暂存、不删除。
- [x] 规划书第 10 节两项口径已确认；正式施工从 P0 开始。

## Global Constraints

- 不改 `assets/core.js`、`assets/records.js`、`assets/data.js`、`assets/qoj.js`、`server.js` 的任何公式、数据、存储、网络或 QOJ 流程。
- 不新增页面、设置面板、账号、分享、导出、主题切换、快捷键、localStorage key、schema、fetch/API、运行时依赖、远程字体或 CDN。
- 保留全部现有控件 `id`、`data-*`、事件含义、ARIA、键盘语义；`#myRecord` 在抽屉内保持 `.btn.primary`；`notifications` 队列逻辑不改。
- 原有 10 组自动测试与 `ux-smoke` 原 31 项断言不删不改；新增断言只追加。
- `.app` 保持纵向 flex；`.board-wrap` 必须保留 `flex: 1 1 auto; min-height: 0; overflow: auto;`；`table-layout: fixed`、`--board-min-width`、榜内横向滚动保留。
- 颜色只从 `:root` 角色 token 取；不再堆 `!important` 覆盖层；被替换的旧变量与死选择器删掉。
- 普通小字对比度 ≥ 4.5:1，大字（≥24px，或 ≥18.66px 且粗体）≥ 3:1；不得只靠颜色表达状态。
- 每一阶段单独提交，便于 revert；第一阶段提交前先冻结 token 表。
- 不运行 3000 队压力，不把 `_seekTo` 强制重绘当设计依据；P4 只跑一次 359 队最终 bench。

## Token 表（P1 写入 `:root`，对比度数字来自候选值计算，P4 重新实测）

| Token | 值 | 用途 |
| --- | --- | --- |
| `--surface-0` | `#070B10` | 页面底、深输入底 |
| `--surface-1` | `#0C131C` | 主表面、顶栏、控制台、表格底 |
| `--surface-2` | `#131E2A` | 控件、悬停、表头 |
| `--surface-3` | `#1B2A3A` | 当前选中、按下态 |
| `--surface-raised` | `#111B27` | 抽屉、弹窗、空态舞台卡 |
| `--brand` | `#FFC93C` | 主按钮、播放、进度、当前模式、关键/我的数字 |
| `--brand-hover` | `#FFD968` | 品牌主按钮 hover |
| `--brand-ink` | `#1A1300` | 品牌黄上的深色文字/图标 |
| `--accent` | `#66B8FF` | 焦点、链接、信息 |
| `--focus-ring` | `var(--accent)` | `:focus-visible` 轮廓 |
| `--text-primary` | `#F1F5FA` | 标题、队名、关键数字 |
| `--text-secondary` | `#B4C4D4` | 说明、次要列 |
| `--text-tertiary` | `#8B9EB0` | 标签、弱提示（在 surface-3 上仍 ≥ 5:1） |
| `--line-strong` / `--line-subtle` | `#2A3C50` / `#1B2938` | 强/弱分隔线 |
| `--green` / `--green-bg` | `#4BD17B` / `rgba(75,209,123,.10)` | AC / 通过 |
| `--red` / `--red-bg` | `#FF7380` / `rgba(255,115,128,.09)` | WA / 失败 |
| `--amber` / `--amber-bg` | `#F5C451` / `rgba(245,196,81,.10)` | 封榜、警示、待办（不承担 primary） |
| `--gold` / `--silver` / `--bronze` | `#F0C453` / `#B9C6D3` / `#CF8F63` | 奖牌线与奖牌名次 |
| `--radius-sm` / `--radius-md` / `--radius-lg` | `6px` / `10px` / `14px` | 控件 / 卡片 / 覆盖层 |
| `--dur-fast` / `--dur-base` | `140ms` / `180ms` | 控件 / 通知 & 面板 |
| `--shadow-overlay` | `0 18px 50px rgba(0,0,0,.48)` | 只给覆盖层/舞台卡 |
| `--mono`, `--sans` | 沿用现有本地字体栈 | 不加载远程字体 |

旧变量迁移映射：`--bg`→`--surface-0`；`--bg-2`→`--surface-0`；`--panel`→`--surface-1`；`--panel-2`→`--surface-2`；`--panel-3`→`--surface-3`；`--border`→`--line-strong`；`--border-soft`→`--line-subtle`；`--text`→`--text-primary`；`--text-dim`→`--text-secondary`；`--text-mute`→`--text-tertiary`；删除 `--accent-2`、`--radius`、`--shadow` 等未用的旧名。主题色只走 token，不再留下十六进制硬编码重复色。

## Review Focus

1. **hosted 模式（`body.hosted` 隐藏 `.brand`）**：顶栏仍要居中/平衡，赛事标题不能被操作按钮挤压或盖住；操作按钮仍可达。
2. **926 宽 + 长队名/学校**：榜单只在 `.board-wrap` 内横向滚动，页面无横向溢出；队名省略号不把列宽撑破。
3. **无队伍 / 有队伍 / 折叠训练条**：身份条改版不能让 no-team、待办按钮、折叠态或 44px 单行约束回退。
4. **复盘空/零罚时数据**：`totalPenalty = 0` 时堆叠横条不能出现 `NaN%` 或除零；空态、未设我的队伍、完整/3h 模式仍正确。
5. **reduced-motion 与键盘焦点**：非必要过渡/动画在 `prefers-reduced-motion: reduce` 下停用；品牌黄按钮、搜索、时间轴、抽屉/弹窗、训练条按钮的焦点环清晰可见。

---

### Task 1: P0 真实使用态截图工具与基线

**Files:**
- Modify: `tools/bench-ux.js`
- Create: `docs/visual-upgrade-before-2026-12-18/`（PNG + `screenshots.json` + `README.md`）
- Maybe read: `docs/ux-verification-2026-12-18.md`, `docs/ux-after-2026-12-18/screenshots.json`

**Interfaces:**
- 新增 `STATES` 状态（共 14 个）：`intro`（清洁 profile）、`resume`（临时 profile 写入 `xcpciovp.training.v2` 的真实 schema）、`mid`（无队伍训练中）、`mid-my`（UI 创建我的队伍 + 一条手动 AC）、`full`（`mode=full&t=3600`，同 seeded 状态，供 README 预览）、`freeze`（`t=9000`）、`finished`（`t=10800`，默认展开复盘）、`my`（`panel=my`，真实我的队伍抽屉）、`record`（`panel=record`，真实记录弹窗）、`undo`（UI 删除记录后关抽屉，8 秒 rail 撤销仍可见）、`data`（`panel=data`，QOJ 默认折叠）、`data-qoj`（面板内点开 `#dataQojDetails`）、`help`（当前帮助入口，曲线已渲染）、`help-more`（展开 `.help-more` 并滚到曲线区）。
- 新 helper：`seedRealUsage(cdp, origin)`：临时 profile 内用真实 UI 走 `#myBarTodo`→`#myCreate` 创建我的队伍；`#myBarRecord`→选第一道未过题→`#recordTime='60'`→保存；每一步等待 DOM 就绪/弹窗关闭。状态 URL 仍用 `demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h`（`reset=1` 只清训练进度，不清记录）。
- 新 helper：`resetTempProfile(cdp, origin)`：用 `Page.addScriptToEvaluateOnNewDocument("localStorage.clear()")` 后导航并移除脚本，避免旧页面 `pagehide flushPrefs()` 污染下一状态。
- 每个 screenshot 记录追加 `seed`（clean / UI 创建队伍+记录 / training localStorage seed）与 `stateProof`（如 `record: {overlay:true, problems:13, myTeam:true}`）；不改变旧 `ux-baseline` 目录。
- `CONTRAST_SELECTORS_BY_STATE`：至少覆盖 `mid`（原 23 个 + `.cell.ac:not(.first)`/`.cell.first`/`.cell.wa`/`.cell.frozen`）、`mid-my`（`.mybar-team`/`.mybar-stat`/`#myBarRank`/`.mybar-record`）、`finished`（`.recap-head h2`/`.recap-kpi span`/`.recap-kpi b`/`.recap-compose`/`.recap-reference`/`.recap-table th`）、`record`（`.modal-head h2`/`.field > span`/`.record-problems button.on`/`.record-verdicts button.on`）、`undo`（`.notice-text`/`.notice-action`/`.notice-icon`）、`help`（`.tc-tip`/`.kbd`）。每条追加 `state` 字段。

- [ ] **Step 1: 写状态证据断言并看 RED**。在 `runScreens` 截图前对每个 state 调 stateProof；当前基线在 `record` 应失败（因未 seed 我的队伍，`openRecordModal()` 直接返回提示，弹窗内没有题格）；保存错误输出到 `docs/visual-upgrade-before-2026-12-18/` 下的日志（或会话临时目录），不提交失败截图。
- [ ] **Step 2: 实现任意状态 reset/seed、stateProof 与新的 `STATES`**。保证 `seedRealUsage` 不使用 `VPApp.state.myTeam=...` 之类绕过真实 UI 的写入口，只点击真实控件。
- [ ] **Step 3: 跑基线矩阵** `node tools/bench-ux.js --screens --dir=docs/visual-upgrade-before-2026-12-18 --out=docs/visual-upgrade-before-2026-12-18/screenshots.json`。期望：2 视口 × 3 DPR × 14 状态 = 84 张 PNG；`screenshots.json` 的 `matrix` 与每条 `stateProof` 证明：`record` 有题格且我的队伍存在；`my` 有 `#myRecord`；`mid-my` 的 `#myBarSolved` 不是 `—`；`finished` 的 `#recap` 与 `#recapBody` 可见；`undo` 的 `#noticeRail .notice-action` 文本为「撤销」且抽屉已关；`data-qoj` 的 `#dataQojDetails.open=true`；`help-more` 的 `.help-more.open=true` 且 `#tcSvg` 有曲线。
- [ ] **Step 4: 写基线记录** `docs/visual-upgrade-before-2026-12-18/README.md`：记录 commit、工具命令、截图矩阵、seed 方式，并从实看截图冻结至多 3 个「不改就算失败」的缺陷（建议：① 顶栏/控制条仍是四段工具条，赛事标题与播放没有转播控制台层级；② 榜单 AC 格仍是整面绿色方块墙，压过队名/名次/罚时；③ 品牌黄只是细线/描边，主按钮仍是蓝色且训练条存在感弱）。
- [ ] **Step 5: 回归并提交** `node tools/test-all.js` → 10 组全过；`node tools/ux-smoke.js` → 原 31 项仍全过（star 计数含追加前；若用新增断言要在本任务先不加入产品断言）。`git add tools/bench-ux.js docs/visual-upgrade-before-2026-12-18`；`git commit -m "test(visual): seed real usage states for P0 baseline"`。

---

### Task 2: P1 token 迁移与基础控件

**Files:**
- Modify: `assets/style.css`（`:root` + 全局变量引用迁移 + `.btn`/`.icon-btn`/`.seg`/`.badge`/`.search input`/`.chk`/`.field` 基础样式）
- Modify: `tools/test-static.js`（只追加）

**Interfaces:**
- `:root` 精确加入上表 token。旧变量名全部替换为角色 token；修复两处未定义 `var(--line)` 为 `var(--line-strong)`，`var(--bg-input, …)` 改用 `var(--surface-0)`，修掉 `.seg button.on` 的无效 `background: #1e3category;` 行。
- 基础控件：`.btn` 圆角 `--radius-sm`、height 32、`transition: background var(--dur-fast), border-color var(--dur-fast)`；`.btn.primary` 黄底深字 hover `--brand-hover`；`.btn.ghost` 透明轮廓 hover `--surface-2`；`.icon-btn` hover `--surface-2`；`.seg button.on` 黄底深字；`.badge-freeze` 用 amber（斜纹/文字/位置语义），不 pulse；`.field input/select/textarea` 底 `--surface-0`，边框 `--line-strong`，focus border 用 `--accent`；全局 `:focus-visible` 保留 2px `--focus-ring`。

- [ ] **Step 1: 追加静态 token 合约到 `tools/test-static.js`**：断言 `--brand:#FFC93C`、`--brand-ink:#1A1300`、`--surface-0:#070B10`、`--text-tertiary:#8B9EB0`、`--radius-lg:14px` 均在 `:root`；断言不再出现 `var(--panel`/`var(--text-mute`/`var(--bg)`/`var(--border` 等旧引用；解析所有 `var(--x)`（无 fallback 或有 fallback）引用，断言没有 `undefined` 且 CSS 内已声明的本地变量 `--board-min-width`、`--bg-input` 等有定义或用例。运行 `node tools/test-static.js`，期望 FAIL（当前缺 token）。
- [ ] **Step 2: 执行 token 迁移并重写基础控件 CSS**，按上表与 Review Focus 1；不要加外部资源。
- [ ] **Step 3: 追加浏览器基础断言到 `tools/ux-smoke.js`**（在首次 1440 加载后）：`.btn.primary` 的 `backgroundColor` 为 `rgb(255, 201, 60)`、`color` 为 `rgb(26, 19, 0)`；`#modeSeg button.on` 同色；`#search` 的 `fontSize`/边框非默认；`#btnPlay` 与 `#search` 的 `getComputedStyle(...).outline` 在 `:focus-visible` 规则下为 2px solid `rgb(102, 184, 255)`（可读 CSS 规则或 CDP 强制 `:focus-visible`，不得只查源码字符串）。
- [ ] **Step 4: 运行** `node tools/test-static.js` → PASS；`node tools/test-all.js` → 10 组全过；`node tools/ux-smoke.js` → 原 31 项 + 新基础断言通过。
- [ ] **Step 5: 提交** `git add assets/style.css tools/test-static.js tools/ux-smoke.js`；`git commit -m "feat(visual): migrate Broadcast Yellow tokens and base controls"`。

---

### Task 3: P1 顶栏 masthead、回放控制台、筛选工具行

**Files:**
- Modify: `assets/style.css`（`html, body`、`.topbar`、`.brand*`、`.contest-head*`、`.top-actions`、`.controls`、`.play-btn`、`.clock*`、`.timeline`/`.track`/`.freeze-zone`/`.fill`/`.knob`/`.tick-labels`、`.ctrl-right`、`.seg`、`.filters`、`.search`、`.chk`、`.legend`、`.dot*`、响应式规则）
- Modify: `tools/ux-smoke.js`（只追加断言，无应用逻辑）
- Maybe modify: `index.html` 仅当需要视觉分组包裹 class；不得改 id。

**Interfaces:**
- 页面底：`body` 用 `--surface-0` + 顶部极轻 stage light（`radial-gradient(ellipse at 50% -20%, …)`），不做满屏渐变/噪点；`--text-primary` 等 token 不变。
- `.topbar`：min-height 64–72px，padding 12px 22px，`background: var(--surface-1)`，border-bottom `--line-strong`；赛事标题 20–22px/650；品牌 15–16px；ghost 顶栏按钮统一 `--surface-2`  hover；`.hosted .brand { display:none }` 不破坏布局。
- `.controls`：独立 surface 卡片：`margin: 12px 20px; padding: 12px 16px; border:1px solid var(--line-strong); border-radius: var(--radius-lg); background: var(--surface-1);`，不再依赖整条 border-bottom；`#btnPlay` 48–52px 圆形、品牌黄底深色图标；`.clock-main` 36–40px mono 600 `tabular-nums`；`.clock-sub` 12px `--text-tertiary`；`.timeline .fill` 纯 `var(--brand)`（不渐变）；`.knob` 品牌黄 + 深色描边；`.seg button.on` 黄底深字；`.badge-freeze` 静态 amber 斜纹样式。
- `.filters`：作为表格上方工具行（padding 10px 20px，border-bottom `--line-subtle`，背景透明/s0）；`.search input` 高 34–36px；`.chk` 小胶囊（border-radius 999px、背景 `--surface-2`、hover surface3）；legend 用 dot + 文本；`#legendMode` 保持等宽。`@media (max-width:1080px)`：保留品牌文字隐藏、legend 隐藏、search 缩小但**不能把 `#btnPlay`/clock 挤到换行**；`@media (max-width:760px)` 同步。

- [ ] **Step 1: 先加 P1 外观断言到 `tools/ux-smoke.js` 并在旧 CSS 上跑 RED**：1440 初始 `mid` 下 `.topbar` 高 64–76；`.controls` `left >= 12`、`right <= innerWidth-12`、`borderTopWidth=1px`、`borderRadius >= 12px`；`#btnPlay` 背景品牌黄、宽高 ≥48、`borderRadius` 50%；`.clock-main` fontSize ≥36（1440）；`#timelineFill` backgroundColor 品牌黄；`#modeSeg button.on` 品牌黄；`#search` 高度 ≥34；`.chk` border-radius ≥999；hosted 态：`document.body.classList.add('hosted')` 后 `.topbar` 高仍 ≥64、`.contest-head` 不与 `.top-actions` 重叠，之后移除 class。当前旧 CSS 应多项 FAIL。
- [ ] **Step 2: 重写上述壳层/控制台/筛选样式**（同 selector 就地重写，不留旧规则叠层）；调整 1080/760 响应式，不把 926 宽控件挤掉一行。
- [ ] **Step 3: 跑断言** `node tools/ux-smoke.js` → 原 31 项 + Task2/3 新断言全绿；`node tools/test-all.js` 10 组全过。
- [ ] **Step 4: P1 截图 checkpoint**：`node tools/bench-ux.js --screens --dir=docs/visual-upgrade-after-2026-12-18/p1 --out=docs/visual-upgrade-after-2026-12-18/p1/screenshots.json`；至少实看 `1440x900-z100-mid.png` 与 `926x768-z100-mid.png`，与 before 并排：顶栏/控制台/品牌主按钮三项明显变化；不通过就停在这里调样式，不进 Task 4。
- [ ] **Step 5: 提交** `git add assets/style.css tools/ux-smoke.js docs/visual-upgrade-after-2026-12-18/p1`；`git commit -m "feat(visual): broadcast masthead and replay console"`（如生成图大/不想入库可按既有仓库惯例，但 checkpoint 文件至少保留在本地并写入下一步记录）。

---

### Task 4: P2 记分牌表格（去色块化）

**Files:**
- Modify: `assets/style.css`（`.board-wrap`仅保持既有 flex/overflow、不改关键规则；`.board`、`.board thead th`、`.plabel`、`tbody tr`、`.board td`、`.c-*`、`.rank-badge`、`tr.medal-*`/`tr.tier-*`、`.team-cell`/`.team-name`/`.team-org`/`.tag*`、`.solved-cell`/`.penalty-cell`、`.cell*`、`.p-cell`）
- Modify: `tools/ux-smoke.js`（只追加断言）

**Interfaces:**
- `.board thead th` 维持 `position: sticky; top:0; z-index:5;`，背景 `--surface-2`，`border-bottom:1px solid var(--line-strong)`，文字 `--text-secondary`，字号 11.5–12px 字距 0.4px；`.plabel` 24px 方标继续用内含题色 inline style，但边框/底色收敛。
- `tbody tr { height: 42–44px; }`，去掉偶数斑马（透明），行分隔用 `td { border-bottom:1px solid var(--line-subtle) }`；行高不得 <42（视口内 `.board tbody tr` 首个正常行）。
- `.team-name` 13.5–14px/550；`.team-org` 11.5px `--text-tertiary`；`.solved-cell` 14px/600 等宽 `tabular-nums`；`.penalty-cell` 13.5–14.5px mono；题格字号 13px；全部数字 `tabular-nums`。
- 普通 `.cell.ac:not(.first)`：`color: var(--green)`、背景 alpha ≤ 0.10、`box-shadow: none`（细下边线可用 inset 0 -1px 或 border-bottom，不得变回实心块）；`.cell.ac.first` 用更高 alpha/描边或 `::after` 差分；`.cell.ac .a-wrong` 保留 `+N`，用 `--green` 可读变体；`.cell.wa` 仅红色 `−N` + 很轻态（alpha ≤.08、无实心块）；`.cell.frozen` 保留 amber 条纹 + `?`；`.cell.pending` 保留 `…`。
- 行状态：`tr:hover` 浅 `--surface-2`；`tr.selected` 浅 accent 底 + 1px inset accent 环（不抢 my-team 左条）；`tr.my-team` 浅品牌黄底 + 左侧 3px `--brand` inset 条；`tr.reference-team` 浅 accent 底 + 左侧 3px accent 条；`tr.jump-target` 用品牌/信息愿 180ms 过渡或 background 变化，不无限动画；hidden-row 保持隐藏。
- 奖牌/等级分界保留：`tr.medal-gold/silver/bronze .rank-badge` 与 `tr.tier-silver/bronze td` 用 token 色，不删除；`tr.girl-row` 等语义类保留。`.c-rank 54 / c-solved 58 / c-penalty 74 / c-prob 46` 的 926 横向滚动模型不破坏。
- 注意禁止：不改 `createRow`/`updateRow` 数据结构、`rowSignature`、`firstMap`、cell 文本（`+N`/`−N`/`?`/`…`）。

- [ ] **Step 1: 追加 P2 外观断言并在旧 CSS 上 RED**：1440 `mid` 正常行高 42–46；普通 `.cell.ac:not(.first)` 存在且 backgroundColor alpha ≤0.12、boxShadow 为 none 或不是实心；`.cell.ac.first` 存在且与普通 AC 的 boxShadow/背景差分；`.cell.wa` alpha ≤0.10；`.cell.frozen` 背景含 repeating-linear-gradient；`.cell.pending` 文本 `…`；`thead th` position sticky、bottom border 颜色为 `rgb(42, 60, 80)`；`.board` tableLayout fixed；`tbody tr:nth-child(even)` 透明。926 宽加载后：`document.documentElement.scrollWidth <= innerWidth+1` 且 `boardWrap.scrollWidth > boardWrap.clientWidth`（横向滚动只在榜内）；首 15 行高度都在 42–46。
- [ ] **Step 2: 就地重写表格样式**；如果发现现有 `first` 一血格在真实 359 队 t=3600 不存在，改用 `t=10800` 或选择有 first 的 fixture 时刻，不要伪造数据。保留 tags/奖牌线/银铜线/打星标签可见。
- [ ] **Step 3: 回归** `node tools/ux-smoke.js`、`node tools/test-all.js` 全绿。
- [ ] **Step 4: P2 截图 checkpoint** 输出到 `docs/visual-upgrade-after-2026-12-18/p2/`，并更新截图索引；实看 1440/926 与 before 并排：AC 不再是绿色墙、队名/过题/罚时重新分层、表头更稳。未通过随要求调样式，不进入 Task5 之后。
- [ ] **Step 5: 提交** `git commit -m "feat(visual): transform leaderboard into scoreboard"`。

---

### Task 5: P2 我的训练条身份条

**Files:**
- Modify: `assets/style.css`（`.mybar*`、响应式 `@media(max-width:1080/760)`）
- Modify: `tools/ux-smoke.js`（只追加断言）

**Interfaces:**
- `.mybar`：`position:relative`，`min-height:44px`（上限 48，含 padding），背景 `--surface-1`，`border-bottom:1px solid var(--line-subtle)`，`gap` 按 4px 网格；`::before { content:""; position:absolute; left:0; top:0; bottom:0; width:3px; background:var(--brand); }`。折叠 `.mybar.collapsed .mybar-stat { display:none; }` 仍保留队名、记录提交按钮、toggle。
- `.mybar-team` 13.5–14px/650（no-team 用 secondary）；`#myBarRank` 20–22px/700 等宽品牌黄（no-team 可降为 tertiary 的 dash）；其余 `.mybar-stat b` 15–16px mono；标签 10.5–11px 大写字距分组，仅在标签用字距；统计分组间加细线（`:not(:first...)` 或 border-left）。
- `#myBarRecord`: 品牌黄底 `--brand-ink` 字，hover `--brand-hover`，圆角 `--radius-sm`，高度 28–32；`.mybar-todo` amber 轮廓/浅底，不用黄实心抢 primary；`.mybar-toggle` ghost outline/hover `--surface-2`；`#myBarJump:hover` `--surface-2`。不许改 index 的 id/嵌套，必要时只加 class。

- [ ] **Step 1: 追加身份条断言并在旧 CSS 上 RED**：1440 加载后 `#myBar` 高 ≥42 且 ≤48；`getComputedStyle(#myBar,'::before').width==='3px'` 且 backgroundColor 品牌黄；创建我的队伍后 `#myBarRecord` backgroundColor 品牌黄、color 深字；`#myBarRank` fontSize > `#myBarPenalty` 且 fontWeight ≥600，星级等宽；`.mybar.no-team` 仍显示 `未设置我的队伍` 与待办；点击 `#myBarToggle` 后 stats 不可见但 team/record 仍可见、高度 ≤48，再点恢复。
- [ ] **Step 2: 重写身份条样式并调 926 单行**，保留 no-team、collapsed、todo 优先级及 `#myBarJump/#myBarRecord/#myBarTodo/#myBarToggle` ids。926 下原有 `height 30–48` 断言仍过。
- [ ] **Step 3: 回归** `node tools/ux-smoke.js`、`node tools/test-all.js` 全绿。
- [ ] **Step 4: P2 截图 checkpoint** 输出 `p2` 目录（与 Task4 同一 p2 矩阵，重跑覆盖）；实看 1440/926 的 `mid-my`、`my` 截图：身份条是 44px 单行且不挤掉表格。未过不进入 Task6。
- [ ] **Step 5: 提交** `git commit -m "feat(visual): make my training bar an identity strip"`。

---

### Task 6: P3 赛后复盘 KPI 卡、罚时构成条与紧凑逐题表

**Files:**
- Modify: `assets/app.js`（仅 `recapHtml(value, mode)` 的 HTML 结构；不改 `VPRecap.build` 输出、`renderRecap` 缓存条件、`recapCache`、排序/数字）
- Modify: `assets/style.css`（`.recap*`、新增 `.recap-kpis`/`.recap-kpi`/`.recap-minor`/`.recap-compose-bar`/`.recap-compose-seg.*`）
- Modify: `tools/test-app.js`（只追加断言）
- Modify: `tools/ux-smoke.js`（只追加断言）

**Interfaces:**
- `recapHtml(value, mode)` 保留原文字片段（`总过题`、`总罚时`、`过题用时`、`计入罚时的失败罚时`、`AC 格失败`、`CE`、`仅参考，不参与排名`、`最慢的首次 AC`、`未设置我的队伍`、`我的名次`）不被删；4 张 `.recap-kpi` 依次为 总过题 / 总罚时 / 过题用时 / 失败罚时（`failedPenalty`），每张 `<div class="recap-kpi"><span>…</span><b>数字</b><em>单位或注释</em></div>`；`AC 格失败`、`CE` 放在 `.recap-minor` 的小项中；逐题表、最慢首次 AC、3h 参考条、我的名次继续由原 value 渲染。
- 罚时构成条：`<div class="recap-compose-bar" role="img" aria-label="罚时构成：过题用时 X 分钟，计入罚时的失败罚时 Y 分钟">`，内部两个 `.recap-compose-seg.ac` / `.recap-compose-seg.fail`，用 `width: acPct%` / `failPct%`；`denom = value.totalPenalty > 0 ? value.totalPenalty : 1`，零罚时两段宽度 0 且不出现 NaN；下方保留精确数字文本（原 `.recap-compose` 的语义，但可将 title/aria 补全）。不要用 `innerHTML` 注入未经 digits 校验的外部文本（所有数字来自纯派生模型，仍需 `Number(...)` 或字符串模板安全）。
- CSS：`.recap-kpis { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; }`；`@media (max-width:1080px)` 两列；KPI 卡表面 `--surface-2`、1px line-subtle、radius 10、padding 8–10px；span 11–12px `--text-tertiary`，b 20–24px mono/600 `--text-primary`，em 11px。`.recap-compose-bar` 10–12px 高、radius 999、背景 surface-3、overflow hidden、两段 flex/百分比。逐题表行高 26–30px、表头 `--text-secondary`、数字 right/tabular；`.recap-reference` 独立提示条：浅 `--surface-2` 底 + 1px accent 边 + 9–10px padding，不用黄色警告。`.recap-body` 保持 `max-height`/内部 overflow，不覆盖 `#btnEditorial` 和主榜；`#recapToggle` 保持原样 div 语义与事件。
- 空态/未设队伍/3h 完整模式逻辑不改：`3h` 才显示 `.recap-reference`；`finished` 才显示；默认展开/折叠与 `aria-expanded` 原逻辑不变。

- [ ] **Step 1: 追加 `test-app.js` 复盘标记断言并 RED**：现有 `S` 到终点后 `#recapBody.innerHTML` 含 4 个 `class="recap-kpi"`，含 `class="recap-compose-bar"` 与 `role="img"`，两个 compose 段、aria-label 含 `过题用时` 与 `失败罚时`、无 `NaN`/`undefined`；原有旧断言全保留。`node tools/test-app.js` 应 FAIL（旧 recapHtml 没有这些）。
- [ ] **Step 2: 重写 `recapHtml` 与对应 CSS**；用现有 `value` 字段，不新增模型字段；检查 `value.empty` 分支仍返回原空态；零罚时用 denom 守卫；3h 参考仍只在 `mode==='3h'`。
- [ ] **Step 3: 追加真实布局断言到 `ux-smoke.js`**（在已结束复盘已展开后）：`.recap-kpi` 4 个、`.recap-compose-bar` 存在且 aria 文本含两项；1440 下 4 个 KPI 的 `getBoundingClientRect().top` 只有 1 个不同值；改 926 视口后只有 2 个不同值；926 下 `document.documentElement.scrollWidth <= innerWidth+1`；`#recap` 底 ≤ `#boardWrap` 顶 +1；`#recapBody` 仍可滚动且 `#btnEditorial` 不被覆盖。重新设回 1440。
- [ ] **Step 4: 回归** `node tools/test-all.js` 10 组全过（含 test-app 新断言）；`node tools/ux-smoke.js` 原 31 项 + 新断言全过。
- [ ] **Step 5: P3 checkpoint（先看复盘）** 输出到 `docs/visual-upgrade-after-2026-12-18/p3/`，实看 `finished` 1440/926：4 KPI 卡层级、堆叠条、逐题表紧凑且不遮主榜。未过不继续 Task7。
- [ ] **Step 6: 提交** `git add assets/app.js assets/style.css tools/test-app.js tools/ux-smoke.js`；`git commit -m "feat(visual): add recap KPI cards and penalty composition bar"`。

---

### Task 7: P3 舞台空态 / 恢复卡

**Files:**
- Modify: `assets/style.css`（`.empty*`、`.resume*`、`.empty-kicker`、`.empty-actions`、`.empty-hint`、相关响应式）
- Modify: `tools/ux-smoke.js`（只追加断言）

**Interfaces:**
- `.empty` 保持 absolute inset 0 与 grid 居中；`.empty-card` 宽度目标 ~600px（`width:min(620px,100%)` 或 max-width 620）、padding 40–48px、radius `--radius-lg`、背景 `--surface-raised`、border `--line-strong`、shadow overlay；顶部品牌黄线/装饰（可 `::before` 品牌黄短线）与品牌 kicker；h2 30–34px/650；p 14px secondary 1.75；`.empty-kicker` 品牌黄 mono/字距 3px。`.resume-kicker` 保持 amber；`.resume-card` 用同一语言但 amber 识别线/边框，不改变 resume 逻辑。
- 空态主按钮 `.btn.primary` 品牌黄、次按钮 ghost；hover/focus 可读；100vh 不溢出；`.board-wrap` 既有 flex 不动。
- 760 以下保持卡片 padding 收窄，无横向溢出。

- [ ] **Step 1: 追加空态断言并 RED**：1440 `/`（清洁 profile）`.empty-card` 宽 ≥600、borderRadius ≥14、`getBoundingClientRect()` 完整在 `#boardWrap` 内；resume seed 后 `.resume-card` 宽 ≥600、radius ≥14、仍在容器内；`.empty-kicker` 颜色品牌黄；`.resume-kicker` 仍 amber；`.empty-card .btn.primary` 品牌黄；无横向溢出。旧 CSS 卡片 max-width 560 应触发 FAIL。
- [ ] **Step 2: 重写空态/恢复卡样式**，保留 intro/resume 的 id/文案/按钮/逻辑；不引入外链图片（如需气球用本地 `assets/balloon.svg` 或纯 CSS）。
- [ ] **Step 3: 回归** `node tools/ux-smoke.js`、`node tools/test-all.js` 全绿；不易验证 926 时可加临时 viewport 画面检查后设回 1440。
- [ ] **Step 4: P3 截图 checkpoint** 重跑 `p3` 矩阵并实看 `intro`、`resume` 1440/926；未过不进入 Task8。
- [ ] **Step 5: 提交** `git commit -m "feat(visual): stage empty and resume cards"`。

---

### Task 8: P3 抽屉、弹窗、帮助与通知状态条统一

**Files:**
- Modify: `assets/style.css`（`.drawer*`、`.overlay`、`.modal*`、`.tabs*`、`.field*`、`.dropzone*`、`.file-item*`、`.chip*`、`.record-*`、`.qoj-*`、`.help-*`、`.tc-*`、`.kbd`/kbd、`.notice*`、`.statusbar`、`.mt-*`、`.dt-*`、`.prob-*`、`.tl-*`）
- Modify: `tools/ux-smoke.js`（只追加断言）
- `index.html` 原则上不改；若需 class 只能包裹不改 id/aria。

**Interfaces:**
- `.overlay` 保持 fixed/inset0/grid 居中；遮罩略减 blur?可按现有（≤3px）; `.modal` radius `--radius-lg`、background `--surface-raised`、border `--line-strong`、shadow overlay、max-height 88vh；`.modal-head`/`.drawer-head` 高约 56px（padding 16–18px, border-bottom line-subtle, h2 16–18px/650）；`.drawer` 半径? 保持贴边、background raised、border line-strong、shadow overlay、width 430 max-width 92vw，动画不加额外位移；`.drawer-body` `--text-secondary` 等。
- 表单：`.field input/select/textarea` 深底 `--surface-0`、border line-strong、radius 6、focus border accent + 全局 focus ring；`.tabs button.on` 用 accent 下划线/文本；`.record-problems button.on`、`.record-verdicts` 语义色保留；`.dropzone`、`.chip`、`.file-item`、`.qoj-picker` 用角色 token 和统一 radius（不再引用未定义变量）。
- 帮助：`.help-body` h3 13px 等、列表 line-height 1.8；`.tc-box` 背景 `--surface-2`/border line-subtle/radius 10；`.tc-grid`/ticks 用 neutral；`.tc-curve`、`.tc-dot` 用 `--accent`（信息/参考曲线）；`kbd` surface-2/border line-strong/mono；`#appVersion`/`.muted` 用 tertiary；不改 `renderTimeCurve()` 及 `<details>` 行为。
- 通知：`.notice` 保持流内 flex，border-left-width 3px，radius 6，背景 surface-2，border line-strong；`.notice-icon` 做成 16–18px 小圆底（背景按 kind 的淡色，symbol 用 kind 色）；`.notice-text` 默认 500，`.notice-error .notice-text` 650；`.notice-action` 品牌黄描边/品牌字或黄底深字小按钮（hover brand-hover），不能盖行/按钮；`.notice-rail`/`.drawer-notice`/`.modal-notice` 保持宿主现有布局，不转 fixed；`notice-error` 的 `role=alert` 与动作保留。
- 状态栏 `.statusbar` 用 surface-0/line-subtle/text-tertiary，字号 11.5–12px，保留贴底；不改变高度约束导致首页溢出。

- [ ] **Step 1: 追加外观断言并 RED**：在记录弹窗打开时 `.modal` borderRadius ≥14、`.modal-head` 高 54–58、`.field input` 背景 `rgb(7, 11, 16)`；我的抽屉打开时 `.drawer-head` 高 54–58、`#myRecord` 仍 `.btn.primary`；rail 有撤销通知时 `.notice` borderLeftWidth 3px、`.notice-icon` borderRadius 50% 且有背景、`.notice-action` 边框/文字反映品牌黄（或黄描边 `box-shadow`/borderColor 为 brand）；点击 help 并展开 `.help-more` 后 `#helpOverlay` 可见、` #tcSvg .tc-curve` 存在且 stroke 为 `rgb(102, 184, 255)`、`.tc-box` borderRadius ≥10；关闭后无错误；以上在与现有 smoke 相同的真实流程中追加，不新建假 DOM。
- [ ] **Step 2: 重写覆盖层/抽屉/表单/帮助/通知样式**，逐项对齐 token，清除旧十六进制（保留题色、奖牌色在 token 中）。检查所有 modal 内容在 926 宽不溢出、max-height 内滚动正常。
- [ ] **Step 3: 回归** `node tools/test-all.js` 10 组全过；`node tools/ux-smoke.js` 全部通过（原 31 项一项不少）。
- [ ] **Step 4: P3 完成截图 checkpoint** 重跑 `p3` 矩阵；实看 `my`、`record`、`data`、`data-qoj`、`help`、`help-more`、`undo` 的 1440/926：同一套 surface/border/radius/typography；没有遮挡。未过不进入 Task9。
- [ ] **Step 5: 提交** `git commit -m "feat(visual): unify overlays, drawer, help and notices"`。

---

### Task 9: P4 细节、最终矩阵与验收文档

**Files:**
- Modify: `assets/style.css`（hover/active/disabled/focus-visible、细节间距/色校准、`prefers-reduced-motion`）
- Modify: `README.md`（预览图替换）
- Modify: `docs/preview.png`、`docs/preview-3h.png`
- Create/Modify: `docs/visual-upgrade-after-2026-12-18/` 最终矩阵 + `README.md`/`screenshots.json`/`bench.json`
- Create: `docs/visual-upgrade-verification-2026-12-18.md`
- Maybe update `tools/ux-smoke.js`（只追加最终 reduced-motion / focus 断言）

**Interfaces / steps:**

- [ ] **Step 1: 追加最终可访问性断言并在未加细节前 RED**：
  - 用 CDP `Emulation.setEmulatedMedia` 模拟 `prefers-reduced-motion: reduce`，断言 `.btn`/`.play-btn`/`.drawer`/`.notice`/`.board tbody tr.jump-target` 的 `transitionDuration`/`animationName` 被关闭（`0s`/`none` 或 ≤0.01ms）；用完恢复 `no-preference`。
  - 断言 `:focus-visible` 在 `.btn.primary`、`#search`、`#timeline`、`#myBarRecord`、`.modal .btn.primary`、`.drawer .btn.primary` 上为 2px solid `--focus-ring`（可用 CDP `CSS.forcePseudoState` 或键盘 Tab 后读取 computed outline；不能只查字符串）。焦点 outline color 与各宿主背景对比 ≥3:1。
  - 断言 disabled 按钮仍有可辨 opacity={0.45} 之类规则，不因新 hover 规则抢焦点。
- [ ] **Step 2: 实现/校准**：控件 hover/active 140–180ms；按下不位移布局（可亮度/阴影变化或轻微 opacity，不改 layout）；新通知只 180ms；无无限 pulse；`@media (prefers-reduced-motion: reduce)` 覆盖所有新增过渡/动画（可用 `*, *::before, *::after` 的 0.01ms 安全兜底，确保 `.btn:active` 等不位移）。校准 1440/926 间距，清理死规则/残留旧 token。
- [ ] **Step 3: 最终完整测试** `node tools/test-all.js` → 全部回归通过：10 组；`node tools/ux-smoke.js` → 原 31 项 + 新增视觉断言全绿；`node tools/test-static.js` → 全过。
- [ ] **Step 4: 最终截图矩阵**（只对最终 CSS）：`node tools/bench-ux.js --screens --dir=docs/visual-upgrade-after-2026-12-18 --out=docs/visual-upgrade-after-2026-12-18/screenshots.json`；期望 2×3×14=84 PNG；`screenshots.json` 的 `seed`、`stateProof`、`contrast` 完整。检查所有对比度记录：普通小字 ≥4.5、大字 ≥3；FAIL 则改 token/背景并重跑矩阵，不降阈值。实看 1440/926 的 `intro/resume/mid/mid-my/full/freeze/finished/my/record/undo/data/data-qoj/help/help-more` 并保存记录。
- [ ] **Step 5: 并排对比与 README**：从最终矩阵选 `1440x900-z100-mid.png` 更新 `docs/preview-3h.png`，`1440x900-z100-full.png` 更新 `docs/preview.png`；生成改前/改后并排对照（可写本地 `docs/visual-upgrade-compare-2026-12-18.html` + 缩略图引用 before/after 图；不引入远程资源、不是产品页面）。README 更新预览图路径/说明（两图仍存在，文字不改功能）。
- [ ] **Step 6: 最终性能一次**：`node tools/bench-ux.js --bench --out=docs/visual-upgrade-after-2026-12-18/bench.json`（359 队默认 fixture、同机；只跑一次，不循环调参）。与 `docs/ux-after-2026-12-18/bench.json` 对照，记录 load/modeSwitch/search/scroll/drawer 的 median/p95/长任务；如出现明显回归，先看 CSS 是否引入重排/大阴影/backdrop-filter 再仅做必要修复，不重跑直到挑到好看结果；不要做 3000 队压力。
- [ ] **Step 7: 验收文档** `docs/visual-upgrade-verification-2026-12-18.md`：记录 commit、命令与结果、原 10 组+新断言数、截图路径/数量/commit、对比度表/最差项、性能一次对照、P1/P2/P3 checkpoint 确认记录、Deferred minors；如审查有 Minor 只记录不顺手修。README 预览图和本文链接关联。
- [ ] **Step 8: 整分支独立审查**（执行阶段按 `executing-plans` 规则）：对 `12ba5d1..HEAD` 做一次 fresh review（若工具可用派新 reviewer；否则明确写 self-review）。Critical/Important 一次修复并 TDD，Minor 记入 Deferred minors；修复后重跑 `test-all` + `ux-smoke` + 相关截图。完成后提交：`git commit -m "docs(visual): record Broadcast Yellow verification"`（代码修复可在前一提交完成）。

---

## 验收结束条件（逐项对照规划书第 8 节）

- [ ] VG-01 / VG-07：1440 首屏 before/after 并排，顶栏/控制台/主榜/训练条至少 3 区明显不同；维护者一眼确认「外观升级了」。
- [ ] VG-02：主榜仍是视觉主角；时钟、模式、我的名次/过题/罚时在 3 秒内可找到。
- [ ] VG-03 / VG-04：品牌黄只在主操作/进度/当前模式/我的身份；空态、恢复、封榜、已结束、抽屉、弹窗、帮助是同一语言。
- [ ] VG-05：1440×900 / 926×768 无页面级横向溢出；`.board-wrap` 内滚动；`.app` 纵向 flex 与 `.board-wrap` 关键规则未变。
- [ ] VG-06：对比度全过；focus-visible、reduced-motion、状态非仅颜色未退化；原 10 组测试与原 31 项冒烟全过。
- [ ] 无新 localStorage key/schema/fetch/API/依赖；核心 5 文件未改；旧断言未删改；每任务独立 commit 可 revert。
- [ ] `README` 预览图与验收文档对应最终 commit；旧基线目录未覆盖。
