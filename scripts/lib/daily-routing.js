'use strict';

// No model call and no inspection of unrelated projects or previous messages.
// A preference only preselects a team. The owner reviews actual names on Start.
const accounts=['codex','claude','grok'];
const defaults={engineering:'codex',writing:'claude',general:'codex',advisor:'codex',lead:'codex',review:'other',allowOMP:false};
const labels={lead:'Project lead',engineering:'Engineering',writing:'Writing',general:'Planning & analysis'};
function overrides(input={}) {
  const p={};
  for (const k of ['engineering','writing','general','review','advisor','lead']) {
    if(input[k]===undefined)continue;
    if(!accounts.includes(input[k])&&!(k==='review'&&input[k]==='other'))throw Error('Choose a supported account.');
    p[k]=input[k];
  }
  return p;
}
function preferences(input={},project={}) {
  const p={...defaults,...overrides(input),...overrides(project)};
  p.handoff=input.handoff===true;
  p.allowOMP=process.env.SPIN_PREVIEW!=='1'&&input.allowOMP===true;
  return p;
}
function kind(text) {
  if(/\b(?:computer use|screen control|skydive|control my (?:mac|computer)|click (?:on|the)|open (?:my |the )?(?:browser|app)|take a screenshot)\b/i.test(text))return 'desktop';
  if(/\b(?:e-?mails?|letters?|memos?|copywriting|newsletter|blog|press release|release notes?|copy|rewrite|proofread|tone|marketing|proposal|article|announcement|pitch|outreach)\b/i.test(text))return 'writing';
  if(/\b(?:bugs?|fix|patch|code|coding|debug|refactor|pull request|pr|commit|repo|repository|api|sdk|implementation|typescript|javascript|python|tests?|database|cli|swift|frontend|backend|build|ci)\b/i.test(text))return 'engineering';
  return 'general';
}
function recommend(text,runners,policy,holds={},lead=false) {
  const task=lead&&kind(text)!=="desktop"?"lead":kind(text), p=preferences(policy);
  if(task==='desktop')return {kind:task,label:'Computer use',manual:true};
  const available=accounts.filter(k=>!holds[k]&&runners.some(a=>a.key===k&&a.ready));
  // Grok is opt-in as a preferred role or an explicit choice on the preview.
  const eligible=available.filter(k=>k!=='grok'||p[task]===k||p.review===k);
  const writer=eligible.includes(p[task])?p[task]:eligible[0];
  const reviewer=eligible.includes(p.review)?p.review:eligible.find(k=>k!==writer)||writer;
  return {kind:task,label:labels[task],writer,reviewer,preferred:p[task]};
}
function validate(team,runners,policy,holds={}) {
  const {writer,reviewer,fallback=''}=team;
  const p=preferences(policy);
  for(const k of [writer,reviewer]){
    if(k==='omp'&&process.env.SPIN_PREVIEW==='1')throw Error('Choose Codex. It uses OMP when its ChatGPT connection is ready.');
    if(k==='omp'&&!p.allowOMP)throw Error('OMP is off in Agents & limits. Its provider may use an API account.');
    if(!accounts.includes(k)&&k!=='omp'||!runners.some(a=>a.key===k&&a.ready))throw Error('Check agent availability.');
    if(holds[k])throw Error('Account on hold. Check usage under Agents & limits.');
  }
  if(fallback!==''){
    if(!accounts.includes(writer)||!accounts.includes(reviewer))throw Error('Only signed-in accounts support limit handoffs.');
    if(fallback==='pair'){
      if(writer===reviewer)throw Error('Choose two different accounts for a handoff.');
    } else if(!accounts.includes(fallback)||[writer,reviewer].includes(fallback)||holds[fallback]||
      !runners.some(a=>a.key===fallback&&a.ready))throw Error('Choose an available backup account.');
  }
  return {writer,reviewer,fallback};
}
function alternate(card,failed,runners,holds) {
  if(!card.fallback||!accounts.includes(failed)||![card.writer,card.reviewer].includes(failed))return;
  const next=card.fallback==='pair'?(card.writer===failed?card.reviewer:card.writer):card.fallback;
  if(next!==failed&&accounts.includes(next)&&!holds[next]&&runners.some(a=>a.key===next&&a.ready))return next;
}
// Automatic handoff is a separate opt-in from an individual card preview.
// A verified Grok model must travel with the card so a login alone never
// makes Cursor a candidate. The CLI repeats its login and catalog checks.
// Cursor Pro does not consistently return on-demand spending settings.
// Require an explicit included-only confirmation in the private plan as
// well as a fresh preflight rejecting visible overage flags at launch.
function portfolioProviders(plan){
  const order=plan?.providers??['codex','claude'];
  if(!Array.isArray(order)||order.some(k=>!accounts.includes(k)))return [];
  return order.filter(k=>k!=='grok'||plan?.grokIncludedOnlyConfirmed===true);
}
function availableSubscriptions(runners,holds={},providers=['codex','claude']){
  if(!Array.isArray(providers)||providers.some(k=>!accounts.includes(k)))return [];
  return [...new Set(providers)].filter(k=>!holds[k]&&runners.some(a=>
    a.key===k&&a.ready&&(k!=='grok'||a.model)));
}
function portfolioTeam(runners,holds,providers,author){
  const available=availableSubscriptions(runners,holds,providers);
  const writer=author||available[0];
  const reviewer=available.find(k=>k!==writer);
  if(!accounts.includes(writer)||!reviewer)throw Error('Wait for an independent subscription team. Check Agents & limits.');
  const fallback=available.find(k=>k!==writer&&k!==reviewer)||'';
  return {writer,reviewer,fallback};
}
// A harness does not create another account. All usage holds, independence
// checks and review assignments still refer to Codex, including across retries.
function transport(runners,runner){
  const found=runners.find(a=>a.key===runner&&a.ready);
  if(process.env.SPIN_PREVIEW==='1'&&runner==='codex'&&found?.harness==='omp'&&found.model)
    return {harness:'omp',model:found.model};
  return {harness:runner};
}
module.exports={transport,portfolioProviders,availableSubscriptions,portfolioTeam,accounts,overrides,preferences,kind,recommend,validate,alternate};
