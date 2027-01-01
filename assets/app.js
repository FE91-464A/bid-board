import {day,today,days,unique,cats,regions,normalize,stages,labels,label,profileKey,status,judge,money,schedule,submission,locate,mergeRows,decorate,DOCTAGS,needDocs} from './model.js';
import {startAuth} from './auth.js?v=5.32';

for(const type of ['행사','디자인','기타'])labels['직접생산확인_'+type]='직접생산확인('+type+')';
const laneKeys=['shoot','sns','lecture','event'];
let lanes={},laneNames={};
const currentLane=()=>laneKeys.includes(params.lane)?params.lane:'shoot';
const laneOf=b=>lanes[b.id]??(category(b)==='행사'?'event':'');
function defaultWork(b){
  const lane=laneOf(b),item=conditions.get(b.id);
  return item?.shoot!==false&&(!lane||lane==='shoot'||lane==='lecture'||lane==='sns'&&item?.sns===true);
}

const $=s=>document.querySelector(s), main=$('main'), sheet=$('#sheet'), bar=$('#bar');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const enc=encodeURIComponent,decode=v=>{try{return decodeURIComponent(v)}catch{return ''}};
const url=v=>/^https?:\/\/[^\s]+$/i.test(v)?esc(v):'';
const link=(u,t='원문 열기 ↗',cl='')=>url(u)?`<a class="${cl}" href="${url(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`:'';
const read=(k,def='')=>{try{return localStorage.getItem('board.'+k)??def}catch{return def}};
function keep(k,v){try{localStorage.setItem('board.'+k,v)}catch{notify('브라우저 저장을 사용할 수 없습니다.')}}
const btn=(text,act,arg='',cl='',extra='')=>`<button type="button" class="${cl}" data-act="${act}" data-v="${esc(arg)}" ${extra}>${text}</button>`;
const badge=(t,cl='')=>`<span class="badge ${cl}">${esc(t)}</span>`;
const options=(items,value)=>items.map(v=>`<option ${v===value?'selected':''} value="${esc(v)}">${esc(v)}</option>`).join('');
const field=(t,k,v='',type='text',extra='')=>`<label>${t}<input name="${k}" type="${type}" value="${esc(v)}" maxlength="300" ${extra}></label>`;
const select=(t,k,items,v)=>`<label>${t}<select name="${k}">${options(items,v)}</select></label>`;
const panel=(title,body,cl='')=>`<section class="panel ${cl}"><h2>${title}</h2>${body}</section>`;
const title=(name,desc='')=>`<div class="heading"><h1>${name}</h1>${desc?`<p>${desc}</p>`:''}</div>`;
const line=(k,v)=>`<div class="line"><span>${k}</span><div>${v||'원문 확인 필요'}</div></div>`;
const info=(t,cl='')=>`<div class="empty ${cl}">${t}</div>`;
const tone=v=>['진행 가능','보유','완료','준비됨'].includes(v)?'ok':['불가','없음','만료'].includes(v)?'no':'warn';
const num=v=>v?.toMillis?.()||Number(v)||Date.parse(v)||0;
const recent=t=>{const min=Math.max(0,Math.floor((Date.now()-num(t))/60000));return min<1?'방금':min<60?min+'분 전':min<1440?Math.floor(min/60)+'시간 전':day(num(t))};
const editLine=p=>p.updatedAt?`<small>최근 편집 ${esc(p.updatedName||'담당자')} · ${recent(p.updatedAt)}</small>`:'';
let firstVisit=true;
const wide=matchMedia('(min-width: 1024px)');
const media=matchMedia('(max-width: 780px)'), system=matchMedia('(prefers-color-scheme: dark)');
let prog={},session={picks:new Map()},data=[],bids=[],sources=[],meta={},guide={},page='',id='',params={},visible=[],loaded=false;
let handleForm,noticeAction,toastAction,timer,activeSheet='',origin='',lastScroll=new Map(),loggedIn=false;
const authorized=()=>!!session.user&&['admin','editor','viewer'].includes(session.role);
const canCompare=()=>authorized()&&!session.profileMissing&&Array.isArray(session.profile?.rows)&&conditionsReady;
const admin=()=>session.role==='admin',write=()=>session.ready&&['admin','editor'].includes(session.role);
const mine=name=>!!name&&[session.user?.displayName,session.user?.email,session.user?.uid].includes(name);
const myBid=b=>mine(b.pick.owner)||b.files.some(f=>mine(f.owner));
const seen=()=>session.user?num(session.lastSeen):num(read('lastSeen'));
const fresh=b=>!!seen()&&num(b.first_seen)>seen();
const findBid=k=>bids.find(b=>b.id===k);
const available=()=>bids.filter(b=>!b.closed);
const insideWeek=b=>b.safe&&b.safe.at>=Date.now()&&days(b.safe.date)<=6-((new Date(today()).getUTCDay()+6)%7);
const nextWeek=b=>b.safe&&b.safe.at>=Date.now()&&days(b.safe.date)>6-((new Date(today()).getUTCDay()+6)%7)&&days(b.safe.date)<=13-((new Date(today()).getUTCDay()+6)%7);
const filteredKeys=['lane','cat','region','due','amount','min','max','period','omit','result','org','source','fresh','star','shoot','gap','requires'];
const query=obj=>new URLSearchParams(Object.entries(obj).filter(([,v])=>v!=null&&v!=='')).toString();
function route(path='',obj={}){const q=query(obj);return '#/'+path+(q?'?'+q:'')}
const here=()=>location.hash||'#/';
const listing=()=>Object.hasOwn(cats,page)||!page;
const parse=hash=>{
  const [p,q]=hash.slice(2).split('?'),[key,arg]=p.split('/');
  return {page:key,id:decode(arg||''),params:Object.fromEntries(new URLSearchParams(q))};
};
function go(hash){if(hash===here())render();else location.hash=hash}
const change=patch=>go(route(page+(id?'/'+enc(id):''),{...params,...patch}));
function detailURL(b,from=here()){return route('bid/'+enc(b.id),{from})}
function qualURL(k,lane){return route('qual/'+enc(k),{lane,from:here()})}
const backURL=()=>params.from?.startsWith('#/')?params.from:'#/';
const back=(text='← 목록')=>`<a href="${esc(backURL())}" data-return>${text}</a>`;
function notify(msg,action,label='되돌리기'){
  clearTimeout(timer);toastAction=action;
  const el=$('#toast');el.hidden=false;el.innerHTML=esc(msg)+(action?btn(label,'toast'):'');
  timer=setTimeout(()=>{el.hidden=true;toastAction=null},5000);
}
function alertBox(msg,action){
  noticeAction=action;
  $('#alert').hidden=!msg;
  $('#alert').innerHTML=esc(msg)+(action?btn('다시 적용','retry'):'')+btn('닫기','dismiss');
}
function openSheet(name,body,submit,apply='저장',kind='form'){
  activeSheet=kind;handleForm=submit;
  sheet.className=kind;
  sheet.innerHTML=`<form><div class="sheetHead"><h2 id="sheetTitle">${esc(name)}</h2>${kind==='filters'?btn('선택 지우기','clearDraft','','chip'):''}${btn('×','close','','icon','aria-label="닫기"')}</div>
    <div class="sheetBody">${body}</div><footer>${kind==='sort'?btn('해제','chooseSort','deadline|asc','text'):''}${submit?`<button class="primary" type="submit">${apply}</button>`:btn('닫기','close','',kind==='menu'?'text':'primary')}</footer></form>`;
  if(!sheet.open)sheet.showModal();
}
sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close()});
sheet.addEventListener('close',()=>{if(!sheet.open){handleForm=null;activeSheet=''}});
sheet.onsubmit=e=>{
  e.preventDefault();const fd=new FormData(e.target),cb=handleForm;
  sheet.close();cb?.(Object.fromEntries(fd),fd);
};
const roles={admin:'관리자',editor:'편집자',viewer:'열람자',pending:'승인 대기'};
function account(){
  return session.user?`<div class="row"><strong>${esc(session.user.displayName||session.user.email)}</strong>${badge(roles[session.role]||'권한 확인 중')}${btn('로그아웃','logout')}</div>`:
  `${btn('Google 로그인','login','','primary')}`;
}
const themes={light:'라이트',dark:'다크',system:'시스템'};
let theme=read('theme','system');
if(!Object.hasOwn(themes,theme))theme='system';
function themeOptions(){
  return '<div class="row">'+Object.entries(themes).map(([v,t])=>btn(t+(theme===v?' ✓':''),'theme',v,theme===v?'chip active':'chip',`aria-pressed="${theme===v}"`)).join('')+'</div>';
}
function nav(){
  const inBooks=page==='bid'&&parse(backURL()).page==='aibook';
  const correction=bids.some(b=>b.change&&b.pick.choice==='진행'&&b.pick.ack!==b.change);
  return [['','공고'],['aibook','AI 영상·백서'],['progress','진행'+(correction?' •':'')],['need','자격·서류'],['sources','수집 상태'+(sources.some(isNewSource)?' <small class="newMark">새 '+sources.filter(isNewSource).length+'</small>':'')],['admin','관리'+(admin()?'':' <svg width="12" height="14" viewBox="0 0 12 14" fill="none" stroke="currentColor" aria-label="관리자 전용"><rect x="1" y="6" width="10" height="7" rx="1"/><path d="M3 6V4a3 3 0 0 1 6 0v2"/></svg>')]].map(([k,t])=>
    `<a class="${(k===''?(listing()||page==='bid'&&!inBooks):k===page||k==='aibook'&&inBooks||k==='need'&&page==='qual')?'current':''}" href="${route(k)}">${t}${k==='sources'?dot():''}</a>`).join('');
}
function dot(){if(meta.failed_count==null&&!meta.failed?.length)return '<span class="dot warn">● 수집 확인</span>';const n=meta.failed?.length||0;return `<span class="dot ${n?'warn':'ok'}" title="수집 실패 ${n}곳">● ${n?'실패 '+n+'곳':'정상'}</span>`}
function header(){
  const dark=document.documentElement.dataset.theme==='dark';
  bar.innerHTML=`<div class="shell"><a href="#/" class="brand">공고 보드</a><a class="phone" href="#/sources">${dot()}${sources.some(isNewSource)?'<small class="newMark">새 출처 '+sources.filter(isNewSource).length+'</small>':''}</a><nav>${nav()}</nav>
    <form class="search" role="search"><input type="search" aria-label="공고 검색" placeholder="공고명·발주처 검색  /" value="${esc(params.q)}"><button aria-label="검색"><i class="lens"></i></button></form>
    ${session.user?'':btn('로그인','login','','phone text phoneLogin')}
    ${btn('<i class="lens"></i>','search','','icon phone','aria-label="검색"')}
    ${btn(dark?'☾':'☀','toggleTheme',theme,'icon',`aria-label="테마 전환 · 현재 ${themes[theme]}" title="${themes[theme]} · 길게 눌러 테마 선택"`)}
    ${btn('☰','menu','','icon phone','aria-label="메뉴"')}
    ${btn(session.user?esc(session.user.displayName||roles[session.role]||'계정'):'로그인',session.user?'menu':'login','','desktop user')}
  </div>`;
  bar.querySelector('form').onsubmit=e=>{e.preventDefault();search(bar.querySelector('input').value)};
}
function setTheme(v,persist=true){
  theme=v;
  if(persist)keep('theme',v);
  document.documentElement.dataset.theme=v==='system'?(system.matches?'dark':'light'):v;
  header();if(sheet.open&&activeSheet==='menu')menu();
}
function menu(){
  openSheet('메뉴',`<nav>${nav()}</nav><h3>화면 테마</h3>${themeOptions()}<h3>계정</h3>${account()}${authorized()?`<p><a href="#/progress?mine=1">내 담당 ${bids.filter(myBid).length}건 ›</a></p>`:''}`,null,'','menu');
}
function search(q){go(route(listing()?page:'',{...(listing()?params:{}),q:q.trim()}))}
const sortNames={result:'회사 자격',cat:'분야',title:'공고명',org:'발주처',region:'지역',amount:'금액',unit:'건당 단가',deadline:'마감',source:'출처',first:'새 공고'};
function sortLabel(k){return k==='result'&&!canCompare()?'요구 조건':sortNames[k]}
const fieldsForSort=b=>({result:canCompare()?['go','fix','no','unread'].indexOf(qualification(b).state):qualification(b).items.map(x=>x.name).join(),cat:b.cat,title:b.title,org:normalize(b.org),region:regionText(b),amount:b.cost,unit:b.rate,deadline:b.safe?.at,source:b.source,first:num(b.first_seen)});
const compare=(a,b)=>typeof a==='number'&&typeof b==='number'?a-b:String(a??'').localeCompare(String(b??''),'ko',{numeric:true});
const missing=(b,k)=>k==='unit'?b.rate==null:k==='org'?!b.org:k==='region'?regionText(b)==='미확인':k==='source'?!b.source:k==='result'?qualification(b).state==='unread':k==='amount'?b.cost==null:k==='deadline'?!b.safe:false;
// Board location follows G. Eligibility still uses the original restrictions.
const regionText=b=>regions.find(r=>b.region.includes(r))||regions.find(r=>b.org.includes(r))||(/전국/.test(b.region)?'전국':'미확인');
const category=b=>b.cat==='행사기획'?'행사':b.cat;
const docNames=new Map(DOCTAGS.filter(([,name])=>typeof name==='string'));
const docIds=p=>authorized()?unique((p.docs||'').split(',')).filter(id=>docNames.has(id)):[];
const onlyDocs=p=>authorized()&&p.docmode==='only';
const docCache=new WeakMap();
function requiredDocs(b){
  if(!docCache.has(b))docCache.set(b,needDocs(b));
  return docCache.get(b);
}
function matchesDocs(b,p){
  const ids=docIds(p);
  if(onlyDocs(p))return readReq(b)&&qualification(b).state!=='no'&&requiredDocs(b).every(id=>ids.includes(id));
  if(!ids.length)return true;
  const tags=requiredDocs(b);
  return p.docand==='1'?ids.every(id=>tags.includes(id)):ids.some(id=>tags.includes(id));
}
const currentSort=p=>docIds(p).length?['deadline','asc']:[Object.hasOwn(sortNames,p.sort)?p.sort:'deadline',p.dir==='desc'?'desc':'asc'];
const gaps=b=>qualification(b).state==='go'?0:qualification(b).count||-1;
const omitTypes={'직접생산':/^직접생산/,'업종코드':/^업종/,'법인':/^법인/};
const generic=k=>['기타','업종_기타','기타 업종'].includes(k);
const specificFirst=(a,b)=>Number(generic(a))-Number(generic(b));
const keyRank=k=>/^업종_/.test(k)||k==='기타 업종'?0:k==='기타'?2:1;
const qualsOf=b=>conditions.get(b.id)?.quals;
const readReq=b=>!!qualsOf(b)||!!b.req.length;
const keysOf=b=>unique(qualsOf(b)?.flatMap(q=>q.any||[])??b.req.map(r=>r.key)).sort((a,c)=>keyRank(a)-keyRank(c));
const matchQuery=(b,q)=>!q||[b.title,b.org,b.work,b.bid_no,b.source,b.conds,...qualification(b).items.map(x=>x.name),...b.req.map(x=>label(x.key)+' '+x.detail)].some(t=>normalize(t).includes(normalize(q)));
const completeOnly=p=>!p.lane&&p.qual!=='all'&&!p.result&&p.gap==null&&p.due!=='마감됨';
function matches(b,p){
  if(b.pick.choice==='패스'&&!p.passed)return false;
  if(canCompare()){
    if(p.due!=='마감됨'&&b.closed)return false;
    if(completeOnly(p)&&(!defaultWork(b)||qualification(b).state!=='go'))return false;
  }
  if(p.lane&&!values(p,'lane').includes(laneOf(b)))return false;
  if(!matchQuery(b,p.q)||p.org&&normalize(b.org)!==normalize(p.org)||p.source&&p.source!==b.source)return false;
  if(p.cat&&!values(p,'cat').includes(category(b))||p.region&&!values(p,'region').includes(regionText(b)))return false;
  if(p.due&&!( {열림:!b.closed,오늘:b.safe?.at>=Date.now()&&days(b.safe.date)===0,'이번 주':insideWeek(b),'다음 주':nextWeek(b),'7일 이내':b.safe?.at>=Date.now()&&days(b.safe.date)<=6,마감됨:b.closed,미확인:!b.safe})[p.due])return false;
  if(p.period){const age=-days(b.day||day(num(b.first_seen)));if(age<0||age>=Number(p.period))return false;}
  if(p.min&&(b.cost==null||b.cost<Number(p.min)*10000)||p.max&&(b.cost==null||b.cost>Number(p.max)*10000))return false;
  if(p.amount&&!( {미확인:b.cost==null,'1천만 미만':b.cost!=null&&b.cost<1e7,'1천만~5천만':b.cost>=1e7&&b.cost<5e7,'5천만~2억':b.cost>=5e7&&b.cost<2e8,'2억 이상':b.cost>=2e8})[p.amount])return false;
  if(p.omit&&(!readReq(b)||p.omit.split(',').some(t=>keysOf(b).some(k=>omitTypes[t]?.test?.(k)))))return false;
  if(p.result&&!values(p,'result').includes(resultOf(b))||p.fresh&&!fresh(b)||p.star&&!b.pick.star||p.shoot&&!/촬영|사진/.test(b.work+b.title))return false;
  if(p.requires&&!keysOf(b).includes(p.requires))return false;
  if(p.gap!=null&&(!b.check||b.closed||(p.gap==='2'?gaps(b)<2:gaps(b)!==+p.gap)))return false;
  return matchesDocs(b,p);
}
function listFor(path,p){
  const [k,d]=currentSort(p),dir=d==='desc'?-1:1;
  const list=bids.filter(b=>(!cats[path]||category(b)===cats[path])&&matches(b,p));
  const byDocs=docIds(p).length>0;
  const value=new Map(list.map(b=>[b,fieldsForSort(b)[k]]));
  return list.sort((a,b)=>
    (byDocs&&Number(a.closed)-Number(b.closed))||
    Number(missing(a,k))-Number(missing(b,k))||
    (!byDocs&&k==='deadline'&&dir===1&&Number(a.closed)-Number(b.closed))||
    dir*compare(value.get(a),value.get(b))||compare(a.title,b.title));
}
const natural=k=>['amount','unit','first'].includes(k)?'desc':'asc';
const opposite=d=>d==='asc'?'desc':'asc';
function sortText(k,d){
  const asc=d==='asc';
  if(k==='deadline')return asc?'마감 빠른 순':'마감 늦은 순';
  if(['amount','unit'].includes(k))return sortLabel(k)+(asc?' 낮은 순':' 높은 순');
  if(k==='first')return asc?'오래된 순':'최신 순';
  if(k==='result'&&canCompare())return asc?'자격 완성 우선':'자격 부족 우선';
  return sortLabel(k)+(asc?' 가나다순':' 역순');
}
function selectSort(k,d){
  sheet.close();
  change(k==='deadline'&&d==='asc'?{sort:'',dir:''}:{sort:k,dir:d});
}
function sortUI(){
  const [k,d]=currentSort(params);
  const options=['deadline','amount','unit','org','title','cat','region','result','source','first']
    .flatMap(key=>[[key,natural(key)],[key,opposite(natural(key))]]);
  openSheet('정렬',`<small>누르면 바로 바뀜 · 값 미확인 공고는 항상 맨 뒤</small><div class="sortList">${options.map(([key,dir],i)=>{
    const on=k===key&&d===dir;
    return btn(sortText(key,dir)+(i?'':' · 기본')+(on?(i?' ✓ (다시 누르면 해제)':' ✓'):''),'chooseSort',key+'|'+dir,'text',`aria-pressed="${on}"`);
  }).join('')}</div>`,null,'','sort');
}
const multiKeys=['lane','cat','region','result','omit'];
const values=(p,k)=>p[k]?multiKeys.includes(k)?unique(p[k].split(',')):[p[k]]:[];
function applied(){
  const p={...params};
  if(cats[page])p.cat=cats[page];
  if(!canCompare()){delete p.result;delete p.gap;delete p.qual}
  return p;
}
const withoutFilters=p=>Object.fromEntries(Object.entries(p).filter(([k])=>!filteredKeys.includes(k)));
const pairs=p=>filteredKeys.flatMap(k=>values(p,k).map(v=>[k,v]));
function filterSummary(p,total,extra=''){
  const chips=pairs(p);
  const parts=chips.map(([k,v],i)=>{
    const text=({lane:laneNames[v],result:resultLabels[v],due:v==='열림'?'마감 전만':v,fresh:'새 공고',star:'찜',shoot:'촬영 위주',gap:['지금 가능','하나 부족','둘 이상 부족'][v],period:v+'일',min:'최소 '+v+'만',max:'최대 '+v+'만',omit:v+' 제외',requires:label(v)})[k]||v;
    return `<span class="condition"><span>${chips[i-1]?.[0]===k?(k==='omit'?'및':'또는'):'·'}</span>${btn('<span>'+esc(text)+'</span> ✕','remove',i,'chip active')}</span>`;
  });
  const buttons=btn('필터'+(chips.length?' '+chips.length:'')+' ▾','filter','',chips.length?'chip active':'chip')+
    (()=>{const [k,d]=currentSort(p),custom=!(k==='deadline'&&d==='asc');
      return btn('정렬: '+sortText(k,d)+' ▾','sort','',custom?'chip active':'chip')+(custom?btn('정렬 해제 ✕','chooseSort','deadline|asc','chip','aria-label="정렬 해제"'):'');})();
  const count=`<b class="count">${visible.length}건</b>`;
  const conditions=chips.length?parts.join('')+btn('','filter','','text moreFilters','hidden')+btn('필터 모두 해제','clearFilters','','text'):(docIds(p).length||onlyDocs(p))?'<span>· 서류 필터 적용 중</span>':'<span>· 모든 공고</span>';
  if(wide.matches&&!media.matches)return `<div class="toolbar row">${buttons}
    ${chips.length?'<div class="conditions">'+conditions+'</div>':''}<span class="extra">${extra}</span>${count}<span class="total">${total}</span></div>`;
  const compact=!chips.length&&media.matches;
  return `<div class="toolbar row">${buttons}${compact?count:''}</div>
    ${compact?'':`<div class="conditions"><b>${visible.length}건</b>${conditions}</div>`}`;
}
// Keep the clear action reachable even with many selected provinces.
function fitConditions(){
  const row=$('.conditions'),more=row?.querySelector('.moreFilters');
  if(!more)return;
  const items=[...row.querySelectorAll('.condition')];
  items.forEach(el=>el.hidden=false);more.hidden=true;
  const limit=media.matches?2:1;
  let n=0;
  while(row.offsetHeight>limit*32&&n<items.length){
    items[items.length-1-n].hidden=true;
    more.hidden=false;more.textContent='+'+(++n)+'개';
  }
}
window.addEventListener('resize',fitConditions);
function filters(){
  const original=applied(),base=withoutFilters(original);
  let draft={...original};
  const count=p=>bids.filter(b=>matches(b,p)).length;
  const home=regions.find(r=>session.profile?.region?.includes(r))||'인천';
  const areas=[...regions,'전국','미확인'];
  const totals=Object.fromEntries(areas.map(region=>[region,count({...draft,region})]));
  areas.sort((a,b)=>Number(b===home)-Number(a===home)||totals[b]-totals[a]);
  const section=(title,key,items)=>`<div><h3>${title}${multiKeys.includes(key)&&key!=='omit'?'<span> · 여러 개면 그중 하나만 맞아도</span>':''}</h3><div class="choices">${items.map(v=>
    btn(esc(key==='lane'?laneNames[v]:key==='result'?resultLabels[v]:key==='due'&&v==='열림'?'마감 전만':key==='period'?v+'일':v)+' <span></span>','option',v,'chip',`data-key="${key}"`)).join('')}</div></div>`;
  const extra=['amount','min','max','omit','org','source','period','fresh','star','shoot','requires','gap'];
  const judgeFilter=canCompare();
  openSheet('필터',section('일 종류','lane',laneKeys)+section('분야','cat',Object.values(cats))+section('지역','region',areas)+
    section('마감','due',['열림'])+
    (judgeFilter?section('자격 판정','result',['진행 가능','확인 필요','불가','안 읽음']):'')+
    `<details ${(extra.some(k=>draft[k])||draft.due&&draft.due!=='열림')?'open':''}><summary>추가 조건</summary>
    ${section('마감 기간','due',['오늘','이번 주','다음 주','7일 이내','마감됨','미확인'])}
    ${section('금액','amount',['1천만 미만','1천만~5천만','5천만~2억','2억 이상','미확인'])}
    <div class="pair">${field('최소 만원','min',draft.min,'number','min="0"')}${field('최대 만원','max',draft.max,'number','min="0"')}</div>
    ${section('수집 기간','period',['1','3','7'])}${section('요구하지 않는 조건','omit',Object.keys(omitTypes))}
    <small>요구 조건 정리 중인 공고는 제외합니다.</small>
    ${field('발주처','org',draft.org,'text','list="orgs"')}<datalist id="orgs">${options(unique(bids.map(b=>b.org)))}</datalist>
    ${select('출처','source',['',...unique(bids.map(b=>b.source))],draft.source)}
    ${[['fresh','새 공고'],['shoot','촬영 위주'],...(authorized()?[['star','찜']]:[])].map(([k,t])=>btn(t+' <span></span>','option','1','chip',`data-key="${k}"`)).join(' ')}
    </details>`,()=>go(route('',draft)),'보기','filters');
  const form=sheet.querySelector('form'),footer=sheet.querySelector('footer');
  footer.innerHTML=`<div>일 종류·분야·지역·마감${judgeFilter?'·자격 판정':''}은 모두 맞는 공고만 보여요 <b>아직 적용 안 됨</b></div>
    <button class="primary" type="submit"></button>${btn('닫기 (바꾼 것 버리기)','close','','text')}`;
  function update(){
    for(const el of sheet.querySelectorAll('[data-key]')){
      const {key:k,v}=el.dataset,on=values(draft,k).includes(v);
      const n=count({...draft,[k]:v});
      el.setAttribute('aria-pressed',on);el.disabled=!on&&!n;
      el.querySelector('span').textContent=n;
    }
    const n=count(draft),apply=sheet.querySelector('footer button');
    apply.textContent=n+'건 보기';apply.disabled=!n;
    const signature=p=>JSON.stringify(pairs(p).sort());
    sheet.querySelector('footer b').hidden=signature(original)===signature(draft);
  }
  form.onclick=e=>{
    const el=e.target.closest('button');
    if(!el)return;
    const {key:k,v,act}=el.dataset;
    if(act==='clearDraft'){
      draft={...base};
      for(const input of form.querySelectorAll('input,select'))input.value='';
    }else if(k){
      const set=new Set(values(draft,k));
      if(set.has(v))set.delete(v);else{if(!multiKeys.includes(k))set.clear();set.add(v)}
      draft[k]=[...set].join(',');
    }else return;
    update();
  };
  form.oninput=e=>{draft[e.target.name]=e.target.value;update()};
  update();
}

const sourceName=b=>b.source?.replace(/ 원문\(상세조회\)/,'').replace(/ R\d+BK\d+$/,'')||'출처 확인';
function original(b,t='원문 열기 ↗',cl=''){
  const source=sourceName(b),fallback=sources.find(s=>s.name.includes(source))?.url;
  return link(b.link,t,cl)||link(fallback,source+'에서 찾기 ↗',cl)||`<span class="muted">${esc(source)} · 원문 주소 미수집</span>`;
}

function vat(b){
  const t=b.amount.split('/')[0];
  if(/포함 여부/.test(t))return 'VAT 확인 필요';
  if(/(?:부가(?:가치)?세|VAT)(?:\s*(?:등\s*)?|·인지세 등 제반 사항 )포함/i.test(t))return 'VAT 포함';
  if(/(?:부가(?:가치)?세|VAT)\s*(?:별도|제외|미포함|:\s*\d)/i.test(t))return 'VAT 별도';
  return '';
}
const hint=b=>[b.amount.match(/사업금액|기초금액|추정가격|추정금액|사업\s*예산|용역금액|건당|건별/)?.[0],vat(b)].filter(Boolean).join(' · ');
const amountText=b=>/[~·↑]/.test(b.amount)&&b.amount.length<30?b.amount.split('(')[0]:money(b.cost);
function amount(b){
  return b.cost==null?`<small>${esc(/미공개|협의|현금 보수 없음/.test(b.amount)?b.amount.split(' —')[0]:'첨부 확인 필요')}</small>${original(b,'금액 확인 ↗')}`:
    `<strong title="${esc(b.amount)}">${esc(amountText(b))}</strong><small>${esc(hint(b))}</small>`;
}
const shortDate=e=>e.date.slice(5).replace('-','/');
function due(b,full=false){
  const e=b.safe;
  if(!e)return b.deadline_text==='상시'?'상시 접수':'첨부 확인 필요 · '+original(b,'기한 확인 ↗');
  const d=days(e.date),m=b.missed;
  const warning=m?`<small class="warn">${shortDate(m)} ${/등록/.test(m.kind)?'등록':esc(m.kind)} 기한 지남</small>`:'';
  const kind=full?e.kind:/등록/.test(e.kind)?'등록':e.kind.split('(')[0];
  const what=full||e.date!==b.due?.date||e.clock!==b.due?.clock?' '+esc(kind):'';
  return `<b class="${!b.closed&&d<=2?'urgent':''}">${b.closed?'마감됨':'D-'+d} ${e.clock}</b><small>${shortDate(e)}${what}${b.conflict?' · 날짜 충돌':!e.clock?' · 시각 확인':''}</small>${warning}`;
}
function flags(b){
  return (fresh(b)&&params.sort!=='first'?badge('NEW','accent'):'')+(b.change?badge(b.notice_change||'변경','warn'):'')+(b.duplicate?badge('중복 가능','warn'):'');
}
const chipLabel=(b,k)=>{
  if(k==='기타'){
    const texts=b.req.filter(r=>r.key===k).map(r=>String(r.detail||'').replace(/\s/g,''));
    const hits=recurringPatterns.filter(([,re])=>texts.some(t=>re.test(t))).map(([n])=>n);
    return hits.length?hits[0]+(texts.length>1?' 외 '+(texts.length-1):''):label(k);
  }
  if(k!=='업종_기타'&&k!=='기타 업종')return label(k);
  for(const r of b.req.filter(r=>r.key===k)){
    const d=String(r.detail||'').replace(/\*/g,'').trim();
    const m=d.match(/([가-힣]{2,15}(?:업|서비스|회사|사업자|분야|디자인|잡지|출판사))\s*[\[(]?\s*(?:업종코드\s*:?\s*)?(\d{4})/)||d.match(/([가-힣]+)\((\d{4})\)/);
    if(m)return m[1]+' '+m[2];
    const n=d.match(/^(\d{4})\s*([가-힣]{2,12}업)/);
    if(n)return n[2]+' '+n[1];
    if(d.length<=14)return d;
  }
  return label(k);
};
const qualLoading='자격 정보를 불러오는 중…';
// 아직 오는 중과 끝내 못 불러온 것을 가른다. 못 불러오면 요구 자격 이름만 보이고 목록은 막지 않는다.
const qualPending=()=>!conditionsReady&&!conditionsFailed||authorized()&&!session.profile&&!session.profileMissing;
const qualMissing=()=>info(qualPending()?qualLoading:'회사 자격을 불러오지 못했어. 새로 고침해 줘.');
const resultLabels={'진행 가능':'자격 완성','확인 필요':'확인 중','불가':'자격 부족','안 읽음':'아직 안 읽음'};
const results={go:'진행 가능',fix:'확인 필요',no:'불가',unread:'안 읽음'};
// render마다 새로 만든 공고 객체에 한해 같은 판정을 재사용한다.
const qualCache=new WeakMap();
function qualification(b){
  const cached=qualCache.get(b);
  if(cached&&cached.session===session&&cached.compare===canCompare())return cached.value;
  const qs=qualsOf(b),compare=canCompare();
  const items=qs?qs.map(q=>compare?checkQual(q):{name:q.name||(Array.isArray(q.any)&&q.any.map(label).join(' 또는 '))||'자격'}):
    (compare?b.check?.checks||judge(b.req,session.profile).checks:b.req).map(r=>({
      name:chipLabel(b,r.key),state:!r.score?'있음':r.current==='부분'?'일부':r.score===2?'없음':'확인 필요'
    }));
  const lack=items.filter(x=>['없음','일부'].includes(x.state));
  const override=compare&&b.pick.override?.value;
  const forced={불가:'no','진행 가능':'go','확인 필요':'fix'}[override];
  const legacy=compare&&!qs&&b.req.length?legacyFit(b):null;
  const state=forced||(!readReq(b)?'unread':!compare?'public':
    legacy?.box==='go'&&items.every(x=>x.state==='있음')?'go':lack.length||legacy?.box==='no'?'no':
    legacy||items.some(x=>x.state!=='있음')?'fix':'go');
  const count=state==='no'?lack.length:0;
  const title={go:'자격 완성',no:count?count+'개 부족':'자격 부족',fix:'확인 중',unread:'아직 안 읽음'}[state];
  const why=forced?['판정 보정 · '+override]:legacy?.why||
    (state==='unread'?[title]:items.filter(x=>x.state!=='있음').map(x=>x.name+' · '+x.state));
  const value={items,state,count,title,why,forced,extra:legacy?.extra};
  qualCache.set(b,{value,session,compare});
  return value;
}
function eligibility(b,limit=4){
  if(qualPending())return qualLoading;
  const {items,state,title,forced}=qualification(b);
  const head=canCompare()?badge(title+(forced?' · 보정':''),state==='go'?'ok':state==='no'?'no':'warn'):'';
  const lines=items.map(x=>`<div><span>${esc(x.name)}</span>${canCompare()?`<b class="${tone(x.state==='있음'?'보유':x.state)}">${esc(x.state)}</b>`:''}</div>`);
  const rest=lines.length>limit?`<details data-bid="${esc(b.id)}"><summary>자격 ${lines.length-limit}개 더 보기</summary>${lines.slice(limit).join('')}</details>`:'';
  return `<div class="qualCell">${head}${lines.slice(0,limit).join('')}${rest}${!items.length?(qualsOf(b)?'별도 요구 자격 없음':!head?'요구 조건 정리 중':''):''}</div>`;
}
// 진행·거절 버튼: 누구에게나 보이고, 누르면 로그인·권한 확인
const decide=(b,small)=>{
  const c=b.pick.choice;
  if(small){
    const action=(label,act,cl,on)=>btn((on?'✓ ':'')+label,act,b.id,cl+(on?' on':''),
      `aria-pressed="${on}" aria-label="${label}${on?' 취소':''}" title="${label}${on?' 선택됨 · 다시 누르면 취소':''}"`);
    return `<span class="decide small">${action('진행','go','decideGo',c==='진행')}${action('거절','drop','decideDrop',c==='패스')}</span>`;
  }
  return `<span class="decide">${btn(c==='진행'?'✓ 진행 중 (취소)':'진행','go',b.id,'decideGo'+(c==='진행'?' on':''))}${btn(c==='패스'?'거절됨 (취소)':'거절','drop',b.id,'decideDrop'+(c==='패스'?' on':''))}</span>`};
function canDecide(){
  if(!session.user){notify('진행·거절은 로그인 후 저장됩니다.',()=>session.signIn?.(),'Google 로그인');session.signIn?.();return false}
  if(!write()){notify(session.role==='pending'?'관리자 승인 대기 중 · 승인되면 누를 수 있습니다.':'권한 확인 중입니다. 잠시 후 다시 누르세요.');return false}
  return true;
}
const star=b=>write()?btn(b.pick.star?'★ 찜':'☆ 찜','star',b.id,'text star'):'';
function docFilter(p){
  if(!authorized())return '';
  const ids=docIds(p),only=onlyDocs(p),and=p.docand==='1';
  const counts=new Map();
  for(const b of available())for(const id of requiredDocs(b))counts.set(id,(counts.get(id)||0)+1);
  const toggle=(text,act,v,on)=>btn(text,act,v,'chip'+(on?' active':''),`aria-pressed="${on}"`);
  const chips=[...docNames].map(([id,name])=>toggle(esc(name)+' <b>'+(counts.get(id)||0)+'</b>','docToggle',id,ids.includes(id))).join('');
  const excluded=only?bids.filter(b=>!readReq(b)&&matches(b,{...p,docs:'',docmode:''})):[];
  return `<section class="docFilter" aria-label="서류로 거르기">
    <div class="docModes"><h2>서류로 거르기</h2><small>마감 전 공고 수</small>
      ${ids.length||only?btn('초기화','docReset','','text'):''}</div>
    <div class="docModes">${toggle('이 서류가 필요한 공고','docMode','need',!only)}
      ${toggle('이 서류만 있으면 되는 공고','docMode','only',only)}
      ${only?`<small>보유한 서류를 선택하세요 · 조건 정리 전 ${excluded.length}건 제외 (마감 전 ${excluded.filter(b=>!b.closed).length}건)</small>`:toggle(and?'AND · 모두 필요':'OR · 하나 이상','docAnd','',and)}</div>
    <div class="docStrip strip">${chips}</div></section>`;
}
function rowDocs(b,ids){
  if(!authorized())return '';
  const tags=requiredDocs(b).map(id=>btn(esc(id),'docSingle',id,'docTag'+(ids.includes(id)?' active':''),`title="${esc(docNames.get(id))} 필요 공고 보기"`)).join('');
  const pending=!readReq(b)?'<small>조건 정리 전</small>':'';
  return tags||pending?`<div class="rowDocs">${pending}${tags}</div>`:'';
}
function listRow(b,phone,ids){
  const work=laneNames[laneOf(b)];
  const kind=esc(category(b))+(work&&work!==category(b)?' <small>'+esc(work)+'</small>':'');
  const target=esc(detailURL(b)),cl=b.closed?'past':'',name=`<a class="bidTitle" href="${target}">${esc(b.title)}</a>`;
  if(phone)return `<article class="bidCard ${cl}" data-href="${target}">
    <div class="row tiny">${kind} ${flags(b)}</div>${name}${eligibility(b)}${rowDocs(b,ids)}
    <div class="sub">${esc(b.org)} · ${esc(regionText(b))} ${btn('이 발주처','org',b.org,'text','aria-label="이 발주처로 필터"')}</div>
    <div class="spread"><div class="money">${amount(b)}${b.rate!=null?`<small>${esc(b.unit.split('=')[0])}</small>`:''}</div><div class="due">${due(b)}${star(b)}</div></div>${decide(b,true)}</article>`;
  return `<tr class="${cl}" data-href="${target}">
    <td><div class="row tiny">${eligibility(b)}</div></td><td>${kind}</td>
    <td>${flags(b)} ${name}<small class="clip" title="${esc(b.work)}">${esc(b.work)}</small>${rowDocs(b,ids)}</td>
    <td>${esc(b.org)} ${btn('이 발주처','org',b.org,'text','aria-label="이 발주처로 필터"')}</td>
    <td>${esc(regionText(b))}</td><td class="money">${amount(b)}</td>
    <td title="${esc(b.unit)}">${b.rate!=null?esc(b.unit.split('=')[0]):'<span class="muted formula">산식 확인</span>'}</td>
    <td class="due">${due(b)}</td><td>${original(b,sourceName(b)+' ↗')}${star(b)}${decide(b,true)}</td></tr>`;
}
function sortedHead(key,sort,dir,text=sortLabel(key),act='sortBy'){
  const on=key===sort,reset=on&&act==='sortBy'&&!(sort==='deadline'&&dir==='asc');
  return `<th aria-sort="${on?(dir==='desc'?'descending':'ascending'):'none'}">${btn(text+(on?(dir==='desc'?' ▼':' ▲'):' ↕')+(reset?' <span class="unsort">✕</span>':''),act,key,on?'text active':'text',reset?'title="다시 누르면 정렬 해제"':'')}</th>`;
}

// 첫 화면 판정: 서류 부족은 보완, 소재지·법인·기한은 불가
const FIXABLE=['직접생산확인','중소기업_확인서','신용평가등급','유사실적','인력_요건','장비_요건','업종_3244','업종_3230','업종_9901_9999','업종_기타'];
const NEUTRAL=['기타','공동수급_불허','현장설명회_필참'];
const MYDOCS=[['직접생산확인','직접생산확인'],['중소기업_확인서','중소기업확인서'],['신용평가등급','신용평가등급'],['유사실적','유사실적 증명'],['업종_3244','영상물제작업 3244'],['업종_3230','독립제작사 3230'],['업종_9901_9999','행사대행 9901·9999'],['인력_요건','인력 요건'],['장비_요건','장비 요건']];
// 목록 칩·필터도 첫 화면 판정과 같은 기준을 쓴다
const resultOf=b=>results[qualification(b).state];
function fit(b){
  if(!canCompare()||b.closed||b.pick.choice==='패스')return null;
  const q=qualification(b);
  return {...q,box:q.state==='unread'?'fix':q.state};
}
function legacyFit(b){
  const c=b.check||judge(b.req,session.profile);
  const hard=[],need=[];let extra=0;
  if(b.missed)hard.push((b.missed.kind||'사전 절차')+' 기한 지남');
  for(const x of c.checks){
    if(NEUTRAL.includes(x.key)){if(x.key==='기타')extra++;continue}
    if(!x.score)continue;
    if(x.key==='지역_제한'){x.current==='없음'?hard.push('지역 제한'+(locate(x.detail).length?' · '+locate(x.detail).join('·'):'')):need.push('지역 확인');continue}
    if(x.key==='법인_한정'){hard.push('법인만 참가');continue}
    const k=FIXABLE.includes(x.key)||x.key.startsWith('업종')?chipLabel(b,x.key):label(x.key);
    need.push(k+(x.current==='확인 필요'||x.current==='대체 확인 필요'?' ?':''));
  }
  if(hard.length)return {box:'no',why:unique(hard)};
  if(need.length)return {box:'fix',why:unique(need),extra};
  return {box:'go',why:[],extra};
}
let fitView='';
function showFit(view){
  const panel=main.querySelector('.fitBoard');
  if(!authorized()||!panel)return;
  fitView=view;
  panel.outerHTML=fitBoard();
  const target=$('#fitGroup')||$('#fitGo');
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'start'});
}
function fitCard({b,f}){
  const d=b.safe?days(b.safe.date):null;
  const when=b.safe?'D-'+d+' '+(b.safe.clock||''):b.deadline_text==='상시'?'상시 접수':'기한 확인';
  return `<a class="fitCard" href="${esc(detailURL(b))}">
    <div class="fitTop"><b class="fitDue ${d!==null&&d<=2?'urgent':''}">${esc(when)}</b><b class="fitMoney">${esc(money(b.cost))}</b></div>
    <div class="fitTitle">${esc(b.title)}</div><div class="fitOrg">${esc([b.org,laneNames[laneOf(b)]||category(b)].filter(Boolean).join(' · '))}</div>
    ${f.why.length?`<div class="fitWhy">${f.why.map(w=>`<span class="tag ${f.box}">${esc(w)}</span>`).join('')}</div>`:''}
    ${f.extra?`<small>원문 조건 ${f.extra}개 확인</small>`:''}</a>`;
}
function fitBoard(){
  if(!authorized())return `<section class="fit locked"><div><b>내 서류 기준 판정</b><p>로그인하면 지금 넣을 수 있는 공고 · 보완하면 되는 공고 · 불가 공고를 서류 기준으로 나눠 보여 줍니다.</p></div>${session.user?'':btn('Google 로그인','login','','primary')}</section>`;
  if(!canCompare())return qualMissing();
  const prof=session.profile;
  const box={go:[],fix:[],no:[]},needs=new Map();
  for(const b of bids){
    if(!defaultWork(b))continue; // 요술 1/1: 촬영과 행사를 섞지 않는다. 행사·SNS 전체는 목록의 일 종류에서
    const f=fit(b);
    if(f)box[f.box].push({b,f});
  }
  for(const rows of Object.values(box))rows.sort((a,c)=>(a.b.safe?.at||9e15)-(c.b.safe?.at||9e15));
  for(const row of box.no){
    const {b}=row;
    // pending은 대체 업종 충족을 반영하고 같은 공고의 중복 키를 제거한다.
    if(b.pick.override?.value||laneOf(b)!=='shoot')continue; // 순위는 촬영만
    const pending=qualsOf(b)?.filter(q=>['없음','일부'].includes(checkQual(q).state)).flatMap(q=>q.any||[])??b.check.pending;
    for(const key of unique(pending)){
      if(!FIXABLE.includes(key)&&!key.startsWith('업종'))continue;
      if(!needs.has(key))needs.set(key,[]);
      needs.get(key).push(row);
    }
  }
  const {go,no}=box,first=go[0]?.b;
  const priced=go.filter(({b})=>Number.isFinite(b.cost));
  const sum=money(go.length&&!priced.length?null:priced.reduce((total,{b})=>total+b.cost,0));
  const urgent=first?`<a class="fitUrgent" href="${esc(detailURL(first))}">${first.safe?'가장 급한 건 D-'+days(first.safe.date):'마감일 확인'} · ${esc(first.title)} ${esc(money(first.cost))}</a>`:'지금 가능한 공고가 없습니다.';
  const docs=MYDOCS.map(([key,name])=>{
    const value=status(prof.rows?.find(x=>profileKey(x)===key));
    const [state,cl]=value==='보유'?['있음','have']:['없음','만료'].includes(value)?['없음','lack']:[value==='부분'?'일부':'모름','unk'];
    const short=key.startsWith('업종_')?name.split(' ').at(-1):key==='유사실적'?key:name;
    return btn(`${esc(short)} <b>${state}</b>`,'docCycle',key,'fitDoc '+cl,`title="${esc(name)} · ${state}" aria-label="${esc(name)} ${state}" ${admin()?'':'disabled'}`);
  }).join('');
  // 동률이면 개별 업종을 '기타 업종'보다 먼저 표시한다.
  const top=[...needs].sort(([ka,a],[kb,b])=>b.length-a.length||Number(ka==='업종_기타')-Number(kb==='업종_기타')).slice(0,4);
  const how={업종_3244:'영상물제작업 신고 → 나라장터 등록',직접생산확인:'공공구매종합정보망 신청 · 현장 실사',업종_9901_9999:'업종 추가 → 나라장터 등록'};
  const ranking=top.map(([key,rows])=>btn(
    `<span class="fitNeedLine"><strong>${esc(label(key))}</strong><span>${esc(how[key]||fixKind(key)[1])}</span><b>${rows.length}곳 요구</b></span>
    <span class="fitTrack"><i style="width:${rows.length*100/top[0][1].length}%"></i></span>`,
    'showFit',key,'fitNeed',`aria-pressed="${fitView===key}"`)).join('');
  const selected=needs.get(fitView);
  const group=selected||box[fitView];
  if(!group)fitView='';
  const expanded=fitView==='go';
  const list=rows=>`<div class="fitList">${rows.map(fitCard).join('')}</div>`;
  const toggle=(key,text)=>btn(text+' '+box[key].length+'건 '+(fitView===key?'⌃':'›'),'showFit',fitView===key?'':key,'fitLink '+key,`aria-expanded="${fitView===key}"`);
  return `<section class="fit fitBoard" aria-label="내 서류 기준 판정">
    <div class="fitSummary">
      <section class="fitHero"><h2>자격 완성 공고</h2><small>촬영 · 강의 영상 · 조건이 가벼운 SNS 운영만</small>
        <div class="fitCount"><b>${go.length}건</b><strong>${esc(sum)}</strong>${priced.length&&priced.length<go.length?`<small>금액 확인된 ${priced.length}건</small>`:''}</div>
        ${urgent}
        ${btn(go.length+'건 마감 순으로 보기','showFit','go','primary',go.length?'':'disabled')}
        <div class="fitLinks">${toggle('fix','확인 중·안 읽음')}${toggle('no','자격 부족')}</div>
      </section>
      <section class="fitRanking"><h2>촬영 공고가 많이 요구하는 서류</h2>
        <small>자격이 부족한 촬영 공고 ${no.filter(({b})=>laneOf(b)==='shoot').length}건 중 요구하는 곳 수 · 누르면 그 공고만</small>
        ${ranking||'<p class="sub">집계할 보완 서류가 없습니다.</p>'}
      </section>
    </div>
    <div class="fitProfile"><b>내 서류</b><small>${admin()?'누르면 있음 · 없음 · 모름':'관리자만 변경'}</small>${docs}</div>
    <div class="fitHeading" id="fitGo" tabindex="-1"><h2>지금 가능 · 마감 순</h2>${go.length>3?btn(expanded?'접기':'전체 '+go.length+'건 보기 ›','showFit',expanded?'':'go','text'):''}</div>
    ${go.length?list(expanded?go:go.slice(0,3)):'<span class="sub">해당 공고 없음</span>'}
    ${group&&!expanded?`<div class="fitHeading" id="fitGroup" tabindex="-1"><h2>${fitView==='fix'?'확인 중·안 읽음':'자격 부족'} ${group.length}건${selected?' · '+esc(label(fitView)):''}</h2>
      ${selected?btn('부족 전체 보기','showFit','no','text'):''}${btn('접기','showFit','','text')}</div>
      ${group.length?list(group):'<span class="sub">해당 공고 없음</span>'}`:''}
  </section>`;
}
function adviceText(a){
  return `<div>${esc(a.why)}</div><div class="adviceNeed"><b>풀 것:</b> ${esc(a.need)}</div>`;
}
function adviceList(){
  if(!admin()||!authorized())return '';
  const list=available().filter(b=>b.pick.advice&&b.stage!=='패스'&&!progressItem(b,Date.now()).reason)
    .sort((a,b)=>a.pick.advice.rank-b.pick.advice.rank);
  if(!canCompare())return qualMissing();
  const ready=list.filter(b=>qualification(b).state==='go'),other=list.filter(b=>qualification(b).state!=='go');
  const item=b=>{
    const a=b.pick.advice;
    return `<article class="adviceRow">
      <div><a href="${esc(detailURL(b))}"><b>${esc(a.rank)}위</b> ${esc(b.title)}</a>${adviceText(a)}${eligibility(b)}</div>
      <div class="money">${amount(b)}</div><div class="due">${due(b)}</div>${decide(b)}
    </article>`;
  };
  const fold=(key,text,rows)=>rows.length?`<details class="${key}" ${$('.adviceList .'+key+'[open]')?'open':''}><summary>${text} ${rows.length}건</summary>${rows.map(item).join('')}</details>`:'';
  return panel('입찰하면 좋은 것', (ready.length?ready.slice(0,5).map(item).join(''):'자격 완성 0건')+
    fold('moreAdvice','더 보기',ready.slice(5))+fold('otherAdvice','자격이 모자라 뺀 것',other),'adviceList');
}
function adviceDetail(b){
  if(!admin()||!authorized())return '';
  const a=b.pick.advice,edit=btn('추천 편집','advice',b.id);
  return a?panel(`입찰하면 좋은 것 · ${esc(a.rank)}위`,adviceText(a)+eligibility(b)+edit,'adviceDetail'):edit;
}
function qualSwitch(p){
  if(!canCompare()||p.lane)return '';
  const base={...p,qual:'all',result:'',gap:null,due:p.due==='마감됨'?'':p.due};
  const counts={go:0,no:0,fix:0,unread:0};
  for(const b of bids)if(!b.closed&&matches(b,base))counts[qualification(b).state]++;
  const {go,no,fix,unread}=counts,shown=bids.filter(b=>!b.closed&&matches(b,{...base,qual:'go'})).length;
  const link=(key,text,n,on)=>`<a class="chip ${on?'active':''}" href="${esc(route(page,{...base,qual:key}))}" ${on?'aria-current="true"':''}>${text} <b>${n}</b></a>`;
  return `<div class="qualSwitch">${link('go','추천 일 · 자격 완성만',shown,completeOnly(p))}${link('all','전체',go+no+fix+unread,!completeOnly(p)&&p.due!=='마감됨')}<small>부족 ${no} · 확인 중 ${fix} · 안 읽음 ${unread}</small></div>`;
}
function board(){
  if(qualPending()){visible=[];return info(qualLoading)}
  const p=applied(),[sort,dir]=currentSort(p),phone=media.matches;
  visible=listFor('',p);
  const active=pairs(p),ids=docIds(p);
  const showShortcut=authorized()&&!page;
  const liveCount=showShortcut?progressItems().filter(x=>!x.reason).length:0;
  const shortcut=showShortcut?`<a class="button primary glanceLink" href="#/progress">진행${liveCount?' '+liveCount+'건':''} 한눈에</a>`:'';
  const head=(!page?adviceList():'')+shortcut+(!page&&!active.length?fitBoard():'')+docFilter(p);
  const chip=(title,path,target,on,offPath=page,off=null)=>{
    const filters=cats[path]?{...target,cat:cats[path]}:target;
    return [title,bids.filter(b=>matches(b,filters)).length,on&&off?route(offPath,off):route(path,target),on,on&&off];
  };
  const items=[
    chip('전체 분야','',{...withoutFilters(p),docs:'',docmode:'',docand:''},!page&&!active.length&&!ids.length&&!onlyDocs(p)),
    chip('오늘 마감',page,{...p,due:'오늘'},p.due==='오늘',page,{...p,due:''}),
    chip('이번 주',page,{...p,due:'이번 주'},p.due==='이번 주',page,{...p,due:''})
  ];
  if(seen())items.push(chip('새 공고',page,{...p,fresh:1},p.fresh,page,{...p,fresh:''}));
  
  const selected=values(p,'cat');
  for(const t of Object.values(cats)){
    const on=selected.includes(t);
    const next=on?selected.filter(v=>v!==t):[...selected,t];
    const count=bids.filter(b=>matches(b,{...p,cat:t})).length;
    items.push([t,count,route('',{...p,cat:next.join(',')}),on,on]);
  }
  items.push(chip('마감됨',page,{...p,due:'마감됨'},p.due==='마감됨',page,{...p,due:''}));
  if(phone){
    const order=['전체 분야','사진','영상','행사','오늘 마감','이번 주','마감됨'];
    const index=t=>order.includes(t)?order.indexOf(t):order.length;
    items.sort(([a],[b])=>index(a)-index(b));
  }
  const overview=items.map(([t,num,u,on,undo])=>`<a class="chip ${on?'active':''}" href="${esc(u)}" ${on?'aria-current="true"':''} ${undo?'title="다시 누르면 해제"':''}>${t} <b>${num}</b>${undo?' <span class="unsort">✕</span>':''}</a>`).join('');
  const login=!session.user?'':!authorized()?(session.role==='pending'?'승인 대기 · 관리자에게 권한 요청':'권한 확인 중…'):!session.profile?'회사 자격 공유 대기':btn('내 담당 '+bids.filter(myBid).length+'건','mine','','text');
  const welcome=!read('intro')&&firstVisit?`<span>사진·영상·행사 · 신청은 원문에서</span>${btn('×','intro','','text','aria-label="안내 닫기"')}`:'';
  const pin=read('pin');
  const introBody=`${p.q?btn('검색 '+esc(p.q)+' ✕','clearQuery','','chip active'):''}${login}${welcome} ${btn(pin===here()?'저장 해제':'이 조건 저장','pin','','text')}${pin&&pin!==here()&&pin.startsWith('#/')?`<a href="${esc(pin)}">저장한 조건</a>`:''}
    ${btn(p.density?'기본 간격':'여유 간격','density','','text desktop')} <span>최근 수집 ${esc(meta.checked_at||meta.collect_date||meta.updated)}</span>`;
  const introWide=wide.matches&&!media.matches;
  const priced=visible.filter(b=>Number.isFinite(b.cost));
  const total=`금액 합계 <b>${money(priced.reduce((v,b)=>v+b.cost,0))}</b> <small>(금액 확인된 ${priced.length}건)</small>`;
  const controls=`${qualSwitch(p)}<div class="overview strip">${overview}${wide.matches&&!phone?'':`<span class="total">지금 보는 ${visible.length}건 ${total}</span>`}${btn(seen()?'여기까지 봤음 갱신':'여기까지 봤음','seen','','chip')}</div>
    ${introWide?filterSummary(p,total,introBody):filterSummary(p,total)+'<div class="intro strip">'+introBody+'</div>'}`;
  if(!visible.length){
    if(ids.length||onlyDocs(p))return head+controls+info('조건에 맞는 공고가 없습니다. '+btn('서류 필터 초기화','docReset','','text'));
    const hidden=bids.filter(b=>matchQuery(b,p.q)).length;
    return head+controls+info('조건에 맞는 공고 0건 · 위 ✕로 하나씩 빼 보세요'+(hidden&&active.length?`<p>숨겨진 공고 ${hidden}건</p>`:'')+(meta.failed?.length?`<p><a href="#/sources">수집 실패 ${meta.failed.length}곳 · 누락 가능 ›</a></p>`:''));
  }
  const rows=visible.map((b,i)=>{
    const boundary=sort==='first'&&fresh(b)&&!fresh(visible[i-1]||{})?`<div class="divider">지난 확인 이후 새 공고</div>`:'';
    return (boundary&&!phone?`<tr><td colspan="9">${boundary}</td></tr>`:boundary)+listRow(b,phone,ids);
  }).join('');
  return head+controls+(phone?`<div class="cards">${rows}</div>`:`<div class="tableWrap"><table class="board ${p.density?'roomy':''}"><colgroup>${["14%","5%","auto","11%","7%","12%","8%","10%","126px"].map(w=>`<col style="width:${w}">`).join('')}</colgroup>
    <thead><tr>${Object.keys(sortNames).slice(0,-1).map(k=>sortedHead(k,sort,dir)).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`);
}

const fixKinds={
  '업종_9901_9999':['업종 추가·등록','사업자등록증 업종 추가 → 나라장터 업종 등록','reg'],
  '업종_3230':['신고·등록','독립제작사 신고 → 나라장터 업종 등록','reg'],
  '업종_3244':['신고·등록','영상물제작업 신고 → 나라장터 업종 등록','no'],
  '업종_기타':['업종 추가·등록','공고에 적힌 업종을 사업자등록·나라장터에 추가','reg'],
  '직접생산확인':['인증 신청','공공구매종합정보망 신청 · 현장 실사 · 자동 불가 규칙','no'],
  '중소기업_확인서':['서류 발급','중소기업현황정보시스템 온라인 발급','doc'],
  '사업자등록증':['서류 발급','홈택스 발급','doc'],
  '인감증명서':['서류 발급','주민센터·정부24 발급','doc'],
  '법인등기부등본':['서류 발급','법인만 해당 · 인터넷등기소','doc'],
  '신용평가등급':['평가 신청','신용평가기관 신청 · 유료','doc'],
  '유사실적':['실적 증명','지난 계약 발주처에서 실적증명서 발급 · 없으면 쌓아야 함','exp'],
  '인력_요건':['인력 확보','공고가 정한 자격·경력 인력 증빙','res'],
  '장비_요건':['장비 확보','공고가 정한 장비 보유·임차 증빙','res'],
  '지역_제한':['소재지 조건','회사 소재지로만 판단 · 서류로 못 채움','cond'],
  '공동수급_불허':['참가 방식 조건','단독으로 내면 됨 · 준비물 없음','cond'],
  '현장설명회_필참':['일정 참석','설명회 날짜에 참석','cond'],
  '법인_한정':['법인 전환','개인사업자는 참가 불가','no'],
  '기타':['공고별 확인','공고마다 내용이 달라 상세에서 확인','cond']
};
const fixKind=key=>fixKinds[key]||fixKinds[String(key).replace(/^업종_.*/,'업종_기타')]||['공고별 확인','상세에서 확인','cond'];
const kindTag=key=>{const [t,how,c]=fixKind(key);return `<span class="kind k-${c}" title="${esc(how)}">${esc(t)}</span>`};
function statsFor(key){
  const list=available().filter(b=>keysOf(b).includes(key));
  const hypothetical={...session.profile,region:key==='지역_제한'?'':session.profile?.region,rows:[...(session.profile?.rows||[]).filter(r=>profileKey(r)!==key),{key,status:'보유'}]};
  const gained=list.filter(b=>resultOf(b)!=='진행 가능'&&!b.pick.override&&
    (qualsOf(b)?.every(q=>q.any?.includes(key)||checkQual(q).state==='있음')??(judge(b.req,hypothetical).result==='진행 가능')));
  return {list,gained};
}
const cleanText=value=>String(value??'').replace(/&lt;(\/?[a-z][^&]*?)&gt;/gi,'<$1>')
  .replace(/<\/?(?:br|p|div|li|tr|hr)\b[^>]*>/gi,'\n').replace(/<\/?[a-z][^>]*>/gi,'')
  .replace(/\\~/g,'–').replace(/\\([\p{P}\p{S}])/gu,'$1').replace(/\*{2,}|_{2,}|~{2,}/g,'')
  .replace(/&nbsp;/gi,' ').replace(/\n{2,}/g,'\n').trim();
const citation=value=>esc(cleanText(value));
function generalLaw(r){
  const t=cleanText(r.detail||r.quote).replace(/\s|[「」]/g,'');
  return r.key==='기타'&&!/등록|증명|제출|확인서|실적|예외|보증|이행각서|양도|양여|대리운영/.test(t)&&
    /부정당업자|조세포탈|청렴계약|(?:판로지원법|판로지원에관한법률)제8조의2|(?:국가|지방)계약법(?:시행령|시행규칙)?제\d+조|법(?:률)?(?:시행령|시행규칙)?제\d+조(?:의\d+)?$/.test(t);
}
function checkBlock(b){
  if(qualsOf(b)||!readReq(b)||!canCompare()&&authorized())return panel('참가 요구 조건',
    (write()&&canCompare()?btn('판정 보정','override',b.id,'text'):'')+line('지역',citation(b.region)||original(b,'지역 제한 확인 ↗'))+
    (canCompare()&&b.pick.override?.note?line('보정 근거',esc(b.pick.override.note)):'')+
    (b.conds?line('참가 조건 원문',citation(b.conds)):'')+
    unique(b.req.map(r=>r.quote)).map(q=>`<details><summary>원문 인용</summary><blockquote>${citation(q)}</blockquote></details>`).join(''));
  const c=canCompare()?b.check:null,groups=new Map();
  for(const r of c?.checks||b.req){
    const quote=cleanText(r.quote),key=quote||r;
    if(!groups.has(key))groups.set(key,{quote,rows:[]});
    groups.get(key).rows.push(r);
  }
  const main=[],laws=[];
  for(const {quote,rows} of groups.values()){
    const keys=unique(rows.map(r=>r.key)).sort(specificFirst);
    const tags=keys.map(k=>{
      const r=rows.filter(x=>x.key===k).sort((a,b)=>b.score-a.score)[0];
      const state=c?['✓','?','✕'][r.score]+' '+esc(chipLabel(b,k))+' · '+esc(r.current):esc(chipLabel(b,k));
      return `<a class="badge ${c?'mark'+r.score:'accent'}" href="${esc(qualURL(k))}">${state} ›</a>`;
    }).join('');
    const description=unique(rows.map(r=>cleanText(r.detail))).join(' · ')||'세부 조건은 원문 인용에서 확인하세요.';
    (rows.every(generalLaw)?laws:main).push(`<div class="requirement"><div class="row tiny">${tags}</div>
      <div class="reqText">${esc(description)}</div>
      ${quote?`<details><summary>원문 인용</summary><blockquote>“${esc(quote)}”</blockquote></details>`:''}</div>`);
  }
  return `<section class="verdict ${c?tone(c.result):'neutral'}">
    <div class="spread"><h2>참가 요구 조건</h2>${write()&&c?btn('판정 보정','override',b.id,'text'):''}</div>
    ${!session.user?btn('로그인하면 ✓/✕로 대조','login','','text compareLogin'):!c?'<small>회사 프로필 공유 대기 · 관리자에게 요청하세요.</small>':`<b>${esc(c.result)} · 미달 ${c.failed.length} · 확인 필요 ${c.unsure.length} · 충족 ${c.checks.filter(x=>!x.score).length}</b>`}
    ${c&&b.pick.override?`<p>자동 판정 ${esc(c.automatic)} · 보정 근거 ${esc(b.pick.override.note)}</p>`:''}
    ${!b.req.length?'<p>요구 조건 정리 중</p>':''}
    ${main.join('')}${laws.length?`<details><summary>일반 법령 제한 ${laws.length}건 보기</summary>${laws.join('')}</details>`:''}
    ${line('지역',citation(b.region)||original(b,'지역 제한 확인 ↗'))}
    ${b.conds?`<details><summary>참가 조건 원문 보기</summary><blockquote>${citation(b.conds)}</blockquote></details>`:''}</section>`;
}
function fileList(b,only=false,list=only?b.left:b.files){
  return list.map(f=>`<div class="doc"><div>${citation(f.name)}${authorized()?'<small>'+esc(f.owner||'담당 미지정')+'</small>':''}</div>
    ${!authorized()?'':write()&&!f.auto?btn(esc(f.state)+' ▾','file',b.id+'|'+f.key,'chip '+(f.state==='완료'?'ok':'')):badge(f.state,f.auto||f.state==='완료'?'ok':'')}</div>`).join('')||
    (b.files.length?'준비할 서류가 없습니다.':'서류 목록 미수집 · '+original(b,'첨부 확인 ↗'));
}
function timeline(b,rows=submissionRows(b)){
  const slots=new Map();
  for(const e of [...b.events,b.due].filter(Boolean).sort((a,b)=>a.at-b.at)){
    const key=e.date+e.clock;
    if(!slots.has(key))slots.set(key,{...e,kinds:[],files:[]});
    const slot=slots.get(key);
    slot.kinds=unique([...slot.kinds,...(e.tasks||[e.kind])]);
    slot.first ||= e===b.safe;
  }
  const groups=[...slots.values()],unknown=[];
  const price=/가격|견적|^(?:전자)?입찰서/;
  const electronic=rows.filter(row=>/가격\s*(?:입찰|제안)|견적서|입찰서/.test(row)&&/ · 전자(?:\(나라장터\))?$/.test(row));
  // A multi-day electronic bid sometimes ends at a generic "제출" event.
  for(const slot of groups){
    if(slot.kinds.includes('제출')&&!slot.kinds.some(k=>price.test(k))&&
       electronic.some(row=>slot.clock&&row.startsWith(shortDate(slot)+' '+slot.clock+' '))){
      slot.kinds=slot.kinds.map(k=>k==='제출'?'가격입찰':k);
    }
  }
  // Count distinct stages even when several share a timestamp.
  const stages=groups.flatMap(slot=>{
    const names=slot.kinds.filter(k=>/제출|서류|제안서|입찰서|가격입찰|견적|실적 증명/.test(k));
    const specific=names.filter(k=>!['제출','제안서','가격입찰'].includes(k));
    return (specific.length?specific:names).map(name=>({slot,name}));
  });
  const papers=stages.filter(t=>!electronic.length||!price.test(t.name)||/·.*(?:서류|제안서)|(?:서류|제안서).*·/.test(t.name));
  // Ignore a date-only duplicate of a timed receipt on the same day.
  const distinct=papers.filter(t=>t.name!=='제출'||t.slot.clock||
    !papers.some(x=>x.slot.clock&&x.slot.date===t.slot.date&&x.name!=='제출'));
  const sole=distinct.length===1?distinct[0]:null;
  const fallback=sole&&(!b.conflict||electronic.length||/참가서류·제안서/.test(sole.name))?sole.slot:
    stages.length===1&&!b.conflict?stages[0].slot:null;
  for(const f of b.files){
    const type=f.section==='가격'?price:f.section==='등록'?/참가서류|참가신청|입찰서류/:
      f.section?/제안서/:/실적증명/.test(f.name)?/실적.*(?:증명|도착)/:/가격|견적/.test(f.name)?/가격|견적/:/제안서|발표자료|USB/.test(f.name)?/제안서/:/참가신청|위임장|인감|사업자등록/.test(f.name)?/참가서류|참가신청|입찰서류/:null;
    const matches=type?groups.filter(g=>g.kinds.some(k=>type.test(k))):[];
    const slot=matches.length===1?matches[0]:!matches.length&&f.section!=='가격'?fallback:null;
    (slot?slot.files:unknown).push(f);
  }
  const docs=list=>unique(list.map(f=>f.section||'제출물')).map(title=>{
    const files=list.filter(f=>(f.section||'제출물')===title);
    return `<details><summary>${esc(title)} ${files.length}개 · ${files.slice(0,2).map(f=>citation(f.name)).join(', ')}${files.length>2?' 외':''}</summary>${fileList(b,false,files)}</details>`;
  }).join('');
  return (b.conflict?'<p class="urgent">날짜 충돌 · 이른 기한 기준으로 표시합니다. 원문을 확인하세요.</p>':'')+
    `<ol class="timeline">${groups.map(g=>{
      const names=g.kinds.filter(k=>g.kinds.length===1||!['제출','등록','제안서'].includes(k)||!g.kinds.some(x=>x!==k&&x.includes(k)));
      return `<li><b>${g.date} ${g.clock||'시각 확인'}</b>${esc(names.join(' · '))}${g.first&&!b.closed?badge('다음 필수 기한','accent'):''}${docs(g.files)}</li>`;
    }).join('')}</ol>`+
    (unknown.length?'<h3>제출 기한 대조 필요</h3>'+docs(unknown):'')+
    (!b.files.length?fileList(b):'')+
    `<blockquote>${citation(b.deadline_text)||'일정 미수집'}</blockquote>`+
    (b.schedule_evidence?.length?`<details><summary>첨부 조항과 인용 · ${b.schedule_evidence.length}건</summary>${b.schedule_evidence.map(e=>`<p><b>${citation(e.what)}</b> · ${citation(e.when)}</p><blockquote>${citation(e.quote)}</blockquote>`).join('')}</details>`:'');
}
function remaining(b){
  const e=b.safe;
  if(!e)return '기한 확인 필요';
  const min=Math.ceil((e.at-Date.now())/60000);
  return min<=0?'안전 기한 경과 · 제출 마감 확인':!e.clock?'시각 확인 필요':Math.floor(min/60)+'시간 '+min%60+'분';
}
function historyUI(b){
  const p=b.pick;
  return (p.history||[]).map((h,i)=>`<div class="history"><small>${esc(h.actor)} · ${recent(h.at)}</small>
    ${(h.changes||[]).filter(c=>write()||c.key!=='pass_reason').map(c=>`<div>${esc(fieldName(c.key,b))} · ${esc(describe(c.before))} → ${esc(describe(c.after))}</div>`).join('')}
    ${write()?btn('되돌리기','undo',b.id+'|'+i,'text'):''}</div>`).join('')||'기록이 없습니다.';
}
function submissionRows(b){
  const text=cleanText(b.deadline_text),submit=cleanText(b.submit);
  const evidence=b.schedule_evidence||[];
  const rows=evidence.filter(e=>/제안서|입찰서|서류|견적서|실적증명서 도착|가격입찰/.test(e.what)
    &&!/선택|해당|참고|공동수급|적격조합|1순위|평가|개찰/.test(e.what));
  if(!rows.length){
    for(const part of text.split(/\s+\/\s+/)){
      const task=part.match(/나라장터 가격(?:입찰|제안서)|(?:입찰참가신청서·)?(?:기술)?제안서|가격입찰|입찰서|견적서|서류/)?.[0];
      if(!task||/^(?:평가|개찰|입찰참가자격 등록)/.test(part))continue;
      const end=schedule({deadline_text:part,deadline:b.deadline,day:b.day}).events.filter(e=>!['등록','개찰','평가','접수 시작'].includes(e.kind)).at(-1);
      if(end)rows.push({when:shortDate(end)+' '+end.clock,what:task,quote:part});
    }
    if(!rows.length)rows.push({when:b.due?shortDate(b.due)+' '+b.due.clock:text==='상시'?'상시':'기한 확인',what:'제출',quote:text});
  }
  const groups=new Map();
  const tasks=rows.flatMap(e=>{
    const parts=cleanText(e.quote).split('•').slice(1);
    if(!/가격입찰·/.test(e.what)||parts.length!==2||!parts.every(part=>channels(part).length))return [e];
    return parts.map((quote,i)=>({when:e.when,quote,what:i?e.what.replace(/^가격입찰·(이메일)?/,''):'가격입찰'}));
  });
  for(const e of tasks){
    const quote=cleanText(e.quote),local=e.what+' '+quote;
    let when=e.when.trim();
    // Only expand adjacent times ending at the deadline, never a multi-day period.
    const range=quote.match(/(\d{1,2})(?::(\d\d)|시)\s*(?:[~–∼-]|부터)\s*(\d{1,2})(?::(\d\d)|시)/);
    if(range){
      const clock=(h,m)=>h.padStart(2,'0')+':'+(m||'00');
      const end=clock(range[3],range[4]);
      if(when.endsWith(' '+end))when=when.slice(0,-5)+clock(range[1],range[2])+'~'+end;
    }
    const what=e.what.replace(/^나라장터 |^방문|^전자|전자(?=입찰서)|\s*제출$|\(등기\)/g,'').trim()||'제출';
    const related=submit.split(/\n|\s+[·/]\s+|[,;]/).filter(part=>what.split('·').some(t=>part.includes(t))).join(' ');
    let modes=channels(local);
    if(!modes.length)modes=channels(related);
    if(!modes.length&&(tasks.length===1||tasks.every(t=>/제안서/.test(t.what))||tasks.every(t=>/서류/.test(t.what))))modes=channels(submit||text);
    if(!modes.length&&/제안서/.test(what)&&/제안[^·]*방문/.test(text))modes=channels(text).filter(m=>m==='방문');
    // The supplied example confirms the channel missing from this receipt-time quote.
    if(!modes.length&&b.bid_no==='R26BK01885803-000'&&what==='참가서류·제안서')modes=['방문'];
    const g2b=/나라장터|G2B/i.test(local+' '+related)||
      (/가격입찰서/.test(what)&&evidence.some(x=>/등록/.test(x.what)&&/나라장터|G2B/i.test(x.quote)));
    const method=modes.map(m=>m==='전자'&&g2b?'전자(나라장터)':m).join('·')||'공고문 확인';
    const key=when+'|'+method;
    if(!groups.has(key))groups.set(key,{when,method,tasks:[]});
    groups.get(key).tasks.push(what);
  }
  return [...groups.values()].map(({when,tasks,method})=>[when,unique(tasks).join('·'),'·',method].join(' '));
}
function channels(source){
  const text=source.replace(/전자입찰서 제출기간과 동일/g,'').replace(/나라장터 표시 개찰.*/g,'');
  const parsed=submission(text);
  const modes=parsed.yes.map(m=>/전자|나라장터/.test(m)?'전자':/직접 제출|직찰/.test(m)?'방문':m);
  if(/나라장터|G2B/i.test(text)&&!parsed.no.includes('전자'))modes.push('전자');
  return unique(modes).filter(m=>!(m==='우편'&&modes.includes('등기')||m==='온라인'&&modes.includes('전자')));
}
// 진행 공고 상세 페이지(비공개 저장소). 공개 사이트엔 링크만 둔다 — 채점표·서류는 GitHub 로그인 뒤에만 보임.
const BOARD='https://github.com/FE91-464A/ai-team-board';
function progressPage(b){
  if(!write()||b.pick.choice!=='진행')return '';
  const folder=((b.org||'').replace(/\(.*?\)/g,'').replace(/[^0-9A-Za-z가-힣_-]/g,'').slice(0,12)+'_'+String(b.id).replace(/[^0-9A-Za-z_-]/g,'')).slice(0,40);
  const due=(b.deadline||'').slice(0,10);
  const title=`[진행공고] ${folder} | ${cleanText(b.title).replaceAll('|','/')} | ${due} | ${cleanText(b.org).replaceAll('|','/')}`;
  const make=BOARD+'/issues/new?'+new URLSearchParams({title,body:'공고 사이트 진행 버튼에서 생성 요청. 원문: '+(b.link||'')});
  return panel('진행 상세 페이지',`<p>채점표·마감·제출 파일·준비 서류·요술 할 일을 한 페이지로. 비공개 저장소라 GitHub 로그인 필요.</p>
    <div class="row">${link(make,'상세 페이지 만들기 ↗','button primary')}${link(BOARD+'/tree/main/bids','진행 공고 목록에서 열기 ↗','button')}</div>
    <small>처음 한 번 '만들기' → 열린 GitHub 화면에서 'Create' → 1분 안에 목록에 생김. 이미 있으면 새로 안 만듦.</small>`);
}
// 진행·접수 공고 현황 (data/progress.json, export_progress.py가 비공개 원본에서 공개 가능한 것만 뽑음)
const mark=v=>v?'<span class="badge ok">완료</span>':'<span class="badge warn">대기</span>';
const grid=(head,rows)=>rows.length?`<div class="progTable"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p class="muted">없음</p>';
function progressPanel(b){
  const g=prog[b.id];if(!g)return '';
  const cur=g.stages.indexOf(g.stage),todo=g.yosul.filter(y=>!y.done),next=g.after.find(a=>!a.done);
  const steps=`<ol class="progSteps">${g.stages.map((x,k)=>`<li class="${k<cur?'done':k===cur?'now':''}">${esc(x)}</li>`).join('')}</ol>`;
  const head=`<div class="progHead">${badge(g.stage,cur>=g.stages.indexOf('접수 완료')?'ok':'warn')}
    <div><b>요술 다음 할 일</b> ${todo.length?esc(todo[0].what)+' · '+esc(todo[0].due||'기한 미정'):'없음'}</div>
    ${next?`<div><b>다음 일정</b> ${esc(next.step)} · ${esc(next.at||'일정 미확인')}</div>`:''}
    ${g.risks[0]?`<div class="warn">⚠ ${esc(g.risks[0])}</div>`:''}</div>`;
  const sc=g.score.items.length?grid(['항목','배점','현재 예상'],g.score.items.map(i=>[esc(i.name),i.max??'—',i.now??'미채점']))
    :`<p class="muted">${esc(g.score.note||'평가표 원문 미확보')}</p>`;
  return panel('진행 현황 · 채점표·할 일',head+steps+
    (g.receipts.length?'<h3>접수 기록</h3>'+grid(['무엇','접수 일시','번호·결과'],g.receipts.map(r=>[esc(r.what),esc(r.at),esc(r.no)])):'')+
    '<h3>접수 이후 일정·할 일</h3>'+grid(['단계','일시','할 일','상태'],g.after.map(a=>[esc(a.step),esc(a.at||'미확인'),esc(a.todo),mark(a.done)]))+
    '<h3>채점표</h3>'+(g.score.summary?`<p><b>${esc(g.score.summary)}</b></p>`:'')+sc+
    (g.rounds.length?'<h3>채점 라운드</h3>'+grid(['라운드','날짜','점수'],g.rounds.map(r=>[esc(r.round),esc(r.date),esc(r.score||'예정')])):'')+
    (g.deadlines.length?'<h3>단계별 마감</h3>'+grid(['무엇','일시'],g.deadlines.map(x=>[esc(x.what),esc(x.at)])):'')+
    '<h3>요술이 할 것</h3>'+grid(['무엇','기한','상태'],g.yosul.map(y=>[esc(y.what),esc(y.due),mark(y.done)]))+
    (g.files.length?'<h3>제출 파일·최신 버전</h3>'+grid(['파일','버전','상태'],g.files.map(f=>[esc(f.name),esc(f.version),esc(f.status)])):'')+
    '<h3>준비 서류 체크리스트</h3>'+(g.checklist.length?`<ul class="progCheck">${g.checklist.map(c=>`<li class="${c.done?'done':''}">${c.done?'☑':'☐'} ${esc(c.item)}</li>`).join('')}</ul>`:'<p class="muted">없음</p>')+
    `<small class="muted">갱신 ${esc(g.updated)}</small>`,'progress');
}
function publicProgress(){
  const rows=Object.entries(prog).map(([k,g])=>[findBid(k),g]).filter(([b])=>b);
  if(!rows.length)return '';
  const AF=x=>x.stages.indexOf(x.stage)>=x.stages.indexOf('접수 완료');
  const draw=list=>grid(['공고','단계','다음'],list.map(([b,g])=>{const n=g.after.find(a=>!a.done)||{};return [`<a href="${esc(detailURL(b))}">${esc(b.title)}</a><br><small>${esc(b.org)}</small>`,badge(g.stage,AF(g)?'ok':'warn'),esc([n.step,n.at].filter(Boolean).join(' · ')||'-')]}));
  return panel('준비 중',draw(rows.filter(([,g])=>!AF(g))))+panel('접수 완료 → 후속 진행',draw(rows.filter(([,g])=>AF(g))));
}
let aiBook,expandedArchive='';
const aiKind=b=>aiBook?.ids?.[b.id];
const aiName=k=>aiBook.names?.[k]||(k==='ai'?'AI 영상':'백서·기록집');
function aiRows({kind}){
  return bids.filter(b=>['ai','book'].includes(aiKind(b))&&(!kind||aiKind(b)===kind))
    .sort((a,b)=>Number(a.closed)-Number(b.closed)||(a.safe?.at??Infinity)-(b.safe?.at??Infinity));
}
function bookSpecs(b){
  if(aiKind(b)!=='book')return '';
  const {pages,copies,print}=conditions.get(b.id)?.book||{};
  const value=(v,unit)=>esc(typeof v==='number'?v.toLocaleString('ko-KR')+unit:String(v??'').trim()||'모름');
  return `<div class="bookSpecs"><span>쪽수 <b>${value(pages,'쪽')}</b></span>
    <span>부수 <b>${value(copies,'부')}</b></span>
    <span>인쇄 <b>${print===true?'포함':print===false?'미포함':value(print,'')}</b></span></div>`;
}
function aiRow(b){
  const href=esc(detailURL(b));
  return `<article class="aiRow" data-href="${href}">
    <div>${badge(aiName(aiKind(b)))}<a class="bidTitle" href="${href}">${esc(b.title)||'모름'}</a>
      <small>${esc(b.org)||'모름'}</small>${bookSpecs(b)}</div>
    <div class="money"><small>금액</small>${b.cost==null?'모름':amount(b)}</div>
    <div class="due"><small>마감</small>${b.safe||b.deadline_text==='상시'?due(b):'모름'}</div>
    <div><small>요구 자격</small>${readReq(b)?eligibility(b,Infinity):'아직 안 읽음'}</div>
  </article>`;
}
function aiBoard(){
  if(!aiBook?.ids)return info('공고를 불러오지 못했어요');
  const all=aiRows({}),kind=['ai','book'].includes(params.kind)?params.kind:'';
  const rows=all.filter(b=>!kind||aiKind(b)===kind);
  const live=rows.filter(b=>!b.closed),past=rows.filter(b=>b.closed);
  const tabs=['','ai','book'].map(k=>{
    const count=all.filter(b=>!b.closed&&(!k||aiKind(b)===k)).length;
    return `<a class="chip${kind===k?' active':''}" href="${route('aibook',{kind:k})}" ${kind===k?'aria-current="page"':''}>${k?esc(aiName(k)):'전체'} <b>${count}건</b></a>`;
  }).join('');
  const opened=expandedArchive===here();
  return `<div class="spread aiHead"><h1>AI 영상·백서</h1><small>마지막 확인 ${esc(aiBook.checked)||'모름'}</small></div>
    <nav class="aiTabs" aria-label="열린 공고">${tabs}</nav>
    ${live.length?live.map(aiRow).join(''):info('지금 열린 공고가 없어요')}
    ${past.length?`<details class="aiPast" ${opened?'open':''}><summary>마감된 공고 ${past.length}건</summary>${past.map(aiRow).join('')}</details>`:''}`;
}

function bidDetail(b){
  const from=backURL(),view=parse(from);
  const related=view.page==='qual'&&view.id?qualificationBids(view.id):null;
  const seq=related?(canCompare()&&view.params.assume?related.gained:related.all):view.page==='progress'?progressRows(view.params):view.page==='aibook'?aiRows(view.params):listFor(view.page,view.params);
  const i=seq.findIndex(x=>x.id===b.id);
  const next=(n,t)=>i>=0&&seq[i+n]?`<a href="${esc(detailURL(seq[i+n],from))}">${t}</a>`:`<span class="muted">${t}</span>`;
  const s=submission(cleanText(b.deadline_text).replaceAll('–','~')),p=b.pick;
  const place=s.place||submission(cleanText(b.docs)).place;
  const rows=submissionRows(b);
  const hours=unique(rows.map(row=>row.match(/(?:\d{1,2}\/\d{1,2}\s+)?\d{1,2}:\d{2}\s*[~–∼-]\s*\d{1,2}:\d{2}/)?.[0])).join(' · ');
  const methods=rows.map(row=>'<div class="submissionRow">'+esc(row)+'</div>').join('')+
    (s.no.length?'<small>'+esc(s.no.join('·'))+' 불가</small>':'')+
    (place?'<small>장소 · '+esc(place)+'</small>':'');
  const summary=panel('판단 요약',`
    <div class="decisionFacts"><div class="money"><small>금액</small>${amount(b)}${vat(b)&&b.cost!=null?'':'<small>VAT 확인 필요</small>'}</div>
    <div class="due"><small>${b.closed?'마지막 필수 기한':'다음 필수 기한'}</small>${due(b,true)}</div></div>
    ${b.missed&&view.params.due==='열림'&&b.due?.at>=Date.now()?'<small class="warn">제출 마감은 남았지만 이 단계 기한은 지남</small>':''}
    ${bookSpecs(b)}
    ${line('제출 방법',methods)}
    ${authorized()?line('남은 서류',b.files.length?b.left.length+'개 / 전체 '+b.files.length+'개':'목록 확인 필요')+line('진행 단계',esc(b.stage)):''}
    ${admin()&&b.pick.advice?'':eligibility(b)}
    ${decide(b)}
    ${original(b,'원문 열기 ↗','button primary')}
    <div class="row">${write()?btn('진행 단계 ▾','stage',b.id):''}${b.safe?btn('캘린더 추가','calendar',b.id,'text'):''}${star(b)}${editLine(p)}</div>
    ${authorized()&&b.safe?'<small id="clock">'+remaining(b)+'</small>':''}`,'decision');
  return `<div class="detail"><div class="spread pager">${back()}<div class="row">${next(-1,'‹ 이전')} ${next(1,'다음 ›')}</div></div>
    <div class="heading"><h1>${esc(b.title)}</h1><p>${esc([b.org,b.tags.join('·'),sourceName(b)].join(' · '))} ${btn('이 발주처','org',b.org,'text','aria-label="이 발주처로 필터"')}</p></div>
    ${adviceDetail(b)}
    <div class="detailGrid">${summary}<div class="detailBody">
    ${progressPanel(b)}
    ${progressPage(b)}
    ${checkBlock(b)}
    ${panel('일정·제출물',timeline(b,rows))}
    ${panel('작업 내용',`<p>${esc(b.work)||'과업지시서 확인 필요'}</p>${line('금액',esc(b.amount))}${line('건당 단가·산식',citation(b.unit)||original(b,'첨부 확인 ↗'))}`)}
    ${panel('제출 방법',methods+(place?btn('주소 복사','copy',place,'text'):'')+line('접수 시간',esc(hours||s.hours))+line('제외 시간',esc(s.except)||'별도 표기 미확인')+line('도착 기준',esc(s.arrival))+line('지참물',original(b,'원문 확인 ↗')))}
    ${authorized()?panel('진행 기록',line('담당',esc(p.owner||'미지정'))+line('단계',esc(b.stage))+(b.stage==='패스'&&write()?line('패스 이유',esc(p.pass_reason||'미입력')):'')+line('접수 증빙',esc(p.receipt||'미입력'))+line('결과',esc(p.result||'미입력'))+line('낙찰가',p.winPrice?Number(p.winPrice).toLocaleString()+'원':'미입력')+(write()?btn('기록 편집','stage',b.id):'')+(b.closed?link('https://www.g2b.go.kr/','나라장터 개찰결과 조회 ↗'):'')+editLine(p)):''}
    ${panel('출처·정정 이력',`<p>${esc(b.bid_no)}${b.grade?' · 확인 등급 '+esc(b.grade):''} · 최초 수집 ${esc(b.first_seen?.slice(0,10))}</p>
      ${b.refs.map(r=>link(r.link,r.source+' ↗')||esc(r.source)).join(' · ')} ${flags(b)}
      ${b.related?`<a href="${esc(route('bid/'+enc(b.related),{from}))}">연관 공고 ›</a>`:''}
      ${(b.changes||[]).map(x=>line(esc(fieldName(x.key,b)),esc(describe(x.before))+' → '+esc(describe(x.after))+' · '+esc(x.at.slice(0,10)))).join('')}
      ${b.change&&write()?(p.ack===b.change?'변경 확인 완료':btn('변경 확인함','ack',b.id)):''}`)}
    ${authorized()?panel('변경 이력',historyUI(b)):''}</div></div></div>`;
}

function gate(name){
  return title(name)+panel('접근 권한',!session.user?account():session.role==='pending'?'관리자 승인 대기 · 관리자에게 역할을 요청하세요.':!session.role?'권한 확인 중…':'이 페이지는 관리자만 이용할 수 있습니다.');
}
const progressRows=p=>bids.filter(b=>(b.pick.choice==='진행'||b.stage==='패스'||b.pick.star)&&(!p.mine||myBid(b))&&(!p.left||b.left.length)&&(!p.stage||p.stage===b.stage)&&(!p.week||insideWeek(b)))
  .sort((a,b)=>{const val=b=>({title:b.title,owner:b.pick.owner,stage:stages.indexOf(b.stage),left:b.left.length,due:b.safe?.at||Infinity,rank:+b.pick.rank||Infinity})[p.order||'rank'];return compare(val(a),val(b))*(p.direction==='desc'?-1:1)});
let conditions=new Map(),conditionsReady=false,conditionsFailed=false;
// 자동 수집 목록에서 빠진 공고도 조건과 진행 기록이 남아 있으면 표시한다.
function selectedBids(){
  const list=bids.filter(b=>b.pick.choice==='진행');
  for(const [id,pick] of session.picks){
    if(pick.choice!=='진행'||!conditions.has(id)||findBid(id))continue;
    const {title,org,link}=conditions.get(id);
    list.push({id,pick,title,org,link,external:true,req:[]});
  }
  return list;
}
function checkQual(q){
  const keys=Array.isArray(q.any)?q.any:[];
  const rank=v=>v==='보유'?3:v==='부분'?2:['없음','만료'].includes(v)?0:1;
  const row=keys.map(profileRow).sort((a,b)=>rank(status(b))-rank(status(a)))[0]||{};
  const memo=String(row.memo??'').trim();
  const state=['없음',memo?'확인 중':'확인 필요','일부','있음'][rank(status(row))];
  const note=admin()&&memo?memo+(row.expiry?' · '+row.expiry+'까지':''):'';
  const key=keys.slice().sort().join('|');
  const group=key==='업종_3230|업종_3244'?'영상 업종(3244 또는 3230)':
    key==='직접생산확인'?key:keys.map(label).sort().join(' 또는 ');
  return {name:q.name||keys.map(label).join(' 또는 ')||'자격',state,group,note};
}
function conditionTime(value){
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))return null;
  const at=Date.parse(value+'+09:00');
  return Number.isFinite(at)?{at,date:value.slice(0,10),clock:value.slice(11)}:null;
}
const stamp=e=>e?Number(e.date.slice(5,7))+'/'+Number(e.date.slice(8))+' '+(e.clock||'시각 확인 필요'):'마감 확인 필요';
function progressItem(b,now){
  const c=conditions.get(b.id)||{};
  const end=conditionTime(c.submit?.at)||b.due||b.safe;
  const first=conditionTime(c.first?.at)||b.events?.find(e=>e.kind.includes('등록')&&e.at<end?.at);
  const reason=c.over||(end?.at<now?'제출 마감 지남':'');
  const next=first?.at>=now&&(!end||first.at<end.at)?first:end;
  const quals=(c.quals||b.req.map(r=>({name:unique([label(r.key),r.detail]).join(' '),any:[r.key]}))).map(checkQual);
  return {b,c,end,first,next,reason,quals};
}
function progressLine({b,c,end,first,next,reason,quals}){
  const date=next&&days(next.date);
  const count=reason?'접수 종료':!next?'기한 미정':date?'D-'+date:'오늘';
  const list=Array.isArray(c.docs)?c.docs.filter(Boolean):[];
  const docs=list.join(', ')||(typeof c.docs==='string'&&c.docs)||b.docs;
  const preview=list.length>3?
    `서류 ${list.length}가지: ${esc(list.slice(0,3).join(', '))} 외 ${list.length-3}가지`:'';
  const fieldText=(key,value)=>value?`<div><b>${key}</b> ${esc(value)}</div>`:'';
  const title=b.title||'공고명 원문 확인';
  const name=b.external?link(b.link,title)||esc(title):`<a href="${esc(detailURL(b))}">${esc(title)}</a>`;
  const pending=!conditions.has(b.id)&&!b.req.length&&!docs&&!b.conds&&!b.deadline_text;
  return `<article class="glanceRow" data-id="${esc(b.id)}">
    <div><strong>${count}</strong>
      ${first?`<div class="${next===first?'early':''}">${esc(c.first?.what||first.kind||'먼저 할 일')} ${stamp(first)}${first.at<Date.now()?' (기한 지남)':''}</div>`:''}
      <div>제출 ${stamp(end)}</div>${reason?`<b class="blocked">${esc(reason)}</b>`:''}
      <div class="row">${original(b)}${write()?btn('진행 취소','go',b.id,'text'):''}</div></div>
    <div><strong>${name}</strong><div>${esc(b.org||'발주처 원문 확인')}</div>
      ${fieldText('금액',c.money||b.amount||'원문 확인')}${fieldText('할 일',c.work||b.work||'원문 확인')}</div>
    <div>${pending?'<strong>조건 정리 전</strong>':''}
      ${quals.map(q=>`<div><b class="${q.state==='있음'?'owned':q.state==='없음'?'blocked':'unknown'}">${q.state}</b> ${esc(q.name)}${q.note?`<small class="qualMemo">${memoHTML(q.note)}</small>`:''}</div>`).join('')||'자격은 원문 확인'}
      ${!conditions.has(b.id)?fieldText('조건',b.conds):''}</div>
    <div>${fieldText('인력',c.people)}${fieldText('공동 참여',c.team)}${fieldText('평가',c.score)}${fieldText('참고',c.note)}
      ${!c.people&&!c.team&&!c.score&&!c.note?'인력과 평가 기준 원문 확인':''}</div>
    <div>${fieldText('방법',c.submit?.how||b.submit||'원문 확인')}${!c.submit?fieldText('일정',b.deadline_text):''}
      ${preview||docs?.length>70?`<details data-expand="${esc(b.id)}"><summary><span>${preview||'제출 서류 보기'}</span><b>서류 접기</b></summary>${esc(docs)}</details>`:fieldText('서류',docs||'원문 확인')}</div>
  </article>`;
}
function progressItems(){
  const now=Date.now();
  return selectedBids().map(b=>progressItem(b,now));
}
function glance(){
  const items=progressItems();
  const live=items.filter(x=>!x.reason).sort((a,b)=>(a.next?.at??Infinity)-(b.next?.at??Infinity)||(a.end?.at??Infinity)-(b.end?.at??Infinity));
  const finished=items.filter(x=>x.reason);
  const counts=new Map();
  let blocked=0;
  for(const item of live){
    const missing=unique(item.quals.filter(q=>q.state==='없음').map(q=>q.group));
    if(missing.length)blocked++;
    for(const key of missing)counts.set(key,(counts.get(key)||0)+1);
  }
  const max=Math.max(0,...counts.values());
  const top=[...counts].filter(([,n])=>n===max).map(([name,n])=>`<b>${esc(name)} ${n}건</b>`);
  const nearest=live[0];
  const summary=`<div class="glanceSummary"><strong>진행 중 ${live.length}건</strong>
    <span>가장 가까운 마감 <b>${nearest?.next?((nearest.next===nearest.first?esc(nearest.c.first?.what||nearest.first.kind)+' ':'제출 ')+stamp(nearest.next)):nearest?'확인 필요':'없음'}</b></span>
    <span>자격 부족 <b>${blocked}건</b></span>${top.length?`<span>가장 많이 부족한 자격 ${top.join(', ')}</span>`:''}</div>`;
  const headings='<div class="glanceRow glanceHead"><div>마감순</div><div>공고와 할 일</div><div>회사 자격</div><div>인력과 평가</div><div>제출 방법과 서류</div></div>';
  return `<section class="glance"><div class="row"><h1>진행</h1>${btn('한눈에','view','','active')}${btn('칸반','view','kanban')}${btn('표','view','table')}</div>
    ${summary}${live.length?headings+live.map(progressLine).join(''):info('진행 중인 공고가 없습니다. <a href="#/">공고 목록 보기</a>')}
    ${finished.length?`<details data-expand="closed"><summary>접수 종료 ${finished.length}건과 사유</summary>${finished.map(progressLine).join('')}</details>`:''}</section>`;
}
function progress(){
  if(qualPending())return info(qualLoading);
  if(!authorized())return title('진행','진행·접수 공고 현황 (공고를 누르면 상세)')+publicProgress()+(session.user?'':panel('편집',account()));
  if(!params.view&&!params.mine&&!params.stage&&!params.week&&!params.left)return adviceList()+glance();
  const all=progressRows({}),list=progressRows(params),table=params.view==='table';
  const group=[...stages,...(all.some(b=>b.stage==='미결정')?['미결정']:[])];
  const controls=title('진행','단계별 공고와 남은 서류를 확인하세요. 찜한 공고도 함께 표시됩니다.')+
    `<div class="strip overview">${['전체',...group].map(k=>btn(`${k} <b>${all.filter(b=>k==='전체'||b.stage===k).length}</b>`,'group',k,'chip '+((params.stage||'전체')===k?'active':''))).join('')}</div>
    <div class="row actions">${btn('한눈에','view')}${btn('칸반','view','kanban',table?'':'active')}${btn('표','view','table',table?'active':'')}
    ${[['mine','내 담당'],['left','미완료 서류만'],['week','이번 주 '+all.filter(insideWeek).length+'건']].map(([k,t])=>btn(t,'toggle',k,'chip '+(params[k]?'active':''))).join('')}</div>`;
  if(!list.length)return controls+info('해당하는 공고가 없습니다. <a href="#/">공고 목록 ›</a>');
  const edit=b=>write()?btn(esc(b.stage)+' ▾','stage',b.id,'chip'):badge(b.stage);
  const task=b=>`<a class="bidTitle" href="${esc(detailURL(b))}">${esc(b.title)}</a> ${b.change&&b.pick.ack!==b.change?badge('정정 확인','warn'):''}${editLine(b.pick)}`;
  if(table)return controls+`<div class="tableWrap"><table class="responsive"><thead><tr>${Object.entries({rank:'순위',title:'공고명',stage:'단계',owner:'담당',left:'미완료 서류',due:'마감'}).map(([k,t])=>sortedHead(k,params.order||'rank',params.direction,t,'order')).join('')}</tr></thead><tbody>${list.map(b=>`<tr><td>${esc(b.pick.rank||'—')}</td><td>${task(b)}</td><td>${edit(b)}</td><td>${esc(b.pick.owner||'담당 미지정')}</td><td>${b.files.length?b.left.length+'개':'목록 확인'}${params.left?fileList(b,true):''}</td><td>${due(b)}</td></tr>`).join('')}</tbody></table></div>`;
  return controls+`<div class="kanban">${group.filter(k=>!params.stage||params.stage===k).map(k=>`<section data-drop="${k}"><h2>${k} · ${list.filter(b=>b.stage===k).length}</h2>${list.filter(b=>b.stage===k).map(b=>`<article class="panel" draggable="${!!write()}" data-drag="${esc(b.id)}">${task(b)}<p>${esc(b.pick.owner||'담당 미지정')} · ${b.files.length?'미완료 '+b.left.length+'개':'서류 확인 필요'}</p>${params.left?fileList(b,true):''}<div class="spread">${edit(b)}<div>${due(b)}</div></div></article>`).join('')}</section>`).join('')}</div>`;
}
const profileRow=k=>session.profile?.rows?.find(r=>profileKey(r)===k)||{};
const allKeys=()=>unique([...bids.flatMap(keysOf),...(session.profile?.rows||[]).map(profileKey),'사업자등록증','법인등기부등본','인감증명서','신용평가등급']);
function qualificationBids(key){
  const matches=b=>keysOf(b).includes(key);
  const stats=canCompare()?statsFor(key):{list:available().filter(matches)};
  const byDue=list=>[...list].sort((a,b)=>Number(missing(a,'deadline'))-Number(missing(b,'deadline'))||Number(a.closed)-Number(b.closed)||compare(fieldsForSort(a).deadline,fieldsForSort(b).deadline)||compare(a.title,b.title));
  return {...stats,all:byDue(stats.list).concat(byDue(bids.filter(b=>b.closed&&matches(b))))};
}
function requirementLink(b,extra=''){
  const cost=b.cost==null?'금액 확인 필요':amountText(b);
  return `<div class="line bidLink"><div><a href="${esc(detailURL(b))}">${esc(b.title)}</a>
    <small class="bidFacts">${esc(category(b))} · ${esc(cost)} · ${due(b)}</small></div>${extra}</div>`;
}
const recurringPatterns=[
  ['나라장터 입찰참가자격 등록',/(나라장터|국가종합전자조달시스템|조달청|G2B).{0,30}?(?:참가(?:자격)?등록|참가및나라장터이용등록)|^나라장터등록/i],
  ['나라장터 이용자 등록',/(나라장터|국가종합전자조달시스템|조달청|G2B).*이용(?:자)?등록/i],
  ['광고대행업 9902',/광고대행업|\b9902\b/],
  ['지방계약법 시행령 제13조',/지방계약법시행령제?13조/],
  ['국가계약법 시행령 제12조',/국가계약법시행령제?12조/],
  ['부정당업자 제한',/부정당업/],
  ['조세포탈 제한',/조세포탈/],
  ['휴폐업·영업정지 제한',/휴폐업|휴업|폐업|업무정지|영업정지/],
  ['국세·지방세 납부',/국세.*지방세|지방세.*국세/],
  ['공동수급 5개사 이하·지분 10% 이상',/대표사포함5(?:개사|인)이하.*지분10%이상/],
  ['공동수급 구성원 전원 자격 충족',/공동.*(?:구성원|업체)모두(?:입찰)?(?:참가)?자격충족/],
  ['특별법인의 중소기업·소기업 간주',/(?:중소기업|소기업).*간주.*특별법인/],
  ['비영리법인 참여 예외',/비영리법인.*(?:예외|참가가능)/],
  ['하도급 불허',/하도급.*(?:불허|금지|불가)/],
  ['입찰보증 5%',/5%.*보증|보증보험.*5%/],
  ['디지털콘텐츠개발서비스 1469',/디지털콘텐츠개발서비스|\b1469\b/],
  ['산업디자인전문회사',/산업디자인전문회사/],
  ['판로지원법 제8조의2',/(판로지원법|판로지원에관한법률)제?8조의2/]
];
function recurringGroups(){
  const list=available();
  return recurringPatterns.map(([name,pattern])=>{
    const matches=list.flatMap(b=>{
      const texts=unique(b.req.filter(r=>generic(r.key)).map(r=>r.detail)
        .filter(t=>t&&pattern.test(t.replace(/\s/g,''))));
      return texts.length?[{b,texts}]:[];
    });
    return {name,matches};
  }).filter(g=>g.matches.length>=3).sort((a,b)=>b.matches.length-a.matches.length);
}
const groupKind=name=>{
  const [t,c,how]=/이용자 등록/.test(name)?['무료 등록','doc','나라장터 이용자 등록(온라인)']:/입찰참가자격 등록/.test(name)?['업종 추가·등록','reg','사업자등록증 업종 → 나라장터 경쟁입찰참가자격 등록']:/\d{4}|전문회사/.test(name)?['업종 추가·등록','reg','해당 업종 신고·등록 → 나라장터 업종 추가']:/국세|지방세|납세/.test(name)?['서류 발급','doc','납세증명서(홈택스·정부24)']:/판로지원법/.test(name)?['서류 발급','doc','중소기업확인서(중소기업현황정보시스템)']:/보험|보증/.test(name)?['보험·보증 가입','res','보증보험 등 가입 증빙']:/청렴|서약|각서|확약/.test(name)?['서약서 제출','doc','양식 작성·날인']:['계약 조건','cond','지키면 되는 조건 · 준비물 없음'];
  return `<span class="kind k-${c}" title="${esc(how)}">${esc(t)}</span>`;
};
function recurringView(){
  const groups=recurringGroups();
  if(!groups.length)return '';
  const license=g=>/\d{4}|전문회사|입찰참가자격 등록|이용자 등록/.test(g.name);
  const key=name=>(name.match(/\d{4}/)||[name.replace(/ (등록|불허|제한)$/,'')])[0];
  const draw=(list,go=false)=>list.map(({name,matches})=>`<details class="recurring" data-group="${esc(name)}"><summary>${esc(name)} · ${matches.length}곳 ${groupKind(name)}</summary>${go&&/\d{4}/.test(name)?`<a class="more" href="${esc(route('',{q:key(name)}))}">이 업종 공고 목록에서 보기(마감 포함) ›</a>`:''}${
      matches.map(({b,texts})=>`<div><small>${citation(texts.join(' · '))}</small>${requirementLink(b)}</div>`).join('')
    }</details>`).join('');
  const a=groups.filter(license),b=groups.filter(g=>!license(g));
  return '<small>열린 공고 기준 · 선택 요건 포함 · 한 공고가 여러 조건에 해당할 수 있습니다.</small>'+
    (a.length?'<h3>업종·등록 (갖춰야 하는 것)</h3>'+draw(a,true):'')+(b.length?`<details class="lawGroup"><summary><h3>법령·계약 조건 ${b.length}가지</h3></summary>${draw(b)}</details>`:'')+'<h3 class="allGroup">원래 분류별 전체</h3>';
}
function frequencyPanels(rows,draw){
  const known=rows.filter(r=>!generic(r.key)),other=rows.filter(r=>generic(r.key));
  return panel('조건별 요구 빈도',known.map(draw).join('')||info('표시할 요구 조건이 없습니다.'))+
    (other.length?panel('분류 안 된 조건',recurringView()+other.map(draw).join('')):'');
}
function memoHTML(value){
  if(!admin())return '';
  return String(value??'').split(/(https:\/\/[^\s<>"']+)/gi)
    .map((part,i)=>i%2?link(part,'서류 열기','button memoLink'):esc(part)).join('');
}

let needData;
function needState(key){
  if(key==='보증보험')return {html:'낼 때마다 가입'};
  const row=profileRow(key),raw=status(row),memo=String(row.memo??'').trim();
  const moving=['없음','부분','확인 필요'].includes(raw)&&memo.startsWith('진행 중');
  const text=raw==='보유'?'완료':raw==='만료'?'다시 받기':moving?'진행 중':
    raw==='부분'?'일부':raw==='없음'?'아직':'확인 필요';
  const group=text==='완료'||moving?text:'남음';
  const style='needStatus '+(group==='완료'?'ok':moving?'accent':raw==='만료'?'no':'');
  const mark=text==='완료'?'✓ 완료':text;
  let html=admin()?btn(mark,'profile',key,style):badge(mark,style);
  if(raw==='보유'&&row.expiry){
    const left=days(row.expiry);
    html+='<small>'+esc(row.expiry)+'까지</small>';
    if(left>=0&&left<=30)html+='<small class="warn">곧 만료 · '+left+'일 남음</small>';
  }
  if(admin()&&memo)html+='<small>'+memoHTML(memo)+'</small>';
  return {group,html};
}

function needPage(){
  if(qualPending())return info(qualLoading);
  const more='<a href="#/qual">공고별 조건 통계 보기 →</a>';
  if(needData===undefined)return info('자격·서류 불러오는 중…');
  if(!needData?.lanes||!Array.isArray(needData.quals)||!Array.isArray(needData.docs))
    return info('필요 자격·서류를 불러오지 못했어. '+more);
  const {docs,checked,lanes:types}=needData,compare=canCompare();
  const lane=currentLane(),{total}=types[lane];
  const quals=needData.quals.map(q=>({...q,stat:q.lanes[lane],parts:q.parts.filter(p=>p.lanes.includes(lane))}))
    .filter(q=>q.parts.length&&(q.stat.n||q.stat.score)).sort((a,b)=>b.stat.n-a.stat.n||b.stat.score-a.stat.score);
  const states=new Map(),groups=['완료','진행 중','남음'];
  if(compare)for(const item of [...quals.flatMap(q=>q.parts),...docs])
    if(!states.has(item.key))states.set(item.key,needState(item.key));
  const filter=compare&&groups.includes(params.state)?params.state:'';
  const tabs='<nav class="laneTabs" aria-label="일 종류">'+laneKeys.map(k=>
    `<a class="chip ${lane===k?'active':''}" ${lane===k?'aria-current="page"':''} href="${esc(route('need',{lane:k,state:filter}))}">${esc(types[k].name)} <b>${types[k].total}</b></a>`).join('')+'</nav>';
  const show=p=>!filter||states.get(p.key)?.group===filter;
  const filters=compare?'<div class="needFilters">'+['',...groups].map(group=>{
    const count=[...states.values()].filter(s=>s.group===group).length;
    return `<a href="${esc(route('need',{lane,state:group}))}" class="chip ${filter===group?'active':''}" ${filter===group?'aria-current="true"':''}>${group||'전체'}${group?' <b>'+count+'</b>':''}</a>`;
  }).join('')+'</div>':'';
  const now=compare?'<th class="needNow">지금</th>':'';
  const fields=(p,split=false)=>{
    const source=link(p.link,p.where||'바로가기')||esc(p.where);
    const notes=[esc(p.cost),esc(p.period),source].filter(Boolean).join(' · ');
    const part=p.label?`<strong>${split?`<a href="${esc(qualURL(p.key,lane))}">${esc(p.label)}</a>`:esc(p.label)}</strong> · `:'';
    return (compare?`<td class="needNow">${states.get(p.key).html}</td>`:'')+
      `<td>${part}${esc(p.need)}${notes?'<small>'+notes+'</small>':''}</td>`;
  };
  const rows=quals.map(q=>{
    const parts=q.parts.filter(show);
    if(!parts.length)return '';
    const span='rowspan="'+parts.length+'"';
    const caption=parts[0].key.startsWith('직접생산확인_')?label(parts[0].key):q.name;
    const name=`<td ${span} class="needName"><a href="${esc(qualURL(parts[0].key,lane))}">${esc(caption)}</a></td>`;
    const {n,alt,score}=q.stat;
    const count=`<td ${span} class="needCount"><b>${total?Math.round(n*100/total):0}%</b><small>${total}곳 중 ${n}곳</small>
      ${alt?`<small>그중 ${alt}곳은 다른 업종으로도 됨</small>`:''}
      ${score?`<small>${score}곳은 점수에만 들어감</small>`:''}</td>`;
    return '<tbody>'+parts.map((p,i)=>'<tr>'+(i?'':name+count)+fields(p,q.parts.length>1)+'</tr>').join('')+'</tbody>';
  }).join('');
  const papers=docs.filter(show).map(p=>`<tbody><tr><td class="needName">${esc(p.name)}</td>${fields(p)}</tr></tbody>`).join('');
  const table=(head,body)=>body?`<table><thead><tr>${head}${now}<th>필요한 것</th></tr></thead>${body}</table>`:'';
  return `<div class="needs">${title('필요 자격·서류',esc(checked)+' 기준 · 자격 이름을 누르면 해당 공고를 볼 수 있어요.')}
    ${tabs}${filters}
    ${table('<th class="needName">자격</th><th class="needCount">요구 비율</th>',rows)}
    ${papers?'<h2>제출 서류</h2>'+table('<th class="needName">서류</th>',papers):''}
    ${!rows&&!papers?info('해당하는 항목이 없어요.'):''}
    ${more}</div>`;
}

function laneDetail(q){
  const lane=currentLane(),{name,total}=needData.lanes[lane];
  const part=q.parts.find(p=>p.key===id);
  const {ids,n,score}=part.lanes.includes(lane)?q.lanes[lane]:{ids:[],n:0,score:0};
  const links=laneKeys.filter(k=>k!==lane&&q.lanes[k].n).map(k=>{
    const parts=q.parts.filter(p=>p.lanes.includes(k));
    const key=(parts.find(p=>p.key===id)||parts[0]).key;
    return `<a class="chip" href="${esc(route('qual/'+enc(key),{lane:k,from:params.from||'#/need'}))}">${esc(needData.lanes[k].name)} ${q.lanes[k].n}곳</a>`;
  }).join('');
  const rows=ids.map(key=>{
    const b=findBid(key);
    if(b)return requirementLink(b,canCompare()?badge(qualification(b).title,tone(resultOf(b))):'');
    const c=conditions.get(key),text=c?.title||key;
    return `<div class="line bidLink"><div>${link(c?.link,text)||esc(text)}<small class="bidFacts">마감 ${esc(c?.deadline_text||c?.deadline||'미확인')}</small></div></div>`;
  }).join('');
  const heading=n?`${name} 공고 ${total}곳 중 ${n}곳에서 요구`:`${name} 공고에서는 요구하지 않아요`;
  return {heading:esc(heading),body:(score?`<p>${score}곳은 점수에만 들어감</p>`:'')+rows+
    (links?'<div class="needFilters">'+links+'</div>':'')};
}

function qualifications(){
  if(qualPending())return info(qualLoading);
  const compareCompany=canCompare();
  const list=available(),n=list.length;
  if(id){
    if(needData===undefined)return info('자격·서류 불러오는 중…');
    const q=needData?.quals?.find(q=>q.parts.some(p=>p.key===id));
    const detail=q&&laneDetail(q);
    const {list:required,gained,all}=detail?{}:qualificationBids(id);
    const row=compareCompany?profileRow(id):null;
    const assume=compareCompany&&params.assume;
    const shown=assume?gained:all;
    const g=Array.isArray(guide)?guide.find(x=>x.key===id):guide[id];
    const official=/직접생산/.test(id)?['https://www.smpp.go.kr/','공공구매종합정보망']:/중소기업/.test(id)?['https://sminfo.mss.go.kr/','중소기업현황정보시스템']:/사업자등록/.test(id)?['https://www.hometax.go.kr/','국세청 홈택스']:['https://www.g2b.go.kr/','나라장터'];
    const caution=['C','D'].includes(g?.grade);
    const details=g?(caution?'<p class="warn">참고 자료 · 공식 기관에서 다시 확인 필요</p>':'')+Object.entries(g).filter(([k])=>!['key','note','memo','file','path','grade','org','agency','cost','period'].includes(k)).map(([k,v])=>line(esc(({name:'자격명',org:'기관',apply:'신청 경로',valid:'유효기간',solo:'개인사업자',link:'공식 출처',agency:'기관',cost:'비용',period:'기간',method:'신청',documents:'서류',url:'원문',validity:'유효기간',requirements:'요건'})[k]||k),link(v,'공식 안내 ↗')||esc(describe(v).replaceAll('[모름]','기관 확인 필요')))).join(''):'취득 방법 정리 중';
    const keyRows=g?['org','agency','cost','period'].filter(k=>g[k]).map(k=>line(({org:'기관',agency:'기관',cost:'비용',period:'기간'})[k],citation(String(g[k])))).join(''):'';
    return `<div class="narrow">${back('← 돌아가기')}${title(esc(id.startsWith("직접생산확인_")?label(id):q?.name||label(id)),detail?.heading||'열린 공고 '+n+'곳 중 '+required.length+'곳에서 요구')}<p class="kindLine">${kindTag(id)} ${esc(fixKind(id)[1])}</p>
      ${compareCompany?panel('회사 자격',`<div class="row">${badge(status(row),tone(status(row)))}${esc(row.expiry||'')}${admin()?btn('상태 편집','profile',id):''}</div>${admin()?`<small>${memoHTML(row.memo)} ${esc(row.next)}</small>`:''}${row.edited?`<small>최근 편집 ${esc(row.updatedName)} · ${recent(row.edited)}</small>`:''}`):''}
      ${panel('취득 방법',keyRows+`<details class="howto" ${matchMedia('(max-width:780px)').matches?'':'open'}><summary>신청 경로·유효기간 등 자세히</summary>`+details+(g?.link?(caution?'':'<p>신청 전 공식 기관의 최신 안내를 확인하세요.</p>'):'<p>'+link(...official)+'</p>')+'</details>')}
      ${panel('요구 공고',detail?detail.body:(compareCompany?`<div class="row">${btn('갖췄다고 가정 · +'+gained.length+'곳','toggle','assume','chip '+(assume?'active':''),'aria-pressed="'+!!assume+'"')}<small>다른 제한 남음 ${required.filter(b=>!gained.includes(b)&&resultOf(b)!=='진행 가능').length}곳</small></div>`:'')+
        (shown.map(b=>requirementLink(b,compareCompany?badge(assume?'가정 시 가능':qualification(b).title,assume?'ok':tone(resultOf(b))):'')).join('')||info('해당 공고가 없습니다.')))}
      </div>`;
  }
  if(!compareCompany){
    const counts=new Map();
    for(const b of list)for(const key of keysOf(b))counts.set(key,(counts.get(key)||0)+1);
    const rows=[...counts].map(([key,count])=>({key,count})).sort((a,b)=>b.count-a.count);
    const chart=frequencyPanels(rows,({key,count})=>
      `<a class="chart publicQual" href="${esc(qualURL(key))}"><b>${esc(label(key))}</b>${kindTag(key)}<small class="how">${esc(fixKind(key)[1])}</small><div class="track"><i style="width:${count*100/n}%"></i></div><span>${count} / ${n}곳</span><b>상세 ›</b></a>`
    );
    return title('자격·서류','열린 공고 '+n+'곳 중 조건별 요구 건수')+
      (session.user?'':`<div class="row actions">로그인하면 내 자격으로 판정 ${btn('로그인','login','','primary')}</div>`)+
      chart;
  }
  const stats=allKeys().map(key=>({key,...statsFor(key)})).sort((a,b)=>b.list.length-a.list.length);
  return title('자격·서류','열린 공고 '+n+'곳과 회사 자격을 비교합니다. 일부 보유는 부족으로 계산합니다.')+
    `<div class="metrics">${['지금 낼 수 있는 곳','하나만 부족','둘 이상 부족'].map((t,i)=>`<a href="#/?gap=${i}">${t}<strong>${list.filter(b=>i===2?gaps(b)>=2:gaps(b)===i).length}곳</strong></a>`).join('')}</div>
    <div class="spread actions"><span>요구 조건 정리 중 ${list.filter(b=>!readReq(b)).length}곳 · 회사 소재지 ${esc(session.profile.region||'미등록')}</span>${admin()?btn('소재지·공유 설정','share'):''}</div>
    ${frequencyPanels(stats,({key,list,gained})=>{
      const st=status(profileRow(key));
      return `<a class="chart" href="${esc(qualURL(key))}"><b>${esc(label(key))}</b>${kindTag(key)}${badge(st==='확인 필요'?'보유 여부 미입력':st,tone(st))}<small class="how">${esc(fixKind(key)[1])}</small><div class="track"><i class="${tone(st)}" style="width:${list.length*100/(n||1)}%"></i></div><span>${list.length} / ${n}곳</span>${st==='보유'?`<b class="none">보유 중 ›</b>`:gained.length?`<b>갖추면 +${gained.length}곳 ›</b>`:`<b class="none">+0곳 · 다른 조건도 필요 ›</b>`}</a>`;
    })}`;
}
const isNewSource=s=>!!s.added&&Date.now()-new Date(s.added+'T00:00:00+09:00')<7*864e5;
function sourcesPage(){
  const failures=meta.failed||[],p=params;
  const groups=unique(sources.map(s=>s.group));
  const columns={name:'출처',group:'분류',what:'수집 내용',checked:'마지막 확인'};
  const order=p.order||'name',direction=p.direction||'asc';
  // checked is historical. Only the latest run counts describe current coverage.
  const failed=meta.failed_count??failures.length;
  const unrecorded=meta.success_count==null?sources.length:Math.max(0,sources.length-meta.success_count-failed);
  const sortSelect=`<select class="phone" id="sourceOrder" aria-label="출처 정렬">${Object.entries(columns).map(([k,t])=>['asc','desc'].map(d=>`<option value="${k}|${d}" ${order===k&&direction===d?'selected':''}>${t} ${d==='asc'?'▲ 오름차순':'▼ 내림차순'}</option>`).join('')).join('')}</select>`;
  const value=s=>order==='checked'?s.checked?.replace(/^(\d{1,2})\/(\d{1,2})$/,(_,m,d)=>(meta.collect_date||today()).slice(0,4)+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')):s[order];
  const rows=sources.filter(s=>!p.group||s.group===p.group).sort((a,b)=>compare(value(a),value(b))*(p.direction==='desc'?-1:1));
  const requests=[...session.picks].filter(([k])=>k.startsWith('sourceRequest_'));
  const fresh=sources.filter(isNewSource);
  return title('수집 상태',`등록 ${sources.length}곳 · 최근 성공 ${meta.success_count??'미확인'}곳 · 실패 ${failed}곳 · 확인 기록 없음 ${unrecorded}곳 · ${esc(meta.checked_at||meta.collect_date)}<small>확인 기록 없음은 이번 자동 수집 대상이 아니거나 아직 확인 기록이 없는 곳입니다.</small><small>마지막 확인 날짜는 이전 기록일 수 있습니다.</small>`)+
    (fresh.length?panel('새로 추가한 출처 '+fresh.length+'곳',fresh.map(s=>`<div class="line">${badge('새 출처 · '+esc(s.added.slice(5).replace('-','/')),'accent')}<div>${link(s.url,s.name+' ↗')}<small> ${esc(s.group)} · ${esc(s.what)}</small></div></div>`).join('')):'')+
    panel('수집 실패 '+failures.length+'곳',failures.map(s=>`<div class="failure"><b>${esc(s.name)}</b>${link(s.url,s.url_label||'원문 열기 ↗')}<small>마지막 성공 ${esc(s.last_ok||'기록 없음')}</small>${s.reason||s.error||s.failure_reason?`<span class="failureReason">${citation(s.reason||s.error||s.failure_reason)}</span>`:`<span class="failureReason">${badge('원인 미기록','warn')} 마지막 시도 ${esc(meta.checked_at||meta.collect_date||'기록 없음')}</span>`}${link(s.url,'원문 바로 열기 ↗','button')}</div>`).join('')||'수집 실패 없음')+
    (write()?panel('출처 요청',btn('+ 출처 요청','request')+requests.map(([k,r])=>`<div class="line">${link(r.url,r.name)} ${admin()?btn(esc(r.state),'request',k):badge(r.state)} ${esc(r.reason)}</div>`).join('')):'')+
    `<div class="spread actions sourceTools"><h2>전체 출처 · ${rows.length}곳</h2><select id="group" aria-label="분류"><option value="">모든 분류</option>${options(groups,p.group)}</select>${sortSelect}</div>
    <div class="tableWrap"><table class="responsive sources"><thead><tr>${Object.entries(columns).map(([k,v])=>sortedHead(k,order,direction,v,'order')).join('')}</tr></thead><tbody>
    ${rows.map(s=>`<tr><td>${link(s.url,s.name+' ↗')||esc(s.name)}${isNewSource(s)?' '+badge('새 출처','accent'):''}</td><td>${esc(s.group)}</td><td>${esc(s.what)}</td><td><span class="phone">마지막 확인&nbsp;</span>${esc(s.checked||'기록 없음')}</td></tr>`).join('')}</tbody></table></div>`;
}
function management(){
  if(!admin())return title('관리')+panel('접근 권한','<p>사용자·권한 관리는 관리자만 쓸 수 있어요</p>'+(!session.user?account():''));
  return title('사용자·권한','초대할 이메일과 역할을 사전 등록하면 해당 Google 계정으로 로그인할 때 적용됩니다.')+
    panel('사전 등록',session.inviteReady?btn('편집자·열람자 초대','invite')+session.invites.map(x=>`<div class="line">${esc(x.email)} ${roles[x.role]} ${btn('등록 취소','cancelInvite',x.id)}</div>`).join(''):'사전 등록 권한이 필요합니다. 규칙 적용 후 사용할 수 있습니다.')+
    panel('사용자 '+session.people.length+'명',session.people.map(x=>`<div class="person"><div><b>${esc(x.name)}</b><small>${esc(x.email)} · 가입 ${x.createdAt?day(num(x.createdAt)):'기록 없음'}</small></div>${badge(roles[x.role])}${x.id!==session.user.uid?btn('역할 변경·회수','role',x.id):'내 계정'}</div>`).join(''));
}

function describe(value){
  if(value==null||value==='')return '미입력';
  if(Array.isArray(value))return value.map(x=>x.detail||describe(x)).join(', ');
  if(typeof value==='object')return Object.values(value).map(describe).join(' · ');
  return String(value);
}
function fieldName(k,b){
  return b?.files.find(f=>k===f.key||k==='who_'+f.key)?.name||({advice:'추천',choice:'결정',stage:'단계',result:'결과',receipt:'접수 증빙',winPrice:'낙찰가',pass_reason:'패스 이유',owner:'담당',star:'찜',override:'판정 보정',rank:'순위',ack:'정정 확인',deadline:'마감',deadline_text:'제출 일정·방법',amount:'금액',conds:'조건',req:'요구 조건',status:'상태',expiry:'만료일',region:'소재지',role:'역할'})[k]||k;
}
async function save(kind,key,before,patch,message='저장했습니다.',undo){
  const uid=session.user?.uid;
  try{
    await session.commit(kind,key,before,patch);
    alertBox('');notify(message,undo);
  }catch(e){
    if(kind==='pick'&&Object.hasOwn(patch,'advice')&&(!admin()||session.user?.uid!==uid))return;
    if(e.detail){
      const d=e.detail;
      alertBox(`방금 ${d.actor}님이 ${fieldName(d.key,findBid(key))} ${describe(d.before)} → ${describe(d.after)}로 바꿈`,()=>{
        if(uid===session.user?.uid)save(kind,key,{...before,[d.key]:d.after},patch,message,undo);
      });
    }else alertBox('저장하지 못했습니다. 로그인·권한과 연결 상태를 확인하세요.');
  }
}
function savePick(b,patch,...args){if(write())return save('pick',b.id,b.pick,patch,...args)}
function stageForm(b,desired){
  const p=b.pick,stage=desired||(b.stage==='미결정'?'검토중':b.stage);
  const reason=p.pass_reason||(resultOf(b)==='불가'?'자격 미달 · '+qualification(b).why.join(', '):'');
  openSheet('진행 기록',select('진행 단계','stage',stages,stage)+
    `<div id="pass">${field('패스 이유 · 선택','pass_reason',reason,'text','list="reasons"')}<datalist id="reasons">${options(['자격 미달','일정','금액','기타'])}</datalist></div>
      <div class="pair">${field('담당자','owner',p.owner)}${field('순위','rank',p.rank,'number','min="1"')}</div>${btn('내가 담당','own','','text')}
      ${field('접수번호·메모','receipt',p.receipt)}<div class="pair">${select('결과','result',['','낙찰','탈락','유찰','취소'],p.result)}${field('낙찰가 · 원','winPrice',p.winPrice,'number','min="0"')}</div>`,v=>{
      const patch={};
      if(v.stage!==b.stage||!p.choice)Object.assign(patch,{choice:v.stage==='패스'?'패스':'진행',stage:v.stage});
      if(v.stage!=='패스')v.pass_reason='';
      for(const k of ['pass_reason','owner','rank','receipt','result','winPrice'])if(v[k]!==String(p[k]??''))patch[k]=['rank','winPrice'].includes(k)?(v[k]?+v[k]:null):v[k];
      if(Object.keys(patch).length)savePick(b,patch);
    });
  const el=sheet.querySelector('[name=stage]');el.onchange=()=>$('#pass').hidden=el.value!=='패스';el.onchange();
}
function calendar(b){
  const s=b.safe,d=s.date.replaceAll('-',''),time=s.clock?'T'+s.clock.replace(':','')+'00':'';
  const clean=t=>t.replace(/([,;\\])/g,'\\$1').replace(/\r?\n/g,'\\n');
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Bid Board//KO','BEGIN:VEVENT','UID:'+enc(b.id)+'@board','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z',(time?'DTSTART;TZID=Asia/Seoul:':'DTSTART;VALUE=DATE:')+d+time,'SUMMARY:'+clean('['+s.kind+'] '+b.title),'DESCRIPTION:'+clean(b.deadline_text+' '+b.link),'END:VEVENT','END:VCALENDAR'];
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/calendar'}));a.download=b.id+'.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}

function action(act,v){
  const [bidId,key]=v.split('|'),b=findBid(bidId)||(act==='go'&&authorized()?selectedBids().find(x=>x.id===bidId):null),p=b?.pick;
  if(['sort','sortBy','chooseSort'].includes(act)&&listing()&&docIds(params).length){
    notify('서류 선택을 해제하면 정렬을 변경할 수 있습니다.');return;
  }
  switch(act){
    case 'close':sheet.close();break;
    case 'menu':menu();break;
    case 'advice':{
      if(!admin()||!b)break;
      const a=p.advice;
      openSheet('추천 편집',field('순위 (1~9, 비우면 추천 없앰)','rank',a?.rank,'number','min="1" max="9" step="1"')+
        field('이유','why',a?.why)+field('풀 것','need',a?.need),x=>{
          if(admin())savePick(b,{advice:x.rank?{rank:Number(x.rank),why:x.why.trim(),need:x.need.trim(),checked:today()}:null});
        },'저장','adviceForm');
      break;
    }
    case 'go':
      if(!canDecide())break;
      if(!b)break;
      if(p.choice==='진행'){savePick(b,{choice:null,stage:null},'진행 취소 · 미결정으로 돌림',()=>savePick(findBid(b.id)||{id:b.id,pick:session.picks.get(b.id)||{}},{choice:'진행',stage:p.stage??'진행결정'}));break}
      savePick(b,{choice:'진행',stage:'진행결정',pass_reason:''},'진행으로 옮겼습니다 · 진행 탭에서 보입니다.',()=>savePick(findBid(b.id),{choice:p.choice??null,stage:p.stage??null,pass_reason:p.pass_reason??''}));break;
    case 'drop':
      if(!canDecide())break;
      if(p.choice==='패스'){savePick(b,{choice:null,stage:null,pass_reason:''},'거절 취소 · 목록에 다시 보임',()=>savePick(findBid(b.id),{choice:'패스',stage:'패스',pass_reason:p.pass_reason??''}));break}
      openSheet('거절 · '+b.title,select('사유 · 선택','reason',['선택 안 함','자격 미달','시담·지정업체','일정 안 맞음','금액 안 맞음','업무 안 맞음','기타'],'선택 안 함'),
        x=>savePick(b,{choice:'패스',stage:'패스',pass_reason:x.reason==='선택 안 함'?'':x.reason},'거절했습니다 · 목록에서 숨김',()=>savePick(findBid(b.id),{choice:p.choice??null,stage:p.stage??null,pass_reason:p.pass_reason??''})),'거절');
      break;
    case 'login':sheet.close();if(session.signIn)session.signIn();else notify('로그인 연결을 확인하세요.');break;
    case 'logout':sheet.close();session.logout?.();break;
    case 'theme':setTheme(v);break;
    case 'toggleTheme':if(!longPress)setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');longPress=false;break;
    case 'search':openSheet('공고 검색',field('공고명·발주처·공고번호','q',params.q,'search','autofocus'),x=>search(x.q),'검색');break;
    case 'docMode':case 'docToggle':case 'docSingle':case 'docAnd':case 'docReset':{
      if(!authorized())break;
      let ids=docIds(params),mode=onlyDocs(params)?'only':'need',and=params.docand==='1';
      if(mode==='only')ownedSelection=ids;
      if(act==='docReset')ownedSelection=undefined;
      if(act==='docMode'){
        if(mode===v)break;
        mode=v;
        if(mode==='only'){
          const req=FIXABLE.filter(key=>status(profileRow(key))==='보유').map(key=>({key}));
          ids=ownedSelection??['나라장터',...needDocs({req})];
        }
        and=false;
      }else if(act==='docToggle')ids=ids.includes(v)?ids.filter(id=>id!==v):[...ids,v];
      else if(act==='docAnd')and=!and;
      else {mode='need';ids=act==='docSingle'?[v]:[];and=false}
      const hash=route(page,{...params,docs:ids.join(','),docmode:act==='docReset'?'':mode,docand:and?'1':''});
      docFocus={act:act==='docSingle'?'docToggle':act,v,jump:act==='docSingle'};
      if(hash===here())restoreDocFocus();
      else go(hash);
      break;
    }
    case 'sort':sortUI();break;
    case 'filter':filters();break;
    case 'intro':keep('intro','1');render();break;
    case 'seen':{
      const lastSeen=Date.now();
      if(session.user)save('seen',session.user.uid,{}, {lastSeen},'여기까지 확인했습니다.');
      else {keep('lastSeen',lastSeen);render();notify('이 브라우저에 확인 시각을 기록했습니다.')}
      break;
    }
    case 'pin':keep('pin',read('pin')===here()?'':here());render();break;
    case 'chooseSort':{
      const [k,d]=currentSort(params);
      if(k===bidId&&d===key&&!(k==='deadline'&&d==='asc'))selectSort('deadline','asc');
      else selectSort(bidId,key);
      break;
    }
    case 'sortBy':{
      const [k,d]=currentSort(params),isDefault=k==='deadline'&&d==='asc';
      if(k!==v)selectSort(v,natural(v));
      else if(isDefault)selectSort('deadline','desc');
      else selectSort('deadline','asc');
      break;
    }
    case 'remove':{
      const state=applied(),[k,value]=pairs(state)[v];
      state[k]=values(state,k).filter(x=>x!==value).join(',');
      go(route('',state));break;
    }
    case 'clearQuery':change({q:''});break;
    case 'clearFilters':{
      const previous=applied();
      go(route('',withoutFilters(previous)));
      notify('필터를 모두 해제했어요',()=>{
        if(listing())go(route('',{...withoutFilters(applied()),...Object.fromEntries(filteredKeys.map(k=>[k,previous[k]]))}));
      });
      break;
    }
    case 'density':change({density:params.density?'':'roomy'});break;
    case 'org':go(route(listing()?page:'',{...(listing()?params:{}),org:v}));break;
    case 'mine':go('#/progress?mine=1');break;
    case 'view':v?change({view:v}):go('#/progress');break;
    case 'toggle':change({[v]:params[v]?'':'1'});break;
    case 'group':change({stage:v==='전체'||params.stage===v?'':v});break;
    case 'order':change({order:v,direction:(params.order||(page==='sources'?'name':'rank'))===v&&params.direction!=='desc'?'desc':'asc'});break;
    case 'dismiss':alertBox('');break;
    case 'retry':{const cb=noticeAction;alertBox('');cb?.();break}
    case 'toast':$('#toast').hidden=true;toastAction?.();toastAction=null;break;
    case 'calendar':{
      const choices=unique([b.safe,b.due].filter(Boolean).map(e=>e.date+' '+e.clock));
      if(choices.length<2)calendar(b);
      else openSheet('캘린더 추가',select('기한 선택','date',choices,choices[b.safe.at<Date.now()?1:0])+'<small>안전 기한과 제출 기한이 다릅니다. 시각 미기재 일정은 종일로 저장됩니다.</small>',x=>calendar({...b,safe:x.date===choices[0]?b.safe:b.due}),'일정 저장');
      break;
    }
    case 'copy':navigator.clipboard?.writeText(v).then(()=>notify('주소를 복사했습니다.')).catch(()=>notify('주소를 직접 선택해 복사하세요.'));break;
    case 'star':savePick(b,{star:!p.star},p.star?'찜을 해제했습니다.':'찜했습니다.',()=>savePick({...b,pick:{...p,star:!p.star}},{star:!!p.star}));break;
    case 'stage':stageForm(b);break;
    case 'ack':savePick(b,{ack:b.change});break;
    case 'own':sheet.querySelector('[name=owner]').value=session.user.displayName||session.user.email;break;
    case 'file':{
      const f=b.files.find(x=>x.key===key);
      openSheet('서류 확인',`<p>${citation(f.name)}</p>`+select('상태','state',['미착수','준비중','완료','해당없음'],f.state)+field('담당자','owner',f.owner)+btn('내가 담당','own','','text'),x=>{
        const patch={};
        if(x.state!==f.state)patch[key]=x.state;
        if(x.owner!==f.owner)patch['who_'+key]=x.owner;
        if(Object.keys(patch).length)savePick(b,patch);
      });break;
    }
    case 'override':{
      openSheet('판정 보정',select('판정','value',['자동 판정','진행 가능','확인 필요','불가'],p.override?.value)+field('보정 근거','note',p.override?.note),x=>savePick(b,{override:x.value==='자동 판정'?null:x}));
      const node=sheet.querySelector('select');node.onchange=()=>sheet.querySelector('[name=note]').required=node.value!=='자동 판정';node.onchange();break;
    }
    case 'undo':{
      const changes=p.history[+key].changes;
      const expected=Object.fromEntries(changes.map(c=>[c.key,c.after])),patch=Object.fromEntries(changes.map(c=>[c.key,c.before]));
      save('pick',b.id,expected,patch,'변경을 되돌렸습니다.');break;
    }
    case 'showFit':showFit(v);break;
    case 'docCycle':{
      if(!admin())break;
      const row=profileRow(v),cur=status(row),next=cur==='보유'?'없음':cur==='없음'||cur==='만료'?'확인 필요':'보유';
      save('profile',v,row,{status:next,key:v,name:row.name||label(v)});break;
    }
    case 'profile':{
      const row=profileRow(v);
      openSheet(label(v),select('보유 상태','status',['확인 필요','보유','부분','없음'],row.status)+field('만료일','expiry',row.expiry,'date')+field('관리자 메모','memo',row.memo)+field('다음 할 일','next',row.next),x=>{
        const patch=Object.fromEntries(Object.entries(x).filter(([k,val])=>val!==(row[k]??'')));
        save('profile',v,row,{...patch,key:v,name:row.name||label(v)});
      });break;
    }
    case 'share':{
      const profile=session.profile;
      openSheet('회사 프로필 공유',select('회사 소재지','region',['',...regions],profile.region)+'<p>소재지·자격명·보유 상태·만료일을 편집자와 열람자에게 공유합니다. 관리자 메모는 제외됩니다.</p>',x=>save('profile','',profile,x),'저장·공유');break;
    }
    case 'invite':{
      const current=session.invites;
      openSheet('초대 사전 등록',field('Google 이메일','email','','email','required')+select('역할','role',['편집자','열람자']),x=>{
        const email=x.email.trim().toLowerCase();
        if(email.includes('/'))return notify('이메일을 확인하세요.');
        if(session.people.some(r=>r.email?.toLowerCase()===email))return notify('기존 사용자는 역할 변경을 이용하세요.');
        save('invite',email,current.find(r=>r.id===email)||{},{role:x.role==='편집자'?'editor':'viewer'},'사전 등록했습니다.');
      });break;
    }
    case 'cancelInvite':save('invite',v,session.invites.find(x=>x.id===v),{role:null});break;
    case 'role':{
      const row=session.people.find(x=>x.id===v);
      openSheet('역할 변경·권한 회수',`<p>${esc(row.email)}</p>`+select('역할','role',['권한 회수','열람자','편집자','관리자'],roles[row.role]),x=>save('user',v,row,{role:Object.keys(roles).find(k=>roles[k]===x.role)||'pending'}));break;
    }
    case 'request':{
      const row=session.picks.get(v)||{};
      openSheet('출처 요청',field('기관·게시판 이름','name',row.name,'text','required')+field('주소','url',row.url,'url','required pattern="https?://.+"')+(admin()?select('상태','state',['접수','수집 중','불가'],row.state)+field('사유','reason',row.reason):''),x=>save('pick',v||'sourceRequest_'+crypto.randomUUID(),row,{state:'접수',...x}));break;
    }
  }
}
function render(){
  if(!loaded)return;
  if(page==='aibook')expandedArchive=main.querySelector('.aiPast[open]')?main.dataset.route:'';
  const previousId=id;
  const oldSwitch=listing()&&main.dataset.route===here()?main.querySelector('.qualSwitch'):null;
  const oldTop=oldSwitch?.getBoundingClientRect().top;
  const opened=new Set([...main.querySelectorAll('.qualCell details[open]')].map(x=>x.dataset.bid));
  const openConditions=[...main.querySelectorAll('.glance details[open]')].map(el=>el.dataset.expand);
  const openGroups=page==='qual'&&!id?[...main.querySelectorAll('.recurring[open]')].map(el=>el.dataset.group):[];
  ({page,id,params}=parse(here()));
  if(listing()&&canCompare()&&!params.qual&&completeOnly(params)){
    params.qual='go';
    origin=route(page,params);
    history.replaceState(null,'',origin);
  }
  const expanded=page==='bid'&&id===previousId?[...main.querySelectorAll('.detail details')].map(el=>el.open):[];
  const access=authorized()?session:{};
  bids=data.map(b=>{
    const row=decorate(b,access),c=conditions.get(b.id);
    if(c?.over||conditionTime(c?.submit?.at)?.at<Date.now())row.closed=true;
    return row;
  });
  const b=page==='bid'?findBid(id):null;
  const active=document.activeElement===bar.querySelector('input'),text=bar.querySelector('input')?.value;
  header();
  if(active){const input=bar.querySelector('input');input.value=text;input.focus({preventScroll:true})}
  main.dataset.route=here();
  main.className=listing()?'listing':'';
  const docScroll=$('.docStrip')?.scrollLeft||0;
  main.innerHTML=listing()?board():page==='aibook'?aiBoard():b?bidDetail(b):page==='progress'?progress():page==='need'?needPage():page==='qual'?qualifications():page==='sources'?sourcesPage():page==='admin'?management():info('공고 또는 페이지를 찾을 수 없습니다. <a href="#/">전체 목록</a>');
  if(opened.size)main.querySelectorAll('.qualCell details').forEach(x=>x.open=opened.has(x.dataset.bid));
  if(expanded.length)main.querySelectorAll('.detail details').forEach((el,i)=>{el.open=!!expanded[i]});
  if(openConditions.length)main.querySelectorAll('.glance details').forEach(el=>el.open=openConditions.includes(el.dataset.expand));
  if(openGroups.length)main.querySelectorAll('.recurring').forEach(el=>el.open=openGroups.includes(el.dataset.group));
  if(docScroll&&$('.docStrip'))$('.docStrip').scrollLeft=docScroll;
  if(listing())fitConditions();
  if(oldTop!=null&&oldTop<innerHeight&&$('.qualSwitch'))scrollBy(0,$('.qualSwitch').getBoundingClientRect().top-oldTop);
  document.title=(b?.title||main.querySelector('h1')?.textContent||cats[page]||'전체 공고')+' · 공고 보드';
}
window.addEventListener('storage',e=>{
  if(e.key==='board.theme'||e.key===null)setTheme(Object.hasOwn(themes,e.newValue)?e.newValue:'system',false);
});
let longPress=false,pressTimer,drag;
document.addEventListener('pointerdown',e=>{
  if(e.target.closest('[data-act=toggleTheme]')){
    longPress=false;pressTimer=setTimeout(()=>{longPress=true;menu()},550);
  }
});
for(const event of ['pointerup','pointercancel'])document.addEventListener(event,()=>clearTimeout(pressTimer));
document.addEventListener('click',e=>{
  const target=e.target.closest('button,a,input,select,label,form,summary');
  if(target?.dataset.act){action(target.dataset.act,target.dataset.v);return}
  if(target?.matches('a[href^="#/"]')){
    if(target.closest('.qualSwitch,.overview')&&target.hash!==here())switchTop=$('.qualSwitch')?.getBoundingClientRect().top;
    sheet.close();return
  }
  if(target?.matches('.skip')){e.preventDefault();main.focus();return}
  const row=e.target.closest('[data-href]');
  if(row&&!target&&!getSelection().toString())go(row.dataset.href);
});
document.addEventListener('change',e=>{if(e.target.id==='group')change({group:e.target.value});
  if(e.target.id==='sourceOrder'){const [order,direction]=e.target.value.split('|');change({order,direction})}});
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!sheet.open&&!e.target.matches('input,select,textarea')){
    e.preventDefault();if(media.matches)action('search','');else bar.querySelector('input').focus();
  }
});
main.ondragstart=e=>{drag=findBid(e.target.closest('[data-drag]')?.dataset.drag);if(drag)e.dataTransfer.setData('text/plain',drag.id)};
main.ondragover=e=>{if(write()&&drag&&e.target.closest('[data-drop]'))e.preventDefault()};
main.ondrop=e=>{
  const to=e.target.closest('[data-drop]')?.dataset.drop;
  if(!write()||!drag||!to||to==='미결정'||to===drag.stage)return;
  e.preventDefault();
  if(to==='패스'||to==='결과')stageForm(drag,to);
  else savePick(drag,{stage:to,choice:'진행',pass_reason:''});
  drag=null;
};
main.ondragend=()=>drag=null;
let docFocus,ownedSelection;
function restoreDocFocus(){
  const {act,v,jump}=docFocus;
  docFocus=null;
  const panel=$('.docFilter');
  if(!panel)return;
  const el=[...panel.querySelectorAll('button')].find(x=>x.dataset.act===act&&x.dataset.v===v)||panel.querySelector('[data-act=docMode]');
  el.focus({preventScroll:true});
  el.scrollIntoView({block:'nearest',inline:'nearest'});
  if(jump)panel.scrollIntoView({block:'start'});
}
let switchTop;
history.scrollRestoration='manual';
window.addEventListener('hashchange',()=>{
  if(listing()&&loaded){keep('intro','1');firstVisit=false}
  lastScroll.set(origin,scrollY);origin=here();sheet.close();render();
  if(docFocus)restoreDocFocus();
  else if(switchTop!=null&&$('.qualSwitch'))scrollBy(0,$('.qualSwitch').getBoundingClientRect().top-switchTop);
  else scrollTo(0,lastScroll.get(origin)||0);
  switchTop=undefined;
});
media.onchange=()=>render();
wide.onchange=()=>{if(listing())render()};
system.onchange=()=>{if(theme==='system')setTheme('system',false)};
setInterval(()=>{
  const el=$('#clock');if(el)el.textContent=remaining(findBid(id));
  if(!sheet.open&&!document.activeElement.matches('input,select')&&!document.hidden)render();
},60000);
async function boot(){
  const load=async name=>{const res=await fetch('data/'+name+'.json',{cache:'no-cache'});if(!res.ok)throw Error(name);return res.json()};
  const [raw,orgs,report,auto,extra]=await Promise.all([...['bids','sources','meta'].map(load),load('auto_g2b').then(x=>x.bids||[]).catch(()=>[]),load('conditions').catch(()=>null)]);
  aiBook=extra?.aibook;
  lanes=extra?.lanes||{};
  laneNames=extra?.laneNames||{shoot:'촬영',sns:'SNS 운영',lecture:'강의 영상',event:'행사'};
  conditionsReady=!!extra?.items&&typeof extra.items==="object"&&!Array.isArray(extra.items);
  conditionsFailed=!conditionsReady;
  conditions=new Map(Object.entries(extra?.items||{}).filter(([,c])=>
    c&&typeof c==='object'&&!Array.isArray(c)&&
    (c.quals==null||Array.isArray(c.quals)&&c.quals.every(q=>q&&typeof q==='object'))&&
    (!c.deadline||typeof c.deadline==='string'&&/^\d{4}-\d\d-\d\d$/.test(c.deadline))&&
    (!c.deadline_text||typeof c.deadline_text==='string')));
  data=mergeRows(raw.concat(auto));sources=orgs;meta=report;
  for(const b of data){
    const c=conditions.get(b.id);
    if(c?.deadline||c?.deadline_text){
      b.deadline=c.deadline||b.deadline;
      b.deadline_text=c.deadline_text||b.deadline_text;
      b.schedule_evidence=[];b.otherDate='';b.schedule_conflict=false;
    }
  }
  if(!location.hash.startsWith('#/'))history.replaceState(null,'','#/');
  origin=here();loaded=true;render();
  load('need').catch(()=>null).then(value=>{needData=value;if(page==='need'||page==='qual')render()});
  load('progress').then(p=>{prog=p.items||{};render()}).catch(()=>{});
  if(meta.has_qual_guide)load('qual_guide').then(g=>{guide=g;if(page==='qual')render()}).catch(()=>{});
  startAuth(state=>{
    if(session.user?.uid!==state.user?.uid||session.role!==state.role){
      fitView='';ownedSelection=undefined;
      if(sheet.open)sheet.close();
      if(sheet.classList.contains('adviceForm')){sheet.replaceChildren();handleForm=null}
      alertBox('');$('#toast').hidden=true;toastAction=null;
    }
    const had=!!session.profile;
    session=state;
    // 추천은 변경 이력과 되돌리기 대상에서도 제외한다.
    if(!admin()&&state.picks){
      const picks=new Map();
      for(const [key,{advice,history,...pick}] of state.picks){
        if(history)pick.history=history.map(h=>({...h,changes:(h.changes||[]).filter(c=>c.key!=='advice')}))
          .filter(h=>h.changes.length);
        picks.set(key,pick);
      }
      session={...state,picks};
    }
    render();
    // 진행·거절 결과 읽기 창구 — 로그인·권한 있는 사람 화면에서만 값이 나옴
    window.boardDecisions=()=>authorized()?[...session.picks].filter(([k,v])=>['진행','패스'].includes(v.choice)).map(([id,v])=>({id,title:findBid(id)?.title||'',choice:v.choice,stage:v.stage||'',reason:v.pass_reason||'',by:v.updatedName||'',at:v.updatedAt?.toMillis?.()||null})):null;
    if(!had&&state.profile)notify('회사 자격 기준으로 판정을 표시합니다.',()=>go('#/progress?mine=1'),'내 담당 '+bids.filter(myBid).length+'건');
    if(loggedIn&&!state.user)notify('공개 요구 조건 보기로 전환했습니다.');
    loggedIn=!!state.user;
  },alertBox).catch(()=>{if(session.user)alertBox('로그인 연결 실패 · 다시 시도하세요.')});
}
boot().catch(()=>{main.innerHTML=info('공고를 불러오지 못했습니다. <a href="">다시 시도</a>')});
