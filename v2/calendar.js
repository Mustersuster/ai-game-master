// The campaign clock counts elapsed minutes. A calendar edit only changes their civil date.
const monthsRu=["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
const weekdaysRu=["воскресенье","понедельник","вторник","среда","четверг","пятница","суббота"];
const twoDigits=n=>String(n).padStart(2,"0");
const dayMillis=86400000;
function midnight(year,month,day){
  const date=new Date(0);
  date.setUTCFullYear(year,month,day);
  return date.getTime();
}
function defaultCalendar(genre,createdAt){
  const date=new Date(createdAt || Date.now());
  const year={fantasy:1275,space:2240,cyberpunk:2080}[genre];
  const base=year?midnight(year,0,1):midnight(date.getFullYear(),date.getMonth(),date.getDate());
  return {base,offset:480,day:1};
}
function clockMinute(minutes,calendar){
  return (minutes+calendar.offset)%1440;
}
function gameDay(minutes,calendar){
  return calendar.day+Math.floor((minutes+calendar.offset)/1440);
}
function calendarDate(minutes,calendar){
  return new Date(calendar.base+(minutes+calendar.offset)*60000);
}
function dayPart(minutes,calendar){
  const h=Math.floor(clockMinute(minutes,calendar)/60);
  if(h<5 || h>=23) return "Ночь";
  if(h<12) return "Утро";
  return h<18?"День":"Вечер";
}
// Date uses astronomical years: 0 means 1 BCE, -1 means 2 BCE.
function civilYear(y){return y<=0?1-y:y;}
function calendarYear(n,bc){return bc?1-n:n;}
function yearLabel(y){
  return civilYear(y)+(y<=0?" до н. э.":y<476?" н. э.":"");
}
function yearInWords(y){
  return civilYear(y)+" г."+(y<=0?" до н. э.":y<476?" н. э.":"");
}
function clockLabel(minutes,calendar){
  const d=calendarDate(minutes,calendar);
  const date=`${twoDigits(d.getUTCDate())}.${twoDigits(d.getUTCMonth()+1)}.${yearLabel(d.getUTCFullYear())}`;
  return date+" · "+twoDigits(d.getUTCHours())+":"+twoDigits(d.getUTCMinutes());
}
function storyDate(s){
  const date=calendarDate(s.minutes,s.calendar);
  return `${clockLabel(s.minutes,s.calendar)}, ${weekdaysRu[date.getUTCDay()]}, ${dayPart(s.minutes,s.calendar).toLowerCase()}, день приключения ${gameDay(s.minutes,s.calendar)}`;
}
// Periods share a boundary; the transition year belongs to the new period.
const storyEras={
  ancient:{name:"Античность",start:calendarYear(3000,true),hint:"Учитывай конкретную культуру, её верования, быт и общественное положение говорящих. В публичной речи уместна риторика."},
  medieval:{name:"Средневековье",start:476,hint:"Отрази местные титулы, клятвы и обычаи. Передавай новости через путников, гонцов и слухи. Избегай современного жаргона."},
  earlyModern:{name:"Новое время",start:1453,hint:"Отрази сословия и чин в речи. Учитывай письма, печатные издания, парусное сообщение и ремёсла."},
  victorian:{name:"Викторианская эпоха",start:1836,hint:"Передай этикет и социальную дистанцию через обращения и недосказанность. Учитывай распространение железных дорог, газет и телеграфа."},
  century20:{name:"XX век",start:1900,hint:"Учитывай конкретное десятилетие и страну. Подбирай под них лексику, музыку, прессу, транспорт и средства связи."},
  modern:{name:"Современность",start:2000,hint:"Живые современные диалоги. Учитывай местный быт, связь и доступ к информации."},
  future:{name:"Будущее",start:2100,hint:"Показывай новые технологии через повседневные привычки. Используй понятные слова для новых профессий и устройств."}
};
const eraKeys=Object.keys(storyEras);
function selectedEra(key){
  return Object.hasOwn(storyEras,key)?storyEras[key]:null;
}
function eraAt(year){
  return eraKeys.findLast(key=>storyEras[key].start<=year)||"";
}
function periodLabel(key){
  const era=storyEras[key],next=storyEras[eraKeys[eraKeys.indexOf(key)+1]];
  const period=era.start<=0?yearLabel(era.start)+" – "+next.start+" н. э.":next?era.start+"–"+next.start:"с "+era.start;
  return era.name+" · "+period;
}
function calendarEra(s){
  return eraAt(calendarDate(s.minutes,s.calendar).getUTCFullYear());
}
function activeEra(s){
  return s.eraByDate?calendarEra(s):s.era;
}
function chooseEra(s,key){
  s.era=key;
  // Keep a deliberate mismatch for alternative histories. Older saves remain fixed.
  s.eraByDate=!!key&&key===calendarEra(s);
}
function genreSetting(s){
  const genre=s.char.genre;
  if(selectedEra(activeEra(s))){
    if(genre==="adventure") return "Приключения, путешествия, находки, тайны.";
    if(genre==="fantasy") return "Фэнтези, магия, чудовища и древние руины.";
  }
  return GENRE_TEXT[genre];
}
function eraInstructions(s){
  const key=activeEra(s),era=selectedEra(key);
  return era?"Эпоха — "+periodLabel(key)+"\nСейчас "+yearInWords(calendarDate(s.minutes,s.calendar).getUTCFullYear())+" "+era.hint+" Согласуй речь, быт, цены и технологии с местом и годом с первой сцены. Эпоха важнее типичного времени жанра. Пиши понятно, без карикатурной стилизации. Учитывай исключения игрока.":"";
}
function worldInstructions(s,compact){
  const rules=[eraInstructions(s)];
  if(compact&&s.char.worldNote) rules.push("Мир партии — "+s.char.worldNote.slice(0,350));
  if(s.storyPrompt) rules.push("Указания ведущему для этой партии важнее общих предпочтений. Сохрани формат JSON. "+(compact?s.storyPrompt.slice(0,450):s.storyPrompt));
  return rules.filter(Boolean).join("\n");
}
let startCalendar;
let calendarPicked=false;
function updateStartCalendar(){
  if(!calendarPicked){
    startCalendar=defaultCalendar($("inGenre").value);
    const era=selectedEra($("inEra").value);
    if(era) startCalendar.base=midnight(era.start,0,1);
    else if(campaign?.year) startCalendar.base=midnight(campaign.year,0,1);
  }
  const chosen=selectedEra($("inEra").value);
  const mismatch=chosen&&eraAt(calendarDate(0,startCalendar).getUTCFullYear())!==$("inEra").value;
  $("eraStart").hidden=!chosen||!calendarPicked;
  if(chosen) $("eraStart").textContent="Начать с "+yearInWords(chosen.start);
  $("eraHint").textContent=(mismatch?"Дата вне периода. Стиль выбранной эпохи сохранится. ":calendarPicked?"Дата задана вручную. ":chosen?"Начало периода · ":"По жанру и миру · ")+clockLabel(0,startCalendar);
  $("startCalendar").textContent="Календарь · "+clockLabel(0,startCalendar);
}
function openCalendar(save){
  const calendar=save?.calendar||startCalendar;
  const minutes=save?.minutes||0;
  const date=calendarDate(minutes,calendar);
  let day=date.getUTCDate();
  openOverlay(save?"Календарь приключения":"Начало приключения");
  const form=document.createElement("form");
  form.className="calendarForm";
  form.innerHTML=`<div class="calendarNav">
    <button type="button" id="prevMonth" class="iconbtn" aria-label="Предыдущий месяц">‹</button>
    <label>Месяц<select id="dateMonth">${monthsRu.map((name,i)=>`<option value="${i}">${name}</option>`).join("")}</select></label>
    <label>Год<input id="dateYear" type="number" min="1" max="99999" required></label>
    <button type="button" id="nextMonth" class="iconbtn" aria-label="Следующий месяц">›</button>
  </div>
  <div class="chronology">
    <label>Летосчисление<select id="dateEra"><option value="ad">н. э.</option><option value="bc">до н. э.</option></select></label>
    <output id="datePeriod" class="hint" aria-live="polite"></output>
  </div>
  <div class="calendarDays" id="dateDays"></div>
  <div class="wallet"><b id="dateLabel"></b><label>Время<input type="time" required id="dateTime"></label></div>
  <p class="hint">${save?"Правка меняет дату в сюжете. Для начисления доходов пропусти время действием героя.":"Дата и день недели будут известны ведущему."}</p>
  <button class="btn warn block">Сохранить дату</button>`;
  $("ovBody").append(form);
  const year=$("dateYear"),month=$("dateMonth"),time=$("dateTime");
  const system=$("dateEra");
  const readYear=()=>calendarYear(Number(year.value),system.value==="bc");
  function showYear(y){
    year.value=civilYear(y);
    system.value=y<=0?"bc":"ad";
  }
  showYear(date.getUTCFullYear());
  month.value=date.getUTCMonth();
  time.value=twoDigits(date.getUTCHours())+":"+twoDigits(date.getUTCMinutes());
  function redraw(){
    if(!year.validity.valid) return;
    const y=readYear(),m=Number(month.value);
    const key=eraAt(y);
    $("datePeriod").textContent=key?periodLabel(key):"До начала античности";
    const first=new Date(midnight(y,m,1));
    const count=new Date(midnight(y,m+1,0)).getUTCDate();
    day=Math.min(day,count);
    const grid=$("dateDays");
    grid.replaceChildren();
    for(const label of ["Пн","Вт","Ср","Чт","Пт","Сб","Вс"]){
      const el=document.createElement("span");
      el.textContent=label;
      grid.append(el);
    }
    for(let n=1;n<=count;n++){
      const b=makeButton(grid,n,()=>{day=n;redraw();},"calendarDay");
      if(n===1) b.style.gridColumnStart=1+(first.getUTCDay()+6)%7;
      b.setAttribute("aria-pressed",String(n===day));
    }
    const selected=new Date(midnight(y,m,day));
    $("dateLabel").textContent=`${twoDigits(day)}.${twoDigits(m+1)}.${yearLabel(y)} · ${weekdaysRu[selected.getUTCDay()]}`;
    $("prevMonth").disabled=y===calendarYear(99999,true) && m===0;
    $("nextMonth").disabled=y===99999 && m===11;
  }
  function step(delta){
    if(!year.reportValidity()) return;
    const next=new Date(midnight(readYear(),Number(month.value)+delta,1));
    showYear(next.getUTCFullYear());
    month.value=next.getUTCMonth();
    redraw();
  }
  $("prevMonth").onclick=()=>step(-1);
  $("nextMonth").onclick=()=>step(1);
  year.oninput=month.onchange=system.onchange=redraw;
  redraw();
  form.onsubmit=e=>{
    e.preventDefault();
    const [h,m]=time.value.split(":").map(Number);
    const offset=(h*60+m-minutes%1440+1440)%1440;
    const days=Math.floor((minutes+offset)/1440);
    const base=midnight(readYear(),Number(month.value),day)-days*dayMillis;
    const next={base,offset,day:gameDay(minutes,calendar)-days};
    if(save){
      save.calendar=next;
      clockSeconds=0;
      recordEvent(save,"Дата в истории · "+storyDate(save));
      $("preview").textContent=previewAction(save,$("inAction").value);
      renderChoices(save.messages.findLast(m=>m.r==="g")?.c||[]);
    }else{
      calendarPicked=true;
      startCalendar=next;
      updateStartCalendar();
    }
    closeOverlay();
  };
}
function initCalendar(){
  for(const id of ["inEra","setEra"]){
    for(const key of [...eraKeys].reverse()) $(id).add(new Option(periodLabel(key),key));
  }
  $("inEra").onchange=()=>{updateStartCalendar();genreCurrency();};
  $("eraStart").onclick=()=>{calendarPicked=false;updateStartCalendar();};
  $("eraDate").onclick=()=>openCalendar();
  $("inGenre").addEventListener("change",updateStartCalendar);
  $("startCalendar").onclick=()=>openCalendar();
  $("clock").onclick=()=>openCalendar(curSave());
  updateStartCalendar();
}
