'use strict';

// Only the main, opaque preview window can initiate this one-shot check. No
// arbitrary task, account, model, app name or project path crosses the bridge.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const bridge=path.resolve(__dirname,'../codex-computer-use.sh');
const binaries=[
  '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
  '/Applications/ChatGPT.app/Contents/Resources/codex',
  '/Applications/Codex.app/Contents/Resources/codex'
];
function installedCLI(){
  return binaries.find(file=>{
    try{fs.accessSync(file,fs.constants.X_OK);return fs.statSync(file).isFile();}
    catch{return false;}
  });
}
function status(){
  // No CLI, Keychain or agent probe on render. Signature, subscription sign-in
  // and the unified computer-use route are checked only on explicit start.
  const installed=!!installedCLI()&&fs.existsSync(bridge)&&fs.existsSync(path.join(__dirname,'../omp-mcp-bootstrap.js'));
  return {installed,detail:installed?'Codex detected. Check window access on demand.':'Install Codex with Computer Use to check window access.'};
}
const failed='Could not verify this window. Keep the check visible and confirm Codex Computer Use is available.';
const messages={
  71:'Could not verify the installed Codex signature.',
  72:'Sign in to Codex with ChatGPT before checking this window.',
  73:'The unified Codex Computer Use bridge is unavailable. Check the SPIN installation.'
};
function verify(output,code){
  // Never display model text, even on a valid challenge. Bind the reply to
  // this particular cover and discard unsolicited text or private data.
  const match=/^(SPIN-[A-Z0-9]{6}) (CLEAR|UNKNOWN|(?:HEADING|START|CANCEL)(?:,(?:HEADING|START|CANCEL)){0,2})$/.exec(output.trim());
  if(!match||match[1]!==code)throw Error(failed);
  const names={HEADING:'Computer use heading',START:'Start check',CANCEL:'Cancel'};
  const flags=match[2].split(',');
  if(new Set(flags).size!==flags.length)throw Error(failed);
  const detail=match[2]==='CLEAR'?'The check panel controls appear to fit.':
    match[2]==='UNKNOWN'?'The control layout could not be assessed.':
    'Possibly clipped or missing controls include '+flags.map(k=>names[k]).join(', ')+'.';
  return {message:'Codex read this window’s challenge. '+detail};
}
let busy=false;
async function inspect({signal,code}={}){
  if(typeof code!=='string'||!/^SPIN-[A-Z0-9]{6}$/.test(code))throw Error('Start a fresh window check.');
  if(busy)throw Error('A window check is already running.');
  if(signal?.aborted)throw Error('Window check stopped.');
  const file=installedCLI();
  if(!file)throw Error('Install Codex with Computer Use first.');
  const env={PATH:path.dirname(process.execPath)+':/usr/bin:/bin:/usr/sbin',SHELL:'/bin/zsh',SPIN_CODEX_BIN:file};
  for(const key of ['HOME','USER','LANG','TMPDIR','LOGNAME'])if(process.env[key])env[key]=process.env[key];
  let cwd;
  try{cwd=fs.mkdtempSync(path.join(os.tmpdir(),'spin-window-'));}
  catch{throw Error('Could not create a private temporary directory.');}
  busy=true;
  try{
    const output=await new Promise((resolve,reject)=>{
      let child;
      try{
        child=cp.spawn('/bin/bash',['-p',bridge,'--preview-check'],{cwd,env,detached:true,stdio:['ignore','pipe','ignore']});
      }catch{return reject(Error(failed));}
      let raw='',reason;
      const kill=()=>{if(child.pid)try{process.kill(-child.pid,'SIGKILL');}catch{}};
      const stop=message=>{if(!reason){reason=message;kill();}};
      const cancel=()=>stop('Window check stopped.');
      const timer=setTimeout(()=>stop('Window check timed out.'),90000);
      process.once('exit',kill);
      signal?.addEventListener('abort',cancel,{once:true});
      child.stdout.setEncoding('utf8');
      child.stdout.on('data',chunk=>{
        if(raw.length+chunk.length>256)stop(failed);
        else raw+=chunk;
      });
      child.stdout.on('error',()=>stop(failed));
      child.once('error',()=>stop(failed));
      child.once('close',rc=>{
        clearTimeout(timer);
        process.removeListener('exit',kill);
        signal?.removeEventListener('abort',cancel);
        if(reason||rc!==0)return reject(Error(reason||messages[rc]||failed));
        resolve(raw);
      });
      if(signal?.aborted)cancel();
    });
    return verify(output,code);
  }finally{
    busy=false;
    try{fs.rmSync(cwd,{recursive:true,force:true});}catch{}
  }
}
module.exports={status,inspect};
