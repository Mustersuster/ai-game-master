const periods={hour:"Каждый час",day:"Каждый день",week:"Каждую неделю",month:"Каждый месяц"};
const fixedIntervals={hour:60,day:1440,week:10080};
function payerKey(s,account){
  return account?"account:"+account.id:"hero:"+s.char.name;
}
function payerFor(s,key){
  for(const hero of [s,s.partner]){
    if(hero && key==="hero:"+hero.char.name) return {name:hero.char.name,sheet:hero.sheet};
  }
  const account=s.accounts.find(a=>key==="account:"+a.id);
  if(account) return {name:account.name,account};
}
function nextPayment(s,bill,from){
  if(Object.hasOwn(fixedIntervals,bill.period)) return from+fixedIntervals[bill.period];
  // Keep the original day, including after February or another shorter month.
  const date=calendarDate(from,s.calendar);
  const year=date.getUTCFullYear(),month=date.getUTCMonth();
  const last=new Date(midnight(year,month+2,0)).getUTCDate();
  const next=midnight(year,month+1,Math.min(bill.anchorDay,last));
  const current=midnight(year,month,date.getUTCDate());
  return from+(next-current)/60000;
}
function findBill(s,item){
  return s.bills.find(b=>b.payer===item.payer && sameName(b.name,item.name));
}
function saveBill(s,item,existing=findBill(s,item)){
  if(item.cancel){
    if(!existing) return;
    existing.active=false;
    return;
  }
  const bill=existing||{id:uid(),owed:0,paid:0};
  const restart=!bill.active || item.period!==bill.period;
  Object.assign(bill,{payer:item.payer,name:item.name,amount:item.amount,period:item.period,active:true});
  if(restart){
    bill.anchorDay=calendarDate(s.minutes,s.calendar).getUTCDate();
    bill.next=nextPayment(s,bill,s.minutes);
  }
  if(!existing) s.bills.push(bill);
}
function describeBill(s,bill){
  const payer=payerFor(s,bill.payer);
  const terms=bill.cancel?"платёж отменён":coins(bill.amount)+" · "+periods[bill.period];
  return `${payer.name} · ${bill.name} · ${terms}`;
}
function payDue(s,bill){
  const payer=payerFor(s,bill.payer);
  if(!payer || bill.owed<=0) return 0;
  let paid=bill.owed;
  if(payer.account){
    payer.account.spent=precise(payer.account.spent+paid);
    ledgerEntry(payer.account,s.minutes,bill.name,-paid,"spend",s.calendar);
  }else{
    paid=Math.min(bill.owed,payer.sheet.gold);
    payer.sheet.gold=precise(payer.sheet.gold-paid);
  }
  bill.paid=precise(bill.paid+paid);
  bill.owed=precise(bill.owed-paid);
  if(paid>0){
    s.billHistory.push({payer:bill.payer,name:bill.name,paid,stamp:clockLabel(s.minutes,s.calendar)});
    if(s.billHistory.length>100) s.billHistory.shift();
  }
  return paid;
}
function billRules(s){
  if(!settings.mechBills) return "";
  const contracts=s.bills.filter(b=>b.active||b.owed).map(b=>({
    payer:payerFor(s,b.payer)?.name,name:b.name,amount:coins(b.amount),period:b.period,
    next:b.active?clockLabel(b.next,s.calendar):null,due:coins(b.owed)
  }));
  const rules=`\nПостоянные платежи: ${JSON.stringify(contracts)}. Списание зарплат, аренды и прочих регулярных расходов выполняет игра. Исключи эти суммы из изменений gold и expenses организации.`;
  if(settings.aiBills==="off") return rules;
  return rules+` При фактически заключённом договоре (аренда жилья или офиса, коммунальные платежи и т. п.) укажи в state.expenses массив объектов {"payer":"hero либо точное название организации","name":"назначение","amount":сумма за период,"period":"hour|day|week|month"}. При изменении используй то же название, для расторжения укажи cancel:true. Не добавляй обсуждения, разовые траты и уже действующие платежи. Первый платёж через один полный период. ${settings.aiBills==="ask"?"Игрок подтверждает новые условия через Финансы.":""}`;
}
function storyBills(s,st){
  if(!settings.mechBills || settings.aiBills==="off") return;
  const items=Array.isArray(st.expenses)?st.expenses:[st.expense];
  for(const raw of items.slice(0,12)){
    const name=clean(raw?.name,75);
    if(!name) continue;
    const who=clean(raw.payer,60);
    const account=s.accounts.find(a=>sameName(a.name,who));
    if(!account && !sameName(who,"hero") && !sameName(who,s.char.name)) continue;
    const payer=payerKey(s,account);
    const item={payer,name,cancel:raw.cancel===true};
    const old=findBill(s,item);
    if(old?.home) continue;
    if(item.cancel){
      if(!old?.active) continue;
    }else{
      if(!Object.hasOwn(periods,raw.period) || !Number.isFinite(raw.amount) || raw.amount<=0 || raw.amount>1e9) continue;
      item.amount=fromDisplay(raw.amount,old?.amount);
      item.period=raw.period;
      if(!item.amount || old?.active && old.amount===item.amount && old.period===item.period) continue;
    }
    const text=describeBill(s,item);
    if(settings.aiBills==="auto"){
      saveBill(s,item);
      s.messages.push({r:"s",t:"Изменение расходов · "+text});
    }else{
      const index=s.billOffers.findIndex(x=>x.payer===payer&&sameName(x.name,name));
      if(index<0) s.billOffers.push(item);
      else s.billOffers[index]=item;
      s.messages.push({r:"s",t:"Подтверди в разделе «Финансы» · "+text});
    }
  }
}
function billProposals(body,s){
  if(!settings.mechBills || settings.aiBills==="off") return;
  for(const offer of s.billOffers){
    if(!payerFor(s,offer.payer)) continue;
    const box=document.createElement("div");
    box.className="panel";
    const description=describeBill(s,offer);
    box.innerHTML=`<b>Расход из истории</b><p>${esc(description)}</p>`;
    makeButton(box,"Подтвердить",()=>{
      saveBill(s,offer);
      s.billOffers=s.billOffers.filter(x=>x!==offer);
      recordFinance(s,"Подтверждено · "+description);
    },"btn small");
    makeButton(box,"Отклонить",()=>{
      s.billOffers=s.billOffers.filter(x=>x!==offer);
      recordFinance(s,"Отклонено · "+description);
    });
    body.append(box);
  }
}
function billsButton(body,s,index){
  if(!settings.mechBills) return;
  const account=s.accounts[index];
  const key=payerKey(s,account);
  const active=s.bills.filter(b=>b.payer===key && b.active);
  const text=account?"Расходы организации":"Личные расходы";
  makeButton(body,text+(active.length?" · "+active.length:""),()=>openBills(index),"iconbtn billsButton");
}
function openBills(index,editId){
  const s=curSave();
  const account=s.accounts[index];
  const payer=payerKey(s,account);
  const bills=s.bills.filter(b=>b.payer===payer);
  const edit=bills.find(b=>b.id===editId);
  openOverlay(account?"Расходы организации":"Личные расходы");
  const body=$("ovBody");
  makeButton(body,"← "+(account?.name||s.char.name),()=>openFinance(index));
  const total=bills.reduce((sum,b)=>sum+b.paid,0);
  const owed=bills.reduce((sum,b)=>sum+b.owed,0);
  body.insertAdjacentHTML("beforeend",`<p>Оплачено · ${coins(total)}${owed?" · Долг "+coins(owed):""}</p>`);
  const form=document.createElement("form");
  form.className="formGrid";
  form.innerHTML=`<label class="wide">Назначение<input type="text" id="billName" maxlength="75" required placeholder="${account?"Аренда офиса":"Аренда квартиры"}"></label>
    <label>Сумма за период<input type="number" id="billAmount" min="0.01" max="1000000000" required></label>
    <label>Период<select id="billPeriod">${Object.entries(periods).map(([key,label])=>`<option value="${key}">${label}</option>`).join("")}</select></label>
    <p class="hint wide">${settings.mechTime?"Первое списание через полный период.":"Время остановлено, списания на паузе."} ${account?"Сумма списывается из казны сверх почасовых расходов.":"Если в кошельке не хватит денег, остаток запишется в долг."}</p>
    <button class="btn warn wide">${edit?"Сохранить изменения":"Добавить расход"}</button>`;
  body.append(form);
  moneyInputs(form);
  $("billName").value=edit?.name||"";
  $("billAmount").value=edit?displayAmount(edit.amount):"";
  $("billPeriod").value=edit?.period||"month";
  form.onsubmit=e=>{
    e.preventDefault();
    const name=$("billName").value.trim();
    const item={payer,name,amount:fromDisplay($("billAmount").value,edit?.amount),period:$("billPeriod").value};
    const other=findBill(s,item);
    if(!name || !item.amount || other && other!==edit) return alert("Укажи уникальное название и положительную сумму.");
    saveBill(s,item,edit);
    s.billOffers=s.billOffers.filter(o=>o.payer!==payer||!sameName(o.name,name));
    recordEvent(s,"Регулярный расход · "+describeBill(s,item));
    openBills(index);
  };
  if(edit) makeButton(body,"Отменить правку",()=>openBills(index));
  for(const bill of bills){
    const row=document.createElement("div");
    row.className="shopitem";
    row.innerHTML=`<span class="nm">${esc(bill.name)} · ${coins(bill.amount)}<small>${periods[bill.period]} · ${bill.active?clockLabel(bill.next,s.calendar):"Остановлено"}</small>${bill.owed?`<small>Долг · ${coins(bill.owed)}</small>`:""}</span>`;
    if(bill.home) makeButton(row,"Жильё",()=>openLife("housing"));
    else makeButton(row,"Изменить",()=>openBills(index,bill.id));
    if(!bill.home) makeButton(row,bill.active?"Остановить":"Возобновить",()=>{
      if(bill.active) bill.active=false;
      else saveBill(s,bill,bill);
      recordEvent(s,`${payerFor(s,payer).name} · ${bill.name} · ${bill.active?"платёж возобновлён":"платёж остановлен"}`);
      openBills(index);
    });
    if(bill.owed) makeButton(row,"Погасить",()=>{
      const paid=payDue(s,bill);
      if(!paid) return alert("В кошельке пока нет денег.");
      recordEvent(s,"Погашение · "+bill.name+" · "+coins(paid));
      openBills(index);
    });
    body.append(row);
  }
  const history=s.billHistory.filter(row=>row.payer===payer);
  if(history.length){
    body.insertAdjacentHTML("beforeend","<h3>Последние списания</h3>");
    for(const row of history.slice(-20).reverse()){
      body.insertAdjacentHTML("beforeend",`<div class="wallet"><span>${esc(row.name)}<small>${esc(row.stamp)}</small></span>−${coins(row.paid)}</div>`);
    }
  }
}
