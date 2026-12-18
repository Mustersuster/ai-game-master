function groqMessages(system,history,strict=false){
  // Estimate normal text conservatively. After a 413 use UTF-8 bytes as an
  // upper bound for byte-level tokens, reserving room for chat formatting.
  const encoder=new TextEncoder();
  const cost=text=>strict?encoder.encode(text).length:text.replace(/[^\u0000-\u052f]/g,"xxx").length;
  function fit(text,budget){
    if(cost(text)<=budget) return text;
    let used=0, end=0;
    for(const char of text){
      used+=cost(char);
      if(used>budget-3) break;
      end+=char.length;
    }
    return text.slice(0,end)+"…";
  }
  const latest=history.at(-1);
  const limit=strict?6100:9000;
  const action=fit(latest.content,limit-(strict?1600:3700));
  const prompt=fit(system,Math.min(strict?3400:5400,limit-cost(action)));
  let left=limit-cost(action)-cost(prompt);
  const messages=[{role:"user",content:action}];
  for(let i=history.length-2;i>=0&&left>100;i--){
    const msg=history[i];
    const content=fit(msg.content,left-12);
    messages.unshift({role:msg.role,content});
    left-=cost(content)+12;
  }
  return [{role:"system",content:prompt},...messages];
}

// Shared by both versions. Only OpenRouter's public catalog is fetched.
const recommendedModels={
  openrouter:[
    {id:"openrouter/free",name:"Автовыбор · бесплатно"},
    {id:"z-ai/glm-5.3:free",name:"GLM 5.3"},
    {id:"google/gemma-4-31b-it:free",name:"Gemma 4 31B"},
    {id:"google/gemma-4-26b-a4b-it:free",name:"Gemma 4 26B"},
    {id:"nvidia/nemotron-3-ultra-550b-a55b:free",name:"Nemotron 3 Ultra"},
    {id:"nvidia/nemotron-3.5-lightning:free",name:"Nemotron 3.5 Lightning"},
    {id:"nvidia/nemotron-3.5-super-vl:free",name:"Nemotron 3.5 Super VL"},
    {id:"nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",name:"Nemotron 3 Nano Omni"},
    {id:"recursive/flint-v1.1:free",name:"Flint 1.1"},
    {id:"liquid/lfm-3-1.7b:free",name:"LFM 3 1.7B"}
  ],
  groq:[
    {id:"openai/gpt-oss-120b",name:"GPT-OSS 120B"},
    {id:"openai/gpt-oss-20b",name:"GPT-OSS 20B"},
    {id:"qwen/qwen3.8-27b",name:"Qwen 3.8 27B"}
  ],
  gemini:[
    {id:"gemini-3.5-flash-lite",name:"Gemini 3.5 Flash-Lite"},
    {id:"gemini-3.1-flash-lite",name:"Gemini 3.1 Flash-Lite"},
    {id:"gemma-4-31b-it",name:"Gemma 4 31B"},
    {id:"gemma-4-26b-a4b-it",name:"Gemma 4 26B"}
  ],
  cohere:[
    {id:"command-a-plus-05-2026",name:"Command A+"},
    {id:"command-a-03-2025",name:"Command A"},
    {id:"command-a-reasoning-08-2025",name:"Command A Reasoning"},
    {id:"command-r-plus-08-2024",name:"Command R+"},
    {id:"command-r-08-2024",name:"Command R"},
    {id:"command-r7b-12-2024",name:"Command R7B"}
  ]
};

function routerCatalog(data){
  if(!Array.isArray(data)) throw Error("Missing models");
  const zero=value=>value===0||(typeof value==="string"&&value.trim()!==""&&Number(value)===0);
  const models=new Map();
  for(const item of data){
    const id=item?.id;
    if(typeof id!=="string"||!id.trim()||id.startsWith("scaledown/toolcall")) continue;
    const arch=item.architecture;
    if(arch?.input_modalities&&!arch.input_modalities.includes("text")) continue;
    if(arch?.output_modalities&&!arch.output_modalities.includes("text")) continue;
    const price=item.pricing;
    const free=zero(price?.prompt)&&zero(price?.completion)&&zero(price?.request??0)&&zero(price?.internal_reasoning??0)&&
      zero(price?.input_cache_read??0)&&zero(price?.input_cache_write??0);
    const name=typeof item.name==="string"?item.name:id;
    const rates=[price?.prompt,price?.completion].map(Number);
    const known=rates.every(n=>Number.isFinite(n)&&n>=0)&&rates.some(n=>n>0);
    const label=known&&!free?name+" · $"+rates.map(n=>+(n*1e6).toFixed(3)).join(" / $")+" за 1 млн":name;
    models.set(id,{id,name,label,free});
  }
  if(!models.size) throw Error("Empty catalog");
  return [...models.values()].sort((a,b)=>a.name.localeCompare(b.name));
}

function setupModelPicker(ratings){
  const cacheKey="aigm_v2_router_free"; // Only public metadata is shared.
  const provider=$("setProvider"), input=$("setModel"), select=$("catalogSelect");
  const refresh=$("btnLoadCatalog"), showPaid=$("showPaid"), hint=$("catalogHint");
  const drafts=new Map();
  let active, catalog, updated, timer, loading=false, failed=false, full=false;
  try{
    const saved=JSON.parse(localStorage.getItem(cacheKey));
    if(Array.isArray(saved?.models)&&Number.isFinite(saved.updated)){
      catalog=saved.models.filter(m=>typeof m?.id==="string"&&typeof m.name==="string"&&m.free===true);
      updated=saved.updated;
    }
  }catch{ /* The public directory also works without local storage. */ }

  function modelStatus(){
    const id=input.value.trim();
    const badge=$("modelBadge");
    const router=active==="openrouter";
    const info=router?catalog?.find(m=>m.id===id):null;
    const suggested=recommendedModels[active]?.some(m=>m.id===id);
    let label="";
    if(info?.free) label=failed||!full?"Бесплатно по сохранённым данным":"Бесплатно";
    else if(info) label="Платная / особый тариф";
    else if(router&&id&&full) label="Вне каталога";
    else if(router&&(id.endsWith(":free")||id==="openrouter/free")) label="Тариф не проверен";
    else if(!router&&suggested) label=active==="cohere"?"С пробным ключом":"Есть бесплатная квота";
    badge.className=label?"badge "+(info?.free||(!router&&suggested)?"free":"paid"):"";
    badge.textContent=label;
    for(const b of $("recommendedModels").children){
      b.setAttribute("aria-pressed",String(b.value===id));
    }
    if(router){
      select.value=id;
      if(select.selectedIndex<0) select.selectedIndex=0;
    }
  }

  function choose(id){
    if(!id) return;
    input.value=id;
    modelStatus();
  }

  function render(){
    const router=active==="openrouter";
    const free=router?catalog?.filter(m=>m.free)??[]:[];
    const recommended=$("recommendedModels");
    recommended.replaceChildren();
    const ids=new Set();
    const picks=recommendedModels[active]||[];
    if(ratings) ratings.prepare(active,free,full&&!failed&&!loading,picks,render);
    // Surface new releases even before the static shortcuts are updated.
    const extras=free.filter(m=>!m.id.startsWith("~")&&!picks.some(p=>p.id===m.id));
    const shortcuts=[...picks,...extras.slice(0,4)];
    if(ratings) ratings.sort(shortcuts);
    for(const item of shortcuts){
      if(router&&catalog&&!free.some(m=>m.id===item.id)) continue;
      const b=document.createElement("button");
      b.type="button";
      b.value=item.id;
      b.title=item.id;
      b.textContent=item.name.replace(/\s*\(free\)$/i,"");
      if(ratings) ratings.annotate(b,item.id);
      b.onclick=()=>choose(item.id);
      recommended.append(b);
      ids.add(item.id);
    }
    recommended.hidden=!recommended.childElementCount;
    for(const item of free) ids.add(item.id);
    for(const id of PROVIDERS[active]?.suggestions||[]) ids.add(id);
    $("modelSuggestions").replaceChildren(...Array.from(ids,id=>new Option(id,id)));
    if(router){
      refresh.disabled=loading;
      showPaid.disabled=!full;
      $("catalogLabel").textContent=showPaid.checked?"Каталог OpenRouter":"Бесплатные модели OpenRouter";
      select.replaceChildren(new Option("Выбрать модель…",""));
      function addGroup(title,items){
        if(!items.length) return;
        const group=document.createElement("optgroup");
        group.label=title+" ("+items.length+")";
        for(const m of items) group.append(new Option((m.label||m.name)+(ratings&&m.free?" · "+ratings.label(m.id):""),m.id));
        select.append(group);
      }
      addGroup("Бесплатные",free);
      if(showPaid.checked&&full) addGroup("Платные и другие тарифы",catalog.filter(m=>!m.free));
      select.disabled=select.options.length<2;
      const saved=updated? "Бесплатных вариантов в каталоге — "+free.length+". Обновлено "+new Date(updated).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"})+".":"";
      if(loading) hint.textContent="Обновляем список… "+saved;
      else if(failed) hint.textContent="Каталог недоступен. "+(saved||"Можно выбрать подсказку или ввести ID вручную.");
      else hint.textContent=saved+" Автообновление при открытии настроек и раз в час.";
    }
    modelStatus();
  }

  async function updateCatalog(){
    if(loading||active!=="openrouter") return;
    loading=true;
    render();
    try{
      const response=await fetch(PROVIDERS.openrouter.base+"/models",{
        credentials:"omit",cache:"no-store",signal:withTimeout(12000)
      });
      if(!response.ok) throw Error("HTTP "+response.status);
      catalog=routerCatalog((await response.json()).data);
      updated=Date.now();
      full=true;
      failed=false;
      try{
        localStorage.setItem(cacheKey,JSON.stringify({updated,models:catalog.filter(m=>m.free)}));
      }catch{ /* Keep the current results in memory. */ }
    }catch{
      failed=true;
    }finally{
      loading=false;
      clearTimeout(timer);
      timer=setTimeout(refreshIfDue,3600000);
      if(active==="openrouter") render();
    }
  }

  function open(){
    active=provider.value;
    $("customUrlRow").classList.toggle("hidden",active!=="custom");
    $("catalogRow").hidden=active!=="openrouter";
    const notes={
      openrouter:"Автовыбор может менять модель на каждом ходу. Для постоянного стиля выбери конкретную модель. У бесплатных запросов есть лимиты.",
      cohere:"Бесплатно с пробным ключом Trial для тестирования. До 1 000 запросов в месяц на ключ. Рабочий ключ Production может быть платным.",
      groq:"У Groq есть бесплатный тариф с лимитами на запросы и токены. На платном тарифе запросы могут стоить денег.",
      gemini:"Бесплатная квота зависит от модели, региона и проекта. Если подключена оплата, проверь тариф проекта."
    };
    $("providerQuota").hidden=!notes[active];
    $("providerQuota").textContent=notes[active]||"";
    input.placeholder=recommendedModels[active]?.[0].id||"ID модели";
    showPaid.checked=false;
    render();
    updateCatalog();
  }

  const key=$("setKey"), url=$("setCustomUrl"), others=$("otherKeys");
  const endpoint=()=>url.value.trim().replace(/\/+$/,"");
  let customAddress;
  function capture(){
    drafts.set(active,{key:key.value.trim(),model:input.value.trim()});
    for(const field of others.querySelectorAll("input")){
      drafts.get(field.dataset.provider).key=field.value.trim();
    }
  }
  function drawKeys(){
    key.type="password";
    $("setShowKey").checked=false;
    $("activeKeyLabel").textContent="API-ключ · "+PROVIDERS[active].name;
    others.replaceChildren();
    for(const [id,profile] of drafts){
      if(id===active) continue;
      const row=document.createElement("div");
      const label=document.createElement("label");
      const field=document.createElement("input");
      field.type="password";
      field.autocomplete="off";
      field.spellcheck=false;
      field.autocapitalize="none";
      field.id="providerKey-"+id;
      field.dataset.provider=id;
      field.value=profile.key;
      field.disabled=id==="custom"&&!endpoint();
      field.placeholder=field.disabled?"Сначала укажи URL":"API-ключ";
      label.htmlFor=field.id;
      label.textContent=PROVIDERS[id].name;
      const pick=document.createElement("button");
      pick.type="button";
      pick.className="iconbtn";
      pick.textContent="Выбрать";
      pick.setAttribute("aria-label","Выбрать "+PROVIDERS[id].name);
      pick.onclick=()=>{
        provider.value=id;
        provider.onchange();
        provider.scrollIntoView({block:"center"});
      };
      row.append(label,field,pick);
      others.append(row);
    }
  }
  function loadProfiles(){
    drafts.clear();
    for(const id of Object.keys(PROVIDERS)){
      const profile=settings.providerProfiles?.[id];
      drafts.set(id,{key:profile?.key||"",model:profile?.model||""});
    }
    // The selected provider keeps the original fields, including on old installs.
    customAddress=endpoint();
    open();
    drawKeys();
  }
  function saveProfiles(){
    capture();
    settings.providerProfiles=Object.fromEntries([...drafts].filter(([id,p])=>id!==active&&(p.key||p.model)));
  }
  provider.onchange=()=>{
    capture();
    const draft=drafts.get(provider.value);
    key.value=draft?.key||"";
    input.value=draft?.model||"";
    $("testResult").textContent="";
    open();
    drawKeys();
  };
  url.addEventListener("input",()=>{
    if(active!=="custom"||endpoint()===customAddress) return;
    customAddress=endpoint();
    key.value="";
    $("testResult").textContent="";
  });
  refresh.onclick=updateCatalog;
  select.onchange=()=>choose(select.value);
  input.addEventListener("input",modelStatus);
  showPaid.onchange=render;
  function refreshIfDue(){
    if(document.hidden||!$("screen-settings").classList.contains("active")) return;
    const remaining=3600000-(Date.now()-(updated||0));
    if(remaining<=0) updateCatalog();
    else{
      clearTimeout(timer);
      timer=setTimeout(refreshIfDue,remaining);
    }
  }
  document.addEventListener("visibilitychange",refreshIfDue);
  return {open:loadProfiles,saveProfiles};
}
