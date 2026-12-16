/**
 * TTINGKEY 공공데이터 프록시 (Cloudflare Worker)
 * - 브라우저에서 공공데이터포털을 직접 부르면 CORS로 막히고 인증키가 노출되므로, 이 Worker가 대신 호출합니다.
 * - Cloudflare 대시보드 > Worker 설정 > 변수(Secret)에 SERVICE_KEY = 공공데이터포털 "Decoding" 인증키 를 넣으세요.
 * - 선택: ALLOWED_ORIGIN = https://demmui1012-prog.github.io (다른 사이트에서 이 프록시를 못 쓰게 막음)
 * 호출 예: https://<워커주소>/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent?LAWD_CD=11110&DEAL_YMD=202411
 */
export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('GET only', { status: 405, headers: cors });

    const reqOrigin = request.headers.get('Origin');
    if (env.ALLOWED_ORIGIN && reqOrigin && reqOrigin !== env.ALLOWED_ORIGIN) {
      return new Response('Forbidden origin', { status: 403, headers: cors });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/+/, '');
    // 국토교통부(1613000) API만 허용
    if (!/^1613000\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+$/.test(path)) {
      return new Response('TTINGKEY proxy OK. 허용되지 않은 경로입니다.', { status: path ? 400 : 200, headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (!env.SERVICE_KEY) {
      return new Response('SERVICE_KEY가 설정되지 않았습니다.', { status: 500, headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    const params = new URLSearchParams(url.search);
    params.delete('serviceKey');
    const target = 'https://apis.data.go.kr/' + path + '?serviceKey=' + encodeURIComponent(env.SERVICE_KEY) + '&' + params.toString();

    const upstream = await fetch(target, { cf: { cacheTtl: 3600, cacheEverything: true } });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: { ...cors, 'Content-Type': upstream.headers.get('Content-Type') || 'text/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' }
    });
  }
};
