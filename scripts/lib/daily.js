'use strict';
// scripts/org daily owns a separate, single-writer profile. The installed
// runtime is a read-only source of registered folders and scoped briefings.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {randomUUID,createHash} = require('node:crypto');
const runtime = require('./spin-runtime');
const missions = require('./mission');
const workers = require('./daily-workers');
const {brief} = require('./brief');
const {jobNeedsAttention} = require('./job-attention');
const now = () => new Date().toISOString();
const day = () => new Date().toLocaleDateString('sv-SE');
const check = (ok,msg) => { if (!ok) throw Error(msg); };
const value = (s,max) => {
  check(typeof s==='string' && s.trim() && !s.includes('\0') && s.length<=max, 'Enter 1 to '+max+' characters.');
  return s.trim();
};
function atomic(file,data) {
  const temp=file+'.'+randomUUID();
  const fd=fs.openSync(temp,'wx',0o600);
  try { fs.writeFileSync(fd,JSON.stringify(data,null,2)+'\n'); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  fs.renameSync(temp,file);
}
function load(file, fallback) {
  let fd;
  try {
    fd=fs.openSync(file,fs.constants.O_NOFOLLOW|fs.constants.O_RDONLY|fs.constants.O_NONBLOCK);
    const stat=fs.fstatSync(fd);
    check(stat.isFile() && stat.size<64*1024*1024, 'Invalid or oversized state file');
    return JSON.parse(fs.readFileSync(fd,'utf8'));
  } catch (e) {
    if (e.code==='ENOENT') return fallback;
    throw e;
  } finally { if (fd!==undefined) fs.closeSync(fd); }
}
function projects(org) {
  const list=[];
  try {
    const registry=load(path.join(org,'OMP_HARNESS.json'),{}).projects || {};
    const jobs=load(path.join(org,'AGENT_QUEUE.json'),{jobs:[]}).jobs;
    for (const [id,item] of Object.entries(registry)) {
      try {
        if (!/^[a-z0-9][\w.:-]{0,60}$/i.test(id) || !path.isAbsolute(item.code_path)) continue;
        const dir=fs.realpathSync(item.code_path);
        if (!fs.existsSync(path.join(dir,'.git')) || list.some(p=>p.dir===dir)) continue;
        const work=jobs.filter(j=>j.project_id===id);
        list.push({id:'spin-'+id,source:id,name:path.basename(dir),dir,
          running:work.filter(j=>['running','queued'].includes(j.status)).length,
          attention:work.filter(jobNeedsAttention).length});
      } catch { /* Stale registration */ }
    }
  } catch { /* Daily also works without a readable installation. */ }
  return list;
}
const compact = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function route(text,all) {
  const key=compact(text);
  const matches=all.filter(p=>[p.name,p.source].filter(Boolean).some(name=>{
    const word=compact(name);
    return word.length>=4 && key.includes(word);
  }));
  return matches.length===1 ? matches[0].id : '';
}
const live=c=>['queued','running'].includes(c.status);
const fresh=()=>({schema:1,cards:[],folders:[],jobs:[],missions:[],businesses:[],attempts:[],limit:8,paused:false});
const lanes={'daily-write':{allowed_job_types:['implementation-worker']},'daily-check':{allowed_job_types:['read-only-worker']}};
function session({home,org,execute=workers.execute,notify=()=>{}}) {
  fs.mkdirSync(home,{recursive:true,mode:0o700});
  const scratch=path.join(home,'empty');
  fs.mkdirSync(scratch,{mode:0o700,recursive:true});
  const file=path.join(home,'daily.json');
  let state=load(file,fresh()), runners=[], active, stopped=false;
  check(state.schema===1 && Array.isArray(state.cards),'Unsupported profile. Preserve daily.json and check your app version.');
  let registered=projects(org);
  const all=()=>[...registered,...state.folders.filter(f=>!registered.some(p=>p.dir===f.dir))];
  const find=id=>state.cards.find(c=>c.id===id);
  const used=()=>state.attempts.filter(a=>a.day===day()).length;
  const current=c=>state.missions.find(m=>m.id===c.mission);
  const job=m=>state.jobs.find(j=>j.id===m.current);
  const status=()=>({projects:all(),runners,used:used(),limit:state.limit,paused:state.paused,
    cards:state.cards.map(({packet,previousReturns,...c})=>{
      const m=current(c);
      return {...c,phase:m?.status,round:m?.round,draft:m?.draft,feedback:m?.feedback};
    })});
  function transaction(fn) {
    const previous=state;
    state=structuredClone(state);
    try {
      const result=fn();
      check(Buffer.byteLength(JSON.stringify(state,null,2))<60*1024*1024,'Profile full. Back up daily.json before continuing.');
      atomic(file,state);
      return result;
    } catch (e) { state=previous; throw e; }
  }
  function log(c,action) {
    c.updated=now();
    c.events.push({time:c.updated,action});
  }
  function block(c,message) {
    const m=current(c);
    if (m && ['qa','delivery'].includes(m.status)) {
      const j=job(m);
      j.status='blocked'; j.result=message;
      m.status='blocked'; m.reason=message;
    }
    c.status='blocked'; c.reason=message; log(c,message);
  }
  if (state.cards.some(live)) transaction(()=>{
    for (const c of state.cards.filter(live)) block(c,'Interrupted. Review before starting another run.');
  });

  function ownerBrief() {
    const cards=state.cards.filter(c=>c.status!=='done');
    const attention=cards.filter(c=>['review','blocked'].includes(c.status));
    const projectRows=all().map(p=>{
      const rows=cards.filter(c=>c.project===p.id);
      const next=rows.find(c=>!c.pin && c.star && c.status==='open') || rows.find(c=>!c.pin && c.status==='open');
      return {project:p.name,unfinished:rows.length,active:rows.filter(live).length,
        waiting:rows.filter(c=>c.status==='waiting').length, next:next?.text.slice(0,150),
        installedAlerts:p.attention||0};
    });
    const detail=c=>({project:all().find(p=>p.id===c.project)?.name || 'Inbox',
      task:c.text.slice(0,140),status:c.status,reason:c.reason?.slice(0,150)});
    return {date:day(),starts:used(),limit:state.limit,paused:state.paused,
      inbox:cards.filter(c=>!c.project).length,needReview:attention.length,
      decisions:attention.slice(0,8).map(detail),totalProjects:projectRows.length,projects:projectRows.slice(0,25)};
  }
  function packet(c) {
    const p=all().find(x=>x.id===c.project);
    const memory=c.project ? state.cards.filter(x=>x.id!==c.id && x.project===c.project && x.pin && x.status!=='done')
      .sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,4).map(x=>(x.result||(current(x)?.status==='accepted' && current(x).draft)||x.text).slice(0,800)) : [];
    return {project:p?.name || 'Inbox', objective:c.text, acceptance:c.success, source:c.source,
      notes:memory, reference:c.reference || undefined, lastReturn:c.result?.slice(0,2500)};
  }
  function command(r) {
    if (r.op==='owner') return ownerBrief();
    if (r.op==='state') return status();
    if (r.op==='suggest') return route(value(r.text,24000),all());
    if (r.op==='refresh') { registered=projects(org); return status(); }
    if (r.op==='history') {
      check(find(r.id),'Unknown item');
      return {previousReturns:find(r.id).previousReturns||[],
        missions:state.missions.filter(m=>m.card===r.id).map(m=>missions.report(state,m.id))};
    }
    if (r.op==='brief') {
      const c=find(r.id);
      check(c,'Unknown item');
      return {packet:packet(c),path:all().find(p=>p.id===c.project)?.dir};
    }
    if (r.op==='context' || r.op==='floor') {
      const id=r.op==='floor'?r.project:find(r.id)?.project;
      const p=all().find(p=>p.id===id);
      check(p?.source,'Select a registered SPIN project first.');
      return JSON.parse(brief(org,p.source));
    }
    const id=transaction(()=>{
      if (r.op==='folder') {
        const dir=fs.realpathSync(value(r.dir,4096));
        check(fs.statSync(dir).isDirectory(),'Select an existing folder.');
        const known=all().find(p=>p.dir===dir);
        if (known) return known.id;
        const p={id:randomUUID(),dir,name:path.basename(dir)};
        state.folders.push(p); return p.id;
      }
      if (r.op==='limit') {
        check(Number.isInteger(r.limit) && r.limit>=0 && r.limit<=40,'Choose 0 to 40 starts per day.');
        state.limit=r.limit; return;
      }
      if (r.op==='pause') { state.paused=!!r.pause; return; }
      if (r.op==='capture') {
        const text=value(r.text,24000);
        const project=r.project==='auto'?route(text,all()):r.project||'';
        check(!project || all().some(p=>p.id===project),'Unknown project');
        const existing=state.cards.find(c=>c.text===text && c.project===project && c.status!=='done');
        if (existing) return existing.id;
        const c={id:randomUUID(),text,project,source:value(r.source||'Idea',80),status:'open',events:[],
          success:'Address the request with concrete next steps. Identify assumptions and anything still unverified.'};
        log(c,'Captured from '+c.source);
        state.cards.unshift(c); return c.id;
      }
      const c=find(r.id);
      check(c,'Item no longer exists.');
      if (r.op==='stop') {
        check(live(c),'Already stopped');
        block(c,'Stopped by owner'); return c.id;
      }
      check(!live(c),'Stop the run before editing.');
      switch (r.op) {
        case 'update':
          if (r.project!==undefined && r.project!==c.project) {
            check(!r.project || all().some(p=>p.id===r.project),'Unknown project');
            check(!c.mission && !c.result && !c.reference,'Capture a separate handoff to move reviewed material.');
            c.project=r.project; c.pin=false;
          }
          if (c.mission && (r.text!==undefined && r.text!==c.text || r.success!==undefined && r.success!==c.success))
            throw Error('Capture a new objective to keep past review evidence intact.');
          if (r.success!==undefined) c.success=value(r.success,200);
          if (r.text!==undefined) c.text=value(r.text,24000);
          if (r.pin!==undefined) { check(c.project,'Choose a project to pin this memory.'); c.pin=!!r.pin; }
          if (r.star!==undefined) c.star=!!r.star;
          if (r.reference!==undefined) c.reference=r.reference?value(r.reference,6500):'';
          log(c,'Updated'); break;
        case 'return':
          if (c.result) (c.previousReturns ||= []).push({text:c.result,received:c.updated});
          c.result=value(r.text,24000); c.status='review'; c.reason=''; log(c,'Received handoff'); break;
        case 'handoff':
          c.status='waiting'; c.reason=''; log(c,'Handed off to '+value(r.to,60)); break;
        case 'close':
          c.status=r.done?'done':'open'; c.reason=''; log(c,r.done?'Completed':'Reopened'); break;
        case 'run': {
          check(c.status!=='done','Reopen this item first.');
          check(used()<state.limit,'Daily start limit reached.');
          for (const k of [r.writer,r.reviewer]) check(runners.some(a=>a.key===k && a.ready),'Check agent availability.');
          const next=packet(c);
          check(JSON.stringify(next)===r.preview,'Context changed. Review the updated brief first.');
          c.packet=next;
          c.writer=r.writer; c.reviewer=r.reviewer; c.reason=''; c.status='queued';
          c.mission=randomUUID();
          if (!state.businesses.some(b=>b.id===c.id)) missions.business(state,lanes,[c.id,'Internal draft and review'],{delivery:'daily-write',qa:'daily-check'});
          missions.start(state,lanes,[c.mission,c.text.slice(0,240)],{business:c.id,success:c.success},now());
          current(c).card=c.id;
          current(c).briefHash=createHash('sha256').update(r.preview).digest('hex');
          log(c,'Queued '+r.writer+' and '+r.reviewer); break;
        }
        default: throw Error('Unknown command');
      }
      return c.id;
    });
    if (r.op==='stop' && active?.id===id) active.controller.abort();
    setImmediate(pump);
    return {...status(),selected:id};
  }

  async function pump() {
    if (stopped || active || state.paused) return;
    // Keep a mission together. Queue order is set by the owner, not capture time.
    const first=state.missions.find(m=>['delivery','qa'].includes(m.status));
    if (!first) return;
    const id=first.card;
    const controller=new AbortController();
    active={id,controller};
    try {
      const request=transaction(()=>{
        const c=find(id), m=current(c), j=job(m);
        if (used()>=state.limit) { block(c,'Daily limit reached before '+j.role+'.'); return; }
        j.runner=j.role==='delivery'?c.writer:c.reviewer;
        j.status='running'; j.started_at=now(); c.status='running';
        state.attempts.push({day:day(),job:j.id,runner:j.runner});
        log(c,j.role+' · '+j.runner+' · round '+m.round);
        return {provider:j.runner,input:workers.prompt(c,m,j.role),job:j.id};
      });
      notify(status());
      if (!request) return;
      const output=await execute(request.provider,request.input,scratch,controller.signal);
      if (controller.signal.aborted || stopped) return;
      transaction(()=>{
        const c=find(id), m=current(c), j=job(m);
        check(c.status==='running' && j.id===request.job,'Stale assignment');
        const [verdict,text]=workers.answer(j.role,output);
        missions.submit(state,{OMP_JOB_ID:j.id,OMP_PROJECT_ID:j.project_id},verdict,text);
        j.completed_at=now();
        j.terminal_outcome='org/jobs/'+j.id+'.outcome.json';
        const receipt=path.join(home,j.terminal_outcome);
        fs.mkdirSync(path.dirname(receipt),{recursive:true,mode:0o700});
        atomic(receipt,{id:j.id,runner:j.runner,completed_at:j.completed_at,verdict,
          draft_hash:j.submission.hash,output_hash:createHash('sha256').update(text).digest('hex')});
        j.status='completed';
        missions.advance(state,lanes,now());
        log(c,j.runner+' · '+verdict);
        if (m.status==='accepted') { c.status='review'; c.reason=''; }
        else if (m.status==='blocked') block(c,m.reason);
        else c.status='queued';
      });
    } catch (e) {
      if (!stopped && !controller.signal.aborted) {
        try { transaction(()=>block(find(id),e.message)); }
        catch { stopped=true; notify({error:'Cannot save state. Check disk space and restart.'}); }
      }
    } finally {
      active=null;
      if (!stopped) { notify(status()); setImmediate(pump); }
    }
  }
  return {
    command, status, close(){ stopped=true; active?.controller.abort(); },
    async probe(probe=workers.probe) { runners=await probe(scratch); return status(); }
  };
}

function start() {
  const support=path.join(os.homedir(),'Library','Application Support');
  const home=process.env.SPIN_DAILY_HOME || path.join(support,'SPIN Daily');
  const org=path.join(support,'SPIN','runtime','org');
  process.umask(0o077);
  const lock=runtime.acquireProcessLock(path.join(home,'.daily.lock'),{timeoutMs:500});
  process.on('exit',()=>runtime.releaseProcessLock(lock));
  const send=msg=>process.stdout.write(JSON.stringify(msg)+'\n');
  const app=session({home,org,notify:state=>send({state})});
  const input=require('node:readline').createInterface({input:process.stdin});
  const stop=()=>{app.close();input.close();};
  process.on('SIGTERM',stop);
  input.on('close',()=>app.close());
  input.on('line',async line=>{
    let seq;
    try {
      check(line.length<200000,'Request too large');
      const r=JSON.parse(line);
      seq=r.seq;
      const result=r.op==='probe'?await app.probe():app.command(r);
      send({seq,result});
    } catch (e) { send({seq,error:e.message}); }
  });
}
module.exports={session,start,route,projects};
