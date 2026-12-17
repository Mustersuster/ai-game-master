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
  s.npcs.forEach(n=>prepareContact(s,n));
  s.quests.forEach(q=>{
    q.id??=uid();
    q.paid??=q.status==="done";
  });
  sh.loadout ??= {};
  sh.talents ??= {};
  prepareLife(sh,s.minutes);
  if(s.partner) prepareLife(s.partner.sheet,s.minutes);
  sh.job ??= incomeSource("",0);
  preparePersonality(s);
  if(s.partner) preparePersonality(s.partner);
  if(s.partner) s.partner.sheet.job ??= incomeSource("",0);
  return s;
}
function recordEvent(s,note,meta={}){
  s.messages.push({r:"s",t:note,...meta});
  s.updatedAt=Date.now();
  putSave(s);
  appendSavedEvent(s,s.messages.length-1);
  renderSheet(s);
}
function passage(s,minutes,kind="other",comfort){
  if(settings.mechTime===false || !minutes) return;
  const hours=Math.floor((s.minutes+minutes)/60)-Math.floor(s.minutes/60);
  accrue(s,minutes);
  for(const hero of [s,s.partner]) if(hero?.sheet.family) familyTime(s,hero.sheet.family,minutes);
  if(kind!=="pending") lifeElapsed(s,minutes,kind,comfort);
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
  for(let i=before;i<s.messages.length;i++) appendSavedEvent(s,i);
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
// Look for an attempted action. A risk mentioned in dialogue is not a check.
function riskyMove(text){
  const words=actionWords(unquotedScene(text).replace(/^!\s*/,""));
  if(uncertainDecision(words)) return null;
  for(let action of words.split(/[.!;]\s*|,?\s+(?:и|затем|потом)\s+/)){
    action=action.replace(/^(?:я |мы )?(?:(?:пытаюсь|пробую|решаю|быстро|осторожно|ловко|тихо|молча|изо всех сил) )*/,"").trim();
    if(/^(?:лгу|вру|солг|совр|обман|убежда|убед|уговор|уговар|торгуюсь|торговаться|договарива|договори|запуг|угрожаю|шантажир|блефу|подкуп|переубежд|persuad|deceive|bluff)|^(?:говорю|сказал[аи]?|сказать) (?:\S+ ){0,2}(?:ложь|неправду)/.test(action)) return "cha";
    if(/^(?:взлом|взламыв).*(?:компьютер|систем|терминал|сервер)/.test(action)) return "int";
    if(/^(?:взлом|взламыв|вскры[тв].*(?:замок|сейф|двер)|отпереть|отмыч|крадусь|краст[ьу]|украсть|ворую|пряч|спряч|проскольз|подкрад|перелез|прыг|перепрыг|уклон|сбега|убега|бегу от|уворач|отступа|незаметно|скрытно|steal|dodge|escape|sneak|jump|lockpick)/.test(action)) return "dex";
    if(/^(?:чиню|почин|ремонтир|расшифр|разгад|разгадыв|колдую|наложить заклин|произношу заклин|обезвреж|repair|hack|cast )/.test(action)) return "int";
    if(/^(?:карабк|взбира|переплы|удерживаю|держу оборону|блокир|защища|защитить|прикрыв|climb|defend)/.test(action)) return "con";
    if(/^(?:выламыв|выбиваю дверь|проламыв|ломаю|сдвигаю (?:глыбу|валун|завал)|прорываюсь|борюсь)/.test(action)) return "str";
    if(/^(?:проверяю|проверить|ищу|осматриваю|осмотреть|пытаюсь понять).*(?:ловуш|засад|улик|тайник|лжет|врет|честн|след[ыа]? |секретн|скрыт)|^(?:спасаю|спасти|лечу ранен|лечить ранен|останавливаю кровотеч)/.test(action)) return "wis";
    if(/^(?:откры|пройти|иду|шагаю|бегу|лезу|спускаюсь|перехожу|пробираюсь).*(?:опасн|подозрительн|заперт|ловушк|пропаст|обрыв|ущель|по льду|под огнем)/.test(action)) return "dex";
    if(actionKindOf(action)==="attack") return /^(?:стрел|выстрел|метаю|shoot)/.test(action)?"dex":"str";
  }
  return null;
}
function actionKindOf(text){
  const t=actionWords(text).replace(/^(?:(?:пытаюсь|пробую|быстро|ловко|молча) )+/,"");
  if(/^(?:атаку|атакова|напада|напасть|ударю|ударить|ударя|сража|вступаю в бой|стреля|выстрел|метаю|убить|приконч|добить|контратак|ранить|бью|руба|рублю|attack|strike|fight|shoot)/.test(t)) return "attack";
  if(/^(?:защи|уклон|уворач|блокир|убега|сбега|пряч|спряч|прикры|отступа|бегу от|скрытно|незаметно|defend|dodge|escape|flee)/.test(t)) return "defense";
  return "skill";
}
function skillFor(text){
  const t=actionWords(text);
  const risk=riskyMove(t);
  if(risk) return risk;
  if(/^(?:прошу|просить|поговор|говорю|заговар|спрашиваю|прода|покуп|обая|trade|talk)/.test(t)) return "cha";
  if(/заклин|книг|чита|учусь|знан|изуч|исслед|разгад|загад|расшифр|язык|документ|текст|ремонт|почин|magic|repair|hack/.test(t)) return "int";
  if(/^(?:подним|тащ|бег|выносл|терп|выжив|защит|блокир|endure|defend)/.test(t)) return "con";
  return "wis";
}
function itemGear(name){
  if(consumableFor(name)) return null;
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
  if(s.sheet.life) lifeCheck(s,key,add);
  if(key==="cha") socialBonus(s,text,add);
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
  const mode=diceModeNow();
  return mode!=="off" && (mode==="always" || text.trimStart().startsWith("!") || !!riskyMove(text));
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
  updateContacts(s,st);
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
  else if(st.conflict&&typeof st.conflict==="object"){
    const data=st.conflict, name=clean(data.name)||s.conflict?.name;
    const old=name && sameName(s.conflict?.name,name)?s.conflict:null;
    if(name){
      const next=s.conflict={name,goal:clean(data.goal)||old?.goal||"",danger:clean(data.danger)||old?.danger||"",
        hp:data.hp!=null&&data.hp!==""&&Number.isFinite(Number(data.hp))?amount(data.hp,1000):old?.hp};
      if(old?.duel){
        next.duel=old.duel;
        next.kind=old.duel.kind;
        next.duel.max=Math.max(next.duel.max,next.hp);
      }else if(["battle","debate","chase"].includes(data.kind)) next.kind=data.kind;
      else if(old?.kind) next.kind=old.kind;
    }
  }
  if(st.threat===null) delete s.threat;
  else if(clean(st.threat?.name)){
    const old=s.threat;
    const name=clean(st.threat.name);
    s.threat={name,consequence:clean(st.threat.consequence)||old?.consequence||"Ситуация меняется",
      level:old?.name===name?old.level:0};
  }
}
// A bare mention, an offer to surrender or a quoted line is not a resolution.
function narratedResolution(name,narration){
  const text=unquotedScene(narration);
  const actor=intakeWords(name).replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const subject=new RegExp("(?:^|[^а-яa-z])(?:"+actor+"|соперник|противник|враг|оппонент)\\s+(?:(?:наконец|все же|молча|окончательно)\\s+)?","u");
  for(const sentence of text.split(/[.!;\n]/)){
    if(/[?]|(?:^|\s)(?:если|бы|может|возможно|кажется|хочет|предлагает|говорит|думаешь|вчера|раньше)(?:\s|,)|(?:бой|схватка|конфликт) продолжа|продолжа\S* (?:бой|атак)/.test(sentence)) continue;
    if(/(?:бой|конфликт|поединок|спор|схватка|битва|погоня) (?:окончен[ао]?|завершен[ао]?|завершил(?:ся|ась)|закончило?с[ья]|закончилась|прекратил(?:ся|ась))(?=$|[\s,])|(?:вы|обе стороны) (?:помирились|заключили (?:мир|перемирие)|разошлись мирно)|(?:ты|вы) (?:признал[аи]? поражение|сдал(?:ся|ась|ись)|скрыл(?:ся|ась|ись) от погони|оторвал(?:ся|ась|ись) от преследователей)|(?:тебе|вам) удалось (?:сбежать|скрыться|уйти от погони)/.test(sentence)) return true;
    const match=subject.exec(sentence);
    if(!match) continue;
    const result=sentence.slice(match.index+match[0].length);
    if(/^(?:признал[аи]? (?:свое )?поражение|сдал(?:ся|ась|ись)|повержен[аы]?|побежден[аы]?|отступил[аи]?|прекратил[аи]? (?:бой|погоню|преследование)|сбежал[аи]?|обратил(?:ся|ась|ись) в бегство|согласил(?:ся|ась|ись) на (?:мир|перемирие)|отпустил[аи]? (?:тебя|вас))(?=$|[\s,])/.test(result)&&
      !/на шаг|на пару шагов|чтобы|в сторону|готов\S* (?:к |снова )?атак/.test(result)) return true;
  }
  return false;
}
function settleConflict(s,prior,scene){
  const data=scene.state?.conflict;
  const status=intakeWords(data?.status||data?.outcome||data);
  const ended=data===null||data===false||data?.active===false||data?.resolved===true||data?.ended===true||data?.finished===true||
    /^(?:resolved|ended|done|won|lost|victory|defeat|peace|truce|surrender|surrendered|escape|escaped|fled|победа|поражение|мир|перемирие|завершен)$/.test(status);
  const active=data?.active===true||status==="active"||status==="ongoing";
  const same=prior&&s.conflict&&sameName(prior.name,s.conflict.name);
  if(ended||s.conflict?.hp===0||(same&&!active&&narratedResolution(prior.name,scene.narration))){
    const name=prior?.name||s.conflict?.name;
    delete s.conflict;
    if(name) s.messages.push({r:"s",t:"Конфликт завершён · "+name});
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
    balance:coins(a.balance),earning:a.earning!==false,netNextHour:coins(hourly(a,s)),headcount:headcount(a),unnamed:a.staff?.count||0,members:a.sources.map(p=>[p.name,p.role||"",p.paused?"пауза":rateLabel(p),rateLabel(p.salary)])
  }));
  return `
Календарь мира (дд.мм.гггг, время 24 ч): ${now}. Учитывай год, дату, день недели и время суток. Ручная смена даты задаёт текущий момент истории. ${s.deadline && settings.mechTime?"До парома "+(s.deadline-s.minutes)+" мин.":""}
${s.char.opening||""} ${s.partner?"Вместе с героем "+s.partner.char.name+" ("+s.partner.char.role+"). Действует "+s.char.name+". У каждого свой кошелёк и рюкзак.":""}
Клиент определяет исход d20. Соблюдай его, объясни цену и продвинь сюжет даже при неудаче. Учитывай только надетое снаряжение ${JSON.stringify(worn(s))}. Не повторяй изменения от событий интерфейса.
В state по ситуации добавь conflict:{name,goal,hp,danger} (обязательно null после победы, поражения, сдачи, примирения или успешного ухода), threat:{name,consequence} нарастающая угроза (null при устранении), travelMinutes и risk для перехода. Текущий конфликт ${JSON.stringify(s.conflict?{...s.conflict,duel:undefined}:null)}, угроза ${JSON.stringify(s.threat||null)} (при 4 меняй сцену). При бегстве дай путь отступления.
Для магазина укажи shop.merchant — имя продавца.
${settings.mechQuests!==false?"У задания задай step (следующая улика), alternative, rewardGold и rewardItem. В updateQuest обновляй step и status по id или title. Клиент сам выдаст награду, исключи её из gold и addItem. "+JSON.stringify(s.quests.map(q=>[q.id,q.title,q.status,q.step,q.alternative])):""}
Занятие игрока: ${s.sheet.job.name||"свободное"}. ${s.sheet.job.enabled?"Доход "+rateLabel(s.sheet.job)+" уже учтён в кошельке.":"Нет регулярного дохода."} Учитывай занятие в сценах. Никогда не начисляй зарплату повторно.
Организации: ${JSON.stringify(accounts)}. Учитывай описание, цели и состав каждой. Только указанный leader руководит организацией. При null руководство коллективное. Герой управляет организацией только если выбран главой. headcount включает именных и остальных сотрудников. Не придумывай полный список. Участники указаны как имя, роль, взнос и зарплата с периодами. Взносы и зарплаты уже учтены в счёте организации, не меняй gold героя из-за них. При открытии бизнеса или вступлении в объединение предложи state.account={name,description,activity,leader:"имя главы или пустая строка",type:"business|company|guild|other",revenue:число,expenses:число,members:[{name,rate:число}]}, ставки за час, помимо личных денег героя.
${settings.miniGames?"Только при новом нерешённом препятствии предложи minigame с type и конкретной задачей task. Обычные беседы и уже разыгранные проверки пропускай.":"Мини-игры выключены."}${billRules(s)}`;
}
