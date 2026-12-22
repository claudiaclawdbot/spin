'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {brief} = require('../scripts/lib/brief');

function fixture(t,n=2) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'spin-brief-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const org=path.join(root,'org');
  fs.mkdirSync(path.join(org,'ceo/runs'),{recursive:true});
  const write=(name,value)=>fs.writeFileSync(path.join(org,name),JSON.stringify(value));
  const projects=Array.from({length:n},(_,i)=>({project:'p'+i,status:'active',next_action:'🧭'.repeat(110)}));
  write('OMP_HARNESS.json',{projects:Object.fromEntries(projects.map(p=>[p.project,{}]))});
  write('state.json',{project_orchestrators:projects});
  write('AGENT_QUEUE.json',{jobs:[{id:'first',project_id:'p1',status:'failed'}]});
  return {root,org,write};
}

test('large organizations page within 16 KiB and retain attention ordering',t=>{
  const {org}=fixture(t,200);
  const seen=new Set();
  let offset=0;
  do {
    const page=brief(org,undefined,offset);
    assert.ok(Buffer.byteLength(page)<=16384);
    const {items,nextOffset}=JSON.parse(page);
    if (!offset) assert.equal(items[0].project,'p1');
    for (const item of items) seen.add(item.project);
    assert.ok(nextOffset===null || nextOffset>offset);
    offset=nextOffset;
  } while(offset!==null);
  assert.equal(seen.size,200);
});

test('detail retrieval is explicit, bounded and scoped to registered projects',t=>{
  const {org,write}=fixture(t);
  for (const id of ['p0','p1']) {
    fs.mkdirSync(path.join(org,'projects',id),{recursive:true});
    write('projects/'+id+'/STATE.json',{status:'active',private:'no-copy'});
    fs.writeFileSync(path.join(org,'projects',id,'RECEIPTS.md'),'x'.repeat(50000)+'private-'+id);
  }
  assert.doesNotMatch(brief(org),/private-/);
  const detail=brief(org,'p0');
  assert.match(detail,/private-p0/);
  assert.doesNotMatch(detail,/private-p1|no-copy/);
  assert.ok(detail.length<3500);
  for(const id of ['..','p9','__proto__','p0/../p1']) assert.throws(()=>brief(org,id));
  const handoff=path.join(org,'projects/p0/WORKSPACE_HANDOFF.md');
  fs.symlinkSync('../p1/RECEIPTS.md',handoff);
  assert.throws(()=>brief(org,'p0'));
  fs.unlinkSync(handoff);
  fs.linkSync(path.join(org,'projects/p1/RECEIPTS.md'),handoff);
  assert.throws(()=>brief(org,'p0'));
});

test('corrupt goal state cannot silently erase objectives',t=>{
  const {org}=fixture(t);
  fs.writeFileSync(path.join(org,'GOALS.json'),'{');
  assert.throws(()=>brief(org));
});

test('goal lifecycle survives CLI restarts and checks project scope and completion',t=>{
  const {root,org,write}=fixture(t);
  const run=(code,...args)=>{
    const result=spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/org'),...args],
      {env:{...process.env,SPIN_ROOT:root},encoding:'utf8'});
    assert.equal(result.status,code,result.stderr);
  };
  const add=['goal-add','launch','Launch beta','--projects','p0','--success','smoke passes'];
  run(0,...add);
  run(2,...add);
  run(2,'queue-job','p1','build','test','--goal','launch');
  run(0,'queue-job','p0','build','test','--goal','launch');
  const review=['goal-review','launch','achieved','verified smoke receipt'];
  run(2,...review);
  const queue=JSON.parse(fs.readFileSync(path.join(org,'AGENT_QUEUE.json')));
  assert.equal(queue.jobs[1].success,'smoke passes');
  queue.jobs[1].status='completed';
  write('AGENT_QUEUE.json',queue);
  run(0,...review);
  assert.equal(JSON.parse(brief(org)).items.some(i=>i.goal==='launch'),false);
  run(2,'queue-job','p0','build','test','--goal','launch');
});

test('a filesystem event wakes an idle dispatcher before its heartbeat',async t=>{
  const {org}=fixture(t);
  const child=require('node:child_process').spawn(process.execPath,
    [path.resolve(__dirname,'../scripts/lib/wake.js'),org,'10']);
  const touch=setInterval(()=>fs.writeFileSync(path.join(org,'GOALS.json'),'{}'),100);
  t.after(()=>{clearInterval(touch); child.kill();});
  const start=Date.now();
  const [code]=await require('node:events').once(child,'exit');
  assert.equal(code,0);
  assert.ok(Date.now()-start<8000);
});
