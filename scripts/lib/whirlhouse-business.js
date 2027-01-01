'use strict';
const {classify}=require('./whirlhouse-release');

// This projection is for the owner only. Release state never grants a worker
// access, changes its scope or becomes an executable command.
const plain=s=>typeof s==='string'?s.replace(/[\u0000-\u001f]/g,' ').slice(0,220):'';
const count=n=>Number.isSafeInteger(n)&&n>=0;
function business(row,sample,plan,jobs){
  if(!plan||!row?.metric||row.head!==plan.head)return;
  const source=row.metric;
  const metric={label:plain(source.label),period:plain(source.period),
    value:count(source.value)?source.value:null,detail:plain(source.detail)};
  if(sample.stale)return {at:sample.at,release:{stage:'Stale'},metric:{...metric,value:null,detail:'Waiting for a current sample.'},next:'Refresh the private observer.'};
  let release,next;
  const proof=row.lifecycle;
  if(proof){
    const match=jobs.find(j=>j.id===plan.releasedJob&&j.status==='ready'&&j.commit&&j.reviewer);
    const state=classify({...proof,now:Date.parse(sample.at),held:proof.held!==false||proof.candidate!==plan.head,
      reviewed:!!match&&proof.reviewed===true,live:proof.live&&{...proof.live,outputMatches:proof.live.outputMatches===true&&row.shipped===match?.id}});
    release={stage:state.stage,revision:state.revision,detail:state.detail};
    next=state.next;
    if(['Measure','Evaluate'].includes(state.stage)){
      release.job=match.id;
      release.detail='Live at full traffic · '+plain(row.worker?.version);
      if(metric.value===null)next='Restore aggregate measurement before comparing outcomes.';
      else if(count(row.trend?.before)&&count(row.trend?.value)){
        metric.detail+=' · Last two weekly readings '+row.trend.before+' → '+row.trend.value;
        next='Compare complete weeks and check changes in traffic before acting.';
      }
    }
  }else if(row.readOnly){
    release={stage:'Observation only',detail:row.page?.http===200?'Public homepage available.':'Check public availability.'};
  }else if(row.health!=='ok'){
    release={stage:'Launch held',detail:row.worker?.version?'Worker '+plain(row.worker.version):'Readiness requires attention.'};
  }else{
    release={stage:jobs.some(j=>j.status==='ready')?'Release review':'Monitoring'};
  }
  if(count(row.supportOpen)&&row.supportOpen>0)next='Triage open support records before promotion.';
  return {at:sample.at,release,metric,next:next||plain(source.next)};
}
module.exports={business};
