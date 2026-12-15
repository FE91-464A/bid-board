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
window.boardOpenBids = () => (bids || []).filter(b=>!b.closed)
  .map(b=>({cat:b.cat,title:b.title,conds:b.conds,docs:b.docs,href:detailURL(b)}));
let authState = 'anon';
const progressHint = () => authState==='pending'?'승인 대기':'로그인하면 보여요';
const expanded = new Set();

function won(v) {
  v = Math.round(v);
  if (v >= 10000) { const e = Math.floor(v / 10000), m = Math.round(v - e * 10000); return e + '억' + (m ? ' ' + m.toLocaleString('ko-KR') + '만' : '') + '원'; }
  if (v >= 1) return Math.round(v).toLocaleString('ko-KR') + '만원';
  return Math.round(v * 10000).toLocaleString('ko-KR') + '원';
}

function price(raw) {
  const text = clean(raw);
  const base = text.match(/배정예산.*/)?.[0] || text;
  if (/건당|회당|건별|1회당?|단가만/.test(base)) {
    return {band:'unknown', display:''};
  }
  const match = base.replaceAll(',', '').match(/(\d+(?:\.\d+)?)\s*(억|만|원)(?:원)?(?:\s*(\d+(?:\.\d+)?)\s*만)?/);
  if (!match) return {band:'unknown', display:''};
  const value = +match[1] * ({억:10000, 만:1, 원:0.0001}[match[2]]) + Number(match[3] || 0);
  const band = value < 1000 ? 'low' : value < 5000 ? 'mid' : 'high';
  const display = /[~·]/.test(base.split('(')[0]) ? base.split('(')[0].trim().replace(/원?$/, '원') : won(value);
  return {band, amountValue:value, display};
}

function amountNote(raw) {
  const text = raw || '';
  const kind = text.includes('배정예산') ? '배정예산' :
    text.match(/사업금액|기초금액|사업예산|추정금액|추정가격|예산|용역금액|사업비/)?.[0] || (/추정\s*\d/.test(text) ? '추정가격' : '금액 성격 미확인');
  const vat = text.match(/(?:VAT|부가(?:가치)?세)(?:·인지세)?(?: 등)?(?: 제반 사항)?[\s:：]*(포함\s*여부|포함|별도|제외)/i)?.[1];
  const g2b = text.match(/추정가격\s*([\d,]+)\s*원\s*\(부가세\s*:\s*([\d,]+)\s*원\)\s*\/\s*배정예산\s*([\d,]+)/);
  if (!vat && g2b) { const [a,b,c] = g2b.slice(1).map(n=>Number(n.replace(/,/g,''))); if (Math.abs(a+b-c)<=10) return '배정예산 · VAT 포함'; }
  return kind+' · VAT '+(vat==='포함' ? '포함' : vat==='별도'||vat==='제외' ? '별도' : '미확인');
}

const datePattern = /오늘(?!\s*\d{1,2}[/.-])|(?:(\d{4})\s*[년./-]\s*)?(\d{1,2})\s*[월./-]\s*(\d{1,2})(?!\d)/g;
const clockPattern = /([01]?\d|2[0-3])(?::([0-5]\d)|시(?:\s*([0-5]?\d)분)?)/g;
const registrationPattern = /등록(?!증)/;
const pad = n => String(n).padStart(2,'0');
const eventAt = (date,time) => Date.parse(date+'T'+(time || '23:59:59.999')+'+09:00');
const eventLabel = e => md(e.date)+' '+(e.time || '시각 미확인');

function readEvent(text, ref) {
  const match = [...text.matchAll(datePattern)].at(-1);
  let date = ref;
  if (match) {
    const [day,year,m,d] = match;
    const y = +ref.slice(0,4) - Math.round((+m - +ref.slice(5,7))/12);
    date = day==='오늘' ? meta.collect_date || today : (year || y)+'-'+pad(m)+'-'+pad(d);
    text = text.slice(match.index+day.length);
  }
  const clock = [...text.matchAll(clockPattern)].at(-1);
  if (!match && !clock) return null;
  const time = clock ? pad(clock[1])+':'+pad(clock[2] || clock[3] || 0) : '';
  const at = eventAt(date,time);
  return Number.isFinite(at) && dayKST(at)===date ? {date,time,at} : null;
}

function deadlines(b) {
  const ref = b.deadline || meta.collect_date || today;
  const text = b.deadline_text || '';
  let opening, registration, submission;
  // Keep date slashes and time ranges intact. Labels may follow the time.
  const parts = text.split(/\s+\/\s+|[·;,\n]|\s*\((?=등록|촬영)|(?<=\d)\s+(?=(?:(?:입찰)?참가\s*(?:자격\s*)?등록|제출|접수|개찰)(?:\s*마감)?\s*[:(일\d])/);
  for (const part of parts) {
    if (/참고|충돌|요청서엔|요청서에는|RFP엔/.test(part)) continue;
    const event = readEvent(part,submission?.date || ref);
    if (!event) continue;
    if (/개찰/.test(part)) opening = event;
    else if (registrationPattern.test(part)) registration = event;
    else if (!/촬영|^평가|^활동|^선정/.test(part.trim()) &&
      (/제출|접수|마감|제안서\s*(?:제출|접수)|가격입찰/.test(part) || (!/개찰/.test(text) && event.date===ref))) {
      if (!submission || event.at < submission.at) submission = event;
    }
  }
  if (!registration) {
    const extra = [b.conds,b.docs].join('\n').match(/(?:참가\s*(?:자격\s*)?등록[^\d\n,·]{0,24}?|등록\s*(?:실?마감|기한)?\s*[:：]?\s*)(?:오늘|\d{1,4}[/.-]\d{1,2}(?:[/.-]\d{1,2})?)(?:\s*(?:\([월화수목금토일]\)\s*)?\d{1,2}(?::\d{2}|시(?:\s*\d+분)?))?/);
    if (extra) registration = readEvent(extra[0],ref);
  }
  const deadline = submission?.date || (/개찰/.test(text) || registrationPattern.test(text) ? '' : b.deadline);
  return {deadline,time:submission?.time || '',opening,registration,registerAt:registration?.at ?? null,
    registerLabel:registration && '등록 '+eventLabel(registration)};
}
function registerChip(b) {
  if (b.registerAt==null) return '';
  const past = b.registerAt < Date.now();
  return '<span class="registration" data-register-at="'+b.registerAt+'">'+tag(past?'참가등록 마감 지남':b.registerLabel,past?'s4':'s3')+'</span>';
}

function prepare(b, index) {
  const dates = deadlines(b);
  const end = dates.deadline ? eventAt(dates.deadline,dates.time) : Infinity;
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
  return {...b, index, ...dates, end, deadlineMinute:Math.floor(end / 60000), closed, methods, task, ...price(b.amount),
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
  if (sortKey==='deadline' && !!a.deadline!==!!b.deadline) return a.deadline ? -1 : 1;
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
const due = b => b.deadline ? md(b.deadline)+(b.time ? ' '+b.time : '') : '접수 마감 미확인';
const detailURL = b => '#/'+b.cat+'?id='+encodeURIComponent(b.id)+(b.closed?'&past=on':'');
const active = b => b.group === '진행 중';
const unitTxt = b => b.cat === '행사' ? '' : clean(b.unit).split('=')[0].trim().replace(/^(단가 미확인)\s*\(.*$/,'$1').replace(/^(공고문 확인 필요|미확인.*|모름)$/,'');
const man = n => Math.round(n/10000).toLocaleString('ko-KR')+'만';
function unitFormula(b) {
  const m = clean(b.unit).match(/=\s*(?:총액\s*)?([\d,]+)(?:원)?(?:\(([^)]*)\))?\s*÷\s*(?:수량\s*)?(?:연\s*)?([\d,.]+)\s*([^\s(]+)/);
  if (!m) return '';
  const vat = /포함/.test(m[2]||'') ? '(VAT 포함)' : /별도/.test(m[2]||'') ? '(VAT 별도)' : '';
  return man(Number(m[1].replace(/,/g,'')))+vat+' ÷ '+m[3]+m[4];
}
function amount(b, withVat=true) {
  if (b.amountValue != null) {
    const vat = withVat && amountNote(b.amount).match(/VAT (?:별도|포함)$/)?.[0];
    return b.display + (vat ? ' · '+vat : '');
  }
  const raw = clean(b.amount).trim() || clean(b.unit).trim();
  let label = raw.split('—')[0].replace(/\([^)]*\)/g,'').trim()
    .replace(/(\d)만(?:원)?↑/g,'$1만원 이상');
  if (/—.*여행 제공/.test(raw)) label += ' · 여행 제공';
  return label.slice(0,30) || '공고문 확인';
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
  const notice = b.notice_change && !/변경공고|재공고|정정공고|취소공고/.test(b.title) ? tag(b.notice_change,'s0') : '';
  return b.correction ? `<span class="corrected"><span>${title}</span>${tag(b.correction,'s2')}${notice}</span>` : title+notice;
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
  if (!savePick && pick?.choice==='패스') pick = null;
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
function decisionRows(list) {
  return list.map(b=>`<div class="decision">
    <a href="${detailURL(b)}">${bidTitle(b)}</a>
    <div>${registerChip(b)}${esc(due(b))}${b.deadline&&!b.time?' · 시각 미확인':''}</div>
    <span>${esc(clean(b.deadline_text)||'제출 방법 미확인')}</span>
    ${link(b.link,'원문','원문 미확인')}</div>`).join('') || '<p>해당 공고 없음</p>';
}
function decisionFact(b) {
  const conditions = clean(b.conds).replace(/\s/g,'');
  if (!b.link?.trim()) return '원문 없음';
  if (/수의지정업체(?![:：]?(?:없음|미확인|공고문|해당없음))/.test(conditions)) return '수의 지정업체';
  if (/직접생산(?:확인증명서|확인)?[:：]?(?:필수|요구됨|보유필수)|직접생산확인증명서[[(]|직접생산\+/.test(conditions)) return '직접생산 필수';
  if (/법인한정(?:$|[\/,·]|[:：]?(?:예|필수|해당됨|법인만))|법인만참가/.test(conditions)) return '법인 한정';
  return '';
}
function nextDeadlines(open,current) {
  return open.filter(b=>!b.closed && b.end>=current).map(b=>{
    const register = b.registerAt!=null && b.registerAt>=current && b.registerAt<b.end;
    return {b,register,at:register?b.registerAt:b.end};
  }).sort((a,b)=>compareNumbers(a.at,b.at,1));
}
function decisionCards(open, current=Date.now()) {
  const day = dayKST(current);
  const tomorrow = dayKST(current+DAY);
  const ordered = nextDeadlines(open,current);
  return [...ordered.filter(x=>x.b.link), ...ordered.filter(x=>!x.b.link)].slice(0,3).map(({b,register})=>{
    const date = register ? b.registration.date : b.deadline;
    const time = register ? b.registration.time : b.time;
    const when = date===day?'오늘':date===tomorrow?'내일':md(date);
    const first = time ? tag(when+' '+time+(register?' 참가등록':' 제출 마감'),date===day?'s4':'s3') : tag('기한 확인 필요','s0');
    const fact = decisionFact(b);
    const chip = fact ? tag(fact,fact==='원문 없음'?'s2':fact==='직접생산 필수'?'s4':'s0') : '';
    const todo = fact==='원문 없음' ? '원문 찾기 (출처 링크 없음)' :
      fact==='수의 지정업체' ? '지정업체 있는 수의 건 — 조건 확인' :
      register ? '나라장터 참가자격 등록 여부 확인' : '원문·첨부 읽기';
    const note = [register && (b.deadline?'제출 '+due(b):due(b)),amount(b),b.schedule].filter(Boolean).join(' · ');
    return '<a class="panel decision-card" href="'+detailURL(b)+'"><div>'+first+chip+'</div>'+
      '<strong>할 일: '+todo+'</strong><span>'+bidTitle(b)+'</span><small>'+esc(note)+'</small></a>';
  }).join('') || '<p>해당 공고 없음</p>';
}
function renderHome(open) {
  const week = open.filter(b=>within(b,7)).sort(byDeadline);
  const todayBids = week.filter(b=>!b.days);
  const blocked = bids.filter(b=>active(b) && b.pick?.blocker?.trim()).sort(byDeadline);
  const count = stage => bids.filter(b=>b.state===stage).length;
  const date = new Date(today);
  const weekday = d => '일월화수목금토'[d.getUTCDay()];
  const last = new Date(+date+6*DAY);
  const baseline = !bids.some(b=>b.first_seen);
  const empty = !stages.some(count);
  const sequence = `<section class="panel sequence${empty?" empty":""}"><div class="heading"><h2>진행 순서</h2>단계 변경 · 편집 권한자만</div>
    <div class="steps">${stages.map((s,i)=>`<a class="s${i}" href="#/진행">${i+1}. ${s}<strong>${count(s)}건</strong></a>`).join('')}</div><a class="empty-link" href="#/진행">진행 중인 공고 없음 · 진행 현황 →</a></section>`;
  const nowMs = Date.now();
  const myToday = bids.filter(active).filter(b=>{
    if (b.closed || b.pick?.blocker?.trim()) return true;
    const next = nextDeadlines([b],nowMs)[0];
    return next && dayKST(next.at) <= dayKST(nowMs);
  }).sort(byDeadline);
  const kpis = [
    ['오늘 마감',todayBids,'시각 미확인 '+todayBids.filter(b=>!b.time).length+'건',4],
    ['7일 안 마감',week,md(last.toISOString())+'까지',2],
    ['오늘 내 할 일',authState==='ready'?myToday:null,authState!=='ready'?progressHint():`진행 ${bids.filter(active).length}건 중 오늘까지·밀린 것`,1],
    ['새 공고',bids.filter(b=>b.fresh).sort(byDeadline),baseline?'첫 수집 12/15 · 다음 수집부터':'지난 24시간 처음 잡힌 공고',5,`정정 ${bids.filter(b=>b.correction).length}건`]
  ];
  $('#home').innerHTML = `
    <div class="heading"><h1>오늘 볼 것</h1>${date.getUTCMonth()+1}월 ${date.getUTCDate()}일 (${weekday(date)}) 기준 · 열린 공고 ${open.length}건</div>
    <p class="site-intro">사진·영상·행사 입찰 공고를 매일 모아 마감 빠른 순으로 보여줘요. 아래 '오늘 판단할 공고'부터 보세요.</p>
    <div class="kpis">${kpis.map(([label,list,note,s,extra],i)=>`<button type="button" class="s${s}" aria-expanded="false" aria-controls="kpi-list" data-kpi="${i}"><b>${label}</b><strong>${baseline&&label==='새 공고'?'비교 전':list?list.length+'건':'—'}</strong><span>${note}${extra?` <small class="correction-count">${extra}</small>`:''}</span></button>`).join('')}</div>
    <section class="panel decisions" id="kpi-list" hidden></section>
    <section><h2>오늘 판단할 공고</h2><div class="decision-cards">${decisionCards(open)}</div></section>
    ${empty || authState!=='ready'?'':sequence}
    <div class="split"><section class="panel urgent"><div class="heading"><h2>마감 임박</h2>7일 안 · 마감 빠른 순</div>
    ${week.slice(0,6).map(b=>`<a class="brief" href="${detailURL(b)}">${dday(b,true)}${catTag(b)}
      <span class="subject">${bidTitle(b)}<small>${esc(b.org)}</small></span><b>${esc(amount(b))}</b>
      <small>${registerChip(b)}${due(b).replace(md(today),'오늘')}</small>${badge(b)}</a>`).join('') || '<p>7일 안에 마감하는 공고 없음</p>'}
    <a class="more" href="#/전체?range=7">마감 임박 ${week.length}건 전체 보기 →</a></section>
    <section class="panel blockers"><h2>막힌 것 · 필요한 것</h2>
    ${blocked.map(b=>`<a class="s2" href="${detailURL(b)}"><b>${bidTitle(b)}</b>${esc(b.pick.blocker)} · 담당 ${esc(b.pick.owner||'미정')}</a>`).join('') || '<small>지금 막힌 것 없음</small>'}</section></div>
    ${empty && authState==='ready'?sequence:''}
    <div class="categories">${categories.map(cat=>{
      const list=open.filter(b=>b.cat===cat).sort((a,b)=>compareNumbers(a.stamp,b.stamp,-1));
      return `<section class="panel"><div class="heading">${catTag({cat})}<h2>${list.length}건</h2>열린 공고</div>
        ${list.slice(0,3).map(b=>`<a href="${detailURL(b)}" class="recent">${bidTitle(b)}<small>${esc(amount(b))} · ${md(b.deadline)}</small></a>`).join('')}
        <a class="more" href="#/${cat}">${cat} 전체 보기 →</a></section>`;
    }).join('')}</div>
    <div class="panel collection"><b>수집 상태</b>${esc(collection())}${failedNote()?`<span class="fail-note">${esc(failedNote())}</span>`:''}<a href="${calendarURL(open)}" download="deadlines.ics" title="접수 마감일이 확인된 열린 공고만 다운로드">마감 캘린더(.ics)</a><a href="data/deadlines.ics" title="휴대폰 캘린더에 이 주소를 구독으로 추가하면 매일 갱신">구독 주소</a><a href="#sources">자료 출처 ${esc(meta.sources_count)}곳 →</a></div>`;
  const panel = $('#kpi-list');
  const buttons = document.querySelectorAll('[data-kpi]');
  for (const button of buttons) button.onclick = () => {
    if (!kpis[button.dataset.kpi][1]) {
      location.hash='#/진행';
      return;
    }
    const show = button.getAttribute('aria-expanded')!=='true';
    for (const item of buttons) item.setAttribute('aria-expanded',String(show && item===button));
    const [label,list,note] = kpis[button.dataset.kpi];
    panel.hidden = !show;
    panel.innerHTML = show ? `<h2>${label}</h2>${baseline&&label==='새 공고'?`<p>${note}</p>`:decisionRows(list)}` : '';
  };
}
function calendar(b) {
  if (!b.deadline) return '<button disabled>캘린더에 추가(.ics)</button>';
  return '<a class="'+(b.time?'':'all-day')+'" download="마감-'+esc(b.deadline)+'.ics" href="'+calendarURL([b])+'">캘린더에 추가'+(b.time?'(.ics)':'(시각 미확인 · 종일)')+'</a>';
}
function calendarURL(list) {
  const utc = ms => new Date(ms).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Bid Board//KO'];
  for (const b of list) {
    if (!b.deadline) continue;
    const start = b.time ? 'DTSTART:'+utc(b.deadlineMinute*60000) : 'DTSTART;VALUE=DATE:'+b.deadline.replaceAll('-','');
    const title = b.title.replace(/([\\;,])/g,'\\$1').replace(/\r?\n|\r/g,'\\n');
    lines.push('BEGIN:VEVENT','UID:'+encodeURIComponent(b.id)+'@bid-board','DTSTAMP:'+utc(Date.now()),start,
      'SUMMARY:접수 마감 · '+title,'END:VEVENT');
  }
  lines.push('END:VCALENDAR','');
  const ics = lines.map(line=>line.match(/.{1,18}/gu)?.join('\r\n ') || '').join('\r\n');
  return 'data:text/calendar;charset=utf-8,'+encodeURIComponent(ics);
}
function details(b) {
  const p = b.pick || {};
  const info = [['금액 원문',b.amount],['참가 조건',b.conds],['필요 서류',b.docs],['제출 방법',[b.methods.join(' · '),b.deadline_text].filter(Boolean).join(' · ')],
    ['진행 단계',[b.state,p.rank && p.rank+'순위',p.owner,p.next,p.blocker,savePick && p.pass_reason].filter(Boolean).join(' · ')]];
  return `<dl>${info.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc((k==='금액 원문'?v:clean(v))||'미확인')}</dd></div>`).join('')}</dl>
    <div class="controls">${(savePick?[...stages,'패스']:stages).map((s,i)=>`<button ${savePick?'data-bid="'+b.index+'" data-stage="'+s+'"':'disabled title="편집 권한자만"'} class="s${i}" aria-pressed="${s===b.state}">${s}</button>`).join('')}${calendar(b)}</div>
    <details><summary>과업 · 출처 상세</summary>${[b.work,b.cat!=='행사'&&b.unit,b.region,b.bid_no,b.source,b.grade].filter(Boolean).map(v=>esc(clean(v))).join('<br>')}</details>`;
}
function deadlineCell(b) {
  const notes = [b.registration && '등록 '+eventLabel(b.registration),
    b.opening && '개찰 '+eventLabel(b.opening), !b.deadline && b.opening && '원문 확인 필요'];
  return '<b class="'+(b.deadline?'':'unconfirmed')+'">'+(b.deadline?'제출 ':'')+due(b)+'</b>'+
    '<small>'+notes.filter(Boolean).join(' · ')+'</small>'+
    (/필참[^/]*지남/.test(b.deadline_text||'') ? tag('필참 설명회 지남','s4') : '')+
    (b.registration ? '<span class="registration" data-register-at="'+b.registerAt+'">'+
      (b.registerAt<Date.now()?tag('참가등록 마감 지남','s4'):'')+'</span>' : '')+
    (b.deadline ? '<div>'+dday(b)+(!b.time?' <small class="inline">시각 미확인</small>':'')+'</div>' : '');
}
function moneyNote(b) {
  if (b.amountValue!=null) return amountNote(b.amount);
  if (!b.amount?.trim()) return '—';
  if (/여행 제공/.test(b.amount)) return [b.amount.match(/\d+박\d+일/)?.[0],['승선','숙박','식비'].filter(v=>b.amount.includes(v)).join('·')].filter(Boolean).join(' ');
  return !b.link ? '원문 미확인' : unitTxt(b) || '—';
}
const photoRole = b => {
  if (b.cat==='행사' && /홍보/.test(b.title) && !/행사|축제|기념식/.test(b.title)) return '홍보 대행';
  if (b.cat==='행사') return /촬영|카메라|중계/.test(b.title) && !/대행|운영|용역/.test(b.title) ? '촬영 단독' : '행사 운영 포함';
  if (b.cat!=='사진') return '';
  const t = b.title+' '+clean(b.work);
  if (/졸업앨범/.test(t)) return '앨범 제작';
  if (/소식지|매거진|저널|소셜|SNS|미디어센터|크리에이터|콘텐츠 제작/.test(b.title)) return '사진 일부';
  return /사진/.test(b.title) ? '사진 주계약' : '사진 일부';
};
function row(b) {
  const open = expanded.has(b.index);
  const unit = unitTxt(b);
  const summary = clean(b.work)||b.task;
  return `<tr class="item ${b.closed || b.state==='패스'?'muted':''}" data-index="${b.index}">
    <td>${badge(b)}${b.pick?.rank?`<small>${esc(b.pick.rank)}순위</small>`:''}${page==='전체'?catTag(b):''}</td>
    <td>${photoRole(b)?tag(photoRole(b),/주계약|단독/.test(photoRole(b))?'s1':'s0')+' ':''}<button class="title" aria-expanded="${open}" aria-controls="detail-${b.index}">${bidTitle(b)}</button>
    ${b.schedule?`<small class="schedule">${esc(b.schedule)}</small>`:''}
    ${summary===b.schedule?'':`<small title="${esc(b.task)}">${esc(summary)}</small>`}</td>
    <td>${esc(b.org)}<small>${esc(b.regionLabel)}</small></td>
    <td class="money">${esc(amount(b,false))}<small>${esc(moneyNote(b))}</small>${unit && b.amountValue!=null?`<small>${esc(unit)}${unitFormula(b)?` = ${esc(unitFormula(b))}`:''}</small>`:''}</td>
    <td class="deadline">${deadlineCell(b)}</td>
    <td><small>${esc(clean(b.source).replace(/ 원문\(상세조회\)/,''))}</small>${link(b.link,'원문 열기','원문 미확인')}</td>
  </tr><tr class="detail" id="detail-${b.index}" ${open?'':'hidden'}><td colspan="6">${open?details(b):''}</td></tr>`;
}
function renderList(save=true) {
  $('.bids').setAttribute('aria-label',savePick?'공고 목록, 패스는 마지막에 표시':'공고 목록');
  if (!savePick && choice==='패스') choice='전체';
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
    7일 안 마감 ${list.filter(b=>within(b,7)).length} · 진행 중 ${list.filter(active).length}${savePick?' · 패스 '+list.filter(b=>b.state==='패스').length:''}
    ${(()=>{ const key=page==='행사'?'촬영 단독':page==='사진'?'사진 주계약':''; const hit=key?list.filter(b=>!b.closed&&photoRole(b)===key):[];
      return key?`<p class="role-pick">${tag(key,'s1')} ${hit.length?hit.map(b=>`<a href="${detailURL(b)}">${esc(b.title)}</a> <small>${esc(due(b))}</small>`).join(' · '):'해당 공고 없음'}</p>`:''; })()}`;
  $('#tabs').innerHTML=tabs.filter(t=>savePick || t!=='패스').map(t=>`<button data-tab="${t}" aria-pressed="${t===choice}">${t} ${matches.filter(b=>filterTab(b,t)).length}</button>`).join('');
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
  if (!tabs.includes(choice) || (!savePick && choice==='패스')) choice='전체';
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
function progressIntro(list) {
  if (authState!=='ready') {
    const login = authState==='anon' && $('#account > button');
    const title = authState==='pending'?'관리자 승인 대기':
      authState==='loading'?'팀 진행 상황을 불러오고 있어요':'팀 진행 상황은 로그인해야 보여요';
    return `<section class="progress-task locked"><h2>${title}</h2>
      <span>진행 중 — · ${progressHint()}<br>‘—’는 진행 건수를 아직 불러오지 못했다는 뜻이에요.</span>
      ${login?'<button id="progress-login">Google로 로그인</button>':''}</section>`;
  }
  if (!list.length) return `<section class="progress-task empty-task"><h2>오늘 내 할 일 0건</h2>
    <span>진행으로 담은 공고가 없어요.</span><a href="#/" id="review-bids">검토할 공고 보기</a></section>`;
  const current = Date.now();
  const task = nextDeadlines(list.filter(b=>b.state!=='결과' && b.pick.stage!=='패스'),current)
    .find(item=>Number.isFinite(item.at));
  if (!task) return '<section class="progress-task empty-task"><h2>오늘 내 할 일</h2><span>예정된 등록·제출 기한이 없어요.</span></section>';
  const {b,register} = task;
  const {date,time} = register?b.registration:{date:b.deadline,time:b.time};
  const when = date===dayKST(current)?'오늘':date===dayKST(current+DAY)?'내일':md(date);
  const defaults = {검토중:'원문·첨부 읽기',진행결정:'제출 일정과 필요 서류 확인',서류준비:'제출 서류 준비',
    견적:'견적·단가 확인',제출대기:'제출 전 최종 확인',제출완료:'접수 내역 확인'};
  const action = b.pick.next?.trim() || defaults[b.state];
  return `<section class="progress-task upcoming">
    <b>오늘 내 할 일 · ${when} ${time?time+'까지':'시각 미확인'} · ${register?'등록':'제출'}</b>
    <h2>${esc(action)}</h2><span>${bidTitle(b)} · ${esc(b.place || b.org || b.regionLabel || '기관 미확인')}</span>
    <a href="${detailURL(b)}">원문·체크리스트 열기</a></section>`;
}
function renderProgress(table=true) {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  params.set('view',table?'table':'board');
  history.replaceState(null,'',location.pathname+location.search+'#/진행?'+params);
  const list=authState==='ready'?bids.filter(b=>b.pick?.choice==='진행').sort(byDeadline):[];
  const intro = `<h1>진행 현황</h1>${progressIntro(list)}`;
  if (!list.length) {
    $('#progress').innerHTML=intro;
    const login=$('#progress-login');
    if (login) login.onclick=()=>$('#account > button')?.click();
    const review=$('#review-bids');
    if (review) review.onclick=()=>window.addEventListener('hashchange',()=>{
      $('.decision-cards')?.parentElement.scrollIntoView({block:'start'});
    },{once:true});
    return;
  }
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
    if (savePick && table) cells[0]=`<span class="rank-move">${esc(b.pick.rank||'—')}<button type="button" data-move="-1" data-bid="${b.index}" aria-label="순위 올리기 · ${esc(b.title)}">▲</button><button type="button" data-move="1" data-bid="${b.index}" aria-label="순위 내리기 · ${esc(b.title)}">▼</button></span>`;
    cells[5]=dday(b)+(b.deadline?`<small>${esc(due(b))}</small>`:'');
    return `<tr>${cells.map((v,i)=>`<td data-label="${columns[i]}">${v}</td>`).join('')}</tr>`;
  }).join('');
  $('#progress').innerHTML=`${intro}<div class="heading">
    <span>진행 중 ${list.filter(active).length}건 · 이번 주 제출 ${list.filter(b=>active(b)&&within(b,7)).length}건 · 막힌 것 ${list.filter(b=>b.pick.blocker).length}건</span>
    <button id="view">${table?'칸반으로 보기':'표로 보기'}</button><button id="copy">목록 텍스트 복사</button></div>
    ${table?`<div class="panel listing"><table><thead><tr>${columns.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`:
      `<div class="kanban">${stages.map((s,i)=>{
        const items=list.filter(b=>b.state===s);
        return `<section><h2>${tag(s,'s'+i)} ${items.length}</h2>${items.map(progressCard).join('')}</section>`;
      }).join('')}</div>`}`;
  $('#view').onclick=()=>renderProgress(!table);
  $('#progress').onclick=e=>{
    const btn=e.target.closest('[data-move]');
    if (!btn || !savePick) return;
    const order=[...list];
    const at=order.findIndex(b=>String(b.index)===btn.dataset.bid);
    const to=at+Number(btn.dataset.move);
    if (at<0 || to<0 || to>=order.length) return;
    [order[at],order[to]]=[order[to],order[at]];
    order.forEach((b,i)=>{ if (Number(b.pick.rank)!==i+1) savePick(b.id,{rank:i+1}); });
  };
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
window.boardAuthState=(state,{role}={})=>{
  authState=role==='pending'?'pending':state;
  if (!bids) return;
  if (!$('#home').hidden) renderHome(bids.filter(b=>!b.closed));
  if (!$('#progress').hidden) renderProgress(new URLSearchParams(location.hash.split('?')[1]).get('view')!=='board');
};
function applyPicks(items) {
  if (items && !Array.isArray(items)) items=items.id?[items]:Object.entries(items).map(([id,pick])=>({...pick,id}));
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
      const patch=stage==='패스'?{choice:'패스',rank:null,blocker:''}:{choice:'진행',stage,pass_reason:''};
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
  // Update visible registration warnings without rebuilding open details or forms.
  setInterval(()=>{
    // 날짜가 바뀌거나 열린 공고 마감 시각이 지나면, 입력 중이 아닐 때 다시 계산
    const crossed = dayKST(Date.now())!==today || bids.some(b=>!b.closed && b.end!==Infinity && b.end<Date.now());
    if (crossed && !document.activeElement?.matches('input,textarea,select')) { location.reload(); return; }
    const task = $('#progress .upcoming');
    if (task && !$('#progress').hidden) {
      const next = progressIntro(bids.filter(b=>b.pick?.choice==='진행'));
      if (task.outerHTML!==next) task.outerHTML=next;
    }
    const cards = $('.decision-cards');
    if (cards && !$('#home').hidden) {
      const next = decisionCards(bids.filter(b=>!b.closed));
      if (cards.innerHTML!==next) cards.innerHTML=next;
    }
    for (const el of document.querySelectorAll('.registration[data-register-at]')) {
      if (Number(el.dataset.registerAt) < Date.now()) {
        el.innerHTML = tag('참가등록 마감 지남','s4');
        el.removeAttribute('data-register-at');
      }
    }
  }, 15000);
  $('#status').hidden=true;
  showPage();
  window.addEventListener('hashchange',showPage);
}
start().catch(error=>{
  console.error(error);
  $('#status').hidden=false;
  $('#status').textContent='자료 불러오기 실패 · 새로고침 필요';
});
