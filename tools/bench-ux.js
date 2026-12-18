#!/usr/bin/env node
/* 开发用 UX 基线工具（零 npm 依赖）：
   - --bench：359 队真实 fixture + 固定种子 3000 队合成 fixture 的性能采样
   - --screens：2 个 CSS 视口 × 3 个 DPR × 8 个页面状态的截图矩阵与对比度原始值
   - --report：把两轮性能 JSON 与截图矩阵 JSON 汇总成 Markdown
   只在本地启动现有 server.js 与 headless Edge，不改页面、不读用户 profile。 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const { performance } = require('perf_hooks');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_VERSION = 'ux-bench-1';
const BASE_FIXTURE = 'fixtures/icpc_50th_nanjing';
const BENCH_FIXTURE = 'fixtures/_bench-3000';
const SYNTH_SEED = 20261218;
const BENCH_VIEWPORT = { width: 1440, height: 900 };
const SCREEN_VIEWPORTS = [{ width: 1440, height: 900 }, { width: 926, height: 768 }];
const SCREEN_DPRS = [{ label: 'z100', dpr: 1 }, { label: 'z125', dpr: 1.25 }, { label: 'z150', dpr: 1.5 }];
const STATES = [
  { id: 'intro', label: '首页空态', q: '' },
  { id: 'mid', label: '训练中主榜', q: '&demo=' + BASE_FIXTURE + '&reset=1&mode=3h&t=3600' },
  { id: 'freeze', label: '封榜中主榜', q: '&demo=' + BASE_FIXTURE + '&reset=1&mode=3h&t=9000' },
  { id: 'finished', label: '已结束主榜', q: '&demo=' + BASE_FIXTURE + '&reset=1&mode=3h&t=10800' },
  { id: 'my', label: '我的队伍抽屉', q: '&demo=' + BASE_FIXTURE + '&reset=1&mode=3h&t=3600&panel=my' },
  { id: 'record', label: '记录提交弹窗', q: '&demo=' + BASE_FIXTURE + '&reset=1&mode=3h&t=3600&panel=record' },
  { id: 'data', label: '数据源弹窗', q: '&demo=' + BASE_FIXTURE + '&reset=1&mode=3h&t=3600&panel=data' },
  { id: 'help', label: '帮助', q: '&demo=' + BASE_FIXTURE + '&reset=1&mode=3h&t=3600&panel=help' }
];
const CONTRAST_SELECTORS = [
  '.brand-text strong', '.brand-text span', '.contest-head h1', '.contest-head .meta',
  '.clock-main', '.clock-sub', '.tick-labels', '.seg button.on', '.badge-freeze',
  '.filters .legend .lg', '.board thead th', '.board thead th .plabel', '.team-org',
  '.solved-cell', '.penalty-cell', '.cell.ac', '.cell.ac .a-wrong', '.cell.wa',
  '.statusbar', '.modal-head h2', '.field-hint', '.drawer-head', '.help-body .muted'
];

function parseArgs(argv) {
  const out = { _: [] };
  for (const a of argv) {
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq < 0) out[a.slice(2)] = true;
    else out[a.slice(2, eq)] = a.slice(eq + 1);
  }
  return out;
}
const args = parseArgs(process.argv.slice(2));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}
function sha256File(file) { return sha256(fs.readFileSync(file)); }
function fixtureInfo(rel) {
  const dir = path.join(ROOT, rel);
  const config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  const teams = JSON.parse(fs.readFileSync(path.join(dir, 'team.json'), 'utf8'));
  const runs = JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'));
  const h = crypto.createHash('sha256');
  for (const name of ['config.json', 'team.json', 'run.json']) {
    h.update(name + '\0');
    h.update(fs.readFileSync(path.join(dir, name)));
    h.update('\0');
  }
  return { path: rel + '/', config, teams, runs, datasetHash: h.digest('hex') };
}

function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s += 0x6D2B79F5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 语义不变地复制南京 fixture：3000 队 = 原 359 队 + 固定种子轮转复制的 2641 队，
   每队复制对应源队的全部提交；总数固定可复算，不依赖随机采样漂移。 */
function buildSyntheticFixture() {
  const src = fixtureInfo(BASE_FIXTURE);
  const teams = src.teams.slice();
  const runs = src.runs.slice();
  const targetTeams = 3000;
  const byTeam = new Map();
  for (const r of src.runs) {
    if (!byTeam.has(r.team_id)) byTeam.set(r.team_id, []);
    byTeam.get(r.team_id).push(r);
  }
  let nextRunId = 900000;
  for (let i = src.teams.length; i < targetTeams; i++) {
    const base = src.teams[i % src.teams.length];
    const id = 'B' + String(i).padStart(4, '0');
    const team = Object.assign({}, base, {
      id: id,
      name: String(base.name || id) + ' · 合成#' + String(i + 1).padStart(4, '0'),
      organization: String(base.organization || '合成场') + '（合成）',
      location: id,
      icpc_id: 'bench-' + id
    });
    teams.push(team);
    for (const raw of (byTeam.get(base.id) || [])) {
      runs.push(Object.assign({}, raw, { id: nextRunId++, team_id: id }));
    }
  }
  const config = Object.assign({}, src.config, {
    contest_name: '南京站 · 性能合成场（3000 队，固定种子 ' + SYNTH_SEED + '）'
  });
  const dir = path.join(ROOT, BENCH_FIXTURE);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config));
  fs.writeFileSync(path.join(dir, 'team.json'), JSON.stringify(teams));
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify(runs));
  const info = fixtureInfo(BENCH_FIXTURE);
  info.params = {
    seed: SYNTH_SEED, source: BASE_FIXTURE, targetTeams: targetTeams,
    copiedTeams: targetTeams - src.teams.length, copyRule: 'team i copies source team (i % 359) and all its runs',
    runIdStart: 900000, sourceRuns: src.runs.length, syntheticRuns: runs.length
  };
  return info;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}
async function waitHttp(url, timeoutMs, label) {
  const until = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < until) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
      last = 'HTTP ' + r.status;
    } catch (e) { last = e.message; }
    await sleep(80);
  }
  throw new Error(label + ' did not become ready: ' + last);
}
async function startServer() {
  const port = await getFreePort();
  const proc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, windowsHide: true,
    env: Object.assign({}, process.env, { PORT: String(port) }),
    /* 沙箱/低完整性进程里管道可能被拒；基线只需要健康检查，不要子进程日志管道。 */
    stdio: 'ignore'
  });
  try {
    await waitHttp('http://127.0.0.1:' + port + '/api/health', 15000, 'server');
  } catch (e) {
    try { proc.kill(); } catch (_) {}
    throw new Error(e.message);
  }
  return { port, proc };
}
function edgePath() {
  const candidates = [
    process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium'
  ].filter(Boolean);
  const found = candidates.find(p => fs.existsSync(p));
  if (!found) throw new Error('找不到 Edge/Chrome；用 EDGE_PATH 指定浏览器路径');
  return found;
}

class CDP {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    this.lastError = null;
  }
  connect() {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url); } catch (e) { return reject(e); }
      this.ws = ws;
      const timer = setTimeout(() => { try { ws.close(); } catch (_) {} reject(new Error('CDP connect timeout')); }, 10000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(this); });
      ws.addEventListener('error', e => { clearTimeout(timer); reject(new Error('CDP websocket error: ' + (e.message || 'unknown'))); });
      ws.addEventListener('message', ev => {
        let msg;
        try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); }
        catch (e) { return; }
        if (msg.id) {
          const p = this.pending.get(msg.id);
          if (!p) return;
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else p.resolve(msg.result || {});
        } else if (msg.method) {
          const list = this.handlers.get(msg.method);
          if (list) for (const fn of list.slice()) fn(msg.params || {});
        }
      });
      ws.addEventListener('close', () => {
        for (const p of this.pending.values()) p.reject(new Error('CDP closed: ' + (this.lastError || '')));
        this.pending.clear();
      });
    });
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  once(method, timeoutMs) {
    return new Promise((resolve, reject) => {
      const list = this.handlers.get(method) || [];
      const fn = p => {
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
        clearTimeout(timer);
        resolve(p);
      };
      const timer = setTimeout(() => {
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
        reject(new Error('CDP event timeout: ' + method));
      }, timeoutMs || 60000);
      list.push(fn);
      this.handlers.set(method, list);
    });
  }
  send(method, params, timeoutMs) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('CDP timeout: ' + method));
      }, timeoutMs || 120000);
      this.pending.set(id, {
        resolve: v => { clearTimeout(timer); resolve(v); },
        reject: e => { clearTimeout(timer); reject(e); }
      });
      try { this.ws.send(JSON.stringify({ id, method, params: params || {} })); }
      catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

async function launchBrowser() {
  const port = await getFreePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vpb-ux-bench-'));
  const exe = edgePath();
  const logFile = path.join(profile, 'browser.log');
  const logFd = fs.openSync(logFile, 'w');
  const edgeArgs = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--metrics-recording-only', '--mute-audio', '--hide-scrollbars=false',
    '--enable-precise-memory-info', '--remote-allow-origins=*',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
    '--window-size=1440,900', 'about:blank'
  ];
  /* 某些受限终端里 Chromium 的子进程沙箱会让 mojo 通道被拒；仅本机临时 profile 调试时可显式关闭。 */
  if (process.env.VPB_BENCH_NO_SANDBOX === '1') edgeArgs.unshift('--no-sandbox');
  if (process.env.VPB_BENCH_EXTRA_ARGS) edgeArgs.push(...process.env.VPB_BENCH_EXTRA_ARGS.split(/\s+/).filter(Boolean));
  const proc = spawn(exe, edgeArgs, { windowsHide: true, stdio: ['ignore', logFd, logFd] });
  try { fs.closeSync(logFd); } catch (_) {}
  let version;
  try {
    version = await (await waitHttp('http://127.0.0.1:' + port + '/json/version', 20000, 'browser')).json();
    const list = await (await waitHttp('http://127.0.0.1:' + port + '/json/list', 8000, 'browser pages')).json();
    let page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!page) {
      const r = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' });
      page = await r.json();
    }
    const cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Performance.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: [
      '(function(){',
      '  window.__benchLong = {count:0,totalMs:0,maxMs:0};',
      '  window.__benchLongSupported = false;',
      '  try {',
      '    new PerformanceObserver(function(list){',
      '      var o = window.__benchLong;',
      '      list.getEntries().forEach(function(e){ o.count++; o.totalMs += e.duration; if (e.duration > o.maxMs) o.maxMs = e.duration; });',
      '    }).observe({entryTypes:["longtask"]});',
      '    window.__benchLongSupported = true;',
      '  } catch (e) {}',
      '})();'
    ].join('\n') });
    return { port, profile, proc, exe, version, cdp, stderr: () => err };
  } catch (e) {
    let tail = '';
    try { tail = fs.readFileSync(logFile, 'utf8').slice(-2000); } catch (_) {}
    try { proc.kill(); } catch (_) {}
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); } catch (_) {}
    throw new Error(e.message + (tail ? '\n--- browser log ---\n' + tail : ''));
  }
}
async function closeBrowser(b) {
  if (!b) return;
  try { b.cdp.close(); } catch (_) {}
  try { b.proc.kill(); } catch (_) {}
  await sleep(250);
  try { fs.rmSync(b.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); } catch (_) {}
}
async function stopServer(s) {
  if (!s) return;
  try { s.proc.kill(); } catch (_) {}
  await sleep(150);
}

async function evaluate(cdp, expr, awaitPromise, timeoutMs) {
  const r = await cdp.send('Runtime.evaluate', {
    expression: expr, awaitPromise: !!awaitPromise, returnByValue: true, userGesture: true
  }, timeoutMs || 180000);
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error('Runtime.evaluate failed: ' + ((d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown'));
  }
  return r.result ? r.result.value : undefined;
}
async function waitReady(cdp, demo, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 90000);
  while (Date.now() < deadline) {
    const s = await evaluate(cdp, `(function(){
      var d = document.documentElement;
      return { ready: document.readyState, appReady: d.dataset.ready === '1', error: d.dataset.error || '' };
    })()`);
    if (s.error) throw new Error('page error: ' + s.error);
    if (demo ? s.appReady : s.ready === 'complete') {
      if (demo) return;
      await sleep(80);
      return;
    }
    await sleep(15);
  }
  const dump = await evaluate(cdp, `({err:document.documentElement.dataset.error||'', left:(document.getElementById('statusLeft')||{}).textContent||'', html:document.documentElement.outerHTML.length})`).catch(() => ({}));
  throw new Error('page did not become ready: ' + JSON.stringify(dump));
}
async function navigate(cdp, url, demo, timeoutMs) {
  const loaded = cdp.once('Page.loadEventFired', timeoutMs || 90000);
  await cdp.send('Page.navigate', { url });
  await loaded;
  await waitReady(cdp, demo, timeoutMs);
}
async function setViewport(cdp, width, height, dpr) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: dpr, mobile: false
  });
}
async function settleFrames(cdp) {
  await evaluate(cdp, 'new Promise(function(r){ requestAnimationFrame(function(){ requestAnimationFrame(function(){ r(true); }); }); })', true, 15000);
}

function percentile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function round(n, digits) {
  if (n == null || !Number.isFinite(n)) return null;
  const m = Math.pow(10, digits == null ? 2 : digits);
  return Math.round(n * m) / m;
}
function aggregate(nums) {
  const a = nums.filter(x => typeof x === 'number' && Number.isFinite(x)).slice().sort((x, y) => x - y);
  return {
    runs: a.length,
    median: round(percentile(a, 0.5)), p95: round(percentile(a, 0.95)),
    max: round(a.length ? a[a.length - 1] : null), min: round(a.length ? a[0] : null),
    mean: round(a.length ? a.reduce((s, x) => s + x, 0) / a.length : null)
  };
}
function gitState() {
  let commit = 'unknown', dirty = null;
  try {
    commit = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
  } catch (_) {}
  return { commit, dirty };
}
function environment() {
  const gs = gitState();
  const cpus = os.cpus();
  return {
    date: new Date().toISOString(), machine: os.hostname(),
    cpu: cpus.length ? cpus[0].model.trim() : 'unknown', cpuCount: cpus.length,
    memoryGB: round(os.totalmem() / 1073741824, 1),
    os: os.type() + ' ' + os.release() + ' ' + os.arch(),
    commit: gs.commit, dirty: gs.dirty, scriptVersion: SCRIPT_VERSION
  };
}

const LONG_RESET = '(window.__benchLong={count:0,totalMs:0,maxMs:0})';
const RAF = 'var raf=function(){return new Promise(function(r){requestAnimationFrame(function(){r(true);});});};';
async function readLong(cdp) {
  const lt = await evaluate(cdp, '(window.__benchLong||{count:0,totalMs:0,maxMs:0})');
  const mem = await evaluate(cdp, '(function(){try{return performance.memory?performance.memory.usedJSHeapSize/1048576:null;}catch(e){return null;}})()');
  return { longTaskCount: lt.count || 0, longTaskMs: round(lt.totalMs || 0), longTaskMax: round(lt.maxMs || 0), heapMB: mem == null ? null : round(mem) };
}
function perfSample(key, value, long, extra) {
  return Object.assign({ key, value: round(value, 3) }, long, extra || {});
}

async function measureLoad(cdp, baseUrl, sampleIndex) {
  const url = baseUrl + '&bench=' + Date.now() + '-' + sampleIndex + Math.random().toString(36).slice(2, 7);
  const t0 = performance.now();
  const loaded = cdp.once('Page.loadEventFired', 120000);
  await cdp.send('Page.navigate', { url });
  await loaded;
  await waitReady(cdp, true, 120000);
  const dt = performance.now() - t0;
  await sleep(100);
  const long = await readLong(cdp);
  return perfSample('load', dt, long, {});
}
async function measureAction(cdp, baseUrl, action, sampleIndex) {
  if (action === 'load') return measureLoad(cdp, baseUrl, sampleIndex);
  await navigate(cdp, baseUrl + '&benchaction=' + action + '-' + sampleIndex, true, 120000);
  await settleFrames(cdp);
  let expr;
  if (action === 'modeSwitch') {
    expr = '(async function(){' + RAF + 'var t0=performance.now();' +
      'var full=document.querySelector("#modeSeg button[data-mode=\\"full\\"]");full.click();await raf();' +
      'var three=document.querySelector("#modeSeg button[data-mode=\\"3h\\"]");three.click();await raf();' +
      'return performance.now()-t0;})()';
  } else if (action === 'eventRedraw') {
    expr = '(async function(){' + RAF +
      'var st=VPApp.state; if(!st.view) throw new Error("no view");' +
      'var times=Array.from(new Set(st.view.runs.map(function(r){return r.t;}))).filter(function(t){return t>3600000;}).sort(function(a,b){return a-b;}).slice(0,200);' +
      'if(times.length<200) throw new Error("not enough event times: "+times.length);' +
      'VPApp._seekTo(times[0]-1000); await raf();' +
      'var t0=performance.now(); for(var i=0;i<times.length;i++){VPApp._seekTo(times[i]);await raf();}' +
      'return (performance.now()-t0)/times.length;})()';
  } else if (action === 'search') {
    expr = '(async function(){' + RAF +
      'var st=VPApp.state; var rows=st.standings.rows; if(!rows.length) throw new Error("no rows");' +
      'var input=document.querySelector("#search"); if(!input) throw new Error("no search");' +
      'var qs=[rows[0].team.name, rows[0].team.organization||rows[0].team.school||"大学", "__ux_bench_no_match__", ""];' +
      'var t0=performance.now(); for(var i=0;i<qs.length;i++){input.value=String(qs[i]);input.dispatchEvent(new Event("input",{bubbles:true}));await raf();}' +
      'return (performance.now()-t0)/qs.length;})()';
  } else if (action === 'scroll') {
    expr = '(async function(){' + RAF +
      'var wrap=document.querySelector("#boardWrap"); if(!wrap) throw new Error("no boardWrap");' +
      'wrap.scrollTop=0; await raf(); await raf();' +
      'var tr=document.querySelector("#boardBody tr"); var step=tr?tr.getBoundingClientRect().height:38;' +
      'var stamps=[performance.now()]; var t0=stamps[0];' +
      'await new Promise(function(resolve){var n=0;function f(ts){stamps.push(ts);n++;if(n>=100){resolve();return;}wrap.scrollTop=n*step;requestAnimationFrame(f);}wrap.scrollTop=step;requestAnimationFrame(f);});' +
      'var intervals=[];for(var i=1;i<stamps.length;i++)intervals.push(stamps[i]-stamps[i-1]);' +
      'return {duration:performance.now()-t0,intervals:intervals,step:step};})()';
  } else if (action === 'drawer') {
    expr = '(async function(){' + RAF +
      'var t0=performance.now(); var b=document.querySelector("#btnMyTeam"); if(!b) throw new Error("no btnMyTeam"); b.click(); await raf();' +
      'var c=document.querySelector("#drawerClose"); if(!c) throw new Error("no drawerClose"); c.click(); await raf();' +
      'return performance.now()-t0;})()';
  } else throw new Error('unknown action: ' + action);

  await evaluate(cdp, LONG_RESET);
  const t0 = performance.now();
  const value = await evaluate(cdp, expr, true, 300000);
  const wall = performance.now() - t0;
  await sleep(70);
  const long = await readLong(cdp);
  if (action === 'scroll') {
    const intervals = (value.intervals || []).filter(x => x > 0).sort((a, b) => a - b);
    return perfSample('scroll', value.duration != null ? value.duration : wall, long, {
      frameP50: round(percentile(intervals, 0.5)), frameP95: round(percentile(intervals, 0.95)),
      droppedFrames: intervals.filter(x => x > 25).length, frameSamples: intervals.length, rowStepPx: round(value.step)
    });
  }
  return perfSample(action, typeof value === 'number' ? value : wall, long, {});
}
const ACTIONS = ['load', 'modeSwitch', 'search', 'scroll', 'drawer'];
const ACTION_UNITS = {
  load: '导航 → ready（ms/次）', modeSwitch: '完整→3h 切一轮（ms/次）',
  eventRedraw: '每提交事件 seek→下一帧（ms/事件）', search: '每次输入→下一帧（ms/输入）',
  scroll: '滚动 100 行 rAF 循环（ms/轮）', drawer: '开→关抽屉（ms/轮）'
};

async function benchmarkDataset(cdp, serverPort, info, label, opts) {
  await setViewport(cdp, BENCH_VIEWPORT.width, BENCH_VIEWPORT.height, 1);
  const baseUrl = 'http://127.0.0.1:' + serverPort + '/?demo=' + info.path.replace(/\/$/, '') +
    '&reset=1&mode=3h&t=3600';
  const measured = label === '3000' ? opts.largeSamples : opts.samples;
  const warmup = opts.warmup;
  const result = {
    label, dataset: info.path, datasetHash: info.datasetHash, teams: info.teams.length, runs: info.runs.length,
    mode: '3h', viewport: BENCH_VIEWPORT, dpr: 1, warmupRuns: warmup, measuredRuns: measured,
    params: info.params || null, actions: {}
  };
  /* 用户裁决（2026-12-18）：3000 队不会真实参加一场比赛；`_seekTo` 的强制重绘也不是正常播放热路径，
     两者都不默认测量。确实要看强制事件重绘时显式传 --with-event-redraw（且不用于 3000 队）。 */
  const actions = ACTIONS.concat(opts.withEventRedraw && label !== '3000' ? ['eventRedraw'] : []);
  for (const action of actions) {
    const all = [];
    for (let i = 0; i < warmup; i++) {
      await measureAction(cdp, baseUrl, action, 'w' + i);
      all.push({ warmup: true });
    }
    const samples = [];
    for (let i = 0; i < measured; i++) {
      const s = await measureAction(cdp, baseUrl, action, 'm' + i);
      samples.push(s);
      process.stdout.write(`[${label}] ${action} ${i + 1}/${measured}: ${s.value} ms\n`);
    }
    const agg = aggregate(samples.map(s => s.value));
    const ltCount = samples.reduce((a, s) => a + (s.longTaskCount || 0), 0);
    const ltMs = samples.reduce((a, s) => a + (s.longTaskMs || 0), 0);
    const heaps = samples.map(s => s.heapMB).filter(x => x != null);
    const actionResult = Object.assign({}, agg, {
      unit: ACTION_UNITS[action], samples: samples.map(s => s.value),
      longTaskCount: ltCount, longTaskMs: round(ltMs),
      longTaskMax: round(Math.max(0, ...samples.map(s => s.longTaskMax || 0))),
      longTaskRuns: samples.filter(s => s.longTaskCount > 0).length,
      heapMB: heaps.length ? round(percentile(heaps.slice().sort((a, b) => a - b), 0.5)) : null
    });
    if (action === 'scroll') {
      const ivs = samples.flatMap(s => s.intervals || []).sort((a, b) => a - b);
      actionResult.frameP50 = round(percentile(ivs, 0.5));
      actionResult.frameP95 = round(percentile(ivs, 0.95));
      actionResult.droppedFrames = samples.reduce((a, s) => a + (s.intervals || []).filter(x => x > 25).length, 0);
      actionResult.frameSamples = ivs.length;
      actionResult.rowStepPx = samples[0] ? samples[0].step : null;
    }
    result.actions[action] = actionResult;
  }
  return result;
}

async function runBench(opts) {
  const env = environment();
  if (!env.dirty) {
    try {
      env.diffHash = sha256(execFileSync('git', ['diff', 'HEAD'], { cwd: ROOT }));
    } catch (_) {}
  }
  const outFile = path.resolve(ROOT, opts.out || 'docs/ux-baseline-2026-12-18.json');
  const synthetic = opts.withLarge ? buildSyntheticFixture() : null;
  const small = fixtureInfo(BASE_FIXTURE);
  let server, browser;
  const output = {
    schema: 1, scriptVersion: SCRIPT_VERSION, label: opts.label || 'baseline', env,
    threshold: {
      longTaskMs: 50, repeatLongTaskRuns: 2,
      largeVsSmallMultiplier: 2, largeVsSmallMinDeltaMs: 20,
      repeatMedianMaxDiffPct: 10,
      source: 'docs/optimization-ux-engineering-plan-2026-12-18-v2.md §3.4'
    },
    protocol: {
      samples: opts.samples, largeSamples: opts.largeSamples, warmup: opts.warmup,
      viewport: BENCH_VIEWPORT, dpr: 1, mode: '3h', startElapsedMs: 3600000,
      eventRedrawCount: opts.withEventRedraw ? 200 : null,
      notes: 'Each action reloads the same 3h/t=3600 URL in a fresh temp profile; 1 warmup sample is excluded. load timing is Node wall-clock around Page.navigate until dataset.ready=1. search values are per-input averages from the fixed sequence; scroll is a 100-row rAF loop. eventRedraw is optional (--with-event-redraw) and uses the force-redraw _seekTo debug path, not normal playback.'
    },
    datasets: {}, results: {}
  };
  try {
    server = await startServer();
    browser = await launchBrowser();
    output.env.browser = browser.version.Browser;
    output.env.browserUserAgent = browser.version['User-Agent'];
    output.env.edgePath = browser.exe;
    output.datasets.small = { label: '359', path: small.path, teams: small.teams.length, runs: small.runs.length, datasetHash: small.datasetHash };
    if (synthetic) output.datasets.large = { label: '3000', path: synthetic.path, teams: synthetic.teams.length, runs: synthetic.runs.length, datasetHash: synthetic.datasetHash, params: synthetic.params };
    process.stdout.write('Env: ' + JSON.stringify(output.env) + '\n');
    const smallRes = await benchmarkDataset(browser.cdp, server.port, small, '359', opts);
    output.results.small = smallRes;
    if (synthetic) {
      const largeRes = await benchmarkDataset(browser.cdp, server.port, synthetic, '3000', opts);
      output.results.large = largeRes;
    }
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(output, null, 2) + '\n');
    process.stdout.write('Wrote ' + outFile + '\n');
  } finally {
    await closeBrowser(browser);
    await stopServer(server);
    if (!opts['keep-fixture'] && synthetic) {
      try { fs.rmSync(path.join(ROOT, BENCH_FIXTURE), { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); } catch (_) {}
    }
  }
}

function parseCssColor(str) {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)/i.exec(str || '');
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] };
}
function composite(top, bottom) {
  const a = top.a == null ? 1 : top.a;
  return { r: top.r * a + bottom.r * (1 - a), g: top.g * a + bottom.g * (1 - a), b: top.b * a + bottom.b * (1 - a), a: 1 };
}
function luminance(c) {
  const xs = [c.r, c.g, c.b].map(v => {
    v = Math.max(0, Math.min(255, v)) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * xs[0] + 0.7152 * xs[1] + 0.0722 * xs[2];
}
function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function rgbCss(c) { return 'rgb(' + [c.r, c.g, c.b].map(v => Math.round(v)).join(', ') + ')'; }

/* 在页面中收集原始颜色/字号/权重与背景候选（含渐变里声明的颜色，按最坏合成取最低对比度）。 */
const CONTRAST_JS = `(function(selectors){
  function parse(str){
    var m=/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:[\\s,/]+([\\d.]+))?\\s*\\)/i.exec(str||'');
    if(!m) return null;
    return {r:+m[1],g:+m[2],b:+m[3],a:m[4]==null?1:+m[4]};
  }
  function comp(top,bottom){
    var a=top.a==null?1:top.a;
    return {r:top.r*a+bottom.r*(1-a),g:top.g*a+bottom.g*(1-a),b:top.b*a+bottom.b*(1-a),a:1};
  }
  function lum(c){var x=[c.r,c.g,c.b].map(function(v){v=Math.max(0,Math.min(255,v))/255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);});return .2126*x[0]+.7152*x[1]+.0722*x[2];}
  function ratio(a,b){var x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
  function rgbStr(c){return 'rgb('+[c.r,c.g,c.b].map(function(v){return Math.round(v);}).join(', ')+')';}
  function prune(list){
    var uniq=[],seen={}; list.forEach(function(c){var k=Math.round(c.r)+','+Math.round(c.g)+','+Math.round(c.b);if(!seen[k]){seen[k]=1;uniq.push(c);}});
    if(uniq.length<=12) return uniq;
    uniq.sort(function(a,b){return lum(a)-lum(b);});
    return uniq.slice(0,6).concat(uniq.slice(-6));
  }
  function candidatesFor(el){
    var chain=[]; for(var n=el;n;n=n.parentElement) chain.push(n); chain.reverse();
    var cand=[{r:10,g:14,b:19,a:1}];
    chain.forEach(function(n){
      var cs=getComputedStyle(n), bc=parse(cs.backgroundColor);
      if(bc && bc.a>0) cand=cand.map(function(c){return comp(bc,c);});
      if(cs.backgroundImage && cs.backgroundImage!=='none'){
        var stops=[]; var re=/rgba?\\([^)]+\\)/g,m;
        while((m=re.exec(cs.backgroundImage))!==null){var sc=parse(m[0]);if(sc)stops.push(sc);}
        if(stops.length){
          var next=[];
          cand.forEach(function(c){next.push(c);stops.forEach(function(sc){next.push(comp(sc,c));});});
          cand=prune(next);
        }
      }
    });
    return prune(cand);
  }
  return selectors.map(function(sel){
    var el=document.querySelector(sel); if(!el) return {selector:sel,missing:true};
    var cs=getComputedStyle(el), fg=parse(cs.color); if(!fg) return {selector:sel,missing:true};
    var cands=candidatesFor(el), worst=null;
    cands.forEach(function(bg){var r=ratio(fg,bg);if(!worst||r<worst.ratio)worst={ratio:r,bg:bg};});
    var text=(el.getAttribute('aria-label')||el.textContent||'').trim().replace(/\\s+/g,' ').slice(0,60);
    return {
      selector:sel,text:text,fontSizePx:+parseFloat(cs.fontSize).toFixed(2),fontWeight:parseInt(cs.fontWeight,10)||400,
      color:rgbStr(fg),colorCss:cs.color,worstBg:rgbStr(worst.bg),worstBgCss:'rgb('+[worst.bg.r,worst.bg.g,worst.bg.b].map(Math.round).join(',')+')',
      contrast:+worst.ratio.toFixed(2),large:(parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&(parseInt(cs.fontWeight,10)||400)>=700)),
      required:(parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&(parseInt(cs.fontWeight,10)||400)>=700))?3:4.5
    };
  });
})(${JSON.stringify(CONTRAST_SELECTORS)})`;

async function runScreens(opts) {
  const env = environment();
  const outDir = path.resolve(ROOT, opts.dir || 'docs/ux-baseline-2026-12-18');
  const outFile = path.resolve(ROOT, opts.out || path.join(path.relative(ROOT, outDir), 'screenshots.json'));
  fs.mkdirSync(outDir, { recursive: true });
  let server, browser;
  const output = {
    schema: 1, scriptVersion: SCRIPT_VERSION, env, matrix: { viewports: SCREEN_VIEWPORTS, dprs: SCREEN_DPRS, states: STATES.map(({ id, label }) => ({ id, label })) },
    screenshots: [], contrast: []
  };
  try {
    server = await startServer();
    browser = await launchBrowser();
    output.env.browser = browser.version.Browser;
    output.env.browserUserAgent = browser.version['User-Agent'];
    output.env.edgePath = browser.exe;
    const origin = 'http://127.0.0.1:' + server.port;
    for (const vp of SCREEN_VIEWPORTS) {
      for (const ds of SCREEN_DPRS) {
        await setViewport(browser.cdp, vp.width, vp.height, ds.dpr);
        for (const state of STATES) {
          const pathNoPort = state.q ? '/?' + state.q.slice(1) : '/';
          const url = pathNoPort + (state.q ? '&benchshot=' : '?benchshot=') + Date.now();
          await navigate(browser.cdp, origin + url, !!state.q, 90000);
          if (state.id === 'help') {
            /* 初始 URL 的 panel=help 只打开弹窗；再点一次真实按钮以渲染时间曲线，截图与用户入口一致。 */
            await evaluate(browser.cdp, 'document.getElementById("btnHelp").click()');
          }
          await settleFrames(browser.cdp);
          await sleep(120);
          const metrics = await evaluate(browser.cdp, '(function(){return {innerWidth:innerWidth,innerHeight:innerHeight,dpr:devicePixelRatio,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,error:document.documentElement.dataset.error||""};})()');
          if (metrics.error) throw new Error('page error on ' + state.id + ': ' + metrics.error);
          const shot = await browser.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true });
          const filename = vp.width + 'x' + vp.height + '-' + ds.label + '-' + state.id + '.png';
          fs.writeFileSync(path.join(outDir, filename), Buffer.from(shot.data, 'base64'));
          output.screenshots.push({
            id: state.id, label: state.label, url: pathNoPort, filename: filename,
            viewport: vp, dpr: ds.dpr, zoomLabel: ds.label, actual: metrics,
            search: '', officialOnly: false, commit: env.commit
          });
          process.stdout.write('shot ' + filename + ' ' + metrics.innerWidth + 'x' + metrics.innerHeight + ' @' + metrics.dpr + '\n');
          if (vp.width === 1440 && ds.dpr === 1 && state.id === 'mid') {
            output.contrast = await evaluate(browser.cdp, CONTRAST_JS);
          }
        }
      }
    }
    fs.writeFileSync(outFile, JSON.stringify(output, null, 2) + '\n');
    process.stdout.write('Wrote ' + outFile + ' (' + output.screenshots.length + ' screenshots)\n');
  } finally {
    await closeBrowser(browser);
    await stopServer(server);
  }
}

function mdTable(headers, rows) {
  return [
    '| ' + headers.join(' | ') + ' |',
    '| ' + headers.map(() => '---').join(' | ') + ' |',
    ...rows.map(r => '| ' + r.join(' | ') + ' |')
  ].join('\n');
}
function pct(a, b) {
  if (!a || !b) return '—';
  return ((b - a) / a * 100).toFixed(1) + '%';
}
function actionRow(a, r1, r2) {
  if (!a) return '—';
  const b = r2.actions[a];
  const diff = b ? pct(r1.median, b.median) : '—';
  return [
    `\`${a}\` / ${r1.unit}`,
    r1.runs + ' / ' + r1.samples.slice(0, 8).map(x => (Math.round(x * 100) / 100)).join(', ') + (r1.samples.length > 8 ? ', …' : ''),
    r1.median + ' / ' + r1.p95 + ' / ' + r1.max,
    b ? b.median + ' / ' + b.p95 + ' / ' + b.max : '—',
    diff,
    `${r1.longTaskCount} / ${r1.longTaskMs} / ${r1.longTaskMax}`,
    b ? `${b.longTaskCount} / ${b.longTaskMs} / ${b.longTaskMax}` : '—',
    r1.heapMB == null ? 'null' : r1.heapMB
  ];
}
function generateReport(opts) {
  const files = String(opts.report || '').split(',').filter(Boolean).map(f => path.resolve(ROOT, f));
  if (files.length < 2) throw new Error('--report needs two comma-separated JSON files');
  const r1 = JSON.parse(fs.readFileSync(files[0], 'utf8')), r2 = JSON.parse(fs.readFileSync(files[1], 'utf8'));
  const screens = opts.screens ? JSON.parse(fs.readFileSync(path.resolve(ROOT, opts.screens), 'utf8')) : null;
  const e = r1.env;
  let md = [];
  md.push('# VP Board Better UX 工程基线记录（2026-12-18）');
  md.push('');
  md.push('> 自检基线：由 `tools/bench-ux.js` 在本机真实 headless Edge 上跑出。它是实现前对照，不代表试用复核者验收。');
  md.push('');
  md.push('## 环境与数据');
  md.push('');
  md.push(mdTable(['项', '值'], [
    ['记录时间（UTC）', e.date], ['机器', e.machine], ['CPU', e.cpu + ' / ' + e.cpuCount + ' 线程'],
    ['内存', e.memoryGB + ' GB'], ['OS', e.os], ['浏览器', r1.env.browser || '—'],
    ['基准 commit', '`' + r1.env.commit + '`'], ['脚本版本', '`' + r1.scriptVersion + '`'],
    ['工作区 dirty（tracked）', String(r1.env.dirty)], ['基准 diff hash', r1.env.diffHash || '—'],
    ['run1 文件', '`' + path.relative(ROOT, files[0]).replace(/\\/g, '/') + '`'],
    ['run2 文件', '`' + path.relative(ROOT, files[1]).replace(/\\/g, '/') + '`']
  ]));
  md.push('');
  const dataRows = [
    ['359 队南京 fixture', '`' + r1.datasets.small.path + '`', r1.datasets.small.teams, r1.datasets.small.runs, '`' + r1.datasets.small.datasetHash + '`']
  ];
  if (r1.datasets.large) dataRows.push(['3000 队合成场（仅显式 --with-large）', '`' + r1.datasets.large.path + '`', r1.datasets.large.teams, r1.datasets.large.runs, '`' + r1.datasets.large.datasetHash + '`']);
  md.push(mdTable(['数据', '路径', '队', '提交', 'datasetHash'], dataRows));
  md.push('');
  md.push('**范围裁决（2026-12-18，用户指示）**：3000 队不会真实参加一场比赛，不跑 3000 队压力测试，也不把它作为性能优化触发依据；本轮性能基线只用 359 队南京真实 fixture 的可复现交互。`_seekTo` 强制重绘不是正常播放的增量 `tick` 热路径，也不默认测量（仅显式 `--with-event-redraw` 可选，且不用于 3000 队）。');
  md.push('');
  md.push('');
  md.push('## M0-1 性能基线');
  md.push('');
  md.push('协议：固定 ' + r1.protocol.viewport.width + '×' + r1.protocol.viewport.height + ' CSS 视口、DPR 1、3h 模式、t=3600s；每种操作先预热 ' + r1.protocol.warmup + ' 次，359 队采样 ' + r1.protocol.samples + ' 次。每次操作重新导航到同一场景，使用全新临时浏览器 profile；`load` 用 Node 墙钟量到 `dataset.ready=1`，其余操作在页面内用 `performance.now()` 量固定动作；`modeSwitch` 为完整→3h 一轮；`search` 为固定四步查询的每次输入均摊；`scroll` 为 100 行 rAF 步进总时长；`drawer` 为开→关一轮。长任务来自 `PerformanceObserver({entryTypes:[\'longtask\']})`，`longTaskCount/longTaskMs/longTaskMax` 为本次所有测量样本累计 / 最大值。');
  md.push('');
  for (const key of (r1.datasets.large ? ['small', 'large'] : ['small'])) {
    const d1 = r1.results[key], d2 = r2.results[key];
    md.push('### ' + (key === 'small' ? '359 队典型场' : '3000 队合成场') + '（' + d1.teams + ' 队 / ' + d1.runs + ' 提交）');
    md.push('');
    const rows = [];
    for (const a of Object.keys(d1.actions)) rows.push(actionRow(a, d1.actions[a], d2));
    md.push(mdTable(['操作 / 单位', 'run1 样本前 8 个 (ms)', 'run1 中位 / p95 / max (ms)', 'run2 中位 / p95 / max (ms)', '中位差 (r2−r1)', 'run1 长任务 次数 / 总ms / 最大ms', 'run2 长任务 次数 / 总ms / 最大ms', 'run1 堆 MB（中位）'], rows));
    md.push('');
    if (d1.actions.scroll) {
      md.push('滚动帧：run1 帧间隔 p50 ' + d1.actions.scroll.frameP50 + ' ms / p95 ' + d1.actions.scroll.frameP95 + ' ms / >25ms 掉帧 ' + d1.actions.scroll.droppedFrames + '（共 ' + d1.actions.scroll.frameSamples + ' 帧）；run2 p50 ' + d2.actions.scroll.frameP50 + ' ms / p95 ' + d2.actions.scroll.frameP95 + ' ms / 掉帧 ' + d2.actions.scroll.droppedFrames + '。');
      md.push('');
    }
    const noisy = Object.keys(d1.actions).filter(a => d1.actions[a] && d2.actions[a] && d1.actions[a].median && Math.abs((d2.actions[a].median - d1.actions[a].median) / d1.actions[a].median) > 0.10);
    md.push('复测判定：' + (noisy.length ? '以下操作两轮中位差 >10%，须解释/重测：' + noisy.map(a => '`' + a + '` (' + pct(d1.actions[a].median, d2.actions[a].median) + ')').join('、') : '所有固定操作两轮中位数差 ≤10%。'));
    md.push('');
  }
  md.push('### 触发规则（实现前冻结，之后不放宽）');
  md.push('');
  md.push('- 359 队 / 150% 缩放下，滚动、搜索或播放任一项出现重复 >50ms 长任务（单脚本 ≥2 次，或长任务总时长 > 脚本时长 10%）；或有用户可感知卡顿且记录中有 >50ms 长任务证据。');
  md.push('- 3000 队合成场不纳入本轮触发依据（用户 2026-12-18 裁决：真实比赛不会有 3000 队；3000 队事件重绘已取消）。仅当真实用户场景出现可复现卡顿且 359 队基线/观察能定位到具体热路径时，才另立小优化并做前后对照。');
  md.push('- 未同时命中就只记录“观察，不投入”，不为性能包预写实现；F-1a 可选导出与阶段 3 条件性能包均不计入基础承诺。');
  md.push('');
  md.push('**基线观察：** 见上表；阶段 1 / 阶段 2 完成后用同一脚本、同机、同数据重跑并在此追加前后对照。');
  md.push('');
  if (screens) {
    md.push('## M0-2 视觉基线');
    md.push('');
    md.push('CSS 视口 1440×900 与 926×768，各 DPR 1 / 1.25 / 1.5；8 个状态共 ' + screens.screenshots.length + ' 张截图。文件位于 `docs/ux-baseline-2026-12-18/`；`screenshots.json` 记录原始可访问性/颜色数据。');
    md.push('');
    const shotRows = screens.screenshots.map(s => [
      s.filename, s.label, '`' + s.url + '`', '—', '否', s.viewport.width + '×' + s.viewport.height,
      s.dpr, s.actual.innerWidth + '×' + s.actual.innerHeight + ' @' + s.actual.dpr, '`' + s.commit + '`'
    ]);
    md.push(mdTable(['截图文件', '状态', 'URL 路径（含参数）', '搜索词', '只看正式', 'CSS 视口', 'DPR', '页面实际', 'commit'], shotRows));
    md.push('');
    md.push('### 对比度实测（1440×900 @1x，训练中主榜）');
    md.push('');
    md.push('在页面内读取 `getComputedStyle` 的实际文字颜色/字号/权重；背景从根到元素复合透明色，并把声明在渐变中的颜色停靠点作为候选，取与文字对比度最差的一档。阈值：普通文字 4.5:1，大字号（≥24px 或 ≥18.66px 且粗体）3:1。');
    md.push('');
    const cRows = screens.contrast.map(c => c.missing ? ['`' + c.selector + '`', '未找到元素', '—', '—', '—', '—', '—'] : [
      '`' + c.selector + '`', c.text.replace(/\|/g, '\\|').slice(0, 28), c.color, c.worstBg,
      c.fontSizePx + 'px / ' + c.fontWeight, c.contrast.toFixed(2) + ':1', (c.contrast >= c.required ? '通过' : '**不足**') + '（需 ' + c.required + ':1）'
    ]);
    md.push(mdTable(['选择器', '样例文字', '实际字色', '最坏合成背景', '实际字号 / 字重', '对比度', '判定'], cRows));
    md.push('');
  }
  md.push('## 冻结的设计裁决（至多三项优先修改）');
  md.push('');
  md.push('1. **找自己/当前待办要打开抽屉**：已加载训练中主榜从上到下没有“我”的常驻数字；影响正在训练、需要扫一眼名次/过题/罚时/待办的维护者。改：在主榜上方加一行我的训练条与常驻“记录提交”，仅读当前榜单。归 **U-3 / U-2**。');
  md.push('2. **提示与装饰抢注意力**：toast 固定在右下覆盖榜行，顶栏/播放/封榜动画与发光叠加；影响正在读榜、想找时钟/模式/自己名次的人。改：非阻断通知移到流内/抽屉/弹窗宿主，降低装饰层级。归 **U-1 / V-1**。');
  md.push('3. **次要文字/图标入口可读性不稳**：部分 `--text-mute` 小字在浅一档面板上低于 4.5:1，纯图标按钮无可读名称、焦点规则不统一；影响低视力/键盘用户。改：角色 token、可见焦点、aria-label、reduced-motion，不改变语义色。归 **V-2 / V-1**。');
  md.push('');
  md.push('### V-1 token 方向（M0-2 冻结）');
  md.push('');
  md.push('- 表面：`--surface-0: #0a0e13`（页面底）、`--surface-1: #111a23`（主榜/面板）、`--surface-2: #16212c`（面板上的控件/悬停面，实际悬停最高到 `#1b2836`）；覆盖层用单一 `--surface-raised: #131d28`，不再给主榜行加阴影。');
  md.push('- 文字：主 `--text-primary: #e7eef6`；次 `--text-secondary: #aabdd0`；第三级 `--text-tertiary: #879caf`（在 `#1b2836` 上仍 ≥5:1，替换当前只有 3.6:1 的 `--text-mute` 小字用法）。');
  md.push('- 线：`--line-strong: #2a3b4d`、`--line-subtle: #1d2b39`。焦点 `--focus-ring: #8cc6ff`（所有表面 ≥3:1）。覆盖阴影 `--shadow-overlay: 0 18px 50px rgba(0,0,0,.48)`。');
  md.push('- 圆角沿用现有 `--radius-sm: 7px` 与 `--radius: 10px`（角色名 `--radius-md` 引用后者）；动效 `--dur-fast: 120ms`、`--dur-base: 180ms`，reduced-motion 下覆盖为 0.01ms。');
  md.push('- 保留深色、品牌气球与 AC 绿 / 未过红 / 封榜黄 / 金金银铜语义色；不改排名/罚时/时间轴公式，不改 `core.js`、`records.js`、`data.js`、`qoj.js`、`server.js`。');
  md.push('');
  md.push('## 阶段 3 条件结论');
  md.push('');
  md.push('M0 基线只登记触发规则与初值；阶段 1/2 完成后用同脚本前后对照。未同时命中规则前，不实现 P-1/P-2/P-3，不提前改渲染架构。');
  md.push('');
  fs.writeFileSync(path.resolve(ROOT, opts.md || 'docs/ux-baseline-2026-12-18.md'), md.join('\n') + '\n');
  process.stdout.write('Wrote ' + (opts.md || 'docs/ux-baseline-2026-12-18.md') + '\n');
}

async function main() {
  if (args.report) { generateReport(args); return; }
  if (args.help) {
    process.stdout.write([
      'node tools/bench-ux.js --bench [--out=docs/ux-baseline-2026-12-18.json] [--label=run1]',
      'node tools/bench-ux.js --screens [--dir=docs/ux-baseline-2026-12-18] [--out=docs/ux-baseline-2026-12-18/screenshots.json]',
      'node tools/bench-ux.js --report=run1.json,run2.json --screens=screenshots.json --md=docs/ux-baseline-2026-12-18.md',
      'options: --warmup=1 --samples=20 --keep-fixture --with-large (非默认) --with-event-redraw (非默认，强制重绘调试路径)'
    ].join('\n') + '\n');
    return;
  }
  if (args.screens) { await runScreens(args); return; }
  await runBench({
    out: args.out, label: args.label, keepFixture: args['keep-fixture'], withLarge: !!args['with-large'],
    withEventRedraw: !!args['with-event-redraw'],
    warmup: args.warmup ? Math.max(0, +args.warmup) : 1,
    samples: args.samples ? Math.max(1, +args.samples) : 20,
    largeSamples: args['large-samples'] ? Math.max(1, +args['large-samples']) : 5
  });
}
if (require.main === module) {
  main().catch(e => { console.error(e.stack || e.message || e); process.exit(1); });
}
module.exports = { startServer, stopServer, launchBrowser, closeBrowser, setViewport, navigate, evaluate, settleFrames, waitReady };
