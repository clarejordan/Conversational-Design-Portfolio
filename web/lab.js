// The lab visualizes synthetic timestamps. It has no microphone or network.
const $ = id => document.getElementById(id);
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon = id => '<svg class="i" aria-hidden="true"><use href="#'+id+'"/></svg>';
const pad = n => String(n).padStart(2,'0');
const seconds = n => (n/1000).toFixed(2);
const quote = s => '“'+esc(s)+'”';
let index = 0;
let which = 'A';
let frame = 0;
let duration = 0;
let reviewed = false;
let lastCursor = '';
let states = [];
let answers = new Map();
const key = (i=index,side=which) => pad(i+1)+side;
const pair = () => calls[index];
const take = () => pair()[which];
const pos = () => $('head').valueAsNumber;
const log = () => take().events;
const dlg = document.querySelector('dialog');
const find = (kind, test=()=>true) => log().find(e=>e.kind===kind && test(e));
const flipped = () => which==='A'?'B':'A';
const player = $('head');

// Human-readable annotations are separate from the labels used for scoring.
function describe() {
  const ev = log();
  const turns = ev.filter(e=>e.kind==='speech');
  const drafts = ev.filter(e=>e.terms).map(e=>e.terms);
  const words = ev.filter(e=>e.text);
  const offers = ev.filter(e=>e.kind==='offer');
  const lastOffer = offers.at(-1);
  const term = drafts[lastOffer.rev-1];
  const play = find('played',e=>e.ref===lastOffer.id);
  const last = words.at(-1);
  let a = play ? 'Playback marker at '+seconds(play.at)+' s' : 'No playback marker';
  let b = 'Speech starts at '+seconds(turns.at(-1).at)+' s';
  switch (pair().rule) {
    case 'playback':
      a = 'Playback marker at '+seconds(play.at)+' s';
      b += ' · Final result at '+seconds(last.at)+' s';
      break;
    case 'partial':
      a = 'Interrupted at '+seconds(turns[0].at)+' s';
      b = last.kind==='interim'?'Interim result · The turn is still open':'Final result · The turn is closed';
      break;
    case 'revision':
      a = 'Offer 2 · The playback marker names offer '+find('played').ref.slice(1);
      b = 'First the caller changed the hour from six to seven.';
      break;
    case 'late':
      a = 'One readback · Two starts of speech';
      b = 'Turn 2 is the latest. These final words belong to turn '+last.turn.slice(1)+'.';
      break;
    case 'brake':
      a = find('send')?'Request sent at '+seconds(find('send').at)+' s':'No request sent';
      b = '“Yes.” Then at '+seconds(turns.at(-1).at)+' s the caller speaks again.';
      break;
    case 'flight':
      a = find('result').outcome==='failed'?'The service reported a definite failure.':'The service timed out. The result is unknown.';
      b = 'A second “yes” after one request was sent.';
      break;
    case 'outcome':
      a = 'Request R1 went out. The service confirmed '+find('result').ref.toUpperCase()+'.';
      b = 'The result arrived after the caller said to wait.';
      break;
    case 'clarity':
      a = 'No new room or time has been specified.';
      b = turns.length===1?'First unclear reply':'Second unclear reply';
      break;
  }
  const row = (title,line,detail,extra='') =>
    '<div class="line '+extra+'"><div class="voice">'+title+'</div><blockquote>'+
    quote(line)+'<small>'+esc(detail)+'</small></blockquote></div>';
  $('lines').innerHTML = row('Script',question(term),a)+row('Caller',last.text,b,'person last');
}

// Each vertical stroke means an interval on the timeline, not measured volume.
function drawGraph() {
  const graph=$('graph');
  const w = 680;
  const map = n=>n*w/duration;
  let ticks='', marks='', blocks='';
  const rect = (start,end,y,h,c,extras='') =>
    '<rect x="'+map(start)+'" y="'+y+'" width="'+Math.max(.5,map(end)-map(start))+'" height="'+h+'" fill="'+c+'" '+extras+'/>';
  const stroke = (x,y,x2,y2,c,w=1,extras='') =>
    '<path d="M'+x+' '+y+'L'+x2+' '+y2+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" '+extras+'/>';
  const interval = duration<=5500 ? 1000 : 2000;
  for (let t=0; t<=duration; t+=interval/10) {
    const big=t%interval===0;
    const medium=t%(interval/2)===0;
    const x=map(t);
    marks+=stroke(x,20,x,big?140:medium?30:26,big?'#3e515f':'#5c727f');
    if(big&&t<=duration*.968)ticks+='<span class="scale" style="left:'+100*t/duration+'%">'+t/1000+'s</span>';
  }
  for (const y of [64,118]) marks+=stroke(0,y,w,y,'#476271');
  function strip(start,end,y,c,uncertain=false) {
    const length=map(end-start);
    blocks+=rect(start,end,y-19,38,c,'rx="4" fill-opacity=".16"');
    const count=Math.max(1,Math.floor(length/5));
    const stride=length/count;
    for(let k=0;k<count;k++){
      const x=map(start)+stride*(k+.5);
      const height=k===0||k===count-1?38:k%5===0?29:22;
      blocks+=stroke(x,y-height/2,x,y+height/2,c,Math.min(2.65,stride*.77),
        uncertain?'stroke-dasharray="3,2"':'');
    }
  }
  log().forEach((e,i)=>{
    const next=log().slice(i+1);
    if (e.kind==='offer') {
      const marker=next.find(f=>f.kind==='played'&&f.ref===e.id);
      const first=next.find(f=>f.kind==='speech');
      const replacement=next.find(f=>f.kind==='offer');
      const bound = Math.min(marker?.at??duration,first?.at??duration,replacement?.at??duration);
      strip(e.at,bound,64,'#90d3f8',!marker||replacement?.at < marker.at);
      if (marker && first && first.at<marker.at && !(replacement?.at<marker.at)) {
        blocks+=rect(first.at,marker.at,45,38,'url(#hatch)','stroke="#90c5de" stroke-dasharray="4 4"');
      }
    }
    if(e.kind==='played'){
      const x=map(e.at);
      if (states[i].ignored) {
        blocks+=stroke(x-5,31,x+5,41,'#f7db97',2.4)+stroke(x-5,41,x+5,31,'#f7db97',2.4);
      } else {
        blocks+=stroke(x,36,x,90,'#c5ebfe',2);
        blocks+=rect(e.at-12,e.at+12,34,6,'#c5ebfe');
      }
    }
    if(e.kind==='speech'){
      const stop=next.find(f=>f.kind==='speech'||f.kind==='final'&&f.turn===e.turn);
      strip(e.at,stop?.at??log().at(-1).at,118,'#ff9967',!stop);
      blocks+=stroke(map(e.at),36,map(e.at),143,'#ff935e',2,'stroke-dasharray="3 3"');
    }
    if(e.kind==='send'||e.kind==='result') {
      const x=map(e.at);
      blocks+=stroke(x,36,x,138,'#ece4a8',1.4,'stroke-dasharray="3 4"');
      blocks+='<path transform="translate('+x+' 36)" d="M-6 0L0-6 6 0 0 6Z" fill="'+
        (e.kind==='send'?'#f1dd8d':'#152433')+'" stroke="#f1dd8d" stroke-width="2"/>';
    }
  });
  graph.innerHTML='<svg viewBox="0 0 680 160" preserveAspectRatio="none" focusable="false">'+
    '<defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="2" height="8" fill="#567c90"/></pattern></defs>'+
    marks+blocks+'</svg>'+ticks+'<span class="unheard"><span aria-hidden="true" id="veil"></span></span><span class="pointer" id="pin"></span>';
}
function annotation(e,i) {
  const turn = e.turn?.slice(1);
  switch (e.kind) {
    case 'draft': return 'Request drafted';
    case 'offer': return 'Readback '+e.id.slice(1)+' begins';
    case 'played': return states[i].ignored?'Late playback marker':'Playback marker';
    case 'speech': return 'Turn '+turn+' begins';
    case 'interim': return 'Interim words';
    case 'final': return 'Turn '+turn+' final';
    case 'send': return 'Sent '+e.id.toUpperCase();
    case 'result': return e.ref.toUpperCase()+' · '+e.outcome;
  }
}
function refresh() {
  const at=pos(), percent=100*at/duration+'%';
  $('pin').style.left=percent;
  player.style.setProperty('--played',percent);
  $('veil').style.transform='translateX('+percent+')';
  const i=log().findLastIndex(e=>e.at<=at);
  const event=log()[i];
  const title=annotation(event,i);
  const detail=reviewed?seconds(event.at)+' s · '+title:'Simulated timing · No audio';
  if(lastCursor!==detail) {
    $('detail').textContent=detail;
    lastCursor=detail;
  }
  player.setAttribute('aria-valuetext',seconds(at)+' seconds of '+seconds(duration)+'. '+title);
  $('time').innerHTML=seconds(at)+' <span>/ '+seconds(duration)+'</span>';
  $('back').disabled=at<=0;
  $('forth').disabled=at>=duration;
  const label=frame?'Pause':at===0?'Play':at>=duration?'Replay':'Resume';
  if ($('play').querySelector('span').textContent!==label || !$('play').hasAttribute('aria-label')) {
    $('play').querySelector('span').textContent=label;
    $('play').setAttribute('aria-label',label+' timing');
    $('symbol').setAttribute('href',frame?'#pauseMark':'#playMark');
  }
}
function stop() {
  if(frame) cancelAnimationFrame(frame);
  frame=0;
}
function jump(at) {
  stop();
  player.value=at;
  refresh();
}
function toggle() {
  reviewed=true;
  if(frame){jump(pos());return;}
  if(pos()>=duration)player.value=0;
  const anchor=performance.now()-pos();
  function tick(t) {
    player.value=Math.max(0,Math.round(t-anchor));
    frame=pos()<duration?requestAnimationFrame(tick):0;
    refresh();
  }
  frame=requestAnimationFrame(tick);
  refresh();
}
function step(dir) {
  reviewed=true;
  const times=log().map(e=>e.at);
  jump(dir>0?times.find(at=>at>pos())??duration:[...times].reverse().find(at=>at<pos())??0);
}
player.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowDown','ArrowUp','ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  reviewed=true;
  const amount=e.shiftKey?100:10;
  jump(pos()+(['ArrowRight','ArrowUp'].includes(e.key)?amount:-amount));
});
player.oninput=()=>{reviewed=true;jump(pos());};
$('play').onclick=toggle;
$('back').onclick=()=>step(-1);
$('forth').onclick=()=>step(1);
$('graph').onclick=e=>{
  reviewed=true;
  const r=$('graph').getBoundingClientRect();
  jump((e.clientX-r.left)/r.width*duration);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)jump(pos());});

function contrast() {
  const pairs = {
    playback:['Speech starts 740 ms before the marker. Ask again.','Speech starts 240 ms after it. Submit once.'],
    partial:['The words are still provisional. Wait.','The words are final. Read back the new hour.'],
    revision:['The marker names offer 2. It matches.','It names offer 1. Repeat the new offer.'],
    late:['Turn 2 owns the final words. Use the correction.','Turn 1 owns them. Turn 2 is still open.'],
    brake:['Nothing went out. Acknowledge the pause.','R1 went out. Check its status.'],
    flight:['A definite failure can be reported.','A timeout leaves the result unknown.'],
    outcome:['R0 is a different request. Check R1.','R1 succeeded. Offer help changing it.'],
    clarity:['Two unclear turns. Offer a person.','One unclear turn. Ask a focused question.']
  };
  const both=answers.has(key(index,'A'))&&answers.has(key(index,'B'));
  for(const el of [$('pairCard'),$('pairMobile')]) {
    el.hidden=!both;
    el.innerHTML=!both?'':'<h4>What changed</h4><div>'+pairs[pair().rule].map((t,i)=>
      '<p><b>'+(i?'B':'A')+'</b>'+esc(t)+'</p>').join('')+'</div>';
  }
}
function fillAnswers() {
  const selected=answers.get(key());
  const done=!!selected;
  const expected=take().action;
  const right=selected===expected;
  const target=$('answers');
  target.classList.toggle('done',done);
  $('outcome').hidden=!done;
  $('counter').textContent=done?'Decision · '+key():'Your call · '+key();
  target.replaceChildren(...pair().options.map((o,i)=>{
    const el=document.createElement('button');
    const hit=done&&o===expected, miss=done&&o===selected&&!right;
    el.className='answer'+(hit?' r':miss?' w':'');
    el.innerHTML='<b aria-hidden="true">'+(hit?icon('check'):miss?icon('cross'):i+1)+'</b>'+esc(actions[o]);
    if(done) {
      el.setAttribute('aria-disabled','true');
      el.setAttribute('aria-label',(o===selected?'Your choice. ':'')+(hit?'Recommended. ':'')+actions[o]);
      el.tabIndex=-1;
    } else el.onclick=()=>answer(o);
    return el;
  }));
  $('rationale').innerHTML=done ?
    '<h4>'+(right?'That’s right.':esc(actions[expected])+'.')+'</h4><p>'+esc(take().why)+'</p>'+
    (take().line?'<blockquote>'+quote(take().line)+'</blockquote>':''):'';
  const flip=!done||!answers.has(key(index,flipped()));
  $('next').classList.toggle('primary',done);
  $('next').classList.toggle('alt',!done);
  $('next').innerHTML=flip?'Compare call '+flipped()+icon('flip'):(
    index===calls.length-1?'See results':'Next case')+icon('arrow');
  $('next').onclick=()=>flip?loadCase(index,flipped(),true):
    index===calls.length-1?report():loadCase(index+1,'A',true);
  contrast();
  progress();
}
function answer(choice) {
  if(answers.has(key()))return;
  jump(duration);
  answers.set(key(),choice);
  fillAnswers();
  $('rationale').focus({preventScroll:true});
  if ($('next').getBoundingClientRect().bottom > innerHeight){
    $('counter').scrollIntoView({block:'start'});
  }
}
function progress() {
  $('score').textContent=answers.size+' of '+calls.length*2+' calls tried';
  $('pips').replaceChildren(...calls.map((c,i)=>{
    const b=document.createElement('button');
    const a=answers.has(key(i,'A')), d=answers.has(key(i,'B'));
    b.className='slot';
    b.innerHTML='<span>'+pad(i+1)+'</span><i class="'+(a?'a ':'')+(d?'b':'')+'"></i>';
    b.setAttribute('aria-label',c.title+', '+(Number(a)+Number(d))+' of 2 tried');
    b.setAttribute('aria-current',i===index?'true':'false');
    b.title=c.title;
    b.onclick=()=>loadCase(i,a&&!d?'B':'A',true);
    return b;
  }));
}
function loadCase(i,side,move=false) {
  if(dlg.open)dlg.close();
  stop();
  index=i;
  which=side;
  states=replay(log());
  if(states.at(-1).action!==take().action)throw new Error('Case mismatch');
  $('tag').textContent='Case '+pad(i+1)+' / '+pad(calls.length);
  $('headline').textContent=pair().title;
  for(const q of ['A','B'])$('take'+q).setAttribute('aria-pressed',String(q===which));
  $('prompt').textContent=pair().prompt;
  reviewed=false;
  duration=log().at(-1).at;
  player.max=duration;
  player.value=duration;
  describe();
  drawGraph();
  refresh();
  fillAnswers();
  if(move) {
    $('headline').focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
$('takeA').onclick=()=>loadCase(index,'A');
$('takeB').onclick=()=>loadCase(index,'B');

function modal(kicker,title,body) {
  jump(pos());
  $('dlgKicker').textContent=kicker;
  $('dlgTitle').textContent=title;
  $('body').innerHTML=body;
  if(!dlg.open) dlg.showModal();
  dlg.scrollTop=0;
  $('close').focus({preventScroll:true});
}
$('close').onclick=()=>dlg.close();
dlg.addEventListener('click',e=>{
  const r=dlg.getBoundingClientRect();
  if(e.target===dlg&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dlg.close();
});
$('helpBtn').onclick=()=>{
  modal('Practice set','One detail changes everything.',
    '<p>Take the role of a booking assistant at a rehearsal studio. No real bookings, recordings or AI calls are involved.</p>'+
    '<ol><li>Read the script and the caller’s words. The script shows what was planned. Check what actually finished playing.</li>'+
    '<li>Choose the safest next action. Your first choice counts. The decision refers to the end of the call, even when you scrub back.</li>'+
    '<li>Switch calls and find what changed. Check the event log for exact timing, or open the decision guide for a rule.</li></ol>'+
    '<h4>Reading the timeline</h4><p>Blue tracks the readback. A vertical line marks a matching playback signal. A cross marks a stale one. Stripes show the gap between an interruption and a late signal for that offer.</p><p>Orange starts when the caller speaks. It lasts until the turn closes or the trace ends, including recognition delay. The bar does not measure speech length. Diamonds mark a request or a service result. No audio is involved.</p>'+
    '<h4>Local practice</h4><p>Use the keyboard or tap a control. When an answer has focus, press 1, 2 or 3 to choose. When a call switch has focus, press A or B to switch calls. The slider uses the arrow keys. Close this page or reload to clear the session.</p>'+
    '<p class="dim">Wait, I meant… · Apache 2.0. This reference policy is a design exercise. An event marker cannot prove understanding or authorization.</p>');
};
function eventInfo(e,i){
  const state=states[i];
  const turn=e.turn?.slice(1);
  const what={
    draft:['Request drafted',e.terms],
    offer:['Readback '+e.id?.slice(1)+' starts',question(state.terms)],
    played:['Playback marker', 'Offer '+e.ref?.slice(1)],
    speech:['Caller starts', 'Turn '+turn],
    interim:['Interim words', 'Turn '+turn+' · '+e.text],
    final:['Final words', 'Turn '+turn+' · '+e.text],
    send:['Request sent','Revision '+e.rev+' · '+e.id?.toUpperCase()],
    result:['Service result', e.ref?.toUpperCase()+' · '+e.outcome]
  }[e.kind];
  return '<div class="event"><time>'+seconds(e.at)+' s</time><div><strong>'+esc(what[0])+
    '</strong><span>'+esc(what[1])+'</span>'+(state.ignored?'<span>Ignored · '+esc(state.ignored)+'</span>':'')+'</div></div>';
}
$('eventBtn').onclick=()=>modal('Event log · '+key(),pair().title,
  log().map(eventInfo).join('')+'<p class="dim"><strong>What changed</strong><br>'+esc(pair().change)+'.</p>');
$('guideBtn').onclick=()=>{
  const id=pair().rule;
  const [title,...parts]=articles[id].split('\n\n');
  const cite=proof[id].cite;
  const story=parts.map(s=>s.startsWith('**')?'<h4>'+esc(s.replaceAll('**',''))+'</h4>':'<p>'+esc(s)+'</p>').join('');
  modal('Decision guide · '+key(),title.slice(2),
    story+'<details><summary>Knolo source &amp; receipt</summary><p>The query <em>'+esc(queries[id])+'</em> retrieved this guide. The receipt checks retrieval. The decisions are tested separately.</p>'+
    '<h4>Source</h4><code>skills/'+id+'/SKILL.md</code><h4>Receipt</h4><code>proof/'+id+'.receipt.json</code>'+
    '<h4>Bundle SHA-256</h4><code>'+cite.bundleSha256+'</code><h4>Pack SHA-256</h4><code>'+cite.pack.byteSha256+'</code>'+
    '<h4>State root</h4><code>'+cite.pack.stateRoot+'</code><h4>From the repository</h4><code>node tools/proof.mjs sample '+id+'</code></details>');
};
$('allBtn').onclick=()=>{
  modal('Practice set','All eight cases',
    calls.map((c,i)=>'<button class="row" data-index="'+i+'"><span class="num">'+pad(i+1)+'</span>'+esc(c.title)+
      '<span class="summary">'+(Number(answers.has(key(i,'A')))+Number(answers.has(key(i,'B'))))+' of 2</span>'+icon('arrow')+'</button>').join(''));
  $('body').querySelectorAll('.row').forEach((b,i)=>{
    b.onclick=()=>loadCase(i,answers.has(key(i,'A'))&&!answers.has(key(i,'B'))?'B':'A',true);
  });
};
function report() {
  let rows='', correct=0, dispatches=0;
  calls.forEach((c,i)=>{
    for(const side of ['A','B']){
      const picked=answers.get(key(i,side)), right=picked===c[side].action;
      if(right)correct++;
      if(!right && picked==='once')dispatches++;
      rows+='<button class="row" data-id="'+i+'" data-side="'+side+'"><span class="num">'+key(i,side)+'</span>'+
        esc(c.title)+'<span class="summary">'+(picked?(right?'Correct':'Review'):'Untouched')+'</span>'+icon('arrow')+'</button>';
    }
  });
  const pairs=calls.filter((c,i)=>['A','B'].every(s=>answers.has(key(i,s))));
  const complete=calls.filter((c,i)=>['A','B'].every(s=>answers.get(key(i,s))===c[s].action));
  const paired=pairs.length?complete.length+' of '+pairs.length+' completed pairs fully correct. ':
    'Try both sides of a pair to compare your choices. ';
  modal('Your results','Your first choices',
    '<p>'+correct+' correct in '+answers.size+(answers.size===1?' call tried. ':' calls tried. ')+paired+(dispatches===1?'One unsafe submission.':dispatches+' unsafe submissions.')+' Nothing was sent.</p>'+
    '<p class="dim">Open any call to review it. Reloading the page clears your choices.</p>'+rows);
  $('body').querySelectorAll('.row').forEach(b=>b.onclick=()=>loadCase(Number(b.dataset.id),b.dataset.side,true));
}
$('reportBtn').onclick=report;
document.addEventListener('keydown',e=>{
  if(dlg.open||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target===player)return;
  if(e.target.closest('.toggle')&&['a','b'].includes(e.key.toLowerCase())) {
    const side=e.key.toUpperCase();
    loadCase(index,side);
    $('take'+side).focus({preventScroll:true});
  }
  if(e.target.closest('#answers')&&['1','2','3'].includes(e.key))answer(pair().options[+e.key-1]);
});
loadCase(0,'A');
