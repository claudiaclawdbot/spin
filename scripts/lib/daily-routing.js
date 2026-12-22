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
  p.allowOMP=input.allowOMP===true;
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
module.exports={accounts,overrides,preferences,kind,recommend,validate,alternate};
