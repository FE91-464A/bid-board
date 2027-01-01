import {profileKey} from './model.js';
export async function startAuth(publish,report) {
  const config = await import('./firebase-config.js').catch(() => null);
  const options = config?.firebaseConfig ?? config?.default;
  if (!options?.apiKey || !options.authDomain || !options.projectId) return;

  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{initializeApp}, {getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged},
    {getFirestore, doc, collection, onSnapshot, getDoc, serverTimestamp,
      runTransaction, getCountFromServer, query, limit}] = await Promise.all(
    ['app','auth','firestore'].map(name => import(base+'firebase-'+name+'.js'))
  );
  const app = initializeApp(options);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const users = collection(db,'users');
  const qualifications = doc(db,'private','qualifications');
  const roles = ['pending','viewer','editor','admin'];
  const shared=doc(db,'private','companyProfile');
  const invites=collection(db,'invites');
  const signIn=async()=>{
    try {await signInWithPopup(auth,new GoogleAuthProvider());}
    catch(e){if(e.code!=='auth/popup-closed-by-user')report('Google 로그인 실패 · 팝업 및 로그인 설정을 확인하세요.');}
  };
  const logout=()=>signOut(auth).catch(()=>report('로그아웃 실패'));
  let generation=0,stopUser,streams=[],state;
  const stop=()=>{streams.forEach(off=>off());streams=[];};
  const send=patch=>{state={...state,...patch};publish(state);};
  const blank=()=>({signIn,logout,role:null,ready:false,inviteReady:false,profileMissing:false,lastSeen:null,picks:new Map(),people:[],invites:[],profile:null});
  // Firestore가 돌려주는 객체는 키 순서가 달라진다. 순서는 빼고 값만 비교한다.
  const stable=v=>JSON.stringify(v??null,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:1)):x);
  const same=(a,b)=>stable(a)===stable(b);
  const safeProfile=data=>({
    region:data.region||'',
    rows:(data.rows||[]).map(r=>({key:r.key||'',name:r.name||'',status:r.status||'확인 필요',expiry:r.expiry||''}))
  });
  // The expected snapshot is captured when the control opens, never on retry.
  async function commit(kind,id,expected,patch,reason=''){
    const {user,role}=state;
    if(!user||!['admin','editor','viewer'].includes(role)&&kind!=='seen')throw Error('권한 확인 필요');
    if(kind==='pick'&&!['editor','admin'].includes(role))throw Error('편집 권한 필요');
    if(!['pick','seen'].includes(kind)&&role!=='admin')throw Error('관리자 권한 필요');
    const ref=kind==='pick'?doc(db,'picks',id):kind==='profile'?qualifications:kind==='invite'?doc(invites,id):doc(users,kind==='seen'?user.uid:id);
    const actor=user.displayName||user.email?.split('@')[0]||'담당자';
    return runTransaction(db,async tx=>{
      const current=(await tx.get(ref)).data()||{};
      const stamp={updatedBy:user.uid,updatedAt:serverTimestamp()};
      if(kind==='seen'){
        const last=Math.max(current.lastSeen?.toMillis?.()||Number(current.lastSeen)||0,patch.lastSeen);
        tx.update(ref,{lastSeen:last,...stamp});return;
      }
      const rowOf=d=>d.rows?.find(r=>profileKey(r)===id)||{};
      const latest=kind==='profile'&&id?rowOf(current):current;
      const changes=[];
      for(const [key,value] of Object.entries(patch)){
        if(!same(latest[key],expected[key])&&!same(latest[key],value)){
          const conflict=Error('conflict');
          conflict.detail={actor:latest.updatedName||current.updatedName||'다른 사용자',key,before:expected[key],after:latest[key],latest};
          throw conflict;
        }
        if(!same(latest[key],value))changes.push({key,before:latest[key]??null,after:value??null});
      }
      const entry={changes,actor,uid:user.uid,at:Date.now(),reason};
      const history=[entry,...(current.history||[])].slice(0,60);
      const audit={...stamp,updatedName:actor};
      if(kind==='profile'){
        const next={...current};
        if(id){
          const rows=[...(current.rows||[])],index=rows.findIndex(r=>profileKey(r)===id);
          rows[index<0?rows.length:index]={...latest,...patch,updatedName:actor,edited:entry.at};
          next.rows=rows;
        }else Object.assign(next,patch);
        tx.set(ref,{...next,...audit,...(changes.length?{history:[{...entry,row:id},...history.slice(1)]}:{})});
        tx.set(shared,{...safeProfile(next),...stamp});
      }else if(kind==='invite'){
        if(patch.role===null)tx.delete(ref);
        else tx.set(ref,{email:id,role:patch.role,...audit});
      }else if(kind==='user'){
        if(id===user.uid)throw Error('자기 권한 변경 차단');
        if(patch.role==='pending'&&current.email&&state.inviteReady)tx.delete(doc(invites,current.email.toLowerCase()));
        tx.update(ref,{...patch,...audit,history});
      }else if(changes.length)tx.set(ref,{...patch,...audit,history},{mergeFields:[...Object.keys(patch),...Object.keys(audit),'history']});
    });
  }
  async function acceptInvite(user,ref){
    if(!user.emailVerified||!user.email)return;
    const invitation=doc(invites,user.email.toLowerCase());
    try{
      const found=await getDoc(invitation);
      if(!found.exists())return;
      await runTransaction(db,async tx=>{
        const me=(await tx.get(ref)).data(),invite=(await tx.get(invitation)).data();
        if(me?.role==='pending'&&['viewer','editor'].includes(invite?.role)){
          tx.update(ref,{role:invite.role,updatedBy:user.uid,updatedAt:serverTimestamp()});
          tx.delete(invitation);
        }
      });
    }catch(e){if(e.code!=='permission-denied')report('사전 등록 확인 실패 · 관리자에게 권한을 요청하세요.');}
  }
  onAuthStateChanged(auth,async user=>{
    const token=++generation;
    stopUser?.();stop();send({...blank(),user,commit});
    if(!user)return;
    const ref=doc(users,user.uid);
    try{
      await runTransaction(db,async tx=>{
        if(!(await tx.get(ref)).exists())tx.set(ref,{
          email:user.email,name:user.displayName||'',role:'pending',createdAt:serverTimestamp()
        });
      });
      await acceptInvite(user,ref);
      if(token!==generation)return;
      let lastRole,revision=0;
      stopUser=onSnapshot(ref,async snap=>{
        const data=snap.data()||{},stored=data.role||'pending';
        if(stored===lastRole){send({lastSeen:data.lastSeen});return;}
        if(token!==generation)return;
        lastRole=stored;
        const version=++revision;
        stop();send({...blank(),user,commit,lastSeen:data.lastSeen});
        let role=stored;
        if(role!=='admin'&&user.emailVerified){
          try{await getCountFromServer(query(users,limit(1)));role='admin';}
          catch(error){if(error.code!=='permission-denied')report('관리자 권한 확인 실패');}
        }
        const valid=()=>token===generation&&revision===version;
        if(!valid())return;
        send({role:roles.includes(role)?role:'pending'});
        if(!['viewer','editor','admin'].includes(role))return;
        const watch=(target,ok,fail)=>streams.push(onSnapshot(target,s=>{if(valid())ok(s)},()=>{if(valid())fail()}));
        watch(collection(db,'picks'),s=>send({picks:new Map(s.docs.map(x=>[x.id,x.data()])),ready:true}),
          ()=>{send({picks:new Map(),ready:false});report('진행 기록을 읽을 수 없습니다. 권한을 확인하세요.');});
        watch(role==='admin'?qualifications:shared,s=>send({profile:s.exists()?s.data():role==='admin'?{rows:[]}:null,profileMissing:!s.exists()}),
          ()=>send({profile:null,profileMissing:true}));
        if(role==='admin'){
          const list=s=>s.docs.map(x=>({...x.data(),id:x.id}));
          watch(users,s=>send({people:list(s)}),()=>report('사용자 목록을 읽을 수 없습니다.'));
          watch(invites,s=>send({invites:list(s),inviteReady:true}),()=>send({inviteReady:false}));
        }
      },()=>{++revision;stop();send({...blank(),user});report('권한 확인 실패 · 다시 로그인하세요.');});
    }catch{if(token===generation)report('사용자 등록 실패 · 권한과 연결을 확인하세요.');}
  });
}
