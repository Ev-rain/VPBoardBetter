# VP Board Better 视觉升级验收记录（2026-12-18）

> 对应规划书：[visual-upgrade-plan-2026-12-18.md](visual-upgrade-plan-2026-12-18.md)  
> 对应施工清单：[superpowers/plans/2026-12-18-visual-upgrade-broadcast-yellow.md](superpowers/plans/2026-12-18-visual-upgrade-broadcast-yellow.md)  
> 分支：`feat/ux-engineering-2026-12-18`；施工起始 `12ba5d1`（页面代码基线 `636c541`）→ 最终代码 `5acf3ee`（随后仅提交最终矩阵/预览/文档）。

## 1. 已完成范围与提交

| 提交 | 内容 |
| --- | --- |
| `532ec9d` | 施工清单（逐任务、逐文件、逐测试 + 已确认口径） |
| `e539993` | P0：真实使用态截图工具；84 张改前基线 + stateProof + 每状态对比度；基线记录 |
| `822fccd` | P1：Broadcast Yellow token 与基础控件；masthead 顶栏；回放控制台卡片；筛选工具行；P1 checkpoint |
| `7e6e7b8` | P2：去色块化记分牌表格；44px 身份条训练条；P2 checkpoint |
| `298105e` | P3：复盘 4 KPI + 构成条 + 紧凑逐题表；620px 舞台空态/恢复卡；抽屉/弹窗/字段/通知/帮助统一；P3 checkpoint |
| `d1b4cf2` | P4：reduced-motion 全兜底；最终 84 张矩阵/对比度/预览图/性能一次对照/并排对照页/验收记录 |
| `5acf3ee` | 审查 Important 修复：对比度采集计入 opacity 并补采变体；去掉 `.a-wrong` opacity 与 AC 底色块，改为纯绿字 + 下边线；重生成最终矩阵（`env.commit=5acf3ee, dirty=false`） |

已确认口径：品牌黄升级为主操作/播放/进度/当前模式（蓝色只做焦点/信息）；按 P1/P2/P3 截图 checkpoint 推进后再做 P4。  
未改 `assets/core.js`、`assets/records.js`、`assets/data.js`、`assets/qoj.js`、`server.js`；未新增功能入口、运行时依赖、localStorage key、schema、fetch/API。`assets/app.js` 只改 `recapHtml()` 的呈现标记。旧测试断言未删改，只追加。

## 2. 视觉结果

- **改前基线**：[visual-upgrade-before-2026-12-18/README.md](visual-upgrade-before-2026-12-18/README.md)（84 张；临时 profile 真实 UI seed；记录弹窗可打开、有 13 个题格；撤销 rail 与默认展开复盘均可截）。
- **改后最终矩阵**：[visual-upgrade-after-2026-12-18/README.md](visual-upgrade-after-2026-12-18/README.md)（84 张、14 状态 × 2 视口 × 3 DPR）。
- **并排对照页**：[visual-upgrade-compare-2026-12-18.html](visual-upgrade-compare-2026-12-18.html)。
- README 预览图已更新：`docs/preview.png`（完整时长）、`docs/preview-3h.png`（3 小时）。

四个主区均已升级：顶栏→masthead；控制条→独立回放控制台卡片；绿色方块墙→记分牌式表格；训练条→品牌黄身份条。空态/恢复/复盘/抽屉/弹窗/帮助/通知共用同一 token、圆角、头部和状态语言。

Checkpoint 实看记录（作者自查；P1/P2/P3 中间截图已作为过期过程产物清理，最终矩阵在 after 根目录）：

- P1 1440/926 `mid`：壳层从四段工具条变为 masthead + 控制台卡片 + 品牌黄主按钮/模式（随 P1 提交）。
- P2 1440/926 `mid-my`：AC 不再整面实心绿块；队名/名次/过题/罚时成为主层级；训练条 44px 单行、黄竖线、名次主数字（随 P2 提交）。
- P3 `finished / record / my / intro`：4 KPI 一排（1440）/两列（926）、构成条、舞台卡、56px 弹窗/抽屉头和圆底通知图标一致（随 P3 提交）。
- 最终 P4 矩阵重新生成后再次确认预览图、对比度与状态证据。
- 最终审美签收（规划书 VG-07「不靠文字说明看一眼确认」）由维护者在查看最终矩阵/并排对照页后确认；本记录不冒充用户主观确认。

## 3. 自动测试与浏览器冒烟（最终代码）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 10 组回归 | `node tools/test-all.js` | **全部回归通过：10 组** |
| 静态/token 合约 | `node tools/test-static.js` | 全过；token 值、旧变量清零、CSS `var()` 全部有定义（动态 `--board-min-width` 除外）、无效 `#1e3category` 清除 |
| 真实浏览器冒烟 | `node tools/ux-smoke.js` | **61 ✓ / 0 ✗**；原 31 项未改并全过；新增 30 项 P1–P4 外观/布局/可访问性断言 |
| 截图矩阵 | `node tools/bench-ux.js --screens …` | 84 PNG；84/84 `stateProof.ok=true`；0 页面错误；旧基线目录未覆盖 |
| 对比度 | `screenshots.json` 的 `contrast` | 60 条全部达标；0 missing / 0不足；最差普通小字 4.98:1（要求 4.5）；采集计入元素/祖先 opacity 并覆盖一血 `+N`、我的队伍 AC 变体 |

新增断言摘要：品牌黄主按钮/播放/进度/模式；38px 等宽时钟；hosted 隐藏品牌后无重叠；1440/926 控制台卡片无溢出；表头 sticky、44px 行高、无斑马、普通 AC 绿字 + 细下边线且无底色/实心阴影、一血差分、WA 轻态且 `+N` 仍可见、字号分层；926 榜内滚动；训练条 44px/3px 品牌竖条/记录按钮品牌黄/名次主数字/折叠态；复盘 4 KPI 排布与 aria 构成条；620px 舞台卡与圆角 14；抽屉/弹窗 56px 头与 14px 圆角；表单深底 36px；通知 3px 边/圆底图标/品牌黄描边动作；帮助曲线 accent；7 个代表控件 `:focus-visible` 2px accent 环；`prefers-reduced-motion` 下按钮/训练条/筛选/弹窗/通知/跳行均无过渡动画。

## 4. 对比度实测（详表）

完整原始值在 [visual-upgrade-after-2026-12-18/screenshots.json](visual-upgrade-after-2026-12-18/screenshots.json)。要点：

| 类别 | 实测最差值 | 要求 |
| --- | ---: | ---: |
| 普通小字最差 `.cell.wa` | 4.98:1（13px） | ≥4.5:1 |
| 次差 `.filters .legend .lg` / `.team-org` | 5.35:1（12 / 11.5px） | ≥4.5:1 |
| 复盘 KPI 标签 / `.tc-tip` | 6.11:1（11–11.5px） | ≥4.5:1 |
| 普通 AC 数字 / `tr.my-team .cell.ac` | 6.70:1 / 6.32:1 | ≥4.5:1 |
| 一血格 10px `+N`（`.cell.ac.first .a-wrong`） | 7.52:1；已去掉 opacity | ≥4.5:1 |
| 时钟等大字 | >16:1 | ≥3:1 |

覆盖了改前 23 个代表选择器 + 新表格状态（AC / 一血 / WA / 封榜 / `+N` / 我的队伍 AC / 一血 `+N`）+ 训练条 + 复盘 KPI/参考条/表头 + 记录弹窗选中态 + 通知 + 帮助曲线提示/kbd，共 60 条。采集已计入元素及祖先链的 `opacity`（未渲染的隐藏子树例外），并修正 `tools/bench-ux.js` 只取 `color` 不看 opacity、只采首次匹配的盲区。

## 5. 性能一次对照（359 队真实 fixture）

最终只跑一次：`node tools/bench-ux.js --bench --out=docs/visual-upgrade-after-2026-12-18/bench.json`；不跑 3000 队，不反复调参。原始样本与 `env` 在 `bench.json`。

| 操作 | 改前 UX-after p95 | 最终 p95 | 对 UX-after | 原 `636c541` 前基线 p95 | 最终中位 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `load` | 226.38 ms | 246.49 ms | +8.9% | 264.39 ms | 203.02 / 246.49 |
| `modeSwitch` | 144.93 ms | 172.42 ms | +19.0% | 184.84 ms | 147.65 / 172.42 |
| `search` | 34.15 ms | 52.06 ms | +52.4% | 61.28 ms | 43.68 / 52.06 |
| `scroll` 100 行 | 1683.64 ms | 1700.21 ms | +1.0% | 1700.61 ms | 1682.8 / 1700.21 |
| `drawer` | 78.52 ms | 91.26 ms | +16.2% | 89.08 ms | 79.35 / 91.26 |

诚实结论：最终单次比 `53771a8` 的 UX-after 记录数值偏高（`search`、`modeSwitch` 最明显），但 5 项 p95 仍处在/接近更早基线实测波动带（前基线 `search` 两次 61.28 / 47.34 ms；`scroll` 与 0 长任务不变），且较原前基线 p95 load −6.8%、modeSwitch −6.7%、search −15.0%、scroll 基本持平、drawer +2.4%。按规划书只做一次最终对照，不把 headless 调度噪声当 CSS 重排证据；若真实使用出现重复 >50ms 长任务，再按既有触发规则另立方案。文档没有声称“比 UX-after 更快”。

## 6. 文件边界与回归不变量

- 无新 localStorage key/schema；训练、记录、撤销、通知队列代码路径未改；复盘仅改 HTML 字符串呈现，`VPRecap.build` 输出/缓存条件未动；`recapHtml` 零罚时使用 `denom=1` 守卫且百分比归一化，不产生 `NaN`/`undefined`。
- 所有现有控件 id、`data-*`、ARIA、键盘语义保留；`#myRecord` 仍 `.btn.primary`；训练条四个按钮 id 与嵌套保留；`notifications` 宿主迁移逻辑未改。
- `.app` 保持纵向 flex；`.board-wrap` 关键 `flex/min-height/overflow` 与表 `table-layout:fixed`、`--board-min-width` 保留；926 横向滚动仅在榜内。
- 可 revert：P1–P4 各自独立提交；旧 UX 证据与 P1–P3 中间截图已按 2026-12-19 清理要求删除（git 历史可追溯）；当前保留 before/after 最终矩阵。
- `_chrome-task.cmd`、`_chrome-test.cmd` 是工作区既有未跟踪用户文件，全部提交未包含。

## 7. 独立审查

- 独立 reviewer（`visual-reviewer-2`，fresh context，read-only，审查 `12ba5d1..d1b4cf2`）结论：**With fixes**；0 Critical、1 Important、4 Minor。
- **Important 已修复**：`assets/style.css` `.cell.ac .a-wrong` 的 `opacity:0.78` 会让 10px `+N` 在选中/一血深背景下低于 4.5，且对比度采集忽略 opacity/只取首次匹配。修复：采集把元素/祖先链 opacity 乘进前景透明度并只在渲染元素上计 opacity；新增 `.cell.ac.first .a-wrong` 与 `tr.my-team .cell.ac` 变体；删除 `.a-wrong` opacity；进一步去掉普通/一血 AC 的轻底色块，改纯绿字 + 细下边线/一血描边。修复后 60 条实测全过：最差 `.cell.wa` 4.98:1，`tr.my-team .cell.ac` 6.32:1，一血 `+N` 7.52:1；smoke、test-all、test-static 全过。
- **Minor 已按规则延后（不进入修复轮）**：
  1. `recapHtml` 新文案省略了旧说明「仅过题格失败 / CE 不计罚时、不占格」，可在 `.recap-minor` 补回简短限定。
  2. `test-app.js` 仅断言复盘 KPI/构成条结构，未断言具体数值、条宽比例与零罚时 fixture。
  3. `tr.my-team:hover` / `tr.reference-team:hover` 被同权重行底色压住，hover 反馈不明显（纯观感）。
- **证据溯源 Minor 已处理**：旧最终矩阵的 `screenshots.json.env.commit=298105e, dirty=true`（生成于 P4 提交前）；修复后先在干净树提交代码/文档，再重新生成最终矩阵，使 `env.commit=5acf3ee` 对应当前代码提交且 `dirty=false`。最终值见新 `screenshots.json.env`。

## 8. 过期工程文档清理（2026-12-19）

按用户确认执行“全部清理”：删除被取代的旧规划/审核/验收文档（`architecture-audit-2026-11-04.md`、`engineering-plan-proposal-2026-12-18.md`、`engineering-solution-2026-12-18.md`、`optimization-ux-engineering-plan-2026-12-18.md`、`optimization-ux-engineering-plan-2026-12-18-v2.md`、`optimization-ux-engineering-solution-2026-12-18.md`、`optimization-ux-recommendations-2026-12-18.md`、`practicality-audit-2026-12-18.md`、`ux-baseline-2026-12-18.md`、`ux-baseline-2026-12-18.json`、`ux-baseline-2026-12-18.run2.json`、`ux-verification-2026-12-18.md`），以及旧 UX 基线与 P1/P2/P3 中间矩阵/截图目录。保留 `README.md`、`DEVELOPMENT.md`、`releases/`、本验收记录、[视觉升级规划书](visual-upgrade-plan-2026-12-18.md)、[施工清单](superpowers/plans/2026-12-18-visual-upgrade-broadcast-yellow.md)、最终 before/after 矩阵与并排对照页。`DEVELOPMENT.md` 与规划书状态已同步改为当前口径；删除内容可在 git 历史中追溯。
