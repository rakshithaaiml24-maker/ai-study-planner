/* Study planner UI: storage, views and event handling. Logic lives in engine.js. */
(function(){
'use strict';
const E=window.StudyEngine;
const {pad,parse,addDays,diffDays,todayStr,dow,toMin,fromMin,uid,clamp,avg,setS,seed,subjOf,topicOf,remainingMin,coverage,perfTopic,priority,ranking,generatePlan,rollover,fixDone,analysis,status}=E;
let S=null;

/* ---------- storage ---------- */
const KEY='ai-study-planner-v1';
function load(){try{const r=localStorage.getItem(KEY);if(r){const o=JSON.parse(r);if(o&&o.v===1) return o;}}catch(e){}return null}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}

/* ---------- helpers ---------- */
const $=(s,r)=>(r||document).querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DOWN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const fmtD=s=>parse(s).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const fmtDW=s=>parse(s).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
const t12=s=>{const a=s.split(':').map(Number);const h=a[0]%12||12;return h+':'+pad(a[1])+' '+(a[0]>=12?'pm':'am')};
const dur=m=>m<60?m+'m':Math.floor(m/60)+'h'+(m%60?' '+(m%60)+'m':'');
const hrs=m=>(Math.round(m/6)/10).toString()+' h';
const col=s=>'var(--c'+(s.color%6)+')';
const bySt=(a,b)=>toMin(a.start)-toMin(b.start);
const opts=(list,sel)=>list.map(o=>'<option value="'+esc(o[0])+'"'+(String(o[0])===String(sel)?' selected':'')+'>'+esc(o[1])+'</option>').join('');
const LV=[[1,'1 · Very easy'],[2,'2 · Easy'],[3,'3 · Medium'],[4,'4 · Hard'],[5,'5 · Very hard']];
const IMP=[[1,'1 · Low'],[2,'2 · Some'],[3,'3 · Medium'],[4,'4 · High'],[5,'5 · Critical']];
const CONF=[[1,'1 · Lost'],[2,'2 · Shaky'],[3,'3 · Okay'],[4,'4 · Good'],[5,'5 · Solid']];
const TABS=[['today','Today'],['week','Week'],['priorities','Priorities'],['performance','Performance'],['progress','Progress'],['coach','Coach'],['setup','Setup']];
let weekOff=0,coachText='',coachBusy=false,coachErr='',sample=null,showAll=false;

function weekStart(off){const on=todayStr();return addDays(on,-((dow(on)+6)%7)+7*(off||0))}
function sessionsBetween(a,b){return S.sessions.filter(x=>x.date>=a&&x.date<=b)}
function streak(){
  const on=todayStr();const set=new Set(S.sessions.filter(x=>x.status==='done').map(x=>x.date));
  let d=set.has(on)?on:addDays(on,-1),n=0;while(set.has(d)){n++;d=addDays(d,-1)}return n;
}
function adherence(){
  const on=todayStr();const l=sessionsBetween(addDays(on,-6),on).filter(x=>x.status==='done'||x.status==='missed');
  const d=l.filter(x=>x.status==='done').length;return {done:d,missed:l.length-d,rate:l.length?d/l.length:null};
}
function slotOf(st){const h=toMin(st)/60;return h<12?'morning':h<17?'afternoon':h<21?'evening':'night'}
function slotRates(){
  const o={};S.sessions.filter(x=>x.status==='done'||x.status==='missed').forEach(x=>{
    const k=slotOf(x.start);o[k]=o[k]||{d:0,n:0};o[k].n++;if(x.status==='done')o[k].d++;});
  return o;
}
function plannedFor(sid){
  return S.sessions.filter(x=>x.sid===sid&&x.status==='planned'&&x.kind==='study').reduce((a,x)=>a+x.min,0);
}
function remFor(sid){return S.topics.filter(t=>t.sid===sid).reduce((a,t)=>a+remainingMin(t),0)}

/* ---------- actions that change the plan ---------- */
function regen(reason,rerender){
  generatePlan();
  S.note={text:reason};
  save();
  if(rerender!==false) renderView();
}
function setStatus(id,st){
  const x=S.sessions.find(y=>y.id===id);if(!x) return;
  const t=topicOf(x.tid);
  if(t){
    if(x.status==='done'){if(x.kind==='revision') t.revs=Math.max(0,(t.revs||0)-1);else t.studied=Math.max(0,t.studied-x.min);}
    if(x.status==='missed') t.misses=Math.max(0,(t.misses||0)-1);
  }
  x.status=st;x.ask=false;
  if(t){
    if(st==='done'){if(x.kind==='revision') t.revs=(t.revs||0)+1;else t.studied+=x.min;x.ask=true;}
    if(st==='missed') t.misses=(t.misses||0)+1;
    fixDone(t);
  }
  const name=t?t.name:'that topic';
  if(st==='missed') regen('You skipped a session on '+name+'. It has been moved to the next free slot and the topic now ranks higher.');
  else if(st==='done') regen('Nice work on '+name+'. The rest of your plan was updated with the time you have left.');
  else regen('Plan refreshed.');
}
function feedback(id,v){
  const x=S.sessions.find(y=>y.id===id);if(!x) return;x.ask=false;
  if(v==='skip'){save();renderView();return}
  x.felt=v;const t=topicOf(x.tid);let msg='Plan refreshed.';
  if(t){
    if(v==='easy'){t.conf=Math.min(5,t.conf+1);t.hours=Math.max(t.studied/60+0.25,t.hours-0.25);msg=t.name+' felt easy, so its remaining time was trimmed.';}
    if(v==='hard'){t.conf=Math.max(1,t.conf-1);t.hours=+(t.hours+0.5).toFixed(2);msg=t.name+' felt hard, so 30 minutes were added and it will come back sooner.';}
    fixDone(t);
  }
  regen(msg);
}

/* ---------- views ---------- */
function emptyState(){
  return '<div class="panel empty"><h2>Add your subjects first</h2><p class="muted">The planner needs at least one subject with an exam date and a few topics. Everything else is built from those.</p><button class="btn primary" data-act="tab" data-id="setup">Open Setup</button></div>';
}
function viewToday(){
  if(!S.subjects.length) return emptyState();
  const on=todayStr();
  const list=S.sessions.filter(x=>x.date===on).sort(bySt);
  const dn=list.filter(x=>x.status==='done').length;
  const subs=S.subjects.filter(s=>s.exam>=on).sort((a,b)=>a.exam<b.exam?-1:1);
  const top=ranking(on)[0];
  let h='';
  if(S.note) h+='<div class="note">'+esc(S.note.text)+'</div>';
  h+='<div class="cds">'+subs.map(s=>{
    const n=diffDays(s.exam,on),c=Math.round(coverage(s.id)*100);
    return '<div class="cd" style="--sc:'+col(s)+'"><span class="eyebrow">Exam '+fmtD(s.exam)+'</span><div class="n">'+(n===0?'Today':'D\u2013'+n)+'</div><div class="nm">'+esc(s.name)+'</div><div class="bar"><i style="width:'+c+'%"></i></div><span class="small muted">'+c+'% of syllabus covered</span></div>';
  }).join('')+'</div>';
  h+='<div class="grid2" style="margin-top:16px"><div class="panel"><div class="head"><h2>Today\u2019s sessions</h2><span class="muted small mono">'+dn+' of '+list.length+' done</span></div>';
  if(top&&list.some(x=>x.status==='planned')) h+='<p class="small muted">Highest priority right now: <b style="color:var(--ink)">'+esc(top.t.name)+'</b> ('+esc(top.s.name)+', score '+top.p.score+').</p>';
  if(!list.length){
    const next=S.sessions.filter(x=>x.date>on&&x.status==='planned').sort((a,b)=>a.date===b.date?bySt(a,b):(a.date<b.date?-1:1))[0];
    h+='<p class="muted">No study time left today.'+(next?' Next session: '+fmtDW(next.date)+' at '+t12(next.start)+'.':'')+'</p>';
  } else {
    h+='<ul class="list">';
    list.forEach((x,i)=>{
      const t=topicOf(x.tid),s=subjOf(x.sid);if(!t||!s) return;
      let acts='';
      if(x.status==='planned') acts='<button class="btn primary sm" data-act="done" data-id="'+x.id+'">Done</button><button class="btn sm ghost" data-act="miss" data-id="'+x.id+'">Skip</button>';
      else if(x.status==='done') acts='<span class="pill good">Done</span>'+(x.felt?'':'<button class="btn sm ghost" data-act="undo" data-id="'+x.id+'">Undo</button>');
      else acts='<span class="pill warn">Missed</span><button class="btn sm ghost" data-act="undo" data-id="'+x.id+'">Undo</button>';
      h+='<li class="ses '+x.status+'" style="--sc:'+col(s)+'"><div class="time">'+t12(x.start)+'<span>'+dur(x.min)+'</span></div><div class="what"><strong>'+esc(t.name)+'</strong><span class="small muted"><i class="dot"></i>'+esc(s.name)+' \u00b7 '+(x.kind==='revision'?'Revision':'New material')+'</span></div><div class="acts">'+acts+'</div>';
      if(x.status==='done'&&x.ask) h+='<div class="fb">How did it feel? <button class="btn sm" data-act="felt" data-id="'+x.id+'" data-v="easy">Easy</button><button class="btn sm" data-act="felt" data-id="'+x.id+'" data-v="ok">Okay</button><button class="btn sm" data-act="felt" data-id="'+x.id+'" data-v="hard">Hard</button><button class="btn sm ghost" data-act="felt" data-id="'+x.id+'" data-v="skip">Skip</button></div>';
      h+='</li>';
      if(x.brk&&list[i+1]) h+='<li class="brk">'+x.brk+' min break</li>';
    });
    h+='</ul>';
  }
  h+='</div>';
  const w0=weekStart(0),wk=sessionsBetween(w0,addDays(w0,6));
  const wd=wk.filter(x=>x.status==='done').reduce((a,x)=>a+x.min,0),wp=wk.filter(x=>x.status!=='missed').reduce((a,x)=>a+x.min,0);
  h+='<div class="panel"><div class="head"><h2>This week</h2><span class="muted small">Mon '+fmtD(w0)+' to Sun '+fmtD(addDays(w0,6))+'</span></div>'
   +'<div class="bar"><i style="width:'+(wp?Math.round(wd/wp*100):0)+'%"></i></div>'
   +'<p class="small muted"><span class="mono" style="color:var(--ink)">'+hrs(wd)+'</span> studied of <span class="mono" style="color:var(--ink)">'+hrs(wp)+'</span> planned. Streak: <span class="mono" style="color:var(--ink)">'+streak()+'</span> day'+(streak()===1?'':'s')+'.</p>'
   +'<p class="small muted">Tap Done or Skip on each session. Skipped and unmarked sessions are moved to later days automatically, and a rating after each session tunes how long a topic still needs.</p></div></div>';
  return h;
}
function viewWeek(){
  if(!S.subjects.length) return emptyState();
  const on=todayStr(),w0=weekStart(weekOff);
  let h='<div class="head"><h2>'+fmtD(w0)+' \u2013 '+fmtD(addDays(w0,6))+'</h2><div class="row"><button class="btn sm" data-act="wk" data-v="-1">Previous</button><button class="btn sm" data-act="wk" data-v="0">This week</button><button class="btn sm" data-act="wk" data-v="1">Next</button></div></div>';
  h+='<div class="legend">'+S.subjects.map(s=>'<span><i style="background:'+col(s)+'"></i>'+esc(s.name)+'</span>').join('')+'</div>';
  h+='<div class="week">';
  for(let i=0;i<7;i++){
    const d=addDays(w0,i),list=S.sessions.filter(x=>x.date===d).sort(bySt);
    const tot=list.filter(x=>x.status!=='missed').reduce((a,x)=>a+x.min,0);
    const ex=S.subjects.filter(s=>s.exam===d);
    h+='<div class="day'+(d===on?' today':'')+'"><div class="dh"><div><b>'+DOWN[dow(d)]+'</b> <span class="muted small">'+fmtD(d)+'</span></div><span class="small muted mono">'+(tot?hrs(tot):'')+'</span></div>';
    ex.forEach(s=>{h+='<div class="exam">Exam: '+esc(s.name)+'</div>'});
    if(!list.length&&!ex.length) h+='<p class="small muted">'+(d<on?'No sessions':'Free day')+'</p>';
    list.forEach((x,k)=>{
      const t=topicOf(x.tid),s=subjOf(x.sid);if(!t||!s) return;
      h+='<div class="blk '+(x.status==='planned'?'':x.status)+'" style="--sc:'+col(s)+'"><span class="t">'+t12(x.start)+' \u00b7 '+dur(x.min)+(x.status==='done'?' \u00b7 done':x.status==='missed'?' \u00b7 missed':'')+'</span><b>'+esc(t.name)+'</b><span class="muted">'+esc(s.name)+(x.kind==='revision'?' \u00b7 revision':'')+'</span></div>';
      if(x.brk&&list[k+1]) h+='<div class="gap">'+x.brk+' min break</div>';
    });
    h+='</div>';
  }
  h+='</div>';
  const sh=S.subjects.filter(s=>(S.short[s.id]||0)>0);
  if(sh.length) h+='<div class="note">'+sh.map(s=>esc(s.name)+' is short by '+hrs(S.short[s.id])).join('; ')+' before the exam. Open Priorities to see how to close the gap.</div>';
  return h;
}
function viewPriorities(){
  if(!S.subjects.length) return emptyState();
  const on=todayStr(),rk=ranking(on);
  let h='<div class="panel"><div class="head"><h2>Exam readiness and time</h2><span class="small muted">Scheduled time counts planned sessions before each exam.</span></div><div class="tscroll"><div class="tbl"><div class="tr h"><span>Subject</span><span>Exam</span><span>Syllabus covered</span><span>Left</span><span>Planned</span><span>Status</span></div>';
  S.subjects.slice().sort((a,b)=>a.exam<b.exam?-1:1).forEach(s=>{
    const n=diffDays(s.exam,on),c=Math.round(coverage(s.id)*100),sh=S.short[s.id]||0;
    const st=n<0?'<span class="pill">Past</span>':sh>0?'<span class="pill bad">Short '+hrs(sh)+'</span>':remFor(s.id)===0?'<span class="pill good">Covered</span>':'<span class="pill good">Fits</span>';
    h+='<div class="tr" style="--sc:'+col(s)+'"><span><i class="dot"></i>'+esc(s.name)+'</span><span class="mono small">'+fmtD(s.exam)+(n>=0?' \u00b7 D\u2013'+n:'')+'</span><span class="row" style="flex-wrap:nowrap"><span class="bar" style="flex:1"><i style="width:'+c+'%"></i></span><span class="mono small">'+c+'%</span></span><span class="mono small">'+hrs(remFor(s.id))+'</span><span class="mono small">'+hrs(plannedFor(s.id))+'</span><span>'+st+'</span></div>';
  });
  h+='</div></div></div>';
  h+='<div class="panel"><div class="head"><h2>Priority queue</h2><span class="small muted">Open a row to see why it ranks there.</span></div>';
  if(!rk.length) h+='<p class="muted">Nothing left to prioritise. Every topic is marked done or its exam has passed.</p>';
  const shown=showAll?rk:rk.slice(0,10);
  shown.forEach((r,i)=>{
    const p=r.p,P=p.parts;
    const rows=[['Exam proximity',P.urgency,'D\u2013'+p.days+' \u00b7 30%'],['Topic difficulty',P.diff,'20%'],['Subject importance',P.imp,'20%'],['Weakness (scores and confidence)',P.weak,'20%'],['Syllabus still to cover',P.gap,'10%']];
    h+='<details class="rk" style="--sc:'+col(r.s)+'"><summary><span class="mono muted">'+(i+1)+'</span><span class="nm"><b>'+esc(r.t.name)+'</b><br><span class="small muted"><i class="dot"></i>'+esc(r.s.name)+' \u00b7 '+remainingMin(r.t)+' min left</span></span><span class="bar"><i style="width:'+p.score+'%"></i></span><span class="mono"><b>'+p.score+'</b></span></summary><div class="why">'
      +rows.map(a=>'<div><span class="l"><span>'+a[0]+'</span><span class="mono">'+Math.round(a[1]*100)+'</span></span><span class="bar"><i style="width:'+Math.round(a[1]*100)+'%"></i></span><span class="small muted">'+a[2]+'</span></div>').join('')
      +(p.boost>0?'<div><span class="l"><span>Missed sessions</span><span class="mono">+'+Math.round(p.boost*100)+'</span></span><span class="small muted">'+(r.t.misses||0)+' missed so far</span></div>':'')
      +'</div></details>';
  });
  if(rk.length>10) h+='<button class="btn sm" data-act="showall">'+(showAll?'Show top 10':'Show all '+rk.length)+'</button>';
  h+='<p class="small muted">Score = exam proximity 30% + difficulty 20% + importance 20% + weakness 20% + syllabus left 10%, plus 3 points for each missed session. The planner fills each day from the top of this list and spreads subjects so you do not study one for hours on end.</p></div>';
  return h;
}
function spark(a,s){
  if(a.pcts.length<2) return '<svg class="spark" viewBox="0 0 76 24" aria-hidden="true"></svg>';
  const n=a.pcts.length,pts=a.pcts.map((v,i)=>[3+i*(70/(n-1)),21-(clamp(v,0,100)/100)*18]);
  const l=pts[n-1];
  return '<svg class="spark" viewBox="0 0 76 24" style="--sc:'+col(s)+'" aria-hidden="true"><polyline points="'+pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')+'"/><circle cx="'+l[0].toFixed(1)+'" cy="'+l[1].toFixed(1)+'" r="2.6"/></svg>';
}
function viewPerformance(){
  if(!S.subjects.length) return emptyState();
  const an=analysis();
  const need=an.filter(a=>status(a).cls==='bad'||status(a).cls==='warn'||(a.trend!==null&&a.trend<=-8));
  let h='<div class="grid2"><div class="panel"><div class="head"><h2>Subject averages</h2><span class="small muted">Line marks 60%</span></div>';
  an.forEach(a=>{
    const st=status(a);
    h+='<div class="perf" style="--sc:'+col(a.s)+'"><span><i class="dot"></i><b>'+esc(a.s.name)+'</b></span><div class="track" role="img" aria-label="'+esc(a.s.name)+' average '+(a.avg===null?'none':Math.round(a.avg)+' percent')+'"><i style="width:'+(a.avg===null?0:clamp(a.avg,0,100))+'%"></i><u style="left:60%"></u></div><span class="mono"><b>'+(a.avg===null?'\u2013':Math.round(a.avg))+'</b></span>'+spark(a,a.s)
      +'<div class="sub"><span class="pill '+st.cls+'">'+st.label+'</span>'+(a.trend!==null&&a.trend<=-8?' <span class="pill bad">Slipping '+Math.round(a.trend)+' pts</span>':a.trend!==null&&a.trend>=8?' <span class="pill good">Improving +'+Math.round(a.trend)+'</span>':'')
      +(a.weak.length?' Weak: '+a.weak.slice(0,3).map(t=>esc(t.name)).join(', '):'')+'</div></div>';
  });
  h+='</div><div class="panel"><div class="head"><h2>Needs extra attention</h2></div>';
  if(!need.length) h+='<p class="muted">Nothing is flagged. Log more scores to keep this accurate.</p>';
  need.forEach(a=>{
    const bits=[];
    if(a.avg!==null&&a.avg<65) bits.push('averaging '+Math.round(a.avg)+'%');
    if(a.trend!==null&&a.trend<=-8) bits.push('down '+Math.abs(Math.round(a.trend))+' points on recent tests');
    h+='<div class="rec" style="--sc:'+col(a.s)+'"><div class="row"><b><i class="dot"></i>'+esc(a.s.name)+'</b><span class="pill '+status(a).cls+'">'+status(a).label+'</span></div><p class="small muted">'+(bits.length?bits.join(', ')+'. ':'')+(a.weak.length?'Start with '+a.weak.slice(0,3).map(t=>esc(t.name)).join(', ')+'.':'No single weak topic stands out, so review recent mistakes.')+'</p></div>';
  });
  h+='</div></div>';
  const lastDate=todayStr();
  h+='<div class="grid2"><div class="panel"><div class="head"><h2>Log a test score</h2></div><form data-form="score" class="srow"><label class="f">Subject<select name="sid" id="sc-sid">'+opts(S.subjects.map(s=>[s.id,s.name]),S.subjects[0].id)+'</select></label>'
    +'<label class="f grow">Topic<select name="tid" id="sc-tid">'+topicOpts(S.subjects[0].id)+'</select></label>'
    +'<label class="f grow">Name<input name="name" placeholder="Unit test 2" maxlength="60"></label>'
    +'<label class="f">Score<input type="number" name="score" min="0" step="any" required></label><label class="f">Out of<input type="number" name="max" min="1" step="any" value="100" required></label>'
    +'<label class="f">Date<input type="date" name="date" value="'+lastDate+'" max="'+lastDate+'"></label><button class="btn primary" type="submit">Add score</button></form><p class="err" id="sc-err"></p></div>';
  const recent=[...S.scores].sort((a,b)=>a.date<b.date?1:-1).slice(0,8);
  h+='<div class="panel"><div class="head"><h2>Recent scores</h2></div>'+(recent.length?'<ul class="list">'+recent.map(x=>{
    const s=subjOf(x.sid),t=x.tid&&topicOf(x.tid);if(!s) return '';
    return '<li class="row" style="justify-content:space-between;--sc:'+col(s)+'"><span><i class="dot"></i><b>'+esc(x.name)+'</b> <span class="small muted">'+esc(s.name)+(t?' \u00b7 '+esc(t.name):'')+' \u00b7 '+fmtD(x.date)+'</span></span><span class="row"><span class="mono">'+x.score+'/'+x.max+'</span><button class="btn sm ghost" data-act="delscore" data-id="'+x.id+'" aria-label="Delete score">Remove</button></span></li>';
  }).join('')+'</ul>':'<p class="muted">No scores yet.</p>')+'</div></div>';
  return h;
}
function topicOpts(sid){return '<option value="">Whole subject</option>'+opts(S.topics.filter(t=>t.sid===sid).map(t=>[t.id,t.name]),'')}
function weekChart(days){
  const W=420,H=230,l=34,r=6,t=10,b=26;
  const maxH=Math.max(1,Math.ceil(Math.max(60,...days.map(d=>d.done+d.missed+d.planned))/60));
  const y=m=>t+(H-t-b)*(1-m/(maxH*60));
  const step=maxH>6?2:1,bw=(W-l-r)/days.length;
  let s='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Study minutes per day this week, split into done, missed and still planned">';
  for(let h=0;h<=maxH;h+=step) s+='<line class="gl" x1="'+l+'" x2="'+(W-r)+'" y1="'+y(h*60).toFixed(1)+'" y2="'+y(h*60).toFixed(1)+'"/><text class="ax" x="'+(l-6)+'" y="'+(y(h*60)+4).toFixed(1)+'" text-anchor="end">'+h+'h</text>';
  days.forEach((d,i)=>{
    const x=l+i*bw+bw*0.2,w=bw*0.6;let base=0;
    [['done','var(--good)'],['missed','var(--bad)'],['planned','var(--line)']].forEach(p=>{
      const v=d[p[0]];if(!v) return;
      s+='<rect x="'+x.toFixed(1)+'" y="'+y(base+v).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+(y(base)-y(base+v)).toFixed(1)+'" rx="2" fill="'+p[1]+'"'+(p[0]==='planned'?' stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 2"':'')+'/>';base+=v;
    });
    s+='<text class="ax" x="'+(x+w/2).toFixed(1)+'" y="'+(H-8)+'" text-anchor="middle"'+(d.today?' style="fill:var(--ink);font-weight:600"':'')+'>'+d.label+'</text>';
  });
  return s+'</svg>';
}
function viewProgress(){
  if(!S.subjects.length) return emptyState();
  const on=todayStr(),w0=weekStart(0),pw=weekStart(-1);
  const days=[];for(let i=0;i<7;i++){
    const d=addDays(w0,i),l=S.sessions.filter(x=>x.date===d);
    days.push({label:DOWN[dow(d)],today:d===on,done:l.filter(x=>x.status==='done').reduce((a,x)=>a+x.min,0),missed:l.filter(x=>x.status==='missed').reduce((a,x)=>a+x.min,0),planned:l.filter(x=>x.status==='planned').reduce((a,x)=>a+x.min,0)});
  }
  const wk=sessionsBetween(w0,addDays(w0,6)),dn=wk.filter(x=>x.status==='done'),pd=wk.filter(x=>x.status==='planned');
  const doneMin=dn.reduce((a,x)=>a+x.min,0),lastDone=sessionsBetween(pw,addDays(pw,6)).filter(x=>x.status==='done').reduce((a,x)=>a+x.min,0);
  const tdl=S.sessions.filter(x=>x.date===on),td=tdl.filter(x=>x.status==='done').length;
  const fin=wk.filter(x=>x.status!=='planned'),rate=fin.length?Math.round(dn.length/fin.length*100):null;
  let h='<div class="stats"><div class="stat"><span class="eyebrow">Today</span><b>'+td+'/'+tdl.length+'</b><span class="small muted">sessions done</span></div>'
   +'<div class="stat"><span class="eyebrow">This week</span><b>'+hrs(doneMin)+'</b><span class="small muted">'+(lastDone?(doneMin>=lastDone?'up':'down')+' from '+hrs(lastDone)+' last week':'studied so far')+'</span></div>'
   +'<div class="stat"><span class="eyebrow">Completion</span><b>'+(rate===null?'\u2013':rate+'%')+'</b><span class="small muted">of finished sessions</span></div>'
   +'<div class="stat"><span class="eyebrow">Streak</span><b>'+streak()+'</b><span class="small muted">day'+(streak()===1?'':'s')+' in a row</span></div></div>';
  h+='<div class="grid2"><div class="panel"><div class="head"><h2>Study time by day</h2></div>'+weekChart(days)+'<div class="legend"><span><i style="background:var(--good)"></i>Done</span><span><i style="background:var(--bad)"></i>Missed</span><span><i style="background:var(--line);border:1px dashed var(--muted)"></i>Still planned</span></div></div>';
  h+='<div class="panel"><div class="head"><h2>Syllabus covered</h2></div>'+S.subjects.map(s=>{const c=Math.round(coverage(s.id)*100),ts=S.topics.filter(t=>t.sid===s.id);
    return '<div style="--sc:'+col(s)+'"><div class="row" style="justify-content:space-between"><span><i class="dot"></i><b>'+esc(s.name)+'</b></span><span class="mono small">'+c+'% \u00b7 '+ts.filter(t=>t.done).length+'/'+ts.length+' topics</span></div><div class="bar"><i style="width:'+c+'%"></i></div></div>';}).join('')+'</div></div>';
  const line=x=>{const t=topicOf(x.tid),s=subjOf(x.sid);return t&&s?'<li class="row" style="--sc:'+col(s)+';justify-content:space-between"><span><i class="dot"></i>'+esc(t.name)+' <span class="small muted">'+esc(s.name)+'</span></span><span class="small muted mono">'+DOWN[dow(x.date)]+' '+t12(x.start)+'</span></li>':''};
  h+='<div class="grid2"><div class="panel"><div class="head"><h2>Completed this week</h2><span class="pill good">'+dn.length+'</span></div>'+(dn.length?'<ul class="list">'+dn.sort((a,b)=>a.date===b.date?bySt(a,b):(a.date<b.date?-1:1)).map(line).join('')+'</ul>':'<p class="muted">Nothing completed yet this week.</p>')+'</div>'
   +'<div class="panel"><div class="head"><h2>Still to do this week</h2><span class="pill">'+pd.length+'</span></div>'+(pd.length?'<ul class="list">'+pd.sort((a,b)=>a.date===b.date?bySt(a,b):(a.date<b.date?-1:1)).map(line).join('')+'</ul>':'<p class="muted">All planned sessions for this week are finished.</p>')+'</div></div>';
  return h;
}
function recs(){
  const on=todayStr(),R=[],an=analysis();
  S.subjects.forEach(s=>{
    const n=diffDays(s.exam,on);if(n<0) return;
    const sh=S.short[s.id]||0,c=Math.round(coverage(s.id)*100);
    if(sh>0){
      const per=Math.max(1,Math.round(sh/Math.max(1,n)));
      R.push({sev:3,tag:'Urgent',cls:'bad',title:'Not enough time scheduled for '+s.name,text:'Your exam is in '+n+' day'+(n===1?'':'s')+' and the syllabus is '+c+'% covered. About '+hrs(sh)+' of study does not fit in your current hours. That is roughly '+per+' extra minute'+(per===1?'':'s')+' a day, or you could drop a low-priority topic.',act:'setup',actLabel:'Adjust study hours'});
    } else if(n<=7&&c<70) R.push({sev:3,tag:'Urgent',cls:'bad',title:s.name+' exam in '+n+' day'+(n===1?'':'s'),text:'Only '+c+'% of the syllabus is covered. Focus on the highest-weighted topics first and leave low-priority ones for revision.'});
  });
  an.forEach(a=>{
    const st=status(a);
    if(st.cls==='bad'||st.cls==='warn') R.push({sev:2,tag:'Focus',cls:'warn',title:'Strengthen '+a.s.name,text:'Your average is '+Math.round(a.avg)+'%.'+(a.weak.length?' Weakest areas: '+a.weak.slice(0,3).map(t=>t.name).join(', ')+'.':'')+' Do past-paper questions on these before reading more notes, then check the answers and note each mistake.'});
    if(a.trend!==null&&a.trend<=-8) R.push({sev:2,tag:'Focus',cls:'warn',title:'Scores in '+a.s.name+' are dropping',text:'Recent results are '+Math.abs(Math.round(a.trend))+' points lower than earlier ones. Review the mistakes in your last two tests and add a short revision session this week.'});
    if(a.avg===null&&S.topics.some(t=>t.sid===a.s.id)) R.push({sev:1,tag:'Habit',cls:'',title:'Log a score for '+a.s.name,text:'There are no scores for this subject yet. A single quiz result lets the planner tell strong topics from weak ones.',act:'performance',actLabel:'Log a score'});
  });
  const ad=adherence();
  if(ad.rate!==null&&ad.done+ad.missed>=4&&ad.rate<0.6) R.push({sev:2,tag:'Focus',cls:'warn',title:'You missed '+ad.missed+' of your last '+(ad.done+ad.missed)+' sessions',text:'A plan you can finish beats a bigger plan you skip. Shorter sessions are easier to start, and the planner will fit more of them in the same hours.',act:S.profile.sessionLen>25?'len25':null,actLabel:'Use 25-minute sessions'});
  const sr=slotRates(),ks=Object.keys(sr).filter(k=>sr[k].n>=3);
  if(ks.length>=2){
    ks.sort((a,b)=>sr[b].d/sr[b].n-sr[a].d/sr[a].n);const b=ks[0],w=ks[ks.length-1];
    if(sr[b].d/sr[b].n-sr[w].d/sr[w].n>=0.2) R.push({sev:1,tag:'Habit',cls:'',title:'You finish more in the '+b,text:'You completed '+Math.round(sr[b].d/sr[b].n*100)+'% of '+b+' sessions but only '+Math.round(sr[w].d/sr[w].n*100)+'% in the '+w+'. Put your hardest topics in the '+b+' and keep the '+w+' for light review.'});
  }
  const felt=S.sessions.filter(x=>x.felt).slice(-10),hard=felt.filter(x=>x.felt==='hard').length;
  if(hard>=3) R.push({sev:1,tag:'Habit',cls:'',title:'Many sessions felt hard',text:hard+' of your last '+felt.length+' rated sessions felt hard. Try one concept per session, close your notes and write down what you remember, then revisit it two days later.'});
  const low=S.topics.filter(t=>!t.done&&t.conf<=2&&subjOf(t.sid)&&subjOf(t.sid).exam>on);
  if(low.length) R.push({sev:1,tag:'Habit',cls:'',title:'Low confidence: '+low.slice(0,3).map(t=>t.name).join(', ')+(low.length>3?' and '+(low.length-3)+' more':''),text:'Learn these in short sessions spread over several days rather than one long block, and test yourself at the end of each.'});
  const st=streak();
  if(st>=3) R.push({sev:0,tag:'Win',cls:'good',title:st+'-day study streak',text:'You have studied '+st+' days in a row. Keep tomorrow\u2019s first session short and easy so the streak is simple to extend.'});
  const w0=weekStart(0),fin=sessionsBetween(w0,addDays(w0,6)).filter(x=>x.status!=='planned');
  if(fin.length>=4&&fin.filter(x=>x.status==='done').length/fin.length>=0.8) R.push({sev:0,tag:'Win',cls:'good',title:'Strong week',text:'You finished '+Math.round(fin.filter(x=>x.status==='done').length/fin.length*100)+'% of your sessions this week. That pace is on track.'});
  R.sort((a,b)=>b.sev-a.sev);return R.slice(0,9);
}
function viewCoach(){
  if(!S.subjects.length) return emptyState();
  const R=recs();
  let h='<div class="panel"><div class="head"><h2>Suggestions from your data</h2><span class="small muted">Built from your scores, sessions and exam dates</span></div>';
  if(!R.length) h+='<p class="muted">Nothing to suggest yet. Mark a few sessions and log a score to get tailored advice.</p>';
  R.forEach(r=>{h+='<div class="rec"><div class="row"><span class="pill '+r.cls+'">'+r.tag+'</span></div><b>'+esc(r.title)+'</b><p class="small muted">'+esc(r.text)+'</p>'+(r.act?'<div><button class="btn sm" data-act="'+r.act+'">'+esc(r.actLabel)+'</button></div>':'')+'</div>'});
  h+='</div>';
  if(sample){
    h+='<div class="panel"><div class="head"><h2>Ask Claude for a coaching note</h2></div><p class="small muted">Claude reads a summary of your subjects, scores and habits (no personal details) and writes suggestions specific to your plan.</p><div><button class="btn primary" data-act="coach"'+(coachBusy?' disabled':'')+'>'+(coachBusy?'Thinking\u2026':(coachText?'Ask again':'Get coaching'))+'</button></div><p class="err" id="coach-err">'+esc(coachErr)+'</p><div class="ai" id="coach-out">'+esc(coachText)+'</div></div>';
  }
  return h;
}
function summary(){
  const on=todayStr(),an=analysis(),ad=adherence(),sr=slotRates(),f={easy:0,ok:0,hard:0};
  S.sessions.forEach(x=>{if(x.felt&&f[x.felt]!==undefined) f[x.felt]++});
  return {today:on,subjects:an.map(a=>({name:a.s.name,examInDays:diffDays(a.s.exam,on),syllabusCoveredPct:Math.round(coverage(a.s.id)*100),avgScorePct:a.avg===null?null:Math.round(a.avg),scoreTrendPts:a.trend===null?null:Math.round(a.trend),weakTopics:a.weak.map(t=>t.name),hoursLeft:+(remFor(a.s.id)/60).toFixed(1),hoursPlannedBeforeExam:+(plannedFor(a.s.id)/60).toFixed(1),hoursShort:+((S.short[a.s.id]||0)/60).toFixed(1)})),
    last7days:{sessionsDone:ad.done,sessionsMissed:ad.missed},completionBySlot:Object.keys(sr).reduce((o,k)=>{o[k]=Math.round(sr[k].d/sr[k].n*100)+'% of '+sr[k].n;return o},{}),streakDays:streak(),sessionLengthMin:S.profile.sessionLen,weeklyHoursAvailable:S.profile.hours.reduce((a,b)=>a+b,0),sessionFeedback:f};
}
async function askCoach(){
  if(!sample||coachBusy) return;
  coachBusy=true;coachErr='';renderView();
  const prompt='You are a practical study coach. Below is JSON about one student\'s study plan. Write 5 specific suggestions to improve their learning efficiency and reach their exam goals. Name subjects and topics from the data. Use only facts in the data. Plain text, one suggestion per line starting with "- ", no markdown, at most 60 words each.\n\n'+JSON.stringify(summary());
  try{
    const res=await sample(prompt,{modelTier:'default',cache:false,onText:o=>{coachText=o.text;const el=$('#coach-out');if(el) el.textContent=o.text;}});
    coachText=res.text;
  }catch(e){
    coachErr=e&&e.code==='not_granted'?'Permission was not given, so no coaching note was requested.':e&&e.code==='rate_limited'?'Too many requests. Try again in a minute.':'Claude could not answer just now. The suggestions above still work.';
  }
  coachBusy=false;if(S.tab==='coach') renderView();
}
function viewSetup(){
  const P=S.profile,order=[1,2,3,4,5,6,0];
  let h='<div class="panel"><div class="head"><h2>Study time and preferences</h2><span class="small muted">Weekly total: <b class="mono" id="wk-total">'+P.hours.reduce((a,b)=>a+b,0)+'</b> h</span></div>'
   +'<div class="hours">'+order.map(g=>'<label class="f">'+DOWN[g]+' (hours)<input type="number" min="0" max="16" step="0.5" value="'+P.hours[g]+'" data-kind="profile" data-f="hours" data-d="'+g+'"></label>').join('')+'</div>'
   +'<div class="srow"><label class="f">Weekday start<input type="time" value="'+P.startWeekday+'" data-kind="profile" data-f="startWeekday"></label><label class="f">Weekend start<input type="time" value="'+P.startWeekend+'" data-kind="profile" data-f="startWeekend"></label>'
   +'<label class="f">Session length<select data-kind="profile" data-f="sessionLen">'+opts([[25,'25 min'],[40,'40 min'],[50,'50 min'],[60,'60 min'],[90,'90 min']],P.sessionLen)+'</select></label>'
   +'<label class="f">Short break<select data-kind="profile" data-f="breakLen">'+opts([[5,'5 min'],[10,'10 min'],[15,'15 min']],P.breakLen)+'</select></label>'
   +'<label class="f">Study style<select data-kind="profile" data-f="style">'+opts([['rotate','Mix subjects in a day'],['deep','Stay on one subject longer']],P.style)+'</select></label>'
   +'<label class="f">Hardest topics<select data-kind="profile" data-f="hardFirst">'+opts([['1','First, while I am fresh'],['0','After a warm-up']],P.hardFirst?'1':'0')+'</select></label></div>'
   +'<p class="small muted">Every third session is followed by a break twice as long as the short break.</p></div>';
  h+='<div class="head"><h2>Subjects and topics</h2></div>';
  S.subjects.forEach(s=>{
    const ts=S.topics.filter(t=>t.sid===s.id);
    h+='<div class="panel" style="--sc:'+col(s)+'"><div class="srow"><label class="f grow">Subject<input value="'+esc(s.name)+'" maxlength="40" data-kind="subject" data-f="name" data-id="'+s.id+'"></label>'
     +'<label class="f">Exam date<input type="date" value="'+s.exam+'" data-kind="subject" data-f="exam" data-id="'+s.id+'"></label>'
     +'<label class="f">Difficulty<select data-kind="subject" data-f="difficulty" data-id="'+s.id+'">'+opts(LV,s.difficulty)+'</select></label>'
     +'<label class="f">Importance<select data-kind="subject" data-f="importance" data-id="'+s.id+'">'+opts(IMP,s.importance)+'</select></label>'
     +'<button class="btn sm ghost" data-act="delsubject" data-id="'+s.id+'">Remove subject</button></div>';
    ts.forEach(t=>{
      h+='<div class="trow"><label class="f chk"><input type="checkbox" '+(t.done?'checked ':'')+'data-act="toggle" data-id="'+t.id+'" aria-label="Topic finished"> Finished</label>'
       +'<label class="f grow">Topic<input value="'+esc(t.name)+'" maxlength="60" data-kind="topic" data-f="name" data-id="'+t.id+'"></label>'
       +'<label class="f">Difficulty<select data-kind="topic" data-f="diff" data-id="'+t.id+'">'+opts(LV,t.diff)+'</select></label>'
       +'<label class="f">Hours needed<input type="number" min="0.5" max="60" step="0.5" value="'+t.hours+'" data-kind="topic" data-f="hours" data-id="'+t.id+'"></label>'
       +'<label class="f">Confidence<select data-kind="topic" data-f="conf" data-id="'+t.id+'">'+opts(CONF,t.conf)+'</select></label>'
       +'<button class="btn sm ghost" data-act="deltopic" data-id="'+t.id+'">Remove</button></div>';
    });
    h+='<form data-form="topic" data-sid="'+s.id+'" class="trow"><label class="f grow">New topic<input name="name" placeholder="e.g. Trigonometric identities" maxlength="60" required></label><label class="f">Difficulty<select name="diff">'+opts(LV,3)+'</select></label><label class="f">Hours needed<input type="number" name="hours" min="0.5" max="60" step="0.5" value="3"></label><button class="btn sm" type="submit">Add topic</button></form></div>';
  });
  const t=addDays(todayStr(),30);
  h+='<div class="panel"><div class="head"><h2>Add a subject</h2></div><form data-form="subject" class="srow"><label class="f grow">Subject<input name="name" placeholder="e.g. Biology" maxlength="40" required></label><label class="f">Exam date<input type="date" name="exam" value="'+t+'" min="'+addDays(todayStr(),1)+'" required></label><label class="f">Difficulty<select name="difficulty">'+opts(LV,3)+'</select></label><label class="f">Importance<select name="importance">'+opts(IMP,3)+'</select></label><button class="btn primary" type="submit">Add subject</button></form><p class="err" id="sub-err"></p></div>';
  return h;
}
const VIEWS={today:viewToday,week:viewWeek,priorities:viewPriorities,performance:viewPerformance,progress:viewProgress,coach:viewCoach,setup:viewSetup};

/* ---------- render ---------- */
function renderNav(){
  const nav=$('#nav'),sl=nav.scrollLeft;
  nav.innerHTML=TABS.map(a=>'<button role="tab" aria-selected="'+(S.tab===a[0])+'" data-act="tab" data-id="'+a[0]+'">'+a[1]+'</button>').join('');
  nav.scrollLeft=sl;
}
function renderBanner(){
  $('#banner').innerHTML=S.example?'<div class="banner"><span>You are looking at example data so you can see how the planner works.</span><button class="btn sm" data-act="fresh">Start with my own subjects</button></div>':'';
}
function renderView(){$('#view').innerHTML=(VIEWS[S.tab]||viewToday)()}
function renderAll(){$('#today').textContent=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});renderBanner();renderNav();renderView()}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');if(!el||el.tagName==='INPUT') return;
  const a=el.dataset.act,id=el.dataset.id;
  if(a==='tab'){S.tab=id;save();renderNav();renderView();window.scrollTo(0,0);}
  else if(a==='done') setStatus(id,'done');
  else if(a==='miss') setStatus(id,'missed');
  else if(a==='undo') setStatus(id,'planned');
  else if(a==='felt') feedback(id,el.dataset.v);
  else if(a==='wk'){weekOff=el.dataset.v==='0'?0:weekOff+Number(el.dataset.v);renderView();}
  else if(a==='rebuild') regen('Plan rebuilt from your current priorities, hours and progress.');
  else if(a==='showall'){showAll=!showAll;renderView();}
  else if(a==='performance'||a==='setup'){S.tab=a;save();renderNav();renderView();window.scrollTo(0,0);}
  else if(a==='len25'){S.profile.sessionLen=25;regen('Sessions are now 25 minutes. The plan has more, shorter sessions.');}
  else if(a==='coach') askCoach();
  else if(a==='delscore'){S.scores=S.scores.filter(x=>x.id!==id);regen('Priorities updated after removing a score.');}
  else if(a==='delsubject'){S.subjects=S.subjects.filter(x=>x.id!==id);S.topics=S.topics.filter(x=>x.sid!==id);S.scores=S.scores.filter(x=>x.sid!==id);S.sessions=S.sessions.filter(x=>x.sid!==id);regen('Subject removed and the plan rebuilt.');renderBanner();}
  else if(a==='deltopic'){S.topics=S.topics.filter(x=>x.id!==id);S.sessions=S.sessions.filter(x=>x.tid!==id||x.status!=='planned');S.scores.forEach(x=>{if(x.tid===id) x.tid=null});regen('Topic removed and the plan rebuilt.');}
  else if(a==='fresh'){S.subjects=[];S.topics=[];S.scores=[];S.sessions=[];S.short={};S.example=false;S.note=null;S.tab='setup';save();renderAll();}
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='sc-sid'){$('#sc-tid').innerHTML=topicOpts(el.value);return}
  if(el.dataset.act==='toggle'){
    const t=topicOf(el.dataset.id);if(!t) return;
    t.manual=true;t.done=el.checked;
    if(t.done) t.studied=Math.max(t.studied,t.hours*60);else if(t.studied>=t.hours*60) t.studied=Math.max(0,t.hours*60-60);
    regen(t.name+(t.done?' marked as finished.':' reopened.')+' The plan was rebuilt.',false);return;
  }
  const k=el.dataset.kind;if(!k) return;
  const f=el.dataset.f;let v=el.value;
  if(k==='profile'){
    const P=S.profile;
    if(f==='hours'){P.hours[Number(el.dataset.d)]=clamp(parseFloat(v)||0,0,16);el.value=P.hours[Number(el.dataset.d)];const w=$('#wk-total');if(w) w.textContent=P.hours.reduce((a,b)=>a+b,0);}
    else if(f==='sessionLen'||f==='breakLen') P[f]=Number(v);
    else if(f==='hardFirst') P.hardFirst=v==='1';
    else if(v) P[f]=v;
    regen('Plan rebuilt after you changed your study settings.',false);return;
  }
  if(k==='subject'){
    const s=subjOf(el.dataset.id);if(!s) return;
    if(f==='name'){v=v.trim();if(!v){el.value=s.name;return}s.name=v;}
    else if(f==='exam'){if(!v){el.value=s.exam;return}s.exam=v;}
    else s[f]=Number(v);
    regen('Plan rebuilt after you edited '+s.name+'.',false);return;
  }
  if(k==='topic'){
    const t=topicOf(el.dataset.id);if(!t) return;
    if(f==='name'){v=v.trim();if(!v){el.value=t.name;return}t.name=v;}
    else if(f==='hours'){t.hours=clamp(parseFloat(v)||t.hours,0.5,60);el.value=t.hours;fixDone(t);}
    else t[f]=Number(v);
    regen('Plan rebuilt after you edited '+t.name+'.',false);
  }
});
document.addEventListener('submit',e=>{
  const f=e.target.closest('form[data-form]');if(!f) return;e.preventDefault();
  const fd=new FormData(f),kind=f.dataset.form;
  if(kind==='subject'){
    const name=(fd.get('name')||'').trim(),exam=fd.get('exam');
    if(!name||!exam||exam<=todayStr()){$('#sub-err').textContent='Enter a name and an exam date after today.';return}
    const used=new Set(S.subjects.map(s=>s.color%6));let c=0;while(used.has(c)&&c<5) c++;
    S.subjects.push({id:uid(),name,color:c,exam,difficulty:Number(fd.get('difficulty')),importance:Number(fd.get('importance'))});
    regen(name+' added. Add its topics so it appears in your plan.');
  }else if(kind==='topic'){
    const name=(fd.get('name')||'').trim();if(!name) return;
    S.topics.push({id:uid(),sid:f.dataset.sid,name,diff:Number(fd.get('diff')),hours:clamp(parseFloat(fd.get('hours'))||3,0.5,60),conf:3,studied:0,done:false,misses:0,revs:0,manual:false});
    regen(name+' added and the plan rebuilt.');
  }else if(kind==='score'){
    const score=parseFloat(fd.get('score')),max=parseFloat(fd.get('max')),err=$('#sc-err');
    if(!(max>0)||!(score>=0)||score>max){err.textContent='Enter a score between 0 and the maximum.';return}
    const sid=fd.get('sid'),s=subjOf(sid);
    S.scores.push({id:uid(),sid,tid:fd.get('tid')||null,name:(fd.get('name')||'').trim()||'Test',score,max,date:fd.get('date')||todayStr()});
    regen('Priorities updated using your new '+(s?s.name:'')+' score.');
  }
});

/* ---------- start ---------- */
S=load()||seed();setS(S);
const n=rollover();
generatePlan();
S.note={text:n?n+' session'+(n>1?'s':'')+' from earlier days were never marked, so they count as missed and have been rescheduled.':(S.example?'Your plan is built from the priorities below. Mark sessions as done or skipped and it will adjust.':'Plan refreshed for today.')};
save();renderAll();
(async()=>{try{if(window.claude&&window.claude.use){sample=await window.claude.use('sample');if(sample&&S.tab==='coach') renderView();}}catch(e){sample=null}})();
})();
