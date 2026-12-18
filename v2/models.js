// V2.9. Bound the request, never the save. Keep the current action outside the
// history budget: passage() can append many automatic payments after it.
const storyModes={
  fast:{label:"Экономный",limit:6000,system:3600,hint:"Короткая справка и ближайшие реплики. Для медленных моделей и небольших лимитов."},
  balanced:{label:"Сбалансированный",limit:18000,system:9200,hint:"Текущая сцена, связанные события и правила активных механик."},
  full:{label:"Максимальный",limit:48000,system:20500,hint:"Больше дословной истории и подробностей мира. Запрос может стоить дороже и идти дольше."}
};
function storyMode(){
  return Object.hasOwn(storyModes,settings.storyMode)?settings.storyMode:"balanced";
}
function requestBudget(strict){
  const mode=storyMode(),profile=storyModes[mode],groq=settings.provider==="groq";
  // Preserve the previous conservative envelope on Groq, in UTF-8 bytes after 413.
  const encoder=strict?new TextEncoder():null;
  const cost=strict?t=>encoder.encode(t).length:groq?t=>t.replace(/[^\u0000-\u052f]/g,"xxx").length:t=>t.length;
  return {cost,strict,small:strict||groq||mode==="fast",full:!strict&&!groq&&mode==="full",
    limit:strict?6100:groq?Math.min(profile.limit,9000):profile.limit,
    system:strict?3700:groq?Math.min(profile.system,5400):profile.system};
}
function excerpt(text,size){
  const t=String(text??"").trim();
  if(t.length<=size) return t;
  if(size<2) return "";
  return t.slice(0,size-1).replace(/[\uD800-\uDBFF]$/,"").trimEnd()+"…";
}
function playerLine(m){
  let text=m.t;
  if(m.check) text+="\n[Итог проверки "+rollText(m.check)+"]";
  else if(m.roll!=null) text+="\n[d20 "+m.roll+" · итог "+(m.roll+(m.bonus||0))+"]";
  return text;
}
function recentDialogue(save,end,remaining,budget){
  const {cost,small}=budget,rows=[];
  let notices=0;
  for(let i=end-1;i>=save.contextStart&&remaining>30;i--){
    const m=save.messages[i];
    if(!m.t) continue;
    let content;
    if(m.r==="s"){
      if(!m.local&&!m.trial&&++notices>(small?2:5)) continue;
      content="[Уже учтено игрой · "+excerpt(m.t,260)+"]";
    }else if(m.r==="u") content=playerLine(m);
    else{
      // Legacy raw JSON also contains hidden fields and outdated inventory totals.
      content=m.t+(m.timeLabel?"\n["+m.timeLabel+"]":"");
    }
    const size=cost(content);
    const shortened=size>remaining;
    if(shortened){
      if(m.r==="s") continue;
      if(remaining<160) break;
      // Keep the end of the last reply (often a question) intact.
      const chars=Math.floor((remaining-4)*content.length/size);
      content="…"+content.slice(-chars).replace(/^[\uDC00-\uDFFF]/,"");
      while(content&&cost(content)>remaining) content=content.slice(10).replace(/^[\uDC00-\uDFFF]/,"");
    }
    if(content) rows.unshift({role:m.r==="g"?"assistant":"user",content});
    remaining-=cost(content)+12;
    if(shortened) break;
  }
  return rows;
}
function sceneCore(s){
  const sh=s.sheet,c=s.char,era=selectedEra(activeEra(s));
  const fields=["Герой "+excerpt(c.name,60),excerpt(c.role,60),excerpt(s.location,80),
    clockLabel(s.minutes,s.calendar),era?.name,settings.mechTime===false?"часы остановлены":"",
    "HP "+sh.hp+"/"+sh.maxHp,"деньги "+coins(sh.gold)];
  if(settings.mechSatiety!==false) fields.push("сытость "+sh.satiety);
  if(settings.mechThirst!==false) fields.push("вода "+sh.thirst);
  if(settings.mechDrunk!==false) fields.push("опьянение "+sh.drunk);
  if(stressActive(s)) fields.push("стресс "+sh.stress+"/300");
  if(s.partner) fields.push("напарник "+excerpt(s.partner.char.name,50));
  if(s.conflict) fields.push("конфликт "+excerpt(s.conflict.name,70)+" "+(s.conflict.hp??""));
  if(s.threat) fields.push("угроза "+excerpt(s.threat.name,60)+" "+s.threat.level+"/4");
  if(s.deadline&&settings.mechTime) fields.push("до парома "+(s.deadline-s.minutes)+" мин");
  return fields.filter(Boolean).join(" · ");
}
function sceneTopics(s,action){
  const recent=s.messages.findLast(m=>m.r==="g")?.t||"";
  const text=(action+" "+recent.slice(-360)).toLowerCase();
  return {
    finance:/бизнес|финанс|компани|банк|фирм|братств|сотрудник|зарплат|плат[иёж]|аренд|бюджет|казн|счёт|счет|доход|предприят/.test(text)||s.accounts.some(a=>text.includes(a.name.toLowerCase())),
    food:/выпи|пью|пил[аи]? |завтрак|ужин|обед|съе|(?:^|\s)ем(?:\s|$)|ед[ау]|перекус|голод|жажд|вод[уы]|кафе/.test(text),
    life:/сон|сплю|спать|посп|отдых|работ|уч[еуё]|урок|школ|экзамен|квартир|домой|жиль|больничн/.test(text),
    shop:/магазин|лавк|рынок|куп[ил]|покуп|прода|торг|прилав|кузниц|таверн/.test(text)
  };
}
// Sections are packed by priority. Drop a lower priority instruction as a whole
// rather than cutting off a rule, a JSON schema or a private note mid-sentence.
function turnInstructions(s,action,lead,budget,limit,timing,events){
  const {strict,small,full,cost}=budget,sh=s.sheet,c=s.char;
  const parts=[];
  let left=limit;
  function add(text){
    if(!text) return;
    const size=cost(text)+1;
    if(size<=left){parts.push(text);left-=size;return true;}
    return false;
  }
  const lang=c.lang==="en"?"английском":"русском";
  add('Веди RPG на '+lang+'. Только JSON, начни с прозы {"narration":"…","choices":[],"mood":"calm","state":{}}. Не решай за героя. Учитывай год и итог броска. Без команд, примеси других языков и разглашения тайн.');
  if(settings.censorship==="full"){
    add("Во всех видимых текстах исключи ругань, сексуальные намёки и описания жестокости. Пропускай интимные сцены. О конфликтах сообщай только итог без описания травм.");
  }else if(settings.censorship==="partial"){
    add("Во всех видимых текстах заменяй мат мягкими словами. Подробности насилия и интимных сцен оставляй за кадром. Сохраняй смысл и последствия событий.");
  }
  add(sceneCore(s))||add("Герой "+excerpt(c.name,50));
  add(timing);
  const focus=memorySelection(s,action,small,lead);
  const topics=sceneTopics(s,action);
  const noteSize=strict?125:small?310:full?2600:900;
  const world=c.customWorld||genreSetting(s)||"";
  const style=narratorValue("style");
  const pref=(key)=>narratorFields[key][1][narratorValue(key)][1];
  const styleLine=style==="classic"?"Во втором лице, настоящее время, 2–3 абзаца. Реплики в «ёлочках». Без даты и итогового вопроса.":pref("style")+" "+pref("person")+" "+pref("length");
  const basic=styleLine+" Подсказок "+pref("choices")+".";
  if(strict) add(basic);
  else add(narratorRules(small))||add(basic);
  const needs=settings.mechSatiety!==false||settings.mechThirst!==false||settings.mechDrunk!==false;
  const intake=needs?"Только за еду и питьё героя state.intake:{food:meal|snack,drink:true,foodItem,drinkItem}. Item — из инвентаря или external для угощения. При срыве false. Расход и лечение учтёт игра.":"";
  if(topics.food) add(intake);
  add("В state hp и gold — новые значения, addItem/removeItem — название. Деньги в "+s.currency.code+". Начисления, платежи и награды уже проводит игра.");
  if(settings.mechNPC!==false) add(strict?"state.npc:{name,event,promise,goal,trustDelta}.":"state.npc или state.npcs[]: name,role,event,promise,goal,nextStep,goalStatus(active/done/failed),trustDelta,respectDelta,fearDelta (±1…15 за поступок). secret только ведущему, clue — улика, reveal:true при раскрытии.");
  add("Мир · "+excerpt(world,strict?90:small?230:850)+" · "+(TONE_TEXT[c.tone]||TONE_TEXT.standard)+" "+(DIFF_TEXT[c.difficulty]||DIFF_TEXT.standard));
  if(focus.manual) add("Поправки игрока важнее прежних сведений · "+excerpt(focus.manual,strict?130:small?270:900));
  const cast=focus.npc;
  if(cast) add("Знакомый · доверие/уважение/страх · "+excerpt(cast,strict?165:small?320:620));
  if(s.storyPrompt) add("Приоритет для этой партии · "+excerpt(s.storyPrompt,noteSize));
  if(c.worldNote) add("Мир партии · "+excerpt(c.worldNote,noteSize));
  if(c.opening&&!s.messages.some(m=>m.r==="g")) add("Начало · "+excerpt(c.opening,noteSize));
  if(events) add("После действия игра уже учла · "+excerpt(events,strict?120:small?300:660));
  if(!strict) add(writingAdvice(s));
  if(!strict) add(eraInstructions(s));
  const life=lifeSummary(s,!full);
  if(topics.life) add(life);
  const accountRule="Новая организация state.account:{name,type,activity,description,leader,revenue,expenses,members:[{name,rate}]}. Ставки за час. Не меняй личный кошелёк за организацию.";
  function describeAccounts(){
    if(!s.accounts.length) return;
    const accounts=[...s.accounts].sort((a,b)=>focus.score(b.name)-focus.score(a.name));
    add("Организации · "+excerpt(accounts.map(a=>[a.name,"глава "+(a.leader||"совет"),coins(a.balance),"штат "+headcount(a),a.activity,a.description].filter(Boolean).join(", ")).join(" | "),small?260:900));
  }
  if(topics.finance){describeAccounts();add(accountRule);}
  const detail=expansionNotes(s,!full);
  if(detail) add(excerpt(detail,strict?125:small?390:1300));
  if(focus.pins) add("Закреплено · "+excerpt(focus.pins,strict?100:small?230:1100));
  if(focus.facts) add("Факты · "+excerpt(focus.facts,strict?130:small?300:1150));
  if(!small) add(languageRules(c.lang));
  if(settings.customPrompt) add("Общие указания · "+excerpt(settings.customPrompt,noteSize));
  if(settings.worldExtra) add("Устройство мира · "+excerpt(settings.worldExtra,noteSize));
  if(s.partner) add("Действует "+c.name+". Отдельные кошельки и рюкзаки. Напарник "+s.partner.char.name+" · "+s.partner.char.role);
  if(lead) add(excerpt(lead.name,50)+" может проявить инициативу по цели или обещанию (state.npc.initiative). Учитывай расстояние и связь.");
  const traits=traitNames(c);
  if(c.trait||traits) add("Характер · "+[traits,excerpt(c.trait,180)].filter(Boolean).join(", "));
  if(focus.history) add("Из прошлых встреч · "+excerpt(focus.history,strict?120:small?240:780));
  if(settings.summarize&&s.recap?.length) add("Из прошлых ходов · "+excerpt(s.recap.slice(small?-2:-6).join(" | "),small?240:880));
  if(s.summary) add("Предыстория · "+excerpt(s.summary,small?300:full?1700:660));
  if(focus.secrets) add("Тайно для ведущего, не раскрывай · "+excerpt(focus.secrets,small?190:750));
  if(s.conflict||s.threat) add("Противостояние · "+excerpt([s.conflict?.goal,s.conflict?.danger,s.threat?.consequence].filter(Boolean).join(", "),280));
  const inventory="Вещи · "+excerpt(sh.inventory.join(", ")||"нет",small?180:full?1400:550)+" · надето "+excerpt(Object.values(worn(s)).map(g=>g.name).join(", ")||"нет",180);
  add(inventory);
  if(!topics.food) add(full&&needs?intakeRules():intake);
  if(settings.mechMap!==false) add("Переход · state.place, travelMinutes и risk. "+(c.mapId==="routes"?"Вымышленные места.":excerpt(MAPS.find(m=>m.id===c.mapId)?.label,70)));
  if(settings.mechQuests!==false){
    const active=s.quests.filter(q=>q.status==="active").sort((a,b)=>focus.score(b.title)-focus.score(a.title));
    if(active.length) add("Активные задания · "+excerpt(active.map(q=>[q.title,q.goal,q.step,q.alternative].filter(Boolean).join(" / ")).join(" | "),small?200:full?1550:600));
    add("Принятое задание state.addQuest:{title,goal,step,alternative,rewardGold,rewardItem}. state.updateQuest:{title,step,status:active|done|failed}. Награду исключи из gold и addItem.");
  }
  if(!topics.finance){
    describeAccounts();
    if(!small) add(accountRule);
  }
  if(settings.mechBills&&settings.aiBills!=="off") add("Только новый регулярный расход state.expense:{name,payer,period:hour|day|week|month,amount}.");
  if(stressActive(s)){
    if(!full||!add(personalityRules(s))) add("Значимое решение state.stress:{kind:against|aligned|shock|relief,trait:ID,reason}. ID "+c.traits.join(", ")+" · увлечение "+c.hobby+".");
  }
  if(!topics.life) add(life);
  if(focus.others) add("Другие знакомые · "+excerpt(focus.others,small?330:full?3800:1050));
  if(settings.mechSkills!==false) add("Навыки "+JSON.stringify(sh.stats)+". Рост за практику state.statsDelta от 0.1 до 1 по навыку.");
  add("Противостояние state.conflict:{name,goal,hp,danger,kind:battle|debate|chase}, после завершения conflict:null. Угроза state.threat:{name,consequence}.");
  if(settings.miniGames&&s.sinceMinigame>=2&&!s.conflict?.duel) add("Только новое препятствие minigame:{type:clicks|reaction|sequence|cipher|stealth,task}. cipher для замка, stealth для дозора.");
  if(topics.shop||!small) add("Только у прилавка shop:{merchant,type:grocery|weapon|magic|inn|market|smithy|tech|clothes|jewelry}.");
  add("Находка state.addGear:{name,slot:weapon|armor|accessory,bonus:1…7}. Выбери mood из calm, explore, tense, battle, mystery, horror, humor, triumph, danger.");
  if(full) add(worldRules(s));
  return parts.join("\n");
}
function apiMessages(s,action="",lead=null,plan=null,strict=false){
  const budget=requestBudget(strict);
  const before=plan?s.undo.length:s.messages.length;
  const index=plan?before:s.messages.findLastIndex(m=>m.r==="u"&&m.t===action);
  const current=plan?.start?plan.text:index>=0?playerLine(s.messages[index]):action;
  const events=index>=0&&!plan?.start?s.messages.slice(index+1).filter(m=>m.r==="s").map(m=>m.t).join(" | "):"";
  const available=budget.limit-budget.cost(current)-24;
  const minimum=["full","partial"].includes(settings.censorship)?1000:650;
  if(available<minimum) throw Error("Действие слишком длинное для лимита этой модели. Оно сохранено целиком. Сократи текст или смени модель.");
  const prev=plan?s.undo.state:s;
  let timing=plan?timeInstruction(plan,clockLabel(prev.minutes,prev.calendar)):"";
  if(timing&&budget.small) timing=plan.minutes==null?"Верни elapsedMinutes по факту, не за обещание.":"Уже прошло "+plan.minutes+" мин.";
  if(plan&&!plan.start&&leaveRequest(plan.text)) timing+=" Срок отсутствия не перематывает часы.";
  const system=turnInstructions(s,action,lead,budget,Math.min(budget.system,available),timing,events);
  const history=recentDialogue(s,index>=0?index:before,available-budget.cost(system),budget);
  const msgs=[{role:"system",content:system},...history];
  if(current) msgs.push({role:"user",content:current});
  return msgs;
}
