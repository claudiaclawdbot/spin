'use strict';
// The preview uses OMP as a harness for the Codex subscription, never as
// another reviewer or another quota pool. The legacy profile can have API
// keys, MCP servers, project hooks and paid fallback chains. Do not borrow it.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const run=require('node:util').promisify(require('node:child_process').execFile);
const home=path.join(os.homedir(),'Library/Application Support/Whirlhouse OMP');
const bundled=path.resolve(__dirname,'../../bin/omp');
// Installed builds must never silently substitute a different executable. The
// standalone repository keeps a fallback for local development on this Mac.
const files=__dirname.includes('.app/Contents/Resources/')?[bundled]:
  [bundled,'/Applications/SPIN.app/Contents/Resources/bin/omp','/opt/homebrew/bin/omp','/usr/local/bin/omp'];
const provider='openai-codex';
const approved=['gpt-6.1-terra','gpt-6.2-sol','gpt-6.1-sol','gpt-6-sol','gpt-5.6-terra','gpt-5.6-sol','gpt-5.5','gpt-6-luna','gpt-5.6-luna'];
const login=['auth-broker','login',provider];
const common=['--no-session','--untrusted-project','--offline','--no-context-files','--no-extensions','--no-rules','--no-skills','--no-title','--no-lsp'];
const connect='Connect OMP with ChatGPT for Whirlhouse.';
const unavailable='OMP subscription check failed. Reconnect OMP or use direct Codex.';
function binary(){
  return files.find(f=>{try{fs.accessSync(f,fs.constants.X_OK);return fs.statSync(f).isFile();}catch{return false;}});
}
function environment(file,create=false){
  if(!files.includes(file))throw Error(unavailable);
  if(create)fs.mkdirSync(home,{recursive:true,mode:0o700});
  const st=fs.lstatSync(home);
  if(!st.isDirectory()||st.uid!==process.getuid()||st.mode&0o077||fs.realpathSync(home)!==home)
    throw Error(unavailable);
  // Bun reads .env even when the caller supplies an empty environment.
  for(const dir of ['','.omp','.omp/agent']){
    for(const item of ['.env','.env.local','.env.development','.env.development.local','mcp.json','.mcp.json','models.yml','models.json','extensions','hooks']){
      if(fs.existsSync(path.join(home,dir,item)))throw Error(unavailable);
    }
  }
  return {HOME:home,PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin',
    SHELL:'/bin/zsh',LANG:'en_US.UTF-8',PI_AUTH_NO_BORROW:'1'};
}
function modelFor(catalog){
  const rows=catalog?.models;
  if(!Array.isArray(rows))return;
  for(const id of approved){
    const selector=provider+'/'+id;
    if(rows.some(m=>m?.provider===provider&&m.id===id&&m.selector===selector))return selector;
  }
}
// Check only the count and kind of enabled credentials. Never read account
// names, provider tokens, expiration payloads or OAuth refresh material.
const checkSQL=`SELECT CASE WHEN count(*)=1 AND sum(provider='openai-codex' AND credential_type='oauth')=1
  THEN 1 ELSE 0 END FROM auth_credentials WHERE disabled_cause IS NULL`;
async function inspect(file){
  if(!files.includes(file))return {ready:false,detail:'OMP not installed'};
  const db=path.join(home,'.omp/agent/agent.db');
  let version;
  try{
    const {stdout}=await run(file,['--version'],{cwd:os.tmpdir(),env:{HOME:home,PATH:'/usr/bin:/bin'},timeout:8000});
    version=stdout.trim().match(/^omp\/(\d+\.\d+\.\d+)$/)?.[1];
  }catch{}
  if(!version)return {ready:false,detail:'Could not confirm the OMP version.'};
  if(!fs.existsSync(db))return {ready:false,version,detail:connect};
  try{
    const env=environment(file);
    if(!fs.lstatSync(db).isFile()||fs.realpathSync(db)!==db)throw Error();
    const options={cwd:home,env,timeout:12000,maxBuffer:1024*1024};
    const active=await run('/usr/bin/sqlite3',['-batch','-readonly','-init','/dev/null',db,checkSQL],options);
    if(active.stdout.trim()!=='1')return {ready:false,version,detail:connect};
    const {stdout}=await run(file,['models',provider,'--no-extensions','--json'],options);
    const model=modelFor(JSON.parse(stdout));
    if(!model)return {ready:false,version,detail:'No approved ChatGPT model in OMP. Using direct account routing.'};
    const help=await run(file,['--help'],options);
    if([...common,'--trusted-extension','--tools','--no-pty','--max-time','--no-tools','--config','--models','--mode','--approval-mode','--cwd'].some(a=>!help.stdout.includes(a)))
      throw Error();
    return {ready:true,version,model,detail:'ChatGPT via OMP · '+model};
  }catch{return {ready:false,version,detail:unavailable};}
}
function overlay(model,trusted=false){
  if(!approved.some(id=>model===provider+'/'+id))throw Error(unavailable);
  return {
    modelRoles:Object.fromEntries(['default','smol','slow','plan','task'].map(role=>[role,model])),
    modelProviderOrder:[provider],enabledModels:[model],
    retry:{enabled:false,modelFallback:false,fallbackChains:{}},
    dev:{autoqa:false},codexResets:{autoRedeem:false},advisor:{enabled:false},autolearn:{enabled:false},
    memories:{enabled:false},mcp:{enableProjectConfig:trusted===true},startup:{setupWizard:false}
  };
}
function launch(file,model,root,{trusted=false,managed=false}={}){
  const env=environment(file);
  if(root&&(!path.isAbsolute(root)||!fs.statSync(root).isDirectory()))throw Error('Choose a registered project folder.');
  const cwd=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spin-omp-'));
  const config=path.join(cwd,'subscription.yml');
  const cleanup=()=>{try{fs.unlinkSync(config);}catch{}try{fs.rmdirSync(cwd);}catch{}};
  try{
    const full=!!root&&!managed&&trusted===true;
    fs.writeFileSync(config,JSON.stringify(overlay(model,full)),{mode:0o600,flag:'wx'});
    const args=[...(full?['--offline']:common),'--config',config,'--model',model,'--models',model];
    if(managed){
      // No repository hooks, MCP servers, URL readers, subprocesses or shell.
      // This exact bundled module supplies all managed project tools.
      args.push('--cwd',root,'--trusted-extension',require.resolve('./whirlhouse-project-tool'),
        '--tools','project','--no-pty','--max-time','15m','-p','--mode','json');
      env.WHIRLHOUSE_WORKTREE=root;
    }else if(root){
      args.push('--cwd',root,'--approval-mode','always-ask');
      env.TERM='xterm-256color';
    }else args.push('-p','--no-tools','--mode','json');
    return {file,args,cwd,env,model,cleanup};
  }catch(e){cleanup();throw e;}
}
async function interactive(file,root,{trusted=false}={}){
  const info=await inspect(file);
  if(!info.ready)throw Error(info.detail);
  return launch(file,info.model,root,{trusted});
}
function build(file,model,root){
  if(!root)throw Error('Choose a worktree.');
  return launch(file,model,root,{managed:true});
}
async function draft(file,model){
  const info=await inspect(file);
  if(!info.ready||model!==info.model)throw Error(unavailable);
  return launch(file,info.model);
}
// OMP emits newline-delimited JSON including repeated partial messages.
// Only the final assistant text may become a draft. Never persist the stream.
function decoder(model,runnerError){
  let tail='',result,error;
  function failed(text,code){
    const e=runnerError('codex',text,code);
    if(!e.limitRunner&&/unknown (?:option|model|flag)|invalid model|no models available|not logged in|authentication failed|login required|oauth token.*expired/i.test(text))
      e.harnessFailure=true;
    return e;
  }
  const invalid=()=>Error('OMP returned an unverified reply. Check the model and retry.');
  function line(raw){
    if(!raw.trim()||error)return;
    let row;
    try{row=JSON.parse(raw);}catch{error=invalid();return;}
    if(row?.type==='tool_execution_start'){error=invalid();return;}
    if(row?.type!=='message_end'||row.message?.role!=='assistant')return;
    const msg=row.message;
    if(msg.stopReason==='error'||msg.stopReason==='aborted'){
      error=failed(msg.errorMessage||'',1);
      return;
    }
    if(result||msg.provider!==provider||provider+'/'+msg.model!==model||msg.stopReason!=='stop'||
       !Array.isArray(msg.content)||msg.content.some(x=>!['text','thinking'].includes(x?.type))){
      error=invalid();return;
    }
    result=msg.content.filter(x=>x.type==='text'&&typeof x.text==='string').map(x=>x.text).join('\n').trim();
    if(!result||result.length>65536)error=invalid();
  }
  return {
    push(chunk){
      const lines=(tail+chunk).split('\n');
      tail=lines.pop();
      if(tail.length>1024*1024)return false;
      for(const raw of lines)line(raw);
      return true;
    },
    finish(code,diagnostic){
      line(tail);
      if(error?.limitRunner)throw error;
      if(code!==0){
        const issue=failed(diagnostic,code);
        if(issue.limitRunner||!error)throw issue;
      }
      if(error||!result)throw error||invalid();
      return result;
    }
  };
}
module.exports={binary,build,login,environment,inspect,interactive,draft,decoder,modelFor,overlay,checkSQL};
