'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {findings,candidates,discover}=require('../scripts/lib/daily-discovery');
test('detects a concrete gap and stops proposing after it is fixed',()=>{
  const examples=[
    ['<p className="a">Something unexpected happened. Please try again.</p>','role="alert"'],
    ['<p>Loading...</p>','role="status"'],
    ['const [open, setOpen] = useState(false); <button onClick={()=>setOpen(!open)}>Show</button>{open ? menu:null}','aria-expanded={open}'],
    ['<svg className="icon"></svg><span>Back</span>','aria-hidden="true"']
  ];
  for(const [src,insert] of examples){
    const [f]=findings(src);
    assert.equal(f.insert,insert);
    assert.deepEqual(findings(src.replace(f.anchor,f.anchor.replace(/^<\w+/,tag=>tag+' '+insert))),[]);
  }
});
test('no task on a hold, unknown source, duplicate anchor or existing status',()=>{
  assert.deepEqual(candidates({hold:'owner'}),[]);
  assert.deepEqual(candidates({dir:'/not-a-project',discover:['a.tsx']}),[]);
  assert.deepEqual(findings('<p>Loading...</p><p>Loading...</p>'),[]);
  assert.deepEqual(findings('<p aria-live="polite">Loading...</p>'),[]);
});
test('discovery rejects hallucinated, ambiguous or privileged proposal fields',()=>{
  const {proposal}=require('../scripts/lib/daily-discovery');
  const result={quote:'Clickable',issue:'Confusing action',task:'Clarify the action',check:'Names are visible'};
  assert.deepEqual(proposal('{"skip":true}','anything'),{skip:true});
  assert.throws(()=>proposal(JSON.stringify(result),'unrelated'));
  assert.throws(()=>proposal(JSON.stringify(result),'Clickable and Clickable'));
  assert.throws(()=>proposal(JSON.stringify({...result,approve:true}),'Clickable'));
});
