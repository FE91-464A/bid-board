async function startAuth() {
  window.boardAuthState?.('anon',{role:null});
  const config = await import('./firebase-config.js').catch(() => null);
  const options = config?.firebaseConfig ?? config?.default;
  if (!options?.apiKey || !options.authDomain || !options.projectId) return;

  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{initializeApp}, {getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged},
    {getFirestore, doc, collection, onSnapshot, updateDoc, setDoc, serverTimestamp,
      runTransaction, getCountFromServer, query, limit}] = await Promise.all(
    ['app','auth','firestore'].map(name => import(base+'firebase-'+name+'.js'))
  );
  const app = initializeApp(options);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const users = collection(db,'users');
  const qualifications = doc(db,'private','qualifications');
  const roles = ['pending','viewer','editor','admin'];
  const statuses = ['보유','부분','없음','확인 필요'];
  const colors = ['s5','s2','s4','s0'];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const account = document.createElement('div');
  account.id = 'account';
  document.querySelector('#login').replaceWith(account);
  const panel = document.createElement('section');
  panel.id = 'admin';
  panel.hidden = true;
  document.querySelector('main').append(panel);
  const notice = document.createElement('p');
  notice.setAttribute('role','alert');
  document.querySelector('main').prepend(notice);
  function report(message) {
    notice.textContent = message;
    notice.hidden = !message;
  }
  report('');

  function menu(user,role) {
    if (!user) {
      account.innerHTML = '<button>Google 로그인</button>';
      account.querySelector('button').onclick = async () => {
        report('');
        try { await signInWithPopup(auth,new GoogleAuthProvider()); }
        catch (error) {
          if (error.code !== 'auth/popup-closed-by-user') report('Google 로그인 실패 · 팝업과 로그인 설정을 확인하세요.');
        }
      };
      return;
    }
    account.innerHTML = `${role==='pending'?'<span class="chip s2">관리자 승인 대기</span>':''}
      <details><summary>${escape(user.displayName || user.email)} · ${role}</summary>
      <div class="account-menu">${role==='admin'?'<a href="#/관리">사용자 관리</a>':''}<button>로그아웃</button></div></details>`;
    account.querySelector('button').onclick = () => signOut(auth).catch(()=>report('로그아웃 실패 · 다시 시도하세요.'));
  }

  function select(label,values,value,index,style='') {
    return `<select data-index="${index}" aria-label="${escape(label)}" class="${style}">${values.map(v=>
      `<option ${v===value?'selected':''}>${v}</option>`).join('')}</select>`;
  }
  function table(title,columns,rows,summary='') {
    panel.innerHTML = `<div class="heading"><h1>${title}</h1>${summary}</div>
      <div class="panel listing"><table><thead><tr>${columns.map(c=>`<th>${c}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row=>`<tr>${row.map((cell,i)=>`<td data-label="${columns[i]}">${cell}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>${rows.length?'':'<p>등록된 자료가 없습니다.</p>'}</div>`;
  }
  function renderUsers(snapshot) {
    const docs = snapshot.docs;
    table('사용자 관리',['이메일','이름','역할','가입일'],docs.map((item,i)=>{
      const {email,name,role,createdAt} = item.data();
      return [escape(email),escape(name),select(email+' 역할',roles,role,i),
        createdAt?.toDate?.().toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}) || '—'];
    }),docs.length+'명');
    return (i,value)=>updateDoc(docs[i].ref,{role:value});
  }
  const baseQualifications = [['제안서·발표(PT)',29],['직접생산확인',25],['유사 실적 증명',18],['행사대행 9901·기타자유업 9999',17],
    ['법인 한정',12],['영상물제작업 3244',11],['중소기업확인서',9],['사업자등록증',7],['지역 제한',6],['신용평가등급',5],
    ['포트폴리오 제출',4],['나라장터 물품 품명',3]];
  const qualificationRules = [
    [/직접생산/, /직접생산[^/]{0,12}(필수|요구|소지)|직접생산확인증명서/, /직접생산[^/]{0,6}(요구\s*없음|해당\s*없음)/],
    [/영상물제작업|비디오물제작업|3244/, /3244/],
    [/행사대행|기타자유업|9901|9999/, /9901|9999/],
    [/법인한정/, /법인\s*(한정|만)|법인으로서/],
    [/신용평가/, /신용평가/],
    [/유사실적|실적증명/, /실적[^/]{0,10}(필수|이상|요건(?!\s*없음))/],
    [/중소기업|소상공인/, /중·?소기업|소상공인\s*확인서/],
    [/제안서|발표|PT/, /제안서|PT|발표/],
    [/포트폴리오/, /포트폴리오/],
    [/지역제한/, /지역\s*제한|소재/],
    [/물품품명|세부품명|품명번호/, /세부품명|품명번호/],
    [/사업자등록증/, /사업자등록증/]
  ];
  function matchQualifications(rows,open) {
    // Remove placeholders without discarding other evidence in the same bid.
    const texts = open.map(b=>[b.conds,b.docs].join(' / ')
      .replace(/(?:법인\s*한정|지역\s*제한)\s*[:：]?\s*(?:공고문\s*확인\s*필요|공고서\s*참조|해당\s*없음|(?:문구\s*)?없음|아니오)/g,'')
      .replace(/법인등기(?:부등본)?\s*\(법인만\)/g,''));
    return rows.map(row=>{
      const rule = qualificationRules.find(([label])=>label.test(row.name.replace(/\s/g,'')));
      const matches = rule && open.filter((b,i)=>rule[1].test(texts[i]) && !rule[2]?.test(texts[i]));
      return {...row,matches};
    });
  }
  function qualificationOverview(rows,open) {
    if (rows.every(r=>r.status==='확인 필요')) return '<div class="qual-hint s0">상태를 먼저 골라 주세요</div>';
    const ranked = rows.filter(r=>['없음','부분'].includes(r.status) && r.matches?.length)
      .sort((a,b)=>b.matches.length-a.matches.length);
    const cards = ['사진','영상','행사'].map(cat=>{
      const total = open.filter(b=>b.cat===cat).length;
      const blocked = new Set();
      const causes = ranked.filter(r=>r.status==='없음').map(r=>{
        const bids = r.matches.filter(b=>b.cat===cat);
        bids.forEach(b=>blocked.add(b));
        return {name:r.name,count:bids.length};
      }).filter(r=>r.count).sort((a,b)=>b.count-a.count).slice(0,2);
      const free = total-blocked.size;
      const ratio = total?free/total:0;
      const [color,label] = !total?['s0','열린 공고 없음']:ratio>=0.7?['s5','지원 가능 높음']:
        ratio>=0.3?['s2','부분 가능']:['s4','대부분 막힘'];
      const reason = causes.map(r=>escape(r.name)+' '+r.count+'건').join(' · ') || '막는 조건 없음';
      return `<section class="${color}"><h2>${cat} 공고</h2><strong>${label}</strong>
        ${total?`<div>${total}건 중 ${free}건 (${Number((ratio*100).toFixed(1))}%) · ${reason}</div>`:''}</section>`;
    }).join('');
    const top = ranked[0];
    return `<div class="qual-cards">${cards}</div>` + (top?
      `<div class="qual-next">다음에 갖추면 가장 많이 풀리는 것: <b>${escape(top.name)} (${top.matches.length}건)</b></div>`:'');
  }
  function qualificationDemand({matches,status}) {
    if (!matches) return '—';
    const missing = status==='없음';
    const count = (missing?'막힌 공고 ':'')+matches.length+'건';
    const style = missing?'qual-blocked':'';
    if (!matches.length) return `<span class="${style}">${count}</span>`;
    return `<details class="qual-links ${style}"><summary>${count}</summary>
      <ul>${matches.map(b=>`<li><a href="${escape(b.href)}">${escape(b.title)}</a></li>`).join('')}</ul></details>`;
  }
  function renderQualifications(snapshot) {
    const rows = snapshot.data()?.rows || [];
    if (!rows.length) {
      panel.innerHTML = `<div class="heading"><h1>내 자격·서류 현황</h1></div><div class="panel listing">
        <p>아직 목록이 없습니다. 공고 57건에서 자주 나온 조건 ${baseQualifications.length}개로 시작합니다. 상태는 모두 '확인 필요'로 들어가니 하나씩 고르세요.</p>
        <button type="button" class="btn" id="seedQualifications">기본 목록 만들기</button></div>`;
      panel.querySelector('#seedQualifications').onclick = async ({target})=>{
        target.disabled = true;
        try { await setDoc(qualifications,{rows:baseQualifications.map(([name,freq])=>({name,freq,status:'확인 필요',memo:'',next:''})),updatedAt:serverTimestamp()}); }
        catch { target.disabled = false; report('만들기 실패 · 관리자 로그인을 확인하세요.'); }
      };
      return ()=>{};
    }
    const max = Math.max(1,...rows.map(r=>Number(r.freq)||0));
    const open = window.boardOpenBids();
    const compared = matchQualifications(rows,open);
    const summary = `<span class="chip s4">관리자만 보임</span>열린 공고 ${open.length}건 기준`;
    table('내 자격·서류 현황',['공고가 요구한 조건','요구 빈도','열린 공고 중 요구','내 상태','근거·메모','다음 할 일'],compared.map((r,i)=>{
      const freq = Math.max(0,Number(r.freq)||0);
      return [`<b>${escape(r.name)}</b>`,`<div class="frequency"><progress max="${max}" value="${freq}"></progress>${freq}건</div>`,
        qualificationDemand(r),select(r.name+' 상태',statuses,r.status,i,'chip '+colors[statuses.indexOf(r.status)]),
        `<input data-index="${i}" data-field="memo" aria-label="${escape(r.name)} 메모" value="${escape(r.memo)}" placeholder="메모">`,
        `<input data-index="${i}" data-field="next" aria-label="${escape(r.name)} 다음 할 일" value="${escape(r.next)}" placeholder="다음 할 일">`];
    }),summary);
    const listing = panel.querySelector('.listing');
    listing.classList.add('qual-table');
    listing.insertAdjacentHTML('beforebegin',qualificationOverview(compared,open));
    listing.insertAdjacentHTML('afterend','<small>요구 빈도는 수집 당시 집계입니다. 열린 공고는 조건과 서류 문구로 대조하며, 분야별 비율은 ‘없음’에 걸리지 않는 공고 기준입니다. 한 공고에 여러 조건이 겹칠 수 있습니다. 서류 원본은 사이트에 올리지 않습니다.</small>');
    return (i,value,field='status')=>runTransaction(db,async tx=>{
      const latest = (await tx.get(qualifications)).data().rows;
      if (latest[i]?.name !== rows[i].name) throw new Error('자격 목록 변경');
      if (!['status','memo','next'].includes(field)) throw new Error('필드');
      latest[i] = {...latest[i],[field]:String(value).slice(0,200)};
      tx.update(qualifications,{rows:latest,updatedAt:serverTimestamp()});
    });
  }

  let session = 0;
  let stopProfile, stopPicks, stopAdmin;
  function adminPage(page) {
    stopAdmin?.();
    panel.replaceChildren();
    panel.onchange = null;
    if (!page) return;
    panel.textContent = '자료 불러오는 중…';
    const people = page==='관리';
    stopAdmin = onSnapshot(people?users:qualifications,snapshot=>{
      const change = people?renderUsers(snapshot):renderQualifications(snapshot);
      panel.onchange = async ({target})=>{
        const index = Number(target.dataset.index);
        target.disabled = true;
        report('');
        try { await change(index,target.value,target.dataset.field); }
        catch {
          target.value = target.options ? ([...target.options].find(o=>o.defaultSelected)?.value || '') : target.defaultValue;
          report('변경 실패 · 권한과 연결을 확인하세요.');
        } finally { target.disabled = false; }
      };
    },()=>{ panel.textContent = '관리 자료를 불러오지 못했습니다.'; });
  }
  function reset() {
    stopPicks?.();
    adminPage(null);
    window.boardSetPicks(null);
  }
  onAuthStateChanged(auth,async user=>{
    const token = ++session;
    stopProfile?.();
    reset();
    report('');
    menu(user,'권한 확인 중');
    window.boardAuthState?.(user?'loading':'anon',{role:null});
    if (!user) return;
    const ref = doc(users,user.uid);
    try {
      await runTransaction(db,async tx=>{
        if (!(await tx.get(ref)).exists()) tx.set(ref,{
          email:user.email,name:user.displayName || '',role:'pending',createdAt:serverTimestamp()
        });
      });
      if (token!==session) return;
      let revision = 0;
      stopProfile = onSnapshot(ref,async snapshot=>{
        const current = ++revision;
        window.boardAuthState?.('loading',{role:null});
        reset();
        let role = snapshot.data()?.role;
        // Check the email exception through the rules without exposing the address
        // or downloading other profiles. Recheck whenever the stored role changes.
        if (role!=='admin' && user.emailVerified) {
          try {
            await getCountFromServer(query(users,limit(1)));
            role = 'admin';
          } catch (error) {
            if (error.code!=='permission-denied' && token===session && current===revision)
              report('관리자 권한을 확인하지 못했습니다.');
          }
          if (token!==session || current!==revision) return;
        }
        menu(user,roles.includes(role)?role:'pending');
        window.boardAuthState?.(['viewer','editor','admin'].includes(role)?'loading':'pending',{role:roles.includes(role)?role:'pending'});
        if (!['viewer','editor','admin'].includes(role)) return;
        const write = role==='viewer'?null:async (id,patch)=>{
          report('');
          try {
            await setDoc(doc(db,'picks',id),{...patch,updatedBy:user.uid,updatedAt:serverTimestamp()},{merge:true});
          } catch { report('공고 저장 실패 · 권한과 연결을 확인하세요.'); }
        };
        const route = role==='admin'?adminPage:null;
        window.boardSetPicks([],null,route);
        let first = true;
        stopPicks = onSnapshot(collection(db,'picks'),snapshot=>{
          const items = snapshot.docs.map(item=>({...item.data(),id:item.id}));
          window.boardSetPicks(items,write,route);
          if (first) window.boardAuthState?.('ready',{role});
          first = false;
        },()=>{
          window.boardAuthState?.('loading',{role});
          window.boardSetPicks([],null,route);
          report('진행 자료를 불러오지 못했습니다. 권한과 연결을 확인하세요.');
        });
      },()=>{ revision++; window.boardAuthState?.('loading',{role:null}); reset(); menu(user,'권한 확인 실패'); report('권한을 확인하지 못했습니다.'); });
    } catch {
      if (token===session) { menu(user,'권한 확인 실패'); report('사용자 등록 또는 권한 확인 실패 · 다시 로그인하세요.'); }
    }
  });
}
startAuth().catch(()=>console.error('Firebase 초기화 실패'));
