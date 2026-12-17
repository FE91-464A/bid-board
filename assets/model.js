// All times are KST. Keep the submission cutoff separate from prerequisite events.
export const day = t => new Date(+t + 32400000).toISOString().slice(0,10);
export const today = () => day(Date.now());
export const days = d => Math.round((Date.parse(d)-Date.parse(today()))/86400000);
export const unique = xs => [...new Set(xs.filter(Boolean))];
export const cats = {photo:'사진',video:'영상',event:'행사'};
export const regions = '서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주'.split(' ');
const aliases = {충북:'충청북',충남:'충청남',전북:'전라북|전북특별',전남:'전라남',경북:'경상북',경남:'경상남'};
export function locate(text=''){
  return regions.filter(k=>new RegExp(k+'|'+(aliases[k]||k)).test(text));
}
export const normalize = t => String(t||'').replace(/주식회사|재단법인|사단법인|㈜|\([재주사]\)|[\s·,().-]/g,'').replace(/청$/,'').toLowerCase();
export const stages = ['검토중','진행결정','서류준비','견적','제출대기','제출완료','결과','패스'];
export const labels = {'업종_3244':'영상물제작업 3244','업종_3230':'독립제작사 3230','업종_9901_9999':'행사대행 9901·9999','업종_기타':'기타 업종','중소기업_확인서':'중소기업확인서','현장설명회_필참':'현장설명회 필참'};
export const label = k=>Object.hasOwn(labels,k)?labels[k]:String(k).replaceAll('_',' ');
const legacy=[[/직접생산/,'직접생산확인'],[/3244/,'업종_3244'],[/3230/,'업종_3230'],[/9901|9999/,'업종_9901_9999'],[/법인한정/,'법인_한정'],[/지역제한/,'지역_제한'],[/중소기업/,'중소기업_확인서'],[/유사실적/,'유사실적'],[/신용평가/,'신용평가등급']];
export function profileKey(row){
  return row.key || legacy.find(([pattern])=>pattern.test(normalize(row.name)))?.[1] || row.name;
}
export function status(row){
  return row?.expiry && row.expiry<today()?'만료':row?.status||'확인 필요';
}
export function judge(req,profile,override){
  const checks=req.map(r=>{
    const row=profile.rows?.find(x=>profileKey(x)===r.key);
    let current=status(row);
    if(r.key==='지역_제한' && profile.region && locate(r.detail).length){
      const inRegion=locate(r.detail).includes(profile.region);
      if(!inRegion)current='없음';
      else if(!row||row.status==='확인 필요'){
        current=/전일|전부터|유지|계약|[0-9]+일|[가-힣]+군(?:\s|$)|[가-힣]+구(?:\s|$)/.test(r.detail)?'확인 필요':'보유';
      }
    }
    return {...r,current,score:current==='보유'?0:['없음','만료'].includes(current)?2:1};
  });
  // Only group explicitly interchangeable registrations. Never waive a mandatory co-registration.
  const options=checks.filter(c=>c.key.startsWith('업종')&&!/필수|모두 등록/.test(c.detail)
    && /또는|혹은|중\s*(?:하나|1|어느)|택\s*1|중\s*한/.test(c.detail));
  for(const c of options){
    const group=options.filter(x=>x.detail===c.detail||x.quote===c.quote);
    if(unique(group.map(x=>x.key)).length<2)continue;
    const best=Math.min(...group.map(x=>x.score));
    for(const x of group){
      x.alternatives=unique(group.map(z=>z.key));
      if(x.score>best){x.score=best;x.current=best===0?'대체 충족':'대체 확인 필요'}
    }
  }
  const failed=unique(checks.filter(c=>c.score===2).map(c=>c.key));
  const unsure=unique(checks.filter(c=>c.score===1).map(c=>c.key));
  const pending=unique([...failed,...unsure]);
  const gapCount=unique(checks.filter(x=>x.score).map(x=>x.alternatives?.join('|')||x.key)).length;
  const automatic=failed.length?'불가':unsure.length||!req.length?'확인 필요':'진행 가능';
  return {checks,failed,unsure,pending,gapCount,automatic,result:override?.value||automatic};
}
export function price(value=''){
  if(/미확인|미공개|현금 보수 없음/.test(value))return null;
  const s=value.replace(/,/g,'').split('=')[0];
  const found=s.match(/(\d+(?:\.\d+)?)(?:\s*[~〜]\s*\d+(?:\.\d+)?)?\s*(억|만|원)/);
  if(!found)return null;
  const rest=found[2]==='억'?s.slice(found.index+found[0].length).match(/^\s*(\d+)\s*만/):null;
  return Math.round(Number(found[1])*({억:1e8,만:1e4,원:1}[found[2]])+Number(rest?.[1]||0)*1e4);
}
export function money(n){
  if(n==null)return '금액 확인';
  if(n>=1e7)n=Math.round(n/1e4)*1e4;
  const a=Math.floor(n/1e8),m=(n%1e8)/1e4;
  return [a?a+'억':'',m>=1?m.toLocaleString('ko-KR',{maximumFractionDigits:2})+'만':m||!a?(n%1e8).toLocaleString()+'원':''].filter(Boolean).join(' ');
}
const pad=n=>String(n).padStart(2,'0');
export function schedule(b,now=Date.now()){
  const text=b.deadline_text||'',base=b.deadline||b.day||today();
  const input=text.replace(/오늘(?!\s*\d+\/)/g,b.day||'오늘');
  const re=/(?:(20\d\d)\s*[-.년]\s*)?(\d{1,2})\s*[-./월]\s*(\d{1,2})[.일]?\s*(?:\([월화수목금토일]\))?\s*(?:(\d{1,2})(?::(\d\d)|시)(?:\s*[~–-]\s*(\d{1,2}):(\d\d))?)?/g;
  const events=[];
  let end=0;
  for(const m of input.matchAll(re)){
    const [,y,mo,d,h,mi,to,tm]=m;
    if(+mo<1||+mo>12||+d<1||+d>31||input[m.index-1]===':')continue;
    const year=+base.slice(0,4),delta=+mo-Number(base.slice(5,7));
    const date=[y||(year+(delta>6?-1:delta< -6?1:0)),pad(mo),pad(d)].join('-');
    const prefix=input.slice(end,m.index).split(/[·/(]/).pop().trim();
    const clock=h?pad(to||h)+':'+(tm||mi||'00'):'';
    const start=/^\s*~/.test(input.slice(m.index+m[0].length));
    const kind=start?'접수 시작':/개찰|평가|촬영|활동|선정|PT/.exec(prefix)?.[0]||(/등록/.test(prefix)?'등록':/설명회/.test(prefix)?'설명회':/실적/.test(prefix)?'실적 증명':/가격/.test(prefix)?'가격입찰':/제안/.test(prefix)?'제안서':'제출');
    const at=Date.parse(date+'T'+(clock||'23:59')+':00+09:00');
    if(Number.isFinite(at))events.push({kind,date,clock,at});
    end=m.index+m[0].length;
  }
  // Optional submissions and reference dates do not move the safety deadline.
  const evidence=[];
  for(const item of b.schedule_evidence||[]){
    if(/선택|참고|해당|공동수급|평가|개찰|납부대상|산정근거|적격조합/.test(item.what))continue;
    if(!/등록|제출|설명회|서류|제안서|참가신청|도착|필참|전자입찰서/.test(item.what))continue;
    const stamp=item.when.match(/^(\d{1,2})\/(\d{1,2})\s*(?:(\d{1,2}):(\d\d)|시각 미기재)/);
    if(!stamp)continue;
    const [,mo,d,h,min]=stamp,year=+base.slice(0,4),delta=+mo-Number(base.slice(5,7));
    const date=[year+(delta>6?-1:delta< -6?1:0),pad(mo),pad(d)].join('-');
    const clock=h?pad(h)+':'+min:'';
    const at=Date.parse(date+'T'+(clock||'23:59')+':00+09:00');
    if(!Number.isFinite(at))continue;
    const slot=[...events,...evidence].find(x=>x.date===date&&(x.clock===clock||(!clock&&x.kind==='등록'&&/등록/.test(item.what))));
    if(slot){
      slot.tasks=unique([...(slot.tasks||[slot.kind]),item.what]);
    }else evidence.push({kind:item.what,date,clock,at});
  }
  if(b.otherDate&&/^\d{4}-\d{2}-\d{2}$/.test(b.otherDate))evidence.push({kind:'다른 출처',date:b.otherDate,clock:'',at:Date.parse(b.otherDate+'T23:59:00+09:00')});
  events.sort((a,b)=>a.at-b.at);
  const mandatory=events.filter(e=>['제출','등록','실적 증명','설명회','가격입찰','제안서'].includes(e.kind));
  const conflict=!!(b.schedule_conflict||b.otherDate||/충돌|날짜 상이|기한 상이/.test(text));
  const submissions=mandatory.filter(e=>e.date===b.deadline&&['제출','가격입찰','제안서'].includes(e.kind));
  const due=submissions.find(e=>e.clock)||submissions[0]||
    (b.deadline?{date:b.deadline,kind:'제출',clock:'',at:Date.parse(b.deadline+'T23:59:59+09:00')}:null);
  const complete=e=>e.clock||![...mandatory,...evidence].some(other=>other.date===e.date&&other.clock);
  const deadlines=[...mandatory.filter(complete),...evidence,due].filter(Boolean).sort((a,b)=>a.at-b.at);
  const next=deadlines.find(e=>e.at>=now);
  const safe=next||deadlines.at(-1);
  const missed=next?deadlines.findLast(e=>e.at<now):null;
  for(const event of events){
    if(event.kind==='등록'&&event.tasks?.length)event.kind=event.tasks.find(t=>t!=='등록'&&/등록/.test(t))||event.kind;
    if(event.kind==='제출'&&event.tasks?.length)event.kind=event.tasks.find(t=>t!=='제출'&&/서류|제출|제안서|입찰서/.test(t))||event.kind;
  }
  events.push(...evidence);events.sort((a,b)=>a.at-b.at);
  return {events,conflict,safe,due,missed,closed:!!safe&&!next};
}
export function submission(text=''){
  const no=[],yes=[];
  const methods=/택배|우편|이메일|전자(?:입찰)?|방문|직접 제출|직찰|온라인|팩스|등기|나라장터 가격입찰/g;
  const allowed=text.replace(/(?:(?:택배|우편|이메일|방문|전자|온라인|팩스|등기)(?:접수|제출)?[\s·,\/및]*)+(?:불가|금지|제외|안됨)/g,s=>{no.push(...s.match(methods)||[]);return ''});
  yes.push(...allowed.match(methods)||[]);
  const place=text.split(/\s+·\s+|[()]/).find(x=>/사무국|소회의실|운동장|센터\s*\d+층|\d+층|\d+호(?:실)?$|(?:로|길)\s*\d+/.test(x))||'';
  return {yes:unique(yes).filter(m=>!no.includes(m)),no:unique(no),place,
    hours:text.match(/\d{1,2}:\d\d\s*~\s*\d{1,2}:\d\d/g)?.join(' · ')||'',
    except:text.match(/[\d:~\s]+시?\s*제외/)?.[0].trim()||'',
    arrival:text.match(/[^·/()]{0,20}(?:도착|소인)[^·/()]{0,15}/)?.[0]||''};
}
export function documents(b,profile){
  const names=[];let depth=0,buf='';
  for(const ch of b.docs||''){
    if(ch==='(')depth++;
    if(ch===')')depth=Math.max(0,depth-1);
    if(!depth&&/[,·+\n;]/.test(ch)&&!/(중|소|국세|청렴|개인정보|정량|수집|이용|기술|제안서 원본 \d+부)$/.test(buf.trim())){
      names.push(buf.trim());buf='';
    }else buf+=ch;
  }
  names.push(buf.trim());
  // A slash can join the last document of one section to the first of the next.
  // Keep the original checklist key on the leading document for existing picks.
  let section='';
  return unique(names).filter(n=>!/^공고문 확인 필요$/.test(n)).flatMap(original=>
    original.split(/\s*\/\s*(?=\[(?:등록|정량|정성|가격)\])/).map((part,i)=>{
      const heading=part.match(/^\[(등록|정량|정성|가격)\]\s*/);
      if(heading)section=heading[1];
      return {name:part.slice(heading?.[0].length||0),section,source:i?part:original};
    })
  ).filter(f=>f.name).map(({name,section,source})=>{
    const auto=profile?.rows?.some(r=>status(r)==='보유'&&['사업자등록증','중소기업_확인서','직접생산확인','법인등기부등본','인감증명서','신용평가등급'].includes(profileKey(r))&&normalize(name).includes(normalize(label(profileKey(r))))&&!/신청서|서약|제안서|일반현황/.test(name));
    const key='doc_'+encodeURIComponent(source).replaceAll('.','%2E').slice(0,1200);
    return {name,section,key,auto,state:auto?'준비됨':b.pick[key]||'미착수',owner:b.pick['who_'+key]||''};
  });
}
export function mergeRows(raw){
  const numbers=new Map(),list=[],titles=new Map(),roots=new Map();
  for(const item of raw){
    const b={...item,refs:[{source:item.source,link:item.link}],req:item.req||[]};
    const no=b.bid_no?.trim(),key=normalize(b.title).replace(/정정공고|재공고|변경공고/g,'');
    if(no&&numbers.has(no)){
      const main=numbers.get(no);
      main.refs.push(...b.refs);
      if(!main.req.length)main.req=b.req;
      if(b.deadline!==main.deadline)main.otherDate=b.deadline;
      continue;
    }
    if(no){
      numbers.set(no,b);
      const root=no.replace(/-\d{3}$/,'');
      const other=roots.get(root);
      if(other){
        const similar=normalize(other.org)===normalize(b.org)&&key.slice(0,12)===other.titleKey.slice(0,12);
        b.related=other.id;other.related=b.id;
        b.notice_change=other.notice_change=similar?'정정 연결':'정정 가능';
      }
      roots.set(root,b);
    }
    b.titleKey=key;
    if(titles.has(key)&&!b.related)b.duplicate=titles.get(key).duplicate=true;
    titles.set(key,b);
    list.push(b);
  }
  return list;
}
export function decorate(item,session){
  const b={...item},pick=session.picks?.get(b.id)||{};
  b.pick=pick;
  b.stage=pick.choice==='패스'?'패스':pick.stage||(pick.choice==='진행'?'진행결정':'미결정');
  b.tags=Object.values(cats).filter(c=>b.cat.includes(c)||({사진:/사진|포토|스틸컷/,영상:/영상|유튜브|동영상|비디오/,행사:/행사기획|행사 운영|행사대행|행사 대행|축제 기획/})[c].test(b.title+' '+b.work));
  const requiredRegion=b.req.filter(r=>r.key==='지역_제한').map(r=>r.detail).join(' ');
  b.zones=locate(requiredRegion).length?locate(requiredRegion):/전국|지역제한 없음/.test(b.region)?['전국']:locate(b.region);
  b.cost=price(b.amount);b.rate=price(b.unit);
  Object.assign(b,schedule(b));
  b.check=session.profile?judge(b.req,session.profile,pick.override):null;
  b.files=documents(b,session.profile);
  b.left=b.files.filter(x=>['미착수','준비중'].includes(x.state));
  b.change=b.changes?.at(-1)?.at||b.changed_at||b.notice_change;
  return b;
}

// 공고별 필요 서류 태그: 서류 칩으로 거르기용
export const DOCTAGS=[
  ['직생','직접생산확인'],['중기','중소기업확인서'],['업종3244','영상물제작업 3244'],['업종3230','독립제작사 3230'],['업종9901','행사대행 9901·9999'],['업종기타','기타 업종 등록'],
  ['신용','신용평가등급'],['실적','유사실적'],['인력','인력 요건'],['장비','장비 요건'],
  ['보증','입찰보증보험'],['완납','국세·지방세 완납증명'],['이비즈','이비즈포유 등록'],['인증서','범용인증서'],['포트폴리오','포트폴리오'],['나라장터','나라장터 등록'],['기타','기타 서류·조건']];
const KEYTAG={직접생산확인:'직생',중소기업_확인서:'중기',업종_3244:'업종3244',업종_3230:'업종3230',업종_9901_9999:'업종9901',업종_기타:'업종기타',신용평가등급:'신용',유사실적:'실적',인력_요건:'인력',장비_요건:'장비'};
const TEXTTAG=[['보증',/보증보험|보증금|이행보증|지급확약/],['완납',/완납|체납|납세증명/],['이비즈',/이비즈포유|ebiz4u/i],['인증서',/범용인증서|공동인증서|전자인증서/],['포트폴리오',/포트폴리오/],['나라장터',/나라장터|G2B|국가종합전자조달|조달청\s*(입찰)?참가\s*등록|조달청 입찰참가/i]];
// 누구나 해당하는 참가자격 문구 — 서류가 아니므로 태그 안 붙임
const BOILER=/부정당|시행령\s*제1[23]조|시행규칙\s*제14조|부도|파산|행정처분|폐업|정리\s*절차|금융\s*(불량|신용)|중대한 위해|휴업|개인\(내국인\)|참가자격을 갖춘|자격 요건을 갖춘|자격요건을 갖춘|조세포탈|판로지원|특별법인|비영리법인|간주|이해충돌|교직원|퇴직자|배제사유|하도급|분담|제한 대상|제한기간|미해당|해당하지 않|적격조합|공동계약 실적은|공동수급|공동이행|대기업|중견기업|양도|제27조|유자격자|결격사유|등록취소|협동조합|현장설명회|소기업/;
export function needDocs(b){
  const tags=new Set();
  for(const r of b.req||[]){
    if(KEYTAG[r.key]){tags.add(KEYTAG[r.key]);continue}
    if(['지역_제한','법인_한정','공동수급_불허','현장설명회_필참'].includes(r.key))continue;
    const t=`${r.detail||''} ${r.quote||''}`;let hit=false;
    for(const [tag,re] of TEXTTAG)if(re.test(t)){tags.add(tag);hit=true}
    if(!hit&&!BOILER.test(t))tags.add('기타');
  }
  for(const [tag,re] of TEXTTAG)if(re.test(b.docs||''))tags.add(tag);
  return [...tags];
}
