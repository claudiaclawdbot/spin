'use strict';
// Watch directories so atomic renames work. The normal heartbeat is the fallback.
const fs = require('node:fs');
const path = require('node:path');
const [org, seconds] = process.argv.slice(2);
const until = Number(seconds)*1000;
if (!Number.isFinite(until) || until<=0) throw Error('invalid heartbeat');
const timer=setTimeout(()=>process.exit(0),until);
let triggered=false;
function wake() {
  if (triggered) return;
  triggered=true;
  clearTimeout(timer);
  setTimeout(()=>process.exit(0),300);
}
function watch(dir,names) {
  for (const name of names) {
    fs.watchFile(path.join(dir,name),{interval:2000},(curr,prev)=>{
      if (curr.mtimeMs!==prev.mtimeMs || curr.ino!==prev.ino) wake();
    });
  }
}
watch(org,['GOALS.json','AGENT_QUEUE.json','HUMAN_QUEUE.md']);
watch(path.join(org,'ceo'),['INBOX.md','APPROVALS.md']);
watch(path.join(org,'ceo/runs'),['STOP']);
try {
  const q=JSON.parse(fs.readFileSync(path.join(org,'AGENT_QUEUE.json'),'utf8'));
  if (q.jobs.some(j=>j.status==='running'||j.status==='queued')) {
    // Reap exited workers even if the worker failed to write its report.
    setTimeout(wake,30000);
  }
} catch { /* dispatcher reports corrupt queue on next tick */ }
