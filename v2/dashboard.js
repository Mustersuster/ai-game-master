function drawReport(a,s,count){
  const root=$("finChart"), today=gameDay(s.minutes,s.calendar);
  const days=a.days.filter(d=>d.day>today-count&&d.day<=today);
  const sum=k=>days.reduce((v,d)=>v+(d[k]||0),0);
  const net=sum("income")-sum("costs");
  root.innerHTML=`<div class="accountHead"><strong>Прибыль · ${signed(net)}</strong><div></div></div>
    <small><span class="moneyIn">Доходы ${coins(sum("income"))}</span> · <span class="moneyOut">расходы ${coins(sum("costs"))}</span>, включая зарплаты ${coins(sum("payroll"))}. Переводы исключены.</small>`;
  for(const n of [7,30]){
    const b=makeButton(root.querySelector(".accountHead div"),n+" дн.",()=>drawReport(a,s,n));
    b.setAttribute("aria-pressed",n===count);
  }
  if(!days.length) return root.insertAdjacentHTML("beforeend",'<p class="hint">График появится после первых операций за этот период.</p>');
  const chart=document.createElement("div"), detail=document.createElement("div");
  chart.className="dailyBars";
  detail.className="dailyDetail";
  root.append(chart,detail);
  const peak=Math.max(0.01,...days.flatMap(d=>[d.income,d.costs]));
  for(let day=Math.max(1,today-count+1);day<=today;day++){
    const d=days.find(row=>row.day===day)||{income:0,costs:0};
    const description=`День ${day} · ${signed(d.income-d.costs)} · доход ${coins(d.income)} · расход ${coins(d.costs)} · из него зарплаты ${coins(d.payroll||0)}`;
    const select=()=>{
      for(const other of chart.children) other.setAttribute("aria-pressed",other===b);
      detail.textContent=description;
    };
    const b=makeButton(chart,"",select,"dayColumn");
    b.title=description;
    b.setAttribute("aria-pressed","false");
    b.setAttribute("aria-label",description);
    b.innerHTML=`<span><i style="height:${100*d.income/peak}%"></i><i style="height:${100*d.costs/peak}%"></i></span>${day}`;
    if(day===days.at(-1).day) select();
  }
  chart.scrollLeft=chart.scrollWidth;
}
function teamPanel(body,s,a,index){
  body.insertAdjacentHTML("beforeend",`<h3 id="teamHeading">Команда · ${headcount(a)}</h3>
    <p class="hint">Взнос поступает в кассу, зарплата списывается из неё даже без выручки. Баланс может стать отрицательным. Пауза останавливает оба начисления.</p>`);
  const record=msg=>{
    recordFinance(s,a.name+" · "+msg,index);
    $("teamHeading").scrollIntoView({block:"start"});
  };
  const group=a.staff;
  const bulk=document.createElement("details");
  bulk.className="occupation";
  bulk.innerHTML=`<summary>Общий штат · ${group?.count||0} без имён · ${a.sources.length} поимённо</summary>
    <form class="formGrid">
      <label class="wide">Всего сотрудников, включая именных<input id="staffSize" type="number" min="${a.sources.length}" max="1000000" required value="${headcount(a)}"></label>
      <label>Взнос одного<input type="number" id="bulkRate" min="0" max="1000000" required value="${displayAmount(group?.perPerson||0)}">${cadence("bulkIncome",group)}</label>
      <label>Зарплата одного<input type="number" id="bulkSalary" min="0" max="1000000" required value="${displayAmount(group?.salary.perPerson||0)}">${cadence("bulkPay",group?.salary)}</label>
      <output class="wide"></output>
      <small class="wide">Средние ставки действуют только на сотрудников без карточек. Для фиксированной выручки бизнеса оставь взнос равным нулю.</small>
      <button class="btn warn wide">Сохранить штат</button>
    </form>`;
  body.append(bulk);
  const bulkForm=bulk.querySelector("form");
  moneyInputs(bulkForm);
  $("staffSize").step="1";
  const size=()=>Number($("staffSize").value)-a.sources.length;
  const totals=()=>{
    const count=size();
    const income=fromDisplay($("bulkRate").value,group?.perPerson);
    const cost=fromDisplay($("bulkSalary").value,group?.salary.perPerson);
    return [count,income,cost];
  };
  bulkForm.oninput=()=>{
    const [count,income,cost]=totals();
    const describe=(rate,key)=>rateLabel({rate:rate*count,period:bulk.querySelector("."+key).value});
    bulk.querySelector("output").textContent=count<0?"Уже есть именные сотрудники":`Без имён · ${count}. Взносы ${describe(income,"bulkIncome")}. Зарплаты ${describe(cost,"bulkPay")}.`;
  };
  bulkForm.oninput();
  bulkForm.onsubmit=e=>{
    e.preventDefault();
    const [count,income,cost]=totals();
    const staff=a.staff??={...incomeSource("Общий штат",0),salary:incomeSource("Зарплата",0)};
    if(!staff.count){
      delete staff.period;
      delete staff.salary.period;
      delete staff.next;
      delete staff.salary.next;
    }
    staff.perPerson=income;
    staff.salary.perPerson=cost;
    resizeStaff(a,count);
    setCadence(s,staff,bulk.querySelector(".bulkIncome").value);
    setCadence(s,staff.salary,bulk.querySelector(".bulkPay").value);
    record("Штат · "+headcount(a)+" чел. Без имён · "+count+". Взносы "+rateLabel(staff)+", зарплаты "+rateLabel(staff.salary));
  };
  if(group?.count) bulk.insertAdjacentHTML("afterend",`<p class="hint">Общий штат · взносы ${rateLabel(group,s)}<br>Зарплаты ${rateLabel(group.salary,s)}</p>`);
  for(const p of a.sources){
    const row=document.createElement("section");
    row.className="worker";
    const leads=sameName(a.leader,p.name);
    const net=p.paused?0:(a.earning===false?0:nextHour(s,p))-nextHour(s,p.salary);
    row.innerHTML=`<div class="accountHead"><strong>${esc(p.name)}${leads?" · глава":""}</strong><b>${p.paused?"Пауза":signed(net)+" за ближайший час"}</b></div>
      <small>${esc(p.role||"Участник")} · взнос ${rateLabel(p,s)}<br>Зарплата ${rateLabel(p.salary,s)}</small>
      <p>Внесено ${coins(p.total)} · выплачено ${coins(p.salary?.total||0)}</p>`;
    makeButton(row,"Изменить",()=>editor(p),"iconbtn editWorker");
    makeButton(row,p.paused?"Возобновить":"Пауза",()=>{
      p.paused=!p.paused;
      record(p.name+(p.paused?" · начисления остановлены":" · начисления возобновлены"));
    },"iconbtn pauseWorker");
    if(!leads) makeButton(row,"Назначить главой",()=>{
      a.leader=p.name;
      record(leadership(a));
    });
    body.append(row);
  }
  function editor(p){
    if(p) openOverlay("Условия · "+p.name);
    const form=document.createElement("form");
    form.className="formGrid staffForm";
    form.innerHTML=`${p?"":'<label>Имя<input id="memberName" list="contacts" required type="text" maxlength="40" placeholder="Имя или НПС"></label><datalist id="contacts">'+s.npcs.map(n=>'<option>'+esc(n.name)+'</option>').join("")+'</datalist>'}
      <label>Должность<input name="role" type="text" maxlength="50" placeholder="Участник"></label>
      <label>Взнос<input id="rate" name="rate" type="number" min="0" max="1000000" required>${cadence("ratePeriod",p)}</label>
      <label>Зарплата<input id="salary" name="salary" type="number" min="0" max="1000000" required>${cadence("salaryPeriod",p?.salary)}</label>
      ${!p&&group?.count?'<label class="checkrow wide"><input type="checkbox" id="fromStaff" checked>Выделить из общего штата без увеличения численности</label>':""}
      <output class="wide"></output><button class="btn warn wide">${p?"Сохранить":"Добавить участника"}</button>`;
    moneyInputs(form);
    body.append(form);
    const {role,rate,salary}=form.elements;
    role.value=p?.role||"";
    rate.value=displayAmount(p?.rate||0);
    salary.value=displayAmount(p?.salary?.rate||0);
    const transfer=form.querySelector("#fromStaff");
    if(transfer){
      transfer.onchange=()=>{
        rate.value=transfer.checked?displayAmount(group.perPerson):0;
        salary.value=transfer.checked?displayAmount(group.salary.perPerson):0;
        form.querySelector(".ratePeriod").value=transfer.checked?group.period||"flow":"flow";
        form.querySelector(".salaryPeriod").value=transfer.checked?group.salary.period||"flow":"flow";
        form.oninput?.();
      };
      transfer.onchange();
    }
    const values=()=>[fromDisplay(rate.value,p?.rate),fromDisplay(salary.value,p?.salary?.rate)];
    const period=key=>form.querySelector("."+key+"Period").value;
    form.oninput=()=>{
      const [income,cost]=values();
      form.querySelector("output").textContent="Взнос "+rateLabel({rate:income,period:period("rate")})+" · зарплата "+rateLabel({rate:cost,period:period("salary")});
    };
    form.oninput();
    form.onsubmit=e=>{
      e.preventDefault();
      const [income,cost]=values();
      if(!p&&!addSource(s,a,$("memberName").value.trim(),income)) return alert("Укажи уникальное имя. Герои вносят деньги из кошелька.");
      const worker=p||a.sources.at(-1);
      worker.role=role.value.trim();
      worker.rate=income;
      worker.salary??=incomeSource("Зарплата",0);
      worker.salary.rate=cost;
      setCadence(s,worker,period("rate"));
      setCadence(s,worker.salary,period("salary"));
      if(transfer?.checked){
        for(const [one,all] of [[worker,group],[worker.salary,group.salary]]){
          if(one.period===all.period&&all.next!=null){
            one.next=all.next;
            one.anchorDay=all.anchorDay;
          }
        }
        resizeStaff(a,group.count-1);
      }
      record(worker.name+" · взнос "+rateLabel(worker)+" · зарплата "+rateLabel(worker.salary));
    };
    if(p){
      makeButton(body,"Назад",()=>openFinance(index));
      makeButton(body,"Уволить",()=>{
        const leads=sameName(a.leader,p.name);
        if(!confirm("Убрать из команды участника «"+p.name+"»?"+(leads?" Организация останется без главы.":""))) return;
        if(leads) a.leader="";
        a.pastIncome=precise((a.pastIncome||0)+p.total);
        a.sources.splice(a.sources.indexOf(p),1);
        record(p.name+" покидает команду");
      },"iconbtn dismissWorker");
    }
  }
  editor();
}

function applyReading(){
  const log=$("log"), opt=settings.reading||{};
  const bottom=log.scrollHeight-log.scrollTop-log.clientHeight<10;
  log.style.setProperty("--storySize",opt.size?opt.size+"px":"");
  log.style.setProperty("--leading",opt.loose?"1.95":"");
  log.classList.toggle("quietLog",!!opt.quiet);
  if(bottom) log.scrollTop=log.scrollHeight;
}
function initDashboard(){
  for(const [id,label] of [["btnHero","Герой"],["btnInvTab","Рюкзак"],["btnNPC","НПС"],["btnFinance","Финансы"],["btnLife","Жизнь"]]){
    const key=makeButton($("fastNav"),label,()=>$(id).click(),"fastKey");
    key.dataset.link=id;
  }
  $("toLatest").onclick=()=>$("log").scrollTop=$("log").scrollHeight;
  $("btnReading").onclick=()=>{
    openOverlay("Чтение");
    const body=$("ovBody"),opt=settings.reading??={};
    body.innerHTML=`<label>Размер текста<select id="readerSize"><option value="0">Авто</option>${[15,16,18,20,22,24].map(n=>`<option value="${n}">${n} пикс.</option>`).join("")}</select></label>
      <label class="checkrow"><input type="checkbox" id="looseLines">Увеличенный интервал между строками</label>
      <label class="checkrow"><input type="checkbox" id="quietLog">Скрыть системные записи в истории</label>
      <p id="readingSample">Вечерний свет лёг на крыши. У пристани зажглись первые фонари, и в тишине послышались шаги.</p>`;
    $("readerSize").value=opt.size||0;
    $("looseLines").checked=!!opt.loose;
    $("quietLog").checked=!!opt.quiet;
    const update=()=>{
      opt.size=Number($("readerSize").value);
      opt.loose=$("looseLines").checked;
      opt.quiet=$("quietLog").checked;
      $("readingSample").style.fontSize=(opt.size||17)+"px";
      $("readingSample").style.lineHeight=opt.loose?"1.95":"1.65";
      applyReading();
    };
    for(const el of body.querySelectorAll("select,input")) el.onchange=()=>{update();persistSettings();};
    update();
    makeButton(body,"Готово",closeOverlay,"btn warn");
  };
  applyReading();
}
function renderDashboard(s,locked){
  for(const b of $("fastNav").children){
    b.disabled=locked;
    if(b.dataset.link==="btnLife") b.classList.toggle("pendingLife",!!s.sheet.life.offer&&lifeOn("agenda"));
    b.hidden=b.dataset.link==="btnNPC"&&settings.mechNPC===false;
  }
  const sh=s.sheet, meters=[];
  function bar(label,value,max,danger){
    meters.push(`<span class="vital${danger?" low":""}">${label} <b>${Number(value)}</b><i style="width:${Math.max(0,Math.min(100,value/max*100))}%"></i></span>`);
  }
  if(lifeOn("energy")) bar("Силы",effectiveEnergy(sh.life),100,effectiveEnergy(sh.life)<40);
  if(settings.mechSatiety) bar("Сытость",sh.satiety,100,sh.satiety<=25);
  if(settings.mechThirst) bar("Вода",sh.thirst,100,sh.thirst<=25);
  if(stressActive(s)) bar("Стресс",sh.stress,300,sh.stress>=100);
  if(settings.mechDrunk&&sh.drunk) bar("Алкоголь",sh.drunk,100,sh.drunk>=60);
  $("sheetSurvival").innerHTML=meters.join("");
  $("sheetSurvival").hidden=!meters.length;
}
