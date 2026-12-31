'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const floors=require('../scripts/lib/preview-floors');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'floor-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root=path.join(dir,"a folder ' $(do-not-run)");
  fs.mkdirSync(root);
  return {root,name:'Demo; $(do-not-run)',id:'demo'};
}
function bridge(){
  const events=[],items=[];
  return {
    events,items,
    connect(){events.push('connect');},
    list(){return items;},
    create(args){
      const value=flag=>args[args.indexOf(flag)+1];
      items.push({description:value('--description'),current_directory:value('--cwd'),
        id:'5d4403c1-83b9-4c49-97bf-25187b16f851',layout:JSON.parse(value('--layout'))});
      events.push('create');
    },
    focus(){events.push('focus');},
    activate(){events.push('activate');}
  };
}
test('one split workspace per project root and engine, no shell input on reuse',async t=>{
  const options=fixture(t),cli=bridge(),checked=[];
  const open=engine=>floors.resolve(floors.validProject({...options,engine}),cli,key=>checked.push(key));
  await open();
  await open();
  await open('codex');
  assert.deepEqual(checked,['terminal','codex']);
  assert.deepEqual(cli.events,['connect','create','activate','connect','focus','activate','connect','create','activate']);
  assert.equal(cli.items.length,2);
  assert.match(cli.items[0].description,/^Whirlhouse/);
  const [left,right]=cli.items[0].layout.children.map(child=>child.pane.surfaces[0]);
  assert.deepEqual(left,{type:'terminal'});
  assert.match(right.command,/preview-floors\.js' 'summary' '[0-9a-f]{64}'$/);
  assert.match(cli.items[1].layout.children[0].pane.surfaces[0].command,/preview-floors\.js' 'codex'/);
  for(const row of cli.items)assert.doesNotMatch(JSON.stringify(row.layout),/do-not-run|Demo/);
  cli.items[1].current_directory=path.dirname(options.root);
  await open('codex');
  assert.equal(cli.items.length,3);
});
test('an asynchronous shell directory report does not duplicate the split workspace',async t=>{
  const options=fixture(t),cli=bridge();
  let shown=0;
  cli.list=()=>++shown<3?[]:cli.items;
  await floors.resolve(floors.validProject(options),cli,()=>{});
  assert.deepEqual(cli.events,['connect','create','activate']);
  assert.equal(shown,3);
});
test('OMP trust applies only to the chosen project session and never to a subsequent restricted workspace',async t=>{
  const options=fixture(t),cli=bridge();
  const open=trusted=>floors.resolve(floors.validProject({...options,engine:'omp',trusted}),cli,()=>{});
  await open(true);
  await open('true');
  await open(false);
  assert.equal(cli.items.length,2);
  const [trusted,restricted]=cli.items;
  assert.match(trusted.layout.children[0].pane.surfaces[0].command,/'trusted'$/);
  assert.doesNotMatch(trusted.layout.children[1].pane.surfaces[0].command,/'trusted'/);
  assert.doesNotMatch(restricted.layout.children[0].pane.surfaces[0].command,/'trusted'/);
  assert.notEqual(trusted.description,restricted.description);
});
test('reject invalid engine, linked directories and failed subscription checks',async t=>{
  const item=fixture(t),cli=bridge(),link=item.root+'-link';
  fs.symlinkSync(item.root,link);
  for(const bad of [{id:'../out'},{root:link},{root:'relative'},{root:os.homedir()},
    {engine:'__proto__'},{engine:'terminal; bad'},{engine:'grok'}]){
    assert.throws(()=>floors.validProject({...item,...bad}));
  }
  const project=floors.validProject({...item,engine:'omp'});
  await assert.rejects(floors.resolve(project,cli,()=>{throw Error('Not connected');}),/Not connected/);
  assert.deepEqual(cli.events,['connect']);
  cli.items.push({description:project.description,current_directory:project.root,id:'--other'});
  await assert.rejects(floors.resolve(project,cli,assert.fail),/Invalid terminal reference/);
  assert.deepEqual(cli.events,['connect','connect']);
});
