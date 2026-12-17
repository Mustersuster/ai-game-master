// The family belongs to a playable character, including when two players alternate.
const kinship={
  daughter:["Дочь",1],son:["Сын",1],child:["Приёмный ребёнок",1],
  wife:["Жена",0],husband:["Муж",0],partner:["Партнёр",0],
  sister:["Сестра",0],brother:["Брат",0],mother:["Мать",-1],father:["Отец",-1],kin:["Родня",0]
};
function ageRecord(s,age){
  return {age,at:s.minutes,epoch:calendarDate(s.minutes,s.calendar).getTime()};
}
function familyAge(s,m,minutes=s.minutes){
  if(m.diedAt!=null) return m.diedAt;
  // Pausing over a leap year must not change the length of a year already lived.
  const start=new Date(m.epoch),now=new Date(m.epoch+(minutes-m.at)*60000);
  const birthday=start.getUTCMonth()*32+start.getUTCDate();
  const today=now.getUTCMonth()*32+now.getUTCDate();
  return m.age+Math.max(0,now.getUTCFullYear()-start.getUTCFullYear()-(today<birthday?1:0));
}
function ageStage(age){
  return age<6?"Раннее детство":age<12?"Детство":age<18?"Юность":age<60?"Зрелость":"Старшее поколение";
}
function familyTime(s,f,minutes){
  for(const m of f.members){
    if(m.diedAt!=null) continue;
    if(!lifeOn("dynasty")){m.at+=minutes;continue;}
    const age=familyAge(s,m);
    if(ageStage(age)!==ageStage(familyAge(s,m,s.minutes-minutes))){
      s.messages.push({r:"s",t:"Семья · "+m.name+" · "+age+" г. · "+ageStage(age)});
    }
  }
}
function founder(s,name,age){
  const current=uid();
  return {name,current,members:[{id:current,name:s.char.name,...ageRecord(s,age),generation:1,role:s.char.role,traits:s.char.traits}],history:[]};
}
function familyMember(f,id){
  return f.members.find(m=>m.id===id);
}
function familyNpc(s,m){
  return s.npcs.find(n=>n.id===m.npcId)||s.npcs.find(n=>sameName(m.name,n.name));
}
function kinLabel(f,m){
  const relative=familyMember(f,m.relative);
  const second=familyMember(f,m.second);
  if(!relative) return "Основатель рода";
  const [title,shift]=kinship[m.link];
  const label=shift>0?(second?"родители":"родитель"):shift<0?"ребёнок":"в семье";
  return title+" · "+label+" — "+relative.name+(second?" и "+second.name:"");
}
function familyNotes(s,compact=false){
  const f=s.sheet.family,current=familyMember(f,f.current),heir=familyMember(f,f.heir);
  const first=[current,heir].filter(Boolean);
  const roster=[...first,...f.members.filter(m=>!first.includes(m)).reverse()].slice(0,compact?4:14);
  const rows=roster.map(m=>m.name+" ("+familyAge(s,m)+" г., поколение "+m.generation+", "+kinLabel(f,m)+(m.diedAt!=null?", умер":m.retired?", отошёл от дел":"")+")");
  return ("Род «"+f.name+"». Сейчас игрок — "+current.name+". "+(heir?"Наследник — "+heir.name+". ":"")+
    "Не меняй героя сам. Родство указано относительно названного человека. "+rows.join(". ")).slice(0,compact?380:1400);
}
function addRelative(s,{name,role,age,link,relative,second},npc){
  const f=s.sheet.family,base=familyMember(f,relative);
  const shift=kinship[link][1];
  if(base.generation+shift===0) for(const m of f.members) m.generation++;
  if(!npc){
    const parent=base.id===f.current?s.char:familyNpc(s,base)||base;
    const inherited=shift===1&&link!=="child"?parent.traits?.slice(0,1)||[]:[];
    const traits=compatibleTraits([...inherited,...randomTraits()]).map(t=>t.id);
    npc={name,role,traits,attitude:"friend",note:"Из семьи «"+f.name+"»"};
    s.npcs.push(npc);
  }
  prepareContact(s,npc);
  const traits=compatibleTraits([...(npc.traits||[]),...randomTraits()]).map(t=>t.id);
  npc.traits=traits;
  const member={id:uid(),npcId:npc.id,name:npc.name,role:npc.role,traits,...ageRecord(s,age),link,relative,
    generation:base.generation+shift,skills:{}};
  if(second&&shift===1&&second!==relative) member.second=second;
  f.members.push(member);
  return member;
}
function familySkills(s,m){
  const age=familyAge(s,m);
  const base=age<6?2:age<12?7:age<18?12:16;
  const focus=roleSkill((familyNpc(s,m)||m).role);
  return Object.fromEntries(STAT_KEYS.map(k=>[k,Math.min(100,base+(k===focus?4:0)+(m.skills?.[k]||0))]));
}
function canTeach(s,m){
  if(m.retired||m.diedAt!=null||m.id===s.sheet.family.current||s.sheet.hp<=0||familyAge(s,m)<6||s.conflict) return false;
  return settings.mechTime===false?m.lessonTurn!==s.stats.turns:m.lessonDay!==gameDay(s.minutes,s.calendar);
}
function teachRelative(s,m,key){
  const old=familySkills(s,m)[key];
  m.skills[key]=(m.skills[key]||0)+Math.min(5,100-old);
  passage(s,60,"social");
  m.lessonDay=gameDay(s.minutes,s.calendar);
  m.lessonTurn=s.stats.turns;
  const n=familyNpc(s,m);
  if(n&&settings.mechNPC!==false){
    changeBond(s,n,{trustDelta:3});
    rememberContact(s,n,"Совместное занятие · "+STAT_NAMES[key]);
  }
  return "Наставничество · "+s.char.name+" и "+m.name+" · "+STAT_NAMES[key]+" "+old+" → "+familySkills(s,m)[key];
}
function estate(s){
  const owned=s.sheet.life.homes.filter(h=>h.owned);
  const dropped=s.sheet.life.homes.filter(h=>!h.owned);
  const bills=s.bills.filter(b=>b.payer===payerKey(s));
  const leaders=s.accounts.filter(a=>sameName(a.leader,s.char.name));
  return {owned,dropped,bills,leaders};
}
function succession(s,inheritOffice){
  const old=s.sheet,f=old.family,from=familyMember(f,f.current),to=familyMember(f,f.heir);
  const dead=old.hp<=0,stats=familySkills(s,to),npc=familyNpc(s,to)||to;
  const {owned,dropped,bills,leaders}=estate(s);
  const previous=payerKey(s);
  const date=clockLabel(s.minutes,s.calendar);
  if(dead) from.diedAt=familyAge(s,from);
  else{
    from.retired=true;
    const former=from.contact||familyNpc(s,from)||{name:from.name,attitude:"friend"};
    if(!s.npcs.includes(former)) s.npcs.push(former);
    Object.assign(former,{role:s.char.role,traits:s.char.traits});
    former.note||="Прежний герой · "+f.name;
    former.id??=uid();
    from.npcId=former.id;
  }
  delete from.contact;
  if(npc!==to) to.contact=npc;
  s.npcs=s.npcs.filter(n=>n!==npc&&!sameName(n.name,to.name)&&!(dead&&sameName(n.name,from.name)));
  for(const a of leaders) a.leader=inheritOffice?to.name:dead?"":from.name;
  if(sameName(s.primaryHero,from.name)) s.primaryHero=to.name;
  f.current=to.id;
  delete f.heir;
  const line=from.name+(dead?" · гибель":" · уход на покой")+" → "+to.name+" · "+date;
  f.history.push(line);
  s.char={...s.char,name:to.name,role:npc.role||"Наследник",traits:npc.traits,trait:"",hobby:"",opening:""};
  const next=payerKey(s);
  for(const b of bills) b.payer=next;
  for(const b of s.bills) if(b.home&&dropped.some(h=>h.id===b.home)) b.active=false;
  for(const h of owned){
    h.owner=to.name;
    h.ownerKey=next;
    if(h.payer===previous) h.payer=next;
  }
  // Transfer existing objects once. Accounts and the other player's wallet stay in place.
  const main=owned.find(h=>h.id===old.life.main)||owned[0];
  s.sheet={family:f,stats,gold:old.gold,inventory:old.inventory,gear:old.gear,items:old.items,
    loadout:old.loadout,life:{homes:owned,main:main?.id}};
  s.growth=0;
  for(const key of ["conflict","shop","challenge","offer","npcMoment"]) delete s[key];
  s.billOffers=[];
  prepareSave(s);
  return "Наследование · "+line+". Игрок теперь "+to.name+". Деньги, вещи, собственность и обязательства уже переданы.";
}

function dynastyForm(title){
  openOverlay(title);
  const form=document.createElement("form");
  form.className="formGrid lifeForm";
  $("ovBody").append(form);
  form.finish=(label,save)=>{
    const b=makeButton(form,label,()=>{},"btn warn wide");
    b.type="submit";
    makeButton(form,"Назад",openDynasty,"iconbtn wide");
    form.onsubmit=e=>{
      e.preventDefault();
      save();
    };
  };
  return form;
}
function ageInput(form,age){
  const input=lifeField(form,"age","Полных лет",age,"number");
  input.step=1;
  input.max=9999;
  return input;
}
function familySave(s,text){
  if(curSave()?.revision!==s.revision) return openDynasty();
  recordEvent(s,text);
  openDynasty();
}
function relativeForm(s){
  const f=s.sheet.family,form=dynastyForm("Добавить в семью");
  const taken=name=>f.members.some(m=>sameName(m.name,name))||sameName(name,s.partner?.char.name);
  const npcs=s.npcs.filter(n=>!taken(n.name));
  const source=lifeField(form,"source","Персонаж","","",{"":"Создать нового",...Object.fromEntries(npcs.map(n=>[n.id,n.name]))});
  const name=lifeField(form,"member","Имя");
  const role=lifeField(form,"role","Роль или занятие");
  name.required=true;name.maxLength=40;role.maxLength=60;
  source.onchange=()=>{
    const n=npcs.find(n=>n.id===source.value);
    name.value=n?.name||"";
    role.value=n?.role||"";
    name.readOnly=role.readOnly=!!n;
  };
  const age=ageInput(form,18);
  const link=lifeField(form,"link","Кем приходится","daughter","",Object.fromEntries(Object.entries(kinship).map(([k,v])=>[k,v[0]])));
  const names=Object.fromEntries(f.members.map(m=>[m.id,m.name]));
  const parent=lifeField(form,"relative","Кому",f.current,"",names);
  const second=lifeField(form,"second","Второй родитель","","",{"":"Не указан",...names});
  link.onchange=parent.onchange=()=>{
    const base=familyMember(f,parent.value);
    second.value="";
    second.parentElement.hidden=kinship[link.value][1]!==1;
    for(const option of second.options){
      const other=familyMember(f,option.value);
      option.disabled=!!other&&(other===base||other.generation!==base.generation);
    }
  };
  link.onchange();
  form.finish("Добавить",()=>{
    const n=npcs.find(n=>n.id===source.value);
    const title=name.value.trim();
    if(!title||taken(title)) return alert("Нужно уникальное имя для члена семьи.");
    if(!n&&s.npcs.some(x=>sameName(x.name,title))) return alert("Выбери этого персонажа из списка НПС.");
    const m=addRelative(s,{name:title,role:role.value.trim(),age:+age.value,link:link.value,relative:parent.value,second:second.value},n);
    familySave(s,"Семья · "+m.name+" · "+kinLabel(f,m)+" · "+m.age+" г.");
  });
}
function showRelative(s,m){
  const f=s.sheet.family,self=m.id===f.current;
  openOverlay(m.name);
  const body=$("ovBody"),npc=self?s.char:familyNpc(s,m)||m;
  const card=lifeCard(body,kinLabel(f,m),[npc.role,traitNames(npc)].filter(Boolean).join("\n"));
  const age=ageInput(card,familyAge(s,m));
  makeButton(card,"Сохранить возраст",()=>{
    if(!age.reportValidity()) return;
    Object.assign(m,ageRecord(s,+age.value));
    familySave(s,"Возраст · "+m.name+" · "+m.age+" г.");
  });
  if(!self){
    if(m.id===f.heir) makeButton(body,"Отменить назначение",()=>{
      delete f.heir;
      familySave(s,"Наследник пока не выбран.");
    });
    else makeButton(body,"Назначить наследником",()=>{
      if(sameName(s.partner?.char.name,m.name)) return alert("Этот персонаж уже играет в паре.");
      f.heir=m.id;
      familySave(s,"Наследник · "+m.name);
    },"btn warn");
    const skills=familySkills(s,m);
    const lesson=lifeCard(body,"Наставничество",settings.mechTime===false?"Одно занятие за ход.":"С шести лет можно заниматься раз в игровой день. Урок занимает час.");
    const options=Object.fromEntries(STAT_KEYS.map(k=>[k,STAT_NAMES[k]+" · "+skills[k]]));
    const key=lifeField(lesson,"skill","Навык",STAT_KEYS.find(k=>skills[k]<100)||"str","",options);
    const button=makeButton(lesson,"Провести занятие · до +5",()=>{
      if(!canTeach(s,m)||skills[key.value]>=100) return;
      if(localDecision(s,"Урок · "+m.name,()=>teachRelative(s,m,key.value))) openDynasty();
    });
    const unavailable=familyAge(s,m)<6?"Занятия с шести лет":s.sheet.hp<=0||s.conflict?"Сейчас заниматься нельзя":settings.mechTime===false?"Сначала сделай ход":"Сегодня уже занимались";
    if(!canTeach(s,m)) button.textContent=unavailable;
    key.onchange=()=>{button.disabled=!canTeach(s,m)||skills[key.value]>=100;};
    key.onchange();
    if(!f.members.some(child=>child.relative===m.id||child.second===m.id)){
      makeButton(body,"Убрать из семьи",()=>{
        if(!confirm("Убрать из семьи? Карточка НПС сохранится.")) return;
        f.members=f.members.filter(person=>person!==m);
        if(f.heir===m.id) delete f.heir;
        const shift=Math.min(...f.members.map(person=>person.generation))-1;
        if(shift) for(const person of f.members) person.generation-=shift;
        familySave(s,"Изменение родословной · "+m.name+" больше не входит в семью.");
      });
    }
  }
  makeButton(body,"К семье",openDynasty);
}
function showEstate(s){
  const f=s.sheet.family,m=familyMember(f,f.heir);
  if(!m||m.retired||m.diedAt!=null||m.id===f.current||sameName(m.name,s.partner?.char.name)) return alert("Выбери другого наследника.");
  const {owned,dropped,bills,leaders}=estate(s),dead=s.sheet.hp<=0;
  openOverlay("Наследство · "+m.name);
  const body=$("ovBody");
  const bio=lifeCard(body,m.name+" · "+familyAge(s,m)+" г.",traitNames(familyNpc(s,m)||m));
  contactFact(bio,"Навыки",Object.entries(familySkills(s,m)).map(([k,v])=>STAT_SHORT[k]+" "+v).join(" · "));
  const card=lifeCard(body,"Перейдёт наследнику",coins(s.sheet.gold)+" · Предметов "+(s.sheet.inventory.length+s.sheet.gear.length));
  contactFact(card,"Недвижимость",owned.map(h=>h.name).join(", ")||"Нет");
  contactFact(card,"Долги",coins(bills.reduce((sum,b)=>sum+b.owed,0)));
  const active=bills.filter(b=>b.active&&!dropped.some(h=>h.id===b.home));
  contactFact(card,"Платежи",active.map(b=>b.name+" · "+coins(b.amount)+" · "+periods[b.period]).join("\n")||"Нет");
  if(dropped.length) contactFact(card,"Проживание и будущие платежи прекратятся",dropped.map(h=>h.name).join(", "));
  let transfer;
  if(leaders.length){
    const box=lifeCard(body,"Руководство",leaders.map(a=>a.name).join(", ")+"\nБюджеты и штат сохраняются.");
    transfer=lifeField(box,"office","Кто возглавит","yes","",{yes:m.name,no:dead?"Оставить без руководителя":s.char.name});
  }
  lifeCard(body,dead?"Подтвердить гибель героя":"Уход на покой",s.char.name+(dead?" останется в летописи рода.":" останется в мире как НПС.")+
    " История и задания сохранятся. У нового героя будут свои здоровье, характер и навыки. Работа, учёба, стресс и расписание не перейдут.");
  if(!dead&&s.conflict) lifeCard(body,"Идёт конфликт","Сначала заверши противостояние.");
  else makeButton(body,"Играть дальше · "+m.name,()=>{
    if(!confirm((dead?"Подтвердить гибель героя":"Завершить путь героя")+" и передать наследство? Новый герой — "+m.name+".")) return;
    if(localDecision(s,"Наследование · "+m.name,()=>succession(s,transfer?.value==="yes"))){
      $("inAction").value=$("preview").textContent="";
      closeOverlay();
    }
  },"btn warn");
  makeButton(body,"Назад",openDynasty);
}
function openDynasty(){
  const s=curSave();
  if(!s||busy||s.pending||!lifeOn("dynasty")) return;
  const f=s.sheet.family;
  openOverlay(f?"Династия · "+f.name:"Династия");
  const body=$("ovBody");
  if(!f){
    const box=lifeCard(body,s.char.name,"Создай род в этой партии. Можно добавить родственников из НПС или придумать своих. Возраст меняется с игровым календарём. Только ты решаешь, когда передать наследство.");
    const name=lifeField(box,"house","Название рода",s.char.name);
    const age=ageInput(box,30);
    name.maxLength=60;
    makeButton(box,"Основать династию",()=>{
      if(!age.reportValidity()||!name.value.trim()) return;
      s.sheet.family=founder(s,name.value.trim(),+age.value);
      familySave(s,"Основан род «"+name.value.trim()+"» · "+s.char.name);
    },"btn warn");
    return;
  }
  const heir=familyMember(f,f.heir);
  const box=lifeCard(body,s.char.name+" · "+familyAge(s,familyMember(f,f.current))+" г.",heir?"Наследник · "+heir.name:"Чтобы выбрать наследника, открой карточку родственника.");
  makeButton(box,"Добавить родственника",()=>relativeForm(s));
  if(heir) makeButton(box,"Наследство",()=>showEstate(s),"btn warn");
  const sorted=[...f.members].sort((a,b)=>a.generation-b.generation);
  let generation=0,list;
  for(const m of sorted){
    if(generation!==m.generation){
      generation=m.generation;
      list=lifeCard(body,"Поколение "+generation);
      list.classList.add("familyBranch");
    }
    const age=familyAge(s,m);
    const status=m.diedAt!=null?"Умер":m.retired?"На покое":m.id===f.current?"Герой":m===heir?"Наследник":"";
    const row=makeButton(list,m.name+" · "+age+" г.",()=>showRelative(s,m),"kinRow");
    const detail=document.createElement("small");
    detail.textContent=[status,kinLabel(f,m),ageStage(age)].filter(Boolean).join(" · ");
    row.append(detail);
    if(m.id===f.current||m===heir) row.classList.add("chosen");
    row.disabled=!!m.retired||m.diedAt!=null;
  }
  if(f.history.length) lifeCard(body,"Летопись рода",f.history.slice().reverse().join("\n"));
}
