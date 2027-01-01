'use strict';
// The business sensor and the agent have different jobs. The sensor can report
// measurements, never goals, permissions, file paths, commands or destinations.
const fs=require('node:fs'),path=require('node:path');
const {execFile}=require('node:child_process');
const {digest,test}=require('./whirlhouse-tree');
const hour=3600000,period=6*hour,week=168*hour;
const numeric=x=>Number.isSafeInteger(x)&&x>=0;
const valid=w=>w&&['starts','completions','intents','active_paid_records','refunded_records','open_now'].every(k=>numeric(w[k]));
const short=w=>valid(w)?{starts:w.starts,completions:w.completions,intents:w.intents}:null;
const definitions={
  'search-title':{
    label:'Clarify the homepage title',
    goal:'The public homepage title currently contains only the brand. Give a first-time reader a clear reason to open it. Change only the root title literal in the existing route table. Keep the full brand, state the concrete task the product helps with, use 30 to 65 characters, and avoid promises, hype or invented claims. Keep the existing double quotes. Preserve descriptions, other routes, metadata helpers, indexing, pricing and all page content. Add the approved Node test using the real route lookup from the TypeScript source on Node 24 and check that the title conveys more than the brand. No site requests, customer data or publishing.',
    score:130,metric:'Public title → weekly starts'
  },
  'result-path':{
    label:'Check the next step after completion',
    goal:'Inspect how a person who finished the free assessment understands their next step. Verify a concrete navigation, clarity or accessibility gap before editing. Make the smallest correction in the result panel only. Preserve the existing offer, scoring, free path, tracking, price, payments, fields and consent. Skip if no clear defect. No network requests or publishing.',
    score:155,metric:'Weekly completions → checkout intents'
  }
};
function read(home,now=Date.now()){
  try{
    const file=path.join(home,'whirlhouse-signals.json'),st=fs.lstatSync(file);
    if(!st.isFile()||st.uid!==process.getuid()||st.mode&0o077||st.size>64000)return;
    const s=JSON.parse(fs.readFileSync(file,'utf8')),at=Date.parse(s.at);
    if(s.schema!==1||!Array.isArray(s.rows)||s.rows.some(x=>!x||typeof x.id!=='string')||!Number.isFinite(at)||at>now+60000)return;
    return {...s,due:at+period,stale:now-at>period+hour};
  }catch{return;}
}
function eligibleScope(scope){
  const safe=f=>typeof f==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_./-]{1,180}$/.test(f)&&!f.includes('..');
  return Array.isArray(scope?.files)&&scope.files.length>0&&scope.files.length<=8&&scope.files.every(safe)&&
    Array.isArray(scope.tests)&&scope.tests.every(f=>scope.files.includes(f)&&f.endsWith('.test.mjs'));
}
function brief(kind,scope,base){
  const d=definitions[kind];
  if(!d||!eligibleScope(scope))return;
  return {base,goal:d.goal,score:d.score,files:scope.files,tests:scope.tests};
}
function projected(j,row,at,prior){
  // The implementation baseline travels with the assignment. Start a NEW
  // observation window only after both provider and public output agree.
  const x=j.experiment,change=row?.worker;
  const key=j.id;
  if(prior?.final)return prior;
  if(!x||!j.commit||!row||!change||!x.identity||!/^[a-f0-9]{64}$/.test(change.identity)||
    !Number.isFinite(Date.parse(at))||!Number.isFinite(Date.parse(change.deployed))||
    !(Date.parse(change.deployed)>Date.parse(j.at)&&Date.parse(change.deployed)<=Date.parse(at))||
    row.liveCandidate!==j.commit||change.identity===x.identity)return prior?.start?{key,phase:'interrupted',start:prior.start}:null;
  if(prior?.phase==='interrupted'||prior?.start&&prior.identity!==change.identity)return {key,phase:'interrupted',start:prior.start};
  const start=prior?.start||at;
  const observing={key,phase:'measuring',identity:change.identity,start,due:prior?.due||new Date(Date.parse(start)+week).toISOString()};
  if(Date.parse(at)<Date.parse(observing.due)||!valid(row.week))return prior||observing;
  const after=short(row.week),before=x.before;
  const risk=row.week.open_now>0||row.week.refunded_records>0||row.health!=='ok'||!row.path;
  // Compare non-overlapping windows. A low-volume baseline can establish a
  // milestone but cannot support a lift claim. Never add rolling totals.
  const result=x.kind==='result-path';
  const enough=w=>w&&(result?w.completions>=5:w.starts>=10);
  const volume=result?'completions':'starts',outcome=result?'intents':'completions';
  const decision=risk?'protect':!enough(after)?'more-evidence':
    !after[outcome]?'investigate':!enough(before)?'milestone':
    after[outcome]>before[outcome]&&after[volume]>=before[volume]?'repeat':
    after[outcome]<before[outcome]||after[volume]<before[volume]?'simplify':'hold';
  const windows=(prior?.windows||0)+1;
  const retry=decision==='more-evidence'&&windows<4;
  return {...observing,phase:decision,after,observedAt:at,windows,final:!retry,
    due:retry?new Date(Date.parse(at)+week).toISOString():undefined};
}
function assessment({row,base,scopes={},jobs,at,prior,stale=false}){
  // A new, independently pinned and verified release can start a different
  // assignment once the last experiment is settled. Never stack changes.
  const latest=jobs.find(x=>x.experiment);
  const outcome=latest&&prior?.[latest.id];
  const retired=latest&&latest.head!==base&&outcome?.final&&outcome.phase!=='protect'&&
    row?.worker?.identity===outcome.identity&&row?.liveCandidate===latest.commit;
  const j=retired?null:latest;
  const details=(decision,reason,next,other={})=>({decision,reason,next,...other});
  if(stale||!row)return details('Wait','No fresh observation','Refresh the approved evidence before assigning work.');
  const w=row.week,counts=short(w),page=row.page||{};
  const info={counts,at};
  if(row.health!=='ok'){
    const codes={authProvider:'sign-in provider',consumerAuth:'customer login',liveAi:'AI service',billing:'billing',accountLifecycle:'account lifecycle',consumerLaunch:'admission',paidSubscriptions:'subscriptions',support:'support',legal:'policies',operationalControls:'operations',brandApproved:'brand'};
    const gaps=(Array.isArray(row.unverified)?row.unverified:[]).map(k=>Object.hasOwn(codes,k)?codes[k]:'').filter(Boolean);
    return details('Protect',row.http?'Readiness returned HTTP '+Number(row.http):'Readiness unavailable',
      'Keep promotion paused. Verify '+(gaps.slice(0,4).join(', ')||'the public service')+'.',info);
  }
  if(page.http!==200||row.path===false)return details('Investigate','A public journey check failed','Confirm the public path before changing acquisition.',info);
  if(row.supportOpen>0)return details('Protect','Support records need review','Keep promotion paused until the backlog is understood.',info);
  if(valid(w)&&(w.open_now||w.refunded_records))return details('Protect','Support or refund activity needs review','Check delivery first. Keep promotion on hold.',info);
  if(j&&j.status==='ready'){
    const measured=prior?.[j.id];
    const next={
      interrupted:'The release changed. Re-establish a comparable baseline.',
      measuring:'Collect a full week of aggregate events before comparing.',
      protect:'Address support or delivery before promotion.',
      'more-evidence':measured?.final?'Four quiet weeks. Review discovery channels before more edits.':'Too little volume to infer a trend. Compare another full week.',
      milestone:'The traffic threshold was met. The original sample was too small to infer lift.',
      investigate:'Enough activity to check the next step. Look for a concrete obstacle before editing.',
      repeat:'More events reached the next step. Check other explanations before repeating.',
      simplify:'Activity fell. Review competing causes before changing the offer.',
      hold:'No clear change. Avoid repeating the same experiment.'
    };
    if(measured)return details(measured.due?'Measure':'Review',j.experiment.metric,next[measured.phase],{...info,baseline:j.experiment.before,measurement:measured});
    return details('Release review','Independent review passed locally','Verify the release and public result before starting the measurement window.',{...info,baseline:j.experiment.before});
  }
  if(j)return details(['running','queued'].includes(j.status)?'In progress':'Review',j.experiment.label,
    j.status==='skipped'?'No verified change. Wait for a different signal.':'Inspect this assignment before starting a new one.',info);
  if(jobs.some(x=>!x.experiment&&x.status==='ready'&&(!x.head||x.head===base)))return details('Release review','A reviewed branch is waiting','Resolve the existing change before starting another.',info);
  if(!Object.keys(scopes).length)return details('Monitor','No scoped change is due','Keep observing the approved journey.',info);
  if(!counts)return details('Measure','Aggregate counts unavailable','Restore read-only measurement. Missing data cannot count as zero.',info);
  if(!row.sourceMatches||!row.path||row.worker?.baseline!=='matched'||!/^[a-f0-9]{64}$/.test(row.worker?.identity))
    return details('Verify','The deployed version and source are unconfirmed','Reconcile the release before editing.',info);
  if(w.intents||w.active_paid_records)return details('Delivery','Downstream activity exists','Verify delivery and access before optimizing discovery.',info);
  if(w.starts>=10&&!w.completions)return details('Investigate','Starts without a completion','Use the existing diagnostic review.',info);
  const available=[];
  if(w.completions>=5&&!w.intents)available.push('result-path');
  if(page.indexable===true&&page.title==='brand-only'&&page.description===true&&page.h1===1&&w.starts<10)available.push('search-title');
  for(const kind of available){
    if(jobs.some(x=>x.experiment?.kind===kind))continue;
    const task=brief(kind,scopes[kind],base);
    if(!task)continue;
    const d=definitions[kind];
    const experiment={kind,label:d.label,metric:d.metric,identity:row.worker.identity,before:counts,observedAt:at,source:page.titleHash};
    return details('Build',kind==='search-title'?'The live title contains only the brand name.':'Completions without a checkout intent.',d.label,{...info,task,experiment});
  }
  return details('Monitor','No new supported opportunity','Wait for a specific gap or stronger evidence.',info);
}
// Confirm the declared intervention before accepting a generated test or review.
function validate(experiment,snapshot){
  if(experiment?.kind!=='search-title')return [];
  const edits=snapshot.diff.split(/^diff --git /m).filter(Boolean).filter(part=>!part.split('\n')[0].includes('.test.mjs'));
  test(edits.length===1,'Keep this experiment to one route title and its test.');
  const lines=edits[0].split('\n').filter(s=>/^[+-]/.test(s)&&!/^(\+\+\+|---)/.test(s));
  const title=s=>s?.match(/^[+-]\s*title:\s*"([^"\\]+)",\s*$/)?.[1];
  const before=title(lines[0]),after=title(lines[1]);
  test(lines.length===2&&lines[0].startsWith('-')&&lines[1].startsWith('+')&&before&&digest(before)===experiment.source&&
    after?.includes(before)&&after.length>=30&&after.length<=65&&after.length>before.length,'The public title and targeted source must match. Keep the brand and describe the product.');
  return ['Homepage title matched the live baseline and now describes more than the brand'];
}
function request(){
  if(process.platform!=='darwin')return;
  // Static, opt-in, local launchd service. No executable, arguments, URLs
  // or file paths are taken from a project or its model.
  execFile('/bin/launchctl',['kickstart','gui/'+process.getuid()+'/app.whirlhouse.observer'],{timeout:6000,env:{PATH:'/usr/bin:/bin'}},()=>{});
}
module.exports={read,assessment,projected,brief,validate,request};
