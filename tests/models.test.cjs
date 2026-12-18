const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");
const context=vm.createContext({TextEncoder});
vm.runInContext(readFileSync(join(__dirname,"../model-picker.js"),"utf8"),context);
vm.runInContext(readFileSync(join(__dirname,"../v2/ratings.js"),"utf8"),context);

test("V2 ranks valid scenes first and reports median successful latency separately from throttling",()=>{
  const samples=[[1,"429","429"],[],[12,11,9],[6,4,1],[3,2,"format"]];
  const stats=samples.map(s=>context.ratingSummary(s)).sort(context.compareRatings);
  assert.deepEqual(stats.map(s=>s.seconds),[4,11,2.5,Infinity,1]);
  assert.match(stats[2].label,/2\/3.*нет сцены/);
  assert.equal(stats[3].label,"Нет замеров");
  assert.match(stats[4].label,/лимит 429/);
});

test("Free suggestions require text chat and known zero pricing, even with a free suffix",()=>{
  const pricing={prompt:0,completion:"0"};
  const catalog=context.routerCatalog([
    {id:"valid:free",pricing},
    {id:"openrouter/free",pricing},
    {id:"audio",pricing,architecture:{output_modalities:["audio"]}},
    {id:"image",pricing,architecture:{input_modalities:["image"]}},
    {id:"scaledown/toolcall:free",pricing},
    {id:"unknown:free"},
    {id:"missing:free",pricing:{prompt:"",completion:"0"}},
    ...["prompt","completion","internal_reasoning","request","input_cache_write","input_cache_read"]
      .map(k=>({id:k+":free",pricing:{...pricing,[k]:"0.000001"}}))
  ]);
  assert.deepEqual(Array.from(catalog.filter(m=>m.free),m=>m.id),["openrouter/free","valid:free"]);
  assert.equal(catalog.length,10);
  assert.throws(()=>context.routerCatalog([]));
});

test("Groq retry keeps the last action within the smaller byte budget in both versions",()=>{
  const action="Поспал четыре часа.";
  const messages=context.groqMessages("Мир ".repeat(2000),[
    {role:"assistant",content:"Ж".repeat(40000)},
    {role:"user",content:action}
  ],true);
  assert.equal(messages.at(-1).content,action);
  assert.equal(messages[0].role,"system");
  assert.ok(messages.reduce((n,m)=>n+Buffer.byteLength(m.content),0)<=6100);
});
