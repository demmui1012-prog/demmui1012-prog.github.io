/* TTINGKEY 집 확인 프로토타입
 * 주소 → (카카오 우편번호) 법정동코드·번지 → 건축물대장(표제부·전유부) + 국토부 실거래가(매매·전월세)
 * → 전세가율 · LTV · 주거 스트레스 지수
 */
(function () {
  'use strict';

  // ---------- 공공 API 경로 ----------
  var API_HOST = 'https://apis.data.go.kr/';
  var BLD_TITLE = '1613000/BldRgstHubService/getBrTitleInfo';
  var BLD_EXPOS = '1613000/BldRgstHubService/getBrExposPubuseAreaInfo';
  var RTMS = {
    apt:  { label: '아파트',      trade: '1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev', rent: '1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent', name: 'aptNm' },
    rh:   { label: '연립·다세대', trade: '1613000/RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade',         rent: '1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent',   name: 'mhouseNm' },
    offi: { label: '오피스텔',    trade: '1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade',     rent: '1613000/RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent', name: 'offiNm' },
    sh:   { label: '단독·다가구', trade: '1613000/RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade',         rent: '1613000/RTMSDataSvcSHRent/getRTMSDataSvcSHRent',   name: null }
  };

  var $ = function (id) { return document.getElementById(id); };
  var state = { addr: null };

  // ---------- 설정 ----------
  var cfg = loadCfg();
  function loadCfg() {
    try { return JSON.parse(localStorage.getItem('ttingkey.cfg')) || { mode: 'proxy' }; }
    catch (e) { return { mode: 'proxy' }; }
  }
  function applyCfgUI() {
    $('mode').value = cfg.mode || 'proxy';
    $('proxy').value = cfg.proxy || '';
    $('key').value = cfg.key || '';
    $('proxy-wrap').hidden = $('mode').value !== 'proxy';
    $('key-wrap').hidden = $('mode').value !== 'direct';
  }
  function cfgReady() {
    return (cfg.mode === 'proxy' && cfg.proxy) || (cfg.mode === 'direct' && cfg.key);
  }
  $('mode').addEventListener('change', function () {
    $('proxy-wrap').hidden = this.value !== 'proxy';
    $('key-wrap').hidden = this.value !== 'direct';
  });
  $('btn-save').addEventListener('click', function () {
    cfg = { mode: $('mode').value, proxy: $('proxy').value.trim().replace(/\/+$/, ''), key: $('key').value.trim() };
    localStorage.setItem('ttingkey.cfg', JSON.stringify(cfg));
    $('save-msg').textContent = cfgReady() ? '저장했어요.' : '값을 입력해 주세요.';
  });
  applyCfgUI();
  if (!cfgReady()) $('settings').open = true;

  // ---------- 주소 검색 ----------
  $('btn-addr').addEventListener('click', function () {
    if (!window.daum || !daum.Postcode) { showStatus('주소 검색 도구를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.', true); return; }
    new daum.Postcode({
      oncomplete: function (d) {
        var jibunAddr = d.jibunAddress || d.autoJibunAddress || '';
        var m = jibunAddr.match(/(산\s*)?(\d+)(?:-(\d+))?\s*$/);
        state.addr = {
          road: d.roadAddress || d.autoRoadAddress || '',
          jibunAddr: jibunAddr,
          bcode: d.bcode,
          bname: d.bname,
          buildingName: d.buildingName || '',
          apartment: d.apartment === 'Y',
          san: !!(m && m[1]),
          bun: m ? m[2] : '',
          ji: m && m[3] ? m[3] : '0'
        };
        $('addr').value = state.addr.road || jibunAddr;
        $('addr-detail').innerHTML = '지번: ' + esc(jibunAddr) + (state.addr.buildingName ? ' · ' + esc(state.addr.buildingName) : '') +
          (state.addr.bun ? '' : ' <span style="color:var(--bad)">(번지를 찾지 못했어요. 다른 주소로 선택해 주세요)</span>');
        $('btn-run').disabled = !state.addr.bun || !state.addr.bcode;
      }
    }).open();
  });

  $('btn-run').addEventListener('click', function () {
    if (!cfgReady()) {
      $('settings').open = true;
      showStatus('먼저 아래 "API 연결 설정"에서 프록시 주소나 인증키를 저장해 주세요. 지금은 "예시 데이터로 보기"로 화면을 미리 볼 수 있어요.', true);
      $('settings').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    run(state.addr, liveFetcher(), false);
  });
  $('btn-demo').addEventListener('click', function () {
    run(window.TTINGKEY_SAMPLE.addr, demoFetcher(), true);
  });

  // ---------- 데이터 가져오기 ----------
  function buildUrl(path, params) {
    var qs = Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    if (cfg.mode === 'direct') return API_HOST + path + '?serviceKey=' + encodeURIComponent(cfg.key) + '&' + qs;
    return cfg.proxy + '/' + path + '?' + qs;
  }

  function parseResponse(text) {
    text = text.trim();
    var code, msg, items = [], total = 0;
    if (text.charAt(0) === '{') {
      var j = JSON.parse(text);
      var r = j.response || j;
      code = r.header && r.header.resultCode; msg = r.header && r.header.resultMsg;
      var body = r.body || {};
      total = +body.totalCount || 0;
      var it = body.items && body.items.item;
      items = !it ? [] : Array.isArray(it) ? it : [it];
    } else {
      var doc = new DOMParser().parseFromString(text, 'text/xml');
      var pick = function (sel) { var n = doc.querySelector(sel); return n ? n.textContent.trim() : ''; };
      code = pick('resultCode') || pick('returnReasonCode');
      msg = pick('resultMsg') || pick('returnAuthMsg') || pick('errMsg');
      total = +pick('totalCount') || 0;
      doc.querySelectorAll('item').forEach(function (node) {
        var o = {};
        for (var c = node.firstElementChild; c; c = c.nextElementSibling) o[c.tagName] = c.textContent.trim();
        items.push(o);
      });
    }
    var ok = ['00', '000', '0', '03', '003'].indexOf(String(code)) >= 0 || (!code && items.length);
    if (!ok) throw new Error(apiErrorText(code, msg));
    return { items: items, total: total };
  }

  function apiErrorText(code, msg) {
    var m = String(msg || '');
    if (/SERVICE_KEY|SERVICE KEY|not registered|등록되지/i.test(m) || code === '30') return '인증키가 등록되지 않았거나 이 API 활용신청이 아직 승인되지 않았어요. (승인 후 실제 사용까지 1~2시간 걸릴 수 있어요)';
    if (/LIMITED|EXCEEDS|초과/i.test(m) || code === '22') return '오늘 사용할 수 있는 조회 횟수를 넘었어요.';
    if (/ACCESS DENIED|DEADLINE|기간/i.test(m) || code === '20' || code === '31') return '이 API 사용 권한이 없거나 활용 기간이 끝났어요.';
    return '공공 API 오류: ' + (m || '알 수 없는 응답') + (code ? ' (코드 ' + code + ')' : '');
  }

  function liveFetcher() {
    return async function (path, params) {
      var all = [], page = 1, rows = params.numOfRows || 1000;
      while (true) {
        var p = Object.assign({}, params, { pageNo: page, numOfRows: rows });
        var res;
        try { res = await fetch(buildUrl(path, p)); }
        catch (e) {
          throw new Error(cfg.mode === 'direct'
            ? '브라우저가 공공데이터포털에 직접 접속하지 못했어요(CORS 차단일 가능성이 커요). 설정 안내서의 "프록시 만들기"로 연결해 주세요.'
            : '프록시 주소에 접속하지 못했어요. 주소가 맞는지 확인해 주세요.');
        }
        var text = await res.text();
        if (!res.ok && !/^\s*[<{]/.test(text)) throw new Error('서버 응답 오류 (' + res.status + '): ' + text.slice(0, 120));
        var out = parseResponse(text);
        all = all.concat(out.items);
        if (all.length >= out.total || out.items.length < rows || page >= 10) break;
        page++;
      }
      return all;
    };
  }

  function demoFetcher() {
    var S = window.TTINGKEY_SAMPLE;
    return async function (path, params) {
      await new Promise(function (r) { setTimeout(r, 40); });
      if (path === BLD_TITLE) return S.title;
      if (path === BLD_EXPOS) return S.expos.filter(function (x) {
        return (!params.dongNm || x.dongNm === params.dongNm) && (!params.hoNm || x.hoNm === params.hoNm);
      });
      var ym = params.DEAL_YMD;
      var src = /Rent/.test(path) ? S.rents : S.trades;
      return src.filter(function (x) { return x.dealYear + pad(x.dealMonth, 2) === ym; });
    };
  }

  async function pool(tasks, n) {
    var out = new Array(tasks.length), i = 0;
    async function worker() { while (i < tasks.length) { var k = i++; out[k] = await tasks[k](); } }
    await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, worker));
    return out;
  }

  // ---------- 메인 흐름 ----------
  async function run(addr, get, demo) {
    $('result').hidden = true;
    $('btn-run').disabled = true;
    try {
      var sigungu = addr.bcode.slice(0, 5), bjdong = addr.bcode.slice(5);
      var dongIn = demo ? '' : $('dong').value.trim(), hoIn = demo ? '' : $('ho').value.trim();
      if (demo) { dongIn = addr.dong || ''; hoIn = addr.ho || ''; }
      var months = demo ? 12 : +$('months').value;
      var baseParams = { sigunguCd: sigungu, bjdongCd: bjdong, platGbCd: addr.san ? '1' : '0', bun: pad(addr.bun, 4), ji: pad(addr.ji, 4), _type: 'json' };

      showStatus('건축물대장을 확인하는 중…');
      var titles = await get(BLD_TITLE, Object.assign({ numOfRows: 100 }, baseParams));
      var expos = [];
      if (hoIn) {
        var ep = Object.assign({ numOfRows: 100 }, baseParams, { hoNm: normHo(hoIn) });
        if (dongIn) ep.dongNm = normDong(dongIn);
        try { expos = await get(BLD_EXPOS, ep); } catch (e) { expos = []; }
      }
      var bld = analyzeBuilding(titles, expos, addr);

      var type = demo ? addr.type : $('htype').value;
      if (type === 'auto') type = bld.inferredType;
      var api = RTMS[type];

      var yms = lastMonths(months);
      showStatus(api.label + ' 실거래가를 불러오는 중… (' + yms.length + '개월 × 매매·전월세)');
      var tasks = [];
      yms.forEach(function (ym) {
        tasks.push(function () { return get(api.trade, { LAWD_CD: sigungu, DEAL_YMD: ym }).then(function (r) { return r.map(function (x) { return normTrade(x, api); }); }); });
        tasks.push(function () { return get(api.rent, { LAWD_CD: sigungu, DEAL_YMD: ym }).then(function (r) { return r.map(function (x) { return normRent(x, api); }); }); });
      });
      var chunks = await pool(tasks, 4);
      var trades = [], rents = [];
      chunks.forEach(function (c, i) { (i % 2 === 0 ? trades : rents).push.apply(i % 2 === 0 ? trades : rents, c); });

      var market = analyzeMarket(trades, rents, addr, type, bld);
      var my = { deposit: +$('my-deposit').value || 0, lien: +$('my-lien').value || 0 };
      if (demo) my = { deposit: addr.myDeposit || 0, lien: addr.myLien || 0 };
      var risk = scoreRisk(bld, market, my, type);

      render({ addr: addr, bld: bld, market: market, risk: risk, my: my, type: type, months: months, demo: demo });
      hideStatus();
    } catch (e) {
      console.error(e);
      showStatus(e.message || String(e), true);
    } finally {
      $('btn-run').disabled = !(state.addr && state.addr.bun);
    }
  }

  // ---------- 건축물대장 분석 ----------
  function analyzeBuilding(titles, expos, addr) {
    var b = { found: titles.length > 0, titles: titles, expos: expos };
    if (!b.found) { b.inferredType = addr.apartment ? 'apt' : 'rh'; return b; }
    var main = titles.find(function (t) { return /주건축물/.test(t.mainAtchGbCdNm || ''); }) || titles[0];
    b.main = main;
    b.name = main.bldNm || addr.buildingName || '';
    b.purpose = main.mainPurpsCdNm || '';
    b.etcPurpose = main.etcPurps || '';
    b.structure = main.strctCdNm || '';
    b.useApr = main.useAprDay || '';
    b.floors = (main.grndFlrCnt || '?') + '층' + (+main.ugrndFlrCnt ? ' / 지하 ' + main.ugrndFlrCnt + '층' : '');
    b.households = [main.hhldCnt && +main.hhldCnt ? '세대 ' + main.hhldCnt : '', main.fmlyCnt && +main.fmlyCnt ? '가구 ' + main.fmlyCnt : '', main.hoCnt && +main.hoCnt ? '호 ' + main.hoCnt : ''].filter(Boolean).join(' · ');
    b.regKind = main.regstrKindCdNm || '';
    b.totArea = +main.totArea || 0;
    b.age = b.useApr && b.useApr.length >= 4 ? new Date().getFullYear() - +b.useApr.slice(0, 4) : null;

    // 호 단위 용도(전유부)
    var unit = expos.find(function (x) { return /전유/.test(x.exposPubuseGbCdNm || ''); });
    if (unit) {
      b.unit = { purpose: unit.mainPurpsCdNm || '', etc: unit.etcPurps || '', area: +unit.area || 0, dong: unit.dongNm, ho: unit.hoNm };
    }
    var allPurps = titles.map(function (t) { return (t.mainPurpsCdNm || '') + ' ' + (t.etcPurps || ''); }).join(' ');
    var p = (b.unit ? b.unit.purpose + ' ' + b.unit.etc : b.purpose + ' ' + b.etcPurpose);

    // 주택 유형 추정
    if (/아파트/.test(p)) b.inferredType = 'apt';
    else if (/오피스텔/.test(p)) b.inferredType = 'offi';
    else if (/다세대|연립/.test(p)) b.inferredType = 'rh';
    else if (/단독|다가구|다중/.test(p)) b.inferredType = 'sh';
    else if (/공동주택/.test(p)) b.inferredType = addr.apartment ? 'apt' : 'rh';
    else b.inferredType = addr.apartment ? 'apt' : 'rh';

    // 용도 판정
    var unitPurpose = b.unit ? b.unit.purpose + ' ' + b.unit.etc : '';
    var target = unitPurpose || (b.purpose + ' ' + b.etcPurpose);
    if (/근린생활/.test(target)) b.useLevel = 'neighborhood';
    else if (/오피스텔|업무시설/.test(target)) b.useLevel = 'officetel';
    else if (/공동주택|단독주택|아파트|다세대|연립|다가구/.test(target)) b.useLevel = 'residential';
    else b.useLevel = 'other';
    b.mixedNeighborhood = !b.unit && /근린생활/.test(allPurps) && b.useLevel === 'residential';
    b.unitOkInMixed = !!b.unit && /근린생활/.test(allPurps) && b.useLevel === 'residential';
    return b;
  }

  // ---------- 실거래 정리 ----------
  function money(v) { return +String(v || '').replace(/[^\d]/g, '') || 0; }
  function normTrade(x, api) {
    return {
      kind: 'trade',
      ymd: x.dealYear + pad(x.dealMonth, 2) + pad(x.dealDay, 2),
      name: api.name ? (x[api.name] || '') : '',
      umd: (x.umdNm || '').trim(),
      jibun: (x.jibun || '').trim(),
      area: +(x.excluUseAr || x.totalFloorAr || 0),
      floor: x.floor || '',
      price: money(x.dealAmount),
      cancelled: (x.cdealType || '').trim() === 'O',
      buildYear: x.buildYear || ''
    };
  }
  function normRent(x, api) {
    var monthly = money(x.monthlyRent);
    return {
      kind: 'rent',
      ymd: x.dealYear + pad(x.dealMonth, 2) + pad(x.dealDay, 2),
      name: api.name ? (x[api.name] || '') : '',
      umd: (x.umdNm || '').trim(),
      jibun: (x.jibun || '').trim(),
      area: +(x.excluUseAr || x.totalFloorAr || 0),
      floor: x.floor || '',
      deposit: money(x.deposit),
      monthly: monthly,
      jeonse: monthly === 0,
      contractType: x.contractType || ''
    };
  }

  function analyzeMarket(trades, rents, addr, type, bld) {
    var bun = String(+addr.bun), ji = String(+addr.ji);
    var targetJibun = ji === '0' ? bun : bun + '-' + ji;
    var sameUmd = function (r) { return r.umd && addr.bname && (r.umd === addr.bname || r.umd.indexOf(addr.bname) >= 0 || addr.bname.indexOf(r.umd) >= 0); };
    var sameLot = function (r) { return sameUmd(r) && (r.jibun === targetJibun || (r.jibun === bun && ji === '0')); };

    trades = trades.filter(function (r) { return !r.cancelled && r.price > 0; });
    var dongTrades = trades.filter(sameUmd), dongRents = rents.filter(sameUmd);
    var bTrades = type === 'sh' ? [] : dongTrades.filter(sameLot);
    var bRents = type === 'sh' ? [] : dongRents.filter(sameLot);

    var scope = (bTrades.length || bRents.length) ? 'building' : 'dong';
    var T = scope === 'building' ? bTrades : dongTrades;
    var R = scope === 'building' ? bRents : dongRents;
    T.sort(byDateDesc); R.sort(byDateDesc);

    // 기준 면적: 호 전유면적 > 가장 많이 거래된 면적
    var targetArea = bld.unit && bld.unit.area ? bld.unit.area : modeArea(T.concat(R));
    var near = function (r) { return targetArea && Math.abs(r.area - targetArea) <= Math.max(3, targetArea * 0.06); };

    var saleSame = T.filter(near).slice(0, 5);
    var jeonseAll = R.filter(function (r) { return r.jeonse && r.deposit > 0; });
    var jeonseSame = jeonseAll.filter(near).slice(0, 5);

    var estSale = null, saleBasis = '';
    if (saleSame.length) { estSale = median(saleSame.map(function (r) { return r.price; })); saleBasis = '같은 면적대 최근 매매 ' + saleSame.length + '건 중간값'; }
    else if (T.length && targetArea) { estSale = median(T.slice(0, 10).map(function (r) { return r.price / r.area; })) * targetArea; saleBasis = '최근 매매 ㎡당 가격 × 기준 면적 추정'; }
    else if (dongTrades.length && targetArea) { estSale = median(dongTrades.slice(0, 20).map(function (r) { return r.price / r.area; })) * targetArea; saleBasis = '같은 동 매매 ㎡당 가격 × 기준 면적 추정'; }

    var estJeonse = null, jeonseBasis = '';
    if (jeonseSame.length) { estJeonse = median(jeonseSame.map(function (r) { return r.deposit; })); jeonseBasis = '같은 면적대 최근 전세 ' + jeonseSame.length + '건 중간값'; }
    else if (jeonseAll.length && targetArea) { estJeonse = median(jeonseAll.slice(0, 10).map(function (r) { return r.deposit / r.area; })) * targetArea; jeonseBasis = '최근 전세 ㎡당 보증금 × 기준 면적 추정'; }

    return {
      scope: scope, targetJibun: targetJibun, targetArea: targetArea,
      trades: T, rents: R, dongTradeCount: dongTrades.length, dongRentCount: dongRents.length,
      buildingTradeCount: bTrades.length, buildingRentCount: bRents.length,
      estSale: estSale ? Math.round(estSale) : null, saleBasis: saleBasis,
      estJeonse: estJeonse ? Math.round(estJeonse) : null, jeonseBasis: jeonseBasis,
      jeonseRatio: estSale && estJeonse ? estJeonse / estSale : null,
      complexName: (T[0] || R[0] || {}).name || ''
    };
  }

  // ---------- 위험 점수 ----------
  function scoreRisk(bld, m, my, type) {
    var f = [];
    // 1) 보증금 비율 (최대 45)
    var ratio = null, ratioLabel = '';
    if (m.estSale && my.deposit) {
      ratio = (my.deposit + (my.lien || 0)) / m.estSale;
      ratioLabel = my.lien ? 'LTV (근저당+내 보증금 ÷ 매매가)' : '내 보증금 ÷ 매매가';
    } else if (m.jeonseRatio) { ratio = m.jeonseRatio; ratioLabel = '시세 전세가율'; }
    var rp = ratio == null ? 15 : ratio >= 0.9 ? 45 : ratio >= 0.8 ? 35 : ratio >= 0.7 ? 22 : ratio >= 0.6 ? 10 : 0;
    f.push({ label: ratioLabel || '전세가율 (데이터 부족)', value: ratio == null ? '계산 불가' : pct(ratio), pts: rp, max: 45 });

    // 2) 건축물 용도 (최대 30)
    var up = !bld.found ? 12 : { residential: bld.mixedNeighborhood ? 5 : 0, officetel: 10, neighborhood: 28, other: 30 }[bld.useLevel];
    var uv = !bld.found ? '대장 조회 안 됨' : bld.unit ? (bld.unit.purpose + (bld.unit.etc ? ' (' + bld.unit.etc + ')' : '')) : (bld.purpose + (bld.etcPurpose ? ' (' + bld.etcPurpose + ')' : ''));
    f.push({ label: '건축물 용도', value: uv, pts: up, max: 30 });

    // 3) 노후도 (최대 10)
    var ap = bld.age == null ? 3 : bld.age >= 30 ? 10 : bld.age >= 15 ? 5 : 0;
    f.push({ label: '건물 나이', value: bld.age == null ? '정보 없음' : bld.age + '년', pts: ap, max: 10 });

    // 4) 거래 데이터 (최대 15)
    var n = m.scope === 'building' ? m.buildingTradeCount + m.buildingRentCount : 0;
    var dp = m.scope === 'dong' ? 15 : n >= 10 ? 0 : n >= 3 ? 5 : 10;
    f.push({ label: '이 건물 거래 수 (시세 신뢰도)', value: m.scope === 'dong' ? '없음 → 동 평균 사용' : n + '건', pts: dp, max: 15 });

    var total = f.reduce(function (s, x) { return s + x.pts; }, 0);
    var level = total >= 60 ? 'bad' : total >= 30 ? 'warn' : 'good';
    // 치명적 요인은 점수와 관계없이 '위험'으로 표시
    var critical = (ratio != null && ratio >= 0.9) || (bld.found && (bld.useLevel === 'neighborhood' || bld.useLevel === 'other'));
    if (critical) { level = 'bad'; total = Math.max(total, 60); }
    return { factors: f, total: total, level: level, ratio: ratio };
  }

  // ---------- 화면 ----------
  function render(o) {
    var b = o.bld, m = o.market, r = o.risk, h = [];
    var lvText = { good: '양호', warn: '주의', bad: '위험' }[r.level];

    if (o.demo) h.push('<div class="banner">지금 보는 화면은 <b>가상의 예시 데이터</b>입니다. 실제 주소의 정보가 아니에요.</div>');

    h.push('<div class="card"><h2>' + esc(o.addr.road || o.addr.jibunAddr) + '</h2>' +
      '<p class="small muted">' + esc(o.addr.jibunAddr) + ' · ' + RTMS[o.type].label + (b.name || m.complexName ? ' · ' + esc(b.name || m.complexName) : '') + '</p>' +
      '<div class="score"><div class="gauge lv-' + r.level + '"><div>' + r.total + '<small>' + lvText + '</small></div></div>' +
      '<ul class="factors">' + r.factors.map(function (x) {
        return '<li><span>' + esc(x.label) + '<br><span class="muted small">' + esc(x.value) + '</span></span><span class="pill ' + lvClass(x.pts / x.max) + '">' + x.pts + ' / ' + x.max + '</span></li>';
      }).join('') + '</ul></div>' +
      '<p class="small muted">주거 스트레스 지수: 0~29 양호 · 30~59 주의 · 60 이상 위험. 보증금 비율 90% 이상이거나 근생·비주거 용도면 점수와 관계없이 위험으로 표시합니다. 띵키가 자체적으로 정한 참고 지표입니다.</p></div>');

    // 경고
    var alerts = [];
    if (b.found && b.useLevel === 'neighborhood') alerts.push(['bad', '<b>근린생활시설(근생)</b>로 등록된 공간입니다. 법적으로 주택이 아니라서 전세자금대출·전세보증보험(HUG·HF) 가입이 거절될 수 있고, 주거용으로 불법 개조된 경우 이행강제금이 부과될 수 있어요.']);
    if (b.found && b.useLevel === 'officetel') alerts.push(['warn', '<b>오피스텔(업무시설)</b>입니다. 주거용으로 쓸 수 있는지, 전입신고가 가능한지 계약 전에 확인하세요.']);
    if (b.found && b.useLevel === 'other') alerts.push(['bad', '건축물 용도가 <b>' + esc(b.purpose) + '</b>입니다. 주거용 건물이 아닐 수 있어요.']);
    if (b.mixedNeighborhood) alerts.push(['warn', '이 건물에는 근린생활시설 용도가 함께 있어요. 계약하려는 호가 주택 용도인지 <b>동·호를 입력</b>해 다시 확인해 보세요.']);
    if (b.unitOkInMixed) alerts.push(['good', esc(b.unit.ho) + '는 건축물대장 전유부에서 <b>주택 용도(' + esc(b.unit.purpose) + ')</b>로 확인됐어요. 다만 같은 건물에 근린생활시설 호실이 있으니 다른 호와 혼동하지 마세요.']);
    if (!b.found) alerts.push(['warn', '이 번지의 건축물대장을 찾지 못했어요. 무허가 건물이거나 번지가 다를 수 있습니다.']);
    if (r.ratio != null && r.ratio >= 0.8) alerts.push(['bad', '보증금이 매매가의 <b>' + pct(r.ratio) + '</b>입니다. 집값이 조금만 떨어져도 보증금을 돌려받지 못할 위험(깡통전세)이 커요. HUG 전세보증보험은 보증금이 주택가격의 90% 이하일 때만 가입할 수 있어요.']);
    else if (r.ratio != null && r.ratio >= 0.7) alerts.push(['warn', '보증금 비율이 <b>' + pct(r.ratio) + '</b>로 다소 높아요. 등기부등본의 근저당과 보증보험 가입 가능 여부를 꼭 확인하세요.']);
    if (m.scope === 'dong') alerts.push(['warn', '이 건물의 거래 기록이 없어 <b>같은 동(' + esc(o.addr.bname) + ') 전체 거래</b>로 시세를 추정했어요. 실제와 차이가 클 수 있어요.']);
    alerts.push(['warn', '<b>위반건축물 여부</b>와 <b>근저당·압류</b>는 공공 API로 확인할 수 없어요. <a href="https://www.gov.kr" target="_blank" rel="noopener">정부24</a>에서 건축물대장(위반건축물 표시)을, <a href="http://www.iros.go.kr" target="_blank" rel="noopener">인터넷등기소</a>에서 등기부등본을 직접 확인하세요.']);
    h.push('<div class="card"><h3>확인해야 할 점</h3>' + alerts.map(function (a) { return '<div class="alert ' + a[0] + '">' + a[1] + '</div>'; }).join('') + '</div>');

    // 시세 요약
    h.push('<div class="card"><h3>실거래가 기준 시세 (최근 ' + o.months + '개월)</h3><dl class="kv">' +
      '<dt>기준 면적</dt><dd>' + (m.targetArea ? m.targetArea.toFixed(1) + '㎡ (약 ' + (m.targetArea / 3.3058).toFixed(1) + '평)' + (b.unit && b.unit.area ? ' · ' + esc(b.unit.ho) + ' 전유면적' : ' · 가장 많이 거래된 면적') : '-') + '</dd>' +
      '<dt>추정 매매가</dt><dd>' + (m.estSale ? won(m.estSale) + ' <span class="muted small">(' + m.saleBasis + ')</span>' : '매매 기록 없음') + '</dd>' +
      '<dt>추정 전세가</dt><dd>' + (m.estJeonse ? won(m.estJeonse) + ' <span class="muted small">(' + m.jeonseBasis + ')</span>' : '전세 기록 없음') + '</dd>' +
      '<dt>시세 전세가율</dt><dd>' + (m.jeonseRatio ? '<span class="pill ' + ratioClass(m.jeonseRatio) + '">' + pct(m.jeonseRatio) + '</span>' : '계산 불가') + '</dd>' +
      (o.my.deposit ? '<dt>내 보증금 비율</dt><dd>' + (m.estSale ? '<span class="pill ' + ratioClass(o.my.deposit / m.estSale) + '">' + pct(o.my.deposit / m.estSale) + '</span> (' + won(o.my.deposit) + ' ÷ ' + won(m.estSale) + ')' : '매매가가 없어 계산 불가') + '</dd>' : '') +
      (o.my.deposit && o.my.lien ? '<dt>LTV</dt><dd>' + (m.estSale ? '<span class="pill ' + ratioClass((o.my.deposit + o.my.lien) / m.estSale) + '">' + pct((o.my.deposit + o.my.lien) / m.estSale) + '</span> ((' + won(o.my.lien) + ' + ' + won(o.my.deposit) + ') ÷ ' + won(m.estSale) + ')' : '계산 불가') + '</dd>' : '') +
      '<dt>거래 건수</dt><dd>' + (m.scope === 'building' ? '이 건물 매매 ' + m.buildingTradeCount + '건 · 전월세 ' + m.buildingRentCount + '건' : '동 전체 매매 ' + m.dongTradeCount + '건 · 전월세 ' + m.dongRentCount + '건') + '</dd>' +
      '</dl></div>');

    // 건축물대장
    if (b.found) {
      h.push('<div class="card"><h3>건축물대장 (표제부' + (b.unit ? '·전유부' : '') + ')</h3><dl class="kv">' +
        '<dt>건물명</dt><dd>' + esc(b.name || '-') + '</dd>' +
        '<dt>주용도</dt><dd>' + esc(b.purpose || '-') + (b.etcPurpose ? ' <span class="muted small">(' + esc(b.etcPurpose) + ')</span>' : '') + '</dd>' +
        (b.unit ? '<dt>' + esc((b.unit.dong ? b.unit.dong + ' ' : '') + b.unit.ho) + ' 용도</dt><dd>' + esc(b.unit.purpose) + (b.unit.etc ? ' (' + esc(b.unit.etc) + ')' : '') + ' · ' + b.unit.area + '㎡</dd>' : '') +
        '<dt>대장 종류</dt><dd>' + esc(b.regKind || '-') + '</dd>' +
        '<dt>구조 / 층수</dt><dd>' + esc(b.structure || '-') + ' · ' + esc(b.floors) + '</dd>' +
        '<dt>사용승인일</dt><dd>' + fmtDate(b.useApr) + (b.age != null ? ' (' + b.age + '년차)' : '') + '</dd>' +
        '<dt>세대·가구·호</dt><dd>' + esc(b.households || '-') + '</dd>' +
        '<dt>연면적</dt><dd>' + (b.totArea ? b.totArea.toLocaleString() + '㎡' : '-') + '</dd>' +
        (b.titles.length > 1 ? '<dt>동 수</dt><dd>' + b.titles.length + '개 동 (주 건축물 기준 표시)</dd>' : '') +
        '</dl></div>');
    }

    // 거래 목록
    h.push('<div class="card"><h3>' + (m.scope === 'building' ? '이 건물 실거래 내역' : '같은 동 실거래 내역') + '</h3>' +
      '<div class="tabs"><button class="on" data-tab="t">매매 ' + m.trades.length + '</button><button data-tab="r">전월세 ' + m.rents.length + '</button></div>' +
      '<div class="tablewrap" id="tab-t">' + tradeTable(m.trades) + '</div>' +
      '<div class="tablewrap" id="tab-r" hidden>' + rentTable(m.rents) + '</div></div>');

    $('result').innerHTML = h.join('');
    $('result').hidden = false;
    $('result').querySelectorAll('.tabs button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('result').querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === btn); });
        $('tab-t').hidden = btn.dataset.tab !== 't';
        $('tab-r').hidden = btn.dataset.tab !== 'r';
      });
    });
    $('result').scrollIntoView({ behavior: 'smooth' });
  }

  function tradeTable(rows) {
    if (!rows.length) return '<p class="muted small">거래 기록이 없어요.</p>';
    return '<table><thead><tr><th>계약일</th><th>단지·지번</th><th>전용면적</th><th>층</th><th>거래가</th></tr></thead><tbody>' +
      rows.slice(0, 60).map(function (r) {
        return '<tr><td>' + fmtDate(r.ymd) + '</td><td>' + esc((r.name ? r.name + ' ' : '') + r.jibun) + '</td><td>' + r.area.toFixed(1) + '㎡</td><td>' + esc(r.floor) + '</td><td>' + won(r.price) + '</td></tr>';
      }).join('') + '</tbody></table>' + (rows.length > 60 ? '<p class="muted small">최근 60건만 표시</p>' : '');
  }
  function rentTable(rows) {
    if (!rows.length) return '<p class="muted small">거래 기록이 없어요.</p>';
    return '<table><thead><tr><th>계약일</th><th>단지·지번</th><th>전용면적</th><th>층</th><th>구분</th><th>보증금</th><th>월세</th></tr></thead><tbody>' +
      rows.slice(0, 60).map(function (r) {
        return '<tr><td>' + fmtDate(r.ymd) + '</td><td>' + esc((r.name ? r.name + ' ' : '') + r.jibun) + '</td><td>' + r.area.toFixed(1) + '㎡</td><td>' + esc(r.floor) + '</td><td>' + (r.jeonse ? '전세' : '월세') + '</td><td>' + won(r.deposit) + '</td><td>' + (r.monthly ? r.monthly.toLocaleString() + '만' : '-') + '</td></tr>';
      }).join('') + '</tbody></table>' + (rows.length > 60 ? '<p class="muted small">최근 60건만 표시</p>' : '');
  }

  // ---------- 유틸 ----------
  function pad(v, n) { v = String(v == null ? '' : v).trim(); while (v.length < n) v = '0' + v; return v; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function normHo(s) { return String(s).replace(/호$/, '').trim() + '호'; }
  function normDong(s) { return String(s).replace(/동$/, '').trim() + '동'; }
  function lastMonths(n) {
    var out = [], d = new Date();
    for (var i = 0; i < n; i++) { var x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(x.getFullYear() + pad(x.getMonth() + 1, 2)); }
    return out;
  }
  function byDateDesc(a, b) { return a.ymd < b.ymd ? 1 : a.ymd > b.ymd ? -1 : 0; }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); var k = Math.floor(a.length / 2); return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; }
  function modeArea(rows) {
    var c = {}; rows.forEach(function (r) { if (r.area) { var k = Math.round(r.area); c[k] = (c[k] || []).concat(r.area); } });
    var best = null; Object.keys(c).forEach(function (k) { if (!best || c[k].length > c[best].length) best = k; });
    return best ? median(c[best]) : null;
  }
  function won(man) {
    man = Math.round(man); if (!man) return '-';
    var eok = Math.floor(man / 10000), rest = man % 10000;
    return (eok ? eok + '억' : '') + (rest ? (eok ? ' ' : '') + rest.toLocaleString() + '만' : '') + '원';
  }
  function pct(x) { return (x * 100).toFixed(1) + '%'; }
  function fmtDate(s) { s = String(s || ''); return s.length >= 8 ? s.slice(0, 4) + '.' + s.slice(4, 6) + '.' + s.slice(6, 8) : (s || '-'); }
  function lvClass(p) { return p >= 0.66 ? 'lv-bad' : p >= 0.33 ? 'lv-warn' : 'lv-good'; }
  function ratioClass(x) { return x >= 0.8 ? 'lv-bad' : x >= 0.7 ? 'lv-warn' : 'lv-good'; }
  function showStatus(msg, err) { var s = $('status'); s.hidden = false; s.className = 'status' + (err ? ' error' : ''); s.textContent = msg; }
  function hideStatus() { $('status').hidden = true; }

  // 테스트용 노출
  window.TTINGKEY_INTERNAL = { parseResponse: parseResponse, analyzeBuilding: analyzeBuilding, analyzeMarket: analyzeMarket, scoreRisk: scoreRisk, normTrade: normTrade, normRent: normRent, RTMS: RTMS };
})();
