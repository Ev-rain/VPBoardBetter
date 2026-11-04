/* 界面层集成测试：用 vm + 最小 DOM 桩验证播放缓存与搜索不销毁行。
   用法：node tools/test-app.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');

const nodes = {};
function stub(sel) {
  if (!nodes[sel]) {
    nodes[sel] = {
      sel: sel,
      innerHTML: '',
      textContent: '',
      dataset: {},
      hidden: false,
      checked: false,
      value: '',
      style: {},
      className: '',
      title: '',
      children: [],
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener() {},
      removeEventListener() {},
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      insertBefore(c) { c.parentNode = this; return c; },
      remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); },
      getBoundingClientRect() { return { left: 0, top: 0, width: 560, height: 190 }; },
      setAttribute() {}
    };
  }
  return nodes[sel];
}

const document = {
  documentElement: { dataset: {} },
  querySelector: stub,
  querySelectorAll() { return []; },
  getElementById() { return null; },
  createElement(tag) { const n = stub('el:' + tag); n.tagName = tag; return n; },
  addEventListener() {}
};
const window = {
  document,
  addEventListener() {},
  removeEventListener() {},
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  location: { search: '', href: 'http://127.0.0.1:8787/' },
  navigator: { userAgent: 'node' },
  screen: { availWidth: 1920, availHeight: 1080 },
  setTimeout() { return 0; },
  clearTimeout() {},
  setInterval() { return 0; },
  clearInterval() {},
  fetch() { return Promise.reject(new Error('no net')); },
  URLSearchParams,
  console
};
window.window = window;

const ctx = vm.createContext(window);
ctx.window = window;
ctx.document = document;
ctx.localStorage = window.localStorage;
ctx.setTimeout = window.setTimeout;
ctx.clearTimeout = window.clearTimeout;
ctx.URLSearchParams = URLSearchParams;
ctx.performance = performance;

for (const f of ['assets/core.js', 'assets/app.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}

const VP = window.VP;
const app = window.VPApp;
app._cacheEls();
const fixture = path.join(root, 'fixtures/icpc_50th_nanjing');
const ds = VP.buildDataset({
  config: JSON.parse(fs.readFileSync(path.join(fixture, 'config.json'), 'utf8')),
  teams: JSON.parse(fs.readFileSync(path.join(fixture, 'team.json'), 'utf8')),
  runs: JSON.parse(fs.readFileSync(path.join(fixture, 'run.json'), 'utf8'))
});
app.state.dataset = ds;
app.state.view = VP.buildView(ds, 'full');
app.state.mode = 'full';
app.state.elapsed = 0;

let computeCalls = 0;
const originalCompute = VP.computeStandings;
VP.computeStandings = function () {
  computeCalls++;
  return originalCompute.apply(VP, arguments);
};

let failures = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failures++; console.log('  ✗ ' + msg + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

console.log('— 安静时段 —');
app.renderBoard(true);
const firstCalls = computeCalls;
ok(app.state.rowCache.size === 359, '首次渲染 359 行', app.state.rowCache.size);
app.state.elapsed = 1000;
app.renderBoard(false);
ok(computeCalls === firstCalls, '没有新提交的秒不重算榜单', computeCalls - firstCalls);

console.log('— 搜索 —');
app.state.search = '__no_such_team__';
app.renderBoard(false);
ok(app.state.rowCache.size === 359, '搜索无结果时不销毁行缓存', app.state.rowCache.size);
ok(app.state.standings && app.state.standings.rows.length === 359, '榜单仍保留全部队伍');
ok(Array.from(app.state.rowCache.values()).every(function (r) { return r.tr.hidden; }), '无匹配时所有行隐藏');
app.state.search = '';
app.renderBoard(false);
ok(app.state.rowCache.size === 359, '清空搜索后行缓存仍完整');
ok(Array.from(app.state.rowCache.values()).every(function (r) { return !r.tr.hidden; }), '清空搜索后所有行恢复显示');

console.log(failures ? '\n失败 ' + failures + ' 项' : '\n全部通过 ✓');
process.exit(failures ? 1 : 0);
