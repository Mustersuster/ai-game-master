// Only the contents of individual saves go to Drive. Never export browser storage.
function cloudJSON(save){
  if(!save?.char||typeof save.char!=="object"||!Array.isArray(save.messages)||!save.id) throw Error("save");
  return JSON.stringify(save,(key,value)=>/^(api[_-]?keys?|providerProfiles|authorization|access[_-]?token|refresh[_-]?token|client_secret|password|__proto__|constructor|prototype)$/i.test(key)?undefined:value);
}
async function cloudHash(text){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
function cloudCandidates(current,classic){
  const saves=Object.values(current);
  return [...saves.map(save=>({save,version:"v2"})),
    ...Object.values(classic).filter(old=>old?.char&&Array.isArray(old.messages)&&
      !saves.some(s=>s.copiedFrom===old.id&&s.originalDate===old.updatedAt))
      .map(save=>({save,version:"v1"}))];
}
function initCloud(clientId){
  const scope="https://www.googleapis.com/auth/drive.appdata";
  const root="https://www.googleapis.com/drive/v3/";
  const login=$("googleLogin"),logout=$("googleLogout"),status=$("cloudStatus"),
    account=$("cloudAccount"),library=$("cloudLibrary"),list=$("cloudFiles"),
    backup=$("cloudBackup"),reload=$("cloudReload");
  let session=null,epoch=0,pending=false,expiry;
  $("cloudPanel").hidden=false;
  function note(text){status.textContent=text;}
  function lock(value){
    pending=value;
    login.disabled=backup.disabled=reload.disabled=value;
    list.querySelectorAll("button").forEach(b=>b.disabled=value);
  }
  function reset(message="Войди, чтобы скопировать партии на Google Диск или восстановить их на этом устройстве."){
    epoch++;
    clearTimeout(expiry);
    session?.abort.abort();
    session=null;
    account.textContent="Google Диск";
    login.hidden=false;
    logout.hidden=library.hidden=true;
    library.open=false;
    list.replaceChildren();
    lock(false);
    note(message);
  }
  reset();
  logout.onclick=()=>reset("Выход выполнен. Местные партии остались в браузере.");
  async function request(s,url,options={}){
    if(s!==session) throw Error("expired");
    const abort=new AbortController(),cancel=()=>abort.abort();
    s.abort.signal.addEventListener("abort",cancel);
    const timer=setTimeout(cancel,60000);
    try{
      const r=await fetch(url,{...options,signal:abort.signal,cache:"no-store",credentials:"omit",
        headers:{...options.headers,Authorization:"Bearer "+s.token}});
      if(!r.ok) throw Error(String(r.status));
      const data=await r.json();
      if(s!==session) throw Error("expired");
      return data;
    }finally{
      clearTimeout(timer);
      s.abort.signal.removeEventListener("abort",cancel);
    }
  }
  async function run(task){
    const s=session;
    if(!s||pending) return;
    lock(true);
    try{await task(s);}
    catch(e){
      if(session!==s) return;
      if(e.message==="401") reset("Сеанс истёк. Войди снова.");
      else {
        if(!s.label) reset();
        note(({"403":"Нет доступа. Проверь разрешение Google Диска и включение Drive API.",
        "429":"Достигнут лимит Google. Попробуй позже.",save:"Копия повреждена или имеет неизвестный формат.",
        large:"Копия превышает 5 МБ. Используй экспорт JSON.",identity:"Не удалось определить аккаунт Google."})[e.message]||
        "Операция прервана. Обнови список и повтори. Местные партии сохранены.");
      }
    }finally{if(session===s) lock(false);}
  }
  async function restore(s,file){
    note("Загружаем копию…");
    const data=await request(s,root+"files/"+encodeURIComponent(file.id)+"?alt=media");
    const json=cloudJSON(data);
    if(await cloudHash(json)!==file.appProperties.hash) throw Error("save");
    if(session!==s) return;
    const old=JSON.parse(json);
    const copy=prepareSave({...old,id:uid(),updatedAt:Date.now()});
    if(file.appProperties.version==="v1"){
      copy.copiedFrom=old.id;
      copy.originalDate=old.updatedAt;
    }
    localStorage.setItem("aigm_cloud_v2_"+copy.id,s.owner);
    putSave(copy);
    const restored=await cloudHash(cloudJSON(copy));
    localStorage.setItem("aigm_restore_"+copy.id,restored+":"+file.appProperties.hash);
    renderHome();
    if(session!==s) return;
    note("Создана отдельная местная партия «"+copy.char.name+"». Прежние версии сохранены.");
  }
  async function refresh(s){
    let page="",files=[];
    do{
      const q=new URLSearchParams({spaces:"appDataFolder",q:"trashed = false and appProperties has { key='game' and value='aigm2' }",
        fields:"nextPageToken,files(id,name,createdTime,appProperties)",orderBy:"createdTime desc",pageSize:"100"});
      if(page) q.set("pageToken",page);
      const data=await request(s,root+"files?"+q);
      files.push(...(data.files||[]));
      page=data.nextPageToken;
    }while(page);
    s.hashes=new Set(files.map(f=>f.appProperties.hash));
    list.replaceChildren();
    for(const file of files){
      const row=document.createElement("article"),title=document.createElement("span");
      title.textContent=file.name+" · "+fmtDate(Date.parse(file.createdTime));
      row.append(title);
      makeButton(row,"Восстановить копию",()=>run(active=>restore(active,file)));
      list.append(row);
    }
    note("Копий на Диске — "+files.length+". Изменения в игре сохраняются локально.");
  }
  async function migrate(s,initial=false){
    const classic=JSON.parse(localStorage.getItem("aigm_saves_v1")||"{}");
    const queue=[];
    for(const {save,version} of cloudCandidates(loadAllSaves(),classic)){
      const link="aigm_cloud_"+version+"_"+save.id,owner=localStorage.getItem(link);
      if(owner&&owner!==s.owner) continue;
      const json=cloudJSON(save),hash=await cloudHash(json);
      const [restored,source]=(localStorage.getItem("aigm_restore_"+save.id)||"").split(":");
      if(s.hashes.has(hash)||(version==="v2"&&owner===s.owner&&restored===hash&&s.hashes.has(source))) continue;
      queue.push({link,json,hash,version,name:String(save.char.name||"Герой").slice(0,64)});
    }
    if(session!==s) return;
    if(!queue.length){
      if(!initial) note("Новых партий для этого аккаунта нет. Копии других аккаунтов пропущены.");
      return;
    }
    const names=queue.slice(0,8).map(m=>m.name).join(", ")+(queue.length>8?"…":"");
    if(!confirm("Скопировать партии ("+queue.length+") на Google Диск аккаунта "+s.label+"?\n"+names+
      "\nВ копии войдут история, заметки и тайны. Проверь, что это твои партии. Местные оригиналы останутся.")) return;
    let count=0;
    for(const item of queue){
      note("Копируем "+(count+1)+" из "+queue.length+"…");
      const boundary="aigm_"+crypto.randomUUID();
      const meta={name:item.name+(item.version==="v1"?" · классика":"")+" · "+item.hash.slice(0,6),
        parents:["appDataFolder"],appProperties:{game:"aigm2",version:item.version,hash:item.hash}};
      const part="\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n";
      const body=new Blob(["--",boundary,part,JSON.stringify(meta),"\r\n--",boundary,part,item.json,"\r\n--",boundary,"--\r\n"]);
      if(body.size>5000000) throw Error("large");
      await request(s,"https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
        {method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body});
      s.hashes.add(item.hash);
      localStorage.setItem(item.link,s.owner);
      count++;
    }
    await refresh(s);
    note("Скопировано партий — "+count+". Чтобы сохранить дальнейшие изменения, нажми «Скопировать партии» ещё раз.");
  }
  backup.onclick=()=>run(async s=>{await refresh(s);await migrate(s);});
  reload.onclick=()=>run(refresh);
  const script=document.createElement("script");
  script.src="https://accounts.google.com/gsi/client";
  script.async=true;
  script.onerror=()=>note("Google недоступен. Проверь сеть и обнови страницу.");
  document.head.append(script);
  login.onclick=()=>{
    if(!window.google?.accounts?.oauth2){note("Ждём загрузки Google. Повтори вход через несколько секунд.");return;}
    const id=++epoch;
    lock(true);
    note("Выбери аккаунт в окне Google.");
    function fail(){if(epoch===id) reset("Вход отменён или окно заблокировано. Попробуй снова.");}
    try{
      google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,error_callback:fail,
        callback:token=>{
          if(epoch!==id) return;
          if(!token.access_token||token.error||!google.accounts.oauth2.hasGrantedAllScopes(token,scope)) return fail();
          session={token:token.access_token,abort:new AbortController()};
          expiry=setTimeout(()=>reset("Сеанс истёк. Войди снова."),Math.max(1,(Number(token.expires_in)||3600)-30)*1000);
          lock(false);
          run(async s=>{
            const {user}=await request(s,root+"about?fields=user(emailAddress,permissionId,displayName)");
            if(!user?.permissionId) throw Error("identity");
            s.owner=await cloudHash(user.permissionId);
            if(session!==s) return;
            s.label=user.emailAddress||((user.displayName||"Google")+" · "+s.owner.slice(0,8));
            account.textContent=s.label;
            login.hidden=true;
            logout.hidden=library.hidden=false;
            library.open=true;
            await refresh(s);
            await migrate(s,true);
          });
        }
      }).requestAccessToken({prompt:"select_account"});
    }catch{fail();}
  };
}
