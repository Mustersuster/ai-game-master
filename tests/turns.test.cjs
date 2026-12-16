// Run with node --test tests/*.test.cjs
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");

function game(){
  const settings={diceMode:"important",miniGames:true};
  const ctx=vm.createContext({
    settings,diceModeNow:()=>settings.diceMode,uid:()=>"abc",amount:Number,
    financeOffer(){},storyBills(){},shopSceneType(){},SHOP_TYPES:{},
    closeOverlay(){},putSave(){},appendSavedEvent(){},renderSheet(){},coins:String
  });
  for(const file of ["personality","intake","people","world","turns"]){
    vm.runInContext(readFileSync(join(__dirname,"../v2",file+".js"),"utf8"),ctx,{filename:file+".js"});
  }
  return ctx;
}
function hero(){
  return {char:{name:"Лиана",traits:["truth","greed","justice"],hobby:""},
    sheet:{hp:10,maxHp:20,satiety:10,thirst:10,drunk:0,inventory:[],gold:100},
    npcs:[],messages:[],sinceMinigame:0,stats:{goldEarned:0}};
}
function eat(ctx,s,text,narration="",state={}){
  const portions=ctx.reserveIntake(s,text,{narration,state});
  const before=s.sheet.hp;
  if(state.hp!=null) s.sheet.hp=state.hp;
  if(state.removeItem) {
    const index=s.sheet.inventory.indexOf(state.removeItem);
    if(index>=0) s.sheet.inventory.splice(index,1);
  }
  ctx.applySceneIntake(s,portions,before);
}
test("Supplies match complete words and Russian case endings",()=>{
  const c=game();
  for(const name of ["Медаль","Медный ключ","Песок","Громоотвод","Джинсы","Бутылка из-под вина","Пустая фляга","Чашка для чая"]){
    assert.equal(c.consumableFor(name),null,name);
  }
  for(const name of ["Чай","Кофе","Фляга с водой","Вода в бурдюке","пью воду","выпил воды"]) {
    assert.equal(c.consumableFor(name)?.thirst,30,name);
  }
  for(const name of ["Мёд","Хлеб","Мясо вяленое","Яйца (дюжина)","Сухпаёк","Горячий ужин","Яблоки"]){
    assert.equal(c.consumableFor(name)?.kind,"food",name);
  }
  assert.equal(c.consumableFor("Кружка эля").kind,"alcohol");
  assert.equal(c.consumableFor("Зелье лечения").hp,8);
});
test("One serving, one heal even when the narrator sends redundant changes",()=>{
  const c=game(),s=hero(),sh=s.sheet;
  sh.inventory=["Хлеб","Хлеб","Сыр"];
  eat(c,s,"Съел хлеб","Ты ешь хлеб.",{removeItem:"Хлеб",intake:{food:"meal"},hp:11});
  assert.deepEqual(sh.inventory,["Хлеб","Сыр"]);
  assert.deepEqual([sh.satiety,sh.hp],[25,11]);
  eat(c,s,"Съел хлеб");
  eat(c,s,"Съел хлеб","Ты доедаешь последний кусок хлеба.");
  assert.deepEqual(sh.inventory,["Сыр"]);
  assert.deepEqual([sh.satiety,sh.hp],[40,12]);
  eat(c,s,"Ем хлеб в кафе");
  assert.equal(sh.satiety,55);
  eat(c,s,"Ем сыр","Тебя угощают.",{intake:{foodItem:"external"}});
  assert.deepEqual(sh.inventory,["Сыр"]);
  assert.equal(sh.satiety,67);
});
test("Refused drinking cannot spend the flask or cancel a successful meal",()=>{
  const c=game(),s=hero(),sh=s.sheet;
  sh.inventory=["Хлеб","Фляга с водой"];
  eat(c,s,"Съел хлеб и пью воду из фляги","Фляга пуста. Ты так и не сделал ни глотка.",{removeItem:"Фляга с водой",intake:{drink:true}});
  assert.deepEqual([sh.satiety,sh.thirst],[25,10]);
  eat(c,s,"Пью воду","",{removeItem:"Фляга с водой",intake:{drink:false}});
  assert.deepEqual(sh.inventory,["Фляга с водой"]);
  eat(c,s,"Пью воду из фляги");
  eat(c,s,"Пью воду из фляги");
  assert.deepEqual(sh.inventory,[]);
  assert.equal(sh.thirst,40);
});
test("Generic meals, restrictions on actors and toggles",()=>{
  const c=game(),s=hero(),sh=s.sheet;
  for(const t of ["Я хочу поесть","Мира поела и выпила воду","Я не пил и не ел","Выпить воду?","Говорю «пью воду»","Купил хлеб"]) eat(c,s,t,"Мира пьёт воду.");
  assert.deepEqual([sh.satiety,sh.thirst],[10,10]);
  eat(c,s,"Я пил воду и завтракал с едой");
  assert.deepEqual([sh.satiety,sh.thirst],[45,40]);
  c.settings.mechThirst=false;
  eat(c,s,"Завтракаю и пью воду");
  assert.deepEqual([sh.satiety,sh.thirst],[80,40]);
});
test("A gift is material and a statement of intent is not a decision",()=>{
  const c=game(),s=hero();
  for(const text of ["Дарю улыбку Мире","Жертвую собой","Я не обманываю друга","Если бы я отдал всё золото","Хочу отдать все сбережения"]){
    assert.equal(c.stressEvent(s,text,{kind:"against",trait:"greed"}),null,text);
  }
  assert.equal(c.clearDecision(s,"Отдаю прохожему все сбережения").trait,"greed");
  assert.equal(c.clearDecision(s,"Я сказал неправду другу").trait,"truth");
  assert.equal(c.stressEvent(s,"Я сказал неправду другу",{kind:"against",trait:"truth"})[0],16);
});
test("Smart checks detect actions and pick skills, while manual modes still work",()=>{
  const c=game(),s=hero();
  for(const text of ["Киваю","Просто иду за тобой","Обнимаю друга","Молча читаю письмо","Выпиваю воду","Говорю про бой","Не атакую","Рассказываю о ловушке","Хочу украсть яблоко","Прошу о помощи","Закрыл дверь"]){
    assert.equal(c.requiresRoll(s,text),false,text);
  }
  for(const [text,key] of [["Лгу другу","cha"],["Уговариваю стража уйти","cha"],["Проверяю, честна ли Мира","wis"],["Взламываю замок","dex"],["Расшифровать письмо","int"],["Атакую","str"]]){
    assert.equal(c.requiresRoll(s,text),true,text);
    assert.equal(c.skillFor(text),key,text);
  }
  assert.equal(c.requiresRoll(s,"!Киваю"),true);
  c.settings.diceMode="off";
  assert.equal(c.requiresRoll(s,"!Атакую"),false);
  c.settings.diceMode="always";
  assert.equal(c.requiresRoll(s,"Киваю"),true);
});
test("Quiet turns never force a challenge. Scene rewards are paid once",()=>{
  const c=game(),s=hero();
  c.curSave=()=>s;
  for(let i=0;i<20;i++) c.planScene(s,{narration:"Мира закрыла дверь. Вы обсуждаете ключ и замок."});
  assert.ok(!s.challenge);
  assert.equal(c.obstacleKind("Терминал требует пароль."),"sequence");
  c.planScene(s,{narration:"Путь преграждает завал.",minigame:{type:"clicks",task:"Разобрать завал"}});
  const trial=s.challenge;
  assert.ok(trial);
  c.finishChallenge(trial,true);
  c.finishChallenge(trial,true);
  assert.deepEqual([s.sheet.gold,s.stats.goldEarned],[110,10]);
  c.settings.miniRewards=false;
  s.challenge={id:"second"};
  c.finishChallenge(s.challenge,true);
  assert.equal(s.sheet.gold,110);
});
test("A conflict survives partial updates and closes only on an actual outcome",()=>{
  const c=game(),s=hero();
  const guard={name:"Страж",hp:8,goal:"Преградить путь"};
  for(const narration of ["Страж не сдался.","Страж отступил на шаг.","Если страж признал поражение, пора идти.","Мира признала поражение.","«Страж признал поражение», — врёт Мира."]){
    assert.equal(c.narratedResolution(guard.name,narration),false,narration);
  }
  for(const [narration,conflict] of [["Страж признал поражение и ушёл."],["Бой закончился."],["Вы заключили перемирие."],["",{status:"won"}],["",{hp:0}],["",null]]){
    s.conflict=guard;
    c.updateStory(s,{conflict:{name:"Страж",danger:"Плен"}});
    assert.equal(s.conflict.hp,8);
    c.updateStory(s,{conflict});
    c.settleConflict(s,guard,{narration,state:{conflict}});
    assert.ok(!s.conflict,narration);
  }
});
