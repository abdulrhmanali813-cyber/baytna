import {initializeApp,deleteApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {updatePassword,getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged,setPersistence,createUserWithEmailAndPassword,inMemoryPersistence} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,query,where,runTransaction,setDoc} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
// Firebase web configuration identifies the project; it is not an admin credential.
const config={apiKey:'AIzaSyC6k5fAh4DJehjAEbWimtNKnwvsR7el1Ng',authDomain:'baytna-b7b90.firebaseapp.com',projectId:'baytna-b7b90',appId:'1:70430948584:web:a5933962c941cd9f4f5d5d'};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app);
const gate=document.querySelector('#cloudGate'), form=document.querySelector('#cloudForm'), status=document.querySelector('#cloudStatus'), saved=document.querySelector('#savedAccounts'), shell=document.querySelector('.app');
const clean=v=>JSON.parse(JSON.stringify(v));
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
let timingCache={}, offsets=[0,0,0,0,0];
let account=null, baseline=new Map(), logicalBaseline=new Map(), inFlight=false, initialized=false, lastError='', generation=0;
const aliasEmail=v=>v.trim().toLowerCase().includes('@')?v.trim().toLowerCase():v.trim().toLowerCase()+'@baytna.example.com';
function deviceAccounts(){try{return JSON.parse(localStorage.getItem('baytna-device-accounts')||'[]')}catch{return []}}
function showAccounts(){saved.replaceChildren(new Option('حساب جديد على هذا الجهاز',''));for(let a of deviceAccounts())saved.add(new Option(a.name,a.alias))}
showAccounts();saved.onchange=()=>{form.elements.alias.value=saved.value};
function remember(user,m){const alias=user.email.split('@')[0],a=deviceAccounts().filter(x=>x.alias!==alias);a.push({name:m.name,alias});localStorage.setItem('baytna-device-accounts',JSON.stringify(a));showAccounts()}
await setPersistence(auth,inMemoryPersistence);
form.onsubmit=async e=>{e.preventDefault();status.textContent='جاري التحقق…';form.querySelector('button').disabled=true;try{await signInWithEmailAndPassword(auth,aliasEmail(form.elements.alias.value),form.elements.password.value);form.elements.password.value=''}catch{status.textContent='تعذر الدخول. تحقق من اسم الحساب وكلمة المرور.';form.querySelector('button').disabled=false}};
status.textContent='جاهز لتسجيل الدخول';
const get=async(path,map)=>{let snap=await getDocFromServer(doc(db,path)),data=snap.exists()?snap.data():null;map.set(path,data);return data};
const list=async(path,filter,map)=>{let q=filter?query(collection(db,path),where(...filter)):collection(db,path);let result=await getDocsFromServer(q);return result.docs.map(d=>{if(!/^[a-zA-Z0-9_-]{1,180}$/.test(d.id))throw Error('معرف غير صالح');let data=d.data();map.set(path+'/'+d.id,data);return {...data,id:d.id}})};
const own=(s,id)=>s.filter(x=>x.who===id);
const homeAdmin=m=>['owner','home'].includes(m.role);
const father=m=>m.role==='faith';
const fields=['displayName','theme','mode','avatar','notify','prayerNotify','reminder','calendar','shareAwards'];
function defaultState(members,active){let s=fresh();Object.assign(s,{members,active,tasks:[],reports:[],logs:[],rewards:[],violations:[],badges:[],prayers:{},quran:{},plans:{},archives:[],prayerRequests:[],redemptions:[],trips:[],notices:[],reminded:{}});s.rooms=s.rooms.map(r=>({...r,score:0,note:'لم يتم التقييم',last:''}));s.redemptionCatalog=[];return s}
async function loadFamily(user){
 const map=new Map(), ownMember=await get('members/'+user.uid,map);
 if(!ownMember?.active)throw Error('الحساب غير مفعل للعائلة.');
 // Explicit launch switch; default-deny rules remain in force until reviewed and installed.
 let launch;try{launch=await get('settings/launch',map)}catch{throw Error('تم التعرف على الحساب؛ قواعد النسخة العائلية لم تُفعّل بعد.')}
 if(launch?.ready!==true)throw Error('النسخة العائلية بانتظار اعتماد قواعد الأمان.');
 window.area=Number.isFinite(launch.lat)&&Number.isFinite(launch.lng)?{lat:launch.lat.toFixed(2),lng:launch.lng.toFixed(2)}:null;let roster=await list('members',['active','==',true],map);
 let members=roster.map(x=>({id:x.id,name:x.name,role:({father:'faith',mother:'home',owner:'owner',member:'member'})[x.role]||'member',gender:x.gender==='male'?'male':'female',child:x.child!==false,guest:x.guest===true,present:x.present!==false,theme:'navy',mode:'dark',avatar:'',notify:true,prayerNotify:true,reminder:10,shareAwards:false}));
 let m=members.find(x=>x.id===user.uid);if(!m)throw Error('الحساب غير مفعل.');
 let s=defaultState(members,user.uid);s.timings=timingCache;s.prayerOffsets=offsets;
 let shared=await get('settings/home',map);if(shared){s.rooms=shared.rooms||s.rooms;s.redemptionCatalog=shared.catalog||[]}
 let personal=await get('personal/'+m.id,map);if(personal){for(let k of fields)if(personal.preferences?.[k]!=null)m[k]=personal.preferences[k];if(typeof m.displayName==='string'&&m.displayName.trim())m.name=m.displayName.slice(0,40);s.quran[m.id]=personal.quran||{};if(personal.plan)s.plans[m.id]=personal.plan;s.archives=personal.archives||[];s.logs.push(...(personal.logs||[]).filter(l=>l.who===m.id&&l.section==='faith'&&(m.gender!=='male'||['wird','recite','review'].includes(l.kind))));if(m.gender!=='male')s.badges.push(...(personal.badges||[]).filter(b=>b.who===m.id&&b.section==='faith'));s.notices=personal.notices||[];s.reminded=personal.reminded||{};if(m.gender!=='male')s.prayers[m.id]=personal.prayers||{}}
 let accessible=homeAdmin(m)?members:[m];for(let x of accessible){let l=await get('homeLedgers/'+x.id,map);if(l){s.logs.push(...(l.logs||[]));s.badges.push(...(l.badges||[]));s.rewards.push(...(l.rewards||[]));s.violations.push(...(l.violations||[]))}}
 let males=father(m)?members.filter(x=>x.gender==='male'):[m].filter(x=>x.gender==='male');
 for(let x of males){let a=await get('approvedFaith/'+x.id,map);if(a){s.prayers[x.id]=a.prayers||{};s.logs.push(...(a.logs||[]));s.badges.push(...(a.badges||[]));s.rewards.push(...(a.rewards||[]))}}
 s.tasks=await list('tasks',homeAdmin(m)?null:['who','==',m.id],map);
 s.reports=await list('reports',homeAdmin(m)?null:['who','==',m.id],map);
 s.redemptions=await list('redemptions',homeAdmin(m)?null:['who','==',m.id],map);
 if(father(m)||m.gender==='male')s.prayerRequests=await list('prayerRequests',father(m)?null:['who','==',m.id],map);
 // Explicitly shared housekeeping celebrations only. No private ledger is broadcast.
 s.sharedCelebrations=await list('celebrations',null,map);
 let tripList=await list('travel',homeAdmin(m)?null:['people','array-contains',m.id],map);
 s.trips=tripList.map(t=>({...t,tasks:[]}));
 for(let t of s.trips){t.tasks=(await list('travel/'+t.id+'/tasks',homeAdmin(m)?null:['who','==',m.id],map))}
 return {s,map,m};
}
function adopt(result){state=result.s;baseline=result.map;account=result.m;logicalBaseline=payloads();for(let p of logicalBaseline.keys())if(p.startsWith('celebrations/')&&!baseline.has(p))logicalBaseline.delete(p);window.cloudReady=true;gate.hidden=true;shell.hidden=false;render();document.querySelector('.demo-label').textContent='العائلة · متصل'}
async function refresh(){if(!auth.currentUser||inFlight||!window.cloudReady||document.querySelector('#overlay .sheet'))return;let gen=++generation;try{let out=await loadFamily(auth.currentUser);if(gen===generation&&!inFlight&&!document.querySelector('#overlay .sheet'))adopt(out)}catch{toast('تعذر تحديث الاتصال؛ حاول مجدداً')}}
onAuthStateChanged(auth,async user=>{let gen=++generation;window.cloudReady=false;shell.hidden=true;gate.hidden=false;form.querySelector('button').disabled=false;account=null;baseline.clear();logicalBaseline.clear();if(!user){timingCache={};offsets=[0,0,0,0,0];state=fresh();closeSheet();for(let id of ['content','sidebar','bottom','topAvatar','toast'])document.getElementById(id).replaceChildren();status.textContent=lastError||'جاهز لتسجيل الدخول';return}try{let result=await loadFamily(user);if(gen!==generation)return;if(form.elements.remember.checked)try{remember(user,result.m)}catch{}form.reset();page='home';sub='';adopt(result);updateTimes()}catch(e){lastError=e.message.startsWith('Firebase')?'تعذر الوصول إلى قاعدة العائلة. راجع إعدادات Firebase.':e.message;status.textContent=lastError;await signOut(auth)}});
window.cloudCelebrations=()=> (state.sharedCelebrations||[]).filter(x=>member(x.who)).map(x=>({key:x.id,who:x.who,title:x.title,desc:'وسام نظافة',date:x.date,stamp:x.date,icon:'award'})).sort((a,b)=>b.stamp.localeCompare(a.stamp));
window.cloudLogout=async()=>{if(inFlight){toast('انتظر انتهاء الحفظ');return}lastError='';window.cloudReady=false;state=defaultState([],null);closeSheet();document.querySelector('#content').replaceChildren();await signOut(auth)};
function payloads(){
 let m=me(),map=new Map(),h=homeAdmin(m),f=father(m);
 const put=(path,data)=>map.set(path,clean(data));
 const record=baseline.get('members/'+m.id);
 if(record)put('members/'+m.id,{...record,present:m.present});
 put('personal/'+m.id,{preferences:Object.fromEntries(fields.map(k=>[k,k==='displayName'?m.name:m[k]??null])),quran:state.quran[m.id]||{},plan:state.plans[m.id]||null,archives:own(state.archives,m.id),logs:own(state.logs,m.id).filter(l=>l.section==='faith'&&(m.gender!=='male'||['wird','review','recite'].includes(l.kind))),badges:own(state.badges,m.id).filter(b=>b.section==='faith'&&m.gender!=='male'),prayers:m.gender==='male'?{}:state.prayers[m.id]||{},notices:own(state.notices,m.id),reminded:state.reminded});
 if(h){put('settings/home',{rooms:state.rooms,catalog:catalog(),catalogKeys:Object.fromEntries(catalog().filter(x=>x.active).map(x=>[x.id,{name:x.name,cost:x.cost}]))});for(let x of state.members){put('homeLedgers/'+x.id,{logs:own(state.logs,x.id).filter(l=>l.section==='home'),badges:own(state.badges,x.id).filter(b=>b.section==='home'),badgeKeys:Object.fromEntries(own(state.badges,x.id).filter(b=>b.section==='home').map(b=>[b.key,b.name])),rewards:own(state.rewards,x.id).filter(r=>r.section==='home'),violations:own(state.violations,x.id)})}}
 if(f)for(let x of state.members.filter(x=>x.gender==='male'))put('approvedFaith/'+x.id,{prayers:state.prayers[x.id]||{},logs:own(state.logs,x.id).filter(l=>l.section==='faith'&&['prayer','adjust','badge'].includes(l.kind)),badges:own(state.badges,x.id).filter(b=>b.section==='faith'),rewards:own(state.rewards,x.id).filter(r=>r.section==='faith')});
 for(let [col,items] of [['tasks',state.tasks],['reports',state.reports],['redemptions',state.redemptions],['prayerRequests',state.prayerRequests]])for(let x of items){let {id,...v}=x;put(col+'/'+id,v)}
 for(let t of state.trips){let {id,tasks,...v}=t;if(h)put('travel/'+id,v);for(let x of tasks){let {id:taskId,...data}=x;put('travel/'+id+'/tasks/'+taskId,data)}}
 // Opt-in only; use already approved own records, no amounts, scores or worship details.
 if(m.shareAwards===true){for(let b of own(state.badges,m.id).filter(x=>x.section==='home'))put('celebrations/'+m.id+'_'+b.key,{who:m.id,title:b.name,date:b.date,key:b.key});}
 return map;
}
// Only administrator-derived home awards; individual faith progress is private, not spendable.
function scopedAwards(){let m=me(),unlocked=[];state.badges||=[];for(let x of state.members){if(['faith','home'].includes(x.role))continue;for(let section of ['home','faith']){if(section==='home'&&!homeAdmin(m))continue;if(section==='faith'&&!(father(m)&&x.gender==='male'||x.id===m.id&&x.gender!=='male'))continue;for(let d of awardDefs[section]){if(earnedBadge(section,d,x.id)||achievementProgress(d,section,x.id)<d[3])continue;let a={who:x.id,section,key:d[1],name:d[0],points:d[5],date:dayKey(),createdAt:new Date().toISOString()};state.badges.push(a);log(x.id,section,'مكافأة '+d[0],d[5],{kind:'badge',badge:d[1]});if(x.id===m.id)unlocked.push(a)}}}return unlocked}
window.cloudSave=async (msg,draw)=>{
 if(!window.cloudReady||inFlight){if(msg)toast('انتظر انتهاء المزامنة');return}
 timingCache=state.timings;offsets=state.prayerOffsets;
 generation++;inFlight=true;shell.inert=true;document.querySelector('.demo-label').textContent='جاري الحفظ…';
 try{
  scopedAwards();
  const full=payloads(),changes=[...full].filter(([p,v])=>!equal(logicalBaseline.get(p),v));
  // Don't initialize unrelated empty records or overwrite data from another device.
  const removed=[...baseline].filter(([p,v])=>p.startsWith('celebrations/')&&v?.who===account.id&&!full.has(p)).map(([p])=>p);
  const filtered=changes.filter(([p,v])=>baseline.has(p)||p.startsWith('tasks/')||p.startsWith('reports/')||p.startsWith('redemptions/')||p.startsWith('prayerRequests/')||p.startsWith('travel/')||p.startsWith('celebrations/'));
  if(filtered.length>450)throw Error('too-many');
  if(filtered.length||removed.length)await runTransaction(db,async tx=>{const current=await Promise.all(filtered.map(([p])=>tx.get(doc(db,p))));for(let i=0;i<filtered.length;i++){let [p]=filtered[i],old=current[i].exists()?current[i].data():null;if(!equal(old,baseline.get(p)??null))throw Error('conflict')}for(let [p,v] of filtered)tx.set(doc(db,p),v);for(let p of removed)tx.delete(doc(db,p))});
  let result=await loadFamily(auth.currentUser);adopt(result);if(msg)toast(msg);
 }catch(e){try{adopt(await loadFamily(auth.currentUser))}catch{lastError='تعذر تأكيد الحفظ. سجّل الدخول للتحقق.';await signOut(auth);return}toast('تعذر تأكيد الحفظ. راجع آخر حالة قبل إعادة المحاولة.')}
 finally{inFlight=false;shell.inert=false;document.querySelector('.demo-label').textContent='العائلة · متصل'}
};
window.cloudAddMember=()=>{if(!canOwner())return;sheet('إضافة عضو جديد','<form class="form" id="newCloudMember"><label>الاسم المعروض<input name="name" required maxlength="40"></label><label>نوع الحساب<select name="gender"><option value="male">ذكر</option><option value="female">أنثى</option></select></label><label class="checkrow"><input type="checkbox" name="child" checked>دون 18 سنة</label><label class="checkrow"><input type="checkbox" name="guest">عضو زائر</label><button class="btn full">إنشاء الحساب</button><p class="info">سيظهر رمز دخول وكلمة مرور أولية مرة واحدة فقط.</p></form>');document.querySelector('#newCloudMember').onsubmit=async e=>{
 e.preventDefault();let form=e.target,fd=new FormData(form),name=String(fd.get('name')).trim();if(!name)return;form.querySelector('button').disabled=true;
 const code='member-'+crypto.randomUUID().slice(0,12),password=crypto.randomUUID()+'Aa7!';let secondary=initializeApp(config,'enroll-'+code);
 try{let a=getAuth(secondary);await setPersistence(a,inMemoryPersistence);let c=await createUserWithEmailAndPassword(a,aliasEmail(code),password);await setDoc(doc(db,'members/'+c.user.uid),{name,role:'member',gender:fd.get('gender'),child:fd.has('child'),guest:fd.has('guest'),active:true});await signOut(a);sheet('تم إنشاء العضو','<div class="stack"><p>رمز الدخول</p><input readonly dir="ltr" value="'+esc(code)+'"><p>كلمة المرور الأولية</p><input readonly dir="ltr" value="'+esc(password)+'"><p class="info">احفظها الآن وأرسلها للعضو بشكل خاص. لا يخزن التطبيق كلمات المرور.</p></div>');await refresh()}catch{toast('تعذر إنشاء العضو؛ قد يلزم حذف الحساب غير المكتمل من Firebase.');form.querySelector('button').disabled=false}finally{await deleteApp(secondary)}
 }};
window.addEventListener('focus',refresh);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});

window.changeMyPassword=()=>{
 sheet('تغيير كلمة المرور','<form id="resetSelf" method="post" class="form"><label>الكلمة الجديدة<input type="password" name="next" minlength="12" autocomplete="new-password" required></label><label>تأكيد الكلمة<input type="password" name="confirm" autocomplete="new-password" required></label><button class="btn full">حفظ</button></form>');
 document.querySelector('#resetSelf').onsubmit=async e=>{
 e.preventDefault();
 const f=e.currentTarget, b=f.querySelector('button'), value=f.elements.next.value;
 if(value!==f.elements.confirm.value)return toast('الكلمتان غير متطابقتين');
 b.disabled=true;
 try{await updatePassword(auth.currentUser,value);closeSheet();toast('تم تغيير كلمة المرور')}
 catch{toast('سجّل الدخول مجدداً واختر كلمة قوية ثم أعد المحاولة')}
 finally{b.disabled=false}
 };
};
