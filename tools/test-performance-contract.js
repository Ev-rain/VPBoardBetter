'use strict';
const assert = require('assert');
const fs = require('fs');
const app = fs.readFileSync(require.resolve('../assets/app.js'), 'utf8');
const worker = fs.readFileSync(require.resolve('../assets/standings-worker.js'), 'utf8');
function ok(condition, message) { assert.ok(condition, message); console.log('  ✓ ' + message); }

ok(worker.includes("msg.type === 'init'") && worker.includes("msg.type === 'compute'"), 'Worker 具备初始化与计算消息');
ok(worker.includes('VP.computeStandings'), '榜单计算在 Worker 中执行');
ok(app.includes('standingsWorkerLatest') && app.includes('msg.requestId !== state.standingsWorkerLatest'), '主线程按请求序号丢弃旧榜单');
ok(app.includes('seekTo(state.dragPreviewMs, { preview: true })'), '时间轴拖动使用预览路径');
ok(app.includes("type: 'compute', requestId"), '释放或点击后才提交 Worker 计算');
ok(app.includes("document.documentElement.dataset.ready = '1'"), '首个榜单快照后标记页面就绪');
ok(worker.includes("msg.type === 'update'") && app.includes("type: 'update', mode: state.mode") &&
  (app.match(/dataset: workerDataset\(\)/g)||[]).length === 1, '切换模式和记录成绩时仅传增量，不重发完整数据');
console.log('性能契约自测通过');
