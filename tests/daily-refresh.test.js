'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

test('the installed-style bridge can refresh accounts repeatedly without crashing or overlapping',()=>{
  const cwd=process.env.DAILY_TEST_RESOURCES||path.resolve(__dirname,'..');
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'spin-refresh-'));
  try {
    const child=spawnSync(process.execPath,['-e',`
      const assert=require('node:assert/strict');
      const planModule=require('./scripts/lib/daily-portfolio');
      const workers=require('./scripts/lib/daily-workers');
      let refresh, probes=0, enabled=false;
      global.setInterval=(fn,ms)=>{
        if(ms===900000)refresh=fn;
        return {unref(){}};
      };
      workers.probe=async()=>{probes++;return []};
      require('./scripts/lib/daily').start();
      planModule.read=()=>({enabled,continuous:enabled,projects:[]});
      (async()=>{
        await refresh();
        assert.equal(probes,0);
        enabled=true;
        await Promise.all([refresh(),refresh()]);
        assert.equal(probes,1);
        await refresh();
        assert.equal(probes,2);
        process.stdin.emit('data', Buffer.from(JSON.stringify({op:'pause',pause:true,seq:1})+'\\n'));
        await new Promise(resolve=>setImmediate(resolve));
        await refresh();
        assert.equal(probes,2);
      })().catch(e=>{console.error(e);process.exitCode=1});
    `],{cwd,input:'',encoding:'utf8',timeout:8000,env:{HOME:home,SPIN_DAILY_HOME:home,PATH:process.env.PATH}});
    assert.equal(child.status,0,child.stderr);
    assert.equal(child.stdout.includes('Account refresh failed'),false);
  } finally { fs.rmSync(home,{recursive:true,force:true}); }
});
