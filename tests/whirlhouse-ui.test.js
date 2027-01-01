'use strict';
// Rendering and bridge contract tests only. No provider, process or network.
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const code=fs.readFileSync(require.resolve('../app/daily/whirlhouse.js'),'utf8');
function fixture(){
  const window={};
  vm.runInNewContext(code,{window,document:{activeElement:null}});
  const projects=[{id:'first',name:'Project <A>'},{id:'second',name:'Project B'}];
  const builder={auto:false,projects:[
    {project:'first',mode:'manage',eligible:true,rank:1,goal:'Only this assignment'},
    {project:'second',mode:'assist',eligible:false,rank:2,goal:'Private plan'}
  ],jobs:[{id:'one',goal:'<img onerror=unsafe>',project:'second',status:'blocked',error:'<err>'},
    {id:'two',goal:'Second',project:'first',status:'running',provider:'codex'}]};
  const board={projects,builder,paused:true};
  const calls=[],panels=[],nodes={modal:{open:false}};
  const ui=window.whirlhouse({
    $:id=>nodes[id],project:id=>projects.find(p=>p.id===id),getBoard:()=>board,
    button:(op,body)=>'['+op+']'+body,icon:k=>k,names:{codex:'Codex'},
    esc:v=>String(v??'').replaceAll('<','&lt;').replaceAll('>','&gt;'),
    call:async(op,payload)=>{calls.push([op,payload]);return board;},
    modal:(label,body)=>panels.push(body),draw:()=>{},navigate:()=>{},toast:()=>{}
  });
  return {ui,calls,panels,builder,nodes};
}
test('CEO review sends no command until confirmation, and refreshes changed work first',async()=>{
  const {ui,calls,panels,builder}=fixture();
  assert.match(ui.ceo(''),/Manual dispatch/);
  await ui.action('wh-wave');
  assert.match(panels.at(-1),/Only this assignment/);
  assert.doesNotMatch(panels.at(-1),/Private plan/);
  builder.projects[0].goal='Updated assignment';
  await ui.action('wh-dispatch','once');
  assert.match(panels.at(-1),/Updated assignment/);
  assert.equal(calls.length,0);
  await ui.action('wh-dispatch','once');
  await ui.action('wh-auto');
  await ui.action('wh-dispatch','auto');
  await ui.action('wh-auto-off');
  assert.equal(JSON.stringify(calls),JSON.stringify([['ceoRun',{}],['ceoAuto',{enabled:true}],['ceoAuto',{enabled:false}]]));
});
test('builds appear in the appropriate inbox and live updates only change the inspected job',async()=>{
  const {ui,calls,panels,builder,nodes}=fixture();
  assert.equal(ui.count('waiting'),1);
  assert.equal(ui.count('review'),1);
  assert.match(ui.related('review',''),/&lt;img/);
  assert.doesNotMatch(ui.related('first',''),/<img|Private plan/);
  await ui.action('wh-job','one');
  assert.match(panels.at(-1),/wh-resume/);
  assert.doesNotMatch(panels.at(-1),/<img|<err>/);
  nodes.modal.open=true;
  nodes['wh-job']={dataset:{job:'one'},contains:()=>false};
  builder.jobs[0].status='running';
  ui.refresh();
  assert.match(nodes['wh-job'].innerHTML,/wh-stop-build/);
  assert.doesNotMatch(nodes['wh-job'].innerHTML,/Second/);
  assert.equal(calls.length,0);
});
test('site check requires Operate and a separate confirmation',async()=>{
  const {ui,calls,panels,builder}=fixture();
  await assert.rejects(ui.action('wh-site','first'),/Operate/);
  Object.assign(builder.projects[0],{mode:'operate',site:'https://example.org/'});
  await ui.action('wh-site','first');
  assert.match(panels.at(-1),/https:\/\/example.org\//);
  assert.equal(calls.length,0);
  await ui.action('wh-inspect','first');
  assert.equal(JSON.stringify(calls),JSON.stringify([['inspectSite',{project:'first'}]]));
});

test('commercial cards distinguish no count from zero and omit unverified launches',()=>{
  const {ui,builder}=fixture();
  const {business}=require('../scripts/lib/whirlhouse-business');
  const plan={head:'a'.repeat(40),releasedJob:'one'};
  const lifecycle={candidate:plan.head,reviewed:true,ci:plan.head,approval:plan.head,rollback:true,held:false,
    live:{commit:plan.head,healthy:true,fullTraffic:true,outputMatches:true,deployed:'2026-01-01T01:00:00Z'}};
  const row={head:plan.head,lifecycle,shipped:'one',metric:{value:0,label:'Active',detail:'<private>'}};
  const render=(changes={},jobs=[],stale=false)=>business({...row,...changes},{at:'2026-01-01T02:00:00Z',stale},plan,jobs);
  const jobs=[{id:'one',status:'ready',commit:'b'.repeat(40),reviewer:'claude'}];
  assert.equal(render().release.stage,'Review');
  assert.equal(render({},jobs,true).metric.value,null);
  assert.equal(render({shipped:'mismatch'},jobs).release.stage,'Check');
  const value=render({},jobs);
  assert.equal(value.release.stage,'Measure');
  builder.projects[0].business=value;
  builder.projects[1].business=render({metric:{value:null,label:'Usage'}});
  const content=ui.ceo('');
  assert.match(content,/1 live after review · 1 of 2 metrics connected/);
  assert.match(content,/Active<\/b> · 0/);
  assert.match(content,/Usage<\/b> · Unknown/);
  assert.doesNotMatch(content,/<private>/);
});
