'use strict';
// Project reports are data, never instructions. The automatic read set lives
// under SPIN's own registry. Opening a repository guide is a separate action.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const DAY=86400000;
const clean=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n):'';
const when=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?new Date(s).toISOString():'';
const stale=at=>!at||Date.now()-Date.parse(at)>14*DAY||Date.parse(at)>Date.now()+300000;
const jobTime=j=>when(j.completed_at||j.failed_at||j.blocked_at||j.started_at||j.created_at);
const historical=j=>!!jobTime(j)&&stale(jobTime(j));

function read(root,name,bytes,tail=false,json=false) {
  const file=path.join(root,name);
  if(fs.realpathSync(path.dirname(file))!==path.dirname(file)) throw Error('Linked project directory');
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try {
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.nlink!==1||stat.size>bytes&&json) throw Error('Unusable project record');
    const b=Buffer.alloc(Math.min(bytes,stat.size));
    const length=fs.readSync(fd,b,0,b.length,tail?stat.size-b.length:0);
    const data=b.toString('utf8',0,length);
    if(json)return JSON.parse(data);
    if(data.includes('\0'))throw Error('Binary document');
    return {at:stat.mtime.toISOString(),text:data.trim(),partial:stat.size>bytes};
  } finally {fs.closeSync(fd);}
}

function report(org,id) {
  try {
    const s=read(org,'projects/'+id+'/STATE.json',512*1024,false,true);
    if(!s||Array.isArray(s)||typeof s!=='object'||s.project&&s.project!==id)return;
    const at=when(s.updated_at);
    const blockers=(Array.isArray(s.blockers)?s.blockers:[s.blockers]).map(b=>
      clean(typeof b==='object'?b?.summary||b?.reason||b?.description:b,150)).filter(Boolean).slice(0,2);
    return {at,stale:stale(at),status:clean(s.status,90),goal:clean(s.primary_goal,180),
      next:clean(s.next_action,240),blockers};
  } catch { return undefined; }
}

function documentFor(org,p,key) {
  const files={handoff:['WORKSPACE_HANDOFF.md',1600],receipts:['RECEIPTS.md',1900],
    guide:['SPIN.md',2000],readme:['README.md',2000]};
  if(!p||!Object.hasOwn(files,key))throw Error('Choose a connected project document.');
  const [name,bytes]=files[key],floor=key==='handoff'||key==='receipts';
  if(floor&&!p.source)throw Error('This project has no registered floor.');
  try {
    const doc=read(floor?org:p.dir,floor?'projects/'+p.source+'/'+name:name,bytes,floor);
    if(!doc.text)throw Error('Empty');
    return {name,...doc,stale:stale(doc.at)};
  } catch {throw Error('Cannot read '+name+'. Check the project, file and folder access.');}
}

function recentResult(cards,missions,project) {
  let last;
  for(const c of cards) {
    if(c.project!==project||c.status!=='done'||c.pin||last&&last.at>=c.updated)continue;
    const m=missions.get(c.mission);
    if(c.change){
      if(c.delivery)last={id:c.id,at:c.updated,text:clean(c.delivery.file+' · '+c.delivery.branch+' · '+c.delivery.commit.slice(0,10),220),kind:'Local branch'};
      continue;
    }
    const text=c.result||(m?.status==='accepted'&&m.draft);
    if(text)last={id:c.id,at:c.updated,text:clean(text,220),kind:c.result?'Saved result':'Reviewed draft'};
  }
  return last;
}

function summary(r) {
  const f=r.report, saved=r.last;
  const parts=[];
  if(saved)parts.push(saved.kind+' · '+saved.at.slice(0,10)+' · '+saved.text);
  if(f) {
    parts.push('STATE.json · '+(f.at?f.at.slice(0,10):'undated')+(f.stale?' · Historical, verify before use':''));
    if(f.status)parts.push('Status · '+f.status);
    if(f.goal)parts.push('Reported goal · '+f.goal);
    if(f.blockers.length)parts.push('Reported blockers · '+f.blockers.join(' / '));
    if(f.next)parts.push('Reported next step · '+f.next);
  }
  if(r.ticket?.note)parts.unshift('Floor report · '+(r.ticket.at.slice(0,10)||'undated')+(r.ticket.stale?' · Historical':'')+' · '+r.ticket.note);
  if(r.history)parts.push(r.history+' older floor alerts. These may no longer apply.');
  return parts.join('\n');
}

function recommend(r) {
  if(r.counts.blocked||r.report&&!r.report.stale&&r.report.blockers.length||r.floorAlerts)
    return {reason:'Investigate a blocker',task:'Identify the blocker, cite the evidence, and propose the smallest safe next step. State what needs owner input.',source:'receipts'};
  if((r.report?.stale||r.ticket?.note&&r.ticket.stale)&&!(r.ticket?.note&&!r.ticket.stale))
    return {reason:'Check what still applies',task:'The project report is historical. Compare it with any newer evidence in this brief. If nothing is current, write one specific question for the project lead and name the evidence needed. Do not assume an old blocker is still active.',source:'handoff'};
  if(r.counts.review||r.last)
    return {reason:'Review progress',task:'Check progress against the project goal. Identify the most important gap and propose one verifiable follow-up.',source:'receipts'};
  return {reason:'Plan the next step',task:'Use the project goal and available evidence to propose one concrete next step and its acceptance criteria.',source:'handoff'};
}

// A fixed, named request is the only job Daily can put on an OMP floor.
// The project controller keeps its own permissions, model and receipts.
const request='Read-only project status check. Inspect current local evidence for this project only. Do not edit project files, change settings, deploy, purchase, or contact anyone. Follow the normal SPIN reporting protocol. In the receipt, before the terminal outcome, write one line "SPIN-Report JOB_ID: status | evidence | blocker or none | next step" with the actual assigned job ID, under 450 characters. Omit private data and secrets. If blocked, report it honestly.';
function lastTicket(org,id,jobs) {
  const j=jobs.findLast(j=>/^daily-report-[a-f0-9-]{36}$/.test(j.id)&&j.type==='read-only-worker'&&j.description===request);
  if(!j)return;
  const ticket={id:j.id,status:clean(j.status,24),at:jobTime(j),stale:stale(jobTime(j))};
  if(j.status==='completed'&&j.terminal_outcome==='org/jobs/'+j.id+'.outcome.json') {
    try {
      const proof=read(org,'jobs/'+j.id+'.outcome.json',32768,false,true);
      if(proof.version===1&&proof.job_id===j.id&&proof.outcome==='completed'&&typeof proof.detail==='string'&&proof.detail.trim()) {
        const text=read(org,'projects/'+id+'/RECEIPTS.md',24576,true).text;
        const prefix='SPIN-Report '+j.id+': ';
        const lines=text.split(/\r?\n/).filter(l=>l.startsWith(prefix));
        if(lines.length===1&&text.split(/\r?\n/).includes('Queue-Outcome: '+j.id+' COMPLETED'))
          ticket.note=clean(lines[0].slice(prefix.length),450);
      }
    } catch { /* Completion without a matching receipt carries no evidence. */ }
  }
  return ticket;
}
module.exports={hash,clean,historical,report,documentFor,recentResult,summary,recommend,request,lastTicket};
