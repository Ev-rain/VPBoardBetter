/* ============================================================
   records.js — 本轮新增的纯规则：比赛身份、手动时间、旧记录迁移、QOJ 结果分类
   不访问 DOM / localStorage / 定时器；浏览器与 Node 共用。
   ============================================================ */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VPRecords = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var KEYS = {
    records: 'xcpciovp.records.v2',
    training: 'xcpciovp.training.v2',
    pending: 'xcpciovp.qojPending.v2'
  };

  /* 递归按键排序的 JSON。数组顺序保留；只用于由已知字段构成的描述符。 */
  function canonicalJson(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
    return '{' + Object.keys(value).sort().map(function (k) {
      return JSON.stringify(k) + ':' + canonicalJson(value[k]);
    }).join(',') + '}';
  }

  async function sha256Hex(text) {
    var bytes = new TextEncoder().encode(String(text));
    var subtle = root.crypto && root.crypto.subtle;
    var buf;
    if (subtle && subtle.digest) {
      buf = await subtle.digest('SHA-256', bytes);
    } else if (typeof require === 'function') {
      buf = require('crypto').createHash('sha256').update(bytes).digest();
    } else {
      throw new Error('当前环境没有可用的 SHA-256');
    }
    return Array.from(new Uint8Array(buf)).map(function (b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  }

  function identityDescriptor(dataset, teamSetDigest) {
    var c = dataset.contest || {};
    var d = {
      v: 2,
      name: c.name || '未命名比赛',
      shortName: c.shortName || '',
      startMs: Number(c.startMs) || 0,
      durationMs: Number(c.durationMs) || 0,
      penaltyMin: Number(c.penaltyMin) || 20,
      frozenMs: Number(c.frozenMs) || 0,
      medals: c.medals ? {
        gold: Number(c.medals.gold) || 0,
        silver: Number(c.medals.silver) || 0,
        bronze: Number(c.medals.bronze) || 0
      } : null,
      problems: (dataset.problems || []).map(function (p) {
        return { id: String(p.id), label: String(p.label), title: p.title || '' };
      })
    };
    /* 缺开赛时间的旧数据用队伍集合兜底；有开赛时间时，名单小修订不改变身份。 */
    if (!d.startMs) d.teamSetDigest = teamSetDigest || '';
    return d;
  }

  async function contestKey(dataset) {
    if (!dataset || !dataset.contest) throw new Error('缺少比赛数据，无法生成身份');
    var teamDigest = '';
    if (!(Number(dataset.contest.startMs) > 0)) {
      var ids = (dataset.teams || []).map(function (t) { return String(t.id); }).sort();
      teamDigest = await sha256Hex(ids.join('\n'));
    }
    var digest = await sha256Hex(canonicalJson(identityDescriptor(dataset, teamDigest)));
    return 'c2:' + digest.slice(0, 32);
  }

  function timeError(message) {
    var e = new Error(message);
    e.code = 'INVALID_TIME';
    return e;
  }

  /* 手动录入按罚时口径：只填整数分钟，存为榜单时钟毫秒。QOJ 自动记录仍保有原始毫秒。 */
  function parseManualTime(text, maxMs) {
    var s = String(text == null ? '' : text).trim();
    if (!/^\d+$/.test(s)) throw timeError('请输入整数分钟，例如 150；不需要输入秒');
    var minutes = Number(s);
    if (!Number.isFinite(minutes) || minutes > Math.floor(Number.MAX_SAFE_INTEGER / 60000)) {
      throw timeError('分钟数过大');
    }
    var ms = minutes * 60000;
    if (maxMs != null && ms > maxMs) throw timeError('提交时间超出本场比赛范围');
    return { ms: ms, minutes: minutes, normalized: minutes + ' 分钟' };
  }

  var AC_VALUES = ['AC', 'ACCEPTED', 'CORRECT', 'OK', 'YES', 'PASSED', 'ACCEPT'];
  var CE_VALUES = ['CE', 'COMPILATION_ERROR', 'COMPILE_ERROR', 'COMPILER_ERROR', 'COMPILATION_FAILED'];
  var FAIL_VALUES = ['WA', 'WRONG_ANSWER', 'REJECTED', 'FAILED', 'NO', '0', 'TLE', 'TIME_LIMIT_EXCEEDED',
    'MLE', 'MEMORY_LIMIT_EXCEEDED', 'RE', 'RUNTIME_ERROR', 'PE', 'PRESENTATION_ERROR',
    'OLE', 'OUTPUT_LIMIT_EXCEEDED', 'ILE', 'IDLENESS_LIMIT_EXCEEDED', 'HACKED',
    'WRONG_ANSWER_OR_TLE', 'JUDGEMENT_FAILED', 'JUDGE_FAILED', 'SYSTEM_ERROR', 'UNKNOWN_ERROR'];

  /* 只把可确认的终态归类。空、Judging、页面解析失败等一律返回 null，不冒充 WA。 */
  function classifyQojVerdict(value) {
    var v = String(value == null ? '' : value).trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (!v) return null;
    if (AC_VALUES.indexOf(v) >= 0) return 'AC';
    if (CE_VALUES.indexOf(v) >= 0) return 'CE';
    if (FAIL_VALUES.indexOf(v) >= 0) return 'WA';
    return null;
  }

  function retryDelay(attempts) {
    var table = [2000, 4000, 8000, 15000, 30000];
    var i = Math.max(0, Math.min(table.length - 1, (Number(attempts) || 1) - 1));
    return table[i];
  }

  function hasSubmission(runs, submissionId) {
    if (submissionId == null || submissionId === '') return false;
    var sid = String(submissionId);
    return (runs || []).some(function (r) { return r && String(r.submissionId || '') === sid; });
  }

  /* 旧版“我的队伍”记录迁移。旧版曾选真实队的记录不冒充独立训练者；坏题号/时间不迁入。 */
  function migrateLegacyRecord(oldRec, key, problemCount, maxMs) {
    if (!oldRec || !oldRec.team || !Array.isArray(oldRec.runs)) return null;
    var oldTeam = oldRec.team;
    if (oldTeam.id !== '__me__' || oldTeam.custom !== true) return { skipped: 'real-team', record: null };
    var team = {
      id: '__me__', name: oldTeam.name || '我', org: oldTeam.org || '本机',
      custom: true, official: true, unofficial: false, girl: false,
      members: [], coaches: [], location: ''
    };
    var runs = [];
    oldRec.runs.forEach(function (r, i) {
      if (!r || !Number.isInteger(Number(r.p)) || Number(r.p) < 0 || Number(r.p) >= problemCount) return;
      var t = Number(r.t != null ? r.t : r.realTs);
      if (!isFinite(t) || t < 0 || t > maxMs) return;
      if (r.st !== 'AC' && r.st !== 'WA' && r.st !== 'CE') return;
      var m = /^QOJ\s+#(\d+)/i.exec(String(r.note || ''));
      var submissionId = r.submissionId ? String(r.submissionId) : (m ? m[1] : '');
      var out = {
        id: r.id || ('legacy-' + key.slice(3, 11) + '-' + i),
        teamId: '__me__', p: Number(r.p), t: t, realTs: t, st: r.st, raw: r.raw || r.st,
        manual: true, origin: r.origin || (submissionId ? 'qoj' : 'manual'),
        note: r.note || '', createdAt: Number(r.createdAt) || 0
      };
      if (submissionId) out.submissionId = submissionId;
      if (!hasSubmission(runs, submissionId)) runs.push(out);
    });
    runs.sort(function (a, b) { return a.t - b.t; });
    return { record: { team: team, runs: runs, updatedAt: 0 }, skipped: null };
  }

  return {
    KEYS: KEYS,
    canonicalJson: canonicalJson,
    sha256Hex: sha256Hex,
    identityDescriptor: identityDescriptor,
    contestKey: contestKey,
    parseManualTime: parseManualTime,
    classifyQojVerdict: classifyQojVerdict,
    retryDelay: retryDelay,
    hasSubmission: hasSubmission,
    migrateLegacyRecord: migrateLegacyRecord
  };
});
