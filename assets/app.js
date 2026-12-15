'use strict';

const $ = selector => document.querySelector(selector);
const form = $('#filters');
const fields = form.elements;
const now = Date.now();
const dayKST = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const today = dayKST(now);
const soonEnd = dayKST(now + 2 * 86400000);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const clean = value => (value || '').replaceAll('[모름]', '미확인');
const link = (url, label, fallback) => /^https?:\/\//i.test(url)
  ? `<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)} ↗</a>`
  : `<span>${escapeHTML(fallback)}</span>`;

let bids, meta, mode;
const expanded = new Set();

function won(v) {
  if (v >= 10000) { const e = Math.floor(v / 10000), m = Math.round(v - e * 10000); return e + '억' + (m ? ' ' + m.toLocaleString('ko-KR') + '만' : '') + '원'; }
  if (v >= 1) return Math.round(v).toLocaleString('ko-KR') + '만원';
  return Math.round(v * 10000).toLocaleString('ko-KR') + '원';
}

function price(raw) {
  const text = clean(raw);
  const base = text.match(/배정예산.*/)?.[0] || text;
  if (/건당|회당|건별|1회당?|단가만/.test(base)) {
    return {band:'unknown', display:'총액 미확인'};
  }
  const match = base.replaceAll(',', '').match(/(\d+(?:\.\d+)?)\s*(억|만|원)(?:원)?(?:\s*(\d+(?:\.\d+)?)\s*만)?/);
  if (!match) return {band:'unknown', display:'총액 미확인'};
  const value = +match[1] * ({억:10000, 만:1, 원:0.0001}[match[2]]) + Number(match[3] || 0);
  const band = value < 1000 ? 'low' : value < 5000 ? 'mid' : 'high';
  const label = base.match(/배정예산|기초금액|사업 예산|용역금액|추정가격|추정|예산|약/)?.[0];
  const vat = base.match(/(?:VAT|부가(?:가치)?세)(?: 등)?\s*(포함 여부|포함|별도)/i)?.[1];
  const number = /[~·]/.test(base.split('(')[0]) ? base.split('(')[0].trim() + '원'
    : (label ? label + ' ' : '') + won(value);
  return {band, amountValue:value, display:number + (vat ? ' · VAT ' + (vat === '포함 여부' ? '미확인' : vat) : '')};
}

function closingTime(date, text) {
  if (!date || /실제 서류 제출마감은 공고문 확인/.test(text)) return '';
  const dates = [...text.matchAll(/(?:(\d{4})\s*[년.\-]\s*)?(\d{1,2})\s*[월.\/\-]\s*(\d{1,2})(?!\d)/g)];
  const fragments = dates.length ? dates.flatMap((m, i) => {
    if ((m[1] && m[1] !== date.slice(0,4)) || +m[2] !== +date.slice(5,7) || +m[3] !== +date.slice(8)) return [];
    return [text.slice(m.index + m[0].length, dates[i+1]?.index)];
  }) : [text];
  for (const part of fragments) {
    const time = part.match(/(?:\d{1,2}:\d{2}\s*[~-]\s*)?(\d{1,2}):([0-5]\d)/);
    if (time) return time[1].padStart(2,'0') + ':' + time[2];
  }
  return '';
}

function prepare(b, index) {
  const time = closingTime(b.deadline, b.deadline_text || '');
  const end = b.deadline ? Date.parse(b.deadline + 'T' + (time || '23:59:59.999') + '+09:00') : Infinity;
  const closed = b.closed === true || end < now;
  const info = [b.deadline_text, b.docs, b.conds].join(' ');
  const methods = [
    [/현장·우편/, '현장·우편 제출'], [/방문/, '방문 접수'],
    [/이메일|메일 접수/, '이메일'], [/전자입찰|전자\+|나라장터 전자|나라장터 가격/, '전자입찰'],
    [/서류 도착/, '서류 도착 필수'], [/참여 회신/, '참여 회신']
  ].filter(([pattern]) => pattern.test(info)).map(([,name]) => name);
  const work = clean(b.work).replace(b.title, '').trim();
  const burden = b.conds?.match(/수의 지정업체[^/]*|공동수급불허|[^,/]{0,18}필수|[^,/]{0,18}우대/)?.[0];
  const task = [...methods, burden, work && !b.title.includes(work) ? work : '']
    .filter(Boolean).join(' · ') || clean(b.conds) || '세부 과업 미확인';
  return {...b, index, time, deadlineMinute:Math.floor(end / 60000), closed, methods, task, ...price(b.amount),
    search:[b.title,b.org,b.work,b.bid_no].join(' ').toLowerCase(),
    local:[b.region,b.org,b.title].some(v => v?.includes('인천'))};
}

function details(b) {
  return [
    ['제출 방법', b.methods.join(' · ') || '미확인'], ['접수 일정', b.deadline_text],
    ['필요서류', b.docs], ['참가 조건', b.conds], ['공고번호', b.bid_no],
    ['과업', b.work], ['지역', b.region], ['금액 원문', b.amount],
    ...(b.unit ? [['단가·회당 환산', b.unit]] : []),
    ['수집 출처', b.source], ['자료 확인 등급', b.grade]
  ].map(([key,value]) => `<dt>${key}</dt><dd>${escapeHTML(clean(value) || '미확인')}</dd>`).join('');
}

function deadlineLabel(b) {
  const date = b.deadline ? b.deadline.slice(5).replace('-', '/') + (b.time ? ' ' + b.time : ' · 시각 미확인') : b.deadline_text || '마감 미확인';
  return escapeHTML(date) + (b.closed ? ' · 마감' : '');
}

function renderPriority() {
  const queue = bids.filter(b => b.pick?.choice === '진행').sort((a,b) => a.pick.rank - b.pick.rank);
  $('#queue').innerHTML = queue.map(b => `<li>
    <span class="badge">${escapeHTML(b.pick.rank)}순위</span>
    <b>${escapeHTML(b.title)}</b>
    <span>마감 ${deadlineLabel(b)}</span>
    <span>준비 ${escapeHTML(b.pick.step)}/5</span>
    <span>다음 할 일 · ${escapeHTML(b.pick.next || '미정')}</span>
  </li>`).join('') || '<li class="noPicks">아직 진행으로 정한 공고 없음</li>';
}

function row(b) {
  const open = expanded.has(b.index);
  const attrs = `aria-expanded="${open}" aria-controls="detail-${b.index}"`;
  const pass = b.pick?.choice === '패스';
  const badge = pass ? '<span class="badge">패스</span>' : b.pick
    ? `<span class="badge">진행 ${escapeHTML(b.pick.rank)}순위</span>` : '';
  const state = b.closed ? '' : !b.time ? 'unknown' : b.deadline === today ? 'today' : '';
  const region = clean(b.region).replace(/^전국\(.*/, '전국');
  const source = clean(b.source).replace(/ 원문\(상세조회\)/, '') || '출처 미확인';
  return `<tr class="item${pass ? ' passed' : ''}" data-index="${b.index}">
    <td class="category">${escapeHTML(b.cat)}</td>
    <td><button class="title" ${attrs}>${badge}${escapeHTML(b.title)}</button>
      <span class="sub desktopTask" title="${escapeHTML(b.task)}">${escapeHTML(b.task)}</span></td>
    <td class="org">${escapeHTML(b.org)}${region ? `<span class="sub">${escapeHTML(region)}</span>` : ''}</td>
    <td class="money">${escapeHTML(b.display)}<span class="sub task">${escapeHTML(b.task)}</span></td>
    <td class="due"><span class="date ${state}">${deadlineLabel(b)}</span></td>
    <td class="actions"><button class="detailButton" ${attrs}>${open ? '접기' : '상세'}</button>
      <div class="origin"><span title="${escapeHTML(source)}">${escapeHTML(source)}</span>${link(b.link,'원문','원문 미확인')}</div></td>
  </tr><tr id="detail-${b.index}" class="detail" ${open ? '' : 'hidden'}><td colspan="6"><dl>${details(b)}</dl></td></tr>`;
}

const headers = [...document.querySelectorAll('.bids [data-sort]')];
const mobileSort = $('#mobileSort');
const categories = ['사진', '영상', '행사기획'];
const korean = new Intl.Collator('ko');
let sortKey, dir;

function compareNumbers(a, b, direction) {
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : 0;
  if (!Number.isFinite(b)) return -1;
  return (a - b) * direction;
}

function compareBids(a, b) {
  const passed = Number(a.pick?.choice === '패스') - Number(b.pick?.choice === '패스');
  if (passed) return passed;
  const direction = dir === 'desc' ? -1 : 1;
  let diff;
  if (sortKey === 'deadline') return compareNumbers(a.deadlineMinute, b.deadlineMinute, direction);
  if (sortKey === 'amount') diff = compareNumbers(a.amountValue, b.amountValue, direction);
  else if (sortKey === 'cat') diff = (categories.indexOf(a.cat) - categories.indexOf(b.cat)) * direction;
  else diff = korean.compare(a[sortKey] || '', b[sortKey] || '') * direction;
  return diff || compareNumbers(a.deadlineMinute, b.deadlineMinute, 1);
}

function syncSort() {
  const active = headers.find(button => button.dataset.sort === sortKey);
  for (const button of headers) {
    if (button === active) button.parentElement.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending');
    else button.parentElement.removeAttribute('aria-sort');
  }
  mobileSort.value = sortKey + '-' + dir;
  if (mobileSort.selectedIndex < 0) {
    mobileSort.querySelector('[hidden]').textContent = active.textContent + (dir === 'asc' ? ' ↑' : ' ↓');
    mobileSort.value = 'custom';
  }
}

function readURL() {
  const params = new URLSearchParams(location.search);
  for (const input of form.querySelectorAll('input,select[name]')) {
    if (input.type === 'checkbox') input.checked = params.getAll(input.name).includes(input.value);
    else input.value = params.get(input.name) || '';
  }
  for (const select of [fields.amount, fields.choice]) {
    if (select.selectedIndex < 0) select.selectedIndex = 0;
  }
  const key = params.get('sort');
  sortKey = headers.some(button => button.dataset.sort === key) ? key : 'deadline';
  dir = key === sortKey && params.get('dir') === 'desc' ? 'desc' : 'asc';
  mode = ['today','unknown'].includes(params.get('mode')) ? params.get('mode') : 'open';
}

function render() {
  const params = new URLSearchParams(new FormData(form));
  for (const name of ['q','amount','choice']) if (!params.get(name)) params.delete(name);
  if (mode !== 'open') params.set('mode', mode);
  params.set('sort', sortKey);
  params.set('dir', dir);
  syncSort();
  const url = new URL(location.href);
  url.search = params.toString();
  history.replaceState(null, '', url);
  const cats = params.getAll('cat');
  const amount = fields.amount.value;
  const choice = fields.choice.value;
  const q = fields.q.value.trim().toLowerCase();
  const past = fields.past.checked;
  const soon = fields.soon.checked;
  const local = fields.local.checked;
  $('#catLabel').textContent = cats.length ? (cats.length === 1 ? cats[0] : '분야 ' + cats.length) : '분야 전체';
  $('#catLabel').classList.toggle('active', !!cats.length);
  fields.amount.classList.toggle('active', !!amount);
  fields.choice.classList.toggle('active', !!choice);
  const n = cats.length + Number(soon) + Number(local) + Number(!!amount) + Number(!!choice);
  $('#more').textContent = `필터(${n})`;
  $('#more').classList.toggle('active', n > 0);
  const matches = bids.filter(b => b.search.includes(q) && (!cats.length || cats.includes(b.cat)) &&
    (!choice || choice === (b.pick?.choice ?? '미결정')) &&
    (!local || b.local) && (!amount || amount === b.band) &&
    (!soon || (!b.closed && b.deadline >= today && b.deadline <= soonEnd)));
  const lists = {
    open:matches.filter(b => !b.closed),
    today:matches.filter(b => !b.closed && b.deadline === today),
    unknown:matches.filter(b => !b.closed && !b.time)
  };
  for (const button of document.querySelectorAll('[data-mode]')) {
    const key = button.dataset.mode;
    button.querySelector('strong').textContent = lists[key].length;
    button.setAttribute('aria-pressed', key === mode && !past);
  }
  const results = past ? matches : lists[mode];
  $('#count').innerHTML = `<b>현재 ${results.length}건</b> / 전체 ${meta.count}건`;
  $('#rows').innerHTML = results.sort(compareBids).map(row).join('');
  $('#empty').hidden = !!results.length;
}

function showPage() {
  const sources = location.hash === '#sources';
  $('#board').hidden = sources;
  $('#sources').hidden = !sources;
  for (const a of document.querySelectorAll('nav a')) {
    if ((a.hash === '#sources') === sources) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  document.title = $('h1').textContent = sources ? '자료 출처' : '공고 보드';
  window.scrollTo(0,0);
}

function sourceTables(data) {
  const groups = new Map();
  for (const item of data) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push(item);
  }
  $('#sources').innerHTML = [...groups].map(([group, items],i) =>
    `<h2 id="group-${i}">${escapeHTML(group)}</h2>
    <table aria-labelledby="group-${i}"><thead><tr><th scope="col">출처</th><th scope="col">수집 대상</th><th scope="col">확인 방법</th><th scope="col">확인일</th></tr></thead>
    <tbody>${items.map(s => `<tr><td>${link(s.url,s.name,s.name)}</td><td>${escapeHTML(s.what)}</td><td>${escapeHTML(s.how)}</td><td>${escapeHTML(s.checked)}</td></tr>`).join('')}</tbody></table>`
  ).join('');
}

async function load(name) {
  const response = await fetch(`./data/${name}.json`);
  if (!response.ok) throw new Error(name);
  return response.json();
}

async function start() {
  const [data, sources, metadata, decisions] = await Promise.all([
    load('bids'), load('sources'), load('meta'), load('picks').catch(() => null)
  ]);
  meta = metadata;
  const picks = new Map();
  if (Array.isArray(decisions?.picks)) {
    for (const pick of decisions.picks) {
      if (pick?.choice === '진행' || pick?.choice === '패스') picks.set(pick.id, pick);
    }
  }
  bids = data.map((b,i) => ({...prepare(b,i), pick:picks.get(b.id)}));
  renderPriority();
  const updated = Date.parse(decisions?.updated);
  if (Number.isFinite(updated)) {
    $('#pickUpdated').textContent = '결정 갱신 ' + new Date(updated + 9 * 3600000).toISOString().slice(11,16);
    $('#pickUpdated').hidden = false;
  }
  $('#updated').textContent = '자료 갱신 ' + new Date(Date.parse(meta.updated) + 9 * 3600000)
    .toISOString().slice(0,16).replaceAll('-','.').replace('T',' ') + ' KST';
  $('#cats').innerHTML = Object.keys(meta.by_cat).map(cat =>
    `<label><input type="checkbox" name="cat" value="${escapeHTML(cat)}">${escapeHTML(cat)}</label>`).join('');
  sourceTables(sources);
  readURL();
  render();
  showPage();
  $('#status').hidden = true;
  window.addEventListener('hashchange', showPage);
  window.addEventListener('popstate', () => { readURL(); render(); });
  for (const button of headers) {
    button.addEventListener('click', () => {
      dir = sortKey === button.dataset.sort && dir === 'asc' ? 'desc' : 'asc';
      sortKey = button.dataset.sort;
      render();
    });
  }
  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('input', e => {
    if (e.target === mobileSort) [sortKey, dir] = mobileSort.value.split('-');
    if (e.target === fields.past) mode = 'open';
    render();
  });
  form.addEventListener('reset', () => {
    mode = 'open';
    sortKey = 'deadline';
    dir = 'asc';
    queueMicrotask(render);
  });
  $('#summary').addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    mode = button.dataset.mode;
    fields.past.checked = false;
    render();
  });
  $('#more').onclick = e => {
    const button = e.currentTarget;
    button.setAttribute('aria-expanded', button.getAttribute('aria-expanded') !== 'true');
  };
  document.addEventListener('click', e => {
    if (!e.target.closest('details')) $('details').open = false;
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('details').open) {
      $('details').open = false;
      $('#catLabel').focus();
    }
  });
  $('#rows').onclick = e => {
    const button = e.target.closest('button');
    if (!button) return;
    const item = button.closest('tr');
    const index = Number(item.dataset.index);
    const detail = item.nextElementSibling;
    const open = detail.hidden;
    const top = button.getBoundingClientRect().top;
    if (open) expanded.add(index);
    else expanded.delete(index);
    detail.hidden = !open;
    for (const control of item.querySelectorAll('button')) control.setAttribute('aria-expanded', open);
    item.querySelector('.detailButton').textContent = open ? '접기' : '상세';
    window.scrollBy(0, button.getBoundingClientRect().top - top);
  };
}

start().catch(() => {
  $('#status').textContent = '자료 불러오기 실패 · 새로고침 필요';
});
