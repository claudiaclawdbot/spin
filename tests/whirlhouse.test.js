'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {create}=require('../scripts/lib/whirlhouse');
const {tree}=require('../scripts/lib/whirlhouse-tree');
function setup(t,custom={}){
  const home=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'wh-test-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const git=(p,...args)=>cp.execFileSync('/usr/bin/git',['-C',p.dir,'-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',...args],{encoding:'utf8',env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}}).trim();
  const projects=['one','two'].map(id=>{
    const p={id,dir:path.join(home,id)};
    fs.mkdirSync(p.dir);
    git(p,'init','-q');git(p,'config','user.name','fixture');git(p,'config','user.email','fixture@users.noreply.github.com');
    fs.writeFileSync(path.join(p.dir,'example.txt'),'original\n');
    fs.writeFileSync(path.join(p.dir,'.env'),'excluded fixture\n');
    git(p,'add','-f','example.txt','.env');git(p,'commit','-qm','initial');
    fs.writeFileSync(path.join(p.dir,'example.txt'),'unsaved local change\n');
    return p;
  });
  let state={directions:{one:'Improve first project',two:'Improve second project'}};
  let changes=0,records=[];
  const api=create({home,get:()=>state,change:fn=>{state=structuredClone(state);return fn();},projects:()=>projects,
    plan:()=>null,report:()=>null,runners:()=>['codex','omp','claude'].map(key=>({key,ready:true})),
    record:(id,k)=>records.push(k),blocked:()=>false,refresh(){},notify(){},hold(){},stopped:()=>false,
    review:async(k,input)=>{assert.equal(k,'claude');assert.match(input,/second.txt/);return 'PASS\nBoth changes match.';},
    agent:async({cwd,onEvent})=>{
      await onEvent({type:'start',provider:'omp'});
      assert.equal(fs.existsSync(path.join(cwd,'.env')),false);
      assert.equal(fs.readFileSync(path.join(cwd,'example.txt'),'utf8'),'original\n');
      fs.writeFileSync(path.join(cwd,'example.txt'),'edited\n');
      fs.writeFileSync(path.join(cwd,'second.txt'),'other\n');
      changes++;
      return {ok:true,provider:'omp',summary:'Two edits.'};
    },...custom});
  const settle=async()=>{
    for(let n=0;n<100&&api.has();n++)await new Promise(r=>setTimeout(r,10));
    assert.equal(api.has(),false);return api.status().jobs;
  };
  return {api,home,settle,projects,git,records,changes:()=>changes,mode:(project,mode='manage')=>api.command({op:'setMode',project,mode})};
}
test('two-project wave isolates files, reviews patches and never reruns the same approved goal',async t=>{
  const {api,projects,mode,settle,git,changes,records}=setup(t);
  assert.throws(()=>api.command({op:'build',project:'one',goal:'forbidden'}));
  mode('one');mode('two','operate');
  api.command({op:'ceoAuto',enabled:true});
  const jobs=await settle();
  assert.equal(jobs.length,2);assert.equal(records.length,4);
  for(const j of jobs){
    const p=projects.find(x=>x.id===j.project);
    assert.equal(j.status,'ready',j.error);
    assert.equal(git(p,'rev-parse',j.branch),j.commit);
    assert.equal(git(p,'rev-parse','HEAD'),j.base);
    assert.equal(fs.readFileSync(path.join(p.dir,'example.txt'),'utf8'),'unsaved local change\n');
    assert.equal(j.release||false,j.project==='two');
    assert.match(api.command({op:'buildDiff',id:j.id}).diff,/second.txt/);
  }
  api.tick();assert.equal(changes(),2);assert.equal(api.status().jobs.length,2);
});
test('invalid verdict blocks promotion and retry continues with the saved patch',async t=>{
  let count=0;
  const {api,mode,settle,changes}=setup(t,{review:async()=>++count===1?'looks okay':'PASS\nReviewed both files.'});
  mode('one');api.command({op:'ceoRun'});
  const [j]=await settle();assert.equal(j.status,'blocked');assert.ok(j.checkpoint);assert.equal(j.commit,undefined);
  api.command({op:'resumeBuild',id:j.id});
  assert.equal((await settle())[0].status,'ready');assert.equal(changes(),1);assert.equal(count,2);
});
test('a late change cannot inherit an earlier review or overwrite a branch',async t=>{
  const {home,projects}=setup(t);
  const tr=tree(home,projects[0],{id:require('node:crypto').randomUUID()});
  tr.prepare();fs.writeFileSync(path.join(tr.cwd,'a.txt'),'one\n');
  const snap=tr.capture();
  fs.writeFileSync(path.join(tr.cwd,'a.txt'),'two\n');
  assert.throws(()=>tr.publish(snap),/changed/);
  fs.symlinkSync('/etc',path.join(tr.cwd,'link'));
  assert.throws(()=>tr.capture(),/unsupported/);
});
test('stop cancels the running worker and prevents publication',async t=>{
  let cancel=false;
  const {api,settle,mode}=setup(t,{agent:({signal})=>new Promise(resolve=>signal.addEventListener('abort',()=>{cancel=true;resolve({ok:false});}))});
  mode('one');api.command({op:'ceoRun'});
  await new Promise(resolve=>setImmediate(resolve));
  api.command({op:'stopBuild',id:api.status().active});
  const [j]=await settle();assert.equal(j.status,'stopped');assert.equal(cancel,true);assert.equal(j.commit,undefined);
});
test('only fresh, relevant aggregate evidence can enable a funnel follow-up',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'wh-counts-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const {funnelSignal}=require('../scripts/lib/daily-outcome');
  const now=Date.now(),file=path.join(home,'business-outcome.json');
  const report={schema:1,primaryProject:'sample',at:new Date(now).toISOString(),publicReady:true,
    week:{starts:9,completions:0,intents:0,refunded_records:0,open_now:0}};
  const read=()=>{fs.writeFileSync(file,JSON.stringify(report),{mode:0o600});return funnelSignal(home,'sample',now);};
  assert.equal(read(),'');
  report.week.starts=10;assert.equal(read(),'starts-without-completion');
  assert.equal(funnelSignal(home,'other',now),'');
  assert.equal(funnelSignal(home,'sample',now+4*3600000),'');
  report.week.open_now=1;assert.equal(read(),'');
});
