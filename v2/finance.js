// Each contributor keeps their own balance of fractional earnings between ticks.
const accountTypes = {business:"Бизнес", company:"Компания", guild:"Братство", other:"Объединение"};
const signed = n => (n > 0 ? "+" : "") + coins(n);
function amount(value, max = 1000000){
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 && n <= max ? n : 0;
}
function incomeSource(name, rate){
  return {name, rate, fraction:0, total:0};
}
function cadence(key,source){
  const options={flow:"Постепенно за час",...periods};
  return `<select aria-label="Период начисления" class="${key}">${Object.entries(options).map(([k,title])=>`<option value="${k}" ${source?.period===k?"selected":""}>${title}</option>`).join("")}</select>`;
}
function setCadence(s,source,period){
  if((source.period||"flow")===period) return;
  source.period=period;
  delete source.next;
  if(period!=="flow"){
    source.anchorDay=calendarDate(s.minutes,s.calendar).getUTCDate();
    source.next=nextPayment(s,source,s.minutes);
  }
}
function rateLabel(source,s){
  if(!source) return coins(0);
  const label=coins(source.rate);
  if(!source.period||source.period==="flow") return label+"/ч";
  const date=s&&source.next!=null?" · "+clockLabel(source.next,s.calendar):"";
  return label+" · "+periods[source.period]+date;
}
function nextHour(s,source){
  if(!source) return 0;
  return source.next!=null&&source.next>s.minutes+60?0:source.rate;
}
function occupationField(){
  return `<label class="wide">Чем занимаюсь
    <input type="text" class="jobName" maxlength="120" placeholder="Например, доставляю письма по городу"></label>
    <label class="checkrow"><input type="checkbox" class="jobEnabled">Получаю доход</label>
    <label>Доход<input type="number" class="jobRate" min="0" max="1000000" value="0" disabled>${cadence("jobPeriod")}</label>`;
}
function editOccupation(root,job){
  root.querySelector(".jobName").value=job.name;
  const enabled=root.querySelector(".jobEnabled"), rate=root.querySelector(".jobRate");
  const period=root.querySelector(".jobPeriod");
  period.value=job.period||"flow";
  enabled.checked=!!job.enabled;
  rate.value=displayAmount(job.rate);
  const sync=()=>{
    period.disabled=rate.disabled=!enabled.checked;
    rate.required=enabled.checked;
    rate.min=enabled.checked?0.01:0;
    rate.step="0.01";
  };
  enabled.onchange=sync;
  sync();
}
function readOccupation(root,job,money=activeMoney,s){
  setCadence(s,job,root.querySelector(".jobPeriod").value);
  job.name=root.querySelector(".jobName").value.trim();
  job.enabled=root.querySelector(".jobEnabled").checked;
  job.rate=fromDisplay(root.querySelector(".jobRate").value,job.rate,money);
}
function showOccupation(body,s){
  const job=s.sheet.job;
  const box=document.createElement("details");
  box.className="occupation";
  box.innerHTML=`<summary>Моё занятие · ${job.enabled?"+"+rateLabel(job,s):"без дохода"}</summary>
    <form class="formGrid">${occupationField()}
    <div class="wide hint">Начислено за всё время · ${coins(job.total)}. Личный заработок поступает в кошелёк героя.</div>
    <button class="btn wide">Сохранить занятие</button></form>`;
  editOccupation(box,job);
  box.querySelector("form").onsubmit=e=>{
    e.preventDefault();
    readOccupation(box,job,activeMoney,s);
    const c=s.sheet.life.career;
    if(job.enabled&&c.status==="ended") restartCareer(c,s.minutes);
    if(job.name) c.tracked??=s.minutes;
    recordEvent(s,`${s.char.name} · ${job.name||"Занятие не указано"} · ${job.enabled?rateLabel(job)+" в кошелёк":"без регулярного дохода"}`);
    openFinance();
  };
  body.append(box);
}
function makeAccount(type, name, revenue, costs){
  return {
    id:uid(), type, name, balance:0, sources:[], history:[], days:[],
    sales:incomeSource("Выручка",revenue), costs:incomeSource("Расходы",costs),
    spent:0, deposits:0, withdrawals:0
  };
}
function headcount(a){
  return a.sources.length+(a.staff?.count||0);
}
function staffFlows(a){
  return a.staff?.count?[...a.sources,a.staff]:a.sources;
}
function resizeStaff(a,count){
  const group=a.staff;
  group.count=count;
  for(const flow of [group,group.salary]) flow.rate=precise(flow.perPerson*count);
}
function payroll(a,s){
  return staffFlows(a).reduce((sum,p)=>sum+(p.paused?0:nextHour(s,p.salary)),0);
}
function hourly(account,save){
  const income=account.earning===false?0:nextHour(save,account.sales)+staffFlows(account).reduce((sum,p)=>sum+(p.paused?0:nextHour(save,p)),0);
  const due=settings.mechBills?save.bills.filter(b=>b.active && (!b.home||lifeOn("housing")&&(b.until==null||b.next<=b.until)) && b.payer===payerKey(save,account) && b.next<=save.minutes+60):[];
  return income-nextHour(save,account.costs)-payroll(account,save)-due.reduce((sum,b)=>sum+b.amount,0);
}
function accrueSource(source,minutes,s){
  if(source.next!=null){
    if(source.next>s.minutes+minutes) return 0;
    source.next=nextPayment(s,source,source.next);
    source.total=precise(source.total+source.rate);
    return source.rate;
  }
  const earned=source.fraction+source.rate*minutes;
  const whole=activeMoney.code==="GOLD"?Math.floor(earned/60):precise(earned/60);
  source.fraction=precise(earned-whole*60);
  source.total=precise(source.total+whole);
  return whole;
}
function ledgerEntry(account, time, label, value, category, calendar, scheduled=false){
  if(!value) return;
  if(!Number.isFinite(value) || Math.abs(account.balance + value)>1e12) throw Error("Превышен лимит счёта");
  account.balance=precise(account.balance+value);
  // At midnight gradual earnings close yesterday, a fixed payday opens today.
  const day=gameDay(scheduled||category==="transfer"||category==="spend"?time:time-1,calendar);
  let record=account.days.at(-1);
  if(record?.day!==day){
    const previous=record?.day>day;
    record=previous?account.days.at(-2):null;
    if(record?.day!==day){
      record={day,income:0,costs:0,transfers:0};
      account.days.splice(account.days.length-(previous?1:0),0,record);
    }
  }
  if(category==="income") record.income += value;
  else if(category==="salary"){
    record.payroll=precise((record.payroll||0)-value);
    record.costs=precise(record.costs-value);
  }else if(category==="costs" || category==="spend") record.costs -= value;
  else record.transfers += value;
  account.history.push({time,label,value,stamp:clockLabel(time,calendar)});
  if(account.history.length>100) account.history.shift();
}
function accrue(save, minutes){
  let remaining = minutes;
  const active=save.bills.filter(b=>b.active&&(!b.home||lifeOn("housing")));
  if(save.bills.some(b=>b.home&&!lifeOn("housing"))){
    for(const b of save.bills) if(b.home&&b.active) b.next+=minutes;
  }
  const passive=[save,save.partner].filter(h=>h?.sheet.life).flatMap(h=>
    lifeIncome(h).map(row=>({...row,sheet:h.sheet})));
  const enabledFlow=(flow,key)=>flow.enabled&&lifeOn(key)&&lifeOn(key==="housing"?"rent":"stipend");
  const charges=new Map(), proceeds=new Map();
  if(!settings.mechBills){
    for(const bill of active) bill.next+=minutes;
  }
  while(remaining > 0){
    // Settle income through each due date before charging rent, including on long trips.
    let span = Math.min(remaining,1440-clockMinute(save.minutes,save.calendar));
    if(settings.mechBills){
      for(const bill of active) span=Math.min(span,Math.max(1,bill.next-save.minutes));
    }
    // Split at exact payday boundaries. Suspended contracts retain their remaining time.
    const frozen=[];
    function schedule(source,paused){
      if(source?.next==null) return;
      if(paused) frozen.push(source);
      else span=Math.min(span,Math.max(1,source.next-save.minutes));
    }
    for(const {flow,key} of passive) schedule(flow,!enabledFlow(flow,key));
    for(const sh of [save.sheet,save.partner?.sheet]) schedule(sh?.job,!sh?.job?.enabled||sh.hp<=0);
    for(const a of save.accounts){
      schedule(a.sales,a.earning===false);
      schedule(a.costs,false);
      for(const p of staffFlows(a)){
        schedule(p,p.paused||a.earning===false);
        schedule(p.salary,p.paused);
      }
    }
    for(const source of frozen) source.next+=span;
    const end = save.minutes + span;
    for(const sheet of [save.sheet,save.partner?.sheet]){
      if(!sheet?.job?.enabled || sheet.hp<=0) continue;
      const earned=accrueSource(sheet.job,span,save);
      sheet.gold+=earned;
      save.stats.goldEarned+=earned;
    }
    for(const {flow,key,sheet} of passive){
      if(!enabledFlow(flow,key)) continue;
      const earned=accrueSource(flow,span,save);
      sheet.gold=precise(sheet.gold+earned);
      save.stats.goldEarned=precise(save.stats.goldEarned+earned);
      if(earned) proceeds.set(flow,precise((proceeds.get(flow)||0)+earned));
    }
    for(const account of save.accounts){
      for(const source of [account.sales,...staffFlows(account),account.costs]){
        const expense = source===account.costs;
        if(source.paused || (!expense && account.earning===false)) continue;
        const whole=accrueSource(source,span,save);
        ledgerEntry(account,end,source.name,expense ? -whole : whole,expense ? "costs" : "income",save.calendar,source.next!=null);
      }
      for(const p of staffFlows(account)){
        if(!p.salary || p.paused) continue;
        const pay=accrueSource(p.salary,span,save);
        ledgerEntry(account,end,"Зарплата · "+p.name,-pay,"salary",save.calendar,p.salary.next!=null);
        account.wages=precise((account.wages||0)+pay);
      }
    }
    remaining -= span;
    save.minutes = end;
    if(settings.mechBills){
      for(const bill of active){
        if(bill.next>end) continue;
        if(bill.home&&bill.until!=null&&bill.next>bill.until){bill.active=false;bill.next=end+remaining+1;continue;}
        bill.owed=precise(bill.owed+bill.amount);
        const paid=payDue(save,bill);
        charges.set(bill,precise((charges.get(bill)||0)+paid));
        bill.next=nextPayment(save,bill,end);
      }
    }
  }
  for(const [flow,earned] of proceeds){
    const school=passive.some(x=>x.flow===flow&&x.key==="school");
    save.messages.push({r:"s",t:(school?"Стипендия":"Аренда · "+flow.name)+" · +"+coins(earned)});
  }
  for(const [bill,paid] of charges){
    const payer=payerFor(save,bill.payer);
    const debt=bill.owed?" · долг "+coins(bill.owed):"";
    save.messages.push({r:"s",t:`${payer?.name||""} · ${bill.name} · списано ${coins(paid)}${debt}`});
  }
}
function recordFinance(save, text, index){
  recordEvent(save,text);
  openFinance(index);
}
function makeButton(parent, text, handler, style="iconbtn"){
  const b=document.createElement("button");
  b.type="button";
  b.className=style;
  b.textContent=text;
  b.addEventListener("click",handler);
  parent.append(b);
  return b;
}
function leaderChoices(save,account){
  const choices=[];
  function add(name,role){
    if(name && !choices.some(p=>sameName(p.name,name))) choices.push({name,role});
  }
  add(save.primaryHero,"Главный герой");
  add(save.char.name,"Второй герой");
  add(save.partner?.char.name,"Второй герой");
  for(const p of account.sources||account.members||[]) add(p.name,"Участник");
  for(const npc of save.npcs) add(npc.name,npc.role||"Знакомый");
  for(const a of save.accounts){
    for(const p of a.sources) add(p.name,a.name);
    add(a.leader,a.name);
  }
  return choices;
}
function leaderField(save,account){
  const select=$("accLeader"), custom=$("leaderName");
  const choices=leaderChoices(save,account);
  select.add(new Option("Без руководителя","none"));
  for(const p of choices) select.add(new Option(p.name+" · "+p.role,p.name));
  select.add(new Option("Вписать имя…","custom"));
  const current=account.leader??save.primaryHero;
  const choice=choices.find(p=>sameName(p.name,current));
  select.value=choice?.name || (current?"custom":"none");
  if(!choice) custom.value=current;
  select.onchange=()=>{
    custom.required=select.selectedIndex===select.options.length-1;
    custom.parentElement.hidden=!custom.required;
    custom.setCustomValidity("");
  };
  custom.oninput=()=>custom.setCustomValidity("");
  select.onchange();
}
function leadership(a){
  return a.leader?"Руководитель · "+a.leader:"Без руководителя";
}
function accountForm(save, account, offer){
  const body=$("ovBody");
  const a = account || offer || {};
  const kind = a.type || "business";
  const existing = account && save.accounts.indexOf(account);
  const form=document.createElement("form");
  form.className="formGrid";
  form.innerHTML=`<label>Тип<select id="accType">${Object.entries(accountTypes).map(([k,label])=>`<option value="${k}">${label}</option>`).join("")}</select></label>
    <label>Название<input type="text" required id="accName" maxlength="55" placeholder="Северный ветер"></label>
    <label class="wide">Общее описание<textarea id="accDescription" rows="3" maxlength="1200" placeholder="История, цели, правила, влияние и связи…"></textarea></label>
    <label class="wide">Чем занимается организация<input type="text" id="accActivity" maxlength="140" placeholder="Например, перевозит грузы по реке"></label>
    <label class="wide">Кто руководит<select id="accLeader"></select></label>
    <label class="wide" hidden>Имя руководителя<input type="text" id="leaderName" maxlength="60" placeholder="Введи имя"></label>
    <label class="checkrow wide"><input type="checkbox" id="accEnabled">Получать выручку и взносы участников</label>
    <label>Выручка<input type="number" id="accSales" required min="0" max="1000000">${cadence("periodSales",a.sales)}</label>
    <label>Расходы<input type="number" id="accCost" required min="0" max="1000000">${cadence("periodCost",a.costs)}</label>
    <p class="hint wide">Взносы прибавляются к выручке. Общую численность и ставки сотрудников можно задать в разделе «Команда» после открытия счёта. Расходы и зарплаты списываются даже при отключённом доходе и могут привести к долгу.</p>
    <button class="btn warn wide">${account?"Сохранить изменения":"Открыть счёт"}</button>`;
  moneyInputs(form);
  body.append(form);
  $("accType").value=kind;
  $("accName").value=a.name||"";
  $("accDescription").value=a.description||"";
  $("accActivity").value=a.activity||"";
  leaderField(save,a);
  $("accEnabled").checked=a.earning!==false;
  $("accEnabled").onchange=()=>$("accSales").disabled=!$("accEnabled").checked;
  $("accEnabled").onchange();
  $("accSales").value=displayAmount(a.sales?.rate ?? a.revenue ?? 0);
  $("accCost").value=displayAmount(a.costs?.rate ?? a.expenses ?? 0);
  form.onsubmit=e=>{
    e.preventDefault();
    const type=$("accType").value;
    const name=$("accName").value.trim();
    if(!name || save.accounts.some(x=>x!==account && sameName(name,x.name))) return alert("Укажи уникальное название.");
    const select=$("accLeader"),custom=$("leaderName");
    if(custom.required && !custom.value.trim()){
      custom.setCustomValidity("Введи имя руководителя.");
      return custom.reportValidity();
    }
    const rate=fromDisplay($("accSales").value,a.sales?.rate), costs=fromDisplay($("accCost").value,a.costs?.rate);
    const target=account||makeAccount(type,name,rate,costs);
    target.type=type;
    target.name=name;
    target.description=$("accDescription").value.trim();
    target.leader=custom.required?custom.value.trim():select.selectedIndex===0?"":select.value;
    target.activity=$("accActivity").value.trim();
    target.earning=$("accEnabled").checked;
    setCadence(save,target.sales,form.querySelector(".periodSales").value);
    target.sales.rate=rate;
    setCadence(save,target.costs,form.querySelector(".periodCost").value);
    target.costs.rate=costs;
    if(!account) save.accounts.push(target);
    if(offer){
      for(const member of offer.members) addSource(save,target,member.name,member.rate);
      delete save.offer;
    }
    recordFinance(save,`${account?"Новые условия":"Открыт счёт"} «${name}». ${leadership(target)}. Баланс ${coins(target.balance)}, за ближайший час ${signed(hourly(target,save))}.`,account ? existing : save.accounts.length-1);
  };
}
function addSource(save,a,name,rate){
  if(!name || [save.char,save.partner?.char].some(h=>h&&sameName(h.name,name)) ||
     a.sources.some(p=>sameName(p.name,name))) return false;
  a.sources.push(incomeSource(name,rate));
  return true;
}
function financeOffer(save,raw){
  if(!raw || typeof raw.name!=="string" || save.offer) return;
  const name=raw.name.trim().slice(0,55);
  if(!name || save.accounts.some(x=>sameName(x.name,name))) return;
  const members=(Array.isArray(raw.members)?raw.members:[]).slice(0,12)
    .filter(x=>typeof x?.name==="string").map(x=>({name:x.name.trim().slice(0,40),rate:fromDisplay(x.rate)}));
  save.offer={name,activity:clean(raw.activity,140),description:clean(raw.description,1200),
    leader:typeof raw.leader==="string"?clean(raw.leader,60):save.primaryHero,type:Object.hasOwn(accountTypes,raw.type)?raw.type:"business",
    revenue:fromDisplay(raw.revenue),expenses:fromDisplay(raw.expenses),members};
}
function openFinance(index){
  const s=curSave();
  openOverlay("Финансы");
  const body=$("ovBody");
  body.innerHTML=`<div class="wallet"><span>${esc(s.char.name)} · кошелёк</span><b>${coins(s.sheet.gold)}</b></div>
    <p class="hint">${settings.mechTime ? storyDate(s)+" · Начисления идут и во время отдыха и дороги. Смена периода запускает новый срок от текущего момента." : "Время отключено. Начисления приостановлены."}</p>`;
  const a=s.accounts[index];
  if(a){
    makeButton(body,"← Все счета",()=>openFinance());
    showReport(body,s,a,index);
    return;
  }
  showOccupation(body,s);
  billsButton(body,s);
  billProposals(body,s);
  currencyPanel(body,s);
  if(s.offer){
    const card=document.createElement("div");
    card.className="panel";
    card.innerHTML=`<b>Из истории · ${esc(s.offer.name)}</b><p>${esc(s.offer.members.map(m=>m.name+" +"+coins(m.rate)+"/ч").join(" · "))}</p>`;
    makeButton(card,"Проверить условия",()=>{openOverlay("Условия из истории");accountForm(s,null,s.offer);});
    makeButton(card,"Отклонить",()=>{delete s.offer;putSave(s);renderSheet(s);openFinance();});
    body.append(card);
  }
  for(const [i,account] of s.accounts.entries()){
    const btn=makeButton(body,"",()=>openFinance(i),"accountLine");
    btn.innerHTML=`<span>${esc(accountTypes[account.type])} · Команда · ${headcount(account)}<strong>${esc(account.name)}</strong><small>${esc(leadership(account))}</small></span>
      <span>Ближайший час ${signed(hourly(account,s))}<strong>${coins(account.balance)} ›</strong></span>`;
  }
  if(!s.accounts.length){
    body.insertAdjacentHTML("beforeend","<h3>Бизнес и общая казна</h3><p>Открой счёт для лавки, компании или братства. Вкладчики будут пополнять его своим заработком.</p>");
    accountForm(s);
  }else makeButton(body,"＋ Новый счёт",()=>{openOverlay("Новый счёт");accountForm(s);},"btn warn");
}
function showReport(body,s,a,index){
  const members=a.sources.reduce((total,m)=>total+m.total,(a.pastIncome||0)+(a.staff?.total||0));
  const expenses=a.costs.total+a.spent+(a.wages||0);
  const profit=a.sales.total+members-expenses;
  const metrics=[
    ["Баланс",coins(a.balance)],["За ближайший час",signed(hourly(a,s))],
    ["Выручка",coins(a.sales.total)],["Вклады команды",coins(members)],
    ["Все расходы",coins(expenses)],["Прибыль с взносами",signed(profit)]
  ];
  body.insertAdjacentHTML("beforeend",`<h2>${esc(a.name)}</h2>
    <div class="accountHead"><b>${esc(leadership(a))}</b></div>
    <p>${esc(a.activity||accountTypes[a.type])}</p>
    ${a.description?`<details class="orgDescription"><summary>Общее описание</summary><p>${esc(a.description)}</p></details>`:""}
    <section class="metrics">${metrics.map(([label,n])=>`<div>${label}<strong>${n}</strong></div>`).join("")}</section>
    <p class="hint">${a.earning===false?"Выручка и взносы отключены":"Выручка "+rateLabel(a.sales,s)} · расходы ${rateLabel(a.costs,s)}<br>Внесено переводами ${coins(a.deposits)} · выведено ${coins(a.withdrawals)}</p>
    <div class="wages">Зарплаты за ближайший час · ${coins(payroll(a,s))} · всего ${coins(a.wages||0)}</div>
    <section id="finChart"></section>`);
  drawReport(a,s,7);
  makeButton(body.querySelector(".accountHead"),"Команда · "+headcount(a),()=>$("teamHeading").scrollIntoView({block:"start"}));
  makeButton(body.querySelector(".accountHead"),"Условия счёта",()=>{openOverlay("Организация и счёт");accountForm(s,a);});
  billsButton(body.querySelector(".accountHead"),s,index);
  const form=document.createElement("form");
  form.className="formGrid";
  form.innerHTML=`<label>Операция<select id="operation"><option value="deposit">Внести из кошелька</option>
    <option value="withdraw">Забрать в кошелёк</option><option value="spend">Оплатить из казны</option>
    ${s.accounts.map((target,i)=>i===index?"":`<option value="${i}">Перевести · ${esc(target.name)}</option>`).join("")}</select></label>
    <label>Сумма<input id="money" type="number" min="1" max="1000000000" required></label>
    <input id="purpose" type="text" maxlength="70" placeholder="Назначение платежа"><button class="btn">Провести</button>`;
  moneyInputs(form);
  body.append(form);
  form.onsubmit=e=>{
    e.preventDefault();
    const op=$("operation").value;
    const deposit=op==="deposit";
    const available=deposit?s.sheet.gold:a.balance;
    const n=fromDisplay($("money").value,available);
    if(n<=0 || available<n) return alert("Недостаточно средств.");
    const destination=s.accounts[Number(op)];
    const reason=$("purpose").value.trim();
    if(op==="spend"&&!reason) return alert("Укажи, за что платишь.");
    if(deposit || op==="withdraw") s.sheet.gold+=deposit?-n:n;
    if(destination){
      ledgerEntry(destination,s.minutes,"Из «"+a.name+"»",n,"transfer",s.calendar);
      destination.deposits+=n;
    }
    if(deposit) a.deposits+=n;
    else if(op==="spend") a.spent+=n;
    else a.withdrawals+=n;
    const label=[$("operation").selectedOptions[0].textContent,s.char.name,reason].filter(Boolean).join(" · ");
    ledgerEntry(a,s.minutes,label,deposit?n:-n,op==="spend"?"spend":"transfer",s.calendar);
    recordFinance(s,`${a.name} · ${label} · ${signed(deposit?n:-n)}`,index);
  };
  teamPanel(body,s,a,index);
  body.insertAdjacentHTML("beforeend",`<details><summary>Операции · последние ${a.history.length}</summary>${a.history.slice().reverse().map(row=>`<div class="wallet"><span>${esc(row.label)}<small>${esc(row.stamp||clockLabel(row.time,s.calendar))}</small></span>${signed(row.value)}</div>`).join("")}</details>`);
}
