/* VPTrainingBar.derive 纯派生回归：优先级、计数与输入只读。 */
'use strict';
const TB = require('../assets/trainingbar.js');

let failed = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failed++; console.log('  ✗ ' + msg + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function input(overrides) {
  return Object.assign({
    hasTeam: true, teamName: '我', myRow: { rank: 12, solved: 4, penalty: 231 },
    finished: false, hasEditorial: false, jobs: []
  }, overrides || {});
}
function todos(jobs, finished, hasEditorial) {
  return TB.derive(input({ jobs: jobs, finished: !!finished, hasEditorial: !!hasEditorial })).todo;
}
function deepFreeze(o) {
  if (!o || typeof o !== 'object') return o;
  Object.freeze(o);
  Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
  return o;
}

console.log('— 基本字段 —');
{
  const r = TB.derive(input());
  ok(r.teamName === '我', '有队伍时保留队名');
  ok(r.rank === 12 && r.solved === 4 && r.penalty === 231, '名次/过题/罚时原样取 myRow');
  ok(r.todo.kind === 'record' && r.todo.label === '记录提交', '无待办时回到记录提交');
  const noTeam = TB.derive(input({ hasTeam: false, teamName: '残留名', myRow: { rank: 1, solved: 9, penalty: 1 }, jobs: [{ state: 'needs_review' }] }));
  ok(noTeam.teamName === '未设置我的队伍' && noTeam.rank === null && noTeam.solved === null && noTeam.penalty === null,
    '无我的队伍时队名是未设置，成绩字段为 null，不露假 0');
  ok(noTeam.todo.kind === 'setup' && noTeam.todo.label === '设置我的队伍', '无我的队伍拥有最高待办优先级');
  const noRow = TB.derive(input({ myRow: null }));
  ok(noRow.teamName === '我' && noRow.rank === null && noRow.solved === null && noRow.penalty === null, '有队伍无当前行仍不编造数字');
  const zero = TB.derive(input({ myRow: { rank: 0, solved: 0, penalty: 0 } }));
  ok(zero.rank === 0 && zero.solved === 0 && zero.penalty === 0, '0 名次/0 过/0 罚是真实值，不变成 null');
  ok(TB.derive(input({ teamName: '', myRow: null })).teamName === '我', '空队名有稳定回退');
  ok(TB.derive(input({ jobs: undefined })).todo.kind === 'record', 'jobs 缺失不抛错');
}

console.log('— 待办优先级与计数 —');
{
  ok(todos([{ state: 'needs_review' }, { state: 'submit_error' }, { state: 'prepared' }, { state: 'polling' }]).label === '待核对 2',
    'needs_review + submit_error 合并为待核对 N');
  ok(todos([{ state: 'prepared' }, { state: 'prepared' }, { state: 'prepared' }]).kind === 'submitting' &&
    todos([{ state: 'prepared' }, { state: 'prepared' }, { state: 'prepared' }]).label === '提交中 3',
    'prepared 合计为提交中 N');
  ok(todos([{ state: 'retry_wait' }, { state: 'retry_wait' }]).kind === 'retry' &&
    todos([{ state: 'retry_wait' }, { state: 'retry_wait' }]).label === '暂时查不到 2', 'retry_wait 显示暂时查不到 N');
  ok(todos([{ state: 'polling' }, { state: 'polling' }, { state: 'polling' }, { state: 'polling' }]).label === '评测中 4',
    'polling 合计为评测中 N');
  ok(todos([{ state: 'polling' }, { state: 'retry_wait' }]).kind === 'retry', 'retry 优先于 judging');
  ok(todos([{ state: 'retry_wait' }, { state: 'prepared' }]).kind === 'submitting', 'submitting 优先于 retry');
  ok(todos([{ state: 'prepared' }, { state: 'needs_review' }]).kind === 'review', 'review 优先于 submitting');
  ok(todos([{ state: 'polling' }, { state: 'unknown' }], true, true).kind === 'judging', 'judging 仍是最高业务待办（不再有题解待办）');
  ok(todos([], true, true).kind === 'record' && todos([], true, true).label === '记录提交',
    '已结束且题解可见时训练条也不出题解按钮（题解只在复盘留一个入口）');
  ok(todos([], false, true).kind === 'record', '未结束时不出现题解待办');
  ok(todos([], true, false).kind === 'record', '题解不可见时回退到记录提交');
  ok(todos([{ state: 'weird-state' }], false, false).kind === 'record', '未知任务状态不计入');
  const noTeam = TB.derive(input({ hasTeam: false, jobs: [{ state: 'needs_review' }], finished: true, hasEditorial: true }));
  ok(noTeam.todo.kind === 'setup', 'setup 始终最先');
}

console.log('— 输入只读 —');
{
  const sample = input({
    myRow: { rank: 3, solved: 2, penalty: 44 },
    jobs: [{ state: 'polling', jobId: 'a' }, { state: 'needs_review', jobId: 'b' }, { state: 'prepared', jobId: 'c' }],
    finished: true, hasEditorial: true
  });
  deepFreeze(sample);
  const before = JSON.stringify(sample);
  let result = null;
  try { result = TB.derive(sample); } catch (e) { result = { error: e.message }; }
  ok(!result.error, 'derive 不写冻结的输入', result.error);
  ok(JSON.stringify(sample) === before, '输入 JSON 前后完全一致');
  ok(result && result.todo.kind === 'review' && result.todo.count === 1, '冻结输入仍按优先级得到结果');
}

console.log(failed ? ('\n失败 ' + failed + ' 项') : '\n全部通过 ✓');
process.exit(failed ? 1 : 0);
