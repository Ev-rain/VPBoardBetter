'use strict';
// 需联网与 QOJ 目录。使用临时浏览器，不登录、不提交代码。
const assert = require('node:assert/strict');
const bench = require('./bench-ux');
const fs = require('node:fs');
const path = require('node:path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function test() {
  const server = await bench.startServer();
  let browser;
  try {
    browser = await bench.launchBrowser();
    const cdp = browser.cdp;
    const ev = code => bench.evaluate(cdp, code, true, 30000);
    async function until(code) {
      for (let i = 0; i < 360; ++i) {
        if (await ev(code)) return;
        await sleep(50);
      }
      throw Error(code + ' ' + await ev('document.querySelector("#dataOverlay").innerText.slice(0,900)'));
    }
    async function type(id, text) {
      await ev('document.getElementById("' + id + '").select()');
      await cdp.send('Input.insertText', { text });
    }
    async function click(selector) {
      const point = await ev('(() => {const node=document.querySelector(' + JSON.stringify(selector) +
        ');node.scrollIntoView({block:"nearest"});const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
      for (const type of ['mousePressed','mouseReleased'])
        await cdp.send('Input.dispatchMouseEvent', { ...point, type, button: 'left', clickCount: 1 });
    }
    async function shot(key) {
      if (!process.env.PICKER_SHOTS) return;
      await bench.settleFrames(cdp);
      const snap = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.PICKER_SHOTS + '/' + key + '.png', Buffer.from(snap.data, 'base64'));
    }
    await bench.setViewport(cdp, 1200, 780, 1);
    await bench.navigate(cdp, 'http://127.0.0.1:' + server.port + '/', false);
    await sleep(240);
    await shot('home');
    await click('#emptyLoad');
    await until('document.querySelector("#boardPickerList button")');
    await sleep(200);
    assert(await ev('dataQojDetails.open && document.activeElement === dataUrl && btnLoadOnline.disabled'));
    await shot('empty');
    await type('dataUrl', 'icpc/51st/no-such-board');
    await until('!btnLoadOnline.disabled');
    // 模拟上游 404，检查用户可以继续在同一面板选择。
    await ev('window.onlineLoader = Data.loadOnline; Data.loadOnline = async () => { throw Error("HTTP 404") }');
    await click('#btnLoadOnline');
    await until('loadStatus.classList.contains("error")');
    assert(await ev('document.activeElement===dataUrl && !dataOverlay.hidden && !loadStatus.innerText.includes("HTTP")'));
    await ev('Data.loadOnline=window.onlineLoader');
    for (const [province, suffix] of [['jiangsu','3756'], ['guangdong','3756?v=1']]) {
      await type('dataUrl', 'provincial-contest/2026/' + province);
      await until('dataQojSummary.innerText === "#3756" && dataQojState.innerText.includes("已自动选择")');
      await type('dataQoj', '3756');
      await until('dataQojState.innerText.includes("已手动选择")');
      assert.equal(await ev('VPApp.state.pendingBoardMeta.url'), 'https://qoj.ac/contest/' + suffix);
      assert.equal(await ev('qojPickerList.querySelectorAll("[aria-selected=true]").length'), 1);
    }
    await type('dataUrl', '武汉 2026');
    await until('document.querySelector("#board-0")?.innerText.includes("武汉站")');
    for (const [key,code] of [['ArrowDown',40],['Enter',13]]) {
      await cdp.send('Input.dispatchKeyEvent', { type:'keyDown', key, code:key, windowsVirtualKeyCode:code });
      await cdp.send('Input.dispatchKeyEvent', { type:'keyUp', key, code:key, windowsVirtualKeyCode:code });
    }
    await until('dataQojSummary.innerText === "#4694"');
    assert(await ev('document.querySelectorAll("#qojPickerList [aria-selected=true]").length===1 && !btnLoadOnline.disabled'));
    assert(await ev('VPApp.state.pendingBoardMeta.url.endsWith("4694?v=1") && qojPickerList.innerText.includes("2026 ICPC Asia Wuhan")'));
    await shot('wuhan');
    await type('dataQoj','NoSuchContestXYZ');
    await until('dataQojState.innerText.includes("没有结果")');
    assert(await ev('VPApp.state.pendingBoardMeta.url.endsWith("4694?v=1") && !btnLoadOnline.disabled'));
    await click('#btnDataQojDetect');
    await until('dataQojState.innerText.includes("已自动选择")');
    await bench.setViewport(cdp, 926, 680, 1);
    await shot('compact');
    for (const [w,h] of [[926,680],[820,600],[640,760],[390,740]]) {
      await bench.setViewport(cdp, w,h,1);
      await bench.settleFrames(cdp);
      assert(await ev('(() => { const r=btnLoadOnline.getBoundingClientRect(); return r.right<=innerWidth && r.bottom<=innerHeight && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===btnLoadOnline })()'), '按钮出界 '+w);
    }
    await bench.setViewport(cdp,926,680,1);
    await ev(`window.normalFetch=fetch; window.fetch=async function(url,opts){
      const r=await normalFetch(url,opts);
      if(String(url).includes('/api/qoj/resolve') && String(url).includes('warmup')) await new Promise(resolve=>setTimeout(resolve,600));
      return r;
    }`);
    await click('#board-3');
    await click('#board-2');
    await until('dataQojSummary.innerText === "#3799"');
    await click('#match-1');
    assert(await ev('dataQojSummary.innerText === "#2025"'));
    await sleep(700);
    assert(await ev('dataQojSummary.innerText === "#2025"'));
    await ev('window.fetch=normalFetch');
    await click('#btnDataQojDetect');
    await until('dataQojSummary.innerText === "#3799"');
    await type('dataQoj','https://qoj.ac/contest/3721');
    await until('dataQojSummary.innerText === "#3721" && qojPickerList.innerText.includes("Practice")');
    await type('dataUrl', 'https://xcpcio.com/zh/board/icpc/51st/wuhan?lang=zh#standings');
    await until('dataQojSummary.innerText === "#4694"');
    await bench.setViewport(cdp, 1200, 780, 1);
    assert(await ev('window.__benchLongSupported'));
    await ev('window.__benchLong={count:0,totalMs:0,maxMs:0}');
    const start = Date.now();
    await click('#btnLoadOnline');
    await until('dataOverlay.hidden && VPApp.state.standings && !board.hidden');
    const size = await ev('({teams:VPApp.state.dataset.teams.length, runs:VPApp.state.dataset.runs.length, problems:VPApp.state.view.problems.length, playing:VPApp.state.playing})');
    console.log('武汉站加载到首屏', Date.now() - start, 'ms', size);
    assert.deepEqual(size, {teams:438, runs:5015, problems:13, playing:false});
    await until('statusLeft.textContent.includes("4694")');
    await sleep(300);
    console.log('真实比赛加载长任务', await ev('window.__benchLong'));
    await shot('result');
    await click('#btnPlay');
    await until('VPApp.state.playing');
    await click('#btnPlay');
    await until('!VPApp.state.playing');
    await click('#myBarQoj');
    await until('!teamSetupOverlay.hidden');
    await sleep(240);
    await click('#btnTeamCreateContinue');
    await until('!qojOverlay.hidden && document.querySelector("#qojTabs .on").dataset.tab==="submit"');
    await sleep(260);
    await shot('qoj');
    console.log('QOJ 状态', await ev('qojContestStatus.innerText'));
    await click('#qojOverlay .icon-btn');
    const t0 = await ev('performance.now()');
    await click('#timeline');
    await until('!VPApp.state.standingsWorkerPending && VPApp.state.standingsElapsed === VPApp.state.elapsed');
    console.log('点击到榜单更新，含自动化与轮询耗时', Math.round(await ev('performance.now()')-t0), 'ms');
    async function moveMouse() {
      const count = await ev('window.__benchLong.count=0; VPApp.state.perf.count');
      for (let i=0; i<45; ++i) {
        await cdp.send('Input.dispatchMouseEvent', { type:'mouseMoved', x:100+i*10, y:320+i*6 });
        await sleep(12);
      }
      await bench.settleFrames(cdp);
      return ev('({redraws:VPApp.state.perf.count-'+count+',longTasks:window.__benchLong.count})');
    }
    const perf = await moveMouse();
    console.log('暂停时移动鼠标',perf);
    assert.equal(perf.redraws,0);
    await click('#btnPlay');
    await until('VPApp.state.playing');
    console.log('播放时移动鼠标',await moveMouse());
    await click('#btnPlay');
    await until('!VPApp.state.playing && !VPApp.state.standingsWorkerPending');
    assert(await ev('!!VPApp.state.standingsWorker && !VPApp.state.standingsWorkerFailed'));
    const sent = await ev('VPApp.state.standingsWorkerSeq');
    await ev('for (const t of [0.1,0.9,0.25,0.85,0.55]) VPApp._seekTo(VPApp.state.view.virtualDuration*t)');
    await until('!VPApp.state.standingsWorkerPending && VPApp.state.standingsElapsed === VPApp.state.elapsed');

    const computes = await ev('VPApp.state.standingsWorkerSeq') - sent;
    assert(computes <= 2, '快速连点只需要首尾两次计算');
    assert(await ev('VPApp.state.elapsed === VPApp.state.view.virtualDuration * 0.55'));
    console.log('连续 5 次跳转实际计算次数', computes);
    assert(await ev(`(() => {
      const s=VPApp.state;
      const expected=VP.computeStandings(s.view,s.elapsed,s.frozen,{onlyOfficial:s.officialOnly});
      return JSON.stringify(s.standings.rows)===JSON.stringify(expected.rows);
    })()`));
    await until('VPApp.state.elapsed > 100000');
    const elapsed = await ev('VPApp.state.elapsed');
    await click('#btnData');
    await until('dataQojSummary.innerText === "#4694" && !btnDataQojClear.hidden');
    await sleep(200);
    await click('#match-1');
    await click('#btnLoadOnline');
    await until('dataOverlay.hidden && statusLeft.textContent.includes("2609")');
    await click('#btnData');
    await until('dataQojSummary.innerText === "#2609" && dataQojState.innerText.includes("已手动选择")');
    await sleep(220);
    assert.equal(await ev('VPApp.state.elapsed'), elapsed);
    await click('#btnDataQojClear');
    await click('#btnLoadOnline');
    await until('dataOverlay.hidden && !statusLeft.textContent.includes("QOJ #")');
    assert.equal(await ev('VPApp.state.elapsed'), elapsed);
    await click('#myBarQoj');
    await until('!dataOverlay.hidden && btnLoadOnline.innerText==="保存关联"');
    await sleep(220);
    await type('dataQoj','武汉');
    await until('qojPickerList.innerText.includes("Wuhan")');
    await click('#dataOverlay .icon-btn');
    await until('!qojOverlay.hidden');
    await sleep(200);
    await click('#qojOverlay .icon-btn');
    await ev('VPApp._seekTo(VPApp.state.view.virtualDuration)');
    await until('!recap.hidden && !btnEditorial.hidden && !VPApp.state.standingsWorkerPending');
    assert(await ev('btnEditorial.innerText.includes("关联")'));
    await click('#btnEditorial');
    await until('!dataOverlay.hidden && dataQojDetails.open');
    await click('#dataOverlay .icon-btn');
    await until('dataOverlay.hidden');
    await ev(`window.normalFetch=fetch; window.__openedQoj=''; window.__editorialPick=true;
      window.fetch=async function(url,opts){
        const text=String(url);
        if(text.includes('/api/qoj/editorial')) return new Response(JSON.stringify({ok:true,
          pick:window.__editorialPick?{href:'https://qoj.ac/contest/1093/editorial/77',text:'Tutorials (zh-cn)'}:null,items:[]}),
          {headers:{'Content-Type':'application/json'}});
        if(text.includes('/api/open')) { window.__openedQoj=new URL(text,location.origin).searchParams.get('url');
          return new Response(JSON.stringify({ok:true}),{headers:{'Content-Type':'application/json'}}); }
        return normalFetch(url,opts);
      };
      VPApp.state.qoj.byContest[VPApp.state.qojKey]={url:'https://qoj.ac/contest/1093'};
      VPApp._seekTo(VPApp.state.view.virtualDuration);`);
    await until('btnEditorial.innerText.includes("打开题解")');
    await click('#btnEditorial');
    await until('window.__openedQoj.endsWith("/editorial/77")');
    console.log('中文题解按钮直接打开 zh-cn 附件');
    await ev(`window.__openedQoj=''; window.__editorialPick=false;
      VPApp.state.qoj.byContest[VPApp.state.qojKey]={url:'https://qoj.ac/contest/4694?v=1'};
      VPApp._seekTo(VPApp.state.view.virtualDuration);`);
    await until('btnEditorial.innerText.includes("QOJ 比赛页")');
    await click('#btnEditorial');
    await until('window.__openedQoj.includes("/contest/4694?v=1")');
    console.log('没有题解附件时打开关联比赛页');
    await ev('window.fetch=normalFetch');
    await click('#btnData');
    await until('!dataOverlay.hidden && dataQojDetails.open');
    const {root} = await cdp.send('DOM.getDocument');
    const {nodeId} = await cdp.send('DOM.querySelector', {nodeId:root.nodeId, selector:'#fileInput'});
    const files = ['config.json','team.json','run.json'].map(file => path.resolve(__dirname,'../fixtures/icpc_50th_nanjing',file));
    await cdp.send('DOM.setFileInputFiles', {nodeId, files});
    await until('dataOverlay.hidden && statusLeft.textContent.includes("2581") && VPApp.state.standingsView === VPApp.state.view');
    assert(await ev('VPApp.state.dataset.teams.length === 359 && !VPApp.state.playing && !VPApp.state.standingsWorkerFailed'));
    console.log('本地南京站读取与自动关联通过');
    assert(!await ev('document.documentElement.dataset.error'));
    console.log('选场、改选、恢复推荐、粘贴、开榜、跳转、保留进度与取消关联通过');
  } finally {
    await bench.closeBrowser(browser);
    await bench.stopServer(server);
  }
}
test().catch(e => { console.error(e); process.exitCode=1; });
