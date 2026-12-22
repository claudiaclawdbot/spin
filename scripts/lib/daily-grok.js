'use strict';
// Grok's editor account does not establish a CLI billing route. Keep the CLI's
// browser login in a separate profile. Never copy, read or parse credentials.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
function profile(home=os.homedir()){
  const root=path.join(home,'Library','Application Support','SPIN Daily','Grok');
  return {root,config:path.join(root,'config.toml'),auth:path.join(root,'auth.json'),
    proof:path.join(root,'.spin-browser-login'),empty:path.join(root,'clean-home')};
}
function regular(file){
  try { const st=fs.lstatSync(file);return st.isFile()&&st.nlink===1&&st.size>0; }
  catch {return false;}
}
function prepare(p) {
  for(const dir of [p.root,p.empty]){
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    if(fs.realpathSync(dir)!==dir) throw Error('Grok profile must be a local directory.');
  }
  fs.rmSync(p.proof,{force:true});
}
function loginComplete(p) {
  if(!regular(p.auth))throw Error('Grok did not confirm the browser login. Verify the CLI version and try again.');
  fs.writeFileSync(p.proof,'grok login --oauth\n',{mode:0o600,flag:'wx'});
}
function linked(p){
  return regular(p.auth)&&regular(p.proof)&&fs.realpathSync(p.root)===p.root&&fs.realpathSync(p.empty)===p.empty;
}
function isolated(env,p){
  return {...env,HOME:p.empty,GROK_HOME:p.root};
}
function safeProfile(p,inspect){
  // Explicit allowlist for metadata written by the installer. Model overrides,
  // API keys, mixed user profiles or newly added hooks require manual handoff.
  const layers=inspect?.configSources?.layers;
  if(!Array.isArray(layers)||layers.some(l=>l.role!=='user'||l.path!==p.config))return false;
  if(!['hooks','mcpServers','plugins','projectInstructions','skills'].every(k=>Array.isArray(inspect[k])&&!inspect[k].length))return false;
  if(!fs.existsSync(p.config))return !layers.length;
  if(!regular(p.config)||fs.statSync(p.config).size>4096)return false;
  let section='';
  for(const line of fs.readFileSync(p.config,'utf8').split(/\r?\n/).map(l=>l.trim())){
    if(!line||line.startsWith('#'))continue;
    if(['[cli]','[marketplace]'].includes(line)){section=line;continue;}
    if(section==='[cli]'&&/^installer\s*=\s*"[\w.-]+"$/.test(line))continue;
    if(section==='[marketplace]'&&/^default_skills_installs_purged\s*=\s*(?:true|false)$/.test(line))continue;
    return false;
  }
  return true;
}
function invocation(cwd,input) {
  const tmp=fs.mkdtempSync(path.join(cwd,'grok-')),file=path.join(tmp,'brief.txt');
  const cleanup=()=>fs.rmSync(tmp,{recursive:true,force:true});
  try {
    fs.writeFileSync(file,input,{flag:'wx',mode:0o600});
    return {args:['--prompt-file',file,'--tools','','--deny','*','--no-subagents','--disable-web-search',
      '--permission-mode','dontAsk','--max-turns','1','--verbatim','--output-format','plain'],cleanup};
  } catch(e){cleanup();throw e;}
}
module.exports={profile,prepare,loginComplete,linked,isolated,safeProfile,invocation};
