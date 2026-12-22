'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const ops=require('../scripts/lib/mission');
const registry={studio:{allowed_job_types:['implementation-worker']},review:{allowed_job_types:['read-only-worker']}};
const team={delivery:'studio',qa:'review'};
const setup=q=>ops.business(q,registry,['agency','Prepare internal web design offers'],team);
const start=q=>ops.start(q,registry,['offer','Write a draft website offer'],{business:'agency',success:'Include an accessibility check'},'now');
function fresh(){
  const q={jobs:[]};
  setup(q); start(q);
  return q;
}
function end(q,verdict,text='test evidence'){
  const j=q.jobs.at(-1);
  j.status='running';
  if(verdict) ops.submit(q,{OMP_PROJECT_ID:j.project_id,OMP_JOB_ID:j.id},verdict,text);
  j.terminal_outcome='org/jobs/'+j.id+'.outcome.json';
  j.status='completed';
  ops.advance(q,registry,'later');
}

test('separate scopes, unique assignment and explicit permissions',()=>{
  const q=fresh();
  assert.throws(()=>start(q));
  assert.throws(()=>ops.business(q,registry,['bad','purpose'],{...team,qa:'studio'}));
  assert.throws(()=>ops.business(q,{},['bad','purpose'],team));
  const job=q.jobs[0];
  job.status='running';
  const ctx={OMP_PROJECT_ID:'studio',OMP_JOB_ID:job.id};
  assert.throws(()=>ops.submit(q,{...ctx,OMP_PROJECT_ID:'review'},'draft','x'));
  assert.throws(()=>ops.submit(q,ctx,'pass','x'));
  ops.submit(q,ctx,'draft','x');
  assert.throws(()=>ops.submit(q,ctx,'draft','y'));
  ops.advance(q,registry,'now');
  assert.equal(q.jobs.length,1);
});

test('missing evidence, revoked permission and changed draft fail closed',()=>{
  const a=fresh(); end(a);
  assert.equal(a.missions[0].status,'blocked');
  const b=fresh(); ops.advance(b,{},'now');
  assert.equal(b.jobs[0].status,'blocked');
  const c=fresh(); end(c,'draft'); c.missions[0].draft='changed';
  end(c,'pass');
  assert.equal(c.missions[0].status,'blocked');
});

test('a second rejection stops and repeated ticks do not queue new work',()=>{
  const q=fresh();
  for(const result of ['draft','revise','draft','revise']) end(q,result);
  for(let i=0;i<10;i++) ops.advance(q,registry,'later');
  assert.equal(q.jobs.length,4);
  assert.equal(q.missions[0].reason,'revision limit reached');
});

test('two-project demo through the real supervisor with a restart on every tick',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'spin-mission-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const env={...process.env,SPIN_ROOT:root,OMP_ADAPTIVE_PARALLELISM:'0',OMP_RESOURCE_CHECK_INTERVAL:'1',OMP_HEARTBEAT_INTERVAL:'1'};
  const scripts=path.join(root,'scripts');
  const org=path.join(root,'org');
  fs.mkdirSync(path.join(org,'ceo/runs'),{recursive:true});
  fs.mkdirSync(path.join(org,'projects/studio'),{recursive:true});
  fs.mkdirSync(path.join(org,'projects/review'),{recursive:true});
  fs.cpSync(path.resolve(__dirname,'../scripts'),scripts,{recursive:true});
  fs.writeFileSync(path.join(org,'OMP_HARNESS.json'),JSON.stringify({projects:registry}));
  fs.writeFileSync(path.join(org,'state.json'),'{"project_orchestrators":[]}');
  fs.writeFileSync(path.join(scripts,'project-ceo-agent.sh'),`#!/bin/bash
set -eu
cd "$SPIN_ROOT/org/projects/$OMP_PROJECT_ID"
case "$OMP_PROJECT_ID" in
  studio)
    draft="Build a responsive website."
    if [[ "$OMP_JOB_DESCRIPTION" == *"Missing keyboard test"* ]]; then
      draft="$draft Check keyboard navigation."
    fi
    printf '%s' "$draft" | "$SPIN_ROOT/scripts/org" submit draft
    ;;
  review)
    if [[ "$OMP_JOB_DESCRIPTION" == *"Check keyboard navigation."* ]]; then
      echo "Keyboard test included" | "$SPIN_ROOT/scripts/org" submit pass
    else
      echo "Missing keyboard test" | "$SPIN_ROOT/scripts/org" submit revise
    fi
    ;;
  *) exit 1 ;;
esac
printf '{"version":1,"job_id":"%s","outcome":"completed","detail":"Evidence submitted"}' "$OMP_JOB_ID" > "$OMP_OUTCOME_FILE"
`);
  function run(script,...args) {
    const r=spawnSync(path.join(scripts,script),args,{env,encoding:'utf8',timeout:10000});
    assert.equal(r.status,0,r.stderr);
    return r.stdout;
  }
  run('org','business','agency','Internal offers','--delivery','studio','--qa','review');
  run('org','mission','offer','Draft a website offer','--business','agency','--success','Include accessibility testing');
  for(let i=0;i<40;i++){
    run('omp-supervisor-once.sh');
    const state=JSON.parse(fs.readFileSync(path.join(org,'AGENT_QUEUE.json')));
    if(['accepted','blocked'].includes(state.missions[0].status)) break;
    await new Promise(resolve=>setTimeout(resolve,300));
  }
  run('omp-supervisor-once.sh');
  const report=JSON.parse(run('org','report','offer'));
  assert.equal(report.status,'accepted',JSON.stringify(report.history));
  assert.deepEqual(report.history.map(x=>x.verdict),['draft','revise','draft','pass']);
  assert.equal(report.history[2].hash,report.accepted_hash);
  assert.notEqual(report.history[0].hash,report.accepted_hash);
  assert.equal(JSON.parse(run('org','brief')).items[0].status,'accepted');
  t.diagnostic(report.history.map(x=>x.project+' '+x.verdict).join(' -> ')+' | '+report.draft);
});
