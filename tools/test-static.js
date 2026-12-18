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
ok(app.includes("m.id === 'dataOverlay' && state.dataReturnToQoj"), 'QOJ 设置比赛先关闭再打开数据源');
ok(app.includes('qojJobs') && app.includes("localStorage.setItem(QOJ_PENDING_KEY"), 'QOJ 待查任务写入独立存储');
ok(!app.includes('clearTimeout(qojPollTimer)'), '旧的单一轮询定时器已移除');
ok(server.includes('runQojExclusive') && server.includes("action === 'session/resume'"), '服务端串行队列与登录态恢复接口存在');
ok(qoj.includes('async function resumeSession') && qoj.includes('authenticated: true'), 'QOJ 适配器提供恢复并验证会话');
ok(server.includes("const VERSION = '2.0.0'") && pkg.version === '2.0.0', '服务与工程版本均为 2.0.0');
ok(html.indexOf('一分钟上手') > 0 && html.indexOf('<summary>规则与显示口径</summary>') > 0 &&
  html.indexOf('一分钟上手') < html.indexOf('<h3>快捷键</h3>') && html.indexOf('<h3>快捷键</h3>') < html.indexOf('<summary>规则与显示口径</summary>'), '说明首屏先上手/快捷键，规则折叠');
console.log(failed ? '\n失败 ' + failed + ' 项' : '\n全部通过 ✓');
process.exit(failed ? 1 : 0);
