// Public notes are distinct from the narrator's unrevealed secrets.
function memorySelection(s,action,small,lead){
  const {pins,facts,secrets}=storyRecords(s);
  const ignored=new Set(memoryTerms("что как когда мне я она он они это его вам тебя потом теперь снова после перед здесь было очень говорю спрашиваю хочу только"));
  const terms=new Set(memoryTerms(action).filter(t=>!ignored.has(t)));
  const last=s.messages.findLast(m=>m.r==="g")?.t||"";
  const local=new Set(memoryTerms((s.location||"")+" "+last.slice(-210)).filter(t=>!ignored.has(t)));
  const names=new Set();
  if(settings.mechNPC!==false) for(const n of s.npcs){
    if(mentionsContact(action,n.name)||n===lead) for(const t of memoryTerms(n.name)) names.add(t);
  }
  function score(text){
    let points=0;
    for(const t of new Set(memoryTerms(text))){
      if(names.has(t)) points+=10;
      if(terms.has(t)) points+=4;
      else if(local.has(t)) points++;
    }
    return points;
  }
  function pick(rows,size,count){
    const sorted=rows.map((r,i)=>({...r,order:r.index??i,weight:score(r.text)}))
      .sort((a,b)=>b.weight-a.weight||b.order-a.order);
    const items=[];
    for(const r of sorted){
      const item=excerpt(r.text,size);
      if(item&&!items.includes(item)) items.push(item);
      if(items.length>=count) break;
    }
    return items.join(" | ");
  }
  const old=[];
  // Look beyond the verbatim tail even when summaries are off. Search only
  // visible prose, not technical JSON, and never return private notes here.
  if(names.size||terms.size>=2){
    const stems=[...names,...terms];
    for(let i=s.messages.length-6;i>=0;i--){
      const m=s.messages[i];
      if(!m.t||m.pinned||m.r==="s") continue;
      // Most old scenes don't mention the subject. Avoid tokenizing those.
      const lower=m.t.toLowerCase().replace(/ё/g,"е");
      if(stems.length<30&&!stems.some(t=>lower.includes(t))) continue;
      const words=memoryTerms(lower);
      const name=words.find(t=>names.has(t));
      const matches=new Set(words.filter(t=>terms.has(t)));
      if(!name&&matches.size<2) continue;
      const pos=lower.indexOf(name||matches.values().next().value);
      old.push({index:i,text:(m.r==="u"?"Игрок · ":"Сцена · ")+m.t.slice(Math.max(0,pos-65),pos+155)});
      if(old.length>=60) break;
    }
  }
  const contacts=settings.mechNPC===false?[]:contactContext(s,action,small,lead,true);
  const personal=(s.storyNotes||[]).map(m=>({text:factLabels[m.key]+" · "+m.text}));
  return {score,npc:contacts[0],others:contacts.slice(1).join("\n"),
    manual:pick([...personal,...facts.filter(r=>r.fixed)],small?180:300,5),
    pins:pick(pins,small?175:450,4),
    facts:pick(facts.filter(r=>!r.fixed),small?155:260,6),
    secrets:pick(Array.from(secrets,([key,text])=>({text:key+" · "+text})),260,4),
    history:pick(old,220,small?2:4)};
}

// A local extract at a turn boundary needs no provider request. Keep the
// original transcript and previous imported summary intact for undo/export.
function updateRecap(s){
  if(!settings.summarize) return;
  const threshold=Math.min(200,Math.max(8,Number(settings.summThreshold)||30));
  const keep=Math.min(10,Math.floor(threshold/2));
  let cut=0,n=0;
  for(let i=s.messages.length-1;i>=s.contextStart;i--){
    if(s.messages[i].r!=="u") continue;
    if(++n===keep) cut=i;
    if(n>threshold) break;
  }
  if(n<=threshold||cut<=s.contextStart) return;
  const bits=[];
  for(let i=s.contextStart;i<cut;i++){
    const m=s.messages[i];
    if(m.r==="u"||m.local||m.trial){
      bits.push(excerpt(m.t,105));
    }else if(m.r==="g"&&bits.length){
      const sentence=m.t.trim().split(/(?<=[.!?»])\s+/).at(-1);
      bits[bits.length-1]+=" → "+excerpt(sentence,105);
    }
  }
  s.recap=[...(s.recap||[]),...bits].slice(-9);
  s.contextStart=cut;
}
function editStoryNote(s,entry){
  openOverlay(entry?"Исправить факт":"Новый факт");
  const body=$("ovBody"),form=document.createElement("form");
  form.className="memoEdit";
  body.append(form);
  const key=lifeField(form,"category","Раздел",entry?.key||"story","",factLabels);
  key.disabled=entry?.index!=null;
  const label=document.createElement("label"),text=document.createElement("textarea");
  label.textContent="Что должен помнить ведущий";
  text.rows=4;text.maxLength=300;text.required=true;
  text.value=entry?.value||"";
  text.placeholder="Елена обиделась после воскресной ссоры. О письме знает только она.";
  label.append(text);form.append(label);
  const hint=document.createElement("p");
  hint.className="hint";
  hint.textContent="Поправки получают приоритет при подборе памяти. Запись меняет справку для ведущего. Текст сцен, деньги и параметры героя останутся прежними.";
  form.append(hint);
  function apply(remove){
    const active=curSave();
    if(busy||!active||active.pending||active.id!==s.id||active.revision!==s.revision){
      alert("Партия изменилась. Открой память ещё раз.");
      return openStoryMemory();
    }
    if(entry?.index!=null){
      const memo=active.messages[entry.index].memory;
      if(remove) delete memo[entry.key];
      else{
        memo[entry.key]=text.value.trim();
        memo.corrected??={};
        memo.corrected[entry.key]=true;
      }
    }else{
      const notes=active.storyNotes??=[];
      if(remove) active.storyNotes=notes.filter(m=>m.id!==entry.id);
      else{
        const note={id:entry?.id||uid(),key:key.value,text:text.value.trim()};
        if(entry) Object.assign(notes.find(m=>m.id===entry.id),note);
        else notes.push(note);
      }
    }
    active.updatedAt=Date.now();
    putSave(active);
    openStoryMemory();
  }
  const save=makeButton(form,"Сохранить",()=>{},"btn warn");
  save.type="submit";
  form.onsubmit=e=>{e.preventDefault();if(text.value.trim()) apply(false);};
  if(entry) makeButton(form,"Удалить",()=>{if(confirm("Удалить этот факт из памяти ведущего?")) apply(true);});
  makeButton(form,"Назад",openStoryMemory);
  text.focus();
}
function openStoryMemory(){
  const s=curSave(),{pins,facts}=storyRecords(s);
  openOverlay("Память ведущего");
  const body=$("ovBody");
  const notes=(s.storyNotes||[]).map(m=>({id:m.id,key:m.key,text:factLabels[m.key]+" · "+m.text,value:m.text}));
  const editable=!busy&&!s.pending;
  body.innerHTML='<p class="hint">★ закрепляет сцену. Ведущий получает факты, связанные с текущим действием, героями и местом. Записи можно уточнить вручную.</p>';
  if(editable) makeButton(body,"＋ Добавить факт",()=>editStoryNote(s),"btn warn");
  const search=document.createElement("input");
  search.type="search";search.placeholder="Найти имя, место или событие";
  search.setAttribute("aria-label","Поиск в памяти");search.className="memoSearch";
  body.append(search);
  const filter=lifeField(body,"filter","Раздел","","",{"":"Вся память",...factLabels});
  const results=document.createElement("div");
  body.append(results);
  function show(){
    results.replaceChildren();
    function section(label,rows,pinned=false){
      const visible=rows.filter(r=>(!filter.value||r.key===filter.value)&&r.text.toLowerCase().includes(search.value.trim().toLowerCase()));
      if(!visible.length) return;
      const h=document.createElement("h3");
      h.textContent=label+" · "+visible.length;
      results.append(h);
      for(const entry of visible.reverse()){
        const row=document.createElement("div");
        row.className="memoryRow";
        if(pinned) pinControl(row,s.messages[entry.index],entry.index);
        if(entry.index!=null){
          const jump=makeButton(row,entry.text,()=>{
            closeOverlay();
            $("log").querySelector('[data-story-index="'+entry.index+'"]')?.scrollIntoView({block:"center"});
          },"memoryJump");
          jump.title="Перейти к сцене";
        }else{
          const span=document.createElement("span");span.textContent=entry.text;row.append(span);
        }
        if(!pinned&&editable) makeButton(row,"Изменить",()=>editStoryNote(s,entry));
        results.append(row);
      }
    }
    section("Мои записи",notes);
    section("Закреплено",pins,true);
    section("События и факты",facts);
    if(!results.childElementCount) results.textContent="Подходящих записей пока нет.";
  }
  filter.onchange=search.oninput=show;
  show();
  if(s.summary) lifeCard(body,"Краткая история",s.summary);
  if(s.recap?.length) lifeCard(body,"Из ранних ходов",s.recap.join("\n"));
}
