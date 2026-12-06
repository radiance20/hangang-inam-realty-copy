const categories = ['원룸','투룸','쓰리룸','오피스텔','빌라','아파트','상가','사무실'];
const deals = ['월세','전세','매매','반전세','단기임대'];
const statuses = ['draft','active','closed'];
const maxBody = 16 * 1024 * 1024;
const json = (value,status=200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const error = (message,status=400) => json({error:message},status);
const keyFor = id => 'listing-' + id;
const decode = value => Uint8Array.from(atob(value),char => char.charCodeAt(0));

async function authorized(request,env) {
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 20) return false;
  const actual = request.headers.get('Authorization') || '';
  const encoder = new TextEncoder();
  const [a,b] = await Promise.all([actual,'Bearer ' + env.ADMIN_PASSWORD].map(v => crypto.subtle.digest('SHA-256',encoder.encode(v))));
  const right = new Uint8Array(b);
  return new Uint8Array(a).reduce((acc,x,i) => acc | (x ^ right[i]),0) === 0;
}
function string(v,max) {
  if (v == null) return '';
  if (typeof v !== 'string' || v.length > max) throw Error('입력 값이 올바르지 않습니다.');
  return v.trim();
}
function amount(v,max,optional=false) {
  if (v == null || v === '') {
    if (optional) return null;
    throw Error('필수 숫자 항목을 입력해 주세요.');
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw Error('숫자 범위를 확인해 주세요.');
  return n;
}
const listingOptions = ['vacant','broker-event','rent-event','elevator','registration','pets'];
const listingSubtypes = ['원룸 분리형','원룸 원거실','포룸 이상','단기 사무실','장기임대 사무실'];
function optionalCount(value, max) {
  const count = amount(value,max,true);
  if (count !== null && !Number.isInteger(count)) throw Error('층수와 방·화장실 수는 정수로 입력해 주세요.');
  return count;
}
function optionalChoice(value, choices) {
  if (value == null || value === '') return '';
  if (!choices.includes(value)) throw Error('기본정보 선택 항목을 확인해 주세요.');
  return value;
}
function serialize(input, id, photos, previous = {}) {
  const {category,deal,status,district} = input;
  if (!categories.includes(category) || !deals.includes(deal) || !statuses.includes(status) || !['강남구','서초구','송파구'].includes(district)) throw Error('매물 분류를 확인해 주세요.');
  const title = string(input.title,90);
  const neighborhood = string(input.neighborhood,50);
  const area = amount(input.area,100000);
  if (!title || !neighborhood || area <= 0) throw Error('매물명, 동네, 전용면적을 확인해 주세요.');
  const lat = input.lat === '' || input.lat == null ? null : Number(input.lat);
  const lng = input.lng === '' || input.lng == null ? null : Number(input.lng);
  const positioned = Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  if (status === 'active' && !positioned) throw Error('지도에 표시할 위치를 지정해 주세요.');
  if (status === 'active' && !photos.length) throw Error('공개할 매물은 사진이 필요합니다.');
  let options = Array.isArray(input.options) ? listingOptions.filter(option => input.options.includes(option)) : [];
  const subtype = listingSubtypes.includes(input.subtype) ? input.subtype : '';
  const moveIn = string(input.moveIn,10);
  if (moveIn && (!/^\d{4}-\d{2}-\d{2}$/.test(moveIn) || Number.isNaN(Date.parse(moveIn)) || new Date(moveIn).toISOString().slice(0,10) !== moveIn)) throw Error('입주 가능일을 확인해 주세요.');
  const basic = {...previous,...input};
  const completedMonth = string(basic.completedMonth,7);
  if (completedMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(completedMonth)) throw Error('준공연월은 YYYY-MM 형식으로 입력해 주세요.');
  const elevator = optionalChoice(basic.elevator,['있음','없음']);
  if (elevator === '있음' && !options.includes('elevator')) options.push('elevator');
  if (elevator === '없음') options = options.filter(option => option !== 'elevator');
  return {
    completedMonth, elevator,
    supplyArea:amount(basic.supplyArea,100000,true),
    totalFloors:optionalCount(basic.totalFloors,300),
    rooms:optionalCount(basic.rooms,200), bathrooms:optionalCount(basic.bathrooms,200),
    livingSize:optionalChoice(basic.livingSize,['대','중','소']),
    parking:optionalChoice(basic.parking,['가능','불가']),
    options, subtype, moveIn,
    id, category, district, deal, status, title, neighborhood, area, lat:positioned ? lat : null, lng:positioned ? lng : null,
    price:amount(input.price,100000000),
    rent:['월세','반전세','단기임대'].includes(deal) ? amount(input.rent,1000000) : null,
    fee:amount(input.fee,1000000,true),
    station:string(input.station,50), floor:string(input.floor,50),
    photoCount:photos.length, updated:Date.now()
  };
}
async function entries(bucket,admin) {
  const result = [];
  let cursor;
  do {
    const page = await bucket.list({prefix:'listing-',include:['customMetadata'],limit:100,cursor});
    for (const object of page.objects) {
      const data = object.customMetadata?.summary;
      if (!data) continue;
      const summary = JSON.parse(data);
      if (admin || summary.status === 'active') result.push(summary);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return result.sort((a,b) => b.updated - a.updated);
}
async function boundedJSON(request) {
  if (!request.body || Number(request.headers.get('Content-Length')) > maxBody) throw Error('사진 용량이 너무 큽니다.');
  const reader = request.body.getReader();
  const chunks = [];
  let bytes = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > maxBody) { await reader.cancel(); throw Error('사진 용량이 너무 큽니다.'); }
    chunks.push(value);
  }
  return new Response(new Blob(chunks)).json();
}
async function admin(request,env) {
  if (!(await authorized(request,env))) return error('관리 비밀번호를 확인해 주세요.',401);
  if (request.method === 'GET') {
    const listings = await entries(env.BUCKET,true);
    return json(await Promise.all(listings.map(async r => {
      const object = await env.BUCKET.get(keyFor(r.id));
      return {...r,description:object ? (await object.json()).description : ''};
    })));
  }
  if (request.method !== 'POST') return error('지원하지 않는 요청입니다.',405);
  let input, id, existing, summary, photos, description;
  try {
    input = await boundedJSON(request);
    id = input.id || crypto.randomUUID();
    if (!/^[a-f0-9-]{36}$/.test(id)) return error('매물 번호가 올바르지 않습니다.');
    existing = input.id ? await env.BUCKET.get(keyFor(id)) : null;
    if (input.id && !existing) return error('등록된 매물이 없습니다.',404);
    photos = input.photos;
    if (!Array.isArray(photos) || photos.length > 8 || photos.some(p => typeof p !== 'string' || p.length > 2400000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(p))) throw Error('JPG 사진을 최대 8장 등록할 수 있습니다.');
    const previous = existing ? await existing.json() : null;
    if (!photos.length && previous) photos = previous.photos;
    summary = serialize(input,id,photos,previous?.summary);
    description = string(input.description,3000);
  } catch (e) { return error(e.message); }
  await env.BUCKET.put(keyFor(id),JSON.stringify({summary,description,photos}),{customMetadata:{summary:JSON.stringify(summary)}});
  return json({id});
}
const publicOrigin = process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:8787';
const brandName = '강남하우징';
const homeDescription = '강남·서초·송파 원룸, 오피스텔, 아파트, 상가·사무실 및 단기임대 매물을 검색하세요.';
const listingIdPattern = /^[a-f0-9-]{36}$/;
function escapeMarkup(value) {
  return String(value).replace(/[&<>"']/g,character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
}
function canonicalListing(id) {
  return publicOrigin + '/?' + new URLSearchParams({'매물':id}).toString();
}
function seoMetadata(html, listing, noindex) {
  const title = listing ? listing.title + ' | ' + brandName : noindex ? '관리자 · ' + brandName : brandName + ' | 강남·서초·송파 매물 검색';
  const won = value => Number(value).toLocaleString('ko-KR') + '만원';
  const price = listing && [listing.deal, won(listing.price), listing.rent != null ? '/ ' + won(listing.rent) + ' 월세' : ''].filter(Boolean).join(' ');
  const description = listing ? [listing.district,listing.neighborhood,listing.category,listing.area + '㎡',price].filter(Boolean).join(' · ') : homeDescription;
  const url = listing ? canonicalListing(listing.id) : publicOrigin + '/';
  const properties = {'og:site_name':brandName,'og:locale':'ko_KR','og:type':'website','og:title':title,'og:description':description,'og:url':url};
  if (listing?.photoCount > 0) properties['og:image'] = publicOrigin + '/api/photos/' + listing.id + '/0';
  const tags = Object.entries(properties).map(([name,value]) => '<meta property="' + name + '" content="' + escapeMarkup(value) + '">');
  if (noindex) tags.push('<meta name="robots" content="noindex,follow">');
  else tags.push('<link rel="canonical" href="' + escapeMarkup(url) + '">');
  html = html.replace(/<meta name="description"[^>]*>/i,() => '<meta name="description" content="' + escapeMarkup(description) + '">');
  return html.replace(/<title>[^<]*<\/title>/i,() => '<title>' + escapeMarkup(title) + '</title>' + tags.join(''));
}
export function makeApp(html,script) {
  return {
    async fetch(request,env) {
      const requestUrl = new URL(request.url);
      const path = requestUrl.pathname;
      if (request.method === 'GET' && (path === '/' || path === '/admin' || path === '/app.js')) {
        const page = path !== '/app.js';
        const adminPage = path === '/admin';
        const requestedId = requestUrl.searchParams.get('매물');
        let publicListing, pageStatus = 200;
        if (path === '/' && requestedId !== null) {
          try {
            if (listingIdPattern.test(requestedId)) {
              const object = await env.BUCKET.get(keyFor(requestedId));
              const listing = object ? (await object.json()).summary : null;
              if (listing?.status === 'active') publicListing = listing;
            }
            if (!publicListing) pageStatus = 404;
          } catch { pageStatus = 503; }
        }
        const id = env.NAVER_MAP_CLIENT_ID;
        let pageHtml = /^[A-Za-z0-9_-]{4,100}$/.test(id || '') ? html.replace('<title>', '<meta name=\"naver-map-client-id\" content=\"' + id + '\"><title>') : html;
        const kakaoKey = env.KAKAO_MAP_APP_KEY;
        if (/^[a-f0-9]{32}$/i.test(kakaoKey || '')) {
          pageHtml = pageHtml.replace('<title>', '<meta name="kakao-map-app-key" content="' + kakaoKey + '"><title>');
        }
        if (page) {
          pageHtml = seoMetadata(pageHtml, publicListing, adminPage || pageStatus !== 200);
          if (!adminPage) pageHtml = pageHtml.replace('id="admin"','id="admin" hidden');
        }
        return new Response(page ? pageHtml : script,{status:pageStatus,headers:{
          'Content-Type':page ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
          'X-Content-Type-Options':'nosniff',
          'Cache-Control':page ? 'no-store' : 'no-cache',
          'Content-Security-Policy':"default-src 'self'; script-src 'self' https://unpkg.com https://*.naver.com https://*.pstatic.net https://*.kakao.com https://*.daumcdn.net https://t1.kakaocdn.net; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: https://tile.openstreetmap.org https://unpkg.com https://*.naver.com https://*.pstatic.net https://*.naver.net https://*.ncloud.com https://*.kakao.com https://*.daumcdn.net https://*.kakaocdn.net blob:; connect-src 'self' https://*.naver.com https://*.pstatic.net https://*.naver.net https://*.ncloud.com https://*.kakao.com https://*.daumcdn.net https://*.kakaocdn.net; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          'Referrer-Policy':'strict-origin-when-cross-origin'
        }});
      }
      try {
        if (path === '/api/admin') return await admin(request,env);
        if (request.method !== 'GET') return error('지원하지 않는 요청입니다.',405);
        if (path === '/robots.txt') return new Response('User-agent: *\nDisallow: /api/admin\nSitemap: ' + publicOrigin + '/sitemap.xml\n',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
        if (path === '/sitemap.xml') {
          const listings = await entries(env.BUCKET,false);
          const urls = [publicOrigin + '/',...listings.map(listing => canonicalListing(listing.id))];
          const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.map(url => '<url><loc>' + escapeMarkup(url) + '</loc></url>').join('') + '</urlset>';
          return new Response(xml,{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'no-cache'}});
        }
        if (path === '/api/listings') return json(await entries(env.BUCKET,false));
        const photo = path.match(/^\/api\/photos\/([a-f0-9-]{36})\/([0-7])$/);
        const listing = path.match(/^\/api\/listings\/([a-f0-9-]{36})$/);
        const id = photo?.[1] || listing?.[1];
        if (!id) return error('페이지를 찾을 수 없습니다.',404);
        const object = await env.BUCKET.get(keyFor(id));
        if (!object) return error('공개된 매물이 없습니다.',404);
        const {summary,description,photos} = await object.json();
        if (summary.status !== 'active') return error('공개된 매물이 없습니다.',404);
        if (listing) return json({...summary,description});
        if (!photos[photo[2]]) return error('사진을 찾을 수 없습니다.',404);
        return new Response(decode(photos[photo[2]].split(',')[1]),{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
      } catch {
        return error('매물 저장소 연결을 확인해 주세요.',503);
      }
    }
  };
}
