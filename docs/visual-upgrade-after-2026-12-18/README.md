# 视觉升级 P4 最终验收矩阵（Broadcast Yellow）

> 方向：A. 赛场转播控制台（Broadcast Yellow）。  
> 页面代码基线 `636c541`；施工提交见 `git log --oneline 12ba5d1..HEAD`：  
> `532ec9d` 施工清单 → `e539993` P0 真实状态基线 → `822fccd` P1 壳层/控制台 → `7e6e7b8` P2 记分牌/身份条 → `298105e` P3 复盘/舞台卡/覆盖层 → 最终 P4 提交见本节仓库 HEAD。
> 本目录为最终外观；最终验收摘要见 [visual-upgrade-verification-2026-12-18.md](../visual-upgrade-verification-2026-12-18.md)，改前基线在 [visual-upgrade-before-2026-12-18](../visual-upgrade-before-2026-12-18/)。P1/P2/P3 中间矩阵已作为过期过程产物清理，checkpoint 结论保留在验收记录。

## 最终截图矩阵

```powershell
node tools/bench-ux.js --screens \
  --dir=docs/visual-upgrade-after-2026-12-18 \
  --out=docs/visual-upgrade-after-2026-12-18/screenshots.json
```

- `ux-bench-2`：2 个视口（1440×900、926×768）× 3 个 DPR（1 / 1.25 / 1.5）× 14 个状态 = **84 张 PNG**。
- 84/84 条 `stateProof.ok = true`；`seed` 仍是临时 profile 里的真实 UI 使用态：创建我的队伍 → 记录 A 题 AC @ 60 分钟 → 保存；`undo` 在关闭抽屉后 8 秒窗口内截图。
- 最终矩阵在 P4 之后重新生成；`screenshots.json` 记录 `env.commit`、每张图的 `seed`、`stateProof`、`actual`。
- 最终矩阵生成时 `screenshots.json.env.commit = 5acf3ee`、`dirty = false`；该提交为审查 Important 修复后的干净树，随后只有矩阵/预览/文档再提交。
- 状态：`intro / resume / mid / mid-my / full / freeze / finished / my / record / undo / data / data-qoj / help / help-more`。

README 预览图来自本目录：`docs/preview.png` ← `1440x900-z100-full.png`；`docs/preview-3h.png` ← `1440x900-z100-mid.png`。

## 对比度实测（最终 CSS，60 条）

采集方式见 `tools/bench-ux.js` 的 `CONTRAST_BY_STATE`：在真实页面状态读取 `getComputedStyle` 的实际前景/字号/字重，背景按透明合成并包含渐变停靠点，取最坏背景计算；同时把元素及祖先链的 `opacity` 乘进前景透明度（未渲染的隐藏子树不计 opacity），并补采 `.cell.ac.first .a-wrong` 与 `tr.my-team .cell.ac` 变体。阈值普通文字 ≥ 4.5:1，大字 ≥ 3:1。

- **60/60 达标，0 missing，0 不足。**
- 最差普通小字：`.cell.wa` **4.98:1**（13px，要求 4.5；出现在 `mid` / `freeze`）。
- 其后：`.filters .legend .lg` / `.team-org` **5.35:1**（12 / 11.5px）；`.recap-kpi span/em`、`.tc-tip` **6.11:1**（11–11.5px）。
- 变体实测：`tr.my-team .cell.ac` **6.32:1**；`.cell.ac.first .a-wrong` **7.52:1**（10px `+N`，已去掉 opacity，仅文字/下边线）。
- 其余代表性小字均 ≥ 6.29:1；时钟等大字 ≥ 3:1 且实测 16:1 以上。
- 采集覆盖：顶栏/标题/元信息、时钟与刻度、模式选中、封榜徽标、筛选/图例、表头/题标、队名/学校、过题/罚时、普通 AC / 一血 AC / WA / 封榜格 / `+N`（含一血/我的队伍变体）、训练条队名/名次/标签/记录按钮/收起、复盘 KPI/构成条/逐题表/3h 参考、记录弹窗与选中态、通知文字/图标/动作、帮助正文/曲线提示/kbd、状态栏、抽屉与弹窗标题。

## 视觉签名核对

- **品牌黄主操作**：`.btn.primary`、`.mybar-record`、播放按钮、模式 `.on`、时间轴填充统一使用 `--brand`；焦点/链接/信息保留 `--accent`。
- **回放控制台**：独立 `surface` 卡片（14px 圆角、1px 线、margin 12/20）；50px 品牌黄圆形播放按钮；38px 等宽主时钟；模式选中黄底深字；926 宽下卡片不溢出且主榜仍保留可读高度。
- **去色块化记分牌**：行高 44px、表头 sticky、无斑马纹；普通 AC 仅绿色数字 + 细下边线（无底色块、无 box-shadow）；一血格保留轻描边；WA 只留很轻红底 + 红色 `−N`；封榜斜纹 `?`、`…` 不改；字号/等宽数字重新分层。
- **身份条式训练条**：44px 单行，左侧 3px 品牌黄竖条；我的名次 21px 品牌黄主数字，其余 15.5px；记录提交品牌黄按钮；折叠后仍留队名与入口。
- **P3 同语言**：复盘 4 KPI（1440 一排 / 926 两列）+ 绿/红构成条 + 紧凑逐题表 + accent 参考条；空态/恢复 620px 舞台卡（14px 圆角、顶部品牌线/amber 线）；抽屉/弹窗 14px 圆角、56px 头部、字段深底；通知细长状态条 + 3px 语义左边 + 圆底图标 + 品牌黄描边动作；帮助曲线/ kbd 统一。
- README 预览图已更新为最终外观。

## 自动验证（最终代码）

| 命令 | 结果 |
| --- | --- |
| `node tools/test-all.js` | **10/10 组通过**；旧断言未删改 |
| `node tools/test-static.js` | 全过，含 Broadcast Yellow token 合约、旧变量清零、所有 CSS `var()` 已定义、无效 `#1e3category` 清除 |
| `node tools/ux-smoke.js` | **61 ✓ / 0 ✗**；原 31 项全部保留，新增 P1–P4 外观/可访问性断言 |
| `node tools/bench-ux.js --screens …` | 84 张真实状态截图 + 84 个 stateProof + 60 条对比度全达标 |

### 新增冒烟断言覆盖

- **P1**：顶栏 68px；控制台卡片边界/圆角/背景；播放按钮/进度/模式/主按钮为品牌黄；主时钟 38px 等宽；搜索 36px、复选胶囊、舞台底光；hosted 隐藏品牌后无重叠/残留竖线；926 控制台不溢出且主榜高度保留。
- **P2**：表头 sticky + 强底线；行高 44px；去斑马；普通 AC 绿字 + 细下边线且无底色/实心阴影；一血格仍有差分；WA 轻态且 `+N` 仍在；字号分层；926 横向滚动只发生在榜内；训练条 44px、3px 品牌竖条、记录按钮品牌黄、名次主数字、折叠态。
- **P3**：复盘 4 KPI 的 1440 一排 / 926 两列；构成条 `role=img` + aria 含过题用时/失败罚时；空态/恢复 620px 舞台卡、14px 圆角、品牌 kicker/主按钮；抽屉与弹窗 14px 圆角/56px 头部/字段深底；通知 3px 边/圆底图标/品牌黄描边动作；帮助规则展开/曲线 accent。
- **P4**：7 个代表控件（播放、搜索、时间轴、记录按钮、我的队伍、抽屉关闭、弹窗 primary）强制 `:focus-visible` 后均有 2px solid accent 焦点环；`prefers-reduced-motion: reduce` 下按钮/训练条/筛选胶囊/弹窗/通知/跳行均无过渡动画。

## 性能一次对照（359 队真实 fixture）

最终只跑一次 `node tools/bench-ux.js --bench --out=docs/visual-upgrade-after-2026-12-18/bench.json`，不循环挑数、不做 3000 队压力；结论见下方性能对照。

### 性能对照

同机同脚本（Edg/159.0.4402.55，359 队南京真实 fixture，预热 1 次 × 20 样本）；最终只开展了这一次 `--bench`，未循环挑数，未跑 3000 队。

| 操作 | 改前 UX-after p95 | 最终 p95 | 对 UX-after | 原 636c541 前基线 p95 | 最终中位 / p95 | 最终长任务 次数 / 总 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `load` | 226.38 ms | 246.49 ms | +8.9% | 264.39 ms | 203.02 / 246.49 | 16 / 1955 |
| `modeSwitch` | 144.93 ms | 172.42 ms | +19.0% | 184.84 ms | 147.65 / 172.42 | 20 / 2631 |
| `search` | 34.15 ms | 52.06 ms | +52.4% | 61.28 ms | 43.68 / 52.06 | 20 / 2189 |
| `scroll` 100 行 | 1683.64 ms | 1700.21 ms | +1.0% | 1700.61 ms | 1682.8 / 1700.21 | 0 / 0 |
| `drawer` 开/关 | 78.52 ms | 91.26 ms | +16.2% | 89.08 ms | 79.35 / 91.26 | 20 / 1374 |

**读法（不粉饰）：** 最终一次结果比上一轮 `53771a8` 的 UX-after 记录偏高（尤其 34→52 ms 的 `search`、145→172 ms 的 `modeSwitch`）；但所有 5 项 p95 仍落在/接近更早 `636c541` 前基线的实测波动带内（`search` 前基线两次为 61.28 / 47.34 ms，`drawer` 最终 91.26 比前基线 89.08 高 2.4%），`scroll` 100 行几乎不变且 0 长任务。按规划书只做这一次最终对照，不把单次 headless 调度噪声当成 CSS 重排证据反复调参；若后续真实使用出现卡顿，再按既有 50ms 长任务触发规则另立小方案。原始样本在 `bench.json`。
