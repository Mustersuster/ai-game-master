const recommendedModels={
  openrouter:[
    {id:"z-ai/glm-5.3:free",name:"GLM 5.3"},
    {id:"nvidia/nemotron-3-ultra-550b-a55b:free",name:"Nemotron 3 Ultra"},
    {id:"google/gemma-4-26b-a4b-it:free",name:"Gemma 4 26B"}
  ],
  groq:[
    {id:"openai/gpt-oss-120b",name:"GPT-OSS 120B"},
    {id:"qwen/qwen3.8-27b",name:"Qwen 3.8 27B"}
  ],
  gemini:[{id:"gemini-3.5-flash-lite",name:"Gemini 3.5 Flash Lite"}]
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
    const free=zero(price?.prompt)&&zero(price?.completion)&&zero(price?.request??0)&&zero(price?.internal_reasoning??0);
    const name=typeof item.name==="string"?item.name:id;
    const rates=[price?.prompt,price?.completion].map(Number);
    const known=rates.every(n=>Number.isFinite(n)&&n>=0)&&rates.some(n=>n>0);
    const label=known&&!free?name+" · $"+rates.map(n=>+(n*1e6).toFixed(3)).join(" / $")+" за 1 млн":name;
    models.set(id,{id,name,label,free});
  }
  if(!models.size) throw Error("Empty catalog");
  return [...models.values()].sort((a,b)=>a.name.localeCompare(b.name));
}

function setupModelPicker(){
  const cacheKey="aigm_v2_router_free";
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
    else if(router&&id.endsWith(":free")) label="Тариф не проверен";
    else if(!router&&suggested) label="Есть бесплатная квота";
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
    for(const item of recommendedModels[active]||[]){
      if(router&&catalog&&!free.some(m=>m.id===item.id)) continue;
      const b=document.createElement("button");
      b.type="button";
      b.value=item.id;
      b.title=item.id;
      b.textContent=item.name;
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
        for(const m of items) group.append(new Option(m.label||m.name,m.id));
        select.append(group);
      }
      addGroup("Бесплатные",free);
      if(showPaid.checked&&full) addGroup("Платные и другие тарифы",catalog.filter(m=>!m.free));
      select.disabled=select.options.length<2;
      const saved=updated? "Бесплатных моделей — "+free.length+". Обновлено "+new Date(updated).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"})+".":"";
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
    $("providerQuota").hidden=active!=="groq"&&active!=="gemini";
    input.placeholder=recommendedModels[active]?.[0].id||"ID модели";
    showPaid.checked=false;
    render();
    updateCatalog();
  }

  provider.onchange=()=>{
    // Never carry a key from one API into another provider's request.
    drafts.set(active,{key:$("setKey").value,model:input.value});
    const draft=drafts.get(provider.value);
    $("setKey").value=draft?.key||"";
    $("setKey").type="password";
    $("setShowKey").checked=false;
    input.value=draft?.model||"";
    $("testResult").textContent="";
    open();
  };
  refresh.onclick=updateCatalog;
  select.onchange=()=>choose(select.value);
  input.addEventListener("input",modelStatus);
  showPaid.onchange=render;
  function refreshIfDue(){
    if(document.hidden||!$("screen-settings").classList.contains("active")) return;
    if(!updated||Date.now()-updated>=3600000) updateCatalog();
  }
  document.addEventListener("visibilitychange",refreshIfDue);
  return {open};
}
