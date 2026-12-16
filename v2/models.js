// Bound dynamic fields independently so a large save cannot crowd out the turn rules.
function groqSystem(s,recall=""){
  const c=s.char, sh=s.sheet;
  const clip=(value,size)=>String(value||"").slice(0,size);
  const recent=rows=>clip(JSON.stringify(rows.slice(-5)),450);
  const rules=[
    "Ты ведущий текстовой RPG. Язык "+(c.lang==="en"?"английский":"русский")+". Опиши последствия хода, соблюдай итог d20, не решай за игрока.",
    'Ответ строго JSON {"narration":"текст сцены","choices":[],"mood":"calm","state":{}}.',
    "В state только изменения: hp и gold — новые значения, addItem/removeItem — название, place, conflict:{name,goal,hp,danger}, после боя, мира или ухода conflict:null, threat:{name,consequence}, statsDelta. Не дублируй события интерфейса.",
    "Герой "+c.name+", "+c.role+". "+clip(c.trait,90)+" "+traitNames(c)+". Мир "+clip(c.customWorld||GENRE_TEXT[c.genre],320)+". Тон "+c.tone+", сложность "+c.difficulty+".",
    narratorRules(),
    "Место "+clip(s.location,100)+". "+storyDate(s)+(settings.mechTime?"":" Время заморожено.")+" HP "+sh.hp+"/"+sh.maxHp+", деньги "+coins(sh.gold)+", сытость "+sh.satiety+", вода "+sh.thirst+", опьянение "+sh.drunk+".",
    "Вещи "+clip(sh.inventory.join(", "),240)+". Надето "+clip(JSON.stringify(worn(s)),180)+". Навыки "+JSON.stringify(sh.stats),
    "Конфликт и угроза "+clip(JSON.stringify([s.conflict,s.threat]),330),
    recall,
    clip(c.opening,160),clip(c.worldNote,200),clip(settings.worldExtra,200),clip(settings.customPrompt,350)
  ];
  if(s.partner) rules.push("Напарник "+s.partner.char.name+" · "+s.partner.char.role);
  if(settings.mechNPC) rules.push("state.npc:{name,role,attitude,note,event,promise}.");
  if(settings.mechQuests) rules.push("state.addQuest:{title,goal,reward} или updateQuest:{title,status}. Задания "+recent(s.quests.filter(q=>q.status==="active")));
  if(settings.miniGames) rules.push("Только для нового препятствия minigame:{type:clicks|reaction|sequence,task}. В магазине shop:{type,merchant}.");
  if(stressActive(s)) rules.push("Стресс "+sh.stress+"/300. state.stress:{kind:against|aligned|shock|relief,trait:ID,reason}. Черты "+s.char.traits.join(", ")+". Хобби "+c.hobby+". Привычки "+sh.habits.map(id=>pastimes[id].name).join(", "));
  rules.push("Только за еду и питьё героя state.intake:{food:meal|snack,drink:true,foodItem,drinkItem}. Item — название из рюкзака или external для угощения. При срыве укажи false. Расход и лечение учтёт игра.");
  rules.push("Работа "+sh.job.name+". Доходы и платежи учтёт игра. Организации "+recent(s.accounts.map(a=>[a.name,a.leader,coins(a.balance),a.description]))+". Новая организация state.account:{name,type,leader,revenue,expenses,members}.");
  if(settings.mechBills&&settings.aiBills!=="off") rules.push("Регулярные расходы state.expense:{name,payer,period,amount}.");
  if(s.summary) rules.push("Ранее "+clip(s.summary,500));
  if(settings.summarize&&s.messages.length>12){
    const earlier=s.messages.slice(Math.max(s.contextStart,s.messages.length-40),-12);
    const decisions=earlier.filter(m=>m.r==="u").slice(-6).map(m=>clip(m.t,90));
    if(decisions.length) rules.push("Прежние действия игрока: "+decisions.join(" / "));
  }
  return rules.filter(Boolean).join("\n");
}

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
