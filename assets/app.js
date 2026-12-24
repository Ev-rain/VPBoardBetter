/* ============================================================
   app.js — 界面、回放时钟、榜单渲染、我的队伍与 QOJ 交互
   ============================================================ */
(function () {
  'use strict';

  var VP = window.VP;

  /* 任何脚本异常都留个痕迹（截图/排障时能看见） */
  window.addEventListener('error', function (e) {
    try {
      document.documentElement.dataset.error = String(e.message || e.type || 'error');
      var s = document.getElementById('statusLeft');
      if (s) s.textContent = '脚本错误：' + (e.message || e.type);
    } catch (err) { /* ignore */ }
  });
  window.addEventListener('unhandledrejection', function (e) {
    try {
      var r = e.reason || {};
      document.documentElement.dataset.error = 'promise: ' + (r.message || r);
    } catch (err) { /* ignore */ }
  });

  /* ---------------- 小工具 ---------------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function toast(msg, type, opts) {
    var kind = type === 'err' || type === 'error' ? 'error' : (type === 'ok' ? 'ok' : 'info');
    var input = { kind: kind, text: String(msg == null ? '' : msg) };
    if (opts) Object.keys(opts).forEach(function (k) { input[k] = opts[k]; });
    return notify(input);
  }
  function notify(input) {
    return noticeCenter.push(input || {});
  }
  function renderNotices() {
    if (!els) return;
    var list = noticeCenter.active();
    var overlays = $$('.overlay');
    var opened = overlays.filter(function (o) { return !o.hidden; });
    var host = null;
    if (opened.length) {
      var top = opened[opened.length - 1];
      host = top.querySelector ? top.querySelector('.modal-notice') : null;
      if (!host) host = els.noticeRail;
    } else if (drawerActive && els.drawer && !els.drawer.hidden) {
      host = els.drawerNotice;
    } else {
      host = els.noticeRail;
    }
    if (!host) return;
    if (els.noticeRail && els.noticeRail !== host) {
      els.noticeRail.innerHTML = '';
      els.noticeRail.hidden = true;
    }
    if (els.drawerNotice && els.drawerNotice !== host) {
      els.drawerNotice.innerHTML = '';
      els.drawerNotice.hidden = true;
    }
    overlays.forEach(function (ov) {
      var h = ov.querySelector ? ov.querySelector('.modal-notice') : null;
      if (h && h !== host) { h.innerHTML = ''; h.hidden = true; }
    });
    var icons = { ok: '✓', info: 'ℹ', error: '!' };
    host.innerHTML = list.map(function (n) {
      var kind = n.kind === 'ok' || n.kind === 'error' ? n.kind : 'info';
      return '<div class="notice notice-' + kind + '" role="' + (kind === 'error' ? 'alert' : 'status') + '">' +
        '<span class="notice-icon" aria-hidden="true">' + icons[kind] + '</span>' +
        '<span class="notice-text">' + esc(n.text) + '</span>' +
        (n.action ? '<button type="button" class="notice-action" data-notice-action="' + esc(n.id) + '">' + esc(n.action.label) + '</button>' : '') +
        '</div>';
    }).join('');
    host.hidden = list.length === 0;
  }

  /* ---------------- 状态 ---------------- */
  var PREF_KEY = 'xcpciovp.prefs.v1';
  var MY_KEY = 'xcpciovp.my.v1';

  var state = {
    dataset: null,
    view: null,
    standings: null,
    standingsElapsed: -1,
    standingsView: null,
    standingsFrozen: null,
    standingsOnlyOfficial: null,
    renderKey: '',
    source: '',
    key: '',
    contestKey: '',
    sessionSource: null,
    resumeTarget: null,
    keepStoredTraining: false,
    referenceTeamId: null,
    lastDeleted: null,
    lastDeletedTimer: null,
    fileLoading: false,
    storageWarned: false,
    dataReturnToQoj: false,
    pendingBoardMeta: null,
    boardEnglishTitle: '',
    linkRevision: 0,
    recordsCorrupt: false,
    dataLoadSeq: 0,
    resumeLoading: false,
    onlineLoading: false,
    mode: '3h',
    playing: false,
    elapsed: 0,
    finished: false,
    frozen: false,
    search: '',
    officialOnly: false,
    showMedals: true,
    selected: null,
    myTeam: null,
    myRuns: [],
    qoj: { available: false, loggedIn: false, user: '', hasSession: false, verifying: false, verificationFailed: false,
      byContest: {}, languages: [], pageUrl: '', lastProblemList: [] },
    rowCache: new Map(),
    rowPool: [],
    standingsMemo: new Map(),
    standingsMemoView: null,
    renderedWindow: null,
    visibleRows: [],
    visibleRowsSource: null,
    visibleRowsQuery: null,
    topSpacer: null,
    bottomSpacer: null,
    scrollRenderRaf: 0,
    jumpTeamId: null,
    emptyTr: null,
    perf: null,
    lastRender: 0,
    lastBoardCheck: 0,
    lastClockPaint: 0,
    searchTimer: 0,
    searchIndexView: null,
    searchIndex: null,
    dragPreviewRaf: 0,
    dragPreviewMs: null,
    freezePaintKey: '',
    standingsWorker: null,
    standingsWorkerReady: false,
    standingsWorkerFailed: false,
    standingsWorkerSeq: 0,
    standingsWorkerLatest: 0,
    standingsWorkerPending: 0,
    standingsWorkerView: null,
    playAnchor: 0,
    dragging: false,
    recapOpen: true
  };

  var els = {};
  var drawerActive = false;
  var myBarSig = '';
  var jumpHighlightTimer = null;
  var recapCache = { standings: null, view: null, myTeamId: null, onlyOfficial: null, value: undefined };
  var recapRenderedValue = null;
  var modalReturnFocus = {};
  var noticeCenter = VPNotices.create({ onChange: function () { renderNotices(); } });

  function standingsMemoKey(elapsed, frozen, onlyOfficial) {
    return VP.runCountAt(state.view, elapsed) * 4 + (frozen ? 2 : 0) + (onlyOfficial ? 1 : 0);
  }

  function clearStandingsMemo() {
    state.standingsMemo.clear();
    state.standingsMemoView = null;
    state.renderedWindow = null;
  }

  function rememberStandings(standings, elapsed, frozen, onlyOfficial) {
    if (!standings) return;
    if (state.standingsMemoView !== state.view) {
      state.standingsMemo.clear();
      state.standingsMemoView = state.view;
    }
    var key = standingsMemoKey(elapsed, frozen, onlyOfficial);
    state.standingsMemo.delete(key);
    state.standingsMemo.set(key, standings);
    /* 只保留最近几次跳转，避免长时间训练把内存变成榜单快照仓库。 */
    while (state.standingsMemo.size > 8) state.standingsMemo.delete(state.standingsMemo.keys().next().value);
  }

  function recallStandings(elapsed, frozen, onlyOfficial) {
    if (state.standingsMemoView !== state.view) return null;
    var key = standingsMemoKey(elapsed, frozen, onlyOfficial);
    var item = state.standingsMemo.get(key);
    if (!item) return null;
    state.standingsMemo.delete(key);
    state.standingsMemo.set(key, item);
    return item;
  }

  function workerDataset() {
    if (!state.dataset) return null;
    return {
      contest: state.dataset.contest,
      problems: state.dataset.problems,
      teams: state.dataset.teams,
      runs: state.dataset.runs,
      myTeam: state.myTeam,
      myRuns: state.myRuns
    };
  }

  function stopStandingsWorker() {
    if (state.standingsWorker) {
      try { state.standingsWorker.terminate(); } catch (e) { /* ignore */ }
    }
    state.standingsWorker = null;
    state.standingsWorkerReady = false;
    state.standingsWorkerPending = 0;
    state.standingsWorkerView = null;
  }

  function initStandingsWorker() {
    stopStandingsWorker();
    state.standingsWorkerFailed = false;
    if (typeof Worker === 'undefined' || !state.dataset) return false;
    try {
      var worker = new Worker('assets/standings-worker.js');
      state.standingsWorker = worker;
      state.standingsWorkerView = state.view;
      worker.onmessage = function (event) {
        if (state.standingsWorker !== worker) return;
        var msg = event.data || {};
        if (msg.requestId && msg.requestId < state.standingsWorkerLatest) return;
        if (msg.type === 'ready') {
          state.standingsWorkerReady = true;
          state.standingsWorkerPending = 0;
          if (state.standingsWorkerView !== state.view) { rebuildStandingsWorker(); return; }
          requestStandingsWorker();
          return;
        }
        if (msg.type === 'error') {
          state.standingsWorkerFailed = true;
          state.standingsWorkerPending = 0;
          stopStandingsWorker();
          renderBoard(true);
          return;
        }
        if (msg.type === 'standings') {
          if (msg.requestId !== state.standingsWorkerLatest || state.standingsWorkerView !== state.view) return;
          state.standingsWorkerPending = 0;
          if (state.dragging) return;
          if (msg.onlyOfficial !== state.officialOnly || msg.frozen !== state.frozen ||
              VP.runCountAt(state.view, msg.elapsed) !== VP.runCountAt(state.view, state.elapsed)) {
            renderBoard(true);
            return;
          }
          state.standings = msg.standings;
          state.standingsElapsed = state.elapsed;
          state.standingsView = state.view;
          state.standingsFrozen = state.frozen;
          state.standingsOnlyOfficial = state.officialOnly;
          rememberStandings(msg.standings, msg.elapsed, state.frozen, state.officialOnly);
          renderBoard(true);
        }
      };
      worker.onerror = function () {
        if (state.standingsWorker !== worker) return;
        state.standingsWorkerFailed = true;
        state.standingsWorkerPending = 0;
        stopStandingsWorker();
        renderBoard(true);
      };
      var requestId = ++state.standingsWorkerSeq;
      state.standingsWorkerLatest = requestId;
      worker.postMessage({ type: 'init', dataset: workerDataset(), mode: state.mode, requestId: requestId });
      return true;
    } catch (e) {
      state.standingsWorkerFailed = true;
      stopStandingsWorker();
      return false;
    }
  }

  function requestStandingsWorker() {
    var worker = state.standingsWorker;
    if (!worker || !state.standingsWorkerReady || !state.view) return false;
    // 每次只允许一项计算在途。响应到达时直接核对最新目标，跳过所有中间点击。
    if (state.standingsWorkerPending) return true;
    var requestId = ++state.standingsWorkerSeq;
    state.standingsWorkerLatest = requestId;
    state.standingsWorkerPending = requestId;
    try {
      worker.postMessage({
        type: 'compute', requestId: requestId, elapsed: state.elapsed,
        frozen: state.frozen, onlyOfficial: state.officialOnly
      });
      return true;
    } catch (e) {
      state.standingsWorkerFailed = true;
      stopStandingsWorker();
      return false;
    }
  }

  function rebuildStandingsWorker() {
    if (!state.standingsWorker || state.standingsWorkerFailed) return initStandingsWorker();
    state.standingsWorkerPending = 0;
    state.standingsWorkerReady = false;
    state.standingsWorkerView = state.view;
    var requestId = ++state.standingsWorkerSeq;
    state.standingsWorkerLatest = requestId;
    try {
      state.standingsWorker.postMessage({
        type: 'update', mode: state.mode, myTeam: state.myTeam, myRuns: state.myRuns, requestId: requestId
      });
      return true;
    } catch (e) {
      stopStandingsWorker();
      return false;
    }
  }

  /* ---------------- 持久化 ---------------- */
  function loadPrefs() {
    try {
      var p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      if (p.mode === 'full' || p.mode === '3h') state.mode = p.mode;
      if (typeof p.officialOnly === 'boolean') state.officialOnly = p.officialOnly;
      if (typeof p.showMedals === 'boolean') state.showMedals = p.showMedals;
      return p;
    } catch (e) { return {}; }
  }

  var saveTimer = null;
  function reportStorageError(e) {
    state.storageWarned = true;
    notify({ kind: 'error', key: 'storage-error', ttlMs: 0,
      text: '本机存储写入失败，刚才的进度或记录没有保存。请检查可用空间后重试。' });
  }

  function currentTraining() {
    if (!state.dataset || !state.view || state.keepStoredTraining) return null;
    var V = state.view.virtualDuration;
    if (state.finished) return null;
    if (!state.playing && !(state.elapsed > 0 && state.elapsed < V)) return null;
    return {
      schema: 2, contestKey: state.key, contestLabel: state.dataset.contest.name,
      mode: state.mode, elapsedMs: Math.round(Math.max(0, Math.min(V, state.elapsed))),
      wasPlaying: !!state.playing, savedAt: Date.now(), source: state.sessionSource
    };
  }

  function readTraining() {
    try {
      var t = JSON.parse(localStorage.getItem(VPRecords.KEYS.training) || 'null');
      if (!t || t.schema !== 2 || !t.contestKey || !(Number(t.elapsedMs) > 0) ||
          (t.mode !== 'full' && t.mode !== '3h')) return null;
      return t;
    } catch (e) { return null; }
  }

  function clearTraining() {
    try { localStorage.removeItem(VPRecords.KEYS.training); } catch (e) { reportStorageError(e); }
  }

  function writePrefs(extra) {
    try {
      var p = {
        mode: state.mode,
        officialOnly: state.officialOnly, showMedals: state.showMedals,
        contestPath: state.contestInput || '', elapsed: state.elapsed, key: state.key
      };
      if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
      localStorage.setItem(PREF_KEY, JSON.stringify(p));
    } catch (e) { reportStorageError(e); }
    try {
      var t = currentTraining();
      if (t) localStorage.setItem(VPRecords.KEYS.training, JSON.stringify(t));
      else if (!state.keepStoredTraining) localStorage.removeItem(VPRecords.KEYS.training);
    } catch (e2) { reportStorageError(e2); }
  }

  function savePrefs(extra) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      writePrefs(extra);
    }, 350);
  }

  /* 立即落盘：暂停/结束/页面隐藏时用，避免 debounce 定时器被反复重置而丢进度 */
  function flushPrefs() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    writePrefs();
  }

  function readRecordsStoreStrict() {
    var text = localStorage.getItem(VPRecords.KEYS.records);
    if (text == null || text === '') return { ok: true, value: { schema: 2, byContest: {} } };
    try {
      var all = JSON.parse(text);
      if (!all || all.schema !== 2 || !all.byContest || typeof all.byContest !== 'object' ||
          Array.isArray(all.byContest)) return { ok: false };
      return { ok: true, value: all };
    } catch (e) { return { ok: false }; }
  }

  function reportRecordsCorrupt() {
    state.storageWarned = true;
    notify({ kind: 'error', key: 'records-corrupt', ttlMs: 0,
      text: '个人记录文件损坏或来自未知版本。已保留原数据，未写入覆盖；请先备份或联系维护者。' });
  }

  function loadMy(key) {
    try {
      var parsed = readRecordsStoreStrict();
      if (!parsed.ok) { state.recordsCorrupt = true; reportRecordsCorrupt(); return null; }
      var all = parsed.value;
      var rec = all.byContest[key] || null;
      if (!rec) return null;
      if (!rec.team || rec.team.id !== VP.ME_ID || rec.team.custom !== true) {
        state.recordsCorrupt = true;
        reportRecordsCorrupt();
        return null;
      }
      if (rec.runs != null && !Array.isArray(rec.runs)) {
        state.recordsCorrupt = true; reportRecordsCorrupt(); return null;
      }
      var runs = Array.isArray(rec.runs) ? rec.runs.map(function (r, i) {
        if (!r || typeof r !== 'object') {
          state.recordsCorrupt = true; reportRecordsCorrupt(); return null;
        }
        if (!r.id) r.id = 'legacy-' + key.slice(3, 11) + '-' + i;
        if (!r.origin) r.origin = /^QOJ\s+#/i.test(String(r.note || '')) ? 'qoj' : 'manual';
        r.teamId = r.teamId || VP.ME_ID;
        r.manual = true;
        return r;
      }).filter(Boolean) : [];
      if (state.recordsCorrupt) return null;
      return { team: rec.team || null, runs: runs };
    } catch (e) {
      state.recordsCorrupt = true;
      reportRecordsCorrupt();
      return null;
    }
  }

  function saveMy() {
    if (!state.key) return;
    if (state.recordsCorrupt) return;
    try {
      var parsed = readRecordsStoreStrict();
      if (!parsed.ok) { state.recordsCorrupt = true; reportRecordsCorrupt(); return; }
      var all = parsed.value;
      if (!state.myTeam && !state.myRuns.length) delete all.byContest[state.key];
      else all.byContest[state.key] = { team: state.myTeam, runs: state.myRuns, updatedAt: Date.now() };
      localStorage.setItem(VPRecords.KEYS.records, JSON.stringify(all));
    } catch (e) { reportStorageError(e); }
  }

  /* ---------------- 时间轴 ---------------- */

  /* 回放进度锚定在墙钟上：elapsed = Date.now() − playAnchor。
     rAF 只负责把结果画出来——窗口被遮挡、最小化或系统休眠时浏览器会停掉
     rAF，若按帧累加 dt，这段时间就白丢了（整场会比现实时间短）。改成墙钟
     差值后，恢复渲染的第一帧就直接追上，3 小时模式始终占用 3 小时现实时间。 */
  function nowMs() { return Date.now(); }

  function anchorPlay() {
    state.playAnchor = nowMs() - state.elapsed;
  }

  /* 按墙钟推进进度。返回后 elapsed 已是最新值（到点则已 finish）。 */
  function syncPlayed() {
    if (!state.view) return;
    var V = state.view.virtualDuration;
    var e = nowMs() - state.playAnchor;
    if (e < state.elapsed - 2000) {
      // 系统时间被往回调：以当前进度重新起锚，不让回放倒退
      anchorPlay();
      return;
    }
    state.elapsed = clamp(e, 0, V);
  }

  function finish() {
    state.finished = true;
    state.playing = false;
    state.frozen = false;
    state.elapsed = state.view ? state.view.virtualDuration : 0;
    updatePlayButton();
    flushPrefs();
    updateEditorialBtn();
    if (state.view) {
      updateClock({ renderBoard: false });
      renderBoard(true);
    }
    renderMyBar();
    renderRecap();
  }

  function restart() {
    state.elapsed = 0;
    state.finished = false;
    state.playing = false;
    state.frozen = false;
    state.standings = null;
    state.standingsElapsed = -1;
    state.standingsView = null;
    state.standingsFrozen = null;
    state.standingsOnlyOfficial = null;
    state.renderKey = '';
    state.recapOpen = true;
    anchorPlay();
    updatePlayButton();
    updateClock();
    renderBoard(true);
    renderMyBar();
    renderRecap();
    if (state.standings && state.standingsView === state.view) {
      document.documentElement.dataset.ready = '1';
    }
  }

  function setPlaying(v) {
    if (!state.view) return;
    if (!v && state.playing) {
      syncPlayed();
      if (state.elapsed >= state.view.virtualDuration) { finish(); return; }
      state.playing = false;
      flushPrefs();
      updateClock();
      updatePlayButton();
      return;
    }
    if (v && state.finished) restart();
    state.playing = !!v;
    anchorPlay();
    updatePlayButton();
  }

  function updatePlayButton() {
    els.btnPlay.classList.toggle('playing', state.playing);
    els.btnPlay.title = state.playing ? '暂停（空格）' : '播放（空格）';
    els.btnPlay.setAttribute('aria-label', state.playing ? '暂停' : '播放');
  }

  function updateClock(opts) {
    opts = opts || {};
    var shouldRenderBoard = opts.renderBoard !== false;
    if (!state.view) {
      els.clockMain.textContent = '00:00:00';
      els.clockSub.textContent = '/ 00:00:00';
      return;
    }
    var V = state.view.virtualDuration;
    var e = clamp(state.elapsed, 0, V);
    var mainClock = VP.fmtClock(e);
    var fullClock = VP.fmtClock(V);
    if (els.clockMain.textContent !== mainClock) els.clockMain.textContent = mainClock;
    if (els.clockSub.textContent !== '/ ' + fullClock) els.clockSub.textContent = '/ ' + fullClock;

    var f = V > 0 ? e / V : 0;
    var progress = (f * 100) + '%';
    if (els.timelineFill.style.width !== progress) els.timelineFill.style.width = progress;
    if (els.timelineKnob.style.left !== progress) els.timelineKnob.style.left = progress;
    els.timeline.setAttribute('aria-valuenow', String(Math.round(e)));
    els.timeline.setAttribute('aria-valuemax', String(Math.round(V)));
    els.timeline.setAttribute('aria-valuetext', VP.fmtClock(e) + ' / ' + VP.fmtClock(V));
    els.timeline.title = '回放进度：' + mainClock + ' / ' + fullClock;

    var fs = state.view.freezeStart;
    var freezeKey = fs + '|' + V;
    if (state.freezePaintKey !== freezeKey) {
      state.freezePaintKey = freezeKey;
      if (fs > 0 && fs < V) {
        els.freezeZone.hidden = false;
        els.freezeZone.style.left = (fs / V * 100) + '%';
        els.freezeZone.style.width = ((V - fs) / V * 100) + '%';
      } else {
        els.freezeZone.hidden = true;
      }
    }

    // 封榜状态
    var frozen = !state.finished && fs > 0 && e >= fs && e < V;
    if (frozen !== state.frozen) {
      state.frozen = frozen;
      if (shouldRenderBoard) renderBoard(true);
    }
    if (frozen) {
      els.freezeBadge.hidden = false;
      els.freezeBadge.className = 'badge badge-freeze';
      els.freezeBadge.textContent = '封榜中 · 还剩 ' + VP.fmtClock(Math.max(0, V - e));
    } else if (state.finished) {
      els.freezeBadge.hidden = false;
      els.freezeBadge.className = 'badge badge-end';
      els.freezeBadge.textContent = '已结束 · 榜单已揭晓';
    } else {
      els.freezeBadge.hidden = true;
    }
    if (shouldRenderBoard) updateEditorialBtn();
    state.lastClockPaint = performance.now();
  }

  function seekTo(ms, opts) {
    opts = opts || {};
    if (!state.view) return;
    var V = state.view.virtualDuration;
    state.elapsed = clamp(ms, 0, V);
    anchorPlay();
    if (state.elapsed >= V && !opts.preview) { finish(); return; }
    else { state.finished = false; }
    updateClock({ renderBoard: false });
    if (opts.preview) return;
    renderBoard(true);
    renderMyBar();
    renderRecap();
    savePrefs();
  }

  function seekFrac(f, preview) { seekTo(f * state.view.virtualDuration, { preview: !!preview }); }

  function scheduleDragPreview(ms) {
    state.dragPreviewMs = ms;
    if (state.dragPreviewRaf) return;
    state.dragPreviewRaf = requestAnimationFrame(function () {
      state.dragPreviewRaf = 0;
      if (!state.dragging || state.dragPreviewMs == null) return;
      seekTo(state.dragPreviewMs, { preview: true });
    });
  }

  var lastAutoSave = 0;
  function tick(ts) {
    requestAnimationFrame(tick);
    if (!state.view || state.dragging) return;
    if (!state.playing) { lastAutoSave = 0; return; }
    syncPlayed();
    if (state.elapsed >= state.view.virtualDuration) {
      finish();
    } else {
      if (ts - state.lastClockPaint >= 100) updateClock();
      if (ts - state.lastBoardCheck >= 100) {
        state.lastBoardCheck = ts;
        renderBoard(false);
      }
    }
    if (!lastAutoSave || ts - lastAutoSave >= 5000) {
      lastAutoSave = ts;
      savePrefs();
    }
  }

  /* ---------------- 数据载入 ---------------- */
  function sessionSourceOf(payload) {
    var source = payload.source || '';
    if (/^示例/.test(source)) return { kind: 'demo', input: payload.input || '', label: source };
    if (/^本地文件/.test(source)) return { kind: 'local', label: source };
    return { kind: 'online', input: payload.input || source || '', label: source };
  }

  function loadMyForContest(key, payload, ds) {
    state.recordsCorrupt = false;
    var rec = loadMy(key);
    if (rec) return rec;
    if (state.recordsCorrupt) return null;
    /* 旧版在线记录按旧来源字符串迁移。旧本地来源没有可靠身份，不能按 config.json 猜。 */
    if (/^示例|^本地文件/.test(payload.source || '')) return null;
    try {
      var oldAll = JSON.parse(localStorage.getItem(MY_KEY) || '{}');
      var oldRec = oldAll && oldAll[payload.source];
      if (!oldRec) return null;
      var migrated = VPRecords.migrateLegacyRecord(oldRec, key, ds.problems.length, ds.contest.durationMs);
      if (migrated && migrated.record) {
        var parsed = readRecordsStoreStrict();
        if (!parsed.ok) { state.recordsCorrupt = true; reportRecordsCorrupt(); return null; }
        var all = parsed.value;
        all.byContest[key] = migrated.record;
        localStorage.setItem(VPRecords.KEYS.records, JSON.stringify(all));
        return { team: migrated.record.team, runs: migrated.record.runs };
      }
      if (migrated && migrated.skipped === 'real-team') {
        toast('检测到旧版“已有队伍”方式保存的记录，未自动迁移，以免与真实队伍混算。', 'err');
      }
    } catch (e) { reportStorageError(e); }
    return null;
  }

  async function applyPayload(payload, loadSeq) {
    var ds = VP.buildDataset(payload);
    var key = await VPRecords.contestKey(ds);
    if (loadSeq != null && loadSeq !== state.dataLoadSeq) return;
    var target = state.resumeTarget;
    if (target && target.contestKey !== key) {
      throw new Error('加载的数据与上次未完成训练不一致。原进度仍保留在本机，请重新选择正确的榜单或文件。');
    }
    state.resumeTarget = null;
    state.dataset = ds;
    state.source = payload.source || '';
    state.contestInput = payload.input || state.source;
    state.key = key;
    state.contestKey = key;
    state.sessionSource = sessionSourceOf(payload);
    state.qojKey = (state.sessionSource.kind === 'online' && Data.boardPath(state.contestInput)) || key;
    state.selected = null;
    state.search = '';
    els.search.value = '';
    if (state.referenceTeamId && !ds.teams.some(function (t) { return t.id === state.referenceTeamId; })) {
      state.referenceTeamId = null;
    }

    // 恢复“我的队伍”
    var my = loadMyForContest(key, payload, ds);
    state.myTeam = my && my.team ? my.team : null;
    state.myRuns = my && my.runs ? my.runs : [];
    if (state.myTeam && state.myTeam.id && ds.teams.some(function (t) { return t.id === state.myTeam.id; })) {
      state.myTeam.fixed = true;
    }
    ds.myTeam = state.myTeam;
    ds.myRuns = state.myRuns;

    state.elapsed = 0;
    state.finished = false;
    state.playing = false;
    state.frozen = false;
    state.recapOpen = true;
    myBarSig = '';
    recapCache = { standings: null, view: null, myTeamId: null, onlyOfficial: null, value: undefined };
    recapRenderedValue = null;
    if (target) {
      state.mode = target.mode;
      state.elapsed = Math.max(0, Number(target.elapsedMs) || 0);
    }
    state.keepStoredTraining = false;
    anchorPlay();
    state.myTeamId = state.myTeam ? state.myTeam.id : null;
    rebuildView();
    initStandingsWorker();
    updateTicks();
    $$('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === state.mode); });

    $('#app').classList.remove('intro');
    els.emptyState.hidden = true;
    els.board.hidden = false;
    els.drawer.hidden = true;
    els.drawer.classList.remove('open');
    drawerActive = false;

    updateHeader();
    buildTableHeader();
    state.rowCache.clear();
    state.rowPool.length = 0;
    state.renderedWindow = null;
    state.emptyTr = null;
    var boardWrap = $('#boardWrap');
    if (boardWrap) boardWrap.scrollTop = 0;
    els.tbody.innerHTML = '';
    updatePlayButton();
    updateClock();
    editorialShown = null;
    updateEditorialBtn();
    renderBoard(true);
    updateStatus();

    if (/^https?:\/\//.test(state.source)) {
      Data.pushRecent({ path: state.contestInput || state.source, name: ds.contest.name });
    }
    savePrefs();
    saveMy();
    toast('已加载：' + ds.contest.name + '（' + ds.teams.length + ' 队 / ' + ds.runs.length + ' 次提交）', 'ok');
    if (target) {
      toast('已停在 ' + VP.fmtClock(state.elapsed) + '，点播放继续；停机时间没有计入。', 'ok');
    }
  }

  function rebuildView() {
    if (!state.dataset) return;
    clearStandingsMemo();
    state.myTeamId = state.myTeam ? state.myTeam.id : null;
    state.dataset.myTeam = state.myTeam;
    state.dataset.myRuns = state.myRuns;
    state.view = VP.buildView(state.dataset, state.mode);
    state.frozen = false;
    if (state.view) {
      state.elapsed = clamp(state.elapsed, 0, state.view.virtualDuration);
      anchorPlay();
      var V = state.view.virtualDuration;
      state.frozen = !state.finished && state.view.freezeStart > 0 && state.elapsed >= state.view.freezeStart && state.elapsed < V;
    }
    updateLegendMode();
    updateTicks();
    updateStatus();
  }

  function setMode(mode) {
    if (!state.dataset || state.mode === mode) {
      if (state.dataset) {
        $$('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === state.mode); });
      }
      return;
    }
    var frac = state.view ? state.elapsed / state.view.virtualDuration : 0;
    var wasFinished = state.finished;
    state.mode = mode;
    rebuildView();
    state.elapsed = frac * state.view.virtualDuration;
    if (wasFinished) { state.elapsed = state.view.virtualDuration; state.finished = true; }
    anchorPlay();
    $$('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === mode); });
    updateHeader();
    updateClock();
    renderBoard(true);
    renderMyBar();
    renderRecap();
    savePrefs();
    if (!$('#helpOverlay').hidden) renderTimeCurve(null);
    toast(mode === '3h' ? '已切换到 3 小时模式 · 开场贴近实时，越往后越快' : '已切换到完整时长模式', '');
  }

  /* ---------------- 顶栏 / 状态栏 ---------------- */
  function updateHeader() {
    if (!state.dataset) return;
    var c = state.dataset.contest;
    els.contestName.textContent = c.name;
    els.contestName.title = c.name;
    var parts = [];
    parts.push('<b>' + VP.fmtHMS(c.durationMs) + '</b> 时长');
    parts.push('<b>' + state.dataset.teams.length + '</b> 队');
    parts.push('<b>' + state.dataset.problems.length + '</b> 题');
    parts.push('罚时 <b>' + c.penaltyMin + '</b> 分钟');
    if (c.frozenMs > 0) {
      var fm = Math.round(c.frozenMs / 60000);
      var sm = state.mode === '3h' && state.view ? Math.round(c.frozenMs * state.view.scale / 60000) : fm;
      parts.push('封榜 <b>' + fm + (sm !== fm ? '→ ' + sm : '') + '</b> 分钟');
    }
    if (c.medals) parts.push('金银铜 <b>' + c.medals.gold + '/' + c.medals.silver + '/' + c.medals.bronze + '</b>');
    els.contestMeta.innerHTML = parts.join('<span style="opacity:.35">·</span>');
    document.title = c.name + ' · VP Board Better';
  }

  function updateLegendMode() {
    if (!state.view) { els.legendMode.textContent = ''; return; }
    if (state.mode === '3h') {
      els.legendMode.textContent = '3h 模式 · 非线性压缩';
    } else {
      els.legendMode.textContent = '原始时长';
    }
  }

  var lastWinSent = '';

/* 记住窗口大小：把当前外框尺寸报给本地服务，下次启动按它开窗 */
function reportWindowSize() {
  if (!state.qoj.available) return;
  var w = Math.round(window.outerWidth || 0);
  var h = Math.round(window.outerHeight || 0);
  if (w < 900 || h < 600) return;
  var scr = window.screen || {};
  if (scr.availWidth && scr.availHeight &&
      w >= scr.availWidth - 4 && h >= scr.availHeight - 4) return; // 最大化时不记
  var x = Math.round(Number(window.screenX));
  var y = Math.round(Number(window.screenY));
  var sig = w + 'x' + h + '@' + x + ',' + y;
  if (sig === lastWinSent) return;
  lastWinSent = sig;
  fetch('/api/window', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ w: w, h: h, x: x, y: y })
  }).catch(function () { lastWinSent = ''; });
}

function updateStatus() {
    if (!state.dataset) { els.statusLeft.textContent = '未加载数据'; els.statusRight.textContent = ''; return; }
    var c = state.dataset.contest;
    var left = state.dataset.teams.length + ' 队 · ' + state.dataset.runs.length + ' 提交';
    var active = qojContest();
    if (active.url) left += ' · QOJ #' + qojId(active.url);
    els.statusLeft.title = state.source || '';
    els.statusLeft.textContent = left;
    var right = [];
    if (c.frozenMs > 0) {
      right.push(state.mode === '3h'
        ? '封榜 ' + Math.round(c.frozenMs / 60000) + ' → ' + Math.round(c.frozenMs * state.view.scale / 60000) + ' 分钟'
        : '封榜 ' + Math.round(c.frozenMs / 60000) + ' 分钟');
    }
    right.push(state.myTeam ? '我的队伍：' + state.myTeam.name : '未设置我的队伍');
    els.statusRight.textContent = right.join(' · ');
  }

  /* ---------------- 榜单渲染 ---------------- */
  function hexToRgb(hex) {
    var m = /^#?([a-f\d]{3}|[a-f\d]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    var h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbCss(c) { return 'rgb(' + c.r + ',' + c.g + ',' + c.b + ')'; }
  function rgbaCss(c, a) { return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'; }

  function mixRgb(a, b, t) {
    return {
      r: Math.round(a.r + (b.r - a.r) * t),
      g: Math.round(a.g + (b.g - a.g) * t),
      b: Math.round(a.b + (b.b - a.b) * t)
    };
  }

  var problemPalette = [
    '#58c4f6', '#f6b84c', '#b68cff', '#57d6a1', '#ff7f8a',
    '#f08bc9', '#a8d75b', '#f29a62', '#63d3d9', '#c2a0ff',
    '#e6c84f', '#80a9ff', '#ff9eae', '#7dd4ae'
  ];

  /** 每题使用稳定的独立色相。榜单结果继续用绿、红、琥珀表示判题状态。 */
  function problemStyle(index) {
    var rgb = hexToRgb(problemPalette[index % problemPalette.length]);
    var lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
    var text = rgb;
    if (lum < 0.5) text = mixRgb(rgb, { r: 255, g: 255, b: 255 }, Math.min(0.78, 0.35 + (0.5 - lum) * 1.1));
    return {
      color: rgbCss(text),
      background: rgbaCss(rgb, lum < 0.2 ? 0.22 : 0.16),
      borderColor: rgbaCss(text, 0.45)
    };
  }

  function buildTableHeader() {
    var ps = state.view.problems;
    var minBoardWidth = Math.max(1060, 520 + ps.length * 46);
    if (els.board.style.setProperty) els.board.style.setProperty('--board-min-width', minBoardWidth + 'px');
    var html = '<tr><th class="c-rank" style="width:4%">#</th><th class="c-team" style="width:38%">队伍</th>' +
      '<th class="c-solved" style="width:7%">过题</th><th class="c-penalty" style="width:8%">罚时</th>';
    ps.forEach(function (p, i) {
      var st = problemStyle(i);
      var css = 'color:' + st.color + ';background:' + st.background + ';border-color:' + st.borderColor + ';';
      html += '<th class="c-prob" style="width:' + (43 / ps.length) + '%" title="' + esc(p.label + (p.title ? ' · ' + p.title : '')) + '">' +
        '<span class="plabel" style="' + css + '">' + esc(p.label) + '</span></th>';
    });
    html += '</tr>';
    els.head.innerHTML = html;
  }

  function rowSignature(row, P, firstMap) {
    var s = row.rank + '|' + row.solved + '|' + row.penalty + '|' + (row.medal || '') +
      '|' + (row.team.id === state.myTeamId ? 'M' : '') +
      '|' + (state.referenceTeamId === row.team.id ? 'R' : '') +
      '|' + (state.showMedals ? 1 : 0) + '|' + (state.selected === row.team.id ? 1 : 0) +
      '|' + (state.jumpTeamId === row.team.id ? 'J' : '') + '|' + state.mode;
    for (var i = 0; i < P; i++) {
      var c = row.cells[i];
      s += c.state + (c.attempts || 0) + (c.minutes != null ? c.minutes : '') +
        (c.state === 'AC' && firstMap && firstMap.get(i) === c.t ? 'F' : '') + ',';
    }
    return s;
  }

  function matchTeam(team, q) {
    if (!q) return true;
    if (team.name && team.name.toLowerCase().indexOf(q) >= 0) return true;
    if (team.org && team.org.toLowerCase().indexOf(q) >= 0) return true;
    if (team.id && team.id.toLowerCase().indexOf(q) >= 0) return true;
    if (team.location && team.location.toLowerCase().indexOf(q) >= 0) return true;
    return false;
  }

  function createRow(row, P) {
    var tr = el('tr');
    tr.dataset.id = row.team.id;

    var tdRank = el('td', 'c-rank');
    var badge = el('span', 'rank-badge');
    tdRank.appendChild(badge);

    var tdTeam = el('td', 'c-team');
    var wrap = el('div', 'team-cell');
    var name = el('span', 'team-name');
    var org = el('span', 'team-org');
    var tags = el('span', 'team-tags');
    wrap.appendChild(name); wrap.appendChild(org); wrap.appendChild(tags);
    tdTeam.appendChild(wrap);

    var tdSolved = el('td', 'c-solved');
    var solved = el('span', 'solved-cell');
    tdSolved.appendChild(solved);

    var tdPen = el('td', 'c-penalty');
    var pen = el('span', 'penalty-cell');
    tdPen.appendChild(pen);

    tr.appendChild(tdRank); tr.appendChild(tdTeam); tr.appendChild(tdSolved); tr.appendChild(tdPen);

    var cells = [];
    for (var i = 0; i < P; i++) {
      var td = el('td', 'p-cell');
      var accent = problemPalette[i % problemPalette.length];
      td.style.cssText = '--problem-tint:color-mix(in srgb, ' + accent + ' 6%, transparent);' +
        '--problem-border:color-mix(in srgb, ' + accent + ' 22%, var(--line-subtle))';
      var cs = el('span', 'cell');
      td.appendChild(cs);
      tr.appendChild(td);
      cells.push({ td: td, cell: cs, last: '' });
    }

    return { tr: tr, badge: badge, name: name, org: org, tags: tags, solved: solved, pen: pen, cells: cells, sig: '' };
  }

  function updateRow(rec, row, firstMap) {
    var team = row.team;
    var P = state.view.problems.length;

    rec.tr.className = '';
    if (team.girl) rec.tr.classList.add('girl-row');
    if (state.showMedals && row.medal) rec.tr.classList.add('medal-' + row.medal);
    if (state.showMedals && row.tierStart) rec.tr.classList.add('tier-' + row.tierStart);
    if (team.id === state.myTeamId) rec.tr.classList.add('my-team');
    if (team.id === state.referenceTeamId) rec.tr.classList.add('reference-team');
    if (state.selected === team.id) rec.tr.classList.add('selected');
    if (state.jumpTeamId === team.id) rec.tr.classList.add('jump-target');

    rec.badge.textContent = row.rank;
    rec.name.textContent = team.name;
    rec.org.textContent = team.org || '';

    var tagHtml = '';
    if (state.showMedals && row.tierStart) tagHtml += '<span class="tag tier ' + row.tierStart + '">' + (row.tierStart === 'silver' ? '银牌线' : '铜牌线') + '</span>';
    if (team.unofficial) tagHtml += '<span class="tag star">' + esc(state.view.contest.unofficialLabel) + '</span>';
    if (team.girl) tagHtml += '<span class="tag girl">女队</span>';
    if (team.id === state.myTeamId) tagHtml += '<span class="tag me">我的队伍</span>';
    if (team.id === state.referenceTeamId) tagHtml += '<span class="tag tier bronze">参照</span>';
    if (rec.tags.innerHTML !== tagHtml) rec.tags.innerHTML = tagHtml;

    rec.solved.textContent = row.solved;
    rec.pen.textContent = row.penalty;

    /* 罚时提示：总罚时＋3 小时模式下按压缩后时间算的等价罚时 */
    var penPer = state.view.contest.penaltyMin || 20;
    var scaled = 0;
    for (var q = 0; q < P; q++) {
      var cc = row.cells[q];
      if (cc && cc.state === 'AC') scaled += Math.floor(cc.t / 60000) + (cc.attempts || 0) * penPer;
    }
    var penTitle = '总罚时 ' + row.penalty + ' 分钟 = 各题通过时间之和 + ' + penPer + ' 分钟 × 失败次数';
    if (state.mode === '3h') penTitle += '\n3 小时模式下按压缩后时间换算约 ' + scaled + ' 分钟（每个格子上悬停能看到该题的压缩后时间）';
    var solvedTitle = '过题 ' + row.solved + ' 题' +
      (state.mode === '3h' ? '\n3 小时模式压缩后罚时约 ' + scaled + ' 分钟（罚时列悬停可看明细）' : '');
    var tdSolved = rec.tr.children[2];
    var tdPen = rec.tr.children[3];
    if (tdSolved && tdSolved.title !== solvedTitle) tdSolved.title = solvedTitle;
    if (tdPen && tdPen.title !== penTitle) tdPen.title = penTitle;

    for (var p = 0; p < P; p++) {
      var cell = row.cells[p];
      var c = rec.cells[p];
      var text = '', cls = 'cell', title = '';

      if (cell.state === 'AC') {
        cls = 'cell ac';
        text = String(cell.minutes) + (cell.attempts ? '<span class="a-wrong">+' + cell.attempts + '</span>' : '');
        if (firstMap.get(p) === cell.t) cls += ' first';
        var label2 = state.view.problems[p].label;
        title = label2 + ' 题 · 通过 ' + cell.minutes + ' 分钟' +
          (cell.attempts ? '（' + cell.attempts + ' 次失败，该题罚时 +' + (cell.minutes + cell.attempts * penPer) + '）' : '');
        if (state.mode === '3h') {
          title += '\n时间轴压缩：原始 ' + VP.fmtClock(state.view.timeMap.toReal(cell.t)) + ' → 出现在 ' + VP.fmtClock(cell.t) +
            '\n该题罚时按压缩后时间算约 +' + (Math.floor(cell.t / 60000) + cell.attempts * penPer) + ' 分钟';
        }
        if (cell.manual) title += '\n（手动记录）';
      } else if (cell.state === 'WA') {
        cls = 'cell wa';
        text = '−' + cell.attempts;
        title = state.view.problems[p].label + ' 题 · 失败 ' + cell.attempts + ' 次（每题 +' + penPer + ' 分钟罚时）';
        if (state.mode === '3h') title += '\n3 小时模式下这些失败同样计入，罚时本身不缩放';
      } else if (cell.state === 'PD') {
        cls = 'cell pending';
        text = '…';
        title = state.view.problems[p].label + ' 题 · 判题中';
      } else if (cell.state === 'FZ') {
        cls = 'cell frozen';
        text = '?';
        title = state.view.problems[p].label + ' 题 · 封榜中' + (cell.attempts ? '（此前失败 ' + cell.attempts + ' 次）' : '');
        if (state.mode === '3h') title += '\n3 小时模式：封榜从 ' + VP.fmtClock(state.view.freezeStart) + ' 开始，还剩 ' +
          VP.fmtClock(Math.max(0, state.view.virtualDuration - state.elapsed)) + ' 揭榜';
      }

      var key = cls + '|' + text + '|' + title;
      if (c.last !== key) {
        c.last = key;
        c.cell.className = cls;
        c.cell.innerHTML = text;
        c.td.title = title;
      }
    }
  }

  function renderBoard(force) {
    if (!state.view) return;
    var q = state.search.trim().toLowerCase();
    var view = state.view;

    /* 只有出现新提交（或封榜/过滤方式变化）才重算榜单；
       两次计算之间没有事件时，直接复用上一份 standings。 */
    var reuse = !!(state.standings &&
      state.standingsView === view &&
      state.standingsFrozen === state.frozen &&
      state.standingsOnlyOfficial === state.officialOnly &&
      state.standingsElapsed <= state.elapsed &&
      !VP.hasRunsBetween(view, state.standingsElapsed, state.elapsed));

    if (!reuse) {
      var memoStandings = recallStandings(state.elapsed, state.frozen, state.officialOnly);
      if (memoStandings) {
        state.standings = memoStandings;
        state.standingsView = view;
        state.standingsFrozen = state.frozen;
        state.standingsOnlyOfficial = state.officialOnly;
        reuse = true;
      }
    }

    if (reuse) state.standingsElapsed = state.elapsed;
    if (reuse && state.standingsWorkerPending && state.standingsWorkerReady) {
      state.standingsWorkerLatest = ++state.standingsWorkerSeq;
      state.standingsWorkerPending = 0;
    }
    var renderKey = (reuse ? 'S' : 'N') + '|' + (state.frozen ? 1 : 0) + '|' +
      (state.finished ? 1 : 0) + '|' + (state.officialOnly ? 1 : 0) + '|' +
      (state.showMedals ? 1 : 0) + '|' + (state.selected || '') + '|' + q;
    if (!force && renderKey === state.renderKey) {
      state.lastRender = performance.now();
      return;
    }
    state.renderKey = renderKey;
    state.lastRender = performance.now();
    var t0 = state.lastRender;

    var stand = state.standings;
    if (!reuse && state.standingsWorker && !state.standingsWorkerFailed) {
      if (!state.standingsWorkerReady || state.standingsWorkerView !== view) {
        if (state.standingsWorkerView === view || rebuildStandingsWorker()) return;
      } else if (requestStandingsWorker()) return;
    }
    if (!reuse) {
      stand = VP.computeStandings(view, state.elapsed, state.frozen, { onlyOfficial: state.officialOnly });
      state.standings = stand;
      state.standingsElapsed = state.elapsed;
      state.standingsView = view;
      state.standingsFrozen = state.frozen;
      state.standingsOnlyOfficial = state.officialOnly;
      rememberStandings(stand, state.elapsed, state.frozen, state.officialOnly);
    }

    var rows = stand.rows;
    var firstMap = stand.firstMap;

    var tbody = els.tbody;
    var P = view.problems.length;
    var searchIndex = state.searchIndex;
    if (state.searchIndexView !== view) {
      state.searchIndexView = view;
      searchIndex = new Map();
      for (var si = 0; si < view.teams.length; si++) {
        var st = view.teams[si];
        searchIndex.set(st.id, [st.name, st.org, st.id, st.location].filter(Boolean).join(' ').toLowerCase());
      }
      state.searchIndex = searchIndex;
    }
    var visibleRows = state.visibleRows;
    if (state.visibleRowsSource !== stand || state.visibleRowsQuery !== q) {
      visibleRows = [];
      for (var fr = 0; fr < rows.length; fr++) {
        var filteredRow = rows[fr];
        if (!q || (searchIndex.get(filteredRow.team.id) || '').indexOf(q) >= 0) visibleRows.push(filteredRow);
      }
      state.visibleRowsSource = stand;
      state.visibleRowsQuery = q;
      state.visibleRows = visibleRows;
    }
    var wrap = $('#boardWrap');
    var rowHeight = 44;
    var overscan = 12;
    var headerHeight = els.head ? els.head.getBoundingClientRect().height : 0;
    var first = Math.min(visibleRows.length, Math.max(0, Math.floor(Math.max(0, (wrap ? wrap.scrollTop : 0) - headerHeight) / rowHeight) - overscan));
    var count = Math.ceil((wrap && wrap.clientHeight || 600) / rowHeight) + overscan * 2;
    var last = Math.max(first, Math.min(visibleRows.length, first + count));
    var windowState = state.renderedWindow;
    var sameWindow = !!(windowState && windowState.standings === stand &&
      windowState.query === q && windowState.first === first && windowState.last === last &&
      windowState.selected === state.selected && windowState.myTeamId === state.myTeamId &&
      windowState.referenceTeamId === state.referenceTeamId && windowState.jumpTeamId === state.jumpTeamId &&
      windowState.showMedals === state.showMedals && windowState.mode === state.mode &&
      windowState.finished === state.finished && windowState.frozen === state.frozen &&
      windowState.officialOnly === state.officialOnly);
    if (sameWindow) {
      state.lastRender = performance.now();
      return;
    }
    if (!state.topSpacer) {
      state.topSpacer = el('tr', 'board-spacer');
      state.topSpacerCell = el('td');
      state.topSpacer.appendChild(state.topSpacerCell);
      state.bottomSpacer = el('tr', 'board-spacer');
      state.bottomSpacerCell = el('td');
      state.bottomSpacer.appendChild(state.bottomSpacerCell);
    }
    state.topSpacerCell.colSpan = 4 + P;
    state.bottomSpacerCell.colSpan = 4 + P;
    state.topSpacerCell.style.height = (first * rowHeight) + 'px';
    state.bottomSpacerCell.style.height = ((visibleRows.length - last) * rowHeight) + 'px';
    state.topSpacerCell.style.padding = '0';
    state.bottomSpacerCell.style.padding = '0';
    var kept = new Set();
    var fragment = document.createDocumentFragment();
    var visible = Math.max(0, last - first);
    fragment.appendChild(state.topSpacer);

    for (var r = first; r < last; r++) {
      var row = visibleRows[r];
      var rec = state.rowCache.get(row.team.id);
      if (!rec) {
        rec = state.rowPool.length && state.rowPool[state.rowPool.length - 1].cells.length === P
          ? state.rowPool.pop() : createRow(row, P);
        state.rowCache.set(row.team.id, rec);
      }
      kept.add(row.team.id);
      var sig = rowSignature(row, P, firstMap);
      if (rec.sig !== sig) {
        updateRow(rec, row, firstMap);
        rec.sig = sig;
      }
      fragment.appendChild(rec.tr);
    }
    fragment.appendChild(state.bottomSpacer);
    tbody.replaceChildren(fragment);

    state.rowCache.forEach(function (rec, id) {
      if (!kept.has(id)) {
        state.rowCache.delete(id);
        rec.sig = '';
        state.rowPool.push(rec);
      }
    });
    state.renderedWindow = {
      standings: stand, query: q, first: first, last: last,
      selected: state.selected, myTeamId: state.myTeamId,
      referenceTeamId: state.referenceTeamId, jumpTeamId: state.jumpTeamId,
      showMedals: state.showMedals, mode: state.mode,
      finished: state.finished, frozen: state.frozen, officialOnly: state.officialOnly
    };

    if (!visibleRows.length) {
      if (!state.emptyTr) {
        var empty = el('tr');
        var td = el('td');
        td.colSpan = 4 + P;
        td.style.textAlign = 'center';
        td.style.color = 'var(--text-tertiary)';
        td.style.padding = '26px 0';
        td.textContent = '没有匹配的队伍';
        empty.appendChild(td);
        state.emptyTr = empty;
      }
      tbody.appendChild(state.emptyTr);
    } else if (state.emptyTr && state.emptyTr.parentNode) {
      state.emptyTr.remove();
    }

    if (drawerActive && (!windowState || windowState.standings !== stand)) {
      if (state.drawerKind === 'team') updateDrawerStats();
      if (state.drawerKind === 'my' && state.myTeamId) {
        var mine = rows.find(function (r) { return r.team.id === state.myTeamId; });
        var stats = $$('.dt-stats b', els.drawerBody);
        if (mine && stats.length === 3) {
          stats[0].textContent = mine.rank;
          stats[1].textContent = mine.solved;
          stats[2].textContent = mine.penalty;
        }
      }
    }

    /* 轻量性能计数：最近一次完整重算耗时与行数，供调试面板/自动化读取 */
    state.perf = {
      ms: Math.round((performance.now() - t0) * 10) / 10,
      rows: visible,
      count: (state.perf && state.perf.count || 0) + 1,
      at: Date.now()
    };
    renderMyBar();
    renderRecap();
    if (state.standings && state.standingsView === state.view) {
      document.documentElement.dataset.ready = '1';
    }
  }

  /* ---------------- 队伍详情抽屉 ---------------- */
  function openDrawer(kind, title) {
    drawerActive = true;
    state.drawerKind = kind;
    els.drawerTitle.textContent = title;
    els.drawer.hidden = false;
    requestAnimationFrame(function () { els.drawer.classList.add('open'); });
    renderNotices();
  }

  function closeDrawer() {
    drawerActive = false;
    els.drawer.classList.remove('open');
    setTimeout(function () { if (!els.drawer.classList.contains('open')) els.drawer.hidden = true; }, 220);
    var previousSelected = state.selected;
    state.selected = null;
    if (previousSelected) {
      var previousRec = state.rowCache.get(previousSelected);
      if (previousRec) previousRec.tr.classList.remove('selected');
    }
    renderNotices();
  }

  function teamRuns(teamId) {
    var cut = state.frozen ? Math.min(state.elapsed, state.view.freezeStart) : state.elapsed;
    if (teamId === state.myTeamId) cut = state.elapsed;
    return state.view.runs.filter(function (r) { return r.teamId === teamId && r.t <= cut; });
  }

  function fmtMinSec(ms) {
    ms = Math.max(0, Math.floor(ms));
    var m = Math.floor(ms / 60000);
    var s = Math.floor((ms % 60000) / 1000);
    return m + ':' + (s < 10 ? '0' + s : s);
  }

  function openTeam(teamId) {
    var stand = state.standings;
    var row = stand && stand.rows.find(function (r) { return r.team.id === teamId; });
    if (!row) {
      var full = VP.computeStandings(state.view, state.elapsed, state.frozen, { onlyOfficial: false });
      row = full.rows.find(function (r) { return r.team.id === teamId; });
    }
    if (!row) return;
    var previousSelected = state.selected;
    state.selected = teamId;
    state.drawerRow = row;
    openDrawer('team', '队伍详情');
    els.drawerBody.scrollTop = 0;
    renderTeamDrawer(row);
    if (previousSelected && previousSelected !== teamId) {
      var previousRec = state.rowCache.get(previousSelected);
      if (previousRec) previousRec.tr.classList.remove('selected');
    }
    var selectedRec = state.rowCache.get(teamId);
    if (selectedRec) selectedRec.tr.classList.add('selected');
  }

  function renderTeamDrawer(row) {
    var team = row.team;
    var c = state.view.contest;
    var html = '';
    html += '<h2 class="dt-name">' + esc(team.name) + '</h2>';
    html += '<div class="dt-org">' + esc(team.org || '—') +
      (team.location ? ' · ' + esc(team.location) : '') + '</div>';

    var tags = [];
    if (team.unofficial) tags.push('<span class="tag star">' + esc(c.unofficialLabel) + '</span>');
    if (team.girl) tags.push('<span class="tag girl">女队</span>');
    if (tags.length) html += '<div style="margin-bottom:14px">' + tags.join(' ') + '</div>';

    html += '<div class="dt-stats">' +
      '<div class="dt-stat"><span>名次</span><b>' + row.rank + '</b></div>' +
      '<div class="dt-stat"><span>过题</span><b>' + row.solved + '</b></div>' +
      '<div class="dt-stat"><span>罚时</span><b>' + row.penalty + '</b></div>' +
      '</div>';

    if (row.medal) {
      var mname = { gold: '金牌区', silver: '银牌区', bronze: '铜牌区' }[row.medal];
      html += '<div style="font-size:12px;color:var(--text-mute);margin-bottom:10px">当前位于 <b style="color:var(--' + row.medal + ')">' + mname + '</b></div>';
    }

    html += '<div class="dt-section"><h4>题目</h4><div class="prob-list">';
    for (var p = 0; p < state.view.problems.length; p++) {
      var cell = row.cells[p];
      var prob = state.view.problems[p];
      var vtext = '', vcls = '';
      if (cell.state === 'AC') { vtext = cell.minutes + ' 分' + (cell.attempts ? ' (+' + cell.attempts + ')' : ''); vcls = 'color:var(--green)'; }
      else if (cell.state === 'WA') { vtext = '−' + cell.attempts; vcls = 'color:var(--red)'; }
      else if (cell.state === 'FZ') { vtext = '封榜'; vcls = 'color:var(--amber)'; }
      else if (cell.state === 'PD') { vtext = '判题中'; vcls = 'color:#8fc4f5'; }
      else { vtext = '—'; vcls = 'opacity:.4'; }
      html += '<div class="prob-row"><span class="pl">' + esc(prob.label) + '</span>' +
        '<span class="pv" style="' + vcls + '">' + vtext + '</span>' +
        '<span class="pt">' + (cell.state === 'AC' && state.mode === '3h' ? VP.fmtClock(cell.t) : '') + '</span></div>';
    }
    html += '</div></div>';

    var members = team.members || [];
    if (members.length) {
      html += '<div class="dt-section"><h4>队员</h4>';
      members.forEach(function (m) {
        html += '<div class="member"><span>' + esc(m.name) + '</span><span>' + esc(m.role || '') + '</span></div>';
      });
      html += '</div>';
    }
    if (team.coaches && team.coaches.length) {
      html += '<div class="dt-section"><h4>教练</h4>';
      team.coaches.forEach(function (m) {
        html += '<div class="member"><span>' + esc(m.name) + '</span><span>' + esc(m.role || '') + '</span></div>';
      });
      html += '</div>';
    }

    var runs = teamRuns(team.id);
    html += '<div class="dt-section"><h4>提交记录 · ' + runs.length + '</h4>';
    if (!runs.length) html += '<div class="mt-empty">此刻还没有提交</div>';
    else {
      runs.slice().reverse().forEach(function (r) {
        var label = state.view.problems[r.p] ? state.view.problems[r.p].label : '?';
        var cls = r.st === 'AC' ? 'ac' : (r.st === 'PD' ? 'fz' : 'bad');
        var name = { AC: 'AC', WA: '失败', TLE: '超时', RE: '运行错误', CE: '编译错误', MLE: '内存超限', PE: '格式错误', OLE: '输出超限', FAILED: '评测失败' }[r.st] || r.st;
        html += '<div class="tl-item"><span class="tt">' + VP.fmtClock(r.t) + '</span>' +
          '<span class="tp">' + esc(label) + '</span>' +
          '<span class="tv ' + cls + '">' + esc(name) + (r.origin === 'qoj' ? ' · QOJ' : (r.manual ? ' · 手动' : '')) + '</span></div>';
      });
    }
    html += '</div>';

    var keepScroll = els.drawerBody.scrollTop;
    els.drawerBody.innerHTML = html;
    els.drawerBody.scrollTop = keepScroll;
  }

  function updateDrawerStats() {
    if (!state.drawerRow || state.drawerKind !== 'team') return;
    var stand = state.standings;
    var row = stand && stand.rows.find(function (r) { return r.team.id === state.drawerRow.team.id; });
    if (!row) return;
    state.drawerRow = row;
    renderTeamDrawer(row);
  }

  /* ---------------- 我的队伍 ---------------- */

  function createMyTeam(continueToQoj) {
    if (state.myTeam) {
      if (continueToQoj) openQojModal();
      return true;
    }
    if (!state.dataset) { toast('先加载一场比赛', 'err'); return false; }
    var nameEl = $('#teamSetupName');
    var orgEl = $('#teamSetupOrg');
    var name = String(nameEl ? nameEl.value : '我').trim() || '我';
    var org = String(orgEl ? orgEl.value : '本机').trim() || '本机';
    state.myTeam = {
      id: VP.ME_ID, name: name, org: org,
      official: true, unofficial: false, girl: false, members: [], coaches: [], location: '', custom: true
    };
    state.myTeamId = state.myTeam.id;
    rebuildView();
    saveMy();
    renderBoard(true);
    if (drawerActive && state.drawerKind === 'my') renderMyTeamDrawer();
    updateStatus();
    closeModal($('#teamSetupOverlay'));
    toast('已创建我的队伍：' + name, 'ok');
    if (continueToQoj) runMyBarAction('qoj');
    return true;
  }

  function openTeamSetupForQoj() {
    if (!state.dataset) { toast('先加载一场比赛', 'err'); return; }
    var name = $('#teamSetupName');
    var org = $('#teamSetupOrg');
    if (name) name.value = '我';
    if (org) org.value = '本机';
    openModal('#teamSetupOverlay');
    if (name) setTimeout(function () { name.focus(); name.select(); }, 0);
  }

  function openMyTeam() {
    if (!state.dataset) { toast('先加载一场比赛', 'err'); return; }
    openDrawer('my', '我的队伍');
    renderMyTeamDrawer();
    refreshQojStatus();
  }

  function deleteMyRun(runId) {
    if (!state.dataset) return false;
    var idx = state.myRuns.findIndex(function (r) { return String(r.id) === String(runId); });
    if (idx < 0) return false;
    var record = state.myRuns[idx];
    state.myRuns.splice(idx, 1);
    state.lastDeleted = { key: state.key, record: record, index: idx };
    clearTimeout(state.lastDeletedTimer);
    state.lastDeletedTimer = setTimeout(function () {
      state.lastDeleted = null;
      state.lastDeletedTimer = null;
    }, 8000);
    rebuildView();
    saveMy();
    renderBoard(true);
    if (drawerActive && state.drawerKind === 'my') renderMyTeamDrawer();
    notify({
      kind: 'info', key: 'undo-delete', ttlMs: 8000,
      text: '已删除一条提交，8 秒内可撤销',
      action: { label: '撤销', onRun: undoLastDeleted }
    });
    return true;
  }

  function undoLastDeleted() {
    if (!state.lastDeleted || state.lastDeleted.key !== state.key) return false;
    clearTimeout(state.lastDeletedTimer);
    state.lastDeletedTimer = null;
    var idx = Math.max(0, Math.min(state.myRuns.length, state.lastDeleted.index));
    state.myRuns.splice(idx, 0, state.lastDeleted.record);
    state.lastDeleted = null;
    rebuildView();
    saveMy();
    renderBoard(true);
    if (drawerActive && state.drawerKind === 'my') renderMyTeamDrawer();
    toast('已撤销删除', 'ok');
    return true;
  }

  function renderMyTeamDrawer() {
    var html = '';
    var stand = state.standings;
    var row = null;
    if (state.myTeam && stand) row = stand.rows.find(function (r) { return r.team.id === state.myTeam.id; });

    if (!state.myTeam) {
      html += '<div class="mt-head"><div class="mt-title">创建你的独立训练者</div>' +
        '<div class="mt-sub">记录只属于你，不会改动榜单里的任何真实队伍。</div></div>';
      html += '<div class="mt-actions"><button class="btn primary" id="myCreate">创建我的队伍</button></div>' +
        '<details class="mt-more"><summary>更多设置</summary><div class="mt-more-body">' +
        '<button class="btn ghost" id="myReference">选择参照队伍（只读）</button></div></details>';
      els.drawerBody.innerHTML = html;
      $('#myCreate').addEventListener('click', function () { createMyTeam(false); });
      $('#myReference').addEventListener('click', function () { joinExisting(); });
      return;
    }

    var team = state.myTeam;
    html += '<div class="mt-head"><div class="mt-title">' + esc(team.name) +
      '<span class="tag me">我的队伍</span></div>' +
      '<div class="mt-sub">' + esc(team.org || (team.custom ? '自建队伍' : '来自榜单')) + '</div></div>';

    html += '<div class="dt-stats">' +
      '<div class="dt-stat"><span>名次</span><b>' + (row ? row.rank : '—') + '</b></div>' +
      '<div class="dt-stat"><span>过题</span><b>' + (row ? row.solved : 0) + '</b></div>' +
      '<div class="dt-stat"><span>罚时</span><b>' + (row ? row.penalty : 0) + '</b></div>' +
      '</div>';

    html += '<div class="mt-actions">' +
      '<button class="btn primary" id="myRecord">记录提交</button>' +
      '</div>';
    if (state.referenceTeamId) {
      var refTeam = state.dataset.teams.find(function (t) { return t.id === state.referenceTeamId; });
      if (refTeam) html += '<div class="mt-sub" style="margin-top:8px">只读参照：' + esc(refTeam.name) + '（不参与你的记录）</div>';
    }
    html += '<details class="mt-more"><summary>更多设置</summary><div class="mt-more-body">' +
      '<button class="btn ghost" id="myChange">修改队名/学校</button>' +
      '<button class="btn ghost" id="myReference">选择参照队伍</button>' +
      '</div></details>';

    html += '<div class="dt-section"><h4>我的提交 · ' + state.myRuns.length + '</h4>';
    if (!state.myRuns.length) {
      html += '<div class="mt-empty">还没有记录。</div>';
    } else {
      html += '<div class="mt-list">';
      state.myRuns.slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (r) {
        var label = state.view.problems[r.p] ? state.view.problems[r.p].label : '?';
        var cls = r.st === 'AC' ? 'ac' : r.st === 'CE' ? 'ce' : 'bad';
        var txt = r.st === 'AC' ? 'AC' : r.st === 'CE' ? 'CE 不计罚时' : (r.raw && r.raw !== 'WA' ? r.raw : '失败');
        html += '<div class="mt-item my-run-item"><span class="mi-t">' + VP.fmtClock(r.t) + '</span>' +
          '<span class="mi-p">' + esc(label) + '</span>' +
          '<span class="mi-s ' + cls + '">' + esc(txt) + '</span>' +
          (r.origin === 'qoj' ? '' : '<button class="icon-btn" data-editrun="' + esc(r.id) + '" title="编辑" aria-label="编辑 ' + esc(label) + ' 的记录">✎</button>') +
          '<button class="icon-btn" data-delrun="' + esc(r.id) + '" title="删除（可撤销）" aria-label="删除 ' + esc(label) + ' 的记录">✕</button></div>';
      });
      html += '</div>';
    }
    html += '</div>';
    html += renderPendingJobsHtml();

    html += '<div class="dt-section"><h4>QOJ 设置</h4><div style="font-size:12px;color:var(--text-mute)">' +
      (state.qoj.available
        ? (state.qoj.loggedIn
          ? '<span class="qoj-dot on"></span>已登录 ' + esc(state.qoj.user || '')
          : (state.qoj.hasSession
            ? '<span class="qoj-dot"></span>' + (state.qoj.verificationFailed ? '已保存登录，但验证失败' : '已保存登录，使用前会验证')
            : '<span class="qoj-dot off"></span>未登录'))
        : '<span class="qoj-dot"></span>未连接本地服务') +
      '　<button class="btn tiny ghost" id="myQojSettings">设置</button></div></div>';

    els.drawerBody.innerHTML = html;

    $('#myRecord').addEventListener('click', function () { openRecordModal(); });
    $('#myQojSettings').addEventListener('click', function () { openQojModal('account'); });
    $('#myReference').addEventListener('click', function () { joinExisting(); });
    $('#myChange').addEventListener('click', function () {
      var team = state.myTeam;
      if (!team || !team.custom || team.id !== VP.ME_ID) { toast('只能修改独立训练者的名称和学校', 'err'); return; }
      var name = prompt('独立训练者名称（不会改动真实榜单队伍）', team.name);
      if (name == null) return;
      name = name.trim();
      if (!name) { toast('队伍名称不能为空', 'err'); return; }
      var org = prompt('学校或备注', team.org || '');
      if (org == null) return;
      team.name = name;
      team.org = org.trim();
      rebuildView();
      saveMy();
      renderMyTeamDrawer();
      renderBoard(true);
      updateStatus();
      toast('已更新独立训练者信息', 'ok');
    });

    $$('[data-delrun]', els.drawerBody).forEach(function (btn) {
      btn.addEventListener('click', function () {
        deleteMyRun(btn.dataset.delrun);
      });
    });
    $$('[data-editrun]', els.drawerBody).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = state.myRuns.find(function (r) { return String(r.id) === btn.dataset.editrun; });
        if (target) openRecordModal(target);
      });
    });
    $$('[data-retryjob]', els.drawerBody).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var job = qojJobs.find(function (j) { return j.jobId === btn.dataset.retryjob; });
        if (!job) return;
        job.state = 'polling'; job.attempts = 0; job.nextDueAt = 0; job.lastError = '';
        saveQojJobs(); renderMyTeamDrawer(); scheduleQojJobs(0);
      });
    });
    $$('[data-dismissjob]', els.drawerBody).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var job = qojJobs.find(function (j) { return j.jobId === btn.dataset.dismissjob; });
        if (!job) return;
        if (!confirm('只停止本机继续查询，不会取消 QOJ 上已提交的评测。确定放弃跟踪这份提交？')) return;
        qojJobs = qojJobs.filter(function (j) { return j.jobId !== job.jobId; });
        saveQojJobs(); renderMyTeamDrawer(); scheduleQojJobs();
      });
    });
  }

  function joinExisting() {
    // 用简单的搜索选择器
    var wrap = el('div');
    wrap.innerHTML = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">' +
      '<button class="ghost icon" id="joinBack" title="返回">←</button>' +
      '<div style="font-size:13px;color:var(--text-dim)">搜索一支参照队伍：只读高亮，不改它的成绩，也不作为你的身份。</div></div>' +
      '<input id="joinSearch" type="text" placeholder="队伍名 / 学校" style="width:100%;height:36px;padding:0 10px;background:#0a1219;border:1px solid var(--border);border-radius:8px;margin-bottom:10px">' +
      '<div id="joinList" style="max-height:320px;overflow:auto"></div>';
    els.drawerBody.innerHTML = '';
    els.drawerBody.appendChild(wrap);
    var input = $('#joinSearch', wrap);
    var list = $('#joinList', wrap);
    $('#joinBack', wrap).addEventListener('click', function () { renderMyTeamDrawer(); });
    input.focus();

    function refresh() {
      var q = input.value.trim().toLowerCase();
      var teams = state.dataset.teams.filter(function (t) { return !q || matchTeam(t, q); }).slice(0, 60);
      list.innerHTML = teams.map(function (t) {
        return '<div class="mt-item" style="cursor:pointer" data-pick="' + esc(t.id) + '">' +
          '<span class="mi-t">' + esc(t.id) + '</span>' +
          '<span class="mi-p"></span>' +
          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(t.name) + '</span>' +
          '<span style="color:var(--text-mute);font-size:11px">' + esc(t.org || '') + '</span></div>';
      }).join('') || '<div class="mt-empty">没有匹配的队伍</div>';
      $$('[data-pick]', list).forEach(function (node) {
        node.addEventListener('click', function () {
          var team = state.dataset.teams.find(function (t) { return t.id === node.dataset.pick; });
          if (!team) return;
          state.referenceTeamId = team.id;
          renderMyTeamDrawer();
          renderBoard(true);
          toast('已选择只读参照：' + team.name, 'ok');
        });
      });
    }
    input.addEventListener('input', refresh);
    refresh();
  }

  /* ---------------- 记录提交 ---------------- */
  var recordState = { p: null, verdict: 'AC', editId: null };
  var recordSeq = 0;

  function openRecordModal(editTarget) {
    if (!state.myTeam) { toast('先设置我的队伍', 'err'); return; }
    recordState.p = editTarget ? editTarget.p : null;
    recordState.verdict = editTarget ? editTarget.st : 'AC';
    recordState.editId = editTarget ? editTarget.id : null;
    var title = $('#recordOverlay .modal-head h2');
    if (title) title.textContent = editTarget ? '编辑这次提交' : '记录一次提交';
    var grid = $('#recordProblems');
    grid.innerHTML = '';
    var stand = state.standings;
    var row = stand && stand.rows.find(function (r) { return r.team.id === state.myTeam.id; });
    state.view.problems.forEach(function (p, i) {
      var b = el('button');
      b.textContent = p.label;
      b.dataset.p = i;
      if (recordState.p === i) b.classList.add('on');
      if (row && row.cells[i] && row.cells[i].state === 'AC') b.classList.add('solved');
      b.addEventListener('click', function () {
        recordState.p = i;
        $$('#recordProblems button').forEach(function (x) { x.classList.toggle('on', x === b); });
      });
      grid.appendChild(b);
    });
    $('#recordTime').value = String(Math.floor((editTarget ? editTarget.t : state.elapsed) / 60000));
    $$('#recordVerdicts button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.v === recordState.verdict);
      b.onclick = function () {
        recordState.verdict = b.dataset.v;
        $$('#recordVerdicts button').forEach(function (x) { x.classList.toggle('on', x === b); });
      };
    });
    openModal('#recordOverlay');
  }

  function saveRecord() {
    if (recordState.p == null) { toast('选一道题', 'err'); return; }
    var parsed;
    try { parsed = VPRecords.parseManualTime($('#recordTime').value, state.view.virtualDuration); }
    catch (e) { toast(e.message, 'err'); return; }
    var t = parsed.ms;
    var unchanged = !recordState.editId && recordState.verdict === 'AC' && state.myRuns.some(function (run) {
      return run.p === recordState.p && run.st === 'AC' && run.t <= t;
    });
    if (recordState.editId) {
      var target = state.myRuns.find(function (r) { return String(r.id) === recordState.editId; });
      if (!target || target.origin === 'qoj') { toast('QOJ 自动入榜的记录不能手动改写', 'err'); return; }
      target.p = recordState.p;
      target.t = t;
      target.realTs = t;
      target.st = recordState.verdict;
      target.raw = recordState.verdict;
      target.manual = true;
      target.updatedAt = Date.now();
    } else {
      state.myRuns.push({
        id: 'mr_' + Date.now().toString(36) + '_' + (++recordSeq).toString(36),
        teamId: state.myTeamId, p: recordState.p, t: t, realTs: t,
        st: recordState.verdict, raw: recordState.verdict, manual: true,
        origin: 'manual', note: '', createdAt: Date.now()
      });
    }
    rebuildView();
    saveMy();
    renderBoard(true);
    if (drawerActive && state.drawerKind === 'my') renderMyTeamDrawer();
    closeModal($('#recordOverlay'));
    var label = state.view.problems[recordState.p].label;
    var what = recordState.verdict === 'AC' ? '通过' : recordState.verdict === 'CE' ? '编译错误（不计罚时）' : '失败';
    toast((recordState.editId ? '已修改 ' : '已记录 ') + label + ' ' + what + ' @ ' + VP.fmtClock(t) +
      (unchanged ? '（该题已有更早 AC，这条保留为提交记录，不改变成绩）' : ''), unchanged ? '' : 'ok');
  }

  /* ---------------- 弹窗 ---------------- */
  function focusTargetOf(node) {
    if (!node || node === document.body) return null;
    if (node.id) return { selector: '#' + node.id, element: node };
    return { element: node };
  }
  function resolveFocusTarget(target) {
    if (!target) return null;
    var node = null;
    if (target.selector) {
      try { node = document.querySelector(target.selector); } catch (e) { node = null; }
    }
    if (!node) node = target.element;
    if (!node || typeof node.focus !== 'function') return null;
    if (document.contains && !document.contains(node)) return null;
    if (node.getClientRects && node.getClientRects().length === 0) return null;
    return node;
  }
  function openModal(sel) {
    var m = $(sel);
    if (!m) return;
    if (m.hidden) modalReturnFocus['#' + m.id] = focusTargetOf(document.activeElement);
    m.hidden = false;
    renderNotices();
  }
  function closeModal(m) {
    if (!m) return;
    var wasOpen = !m.hidden;
    m.hidden = true;
    if (wasOpen) {
      var opener = resolveFocusTarget(modalReturnFocus['#' + m.id]);
      delete modalReturnFocus['#' + m.id];
      if (opener) {
        try { opener.focus(); } catch (e) { /* ignore detached opener */ }
      }
    }
    if (m.id === 'dataOverlay' && state.dataReturnToQoj) {
      state.dataReturnToQoj = false;
      openQojModal();
    }
    if (m.id === 'dataOverlay' && !state.dataset && state.resumeTarget) {
      state.resumeTarget = null;
      renderResumePrompt();
    }
    if (m.id === 'dataOverlay') {
      ++boardPicker.request;
      ++qojPicker.request;
      clearTimeout(boardPicker.timer);
      clearTimeout(qojPicker.timer);
      state.dataLoadSeq = (state.dataLoadSeq || 0) + 1;
      state.fileLoading = false;
      state.onlineLoading = false;
      var loadBtn = $('#btnLoadOnline');
      if (loadBtn) loadBtn.disabled = false;
    }
    renderNotices();
  }

  /* ---------------- 时间曲线（帮助弹窗里的小图） ---------------- */
  var tcState = null;

  function fmtShort(ms) { return VP.fmtClock(ms).slice(0, 5); }

  function renderTimeCurve(hoverMs) {
    var svg = $('#tcSvg');
    if (!svg) return;
    var W = 560, H = 190, padL = 46, padR = 16, padT = 14, padB = 30;
    var iw = W - padL - padR, ih = H - padT - padB;
    var view = state.view;
    var map = view ? view.timeMap : VP.buildTimeMap({ durationMs: 5 * 3600e3, frozenMs: 3600e3 }, '3h');
    var D = map.durationMs || 1, V = map.virtualDuration || 1;
    var X = function (r) { return padL + (r / D) * iw; };
    var Y = function (t) { return padT + ih - (t / V) * ih; };
    var out = [];

    for (var h = 0; h * 3600e3 <= D; h++) {
      var rx = h * 3600e3;
      out.push('<line class="tc-grid" x1="' + X(rx).toFixed(1) + '" y1="' + padT + '" x2="' + X(rx).toFixed(1) + '" y2="' + (padT + ih) + '"/>');
      out.push('<text class="tc-tick" x="' + X(rx).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + h + 'h</text>');
    }
    for (var q = 0; q * 3600e3 <= V; q++) {
      var ty = q * 3600e3;
      out.push('<line class="tc-grid" x1="' + padL + '" y1="' + Y(ty).toFixed(1) + '" x2="' + (padL + iw) + '" y2="' + Y(ty).toFixed(1) + '"/>');
      out.push('<text class="tc-tick" x="' + (padL - 8) + '" y="' + (Y(ty) + 4).toFixed(1) + '" text-anchor="end">' + q + 'h</text>');
    }

    out.push('<line class="tc-linear" x1="' + X(0) + '" y1="' + Y(0) + '" x2="' + X(D) + '" y2="' + Y(V) + '"/>');

    if (map.frozenMs > 0) {
      out.push('<line class="tc-freeze" x1="' + padL + '" y1="' + Y(map.freezeStart).toFixed(1) + '" x2="' + (padL + iw) + '" y2="' + Y(map.freezeStart).toFixed(1) + '"/>');
      out.push('<text class="tc-tick" x="' + (padL + iw - 2) + '" y="' + (Y(map.freezeStart) - 6).toFixed(1) + '" text-anchor="end">封榜 ' + fmtShort(map.freezeStart) + '</text>');
    }

    var pts = [];
    for (var i = 0; i <= 160; i++) {
      var r = D * i / 160;
      pts.push(X(r).toFixed(1) + ',' + Y(map.toVirtual(r)).toFixed(1));
    }
    out.push('<polyline class="tc-curve" points="' + pts.join(' ') + '"/>');

    var tipR = null;
    if (hoverMs != null) {
      tipR = Math.max(0, Math.min(D, hoverMs));
      out.push('<line class="tc-hover" x1="' + X(tipR).toFixed(1) + '" y1="' + padT + '" x2="' + X(tipR).toFixed(1) + '" y2="' + (padT + ih) + '"/>');
      out.push('<circle class="tc-dot" cx="' + X(tipR).toFixed(1) + '" cy="' + Y(map.toVirtual(tipR)).toFixed(1) + '" r="3.5"/>');
    }
    out.push('<rect class="tc-hit" x="' + padL + '" y="' + padT + '" width="' + iw + '" height="' + ih + '"/>');
    svg.innerHTML = out.join('');

    var tip = $('#tcTip');
    if (tip) {
      tip.textContent = tipR == null
        ? '横轴是原比赛时间，纵轴是当前显示的时间；虚线是等比例参考线。把鼠标移到图上可以看具体时刻。'
        : '原始 ' + VP.fmtClock(tipR) + ' → 显示 ' + VP.fmtClock(map.toVirtual(tipR)) +
          (map.curved ? '' : '（当前模式不做压缩）');
    }

    tcState = { map: map, padL: padL, padT: padT, iw: iw, ih: ih, W: W };
    if (!svg.dataset.bound) {
      svg.dataset.bound = '1';
      svg.addEventListener('mousemove', function (e) {
        if (!tcState) return;
        var rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        var mx = (e.clientX - rect.left) / rect.width * W;
        var frac = (mx - padL) / iw;
        renderTimeCurve(Math.max(0, Math.min(1, frac)) * tcState.map.durationMs);
      });
      svg.addEventListener('mouseleave', function () { renderTimeCurve(null); });
    }
  }

  function bindModalDismiss() {
    $$('.overlay').forEach(function (ov) {
      ov.addEventListener('mousedown', function (e) {
        if (e.target === ov) closeModal(ov);
      });
    });
    document.addEventListener('click', function (e) {
      var act = e.target.closest('[data-notice-action]');
      if (act) {
        try { noticeCenter.runAction(act.dataset.noticeAction); }
        catch (err) { console.error('通知动作失败', err); }
        return;
      }
      var btn = e.target.closest('[data-close]');
      if (btn) {
        var ov = btn.closest('.overlay');
        if (ov) closeModal(ov);
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var opened = $$('.overlay').filter(function (ov) { return !ov.hidden; });
        if (opened.length) closeModal(opened[opened.length - 1]);
        if (els.drawer.classList.contains('open')) closeDrawer();
      }
    });
  }

  /* ---------------- 数据源弹窗 ---------------- */
  function setDataTab(tab) {
    $$('#dataTabs button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tab === tab);
    });
    $$('.tab-panel', $('.modal-data')).forEach(function (p) { p.hidden = p.dataset.panel !== tab; });
    var loadBtn = $('#btnLoadOnline');
    $('#loadStatus').hidden = tab !== 'online';
    if (loadBtn) loadBtn.style.display = tab === 'online' ? '' : 'none';
  }

  function openDataModal(tab, opts) {
    state.dataReturnToQoj = !!(opts && opts.returnToQoj);
    var online = (tab || (state.resumeTarget ? 'local' : 'online')) === 'online';
    els.dataUrl.value = '';
    state.pendingBoardMeta = null;
    setLoadStatus('');
    setDataTab(online ? 'online' : 'local');
    $('#dataQojDetails').open = true;
    openModal('#dataOverlay');
    resetMatch();
    if (state.dataset) {
      var c = state.dataset.contest;
      var day = c.startMs ? new Date(c.startMs + 8 * 3600000).toISOString().slice(0, 10) : '';
      pickBoard(state.contestInput || state.source || c.name, c.name, day, true, state.boardEnglishTitle);
    }
    if (online) {
      loadBoardPicker('');
      (state.dataReturnToQoj ? $('#dataQoj') : els.dataUrl).focus();
    }
  }

  function setPickerBusy(busy) {
    $('.contest-columns').inert = busy;
    $$('#dataTabs button').forEach(function (b) { b.disabled = busy; });
    var btn = $('#btnLoadOnline');
    var current = state.pendingBoardMeta && state.pendingBoardMeta.current;
    btn.disabled = busy || !state.pendingBoardMeta;
    btn.textContent = busy ? '加载中…' : current ? '保存关联' : '加载榜单';
  }

  function setLoadStatus(text, kind) {
    ['#loadStatus', '#loadStatusLocal'].forEach(function (sel) {
      var s = $(sel);
      if (!s) return;
      s.className = 'load-status' + (kind === 'error' ? ' error' : '');
      if (kind === 'loading') s.innerHTML = '<span class="spin"></span>' + esc(text);
      else s.textContent = text;
    });
  }

  function hasActiveTraining() {
    return !!(state.dataset && !state.finished && (state.playing || state.elapsed > 0));
  }

  function confirmReplaceTraining() {
    if (hasActiveTraining()) {
      return confirm('当前训练还未结束。继续加载会替换当前画面并清除可恢复进度，但不会删除已保存的个人记录。继续？');
    }
    if (!state.dataset && readTraining()) {
      return confirm('上次还有未继续的训练。加载新比赛将放弃它的可恢复进度，但不会删除已保存的个人记录。继续？');
    }
    return true;
  }

  async function doLoadOnline(opts) {
    if (state.onlineLoading || state.fileLoading) return;
    var resume = opts && opts.resume;
    var meta = resume ? { path: els.dataUrl.value.trim() } : state.pendingBoardMeta;
    if (!meta) return;
    if (!resume && !meta.current && !confirmReplaceTraining()) return;
    if (!resume) state.resumeTarget = null;
    var loadSeq = ++state.dataLoadSeq;
    state.onlineLoading = true;
    setPickerBusy(true);
    function progress(msg) {
      if (loadSeq === state.dataLoadSeq) setLoadStatus(msg, 'loading');
    }
    try {
      if (!meta.current) {
        progress('正在加载榜单…');
        var input = meta.path;
        var payload = /^(?:\.\/|fixtures\/|local:|https?:\/\/127\.0\.0\.1)/.test(input)
          ? await Data.loadDemo(input.replace(/^local:/, ''), progress)
          : await Data.loadOnline(input, progress);
        if (loadSeq !== state.dataLoadSeq) return;
        await applyPayload(payload, loadSeq);
        if (loadSeq !== state.dataLoadSeq) return;
      }
    } catch (e) {
      if (loadSeq !== state.dataLoadSeq) return;
      var msg = /404/.test(e.message) ? '找不到这场榜单，请检查链接或换一场比赛。'
        : /不一致/.test(e.message) ? '比赛与上次训练不一致，已保留原进度。'
        : '榜单加载失败，请检查网络后重试。';
      if (resume) { state.resumeTarget = null; toast(msg, 'err'); }
      else {
        setPickerBusy(false);
        setLoadStatus(msg, 'error');
        els.dataUrl.focus();
        els.dataUrl.select();
      }
      return;
    } finally {
      if (loadSeq === state.dataLoadSeq) state.onlineLoading = false;
    }

    var back = state.dataReturnToQoj;
    state.dataReturnToQoj = false;
    closeModal($('#dataOverlay'));
    setPickerBusy(false);
    if (!back && !meta.current && !resume) els.btnPlay.focus();
    await finishAssociation(meta, back);
  }

  // 比赛可以立即播放。推荐晚到时只允许写入发起加载的这一场。
  async function finishAssociation(meta, back) {
    var ds = state.dataset, link = qojContest(), original = link.url;
    var revision = ++state.linkRevision;
    if (meta.match && !meta.manual && !meta.url) {
      els.statusLeft.textContent += ' · 正在匹配 QOJ…';
      await meta.match;
    }
    if (revision !== state.linkRevision || ds !== state.dataset || link !== qojContest() || link.url !== original) return;
    if (!meta.manual && !meta.url && !link.url && !link.manual && (!meta.start || !meta.name) && state.qoj.available) {
      els.statusLeft.textContent = ds.teams.length + ' 队 · ' + ds.runs.length + ' 提交 · 正在匹配 QOJ…';
      var result = await findQoj({ path: meta.path, name: ds.contest.name, en: meta.en || state.boardEnglishTitle || '',
        start: ds.contest.startMs }).catch(function () { return null; });
      if (revision !== state.linkRevision || ds !== state.dataset || link !== qojContest() || link.url !== original) return;
      if (result && result.best) meta.url = qojUrlOf(result.best);
    }
    var pending = applyQojForContest(meta);
    if (back) openQojModal('submit');
    if (meta.current && !back) toast(link.url ? '已保存 QOJ 关联' : '本场未关联 QOJ', 'ok');
    await pending;
  }

  // 唯一提交入口。没有作出选择（恢复训练、目录失败）时保留本场已有绑定。
  async function applyQojForContest(meta) {
    var c = qojContest();
    if (meta.url || meta.manual) {
      if (c.url !== meta.url) {
        c.mapping = {};
        c.problems = [];
        delete c.editorial;
        delete c.editorialErrAt;
      }
      c.url = meta.url;
      c.manual = !!meta.manual;
      saveQoj();
    }
    renderQojContest();
    if (c.url && !Object.keys(c.mapping).length && state.qoj.available && state.qoj.loggedIn)
      await loadQojProblems(c.url);
  }

  async function doLoadFiles(files, opts) {
    opts = opts || {};
    var list = Array.from(files || []);
    if (!list.length) return;
    if (!opts.resume && state.resumeTarget && !state.dataset) opts.resume = true;
    if (state.fileLoading) return;
    if (!opts.resume && !confirmReplaceTraining()) {
      try { $('#fileInput').value = ''; } catch (e) { }
      return;
    }
    if (!opts.resume) state.resumeTarget = null;
    openModal('#dataOverlay');
    setDataTab('local');
    var fileSeq = ++state.dataLoadSeq;
    state.fileLoading = true;
    var box = $('#fileList');
    box.innerHTML = list.map(function (f) {
      return '<div class="file-item"><span class="fi-kind">JSON</span><span class="fi-name">' + esc(f.name) + '</span>' +
        '<span style="color:var(--text-mute)">' + Math.round(f.size / 1024) + ' KB</span></div>';
    }).join('');
    setLoadStatus('读取文件 …', 'loading');
    try {
      var payload = await Data.loadFiles(list);
      if (fileSeq !== state.dataLoadSeq) return;
      await applyPayload(payload, fileSeq);
      if (fileSeq !== state.dataLoadSeq) return;
      state.dataReturnToQoj = false;
      try { $('#fileInput').value = ''; } catch (eClear) { }
      closeModal($('#dataOverlay'));
      await finishAssociation({ path: '' }, false);
    } catch (e) {
      if (fileSeq !== state.dataLoadSeq) return;
      setLoadStatus(e.message || String(e), 'error');
    } finally {
      if (fileSeq === state.dataLoadSeq) {
        state.fileLoading = false;
        try { $('#fileInput').value = ''; } catch (e2) { }
      }
    }
  }

  /* ---------------- 训练恢复入口 ---------------- */
  function renderResumePrompt() {
    var card = $('#resumeCard'), intro = $('#introCard');
    if (!card || !intro) return;
    var t = !state.dataset ? readTraining() : null;
    if (!t) { card.hidden = true; intro.hidden = false; return; }
    card.hidden = false;
    intro.hidden = true;
    var title = $('#resumeTitle'), detail = $('#resumeDetail'), hint = $('#resumeHint');
    if (title) title.textContent = t.contestLabel || '上次训练';
    if (detail) detail.textContent = '上次停在 ' + VP.fmtClock(t.elapsedMs) + ' · ' +
      (t.mode === '3h' ? '3 小时（压缩）' : '完整时长（原速）') + '。继续后从保存位置开始，不会自动播放。';
    if (hint) hint.textContent = t.source && t.source.kind === 'local'
      ? '本地比赛需要重新选择上次的 config.json / team.json / run.json，内容一致才会恢复。'
      : (t.source && t.source.kind === 'online' ? '会重新加载上次的榜单并核对比赛身份。' : '');
  }

  async function continueTraining() {
    if (state.resumeLoading) return;
    var t = state.resumeTarget || readTraining();
    if (!t) return;
    state.resumeLoading = true;
    var btn = $('#resumeContinue');
    if (btn) { btn.disabled = true; btn.textContent = '正在加载…'; }
    try {
      state.resumeTarget = t;
      var source = t.source || {};
      if (source.kind === 'online' && source.input) {
        els.dataUrl.value = source.input;
        await doLoadOnline({ resume: true });
        return;
      }
      if (source.kind === 'local') {
        openDataModal('local');
        setLoadStatus('请重新选择上次比赛的三份 JSON 文件；比赛内容一致才会恢复进度。', '');
        var input = $('#fileInput');
        if (input) input.click();
        return;
      }
      if (source.kind === 'demo' && source.input) {
        try {
          var payload = await Data.loadDemo(source.input, function () { });
          await applyPayload(payload);
          renderBoard(true); updateClock();
        } catch (e) { toast('恢复示例训练失败：' + e.message, 'err'); }
        return;
      }
      state.resumeTarget = null;
      toast('这次训练缺少可重新定位的数据来源，无法自动继续；已保存记录不受影响。', 'err');
    } finally {
      state.resumeLoading = false;
      if (btn) { btn.disabled = false; btn.textContent = '继续'; }
    }
  }

  /* ---------------- 初始化 ---------------- */
  function cacheEls() {
    els.btnPlay = $('#btnPlay');
    els.clockMain = $('#clockMain');
    els.clockSub = $('#clockSub');
    els.timeline = $('#timeline');
    els.timelineFill = $('#timelineFill');
    els.timelineKnob = $('#timelineKnob');
    els.freezeZone = $('#freezeZone');
    els.freezeBadge = $('#freezeBadge');
    els.tickLabels = $('#tickLabels');
    els.board = $('#board');
    els.head = $('#boardHead');
    els.tbody = $('#boardBody');
    els.emptyState = $('#emptyState');
    els.contestName = $('#contestName');
    els.contestMeta = $('#contestMeta');
    els.legendMode = $('#legendMode');
    els.statusLeft = $('#statusLeft');
    els.statusRight = $('#statusRight');
    els.drawer = $('#drawer');
    els.drawerTitle = $('#drawerTitle');
    els.drawerBody = $('#drawerBody');
    els.dataUrl = $('#dataUrl');
    els.search = $('#search');
    els.myBar = $('#myBar');
    els.myBarJump = $('#myBarJump');
    els.myBarTeam = $('#myBarTeam');
    els.myBarRank = $('#myBarRank');
    els.myBarSolved = $('#myBarSolved');
    els.myBarPenalty = $('#myBarPenalty');
    els.myBarQoj = $('#myBarQoj');
    els.myBarTodo = $('#myBarTodo');
    els.recap = $('#recap');
    els.recapRange = $('#recapRange');
    els.recapToggle = $('#recapToggle');
    els.recapBody = $('#recapBody');
    els.noticeRail = $('#noticeRail');
    els.drawerNotice = $('#drawerNotice');
  }

  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  function renderMyBar() {
    if (!els.myBar) return;
    if (!state.dataset || !state.view || !state.standings || state.standingsView !== state.view) {
      els.myBar.hidden = true;
      myBarSig = '';
      return;
    }
    var row = null;
    if (state.myTeamId && state.standings.rows) {
      for (var i = 0; i < state.standings.rows.length; i++) {
        if (state.standings.rows[i].team.id === state.myTeamId) { row = state.standings.rows[i]; break; }
      }
    }
    var jobs = [];
    if (state.key && Array.isArray(qojJobs)) {
      for (var j = 0; j < qojJobs.length; j++) {
        if (qojJobs[j] && qojJobs[j].contestKey === state.key) jobs.push(qojJobs[j]);
      }
    }
    var data = VPTrainingBar.derive({
      hasTeam: !!state.myTeam, teamName: state.myTeam ? state.myTeam.name : '',
      myRow: row, jobs: jobs
    });
    var hasTeam = !!state.myTeam;
    var qojLinked = !!(state.dataset && qojContest().url);
    var todoRecord = data.todo.kind === 'record';
    var sig = [data.teamName, data.rank, data.solved, data.penalty, data.todo.kind, data.todo.count,
      hasTeam ? 1 : 0, qojLinked ? 1 : 0].join('|');
    if (sig === myBarSig && !els.myBar.hidden) return;
    myBarSig = sig;
    var dash = function (v) { return v == null ? '—' : String(v); };
    els.myBar.hidden = false;
    els.myBar.classList.toggle('no-team', !hasTeam);
    els.myBarTeam.textContent = data.teamName;
    els.myBarRank.textContent = dash(data.rank);
    els.myBarSolved.textContent = dash(data.solved);
    els.myBarPenalty.textContent = dash(data.penalty);
    els.myBarQoj.hidden = false;
    els.myBarQoj.textContent = !hasTeam || qojLinked ? '提交到 QOJ' : '关联 QOJ';
    els.myBarQoj.title = !hasTeam ? '先创建你的训练队伍，再提交到 QOJ' : (qojLinked ? '提交当前题目到 QOJ' : '先关联这场比赛的 QOJ 比赛');
    // 记录提交只保留在“我的队伍”抽屉里。训练条只显示需要立即处理的任务，
    // 避免和 QOJ 提交入口形成两个相同语义的按钮。
    els.myBarTodo.hidden = todoRecord || !hasTeam;
    if (todoRecord || !hasTeam) {
      els.myBarTodo.textContent = '';
      els.myBarTodo.dataset.kind = '';
    } else {
      els.myBarTodo.textContent = data.todo.label;
      els.myBarTodo.dataset.kind = data.todo.kind;
    }
    var aria = hasTeam
      ? '我的队伍：' + data.teamName + '；名次 ' + dash(data.rank) + '；过题 ' + dash(data.solved) +
        '；罚时 ' + dash(data.penalty) + '；提交到 QOJ；' + (todoRecord ? '无待处理任务' : data.todo.label) + '；跳到我的行'
      : '我的训练条：未设置我的队伍；设置我的队伍';
    els.myBarJump.setAttribute('aria-label', aria);
  }

  function scrollToPendingJobs() {
    var section = $('#pendingJobsSection');
    if (section && typeof section.scrollIntoView === 'function') {
      try { section.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); }
      catch (e) { /* ignore unsupported options */ }
    } else {
      var body = $('#drawerBody');
      if (body) body.scrollTop = 0;
    }
  }

  function runMyBarAction(kind) {
    kind = kind || 'record';
    if (kind === 'setup') { openMyTeam(); return; }
    if (kind === 'qoj') {
      if (!state.myTeam) openTeamSetupForQoj();
      else if (!qojContest().url) openDataModal('online', { returnToQoj: true });
      else openQojModal('submit');
      return;
    }
    if (kind === 'record') {
      if (!state.myTeam) openMyTeam();
      else openRecordModal();
      return;
    }
    if (kind === 'review' || kind === 'submitting' || kind === 'retry' || kind === 'judging') {
      openMyTeam();
      scrollToPendingJobs();
    }
  }

  function jumpToMyRow() {
    if (!state.myTeam) { openMyTeam(); return; }
    if (!state.view) return;
    if (state.search) {
      state.search = '';
      if (els.search) els.search.value = '';
      renderBoard(false);
    }
    var index = state.visibleRows.findIndex(function (row) { return row.team.id === state.myTeamId; });
    if (index < 0) { openMyTeam(); return; }
    var wrap = $('#boardWrap');
    var headerHeight = els.head ? els.head.getBoundingClientRect().height : 0;
    var targetTop = Math.max(0, headerHeight + index * 44 - wrap.clientHeight / 2);
    wrap.scrollTop = targetTop;
    renderBoard(true);
    var rec = state.rowCache.get(state.myTeamId);
    if (!rec || !rec.tr) return;
    try { rec.tr.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); }
    catch (e) { /* ignore */ }
    state.jumpTeamId = state.myTeamId;
    rec.tr.classList.add('jump-target');
    if (jumpHighlightTimer) clearTimeout(jumpHighlightTimer);
    jumpHighlightTimer = setTimeout(function () {
      state.jumpTeamId = null;
      try { rec.tr.classList.remove('jump-target'); } catch (e) { /* row may be gone */ }
      jumpHighlightTimer = null;
    }, 1200);
  }

  function recapHtml(value, mode) {
    if (!value || value.empty) return '<div class="recap-empty">本场还没有提交数据</div>';
    var h = '<div class="recap-kpis">' +
      '<div class="recap-kpi"><span>总过题</span><b>' + value.totalSolved + '</b><em>题</em></div>' +
      '<div class="recap-kpi"><span>总罚时</span><b>' + value.totalPenalty + '</b><em>分钟</em></div>' +
      '<div class="recap-kpi"><span>过题用时</span><b>' + value.acMinutes + '</b><em>分钟</em></div>' +
      '<div class="recap-kpi"><span>失败罚时</span><b>' + value.failedPenalty + '</b><em>分钟</em></div>' +
      '</div>';
    h += '<div class="recap-minor">' +
      '<span>AC 格失败 <b>' + value.acFailedCount + '</b> 次</span>' +
      '<span>未过题格另有 <b>' + (value.failedCount - value.acFailedCount) + '</b> 次失败（不计罚时）</span>' +
      '<span>CE <b>' + value.ceCount + '</b> 次</span>' +
      '</div>';
    var denom = value.totalPenalty > 0 ? value.totalPenalty : 1;
    var acPct = Math.max(0, Math.min(100, value.acMinutes / denom * 100));
    var failPct = Math.max(0, Math.min(100, value.failedPenalty / denom * 100));
    if (acPct + failPct > 100) { var sum = acPct + failPct; acPct = acPct / sum * 100; failPct = 100 - acPct; }
    var barLabel = '罚时构成：过题用时 ' + value.acMinutes + ' 分钟，计入罚时的失败罚时 ' + value.failedPenalty + ' 分钟';
    h += '<div class="recap-compose-bar" role="img" aria-label="' + barLabel + '">' +
      '<span class="recap-compose-seg ac" style="width:' + acPct.toFixed(2) + '%"></span>' +
      '<span class="recap-compose-seg fail" style="width:' + failPct.toFixed(2) + '%"></span>' +
      '</div>';
    h += '<div class="recap-compose">过题用时 <b>' + value.acMinutes + '</b> 分钟 + 计入罚时的失败罚时 <b>' +
      value.failedPenalty + '</b> 分钟 = 总罚时 <b>' + value.totalPenalty + '</b> 分钟。</div>';
    h += '<table class="recap-table"><thead><tr><th>题</th><th>首次 AC</th><th>该题失败</th><th>CE</th><th>过题队数</th></tr></thead><tbody>';
    value.problems.forEach(function (p) {
      h += '<tr><td>' + esc(p.label) + '</td><td>' + (p.firstAcAtMs == null ? '—' : esc(VP.fmtClock(p.firstAcAtMs))) +
        '</td><td>' + p.failedCount + '</td><td>' + p.ceCount + '</td><td>' + p.solvedTeams + '</td></tr>';
    });
    h += '</tbody></table>';
    if (value.slowestFirstAc) {
      h += '<div class="recap-note">最慢的首次 AC：' + esc(value.slowestFirstAc.label) + ' 题 @ ' + esc(VP.fmtClock(value.slowestFirstAc.atMs)) + '</div>';
    } else {
      h += '<div class="recap-note">本场还没有首次 AC。</div>';
    }
    if (mode === '3h') {
      var delta = value.threeHourDelta;
      h += '<div class="recap-reference">3 小时折算参考：<b>' + value.threeHourPenalty + '</b> 分钟（与当前总罚时差 <b>' +
        (delta > 0 ? '+' : '') + delta + '</b>）；仅参考，不参与排名。</div>';
    }
    if (!value.my) {
      h += '<div class="recap-my">未设置我的队伍，暂无我的名次变化。</div>';
    } else if (!value.my.hasRecords) {
      h += '<div class="recap-my">还没有我的记录。</div>';
    } else if (!value.my.rankTrack.length) {
      h += '<div class="recap-my">没有可比较的过题记录。</div>';
    } else {
      var steps = value.my.rankTrack.map(function (x) { return '第 ' + x.rank + ' 名 @ ' + VP.fmtClock(x.atMs); }).join(' → ');
      h += '<div class="recap-my">我的名次：' + esc(steps) + '；当前终局：<b>' +
        (value.my.rank == null ? '—' : '第 ' + value.my.rank + ' 名') + '</b></div>';
    }
    return h;
  }

  function toggleRecap() {
    state.recapOpen = !state.recapOpen;
    renderRecap();
  }

  function renderRecap() {
    if (!els.recap) return;
    if (!state.finished || !state.standings || !state.view) {
      els.recap.hidden = true;
      if (recapCache.standings || recapCache.view || recapCache.value) {
        recapCache = { standings: null, view: null, myTeamId: null, onlyOfficial: null, value: undefined };
      }
      recapRenderedValue = null;
      return;
    }
    var value;
    if (recapCache.standings === state.standings && recapCache.view === state.view &&
        recapCache.myTeamId === state.myTeamId && recapCache.onlyOfficial === state.officialOnly && recapCache.value) {
      value = recapCache.value;
    } else {
      value = VPRecap.build({
        finished: true, standings: state.standings, view: state.view, elapsedMs: state.elapsed,
        myTeamId: state.myTeamId, myHasRecords: state.myRuns.length > 0, onlyOfficial: state.officialOnly
      });
      recapCache = { standings: state.standings, view: state.view, myTeamId: state.myTeamId, onlyOfficial: state.officialOnly, value: value || undefined };
    }
    if (!value) {
      els.recap.hidden = true;
      els.recapBody.innerHTML = '';
      if (els.recapRange) els.recapRange.textContent = '';
      recapRenderedValue = null;
      return;
    }
    els.recap.hidden = false;
    var open = !!state.recapOpen;
    els.recapBody.hidden = !open;
    els.recapToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.recapToggle.textContent = open ? '收起' : '展开';
    if (els.recapRange) els.recapRange.textContent = value.range === 'official' ? '只看正式队伍' : '全部队伍';
    if (recapRenderedValue !== value) {
      els.recapBody.innerHTML = recapHtml(value, state.mode);
      recapRenderedValue = value;
    }
  }

  function bindEvents() {
    els.btnPlay.addEventListener('click', function () { setPlaying(!state.playing); });
    $('#btnEditorial').addEventListener('click', openEditorial);
    $$('#modeSeg button').forEach(function (b) {
      b.addEventListener('click', function () { setMode(b.dataset.mode); });
    });

    $('#btnData').addEventListener('click', function () { openDataModal(); });
    $('#emptyLoad').addEventListener('click', function () { openDataModal(); });
    $('#emptyFiles').addEventListener('click', function () { $('#fileInput').click(); });
    $('#btnHelp').addEventListener('click', function () { openModal('#helpOverlay'); renderTimeCurve(null); });
    $('#btnMyTeam').addEventListener('click', openMyTeam);
    $('#drawerClose').addEventListener('click', closeDrawer);
    $('#myBarJump').addEventListener('click', jumpToMyRow);
    $('#myBarQoj').addEventListener('click', function () { runMyBarAction('qoj'); });
    $('#myBarTodo').addEventListener('click', function () {
      runMyBarAction(this.dataset.kind || 'record');
    });
    $('#btnTeamCreateOnly').addEventListener('click', function () { createMyTeam(false); });
    $('#btnTeamCreateContinue').addEventListener('click', function () { createMyTeam(true); });
    $('#recapToggle').addEventListener('click', toggleRecap);
    $('#resumeContinue').addEventListener('click', continueTraining);
    $('#resumeDiscard').addEventListener('click', function () {
      if (!confirm('放弃这次未完成的训练进度？已保存的个人提交记录不会删除。')) return;
      state.resumeTarget = null;
      clearTraining();
      renderResumePrompt();
      toast('已清除未完成进度', 'ok');
    });

    $('#search').addEventListener('input', function () {
      state.search = this.value;
      $('#boardWrap').scrollTop = 0;
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(function () { renderBoard(false); }, 80);
    });
    $('#officialOnly').addEventListener('change', function () {
      state.officialOnly = this.checked;
      renderBoard(true);
      savePrefs();
    });
    $('#showMedals').addEventListener('change', function () {
      state.showMedals = this.checked;
      renderBoard(true);
      savePrefs();
    });

    var boardWrap = $('#boardWrap');
    boardWrap.addEventListener('scroll', function () {
      if (state.scrollRenderRaf) return;
      state.scrollRenderRaf = requestAnimationFrame(function () {
        state.scrollRenderRaf = 0;
        renderBoard(true);
      });
    }, { passive: true });

    // 时间轴拖动
    var tl = els.timeline;
    function fracFromEvent(e) {
      var rect = tl.getBoundingClientRect();
      return clamp((e.clientX - rect.left) / rect.width, 0, 1);
    }
    tl.addEventListener('pointerdown', function (e) {
      if (!state.view) return;
      state.dragging = true;
      tl.setPointerCapture(e.pointerId);
      state.dragPreviewMs = fracFromEvent(e) * state.view.virtualDuration;
      // 点击的第一帧立即反映目标时刻，完整榜单计算交给 Worker。
      seekTo(state.dragPreviewMs, { preview: true });
    });
    tl.addEventListener('pointermove', function (e) {
      if (!state.dragging) return;
      scheduleDragPreview(fracFromEvent(e) * state.view.virtualDuration);
    });
    function endDrag() {
      if (!state.dragging) return;
      state.dragging = false;
      if (state.dragPreviewRaf) {
        cancelAnimationFrame(state.dragPreviewRaf);
        state.dragPreviewRaf = 0;
      }
      if (state.dragPreviewMs != null) seekTo(state.dragPreviewMs);
      state.dragPreviewMs = null;
      flushPrefs();
    }
    tl.addEventListener('pointerup', endDrag);
    tl.addEventListener('pointercancel', endDrag);

    // 榜单点击
    els.tbody.addEventListener('click', function (e) {
      var tr = e.target.closest('tr');
      if (!tr || !tr.dataset.id) return;
      openTeam(tr.dataset.id);
    });

    // 数据源弹窗
    $('#btnLoadOnline').addEventListener('click', function () { doLoadOnline(); });
    bindQojPicker();
    bindBoardPicker();
    $('#fileInput').addEventListener('change', function (e) { doLoadFiles(e.target.files); });
    $('#dropzone').addEventListener('click', function () { $('#fileInput').click(); });
    $('#dropzone').addEventListener('dragover', function (e) { e.preventDefault(); this.classList.add('dragover'); });
    $('#dropzone').addEventListener('dragleave', function () { this.classList.remove('dragover'); });
    $('#dropzone').addEventListener('drop', function (e) {
      e.preventDefault();
      this.classList.remove('dragover');
      doLoadFiles(e.dataTransfer.files);
    });
    $$('#dataTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        setDataTab(b.dataset.tab);
        if (b.dataset.tab === 'online') { loadBoardPicker(els.dataUrl.value.trim()); els.dataUrl.focus(); }
      });
    });

    // 记录提交
    $('#btnRecordSave').addEventListener('click', saveRecord);
    $('#recordNow').addEventListener('click', function () {
      $('#recordTime').value = String(Math.floor(state.elapsed / 60000));
    });

    // QOJ
    bindQoj();

    // 全局拖拽
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      if (e.target.closest('#dropzone')) return;
      e.preventDefault();
      doLoadFiles(e.dataTransfer.files);
    });

    // 快捷键
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || tag === 'a') return;
      if ($$('.overlay').some(function (o) { return !o.hidden; })) return;
      if (e.code === 'Space') { e.preventDefault(); setPlaying(!state.playing); }
      else if (e.key === 'Home') { e.preventDefault(); seekTo(0); }
      else if (e.key === 'End') { e.preventDefault(); seekTo(state.view ? state.view.virtualDuration : 0); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(state.elapsed - (e.shiftKey ? 300000 : 60000)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(state.elapsed + (e.shiftKey ? 300000 : 60000)); }
      else if (e.key === '/') { e.preventDefault(); els.search.focus(); }
    });

    // 尺寸变化时重绘表头吸附
    window.addEventListener('resize', function () { /* sticky 自动处理 */ });
  }

  function initTicks() {
    els.tickLabels.innerHTML = '<span>0:00</span><span></span><span></span>';
  }

  function updateTicks() {
    if (!state.view) return;
    var V = state.view.virtualDuration;
    var marks = [0, V / 2, V];
    els.tickLabels.innerHTML = marks.map(function (m) { return '<span>' + VP.fmtClock(m).slice(0, 5) + '</span>'; }).join('');
  }

  function init() {
    cacheEls();
    window.addEventListener('pagehide', flushPrefs);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) flushPrefs();
      else scheduleQojJobs(0);
    });
    var prefs = loadPrefs();

    var qs = null;
    try { qs = new URLSearchParams(location.search); } catch (e) { qs = null; }
    var demoPath = qs && qs.get('demo');
    if (qs) {
      if (qs.get('mode') === '3h' || qs.get('mode') === 'full') state.mode = qs.get('mode');
      if (qs.has('official')) state.officialOnly = qs.get('official') !== '0';
      if (qs.get('host') === '1') document.body.classList.add('hosted');
    }

    state.myTeamId = null;
    $('#officialOnly').checked = state.officialOnly;
    $('#showMedals').checked = state.showMedals;
    $$('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === state.mode); });

    bindModalDismiss();
    bindEvents();
    initTicks();
    updatePlayButton();
    updateClock();

    // 检查本地启动器
    Data.checkServer().then(function (info) {
      state.qoj.available = !!info.available;
      var verEl = document.getElementById('appVersion');
      if (verEl) {
        verEl.textContent = '版本 ' + (info.version || '—') + (info.build ? ' · 本地服务 ' + info.build : '');
      }
      if (!state.dataset) $('#statusRight').textContent = '';
      if (info.available) {
        setTimeout(reportWindowSize, 1500);
        // 有些情况下（窗口被遮挡/由外部 Win32 移动）resize 事件会被合并或延迟，定时兜底
        setInterval(reportWindowSize, 2500);
        refreshQojStatus().then(function () { scheduleQojJobs(0); });
        window.addEventListener('resize', function () {
          clearTimeout(reportWindowSize._t);
          reportWindowSize._t = setTimeout(reportWindowSize, 700);
        });
      }
    });

    if (prefs.contestPath) {
      els.dataUrl.value = prefs.contestPath;
    }

    loadQoj();
    loadQojJobs();
    renderResumePrompt();

    if (demoPath && readTraining() && qs.get('reset') !== '1') {
      /* 显式演示链接也不能静默覆盖未完成训练；加 reset=1 才允许清掉后加载。 */
      demoPath = null;
      renderResumePrompt();
    } else if (demoPath && qs.get('reset') === '1') {
      clearTraining();
    }
    if (demoPath) {
      Data.loadDemo(demoPath, function (s) { $('#statusLeft').textContent = s; })
        .then(async function (payload) {
          await applyPayload(payload);
          if (qs.has('t')) seekTo(Number(qs.get('t')) * 1000);
          if (qs.get('play') === '1') { state.playing = true; updatePlayButton(); }
          renderBoard(true);
          updateClock();
          var myId = qs.get('my');
          if (myId) {
            var picked = state.dataset.teams.find(function (t) { return t.id === myId; });
            if (picked) {
              /* 调试/截图参数也只能选择只读参照，不能把真实队设为训练者。 */
              state.referenceTeamId = picked.id;
              renderBoard(true);
            }
          }
          var panel = qs.get('panel');
          if (panel === 'my') openMyTeam();
          else if (panel === 'data') openDataModal();
          else if (panel === 'help') openModal('#helpOverlay');
          else if (panel === 'qoj') openQojModal();
          else if (panel === 'record') openRecordModal();
          else if (panel === 'team' && qs.get('team')) openTeam(qs.get('team'));
        })
        .catch(function (e) {
          console.error('示例数据加载失败', e);
          $('#statusLeft').textContent = '示例数据加载失败：' + e.message;
        });
    }

    requestAnimationFrame(tick);

  }

  document.addEventListener('DOMContentLoaded', init);

  /* ============================================================
     QOJ：关联比赛、题号映射、提交与轮询
     ============================================================ */
  var qojJobTimer = null;
  var qojJobBusy = false;
  var qojJobs = [];
  var qojJobSeq = 0;
  var QOJ_PENDING_KEY = VPRecords.KEYS.pending;
  var qojLogLines = [];
  var QOJ_STORE = 'xcpciovp.qoj.v2';

  function qojLog(line) {
    var pre = $('#qojLog');
    if (!pre) return;
    var t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    qojLogLines.push('[' + t + '] ' + line);
    if (qojLogLines.length > 200) qojLogLines.splice(0, qojLogLines.length - 200);
    pre.textContent = qojLogLines.join('\n') + '\n';
    pre.scrollTop = pre.scrollHeight;
  }

  function loadQojJobs() {
    try {
      var raw = JSON.parse(localStorage.getItem(QOJ_PENDING_KEY) || '{}');
      if (!raw || raw.schema !== 2 || !Array.isArray(raw.jobs)) { qojJobs = []; renderMyBar(); return; }
      qojJobs = raw.jobs.filter(function (j) {
        return j && j.jobId && (j.state === 'prepared' || j.state === 'submit_error' || j.state === 'polling' ||
          j.state === 'retry_wait' || j.state === 'needs_review');
      }).map(function (j) {
        if (j.state === 'prepared') {
          j.state = 'needs_review';
          j.lastError = '上次提交没有拿到编号，请到 QOJ 核对是否已交上';
        }
        return j;
      });
    } catch (e) { qojJobs = []; }
    renderMyBar();
  }

  function saveQojJobs() {
    try {
      localStorage.setItem(QOJ_PENDING_KEY, JSON.stringify({ schema: 2, jobs: qojJobs }));
    } catch (e) { reportStorageError(e); }
    renderMyBar();
  }

  function qojJobStateText(job) {
    if (job.state === 'polling') return '评测中';
    if (job.state === 'retry_wait') return '暂时查不到，等待重试';
    if (job.state === 'prepared') return '提交结果待核对';
    if (job.state === 'submit_error') return '提交失败/结果未知，请到 QOJ 核对';
    if (job.state === 'needs_review') return '需要人工核对' + (job.lastError ? '：' + job.lastError : '');
    return job.state;
  }

  function renderPendingJobsHtml() {
    if (!qojJobs.length) return '';
    var html = '<div class="dt-section" id="pendingJobsSection"><h4>QOJ 待查 · ' + qojJobs.length + '</h4><div class="mt-list">';
    qojJobs.forEach(function (job) {
      var canRetry = job.submissionId && (job.state === 'needs_review' || job.state === 'retry_wait');
      html += '<div class="mt-item pending-job-item"><span class="mi-t">' + esc(VP.fmtClock(job.submitElapsedMs)) + '</span>' +
        '<span class="mi-p">' + esc(job.problemLabel || '?') + '</span>' +
        '<span class="mi-s" style="flex:1;text-align:right">' + esc(qojJobStateText(job)) + '</span>' +
        (canRetry ? '<button class="btn tiny ghost" data-retryjob="' + esc(job.jobId) + '">重试查询</button>' : '') +
        '<button class="icon-btn" data-dismissjob="' + esc(job.jobId) + '" title="放弃本地跟踪" aria-label="放弃跟踪这份提交">✕</button></div>';
    });
    return html + '</div></div>';
  }

  function scheduleQojJobs(delay) {
    if (qojJobTimer) { clearTimeout(qojJobTimer); qojJobTimer = null; }
    if (qojJobBusy) return;
    var runnable = qojJobs.filter(function (j) {
      return j.submissionId && (j.state === 'polling' || j.state === 'retry_wait');
    });
    if (!runnable.length) return;
    var due = Math.min.apply(null, runnable.map(function (j) { return Number(j.nextDueAt) || 0; }));
    var wait = Math.max(0, due - Date.now());
    if (delay === 0) wait = 0;
    qojJobTimer = setTimeout(runQojJobTurn, wait);
  }

  function commitQojJob(job, st, verdict) {
    if (state.recordsCorrupt) { job.state = 'needs_review'; job.lastError = '个人记录文件需先修复，结果尚未入榜'; saveQojJobs(); return; }
    var sid = String(job.submissionId);
    var record = {
      id: 'qj_' + sid, teamId: VP.ME_ID, p: job.p, t: job.submitElapsedMs, realTs: job.submitElapsedMs,
      st: st, raw: verdict || st, manual: true, origin: 'qoj', submissionId: sid,
      note: 'QOJ #' + sid, createdAt: Date.now()
    };
    var parsed = readRecordsStoreStrict();
    if (!parsed.ok) { state.recordsCorrupt = true; reportRecordsCorrupt(); job.state = 'needs_review'; job.lastError = '个人记录文件需先修复，结果尚未入榜'; saveQojJobs(); return; }
    var all = parsed.value;
    var rec = all.byContest[job.contestKey];
    if (rec && rec.runs != null && !Array.isArray(rec.runs)) {
      state.recordsCorrupt = true; reportRecordsCorrupt();
      job.state = 'needs_review'; job.lastError = '个人记录文件需先修复，结果尚未入榜'; saveQojJobs(); return;
    }
    if (rec && (!rec.team || rec.team.id !== VP.ME_ID || rec.team.custom !== true)) {
      state.recordsCorrupt = true; reportRecordsCorrupt();
      job.state = 'needs_review'; job.lastError = '个人记录归属异常，结果尚未入榜'; saveQojJobs(); return;
    }
    if (!rec) rec = all.byContest[job.contestKey] = {
      team: { id: '__me__', name: job.teamName || '我', org: job.teamOrg || '本机', official: true, unofficial: false, custom: true, members: [], coaches: [] },
      runs: [], updatedAt: Date.now()
    };
    if (!Array.isArray(rec.runs)) rec.runs = [];
    if (!VPRecords.hasSubmission(rec.runs, sid)) {
      rec.runs.push(record);
      rec.runs.sort(function (a, b) { return a.t - b.t; });
      rec.updatedAt = Date.now();
      try { localStorage.setItem(VPRecords.KEYS.records, JSON.stringify(all)); }
      catch (e) {
        reportStorageError(e);
        job.state = 'needs_review';
        job.lastError = '个人记录写入失败，评测结果尚未入榜，请释放空间后重试';
        saveQojJobs();
        return;
      }
    }
    if (state.key === job.contestKey) {
      state.myRuns = rec.runs.slice();
      if (rec.team) state.myTeam = rec.team;
      state.myTeamId = state.myTeam ? state.myTeam.id : VP.ME_ID;
      rebuildView(); saveMy(); renderBoard(true); updateStatus();
    }
    qojJobs = qojJobs.filter(function (j) { return j.jobId !== job.jobId; });
    saveQojJobs();
    qojLog('评测完成 #' + sid + ' ' + (verdict || st) + '，入榜 ' + VP.fmtClock(job.submitElapsedMs));
    if (state.drawerKind === 'my') renderMyTeamDrawer();
    var when = VP.fmtClock(job.submitElapsedMs);
    toast('QOJ #' + sid + ' ' + (verdict || st) + (st === 'CE' ? '（不计罚时）' : '') +
      '，已按 ' + when + ' 记入 ' + (job.problemLabel || '?') + ' 题', st === 'AC' ? 'ok' : 'err');
    var stateEl = $('#qojState');
    if (stateEl) { stateEl.textContent = '评测完成：' + (verdict || st) + '（已记入 ' + when + '）'; stateEl.className = 'qoj-state ' + (st === 'AC' ? 'ok' : 'err'); }
  }

  async function runQojJobTurn() {
    qojJobTimer = null;
    if (qojJobBusy) return;
    var now = Date.now();
    var job = qojJobs.filter(function (j) {
      return j.submissionId && (j.state === 'polling' || j.state === 'retry_wait');
    }).sort(function (a, b) { return (a.nextDueAt || 0) - (b.nextDueAt || 0); })[0];
    if (!job) return;
    if ((job.nextDueAt || 0) > now) { scheduleQojJobs(); return; }
    qojJobBusy = true;
    try {
      if (!state.qoj.loggedIn) {
        var ok = await ensureQojSession(false);
        if (qojJobs.indexOf(job) < 0) return;
        if (!ok) {
          job.state = 'needs_review';
          job.lastError = '需要重新登录或验证 QOJ 登录态';
          saveQojJobs();
          return;
        }
      }
      qojLog('轮询 #' + job.submissionId + '：' + (job.problemLabel || '?') + ' …');
      var s = await QOJ.submission(job.submissionId);
      if (qojJobs.indexOf(job) < 0) return;
      job.attempts = (job.attempts || 0) + 1;
      job.lastError = '';
      if (s.final || s.finished) {
        var verdict = s.verdict || s.status || '';
        var st = VPRecords.classifyQojVerdict(verdict);
        if (st) { commitQojJob(job, st, verdict); return; }
        job.state = 'needs_review';
        job.lastError = '结果无法识别：' + String(verdict || '空').slice(0, 50);
      } else {
        job.state = 'polling';
        if (Date.now() - job.submittedAt > 15 * 60 * 1000) {
          job.state = 'needs_review';
          job.lastError = '评测长时间没有终态';
        } else {
          job.nextDueAt = Date.now() + VPRecords.retryDelay(Math.max(1, job.attempts));
        }
      }
    } catch (e) {
      if (qojJobs.indexOf(job) < 0) return;
      job.attempts = (job.attempts || 0) + 1;
      job.lastError = String(e && e.message || e).slice(0, 160);
      qojLog('轮询失败 #' + job.submissionId + '：' + job.lastError);
      if (Date.now() - job.submittedAt > 15 * 60 * 1000) {
        job.state = 'needs_review';
      } else {
        job.state = 'retry_wait';
        job.nextDueAt = Date.now() + VPRecords.retryDelay(Math.max(1, job.attempts));
      }
    } finally {
      qojJobBusy = false;
      saveQojJobs();
      if (state.drawerKind === 'my' && !els.drawer.hidden) renderMyTeamDrawer();
      scheduleQojJobs();
    }
  }

  function qojContest() {
    var k = state.qojKey || state.key;
    if (!k) return { url: '', problems: [], mapping: {} };
    if (!state.qoj.byContest) state.qoj.byContest = {};
    if (!state.qoj.byContest[k]) state.qoj.byContest[k] = {};
    var c = state.qoj.byContest[k];
    if (!c.mapping) c.mapping = {};
    if (!c.problems) c.problems = [];
    return c;
  }

  function saveQoj() {
    try {
      var byContest = {};
      var src = state.qoj.byContest || {};
      Object.keys(src).forEach(function (k) {
        var c = src[k] || {};
        byContest[k] = {};
        Object.keys(c).forEach(function (f) {
          /* editorialLoading 只是内存里的请求状态；写进去后刷新页面会永远停在“查找题解…”。 */
          if (f !== 'editorialLoading') byContest[k][f] = c[f];
        });
      });
      localStorage.setItem(QOJ_STORE, JSON.stringify({ byContest: byContest }));
    } catch (e) { reportStorageError(e); }
  }

  /* ---------------- 题解 ---------------- */

  var editorialShown = null;
  var editorialRequests = new WeakMap();
  /* v2：只认中文那版会把“只有英文附件”的比赛缓存成 {none:true}；旧缓存见到就重查一次。 */
  var EDITORIAL_CACHE_V = 2;

  function editorialCached(c) {
    return !!(c && c.editorial && c.editorial.v === EDITORIAL_CACHE_V);
  }

  function editorialErrorText(msg) {
    msg = String(msg || '');
    if (/请先登录|请登录|login/i.test(msg)) {
      return '暂时无法读取题解：QOJ 登录已过期，请到「提交到 QOJ」的「账号与映射」重新登录';
    }
    return '暂时无法读取题解：' + (msg || '请稍后重试');
  }

  /* 勾过「记住密码」才有 pass。题解查找发现登录过期时，先用它自动重登一次，登不上才提示。 */
  var qojAutoLoginPromise = null;

  function rememberedQojLogin() {
    var cred = loadQojLogin();
    return cred.user && cred.pass ? cred : null;
  }

  function isQojLoginError(msg) {
    return /请先登录|请登录|login/i.test(String(msg || ''));
  }

  function autoQojLogin() {
    var cred = rememberedQojLogin();
    if (!cred) return Promise.resolve(false);
    if (qojAutoLoginPromise) return qojAutoLoginPromise;
    qojAutoLoginPromise = (async function () {
      try {
        qojLog('登录已过期，用记住的账号 ' + cred.user + ' 自动重新登录…');
        var r = await QOJ.login(cred.user, cred.pass);
        state.qoj.loggedIn = true;
        state.qoj.user = (r && r.user) || cred.user;
        state.qoj.hasSession = true;
        state.qoj.verificationFailed = false;
        saveQojLogin(state.qoj.user, cred.pass, cred.remember);
        qojLog('自动重新登录成功');
        renderQojAccount(); renderQojState();
        if (state.drawerKind === 'my') renderMyTeamDrawer();
        return true;
      } catch (e) {
        qojLog('自动重新登录失败：' + String((e && e.message) || e || '未知错误'));
        return false;
      } finally {
        qojAutoLoginPromise = null;
      }
    })();
    return qojAutoLoginPromise;
  }

  function ensureEditorial() {
    if (!state.dataset) return Promise.resolve(null);
    var c = qojContest();
    if (!c || !c.url) return Promise.resolve(null);
    if (editorialCached(c)) return Promise.resolve(c.editorial);
    if (c.editorial) delete c.editorial;
    if (editorialRequests.has(c)) return editorialRequests.get(c);
    if (!QOJ.available) { toast('需要本地服务才能查找题解', 'err'); return Promise.resolve(null); }
    if (c.editorialErrAt && Date.now() - c.editorialErrAt < 60000) return Promise.resolve(null);
    c.editorialLoading = true;
    qojLog('找题解：' + c.url);
    var sourceUrl = c.url;
    var triedAutoLogin = false;
    var lookup = function () {
      return QOJ.editorial(c.url).then(function (r) {
        if (c.url !== sourceUrl) return;
        c.editorial = r.pick ? { url: r.pick.href, text: r.pick.text, v: EDITORIAL_CACHE_V } : { none: true, v: EDITORIAL_CACHE_V };
        delete c.editorialError;
        qojLog(r.pick ? '题解：' + r.pick.text : '这场比赛没有题解附件');
        saveQoj();
      });
    };
    var promise = lookup().catch(function (e) {
      var msg = String((e && e.message) || e || '未知错误');
      /* 要求登录 = QOJ 登录态过期：有记住的账号密码就先自动重登一次再重查，登不上才走下面的提示。 */
      if (triedAutoLogin || c.url !== sourceUrl || !isQojLoginError(msg) || !rememberedQojLogin()) throw e;
      triedAutoLogin = true;
      qojLog('取题解失败（' + msg + '），尝试用记住的账号自动重新登录');
      return autoQojLogin().then(function (ok) {
        if (!ok) throw e;
        if (c.url !== sourceUrl) return;
        qojLog('自动重新登录成功，重新查找题解');
        return lookup();
      });
    }).catch(function (e) {
      if (c.url !== sourceUrl) return;
      c.editorialErrAt = Date.now();
      c.editorialError = String((e && e.message) || e || '未知错误');
      qojLog('取题解失败：' + c.editorialError);
      toast(editorialErrorText(c.editorialError), 'err');
    }).then(function () {
      c.editorialLoading = false;
      editorialRequests.delete(c);
      if (qojContest() === c) updateEditorialBtn();
      return c.editorial || null;
    });
    editorialRequests.set(c, promise);
    return promise;
  }

  function updateEditorialBtn() {
    var btn = $('#btnEditorial');
    if (!btn) return;
    var c = state.dataset ? qojContest() : null;
    btn.hidden = !state.finished;
    if (!state.finished) { editorialShown = null; return; }
    if (c && c.url && !editorialCached(c) && !c.editorialLoading) ensureEditorial();
    var url = editorialCached(c) && c.editorial.url;
    var editorialError = !!(c && c.editorialErrAt && !c.editorialLoading && !editorialCached(c));
    var sig = url || (c && c.url ? (c.editorialLoading ? 'loading' : editorialError ? 'error' : 'contest') : 'link');
    if (sig === editorialShown) return;
    editorialShown = sig;
    btn.textContent = sig === 'link' ? '关联 QOJ 看题解' : sig === 'loading' ? '查找中…' : sig === 'contest' ? '打开 QOJ 比赛页' : sig === 'error' ? '查找题解' : '打开题解';
    btn.title = url ? (c.editorial.text ? '在默认浏览器打开：' + c.editorial.text : '打开本场题解')
      : sig === 'link' ? '先选择本场的 QOJ 比赛'
      : sig === 'error' ? ('上次查找失败：' + (c.editorialError || '点击重试'))
      : sig === 'loading' ? '正在 QOJ 比赛页查找题解附件'
      : '未找到题解附件时打开比赛页';
    renderMyBar();
  }

  async function openEditorial(e) {
    if (e) e.preventDefault();
    var c = state.dataset ? qojContest() : null;
    if (!c || !c.url) { openDataModal('online'); return; }
    if (!QOJ.available) { toast('需要本地服务才能打开浏览器', 'err'); return; }
    var sourceUrl = c.url;
    if (!editorialCached(c) || (!c.editorial.url && !c.editorial.none)) {
      c.editorialErrAt = 0;
      var pending = ensureEditorial();
      updateEditorialBtn();   /* 立刻切到「查找中…」，别停在「查找题解」 */
      await pending;
    }
    if (c !== qojContest() || sourceUrl !== c.url || !state.finished) return;
    if (!editorialCached(c) || c.editorial.error) {
      toast(editorialErrorText(c.editorialError), 'err');
      return;
    }
    var url = c.editorial.url || sourceUrl;
    try {
      var res = await fetch('/api/open?url=' + encodeURIComponent(url));
      var j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j.error || ('HTTP ' + res.status));
      toast(url === sourceUrl ? '未找到题解附件，已打开 QOJ 比赛页' : '已打开本场题解', 'ok');
    } catch (err) {
      toast('打开失败：' + err.message, 'err');
    }
  }

  function loadQoj() {
    try {
      var q = JSON.parse(localStorage.getItem(QOJ_STORE) || '{}');
      state.qoj.byContest = q.byContest || {};
      /* 旧版本把 editorialLoading 也写进了缓存；读回来时清掉，不然会一直停在“查找题解…”。 */
      Object.keys(state.qoj.byContest).forEach(function (k) {
        var c = state.qoj.byContest[k];
        if (c && typeof c === 'object') delete c.editorialLoading;
      });
    } catch (e) { state.qoj.byContest = {}; }
  }

  function bindQoj() {
    $('#btnQojRetry').addEventListener('click', async function () {
      var c = qojContest();
      if (!state.qoj.loggedIn && !await ensureQojSession(false)) {
        $('#qojTabs [data-tab="account"]').click();
        return;
      }
      if (c === qojContest() && c.url) loadQojProblems(c.url);
    });
    $('#btnQojSubmit') && $('#btnQojSubmit').addEventListener('click', doQojSubmit);
    $('#qojTabs') && $$('#qojTabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('#qojTabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
        $$('.modal-qoj .tab-panel').forEach(function (p) { p.hidden = p.dataset.panel !== b.dataset.tab; });
      });
    });
    $('#btnQojContest') && $('#btnQojContest').addEventListener('click', function () {
      closeModal($('#qojOverlay'));
      openDataModal('online', { returnToQoj: true });
    });
    $('#qojCode') && $('#qojCode').addEventListener('dragover', function (e) { e.preventDefault(); });
    $('#qojCode') && $('#qojCode').addEventListener('drop', function (e) {
      e.preventDefault();
      var f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () { $('#qojCode').value = String(fr.result); };
      fr.readAsText(f, 'utf-8');
    });
  }

  function openQojModal(tab) {
    if (!state.dataset) { toast('先加载一场比赛', 'err'); return; }
    openModal('#qojOverlay');
    tab = tab || 'submit';
    $$('#qojTabs button').forEach(function (x) { x.classList.toggle('on', x.dataset.tab === tab); });
    $$('.modal-qoj .tab-panel').forEach(function (p) { p.hidden = p.dataset.panel !== tab; });
    fillQojModal();
    refreshQojStatus();
  }

  function fillQojModal() {
    if (!state.view) return;
    renderQojContest();
    renderQojLanguage();
    renderQojAccount();
    renderQojMapping();
    renderQojState();
  }

  function renderQojContest() {
    updateStatus();
    renderMyBar();
    updateEditorialBtn();
    var c = qojContest();
    var st = $('#qojContestStatus');
    var total = state.view ? state.view.problems.length : 0;
    var mapped = Object.keys(c.mapping || {}).length;
    var fetching = !!c.url && pendingProblems.get(c) === c.url;
    $('#btnQojRetry').hidden = !c.url || mapped > 0 || fetching;
    $('#btnQojRetry').textContent = state.qoj.loggedIn ? '重试读题' : '登录并读题';
    if (st) {
      if (!c.url) {
        st.textContent = '尚未关联 QOJ，点“设置比赛”选择对应场次。';
        st.className = 'qoj-contest-status';
      } else {
        st.textContent = '已关联 ' + c.url.replace(/^https?:\/\//, '') + (fetching ? '，正在读取题目…' : '，已映射 ' + mapped + '/' + total + ' 题');
        if (!mapped && !fetching && !state.qoj.loggedIn) st.textContent = '已关联 QOJ #' + qojId(c.url) + '，登录后读取题目';
        st.className = 'qoj-contest-status' + (mapped ? ' ok' : '');
      }
    }
    fillQojProblems();
  }

  function fillQojProblems() {
    var sel = $('#qojProblem');
    if (!sel || !state.view) return;
    var c = qojContest();
    var prev = sel.value;
    sel.innerHTML = state.view.problems.map(function (p, i) {
      var id = c.mapping[i];
      return '<option value="' + i + '">' + esc(p.label + (p.title ? ' · ' + p.title : '')) +
        (id ? ' → QOJ #' + id : '（未映射）') + '</option>';
    }).join('');
    if (prev !== '' && prev != null) sel.value = prev;
  }

  function renderQojLanguage() {
    var lang = $('#qojLanguage');
    if (!lang) return;
    if (lang.options.length) return;
    var list = state.qoj.languages && state.qoj.languages.length ? state.qoj.languages : ['C++17', 'C++20', 'C', 'Python 3', 'Java', 'PyPy3'];
    lang.innerHTML = list.map(function (l) { return '<option>' + esc(l) + '</option>'; }).join('');
  }

  /* QOJ 账号记忆：用户名总记住；密码只在勾选「记住密码」时存（本机 localStorage，明文） */
  var QOJ_LOGIN_KEY = 'xcpciovp.qojlogin.v1';

  function loadQojLogin() {
    try {
      var j = JSON.parse(localStorage.getItem(QOJ_LOGIN_KEY) || '{}') || {};
      return { user: String(j.user || ''), pass: String(j.pass || ''), remember: !!j.remember };
    } catch (e) {
      return { user: '', pass: '', remember: false };
    }
  }

  function saveQojLogin(user, pass, remember) {
    try {
      var o = { user: String(user || ''), remember: !!remember };
      if (remember && pass) o.pass = String(pass);
      localStorage.setItem(QOJ_LOGIN_KEY, JSON.stringify(o));
    } catch (e) { }
  }

  function renderQojAccount() {
    var box = $('#qojAccount');
    if (!box) return;
    if (!state.qoj.available) {
      box.innerHTML = '<div style="font-size:12.5px;color:var(--amber);line-height:1.7">' +
        '没有连接本地服务，QOJ 相关功能不可用。</div>';
      return;
    }
    if (state.qoj.loggedIn) {
      box.innerHTML = '<div style="display:flex;align-items:center;gap:10px;font-size:13px">' +
        '<span class="qoj-dot on"></span>已登录 <b>' + esc(state.qoj.user || '') + '</b>' +
        '<button class="btn tiny ghost" id="qojLogout">退出</button></div>';
      $('#qojLogout').addEventListener('click', async function () {
        try { await QOJ.logout(); } catch (e) { /* ignore */ }
        state.qoj.loggedIn = false; state.qoj.user = ''; state.qoj.hasSession = false; state.qoj.verificationFailed = false;
        var remembered = loadQojLogin();
        if (remembered.remember && remembered.pass &&
            confirm('已退出 QOJ。是否同时清除这台电脑上记住的密码？')) {
          saveQojLogin(remembered.user, '', false);
        }
        renderQojAccount(); renderQojState();
        if (state.drawerKind === 'my') renderMyTeamDrawer();
      });
    } else {
      var cred = loadQojLogin();
      box.innerHTML = (state.qoj.hasSession
        ? '<div class="field-hint" style="margin:0 0 12px">已保存登录，提交或查询时会自动验证；如果已过期，请在下方重新登录。<button class="btn tiny ghost" id="qojResume">立即验证</button></div>'
        : '') +
        '<div class="mt-form">' +
        '<label class="field"><span>QOJ 用户名</span><input id="qojUser" type="text" autocomplete="username" value="' + esc(cred.user) + '"></label>' +
        '<label class="field"><span>密码</span><input id="qojPass" type="password" autocomplete="current-password" value="' + esc(cred.pass) + '"></label>' +
        '</div><div class="mt-actions">' +
        '<label class="mt-remember"><input id="qojRemember" type="checkbox"' + (cred.remember ? ' checked' : '') + '> 记住密码（明文保存在此电脑）</label>' +
        '<button class="btn primary" id="qojLogin">登录 QOJ</button></div>';
      if ($('#qojResume')) $('#qojResume').addEventListener('click', async function () {
        this.disabled = true; this.textContent = '正在验证…';
        var ok = await ensureQojSession(true);
        if (!ok) { this.disabled = false; this.textContent = '重新验证'; }
        else afterQojLogin();
      });
      $('#qojRemember').addEventListener('change', function () {
        var u = $('#qojUser') ? $('#qojUser').value : '';
        var p = $('#qojPass') ? $('#qojPass').value : '';
        saveQojLogin(u, p, this.checked);
      });
      $('#qojLogin').addEventListener('click', async function () {
        var u = $('#qojUser').value.trim(), p = $('#qojPass').value;
        var remember = !!(($('#qojRemember') || {}).checked);
        if (!u || !p) { toast('填用户名和密码', 'err'); return; }
        saveQojLogin(u, remember ? p : '', remember);
        try {
          qojLog('登录 ' + u + ' …');
          var r = await QOJ.login(u, p);
          state.qoj.loggedIn = true;
          state.qoj.user = r.user || u;
          state.qoj.hasSession = true;
          state.qoj.verificationFailed = false;
          saveQojLogin(state.qoj.user, remember ? p : '', remember);
          qojLog('登录成功');
          renderQojAccount(); renderQojState();
          afterQojLogin();
          scheduleQojJobs(0);
        } catch (e) {
          qojLog('登录失败：' + e.message);
          toast('QOJ 登录失败：' + e.message, 'err');
        }
        if ($('#qojPass')) $('#qojPass').value = '';
      });
    }
  }

  function afterQojLogin() {
    if (!state.dataset) return;
    var c = qojContest();
    c.editorialErrAt = 0;   /* 登录后立刻重查刚才因未登录失败的题解 */
    if (c.url && !Object.keys(c.mapping || {}).length) loadQojProblems(c.url);
    if (!$('#qojOverlay').hidden) $('#qojTabs [data-tab="submit"]').click();
    updateEditorialBtn();
  }

  function renderQojMapping() {
    if (!state.view) return;
    var box = $('#qojMapping');
    if (!box) return;
    var c = qojContest();
    box.innerHTML = state.view.problems.map(function (p, i) {
      return '<div class="map-row"><label>' + esc(p.label) + '</label>' +
        '<input data-map="' + i + '" type="text" placeholder="题号" value="' + esc(c.mapping[i] || '') + '"></div>';
    }).join('');
    $$('[data-map]', box).forEach(function (inp) {
      inp.addEventListener('change', function () {
        var i = Number(inp.dataset.map);
        var v = inp.value.trim().replace(/[^\d]/g, '');
        if (v) c.mapping[i] = v; else delete c.mapping[i];
        saveQoj();
        renderQojContest();
      });
    });
  }

  function renderQojState() {
    var s = $('#qojState');
    if (!s) return;
    s.className = 'qoj-state';
    if (!state.qoj.available) { s.textContent = '未连接本地服务'; s.classList.add('err'); return; }
    if (state.qoj.verifying) { s.textContent = '正在验证已保存登录 …'; return; }
    if (!state.qoj.loggedIn) {
      s.textContent = state.qoj.hasSession
        ? (state.qoj.verificationFailed ? '已保存登录，但验证失败' : '已保存登录，提交前验证')
        : '未登录 QOJ';
      return;
    }
    s.textContent = '已登录 ' + (state.qoj.user || '');
    s.classList.add('ok');
  }

  async function refreshQojStatus() {
    if (!state.qoj.available) return;
    try {
      var s = await QOJ.status();
      state.qoj.loggedIn = !!s.loggedIn;
      state.qoj.user = s.user || '';
      state.qoj.hasSession = !!s.hasSession;
      if (s.loggedIn) state.qoj.verificationFailed = false;
      state.qoj.pageUrl = s.url || '';
      if (s.languages && s.languages.length) state.qoj.languages = s.languages;
      if (state.qoj.loggedIn && state.qoj.user) {
        var cur = loadQojLogin();
        if (cur.user !== state.qoj.user) saveQojLogin(state.qoj.user, cur.pass, cur.remember);
      }
      if (!$('#qojOverlay').hidden && state.qoj.loggedIn) {
        var c = qojContest();
        if (c.url && !Object.keys(c.mapping || {}).length) loadQojProblems(c.url);
      }
      if (!$('#qojAccount').contains(document.activeElement)) renderQojAccount();
      renderQojState();
      if (state.drawerKind === 'my') renderMyTeamDrawer();
    } catch (e) { /* ignore */ }
  }

  var qojResumePromise = null;
  async function ensureQojSession(manual) {
    if (!state.qoj.available) return false;
    if (state.qoj.loggedIn) return true;
    if (!state.qoj.hasSession) {
      if (manual) toast('没有可用的已保存登录，请先输入 QOJ 用户名和密码。', 'err');
      return false;
    }
    if (qojResumePromise) return qojResumePromise;
    state.qoj.verifying = true;
    renderQojState();
    qojResumePromise = (async function () {
      try {
        qojLog('验证已保存的 QOJ 登录态 …');
        var r = await QOJ.resume();
        if (r && r.authenticated) {
          state.qoj.loggedIn = true;
          state.qoj.user = r.user || '';
          state.qoj.hasSession = true;
          state.qoj.verificationFailed = false;
          qojLog('已恢复 QOJ 登录：' + (r.user || ''));
          saveQojLogin(state.qoj.user, loadQojLogin().pass, loadQojLogin().remember);
          renderQojAccount();
          if (state.drawerKind === 'my') renderMyTeamDrawer();
          return true;
        }
        state.qoj.loggedIn = false;
        state.qoj.user = '';
        state.qoj.hasSession = !!r.hasSession;
        state.qoj.verificationFailed = true;
        qojLog('QOJ 登录态不可用：' + ((r && r.reason) || '需要重新登录'));
        toast('暂时无法确认已保存的 QOJ 登录（可能已过期或网络受限）。请在“账号与映射”重新登录或稍后重试。', 'err');
        renderQojAccount();
        return false;
      } catch (e) {
        state.qoj.verificationFailed = true;
        qojLog('验证 QOJ 登录态失败：' + e.message);
        toast('暂时无法验证 QOJ 登录：' + e.message, 'err');
        return false;
      } finally {
        state.qoj.verifying = false;
        qojResumePromise = null;
        renderQojState();
        if (state.drawerKind === 'my') renderMyTeamDrawer();
      }
    })();
    return qojResumePromise;
  }

  /* 比赛与 QOJ 各有一个搜索框。选择属于当前待加载的比赛，不能随旧请求串场。 */
  var boardPicker = { request: 0, timer: 0, active: -1, items: [], cache: new Map() };
  var qojPicker = { request: 0, timer: 0, active: -1, items: [], view: 'search' };

  function qojUrlOf(raw) {
    if (!raw) return '';
    if (typeof raw === 'object') {
      return qojUrlOf(raw.id + (raw.version ? '?v=' + raw.version : ''));
    }
    var m = /^(?:(?:https?:\/\/)?qoj\.ac\/contest\/|#?)(\d+)\/?(?:\?([^#]*))?(?:#.*)?$/i.exec(String(raw).trim());
    if (!m) return '';
    var v = new URLSearchParams(m[2] || '').get('v');
    return 'https://qoj.ac/contest/' + m[1] + (v && /^\d+$/.test(v) ? '?v=' + v : '');
  }

  function qojId(url) {
    return String(url || '').split('/').pop().split('?')[0];
  }

  function bindList(input, list, picker, choose, submit) {
    list.addEventListener('click', function (e) {
      var row = e.target.closest('.qoj-picker-item');
      if (row && list.contains(row)) choose(picker.items[Number(row.dataset.index)]);
    });
    input.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (picker.active >= 0 && picker.items[picker.active]) choose(picker.items[picker.active]);
        else submit();
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      var n = picker.items.length;
      if (!n) return;
      var rows = list.querySelectorAll('.qoj-picker-item');
      if (picker.active >= 0 && rows[picker.active]) rows[picker.active].classList.remove('active');
      picker.active = e.key === 'ArrowDown' ? (picker.active + 1) % n : (picker.active <= 0 ? n : picker.active) - 1;
      var row = rows[picker.active];
      row.classList.add('active');
      row.scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', row.id);
    });
  }

  function optionRow(prefix, index, selected, title, id, detail, tag) {
    return '<button type="button" role="option" tabindex="-1" id="' + prefix + index +
      '" aria-selected="' + selected + '" class="qoj-picker-item" data-index="' + index + '">' +
      '<span class="qpi-info"><span class="qpi-id">' + esc(id) + '</span>' +
      (detail ? '<span class="qpi-detail">' + esc(detail) + '</span>' : '') +
      (tag ? '<span class="qpi-match">' + esc(tag) + '</span>' : '') +
      (selected ? '<b class="qpi-check">✓ 已选</b>' : '') + '</span>' +
      '<span class="qpi-title">' + esc(title) + '</span></button>';
  }

  function qojOptionId(c) {
    return '#' + c.id + (c.version ? ' · v=' + c.version : '');
  }

  function showMatch(text, kind) {
    var meta = state.pendingBoardMeta;
    var status = $('#dataQojState');
    status.textContent = text;
    status.className = kind || '';
    $('#dataQojSummary').textContent = meta && meta.url ? '#' + qojId(meta.url) : '可选';
    $('#btnDataQojClear').hidden = !meta || (!meta.url && kind !== 'loading');
    $('#btnDataQojDetect').hidden = !meta || (!meta.manual && !$('#dataQoj').value && kind !== 'err');
  }

  function resetMatch() {
    ++qojPicker.request;
    clearTimeout(qojPicker.timer);
    var search = $('#dataQoj');
    search.value = '';
    search.disabled = !state.pendingBoardMeta;
    renderMatches([]);
    showMatch('选好比赛后，这里会显示推荐场次');
    setPickerBusy(false);
  }

  function renderMatches(items) {
    var meta = state.pendingBoardMeta;
    var list = $('#qojPickerList');
    qojPicker.active = -1;
    $('#dataQoj').removeAttribute('aria-activedescendant');
    qojPicker.items = items;
    qojPicker.view = 'search';
    list.innerHTML = items.map(function (c, i) {
      return optionRow('match-', i, !!meta && meta.url === qojUrlOf(c), c.title, qojOptionId(c),
        String(c.start || '').slice(0, 10), '');
    }).join('');
  }

  function renderRecommendation(meta) {
    var list = $('#qojPickerList');
    qojPicker.active = -1;
    $('#dataQoj').removeAttribute('aria-activedescendant');
    var items = [], html = [];
    var known = (meta.best ? [meta.best] : []).concat(meta.fallbacks || []);
    if (meta.manual && meta.url && !known.some(function (c) { return qojUrlOf(c) === meta.url; })) {
      var extra = { id: qojId(meta.url), version: new URL(meta.url).searchParams.get('v') || '',
        title: meta.selectedTitle || '已关联的比赛' };
      items.push(extra);
      html.push(optionRow('match-', 0, true, extra.title, qojOptionId(extra), '', ''));
    }
    if (meta.best) {
      var c = meta.best, bi = items.length;
      items.push(c);
      html.push(optionRow('match-', bi, meta.url === qojUrlOf(c), c.title, qojOptionId(c),
        String(c.start || '').slice(0, 10), '推荐'));
    }
    if (meta.fallbacks && meta.fallbacks.length) {
      html.push('<div class="qoj-picker-group" role="presentation">模糊结果（需人工确认）</div>');
      meta.fallbacks.forEach(function (c) {
        var i = items.length;
        items.push(c);
        html.push(optionRow('match-', i, meta.url === qojUrlOf(c), c.title, qojOptionId(c),
          String(c.start || '').slice(0, 10), ''));
      });
    }
    qojPicker.items = items;
    qojPicker.view = 'recommend';
    list.innerHTML = html.join('');
  }

  async function pickerRequest(url) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 12000);
    try {
      var res = await fetch(url, { signal: ctrl.signal });
      var data = await res.json();
      if (!res.ok || !data.ok) throw new Error('目录暂不可用');
      return data;
    } finally { clearTimeout(timer); }
  }

  function findQoj(meta) {
    return pickerRequest('/api/qoj/resolve?' + new URLSearchParams({
      name: meta.name || '', en: meta.en || '', path: meta.path, start: String(meta.start || ''), limit: '5'
    }));
  }

  function displaySelection(meta) {
    renderRecommendation(meta);
    if (meta.manual) showMatch(meta.url ? '已手动选择 #' + qojId(meta.url) : '本场不关联 QOJ', meta.url ? 'ok' : '');
    else if (meta.matchStatus === 'matched' && meta.best) showMatch('已自动选择推荐场次', 'ok');
    else if (meta.matchStatus === 'ambiguous') showMatch('找到多个符合条件的场次，请从模糊结果中确认', 'warn');
    else if (meta.matchStatus === 'weak') showMatch('没有可靠匹配，可从模糊结果中手动确认', 'warn');
    else showMatch('没找到对应场次，可以手动搜索或直接加载榜单。', 'warn');
  }

  function recommend(meta) {
    var request = ++qojPicker.request;
    meta.matchId = request;
    clearTimeout(qojPicker.timer);
    $('#dataQoj').value = '';
    renderMatches([]);
    showMatch('正在匹配 QOJ…', 'loading');
    meta.best = null;
    meta.fallbacks = [];
    meta.matchStatus = '';
    meta.match = findQoj(meta).then(function (r) {
      if (meta.matchId !== request) return;
      meta.matchStatus = r.status || 'none';
      meta.best = r.best || null;
      meta.fallbacks = Array.isArray(r.fallbacks) ? r.fallbacks : [];
      if (!meta.manual) meta.url = meta.matchStatus === 'matched' && meta.best ? qojUrlOf(meta.best) : '';
      if (state.pendingBoardMeta !== meta) return;
      if (request === qojPicker.request) displaySelection(meta);
      else if (!meta.manual) $('#dataQojSummary').textContent = meta.url ? '#' + qojId(meta.url) : '可选';
    }).catch(function () {
      if (request === qojPicker.request && state.pendingBoardMeta === meta)
        showMatch('QOJ 暂不可用，可粘贴编号或直接加载榜单。', 'err');
    });
  }

  function chooseMatch(c) {
    var meta = state.pendingBoardMeta;
    if (!meta) return;
    clearTimeout(qojPicker.timer);
    ++qojPicker.request;
    meta.manual = true;
    meta.url = c ? qojUrlOf(c) : '';
    meta.selectedTitle = c && c.title;
    if (qojPicker.view === 'recommend') renderRecommendation(meta);
    else renderMatches(qojPicker.items);
    showMatch(c ? '已手动选择 #' + c.id : '本场不关联 QOJ', c ? 'ok' : '');
  }

  async function searchMatches(query, request) {
    var meta = state.pendingBoardMeta;
    if (!meta || request !== qojPicker.request) return;
    if (!query) {
      if (meta.matchStatus) displaySelection(meta);
      else recommend(meta);
      return;
    }
    var url = qojUrlOf(query);
    var id = qojId(url);
    if (id && /^#?\d+$/.test(query) && !meta.matchStatus && meta.match) {
      await meta.match;
      if (request !== qojPicker.request || state.pendingBoardMeta !== meta) return;
    }
    if (id) {
      meta.manual = true;
      meta.selectedTitle = '';
      var byNumber = /^#?\d+$/.test(query);
      var same = (meta.fallbacks || []).find(function (c) { return c.id === id; }) ||
        (meta.best && meta.best.id === id ? meta.best : null);
      meta.url = byNumber && same ? qojUrlOf(same) : url;
      showMatch('已选择 #' + id + '，正在查找比赛名称…', 'loading');
    } else showMatch('正在搜索…', 'loading');
    try {
      var data = await pickerRequest('/api/qoj/contests?q=' + encodeURIComponent(id || query) + '&limit=20');
      if (request !== qojPicker.request || state.pendingBoardMeta !== meta) return;
      var items = data.items;
      var selected;
      if (id) {
        selected = items.find(function (c) { return qojUrlOf(c) === meta.url; });
        meta.selectedTitle = selected && selected.title;
      }
      renderMatches(items);
      if (id) showMatch(selected ? '已手动选择 #' + id : '目录中未找到该版本，请核对链接', selected ? 'ok' : 'warn');
      else showMatch(items.length ? '请选择一场比赛' : '没有结果，换个关键词试试');
    } catch (e) {
      if (request === qojPicker.request) showMatch(id ? '已填入 #' + id + '，暂时无法核对名称' : '搜索失败，请重试', 'err');
    }
  }

  function bindQojPicker() {
    var search = $('#dataQoj');
    search.addEventListener('input', function () {
      clearTimeout(qojPicker.timer);
      var request = ++qojPicker.request;
      var query = search.value.trim();
      var meta = state.pendingBoardMeta;
      if (query && !qojUrlOf(query) && meta) {
        showMatch('正在搜索…', 'loading');
      }
      renderMatches([]);
      if (qojUrlOf(query) || !query) searchMatches(query, request);
      else qojPicker.timer = setTimeout(function () { searchMatches(query, request); }, 160);
    });
    bindList(search, $('#qojPickerList'), qojPicker, chooseMatch, function () {
      if (qojPicker.items.length) chooseMatch(qojPicker.items.find(function (c) { return qojUrlOf(c) === state.pendingBoardMeta.url; }) || qojPicker.items[0]);
      else searchMatches(search.value.trim(), ++qojPicker.request);
    });
    $('#btnDataQojClear').addEventListener('click', function () { chooseMatch(null); });
    $('#btnDataQojDetect').addEventListener('click', function () {
      var meta = state.pendingBoardMeta;
      if (!meta) return;
      meta.manual = false;
      meta.url = '';
      recommend(meta);
    });
  }

  function boardLabel(item) {
    return (item.n || item.p).replace(/^「[^」]*杯」\s*/, '')
      .replace(/ICPC\s*国际大学生程序设计竞赛/, 'ICPC ')
      .replace(/CCPC\s*中国大学生程序设计竞赛/, 'CCPC ')
      .replace(/\s*-\s*(正式赛|热身赛)$/, ' · $1');
  }

  function renderBoards(items) {
    var list = $('#boardPickerList');
    boardPicker.items = items;
    boardPicker.active = -1;
    els.dataUrl.removeAttribute('aria-activedescendant');
    list.innerHTML = items.map(function (b, i) {
      return optionRow('board-', i, !!state.pendingBoardMeta && state.pendingBoardMeta.path === b.p,
        boardLabel(b), b.t || '', b.p, b.recent ? '最近' : '');
    }).join('');
  }

  function chooseBoard(item) {
    if (!item) return;
    var current = !!state.dataset && item.p === (Data.boardPath(state.contestInput) || state.contestInput);
    pickBoard(item.p, item.n, item.t, current, item.en);
  }

  function pickBoard(path, name, date, current, en) {
    if (!path || state.onlineLoading) return;
    state.boardEnglishTitle = en || '';
    var saved = current ? qojContest() : state.qoj.byContest[path];
    var manual = !!(saved && saved.manual && (saved.url || !state.dataReturnToQoj));
    var meta = state.pendingBoardMeta = {
      path: path, name: name, en: en || '', start: date, current: !!current,
      manual: manual, url: manual ? qojUrlOf(saved.url) : '',
      best: null, fallbacks: [], matchStatus: ''
    };
    resetMatch();
    setLoadStatus((date ? date + ' · ' : '') + (name || path));
    renderBoards(boardPicker.items);
    $('#dataQojDetails').open = true;
    recommend(meta);
  }

  async function loadBoardPicker(query, chooseFirst) {
    var request = ++boardPicker.request;
    var path = Data.boardPath(query);
    var q = path || query;
    var tip = $('#boardPickerTip');
    tip.textContent = '搜索中…';
    var data = boardPicker.cache.get(q);
    try {
      if (!data) {
        data = await pickerRequest('/api/boards?q=' + encodeURIComponent(q) + '&limit=60');
        if (boardPicker.cache.size >= 50) boardPicker.cache.clear();
        boardPicker.cache.set(q, data);
      }
      if (request !== boardPicker.request) return;
      var items = data.items.slice();
      if (!q) {
        var recent = Data.getRecent().slice(0, 3).map(function (r) {
          var p = Data.boardPath(r.path);
          if (!p) return null;
          var known = items.find(function (b) { return b.p === p; });
          return Object.assign({ p: p, n: r.name, recent: true }, known);
        }).filter(Boolean);
        items = recent.concat(items.filter(function (b) { return !recent.some(function (r) { return r.p === b.p; }); }));
      }
      var exact = path && items.find(function (b) { return b.p === path; });
      if (path && !exact && !items.length) {
        exact = { p: path, n: path };
        items.push(exact);
      }
      renderBoards(items);
      $('#boardPickerList').scrollTop = 0;
      tip.textContent = !items.length ? '没有结果，换个关键词试试' : q ? items.length + ' 场' : '最近比赛';
      if (exact || chooseFirst) chooseBoard(exact || items[0]);
    } catch (e) {
      if (request !== boardPicker.request) return;
      tip.textContent = '目录暂不可用，可粘贴链接';
      renderBoards(path ? [{ p: path, n: path }] : []);
      if (path) chooseBoard(boardPicker.items[0]);
    }
  }

  function bindBoardPicker() {
    var search = els.dataUrl;
    search.addEventListener('input', function () {
      ++boardPicker.request;
      clearTimeout(boardPicker.timer);
      state.pendingBoardMeta = null;
      resetMatch();
      setLoadStatus('');
      renderBoards([]);
      var q = search.value.trim();
      $('#boardPickerTip').textContent = '搜索中…';
      boardPicker.timer = setTimeout(function () { loadBoardPicker(q); }, Data.boardPath(q) ? 0 : 110);
    });
    bindList(search, $('#boardPickerList'), boardPicker, chooseBoard, function () {
      clearTimeout(boardPicker.timer);
      if (state.pendingBoardMeta) doLoadOnline();
      else if (boardPicker.items.length) chooseBoard(boardPicker.items[0]);
      else loadBoardPicker(search.value.trim(), true);
    });
  }

  var pendingProblems = new WeakMap();
  async function loadQojProblems(url) {
    if (!state.qoj.available) { toast('需要本地服务', 'err'); return; }
    var ctxKey = state.key;
    var ctxContest = qojContest();
    if (!url || pendingProblems.get(ctxContest) === url) return;
    pendingProblems.set(ctxContest, url);
    renderQojContest();
    var ctxUrl = String(url || '');
    var ctxProblems = state.view ? state.view.problems.slice() : [];
    try {
      qojLog('读取比赛题目：' + url);
      var r = await QOJ.problems(url);
      /* 等网络时用户可能已换场；结果只能写回发起请求时的比赛，不能写进现在屏幕上的新比赛。 */
      if (state.key !== ctxKey || qojContest() !== ctxContest || String(ctxContest.url || '') !== ctxUrl) {
        qojLog('题目映射请求已过时（比赛或 QOJ 链接已改变），结果已丢弃');
        return;
      }
      var list = (r && r.problems) || [];
      var c = ctxContest;
      c.problems = list;
      c.mapping = {};
      var total = ctxProblems.length;
      var byLabel = {};
      ctxProblems.forEach(function (p, i) { byLabel[String(p.label).toUpperCase()] = i; });
      list.forEach(function (p, i) {
        var letter = p.letter ? String(p.letter).toUpperCase() : '';
        var idx = (letter && byLabel[letter] != null) ? byLabel[letter] : i;
        if (idx < total) c.mapping[idx] = String(p.id);
      });
      saveQoj();
      renderQojContest();
      renderQojMapping();
      qojLog('题目 ' + list.length + ' 道，已映射 ' + Math.min(list.length, total) + ' 题');
      if (!list.length) toast('这个链接里没找到题目', 'err');
    } catch (e) {
      if (state.key !== ctxKey || qojContest() !== ctxContest || String(ctxContest.url || '') !== ctxUrl) return;
      qojLog('读取题目失败：' + e.message);
      toast('QOJ 题目暂未加载，可在提交页重试。榜单可正常使用。', 'err');
    } finally {
      if (pendingProblems.get(ctxContest) === url) pendingProblems.delete(ctxContest);
      if (qojContest() === ctxContest) renderQojContest();
    }
  }

  async function doQojSubmit() {
    if (!state.qoj.available) { toast('需要本地服务，请从 VPBoardBetter.exe 打开', 'err'); return; }
    var c = qojContest();
    if (!c.url) { toast('先在「比赛」那一行关联这场比赛的 QOJ 链接', 'err'); return; }
    var pIdx = Number($('#qojProblem').value);
    var problemId = c.mapping[pIdx];
    if (!problemId) {
      if (!state.qoj.loggedIn && !$('#btnQojRetry').hidden) $('#btnQojRetry').click();
      else toast('请先在“账号与映射”核对这道题的 QOJ 题号', 'err');
      return;
    }
    var code = $('#qojCode').value;
    if (!code.trim()) { toast('粘贴代码', 'err'); return; }
    if (!state.myTeam) { toast('先设置「我的队伍」，提交结果才能记进榜单', 'err'); return; }

    var lang = $('#qojLanguage').value;
    var submitElapsed = state.elapsed;
    var label = state.view.problems[pIdx].label;
    /* 等登录恢复/提交这些 await 期间用户可以换场比赛或 QOJ 链接；先把提交归属完整快照下来，
       网络返回后若原上下文已变，就取消本次提交，绝不能把结果记到新比赛。 */
    var submitCtx = {
      contestKey: state.contestKey || state.key, contestLabel: state.dataset.contest.name,
      ownerTeamId: state.myTeamId, teamName: state.myTeam.name, teamOrg: state.myTeam.org || '',
      sourceContest: c, sourceUrl: String(c.url || '')
    };
    var btn = $('#btnQojSubmit');
    var stateEl = $('#qojState');
    var job = null;
    btn.disabled = true;
    stateEl.textContent = '检查登录状态 …';
    stateEl.className = 'qoj-state';
    try {
      if (!state.qoj.loggedIn) {
        var ok = await ensureQojSession(false);
        if (!ok) {
          stateEl.textContent = state.qoj.hasSession ? '登录态验证失败，请在“账号与映射”重新登录' : '未登录 QOJ，请先到“账号与映射”登录';
          stateEl.className = 'qoj-state err';
          toast(stateEl.textContent, 'err');
          return;
        }
      }
      if (state.key !== submitCtx.contestKey || state.myTeamId !== submitCtx.ownerTeamId ||
          qojContest() !== submitCtx.sourceContest || String(submitCtx.sourceContest.url || '') !== submitCtx.sourceUrl ||
          String(submitCtx.sourceContest.mapping[pIdx] || '') !== String(problemId)) {
        stateEl.textContent = '比赛或题目映射已改变，本次没有提交';
        stateEl.className = 'qoj-state err';
        toast('等待登录时比赛或题目映射已改变，本次没有提交，请重新检查后提交。', 'err');
        return;
      }
      job = {
        jobId: 'qj_' + Date.now().toString(36) + '_' + (++qojJobSeq).toString(36),
        submissionId: '', contestKey: submitCtx.contestKey, contestLabel: submitCtx.contestLabel,
        ownerTeamId: submitCtx.ownerTeamId, teamName: submitCtx.teamName, teamOrg: submitCtx.teamOrg,
        p: pIdx, problemLabel: label, submitElapsedMs: submitElapsed, submittedAt: Date.now(),
        state: 'prepared', attempts: 0, nextDueAt: 0, lastError: ''
      };
      qojJobs.push(job);
      saveQojJobs();
      if (state.drawerKind === 'my') renderMyTeamDrawer();
      stateEl.textContent = '提交中 …';
      qojLog('提交 ' + label + ' → QOJ #' + problemId + ' / ' + lang + ' / ' + code.length + ' 字节');
      var r = await QOJ.submit({ problemId: problemId, language: lang, code: code });
      if (!r.submissionId) throw new Error('启动器没有返回 submission id');
      if (qojJobs.indexOf(job) < 0) {
        qojLog('提交 #' + r.submissionId + ' 已在等待时被放弃跟踪，未加入待查列表');
        stateEl.textContent = '已提交 #' + r.submissionId + '，但已放弃跟踪';
        stateEl.className = 'qoj-state';
        return;
      }
      job.submissionId = String(r.submissionId);
      job.state = 'polling';
      job.nextDueAt = 0;
      saveQojJobs();
      qojLog('提交成功 #' + r.submissionId + '，等待评测…');
      stateEl.textContent = '已提交 #' + r.submissionId + '，等待评测…';
      toast('已提交 QOJ #' + r.submissionId + '，等待评测…', 'ok');
      scheduleQojJobs(0);
      if (state.drawerKind === 'my') renderMyTeamDrawer();
    } catch (e) {
      qojLog('提交失败：' + e.message);
      if (job) {
        job.state = 'submit_error';
        job.lastError = String(e.message || e).slice(0, 160);
        saveQojJobs();
        toast('QOJ 提交没有得到确认编号：' + e.message + '。请到 QOJ 核对，不要直接重复提交。', 'err');
        stateEl.textContent = '提交结果未知，请到 QOJ 核对';
        if (state.drawerKind === 'my') renderMyTeamDrawer();
      } else {
        toast('QOJ 提交失败：' + e.message, 'err');
        stateEl.textContent = '提交失败';
      }
      stateEl.className = 'qoj-state err';
    } finally {
      btn.disabled = false;
    }
  }

window.VPApp = {
    state: state,
    openQojModal: openQojModal,
    applyPayload: applyPayload,
    loadQoj: loadQoj,
    renderTimeCurve: renderTimeCurve,
    renderBoard: renderBoard,
    _cacheEls: cacheEls,
    _tick: tick,
    _setPlaying: setPlaying,
    _seekTo: seekTo,
    _toast: toast,
    _notify: notify,
    _noticeCenter: noticeCenter,
    _renderNotices: renderNotices,
    _renderMyBar: renderMyBar,
    _renderRecap: renderRecap,
    _toggleRecap: toggleRecap,
    _runMyBarAction: runMyBarAction,
    _jumpToMyRow: jumpToMyRow,
    _deleteMyRun: deleteMyRun,
    _undoLastDeleted: undoLastDeleted,
    _loadQojJobs: loadQojJobs,
    _saveQojJobs: saveQojJobs,
    _openDrawer: openDrawer,
    _closeDrawer: closeDrawer,
    _openModal: openModal,
    _closeModal: closeModal,
    _setMode: setMode,
    _openEditorial: openEditorial,
    _updateEditorialBtn: updateEditorialBtn,
    _ensureEditorial: ensureEditorial,
  };
})();
