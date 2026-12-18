/* ============================================================
   trainingbar.js — VPTrainingBar：我的训练条纯派生（无 DOM / 无存储）
   只读调用者传入的当前 standings 行与当前比赛 qojJobs 摘要。
   ============================================================ */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VPTrainingBar = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function valueOrNull(row, key) {
    return row && row[key] != null ? row[key] : null;
  }

  function derive(input) {
    input = input || {};
    var hasTeam = !!input.hasTeam;
    var teamName = hasTeam
      ? (input.teamName != null && String(input.teamName) !== '' ? String(input.teamName) : '我')
      : '未设置我的队伍';
    var row = hasTeam ? input.myRow : null;
    var jobs = Array.isArray(input.jobs) ? input.jobs : [];
    var review = 0, submitting = 0, retry = 0, judging = 0;

    for (var i = 0; i < jobs.length; i++) {
      var job = jobs[i];
      if (!job) continue;
      if (job.state === 'needs_review' || job.state === 'submit_error') review++;
      else if (job.state === 'prepared') submitting++;
      else if (job.state === 'retry_wait') retry++;
      else if (job.state === 'polling') judging++;
    }

    var todo;
    if (!hasTeam) todo = { kind: 'setup', count: 1, label: '设置我的队伍' };
    else if (review > 0) todo = { kind: 'review', count: review, label: '待核对 ' + review };
    else if (submitting > 0) todo = { kind: 'submitting', count: submitting, label: '提交中 ' + submitting };
    else if (retry > 0) todo = { kind: 'retry', count: retry, label: '暂时查不到 ' + retry };
    else if (judging > 0) todo = { kind: 'judging', count: judging, label: '评测中 ' + judging };
    else if (input.finished && input.hasEditorial) todo = { kind: 'editorial', count: 1, label: '查看题解' };
    else todo = { kind: 'record', count: 0, label: '记录提交' };

    return {
      teamName: teamName,
      rank: valueOrNull(row, 'rank'),
      solved: valueOrNull(row, 'solved'),
      penalty: valueOrNull(row, 'penalty'),
      todo: todo
    };
  }

  return { derive: derive };
});
