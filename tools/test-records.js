/* 新增领域规则回归：比赛身份、手动时间、旧记录迁移、QOJ 结果分类。 */
'use strict';
const assert = require('assert');
const VP = require('../assets/core.js');
let R;
try { R = require('../assets/records.js'); }
catch (e) { console.error('records.js 尚未实现：' + e.message); process.exit(1); }

let failed = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failed++; console.log('  ✗ ' + msg + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}
async function throwsCode(fn, code, msg) {
  let got = null;
  try { await fn(); } catch (e) { got = e.code || e.message; }
  ok(got === code, msg, got);
}

(async function () {
  console.log('— 规范序列化与比赛身份 —');
  ok(R.canonicalJson({ b: 1, a: { y: 2, x: 1 } }) === '{"a":{"x":1,"y":2},"b":1}', '键顺序固定且递归排序');

  const config = {
    contest_name: '测试站', start_time: 1760000000000, end_time: 1760018000000,
    penalty: 1200, frozen_time: 3600, medal: { gold: 1, silver: 2, bronze: 3 },
    problems: [{ id: '1', label: 'A', title: '第一题', color: '#f00' }, { id: '2', label: 'B', title: '第二题', color: '#0f0' }]
  };
  const teams = [
    { id: 't1', name: '甲队', organization: '甲校', members: [], group: ['official'] },
    { id: 't2', name: '乙队', organization: '乙校', members: [], group: ['official'] }
  ];
  const mk = (overrides) => VP.buildDataset(Object.assign({ config, teams, runs: [] }, overrides));
  const d1 = mk({});
  const same = JSON.parse(JSON.stringify(d1));
  same.problems[0].color = '#00f';
  same.teams[1].name = '改过队名的乙队';
  const d2 = mk({ config: Object.assign({}, config, { logo: 'x.png' }), teams: same.teams });
  const k1 = await R.contestKey(d1), k2 = await R.contestKey(d2);
  ok(/^c2:[0-9a-f]{32}$/.test(k1), '身份为 c2 + 32 位摘要', k1);
  ok(k1 === k2, '换颜色/队名/logo 不改比赛身份');

  const changed = JSON.parse(JSON.stringify(config));
  changed.problems[1].title = '另一道题';
  ok(await R.contestKey(mk({ config: changed })) !== k1, '题目语义不同则身份不同');
  const noStart = JSON.parse(JSON.stringify(config));
  delete noStart.start_time; delete noStart.end_time;
  const dNo1 = mk({ config: noStart });
  const dNo2 = VP.buildDataset({ config: noStart, teams: teams.slice(0, 1), runs: [] });
  ok(await R.contestKey(dNo1) !== await R.contestKey(dNo2), '缺开赛时间时由队伍集合降低碰撞');
  ok(await R.contestKey(mk({})) === k1, '同一数据重复计算结果稳定');

  console.log('— 手动提交时间 —');
  const limit = 3 * 3600 * 1000;
  ok(R.parseManualTime('160', limit).ms === 9600000, '整数分钟直接录成榜单时钟毫秒');
  ok(R.parseManualTime('0', limit).ms === 0, '0 分钟合法');
  for (const bad of ['', '5.5', '160:00', '1:05:09', '5:90', '-1', '300']) {
    let err = null;
    try { R.parseManualTime(bad, limit); } catch (e) { err = e; }
    ok(!!err && err.code === 'INVALID_TIME', '拒绝非整数分钟或超范围时间：' + JSON.stringify(bad));
  }

  console.log('— QOJ 结果分类与退避 —');
  ok(R.classifyQojVerdict('Accepted') === 'AC', 'Accepted → AC');
  ok(R.classifyQojVerdict('Compilation Error') === 'CE', 'Compilation Error → CE');
  ok(R.classifyQojVerdict('Time Limit Exceeded') === 'WA', '明确非 AC 终态 → 一次失败');
  for (const unknown of ['Judging', 'Waiting', 'Compiling', '', '无法识别']) {
    ok(R.classifyQojVerdict(unknown) === null, '未知/未完成不冒充失败：' + JSON.stringify(unknown));
  }
  ok(R.retryDelay(1) === 2000 && R.retryDelay(2) === 4000 && R.retryDelay(3) === 8000 &&
    R.retryDelay(4) === 15000 && R.retryDelay(9) === 30000, '重试间隔按 2/4/8/15/30 秒封顶');

  console.log('— 旧数据迁移 —');
  const old = {
    team: { id: VP.ME_ID, name: '我', org: '本机', custom: true, official: true, unofficial: false },
    runs: [
      { teamId: '__me__', p: 0, t: 600000, realTs: 600000, st: 'AC', raw: 'AC', manual: true },
      { teamId: '__me__', p: 1, t: 700000, realTs: 700000, st: 'WA', raw: 'WA', manual: true, note: 'QOJ #123' },
      { teamId: '__me__', p: 99, t: 800000, realTs: 800000, st: 'AC', raw: 'AC', manual: true }
    ]
  };
  const migrated = R.migrateLegacyRecord(old, 'c2:0123456789abcdef0123456789abcdef', 13, 18000000);
  ok(migrated && migrated.record.runs.length === 2, '坏题号记录不迁入', migrated);
  ok(migrated.record.runs.every(r => r.id && r.origin && r.teamId === '__me__'), '迁移记录补齐稳定 ID/origin/归属');
  ok(migrated.record.runs[1].origin === 'qoj' && migrated.record.runs[1].submissionId === '123', 'QOJ 旧记录保留 submissionId 以便幂等');
  const real = JSON.parse(JSON.stringify(old)); real.team = { id: 'real-team', name: '真实队', custom: false, official: true };
  const skipped = R.migrateLegacyRecord(real, 'c2:0123456789abcdef0123456789abcdef', 13, 18000000);
  ok(skipped && skipped.skipped === 'real-team', '旧版选中真实队的记录不冒充独立训练者');
  ok(R.hasSubmission([{ submissionId: '123' }], '123') === true, '同一 submissionId 可判重');
  ok(R.hasSubmission([{ submissionId: '124', origin: 'manual' }], '123') === false, '不同编号不误判');

  console.log('— 封榜期自己的记录 —');
  const myTeam = { id: VP.ME_ID, name: '我', org: '本机', custom: true, official: true, unofficial: false, members: [], coaches: [] };
  const dsFreeze = VP.buildDataset({
    config, teams, runs: [{ team_id: 't1', problem_id: '1', timestamp: 250 * 60000, status: 'correct' }]
  });
  const myRun = { teamId: VP.ME_ID, p: 0, t: 150 * 60000, st: 'AC', raw: 'AC', manual: true, origin: 'manual' };
  const vFreeze = VP.buildView(Object.assign({}, dsFreeze, { myTeam, myRuns: [myRun] }), '3h');
  const freezeBoard = VP.computeStandings(vFreeze, 150 * 60000, true);
  const mine = freezeBoard.rows.find(r => r.team.id === VP.ME_ID);
  const other = freezeBoard.rows.find(r => r.team.id === 't1');
  ok(vFreeze.freezeStart === 144 * 60000, '3 小时模式 144 分钟进入封榜', vFreeze.freezeStart / 60000);
  ok(mine.cells[0].state === 'AC' && mine.solved === 1 && mine.penalty === 150, '封榜期自己的 AC 仍可见并计入', mine);
  ok(other.cells[0].state === 'FZ', '别人的封榜期结果仍然隐藏', other.cells[0]);

  console.log(failed ? '\n失败 ' + failed + ' 项' : '\n全部通过 ✓');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
