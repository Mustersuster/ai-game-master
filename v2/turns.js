// Only the request is saved before the network call. Commit the world and the answer together.
function checkpoint(s,plan){
  const {messages,undo,pending,sheetBefore,...state}=s;
  return {state:structuredClone(state),length:messages.length,plan};
}
function restoreTurn(s){
  const {state,length}=s.undo;
  const copy=structuredClone(state);
  copy.id=s.id;
  copy.char.worldNote=s.char.worldNote;
  copy.messages=s.messages.slice(0,length);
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
function stageTurn(s,plan){
  const draft=plan.regen?restoreTurn(s):structuredClone(s);
  delete draft.pending;
  delete draft.sheetBefore;
  const {regen,id,...action}=plan;
  draft.undo=checkpoint(draft,action);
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
      passage(draft,plan.minutes);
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
    if(plan.start) history.push({role:"user",content:plan.text});
    const fatal=draft.sheet.hp<=0;
    const {text,usage}=fatal ? {text:JSON.stringify({narration:"Сил больше не осталось. Путешествие прервалось.",mood:"danger"})} :
      await callProvider({system:system.content,history,onDelta:partial=>{
        think.textContent=sceneText(extractNarrationPreview(partial))||"Ведущий думает…";
      }});
    const parsed=parseGM(text);
    parsed.narration=sceneText(parsed.narration);
    if(!plan.start && plan.minutes==null){
      const minutes=settings.mechTime?sceneMinutes(plan,parsed,draft):0;
      draft.undo.plan.minutes=minutes;
      // The narrator saw the pre-turn sheet. Preserve the automatic changes when it returns absolute values.
      const {hp,gold}=draft.sheet;
      passage(draft,minutes);
      progressThreat(draft,draft.undo.plan);
      const state=parsed.state;
      if(typeof state?.gold==="number"){
        state.gold+=displayAmount(draft.sheet.gold)-displayAmount(gold);
      }
      if(typeof state?.hp==="number"){
        state.hp=draft.sheet.hp===0?0:state.hp+draft.sheet.hp-hp;
      }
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
  if(!s.undo) return;
  if(s.messages.length>s.undo.end && !confirm("Откатить также покупки, переводы и другие действия после этого хода?")) return;
  const prior=restoreTurn(s);
  prior.updatedAt=Date.now();
  putSave(prior);
  refreshGame(prior);
}
function regenerate(){
  const s=curSave();
  if(s.undo && !s.pending && s.messages.length===s.undo.end) return requestPlan(s,{...s.undo.plan,regen:true});
}
function obstacleKind(text){
  for(const sentence of unquotedScene(text).split(/[.!;\n]/)){
    if(/[?]|(?:уже |был[аи]? |удалось |раньше |вчера |вспомина|рассказыва|обсужда|говорит|не нужно|не надо|обезвреж|открыта|разгадан)/.test(sentence)) continue;
    if(/(?:нужно|предстоит|придется|попробуй|осталось|надо|требуется) (?:подобрать|ввести|разгадать|расшифровать|запомнить|повторить)|(?:замок|панель|дверь|терминал) (?:требует|просит) (?:код|пароль)|путь (?:преграждает|перекрывает) кодовый замок/.test(sentence)) return "sequence";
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
  if(s.sinceMinigame<3||s.challenge) return;
  const prompt=clean(proposal?.task,120);
  const specified=prompt && ["clicks","reaction","sequence"].includes(proposal.type);
  const hint=obstacleKind(response.narration);
  if(!specified && (!hint || Math.random()>=0.5)) return;
  const kind=specified?proposal.type:hint;
  const task=prompt||({sequence:"Запомни порядок сигналов и расшифруй подсказку",reaction:"Успей заметить опасность",clicks:"Разбери препятствие на пути"})[kind];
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
  recordEvent(s,`${c.task} · ${won?"Успех. Ведущий, раскрой подсказку.":"Промах. Покажи осложнение."} ${detail}${prize?" +"+coins(prize):""}`);
}
