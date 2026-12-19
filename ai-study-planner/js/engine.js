/* Study planner engine: scheduling, prioritisation and score analysis.
   Pure logic with no DOM access, so it runs in the browser and in Node tests. */
(function(root){
'use strict';
const DAY=864e5;
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parse=s=>{const a=s.split('-').map(Number);return new Date(a[0],a[1]-1,a[2])};
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const diffDays=(a,b)=>Math.round((parse(a)-parse(b))/DAY);
const todayStr=()=>iso(new Date());
const dow=s=>parse(s).getDay();
const toMin=t=>{const a=t.split(':').map(Number);return a[0]*60+a[1]};
const fromMin=m=>pad(Math.floor(m/60))+':'+pad(m%60);
const uid=()=>Math.random().toString(36).slice(2,9);
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
let S=null;
function setS(x){S=x}

function seed(){
  const t=todayStr();
  const subjects=[
    {id:'s1',name:'Mathematics',color:0,exam:addDays(t,12),difficulty:4,importance:5},
    {id:'s2',name:'Physics',color:1,exam:addDays(t,16),difficulty:4,importance:4},
    {id:'s3',name:'Chemistry',color:2,exam:addDays(t,21),difficulty:3,importance:4},
    {id:'s4',name:'English',color:3,exam:addDays(t,26),difficulty:2,importance:3}];
  const T=[['t1','s1','Integration techniques',4,5,2,120,0,2],['t2','s1','Differentiation rules',3,3,4,180,1,0],
    ['t3','s1','Matrices and determinants',4,4,3,60,0,0],['t4','s1','Probability',3,3,3,0,0,0],['t5','s1','Vectors and 3D geometry',4,4,3,0,0,0],
    ['t6','s2','Electrostatics',4,4,3,90,0,0],['t7','s2','Current electricity',3,3,4,120,0,0],['t8','s2','Ray and wave optics',4,4,2,0,0,1],['t9','s2','Modern physics',3,3,3,0,0,0],
    ['t10','s3','Organic reactions',5,5,1,60,0,1],['t11','s3','Chemical kinetics',3,3,3,60,0,0],['t12','s3','Thermodynamics',4,3,3,0,0,0],['t13','s3','Periodic table trends',2,2,5,120,1,0],
    ['t14','s4','Poetry analysis',2,2,4,60,0,0],['t15','s4','Essay writing',2,3,3,0,0,0],['t16','s4','Grammar and usage',1,2,4,0,0,0],['t17','s4','Prose and drama',2,3,3,0,0,0]];
  const topics=T.map(a=>({id:a[0],sid:a[1],name:a[2],diff:a[3],hours:a[4],conf:a[5],studied:a[6],done:!!a[7],misses:a[8],revs:0,manual:false}));
  const sc=[['s1','t1','Integration quiz',54,9],['s1','t2','Differentiation test',82,14],['s1',null,'Mock paper 1',63,5],
    ['s2','t6','Unit test 1',71,12],['s2','t8','Optics quiz',48,6],['s2',null,'Mock paper 1',58,3],
    ['s3','t10','Organic reactions quiz',41,8],['s3','t11','Kinetics worksheet',66,4],
    ['s4','t14','Poetry response',78,11],['s4',null,'Essay draft',74,2]];
  const scores=sc.map(a=>({id:uid(),sid:a[0],tid:a[1],name:a[2],score:a[3],max:100,date:addDays(t,-a[4])}));
  const pat=[['done','done','missed'],['done','done'],['done','missed','missed'],['done','done','done'],['done','done'],null,null];
  const cyc=['t1','t6','t10','t3','t14','t8','t11'];
  const sessions=[];let c=0;
  for(let i=1;i<=7;i++){
    const d=addDays(t,-i),g=dow(d),wk=(g===0||g===6);
    const st=wk?['missed','missed','done']:pat[i-1];
    if(!st) continue;
    let cur=toMin(wk?'09:00':'17:30');
    st.forEach(s=>{const tid=cyc[c++%cyc.length];const tp=topics.find(x=>x.id===tid);
      sessions.push({id:uid(),date:d,tid:tid,sid:tp.sid,min:50,start:fromMin(cur),brk:10,kind:'study',status:s});cur+=60;});
  }
  return {v:1,example:true,tab:'today',note:null,short:{},
    profile:{hours:[3,2.5,2.5,2.5,2.5,2,4],startWeekday:'17:30',startWeekend:'09:00',sessionLen:50,breakLen:10,style:'rotate',hardFirst:true},
    subjects,topics,scores,sessions};
}

const subjOf=id=>S.subjects.find(s=>s.id===id);
const topicOf=id=>S.topics.find(t=>t.id===id);
const remainingMin=t=>t.done?0:Math.max(0,Math.round(t.hours*60-t.studied));
function coverage(sid){
  const ts=S.topics.filter(t=>t.sid===sid);if(!ts.length) return 1;
  const tot=ts.reduce((a,t)=>a+t.hours,0);const rem=ts.reduce((a,t)=>a+remainingMin(t)/60,0);
  return clamp(1-rem/tot,0,1);
}
function wmean(list){
  const s=[...list].sort((a,b)=>a.date<b.date?-1:1);let w=0,t=0;
  s.forEach((x,i)=>{const k=1+i*0.5;w+=k;t+=k*x.score/x.max});return t/w;
}
function perfTopic(t){const l=S.scores.filter(x=>x.tid===t.id);return l.length?wmean(l):null}
function perfFor(t){
  const p=perfTopic(t);if(p!==null) return p;
  const l=S.scores.filter(x=>x.sid===t.sid);return l.length?wmean(l):null;
}
const W={urgency:.30,diff:.20,imp:.20,weak:.20,gap:.10};
function priority(t,on){
  const s=subjOf(t.sid);const days=Math.max(1,diffDays(s.exam,on));
  const p=perfFor(t);const conf=(5-t.conf)/4;
  const parts={
    urgency:1/(1+days/14),
    diff:(t.diff*0.6+s.difficulty*0.4)/5,
    imp:s.importance/5,
    weak:p===null?conf:0.6*(1-p)+0.4*conf,
    gap:1-coverage(s.id)};
  let raw=0;for(const k in W) raw+=W[k]*parts[k];
  const boost=Math.min(0.1,(t.misses||0)*0.03);
  return {score:Math.round(100*Math.min(1,raw+boost)),parts,days,boost};
}
function ranking(on){
  return S.topics.filter(t=>{const s=subjOf(t.sid);return s&&s.exam>on&&!t.done})
    .map(t=>({t,s:subjOf(t.sid),p:priority(t,on)})).sort((a,b)=>b.p.score-a.p.score);
}
function slotsFor(budget,L,B){
  const out=[];let used=0;
  while(used+L<=budget){out.push(0);used+=L;const b=(out.length%3===0)?B*2:B;out[out.length-1]=b;used+=b;}
  if(out.length) out[out.length-1]=0;
  return out;
}
function spread(a){
  for(let i=1;i<a.length;i++){
    if(a[i].s.id===a[i-1].s.id){
      for(let j=i+1;j<a.length;j++){
        if(a[j].s.id!==a[i-1].s.id&&(i+1>=a.length||a[j].s.id!==(a[i+1]&&a[i+1].s.id)||true)){const x=a[i];a[i]=a[j];a[j]=x;break;}
      }
    }
  }
}
function generatePlan(){
  const on=todayStr(),P=S.profile,L=P.sessionLen,B=P.breakLen;
  S.sessions=S.sessions.filter(x=>x.date<on||x.status!=='planned');
  const pool=[];
  S.topics.forEach(t=>{
    const s=subjOf(t.sid);if(!s||s.exam<=on) return;
    const rem=remainingMin(t);const blocks=Math.ceil(rem/L);
    if(blocks>0) pool.push({t,s,kind:'study',blocks,init:blocks,rem});
    else if(t.done&&(t.revs||0)<1&&diffDays(s.exam,on)<=21) pool.push({t,s,kind:'revision',blocks:1,init:1,rem:0});
  });
  const maxExam=Math.max(0,...S.subjects.map(s=>diffDays(s.exam,on)));
  const horizon=clamp(maxExam,7,75);
  for(let i=0;i<horizon;i++){
    const d=addDays(on,i),g=dow(d);
    let budget=P.hours[g]*60;
    let start=toMin((g===0||g===6)?P.startWeekend:P.startWeekday);
    if(i===0){
      const used=S.sessions.filter(x=>x.date===d).reduce((a,x)=>a+x.min+(x.brk||0),0);
      budget-=used;
      const n=new Date();start=Math.max(start,Math.ceil((n.getHours()*60+n.getMinutes())/15)*15);
    }
    budget=Math.min(budget,1410-start);
    const slots=slotsFor(budget,L,B);
    if(!slots.length) continue;
    const score=new Map(pool.map(it=>[it,priority(it.t,d).score*(it.kind==='revision'?0.6:1)]));
    const cnt={},picked=[];let prev=null;
    for(let k=0;k<slots.length;k++){
      let best=null,bs=-1;
      for(const it of pool){
        if(it.blocks<=0||it.s.exam<=d||(cnt[it.t.id]||0)>=3) continue;
        let sc=score.get(it)*Math.pow(0.8,cnt[it.t.id]||0);
        if(prev===it.s.id) sc*=(P.style==='rotate'?0.55:1.1);
        if(sc>bs){bs=sc;best=it}
      }
      if(!best) break;
      best.blocks--;cnt[best.t.id]=(cnt[best.t.id]||0)+1;prev=best.s.id;picked.push(best);
    }
    picked.sort((a,b)=>P.hardFirst?b.t.diff-a.t.diff:a.t.diff-b.t.diff);
    if(P.style==='rotate') spread(picked);
    let cur=start;
    picked.forEach((it,k)=>{
      const brk=k<picked.length-1?slots[k]:0;
      S.sessions.push({id:uid(),date:d,tid:it.t.id,sid:it.s.id,min:L,start:fromMin(cur),brk,kind:it.kind,status:'planned'});
      cur+=L+brk;
    });
  }
  S.short={};
  pool.forEach(it=>{
    if(it.kind!=='study') return;
    const left=Math.max(0,it.rem-(it.init-it.blocks)*L);
    if(left>0) S.short[it.s.id]=(S.short[it.s.id]||0)+left;
  });
}
function rollover(){
  const on=todayStr();let n=0;
  S.sessions.forEach(x=>{
    if(x.date<on&&x.status==='planned'){x.status='missed';x.auto=true;const t=topicOf(x.tid);if(t) t.misses=(t.misses||0)+1;n++;}
  });
  return n;
}
function fixDone(t){if(!t.manual) t.done=t.studied>=t.hours*60}
function analysis(){
  return S.subjects.map(s=>{
    const sc=S.scores.filter(x=>x.sid===s.id).sort((a,b)=>a.date<b.date?-1:1);
    const pcts=sc.map(x=>x.score/x.max*100);
    const a=avg(pcts);let trend=null;
    if(pcts.length>=3){const h=Math.floor(pcts.length/2);trend=avg(pcts.slice(h))-avg(pcts.slice(0,h));}
    else if(pcts.length===2) trend=pcts[1]-pcts[0];
    const weak=S.topics.filter(t=>{
      if(t.sid!==s.id||t.done) return false;
      const p=perfTopic(t);return p!==null?p<0.6:t.conf<=2;
    });
    return {s,avg:a,trend,pcts,weak};
  });
}
function status(a){
  if(a.avg===null) return {label:'No scores yet',cls:''};
  if(a.avg<50) return {label:'Critical',cls:'bad'};
  if(a.avg<65) return {label:'Needs attention',cls:'warn'};
  if(a.avg>=80) return {label:'Strong',cls:'good'};
  return {label:'On track',cls:''};
}
const api={DAY,pad,iso,parse,addDays,diffDays,todayStr,dow,toMin,fromMin,uid,clamp,avg,setS,getS:()=>S,seed,subjOf,topicOf,remainingMin,coverage,perfTopic,perfFor,priority,ranking,generatePlan,rollover,fixDone,analysis,status};
if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.StudyEngine=api;
})(typeof window!=='undefined'?window:globalThis);
