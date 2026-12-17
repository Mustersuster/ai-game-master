function renderSheet(s){
  const sh=s.sheet;
  const dead=sh.hp<=0;
  const locked=busy||!!s.pending;
  renderStress(s,locked||dead);
  $("sheetHpText").textContent=`♥ ${sh.hp}/${sh.maxHp}`;
  $("sheetHpBar").firstElementChild.style.width=100*sh.hp/sh.maxHp+"%";
  $("sheetHpBar").classList.toggle("low",sh.hp/sh.maxHp<=0.3);
  $("sheetGold").textContent=coins(sh.gold);
  $("clock").hidden=settings.mechTime===false;
  $("clock").textContent=settings.mechTime===false?"":clockLabel(s.minutes,s.calendar);
  $("clock").title=storyDate(s)+" · Открыть календарь";
  renderDashboard(s,locked||dead);
  const next=lifeOn("agenda")&&agendaRows(sh.life,lifeNow(s))[0];
  $("btnLife").textContent=lifeOn("agenda")&&sh.life.offer?"Жизнь · новое":lifeOn("reminders")&&next&&next.time-lifeNow(s)<=reminderLead()?"Жизнь · скоро":"Жизнь";
  $("btnInvTab").textContent="Инвентарь · "+(sh.inventory.length+sh.gear.length);
  const offers=s.offer || settings.mechBills && settings.aiBills!=="off" && s.billOffers.length;
  $("btnFinance").textContent=offers?"Финансы · новое":s.accounts.length?"Финансы · "+s.accounts.length:"Финансы";
  $("btnHero").textContent=s.growth?"Герой · улучшение":"Герой";
  $("sheetDetails").textContent=[s.char.role,s.location].filter(Boolean).join(" · ");
  $("sheetSkills").innerHTML=STAT_KEYS.map(key=>`<span>${STAT_SHORT[key]} <b>${Math.floor(sh.stats[key])}</b></span>`).join("");
  const danger=s.conflict;
  const situation=[s.threat?`${s.threat.name} · ${s.threat.level}/4 · При 4 — ${s.threat.consequence}`:"",
    danger?[danger.name,danger.hp==null?"":danger.hp+(encounterKind(danger)==="battle"?" HP":" очк."),danger.goal,danger.danger].filter(Boolean).join(" · "):"",
    s.deadline&&settings.mechTime!==false?"Паром через "+(s.deadline-s.minutes)+" мин":""
  ].filter(Boolean);
  $("situation").textContent=situation.join(" / ");
  $("btnShop").hidden=!s.shop;
  renderNpcReply(s,locked||dead);
  $("btnTrial").hidden=!s.challenge||!settings.miniGames;
  $("btnFlee").hidden=!danger||!!danger.duel&&lifeOn("tactics");
  $("btnEncounter").hidden=!lifeOn("tactics");
  $("btnDuel").hidden=!danger||!lifeOn("tactics")||dead;
  $("btnDuel").textContent=danger?.duel?"Раунд "+danger.duel.round:"По раундам";
  $("btnDynasty").hidden=$("btnSuccession").hidden=!lifeOn("dynasty");
  $("btnSuccession").textContent=sh.family?.heir?"Наследство":"Выбрать наследника";
  $("btnRetry").hidden=busy||(!s.pending && s.messages.some(m=>m.r==="g"));
  $("btnRetry").textContent=s.pending?"Повторить запрос":"Начать историю";
  $("btnUndo").disabled=busy||!(s.pending||s.undo);
  $("btnUndo").textContent=s.pending?"Отменить запрос":"↶ Отменить ход";
  $("btnUndo").hidden=!s.pending&&!lifeOn("undo");
  $("btnHistory").hidden=!lifeOn("undo")||!lifeOn("history");
  $("btnHistory").disabled=locked||!s.undo;
  $("btnRegen").disabled=locked||!s.undo||s.undo.plan?.local||s.undo.end!==s.messages.length;
  $("btnGameBack").disabled=busy;
  $("btnSettingsGame").disabled=busy;
  for(const el of document.querySelectorAll("#choices button,#sheetbar button,#inAction,#btnSend,#btnFlee,#btnTrial,#btnShop")){
    el.disabled=locked||dead;
  }
  $("btnDynasty").disabled=$("btnSuccession").disabled=locked;
  $("btnDuel").disabled=locked||dead;
  $("btnBook").disabled=busy;
  $("btnStats").disabled=busy;
  $("defeat").hidden=!dead;
  $("btnRecover").hidden=s.char.difficulty==="hard" && !!s.undo && lifeOn("undo");
  $("defeatText").textContent=$("btnRecover").hidden?"Путь героя окончен":"Герой без сознания";
  $("btnMenu").disabled=false;
  $("btnRecover").disabled=locked;
  $("btnMenu").setAttribute("aria-expanded",String($("sheetbar").classList.contains("expanded")));
}
function showHero(){
  openOverlay("Лист героя");
  const s=curSave(), body=$("ovBody");
  const role=roleSkill(s.char.role);
  body.innerHTML=`<h2>${esc(s.char.name)}</h2><p>${esc([s.char.role,s.char.trait].filter(Boolean).join(" · "))}</p>`;
  heroTraitControls(body,s);
  if(settings.mechSkills){
    if(s.char.role) body.insertAdjacentHTML("beforeend",`<p>Специализация · ${STAT_NAMES[role]} +1</p>`);
    for(const k of STAT_KEYS){
      const v=s.sheet.stats[k];
      const next=20*(Math.floor(v/20)+1);
      const row=document.createElement("div");
      row.className="wallet";
      row.innerHTML=`<span>${STAT_NAMES[k]} · ${v.toFixed(2)}<small>${v>=100?"Максимум":"До бонуса "+(next-v).toFixed(2)}</small></span><b>+${Math.floor(v/20)+(s.sheet.talents[k]||0)}</b>`;
      if(settings.sandbox){
        const edit=document.createElement("input");
        Object.assign(edit,{type:"number",min:0,max:100,step:0.01,value:v});
        edit.onchange=()=>{
          s.sheet.stats[k]=Math.max(0,Math.min(100,Number(edit.value)||0));
          sheetChanged(s);
          showHero();
        };
        row.append(edit);
      }
      body.append(row);
    }
    if(s.growth>0){
      body.insertAdjacentHTML("beforeend","<h3>Выбери талант за задание</h3>");
      for(const key of [role,role==="dex"?"wis":"dex"]){
        makeButton(body,STAT_NAMES[key]+" +1",()=>{
          s.sheet.talents[key]=(s.sheet.talents[key]||0)+1;
          s.growth--;
          recordEvent(s,"Новый талант · "+STAT_NAMES[key]+" +1");
          showHero();
        });
      }
    }
  }
  for(const g of Object.values(worn(s))) body.insertAdjacentHTML("beforeend",`<p>${slotNames[g.slot]} · ${esc(g.name)} +${g.bonus}</p>`);
  makeButton(body,settings.mechTime?"Отдых · 1 ч · +3 HP":"Отдых · +3 HP",()=>{
    if(s.conflict) return alert("Сначала заверши конфликт.");
    passage(s,60,"rest");
    if(s.sheet.hp>0) s.sheet.hp=Math.min(s.sheet.maxHp,s.sheet.hp+3);
    recordEvent(s,"Герой отдохнул. HP "+s.sheet.hp);
    closeOverlay();
  },"btn");
  makeButton(body,"Календарь · "+clockLabel(s.minutes,s.calendar),()=>openCalendar(s));
  body.insertAdjacentHTML("beforeend","<h3>Вдвоём на одном устройстве</h3>");
  if(s.partner){
    makeButton(body,"Передать ход · "+s.partner.char.name,()=>{
      const {char,sheet,growth}=s;
      s.char=s.partner.char;
      s.sheet=s.partner.sheet;
      s.growth=s.partner.growth||0;
      s.partner={char,sheet,growth};
      recordEvent(s,"Ход переходит к "+s.char.name);
      refreshGame(s);
      closeOverlay();
    });
  }else{
    const options=document.createElement("details");
    options.className="partnerChoice";
    options.innerHTML="<summary></summary><div></div>";
    const partnerTraits=traitPicker(options.lastElementChild,randomTraits());
    const describe=()=>{
      const ids=partnerTraits.value();
      options.firstElementChild.textContent="Характер напарника · "+(traitNames({traits:ids})||"выбери три черты");
    };
    describe();
    options.lastElementChild.addEventListener("click",describe);
    body.append(options);
    const form=document.createElement("form");
    form.className="formGrid";
    form.innerHTML='<input type="text" placeholder="Имя напарника" required maxlength="40"><input type="text" required maxlength="80" placeholder="Роль"><button class="btn wide">Добавить второго героя</button>';
    form.onsubmit=e=>{
      e.preventDefault();
      const name=form.elements[0].value.trim(),role=form.elements[1].value.trim();
      if(!name||!role||sameName(name,s.char.name)) return alert("Выбери другое имя и роль.");
      if(partnerTraits.value().length!==3) options.open=true;
      if(!partnerTraits.validate()) return;
      const char={...s.char,name,role,trait:"",traits:partnerTraits.value(),hobby:""};
      const sheet={hp:20,maxHp:20,gold:fromDisplay(resolvedStartGold()),inventory:[],stats:{str:17,con:17,dex:17,int:17,wis:16,cha:16}};
      prepareSave({char,sheet,messages:[]});
      s.partner={char,sheet};
      recordEvent(s,"Присоединился второй герой · "+name+" · "+role);
      showHero();
    };
    body.append(form);
  }
}
function buildInvPanel(){
  const s=curSave(), sh=s.sheet, body=$("ovBody");
  body.innerHTML='<p class="hint">Выбери снаряжение в каждом слоте. До первого выбора действует лучший доступный предмет.</p>';
  const equipped=worn(s);
  const gear=equipment(sh);
  for(const [slot,label] of Object.entries(slotNames)){
    const items=gear.filter(g=>g.slot===slot);
    if(!items.length && sh.loadout[slot]===undefined) continue;
    const field=document.createElement("label");
    field.textContent=label;
    const select=document.createElement("select");
    select.add(new Option("Автовыбор","auto"));
    select.add(new Option("Снять","none"));
    items.forEach((g,i)=>select.add(new Option(g.name+" +"+g.bonus,String(i))));
    if(sh.loadout[slot]===null) select.value="none";
    else if(sh.loadout[slot]!==undefined){
      const i=items.findIndex(g=>g.name===sh.loadout[slot]);
      select.value=i<0?"none":String(i);
    }
    select.onchange=()=>{
      if(select.value==="auto") delete sh.loadout[slot];
      else sh.loadout[slot]=select.value==="none"?null:items[Number(select.value)].name;
      recordEvent(s,label+" · "+(worn(s)[slot]?.name||"снято"));
      buildInvPanel();
    };
    field.append(select);
    body.append(field);
  }
  if(settings.sandbox){
    const field=panelInput("Добавить предмет");
    body.append(field);
    makeButton(body,"Добавить",()=>{if(field.value.trim()) addItem(field.value.trim());buildInvPanel();});
  }
  const names=sh.inventory.concat(sh.gear.map(g=>g.name));
  if(!names.length) body.insertAdjacentHTML("beforeend","<p>Рюкзак пуст</p>");
  for(const name of new Set(names)){
    const count=names.filter(x=>x===name).length;
    const g=gear.find(x=>x.name===name);
    const use=g?null:consumableFor(name);
    const type=g?slotNames[g.slot]+" +"+g.bonus+(equipped[g.slot]?.name===name?" · надето":""):use?"Расходник":/стрелы/i.test(name)?"Боезапас":"Предмет";
    const row=document.createElement("div");
    row.className="shopitem";
    row.innerHTML=`<span class="nm">${esc(name)} × ${count}<small>${type}</small></span>`;
    if(!g) makeButton(row,"Применить",()=>{
      if(use) useConsumable(name);
      else{
        if(/стрелы/i.test(name)) sh.inventory.splice(sh.inventory.indexOf(name),1);
        recordEvent(s,"Использовано · "+name);
      }
      if(curSave().sheet.hp>0) buildInvPanel(); else closeOverlay();
    });
    if(g && equipped[g.slot]?.name!==name) makeButton(row,"Экипировать",()=>{
      sh.loadout[g.slot]=name;
      recordEvent(s,"Экипировано · "+name);
      buildInvPanel();
    });
    if(settings.sandbox) makeButton(row,"×",()=>{
      if(sh.inventory.includes(name)) sh.inventory.splice(sh.inventory.indexOf(name),1);
      else sh.gear.splice(sh.gear.findIndex(x=>x.name===name),1);
      sheetChanged(s);
      buildInvPanel();
    });
    body.append(row);
  }
}
function shopPrice(name){
  const product=Object.values(SHOP_TYPES).flatMap(x=>x.items).find(x=>x[0]===name);
  return Math.max(1,Math.floor((product?.[1]||2)/2));
}
function openShop(){
  const s=curSave(), sh=s.sheet;
  const shop=SHOP_TYPES[s.shop.type];
  const merchant=settings.mechNPC!==false&&s.npcs.find(n=>sameName(n.name,s.shop.merchant));
  const discount=merchant?.attitude==="friend"?0.85:merchant?.attitude==="enemy"?1.25:1;
  openOverlay(shop.title);
  const body=$("ovBody");
  body.innerHTML=`<div class="wallet">${esc(s.shop.merchant||"Торговец")} ${discount===1?"":discount<1?"−15%":"+25%"}<b>${coins(sh.gold)}</b></div>`;
  const modern=["cyberpunk","space","adventure"].includes(s.char.genre);
  const items=shop.items.slice();
  if(s.shop.type==="market") items.push(...SHOP_TYPES[modern?"tech":"magic"].items.slice(0,2));
  for(const [name,base,icon] of items){
    const price=Math.ceil(base*discount);
    const row=document.createElement("div");
    row.className="shopitem";
    row.innerHTML=`<span class="nm">${icon} ${esc(name)}</span>`;
    const exchange=sh.inventory.find(x=>shopPrice(x)>=price && x!==name);
    function buy(trade){
      if(trade) sh.inventory.splice(sh.inventory.indexOf(exchange),1);
      else sh.gold-=price;
      if(name==="Комната на ночь"){
        passage(s,480,"sleep",75);
        if(sh.hp>0) sh.hp=sh.maxHp;
      }else if(name==="Ванна и прачечная") sh.hp=Math.min(sh.maxHp,sh.hp+2);
      else if(name==="Заточить клинок"){
        const item=worn(s).weapon;
        if(!item || item.bonus>=7) return alert("Выбери снаряжение с бонусом ниже +7.");
        const original=sh.gear.find(g=>g.name===item.name);
        if(original) original.bonus++;
        else{
          sh.items=(sh.items||[]).filter(g=>g.name!==item.name);
          sh.items.push({...item,bonus:item.bonus+1});
        }
      }else if(name==="Подковать коня") s.fastTravel=true;
      else sh.inventory.push(name);
      recordEvent(s,`${name} · ${trade?"обмен на "+exchange:"−"+coins(price)}`);
      if(sh.hp>0) openShop(); else closeOverlay();
    }
    if(exchange) makeButton(row,"Обмен",()=>{if(confirm("Отдать «"+exchange+"» за «"+name+"»?")) buy(true);});
    makeButton(row,coins(price),()=>buy(false),"btn small").disabled=sh.gold<price;
    body.append(row);
  }
  if(sh.inventory.length) body.insertAdjacentHTML("beforeend","<h3>Продать</h3>");
  for(const name of new Set(sh.inventory)){
    const price=shopPrice(name);
    makeButton(body,name+" · +"+coins(price),()=>{
      sh.gold+=price;
      s.stats.goldEarned+=price;
      sh.inventory.splice(sh.inventory.indexOf(name),1);
      recordEvent(s,"Продано · "+name+" +"+coins(price));
      openShop();
    });
  }
}
function routeList(s,body){
  const routes=s.routes.filter(r=>[r.from,r.to].includes(s.location));
  body.insertAdjacentHTML("beforeend",`<h3>${esc(s.location||"Неизведанные земли")}</h3><p class="hint">${s.routes.map(r=>esc(r.from)+" ↔ "+esc(r.to)).join("<br>")||"Здесь появятся пути между посещёнными местами."}</p>`);
  for(const route of routes){
    const to=route.from===s.location?route.to:route.from;
    const minutes=s.fastTravel?Math.ceil(route.minutes/2):route.minutes;
    const duration=settings.mechTime?minutes+" мин · ":"";
    makeButton(body,`${to} · ${duration}${route.risk}`,()=>{
      closeOverlay();
      requestPlan(s,{text:"Отправляюсь в "+to,minutes});
    });
  }
}
function bookMarks(s,body){
  const title=panelInput("Название главы или закладки");
  body.append(title);
  makeButton(body,"Сохранить закладку",()=>{
    s.marks.push({label:title.value.trim()||"Глава "+(s.marks.length+1),index:Math.max(0,s.messages.length-1)});
    putSave(s);
    openBookPanel();
  });
  for(const m of s.marks) makeButton(body,m.label,()=>{
    closeOverlay();
    $("log").querySelectorAll(".msg")[m.index+(s.earlier?1:0)]?.scrollIntoView({block:"start"});
  });
}
function initPanels(){
  initDashboard();
  $("startJob").innerHTML=occupationField();
  editOccupation($("startJob"),incomeSource("",0));
  $("btnMenu").onclick=()=>{
    const open=$("sheetbar").classList.toggle("expanded");
    $("btnMenu").setAttribute("aria-expanded",String(open));
    $("sheetbar").scrollTop=0;
  };
  $("sheetbar").addEventListener("click",e=>{
    if(e.target.closest("button")&&e.target.id!=="btnMenu") $("sheetbar").classList.remove("expanded");
  });

  $("btnLife").onclick=()=>openLife();
  $("btnDuel").onclick=$("btnEncounter").onclick=openEncounter;
  $("btnDynasty").onclick=$("btnSuccession").onclick=openDynasty;
  $("btnHero").onclick=showHero;
  $("btnStress").onclick=openStress;
  $("btnShop").onclick=openShop;
  $("btnFinance").onclick=()=>openFinance();
  $("sheetGold").onclick=()=>openFinance();
  $("btnTrial").onclick=showChallenge;
  $("btnFlee").onclick=()=>sendAction("!Отступаю, ищу путь к спасению");
  $("btnUndo").onclick=undoTurn;
  $("btnHistory").onclick=showTurnHistory;
  $("btnRegen").onclick=regenerate;
  $("btnRetry").onclick=()=>{const s=curSave(); if(s.pending) runPending(s); else beginAdventure(s);};
  $("btnRecover").onclick=()=>{
    const s=curSave();
    s.sheet.hp=Math.ceil(s.sheet.maxHp/3);
    s.sheet.drunk=0;
    s.sheet.thirst=Math.max(20,s.sheet.thirst);
    s.sheet.satiety=Math.max(20,s.sheet.satiety);
    delete s.conflict;
    recordEvent(s,"Герой пришёл в себя раненым в плену. Нужно выбраться.");
    renderChoices([]);
    if(needsHabit(s)) showHabitChoice();
  };
  $("inAction").oninput=e=>$("preview").textContent=previewAction(curSave(),e.target.value);
  document.addEventListener("keydown",e=>{if(e.key==="Escape") closeOverlay();});
  setInterval(timeTick,1000);
}
