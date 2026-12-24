#!/usr/bin/env node
/* ============================================================
   server.js — 本地启动器（零依赖）
   1) 静态托管本目录（index.html + assets + fixtures，gzip + ETag + 304）
   2) /api/health                自检：build / features（前端据此识别旧版本服务）
   3) /api/proxy?url=…           XCPCIO 数据代理
   4) /api/boards?q=…            比赛列表（官方目录，内存 + 磁盘缓存 6h）
   5) /api/window                窗口尺寸/位置记忆（读写 _window.json）
   6) /api/open?url=…            用系统默认浏览器打开白名单链接（只允许 qoj.ac）
   7) /api/qoj/*                 用本机 Edge + DevTools 协议驱动 QOJ（绕过 Cloudflare）
        status / login / logout / contests / problems / submit / submission / editorial
   只监听 127.0.0.1。
   ============================================================ */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const cdp = require('./qoj-cdp.js');
const ContestLinker = require('./assets/contest-linker.js');
const path = require('path');
const { execFile } = require('child_process');
const { URL } = require('url');

const ROOT = __dirname;
const VERSION = '2.1.0';
const BUILD = '2026-12-24.1';
const PORT = Number(process.env.PORT || 8787);
const HOST = '127.0.0.1';
const PROXY_HOSTS = new Set(['board-data.xcpcio.com', 'board.xcpcio.com', 'xcpcio.github.io']);
const MAX_PROXY_BYTES = 30 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

function log(...args) {
  console.log('[' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ']', ...args);
}

/* ---------------- 通用 HTTP 客户端（带 cookie 罐） ---------------- */

const cookieJar = new Map(); // host -> Map(name -> value)

function jarFor(hostname) {
  if (!cookieJar.has(hostname)) cookieJar.set(hostname, new Map());
  return cookieJar.get(hostname);
}

function storeCookies(hostname, setCookie) {
  if (!setCookie) return;
  const jar = jarFor(hostname);
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  for (const raw of list) {
    const first = String(raw).split(';')[0];
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    jar.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
  }
}

function cookieHeader(hostname) {
  const jar = jarFor(hostname);
  if (!jar.size) return '';
  return Array.from(jar.entries()).map(([k, v]) => k + '=' + v).join('; ');
}

function rawRequest(method, urlStr, opts) {
  opts = opts || {};
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (e) { return reject(new Error('非法 URL: ' + urlStr)); }
    const body = opts.body == null ? null : Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(String(opts.body), 'utf8');
    const headers = Object.assign({
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
    }, opts.headers || {});
    const ck = cookieHeader(u.hostname);
    if (ck) headers['Cookie'] = ck;
    if (body) {
      headers['Content-Length'] = body.length;
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    const mod = u.protocol === 'http:' ? http : https;
    const req = mod.request({
      method, hostname: u.hostname, port: u.port || undefined,
      path: u.pathname + u.search, headers, timeout: opts.timeout || 20000
    }, (res) => {
      storeCookies(u.hostname, res.headers['set-cookie']);
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > (opts.maxBytes || MAX_PROXY_BYTES)) { req.destroy(new Error('响应过大')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8'), url: urlStr });
      });
    });
    req.on('timeout', () => req.destroy(new Error('连接超时')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

/* ---------------- 榜单列表（XCPCIO 仓库 → 可搜索的比赛清单） ---------------- */

const BOARD_CACHE_FILE = path.join(ROOT, '_boards.cache.json');
const BOARD_TTL_MS = 6 * 60 * 60 * 1000;
let boardCache = { ts: 0, list: [] };

async function fetchJsonShort(url, timeoutMs) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs || 15000);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'user-agent': 'vp-board-better' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

function readBoardDisk() {
  try {
    const raw = JSON.parse(fs.readFileSync(BOARD_CACHE_FILE, 'utf8'));
    if (raw && raw.schema === 2 && Array.isArray(raw.list) && raw.list.length) {
      return raw;
    }
  } catch (e) { /* 没有缓存或缓存损坏 */ }
  return null;
}

/* contest_name 可能是字符串，也可能是 {texts:{'zh-CN':...,en:...}}。 */
function boardDisplayName(cfg) {
  const raw = cfg.contest_name || cfg.name || '';
  if (!raw) return '';
  if (typeof raw === 'string') return raw.trim();
  const texts = raw.texts || raw;
  if (!texts || typeof texts !== 'object') return '';
  return String(texts['zh-CN'] || texts['zh'] || texts['en'] || texts['en-US'] || '').trim();
}

async function buildBoardIndex() {
  const tree = await fetchJsonShort('https://board-data.xcpcio.com/data/index/contest_list.json', 8000);
  const list = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.config && node.board_link) {
      const p = node.board_link.replace(/^\/+|\/+$/g, '');
      const st = Number(node.config.start_time);
      const t = st > 0 ? new Date((st < 1e12 ? st * 1000 : st) + 8 * 3600000).toISOString().slice(0, 10) : '';
      const names = node.config.contest_name;
      list.push({ p, t, n: boardDisplayName(node.config) || p, en: names?.texts?.en || '' });
      return;
    }
    Object.values(node).forEach(visit);
  }
  visit(tree);
  if (!list.length) throw new Error('比赛目录为空');
  return list.sort((a, b) => b.t.localeCompare(a.t) || a.p.localeCompare(b.p));
}

const searchTitles = new WeakMap();
function searchableQoj(c) {
  if (!searchTitles.has(c)) {
    searchTitles.set(c, [c.title, c.id, c.start, ...ContestLinker.tokens(c.title)].join(' '));
  }
  return searchTitles.get(c);
}

function searchContests(list, query, describe) {
  const words = query.toLowerCase().match(/[a-z]+|\d+|[\u3400-\u9fff]+/g);
  if (!words) return query ? [] : list;
  return list.filter(item => {
    const text = describe(item).toLowerCase().replace(/['’]/g, '');
    return words.every(word => text.includes(word));
  });
}

let boardBuilding = null;

async function boardIndex(force) {
  if (!boardCache.list.length) {
    const disk = readBoardDisk();
    if (disk) boardCache = disk;
  }
  const now = Date.now();
  if (!force && boardCache.list.length && now - boardCache.ts < BOARD_TTL_MS) return boardCache;

  // 单飞：同一时刻只跑一次构建（含 force），旧目录可在后台刷新时继续搜索。
  if (boardBuilding) return !force && boardCache.list.length ? boardCache : boardBuilding;
  boardBuilding = (async () => {
    try {
      const list = await buildBoardIndex();
      boardCache = { schema: 2, ts: Date.now(), list: list };
      try { fs.writeFileSync(BOARD_CACHE_FILE, JSON.stringify(boardCache)); } catch (e) { /* 缓存写不了就算了 */ }
      return boardCache;
    } catch (e) {
      if (boardCache.list.length) return boardCache;
      const disk = readBoardDisk();
      if (disk) { boardCache = disk; return disk; }
      throw e;
    }
  })();
  boardBuilding.then(
    () => { boardBuilding = null; },
    () => { boardBuilding = null; }
  );
  return !force && boardCache.list.length ? boardCache : boardBuilding;
}

/* ---------------- HTTP 服务器 ---------------- */

const OPEN_HOSTS = ['qoj.ac'];

function openInBrowser(url) {
  if (process.platform === 'win32') {
    execFile('rundll32', ['url.dll,FileProtocolHandler', url], { windowsHide: true }, function () { });
  } else if (process.platform === 'darwin') {
    execFile('open', [url], function () { });
  } else {
    execFile('xdg-open', [url], function () { });
  }
}

function sendJson(res, code, obj, cache) {
  const body = JSON.stringify(obj);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': cache || 'no-store'
  };
  if (cache) headers['Vary'] = 'Accept-Encoding';
  res.writeHead(code, headers);
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > (limit || 8 * 1024 * 1024)) { reject(new Error('请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/* 静态资源：ETag + 304 + gzip（MDN HTTP caching 的常规做法：ETag 用文件 mtime+size，
   文本资源压缩后缓存，浏览器二次访问只做条件请求） */
const zlib = require('zlib');
const gzipCache = new Map();          // file -> {etag, mtime, size, body}

function compressible(ext) {
  return ['.html', '.js', '.css', '.json', '.svg', '.txt'].indexOf(ext) >= 0;
}

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch (e) {
    // %E0%A4%A 这类非法百分号编码：是请求坏了，不是服务器坏了
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }
  if (rel.indexOf('\0') >= 0) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('404 Not Found'); return; }
    const ext = path.extname(file).toLowerCase();
    const etag = 'W/"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'ETag': etag,
      'Last-Modified': st.mtime.toUTCString(),
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=0, must-revalidate'
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    const acceptGzip = /gzip/i.test(req.headers['accept-encoding'] || '');
    if (compressible(ext) && acceptGzip) {
      const hit = gzipCache.get(file);
      const fresh = hit && hit.etag === etag;
      const sendBody = (buf) => {
        headers['Content-Encoding'] = 'gzip';
        headers['Vary'] = 'Accept-Encoding';
        headers['Content-Length'] = buf.length;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : buf);
      };
      if (fresh) return sendBody(hit.body);
      fs.readFile(file, (e2, raw) => {
        if (e2) { res.writeHead(500); res.end('Read error'); return; }
        const gz = zlib.gzipSync(raw, { level: 6 });
        gzipCache.set(file, { etag: etag, body: gz });
        sendBody(gz);
      });
      return;
    }
    headers['Content-Length'] = st.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}

/* qoj-cdp 共用一个 Edge 页面。登录、填表、提交、查询等复合操作必须串行，
   否则两个请求会把页面导航来导航去，读出别人的结果。队列自身不因一次失败中断。 */
let qojQueue = Promise.resolve();
function runQojExclusive(task) {
  const result = qojQueue.then(task, task);
  qojQueue = result.catch(function () { });
  return result;
}

// 目录读取不应排在登录、读题和提交之后。只有联网刷新需要串行使用浏览器。
// 本地内置的正式赛版本用于首次启动和 QOJ 暂不可用时的精确推荐。
const bundledContests = require('./assets/qoj-variants.json').rows.map(([id,title,version,start]) =>
  ({ id, title, version, start }));
let directoryRefresh = null;
let nextRefresh = 0;
function contestDirectory() {
  const cached = cdp.cachedContests();
  const fresh = cached && Date.now() - cached.ts < 6 * 3600000;
  if (!fresh && !directoryRefresh && Date.now() >= nextRefresh) {
    nextRefresh = Date.now() + 60000;
    directoryRefresh = runQojExclusive(() => cdp.contests())
      .catch(() => null).finally(() => { directoryRefresh = null; });
  }
  return cached ? cached.list : bundledContests;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://' + HOST + ':' + PORT);
  try {
    if (u.pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        app: 'vp-board-better',
        qoj: true,
        port: PORT,
        version: VERSION,
        build: BUILD,
        features: ['boards', 'editorial', 'open', 'window', 'contest-picker']
      });
    }

    if (u.pathname === '/api/window') {
      const file = path.join(ROOT, '_window.json');
      if (req.method === 'POST') {
        try {
          const raw = await readBody(req, 4096);
          const o = JSON.parse(raw || '{}');
          const w = Math.round(Number(o.w) || 0);
          const h = Math.round(Number(o.h) || 0);
          const x = Math.round(Number(o.x));
          const y = Math.round(Number(o.y));
          if (w < 900 || h < 600 || w > 5000 || h > 4000) {
            return sendJson(res, 400, { ok: false, error: '窗口尺寸不合理' });
          }
          const rec = { w: w, h: h, ts: Date.now() };
          if (isFinite(x) && isFinite(y) && Math.abs(x) < 20000 && Math.abs(y) < 20000) {
            rec.x = x;
            rec.y = y;
          }
          fs.writeFileSync(file, JSON.stringify(rec), 'utf8');
          return sendJson(res, 200, { ok: true, w: w, h: h, x: rec.x, y: rec.y });
        } catch (e) {
          return sendJson(res, 400, { ok: false, error: '保存窗口尺寸失败：' + e.message });
        }
      }
      let saved = null;
      try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { }
      const w = saved && saved.w ? saved.w : 1440;
      const h = saved && saved.h ? saved.h : 900;
      return sendJson(res, 200, { ok: true, w: w, h: h });
    }

    if (u.pathname === '/api/open') {
      const target = (u.searchParams.get('url') || '').trim();
      let t = null;
      try { t = new URL(target); } catch (e) { }
      if (!t || (t.protocol !== 'http:' && t.protocol !== 'https:')) {
        return sendJson(res, 400, { ok: false, error: '链接不合法' });
      }
      const host = t.hostname.toLowerCase();
      const allowed = OPEN_HOSTS.some(function (h) { return host === h || host.slice(-h.length - 1) === '.' + h; });
      if (!allowed) return sendJson(res, 403, { ok: false, error: '只允许打开 QOJ 的链接' });
      openInBrowser(t.href);
      return sendJson(res, 200, { ok: true, url: t.href });
    }

    if (u.pathname === '/api/boards') {
      try {
        const idx = await boardIndex(u.searchParams.get('refresh') === '1');
        const q = String(u.searchParams.get('q') || '').trim().toLowerCase();
        const limit = Math.min(300, Math.max(1, Number(u.searchParams.get('limit') || 40) || 40));
        const hit = searchContests(idx.list, q, x => [x.n, x.en, x.p, x.t].join(' '));
        return sendJson(res, 200, { ok: true, total: idx.list.length, matched: hit.length, ts: idx.ts, items: hit.slice(0, limit) }, 'public, max-age=300');
      } catch (e) {
        return sendJson(res, 502, { ok: false, error: '读取榜单列表失败：' + e.message });
      }
    }

    if (u.pathname === '/api/proxy') {
      const target = u.searchParams.get('url');
      if (!target) return sendJson(res, 400, { ok: false, error: '缺少 url' });
      let tu;
      try { tu = new URL(target); } catch (e) { return sendJson(res, 400, { ok: false, error: '非法 url' }); }
      if (!PROXY_HOSTS.has(tu.hostname)) return sendJson(res, 403, { ok: false, error: '不在白名单: ' + tu.hostname });
      const r = await rawRequest('GET', tu.toString(), { timeout: 25000 });
      res.writeHead(r.status, {
        'Content-Type': r.headers['content-type'] || 'application/octet-stream',
        'Cache-Control': r.status === 200 ? 'private, max-age=300' : 'no-store',
        'Access-Control-Allow-Origin': '*'
      });
      return res.end(r.body);
    }

    if (u.pathname.startsWith('/api/qoj/')) {
      const action = u.pathname.slice('/api/qoj/'.length);
      if (req.method === 'POST') {
        const raw = await readBody(req);
        let payload = {};
        try { payload = JSON.parse(raw || '{}'); } catch (e) { payload = {}; }
        if (action === 'login') {
          try {
            const r = await runQojExclusive(function () {
              return cdp.login(String(payload.username || '').trim(), String(payload.password || ''));
            });
            return sendJson(res, 200, { ok: true, user: r.user, log: cdp.log() });
          } catch (e) {
            return sendJson(res, 502, { ok: false, error: e.message, log: cdp.log() });
          }
        }
        if (action === 'session/resume') {
          try {
            const r = await runQojExclusive(function () { return cdp.resumeSession(); });
            return sendJson(res, 200, Object.assign({ ok: true }, r));
          } catch (e) {
            return sendJson(res, 502, { ok: false, error: e.message });
          }
        }
        if (action === 'logout') {
          try {
            await runQojExclusive(async function () {
              try { await cdp.logout(); } finally { cdp.close(); }
            });
          } catch (e) { /* ignore */ }
          return sendJson(res, 200, { ok: true });
        }
        if (action === 'problems') {
          try {
            const list = await runQojExclusive(function () { return cdp.problems(String(payload.contest || '')); });
            return sendJson(res, 200, { ok: true, problems: list, log: cdp.log() });
          } catch (e) {
            return sendJson(res, 502, { ok: false, error: e.message, log: cdp.log() });
          }
        }
        if (action === 'submit') {
          try {
            const r = await runQojExclusive(function () { return cdp.submit(payload); });
            return sendJson(res, 200, { ok: true, submissionId: r.submissionId, log: cdp.log() });
          } catch (e) {
            return sendJson(res, 502, { ok: false, error: e.message, log: cdp.log() });
          }
        }
        return sendJson(res, 404, { ok: false, error: 'unknown action' });
      }
      if (action === 'contests') {
        try {
          const all = contestDirectory();
          const q = String(u.searchParams.get('q') || '').trim().toLowerCase();
          const limit = Math.min(200, Math.max(1, Number(u.searchParams.get('limit') || 40) || 40));
          const hit = /^\d+$/.test(q) ? all.filter(c => c.id === q) : searchContests(all, q, searchableQoj);
          return sendJson(res, 200, { ok: true, items: hit.slice(0, limit) });
        } catch (e) {
          return sendJson(res, 502, { ok: false, error: e.message, log: cdp.log() });
        }
      }
      if (action === 'resolve') {
        try {
          const raw = {
            name: String(u.searchParams.get('name') || ''),
            en: String(u.searchParams.get('en') || ''),
            path: String(u.searchParams.get('path') || ''),
            start: String(u.searchParams.get('start') || '')
          };
          const all = contestDirectory();
          const limit = Math.min(10, Math.max(0, Number(u.searchParams.get('limit') || 5) || 5));
          const result = ContestLinker.resolve(raw, all, limit);
          return sendJson(res, 200, { ok: true, ...result });
        } catch (e) {
          return sendJson(res, 502, { ok: false, error: '解析 QOJ 关联失败：' + e.message });
        }
      }
      if (action === 'editorial') {
        try {
          const r = await runQojExclusive(function () { return cdp.editorials(String(u.searchParams.get('contest') || '')); });
          return sendJson(res, 200, { ok: true, contest: r.contest, items: r.items, pick: r.pick, log: cdp.log() });
        } catch (e) {
          return sendJson(res, 502, { ok: false, error: e.message, log: cdp.log() });
        }
      }
      if (action === 'status') {
        const s = await runQojExclusive(function () { return cdp.status(); });
        return sendJson(res, 200, Object.assign({ ok: true }, s));
      }
      if (action === 'submission') {
        const id = u.searchParams.get('id');
        if (!id) return sendJson(res, 400, { ok: false, error: '缺少 id' });
        try {
          const s = await runQojExclusive(function () { return cdp.submission(id); });
          return sendJson(res, 200, Object.assign({ ok: true }, s));
        } catch (e) {
          return sendJson(res, 502, { ok: false, error: e.message });
        }
      }
      return sendJson(res, 404, { ok: false, error: 'unknown action' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405); return res.end('Method Not Allowed');
    }
    serveStatic(req, res, u.pathname);
  } catch (e) {
    log('请求出错', e.message);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: e.message });
    else res.end();
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    log('端口 ' + PORT + ' 已被占用（启动器可能已在运行）：http://' + HOST + ':' + PORT + '/');
    process.exit(0);
  }
  log('服务器错误', e.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  log('启动器已就绪: http://' + HOST + ':' + PORT + '/');
  log('静态目录: ' + ROOT);
});

// 退出时关掉 QOJ 用的独立浏览器
['SIGINT', 'SIGTERM', 'SIGHUP'].forEach((sig) => {
  process.on(sig, () => {
    try { cdp.close(); } catch (e) { }
    process.exit(0);
  });
});
process.on('exit', () => { try { cdp.close(); } catch (e) { } });
