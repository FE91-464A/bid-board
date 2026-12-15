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
  document.querySelector('header button').replaceWith(account);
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
      account.innerHTML = '<button>Google로 로그인</button>';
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
      <button>로그아웃</button></details>`;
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
    const summary = statuses.map((s,i)=>`<span class="chip ${colors[i]}">${s} ${rows.filter(r=>r.status===s).length}</span>`).join('');
    table('내 자격·서류 현황',['조건','빈도','상태','메모','다음 할 일'],rows.map((r,i)=>{
      const freq = Math.max(0,Number(r.freq)||0);
      return [`<b>${escape(r.name)}</b>`,`<div class="frequency"><progress max="${max}" value="${freq}"></progress>${freq}건</div>`,
        select(r.name+' 상태',statuses,r.status,i,'chip '+colors[statuses.indexOf(r.status)]),
        `<input data-index="${i}" data-field="memo" aria-label="${escape(r.name)} 메모" value="${escape(r.memo)}" placeholder="메모">`,
        `<input data-index="${i}" data-field="next" aria-label="${escape(r.name)} 다음 할 일" value="${escape(r.next)}" placeholder="다음 할 일">`];
    }),summary);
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
