'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { jobNeedsAttention } = require('./job-attention');
const LIMIT = 16384;
const clip = (v,n) => typeof v === 'string' ? (v.length > n ? v.slice(0,n)+'…' : v) : '';
const valid = id => typeof id === 'string' && /^[A-Za-z0-9._:-]+$/.test(id) && !['.','..'].includes(id);

// A briefing is a view, never an authorization or an instruction source.
function brief(org, project, offset=0) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('invalid offset');
  const root = fs.realpathSync(org);
  function read(name, tail=0, fallback) {
    const file = path.join(root,name);
    let fd;
    try {
      if (fs.realpathSync(path.dirname(file)) !== path.dirname(file)) throw Error('linked directory: '+name);
      fd = fs.openSync(file,fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1) throw Error('unsafe file: '+name);
      if (!tail) return JSON.parse(fs.readFileSync(fd,'utf8'));
      const buf = Buffer.alloc(Math.min(tail,stat.size));
      const count = fs.readSync(fd,buf,0,buf.length,stat.size-buf.length);
      return (stat.size > tail ? '…' : '') + buf.toString('utf8',0,count);
    } catch (e) {
      if (e.code === 'ENOENT' && fallback !== undefined) return fallback;
      throw e;
    } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  const registered = read('OMP_HARNESS.json').projects;
  if (project !== undefined) {
    if (!valid(project) || !Object.hasOwn(registered,project)) throw Error('unknown project');
    const dir = 'projects/'+project+'/';
    const state = read(dir+'STATE.json');
    return JSON.stringify({project,status:clip(state.status,100),next:clip(state.next_action,600),
      handoff:read(dir+'WORKSPACE_HANDOFF.md',1800,''),receipts:read(dir+'RECEIPTS.md',2600,'')});
  }
  const queue = read('AGENT_QUEUE.json',0,{jobs:[]});
  const jobs = queue.jobs;
  const missions = (queue.missions||[]).filter(m=>m.status!=='accepted')
    .map(m=>require('./mission').summary(m));
  const recent = (queue.missions||[]).filter(m=>m.status==='accepted').slice(-3)
    .map(m=>require('./mission').summary(m));
  const goals = read('GOALS.json',0,{goals:[]}).goals.filter(g=>g.status==='active');
  const rows = [];
  const byProject = new Map();
  for (const job of jobs) {
    if (!byProject.has(job.project_id)) byProject.set(job.project_id,[]);
    byProject.get(job.project_id).push(job);
  }
  for (const p of read('state.json').project_orchestrators || []) {
    const id = p.project || p.id;
    if (!valid(id) || !Object.hasOwn(registered,id)) continue;
    const history = byProject.get(id) || [];
    const issue = history.findLast(jobNeedsAttention);
    if (!issue && /^(candidate|inactive|completed?|archived|paused|disabled)($|-)/i.test(p.status)) continue;
    const current = history.findLast(j=>['queued','running'].includes(j.status));
    const last = issue || current || history.at(-1);
    rows.push({project:id,status:clip(p.status,60),next:clip(p.next_action,160),
      attention:!!issue,job:last && [clip(last.id,120),last.status,clip(last.goal_id,64)],
      busy:!!current});
  }
  rows.sort((a,b)=>Number(b.attention)-Number(a.attention));
  const items = [...missions,...goals.map(g=>({goal:g.id,objective:clip(g.objective,240),
    success:clip(g.success,200),projects:g.projects,review:clip(g.reviews?.at(-1)?.evidence,180)})),...rows,...recent];
  const result = {total:items.length,offset,items:[],inbox:read('ceo/INBOX.md',2000,''),
    ownerQueue:read('HUMAN_QUEUE.md',1200,''),nextOffset:null};
  // Escape-heavy text must not consume the entire page.
  for (const key of ['inbox','ownerQueue']) {
    while (Buffer.byteLength(JSON.stringify(result[key])) > 3500) result[key]=result[key].slice(200);
  }
  for (const item of items.slice(offset)) {
    result.items.push(item);
    if (Buffer.byteLength(JSON.stringify(result)) > LIMIT-32) {
      result.items.pop();
      if (!result.items.length) throw Error('oversized briefing record');
      result.nextOffset=offset+result.items.length;
      break;
    }
  }
  return JSON.stringify(result);
}
module.exports = {brief,valid};
