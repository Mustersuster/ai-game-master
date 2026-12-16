const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");

function campaign(){
  const settings={mechNPC:true,npcInitiative:true,narrator:{autonomy:"medium"}};
  let seq=0;
  const c=vm.createContext({settings,uid:()=>String(++seq),pickRnd:a=>a[0]});
  for(const file of ["intake","narrator","personality","people","world"]){
    vm.runInContext(readFileSync(join(__dirname,"../v2",file+".js"),"utf8"),c,{filename:file+".js"});
  }
  const s={stats:{turns:0},char:{name:"Лиана"},sheet:{hp:10},messages:[],
    npcs:[{name:"Мира",role:"Торговец",attitude:"friend",note:"Знакомая с пристани",traits:["truth","calm","industry"]}]};
  const n=s.npcs[0];
  c.prepareContact(s,n);
  return {c,s,n};
}
test("A legacy friend stays a friend. Two player characters have independent bonds",()=>{
  const {c,s,n}=campaign();
  assert.equal(c.contactBond(s,n).trust,75);
  s.char.name="Игорь";
  c.prepareContact(s,n);
  assert.equal(n.attitude,"neutral");
  c.updateContacts(s,{npc:{name:"МИРА",attitude:"enemy"}});
  assert.equal(n.attitude,"enemy");
  s.char.name="Лиана";
  c.prepareContact(s,n);
  assert.equal(n.attitude,"friend");
  assert.equal(n.bonds.length,2);
  assert.equal(n.note,"Знакомая с пристани");
});
test("Only one capped change per NPC per turn, with a bounded journal",()=>{
  const {c,s,n}=campaign();
  const npc={name:n.name,trustDelta:120,fearDelta:-100,respectDelta:7,attitude:"enemy",event:"Вернули долг"};
  c.updateContacts(s,{npc,npcs:[npc]});
  const b=c.contactBond(s,n);
  assert.deepEqual([b.trust,b.respect,b.fear],[90,72,0]);
  assert.equal(n.journal.length,1);
  for(let i=1;i<=20;i++){
    s.stats.turns=i;
    c.updateContacts(s,{npc});
  }
  assert.deepEqual([b.trust,b.respect,b.fear],[100,100,0]);
  assert.equal(n.journal.length,12);
  assert.equal(n.attitude,"friend");
  c.updateContacts(s,{npc:{name:"Мира",attitude:"friend"}});
  assert.equal(b.trust,100);
});
test("Secrets are private until a reveal. Public goals can end or be replaced",()=>{
  const {c,s,n}=campaign();
  const secret="Брат скрывается в порту";
  const update=fields=>c.updateContacts(s,{npc:{name:n.name,...fields}});
  update({goal:"Найти брата",nextStep:"Посетить маяк",secret,clue:"Письмо с якорем"});
  update({note:secret,clue:"Подсказка · "+secret,event:secret});
  assert.equal(n.clue,"Письмо с якорем");
  assert.equal(n.note,"Знакомая с пристани");
  update({event:"Найдена карта",secret:"Подмена тайны"});
  assert.equal(n.secret,secret);
  assert.ok(!JSON.stringify([s.messages,n.journal]).includes(secret));
  for(const compact of [false,true]){
    const prompt=c.contactContext(s,"Обращаюсь к Мире",compact);
    assert.ok(prompt.includes(secret)&&prompt.includes("Найти брата"));
  }
  update({reveal:true,goalStatus:"done"});
  update({reveal:true,secret});
  assert.equal(n.secret,undefined);
  assert.equal(n.discoveries.length,1);
  assert.equal(n.clue,undefined);
  assert.equal(n.nextStep,undefined);
  assert.ok(s.messages.some(m=>m.t.includes(secret)));
  update({goal:"Открыть мастерскую"});
  assert.equal(n.goalStatus,"active");
});
test("A named speaker has social modifiers. A group or an unrelated action has none",()=>{
  const {c,s,n}=campaign();
  c.updateContacts(s,{npc:{name:"Игорь",role:"Проводник"}});
  function bonus(text){
    let total=0;
    c.socialBonus(s,text,(_,value)=>total+=value);
    return total;
  }
  assert.equal(bonus("Убеждаю Миру"),1);
  assert.equal(bonus("Договариваюсь с Мирой"),1);
  assert.equal(bonus("Уговариваю Миру и Игоря"),0);
  assert.equal(bonus("Убеждаю Мирослава"),0);
  c.contactBond(s,n).fear=80;
  assert.equal(bonus("Запугиваю Миру"),2);
});
test("Initiative respects pacing, the scene, per-person and global switches",()=>{
  const {c,s,n}=campaign();
  n.goal="Посетить пристань";
  const pick=()=>c.nextContact(s,"Слушаю Миру");
  s.stats.turns=3;
  assert.equal(pick(),null);
  c.settings.narrator.autonomy="high";
  assert.equal(pick(),n);
  s.conflict={name:"Страж"};
  assert.equal(pick(),null);
  delete s.conflict;
  c.contactInitiative(s,pick(),{narration:"Мира достаёт карту.",state:{npc:{name:n.name,initiative:"Предлагает путь к пристани"}}});
  assert.equal(s.npcMoment.id,n.id);
  s.stats.turns=4;
  assert.equal(pick(),null);
  s.stats.turns=6;
  assert.equal(pick(),n);
  n.initiativeMode="off";
  assert.equal(pick(),null);
  n.initiativeMode="often";
  c.settings.npcInitiative=false;
  assert.equal(pick(),null);
  c.settings.npcInitiative=true;
  n.goalStatus="failed";
  assert.equal(pick(),null);
});
test("Turning off NPCs preserves the saved contacts and omits their private data",()=>{
  const {c,s,n}=campaign();
  n.secret="Ключ у Миры";
  const original=JSON.stringify(n);
  c.settings.mechNPC=false;
  c.updateContacts(s,{npc:{name:n.name,reveal:true,trustDelta:-15}});
  assert.equal(JSON.stringify(n),original);
  assert.equal(c.contactContext(s,"Следую за Мирой",false),"");
  assert.equal(c.nextContact(s,"Слушаю Миру"),null);
});
