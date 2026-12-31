'use strict';
// Use only Whirlhouse's own terminal, with a separate socket and no session restore.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {setTimeout:delay}=require('node:timers/promises');
const exec=promisify(execFile);
const workers=require('./daily-workers');
const home=os.homedir();
// Darwin's sockaddr_un.sun_path has room for 103 bytes plus a NUL.
const standardSocket=path.join(home,'.local/state/whirlhouse/cmux.sock');
const socketDir=Buffer.byteLength(standardSocket)<=103?path.dirname(standardSocket):
  path.join('/private/tmp','whirlhouse-'+process.getuid()+'-'+createHash('sha256').update(home).digest('hex').slice(0,12));
const socket=path.join(socketDir,'cmux.sock');
const engines={terminal:'Terminal',omp:'OMP',codex:'Codex',claude:'Claude'};
const digest=value=>createHash('sha256').update(value).digest('hex');
const check=(ok,message)=>{if(!ok)throw Error(message);};
const baseEnv=()=>({
  HOME:home, USER:os.userInfo().username, LANG:'en_US.UTF-8',
  PATH:'/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin', SHELL:'/bin/zsh'
});
function executable(file){
  try {fs.accessSync(file,fs.constants.X_OK);return fs.statSync(file).isFile();}
  catch{return false;}
}
function installation(){
  const app=path.resolve(__dirname,'../../../Helpers/Whirlhouse Terminal.app');
  const cli=path.join(app,'Contents/Resources/bin/cmux');
  if(executable(cli)&&executable(path.join(app,'Contents/MacOS/cmux')))return {app,cli};
}
function binary(engine){
  return engine==='omp'?require('./preview-omp').binary():workers.setupPlan(engine).file;
}
function status(){
  const installed=!!installation();
  return {installed,engines:installed?Object.keys(engines).filter(key=>{
    try {return key==='terminal'||!!binary(key);}
    catch{return false;}
  }):[]};
}
function validProject({id,name,root,engine='terminal',trusted=false}){
  check(typeof id==='string'&&/^[a-z0-9][\w.:-]{0,70}$/i.test(id),'Choose a registered project.');
  check(Object.hasOwn(engines,engine)&&typeof engine==='string','Choose a supported terminal.');
  check(typeof root==='string'&&path.isAbsolute(root)&&root!=='/'&&root!==home&&!/[\x00-\x1f\x7f]/.test(root),
    'Select a project folder.');
  let safe=false;
  try {safe=fs.realpathSync(root)===root&&fs.statSync(root).isDirectory();} catch {}
  check(safe,'Reconnect the project folder. It moved or contains a link.');
  const label=(typeof name==='string'?name:'').replace(/[\p{C}]/gu,' ').trim().slice(0,64)||id;
  // A lower-trust project must never reuse an existing elevated session.
  const projectTrusted=engine==='omp'&&trusted===true;
  const title=engines[engine]+(projectTrusted?' · Trusted':'');
  return {title:label+' · '+title,root,engine,trusted:projectTrusted,
    description:'Whirlhouse • '+id+' • '+title+' • '+digest(root).slice(0,12)};
}
function transport({app,cli}){
  const env={...baseEnv(),CMUX_QUIET:'1',CMUX_CLI_SENTRY_DISABLED:'1'};
  const settings={CMUX_SOCKET_PATH:socket, CMUX_ALLOW_SOCKET_OVERRIDE:'1', CMUX_SOCKET_ENABLE:'1',
    CMUX_SOCKET_MODE:'automation', CMUX_DISABLE_SESSION_RESTORE:'1', CMUX_BUNDLED_CLI_PATH:cli};
  const command=(file,args)=>exec(file,args,{env,timeout:5000,maxBuffer:1024*1024,cwd:home});
  const launch=()=>command('/usr/bin/open',['-Fg',...Object.entries(settings).flatMap(([k,v])=>['--env',k+'='+v]),app]);
  const ready=()=>{
    const s=fs.lstatSync(socket,{throwIfNoEntry:false});
    check(!s||s.isSocket()&&s.uid===process.getuid()&&!(s.mode&0o077),'The private terminal socket is unavailable.');
    return !!s;
  };
  const request=async args=>{
    check(ready(),'The project terminal closed.');
    const {stdout}=await command(cli,['--socket',socket,'--json','--id-format','uuids',...args]);
    return stdout;
  };
  return {
    async connect(){
      fs.mkdirSync(socketDir,{mode:0o700,recursive:true});
      const dir=fs.lstatSync(socketDir);
      check(dir.isDirectory()&&dir.uid===process.getuid()&&!(dir.mode&0o077)&&fs.realpathSync(socketDir)===socketDir,
        'The private terminal folder is unavailable.');
      if(ready()){
        try {await request(['ping']);return;} catch {}
      }
      await launch();
      for(let i=0;i<40;i++){
        await delay(200);
        if(ready()){
          try {await request(['ping']);return;} catch {}
        }
      }
      throw Error('Reopen Whirlhouse Terminal and check that its private socket is available.');
    },
    async list(){return JSON.parse(await request(['list-workspaces'])).workspaces;},
    async create(args){await request(['new-workspace',...args]);},
    async focus(id){await request(['select-workspace','--workspace',id]);},
    async activate(){await command('/usr/bin/open',[app]);}
  };
}
// The shell only receives trusted executable paths, a fixed operation and a hash.
// Neither a user task, project name nor a repository path is pasted into a shell.
function layout({root,engine,trusted}){
  const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
  const pane=op=>{
    const surface={type:'terminal'};
    if(op!=='terminal'){
      const command=['/usr/bin/env','-i','PATH=/usr/bin:/bin','TERM=xterm-256color',
        process.execPath,__filename,op,digest(root)];
      if(op==='omp'&&trusted===true)command.push('trusted');
      check(!command.some(value=>/[\x00-\x1f\x7f]/.test(value)),'Invalid local terminal path.');
      surface.command=command.map(quote).join(' ');
    }
    return {pane:{surfaces:[surface]}};
  };
  return JSON.stringify({direction:'horizontal',split:0.62,children:[pane(engine),pane('summary')]});
}
async function verify(engine){
  if(engine==='terminal')return;
  const file=binary(engine);
  const account=engine==='omp'?await require('./preview-omp').inspect(file):
    (await workers.probe(home,{[engine]:file}))[0];
  check(account.ready,account.detail||'Check the subscription sign-in before opening this agent.');
  return file;
}
async function resolve(project,bridge,preflight){
  const {title,root,engine,description}=project;
  await bridge.connect();
  const matches=row=>row.description===description&&row.current_directory===root;
  const existing=(await bridge.list()).find(matches);
  if(existing){
    check(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(existing.id),'Invalid terminal reference.');
    await bridge.focus(existing.id);
  }else{
    await preflight(engine);
    await bridge.create(['--name',title,'--description',description,'--cwd',root,'--focus','true','--layout',layout(project)]);
    // cmux acknowledges layout creation before the shell reports its cwd.
    // Never retry workspace creation or type into a terminal on a slow start.
    let matched=false;
    for(let i=0;i<16;i++){
      if((await bridge.list()).some(matches)){matched=true;break;}
      await delay(150);
    }
    check(matched,'Check the new terminal’s folder before using it.');
  }
  await bridge.activate();
  return {message:existing?'Switched to your project workspace.':'Opened a project workspace with a second terminal for review.'};
}
const opening=new Map();
async function open(options){
  const project=validProject(options),files=installation();
  check(files,'Reinstall Whirlhouse to restore the bundled project terminal.');
  if(opening.has(project.description))return opening.get(project.description);
  const task=resolve(project,transport(files),verify).catch(e=>{
    // Never forward child stderr, process arguments or file paths into the web view.
    if(e.code||e.cmd||e instanceof SyntaxError)throw Error('Could not open a project terminal. Check the Whirlhouse installation.');
    throw e;
  }).finally(()=>opening.delete(project.description));
  opening.set(project.description,task);
  return task;
}
async function runPane(op,hash,trusted){
  const root=process.cwd();
  check(digest(root)===hash,'Wrong terminal folder.');
  if(process.stdout.isTTY)process.stdout.write('\x1b[2J\x1b[H');
  if(op==='summary'){
    console.log('Whirlhouse  ·  Project review\n'+path.basename(root).replace(/[\p{C}]/gu,' ')+'\n');
    if(!fs.existsSync(path.join(root,'.git')))return;
    const {stdout}=await exec('/usr/bin/git',['--no-pager','--no-replace-objects','-c','core.hooksPath=/dev/null',
      '-c','core.fsmonitor=false','log','-4','--no-patch','--no-show-signature','--no-decorate','--format=%h · %cs · %s','HEAD','--'],
      {timeout:4000,maxBuffer:32768,env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
        GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'}});
    for(const line of stdout.trim().split('\n').slice(0,4))console.log(line.replace(/[\p{C}]/gu,' ').slice(0,160));
    return;
  }
  check(['omp','codex','claude'].includes(op),'Unknown agent.');
  const file=op==='omp'?binary(op):await verify(op);
  const plan=op==='omp'?await require('./preview-omp').interactive(file,root,{trusted}):{
    file,env:{...baseEnv(),TERM:'xterm-256color'},
    args:op==='codex'?['--sandbox','workspace-write','--ask-for-approval','on-request',
      '-c','model_provider="openai"','-c','forced_login_method="chatgpt"']:
      ['--setting-sources','','--settings','{"disableAllHooks":true,"autoMemoryEnabled":false}',
        '--strict-mcp-config','--no-chrome','--permission-mode','default']
  };
  try{
    await new Promise((ok,fail)=>{
      const child=spawn(plan.file,plan.args,{env:plan.env,stdio:'inherit',cwd:plan.cwd||root});
      child.once('error',fail);
      child.once('exit',code=>code===0?ok():fail(Error('Session ended.')));
    });
  }finally{await plan.cleanup?.();}
}
if(require.main===module){
  // The fresh shell strips inherited API keys. Restore the local identity
  // for the subscription checks without embedding it in command history.
  Object.assign(process.env,baseEnv());
  runPane(process.argv[2],process.argv[3],process.argv[4]==='trusted').catch(()=>{
    console.error('Could not start this pane. Recheck the project folder and agent sign-in in Whirlhouse.');
    process.exitCode=1;
  });
}
module.exports={status,open,validProject,resolve};
