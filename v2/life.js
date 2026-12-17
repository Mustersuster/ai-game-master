// Personal records follow the character when control passes to a partner.
const lifeOptions={energy:"Энергия и усталость",housing:"Жильё и недвижимость",agenda:"Расписание и напоминания",career:"Карьера",school:"Образование",hygiene:"Гигиена",mood:"Настроение",social:"Общение",fun:"Досуг",narrate:"Предложения ведущего"};
const needsKeys=["hygiene","mood","social","fun"];
Object.assign(lifeOptions,{
  tactics:"Пошаговые конфликты",dynasty:"Семья и наследование",
  fatigue:"Штрафы за усталость",coffee:"Бодрость от кофе",comfort:"Комфорт жилья влияет на сон",
  penalties:"Штраф к харизме за низкие потребности",rent:"Доход от аренды",stipend:"Стипендия",
  reminders:"Напоминания и опоздания",absence:"Штраф за пропуск смены",storyLeave:"Оформлять больничный и отпуск по тексту хода",
  activity:"Ведущий определяет занятие героя",undo:"Отмена ходов",history:"Выбор хода для возврата"
});
let partyLife=null;
const lifePrefs=()=>partyLife??settings.life??{};
const lifeOn=k=>lifePrefs()[k]??!needsKeys.includes(k);
const lifeSpeed=()=>[0.5,1,1.5,2].includes(lifePrefs().speed)?lifePrefs().speed:1;
const reminderLead=()=>[5,15,30,60].includes(lifePrefs().lead)?lifePrefs().lead:15;
const lifeKinds={other:"Дела",sleep:"Сон",rest:"Отдых",work:"Работа",study:"Занятие",exam:"Экзамен",exercise:"Тренировка",wash:"Душ",social:"Встреча",fun:"Досуг"};
const lifeRepeats={once:"Один раз",day:"Ежедневно",weekdays:"По будням",week:"Еженедельно"};
function lifeNow(s){return calendarDate(s.minutes,s.calendar).getTime()/60000;}
const lifeStamp=(s,t)=>clockLabel(s.minutes+t-lifeNow(s),s.calendar);
const lifeBound=n=>Math.min(100,Math.max(0,precise(n)));
function prepareLife(sheet,minutes=0){
  const l=sheet.life??={};
  for(const key of ["energy",...needsKeys]) if(!Number.isFinite(l[key])) l[key]=key==="energy"?100:80;
  l.homes??=[];
  l.events??=[];
  l.career??={minutes:0,rank:1,standing:50,status:"active"};
  l.school??={minutes:0,attended:0,missed:0,grades:[]};
  if(l.career.status==="leave"){
    l.career.status="active";
    l.career.pause={reason:"vacation",until:null,from:null};
  }
  if(sheet.job?.name||l.career.minutes) l.career.tracked??=minutes;
  if(l.school.name||l.school.minutes||l.school.attended) l.school.tracked??=minutes;
  for(const r of [l.career,l.school]) if(inactiveDuty(r)) r.finished??=minutes;
  return l;
}
function effectiveEnergy(l){
  return Math.min(100,Math.round(l.energy)+(lifeOn("coffee")&&l.coffee>0?15:0));
}
function energyLabel(n){
  return n>=80?"Бодрость":n>=60?"В норме":n>=40?"Усталость":n>=20?"Сильная усталость":n?"Истощение":"Нужен отдых";
}
function currentHome(l){
  return l.homes.find(h=>h.id===l.stay)||l.homes.find(h=>h.id===l.main);
}
function lifeCheck(s,key,add){
  const l=s.sheet.life;
  if(!l) return;
  const e=effectiveEnergy(l);
  if(lifeOn("energy")&&lifeOn("fatigue")&&e<40) add("Усталость",e<20?-2:-1);
  if(key==="cha"&&lifeOn("penalties")&&needsKeys.some(k=>lifeOn(k)&&l[k]<20)) add("Самочувствие",-1);
}
function sceneActivity(plan,scene){
  const t=actionWords(plan.text);
  const answer=unquotedScene(scene.narration);
  const kind=scene.state?.life?.activity;
  if(/не (?:смог\S* |удалось |получилось )?(?:уснуть|заснуть|поспать|отдохнуть|поработать)|не спал|не сомкнул|так и не уснул/.test(answer)) return "other";
  if(lifeOn("activity")&&kind!=="other"&&Object.hasOwn(lifeKinds,kind)) return kind;
  if(/^(?:хочу |не |если |думаю |планирую )/.test(t)||t.includes("?")) return "other";
  const rules=[
    ["sleep",/^(?:сплю|спать|посп|уснул|легла? спать|лег спать|ложусь спать|проспал|ночую|засыпаю|sleep|slept)/],
    ["rest",/^(?:отдых|отдох|лежу на диване|rest)/],
    ["work",/^(?:работаю|работать|поработ|отработ|тружусь|work)/],
    ["exam",/^(?:сдаю экзамен|сдал[аи]? экзамен)/],
    ["study",/^(?:учусь|занимаюсь учеб|изучаю|посещаю (?:лекци|заняти)|иду на пары|study)/],
    ["wash",/^(?:принимаю (?:душ|ванну)|моюсь|умываюсь)/],
    ["social",/^(?:общаюсь|разговариваю|встречаюсь)/],
    ["exercise",/^(?:тренируюсь|бегу|бегаю|плаваю)/],
    ["fun",/^(?:играю|развлекаюсь|смотрю фильм)/]
  ];
  return rules.find(([,r])=>r.test(t))?.[0]||"other";
}
function lifeActivity(s,hero,minutes,kind,comfort){
  const l=hero.sheet.life;
  if(!minutes||!l||hero.sheet.hp<=0) return;
  const hours=minutes/60;
  if(lifeOn("energy")){
    const before=effectiveEnergy(l);
    const h=lifeOn("housing")&&currentHome(l);
    const quality=comfort??(h&&lifeOn("comfort")?Math.min(h.comfort,h.condition):50);
    const rate={sleep:9+quality*.07,rest:6,work:-6,study:-5,exam:-7,exercise:-12,fun:-2}[kind]??-3;
    l.energy=lifeBound(l.energy+hours*rate*(rate<0?lifeSpeed():1));
    l.coffee=Math.max(0,(l.coffee||0)-minutes);
    if(before>=20&&effectiveEnergy(l)<20) s.messages.push({r:"s",t:hero.char.name+" · Сил почти не осталось. Пора отдохнуть."});
  }
  const gains={wash:{hygiene:100},social:{social:35,mood:10},fun:{fun:40,mood:18},sleep:{mood:8},rest:{mood:5},exercise:{mood:10},work:{mood:-6}};
  for(const k of needsKeys) if(lifeOn(k)){
    const gain=gains[kind]?.[k]||0;
    l[k]=lifeBound(l[k]-hours*(k==="hygiene"?2:1)+gain*Math.min(1,minutes/30));
  }
  const record=dutyRecord(l,kind);
  if(record&&lifeOn(kind==="work"?"career":"school")){
    const now=lifeNow(s);
    const credited=dutyMinutes(record,now-minutes,now);
    if(credited){
      record.tracked??=s.minutes-minutes;
      record.minutes+=credited;
      if(kind==="work") record.standing=lifeBound(record.standing+credited/120);
    }
  }
}
function nextSlot(event,now){
  if(event.repeat==="once") return event.start;
  const step=event.repeat==="week"?10080:1440;
  let t=event.start+Math.max(0,Math.ceil((now-event.start)/step))*step;
  if(event.repeat==="weekdays") while([0,6].includes(new Date(t*60000).getUTCDay())) t+=1440;
  return t;
}
function agendaRows(l,now,includeExcused=false){
  return l.events.map(event=>({event,time:nextSlot(event,Math.max(now-event.duration+1,(event.done??-Infinity)+1))}))
    .filter(({event,time})=>time+event.duration>now&&time!==event.done)
    .map(row=>({...row,exemption:dutyExemption(l,row.event,row.time)}))
    .filter(row=>includeExcused||!row.exemption).sort((a,b)=>a.time-b.time);
}
function agendaTick(s,hero,from,to,activity){
  const l=hero.sheet.life;
  if(!lifeOn("agenda")) return;
  for(const e of l.events){
    let missed=0,attended=0,excused=0;
    let t=nextSlot(e,Math.max(from-e.duration+1,(e.done??-Infinity)+1));
    while(t<=to+reminderLead() && t!==e.done){
      const end=t+e.duration;
      if(dutyExemption(l,e,t)){
        if(end>from&&to>t){
          e.done=t;
          excused++;
        }
      }else if(end>from && to>t && activity===e.kind && activity!=="other"){
        e.done=t;
        attended++;
      }else if(end>from&&end<=to){
        e.done=t;
        missed++;
      }else if(lifeOn("reminders")&&end>to&&t<=to+reminderLead()&&e.reminded!==t){
        e.reminded=t;
        s.messages.push({r:"s",t:hero.char.name+" · "+(to>t?"Опоздание":to===t?"Сейчас":"Скоро")+" · "+e.name+" · "+lifeStamp(s,t)});
      }
      if(e.repeat==="once") break;
      t=nextSlot(e,t+1);
    }
    if(!missed&&!attended&&!excused) continue;
    const r=dutyRecord(l,e.kind);
    if(r&&inactiveDuty(r)) continue;
    if(r&&lifeOn(e.kind==="work"?"career":"school")){
      r.tracked??=s.minutes-(to-from);
      r.attended=(r.attended||0)+attended;
      r.missed=(r.missed||0)+missed;
      r.excused=(r.excused||0)+excused;
      if(e.kind==="work"&&lifeOn("absence")) r.standing=lifeBound(r.standing-missed*5);
    }
    s.messages.push({r:"s",t:hero.char.name+" · "+e.name+(attended?" · посещено "+attended:"")+(missed?" · пропущено "+missed:"")+(excused?" · освобождение "+excused+" ("+absenceReasons[r.pause.reason]+")":"")});
  }
  l.events=l.events.filter(e=>e.repeat!=="once"||e.done==null&&e.start+e.duration>to);
}
function lifeElapsed(s,minutes,kind="other",comfort){
  if(!minutes||settings.mechTime===false) return;
  const now=lifeNow(s);
  for(const hero of [s,s.partner]){
    if(!hero?.sheet.life) continue;
    const action=hero===s?kind:"other";
    lifeActivity(s,hero,minutes,action,hero===s?comfort:undefined);
    agendaTick(s,hero,now-minutes,now,action);
    finishLeaves(s,hero,now);
    const l=hero.sheet.life;
    if(!lifeOn("housing")){
      for(const h of l.homes) if(h.temporary&&h.until!=null){
        h.until+=minutes;
        for(const b of s.bills) if(b.home===h.id) b.until=h.until;
      }
    }else{
      for(const h of l.homes) if(h.temporary&&h.until!=null&&h.until<=s.minutes){
        endStay(s,l,h);
        s.messages.push({r:"s",t:hero.char.name+" · Срок проживания окончен · "+h.name});
      }
    }
  }
}
function endStay(s,l,h){
  if(l.stay===h.id) delete l.stay;
  h.temporary=false;
  h.ended=true;
  delete h.until;
  for(const b of s.bills) if(b.home===h.id) b.active=false;
}
function housingBills(s,h){
  const shares=new Map();
  const self=payerKey(s);
  if(h.share) shares.set(self,h.share);
  if(h.payer!=="external"&&h.cost>h.share) shares.set(h.payer,precise((shares.get(h.payer)||0)+h.cost-h.share));
  for(const b of s.bills) if(b.home===h.id&&!shares.has(b.payer)) b.active=false;
  for(const [payer,value] of shares){
    const existing=s.bills.find(b=>b.home===h.id&&b.payer===payer);
    const item={payer,name:"Жильё · "+h.name,amount:value,period:h.period};
    saveBill(s,item,existing||null);
    const b=existing||s.bills.at(-1);
    b.home=h.id;
    b.until=h.until;
  }
}
function lifeIncome(hero){
  const l=hero?.sheet.life;
  if(!l) return [];
  return [...l.homes.map(h=>h.rent).filter(Boolean).map(flow=>({flow,key:"housing"})),
    ...(l.school.stipend?[{flow:l.school.stipend,key:"school"}]:[])];
}
function lifeSummary(s,compact=false){
  const l=s.sheet.life;
  if(!l) return "";
  const parts=[];
  for(const tab of ["career","school"]){
    const note=lifeOn(tab)&&dutyContext(s,tab);
    if(note) parts.push(note);
  }
  if(lifeOn("energy")) parts.push("Энергия "+effectiveEnergy(l)+"/100");
  for(const k of needsKeys) if(lifeOn(k)) parts.push(lifeOptions[k]+" "+Math.round(l[k]));
  if(lifeOn("housing")){
    const home=currentHome(l), main=l.homes.find(h=>h.id===l.main);
    if(main) parts.push("Основное жильё "+main.name);
    if(home) parts.push("Живёт "+home.name+", "+home.status+", владелец "+home.owner+", платит "+(payerFor(s,home.payer)?.name||home.other)+", личный взнос "+coins(home.payer===payerKey(s)?home.cost:home.share)+(home.temporary?", временно "+home.reason+" до "+(home.until!=null?clockLabel(home.until,s.calendar):home.term||"решения героя"):""));
    if(!compact&&l.homes.length) parts.push("Недвижимость "+JSON.stringify(l.homes.slice(0,12).map(h=>[h.name,h.type,h.owner,h.residents,h.room,h.comfort,h.ended?"выехал":h.status])));
  }
  if(lifeOn("agenda")&&l.events.length){
    const now=lifeNow(s);
    const plans=agendaRows(l,now);
    if(plans.length) parts.push("Планы "+plans.slice(0,compact?2:6).map(({event:e,time})=>e.name+" "+lifeStamp(s,time)+" на "+e.duration+" мин").join(", "));
  }
  const c=l.career,u=l.school;
  if(lifeOn("career")&&s.sheet.job.name) parts.push("Работа "+s.sheet.job.name+" · "+[c.employer,c.pause?"временно освобождён":c.status==="ended"?"без работы":"работает",c.hours,"уровень "+c.rank,"отношения "+Math.round(c.standing)].filter(Boolean).join(", "));
  if(lifeOn("school")&&u.name) parts.push("Учёба "+[u.name,u.major,u.graduated?"диплом":"курс "+u.year,u.subjects,u.grades.slice(-3).map(g=>g.subject+" "+g.score).join(", ")].filter(Boolean).join(" · "));
  if(lifeOn("school")&&u.diplomas?.length) parts.push("Дипломы "+u.diplomas.join(", "));
  if(!parts.length&&!lifeOn("agenda")) return "";
  if(!lifeOn("narrate")&&!lifeOn("activity")) return "\n"+parts.join(". ").slice(0,compact?390:1650)+". Все платежи уже учтены.";
  const rule=(lifeOn("activity")?" За состоявшееся действие героя state.life.activity: sleep|rest|work|study|exam|exercise|wash|social|fun|other.":"")+
    (lifeOn("narrate")&&lifeOn("agenda")?" Для предложения встречи state.life.plan={name,inMinutes,duration}.":"")+
    (lifeOn("narrate")&&lifeOn("housing")&&currentHome(l)?.term?" Если условие выезда точно выполнено, укажи state.life.endStay=true. Решение оставь герою.":"");
  return "\n"+parts.join(". ").slice(0,compact?390:1650)+". Платежи жилья, стипендию и аренду учтёт игра. Не дублируй их."+rule;
}
