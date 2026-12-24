/* 本轮新增界面/版本结构的静态回归（不替代真实浏览器验收）。 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let failed = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failed++; console.log('  ✗ ' + msg + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const html = read('index.html'), app = read('assets/app.js'), css = read('assets/style.css');
const server = read('server.js'), qoj = read('qoj-cdp.js'), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
ok(html.indexOf('assets/records.js') > 0 && html.indexOf('assets/records.js') < html.indexOf('assets/app.js'), 'records.js 在 app.js 前加载');
ok(html.includes('整数分钟') && !html.includes('placeholder="mm:ss"') && !html.includes('分:秒'), '手动录入界面只要求整数分钟');
ok(html.includes('role="slider"') && html.includes('tabindex="0"'), '时间轴具备滑块与键盘焦点语义');
ok(app.includes('--board-min-width') && css.includes('var(--board-min-width'), '榜单设置最小可读宽度');
ok(app.includes('style="width:38%">队伍') && app.includes('problemPalette') && css.includes('color-mix(in srgb, var(--red) 7%'),
  '榜单按比例分配队伍和成绩列，题目列有独立颜色');
ok(app.includes('ensureEditorial()') && qoj.includes('function selectEditorial') && qoj.includes("x.lang === 'zh-cn'") &&
  qoj.includes('/^en(?:-|$)/i.test(x.lang)') && qoj.includes('|| normalized[0] || null') && app.includes('EDITORIAL_CACHE_V'),
  '完赛题解按钮中文优先，缺中文回退英文/任一附件，只有没有附件才回到比赛页');
ok(!app.includes("kind === 'editorial'") && !read('assets/trainingbar.js').includes("kind: 'editorial'") &&
  app.includes("sig === 'error' ? '查找题解' : '打开题解'"),
  '题解只有一个按钮：训练条不再出查看题解待办，失败仍显示查找题解、成功显示打开题解');
ok(app.includes("m.id === 'dataOverlay' && state.dataReturnToQoj"), 'QOJ 设置比赛先关闭再打开数据源');
ok(app.includes('qojJobs') && app.includes("localStorage.setItem(QOJ_PENDING_KEY"), 'QOJ 待查任务写入独立存储');
ok(!app.includes('clearTimeout(qojPollTimer)'), '旧的单一轮询定时器已移除');
ok(server.includes('runQojExclusive') && server.includes("action === 'session/resume'"), '服务端串行队列与登录态恢复接口存在');
ok(qoj.includes('async function resumeSession') && qoj.includes('authenticated: true'), 'QOJ 适配器提供恢复并验证会话');
ok(server.includes("const VERSION = '2.1.0'") && pkg.version === '2.1.0' && read('docs/releases/v2.1.0.md').includes('v2.1.0'), '服务、工程与发布说明版本均为 2.1.0');
ok(html.indexOf('一分钟上手') > 0 && html.indexOf('<summary>规则与显示口径</summary>') > 0 &&
  html.indexOf('一分钟上手') < html.indexOf('<h3>快捷键</h3>') && html.indexOf('<h3>快捷键</h3>') < html.indexOf('<summary>规则与显示口径</summary>'), '说明首屏先上手/快捷键，规则折叠');

// —— 本轮 UX 工程追加的静态结构断言（不删改上面的旧断言）——
const order = ['core.js', 'records.js', 'trainingbar.js', 'recap.js', 'notice.js', 'app.js'].map(x => html.indexOf('assets/' + x));
ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), '新纯逻辑脚本 core→records→trainingbar→recap→notice→app 顺序正确');
ok(!html.includes('contest-linker.js') && server.includes('ContestLinker.resolve('), '仅由服务端执行比赛关联');
const linker = read('assets/contest-linker.js');
ok(!app.includes('alternativeOnly') && !app.includes('其他赛季') && !linker.includes('alternativeOnly'), '已移除 alternativeOnly 与其他赛季分类');
ok(app.includes('模糊结果（需人工确认）') && app.includes("meta.matchStatus === 'matched'") && app.includes('en: meta.en') &&
  css.includes('.qoj-picker-group'), '前端只自动采用强匹配，其余进入人工确认的模糊结果');
ok(qoj.includes('titles: [title]') && qoj.includes('cur.titles.includes(title)') && qoj.includes('j.schema !== 2') &&
  server.includes("searchParams.get('en')"), '目录保留同版本全部标题并传递英文名');
ok(!html.includes('id="toasts"') && !/\.toasts?\b/.test(css) && !app.includes('#toasts'), '旧 toasts 节点与样式/引用已移除（toast API 保留）');
ok(html.includes('id="myBar"') && html.includes('id="recap"') && html.includes('id="noticeRail"') && html.includes('id="drawerNotice"'),
  '页面有训练条 / 复盘 / rail / drawerNotice 结构');
ok((html.match(/class="modal-notice"/g) || []).length === 4 && (html.match(/class="modal-notice"[^>]*role="alert"/g) || []).length === 4,
  '四个模态框各有 role=alert 的 modal-notice');
ok(html.indexOf('id="myBar"') > html.indexOf('class="filters"') && html.indexOf('id="myBar"') < html.indexOf('class="board-wrap"') &&
  html.indexOf('id="recap"') > html.indexOf('id="myBar"') && html.indexOf('id="recap"') < html.indexOf('class="board-wrap"'),
  '训练条与复盘位于筛选条之后、主榜之前且复盘在训练条后');
ok(/id="myBar"[^>]*aria-label="我的训练条"/.test(html) && !html.includes('id="myBarToggle"') &&
  !html.includes('id="myBarRecord"') && /id="myBarTodo"[^>]*hidden/.test(html),
  '训练条有可读 aria，只保留 QOJ 和即时待办入口');
ok(/id="btnHelp"[^>]*aria-label="快捷键与说明"/.test(html) && /id="drawerClose"[^>]*aria-label="关闭抽屉"/.test(html) &&
  (html.match(/class="icon-btn" data-close title="关闭" aria-label="关闭"/g) || []).length === 5,
  '纯图标帮助/抽屉/弹窗关闭按钮有 aria-label');
ok(/id="drawerNotice"[^>]*role="status"/.test(html) && /id="noticeRail"[^>]*role="status"/.test(html) &&
  html.indexOf('id="noticeRail"') < html.indexOf('class="statusbar"'), '通知 rail 在状态栏上方，抽屉通知有状态语义');
ok(html.includes('id="dataQoj"') && html.includes('id="dataUrl"') &&
  !html.includes('id="qojPickerSearch"') && !html.includes('id="boardPickerSearch"') &&
  html.includes('id="btnDataQojDetect"') && html.includes('id="btnDataQojClear"'),
  '比赛和 QOJ 各一个搜索框，可恢复推荐或取消关联');
ok(/id="dataQojDetails"[^>]*\bopen\b/.test(html) && html.includes('id="dataQojSummary"') && html.includes('id="dataQojState"'),
  'QOJ 关联默认展开且有状态摘要');
ok(app.includes('<button class="btn primary" id="myRecord">记录提交</button>') && app.includes('<details class="mt-more"><summary>更多设置</summary>') &&
  app.includes('id="myChange"') && app.includes('id="myReference"'), '抽屉记录按钮保持 primary，改名/参照进入次级更多设置');
ok(css.includes(':focus-visible') && css.includes('outline: 2px solid var(--focus-ring)') &&
  css.includes('prefers-reduced-motion: reduce'), 'CSS 有可见键盘焦点环与 reduced-motion 覆盖');
ok(css.includes('--surface-0') && css.includes('--text-tertiary') && css.includes('--focus-ring') && css.includes('--surface-raised'),
  'CSS 定义角色 token');
ok(!/\.topbar::after\s*\{[^}]*linear-gradient/.test(css) && !/\.brand-text strong\s*\{[^}]*background-clip:\s*text/.test(css) &&
  !/\.play-btn\s*\{[^}]*radial-gradient/.test(css) && !/\.badge-freeze\s*\{[^}]*animation:\s*pulse/.test(css),
  '顶栏/品牌/播放/封榜的指定装饰噪声已收敛');

// —— 视觉升级 P1：Broadcast Yellow token 合约（只追加，不改旧断言）——
const hasToken = (name, value) => new RegExp('--' + name + '\\s*:\\s*' + value + '\\s*;', 'i').test(css);
ok(hasToken('surface-0', '#070B10') && hasToken('surface-1', '#0C131C') && hasToken('surface-2', '#131E2A') &&
  hasToken('surface-3', '#1B2A3A') && hasToken('surface-raised', '#111B27') && hasToken('brand', '#FFC93C') &&
  hasToken('brand-hover', '#FFD968') && hasToken('brand-ink', '#1A1300') && hasToken('accent', '#66B8FF') &&
  hasToken('text-primary', '#F1F5FA') && hasToken('text-secondary', '#B4C4D4') && hasToken('text-tertiary', '#8B9EB0') &&
  hasToken('line-strong', '#2A3C50') && hasToken('line-subtle', '#1B2938') && hasToken('green', '#4BD17B') &&
  hasToken('red', '#FF7380') && hasToken('amber', '#F5C451') && hasToken('radius-sm', '6px') &&
  hasToken('radius-md', '10px') && hasToken('radius-lg', '14px'),
  'CSS :root 冻结 Broadcast Yellow 角色 token 值');
const oldToken=/--(bg|bg-2|panel|panel-2|panel-3|border|border-soft|text|text-dim|text-mute|accent-2|radius|shadow)\s*[),;:]/;
ok(!oldToken.test(css), '旧色变量名/旧 radius/shadow 名不再残留在 CSS 中');
ok(!css.includes('#1e3category'), '旧 seg 选择器的无效背景声明已清除');
const cssDefined = new Set(Array.from(css.matchAll(/(--[a-z0-9-]+)\s*:/gi), m => m[1].toLowerCase()));
const dynamicVars = new Set(['--board-min-width', '--problem-border', '--problem-tint']);
const cssMissing = Array.from(new Set(Array.from(css.matchAll(/var\((--[a-z0-9-]+)/gi), m => m[1].toLowerCase())))
  .filter(n => !cssDefined.has(n) && !dynamicVars.has(n));
ok(cssMissing.length === 0, '所有 CSS var() 引用都有定义（或属于 JS 注入的动态变量）', cssMissing);
console.log(failed ? '\n失败 ' + failed + ' 项' : '\n全部通过 ✓');
process.exit(failed ? 1 : 0);
