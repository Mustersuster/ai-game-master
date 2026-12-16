const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");
const ctx=vm.createContext({structuredClone,prepareSave:s=>s,progressThreat(){},
  passage(s,m){s.minutes+=m;s.sheet.life.energy-=2;}});
vm.runInContext(readFileSync(join(__dirname,"../v2/turns.js"),"utf8"),ctx);
const persist=s=>JSON.parse(JSON.stringify(s));
function game(){
  return {id:"a",char:{name:"Анна",worldNote:"Дождь"},minutes:0,stats:{turns:0},
    messages:[],sheet:{gold:20,life:{energy:100},inventory:[]},accounts:[{balance:0,history:[]}],
    world:"x".repeat(4096)};
}
function play(s,plan){
  const d=ctx.stageTurn(s,plan);
  d.messages.push({r:"g",t:"Ответ"});
  d.sheet.gold++;
  d.sheet.inventory.push("Книга "+d.stats.turns);
  const a=d.accounts[0];
  a.balance+=10;
  a.history.push({t:d.minutes,value:a.balance});
  if(a.history.length>10) a.history.shift();
  d.undo.end=d.messages.length;
  return persist(d);
}
test("Rewind to the opening or undo every turn after export without duplicating the world",()=>{
  const first=game();
  let s=play(first,{text:"Первая сцена",start:true});
  for(let i=1;i<=100;i++) s=play(s,{text:"Шаг "+i,minutes:60});
  assert.equal(s.pastTurns.length,100);
  assert.ok(JSON.stringify(s.pastTurns).length<50000);
  assert.deepEqual(persist(ctx.restoreTurn(s,101)),first);
  let copy=s;
  for(let i=99;i>=0;i--){
    copy=persist(ctx.restoreTurn(copy));
    assert.equal(copy.stats.turns,i);
    assert.equal(copy.minutes,60*i);
    assert.equal(copy.sheet.gold,21+i);
    assert.equal(copy.sheet.life.energy,100-2*i);
    assert.equal(copy.accounts[0].history.at(-1).value,10*(i+1));
    assert.equal(copy.sheet.inventory.length,i+1);
    assert.equal(copy.messages.length,i*2+1);
    if(i===30) assert.deepEqual(copy,persist(ctx.restoreTurn(s,70)));
  }
  assert.deepEqual(persist(ctx.restoreTurn(copy)),first);
});
test("A legacy checkpoint survives regeneration and a new branch replaces discarded turns",()=>{
  const first=game();
  let s=play(first,{text:"Старый ход",minutes:5});
  s.sheet.inventory=[];
  s.sheet.life.stay="Дом";
  s.messages.push({r:"s",t:"Переезд"});
  s=play(s,{text:"Б",minutes:10});
  s=play(s,{...s.undo.plan,regen:true});
  assert.equal(s.pastTurns.length,1);
  assert.equal(s.minutes,15);
  const back=persist(ctx.restoreTurn(s));
  assert.deepEqual(back.sheet.inventory,[]);
  assert.equal(back.sheet.life.stay,"Дом");
  assert.equal(back.undo.plan.text,"Старый ход");
  const branch=play(back,{text:"В",minutes:20});
  assert.equal(branch.minutes,25);
  assert.equal(branch.pastTurns.length,1);
  assert.deepEqual(persist(ctx.restoreTurn(branch,2)),first);
});
