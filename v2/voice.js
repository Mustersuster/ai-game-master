// Presets contain only narrative options, never credentials or saved stories.
function activeVoice(){
  return Object.fromEntries(Object.keys(narratorFields).map(key=>[key,$("story-"+key).value]));
}
function setVoice(values){
  for(const [key,[,options]] of Object.entries(narratorFields)){
    if(Object.hasOwn(options,values[key])) $("story-"+key).value=values[key];
  }
  syncClassicStyle();
}
function initVoice(){
  const mode=$("storyMode"),list=$("voiceList"),name=$("voiceName");
  for(const [key,spec] of Object.entries(storyModes)) mode.add(new Option(spec.label,key));
  mode.onchange=()=>{$("modeHint").textContent=storyModes[mode.value].hint+" Для Groq объём дополнительно ограничен.";};
  const presets=Array.isArray(settings.voicePresets)?settings.voicePresets:[];
  function populate(index=""){
    list.replaceChildren(new Option("Мои стили",""));
    presets.forEach((v,i)=>list.add(new Option(v.name,i)));
    list.value=String(index);
    $("deleteVoice").disabled=list.value==="";
  }
  populate();
  list.onchange=()=>{
    $("deleteVoice").disabled=list.value==="";
    if(list.value===""){name.value="";return;}
    const v=presets[list.value];
    setVoice(v.fields);
    name.value=v.name;
    $("voiceHint").textContent="Стиль применён к настройкам ведущего.";
  };
  $("saveVoice").onclick=()=>{
    const title=name.value.trim();
    if(!title){name.focus();$("voiceHint").textContent="Дай стилю название.";return;}
    const i=presets.findIndex(v=>sameName(v.name,title));
    if(i>=0&&!confirm("Заменить стиль «"+title+"»?")) return;
    const idx=i<0?presets.length:i;
    presets[idx]={name:title,fields:activeVoice()};
    settings.voicePresets=presets;persistSettings();
    populate(idx);
    $("voiceHint").textContent="Стиль сохранён на этом устройстве.";
  };
  $("deleteVoice").onclick=()=>{
    if(list.value===""||!confirm("Удалить сохранённый стиль? Текущие настройки останутся.")) return;
    presets.splice(Number(list.value),1);
    settings.voicePresets=presets;persistSettings();populate();
    name.value="";
    $("voiceHint").textContent="Стиль удалён.";
  };
}
function syncVoice(){
  $("storyMode").value=storyMode();
  $("storyMode").onchange();
  $("voiceList").value="";$("voiceName").value="";$("deleteVoice").disabled=true;
  $("voiceHint").textContent="Сохраняет параметры рассказа и диалогов без настроек модели и промпта партии.";
}
function repeatedPhrases(s){
  const level=narratorValue("repetition");
  if(level==="off") return [];
  const weight=new Map();
  let scenes=0;
  for(let i=s.messages.length-1;i>=0&&scenes<6;i--){
    const m=s.messages[i];
    if(m.r!=="g"||!m.t) continue;
    scenes++;
    const phrases=new Set();
    // Never give dialogue, names, secrets or entire previous scenes as examples.
    for(const span of m.t.replace(/«[^»]*»|"[^"]*"|^[—–].*$/gm," ").split(/[,.!?:;\n—]/)){
      const words=span.trim().split(/\s+/);
      for(let j=0;j<words.length;j++){
        if(/^(?:тихо|спокойно|внезапно|медленно|неожиданно|внимательно|вдруг|словно|будто|suddenly|quietly)$/i.test(words[j])) phrases.add(words[j].toLowerCase());
        const phrase=words.slice(j,j+3).join(" ");
        if(phrase.length<11||!/^([\p{Ll}]+ ){2}[\p{Ll}]+$/u.test(phrase)) continue;
        if(!/(?:ешь|ает|ится|ишь|ся |взгляд|кив|пау|тишин|улыб|голос|наконец|словно|будто|again|you |seems|nods|smile)/i.test(phrase)) continue;
        phrases.add(phrase);
      }
    }
    for(const p of phrases) weight.set(p,(weight.get(p)||0)+1);
  }
  return [...weight].filter(([,n])=>n>=(level==="strict"?2:3)).sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,4).map(([p])=>p);
}
function writingAdvice(s){
  const avoid=repeatedPhrases(s);
  return "Веди сцену с последнего момента. У каждого свой словарь и ритм. НПС знает лишь то, чему был свидетелем или что ему рассказали. Покажи реакцию поступком. Можно закончить на реплике без вывода и вопроса."+
    (avoid.length?" В последних сценах повторялись обороты «"+avoid.join("», «")+"». Избегай их в этой сцене.":"");
}
