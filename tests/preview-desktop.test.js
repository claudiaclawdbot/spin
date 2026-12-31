'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const cp=require('node:child_process');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const desktop=require('../scripts/lib/preview-desktop');
const code='SPIN-A5CZ9D';

// Exercise the production parser, process binding and cancellation without any
// device access, subscription calls or actual commands, including on Linux.
function fake(t){
  const isCli=file=>String(file).startsWith('/Applications/ChatGPT.app/');
  const {accessSync,statSync}=fs;
  t.mock.method(fs,'accessSync',(file,mode)=>isCli(file)?undefined:accessSync(file,mode));
  t.mock.method(fs,'statSync',(file,opts)=>isCli(file)?{isFile:()=>true}:statSync(file,opts));
  const calls=[];
  t.mock.method(cp,'spawn',(...args)=>{
    const child=Object.assign(new EventEmitter(),{pid:1234,stdout:new PassThrough(),args});
    calls.push(child);
    return child;
  });
  t.mock.method(process,'kill',(pid,signal)=>{
    assert.equal(pid,-1234);
    assert.equal(signal,'SIGKILL');
    queueMicrotask(()=>calls.at(-1).emit('close',null));
  });
  return calls;
}
test('offline inventory, fixed invocation and one-use challenge',async t=>{
  const calls=fake(t);
  assert.equal(desktop.status().installed,true);
  await assert.rejects(desktop.inspect({code:'SPIN-1234;5'}));
  assert.equal(calls.length,0);
  const check=desktop.inspect({code,task:'user input',project:'private-root'});
  const [{args:[exe,args,opts]}]=calls;
  assert.equal(exe,'/bin/bash');
  assert.deepEqual(args,['-p',require.resolve('../scripts/codex-computer-use.sh'),'--preview-check']);
  assert.doesNotMatch(JSON.stringify([args,opts]),/SPIN-A5CZ9D|user input|private-root|API_KEY|CODEX_HOME|SPIN_ALLOW_UNSIGNED/);
  assert.equal(opts.detached,true);
  assert.deepEqual(opts.stdio,['ignore','pipe','ignore']);
  await assert.rejects(desktop.inspect({code}),/already running/);
  calls[0].stdout.write(code+' START,CANCEL\n');
  calls[0].emit('close',0);
  const {message}=await check;
  assert.match(message,/Start check, Cancel/);
  assert.ok(!fs.existsSync(opts.cwd));
});
test('reject replay, unrelated content, malformed flags and provider failures',async t=>{
  const calls=fake(t);
  for(const [reply,rc,problem] of [
    ['SPIN-ABCDE5 CLEAR',0,/Could not verify/],
    [code+' CLEAR\nprivate notes',0,/Could not verify/],
    [code+' START,START',0,/Could not verify/],
    [code+' CLEAR',71,/signature/],
    [code+' CLEAR',72,/ChatGPT/],
    [code+' CLEAR',73,/unavailable/],
    ['UNAVAILABLE',0,/Could not verify/]
  ]){
    const inspection=desktop.inspect({code});
    calls.at(-1).stdout.write(reply);
    calls.at(-1).emit('close',rc);
    await assert.rejects(inspection,e=>problem.test(e.message)&&!e.message.includes('private notes'));
  }
});
test('cancellation stops child group, limits output and leaves no exit handlers',async t=>{
  const calls=fake(t), before=process.listenerCount('exit');
  const controller=new AbortController();
  const inspection=desktop.inspect({code,signal:controller.signal});
  controller.abort();
  await assert.rejects(inspection,/stopped/);
  await assert.rejects(desktop.inspect({code,signal:controller.signal}),/stopped/);
  assert.equal(calls.length,1);
  const second=desktop.inspect({code});
  calls.at(-1).stdout.write('x'.repeat(257));
  await assert.rejects(second,/Could not verify/);
  assert.equal(process.listenerCount('exit'),before);
});
