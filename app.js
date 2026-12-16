/* CjayBudgets — app.js (refresh: Budget / Savings / Stats / Settings)
   Data compatibility: same localStorage key and entry/savings shapes as v1.
   New fields (displayName, goals, rules, subs) are additive. */
(function(){
'use strict';
const STORAGE_KEY='cjay_budgets_v1';
const DRIVE_FOLDER='CjayBudgets';
const CLIENT_KEY='cjay_gdrive_client_id';
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const CUR='₦';
const CATEGORIES=['Food','Transport','Data & Airtime','School','Cash Out','Fees','Shopping','Health','Subscriptions','Entertainment','Transfer','Savings','Income','Other'];
const CAT_STYLE={
 'Food':['fa-utensils','#c96f4a','rgba(201,111,74,.14)'],
 'Transport':['fa-car','#2e7dd1','rgba(46,125,209,.13)'],
 'Data & Airtime':['fa-mobile-screen','#0e7a5a','rgba(14,122,90,.13)'],
 'School':['fa-book','#8b5cf6','rgba(139,92,246,.13)'],
 'Cash Out':['fa-money-bill-wave','#e0a526','rgba(224,165,38,.16)'],
 'Fees':['fa-receipt','#d3453f','rgba(211,69,63,.12)'],
 'Shopping':['fa-bag-shopping','#ec4899','rgba(236,72,153,.12)'],
 'Health':['fa-heart-pulse','#d3453f','rgba(211,69,63,.12)'],
 'Subscriptions':['fa-repeat','#06b6d4','rgba(6,182,212,.13)'],
 'Entertainment':['fa-film','#f97316','rgba(249,115,22,.13)'],
 'Transfer':['fa-arrow-right-arrow-left','#6366f1','rgba(99,102,241,.13)'],
 'Savings':['fa-piggy-bank','#0e7a5a','rgba(14,122,90,.13)'],
 'Income':['fa-arrow-down','#2e9e5b','rgba(46,158,91,.13)'],
 'Other':['fa-circle-dot','#8a8f9c','rgba(138,143,156,.15)']};
function catStyle(c){return CAT_STYLE[c]||CAT_STYLE['Other'];}
let state={entries:[],savings:[],budget:{enabled:false,total:0,envelopes:[]},
 goal:{enabled:false,label:'',target:0},goals:[],displayName:'',rules:[],subs:{},openingBalance:0};
let settings={lastBudgetSync:null,lastSavingsSync:null,plum:false};
let ui={tab:'budget',screen:null,year:new Date().getFullYear(),month:new Date().getMonth(),
 search:'',searchActive:false,viewOnly:false,importRows:null,fabOpen:false};
let tokenClient=null,accessToken=null,gapiReady=false,tokenResolvers=[];
const $=id=>document.getElementById(id);
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}
function todayISO(d){d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function esc(s){if(s==null)return '';return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function fmt(n){const v=Number(n)||0;return (v<0?'-':'')+CUR+Math.abs(v).toLocaleString('en-NG',{maximumFractionDigits:0});}
function fmtC(n){const v=Number(n)||0;return (v<0?'-':'')+CUR+Math.abs(v).toLocaleString('en-NG',{minimumFractionDigits:0,maximumFractionDigits:2});}
function parseDate(s){if(!s)return null;const d=new Date(s+'T00:00:00');return isNaN(d)?null:d;}
function niceDate(iso){const d=parseDate(iso);return d?d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'—';}
function shortDate(iso){const d=parseDate(iso);if(!d)return '—';const t=new Date();
 if(d.toDateString()===t.toDateString())return 'Today';
 const y=new Date();y.setDate(t.getDate()-1);
 if(d.toDateString()===y.toDateString())return 'Yesterday';
 return d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});}
function titleCase(s){return String(s||'').replace(/\w\S*/g,w=>w.charAt(0).toUpperCase()+w.slice(1));}
function loadState(){
 try{const raw=localStorage.getItem(STORAGE_KEY);if(!raw)return;const p=JSON.parse(raw);
  state.entries=Array.isArray(p.entries)?p.entries:[];
  state.savings=Array.isArray(p.savings)?p.savings:[];
  if(p.budget)state.budget={enabled:!!p.budget.enabled,total:Number(p.budget.total)||0,envelopes:Array.isArray(p.budget.envelopes)?p.budget.envelopes:[]};
  if(p.goal)state.goal={enabled:!!p.goal.enabled,label:String(p.goal.label||''),target:Number(p.goal.target)||0};
  state.goals=Array.isArray(p.goals)?p.goals:[];
  state.displayName=String(p.displayName||'');
  state.rules=Array.isArray(p.rules)?p.rules:[];
  state.subs=(p.subs&&typeof p.subs==='object')?p.subs:{};
  state.openingBalance=Number(p.openingBalance)||0;
  settings.lastBudgetSync=p.lastBudgetSync||null;settings.lastSavingsSync=p.lastSavingsSync||null;settings.plum=!!p.plum;
 }catch(e){console.warn('Load failed',e);}
 /* Migrate legacy single goal into goals list (additive, legacy kept in sync) */
 if(!state.goals.length&&state.goal.enabled&&state.goal.target>0){
  state.goals=[{id:'legacy-goal',label:state.goal.label||'Savings Goal',target:state.goal.target,icon:'fa-piggy-bank'}];
 }
}
function saveState(){
 /* Keep legacy goal mirroring first goal for older-version compatibility */
 if(state.goals.length){state.goal={enabled:true,label:state.goals[0].label,target:state.goals[0].target};}
 try{localStorage.setItem(STORAGE_KEY,JSON.stringify({entries:state.entries,savings:state.savings,
  budget:state.budget,goal:state.goal,goals:state.goals,displayName:state.displayName,
  rules:state.rules,subs:state.subs,openingBalance:state.openingBalance,lastBudgetSync:settings.lastBudgetSync,
  lastSavingsSync:settings.lastSavingsSync,plum:settings.plum}));}catch(e){console.warn('Save failed',e);}
}
function monthEntries(y,m){return state.entries.filter(e=>{const d=parseDate(e.date);return d&&d.getFullYear()===y&&d.getMonth()===m;});}
function sumType(list,type){return list.filter(e=>e.type===type).reduce((s,e)=>s+(Number(e.amount)||0),0);}
function totalBalance(){return (Number(state.openingBalance)||0)+sumType(state.entries,'Income')-sumType(state.entries,'Expense');}
function savingsTotal(){return state.savings.reduce((s,x)=>s+(x.type==='deposit'?1:-1)*(Number(x.amount)||0),0);}
function goalSaved(goal){
 const assigned=state.savings.filter(s=>s.goalId===goal.id);
 let list=assigned;
 if(!assigned.length&&state.goals.length&&state.goals[0].id===goal.id){
  list=state.savings.filter(s=>!s.goalId);
 }
 return list.reduce((s,x)=>s+(x.type==='deposit'?1:-1)*(Number(x.amount)||0),0);
}
function greetingWord(){const h=new Date().getHours();return h<12?'Good Morning':h<17?'Good Afternoon':'Good Evening';}
/* ---------- Modal / toast ---------- */
const overlay=$('modalOverlay'),modal=$('modalContent');
let modalOpen=false;
function hideModal(){modalOpen=false;overlay.classList.remove('active');modal.innerHTML='';}
function openModal(html){
 const wasOpen=modalOpen;
 modal.innerHTML=html;overlay.classList.add('active');modalOpen=true;
 const c=modal.querySelector('.close-x');if(c)c.onclick=closeModal;
 /* Replacing one modal with another (detail -> edit) stays one history level */
 if(!wasOpen)pushNav({modal:true,fab:false},{replaceIfFab:true});
}
function closeModal(){
 if(!modalOpen)return;
 hideModal();
 /* Consume the modal's history entry so back doesn't reopen a saved form;
    popstate then re-renders the screen underneath. */
 if(!applyingPop&&navStack[navIndex]&&navStack[navIndex].modal)history.back();
}
overlay.addEventListener('click',e=>{if(e.target===overlay)closeModal();});
let toastTimer=null;
function toast(msg,actionLabel,actionFn){const el=$('toast');el.innerHTML='';
 const sp=document.createElement('span');sp.textContent=msg;el.appendChild(sp);
 if(actionLabel&&actionFn){const b=document.createElement('button');b.textContent=actionLabel;
  b.onclick=()=>{actionFn();el.classList.remove('show');};el.appendChild(b);}
 el.classList.add('show');clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>el.classList.remove('show'),3500);}
/* ---------- Navigation / FAB ---------- */
/* In-app history: every tab, sub-screen, speed-dial and modal is a history
   entry, so the phone/browser back button unwinds one level at a time and
   only exits the app from Budget home with nothing open. navStack mirrors
   the browser stack (index stored in each history state) so multi-level
   jumps (in-app arrow, import confirm) stay in sync. */
let navStack=[],navIndex=-1,applyingPop=false;
function navSnapshot(extra){
 return Object.assign({cb:1,idx:navIndex,tab:ui.tab,screen:ui.screen,
  modal:modalOpen,fab:ui.fabOpen,search:!!ui.searchActive,scroll:0},extra||{});
}
function sameNav(a,b){return a&&b&&a.tab===b.tab&&a.screen===b.screen&&
 !!a.modal===!!b.modal&&!!a.fab===!!b.fab&&!!a.search===!!b.search;}
function pushNav(extra,opts){
 opts=opts||{};
 if(navIndex<0)return; /* before initNav (boot) */
 const cur=navStack[navIndex];
 const next=navSnapshot(extra);
 if(sameNav(cur,next))return; /* guard duplicate pushes */
 /* Remember where the current screen was scrolled to */
 cur.scroll=window.scrollY||0;
 try{history.replaceState(cur,'');}catch(e){}
 if(opts.replace||(opts.replaceIfFab&&cur.fab)){
  next.idx=navIndex;navStack[navIndex]=next;
  try{history.replaceState(next,'');}catch(e){}
  return;
 }
 navStack.length=navIndex+1; /* drop any forward entries */
 navIndex++;next.idx=navIndex;navStack.push(next);
 try{history.pushState(next,'');}catch(e){}
}
function applyNav(st){
 applyingPop=true;
 ui.tab=st.tab||'budget';ui.screen=st.screen||null;ui.fabOpen=!!st.fab;
 ui.searchActive=!!st.search;
 if(!st.search)ui.search='';
 if(st.screen==='importReview'&&!ui.importRows){
  /* Forward into a consumed review: land on the import screen instead */
  ui.screen='import';st.screen='import';
  try{history.replaceState(st,'');}catch(e){}
 }
 if(st.modal&&!modalOpen){
  /* Forward into a modal whose content is gone: treat as closed */
  st.modal=false;
  try{history.replaceState(st,'');}catch(e){}
 }
 if(!st.modal&&modalOpen)hideModal();
 render();
 window.scrollTo(0,st.scroll||0);
 applyingPop=false;
}
function initNav(){
 if('scrollRestoration' in history)history.scrollRestoration='manual';
 const base=navSnapshot({idx:0,tab:'budget',screen:null,modal:false,fab:false,search:false});
 navStack=[base];navIndex=0;
 try{history.replaceState(base,'');}catch(e){}
 window.addEventListener('popstate',e=>{
  const st=e.state;
  if(!st||st.cb!==1)return; /* not one of ours: let the browser leave */
  navIndex=(typeof st.idx==='number')?st.idx:0;
  navStack[navIndex]=st;
  applyNav(st);
 });
}
function switchTab(tab){
 if(tab===ui.tab&&!ui.screen&&!ui.fabOpen&&!modalOpen){window.scrollTo(0,0);return;}
 ui.tab=tab;ui.screen=null;ui.fabOpen=false;ui.search='';ui.searchActive=false;
 pushNav({tab:tab,screen:null,modal:false,fab:false,search:false},{replaceIfFab:true});
 render();window.scrollTo(0,0);
}
function openScreen(name){
 if(ui.screen===name&&!ui.fabOpen)return;
 ui.screen=name;ui.fabOpen=false;
 pushNav({screen:name,modal:false,fab:false,search:false},{replaceIfFab:true});
 render();window.scrollTo(0,0);
}
function goBack(){
 /* In-app arrow: exactly one level, except it leaves a searched list fully */
 if(navIndex>0){
  const cur=navStack[navIndex];
  if(cur&&cur.search){
   for(let i=navIndex-1;i>=0;i--){
    if(!navStack[i].screen&&!navStack[i].modal&&!navStack[i].fab){
     history.go(i-navIndex);return;
    }
   }
  }
  history.back();return;
 }
 ui.screen=null;render();window.scrollTo(0,0);
}
function navUnwindToBudgetHome(){
 for(let i=navIndex;i>=0;i--){
  const st=navStack[i];
  if(st.tab==='budget'&&!st.screen&&!st.modal&&!st.fab){
   if(i<navIndex)history.go(i-navIndex);
   else{ui.tab='budget';ui.screen=null;render();}
   return;
  }
 }
 ui.tab='budget';ui.screen=null;ui.fabOpen=false;
 pushNav({tab:'budget',screen:null,modal:false,fab:false,search:false},{replace:true});
 render();
}
function fabOptions(){
 if(ui.viewOnly||ui.screen)return null;
 if(ui.tab==='budget')return[
  ['Add Expense','fa-arrow-up','Food',()=>openEntryModal(null,'Expense')],
  ['Add Income','fa-arrow-down','Income',()=>openEntryModal(null,'Income')],
  ['Import Statement','fa-file-import','Transport',()=>openScreen('import')],
  ['Category Budgets','fa-layer-group','School',()=>openScreen('categories')]];
 if(ui.tab==='savings')return[
  ['New Goal','fa-bullseye','Cash Out',()=>openGoalModal(null)],
  ['Add To Goal','fa-piggy-bank','Income',()=>openAddToGoal()]];
 return null;
}
function renderFab(){
 const wrap=$('fabWrap'),dial=$('fabDial'),btn=$('fabBtn');
 const opts=fabOptions();
 if(!opts){wrap.classList.add('hidden');return;}
 wrap.classList.remove('hidden');
 btn.classList.toggle('open',ui.fabOpen);
 btn.setAttribute('aria-expanded',String(ui.fabOpen));
 dial.classList.toggle('hidden',!ui.fabOpen);
 dial.innerHTML=opts.map((o,i)=>{const st=catStyle(o[2]);
  return `<button data-fab="${i}"><span class="chip-icon" style="background:${st[2]};color:${st[1]}"><i class="fas ${o[1]}"></i></span>${o[0]}</button>`;}).join('');
 dial.querySelectorAll('[data-fab]').forEach(b=>b.onclick=()=>{ui.fabOpen=false;renderFab();opts[Number(b.dataset.fab)][3]();});
}
/* ---------- Shared row ---------- */
function entryRow(e){
 const inc=e.type==='Income';const st=catStyle(inc?'Income':e.category);
 return `<button class="row" data-entry="${e.id}">
  <span class="chip-icon" style="background:${st[2]};color:${st[1]}"><i class="fas ${st[0]}"></i></span>
  <span class="row-main"><span class="row-title">${esc(e.description||e.category||e.type)}</span>
  <span class="row-sub" style="display:block">${esc(e.category||'Uncategorized')}${e.recurring?' · Recurring':''}</span></span>
  <span class="row-amt"><span class="val num ${inc?'pos':'neg'}">${inc?'+':'-'}${fmt(e.amount)}</span>
  <span class="when" style="display:block">${shortDate(e.date)}</span></span></button>`;
}
function bindEntryRows(root){root.querySelectorAll('[data-entry]').forEach(r=>r.onclick=()=>openEntryDetail(r.dataset.entry));}
function headerHtml(){
 const now=new Date();const name=state.displayName||'there';
 const dateLine=now.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
 const dark=document.documentElement.dataset.theme==='dark';
 return `<div class="greet-row">
  <div class="avatar">${esc((state.displayName||'C').charAt(0).toUpperCase())}</div>
  <div><div class="greet-date">${dateLine}</div><div class="greet-name">${greetingWord()}, ${esc(name)}</div></div>
  <div class="spacer"></div>
  <button class="icon-btn" id="themeBtn" title="Toggle Theme"><i class="fas ${dark?'fa-sun':'fa-moon'}"></i></button></div>`;
}
function bindHeader(){const b=$('themeBtn');if(b)b.onclick=()=>{
 const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
 document.documentElement.dataset.theme=next;
 try{localStorage.setItem('cjay_budgets_theme',next);}catch(e){}
 render();};}
function subHead(title){return `<div class="sub-head"><button class="icon-btn" id="backBtn"><i class="fas fa-arrow-left"></i></button><h1>${esc(title)}</h1></div>`;}
function bindBack(){const b=$('backBtn');if(b)b.onclick=goBack;}
/* ---------- Budget home ---------- */
function renderBudgetHome(el){
 const now=new Date();const y=now.getFullYear(),m=now.getMonth();
 const month=monthEntries(y,m);
 const moneyIn=sumType(month,'Income'),moneyOut=sumType(month,'Expense');
 const allIn=sumType(state.entries,'Income'),allOut=sumType(state.entries,'Expense');
 const balance=totalBalance(),opening=balance-moneyIn+moneyOut;
 const daysInMonth=new Date(y,m+1,0).getDate();
 const daysLeft=daysInMonth-now.getDate()+1;
 let statusHtml='';
 if(state.budget.enabled&&state.budget.total>0){
  const left=state.budget.total-moneyOut;
  const pct=Math.min(Math.max(moneyOut/state.budget.total*100,0),100);
  const cls=moneyOut>state.budget.total?'over':pct>=80?'warn':'';
  const perDay=left>0?Math.floor(left/daysLeft):0;
  statusHtml=`<div class="card status-card">
   <div class="status-line"><b>${fmt(Math.abs(left))}</b> ${left>=0?'left':'over'} of <b>${fmt(state.budget.total)}</b> · ${daysLeft} day${daysLeft===1?'':'s'} to go</div>
   <div class="progress ${cls}"><div style="width:${pct}%"></div></div>
   <div class="safe-row"><span class="safe-amt num">${fmt(perDay)}</span><span class="safe-lab">Safe To Spend Per Day</span>
   <span class="safe-sub">${left>=0?'Stay near it and you land on budget.':'You are over budget this month — ease off where you can.'}</span></div></div>`;
 }else{
  statusHtml=`<div class="card status-card"><div class="status-line">No Monthly Budget Set Yet</div>
   <div class="small soft" style="margin:6px 0 4px">Set one and this card will show what is left and your safe-to-spend per day.</div>
   <button class="btn btn-secondary" id="setBudgetBtn">Set Monthly Budget</button></div>`;
 }
 const recent=[...state.entries].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,5);
 el.innerHTML=headerHtml()+`
  <div class="card">
   <div class="balance-label">Total Balance</div>
   <div class="balance-hero num">${fmt(balance)}</div>
   <div class="balance-grid">
    <div class="balance-cell"><div class="lab"><span class="dot" style="background:var(--green)"></span>Money In (${MONTHS[m].slice(0,3)})</div><div class="val num">${fmt(moneyIn)}</div></div>
    <div class="balance-cell"><div class="lab"><span class="dot" style="background:var(--gold)"></span>Money Out (${MONTHS[m].slice(0,3)})</div><div class="val num">${fmt(moneyOut)}</div></div>
   </div>
   <div class="opening-line">Opening Balance ${fmt(opening)} + Money In − Money Out = Total Balance</div>
   ${balance<0?`<button class="btn btn-secondary" id="openingNudgeBtn" style="margin-top:12px">Balance Looks Off? Set Your Opening Balance</button>`:''}
  </div>
  <div style="height:12px"></div>${statusHtml}
  <div class="section-head"><h3>Recent Transactions</h3><button class="link" id="seeAllBtn">See All</button></div>
  ${recent.length?`<div class="card list-card">${recent.map(entryRow).join('')}</div>`
   :`<div class="card empty"><div class="es-title">No Entries Yet</div>Tap + to log your first income or expense.</div>`}`;
 bindHeader();bindEntryRows(el);
 $('seeAllBtn').onclick=()=>openScreen('allEntries');
 const sb=$('setBudgetBtn');if(sb)sb.onclick=()=>openScreen('categories');
 const ob=$('openingNudgeBtn');if(ob)ob.onclick=()=>openOpeningBalanceModal(Math.ceil(-balance));
}
/* ---------- All entries ---------- */
function renderAllEntries(el){
 const list=[...monthEntries(ui.year,ui.month)]
  .filter(e=>!ui.search||((e.description||'')+' '+(e.category||'')).toLowerCase().includes(ui.search.toLowerCase()))
  .sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 const inc=sumType(list,'Income'),out=sumType(list,'Expense');
 el.innerHTML=subHead('Transactions')+`
  <div class="period-row"><button class="icon-btn" id="prevM"><i class="fas fa-chevron-left"></i></button>
   <h2>${MONTHS[ui.month]} ${ui.year}</h2>
   <button class="icon-btn" id="nextM"><i class="fas fa-chevron-right"></i></button></div>
  <div class="tiles" style="margin-bottom:12px">
   <div class="tile tint-blue"><div class="lab">Money In</div><div class="val num">${fmt(inc)}</div></div>
   <div class="tile tint-gold"><div class="lab">Money Out</div><div class="val num">${fmt(out)}</div></div>
  </div>
  <div class="search-box"><i class="fas fa-magnifying-glass"></i><input id="searchInput" placeholder="Search Description Or Category" value="${esc(ui.search)}"></div>
  ${list.length?`<div class="card list-card">${list.map(entryRow).join('')}</div>`
   :`<div class="card empty"><div class="es-title">Nothing Here</div>No entries match this month${ui.search?' and search':''}.</div>`}
  <button class="btn btn-secondary" id="addEntryBtn"><i class="fas fa-plus"></i> Add Entry</button>`;
 bindBack();bindEntryRows(el);
 $('prevM').onclick=()=>{ui.month--;if(ui.month<0){ui.month=11;ui.year--;}render();};
 $('nextM').onclick=()=>{ui.month++;if(ui.month>11){ui.month=0;ui.year++;}render();};
 $('searchInput').onfocus=()=>{if(!ui.searchActive){ui.searchActive=true;
   pushNav({search:true});}};
 $('searchInput').oninput=e=>{ui.search=e.target.value;const v=e.target.value;render();
  const inp=$('searchInput');inp.focus();inp.setSelectionRange(v.length,v.length);};
 $('addEntryBtn').onclick=()=>openEntryModal(null,'Expense');
}
/* ---------- Category budgets ---------- */
function renderCategories(el){
 const now=new Date();const month=monthEntries(now.getFullYear(),now.getMonth());
 const byCat={};month.filter(e=>e.type==='Expense').forEach(e=>{const k=e.category||'Uncategorized';byCat[k]=(byCat[k]||0)+Number(e.amount||0);});
 const envs=state.budget.envelopes;
 const rows=envs.map((env,i)=>{
  const spent=byCat[env.category]||0,total=Number(env.amount)||0;
  const pct=total?Math.min(spent/total*100,100):0;const st=catStyle(env.category);
  const cls=spent>total?'over':pct>=80?'warn':'';
  return `<div class="bar-row"><div class="bar-label"><span><span class="dot" style="background:${st[1]};display:inline-block;margin-right:7px"></span>${esc(env.category)}</span>
   <span class="num">${fmt(spent)} / ${fmt(total)}</span></div>
   <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${cls==='over'?'var(--red)':cls==='warn'?'var(--gold)':st[1]}"></div></div></div>`;}).join('');
 const unbudgeted=Object.entries(byCat).filter(([c])=>!envs.some(e=>e.category===c)).sort((a,b)=>b[1]-a[1]);
 el.innerHTML=subHead('Category Budgets')+`
  <div class="card">
   <div class="balance-label">Total Monthly Budget</div>
   <div class="balance-hero num" style="font-size:30px">${state.budget.enabled?fmt(state.budget.total):'Not Set'}</div>
   <button class="btn btn-secondary" id="editBudgetBtn"><i class="fas fa-pen"></i> Edit Budget &amp; Envelopes</button>
  </div>
  <div class="section-head"><h3>Envelopes · ${MONTHS[now.getMonth()]}</h3></div>
  ${rows?`<div class="card">${rows}</div>`:`<div class="card empty"><div class="es-title">No Envelopes Yet</div>Add category envelopes to cap Food, Transport, Data and more.</div>`}
  ${unbudgeted.length?`<div class="section-head"><h3>Spent Without An Envelope</h3></div>
   <div class="card list-card">${unbudgeted.map(([c,a])=>{const st=catStyle(c);
    return `<div class="row"><span class="chip-icon" style="background:${st[2]};color:${st[1]}"><i class="fas ${st[0]}"></i></span>
     <span class="row-main"><span class="row-title">${esc(c)}</span></span>
     <span class="row-amt"><span class="val num">${fmt(a)}</span></span></div>`;}).join('')}</div>`:''}`;
 bindBack();$('editBudgetBtn').onclick=openBudgetModal;
}
function openBudgetModal(){
 openModal(`<div class="modal-header"><h2>Monthly Budget</h2><button class="close-x">&times;</button></div>
  <div class="form-group"><label>Total Monthly Budget</label>
   <div class="amount-wrap"><span>${CUR}</span><input type="number" id="bTotal" inputmode="decimal" placeholder="0" value="${state.budget.total||''}"></div></div>
  <div class="form-group"><label>Category Envelopes</label><div id="envList"></div>
   <button type="button" class="btn btn-secondary" id="addEnvBtn"><i class="fas fa-plus"></i> Add Envelope</button></div>
  <button class="btn btn-primary" id="saveBudgetBtn">Save Budget</button>`);
 let envs=state.budget.envelopes.map(e=>({...e}));
 function drawEnvs(){
  $('envList').innerHTML=envs.map((e,i)=>`<div style="display:grid;grid-template-columns:1fr 110px 36px;gap:8px;margin-bottom:8px">
   <input data-env-cat="${i}" list="catListB" placeholder="Category" value="${esc(e.category)}" style="background:var(--card2);border:1px solid var(--line);border-radius:11px;padding:10px">
   <input data-env-amt="${i}" type="number" inputmode="decimal" placeholder="0" value="${e.amount||''}" style="background:var(--card2);border:1px solid var(--line);border-radius:11px;padding:10px">
   <button data-env-del="${i}" class="icon-btn" style="width:36px;height:42px"><i class="fas fa-trash"></i></button></div>`).join('')
   +`<datalist id="catListB">${CATEGORIES.map(c=>`<option value="${c}">`).join('')}</datalist>`;
  modal.querySelectorAll('[data-env-cat]').forEach(inp=>inp.oninput=()=>envs[Number(inp.dataset.envCat)].category=inp.value);
  modal.querySelectorAll('[data-env-amt]').forEach(inp=>inp.oninput=()=>envs[Number(inp.dataset.envAmt)].amount=Number(inp.value)||0);
  modal.querySelectorAll('[data-env-del]').forEach(b=>b.onclick=()=>{envs.splice(Number(b.dataset.envDel),1);drawEnvs();});
 }
 drawEnvs();
 $('addEnvBtn').onclick=()=>{envs.push({category:'',amount:0});drawEnvs();};
 $('saveBudgetBtn').onclick=()=>{
  const total=Number($('bTotal').value)||0;
  state.budget={enabled:total>0,total,envelopes:envs.filter(e=>e.category.trim()&&e.amount>0)
   .map(e=>({category:e.category.trim(),amount:e.amount}))};
  saveState();closeModal();render();toast('Budget Saved');};
}
/* ---------- Savings ---------- */
function milestoneFor(goal,saved){
 if(!goal.target)return '';
 if(saved>=goal.target)return `Goal Reached — ${esc(goal.label)} is fully funded.`;
 const pct=saved/goal.target*100;
 const next=[25,50,75,100].find(p=>pct<p)||100;
 const need=Math.ceil(goal.target*next/100-saved);
 return `${fmt(need)} to ${next}% — ${esc(goal.label)}`;
}
function renderSavings(el){
 const total=savingsTotal();const now=new Date();
 const monthNet=state.savings.filter(s=>{const d=parseDate(s.date);return d&&d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth();})
  .reduce((s,x)=>s+(x.type==='deposit'?1:-1)*Number(x.amount||0),0);
 let best=null;
 state.goals.forEach(g=>{const saved=goalSaved(g);if(g.target>saved){const pct=saved/g.target;
  if(!best||pct>best.pct)best={g,saved,pct};}});
 const goalCards=state.goals.map(g=>{
  const saved=goalSaved(g);const pct=g.target?Math.min(Math.max(saved/g.target*100,0),100):0;
  const toGo=Math.max(g.target-saved,0);
  return `<button class="card goal-card" data-goal="${g.id}">
   <div class="goal-top"><span class="chip-icon" style="background:var(--terra-soft);color:var(--terra)"><i class="fas ${esc(g.icon||'fa-piggy-bank')}"></i></span>
    <span><span class="row-title" style="display:block">${esc(g.label)}</span>
    <span class="row-sub">${esc(g.note||'Savings Goal')}</span></span>
    <span class="goal-pct">${Math.round(pct)}%</span></div>
   <div class="progress"><div style="width:${pct}%;background:var(--terra)"></div></div>
   <div class="goal-nums"><span><b>${fmt(saved)}</b> Saved</span><span>${fmt(toGo)} To Go · ${fmt(g.target)}</span></div>
  </button>`;}).join('');
 const ledger=[...state.savings].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,8);
 el.innerHTML=headerHtml()+`
  <div class="card"><div class="balance-label">Total Saved</div>
   <div class="balance-hero num">${fmt(total)}</div>
   <div class="small soft">Across ${state.goals.length} Goal${state.goals.length===1?'':'s'} · ${monthNet>=0?'+':''}${fmt(monthNet)} This Month</div></div>
  <div style="height:12px"></div>
  <div class="tiles">
   <div class="tile tint-terra"><div class="lab">Saved In ${MONTHS[now.getMonth()]}</div><div class="val num">${fmt(monthNet)}</div></div>
   <div class="tile tint-gold"><div class="lab">Next Milestone</div><div style="font-weight:800;margin-top:5px">${best?milestoneFor(best.g,best.saved):'—'}</div></div>
  </div>
  <div class="section-head"><h3>Savings Goals</h3><button class="link" id="newGoalBtn">New Goal</button></div>
  ${goalCards||`<div class="card empty"><div class="es-title">No Goals Yet</div>Create your first goal — emergency fund, new laptop, anything.</div>`}
  <div class="section-head"><h3>Recent Activity</h3></div>
  ${ledger.length?`<div class="card list-card">${ledger.map(s=>{
    const dep=s.type==='deposit';const g=state.goals.find(x=>x.id===s.goalId);
    return `<button class="row" data-ledger="${s.id}">
     <span class="chip-icon" style="background:${dep?'var(--green-soft)':'var(--red-soft)'};color:${dep?'var(--green)':'var(--red)'}"><i class="fas fa-arrow-${dep?'down':'up'}"></i></span>
     <span class="row-main"><span class="row-title">${esc(s.note||(dep?'Deposit':'Withdrawal'))}</span>
     <span class="row-sub" style="display:block">${shortDate(s.date)}${g?' · '+esc(g.label):''}${s.tag?' · '+esc(s.tag):''}</span></span>
     <span class="row-amt"><span class="val num ${dep?'pos':''}">${dep?'+':'-'}${fmt(s.amount)}</span></span></button>`;}).join('')}</div>`
   :`<div class="card empty"><div class="es-title">No Savings Activity Yet</div>Your deposits and withdrawals will show here.</div>`}
  <button class="btn btn-secondary" id="withdrawBtn"><i class="fas fa-minus"></i> Record Withdrawal</button>`;
 bindHeader();
 el.querySelectorAll('[data-goal]').forEach(c=>c.onclick=()=>openGoalAddModal(c.dataset.goal));
 el.querySelectorAll('[data-ledger]').forEach(r=>r.onclick=()=>openLedgerDetail(r.dataset.ledger));
 $('newGoalBtn').onclick=()=>openGoalModal(null);
 $('withdrawBtn').onclick=()=>openSavingsModal('withdrawal',null);
}
function openGoalAddModal(goalId){
 const g=state.goals.find(x=>x.id===goalId);if(!g)return;
 const saved=goalSaved(g);const pct=g.target?Math.round(saved/g.target*100):0;
 openModal(`<div class="modal-header"><h2>${esc(g.label)}</h2><button class="close-x">&times;</button></div>
  <div class="small soft" style="margin-bottom:6px">${fmt(saved)} Saved Of ${fmt(g.target)} · ${pct}%</div>
  <div class="progress"><div style="width:${Math.min(pct,100)}%;background:var(--terra)"></div></div>
  <div class="quick-row">${[1000,5000,10000,20000].map(a=>`<button data-quick="${a}">+${CUR}${a/1000}k</button>`).join('')}</div>
  <div class="form-group"><label>Exact Amount</label>
   <div class="amount-wrap"><span>${CUR}</span><input type="number" id="gAmount" inputmode="decimal" placeholder="0"></div></div>
  <button class="btn btn-primary" id="gAddBtn">Add To Goal</button>
  <button class="btn btn-secondary" id="gEditBtn"><i class="fas fa-pen"></i> Edit Goal</button>`);
 modal.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{$('gAmount').value=b.dataset.quick;});
 $('gAddBtn').onclick=()=>{
  const amt=Number($('gAmount').value)||0;if(amt<=0){toast('Enter An Amount');return;}
  state.savings.unshift({id:uid(),date:todayISO(),type:'deposit',amount:amt,note:g.label,goalId:g.id});
  saveState();closeModal();render();toast(fmt(amt)+' Added To '+g.label);};
 $('gEditBtn').onclick=()=>openGoalModal(g);
}
function openAddToGoal(){
 if(!state.goals.length){openGoalModal(null);return;}
 if(state.goals.length===1){openGoalAddModal(state.goals[0].id);return;}
 openModal(`<div class="modal-header"><h2>Add To Goal</h2><button class="close-x">&times;</button></div>
  ${state.goals.map(g=>`<button class="row" data-pick-goal="${g.id}">
   <span class="chip-icon" style="background:var(--terra-soft);color:var(--terra)"><i class="fas ${esc(g.icon||'fa-piggy-bank')}"></i></span>
   <span class="row-main"><span class="row-title">${esc(g.label)}</span></span>
   <span class="row-amt"><span class="val num">${fmt(goalSaved(g))}</span></span></button>`).join('')}`);
 modal.querySelectorAll('[data-pick-goal]').forEach(b=>b.onclick=()=>openGoalAddModal(b.dataset.pickGoal));
}
function openGoalModal(goal){
 const g=goal||{id:uid(),label:'',target:'',note:'',icon:'fa-piggy-bank'};
 const icons=['fa-piggy-bank','fa-shield-halved','fa-laptop','fa-book','fa-plane','fa-car','fa-house','fa-graduation-cap'];
 openModal(`<div class="modal-header"><h2>${goal?'Edit Goal':'New Goal'}</h2><button class="close-x">&times;</button></div>
  <div class="form-group"><label>Goal Name</label><input id="goalLabel" placeholder="E.g. Emergency Fund" maxlength="40" value="${esc(g.label)}"></div>
  <div class="form-group"><label>Note (Optional)</label><input id="goalNote" placeholder="E.g. Three Months Of Breathing Room" maxlength="60" value="${esc(g.note||'')}"></div>
  <div class="form-group"><label>Target Amount</label>
   <div class="amount-wrap"><span>${CUR}</span><input type="number" id="goalTarget" inputmode="decimal" placeholder="0" value="${g.target||''}"></div></div>
  <div class="form-group"><label>Icon</label><div class="chip-row" id="goalIcons">
   ${icons.map(ic=>`<button type="button" class="chip ${g.icon===ic?'active':''}" data-icon="${ic}"><i class="fas ${ic}"></i></button>`).join('')}</div></div>
  <button class="btn btn-primary" id="saveGoalBtn">${goal?'Save Goal':'Create Goal'}</button>
  ${goal?'<button class="btn btn-danger" id="deleteGoalBtn">Delete Goal</button>':''}`);
 let icon=g.icon||'fa-piggy-bank';
 modal.querySelectorAll('[data-icon]').forEach(b=>b.onclick=()=>{icon=b.dataset.icon;
  modal.querySelectorAll('[data-icon]').forEach(x=>x.classList.toggle('active',x===b));});
 $('saveGoalBtn').onclick=()=>{
  const label=$('goalLabel').value.trim(),target=Number($('goalTarget').value)||0;
  if(!label||target<=0){toast('Add A Name And Target');return;}
  const data={id:g.id,label,target,note:$('goalNote').value.trim(),icon};
  const i=state.goals.findIndex(x=>x.id===g.id);
  if(i>=0)state.goals[i]=data;else state.goals.push(data);
  saveState();closeModal();render();toast('Goal Saved');};
 const del=$('deleteGoalBtn');
 if(del)del.onclick=()=>{if(!confirm('Delete this goal? Saved money stays in your ledger.'))return;
  state.goals=state.goals.filter(x=>x.id!==g.id);saveState();closeModal();render();toast('Goal Deleted');};
}
function openSavingsModal(type,goalId){
 const dep=type==='deposit';let tag=null;
 openModal(`<div class="modal-header"><h2>${dep?'Add Deposit':'Record Withdrawal'}</h2><button class="close-x">&times;</button></div>
  <div class="form-group"><label>Amount</label>
   <div class="amount-wrap"><span>${CUR}</span><input type="number" id="sAmount" inputmode="decimal" placeholder="0"></div></div>
  ${dep?`<div class="quick-row">${[1000,5000,10000,20000].map(a=>`<button data-quick="${a}">${CUR}${a/1000}k</button>`).join('')}</div>`:''}
  <div class="form-group"><label>Note (Optional)</label><input id="sNote" maxlength="120" placeholder="${dep?'E.g. Monthly Savings':'What Did You Use It For?'}"></div>
  ${!dep?`<div class="form-group"><label>Reason (Optional)</label><div class="chip-row" id="tagRow">
   ${['Emergency','Planned','Temptation','Other'].map(t=>`<button type="button" class="chip" data-tag="${t}">${t}</button>`).join('')}</div></div>`:''}
  <div class="form-group"><label>Date</label><input type="date" id="sDate" value="${todayISO()}"></div>
  <button class="btn btn-primary" id="sSaveBtn">${dep?'Add Deposit':'Record Withdrawal'}</button>`);
 modal.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{$('sAmount').value=b.dataset.quick;});
 modal.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>{tag=tag===b.dataset.tag?null:b.dataset.tag;
  modal.querySelectorAll('[data-tag]').forEach(x=>x.classList.toggle('active',x.dataset.tag===tag));});
 $('sSaveBtn').onclick=()=>{
  const amt=Number($('sAmount').value)||0;if(amt<=0){toast('Enter An Amount');return;}
  const data={id:uid(),date:$('sDate').value||todayISO(),type,amount:amt,note:$('sNote').value.trim()};
  if(goalId)data.goalId=goalId;if(!dep&&tag)data.tag=tag;
  state.savings.unshift(data);saveState();closeModal();render();
  toast(dep?'Deposit Added':'Withdrawal Recorded');};
}
function openLedgerDetail(id){
 const s=state.savings.find(x=>x.id===id);if(!s)return;const dep=s.type==='deposit';
 const g=state.goals.find(x=>x.id===s.goalId);
 openModal(`<div class="modal-header"><h2>${dep?'Deposit':'Withdrawal'}</h2><button class="close-x">&times;</button></div>
  <div class="detail-kv"><span class="kv-label">Amount</span><span class="kv-val num" style="color:${dep?'var(--green)':'var(--red)'}">${dep?'+':'-'}${fmtC(s.amount)}</span></div>
  <div class="detail-kv"><span class="kv-label">Date</span><span class="kv-val">${niceDate(s.date)}</span></div>
  <div class="detail-kv"><span class="kv-label">Note</span><span class="kv-val">${esc(s.note||'—')}</span></div>
  ${g?`<div class="detail-kv"><span class="kv-label">Goal</span><span class="kv-val">${esc(g.label)}</span></div>`:''}
  ${s.tag?`<div class="detail-kv"><span class="kv-label">Reason</span><span class="kv-val">${esc(s.tag)}</span></div>`:''}
  ${ui.viewOnly?'':'<button class="btn btn-danger" id="ldDeleteBtn">Delete</button>'}`);
 const del=$('ldDeleteBtn');
 if(del)del.onclick=()=>{const i=state.savings.findIndex(x=>x.id===id);const removed=state.savings[i];
  state.savings.splice(i,1);saveState();closeModal();render();
  toast('Savings Entry Deleted','Undo',()=>{state.savings.splice(i,0,removed);saveState();render();});};
}
/* ---------- Entry add/edit/detail ---------- */
function openEntryModal(entry,presetType){
 const editing=!!entry;
 const e=entry?{...entry}:{id:uid(),date:todayISO(),type:presetType||'Expense',category:'',description:'',amount:'',recurring:false};
 const cats=[...new Set([...CATEGORIES,...state.entries.map(x=>x.category).filter(Boolean)])];
 const templates=[...new Set(state.entries.filter(x=>x.recurring)
  .map(x=>x.category+'|'+x.description+'|'+x.amount+'|'+x.type))]
  .map(k=>{const[a,b,c,d]=k.split('|');return{category:a,description:b,amount:Number(c),type:d};});
 openModal(`<div class="modal-header"><h2>${editing?'Edit Entry':'Add '+(e.type==='Income'?'Income':'Expense')}</h2><button class="close-x">&times;</button></div>
  ${templates.length&&!editing?`<div class="form-group"><label>Recurring Templates</label><div class="chip-row">
   ${templates.map((t,i)=>`<button type="button" class="chip" data-chip="${i}">${esc(t.category||t.description||'Entry')} · ${fmt(t.amount)}</button>`).join('')}</div></div>`:''}
  <div class="seg-control" id="typeSeg">
   <button type="button" data-type="Expense" class="${e.type==='Expense'?'active':''}">Expense</button>
   <button type="button" data-type="Income" class="${e.type==='Income'?'active':''}">Income</button></div>
  <div class="form-group"><label>Amount</label>
   <div class="amount-wrap"><span>${CUR}</span><input type="number" id="eAmount" inputmode="decimal" placeholder="0" value="${e.amount||''}"></div></div>
  <div class="form-group"><label>Category</label>
   <input id="eCategory" list="catList" placeholder="E.g. Food" maxlength="40" value="${esc(e.category)}">
   <datalist id="catList">${cats.map(c=>`<option value="${esc(c)}">`).join('')}</datalist></div>
  <div class="form-group"><label>Description (Optional)</label>
   <input id="eDescription" placeholder="What Was This For?" maxlength="120" value="${esc(e.description)}"></div>
  <div class="form-group"><label>Date</label><input type="date" id="eDate" value="${e.date}"></div>
  <div class="set-row" style="padding:4px 0 12px"><span>Recurring Template</span>
   <span class="spacer"></span><label class="switch"><input type="checkbox" id="eRecurring" ${e.recurring?'checked':''}><span class="switch-track"></span></label></div>
  <button class="btn btn-primary" id="eSaveBtn">${editing?'Save Changes':'Add Entry'}</button>
  ${editing?'<button class="btn btn-danger" id="eDeleteBtn">Delete Entry</button>':''}`);
 function setType(t){e.type=t;modal.querySelectorAll('#typeSeg button')
  .forEach(b=>b.classList.toggle('active',b.dataset.type===t));}
 modal.querySelectorAll('#typeSeg button').forEach(b=>b.onclick=()=>setType(b.dataset.type));
 modal.querySelectorAll('[data-chip]').forEach(ch=>ch.onclick=()=>{
  const t=templates[Number(ch.dataset.chip)];
  $('eAmount').value=t.amount;$('eCategory').value=t.category;$('eDescription').value=t.description;setType(t.type);});
 $('eSaveBtn').onclick=()=>{
  const amount=Number($('eAmount').value)||0;if(amount<=0){toast('Enter An Amount');return;}
  const data={id:e.id,date:$('eDate').value||todayISO(),type:e.type,
   category:$('eCategory').value.trim(),description:$('eDescription').value.trim(),
   amount,recurring:$('eRecurring').checked};
  if(editing){const i=state.entries.findIndex(x=>x.id===e.id);if(i>=0)state.entries[i]={...state.entries[i],...data};}
  else state.entries.unshift(data);
  saveState();closeModal();render();toast(editing?'Entry Updated':'Entry Added');};
 const del=$('eDeleteBtn');
 if(del)del.onclick=()=>{deleteEntry(e.id);closeModal();};
}
function openEntryDetail(id){
 const e=state.entries.find(x=>x.id===id);if(!e)return;const inc=e.type==='Income';
 openModal(`<div class="modal-header"><h2>${esc(e.description||e.category||e.type)}</h2><button class="close-x">&times;</button></div>
  <div class="detail-kv"><span class="kv-label">Type</span><span class="kv-val">${esc(e.type)}</span></div>
  <div class="detail-kv"><span class="kv-label">Amount</span><span class="kv-val num" style="color:${inc?'var(--green)':'var(--red)'}">${inc?'+':'-'}${fmtC(e.amount)}</span></div>
  <div class="detail-kv"><span class="kv-label">Date</span><span class="kv-val">${niceDate(e.date)}</span></div>
  ${e.category?`<div class="detail-kv"><span class="kv-label">Category</span><span class="kv-val">${esc(e.category)}</span></div>`:''}
  ${e.description?`<div class="detail-kv"><span class="kv-label">Description</span><span class="kv-val">${esc(e.description)}</span></div>`:''}
  <div class="detail-kv"><span class="kv-label">Recurring</span><span class="kv-val">${e.recurring?'Yes':'No'}</span></div>
  ${ui.viewOnly?'':'<button class="btn btn-primary" id="dEditBtn">Edit</button><button class="btn btn-danger" id="dDeleteBtn">Delete</button>'}`);
 if(!ui.viewOnly){$('dEditBtn').onclick=()=>openEntryModal(e);
  $('dDeleteBtn').onclick=()=>{deleteEntry(e.id);closeModal();};}
}
function deleteEntry(id){
 const i=state.entries.findIndex(x=>x.id===id);if(i<0)return;
 const removed=state.entries[i];state.entries.splice(i,1);saveState();render();
 toast('Entry Deleted','Undo',()=>{state.entries.splice(i,0,removed);saveState();render();});
}
function openRecurringModal(){
 const templates=[...new Set(state.entries.filter(x=>x.recurring)
  .map(x=>x.category+'|'+x.description+'|'+x.amount+'|'+x.type))]
  .map(k=>{const[a,b,c,d]=k.split('|');return{category:a,description:b,amount:Number(c),type:d};});
 const now=new Date();
 const added=new Set(monthEntries(now.getFullYear(),now.getMonth()).filter(x=>x.recurring)
  .map(x=>x.category+'|'+x.description+'|'+x.amount+'|'+x.type));
 const pending=templates.filter(t=>!added.has(t.category+'|'+t.description+'|'+t.amount+'|'+t.type));
 openModal(`<div class="modal-header"><h2>Recurring</h2><button class="close-x">&times;</button></div>
  ${!templates.length?'<div class="empty">No recurring templates yet. Toggle “Recurring Template” when adding an entry.</div>'
  :`<div class="form-group"><label>Ready To Add This Month</label>
    ${pending.length?`<div class="chip-row">${pending.map((t,i)=>`<button class="chip" data-add="${i}">${esc(t.category||t.description||'Entry')} · ${fmt(t.amount)} +</button>`).join('')}</div>`
     :'<div class="small soft">All recurring entries already added this month.</div>'}</div>
    <div class="form-group"><label>All Recurring Templates</label>
    ${templates.map(t=>`<div class="detail-kv"><span class="kv-label">${esc(t.category||'—')} · ${esc(t.description||t.type)}</span><span class="kv-val num">${fmt(t.amount)}</span></div>`).join('')}</div>`}`);
 modal.querySelectorAll('[data-add]').forEach(ch=>ch.onclick=()=>{
  const t=pending[Number(ch.dataset.add)];
  state.entries.unshift({id:uid(),date:todayISO(),type:t.type,category:t.category,description:t.description,amount:t.amount,recurring:true});
  saveState();closeModal();render();toast('Added From Recurring');});
}
/* ---------- Stats / subscriptions / recap ---------- */
function normKey(s){return String(s||'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();}
function detectSubscriptions(){
 const groups={};
 state.entries.filter(e=>e.type==='Expense').forEach(e=>{
  const key=normKey(e.description||e.category);if(!key)return;
  (groups[key]=groups[key]||[]).push(e);});
 const subs=[];
 Object.entries(groups).forEach(([key,list])=>{
  const byAmount={};
  list.forEach(e=>{const a=Math.round(Number(e.amount)||0);(byAmount[a]=byAmount[a]||[]).push(e);});
  Object.entries(byAmount).forEach(([amt,items])=>{
   const months=new Set(items.map(e=>(e.date||'').slice(0,7)));
   const recurring=items.some(e=>e.recurring);
   if(months.size>=2||(recurring&&items.length>=1&&/spotify|netflix|chow|subscription|premium|dstv|gotv|showmax|apple|google|icloud/i.test(key))){
    const sorted=[...items].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    const override=state.subs[key]||{};
    if(override.dismissed)return;
    subs.push({key,name:titleCase(sorted[0].description||sorted[0].category||key),
     amount:override.amount||Number(amt),detectedAmount:Number(amt),
     last:sorted[0].date,count:items.length,due:override.due||''});
   }});
 });
 return subs.sort((a,b)=>b.amount-a.amount);
}
function renewText(sub){
 let due=sub.due?parseDate(sub.due):null;
 if(!due&&sub.last){due=parseDate(sub.last);if(due){due.setMonth(due.getMonth()+1);
  const t=new Date();t.setHours(0,0,0,0);while(due<t)due.setMonth(due.getMonth()+1);}}
 if(!due)return 'Set A Due Date';
 const t=new Date();t.setHours(0,0,0,0);
 const days=Math.round((due-t)/86400000);
 const label=due.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
 return `Renews ${label} · ${days===0?'Today':days===1?'In 1 Day':'In '+days+' Days'}`;
}
function savingStreakWeeks(){
 if(!state.savings.length)return 0;
 const weeks=new Set(state.savings.filter(s=>s.type==='deposit').map(s=>{
  const d=parseDate(s.date);if(!d)return null;
  const monday=new Date(d);monday.setDate(d.getDate()-((d.getDay()+6)%7));
  return todayISO(monday);}).filter(Boolean));
 let streak=0;const cursor=new Date();cursor.setDate(cursor.getDate()-((cursor.getDay()+6)%7));
 if(!weeks.has(todayISO(cursor)))cursor.setDate(cursor.getDate()-7);
 while(weeks.has(todayISO(cursor))){streak++;cursor.setDate(cursor.getDate()-7);}
 return streak;
}
function renderStats(el){
 const now=new Date();const month=monthEntries(now.getFullYear(),now.getMonth());
 const spent=sumType(month,'Expense'),earned=sumType(month,'Income');
 const byCat={};month.filter(e=>e.type==='Expense').forEach(e=>{const k=e.category||'Uncategorized';byCat[k]=(byCat[k]||0)+Number(e.amount||0);});
 const cats=Object.entries(byCat).sort((a,b)=>b[1]-a[1]);
 const maxCat=cats.length?cats[0][1]:1;
 const subs=detectSubscriptions();
 const subMonthly=subs.reduce((s,x)=>s+x.amount,0);
 const savedMonth=state.savings.filter(s=>{const d=parseDate(s.date);return d&&d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth();})
  .reduce((s,x)=>s+(x.type==='deposit'?1:-1)*Number(x.amount||0),0);
 el.innerHTML=headerHtml()+`
  <div class="tiles">
   <div class="tile tint-blue"><div class="lab">Spent In ${MONTHS[now.getMonth()]}</div><div class="val num">${fmt(spent)}</div></div>
   <div class="tile tint-terra"><div class="lab">Saved In ${MONTHS[now.getMonth()]}</div><div class="val num">${fmt(savedMonth)}</div></div>
   <div class="tile"><div class="lab">Money In</div><div class="val num">${fmt(earned)}</div></div>
   <div class="tile tint-gold"><div class="lab">Saving Streak</div><div class="val num">${savingStreakWeeks()} Week${savingStreakWeeks()===1?'':'s'}</div></div>
  </div>
  <div class="section-head"><h3>Spending By Category</h3></div>
  ${cats.length?`<div class="card">${cats.map(([c,a])=>{const st=catStyle(c);
   return `<div class="bar-row"><div class="bar-label"><span>${esc(c)} · ${spent?Math.round(a/spent*100):0}%</span><span class="num">${fmt(a)}</span></div>
    <div class="bar-track"><div class="bar-fill" style="width:${a/maxCat*100}%;background:${st[1]}"></div></div></div>`;}).join('')}</div>`
   :`<div class="card empty"><div class="es-title">No Spending Yet This Month</div>Categories will appear here as you log expenses.</div>`}
  <div class="section-head"><h3>Subscriptions</h3><span class="small muted num">${fmt(subMonthly)}/Month</span></div>
  <div class="card">
   <div class="small soft" style="margin-bottom:6px">Recurring same-amount debits, flagged so nothing renews quietly behind your back. Tap one to set its amount and due date.</div>
   ${subs.length?subs.map(s=>`<button class="row" data-sub="${esc(s.key)}" style="align-items:flex-start">
     <span class="chip-icon" style="background:rgba(6,182,212,.13);color:#06b6d4"><i class="fas fa-repeat"></i></span>
     <span class="row-main"><span class="row-title">${esc(s.name)}</span>
      <span class="renew-line" style="display:block">${renewText(s)} · Seen ${s.count} Time${s.count===1?'':'s'}</span>
      <span class="flag-pill">Flagged For Review</span></span>
     <span class="row-amt"><span class="val num">${fmt(s.amount)}</span><span class="when" style="display:block">Per Month</span></span></button>`).join('')
    :'<div class="empty"><div class="es-title">No Subscriptions Detected</div>Recurring debits will be flagged here automatically.</div>'}
   ${subs.length?`<div class="small muted" style="margin-top:10px">That is <span class="num">${fmt(subMonthly*12)}</span> a year across ${subs.length} subscription${subs.length===1?'':'s'}.</div>`:''}
  </div>
  <div class="section-head"><h3>Month-End Recap</h3></div>
  <div class="card"><div class="small soft">A clean summary card for ${MONTHS[now.getMonth()]} — total spent, biggest category, saved, budget left and your streak.</div>
   <button class="btn btn-primary" id="recapBtn"><i class="fas fa-image"></i> Download Recap Image</button></div>`;
 bindHeader();
 el.querySelectorAll('[data-sub]').forEach(b=>b.onclick=()=>openSubModal(b.dataset.sub));
 $('recapBtn').onclick=downloadRecap;
}
function openSubModal(key){
 const sub=detectSubscriptions().find(s=>s.key===key);if(!sub)return;
 openModal(`<div class="modal-header"><h2>${esc(sub.name)}</h2><button class="close-x">&times;</button></div>
  <div class="small soft" style="margin-bottom:14px">Detected at ${fmt(sub.detectedAmount)} · Last charged ${niceDate(sub.last)}. Adjust if your actual share or renewal date differs.</div>
  <div class="form-group"><label>Amount You Pay</label>
   <div class="amount-wrap"><span>${CUR}</span><input type="number" id="subAmount" inputmode="decimal" value="${sub.amount}"></div></div>
  <div class="form-group"><label>Next Due Date</label><input type="date" id="subDue" value="${esc(sub.due||'')}"></div>
  <button class="btn btn-primary" id="subSaveBtn">Save Subscription</button>
  <button class="btn btn-danger" id="subDismissBtn">Not A Subscription</button>`);
 $('subSaveBtn').onclick=()=>{
  state.subs[key]={amount:Number($('subAmount').value)||sub.amount,due:$('subDue').value||''};
  saveState();closeModal();render();toast('Subscription Saved');};
 $('subDismissBtn').onclick=()=>{state.subs[key]={dismissed:true};
  saveState();closeModal();render();toast('Subscription Dismissed');};
}
function downloadRecap(){
 const now=new Date();const month=monthEntries(now.getFullYear(),now.getMonth());
 const spent=sumType(month,'Expense');
 const byCat={};month.filter(e=>e.type==='Expense').forEach(e=>{const k=e.category||'Uncategorized';byCat[k]=(byCat[k]||0)+Number(e.amount||0);});
 const top=Object.entries(byCat).sort((a,b)=>b[1]-a[1])[0]||['—',0];
 const saved=state.savings.filter(s=>{const d=parseDate(s.date);return d&&d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth();})
  .reduce((s,x)=>s+(x.type==='deposit'?1:-1)*Number(x.amount||0),0);
 const left=state.budget.enabled?state.budget.total-spent:null;
 const name=state.displayName||'My';
 const c=document.createElement('canvas');c.width=1080;c.height=1250;
 const x=c.getContext('2d');
 x.fillStyle='#e8f0fb';x.fillRect(0,0,1080,1250);
 x.fillStyle='#ffffff';roundRect(x,60,60,960,1130,48);x.fill();
 x.fillStyle='#1f5fa8';x.font='700 34px "Plus Jakarta Sans",sans-serif';
 x.fillText(('CJAYBUDGETS · '+MONTHS[now.getMonth()]+' RECAP').toUpperCase(),120,170);
 x.fillStyle='#12151f';x.font='800 76px "Plus Jakarta Sans",sans-serif';
 x.fillText(name+"'s "+MONTHS[now.getMonth()]+',',120,270);
 x.fillText('Wrapped',120,360);
 x.font='700 110px "IBM Plex Sans",sans-serif';x.fillText(fmt(spent),120,530);
 x.fillStyle='#8a8f9c';x.font='600 36px "Plus Jakarta Sans",sans-serif';
 x.fillText('Spent In '+MONTHS[now.getMonth()],120,590);
 const rows=[['Biggest Category',top[0]+' · '+fmt(top[1])],
  ['Saved This Month',fmt(saved)],
  ['Budget Left',left===null?'No Budget Set':fmt(left)+' of '+fmt(state.budget.total)],
  ['Saving Streak',savingStreakWeeks()+' Weeks']];
 let yy=700;
 rows.forEach(([lab,val])=>{
  x.strokeStyle='#e3e8ef';x.lineWidth=2;x.beginPath();x.moveTo(120,yy-52);x.lineTo(960,yy-52);x.stroke();
  x.fillStyle='#8a8f9c';x.font='600 36px "Plus Jakarta Sans",sans-serif';x.fillText(lab,120,yy);
  x.fillStyle='#12151f';x.font='700 40px "IBM Plex Sans",sans-serif';
  x.textAlign='right';x.fillText(val,960,yy);x.textAlign='left';yy+=115;});
 const a=document.createElement('a');
 a.download='cjaybudgets-'+MONTHS[now.getMonth()].toLowerCase()+'-recap.png';
 a.href=c.toDataURL('image/png');a.click();
 toast('Recap Downloaded');
}
function roundRect(x,px,py,w,h,r){x.beginPath();x.moveTo(px+r,py);
 x.arcTo(px+w,py,px+w,py+h,r);x.arcTo(px+w,py+h,px,py+h,r);
 x.arcTo(px,py+h,px,py,r);x.arcTo(px,py,px+w,py,r);x.closePath();}
/* ---------- Statement import ---------- */
const KEYWORD_RULES=[
 [/chicken republic|kfc|dominos|pizza|restaurant|eatery|food|kitchen|shawarma|suya|bukka|cafe|coffee/i,'Food'],
 [/uber|bolt|keke|transport|fuel|petrol|filling|nnpc|total energies/i,'Transport'],
 [/mtn|airtel|glo|9mobile|data|airtime|recharge|vtpass/i,'Data & Airtime'],
 [/spotify|netflix|chowdeck|chowpass|dstv|gotv|showmax|youtube premium|apple\.com|google play|icloud/i,'Subscriptions'],
 [/pharmacy|hospital|clinic|medical|health/i,'Health'],
 [/school|tuition|exam|bookshop|stationery/i,'School'],
 [/jumia|konga|shoprite|market|store|supermarket/i,'Shopping'],
 [/salary|allowance|stipend|credit alert|transfer from/i,'Income']];
function merchantKey(desc){
 return normKey(desc).replace(/\b(pos|transfer|trf|send|received|from|to|payment|purchase|debit|credit|ref|txn|agent|terminal|opay|gtb|gtbank|access|uba|firstbank|zenith|kuda|palmpay|moniepoint)\b/g,' ')
  .replace(/\d+/g,' ').replace(/\s+/g,' ').trim().split(' ').slice(0,4).join(' ');
}
function parseCSV(text){
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];
  if(quoted){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=ch;}
  else if(ch==='"')quoted=true;
  else if(ch===','){row.push(cell);cell='';}
  else if(ch==='\n'){row.push(cell);rows.push(row);row=[];cell='';}
  else if(ch!=='\r')cell+=ch;}
 if(cell||row.length){row.push(cell);rows.push(row);}
 return rows.filter(r=>r.some(c=>String(c).trim()));
}
function parseAmount(s){
 if(s==null)return NaN;
 const clean=String(s).replace(/[₦,\s]/g,'').replace(/^\((.*)\)$/,'-$1');
 const v=parseFloat(clean);return isNaN(v)?NaN:v;
}
function parseStmtDate(s){
 if(!s)return null;const raw=String(s).trim();
 let m=raw.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
 if(m)return{date:`${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}`,hour:extractHour(raw)};
 m=raw.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
 if(m){let y=Number(m[3]);if(y<100)y+=2000;
  return{date:`${y}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`,hour:extractHour(raw)};}
 m=raw.match(/(\d{1,2})[\s\-](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s\-](\d{2,4})/i);
 if(m){const mon=MONTHS.findIndex(x=>x.toLowerCase().startsWith(m[2].toLowerCase()))+1;
  let y=Number(m[3]);if(y<100)y+=2000;
  return{date:`${y}-${String(mon).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`,hour:extractHour(raw)};}
 const d=new Date(raw);
 if(!isNaN(d))return{date:todayISO(d),hour:d.getHours()};
 return null;
}
function extractHour(s){const m=String(s).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
 if(!m)return null;let h=Number(m[1]);
 if(m[3]){const ap=m[3].toLowerCase();if(ap==='pm'&&h<12)h+=12;if(ap==='am'&&h===12)h=0;}
 return h;}
function rowsFromCSV(text){
 const grid=parseCSV(text);if(grid.length<2)return[];
 let headerIdx=grid.findIndex(r=>r.some(c=>/date/i.test(c))&&r.some(c=>/amount|debit|credit|narration|description/i.test(c)));
 let cols={date:0,desc:1,debit:-1,credit:-1,amount:-1};
 if(headerIdx>=0){
  grid[headerIdx].forEach((c,i)=>{const h=String(c).toLowerCase();
   if(/date/.test(h))cols.date=i;
   else if(/narration|description|details|remark/.test(h))cols.desc=i;
   else if(/debit|withdrawal|money out/.test(h))cols.debit=i;
   else if(/credit|deposit|money in/.test(h))cols.credit=i;
   else if(/amount/.test(h))cols.amount=i;});
 }else headerIdx=-1;
 const out=[];
 for(let i=headerIdx+1;i<grid.length;i++){
  const r=grid[i];const d=parseStmtDate(r[cols.date]);if(!d)continue;
  const desc=String(r[cols.desc]||'').trim();if(!desc)continue;
  let amount=NaN,type='Expense';
  const debit=cols.debit>=0?parseAmount(r[cols.debit]):NaN;
  const credit=cols.credit>=0?parseAmount(r[cols.credit]):NaN;
  if(!isNaN(credit)&&credit>0){amount=credit;type='Income';}
  else if(!isNaN(debit)&&debit!==0){amount=Math.abs(debit);type='Expense';}
  else if(cols.amount>=0){const a=parseAmount(r[cols.amount]);
   if(isNaN(a)||a===0)continue;amount=Math.abs(a);type=a<0?'Expense':'Income';}
  else continue;
  if(isNaN(amount)||amount<=0)continue;
  out.push({date:d.date,hour:d.hour,description:desc,amount,type});
 }
 return out;
}
function cashChargeSplit(amount,desc){
 /* Round cash + fixed agent charge: 2100 = 2000+100, 5100 = 5000+100,
    above 5000 charge ~200, from 10000 ~300 (varies by location). */
 const tiers=[[100,1000,5000],[200,5001,9999],[300,10000,Infinity]];
 for(const[charge,min,max]of tiers){
  const cash=amount-charge;
  if(cash>=min&&cash<=max&&cash%500===0&&amount%100===0&&cash>=1000){
   if(/pos|agent|withdraw|cash|atm/i.test(desc)||amount%1000===100||amount%1000===200||amount%1000===300)
    return{cash,charge};
  }}
 return null;
}
function categoriseImport(rows){
 const existingKeys=new Set(state.entries.map(e=>e.date+'|'+Math.round(Number(e.amount)||0)+'|'+normKey(e.description)));
 const existingTxn=new Set(state.entries.map(e=>e.txnId).filter(Boolean));
 const seen=new Set();const seenTxn=new Set();
 /* PalmPay CashBox: Auto Save debits + paired self-credits are internal
    movements, not spending/income. Ignore entirely (counted for transparency). */
 const isCashBoxSave=r=>/cashbox\s+auto\s*save/i.test(r.description);
 const nameTokens=t=>String(t||'').toUpperCase().replace(/[^A-Z ]/g,' ').split(/\s+/).filter(w=>w.length>2);
 const selfTokens=new Set([...nameTokens(rows.statementName),...nameTokens(state.displayName)]);
 const isSelfCredit=r=>{if(r.type!=='Income')return false;
  const m=r.description.match(/^received from\s+(.+)$/i);if(!m)return false;
  const toks=nameTokens(m[1]);if(!toks.length||!selfTokens.size)return false;
  const hits=toks.filter(t=>selfTokens.has(t)).length;
  return hits>=Math.min(2,toks.length)&&hits>=Math.ceil(toks.length/2);};
 const isMicroCredit=r=>r.type==='Income'&&
  /(cashbox|interest|cash\s*back|reward|bonus|promo)/i.test(r.description)&&
  !/^(received from|send to)\b/i.test(r.description);
 const internal=rows.filter(r=>isCashBoxSave(r)||isSelfCredit(r)||isMicroCredit(r));
 rows=rows.filter(r=>!internal.includes(r));
 ui.importIgnored=internal.length;
 /* Recurring-transfer pattern: same recipient, repeated, similar amounts/times */
 const byMerchant={};
 rows.forEach(r=>{const k=merchantKey(r.description);(byMerchant[k]=byMerchant[k]||[]).push(r);});
 return rows.map(r=>{
  const dupKey=r.date+'|'+Math.round(r.amount)+'|'+normKey(r.description);
  const isDup=r.txnId?(existingTxn.has(r.txnId)||seenTxn.has(r.txnId))
                      :(existingKeys.has(dupKey)||seen.has(dupKey));
  seen.add(dupKey);if(r.txnId)seenTxn.add(r.txnId);
  let category='Other',reason='review',why='No clear match — pick a category.',split=null;
  const mk=merchantKey(r.description);
  const learned=state.rules.find(rule=>rule.key&&mk.includes(rule.key));
  if(r.type==='Income'){category='Income';reason='confident';
   why='Money coming in.';}
  else if(learned){category=learned.category;reason='confident';why='Learned rule: “'+learned.key+'” → '+learned.category+'.';}
  else{
   const splitTry=cashChargeSplit(r.amount,r.description);
   const isPos=/pos|agent|withdraw|cash out|atm/i.test(r.description);
   if(splitTry&&(isPos||r.amount%1000!==0)){
    category='Cash Out';reason='guess';split=splitTry;
    why=`Looks like ${fmt(splitTry.cash)} cash + ${fmt(splitTry.charge)} agent charge. Split into Cash Out + Fees.`;
   }else{
    const kw=KEYWORD_RULES.find(([re])=>re.test(r.description));
    if(kw){category=kw[1];reason='confident';why='Matched a known merchant keyword.';}
    else if(isPos){category='Cash Out';reason='review';
     why='POS debit — could be a purchase or cash withdrawal. Check before confirming.';}
    else if(/transfer|trf|^send to\b|^received from\b/i.test(r.description)){
     const peers=byMerchant[mk]||[];
     const similar=peers.filter(p=>Math.abs(p.amount-r.amount)<=Math.max(500,r.amount*.4));
     const hours=peers.map(p=>p.hour).filter(h=>h!=null);
     const lunchy=hours.filter(h=>h>=11&&h<=16).length>=2;
     if(peers.length>=3&&similar.length>=3){
      category='Food';reason='guess';
      why=`${peers.length} transfers to the same person${lunchy?' around lunchtime':''} — likely a small food vendor without a business account. Confirm and I will learn it.`;
     }else{category='Transfer';reason='review';why='Transfer with no clear pattern yet.';}
    }
   }
  }
  if(isDup){reason='duplicate';why='Already in your entries (same date, amount and narration).';}
  return{...r,category,reason,why,split,include:!isDup,originalCategory:category};
 });
}

/* ---------- PDF statement import (PalmPay layout + generic fallback) ---------- */
const PDFJS_URL='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const PDFJS_WORKER='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
let pdfJsPromise=null;
function loadPdfJs(){
 if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
 if(pdfJsPromise)return pdfJsPromise;
 pdfJsPromise=new Promise((resolve,reject)=>{
  const sc=document.createElement('script');sc.src=PDFJS_URL;
  sc.onload=()=>{if(window.pdfjsLib){window.pdfjsLib.GlobalWorkerOptions.workerSrc=PDFJS_WORKER;resolve(window.pdfjsLib);}
   else reject(new Error('pdf.js failed to initialise'));};
  sc.onerror=()=>reject(new Error('Could not load the PDF reader — check your connection and try again.'));
  document.head.appendChild(sc);});
 return pdfJsPromise;
}
/* items: [{str,x,y}] with y measured from page top. Returns import rows. */
function rowsFromPdfItems(pages){
 const rows=[];
 /* Account-holder name from statement header (for self-transfer detection) */
 try{const first=(pages[0]||[]).filter(it=>it.str&&String(it.str).trim());
  const nameLab=first.find(it=>/^name$/i.test(it.str.trim()));
  if(nameLab){const parts=first.filter(it=>it.x>nameLab.x+20&&Math.abs(it.y-nameLab.y)<=26&&/^[A-Za-z][A-Za-z .'-]*$/.test(it.str.trim()))
   .sort((a,b)=>a.y-b.y||a.x-b.x).map(it=>it.str.trim());
   if(parts.length)rows.statementName=parts.join(' ');}}catch(e){}
 pages.forEach(items=>{
  const clean=items.filter(it=>it.str&&String(it.str).trim());
  if(!clean.length)return;
  /* Column positions from the table header when present (PalmPay layout) */
  let detailX=null,moneyInX=null,headerY=-Infinity;
  clean.forEach(it=>{
   if(/^transaction$/i.test(it.str.trim())&&it.x>100&&it.x<300&&(detailX==null||it.x<detailX)){detailX=it.x;headerY=Math.max(headerY,it.y);}
   if(/^money$/i.test(it.str.trim())&&it.x>200&&moneyInX==null)moneyInX=it.x;
  });
  if(detailX==null)detailX=120;
  if(moneyInX==null)moneyInX=detailX+110;
  /* Group items into lines by y */
  const lines=[];
  clean.slice().sort((a,b)=>a.y-b.y||a.x-b.x).forEach(it=>{
   const line=lines.find(l=>Math.abs(l.y-it.y)<=3);
   if(line){line.items.push(it);}else lines.push({y:it.y,items:[it]});
  });
  lines.forEach(l=>{l.items.sort((a,b)=>a.x-b.x);
   l.text=l.items.map(i=>i.str.trim()).join(' ');});
  const dateRe=/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)/i;
  const amtRe=/([+-])\s?([\d,]+\.\d{2})/;
  const anchors=[];
  lines.forEach(l=>{
   const dm=l.text.match(dateRe),am=l.text.match(amtRe);
   if(!dm||!am||l.y<=headerY)return;
   let hour=Number(dm[4]);const ap=dm[7].toUpperCase();
   if(ap==='PM'&&hour<12)hour+=12;if(ap==='AM'&&hour===12)hour=0;
   const amount=parseFloat(am[2].replace(/,/g,''));
   if(!(amount>0))return;
   const txnItem=l.items.filter(i=>i.x>moneyInX+150&&/^[A-Za-z0-9_]{8,}$/.test(i.str.trim())).pop();
   const detailParts=l.items.filter(i=>i.x>=detailX-8&&i.x<moneyInX-4).map(i=>i.str.trim());
   anchors.push({y:l.y,date:`${dm[3]}-${String(dm[1]).padStart(2,'0')}-${String(dm[2]).padStart(2,'0')}`,
    hour,minute:Number(dm[5]),amount,type:am[1]==='+'?'Income':'Expense',
    txnId:txnItem?txnItem.str.trim():null,detailParts});
  });
  if(!anchors.length)return;
  /* Wrapped detail lines sit just above/below their dated line */
  lines.forEach(l=>{
   if(l.y<=headerY||dateRe.test(l.text))return;
   const parts=l.items.filter(i=>i.x>=detailX-8&&i.x<moneyInX-4).map(i=>i.str.trim());
   if(!parts.length)return;
   let best=null,bestDist=Infinity;
   anchors.forEach(a=>{const d=Math.abs(a.y-l.y);if(d<bestDist){bestDist=d;best=a;}});
   if(best&&bestDist<=14){
    if(l.y<best.y)best.detailParts.unshift(...parts);else best.detailParts.push(...parts);
   }
  });
  anchors.forEach(a=>{
   const description=a.detailParts.join(' ').replace(/\s+/g,' ').trim();
   if(!description)return;
   rows.push({date:a.date,hour:a.hour,minute:a.minute,description,amount:a.amount,type:a.type,txnId:a.txnId});
  });
 });
 return rows;
}
/* Generic fallback: plain text lines with a date and a signed/column amount */
function rowsFromPdfText(text){
 const rows=[];
 String(text).split(/\n+/).forEach(line=>{
  const d=parseStmtDate(line);if(!d)return;
  const am=line.match(/([+-])\s?([\d,]+\.\d{2})/)||line.match(/([\d,]+\.\d{2})\s*(CR|DR)\b/i);
  if(!am)return;
  const amount=parseFloat(am[2].replace(/,/g,''));
  if(!(amount>0))return;
  const type=(am[1]==='+'||/CR/i.test(am[2]||''))?'Income':'Expense';
  const desc=line.replace(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/,' ')
   .replace(/([+-])?\s?[\d,]+\.\d{2}/g,' ').replace(/\s+/g,' ').trim();
  if(desc.length<3)return;
  rows.push({date:d.date,hour:d.hour,description:desc,amount,type});
 });
 return rows;
}
async function rowsFromPDF(arrayBuffer){
 const pdfjs=await loadPdfJs();
 const doc=await pdfjs.getDocument({data:arrayBuffer}).promise;
 const pages=[];let allText='';
 for(let n=1;n<=doc.numPages;n++){
  const page=await doc.getPage(n);
  const viewport=page.getViewport({scale:1});
  const tc=await page.getTextContent();
  const items=tc.items.filter(i=>i.str&&i.str.trim()).map(i=>({
   str:i.str,x:i.transform[4],y:viewport.height-i.transform[5]}));
  pages.push(items);
  allText+=items.map(i=>i.str).join('\n')+'\n';
 }
 let rows=rowsFromPdfItems(pages);
 if(rows.length<3)rows=rowsFromPdfText(allText);
 return rows;
}
function renderImport(el){
 el.innerHTML=subHead('Import Statement')+`
  <div class="card" style="margin-bottom:12px">
   <h3 style="margin-bottom:6px">How It Works</h3>
   <div class="small soft">Export a statement PDF or CSV from your bank app, upload it here, review the entries, then confirm. Nothing is added without your say-so.</div>
  </div>
  <button class="drop" id="dropBtn"><i class="fas fa-file-arrow-up"></i>
   <div style="font-weight:800;color:var(--text)">Choose Statement PDF Or CSV</div>
   <div class="small">PDF or CSV from your bank app.</div></button>
  <input type="file" id="stmtFile" accept=".pdf,.csv,application/pdf,text/csv,text/plain" class="hidden">`;
 bindBack();
 $('dropBtn').onclick=()=>$('stmtFile').click();
 $('stmtFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  const isPdf=/\.pdf$/i.test(file.name)||file.type==='application/pdf';
  try{
   toast(isPdf?'Reading PDF Statement…':'Reading Statement…');
   const rows=isPdf?await rowsFromPDF(await file.arrayBuffer())
                   :rowsFromCSV(await file.text());
   if(!rows.length){toast(isPdf?'Couldn\'t Read This Statement Format':'No Transactions Found In That File');return;}
   ui.importRows=categoriseImport(rows);
   openScreen('importReview');
  }catch(err){toast(err&&err.message?err.message:'Could Not Read That File');}
 };
}
function renderImportReview(el){
 const rows=ui.importRows||[];
 const counts={confident:0,guess:0,review:0,duplicate:0};
 rows.forEach(r=>counts[r.reason]++);
 const catOptions=sel=>[...new Set([...CATEGORIES,...state.entries.map(e=>e.category).filter(Boolean)])]
  .map(c=>`<option value="${esc(c)}" ${c===sel?'selected':''}>${esc(c)}</option>`).join('');
 el.innerHTML=subHead('Review Import')+`
  <div class="tiles" style="margin-bottom:12px">
   <div class="tile tint-blue"><div class="lab">Rows Found</div><div class="val num">${rows.length}</div></div>
   <div class="tile tint-gold"><div class="lab">Need Your Eye</div><div class="val num">${counts.guess+counts.review}</div></div>
  </div>
  <div class="small soft" style="margin-bottom:12px">${counts.confident} Confident · ${counts.guess} Guesses · ${counts.review} Need Review · ${counts.duplicate} Duplicates${ui.importIgnored?' · '+ui.importIgnored+' Internal Movements Ignored':''}. Correcting a category teaches a rule for next time.</div>
  <div style="display:flex;gap:8px;margin-bottom:12px">
   <button class="btn btn-secondary" id="tickAllBtn" style="margin-top:0">Tick All New</button>
   <button class="btn btn-secondary" id="untickBtn" style="margin-top:0">Untick All</button></div>
  <div class="card">${rows.map((r,i)=>`
   <div class="import-row"><div class="import-top">
    <input type="checkbox" data-inc="${i}" ${r.include?'checked':''}>
    <div style="flex:1;min-width:0">
     <div class="import-desc">${esc(r.description)}</div>
     <div class="import-meta">${niceDate(r.date)}${r.hour!=null?' · '+String(r.hour).padStart(2,'0')+':00':''} · ${r.type}</div>
    </div>
    <div class="import-amt"><div class="num" style="font-weight:700">${r.type==='Income'?'+':'-'}${fmt(r.amount)}</div>
     <span class="reason ${r.reason}">${{confident:'Confident',guess:'Guess',review:'Needs Review',duplicate:'Duplicate'}[r.reason]}</span></div>
   </div>
   <div class="import-why">${esc(r.why)}</div>
   <div class="import-controls">
    <select data-cat="${i}">${catOptions(r.category)}</select>
    ${r.split?`<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-split="${i}" checked style="width:17px;height:17px;accent-color:var(--blue)"> Split Fee</label>`:''}
   </div></div>`).join('')}</div>
  <button class="btn btn-primary" id="confirmImportBtn" style="position:sticky;bottom:104px">Confirm Import</button>`;
 bindBack();
 el.querySelectorAll('[data-inc]').forEach(cb=>cb.onchange=()=>rows[Number(cb.dataset.inc)].include=cb.checked);
 el.querySelectorAll('[data-cat]').forEach(sel=>sel.onchange=()=>rows[Number(sel.dataset.cat)].category=sel.value);
 el.querySelectorAll('[data-split]').forEach(cb=>cb.onchange=()=>rows[Number(cb.dataset.split)].splitOff=!cb.checked);
 $('tickAllBtn').onclick=()=>{rows.forEach(r=>r.include=r.reason!=='duplicate');render();};
 $('untickBtn').onclick=()=>{rows.forEach(r=>r.include=false);render();};
 $('confirmImportBtn').onclick=()=>{
  const chosen=rows.filter(r=>r.include);
  if(!chosen.length){toast('Nothing Ticked To Import');return;}
  let added=0,learned=0;
  chosen.forEach(r=>{
   if(r.split&&!r.splitOff&&r.category==='Cash Out'){
    state.entries.unshift({id:uid(),date:r.date,type:'Expense',category:'Cash Out',
     description:r.description,amount:r.split.cash,recurring:false,txnId:r.txnId||null});
    state.entries.unshift({id:uid(),date:r.date,type:'Expense',category:'Fees',
     description:'Agent Charge',amount:r.split.charge,recurring:false});
    added+=2;
   }else{
    state.entries.unshift({id:uid(),date:r.date,type:r.type,category:r.category,
     description:r.description,amount:r.amount,recurring:false,txnId:r.txnId||null});
    added++;
   }
   /* Learn from corrections and confirmed pattern guesses */
   const corrected=r.category!==r.originalCategory;
   const patternGuess=r.reason==='guess'&&r.category==='Food';
   if(corrected||patternGuess){
    const key=merchantKey(r.description);
    if(key&&key.length>=3&&!state.rules.some(rule=>rule.key===key)){
     state.rules.push({key,category:r.category});learned++;
    }
   }
  });
  saveState();ui.importRows=null;navUnwindToBudgetHome();
  toast(`Imported ${added} Entr${added===1?'y':'ies'}${learned?' · '+learned+' Rule'+(learned===1?'':'s')+' Learned':''}`);
  const bal=totalBalance();
  if(bal<0)setTimeout(()=>openOpeningBalanceModal(Math.ceil(-bal)),600);
 };
}
if(typeof window!=='undefined')window.CjayBudgetsImport={rowsFromPdfItems,rowsFromPdfText,categoriseImport,cashChargeSplit};
/* ---------- Opening balance ---------- */
function openOpeningBalanceModal(suggested){
 const cur=Number(state.openingBalance)||0;
 const prefill=suggested!=null?Math.max(0,Math.round(cur+suggested)):cur;
 openModal(`<div class="modal-header"><h2>Opening Balance</h2><button class="close-x">&times;</button></div>
  <div class="small soft" style="margin-bottom:14px">The money already in your account before your first entry here. Imported statements only cover their period, so without this your balance can look negative. ${suggested!=null?'The amount below is a guess that brings your balance to about ₦0 — edit it to what you actually had.':''}</div>
  <div class="form-group"><label>Opening Balance</label>
   <div class="amount-wrap"><span>${CUR}</span><input type="number" id="openingInput" inputmode="decimal" placeholder="0" value="${prefill||''}"></div></div>
  <button class="btn btn-primary" id="saveOpeningBtn">Save Opening Balance</button>
  ${suggested!=null?'<button class="btn btn-secondary" id="skipOpeningBtn">Skip For Now</button>':''}`);
 $('saveOpeningBtn').onclick=()=>{state.openingBalance=Number($('openingInput').value)||0;
  saveState();closeModal();render();toast('Opening Balance Saved');};
 const sk=$('skipOpeningBtn');if(sk)sk.onclick=()=>{closeModal();render();};
}
/* ---------- Settings ---------- */
function renderSettings(el){
 const dark=document.documentElement.dataset.theme==='dark';
 const lastB=settings.lastBudgetSync?new Date(settings.lastBudgetSync).toLocaleString():'Never';
 const lastS=settings.lastSavingsSync?new Date(settings.lastSavingsSync).toLocaleString():'Never';
 el.innerHTML=headerHtml()+`
  <div class="section-head" style="margin-top:2px"><h3>Profile</h3></div>
  <div class="card">
   <div class="form-group" style="margin-bottom:4px"><label>Display Name</label>
    <input id="displayNameInput" placeholder="What Should We Call You?" maxlength="30" value="${esc(state.displayName)}"></div>
   <button class="btn btn-secondary" id="saveNameBtn">Save Name</button>
   <div class="form-group" style="margin:16px 0 4px"><label>Opening Balance</label>
    <div class="amount-wrap"><span>${CUR}</span><input type="number" id="openingBalanceInput" inputmode="decimal" placeholder="0" value="${Number(state.openingBalance)||''}"></div>
    <div class="small soft">Money in your account before your first entry. Set this after importing a statement if your balance looks wrong or negative.</div></div>
   <button class="btn btn-secondary" id="saveOpeningBalanceBtn">Save Opening Balance</button>
   <div class="set-row"><span class="chip-icon" style="background:var(--blue-soft);color:var(--blue)"><i class="fas ${dark?'fa-sun':'fa-moon'}"></i></span>
    <span><span class="row-title" style="display:block">Dark Mode</span><span class="row-sub">${dark?'On':'Off'}</span></span>
    <span class="spacer"></span><label class="switch"><input type="checkbox" id="darkToggle" ${dark?'checked':''}><span class="switch-track"></span></label></div>
  </div>
  <div class="section-head"><h3>Money Tools</h3></div>
  <div class="card list-card">
   <button class="set-row" id="setBudgetRow"><span class="chip-icon" style="background:var(--blue-soft);color:var(--blue)"><i class="fas fa-layer-group"></i></span>
    <span><span class="row-title" style="display:block">Monthly Budget &amp; Envelopes</span><span class="row-sub">${state.budget.enabled?fmt(state.budget.total)+' Per Month':'Not Set'}</span></span><i class="fas fa-chevron-right chev"></i></button>
   <button class="set-row" id="setRecurringRow"><span class="chip-icon" style="background:var(--gold-soft);color:var(--gold)"><i class="fas fa-repeat"></i></span>
    <span><span class="row-title" style="display:block">Recurring Templates</span><span class="row-sub">Manage Saved Recurring Entries</span></span><i class="fas fa-chevron-right chev"></i></button>
   <button class="set-row" id="setImportRow"><span class="chip-icon" style="background:var(--green-soft);color:var(--green)"><i class="fas fa-file-import"></i></span>
    <span><span class="row-title" style="display:block">Import Bank Statement</span><span class="row-sub">PDF Or CSV Upload With Review</span></span><i class="fas fa-chevron-right chev"></i></button>
  </div>
  <div class="section-head"><h3>Learned Import Rules</h3></div>
  <div class="card list-card">
   ${state.rules.length?state.rules.map((r,i)=>`<div class="row">
     <span class="row-main"><span class="row-title">“${esc(r.key)}”</span>
     <span class="row-sub" style="display:block">Always Categorised As ${esc(r.category)}</span></span>
     <button class="icon-btn" data-rule-del="${i}" title="Delete Rule"><i class="fas fa-trash"></i></button></div>`).join('')
    :'<div class="empty"><div class="es-title">No Rules Yet</div>Correct a category during statement import and it will be remembered here.</div>'}
  </div>
  <div class="section-head"><h3>Google Drive Sync</h3></div>
  <div class="card">
   <div class="small soft" style="margin-bottom:12px">Optional backup to your own Drive. Budget last sync: ${esc(lastB)}. Savings last sync: ${esc(lastS)}.</div>
   <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
    <button class="btn btn-secondary" id="driveConnectBtn" style="margin-top:0">Connect</button>
    <button class="btn btn-secondary" id="drivePushBtn" style="margin-top:0">Push</button>
    <button class="btn btn-secondary" id="drivePullBtn" style="margin-top:0">Pull</button></div>
   <div class="form-group" style="margin-top:14px"><label>Google OAuth Client ID</label>
    <input id="clientIdInput" placeholder="xxxxx.apps.googleusercontent.com" value="${esc(localStorage.getItem(CLIENT_KEY)||'')}"></div>
   <button class="btn btn-secondary" id="saveClientBtn">Save Client ID</button>
  </div>
  <div class="section-head"><h3>Backup &amp; Statements</h3></div>
  <div class="card list-card">
   <button class="set-row" id="exportBtn"><span class="chip-icon" style="background:var(--blue-soft);color:var(--blue)"><i class="fas fa-download"></i></span>
    <span><span class="row-title" style="display:block">Export Backup</span><span class="row-sub">JSON File Of All Your Data</span></span><i class="fas fa-chevron-right chev"></i></button>
   <button class="set-row" id="importBackupBtn"><span class="chip-icon" style="background:var(--gold-soft);color:var(--gold)"><i class="fas fa-upload"></i></span>
    <span><span class="row-title" style="display:block">Import Backup</span><span class="row-sub">Restore From A JSON File</span></span><i class="fas fa-chevron-right chev"></i></button>
   <button class="set-row" id="printBudgetBtn"><span class="chip-icon" style="background:var(--terra-soft);color:var(--terra)"><i class="fas fa-file-pdf"></i></span>
    <span><span class="row-title" style="display:block">Budget Statement</span><span class="row-sub">Print ${MONTHS[ui.month]} ${ui.year}</span></span><i class="fas fa-chevron-right chev"></i></button>
   <button class="set-row" id="printSavingsBtn"><span class="chip-icon" style="background:var(--green-soft);color:var(--green)"><i class="fas fa-file-pdf"></i></span>
    <span><span class="row-title" style="display:block">Savings Statement</span><span class="row-sub">Print ${MONTHS[ui.month]} ${ui.year}</span></span><i class="fas fa-chevron-right chev"></i></button>
  </div>
  <input type="file" id="backupFile" accept="application/json,.json" class="hidden">
  <div class="section-head"><h3>About</h3></div>
  <div class="card">
   <div style="font-weight:800;margin-bottom:2px">Built By Cjay</div>
   <div class="small soft" style="margin-bottom:6px">Questions, feedback or a bug to report — reach out:</div>
   <a class="contact-row" href="https://wa.me/2348109275985" target="_blank" rel="noopener">
    <span class="chip-icon" style="background:var(--green-soft);color:var(--green)"><i class="fab fa-whatsapp"></i></span>
    <span><span class="row-title" style="display:block">WhatsApp</span></span>
    <i class="fas fa-arrow-up-right-from-square chev" style="margin-left:auto;color:var(--muted);font-size:12px"></i></a>
   <a class="contact-row" href="mailto:only1cjay3@gmail.com">
    <span class="chip-icon" style="background:var(--blue-soft);color:var(--blue)"><i class="fas fa-envelope"></i></span>
    <span><span class="row-title" style="display:block">Email</span></span>
    <i class="fas fa-arrow-up-right-from-square chev" style="margin-left:auto;color:var(--muted);font-size:12px"></i></a>
   <a class="contact-row" href="https://t.me/Only1Cjay" target="_blank" rel="noopener">
    <span class="chip-icon" style="background:rgba(6,182,212,.13);color:#06b6d4"><i class="fab fa-telegram"></i></span>
    <span><span class="row-title" style="display:block">Telegram</span></span>
    <i class="fas fa-arrow-up-right-from-square chev" style="margin-left:auto;color:var(--muted);font-size:12px"></i></a>
   <a class="contact-row" href="https://github.com/Only1Cjay" target="_blank" rel="noopener">
    <span class="chip-icon" style="background:var(--card2);color:var(--text)"><i class="fab fa-github"></i></span>
    <span><span class="row-title" style="display:block">GitHub</span></span>
    <i class="fas fa-arrow-up-right-from-square chev" style="margin-left:auto;color:var(--muted);font-size:12px"></i></a>
  </div>
  <div class="section-head"><h3>Danger Zone</h3></div>
  <div class="card"><div class="small soft">Delete all entries, savings, goals and rules on this device. This cannot be undone.</div>
   <button class="btn btn-danger" id="clearAllBtn">Clear All Data</button></div>
  <div class="small muted" style="text-align:center;margin-top:18px">CjayBudgets · Refresh</div>`;
 bindHeader();
 $('saveNameBtn').onclick=()=>{state.displayName=$('displayNameInput').value.trim();
  saveState();render();toast(state.displayName?'Nice To Meet You, '+state.displayName:'Name Cleared');};
 $('saveOpeningBalanceBtn').onclick=()=>{state.openingBalance=Number($('openingBalanceInput').value)||0;saveState();render();toast('Opening Balance Saved');};
 $('darkToggle').onchange=e=>{const next=e.target.checked?'dark':'light';
  document.documentElement.dataset.theme=next;
  try{localStorage.setItem('cjay_budgets_theme',next);}catch(err){}render();};
 $('setBudgetRow').onclick=()=>{ui.tab='budget';openScreen('categories');};
 $('setRecurringRow').onclick=openRecurringModal;
 $('setImportRow').onclick=()=>{ui.tab='budget';openScreen('import');};
 el.querySelectorAll('[data-rule-del]').forEach(b=>b.onclick=()=>{
  state.rules.splice(Number(b.dataset.ruleDel),1);saveState();render();toast('Rule Deleted');});
 $('saveClientBtn').onclick=()=>{const v=$('clientIdInput').value.trim();
  if(v)localStorage.setItem(CLIENT_KEY,v);else localStorage.removeItem(CLIENT_KEY);
  gapiReady=false;tokenClient=null;accessToken=null;toast('Client ID Saved');initDrive();};
 $('driveConnectBtn').onclick=driveConnect;
 $('drivePushBtn').onclick=async()=>{await drivePush('budget');await drivePush('savings');render();};
 $('drivePullBtn').onclick=()=>drivePull('budget');
 $('exportBtn').onclick=()=>{
  const blob=new Blob([JSON.stringify({entries:state.entries,savings:state.savings,
   budget:state.budget,goal:state.goal,goals:state.goals,displayName:state.displayName,
   rules:state.rules,subs:state.subs,openingBalance:state.openingBalance,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');
  a.href=url;a.download='cjay-budgets-backup-'+todayISO()+'.json';
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  toast('Backup Downloaded');};
 $('importBackupBtn').onclick=()=>$('backupFile').click();
 $('backupFile').onchange=e=>{const file=e.target.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=()=>{try{const p=JSON.parse(reader.result);
   if(!p.entries&&!p.savings)throw new Error('Bad file');
   if(confirm('Replace all local data with this backup?')){
    state.entries=Array.isArray(p.entries)?p.entries:[];
    state.savings=Array.isArray(p.savings)?p.savings:[];
    if(p.budget)state.budget=p.budget;
    if(p.goal)state.goal=p.goal;
    if(Array.isArray(p.goals))state.goals=p.goals;
    if(typeof p.displayName==='string')state.displayName=p.displayName;
    if(Array.isArray(p.rules))state.rules=p.rules;
    if(p.subs)state.subs=p.subs;
    state.openingBalance=Number(p.openingBalance)||0;
    saveState();render();toast('Backup Imported');}
  }catch(err){toast('Invalid Backup File');}};
  reader.readAsText(file);};
 $('printBudgetBtn').onclick=()=>{buildPrintView(ui.year,ui.month);setTimeout(()=>window.print(),250);};
 $('printSavingsBtn').onclick=()=>{buildSavingsStatement(ui.year,ui.month);setTimeout(()=>window.print(),250);};
 $('clearAllBtn').onclick=()=>{
  if(!confirm('Delete ALL entries, savings, goals and rules? This cannot be undone.'))return;
  state.entries=[];state.savings=[];state.goals=[];state.rules=[];state.subs={};state.openingBalance=0;
  state.goal={enabled:false,label:'',target:0};
  saveState();render();toast('All Data Cleared');};
}
/* ---------- Print statements (kept from v1, simplified) ---------- */
function buildPrintView(year,month){
 const list=monthEntries(year,month).sort((a,b)=>(a.date||'').localeCompare(b.date||''));
 const inc=sumType(list,'Income'),out=sumType(list,'Expense');
 $('printView').innerHTML=`<h1>CjayBudgets — ${MONTHS[month]} ${year}</h1>
  <p>Money In: ${fmt(inc)} · Money Out: ${fmt(out)} · Net: ${fmt(inc-out)}</p>
  <table><tr><th>Date</th><th>Description</th><th>Category</th><th>Amount</th></tr>
  ${list.map(e=>`<tr><td>${niceDate(e.date)}</td><td>${esc(e.description||'')}</td><td>${esc(e.category||'')}</td>
   <td>${e.type==='Income'?'+':'-'}${fmtC(e.amount)}</td></tr>`).join('')||'<tr><td colspan="4">No entries</td></tr>'}</table>`;
}
function buildSavingsStatement(year,month){
 const list=state.savings.filter(s=>{const d=parseDate(s.date);return d&&d.getFullYear()===year&&d.getMonth()===month;})
  .sort((a,b)=>(a.date||'').localeCompare(b.date||''));
 $('printView').innerHTML=`<h1>CjayBudgets Savings — ${MONTHS[month]} ${year}</h1>
  <p>Total Saved (All Time): ${fmt(savingsTotal())}</p>
  <table><tr><th>Date</th><th>Note</th><th>Type</th><th>Amount</th></tr>
  ${list.map(s=>`<tr><td>${niceDate(s.date)}</td><td>${esc(s.note||'')}</td><td>${esc(s.type)}</td>
   <td>${s.type==='deposit'?'+':'-'}${fmtC(s.amount)}</td></tr>`).join('')||'<tr><td colspan="4">No savings activity</td></tr>'}</table>`;
}
/* ---------- Google Drive sync (same files/format as v1) ---------- */
async function initDrive(){
 const clientId=localStorage.getItem(CLIENT_KEY);
 if(!clientId||typeof gapi==='undefined'||typeof google==='undefined')return;
 try{
  await new Promise((res,rej)=>gapi.load('client',()=>res()));
  await gapi.client.init({discoveryDocs:['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest']});
  tokenClient=google.accounts.oauth2.initTokenClient({client_id:clientId,
   scope:'https://www.googleapis.com/auth/drive.file',
   callback:resp=>{if(resp&&resp.access_token){accessToken=resp.access_token;
     tokenResolvers.forEach(r=>r(accessToken));}else tokenResolvers.forEach(r=>r(null));
    tokenResolvers=[];}});
  gapiReady=true;
 }catch(e){console.warn('Drive init failed',e);}
}
function ensureAccessToken(){
 return new Promise(async(resolve,reject)=>{
  if(!localStorage.getItem(CLIENT_KEY)){reject(new Error('no client'));return;}
  if(!gapiReady)await initDrive();
  if(accessToken){resolve(accessToken);return;}
  if(!tokenClient){reject(new Error('not ready'));return;}
  tokenResolvers.push(t=>t?resolve(t):reject(new Error('auth failed')));
  tokenClient.requestAccessToken({prompt:''});
 });
}
async function driveConnect(){
 try{await ensureAccessToken();toast('Google Drive Connected');}
 catch(e){toast('Add Your Client ID First, Then Connect');}
}
async function driveApi(path,options){
 const token=await ensureAccessToken();
 const res=await fetch('https://www.googleapis.com/drive/v3/'+path,
  {...(options||{}),headers:{Authorization:'Bearer '+token,...((options||{}).headers||{})}});
 if(!res.ok)throw new Error('Drive '+res.status);
 return res;
}
async function findOrCreateFolder(name,parentId){
 const q=`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`+(parentId?` and '${parentId}' in parents`:'');
 const res=await driveApi('files?q='+encodeURIComponent(q)+'&fields=files(id,name)');
 const data=await res.json();
 if(data.files&&data.files.length)return data.files[0].id;
 const create=await driveApi('files',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({name,mimeType:'application/vnd.google-apps.folder',parents:parentId?[parentId]:undefined})});
 return (await create.json()).id;
}
async function getFullPath(kind){
 const root=await findOrCreateFolder(DRIVE_FOLDER,null);
 const sub=await findOrCreateFolder(kind,root);
 return{folderId:sub,fileName:kind==='budget'?'cjay-budget.json':'cjay-savings.json'};
}
async function findDriveFile(folderId,fileName){
 const q=`name='${fileName}' and '${folderId}' in parents and trashed=false`;
 const res=await driveApi('files?q='+encodeURIComponent(q)+'&fields=files(id,name,modifiedTime)');
 const data=await res.json();
 return data.files&&data.files.length?data.files[0]:null;
}
async function drivePush(kind){
 try{
  const{folderId,fileName}=await getFullPath(kind);
  const existing=await findDriveFile(folderId,fileName);
  const payload=kind==='budget'?{entries:state.entries}:{savings:state.savings};
  const boundary='cjaybudgets-boundary';
  const metadata=existing?{name:fileName}:{name:fileName,mimeType:'application/json',parents:[folderId]};
  const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'
   +JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'
   +JSON.stringify(payload)+'\r\n--'+boundary+'--';
  const token=await ensureAccessToken();
  const url=existing
   ?'https://www.googleapis.com/upload/drive/v3/files/'+existing.id+'?uploadType=multipart'
   :'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res=await fetch(url,{method:existing?'PATCH':'POST',
   headers:{Authorization:'Bearer '+token,'Content-Type':'multipart/related; boundary='+boundary},body});
  if(!res.ok)throw new Error('Upload '+res.status);
  if(kind==='budget')settings.lastBudgetSync=new Date().toISOString();
  else settings.lastSavingsSync=new Date().toISOString();
  saveState();toast(titleCase(kind)+' Pushed To Drive');
 }catch(e){console.warn(e);toast('Drive Push Failed — Check Connection');}
}
async function drivePull(kind){
 try{
  const{folderId,fileName}=await getFullPath(kind);
  const existing=await findDriveFile(folderId,fileName);
  if(!existing){toast('No '+titleCase(kind)+' Backup Found In Drive');return;}
  const res=await driveApi('files/'+existing.id+'?alt=media');
  const cloud=await res.json();
  const isBudget=kind==='budget';
  const cloudList=isBudget?cloud.entries:cloud.savings;
  if(!Array.isArray(cloudList)){toast('No Data Found In Drive File');return;}
  const localList=isBudget?state.entries:state.savings;
  openModal(`<div class="modal-header"><h2>Restore ${titleCase(kind)} From Drive</h2><button class="close-x">&times;</button></div>
   <div class="small soft" style="margin-bottom:14px">Drive has ${cloudList.length} item${cloudList.length===1?'':'s'}; this device has ${localList.length}. Merge keeps both and removes duplicates by ID.</div>
   <button class="btn btn-primary" id="mergeBtn">Merge With Local Data</button>
   <button class="btn btn-danger" id="replaceBtn">Replace Local Data</button>`);
  $('mergeBtn').onclick=()=>{
   const ids=new Set(localList.map(x=>x.id));
   cloudList.forEach(x=>{if(x&&x.id&&!ids.has(x.id))localList.push(x);});
   saveState();closeModal();render();toast('Merged From Drive');};
  $('replaceBtn').onclick=()=>{
   if(isBudget)state.entries=cloudList;else state.savings=cloudList;
   saveState();closeModal();render();toast('Restored From Drive');};
 }catch(e){console.warn(e);toast('Drive Pull Failed — Check Connection');}
}
/* ---------- First launch / view-only / boot ---------- */
function maybeOnboard(){
 if(state.displayName||ui.viewOnly)return;
 if(state.entries.length||state.savings.length)return;
 openModal(`<div class="modal-header"><h2>Welcome To CjayBudgets</h2></div>
  <div class="small soft" style="margin-bottom:14px">What should we call you?</div>
  <div class="form-group"><label>Display Name</label>
   <input id="onboardName" placeholder="Your Name" maxlength="30"></div>
  <button class="btn btn-primary" id="onboardSaveBtn">Get Started</button>
  <button class="btn btn-secondary" id="onboardSkipBtn">Skip For Now</button>`);
 $('onboardSaveBtn').onclick=()=>{
  state.displayName=$('onboardName').value.trim();saveState();closeModal();render();
  if(state.displayName)toast('Lovely To Meet You, '+state.displayName);};
 $('onboardSkipBtn').onclick=closeModal;
}
function render(){
 document.body.dataset.tab=ui.tab;
 document.querySelectorAll('#bottomNav button').forEach(b=>
  b.classList.toggle('active',b.dataset.tab===ui.tab&&!ui.screen));
 const el=$('screen');
 if(ui.screen==='allEntries')renderAllEntries(el);
 else if(ui.screen==='categories')renderCategories(el);
 else if(ui.screen==='import')renderImport(el);
 else if(ui.screen==='importReview')renderImportReview(el);
 else if(ui.tab==='budget')renderBudgetHome(el);
 else if(ui.tab==='savings')renderSavings(el);
 else if(ui.tab==='stats')renderStats(el);
 else renderSettings(el);
 renderFab();
}
function boot(){
 loadState();
 const params=new URLSearchParams(location.search);
 ui.viewOnly=params.get('view')==='1';
 if(ui.viewOnly&&!state.entries.length&&!state.savings.length){
  const now=new Date();
  state.displayName='Guest';
  state.entries=[
   {id:'v1',date:todayISO(now),type:'Income',category:'Income',description:'Monthly Allowance',amount:120000,recurring:true},
   {id:'v2',date:todayISO(now),type:'Expense',category:'Food',description:'Chicken Republic — Lunch',amount:4500,recurring:false},
   {id:'v3',date:todayISO(now),type:'Expense',category:'Transport',description:'Keke To School Gate',amount:400,recurring:false}];
  state.savings=[{id:'vs1',date:todayISO(now),type:'deposit',amount:5000,note:'Monthly Savings'}];
  state.budget={enabled:true,total:150000,envelopes:[{category:'Food',amount:50000}]};
  state.goals=[{id:'vg1',label:'Emergency Fund',target:120000,note:'Three Months Of Breathing Room',icon:'fa-shield-halved'}];
 }
 document.querySelectorAll('#bottomNav button').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab));
 $('fabBtn').onclick=()=>{
  if(ui.fabOpen){history.back();} /* popstate closes the dial */
  else{ui.fabOpen=true;pushNav({fab:true});renderFab();}};
 document.addEventListener('click',e=>{
  if(ui.fabOpen&&!e.target.closest('#fabWrap'))history.back();});
 window.addEventListener('sw-update-available',()=>{
  toast('Update Available','Refresh',()=>location.reload());});
 initNav();
 render();
 const ls=$('loadingScreen');if(ls)ls.remove();
 maybeOnboard();
 setTimeout(initDrive,1200);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
else boot();
})();
