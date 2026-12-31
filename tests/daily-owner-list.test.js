const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');

test('Today keeps a single pending review visible with and without an owner brief', () => {
  const source = fs.readFileSync(require.resolve('../app/daily/daily.js'), 'utf8');
  // Stop before bridge startup. No coordinator, provider or user data.
  const ui = source.slice(0, source.indexOf('function fileActions('));
  for (const summary of ['Local evidence', '']) {
    const nodes = {search: {value: ''}};
    const document = {getElementById: id => nodes[id] ??= {}};
    const fixture = {paused: true, portfolio: {summary}, projects: [],
      cards: [{id:'r1',source:'Local',updated:'2026-01-01',text:'Pending proposal',status:'review'}]};
    vm.runInNewContext(ui + 'board=fixture;drawList();})();', {document, window:{addEventListener(){}},fixture});
    const html = nodes.navigator.innerHTML + nodes.list.innerHTML;
    assert.equal(html.split('Pending proposal').length, 2);
    assert.match(html, /data-act="select"[^>]*data-key="r1"/);
    if (summary) assert.match(html, /Queue paused/);
  }
});

test('private status strips unknown data and expires without launching agents',()=>{
  const data=require('../scripts/lib/daily-outcome');
  const root=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'daily-example-'));
  try{
    const now=Date.now();
    fs.writeFileSync(root+'/business-outcome.json',JSON.stringify({schema:1,at:new Date(now),products:[
      {id:'product',health:'ok',checks:'<bad>',reviews:2,version:'secret',other:'unknown'}]}),{mode:0o600});
    assert.deepEqual(data.productEvidence(root,now),[{id:'product',health:'ok',checks:'unknown',reviews:2,version:null}]);
    assert.deepEqual(data.productEvidence(root,now+10800001),[]);
  }finally{fs.rmSync(root,{recursive:true});}
});

test('first use presents one reversible action without a model call',()=>{
  const source=fs.readFileSync(require.resolve('../app/daily/daily.js'),'utf8');
  const ui=source.slice(0,source.indexOf('function fileActions('));
  for(const connected of [false,true]){
    const nodes={search:{value:''}};
    const document={getElementById:id=>nodes[id]??={}};
    const fixture={paused:true,projects:connected?[{id:'demo',name:'Sample'}]:[],cards:[]};
    vm.runInNewContext(ui+'board=fixture;drawList();})();',{document,window:{addEventListener(){}},fixture});
    assert.match(nodes.navigator.innerHTML,connected?/Try an example/:/Connect a folder/);
    assert.match(nodes.navigator.innerHTML,/See how it works/);
  }
});
