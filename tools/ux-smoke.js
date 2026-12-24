#!/usr/bin/env node
/* 开发用真实浏览器行为冒烟（headless Edge + 现有 server + CDP，无 npm 依赖）：
   node tools/ux-smoke.js
   从临时 profile 打开真实页面，走训练条设置队伍→记录→校验错误→删除→关抽屉→
   在 rail 撤销→搜索跳行→官方筛选→结束复盘/折叠。只用于本机验收，不进默认测试数组。 */
'use strict';
const assert = require('assert');
const bench = require('./bench-ux.js');

const BASE = '/?demo=fixtures/icpc_50th_nanjing&reset=1&mode=3h';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0, server, browser;
function ok(cond, msg, extra) {
  if (cond) console.log('  ✓ ' + msg);
  else { failed++; console.log('  ✗ ' + msg + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
async function main() {
  server = await bench.startServer();
  browser = await bench.launchBrowser();
  const cdp = browser.cdp;
  const origin = 'http://127.0.0.1:' + server.port;
  const ev = (expr) => bench.evaluate(cdp, expr, true, 30000);
  const noError = async function (label) {
    const err = await ev('document.documentElement.dataset.error || ""');
    ok(!err, label + '：无脚本运行时错误', err);
  };
  let r;
  await bench.setViewport(cdp, 1440, 900, 1);
  await bench.navigate(cdp, origin + '/?benchintro=1', false, 60000);
  await sleep(150);
  await bench.settleFrames(cdp);
  r = await ev(`(function(){
    var w=document.getElementById('boardWrap').getBoundingClientRect(), c=document.getElementById('introCard').getBoundingClientRect(),
      s=document.querySelector('.statusbar').getBoundingClientRect();
    return {wrapH:w.height,cardTop:c.top,cardBottom:c.bottom,wrapTop:w.top,wrapBottom:w.bottom,
      statusBottom:s.bottom,innerHeight:innerHeight,cardHidden:document.getElementById('introCard').hidden};
  })()`);
  ok(!r.cardHidden && r.wrapH > 300 && r.cardTop >= r.wrapTop - 1 && r.cardBottom <= r.wrapBottom + 1 && Math.abs(r.statusBottom - r.innerHeight) <= 2,
    '首页空态：主内容区撑满剩余高度，首次上手卡片完整可见，状态栏贴底', r);
  r = await ev(`(function(){
    var card=document.getElementById('introCard'), c=card.getBoundingClientRect(), cs=getComputedStyle(card), ks=getComputedStyle(card.querySelector('.empty-kicker'));
    var b=getComputedStyle(card.querySelector('.btn.primary'));
    return {width:c.width,radius:parseFloat(cs.borderRadius),kicker:ks.color,primaryBg:b.backgroundColor,primaryColor:b.color,docScroll:document.documentElement.scrollWidth,innerWidth:innerWidth};
  })()`);
  ok(r.width >= 600 && r.radius >= 14 && r.kicker === 'rgb(255, 201, 60)' && r.primaryBg === 'rgb(255, 201, 60)' && r.primaryColor === 'rgb(26, 19, 0)' && r.docScroll <= r.innerWidth + 1,
    'P3 首页空态：约 600px 舞台卡、品牌黄 kicker/主按钮、圆角 14', r);
  const trainingSeed = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source:
    "localStorage.removeItem('xcpciovp.records.v2'); localStorage.setItem('xcpciovp.training.v2', JSON.stringify({schema:2,contestKey:'resume-key',contestLabel:'恢复测试',mode:'3h',elapsedMs:3600000,wasPlaying:false,savedAt:Date.now(),source:{kind:'demo',input:'fixtures/icpc_50th_nanjing'}}));"
  });
  await bench.navigate(cdp, origin + '/?benchresume=2', false, 60000);
  await sleep(150);
  await bench.settleFrames(cdp);
  r = await ev(`(function(){
    var w=document.getElementById('boardWrap').getBoundingClientRect(), c=document.getElementById('resumeCard').getBoundingClientRect(),
      s=document.querySelector('.statusbar').getBoundingClientRect();
    return {wrapH:w.height,cardTop:c.top,cardBottom:c.bottom,wrapTop:w.top,wrapBottom:w.bottom,cardHidden:document.getElementById('resumeCard').hidden,
      statusBottom:s.bottom,innerHeight:innerHeight};
  })()`);
  ok(!r.cardHidden && r.wrapH > 300 && r.cardTop >= r.wrapTop - 1 && r.cardBottom <= r.wrapBottom + 1 && Math.abs(r.statusBottom - r.innerHeight) <= 2,
    '恢复训练空态：主内容区撑满、继续/放弃卡片完整可见、状态栏贴底', r);
  r = await ev(`(function(){
    var card=document.getElementById('resumeCard'), c=card.getBoundingClientRect(), cs=getComputedStyle(card), ks=getComputedStyle(card.querySelector('.resume-kicker'));
    return {width:c.width,radius:parseFloat(cs.borderRadius),kicker:ks.color};
  })()`);
  ok(r.width >= 600 && r.radius >= 14 && r.kicker === 'rgb(245, 196, 81)', 'P3 恢复训练空态：同一舞台卡语言 + amber 识别', r);
  await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: trainingSeed.identifier });
  await ev(`localStorage.removeItem('xcpciovp.training.v2'); localStorage.removeItem('xcpciovp.records.v2');`);
  await bench.navigate(cdp, origin + BASE + '&t=3600', true, 60000);
  await bench.settleFrames(cdp);
  r = await ev(`(function(){var tl=document.getElementById('timeline'),b=tl.getBoundingClientRect();return{x:b.left+b.width*.72,y:b.top+b.height/2,target:Math.round(VPApp.state.view.virtualDuration*.72)};})()`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  const clickTarget = r.target;
  r = await ev(`(function(){return {elapsed:VPApp.state.elapsed,clock:document.getElementById('clockMain').textContent,playing:VPApp.state.playing};})()`);
  ok(Math.abs(r.elapsed - clickTarget) < 1000 && !r.playing, '时间轴点击立即跳到目标时刻且不触发同步播放', r);
  await ev('VPApp._seekTo(3600000)');
  await sleep(120);
  r = await ev(`(function(){
    var bar=document.getElementById('myBar'), b=bar.getBoundingClientRect();
    return {hidden:bar.hidden,height:b.height,scrollWidth:document.documentElement.scrollWidth,innerWidth:innerWidth,
      team:document.getElementById('myBarTeam').textContent,todoHidden:document.getElementById('myBarTodo').hidden,
      todo:document.getElementById('myBarTodo').textContent,recordHidden:document.getElementById('myBarRecord').hidden,
      qojText:document.getElementById('myBarQoj').textContent,qojHidden:document.getElementById('myBarQoj').hidden};
  })()`);
  ok(!r.hidden && r.height >= 30 && r.height <= 48 && r.scrollWidth <= r.innerWidth + 1, '1440×900：训练条单行且不横向溢出', r);
  ok(r.team === '未设置我的队伍' && r.todoHidden && r.qojText === '提交到 QOJ' && !r.qojHidden && r.recordHidden, '1440×900：无队伍时显示 QOJ 提交入口且隐藏重复待办和记录按钮', r);
  await bench.setViewport(cdp, 926, 768, 1);
  await sleep(150);
  await bench.settleFrames(cdp);
  r = await ev(`(function(){
    var bar=document.getElementById('myBar'), b=bar.getBoundingClientRect();
    return {height:b.height,barScroll:bar.scrollWidth,barClient:bar.clientWidth,docScroll:document.documentElement.scrollWidth,innerWidth:innerWidth};
  })()`);
  ok(r.height >= 30 && r.height <= 48 && r.barScroll <= r.barClient + 1 && r.docScroll <= r.innerWidth + 1, '926×768：训练条单行、整页不横向溢出', r);
  r = await ev(`(function(){
    var c=document.querySelector('.controls').getBoundingClientRect(), b=document.getElementById('boardWrap').getBoundingClientRect();
    var cs=getComputedStyle(document.querySelector('.controls'));
    return {left:c.left,right:c.right,innerWidth:innerWidth,h:c.height,bottom:c.bottom,scroll:document.querySelector('.controls').scrollWidth,
      client:document.querySelector('.controls').clientWidth,boardH:b.height,clock:getComputedStyle(document.querySelector('.clock-main')).fontSize,docScroll:document.documentElement.scrollWidth};
  })()`);
  ok(r.left >= 10 && r.right <= r.innerWidth - 10 && r.scroll <= r.client + 1 && r.h <= 84 && r.boardH > 200 && r.docScroll <= r.innerWidth + 1,
    '926×768：控制台卡片不溢出、不挤掉主榜可用高度', r);
  r = await ev(`(function(){
    var wrap=document.getElementById('boardWrap');
    var heights=[].slice.call(document.querySelectorAll('#boardBody tr:not(.board-spacer)')).slice(0,15).map(function(tr){return tr.getBoundingClientRect().height;});
    return {docScroll:document.documentElement.scrollWidth,innerWidth:innerWidth,wrapScroll:wrap.scrollWidth,wrapClient:wrap.clientWidth,heights:heights};
  })()`);
  ok(r.docScroll <= r.innerWidth + 1 && r.wrapScroll > r.wrapClient && r.heights.length >= 10 &&
    r.heights.every(function(h){return h >= 42 && h <= 46;}),
    'P2 926：横向滚动只发生在榜内、行高维持 42–46px', r);
  await bench.setViewport(cdp, 1440, 900, 1);
  await sleep(120);
  await noError('初始加载');

  /* —— 视觉升级 P1：Broadcast Yellow 基础控件与壳层断言（只追加）—— */
  r = await ev(`(function(){
    function cs(s){return getComputedStyle(document.querySelector(s));}
    function rect(s){return document.querySelector(s).getBoundingClientRect();}
    function rgb(c){var m=/rgba?\\(([^)]+)\\)/.exec(c||'');if(!m)return null;var p=m[1].split(',').map(function(x){return parseFloat(x);});return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
    var top=rect('.topbar'), ctl=rect('.controls'), play=rect('#btnPlay'), ps=cs('#btnPlay'), pcs=cs('.btn.primary'), on=cs('#modeSeg button.on');
    var ctlCs=cs('.controls'), chk=cs('.chk'), fill=rgb(cs('#timelineFill').backgroundColor);
    return {innerWidth:innerWidth,topH:top.height,ctlL:ctl.left,ctlR:ctl.right,ctlRadius:parseFloat(ctlCs.borderRadius),ctlBorder:ctlCs.borderTopWidth,ctlBg:ctlCs.backgroundColor,
      playBg:rgb(ps.backgroundColor),playColor:rgb(ps.color),playW:play.width,playH:play.height,playRadius:ps.borderRadius,
      clockSize:parseFloat(cs('.clock-main').fontSize),clockVariant:cs('.clock-main').fontVariantNumeric,
      fillBg:fill,onBg:rgb(on.backgroundColor),onColor:rgb(on.color),primaryBg:rgb(pcs.backgroundColor),primaryColor:rgb(pcs.color),
      searchH:rect('#search').height,chkRadius:parseFloat(chk.borderRadius),chkBg:rgb(chk.backgroundColor),stage:/radial-gradient/.test(cs('body').backgroundImage)};
  })()`);
  const isRgb = (c, rr, gg, bb) => c && c.r === rr && c.g === gg && c.b === bb;
  ok(r.topH >= 64 && r.topH <= 76, 'P1 1440：顶栏成为 64–72px masthead', r.topH);
  ok(r.ctlL >= 12 && r.ctlR <= r.innerWidth - 12 && r.ctlBorder === '1px' && r.ctlRadius >= 12 && !/rgba\(0, 0, 0, 0\)/.test(r.ctlBg),
    'P1 1440：回放控制台是独立 surface 卡片', {l:r.ctlL,r:r.ctlR,border:r.ctlBorder,radius:r.ctlRadius,bg:r.ctlBg});
  ok(isRgb(r.playBg,255,201,60) && isRgb(r.playColor,26,19,0) && r.playW >= 48 && r.playH >= 48 && r.playRadius === '50%',
    'P1 1440：播放按钮为品牌黄实心圆、深色图标', {bg:r.playBg,color:r.playColor,w:r.playW,h:r.playH,radius:r.playRadius});
  ok(r.clockSize >= 36 && /tabular-nums/.test(r.clockVariant), 'P1 1440：主时钟为 36–40px 等宽数字', r.clockSize);
  ok(isRgb(r.fillBg,255,201,60) && isRgb(r.onBg,255,201,60) && isRgb(r.onColor,26,19,0),
    'P1 1440：进度填充与当前模式使用品牌黄', {fill:r.fillBg,on:r.onBg,onColor:r.onColor});
  ok(isRgb(r.primaryBg,255,201,60) && isRgb(r.primaryColor,26,19,0), 'P1 1440：.btn.primary 为品牌黄深字', {bg:r.primaryBg,color:r.primaryColor});
  ok(r.searchH >= 34 && r.chkRadius >= 999 && r.chkBg && r.chkBg.a > 0 && r.stage, 'P1 1440：筛选工具行与舞台底生效', {searchH:r.searchH,chkRadius:r.chkRadius,chkBg:r.chkBg,stage:r.stage});

  /* —— 视觉升级 P2：记分牌表格（只追加）—— */
  r = await ev(`(function(){
    function rgba(c){var m=/rgba?\\(([^)]+)\\)/.exec(c||'');if(m){var p=m[1].split(',').map(function(x){return parseFloat(x);});return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}m=/color\\(srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+))?\\)/.exec(c||'');if(!m)return null;return {r:+m[1]*255,g:+m[2]*255,b:+m[3]*255,a:m[4]==null?1:+m[4]};}
    function cs(el){return getComputedStyle(el);}
    var rows=[].slice.call(document.querySelectorAll('#boardBody tr:not(.board-spacer)')).filter(function(tr){return !tr.hidden;}).slice(0,15);
    var heights=rows.map(function(tr){return tr.getBoundingClientRect().height;});
    var ac=document.querySelector('#boardBody .cell.ac:not(.first)');
    var first=document.querySelector('#boardBody .cell.ac.first');
    var wa=document.querySelector('#boardBody .cell.wa');
    var wrong=document.querySelector('#boardBody .cell.ac .a-wrong');
    var th=document.querySelector('#board thead th');
    var even=[].slice.call(document.querySelectorAll('#boardBody tr:not(.board-spacer)'))[1];
    var name=document.querySelector('#boardBody .team-name');
    var board=document.getElementById('board'), table=board.getBoundingClientRect();
    var teamHead=document.querySelector('#board thead .c-team').getBoundingClientRect();
    var solvedHead=document.querySelector('#board thead .c-solved').getBoundingClientRect();
    var penaltyHead=document.querySelector('#board thead .c-penalty').getBoundingClientRect();
    var problemLabels=[].slice.call(document.querySelectorAll('#board thead .plabel'));
    var problemColors=problemLabels.map(function(x){return cs(x).backgroundColor;});
    var metric=document.querySelector('#boardBody .solved-cell');
    return {heights:heights,tableLayout:cs(board).tableLayout,
      teamShare:teamHead.width/table.width,resultsShare:(table.right-solvedHead.left)/table.width,
      solvedWidth:solvedHead.width,penaltyWidth:penaltyHead.width,problemColorCount:new Set(problemColors).size,
      metricBg:cs(metric).backgroundColor,
      thPos:cs(th).position,thBorder:cs(th).borderBottomColor,
      acBg:ac&&rgba(cs(ac).backgroundColor),acColor:ac&&rgba(cs(ac).color),acShadow:ac&&cs(ac).boxShadow,acBorder:ac&&parseFloat(cs(ac).borderBottomWidth),
      firstBg:first&&rgba(cs(first).backgroundColor),firstShadow:first&&cs(first).boxShadow,
      waBg:wa&&rgba(cs(wa).backgroundColor),waColor:wa&&rgba(cs(wa).color),wrong:wrong&&wrong.textContent,
      evenBg:even&&rgba(cs(even).backgroundColor),teamSize:name&&parseFloat(cs(name).fontSize),
      solvedSize:parseFloat(cs(document.querySelector('#boardBody .solved-cell')).fontSize),
      penaltySize:parseFloat(cs(document.querySelector('#boardBody .penalty-cell')).fontSize),
      cellSize:ac&&parseFloat(cs(ac).fontSize)};
  })()`);
  ok(r.tableLayout === 'fixed' && r.thPos === 'sticky' && r.thBorder === 'rgb(42, 60, 80)' &&
    r.heights.length >= 10 && r.heights.every(function(h){return h >= 42 && h <= 46;}) && r.evenBg && r.evenBg.a === 0,
    'P2 1440：表头 sticky/强底线、行高 42–46px、去掉斑马纹', r);
  ok(r.acBg && r.acBg.a <= 0.12 && r.acColor && r.acColor.g > 180 && r.acShadow === 'none' && r.acBorder >= 1,
    'P2 1440：普通 AC 格为绿色数字 + 细下边线，不再有实心/轻底色块', r);
  ok(r.firstBg && ((r.firstBg.a > r.acBg.a) || (r.firstShadow && r.firstShadow !== 'none')),
    'P2 1440：一血格仍有可见强调', {firstBg:r.firstBg,firstShadow:r.firstShadow,acBg:r.acBg});
  ok(r.waBg && r.waBg.a <= 0.10 && r.waColor && r.waColor.r > 200 && r.wrong && r.wrong.indexOf('+') >= 0,
    'P2 1440：WA 只保留很轻失败态，+N 仍可见', r);
  ok(r.teamSize >= 13.5 && r.solvedSize >= 14 && r.penaltySize >= 13.5 && r.cellSize >= 13,
    'P2 1440：队名/过题/罚时/题格字号重新分层', {team:r.teamSize,solved:r.solvedSize,penalty:r.penaltySize,cell:r.cellSize});
  ok(r.teamShare >= .35 && r.teamShare <= .41 && r.resultsShare >= .56 && r.solvedWidth > 70 && r.penaltyWidth > 80,
    'P2 1440：队伍、过题罚时与题目按视口比例铺开', {team:r.teamShare,results:r.resultsShare,solved:r.solvedWidth,penalty:r.penaltyWidth});
  ok(r.problemColorCount >= 10 && r.metricBg !== 'rgba(0, 0, 0, 0)', 'P2 1440：题号有独立颜色，过题数使用统计色块',
    {colors:r.problemColorCount,metric:r.metricBg});
  r = await ev(`(function(){
    document.body.classList.add('hosted');
    var top=document.querySelector('.topbar').getBoundingClientRect(), h=document.getElementById('contestName').getBoundingClientRect(), a=document.querySelector('.top-actions').getBoundingClientRect();
    var c=getComputedStyle(document.querySelector('.contest-head'));
    var pad=c.paddingLeft, border=c.borderLeftWidth;
    document.body.classList.remove('hosted');
    return {topH:top.height,titleH:h.height,headRight:h.right,actionsLeft:a.left,pad:pad,border:border};
  })()`);
  ok(r.topH >= 64 && r.titleH > 0 && r.headRight <= r.actionsLeft + 1 && r.pad === '0px' && r.border === '0px',
    'P1 hosted：隐藏品牌后赛事标题不重叠且左侧无残留竖线', r);

  /* —— 视觉升级 P2：我的训练条身份条（只追加）—— */
  r = await ev(`(function(){
    function rgba(c){var m=/rgba?\\(([^)]+)\\)/.exec(c||'');if(!m)return null;var p=m[1].split(',').map(function(x){return parseFloat(x);});return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
    var bar=document.getElementById('myBar'), b=bar.getBoundingClientRect(), before=getComputedStyle(bar,'::before');
    return {height:b.height,pseudoW:before.width,pseudoBg:rgba(before.backgroundColor),noTeam:bar.classList.contains('no-team'),team:document.getElementById('myBarTeam').textContent};
  })()`);
  ok(r.height >= 42 && r.height <= 48 && r.pseudoW === '3px' && r.pseudoBg && r.pseudoBg.r === 255 && r.pseudoBg.g === 201 && r.noTeam && r.team === '未设置我的队伍',
    'P2 1440：无队伍时身份条 42–48px，左侧 3px 品牌黄竖条', r);

  await ev(`document.getElementById('myBarTodo').click()`);
  await sleep(80);
  r = await ev(`({open:!document.getElementById('drawer').hidden,title:document.getElementById('drawerTitle').textContent})`);
  ok(r.open && r.title === '我的队伍', '待办「设置我的队伍」打开我的队伍抽屉', r);
  r = await ev(`(function(){
    var d=document.getElementById('drawer'), h=d.querySelector('.drawer-head');
    return {drawerRadius:parseFloat(getComputedStyle(d).borderTopLeftRadius),headH:h.getBoundingClientRect().height,
      bg:getComputedStyle(d).backgroundColor};
  })()`);
  ok(r.drawerRadius >= 14 && r.headH >= 54 && r.headH <= 58 && r.bg === 'rgb(17, 27, 39)',
    'P3 抽屉：surface-raised + 14px 圆角、56px 头部', r);
  await ev(`document.getElementById('myCreate').click()`);
  await sleep(100);
  r = await ev(`(function(){
    var st=VPApp.state,row=st.standings.rows.find(function(x){return x.team.id===st.myTeamId;});
    return {team:document.getElementById('myBarTeam').textContent,rank:document.getElementById('myBarRank').textContent,
      expected:row&&String(row.rank),recordHidden:document.getElementById('myBarRecord').hidden,
      todoHidden:document.getElementById('myBarTodo').hidden,cls:document.getElementById('myRecord').className};
  })()`);
  ok(r.team === '我' && r.rank === r.expected && !r.recordHidden && r.todoHidden && /btn primary/.test(r.cls),
    '创建训练者后：条上显示真实名次、无记录 0 分；抽屉记录按钮仍是 primary', r);
  r = await ev(`(function(){
    function rgba(c){var m=/rgba?\\(([^)]+)\\)/.exec(c||'');if(!m)return null;var p=m[1].split(',').map(function(x){return parseFloat(x);});return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};}
    var bar=document.getElementById('myBar'), rec=document.getElementById('myBarRecord'), qoj=document.getElementById('myBarQoj');
    var rs=getComputedStyle(rec), qs=getComputedStyle(qoj), bs=getComputedStyle(bar);
    return {height:bar.getBoundingClientRect().height,recordBg:rgba(rs.backgroundColor),recordColor:rgba(rs.color),qojBg:rgba(qs.backgroundColor),qojColor:rgba(qs.color),
      rankSize:parseFloat(getComputedStyle(document.getElementById('myBarRank')).fontSize),
      penaltySize:parseFloat(getComputedStyle(document.getElementById('myBarPenalty')).fontSize),
      rankWeight:parseInt(getComputedStyle(document.getElementById('myBarRank')).fontWeight,10)||400,
      barOverflow:bar.scrollWidth-bar.clientWidth};
  })()`);
  ok(r.height >= 42 && r.height <= 48 && r.qojBg && r.qojBg.r === 255 && r.qojBg.g === 201 &&
    r.qojColor && r.qojColor.r < 40 && r.rankSize > r.penaltySize && r.rankWeight >= 600 && r.barOverflow <= 1,
    'P2 1440：有队伍时 QOJ 提交按钮为主动作，名次成为主数字', r);
  r = await ev(`(function(){document.getElementById('myBarToggle').click();return true;})()`);
  await sleep(40);
  r = await ev(`(function(){
    var bar=document.getElementById('myBar'), stat=document.querySelector('#myBar .mybar-stat');
    return {collapsed:bar.classList.contains('collapsed'),height:bar.getBoundingClientRect().height,statDisplay:getComputedStyle(stat).display,
      team:document.getElementById('myBarTeam').textContent,recordVisible:!document.getElementById('myBarRecord').hidden};
  })()`);
  ok(r.collapsed && r.height >= 42 && r.height <= 48 && r.statDisplay === 'none' && r.team === '我' && r.recordVisible,
    'P2：折叠后只留身份与记录入口，高度不变', r);
  await ev(`document.getElementById('myBarToggle').click()`);
  await sleep(40);

  await ev(`VPApp._noticeCenter.clear()`);
  await ev(`document.getElementById('myBarRecord').click()`);
  await sleep(60);
  r = await ev(`({open:!document.getElementById('recordOverlay').hidden})`);
  ok(r.open, '训练条「记录提交」一步打开记录弹窗', r);
  r = await ev(`(function(){
    var m=document.querySelector('#recordOverlay .modal'), h=m.querySelector('.modal-head');
    return {radius:parseFloat(getComputedStyle(m).borderRadius),headH:h.getBoundingClientRect().height,
      bg:getComputedStyle(m).backgroundColor};
  })()`);
  ok(r.radius >= 14 && r.headH >= 54 && r.headH <= 58 && r.bg === 'rgb(17, 27, 39)',
    'P3 记录弹窗：surface-raised + 14px 圆角、56px 头部', r);
  await ev(`document.getElementById('btnRecordSave').click()`);
  await sleep(60);
  r = await ev(`(function(){
    var ov=document.getElementById('recordOverlay'), n=ov.querySelector('.modal-notice');
    var nf=n.getBoundingClientRect(), foot=ov.querySelector('.modal-foot').getBoundingClientRect();
    return {hidden:n.hidden,text:n.textContent,role:n.getAttribute('role'),notOverButtons:nf.bottom<=foot.top+1};
  })()`);
  ok(!r.hidden && /选一道题/.test(r.text) && r.role === 'alert' && r.notOverButtons,
    '记录校验错误显示在当前弹窗内，不覆盖弹窗按钮', r);
  await ev(`(function(){
    document.querySelector('#recordProblems button').click();
    document.getElementById('recordTime').value='60';
    document.getElementById('btnRecordSave').click();
  })()`);
  await sleep(160);
  r = await ev(`(function(){
    var st=VPApp.state;
    return {closed:document.getElementById('recordOverlay').hidden,runs:st.myRuns.length,
      solved:document.getElementById('myBarSolved').textContent,
      drawerSolved:document.querySelectorAll('#drawer .dt-stats b')[1]?.textContent,
      drawerNotice:document.getElementById('drawerNotice').textContent,
      drawerNoticeHidden:document.getElementById('drawerNotice').hidden};
  })()`);
  ok(r.closed && r.runs === 1 && r.solved === '1' && r.drawerSolved === '1', '保存记录后训练条和抽屉的过题数与榜单一致', r);
  ok(!r.drawerNoticeHidden && /已记录/.test(r.drawerNotice) && !r.drawerNotice.includes('已有更早'), '首次通过不会误报已有更早 AC', r);

  await ev(`VPApp._noticeCenter.clear()`);
  await ev(`document.querySelector('[data-delrun]').click()`);
  await sleep(100);
  r = await ev(`(function(){
    var st=VPApp.state, a=document.querySelector('#drawerNotice .notice-action');
    return {runs:st.myRuns.length,last:!!st.lastDeleted,action:!!a,label:a&&a.textContent,
      drawerShown:!document.getElementById('drawerNotice').hidden,railHidden:document.getElementById('noticeRail').hidden};
  })()`);
  ok(r.runs === 0 && r.last && r.action && r.label === '撤销' && r.drawerShown && r.railHidden,
    '删除后撤销是 drawerNotice 里的按钮，不再依赖抽屉里的 undo banner', r);
  await ev(`document.getElementById('drawerClose').click()`);
  await sleep(360);
  r = await ev(`(function(){
    var a=document.querySelector('#noticeRail .notice-action');
    return {drawerHidden:document.getElementById('drawer').hidden,railHidden:document.getElementById('noticeRail').hidden,
      drawerNoticeHidden:document.getElementById('drawerNotice').hidden,action:!!a,label:a&&a.textContent};
  })()`);
  ok(r.drawerHidden && !r.railHidden && r.drawerNoticeHidden && r.action && r.label === '撤销',
    '抽屉关闭后同一撤销仍显示在页面流内 rail，不遮挡榜行', r);
  r = await ev(`(function(){
    var n=document.querySelector('#noticeRail .notice'), icon=n.querySelector('.notice-icon'), a=n.querySelector('.notice-action');
    return {left:getComputedStyle(n).borderLeftWidth,iconRadius:parseFloat(getComputedStyle(icon).borderRadius),
      iconBg:getComputedStyle(icon).backgroundColor,actionBorder:getComputedStyle(a).borderColor,actionColor:getComputedStyle(a).color};
  })()`);
  ok(r.left === '3px' && r.iconRadius >= 50 && r.iconBg !== 'rgba(0, 0, 0, 0)' && r.actionBorder === 'rgb(255, 201, 60)' && r.actionColor === 'rgb(255, 201, 60)',
    'P3 通知：细长状态条、小圆底图标、品牌黄描边动作', r);
  await ev(`document.querySelector('#noticeRail .notice-action').click()`);
  await sleep(120);
  r = await ev(`(function(){
    var st=VPApp.state;
    return {runs:st.myRuns.length,last:!!st.lastDeleted,solved:document.getElementById('myBarSolved').textContent,
      undoStill:!!document.querySelector('#noticeRail .notice-action'),text:document.getElementById('noticeRail').textContent,
      railBottom:document.getElementById('noticeRail').getBoundingClientRect().bottom,
      statusTop:document.querySelector('.statusbar').getBoundingClientRect().top};
  })()`);
  ok(r.runs === 1 && !r.last && r.solved === '1' && !r.undoStill && /已撤销删除/.test(r.text),
    '关抽屉后点击 rail 撤销成功，记录与训练条数字恢复，撤销按钮移除', r);
  ok(r.railBottom <= r.statusTop + 1, 'rail 位于状态栏上方（布局流内，不是 fixed）', r);

  await ev(`document.getElementById('btnMyTeam').click()`);
  await sleep(100);
  r = await ev(`(function(){var b=document.getElementById('myRecord'); b.focus(); return {focused:document.activeElement===b,connected:b.isConnected};})()`);
  ok(r.focused && r.connected, '键盘焦点能放到抽屉里的记录按钮（打开弹窗前）', r);
  await ev(`document.getElementById('myRecord').click()`);
  await sleep(60);
  await ev(`(function(){
    document.querySelectorAll('#recordProblems button')[1].click();
    document.getElementById('recordTime').value='61';
    document.getElementById('btnRecordSave').click();
  })()`);
  await sleep(180);
  r = await ev(`(function(){
    var a=document.activeElement, b=document.getElementById('myRecord'), d=document.getElementById('drawer');
    return {closed:document.getElementById('recordOverlay').hidden,activeId:a&&a.id,isNewRecord:a===b,connected:b.isConnected,
      drawerOpen:!d.hidden&&d.classList.contains('open'),runs:VPApp.state.myRuns.length};
  })()`);
  ok(r.closed && r.isNewRecord && r.activeId === 'myRecord' && r.connected && r.drawerOpen,
    '从抽屉记录按钮打开弹窗并保存后，焦点返回重渲染后的新记录按钮（不是已销毁的旧节点）', r);
  await ev(`document.getElementById('drawerClose').click()`);
  await sleep(320);

  await ev(`(function(){
    var s=document.getElementById('search'); s.value='__ux_no_match__';
    s.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await sleep(100);
  r = await ev(`(function(){var st=VPApp.state;return {visible:st.visibleRows.length,rendered:st.rowCache.size};})()`);
  ok(r.visible === 0 && r.rendered === 0, '搜索无匹配时不保留榜单行节点', r);
  r = await ev(`(function(){
    var w=document.getElementById('boardWrap').getBoundingClientRect(), s=document.querySelector('.statusbar').getBoundingClientRect();
    return {wrapH:w.height,statusBottom:s.bottom,innerHeight:innerHeight,hasEmpty:/没有匹配的队伍/.test(document.getElementById('boardBody').textContent)};
  })()`);
  ok(r.wrapH > 200 && Math.abs(r.statusBottom - r.innerHeight) <= 2 && r.hasEmpty,
    '搜索无匹配时主榜容器仍撑满剩余高度，空态行可见且状态栏贴底', r);
  await ev(`document.getElementById('myBarJump').click()`);
  await sleep(250);
  r = await ev(`(function(){
    var st=VPApp.state,row=st.rowCache.get(st.myTeamId).tr;
    return {search:document.getElementById('search').value,hidden:row.hidden,jump:row.classList.contains('jump-target'),
      scrollTop:document.getElementById('boardWrap').scrollTop};
  })()`);
  ok(r.search === '' && !r.hidden && r.jump, '点训练条先清搜索并开始高亮/滚动', r);
  await sleep(1500);
  r = await ev(`(function(){
    var st=VPApp.state,row=st.rowCache.get(st.myTeamId).tr;
    var wr=document.getElementById('boardWrap').getBoundingClientRect(), rr=row.getBoundingClientRect();
    return {visible:rr.bottom>wr.top&&rr.top<wr.bottom,scrollTop:document.getElementById('boardWrap').scrollTop,
      rowTop:rr.top,rowBottom:rr.bottom,wrapTop:wr.top,wrapBottom:wr.bottom};
  })()`);
  ok(r.visible, '平滑滚动结束后我的行位于可视区域（居中）', r);

  await ev(`(function(){
    var c=document.getElementById('officialOnly'); c.checked=true;
    c.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await sleep(160);
  r = await ev(`(function(){
    var st=VPApp.state,row=st.standings.rows.find(function(x){return x.team.id===st.myTeamId;});
    return {official:st.officialOnly,bar:document.getElementById('myBarRank').textContent,expected:row&&String(row.rank)};
  })()`);
  ok(r.official && r.bar === r.expected, '勾只看正式队伍后训练条名次来自新 standings', r);
  await noError('训练中交互');

  await bench.navigate(cdp, origin + BASE + '&t=10800', true, 60000);
  await bench.settleFrames(cdp);
  await sleep(150);
  r = await ev(`(function(){
    var rc=document.getElementById('recap'), body=document.getElementById('recapBody'), board=document.getElementById('boardWrap');
    var rb=rc.getBoundingClientRect(), bb=board.getBoundingClientRect();
    return {hidden:rc.hidden,bodyHidden:body.hidden,noOverlap:rb.bottom<=bb.top+1,boardHeight:bb.height,
      text:body.textContent.slice(0,900),toggle:document.getElementById('recapToggle').textContent,
      aria:document.getElementById('recapToggle').getAttribute('aria-expanded'),team:document.getElementById('myBarTeam').textContent};
  })()`);
  ok(!r.hidden && !r.bodyHidden && r.noOverlap && r.boardHeight > 80, '到终点默认展开复盘，普通流内不遮挡主榜且主榜仍可见', r);
  ok(/总过题/.test(r.text) && /总罚时/.test(r.text) && /仅参考，不参与排名/.test(r.text) && /我的名次/.test(r.text),
    '复盘展示总计/3小时折算参考/我的名次变化', r.text.slice(0, 300));
  ok(r.team === '我' && r.toggle === '收起' && r.aria === 'true', '结束后我的训练条仍显示我，复盘展开态 aria 同步', r);
  r = await ev(`(function(){
    var kpis=[].slice.call(document.querySelectorAll('#recapBody .recap-kpi'));
    var tops=kpis.map(function(el){return Math.round(el.getBoundingClientRect().top*10)/10;});
    var uniq=tops.filter(function(v,i){return tops.indexOf(v)===i;});
    var bar=document.querySelector('#recapBody .recap-compose-bar');
    return {count:kpis.length,tops:tops,uniq:uniq,bar:!!bar,role:bar&&bar.getAttribute('role'),aria:bar&&bar.getAttribute('aria-label'),
      segs:document.querySelectorAll('#recapBody .recap-compose-seg').length,
      docScroll:document.documentElement.scrollWidth,innerWidth:innerWidth,
      bodyOverflow:document.getElementById('recapBody').scrollHeight>document.getElementById('recapBody').clientHeight};
  })()`);
  ok(r.count === 4 && r.uniq.length === 1 && r.bar && r.role === 'img' && /过题用时/.test(r.aria) && /失败罚时/.test(r.aria) && r.segs === 2,
    'P3 1440：复盘 4 张 KPI 一排，罚时构成条可访问', r);
  await bench.setViewport(cdp, 926, 768, 1);
  await sleep(160);
  await bench.settleFrames(cdp);
  r = await ev(`(function(){
    var kpis=[].slice.call(document.querySelectorAll('#recapBody .recap-kpi'));
    var tops=kpis.map(function(el){return Math.round(el.getBoundingClientRect().top*10)/10;});
    var uniq=tops.filter(function(v,i){return tops.indexOf(v)===i;});
    var rc=document.getElementById('recap').getBoundingClientRect(), bb=document.getElementById('boardWrap').getBoundingClientRect();
    return {count:kpis.length,uniq:uniq,docScroll:document.documentElement.scrollWidth,innerWidth:innerWidth,noOverlap:rc.bottom<=bb.top+1,boardHeight:bb.height};
  })()`);
  ok(r.count === 4 && r.uniq.length === 2 && r.docScroll <= r.innerWidth + 1 && r.noOverlap && r.boardHeight > 80,
    'P3 926：复盘 KPI 两列、页面不横向溢出且不遮主榜', r);
  await bench.setViewport(cdp, 1440, 900, 1);
  await sleep(160);
  await bench.settleFrames(cdp);
  await ev(`document.getElementById('recapToggle').click()`);
  await sleep(60);
  r = await ev(`(function(){return {recapHidden:document.getElementById('recap').hidden,bodyHidden:document.getElementById('recapBody').hidden,
    toggle:document.getElementById('recapToggle').textContent,aria:document.getElementById('recapToggle').getAttribute('aria-expanded'),
    boardHeight:document.getElementById('boardWrap').getBoundingClientRect().height};})()`);
  ok(!r.recapHidden && r.bodyHidden && r.toggle === '展开' && r.aria === 'false' && r.boardHeight > 80,
    '收起复盘只隐藏主体，标题行保留且主榜恢复空间', r);
  await ev(`document.getElementById('recapToggle').click()`);
  await sleep(60);
  r = await ev(`({bodyHidden:document.getElementById('recapBody').hidden,toggle:document.getElementById('recapToggle').textContent})`);
  ok(!r.bodyHidden && r.toggle === '收起', '复盘可再次展开', r);

  await ev(`document.getElementById('btnData').click()`);
  await sleep(80);
  r = await ev(`(function(){
    var d=document.getElementById('dataQojDetails'), s=document.getElementById('dataQojSummary');
    return {open:d.open,summary:s.textContent,modalNoticeHidden:document.querySelector('#dataOverlay .modal-notice').hidden};
  })()`);
  ok(r.open === true && /^(可选|#\d+)$/.test(r.summary), '数据源弹窗 QOJ 关联默认展开并显示自动匹配状态', r);
  r = await ev(`(function(){
    var m=document.querySelector('#dataOverlay .modal'), h=m.querySelector('.modal-head'), f=document.getElementById('dataUrl');
    return {radius:parseFloat(getComputedStyle(m).borderRadius),headH:h.getBoundingClientRect().height,
      fieldH:f.getBoundingClientRect().height,fieldBg:getComputedStyle(f).backgroundColor};
  })()`);
  ok(r.radius >= 14 && r.headH >= 54 && r.headH <= 58 && r.fieldH >= 34 && r.fieldH <= 38 && r.fieldBg === 'rgb(7, 11, 16)',
    'P3 数据源弹窗：头部 56px、字段深底 36px', r);
  await ev(`document.querySelector('#dataOverlay .icon-btn').click()`);
  await sleep(80);
  await ev(`document.getElementById('btnHelp').click()`);
  await sleep(80);
  await ev(`document.querySelector('.help-more > summary').click()`);
  await sleep(100);
  r = await ev(`(function(){
    var h=document.getElementById('helpOverlay'), box=document.querySelector('.tc-box'), curve=document.querySelector('#tcSvg .tc-curve');
    return {open:!h.hidden,details:document.querySelector('.help-more').open,boxRadius:box?parseFloat(getComputedStyle(box).borderRadius):0,
      curve:!!curve,stroke:curve?getComputedStyle(curve).stroke:''};
  })()`);
  ok(r.open && r.details && r.boxRadius >= 10 && r.curve && r.stroke === 'rgb(102, 184, 255)',
    'P3 帮助：规则展开、曲线容器与 accent 曲线统一', r);

  /* —— P4：键盘焦点环与 reduced-motion（只追加）—— */
  await ev(`document.querySelector('#helpOverlay .icon-btn').click()`);
  await bench.navigate(cdp, origin + BASE + '&t=3600', true, 60000);
  await bench.settleFrames(cdp);
  await sleep(120);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const ringSelectors = ['#btnPlay', '#search', '#timeline', '#myBarRecord', '#btnMyTeam', '#drawer .icon-btn', '#recordOverlay .btn.primary'];
  const badRings = [];
  for (const sel of ringSelectors) {
    const doc = await cdp.send('DOM.getDocument', { depth: 1 });
    const found = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: sel });
    if (!found.nodeId) { badRings.push({ sel, missing: true }); continue; }
    await cdp.send('CSS.forcePseudoState', { nodeId: found.nodeId, forcedPseudoClasses: ['focus-visible'] });
    const ring = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}), c=getComputedStyle(e);return {width:c.outlineWidth,style:c.outlineStyle,color:c.outlineColor,offset:c.outlineOffset};})()`);
    await cdp.send('CSS.forcePseudoState', { nodeId: found.nodeId, forcedPseudoClasses: [] });
    if (ring.width !== '2px' || ring.style !== 'solid' || ring.color !== 'rgb(102, 184, 255)') badRings.push({ sel, ring });
  }
  ok(badRings.length === 0, 'P4：品牌黄按钮/搜索/时间轴/训练条/抽屉/弹窗按钮均有 2px accent :focus-visible 焦点环', badRings);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(80);
  r = await ev(`(function(){
    VPApp._notify({ kind: 'ok', text: 'reduced-motion probe', key: 'rm-probe' });
    var tr=document.querySelector('#boardBody tr'); if(tr) tr.classList.add('jump-target');
    function d(sel){var e=document.querySelector(sel); if(!e) return null; var c=getComputedStyle(e); return {td:c.transitionDuration,an:c.animationName};}
    var o={btn:d('.btn.primary'),play:d('#btnPlay'),drawer:d('#drawer'),modal:d('#recordOverlay .modal'),notice:d('#noticeRail .notice'),record:d('#myBarRecord'),chk:d('.chk'),jump:d('#boardBody tr.jump-target')};
    if(tr) tr.classList.remove('jump-target'); VPApp._noticeCenter.clear(); VPApp._renderNotices();
    return o;
  })()`);
  const isOff = v => !!v && (v.td === '0s' || parseFloat(v.td) === 0);
  ok(isOff(r.btn) && isOff(r.play) && isOff(r.drawer) && isOff(r.record) && isOff(r.chk) && isOff(r.jump) &&
    r.modal && r.modal.an === 'none' && r.notice && r.notice.an === 'none' && isOff(r.notice),
    'P4：prefers-reduced-motion 下按钮/训练条/筛选/弹窗/通知/跳行均无过渡动画', r);
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  await sleep(60);
  await noError('结束后复盘/数据源');
  console.log(failed ? ('\n失败 ' + failed + ' 项') : '\n全部通过 ✓');
}
main().catch(e => { failed++; console.error('UX smoke fatal:', e.stack || e.message || e); })
  .finally(async function () {
    try { await bench.closeBrowser(browser); } catch (_) {}
    try { await bench.stopServer(server); } catch (_) {}
    process.exit(failed ? 1 : 0);
  });
