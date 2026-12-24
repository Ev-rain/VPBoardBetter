'use strict';
const assert = require('assert');
const L = require('../assets/contest-linker.js');

function ok(cond, msg) { assert.ok(cond, msg); console.log('  ✓ ' + msg); }
function hasNoOldShape(o) {
  const text = JSON.stringify(o);
  return !/recommended|alternativeOnly|"score"/.test(text);
}
function position(list, id) { return list.findIndex(x => String(x.id) === String(id)); }

const variants = require('../assets/qoj-variants.json').rows.map(([id, title, version, start]) => ({ id, title, version, start }));

// 1. 新返回结构与唯一强匹配
let r = L.resolve({ name: 'ICPC 2025 南京区域赛', path: 'icpc/50th/nanjing', start: '2025-05-18' }, [
  { id: '100', title: 'ICPC 2025 Nanjing Regional Contest', start: '2025-05-18 09:00:00' },
  { id: '101', title: 'ICPC 2025 Shanghai Regional Contest', start: '2025-05-18 09:00:00' },
  { id: '102', title: 'ICPC 2024 Nanjing Regional Contest', start: '2024-05-18 09:00:00' }
], 2);
assert.deepStrictEqual(Object.keys(r).sort(), ['best', 'fallbacks', 'status']);
ok(r.status === 'matched' && r.best && r.best.id === '100', '唯一官方强匹配成为 best');
ok(typeof r.best.evidence === 'string' && r.best.evidence.length > 0, 'best 带可读证据');
ok(hasNoOldShape(r), '结果不包含 recommended / alternativeOnly / score');
ok(r.fallbacks.length <= 2 && !r.fallbacks.some(x => x.id === '100'), '备选数量受 limit 限制且不重复 best');

// 2. 武汉：官方版本优先，同城 UCup 只能当模糊结果
const wuhan = {
  name: '「华为杯」第 51 届 ICPC 国际大学生程序设计竞赛区域赛武汉站 - 正式赛',
  en: 'The 2026 ICPC Asia Wuhan Regional Contest',
  path: 'icpc/51st/wuhan', start: '2026-11-01'
};
const mirror = { id: '4694', version: '', title: 'The 5th Universal Cup. Stage 7: Grand Prix of Wuhan' };
r = L.resolve(wuhan, variants.concat([mirror]));
ok(r.status === 'matched' && r.best.id === '4694' && r.best.version === '1', '武汉站选官方版本 v=1');
ok(/2026 ICPC Asia Wuhan Regional Contest/.test(r.best.title), '武汉站显示官方标题而不是 UCup 标题');
r = L.resolve(wuhan, [mirror]);
ok(r.best === null && r.status !== 'matched', '只有 UCup 声明不能自动推荐');
ok(r.fallbacks.some(x => x.id === '4694' && x.version === ''), 'UCup 声明仍进入模糊候选');

// 3. 长标题：UCup / Petrozavodsk 与官方名拼在同一版本
const hongkong = { name: '第 50 届 ICPC 国际大学生程序设计竞赛区域赛香港站 - 正式赛', path: 'icpc/50th/hongkong', start: '2025-11-16' };
const longTitle = 'Petrozavodsk Winter 2026. Day 2. Grand Prix of Hong Kong The 2025 ICPC Asia Hong Kong Regional Contest';
r = L.resolve(hongkong, [{ id: '900', version: '7', title: longTitle, titles: [longTitle] }]);
ok(r.status === 'matched' && r.best.id === '900' && r.best.version === '7', '长标题能取出官方赛事身份');
ok(r.best.title === 'The 2025 ICPC Asia Hong Kong Regional Contest', '长标题展示命中的官方声明');
const wrapped = 'The 3rd Universal Cup Finals. The 2025 ICPC Asia Hong Kong Regional Contest (The 4th Universal Cup. Stage 14: Grand Prix of Hong Kong)';
r = L.resolve(hongkong, [{ id: '901', version: '', title: wrapped, titles: [wrapped] }]);
ok(r.status === 'matched' && r.best.id === '901', 'UCup Finals 等系列词不污染官方赛事类别');

// 4. 同编号不同 version 可以是不同赛事，必须按 version 命中
r = L.resolve({ name: '2026 年江苏省大学生程序设计竞赛 - 正式赛', path: 'provincial-contest/2026/jiangsu', start: '2026-05-17' }, variants);
ok(r.status === 'matched' && r.best.id === '3756' && r.best.version === '', '2026 江苏赛选 #3756 默认版本');
ok(/Jiangsu/.test(r.best.title), '江苏赛不会拿广东版本');
r = L.resolve({ name: '2026 年广东省大学生程序设计竞赛 - 正式赛', path: 'provincial-contest/2026/guangdong', start: '2026-05-17' }, variants);
ok(r.status === 'matched' && r.best.id === '3756' && r.best.version === '1', '2026 广东赛选 #3756 v=1');
ok(/Guangdong/.test(r.best.title), '广东赛不会拿江苏版本');

// 5. 省赛届次独立于 ICPC/CCPC 主系列，不能把第八届换算成 2022 年
r = L.resolve({ name: '第 8 届 CCPC 河南省大学生程序设计竞赛 - 正式赛', path: 'provincial-contest/2026/henan' }, variants);
ok(r.status === 'matched' && r.best.id === '3935', '省赛用独立届次匹配（第八届 -> #3935）');
r = L.resolve({ name: '第 7 届 CCPC 河南省大学生程序设计竞赛 - 正式赛', path: 'provincial-contest/2025/henan' }, variants);
ok(r.best === null, '省赛届次不同不会错配到第八届');

// 6. 网络赛第一/第二场必须区分
const onlineRows = [
  { id: '1799', title: 'The 2024 ICPC Asia East Continent Online Contest (II)' },
  { id: '1794', title: 'The 2024 ICPC Asia East Continent Online Contest (I)' }
];
r = L.resolve({ name: 'The 2024 ICPC Asia East Continent Online Contest (I)', path: 'icpc/49th/online-qualification-1' }, onlineRows);
ok(r.status === 'matched' && r.best.id === '1794', '网络赛 (I) 选中第一场');
ok(!r.fallbacks.some(x => x.id === '1799' && x.evidence), '网络赛 (II) 不会同时成为强匹配');

// 7. 现场区域赛不能命中 Online Session / 女生专场 / 高职专场
const qingdao = { name: 'The 2018 ICPC Asia Qingdao Regional Contest', path: 'icpc/43rd/qingdao' };
r = L.resolve(qingdao, [{ id: '1187', title: 'The 2018 ICPC Asia Qingdao Regional Contest (Online Session)' }]);
ok(r.best === null, '现场区域赛不会强匹配 Online Session');
r = L.resolve(qingdao, [{ id: '1188', title: 'The 2018 ICPC Asia Qingdao Regional Contest' }]);
ok(r.status === 'matched' && r.best.id === '1188', '无 Online 标记的同名现场赛仍能命中');
r = L.resolve({ name: '第 12 届 CCPC 中国大学生程序设计竞赛 - 正式赛', path: 'ccpc/12th/xiamen' }, [
  { id: '7001', title: '第 12 届 CCPC 中国大学生程序设计竞赛女生专场 - 正式赛' },
  { id: '7002', title: '第 12 届 CCPC 中国大学生程序设计竞赛高职专场 - 正式赛' }
]);
ok(r.best === null, '普通 CCPC 不会强匹配女生或高职专场');

// 8. 歧义不自动选，两个强候选都留给人工
const duplicateA = { id: '810', title: 'The 2026 ICPC Asia Wuhan Regional Contest' };
const duplicateB = { id: '811', title: 'The 2026 ICPC Asia Wuhan Regional Contest' };
r = L.resolve(wuhan, [duplicateA, duplicateB]);
ok(r.status === 'ambiguous' && r.best === null, '两个同样强的候选不自动选');
ok(position(r.fallbacks, 810) >= 0 && position(r.fallbacks, 811) >= 0, '歧义候选全部进入 fallbacks');
ok(r.fallbacks.length === 2, '歧义时不会用编号挑一个');
r = L.resolve(wuhan, [duplicateB, duplicateA]);
ok(r.status === 'ambiguous' && r.fallbacks[0].id === '810', '歧义结果顺序稳定，不受目录顺序影响');

// 9. 可能性排序：区域、类别、赛种参与；2026 的榜单里 2023 不应进入默认列表
const rankRows = [
  { id: '5003', title: 'The 2023 ICPC Asia Wuhan Regional Contest', start: '2023-11-05' },
  { id: '5001', title: 'The 2025 ICPC Asia Wuhan Regional Contest', start: '2025-11-02' },
  { id: '5002', title: 'The 2024 ICPC Asia Wuhan Regional Contest', start: '2024-11-03' },
  { id: '5004', title: 'The 2026 ICPC Asia Shanghai Regional Contest', start: '2026-11-01' },
  { id: '5005', title: 'The 2026 CCPC Asia Wuhan Regional Contest', start: '2026-11-01' },
  { id: '5006', title: 'The 2026 ICPC China Wuhan National Invitational Contest', start: '2026-11-01' },
  { id: '5007', title: 'The 2026 ICPC Asia Seoul Regional Contest', start: '2026-11-01' },
  { id: '5008', title: 'The 2026 ICPC Asia Pacific Championship', start: '2026-11-01' }
];
r = L.resolve(wuhan, rankRows, 10);
ok(r.status === 'weak' && r.best === null, '没有强匹配时只给模糊列表，不自动推荐');
const ids = r.fallbacks.map(x => x.id);
ok(ids[0] === '5001', '同站同类型的 2025 候选可能性最高');
ok(ids.indexOf('5001') < ids.indexOf('5007'), '未知城市也不能排在同站上一年候选之前');
ok(ids.indexOf('5001') < ids.indexOf('5008'), '类型和城市都未知的赛事不能反超同站上一年候选');
ok(ids.indexOf('5002') >= 0 && ids.indexOf('5002') < ids.indexOf('5004'), '2024 同站候选排在 2026 异站候选之前');
ok(ids.indexOf('5004') >= 0 && ids.indexOf('5004') < ids.indexOf('5005'), '同年的赛站冲突低于同年的赛种冲突');
ok(ids.indexOf('5006') > 0, '同年的类别冲突候选只进入较低可能性位置');
ok(ids.indexOf('5003') === -1, '2026 榜单的 2023 候选因年份太远不进入默认列表');
r = L.resolve(wuhan, [{ id: '5003', title: 'The 2023 ICPC Asia Wuhan Regional Contest', start: '2023-11-05' }]);
ok(r.status === 'none' && r.fallbacks.length === 0, '只有太旧候选时宁可无匹配');
r = L.resolve(wuhan, [{ id: '5003', title: 'The 2023 ICPC Asia Wuhan Regional Contest', start: '2023-11-05' }], 5);
ok(hasNoOldShape(r), '模糊候选不返回概率或旧字段');

// 10. 热身赛/正赛分离
r = L.resolve({ ...wuhan, path: 'icpc/51st/wuhan-warmup', name: '第 51 届 ICPC 武汉站 - 热身赛' }, [
  { id: '9001', title: 'The 2026 ICPC Asia Wuhan Regional Contest' },
  { id: '9002', title: 'The 2026 ICPC Asia Wuhan Regional Contest, Practice' }
]);
ok(r.status === 'matched' && r.best.id === '9002', '热身赛只强匹配热身场次');

// 11. 路径与展示标题冲突时不能自动选：城市、年份、版本届次以路径为准
r = L.resolve({
  name: 'The 2026 ICPC Asia Shanghai Regional Contest',
  en: 'The 2026 ICPC Asia Shanghai Regional Contest',
  path: 'icpc/51st/wuhan', start: '2026-11-01'
}, [{ id: '9101', title: 'The 2026 ICPC Asia Shanghai Regional Contest' }]);
ok(r.best === null, '路径赛站与标题城市冲突时不自动推荐');
r = L.resolve({
  name: 'The 2025 ICPC Asia Wuhan Regional Contest',
  en: 'The 2025 ICPC Asia Wuhan Regional Contest',
  path: 'icpc/51st/wuhan', start: '2026-11-01'
}, [{ id: '9102', title: 'The 2025 ICPC Asia Wuhan Regional Contest' }]);
ok(r.best === null, '路径第 51 届对应 2026，与标题 2025 冲突时不自动推荐');
r = L.resolve({
  name: 'The 2026 ICPC Asia Shanghai Regional Contest',
  path: 'icpc/51st/wuhan', start: '2026-11-01'
}, [{ id: '9103', title: 'The 2026 ICPC Asia Shanghai Regional Contest' }]);
ok(r.best === null, '只有英文名时路径赛站也优先于展示标题');

// 12. 官方标题完全一致也必须无已知身份冲突（例如年份）
r = L.resolve({
  name: 'ICPC Asia Regional Contest', path: 'icpc/51st/wuhan', start: '2026-11-01'
}, [{ id: '9201', title: 'ICPC Asia Regional Contest', start: '2020-11-01' }]);
ok(r.best === null, '完整标题相同但已知年份冲突时不自动推荐');

// 13. 标题中有多个官方声明时必须分开解析，不能把 A 的年份和 B 的城市拼接
r = L.resolve({
  name: 'The 2025 ICPC Asia Shanghai Regional Contest',
  path: 'icpc/50th/shanghai'
}, [{ id: '9301', title: 'The 2025 ICPC Asia Wuhan Regional Contest (The 2026 ICPC Asia Shanghai Regional Contest)' }]);
ok(r.best === null, '括号中的另一场官方赛事不能与外层年份城市混配');
r = L.resolve({
  name: 'The 2026 ICPC Asia Shanghai Regional Contest', path: 'icpc/51st/shanghai'
}, [{ id: '9302', title: 'The 2025 ICPC Asia Wuhan Regional Contest | The 2026 ICPC Asia Shanghai Regional Contest' }]);
ok(r.status === 'matched' && r.best.id === '9302' && r.best.title === 'The 2026 ICPC Asia Shanghai Regional Contest', '竖线分隔的第二个官方声明可独立命中');

// 14. 英文章程序数不能被截成 "th"
r = L.resolve({
  name: '第 18 届吉林省大学生程序设计竞赛 - 正式赛', path: 'provincial-contest/2025/jilin', start: '2025-05-11'
}, [{ id: '9401', title: 'The 18th Jilin Provincial Collegiate Programming Contest (2025)' }]);
ok(r.status === 'matched' && r.best.id === '9401', '英文序数省赛标题能匹配');
ok(/^The 18th Jilin/.test(r.best.title), '英文序数标题保留 The 18th，不被截成 th');
ok(r.fallbacks.every(x => !/^th /.test(x.title)), '任何候选都不出现被截断的 th 标题');

// 15. 省份/大学生程序设计提示应在 family+site 泛化成 regional 之前识别成 provincial
r = L.resolve({
  name: 'The 2026 CCPC Jiangsu Collegiate Programming Contest', path: 'provincial-contest/2026/jiangsu', start: '2026-05-17'
}, [{ id: '9501', title: 'The 2026 CCPC Jiangsu Collegiate Programming Contest' }]);
ok(r.status === 'matched' && r.best.id === '9501', '带 CCPC 的江苏省级赛事仍识别为 provincial 并自动命中');

// 16. 当前年 UCup 系列不应排在上一年的同站官方赛事前（照常理当年相关更近）
r = L.resolve(wuhan, [
  { id: '9601', title: 'The 2025 ICPC Asia Wuhan Regional Contest', start: '2025-11-02' },
  { id: '9602', title: 'The 5th Universal Cup. Stage 7: Grand Prix of Wuhan', start: '2026-11-01' }
], 5);
ok(r.status === 'weak' && r.best === null, '无官方强匹配时只给模糊结果');
ok(r.fallbacks[0] && r.fallbacks[0].id === '9602', '当年同站的 UCup 系列排在去年官方赛事前');

console.log('比赛关联自测通过');
