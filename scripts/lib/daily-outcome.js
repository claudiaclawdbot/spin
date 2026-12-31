'use strict';
// Read a fixed local projection only. No external text, paths or instructions
// from a metric can become a task or a release permission.
const fs=require('node:fs');
const path=require('node:path');
function oldEvidence(home,now){
  try{
    const file=path.join(home,'business-outcome.json');
    const st=fs.lstatSync(file);
    if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077)||st.size>4096)throw Error();
    const x=JSON.parse(fs.readFileSync(file,'utf8'));
    const time=Date.parse(x.at);
    if(x.schema!==1||!Number.isFinite(time)||time>now+60000||now-time>3*3600000)throw Error();
    return x;
  }catch{return null;}
}
function readEvidence(home,now){
  const old=oldEvidence(home,now);
  if(process.env.SPIN_PREVIEW!=='1')return old;
  const fresh=require('./whirlhouse-decisions').read(home,now);
  if(!fresh||fresh.stale||old&&Date.parse(old.at)>Date.parse(fresh.at))return old;
  const primary=fresh.rows.find(r=>r.week);
  if(!primary)return old;
  return {schema:1,at:fresh.at,primaryProject:primary.id,week:primary.week,publicReady:primary.path===true,
    moneyReady:old?.moneyReady===true&&old?.primaryProject===primary.id&&old?.products?.some(p=>p.id===primary.id&&p.version&&p.version===primary.worker?.version),
    products:fresh.rows.map(r=>({id:r.id,health:r.health,version:r.worker?.version}))};
}
function productEvidence(home,now=Date.now()){
  const x=readEvidence(home,now);
  if(!Array.isArray(x?.products))return [];
  // Return bounded ranking signals. Never copy commands, prompts or URLs.
  return x.products.slice(0,25).filter(p=>p&&typeof p.id==='string'&&/^[a-z0-9-]{1,48}$/.test(p.id)).map(p=>({
    id:p.id,
    health:['ok','check'].includes(p.health)?p.health:'unknown',
    checks:['passed','check'].includes(p.checks)?p.checks:'unknown',
    version:typeof p.version==='string'&&/^[a-f0-9]{8}$/.test(p.version)?p.version:null,
    reviews:Number.isSafeInteger(p.reviews)&&p.reviews>=0?p.reviews:null
  }));
}
function summary(home,rows,now=Date.now()){
  try{
    const x=readEvidence(home,now);
    if(!x)throw Error();
    const time=Date.parse(x.at);
    const date=new Date(time).toISOString().slice(0,16).replace('T',' ')+' UTC';
    const metrics=x.week;
    const valid=metrics&&['starts','completions','intents','active_paid_records','open_now','refunded_records'].every(k=>
      Number.isSafeInteger(metrics[k])&&metrics[k]>=0);
    const current=typeof x.primaryProject==='string'&&rows.find(r=>r.project===x.primaryProject);
    const base=(current?.name||'Course activity')+' · '+date+'\n';
    if(!valid)return base+'Business counts unavailable. Restore read-only reporting before making growth decisions.';
    const m=metrics;
    let decision;
    if(x.publicReady!==true)decision='Investigate the public purchase path.';
    else if(m.open_now)decision='Check support and delivery before acquisition.';
    else if(m.refunded_records)decision='Review refunds and access before acquisition.';
    else if(m.active_paid_records)decision='Verify settlement and buyer access before counting revenue.';
    else if(m.intents)decision='Reconcile checkout attempts with access and payment evidence.';
    else if(m.completions)decision='Check the handoff from assessment results to checkout.';
    else if(m.starts){
      decision='Check where readers pause. Page visits can include repeats.';
      if(current?.file&&current?.status){
        decision+=' '+({review:'One proposal awaits independent verification.',done:'Review finished. Measure only after release.',
          'No change recommended':'No change recommended. Wait for new evidence.',
          'Analysis needs review':'Analysis blocked. No result yet.',Held:'Review held.',blocked:'Review blocked. No result yet.', 'Branch ready':'Private branch ready. No release verified.'}[current.status]||'A project review is planned or in progress.');
      }
    }else decision='Check acquisition and measurement before changing the product.';
    return base+'7 days · '+m.starts+' visits · '+m.completions+' completions · '+m.intents+' checkout intents · '+m.active_paid_records+' active paid records · '+m.open_now+' open support now\n'+decision+
      (x.moneyReady===true?'\nPayment checks passed. Verify delivery separately.':'\nPayment readiness unverified. Keep promotion on hold.');
  }catch{return 'Business evidence unavailable or over three hours old. Check supervision before acting.';}
}
// Only a locally approved, fixed objective can opt into these conditions.
// Missing or stale evidence waits. Never send counts to a model.
function funnelSignal(home,project,now=Date.now()){
  const x=readEvidence(home,now),w=x?.week;
  if(!x||x.primaryProject!==project||!w||x.publicReady!==true||
     !['starts','completions','intents','open_now','refunded_records'].every(k=>Number.isSafeInteger(w[k])&&w[k]>=0)||
     w.open_now||w.refunded_records)return '';
  if(w.starts>=10&&!w.completions)return 'starts-without-completion';
  if(w.completions>=5&&!w.intents)return 'completions-without-intent';
  return '';
}
module.exports={summary,productEvidence,funnelSignal};
