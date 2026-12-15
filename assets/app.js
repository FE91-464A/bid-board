'use strict';

const $ = selector => document.querySelector(selector);
const form = $('#filters');
const fields = form.elements;
const now = Date.now();
const dayKST = ms => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const today = dayKST(now);
const DAY = 86400000;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const clean = value => (value || '').replaceAll('[모름]', '미확인');
const link = (url, label, fallback) => /^https?:\/\//i.test(url)
  ? `<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(label)} ↗</a>`
  : `<span>${escapeHTML(fallback)}</span>`;

let bids, meta, page, choice, sortKey, dir;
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

function compareNumbers(a, b, direction) {
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : 0;
  if (!Number.isFinite(b)) return -1;
  return (a - b) * direction;
}

function compareBids(a, b) {
  const passed = Number(a.pick?.choice === '패스') - Number(b.pick?.choice === '패스');
  if (passed) return passed;
  if (fields.local.checked && a.local !== b.local) return a.local ? -1 : 1;
  const direction = dir === 'desc' ? -1 : 1;
  let diff;
  if (sortKey === 'deadline') return compareNumbers(a.deadlineMinute, b.deadlineMinute, direction);
  if (sortKey === 'amount') diff = compareNumbers(a.amountValue, b.amountValue, direction);
  else if (sortKey === 'cat') diff = (categories.indexOf(a.cat) - categories.indexOf(b.cat)) * direction;
  else diff = korean.compare(a[sortKey] || '', b[sortKey] || '') * direction;
  return diff || compareNumbers(a.deadlineMinute, b.deadlineMinute, 1);
}

const categories = ['사진','영상','행사'];
const stages = ['검토중','진행결정','서류준비','견적','제출대기','제출완료','결과'];
const tabs = ['전체','정정','미결정','진행 중','제출완료','패스'];
const korean = new Intl.Collator('ko');
const headers = [...document.querySelectorAll('[data-sort]')];
const mobileSort = $('#mobileSort');
const esc = escapeHTML;
const md = day => day?.slice(5,10).replace('-', '/') || '미확인';
const byDeadline = (a,b) => compareNumbers(a.deadlineMinute,b.deadlineMinute,1);
const within = (b,n) => !b.closed && b.days >= 0 && b.days < n;
const tag = (name,style) => `<span class="chip ${style}">${esc(name)}</span>`;
const catTag = b => tag(b.cat,'cat'+categories.indexOf(b.cat));
const badge = b => tag(b.state,'s'+stages.indexOf(b.state));
const due = b => b.deadline ? md(b.deadline)+(b.time ? ' '+b.time : '') : '마감 미확인';
const detailURL = b => '#/'+b.cat+'?id='+encodeURIComponent(b.id)+(b.closed?'&past=on':'');
const active = b => b.group === '진행 중';
const unitTxt = b => b.cat === '행사' ? '' : clean(b.unit).split('=')[0].trim().replace(/^(공고문 확인 필요|미확인.*|모름)$/,'');
function amount(b) {
  if (b.amountValue != null) return /[~·]/.test(b.amount.split('(')[0]) ? b.display : won(b.amountValue);
  return b.cat !== '행사' && /건당|회당|건별|1회/.test(b.amount) ? clean(b.amount) : '총액 미확인';
}
const dayLabel = b => b.closed?'마감':Number.isFinite(b.days)?'D-'+b.days:'미확인';
function dday(b,home=false) {
  if (b.closed || !Number.isFinite(b.days)) return tag(dayLabel(b),'s0');
  return tag(dayLabel(b),b.days <= (home?0:1) ? 's4' : b.days<=7?'s2':'s0');
}
function correction(b) {
  const fields = Array.isArray(b.changed_what) ? b.changed_what : [];
  const labels = [];
  if (fields.includes('deadline') || fields.includes('deadline_text')) labels.push('마감 바뀜');
  if (fields.includes('amount')) labels.push('금액 바뀜');
  return labels.length ? '정정 · '+labels.join('/') : b.changed_at ? '정정' : '';
}
function bidTitle(b) {
  const title = esc(b.title);
  return b.correction ? `<span class="corrected"><span>${title}</span>${tag(b.correction,'s2')}</span>` : title;
}
function schedule(b) {
  const dates = new Set();
  const pattern = /((?:촬영|행사|납품|개최)(?:일시|일자|일)?|일시)\s*[:：]?\s*(\d{1,2})\s*[/.]\s*(\d{1,2})(?!\d)/g;
  for (const text of [b.work,b.title,b.deadline_text]) {
    for (const [,label,m,d] of (text || '').matchAll(pattern)) {
      const limit = [0,31,29,31,30,31,30,31,31,30,31,30,31][+m];
      if (+d >= 1 && +d <= limit) dates.add(`${label} ${+m}/${+d}`);
    }
  }
  return [...dates].join(' · ');
}
function decorate(raw,i,pick) {
  const b = prepare(raw,i);
  const state = !pick ? '미결정' : pick.choice === '패스' ? '패스' :
    stages.includes(pick.stage) ? pick.stage : '진행결정';
  const group = pick?.choice !== '진행' ? state : stages.indexOf(state)>=5 ? '제출완료' : '진행 중';
  const done = Math.max(0,Math.min(5,Math.trunc(pick?.done ?? pick?.step) || 0));
  const regionLabel = clean(b.region).replace(/^전국.*/, '전국').replace(/^지역제한 /,'');
  const collected = raw.first_seen || '';
  const dateOnly = /^\d{4}-\d\d-\d\d$/.test(collected);
  const stamp = Date.parse(collected);
  return {...b,pick,state,group,done,correction:correction(b),schedule:schedule(b),regionLabel,cat:b.cat==='행사기획'?'행사':b.cat,
    days:(Date.parse(b.deadline)-Date.parse(today))/DAY,stamp,dateOnly,
    fresh:dateOnly ? collected===today : stamp<=now && stamp>now-DAY};
}
function collection() {
  const date = new Date(Date.parse(meta.updated)+9*3600000).toISOString();
  const time = md(date)+' '+date.slice(11,16);
  const stats = [meta.success_count!=null && '성공 '+meta.success_count+'곳',
    meta.failed_count!=null && '실패 '+meta.failed_count+'곳'].filter(Boolean);
  return ['수집 '+time,...(stats.length ? stats : ['공고 '+bids.length+'건'])].join(' · ');
}
function failedNote() {
  return (meta.failed||[]).length ? '실패: '+meta.failed.map(f=>f.name).join(' · ')+' — 이곳 새 공고는 못 봤을 수 있어' : '';
}
function renderHome(open) {
  const week = open.filter(b=>within(b,7)).sort(byDeadline);
  const todayBids = week.filter(b=>!b.days);
  const blocked = bids.filter(b=>b.pick?.blocker?.trim()).sort(byDeadline);
  const count = stage => bids.filter(b=>b.state===stage).length;
  const date = new Date(today);
  const weekday = d => '일월화수목금토'[d.getUTCDay()];
  const last = new Date(+date+6*DAY);
  const kpis = [
    ['오늘 마감',todayBids.length,'시각 미확인 '+todayBids.filter(b=>!b.time).length+'건',4],
    ['이번 주 마감',week.length,md(last.toISOString())+'('+weekday(last)+')까지',2],
    ['진행 중',bids.filter(active).length,`제출대기 ${count('제출대기')} · 서류준비 ${count('서류준비')}`,1],
    ['새 공고',bids.filter(b=>b.fresh).length,bids.some(b=>b.stamp)?'지난 24시간 처음 잡힌 공고':'12/15 기준선 · 다음 수집부터 집계',5,`정정 ${bids.filter(b=>b.correction).length}건`]
  ];
  $('#home').innerHTML = `
    <div class="heading"><h1>오늘 볼 것</h1>${date.getUTCMonth()+1}월 ${date.getUTCDate()}일 (${weekday(date)}) 기준 · 열린 공고 ${open.length}건</div>
    <div class="kpis">${kpis.map(([label,n,note,s,extra])=>`<div class="s${s}"><b>${label}</b><strong>${n}건</strong><span>${note}${extra?` <small class="correction-count">${extra}</small>`:''}</span></div>`).join('')}</div>
    <section class="panel sequence"><div class="heading"><h2>진행 순서</h2>단계 변경 · 편집 권한자만</div>
    <div class="steps">${stages.map((s,i)=>`<a class="s${i}" href="#/진행">${i+1}. ${s}<strong>${count(s)}건</strong></a>`).join('')}</div></section>
    <div class="split"><section class="panel urgent"><div class="heading"><h2>마감 임박</h2>7일 안 · 마감 빠른 순</div>
    ${week.slice(0,6).map(b=>`<a class="brief" href="${detailURL(b)}">${dday(b,true)}${catTag(b)}
      <span class="subject">${bidTitle(b)}<small>${esc(b.org)}</small></span><b>${esc(amount(b))}</b>
      <small>${due(b).replace(md(today),'오늘')}</small>${badge(b)}</a>`).join('') || '<p>7일 안에 마감하는 공고 없음</p>'}
    <a class="more" href="#/전체?range=7">마감 임박 ${week.length}건 전체 보기 →</a></section>
    <section class="panel blockers"><h2>막힌 것 · 필요한 것</h2>
    ${blocked.map(b=>`<a class="s2" href="${detailURL(b)}"><b>${bidTitle(b)}</b>${esc(b.pick.blocker)} · 담당 ${esc(b.pick.owner||'미정')}</a>`).join('') || '<small>지금 막힌 것 없음</small>'}</section></div>
    <div class="categories">${categories.map(cat=>{
      const list=open.filter(b=>b.cat===cat).sort((a,b)=>compareNumbers(a.stamp,b.stamp,-1));
      return `<section class="panel"><div class="heading">${catTag({cat})}<h2>${list.length}건</h2>열린 공고</div>
        ${list.slice(0,3).map(b=>`<a href="${detailURL(b)}" class="recent">${bidTitle(b)}<small>${esc(amount(b))} · ${md(b.deadline)}</small></a>`).join('')}
        <a class="more" href="#/${cat}">${cat} 전체 보기 →</a></section>`;
    }).join('')}</div>
    <div class="panel collection"><b>수집 상태</b>${esc(collection())}${failedNote()?`<span class="fail-note">${esc(failedNote())}</span>`:''}<a href="#sources">자료 출처 ${esc(meta.sources_count)}곳 →</a></div>`;
}
function calendar(b) {
  if (!b.deadline) return '';
  const utc = ms => new Date(ms).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  const start = b.time ? 'DTSTART:'+utc(b.deadlineMinute*60000) : 'DTSTART;VALUE=DATE:'+b.deadline.replaceAll('-','');
  const title = b.title.replace(/([\\;,])/g,'\\$1').replace(/\r?\n|\r/g,'\\n');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Bid Board//KO','BEGIN:VEVENT',
    'UID:'+encodeURIComponent(b.id)+'@bid-board','DTSTAMP:'+utc(Date.now()),start,
    'SUMMARY:접수 마감 · '+title,'END:VEVENT','END:VCALENDAR',''];
  const ics = lines.map(line=>line.match(/.{1,18}/gu)?.join('\r\n ') || '').join('\r\n');
  return `<a download="마감-${esc(b.deadline)}.ics" href="data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}">캘린더에 추가(.ics)${b.time?'':' · 종일'}</a>`;
}
function details(b) {
  const p = b.pick || {};
  const info = [['참가 조건',b.conds],['필요 서류',b.docs],['제출 방법',[b.methods.join(' · '),b.deadline_text].filter(Boolean).join(' · ')],
    ['진행 단계',[b.state,p.rank && p.rank+'순위',p.owner,p.next,p.blocker,p.pass_reason].filter(Boolean).join(' · ')]];
  return `<dl>${info.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(clean(v)||'미확인')}</dd></div>`).join('')}</dl>
    <div class="controls">${[...stages,'패스'].map((s,i)=>`<button ${savePick?'data-bid="'+b.index+'" data-stage="'+s+'"':'disabled title="편집 권한자만"'} class="s${i}" aria-pressed="${s===b.state}">${s}</button>`).join('')}${calendar(b)}</div>
    <details><summary>과업 · 금액 · 출처 상세</summary>${[b.work,b.cat==='행사' && /건당|회당|건별/.test(b.amount)?amount(b):b.amount,b.cat!=='행사'&&b.unit,b.region,b.bid_no,b.source,b.grade].filter(Boolean).map(v=>esc(clean(v))).join('<br>')}</details>`;
}
function row(b) {
  const open = expanded.has(b.index);
  const unit = unitTxt(b);
  const summary = clean(b.work)||b.task;
  return `<tr class="item ${b.closed || b.state==='패스'?'muted':''}" data-index="${b.index}">
    <td>${badge(b)}${b.pick?.rank?`<small>${esc(b.pick.rank)}순위</small>`:''}${page==='전체'?catTag(b):''}</td>
    <td><button class="title" aria-expanded="${open}" aria-controls="detail-${b.index}">${bidTitle(b)}</button>
    ${b.schedule?`<small class="schedule">${esc(b.schedule)}</small>`:''}
    ${summary===b.schedule?'':`<small title="${esc(b.task)}">${esc(summary)}</small>`}</td>
    <td>${esc(b.org)}<small>${esc(b.regionLabel)}</small></td>
    <td class="money">${esc(amount(b))}${unit && b.amountValue!=null?`<small>${esc(unit)}</small>`:''}</td>
    <td>${due(b)}<div>${dday(b)}${b.deadline&&!b.time?' <small class="inline">시각 미확인</small>':''}</div></td>
    <td><small>${esc(clean(b.source).replace(/ 원문\(상세조회\)/,''))}</small>${link(b.link,'원문 열기','원문 미확인')}</td>
  </tr><tr class="detail" id="detail-${b.index}" ${open?'':'hidden'}><td colspan="6">${open?details(b):''}</td></tr>`;
}
function renderList(save=true) {
  const params = new URLSearchParams();
  for (const key of ['q','region','amount','range']) if (fields[key].value) params.set(key,fields[key].value);
  if (fields.local.checked) params.set('local','on');
  if (!fields.hide.checked) params.set('past','on');
  if (choice!=='전체') params.set('choice',choice);
  params.set('sort',sortKey);
  params.set('dir',dir);
  if (save) history.replaceState(null,'',location.pathname+'#/'+page+'?'+params);
  mobileSort.value = sortKey+'-'+dir;
  for (const h of headers) {
    if (h.dataset.sort===sortKey) h.parentElement.setAttribute('aria-sort',dir==='asc'?'ascending':'descending');
    else h.parentElement.removeAttribute('aria-sort');
  }
  const range=fields.range.value;
  const q=fields.q.value.trim().toLowerCase();
  const list=bids.filter(b=>(page==='전체'||page===b.cat) && (!fields.hide.checked||!b.closed));
  const matches=list.filter(b=>b.search.includes(q) && (!fields.amount.value||fields.amount.value===b.band)
    && (!fields.region.value || (fields.region.value==='인천'?b.local:b.regionLabel===fields.region.value))
    && (!range || (range==='unknown'?!b.time:within(b,+range))));
  const filterTab=(b,t)=>t==='정정'?!!b.correction:t==='전체'||b.group===t;
  $('#category').innerHTML=`${page==='전체'?'':catTag({cat:page})}<h1>${page} 공고 ${list.length}건</h1>
    이번 주 마감 ${list.filter(b=>within(b,7)).length} · 진행 중 ${list.filter(active).length} · 패스 ${list.filter(b=>b.state==='패스').length}`;
  $('#tabs').innerHTML=tabs.map(t=>`<button data-tab="${t}" aria-pressed="${t===choice}">${t} ${matches.filter(b=>filterTab(b,t)).length}</button>`).join('');
  const results=matches.filter(b=>filterTab(b,choice)).sort(compareBids);
  $('#count').textContent=`${list.length}건 중 ${results.length}건 표시`;
  $('#rows').innerHTML=results.map(row).join('');
  $('#empty').hidden=!!results.length;
}
function readList(params) {
  form.reset();
  for (const key of ['q','region','amount','range']) {
    fields[key].value=params.get(key)||'';
    if (fields[key].selectedIndex<0) fields[key].selectedIndex=0;
  }
  if (params.has('soon')) fields.range.value='3';
  if (params.get('mode')==='today') fields.range.value='1';
  if (params.get('mode')==='unknown') fields.range.value='unknown';
  fields.local.checked=params.has('local');
  fields.hide.checked=!params.has('past');
  choice=params.get('choice')==='진행'?'진행 중':params.get('choice');
  if (!tabs.includes(choice)) choice='전체';
  sortKey=params.get('sort')==='cat' || headers.some(h=>h.dataset.sort===params.get('sort')) ? params.get('sort') : 'deadline';
  dir=params.get('dir')==='desc'?'desc':'asc';
  expanded.clear();
  const target=bids.find(b=>b.id===params.get('id'));
  if (target) expanded.add(target.index);
  renderList(false);
  if (target) $('#detail-'+target.index)?.previousElementSibling.scrollIntoView({block:'start'});
}
function progressCard(b) {
  return `<a href="${detailURL(b)}" class="card s${stages.indexOf(b.state)}">
    <div>${catTag(b)} ${dday(b)}</div><b>${bidTitle(b)}</b><span>${esc(amount(b))}</span>
    <div class="meter">${Array.from({length:5},(_,i)=>`<i class="${i<b.done?'filled':''}"></i>`).join('')}</div>
    <small>준비 ${b.done}/5 · 담당 ${esc(b.pick.owner||'미정')}</small>
    ${b.pick.blocker?`<span class="warning s2">⚠ ${esc(b.pick.blocker)}</span>`:''}</a>`;
}
function renderProgress(table=true) {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  params.set('view',table?'table':'board');
  history.replaceState(null,'',location.pathname+location.search+'#/진행?'+params);
  const list=bids.filter(b=>b.pick?.choice==='진행').sort(byDeadline);
  const rank=b=>Number(b.pick.rank)>0 ? Number(b.pick.rank) : Infinity;
  if (table) list.sort((a,b)=>rank(a)-rank(b) || byDeadline(a,b));
  const columns=['순위','공고명','담당','다음 할 일','준비','마감 D-day','막힌 것'];
  const values=b=>[b.pick.rank||'—',b.title,b.pick.owner||'미정',b.pick.next||'—',b.done+'/5',due(b)+' '+dayLabel(b),b.pick.blocker||'—'];
  const rows=list.map(b=>{
    const cells=values(b).map(esc);
    cells[1]=`<a href="${detailURL(b)}">${bidTitle(b)}</a>`;
    if (savePick) {
      for (const [i,key] of [[2,'owner'],[3,'next'],[6,'blocker']]) {
        cells[i]=`<input type="text" data-bid="${b.index}" data-field="${key}" aria-label="${columns[i]} · ${esc(b.title)}" value="${esc(b.pick[key])}">`;
      }
      cells[4]=`<div class="checks">${Array.from({length:5},(_,i)=>
        `<input type="checkbox" data-bid="${b.index}" data-step="${i+1}" aria-label="준비 ${i+1}단계 · ${esc(b.title)}" ${i<b.done?'checked':''}>`).join('')}</div>`;
    }
    cells[5]=dday(b)+(b.deadline?`<small>${esc(due(b))}</small>`:'');
    return `<tr>${cells.map((v,i)=>`<td data-label="${columns[i]}">${v}</td>`).join('')}</tr>`;
  }).join('');
  $('#progress').innerHTML=`<div class="heading"><h1>진행 현황</h1>
    <span>진행 중 ${list.filter(active).length}건 · 이번 주 제출 ${list.filter(b=>active(b)&&within(b,7)).length}건 · 막힌 것 ${list.filter(b=>b.pick.blocker).length}건</span>
    <button id="view">${table?'칸반으로 보기':'표로 보기'}</button><button id="copy">목록 텍스트 복사</button></div>
    ${table?`<div class="panel listing"><table><thead><tr>${columns.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>${rows?'':'<p>아직 없음</p>'}</div>`:
      `<div class="kanban">${stages.map((s,i)=>{
        const items=list.filter(b=>b.state===s);
        return `<section><h2>${tag(s,'s'+i)} ${items.length}</h2>${items.map(progressCard).join('')||'<small>아직 없음</small>'}</section>`;
      }).join('')}</div>`}`;
  $('#view').onclick=()=>renderProgress(!table);
  const copy=$('#copy');
  copy.onclick=async()=>{
    const text=[columns,...list.map(values)].map(row=>row.join('\t')).join('\n');
    try { await navigator.clipboard.writeText(text); copy.textContent='복사 완료'; }
    catch {
      const area=document.createElement('textarea');
      area.value=text;
      area.setAttribute('aria-label','진행 목록');
      copy.after(area);
      area.select();
      if (document.execCommand('copy')) { area.remove(); copy.textContent='복사 완료'; }
      else copy.textContent='선택한 목록을 복사하세요';
    }
  };
}
function showPage() {
  const [path,query]=location.hash.slice(1).split('?');
  const params=new URLSearchParams(query ?? (path?'':location.search));
  try { page=decodeURIComponent(path.replace(/^\//,'')); } catch { page=''; }
  if (!path && ['q','cat','amount','choice','mode','soon','local','past','sort','range','region'].some(key=>params.has(key))) {
    page=params.get('cat')?.replace('행사기획','행사')||'전체';
  }
  const section=adminPage && ['자격','관리'].includes(page)?'admin':page==='진행'?'progress':page==='sources'?'sources':[...categories,'전체'].includes(page)?'board':'home';
  if (section==='home') page='';
  for (const el of document.querySelectorAll('main > section')) el.hidden=el.id!==section;
  const open=bids.filter(b=>!b.closed);
  $('nav').innerHTML=['',...categories,'진행',...(adminPage?['자격','관리']:[])].map(p=>`<a href="#/${p}" ${page===p?'aria-current="page"':''}>${!p?'메인':p==='진행'?'진행 현황':!categories.includes(p)?p:p+' '+open.filter(b=>b.cat===p).length}</a>`).join('');
  $('nav [aria-current]')?.scrollIntoView({inline:'nearest',block:'nearest'});
  window.scrollTo(0,0);
  document.title=({progress:'진행 현황',sources:'자료 출처',home:'메인'}[section]||page)+' · 공고 보드';
  adminPage?.(section==='admin'?page:null);
  if (section==='home') renderHome(open);
  if (section==='board') readList(params);
  if (section==='progress') renderProgress(params.get('view')!=='board');
}
let rawBids, publicPicks, remotePicks, savePick, adminPage=null;
function applyPicks(items) {
  const picks=new Map();
  if (Array.isArray(items)) for (const p of items) {
    if (['진행','패스'].includes(p?.choice)) picks.set(p.id,p);
  }
  bids=rawBids.map((b,i)=>decorate(b,i,picks.get(b.id)));
}

// null restores public data. An empty snapshot intentionally clears all picks.
window.boardSetPicks=(items,write=null,admin=null)=>{
  if (items==null && remotePicks==null && !adminPage && !admin) return;
  const routeChanged=adminPage!==admin;
  const reset=remotePicks!=null && items==null;
  remotePicks=items;
  savePick=write;
  adminPage=admin;
  if (!rawBids) return;
  applyPicks(items ?? publicPicks);
  if (reset) {
    for (const id of ['home','rows','progress']) $('#'+id).replaceChildren();
  }
  if (routeChanged) return showPage();
  if (!$('#board').hidden) renderList(false);
  if (!$('#home').hidden) renderHome(bids.filter(b=>!b.closed));
  if (!$('#progress').hidden) {
    const input=document.activeElement;
    const editing=write && input.matches('#progress input[data-field]');
    const selection=editing && [input.selectionStart,input.selectionEnd];
    renderProgress(new URLSearchParams(location.hash.split('?')[1]).get('view')!=='board');
    if (editing) {
      const replacement=$(`#progress input[data-bid="${input.dataset.bid}"][data-field="${input.dataset.field}"]`);
      if (replacement) {
        replacement.value=input.value;
        replacement.focus({preventScroll:true});
        replacement.setSelectionRange(...selection);
      }
    }
  }
};

async function start() {
  const [data,sources,metadata,decisions]=await Promise.all([
    load('bids'),load('sources').catch(()=>[]),load('meta'),load('picks').catch(()=>null)
  ]);
  meta=metadata;
  rawBids=data;
  publicPicks=decisions?.picks || [];
  applyPicks(remotePicks ?? publicPicks);
  $('#updated').textContent=collection();
  sourceTables(sources);
  for (const region of new Set(['인천',...bids.map(b=>b.regionLabel).filter(v=>v && v!=='인천 포함').sort(korean.compare)])) {
    fields.region.add(new Option(region,region));
  }
  for (const h of headers) {
    const key=h.dataset.sort;
    for (const d of ['asc','desc']) {
      const label=key==='deadline'?(d==='asc'?'마감 빠른순':'마감 늦은순'):
        key==='amount'?(d==='asc'?'금액 작은순':'금액 큰순'):h.textContent+(d==='asc'?' ↑':' ↓');
      mobileSort.add(new Option(label,key+'-'+d));
    }
    h.onclick=()=>{
      dir=sortKey===key && dir==='asc'?'desc':'asc';
      sortKey=key;
      renderList();
    };
  }
  mobileSort.add(new Option('분야 ↑','cat-asc'));
  mobileSort.add(new Option('분야 ↓','cat-desc'));
  form.onsubmit=e=>e.preventDefault();
  form.oninput=e=>{
    if (e.target===mobileSort) [sortKey,dir]=mobileSort.value.split('-');
    renderList();
  };
  form.querySelector('[type=reset]').onclick=e=>{
    e.preventDefault();
    readList(new URLSearchParams());
    renderList();
  };
  $('#tabs').onclick=e=>{
    if (!e.target.dataset.tab) return;
    choice=e.target.dataset.tab;
    renderList();
    $('#tabs [aria-pressed=true]').focus({preventScroll:true});
  };
  $('#rows').onclick=e=>{
    const {bid,stage}=e.target.dataset;
    if (savePick && stage) {
      const b=bids[bid];
      const patch=stage==='패스'?{choice:'패스'}:{choice:'진행',stage,pass_reason:''};
      if (!b.pick) Object.assign(patch,{done:0,owner:'',blocker:'',next:'',rank:null,pass_reason:'',stage:patch.stage||stages[0]});
      savePick(b.id,patch);
      return;
    }
    const item=e.target.closest('.item');
    if (!item || e.target.closest('a')) return;
    const index=Number(item.dataset.index);
    const detail=item.nextElementSibling;
    if (detail.hidden) {
      expanded.add(index);
      detail.cells[0].innerHTML=details(bids[index]);
    } else expanded.delete(index);
    detail.hidden=!detail.hidden;
    item.querySelector('button').setAttribute('aria-expanded',!detail.hidden);
  };
  document.addEventListener('keydown',e=>{
    if ($('#board').hidden || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
        e.target.isContentEditable || e.target.closest('input,textarea,select')) return;
    if (e.key==='/') {
      e.preventDefault();
      fields.q.focus();
      return;
    }
    if (e.key!=='j' && e.key!=='k') return;
    const titles=[...document.querySelectorAll('#rows .title')];
    if (!titles.length) return;
    e.preventDefault();
    const current=titles.indexOf(document.activeElement);
    const next=e.key==='j'?Math.min(current+1,titles.length-1):current<0?titles.length-1:Math.max(current-1,0);
    // Focusing the native button also gives Enter the same toggle as a click.
    titles[next].focus({preventScroll:true});
    titles[next].closest('.item').scrollIntoView({block:'nearest'});
  });
  $('#progress').onchange=e=>{
    const {bid,field,step}=e.target.dataset;
    if (!savePick || bid==null) return;
    if (step) savePick(bids[bid].id,{done:Number(step)-(e.target.checked?0:1)});
    else if (field) savePick(bids[bid].id,{[field]:e.target.value.trim()});
  };
  $('#status').hidden=true;
  showPage();
  window.addEventListener('hashchange',showPage);
}
start().catch(error=>{
  console.error(error);
  $('#status').hidden=false;
  $('#status').textContent='자료 불러오기 실패 · 새로고침 필요';
});
