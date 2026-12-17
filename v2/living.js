const lifeTabs={energy:"Состояние",housing:"Жильё",agenda:"Планы",career:"Карьера",school:"Учёба"};
function lifeSettings(){
  const root=$("lifeSettings");
  root.replaceChildren();
  function storePrefs(value){
    if(partyLife){
      const s=curSave();
      s.lifePreferences=value;
      putSave(s);
      partyLife=value;
    }else{
      settings.life=value;
      persistSettings();
    }
  }
  if(currentSaveId&&settingsReturn==="game"){
    const label=document.createElement("label");
    label.className="checkrow";
    const own=document.createElement("input");
    own.type="checkbox";own.id="lifeOwn";own.checked=!!partyLife;
    own.onchange=()=>{
      if(!own.checked&&!confirm("Сбросить индивидуальные настройки этой партии и использовать общие?")){
        own.checked=true;
        return;
      }
      const s=curSave();
      if(own.checked) s.lifePreferences={...settings.life};
      else delete s.lifePreferences;
      putSave(s);
      partyLife=s.lifePreferences??null;
      lifeSettings();
    };
    label.append(own,"Только для этой партии");
    root.append(label);
  }
  const note=document.createElement("p");
  note.className="hint";
  note.textContent=partyLife?"Правила сохраняются вместе с героем и переносятся в JSON.":"Общие правила для всех партий в этом браузере без индивидуальных настроек.";
  const actions=document.createElement("div"),groups=document.createElement("div");
  actions.className="lifeShortcuts";groups.className="lifeGroups";
  root.append(note,actions,groups);
  for(const [label,flag] of [["Включить всё",true],["Выключить всё",false],["По умолчанию",null]]){
    makeButton(actions,label,()=>{
      storePrefs(flag===null?{}:{...lifePrefs(),...Object.fromEntries(Object.keys(lifeOptions).map(k=>[k,flag]))});
      lifeSettings();
    });
  }
  const deps={fatigue:["energy"],coffee:["energy"],comfort:["energy","housing"],rent:["housing"],stipend:["school"],reminders:["agenda"],absence:["agenda","career"],history:["undo"],speed:["energy"],lead:["agenda","reminders"]};
  function update(){
    for(const [key,parents] of Object.entries(deps)) $("life-"+key).disabled=!parents.every(lifeOn);
  }
  for(const [title,keys] of [
    ["Самочувствие",["energy","fatigue","coffee","speed"]],
    ["Потребности",["hygiene","mood","social","fun","penalties"]],
    ["Дом и имущество",["housing","comfort","rent"]],
    ["Работа и учёба",["career","absence","school","stipend","storyLeave"]],
    ["Планы",["agenda","reminders","lead"]],
    ["Испытания и династии",["tactics","dynasty"]],
    ["Ведущий и история",["activity","narrate","undo","history"]]
  ]){
    const box=document.createElement("div");
    box.className="lifeGroup";
    const heading=document.createElement("strong");
    heading.textContent=title;
    box.append(heading);groups.append(box);
    for(const key of keys){
      const label=document.createElement("label");
      const speed=key==="speed",select=speed||key==="lead";
      const field=document.createElement(select?"select":"input");
      field.id="life-"+key;
      if(select){
        label.textContent=speed?"Расход энергии":"Напомнить за";
        for(const n of speed?[0.5,1,1.5,2]:[5,15,30,60]) field.add(new Option(speed?n+" ×":n+" мин",n));
        field.value=String(speed?lifeSpeed():reminderLead());
        label.append(field);
      }else{
        label.className="checkrow";
        field.type="checkbox";field.checked=lifeOn(key);
        label.append(field,lifeOptions[key]);
      }
      field.onchange=()=>{
        storePrefs({...lifePrefs(),[key]:select?Number(field.value):field.checked});
        update();
      };
      box.append(label);
      if(key==="tactics"||key==="dynasty"){
        const hint=document.createElement("p");
        hint.className="hint";
        hint.id="hint-"+key;
        hint.textContent=key==="tactics"?"В меню «Конфликт» начни бой, спор или погоню. В сцене нажми «По раундам». На каждый ход даётся подсказка. Шифр и дозор включаются вместе с сюжетными мини-играми.":"В меню «Династия» добавляй родных, обучай их и выбирай наследника. Переход к новому герою нужно подтвердить. Если выключишь механику, семья останется в сохранении.";
        field.setAttribute("aria-describedby",hint.id);
        box.append(hint);
      }
    }
  }
  update();
  settingsGuide.attach(root);
}
function lifeSave(s,text,tab){
  recordEvent(s,text);
  refreshGame(s);
  openLife(tab);
}
function lifeCard(root,title,subtitle){
  const box=document.createElement("section");
  box.className="lifeCard";
  const heading=document.createElement("strong");
  heading.textContent=title;
  box.append(heading);
  if(subtitle){
    const info=document.createElement("p");
    info.textContent=subtitle;
    box.append(info);
  }
  root.append(box);
  return box;
}
function lifeField(form,key,label,value="",type="text",options=null){
  const row=document.createElement("label");
  row.textContent=label;
  const el=document.createElement(options?"select":"input");
  el.name=key;
  if(options){
    for(const [id,title] of Object.entries(options)) el.add(new Option(title,id));
  }else{
    el.type=type;
    if(type==="number"){
      el.min=0;el.max=100000000;el.step="0.01";el.required=true;
    }else if(type==="text") el.maxLength=120;
  }
  el.value=value;
  row.append(el);
  form.append(row);
  return el;
}
function lifeForm(title,tab){
  openOverlay(title);
  const form=document.createElement("form");
  form.className="formGrid lifeForm";
  $("ovBody").append(form);
  form.finish=(label,save)=>{
    const submit=document.createElement("button");
    submit.className="btn warn wide";submit.textContent=label;
    form.append(submit);
    makeButton(form,"Назад",()=>openLife(tab),"iconbtn wide");
    form.onsubmit=e=>{
      e.preventDefault();
      const raw=Object.fromEntries(new FormData(form));
      for(const key in raw) raw[key]=raw[key].trim();
      save(raw);
    };
  };
  return form;
}
function openLife(tab="energy"){
  const s=curSave();
  if(!s||busy||s.pending) return;
  const l=s.sheet.life;
  openOverlay("Жизнь · "+s.char.name);
  const body=$("ovBody");
  body.innerHTML=`<nav class="lifeNav"></nav><p class="hint">${settings.mechTime?esc(storyDate(s)):"Время остановлено. Включи часы в настройках для начислений и занятий."}</p>`;
  for(const [key,label] of Object.entries(lifeTabs)){
    const b=makeButton(body.firstElementChild,label,()=>openLife(key),"lifeTab");
    b.setAttribute("aria-pressed",key===tab);
  }
  makeButton(body,"⚙ Настроить механики",()=>{
    closeOverlay();
    openSettings("game");
    $("lifeSettings").parentElement.scrollIntoView({block:"start"});
  });
  if(!lifeOn(tab)&&!(tab==="energy"&&needsKeys.some(lifeOn))){
    lifeCard(body,"Механика отключена","Её можно включить в настройках в разделе «Жизнь».");
    return;
  }
  const sections={energy:wellbeing,housing:homesPanel,agenda:agendaPanel,career:careerPanel,school:schoolPanel};
  sections[tab](body,s,l);
}
function spendTime(s,minutes,kind,label,tab){
  if(!settings.mechTime||minutes<=0) return alert("Для этого действия нужны игровые часы.");
  if(s.conflict) return alert("Сначала заверши конфликт.");
  if(minutes>525600) return alert("Слишком далеко. Выбери более близкую дату.");
  if(minutes>=180&&!confirm("Пройдёт "+durationLabel(minutes)+". За это время изменятся потребности и пройдут платежи. Продолжить?")) return;
  passage(s,minutes,kind);
  lifeSave(s,label+" · "+durationLabel(minutes),tab);
  if(!s.sheet.hp) closeOverlay();
}
function wellbeing(body,s,l){
  const energy=effectiveEnergy(l);
  const card=lifeCard(body,lifeOn("energy")?energyLabel(energy):"Потребности",lifeOn("energy")&&lifeOn("coffee")&&l.coffee?"Кофе · +15 энергии ещё "+durationLabel(l.coffee):"");
  for(const key of ["energy",...needsKeys]){
    if(!lifeOn(key)) continue;
    const value=key==="energy"?energy:Math.round(l[key]);
    const row=document.createElement("div");
    row.className="needRow";
    row.innerHTML=`<span>${key==="energy"?"Энергия":lifeOptions[key]}</span><meter min="0" max="100" low="20" high="60" optimum="90" value="${value}"></meter><b>${value}</b>`;
    card.append(row);
  }
  const home=lifeOn("housing")&&currentHome(l);
  const rest=lifeCard(body,"Отдых",home?"Место отдыха · "+home.name+" · комфорт "+home.comfort+"/100":"Сон восстанавливает больше сил, чем короткая передышка.");
  for(const [kind,label,mins] of [["rest","Отдохнуть 30 мин",30],["sleep","Сон 4 ч",240],["sleep","Сон 8 ч",480],["wash","Душ 15 мин",15],["fun","Досуг 1 ч",60],["social","Пообщаться 30 мин",30]]){
    if(kind==="wash"&&!lifeOn("hygiene")||kind==="social"&&!lifeOn("social")||kind==="fun"&&!lifeOn("fun")) continue;
    makeButton(rest,label,()=>spendTime(s,mins,kind,label,"energy"));
  }
  const next=lifeOn("agenda")&&agendaRows(l,lifeNow(s))[0];
  if(next) makeButton(body,"Ближайшее · "+next.event.name+" · "+lifeStamp(s,next.time),()=>openLife("agenda"),"accountLine");
  if(lifeOn("energy")&&lifeOn("fatigue")) body.insertAdjacentHTML("beforeend",'<p class="hint">Энергия ниже 40 даёт −1 к проверкам, ниже 20 даёт −2.</p>');
  if(lifeOn("penalties")&&needsKeys.some(lifeOn)) body.insertAdjacentHTML("beforeend",'<p class="hint">Низкие потребности дают общий штраф −1 к харизме.</p>');
}
function localDateValue(s,minutes){
  const d=calendarDate(minutes,s.calendar);
  // Browser date inputs cannot represent BCE dates.
  if(d.getUTCFullYear()<=0||calendarDate(s.minutes,s.calendar).getUTCFullYear()<=0)
    return clockLabel(minutes,s.calendar).split(" · ")[0];
  return String(d.getUTCFullYear()).padStart(4,"0")+"-"+twoDigits(d.getUTCMonth()+1)+"-"+twoDigits(d.getUTCDate());
}
function lifeDateField(s,form,key,label,minutes){
  const value=localDateValue(s,minutes);
  if(!value.includes(".")) return lifeField(form,key,label,value,"date");
  const field=lifeField(form,key,label,value);
  const hint=document.createElement("small");
  hint.textContent="День.месяц.год · добавь «до н. э.» для дат до нашей эры";
  field.parentElement.append(hint);
  return field;
}
function civilMinute(date,time){
  if(!date||!time) return NaN;
  const [h,min]=time.split(":").map(Number);
  const historical=date.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{1,5})(?:\s*(до)?\s*н\.?\s*э\.?)?$/i);
  let [y,m,d]=date.split("-").map(Number);
  if(historical){
    if(!Number(historical[3])) return NaN;
    y=calendarYear(+historical[3],!!historical[4]);
    m=+historical[2];d=+historical[1];
  }else if(!/^\d{4,5}-\d\d-\d\d$/.test(date)||y<1) return NaN;
  const start=midnight(y,m-1,d);
  if(m<1||m>12||new Date(start).getUTCDate()!==d) return NaN;
  return start/60000+h*60+min;
}
function agendaPanel(body,s,l){
  const now=lifeNow(s);
  makeButton(body,"＋ Событие",()=>eventForm(s),"btn warn");
  makeButton(body,"Календарь",()=>openCalendar(s));
  if(l.offer){
    const offer=lifeCard(body,"Предложение ведущего",l.offer.name);
    makeButton(offer,"Проверить",()=>eventForm(s,null,l.offer));
    makeButton(offer,"Отклонить",()=>{delete l.offer;putSave(s);openLife("agenda");});
  }
  const rows=agendaRows(l,now,true);
  if(!rows.length) lifeCard(body,"Свободный день","Добавь встречу, смену или занятие. "+(lifeOn("reminders")?"Напоминание за "+reminderLead()+" мин.":"Напоминания отключены.")+"");
  for(const {event:e,time,exemption} of rows){
    const delay=time-now;
    const box=lifeCard(body,e.name,lifeStamp(s,time)+" · "+durationLabel(e.duration)+"\n"+lifeKinds[e.kind]+" · "+lifeRepeats[e.repeat]+(exemption?" · "+exemption+" · явка не нужна":delay<0?" · опоздание "+durationLabel(-delay):delay===0?" · сейчас":""));
    if(exemption) box.classList.add("exempt");
    else if(delay>0) makeButton(box,"До начала",()=>spendTime(s,delay,"other","Ожидание · "+e.name,"agenda"));
    else makeButton(box,"Выполнить",()=>{
      if(e.kind==="other"&&settings.mechTime&&!s.conflict) e.done=time;
      spendTime(s,e.duration+delay,e.kind,e.name,"agenda");
    },"btn warn");
    makeButton(box,"Изменить",()=>eventForm(s,e));
    makeButton(box,"Удалить",()=>{
      if(!confirm("Удалить событие вместе с повторами?")) return;
      l.events=l.events.filter(x=>x!==e);
      lifeSave(s,"Отменено · "+e.name,"agenda");
    });
  }
}
function eventForm(s,e,offer={},kind="other"){
  const l=s.sheet.life;
  const form=lifeForm("Событие","agenda");
  const now=lifeNow(s);
  const slot=e?nextSlot(e,Math.max(now,(e.done??-Infinity)+1)):offer.start??now+60;
  const mins=s.minutes+Math.max(0,slot-now);
  const name=lifeField(form,"name","Название",e?.name||offer.name||"");
  name.required=true;
  lifeField(form,"kind","Занятие",e?.kind||kind,"",lifeKinds);
  lifeDateField(s,form,"date","Начало",mins).required=true;
  lifeField(form,"time","Время",clockLabel(mins,s.calendar).slice(-5),"time").required=true;
  const duration=lifeField(form,"duration","Минут",e?.duration||offer.duration||60,"number");
  duration.step=1;duration.min=1;duration.max=1440;
  lifeField(form,"repeat","Повтор",e?.repeat||"once","",lifeRepeats);
  form.finish("Записать в расписание",v=>{
    const start=civilMinute(v.date,v.time);
    if(!v.name||!Number.isFinite(start)||start<now) return alert("Нужны название и дата не в прошлом.");
    const event={id:e?.id||uid(),name:v.name,kind:v.kind,repeat:v.repeat,start,duration:+v.duration};
    if(l.events.some(x=>x!==e&&x.kind===event.kind&&x.start===start&&x.name===event.name)) return alert("Это событие уже в расписании.");
    if(e) l.events[l.events.indexOf(e)]=event; else l.events.push(event);
    if(l.offer===offer) delete l.offer;
    lifeSave(s,"В расписании · "+event.name+" · "+lifeStamp(s,nextSlot(event,now)),"agenda");
  });
}
function homesPanel(body,s,l){
  makeButton(body,"＋ Место проживания",()=>homeForm(s),"btn warn");
  makeButton(body,"Купить",()=>homeForm(s,null,true));
  if(!l.homes.length) lifeCard(body,"Где живёт герой?","Можно указать жильё родителей или братства, арендовать квартиру или записать уже принадлежащий герою объект без покупки.");
  for(const h of l.homes.slice().sort((a,b)=>Number(b.id===l.stay)-Number(a.id===l.stay))){
    const active=currentHome(l)===h;
    const personal=h.payer===payerKey(s)?h.cost:h.share;
    const payer=payerFor(s,h.payer)?.name||h.other;
    const status=[h.type,h.id===l.main?"основное":"",active?"живу здесь":"",h.temporary?"временно":"",h.ended?"проживание завершено":""].filter(Boolean).join(" · ");
    const card=lifeCard(body,h.name,[status,"Владелец · "+h.owner+" / "+h.status,
      h.room&&"Комната · "+h.room,h.residents&&"Проживают · "+h.residents,
      "Вместимость "+h.capacity+" · комфорт "+h.comfort+" · состояние "+h.condition,
      "Стоимость "+coins(h.value),!h.ended&&"Содержание "+coins(h.cost)+" · "+periods[h.period]+" · оплачивает "+payer,
      !h.ended&&"Из кошелька героя · "+coins(personal),
      h.temporary&&[h.reason,h.until!=null?"До "+clockLabel(h.until,s.calendar):h.term||"Без срока"].filter(Boolean).join(" · "),
      h.rent?.enabled&&(lifeOn("rent")?"Доход от аренды · ":"Аренда на паузе · ")+rateLabel(h.rent,s)].filter(Boolean).join("\n"));
    if(!h.ended&&!h.temporary&&!h.rent?.enabled&&l.main!==h.id) makeButton(card,"Сделать основным",()=>{
      l.main=h.id;
      lifeSave(s,"Основное жильё · "+h.name,"housing");
    });
    makeButton(card,"Изменить",()=>homeForm(s,h));
    if(h.temporary&&h.ready) makeButton(card,"Остаться пока здесь",()=>{delete h.ready;putSave(s);openLife("housing");});
    if(h.temporary) makeButton(card,"Завершить проживание",()=>{
      endStay(s,l,h);
      lifeSave(s,"Выезд · "+h.name,"housing");
    });
    if(h.owned){
      makeButton(card,"Ремонт и аренда",()=>propertyManagement(s,h));
      makeButton(card,"Продать",()=>{
        if(!confirm("Продать «"+h.name+"» за "+coins(h.value)+"?")) return;
        s.sheet.gold=precise(s.sheet.gold+h.value);
        s.stats.goldEarned+=h.value;
        remove();
      });
    }else makeButton(card,"Убрать из списка",()=>{if(confirm("Убрать жильё и остановить будущие списания?")) remove();});
    function remove(){
      endStay(s,l,h);
      if(l.main===h.id) delete l.main;
      l.homes=l.homes.filter(x=>x!==h);
      lifeSave(s,(h.owned?"Продажа · "+coins(h.value):"Проживание отменено")+" · "+h.name,"housing");
    }
  }
  body.insertAdjacentHTML("beforeend",'<p class="hint">Содержание списывается через регулярные расходы. Для уже оплачиваемого через «Финансы» жилья укажи здесь 0 или останови прежний платёж. Переезд не меняет текущую сцену автоматически.</p>');
}
function homeForm(s,h,buy=false){
  const l=s.sheet.life,self=payerKey(s);
  const form=lifeForm(buy?"Покупка недвижимости":"Жильё","housing");
  const parties={external:"Другой человек", [self]:s.char.name};
  for(const a of s.accounts) parties[payerKey(s,a)]=a.name;
  lifeField(form,"name","Название",h?.name).required=true;
  lifeField(form,"type","Вид объекта",h?.type||"Дом");
  const own=lifeField(form,"ownerKey","Собственник",buy?self:h?.ownerKey||"external","",parties);
  if(buy||h) own.disabled=true;
  const owner=lifeField(form,"owner","Кто владеет",h?.owner||"Родители");
  lifeField(form,"status","Статус героя",h?.status||(buy?"Владелец":"Член семьи"));
  const mode=lifeField(form,"mode","Проживание",h?.temporary?"temp":h?.id&&l.main===h.id?"main":l.main||h?"extra":"main","",{main:"Основное",extra:"Дополнительное",temp:"Временное"});
  lifeField(form,"room","Комната",h?.room);
  lifeField(form,"residents","Проживающие",h?.residents);
  for(const [key,title,base,max] of [["capacity","Вместимость",4,100000],["comfort","Комфорт",70,100],["condition","Состояние",90,100]]){
    const field=lifeField(form,key,title,h?.[key]??base,"number");
    field.step=1;field.max=max;
    if(h?.owned&&key!=="capacity") field.readOnly=true;
  }
  const value=lifeField(form,"value",buy?"Цена покупки":"Стоимость",displayAmount(h?.value||0),"number");
  if(h?.owned) value.readOnly=true;
  if(buy) value.min=0.01;
  lifeField(form,"cost","Содержание / аренда",displayAmount(h?.cost||0),"number");
  lifeField(form,"period","Период",h?.period||"month","",periods);
  const payer=lifeField(form,"payer","Кто платит",h?.payer||(buy?self:"external"),"",parties);
  const other=lifeField(form,"other","Имя плательщика",h?.other||"Родители");
  const share=lifeField(form,"share","Из них плачу я",displayAmount(h?.share||0),"number");
  const reason=lifeField(form,"reason","Причина переезда",h?.reason);
  const limit=lifeField(form,"limit","Срок",h?.until!=null?"date":h?.term?"condition":"open","",{open:"Без срока",date:"До даты",day:"Дни",week:"Недели",month:"Месяцы",condition:"До события"});
  const term=lifeField(form,"term","До какого события",h?.term);
  const date=lifeDateField(s,form,"date","Дата выезда",h?.until??s.minutes+1440);
  const time=lifeField(form,"time","Время выезда",clockLabel(h?.until??s.minutes,s.calendar).slice(-5),"time");
  const count=lifeField(form,"count","Количество",1,"number");
  count.min=1;count.step=1;count.max=365;
  function visible(el,on){el.parentElement.hidden=!on;el.disabled=!on;}
  form.onchange=()=>{
    const temp=mode.value==="temp";
    visible(owner,own.value==="external");
    visible(other,payer.value==="external");
    visible(share,payer.value!==self);
    visible(reason,temp);visible(limit,temp);
    visible(date,temp&&limit.value==="date");visible(time,temp&&limit.value==="date");
    visible(term,temp&&limit.value==="condition");
    visible(count,temp&&["day","week","month"].includes(limit.value));
  };
  form.onchange();
  form.finish(buy?"Купить":"Сохранить",v=>{
    const temporary=v.mode==="temp";
    const property={...h,id:h?.id||uid(),name:v.name,type:v.type,owned:own.value===self,ownerKey:own.value,owner:own.value==="external"?v.owner:parties[own.value],
      status:v.status,room:v.room,residents:v.residents,capacity:+v.capacity,comfort:+v.comfort,condition:+v.condition,
      value:fromDisplay(v.value,h?.value),cost:fromDisplay(v.cost,h?.cost),period:v.period,payer:v.payer,other:v.other||"",share:fromDisplay(v.share||0,h?.share),
      temporary,reason:v.reason||"",term:v.term||"",ended:false,until:null};
    if(!temporary||property.term!==h?.term) delete property.ready;
    if(!property.name||!property.owner||!property.payer||v.payer==="external"&&!property.other||property.share>property.cost) return alert("Проверь название, владельца, плательщика и размер своего взноса.");
    if(l.homes.some(x=>x!==h&&sameName(x.name,v.name))) return alert("Это название уже занято.");
    if(temporary&&l.stay&&l.stay!==h?.id) return alert("Сначала заверши предыдущее временное проживание.");
    if(temporary&&property.owned) return alert("Свою недвижимость запиши как основное или дополнительное жильё.");
    if(property.rent?.enabled&&v.mode!=="extra") return alert("Сначала прекрати сдачу в аренду.");
    if(v.limit==="condition"&&!property.term) return alert("Укажи условие выезда.");
    if(v.limit==="date") property.until=s.minutes+civilMinute(v.date,v.time)-lifeNow(s);
    if(["day","week","month"].includes(v.limit)){
      let t=s.minutes;
      const timer={period:v.limit,anchorDay:calendarDate(t,s.calendar).getUTCDate()};
      for(let i=0;i<+v.count;i++) t=nextPayment(s,timer,t);
      property.until=t;
    }
    if(property.until!=null&&(!Number.isFinite(property.until)||property.until<=s.minutes)) return alert("Дата выезда должна быть в будущем.");
    const payers=[property.share?self:null,property.cost>property.share?property.payer:null];
    if(s.bills.some(b=>b.active&&b.home!==property.id&&payers.includes(b.payer)&&sameName(b.name,"Жильё · "+property.name))) return alert("За это жильё уже есть платёж. Останови его в финансах или укажи здесь 0.");
    if(buy){
      if(!property.value||property.value>s.sheet.gold) return alert("Проверь цену и баланс.");
      if(!confirm("Списать "+coins(property.value)+" за покупку?")) return;
      s.sheet.gold=precise(s.sheet.gold-property.value);
    }
    if(h) l.homes[l.homes.indexOf(h)]=property;else l.homes.push(property);
    if(l.stay===property.id) delete l.stay;
    if(l.main===property.id) delete l.main;
    if(temporary) l.stay=property.id;
    if(v.mode==="main") l.main=property.id;
    housingBills(s,property);
    lifeSave(s,(temporary?"Временное проживание":buy?"Покупка":"Жильё")+" · "+property.name+" · владелец "+property.owner,"housing");
  });
}
function propertyManagement(s,h){
  const form=lifeForm(h.name,"housing");
  const price=Math.max(1,h.value*.01);
  for(const [k,title] of [["condition","Ремонт"],["comfort","Комфорт"]]){
    if(h[k]>=100) continue;
    makeButton(form,title+" +10 · "+coins(price),()=>{
      if(s.sheet.gold<price) return alert("Недостаточно средств.");
      s.sheet.gold=precise(s.sheet.gold-price);
      h[k]=Math.min(100,h[k]+10);
      lifeSave(s,title+" · "+h.name+" · −"+coins(price),"housing");
    });
  }
  lifeField(form,"income","Доход от аренды",displayAmount(h.rent?.rate||0),"number");
  lifeField(form,"period","Период",h.rent?.period||"month","",periods);
  form.finish("Сохранить аренду",v=>{
    if(+v.income&&s.sheet.life.main===h.id) return alert("Для сдачи сначала измени статус жилья на дополнительное.");
    h.rent??=incomeSource(h.name,0);
    h.rent.rate=fromDisplay(v.income,h.rent.rate);
    h.rent.enabled=h.rent.rate>0;
    setCadence(s,h.rent,v.period);
    lifeSave(s,h.name+" · "+(h.rent.enabled?"аренда "+rateLabel(h.rent):"аренда прекращена"),"housing");
  });
}

function careerPanel(body,s,l){
  const c=l.career,job=s.sheet.job;
  const status={active:"Трудоустроен",ended:"Без работы"};
  const card=lifeCard(body,job.name||"Профессия не указана",[c.employer,c.hours,c.pause?absenceReasons[c.pause.reason]:status[c.status],job.enabled?rateLabel(job,s):"Без дохода","Уровень "+c.rank+" · в игре "+hoursLabel(c.minutes),"Отношения с руководством · "+Math.round(c.standing)+"/100"].filter(Boolean).join("\n"));
  makeButton(card,"Условия работы",()=>{
    const form=lifeForm("Карьера","career");
    form.insertAdjacentHTML("beforeend",occupationField());
    editOccupation(form,job);
    lifeField(form,"employer","Работодатель",c.employer);
    lifeField(form,"hours","График / выходные",c.hours);
    lifeField(form,"status","Статус",c.status,"",status);
    const standing=lifeField(form,"standing","Отношения",Math.round(c.standing),"number");
    standing.max=100;
    form.finish("Сохранить",v=>{
      readOccupation(form,job,activeMoney,s);
      if(v.status==="ended"){
        job.enabled=false;
        c.finished??=s.minutes;
        delete c.pause;
      }
      if(c.status==="ended"&&v.status==="active") restartCareer(c,s.minutes);
      if(job.name) c.tracked??=s.minutes;
      Object.assign(c,{employer:v.employer,hours:v.hours,status:v.status,standing:+v.standing});
      lifeSave(s,"Карьера · "+job.name+" · "+status[c.status],"career");
    });
  },"btn warn");
  attendancePanel(body,s,"career");
  if(job.name&&c.status==="active"&&!c.pause){
    makeButton(card,"Работать 1 ч",()=>spendTime(s,60,"work","Работа · "+job.name,"career"));
    if(lifeOn("agenda")) makeButton(card,"Запланировать смену",()=>eventForm(s,null,{name:job.name,duration:c.prior?.length||480},"work"));
    const target=40*c.rank;
    const raise=lifeCard(body,"Повышение","Нужно "+target+" ч работы в игре и отношения от 60. При повышении ставка вырастет на 10%.");
    makeButton(raise,"Принять повышение",()=>{
      c.rank++;
      job.rate=precise(job.rate*1.1);
      lifeSave(s,"Повышение · уровень "+c.rank+" · "+rateLabel(job),"career");
    }).disabled=c.minutes<target*60||c.standing<60;
  }
  body.insertAdjacentHTML("beforeend",'<p class="hint">Доход общий с разделом «Финансы». Оплата идёт по выбранному периоду, в том числе в отпуске. График — описание для ведущего. Добавь смены в планы для напоминаний. При включённом штрафе пропуск смены снижает отношения на 5.</p>');
}
function schoolPanel(body,s,l){
  const u=l.school;
  const mean=u.grades.length?(u.grades.reduce((n,g)=>n+g.score,0)/u.grades.length).toFixed(1):"—";
  const card=lifeCard(body,u.name||"Учебное заведение не указано",[u.major,u.graduated?"Диплом получен":u.year&&"Курс "+u.year,u.subjects,u.stipend?.enabled&&(lifeOn("stipend")?"Стипендия · ":"Стипендия на паузе · ")+rateLabel(u.stipend,s),
    "Средний балл · "+mean,"Время учёбы в игре · "+hoursLabel(u.minutes)].filter(Boolean).join("\n"));
  makeButton(card,"Настроить учёбу",()=>{
    const form=lifeForm("Образование","school");
    lifeField(form,"name","Учебное заведение",u.name).required=true;
    lifeField(form,"major","Специальность",u.major);
    lifeField(form,"year","Курс / класс",u.year||"1");
    lifeField(form,"subjects","Предметы",u.subjects);
    lifeField(form,"rate","Стипендия",displayAmount(u.stipend?.rate||0),"number");
    lifeField(form,"period","Период",u.stipend?.period||"month","",periods);
    form.finish("Сохранить",v=>{
      if(!v.name) return;
      u.tracked??=s.minutes;
      Object.assign(u,{name:v.name,major:v.major,year:v.year,subjects:v.subjects});
      u.stipend??=incomeSource("Стипендия",0);
      u.stipend.rate=fromDisplay(v.rate,u.stipend.rate);
      u.stipend.enabled=!u.graduated&&u.stipend.rate>0;
      setCadence(s,u.stipend,v.period);
      lifeSave(s,["Учёба",u.name,u.major].filter(Boolean).join(" · "),"school");
    });
  },"btn warn");
  attendancePanel(body,s,"school");
  if(u.name&&!u.graduated&&!u.pause){
    makeButton(card,"Учиться 1 ч",()=>spendTime(s,60,"study","Учёба · "+u.name,"school"));
    if(lifeOn("agenda")) makeButton(card,"В расписание",()=>eventForm(s,null,{name:u.name,duration:u.prior?.length||90},"study"));
    makeButton(card,"Оценка / экзамен",()=>{
      const form=lifeForm("Результат занятия","school");
      lifeField(form,"subject","Предмет").required=true;
      lifeField(form,"kind","Тип","study","",{study:"Занятие",exam:"Экзамен"});
      const score=lifeField(form,"score","Балл из 100",80,"number");
      score.max=100;score.step=1;
      form.finish("Записать оценку",v=>{
        u.grades.push({subject:v.subject,kind:v.kind,score:+v.score,stamp:clockLabel(s.minutes,s.calendar)});
        lifeSave(s,lifeKinds[v.kind]+" · "+v.subject+" · "+v.score+"/100","school");
      });
    });
    makeButton(card,"Завершить обучение",()=>{
      if(!confirm("Записать получение диплома и остановить стипендию?")) return;
      u.graduated=true;
      u.finished=s.minutes;
      if(u.stipend) u.stipend.enabled=false;
      lifeSave(s,["Получен диплом",u.name,u.major].filter(Boolean).join(" · "),"school");
    });
  }
  if(u.graduated) makeButton(card,"Начать новое обучение",()=>{
    const diplomas=[...(u.diplomas||[]),[u.name,u.major].filter(Boolean).join(" · ")];
    delete l.school;
    prepareLife(s.sheet).school.diplomas=diplomas;
    lifeSave(s,"Диплом сохранён · "+u.name,"school");
  });
  for(const text of u.diplomas||[]) lifeCard(body,"Диплом",text);
  for(const g of u.grades.slice(-12).reverse()) lifeCard(body,g.subject+" · "+g.score+"/100",lifeKinds[g.kind]+" · "+g.stamp);
}
