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
      setAttribute(k, v) { this[k] = v; },
      removeAttribute(k) { delete this[k]; },
      getAttribute(k) { return this[k] === undefined ? null : this[k]; },
      hasAttribute(k) { return this[k] !== undefined; }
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
/* rAF 只负责重绘：测试里用空实现，手动调用 _tick 驱动 */
window.requestAnimationFrame = function () { return 0; };

for (const f of ['assets/core.js', 'assets/records.js', 'assets/app.js']) {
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

/* —— 播放进度必须按墙钟走 ——
   窗口被最小化/遮挡时 rAF 会停，进度若按帧累加就会漏掉整段时间。 */
console.log('— 播放进度 —');
let wall = 1800000000000;
const RealDate = Date;
function FakeDate(...args) { return args.length ? new RealDate(...args) : new RealDate(wall); }
FakeDate.now = function () { return wall; };
FakeDate.parse = RealDate.parse;
FakeDate.UTC = RealDate.UTC;
FakeDate.prototype = RealDate.prototype;
ctx.Date = FakeDate;

app.state.mode = '3h';
app.state.view = VP.buildView(ds, '3h');
const V = app.state.view.virtualDuration;
const MIN = 60000;
ok(V === 3 * 3600e3, '3h 模式总长 3 小时', V / 3600e3);
app.state.elapsed = 0;
app.state.finished = false;
app.state.frozen = false;
let ts = performance.now() + 1000;

app._setPlaying(true);
wall += 40 * MIN; ts += 40 * MIN;
app._tick(ts);
ok(app.state.elapsed === 40 * MIN, '遮挡 40 分钟后一帧直接追上', app.state.elapsed / MIN);

wall += 55 * MIN; ts += 55 * MIN;
app._tick(ts);
ok(app.state.elapsed === 95 * MIN, '累计 95 分钟墙钟 = 95 分钟进度', app.state.elapsed / MIN);
ok(!app.state.finished, '还没到 3 小时');

app._setPlaying(false);
const paused = app.state.elapsed;
wall += 60 * MIN; ts += 60 * MIN;
app._tick(ts);
ok(!app.state.playing && app.state.elapsed === paused, '暂停期间进度不动', app.state.elapsed / MIN);

app._setPlaying(true);
wall += 5 * MIN; ts += 5 * MIN;
app._tick(ts);
ok(app.state.elapsed === paused + 5 * MIN, '恢复播放从暂停处接着走', app.state.elapsed / MIN);

app._seekTo(0);
ok(app.state.elapsed === 0 && app.state.playing, '拖回开头后仍在播放');
wall += MIN; ts += MIN;
app._tick(ts);
ok(app.state.elapsed === MIN, '拖动后从新位置计时', app.state.elapsed / MIN);

wall += 3 * 3600e3; ts += 3 * 3600e3;
app._tick(ts);
ok(app.state.finished && app.state.elapsed === V, '到点自动结束并停在末尾', app.state.elapsed);

app._seekTo(0);
app._setPlaying(true);
wall += MIN; ts += MIN;
app._tick(ts);
wall -= 10 * MIN; ts += 1000;
app._tick(ts);
ok(app.state.elapsed === MIN, '墙钟回拨后进度不回退', app.state.elapsed / MIN);
app._setPlaying(false);

console.log(failures ? '\n失败 ' + failures + ' 项' : '\n全部通过 ✓');
process.exit(failures ? 1 : 0);
