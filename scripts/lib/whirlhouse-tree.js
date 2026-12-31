'use strict';
// A detached working tree with the index and git administration OUTSIDE it.
// Only tracked source is exported. No .git link, ignored data, local changes,
// submodule fetches, dependency installation or project lifecycle scripts.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(cp.execFile);
const {createHash}=require('node:crypto');
const digest=s=>createHash('sha256').update(s).digest('hex');
function test(ok,text){if(!ok)throw Object.assign(Error(text),{safe:true});}
const env={PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1'};
const clean=s=>typeof s==='string'&&!/[\x00-\x1f\\]|(?:^|\/)(?:\.git|\.env[^/]*|\.npmrc|\.dev\.vars.*|\.netrc|\.ssh|\.aws|\.wrangler|\.mcp\.json|\.claude|\.codex|\.omp|\.cursor|node_modules|\.next|dist|coverage|[.]{1,2}|[^/]*(?:credentials|private[-_]key|secrets?\.json)|[^/]*\.(?:key|p12|pfx|pem|sqlite3?|db|log|ndjson|jsonl|csv|tsv|zip|gz|tar|pdf|png|webp|jpg|woff2?|mp4|mov|gif))(?:\/|$)/i.test(s)&&!s.startsWith('/');
const sensitive=s=>/-----BEGIN [^\n]*PRIVATE KEY-----|\b(?:sk-(?:live-|proj-|ant-)?[a-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9]{24,}|github_pat_\w{20,}|AKIA[A-Z0-9]{16}|(?:sk|rk)_(?:live|test)_\w{12,}|xox[baprs]-[\w-]{12,})|(?:api[_-]?key|password|token|secret)\s*[:=]\s*["'][^"'\s]{16,}["']|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(s);
function tree(home,p,j){
  test(/^[a-f0-9-]{36}$/.test(j.id)&&p?.dir&&path.isAbsolute(p.dir)&&fs.realpathSync(p.dir)===p.dir,'Reconnect the original project folder.');
  const dir=path.join(home,'Builds',j.id),cwd=path.join(dir,'work'),idx=path.join(dir,'index');
  const git=(args,extra={},input)=>cp.execFileSync('/usr/bin/git',['-C',p.dir,'-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-c','core.autocrlf=false','-c','core.attributesFile=/dev/null','-c','commit.gpgSign=false','-c','core.quotePath=false',...args],{env:{...env,...extra},timeout:25000,maxBuffer:16*1024*1024,encoding:'utf8',stdio:['pipe','pipe','pipe'],input});
  const scoped=(args,input)=>git(args,{GIT_INDEX_FILE:idx,GIT_WORK_TREE:cwd,GIT_LITERAL_PATHSPECS:'1'},input);
  const root=git(['rev-parse','--show-toplevel']).trim();
  test(root===p.dir,'Connect the top level of the Git repository.');
  const head=git(['rev-parse','--verify','HEAD']).trim();
  test(!j.head||head===j.head,'The project moved. Inspect the saved work before starting from the new version.');
  const base=j.base||head;
  test(/^[a-f0-9]{40,64}$/.test(base)&&git(['rev-parse','--verify',base+'^{commit}']).trim()===base,'The approved starting commit is unavailable.');
  if(base!==head)git(['merge-base','--is-ancestor',head,base]);
  function safeDir(){
    for(const f of [path.dirname(dir),dir,cwd])test(fs.lstatSync(f).isDirectory()&&fs.realpathSync(f)===f,'Private checkout is unavailable.');
    test(fs.lstatSync(idx).isFile(),'The checkpoint index is missing.');
  }
  function prepare(){
    if(fs.existsSync(idx)){safeDir();return;}
    fs.mkdirSync(path.dirname(dir),{recursive:true,mode:0o700});
    test(fs.realpathSync(path.dirname(dir))===path.dirname(dir),'The build folder must be local.');
    fs.mkdirSync(dir,{mode:0o700});
    fs.mkdirSync(cwd,{mode:0o700});
    const entries=git(['ls-tree','-rlz',base]).split('\0').filter(Boolean);
    let size=0;
    const files=[];
    for(const entry of entries){
      const match=entry.match(/^100(?:644|755) blob [a-f0-9]+ +(\d+)\t(.+)$/);
      if(!match||!clean(match[2])||+match[1]>2097152)continue;
      size+=+match[1];files.push(match[2]);
    }
    test(files.length&&files.length<=25000&&size<256*1024*1024,'Choose a smaller source project for a managed build.');
    scoped(['read-tree',base]);
    scoped(['checkout-index','--prefix='+cwd+'/','-z','--stdin'],files.join('\0')+'\0');
    fs.writeFileSync(path.join(dir,'source.json'),JSON.stringify(files),{mode:0o600,flag:'wx'});
  }
  function capture(){
    safeDir();
    const before=JSON.parse(fs.readFileSync(path.join(dir,'source.json'),'utf8'));
    let items=[];
    function walk(folder){
      for(const obj of fs.readdirSync(folder,{withFileTypes:true})){
        const abs=path.join(folder,obj.name),rel=path.relative(cwd,abs);
        test(clean(rel)&&!obj.isSymbolicLink()&&(obj.isDirectory()||obj.isFile()),'The agent created an unsupported file. Inspect the private checkout.');
        if(obj.isDirectory())walk(abs);
        else{
          const st=fs.lstatSync(abs);
          test(st.isFile()&&st.nlink===1&&st.size<=2097152&&items.length<25100,'A generated file exceeds the local build limits.');
          items.push(rel);
        }
      }
    }
    walk(cwd);
    scoped(['read-tree',base]);
    // Never silently replace a withheld file with an agent-created namesake.
    const hidden=new Set(scoped(['ls-files','-z']).split('\0'));
    for(const f of before)hidden.delete(f);
    test(!items.some(f=>hidden.has(f)),'An excluded file would be overwritten.');
    scoped(['add','-f','-A','--pathspec-from-file=-','--pathspec-file-nul'],[...new Set([...before,...items])].join('\0')+'\0');
    const args=['diff','--cached','--no-ext-diff','--no-textconv','--no-renames',base];
    const files=scoped([...args,'--name-only','-z']).split('\0').filter(Boolean);
    test(files.length<=48&&files.every(file=>clean(file)&&!/^\.|(^|\/)(?:\.github|\.gitmodules|\.gitattributes|\.husky|\.vscode)\//.test(file)),'Change touches restricted paths or more than 48 files. Narrow the assignment.');
    const diff=scoped(args);
    test(Buffer.byteLength(diff)<=64000&&!/^(?:Binary files |GIT binary patch)/m.test(diff),'Split this build into smaller text changes for review.');
    test(!sensitive(diff),'A change may contain account or credential data. Review locally.');
    scoped([...args,'--check']);
    const tree=scoped(['write-tree']).trim();
    return {files,diff,tree,hash:digest(diff)};
  }
  function publish(snapshot,who){
    const fresh=capture();
    test(snapshot.tree===fresh.tree&&snapshot.hash===fresh.hash&&git(['rev-parse','HEAD']).trim()===head,'Source or patch changed during review.');
    const name=who?.author||git(['config','--local','user.name']).trim(), email=who?.email||git(['config','--local','user.email']).trim();
    test(/^[\w-]+$/.test(name)&&/^(?:\d+\+)?[a-z0-9-]+@users\.noreply\.github\.com$/i.test(email)&&email.split('@')[0].split('+').at(-1).toLowerCase()===name.toLowerCase(),'Set a GitHub no-reply Git identity for this project.');
    const branch='whirlhouse/'+j.id,ref='refs/heads/'+branch;
    const commit=git(['commit-tree',fresh.tree,'-p',base,'-m','Implement reviewed project change ('+j.id.slice(0,8)+')'],{GIT_AUTHOR_NAME:name,GIT_AUTHOR_EMAIL:email,GIT_COMMITTER_NAME:name,GIT_COMMITTER_EMAIL:email}).trim();
    git(['update-ref',ref,commit,'0'.repeat(commit.length)]);
    return {branch,commit};
  }
  function saved(receipt){
    const {commit,base,hash}=receipt;
    test([commit,base].every(x=>/^[a-f0-9]{40,64}$/.test(x))&&git(['rev-parse',commit+'^']).trim()===base,'The saved branch changed.');
    const diff=git(['diff','--no-ext-diff','--no-textconv','--no-renames',base,commit]);
    test(digest(diff)===hash&&!sensitive(diff),'The saved changes no longer match.');
    return diff;
  }
  function discard(){
    safeDir();
    fs.rmSync(cwd,{recursive:true});
    fs.unlinkSync(idx);
    fs.unlinkSync(path.join(dir,'source.json'));
  }
  return {head,base,cwd,dir,prepare,capture,publish,saved,discard};
}
// Fixed commands only. No project-defined commands are executed by the host.
// The Node permission model augments a macOS sandbox with no network or writes.
async function verify(cwd,files,tests,signal){
  const checks=['Git whitespace and path checks passed'];
  const execute=async(args,label)=>{
    try{
      const opts={cwd,signal,env:{PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8',HOME:cwd},maxBuffer:512000,timeout:30000};
      if(process.platform==='darwin'){
        const profile='(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny file-read* (subpath "/Users") (subpath "/private") (subpath "/Volumes"))(allow file-read-metadata)(allow file-read* (subpath '+JSON.stringify(cwd)+') (subpath '+JSON.stringify(path.dirname(process.execPath))+') (subpath "/private/var/db/timezone") (literal "/dev/null"))';
        await exec('/usr/bin/sandbox-exec',['-p',profile,process.execPath,...args],opts);
      }else await exec(process.execPath,args,opts);
      checks.push(label+' passed');
    }catch{test(false,label+' failed or could not start. Inspect the checkout.');}
  };
  for(const f of files.filter(x=>/\.(c|m)?js$/.test(x)&&fs.existsSync(path.join(cwd,x))))
    await execute(['--check','--',f],'Syntax · '+f);
  for(const f of files.filter(x=>/\.(?:[cm]?ts|tsx|jsx)$/.test(x)&&fs.existsSync(path.join(cwd,x)))){
    // Parse in-process with the signed compiler. No tsconfig execution,
    // dependency imports or build plugins from the untrusted checkout.
    const ts=require('../../typescript');
    const src=ts.createSourceFile(f,fs.readFileSync(path.join(cwd,f),'utf8'),ts.ScriptTarget.Latest,false);
    test(!src.parseDiagnostics.length,'Syntax failed in '+f+'. Resume to correct it.');
    checks.push('Syntax · '+f+' passed');
  }
  const run=[...new Set([...(tests||[]),...files.filter(x=>/\.test\.[mc]?js$/.test(x))])];
  for(const f of run){
    test(clean(f)&&/^[a-zA-Z0-9_./-]+\.test\.[mc]?js$/.test(f)&&fs.existsSync(path.join(cwd,f)),'The required local test is missing.');
    test(process.platform==='darwin','Managed project tests require the Mac sandbox.');
    await execute(['--permission','--allow-fs-read='+cwd,'--test','--test-isolation=none','--',f],'Node test · '+f);
  }
  return checks;
}
module.exports={tree,verify,sensitive,digest,test};
