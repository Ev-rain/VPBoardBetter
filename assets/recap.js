/* ============================================================
   recap.js — VPRecap：赛后复盘纯派生模型（无 DOM / 无存储 / 不改输入）
   主数字只汇总传入的 standings.rows；CE 从 view.byTeam 另数；
   名次序列复用同一个 VP.computeStandings（可由测试注入）。
   ============================================================ */
(function (root, factory) {
  var core = (typeof module === 'object' && module.exports) ? require('./core.js') : root.VP;
  var api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VPRecap = api;
})(typeof window !== 'undefined' ? window : globalThis, function (VP) {
  'use strict';

  function firstValue(firstMap, index) {
    if (!firstMap) return null;
    if (typeof firstMap.has === 'function') return firstMap.has(index) ? firstMap.get(index) : null;
    if (typeof firstMap.get === 'function') {
      var value = firstMap.get(index);
      return value == null ? null : value;
    }
    return null;
  }

  function build(input) {
    input = input || {};
    var standings = input.standings;
    var view = input.view;
    if (!input.finished || !standings || !view) return null;
    var rows = Array.isArray(standings.rows) ? standings.rows : [];
    if (!rows.length) return null;

    var problemsDef = Array.isArray(view.problems) ? view.problems : [];
    var contest = view.contest || {};
    var per = Number(contest.penaltyMin);
    if (!isFinite(per)) per = 0;
    var elapsedMs = Number(input.elapsedMs);
    if (!isFinite(elapsedMs)) elapsedMs = 0;
    var onlyOfficial = !!input.onlyOfficial;
    var problems = problemsDef.map(function (p, i) {
      return {
        index: i, label: p && p.label != null ? p.label : '',
        solvedTeams: 0, firstAcAtMs: firstValue(standings.firstMap, i),
        failedCount: 0, ceCount: 0
      };
    });

    var totalSolved = 0, totalPenalty = 0, acMinutes = 0, acFailedCount = 0, failedCount = 0;
    var threeHourPenalty = 0;
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r] || {};
      totalSolved += Number(row.solved) || 0;
      totalPenalty += Number(row.penalty) || 0;
      var cells = Array.isArray(row.cells) ? row.cells : [];
      for (var p = 0; p < problems.length; p++) {
        var cell = cells[p] || {};
        var attempts = Number(cell.attempts) || 0;
        failedCount += attempts;
        problems[p].failedCount += attempts;
        if (cell.state === 'AC') {
          problems[p].solvedTeams++;
          acMinutes += Number(cell.minutes) || 0;
          acFailedCount += attempts;
          threeHourPenalty += (Number(cell.virtualMin) || 0) + attempts * per;
        }
      }
    }

    var ceCount = 0;
    var byTeam = view.byTeam;
    if (byTeam && typeof byTeam.get === 'function') {
      for (var ri = 0; ri < rows.length; ri++) {
        var team = rows[ri] && rows[ri].team;
        if (!team) continue;
        var lists = byTeam.get(team.id);
        if (!lists) continue;
        for (var pi = 0; pi < problems.length; pi++) {
          var list = lists[pi];
          if (!Array.isArray(list)) continue;
          for (var li = 0; li < list.length; li++) {
            var run = list[li];
            if (run && run.t <= elapsedMs && run.st === 'CE') {
              problems[pi].ceCount++;
              ceCount++;
            }
          }
        }
      }
    }

    var failedPenalty = acFailedCount * per;
    var threeHourDelta = threeHourPenalty - totalPenalty;
    var slowestFirstAc = null;
    for (var si = 0; si < problems.length; si++) {
      var at = problems[si].firstAcAtMs;
      if (at != null && (slowestFirstAc === null || at > slowestFirstAc.atMs)) {
        slowestFirstAc = { index: problems[si].index, label: problems[si].label, atMs: at };
      }
    }

    var my = null;
    if (input.myTeamId != null) {
      var myTeamId = input.myTeamId;
      var myRow = null;
      for (var mi = 0; mi < rows.length; mi++) {
        if (rows[mi] && rows[mi].team && rows[mi].team.id === myTeamId) { myRow = rows[mi]; break; }
      }
      var hasRecords = !!input.myHasRecords;
      my = {
        teamId: myTeamId,
        name: myRow && myRow.team ? myRow.team.name : null,
        rank: myRow && myRow.rank != null ? myRow.rank : null,
        solved: myRow && myRow.solved != null ? myRow.solved : null,
        penalty: myRow && myRow.penalty != null ? myRow.penalty : null,
        hasRecords: hasRecords,
        rankTrack: []
      };
      if (hasRecords && myRow) {
        var acTimes = [];
        var myCells = Array.isArray(myRow.cells) ? myRow.cells : [];
        for (var ac = 0; ac < myCells.length; ac++) {
          var acCell = myCells[ac];
          if (acCell && acCell.state === 'AC' && typeof acCell.t === 'number' && isFinite(acCell.t)) {
            acTimes.push(acCell.t);
          }
        }
        if (acTimes.length) {
          acTimes.push(elapsedMs);
          acTimes.sort(function (a, b) { return a - b; });
          var times = [];
          for (var ti = 0; ti < acTimes.length; ti++) {
            if (!times.length || acTimes[ti] !== times[times.length - 1]) times.push(acTimes[ti]);
          }
          var compute = typeof input.computeStandings === 'function' ? input.computeStandings : (VP && VP.computeStandings);
          if (typeof compute === 'function') {
            for (var xi = 0; xi < times.length; xi++) {
              var snap = compute(view, times[xi], false, { onlyOfficial: onlyOfficial });
              var mine = null;
              if (snap && Array.isArray(snap.rows)) {
                for (var mr = 0; mr < snap.rows.length; mr++) {
                  if (snap.rows[mr] && snap.rows[mr].team && snap.rows[mr].team.id === myTeamId) { mine = snap.rows[mr]; break; }
                }
              }
              if (!mine || mine.rank == null) continue;
              if (!my.rankTrack.length || my.rankTrack[my.rankTrack.length - 1].rank !== mine.rank) {
                my.rankTrack.push({ atMs: times[xi], rank: mine.rank });
              }
            }
          }
        }
      }
    }

    return {
      range: onlyOfficial ? 'official' : 'all',
      empty: !view.runs || view.runs.length === 0,
      totalSolved: totalSolved,
      totalPenalty: totalPenalty,
      acMinutes: acMinutes,
      acFailedCount: acFailedCount,
      failedCount: failedCount,
      failedPenalty: failedPenalty,
      ceCount: ceCount,
      problems: problems,
      slowestFirstAc: slowestFirstAc,
      threeHourPenalty: threeHourPenalty,
      threeHourDelta: threeHourDelta,
      my: my
    };
  }

  return { build: build };
});
