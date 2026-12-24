/* 数据层单测：验证直连使用条件缓存，队伍/提交直接 res.json() 解析。
   不联网，fetch 用固定响应桩。用法：node tools/test-data.js */
'use strict';
const path = require('path');

global.window = global;
global.localStorage = {
  _v: {},
  getItem(k) { return this._v[k] || null; },
  setItem(k, v) { this._v[k] = String(v); },
  removeItem(k) { delete this._v[k]; }
};

const config = {
  contest_name: 'Test Contest',
  start_time: 1762651800000,
  end_time: 1762669800000,
  penalty: 1200,
  frozen_time: 3600,
  problems: ['A', 'B']
};
const teams = { t1: { team_id: 't1', name: 'Alpha', official: true } };
const runs = [
  { team_id: 't1', problem_id: 0, timestamp: 300000, status: 'correct' },
  { team_id: 't1', problem_id: 1, timestamp: 600000, status: 'incorrect' }
];

const calls = [];
global.fetch = function (url, opts) {
  const body = String(url).endsWith('config.json') ? config
    : String(url).endsWith('team.json') ? teams
      : runs;
  const rec = {
    url: String(url),
    opts: opts || {},
    usedJson: false,
    usedText: false,
    ok: true,
    json() { rec.usedJson = true; return Promise.resolve(body); },
    text() { rec.usedText = true; return Promise.resolve(JSON.stringify(body)); }
  };
  calls.push(rec);
  return Promise.resolve(rec);
};

let failures = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failures++; console.log('  ✗ ' + msg + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

require(path.join(__dirname, '..', 'assets', 'data.js'));

(async function () {
  console.log('— 在线直连 —');
  const res = await global.Data.loadOnline('https://board.xcpcio.com/data/icpc/50th/nanjing/');
  ok(res && res.config && res.config.contest_name === 'Test Contest', '返回 config');
  ok(res.teams && res.teams.t1 && res.teams.t1.name === 'Alpha', '返回 team.json');
  ok(Array.isArray(res.runs) && res.runs.length === 2, '返回 run.json');

  const configCall = calls.find(c => c.url.endsWith('config.json'));
  const teamCall = calls.find(c => c.url.endsWith('team.json'));
  const runCall = calls.find(c => c.url.endsWith('run.json'));
  ok(configCall && configCall.opts.cache === 'no-cache', 'config.json 使用 no-cache 条件缓存');
  ok(teamCall && teamCall.opts.cache === 'no-cache', 'team.json 使用 no-cache 条件缓存');
  ok(runCall && runCall.opts.cache === 'no-cache', 'run.json 使用 no-cache 条件缓存');
  ok(teamCall && teamCall.usedJson && !teamCall.usedText, 'team.json 直接解析，不驻留文本');
  ok(runCall && runCall.usedJson && !runCall.usedText, 'run.json 直接解析，不驻留文本');
  ok(configCall && configCall.usedText, 'config.json 仍走文本兜底');
  ok(configCall.url === 'https://board-data.xcpcio.com/data/icpc/50th/nanjing/config.json', '旧数据链接迁移到官方数据域名');

  console.log('— 官方分享链接与比赛路径 —');
  const key = 'icpc/51st/wuhan';
  const primary = 'https://board-data.xcpcio.com/data/' + key + '/';
  const mirror = 'https://xcpcio.github.io/board-data/data/' + key + '/';
  const shareLinks = [
    key, '/' + key + '/', 'https://board.xcpcio.com/' + key + '?lang=zh-CN#standings',
    'https://board.xcpcio.com/#/' + key, 'https://xcpcio.com/zh/board/' + key + '/',
    'xcpcio.com/board/' + key, primary + 'config.json?v=1', mirror + 'run.json'
  ];
  ok(shareLinks.every(link => Data.boardPath(link) === key &&
    Data.candidateBases(link).join() === [primary, mirror].join()), '官网、分享、历史链接指向同一场比赛');
  ok(!Data.boardPath('武汉') && !Data.boardPath('ICPC 51') && !Data.boardPath('https://qoj.ac/contest/12'),
    '搜索词和其他站点的链接不会误判为榜单路径');

  console.log('— 启动器跨域代理与学校表 —');
  Data.serverInfo.checked = Data.serverInfo.available = true;
  const seen = [];
  const idTeam = { id: 'A', name: 'Alpha', organization_id: '5' };
  const modernConfig = { ...config, organizations: { url: 'organizations.json' } };
  const body = { 'config.json': modernConfig, 'team.json': [idTeam],
    'run.json': runs, 'organizations.json': [{ id: 5, name: '武汉大学' }] };
  global.fetch = async function (url, opts) {
    const target = new URL(url, 'http://localhost').searchParams.get('url');
    seen.push({ url, target, cache: opts.cache });
    const result = body[target.split('/').pop()];
    return { ok: true, json: async () => result, text: async () => JSON.stringify(result) };
  };
  const modern = await Data.loadOnline(key);
  ok(seen.length === 4 && seen.every(s => s.url.startsWith('/api/proxy?') &&
    s.target.startsWith(primary) && s.cache === 'default'), '启动器优先使用代理，允许复用代理的有效缓存');
  ok(modern.viaProxy && modern.source === primary && modern.input === key && modern.teams[0].organization === '武汉大学',
    '武汉站按组织 ID 补齐学校，最近比赛保留简短路径');

  console.log('— 备用站点与热身赛 —');
  global.fetch = async function (url) {
    if (!url.startsWith(mirror) || url.endsWith('team.json')) return { ok: false, status: 404 };
    return { ok: true, json: async () => runs, text: async () => JSON.stringify(config) };
  };
  const fallback = await Data.loadOnline(key);
  ok(fallback.source === mirror && !fallback.viaProxy && fallback.warned && fallback.teams[0].id === 't1',
    '主站无法访问时自动尝试备用站，缺队伍表时按提交恢复队伍');

  console.log('— 文件识别 —');
  ok(global.Data.classifyJson([{ problem_id: 0, team_id: 't1', result: 'ACCEPTED', timestamp: 1 }]) === 'runs',
    '只带 result 的提交仍识别为 runs');
  ok(global.Data.classifyJson([{ problem_id: 0, team_id: 't1', status: 'correct', timestamp: 1 }]) === 'runs',
    '带 status 的提交识别为 runs');
  ok(global.Data.classifyJson([{ team_id: 't1', name: 'Alpha' }]) === 'teams', '队伍文件识别为 teams');

  console.log(failures ? '\n失败 ' + failures + ' 项' : '\n全部通过 ✓');
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
