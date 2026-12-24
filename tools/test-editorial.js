'use strict';
const assert = require('node:assert/strict');
const { selectEditorial } = require('../qoj-cdp.js');

// 有中文附件时中文优先：zh-cn > zh-hans > en
const zh = selectEditorial([
  { text: 'Tutorials (en)', href: 'https://qoj.ac/en' },
  { text: 'Tutorials (zh-hans)', href: 'https://qoj.ac/zh-hans' },
  { text: 'Tutorials (zh-cn)', href: 'https://qoj.ac/zh-cn' }
]);
assert.equal(zh.pick.href, 'https://qoj.ac/zh-cn');
assert.equal(zh.items.length, 3);

// 回归：升级前没有中文附件会用英文题解；2.0.0 改成只认中文，结果点按钮退到了比赛页。
const en = selectEditorial([{ text: 'Tutorials (en)', href: 'https://qoj.ac/en' }]);
assert.equal(en.pick.href, 'https://qoj.ac/en');

// 全角括号里的语言标记也认：中文附件优先于英文
assert.equal(selectEditorial([
  { text: 'Tutorials (en)', href: 'https://qoj.ac/en' },
  { text: '题解（zh-cn）', href: 'https://qoj.ac/zh' }
]).pick.href, 'https://qoj.ac/zh');

// zh 系（含 zh-hant 等变体）都算中文优先，和升级前 /^zh/i 的判定一致
assert.equal(selectEditorial([
  { text: 'Tutorials (en)', href: 'https://qoj.ac/en' },
  { text: 'Tutorials (zh-hant)', href: 'https://qoj.ac/zh-hant' }
]).pick.href, 'https://qoj.ac/zh-hant');

// 没有语言后缀的附件也要能选，不能因为没有“(zh-cn)”就退回比赛页
assert.equal(selectEditorial([{ text: 'Tutorials', href: 'https://qoj.ac/tutorial' }]).pick.href, 'https://qoj.ac/tutorial');
assert.equal(selectEditorial([{ text: '题解', href: 'https://qoj.ac/tutorial' }]).pick.href, 'https://qoj.ac/tutorial');

// 显式 lang 字段仍然生效；重复链接去重
assert.equal(selectEditorial([{ text: '教程', lang: 'zh', href: 'https://qoj.ac/tutorial' }]).pick.href, 'https://qoj.ac/tutorial');
assert.equal(selectEditorial([
  { text: 'Tutorials (en)', href: 'https://qoj.ac/dup' },
  { text: 'Tutorials (zh-cn)', href: 'https://qoj.ac/dup' }
]).items.length, 1);

// 只有完全没有附件候选时才是 null（前端这时才回到比赛页）
assert.equal(selectEditorial([]).pick, null);
assert.equal(selectEditorial(null).pick, null);

console.log('题解选择：中文优先，缺中文回退英文/任一附件，无附件返回 null 通过');
