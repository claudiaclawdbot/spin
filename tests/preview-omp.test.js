'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
process.env.SPIN_PREVIEW='1';
const omp=require('../scripts/lib/preview-omp');
const workers=require('../scripts/lib/daily-workers');
const routing=require('../scripts/lib/daily-routing');
const model='openai-codex/gpt-5.5',file='/Applications/SPIN.app/Contents/Resources/bin/omp';
const reply=(extra={})=>JSON.stringify({type:'message_end',message:{
  role:'assistant',provider:'openai-codex',model:'gpt-5.5',stopReason:'stop',
  content:[{type:'thinking',thinking:'private'},{type:'text',text:'A draft'}],...extra}});
test('only one active local subscription can satisfy preflight',t=>{
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('CREATE TABLE auth_credentials(provider TEXT, credential_type TEXT, disabled_cause TEXT)');
  const accepted=()=>Object.values(db.prepare(omp.checkSQL).get())[0]===1;
  const add=(provider,type,disabled=null)=>db.prepare('INSERT INTO auth_credentials VALUES(?,?,?)').run(provider,type,disabled);
  assert.equal(accepted(),false);
  add('openai-codex','oauth','expired');
  assert.equal(accepted(),false);
  add('openai-codex','api_key');
  assert.equal(accepted(),false);
  db.exec("DELETE FROM auth_credentials WHERE credential_type='api_key'");
  add('openai-codex','oauth');
  assert.equal(accepted(),true);
  add('cursor','oauth');
  assert.equal(accepted(),false);
});
test('OMP restricts models, billing, workspace credentials and fallback config',async()=>{
  assert.deepEqual(workers.setupPlan('omp',{omp:file}),{file,args:['auth-broker','login','openai-codex']});
  assert.equal((await omp.inspect('/tmp/omp')).ready,false);
  const selector={provider:'openai-codex',id:'gpt-5.5',selector:model};
  assert.equal(omp.modelFor({models:[{...selector,provider:'openai'},{...selector,selector:'openai/gpt-5.5'}]}),undefined);
  assert.equal(omp.modelFor({models:[selector]}),model);
  const config=omp.overlay(model);
  assert.deepEqual([...new Set(Object.values(config.modelRoles))],[model]);
  assert.equal(config.retry.modelFallback,false);
  assert.equal(config.codexResets.autoRedeem,false);
  assert.equal(config.mcp.enableProjectConfig,false);
  assert.throws(()=>omp.overlay('openai/gpt-5.5'));
  await assert.rejects(workers.execute('omp','',os.tmpdir(),new AbortController().signal),/Codex subscription/);
});
test('OMP is a transport for Codex, not a second subscription, reviewer or quota',async t=>{
  t.mock.method(omp,'inspect',async()=>({ready:true,model,detail:'ChatGPT via OMP'}));
  const runners=await workers.probe(os.tmpdir(),{omp:file,codex:null});
  assert.deepEqual(routing.transport(runners,'codex'),{harness:'omp',model});
  assert.deepEqual(routing.availableSubscriptions(runners),['codex']);
  assert.deepEqual(routing.availableSubscriptions(runners,{codex:true}),[]);
  assert.throws(()=>routing.portfolioTeam(runners,{},['codex','claude']),/independent/);
  assert.throws(()=>routing.validate({writer:'codex',reviewer:'omp'},runners,{allowOMP:true}),/Choose Codex/);
  assert.equal(routing.preferences({allowOMP:true}).allowOMP,false);
  runners.push({key:'claude',ready:true});
  assert.deepEqual(routing.portfolioTeam(runners,{},['codex','claude']),{writer:'codex',reviewer:'claude',fallback:''});
});
test('only verified text from the selected model may become a draft',()=>{
  const stream=()=>omp.decoder(model,workers.runnerError);
  const valid=stream();
  valid.push('{"type":"agent_start"}\n'+reply().slice(0,14));
  valid.push(reply().slice(14)+'\n');
  assert.equal(valid.finish(0,''),'A draft');
  for(const invalid of [reply({provider:'openai'}),reply({model:'other'}),reply({stopReason:'length'}),
    reply({content:[{type:'toolCall'}]}),'{"type":"tool_execution_start"}\n'+reply(),'non-json',reply()+'\n'+reply()]){
    const events=stream();events.push(invalid);
    assert.throws(()=>events.finish(0,''),/unverified/);
  }
});
test('a local OMP failure permits direct fallback. Limits, cancellations and invalid replies do not',async t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'preview-worker-test-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  let handoffs=0,cleanup=0,raw;
  t.mock.method(omp,'draft',async()=>{
    if(!raw)throw Error('Unavailable');
    return {file:process.execPath,args:['-e','process.stdout.write(process.argv[1])',raw],cwd,env:{},cleanup:()=>cleanup++};
  });
  const run=()=>{
    const controller=new AbortController();
    return workers.execute('codex','',cwd,controller.signal,model,()=>{handoffs++;controller.abort();});
  };
  await assert.rejects(run(),/Stopped/);
  assert.equal(handoffs,1);
  raw=reply({stopReason:'error',errorMessage:'OAuth token expired'});
  await assert.rejects(run(),/Stopped/);
  assert.equal(handoffs,2);
  raw=reply({stopReason:'error',errorMessage:'usage limit'});
  await assert.rejects(run(),e=>e.limitRunner==='codex');
  raw='bad reply';await assert.rejects(run(),/unverified/);
  raw=reply();assert.equal(await run(),'A draft');
  assert.equal(handoffs,2);
  assert.equal(cleanup,4);
});
