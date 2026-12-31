'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {digest}=require('../scripts/lib/whirlhouse-tree');
const {assessment,projected,validate}=require('../scripts/lib/whirlhouse-decisions');
const start='2026-01-01T00:00:00.000Z',live='2026-01-02T01:00:00.000Z';
const input={base:'a'.repeat(40),scopes:{'search-title':{files:['table.ts','title.test.mjs'],tests:['title.test.mjs']},'result-path':{files:['path.ts'],tests:[]}},
  jobs:[],at:start,row:{head:'a'.repeat(40),health:'ok',path:true,sourceMatches:true,
    worker:{identity:'b'.repeat(64),baseline:'matched'},week:{starts:4,completions:1,intents:0,active_paid_records:0,refunded_records:0,open_now:0},
    page:{http:200,title:'brand-only',titleHash:digest('Example'),description:true,indexable:true,h1:1}}};
const decide=changes=>assessment({...input,row:{...input.row,...changes}});
const j={id:'sample',at:start,experiment:assessment(input).experiment,status:'ready',commit:'e'.repeat(40)};
test('ranking needs a specific public defect, a matching checkout and a permitted scope',()=>{
  const d=assessment(input);
  assert.equal(d.experiment.kind,'search-title');
  assert.deepEqual(d.task.files,['table.ts','title.test.mjs']);
  for(const change of [{health:'check'},{page:{...input.row.page,indexable:false}},{sourceMatches:false},{week:null},{week:{...input.row.week,open_now:1}},{page:{...input.row.page,title:'descriptive'}}])
    assert.equal(decide(change).task,undefined);
  assert.equal(assessment({...input,stale:true}).task,undefined);
  assert.equal(assessment({...input,scopes:{}}).task,undefined);
  assert.equal(assessment({...input,jobs:[j]}).decision,'Release review');
  assert.equal(decide({week:{...input.row.week,starts:13,completions:6}}).experiment.kind,'result-path');
});
test('only the matched title can change and the generated test cannot certify an unrelated edit',()=>{
  const diff='diff --git a/table.ts b/table.ts\n-   title: "Example",\n+   title: "Compare route options with Example",\n';
  assert.equal(validate(j.experiment,{diff}).length,1);
  assert.throws(()=>validate(j.experiment,{diff:diff+'+ addTracking()\n'}));
  assert.throws(()=>validate(j.experiment,{diff:diff.replace('Example','Different')}));
});
test('a reviewed branch does not start a clock until public output and full-traffic release evidence match',()=>{
  const row={...input.row,liveCandidate:j.commit,worker:{identity:'c'.repeat(64),deployed:'2026-01-02T00:00:00.000Z'}};
  assert.equal(projected(j,input.row,live),null);
  assert.equal(projected(j,{...row,liveCandidate:'wrong'},live),null);
  const first=projected(j,row,live);
  assert.equal(first.phase,'measuring');
  assert.equal(projected(j,row,'2026-01-09T00:59:59.000Z',first).phase,'measuring');
  assert.equal(projected(j,row,first.due,first).phase,'more-evidence');
  assert.equal(projected(j,{...row,worker:null},first.due,first).phase,'interrupted');
});

test('quiet weeks are bounded, never added together, and a new signal needs a new verified base',()=>{
  const job={...j,head:input.base};
  const row={...input.row,liveCandidate:j.commit,worker:{identity:'c'.repeat(64),baseline:'matched',deployed:'2026-01-02T00:00:00.000Z'}};
  const first=projected(job,row,live);
  const low=projected(job,row,first.due,first);
  assert.equal(low.final,false);
  assert.equal(projected(job,row,first.due,low),low);
  let x=low;
  for(let i=0;i<3;i++)x=projected(job,row,x.due,x);
  assert.equal(x.final,true);
  assert.equal(x.after.starts,4);
  const busy={...row,week:{...row.week,starts:16,completions:5}};
  const milestone=projected(job,busy,low.due,low);
  assert.equal(milestone.phase,'milestone');
  const state={...input,jobs:[job],prior:{sample:milestone},row:busy};
  assert.equal(assessment(state).task,undefined);
  const next={...state,base:'d'.repeat(40),row:{...busy,head:'d'.repeat(40)}};
  assert.equal(assessment(next).experiment.kind,'result-path');
  assert.equal(assessment({...next,row:{...next.row,sourceMatches:false}}).task,undefined);
  assert.equal(assessment({...next,row:{...next.row,liveCandidate:null}}).task,undefined);
});
test('result panel evaluates intents, and observed support flags take priority',()=>{
  const week={...input.row.week,starts:13,completions:6};
  const job={...j,experiment:decide({week}).experiment};
  const row={...input.row,week,liveCandidate:j.commit,worker:{identity:'c'.repeat(64),deployed:'2026-01-02T00:00:00.000Z'}};
  const first=projected(job,row,live);
  const phase=change=>projected(job,{...row,week:{...week,...change}},first.due,first).phase;
  assert.equal(phase({starts:100}),'investigate');
  assert.equal(phase({intents:1}),'repeat');
  assert.equal(phase({intents:1,open_now:1}),'protect');
});
