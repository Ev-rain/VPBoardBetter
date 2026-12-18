/* VPNotices 纯队列回归：假时钟/计时器，无真实等待、无 DOM。 */
'use strict';
const path = require('path');
const Notices = require('../assets/notice.js');

let failed = 0;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failed++; console.log('  ✗ ' + msg + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

function harness() {
  let now = 10000, seq = 0, timerSeq = 0;
  const timers = new Map();
  let changes = 0;
  const center = Notices.create({
    now: function () { return now; },
    setTimeout: function (fn, ms) {
      const id = ++timerSeq;
      timers.set(id, { fn: fn, due: now + Math.max(0, ms) });
      return id;
    },
    clearTimeout: function (id) { timers.delete(id); },
    onChange: function () { changes++; }
  });
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      let pickId = null, pick = null;
      timers.forEach(function (t, id) {
        if (t.due <= end && (!pick || t.due < pick.due || (t.due === pick.due && id < pickId))) {
          pickId = id; pick = t;
        }
      });
      if (!pick) break;
      timers.delete(pickId);
      now = pick.due;
      pick.fn();
    }
    now = end;
  }
  function push(input) { seq++; return center.push(input); }
  return { center, advance, push, timers, changes: function () { return changes; }, now: function () { return now; } };
}

console.log('— 默认 TTL 与去重 —');
{
  const h = harness();
  const a = h.push({ kind: 'ok', text: '已保存' });
  h.advance(3199);
  ok(h.center.active().length === 1 && h.center.active()[0].id === a, 'ok 在 3.2 秒内仍可见');
  h.advance(1);
  ok(h.center.active().length === 0, 'ok 到 3.2 秒自动消失');
  const e = h.push({ kind: 'error', text: '写盘失败' });
  h.advance(5999);
  ok(h.center.active().length === 1, 'error 6 秒内仍可见');
  h.advance(1);
  ok(h.center.active().length === 0, 'error 到 6 秒自动消失');
  ok(h.changes() >= 4, '入队/合并/到期触发 onChange');
  const p = h.push({ kind: 'error', text: '常驻错误', ttlMs: 0 });
  h.advance(24 * 3600 * 1000);
  ok(h.center.active().length === 1 && h.center.active()[0].id === p, 'ttlMs:0 不自动消失');
  h.center.dismiss(p);
  ok(h.center.active().length === 0, 'dismiss 可关闭常驻通知');
}
{
  const h = harness();
  const a = h.push({ kind: 'info', text: '同文' });
  h.advance(3000);
  const b = h.push({ kind: 'info', text: '同文' });
  ok(a === b && h.center.active().length === 1, '未传 key 时按 kind + 文本同文去重');
  h.advance(3199);
  ok(h.center.active().length === 1, '同文再次 push 重置到期时间');
  h.advance(1);
  ok(h.center.active().length === 0, '重置后的 3.2 秒到期');
  const first = h.push({ kind: 'error', key: 'storage-error', text: '未保存', ttlMs: 0 });
  const second = h.push({ kind: 'error', key: 'storage-error', text: '仍未保存，请检查空间', ttlMs: 0 });
  ok(first === second && h.center.active().length === 1 && h.center.active()[0].text.indexOf('请检查') >= 0,
    '同 key 更新文本但不新增通知');
  h.center.dismiss(first);
  ok(h.center.active().length === 0, '合并后的 id 可 dismiss');
}

console.log('— 普通通知上限与 FIFO —');
{
  const h = harness();
  const a = h.push({ kind: 'ok', text: 'A', ttlMs: 1000 });
  const b = h.push({ kind: 'ok', text: 'B', ttlMs: 5000 });
  const c = h.push({ kind: 'ok', text: 'C', ttlMs: 1000 });
  ok(h.center.active().map(function (x) { return x.id; }).join(',') === [a, b].join(','), '普通通知最多同时显示两条');
  h.advance(1000);
  const nowActive = h.center.active();
  ok(nowActive.length === 2 && nowActive[0].id === b && nowActive[1].id === c, '前一条到期后 FIFO 补位');
  h.advance(999);
  ok(h.center.active().some(function (x) { return x.id === c; }), '排队期间不消耗 TTL，补位后从显示时计时');
  h.advance(1);
  ok(h.center.active().map(function (x) { return x.id; }).join(',') === String(b), '补位条目按自身 TTL 到期');
  h.advance(4000);
  ok(h.center.active().length === 0, '最后一条按自身 TTL 到期');
}
{
  const h = harness();
  const a = h.push({ kind: 'info', text: 'A', ttlMs: 1000 });
  const b = h.push({ kind: 'info', text: 'B', ttlMs: 1000 });
  const c = h.push({ kind: 'info', text: 'C', ttlMs: 0 });
  h.push({ kind: 'info', text: 'C2', ttlMs: 0, key: 'info\0C' });
  ok(h.center.active().length === 2, '排队中的同 key 更新不扩容');
  h.center.dismiss(a);
  ok(h.center.active().map(function (x) { return x.id; }).join(',') === [b, c].join(','), 'dismiss 后补位且同一 queued id 被保留');
  ok(h.center.active().find(function (x) { return x.id === c; }).text === 'C2', 'queued 同 key 更新了文本');
  h.center.dismiss(b);
  h.center.clear();
  ok(h.center.active().length === 0, 'clear 清空 active 与队列');
  h.advance(20000);
  ok(h.timers.size === 0 && h.center.active().length === 0, 'clear/dismiss 清掉计时器，不留幽灵补位');
}

console.log('— 带动作通知不排队、独立占用 —');
{
  const h = harness();
  let ran = 0;
  const a = h.push({ kind: 'info', text: 'A', ttlMs: 1000 });
  const b = h.push({ kind: 'info', text: 'B', ttlMs: 1000 });
  const undo = h.push({ kind: 'info', key: 'undo-delete', text: '已删除', ttlMs: 8000, action: { label: '撤销', onRun: function () { ran++; } } });
  const d = h.push({ kind: 'info', text: 'D', ttlMs: 1000 });
  ok(h.center.active().map(function (x) { return x.id; }).join(',') === [a, b, undo].join(','),
    '带 action 立即显示，不占普通两条名额；多余普通通知进入队列');
  h.center.dismiss(a);
  ok(h.center.active().map(function (x) { return x.id; }).join(',') === [b, undo, d].join(','), '普通空位补入排队条目，撤销仍在原位');
  const undone = h.push({ kind: 'info', key: 'undo-delete', text: '已删除最近一条', ttlMs: 8000, action: { label: '撤销', onRun: function () { ran += 10; } } });
  ok(undone === undo && h.center.active().length === 3, '同 key 的 action 通知原位替换不重复');
  ok(h.center.runAction(undo) === true && ran === 10 && !h.center.active().some(function (x) { return x.id === undo; }),
    'runAction 成功调用本次 onRun 并 dismiss');
  ok(ran === 10, '替换后不会重放已消费的旧动作');
}
{
  const h = harness();
  const action = h.push({ kind: 'info', key: 'undo-delete', text: '可撤销', ttlMs: 8000, action: { label: '撤销', onRun: function () {} } });
  h.advance(7999);
  ok(h.center.active().length === 1, '撤销在 8 秒内可用');
  h.advance(1);
  ok(h.center.active().length === 0, '撤销到期后移除');

  let badRuns = 0;
  const bad = h.push({ kind: 'info', key: 'bad-action', text: '危险', ttlMs: 8000, action: { label: '执行', onRun: function () { badRuns++; throw new Error('no'); } } });
  let threw = false;
  try { h.center.runAction(bad); } catch (e) { threw = true; }
  ok(threw && badRuns === 1 && h.center.active().some(function (x) { return x.id === bad; }), 'onRun 抛错时不 dismiss、不偷偷吞掉错误');
  const before = h.changes();
  let threwAgain = false;
  try { h.center.runAction(bad); } catch (e) { threwAgain = true; }
  ok(threwAgain && badRuns === 2 && h.changes() === before, '抛错后仍留在原位，不触发关闭的 onChange');
  let goodRuns = 0;
  const fixed = h.push({ kind: 'info', key: 'bad-action', text: '可执行', ttlMs: 8000, action: { label: '执行', onRun: function () { goodRuns++; } } });
  ok(fixed === bad && h.center.runAction(fixed) === true && goodRuns === 1 && h.center.active().length === 0,
    '同 key 替换成可用动作后，只执行新动作并正常关闭');
}
{
  const h = harness();
  let expired = 0;
  const a = h.push({ kind: 'info', text: 'A', ttlMs: 1000, onExpire: function () { expired++; } });
  h.center.dismiss(a);
  ok(expired === 0, '手动 dismiss 不冒充 TTL 到期');
  h.push({ kind: 'info', text: 'B', ttlMs: 1000, onExpire: function () { expired++; } });
  h.advance(1000);
  ok(expired === 1, '自然到期调用 onExpire 一次');
}

console.log(failed ? ('\n失败 ' + failed + ' 项') : '\n全部通过 ✓');
process.exit(failed ? 1 : 0);
