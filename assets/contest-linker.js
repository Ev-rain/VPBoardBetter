/* 榜单 → QOJ。按 (id, version) 的官方赛事身份匹配；其余候选只按可能性供人工兜底。 */
'use strict';

const places = {
  nanjing: '南京', shanghai: '上海', beijing: '北京', xian: '西安', chengdu: '成都',
  hangzhou: '杭州', wuhan: '武汉', harbin: '哈尔滨', shenyang: '沈阳', guangzhou: '广州',
  changsha: '长沙', hefei: '合肥', qingdao: '青岛', tianjin: '天津', changchun: '长春',
  guilin: '桂林', weihai: '威海', mianyang: '绵阳', kunming: '昆明', hongkong: '香港',
  macau: '澳门', shenzhen: '深圳', nanchang: '南昌', qinhuangdao: '秦皇岛', jinan: '济南',
  zhengzhou: '郑州', chongqing: '重庆', xiamen: '厦门', jingzhou: '荆州', leshan: '乐山',
  nanning: '南宁', urumqi: '乌鲁木齐', jiaozuo: '焦作', xuzhou: '徐州', yinchuan: '银川',
  xiangtan: '湘潭', nanyang: '南阳', dalian: '大连', taipei: '台北',
  shaanxi: '陕西', hubei: '湖北', jiangxi: '江西', guizhou: '贵州', hebei: '河北',
  jilin: '吉林', liaoning: '辽宁', guangxi: '广西', henan: '河南', shandong: '山东', guangdong: '广东', heilongjiang: '黑龙江',
  sichuan: '四川', hunan: '湖南', jiangsu: '江苏', zhejiang: '浙江', fujian: '福建',
  anhui: '安徽', yunnan: '云南', gansu: '甘肃', hainan: '海南', qinghai: '青海',
  ningxia: '宁夏', xinjiang: '新疆', tibet: '西藏', neimenggu: '内蒙古'
};
const byChinese = new Map(Object.entries(places).map(([key, value]) => [value, key]));
const placePattern = new RegExp(Object.values(places).join('|') +
  '|\\b(?:' + Object.keys(places).join('|') + ')\\b', 'g');
const provinceKeys = new Set([
  'shaanxi', 'hubei', 'jiangxi', 'guizhou', 'hebei', 'jilin', 'liaoning', 'guangxi', 'henan',
  'shandong', 'guangdong', 'heilongjiang', 'sichuan', 'hunan', 'jiangsu', 'zhejiang', 'fujian',
  'anhui', 'yunnan', 'gansu', 'hainan', 'qinghai', 'ningxia', 'xinjiang', 'tibet', 'neimenggu'
]);
const siteParent = {
  nanjing: 'jiangsu', xian: 'shaanxi', chengdu: 'sichuan', hangzhou: 'zhejiang', wuhan: 'hubei',
  harbin: 'heilongjiang', shenyang: 'liaoning', guangzhou: 'guangdong', changsha: 'hunan',
  hefei: 'anhui', qingdao: 'shandong', changchun: 'jilin', guilin: 'guangxi', weihai: 'shandong',
  mianyang: 'sichuan', kunming: 'yunnan', shenzhen: 'guangdong', nanchang: 'jiangxi',
  qinhuangdao: 'hebei', jinan: 'shandong', zhengzhou: 'henan', xiamen: 'fujian', jingzhou: 'hubei',
  leshan: 'sichuan', nanning: 'guangxi', urumqi: 'xinjiang', jiaozuo: 'henan', xuzhou: 'jiangsu',
  yinchuan: 'ningxia', xiangtan: 'hunan', nanyang: 'henan', dalian: 'liaoning'
};

function text(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.name != null) return text(v.name);
    if (v.text != null) return text(v.text);
    if (v.texts) return text(v.texts['zh-CN'] || v.texts.zh || v.texts.en || '');
  }
  return String(v).trim();
}

function clean(value) {
  return text(value).normalize('NFKC').toLowerCase()
    .replace(/xi['’ -]an/g, 'xian').replace(/hong[ -]kong/g, 'hongkong')
    .replace(/macao|澳門/g, 'macau').replace(/ürümqi/g, 'urumqi')
    .replace(/[^a-z0-9\u3400-\u9fff]+/g, ' ').trim();
}

function sites(raw) {
  return Array.from(new Set((raw.match(placePattern) || []).map(s => byChinese.get(s) || s)));
}

function tokenList(raw, cities) {
  const out = new Set(raw.split(' ').filter(s => s.length > 1));
  for (const site of cities) { out.add(site); out.add(places[site]); }
  return Array.from(out);
}

function tokens(value) {
  const raw = clean(value);
  return tokenList(raw, sites(raw));
}

const regionMatchers = [
  ['southeastern europe', /\b(?:south\s*eastern|south-east)\s+europe\b|\bseerc\b/],
  ['southwestern europe', /\bsouth\s*west(?:ern)?\s+europe\b/],
  ['northwestern europe', /\bnorth\s*west(?:ern)?\s+europe\b/],
  ['northern europe', /\bnorthern\s+europe\b/],
  ['europe', /\beurope(?:an)?\b/],
  ['east continent', /\beast\s+continent\b/],
  ['asia', /\basia(?:n)?\b/],
  ['china', /\bchina\b|\bchinese\b/],
  ['north america', /\bnorth\s+america(?:n)?\b/],
  ['latin america', /\blatin\s+america(?:n)?\b/],
  ['africa', /\bafrica(?:n)?\b/],
  ['middle east', /\bmiddle\s+east\b/]
];
const regionParent = {
  china: 'asia', 'east continent': 'asia',
  'southeastern europe': 'europe', 'southwestern europe': 'europe',
  'northwestern europe': 'europe', 'northern europe': 'europe'
};

function regionsOf(raw) {
  const out = new Set();
  for (const [key, re] of regionMatchers) if (re.test(raw)) out.add(key);
  return Array.from(out);
}

const genericSiteWords = new Set(['regional', 'regionals', 'onsite', 'contest', 'programming', 'final', 'finals', 'online', 'asia', 'europe', 'africa', 'america', 'championship', 'invitational', 'provincial', 'national']);
function inferredSites(raw) {
  const out = new Set();
  const patterns = [
    /\b(?:asia|africa|europe|latin america|north america|middle east)\s+([a-z][a-z-]{2,})\s+(?:onsite\s+)?regional\b/g,
    /\b([a-z][a-z-]{2,})\s+(?:onsite\s+)?regional\s+(?:contest|programming)\b/g
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(raw))) {
      const word = m[1];
      if (!genericSiteWords.has(word)) out.add(word);
    }
  }
  return Array.from(out);
}

function dateOf(v) {
  if (!v) return null;
  // QOJ 的无时区时间按北京时间处理，避免系统时区和跨午夜造成日期误判。
  let s = text(v);
  if (/^\d{4}-\d\d-\d\d$/.test(s)) s += 'T00:00:00+08:00';
  if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(s)) s = s.replace(' ', 'T') + '+08:00';
  const n = Number(s);
  const ts = n > 0 ? (n < 1e12 ? n * 1000 : n) : Date.parse(s);
  return Number.isFinite(ts) ? ts : null;
}

function dayOf(start) {
  const ts = dateOf(start);
  return ts == null ? null : Math.floor((ts + 8 * 3600000) / 86400000);
}

function dayYear(day) {
  return day == null ? 0 : new Date(day * 86400000).getUTCFullYear();
}

function chineseNumber(n) {
  if (!n) return 0;
  if (/^\d+$/.test(n)) return +n;
  const digit = s => '零一二三四五六七八九'.indexOf(s);
  if (n.indexOf('十') < 0) return digit(n);
  const [tens, units] = n.split('十');
  return (tens ? digit(tens) : 1) * 10 + (units ? digit(units) : 0);
}

function editionOf(raw) {
  const m = /第\s*([零一二三四五六七八九十\d]+)\s*[届屆]|\b(\d{1,2})(?:st|nd|rd|th)\s+(?:icpc|ccpc)/.exec(raw);
  if (!m) return 0;
  return chineseNumber(m[1] || m[2]);
}

function familyOf(raw) {
  if (/\bicpc\b|国际大学生程序设计|international collegiate programming/i.test(raw)) return 'icpc';
  if (/\bccpc\b|中国大学生程序设计/i.test(raw)) return 'ccpc';
  return '';
}

function looksOfficial(raw) {
  return !!familyOf(raw) ||
    /international collegiate programming|collegiate programming|大学生程序设计|程序设计竞赛/i.test(raw);
}

function kindOf(raw, family, siteList) {
  if (/world\s+finals?|全球总决赛|世界总决赛/.test(raw)) return 'world';
  if (/ec[ -]?final|east continent final|东亚大陆/.test(raw)) return 'ecfinal';
  if (/\bonline\b|网络赛|网络预选赛|线上/.test(raw)) return 'online';
  if (/女生|women|\bgirls?\b|\bwfinal\b/.test(raw)) return 'girls';
  if (/高职|\bvocational\b|\bgaozhi\b/.test(raw)) return 'vocational';
  if (/\binvitational\b|邀请/.test(raw)) return 'invitational';
  if ((/\bfinals?\b|总决赛/.test(raw)) && !/\b(?:qualifier|qualification|preliminary|tryouts?)\b/.test(raw)) return 'final';
  if (/\bprovincial\b|省赛|[省市]大学生/.test(raw)) return 'provincial';
  if (/\bregional\b|\bregionals\b|区域赛|區域賽|赛区|\bsite\b/.test(raw)) return 'regional';
  return '';
}

function practiceOf(raw) {
  return /热身|熱身|练习|warm(?:ing)? ?up|practice|dress rehearsal/.test(raw);
}

function roundOf(raw, kind) {
  if (kind !== 'online') return 0;
  const m = /(?:contest|qualification|网络预选赛|网络赛)\s*(ii|i|2|1|二|一)\b/.exec(raw);
  if (!m) return 0;
  return /^(?:ii|2|二)$/.test(m[1]) ? 2 : 1;
}

function namedYearOf(raw) {
  const m = /(?:icpc|ccpc)\s*((?:19|20)\d{2})\b/.exec(raw) || /\b((?:19|20)\d{2})\b/.exec(raw);
  return m ? +m[1] : 0;
}

function seasonFromEdition(family, kind, edition) {
  if (!family || !edition || kind === 'provincial') return 0;
  return edition + (family === 'ccpc' ? 2014 : kind === 'world' ? 1976 : 1975);
}

function normalizeTitleKey(value) {
  let s = text(value).normalize('NFKC').toLowerCase();
  s = s.replace(/^[「『【“"][^」』】”"]{0,40}杯[」』】”"]\s*/g, '');
  s = s.replace(/^the\s+["“][^"”]+["”]\s+/g, '');
  s = s.replace(/[「『【“"][^」』】”"]{0,40}杯[」』】”"]/g, ' ');
  s = s.replace(/\s*[-—–]\s*(?:正式赛|正赛|热身赛)\s*$/g, ' ');
  s = s.replace(/\bthe\b/g, ' ');
  return clean(s);
}

const seriesRe = /universal cup|\bucup\b|petrozavodsk|\bopen cup\b|\bmoscow international workshops\b|\bosijek competitive programming camp\b/i;

function officialStartIndex(raw) {
  const patterns = [
    /(?:第\s*[零一二三四五六七八九十\d]+\s*[届屆]\s*)?(?:the\s+)?(?:(?:19|20)\d{2}\s+)?(?:the\s+)?(?:acm\s*[- ]?\s*)?(?:icpc|ccpc)\b/i,
    /(?:第\s*[零一二三四五六七八九十\d]+\s*[届屆]\s*)?(?:the\s+)?(?:(?:19|20)\d{2}\s+)?(?:the\s+)?(?:international collegiate programming|国际大学生程序设计|中国大学生程序设计)/i,
    /(?:The\s+)?(?:(?:(?:19|20)\d{2})|(?:\d{1,3}(?:st|nd|rd|th)))?\s*[A-Z][A-Za-z-]*(?:\s+[A-Z][A-Za-z-]*){0,6}?\s+(?:(?:Provincial|Collegiate)\s+){0,2}Programming\s+Contest/,
    /(?:19|20)\d{2}\s*年?\s*[^。.;]*?(?:大学生程序设计竞赛|程序设计竞赛)/
  ];
  let best = Infinity;
  for (const re of patterns) {
    const m = re.exec(raw);
    if (m && m.index < best) best = m.index;
  }
  return Number.isFinite(best) ? best : -1;
}

function trimOfficial(raw) {
  let at = officialStartIndex(raw);
  if (at < 0) return raw.trim();
  if (at > 0 && (raw[at - 1] === '(' || raw[at - 1] === '（')) at -= 1;
  let s = raw.slice(at);
  const m = seriesRe.exec(s);
  if (m && m.index > 0) s = s.slice(0, m.index);
  return s.replace(/[\s|｜;；,:，、\[\]【】]+$/g, '').trim();
}

function addClaim(out, seen, raw, type) {
  let s = raw.replace(/\s+/g, ' ').trim().replace(/^[\s|｜;；,，:：\-—–]+|[\s|｜;；,，:：\-—–]+$/g, '');
  if (!s) return;
  const key = type + '\u0000' + s.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ type, text: s });
}

function claimsFromTitle(value) {
  const title = text(value).normalize('NFKC').replace(/\s+/g, ' ').trim();
  const out = [], seen = new Set();
  if (!title) return out;

  function processPlain(raw) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s) return;
    const off = looksOfficial(s), series = seriesRe.test(s);
    if (off) {
      const official = trimOfficial(s);
      if (official) addClaim(out, seen, official, 'official');
    }
    if (series) addClaim(out, seen, s, 'series');
  }

  function processSegment(segment) {
    const s = String(segment || '').replace(/\s+/g, ' ').trim();
    if (!s) return;
    const parenRe = /[（(]([^()（）]*)[)）]/g;
    const inner = [];
    let m;
    while ((m = parenRe.exec(s))) inner.push(m[1]);
    const structural = inner.some(x => looksOfficial(x) || seriesRe.test(x));
    if (!structural) { processPlain(s); return; }
    for (const x of inner) if (looksOfficial(x) || seriesRe.test(x)) processSegment(x);
    // 只去掉承载独立声明的括号，保留 (Online Session)、(Div. 1) 等修饰。
    const outer = s.replace(parenRe, (whole, x) => (looksOfficial(x) || seriesRe.test(x)) ? ' ' : whole);
    if (outer.trim()) processPlain(outer);
  }

  const segments = title.split(/\s*(?:\||｜|;|；|\n)\s*/).map(x => x.trim()).filter(Boolean);
  for (const segment of segments) processSegment(segment);
  return out;
}

function contentTokens(value) {
  let s = clean(value);
  s = s.replace(/\b(?:the|of|and|contest|contests|programming|collegiate|international|icpc|ccpc|acm|regional|regionals|asia|china|online|warmup|warm|up|practice|final|finals|provincial|invitational|national|university|universities|championship|east|continent|site|special|session)\b/g, ' ');
  s = s.replace(/国际大学生程序设计竞赛|中国大学生程序设计竞赛|大学生程序设计竞赛|程序设计竞赛|区域赛|正式赛|热身赛|全国邀请赛|邀请赛|总决赛|网络赛|网络预选赛|女生专场|高职专场/g, ' ');
  const out = new Set(s.split(/\s+/).filter(x => x.length > 1));
  for (const run of s.match(/[\u3400-\u9fff]+/g) || []) {
    if (run.length === 1) out.add(run);
    for (let i = 0; i + 1 < run.length; i++) out.add(run.slice(i, i + 2));
  }
  return out;
}

function similarity(a, b) {
  if (!a || !b || !a.size || !b.size) return 0;
  let hit = 0;
  for (const x of a) if (b.has(x)) hit++;
  return 2 * hit / (a.size + b.size);
}

function parseClaim(claim, start) {
  const raw = clean(claim.text);
  const siteList = Array.from(new Set(sites(raw).concat(inferredSites(raw))));
  const series = claim.type === 'series';
  let family = familyOf(raw);
  let kind = kindOf(raw, family, siteList);
  let kindExplicit = !!kind;
  if (claim.type === 'official') {
    if (!kind && siteList.some(x => provinceKeys.has(x)) && /collegiate|programming contest|\bprovince\b|大学生程序设计|程序设计竞赛/.test(raw)) {
      kind = 'provincial';
      kindExplicit = true;
    }
    if (!kind && family && siteList.length) kind = 'regional';
  } else {
    family = '';
    kind = '';
    kindExplicit = false;
  }
  const practice = practiceOf(raw);
  const edition = editionOf(raw);
  const namedYear = namedYearOf(raw);
  const day = dayOf(start);
  let season = 0;
  if (claim.type === 'official') season = seasonFromEdition(family, kind, edition);
  const year = namedYear || season || dayYear(day);
  const regions = regionsOf(raw);
  const titleTokens = contentTokens(claim.text);
  const titleKey = normalizeTitleKey(claim.text);
  return {
    ...claim, raw, family, kind, sites: siteList, regions, practice, edition, namedYear, season, year,
    day, round: roundOf(raw, kind), titleTokens, titleKey, kindExplicit
  };
}

function parsePath(path) {
  const raw = String(path || '').normalize('NFKC').toLowerCase();
  const segs = raw.split('/').filter(Boolean);
  const out = { family: '', edition: 0, year: 0, practice: false, kind: '', kinds: [], round: 0, sites: [] };
  if (segs[0] === 'icpc') out.family = 'icpc';
  else if (segs[0] === 'ccpc') out.family = 'ccpc';
  else if (segs[0] === 'provincial-contest') out.kinds.push('provincial');
  if (out.family && /^\d{1,2}(?:st|nd|rd|th)$/.test(segs[1] || '')) out.edition = parseInt(segs[1], 10);
  if (segs[0] === 'provincial-contest' && /^(?:19|20)\d{2}$/.test(segs[1] || '')) out.year = +segs[1];
  const slug = segs[segs.length - 1] || '';
  out.practice = /(?:^|-)(?:warm-?up|warmup)$/.test(slug) || /\bwarm ?up\b/.test(clean(raw));
  if (/online/.test(slug)) out.kinds.push('online');
  if (/girl/.test(slug)) out.kinds.push('girls');
  if (/wfinal/.test(slug)) out.kinds.push('girls');
  if (/vocational/.test(slug)) out.kinds.push('vocational');
  if (/invit/.test(slug)) out.kinds.push('invitational');
  if (/ec-?final/.test(slug)) out.kinds.push('ecfinal');
  if (/world/.test(slug) && /final/.test(slug)) out.kinds.push('world');
  if (/final/.test(slug)) out.kinds.push('final');
  out.kinds = Array.from(new Set(out.kinds));
  out.kind = chooseKind(out.kinds);
  const m = /online-qualification-([12])/.exec(slug);
  if (m) out.round = +m[1];
  out.sites = sites(clean(raw));
  return out;
}

function chooseKind(values) {
  const order = ['world', 'ecfinal', 'online', 'girls', 'vocational', 'invitational', 'final', 'provincial', 'regional'];
  for (const k of order) if (values.includes(k)) return k;
  return '';
}

function pathKindsCompatible(kinds, titleKind) {
  if (kinds.includes(titleKind)) return true;
  return kinds.includes('provincial') && (titleKind === 'invitational' || titleKind === 'regional');
}

function boardIdentity(input) {
  const name = text(input && input.name), en = text(input && input.en), path = text(input && input.path);
  const start = input && input.start;
  const p = parsePath(path);
  const nameInfo = parseClaim({ type: 'official', text: name || path }, start);
  const enInfo = en ? parseClaim({ type: 'official', text: en }, start) : null;
  const infos = [nameInfo, enInfo].filter(Boolean);
  const day = dayOf(start);
  const titleKinds = infos.map(i => i.kind).filter(Boolean);
  const titleKind = chooseKind(titleKinds);
  const kind = chooseKind(titleKinds.concat(p.kinds));
  const family = p.family || nameInfo.family || (enInfo && enInfo.family) || '';
  const edition = p.edition || nameInfo.edition || (enInfo && enInfo.edition) || 0;
  const conflicts = [];
  for (const info of infos) {
    if (p.family && info.family && info.family !== p.family) conflicts.push('family');
  }
  const explicitTitleKinds = infos.filter(i => i.kindExplicit).map(i => i.kind).filter(Boolean);
  const explicitTitleKind = chooseKind(explicitTitleKinds);
  if (p.kinds.length && explicitTitleKind && !pathKindsCompatible(p.kinds, explicitTitleKind)) conflicts.push('kind');
  const pathSites = p.sites;
  const titleSites = Array.from(new Set([].concat(...infos.map(i => i.sites))));
  if (pathSites.length && titleSites.length && !siteListsCompatible(pathSites, titleSites)) conflicts.push('site');
  let derived = 0;
  if (p.family && p.edition && kind !== 'provincial') derived = seasonFromEdition(p.family, kind, p.edition);
  for (const info of infos) {
    if (kind === 'provincial') {
      if (p.year && info.namedYear && info.namedYear !== p.year) conflicts.push('year');
    } else if (derived && info.namedYear && info.namedYear !== derived) conflicts.push('year');
  }
  const siteSet = new Set([].concat(p.sites, nameInfo.sites, enInfo ? enInfo.sites : []));
  const regions = Array.from(new Set([].concat(nameInfo.regions, enInfo ? enInfo.regions : [])));
  let year = 0;
  if (kind === 'provincial') {
    year = p.year || nameInfo.namedYear || (enInfo && enInfo.namedYear) || dayYear(day);
  } else {
    year = derived || nameInfo.namedYear || (enInfo && enInfo.namedYear) || dayYear(day);
  }
  if (kind === 'provincial' && !year) year = nameInfo.year || (enInfo && enInfo.year) || 0;
  const titleKeys = [name, en].map(normalizeTitleKey).filter(Boolean);
  const titleSets = [name, en].filter(Boolean).map(contentTokens);
  return {
    name, en, path, day, kind, family, edition, year,
    sites: Array.from(siteSet), regions,
    practice: p.practice || nameInfo.practice || !!(enInfo && enInfo.practice),
    round: p.round || nameInfo.round || (enInfo && enInfo.round) || 0,
    titleKeys, titleSets, conflicts
  };
}

function intersects(a, b) {
  return a.some(x => b.includes(x));
}

function siteListsCompatible(a, b) {
  return a.some(x => b.some(y => x === y || siteParent[x] === y || siteParent[y] === x));
}

function siteRequired(kind) { return kind === 'regional' || kind === 'invitational' || kind === 'provincial'; }

function kindName(kind) {
  return ({ regional: '区域赛', invitational: '邀请赛', provincial: '省赛', online: '网络赛',
    ecfinal: 'EC Final', final: '总决赛', world: 'World Finals', girls: '女生赛', vocational: '高职赛' })[kind] || kind || '赛事';
}

function evidenceLabel(target) {
  const parts = [];
  if (target.family) parts.push(target.family.toUpperCase());
  parts.push(kindName(target.kind));
  if (target.year) parts.push(String(target.year));
  if (target.sites.length) parts.push(target.sites[0]);
  return parts.join(' · ');
}

function knownConflicts(target, claim) {
  if (target.practice !== claim.practice) return true;
  if (target.family && claim.family && target.family !== claim.family) return true;
  if (target.kind && claim.kind && target.kind !== claim.kind) return true;
  if (target.kind === 'online' && claim.kind === 'online' && target.round && claim.round && target.round !== claim.round) return true;
  if (target.year && claim.year && target.year !== claim.year) return true;
  if (target.edition && claim.edition && target.edition !== claim.edition) return true;
  if (target.sites.length && claim.sites.length && !intersects(target.sites, claim.sites)) return true;
  if (target.regions.length && claim.regions.length && !regionsCompatible(target.regions, claim.regions)) return true;
  return false;
}

function strongEvidence(target, claim) {
  if (target.conflicts && target.conflicts.length) return null;
  if (claim.type !== 'official') return null;
  if (target.practice !== claim.practice) return null;
  if (knownConflicts(target, claim)) return null;
  if (claim.titleKey && target.titleKeys.includes(claim.titleKey)) return '官方标题一致';
  if (!target.kind || target.kind !== claim.kind) return null;

  if (target.kind === 'provincial') {
    if ((target.family || claim.family) && target.family !== claim.family) return null;
  } else if (!target.family || !claim.family || target.family !== claim.family) {
    return null;
  }

  if (target.kind === 'online' && (!target.round || !claim.round || target.round !== claim.round)) return null;

  if (target.kind === 'provincial') {
    if (target.year && claim.year && target.year !== claim.year) return null;
    if (target.edition && claim.edition && target.edition !== claim.edition) return null;
    const yearMatch = (target.year && claim.year && target.year === claim.year) ||
      (target.edition && claim.edition && target.edition === claim.edition);
    if (!yearMatch) return null;
  } else {
    if (!target.year || !claim.year || target.year !== claim.year) return null;
  }

  if (siteRequired(target.kind)) {
    if (!target.sites.length || !claim.sites.length || !intersects(target.sites, claim.sites)) return null;
  } else if (target.sites.length && claim.sites.length && !intersects(target.sites, claim.sites)) {
    return null;
  }
  if (target.regions.length && claim.regions.length && !regionsCompatible(target.regions, claim.regions)) return null;
  return evidenceLabel(target);
}

function regionsCompatible(a, b) {
  return a.some(x => b.some(y => x === y || regionParent[x] === y || regionParent[y] === x));
}

function familyFactor(target, claim) {
  if (claim.type === 'series') return 1;
  if (target.family && claim.family) return target.family === claim.family ? 1 : 0.02;
  return 0.7;
}

function kindFactor(target, claim) {
  if (claim.type === 'series') return 1;
  if (target.kind && claim.kind) {
    if (target.kind === claim.kind) return 1;
    return ['online', 'girls', 'vocational', 'world', 'ecfinal'].includes(target.kind) ||
      ['online', 'girls', 'vocational', 'world', 'ecfinal'].includes(claim.kind) ? 0.01 : 0.05;
  }
  return 0.2;
}

function siteFactor(target, claim) {
  if (target.sites.length && claim.sites.length) return intersects(target.sites, claim.sites) ? 1 : 0.04;
  return 0.2;
}

function regionFactor(target, claim) {
  if (!target.regions.length || !claim.regions.length) return 0.8;
  if (!regionsCompatible(target.regions, claim.regions)) return 0.05;
  const same = target.regions.length === claim.regions.length && target.regions.every(x => claim.regions.includes(x));
  return same ? 1 : 0.9;
}

function practiceFactor(target, claim) {
  return target.practice === claim.practice ? 1 : 0.1;
}

function roundFactor(target, claim) {
  if (target.kind !== 'online' && claim.kind !== 'online') return 1;
  if (target.round && claim.round) return target.round === claim.round ? 1 : 0.05;
  return 0.8;
}

function yearFactor(target, claim) {
  if (!target.year) return 1;
  if (!claim.year) return 0.6;
  const gap = Math.abs(target.year - claim.year);
  if (gap === 0) return 1;
  if (gap === 1) return 0.25;
  if (gap === 2) return 0.05;
  return 0.01 * Math.pow(0.25, gap - 3);
}

function titleFactor(target, claim) {
  let sim = 0;
  for (const set of target.titleSets) sim = Math.max(sim, similarity(set, claim.titleTokens));
  return 0.7 + 0.3 * sim;
}

function dateFactor(target, claim) {
  if (target.day != null && claim.day != null) {
    const diff = Math.abs(target.day - claim.day);
    if (diff === 0) return 1;
    if (diff <= 1) return 0.98;
    return 0.95;
  }
  return 0.95;
}

function likelihood(target, claim) {
  return (claim.type === 'official' ? 1 : 0.35) *
    familyFactor(target, claim) * kindFactor(target, claim) *
    siteFactor(target, claim) * regionFactor(target, claim) *
    practiceFactor(target, claim) * roundFactor(target, claim) *
    yearFactor(target, claim) * titleFactor(target, claim) * dateFactor(target, claim);
}

const MIN_FALLBACK = 0.012;

function unitFromRow(row) {
  const titles = [];
  if (Array.isArray(row.titles)) titles.push(...row.titles);
  if (row.title) titles.push(row.title);
  const claims = [], seen = new Set();
  for (const title of titles) {
    for (const c of claimsFromTitle(title)) {
      const key = c.type + '\u0000' + c.text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      claims.push(parseClaim(c, row.start));
    }
  }
  return { id: text(row.id), version: text(row.version), start: text(row.start), title: text(row.title) || text(titles[0]), claims };
}

function optionOf(unit, title) {
  return { id: unit.id, version: unit.version, title, start: unit.start || '' };
}

function resolve(input, list, limit = 5) {
  const target = boardIdentity(input || {});
  const maxFallbacks = Math.max(0, Math.min(10, Number.isFinite(+limit) ? Math.floor(+limit) : 5));
  const units = new Map();
  for (const row of (Array.isArray(list) ? list : [])) {
    if (!row) continue;
    const u = unitFromRow(row);
    if (!u.claims.length) continue;
    const key = u.id + '\u0000' + u.version;
    const prev = units.get(key);
    if (prev) {
      const seen = new Set(prev.claims.map(c => c.type + '\u0000' + c.text.toLowerCase()));
      for (const c of u.claims) {
        const k = c.type + '\u0000' + c.text.toLowerCase();
        if (!seen.has(k)) { seen.add(k); prev.claims.push(c); }
      }
      if (!prev.start && u.start) prev.start = u.start;
    } else units.set(key, u);
  }

  const ranked = [];
  for (const unit of units.values()) {
    let strong = null, bestClaim = null, bestScore = -1;
    for (const claim of unit.claims) {
      const score = likelihood(target, claim);
      if (score > bestScore) { bestScore = score; bestClaim = claim; }
      const evidence = strongEvidence(target, claim);
      if (evidence && (!strong || score > strong.score)) strong = { unit, claim, evidence, score };
    }
    ranked.push({ unit, claim: bestClaim, score: bestScore, strong });
  }
  const strongAll = ranked.filter(x => x.strong);
  let status = 'none', best = null;
  if (strongAll.length === 1) {
    status = 'matched';
    const hit = strongAll[0].strong;
    best = { ...optionOf(hit.unit, hit.claim.text), evidence: hit.evidence };
  } else if (strongAll.length > 1) status = 'ambiguous';

  const bestKey = best ? best.id + '\u0000' + best.version : '';
  const fallbacks = [];
  for (const x of ranked) {
    if (bestKey && x.unit.id + '\u0000' + x.unit.version === bestKey) continue;
    if (!x.strong && x.score < MIN_FALLBACK) continue;
    const display = x.strong ? x.strong.claim : x.claim;
    fallbacks.push({ ...optionOf(x.unit, display ? display.text : x.unit.title), _score: x.score });
  }
  fallbacks.sort((a, b) => b._score - a._score || String(a.id).localeCompare(String(b.id)) || String(a.version).localeCompare(String(b.version)));
  const out = fallbacks.slice(0, maxFallbacks).map(x => ({ id: x.id, version: x.version, title: x.title, start: x.start }));
  if (status === 'matched') { /* 唯一强匹配已确定 */ }
  else if (status === 'ambiguous') status = 'ambiguous';
  else status = out.length ? 'weak' : 'none';
  return { status, best, fallbacks: out };
}

module.exports = { resolve, tokens };
