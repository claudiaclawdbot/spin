'use strict';
// Use the existing browser session of cursor-agent. The editor, grok and
// "agent" can point at three different installations on the same Mac.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
// Only identifiers from a Grok catalog row may become arguments. Effort
// variants are separate IDs in older clients. Never substitute a display name.
const supported=/^grok-4[.-]([765])(?:-(medium|low|high|xhigh))?$/;
const tuned='[effort=medium,fast=false]';
function catalogRows(catalog){
  return catalog.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g,'').split(/\r?\n/).map(line=>line.trim())
    .map(line=>line.replace(/^(?:[•●○*✓✔➜❯>→-]|\d+[.)])\s+/u,''))
    .filter(Boolean);
}
function modelFor(catalog,parameters=false) {
  const found=[];
  for(const row of catalogRows(catalog)){
    const id=row.split(/\s+/)[0],match=supported.exec(id);
    if(!match||/\b(?:max|premium|extra|on.demand|unavailable|locked|upgrade|paid)\b/i.test(row))continue;
    if(/\bfast\b/i.test(row)&&!(parameters&&!match[2]&&/\bfast=false\b/i.test(row)))continue;
    const score=Number(match[1])*10-['medium',undefined,'low','high','xhigh'].indexOf(match[2]);
    found.push({score,id:id+(parameters&&!match[2]?tuned:'')});
  }
  return found.sort((a,b)=>b.score-a.score)[0]?.id;
}
function catalogHint(catalog){
  if(!catalog)return 'model list unavailable';
  if(/no models available/i.test(catalog))return 'the CLI returned an empty model list';
  // Return short public model identifiers, never the raw CLI response.
  const rows=catalogRows(catalog);
  const ids=[...new Set(rows.map(row=>row.match(/^(grok[-.][a-z0-9.-]{1,40})(?:\s|\[|$)/i)?.[1]).filter(Boolean))];
  if(ids.length)return 'unsupported variants · '+ids.slice(0,5).join(', ');
  return rows.some(x=>/\bgrok\b/i.test(x))?'unrecognized Grok model format':'no Grok model listed by this CLI';
}
async function inspect(read) {
  const raw=await read(['status','--format','json'],true).catch(e=>{
    if(!e.killed&&e.stdout&&JSON.parse(e.stdout).isAuthenticated===false)return e.stdout;
    throw e;
  });
  const status=JSON.parse(raw);
  const api=s=>s.apiKey||s.hasApiKey||s.authMethod&&!/^(oauth|browser)$/i.test(s.authMethod);
  if(status.isAuthenticated!==true||status.hasAccessToken!==true||status.hasRefreshToken!==true||
     status.status!=='authenticated'||api(status))
    return {ready:false,detail:'Sign in to cursor-agent with your browser'};
  const pending=detail=>({ready:false,linked:true,detail});
  const [info,catalog,help]=await Promise.all([
    read(['about','--format','json'],true).then(JSON.parse).catch(()=>null),
    read(['models'],true).catch(e=>/authentication required/i.test((e.stderr||'')+(e.stdout||''))?null:''),read(['--help'])]);
  if(catalog===null)return {ready:false,detail:'Cursor login expired · sign in again'};
  const model=modelFor(catalog,help.includes('fast=false'));
  if(!info||!/^pro$/i.test(info.subscriptionTier||'')||api(info))
    return pending('Cursor login found · Pro plan unconfirmed'+(model?'':' · no standard Grok model confirmed'));
  if([info,status].some(s=>s.onDemandUsageEnabled===true||s.additionalUsageEnabled===true||s.usageBasedPricingEnabled===true))
    return pending('Turn off additional usage in Grok Build before routing');
  if(!model)return {...pending('Cursor Pro · '+catalogHint(catalog)),pro:true};
  if(['--mode','ask','--sandbox','--print','--output-format','--model','--workspace','--trust'].some(f=>!help.includes(f)))
    return pending('Update cursor-agent for read-only text tasks');
  return {ready:true,linked:true,model,detail:'Cursor Pro · '+model+' · account login'};
}
function invocation(model,home=os.homedir()) {
  const base=model?.endsWith(tuned)?model.slice(0,-tuned.length):model;
  if(!base||!supported.test(base)||modelFor(base,base!==model)!==model)throw Error('No verified Grok model available.');
  // Cursor's user hooks and MCP servers can receive prompts outside the CLI.
  for(const f of ['hooks.json','mcp.json'])
    if(fs.existsSync(path.join(home,'.cursor',f)))throw Error('Cursor hooks or MCP settings found. Use a manual handoff.');
  // Cursor refuses headless requests in a new, untrusted directory. Only
  // trust a fresh private directory that this function creates. Never accept
  // an owner-supplied path here or grant tool approval with --force.
  const cwd=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spin-ask-'));
  const cleanup=()=>fs.rmSync(cwd,{recursive:true,force:true});
  try {
    const st=fs.lstatSync(cwd);
    if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077)||fs.realpathSync(cwd)!==cwd||fs.readdirSync(cwd).length)
      throw Error('Could not establish a private workspace for Cursor.');
    fs.mkdirSync(path.join(cwd,'.cursor'),{mode:0o700});
    fs.writeFileSync(path.join(cwd,'.cursor','cli.json'),JSON.stringify({
      permissions:{allow:[],deny:['Read(**)','Write(**)','Shell(**)','WebFetch(**)']}
    }),{mode:0o600,flag:'wx'});
    return {cwd,args:['--print','--mode','ask','--sandbox','enabled','--output-format','json',
      '--model',model,'--workspace',cwd,'--trust'],cleanup};
  } catch(e){cleanup();throw e;}
}
function answer(raw,model,runnerError) {
  let data;
  try{data=JSON.parse(raw);}catch{throw runnerError('grok',raw,0);}
  if(data?.is_error||data?.type==='error'||data?.subtype&&data.subtype!=='success')
    throw runnerError('grok',raw,1);
  if(data?.type!=='result'||data.is_error!==false||typeof data.result!=='string'||!data.result.trim()||
     data.model&&data.model!==model&&data.model!==model.split('[')[0]) throw Error('Cursor did not confirm a valid Grok reply.');
  return data.result;
}
module.exports={modelFor,inspect,invocation,answer};
