'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
process.env.SPIN_PREVIEW='1';
const workers=require('../scripts/lib/daily-workers');
const omp=require('../scripts/lib/preview-omp');
const {run,decoder,codexPermissions}=require('../scripts/lib/whirlhouse-agent');
const extension=require('../scripts/lib/whirlhouse-project-tool');
const {project}=extension;
function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'whirlhouse-test-')),cwd=path.join(dir,'work');
  fs.mkdirSync(cwd);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,cwd};
}
test('project tools support multi-file edits but cannot follow links or reach hidden paths',t=>{
  const {dir,cwd}=fixture(t);
  fs.writeFileSync(path.join(dir,'outside'),'outside');
  fs.symlinkSync(path.join(dir,'outside'),path.join(cwd,'link'));
  const use=(action,file,params)=>project(cwd,{action,path:file,...params});
  use('create','src/main.js',{after:'alpha'});
  use('create','src/main.test.js',{after:'test beta'});
  assert.match(use('list','./src/'),/main.test/);
  assert.match(use('list','.'),/src/);
  assert.equal(use('search','.',{before:'alpha'}),'src/main.js:1');
  use('replace','src/main.js',{before:'alpha',after:'beta'});
  assert.equal(use('read','src/main.js'),'beta');
  for(const p of ['link','.env','../outside','./.git/HEAD','https://example.test','/tmp','src/.git/config']){
    assert.throws(()=>use('read',p));assert.throws(()=>use('create',p,{after:'x'}));
  }
  assert.equal(fs.readFileSync(path.join(dir,'outside'),'utf8'),'outside');
});
test('Codex CLI permission profile permits project edits but denies outside and secret reads',t=>{
  const f=workers.binaries().codex;
  if(process.platform!=='darwin'||!f)return t.skip('Mac Codex CLI only');
  const {dir,cwd}=fixture(t);
  fs.writeFileSync(path.join(dir,'outside'),'outside');
  fs.writeFileSync(path.join(cwd,'.env.test'),'fixture');
  require('node:child_process').execFileSync(f,['sandbox',...codexPermissions,'/bin/sh','-c',
    'echo ok > result && ! cat ../outside && ! cat .env.test'],{env:{HOME:dir,PATH:'/usr/bin:/bin'},cwd,stdio:'pipe'});
  assert.equal(fs.readFileSync(path.join(cwd,'result'),'utf8'),'ok\n');
});
test('terminal status and model identity are mandatory and raw tool input stays private',()=>{
  const stream=decoder('omp','openai-codex/gpt-5.5',()=>{});
  stream.push('{"type":"tool_execution_start"}\n{"type":"message_end","message":{"role":"assistant","provider":"other","model":"gpt-5.5","stopReason":"stop","content":[{"type":"text","text":"done"}]}}');
  assert.equal(stream.finish(0,'').ok,false);
  const c=decoder('codex',null,()=>{});
  c.push('{"type":"item.completed","item":{"type":"agent_message","text":"done"}}\n');
  assert.equal(c.finish(0,'').ok,false);
});
function mockWorker(t,dir,rows){
  const file=path.join(dir,'agent');
  fs.writeFileSync(file,'#!'+process.execPath+'\n'+
    'require("fs").readFileSync(0,"utf8");\nprocess.stdout.write('+JSON.stringify(rows.map(x=>JSON.stringify(x)).join('\n'))+');',{mode:0o700});
  t.mock.method(workers,'binaries',()=>({codex:file,claude:file}));
  t.mock.method(workers,'probe',async()=>[{ready:true}]);
  t.mock.method(omp,'binary',()=>undefined);
  return file;
}
test('the budget hook blocks launches and AbortSignal stops work',async t=>{
  const {dir,cwd}=fixture(t);
  mockWorker(t,dir,[{type:'item.completed',item:{type:'agent_message',text:'changed'}},{type:'turn.completed'}]);
  const args={cwd,prompt:'Test'};
  const deny=await run({...args,onEvent(){throw Error('budget');}});
  assert.equal(deny.ok,false);
  assert.equal((await run({...args,signal:AbortSignal.abort()})).ok,false);
  const events=[];
  const result=await run({...args,onEvent:async e=>events.push(e)});
  assert.deepEqual(result,{ok:true,provider:'codex',summary:'changed'});
  assert.deepEqual(events.map(e=>e.type),['start']);
  assert.equal((await run({...args,exclude:['codex','claude']})).ok,false);
});
test('OMP usage limits apply to direct Codex and hand off to the independently signed-in subscription',async t=>{
  const {dir,cwd}=fixture(t),events=[];
  const file=mockWorker(t,dir,[{type:'result',subtype:'success',result:'done'}]);
  t.mock.method(omp,'binary',()=>file);
  t.mock.method(omp,'inspect',async()=>({ready:true,model:'openai-codex/gpt-5.5'}));
  t.mock.method(omp,'build',()=>({file:process.execPath,cwd,env:{},args:['-e',
    'console.log(JSON.stringify({type:"message_end",message:{role:"assistant",stopReason:"error",errorMessage:"usage limit"}}))']}));
  const result=await run({cwd,prompt:'Test',onEvent:e=>events.push(e)});
  assert.equal(result.provider,'claude');assert.equal(result.ok,true);
  assert.deepEqual(events.map(e=>[e.provider,e.type]),[['omp','start'],['omp','handoff'],['claude','start']]);
  assert.equal(events[1].limitRunner,'codex');
});
test('the local MCP process offers only project operations and keeps the same path boundary',t=>{
  const {cwd}=fixture(t);
  const requests=[
    ['initialize',{}],['tools/list',{}],
    ['tools/call',{name:'project',arguments:{action:'create',path:'example.txt',after:'Hello'}}],
    ['tools/call',{name:'project',arguments:{action:'read',path:'example.txt'}}],
    ['tools/call',{name:'project',arguments:{action:'read',path:'../other'}}]
  ].map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n');
  const reply=require('node:child_process').execFileSync(process.execPath,[require.resolve('../scripts/lib/whirlhouse-project-tool'),'--stdio',cwd],{cwd,env:{},input:requests,encoding:'utf8'}).trim().split('\n').map(line=>JSON.parse(line).result);
  assert.deepEqual(reply[1].tools.map(t=>t.name),['project']);
  assert.equal(reply[3].content[0].text,'Hello');
  assert.equal(reply[4].isError,true);
});
test('bundled model selection honors the ChatGPT account and trusted mode only enables project integrations explicitly',()=>{
  const models=['gpt-6.2-sol','gpt-6.1-terra'].map(id=>({provider:'openai-codex',id,selector:'openai-codex/'+id}));
  const model=omp.modelFor({models});
  assert.equal(model,'openai-codex/gpt-6.1-terra');
  assert.equal(omp.overlay(model).mcp.enableProjectConfig,false);
  assert.equal(omp.overlay(model,true).mcp.enableProjectConfig,true);
  assert.equal(omp.overlay(model,true).dev.autoqa,false);
});
