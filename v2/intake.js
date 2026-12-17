// Match whole words (including Russian case endings) and keep one effect table
// for both the inventory button and the acting hero's turn.
const foodItem=(sat,hp=1)=>({kind:"food",icon:"🍞",sat,hp});
const drinkItem=(sat=0,thirst=30)=>({kind:"drink",icon:"🥤",sat,thirst});
const alcoholItem={kind:"alcohol",icon:"🍺",sat:2,thirst:10,drunk:25};
const supplies=[
  ["heal",/зель[ея] лечения|стимулятор[аы]?/,{kind:"heal",icon:"✚",hp:8}],
  ["water",/вод(?:а|у|ы|ой|ою|е|ичк[ауи])|минералк[ауи]/,drinkItem()],
  ["tea",/ча[йяю]|чаем/,drinkItem()],
  ["coffee",/кофе|эспрессо|капучино|латте/,drinkItem()],
  ["juice",/сок[ау]?|соком/,drinkItem()],
  ["kvass",/квас[ау]?/,drinkItem()],
  ["milk",/молок[оау]|молоком/,drinkItem(10,25)],
  ["beer",/пив[оау]|пивом/,alcoholItem],
  ["ale",/эл[ьяю]|элем/,alcoholItem],
  ["wine",/вин[оау]|вином/,alcoholItem],
  ["vodka",/водк[ауи]/,alcoholItem],
  ["brandy",/бренди/,alcoholItem],
  ["rum",/ром[ау]?/,alcoholItem],
  ["whiskey",/виски/,alcoholItem],
  ["tequila",/текил[ауы]/,alcoholItem],
  ["gin",/джин[ау]?/,alcoholItem],
  ["bread",/хлеб[ау]?|хлебом|хлебец/,foodItem(15)],
  ["bun",/булк[ауи]/,foodItem(15)],
  ["cheese",/сыр[ау]?|сыром/,foodItem(12)],
  ["apple",/яблок[оаиу]?|яблоком/,foodItem(8)],
  ["meat",/мяс[оау]|мясом|стейк[аи]?/,foodItem(30,3)],
  ["egg",/яйц[оау]|яиц|яйцом/,foodItem(10)],
  ["dinner",/ужин[ау]?/,foodItem(45,4)],
  ["honey",/мед[ау]?|медом/,foodItem(8)],
  ["ration",/сухпа[её]к|сухпайк[аиу]|паек|пайк[аиу]/,foodItem(12)],
  ["soup",/суп[ау]?|супом|борщ[ау]?/,foodItem(12)],
  ["porridge",/каш[ауи]|кашей/,foodItem(12)],
  ["pie",/пирог[аиу]?|пирожок|пирожк[аиу]/,foodItem(12)],
  ["fish",/рыб[ауые]|рыбой/,foodItem(12)],
  ["sandwich",/бутерброд[аыу]?|сэндвич[аи]?/,foodItem(12)],
  ["sausage",/колбас[ауы]/,foodItem(12)],
  ["ham",/окорок[ау]?/,foodItem(12)],
  ["curd",/творог[ау]?/,foodItem(12)],
  ["cream",/сметан[ауы]/,foodItem(12)],
  ["butter",/масл[оа]/,foodItem(12)],
  ["flatbread",/лепешк[ауи]/,foodItem(12)],
  ["nuts",/орех[аи]?|орехов/,foodItem(12)],
  ["rusks",/сухар[ьи]|сухарей/,foodItem(12)],
  ["snack",/ед[ауые]|едой/,foodItem(12)]
].map(([id,words,effect])=>({
  ...effect,id,pattern:new RegExp("(?:^|[^\\p{L}\\p{N}])(?:"+words.source+")(?![\\p{L}\\p{N}])","u")
}));
function intakeWords(text){
  return String(text||"").toLowerCase().replace(/ё/g,"е").replace(/\s+/g," ").trim();
}
function consumableFor(name){
  const n=intakeWords(name);
  if(/^(?:пуст|без |рецепт|муляж|рисунок|картина|бутылка из-под|моторное масло|машинное масло)|(?:^|\s)(?:для|из-под|без)\s/.test(n)) return null;
  return supplies.find(c=>c.pattern.test(n))||null;
}
function consumeEffects(sh,c,applyHp=true){
  const parts=replenishNeeds(sh,c.sat,c.thirst);
  if(c.id==="coffee"&&sh.life&&lifeOn("energy")&&lifeOn("coffee")){
    sh.life.coffee=120;
    parts.push("Бодрость на 2 ч");
  }
  if(applyHp && c.hp && (c.kind==="heal"||settings.mechSatiety!==false)){
    const gain=Math.min(sh.maxHp-sh.hp,c.hp);
    if(gain>0){sh.hp+=gain;parts.push("HP +"+gain);}
  }
  if(c.drunk && settings.mechDrunk!==false){
    const gain=Math.min(100-sh.drunk,c.drunk);
    sh.drunk+=gain;
    if(gain>0) parts.push("опьянение +"+gain);
    if(sh.drunk>=100){sh.hp=0;parts.push("☠ Алкогольное отравление");}
    else parts.push("Стадия опьянения · "+drunkStageName(sh.drunk));
  }
  return parts;
}
function intakeRules(){
  return `
Только за реально съеденное и выпитое действующим героем верни state.intake, например {"food":"meal","drink":true,"foodItem":"Хлеб","drinkItem":"Вода из ключа"}. Для перекуса food="snack". Если сорвалось, food=false или drink=false. Для угощения или еды вне рюкзака вместо названия предмета укажи "external" в соответствующем поле Item. Не расходуй отсутствующие запасы. Расход, лечение и шкалы за еду и питьё игра применит сама. Не дублируй их в removeItem и hp. Покупки, планы, чужие действия и прошлые события инвентаря не учитывай.`;
}
function unquotedScene(text){
  return String(text||"").replace(/«[^»]*»|"[^"]*"|“[^”]*”|^[ \t]*[—–-].*$/gm," ").toLowerCase().replace(/ё/g,"е");
}
function describedIntake(text,narrator){
  const actions={};
  for(const sentence of unquotedScene(text).match(/[^.!?;\n]+[.!?;]?/g)||[]){
    if(sentence.endsWith("?")||/^(?:если |когда бы |вчера |раньше )/.test(sentence.trim())) continue;
    let hero=!narrator;
    for(let part of sentence.replace(/[.!;]$/,"").split(/,\s*|\s+(?:и|затем|потом|после чего|а также)\s+/)){
      part=part.trim().replace(/^!\s*/,"");
      if(/^(?:ты|вы)\s/.test(part)||(!narrator&&/^(?:я|мы)\s/.test(part))) hero=true;
      if(!hero) continue;
      const a=part.replace(/^(?:ты|вы|я|мы)\s+/,"").replace(/^(?:сначала|потом|затем|наконец|немного|быстро|спокойно|на завтрак|на обед|на ужин)\s+/,"");
      const meal=/^(?:по)?(?:завтрака|обеда|ужина)(?:л[аи]?|ю|ем|ешь|ете|ть|й)(?:\s|$)/.test(a);
      const eat=/^(?:ем|ешь|едим|едите|ел[аи]?|поел[аи]?|съел[аи]?|(?:съ|до)еда(?:ю|ешь|ете|ем)|съесть|поесть|перекусил[аи]?|перекусить|перекусыва(?:ю|ешь)|кушаю|покушал[аи]?)(?:\s|$)/.test(a);
      const drink=/^(?:пью|пьешь|пьем|пьете|пил[аи]?|выпил[аи]?|попил[аи]?|выпиваю|выпиваешь|выпить|попить|запиваю|запил[аи]?|напился|напилась|утоляю жажду|делаю глоток|делаешь глоток)(?:\s|$)/.test(a);
      if(!meal&&!eat&&!drink){
        hero=/^(?:иду|захожу|сажусь|сел|села|беру|берешь|заказываю|покупаю|купил[аи]?|открываю|готовлю|приготовил[аи]?|достаю|достаешь)\s/.test(a);
        continue;
      }
      if(/(?:^|\s)(?:бы|если|завтра)(?:\s|$)/.test(a)) continue;
      const key=drink?"drink":"food";
      const container=drink&&/из (?:фляг|бурдюк|бутылк)/.test(a);
      const item=meal?null:consumableFor(a)||(container?consumableFor("вода"):null);
      if(item && (item.kind==="food")===drink) continue;
      if(!item && /зель|лекарств|таблет|яд(?:\s|$)|взгляд/.test(a)) continue;
      actions[key]={item,amount:meal?35:a.startsWith("перекус")?12:30,words:a};
    }
  }
  return actions;
}
function intakeDenied(scene,key){
  const t=unquotedScene(scene).replace(/не (?:смог[лаи]*|успел[аи]?|получилось|удалось|стал[аи]?|вышло)\s+/g,"не ");
  if(key==="drink") return /не (?:пью|пил|пьеш|выпи|попи|пить|напит|напил|сдела[лт]\S* (?:ни )?глот)|ни (?:одного )?глотка|(?:фляг|бутылк|бурдюк|стакан|кружк)\S* (?:оказал\S* |уже |был[аи]? |совсем ){0,3}пуст|(?:вод[аы]|напиток) (?:нет|не осталось|законч|кончил)|нет воды/.test(t);
  return /не (?:ел(?:[аи]?\s|[аи]?$)|ем(?:\s|$)|ешь|поел|съел|поесть|съесть|позавтрака|пообеда|поужина|перекуси|притронул)|ни (?:одного )?кусочка|(?:еда|хлеб|пища) (?:законч|кончил)|(?:нет еды|еды нет|тарелка пуста)/.test(t);
}
// Reserve portions before applying arbitrary state deltas. Matching removeItem
// describes the same unit, including when an action failed or two copies exist.
function reserveIntake(s,text,scene){
  const state=scene.state||{};
  const reported=state.intake||{};
  const input=describedIntake(text,false), outcome=describedIntake(scene.narration,true);
  const bag=s.sheet.inventory;
  const parts=[];
  const context=unquotedScene(text+" "+scene.narration);
  const hosted=/угощ|угост|подал[аи]? |подали |(?:в |из )(?:таверн|трактир|кафе|ресторан|столов|гостях)|заказал[аи]? |заказываю |дома(?:\s|[.,!]|$)/.test(context);
  for(const key of ["food","drink"]){
    const drink=key==="drink", signal=reported[key];
    const named=clean(reported[key+"Item"],60);
    const action=input[key]||outcome[key];
    const matches=c=>c&&(drink?c.kind!=="food":c.kind==="food");
    const removedName=state.removeItem;
    const removal=consumableFor(removedName);
    const removed=matches(removal)?removal:null;
    const supplied=consumableFor(named);
    const item=(matches(supplied)&&supplied)||input[key]?.item||outcome[key]?.item||removed;
    const confirmed=signal===true||(!drink&&["snack","meal"].includes(signal));
    if(!action&&!confirmed&&!named && !(signal===false&&removed)) continue;
    if(removed && (!item||removed.id===item.id)) delete state.removeItem;
    if(signal===false||intakeDenied(scene.narration,key)||s.sheet.hp<=0) continue;
    if(!item&&action&&bag.some(n=>n&&action.words.includes(intakeWords(n))&&!consumableFor(n))) continue;
    const personal=/из (?:сво|мо|рюкзак|сумк|инвентар|запас|фляг|бутылк|бурдюк)|(?:сво[йюие]|мой|мою) /.test(action?.words||"");
    const spring=drink&&/из (?:родник|фонтан|ручь|реки|колодц|ключа|кран)/.test(context);
    const external=named==="external"||(!personal&&!named&&!removed&&(hosted||spring));
    if(item&&!external){
      const options=bag.filter(n=>consumableFor(n)?.id===item.id);
      const n=options.find(n=>sameName(n,named||removedName))||
        options.find(n=>intakeWords(action?.words).includes(intakeWords(n)))||options[0];
      if(n){
        bag.splice(bag.indexOf(n),1);
        parts.push({item,name:n});
        continue;
      }
      // Plain drinking water can come from the scene. A named portion cannot
      // be consumed again just because the narrator repeats the last action.
      if(item.id!=="water"||named||personal){
        parts.push({missing:drink?"В рюкзаке нет такого напитка":"В рюкзаке нет такой еды"});
        continue;
      }
    }
    const sat=signal==="snack"?12:signal==="meal"?35:action?.amount||30;
    parts.push({item:item||(drink?drinkItem():foodItem(sat,0))});
  }
  return parts;
}
function applySceneIntake(s,parts,priorHp){
  const sh=s.sheet, before=sh.hp, notes=[];
  for(const part of parts){
    if(part.missing){notes.push(part.missing);continue;}
    if(!sh.hp) break;
    if(part.name) notes.push(part.name+" −1");
    notes.push(...consumeEffects(sh,part.item,before<=priorHp));
  }
  if(before>0&&!sh.hp) s.stats.deaths=(s.stats.deaths||0)+1;
  if(notes.length) s.messages.push({r:"s",t:s.char.name+" · "+notes.join(", ")});
}
