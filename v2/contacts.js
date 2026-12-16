// Only public fields are rendered. Never prefill the editor with a hidden secret.
function draftContactAction(text){
  const box=$("inAction");
  if(box.value.trim()&&!confirm("Заменить набранное действие?")) return;
  closeOverlay();
  box.value=text;
  box.dispatchEvent(new Event("input"));
  box.focus();
}
function renderNpcReply(s,locked){
  const button=$("btnNpcReply"), moment=s.npcMoment;
  const n=moment&&moment.turn===s.stats.turns&&moment.hero===s.char.name&&s.npcs.find(x=>x.id===moment.id);
  button.hidden=!n||settings.mechNPC===false||settings.npcInitiative===false;
  button.disabled=locked;
  if(!n) return;
  button.textContent="Ответить · "+n.name;
  button.title=moment.action;
  button.onclick=()=>draftContactAction("Отвечаю на инициативу персонажа по имени "+n.name+". ");
}
function contactMeters(b){
  return Object.entries(bondLabels).map(([k,label])=>`<div class="bond ${k}">
    <span>${label}</span> <b>${b[k]}</b><i><i style="width:${boundedScore(b[k])}%"></i></i>
  </div>`).join("");
}
function contactFact(parent,label,value){
  if(!value) return;
  const p=document.createElement("p");
  const mark=document.createElement("b");
  mark.textContent=label;
  p.append(mark,document.createTextNode(String(value)));
  parent.append(p);
}
function contactCard(s,n){
  const card=document.createElement("article");
  card.className="contactCard";
  card.innerHTML=`<header><span class="contactAvatar" aria-hidden="true">${esc(Array.from(n.name)[0])}</span>
    <div><strong>${esc(n.name)}</strong><small>${esc(n.role||"Знакомый")}</small></div>
    <span class="attitude ${n.attitude}">${attitudeLabels[n.attitude]}</span></header>
    <div class="bondRow">${contactMeters(contactBond(s,n))}</div>`;
  const facts=document.createElement("div");
  facts.className="contactFacts";
  contactFact(facts,goalLabels[n.goalStatus],n.goal);
  if(n.goalStatus==="active") contactFact(facts,"Следующий шаг",n.nextStep);
  contactFact(facts,"Обещание",n.promise);
  contactFact(facts,"Улика",n.clue);
  for(const entry of n.discoveries) contactFact(facts,"Тайна раскрыта",entry);
  if(!facts.childElementCount) contactFact(facts,"Цель","Пока неизвестна");
  card.append(facts);
  const history=document.createElement("details");
  history.className="contactHistory";
  const summary=document.createElement("summary");
  summary.textContent="Заметки и встречи"+(n.journal.length?" · "+n.journal.length:"");
  history.append(summary);
  contactFact(history,"Инициатива",initiativeLabels[n.initiativeMode]);
  contactFact(history,"Заметка",n.note);
  if(!n.journal.length) contactFact(history,"Последнее событие",n.event);
  for(const entry of n.journal.slice().reverse()) contactFact(history,"Ход "+entry.turn+" · "+entry.hero,entry.text);
  card.append(history);
  const controls=document.createElement("div");
  controls.className="contactButtons";
  card.append(controls);
  npcTraitControls(controls,n);
  makeButton(controls,"Изменить",()=>editContact(n),"iconbtn editContact");
  makeButton(controls,n.clue?"Обсудить улику":n.goal&&n.goalStatus==="active"?"Обсудить цель":"Узнать цель",()=>{
    const topic=n.clue?"об улике «"+n.clue+"»":n.goal&&n.goalStatus==="active"?"о цели «"+n.goal+"»":"о личных планах";
    draftContactAction("Спрашиваю персонажа по имени "+n.name+" "+topic+".");
  },"btn contactTalk");
  return card;
}
function openNPCPanel(){
  const s=curSave();
  if(!s||busy) return;
  openOverlay("Персонажи · "+s.npcs.length);
  const body=$("ovBody");
  body.innerHTML=`<div class="contactsHeading">
    <span>Отношения · <b>${esc(s.char.name)}</b></span>
    <button type="button" class="iconbtn" id="newContact">＋ Создать</button>
  </div>
  <details class="contactHelp"><summary>Как работают отношения</summary>
    <p>У каждого героя свои отношения со знакомыми. Доверие от 65, уважение от 40 и страх ниже 70 дают дружбу. При доверии 30 и ниже знакомый становится врагом. У друзей скидка 15%, у врагов наценка 25%.</p>
    <p>Назови собеседника в действии. Доверие и уважение влияют на убеждение, страх помогает запугать, но мешает договориться. Кнопка разговора подготовит текст, который можно изменить.</p>
    <p>У НПС бывают цели и обещания. Иногда они сами делают первый шаг. В карточке видны только найденные улики и уже раскрытые тайны.</p>
  </details>`;
  const search=document.createElement("input");
  search.type="search";
  search.placeholder="Найти по имени, роли или цели";
  search.setAttribute("aria-label",search.placeholder);
  search.hidden=s.npcs.length<4;
  const list=document.createElement("div");
  list.className="contactList";
  const empty=document.createElement("p");
  empty.className="hint";
  empty.textContent=s.npcs.length?"Никого не нашлось.":"Новые знакомые появятся по сюжету. Можно создать персонажа вручную.";
  empty.hidden=!!s.npcs.length;
  body.append(search,list,empty);
  const sorted=s.npcs.slice().sort((a,b)=>(b.lastTurn||0)-(a.lastTurn||0));
  for(const n of sorted) list.append(contactCard(s,n));
  search.oninput=()=>{
    const q=intakeWords(search.value);
    sorted.forEach((n,i)=>list.children[i].hidden=!intakeWords([n.name,n.role,n.goal].join(" ")).includes(q));
    empty.hidden=!!list.querySelector("article:not([hidden])");
  };
  const form=document.createElement("form");
  form.className="contactForm";
  form.innerHTML=`<h3>Новый персонаж</h3>
    <div class="contactPair"><label>Имя<input required name="name" maxlength="40" placeholder="Имя персонажа"></label>
    <label>Отношение<select name="attitude"><option value="neutral">Нейтрал</option><option value="friend">Друг</option><option value="enemy">Враг</option></select></label></div>
    <label>Роль<input name="role" maxlength="60" placeholder="Роль (торговец, капитан…)"></label>
    <label>Личная цель<input name="goal" maxlength="140" placeholder="Чего хочет персонаж"></label>
    <label>Заметка<input name="note" maxlength="200" placeholder="Заметка (необязательно)"></label>
    <label>Тайна для ведущего<input name="secret" maxlength="200" autocomplete="off" placeholder="Можно оставить ведущему"></label>
    <small>Новый персонаж получит три случайные черты. Их можно изменить в карточке.</small>
    <button type="submit" class="btn warn">＋ Добавить</button>`;
  body.append(form);
  $("newContact").onclick=()=>{
    form.scrollIntoView({block:"start"});
    form.elements.namedItem("name").focus({preventScroll:true});
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const current=curSave();
    const values=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
    if(!values.name) return form.elements.namedItem("name").focus();
    if(current.npcs.some(n=>sameName(n.name,values.name))||sameName(current.char.name,values.name)||sameName(current.partner?.char.name,values.name)) return alert("Это имя уже занято.");
    const n={...values,id:uid(),traits:randomTraits(),lastTurn:current.stats.turns};
    prepareContact(current,n);
    current.npcs.unshift(n);
    recordEvent(current,"Новый знакомый · "+n.name);
    openNPCPanel();
  };
}
function editContact(n){
  const s=curSave(), b=contactBond(s,n);
  openOverlay(n.name+" · Карточка");
  const form=document.createElement("form");
  form.className="contactForm editing";
  form.innerHTML=`<h3>Отношения · ${esc(s.char.name)}</h3>
    ${Object.entries(bondLabels).map(([k,label])=>`<label class="bondAdjust ${k}">${label}
      <output></output><input type="range" min="0" max="100" name="${k}" value="${boundedScore(b[k])}"></label>`).join("")}
    <p class="hint" id="bondPreview"></p>
    <label>Роль<input name="role" maxlength="60"></label>
    <label>Личная цель<input name="goal" maxlength="140"></label>
    <div class="contactPair"><label>Состояние цели<select name="goalStatus"><option value="active">В процессе</option><option value="done">Достигнута</option><option value="failed">Провалена</option></select></label>
    <label>Инициатива<select name="initiativeMode">${Object.entries(initiativeLabels).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label></div>
    <label>Следующий шаг<input name="nextStep" maxlength="140"></label>
    <label>Обещание<input name="promise" maxlength="200"></label>
    <label>Заметка<textarea name="note" rows="2" maxlength="200"></textarea></label>
    <label>Новая тайна для ведущего<input name="secret" maxlength="200" autocomplete="off" placeholder="Оставь пустым, чтобы сохранить прежнюю"></label>
    <div class="contactButtons"><button class="btn warn" type="submit">Сохранить</button></div>`;
  $("ovBody").append(form);
  const field=k=>form.elements.namedItem(k);
  const keys=["role","goal","goalStatus","nextStep","promise","note","initiativeMode"];
  for(const k of keys) field(k).value=n[k]||"";
  const scores=()=>Object.fromEntries(Object.keys(bondLabels).map(k=>[k,Number(field(k).value)]));
  form.oninput=()=>{
    for(const key of Object.keys(bondLabels)) field(key).previousElementSibling.value=field(key).value;
    $("bondPreview").textContent="Отношение · "+attitudeLabels[opinion(scores())];
    field("goalStatus").disabled=!field("goal").value.trim();
    field("nextStep").disabled=field("goalStatus").disabled||field("goalStatus").value!=="active";
  };
  form.oninput();
  form.onsubmit=e=>{
    e.preventDefault();
    const current=curSave(), target=matchContact(current,n);
    if(!target) return openNPCPanel();
    const bond=contactBond(current,target);
    Object.assign(bond,scores());
    target.attitude=opinion(bond);
    for(const k of keys) target[k]=field(k).value.trim();
    if(!target.goal) target.goalStatus="active";
    if(!target.goal||target.goalStatus!=="active") target.nextStep="";
    if(field("secret").value.trim()){
      target.secret=field("secret").value.trim();
      delete target.clue;
    }
    rememberContact(current,target,"Карточка изменена вручную");
    recordEvent(current,"Обновлена карточка · "+target.name);
    refreshGame(current);
    openNPCPanel();
  };
  const buttons=form.querySelector(".contactButtons");
  makeButton(buttons,"Отмена",openNPCPanel);
  makeButton(buttons,"Удалить",()=>{
    if(!confirm("Удалить карточку «"+n.name+"» вместе с историей отношений?")) return;
    const current=curSave(), target=matchContact(current,n);
    current.npcs=current.npcs.filter(x=>x!==target);
    recordEvent(current,"Удалена карточка · "+n.name);
    refreshGame(current);
    openNPCPanel();
  },"iconbtn deleteContact");
}
