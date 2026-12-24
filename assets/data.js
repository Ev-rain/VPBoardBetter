/* ============================================================
   data.js — 榜单数据加载（在线 XCPCIO / 本地文件 / 代理兜底）
   ============================================================ */
(function (root) {
  'use strict';

  var PRIMARY = 'https://board-data.xcpcio.com/data/';
  var MIRROR = 'https://xcpcio.github.io/board-data/data/';
  var TIMEOUT = 15000;

  var serverInfo = { checked: false, available: false, version: '', build: '', features: [], qoj: false };

  function fetchOptions(url, ctrl) {
    return { signal: ctrl.signal, cache: url.startsWith('/api/proxy?') ? 'default' : 'no-cache', credentials: 'omit' };
  }

  function fetchText(url, timeout) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeout || TIMEOUT);
    return fetch(url, fetchOptions(url, ctrl))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .finally(function () { clearTimeout(timer); });
  }

  /* 直接解析响应，避免 team.json / run.json 的完整文本和对象同时驻留。 */
  function fetchJson(url, timeout, label) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeout || TIMEOUT);
    return fetch(url, fetchOptions(url, ctrl))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .catch(function (e) {
        throw new Error((label || 'JSON') + ' 读取失败：' + (e && e.message || e));
      })
      .finally(function () { clearTimeout(timer); });
  }

  function parseJson(text, label) {
    try { return JSON.parse(text); }
    catch (e) { throw new Error(label + ' 不是合法 JSON（' + e.message + '）'); }
  }

  /* 新站的 /zh/board/、旧站分享链接和历史保存的数据地址都指向同一场比赛。 */
  function boardPath(input) {
    var raw = String(input || '').trim();
    if (/^(?:(?:board|board-data|www)\.)?xcpcio\.com\/|^xcpcio\.github\.io\//i.test(raw)) raw = 'https://' + raw;
    if (/^https?:\/\//i.test(raw)) {
      var url;
      try { url = new URL(raw); } catch (e) { return ''; }
      if (!/^(?:(?:board|board-data|www)\.)?xcpcio\.com$|^xcpcio\.github\.io$/.test(url.hostname)) return '';
      raw = /^#\//.test(url.hash) ? url.hash.slice(1) : url.pathname;
    }
    var path = raw.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '')
      .replace(/^(?:(?:zh|en)\/)?board\//, '')
      .replace(/^board-data\//, '').replace(/^data\//, '')
      .replace(/\/(?:config|team|run|organizations)\.json$/i, '');
    return /^[\w.-]+(?:\/[\w.-]+)+$/.test(path) && !/(^|\/)\.{1,2}(\/|$)/.test(path) ? path : '';
  }

  function candidateBases(input) {
    var u = String(input || '').trim();
    if (!u) return [];
    var p = boardPath(u);
    if (p) return [PRIMARY + p + '/', MIRROR + p + '/'];
    if (!/^https?:\/\//i.test(u)) return [];
    try {
      var url = new URL(u);
      return [url.origin + url.pathname.replace(/[^/]+\.json$/i, '').replace(/\/*$/, '/')];
    } catch (e) { return []; }
  }

  function proxyUrl(target) {
    return '/api/proxy?url=' + encodeURIComponent(target);
  }

  function checkServer() {
    if (serverInfo.checked) return Promise.resolve(serverInfo);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 1200);
    return fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        serverInfo.checked = true;
        serverInfo.available = !!(j && j.ok);
        serverInfo.version = (j && j.version) || '';
        serverInfo.build = (j && j.build) || '';
        serverInfo.features = (j && j.features) || [];
        serverInfo.qoj = !!(j && j.qoj);
      })
      .catch(function () { serverInfo.checked = true; serverInfo.available = false; })
      .finally(function () { clearTimeout(timer); })
      .then(function () { return serverInfo; });
  }

  function synthesizeTeams(runs) {
    var seen = new Map();
    (runs || []).forEach(function (r) {
      var id = String(r && (r.team_id != null ? r.team_id : r.teamId));
      if (!seen.has(id)) seen.set(id, { id: id, name: id, organization: '', group: ['official'] });
    });
    return Array.from(seen.values());
  }

  function attachOrganizations(teams, organizations) {
    if (!teams || !Array.isArray(organizations)) return;
    var names = new Map();
    organizations.forEach(function (org) {
      if (org && org.id != null && org.name) names.set(String(org.id), org.name);
    });
    Object.keys(teams).forEach(function (key) {
      var team = teams[key];
      if (!team || team.organization || team.organization_id == null) return;
      var name = names.get(String(team.organization_id));
      if (name) team.organization = name;
    });
  }

  async function loadBase(base, viaProxy) {
    function file(name) { return viaProxy ? proxyUrl(base + name) : base + name; }
    // 先并行请求必需数据，配置声明了独立学校表时再读取。热身赛可以没有 team.json。
    var parts = await Promise.all([
      fetchText(file('config.json'), 7000).then(async function (raw) {
        var config = parseJson(raw, 'config.json');
        var organizations = config.organizations;
        if (organizations && organizations.url === 'organizations.json') {
          organizations = await fetchJson(file('organizations.json'), 3500, 'organizations.json').catch(function () { return null; });
        }
        return { config: config, organizations: organizations };
      }),
      fetchJson(file('team.json'), undefined, 'team.json').catch(function () { return null; }),
      fetchJson(file('run.json'), undefined, 'run.json')
    ]);
    var runRaw = parts[2], teamRaw = parts[1];
    if (!runRaw || typeof runRaw !== 'object') throw new Error('未找到提交记录');
    if (!Array.isArray(runRaw)) runRaw = Object.values(runRaw);
    attachOrganizations(teamRaw, parts[0].organizations);
    return { config: parts[0].config, teams: teamRaw || synthesizeTeams(runRaw), runs: runRaw,
      source: base, warned: !teamRaw, viaProxy: viaProxy };
  }

  async function loadOnline(input, onStatus) {
    var bases = candidateBases(input);
    if (!bases.length) throw new Error('请填写榜单链接或路径');
    onStatus && onStatus('正在加载榜单和提交记录…');
    // board-data 目前只允许官网跨域读取。启动器直接用本地服务取数据，避免先等浏览器报错。
    var official = bases[0].startsWith(PRIMARY);
    var proxy = official && (await checkServer()).available;
    var error;
    var routes = bases.map(function (base) {
      return { base: base, proxy: proxy && base.startsWith(PRIMARY) };
    });
    if (proxy && bases.length === 2) routes.push({ base: bases[1], proxy: true });
    for (var i = 0; i < routes.length; i++) {
      var route = routes[i];
      if (i) onStatus && onStatus('正在从备用站点加载榜单…');
      try {
        var payload = await loadBase(route.base, route.proxy);
        payload.input = boardPath(input) || route.base;
        return payload;
      } catch (e) {
        if (!error) error = e;
        if (route.base.startsWith(MIRROR) && /HTTP 404/.test(e.message)) break;
      }
    }
    throw error;
  }

  /* ---------------- 本地文件 ---------------- */
  function classifyJson(json) {
    if (Array.isArray(json)) {
      if (!json.length) return 'empty';
      var first = json[0];
      if (first && (first.problem_id != null || first.problemId != null) &&
          (first.team_id != null || first.teamId != null) &&
          (first.status != null || first.verdict != null || first.result != null)) return 'runs';
      if (first && (first.name != null || first.team_id != null)) return 'teams';
      return 'unknown';
    }
    if (json && typeof json === 'object') {
      if (json.problems || json.problem_id || json.start_time || json.contest_name) return 'config';
      var keys = Object.keys(json);
      if (keys.length && json[keys[0]] && typeof json[keys[0]] === 'object' &&
          (json[keys[0]].name != null || json[keys[0]].organization != null)) return 'teams';
    }
    return 'unknown';
  }

  function readFileText(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error('读取文件失败：' + file.name)); };
      fr.readAsText(file, 'utf-8');
    });
  }

  async function loadFiles(files) {
    var slot = { config: null, teams: null, runs: null, names: {} };
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var text = await readFileText(f);
      var json = parseJson(text, f.name);
      if (/^organizations\.json$/i.test(f.name)) { slot.organizations = json; continue; }
      var kind = classifyJson(json);
      if (kind === 'config') { slot.config = json; slot.names.config = f.name; }
      else if (kind === 'teams') { slot.teams = json; slot.names.teams = f.name; }
      else if (kind === 'runs') { slot.runs = json; slot.names.runs = f.name; }
    }
    var missing = [];
    if (!slot.config) missing.push('config.json');
    if (!slot.runs) missing.push('run.json');
    if (missing.length) throw new Error('缺少文件：' + missing.join('、'));
    attachOrganizations(slot.teams, slot.organizations || slot.config.organizations);
    if (!slot.teams) slot.teams = synthesizeTeams(slot.runs);
    if (!Array.isArray(slot.runs) && slot.runs && typeof slot.runs === 'object') {
      slot.runs = Object.keys(slot.runs).map(function (k) { return slot.runs[k]; });
    }
    return {
      config: slot.config, teams: slot.teams, runs: slot.runs,
      source: '本地文件' + (slot.names.config ? ' · ' + slot.names.config : '')
    };
  }

  /* ---------------- 本地示例数据（fixtures，用于演示/自测） ---------------- */
  async function loadDemo(basePath, onStatus) {
    var base = String(basePath || '').replace(/\/+$/, '') + '/';
    onStatus && onStatus('读取示例数据 ' + base + ' …');
    var cfgText = await fetchText(base + 'config.json');
    var config = parseJson(cfgText, 'config.json');
    var pair = await Promise.allSettled([fetchText(base + 'team.json'), fetchText(base + 'run.json')]);
    var teamRaw = pair[0].status === 'fulfilled' ? parseJson(pair[0].value, 'team.json') : null;
    var runRaw = pair[1].status === 'fulfilled' ? parseJson(pair[1].value, 'run.json') : null;
    if (!runRaw) throw new Error('示例数据缺少 run.json');
    if (!teamRaw) teamRaw = synthesizeTeams(runRaw);
    return { config: config, teams: teamRaw, runs: runRaw, source: '示例 · ' + base, input: String(basePath) };
  }

  /* ---------------- 最近比赛 ---------------- */
  var RECENT_KEY = 'xcpciovp.recent.v1';

  function getRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); }
    catch (e) { return []; }
  }

  function pushRecent(entry) {
    if (!entry || !entry.path) return;
    var list = getRecent().filter(function (x) { return x.path !== entry.path; });
    list.unshift({ path: entry.path, name: entry.name || entry.path, at: Date.now() });
    list = list.slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  root.Data = {
    loadOnline: loadOnline,
    loadFiles: loadFiles,
    loadDemo: loadDemo,
    checkServer: checkServer,
    candidateBases: candidateBases,
    boardPath: boardPath,
    serverInfo: serverInfo,
    getRecent: getRecent,
    pushRecent: pushRecent,
    classifyJson: classifyJson
  };
})(typeof window !== 'undefined' ? window : globalThis);
