// One foreground request per game. Stop only the network operation. The pending
// plan (including its roll) remains on disk until a complete reply is committed.
function beginWait(bubble){
  const control=new AbortController(),start=performance.now();
  const line=$("requestProgress"),label=$("requestStatus"),stop=$("stopRequest");
  let last=start,stage="Ожидаем ответ",preview="",frame,first=null,timeout=false,finished=false;
  const elapsed=()=>Math.floor((performance.now()-start)/1000);
  function update(){
    const sec=elapsed();
    const slow=performance.now()-last>15000;
    label.textContent=(slow?"Модель пока не отвечает":stage)+" · "+sec+" с";
    if(performance.now()-last>=90000&&!control.signal.aborted){
      timeout=true;control.abort();
    }
  }
  line.hidden=false;
  stop.disabled=false;
  stop.onclick=()=>{stop.disabled=true;control.abort();};
  update();
  const timer=setInterval(update,1000);
  function paint(){
    frame=0;
    if(finished) return;
    const snippet=sceneText(cleanStoryText(extractNarrationPreview(preview)));
    if(!snippet||bubble.textContent===snippet) return;
    if(first===null){
      first=Math.round(performance.now()-start);
      stage="Ведущий пишет";update();
      bubble.classList.remove("thinking");
    }
    const log=$("log"),follow=log.scrollHeight-log.scrollTop-log.clientHeight<65;
    bubble.textContent=snippet;
    if(follow) log.scrollTop=log.scrollHeight;
  }
  return {
    signal:control.signal,
    report(text){
      last=performance.now();
      preview=text;
      if(!frame) frame=requestAnimationFrame(paint);
    },
    retry(){stage="Сокращаем запрос";last=performance.now();update();},
    error(){return timeout?"90 секунд без ответа. Ход сохранён. Можно сменить модель и повторить запрос.":"Ожидание остановлено. Ход сохранён. Можешь повторить запрос или отменить ход.";},
    end(){
      finished=true;
      clearInterval(timer);
      if(frame) cancelAnimationFrame(frame);
      stop.onclick=null;
      line.hidden=true;
    }
  };
}

// Stop at the provider's terminal event even if its HTTP stream stays open.
// Handle UTF-8 split across chunks, a missing final newline, and JSON fallback.
async function readSSE(res,onJson){
  const ct=res.headers.get("content-type")||"";
  if(!res.body||ct.includes("application/json")){
    const payload=await res.json();
    if(payload.error) throw Error(payload.error.message||"Модель вернула ошибку.");
    onJson(payload);
    return;
  }
  const reader=res.body.getReader(),dec=new TextDecoder();
  let buf="";
  function consume(line){
    if(!line.startsWith("data:")) return false;
    const data=line.slice(5).trim();
    if(data==="[DONE]") return true;
    if(!data) return false;
    let j;
    try{j=JSON.parse(data);}catch{return false;}
    if(j.error) throw Error(j.error.message||"Ошибка потока ответа.");
    onJson(j);
    return j.type==="message_stop";
  }
  try{
    for(;;){
      const {done,value}=await reader.read();
      buf+=dec.decode(value,{stream:!done});
      const lines=buf.split("\n");
      buf=done?"":lines.pop();
      for(const line of lines) if(consume(line.trim())) return;
      if(done) return;
    }
  }finally{
    reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
