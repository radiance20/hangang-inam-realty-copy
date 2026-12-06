'use strict';
const $ = id => document.getElementById(id);
const types = ['전체','오피스텔','원룸','투룸','쓰리룸','빌라','아파트','상가','사무실'];
const districts = {'강남구':['역삼동','논현동','대치동','삼성동','신사동','청담동','압구정동','도곡동','개포동'],'서초구':['방배동','반포동','잠원동','서초동','양재동','우면동'],'송파구':['잠실동','방이동','문정동','송파동','석촌동','가락동']};
const filters = ['q','deal','budget','rent','fee'];
const editor = $('editor');
const field = name => editor.elements.namedItem(name);
let category = '전체', rows = [], editing = null, pictures = [];
const selectedNeighborhoods = new Set();
const selectedDistricts = new Set();
const money = x => Number(x).toLocaleString('ko-KR') + '만원';
const hasRent = deal => ['월세','반전세','단기임대'].includes(deal);
const quote = r => hasRent(r.deal) ? r.deal + ' ' + money(r.price) + ' / ' + money(r.rent) : r.deal + ' ' + money(r.price);
const info = r => [r.district + ' ' + r.neighborhood, r.category, r.area + '㎡', r.floor].filter(Boolean).join(' · ');
function element(tag, value, cls) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (cls) node.className = cls;
  return node;
}
function link(title, url, cls) {
  const a = element('a',title,cls);
  a.href = url;
  return a;
}
async function api(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '요청에 실패했습니다.');
  return data;
}
function cover(src, alt) {
  const img = element('img');
  img.src = src;
  img.alt = alt;
  img.loading = 'lazy';
  return img;
}

const optionNames = {vacant:'공실','broker-event':'중개보수 이벤트','rent-event':'월세할인 이벤트',elevator:'엘리베이터',registration:'전입신고',pets:'반려동물'};
const subtypes = ['원룸 분리형','원룸 원거실','포룸 이상','단기 사무실','장기임대 사무실'];
const listingKinds = [...types.filter(type => type !== '전체'),...subtypes];
function choices(items, name) {
  const container = element('div',null,'filter-choices');
  for (const [value, label] of items) {
    const wrapper = element('label');
    const checkbox = element('input');
    checkbox.type = 'checkbox'; checkbox.value = value;
    if (name) checkbox.name = name;
    wrapper.append(checkbox,document.createTextNode(label));
    container.append(wrapper);
  }
  return container;
}
const kindChoices = choices(listingKinds.map(type => [type,type]));
const featureChoices = choices(Object.entries(optionNames));
const adminOptions = choices(Object.entries(optionNames),'listingOption');
const minRent = element('input');
minRent.type = 'number'; minRent.min = '0'; minRent.step = '.1'; minRent.placeholder = '최소 만원'; minRent.setAttribute('aria-label','최소 월세');
const checkedValues = group => Array.from(group.querySelectorAll('input:checked'),input => input.value);
function addField(label,name,input) {
  const wrapper = element('label',label);
  input.name = name;
  wrapper.append(input);
  editor.querySelector('.form-grid').lastElementChild.before(wrapper);
}
const moveDate = element('input'); moveDate.type = 'date';
addField('입주 가능일','moveIn',moveDate);
const subtypeSelect = element('select');
for (const subtype of ['',...subtypes]) { const option = element('option',subtype || '선택 안 함'); option.value = subtype; subtypeSelect.append(option); }
addField('세부 구분','subtype',subtypeSelect);
const completedMonth = element('input');
completedMonth.type = 'month'; completedMonth.placeholder = 'YYYY-MM';
addField('준공연월','completedMonth',completedMonth);
for (const [label,name,max,step] of [
  ['공급면적(㎡)','supplyArea',100000,'0.01'], ['전체 층수','totalFloors',300,'1'],
  ['방 수','rooms',200,'1'], ['화장실 수','bathrooms',200,'1']
]) {
  const input = element('input');
  input.type = 'number'; input.min = '0'; input.max = String(max); input.step = step;
  addField(label,name,input);
}
for (const [label,name,values] of [
  ['엘리베이터 유무','elevator',['있음','없음']], ['거실 크기','livingSize',['대','중','소']],
  ['주차 여부','parking',['가능','불가']]
]) {
  const input = element('select');
  for (const value of ['',...values]) {
    const option = element('option',value || '선택 안 함');
    option.value = value;
    input.append(option);
  }
  addField(label,name,input);
}
const optionsSection = element('div',null,'wide');
optionsSection.append(element('strong','매물 옵션'),adminOptions);
editor.querySelector('.form-grid').lastElementChild.before(optionsSection);

function setupSearchLayout() {
  const panel = element('section',null,'listing-search-first');
  const board = $('search-panel');
  document.getElementById('home').prepend(panel);
  const form = $('search');
  panel.append(form);
  const submit = form.querySelector('button');
  const searchInput = $('q');
  searchInput.setAttribute('aria-label','매물명 또는 지역명');
  const query = element('div',null,'search-query-line');
  query.append(element('h1','매물 찾기'),searchInput);
  const districtsRow = element('div',null,'district-buttons');
  const districtSelect = $('district');
  for (const option of districtSelect.options) {
    const button = element('button',option.textContent); button.type = 'button'; button.dataset.district = option.value;
    button.onclick = () => toggleDistrict(option.value);
    districtsRow.append(button);
  }
  const rent = $('rent'); rent.placeholder = '최대 만원'; rent.setAttribute('aria-label','최대 월세');
  const rentRange = element('div',null,'rent-range'); rentRange.append(minRent,element('span','~'),rent);
  const details = element('details'); details.append(element('summary','추가 가격 조건'),$('budget').parentElement,$('fee').parentElement);
  $('reset').type = 'button';
  const buttons = element('div',null,'actions'); buttons.append(submit,$('reset'));
  const filterButtons = element('div',null,'search-filter-buttons');
  const filterPanels = element('div',null,'search-filter-panels');
  const filters = [
    ['지역',districtsRow], ['월세',rentRange,details], ['구분',kindChoices],
    ['옵션',featureChoices], ['거래',$('dealTabs')]
  ];
  const controls = filters.map(([label,...contents],index) => {
    const button = element('button',label);
    button.type = 'button';
    const section = element('div',null,'search-filter-content');
    section.id = 'search-filter-' + index;
    section.hidden = true;
    button.setAttribute('aria-controls',section.id);
    button.setAttribute('aria-expanded','false');
    section.append(...contents);
    filterButtons.append(button);
    filterPanels.append(section);
    return {button,section};
  });
  for (const {button,section} of controls) {
    button.addEventListener('click',() => {
      const opening = section.hidden;
      for (const control of controls) {
        const expanded = opening && control.section === section;
        control.section.hidden = !expanded;
        control.button.setAttribute('aria-expanded',String(expanded));
      }
    });
  }
  form.replaceChildren(query,filterButtons,filterPanels,buttons);
  districtSelect.hidden = true;
  form.append(districtSelect);
  $('categories').parentElement.hidden = true;
  $('categories').closest('section')?.setAttribute('hidden','');
  board.querySelector('.search-panel').hidden = true;
  const mapPanel = element('section',null,'listing-map-details listing-map-first');
  const mapHeading = element('h2','강남하우징');
  const mapFilters = link('검색 조건','#search-panel','button');
  const mapBar = element('div',null,'listing-map-bar');
  const mapTitle = element('div',null,'map-bar-title');
  const logo = element('img',null,'map-bar-logo');
  logo.alt = '';
  logo.src = 'data:image/webp;base64,UklGRmwKAABXRUJQVlA4IGAKAACQKQCdASpwAFYAPlEgjUUjoaEWePYUOAUEsQBeyRisbz2zZ8VDrKFy8h5w/NXt+/0vqq/QfsAfrR0tvMt5v3+1/VX3xf531AOlo9BPpf/3RoZvOD8hl13Dfyvrf/0fj38oMoO9+2Q9AL2n+yf6jjc0zE0DyN/UfsIfrl6YHs+/cP2Y2l/6jeDLajYBk6Fg+Gd8D/xfcnqNUuhTU5ogRyBVgP/Camh0nA5qoEU3p3guBdJRdhgWwusXyXxOfwtyaCCN+oepvCKpfmGvzYe5b2Cu2SQhB7SEqUd5d8Wx5BWlI4HLRVfUTNibfXzuZDe1ALGGJFtTgTCaFdh0E2AcAbWbdyEzSwFUxev41T3MpJ310bqN+x0LzPAvJSCKawkbomWZmYdpnDE4JxMvCnGKkEnIekvscqX2zis2ED6+UARZFxmxPKzeTlPG+73A4jfYRuCDcQ45IAD+/1A7HyaV5OK3K+dRByJgNA8JzkIxOGef329J9UztgV+4SuztySE95b2ADTw1M7QyYuUe+0r7BhcsShdizTyAlSIzXoJgqVXLEU3XLB7ljceaHXcwJvktwP+JlGPeODslR8vNLsv2QFSsUUvI5VUKT1ch+1FpEXeodFvvFZXW8Fxzaxvn4EGBdVASBnrLhdq4VboLRM3378xrM02yQIH/ei7Jn6EUIK1ja1xzktuv8aGxfi5WI4yrvxJYrt9meIu2EvQLURo8nIxlJzi9Or1dvqiyyVhYm5XjFdD0QHsoKcbz+nhIV3Rn0Mw2pJs3vBEq+ji8B+XQWVsU9pGHiRw0R1gwfTBonh3Flopm8ZMAlO+rQtYV6qw4gXWN52/tmC2+W03BZ91DXggUyjCDb8ArOnOgHQ25V8mHCPkTbx5V+QP5cczi7vqAnCrgW8kIGuAasdb2ZyfVurRV5CvENKbV1AvY+5vpPKXN1lQWmlqo3PRaoUu6PZtuUnaI1UYfT2sCx7h9Py/DTVSPHGZbLeUFF+fOKkXA6JuNbinL0gTODWtQbDMyybn0C59nNWiDq4kPYhQK5n6mh17oMofDCJi7u7d05kht5fX1WwZ2vHjlq9VR1qxL1h6MiY9l75kv+91Zk+C1bMN5v8Qn8RJ+PXmj1Zxt1PkbNzqPccGvNhkG/Omeup/2kxHeJxYTntol0k3sqRRy02a1kNK4mvl2y0Za+BkxQ3fLkPZJctAF/RC3TqDNJmB4vvW2oCB6Y7hKHFpXPnXUQa5Eju0plZ6wPkwYI0D3SkhH/Gn5PfCD8tkulscGdSkjlRnR9vg2xkS2iYOLoKKoauCcGFvO3sJuq5kyCOEHoROrGYr4WZ3+n5AZs+KVRNrzJnWbGJOZl4zj6VxT7zr5kvkKnZuZ3OnO/Y+RfcwwcQat8RBv34voHqqk0TLSu+iNtLsNR7nNoMY4pwZYWZe+EqvdxLlWKLWuO8940u43F+P7PWN4P7N+G+XuV41H3vqHenmIC+ajJriH/IFsRCbCESRx9S9Y6jr9VwllZtXAxk+bPdz4ndxwaUIck5acc5l5cHpS6teIzwARLeMRGf+dGkzE9bPGvTNwjPhwIeUDczXrfCdrFFHVbUxopq45ucbZICtXYaabD+PrcHJnzCom0PJ/fpr9kEms4qd50wCXo3bcspuSQKRX+cV6h9DlxD5dR1TCYzsgiVsb/Qts2y2EetZ/uu+YNt1FIU+8xtHLz4h+Cpogeg+gs+nOTHHb3kJKuDimBpZgRRVBgfzvnxvY8xL8Ak8429Lv2iaPWCgx1+Twiwr9nwBFJGmttE/bUua+QttIOgSmGRRa3GUKPQVhm50G2cZwswyPf/b5Oqowp3yKkqHA1F8mdb0Fuid7ReFwMvLBe4D3hDUkE1VBV7FklUR7Xq+ICJqcI6Av8PKIS67Xo0ve3AfcpqyjR+4Ak6F0Ez61DovjnAIJArvjyV9aV0nuEPI663G7Du18Ov/G3xOfIOyO45NAl0prnHgdfXRWHVSU8RQZlnIKVdATr2bkA3TfL0UkP6lm8+nm++7reILrJYSzFP13ec/Ad1P+RegPYexADo17JLiBjUoE+DVPOUs33sgEWgbSZ7jKQsfDz+n+IZzSX1pzS0ZMcrvztcwUaPjqf93kILYVmnSea5BeDJZl1cwfnQ9wOQQ0s8M+jgR9yvTS2tTNePuX7yOKUJw/zNAwbUwsV69wJQgfZ01JBHXkRz6WkvflbDntD6+ELWVvBcLzzi6B9lhixKfAM0KnT8V86Aac5K/bplTYBJW2bZGuO/1YVzGxkEMu844mu5f5qYf/6B/U7GxhttYLowkdAn107inU6qicowtmJMPvhvOSEieJ8smdHNde5pdNcn41zLoB4fTJlZUsSuW4R3a5f3LViOuzVMNC5mL9n/6AvjcrfYBdUyrv/zrNAoJiZteAxdVwSlDr8cvVircJSGsTpm1fPhY2EZjypoWwmbac48wyKCcOtJs1lCXmB/qEV3BfHxZIXP18yqju8EfKsO3VRJC1ILL7+ZV9ZT5ItWXwHdG4ENW3H7PB3s/EaKlhD3L3Kmb2P7L8gGFq6FZ11Q7n5iwQVIM7MhpiMfaFD9EdtKDoap196159Ojers8z4Q542Pg0+b7TT0VSuIda6zfFwYw41RWNG9sK558zNzsnofEe5jD/cDkf40u+w1+PbTBz943dKFMrTppPd21EALu0Ou/p9VcH9AQrlp7LwWLdGbWn+L4QvJ9L/clpWJED0Kq35gnajiUJzkwRwM2oxG2R5+CfDO7c6dfiuI4vcMnb+bd9QNoyeMY+4aiCJfx2XM2wCizdXrt+wlr8f6c4/7RnbjOf+mQo5afhaXoUIHyD7CZe7EkwXTd/9uR6fbOM1O463VNYohTj1d4cpVD+4aNvoB/n6R0wvD+U2lNAoGk+Ii7delt95JzHkabYPeA8i/Wgv+hQpnxBT9P8UTPqxkhBc7FaFLFlpZGiEa4XSg29PnnIc8c007mkyIT9yTYxuKb+amoHhFEV2ieXn2zFoOY6NbiFOTynKgRwCei5sv+E/6IBdbQi9JXbP1tOnM1glMgWLQ+JqLZMkbhj7KJ9QhFThc8VmVnLnpBeZWIS1NcyLCDkSZbJjFtFd4RYkP+OJnkRWy0NiVVXZiEdPKDigI4SURQ1SnkPyeRe2tbGVILirHUe3AYRH3uKttZGPMsvqBaxK5XY0gCU4Ea3Afh9dB3zx2aMsb2BQiWZ4XjbIr54CxMGOVVmYM9fBW2XfLWM+dHPlkMt/aDVie78k66HD7lnNs+fRYi+9ueRXy6m3M6SPG3O7du2f4lzJDxIyo9tBd4joBqqmfZJNGsqFRiUsJ6myapCYqZ2jHEYeFluJEVe4BRiSaXbNl3O0h05kurmBhHv8etDbkMOFpyoe/3Tmioqt5f3olAKx9wNwHz3wfLtHHkPZHVmep9MjBKrnpiF9xF7CpGoggRSFWsW+6pCBHdDg6V3/RIS0zPpy+QI4VErbzcLPb4Rvgu/hSc4n/lIbTUg9Avild7+3fNAvkrawvQfQo86lj0guMH3VW4A3YSaHxUnMAAAA';
  logo.width = 44;
  logo.height = 34;
  mapTitle.append(logo,mapHeading);

  const mapContacts = element('nav',null,'map-bar-contacts');
  mapContacts.setAttribute('aria-label','부동산 상담');
  const call = link('전화','tel:01025921364','button primary');
  call.setAttribute('aria-label','010-2592-1364 전화 걸기');
  const kakao = link('카카오톡','https://open.kakao.com/o/sJ56Pf0i','button primary');
  kakao.target = '_blank';
  kakao.rel = 'noopener noreferrer';
  mapContacts.append(call,link('문자','sms:01025921364','button primary'),kakao);
  mapBar.append(mapTitle,mapFilters,mapContacts);
  panel.id = 'search-panel';
  board.removeAttribute('id');
  const areaPanel = board.querySelector('.board-neighborhoods');
  const areaToggle = element('details',null,'map-neighborhood-toggle');
  areaToggle.append(element('summary','동네별 매물 보기'),$('neighborhoods'));
  areaPanel.replaceChildren(areaToggle);
  areaToggle.open = true;
  const areaTools = element('div',null,'actions map-area-tools');
  areaTools.id = 'mapAreaTools'; areaTools.hidden = true;
  mapPanel.append(areaTools,board);
  panel.before(mapBar,mapPanel);
  mapBar.closest('main')?.classList.add('map-home');
  const styles = element('style');
  styles.textContent = '.listing-search-first{background:#fff;padding:18px;border:1px solid #d5dfe9;border-radius:16px}.listing-search-first h1{margin:0 0 12px;font-size:1.35rem}.listing-search-first form{display:grid;gap:0}.filter-row{display:grid;grid-template-columns:62px minmax(0,1fr);gap:9px;align-items:start;border-top:1px solid #e5edf4;padding:10px 0}.filter-row>strong{padding-top:5px}.filter-row button{padding:5px 9px}.filter-row input[type=search],.filter-row #q{width:100%}.filter-choices{display:flex;flex-wrap:wrap;gap:7px 11px}.filter-choices label{display:flex;gap:5px;align-items:center;font-weight:500;font-size:.9rem}.filter-choices input{accent-color:#245276}.rent-range{display:flex;gap:7px;align-items:center}.rent-range input{width:calc((100% - 25px)/2)}.listing-search-first details{padding:10px 0}.listing-search-first .deal-tabs{justify-content:start}.listing-search-first [data-district][aria-pressed=true]{background:#214a70;color:white}.listing-search-first form>.actions .primary{flex:1}.listing-map-details{margin-top:16px}.listing-map-details>summary{cursor:pointer;background:#e6eef8;padding:10px 13px;border-radius:9px}.listing-map-details .search-board{grid-template-columns:minmax(0,1fr) minmax(155px,.34fr)}@media(max-width:700px){.listing-search-first{padding:12px}.filter-row{grid-template-columns:45px minmax(0,1fr)}#list{grid-template-columns:1fr}#list .card{display:grid;grid-template-columns:38% 1fr}#list .card img{height:100%;min-height:112px;aspect-ratio:auto}#list .card .pad{padding:8px}#list .price{font-size:1rem}.listing-map-details .search-board{grid-template-columns:1fr}}';
  styles.textContent += '.district-buttons{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}.district-buttons button{min-width:0;min-height:40px;padding:5px 2px;font-size:clamp(.69rem,3.1vw,.875rem);white-space:nowrap}.filter-row:first-of-type{min-width:0}';
  styles.textContent += '.listing-map-first{margin:0 0 14px}.listing-map-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}.listing-map-bar h2{font-size:1.18rem;margin:0}.map-neighborhood-toggle>summary{cursor:pointer;font-weight:700;margin-bottom:8px}.listing-map-first .listing-map-pin{font-size:.82rem;min-height:30px;max-width:none;display:grid;place-items:center;white-space:nowrap;font-weight:750}@media(max-width:700px){.listing-map-bar{position:sticky;top:0;z-index:950;background:#f2f5fa;padding:6px 0}.listing-map-first{isolation:isolate}#search-panel.listing-search-first{scroll-margin-top:66px}.listing-map-first .board-map,.listing-map-first #listingMap{min-height:clamp(280px,49svh,430px)}.listing-map-first .board-neighborhoods{padding:5px}}';
  styles.textContent += `
    .listing-map-bar{display:grid;grid-template-columns:minmax(0,1fr) auto auto}
    .map-bar-title,.map-bar-contacts{display:flex;align-items:center;gap:6px;min-width:0}
    .map-bar-logo{flex:none;display:block;width:44px;height:34px;object-fit:contain;border-radius:5px}
    .map-bar-contacts .button,.listing-map-bar>a{white-space:nowrap}
    @media(max-width:700px){
      main.map-home{padding-top:8px}
      .listing-map-bar{grid-template-columns:minmax(0,1fr) auto;row-gap:2px;padding-block:0;margin-bottom:0}
      .listing-map-bar h2{font-size:clamp(.875rem,4.3vw,1.18rem);line-height:1.2}
      .map-bar-logo{width:36px;height:28px}
      .map-bar-contacts{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
      .map-bar-contacts .button,.listing-map-bar>a{box-sizing:border-box;display:grid;place-items:center;min-height:44px;padding:2px 5px;text-align:center;font-size:.8125rem;border-radius:9px;line-height:1.2}
      .listing-map-bar>a{min-height:32px}
      .listing-map-first{margin-top:2px}
      .map-area-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 5px}
      .map-area-tools[hidden]{display:none}
      .map-area-tools button{min-height:44px;padding:4px 6px;border-radius:9px;font-size:.8125rem}
      .map-area-tools p{grid-column:1/-1;line-height:1.3}
      #search-panel.listing-search-first{scroll-margin-top:82px}
    }
    .listing-search-first .search-query-line{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px;align-items:center;margin-bottom:10px}
    .listing-search-first .search-query-line h1{margin:0;white-space:nowrap;font-size:clamp(1rem,4.25vw,1.35rem)}
    .listing-search-first .search-query-line input{width:100%;min-width:0;padding-inline:8px}
    .search-filter-buttons{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}
    .search-filter-buttons button{min-width:0;min-height:44px;padding:4px 2px;white-space:nowrap;font-size:.9rem}
    .search-filter-buttons button[aria-expanded=true]{background:#214a70;color:white;border-color:#214a70}
    .search-filter-content{margin-top:8px;padding:10px 6px;border:1px solid #d5dfe9;border-radius:10px}
    .search-filter-content .deal-tabs{margin:0}
    .listing-search-first form>.actions{margin-top:10px}
  `;
  styles.textContent += '#neighborhoods .map-district-button{grid-column:1/-1;flex-basis:100%;width:100%;text-align:left;background:#214a70;color:white;border:1px solid #214a70;font-size:1rem;font-weight:750;min-height:36px}#neighborhoods .map-district-button[aria-pressed=true]{background:#12314e;border-color:#12314e;text-decoration:underline}';
  document.head.append(styles);
  for (const select of [['rent','월세 낮은순'],['rentDesc','월세 높은순'],['moveIn','입주일 빠른순'],['moveInDesc','입주일 늦은순']]) {
    let option = Array.from($('sort').options).find(item => item.value === select[0]);
    if (!option) { option = element('option'); option.value = select[0]; $('sort').append(option); }
    option.textContent = select[1];
  }
}
function toggleDistrict(district) {
  if (!district) selectedDistricts.clear();
  else if (selectedDistricts.has(district)) selectedDistricts.delete(district);
  else selectedDistricts.add(district);
  selectedNeighborhoods.clear();
  categories();
  render();
}

function categories() {
  document.querySelectorAll("[data-district]").forEach(button => button.setAttribute("aria-pressed",String(button.dataset.district ? selectedDistricts.has(button.dataset.district) : !selectedDistricts.size)));
  $('categories').replaceChildren(...types.map(t => {
    const b = element('button',t);
    b.setAttribute('aria-pressed', t === category);
    b.onclick = () => { category = t; categories(); render(); };
    return b;
  }));
  $('dealTabs').replaceChildren(...Array.from($('deal').options, option => {
    const button = element('button',option.textContent);
    button.setAttribute('aria-pressed',String(option.value === $('deal').value));
    button.onclick = () => { $('deal').value = option.value; categories(); render(); };
    return button;
  }));
  syncAreaButtons?.();
  const map = $('neighborhoods');
  map.replaceChildren();
  for (const [district,names] of Object.entries(districts)) {
    const row = element('div',null,'categories');
    const districtButton = element('button',district,'map-district-button');
    districtButton.type = 'button';
    districtButton.dataset.mapDistrict = district;
    districtButton.setAttribute('aria-pressed',String(selectedDistricts.has(district)));
    districtButton.setAttribute('aria-expanded',String(selectedDistricts.has(district)));
    districtButton.onclick = () => {
      toggleDistrict(district);
      map.querySelector('[data-map-district="' + district + '"]')?.focus({preventScroll:true});
    };
    row.append(districtButton);
    if (!selectedDistricts.has(district)) {
      map.append(row);
      continue;
    }
    for (const name of names) {
      const b = element('button',name);
      b.setAttribute('aria-pressed',String(selectedNeighborhoods.has(name)));
      b.onclick = () => {
        if (selectedNeighborhoods.has(name)) selectedNeighborhoods.delete(name);
        else selectedNeighborhoods.add(name);
        b.setAttribute('aria-pressed',String(selectedNeighborhoods.has(name)));
        syncAreaButtons?.();
        render();
      };
      row.append(b);
    }
    map.append(row);
  }
}

const center = [37.502,127.054];
let publicMap, pins, adminMap, marker;
// Kakao controls wheel and multi-touch zoom together.
const kakaoTouchZoom = matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0;

function createMap(id) {
  const map = L.map(id,{scrollWheelZoom:false,touchZoom:true}).setView(center,12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  return map;
}

const districtViews = {'강남구':[37.508,127.055],'서초구':[37.487,127.011],'송파구':[37.505,127.106]};
let naverMap, naverPopup, naverPins = [], lastFit = '';
function loadNaver() {
  const key = document.querySelector('meta[name="naver-map-client-id"]')?.content;
  if (!key) return Promise.resolve(false);
  return new Promise(resolve => {
    const sdk = document.createElement('script');
    const timer = setTimeout(() => resolve(false),8000);
    const finish = result => { clearTimeout(timer); resolve(result); };
    window.navermap_authFailure = () => {
      $('mapProvider').textContent = '네이버 지도 인증 실패 · 매물 목록을 이용해 주세요.';
      finish(false);
    };
    sdk.src = 'https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=' + encodeURIComponent(key);
    sdk.onload = () => finish(Boolean(window.naver?.maps?.Map));
    sdk.onerror = () => finish(false);
    document.head.append(sdk);
  });
}
function listingHref(record) {
  return '/?매물=' + encodeURIComponent(record.id);
}
function popupFor(record) {
  const popup = element('div',null,'listing-pin-popup');
  const detail = link('사진·상세 보기',listingHref(record));
  popup.append(element('strong',quote(record)),element('div',record.title),detail);
  return popup;
}
function mapGroups(records) {
  const groups = new Map();
  for (const record of records) {
    if (!Number.isFinite(record.lat) || !Number.isFinite(record.lng)) continue;
    const coordinate = record.lat + ':' + record.lng;
    if (!groups.has(coordinate)) groups.set(coordinate,[]);
    groups.get(coordinate).push(record);
  }
  return [...groups.values()];
}

let kakaoMap, kakaoPopup, kakaoPins = [];
let kakaoSdk;
function loadKakaoSdk() {
  const key = document.querySelector('meta[name="kakao-map-app-key"]')?.content;
  if (!key) return Promise.resolve(false);
  if (!kakaoSdk) kakaoSdk = new Promise(resolve => {
    const script = document.createElement('script');
    const finish = value => { clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => finish(false),8000);
    script.src = 'https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + encodeURIComponent(key);
    script.onerror = () => finish(false);
    script.onload = () => {
      if (!window.kakao?.maps?.load) return finish(false);
      kakao.maps.load(() => finish(Boolean(window.kakao?.maps?.Map)));
    };
    document.head.append(script);
  });
  return kakaoSdk;
}
// Road blocks derived from Seoul TOPIS road line coordinates:
// https://github.com/cdsnlab/SeoulTrafficData/blob/main/link_network.geojson
// District clipping and dominant neighborhood assignment use Lucy Park's seoul-maps JUSO data (Apache-2.0):
// https://github.com/southkorea/seoul-maps/tree/master/juso/2015/json
const roadDistricts = ['강남구','서초구','송파구'];
const roadBlocks = [
  [1,[[37.50655,126.98086],[37.50655,126.98556],[37.5131,126.9907],[37.51622,126.99563],[37.51028,126.9985],[37.50707,126.99185],[37.50671,126.99092],[37.50633,126.98988],[37.50611,126.98905],[37.50532,126.98535],[37.50509,126.98394],[37.50498,126.98272],[37.50502,126.98045]],"반포동"],
  [0,[[37.52471,127.01509],[37.52335,127.01388],[37.52292,127.0134],[37.52259,127.01319],[37.5256,127.0086],[37.52705,127.01002],[37.52863,127.01144]],"신사동"],
  [1,[[37.52259,127.01319],[37.52292,127.0134],[37.52335,127.01388],[37.52471,127.01509],[37.52381,127.01595],[37.5229,127.01492],[37.51952,127.01143],[37.51458,127.00569],[37.51344,127.00429],[37.51193,127.00192],[37.51033,126.99862],[37.51629,126.99574],[37.5195,127.00081],[37.52345,127.00648],[37.5256,127.0086]],"잠원동"],
  [0,[[37.52394,127.0161],[37.52485,127.01525],[37.52479,127.01518],[37.5255,127.0145],[37.52872,127.01152],[37.52954,127.01231],[37.53214,127.01504],[37.53243,127.01556],[37.53425,127.01776],[37.53582,127.02117],[37.53175,127.02405],[37.53105,127.02343],[37.52789,127.02117],[37.52728,127.02061],[37.52685,127.02013]],"압구정동"],
  [0,[[37.53583,127.03981],[37.53578,127.04021],[37.53427,127.04603],[37.53222,127.04951],[37.52867,127.05514],[37.52836,127.05612],[37.52675,127.05521],[37.5273,127.0546],[37.52785,127.05386],[37.5282,127.05321],[37.5284,127.05261],[37.53016,127.04529],[37.53118,127.04211],[37.53248,127.03654],[37.53303,127.0344],[37.53584,127.03485]],"압구정동"],
  [0,[[37.53582,127.02153],[37.53584,127.02939],[37.53584,127.03471],[37.53306,127.03427],[37.53417,127.03032],[37.5343,127.02961],[37.53428,127.02817],[37.53419,127.02765],[37.53399,127.02701],[37.53373,127.02632],[37.53333,127.02564],[37.53279,127.02499],[37.53192,127.0242]],"압구정동"],
  [2,[[37.52682,127.08979],[37.52701,127.09016],[37.53611,127.10161],[37.52946,127.10847],[37.52894,127.10811],[37.52862,127.10782],[37.52688,127.10607],[37.52535,127.10433],[37.52423,127.1029],[37.52349,127.10184],[37.52239,127.10002],[37.52032,127.09651],[37.5197,127.09534]],"신천동"],
  [2,[[37.53621,127.10173],[37.54141,127.1083],[37.54205,127.10847],[37.54317,127.10916],[37.54317,127.111],[37.54115,127.11805],[37.53561,127.11136],[37.53482,127.11064],[37.53374,127.10998],[37.53327,127.10979],[37.53042,127.10896],[37.52957,127.10853]],"풍납동"],
  [1,[[37.49958,126.98515],[37.49987,126.9854],[37.49999,126.98525],[37.50072,126.9843],[37.50125,126.98344],[37.50205,126.98204],[37.50271,126.98054],[37.50287,126.9804],[37.50322,126.98023],[37.50371,126.98015],[37.50411,126.9799],[37.50438,126.97997],[37.50438,126.98007],[37.50446,126.98013],[37.50459,126.98041],[37.50465,126.98041],[37.50466,126.98259],[37.50478,126.98371],[37.50611,126.98995],[37.50687,126.99202],[37.50982,126.99872],[37.50502,127.00099],[37.50558,127.00265],[37.50716,127.00788],[37.50745,127.00889],[37.50735,127.00894],[37.50548,127.0027],[37.50492,127.00105],[37.50272,127.00292],[37.50207,127.00342],[37.50076,127.00023],[37.49847,126.99445],[37.49827,126.99366],[37.49812,126.99285],[37.49814,126.99056],[37.49825,126.98721],[37.49805,126.98723],[37.49791,126.9873],[37.49286,126.9905],[37.48776,126.99365],[37.48771,126.99351],[37.49281,126.99038],[37.49786,126.98718],[37.49802,126.9871],[37.49827,126.98706],[37.49856,126.98631],[37.49897,126.98574]],"반포동"],
  [1,[[37.47008,126.98451],[37.47116,126.98354],[37.47218,126.98299],[37.47364,126.9823],[37.47435,126.98204],[37.47522,126.98181],[37.47572,126.98173],[37.47648,126.98171],[37.47633,126.98314],[37.47609,126.98464],[37.47389,126.99287],[37.47365,126.99404],[37.47348,126.99584],[37.47347,126.99665],[37.47355,126.99765],[37.47377,126.99858],[37.47411,126.99965],[37.47456,127.00079],[37.47756,127.00702],[37.48055,127.01297],[37.47729,127.0124],[37.47644,127.01239],[37.47518,127.01268],[37.47456,127.01294],[37.46199,127.01931],[37.4675,127.00508],[37.46789,127.00397],[37.46846,127.00194],[37.46891,126.99993],[37.46913,126.9986],[37.47031,126.99061],[37.47042,126.98931],[37.47043,126.98837],[37.47031,126.98641]],"방배동"],
  [1,[[37.4603,127.03531],[37.46007,127.03452],[37.46015,127.03434],[37.46026,127.03433],[37.46031,127.03403],[37.46084,127.03391],[37.46124,127.03375],[37.46169,127.03389],[37.46223,127.03397],[37.46334,127.03455],[37.46416,127.03471],[37.46464,127.0335],[37.46502,127.03316],[37.4652,127.03278],[37.46534,127.03226],[37.46553,127.03194],[37.46563,127.03121],[37.46549,127.03041],[37.46537,127.03018],[37.46538,127.02954],[37.46448,127.02953],[37.46417,127.02969],[37.46391,127.02971],[37.46328,127.02962],[37.46271,127.02933],[37.46125,127.02806],[37.46063,127.02817],[37.46015,127.02847],[37.46028,127.0251],[37.46051,127.02376],[37.4608,127.02256],[37.46123,127.02112],[37.4636,127.02421],[37.46641,127.02729],[37.46748,127.02825],[37.46778,127.02841],[37.46827,127.02853],[37.4698,127.02983],[37.47037,127.03017],[37.4715,127.03129],[37.47155,127.03137],[37.47157,127.0317],[37.47177,127.03197],[37.46351,127.03982],[37.46166,127.0372],[37.46056,127.03579]],"양재동"],
  [1,[[37.47142,127.05063],[37.47007,127.04869],[37.46997,127.0488],[37.46358,127.03993],[37.47186,127.03206],[37.47223,127.03244],[37.4724,127.03248],[37.47264,127.03246],[37.47302,127.03292],[37.47319,127.0332],[37.47365,127.03424],[37.47395,127.03571],[37.4741,127.03606],[37.47527,127.03794],[37.47561,127.03867],[37.47561,127.03872],[37.47369,127.03872],[37.4737,127.03959],[37.47384,127.04004],[37.47418,127.04044],[37.47761,127.0434],[37.47789,127.04378],[37.4782,127.04455],[37.47728,127.04498],[37.47712,127.0451],[37.4716,127.0508]],"양재동"],
  [0,[[37.46937,127.0652],[37.46921,127.06417],[37.46901,127.06383],[37.46905,127.06325],[37.46935,127.06262],[37.46933,127.06242],[37.46909,127.06215],[37.46897,127.06163],[37.469,127.06106],[37.46892,127.06094],[37.46913,127.06036],[37.4691,127.06004],[37.4692,127.0591],[37.46891,127.05872],[37.46891,127.05785],[37.46901,127.05721],[37.46848,127.05655],[37.46844,127.0561],[37.46882,127.0554],[37.46886,127.05506],[37.46863,127.05493],[37.46812,127.05423],[37.46808,127.05361],[37.46817,127.05326],[37.46807,127.05307],[37.46777,127.05196],[37.46744,127.0513],[37.46727,127.05082],[37.4673,127.05077],[37.46741,127.05078],[37.46757,127.05093],[37.4686,127.05111],[37.46936,127.05105],[37.46976,127.05045],[37.46971,127.05031],[37.46984,127.04954],[37.4699,127.0489],[37.47068,127.04998],[37.4737,127.05457],[37.47418,127.05537],[37.47588,127.05868]],"개포동"],
  [1,[[37.46984,127.04954],[37.46971,127.05031],[37.46976,127.05045],[37.46936,127.05105],[37.4686,127.05111],[37.46757,127.05093],[37.46741,127.05078],[37.4673,127.05077],[37.46727,127.05082],[37.46744,127.0513],[37.46777,127.05196],[37.46807,127.05307],[37.46817,127.05326],[37.46808,127.05361],[37.46812,127.05423],[37.46863,127.05493],[37.46886,127.05506],[37.46882,127.0554],[37.46844,127.0561],[37.46848,127.05655],[37.46901,127.05721],[37.46891,127.05785],[37.46891,127.05872],[37.4692,127.0591],[37.4691,127.06004],[37.46913,127.06036],[37.46892,127.06094],[37.469,127.06106],[37.46897,127.06163],[37.46909,127.06215],[37.46933,127.06242],[37.46935,127.06262],[37.46905,127.06325],[37.46901,127.06383],[37.46921,127.06417],[37.46937,127.0652],[37.46334,127.07126],[37.46069,127.07374],[37.46012,127.07423],[37.45969,127.07453],[37.45856,127.07518],[37.4555,127.06563],[37.4554,127.06492],[37.45544,127.06422],[37.45559,127.0636],[37.46283,127.04669],[37.46322,127.04593],[37.46375,127.04516],[37.46568,127.04309],[37.4699,127.0489]],"염곡동"],
  [1,[[37.47194,127.03199],[37.47359,127.03049],[37.47428,127.03164],[37.47461,127.03243],[37.47541,127.03471],[37.47573,127.03528],[37.4775,127.03766],[37.47809,127.03859],[37.47569,127.03858],[37.47536,127.03787],[37.47419,127.036],[37.47406,127.03566],[37.47375,127.03419],[37.47328,127.03312],[37.47282,127.03246],[37.47267,127.03232],[37.47227,127.03232]],"양재동"],
  [1,[[37.4845,127.034],[37.48145,127.03715],[37.481,127.03752],[37.48035,127.0379],[37.47972,127.0382],[37.47916,127.03841],[37.47822,127.03858],[37.47758,127.03757],[37.47582,127.0352],[37.4755,127.03464],[37.47453,127.0319],[37.47368,127.03041],[37.47442,127.02979],[37.4763,127.02874],[37.48124,127.02684],[37.48341,127.02607]],"양재동"],
  [1,[[37.48349,127.0259],[37.47625,127.02861],[37.47545,127.02903],[37.47437,127.02968],[37.47331,127.03056],[37.47177,127.03197],[37.47157,127.0317],[37.47155,127.03137],[37.4715,127.03129],[37.47037,127.03017],[37.4698,127.02983],[37.46827,127.02853],[37.46778,127.02841],[37.46748,127.02825],[37.46641,127.02729],[37.4636,127.02421],[37.46296,127.02342],[37.46131,127.02123],[37.46192,127.01951],[37.46407,127.01854],[37.47461,127.0132],[37.47522,127.01294],[37.47602,127.01273],[37.47689,127.01264],[37.47729,127.01266],[37.4807,127.01323],[37.48075,127.0132],[37.48096,127.01377],[37.48247,127.01885],[37.48263,127.01957]],"우면동"],
  [1,[[37.48402,127.02977],[37.48351,127.02604],[37.48736,127.02465],[37.48846,127.02821],[37.48603,127.02934]],"서초동"],
  [1,[[37.48349,127.0259],[37.48263,127.01957],[37.48247,127.01885],[37.48223,127.01811],[37.485,127.01637],[37.48533,127.01798],[37.48732,127.02451]],"서초동"],
  [1,[[37.50103,127.0193],[37.49605,127.02117],[37.49377,127.01374],[37.5021,127.01183],[37.50255,127.01164],[37.50472,127.01047],[37.50479,127.01093],[37.50485,127.01241],[37.50467,127.01371],[37.50449,127.01442],[37.50417,127.01528],[37.5033,127.01703],[37.50312,127.01762],[37.50297,127.01851]],"서초동"],
  [1,[[37.49595,127.02121],[37.49102,127.02311],[37.48845,127.01467],[37.49367,127.01376]],"서초동"],
  [1,[[37.49092,127.02315],[37.48743,127.02447],[37.48544,127.01793],[37.48509,127.01631],[37.48711,127.01506],[37.48795,127.01474],[37.48834,127.01468]],"서초동"],
  [1,[[37.48747,127.02461],[37.49096,127.02327],[37.49195,127.02654],[37.48856,127.02816]],"서초동"],
  [1,[[37.49106,127.02323],[37.49599,127.02134],[37.49686,127.02416],[37.49205,127.02649]],"서초동"],
  [1,[[37.49609,127.0213],[37.50107,127.01944],[37.50298,127.01866],[37.50303,127.01954],[37.5032,127.02036],[37.50341,127.02104],[37.49696,127.02412]],"서초동"],
  [1,[[37.50465,126.98041],[37.50502,126.98045],[37.50498,126.98272],[37.50509,126.98394],[37.50532,126.98535],[37.50611,126.98905],[37.50633,126.98988],[37.50707,126.99185],[37.51193,127.00192],[37.51344,127.00429],[37.51458,127.00569],[37.51952,127.01143],[37.52057,127.01248],[37.52358,127.01566],[37.52381,127.01595],[37.52363,127.01613],[37.52284,127.01519],[37.51945,127.01171],[37.51668,127.00851],[37.51287,127.00435],[37.51196,127.00319],[37.5114,127.00224],[37.50687,126.99202],[37.50611,126.98995],[37.50478,126.98371],[37.50471,126.98323],[37.50464,126.98196]],"잠원동"],
  [1,[[37.50946,127.01607],[37.50406,127.01806],[37.50309,127.01846],[37.50321,127.01767],[37.50339,127.01709],[37.50427,127.01535],[37.5046,127.01447],[37.50478,127.01374],[37.50496,127.01242],[37.5049,127.01091],[37.50483,127.01041],[37.50739,127.00908]],"반포동"],
  [1,[[37.52099,127.01797],[37.52017,127.01784],[37.51959,127.01757],[37.51658,127.01594],[37.51572,127.01558],[37.51489,127.01535],[37.515,127.0144],[37.5152,127.01374],[37.51545,127.01321],[37.51707,127.01045],[37.51848,127.01192],[37.51907,127.01268],[37.51951,127.01343],[37.52171,127.01776]],"잠원동"],
  [1,[[37.5144,127.01526],[37.51305,127.01516],[37.51201,127.01526],[37.51137,127.01538],[37.50956,127.01604],[37.50749,127.00902],[37.50781,127.0088],[37.51082,127.00716],[37.51281,127.00613],[37.51707,127.01045],[37.51545,127.01321],[37.5152,127.01374],[37.515,127.0144],[37.51489,127.01535]],"잠원동"],
  [1,[[37.50409,127.0182],[37.5095,127.01621],[37.51105,127.0213],[37.50454,127.02439],[37.5033,127.02031],[37.50314,127.01952],[37.50308,127.01862]],"반포동"],
  [1,[[37.51139,127.01551],[37.51202,127.01539],[37.51305,127.0153],[37.51439,127.01539],[37.5149,127.0155],[37.51495,127.01598],[37.51511,127.01656],[37.51606,127.0195],[37.51279,127.02044],[37.51115,127.02125],[37.5096,127.01618]],"잠원동"],
  [1,[[37.51568,127.01571],[37.51653,127.01605],[37.51847,127.01709],[37.51882,127.01735],[37.51957,127.01819],[37.51983,127.01833],[37.51617,127.01947],[37.51521,127.01651],[37.51506,127.01595],[37.51502,127.01552]],"잠원동"],
  [0,[[37.52035,127.01843],[37.52102,127.01811],[37.52177,127.01787],[37.52712,127.02838],[37.5266,127.02845],[37.51975,127.02803],[37.51621,127.01958],[37.5201,127.01839]],"신사동"],
  [1,[[37.50987,126.99883],[37.5114,127.00224],[37.51196,127.00319],[37.51236,127.00374],[37.51287,127.00435],[37.51668,127.00851],[37.51945,127.01171],[37.52284,127.01519],[37.52363,127.01613],[37.52231,127.01738],[37.52193,127.01765],[37.52171,127.01776],[37.51951,127.01343],[37.51907,127.01268],[37.51871,127.01219],[37.51711,127.01049],[37.51281,127.00613],[37.51082,127.00716],[37.50781,127.0088],[37.50749,127.00902],[37.50558,127.00265],[37.50506,127.00111]],"잠원동"],
  [0,[[37.52303,127.01695],[37.52374,127.01629],[37.52596,127.01929],[37.52688,127.0205],[37.52721,127.02086],[37.52775,127.02133],[37.52848,127.02183],[37.53159,127.02416],[37.53001,127.02532],[37.52947,127.02586],[37.528,127.02766],[37.52765,127.02803],[37.52723,127.02835],[37.52188,127.01782]],"압구정동"],
  [0,[[37.46408,127.09206],[37.4648,127.09204],[37.46515,127.09195],[37.46564,127.09163],[37.46612,127.09113],[37.46703,127.09045],[37.46706,127.09018],[37.46735,127.08972],[37.46758,127.08948],[37.46825,127.08905],[37.46813,127.089],[37.4681,127.08846],[37.46832,127.08818],[37.46914,127.08782],[37.46933,127.08761],[37.46977,127.08755],[37.46989,127.0872],[37.47052,127.08683],[37.47077,127.08661],[37.47111,127.08591],[37.47121,127.08505],[37.47283,127.08419],[37.473,127.08418],[37.47405,127.0845],[37.47429,127.08452],[37.47467,127.08447],[37.47511,127.08452],[37.47552,127.0849],[37.47562,127.08452],[37.47543,127.08394],[37.47553,127.08325],[37.47531,127.08277],[37.4753,127.0819],[37.47477,127.07901],[37.47497,127.07853],[37.47474,127.07795],[37.47516,127.07693],[37.47446,127.07648],[37.47349,127.07539],[37.47296,127.07425],[37.47294,127.07386],[37.47226,127.07313],[37.47196,127.0727],[37.47189,127.07193],[37.47174,127.07177],[37.47154,127.07138],[37.47137,127.07076],[37.47106,127.07044],[37.47093,127.06995],[37.47105,127.06963],[37.47101,127.06859],[37.47043,127.06788],[37.47014,127.06647],[37.46991,127.06627],[37.4698,127.06593],[37.46954,127.06564],[37.46946,127.06542],[37.47602,127.05895],[37.47703,127.06098],[37.48117,127.06836],[37.48172,127.06923],[37.48609,127.07549],[37.48377,127.07608],[37.48327,127.07639],[37.48285,127.07689],[37.48267,127.07726],[37.48248,127.07795],[37.48248,127.07851],[37.48439,127.09206],[37.4843,127.09504],[37.4843,127.09535],[37.48439,127.0959],[37.4847,127.09662],[37.48639,127.099],[37.48656,127.09932],[37.4867,127.09964],[37.48729,127.10166],[37.4863,127.1028],[37.48561,127.10336],[37.48503,127.10371],[37.48337,127.10431],[37.482,127.1047],[37.47403,127.10661],[37.46758,127.10834],[37.46684,127.10842],[37.4648,127.10823],[37.46574,127.09838],[37.46571,127.09774],[37.46561,127.09708],[37.46528,127.09573]],""],
  [1,[[37.46954,127.06564],[37.4698,127.06593],[37.46991,127.06627],[37.47014,127.06647],[37.47043,127.06788],[37.47101,127.06859],[37.47105,127.06963],[37.47093,127.06995],[37.47106,127.07044],[37.47137,127.07076],[37.47154,127.07138],[37.47174,127.07177],[37.47189,127.07193],[37.47196,127.0727],[37.47226,127.07313],[37.47294,127.07386],[37.47296,127.07425],[37.47349,127.07539],[37.47446,127.07648],[37.47516,127.07693],[37.47474,127.07795],[37.47497,127.07853],[37.47477,127.07901],[37.4753,127.0819],[37.47531,127.08277],[37.47553,127.08325],[37.47543,127.08394],[37.47562,127.08452],[37.47552,127.0849],[37.47511,127.08452],[37.47467,127.08447],[37.47429,127.08452],[37.47405,127.0845],[37.473,127.08418],[37.47283,127.08419],[37.47121,127.08505],[37.47111,127.08591],[37.47077,127.08661],[37.47052,127.08683],[37.46989,127.0872],[37.46977,127.08755],[37.46933,127.08761],[37.46914,127.08782],[37.46832,127.08818],[37.4681,127.08846],[37.46813,127.089],[37.46825,127.08905],[37.46758,127.08948],[37.46735,127.08972],[37.46706,127.09018],[37.46703,127.09045],[37.46612,127.09113],[37.46564,127.09163],[37.46515,127.09195],[37.4648,127.09204],[37.46408,127.09206],[37.4586,127.0753],[37.45974,127.07466],[37.46075,127.07385],[37.46341,127.07137],[37.46946,127.06542]],"내곡동"],
  [1,[[37.47466,127.00073],[37.47421,126.9996],[37.47387,126.99853],[37.47366,126.99763],[37.47358,126.99664],[37.47359,126.99585],[37.47376,126.99406],[37.47399,126.9929],[37.47584,126.98609],[37.47673,126.9864],[37.47708,126.98661],[37.47731,126.98685],[37.4788,126.98971],[37.47905,126.99027],[37.48142,126.99761],[37.47514,127.00174]],"방배동"],
  [1,[[37.47584,126.98609],[37.47619,126.98466],[37.47643,126.98317],[37.47659,126.98171],[37.48535,126.98218],[37.48543,126.9825],[37.4861,126.98859],[37.48761,126.99359],[37.48142,126.99761],[37.47905,126.99027],[37.4788,126.98971],[37.47731,126.98685],[37.47708,126.98661],[37.47673,126.9864]],"방배동"],
  [1,[[37.48438,127.03413],[37.48538,127.04134],[37.48181,127.04293],[37.47861,127.04],[37.4784,127.03966],[37.47808,127.03872],[37.47561,127.03872],[37.47557,127.03858],[37.47813,127.03859],[37.47854,127.03855],[37.47916,127.03841],[37.48035,127.0379],[37.481,127.03752],[37.48145,127.03715]],"양재동"],
  [1,[[37.4738,127.03872],[37.47561,127.03872],[37.47564,127.03934],[37.47569,127.03958],[37.47579,127.03973],[37.48032,127.04359],[37.47831,127.0445],[37.47797,127.0437],[37.47767,127.04329],[37.47406,127.04016],[37.47393,127.03996],[37.47381,127.03957]],"양재동"],
  [1,[[37.47763,127.0069],[37.4752,127.00187],[37.48145,126.99773],[37.4817,126.99982],[37.48226,127.00219],[37.4827,127.00442]],"방배동"],
  [1,[[37.47572,127.03872],[37.47808,127.03872],[37.4784,127.03966],[37.47861,127.04],[37.48181,127.04293],[37.48045,127.04353],[37.47586,127.03964],[37.47575,127.03932]],"양재동"],
  [1,[[37.48069,127.01302],[37.48025,127.01206],[37.47768,127.00701],[37.48272,127.00455],[37.48404,127.01138]],"서초동"],
  [1,[[37.48096,127.01377],[37.48073,127.01314],[37.48406,127.01152],[37.48497,127.01624],[37.48219,127.01798]],"서초동"],
  [1,[[37.48237,127.00215],[37.48181,126.9998],[37.48155,126.99766],[37.48765,126.99372],[37.49078,127.00426],[37.49058,127.00432],[37.48905,127.00452],[37.48793,127.00438],[37.48436,127.00375],[37.48404,127.00383],[37.4828,127.00437]],"방배동"],
  [1,[[37.48414,127.01134],[37.48282,127.0045],[37.48407,127.00396],[37.48437,127.00389],[37.48792,127.00451],[37.48905,127.00466],[37.49082,127.00439],[37.49179,127.00764]],"서초동"],
  [1,[[37.4846,127.03394],[37.48404,127.02991],[37.48625,127.02941],[37.4885,127.02833],[37.48948,127.03157]],"서초동"],
  [1,[[37.48507,127.01617],[37.48416,127.01147],[37.48698,127.01013],[37.48831,127.01455],[37.48773,127.01465],[37.48708,127.01494]],"서초동"],
  [1,[[37.4895,126.98262],[37.49265,126.98279],[37.49268,126.98283],[37.49623,126.98292],[37.49665,126.98303],[37.49718,126.98327],[37.49765,126.98364],[37.49867,126.98457],[37.49916,126.98479],[37.49958,126.98515],[37.49897,126.98574],[37.49856,126.98631],[37.49827,126.98706],[37.49802,126.9871],[37.49786,126.98718],[37.49281,126.99038],[37.48771,126.99351],[37.4862,126.98856],[37.48554,126.98247],[37.48546,126.98218],[37.48846,126.98238]],"방배동"],
  [1,[[37.48841,127.01453],[37.48708,127.01009],[37.49183,127.00777],[37.49364,127.01364]],"서초동"],
  [1,[[37.4919,127.00759],[37.48776,126.99365],[37.49286,126.9905],[37.49791,126.9873],[37.49805,126.98723],[37.49825,126.98721],[37.49814,126.99056],[37.49812,126.99285],[37.49827,126.99366],[37.49847,126.99445],[37.50076,127.00023],[37.50207,127.00342],[37.50176,127.00359],[37.499,127.00414],[37.49851,127.00434]],"반포동"],
  [1,[[37.48958,127.03152],[37.4886,127.02828],[37.49199,127.02666],[37.49297,127.02993]],"서초동"],
  [1,[[37.49307,127.02989],[37.49209,127.02661],[37.4969,127.0243],[37.4979,127.02756]],"서초동"],
  [1,[[37.49377,127.01374],[37.49194,127.00772],[37.49855,127.00447],[37.49903,127.00427],[37.5018,127.00371],[37.50211,127.00354],[37.5044,127.00941],[37.50459,127.00993],[37.50472,127.01047],[37.50255,127.01164],[37.5021,127.01183]],"반포동"],
  [1,[[37.498,127.02752],[37.497,127.02426],[37.50345,127.02117],[37.50444,127.02444]],"서초동"],
  [1,[[37.5047,127.00987],[37.50221,127.00348],[37.50496,127.00117],[37.50548,127.0027],[37.50735,127.00894],[37.5048,127.01028]],"반포동"],
  [0,[[37.47427,127.05529],[37.47379,127.05449],[37.47153,127.05105],[37.47719,127.04521],[37.47732,127.0451],[37.47825,127.04467],[37.4788,127.0477],[37.47899,127.04968],[37.47916,127.05039],[37.47929,127.05076],[37.47949,127.05114],[37.48102,127.05377],[37.47601,127.05867]],"개포동"],
  [0,[[37.47712,127.06091],[37.47607,127.05879],[37.48108,127.05387],[37.48341,127.05705],[37.48469,127.05802],[37.48382,127.05913],[37.47922,127.06466]],"개포동"],
  [0,[[37.4818,127.06914],[37.48126,127.06828],[37.47928,127.06477],[37.48479,127.0581],[37.48598,127.05902],[37.48632,127.05942],[37.48651,127.05977],[37.48753,127.06262],[37.48829,127.06367],[37.48907,127.066],[37.48418,127.06848],[37.48254,127.07018]],"개포동"],
  [0,[[37.48621,127.07545],[37.48261,127.07027],[37.48365,127.06916],[37.48424,127.0686],[37.49068,127.0653],[37.49093,127.06658],[37.49107,127.06707],[37.49156,127.06822],[37.49221,127.0692],[37.4927,127.06979],[37.49416,127.07117],[37.48969,127.07361]],"개포동"],
  [0,[[37.48628,127.07556],[37.49141,127.07282],[37.49359,127.0795],[37.48882,127.08173],[37.48846,127.0805],[37.48787,127.07875],[37.48728,127.07741],[37.48667,127.0762]],"일원동"],
  [0,[[37.49151,127.07277],[37.49516,127.07076],[37.49646,127.06999],[37.49448,127.06333],[37.49458,127.06327],[37.4997,127.08065],[37.49964,127.08084],[37.49945,127.08023],[37.49822,127.0842],[37.49469,127.09485],[37.49418,127.09573],[37.49383,127.09621],[37.49334,127.09666],[37.49251,127.09717],[37.49184,127.09214],[37.49149,127.09069],[37.49079,127.08834],[37.49555,127.08594],[37.4957,127.08563]],"일원동"],
  [0,[[37.49964,127.08084],[37.49409,127.09736],[37.49337,127.09914],[37.49304,127.09981],[37.49263,127.09815],[37.49251,127.09717],[37.49334,127.09666],[37.49383,127.09621],[37.49418,127.09573],[37.49469,127.09485],[37.49822,127.0842],[37.49945,127.08023]],"일원동"],
  [0,[[37.49354,127.10177],[37.49271,127.10354],[37.4903,127.10702],[37.48927,127.10775],[37.4888,127.10625],[37.48972,127.1055],[37.49043,127.10478],[37.49114,127.10385],[37.49143,127.1034],[37.49179,127.1027],[37.49302,127.10011]],"수서동"],
  [2,[[37.48927,127.10775],[37.49034,127.10697],[37.49271,127.10354],[37.49354,127.10177],[37.49415,127.10373],[37.49407,127.10406],[37.49387,127.10428],[37.49297,127.10581],[37.49186,127.10731],[37.49129,127.10797],[37.49053,127.10857],[37.48987,127.10901],[37.48969,127.10908]],"가락동"],
  [0,[[37.49302,127.10011],[37.49179,127.1027],[37.49143,127.1034],[37.49114,127.10385],[37.49043,127.10478],[37.48972,127.1055],[37.4888,127.10625],[37.48741,127.10168],[37.48904,127.09966],[37.49011,127.0987],[37.49241,127.09723],[37.49253,127.09817],[37.49281,127.09944]],"수서동"],
  [0,[[37.5002,127.08265],[37.49966,127.08424],[37.49669,127.09482],[37.49584,127.09717],[37.49548,127.09782],[37.49519,127.09742],[37.4949,127.09882],[37.49451,127.09978],[37.49441,127.09985],[37.49422,127.10038],[37.4941,127.10048],[37.49361,127.10162],[37.49309,127.09997],[37.49347,127.09919],[37.49419,127.09742],[37.4997,127.08104]],"일원동"],
  [2,[[37.49361,127.10162],[37.4941,127.10048],[37.49422,127.10038],[37.49441,127.09985],[37.49451,127.09978],[37.4949,127.09882],[37.49519,127.09742],[37.49548,127.09782],[37.49584,127.09717],[37.49669,127.09482],[37.49966,127.08424],[37.5002,127.08265],[37.50075,127.08441],[37.50054,127.08521],[37.50031,127.08646],[37.49672,127.09728],[37.4954,127.10065],[37.49425,127.10331],[37.4942,127.10351]],"삼전동"],
  [0,[[37.49642,127.06985],[37.49426,127.07111],[37.49277,127.06969],[37.49228,127.0691],[37.49165,127.06814],[37.49137,127.06754],[37.49104,127.06655],[37.49077,127.06525],[37.49448,127.06333]],"대치동"],
  [0,[[37.50092,127.06741],[37.49653,127.0698],[37.49458,127.06327],[37.49591,127.0626],[37.49885,127.061],[37.50011,127.06474]],"대치동"],
  [0,[[37.49656,127.06992],[37.50096,127.06753],[37.50212,127.07111],[37.50167,127.07213],[37.50146,127.07288],[37.50031,127.07862],[37.50011,127.0794],[37.4997,127.08065]],"대치동"],
  [0,[[37.50515,127.06509],[37.50102,127.06735],[37.50021,127.06469],[37.49895,127.06094],[37.50309,127.05873]],"대치동"],
  [0,[[37.50302,127.06979],[37.50275,127.06984],[37.50272,127.07014],[37.50219,127.07097],[37.50106,127.06748],[37.50519,127.06522],[37.50586,127.06721],[37.50594,127.06736],[37.50606,127.06742],[37.50703,127.06761],[37.50714,127.0678],[37.50727,127.06786],[37.50742,127.06778],[37.51,127.06739],[37.51004,127.06762],[37.50842,127.06786],[37.50601,127.06829],[37.5053,127.06842],[37.50481,127.06857],[37.50396,127.06901],[37.50358,127.06927]],"대치동"],
  [0,[[37.50519,127.06522],[37.50529,127.06516],[37.50595,127.06715],[37.50601,127.06725],[37.50609,127.06728],[37.50661,127.06738],[37.50705,127.0674],[37.50983,127.06639],[37.50883,127.06324],[37.50893,127.06318],[37.50995,127.06638],[37.51225,127.06564],[37.51272,127.06561],[37.51522,127.06601],[37.51536,127.06658],[37.51023,127.06734],[37.51011,127.06737],[37.51015,127.06761],[37.51004,127.06762],[37.51,127.06739],[37.50742,127.06778],[37.50727,127.06786],[37.50714,127.0678],[37.50703,127.06761],[37.50606,127.06742],[37.50594,127.06736]],"삼성동"],
  [0,[[37.50251,127.07231],[37.50208,127.07701],[37.50026,127.08246],[37.49976,127.08085],[37.50022,127.07946],[37.50041,127.07865],[37.50156,127.07292],[37.50177,127.07219],[37.50217,127.07126]],"대치동"],
  [2,[[37.50026,127.08246],[37.50208,127.07701],[37.50251,127.07231],[37.50312,127.07421],[37.50295,127.07469],[37.50277,127.07664],[37.50158,127.08226],[37.50081,127.08424]],"잠실동"],
  [2,[[37.50254,127.07196],[37.50269,127.07039],[37.50322,127.06976],[37.51025,127.0689],[37.51053,127.07059],[37.50989,127.07062],[37.50656,127.07115],[37.50601,127.07134],[37.50535,127.07169],[37.5048,127.07211],[37.50423,127.0727],[37.5032,127.07406]],"잠실동"],
  [0,[[37.50879,127.06312],[37.50525,127.06503],[37.50319,127.05867],[37.50683,127.05668]],"대치동"],
  [0,[[37.50529,127.06516],[37.50883,127.06324],[37.50983,127.06639],[37.50705,127.0674],[37.50661,127.06738],[37.50601,127.06725]],"대치동"],
  [0,[[37.51418,127.06018],[37.50889,127.06306],[37.50693,127.05663],[37.508,127.0561],[37.51302,127.05339]],"삼성동"],
  [0,[[37.50893,127.06318],[37.51421,127.06031],[37.51522,127.06601],[37.51272,127.06561],[37.51241,127.0656],[37.50995,127.06638]],"삼성동"],
  [0,[[37.51421,127.06031],[37.51679,127.05896],[37.52009,127.0571],[37.52466,127.05465],[37.52505,127.05457],[37.52537,127.05462],[37.5263,127.0551],[37.52572,127.05564],[37.52506,127.05652],[37.52259,127.06083],[37.52236,127.06109],[37.52084,127.06213],[37.52062,127.06233],[37.51872,127.06478],[37.51835,127.06565],[37.51828,127.06616],[37.51776,127.06635],[37.51706,127.06651],[37.51015,127.06761],[37.51011,127.06737],[37.51023,127.06734],[37.51536,127.06658],[37.51523,127.06606]],"삼성동"],
  [2,[[37.51036,127.06888],[37.51554,127.06827],[37.51569,127.0698],[37.51064,127.07058]],"잠실동"],
  [2,[[37.51817,127.06794],[37.51849,127.06792],[37.51838,127.07235],[37.5183,127.07318],[37.51715,127.0791],[37.51701,127.0805],[37.51694,127.08193],[37.51697,127.08414],[37.51719,127.08693],[37.5175,127.08909],[37.51773,127.08998],[37.51894,127.09381],[37.51956,127.09508],[37.51926,127.09531],[37.51901,127.09479],[37.51858,127.09362],[37.51744,127.09006],[37.51722,127.08918],[37.51692,127.0874],[37.51666,127.084],[37.51663,127.08178],[37.51673,127.08004],[37.51685,127.07908],[37.518,127.07316],[37.5182,127.0718],[37.51807,127.07038]],"잠실동"],
  [0,[[37.51674,127.05883],[37.51429,127.06012],[37.51312,127.05333],[37.51879,127.05032],[37.52,127.05701]],"삼성동"],
  [0,[[37.52463,127.05452],[37.5201,127.05695],[37.5189,127.05026],[37.52418,127.04742],[37.52485,127.05279],[37.52501,127.05446]],"청담동"],
  [0,[[37.5264,127.05501],[37.52539,127.05448],[37.52512,127.05445],[37.52495,127.05277],[37.52429,127.04737],[37.52587,127.04656],[37.52608,127.04641],[37.52646,127.0459],[37.52667,127.04544],[37.52893,127.03658],[37.52918,127.03528],[37.52923,127.03387],[37.53279,127.03436],[37.53098,127.04176],[37.52974,127.04571],[37.52815,127.05233],[37.52794,127.05301],[37.52755,127.05373],[37.52706,127.05443]],"청담동"],
  [0,[[37.53216,127.02464],[37.53298,127.02547],[37.53343,127.02617],[37.53368,127.02671],[37.53387,127.0274],[37.53408,127.0286],[37.53411,127.02919],[37.53396,127.03036],[37.53383,127.03092],[37.53283,127.03424],[37.52923,127.03373],[37.52907,127.03244],[37.52873,127.03144],[37.5282,127.03026],[37.52729,127.02846],[37.52771,127.02815],[37.52958,127.026],[37.53011,127.02549],[37.53176,127.0243]],"압구정동"],
  [0,[[37.47869,127.11524],[37.47496,127.11806],[37.4726,127.11974],[37.47277,127.11972],[37.46883,127.12257],[37.46647,127.11793],[37.46613,127.11713],[37.4659,127.11618],[37.46491,127.10998],[37.46479,127.10837],[37.46642,127.10854],[37.46723,127.10853],[37.4676,127.10847],[37.47405,127.10674],[37.47552,127.10639],[37.47748,127.11237]],"율현동"],
  [2,[[37.46883,127.12257],[37.47277,127.11972],[37.4726,127.11974],[37.47496,127.11806],[37.47869,127.11524],[37.47938,127.11683],[37.4715,127.1226],[37.46954,127.12397]],"장지동"],
  [0,[[37.48284,127.11226],[37.48173,127.11299],[37.47879,127.11517],[37.47758,127.11231],[37.47563,127.10636],[37.48202,127.10483],[37.4834,127.10444],[37.48431,127.10413],[37.48507,127.10383],[37.48566,127.10348],[37.48637,127.1029],[37.48733,127.1018],[37.48865,127.10619],[37.48483,127.1092],[37.48403,127.10988],[37.48362,127.11034],[37.48332,127.11081],[37.48311,127.11128]],"자곡동"],
  [2,[[37.47879,127.11517],[37.48173,127.11299],[37.48288,127.11224],[37.48267,127.1132],[37.48248,127.11382],[37.4822,127.11441],[37.48188,127.11491],[37.48154,127.11526],[37.47947,127.11676]],"문정동"],
  [0,[[37.47943,127.04413],[37.48065,127.04386],[37.48113,127.04426],[37.48541,127.05138],[37.48111,127.0537],[37.47958,127.05106],[37.47926,127.05033],[37.47909,127.04966],[37.47891,127.04768],[37.47834,127.04463]],"개포동"],
  [0,[[37.48076,127.0438],[37.48187,127.04315],[37.48198,127.04317],[37.48223,127.04305],[37.48226,127.04308],[37.48228,127.04297],[37.48524,127.04163],[37.48544,127.04177],[37.4854,127.04148],[37.48552,127.04145],[37.48589,127.04405],[37.48603,127.04475],[37.48629,127.04544],[37.48835,127.04983],[37.48552,127.05132],[37.4812,127.04416]],"도곡동"],
  [0,[[37.48259,127.07861],[37.48268,127.07782],[37.48283,127.07745],[37.48301,127.07713],[37.48342,127.07666],[37.48364,127.0765],[37.48386,127.07641],[37.48524,127.07604],[37.48617,127.07562],[37.48658,127.07628],[37.48719,127.07748],[37.48777,127.07882],[37.48836,127.08055],[37.48871,127.08178],[37.48556,127.08324],[37.48499,127.08341],[37.48333,127.08377]],"일원동"],
  [0,[[37.48478,127.05794],[37.48348,127.05694],[37.48118,127.0538],[37.48548,127.0515],[37.48827,127.05618],[37.48657,127.05677]],"개포동"],
  [0,[[37.48552,127.04145],[37.48634,127.04136],[37.49068,127.04167],[37.49146,127.04143],[37.49238,127.04097],[37.49415,127.04668],[37.49236,127.04747],[37.48983,127.04892],[37.48915,127.04938],[37.48835,127.04983],[37.48629,127.04544],[37.48603,127.04475],[37.48589,127.04405]],"도곡동"],
  [0,[[37.48559,127.05144],[37.4884,127.04995],[37.49085,127.05536],[37.48838,127.05615]],"도곡동"],
  [0,[[37.48679,127.09959],[37.48648,127.09892],[37.48479,127.09653],[37.48461,127.09617],[37.48444,127.0956],[37.48441,127.09504],[37.4845,127.09204],[37.48335,127.08391],[37.485,127.08355],[37.48559,127.08338],[37.48875,127.08192],[37.49154,127.0913],[37.49174,127.09217],[37.49189,127.09315],[37.4924,127.09715],[37.49007,127.09862],[37.48899,127.09959],[37.48738,127.10158]],"수서동"],
  [0,[[37.48561,127.04129],[37.48462,127.03408],[37.48952,127.03169],[37.49234,127.04084],[37.49141,127.04131],[37.49067,127.04153],[37.48976,127.0415],[37.48634,127.04122]],"도곡동"],
  [0,[[37.48661,127.0569],[37.4871,127.05669],[37.48834,127.0563],[37.48878,127.05707],[37.48907,127.0577],[37.48958,127.05913],[37.49004,127.06132],[37.49039,127.06379],[37.49065,127.06516],[37.48917,127.06595],[37.48838,127.0636],[37.48762,127.06255],[37.4866,127.05969],[37.4864,127.05934],[37.48605,127.05891],[37.48489,127.05801]],"개포동"],
  [0,[[37.49015,127.0613],[37.48986,127.05982],[37.48948,127.05845],[37.48887,127.05699],[37.48845,127.05626],[37.49091,127.05549],[37.49444,127.06321],[37.49074,127.06511],[37.49049,127.06376]],"대치동"],
  [2,[[37.48972,127.1092],[37.48993,127.10913],[37.49059,127.10869],[37.49135,127.10808],[37.49157,127.10785],[37.49305,127.1059],[37.49394,127.10438],[37.49417,127.10414],[37.49422,127.10393],[37.49681,127.11226],[37.49762,127.11393],[37.49257,127.11855],[37.49126,127.11404]],"가락동"],
  [0,[[37.48917,127.10782],[37.48733,127.10914],[37.48732,127.10919],[37.48729,127.10917],[37.48712,127.10929],[37.48403,127.11153],[37.48299,127.11217],[37.48321,127.11133],[37.48341,127.11089],[37.4837,127.11043],[37.48409,127.10998],[37.4887,127.10633]],"수서동"],
  [2,[[37.48299,127.11217],[37.48403,127.11153],[37.48712,127.10929],[37.48729,127.10917],[37.48732,127.10919],[37.48733,127.10914],[37.48917,127.10782],[37.48958,127.10912],[37.48931,127.1092],[37.4886,127.10965],[37.48536,127.11206],[37.48516,127.11222],[37.48484,127.11269],[37.48467,127.11285],[37.48329,127.11389],[37.48199,127.11515],[37.48086,127.11606],[37.47957,127.117],[37.47952,127.11689],[37.4816,127.11537],[37.48196,127.115],[37.48229,127.11449],[37.48258,127.11388],[37.48277,127.11324]],"가락동"],
  [2,[[37.48962,127.10923],[37.48583,127.11203],[37.48574,127.11215],[37.4857,127.11232],[37.48865,127.12099],[37.48258,127.12405],[37.47962,127.11712],[37.48091,127.11618],[37.48205,127.11527],[37.48336,127.114],[37.48474,127.11296],[37.48523,127.11233],[37.48863,127.10977],[37.48933,127.10932]],"문정동"],
  [0,[[37.49096,127.05532],[37.48851,127.04989],[37.48921,127.0495],[37.48993,127.04918],[37.49245,127.04782],[37.49364,127.04709],[37.49419,127.04681],[37.49624,127.05284]],"도곡동"],
  [0,[[37.49075,127.08821],[37.48886,127.08187],[37.49363,127.07963],[37.49558,127.08562],[37.49548,127.08584]],"일원동"],
  [0,[[37.49244,127.0408],[37.48962,127.03164],[37.49301,127.03006],[37.49579,127.03921]],"역삼동"],
  [0,[[37.49454,127.06315],[37.49102,127.05545],[37.49628,127.05297],[37.49881,127.06087]],"대치동"],
  [0,[[37.49425,127.04664],[37.49248,127.04093],[37.49583,127.03933],[37.49845,127.04468]],"역삼동"],
  [0,[[37.49588,127.03916],[37.49311,127.03001],[37.49794,127.0277],[37.50076,127.03685],[37.49784,127.03827]],"역삼동"],
  [0,[[37.49634,127.05279],[37.49429,127.04676],[37.4985,127.0448],[37.50049,127.05081]],"역삼동"],
  [0,[[37.49855,127.04464],[37.49593,127.03928],[37.5008,127.03698],[37.50253,127.04271]],"역삼동"],
  [0,[[37.49891,127.06081],[37.49638,127.05292],[37.50053,127.05093],[37.50305,127.0586]],"대치동"],
  [0,[[37.50086,127.0368],[37.49804,127.02765],[37.50448,127.02457],[37.50724,127.03383]],"역삼동"],
  [0,[[37.50059,127.05076],[37.4986,127.04475],[37.50257,127.04285],[37.50446,127.04893]],"역삼동"],
  [2,[[37.502,127.08596],[37.50153,127.08551],[37.50119,127.08508],[37.50194,127.08224],[37.50317,127.08177],[37.5042,127.07694],[37.5044,127.0765],[37.50672,127.07952],[37.50433,127.08793]],"잠실동"],
  [2,[[37.50118,127.08506],[37.50087,127.08442],[37.50168,127.08231],[37.50288,127.07668],[37.50306,127.07472],[37.50318,127.07438],[37.50345,127.07522],[37.5044,127.0765],[37.5042,127.07694],[37.50317,127.08177],[37.50194,127.08224]],"잠실동"],
  [2,[[37.50145,127.08561],[37.5043,127.08806],[37.50292,127.09287],[37.50262,127.09424],[37.50247,127.09546],[37.5024,127.09691],[37.50251,127.09691],[37.50251,127.09705],[37.49723,127.09664],[37.50115,127.08521]],"삼전동"],
  [0,[[37.50263,127.04267],[37.5009,127.03693],[37.50729,127.03395],[37.50864,127.03846],[37.50587,127.04112],[37.50553,127.04136]],"역삼동"],
  [0,[[37.50315,127.05854],[37.50063,127.05088],[37.5045,127.04906],[37.50679,127.05656]],"대치동"],
  [2,[[37.5068,127.07943],[37.50355,127.07515],[37.50326,127.07419],[37.5043,127.0728],[37.50486,127.07222],[37.50539,127.07182],[37.50605,127.07147],[37.50658,127.07129],[37.5099,127.07076],[37.51055,127.07072],[37.51182,127.07827]],"잠실동"],
  [0,[[37.50455,127.04889],[37.50267,127.04281],[37.50558,127.04148],[37.50593,127.04124],[37.50867,127.03858],[37.51021,127.0438],[37.50914,127.04422],[37.50836,127.04488],[37.50791,127.04553],[37.50673,127.04747],[37.50622,127.04806],[37.50593,127.04826]],"역삼동"],
  [0,[[37.50689,127.0565],[37.50459,127.04902],[37.50597,127.04838],[37.50628,127.04817],[37.50659,127.04788],[37.50681,127.04756],[37.50843,127.04498],[37.50919,127.04435],[37.51025,127.04394],[37.51298,127.05327]],"삼성동"],
  [0,[[37.50734,127.03379],[37.50458,127.02452],[37.51109,127.02142],[37.51392,127.03072]],"논현동"],
  [0,[[37.50873,127.03837],[37.50738,127.03391],[37.51396,127.03083],[37.51534,127.03529],[37.51321,127.03531],[37.51248,127.03545],[37.5118,127.03576],[37.51104,127.03622],[37.51045,127.03669]],"논현동"],
  [0,[[37.51031,127.04376],[37.50876,127.0385],[37.51052,127.0368],[37.51109,127.03633],[37.51183,127.03589],[37.51251,127.03558],[37.51322,127.03545],[37.51539,127.03543],[37.51714,127.04122]],"논현동"],
  [0,[[37.51309,127.05321],[37.51035,127.0439],[37.51717,127.04135],[37.51877,127.05019]],"삼성동"],
  [0,[[37.51402,127.03067],[37.51119,127.02137],[37.51282,127.02056],[37.5161,127.01961],[37.51963,127.02806]],"논현동"],
  [0,[[37.51545,127.03529],[37.51406,127.03079],[37.51968,127.02819],[37.52148,127.03378],[37.51862,127.0351],[37.518,127.03527],[37.51711,127.03531]],"논현동"],
  [0,[[37.51725,127.04118],[37.5155,127.03543],[37.51711,127.03545],[37.518,127.03541],[37.51864,127.03524],[37.52152,127.0339],[37.52313,127.03908],[37.52276,127.03915]],"논현동"],
  [0,[[37.51888,127.05013],[37.51727,127.04131],[37.52278,127.03929],[37.52316,127.03922],[37.52416,127.04728]],"청담동"],
  [0,[[37.52158,127.03374],[37.51979,127.02817],[37.52258,127.02831],[37.5266,127.02859],[37.52718,127.02851],[37.52848,127.03109],[37.52896,127.03247],[37.52911,127.03369],[37.5241,127.03304],[37.52296,127.03319]],"신사동"],
  [0,[[37.52324,127.03908],[37.52162,127.03386],[37.52298,127.03333],[37.52363,127.03321],[37.5241,127.03318],[37.52912,127.03383],[37.52911,127.03466],[37.52899,127.03582],[37.52781,127.04062],[37.52357,127.03913]],"신사동"],
  [0,[[37.52427,127.04723],[37.52366,127.04246],[37.52327,127.03922],[37.52355,127.03927],[37.52778,127.04074],[37.52657,127.0454],[37.52637,127.04582],[37.52621,127.04607],[37.52582,127.04644]],"청담동"],
  [2,[[37.47087,127.12658],[37.4696,127.12408],[37.47155,127.12272],[37.47943,127.11695],[37.47954,127.11719],[37.47736,127.11882],[37.4772,127.11901],[37.4771,127.11922],[37.47665,127.12096],[37.47603,127.12557],[37.47602,127.1269],[37.47551,127.1269]],"장지동"],
  [2,[[37.47749,127.12655],[37.4764,127.12687],[37.47602,127.1269],[37.47603,127.12557],[37.47665,127.12096],[37.4771,127.11922],[37.4772,127.11901],[37.47736,127.11882],[37.47954,127.11719],[37.48248,127.1241]],"문정동"],
  [2,[[37.48269,127.12434],[37.48606,127.12265],[37.48624,127.12654],[37.48539,127.12619],[37.48472,127.1261],[37.48287,127.12635]],"문정동"],
  [2,[[37.48617,127.1226],[37.48877,127.12128],[37.49145,127.12624],[37.49001,127.12833],[37.48635,127.12659]],"문정동"],
  [2,[[37.48878,127.12127],[37.48887,127.12122],[37.49159,127.12627],[37.49496,127.12338],[37.49575,127.12433],[37.496,127.12454],[37.49662,127.12495],[37.50025,127.12669],[37.5008,127.1271],[37.50201,127.12825],[37.50031,127.13078],[37.49568,127.13944],[37.49313,127.14433],[37.49302,127.14428],[37.49562,127.1393],[37.49445,127.13803],[37.48838,127.13098],[37.49012,127.12838],[37.49261,127.12944],[37.49322,127.12955]],"가락동"],
  [2,[[37.49181,127.11914],[37.49028,127.12014],[37.48875,127.12094],[37.48584,127.11248],[37.48581,127.11232],[37.48589,127.11213],[37.48967,127.10938],[37.49101,127.11364],[37.49248,127.11863]],"문정동"],
  [2,[[37.48974,127.12079],[37.49114,127.11996],[37.49257,127.11892],[37.49275,127.11941],[37.49489,127.12327],[37.49153,127.12616],[37.48887,127.12122]],"가락동"],
  [2,[[37.49266,127.11885],[37.49776,127.11419],[37.50022,127.11873],[37.49498,127.12319],[37.49284,127.11934]],"가락동"],
  [2,[[37.50189,127.11004],[37.4977,127.11386],[37.49739,127.11327],[37.49691,127.11219],[37.49427,127.10371],[37.49436,127.10337],[37.4955,127.10072],[37.49609,127.09916],[37.49684,127.09765],[37.49723,127.09664],[37.49766,127.09667],[37.49785,127.0972]],"가락동"],
  [2,[[37.49784,127.11411],[37.50199,127.11034],[37.50239,127.11157],[37.50297,127.11281],[37.50364,127.11376],[37.50436,127.11453],[37.5033,127.11613],[37.50031,127.11865]],"송파동"],
  [2,[[37.50199,127.11034],[37.50527,127.10735],[37.5058,127.10826],[37.50646,127.10922],[37.50755,127.11036],[37.50818,127.11089],[37.50911,127.11155],[37.51023,127.11224],[37.50775,127.1166],[37.51455,127.12083],[37.51451,127.12095],[37.5078,127.11679],[37.50544,127.12261],[37.50491,127.12367],[37.50481,127.12361],[37.50535,127.12254],[37.50772,127.11673],[37.50508,127.11511],[37.50445,127.11461],[37.50337,127.11623],[37.50028,127.11884],[37.50022,127.11873],[37.5033,127.11613],[37.50436,127.11453],[37.50364,127.11376],[37.50297,127.11281],[37.50239,127.11157]],"송파동"],
  [2,[[37.50513,127.1071],[37.50198,127.10996],[37.49778,127.09668],[37.5024,127.09705],[37.50259,127.09913],[37.50293,127.10082],[37.50442,127.10554],[37.50462,127.10607]],"석촌동"],
  [2,[[37.5086,127.10391],[37.50522,127.10702],[37.50472,127.10601],[37.50452,127.10549],[37.50304,127.10078],[37.50287,127.10009],[37.5027,127.09909],[37.50251,127.09705],[37.50649,127.09736],[37.50638,127.09857],[37.5065,127.09941],[37.50671,127.10016],[37.50709,127.1011],[37.508,127.10302]],"석촌동"],
  [2,[[37.50535,127.10726],[37.50886,127.10405],[37.51201,127.10808],[37.51541,127.10664],[37.51716,127.11176],[37.51753,127.11265],[37.51742,127.11282],[37.51632,127.11586],[37.50915,127.11143],[37.50761,127.11026],[37.50654,127.10912],[37.50588,127.10817]],"방이동"],
  [2,[[37.51107,127.10171],[37.51031,127.10011],[37.50995,127.09882],[37.50993,127.0975],[37.51022,127.09312],[37.5075,127.0908],[37.50753,127.09066],[37.51029,127.09302],[37.51184,127.09251],[37.51217,127.09569],[37.51295,127.09911],[37.51319,127.1]],"잠실동"],
  [2,[[37.51107,127.10171],[37.50869,127.10383],[37.50809,127.10295],[37.50768,127.10213],[37.50681,127.1001],[37.50661,127.09937],[37.50649,127.09855],[37.5066,127.09736],[37.50993,127.09756],[37.50992,127.09851],[37.51003,127.09916],[37.51031,127.10011]],"잠실동"],
  [2,[[37.50886,127.10405],[37.51119,127.10198],[37.51368,127.10735],[37.51201,127.10808]],"신천동"],
  [2,[[37.51129,127.10191],[37.51328,127.10031],[37.51541,127.10664],[37.51379,127.10731]],"신천동"],
  [2,[[37.533,127.12142],[37.53076,127.12067],[37.53019,127.12043],[37.52797,127.11911],[37.52146,127.13384],[37.51992,127.13325],[37.51939,127.13297],[37.51187,127.12798],[37.51182,127.12809],[37.50475,127.12371],[37.50481,127.12361],[37.50491,127.12367],[37.50544,127.12261],[37.5078,127.11679],[37.51451,127.12095],[37.51742,127.11282],[37.51753,127.11265],[37.51716,127.11176],[37.51328,127.10031],[37.51338,127.10023],[37.51726,127.1117],[37.51748,127.11232],[37.51764,127.11261],[37.51788,127.11281],[37.52562,127.1176],[37.52976,127.12008],[37.53027,127.12035],[37.53303,127.12134]],"방이동"],
  [2,[[37.51926,127.09531],[37.51329,127.09993],[37.51305,127.09907],[37.51228,127.09567],[37.51195,127.0926],[37.51705,127.09074],[37.51671,127.0891],[37.51652,127.08791],[37.51622,127.08438],[37.51173,127.08549],[37.51197,127.07895],[37.51194,127.07838],[37.51623,127.07734],[37.51715,127.07761],[37.51685,127.07908],[37.51673,127.08004],[37.51663,127.08178],[37.51666,127.084],[37.51675,127.08539],[37.51692,127.0874],[37.51706,127.08834],[37.51744,127.09006],[37.51858,127.09362],[37.51901,127.09479]],"잠실동"],
  [2,[[37.51338,127.10023],[37.51599,127.09825],[37.51855,127.10486],[37.51551,127.10658]],"신천동"],
  [2,[[37.51609,127.09817],[37.51939,127.09559],[37.52182,127.09993],[37.52325,127.10226],[37.52379,127.10306],[37.5264,127.10607],[37.52779,127.10751],[37.52915,127.10881],[37.52895,127.10904],[37.52563,127.10602],[37.52546,127.10603],[37.52539,127.10609],[37.52471,127.10715],[37.52472,127.11645],[37.52532,127.11741],[37.52022,127.11425],[37.51884,127.10531]],"신천동"],
  [2,[[37.51939,127.09559],[37.5197,127.09534],[37.52032,127.09651],[37.52362,127.10204],[37.52423,127.1029],[37.52535,127.10433],[37.52688,127.10607],[37.52862,127.10782],[37.52894,127.10811],[37.52948,127.10848],[37.53042,127.10896],[37.53268,127.1096],[37.53374,127.10998],[37.53482,127.11064],[37.53561,127.11136],[37.54067,127.11751],[37.54124,127.11814],[37.54115,127.11846],[37.54032,127.11756],[37.53564,127.11193],[37.53493,127.11123],[37.53415,127.11072],[37.53375,127.1105],[37.53336,127.11036],[37.53291,127.11025],[37.53048,127.10992],[37.53021,127.1098],[37.53,127.10966],[37.52712,127.10684],[37.5257,127.10527],[37.52363,127.10284],[37.52182,127.09993],[37.5196,127.09602]],"풍납동"],
  [2,[[37.51807,127.07038],[37.5182,127.0718],[37.51817,127.07208],[37.51717,127.07748],[37.51623,127.07719],[37.51193,127.07825],[37.51067,127.07071],[37.51694,127.06972],[37.5179,127.06965],[37.5181,127.06967]],"잠실동"],
  [2,[[37.53,127.10966],[37.53048,127.10992],[37.53291,127.11025],[37.53336,127.11036],[37.53375,127.1105],[37.53415,127.11072],[37.53493,127.11123],[37.53564,127.11193],[37.54032,127.11756],[37.54105,127.11836],[37.54091,127.11888],[37.54056,127.11969],[37.53915,127.12194],[37.53863,127.12336],[37.53313,127.12138],[37.5356,127.11278],[37.53498,127.11204],[37.53436,127.11153],[37.53409,127.11138],[37.53364,127.11116],[37.53293,127.11092],[37.53057,127.1106],[37.5303,127.11051],[37.53011,127.11042],[37.52994,127.11026],[37.52896,127.10922],[37.52924,127.1089]],"풍납동"],
  [2,[[37.48435,127.12628],[37.48506,127.12626],[37.48596,127.12655],[37.48624,127.1267],[37.48635,127.12789],[37.48656,127.12864],[37.48675,127.12906],[37.48716,127.12977],[37.48824,127.13099],[37.48681,127.13309],[37.48339,127.12914],[37.48316,127.12867],[37.483,127.12809],[37.48287,127.12647]],"문정동"],
  [2,[[37.48745,127.12994],[37.48704,127.12937],[37.48653,127.12821],[37.48641,127.12761],[37.48636,127.12675],[37.48993,127.12844],[37.4883,127.13089]],"문정동"],
  [2,[[37.49308,127.15238],[37.49282,127.15129],[37.4931,127.14445],[37.4979,127.14658],[37.49548,127.15012],[37.49465,127.15108]],"거여동"],
  [2,[[37.49313,127.14433],[37.49567,127.13946],[37.49644,127.13999],[37.50094,127.14221],[37.49798,127.14647]],"거여동"],
  [2,[[37.5003,127.12657],[37.49666,127.12482],[37.49605,127.12443],[37.49582,127.12423],[37.49505,127.1233],[37.50028,127.11884],[37.50067,127.11946],[37.50197,127.12124],[37.50297,127.12241],[37.50378,127.1231],[37.50475,127.12371],[37.50407,127.12491],[37.50199,127.12806],[37.50086,127.12699]],"가락동"],
  [2,[[37.49571,127.13938],[37.49846,127.13427],[37.49867,127.13462],[37.50069,127.13693],[37.50095,127.13716],[37.5015,127.13755],[37.50193,127.13778],[37.50342,127.13835],[37.50303,127.13923],[37.50099,127.14214],[37.49649,127.13992],[37.49605,127.13966]],"오금동"],
  [2,[[37.50031,127.13078],[37.50201,127.12825],[37.50572,127.13177],[37.50347,127.13823],[37.50196,127.13766],[37.50125,127.13724],[37.50076,127.13682],[37.49874,127.13453],[37.49852,127.13416]],"오금동"],
  [2,[[37.50038,127.11876],[37.50337,127.11623],[37.50445,127.11461],[37.50508,127.11511],[37.50772,127.11673],[37.50535,127.12254],[37.50481,127.12361],[37.50384,127.12299],[37.50304,127.1223],[37.50205,127.12114],[37.50075,127.11937]],"송파동"],
  [2,[[37.50257,127.09547],[37.50273,127.09427],[37.50289,127.09348],[37.50439,127.08813],[37.5075,127.0908],[37.50651,127.09722],[37.50251,127.09691]],"삼전동"],
  [2,[[37.50416,127.12499],[37.50485,127.12378],[37.50857,127.12605],[37.50705,127.12961],[37.50576,127.13165],[37.50208,127.12814]],"오금동"],
  [2,[[37.50357,127.13827],[37.50581,127.13184],[37.50924,127.13408],[37.50701,127.13959]],"오금동"],
  [2,[[37.50442,127.08801],[37.50682,127.07957],[37.51183,127.0784],[37.51187,127.07895],[37.51162,127.08552],[37.51024,127.08591],[37.5098,127.0861],[37.50944,127.08632],[37.50885,127.08683],[37.50857,127.08719],[37.50808,127.08808],[37.50775,127.08932],[37.50753,127.09066]],"잠실동"],
  [2,[[37.50662,127.09722],[37.50721,127.09339],[37.50759,127.09088],[37.51022,127.09312],[37.50993,127.09743]],"잠실동"],
  [2,[[37.50714,127.12968],[37.50866,127.12611],[37.51172,127.12803],[37.50929,127.13395],[37.50586,127.13173]],"오금동"],
  [2,[[37.51941,127.13821],[37.51701,127.14377],[37.5156,127.14319],[37.51559,127.14264],[37.51566,127.14185],[37.51561,127.14172],[37.51555,127.1412],[37.5156,127.14063],[37.51505,127.14123],[37.5149,127.14169],[37.51434,127.14266],[37.51246,127.14188],[37.51241,127.14146],[37.51216,127.1413],[37.51168,127.14126],[37.51113,127.14112],[37.51105,127.14124],[37.51092,127.14124],[37.51068,127.14113],[37.51041,127.14096],[37.51023,127.14036],[37.51012,127.14038],[37.50986,127.14026],[37.50959,127.14026],[37.50925,127.14019],[37.50853,127.13995],[37.50853,127.14003],[37.50842,127.14019],[37.50712,127.13964],[37.51182,127.12809],[37.51934,127.1331],[37.51988,127.13338],[37.52132,127.13393],[37.51945,127.13819]],"방이동"],
  [2,[[37.50761,127.09073],[37.50798,127.08873],[37.50818,127.08815],[37.50865,127.08728],[37.50892,127.08693],[37.50949,127.08643],[37.50984,127.08622],[37.51027,127.08605],[37.51162,127.08566],[37.5115,127.08846],[37.51184,127.09251],[37.51029,127.09302]],"잠실동"],
  [2,[[37.50785,127.11667],[37.51033,127.1123],[37.51628,127.11599],[37.51455,127.12083]],"방이동"],
  [2,[[37.51194,127.09248],[37.51161,127.08846],[37.51173,127.08563],[37.51623,127.08453],[37.51652,127.08791],[37.51702,127.0906]],"잠실동"],
  [2,[[37.51726,127.1117],[37.51555,127.1067],[37.5186,127.10498],[37.51874,127.10536],[37.52009,127.11417],[37.51788,127.11281],[37.51764,127.11261],[37.51748,127.11232]],"신천동"],
  [2,[[37.52568,127.11763],[37.52532,127.11741],[37.52472,127.11645],[37.52471,127.10715],[37.52539,127.10609],[37.52546,127.10603],[37.52563,127.10602],[37.52895,127.10904],[37.52887,127.10913],[37.52896,127.10922],[37.52837,127.10994],[37.52815,127.1103],[37.52753,127.11165],[37.52738,127.1121],[37.52726,127.11271],[37.52715,127.11396],[37.52704,127.11445]],"풍납동"],
  [2,[[37.52689,127.11487],[37.52715,127.11396],[37.52726,127.11271],[37.52738,127.1121],[37.52753,127.11165],[37.52815,127.1103],[37.52837,127.10994],[37.52896,127.10922],[37.53011,127.11042],[37.53057,127.1106],[37.5316,127.11074],[37.52795,127.119],[37.52568,127.11763]],"풍납동"],
  [2,[[37.53027,127.12035],[37.52804,127.11906],[37.53171,127.11076],[37.53293,127.11092],[37.53364,127.11116],[37.53436,127.11153],[37.53498,127.11204],[37.53553,127.1127],[37.53544,127.11287],[37.53303,127.12134]],"풍납동"]
];
const selectedRoadBlocks = new Set();
let appliedRoadBlocks = new Set();
let syncAreaButtons;

function clearMapArea() {
  selectedRoadBlocks.clear();
  appliedRoadBlocks.clear();
  syncAreaButtons?.();
}

function setupMapArea() {
  const maps = kakao.maps;
  const tools = $('mapAreaTools');
  const hint = element('p');
  hint.setAttribute('role','status');
  hint.style.cssText = 'margin:0;font-size:.875rem';
  const search = element('button','선택지 검색','primary');
  search.type = 'button';
  search.onclick = () => {
    appliedRoadBlocks = new Set(selectedRoadBlocks);
    syncAreaButtons();
    render();
    $('count').scrollIntoView({block:'center'});
  };
  const clear = element('button','선택지 초기화');
  clear.type = 'button';
  clear.onclick = () => { clearMapArea(); render(); };
  tools.style.marginBottom = '8px';
  tools.append(search,clear,hint);
  tools.hidden = false;
  const palette = ['#397c62','#92712d','#526caf'];
  const neighborhoodPalette = [
    '#238470','#7653a5','#b86535','#376aba','#a64172','#557d34','#995149',
    '#247f97','#8c6260','#5864a7','#a25f1e','#4b7d72','#754b85','#64792b',
    '#325e82','#a74d55','#516c9b','#438342','#9a5486','#97672e','#267f82',
  ];
  const neighborhoodColors = new Map(Object.values(districts).flat()
    .map((name,index) => [name,neighborhoodPalette[index]]));
  const overlays = roadBlocks.map(([district,points,neighborhood], index) => {
    const base = palette[district];
    const polygon = new maps.Polygon({
      path:points.map(point => new maps.LatLng(...point)),
      strokeWeight:1, strokeColor:base, strokeOpacity:.55,
      fillColor:base, fillOpacity:.14,
    });
    polygon.setMap(kakaoMap);
    let hovered = false;
    const update = () => {
      const active = selectedRoadBlocks.has(index);
      const neighborhoodSelected = selectedNeighborhoods.has(neighborhood);
      const muted = selectedNeighborhoods.size > 0 && !neighborhoodSelected;
      const color = neighborhoodSelected ? neighborhoodColors.get(neighborhood) : base;
      polygon.setOptions({
        strokeColor:active ? '#37205d' : color,
        fillColor:active && !neighborhoodSelected ? '#6941a5' : color,
        strokeWeight:active ? 3 : hovered || neighborhoodSelected ? 2 : 1,
        strokeOpacity:active || hovered || neighborhoodSelected ? .95 : muted ? .17 : .55,
        fillOpacity:active ? .55 : hovered ? .36 : neighborhoodSelected ? .40 : muted ? .035 : .14,
      });
    };
    maps.event.addListener(polygon,'mouseover',() => { hovered = true; update(); });
    maps.event.addListener(polygon,'mouseout',() => { hovered = false; update(); });
    maps.event.addListener(polygon,'click',() => {
      maps.event.preventMap();
      if (selectedRoadBlocks.has(index)) selectedRoadBlocks.delete(index);
      else selectedRoadBlocks.add(index);
      syncAreaButtons();
    });
    return update;
  });
  syncAreaButtons = () => {
    overlays.forEach(update => update());
    const count = selectedRoadBlocks.size;
    const pending = count !== appliedRoadBlocks.size ||
      [...selectedRoadBlocks].some(index => !appliedRoadBlocks.has(index));
    search.disabled = !count;
    clear.disabled = !count && !appliedRoadBlocks.size;
    if (!count) {
      hint.textContent = appliedRoadBlocks.size
        ? '이전 검색 결과를 표시 중입니다. 전체 매물은 선택지 초기화를 누르세요.'
        : '지도에서 색칠된 구역을 선택하세요.';
    } else {
      hint.textContent = count + '개 구역 선택 · ' +
        (pending ? '선택지 검색을 눌러 매물을 보세요.' : '검색에 적용됨');
    }
  };
  syncAreaButtons();
}

function withinMapArea(lat,lng,district) {
  if (!appliedRoadBlocks.size) return true;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  for (const index of appliedRoadBlocks) {
    const [districtIndex,points] = roadBlocks[index];
    if (roadDistricts[districtIndex] === district && withinRoadBlock(lat,lng,points)) return true;
  }
  return false;
}

function withinRoadBlock(lat,lng,points) {
  let inside = false;
  for (let i=0,j=points.length-1; i<points.length; j=i++) {
    const [y1,x1] = points[j], [y2,x2] = points[i];
    const dx = x2-x1, dy = y2-y1;
    const cross = dx*(lat-y1)-dy*(lng-x1);
    if (Math.abs(cross) <= 1e-9*Math.hypot(dx,dy) &&
        lng >= Math.min(x1,x2)-1e-9 && lng <= Math.max(x1,x2)+1e-9 &&
        lat >= Math.min(y1,y2)-1e-9 && lat <= Math.max(y1,y2)+1e-9) return true;
    if ((y1>lat) !== (y2>lat) && lng < x1+dx*(lat-y1)/dy) inside = !inside;
  }
  return inside;
}

async function startKakaoMap() {
  if (!(await loadKakaoSdk())) return false;
  try {
    $('listingMap').style.touchAction = 'none';
    kakaoMap = new kakao.maps.Map($('listingMap'),{center:new kakao.maps.LatLng(...center),level:6,scrollwheel:kakaoTouchZoom});
    kakaoMap.addControl(new kakao.maps.ZoomControl(),kakao.maps.ControlPosition.RIGHT);
    return true;
  } catch { kakaoMap = undefined; $('listingMap').replaceChildren(); return false; }
}
function markerPrice(record) {
  if (hasRent(record.deal)) return record.deal + ' ' + money(record.rent);
  return quote(record);
}
function renderKakao(groups,positions,focus,zoom,refocus) {
  const maps = kakao.maps;
  kakaoPopup?.close();
  kakaoPins.forEach(pin => pin.setMap(null));
  kakaoPins = groups.map(group => {
    const [first] = group;
    const position = new maps.LatLng(first.lat,first.lng);
    if (group.length === 1) {
      const directLink = link(markerPrice(first),listingHref(first),'listing-map-pin');
      directLink.setAttribute('aria-label',first.title + ' 상세 보기 · ' + quote(first));
      directLink.style.textDecoration = 'none';
      return new maps.CustomOverlay({map:kakaoMap,position,content:directLink,yAnchor:1.15,clickable:true});
    }
    const button = element('button',group.length + '개 매물','listing-map-pin');
    button.type = 'button';
    button.addEventListener('click',() => {
      kakaoPopup?.close();
      const popup = element('div',null,'listing-pin-group');
      popup.append(...group.map(popupFor));
      kakaoPopup = new maps.InfoWindow({position,content:popup,removable:true});
      kakaoPopup.open(kakaoMap);
    });
    return new maps.CustomOverlay({map:kakaoMap,position,content:button,yAnchor:1.15,clickable:true});
  });
  if (!refocus) return;
  if (positions.length > 1) {
    const bounds = new maps.LatLngBounds();
    positions.forEach(point => bounds.extend(new maps.LatLng(...point)));
    kakaoMap.setBounds(bounds,38,38,38,38);
    if (kakaoMap.getLevel() < 3) kakaoMap.setLevel(3);
  } else {
    kakaoMap.setCenter(new maps.LatLng(...focus));
    kakaoMap.setLevel(18 - zoom);
  }
}
function renderMap(records) {
  if (!publicMap && !naverMap && !kakaoMap) return;
  const groups = mapGroups(records);
  const positions = groups.map(([first]) => [first.lat,first.lng]);
  const district = selectedDistricts.size === 1 ? selectedDistricts.values().next().value : '';
  const neighborhoods = [...selectedNeighborhoods];
  const fitKey = JSON.stringify([[...selectedDistricts],neighborhoods,...positions]);
  const refocus = !appliedRoadBlocks.size && fitKey !== lastFit;
  lastFit = fitKey;
  if (kakaoMap) {
    const viewPoints = refocus && neighborhoods.length
      ? positions.concat(roadBlocks.filter(([, ,name]) => selectedNeighborhoods.has(name)).flatMap(([,points]) => points))
      : positions;
    renderKakao(groups,viewPoints,positions[0] || districtViews[district] || center,positions.length ? 15 : district ? 13 : 12,refocus);
    return;
  }
  if (publicMap) pins.clearLayers();
  else {
    naverPopup?.close();
    naverPins.forEach(pin => pin.setMap(null));
    naverPins = [];
  }
  for (const group of groups) {
    const [first] = group;
    const caption = group.length > 1 ? group.length + '개 매물' : markerPrice(first);
    const badge = element('span',caption,'listing-map-pin');
    const popup = element('div',null,'listing-pin-group');
    popup.append(...group.map(popupFor));
    if (publicMap) {
      const icon = L.divIcon({className:'listing-pin-wrap',html:badge.outerHTML,iconSize:[120,28],iconAnchor:[60,24]});
      const pin = L.marker([first.lat,first.lng],{icon,title:caption}).addTo(pins);
      if (group.length === 1) pin.on('click',() => location.assign(listingHref(first)));
      else pin.bindPopup(popup);
    } else {
      const maps = naver.maps;
      const pin = new maps.Marker({map:naverMap,position:new maps.LatLng(first.lat,first.lng),title:caption,icon:{content:badge.outerHTML,anchor:new maps.Point(55,28)}});
      maps.Event.addListener(pin,'click',() => {
        if (group.length === 1) { location.assign(listingHref(first)); return; }
        naverPopup?.close();
        naverPopup = new maps.InfoWindow({content:popup});
        naverPopup.open(naverMap,pin);
      });
      naverPins.push(pin);
    }
  }
  if (!refocus) return;
  const focus = positions[0] || districtViews[district] || center;
  const zoom = positions.length ? 15 : district ? 13 : 12;
  if (publicMap) {
    if (positions.length > 1) publicMap.fitBounds(positions,{padding:[38,38],maxZoom:15});
    else publicMap.setView(focus,zoom);
  } else {
    const maps = naver.maps;
    if (positions.length > 1) {
      const bounds = new maps.LatLngBounds();
      positions.forEach(position => bounds.extend(new maps.LatLng(...position)));
      naverMap.fitBounds(bounds);
      if (naverMap.getZoom() > 15) naverMap.setZoom(15);
    } else {
      naverMap.setCenter(new maps.LatLng(...focus));
      naverMap.setZoom(zoom);
    }
  }
}
async function startPublicMap() {
  if (await startKakaoMap()) {
    $('mapProvider').textContent = '카카오맵';
    setupMapArea();
    render();
    return;
  }
  if (await loadNaver()) {
    try {
      const maps = naver.maps;
      naverMap = new maps.Map('listingMap',{center:new maps.LatLng(...center),zoom:12,zoomControl:true,scrollWheel:false});
      $('mapProvider').textContent = '네이버 지도';
      render();
      return;
    } catch { naverMap = undefined; $('listingMap').replaceChildren(); }
  }
  if (window.L) {
    publicMap = createMap('listingMap');
    pins = L.layerGroup().addTo(publicMap);
    $('mapProvider').textContent = 'OpenStreetMap';
    render();
  } else $('mapProvider').textContent = '지도 연결을 확인해 주세요.';
}
function markLocation(recenter) {
  if (!adminMap) return;
  if (marker) marker.remove();
  const lat=field('lat'), lng=field('lng');
  if (!lat.value || !lng.value || !lat.validity.valid || !lng.validity.valid) return;
  const point=[Number(lat.value),Number(lng.value)];
  marker=L.circleMarker(point,{radius:9,color:'#12644e'}).addTo(adminMap);
  if (recenter) adminMap.setView(point,15);
}
function openEditor() {
  $('adminDialog').showModal();
  if (!window.L) { $('editMap').textContent='지도 연결을 확인하거나 좌표를 입력해 주세요.'; return; }
  if (!adminMap) {
    adminMap=createMap('editMap');
    adminMap.on('click',({latlng})=>{
      field('lat').value=latlng.lat.toFixed(6);
      field('lng').value=latlng.lng.toFixed(6);
      markLocation(false);
    });
  }
  requestAnimationFrame(()=>adminMap.invalidateSize());
}
function render() {
  const q = $('q').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const cap = (id,value) => !$(id).value || (value !== null && value <= Number($(id).value));
  const kinds = checkedValues(kindChoices);
  const features = checkedValues(featureChoices);
  const result = rows.filter(r =>
    withinMapArea(r.lat,r.lng,r.district) &&
    (!kinds.length || kinds.includes(r.category) || kinds.includes(r.subtype)) &&
    features.every(feature => r.options?.includes(feature)) &&
    (!minRent.value || (hasRent(r.deal) && r.rent >= Number(minRent.value))) &&
    (!selectedNeighborhoods.size || selectedNeighborhoods.has(r.neighborhood)) &&
    (!selectedDistricts.size || selectedDistricts.has(r.district)) &&
    (!$('deal').value || r.deal === $('deal').value) &&
    q.every(word => [r.title,r.district,r.neighborhood,r.station,r.category].join(' ').toLowerCase().includes(word)) &&
    cap('budget',r.price) && cap('rent',hasRent(r.deal) ? r.rent : null) && cap('fee',r.fee)
  );
  renderMap(result);
  const sort = $('sort').value;
  if (sort === 'price') result.sort((a,b) => a.price - b.price);
  if (sort === 'rent' || sort === 'rentDesc') result.sort((a,b) => {
    if (a.rent == null || b.rent == null) return Number(a.rent == null) - Number(b.rent == null);
    return sort === 'rent' ? a.rent - b.rent : b.rent - a.rent;
  });
  if (sort === 'moveIn' || sort === 'moveInDesc') result.sort((a,b) => {
    if (!a.moveIn || !b.moveIn) return Number(!a.moveIn) - Number(!b.moveIn);
    return sort === 'moveIn' ? a.moveIn.localeCompare(b.moveIn) : b.moveIn.localeCompare(a.moveIn);
  });
  if (sort === 'area') result.sort((a,b) => b.area - a.area);
  $('count').textContent = '매물 ' + result.length + '개';
  $('list').replaceChildren(...result.map(r => {
    const a = link('', listingHref(r),'card');
    const box = element('div',null,'pad');
    box.append(element('div',quote(r),'price'),element('div',r.title),element('div',info(r),'meta'));
    if (r.moveIn) box.append(element('div','입주 가능일 ' + r.moveIn,'meta'));
    if (r.subtype) box.append(element('div',r.subtype,'meta'));
    const monthly = totalMonthlyCost(r);
    if (monthly) box.append(element('div','월세+관리비 ' + monthly,'meta'));
    else if (r.fee !== null) box.append(element('div','관리비 ' + money(r.fee),'meta'));
    a.append(cover('/api/photos/' + r.id + '/0',r.title + ' 대표 사진'),box);
    return a;
  }));
  if (!result.length) $('list').append(element('p',rows.length ? '검색 조건에 맞는 매물이 없습니다.' : '현재 공개된 매물이 없습니다.','empty'));
}
async function load() {
  try { rows = await api('/api/listings'); render(); }
  catch (e) { $('count').textContent = '매물 조회 실패'; $('list').replaceChildren(element('p',e.message,'empty')); }
}
function detailRoadview(record, toggle) {
  const panel = element('div');
  panel.id = 'detailRoadview';
  toggle.setAttribute('aria-controls',panel.id);
  toggle.setAttribute('aria-expanded','true');
  panel.style.padding = '0 16px 16px';
  const message = element('p');
  message.setAttribute('role','status');
  const viewer = element('div');
  viewer.setAttribute('aria-label','매물 위치 카카오 로드뷰');
  viewer.style.cssText = 'position:relative;height:clamp(250px,48svh,420px);overflow:hidden';
  viewer.hidden = true;
  panel.append(message,viewer);
  let roadview;
  let loading = false;
  const unavailable = () => {
    loading = false;
    viewer.hidden = true;
    viewer.replaceChildren();
    roadview = undefined;
    message.hidden = false;
    message.textContent = '이 위치의 로드뷰를 불러올 수 없습니다. 위의 카카오맵 링크에서 위치를 확인해 주세요.';
  };
  async function openRoadview() {
    if (panel.hidden || loading) return;
    if (roadview) { roadview.relayout(); return; }
    loading = true;
    message.hidden = false;
    message.textContent = '로드뷰를 불러오는 중입니다.';
    let timer;
    try {
      if (!(await loadKakaoSdk()) || !window.kakao?.maps?.RoadviewClient) { unavailable(); return; }
      const position = new kakao.maps.LatLng(record.lat,record.lng);
      const client = new kakao.maps.RoadviewClient();
      timer = setTimeout(unavailable,12000);
      client.getNearestPanoId(position,50,panoId => {
        if (!loading) return;
        if (!panoId) { clearTimeout(timer); unavailable(); return; }
        try {
          viewer.hidden = false;
          roadview = new kakao.maps.Roadview(viewer);
          kakao.maps.event.addListener(roadview,'init',() => {
            clearTimeout(timer);
            loading = false;
            message.textContent = '';
            message.hidden = true;
          });
          roadview.setPanoId(panoId,position);
        } catch { clearTimeout(timer); unavailable(); }
      });
    } catch { clearTimeout(timer); unavailable(); }
  }
  toggle.addEventListener('click',() => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    if (!panel.hidden) openRoadview();
  });
  requestAnimationFrame(openRoadview);
  return panel;
}

async function showDetailMap(record, container) {
  const point = [record.lat,record.lng];
  if (await loadKakaoSdk()) {
    try {
      const position = new kakao.maps.LatLng(...point);
      container.style.touchAction = 'none';
      const map = new kakao.maps.Map(container,{center:position,level:3,scrollwheel:kakaoTouchZoom});
      new kakao.maps.Marker({map,position,title:record.title});
      return;
    } catch { container.replaceChildren(); }
  }
  if (window.L) {
    const map = createMap(container.id).setView(point,16);
    L.marker(point,{title:record.title}).addTo(map);
  } else container.textContent = '아래 지도 링크에서 매물 위치를 확인할 수 있습니다.';
}
function totalMonthlyCost(record) {
  if (!hasRent(record.deal) || !Number.isFinite(record.rent) || !Number.isFinite(record.fee)) return '';
  return money(Math.round((record.rent + record.fee) * 100) / 100);
}
function detailTable(rows) {
  const table = element('table',null,'detail-table');
  const body = element('tbody');
  for (const [label,value] of rows) {
    if (value == null || value === '') continue;
    const row = element('tr');
    const key = element('th',label);
    key.scope = 'row';
    const cell = element('td');
    if (typeof value === 'string') cell.textContent = value;
    else cell.append(value);
    row.append(key,cell);
    body.append(row);
  }
  table.append(body);
  return table;
}
function detailPhotos(record) {
  const section = element('section',null,'detail-section');
  const heading = element('h2','사진정보');
  const phone = link('(010-2592-1364)','tel:01025921364');
  phone.setAttribute('aria-label','010-2592-1364 전화걸기');
  heading.append(phone);
  section.append(heading);
  if (!record.photoCount) {
    section.append(element('p','등록된 사진이 없습니다.','detail-copy'));
    return section;
  }
  const frame = element('div',null,'detail-photo-frame');
  const photo = element('img');
  const count = element('span',null,'detail-photo-count');
  count.setAttribute('aria-live','polite');
  let active = 0;
  function show(index) {
    active = (index + record.photoCount) % record.photoCount;
    photo.src = '/api/photos/' + encodeURIComponent(record.id) + '/' + active;
    photo.alt = record.title + ' 사진 ' + (active + 1);
    count.textContent = (active + 1) + ' / ' + record.photoCount;
  }
  frame.append(photo,count);
  if (record.photoCount > 1) {
    for (const [direction,text,label] of [[-1,'‹','이전 사진'],[1,'›','다음 사진']]) {
      const control = element('button',text,direction < 0 ? 'detail-photo-prev' : 'detail-photo-next');
      control.type = 'button';
      control.setAttribute('aria-label',label);
      control.onclick = () => show(active + direction);
      frame.append(control);
    }
  }
  show(0);
  section.append(frame);
  return section;
}
async function detail(id) {
  $('home').hidden = true;
  const root = $('detail');
  root.hidden = false;
  root.append(link('전체 매물','/','button back'));
  try {
    const r = await api('/api/listings/' + encodeURIComponent(id));
    const gallery = detailPhotos(r);
    const basic = element('section',null,'detail-section');
    const prices = element('div',null,'detail-prices');
    prices.append(element('span',(r.deal === '매매' ? '매매가 ' : '보증금 ') + money(r.price)));
    if (Number.isFinite(r.rent)) prices.append(element('span','월세 ' + money(r.rent)));
    if (Number.isFinite(r.fee)) prices.append(element('span','관리비 ' + money(r.fee)));
    const options = (r.options || []).map(option => optionNames[option]).filter(Boolean);
    const formatArea = area => Number.isFinite(area) ? area + ' m² (' + Math.round(area / 3.3058 * 10) / 10 + '평)' : '';
    const [year,month] = (r.completedMonth || '').split('-');
    const floorInfo = [r.totalFloors ? '전체 ' + r.totalFloors + '층' : '',r.floor].filter(Boolean).join(' 중 ');
    const roomInfo = [r.rooms == null ? '' : '방 ' + r.rooms + '개',r.bathrooms == null ? '' : '화장실 ' + r.bathrooms + '개'].filter(Boolean).join(' / ');
    basic.append(element('h2','기본정보'),detailTable([
      ['구분',[r.subtype || r.category,r.deal].filter(Boolean).join(' · ')],
      ['소재지',[r.district,r.neighborhood].filter(Boolean).join(' ')],
      ['준공연월',year && month ? year + '년 ' + Number(month) + '월' : ''],
      ['공급면적',formatArea(r.supplyArea)], ['전용면적',formatArea(r.area)], ['가격',prices], ['월세+관리비',totalMonthlyCost(r)],
      ['엘리베이터 유무',r.elevator || (r.options?.includes('elevator') ? '있음' : '')], ['층정보',floorInfo],
      ['방 / 화장실',roomInfo], ['거실 크기',r.livingSize], ['주차',r.parking], ['인근 역',r.station],
      ['입주 가능일',r.moveIn ? element('span',r.moveIn,'detail-prices') : (r.options?.includes('vacant') ? '공실' : '')],
      ['옵션',options.join(' · ')]
    ]));
    const mapSection = element('section',null,'detail-section');
    mapSection.append(element('h2','위치 정보'));
    const mapActions = element('div',null,'actions');
    const hasLocation = Number.isFinite(r.lat) && Number.isFinite(r.lng);
    const roadviewToggle = element('button','로드뷰 보기','button');
    roadviewToggle.type = 'button';
    if (hasLocation) {
      mapActions.style.cssText = 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px';
      mapActions.append(roadviewToggle);
    }
    const mapCanvas = element('div');
    mapCanvas.id = 'detailMap';
    mapCanvas.setAttribute('aria-label','매물 위치 지도');
    mapCanvas.style.cssText = 'height:280px;overflow:hidden';
    if (hasLocation) mapSection.append(mapCanvas);
    else mapSection.append(element('p','등록된 지도 위치가 없습니다.'));
    mapSection.append(mapActions);
    const map = link(hasLocation ? '카카오맵' : '카카오맵에서 동네 보기',hasLocation ? 'https://map.kakao.com/link/map/' + encodeURIComponent(r.title) + ',' + r.lat + ',' + r.lng : 'https://map.kakao.com/?q=' + encodeURIComponent('서울 ' + r.district + ' ' + r.neighborhood),'button');
    if (hasLocation) map.setAttribute('aria-label','카카오맵에서 위치 보기');
    map.target = '_blank'; map.rel = 'noopener noreferrer'; mapActions.append(map);
    if (hasLocation) {
      const destination = new URL('https://www.google.com/maps/dir/');
      destination.searchParams.set('api', '1');
      destination.searchParams.set('destination', r.lat + ',' + r.lng);
      const directions = link('구글 지도', destination.href, 'button');
      directions.setAttribute('aria-label','구글 지도에서 길찾기');
      directions.target = '_blank';
      directions.rel = 'noopener noreferrer';
      mapActions.append(directions);
      for (const action of mapActions.children) {
        action.style.cssText = 'display:grid;place-items:center;min-width:0;min-height:44px;padding:4px 2px;text-align:center;font-size:clamp(.75rem,3.2vw,.95rem);white-space:nowrap';
      }
      mapSection.append(detailRoadview(r,roadviewToggle));
    }
    const description = element('section',null,'detail-section');
    description.append(element('h2','집 특징'),element('p',r.description || '등록된 설명이 없습니다.','detail-copy'));
    const contact = element('section',null,'detail-section');
    const actions = element('div',null,'actions');
    actions.append(link('전화걸기','tel:01025921364','button'),link('문자 보내기','sms:01025921364','button'),link('카카오톡 상담','https://open.kakao.com/o/sJ56Pf0i','button primary'));
    actions.style.cssText = 'display:grid;grid-template-columns:minmax(0, .85fr) minmax(0, 1fr) minmax(0, 1.17fr);gap:4px';
    for (const action of actions.children) {
      action.style.cssText = 'display:grid;place-items:center;min-width:0;min-height:44px;padding:4px 1px;text-align:center;font-size:clamp(.625rem,2.8vw,.9rem);white-space:nowrap';
    }
    contact.append(element('h2','담당자 정보'),detailTable([['담당자','강남하우징'],['전화번호','010-2592-1364'],['문의',actions]]));
    const article = element('article',null,'listing-detail');
    article.append(element('h1',r.title,'listing-heading'),gallery,basic,mapSection,description,contact);
    root.append(article);
    const style = element('style');
    style.textContent = "#detail .listing-detail{background:#fff;border-color:#d8e3ec;overflow:hidden}#detail .listing-heading{margin:0;padding:16px 18px;font-size:1.24rem;line-height:1.45;overflow-wrap:anywhere}#detail .detail-section{border-top:1px solid #d8e3ec}#detail .detail-section h2{margin:0;padding:11px 16px;font-size:1.04rem;background:#f0f5fb;color:#183a5b;border-inline-start:4px solid #326b94}#detail .detail-photo-frame{position:relative;background:#e9eff5;display:grid;place-items:center}#detail .detail-photo-frame img{display:block;width:100%;max-height:480px;aspect-ratio:16/10;object-fit:contain}#detail .detail-photo-frame button,#detail .detail-photo-count{position:absolute;background:#142943e6;color:white;border:0;border-radius:8px}#detail .detail-photo-frame button{top:50%;transform:translateY(-50%);font-size:1.6rem;width:42px;min-height:44px;padding:0}#detail .detail-photo-prev{left:9px}#detail .detail-photo-next{right:9px}#detail .detail-photo-count{bottom:9px;right:9px;padding:3px 8px;font-size:.8rem}#detail .detail-table{border-collapse:collapse;width:100%;font-size:.94rem}#detail .detail-table th,#detail .detail-table td{padding:10px 13px;text-align:left;border-top:1px solid #e2e9f0;vertical-align:middle;overflow-wrap:anywhere}#detail .detail-table th{width:31%;background:#f5f8fc;color:#274967}#detail .detail-prices{display:flex;gap:8px 16px;flex-wrap:wrap;color:#923b18;font-weight:750}#detail .detail-copy{padding:14px 16px;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}#detail .detail-section>.actions{padding:10px 14px}#detail .detail-table .actions{gap:5px}#detail .detail-table .button{padding:5px 8px;font-size:.87rem}#detail .detail-section #detailMap{width:100%}";
    document.head.append(style);
    if (hasLocation) showDetailMap(r,mapCanvas);
    document.title = r.title + ' | 강남하우징';
  } catch (e) { root.append(element('p',e.message,'empty')); }
}
$('search').onsubmit = e => { e.preventDefault(); render(); $('count').scrollIntoView({block:'center'}); };
for (const id of filters) $(id).oninput = render;
$('sort').onchange = render;
$('reset').onclick = () => {
  clearMapArea();
  for (const id of filters) $(id).value = '';
  minRent.value = '';
  for (const group of [kindChoices,featureChoices]) group.querySelectorAll('input').forEach(input => { input.checked = false; });
  category = '전체'; selectedNeighborhoods.clear(); selectedDistricts.clear(); $('sort').value = ''; categories(); render();
};
$('share').onclick = async () => {
  const url = new URL(location.pathname + location.search,location.origin).href;
  try {
    if (navigator.share) { await navigator.share({title:document.title,url}); return; }
    await navigator.clipboard.writeText(url);
    $('shareStatus').textContent = '링크가 복사됐습니다. 카카오톡이나 메신저에 붙여 넣으세요.';
  } catch (e) { if (e.name !== 'AbortError') prompt('이 링크를 복사해 공유하세요.',url); }
};
const auth = () => ({Authorization:'Bearer ' + $('key').value});
const notice = message => $('notice').textContent = message;
function updateDeal() {
  const monthly = hasRent(field('deal').value);
  $('editorPrice').firstChild.nodeValue = field('deal').value === '매매' ? '매매가(만원)' : '보증금(만원)';
  $('editorRent').hidden = !monthly;
  field('rent').disabled = !monthly;
}
const addressPanel = element('div',null,'wide');
const addressLabel = element('label','도로명 또는 지번 주소');
const addressInput = element('input');
addressInput.type = 'search';
addressInput.placeholder = '예: 서울 서초구 강남대로 221';
addressInput.maxLength = 180;
addressLabel.append(addressInput);
const addressButton = element('button','주소로 위치 찾기','button');
addressButton.type = 'button';
const addressResults = element('div',null,'actions');
addressResults.setAttribute('aria-label','주소 검색 결과');
const addressStatus = element('p');
addressStatus.setAttribute('role','status');
addressPanel.append(addressLabel,addressButton,addressStatus,addressResults);
$('editMap').before(addressPanel);
let addressSearchVersion = 0;
function clearAddressSearch() {
  addressSearchVersion++;
  addressButton.disabled = false;
  addressResults.replaceChildren();
  addressStatus.textContent = '';
}
addressInput.addEventListener('input',clearAddressSearch);
addressInput.addEventListener('keydown',event => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    addressButton.click();
  }
});
addressButton.onclick = async () => {
  const query = addressInput.value.trim();
  if (!query) { addressStatus.textContent = '건물 번호까지 주소를 입력해 주세요.'; return; }
  clearAddressSearch();
  const version = addressSearchVersion;
  addressButton.disabled = true;
  addressStatus.textContent = '주소를 찾는 중입니다.';
  const sdkReady = await loadKakaoSdk();
  if (version !== addressSearchVersion) return;
  if (!sdkReady || !window.kakao?.maps?.services?.Geocoder) {
    addressStatus.textContent = '주소 검색을 사용하려면 카카오맵 연결이 필요합니다. 지도에서 직접 위치를 선택할 수도 있습니다.';
    addressButton.disabled = false;
    return;
  }
  const geocoder = new kakao.maps.services.Geocoder();
  const timeout = setTimeout(() => {
    if (version !== addressSearchVersion) return;
    clearAddressSearch();
    addressStatus.textContent = '주소 검색 응답이 없습니다. 다시 시도해 주세요.';
  },10000);
  geocoder.addressSearch(query,(results,status) => {
    clearTimeout(timeout);
    if (version !== addressSearchVersion) return;
    addressButton.disabled = false;
    if (status !== kakao.maps.services.Status.OK || !results.length) {
      addressStatus.textContent = status === kakao.maps.services.Status.ZERO_RESULT ? '주소를 찾지 못했습니다. 도로명과 건물 번호를 확인해 주세요.' : '주소 검색에 실패했습니다. 카카오맵 설정을 확인해 주세요.';
      return;
    }
    const choices = results.filter(result => Number.isFinite(Number.parseFloat(result.y)) && Number.isFinite(Number.parseFloat(result.x)));
    const apply = result => {
      addressInput.value = result.road_address?.address_name || result.address_name;
      field('lat').value = Number(result.y).toFixed(6);
      field('lng').value = Number(result.x).toFixed(6);
      addressResults.replaceChildren();
      markLocation(true);
      addressStatus.textContent = '위치를 표시했습니다. 확인한 뒤 저장하세요.';
    };
    if (choices.length === 1) { apply(choices[0]); return; }
    addressStatus.textContent = choices.length ? '정확한 주소를 선택하세요.' : '사용할 수 있는 위치가 없습니다.';
    for (const result of choices) {
      const choice = element('button',result.road_address?.address_name || result.address_name,'button');
      choice.type = 'button';
      choice.onclick = () => apply(result);
      addressResults.append(choice);
    }
  });
};
function resetEditor() {
  addressInput.value = '';
  clearAddressSearch();
  editing = null; pictures = []; editor.reset();
  $('preview').replaceChildren(); $('formTitle').textContent = '새 매물 등록'; updateDeal(); markLocation(false);
}
field('deal').onchange = updateDeal;
$('newListing').onclick = resetEditor;
$('admin').onclick = openEditor;
field('lat').oninput = () => markLocation(false);
field('lng').oninput = () => markLocation(false);
$('adminDialog').onclose = () => { $('key').value = ''; $('loginForm').hidden = false; $('adminTools').hidden = true; $('managed').replaceChildren(); resetEditor(); notice(''); };
async function manage() {
  const listings = await api('/api/admin',{headers:auth()});
  $('managed').replaceChildren(...listings.map(r => {
    const row = element('div',null,'manage-row');
    const btn = element('button','수정');
    btn.onclick = () => {
      resetEditor(); editing = r.id;
      for (const [name,value] of Object.entries(r)) if (field(name)) field(name).value = value ?? '';
      adminOptions.querySelectorAll('input').forEach(input => { input.checked = r.options?.includes(input.value) || false; });
      $('formTitle').textContent = r.title + ' 수정'; updateDeal(); markLocation(true);
      $('preview').textContent = '기존 사진 ' + r.photoCount + '장 · 새 사진을 선택하면 교체됩니다.';
    };
    row.append(element('span',r.title + ' · ' + ({active:'공개',draft:'비공개',closed:'거래 완료'}[r.status])),btn);
    return row;
  }));
}
$('loginForm').onsubmit = async event => {
  event.preventDefault();
  try {
    await manage();
    $('loginForm').hidden = true;
    $('adminTools').hidden = false;
    notice('로그인했습니다.');
    requestAnimationFrame(() => adminMap?.invalidateSize());
  } catch (e) { notice(e.message); }
};
async function thumbnail(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 1400 / Math.max(bitmap.width,bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(bitmap.width * ratio)); canvas.height = Math.max(1,Math.round(bitmap.height * ratio));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.8);
  } finally { bitmap.close(); }
}
$('photos').onchange = async () => {
  const files = [...$('photos').files];
  pictures = [];
  $('preview').replaceChildren();
  if (files.length > 8) { $('photos').value = ''; notice('사진은 최대 8장까지 선택해 주세요.'); return; }
  $('save').disabled = true;
  try {
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) throw new Error('사진 한 장은 25MB 이하로 선택해 주세요.');
      pictures.push(await thumbnail(file));
    }
    $('preview').replaceChildren(...pictures.map((p,i) => cover(p,'선택한 사진 ' + (i+1))));
    notice('');
  } catch (e) { pictures = []; $('photos').value = ''; notice('사진 처리에 실패했습니다. JPG 또는 PNG 파일로 다시 시도해 주세요.'); }
  finally { $('save').disabled = false; }
};
editor.onsubmit = async e => {
  e.preventDefault();
  const values = Object.fromEntries(new FormData(editor));
  delete values.listingOption;
  values.options = checkedValues(adminOptions);
  const saved = $('save'); saved.disabled = true;
  try {
    await api('/api/admin',{method:'POST',headers:{...auth(),'Content-Type':'application/json'},body:JSON.stringify({...values,id:editing,photos:pictures})});
    resetEditor(); notice('저장했습니다.');
    await manage();
    if (!$('home').hidden) await load();
  } catch (e) { notice(e.message); }
  finally { saved.disabled = false; }
};
setupSearchLayout();
kindChoices.onchange = featureChoices.onchange = minRent.oninput = render;
categories(); updateDeal();
const id = new URLSearchParams(location.search).get('매물');
if (location.pathname === '/admin') {
  $('home').hidden = true;
  $('detail').hidden = false;
  const panel = element('section',null,'pad');
  panel.append(element('h1','매물 관리'),link('공개 홈페이지','/','button'));
  $('detail').append(panel);
  openEditor();
} else if (id) detail(id);
else { startPublicMap(); load(); }
