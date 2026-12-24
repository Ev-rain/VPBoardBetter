/* 榜单计算 Worker。只做纯计算，不触碰 DOM。 */
/* global importScripts, self */
'use strict';

importScripts('core.js');

var view = null;
var dataset = null;
var mode = '3h';

function postError(requestId, error) {
  self.postMessage({ type: 'error', requestId: requestId, message: String(error && error.message || error) });
}

self.onmessage = function (event) {
  var msg = event.data || {};
  try {
    if (msg.type === 'init' || msg.type === 'update') {
      if (msg.type === 'init') dataset = msg.dataset;
      else {
        dataset.myTeam = msg.myTeam;
        dataset.myRuns = msg.myRuns;
      }
      mode = msg.mode;
      view = dataset ? VP.buildView(dataset, mode) : null;
      self.postMessage({ type: 'ready', requestId: msg.requestId || 0, virtualDuration: view ? view.virtualDuration : 0 });
      return;
    }
    if (msg.type === 'compute') {
      if (!view) throw new Error('榜单 Worker 尚未初始化');
      var elapsed = Math.max(0, Number(msg.elapsed) || 0);
      var standings = VP.computeStandings(view, elapsed, !!msg.frozen, { onlyOfficial: !!msg.onlyOfficial });
      self.postMessage({ type: 'standings', requestId: msg.requestId, elapsed: elapsed, frozen: !!msg.frozen, onlyOfficial: !!msg.onlyOfficial, standings: standings });
    }
  } catch (e) {
    postError(msg.requestId, e);
  }
};
