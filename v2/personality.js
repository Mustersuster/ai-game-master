// Traits in the same row rule each other out. Save stable IDs, never display names or list positions.
const traitGroups = [
  [
    ["greed","Жадность","int","Тяжело отдавать своё без выгоды."],
    ["generosity","Щедрость","cha","Трудно отказать нуждающемуся."]
  ],[
    ["justice","Справедливость","wis","Мучает наказание невиновных."],
    ["whim","Произвол","cha","Тяготит подчинение чужим правилам."]
  ],[
    ["courage","Храбрость","str","Трудно отступить перед опасностью."],
    ["fear","Трусость","dex","Страшно рисковать собой."]
  ],[
    ["truth","Честность","cha","Ложь близким не даёт покоя."],
    ["deceit","Лживость","dex","Тяжело раскрывать свои уловки."]
  ],[
    ["kindness","Сострадание","wis","Тяжело пройти мимо чужого горя."],
    ["cold","Чёрствость","con","Тяготит забота о чужих чувствах."],
    ["cruelty","Садизм","str","Досадно щадить поверженного соперника."]
  ],[
    ["calm","Спокойствие","wis","Ссоры и вспышки гнева изматывают."],
    ["temper","Вспыльчивость","str","Трудно стерпеть оскорбление."]
  ],[
    ["forgiveness","Незлопамятность","cha","Тяжело сводить старые счёты."],
    ["revenge","Мстительность","str","Обидно оставить предательство без ответа."]
  ],[
    ["trust","Доверчивость","cha","Тяготит слежка за своими."],
    ["suspicion","Подозрительность","wis","Страшно довериться незнакомцу."]
  ],[
    ["ambition","Честолюбие","int","Трудно уступить место во главе."],
    ["content","Довольство","con","Тяготит борьба за власть."]
  ],[
    ["industry","Трудолюбие","con","Трудно бросить дело на полпути."],
    ["sloth","Лень","int","Изматывает долгая работа без отдыха."]
  ],[
    ["outgoing","Общительность","cha","Одиночество быстро утомляет."],
    ["shy","Застенчивость","dex","Тяжело быть в центре внимания."]
  ],[
    ["patience","Терпение","con","Тревожат поспешные решения."],
    ["haste","Нетерпеливость","dex","Утомляет ожидание без дела."]
  ],[
    ["pride","Высокомерие","cha","Унизительно просить об одолжении."],
    ["humility","Скромность","wis","Неловко присваивать общую славу."]
  ],[
    ["resolve","Упрямство","con","Трудно уступить в споре."],
    ["fickle","Переменчивость","dex","Тяготят долгие обязательства."],
    ["odd","Чудаковатость","int","Скучно следовать привычному порядку."]
  ],[
    ["faith","Религиозное рвение","con","Тяжело нарушить обет."],
    ["cynicism","Цинизм","int","Трудно принять что-либо на веру."]
  ],[
    ["restraint","Умеренность","wis","Излишества вызывают сожаление."],
    ["gluttony","Чревоугодие","con","Трудно отказаться от пира."]
  ],[
    ["chaste","Целомудрие","wis","Тяготят мимолётные романы."],
    ["passion","Сладострастие","cha","Трудно отказываться от взаимной страсти."]
  ]
];
const traitsById = new Map();
traitGroups.forEach((row,group)=>{
  for(const [id,name,stat,tension] of row) traitsById.set(id,{id,name,stat,tension,group});
});
function compatibleTraits(values){
  const selected=[];
  if(Array.isArray(values)) for(const id of values){
    const trait=traitsById.get(id);
    if(trait&&!selected.some(t=>t.group===trait.group)) selected.push(trait);
    if(selected.length===3) break;
  }
  return selected;
}
function traitNames(person){
  return compatibleTraits(person.traits).map(t=>t.name).join(", ");
}
function randomTraits(){
  const pool=[...traitsById.values()], chosen=[];
  while(chosen.length<3){
    const next=pickRnd(pool.filter(t=>!chosen.some(other=>other.group===t.group)));
    chosen.push(next);
  }
  return chosen.map(t=>t.id);
}
const stressStages=["Равновесие","Напряжение","Истощение","Кризис"];
const stressLimits=[100,200,300];
const maxStress=stressLimits.at(-1);
const stressWidth=value=>100*value/maxStress+"%";
const pastimes={
  hobby:{name:"Любимое занятие",points:12,time:30},
  talk:{name:"Разговор с психологом",points:28,time:60,cost:10},
  journal:{name:"Вести дневник",points:10,time:10},
  walk:{name:"Гулять на природе",points:18,time:35},
  exercise:{name:"Тренироваться",points:24,time:60},
  spend:{name:"Импульсивные покупки",points:25,cost:15,bad:true},
  sulk:{name:"Замкнуться в себе",points:20,penalty:2,bad:true},
  vent:{name:"Сорваться на окружающих",points:30,penalty:4,bad:true}
};
const habitIds=Object.keys(pastimes).filter(k=>!["hobby","talk"].includes(k));
function preparePersonality({char,sheet}){
  char.traits=compatibleTraits(char.traits).map(t=>t.id);
  char.hobby=clean(char.hobby,60);
  sheet.stress=Number.isFinite(sheet.stress)?Math.max(0,Math.min(maxStress,Math.round(sheet.stress))):0;
  sheet.habits=Array.isArray(sheet.habits)?[...new Set(sheet.habits.filter(k=>habitIds.includes(k)))].slice(0,3):[];
  if(![2,4].includes(sheet.habitPenalty)) delete sheet.habitPenalty;
}
function stageOf(sheet){
  return stressLimits.filter(limit=>sheet.stress>=limit).length;
}
function stressActive(s){
  return settings.mechStress!==false&&s.char.traits.length===3;
}
function needsHabit(s){
  return stressActive(s)&&s.sheet.hp>0&&stageOf(s.sheet)>s.sheet.habits.length;
}
function personalityCheck(s,key,add,text){
  if(settings.mechSkills!==false){
    const decision=clearDecision(s,text);
    for(const t of compatibleTraits(s.char.traits)){
      if(t.stat===key && !(decision?.kind==="against"&&decision.trait===t.id)) add(t.name,1);
    }
  }
  if(!stressActive(s)) return;
  if(key==="wis"||key==="cha") add("Стресс",-stageOf(s.sheet));
  if([2,4].includes(s.sheet.habitPenalty)) add("Привычка",-s.sheet.habitPenalty);
}
function personalityRules(s){
  const traits=compatibleTraits(s.char.traits);
  let rules="";
  if(settings.mechNPC!==false&&s.npcs.some(n=>n.traits?.length)){
    rules+="\nУчитывай характеры НПС в речи, целях и реакции на решения героя. Сохраняй их при следующих встречах.";
  }
  if(s.partner?.char.traits?.length) rules+="\nХарактер напарника "+s.partner.char.name+": "+traitNames(s.partner.char)+".";
  if(!traits.length) return rules;
  rules+="\nХарактер действующего героя: "+traits.map(t=>t.id+" — "+t.name+". "+t.tension).join(" ")+
    " Показывай, чем поступки важны для героя. Выбирает игрок.";
  if(!stressActive(s)) return rules;
  const sh=s.sheet;
  return rules+`
Стресс героя ${sh.stress}/${maxStress}, ${stressStages[stageOf(sh)]}. Пороги стадий: ${stressLimits.join(", ")}. Учитывай настроение в сценах. Любимое занятие: ${s.char.hobby||"не выбрано"}. Привычки: ${sh.habits.map(k=>pastimes[k].name).join(", ")||"нет"}.
За значимый поступок героя на текущем ходу можно дать одно поле state.stress={"kind":"against","trait":"ID черты","reason":"краткая причина"}. against — вопреки черте, aligned — важный выбор по характеру. Для обоих укажи один ID из характера героя. Без trait допустимы shock (тяжёлое потрясение) и relief (любимое занятие, психолог или большое облегчение). Не учитывай намерения, действия НПС, прошлые события и ещё не выбранные варианты. В обычной сцене пропусти поле. Числа, штрафы и выбор привычек ведёт игра.`;
}

// Recognise unambiguous first-person actions and the infinitives used in choice buttons.
// More complex motives, indirect speech and context are left to the narrator.
const obviousChoices=[
  [/^(?:обманываю|обмануть|обманул[аи]?|лгу|вру|соврать|солгать|соврал[аи]?|солгал[аи]?|(?:говорю|сказал[аи]?|сказать|рассказал[аи]?) (?:\S+ ){0,2}(?:неправду|ложь))(?=$|[^\p{L}])/u,"truth","deceit"],
  [/^(?:(?:говорю|сказать|сказал[аи]?) (?:\S+ ){0,2}правду|признаюсь во всем)(?=$|[^\p{L}])/u,"deceit","truth"],
  [/^(?:раздаю|раздать|раздал[аи]?|дарю|дарить|подарил[аи]?|подарить|жертвую|пожертвовать|пожертвовал[аи]?|отдаю|отдать|отдал[аи]?)\s+(?:[\p{L}\d-]+ ){0,6}(?:сбережени[яй]|накоплени[яй]|монет[уыа]?|золото|серебро|деньги|кошелек|зарплату|состояние|богатство|имущество|драгоценности|награду|хлеб|еду|припасы|одежду|кольцо|рубл(?:ь|я|ей)|доллар(?:а|ов)?|евро|милостыню|\d+\s*[₽$€🪙])(?=$|[^\p{L}])/u,"greed","generosity"],
  [/^(оставляю все себе|забираю все себе|присваиваю чужое)/,"generosity","greed"],
  [/^(отступаю|отступить|сбегаю|бегу от опасности)/,"courage","fear"],
  [/^(рискую собой|рискую жизнью|вызываюсь добровольцем на опасн)/,"fear","courage"],
  [/^(прощаю|простить|простил) (обидчика|предателя|врага)/,"revenge","forgiveness"],
  [/^(мщу|решаю отомстить|свожу счеты)/,"forgiveness","revenge"],
  [/^(наказываю|наказать|обвиняю|обвинить) невиновн/,"justice","whim"],
  [/^(оправдываю невиновн|восстанавливаю справедливость)/,"whim","justice"],
  [/^(выступаю|выступить) перед (толпой|публикой)/,"shy","outgoing"],
  [/^(устраиваю скандал|срываюсь на|впадаю в ярость)/,"calm","temper"],
  [/^(сдерживаю гнев|терплю оскорбление)/,"temper","calm"],
  [/^(доверяюсь незнаком|довериться незнаком)/,"suspicion","trust"],
  [/^(слежу за другом|проверяю верность друга)/,"trust","suspicion"],
  [/^(бросаю дело на полпути|бросаю работу на полпути)/,"industry","sloth"],
  [/^(работаю без отдыха|тружусь всю ночь)/,"sloth","industry"],
  [/^(терпеливо жду|жду несколько часов)/,"haste","patience"],
  [/^(хвастаюсь|присваиваю всю славу)/,"humility","pride"],
  [/^(отказываюсь от трона|уступаю власть)/,"ambition","content"],
  [/^(нарушаю обет|отрекаюсь от веры)/,"faith","cynicism"],
  [/^(отказываюсь от пира|пропускаю пир)/,"gluttony","restraint"],
  [/^(прохожу мимо ранен|бросаю друга в беде)/,"kindness","cold"],
  [/^(щажу поверженн|милую врага)/,"cruelty","kindness"]
];
function actionWords(text){
  return text.toLowerCase().replace(/ё/g,"е").trim().replace(/^!\s*/,"").replace(/^я\s+/,"").replace(/\s+/g," ");
}
function uncertainDecision(words){
  return words.includes("?")||/^(?:не |если |хочу |собираюсь |планирую |думаю |спрашиваю |могу ли |вчера |(?:он|она|они) |[«"“])|(?:^| )(?:бы|если)(?: |$)/.test(words);
}
function figurativeGift(words){
  return /^(?:дарю|подар\p{L}+|отда\p{L}+|жертвую|пожертв\p{L}+)\s+[^.,!]{0,45}(?:улыбк|улыба|надежд|внимани|сердце|любовь|собой|временем|жизнью|долг|сдачу|взамен|в обмен)/u.test(words);
}
function clearDecision(s,text){
  if(!s.char.traits.length) return null;
  const words=actionWords(text);
  if(uncertainDecision(words)||figurativeGift(words)) return null;
  for(const [pattern,against,aligned] of obviousChoices){
    if(!pattern.test(words)) continue;
    if(s.char.traits.includes(against)) return {kind:"against",trait:against};
    if(s.char.traits.includes(aligned)) return {kind:"aligned",trait:aligned};
  }
  return null;
}
// Only the committed turn mutates stress. The narrator describes an event, never sets the meter.
function stressEvent(s,text,signal){
  const t=actionWords(text);
  if(["against","aligned"].includes(signal?.kind) && (uncertainDecision(t)||
     (["greed","generosity"].includes(signal.trait)&&figurativeGift(t)))) return null;
  const decision=clearDecision(s,text);
  if(decision && (decision.kind!==signal?.kind||decision.trait!==signal?.trait)) signal=decision;
  const reason=clean(signal?.reason,100);
  const trait=s.char.traits.includes(signal?.trait)?traitsById.get(signal.trait):null;
  if(trait && ["against","aligned"].includes(signal.kind)){
    const against=signal.kind==="against";
    return [against?16:-8,trait.name+" · "+(reason||(against?"вопреки характеру":"в согласии с собой"))];
  }
  if(signal?.kind==="shock") return [12,reason||"Тяжёлое потрясение"];
  if(signal?.kind==="relief") return [-12,reason||"Облегчение"];

  // A few explicit decisions also work with narrators that omit optional JSON fields.
  if(uncertainDecision(t)) return null;
  const hobby=s.char.hobby.toLowerCase().replace(/ё/g,"е");
  if((hobby&&(t===hobby||t.startsWith("занимаюсь "+hobby)))||/^занимаюсь любимым (делом|занятием)/.test(t))
    return [-12,"Любимое занятие"];
  if(/^(сходил[аи]? к психологу|побывал[аи]? у психолога|прош[её]л[аи]? сеанс у психолога|посетил[аи]? психолога)/.test(t))
    return [-12,"Беседа с психологом"];
  return null;
}
function changeStress(sh,delta,reason){
  const before=sh.stress, oldStage=stageOf(sh);
  sh.stress=Math.min(maxStress,Math.max(0,before+delta));
  if(sh.stress===before) return "";
  const value=sh.stress-before;
  const stage=stageOf(sh);
  return "Стресс "+(value>0?"+":"")+value+" · "+reason+" · "+sh.stress+"/"+maxStress+
    (stage===oldStage?"":" · "+stressStages[stage]);
}
function applyStress(s,plan,signal,priorHp){
  if(!stressActive(s)) return;
  const sh=s.sheet;
  if(plan.check) delete sh.habitPenalty;
  let event=stressEvent(s,plan.text,signal);
  if(!event&&sh.hp<priorHp) event=[Math.min(12,3+Math.ceil(priorHp-sh.hp)),"Потеря здоровья"];
  if(!event&&plan.check?.roll===1) event=[8,"Критический провал"];
  if(!event) return;
  const note=changeStress(sh,...event);
  if(note) s.messages.push({r:"s",t:note});
}
function traitPicker(root,initial=[],npc=false){
  let selected=compatibleTraits(initial);
  root.classList.add("traitPicker");
  root.innerHTML=`<div class="traitHeading"><h3>Характер</h3><b aria-live="polite"></b>
    <button type="button" class="iconbtn randomTraits">Случайные 3</button></div>
    <div class="hint">Выбери три черты. Противоположности исключают друг друга.</div>
    <div class="traitSlots"></div>
    <input type="text" class="traitSearch" aria-label="Найти черту характера" placeholder="Найти черту среди ${traitsById.size}…">
    <div class="traitList"></div><div class="traitError" role="alert"></div>`;
  const count=root.querySelector("b"), slots=root.querySelector(".traitSlots"), list=root.querySelector(".traitList");
  const search=root.querySelector("input"), error=root.querySelector(".traitError");
  const buttons=new Map();
  function toggle(t){
    const active=selected.includes(t);
    if(active) selected=selected.filter(x=>x!==t);
    else if(selected.length<3 && !selected.some(x=>x.group===t.group)) selected.push(t);
    update();
  }
  function filter(){
    const query=search.value.trim().toLowerCase().replace(/ё/g,"е");
    let matches=0;
    for(const [t,b] of buttons){
      b.hidden=!t.name.toLowerCase().replace(/ё/g,"е").includes(query);
      if(!b.hidden) matches++;
    }
    list.scrollTop=0;
    error.textContent=matches?"":"Такой черты нет. Попробуй другое название.";
  }
  function update(){
    count.textContent=selected.length+" / 3";
    slots.replaceChildren();
    for(const t of selected){
      const slot=makeButton(slots,t.name+" ×",()=>toggle(t),"traitSlot");
      slot.setAttribute("aria-label","Убрать черту "+t.name);
    }
    for(const [t,b] of buttons){
      const active=selected.includes(t);
      const conflict=selected.find(x=>x.group===t.group && t!==x);
      b.setAttribute("aria-pressed",String(active));
      b.disabled=!!conflict || (!active&&selected.length>=3);
      b.querySelector("small").textContent=conflict?"Несовместимо с «"+conflict.name+"»":t.tension;
    }
    error.textContent="";
  }
  function randomize(){
    selected=compatibleTraits(randomTraits());
    search.value="";
    filter();
    update();
  }
  function validate(){
    if(selected.length===3) return true;
    error.textContent="Для продолжения выбери три черты характера.";
    search.focus({preventScroll:true});
    root.scrollIntoView({block:"center"});
    return false;
  }
  for(const t of traitsById.values()){
    const b=makeButton(list,"",()=>toggle(t),"traitCard");
    b.dataset.trait=t.id;
    b.innerHTML=`<strong>${t.name}</strong>${npc?"":"<span>+1 "+STAT_SHORT[t.stat]+"</span>"}<small></small>`;
    buttons.set(t,b);
  }
  search.oninput=filter;
  root.querySelector(".randomTraits").onclick=randomize;
  update();
  return {randomize,validate,value:()=>selected.map(t=>t.id)};
}
function npcTraitControls(main,n){
  const text=document.createElement("div");
  text.className="traitSummary";
  text.textContent=traitNames(n)||"Характер ещё не выбран";
  main.append(text);
  makeButton(main,n.traits?.length?"Изменить характер":"Выбрать характер",()=>{
    openOverlay(n.name+" · НПС");
    const body=$("ovBody"), root=document.createElement("div");
    body.append(root);
    const editor=traitPicker(root,n.traits,true);
    makeButton(body,"Сохранить характер",()=>{
      if(!editor.validate()) return;
      const s=curSave(), npc=s.npcs.find(x=>x.id===n.id)||s.npcs.find(x=>sameName(x.name,n.name));
      if(npc){
        npc.traits=editor.value();
        recordEvent(s,"Характер НПС · "+npc.name+" · "+traitNames(npc));
      }
      openNPCPanel();
    },"btn");
    makeButton(body,"Отмена",openNPCPanel);
  },"iconbtn npcTraits");
}

function heroTraitControls(body,s){
  if(s.char.traits.length!==3){
    makeButton(body,"Выбрать три черты характера",()=>{
      openOverlay("Характер · "+s.char.name);
      const root=document.createElement("div");
      body.append(root);
      const editor=traitPicker(root,s.char.traits);
      body.insertAdjacentHTML("beforeend",'<label>Любимое занятие <input type="text" maxlength="60" id="heroHobby"></label><p class="hint">Выбор закрепится за героем. Его прежнее описание сохранится.</p>');
      makeButton(body,"Подтвердить выбор",()=>{
        if(!editor.validate()) return;
        const active=curSave();
        active.char.traits=editor.value();
        active.char.hobby=$("heroHobby").value.trim();
        recordEvent(active,"Характер · "+active.char.name+" · "+traitNames(active.char));
        refreshGame(active);
        if(needsHabit(active)) showHabitChoice();
        else showHero();
      },"btn");
    },"iconbtn");
    return;
  }
  const traits=compatibleTraits(s.char.traits);
  const box=document.createElement("div");
  box.className="heroTraits";
  for(const t of traits){
    const bonus=settings.mechSkills===false?"":" · +1 "+STAT_NAMES[t.stat];
    box.insertAdjacentHTML("beforeend",`<div><b>${t.name}${bonus}</b><small>${t.tension}</small></div>`);
  }
  body.append(box);
  if(stressActive(s)) makeButton(body,"Стресс "+s.sheet.stress+"/"+maxStress+" · Отдых и привычки",openStress,"btn");
}
function renderStress(s,locked){
  const button=$("btnStress");
  button.hidden=!stressActive(s);
  button.disabled=locked;
  if(button.hidden) return;
  const level=stageOf(s.sheet);
  button.dataset.stage=level;
  button.textContent="Стресс "+s.sheet.stress+"/"+maxStress+(level?" · "+["","I","II","III"][level]:"");
  button.title=stressStages[level]+" · Отдых и привычки";
  button.style.setProperty("--stress",stressWidth(s.sheet.stress));
}
function stressMeter(s){
  const sh=s.sheet, stage=stageOf(sh);
  return `<div class="stressMeter" data-stage="${stage}">
    <div><b>${stressStages[stage]}</b><span>${sh.stress} / ${maxStress}</span></div>
    <div class="stressTrack"><i style="width:${stressWidth(sh.stress)}"></i></div>
    <div class="stressTicks"><span>0</span>${stressLimits.map(n=>`<span>${n}</span>`).join("")}</div>
    <p>${stage?"Мудрость и харизма · −"+stage+" к проверкам.":"Штрафов за стресс нет."}
    ${sh.habitPenalty?" Следующая проверка · −"+sh.habitPenalty+" из-за привычки.":""}</p></div>`;
}
function pastimeName(id,s){
  if(id==="hobby") return s.char.hobby;
  if(id==="talk"&&s.char.genre==="fantasy") return "Беседа с наставником";
  return pastimes[id].name;
}
function pastimeCard(id,s,parent,choose){
  const item=pastimes[id], sh=s.sheet;
  const label=pastimeName(id,s);
  const details=["−"+item.points+" стресса"];
  if(item.cost) details.push("цена "+coins(item.cost));
  if(item.time&&settings.mechTime) details.push(durationLabel(item.time));
  if(item.penalty) details.push("−"+item.penalty+" к следующей проверке");
  const unavailable=item.cost>sh.gold?"Не хватает денег":item.penalty&&sh.habitPenalty?"Действует штраф":"";
  if(unavailable&&!choose) details.push(unavailable);
  const button=makeButton(parent,"",()=>choose?learnHabit(id):usePastime(id),"pastime");
  button.dataset.activity=id;
  button.disabled=!choose&&(!sh.stress||!!unavailable||!!s.conflict||sh.relaxedTurn===s.stats.turns);
  button.innerHTML=`<strong>${esc(label)}</strong><small>${details.join(" · ")}</small>`;
}
function openStress(){
  const s=curSave();
  if(!s||!stressActive(s)||busy||s.pending||s.sheet.hp<=0) return;
  if(needsHabit(s)) return showHabitChoice();
  openOverlay("Стресс · "+s.char.name);
  const sh=s.sheet, body=$("ovBody");
  body.innerHTML=stressMeter(s)+`<p class="hint">Поступки вопреки характеру дают +16 стресса, важные решения в духе героя снимают 8. При первом достижении 100, 200 и 300 очков выбери по одной привычке.</p>
    <h3>Снять стресс</h3><p class="hint">${s.conflict?"Сначала заверши конфликт.":sh.relaxedTurn===s.stats.turns?"Снова можно будет отдохнуть после следующего хода.":!sh.stress?"Герой спокоен.":"Можно выбрать одно занятие за ход."}</p>
    <div class="pastimes"></div>
    <label for="heroHobby">Любимое занятие</label>
    <div class="hobbyForm"><input type="text" id="heroHobby" maxlength="60" placeholder="Например, рисование"><button type="button" class="iconbtn">Сохранить</button></div>`;
  const box=body.querySelector(".pastimes");
  if(s.char.hobby) pastimeCard("hobby",s,box,false);
  pastimeCard("talk",s,box,false);
  for(const id of sh.habits) pastimeCard(id,s,box,false);
  $("heroHobby").value=s.char.hobby;
  body.querySelector(".hobbyForm button").onclick=()=>{
    const active=curSave(), value=$("heroHobby").value.trim();
    if(value!==active.char.hobby){
      active.char.hobby=value;
      recordEvent(active,value?"Любимое занятие · "+value:"Любимое занятие убрано");
    }
    openStress();
  };
}
function usePastime(id){
  const s=curSave(), sh=s.sheet, item=pastimes[id];
  if(!stressActive(s)||busy||s.pending||sh.hp<=0||s.conflict||needsHabit(s)||!sh.stress||sh.relaxedTurn===s.stats.turns) return;
  if(!["hobby","talk",...sh.habits].includes(id)||item.cost>sh.gold||item.penalty&&sh.habitPenalty) return;
  const title=pastimeName(id,s);
  if(item.cost) sh.gold=precise(sh.gold-item.cost);
  if(item.penalty) sh.habitPenalty=item.penalty;
  sh.relaxedTurn=s.stats.turns;
  passage(s,item.time||0,"fun");
  const note=changeStress(sh,-item.points,title)+(item.cost?" · расход "+coins(item.cost):"")+
    (item.time&&settings.mechTime?" · "+durationLabel(item.time):"");
  recordEvent(s,note);
  refreshGame(s);
  closeOverlay();
}
function showHabitChoice(){
  const s=curSave();
  if(!needsHabit(s)) return;
  const level=s.sheet.habits.length+1;
  openOverlay("Стадия "+level+" · "+stressStages[level]);
  $("overlay").setAttribute("data-habit","");
  $("screen-game").inert=true;
  $("ovClose").hidden=true;
  const body=$("ovBody");
  body.innerHTML=stressMeter(s)+`<h3>Как герой будет справляться?</h3>
    <p class="hint">Выбери одну новую привычку, чтобы продолжить. Она останется с героем. Применить её можно позже через «Стресс».</p>`;
  for(const bad of [false,true]){
    body.insertAdjacentHTML("beforeend",`<h4>${bad?"Вредные привычки":"Полезные привычки"}</h4>`);
    const group=document.createElement("div");
    group.className="pastimes"+(bad?" risky":"");
    body.append(group);
    for(const id of habitIds){
      if(!s.sheet.habits.includes(id)&&!!pastimes[id].bad===bad) pastimeCard(id,s,group,true);
    }
  }
  makeButton(body,"К списку игр",()=>{
    leaveHabitChoice();
    $("btnGameBack").click();
  });
  body.querySelector(".pastime").focus({preventScroll:true});
}
function leaveHabitChoice(){
  $("overlay").removeAttribute("data-habit");
  $("screen-game").inert=false;
  $("ovClose").hidden=false;
  closeOverlay();
}
function learnHabit(id){
  const s=curSave();
  if(!needsHabit(s)||!habitIds.includes(id)||s.sheet.habits.includes(id)) return;
  s.sheet.habits.push(id);
  recordEvent(s,"Новая привычка · "+pastimes[id].name+" · стадия "+s.sheet.habits.length);
  leaveHabitChoice();
  if(needsHabit(s)) showHabitChoice();
  else if(s.challenge&&settings.miniGames) showChallenge();
}
