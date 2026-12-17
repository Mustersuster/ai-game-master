// Bound dynamic fields independently so a large save cannot crowd out the turn rules.
function groqSystem(s,recall="",context=""){
  const c=s.char, sh=s.sheet;
  const clip=(value,size)=>String(value||"").slice(0,size);
  const recent=rows=>clip(JSON.stringify(rows.slice(-5)),450);
  const rules=[
    "Ты ведущий текстовой RPG. Язык "+(c.lang==="en"?"английский":"русский")+". Опиши последствия хода, соблюдай итог d20, не решай за игрока.",
    'Ответ строго JSON {"narration":"текст сцены","choices":[],"mood":"calm","state":{}}.',
    "В state только изменения: hp и gold — новые значения, addItem/removeItem — название, place, conflict:{name,goal,hp,danger}, после боя, мира или ухода conflict:null, threat:{name,consequence}, statsDelta. Не дублируй события интерфейса.",
    "Герой "+c.name+", "+c.role+". "+clip(c.trait,90)+" "+traitNames(c)+". Мир "+clip(c.customWorld||GENRE_TEXT[c.genre],320)+". Тон "+c.tone+", сложность "+c.difficulty+".",
    languageRules(c.lang),
    context,
    narratorRules(),
    lifeSummary(s,true),
    "Место "+clip(s.location,100)+". "+storyDate(s)+(settings.mechTime?"":" Время заморожено.")+" HP "+sh.hp+"/"+sh.maxHp+", деньги "+coins(sh.gold)+", сытость "+sh.satiety+", вода "+sh.thirst+", опьянение "+sh.drunk+".",
    "Вещи "+clip(sh.inventory.join(", "),240)+". Надето "+clip(JSON.stringify(worn(s)),180)+". Навыки "+JSON.stringify(sh.stats),
    "Конфликт и угроза "+clip(JSON.stringify([s.conflict,s.threat]),330),
    recall,
    clip(c.opening,160),clip(c.worldNote,200),clip(settings.worldExtra,200),clip(settings.customPrompt,350)
  ];
  if(s.partner) rules.push("Напарник "+s.partner.char.name+" · "+s.partner.char.role);
  if(settings.mechQuests) rules.push("state.addQuest:{title,goal,reward} или updateQuest:{title,status}. Задания "+recent(s.quests.filter(q=>q.status==="active")));
  if(settings.miniGames) rules.push("Только для нового препятствия minigame:{type:clicks|reaction|sequence|cipher|stealth,task}. В магазине shop:{type,merchant}.");
  if(stressActive(s)) rules.push("Стресс "+sh.stress+"/300. state.stress:{kind:against|aligned|shock|relief,trait:ID,reason}. Черты "+s.char.traits.join(", ")+". Хобби "+c.hobby+". Привычки "+sh.habits.map(id=>pastimes[id].name).join(", "));
  rules.push("Только за еду и питьё героя state.intake:{food:meal|snack,drink:true,foodItem,drinkItem}. Item — название из рюкзака или external для угощения. При срыве укажи false. Расход и лечение учтёт игра.");
  rules.push("Работа "+sh.job.name+". Доходы и платежи учтёт игра. Организации "+recent(s.accounts.map(a=>[a.name,a.leader,coins(a.balance),"Штат "+headcount(a),a.description]))+". Новая организация state.account:{name,type,leader,revenue,expenses,members}.");
  if(settings.mechBills&&settings.aiBills!=="off") rules.push("Регулярные расходы state.expense:{name,payer,period,amount}.");
  if(s.summary) rules.push("Ранее "+clip(s.summary,500));
  if(settings.summarize&&s.messages.length>12){
    const earlier=s.messages.slice(Math.max(s.contextStart,s.messages.length-40),-12);
    const decisions=earlier.filter(m=>m.r==="u").slice(-6).map(m=>clip(m.t,90));
    if(decisions.length) rules.push("Прежние действия игрока: "+decisions.join(" / "));
  }
  return rules.filter(Boolean).join("\n");
}
