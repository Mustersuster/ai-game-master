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
function clockLabel(minutes,calendar){
  const d=calendarDate(minutes,calendar);
  const date=`${twoDigits(d.getUTCDate())}.${twoDigits(d.getUTCMonth()+1)}.${String(d.getUTCFullYear()).padStart(4,"0")}`;
  return date+" · "+twoDigits(d.getUTCHours())+":"+twoDigits(d.getUTCMinutes());
}
function storyDate(s){
  const date=calendarDate(s.minutes,s.calendar);
  return `${clockLabel(s.minutes,s.calendar)}, ${weekdaysRu[date.getUTCDay()]}, ${dayPart(s.minutes,s.calendar).toLowerCase()}, день приключения ${gameDay(s.minutes,s.calendar)}`;
}
let startCalendar;
let calendarPicked=false;
function updateStartCalendar(){
  if(!calendarPicked){
    startCalendar=defaultCalendar($("inGenre").value);
    if(campaign?.year) startCalendar.base=midnight(campaign.year,0,1);
  }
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
  </div><div class="calendarDays" id="dateDays"></div>
  <div class="wallet"><b id="dateLabel"></b><label>Время<input type="time" required id="dateTime"></label></div>
  <p class="hint">${save?"Правка меняет дату в сюжете. Для начисления доходов пропусти время действием героя.":"Дата и день недели будут известны ведущему."}</p>
  <button class="btn warn block">Сохранить дату</button>`;
  $("ovBody").append(form);
  const year=$("dateYear"),month=$("dateMonth"),time=$("dateTime");
  year.value=date.getUTCFullYear();
  month.value=date.getUTCMonth();
  time.value=twoDigits(date.getUTCHours())+":"+twoDigits(date.getUTCMinutes());
  function redraw(){
    if(!year.validity.valid) return;
    const y=Number(year.value),m=Number(month.value);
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
    $("dateLabel").textContent=`${twoDigits(day)}.${twoDigits(m+1)}.${y} · ${weekdaysRu[selected.getUTCDay()]}`;
    $("prevMonth").disabled=y===1 && m===0;
    $("nextMonth").disabled=y===99999 && m===11;
  }
  function step(delta){
    if(!year.reportValidity()) return;
    const next=new Date(midnight(Number(year.value),Number(month.value)+delta,1));
    year.value=next.getUTCFullYear();
    month.value=next.getUTCMonth();
    redraw();
  }
  $("prevMonth").onclick=()=>step(-1);
  $("nextMonth").onclick=()=>step(1);
  year.oninput=month.onchange=redraw;
  redraw();
  form.onsubmit=e=>{
    e.preventDefault();
    const [h,m]=time.value.split(":").map(Number);
    const offset=(h*60+m-minutes%1440+1440)%1440;
    const days=Math.floor((minutes+offset)/1440);
    const base=midnight(Number(year.value),Number(month.value),day)-days*dayMillis;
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
  $("inGenre").addEventListener("change",updateStartCalendar);
  $("startCalendar").onclick=()=>openCalendar();
  $("clock").onclick=()=>openCalendar(curSave());
  updateStartCalendar();
}
