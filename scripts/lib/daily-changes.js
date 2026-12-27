'use strict';
// The model supplies two pieces of text, never a file path, Git ref or command.
// This module operates on an existing, tracked file in a connected local repo.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const check=(ok,message)=>{if(!ok)throw Error(message);};
const hash=text=>createHash('sha256').update(text).digest('hex');
const maxBytes=12288;
const git=(process.platform==='darwin'?[
  '/Library/Developer/CommandLineTools/usr/bin/git','/Applications/Xcode.app/Contents/Developer/usr/bin/git','/opt/homebrew/bin/git','/usr/bin/git'
]:['/usr/bin/git','/bin/git']).find(p=>fs.existsSync(p));
function repository(project) {
  const dir=project?.dir;
  check(git&&dir&&path.isAbsolute(dir)&&fs.realpathSync(dir)===dir&&dir!==path.parse(dir).root,'Choose a connected local Git project.');
  const dot=path.join(dir,'.git');
  const stat=fs.existsSync(dot)&&fs.lstatSync(dot);
  if(stat&&stat.isFile()&&stat.size<4096){
    // Accept a linked worktree only when Git's private directory points back
    // to this exact checkout. Arbitrary gitdir pointers remain excluded.
    const marker=fs.readFileSync(dot,'utf8').trim().match(/^gitdir: (\/.+\/\.git\/worktrees\/[^/]+)$/);
    const admin=marker?.[1];
    const read=name=>{
      const file=path.join(admin,name),s=fs.lstatSync(file);
      check(s.isFile()&&s.size<4096,'Invalid worktree metadata.');
      return fs.readFileSync(file,'utf8').trim();
    };
    check(admin&&fs.realpathSync(admin)===admin&&read('gitdir')===dot&&read('commondir')==='../..',
      'Choose a registered Git worktree.');
  }else check(stat&&stat.isDirectory(),'Choose the root of a standard Git checkout.');
  return (args,input,extra={})=>{
    const result=spawnSync(git,['--no-pager','--no-replace-objects','--literal-pathspecs',
      '-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-c','core.splitIndex=false',
      '-c','core.sparseCheckout=false','-c','commit.gpgSign=false','-c','gc.auto=0','-c','maintenance.auto=false',...args],
      {cwd:dir,input,encoding:'utf8',timeout:6000,maxBuffer:128*1024,
       env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_NO_LAZY_FETCH:'1',
         GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'',...extra}});
    check(!result.error&&result.status===0,'Git could not complete the local operation. Check the checkout, branch and file access.');
    return result.stdout.replace(/\n$/,'');
  };
}
function safeText(text) {
  check(typeof text==='string'&&Buffer.byteLength(text)<=maxBytes&&Buffer.from(text).toString('utf8')===text&&
    !/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(text),'Use plain UTF-8 with LF line endings, up to 12 KiB.');
  check(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[a-z0-9_-]{20,}|gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|AKIA[A-Z0-9]{16})|(?:secret|token|password|api[_-]?key)["']?\s*[:=]\s*["'][^"']{8,}/i.test(text),
    'Possible credentials found. Choose a different file.');
}
function snapshot(project,file) {
  check(typeof file==='string'&&file.length<=240&&file.split('/').every(x=>/^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*$/u.test(x))&&
    /\.(?:md|txt|css|html|ts|tsx|js|jsx|mjs|cjs|py|swift|go|rs|vue|svelte|scss)$/i.test(file)&&
    !/(^|\/)(?:node_modules|vendor|dist|build|credentials?|secrets?|private|tokens?)(?:[./_-]|$)/i.test(file),
    'Choose a source or documentation file inside the project. Hidden files and sensitive paths are excluded.');
  const run=repository(project),name=path.join(project.dir,file);
  check(fs.realpathSync(name)===name,'Linked paths are excluded.');
  const base=run(['rev-parse','--verify','HEAD^{commit}']);
  const entry=run(['ls-tree','-z',base,'--',file]);
  const blob=entry.match(/^100644 blob ([a-f0-9]{40,64})\t/)?.[1];
  check(blob&&entry==='100644 blob '+blob+'\t'+file+'\0','Select an existing tracked, non-executable file.');
  const fd=fs.openSync(name,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  let text;
  try{
    const stat=fs.fstatSync(fd);
    check(stat.isFile()&&!(stat.mode&0o111)&&stat.nlink===1&&stat.size>0&&stat.size<=maxBytes,'Choose a nonempty, non-executable regular file up to 12 KiB.');
    const data=Buffer.alloc(stat.size);
    check(fs.readSync(fd,data,0,data.length,0)===data.length,'File changed during preview.');
    text=data.toString('utf8');
    check(Buffer.from(text).equals(data),'Choose a UTF-8 file.');
  }finally{fs.closeSync(fd);}
  safeText(text);
  check(run(['hash-object','--no-filters','--stdin'],text)===blob&&
    run(['ls-files','--stage','-z','--',file])==='100644 '+blob+' 0\t'+file+'\0',
    'The selected file has local changes. Save those separately or select a clean file.');
  return {base,blob,root:hash(project.dir),file,text};
}
function verify(project,source) {
  const latest=snapshot(project,source.file);
  check(['base','blob','root','text'].every(k=>source[k]===latest[k]),'The checkout changed. Prepare a fresh file change.');
}
function edit(source,draft){
  let data;
  try{data=JSON.parse(draft);}catch{}
  check(data&&Object.keys(data).sort().join(',')==='after,before'&&typeof data.before==='string'&&
    typeof data.after==='string'&&data.before.trim()&&data.after!==data.before,
    'The writer must return a single JSON object with distinct before and after text.');
  const {before,after}=data,at=source.text.indexOf(before);
  check(at>=0&&at===source.text.lastIndexOf(before),'The proposed original text must match exactly once. Request a narrower edit.');
  const result=source.text.slice(0,at)+after+source.text.slice(at+before.length);
  check(result.trim(),'Refusing to empty the file.');
  safeText(result);
  return {before,after,line:source.text.slice(0,at).split('\n').length,result};
}
// Use a private Git index and create-only ref transaction. This never checks
// out a branch, runs project tooling, stages user changes or talks to a remote.
function publishLocal(project,source,draft,id,when,identity) {
  check(/^[0-9a-f-]{36}$/.test(id)&&Number.isFinite(Date.parse(when)),'Missing approval evidence.');
  verify(project,source);
  const {result}=edit(source,draft);
  const {base,file}=source,branch='spin/review-'+id,ref='refs/heads/'+branch;
  const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'spin-index-'));
  try{
    const gitRun=repository(project);
    const env={GIT_INDEX_FILE:path.join(scratch,'index'),GIT_AUTHOR_NAME:'SPIN Daily',GIT_COMMITTER_NAME:'SPIN Daily',
      GIT_AUTHOR_EMAIL:'spin@localhost.invalid',GIT_COMMITTER_EMAIL:'spin@localhost.invalid',GIT_AUTHOR_DATE:when,GIT_COMMITTER_DATE:when};
    if(identity){
      check(identity.author&&identity.email&&gitRun(['config','--local','--get','user.name'])===identity.author&&
        gitRun(['config','--local','--get','user.email'])===identity.email,'Check the registered Git identity.');
      env.GIT_AUTHOR_NAME=env.GIT_COMMITTER_NAME=identity.author;
      env.GIT_AUTHOR_EMAIL=env.GIT_COMMITTER_EMAIL=identity.email;
    }
    const run=(args,input)=>gitRun(args,input,env);
    const blob=run(['hash-object','-w','--no-filters','--stdin'],result);
    run(['read-tree',base]);
    run(['update-index','--cacheinfo','100644',blob,file]);
    const tree=run(['write-tree']);
    check(run(['diff-tree','--no-commit-id','--no-ext-diff','--no-textconv','--name-only','--no-renames','-r','-z',base,tree])===file+'\0',
      'The proposed tree contains an unexpected change.');
    const commit=run(['commit-tree',tree,'-p',base,'-m','Review proposed change to '+file]);
    const existing=()=>run(['for-each-ref','--format=%(objectname)',ref]);
    const prior=existing();
    // An app interruption after Git commits the ref can be retried safely.
    if(!prior)run(['update-ref','--stdin'],'verify HEAD '+base+'\ncreate '+ref+' '+commit+'\n');
    check(existing()===commit,'The local branch already exists with different content. Nothing was overwritten.');
    return {branch,commit,base,file,blob};
  }finally{fs.rmSync(scratch,{recursive:true,force:true});}
}
module.exports={snapshot,verify,edit,publishLocal};
