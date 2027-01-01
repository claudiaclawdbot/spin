'use strict';
// Whirlhouse uses the same profile, queue and project IDs as Daily. The
// terminal is interactive. No brief, conversation or command is typed into it.
window.whirlhouse=({$,button,icon,esc,call,modal,toast,draw,checkAgents,project,getBoard,navigate,names})=>{
  // Project builds have their own lifecycle. Task queue controls never imply
  // that a running build, CEO dispatch or interactive agent has stopped.
  const builder=()=>getBoard().builder;
  const modes={
    assist:['Assist','Plan, write and review drafts. Managed builds stay off.'],
    build:['Build','Start a single build yourself. An agent edits a separate copy of the project and runs checks.'],
    manage:['Manage','Let the CEO assign new goals for this project. Enable project integrations in interactive OMP.'],
    operate:['Operate','Also prepare release handoffs and allow read-only website checks on approved sites.']
  };
  const states={queued:'Queued',running:'Running',blocked:'Blocked',stopped:'Stopped',ready:'Ready',skipped:'Skipped',rejected:'Changes needed'};
  const running=j=>['running','queued'].includes(j.status);
  const resumable=j=>['blocked','stopped'].includes(j.status);
  const trusted=m=>['manage','operate'].includes(m);
  const eligible=()=>builder().projects.filter(p=>trusted(p.mode)&&p.eligible);
  const projectPlan=id=>builder()?.projects.find(p=>p.project===id);
  const projectName=id=>esc(project(id)?.name||id);
  const agentName=key=>esc(names[key]||key);
  const scopeButton=p=>builder().jobs.some(j=>running(j)&&j.project===p.project)?'<small>'+modes[p.mode][0]+'</small>':button('wh-mode',modes[p.mode]?.[0]+' '+icon('right'),'quiet small',p.project);
  function jobById(id){
    const job=builder().jobs.find(j=>j.id===id);
    if(!job)throw Error('Open CEO to check the latest builds.');
    return job;
  }
  function inView(view,q){
    return (builder()?.jobs||[]).filter(j=>{
      if(q)return [project(j.project)?.name,j.goal,j.summary,j.branch,j.provider,j.error].join(' ').toLowerCase().includes(q);
      if(view===':ceo')return true;
      if(view==='today'||view==='inbox')return j.status!=='skipped'&&j.status!=='ready';
      if(view==='waiting')return running(j);
      if(view==='review')return !running(j)&&!['ready','skipped'].includes(j.status);
      if(view==='done')return ['ready','skipped'].includes(j.status);
      return view===j.project;
    });
  }
  const count=view=>inView(view).length;
  const deployed=j=>{
    const release=projectPlan(j.project)?.business?.release;
    return release?.job&&release.job===j.id?release:null;
  };
  const indicator=j=>`<span class="pill ${running(j)?'running':resumable(j)||j.status==='rejected'?'blocked':j.status==='ready'?'done':'open'}">${j.status==='running'?'<i class="dot on"></i>':''}${deployed(j)?'Live':esc(states[j.status]||j.status)}</span>`;
  const projectBadge=p=>`<span class="projectIcon" data-tone="${getBoard().projects.indexOf(project(p.project))%4}">${esc(project(p.project)?.name[0]?.toUpperCase()||'•')}</span>`;
  const jobLink=j=>button('wh-job',`${projectBadge(j)}<span class="grow"><span class="title">${esc(j.goal)}</span>
     <small>${projectName(j.project)}${j.provider?' · '+agentName(j.provider):''}${j.stage?' · '+esc(deployed(j)?.stage||j.stage):''}${j.commit?' · '+esc(j.commit.slice(0,8)):''}</small></span>${indicator(j)}${icon('right')}`,'item wh-item',j.id);
  function navigation(view){
    if(!builder())return '';
    const n=count('waiting');
    return button('nav',icon('agents')+`<span class="grow">CEO</span><small>${n?n+' active':builder().auto?'Auto':'Manual'}</small>`,view===':ceo'?'current':'',':ceo');
  }
  function dock(){
    const n=count('waiting');
    return button('wh-ceo',`<i class="dot ${n||builder().auto?'on':''}"></i> CEO · ${builder().auto?'Auto':'Manual'}${n?' · '+n+' active':''}`,'quiet');
  }
  function related(view,q){
    if(!builder())return '';
    const p=!q&&projectPlan(view),jobs=inView(view,q);
    const link=p?`<div class="row wrap between wh-access"><span class="grow">${esc(p.goal||'Choose a project goal to guide future builds.')}</span>
       ${p.mode==='operate'&&p.site?button('wh-site','Inspect website','accent small',p.project):''}
       <small>Access</small>${scopeButton(p)}</div>`:'';
    if(!jobs.length)return link;
    const visible=view==='today'&&!q?jobs.slice().sort((a,b)=>Number(running(b))-Number(running(a))).slice(0,3):jobs;
    return link+`<section class="wh-jobs"><div class="row between"><h2>Builds · ${jobs.length}</h2>${button('wh-ceo','Open CEO '+icon('right'),'accent small')}</div>${visible.map(jobLink).join('')}</section>`;
  }
  function agentGuide(){
    if(!builder())return '';
    const omp=getBoard().runners.find(r=>r.key==='omp'),codex=getBoard().runners.find(r=>r.key==='codex');
    return `<div class="box stack"><h3>Project agents</h3><p>${omp?.ready?'OMP is connected to ChatGPT.':codex?.ready?'Direct Codex is available. Connect OMP for its project tools.':'Connect OMP with ChatGPT, or sign in to Codex.'} Codex and OMP share one subscription limit. A different account reviews the work.</p>
      <div class="row wrap">${button('wh-ceo','Project access','quiet small')+button('wh-workspaces','Interactive sessions','quiet small')}</div></div>`;
  }
  function opportunity(p){
    const x=p?.outlook;
    if(!x)return '';
    const m=x.measurement;
    const totals=(w,label)=>w?`<div class="wh-counts"><small>${esc(label)}</small>${[['Start visits',w.starts],['Completions',w.completions],['Checkout intents',w.intents]].map(([name,n])=>`<span><b>${esc(String(n))}</b> ${name}</span>`).join('')}</div>`:'';
    const metrics=m?.after?totals(x.baseline,'Before')+totals(m.after,'After'):totals(x.counts,'7 days');
    return `<div class="wh-decision"><div class="row wrap"><span class="pill ${x.decision==='Protect'?'blocked':x.decision==='Build'?'running':'done'}">${esc(x.decision)}</span>
      <span>${esc(x.reason)}</span></div><p>${esc(x.next)}</p>
      ${metrics}${m?.due?'<small>Compare on '+esc(new Date(m.due).toLocaleDateString())+'</small>':''}</div>`;
  }
  function business(p){
    const x=p.business;
    if(!x)return '';
    const r=x.release,m=x.metric;
    return `<section class="wh-business" aria-label="Release and commercial measurement">
      <h4>Release &amp; measurement</h4>
      ${r?`<div><b>Release</b> · ${esc(r.stage||'Unknown')}${r.revision?' · '+esc(r.revision.slice(0,8)):''}</div>${r.detail?'<p>'+esc(r.detail)+'</p>':''}`:''}
      ${m?`<div><b>${esc(m.label||'Measurement')}</b> · ${m.value==null?'Unknown':esc(String(m.value))}${m.period?' · '+esc(m.period):''}</div>${m.detail?'<p>'+esc(m.detail)+'</p>':''}`:''}
      ${x.next?'<div><b>Next</b> · '+esc(x.next)+'</div>':''}
      ${x.at?'<small>Updated <time datetime="'+esc(x.at)+'">'+esc(new Date(x.at).toLocaleString())+'</time></small>':''}
    </section>`;
  }
  function ceo(q){
    const b=builder(),all=b.projects,ready=eligible().length,active=count('waiting');
    const tasks=inView(':ceo',q).sort((a,b)=>Number(running(b))-Number(running(a)));
    const rows=all.filter(p=>!q||[project(p.project)?.name,p.goal,p.reason,p.mode].join(' ').toLowerCase().includes(q))
      .sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.rank-a.rank);
    const directory=rows.map(p=>{
      const live=b.jobs.find(j=>j.project===p.project&&running(j));
      const cta=live?button('wh-job','View run','accent small',live.id):!p.goal&&!project(p.project)?.source?button('direction','Set goal','accent small',p.project):
        p.mode==='assist'?'':button('wh-build','Build…','accent small',p.project);
      return `<div class="row wrap wh-project">
        ${projectBadge(p)}<div class="grow"><h3>${projectName(p.project)}</h3>
          ${p.outlook?opportunity(p):p.goal&&!p.business?'<p>'+esc(p.goal)+'</p>':''}
          ${!p.outlook&&p.signal?'<small>'+esc(p.signal)+'</small>':''}
          ${p.outlook&&!live&&!p.eligible?'':'<small class="accent">'+(live?'In progress':p.eligible&&trusted(p.mode)?'Eligible for the next run':esc(p.reason||'Waiting for a new goal'))+'</small>'}
          ${business(p)}</div>
        <div class="row wrap">${p.mode==='operate'&&p.site?button('wh-site','Inspect site','accent small',p.project):''}${cta}${scopeButton(p)}</div>
      </div>`;
    }).join('');
    const stamp=all.find(p=>p.outlook?.at)?.outlook.at;
    const caption=active?active+' active build'+(active===1?'':'s'):ready?ready+' project'+(ready===1?'':'s')+' ready':stamp?'Watching for new evidence':'Choose what to delegate';
    return `<section class="wh-brief"><div class="stack grow"><div class="row wrap"><span class="wh-label">${icon('spark')}${b.auto?'Auto on':'Manual dispatch'}</span> <small>${active?ready+' ready · ':''}${all.length} connected</small></div>
       <h2>${caption}</h2>
       ${all.some(p=>p.business)?'<strong>'+all.filter(p=>p.business?.release?.job).length+' live after review · '+all.filter(p=>p.business?.metric?.value!=null).length+' of '+all.filter(p=>p.business).length+' metrics connected</strong>':''}<p>${b.auto?'Auto starts new eligible goals while Whirlhouse is open, even with the task queue paused. Turn off Auto to stop new assignments.':
        'Choose Manage or Operate for trusted projects. Review one round or turn on Auto for new goals. Results stay local for review.'}</p>
       </div><div class="row wh-actions wrap">
       ${ready?button('wh-wave','Review run '+icon('right'),'primary small'):''}
       ${b.auto?button('wh-auto-off','Turn off Auto','warn small'):button('wh-auto','Set up Auto…','quiet small')}
       ${all.length?button('wh-build','New build…','accent small'):button('folder','Connect folder','primary small')}</div></section>
       ${tasks.length?`<div class="wh-jobs"><h2>${q?'Matching builds':'Build history'}</h2>${tasks.slice(0,5).map(jobLink).join('')}
         ${tasks.length>5?'<details><summary>Show '+(tasks.length-5)+' earlier builds</summary>'+tasks.slice(5).map(jobLink).join('')+'</details>':''}</div>`:''}
       <div class="wh-jobs"><div class="row between"><h2>Projects</h2>${button('navigator','Goals & reports '+icon('right'),'accent small')}</div>
       ${stamp?'<small>Observed '+esc(new Date(stamp).toLocaleString())+' · A person can trigger several events.</small>':''}
       ${directory?'<div class="wh-directory">'+directory+'</div>':'<p class="empty">'+(q?'No matching projects.':'Connect a project folder to start.')+'</p>'}</div>`;
  }
  function modeDialog(id){
    const p=projectPlan(id);
    if(!p)throw Error('Refresh the project list.');
    if(builder().jobs.some(j=>running(j)&&j.project===id))throw Error('Stop this assignment or wait for it to finish before changing access.');
    modal('Project access',`<div><h3>${projectName(id)}</h3><small>${esc(project(id)?.dir)}</small></div>
      <fieldset id="wh-modes"><legend class="eyebrow">Managed work</legend>
        ${Object.entries(modes).map(([key,[label,detail]])=>`<label class="wh-option">
          <input type="radio" name="wh-mode" value="${key}" ${p.mode===key?'checked':''}>
          <span><strong>${label}</strong>${p.mode===key?'<small> · Current</small>':''}<small>${detail}</small></span></label>`).join('')}</fieldset>
      <p>Changes apply to future work. Open terminals keep their permissions. Releases are separate.</p>
      <label hidden id="wh-trust" class="fileOption box"><input type="checkbox" id="wh-trusted"><span>I trust this project’s tools
      <small>Interactive OMP may load rules, skills, extensions and MCP servers that can run local code. ${builder().auto?'Auto is on. Eligible goals may start immediately.':''}</small></span></label>
      <div class="row actions wrap">${button('dismiss','Cancel','quiet')+button('wh-save-mode','Save access','primary grow',id)}</div>`);
    const changed=()=>{
      const value=selectedMode();
      $('wh-trust').hidden=!trusted(value)||p.mode===value;
      $('modal').querySelector('[data-act="wh-save-mode"]').disabled=value===p.mode||!$('wh-trust').hidden&&!$('wh-trusted').checked;
    };
    $('wh-modes').onchange=changed;$('wh-trusted').onchange=changed;changed();
  }
  const selectedMode=()=>$('wh-modes').querySelector('input:checked').value;
  function compose(id){
    const rows=builder().projects;
    if(!rows.length)return modal('Build in project','<p>Choose a project folder with a Git repository.</p>'+button('folder','Connect folder','primary'));
    const chosen=projectPlan(id)||(!id&&projectPlan($('target').value));
    const fromComposer=!id&&!$('composer').hidden&&!!$('capture').value.trim();
    const initial=fromComposer?$('capture').value:chosen?.goal||'';
    const options=rows.map(r=>`<option value="${esc(r.project)}" ${r===chosen?'selected':''}>${projectName(r.project)}</option>`).join('');
    modal('Build in project',`<label>Project<select id="wh-target"><option value="">Choose a project</option>${options}</select></label>
       <label>What should change?<textarea id="wh-build-goal" rows="4" maxlength="1600" placeholder="Make the sign-up form easier to use on a phone. Check that it still submits.">${esc(initial)}</textarea></label>
       <small>Connected providers can read relevant source and edit a separate copy. Whirlhouse runs local checks. Keep private data out of the brief.</small>
       <div id="wh-brief" class="stack"></div>
       <div class="row wrap actions">${button('dismiss','Cancel','quiet')+button('wh-start','Start build','primary grow')}</div>`);
    const target=$('wh-target'),input=$('wh-build-goal'),submit=$('modal').querySelector('[data-act="wh-start"]');
    const update=()=>{
      const p=projectPlan(target.value),live=p&&builder().jobs.find(j=>running(j)&&j.project===p.project);
      const length=input.value.length;
      $('wh-brief').innerHTML=`<small class="${length>1600?'danger':''}">${length.toLocaleString()} / 1,600 characters</small>`+
        (!p?'':live?'<p>A build is already in progress for this project.</p>':
        p.mode==='assist'?' <label class="fileOption box"><input type="checkbox" id="wh-enable-build"><span>Enable Build for '+projectName(p.project)+'<small>This project currently uses Assist. You can change access again in CEO. Only builds you start yourself will run.</small></span></label>':
        '<div class="box"><b>'+projectName(p.project)+' · '+modes[p.mode][0]+'</b><p>One local assignment, followed by independent review. No deployment.</p></div>');
      const canStart=()=>submit.disabled=!p||!!live||!input.value.trim()||length>1600||!!$('wh-enable-build')&&!$('wh-enable-build').checked;
      if($('wh-enable-build'))$('wh-enable-build').onchange=canStart;
      canStart();
    };
    target.onchange=()=>{
      if(!fromComposer&&input.value===lastSuggested)input.value=projectPlan(target.value)?.goal||'';
      lastSuggested=projectPlan(target.value)?.goal||'';
      update();
    };
    let lastSuggested=initial;
    input.oninput=()=>{
      const previous=$('wh-enable-build')?.checked;
      update();
      if(previous&&$('wh-enable-build')){$('wh-enable-build').checked=true;$('wh-enable-build').onchange();}
    };
    submit.dataset.capture=fromComposer?'yes':'no';
    update();(chosen?input:target).focus();
  }
  const waveKey=()=>JSON.stringify(eligible().map(p=>[p.project,p.goal,p.mode,p.rank]));
  let pendingWave='';
  function reviewWave(auto){
    const goals=eligible();
    pendingWave=waveKey();
    modal(auto?'Automatic dispatch':'Review one CEO run',`<p>${auto?
      'While this app is open, the CEO can start new eligible goals for projects in Manage or Operate. It uses connected subscriptions even when the task queue is paused.':
      'The CEO will assign eligible goals in priority order, using your connected subscriptions. Builds may run in parallel. Task queue and Auto settings stay the same.'}</p>
      <h3>${goals.length?'Eligible now':'No eligible goals yet'}</h3>
      ${goals.map(p=>`<div class="box"><b>${projectName(p.project)}</b><p>${esc(p.goal)}</p></div>`).join('')}
      <small>Relevant project code may be sent to providers. Review each local result before release. Auto can follow up on verified layout overflow in Operate and resume at reported subscription resets. Turning it off leaves queued and running assignments in place. Stop them individually in CEO. After reopening Whirlhouse, resume interrupted builds from Needs you.</small>
      <div class="row actions wrap">${button('dismiss','Cancel','quiet')+(auto||goals.length?button('wh-dispatch',auto?'Turn on Auto':'Run once','primary grow',auto?'auto':'once'):'')}</div>`);
  }
  function jobBody(j){
    const evidence=(key,values)=>values?.length?`<h3>${key}</h3><div class="box copy">${esc(values.join('\n'))}</div>`:'';
    const events=(j.events||[]).slice().reverse().map(e=>`<li><time>${esc(new Date(e.at).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'}))}</time><span>${esc(e.message)}</span></li>`).join('');
    return `<div class="focus stack">
      <div class="row wrap between"><h3>${projectName(j.project)}</h3>${indicator(j)}</div>
      <div class="copy">${esc(j.goal)}</div><small role="status">${[j.ceo?'CEO assignment':'',agentName(j.provider),esc(deployed(j)?.stage||j.stage)].filter(Boolean).join(' · ')}</small></div>
      ${j.experiment?'<div class="box stack"><b>'+esc(j.experiment.metric)+'</b><small>Compare only after a verified release and a complete observation week.</small></div>':''}
      ${j.error?'<div class="box danger copy">'+esc(j.error)+'</div>':''}
      ${j.retryAt&&j.status==='blocked'?'<small>Subscription reset · '+esc(new Date(j.retryAt).toLocaleString())+'</small>':''}
      ${j.summary?'<div class="copy">'+esc(j.summary)+'</div>':''}
      ${!j.branch&&j.hash&&!running(j)?button('wh-diff','View saved changes','quiet small',j.id):''}
      ${j.branch?`<div class="box stack"><h3>Local branch</h3><div class="copy">${esc(j.branch)}${j.commit?' · '+esc(j.commit.slice(0,10)):''}</div>
          <div class="row wrap">${button('wh-copy',icon('copy')+' Copy branch','quiet small',j.id)}${j.commit?button('wh-diff','View changes','quiet small',j.id):''}</div></div>`:''}
      ${deployed(j)?business(projectPlan(j.project)):j.release?'<p>Release review prepared. Live status unverified.</p>':''}
      ${evidence('Files',j.files)}${evidence('Checks',j.checks)}
      ${j.review?'<h3>Review'+(j.reviewer?' · '+agentName(j.reviewer):'')+'</h3><div class="copy">'+esc(j.review)+'</div>':''}
      ${resumable(j)?'<p>'+(j.kind==='site'?'Resume to repeat this site check.':j.checkpoint?'Verification saved. Resume to continue from saved changes.':'Resume to continue this assignment in its original project.')+'</p>':''}
      ${events?'<h3>Activity</h3><ol class="wh-events">'+events+'</ol>':''}
      <div class="row wrap actions">${button('wh-ceo','Back to CEO','quiet')}
        ${running(j)?button('wh-stop-build',j.kind==='site'?'Stop check':'Stop build','danger grow',j.id):resumable(j)?button('wh-resume',j.kind==='site'?'Resume check':'Resume build','primary grow',j.id):button('dismiss','Close','quiet grow')}</div>`;
  }
  function inspectBuild(id){
    modal('Build details',`<div class="stack" id="wh-job" data-job="${esc(id)}">${jobBody(jobById(id))}</div>`);
  }
  function refresh(){
    if(!builder()||!$('modal').open||!$('wh-job'))return;
    const node=$('wh-job'),j=builder().jobs.find(x=>x.id===node.dataset.job);
    if(!j)return;
    const body=jobBody(j);
    if(node.whPrevious===body)return;
    const focus=node.contains(document.activeElement)?document.activeElement.dataset.act:null;
    node.innerHTML=body;node.whPrevious=body;
    if(focus)node.querySelector('[data-act="'+focus+'"]')?.focus({preventScroll:true});
  }
  function openCEO(){
    if($('modal').open)$('modal').close();
    navigate(':ceo');
  }
  const queue=()=>getBoard().portfolio;
  const next=()=>queue()?.rows.find(r=>r.key&&r.key===getBoard().preview.next);
  function overview(){
    const board=getBoard(),plan=queue();
    if(!plan?.rows.length)return '';
    const primary=builder()?.projects.find(p=>p.outlook?.counts);
    if(primary&&builder().auto&&board.paused&&!board.preview.once){
      const recent=builder().jobs.find(j=>j.project===primary.project&&j.experiment);
      return `<section class="wh-brief"><div class="grow stack">
        <div class="wh-label">${icon('spark')}CEO · ${projectName(primary.project)}</div>
        <h2>${esc(recent?.experiment.label||primary.outlook.decision)}</h2>
        ${opportunity(primary)}${business(primary)}</div>
        <div class="stack">${button('wh-ceo','Open CEO '+icon('right'),'primary small')}
        ${recent?button('wh-job',running(recent)?'View progress':'Review result','quiet small',recent.id):''}
        ${plan.growth?button('growth','Growth desk '+icon('open'),'accent small'):''}</div></section>`;
    }
    const current=plan.rows.find(r=>r.project===board.preview.once||['queued','running'].includes(r.status));
    const row=current||next()||plan.rows.find(r=>r.status==='review'||r.status==='blocked');
    const recent=plan.rows.filter(r=>r.card&&r.card!==row?.card&&r.receipts.length&&r.commit)
      .sort((a,b)=>b.at.localeCompare(a.at))[0];
    const review=plan.rows.filter(r=>['review','blocked','Analysis needs review'].includes(r.status)).length;
    const label=current?'In progress':row?.status==='Analysis needs review'?'Analysis stopped':row?.status==='Planned'?'Next assignment':row?'Ready to review':'Project overview';
    const act=current&&board.preview.once?button('wh-stop','Stop assignment','warn small'):
      row?.card?button('jump','View work','primary small',row.card):
      row?.key?button('wh-plan','Review assignment '+icon('right'),'primary small',row.key):'';
    const receipt=recent?`<div class="wh-recent row wrap">
      ${icon('done')}<span class="grow"><b>${esc(recent.name)}</b> · Local branch ready
      <small>${esc(names[recent.writer])} → ${esc(names[recent.reviewer])} · ${esc(recent.commit.slice(0,8))} · ${recent.receipts.length} receipts</small></span>
      ${button('jump','Inspect change '+icon('right'),'accent small',recent.card)}</div>`:'';
    return `<section class="wh-brief">
      <div class="stack grow">
      <div class="row wrap"><span class="wh-label">${icon('spark')}${label}</span><small>${board.paused?'Task queue paused':'Task queue on'} · ${plan.rows.length} projects${review?' · '+review+(review===1?' needs review':' need review'):''}</small></div>
      <h2>${esc(row?.name||'No new assignments')}</h2>
      <p>${esc(row?.goal?.match(/^.{15,175}?[.!?](?: |$)/)?.[0]||row?.goal||plan.message||'Open Navigator to see the results and any projects on hold.')}</p>
      ${current?'<small role="status">'+esc(current.writer?names[current.writer]+' → '+names[current.reviewer]+' · '+current.receipts.length+' steps complete':'Looking for a useful change…')+'</small>':''}
      </div><div class="row wrap wh-actions">${act}${button('navigator','All projects','quiet small')}
      ${plan.growth?button('growth','Growth desk '+icon('open'),'accent small'):''}</div></section>${receipt}`;
  }
  async function workspaces(id){
    const b=getBoard(),{floors,desktop}=await call('workspaceInfo');
    if(!b.projects.length)return modal('Workspaces','<p>Choose a folder to start working on a project.</p>'+button('folder','Connect folder','primary'));
    const p=project(id)||b.projects[0], options=b.projects.map(x=>`<option value="${esc(x.id)}" ${x.id===p.id?'selected':''}>${esc(x.name)}</option>`).join('');
    modal('Workspaces',`<label>Project<select id="wh-project">${options}</select></label>
      ${floors.installed?`<div class="wh-layout" aria-hidden="true"><div><b>›_</b> Project terminal</div><div>Recent commits</div></div>
      <p>Open two panes in the project folder. Switch projects here to keep their work separate. Reopening a workspace returns to the same session.</p>
      ${button('wh-open','Open split terminal '+icon('open'),'primary','terminal')}
      <details><summary>Work directly with an agent</summary>
      <p>These are separate, tool-enabled sessions. The agent can work with project files under its own permissions. No task is sent. Close its terminal to end the session.</p>
      <div class="row wrap pad">${floors.engines.filter(e=>e!=='terminal').map(e=>button('wh-open',names[e]+icon('open'),'quiet',e)).join('')}</div>
      <p>Connect OMP with ChatGPT in Agents &amp; limits. Manage and Operate projects can load local integrations, including skills and extensions. Only open trusted projects.</p>
      ${button('settings','Agents &amp; limits','accent')}
      </details>`:'<p>The bundled terminal could not start. Check your Whirlhouse installation.</p>'}
      <div class="section row between wrap"><div class="grow"><h3>Computer use</h3><p>${esc(desktop.detail)}</p></div>
      ${desktop.installed?button('wh-cover','Check access…','quiet small'):''}</div>`);
  }
  let cover,checking=false,challenge;
  function closeCover(){
    cover.close();cover.remove();cover=null;challenge='';
  }
  function windowCheck(){
    if(!getBoard().paused)throw Error('Pause the queue first.');
    $('modal').close();
    const abc='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    challenge='SPIN-'+Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>abc[x%abc.length]).join('');
    cover=document.createElement('dialog');
    cover.className='wh-cover';
    cover.setAttribute('aria-label','Computer use');
    cover.addEventListener('cancel',e=>{e.preventDefault();if(!checking)closeCover();});
    cover.innerHTML=`<div class="wh-check stack"><img src="spin-cap.svg" width="54" alt=""><h1>Computer use</h1>
      <p>One read-only Codex request. Keep this screen visible. Codex will read the code and check that the controls fit. Your projects stay covered.</p>
      <strong>${challenge}</strong><div class="row">${button('wh-check','Start check','primary')}${button('wh-cancel','Cancel','quiet')}</div>
      <p id="wh-result" role="status"></p></div>`;
    document.body.append(cover);cover.showModal();
  }
  async function action(op,key){
    if(['wh-start','wh-dispatch','wh-resume'].includes(op)&&getBoard().runners?.length===0){
      const title=$('modalTitle');
      await checkAgents();
      if(!$('modal').open||$('modalTitle')!==title)return;
    }
    switch(op){
      case 'wh-ceo':return openCEO();
      case 'wh-mode':return modeDialog(key);
      case 'wh-save-mode':{
        const mode=selectedMode();
        if(trusted(mode)&&!$('wh-trusted').checked)throw Error('Review the project integrations before continuing.');
        draw(await call('setMode',{project:key,mode}));
        $('modal').close();toast('Project access saved');return;
      }
      case 'wh-build':return compose(key);
      case 'wh-start':{
        const id=$('wh-target').value,goal=$('wh-build-goal').value.trim(),p=projectPlan(id);
        const capture=$('modal').querySelector('[data-act="wh-start"]').dataset.capture==='yes';
        if(!p||!goal||goal.length>1600)throw Error('Choose a project and enter a goal of up to 1,600 characters.');
        if(p.mode==='assist'){
          if(!$('wh-enable-build')?.checked)throw Error('Enable Build for this project first.');
          draw(await call('setMode',{project:id,mode:'build'}));
        }
        const board=await call('build',{project:id,goal});
        if(capture&&$('capture').value.trim()===goal)$('capture').value='';
        draw(board);openCEO();
        const job=board.builder.jobs.find(j=>j.project===id&&j.goal===goal&&running(j));
        if(job)inspectBuild(job.id);
        return;
      }
      case 'wh-auto':return reviewWave(true);
      case 'wh-wave':return reviewWave(false);
      case 'wh-dispatch':{
        if(pendingWave!==waveKey()){reviewWave(key==='auto');return toast('The plan changed. Review the current goals.');}
        draw(await call(key==='auto'?'ceoAuto':'ceoRun',key==='auto'?{enabled:true}:{}));
        openCEO();return;
      }
      case 'wh-auto-off':draw(await call('ceoAuto',{enabled:false}));toast('Auto off. Active builds can finish.');return;
      case 'wh-job':return inspectBuild(key);
      case 'wh-copy':
        if(!await call('copy',{text:jobById(key).branch}))throw Error('Clipboard unavailable.');
        return toast('Branch copied');
      case 'wh-diff':{
        const {diff}=await call('buildDiff',{id:key});
        modal('Local changes',`<pre class="sourcePreview wh-diff">${esc(diff||'No changes to display.')}</pre>${button('wh-job','Back to build','quiet',key)}`);
        return;
      }
      case 'wh-stop-build':case 'wh-resume':{
        draw(await call(op==='wh-resume'?'resumeBuild':'stopBuild',{id:key}));return;
      }
      case 'wh-site':{
        const p=projectPlan(key);
        if(!p?.site||p.mode!=='operate')throw Error('Select an Operate project with an approved site.');
        return modal('Inspect public site',`<div class="box"><b>${projectName(key)}</b><p>${esc(p.site)}</p></div>
          <p>Measure page overflow, main headings and actions at phone and desktop widths in a temporary browser. Page scripts stay off. No model calls or form submissions.</p>
          <div class="row wrap">${button('dismiss','Cancel','quiet')+button('wh-inspect','Check site','primary grow',key)}</div>`);
      }
      case 'wh-inspect':draw(await call('inspectSite',{project:key}));return openCEO();

      case 'wh-workspaces':return workspaces(key);
      case 'wh-open':{
        const id=$('wh-project').value;
        const result=await call('workspace',{project:id,engine:key});
        $('modal').close();toast(result.message);return;
      }
      case 'wh-plan':{
        const row=next();
        if(!row||row.key!==key)throw Error('This assignment changed. Check Today.');
        const recover=row.status==='Analysis needs review';
        return modal(recover?'Review the saved goal':'Run one assignment',`<div class="stack focus"><h2>${esc(row.name)}</h2><p>${esc(row.goal)}</p>
          <small class="copy">${esc(row.file)} · ${esc(row.base?.slice(0,8))}</small></div>
          ${recover?'<p>The initial analysis returned no usable proposal. Send the saved goal and this file directly to a writer, then a separate reviewer. The failed response stays out of the brief.</p><p>'+esc(row.task)+'</p>':'<p>Share this committed file with the connected subscriptions. The first agent can recommend leaving it alone. A second account reviews any proposed edit.</p>'}
          <p>Background work stays paused. The result comes back here for review. No deployment.</p>
          <div class="row wrap">${button(recover?'wh-recover':'wh-run',recover?'Use saved goal once':'Run once','primary',key)}${button('dismiss','Cancel','quiet')}</div>`);
      }
      case 'wh-recover':case 'wh-run':{
        await checkAgents();
        if(next()?.key!==key)throw Error('The plan changed. Review it again.');
        const board=await call('runOne',{key,recover:op==='wh-recover'});
        $('modal').close();draw(board);
        if(!board.preview.once)toast(board.portfolio?.message||'Check the assignment in Navigator.');
        return;
      }
      case 'wh-stop':draw(await call('stopOnce'));return;
      case 'wh-cover':return windowCheck();
      case 'wh-check':{
        if(!cover||checking)return;
        checking=true;
        const start=cover.querySelector('[data-act="wh-check"]');
        start.disabled=true;$('wh-result').textContent='Checking this window…';
        try{$('wh-result').textContent=(await call('desktopCheck',{code:challenge})).message;}
        catch(e){$('wh-result').textContent=e.message;}
        finally{
          checking=false;start.remove();
          cover.querySelector('[data-act="wh-cancel"]').textContent='Done';
        }
        return;
      }
      case 'wh-cancel':if(checking){await call('cancelDesktop');return;}closeCover();return;
    }
  }
  return {overview,action,ceo,count,related,navigation,dock,agentGuide,refresh};
};
