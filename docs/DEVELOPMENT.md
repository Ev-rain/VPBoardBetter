# 开发说明

面向“想改这个项目”的人。用户文档见 [README](../README.md)。

## 结构

```
index.html            单页应用入口（零依赖，可直接双击）
assets/style.css      样式
assets/balloon.svg    图标（favicon / 任务栏 / 顶栏共用）
assets/core.js        数据归一化、时间轴缩放、排名计算（UMD，可单独测试）
assets/records.js     比赛内容身份、严格手动分钟解析、旧记录迁移、QOJ 判定分类（UMD，可单独测试）
assets/trainingbar.js 我的训练条纯派生：名次/过题/罚时/待办优先级（UMD，无 DOM）
assets/recap.js       赛后复盘纯派生：总过题/罚时构成/CE/首次 AC/名次序列（UMD，无 DOM）
assets/notice.js      VPNotices 通知队列：去重/两条上限/FIFO/TTL/动作（UMD，无 DOM）
assets/data.js        在线 / 本地 / 示例数据加载
assets/qoj.js         QOJ 客户端（走本地服务）
assets/app.js         界面、播放时钟、渲染、抽屉、弹窗
server.js             零依赖本地服务：静态托管（gzip/ETag/304）+ /api/health + /api/proxy
                      + /api/boards + /api/window + /api/open + /api/qoj/*
qoj-cdp.js            QOJ 浏览器驱动（临时 Edge + DevTools 协议，登录态存 qoj-session.json）
stop.bat              兜底：exe 异常退出后 node 会占着 8787，用这个按端口收掉
VPBoardBetter.exe     自绘窗口宿主：起服务 → WebView2 装页面 → 关窗退服务（asInvoker，含 Low IL 提示）
tools/launcher/       exe 源码（Host.cs）、图标与清单，用 tools/build-exe.ps1 重新生成
                      （app.ico 是内嵌图标，Host.cs 直接 ExtractAssociatedIcon 取它）
tools/stop-server.ps1    结束占用 8787 的进程
tools/prune-profile.ps1  清理 `.app-profile` 里可再生的浏览器缓存（WebView2 失败、退回 Edge 窗口时调用）
tools/kill-qoj-browser.ps1 兜底：结束 QOJ 用的后台 Edge
tools/build-exe.ps1      找 WebView2 SDK 三个 DLL → csc 编译 exe（x64）
tools/test-core.js       核心算法自测（node tools/test-core.js）
tools/test-trainingbar.js / test-recap.js / test-notice.js   本轮新增纯逻辑自测
tools/test-all.js        10 组回归总入口（node tools/test-all.js）
tools/bench-ux.js        开发用 CDP 性能/截图基线（359 队默认；不含 3000 队压力）
tools/ux-smoke.js        真实 headless Edge 行为冒烟（node tools/ux-smoke.js）
tools/test-curve.js      时间曲线 SVG 自测（Node + 最小 DOM 桩）
tools/test-ui.js         页面/服务结构自检（`?host=1`、静态资源、已移除的旧接口）
tools/hide-edge-window.ps1 把 QOJ 用的 Edge 窗口 SW_HIDE（连任务栏按钮一起去掉）
tools/collect.js         抓取 xcpcio.github.io 数据的小工具（无头浏览器）
fixtures/                真实比赛数据样例（2025 ICPC 南京站，359 队 / 4075 提交）
docs/releases/           每个版本的发布说明（发版前先写在这里给作者过目）
```

## 数据格式

支持两套历史格式，`assets/core.js` 里自动识别：

- 新格式：`config.problems[]`，`run.status` 为 `correct / incorrect / pending`；
- 旧格式：`config.problem_id` + `balloon_color` 数组，`run.status` 为 `ACCEPTED / WRONG_ANSWER / …`。

`timestamp` 支持相对开赛的毫秒 / 秒，也兼容绝对时间戳；缺失 `team.json` 时用提交记录里的队号兜底。

## 时间轴模型

`assets/core.js` 的 `buildTimeMap(contest, mode)` 返回 `toVirtual(r)` / `toReal(t)`，`buildView` 用它把提交的原始时刻换成虚拟时刻。

- 完整时长模式：恒等映射，`V = D`；
- 3 小时模式：`V = min(3h, D)`、`s = V / D`，`F` 为封榜时长、`A = D − F`、`Tf = V − F·s`（封榜点）；
  - 赛前段 `r ≤ A`：`f(r) = m·r − (m−α)·r²/A`，其中 `α = Tf/A`、`m = min(1, 2α)`；上凸抛物线，`f(0)=0`、`f(A)=Tf`、开场斜率 1、收尾斜率 `2α−1`；
  - 封榜段 `r > A`：`f(r) = Tf + s·(r−A)`，即封榜区仍按 `s` 比例线性压缩（5 小时比赛 36 分钟）；
  - `A = 0` 时退化为整体线性 `s`；`D ≤ 3h` 时 `s = 1`，恒等。
- 罚时按原始时间算；手动记录按录入的虚拟时间算。
- 播放进度锚在墙钟上：`elapsed = Date.now() − playAnchor`，`requestAnimationFrame` 只负责重绘。窗口最小化/被遮挡时浏览器会停掉 rAF，逐帧累加 `dt` 会漏计整段时间（整场比现实时间短），锚到墙钟后恢复渲染的第一帧直接追上；暂停、拖动、切换模式时重新起锚，系统时间回拨时按当前进度重锚、不回退。
- 帮助弹窗里的曲线图由 `assets/app.js` 的 `renderTimeCurve()` 用同一份 `toVirtual` 绘制，`toReal` 用于格子上「原始时刻」的悬停提示。

## 缓存策略

- 静态资源：`gzip` + `ETag` + `304`（`app.js` 84 KB → 23 KB，二次打开 0 字节响应）。
- 在线榜单数据：前端使用 `cache: 'no-cache'` 的条件请求（有 ETag 时走 `304`），`team.json` / `run.json` 直接 `res.json()` 解析，不再同时驻留整段文本；`config.json` 仍保留文本解析以兼容旧服务。
- 比赛列表：`/api/boards` 内存 + `_boards.cache.json` 缓存 6 小时（响应 `max-age=300`）；重建时单飞（并发请求共用一次构建），并按路径复用已有场次的名称/日期，只补新增或缺失的 config。`/api/qoj/contests` 缓存 10 分钟（`_qoj-contests.cache.json`）。
- 服务版本：`/api/health` 带 `build` 和 `features`，前端发现缺 `editorial` 就提示「本地服务是旧版本」，启动器也会结束/提示旧 node，避免新前端连旧接口。
- 渲染：`view.runs` 直接复用 `dataset.runs`（无手动提交时不复制 run 对象）；榜单只在有提交跨过当前秒时重算，安静秒复用上一次结果。359 队一次全量重算约 0.1–0.3 ms，全表 DOM 不重建。
- 播放进度：连续播放时每 5 秒落盘一次，暂停/结束/页面隐藏时立即写入，避免 debounce 被每帧重置而丢进度。

## QOJ 集成

QOJ 前面挂着 Cloudflare 人机验证，纯 HTTP 与 headless 都会被挡在 `Just a moment...` 页面。做法是：

1. `qoj-cdp.js` 启动一个独立的 Edge 实例（临时用户目录、远程调试端口），通过 DevTools 协议操作；
2. Cloudflare 在真实浏览器里会自动放行，然后脚本把账号密码填进登录框、点「登录」；
3. 登录态按 Playwright 文档推荐的 storageState 思路导出成 `qoj-session.json`（只含 cookie），下次启动注入；
4. 提交就是导航到题目页、填代码、提交，再轮询提交页拿评测结果。

窗口默认被移到屏幕外并 `SW_HIDE`，所以不弹窗、不抢焦点、不在任务栏出现。要看着它操作：启动服务前设 `set QOJ_VISIBLE=1`；已经隐藏的窗口可以
`powershell -File tools\hide-edge-window.ps1 -Profile vpb-qoj -Action show` 叫出来（按临时目录名前缀匹配）。

登录态判断用 `a[href*="/logout"]`。输出型题目（例如 `#1 I/O Test`）不支持源码提交，会得到 Compile Error。

评测结果怎么看：`submission()` 优先读提交页的测试点卡片（`#details_details_accordion` 里每个 `.card` 的 `Test #N / score / 判定`），
只要有一个点不是 `Accepted` 就按那个点判整题失败——ICPC 规则下没有“部分分通过”。页面上不显示是第几个点错的，
与正式比赛一致；测试点信息只在本机日志里。

### 查看题解

比赛回放到终点后，`ensureEditorial()` 会请求 `/api/qoj/editorial?contest=<链接>`，在 QOJ 比赛页里找
`/tutorial|题解|editorial|solution/i` 的链接，按 `(zh-cn)` / `(en)` 后缀选中文优先、没有再用英文；结果按比赛
写进 localStorage，点按钮时由 `/api/open`（白名单只放 `qoj.ac`）用系统默认浏览器打开。热身赛通常没有题解附件，
接口会返回空列表，按钮提示「这场比赛在 QOJ 上没有题解附件」。

## 磁盘占用

- 源码 + 资源约 0.3 MB，示例数据 0.6 MB；
- QOJ 的浏览器每次启动都在 `%TEMP%\vpb-qoj-<pid>` 建临时配置目录，退出（或关服务）时删除；
- 登录态只有 `qoj-session.json`（3 个 cookie，约 1.5 KB，不含密码）；
- 旧版本留下的 `.qoj-profile/` 会在下次启动时自动删掉；启动时还会清理 24 小时前残留的 `%TEMP%\vpb-qoj-*`。

## 页面窗口记忆

应用窗口用独立的浏览器配置目录 `.app-profile/`。原因是 Edge 在默认用户目录里会优先恢复自己的
`--app` 窗口状态（实测无论传什么参数都开成上一次的 1050×999），命令行参数被忽略；换成独立目录后
Chromium 会在**创建窗口时**应用 `--window-size`，不需要任何“开窗后再纠正”的 Win32 操作。

- 页面把 `outerWidth/outerHeight` 与 `screenX/screenY` 报给 `/api/window`，写进 `_window.json`（最大化不覆盖）；
- 启动器读 `_window.json`，直接作为 `--window-size` / `--window-position` 传给 Edge，窗口一创建就是目标尺寸；
- 首次创建 `.app-profile/` 时会从默认 Edge 配置迁移 `Default\Local Storage\leveldb`，保留「我的队伍」「QOJ 关联」「上次比赛」；删掉这个目录等于恢复出厂。

## 自绘窗口（VPBoardBetter.exe）

系统标题栏和页面配色不统一，而且点右上角关闭只会关掉浏览器窗口、本地服务还留着。Chromium 的 `--app` 窗口在新版本里
没法从外面去掉系统标题栏（改 `WS_CAPTION` 会被它自己加回来，上游也删掉了相关 flag），所以改成自己开窗口装 WebView2：

- `tools/launcher/Host.cs` → `VPBoardBetter.exe`：无边框窗口，自己画 48px 标题条（气球图标、比赛名、最小化/最大化/关闭）；
- 系统标题栏留下的那圈非客户区也去掉了：`WndProc` 里 `WM_NCCALCSIZE`（wParam 非 0）直接回 0，客户区铺满整个窗口，否则顶上会多出一条 10px 的系统色带，看着像“多了一块”；
- 三个窗口按钮是自绘的 `TitleButton : Control`：平时透明、只画 `Segoe Fluent Icons` 字形（`\uE921` / `\uE922` / `\uE8BB`，最大化后换成还原 `\uE923`），鼠标移上去才填一层浅色底，关闭按钮 hover 是 `#e81123` 红底白字——这样不会出现系统按钮那种灰方块；按钮高度 46，底部正好切在 48px 标题条的第 46 行；
- 标题条底下占第 46–47 行，是一条 2px 品牌黄（`#ffc93c`）的高光：红色关闭按钮只在它上面，不会盖住这条线；它原来是 `Color.FromArgb(255,255,255,20)` 写错顺序（alpha=255、蓝=20）画出来的纯黄线，现在改成了有意的强调线；
- 标题条底色用和页面 `.topbar` 同色系的纵向渐变（`#131d28` → `#0b1016`），接缝不会突兀；
- 客户区四周留 5px 当缩放/吸附的抓取带（`GRIP`），窗口背景色取页面底色 `#0a0e13`，所以这 5px 在视觉上就是页面的一部分；
- 启动时若 8787 没有监听，就先隐藏启动 `node server.js` 并等它就绪；
- 页面仍由本地服务提供，WebView2 载入 `http://127.0.0.1:8787/`；
- 标题条拖动走 `WM_NCLBUTTONDOWN(HTCAPTION)`，边缘命中测试返回 `HTLEFT` 等，所以贴边吸附、双击最大化、边缘缩放仍然是系统的；
- 窗口保留系统的 `WS_THICKFRAME`（只去掉 `WS_CAPTION`）：边缘缩放/贴边吸附交给 Windows，客户区仍然铺满、没有内缩的“截图带”；
- 用 DWM 属性把系统那圈边框线去掉、并显式要求圆角：`DwmSetWindowAttribute(hwnd, 34 /*BORDER_COLOR*/, 0xFFFFFFFE /*NONE*/)`、`(33 /*CORNER_PREFERENCE*/, 2 /*ROUND*/)`、`(20 /*USE_IMMERSIVE_DARK_MODE*/, 1)`；
- 于是非最大化时是圆角窗口（Windows 11 的 DWM 圆角），最大化时自动变直角；
- 标题文字用 `Segoe UI Semibold` 11pt（46px 高、垂直居中于黄线之上），宽度随窗口伸缩：`LayoutParts()` 里右边界取 `客户区宽 - 138 - 16`，只有真的放不下才出省略号；
- 标题条左侧图标直接取 exe 内嵌图标（`Icon.ExtractAssociatedIcon`，来自 `tools/launcher/app.ico`，也就是黄色气球）；
- 标题条文字跟着页面 `document.title` 走：`CoreWebView2.DocumentTitleChanged` 里把 `" · VP Board Better"` 后缀去掉，只留比赛名；还没加载比赛时页面标题是 `VP Board Better · 虚拟榜单`，此时标题条留空；
- 宿主加载的是 `http://127.0.0.1:8787/?host=1`，页面看到 `host=1` 会给 `<body>` 加 `.hosted`，`.hosted .brand { display: none }` 把页面自己那套品牌栏藏掉——标题条上已经有一个气球，页面里就不该再有第二个；
- 窗口大小/位置/最大化状态写 `_window.json`：`FormClosing` 里先存再置 `_closing`（先置标志会被 `SaveState()` 自己的早退挡掉），拖拽/缩放后再有 700ms 防抖兜底；
- 最小化时 `Bounds` 是 `-32000`，保存改取 `RestoreBounds`，所以「最小化后直接在任务栏右键关闭」也能记住还原尺寸；
- 只允许开一个实例：`Local\VPBoardBetter.SingleInstance` 互斥量，第二次双击把已有窗口 `ShowWindow(SW_RESTORE)` + 置前就退出，避免两个窗口先后关闭时互相覆盖 `_window.json`；
- 关掉窗口后：结束监听 8787 的进程 → 结束命令行里带 `vpb-qoj-` 的 `msedge.exe` → 删 `%TEMP%\vpb-qoj-*`；
- 运行期依赖 exe 旁边的 `Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll`（`tools/build-exe.ps1` 从本机 SDK 目录复制）；
- 降级：WebView2 起不来时自动退回 `msedge --app=…` 窗口（老路径），只是没有自绘标题条与启动骨架屏；
- 旧方案（`-frame` helper 去掉 `WS_CAPTION` + 页面自绘 34px 标题条 + `/api/frame/*` 代理）已整体删除，Chromium 会把 `WS_CAPTION` 加回来，那条路走不通。

## 启动流程与耗时

- `Main` 里先探测 8787：已经在跑就直接用，否则 `StartServerInBackground()` 起一个后台线程拉 `node server.js`，**不阻塞**创建窗口；
- 窗口先出现并显示自绘的 `Splash`（气球图标 + VP BOARD BETTER + 不定进度条 + 「正在载入榜单…」），不是黑屏；
- `Shown` 里立刻 `EnsureCoreWebView2Async`（不再等 2.5s 的兜底定时器——那 2.5 秒是纯等待，初始化本身只要约 0.3s）；
- WebView2 就绪后再等 `PortReady`（后台线程每 100ms 探一次，最多 30s），就绪即 `Navigate`；超时则把 splash 文案换成红色「本地服务没有启动」；
- 实测（150% DPI，本机）：冷启动窗口约 0.29–0.32s、页面可见 0.71–0.84s；热启动窗口 0.13–0.18s、页面 0.56–0.67s。改动前分别是 0.86s / 3.65s。

## exe 的完整性级别检查

`VPBoardBetter.exe` 用 `asInvoker` 清单，不请求提升。启动时读自身令牌的完整性级别（`GetTokenInformation(TokenIntegrityLevel)`）：

- Medium 及以上：正常启动（起服务、开窗口、关窗时清理服务）；
- Low：从带 Low 标签的目录启动会出现这种情况，Chromium 在该级别下渲染不出页面，会表现为 `--app` 窗口空白。此时 exe 直接弹窗提示处理办法，而不是留一个白窗口。

## 测试

```
node tools/test-all.js         # 10 组回归：原 7 组 + trainingbar / recap / notice
node tools/ux-smoke.js         # 真实浏览器交互冒烟（需本机 Edge；临时 profile，不读用户数据）
node tools/test-app.js         # 单独跑界面 VM 集成
node --check assets/app.js     # 语法
```

`tools/bench-ux.js` 仅开发用：`--bench` 默认只跑 359 队南京真实 fixture 的五类真实交互（load / modeSwitch / search / scroll / drawer），`--screens` 生成 2 视口 × 3 DPR × 14 状态（84 张）与按状态对比度原始值；3000 队和 `_seekTo` 强制事件重绘不默认运行（见 `docs/visual-upgrade-verification-2026-12-18.md`）。低完整性终端里 Edge 可能无法启动，需要由正常终端运行。

## 2.0.0 工程落地说明

- `assets/records.js` 是不访问 DOM 的 UMD 小模块：用归一化比赛数据的语义字段生成 `c2:<sha256 前 16 字节>` 身份；手动录入只接受整数分钟并校验赛时；旧 `xcpciovp.my.v1` 的正确自建队记录按在线来源尝试迁移，旧本地泛名记录和旧真实队记录不猜。`VP.parseTimeToMs` 保留仅供旧调用/测试，不再用于手动表单。
- 新存储键为 `xcpciovp.records.v2`（按 contestKey 分开的我的队伍和 runs）、`xcpciovp.training.v2`（未完成会话）和 `xcpciovp.qojPending.v2`（待查提交）。旧 v1 键不删除，旧程序仍可回退使用。个人记录走 v2 后不再用 `state.source` 当身份。
- 训练会话由 `currentTraining()` 在播放中每约 5 秒、暂停、隐藏、关窗时写入；停机不补时，重开只提示继续，不自动播放。`keepStoredTraining` 用于继续加载失败/身份不一致时保留原会话。
- `VP.computeStandings` 在封榜时只隐藏非 manual 的对手新结果；自己手动/QOJ 记录可见但不提前占一血。这是本轮唯一触及核心排名计算的条件，独立回归在 `tools/test-records.js` 的“封榜期自己的记录”。
- QOJ 待查任务用 `qojJobs` 列表和单个调度句柄管理，服务端 `runQojExclusive` 串行所有共享 Edge 页面操作；`resumeSession` 才在第一次真正使用时注入并核实 cookie。提交意图先落盘但**不保存源代码**，拿不到编号只标人工核对，不自动重交；入榜按 submissionId 幂等。
- 入口、手动时间文案、QOJ 状态、帮助均以本版为准；`node tools/test-all.js` 逐组执行并透传退出码。新增 fixture 场景在 `tools/test-records.js`，静态结构检查在 `tools/test-static.js`。
- 宿主优先找 `runtime\node\node.exe`，检查 Node 主版本 ≥ 18；发行包应携带受维护的 LTS 运行时及其许可证。源码仓库不存二进制运行时，发布打包这一步仍需在发布流程中完成。

## UX 工程落地（2026-12-18）

- **范围**：M0 基线、V-1/V-2（角色 token、减噪、对比度、可见焦点、reduced-motion、图标 aria）、U-1（通知队列与非阻断宿主、错误分层、8 秒撤销）、U-2（训练条记录入口与次级设置、QOJ 折叠）、U-3（我的训练条）、F-1（复盘摘要）已实现；F-1a 本地导出未做（可选），阶段 3 性能包未预写（用户裁决 3000 队与强制重绘不具代表性，不默认测量）。
- **纯逻辑**：训练条只读 `state.standings` 中我的行与当前 `state.key` 的 `qojJobs`，按 setup > review > submitting > retry > judging > editorial > record 取值；复盘复用 `VP.computeStandings` 计算名次序列，主数字只汇总传入的 `standings.rows`，CE 只在 `view.byTeam` 另数，3 小时折算只用 cells 且 UI 标明仅参考；通知中心不访问 DOM，普通通知最多同时 2 条、带动作通知不排队、同 key 原位更新并重置计时。
- **宿主**：无浮层时通知在 `#noticeRail`（状态栏上方、布局流内）；抽屉打开时在 `#drawerNotice`；模态框打开时在该模态框 `.modal-notice[role=alert]`。切换宿主只重绘，不重置 TTL/动作；`toast(msg,type)` 保留兼容入口。删除的 8 秒撤销由通知动作承担，抽屉关闭/重渲染不丢失。
- **DOM 与焦点**：`openModal()` 记录打开者并在 `closeModal()` 恢复焦点；`:focus-visible` 统一可见 outline；纯图标按钮有 `aria-label`（播放/暂停、帮助、抽屉关闭、动态编辑/删除/放弃任务）；`prefers-reduced-motion` 下模态/抽屉/通知/播放/跳行过渡降为瞬时。
- **数据与存储**：没有新增 localStorage key，不改 schema；训练条折叠与复盘展开是内存态，新载入/重开默认展开、新比赛训练条恢复展开；复盘只在已结束且 `standings`/`view` 身份变化时重算缓存，搜索只藏行不改复盘。
- **消息文案**：加载成功等非阻断提示不再 fixed 覆盖榜行；记录校验错误在当前弹窗内显示；存储写入失败/记录损坏用 `ttlMs:0` 的常驻 `storage-error` / `records-corrupt` 错误，同 key 合并，不冒充成功。
- **基线/验收**：当前以 `docs/visual-upgrade-before-2026-12-18/`（84 张改前基线）与 `docs/visual-upgrade-after-2026-12-18/`（84 张最终矩阵、`bench.json`、`screenshots.json`）为准；`screenshots.json` 记录真实 seed、stateProof 与 60 条对比度实测，验收摘要见 `docs/visual-upgrade-verification-2026-12-18.md`。旧 `ux-*` 工程文档与旧截图已作为过期产物清理（git 历史可追溯）。`node tools/test-all.js` 为 10 组全绿，`node tools/ux-smoke.js` 为 61 项真实 Edge 操作冒烟。
