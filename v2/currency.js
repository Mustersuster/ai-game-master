const currencyNames={GOLD:"Золотые монеты",USD:"Доллары США · USD",EUR:"Евро · EUR",RUB:"Рубли · RUB",UAH:"Гривны · UAH"};
const symbols={GOLD:"з.",USD:"$",EUR:"€",RUB:"₽",UAH:"₴"};
const rateKey="aigm_rates_v2";
const offlineRates={USD:1,EUR:0.93,RUB:83,UAH:45};
let activeMoney={code:"GOLD",rate:1};
const precise=n=>Math.round(n*1e8)/1e8;
const displayAmount=(n,money=activeMoney)=>Math.round(n*money.rate*100)/100;
function coins(n){
  return displayAmount(n).toLocaleString("ru-RU",{maximumFractionDigits:2})+" "+symbols[activeMoney.code];
}
// One internal unit is one classic coin or one USD. Changing the display never rewrites balances.
function fromDisplay(value,previous,money=activeMoney){
  const n=Number(value);
  if(!Number.isFinite(n)||n<0||n>1e10) return 0;
  if(previous!=null && displayAmount(previous,money)===n) return previous;
  return precise(n/money.rate);
}
function currencyOptions(select,code){
  for(const [key,label] of Object.entries(currencyNames)) select.add(new Option(label,key));
  select.value=code;
}
function validRates(data){
  return data && Object.keys(offlineRates).every(k=>Number.isFinite(data[k]) && data[k]>0 && data[k]<100000);
}
function cacheRates(){
  try{
    const cached=JSON.parse(localStorage.getItem(rateKey));
    if(validRates(cached?.rates)) return cached;
  }catch{}
  return {rates:offlineRates};
}
let fetchingRates;
async function latestRates(){
  const cached=cacheRates();
  if(cached.next>Date.now()) return cached;
  if(!fetchingRates){
    fetchingRates=(async()=>{
      try{
        const res=await fetch("https://open.er-api.com/v6/latest/USD",{signal:withTimeout(6000),referrerPolicy:"no-referrer"});
        const data=await res.json();
        if(data.result!=="success" || data.base_code!=="USD" || !validRates(data.rates)) throw Error();
        const rates={};
        for(const key of Object.keys(offlineRates)) rates[key]=data.rates[key];
        const saved={rates,date:data.time_last_update_unix*1000,next:data.time_next_update_unix*1000};
        localStorage.setItem(rateKey,JSON.stringify(saved));
        return saved;
      }catch{ return {...cached,unavailable:true}; }
      finally{ fetchingRates=null; }
    })();
  }
  return fetchingRates;
}
function quote(code,table){
  if(code==="GOLD") return {code,rate:1};
  return {code,rate:table.rates[code],rates:table.rates,date:table.date};
}
function rateText(money){
  if(money.code==="GOLD") return "В старых мирах расчёты ведутся в золотых монетах.";
  const stamp=money.date?new Date(money.date).toLocaleDateString("ru-RU"):"ориентировочно, без сети";
  const rates=money.rates;
  return `1 $ = ${rates.EUR} € = ${rates.RUB} ₽ = ${rates.UAH} ₴ · ${stamp}`;
}
const attribution='<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a>';
let startMoney=activeMoney;
let manualCurrency=false;
async function updateStartingCurrency(){
  const code=$("inCurrency").value;
  const preview=$("startRates");
  const btn=$("btnStartGame");
  btn.disabled=code!=="GOLD";
  preview.textContent="Загружаю курс…";
  const table=code==="GOLD"?null:await latestRates();
  if($("inCurrency").value!==code) return;
  startMoney=quote(code,table);
  preview.textContent=rateText(startMoney)+" Начальная сумма · "+resolvedStartGold()+" "+symbols[code];
  if(table) preview.insertAdjacentHTML("beforeend"," · "+attribution);
  btn.disabled=false;
}
function genreCurrency(){
  if(manualCurrency) return;
  const era=$("inEra").value;
  const modern=era?["future","modern","century20"].includes(era):["cyberpunk","adventure"].includes($("inGenre").value);
  $("inCurrency").value=campaign?.currency || (modern?"USD":"GOLD");
  updateStartingCurrency();
}
function initCurrency(){
  currencyOptions($("inCurrency"),"GOLD");
  $("inCurrency").onchange=()=>{
    manualCurrency=true;
    updateStartingCurrency();
  };
  $("inGenre").addEventListener("change",genreCurrency);
  $("btnNew").addEventListener("click",updateStartingCurrency);
  genreCurrency();
}
function currencyPanel(body,s){
  const box=document.createElement("details");
  box.className="occupation";
  box.innerHTML=`<summary>Валюта · ${currencyNames[activeMoney.code]}</summary>
    <label>Валюта партии<select id="currency"></select></label>
    <p class="hint" id="rates"></p>
    <p class="hint">Игровое соотношение · 1 золотая монета = 1 $. Курс фиксируется для партии. Уже записанные события сохраняют исходные суммы.</p>
    <button class="btn small" id="applyCurrency">Применить и обновить курс</button>`;
  body.append(box);
  const select=$("currency");
  currencyOptions(select,activeMoney.code);
  const preview=()=>{
    const money=select.value===activeMoney.code?activeMoney:quote(select.value,cacheRates());
    $("rates").textContent=rateText(money);
    if(money.code!=="GOLD") $("rates").insertAdjacentHTML("beforeend"," · "+attribution);
  };
  preview();
  select.onchange=preview;
  $("applyCurrency").onclick=async e=>{
    const button=e.currentTarget, code=select.value;
    button.disabled=select.disabled=true;
    button.textContent="Обновляю…";
    const table=code==="GOLD"?null:await latestRates();
    if(!box.isConnected || currentSaveId!==s.id) return;
    if(table?.unavailable && !table.date && activeMoney.date){
      table.rates=activeMoney.rates;
      table.date=activeMoney.date;
    }
    s.currency=quote(code,table);
    activeMoney=s.currency;
    recordEvent(s,"Валюта · "+currencyNames[code]+". "+rateText(activeMoney));
    openFinance();
    document.querySelector("#ovBody details.currencyBox").open=true;
    if(table?.unavailable) $("rates").append(" Сеть недоступна. Используется сохранённый или примерный курс.");
  };
  box.classList.add("currencyBox");
}
function moneyInputs(form){
  for(const input of form.querySelectorAll('input[type="number"]')){
    input.step="0.01";
    if(input.min==="1") input.min="0.01";
  }
}
