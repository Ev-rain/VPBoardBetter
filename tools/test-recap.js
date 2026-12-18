/* VPRecap.build 纯派生回归：真实南京 fixture + 手写小 fixture，不碰 DOM。 */
'use strict';
const fs = require('fs');
const path = require('path');
const VP = require('../assets/core.js');
const Recap = require('../assets/recap.js');

let failed = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failed++; console.log('  ✗ ' + msg + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
const root = path.join(__dirname, '..');
function nanjingDs() {
  const dir = path.join(root, 'fixtures/icpc_50th_nanjing');
  return VP.buildDataset({
    config: JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')),
    teams: JSON.parse(fs.readFileSync(path.join(dir, 'team.json'), 'utf8')),
    runs: JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'))
  });
}
const START = 1762651800000;
const smallConfig = {
  contest_name: 'Recap Small', start_time: START, end_time: START + 5 * 3600e3,
  penalty: 1200, frozen_time: 3600,
  problems: [{ id: '0', label: 'A' }, { id: '1', label: 'B' }],
  medal: { official: { gold: 1, silver: 2, bronze: 3 } },
  options: { submission_timestamp_unit: 'millisecond' }
};
const smallTeams = {
  t1: { team_id: 't1', name: '甲队', official: true },
  t2: { team_id: 't2', name: '乙队', official: true },
  t3: { team_id: 't3', name: '丙队', unofficial: true },
  t4: { team_id: 't4', name: '丁队', official: true }
};
const smallRuns = [
  { team_id: 't1', problem_id: '0', timestamp: 180000, status: 'CE' },
  { team_id: 't1', problem_id: '0', timestamp: 300000, status: 'incorrect' },
  { team_id: 't1', problem_id: '0', timestamp: 600000, status: 'correct' },
  { team_id: 't1', problem_id: '1', timestamp: 900000, status: 'incorrect' },
  { team_id: 't1', problem_id: '1', timestamp: 1500000, status: 'correct' },
  { team_id: 't1', problem_id: '1', timestamp: 2000000, status: 'CE' },
  { team_id: 't2', problem_id: '0', timestamp: 1200000, status: 'correct' },
  { team_id: 't2', problem_id: '1', timestamp: 600000, status: 'incorrect' },
  { team_id: 't2', problem_id: '1', timestamp: 1800000, status: 'incorrect' },
  { team_id: 't2', problem_id: '1', timestamp: 2400000, status: 'correct' },
  { team_id: 't3', problem_id: '0', timestamp: 240000, status: 'incorrect' },
  { team_id: 't3', problem_id: '0', timestamp: 480000, status: 'correct' },
  { team_id: 't3', problem_id: '1', timestamp: 700000, status: 'CE' },
  { team_id: 't4', problem_id: '0', timestamp: 300000, status: 'incorrect' }
];
function small(mode, overrides) {
  const ds = VP.buildDataset({ config: smallConfig, teams: smallTeams, runs: smallRuns });
  const view = VP.buildView(ds, mode || 'full');
  const onlyOfficial = !!(overrides && overrides.onlyOfficial);
  const elapsedMs = overrides && overrides.elapsedMs != null ? overrides.elapsedMs : view.virtualDuration;
  const standings = VP.computeStandings(view, elapsedMs, false, { onlyOfficial: onlyOfficial });
  const input = Object.assign({
    finished: true, standings: standings, view: view, elapsedMs: elapsedMs,
    myTeamId: null, myHasRecords: false, onlyOfficial: onlyOfficial
  }, overrides || {});
  input.onlyOfficial = onlyOfficial;
  input.standings = standings;
  input.view = view;
  input.elapsedMs = elapsedMs;
  return { ds: ds, view: view, standings: standings, input: input, elapsedMs: elapsedMs };
}
function manualCe(standings, view, elapsedMs) {
  let total = 0;
  const byProblem = view.problems.map(function () { return 0; });
  for (const row of standings.rows) {
    const lists = (view.byTeam && view.byTeam.get(row.team.id)) || [];
    for (let p = 0; p < view.problems.length; p++) {
      for (const r of (lists[p] || [])) {
        if (r.t <= elapsedMs && r.st === 'CE') { total++; byProblem[p]++; }
      }
    }
  }
  return { total: total, byProblem: byProblem };
}
function checkCoreInvariants(label, rec, standings, view, elapsedMs) {
  const per = view.contest.penaltyMin;
  const sumSolved = standings.rows.reduce(function (a, r) { return a + r.solved; }, 0);
  const sumPenalty = standings.rows.reduce(function (a, r) { return a + r.penalty; }, 0);
  ok(rec.totalSolved === sumSolved, label + ' ① 总过题 = Σ row.solved', [rec.totalSolved, sumSolved]);
  ok(rec.totalPenalty === sumPenalty, label + ' ② 总罚时 = Σ row.penalty', [rec.totalPenalty, sumPenalty]);
  ok(rec.acMinutes + rec.failedPenalty === rec.totalPenalty,
    label + ' ③ 过题用时 + 计入罚时的失败罚时 = 总罚时', [rec.acMinutes, rec.failedPenalty, rec.totalPenalty]);
  ok(rec.failedPenalty === rec.acFailedCount * per && rec.failedCount >= rec.acFailedCount,
    label + ' ④ 失败罚时只用 AC 格 attempts，failedCount ≥ acFailedCount', [rec.failedPenalty, rec.acFailedCount, per, rec.failedCount]);
  if (view.mode === 'full') ok(rec.threeHourDelta === 0, label + ' ⑤ 完整模式 3 小时参考差为 0', rec.threeHourDelta);
  let firstOk = true;
  const ce = manualCe(standings, view, elapsedMs);
  let three = 0;
  for (const row of standings.rows) {
    for (let p = 0; p < view.problems.length; p++) {
      const cell = row.cells[p] || {};
      if (cell.state === 'AC') three += (cell.virtualMin || 0) + (cell.attempts || 0) * per;
    }
  }
  rec.problems.forEach(function (p, i) {
    const expected = standings.firstMap.has(i) ? standings.firstMap.get(i) : null;
    if (p.firstAcAtMs !== expected) firstOk = false;
  });
  ok(firstOk, label + ' ⑥ problems[i].firstAcAtMs 与 firstMap（含 0/null）一致');
  ok(rec.ceCount === ce.total && rec.problems.every(function (p, i) { return p.ceCount === ce.byProblem[i]; }),
    label + ' ⑦ CE 次数从范围内队伍的 view.byTeam 逐题数出', [rec.ceCount, ce.total]);
  ok(rec.threeHourPenalty === three, label + ' 三小时参考值 = Σ AC 格 (virtualMin + attempts × penaltyPer)', [rec.threeHourPenalty, three]);
  ok(rec.threeHourDelta === rec.threeHourPenalty - rec.totalPenalty, label + ' threeHourDelta = 参考值 − 总罚时');
  let slow = null;
  rec.problems.forEach(function (p) {
    if (p.firstAcAtMs != null && (!slow || p.firstAcAtMs > slow.atMs)) slow = { index: p.index, label: p.label, atMs: p.firstAcAtMs };
  });
  ok(JSON.stringify(rec.slowestFirstAc) === JSON.stringify(slow), label + ' slowestFirstAc 取首个 AC 最大者', [rec.slowestFirstAc, slow]);
  ok(rec.problems.every(function (p) {
    const teams = standings.rows.filter(function (r) { return r.cells[p.index] && r.cells[p.index].state === 'AC'; }).length;
    const fails = standings.rows.reduce(function (a, r) { return a + ((r.cells[p.index] && r.cells[p.index].attempts) || 0); }, 0);
    return p.solvedTeams === teams && p.failedCount === fails;
  }), label + ' 各题 solvedTeams / failedCount 与 rows/cells 一致');
  ok(rec.range === 'all' || rec.range === 'official', label + ' range 合法');
}

console.log('— 南京 fixture：两种模式 —');
for (const mode of ['full', '3h']) {
  const ds = nanjingDs();
  const view = VP.buildView(ds, mode);
  const elapsedMs = view.virtualDuration;
  const standings = VP.computeStandings(view, elapsedMs, false, { onlyOfficial: false });
  const before = JSON.stringify(view) + '\n' + JSON.stringify(standings);
  const rec = Recap.build({
    finished: true, standings: standings, view: view, elapsedMs: elapsedMs,
    myTeamId: null, myHasRecords: false, onlyOfficial: false
  });
  ok(!!rec && rec.range === 'all' && rec.empty === false, mode + ' 返回完整复盘对象');
  checkCoreInvariants(mode, rec, standings, view, elapsedMs);
  ok(rec.failedCount > rec.acFailedCount, mode + ' 南京场存在未过题失败，failedCount 大于 acFailedCount', [rec.failedCount, rec.acFailedCount]);
  ok(rec.failedPenalty === rec.acFailedCount * view.contest.penaltyMin, mode + ' 未过题失败没有进入 failedPenalty');
  ok(rec.my === null, mode + ' 未设我的队伍时 my=null');
  ok(JSON.stringify(view) + '\n' + JSON.stringify(standings) === before, mode + ' ⑩ 输入 view/standings 深度不变');
  const rec2 = Recap.build({
    finished: true, standings: standings, view: view, elapsedMs: elapsedMs,
    myTeamId: null, myHasRecords: false, onlyOfficial: false, search: '__no_such_team__'
  });
  ok(JSON.stringify(rec2) === JSON.stringify(rec), mode + ' ⑧ 额外 search 不改变输出');
  const official = VP.computeStandings(view, elapsedMs, false, { onlyOfficial: true });
  const recOff = Recap.build({
    finished: true, standings: official, view: view, elapsedMs: elapsedMs,
    myTeamId: null, myHasRecords: false, onlyOfficial: true
  });
  ok(recOff.range === 'official' && recOff.totalSolved < rec.totalSolved, mode + ' ⑨ onlyOfficial 改变范围且 range=official', [recOff.totalSolved, rec.totalSolved]);
  checkCoreInvariants(mode + ' official', recOff, official, view, elapsedMs);
}

console.log('— 手写小场：精确统计与名次变化 —');
{
  const s = small('full');
  const rec = Recap.build(s.input);
  ok(rec.totalSolved === 5 && rec.totalPenalty === 203, '全范围总过题=5、总罚时=203',
    [rec.totalSolved, rec.totalPenalty]);
  ok(rec.acMinutes === 103 && rec.acFailedCount === 5 && rec.failedPenalty === 100 && rec.failedCount === 6,
    'AC 用时 103、AC 格失败 5 次、未过题失败另 1 次不进罚时', [rec.acMinutes, rec.acFailedCount, rec.failedPenalty, rec.failedCount]);
  ok(rec.ceCount === 3 && rec.problems[0].ceCount === 1 && rec.problems[1].ceCount === 2, 'CE=3，且各题 CE 不混进 attempts',
    [rec.ceCount, rec.problems.map(function (p) { return p.ceCount; })]);
  ok(rec.problems[0].failedCount === 3 && rec.problems[1].failedCount === 3, '各题失败次数含未过题格，不含 CE');
  ok(rec.problems[0].solvedTeams === 3 && rec.problems[1].solvedTeams === 2, '各题过题队数正确');
  ok(rec.problems[0].firstAcAtMs === 480000 && rec.problems[1].firstAcAtMs === 1500000, '首次 AC 取 firstMap 的虚拟时刻');
  ok(rec.slowestFirstAc && rec.slowestFirstAc.index === 1 && rec.slowestFirstAc.label === 'B' && rec.slowestFirstAc.atMs === 1500000,
    'slowestFirstAc = B @ 25:00', rec.slowestFirstAc);
  checkCoreInvariants('small full', rec, s.standings, s.view, s.elapsedMs);
}
{
  const s = small('3h');
  const rec = Recap.build(s.input);
  checkCoreInvariants('small 3h', rec, s.standings, s.view, s.elapsedMs);
  let three = 0;
  s.standings.rows.forEach(function (r) {
    r.cells.forEach(function (c) { if (c.state === 'AC') three += c.virtualMin + c.attempts * 20; });
  });
  ok(rec.threeHourPenalty === three, '3h 参考值由 cells 手工累加一致', [rec.threeHourPenalty, three]);
  ok(rec.threeHourDelta !== 0, '3h 下混合口径可产生非零参考差，照实保留', rec.threeHourDelta);
}
{
  const s = small('full', { onlyOfficial: true });
  const rec = Recap.build(s.input);
  ok(rec.range === 'official' && rec.totalSolved === 4 && rec.totalPenalty === 175 && rec.ceCount === 2,
    'official 范围排除打星队的过题与 CE', [rec.totalSolved, rec.totalPenalty, rec.ceCount]);
  ok(rec.problems[0].solvedTeams === 2 && rec.problems[0].failedCount === 2, 'official 范围下各题也只算正式队');
  checkCoreInvariants('small official', rec, s.standings, s.view, s.elapsedMs);
}

console.log('— 我的名次变化（真实 computeStandings） —');
{
  const s = small('full', { myTeamId: 't1', myHasRecords: true });
  let calls = 0, seen = [];
  const spy = function (view, elapsed, frozen, opts) {
    calls++; seen.push({ elapsed: elapsed, frozen: frozen, opts: opts });
    return VP.computeStandings(view, elapsed, frozen, opts);
  };
  const rec = Recap.build(Object.assign({}, s.input, { computeStandings: spy }));
  ok(!!rec.my && rec.my.teamId === 't1' && rec.my.name === '甲队' && rec.my.hasRecords === true, 'my 来自当前行并保留 hasRecords');
  ok(rec.my.rank === 1 && rec.my.solved === 2 && rec.my.penalty === 75, 'mys final stats 正确', rec.my);
  ok(JSON.stringify(rec.my.rankTrack) === JSON.stringify([{ atMs: 600000, rank: 2 }, { atMs: 1500000, rank: 1 }]),
    'rankTrack 在两次 AC 时刻记名次，终局同名的样本被合并', rec.my.rankTrack);
  ok(calls === 3 && seen[0].elapsed === 600000 && seen[1].elapsed === 1500000 && seen[2].elapsed === s.elapsedMs,
    '按 AC t + elapsed 去重升序调用注入的 computeStandings');
  ok(seen.every(function (x) { return x.frozen === false && x.opts && x.opts.onlyOfficial === false; }),
    '重放始终非封榜并按当前 onlyOfficial 口径');
}
{
  const s = small('full', { myTeamId: 't1', myHasRecords: false });
  const rec = Recap.build(s.input);
  ok(rec.my && rec.my.hasRecords === false && rec.my.rankTrack.length === 0 && rec.my.rank === 1,
    '有真实行但无我的记录：rank 照常、rankTrack 为空');
  const s2 = small('full', { myTeamId: 't4', myHasRecords: true });
  const rec2 = Recap.build(s2.input);
  ok(rec2.my && rec2.my.rankTrack.length === 0, 'hasRecords 为真但没有 AC 格：不生成可比较名次序列');
  const s3 = small('full', { myTeamId: 'missing', myHasRecords: true });
  const rec3 = Recap.build(s3.input);
  ok(rec3.my && rec3.my.teamId === 'missing' && rec3.my.rank === null && rec3.my.solved === null && rec3.my.penalty === null && rec3.my.name === null,
    '我的队伍不在当前 standings 时字段为 null，不编造名次', rec3.my);
  const s4 = small('full', { onlyOfficial: true, myTeamId: 't1', myHasRecords: true });
  let officialOpt = null;
  const rec4 = Recap.build(Object.assign({}, s4.input, {
    computeStandings: function (view, elapsed, frozen, opts) { officialOpt = opts; return VP.computeStandings(view, elapsed, frozen, opts); }
  }));
  ok(officialOpt && officialOpt.onlyOfficial === true && rec4.my && rec4.my.rankTrack.length > 0 &&
    rec4.my.rankTrack[rec4.my.rankTrack.length - 1].rank === rec4.my.rank,
    '只看正式队伍时名次序列用同一 onlyOfficial 口径，末样本等于当前名次', [officialOpt, rec4.my]);
}

console.log('— firstMap 的 0 与并列 —');
{
  const s = small('full', { myTeamId: null });
  const standings = {
    rows: s.standings.rows, total: s.standings.total, medals: s.standings.medals,
    firstMap: new Map([[0, 0], [1, 1500000]])
  };
  const rec = Recap.build({
    finished: true, standings: standings, view: s.view, elapsedMs: s.elapsedMs,
    myTeamId: null, myHasRecords: false, onlyOfficial: false
  });
  ok(rec.problems[0].firstAcAtMs === 0, 'firstAcAtMs=0 是合法首次 AC，不受 falsy 影响');
  ok(rec.slowestFirstAc && rec.slowestFirstAc.index === 1 && rec.slowestFirstAc.atMs === 1500000, '最慢首次 AC 正常选最大时刻');
  const tie = {
    rows: s.standings.rows, total: s.standings.total, medals: s.standings.medals,
    firstMap: new Map([[0, 1500000], [1, 1500000]])
  };
  const recTie = Recap.build({
    finished: true, standings: tie, view: s.view, elapsedMs: s.elapsedMs,
    myTeamId: null, myHasRecords: false, onlyOfficial: false
  });
  ok(recTie.slowestFirstAc.index === 0, '最慢首次 AC 并列时按题索引取较小者');
}

console.log('— CE 截止时刻 —');
{
  const s = small('full', { elapsedMs: 660000 });
  const rec = Recap.build(s.input);
  ok(rec.ceCount === 1 && rec.problems[0].ceCount === 1 && rec.problems[1].ceCount === 0,
    '只统计 r.t <= elapsedMs 的 CE；尚未到时刻的 CE 不计', [rec.ceCount, rec.problems.map(function (p) { return p.ceCount; })]);
  ok(rec.problems[0].failedCount === 3, 'CE 不增加 attempts：截止时刻前 A 题只有 t1/t3/t4 的三格失败',
    rec.problems[0].failedCount);
}

console.log('— 手动/QOJ 记录与导入混合 —');
{
  const ds = nanjingDs();
  ds.myTeam = { id: VP.ME_ID, name: '我的训练者', org: '本机', official: true, custom: true };
  ds.myRuns = [
    { id: 'm1', teamId: VP.ME_ID, p: 0, t: 600000, realTs: 600000, st: 'AC', raw: 'AC', manual: true, origin: 'manual' },
    { id: 'm2', teamId: VP.ME_ID, p: 0, t: 650000, realTs: 650000, st: 'CE', raw: 'CE', manual: true, origin: 'manual' },
    { id: 'm3', teamId: VP.ME_ID, p: 1, t: 700000, realTs: 700000, st: 'WA', raw: 'WA', manual: true, origin: 'manual' },
    { id: 'm4', teamId: VP.ME_ID, p: 1, t: 800000, realTs: 800000, st: 'AC', raw: 'AC', manual: true, origin: 'manual' }
  ];
  const view = VP.buildView(ds, '3h');
  const standings = VP.computeStandings(view, view.virtualDuration, false, { onlyOfficial: false });
  const before = JSON.stringify(view) + '\n' + JSON.stringify(standings) + '\n' + JSON.stringify(ds.myRuns);
  const rec = Recap.build({
    finished: true, standings: standings, view: view, elapsedMs: view.virtualDuration,
    myTeamId: VP.ME_ID, myHasRecords: true, onlyOfficial: false
  });
  checkCoreInvariants('manual mix 3h', rec, standings, view, view.virtualDuration);
  ok(rec.my && rec.my.hasRecords === true && rec.my.solved === 2 && rec.my.penalty === 43,
    '手动 AC 用当前钟面分钟入总罚时，混合口径不变量仍成立', rec.my);
  ok(rec.my.rankTrack.length >= 2 && rec.my.rankTrack.every(function (x, i, a) { return i === 0 || x.rank !== a[i - 1].rank; }) &&
    rec.my.rankTrack[rec.my.rankTrack.length - 1].rank === rec.my.rank, '混合记录的名次序列去相邻重复并以当前 rank 收尾', rec.my.rankTrack);
  ok(rec.ceCount >= 1 && JSON.stringify(view) + '\n' + JSON.stringify(standings) + '\n' + JSON.stringify(ds.myRuns) === before,
    '混合构建不改 view/standings/手动记录');
}

console.log('— 边界与前置 —');
{
  const s = small('full');
  ok(Recap.build(Object.assign({}, s.input, { finished: false })) === null, '未结束返回 null');
  ok(Recap.build(Object.assign({}, s.input, { standings: null })) === null, '无 standings 返回 null');
  ok(Recap.build(Object.assign({}, s.input, { view: null })) === null, '无 view 返回 null');
  ok(Recap.build(Object.assign({}, s.input, { standings: { rows: [], firstMap: new Map() } })) === null, 'standings 无行返回 null');
  const emptyDs = VP.buildDataset({ config: smallConfig, teams: smallTeams, runs: [] });
  const emptyView = VP.buildView(emptyDs, 'full');
  const emptyStand = VP.computeStandings(emptyView, emptyView.virtualDuration, false);
  const emptyRec = Recap.build({
    finished: true, standings: emptyStand, view: emptyView, elapsedMs: emptyView.virtualDuration,
    myTeamId: null, myHasRecords: false, onlyOfficial: false
  });
  ok(!!emptyRec && emptyRec.empty === true && emptyRec.totalSolved === 0 && emptyRec.totalPenalty === 0 &&
    emptyRec.threeHourPenalty === 0 && emptyRec.ceCount === 0 && emptyRec.problems.every(function (p) { return p.firstAcAtMs === null; }),
    '有队伍但无提交：返回 empty=true 的全零模型，不编造首次 AC');
  const fakeEmpty = Recap.build({
    finished: true, standings: { rows: [], firstMap: new Map() }, view: emptyView,
    elapsedMs: 0, myTeamId: null, myHasRecords: false, onlyOfficial: false
  });
  ok(fakeEmpty === null, '无行不显示假摘要');
}

console.log(failed ? ('\n失败 ' + failed + ' 项') : '\n全部通过 ✓');
process.exit(failed ? 1 : 0);
