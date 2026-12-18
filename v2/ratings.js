// Public smoke samples contain only elapsed seconds or an outcome code.
const routerSamples={
  "liquid/lfm-3-1.7b:free": [
    "format",
    "format",
    "format"
  ],
  "nvidia/nemotron-3.5-super-vl:free": [
    11.22,
    "format",
    8.98
  ],
  "~z-ai/glm-latest:free": [
    "429",
    "429",
    "429"
  ],
  "z-ai/glm-5.3:free": [
    "429",
    "429",
    13.17
  ],
  "~recursive/flint-latest:free": [
    29.89,
    "format",
    "format"
  ],
  "nvidia/nemotron-3.5-lightning:free": [
    "format",
    "format",
    "format"
  ],
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free": [
    4.75,
    5.09,
    3.64
  ],
  "google/gemma-4-26b-a4b-it:free": [
    "429",
    "429",
    "429"
  ],
  "google/gemma-4-31b-it:free": [
    "429",
    "429",
    "429"
  ],
  "recursive/flint-v1.1:free": [
    34.78,
    "format",
    "format"
  ],
  "nvidia/nemotron-3-ultra-550b-a55b:free": [
    11.7,
    19.41,
    28.16
  ],
  "openrouter/free": [
    15.03,
    4.22,
    "format"
  ]
};
function ratingSummary(samples=[]){
  const times=samples.filter(n=>typeof n==="number").sort((a,b)=>a-b);
  const n=times.length, total=samples.length;
  const seconds=n?(times[Math.floor(n/2)]+times[Math.floor((n-1)/2)])/2:Infinity;
  const reason=samples.includes("429")?"лимит 429":samples.includes("timeout")?"тайм-аут":samples.includes("format")?"нет сцены":samples.includes("network")?"сеть":"ошибка";
  const label=total?n+"/"+total+(n?" · "+seconds.toFixed(1).replace(".",",")+" с":"")+(n<total?" · "+reason:""):"Нет замеров";
  return {label,seconds,rate:total?n/total:0.5,known:!!total};
}
function compareRatings(a,b){
  return b.rate-a.rate||a.seconds-b.seconds||Number(b.known)-Number(a.known);
}
function createModelRatings(){
  const cache="aigm_v2_model_tests", button=$("testModels"),status=$("ratingProgress");
  let local={},provider,models=[],refresh,controller;
  try{local=JSON.parse(localStorage.getItem(cache))||{};}catch{}
  function stats(id){
    const row=local[provider+"/"+id];
    const own=Array.isArray(row?.samples)&&Date.now()-row.at<7*86400000;
    const r=ratingSummary(own?row.samples:provider==="openrouter"?routerSamples[id]:[]);
    if(own) r.label="Мои · "+r.label;
    return r;
  }
  const sort=items=>items.sort((a,b)=>compareRatings(stats(a.id),stats(b.id)));
  function record(site,id,value){
    const key=site+"/"+id, row=local[key];
    const samples=Array.isArray(row?.samples)&&Date.now()-row.at<7*86400000?row.samples.slice(-9):[];
    local[key]={at:Date.now(),samples:[...samples,value]};
    try{localStorage.setItem(cache,JSON.stringify(local));}catch{}
  }
  function stop(){controller?.abort();}
  $("btnSettingsBack").addEventListener("click",stop);
  $("setKey").addEventListener("input",stop);
  function prepare(site,free,fresh,picks,render){
    if(provider!==site){stop();status.textContent="";}
    provider=site;
    refresh=render;
    const router=site==="openrouter";
    models=router?(fresh?free.map(m=>m.id):[]):picks.map(m=>m.id);
    $("modelCheck").hidden=!picks.length;
    $("ratingHelp").textContent="Успешные сцены / попытки и медиана времени полного ответа. Выше идут более надёжные, при равенстве — быстрые. "+
      (router?"Общий тест 18.12.2026. Варианты latest и автовыбор могут менять модель. ":"")+
      "«Мои» — до 10 последних проверок на устройстве. Через неделю без проверок они сбрасываются. Тест расходует квоту. Успех — JSON с русской сценой при лимите 900 токенов.";
    sort(free);
    if(!controller){
      button.disabled=!models.length;
      button.textContent=models.length?"Проверить модели · "+models.length:"Нужен свежий каталог";
    }
  }
  button.onclick=async()=>{
    if(controller){stop();return;}
    const site=provider,key=$("setKey").value.trim(),list=models.slice();
    if(!key){status.textContent="Введи ключ выбранного сервиса.";return;}
    if(!list.length||!confirm("Запустить "+list.length+" коротких запросов через "+PROVIDERS[site].name+"? Игра отправит только тестовую сцену. Расходуется квота."+(site==="openrouter"?"":" Если подключена оплата, возможны списания. Проверь тариф."))) return;
    controller=new AbortController();
    button.textContent="Остановить";
    let count=0,ok=0,warning="";
    try{
      for(const model of list){
        if(controller.signal.aborted) break;
        status.textContent=(count+1)+" из "+list.length+" · "+model;
        const request=new AbortController(),abort=()=>request.abort();
        controller.signal.addEventListener("abort",abort);
        const timer=setTimeout(abort,45000);
        const config={provider:site,apiKey:key,model,quickReason:$("quickReason").checked,probe:true};
        const system='Веди RPG на русском языке. Только JSON {"narration":"два предложения","choices":["действие","действие"],"elapsedMinutes":1,"state":{}}. Не решай за героя. Мира обещала вернуть ключ.';
        const history=[{role:"user",content:"Спрашиваю Миру, что она обещала вернуть."}];
        const start=performance.now();
        let result;
        try{
          const {text}=site==="gemini"?await callGemini(system,history,null,request.signal,config):
            await callOpenAICompat(PROVIDERS[site],system,history,null,{signal:request.signal},null,config);
          let scene;
          try{scene=JSON.parse(text.slice(text.indexOf("{"),text.lastIndexOf("}")+1));}catch{}
          if(typeof scene?.narration==="string"&&/[а-яё]/i.test(scene.narration)){
            result=(performance.now()-start)/1000;
            ok++;
          }else result="format";
        }catch(e){
          if(controller.signal.aborted) break;
          if([401,402,403].includes(e.status)){warning=" Проверь доступ и тариф ("+e.status+").";break;}
          result=request.signal.aborted?"timeout":e.status===0?"network":String(e.status||"format");
        }finally{
          clearTimeout(timer);
          controller.signal.removeEventListener("abort",abort);
        }
        record(site,model,result);
        count++;
        refresh();
        if(result==="429"&&site!=="openrouter"){warning=" Достигнут лимит сервиса.";break;}
        if(count<list.length&&!controller.signal.aborted) await new Promise(r=>setTimeout(r,3200));
      }
    }finally{
      if(provider===site) status.textContent=(controller.signal.aborted?"Остановлено. ":"")+"Проверено "+count+" из "+list.length+". Успешно "+ok+"."+warning;
      controller=null;
      refresh();
    }
  };
  function annotate(button,id){
    const info=stats(id),note=document.createElement("small");
    note.textContent=info.label;
    if(info.known) note.className=info.rate===1?"good":info.rate<0.5?"warn":"";
    button.append(note);
  }
  return {prepare,sort,annotate,label:id=>stats(id).label};
}
