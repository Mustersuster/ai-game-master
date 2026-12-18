const test=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");
const c=vm.createContext({crypto:require("node:crypto").webcrypto,TextEncoder});
vm.runInContext(readFileSync(join(__dirname,"../v2/cloud.js"),"utf8"),c);
const legacy={id:"abc",char:{name:"Нина"},messages:[{t:"Я дома",r:"u"}],updatedAt:1};
test("Cloud copies retain gameplay and strip credentials recursively",async()=>{
  const s={...legacy,apiKey:"private",providerProfiles:{a:{key:"private"}},
    undo:{state:{api_key:"private",gold:11}},pending:{text:"Иду домой",check:{key:"int",roll:18}}};
  const text=c.cloudJSON(s);
  assert.doesNotMatch(text,/private/);
  assert.equal(JSON.parse(text).undo.state.gold,11);
  assert.deepEqual(JSON.parse(text).pending,s.pending);
  assert.equal(await c.cloudHash(text),await c.cloudHash(c.cloudJSON({...s,apiKey:"new"})));
  assert.notEqual(await c.cloudHash(text),await c.cloudHash(c.cloudJSON({...s,updatedAt:2})));
  assert.throws(()=>c.cloudJSON({id:"broken"}));
});
test("Classic saves are included once and later classic progress is still offered",()=>{
  const current={copy:{...legacy,id:"copy",copiedFrom:"abc",originalDate:1}};
  assert.equal(c.cloudCandidates({}, {legacy})[0].version,"v1");
  assert.equal(c.cloudCandidates(current,{legacy}).length,1);
  assert.equal(c.cloudCandidates(current,{legacy:{...legacy,updatedAt:2}}).length,2);
  assert.equal(legacy.updatedAt,1);
});
