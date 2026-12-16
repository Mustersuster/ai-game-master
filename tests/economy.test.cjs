const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");

function game(){
  const c=vm.createContext({settings:{mechBills:true},uid:()=>"company"});
  for(const file of ["currency","calendar","bills","finance"]){
    vm.runInContext(readFileSync(join(__dirname,"../v2",file+".js"),"utf8"),c);
  }
  const a=c.makeAccount("company","Бюро",0,0);
  const s={minutes:0,calendar:{base:c.midnight(2024,0,31),day:1,offset:480},
    accounts:[a],bills:[],stats:{goldEarned:0},sheet:{hp:12,gold:0,job:{...c.incomeSource("Работа",10),enabled:true}}};
  return {s,c,a};
}
test("Legacy income remains gradual while hourly payments wait for a full hour",()=>{
  const {s,c,a}=game();
  a.sales.rate=12;
  c.setCadence(s,s.sheet.job,"hour");
  c.accrue(s,30);
  assert.equal(a.balance,6);
  assert.equal(s.sheet.gold,0);
  c.accrue(s,30);
  assert.equal(s.sheet.gold,10);
});
test("January 31 to February 29 to March 31, without drifting or paying twice",()=>{
  const {s,c,a}=game();
  const p=c.incomeSource("Мира",0);
  a.sources.push(p);
  p.salary=c.incomeSource("Оклад",500);
  c.setCadence(s,p.salary,"month");
  c.setCadence(s,s.sheet.job,"week");
  c.accrue(s,29*1440-1);
  assert.equal(a.balance,0);
  assert.equal(c.hourly(a,s),-500);
  c.accrue(s,1);
  assert.equal(a.balance,-500);
  c.accrue(s,31*1440-1);
  assert.equal(a.balance,-500);
  c.accrue(s,1);
  assert.equal(a.wages,1000);
  assert.equal(s.sheet.gold,80);
  assert.equal(a.days.reduce((n,d)=>n+d.costs,0),1000);
});
test("Bulk payroll scales by headcount, paused contracts keep remaining time",()=>{
  const {s,c,a}=game();
  a.staff={...c.incomeSource("Штат",0),perPerson:15,salary:{...c.incomeSource("Оплата",0),perPerson:10}};
  c.resizeStaff(a,197);
  for(let i=0;i<3;i++) a.sources.push({...c.incomeSource("Участник"+i,15),salary:c.incomeSource("Оплата",10)});
  assert.equal(c.headcount(a),200);
  for(const p of c.staffFlows(a)){
    c.setCadence(s,p,"day");
    c.setCadence(s,p.salary,"day");
  }
  c.accrue(s,1440);
  assert.equal(a.balance,1000);
  assert.equal(a.wages,2000);
  const worker=a.sources[0];
  worker.paused=true;
  c.accrue(s,1440);
  assert.equal(a.balance,1995);
  worker.paused=false;
  a.earning=false;
  c.accrue(s,1440);
  assert.equal(a.balance,-5);
  assert.equal(worker.salary.total,20);
  assert.equal(a.sources.length,3);
});
