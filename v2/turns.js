// Only the request is saved before the network call. Commit the world and the answer together.
function checkpoint(s,plan){
  const {messages,undo,pastTurns,lifePreferences,pending,sheetBefore,...state}=s;
  return {state:structuredClone(state),length:messages.length,plan};
}
// Only the newest checkpoint needs a full world. Older ones store reverse
// changes relative to the next checkpoint, never a second copy of the log.
function undoChanges(before,after){
  const changes=[];
  const array=Array.isArray(before);
  if(array&&before.length>5&&after.length&&before.length===after.length){
    // Capped ledgers often shift by one or more entries per turn.
    const first=JSON.stringify(after[0]);
    const offset=before.findIndex(item=>JSON.stringify(item)===first);
    if(offset>0&&before.slice(offset).every((item,i)=>JSON.stringify(item)===JSON.stringify(after[i]))){
      return {prefix:before.slice(0,offset)};
    }
  }
  for(const key of Object.keys(before)){
    const a=before[key],b=after[key];
    if(Object.hasOwn(after,key)&&a===b) continue;
    if(a&&b&&typeof a==="object"&&typeof b==="object"&&Array.isArray(a)===Array.isArray(b)){
      const nested=undoChanges(a,b);
      if(nested.prefix||nested.length) changes.push([key,null,nested]);
    }else changes.push([key,a]);
  }
  if(array){
    if(before.length!==after.length) changes.push(["length",before.length]);
  }else for(const key of Object.keys(after)) if(!Object.hasOwn(before,key)) changes.push([key]);
  return changes;
}
function rewindChanges(state,changes){
  if(Array.isArray(state)&&Array.isArray(changes.prefix)){
    return changes.prefix.concat(state.slice(0,state.length-changes.prefix.length));
  }
  const out=Array.isArray(state)?state.slice():{...state};
  for(const entry of changes){
    const [key,value,nested]=entry;
    if(typeof key!=="string"||key==="__proto__"||key==="constructor"||key==="prototype") throw Error("Неверная запись хода");
    if(Array.isArray(out)&&(!Number.isSafeInteger(key==="length"?value:+key)||(key==="length"?value:+key)>1000000)) throw Error("Неверный список");
    if(entry.length===1) delete out[key];
    else if(entry.length===2) out[key]=value;
    else if(Object.hasOwn(out,key)) out[key]=rewindChanges(out[key],nested);
    else throw Error("Неверная история");
  }
  return out;
}
function restoreTurn(s,count=1){
  const past=s.pastTurns?.slice()||[];
  let target=s.undo,previous;
  for(let step=0;step<count;step++){
    if(step) target=previous;
    if(!target) throw Error("Нет сохранённого хода");
    previous=undefined;
    if(past.length){
      const {changes,...meta}=past.pop();
      previous={...meta,state:rewindChanges(target.state,changes)};
    }
  }
  const {state,length}=target;
  const copy=structuredClone(state);
  copy.id=s.id;
  if(s.lifePreferences) copy.lifePreferences=s.lifePreferences;
  copy.char.worldNote=s.char.worldNote;
  if(copy.partner) copy.partner.char.worldNote=s.char.worldNote;
  for(const key of ["era","eraByDate","storyPrompt"]) if(Object.hasOwn(s,key)) copy[key]=s[key];
  copy.messages=s.messages.slice(0,length);
  if(previous) copy.undo=previous;
  if(past.length) copy.pastTurns=past;
  return prepareSave(copy);
}
function refreshGame(s){
  activeMoney=s.currency;
  $("gameTitle").textContent=s.char.name+" · "+genreLabel(s.char.genre);
  renderLog(s);
  renderSheet(s);
  const log=$("log");
  log.scrollTop=log.scrollHeight;
}
function requestPlan(s,plan){
  if(busy || s.pending || needsHabit(s)) return;
  s.pending={...plan,id:uid()};
  putSave(s);
  return runPending(s);
}
function beginAdventure(s){
  if(!settings.apiKey || !settings.model){
    appendSys("Чтобы получить первую сцену, укажи ключ и модель в настройках ИИ, затем нажми «Начать историю».");
    return;
  }
  return requestPlan(s,{start:true,text:"Начни приключение с первой сцены согласно настройкам ведущего.",minutes:0});
}
function sendAction(rawText){
  const s=curSave(), raw=rawText.trim(), text=raw.replace(/^!/,"").trim();
  if(!text || !s || busy || s.pending || s.sheet.hp<=0) return;
  const check=requiresRoll(s,raw)?rollCheck(s,text):null;
  $("inAction").value="";
  $("preview").textContent="";
  const minutes=actionDuration(s,text);
  return requestPlan(s,{text,check,minutes});
}
function saveTurnCheckpoint(draft,action){
  const next=checkpoint(draft,action);
  if(draft.undo){
    const {state,...meta}=draft.undo;
    draft.pastTurns??=[];
    draft.pastTurns.push({...meta,changes:undoChanges(state,next.state)});
  }
  draft.undo=next;
}
function stageTurn(s,plan){
  const draft=plan.regen?restoreTurn(s):structuredClone(s);
  delete draft.pending;
  delete draft.sheetBefore;
  const {regen,id,...action}=plan;
  saveTurnCheckpoint(draft,action);
  if(!plan.start){
    const check=plan.check;
    const t=(draft.partner?draft.char.name+" · ":"")+plan.text;
    draft.messages.push({r:"u",t,roll:check?.roll,bonus:check?.bonus,check});
    draft.stats.turns++;
    if(check?.roll===20) draft.stats.crits++;
    if(check?.roll===1) draft.stats.fumbles++;
    delete draft.npcMoment;
    delete draft.challenge;
    delete draft.shop;
    if(plan.minutes!=null){
      passage(draft,plan.minutes,"pending");
      progressThreat(draft,plan);
    }
  }
  return draft;
}
async function runPending(s){
  if(busy || !s.pending) return;
  const plan=s.pending;
  if(!settings.apiKey || !settings.model){
    refreshGame(s);
    appendSys("Выбери модель и укажи ключ в настройках ИИ. Запрос сохранён.");
    return;
  }
  busy=true;
  renderSheet(s);
  renderChoices([]);
  if(!plan.start) appendMsg("user",plan.text+(plan.check?"\n"+rollText(plan.check):""));
  const think=appendMsg("gm thinking","Ведущий думает…");
  let committed=false;
  try{
    const draft=stageTurn(s,plan);
    const action=plan.start?"":plan.text;
    const lead=nextContact(draft,action);
    const [system,...history]=apiMessages(draft,action,lead);
    const prior=draft.undo.state;
    const timing=timeInstruction(plan,clockLabel(prior.minutes,prior.calendar));
    if(settings.provider==="groq"&&timing){
      const minutes=plan.minutes==null?"Оцени фактическое время действия и добавь elapsedMinutes в JSON.":"Уже прошло "+plan.minutes+" мин.";
      system.content=minutes+"\n"+system.content;
    }else system.content+=timing;
    if(!plan.start&&leaveRequest(plan.text)) system.content="Срок освобождения не перематывает часы. Укажи только время оформления в elapsedMinutes.\n"+system.content;
    if(plan.start) history.push({role:"user",content:plan.text});
    const fatal=draft.sheet.hp<=0;
    const {text,usage}=fatal ? {text:JSON.stringify({narration:"Сил больше не осталось. Путешествие прервалось.",mood:"danger"})} :
      await callProvider({system:system.content,history,onDelta:partial=>{
        think.textContent=sceneText(cleanStoryText(extractNarrationPreview(partial)))||"Ведущий думает…";
      }});
    const parsed=parseGM(text);
    cleanScene(parsed);
    if(!plan.start && plan.minutes==null){
      const minutes=settings.mechTime?sceneMinutes(plan,parsed,draft):0;
      draft.undo.plan.minutes=minutes;
      // The narrator saw the pre-turn sheet. Preserve the automatic changes when it returns absolute values.
      const {hp,gold}=draft.sheet;
      passage(draft,minutes,"pending");
      progressThreat(draft,draft.undo.plan);
      const state=parsed.state;
      if(typeof state?.gold==="number"){
        state.gold+=displayAmount(draft.sheet.gold)-displayAmount(gold);
      }
      if(typeof state?.hp==="number"){
        state.hp=draft.sheet.hp===0?0:state.hp+draft.sheet.hp-hp;
      }
    }
    if(!plan.start){
      const elapsed=draft.minutes-prior.minutes;
      applyLeaveRequest(draft,plan,parsed,elapsed);
      lifeElapsed(draft,elapsed,sceneActivity(plan,parsed));
    }
    const gm={r:"g",t:parsed.narration,c:parsed.choices,mood:parsed.mood,usage};
    rememberScene(gm,parsed.state?.memory);
    if(!plan.start && settings.mechTime){
      gm.timeLabel="Прошло "+durationLabel(draft.minutes-prior.minutes)+" · "+clockLabel(draft.minutes,draft.calendar);
    }
    draft.messages.push(gm);
    const intakeHp=draft.sheet.hp;
    const portions=plan.start?[]:reserveIntake(draft,plan.text,parsed);
    applyGMState(draft,parsed.state);
    const home=currentHome(draft.sheet.life);
    if(lifeOn("housing")&&lifeOn("narrate")&&home?.temporary&&home.term&&!home.ready&&parsed.state?.life?.endStay===true){
      home.ready=true;
      draft.messages.push({r:"s",t:"Условие выезда выполнено · "+home.term+". В разделе «Жизнь → Жильё» можно завершить проживание или остаться."});
    }
    const proposed=parsed.state?.life?.plan;
    if(lifeOn("agenda")&&lifeOn("narrate")&&clean(proposed?.name)&&Number.isInteger(proposed.inMinutes)&&proposed.inMinutes>=0&&proposed.inMinutes<=525600){
      const name=clean(proposed.name,100);
      if(!draft.sheet.life.offer&&!draft.sheet.life.events.some(e=>sameName(e.name,name))){
        draft.sheet.life.offer={name,start:lifeNow(draft)+proposed.inMinutes,duration:amount(proposed.duration,1440)||60};
        draft.messages.push({r:"s",t:"Встреча · "+name+" · подтверди в разделе «Жизнь → Планы»."});
      }
    }
    applySceneIntake(draft,portions,intakeHp);
    if(!plan.start) applyStress(draft,plan,parsed.state?.stress,prior.sheet.hp);
    planScene(draft,parsed);
    settleConflict(draft,prior.conflict,parsed);
    contactInitiative(draft,lead,parsed);
    await maybeSummarize(draft);
    const latest=getSave(s.id);
    if(latest?.pending?.id!==plan.id || latest.revision!==s.revision) throw Error("Партия изменилась в другой вкладке. Открой её снова.");
    draft.updatedAt=Date.now();
    draft.undo.end=draft.messages.length;
    putSave(draft);
    committed=true;
  }catch(err){
    think.remove();
    appendMsg("err","⚠ "+humanizeError(err));
  }finally{
    busy=false;
    const latest=curSave();
    if(latest && committed){
      refreshGame(latest);
      const gm=latest.messages.findLast(m=>m.r==="g");
      setMusicMood(gm?.mood);
      if(needsHabit(latest)) showHabitChoice();
      else if(latest.challenge && latest.sheet.hp>0) showChallenge();
    }else if(latest) renderSheet(latest);
  }
}
function undoTurn(){
  const s=curSave();
  if(busy) return;
  if(s.pending){
    if(!s.pending.start && !s.pending.regen) $("inAction").value=s.pending.text;
    delete s.pending;
    putSave(s);
    refreshGame(s);
    return;
  }
  if(!s.undo||!lifeOn("undo")) return;
  if(s.messages.length>s.undo.end && !confirm("Откатить также покупки, переводы и другие действия после этого хода?")) return;
  rewindTo(s,1);
}
function rewindTo(s,count){
  if(busy||s.pending||curSave()?.revision!==s.revision) return;
  let prior;
  try{prior=restoreTurn(s,count);}
  catch{
    alert("Не удалось прочитать историю ходов. Текущая партия не изменена.");
    return;
  }
  prior.updatedAt=Date.now();
  putSave(prior);
  $("preview").textContent="";
  refreshGame(prior);
  setMusicMood(prior.messages.findLast(m=>m.r==="g")?.mood);
  if(needsHabit(prior)) showHabitChoice();
}
function showTurnHistory(){
  const s=curSave();
  if(!s?.undo||busy||s.pending||!lifeOn("undo")||!lifeOn("history")) return;
  const turns=[s.undo,...(s.pastTurns||[]).slice().reverse()];
  openOverlay("Вернуться к ходу");
  const body=$("ovBody");
  const label=document.createElement("label");
  label.textContent="Какой ход отменить вместе со всеми последующими?";
  const select=document.createElement("select");
  select.id="rewindTarget";
  let n=s.stats.turns;
  for(const [i,turn] of turns.entries()){
    const text=turn.plan.start?"До первой сцены":n--+" · "+turn.plan.text;
    select.add(new Option(text.slice(0,100),String(i+1)));
  }
  label.append(select);
  body.append(label);
  const detail=document.createElement("p");
  detail.className="rewindDetail";
  body.append(detail);
  const hint=document.createElement("p");
  hint.className="hint";
  hint.textContent="Вместе с ходами отменятся покупки, переводы и другие изменения после выбранной точки."+
    (n>0?" Более ранние ходы записаны без состояния мира. Их нельзя отменить.":"");
  body.append(hint);
  const apply=makeButton(body,"Вернуться",()=>{
    const count=Number(select.value);
    if(!confirm("Отменить выбранные ходы ("+count+") и все изменения после них? Вернуть эту ветку уже не получится.")) return;
    closeOverlay();
    rewindTo(s,count);
  },"btn warn");
  select.onchange=()=>{
    const turn=turns[select.selectedIndex];
    detail.textContent=turn.plan.start?"Начало приключения":turn.plan.text;
    apply.textContent="Отменить ходов · "+select.value;
  };
  select.onchange();
  makeButton(body,"Назад",closeOverlay);
}
function regenerate(){
  const s=curSave();
  if(s.undo && !s.undo.plan?.local && !s.pending && s.messages.length===s.undo.end) return requestPlan(s,{...s.undo.plan,regen:true});
}
function obstacleKind(text){
  for(const sentence of unquotedScene(text).split(/[.!;\n]/)){
    if(/[?]|(?:уже |был[аи]? |удалось |раньше |вчера |вспомина|рассказыва|обсужда|говорит|не нужно|не надо|обезвреж|открыта|разгадан)/.test(sentence)) continue;
    if(/(?:нужно|предстоит|придется|попробуй|осталось|надо|требуется) (?:подобрать|ввести|разгадать|расшифровать) (?:\S+ )?(?:код|шифр)|(?:путь|проход|вход) (?:преграждает|перекрывает) кодовый замок|замок требует код/.test(sentence)) return "cipher";
    if(/(?:нужно|предстоит|придется|попробуй|осталось|надо|требуется) (?:незаметно )?(?:обойти |пройти мимо |проскользнуть мимо |прокрасться мимо |скрыться от )(?:\S+ )?(?:патрул|страж|охран|дозор|часов)/.test(sentence)) return "stealth";
    if(/(?:нужно|предстоит|придется|попробуй|осталось|надо|требуется) (?:подобрать|ввести|разгадать|расшифровать|запомнить|повторить)|(?:замок|панель|дверь|терминал) (?:требует|просит) (?:код|пароль)/.test(sentence)) return "sequence";
    if(/(?:сработала|срабатывает) ловушка|(?:мост|пол|потолок) (?:рушится|обваливается|проваливается)|(?:успей|нужно|надо) (?:уклониться|отскочить|поймать)/.test(sentence)) return "reaction";
    if(/(?:путь|проход|вход) (?:преграждает|перекрывает|перекрыт|завален)|(?:нужно|предстоит|придется|попробуй|надо) (?:разобрать завал|сдвинуть|поднять решетку|выбить дверь|отжать)/.test(sentence)) return "clicks";
  }
  return null;
}
function planScene(s,response){
  const shop=response.shop;
  const type=Object.hasOwn(SHOP_TYPES,shop?.type)?shop.type:shopSceneType(response.narration);
  if(type) s.shop={type,merchant:clean(shop?.merchant,40)};
  if(!settings.miniGames || !s.sheet.hp) return;
  s.sinceMinigame++;
  const proposal=response.minigame;
  if(s.sinceMinigame<3||s.challenge||s.conflict?.duel&&lifeOn("tactics")) return;
  const prompt=clean(proposal?.task,120);
  const specified=prompt && ["clicks","reaction","sequence","cipher","stealth"].includes(proposal.type);
  const hint=obstacleKind(response.narration);
  if(!specified && (!hint || Math.random()>=0.5)) return;
  const kind=specified?proposal.type:hint;
  const task=prompt||({cipher:"Подбери трёхзначный код",stealth:"Проберись мимо дозора",sequence:"Запомни порядок сигналов и расшифруй подсказку",reaction:"Успей заметить опасность",clicks:"Разбери препятствие на пути"})[kind];
  s.challenge={id:uid(),type:kind,task};
  s.sinceMinigame=0;
}
function trialPrize(){
  return settings.miniRewards!==false?10:0;
}
function showChallenge(){
  const c=curSave().challenge;
  if(!c || !settings.miniGames) return;
  openOverlay("Испытание сцены");
  const body=$("ovBody");
  const prize=trialPrize();
  const risk=curSave().threat?" Успех снижает угрозу на 1, промах повышает на 1.":" При промахе ведущий добавит осложнение.";
  body.innerHTML=`<h2>${esc(c.task)}</h2><p>За успех — подсказка${prize?" и "+esc(coins(prize)):""}.${risk} Пропуск без последствий.</p>`;
  makeButton(body,"Сыграть",()=>openMiniGame(c),"btn warn");
  if(diceModeNow()!=="off") makeButton(body,"Бросить d20",()=>{
    const s=curSave(), check=rollCheck(s,c.task);
    finishChallenge(c,check.outcome.includes("успех"),rollText(check),true);
  });
  makeButton(body,"Пропустить",()=>finishChallenge(c,null));
}
function finishChallenge(c,won,detail="",rolled=false){
  const s=curSave();
  if(!c || s?.challenge?.id!==c.id) return;
  closeOverlay();
  delete s.challenge;
  if(rolled&&stressActive(s)) delete s.sheet.habitPenalty;
  if(won===null){
    putSave(s);
    renderSheet(s);
    return;
  }
  if(s.threat){
    s.threat.level=Math.max(0,s.threat.level+(won?-1:1));
    if(s.threat.level>=4){
      detail+=" "+s.threat.consequence;
      delete s.threat;
    }
  }
  const prize=won?trialPrize():0;
  s.sheet.gold+=prize;
  s.stats.goldEarned+=prize;
  recordEvent(s,`${c.task} · ${won?"Успех":"Неудача"} · ${detail}${prize?" +"+coins(prize):""}`,{trial:won?"win":"loss"});
}
