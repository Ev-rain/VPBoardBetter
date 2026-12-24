/* 零依赖回归总入口：逐组启动，保留原始输出；任何一组失败都让整轮失败。 */
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');
const tests = ['test-core.js', 'test-data.js', 'test-curve.js', 'test-records.js', 'test-contest-linker.js', 'test-editorial.js', 'test-performance-contract.js', 'test-app.js', 'test-ui.js', 'test-static.js',
  'test-trainingbar.js', 'test-recap.js', 'test-notice.js'];
let failed = 0;
for (const name of tests) {
  console.log('\n===== ' + name + ' =====');
  const r = spawnSync(process.execPath, [path.join(__dirname, name)], { stdio: 'inherit', cwd: path.join(__dirname, '..') });
  if (r.error || r.status !== 0) {
    failed++;
    console.error('FAILED: ' + name + (r.error ? ' (' + r.error.message + ')' : ' (exit ' + r.status + ')'));
  }
}
console.log('\n' + (failed ? '回归失败：' + failed + ' 组' : '全部回归通过：' + tests.length + ' 组'));
process.exit(failed ? 1 : 0);
