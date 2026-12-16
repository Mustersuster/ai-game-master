// Each preference has one source for its UI label, default and narrator instruction.
const narratorFields={
  length:["Длина сцен",{
    adaptive:["Адаптивная","Подстрой объём под ход: на приветствие одна реплика, на важную встречу до пяти абзацев."],
    short:["Короткие","До трёх предложений на сцену."],
    medium:["Средние","Два-три коротких абзаца."],
    long:["Длинные","Четыре-шесть содержательных абзацев с развитием сцены."]
  }],
  style:["Стиль",{
    book:["Книжный","Пиши как в романе. Дай одну выразительную деталь через восприятие героя."],
    classic:["Классический V1","Пиши живо и просто во втором лице («ты»), в настоящем времени. Разверни выбранное игроком действие в 2–3 связных абзаца (обычно 700–1100 знаков). Покажи естественные ощущения героя, бытовые детали, жесты и реакции окружающих. Вплетай прямую речь в «ёлочках» в абзацы. Сохраняй манеру речи каждого персонажа и учитывай, кто что мог видеть или слышать. Допускай спокойные концовки без обязательного вопроса и внезапного события. Не выбирай за героя новые поступки. Начинай сразу со сцены, без даты, дня недели и времени в начале, даже если в старых сообщениях они есть. Календарь учитывай про себя."],
    real:["Реалистичный","Точные бытовые детали, правдоподобные реакции, сдержанная проза."],
    film:["Кинематографичный","Показывай сцену через движение, звук и смену фокуса, без ремарок о камере."],
    casual:["Повседневный","Пиши просто, тепло, разговорно, без пафоса."]
  }],
  person:["Повествование",{
    second:["Второе лицо · ты","Второе лицо (ты)."],
    first:["Первое лицо · я","Первое лицо (я), только восприятие и уже выбранные действия героя."],
    third:["Третье лицо · он / она","Третье лицо (он или она), с точки зрения героя."]
  }],
  dialogue:["Диалоги",{
    normal:["По ситуации","Чередуй реплики и действия."],
    less:["Меньше","Диалоги краткие, больше наблюдений."],
    more:["Больше","При встречах веди сцену живыми репликами и паузами."]
  }],
  realism:["Реализм",{
    normal:["Обычный","Соблюдай причинность и правила мира."],
    arcade:["Аркадный","Допускай эффектные удачи и лёгкие условности жанра."],
    strict:["Строгий","Строго учитывай физические ограничения, доступные ресурсы, дорогу и последствия."]
  }],
  autonomy:["Самостоятельность мира",{
    medium:["Средняя","НПС иногда действуют сами по своим мотивам."],
    low:["Низкая","В центре инициатива героя. Мир реагирует на его решения."],
    high:["Высокая","Продвигай цели НПС за кадром с течением времени. Показывай наблюдаемые последствия."]
  }],
  events:["Случайные события",{
    normal:["По ситуации","Случайности уместны по ситуации."],
    rare:["Редко","Дай спокойно заниматься делами. Редко вводи случайности."],
    often:["Часто","Чаще вводи правдоподобные случайные встречи и возможности."]
  }],
  pace:["Темп сюжета",{
    normal:["Обычный","Развивай один эпизод за ход."],
    slow:["Медленный","Остановись на нюансах текущего момента, без скачков времени."],
    fast:["Быстрый","Сокращай рутину, переходи к ближайшему значимому решению."]
  }],
  choices:["Подсказки действий",{
    auto:["По ситуации · 2–4","2–4"],none:["Выключены","0"],two:["2 варианта","2"],three:["3 варианта","3"],four:["4 варианта","4"]
  }],
  format:["Оформление",{
    plain:["Обычное",""],book:["Книжное","Разделяй абзацы пустой строкой."],speech:["Выделять диалоги","Каждую реплику начинай с новой строки с тире."]
  }]
};

function narratorValue(key){
  const options=narratorFields[key][1];
  const value=settings.narrator?.[key];
  return Object.hasOwn(options,value)?value:Object.keys(options)[0];
}
function initNarrator(){
  for(const [key,[label,options]] of Object.entries(narratorFields)){
    const field=document.createElement("label");
    field.textContent=label;
    const select=document.createElement("select");
    select.id="story-"+key;
    for(const [value,[name]] of Object.entries(options)) select.add(new Option(name,value));
    field.append(select);
    $("narratorOptions").append(field);
  }
  $("story-style").onchange=syncClassicStyle;
  $("btnMemory").onclick=openStoryMemory;
}
const classicFields=["length","person","dialogue","format"];
function syncClassicStyle(){
  const active=$("story-style").value==="classic";
  $("classicHint").hidden=!active;
  for(const key of classicFields) $("story-"+key).disabled=active;
}
function syncNarrator(){
  for(const key of Object.keys(narratorFields)) $("story-"+key).value=narratorValue(key);
  syncClassicStyle();
}
function readNarrator(){
  settings.narrator={};
  for(const key of Object.keys(narratorFields)) settings.narrator[key]=$("story-"+key).value;
}
function choiceLimit(){
  return {auto:4,none:0,two:2,three:3,four:4}[narratorValue("choices")];
}
function languageRules(lang){
  const target=lang==="en"?"английском":"русском";
  return "Все видимые тексты (рассказ, диалоги, варианты действий, заметки и задания) пиши на "+target+" языке. Перед ответом переведи случайные слова и фразы из любых других языков, сохраняя смысл и грамматику. Сохраняй имена, бренды и намеренные цитаты. Не выводи команды, теги, ключи JSON, внутренние рассуждения и отчёты о параметрах в тексте сцены. Служебные поля JSON оставь по схеме.";
}

// Strip explicit model control syntax, never filter prose by alphabet.
function cleanStoryText(text){
  return text
    .replace(/<(think|analysis|tool_call|function_call)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,"")
    .replace(/<\|[a-z_]+(?:\s+[^|<>]*)?\|>/gi,"")
    .replace(/\[(?:state(?:\.\w+)?|system|tool_call|addItem|removeItem|statsDelta|elapsedMinutes|updateQuest|addQuest|инвентарь|система|команда)\s*[:=][^\]\n]*\]/gi,"")
    .replace(/^[ \t]*(?:state\.\w+|addItem|removeItem|elapsedMinutes|statsDelta|updateQuest|addQuest|tool_call|function_call|system|система|команда)\s*[:=][^\n]*$/gim,"")
    .replace(/(?:\bstate\.)?\b(?:addItem|removeItem|addQuest|updateQuest|rollDice|updateStats)\([^()\n]*\)/gi,"")
    .replace(/[ \t]+([,.!?;])/g,"$1").replace(/[ \t]+$/gm,"").replace(/\n{3,}/g,"\n\n").trim();
}
function cleanScene(scene){
  scene.narration=sceneText(cleanStoryText(scene.narration));
  if(!scene.narration) throw Error("Ведущий вернул только служебный текст. Повтори запрос.");
  scene.choices=scene.choices.map(cleanStoryText).filter(Boolean);
}

function narratorRules(){
  const classic=narratorValue("style")==="classic";
  const instructions=[];
  for(const [key,[,options]] of Object.entries(narratorFields)){
    if(classic&&classicFields.includes(key)) continue;
    if(key==="autonomy"&&(settings.npcInitiative===false||settings.mechNPC===false)) continue;
    if(key!=="choices") instructions.push(options[narratorValue(key)][1]);
  }
  const count=narratorFields.choices[1][narratorValue("choices")][1];
  instructions.push(choiceLimit()
    ?"choices: "+count+" коротких разных действий с разными последствиями, без спойлеров."
    :"Верни choices:[] и оставь решение игроку без списка действий в тексте.");
  if(!classic) instructions.push("Начни с последствия, без пересказа хода. Не придумывай решения, мысли и реплики героя. Не повторяй имя и финальный вопрос. Допускай тихие сцены. Учитывай время, погоду, место и свидетелей. У НПС свой голос по возрасту, опыту, профессии и характеру. Они могут ошибаться, перебивать, скрывать правду. Показывай мотивы поступками. Реплики с новой строки через тире.");
  return instructions.join(" ")+`
Новые устойчивые факты коротко в state.memory: поля hero, story, npc, finance, world — строки по необходимости. Общие тайны мира и скрытые планы в state.memory.secret={key,text}, обновляй по тому же key. При раскрытии укажи state.memory.reveal=key. До раскрытия давай лишь улики. В narration, choices и публичных полях только доступное герою.`;
}

const factLabels={hero:"Герой и семья",story:"Сюжет",npc:"Знакомые",finance:"Финансы",world:"Мир"};
function rememberScene(message,raw){
  if(!raw||typeof raw!=="object") return;
  const memory={};
  for(const key of Object.keys(factLabels)){
    const fact=clean(raw[key],240);
    if(fact) memory[key]=fact;
  }
  const key=clean(raw.secret?.key,60), text=clean(raw.secret?.text,240);
  if(key&&text) memory.secret={key,text};
  if(clean(raw.reveal,60)) memory.reveal=clean(raw.reveal,60);
  if(Object.keys(memory).length) message.memory=memory;
}

// Stored alongside the scene so undo, retry and regeneration share its lifetime.
function storyRecords(s){
  const pins=[], facts=[], secrets=new Map();
  for(const [index,m] of s.messages.entries()){
    if(m.pinned) pins.push({index,text:m.t});
    const memo=m.memory;
    if(!memo) continue;
    for(const [key,label] of Object.entries(factLabels)){
      if(typeof memo[key]==="string") facts.push({index,text:label+" · "+memo[key]});
    }
    if(memo.secret?.key) secrets.set(memo.secret.key,memo.secret.text);
    if(memo.reveal) secrets.delete(memo.reveal);
  }
  return {pins,facts,secrets};
}
function memoryTerms(text){
  return (String(text).toLowerCase().replace(/ё/g,"е").match(/[\p{L}\d]+/gu)||[])
    .filter(w=>w.length>=3)
    .map(w=>w.length>=4?w.replace(/(?:ами|ями|ому|ему|ого|его|ом|ой|ей|ах|ях|у|а|я|ы|и|е|ю)$/u,""):w);
}
function sceneRecall(s,action,compact,lead=null){
  const {pins,facts,secrets}=storyRecords(s);
  const terms=new Set(memoryTerms(action));
  const score=text=>memoryTerms(text).reduce((n,t)=>n+Number(terms.has(t)),0);
  const rank=(a,b)=>b.score-a.score||b.index-a.index;
  const byRelevance=rows=>rows.map(r=>({...r,score:score(r.text)})).sort(rank);
  const lines=[];
  function add(label,rows,limit,perItem){
    const selected=[];
    for(const {text} of byRelevance(rows)){
      if(limit<20) break;
      const piece=String(text).slice(0,Math.min(perItem,limit));
      if(!piece||selected.includes(piece)) continue;
      selected.push(piece);
      limit-=piece.length;
    }
    if(selected.length) lines.push(label+" "+selected.join(" | "));
  }
  const npcs=settings.mechNPC!==false?s.npcs.map((n,index)=>({n,index,score:score(n.name)})).sort(rank):[];
  const contacts=contactContext(s,action,compact,lead);
  add("Закреплено:",pins,compact?360:2200,compact?180:600);
  const privateNotes=Array.from(secrets,([key,text],index)=>({index,text:key+" · "+text}));
  add("Тайно, только для ведущего:",privateNotes,compact?240:1100,300);
  add("Память:",facts,compact?320:1800,compact?160:240);
  const past=[];
  const end=compact?Math.max(0,s.messages.length-5):s.contextStart;
  const names=npcs.filter(p=>p.score).map(p=>memoryTerms(p.n.name)).flat();
  for(let index=0;index<end;index++){
    const m=s.messages[index];
    if(!m.t||m.pinned||m.r==="s") continue;
    const words=memoryTerms(m.t);
    const match=words.find(w=>names.includes(w));
    const hits=new Set(words.filter(w=>terms.has(w))).size;
    if(!match&&hits<2) continue;
    const pos=match?String(m.t).toLowerCase().replace(/ё/g,"е").indexOf(match):0;
    past.push({index,score:hits+(match?10:0),text:(m.r==="g"?"Сцена: ":"Ход: ")+m.t.slice(Math.max(0,pos-70),pos+170)});
  }
  const excerpts=past.sort(rank).slice(0,compact?2:4);
  if(excerpts.length) lines.push("Из прошлых встреч: "+excerpts.map(r=>r.text).join(" | "));
  const history=lines.length?"\nСправка о прошлом. Учитывай более свежие изменения.\n"+lines.join("\n"):"";
  return (contacts?"\n"+contacts:"")+history;
}

// Old campaign notes can still explicitly request a timestamp. Strip only
// a calendar header from new scenes, never edit the imported history.
function sceneText(text){
  if(narratorValue("style")!=="classic") return text;
  const header=/^\s*(?:\*{2})?\[?(?:(?:понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)[,\s·—]+)?(?:\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+\d{4}(?:\s*г(?:ода|\.)?)?)?|\d{1,2}[./-]\d{1,2}[./-]\d{4})(?:[,\s·—|]+\d{1,2}:\d{2}(?:\s+(?:утра|дня|вечера|ночи))?)?\]?(?:\*{2})?(?:[.!]\s*|\s*[—·|]\s*|\s*\n\s*)/i;
  return text.replace(header,"").trimStart()||text;
}

function displayScene(div,text){
  const format=narratorValue("style")==="classic"?"plain":narratorValue("format");
  if(format==="plain") return;
  div.classList.add("story-"+format);
  div.replaceChildren();
  for(const line of text.split(/\r?\n/)){
    if(!line.trim()) continue;
    const paragraph=document.createElement("p");
    paragraph.textContent=line.trim();
    if(/^[—–«“"]|^-\s/.test(paragraph.textContent)) paragraph.className="spoken";
    div.append(paragraph);
  }
}
function appendSavedEvent(s,index){
  const row=appendSys(s.messages[index].t);
  row.dataset.storyIndex=index;
  pinControl(row,s.messages[index],index);
}
function pinControl(parent,message,index){
  const b=document.createElement("button");
  b.type="button";
  b.className="pinStory";
  function setMark(button,pinned){
    button.textContent=pinned?"★":"☆";
    button.title=pinned?"Убрать из памяти":"Запомнить навсегда";
    button.setAttribute("aria-label",button.title);
    button.setAttribute("aria-pressed",String(!!pinned));
  }
  setMark(b,message.pinned);
  b.onclick=()=>{
    const s=curSave(), m=s?.messages[index];
    if(busy||s?.pending||!m||m.t!==message.t||m.r!==message.r) return;
    if(m.pinned) delete m.pinned;
    else m.pinned=true;
    putSave(s);
    const logButton=document.querySelector('#log [data-story-index="'+index+'"] .pinStory');
    if(logButton) setMark(logButton,m.pinned);
    if($("ovBody").contains(b)){
      const top=document.querySelector(".ovcard").scrollTop;
      openStoryMemory();
      document.querySelector(".ovcard").scrollTop=top;
    }
  };
  parent.prepend(b);
}
function openStoryMemory(){
  const s=curSave(), {pins,facts}=storyRecords(s);
  openOverlay("Память ведущего");
  const body=$("ovBody");
  body.innerHTML='<p class="hint">Нажми ☆ у сообщения, чтобы закрепить его. Ведущий получает выдержки, связанные с текущим ходом. Нажми на запись, чтобы перейти к сцене.</p>';
  function section(label,rows,pinned){
    const heading=document.createElement("h3");
    heading.textContent=label+" · "+rows.length;
    body.append(heading);
    for(const {index,text} of rows.reverse()){
      const row=document.createElement("div");
      row.className="memoryRow";
      const jump=makeButton(row,text,()=>{
        closeOverlay();
        document.querySelector('#log [data-story-index="'+index+'"]')?.scrollIntoView({block:"center"});
      },"memoryJump");
      jump.title="Перейти к сцене";
      if(pinned) pinControl(row,s.messages[index],index);
      body.append(row);
    }
  }
  section("Закреплено",pins,true);
  section("События и факты",facts,false);
  if(s.summary){
    body.insertAdjacentHTML("beforeend","<h3>Краткая история</h3>");
    const summary=document.createElement("p");
    summary.textContent=s.summary;
    body.append(summary);
  }
}
