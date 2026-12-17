const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");

function game(){
  let id=0;
  const read=file=>readFileSync(join(__dirname,"../v2",file),"utf8");
  const c=vm.createContext({
    settings:{life:{},mechTime:true,miniGames:true,mechBills:true},uid:()=>"id"+ ++id,
    structuredClone,STAT_KEYS:["str","con","dex","int","wis","cha"],STAT_NAMES:{int:"Интеллект"},
    pickRnd:list=>list[0],applySurvivalDecay(){},diceModeNow:()=>"always",
    SHOP_TYPES:{},shopSceneType(){},gearBonusForName(){},closeOverlay(){},appendSavedEvent(){},putSave(){},renderSheet(){}
  });
  for(const file of ["currency","calendar","intake","personality","people","attendance","life","living","finance","bills","world","turns","dynasty","trials"]){
    vm.runInContext(read(file+".js"),c,{filename:file+".js"});
  }
  const html=read("index.html");
  vm.runInContext(html.slice(html.indexOf("function ensureSheet("),html.indexOf("function applyFont(")),c);
  const s=c.prepareSave({id:"legacy",char:{name:"Лиана",role:"Лекарь",genre:"fantasy"},
    sheet:{hp:16,gold:81,inventory:["Книга","Книга"]},messages:[],npcs:[{name:"Мира",role:"Маг",attitude:"friend"}]});
  c.curSave=()=>s;
  return {c,s};
}
test("V2 era and party instructions respect custom worlds and survive undo",()=>{
  const {c,s}=game();
  assert.equal(c.worldInstructions(s,false),"");
  c.saveTurnCheckpoint(s,{text:"Переход"});
  s.era="victorian";
  s.storyPrompt="Используй письма";
  s.char.worldNote="Город на воде";
  const restored=c.restoreTurn(s);
  const notes=c.worldInstructions(restored,true);
  assert.match(notes,/Викторианская эпоха/);
  assert.match(notes,/Используй письма/);
  assert.match(notes,/Город на воде/);
  assert.doesNotMatch(c.genreSetting(restored),/средневековье/);
  assert.equal(c.selectedEra("invalid"),null);
});
test("V2 periods include their first year, advance with the clock and rewind with the date",()=>{
  const {c,s}=game();
  const boundaries=[[-2999,"ancient"],[476,"medieval"],[1453,"earlyModern"],[1836,"victorian"],[1900,"century20"],[2000,"modern"],[2100,"future"]];
  let previous="";
  for(const [start,key] of boundaries){
    assert.equal(c.eraAt(start-1),previous);
    assert.equal(c.eraAt(start),key);
    previous=key;
  }
  assert.equal(c.periodLabel("earlyModern"),"Новое время · 1453–1836");
  s.calendar={base:c.midnight(1835,11,31),offset:1439,day:1};
  c.chooseEra(s,"earlyModern");
  c.saveTurnCheckpoint(s,{text:"Полночь"});
  s.minutes++;
  assert.equal(c.activeEra(s),"victorian");
  assert.match(c.worldInstructions(s,true),/Викторианская эпоха/);
  assert.equal(c.activeEra(c.restoreTurn(s)),"earlyModern");
  c.chooseEra(s,"modern");
  assert.equal(c.activeEra(s),"modern");
});
test("BCE has no civil year zero, including schedules, monthly bills and calendar labels",()=>{
  const {c,s}=game();
  s.calendar={base:c.midnight(c.calendarYear(1,true),11,31),offset:1439,day:1};
  assert.match(c.clockLabel(0,s.calendar),/31\.12\.1 до н\. э\./);
  assert.match(c.clockLabel(1,s.calendar),/01\.01\.1 н\. э\./);
  assert.equal(c.nextPayment(s,{period:"month",anchorDay:31},0),31*1440);
  for(const y of [-2999,-43,0,1,476,2000]){
    s.calendar.base=c.midnight(y,2,15);
    const input=c.localDateValue(s,0);
    assert.equal(c.civilMinute(input,"23:59"),c.lifeNow(s),input);
  }
  assert.ok(Number.isNaN(c.civilMinute("31.02.44 до н. э.","00:00")));
  assert.ok(Number.isNaN(c.civilMinute("01.01.0 до н. э.","00:00")));
});
function house(c,s,age=18){
  const f=s.sheet.family=c.founder(s,"Речные",40);
  const heir=c.addRelative(s,{age,link:"daughter",relative:f.current},s.npcs[0]);
  f.heir=heir.id;
  return {f,heir};
}
test("V2 legacy hero keeps their slot. A living heir takes one estate, never a second copy of the partner or company wallet",()=>{
  const {c,s}=game();
  assert.equal(s.sheet.family,undefined);
  const {f,heir}=house(c,s);
  const child=c.addRelative(s,{age:1,name:"Кай",role:"",link:"son",relative:heir.id});
  assert.equal(child.generation,3);
  assert.equal(s.npcs.length,2);
  const firm=c.makeAccount("company","Маяк",0,0);
  firm.balance=300;firm.leader="Лиана";s.accounts.push(firm);
  s.partner={char:{name:"Игорь"},sheet:{hp:20,gold:400}};
  c.prepareSave(s);
  const pay=c.payerKey(s);
  s.sheet.life.homes=[{id:"owned",owned:true,ownerKey:pay,payer:pay},{id:"inn",temporary:true,payer:pay}];
  s.sheet.life.stay="inn";
  s.sheet.job={...c.incomeSource("Врач",50),enabled:true};
  s.sheet.life.school.name="Академия";
  s.sheet.stress=210;
  s.bills=[
    {payer:pay,home:"owned",owed:4,amount:9,active:true,next:60,period:"hour",paid:0,name:"Дом"},
    {payer:pay,home:"inn",owed:7,amount:5,active:true,next:60,period:"hour",paid:0,name:"Гостиница"},
    {payer:"account:"+firm.id,amount:2,active:true,next:60,period:"hour",owed:0,paid:0,name:"Склад"}
  ];
  c.saveTurnCheckpoint(s,{text:"Передача",local:true});
  c.succession(s,true);
  assert.equal(s.id,"legacy");
  assert.equal(s.char.name,"Мира");
  assert.equal(s.char.traits.length,3);
  assert.equal(s.sheet.stress,0);
  assert.equal(s.sheet.job.rate,0);
  assert.equal(s.sheet.life.school.name,undefined);
  assert.equal(s.sheet.inventory.length,2);
  assert.equal(s.sheet.gold,81);
  assert.equal(s.accounts.length,1);
  assert.equal(firm.leader,"Мира");
  assert.equal(firm.balance,300);
  assert.equal(s.partner.sheet.gold,400);
  assert.equal(s.sheet.life.homes.length,1);
  assert.equal(s.sheet.life.homes[0].payer,"hero:Мира");
  assert.equal(s.sheet.life.homes[0].ownerKey,"hero:Мира");
  assert.equal(s.bills[1].active,false);
  assert.equal(s.bills[1].owed,7);
  assert.equal(s.bills[1].payer,"hero:Мира");
  assert.equal(s.npcs.some(n=>n.name==="Мира"),false);
  assert.equal(s.npcs.filter(n=>n.name==="Лиана").length,1);
  assert.equal(f.history.length,1);
  c.accrue(s,60);
  assert.equal(s.sheet.gold,68);
  assert.equal(firm.balance,298);
  const original=c.restoreTurn(s);
  assert.equal(original.char.name,"Лиана");
  assert.equal(original.sheet.life.stay,"inn");
  assert.equal(original.sheet.family.heir,heir.id);
  assert.equal(original.bills[0].payer,pay);
  assert.equal(original.accounts[0].leader,"Лиана");
  assert.equal(original.accounts[0].balance,300);
});
test("V2 growth, optional time, lesson limits and two successions",()=>{
  const {c,s}=game();
  const {f,heir}=house(c,s,5);
  const grandchild=c.addRelative(s,{age:1,name:"Ира",link:"daughter",relative:heir.id});
  assert.equal(c.canTeach(s,heir),false);
  s.minutes+=365*1440;c.familyTime(s,f,365*1440);
  assert.equal(c.familyAge(s,heir),6);
  assert.match(s.messages.at(-1).t,/Мира/);
  c.settings.life.dynasty=false;
  s.minutes+=366*1440;c.familyTime(s,f,366*1440);
  assert.equal(c.familyAge(s,heir),6);
  assert.equal(c.expansionNotes(s).includes("Речные"),false);
  c.settings.life.dynasty=true;
  const before=c.familySkills(s,heir).int;
  assert.ok(c.canTeach(s,heir));
  c.teachRelative(s,heir,"int");
  assert.equal(c.canTeach(s,heir),false);
  c.settings.mechTime=false;
  assert.equal(c.canTeach(s,heir),false);
  s.stats.turns++;
  assert.ok(c.canTeach(s,heir));
  s.sheet.hp=0;
  c.succession(s,false);
  assert.equal(s.sheet.stats.int,before+5);
  assert.equal(s.npcs.some(n=>n.name==="Лиана"),false);
  assert.equal(f.members[0].diedAt,41);
  f.heir=grandchild.id;
  c.succession(s,false);
  assert.equal(f.history.length,2);
  assert.equal(s.char.name,"Ира");
  assert.equal(s.sheet.gold,81);
  assert.match(c.familyNotes(s),/Ира/);
});
test("V2 narrative hazards distinguish puzzles from dialogue and avoid repeat rewards",()=>{
  const {c,s}=game();
  assert.equal(c.obstacleKind("Путь преграждает кодовый замок."),"cipher");
  assert.equal(c.obstacleKind("Нужно незаметно обойти дозор."),"stealth");
  assert.equal(c.obstacleKind("Вчера нужно было обойти дозор."),null);
  assert.equal(c.obstacleKind("Нужно обойти дозор?"),null);
  const response={narration:"Закрыто.",minigame:{type:"cipher",task:"Открыть замок"}};
  s.sinceMinigame=1;
  c.planScene(s,response);
  assert.equal(s.challenge,undefined);
  c.planScene(s,response);
  const challenge=s.challenge;
  assert.equal(challenge.type,"cipher");
  c.finishChallenge(challenge,true);
  c.finishChallenge(challenge,true);
  assert.equal(s.sheet.gold,91);
  s.sinceMinigame=10;
  s.conflict={duel:{kind:"battle"}};
  c.planScene(s,response);
  assert.equal(s.challenge,undefined);
});
test("V2 every patrol offset has a safe path within the step limit",()=>{
  const {c}=game();
  for(let offset=0;offset<4;offset++){
    let path=new Set([12]);
    for(let step=1;step<=12&&!path.has(3);step++){
      const next=new Set();
      for(const pos of path) for(let k=0;k<16;k++){
        const row=Math.floor(k/4);
        if(Math.abs(row-Math.floor(pos/4))+Math.abs(k%4-pos%4)>1) continue;
        if((row===1||row===2)&&c.sentryCell({offset,step},row)===k) continue;
        next.add(k);
      }
      path=next;
    }
    assert.ok(path.has(3));
  }
});
test("V2 tactical checks use stamina, respect nonviolent stakes and keep outcomes across free-text turns",()=>{
  for(const kind of ["battle","debate","chase"]){
    const {c,s}=game();
    s.conflict={name:"Мира",kind,hp:14};
    const d=s.conflict.duel=c.newDuel(s,kind);
    c.duelRound(s,2,10);
    assert.equal(d.focus,5);
    assert.equal(s.sheet.hp,16);
    c.updateStory(s,{conflict:{name:"Мира",danger:"Ответный ход"}});
    assert.equal(s.conflict.duel.round,2);
    c.duelRound(s,3,15);
    c.duelRound(s,1,20);
    assert.equal(s.conflict,undefined);
    assert.equal(s.sheet.gold,81);
    assert.equal(s.sheet.hp,16);
    s.conflict={name:"Мира",kind,hp:20};
    s.conflict.duel=c.newDuel(s,kind);
    c.duelRound(s,0,1);
    assert.equal(s.sheet.hp,kind==="battle"?11:16);
    c.duelRound(s,5,10);
    assert.equal(s.conflict,undefined);
  }
});
