'use strict';
// One project capability exposed through OMP's exact extension allowlist or
// Claude's stdio MCP transport. No shell, URLs, external plugins or Git writes.
const fs=require('node:fs');
const path=require('node:path');
const readline=require('node:readline');
const name='project';
const description='Manage source files inside this project. Use list (path defaults to "."), read (path, optional start line), search (directory path and literal before), replace (path and unique exact before, after), or create (path, after). All paths are relative. Omit unused fields.';
const restricted=/^(?:\.|node_modules$|vendor$|dist$|build$|coverage$|(?:credentials?|secrets?|private|tokens?|auth|id_rsa|keychain|customers?|database)(?:[._-]|$))|\.(?:pem|p12|key|pfx|p8|env|sqlite\d?|db|log|csv|tsv)$/i;
const secret=/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[a-z0-9_-]{20,}|gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|AKIA[A-Z0-9]{16})|(?:secret|token|password|api[_-]?key)["']?\s*[:=]\s*["'][^"']{8,}/i;
const limit=1024*1024;
function ensure(ok){if(!ok)throw Error('Choose a non-sensitive source file inside this project.');}
function project(root,{action,path:file,before,after,start}){
  ensure(path.isAbsolute(root)&&root!=='/'&&fs.realpathSync(root)===root);
  const folder=action==='list'||action==='search';
  if(typeof file==='string'){
    if(file.startsWith('./'))file=file.slice(2)||'.';
    if(folder&&file.length>1&&file.endsWith('/'))file=file.slice(0,-1);
  }
  const parts=folder&&(!file||file==='.')?[]:typeof file==='string'?file.split('/'):[null];
  const allowed=f=>!!f&&!restricted.test(f)&&!/[\x00-\x1f\x7f\\:]/.test(f);
  ensure(parts.every(allowed));
  let target=root;
  for(const [i,part] of parts.entries()){
    target=path.join(target,part);
    const st=fs.lstatSync(target,{throwIfNoEntry:false});
    if(!st&&action==='create'){
      if(i<parts.length-1)fs.mkdirSync(target);
      continue;
    }
    ensure(st&&!st.isSymbolicLink()&&fs.realpathSync(target)===target);
    if(i<parts.length-1||folder)ensure(st.isDirectory());
    else ensure(st.isFile()&&st.nlink===1&&st.size<=limit);
  }
  function read(f){
    const st=fs.lstatSync(f);
    ensure(st.isFile()&&st.nlink===1&&st.size<=limit);
    const text=fs.readFileSync(f,'utf8');
    ensure(!/[\0\ufffd]/.test(text)&&!secret.test(text));
    return text;
  }
  if(folder){
    const matches=[],pending=[target];
    let scanned=0;
    if(action==='search')ensure(typeof before==='string'&&before.length>0&&before.length<1000);
    while(pending.length&&matches.length<300&&scanned<4000){
      const dir=pending.shift();
      for(const item of fs.readdirSync(dir,{withFileTypes:true})){
        if(++scanned>=4000||matches.length>=300)break;
        if(!allowed(item.name)||item.isSymbolicLink())continue;
        const f=path.join(dir,item.name),rel=path.relative(root,f);
        if(action==='list')matches.push(rel+(item.isDirectory()?'/':''));
        else if(item.isDirectory())pending.push(f);
        else if(item.isFile()){
          try{const text=read(f),index=text.indexOf(before);
            if(index!==-1)matches.push(rel+':'+text.slice(0,index).split('\n').length);
          }catch{ /* binary, sensitive or unavailable */ }
        }
      }
    }
    return matches.join('\n').slice(0,24000)||'No matches.';
  }
  if(action==='read'){
    const index=Number.isSafeInteger(start)&&start>0?start-1:0;
    const lines=read(target).split('\n');
    return lines.slice(index,index+500).join('\n').slice(0,32000);
  }
  ensure(typeof after==='string'&&!secret.test(after)&&!after.includes('\0')&&after.length<=limit);
  if(action==='create')fs.writeFileSync(target,after,{flag:'wx',mode:0o644});
  else{
    ensure(action==='replace'&&typeof before==='string'&&!!before);
    const text=read(target),position=text.indexOf(before);
    if(position<0||position!==text.lastIndexOf(before))throw Error('The exact text must match once. Read the current file and retry.');
    const updated=text.slice(0,position)+after+text.slice(position+before.length);
    ensure(updated.length<=limit&&!secret.test(updated));
    fs.writeFileSync(target,updated,{flag:fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW|fs.constants.O_TRUNC});
  }
  return 'Saved. The coordinator will check the diff.';
}
function call(root,input){
  try{return {content:[{type:'text',text:project(root,input)}]};}
  catch(e){return {content:[{type:'text',text:e.message?.startsWith('The exact text')?e.message:'Project operation unavailable. Check the relative path, input and file type.'}],isError:true};}
}
function extension(pi){
  const type=pi.arktype;
  const root=process.env.WHIRLHOUSE_WORKTREE;
  pi.on('tool_call',async event=>event.toolName===name?undefined:{block:true,reason:'Use the project tool.'});
  pi.registerTool({name,label:'Worktree',description,
    parameters:type({action:'string','path?':'string','before?':'string','after?':'string','start?':'number'}),
    async execute(_id,input){return {...call(root,input),details:{}};}
  });
}
const inputSchema={type:'object',properties:{action:{type:'string',enum:['list','read','search','replace','create']},
  path:{type:'string'},before:{type:'string'},after:{type:'string'},start:{type:'integer'}},required:['action'],additionalProperties:false};
function serve(root){
  const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
  input.on('line',line=>{
    let request;
    try{request=JSON.parse(line);}catch{return;}
    if(request?.id==null||request.jsonrpc!=='2.0')return;
    const response={jsonrpc:'2.0',id:request.id};
    if(request.method==='initialize')response.result={protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'whirlhouse',version:'1.0.0'}};
    else if(request.method==='ping')response.result={};
    else if(request.method==='tools/list')response.result={tools:[{name,description,inputSchema}]};
    else if(request.method==='tools/call'&&request.params?.name===name)response.result=call(root,request.params.arguments);
    else response.error={code:-32601,message:'Method unavailable'};
    process.stdout.write(JSON.stringify(response)+'\n');
  });
}
if(require.main===module&&process.argv[2]==='--stdio')serve(process.argv[3]);
module.exports=extension;
module.exports.project=project;
