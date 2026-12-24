# VP Board Better 整体重构工程实现书

## 1. 实现顺序

1. 仅在本地服务端加载 `assets/contest-linker.js`，并为场次名称、路径和日期匹配编写 Node 自测。
2. 扩展 `server.js` 和 `qoj-cdp.js`，加入 `/api/qoj/resolve`，把榜单元数据转换成 resolver 请求并返回稳定 JSON。
3. 重写数据源弹窗的状态结构，通过当前比赛的选择状态驱动推荐、确认、清除和加载按钮。
4. 新增 `assets/standings-worker.js`，在 Worker 中调用 `core.js` 的 `buildView` 和 `computeStandings`。
5. 在 `assets/app.js` 中加入 Worker 生命周期、请求序号、同步回退和提交快照的 API。
6. 重写时间轴事件，点击路径直接绘制，拖动路径只更新预览，释放时提交一次。
7. 将表格渲染拆成可见区渲染和行缓存，使用 spacer 维护滚动高度，保留行点击和我的队伍跳转。
8. 更新样式，明确推荐、待确认、冲突和加载状态，减少大面积阴影和会触发重绘的 hover 效果。
9. 可见队伍行按固定高度窗口化，缓存筛选后的行列表。滚动时只更新视口附近的 DOM，离开缓冲窗口即回收节点。

## 2. 文件变更

| 文件 | 变更 |
| --- | --- |
| `assets/contest-linker.js` | 纯函数、识别中英文赛站、届次、赛种、场次和日期，返回一个推荐及相关备选 |
| `assets/standings-worker.js` | Worker 初始化、榜单计算、请求序号响应 |
| `assets/app.js` | 关联状态机、Worker 桥接、可见行渲染、时间轴快路径 |
| `assets/data.js` | 暴露榜单元数据和标准化加载结果 |
| `server.js` | `/api/qoj/resolve`，解析候选、缓存和错误分层 |
| `qoj-cdp.js` | QOJ 比赛列表补充可用于匹配的日期字段 |
| `index.html` | 双栏选赛界面、Worker/逻辑脚本加载顺序、表格 spacer |
| `assets/style.css` | resolver 状态、窗口化表格和低重绘交互样式 |
| `tools/test-contest-linker.js` | 默认推荐、版本和场次排除规则自测 |
| `tools/test-performance-contract.js` | 时间轴和 Worker 请求序号契约自测 |

## 题解与榜单呈现

- 完赛入口在 QOJ 比赛页里查找题解附件：中文 Tutorial / Editorial 优先，没有中文附件时回退英文或任一附件；确实一个附件都没有时才打开 QOJ 比赛页。题解缓存带版本号，升级前只认中文写下的“无题解”缓存会被丢弃并重查。
- 榜单列宽固定为名次 4%、队伍 38%、过题 7%、罚时 8%、题目共 43%。题目列用稳定的逐题色板区分，过题和罚时用醒目的统计块呈现。
- `tools/test-editorial.js` 校验中文优先及没有中文附件时的回退。线上浏览器用假 QOJ 响应验证按钮实际打开的地址。

## 3. 请求契约

### `/api/qoj/resolve`

请求使用 `name`、`path`、`start` 和 `limit`。响应的 `best` 是默认选项，`alternatives` 是可改选的相关场次。无同场候选时 `best` 为空。前端通过 `version` 保存原比赛链接的 `?v=` 参数，首次启动没有有效缓存时使用内置的 `assets/qoj-variants.json`，`alternativeOnly` 表示其他赛季。

### Worker

初始化消息：`{type:'init', dataset, mode, requestId}`。

计算消息：`{type:'compute', elapsed, frozen, onlyOfficial, requestId}`。

响应消息：`{type:'standings', requestId, elapsed, standings}` 或 `{type:'error', requestId, message}`。

切换模式或修改本队后，主线程发送 `{type:'update', mode, myTeam, myRuns, requestId}`，原始榜单只传一次。一次只发起一个计算。结果返回时核对请求序号、视图、封榜状态、筛选条件和最新时刻的提交数量，跳过过时的中间目标。

## 4. 异常处理与存储

- `Worker` 不存在、创建失败或异常退出时使用现有同步 `VP.buildView` / `VP.computeStandings`。
- 保留 `#dataUrl` 和 `#dataQoj` 两个输入框，分别承担搜索、粘贴链接和键盘选中。
- QOJ 关联写入 `xcpciovp.qoj.v2`。在线比赛按 XCPCIO 路径保存，本地文件按内容身份保存。旧版按标题与日期保存的关联不再读取，个人训练记录独立保存。
- 不改 `core.js` 的排名、罚时和时间映射算法。

## 5. 测试命令

```text
node --check assets/app.js
node --check assets/standings-worker.js
node tools/test-contest-linker.js
node tools/test-performance-contract.js
node tools/test-all.js
node tools/ux-smoke.js
node tools/test-picker-online.js
```

`--with-large` 只会在基准脚本中临时生成 `fixtures/_bench-3000`，应用默认不会加载这份数据。真实比赛仍按榜单实际队伍数量运行，3000 队用于定位规模增长时的主线程风险。

## 速度优化

- `assets/app.js` 增加最近 8 个榜单快照的内存缓存。同一视图内按提交数量、封榜状态和正式队筛选缓存，跳入相邻提交之间时复用榜单，避免重复发送 Worker 计算请求。
- 窗口榜单增加行节点池。离开视口的行节点进入池中，后续滚动优先复用同题数节点，减少连续滚动时的 DOM 创建和垃圾回收。
- 记录已绘制的窗口范围和关联状态。同一榜单、搜索词、窗口和选中状态没有变化时跳过 `tbody.replaceChildren`。
- 缓存按当前 `view` 关联，切换比赛、模式或重新构建视图会清空，避免旧榜单污染新数据。

## 6. 首次使用与异常恢复

- 启动器使用 XCPCIO 的 `index/contest_list.json`。浏览器从本地代理读取新域名的配置、队伍、提交与学校。比赛目录或 QOJ 目录过期时，先返回本地缓存，在后台刷新。
- 选赛后立即请求推荐。推荐请求和手动查询分别校验请求序号、待选比赛和手动选择，旧响应无法改写当前场次。榜单成功后立即进入暂停状态。改本场关联时只替换链接、题号和题解，不重置比赛。
- 搜索框的上下键移动焦点，回车确认。鼠标经过列表时使用 CSS 反馈。加载失败保留面板及可重试状态。
- 提交时如未建队则先打开创建面板。需要登录时从提交页进入账号页，登录成功后重新读取题号。复盘头部根据当前关联状态展示关联、题解或比赛页入口。
- 输入搜索词只浏览备选场次。明确选择场次或取消关联后再提交变更。手动选择优先于新推荐，切换链接时丢弃上一版题号、题目和题解。
