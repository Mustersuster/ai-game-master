// Parse clear durations locally. The narrator resolves intent, interruptions and vague durations.
const timeNumbers = {
  ноль:0, один:1, одна:1, одну:1, одно:1, одного:1, одной:1,
  два:2, две:2, двух:2, пару:2, пара:2, полтора:1.5, полторы:1.5, полутора:1.5,
  три:3, трех:3, четыре:4, четырех:4, пять:5, пяти:5, шесть:6, шести:6, семь:7, семи:7,
  восемь:8, восьми:8, девять:9, девяти:9, десять:10, десяти:10, одиннадцать:11, двенадцать:12,
  тринадцать:13, четырнадцать:14, пятнадцать:15, шестнадцать:16, семнадцать:17, восемнадцать:18,
  девятнадцать:19, двадцать:20, тридцать:30, сорок:40, пятьдесят:50, шестьдесят:60,
  семьдесят:70, восемьдесят:80, девяносто:90, сто:100,
  one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12
};
const timeUnit = /(секунд(?:а|у|ы)?|сек|seconds?|минут(?:а|у|ы)?|мин|minutes?|mins?|час(?:а|ов)?|ч|hours?|hrs?|h|день|дня|дней|дн|сутки|суток|days?|недел(?:я|и|ю|ь)|weeks?)(?!\p{L})/gu;
function durationLabel(n){
  const days=Math.floor(n/1440);
  const hours=Math.floor(n%1440/60);
  const minutes=n%60;
  return [days?days+" дн.":"",hours?hours+" ч":"",minutes?minutes+" мин":""].filter(Boolean).join(" ")||"0 мин";
}
function unitMinutes(unit){
  if(/^(сек|sec)/.test(unit)) return 1/60;
  if(/^(мин|min)/.test(unit)) return 1;
  if(/^(ч|h)/.test(unit)) return 60;
  if(/^(нед|week)/.test(unit)) return 10080;
  return 1440;
}
function numberBeforeUnit(prefix){
  const digits=prefix.match(/(\d+(?:[.,]\d+)?)\s*$/);
  if(digits) return Number(digits[1].replace(",","."));
  const words=prefix.trim().split(/[^\p{L}]+/u);
  const last=words.at(-1);
  if(!Object.hasOwn(timeNumbers,last)) return null;
  const tens=timeNumbers[words.at(-2)];
  return timeNumbers[last]+(tens>=20 && timeNumbers[last]<10?tens:0);
}
function untilClock(text,now){
  const match=text.match(/(?:^|\s)(?:до|until)\s+(?:(завтра|следующего дня|tomorrow)\s+)?(\d{1,2})(?:[:.](\d\d))?(?:\s*(утра|дня|вечера|ночи|am|pm))?(?![\p{L}\d])/u);
  if(!match) return null;
  let hour=Number(match[2]);
  const minute=Number(match[3]||0);
  if(hour>23 || minute>59) return null;
  if(!match[3] && !match[4] && !/^(?:\s*час(?:ов|а)?)?(?:\s*$|[,!.])/u.test(text.slice(match.index+match[0].length))) return null;
  if(["вечера","дня","pm"].includes(match[4]) && hour<12) hour+=12;
  if(["ночи","am"].includes(match[4]) && hour===12) hour=0;
  const diff=hour*60+minute-now;
  return diff+(match[1] || diff<0 ? 1440 : 0);
}
function explicitDuration(raw,now,date){
  let text=raw.toLowerCase().replaceAll("ё","е").replace(/\s+/g," ").trim();
  // Time mentioned in dialogue, plans, deadlines and alternatives can differ from time actually spent.
  if(/["«»“”?]|(?:^|\s)(?:через|назад|если|вчера|уже|остал[а-я]*|вместо|кажды[ейх]|параллельно|одновременно|пока|хочу|планирую|скажу|сказал[аи]?|говорю|спросил[аи]?|вспомнил[аи]?|не|или|ago|later|if|said|say|tell|asked|every|while)(?:\s|[.,:]|$)|\d\s*[-–—]\s*\d/u.test(text)) return null;
  const range=text.match(/(?:^|\s)(?:с|from)\s*(\d{1,2})(?::(\d\d))?\s*(?:до|по|to|until)\s*(\d{1,2})(?::(\d\d))?(?![\dа-яa-z])/);
  if(range){
    const [,h1,m1="0",h2,m2="0"]=range;
    if(+h1>23 || +h2>23 || +m1>59 || +m2>59) return null;
    return ((h2-h1)*60+(m2-m1)+1440)%1440;
  }
  if(/(?:^|\s)(?:в|к|с|от|from|at)\s+(?!половиной)(?:\d+|[а-я]+)\s*(?:час|утра|дня|вечера|ночи|am|pm)|(?:^|\s)(?:сейчас|пробил|на часах)\s+час/.test(text)) return null;
  if(/(?:^|\s)(?:до|until) /.test(text)) return untilClock(text,now);
  const months=text.match(/(?:^|\s)(месяц(?:а|ев)?|months?)(?!\p{L})/u);
  let calendarMinutes=0;
  if(months && date){
    const prefix=text.slice(0,months.index);
    if(/(?:^|\s)(?:в|за|каждый|per|a)$/.test(prefix)) return null;
    const count=numberBeforeUnit(prefix)??1;
    if(months[1]!=="месяц" && count===1 && !prefix) return null;
    if(!Number.isInteger(count) || count>12) return null;
    const year=date.getUTCFullYear(),month=date.getUTCMonth()+count;
    const last=new Date(midnight(year,month+1,0)).getUTCDate();
    const end=midnight(year,month,Math.min(date.getUTCDate(),last));
    calendarMinutes=(end-midnight(year,date.getUTCMonth(),date.getUTCDate()))/60000;
  }
  text=text.replace(/(\d)(ч|h)(?=\d)/g,"$1 $2 ")
    .replace(/(^|\s)(?:полчаса|пол часа|половину часа|half an hour)(?!\p{L})/gu,"$1 30 минут")
    .replace(/(^|\s)(?:четверть часа|a quarter of an hour)(?!\p{L})/gu,"$1 15 минут")
    .replace(/(^|\s)полсуток(?!\p{L})/gu,"$1 12 часов")
    .replace(/(^|\s)(часа|часов) с половиной(?!\p{L})/gu,"$1$2 30 минут")
    .replace(/(^|\s)час с половиной(?!\p{L})/gu,"$1 90 минут");
  let total=calendarMinutes,found=calendarMinutes>0;
  for(const match of text.matchAll(timeUnit)){
    const prefix=text.slice(0,match.index);
    if(/\p{L}$/u.test(prefix)) continue;
    if(/(?:^|\s)(?:в|каждый|каждую|per) $/.test(prefix)) continue;
    const half=prefix.endsWith(" с половиной ");
    let count=numberBeforeUnit(half?prefix.slice(0,-" с половиной ".length):prefix);
    if(count===null && /^(час|минуту|секунду|сутки|неделю)$/.test(match[0]) && !/(?:^|\s)(?:в|к|заказал) $/.test(prefix)) count=1;
    if(count===null) continue;
    total+=(count+(half?0.5:0))*unitMinutes(match[0]);
    found=true;
  }
  if(!found || total>525600) return null;
  return Math.round(total);
}
function actionDuration(s,text){
  // An approved leave period belongs to the schedule, not to elapsed time.
  if(leaveRequest(text)) return null;
  return explicitDuration(text,clockMinute(s.minutes,s.calendar),calendarDate(s.minutes,s.calendar));
}
function fallbackDuration(text){
  if(/спать|поспал|ночую|ночлег|уснул|sleep|slept/i.test(text)) return 480;
  if(/отправля|еду в|переход|путешеств|travel|journey/i.test(text)) return 90;
  if(/отдых|тренир|работа|rest|train/i.test(text)) return 60;
  if(/пешком|иду в|читаю|готовлю|ремонт|walk|read|cook/i.test(text)) return 20;
  if(/говор|спрошу|спраш|отвеч|слуш|шепч|убежд|убед|say|talk|ask/i.test(text)) return 2;
  if(/кив|взгля|мигнул|моргнул|оглян|прыг|встаю|nod|glance/i.test(text)) return 1;
  return 5;
}
function sceneMinutes(plan,parsed,save){
  if(plan.minutes!=null) return plan.minutes;
  const elapsed=parsed.elapsedMinutes;
  const request=leaveRequest(plan.text);
  if(request&&(!Number.isFinite(+elapsed)||+elapsed>=1440)) return fallbackDuration(plan.text);
  if((typeof elapsed==="number" || typeof elapsed==="string" && elapsed.trim()) &&
      Number.isFinite(+elapsed) && +elapsed>=0 && +elapsed<=525600) return Math.round(+elapsed);
  const st=parsed.state;
  if(st?.place && st.place!==save.location && amount(st.travelMinutes,1440)) return Number(st.travelMinutes);
  const narration=parsed.narration.match(/(?:прош(?:ло|ли|ел|ла)|спустя|через|заняло|длилось|проспал[аи]?|потратил[аи]?|проходит|after)\s+([^.!?;\n]+)/i);
  return (narration && actionDuration(save,narration[1].split(/,\s+/)[0])) ?? fallbackDuration(plan.text);
}
function timeInstruction(plan,start){
  if(!settings.mechTime || plan.start) return "";
  if(plan.minutes!=null) return `\nВремя действия задано игроком или маршрутом. От ${start} прошло ровно ${plan.minutes} мин. Часы и автоматические начисления уже пересчитаны. Соблюдай эту длительность в сцене.`;
  return `\nСейчас ${start}. Обязательно добавь в JSON поле "elapsedMinutes" — целое число фактически прошедших минут за этот ход. Оцени его по смыслу полного сообщения игрока и результату действия. Учитывай длительность словами, сон, поездки, работу, время до заданного часа и прерванные действия. Складывай последовательные интервалы, параллельные считай один раз. Упоминания прошлого и планы в разговоре не перематывают часы. Мгновенное действие может занять 0 минут. Согласуй описание с результатом. Укажи в state только прямые последствия сцены. Время, голод, зарплату и доходы рассчитает игра.`;
}
