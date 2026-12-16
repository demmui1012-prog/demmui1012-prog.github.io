/* 예시(가상) 데이터: 실제 주소·거래가 아닙니다. 화면 미리보기용입니다. */
(function () {
  var now = new Date();
  function ym(back) { var d = new Date(now.getFullYear(), now.getMonth() - back, 1); return [String(d.getFullYear()), String(d.getMonth() + 1)]; }
  var trades = [], rents = [];
  // [몇 달 전, 일, 전용면적, 층, 금액(만원)]
  [[1, 12, 49.8, 3, 29500], [2, 3, 49.8, 4, 30000], [4, 21, 49.8, 2, 28800], [6, 9, 59.4, 4, 34500],
   [7, 15, 49.8, 5, 30500], [9, 2, 59.4, 3, 33800], [11, 27, 49.8, 3, 31000]].forEach(function (t) {
    var m = ym(t[0]);
    trades.push({ dealYear: m[0], dealMonth: m[1], dealDay: String(t[1]), mhouseNm: '별빛하우스', umdNm: '별빛동', jibun: '123-4',
      excluUseAr: String(t[2]), floor: String(t[3]), dealAmount: t[4].toLocaleString(), buildYear: '2016', cdealType: '' });
  });
  // 계약 해제 건(제외되어야 함)
  var c = ym(3); trades.push({ dealYear: c[0], dealMonth: c[1], dealDay: '5', mhouseNm: '별빛하우스', umdNm: '별빛동', jibun: '123-4', excluUseAr: '49.8', floor: '2', dealAmount: '36,000', buildYear: '2016', cdealType: 'O' });
  // 같은 동 다른 건물
  [[2, 8, 'ㅇㅇ빌', '200-1', 42.1, 21000], [5, 19, '△△맨션', '88', 60.2, 32000]].forEach(function (t) {
    var m = ym(t[0]);
    trades.push({ dealYear: m[0], dealMonth: m[1], dealDay: String(t[1]), mhouseNm: t[2], umdNm: '별빛동', jibun: t[3], excluUseAr: String(t[4]), floor: '2', dealAmount: t[5].toLocaleString(), buildYear: '2010', cdealType: '' });
  });
  // [몇 달 전, 일, 면적, 층, 보증금, 월세]
  [[0, 20, 49.8, 3, 26000, 0], [1, 7, 49.8, 2, 25500, 0], [3, 14, 49.8, 4, 26500, 0], [5, 1, 49.8, 5, 5000, 70],
   [6, 25, 59.4, 3, 29000, 0], [8, 11, 49.8, 2, 25000, 0], [10, 4, 49.8, 3, 3000, 85]].forEach(function (t) {
    var m = ym(t[0]);
    rents.push({ dealYear: m[0], dealMonth: m[1], dealDay: String(t[1]), mhouseNm: '별빛하우스', umdNm: '별빛동', jibun: '123-4',
      excluUseAr: String(t[2]), floor: String(t[3]), deposit: t[4].toLocaleString(), monthlyRent: String(t[5]), contractType: '신규' });
  });

  window.TTINGKEY_SAMPLE = {
    addr: { road: '가상시 별빛로 12 (예시)', jibunAddr: '가상시 별빛구 별빛동 123-4', bcode: '0000000000', bname: '별빛동',
      buildingName: '별빛하우스', apartment: false, san: false, bun: '123', ji: '4', type: 'rh', ho: '302', myDeposit: 24000, myLien: 6000 },
    title: [{ bldNm: '별빛하우스', mainAtchGbCdNm: '주건축물', mainPurpsCdNm: '공동주택', etcPurps: '다세대주택, 제2종근린생활시설',
      strctCdNm: '철근콘크리트구조', useAprDay: '20160520', grndFlrCnt: '5', ugrndFlrCnt: '0', hhldCnt: '8', fmlyCnt: '0', hoCnt: '9',
      regstrKindCdNm: '집합', totArea: '612.4' }],
    expos: [
      { dongNm: '', hoNm: '101호', exposPubuseGbCdNm: '전유', mainPurpsCdNm: '제2종근린생활시설', etcPurps: '사무소', area: '45.2' },
      { dongNm: '', hoNm: '302호', exposPubuseGbCdNm: '전유', mainPurpsCdNm: '공동주택', etcPurps: '다세대주택', area: '49.8' }
    ],
    trades: trades, rents: rents
  };
})();
