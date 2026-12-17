const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
function game(){
  let seq=0;
  const c=vm.createContext({settings:{life:{},mechTime:true,mechBills:true},uid:()=>String(++seq),applySurvivalDecay(){},durationLabel:String});
  for(const f of ["currency","calendar","bills","finance","personality","intake","life","world"]){
    vm.runInContext(readFileSync(join(__dirname,"../v2",f+".js"),"utf8"),c,{filename:f+".js"});
  }
  const a=c.makeAccount("guild","ДИК",0,0);
  a.balance=1000;
  const s={minutes:0,calendar:{base:c.midnight(2024,1,28),day:1,offset:480},bills:[],billHistory:[],accounts:[a],
    sheet:{hp:20,gold:100},stats:{goldEarned:0},char:{name:"Шустер"},messages:[]};
  const l=c.prepareLife(s.sheet);
  return {c,s,l,a};
}
test("The primary address and its treasury stay separate from a temporary room",()=>{
  const {c,s,l,a}=game();
  const main={id:"main",name:"Особняк",share:0,payer:c.payerKey(s,a),cost:90,period:"day"};
  const room={id:"room",name:"У родителей",temporary:true,until:2880,share:0,payer:"external",cost:30,period:"day"};
  l.homes.push(main,room);
  l.main=main.id;l.stay=room.id;
  for(const h of l.homes)c.housingBills(s,h);
  assert.equal(c.currentHome(l),room);
  assert.equal(s.bills.length,1);
  c.passage(s,2880);
  assert.equal(c.currentHome(l),main);
  assert.equal(s.sheet.gold,100);
  assert.equal(a.balance,820);
});
test("A personal share is charged only until checkout, even through a long skip",()=>{
  const {c,s,l}=game();
  const h={id:"room",name:"Номер",temporary:true,until:2880,share:15,payer:"external",cost:30,period:"day"};
  l.homes.push(h);l.stay=h.id;
  c.housingBills(s,h);c.housingBills(s,h);
  c.passage(s,7200);
  assert.equal(s.sheet.gold,70);
  assert.equal(s.bills[0].active,false);
  assert.equal(s.billHistory.length,2);
});
test("Pausing the clock and life options stops energy and stipend changes",()=>{
  const {c,s,l}=game();
  l.energy=50;
  l.school.stipend={...c.incomeSource("Стипендия",50),enabled:true};
  c.setCadence(s,l.school.stipend,"day");
  c.settings.mechTime=false;
  c.passage(s,1440);
  assert.equal(s.minutes,0);
  c.settings.mechTime=true;
  c.settings.life={energy:false,school:false};
  c.passage(s,1440);
  assert.equal(l.energy,50);assert.equal(s.sheet.gold,100);
  c.settings.life={};
  c.passage(s,60,"work");
  assert.equal(l.energy,44);assert.equal(l.career.minutes,60);
  c.passage(s,240,"sleep");
  assert.equal(l.energy,94);
  c.passage(s,1140);
  assert.equal(s.sheet.gold,150);
});
test("One reminder, one attendance and one missed session across a leap day",()=>{
  const {c,s,l}=game();
  const plan={start:c.lifeNow(s)+30,duration:60,repeat:"day",kind:"study",name:"Лекция"};
  l.events.push(plan);
  c.passage(s,15);
  c.passage(s,15);
  assert.equal(s.messages.length,1);
  c.passage(s,60,"study");
  assert.equal(l.school.attended,1);
  c.passage(s,1440);
  assert.equal(l.school.missed,1);
  assert.equal(c.agendaRows(l,c.lifeNow(s))[0].time,plan.start+2880);
});
test("A denied sleep is not rest and coffee temporarily raises available energy",()=>{
  const {c,s,l}=game();
  l.energy=20;
  assert.equal(c.sceneActivity({text:"Поспал 4 часа"},{narration:"Не удалось уснуть."}),"other");
  c.consumeEffects(s.sheet,c.consumableFor("Кофе"));
  assert.equal(c.effectiveEnergy(l),35);
  c.passage(s,120);
  assert.equal(c.effectiveEnergy(l),14);
});
test("Party rules override defaults for reminders, fatigue and scholarship payments",()=>{
  const {c,s,l}=game();
  l.energy=25;
  l.events.push({start:c.lifeNow(s)+90,duration:30,repeat:"once",kind:"work",name:"Смена"});
  l.school.stipend={...c.incomeSource("Стипендия",10),enabled:true};
  c.setCadence(s,l.school.stipend,"hour");
  vm.runInContext("partyLife={lead:60,speed:2,fatigue:false,stipend:false}",c);
  c.passage(s,60,"work");
  assert.equal(l.energy,13);
  assert.equal(s.sheet.gold,100);
  assert.ok(s.messages.some(m=>m.t.includes("Скоро")));
  c.lifeCheck(s,"cha",()=>assert.fail("Penalty disabled"));
  vm.runInContext("partyLife=null",c);
  c.passage(s,60,"work");
  assert.equal(l.energy,7);
  assert.equal(s.sheet.gold,110);
});
