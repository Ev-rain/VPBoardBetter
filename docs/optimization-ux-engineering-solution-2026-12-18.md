# VP Board Better 优化与体验升级工程方案书

**文档编号**：VPBB-UX-ENG-2026-001  
**版本**：V1.0（设计评审稿）  
**日期**：2026-12-18  
**基线**：2.0.0 完成后的仓库状态（核心计算 `809ca00` + 本轮 2.0.0 工程改动；工作区尚未提交，M0 开始前先打本地检查点）  
**依据**：[优化与体验升级工程计划书（修订版 v2）](optimization-ux-engineering-plan-2026-12-18-v2.md) · [内存、框架与体验升级建议](optimization-ux-recommendations-2026-12-18.md) · [工程方案书（2.0.0）](engineering-solution-2026-12-18.md) · [实用性审核](practicality-audit-2026-12-18.md)

**修订记录**

| 版本 | 日期 | 修订内容 | 状态 |
| --- | --- | --- | --- |
| V1.0 | 2026-12-18 | 根据计划书 v2 形成可实施、可测试、可验收的工程方案初稿 | 待评审 |

## 1　文档说明

### 1.1　目的与范围

本文把 [计划书 v2](optimization-ux-engineering-plan-2026-12-18-v2.md) 的工作项落成可以指导编码、测试和验收的工程设计：改哪些文件、数据从哪里来、状态放在哪里、边界如何处理、怎样证明做对了。它不代替批准流程，也不表示功能已经实现。

覆盖范围：

- **阶段 0（M0-1、M0-2）**：开发用性能基准脚本、性能/视觉基线记录、截图矩阵。
- **阶段 1（V-1、V-2、U-1、U-2、U-3）**：视觉 token 与减噪、可读性/焦点/动效/标签、非阻断提示与 8 秒撤销、操作主次与数据源渐进披露、我的训练条。
- **阶段 2（F-1，可选 F-1a）**：赛后复盘摘要，和仅在 F-1 稳定后另议的本地导出。
- **阶段 3（P-1～P-3）**：只约定测量与触发接口；未命中不设计、不实现。

本文的既有代码事实以 2026-12-18 工作区为准（见附录 A）；不改变 [工程方案书（2.0.0）](engineering-solution-2026-12-18.md) 已完成的数据迁移、身份、会话、QOJ 幂等和可信登录态设计。

### 1.2　术语和口径

| 术语 | 本方案含义 |
| --- | --- |
| 当前榜单快照 | `state.standings`，即 `VP.computeStandings(view, state.elapsed, state.frozen, { onlyOfficial: state.officialOnly })` 的返回值，包含 `rows` 与 `firstMap` |
| 当前榜单实际罚时 | `Σ row.penalty`。导入的自动提交沿用原比赛分钟；手动/QOJ 记录沿用当前时间轴钟面分钟。这是 2.0.0 既定口径，不修改 |
| 3 小时折算参考 | `Σ 过题格 (cell.virtualMin + cell.attempts × contest.penaltyMin)`。只作参考展示，不参与排名，不反向写回 |
| 我的训练条 | 主榜上方的常驻单行区域，显示我（队名）/ 名次 / 过题 / 罚时 / 当前待办 |
| 非阻断提示 | 不需要用户立即处理、也不覆盖主榜行的成功/信息/撤销/普通错误提示。本文统一称 `notice`（通知），`toast()` 保留为它的兼容入口 |
| 复盘摘要 | `state.finished` 为真时展示的可折叠摘要，由 `VPRecap.build()` 生成，不落盘 |
| 当前比赛任务 | `qojJobs` 中 `contestKey === state.key` 的待查任务；其他比赛的任务不进入训练条计数 |
| 派生 | 不改写 `dataset` / `view` / `standings`，只从当前状态读数并生成展示模型 |

### 1.3　现状与基线

- 2026-12-18 实跑 `node tools/test-all.js`：7 组全部通过（核心、数据、曲线、记录、应用状态、UI、静态）。本方案的回归以这 7 组为硬门槛，不改旧断言，新增测试另加。
- 2.0.0 的工程改动仍在工作区，尚未形成 commit。M0 开始前打本地检查点（不创建 tag、不发布），并在基线记录写明 commit、diff 与数据 hash。
- 页面是 `index.html` + `assets/*.js` + `assets/style.css` 的零依赖静态应用；`assets/core.js` 暴露 `window.VP`，`assets/records.js` 暴露 `window.VPRecords`，`assets/app.js` 暴露调试对象 `window.VPApp`。
- 当前 `toast()` 把消息追加到右下角 fixed 的 `#toasts`（`app.js:35–47`，`style.css:1098–1126`），最多 4 条，3.2 秒（成功）或 6 秒（错误）自动消失；8 秒撤销入口是「我的队伍」抽屉 innerHTML 里的 `#myUndoDelete`（`app.js:1090–1093`、`1175–1187`）。
- `记录提交` 是抽屉里的 `#myRecord`（`app.js:1081`），顶栏只有「我的队伍 / 数据源 / ?」；`renderBoard()` 按 `state.search` 隐藏行、不重排名（`app.js:849–851`），`只看正式队伍` 会让 `computeStandings` 重算行集和名次（`app.js:824`）。

### 1.4　方案落地原则

- 继续原生 JavaScript/HTML/CSS 和 UMD 模块；不拆 `app.js`，不引入构建、框架或运行时 npm 依赖。
- 排名、罚时、封榜、时间轴和 `cells` 的既有语义只有 `VP.computeStandings` 一份实现；新代码只读取结果，唯一的例外是复盘名次序列按计划复用同一个 `VP.computeStandings` 重放，不写第二套公式。
- 新界面均为派生视图：不新增网络请求，不新增 `localStorage` 键，不改 `schema`、`contestKey`、`records.v2`、`training.v2` 或 `qojPending.v2`。
- 每项先落纯函数和自动断言，再接 DOM；样式改动先在 M0-2 冻结方向内做一个小项，不重写全站视觉系统。

## 2　目标、约束与设计选择

### 2.1　目标与非目标

本方案服务五个可观察结果：

1. 主榜仍是视觉主角；时钟、模式、我的成绩和当前待办不用打开帮助或抽屉就能找到。
2. 非阻断提示不覆盖榜单行、抽屉内容和弹窗按钮；8 秒撤销在抽屉关闭后仍然可用。
3. 「记录提交」始终一步可达；低频的改名/参照设置不占主位置；数据源先完成选榜/填榜，QOJ 关联是可选折叠项。
4. 比赛结束后，复盘摘要的数字能由同一份榜单派生，且不改变原始榜单或训练会话。
5. 性能只有基线证据命中阈值才投入；未命中就记录“观察，不投入”。

不做：重做排名/罚时/时间轴公式；统一原始口径与 3 小时口径；引入框架、CSS 框架、大构建、Worker、虚拟滚动或云服务；增加账号、分享、在线排行榜、多人房间；改变 2.0.0 已完成的迁移、QOJ 幂等和会话恢复承诺。

### 2.2　约束和必须保持的不变量

| 约束 | 具体要求 |
| --- | --- |
| 回归 | 既有 7 组 `node tools/test-all.js` 保持全绿；旧断言不删不改；新行为加入新断言/新测试脚本 |
| 口径 | `row.penalty`、`row.solved`、`row.rank`、`firstMap` 只来自 `state.standings`；不把手动记录和导入提交统一成另一套时间；3 小时折算只标“仅参考” |
| 存储 | 不新增 `localStorage` 键、不改变已有键的 `schema`、不迁移用户数据；训练条折叠、复盘展开、通知都是内存态 |
| 依赖 | 零运行时 npm 依赖；不新增服务端接口；不改变 `server.js`、`qoj.js`、`qoj-cdp.js`、`data.js`、`records.js` |
| 性能 | 新面板不引入新的全表重算循环：训练条读 `state.standings`；复盘在已结束且 `standings` 对象变化时按需计算并缓存；不改变播放/搜索/滚动的热路径 |
| 无障碍 | 可读性对比度、可见键盘焦点、`prefers-reduced-motion`、图标按钮可读标签、状态不只靠颜色；既有键盘语义（空格、方向键、Esc、滑块）不退化 |
| 过程 | M0 前有本地检查点；M0-2 冻结 token 方向和至多三处优先修改项；阶段 1 是独立评审包，阶段 2 在阶段 1 评审通过后才开始 |

### 2.3　方案选择

| 决定 | 采用 | 曾考虑但不采用 | 理由 |
| --- | --- | --- | --- |
| 新逻辑放哪 | 新建 3 个小 UMD 模块：`assets/trainingbar.js`、`assets/recap.js`、`assets/notice.js`；`app.js` 只做状态读取、DOM 渲染与事件 | 全部塞进 2987 行的 `app.js`；或为大改拆文件 | 纯函数可被 Node 直接测试，不引入模块系统、构建或框架；`app.js` 仍只做协调 |
| 训练条数据来源 | 直接读当前 `state.standings` 的我的行 + 当前 `qojJobs` + `#btnEditorial` 可见性 | 自己再算一次排名/罚时；或在条内缓存计数 | 避免出现与榜单不一致的第二套数字；切换模式/筛选/封榜自动一致 |
| 提示承载 | 一个 `VPNotices` 队列 + 自适应宿主：无浮层用 `#noticeRail`，抽屉打开用 `#drawerNotice`，模态框打开用该模态框的 `.modal-notice`；`toast()` 保留为兼容入口 | 继续 fixed 在右下角；只把成功提示移走、错误仍遮挡；每个位置各写一套 timer | 统一去重/排队/计时/撤销；任何宿主切换都不会丢提示或动作；不覆盖榜行或弹窗按钮 |
| 复盘摘要 | `VPRecap.build()` 从当前 `state.standings` / `view` 派生，按 `standings` 对象身份缓存；不保存快照 | 单独保存一份摘要数据；单独复制罚时计算 | 摘要随筛选、模式、结束状态自然更新；不产生第二套公式或陈旧数据 |
| 视觉 | 先在现有 CSS 变量上加角色 token（`--surface-*`、`--text-*`、`--focus-ring` 等），只改本计划的组件；色值由 M0-2 实测对比度后填入 | 全站改版/新设计系统目录；直接拍一套固定颜色 | 小步、可回退、可测量；不在主观色值上反复改稿 |
| 基准 | `tools/bench-ux.js`（仅开发用，CDP + 现有 `server.js` + 固定 fixture / 固定种子合成数据）；基线记录落 `docs/` | 手动秒表；在页面内加可视化调试面板 | 可复跑、可对比、不新增用户界面；3000 队只作触发依据 |

## 3　需求与验收口径

### 3.1　功能需求

| 编号 | 方案必须满足的要求 | 来源 |
| --- | --- | --- |
| FR-UX-01 | 359 队典型场与 3000 队合成场有可复跑的性能基线；1×/1.25×/1.5× 与两个 CSS 视口有视觉基线；记录环境、数据 hash、样本数和差异 | M0-1、M0-2 |
| FR-UX-02 | 收敛装饰、统一表面层级/圆角/间距/强调色；保留品牌、深色和语义色；次要文字对比度 ≥4.5:1（大字号 ≥3:1），焦点可见，支持 reduced motion，图标按钮可读，状态不只靠颜色 | V-1、V-2 |
| FR-UX-03 | 非阻断成功/信息/撤销提示不覆盖主榜行、抽屉内容、弹窗按钮；错误与成功分层；同文去重、普通通知最多同时显示 2 条（带动作的撤销固定可见）；8 秒撤销不依赖抽屉常开，连续删除重置计时 | U-1 |
| FR-UX-04 | 记录提交始终一步可达；抽屉内的记录按钮保持 primary；修改队名/学校、选择参照队伍降为次级但不删；数据源首屏先选榜/填榜，QOJ 关联默认折叠且保留全部能力 | U-2 |
| FR-UX-05 | 训练条始终显示我 / 名次 / 过题 / 罚时 / 当前待办；数值与当前榜单一致；点击跳到我的行；窄屏可收起；无队伍、无记录、搜索隐藏、官方筛选、封榜、多任务优先级均有确定行为 | U-3 |
| FR-UX-06 | 已结束后显示可折叠复盘：总过题/总罚时、各题首次 AC 与失败次数、CE 次数、罚时构成、当前口径与 3 小时折算参考、我的名次变化；不遮挡查看题解和继续复盘，不改变榜单/会话 | F-1 |
| FR-UX-07 | 只有 F-1 稳定后才考虑本地文本/图片导出；不引入服务端、分享链接或上报；不计入基础承诺 | F-1a（可选） |
| FR-UX-08 | 性能包只在 M0 基线与阶段 1/2 观察同时命中触发规则后启动；未命中不预写实现 | 阶段 3 |
| FR-UX-09 | 现有返回/键盘/焦点/`prefers-reduced-motion` 语义和 7 组回归不退化；无新的阻断式弹窗 | 阶段门槛 |

### 3.2　非功能需求

| 编号 | 约束或指标 |
| --- | --- |
| NFR-UX-01 | **单一数字源**：训练条和复盘展示的总过题、总罚时、名次与 `state.standings` 同源；只有 CE 次数按 F-1 口径从 `view.byTeam` 另数；禁止第二套罚时公式 |
| NFR-UX-02 | **不改用户数据**：新功能对 `localStorage` 只读；不写新键；不改已有 schema |
| NFR-UX-03 | **轻量离线**：零运行时依赖；新界面不新增 fetch/API；基准脚本只在本机开发使用 |
| NFR-UX-04 | **不拖热路径**：不改变 `renderBoard` 的行缓存/复用策略；训练条渲染幂等且按签名短路；复盘只处理已结束状态 |
| NFR-UX-05 | **可测试**：三个新模块纯逻辑可由 Node 直接调用；DOM 行为用 `test-app.js` 的 VM 桩或真实浏览器矩阵验证；基准脚本可重复 |
| NFR-UX-06 | **可回退**：每项改动可独立 revert；不迁移数据；索引、样式和脚本新增可整体移除 |
| NFR-UX-07 | **可读的错误**：错误说明发生了什么、下一步做什么；非阻断提示可自动消失，但阻塞性错误留在当前模态框/状态行内，不被遮罩隐藏 |

## 4　总体技术方案

### 4.1　总体结构

```text
index.html / assets/style.css
  │  DOM: #myBar  #recap  #noticeRail  #drawerNotice  .modal-notice
  ▼
assets/app.js（状态协调；不另算排名）
  ├─ renderBoard() ─► state.standings ─► renderMyBar()
  │                                 └──► renderRecap()（仅 finished）
  ├─ toast()/notify() ─► VPNotices 队列 ─► renderNotices(当前宿主)
  ├─ 我的训练条事件：跳行 / 待办 / 折叠
  └─ window.VPApp（调试与测试入口，只增不改旧字段）
        ▲                         ▲                         ▲
assets/trainingbar.js      assets/recap.js          assets/notice.js
（纯派生：待办与数值）      （纯派生：复盘模型）      （纯队列：去重/TTL/动作）

tools/bench-ux.js（仅开发）─► server.js（现有）─► headless Edge + CDP
```

图中三个新模块都只是被 `app.js` 调用的纯逻辑，不接触 DOM、网络、计时器或持久化；`app.js` 仍是唯一协调层。数据流向单向：`state → 纯模块 → 展示`。

### 4.2　文件与模块变更地图

| 文件 | 变更 | 说明 |
| --- | --- | --- |
| `assets/trainingbar.js`（新） | 新增 UMD 模块 `VPTrainingBar` | `derive(input)` 把训练条输入变成 `{teamName, rank, solved, penalty, todo}`；无 DOM、无存储 |
| `assets/recap.js`（新） | 新增 UMD 模块 `VPRecap` | `build(input)` 从 `standings`/`view` 派生复盘模型；复用 `VP.computeStandings` 计算名次序列；不修改输入 |
| `assets/notice.js`（新） | 新增 UMD 模块 `VPNotices` | `create({ now, setTimeout, clearTimeout, onChange })`：按 key 去重、排队、TTL、动作保留；不读 DOM |
| `assets/app.js` | 修改 | 替换 `toast()` 实现；新增 `notify()`/`renderNotices()`/`renderMyBar()`/`renderRecap()`/`jumpToMyRow()` 等；把撤销逻辑改为调用 NoticeCenter 动作；移除抽屉内 undo banner；数据源 QOJ 折叠的摘要同步；我的队伍次级入口；补充 `VPApp` 调试导出（只增） |
| `index.html` | 修改 | `assets/` 新脚本引入顺序；新增 `#myBar`、`#recap`、`#noticeRail`、`#drawerNotice`、各 `.modal-notice`；数据源 QOJ 块包进 `<details>`；移除旧 `#toasts` 节点（`toast()` JS API 不变） |
| `assets/style.css` | 修改 | 角色 token 与焦点/动效规则；`.app` 改纵向布局；`.mybar`、`.recap`、`.notice-rail`、`.drawer-notice`、`.modal-notice`、`.mt-more`、`.data-qoj` 样式；按 V-1 清单收敛装饰 |
| `tools/bench-ux.js`（新，仅开发） | 新增 | 无 npm 依赖的性能基准/截图辅助脚本；用现有 `server.js` 与 headless Edge CDP；输出 JSON/记录 |
| `tools/test-trainingbar.js`、`tools/test-recap.js`、`tools/test-notice.js`（新） | 新增 | 纯函数断言；加入 `tools/test-all.js` 的 `tests` 数组；原 7 组不变 |
| `tools/test-app.js`、`tools/test-ui.js`、`tools/test-static.js` | 追加断言 | U-1/U-2/U-3 集成与静态结构；只追加、不删旧断言 |
| `docs/DEVELOPMENT.md`、`README.md`、帮助文案 | 按实际变化更新 | 文件结构、测试命令、新用户可见入口（如训练条/复盘）的说明；不写未实现的功能 |

**不修改**：`assets/core.js` 的计算公式、`assets/records.js` 的存储结构、`assets/data.js`/`qoj.js`、`server.js`、`qoj-cdp.js`、`tools/launcher/Host.cs`。`server.js` 仅作为现有静态服务被 `bench-ux.js` 启动，不新增路由。

### 4.3　状态字段与刷新入口

新增到 `state` 的只有两个不持久化的展示偏好：

| 字段 | 初值 | 生命周期 |
| --- | --- | --- |
| `state.myBarCollapsed` | `false` | 仅内存；`applyPayload()` 载入新比赛时复位为 `false`；刷新后回到默认展开 |
| `state.recapOpen` | `true` | 仅内存；`applyPayload()` 与 `restart()` 复位为 `true`；切换模式但仍在已结束时保持当前展开状态 |

其余运行时对象放在 `app.js` 闭包内：`noticeCenter = VPNotices.create(...)`、`recapCache = { standings, view, myTeamId, onlyOfficial, value }`。`state.lastDeleted` 与 `state.lastDeletedTimer` 沿用现有字段，不新增持久化。

刷新入口（幂等渲染；每次调用都可安全重复）：

| 触发 | 必须刷新 |
| --- | --- |
| `renderBoard()` 完成行更新之后（包括首次、重算、过滤/搜索后的路径） | `renderMyBar()`；若 `state.finished`，确保 `renderRecap()` 已按当前 standings 生成并显示 |
| `finish()` / `restart()` / `setMode()` 状态改完后 | `renderMyBar()`、`renderRecap()`（`finish()` 显示，`restart()` 隐藏，切模式后若仍 finished 则重算） |
| `updateEditorialBtn()` 的可见性签名变化（`editorialShown` 改变）后 | `renderMyBar()`（“查看题解”待办与 `#btnEditorial` 同一来源） |
| `saveQojJobs()`、`loadQojJobs()` 后 | `renderMyBar()`（待办优先级/计数） |
| `openModal` / `closeModal` / `openDrawer` / 关闭抽屉 | `renderNotices()`（提示宿主随顶层浮层切换，列表与计时不变） |
| `openDataModal()`、`pickBoard()`、`loadQojPicker()`、`applyQojForContest()` 中改变 `#dataQoj.value` 之后 | `syncDataQojSummary()`（只更新折叠摘要，不改原值） |

`renderMyBar()` 和 `renderRecap()` 都从当前状态重新计算展示模型；为避免每帧无效工作，各自用签名/对象身份做短路缓存。不得在 `tick()` 中额外加入未经过 `renderBoard()` 的独立全量计算。

## 5　关键设计

### 5.1　阶段 0：基准工具与基线记录

#### 5.1.1 `tools/bench-ux.js`（仅开发用）

- **运行方式**：Node 脚本；用 Node 内置 `http`/`child_process`/`WebSocket`（开发机 Node 24，仅开发工具，不是运行时依赖）。选择一个空闲端口，以 `PORT=<port>` 启动现有 `server.js`，等待 `/api/health` 返回 200；用临时 profile 目录启动 headless Edge（`--headless=new --remote-debugging-port=<free>`），通过 CDP 连接页面。
- **数据**：359 队用固定 `fixtures/icpc_50th_nanjing`（359 队 / 4075 提交 / 13 题 / 3 小时模式虚拟 180 分钟、封榜点 02:24:00）。3000 队由同一 fixture 结构按固定种子复制/改名、按比例扩充提交（约 3000 队 / 3.4 万提交），生成到本地临时 fixture 目录（如 `fixtures/_bench-3000/`，不入库）并在记录中写生成参数与数据 hash。
- **可复现场景 URL**（已存在）：
  - 训练中：`/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h&t=3600`
  - 封榜中：`...&mode=3h&t=9000`（02:30:00，晚于 02:24 封榜点）
  - 已结束：`...&mode=3h&t=10800`（03:00:00）
  - 面板状态：追加 `&panel=my` / `&panel=data` / `&panel=record` / `&panel=help`；`official=1` 为只看正式队伍。
- **测量方式**：CDP `Emulation.setDeviceMetricsOverride` 固定 CSS 视口与 `deviceScaleFactor`；`Runtime.evaluate` 执行固定动作脚本；
  - 安装 `PerformanceObserver({ entryTypes: ['longtask'] })` 记录 >50 ms 的次数、最长值、总时长；
  - 用 `requestAnimationFrame` 时间戳计算滚动/重绘帧间隔；用 `performance.now()` 或 `Performance.getMetrics` 的 `TaskDuration`/`ScriptDuration` 差值记录动作耗时；3000 队额外读 `performance.memory`（不可用时写 `null`）。
  - 每个动作重复 ≥20 次（加载可 10 次，3000 队代理指标 5 次），前 1 次预热；报样本数、中位数、p95、最大值；两轮复测中位数差 >10% 必须说明原因并重测。
- **操作脚本（首版固定，M0 可校准一次）**：

| 操作 | 脚本的起点 → 终点 | 主要指标 |
| --- | --- | --- |
| 加载 | 导航到场景 URL → `document.documentElement.dataset.ready === '1'` | 首屏可用时间、长任务、堆 |
| 切模式 | 点击 `#modeSeg button[data-mode="3h"]` 与 `full` 各一次，等待下一帧结束 | 每次切换耗时、TaskDuration、长任务 |
| 事件重绘 | 固定起点后的下 200 个提交时刻逐个调用 `VPApp._seekTo(t)` 并等下一帧（或等价固定脚本） | 每事件耗时 p50/p95、长任务 |
| 搜索 | 固定查询序列（队名、学校、无匹配、清空），设置 `#search.value` 并派发 `input` 事件，等下一帧 | 输入到下一帧耗时、长任务 |
| 滚动 | 在 `#boardWrap` 中按行高步进滚动 100 行（rAF 循环） | 帧间隔中位/p95、掉帧数、长任务 |
| 开/关抽屉 | 点击 `#btnMyTeam`、等待下一帧、再关闭；固定数次 | 处理耗时、长任务 |

输出为一个 JSON（建议 `docs/ux-baseline-2026-12-18.json`）和一份可读基线记录（`docs/ux-baseline-2026-12-18.md`）；记录至少包含：`date`、`machine`、`os`、`webview/edge version`、`commit`、`dirty`、`dataset`、`datasetHash`、`mode`、`viewport`、`dpr/zoom`、`runs`、`median`、`p95`、`max`、`longTaskCount`、`longTaskMs`、`heapMB`、`scriptVersion`。3000 队只作为触发依据，不拿它作常规体验验收。

#### 5.1.2 M0-2 视觉基线

- 截图矩阵：CSS 视口 `1440×900` 与 `926×768`；在每个视口下记录 `deviceScaleFactor` 1 / 1.25 / 1.5（另记录真实系统/浏览器缩放时的实际 CSS 视口）；页面状态为：首页空态、训练中主榜、封榜中主榜、已结束主榜（查看题解可见）、我的队伍抽屉、记录提交弹窗、数据源弹窗、帮助。每张图写到 `docs/ux-baseline-2026-12-18/`，文件名包含视口、缩放、状态，如 `1440x900-z150-mid.png`；记录中用表格登记 URL、时间点、搜索词、只看正式队伍、DPR、commit。
- 对比度：按计划书 v2 约定的“实际字号 + 实际背景最坏合成色”计算；先记录，不先改颜色。文字与背景值记录在基线记录中，供 V-1/V-2 使用。
- 设计裁决：从走查结果选至多 3 项最影响“找时钟、找自己、看懂操作”的问题，写清“哪里 / 影响谁 / 改什么 / 归 V-1、V-2、U-1、U-2、U-3 哪个工作项”；V-1 token 方向在此冻结。

### 5.2　V-1：视觉 token 与减噪

#### 5.2.1 token 组织

在 `:root` 现有变量之下补一组**角色 token**（不改旧名，新增规则引用新名；M0-2 决定最终色值）：

| 角色 token | 来源 / 用途 |
| --- | --- |
| `--surface-0` / `--surface-1` / `--surface-2` | 页面底 / 面板 / 悬停面；现对应 `--bg`/`--bg-2`、`--panel`、`--panel-2` |
| `--text-primary` / `--text-secondary` / `--text-tertiary` | 现对应 `--text`、`--text-dim`、`--text-mute`；用于按层级给颜色，M0-2 必须校验对比度 |
| `--line-strong` / `--line-subtle` | 现对应 `--border`、`--border-soft` |
| `--surface-raised` | 弹窗、抽屉、空态卡片；只在覆盖/浮起场景使用 |
| `--shadow-overlay` | 只给抽屉/弹窗等覆盖层；主榜行不再加阴影 |
| `--focus-ring` | 新的可见焦点环颜色（例如取现 accent 的较亮值，M0-2 实测） |
| `--dur-fast` / `--dur-base` | 120 ms / 180 ms 量级的控件过渡；受 reduced motion 覆盖 |
| `--radius-sm` / `--radius-md` | 小控件与卡片；沿用现有 `--radius-sm`/`--radius`，不再新增同义值 |

#### 5.2.2 减噪清单（只改装饰，不改数据含义）

| 位置 | 当前噪声（见 `style.css`） | 目标 |
| --- | --- | --- |
| `.topbar`、`.topbar::after` | 两层 radial + linear 渐变、多层阴影、底部四色渐变条 | 一层低对比底色 + 1px 边框/底线；移除彩色 `::after`；品牌气球与文字保留 |
| `.brand-text strong` / `.clock-main` 等 | 渐变文字、亮色光晕 | 纯色 `--text-primary`；时钟保留等宽数字；不靠发光抢注意力 |
| `.play-btn` | 多层 radial 渐变、外阴影、内高光 | 单一 `--surface-2` 背景 + 1px 边框 + 少量 hover；播放/暂停的图标语义不变 |
| `.badge-freeze` 等状态 badge | 无限 `pulse` 动画与额外 box-shadow | 保留语义色和文字；去掉常驻脉冲（封榜由徽标文字和倒计时表达） |
| `.empty-card` / `.resume-card` / `.modal` / `.drawer` | 渐变背景 + 大阴影叠用 | 统一 `--surface-raised` + 单层 `--shadow-overlay`；不再多层叠加 |
| `.btn.primary` | 渐变填充 | 单一强调色填充；作为页面唯一 primary 语义；hover 仅改亮度 |
| `.cell.ac.first`、`.qoj-dot.on` | 发光/多层 ring | 保留语义色和 ring 表达一血/在线；去掉外发光 |

所有语义色（AC 绿、WA 红、封榜黄、奖牌金银铜）仍保留；被强调的数字仍用等宽字体并补 `font-variant-numeric: tabular-nums`（时钟、名次/罚时、训练条、`.dt-stat b` 等）。M0-2 未支持的改动先记录，不顺手扩大清单。

### 5.3　V-2：可读性、焦点、动效与标签

- **键盘焦点**：为 `button`、`a[href]`、`input`、`select`、`textarea`、`[tabindex]` 统一增加 `:focus-visible` 规则（`outline: 2px solid var(--focus-ring); outline-offset: 2px;`）。现有 `.search input:focus`、`.field input:focus` 等规则里由 `box-shadow` 模拟的焦点统一改/补为可见 outline；删除不加区分的 `outline: none`（保留鼠标点击无 outline、键盘可见的正常 `:focus-visible` 语义）。弹窗关闭后把焦点还给打开它的按钮（`openModal()` 记 `document.activeElement`，`closeModal()` 恢复）；如果现有 `bindModalDismiss()` 已有焦点处理则沿用同一函数，不重复加监听。
- **减少动效**：增加 `@media (prefers-reduced-motion: reduce)`，把非必要过渡/动画（`.modal-in`、`.toast-in`/新 notice 出现、`.drawer` 过渡、`.badge-freeze` pulse、`.play-btn:active` 缩放、训练条跳行高亮）降为瞬时或 0.01 ms；加载文字/状态仍可读。`jumpToMyRow()` 在 reduced motion 下用 `scrollIntoView({ block: 'center', behavior: 'auto' })`。
- **可读标签**：给没有可见文字的按钮加 `aria-label`（`title` 保留作鼠标提示）：`#btnPlay`（“播放”/“暂停”，随状态更新）、`#btnHelp`（“快捷键与说明”）、`#drawerClose`（“关闭抽屉”）、各 `[data-close]` 弹窗关闭（“关闭”）、动态生成的 `[data-delrun]`（“删除 <题号> 的记录”）、`[data-editrun]`（“编辑 <题号> 的记录”）、`[data-dismissjob]`（“放弃跟踪这份提交”）。有文字按钮不再重复加会覆盖原意的 label。
- **状态不只靠颜色**：保留现有 AC/失败/封榜/判题中的数字、`−N`、`?`、`…` 以及文字标签/图例；V-2 走查在灰度/色弱视角下确认仍能区分；需要时给单元格补 `aria-label`（“A 题通过，用时 35 分钟，失败 1 次”等），不改视觉语义。
- **不改键盘语义**：不改变已有空格/方向键/Home/End/Esc 逻辑；新按钮用原生 `<button>` 并只处理 `click`，不再加自定义 keydown 空格处理；弹窗内焦点不逃逸到主榜。

### 5.4　U-1：非阻断提示、错误分层与 8 秒撤销

#### 5.4.1 通知模块 `assets/notice.js`

UMD 导出 `VPNotices`（不访问 DOM）：

```text
create({ now?, setTimeout?, clearTimeout?, onChange? }) -> center
center.push(input) -> id
  input = { id?, key?, kind: 'ok'|'info'|'error', text, ttlMs?, action?: { label, onRun }, onExpire? }
center.dismiss(id), center.clear(), center.active()
```

- 默认 `ttlMs`：`ok` / `info` 3200 ms，`error` 6000 ms；`ttlMs: 0` 表示不自动消失（仅给“本机存储写入失败/记录损坏”这类需要用户处理的错误）；撤销使用 8000 ms。
- 相同 `key`（缺省 `kind + '\u0000' + text`）在存活期内只保留一条：更新文本与到期时间，不新增 DOM，不重启已消费的动作；不传 key 的调用仍会按同文去重。
- 普通通知（无 action）同时最多显示 2 条；多余进入 FIFO 队列，前一条到期/关闭后补位。**带 action 的通知立即显示、不排队、不占普通通知的 2 条名额**（其存在本身就是一个可见操作）；同 key 的 action 通知再次 push 时原位替换并重置计时。普通通知和被排队条目的 TTL 从进入 active（真正显示）时开始计时，避免排队期间悄悄过期；`onChange()` 在入队、合并、到期、关闭、动作触发后调用，由 `app.js` 负责把 `active()` 渲染到当前宿主。撤销通知不受排队影响，其 8000 ms 与 `state.lastDeleted` 的 8 秒 timer 在删除当下同时起算。
- `action.onRun` 存在时，渲染为 `button.notice-action`（文字用 `action.label`）；点击时先调用 `onRun()`，若它没有抛错再 `dismiss(id)` 并触发一次 `onChange`。没有 DOM 依赖，所以宿主切换不影响动作。

#### 5.4.2 宿主与 DOM

| 情况 | 宿主 | 说明 |
| --- | --- | --- |
| 无模态框、无打开的抽屉 | `#noticeRail` | 放在 `.app-foot` 内、`.statusbar` 之上，是布局流中的一条；`hidden` 时高度 0；绝不用 `position: fixed` 覆盖主榜 |
| 抽屉打开 | `#drawerNotice` | 放在 `aside.drawer` 内、`.drawer-head` 之后，是 `renderMyTeamDrawer()`/`renderTeamDrawer()` 不会重写的静态节点；不覆盖抽屉内容 |
| 模态框打开 | 顶层 `.overlay .modal-notice` | 每个 `.modal` 在 `.modal-head` 后放一个 `<div class="modal-notice" role="alert" hidden></div>`；垫在遮罩之上、模态框内部，不盖住按钮 |

`app.js` 保留 `toast(msg, type, opts)` 的函数名字，供现有约 60 个调用点不改就能工作：它把 `type` 映射为 `kind` 并 `center.push({ text: msg, kind, ...opts })`。新增 `notify(input)` 给需要 `key`/`ttlMs`/`action` 的调用。`renderNotices()` 根据当前顶层浮层选宿主，把 `center.active()` 生成：`<div class="notice notice-ok|info|error"><span>...</span><button data-notice-action="id">撤销</button></div>`；所有宿主共用同一个 `click` 委托（`[data-notice-action]`），不逐条绑定闭包。`openModal`/`closeModal`/`openDrawer`/`closeDrawer` 后调用 `renderNotices()`，通知会自动搬到新宿主，TTL 不重置。

旧 `#toasts` 节点与 `.toasts`/`.toast` 样式移除；`.notice-rail` 的样式在普通文档流内（`display:flex; flex-wrap:wrap; gap:8px; padding:6px 18px; border-top:1px solid var(--line-subtle);`），不设 fixed、不设高于 `overlay` 的 z-index。

**错误分层**：

- 阻塞性错误（需要用户处理才能继续）留在发生位置：数据源加载错误继续用现有 `#loadStatus` / `#loadStatusLocal`；记录弹窗校验（未选题、时间非法、QOJ 记录不可编辑等）经 `toast(err)` 进入该弹窗的 `.modal-notice[role=alert]`，被打开遮罩的模态框直接看到；编辑题解/打开链接等服务不可用提示去 `#noticeRail`。
- `reportStorageError` 与 `reportRecordsCorrupt` 改走 `notify({kind:'error', key:'storage-error'|'records-corrupt', ttlMs:0})`，不自动消失、不因其他成功提示被挤掉；同一 key 合并。
- 成功/信息提示不再抢占视觉；同一次操作只保留一个主要结果提示（如加载后不再连续弹两个成功提示时，先合并为一个带场次与队伍的句子，或留到后续文案优化项，不新增重复）。

#### 5.4.3 8 秒撤销的新位置

1. 从 `renderMyTeamDrawer()` 的模板中删除 `undo-banner` / `#myUndoDelete`（`app.js:1090–1093`）、`[data-delrun]` 的 inline 内插删除提示（`app.js:1166`）与 `#myUndoDelete` 的点击绑定（`app.js:1175–1187`）。
2. 把删除逻辑抽成具名函数（建议 `deleteMyRun(runId)`、`undoLastDeleted()`）：

```text
deleteMyRun(runId):
  找到记录 idx；splice(idx, 1)
  state.lastDeleted = { key: state.key, record, index: idx }
  clearTimeout(state.lastDeletedTimer)
  state.lastDeletedTimer = setTimeout(() => { state.lastDeleted = null }, 8000)
  rebuildView(); saveMy(); renderBoard(true); 若抽屉是 my 则 renderMyTeamDrawer()
  notify({ kind:'info', key:'undo-delete', ttlMs:8000,
           action:{ label:'撤销', onRun: undoLastDeleted } })

undoLastDeleted():
  若 !state.lastDeleted 或 key 不匹配则 return
  清 timer；在 index 处插回；清空 lastDeleted
  rebuildView(); saveMy(); renderBoard(true); 若抽屉是 my 则 renderMyTeamDrawer()
  toast('已撤销删除', 'ok'); （撤销通知由中心在动作成功后自动 dismiss）
```

3. 通知中心把 `undo-delete` 存为带动作的通知，不管宿主是抽屉还是 `#noticeRail`。关闭抽屉只改变渲染宿主，`state.lastDeleted`、timer、通知都还在，8 秒内仍可撤销；再次删除时同 key 的通知被替换且 timer 重置为 8 秒；到点 `state.lastDeleted` 清空、通知自动消失。切换比赛时旧 `lastDeleted.key` 不匹配当前 `state.key`，撤销不生效（现有保护保留）。

### 5.5　U-2：操作主次与数据源渐进披露

- **记录提交始终一步可达**：新增的训练条待办 `kind==='record'` 直接调用 `openRecordModal()`（未设置 `state.myTeam` 时先 `openMyTeam()`）。抽屉里的 `#myRecord` 仍保持 `.btn.primary`，不改 id；第一次使用仍能从「我的队伍」创建训练者并记录。
- **次级设置**：`renderMyTeamDrawer()` 中把 `#myChange`（修改队名/学校）与 `#myReference`（选择参照队伍）包在 `<details class="mt-more"><summary>更多设置</summary>…</details>` 内（或同等语义的次级区域），保留原 id 与事件绑定；`myQoj` 仍在主行走。参照队伍已选时，摘要行或邻近文字继续显示“只读参照：…”，不能因折叠而消失。展开状态不需要跨渲染保持。
- **数据源**：在 `index.html` 把现有 `.qoj-contest` 三控件 `#dataQoj`、`#btnDataQojDetect`、`#btnDataQojPick` 以及它的 `.field-hint` 整体包进 `<details class="data-qoj" id="dataQojDetails">`，`<summary>` 文案“关联 QOJ（可选）”，旁边放 `#dataQojSummary`（默认“未关联”）。`details` 默认不带 `open`，即默认折叠；展开后所有原控件、搜索结果、选择器和事件逻辑不变。

```html
<details class="data-qoj" id="dataQojDetails">
  <summary>关联 QOJ（可选）<span id="dataQojSummary" class="data-qoj-summary">未关联</span></summary>
  <!-- 原 .qoj-contest 控件与 field-hint 原样放这里 -->
</details>
```

- 新增 `syncDataQojSummary()`：读 `#dataQoj.value.trim()`，空则“未关联”，非空则显示其短形式（如“#4597”或链接末尾，不超过约 40 字符并用 `title` 保留全文）；在 `openDataModal()`、`pickBoard()`、`loadQojPicker()` 选中比赛、`applyQojForContest()` 清空/写入后调用。`openDataModal()` 仍先把当前比赛 QOJ 值填入 `#dataQoj`，该值参与“回填当前比赛”的现有判断（`app.js:1457–1462`、`1521–1541`）不变。
- 保留现有流程：`QOJ 设置比赛` 时 `state.dataReturnToQoj` 仍使数据源关闭后回到 QOJ 并刷新映射；从榜单列表选择后带出之前关联 QOJ 的 toast/值逻辑不变。`test-static.js` 中已有的结构断言必须继续通过。

### 5.6　U-3：“我的训练条” MVP

#### 5.6.1 DOM 与布局

`index.html` 在 `.filters` 之后、`main.board-wrap` 之前加入：

```html
<section class="mybar" id="myBar" hidden aria-label="我的训练条">
  <button type="button" class="mybar-jump" id="myBarJump" aria-label="我的训练条，跳到我的行">
    <span class="mybar-team" id="myBarTeam">我</span>
    <span class="mybar-stat"><span>名次</span><b id="myBarRank">—</b></span>
    <span class="mybar-stat"><span>过题</span><b id="myBarSolved">—</b></span>
    <span class="mybar-stat"><span>罚时</span><b id="myBarPenalty">—</b></span>
  </button>
  <button type="button" class="mybar-record" id="myBarRecord">记录提交</button>
  <button type="button" class="mybar-todo" id="myBarTodo" hidden>待办</button>
  <button type="button" class="mybar-toggle" id="myBarToggle" aria-expanded="true" aria-label="收起我的训练条">收起</button>
</section>
```

把 `.app` 从固定 5 行 grid 改为纵向 flex（`display:flex; flex-direction:column; height:100vh; min-height:0`），`.board-wrap` 保持 `flex:1 1 auto; min-height:0; overflow:auto`。这样新增/隐藏 `#myBar`、`#recap` 和 `.app-foot` 的不同高度不会靠 `nth-child` 错位。`.mybar` 高约 40 CSS px，不换行（队名 `min-width:0`、超出 ellipsis），`hidden` 时完全不占位。**折叠只由用户点击 `#myBarToggle` 控制**：反转 `state.myBarCollapsed` 后 `#myBar` 加/去 `.collapsed`，隐藏 `.mybar-stat` 三项，**保留队名、常驻的记录按钮、待办按钮和展开按钮**；`aria-expanded`/`aria-label` 始终反映真实折叠状态。resize 不自动改写这个状态。≤760 CSS px 时只用 CSS 收紧 gap/padding，并隐藏 `.mybar-stat` 里的“名次/过题/罚时”标签文字（数值仍显示）；若用户手动收起，仍以 `.collapsed` 为准，展开后恢复完整显示。926×768 硬门槛视口下必须完整单行显示全部字段。

#### 5.6.2 纯派生模块 `assets/trainingbar.js`

```text
VPTrainingBar.derive({
  hasTeam, teamName,
  myRow: { rank, solved, penalty } | null,
  finished, hasEditorial,
  jobs: [{ state }]           // 调用者只传 contestKey === state.key 的任务
}) -> {
  teamName, rank, solved, penalty,
  todo: { kind, count, label }
}
```

待办优先顺序（固定，代码与测试共用）：

1. 无我的队伍：`setup`（“设置我的队伍”）。本条的其它字段显示 `—`。
2. `needs_review` / `submit_error` 合计 >0：`review`，label `待核对 N`。
3. `prepared` >0：`submitting`，label `提交中 N`（提交在途；现有 `loadQojJobs` 会把加载到的 `prepared` 转成 `needs_review`，沿用该行为）。
4. `retry_wait` >0：`retry`，label `暂时查不到 N`。
5. `polling` >0：`judging`，label `评测中 N`。
6. `finished && hasEditorial`：`editorial`，label `查看题解`。
7. 其余：`record`，label `记录提交`。

`hasEditorial` 由 `app.js` 传 `!document.getElementById('btnEditorial').hidden`（与现有按钮同一状态），不在模块内重新判断 QOJ 链接；`app.js` 在 `updateEditorialBtn()` 的签名变化后刷新训练条。`jobs` 只取当前比赛的 `qojJobs.filter(j => j.contestKey === state.key)`；其他比赛的任务不计入。数值直接取 `state.standings.rows.find(r => r.team.id === state.myTeamId)`，不另算。无我的队伍时显示“未设置我的队伍”；有队伍无记录时仍显示真实行（0 过 / 0 罚 / 实际名次）。

#### 5.6.3 渲染与交互

- `renderMyBar()`：无 `state.dataset` / `state.view` 时 `#myBar.hidden=true`；否则取（当前 `state.standings` 中我的行）、选择 `hasEditorial`，调 `VPTrainingBar.derive()` 写入各节点并解除 hidden。签名（`teamName|rank|solved|penalty|todo.kind|todo.count|hasEditorial|collapsed|hasTeam`）不变时直接 return，避免每次播放帧重写 DOM。无队伍时给 `#myBar` 加 `.no-team`（数字显示 `—`），其余仍单行。
- **`#myBarRecord` 常驻**：独立于 `#myBarTodo` 的优先级。`hasTeam` 时显示，点击直接 `openRecordModal()`；没有我的队伍时隐藏（由 `#myBarTodo` 显示“设置我的队伍”）。`state.myBarCollapsed` 只隐藏统计，不隐藏记录按钮和待办，因此“记录提交始终一步可达”。
- **`#myBarTodo` 只在待办不是默认 `record` 时显示**：`todo.kind` 为 `setup` / `review` / `submitting` / `retry` / `judging` / `editorial` 时显示对应 label；`todo.kind === 'record'` 时隐藏（由常驻 `#myBarRecord` 承担“记录提交”）。`runMyBarAction(kind)`：`setup` → `openMyTeam()`；`record` → `openRecordModal()`（无队伍先设置）；`editorial` → `openEditorial()`；`review` / `submitting` / `retry` / `judging` → `openMyTeam()` 后把抽屉滚到 `renderPendingJobsHtml()` 新增的 `#pendingJobsSection`（无任务时 drawer 自身可滚动到列表）。不改 QOJ 任务状态，不触发重试。
- 跳到我的行 `jumpToMyRow()`：`state.myTeam` 为空时 `openMyTeam()`；否则若 `state.search` 非空，清空 `els.search.value` 与 `state.search` 并 `renderBoard(false)`（`只看正式队伍` 不变）；取 `state.rowCache.get(state.myTeamId)` 的 `tr`，`tr.scrollIntoView({ block:'center', behavior: reduced ? 'auto' : 'smooth' })`，给行临时加 `.jump-target` 并在约 1.2 秒后移除（用 `state` 外闭包 timer，避免叠多个）。若该行不在当前筛选后的榜单（理论上独立训练者被强制 official，不会发生），回退为 `openMyTeam()`，不静默改筛选。
- 折叠点击 `#myBarToggle`：反转 `state.myBarCollapsed`，`renderMyBar()`，同步 `aria-expanded` 和 `aria-label`；不写 `prefs`。
- `#myBar` 不加 `aria-live`（排名/罚时随播放变化，逐事件播报会吵）；`#myBarJump` 的 `aria-label` 用文本摘要（“我的队伍：我；名次 12；过题 4；罚时 231；跳到我的行”）。记录、待办和折叠是独立原生按钮，不嵌套；Enter/Space 由浏览器原生触发，不额外监听。
- 封榜/搜索/官方筛选：训练条只读当前 `state.standings`；搜索不重排，所以不随搜索词变化。封榜时自己可见口径由现有 `computeStandings` 决定，不额外揭示对手结果。

### 5.7　F-1：复盘摘要

#### 5.7.1 纯派生模块 `assets/recap.js`

```text
VPRecap.build({
  finished, standings, view, elapsedMs,
  myTeamId, myHasRecords, onlyOfficial,
  computeStandings?           // 默认 VP.computeStandings；测试可注入
}) -> null | {
  range: 'all' | 'official',
  empty: boolean,             // view.runs.length === 0
  totalSolved, totalPenalty,  // Σ row.solved / row.penalty
  acMinutes,                  // Σ AC 格 cell.minutes
  acFailedCount,              // Σ 仅 AC 格 cell.attempts（计入罚时的失败次数）
  failedCount,                // Σ 所有格 cell.attempts（含未过题格；仅展示）
  failedPenalty,              // acFailedCount * contest.penaltyMin
  ceCount,
  problems: [{
    index, label, solvedTeams,
    firstAcAtMs,              // standings.firstMap.get(index) 或 null（虚拟时刻）
    failedCount, ceCount      // 只对此题汇总
  }],
  slowestFirstAc: { index, label, atMs } | null,
  threeHourPenalty,           // Σ AC 格 (virtualMin + attempts*penaltyPer)
  threeHourDelta,             // threeHourPenalty - totalPenalty
  my: null | {
    teamId, name, rank, solved, penalty, hasRecords,
    rankTrack: [{ atMs, rank }]
  }
}
```

**口径与算法**（实现必须逐条对应，不能自行换一种“更合理”的统计）：

- **前置**：`!finished || !standings || !view` 返回 `null`；`standings.rows.length === 0` 也返回 `null`（无行不展示假摘要）。`empty` 为 `view.runs.length === 0` 时仍返回对象（总数为 0，UI 显示“本场还没有提交数据”，不把它说成真实成绩）。
- **范围**：直接用传入的 `standings.rows`（已按当前 `state.officialOnly` 过滤）；绝不再按搜索词过滤。`range = onlyOfficial ? 'official' : 'all'`，UI 在标题边显示“全部队伍 / 只看正式队伍”。
- **总过题 / 总罚时**：`Σ row.solved`、`Σ row.penalty`。不调整、不取整、不修正。
- **罚时构成**：`acMinutes = Σ(row.cells[p].state === 'AC' ? cell.minutes : 0)`；`acFailedCount = Σ(仅 state==='AC' 的格 cell.attempts || 0)`；`failedCount = Σ(所有格 cell.attempts || 0)`；`failedPenalty = acFailedCount * contest.penaltyMin`；须满足 `acMinutes + failedPenalty === totalPenalty`（对每一行都成立，合计也成立）。`failedCount - acFailedCount` 是未过题格上的失败，只展示、不进入罚时。**不能在 `failedPenalty` 里乘 `failedCount`**：没有 AC 的格并没有给 `row.penalty` 加失败罚时（`core.js` 只在有 AC 时累加 `wrong * penaltyPer`）。
- **各题**：`solvedTeams = 该题 state==='AC' 的行数`；`failedCount = Σ rows[r].cells[i].attempts`（不是只算 AC 行）；`firstAcAtMs = standings.firstMap.get(i)` 存在性判断（`0` 是合法值）；`firstAc` 用 `VP.fmtClock(firstAcAtMs)` 显示，时钟是当前时间轴（3 小时模式是虚拟钟面）。`slowestFirstAc` 取 `firstAcAtMs` 最大且有首次 AC 的一题，按题索引顺序打破平局并照实显示。
- **CE**：遍历传入的 `standings.rows`（保持 `onlyOfficial` 范围），用 `view.byTeam.get(row.team.id)` 的题提交数组统计 `r.t <= elapsedMs && r.st === 'CE'` 的条数；按题汇总、总计 `ceCount`。CE 不计罚时、不占格；摘要只说明“不计罚时、不占格”。不要把 CE 加进 `attempts`。
- **3 小时折算参考**：`threeHourPenalty = Σ(row, AC 格) [cell.virtualMin + (cell.attempts||0) * penaltyPer]`；`threeHourDelta = threeHourPenalty - totalPenalty`。这是唯一允许的附加参考值，只由既有 cells 计算；UI 必须标“仅参考，不参与排名”。`view.mode === 'full'` 时两值必须相等（测试断言 `threeHourDelta === 0`）；3 小时模式下正/负差都可以照实显示。
- **我的名次变化**：`myTeamId` 为空时 `my = null`。否则在 `standings.rows` 中找我的行（取 `rank/solved/penalty`，找不到时相应字段为 `null`）。`hasRecords` 传 `state.myRuns.length > 0`。若 `hasRecords` 为真且存在我的 AC 格：取 `myRow.cells` 中所有 `state==='AC'` 的 `cell.t`，与 `elapsedMs` 合并、去重、升序；对每个时刻调用 `computeStandings(view, t, false, { onlyOfficial })`，取我的 `row.rank`；只保留与上一个样本名次不同的样本（相邻重复合并）。这样 `rankTrack` 就是“我的 AC 入榜时刻 + 终局”的名次变化。无记录或无 AC 时 `rankTrack = []`，UI 显示“还没有我的记录 / 没有可比较的过题记录”，不生成变化。不得修改 `view`/`standings` 的任何字段。

**确定性测试不变量**：① `totalSolved === Σ row.solved`；② `totalPenalty === Σ row.penalty`；③ `acMinutes + failedPenalty === totalPenalty`；④ `failedPenalty === acFailedCount * penaltyPer` 且 `failedCount >= acFailedCount`；⑤ `threeHourDelta === 0` 当 `view.mode === 'full'`；⑥ `problems[i].firstAcAtMs === firstMap.get(i)`；⑦ `ceCount ===` 按范围内队伍、按题从 `view.byTeam` 数出的 CE 条数；⑧ 搜索词不影响输出；⑨ `onlyOfficial` 改变时不抛错且 `range` 正确；⑩ 输入对象深度不变（`JSON.stringify` 前后一致）。

#### 5.7.2 展示与交互

- `index.html` 在 `#myBar` 后、`main.board-wrap` 前加入：

```html
<section class="recap" id="recap" hidden aria-labelledby="recapTitle">
  <div class="recap-head">
    <h2 id="recapTitle">本场复盘</h2>
    <button type="button" class="btn tiny ghost" id="recapToggle" aria-expanded="true">收起</button>
  </div>
  <div class="recap-body" id="recapBody"></div>
</section>
```

- `renderRecap()` 仅在 `state.finished` 时 `VPRecap.build(...)`；将结果填进 `#recapBody` 的纯 DOM 模板（用 `esc()` 转义所有名称/标签，禁止拼未转义数据）。内容最少覆盖：`totalSolved / totalPenalty / acMinutes / acFailedCount / failedPenalty / failedCount / ceCount`；罚时构成必须写清“过题用时 + 计入罚时的失败罚时（仅过题格失败）= 总罚时”，未过题失败另列；逐题表（题号、首次 AC、该题失败次数、CE 次数、过题队数）；`slowestFirstAc` 一句“最慢的首次 AC：X 题 @ hh:mm:ss”；`threeHourPenalty / threeHourDelta`（仅 3 小时模式强调，完整模式可不展示）；`my` 名次变化（起点 `rankTrack[0]` 到终局 `my.rank`）。没有数据时显示“本场还没有提交数据”，不显示不存在的数据。
- 标题旁标注范围“全部队伍 / 只看正式队伍”。内容随 `state.standings` 对象身份/`onlyOfficial` 变化重算；切换模式后若仍 finished，会让 `renderBoard()` 产生新 standings，摘要按新模式重算（名次/首次 AC 用新的虚拟时刻）。不变更 `state.myRuns`、records、training、elapsed 或播放状态。
- 折叠：`#recapToggle` 点击切换 `state.recapOpen`，同步 `#recapBody.hidden` 与 `aria-expanded`/文本“收起/展开”；`restart()` 与新载入复位为展开。`finished` 为 false 时隐藏整个 `#recap` 并清缓存，不显示“即将结束”的假数据。
- 布局：`.recap` 是普通流内块，不是浮层；不遮 `.controls` 的 `#btnEditorial`，不影响“查看题解”点击；折叠为无主体时头部仍保留一行入口。`.recap-body` 不继承 `overflow: hidden` 截断交互按钮。

### 5.8　F-1a 与阶段 3 的边界

- **F-1a（可选）**：只有 F-1 稳定后才做。纯文本/图片由 `VPRecap.build()` 的输出 render 成本地内容；用浏览器 `Blob`/`navigator.clipboard`，不新增 fetch、服务端、分享链接、统计上报或依赖；不是阶段 2 的基础承诺与验收阻塞项。
- **阶段 3（条件性）**：本方案不实现 P-1/P-2/P-3。仅在 M0 脚本重跑/阶段 1/2 观察同时命中计划书 §3.4 的量化阈值时，再针对瓶颈立小方案（抽屉增量、`content-visibility` 试验、任务/对象生命周期），并要求前后同机同脚本对照；不命中只记录“观察，不投入”。不为性能包提前改 `app.js` 的渲染架构或引入虚拟滚动/Worker。

## 6　数据、兼容和回退

- **无存储迁移**：不新增 `localStorage` 键，不改变 `xcpciovp.prefs.v1`、`xcpciovp.my.v1`、`xcpciovp.records.v2`、`xcpciovp.training.v2`、`xcpciovp.qojPending.v2`、`xcpciovp.qoj.v1`、`xcpciovp.recent.v1` 的结构或值。M0 的基准脚本只在临时浏览器 profile/内存里操作，不污染用户数据；截图用独立 profile 或 `reset=1` 的 fixture。
- **保留旧接口**：`toast(msg, type)` 函数仍在 `app.js` 中以原签名工作；`window.VPApp` 旧导出（`state`、`applyPayload`、`renderBoard`、`_tick`、`_setPlaying`、`_seekTo` 等）不动，只增测试用导出（如 `_renderMyBar`、`_renderRecap`、`_notify`、`_deleteMyRun`、`_undoLastDeleted`）。
- **保留旧 DOM**：`#myRecord`、`#myChange`、`#myReference`、`#myQoj`、`#myUndoDelete`（被新通知取代，不再断言它；旧测试当前无引用）以外的所有现有 id 与 data 属性尽量保留；特别保留 `#dataQoj`、`#btnDataQojDetect`、`#btnDataQojPick`，只移入 `<details>` 改变布局层级。`test-static.js` 既有结构断言（含 QOJ 设置比赛、滑块键盘、`--board-min-width`、脚本顺序等）必须继续通过。
- **脚本顺序**：`index.html` 在 `core.js` 之后、`app.js` 之前加载新脚本。建议顺序：`core.js` → `records.js` → `data.js` → `qoj.js` → `trainingbar.js` → `recap.js` → `notice.js` → `app.js`；三者无互相依赖；`recap.js` 在 Node 测试可通过 `root.VP` 或 `require('./core.js')` 取 `computeStandings`。
- **回退**：每个工作项可独立 `git revert`。无数据迁移、无版本号改动、无 tag/发布。发布说明和帮助文档只在维护者确认发版时写实际变化；`docs/DEVELOPMENT.md` 的文件结构/测试说明随实现更新，旧的 2.0.0 工程方案书不改写。

## 7　可靠性、无障碍与异常处理

| 场景 | 负责处 | 必须的行为 |
| --- | --- | --- |
| 未加载比赛 / `state.standings` 为空 | `renderMyBar`、`renderRecap` | `#myBar`、`#recap` 均 `hidden`；不 throw、不显示 0 分假统计；空状态仍显示加载入口 |
| 尚未设置我的队伍 | 训练条、复盘 | 训练条显示“未设置我的队伍”+待办“设置我的队伍”；复盘 `my === null`，不编造名次变化，其余统计照常（按范围） |
| 已有我的队伍但无记录 | 训练条、复盘 | 训练条显示当前真实行（0 过 / 0 罚 / 实际名次，0 名次为真实空行显示）；复盘 `hasRecords=false` 时说“还没有我的记录”，不生成变化 |
| 搜索把我不在的行隐藏 | `jumpToMyRow` | 先清空搜索、重渲染，再滚动/高亮；`officialOnly` 等筛选不变；找不到行则回退打开我的队伍抽屉 |
| 勾选“只看正式队伍” | 训练条、复盘 | 从更新后的 `state.standings` 读我的名次/统计；复盘的 `range='official'`、标题标注；`rankTrack` 用同一 `onlyOfficial` 重算 |
| 封榜中 | 训练条、复盘 | 训练条只读现有 `computeStandings` 结果；不显示未揭晓的对手数据；复盘仍隐藏直到 `state.finished` |
| 到点结束（tick 或暂停时） | `finish()`、`renderBoard()`、`renderRecap()` | 无论从哪条路径结束都显示摘要；`restart()`/往回 seek/新载入则隐藏并清缓存；切换模式仍 finished 时用新视图重算 |
| 待查任务属于别场比赛 | `renderMyBar` 过滤 | 不进训练条计数；只显示 `contestKey === state.key` 的任务 |
| QOJ 多个同优先级任务 | `VPTrainingBar.derive` | 显示 `待核对 N` 等总数，不展开；点击去我的队伍抽屉待查区，不自动重试/放弃任务 |
| 无 QOJ/题解链接或题解还在查 | `updateEditorialBtn` 的 `hidden` + 训练条 | 与 `#btnEditorial` 同一可见性来源：按钮可见时 `#myBarTodo` 显示 `查看题解`（含正在查找/待重试；点击复用现有 `openEditorial()`，不额外调用 `ensureEditorial()`）；按钮不可见时按优先级回退，默认由常驻 `#myBarRecord` 承担记录提交 |
| 提示在抽屉/模态框/正常页之间切换 | `VPNotices` + `renderNotices` | 只换宿主，不重置 TTL/动作/顺序；8 秒撤销在抽屉关闭/重渲染后仍然可点 |
| 模态框内校验/操作失败 | 模态框 `.modal-notice` | 在遮罩内、当前模态框可见处显示，不被背景遮罩吞掉；不覆盖弹窗按钮；关闭后仍有效的通知迁回 rail |
| 存储写入失败 / 记录损坏 | `reportStorageError` / `reportRecordsCorrupt` | `ttlMs:0` 的常驻错误通知（同 key 合并），写明没保存什么、下一步；不冒充成功；其他比赛可继续读 |
| `prefers-reduced-motion` | CSS + 跳行 JS | 关闭非必要过渡/动画与平滑滚动；状态仍靠文字/边框可辨 |
| 窄屏 / 低高度 / 150% 缩放 | CSS `.mybar`、`.recap`、V-1/V-2 | 926×768 完整显示；更窄/用户折叠时保留一行入口；不产生覆盖；不挤掉榜单的横向滚动 |
| 连续点击跳行/折叠/撤销 | 事件处理 | `renderMyBar()` 幂等；跳行只留一个高亮 timer；重复删除覆盖旧 lastDeleted、重置 8 秒；无重复事件绑定（委托） |

## 8　验证与验收方案

### 8.1　自动测试

`tools/test-all.js` 继续逐组运行原 7 组；在 `tests` 数组追加三个新的纯逻辑脚本，不改旧脚本语义：

| 组 / 文件 | 覆盖 |
| --- | --- |
| `tools/test-trainingbar.js` | `VPTrainingBar.derive()`：无队伍→`setup`；`needs_review`+`submit_error` 计数合并；`prepared`→`submitting`（提交中 N）；优先级（setup > review > submitting > retry > judging > editorial > record）；同级多任务显示数量；`finished && hasEditorial` 才有 editorial；数字来自 `myRow`、无队伍为 null；不读取/不修改输入 |
| `tools/test-recap.js` | 用现有南京 fixture（359 队、4075 提交）和手写小 fixture：两种模式的总数/不变量 ①–⑩（`failedPenalty` 只用 `acFailedCount`；南京 fixture 断言 `failedCount > acFailedCount` 且未过题失败不进入罚时）；CE 不计入 attempts 且从 `byTeam` 数出；手动/QOJ 记录与导入提交混合时 `acMinutes + failedPenalty === totalPenalty`；完整模式 `threeHourDelta === 0`；3 小时参考值与手工计算一致；各题首次 AC 与 `firstMap` 一致；`slowestFirstAc`；`my` 名次序列（注入/复用 `computeStandings`）与“无记录/无 AC”空序列；`onlyOfficial` 与搜索词无关；不修改 `standings`/`view`；未结束/空数据返回 null |
| `tools/test-notice.js` | `VPNotices.create()`：同 key 更新不重复、默认同文去重；TTL 到期移除；普通通知最多 2 条显示、FIFO 补位且 TTL 从显示起算；带 action 立即显示、不排队、不占两名额；`ttlMs:0` 常驻；`onRun` 抛错不 dismiss；`dismiss/clear`；通过注入的假时间/计时器确定性测试（不依赖真实等待） |
| `tools/test-app.js`（追加） | 训练条绑定状态：`renderMyBar()` 无队伍/有队伍/搜索隐藏我的行时 `jumpToMyRow` 清搜索、`officialOnly` 名次来自新 standings；QOJ 任务的 `contestKey` 过滤；`deleteMyRun()` 在抽屉关闭后仍可 `undoLastDeleted()`；`renderNotices()` 宿主选择（rail/drawer/modal）；递归调用不重复绑定；现有“安静秒不重算/搜索不销毁行”断言保留 |
| `tools/test-ui.js`、`test-static.js`（追加） | `#myBar`/`#recap`/`#noticeRail`/`#drawerNotice`/`.modal-notice` 结构与 `aria-label`/`aria-expanded` 静态断言；新脚本在 `app.js` 之前、旧 `#toasts` 不再使用；数据源 `<details>` 仍含三个原控件 id；`#myRecord` 仍 primary；既有静态断言不改 |

注意：`test-app.js` 的 VM DOM 桩需要支持新元素与事件（可通过 `VPApp` 暴露的纯函数入口直接测状态，不为测试给生产代码加分支）；不要用静态断言替代真实浏览器的布局/对比度检查。

### 8.2　真实浏览器与人工复核

- 使用 §5.1.2 的 M0-2 矩阵：1440×900 与 926×768 CSS、缩放 100%/125%/150%，覆盖首页空态、训练中、封榜中、已结束、我的队伍抽屉、记录弹窗、数据源、帮助各一张对照；前后同条件比较。
- 新增浏览器行为必测：无队伍/无记录条；记录后条上数字与名次立即一致；勾只看正式队伍后名次一致；搜索隐藏我的行后点条能回到我的行；播放到结束出现复盘、切模式重算、往回 seek 隐藏、查看题解仍可点；删除后关抽屉立即撤销成功；抽屉重开后撤销入口仍在；连续删除只撤最近一条；模态框内“选一道题”等错误可见；Tab 聚焦各新按钮有可见焦点；`prefers-reduced-motion` 生效；空格/方向键/Esc/焦点返回无回归。
- 视觉门槛按计划书 v2：重要文字对比度达 M0-2 约定（大字号 3:1）；提示不覆盖正在查看的行/抽屉/弹窗按钮；没有新增阻断错误；主榜仍是视觉主角。
- 复核者最好独立、先不看实现说明；若由维护者自检，记录中明确写“自检”。

### 8.3　阶段门槛对应

- **阶段 0**：检查点 commit、基线 JSON/记录、两轮复测（中位差 ≤10% 或解释重测）、视觉矩阵与至多 3 项优先修改项齐全。
- **阶段 1**：上述 §8.1 全部通过 + 1440×900/926×768 无遮挡无溢出 + 对比度/焦点/动效/标签/状态可辨验收 + 3 秒找三样信息（从加载完并暂停的主榜开始，不看帮助、不用搜索） + 7 组旧回归和新增测试全绿。
- **阶段 2**：`VPRecap` 不变量与 fixture 断言通过；摘要不遮挡查看题解；无记录/未结束/切模式/筛选边界正确；不改变原始榜单与记录。
- **阶段 3**：仅命中触发规则后按 M0 同脚本前后对比；本方案不预写实现。

## 9　实施顺序、估算与职责

| 工作包 | 内容 | 主要文件（新增 + 修改） | 计划估算 | 完成门槛 |
| --- | --- | --- | --- | --- |
| WP0 M0 | 检查点、`bench-ux.js`、基线 JSON/记录、截图矩阵、冻结 token 方向 | `tools/bench-ux.js`、`docs/ux-baseline-2026-12-18.*`、截图 | 1.0 人日 | M0-1/M0-2 验收 |
| WP1 V-1 / V-2 | token、减噪清单、对比度/焦点/reduced motion/aria/状态非色 | `style.css`、`app.js`、`index.html` | 1–2 人日 | 阶段 1 视觉与无障碍项 |
| WP2 U-1 | `VPNotices`、rail/drawer/modal 宿主、`toast()` 改道、撤销移出抽屉 | `assets/notice.js`、`assets/app.js`、`index.html`、`style.css`、`tools/test-notice.js` | 0.5 人日 | U-1 行为与测试 |
| WP3 U-2 | 记录一步入口、次级设置折叠、QOJ 关联折叠与摘要同步 | `assets/app.js`、`index.html`、`style.css` | 0.5–1 人日 | U-2 行为与既有 QOJ 流程回归 |
| WP4 U-3 | `VPTrainingBar`、训练条 DOM/样式、跳行/待办/折叠 | `assets/trainingbar.js`、`assets/app.js`、`index.html`、`style.css`、`tools/test-trainingbar.js` | 1–1.5 人日 | U-3 行为与测试 |
| WP5 F-1（阶段 1 评审通过后） | `VPRecap`、复盘 DOM/样式、缓存与边界 | `assets/recap.js`、`assets/app.js`、`index.html`、`style.css`、`tools/test-recap.js` | 1.5–2.5 人日 | 阶段 2 门槛 |

与计划书 v2 一致：阶段 0 + 1 原始 4–6 人日（含 20% 缓冲 4.8–7.2）；阶段 0–2 合计 5.5–8.5（含缓冲 6.6–10.2）；F-1a 0–0.5 与阶段 3 的 1–2 人日不计入。先做 WP0 → WP1 → WP2/WP3 → WP4；每完成一项先跑 `node tools/test-all.js`；阶段 1 全部通过后单独评审，再决定是否进入 WP5。`V-1` 是视觉项前置；U-1/U-2 可独立推进；U-3 依赖 U-2 的记录入口，不做额外架构改造。

职责：主维护者负责实现、测试、基线、文档；试用复核者（或自检）按 §8.2 的黑盒清单走查；计划批准人按阶段门槛放行。发布说明、README/帮助只在真实变化后更新；不创建 tag，不发布，除非维护者另行确认。

## 10　风险、变更控制和结论

| 风险 | 缓解 |
| --- | --- |
| 训练条/复盘又造一套统计，数字与榜单不一致 | `VPTrainingBar`/`VPRecap` 只读 `state.standings`；不变量测试 ①–⑩；CE 唯一例外从 `view.byTeam` 另数；3 小时值标“仅参考” |
| 提示移动后模态框/抽屉里的关键错误看不到 | 自适应宿主：模态框内 `.modal-notice[role=alert]`、抽屉 `#drawerNotice`、页面 `#noticeRail`；存储/记录损坏用常驻错误；浏览器走查逐个确认 |
| 撤销移出抽屉后丢失或重复可用 | 状态留在 `state.lastDeleted` + 独立 timer；通知动作统一委托；抽屉关闭/重渲染仍有效；连续删除同 key 替换并重置 8 秒 |
| 训练条挤压榜单或窄屏溢出 | 40px 单行 + `.collapsed` 窄屏入口；1440×900 与 926×768 硬门槛矩阵；不在条内做图表或卡片 |
| 新逻辑/提示拖慢播放与搜索 | 纯函数只在状态变化时调用；训练条签名短路；复盘只对已完成状态按 standings 身份缓存；M0 对比 359 队 p95 不退化 |
| 视觉 tokens 越改越主观、反复返工 | M0-2 先冻结方向和至多 3 项优先问题；只在清单内改动；改动前后同截图对比；不换框架/大重构 |
| 测量噪声或被绿测掩盖 | `bench-ux` 固定环境/数据/hash/样本/两轮；10% 中位差门槛；3000 队仅触发依据；人工走查与自动测试分开记录 |
| 旧回归/旧接口被视觉改动连带破坏 | 保留 `toast()` 签名、原 id、`VPApp` 旧字段与 `core.js` 公式；7 组旧断言不改；每项可独立回退；无存储迁移 |

**变更控制**：本方案的服务基线是计划书 v2 与 [工程方案书（2.0.0）](engineering-solution-2026-12-18.md)；任何改变口径、存储、DOM id 或验收阈值的实现偏差，必须回到计划书修订并更新本方案和测试。范围之外的新视觉/新功能先记录，不进本轮。M0 阈值在基线记录中冻结后不得事后放宽。

**结论**：实施只需三块小纯逻辑模块和 `app.js`/`index.html`/`style.css` 的局部修改，不换框架、不改排名公式、不改用户数据结构。按 WP0 基线 → 阶段 1 精修 → 阶段 1 独立评审 → 阶段 2 复盘的顺序推进，可以在每天结束时保持可回归、可回退、可独立评审。

## 附录 A　现状核对（2026-12-18，编写本方案时）

| 位置 | 现状 | 对本方案的影响 |
| --- | --- | --- |
| `node tools/test-all.js` | 7 组全部通过 | 旧回归基线；新测试只追加 |
| `assets/app.js` `toast()`（约 35–47 行） | `#toasts` 右下 `position: fixed`、最多 4 条、3.2/6 秒自动消失、纯文本 | U-1 需替换其实现与宿主，保留函数名兼容约 60 个调用点 |
| `assets/app.js` `renderMyTeamDrawer()`（约 1080–1110、1166、1175–1187 行） | `#myRecord` primary 在抽屉内；8 秒撤销是抽屉 HTML 中的 `#myUndoDelete`；删除后有纯文本 toast | U-1 撤销移到通知动作；U-2 保留/补充记录入口；U-3 读取同一 `state.standings` |
| `assets/app.js` `renderBoard()`（约 800–900 行） | 搜索只设置 `tr.hidden`、不重算；`officialOnly` 改变会重算；`state.standings` 为当前快照；`renderKey` 缓存 | U-3/复盘直接读它；不重新实现排名 |
| `assets/app.js` `updateEditorialBtn()`（约 2223–2249 行） | 已结束后才显示 `#btnEditorial`；链接/扫描中/可点状态由它管理 | 训练条“查看题解”待办以 `#btnEditorial.hidden` 为唯一来源，不重复判定/请求 |
| `assets/app.js` `finish()`/`restart()`/`setMode()`（约 264–300、513–534 行） | `finish()` 设置 finished、elapsed=V、frozen=false；切换模式有 `wasFinished` 分支 | 复盘/训练条需在这些路径刷新；复盘隐藏/重算规则依此 |
| `assets/app.js` QOJ 待查任务（约 1958–2005 行） | 任务字段有 `contestKey`、`state`（`polling`/`retry_wait`/`needs_review`/`submit_error`）；状态文案在 `qojJobStateText()` | 训练条只统计 `contestKey === state.key`，按优先级选择；不自动改变任务状态 |
| `assets/core.js` `computeStandings()` | AC cell 保存 `{state, attempts, minutes, virtualMin, t, manual}`；CE 被跳过不进 `attempts`；自动提交用 `realTs` 的分钟，手动/QOJ 用 `t`；返回 `{rows,total,medals,firstMap}` | F-1 的数据口径与不变量按此定义；CE 从 `view.byTeam` 另数；不改 core |
| `assets/app.js` `applyPayload()`/init URL 参数（约 1834–1938 行） | 支持 `?demo=fixtures/...&mode=&t=&panel=&official=` 与 `reset=1`；demo 加载完成设置 `document.documentElement.dataset.ready = '1'` | M0 基准/截图场景 URL 可复现，不新增测试页面 |
| `assets/style.css` 现状 | `.app` 为 5 行 grid；`#toasts` fixed 右下；has `.pulse`、`toast-in`、`modal-in`、渐变（`topbar`、`.play-btn`、`.modal`、`.empty-card`）等 | V-1/V-2 的改动对象；`prefers-reduced-motion` 需覆盖现有多处动画 |

## 附录 B　需求—工作项—验证追踪

| 需求 | 实现工作项 | 主要测试 / 证据 |
| --- | --- | --- |
| FR-UX-01 | M0-1、M0-2 | `bench-ux.js` 输出 + 基线 JSON/MD + 截图矩阵 + 两轮复测记录 |
| FR-UX-02 | V-1、V-2 | 对比度记录、焦点/动效/标签走查、静态断言、同条件截图对照 |
| FR-UX-03 | U-1 | `test-notice.js`、`test-app.js` 撤销/宿主断言、浏览器“关抽屉仍可撤销”走查 |
| FR-UX-04 | U-2 | `test-app.js` 记录入口/折叠状态、`test-static.js` 原 QOJ 结构断言 + 真实 QOJ 流程回归 |
| FR-UX-05 | U-3 | `test-trainingbar.js`、`test-app.js` 跳行/筛选/搜索断言、1440/926 视口与 150% 走查 |
| FR-UX-06 | F-1 | `test-recap.js` 不变量/边界、真实 fixture 对照、已结束/切模式/查看题解走查 |
| FR-UX-07 | F-1a（可选） | 若实施则补纯导出断言；未实施不阻塞 |
| FR-UX-08 | 阶段 3 | 仅触发记录与 M0 同脚本前后对比；未触发不实现 |
| FR-UX-09 | 全部 | 原 7 组回归 + `test-ui.js`/`test-static.js` 追加断言 + 键盘/`prefers-reduced-motion` 走查 |
