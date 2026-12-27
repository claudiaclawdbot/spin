'use strict';
// An optional private, owner-managed plan. No commands, models or destinations
// come from a model response. Only the Daily profile writer can start a card.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
function read(home){
  const file=path.join(home,'portfolio.json');
  if(!fs.existsSync(file))return null;
  try{
    const st=fs.lstatSync(file);
    if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077)||st.size>65536)throw Error();
    const plan=JSON.parse(fs.readFileSync(file,'utf8'));
    if(typeof plan.enabled!=='boolean'||plan.schema!==1||!Array.isArray(plan.projects)||!plan.projects.length||plan.projects.length>25)throw Error();
    const ids=new Set();
    for(const p of plan.projects){
      if(!/^[a-z0-9-]{1,64}$/.test(p.id)||ids.has(p.id)||typeof p.name!=='string'||!p.name||
        typeof p.goal!=='string'||!p.goal||!path.isAbsolute(p.dir))throw Error();
      ids.add(p.id);
      if(p.hold){if(typeof p.hold!=='string')throw Error();continue;}
      if(p.scout&&p.insert)throw Error();
      if(![p.task,p.file,p.text,...(p.insert===undefined?[]:[p.insert])].every(x=>typeof x==='string'&&x.trim()&&x.length<=1200)||
        !/^[a-f0-9]{40,64}$/.test(p.base)||!/^\d+\+[a-zA-Z0-9-]+@users\.noreply\.github\.com$/.test(p.email)||
        !/^[a-zA-Z0-9-]+$/.test(p.author)||!p.email.endsWith('+'+p.author+'@users.noreply.github.com'))throw Error();
      p.key=hash(JSON.stringify(p));
    }
    return plan;
  }catch{return {error:'Portfolio unavailable. Check the owner, permissions and project rules.',projects:[]};}
}
function rule(plan,p){
  if(!plan||!p?.source)return null;
  const spec=plan.projects.find(x=>x.id===p.source&&x.dir===p.dir);
  return spec||{hold:'Registration or portfolio policy changed.'};
}
function eligible(plan,p){
  const spec=rule(plan,p);
  if(spec?.hold)throw Error(spec.hold);
  return spec;
}
function verify(plan,p,c,result){
  const spec=eligible(plan,p);
  if(!spec||plan.enabled!==true||spec.key!==c.portfolioKey||spec.base!==c.change.base||spec.file!==c.change.file||
    !p.floorPaused||p.running)throw Error('Portfolio scope or project activity changed. Review the plan.');
  if(result!==undefined&&spec.insert){
    const [left,right,...rest]=result.split(spec.insert);
    // Permit whitespace adjacent to the new attribute only. No formatting
    // changes elsewhere, including whitespace inside string literals.
    const source=c.change.text;
    const a=left.trimEnd(), b=right?.trimStart();
    if(right===undefined||rest.length||source.includes(spec.insert)||!source.startsWith(a)||
       !source.endsWith(b)||a.length+b.length>source.length||
       source.slice(a.length,source.length-b.length).trim()||
       (left.length-a.length)+(right.length-b.length)<source.length-a.length-b.length)
      throw Error('The reviewed edit did not pass the single insertion check.');
  }
  return spec;
}
module.exports={read,rule,eligible,verify};
