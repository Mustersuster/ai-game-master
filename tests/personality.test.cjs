// Run with node --test tests/personality.test.cjs
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");

function game(){
  const ctx=vm.createContext({
    settings:{},pickRnd:arr=>arr[Math.floor(Math.random()*arr.length)]
  });
  for(const file of ["personality.js","people.js","world.js"]){
    vm.runInContext(readFileSync(join(__dirname,"../v2",file),"utf8"),ctx,{filename:file});
  }
  return ctx;
}
function character(ctx){
  const s={stats:{turns:0},char:{name:"Лея",traits:["truth","justice","greed"]},sheet:{hp:20},messages:[],npcs:[]};
  ctx.preparePersonality(s);
  return s;
}
test("Random characters always get three different, compatible traits",()=>{
  const ctx=game();
  for(let i=0;i<300;i++){
    const traits=ctx.randomTraits();
    assert.equal(traits.length,3);
    assert.equal(ctx.compatibleTraits(traits).length,3);
  }
  assert.equal(ctx.compatibleTraits(["truth","deceit","truth","?"]).length,1);
  assert.equal(ctx.compatibleTraits(["kindness","cruelty","cold"]).length,1);
});
test("Legacy text stays intact and stress is opt-in for existing heroes",()=>{
  const ctx=game(), s=character(ctx);
  s.char={trait:"Любит птиц"};
  ctx.preparePersonality(s);
  assert.equal(s.char.trait,"Любит птиц");
  assert.equal(ctx.stressActive(s),false);
  ctx.applyStress(s,{text:"Бегу"},{kind:"shock"},20);
  assert.equal(s.sheet.stress,0);
});
test("A conflicting choice cannot use the same trait for its roll or count stress twice",()=>{
  const ctx=game(), s=character(ctx);
  const bonuses=[];
  ctx.personalityCheck(s,"cha",(k,n)=>{if(n) bonuses.push(k);},"Обманываю друга");
  assert.ok(!bonuses.includes("Честность"));
  ctx.applyStress(s,{text:"Обманываю друга"},{kind:"against",trait:"truth"},20);
  assert.equal(s.sheet.stress,16);
  ctx.applyStress(s,{text:"Я не обманываю друга"},{kind:"against",trait:"sloth"},20);
  assert.equal(s.sheet.stress,16);
  ctx.applyStress(s,{text:"Говорю правду"},null,20);
  assert.equal(s.sheet.stress,8);
});
test("Each threshold is mandatory once, even if the save is reopened or stress falls",()=>{
  const ctx=game(), s=character(ctx);
  for(const [i,id] of ["journal","walk","sulk"].entries()){
    s.sheet.stress=100*(i+1)-1;
    assert.equal(ctx.stageOf(s.sheet),i);
    assert.equal(ctx.needsHabit(s),false);
    ctx.changeStress(s.sheet,1,"");
    ctx.preparePersonality(s);
    assert.equal(ctx.stageOf(s.sheet),i+1);
    assert.equal(ctx.needsHabit(s),true);
    s.sheet.habits.push(id);
    ctx.changeStress(s.sheet,-9,"");
    ctx.changeStress(s.sheet,9,"");
    assert.equal(ctx.needsHabit(s),false);
  }
  ctx.changeStress(s.sheet,40,"");
  assert.equal(s.sheet.stress,300);
  ctx.settings.mechStress=false;
  ctx.applyStress(s,{text:"Говорю правду"},null,20);
  assert.equal(s.sheet.stress,300);
});
test("The narrator cannot overwrite a manually selected NPC personality",()=>{
  const ctx=game(), s=character(ctx);
  ctx.uid=()=>"npc-1";
  ctx.financeOffer=()=>{};
  ctx.storyBills=()=>{};
  ctx.updateStory(s,{npc:{name:"Зоя"}});
  assert.equal(ctx.compatibleTraits(s.npcs[0].traits).length,3);
  s.npcs[0].traits=["truth","calm","industry"];
  ctx.updateStory(s,{npc:{name:"зоя",attitude:"friend",traits:["sloth"]}});
  assert.equal(s.npcs.length,1);
  assert.equal(s.npcs[0].attitude,"friend");
  assert.equal(ctx.traitNames(s.npcs[0]),"Честность, Спокойствие, Трудолюбие");
});
