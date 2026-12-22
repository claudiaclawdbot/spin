'use strict';
// Use the existing browser session of cursor-agent. The editor, grok and
// "agent" can point at three different installations on the same Mac.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const families=['4.7','4.6','4.5'];
function modelFor(catalog) {
  const found=new Map();
  for(const row of catalog.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g,'').split(/\r?\n/)){
    // Catalog IDs only. Don't infer access from a display name or use Auto.
    const match=/^\s*(grok-4[.-]([765]))(?:\s|$)/i.exec(row);
    if(match&&!/\b(?:max|fast|premium|extra|on.demand|unavailable|locked|upgrade)\b/i.test(row))
      found.set('4.'+match[2],match[1]);
  }
  return found.get(families.find(v=>found.has(v)));
}
async function inspect(read) {
  const status=JSON.parse(await read(['status','--format','json'],true));
  if(status.isAuthenticated!==true||status.hasAccessToken!==true||status.hasRefreshToken!==true ||
     status.status!=='authenticated'||status.apiKey||status.hasApiKey||
     status.authMethod&&!/^(oauth|browser)$/i.test(status.authMethod))
    return {ready:false,detail:'Sign in to cursor-agent with your browser'};
  const pending=detail=>({ready:false,linked:true,detail});
  const [info,catalog,help]=await Promise.all([
    read(['about','--format','json'],true).then(JSON.parse).catch(()=>null),
    read(['models'],true).catch(()=>''),read(['--help'])]);
  const model=modelFor(catalog);
  if(!info||!/^pro$/i.test(info.subscriptionTier||'')||info.hasApiKey||info.apiKey)
    return pending('Cursor login found · Pro plan unconfirmed'+(model?'':' · no standard Grok model confirmed'));
  if([info,status].some(s=>s.onDemandUsageEnabled===true||s.additionalUsageEnabled===true||s.usageBasedPricingEnabled===true))
    return pending('Turn off additional usage in Grok Build before routing');
  if(!model)return pending('Cursor Pro · no standard Grok model in the CLI catalog');
  if(['--mode','ask','--sandbox','--print','--output-format','--model','--workspace'].some(f=>!help.includes(f)))
    return pending('Update cursor-agent for read-only text tasks');
  return {ready:true,linked:true,model,detail:'Cursor Pro · '+model+' · account login'};
}
function invocation(model,home=os.homedir()) {
  if(!model||modelFor(model)!==model)throw Error('No verified Grok model available.');
  // Cursor's user hooks and MCP servers can receive prompts outside the CLI.
  for(const f of ['hooks.json','mcp.json'])
    if(fs.existsSync(path.join(home,'.cursor',f)))throw Error('Cursor hooks or MCP settings found. Use a manual handoff.');
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'spin-ask-'));
  const cleanup=()=>fs.rmSync(cwd,{recursive:true,force:true});
  try {
    fs.mkdirSync(path.join(cwd,'.cursor'),{mode:0o700});
    fs.writeFileSync(path.join(cwd,'.cursor','cli.json'),JSON.stringify({
      permissions:{allow:[],deny:['Read(**)','Write(**)','Shell(**)','WebFetch(**)']}
    }),{mode:0o600,flag:'wx'});
    return {cwd,args:['--print','--mode','ask','--sandbox','enabled','--output-format','json',
      '--model',model,'--workspace',cwd],cleanup};
  } catch(e){cleanup();throw e;}
}
function answer(raw,model,runnerError) {
  let data;
  try{data=JSON.parse(raw);}catch{throw runnerError('grok',raw,0);}
  if(data?.is_error||data?.type==='error'||data?.subtype&&data.subtype!=='success')
    throw runnerError('grok',raw,1);
  if(data?.type!=='result'||data.is_error!==false||typeof data.result!=='string'||!data.result.trim()||
     data.model&&data.model!==model) throw Error('Cursor did not confirm a valid Grok reply.');
  return data.result;
}
module.exports={modelFor,inspect,invocation,answer};
