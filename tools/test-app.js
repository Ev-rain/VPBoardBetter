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
    const n = {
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
      clientHeight: 600,
      addEventListener() {},
      removeEventListener() {},
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      replaceChildren(c) { this.children = c && c.children ? c.children.slice() : Array.from(arguments); this.children.forEach(x => { x.parentNode = this; }); },
      insertBefore(c) { c.parentNode = this; return c; },
      remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this); },
      getBoundingClientRect() { return { left: 0, top: 0, width: 560, height: 190 }; },
      setAttribute(k, v) { this[k] = v; },
      removeAttribute(k) { delete this[k]; },
      getAttribute(k) { return this[k] === undefined ? null : this[k]; },
      hasAttribute(k) { return this[k] !== undefined; }
    };
    n.classList = {
      _set() { return new Set(String(n.className || '').split(/\s+/).filter(Boolean)); },
      _put(set) { n.className = Array.from(set).join(' '); },
      add() { const s = this._set(); Array.from(arguments).forEach(x => s.add(x)); this._put(s); },
      remove() { const s = this._set(); Array.from(arguments).forEach(x => s.delete(x)); this._put(s); },
      toggle(name, force) {
        const s = this._set();
        const on = force === undefined ? !s.has(name) : !!force;
        if (on) s.add(name); else s.delete(name);
        this._put(s);
        return on;
      },
      contains(name) { return this._set().has(name); }
    };
    n.querySelector = function (inner) { return stub(n.sel + ' ' + inner); };
    n.querySelectorAll = function () { return []; };
    n.focus = function () { document.activeElement = n; };
    n.scrollIntoView = function (opts) { n._scrolled = opts || {}; };
    nodes[sel] = n;
  }
  return nodes[sel];
}

const storage = new Map();
const document = {
  documentElement: { dataset: {} },
  querySelector: stub,
  querySelectorAll(sel) {
    if (sel === '.overlay') return ['#dataOverlay', '#recordOverlay', '#qojOverlay', '#helpOverlay'].map(stub);
    if (sel === '.modal-notice') return ['#dataOverlay', '#recordOverlay', '#qojOverlay', '#helpOverlay'].map(x => stub(x + ' .modal-notice'));
    return [];
  },
  getElementById(id) { return stub('#' + id); },
  activeElement: null,
  contains() { return true; },
  createElement(tag) { const n = stub('el:' + tag + ':' + Object.keys(nodes).length); n.tagName = tag; return n; },
  createDocumentFragment() {
    return { children: [], appendChild(c) { this.children.push(c); c.parentNode = this; return c; } };
  },
  addEventListener() {}
};
const window = {
  document,
  addEventListener() {},
  removeEventListener() {},
  localStorage: {
    getItem(k) { return storage.has(k) ? storage.get(k) : null; },
    setItem(k, v) { storage.set(k, String(v)); },
    removeItem(k) { storage.delete(k); },
    clear() { storage.clear(); }
  },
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
window.matchMedia = function (q) { return { matches: window.__reduceMotion === true && /prefers-reduced-motion/.test(q) }; };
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

['#myBar', '#recap', '#noticeRail', '#drawerNotice', '#drawer', '#dataOverlay', '#recordOverlay', '#qojOverlay', '#helpOverlay'].forEach(s => { stub(s).hidden = true; });
for (const f of ['assets/core.js', 'assets/records.js', 'assets/trainingbar.js', 'assets/recap.js', 'assets/notice.js', 'assets/app.js']) {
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
ok(app.state.rowCache.size <= 60 && app.state.visibleRows.length === 359, '首次只创建视口附近行并保留完整名次索引', { rendered: app.state.rowCache.size, total: app.state.visibleRows.length });
app.state.elapsed = 1000;
app.renderBoard(false);
ok(computeCalls === firstCalls, '没有新提交的秒不重算榜单', computeCalls - firstCalls);

console.log('— 搜索 —');
app.state.search = '__no_such_team__';
app.renderBoard(false);
ok(app.state.rowCache.size === 0 && app.state.visibleRows.length === 0, '搜索无结果时释放行节点并保留空结果', { rendered: app.state.rowCache.size, visible: app.state.visibleRows.length });
ok(app.state.standings && app.state.standings.rows.length === 359, '榜单仍保留全部队伍');
ok(!!app.state.emptyTr, '无匹配时显示空结果行');
app.state.search = '';
app.renderBoard(false);
ok(app.state.rowCache.size <= 60 && app.state.visibleRows.length === 359, '清空搜索后按需恢复视口行');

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

/* ================= 本轮 UX 工程集成断言（只追加） ================= */
console.log('— 训练条 / 撤销 / 通知宿主 / 复盘集成 —');
function freshDataset() {
  return VP.buildDataset({
    config: JSON.parse(fs.readFileSync(path.join(fixture, 'config.json'), 'utf8')),
    teams: JSON.parse(fs.readFileSync(path.join(fixture, 'team.json'), 'utf8')),
    runs: JSON.parse(fs.readFileSync(path.join(fixture, 'run.json'), 'utf8'))
  });
}
const dsI = freshDataset();
const S = app.state;
function resetIntegration() {
  S.dataset = dsI;
  S.mode = 'full';
  S.officialOnly = false;
  S.showMedals = true;
  S.selected = null;
  S.search = '';
  S.finished = false;
  S.playing = false;
  S.frozen = false;
  S.elapsed = 0;
  S.myTeam = null;
  S.myRuns = [];
  dsI.myTeam = null;
  dsI.myRuns = [];
  S.myTeamId = null;
  S.key = 'ux-test-key';
  S.contestKey = 'ux-test-key';
  S.lastDeleted = null;
  S.recapOpen = true;
  S.standings = null;
  S.standingsView = null;
  S.standingsElapsed = -1;
  S.standingsFrozen = null;
  S.standingsOnlyOfficial = null;
  S.renderKey = '';
  stub('#search').value = '';
  stub('#btnEditorial').hidden = true;
  ['#dataOverlay', '#recordOverlay', '#qojOverlay', '#helpOverlay'].forEach(function (s) { stub(s).hidden = true; });
  app._noticeCenter.clear();
  app._renderNotices();
}
resetIntegration();
app.renderBoard(true);
ok(stub('#myBar').hidden === false, '集成：已加载比赛显示训练条');
ok(stub('#myBarTeam').textContent === '未设置我的队伍' && stub('#myBar').classList.contains('no-team'),
  '集成：无我的队伍显示未设置并加 no-team');
ok(stub('#myBarRank').textContent === '—' && stub('#myBarSolved').textContent === '—' && stub('#myBarPenalty').textContent === '—',
  '集成：无队伍的数字字段是破折号，不编造 0');
ok(stub('#myBarQoj').hidden === false && stub('#myBarQoj').textContent === '提交到 QOJ', '集成：无队伍显示 QOJ 提交入口');
ok(stub('#myBarTodo').hidden === true, '集成：无队伍隐藏重复待办');
app._runMyBarAction('qoj');
ok(stub('#teamSetupOverlay').hidden === false, '集成：无队伍点击 QOJ 先打开创建队伍面板');
app._closeModal(stub('#teamSetupOverlay'));

const me = {
  id: VP.ME_ID, name: '我', org: '本机', official: true, unofficial: false, girl: false,
  members: [], coaches: [], location: '', custom: true
};
S.myTeam = me;
S.myTeamId = VP.ME_ID;
dsI.myTeam = me;
dsI.myRuns = [];
S.view = VP.buildView(dsI, 'full');
S.mode = 'full';
S.standings = null;
S.renderKey = '';
app.renderBoard(true);
let myRow = S.standings.rows.find(function (r) { return r.team.id === VP.ME_ID; });
ok(!!myRow && stub('#myBarTeam').textContent === '我', '集成：有队伍时训练条显示队名');
ok(!!myRow && stub('#myBarRank').textContent === String(myRow.rank) && stub('#myBarSolved').textContent === String(myRow.solved) &&
  stub('#myBarPenalty').textContent === String(myRow.penalty), '集成：有队伍无记录显示当前真实 0 过 / 0 罚 / 实际名次');
ok(stub('#myBarTodo').hidden === true, '集成：无待办时不显示重复的记录入口');

app._runMyBarAction('record');
ok(stub('#recordOverlay').hidden === false, '集成：训练条记录提交一步打开记录弹窗');
app._closeModal(stub('#recordOverlay'));
ok(stub('#recordOverlay').hidden === true, '集成：关闭记录弹窗');

S.search = '__ux_no_match__';
stub('#search').value = S.search;
app.renderBoard(false);
ok(S.visibleRows.length === 0 && !S.rowCache.has(VP.ME_ID), '集成：搜索结果为空时不保留榜单行 DOM');
app._jumpToMyRow();
ok(S.search === '' && stub('#search').value === '', '集成：跳行先清空搜索');
let jumpedRow = S.rowCache.get(VP.ME_ID).tr;
ok(!!jumpedRow, '集成：跳行后我的行重新物化');
ok(jumpedRow._scrolled && jumpedRow._scrolled.block === 'center', '集成：跳行滚动到我的行中央');
ok(jumpedRow.classList.contains('jump-target'), '集成：跳行临时高亮');
window.__reduceMotion = true;
app._jumpToMyRow();
ok(S.rowCache.get(VP.ME_ID).tr._scrolled && S.rowCache.get(VP.ME_ID).tr._scrolled.behavior === 'auto', '集成：reduced motion 下跳行用瞬时滚动');
window.__reduceMotion = false;
S.rowCache.get(VP.ME_ID).tr.classList.remove('jump-target');

S.officialOnly = true;
S.standings = null;
S.renderKey = '';
app.renderBoard(true);
myRow = S.standings.rows.find(function (r) { return r.team.id === VP.ME_ID; });
ok(!!myRow && stub('#myBarRank').textContent === String(myRow.rank), '集成：只看正式队伍后训练条读新 standings 的我的名次');
S.officialOnly = false;
S.standings = null;
S.renderKey = '';
app.renderBoard(true);

window.localStorage.setItem('xcpciovp.qojPending.v2', JSON.stringify({ schema: 2, jobs: [
  { jobId: 'j-other', contestKey: 'other-key', state: 'needs_review' },
  { jobId: 'j-a', contestKey: 'ux-test-key', state: 'polling' },
  { jobId: 'j-b', contestKey: 'ux-test-key', state: 'polling' }
] }));
app._loadQojJobs();
ok(stub('#myBarTodo').hidden === false && stub('#myBarTodo').textContent === '评测中 2' && stub('#myBarTodo').dataset.kind === 'judging',
  '集成：待办只统计当前 contestKey 的 QOJ 任务并显示数量');
window.localStorage.setItem('xcpciovp.qojPending.v2', JSON.stringify({ schema: 2, jobs: [] }));
app._loadQojJobs();
ok(stub('#myBarTodo').hidden === true, '集成：无当前比赛任务时回到常驻记录');

/* U-1：撤销脱离抽屉、宿主切换 */
S.myRuns = [{ id: 'r1', teamId: VP.ME_ID, p: 0, t: 600000, realTs: 600000, st: 'AC', raw: 'AC', manual: true, origin: 'manual', note: '', createdAt: 1 }];
dsI.myRuns = S.myRuns;
S.view = VP.buildView(dsI, 'full');
S.mode = 'full';
S.standings = null;
S.renderKey = '';
S.finished = false;
S.elapsed = 0;
app._noticeCenter.clear();
app._renderNotices();
app.renderBoard(true);
app._deleteMyRun('r1');
ok(S.myRuns.length === 0 && S.lastDeleted && S.lastDeleted.record && S.lastDeleted.record.id === 'r1', '集成：deleteMyRun 删除并记录 lastDeleted');
let notices = app._noticeCenter.active();
let undoNotice = notices.find(function (n) { return n.key === 'undo-delete'; });
ok(!!undoNotice && undoNotice.ttlMs === 8000 && undoNotice.action && undoNotice.action.label === '撤销',
  '集成：8 秒撤销进入通知中心，带可执行动作');
ok(stub('#noticeRail').hidden === false && stub('#noticeRail').innerHTML.indexOf('data-notice-action') >= 0, '集成：无浮层时撤销渲染到 rail');

app._openDrawer('my', '我的队伍');
app._renderNotices();
ok(stub('#drawerNotice').hidden === false && stub('#drawerNotice').innerHTML.indexOf(undoNotice.id) >= 0,
  '集成：打开抽屉后同一撤销移至 drawerNotice');
ok(stub('#noticeRail').hidden === true, '集成：宿主切换后 rail 清空隐藏');
app._closeDrawer();
ok(stub('#drawerNotice').hidden === true && stub('#noticeRail').hidden === false && stub('#noticeRail').innerHTML.indexOf(undoNotice.id) >= 0,
  '集成：关闭抽屉后撤销回到 rail，动作与通知仍在');
ok(app._noticeCenter.active().some(function (n) { return n.id === undoNotice.id; }), '集成：切宿主不改通知 id/计时');
const undoResult = app._noticeCenter.runAction(undoNotice.id);
ok(undoResult === true && S.myRuns.length === 1 && S.myRuns[0].id === 'r1' && S.lastDeleted === null,
  '集成：抽屉关闭后撤销动作仍能恢复记录');
ok(!app._noticeCenter.active().some(function (n) { return n.id === undoNotice.id; }), '集成：动作成功后撤销通知被中心移除');
ok(app._noticeCenter.active().some(function (n) { return n.kind === 'ok' && n.text === '已撤销删除'; }), '集成：撤销成功提示保留');

app._noticeCenter.clear();
app._renderNotices();
app._notify({ kind: 'error', key: 'ux-modal-error', text: '<弹窗错误>', ttlMs: 0 });
app._openModal('#helpOverlay');
const modalNoticeStub = stub('#helpOverlay .modal-notice');
ok(modalNoticeStub.hidden === false && modalNoticeStub.innerHTML.indexOf('&lt;弹窗错误&gt;') >= 0 &&
  modalNoticeStub.innerHTML.indexOf('role="alert"') >= 0, '集成：模态框打开时通知迁入该模态框的 modal-notice 并转义');
ok(stub('#noticeRail').hidden === true && stub('#drawerNotice').hidden === true, '集成：模态框为顶层宿主时其他宿主隐藏');
app._closeModal(stub('#helpOverlay'));
ok(modalNoticeStub.hidden === true && stub('#noticeRail').hidden === false &&
  stub('#noticeRail').innerHTML.indexOf('&lt;弹窗错误&gt;') >= 0, '集成：关闭模态框后通知迁回 rail，文本不变');
app._noticeCenter.clear();
app._renderNotices();
app._toast('同文去重', 'ok');
app._toast('同文去重', 'ok');
ok(app._noticeCenter.active().filter(function (n) { return n.text === '同文去重'; }).length === 1, '集成：toast 兼容入口走通知中心并按同文去重');

/* F-1：复盘在已结束时出现，折叠/模式/seek/筛选 */
app._noticeCenter.clear();
app._renderNotices();
S.myTeam = null;
S.myTeamId = null;
S.myRuns = [];
dsI.myTeam = null;
dsI.myRuns = [];
S.officialOnly = false;
S.search = '';
S.mode = '3h';
S.view = VP.buildView(dsI, '3h');
S.elapsed = S.view.virtualDuration;
S.finished = true;
S.frozen = false;
S.recapOpen = true;
S.standings = null;
S.standingsView = null;
S.renderKey = '';
app.renderBoard(true);
ok(stub('#recap').hidden === false && stub('#recapBody').hidden === false, '集成：已结束后默认展开复盘且不隐藏');
let recapHtml = stub('#recapBody').innerHTML;
ok(recapHtml.indexOf('总过题') >= 0 && recapHtml.indexOf('总罚时') >= 0 && recapHtml.indexOf('过题用时') >= 0 &&
  recapHtml.indexOf('仅参考，不参与排名') >= 0 && recapHtml.indexOf('最慢的首次 AC') >= 0 &&
  recapHtml.indexOf('未设置我的队伍') >= 0, '集成：复盘覆盖罚时构成、逐题、最慢首次 AC、三小时参考与未设队伍');
ok((recapHtml.match(/class="recap-kpi"/g) || []).length === 4, '集成：复盘有 4 张 KPI 小卡');
ok(recapHtml.indexOf('class="recap-compose-bar"') >= 0 && recapHtml.indexOf('role="img"') >= 0 &&
  /aria-label="罚时构成/.test(recapHtml) && /过题用时/.test(recapHtml) && /失败罚时/.test(recapHtml) &&
  recapHtml.indexOf('recap-compose-seg ac') >= 0 && recapHtml.indexOf('recap-compose-seg fail') >= 0 &&
  recapHtml.indexOf('NaN') < 0 && recapHtml.indexOf('undefined') < 0, '集成：复盘有可访问的罚时构成堆叠条');
ok(stub('#recapRange').textContent === '全部队伍', '集成：复盘标题旁标注全部队伍');
ok(stub('#recapToggle').getAttribute('aria-expanded') === 'true' && stub('#recapToggle').textContent === '收起', '集成：复盘展开时按钮文案/aria 正确');
S.recapOpen = false;
app._renderRecap();
ok(stub('#recap').hidden === false && stub('#recapBody').hidden === true && stub('#recapToggle').getAttribute('aria-expanded') === 'false' &&
  stub('#recapToggle').textContent === '展开', '集成：复盘收起只隐藏主体，标题行仍可再展开');
app._toggleRecap();
ok(S.recapOpen === true && stub('#recapBody').hidden === false, '集成：点击复盘开关可再展开');
S.recapOpen = false;
app._renderRecap();
app._setMode('full');
ok(S.mode === 'full' && S.finished === true && S.recapOpen === false && stub('#recap').hidden === false && stub('#recapBody').hidden === true,
  '集成：切模式仍结束时重算概览并保持折叠偏好');
S.recapOpen = true;
app._renderRecap();
ok(stub('#recapBody').innerHTML.indexOf('仅参考，不参与排名') < 0, '集成：完整模式不强调三小时折算参考');
S.officialOnly = true;
S.standings = null;
S.standingsView = null;
S.renderKey = '';
app.renderBoard(true);
ok(stub('#recapRange').textContent === '只看正式队伍' && stub('#recapBody').innerHTML.indexOf('总过题') >= 0,
  '集成：只看正式队伍时复盘标题旁范围同步，摘要照常生成');
const beforeSearchRecap = stub('#recapBody').innerHTML;
S.search = '__ux_no_match__';
app.renderBoard(false);
ok(stub('#recapBody').innerHTML === beforeSearchRecap, '集成：搜索只藏行，不改复盘汇总');
S.search = '';
app._seekTo(0);
ok(S.finished === false && stub('#recap').hidden === true, '集成：往回 seek 隐藏复盘');
app._seekTo(S.view.virtualDuration);
ok(S.finished === true && stub('#recap').hidden === false && stub('#recapBody').hidden === false, '集成：再次到终点复盘重新出现');

/* 题解入口：旧版“只认中文”写下的 {none:true} 缓存不能让按钮一直停在比赛页 */
(async function editorialIntegration() {
  const qojCalls = [];
  window.QOJ = {
    available: true,
    editorial: function (url) {
      qojCalls.push(url);
      return Promise.resolve({
        ok: true,
        pick: { href: 'https://qoj.ac/contest/1093/editorial/77', text: 'Tutorials (en)' },
        items: [{ text: 'Tutorials (en)', href: 'https://qoj.ac/contest/1093/editorial/77' }]
      });
    }
  };
  // 旧版还会把 editorialLoading 一起写进缓存：读回来若不清掉，按钮会永远停在“查找题解…”
  window.localStorage.setItem('xcpciovp.qoj.v2', JSON.stringify({ byContest: {
    'ux-test-key': { url: 'https://qoj.ac/contest/1093', editorial: { none: true }, editorialLoading: true }
  } }));
  app.loadQoj();
  ok(!S.qoj.byContest['ux-test-key'].editorialLoading, '集成：读回缓存时清掉旧版写入的 editorialLoading 瞬时状态');
  S.finished = true;
  app._updateEditorialBtn();
  ok(stub('#btnEditorial').textContent === '查找中…', '集成：查找题解期间按钮显示查找中…');
  for (let i = 0; i < 6; i++) await Promise.resolve();
  const cur = S.qoj.byContest['ux-test-key'];
  ok(qojCalls.length === 1 && qojCalls[0] === 'https://qoj.ac/contest/1093',
    '集成：旧版只认中文留下的 none 缓存被丢弃并重新查找');
  ok(!!cur.editorial && cur.editorial.url === 'https://qoj.ac/contest/1093/editorial/77' && cur.editorial.v === 2,
    '集成：重新查到的英文题解写回带版本的缓存');
  ok(stub('#btnEditorial').hidden === false && stub('#btnEditorial').textContent === '打开题解',
    '集成：有英文题解附件时按钮显示打开题解，而不是打开比赛页');
  const persisted = JSON.parse(window.localStorage.getItem('xcpciovp.qoj.v2'));
  ok(!('editorialLoading' in persisted.byContest['ux-test-key']), '集成：写回缓存不包含 editorialLoading 瞬时状态');

  // 完赛后“只有一个题解按钮”：训练条不再冒出第二个查看题解待办
  S.myTeam = me;
  S.myTeamId = VP.ME_ID;
  S.finished = true;
  S.standings = null;
  S.standingsView = null;
  S.renderKey = '';
  app.renderBoard(true);
  app._renderMyBar();
  ok(stub('#myBarTodo').hidden === true && stub('#btnEditorial').hidden === false,
    '集成：完赛后题解只在复盘标题旁有按钮，训练条没有第二个题解待办');

  let opened = '';
  window.fetch = function (url) {
    opened = String(url);
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ ok: true }); } });
  };
  await app._openEditorial();
  ok(opened === '/api/open?url=' + encodeURIComponent('https://qoj.ac/contest/1093/editorial/77'),
    '集成：点击题解按钮用默认浏览器打开英文题解附件');

  /* 查找失败时提示真实原因（例如 QOJ 登录过期），而不是笼统的“暂时无法读取题解” */
  app._noticeCenter.clear();
  window.QOJ.editorial = function () { return Promise.reject(new Error('请先登录 QOJ')); };
  cur.editorial = { none: true };
  app._updateEditorialBtn();
  for (let i = 0; i < 8; i++) await Promise.resolve();
  ok(app._noticeCenter.active().some(function (n) { return n.text.indexOf('QOJ 登录已过期') >= 0; }),
    '集成：题解查找失败时提示真实原因（登录过期）');
  ok(stub('#btnEditorial').textContent === '查找题解' && stub('#btnEditorial').title.indexOf('请先登录 QOJ') >= 0,
    '集成：查找失败后按钮依旧显示查找题解并带失败原因');

  // 失败后再点「查找题解」重试：按钮立刻显示查找中…
  let releaseRetry;
  window.QOJ.editorial = function () { return new Promise(function (res) { releaseRetry = res; }); };
  const retry = app._openEditorial();
  ok(stub('#btnEditorial').textContent === '查找中…', '集成：失败后点击查找题解立刻显示查找中…');
  releaseRetry({ ok: true, pick: { href: 'https://qoj.ac/contest/1093/editorial/79', text: 'Tutorials (en)' }, items: [] });
  await retry;
  ok(opened === '/api/open?url=' + encodeURIComponent('https://qoj.ac/contest/1093/editorial/79'),
    '集成：失败后重试查找到附件后直接打开');

  /* 登录过期：有记住的账号密码时先自动重登并重查；登不上才提示 */
  window.localStorage.setItem('xcpciovp.qojlogin.v1', JSON.stringify({ user: 'demo', pass: 'secret', remember: true }));
  const loginCalls = [];
  let editorialCalls = 0;
  window.QOJ = {
    available: true,
    editorial: function () {
      editorialCalls++;
      if (editorialCalls === 1) return Promise.reject(new Error('请先登录 QOJ'));
      return Promise.resolve({ ok: true, pick: { href: 'https://qoj.ac/contest/1093/editorial/78', text: 'Tutorials (en)' }, items: [] });
    },
    login: function (u, p) { loginCalls.push([u, p]); return Promise.resolve({ ok: true, user: 'demo' }); }
  };
  delete cur.editorial;
  cur.editorialErrAt = 0;
  cur.editorialLoading = false;
  S.qoj.loggedIn = false;
  app._noticeCenter.clear();
  app._updateEditorialBtn();
  for (let i = 0; i < 40; i++) await Promise.resolve();
  ok(loginCalls.length === 1 && loginCalls[0][0] === 'demo' && loginCalls[0][1] === 'secret',
    '集成：题解提示未登录时用记住的账号密码自动重新登录');
  ok(editorialCalls === 2 && !!cur.editorial && cur.editorial.url === 'https://qoj.ac/contest/1093/editorial/78' && S.qoj.loggedIn === true,
    '集成：自动重登成功后重查题解并拿到附件');
  ok(stub('#btnEditorial').textContent === '打开题解' && !app._noticeCenter.active().some(function (n) { return n.text.indexOf('登录已过期') >= 0; }),
    '集成：自动重登成功时不弹登录过期提示');

  window.QOJ.login = function () { return Promise.reject(new Error('用户名或密码错误')); };
  window.QOJ.editorial = function () { return Promise.reject(new Error('请先登录 QOJ')); };
  delete cur.editorial;
  cur.editorialErrAt = 0;
  cur.editorialLoading = false;
  app._noticeCenter.clear();
  app._updateEditorialBtn();
  for (let i = 0; i < 40; i++) await Promise.resolve();
  ok(app._noticeCenter.active().some(function (n) { return n.text.indexOf('QOJ 登录已过期') >= 0; }),
    '集成：自动重登失败后才提示手动重新登录');
  ok(stub('#btnEditorial').textContent === '查找题解', '集成：自动重登失败后按钮仍是查找题解，可再试');
})().then(function () {
  console.log(failures ? '\n失败 ' + failures + ' 项' : '\n全部通过 ✓');
  process.exit(failures ? 1 : 0);
}, function (e) { console.error(e); process.exit(1); });
