// NPCs have one shared story and a separate relationship with each playable hero.
const bondLabels={trust:"Доверие",respect:"Уважение",fear:"Страх"};
const bondDefaults={friend:[75,65,5],neutral:[50,50,0],enemy:[15,30,35]};
const attitudeLabels={friend:"Друг",neutral:"Нейтрал",enemy:"Враг"};
const goalLabels={active:"Цель",done:"Достигнуто",failed:"Не удалось"};
const initiativeLabels={normal:"По ситуации",often:"Чаще",off:"Только в ответ"};
const boundedScore=(v,min=0,max=100)=>Math.min(max,Math.max(min,Math.round(v)));
function opinion(b){
  if(b.trust<=30) return "enemy";
  return b.trust>=65 && b.respect>=40 && b.fear<70?"friend":"neutral";
}
function contactBond(s,n){
  const hero=s.char.name;
  if(!Array.isArray(n.bonds)) n.bonds=[];
  let b=n.bonds.find(row=>row?.hero===hero);
  if(!b){
    // Import a classic friend/enemy tag once. A new partner starts neutral.
    const legacy=!n.bonds.length&&Object.hasOwn(bondDefaults,n.attitude);
    const [trust,respect,fear]=bondDefaults[legacy?n.attitude:"neutral"];
    b={hero,trust,respect,fear};
    n.bonds.push(b);
  }
  for(const [i,key] of Object.keys(bondLabels).entries()){
    b[key]=Number.isFinite(b[key])?boundedScore(b[key]):bondDefaults.neutral[i];
  }
  return b;
}
function prepareContact(s,n){
  n.id??=uid();
  n.attitude=opinion(contactBond(s,n));
  n.metTurn??=s.stats.turns;
  if(!Object.hasOwn(initiativeLabels,n.initiativeMode)) n.initiativeMode="normal";
  if(!Object.hasOwn(goalLabels,n.goalStatus)) n.goalStatus="active";
  if(!Array.isArray(n.journal)) n.journal=[];
  if(!Array.isArray(n.discoveries)) n.discoveries=[];
}
function rememberContact(s,n,text){
  if(!text) return;
  const turn=s.stats.turns;
  if(n.journal.some(e=>e.turn===turn&&e.text===text&&e.hero===s.char.name)) return;
  n.journal.push({turn,hero:s.char.name,text});
  if(n.journal.length>12) n.journal.shift();
}
function contactRows(st){
  return [st?.npc,...(Array.isArray(st?.npcs)?st.npcs:[])].filter(raw=>raw&&typeof raw==="object").slice(0,12);
}
function matchContact(s,raw){
  return (raw.id && s.npcs.find(n=>n.id===raw.id))||s.npcs.find(n=>sameName(n.name,clean(raw.name,40)));
}
// Some models copy their private note into a public field in the same reply.
function publicContactText(n,value,limit){
  const text=clean(value,limit);
  if(n.secret && intakeWords(value).includes(intakeWords(n.secret))) return "";
  return text;
}
function changeBond(s,n,raw){
  const b=contactBond(s,n), before={...b}, changes=[];
  const keys=Object.keys(bondLabels);
  const explicit=keys.some(k=>Number.isFinite(raw[k+"Delta"]));
  // Old narrators only return attitude. A repeated tag must not reset fine-grained scores.
  if(!explicit && Object.hasOwn(bondDefaults,raw.attitude) && raw.attitude!==opinion(b)){
    [b.trust,b.respect,b.fear]=bondDefaults[raw.attitude];
  }
  for(const key of keys){
    const value=raw[key+"Delta"];
    if(Number.isFinite(value)) b[key]=boundedScore(b[key]+boundedScore(value,-15,15));
    const step=b[key]-before[key];
    if(step) changes.push(bondLabels[key]+" "+(step>0?"+":"")+step);
  }
  n.attitude=opinion(b);
  return changes.join(", ");
}
function updateContacts(s,st){
  if(settings.mechNPC===false) return;
  const handled=new Set();
  for(const raw of contactRows(st)){
    const name=clean(raw.name,40);
    let n=matchContact(s,raw);
    if(!n && name && !sameName(name,s.char.name) && !sameName(name,s.partner?.char?.name)){
      n={id:uid(),name,traits:randomTraits(),attitude:raw.attitude};
      s.npcs.push(n);
    }
    if(!n||handled.has(n.id)) continue;
    handled.add(n.id);
    prepareContact(s,n);
    const notes=[];
    const changes=changeBond(s,n,raw);
    if(changes) notes.push(changes);
    const secret=clean(raw.secret,200);
    if(secret && !n.secret && !n.discoveries.some(t=>sameName(t,secret))) n.secret=secret;
    for(const key of ["role","note","event","promise"]){
      const value=publicContactText(n,raw[key],200);
      if(value || (key==="promise" && raw[key]==="")) n[key]=value;
    }
    const goal=publicContactText(n,raw.goal,140);
    if(goal && !sameName(goal,n.goal)){
      n.goal=goal;
      n.goalStatus="active";
      delete n.nextStep;
      notes.push("Новая цель · "+goal);
    }
    if(n.goal && Object.hasOwn(goalLabels,raw.goalStatus) && raw.goalStatus!==n.goalStatus){
      n.goalStatus=raw.goalStatus;
      notes.push(goalLabels[n.goalStatus]+" · "+n.goal);
      if(n.goalStatus!=="active") delete n.nextStep;
    }
    const step=publicContactText(n,raw.nextStep,140);
    if(n.goalStatus==="active" && step) n.nextStep=step;
    const clue=publicContactText(n,raw.clue,140);
    if(clue) n.clue=clue;
    if(raw.reveal===true && n.secret){
      n.discoveries.push(n.secret);
      delete n.secret;
      delete n.clue;
      notes.push("Тайна раскрыта · "+n.discoveries.at(-1));
    }
    const reason=publicContactText(n,raw.event,150)||publicContactText(n,raw.reason,150);
    if(reason||notes.length) rememberContact(s,n,[reason,...notes].filter(Boolean).join(" · "));
    if(notes.length) s.messages.push({r:"s",t:n.name+" · "+notes.join(" · ")});
    n.lastTurn=s.stats.turns;
  }
}
// Use whole names and common Russian inflections. Never borrow a modifier
// from somebody else in a group or from an unaddressed NPC.
function mentionsContact(text,name){
  const words=unquotedScene(text).match(/[\p{L}\d]+/gu)||[];
  const parts=unquotedScene(name).match(/[\p{L}\d]+/gu)||[];
  if(!parts.length) return false;
  return words.some((_,i)=>parts.every((part,j)=>{
    const word=words[i+j];
    if(!word||word===part) return word===part;
    if(part.length<3) return false;
    const stem=part.replace(/[аяьй]$/,"");
    return word.startsWith(stem)&&/^(?:а|я|у|ю|е|ы|и|ом|ем|ой|ей|ою|ею)$/.test(word.slice(stem.length));
  }));
}
function socialBonus(s,text,add){
  if(settings.mechNPC===false) return;
  const targets=s.npcs.filter(n=>mentionsContact(text,n.name));
  if(targets.length!==1) return;
  const n=targets[0],b=contactBond(s,n);
  if(/запуг|шантажир|угрожаю/i.test(text)){
    add(n.name+" · страх",b.fear>=65?2:b.fear>=35?1:0);
  }else{
    add(n.name+" · доверие",b.trust>=80?2:b.trust>=65?1:b.trust<=20?-2:b.trust<=35?-1:0);
    add(n.name+" · уважение",b.respect>=75?1:b.respect<=25?-1:0);
    if(b.fear>=70) add(n.name+" · страх",-1);
  }
}
function nextContact(s,text){
  if(!text||settings.mechNPC===false||settings.npcInitiative===false||s.conflict||s.sheet.hp<=0) return null;
  const turn=s.stats.turns, gap={low:8,medium:5,high:3}[narratorValue("autonomy")];
  if(turn-(s.lastNpcTurn??0)<3 || turn-(s.lastNpcOffer??0)<3) return null;
  const eligible=s.npcs.filter(n=>{
    if(n.initiativeMode==="off"||(!n.promise&&!(n.goal&&n.goalStatus==="active"))) return false;
    const wait=n.initiativeMode==="often"?Math.max(3,gap-2):gap;
    return turn-Math.max(n.metTurn??0,s.lastNpcTurn??0)>=wait;
  });
  const priority=n=>Number(mentionsContact(text,n.name))*1000+(turn-(n.lastOffer??n.metTurn??0));
  return eligible.sort((a,b)=>priority(b)-priority(a))[0]||null;
}
function contactInitiative(s,lead,scene){
  if(!lead||s.conflict||s.sheet.hp<=0||!s.npcs.includes(lead)) return;
  const raw=contactRows(scene.state).find(row=>matchContact(s,row)===lead);
  s.lastNpcOffer=lead.lastOffer=s.stats.turns;
  let action=publicContactText(lead,raw?.initiative,160);
  // A modest in-person prompt is safe only when both the story and the
  // player's action place this contact in the conversation.
  if(!action && !raw && lead.goal && lead.goalStatus==="active" &&
      mentionsContact(scene.narration,lead.name) && mentionsContact(s.undo.plan.text,lead.name) &&
      /говорю|беседую|спрашиваю|разговариваю/.test(actionWords(s.undo.plan.text)) &&
      !/уш[её]л|уходи|ушла|отказ|молчит|погиб|исчез|отсутству|не отвеч|умер|нет на месте/i.test(scene.narration)){
    action="Хочет обсудить свою цель · "+lead.goal;
  }
  if(!action) return;
  s.lastNpcTurn=lead.lastInitiative=s.stats.turns;
  s.npcMoment={id:lead.id,hero:s.char.name,turn:s.stats.turns,action};
  rememberContact(s,lead,"Инициатива · "+action);
  if(!intakeWords(scene.narration).includes(intakeWords(action).replace(/[.!?]$/,""))){
    s.messages.push({r:"s",t:lead.name+" · "+action});
  }
}
function contactContext(s,action,compact,lead,onlyRows=false){
  if(settings.mechNPC===false) return "";
  const lines=[compact?
    "state.npc или npcs[]: name,role,event,promise,goal,nextStep,goalStatus(active/done/failed),trustDelta,respectDelta,fearDelta (±1…15 за поступок). secret только ведущему, clue — улика, reveal:true при раскрытии.":
    "Важных НПС обновляй через state.npc или state.npcs[]. Укажи name и только изменения. role, note, event (поступок и причина реакции), promise (пустая строка после исполнения), goal (известная герою личная цель), nextStep и goalStatus (active/done/failed). Дай знакомым разные цели и собственный голос с учётом характера. Помни обещания и меняй планы после успеха или провала. За значимые поступки героя меняй trustDelta, respectDelta, fearDelta на ±1…5, за переломные до ±15. Шкалы 0…100. Доверие влияет на помощь, уважение на готовность слушать, страх на уступки и избегание. Не меняй отношения за обычное приветствие. Личную тайну запиши только в secret (строка). Герой может получить clue (косвенная улика). Не выдавай тайну в публичных полях, памяти и репликах до сюжетного открытия. При открытии опиши его в сцене и укажи reveal:true. Не подменяй уже заданную тайну."];
  if(lead) lines.push("На этом ходу "+lead.name+" может действовать первым ради цели или обещания. Покажи уместный шаг или его последствия, добавь initiative (видимое действие) в карточку state.npc. Без телепортации и выбора за героя.");
  else lines.push("В этот ход НПС реагируют на героя без отдельной инициативы.");
  const recent=s.messages.slice(-4).map(m=>m.t).join(" ");
  const rank=n=>Number(n===lead)*4+Number(mentionsContact(action,n.name))*8+Number(mentionsContact(recent,n.name))*2;
  const rows=s.npcs.map((n,i)=>({n,i,rank:rank(n)})).sort((a,b)=>b.rank-a.rank||(b.n.lastTurn||0)-(a.n.lastTurn||0)||b.i-a.i);
  if(rows.length) lines.push("НПС · доверие/уважение/страх к "+s.char.name);
  const first=lines.length;
  let budget=compact?740:5200;
  for(const {n} of rows){
    const b=contactBond(s,n);
    const parts=[n.name,n.role,n.attitude,[b.trust,b.respect,b.fear].join("/"),traitNames(n),
      n.promise&&"Обещание "+n.promise,n.goal&&goalLabels[n.goalStatus]+" "+n.goal,n.nextStep,
      n.journal?.filter(row=>row.hero===s.char.name&&row.text!==n.event).at(-1)?.text,
      n.secret&&"Тайно для ведущего "+n.secret,n.clue&&"Улика "+n.clue,
      n.discoveries?.length&&"Раскрыто "+n.discoveries.at(-1),n.event,n.note];
    const line=parts.filter(Boolean).join(" · ").slice(0,Math.min(budget,compact?400:1250));
    lines.push(line);
    budget-=line.length;
    if(budget<70) break;
  }
  return onlyRows?lines.slice(first):lines.join("\n");
}
