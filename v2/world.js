const sameName = (a,b)=> String(a).trim().toLowerCase()===String(b).trim().toLowerCase();
const clean = (value,max=100)=>typeof value==="string" ? value.trim().slice(0,max) : "";
const slotNames = {weapon:"В руке", armor:"Защита", accessory:"Аксессуар"};
function prepareSave(s){
  if(!s) return null;
  // Legacy saves stay in their original slot. Fill only missing fields in the working copy.
  const oldTurns=s.stats?.turns ?? s.messages.filter(m=>m.r==="u").length;
  const sh=ensureSheet(s);
  s.stats.turns=oldTurns;
  if(!s.currency || !Object.hasOwn(currencyNames,s.currency.code) ||
      (s.currency.code!=="GOLD" && !validRates(s.currency.rates))) s.currency={code:"GOLD",rate:1};
  s.currency.rate=s.currency.code==="GOLD"?1:s.currency.rates[s.currency.code];
  s.minutes ??= 0;
  if(!s.calendar || !Number.isSafeInteger(s.calendar.base) || !Number.isInteger(s.calendar.offset) ||
     s.calendar.offset<0 || s.calendar.offset>=1440 || !Number.isInteger(s.calendar.day)){
    s.calendar=defaultCalendar(s.char.genre,s.createdAt);
    for(const account of s.accounts||[]){
      for(const row of account.history) row.stamp??=clockLabel(row.time,s.calendar);
    }
  }
  s.accounts ??= [];
  s.bills ??= [];
  s.billHistory ??= [];
  s.billOffers ??= [];
  s.primaryHero??=s.char.name;
  for(const a of s.accounts){
    a.leader??=s.primaryHero;
    a.description??="";
  }
  s.routes ??= [];
  s.contextStart ??= 0;
  s.marks ??= [];
  if(!s.contextStart && s.summary && s.earlier===undefined) s.earlier=s.summary;
  s.npcs.forEach(n=>n.id??=uid());
  s.quests.forEach(q=>{
    q.id??=uid();
    q.paid??=q.status==="done";
  });
  sh.loadout ??= {};
  sh.talents ??= {};
  sh.job ??= incomeSource("",0);
  preparePersonality(s);
  if(s.partner) preparePersonality(s.partner);
  if(s.partner) s.partner.sheet.job ??= incomeSource("",0);
  return s;
}
function recordEvent(s,note){
  s.messages.push({r:"s",t:note});
  s.updatedAt=Date.now();
  putSave(s);
  appendSys(note);
  renderSheet(s);
}
function passage(s,minutes){
  if(settings.mechTime===false || !minutes) return;
  const hours=Math.floor((s.minutes+minutes)/60)-Math.floor(s.minutes/60);
  accrue(s,minutes);
  for(let i=0;i<hours;i++){
    applySurvivalDecay(s);
    if(s.partner) applySurvivalDecay({sheet:s.partner.sheet,stats:s.stats});
  }
  if(hours && (s.sheet.satiety===0 && settings.mechSatiety || s.sheet.thirst===0 && settings.mechThirst)){
    s.messages.push({r:"s",t:"Запасы сил на исходе. Поешь или попей, чтобы прекратить потерю HP."});
  }
  if(s.deadline && s.minutes>=s.deadline){
    s.messages.push({r:"s",t:"Последний паром ушёл. У старого шлюза ещё есть обходной путь."});
    delete s.deadline;
  }
}
function replenishNeeds(sheet,food,water){
  const changes=[];
  function restore(key,label,amount){
    if(!amount) return;
    const gain=Math.min(amount,100-sheet[key]);
    if(gain>0){
      sheet[key]+=gain;
      changes.push(label+" +"+gain);
    }
  }
  if(settings.mechSatiety!==false) restore("satiety","сытость",food);
  if(settings.mechThirst!==false) restore("thirst","вода",water);
  return changes;
}
function intakeRules(){
  if(!settings.mechSatiety&&!settings.mechThirst) return "";
  return `
Если действующий герой ел или пил на этом ходу, укажи state.intake. Пример для завтрака с водой: {"food":"meal","drink":true}. Для перекуса food="snack". Отмечай только состоявшиеся действия. Если еда или питьё сорвались, явно верни food=false или drink=false соответственно. Покупка, планы, чужие действия и уже учтённые события инвентаря не считаются. Шкалы восстанавливает игра.`;
}
// Fallback for narrators that omit structured state. Match actions of the player,
// not menu options, NPC dialogue or mentions of supplies.
function describedIntake(text,narrator){
  let food=0, water=0;
  const clauses=text.toLowerCase().replace(/ё/g,"е").replace(/«[^»]*»|"[^"]*"/g,"")
    .split(/[.!;,\n]+|\s+(?:и|затем|потом|после чего|а также)\s+/);
  let hero=!narrator;
  for(const clause of clauses){
    const words=clause.trim();
    if(!words) continue;
    if(/^(?:ты|вы)\s/.test(words)||(!narrator&&/^(?:я|мы)\s/.test(words))) hero=true;
    if(!hero||words.includes("?")) continue;
    const action=words.replace(/^(?:ты|вы|я|мы)\s+/,"").replace(/^(?:сначала|потом|затем|наконец|немного|быстро|спокойно|на завтрак|на обед|на ужин)\s+/,"");
    if(/^(?:позавтрака|завтрака|пообеда|обеда|поужина|ужина)(?:л[аи]?|ю|ем|ешь|ете|ть|й)(?:\s|$)/.test(action)){
      food=35;
    }else if(/^(?:ем|ешь|едим|едите|ел[аи]?|поел[аи]?|съел[аи]?|съедаю|съесть|поесть|перекусил[аи]?|перекусить|перекусываю|кушаю|покушал[аи]?)(?:\s|$)/.test(action)){
      const item=consumableFor(action);
      const gain=action.startsWith("перекус")?12:item?.kind==="food"?item.sat:30;
      food=Math.max(food,gain);
    }else if(/^(?:пью|пьешь|пьем|пьете|пил[аи]?|выпил[аи]?|попил[аи]?|выпиваю|выпиваешь|выпить|попить|запиваю|запил[аи]?|напился|напилась|утоляю жажду|делаю глоток)(?:\s|$)/.test(action)){
      if(!/(?:зель|лекарств|таблет|яд(?:\s|$))/.test(action)) water=30;
    }else if(narrator||!/^(?:иду|захожу|сажусь|сел|села|беру|заказываю|покупаю|купил[аи]?|открываю|готовлю|приготовил[аи]?|достаю)\s/.test(action)){
      hero=false;
    }
  }
  return {food,water};
}
function applySceneIntake(s,text,scene){
  if(!settings.mechSatiety&&!settings.mechThirst) return;
  const reported=scene.state?.intake;
  const player=describedIntake(text,false);
  const outcome=describedIntake(scene.narration,true);
  let food=player.food||outcome.food;
  let water=player.water||outcome.water;
  if(reported?.food==="meal") food=35;
  if(reported?.food==="snack") food=12;
  if(reported?.drink===true) water=30;
  const failed=scene.narration.toLowerCase().replace(/не (?:смог[лаи]*|успел[аи]?|получилось|удалось)\s+/g,"не ");
  if(reported?.food===false||/не (?:поел|съел|поесть|съесть|позавтрака|пообеда|поужина)/.test(failed)) food=0;
  if(reported?.drink===false||/не (?:выпил|попил|выпить|попить|напиться|напился|напилась)/.test(failed)) water=0;
  const gains=replenishNeeds(s.sheet,food,water);
  if(gains.length) s.messages.push({r:"s",t:s.char.name+" · "+gains.join(", ")});
}
function timeTick(){
  const active = $("screen-game").classList.contains("active") && !document.hidden &&
    !busy && settings.mechTime!==false && $("overlay").classList.contains("hidden") &&
    !$("sheetbar").classList.contains("expanded");
  if(!active) return;
  const seconds=Number(settings.secondsPerMinute)||10;
  clockSeconds++;
  if(clockSeconds < seconds) return;
  clockSeconds=0;
  const s=curSave();
  if(!s || s.sheet.hp<=0 || s.pending || !s.messages.some(m=>m.r==="g")) return;
  const before=s.messages.length;
  passage(s,1);
  putSave(s);
  for(const note of s.messages.slice(before)) appendSys(note.t);
  renderSheet(s);
}
let clockSeconds=0;
function roleSkill(role){
  const text=String(role).toLowerCase();
  if(/маг|учён|хакер|инженер|механик|wizard|hacker/.test(text)) return "int";
  if(/рыцар|воин|кузнец|fighter/.test(text)) return "str";
  if(/пират|вор|плут|развед|ловкач|rogue/.test(text)) return "dex";
  if(/капитан|диплом|бард|торгов|лидер|captain/.test(text)) return "cha";
  if(/страж|защит|охран/.test(text)) return "con";
  return "wis";
}
function skillFor(text){
  const t=text.toLowerCase();
  if(/взлом|отмыч|уклон|ловк|крад|проскольз|прыг|пряч|бегу от|скрыт|незамет|убег|отступ|dodge|sneak|lockpick/.test(t)) return "dex";
  if(/уговор|убед|торг|прода|куп|прош|обман|договор|переговор|поговор|обая|persuad|trade|talk/.test(t)) return "cha";
  if(/заклин|книг|чита|учусь|знан|изуч|исслед|разгад|загад|расшифр|язык|документ|текст|ремонт|почин|magic|repair|hack/.test(t)) return "int";
  if(/подним|тащ|бег|выносл|терп|выжив|защит|блокир|endure|defend/.test(t)) return "con";
  if(/стрел|кинжал|мета|shoot/.test(t)) return "dex";
  if(actionKindOf(t)==="attack" || /вскры|толк|лома|борьб/.test(t)) return "str";
  return "wis";
}
function itemGear(name){
  if(/стрелы|репчат|зелёный лук|луковиц|лук[- ]порей|джинс.*напиток|услуга|заточить/i.test(name)) return null;
  return gearBonusForName(name);
}
function equipment(sh){
  const options=[];
  for(const name of new Set(sh.inventory)){
    const g=sh.items?.find(x=>x.name===name) || itemGear(name);
    if(g?.slot) options.push({...g,name});
  }
  return options.concat(sh.gear);
}
function worn(save){
  const sh=ensureSheet(save);
  const result={};
  for(const g of equipment(sh)){
    const choice=sh.loadout?.[g.slot];
    if(choice===null) continue;
    if(choice!==undefined && choice!==g.name) continue;
    if(!result[g.slot]||result[g.slot].bonus<g.bonus) result[g.slot]=g;
  }
  return result;
}
function checkInfo(s,text){
  const key=skillFor(text);
  const pieces=[];
  const add=(name,value)=>{if(value) pieces.push([name,value]);};
  personalityCheck(s,key,add,text);
  if(settings.mechSkills!==false){
    add(STAT_NAMES[key],Math.floor(s.sheet.stats[key]/20));
    if(s.char.role && roleSkill(s.char.role)===key) add("Роль",1);
    add("Талант",s.sheet.talents[key]||0);
  }
  const gear=worn(s);
  const kind=actionKindOf(text);
  const item=kind==="attack"?gear.weapon:kind==="defense"?gear.armor:null;
  if(item) add(item.name,item.bonus);
  if(gear.accessory) add(gear.accessory.name,gear.accessory.bonus);
  if(/отмыч|взлом.*зам/.test(text.toLowerCase()) && s.sheet.inventory.includes("Отмычки")) add("Отмычки",2);
  if(settings.mechDrunk!==false) add("Опьянение",s.sheet.drunk>=60?-4:s.sheet.drunk>=30?-2:0);
  const total=pieces.reduce((n,[,v])=>n+v,0);
  const dc=({easy:9,standard:12,hard:15}[s.char.difficulty]||12);
  const bonus=Math.min(8,total);
  const sources=pieces.map(([k,v])=>k+" "+(v>0?"+":"")+v).join(", ")+(total>8?" · предел +8":"");
  return {key,bonus,dc,sources};
}
function rollCheck(s,text){
  const info=checkInfo(s,text);
  const roll=rollD20();
  const total=roll+info.bonus;
  let outcome=total>=info.dc?"успех":total>=info.dc-2?"успех с ценой":"неудача";
  if(roll===1) outcome="критический провал";
  if(roll===20) outcome="критический успех";
  return {...info,roll,total,outcome};
}
function rollText(c){
  return `d20 · ${STAT_NAMES[c.key]} · ${c.roll} ${c.bonus<0?"−":"+"} ${Math.abs(c.bonus)} = ${c.total} / ${c.dc} · ${c.outcome}${c.sources?" ("+c.sources+")":""}`;
}
function requiresRoll(s,text){
  return diceModeNow()!=="off" && (diceModeNow()==="always" || text.startsWith("!") ||
    isImportantAction(text) || /атак|убед|уговор|крадусь|переплы|прыж|почин|договор|attack|persuad|sneak|jump|dodge|escape|fight|climb|repair|hack|steal/i.test(text));
}
function previewAction(s,text){
  if(!text.trim()) return "";
  const parts=[];
  const decision=stressActive(s)&&clearDecision(s,text);
  if(decision){
    const delta=decision.kind==="against"?Math.min(16,maxStress-s.sheet.stress):-Math.min(8,s.sheet.stress);
    if(delta) parts.push(traitsById.get(decision.trait).name+" · стресс "+(delta>0?"+":"")+delta);
  }
  if(requiresRoll(s,text)){
    const c=checkInfo(s,text);
    parts.push(`${STAT_NAMES[c.key]} ${c.bonus>=0?"+":""}${c.bonus} / ${c.dc}`);
  }
  if(settings.mechTime!==false){
    const minutes=actionDuration(s,text.replace(/^!/,""));
    parts.push(minutes===null?"Время по сцене":durationLabel(minutes));
  }
  return parts.join(" · ");
}
function parseReward(text){
  const match=String(text||"").match(/(\d+(?:[.,]\d+)?)\s*(?:золот|монет|з\.|gold|💰|🪙|₽|€|\$|₴|руб|евро|доллар|грив|usd|eur|rub|uah)/i);
  return match?fromDisplay(match[1].replace(",",".")):0;
}
function questGold(q){
  if(q.rewardGold!=null) return q.rewardGold;
  const match=String(q.reward||"").match(/(\d+)\s*(?:золот|монет|з\.|gold|💰|🪙)/i);
  return amount(match?.[1]);
}
function setQuestStatus(s,q,status){
  q.status=status;
  if(q.paid || status!=="done") return;
  q.paid=true;
  const gold=questGold(q);
  s.sheet.gold+=gold;
  s.stats.goldEarned+=gold;
  if(q.rewardItem) s.sheet.inventory.push(q.rewardItem);
  if(gold || q.rewardItem) s.messages.push({r:"s",t:`Награда «${q.title}» · ${[gold?coins(gold):"",q.rewardItem].filter(Boolean).join(" · ")}`});
  s.growth=(s.growth||0)+1;
}
function updateStory(s,st){
  if(settings.mechQuests!==false){
    const raw=st.addQuest;
    const title=clean(raw?.title,80);
    if(title && !s.quests.some(x=>sameName(x.title,title))){
      s.quests.push({id:uid(),title,goal:clean(raw.goal,200),reward:clean(raw.reward,120),rewardGold:raw.rewardGold==null?parseReward(raw.reward):fromDisplay(raw.rewardGold),
        rewardItem:clean(raw.rewardItem,60),step:clean(raw.step),alternative:clean(raw.alternative),status:"active"});
    }
    const update=st.updateQuest;
    const q=update && s.quests.find(x=>x.id===update.id||sameName(x.title,update.title));
    if(q){
      if(update.step) q.step=clean(update.step);
      if(["done","failed","active"].includes(update.status)) setQuestStatus(s,q,update.status);
    }
  }
  if(settings.mechNPC!==false){
    for(const raw of Array.isArray(st.npcs)?st.npcs:[st.npc]){
      if(!raw) continue;
      const name=clean(raw.name,40);
      let npc=s.npcs.find(n=>n.id===raw.id||sameName(n.name,name));
      if(!npc && name){
        npc={id:uid(),name,attitude:"neutral",traits:randomTraits()};
        s.npcs.push(npc);
      }
      if(!npc) continue;
      if(["friend","neutral","enemy"].includes(raw.attitude)) npc.attitude=raw.attitude;
      for(const key of ["role","note","promise","event"]) if(typeof raw[key]==="string") npc[key]=clean(raw[key],200);
    }
  }
  const place=clean(st.place,80);
  if(place && settings.mechMap!==false){
    if(s.location && !sameName(place,s.location)){
      const exists=s.routes.some(r=>[r.from,r.to].includes(place)&&[r.from,r.to].includes(s.location));
      if(!exists) s.routes.push({from:s.location,to:place,minutes:amount(st.travelMinutes,1440)||60,risk:clean(st.risk,55)||"риск неизвестен"});
    }
    s.location=place;
  }
  financeOffer(s,st.account);
  storyBills(s,st);
  if(st.conflict===null) delete s.conflict;
  else if(clean(st.conflict?.name)) s.conflict={name:clean(st.conflict.name),goal:clean(st.conflict.goal),
    hp:amount(st.conflict.hp,1000),danger:clean(st.conflict.danger)};
  if(st.threat===null) delete s.threat;
  else if(clean(st.threat?.name)){
    const old=s.threat;
    const name=clean(st.threat.name);
    s.threat={name,consequence:clean(st.threat.consequence)||old?.consequence||"Ситуация меняется",
      level:old?.name===name?old.level:0};
  }
}
function progressThreat(s,plan){
  if(!s.threat) return;
  const setback=plan.check?.outcome.includes("провал")||plan.check?.outcome==="неудача";
  const change=(setback?1:0)+(plan.minutes>=60 && settings.mechTime!==false?1:0);
  s.threat.level=Math.min(4,s.threat.level+change);
  if(s.threat.level===4){
    s.messages.push({r:"s",t:s.threat.name+" · "+s.threat.consequence});
    delete s.threat;
  }
}
function worldRules(s){
  const now=storyDate(s)+(settings.mechTime===false?". Время отключено, заморозь часы и сроки.":"");
  const accounts=s.accounts.map(a=>({
    name:a.name,type:accountTypes[a.type],description:a.description,activity:a.activity,leader:a.leader||null,
    balance:coins(a.balance),earning:a.earning!==false,netNextHour:coins(hourly(a,s)),members:a.sources.map(p=>p.name)
  }));
  return `
Календарь мира (дд.мм.гггг, время 24 ч): ${now}. Учитывай год, дату, день недели и время суток. Ручная смена даты задаёт текущий момент истории. ${s.deadline && settings.mechTime?"До парома "+(s.deadline-s.minutes)+" мин.":""}
${s.char.opening||""} ${s.partner?"Вместе с героем "+s.partner.char.name+" ("+s.partner.char.role+"). Действует "+s.char.name+". У каждого свой кошелёк и рюкзак.":""}
Клиент определяет исход d20. Соблюдай его, объясни цену и продвинь сюжет даже при неудаче. Предложи разные пути, с понятными рисками. Учитывай только надетое снаряжение ${JSON.stringify(worn(s))}. Не повторяй изменения от событий интерфейса.
В state по ситуации добавь conflict:{name,goal,hp,danger} (или null после боя), threat:{name,consequence} нарастающая угроза (null при устранении), travelMinutes и risk для перехода. Текущий конфликт ${JSON.stringify(s.conflict||null)}, угроза ${JSON.stringify(s.threat||null)} (при 4 меняй сцену). При бегстве дай путь отступления.
${settings.mechNPC!==false?"NPC: id, имя, последнее событие, обещание, черты характера. Учитывай "+JSON.stringify(s.npcs.map(n=>[n.id,n.name,n.event,n.promise,traitNames(n)]))+". Для магазина укажи shop.merchant — имя продавца.":""}
${settings.mechQuests!==false?"У задания задай step (следующая улика), alternative, rewardGold и rewardItem. В updateQuest обновляй step и status по id или title. Клиент сам выдаст награду, исключи её из gold и addItem. "+JSON.stringify(s.quests.map(q=>[q.id,q.title,q.status,q.step,q.alternative])):""}
Занятие игрока: ${s.sheet.job.name||"свободное"}. ${s.sheet.job.enabled?"Доход "+coins(s.sheet.job.rate)+" за час уже учтён в кошельке.":"Нет регулярного дохода."} Учитывай занятие в сценах. Никогда не начисляй зарплату повторно.
Организации: ${JSON.stringify(accounts)}. Учитывай описание, цели и состав каждой. Только указанный leader руководит организацией. При null руководство коллективное. Герой управляет организацией только если выбран главой. Кассы и взносы участников учитывает клиент отдельно от gold. При открытии бизнеса или вступлении в объединение предложи state.account={name,description,activity,leader:"имя главы или пустая строка",type:"business|company|guild|other",revenue:число,expenses:число,members:[{name,rate:число}]}, ставки за час, помимо личных денег героя.
${settings.miniGames?"При возможности испытания добавляй minigame с type и короткой конкретной задачей task. Оставь исход игроку.":"Мини-игры выключены."}${billRules(s)}`;
}
