// Local decisions use the same undo chain as narrated turns, without a provider request.
function localDecision(s,label,apply){
  const latest=curSave();
  if(busy||s.pending||!latest||s.id!==latest.id||s.revision!==latest.revision){
    closeOverlay();
    if(latest) refreshGame(latest);
    alert("Партия изменилась. Открой действие ещё раз.");
    return false;
  }
  saveTurnCheckpoint(s,{text:label,local:true});
  s.stats.turns++;
  delete s.npcMoment;
  const result=apply();
  s.messages.push({r:"s",t:result,local:true});
  s.undo.end=s.messages.length;
  s.updatedAt=Date.now();
  putSave(s);
  refreshGame(s);
  return true;
}
function expansionNotes(s,compact=false){
  const lines=[];
  if(lifeOn("dynasty")&&s.sheet.family) lines.push(familyNotes(s,compact));
  if(lifeOn("tactics")){
    const d=s.conflict?.duel;
    if(d){
      const rule=encounters[d.kind];
      lines.push(rule.title+". "+rule.meter+" "+s.conflict.hp+"/"+d.max+". "+(d.kind==="battle"?"":rule.resource+" героя "+d.resolve+"/10. Не снимай здоровье за неудачу. ")+"При свободном ходе учитывай цель, не повторяй результаты раундов.");
    }
    if(!compact) lines.push("Для нового противостояния в state.conflict добавь kind: battle (бой), debate (спор) или chase (погоня). Только при реальном конфликте.");
  }
  if(settings.miniGames&&!compact) lines.push("Выбирай cipher для кодового замка и stealth для обхода патруля.");
  const last=s.messages.findLast(m=>m.r==="g"||m.local||m.trial);
  if(last?.local||last?.trial) lines.push("Итог уже применён, продолжи после него без повторного броска, урона или награды. "+last.t.slice(0,300));
  if(last?.trial) lines.push(last.trial==="win"?"Дай полезную сюжетную подсказку.":"Покажи осложнение в сцене.");
  return lines.filter(Boolean).join("\n");
}
const encounters={
  battle:{title:"Бой",meter:"Силы противника",resource:"Здоровье",minutes:1,
    intents:["Замах · прикройся","Оборона · ищи брешь","Открытая стойка · атакуй"],
    actions:["Быстрый удар","Мощная атака","Поставить блок","Финт","Договориться","Отступить"],
    tests:["Атакую","Ударяю","Блокирую","Уклоняюсь","Уговариваю","Сбегаю"],
    win:"Победа в бою",loss:"Герой повержен",peace:"Перемирие"},
  debate:{title:"Спор",meter:"Возражения",resource:"Убедительность",minutes:5,
    intents:["Обвинение · выслушай","Упрямство · уточни детали","Сомнение · приведи довод"],
    actions:["Довод","Привести доказательство","Выслушать","Найти противоречие","Компромисс","Завершить разговор"],
    tests:["Убеждаю","Изучаю доводы","Проверяю, честен ли собеседник","Разгадываю загадку","Договариваюсь","Отступаю"],
    win:"Собеседник убеждён",loss:"Собеседник отверг доводы",peace:"Найден компромисс"},
  chase:{title:"Погоня",meter:"Оставшийся путь",resource:"Отрыв",minutes:2,
    intents:["Рывок преследователя · укройся","Перекрытый путь · обойди","Свободная дорога · ускорься"],
    actions:["Ускориться","Спринт","Укрыться","Срезать путь","Запутать следы","Сдаться"],
    tests:["Уклоняюсь","Бегу","Прячусь","Ищу следы","Скрытно ухожу","Останавливаюсь"],
    win:"Удалось оторваться",loss:"Преследователь догнал героя",peace:"След потерян"}
};
function encounterKind(c){
  if(Object.hasOwn(encounters,c.kind)) return c.kind;
  const t=(c.name+" "+c.goal).toLowerCase();
  return /погон|догон|преслед|оторваться/.test(t)?"chase":/спор|убежд|переговор|дебат|торг|уговор/.test(t)?"debate":"battle";
}
function newDuel(s,kind){
  const max=s.conflict?.hp||({easy:10,standard:14,hard:18}[s.char.difficulty]||14);
  return {kind,max,round:1,focus:3,edge:0,resolve:10,intent:0,recent:[]};
}
function duelCheck(s,d,i){
  const info=checkInfo(s,encounters[d.kind].tests[i]+" "+s.conflict.name);
  const dc=info.dc+[0,3,0,0,2,0][i];
  return {...info,dc,bonus:info.bonus+d.edge+(i===3&&d.intent===1?5:0)};
}
function duelRound(s,i,die){
  const c=s.conflict,d=c.duel,m=encounters[d.kind],fight=d.kind==="battle";
  const action=m.actions[i],round=d.round,check=duelCheck(s,d,i);
  const hit=die===20||die!==1&&die+check.bonus>=check.dc;
  const guarding=i===2,trick=i===3,heavy=i===1;
  const scale=Math.max(1,Math.ceil(d.max/24));
  let gain=0,damage=[4,1,2][d.intent],ending="";
  if(i===5){
    ending=d.kind==="chase"?"Герой сдался":"Герой вышел из конфликта";
  }else if(guarding){
    damage=0;
    d.focus=Math.min(5,d.focus+2);
    d.edge=d.intent===0?3:1;
    if(d.intent===0&&!d.guarded) gain=2;
  }else{
    d.focus-=heavy?3:i===4?2:1;
    if(i===4){
      if(hit&&c.hp<=Math.ceil(d.max/2)) ending=m.peace;
    }else if(trick){
      gain=hit?3:1;
      damage=Math.max(0,damage-2);
    }else{
      gain=(heavy?(hit?8:3):(hit?4:2))+(d.intent===2?1:0);
      if(d.intent===1&&!d.edge) gain=Math.max(1,gain-3);
      if(heavy&&!hit) damage++;
    }
    if(die===20&&gain) gain+=2;
    if(die===1) damage++;
    d.edge=trick?4:0;
  }
  const progress=Math.min(c.hp,gain*scale);
  d.guarded=guarding;
  c.hp-=progress;
  if(!c.hp) ending=m.win;
  const resource=fight?s.sheet.hp:d.resolve;
  const armor=fight&&worn(s).armor;
  if(armor&&damage>1) damage-=Math.min(2,damage-1,armor.bonus);
  const lost=ending?0:Math.min(resource,damage);
  if(fight){
    s.sheet.hp-=lost;
    if(!s.sheet.hp) s.stats.deaths++;
  }else d.resolve-=lost;
  if(!ending&&lost===resource) ending=m.loss;
  if(!guarding&&i!==5){
    if(die===20) s.stats.crits++;
    if(die===1) s.stats.fumbles++;
    delete s.sheet.habitPenalty;
  }
  d.round++;
  d.intent=(d.intent+1)%3;
  const cost=guarding||i===5?"":(diceModeNow()==="off"?" · без броска":" · d20 "+die)+" · итог "+(die+check.bonus)+"/"+check.dc;
  const result=round+". "+action+cost+" · прогресс "+progress+" · потери "+lost;
  d.recent=[result,...d.recent].slice(0,3);
  passage(s,m.minutes,fight||d.kind==="chase"?"exercise":"social");
  if(s.sheet.hp<=0) ending="Герой повержен";
  if(ending){
    const n=s.npcs.find(n=>sameName(n.name,c.name));
    if(n&&settings.mechNPC!==false&&(ending===m.peace||ending===m.win)){
      changeBond(s,n,ending===m.peace?{trustDelta:6}:{respectDelta:5});
      rememberContact(s,n,ending);
    }
    delete s.conflict;
  }
  return m.title+" · "+c.name+" · "+result+(ending?" · "+ending+". Конфликт завершён."+(c.goal?" Цель — "+c.goal+".":""):"");
}
function openEncounter(){
  const s=curSave();
  if(!s||s.pending||busy||!lifeOn("tactics")||s.sheet.hp<=0) return;
  if(s.conflict?.duel) return renderDuel(s);
  openOverlay("Пошаговый конфликт");
  const body=$("ovBody"),form=document.createElement("form"),c=s.conflict;
  form.className="formGrid lifeForm";
  body.append(form);
  const kind=lifeField(form,"kind","Тип",c?encounterKind(c):"battle","",Object.fromEntries(Object.entries(encounters).map(([k,v])=>[k,v.title])));
  const name=lifeField(form,"opponent","Соперник",c?.name||"");
  name.required=true;
  name.readOnly=!!c;
  const goal=lifeField(form,"goal","Цель",c?.goal||"");
  goal.parentElement.className="wide";
  const hint=document.createElement("p");
  hint.className="hint wide";
  form.append(hint);
  kind.onchange=()=>{
    const m=encounters[kind.value];
    hint.textContent=(kind.value==="battle"?"Урон снижает здоровье героя.":"При поражении герой "+(kind.value==="debate"?"уступит в споре.":"попадёт в руки преследователя."))+
      (settings.mechTime?" Раунд займёт "+durationLabel(m.minutes)+".":"")+" Решай исход без запроса к ИИ. Можно закрыть окно и продолжить текстом.";
  };
  kind.onchange();
  const submit=makeButton(form,"Начать раунды",()=>{},"btn warn wide");
  submit.type="submit";
  form.onsubmit=e=>{
    e.preventDefault();
    if(!name.value.trim()) return;
    if(s.challenge&&settings.miniGames&&!confirm("Пропустить текущее испытание сцены без награды и начать конфликт?")) return;
    if(!localDecision(s,"Начать · "+name.value,()=>{
      s.conflict??={name:name.value.trim(),danger:""};
      s.conflict.goal=goal.value.trim();
      s.conflict.kind=kind.value;
      const d=s.conflict.duel=newDuel(s,kind.value);
      s.conflict.hp=d.max;
      delete s.shop;
      delete s.challenge;
      return encounters[d.kind].title+" · "+s.conflict.name+(s.conflict.goal?" · "+s.conflict.goal:"");
    })) return;
    renderDuel(s);
  };
}
function renderDuel(s){
  const c=s.conflict,d=c.duel,m=encounters[d.kind],fight=d.kind==="battle";
  openOverlay(m.title+" · раунд "+d.round);
  const body=$("ovBody");
  const card=lifeCard(body,c.name,[c.goal,c.danger].filter(Boolean).join(" · "));
  card.classList.add("encounter");
  const meter=(name,value,max,color)=>{
    const row=document.createElement("div");
    value=Number(value);max=Number(max);
    row.className="duelMeter "+color;
    row.innerHTML="<span>"+esc(name)+"</span><b>"+value+" / "+max+"</b><meter min='0' max='"+max+"' value='"+value+"'></meter>";
    card.append(row);
  };
  meter(m.meter,c.hp,d.max,"rival");
  meter(m.resource,fight?s.sheet.hp:d.resolve,fight?s.sheet.maxHp:10,"self");
  meter("Выносливость",d.focus,5,"focus");
  contactFact(card,"Ход соперника",m.intents[d.intent]);
  const moves=document.createElement("div");
  moves.className="moves";
  body.append(moves);
  m.actions.forEach((name,i)=>{
    const cost=[1,3,0,1,2,0][i],info=duelCheck(s,d,i);
    const blocked=i===4&&c.hp>Math.ceil(d.max/2);
    const hint=blocked?"Когда осталось ≤ 50%":i===2?"Защита · +2 к выносливости · далее "+(d.intent===0?"+3":"+1"):i===5?"Завершить без победы":
      "−"+cost+" · "+STAT_NAMES[info.key]+" "+(info.bonus>=0?"+":"")+info.bonus+" / "+info.dc+(i===3?" · далее +4":"");
    const b=makeButton(moves,name,()=>{
      if(i===5&&!confirm("Выйти из конфликта без победы?")) return;
      const die=diceModeNow()==="off"||i===2||i===5?10:rollD20();
      if(!localDecision(s,name+" · "+c.name,()=>duelRound(s,i,die))) return;
      if(s.conflict) renderDuel(s);
      else{
        openOverlay("Итог конфликта");
        lifeCard($("ovBody"),c.name,s.messages.at(-1).t);
        makeButton($("ovBody"),"К истории",closeOverlay,"btn warn");
      }
    },"iconbtn");
    b.disabled=cost>d.focus||blocked;
    b.dataset.move=i;
    const detail=document.createElement("small");
    detail.textContent=hint;
    b.append(detail);
  });
  const notes=document.createElement("p");
  notes.className="hint duelLog";
  notes.textContent=(diceModeNow()==="off"?"Без кубика базовый результат равен 10. ":"")+"Первое число — расход выносливости. Сведи верхнюю шкалу к нулю или попробуй «"+m.actions[4]+"» при половине шкалы. "+(d.edge?"Сейчас бонус +"+d.edge+".":"")+"\n"+d.recent.join("\n");
  body.append(notes);
  makeButton(body,"Продолжить текстом",closeOverlay);
}

// Challenge attempts persist in the save. Training uses the same puzzles in memory.
function trainingMenu(){
  openOverlay("Тренировка");
  const body=$("ovBody");
  lifeCard(body,"Без ставок","Здесь можно потренироваться без затрат, последствий и наград.");
  for(const [type,title] of Object.entries({cipher:"Шифр",stealth:"Мимо дозора",clicks:"Быстрые нажатия",reaction:"Реакция",sequence:"Последовательность"})){
    makeButton(body,title,()=>openMiniGame(null,type));
  }
}
function puzzleState(type){
  if(type==="cipher") return {code:Array.from({length:3},()=>Math.floor(Math.random()*10)),attempts:[]};
  return {pos:12,step:0,offset:Math.floor(Math.random()*4)};
}
function sentryCell(p,row,ahead=0){
  return row*4+((p.offset+row*2+(row===1?-1:1)*(p.step+ahead)+32)%4);
}
function playPuzzle(type,scene){
  const p=scene?.puzzle||puzzleState(type);
  function persist(){
    if(!scene) return true;
    const s=curSave();
    if(s?.challenge?.id!==scene.id||s.pending||busy) return false;
    s.challenge.puzzle=p;
    putSave(s);
    return true;
  }
  function finish(won){
    const result=type==="cipher"?(won?"Шифр разгадан":"Замок заблокирован"):(won?"Дозор пройден":"Дозор поднял тревогу");
    if(scene) finishChallenge(scene,won,result);
    else{
      openOverlay("Тренировка");
      lifeCard($("ovBody"),result,won?"Успех":"Попробуй другую тактику.");
      makeButton($("ovBody"),"Ещё раз",()=>playPuzzle(type,null),"btn warn");
      makeButton($("ovBody"),"К тренировкам",trainingMenu);
    }
  }
  function draw(){
    openTrial(type==="cipher"?"Шифр":"Мимо дозора",scene);
    const body=$("ovBody");
    if(type==="cipher"){
      lifeCard(body,"Попытка "+(p.attempts.length+1)+" из 5","Найди три цифры. ↑ нужна цифра больше, ↓ меньше, ✓ верно. Цифры могут повторяться.");
      const form=document.createElement("form");
      form.className="cipherRow";
      const digits=p.code.map((_,i)=>{
        const el=document.createElement("select");
        el.setAttribute("aria-label","Цифра "+(i+1));
        for(let j=0;j<10;j++) el.add(new Option(j,j));
        el.value=p.attempts.at(-1)?.[i]??5;
        form.append(el);return el;
      });
      const check=makeButton(form,"Проверить",()=>{},"btn warn");
      check.type="submit";
      form.onsubmit=e=>{
        e.preventDefault();
        const guess=digits.map(el=>Number(el.value));
        p.attempts.push(guess);
        if(guess.every((n,i)=>p.code[i]===n)) return finish(true);
        if(p.attempts.length>=5) return finish(false);
        if(persist()) draw();
      };
      body.append(form);
      for(const guess of [...p.attempts].reverse()){
        const row=document.createElement("p");
        row.className="cipherGuess";
        row.textContent=guess.map((n,i)=>n+(p.code[i]===n?" ✓":p.code[i]>n?" ↑":" ↓")).join("    ");
        body.append(row);
      }
    }else{
      lifeCard(body,"До выхода · осталось ходов "+(12-p.step),"◆ — ты, ✦ — выход. Двигайся на соседнюю клетку или жди. Красные клетки попадут под дозор после этого хода.");
      const board=document.createElement("div");
      board.className="sentryGrid";
      body.append(board);
      for(let k=0;k<16;k++){
        const row=Math.floor(k/4),here=p.pos===k;
        const danger=(row===1||row===2)&&sentryCell(p,row,1)===k;
        const distance=Math.abs(row-Math.floor(p.pos/4))+Math.abs(k%4-p.pos%4);
        const b=makeButton(board,here?"◆":k===3?"✦":danger?"×":distance===1?"·":"",()=>{
          p.step++;p.pos=k;
          if(k===3) return finish(true);
          if(danger||p.step>=12) return finish(false);
          if(persist()) draw();
        },"sentryTile");
        b.disabled=distance>1;
        b.classList.toggle("risk",danger);
        b.classList.toggle("hero",here);
        b.classList.toggle("exit",k===3);
        b.setAttribute("aria-label","Ряд "+(row+1)+", клетка "+(k%4+1)+(here?", ждать":"")+(danger?", опасность":"")+(k===3?", выход":""));
      }
      makeButton(body,"Ждать ход",()=>board.children[p.pos].click());
    }
  }
  if(persist()) draw();
}
