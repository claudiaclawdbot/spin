'use strict';
// Whirlhouse uses the same profile, queue and project IDs as Daily. The
// terminal is interactive. No brief, conversation or command is typed into it.
window.whirlhouse=({$,button,icon,esc,call,modal,toast,draw,checkAgents,project,getBoard,names})=>{
  const queue=()=>getBoard().portfolio;
  const next=()=>queue()?.rows.find(r=>r.key&&r.key===getBoard().preview.next);
  function overview(){
    const board=getBoard(),plan=queue();
    if(!plan?.rows.length)return '';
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
      <div class="row wrap"><span class="wh-label">${icon('spark')}${label}</span><small>${board.paused?'Background paused':'Queue on'} · ${plan.rows.length} projects${review?' · '+review+(review===1?' needs review':' need review'):''}</small></div>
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
      <p>Use OMP with your ChatGPT subscription. If it’s disconnected, choose Connect OMP in Agents &amp; limits.</p>
      ${button('settings','Agents &amp; limits','accent')}
      </details>`:'<p>Install the original SPIN app to use its split terminals. The work queue is available without it.</p>'}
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
    switch(op){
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
  return {overview,action};
};
