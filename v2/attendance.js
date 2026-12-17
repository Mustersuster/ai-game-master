// Timetable slots use civil minutes, while a character's accumulated service
// follows elapsed game time. Changing the calendar never awards past pay.
const absenceReasons={
  sick:"Больничный",family:"Семейные обстоятельства",vacation:"Отпуск",
  dayOff:"Отгул",trip:"Командировка",holidays:"Каникулы",academic:"Академический отпуск",other:"По договорённости"
};
function dutyRecord(l,kind){
  if(kind==="work") return l.career;
  if(kind==="study"||kind==="exam") return l.school;
}
function restartCareer(c,minutes){
  for(const key of ["finished","pause","prior"]) delete c[key];
  Object.assign(c,{status:"active",minutes:0,rank:1,tracked:minutes,attended:0,missed:0,excused:0});
}
function inactiveDuty(r){
  return r.status==="ended"||r.graduated;
}
function timeOffDuring(r,start,end){
  const p=r.pause;
  return p&&start<(p.until??Infinity)&&end>(p.from??-Infinity)?p:null;
}
function dutyExemption(l,e,time){
  const r=dutyRecord(l,e.kind);
  if(!r) return "";
  if(inactiveDuty(r)) return r.graduated?"Обучение завершено":"Работа завершена";
  const p=timeOffDuring(r,time,time+e.duration);
  return p?absenceReasons[p.reason]:"";
}
function dutyMinutes(r,from,to){
  if(inactiveDuty(r)) return 0;
  const p=timeOffDuring(r,from,to);
  const covered=p?Math.min(to,p.until??to)-Math.max(from,p.from??from):0;
  return to-from-covered;
}
function leaveLabel(s,p){
  const last=p.until==null?"до возвращения":"по "+lifeStamp(s,p.until-1).split(" · ")[0]+" включительно";
  return [absenceReasons[p.reason],last,p.note].filter(Boolean).join(" · ");
}
function startLeave(s,tabs,reason,until,note="",from=lifeNow(s)){
  for(const tab of tabs){
    const r=s.sheet.life[tab];
    r.pause={reason,until,note,from};
    for(const e of s.sheet.life.events){
      if(dutyRecord(s.sheet.life,e.kind)===r) delete e.reminded;
    }
  }
}
function finishLeaves(s,hero,now){
  for(const [tab,label] of [["career","работа"],["school","учёба"]]){
    const r=hero.sheet.life[tab];
    if(r.pause?.until!=null&&r.pause.until<=now){
      delete r.pause;
      s.messages.push({r:"s",t:hero.char.name+" · Снова по расписанию · "+label});
    }
  }
}
// Interpret only explicit first-person leave requests, never speculation or dialogue.
function leaveRequest(raw){
  const t=raw.toLowerCase().replaceAll("ё","е").replace(/\s+/g," ").trim();
  const normalized=t.replace(/ на (день|неделю)([.!]?)$/,(_,unit,end)=>" на "+(unit==="день"?"один ":"одну ")+unit+end);
  const match=normalized.match(/^(?:я )?(?:беру|взял[а]?|оформляю|оформил[а]?|получил[а]?|(?:ухожу|ушла|ушел) (?:в|на)) (больничный|отгул|отпуск|академический отпуск)(?: (на работе|на учебе))? на (\d+|[а-я]+(?: [а-я]+)?) *(день|дня|дней|суток|сутки|неделю|недели|недель)[.!]?$/);
  if(!match) return null;
  const count=numberBeforeUnit(match[3]);
  if(!Number.isInteger(count)||count<=0) return null;
  const days=count*(match[4].startsWith("недел")?7:1);
  if(days>3650) return null;
  const reason={"больничный":"sick","отгул":"dayOff","отпуск":"vacation","академический отпуск":"academic"}[match[1]];
  const tabs=match[2]?[match[2]==="на работе"?"career":"school"]:reason==="sick"?["career","school"]:[reason==="academic"?"school":"career"];
  return {days,reason,tabs};
}
function applyLeaveRequest(s,plan,parsed,elapsed){
  if(!lifeOn("storyLeave")) return;
  const request=leaveRequest(plan.text);
  if(!request||/отказ|отклони|не (?:дал|выда|подпис|разреш|одобр|утверд|соглас|оформ|получ|удал|смог|взял|отпуст|предостав|положен|может|получится)|отменил|без больничного|придется выйти/.test(String(parsed.narration||"").toLowerCase().replaceAll("ё","е"))) return;
  const l=s.sheet.life;
  const tabs=request.tabs.filter(tab=>{
    const r=l[tab];
    const configured=tab==="career"?s.sheet.job?.name:r.name;
    return lifeOn(tab)&&!inactiveDuty(r)&&!r.pause&&(configured||l.events.some(e=>dutyRecord(l,e.kind)===r));
  });
  if(!tabs.length) return;
  const from=lifeNow(s)-elapsed;
  startLeave(s,tabs,request.reason,(Math.floor(from/1440)+request.days)*1440,"",from);
  s.messages.push({r:"s",t:leaveLabel(s,l[tabs[0]].pause)+" · "+tabs.map(tab=>tab==="career"?"работа":"учёба").join(" и ")});
}
function dateBeforePeriod(ms,years,months,days){
  const d=new Date(ms);
  const y=d.getUTCFullYear()-years,m=d.getUTCMonth()-months;
  const last=new Date(midnight(y,m+1,0)).getUTCDate();
  return midnight(y,m,Math.min(last,d.getUTCDate())-days);
}
function recordAnchor(s,r){
  const d=calendarDate(r.tracked??s.minutes,s.calendar);
  return midnight(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
}
function priorAttendance(days,anchor,week,perDay,length,excluded,missed){
  const first=new Date(anchor-days*dayMillis).getUTCDay();
  let slots=Math.floor(days/7)*week.length;
  for(let i=0;i<days%7;i++) if(week.includes((first+i)%7)) slots++;
  const scheduled=slots-excluded;
  const attended=scheduled*perDay-missed;
  return {days,week,perDay,length,excluded,missed,scheduled,attended,minutes:attended*length};
}
function dutyTotals(s,r){
  const p=r.prior;
  const elapsed=Math.floor(((r.finished??s.minutes)-(r.tracked??s.minutes))/1440);
  return {
    days:(p?.days||0)+Math.max(0,elapsed),
    minutes:(p?.minutes||0)+r.minutes,
    attended:(p?.attended||0)+(r.attended||0),
    missed:(p?.missed||0)+(r.missed||0)
  };
}
function dutyContext(s,tab){
  const r=s.sheet.life[tab],p=r.pause;
  const totals=dutyTotals(s,r);
  if(!p&&!totals.days&&!totals.attended&&!totals.missed) return "";
  return [tab==="career"?"Работа":"Учёба",p&&leaveLabel(s,p),p&&"явка не нужна, без штрафов",totals.days+" дн.",(r.prior?"примерно ":"")+(tab==="career"?"смен ":"занятий ")+totals.attended,"пропуски "+totals.missed].filter(Boolean).join(", ");
}
function leaveForm(s,tab){
  const l=s.sheet.life,r=l[tab],p=r.pause;
  const form=lifeForm("Уважительное отсутствие",tab);
  const other=tab==="career"?"school":"career";
  const scope=lifeField(form,"scope","Где действует",tab,"",{
    [tab]:tab==="career"?"На работе":"На учёбе",
    ...(lifeOn(other)&&!inactiveDuty(l[other])?{both:"На работе и учёбе"}:{})
  });
  const reasons={...absenceReasons};
  for(const id of tab==="career"?["holidays","academic"]:["vacation","dayOff","trip"]) delete reasons[id];
  if(p) reasons[p.reason]=absenceReasons[p.reason];
  const reason=lifeField(form,"reason","Причина",p?.reason||"sick","",reasons);
  const limit=lifeField(form,"limit","Срок",p?p.until==null?"open":"date":"days","",{days:"Дни, включая сегодня",date:"По дату включительно",open:"До ручного возвращения"});
  const count=lifeField(form,"days","Календарных дней",3,"number");
  count.min=1;count.max=36500;count.step=1;
  const now=lifeNow(s),today=Math.floor(now/1440);
  const date=lifeField(form,"last","Последний свободный день",localDateValue(s,s.minutes+(p?.until!=null?p.until-now-1:2880)),"date");
  date.min=localDateValue(s,s.minutes);date.required=true;
  const note=lifeField(form,"note","Комментарий для ведущего",p?.note);
  note.parentElement.classList.add("wide");
  const preview=document.createElement("p");
  preview.className="hint wide";
  form.append(preview);
  function update(){
    count.disabled=count.parentElement.hidden=limit.value!=="days";
    date.disabled=date.parentElement.hidden=limit.value!=="date";
    const until=limit.value==="open"?null:limit.value==="date"?civilMinute(date.value,"00:00")+1440:(today+Number(count.value))*1440;
    preview.textContent=(until==null?"Вернуться можно в любой момент.":Number.isFinite(until)?"Возвращение · "+lifeStamp(s,until):"Укажи дату.")+" По расписанию не будет опозданий, пропусков и штрафов. Периодические выплаты сохранятся.";
    return until;
  }
  form.oninput=update;update();
  form.finish("Оформить отсутствие",()=>{
    const until=update();
    if(until!=null&&(!Number.isFinite(until)||until<=now)) return alert("Выбери сегодняшний или будущий день.");
    const both=scope.value==="both";
    if(both&&l[other].pause&&!confirm("Заменить причину и срок отсутствия во втором разделе?")) return;
    startLeave(s,both?[tab,other]:[tab],reason.value,until,note.value.trim());
    lifeSave(s,(both?"Работа и учёба":lifeTabs[tab])+" · "+leaveLabel(s,r.pause),tab);
  });
}
function serviceForm(s,tab){
  const r=s.sheet.life[tab],job=tab==="career",p=r.prior;
  const anchor=recordAnchor(s,r);
  const ref=r.tracked??s.minutes;
  const form=lifeForm(job?"Прежний стаж":"Срок учёбы",tab);
  const intro=document.createElement("p");
  intro.className="hint wide";
  intro.textContent="Укажи период до "+clockLabel(ref,s.calendar).split(" · ")[0]+". Это оценка за прошлое, без выплат. Повторное сохранение заменит оценку. Для новых смен и занятий добавь события в «Планы».";
  form.append(intro);
  const mode=lifeField(form,"mode","Как считать","days","",{days:"Точное число дней",period:"Годы, месяцы и дни",date:"С даты начала"});
  function integer(name,label,value,min,max){
    const field=lifeField(form,name,label,value,"number");
    field.step=1;field.min=min;field.max=max;
    return field;
  }
  const days=integer("days","Календарных дней",p?.days??0,0,3650000);
  const years=integer("years","Лет",0,0,9999);
  const months=integer("months","Месяцев",0,0,120000);
  const extra=integer("extra","Дополнительно дней",0,0,3650000);
  const date=lifeField(form,"start","Дата начала",localDateValue(s,ref-(p?.days||0)*1440),"date");
  date.max=localDateValue(s,ref);date.required=true;
  const group=document.createElement("fieldset");
  group.className="wide attendanceWeek";
  group.innerHTML="<legend>"+(job?"Рабочие дни":"Учебные дни")+"</legend>";
  for(const [i,name] of ["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].entries()){
    const day=(i+1)%7;
    const label=document.createElement("label");
    const check=document.createElement("input");
    check.type="checkbox";check.value=day;check.name="weekday";
    check.checked=(p?.week||[1,2,3,4,5]).includes(day);
    label.append(check,name);group.append(label);
  }
  form.append(group);
  const perDay=job?null:integer("perDay","Уроков / пар в день",p?.perDay??6,1,24);
  const length=job?lifeField(form,"hours","Часов в смене",(p?.length??480)/60,"number"):integer("length","Минут в уроке / паре",p?.length??45,1,1440);
  if(job){length.min=.25;length.max=24;length.step=.25;}
  const excluded=integer("excluded",job?"Дней отпуска, болезни и праздников по графику":"Дней каникул, болезни и праздников по графику",p?.excluded??0,0,3650000);
  const missed=integer("missed",job?"Пропущено смен":"Пропущено уроков / пар",p?.missed??0,0,100000000);
  const result=document.createElement("output");
  result.className="wide attendancePreview";form.append(result);
  function preview(){
    const format=mode.value;
    for(const el of [days,years,months,extra,date]){
      const show=el===days?"days":el===date?"date":"period";
      el.disabled=el.parentElement.hidden=show!==format;
    }
    const start=format==="days"?anchor-Number(days.value)*dayMillis:format==="date"?civilMinute(date.value,"00:00")*60000:dateBeforePeriod(anchor,+years.value,+months.value,+extra.value);
    const n=(anchor-start)/dayMillis;
    const week=[...group.querySelectorAll("input:checked")].map(el=>+el.value);
    const units=job?1:+perDay.value,mins=+length.value*(job?60:1);
    function error(msg){result.textContent=msg;return null;}
    if(!Number.isInteger(n)||n<0||start<midnight(1,0,1)) return error("Проверь дату начала и длительность.");
    if(!week.length) return error("Отметь хотя бы один день недели.");
    if(units*mins>1440) return error("Занятия не помещаются в сутки.");
    const estimate=priorAttendance(n,anchor,week,units,mins,+excluded.value,+missed.value);
    if(estimate.scheduled<0) return error("Исключено больше дней, чем было по графику.");
    if(estimate.attended<0) return error("Пропусков больше, чем было по графику.");
    result.textContent="С "+clockLabel(ref-n*1440,s.calendar).split(" · ")[0]+" · "+n+" календ. дн.\nПо графику за вычетом перерывов · "+estimate.scheduled+" дн.\n"+(job?"Смен отработано ≈ ":"Занятий посещено ≈ ")+estimate.attended+" · "+hoursLabel(estimate.minutes);
    return estimate;
  }
  form.oninput=preview;preview();
  form.finish(job?"Сохранить стаж":"Сохранить срок учёбы",()=>{
    const estimate=preview();
    if(!estimate) return;
    r.tracked??=s.minutes;
    if(estimate.days) r.prior=estimate;
    else delete r.prior;
    lifeSave(s,lifeTabs[tab]+" · прежний срок "+estimate.days+" дн. · "+(job?"смен":"занятий")+" ≈ "+estimate.attended,tab);
  });
}
function hoursLabel(minutes){
  return Math.floor(minutes/60)+" ч"+(minutes%60?" "+minutes%60+" мин":"");
}
function servicePeriod(s,r){
  const start=recordAnchor(s,r)-(r.prior?.days||0)*dayMillis;
  const end=start+dutyTotals(s,r).days*dayMillis;
  const a=new Date(start),b=new Date(end);
  let months=(b.getUTCFullYear()-a.getUTCFullYear())*12+b.getUTCMonth()-a.getUTCMonth();
  if(dateBeforePeriod(end,0,months,0)<start) months--;
  const remainder=(dateBeforePeriod(end,0,months,0)-start)/dayMillis;
  return [months>=12&&Math.floor(months/12)+" г.",months%12&&months%12+" мес.",remainder&&remainder+" дн."].filter(Boolean).join(" ");
}
function attendancePanel(body,s,tab){
  const r=s.sheet.life[tab],job=tab==="career",p=r.prior;
  const totals=dutyTotals(s,r);
  const title=job?"Стаж работы":"Срок учёбы";
  const card=lifeCard(body,title+" · "+totals.days+" дн.",[
    r.pause&&leaveLabel(s,r.pause),
    totals.days>=28&&"С "+clockLabel((r.tracked??s.minutes)-(p?.days||0)*1440,s.calendar).split(" · ")[0]+" · "+servicePeriod(s,r),
    (job?"Смен отработано":"Занятий посещено")+(p?" ≈ ":" · ")+totals.attended+" · "+hoursLabel(totals.minutes),
    p&&"До начала учёта ≈ "+p.attended+" · в игре по планам "+(r.attended||0),
    "Пропущено без причины · "+totals.missed+"\nОсвобождений по расписанию · "+(r.excused||0)
  ].filter(Boolean).join("\n"));
  if(inactiveDuty(r)) return;
  makeButton(card,job?"Указать стаж":"Указать срок учёбы",()=>serviceForm(s,tab));
  makeButton(card,r.pause?"Изменить отсутствие":"Больничный / отпуск",()=>leaveForm(s,tab));
  if(r.pause) makeButton(card,job?"Вернуться на работу":"Вернуться к учёбе",()=>{
    delete r.pause;
    lifeSave(s,lifeTabs[tab]+" · Возвращение к расписанию",tab);
  },"btn warn");
}
