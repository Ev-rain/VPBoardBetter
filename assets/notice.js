/* ============================================================
   notice.js — VPNotices：纯通知队列（去重 / 上限 / FIFO / TTL / 动作）
   不访问 DOM、不读网络、不持久化；UML 导出 window.VPNotices 与 module.exports。
   ============================================================ */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VPNotices = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var KINDS = { ok: true, info: true, error: true };

  function create(options) {
    options = options || {};
    var now = typeof options.now === 'function' ? options.now : function () { return Date.now(); };
    var setT = typeof options.setTimeout === 'function' ? options.setTimeout : function (fn, ms) { return setTimeout(fn, ms); };
    var clearT = typeof options.clearTimeout === 'function' ? options.clearTimeout : function (id) { clearTimeout(id); };
    var onChange = typeof options.onChange === 'function' ? options.onChange : function () {};
    var activeList = [];
    var queue = [];
    var byKey = Object.create(null);
    var byId = Object.create(null);
    var seq = 0;

    function normalizeKind(kind) { return KINDS[kind] ? kind : 'info'; }
    function defaultTtl(kind, ttlMs) {
      if (ttlMs != null) {
        var n = Number(ttlMs);
        return isFinite(n) && n > 0 ? n : 0;
      }
      return kind === 'error' ? 6000 : 3200;
    }
    function normalizeAction(input) {
      var a = input && input.action;
      if (!a || typeof a.onRun !== 'function') return null;
      return { label: String(a.label == null ? '' : a.label), onRun: a.onRun };
    }
    function withDefaultKey(input, kind) {
      return input.key != null ? String(input.key) : kind + '\u0000' + String(input.text == null ? '' : input.text);
    }
    function nextId(preferred) {
      if (preferred != null && String(preferred) !== '' && !byId[String(preferred)]) return String(preferred);
      var id;
      do { seq++; id = 'notice-' + seq; } while (byId[id]);
      return id;
    }
    function changed() {
      try { onChange(); } catch (e) {
        if (typeof console !== 'undefined' && console.error) console.error('VPNotices onChange:', e);
      }
    }
    function isActive(entry) { return activeList.indexOf(entry) >= 0; }
    function normalActiveCount() {
      var n = 0;
      for (var i = 0; i < activeList.length; i++) if (!activeList[i].action) n++;
      return n;
    }
    function clearEntryTimer(entry) {
      if (entry.timer != null) {
        try { clearT(entry.timer); } catch (e) { /* ignore fake timer already fired */ }
        entry.timer = null;
      }
    }
    function arm(entry) {
      clearEntryTimer(entry);
      if (entry.ttlMs > 0) {
        entry.expiresAt = now() + entry.ttlMs;
        entry.timer = setT(function () {
          entry.timer = null;
          if (!isActive(entry)) return;
          expire(entry);
        }, entry.ttlMs);
      } else {
        entry.expiresAt = null;
      }
    }
    function detach(entry) {
      clearEntryTimer(entry);
      var i = activeList.indexOf(entry);
      if (i >= 0) activeList.splice(i, 1);
      var q = queue.indexOf(entry);
      if (q >= 0) queue.splice(q, 1);
      if (byId[entry.id] === entry) delete byId[entry.id];
      if (byKey[entry.key] === entry) delete byKey[entry.key];
      entry.state = 'removed';
    }
    function pump() {
      while (normalActiveCount() < 2 && queue.length) {
        var next = queue.shift();
        if (!next || next.state !== 'queued') continue;
        next.state = 'active';
        activeList.push(next);
        arm(next);
      }
    }
    function expire(entry) {
      if (entry.state !== 'active') return;
      var cb = entry.onExpire;
      detach(entry);
      pump();
      changed();
      if (typeof cb === 'function') {
        try { cb(); } catch (e) {
          if (typeof console !== 'undefined' && console.error) console.error('VPNotices onExpire:', e);
        }
      }
    }

    function push(input) {
      input = input || {};
      var kind = normalizeKind(input.kind);
      var text = String(input.text == null ? '' : input.text);
      var key = withDefaultKey(input, kind);
      var action = normalizeAction(input);
      var ttl = defaultTtl(kind, input.ttlMs);
      var onExpire = typeof input.onExpire === 'function' ? input.onExpire : null;
      var existing = byKey[key];
      if (existing) {
        existing.kind = kind;
        existing.text = text;
        existing.ttlMs = ttl;
        existing.action = action;
        existing.onExpire = onExpire;
        if (existing.state === 'queued' && action) {
          var qi = queue.indexOf(existing);
          if (qi >= 0) queue.splice(qi, 1);
          existing.state = 'active';
          activeList.push(existing);
          arm(existing);
          pump();
        } else if (existing.state === 'active') {
          if (ttl > 0) arm(existing);
          else { clearEntryTimer(existing); existing.expiresAt = null; }
          pump();
        }
        changed();
        return existing.id;
      }
      var entry = {
        id: nextId(input.id), key: key, kind: kind, text: text, ttlMs: ttl,
        action: action, onExpire: onExpire, state: 'queued', timer: null, expiresAt: null
      };
      byKey[key] = entry;
      byId[entry.id] = entry;
      if (action) {
        entry.state = 'active';
        activeList.push(entry);
        arm(entry);
      } else if (normalActiveCount() < 2) {
        entry.state = 'active';
        activeList.push(entry);
        arm(entry);
      } else {
        queue.push(entry);
      }
      changed();
      return entry.id;
    }

    function dismiss(id) {
      var entry = byId[String(id)];
      if (!entry) return false;
      detach(entry);
      pump();
      changed();
      return true;
    }

    function clear() {
      var had = activeList.length || queue.length;
      for (var i = 0; i < activeList.length; i++) clearEntryTimer(activeList[i]);
      for (var j = 0; j < queue.length; j++) clearEntryTimer(queue[j]);
      activeList.slice().forEach(function (e) { e.state = 'removed'; });
      queue.slice().forEach(function (e) { e.state = 'removed'; });
      activeList = [];
      queue = [];
      byKey = Object.create(null);
      byId = Object.create(null);
      if (had) changed();
      return had;
    }

    function runAction(id) {
      var entry = byId[String(id)];
      if (!entry || entry.state !== 'active' || !entry.action) return false;
      /* 若 onRun 抛错，保持通知原样；不调用 dismiss，也不替调用者吞掉异常。 */
      entry.action.onRun();
      if (byId[entry.id] === entry && entry.state === 'active') {
        detach(entry);
        pump();
        changed();
      }
      return true;
    }

    function active() {
      return activeList.map(function (e) {
        return {
          id: e.id, key: e.key, kind: e.kind, text: e.text, ttlMs: e.ttlMs,
          action: e.action ? { label: e.action.label, onRun: e.action.onRun } : null,
          expiresAt: e.expiresAt
        };
      });
    }

    return {
      push: push,
      dismiss: dismiss,
      clear: clear,
      active: active,
      runAction: runAction
    };
  }

  return { create: create };
});
