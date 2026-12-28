// Home: een persoonlijke, herordenbare startpagina per lokale demo-gebruiker.
const homeKey = "vecta-flows-home-v1";
const homeWidgets = {
  overview: { title: "Mijn dag in één oogopslag", icon: "◉", subtitle: "Openstaande taken die aan jou zijn toegewezen." },
  tasks: { title: "Mijn werk", icon: "✓", subtitle: "Jouw taken uit alle toegankelijke werkruimtes." },
  deadlines: { title: "Deadlines", icon: "◷", subtitle: "Jouw verlopen en komende deadlines binnen 7 dagen." },
  projects: { title: "Mijn borden", icon: "▦", subtitle: "Alle borden die je mag bekijken." },
  attention: { title: "Aandacht nodig", icon: "!", subtitle: "Geblokkeerde of verlopen taken op toegankelijke borden." },
  favorites: { title: "Favorieten", icon: "☆", subtitle: "Je vastgezette borden, direct bereikbaar." },
  mentions: { title: "Mijn meldingen", icon: "@", subtitle: "Laatste ongelezen vermeldingen." },
  notes: { title: "Mijn notities", icon: "✎", subtitle: "Een persoonlijk kladblok, lokaal opgeslagen." },
  status: { title: "Voortgang", icon: "◔", subtitle: "Status van jouw niet-gearchiveerde taken." }
};
const homeDefault = [
  { id: "overview", wide: true }, { id: "tasks", wide: false },
  { id: "deadlines", wide: false }, { id: "projects", wide: true },
  { id: "mentions", wide: false }, { id: "notes", wide: false }
];
let homeMode = true;
let editingHome = false;
let dragHomeId = null;
let homeSettings = {};
let homeReadSnapshot=localStorage.getItem(homeKey);
try {
  const data = JSON.parse(localStorage.getItem(homeKey));
  if (data && typeof data === "object" && !Array.isArray(data)) homeSettings = data;
} catch { /* Start met de standaard Home. */ }

function homeConfig() {
  let config = homeSettings[currentUser];
  if (!config || typeof config !== "object" || Array.isArray(config)) config = {};
  const raw = Array.isArray(config.widgets) ? config.widgets : homeDefault;
  const seen = new Set();
  config.widgets = raw.filter(item => item && Object.hasOwn(homeWidgets, item.id) && !seen.has(item.id) && seen.add(item.id))
    .map(item => {const span=[3,4,6,12].includes(item.span)?item.span:item.wide?12:6;return {id:item.id,wide:span===12,span};});
  config.favorites = Array.isArray(config.favorites) ? [...new Set(config.favorites.filter(id => typeof id === "string"))] : [];
  config.notes = typeof config.notes === "string" ? config.notes.slice(0, 10000) : "";
  homeSettings[currentUser] = config;
  return config;
}
function saveHome() {
  const indicator = document.getElementById("home-save-status");
  try {
    if(localStorage.getItem(homeKey)!==homeReadSnapshot){warnStale();return false;}const next=JSON.stringify(homeSettings);localStorage.setItem(homeKey,next);homeReadSnapshot=next;
    if (indicator) indicator.textContent = "Indeling opgeslagen";
    return true;
  } catch {
    if (indicator) indicator.textContent = "Opslaan niet gelukt; controleer browseropslag.";
    return false;
  }
}
function homeData() {
  const accessible = projects.filter(canSeeProject);
  const all = accessible.flatMap(project => project.tasks.filter(task => !task.archived).map(task => ({ project, task })));
  const mine = all.filter(({ task }) => taskOwners(task).includes(currentUser));
  const open = mine.filter(({ task }) => task.status !== "done");
  function score({ task }) {
    const d = deadlineInfo(task);
    return [d.days === null ? 99999 : d.days, { urgent: 0, high: 1, normal: 2, low: 3 }[task.priority] ?? 4];
  }
  const sorted = rows => [...rows].sort((a,b) => score(a)[0]-score(b)[0] || score(a)[1]-score(b)[1] || a.task.name.localeCompare(b.task.name));
  return { accessible, all, mine, open: sorted(open),
    deadlines: sorted(open.filter(({task}) => task.date && deadlineInfo(task).days <= 7)),
    attention: sorted(all.filter(({task}) => task.status !== "done" && (task.status === "blocked" || deadlineInfo(task).type === "overdue"))) };
}
function goHome() {
  premiumMode = null;
  homeMode = true;
  editingHome = false;
  render();
}
function homeOpenBoard(project, task = null) {
  if (!projects.includes(project) || !canSeeProject(project)) return;
  premiumMode = null;
  homeMode = false;
  editingHome = false;
  activeWorkspaceId = project.workspaceId;
  activeProjectId = project.id;
  workspaceOpenProjectId = project.id;
  workspaceProjectQuery = "";
  document.getElementById("workspace-project-search").value = "";
  expandedWorkspaces.clear();
  expandedWorkspaces.add(activeWorkspaceId);
  expandNavWorkspace(activeWorkspaceId);
  resetWorkspaceFilters();
  if (task?.archived) activeView = "archive";
  render();
  if (task) openTask(task.id);
}
function homeEmpty(parent, text) {
  const box = element("div", "home-empty-state");
  box.append(element("span", "home-empty-icon", "✓"), element("p", "", text));
  parent.appendChild(box);
}
function homeTaskList(parent, rows, empty, max = 8) {
  if (!rows.length) { homeEmpty(parent, empty); return; }
  const list = element("div", "home-task-list");
  rows.slice(0,max).forEach(({project,task}) => {
    const button = actionButton("", () => homeOpenBoard(project, task), "home-task-row");
    const info = element("span", "home-row-info");
    info.append(element("strong", "", task.name), element("small", "", project.name + (taskOwners(task).length ? " · " + taskOwners(task).join(", ") : "")));
    const date = deadlineInfo(task);
    const chip = element("span", "home-deadline home-deadline-" + date.type, date.label);
    button.append(info, chip, element("span", "home-disclosure", "›"));
    list.appendChild(button);
  });
  parent.appendChild(list);
  if (rows.length > max) parent.appendChild(element("small", "home-caption", "Toont " + max + " van " + rows.length + " taken. Open het betreffende bord voor de volledige lijst."));
}
function toggleHomeFavorite(project) {
  const config = homeConfig();
  const i = config.favorites.indexOf(project.id);
  if (i >= 0) config.favorites.splice(i,1);
  else config.favorites.push(project.id);
  saveHome(); renderHome();
}
function homeBoardList(parent, boards, empty) {
  if (!boards.length) { homeEmpty(parent, empty); return; }
  const list = element("div", "home-board-list");
  boards.forEach(project => {
    const tasks = project.tasks.filter(task => !task.archived);
    const done = tasks.filter(task => task.status === "done").length;
    const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0;
    const item = element("div", "home-board-card");
    const top = element("div", "home-board-heading");
    const info = actionButton("", () => homeOpenBoard(project), "home-board-link");
    info.append(element("strong", "", project.name), element("small", "", workspaceName(project.workspaceId)));
    const favorite = homeConfig().favorites.includes(project.id);
    const star = actionButton(favorite ? "★" : "☆", () => toggleHomeFavorite(project), "home-star" + (favorite ? " selected" : ""));
    star.setAttribute("aria-label", (favorite ? "Verwijder favoriet " : "Maak favoriet ") + project.name);
    star.setAttribute("aria-pressed", String(favorite));
    top.append(info,star);
    const progress = element("div", "home-progress"); const fill = element("span");
    fill.style.width = percent + "%"; progress.appendChild(fill);
    item.append(top,progress,element("small", "home-board-meta", done + " van " + tasks.length + " taken afgerond · " + percent + "%"));
    list.appendChild(item);
  });
  parent.appendChild(list);
}
function fillHomeWidget(body, id, data, config) {
  if (id === "overview") {
    const metrics = [
      ["Open taken", data.open.length, "◉", "neutral"],
      ["Vervalt vandaag", data.open.filter(({task})=>deadlineInfo(task).type==="today").length, "◷", "amber"],
      ["Te laat", data.open.filter(({task})=>deadlineInfo(task).type==="overdue").length, "!", "red"],
      ["Afgerond", data.mine.filter(({task})=>task.status==="done").length, "✓", "green"]
    ];
    const grid=element("div","home-kpi-grid");
    metrics.forEach(([label,n,icon,kind])=>{
      const card=element("div","home-kpi home-kpi-"+kind);
      card.append(element("span","home-kpi-icon",icon),element("strong","",String(n)),element("span","home-kpi-label",label)); grid.appendChild(card);
    });
    body.appendChild(grid);
  } else if (id === "tasks") renderMyWorkWidget(body,data,config);
  else if (id === "deadlines") homeTaskList(body,data.deadlines,"Geen deadlines in de komende 7 dagen.");
  else if (id === "attention") homeTaskList(body,data.attention,"Geen geblokkeerde of verlopen taken.");
  else if (id === "projects") homeBoardList(body,data.accessible,"Er zijn nog geen toegankelijke borden.");
  else if (id === "favorites") homeBoardList(body,data.accessible.filter(p=>config.favorites.includes(p.id)),"Markeer een bord met de ster bij Mijn borden.");
  else if (id === "notes") {
    const area=element("textarea","home-note");
    area.placeholder="Schrijf hier je ideeën, herinneringen of to-dolijst...";
    area.maxLength=10000;
    area.value=config.notes;
    area.setAttribute("aria-label","Mijn persoonlijke notities");
    area.addEventListener("input",()=>{config.notes=area.value;saveHome();});
    body.appendChild(area);
  } else if (id === "mentions") {
    const unread=getNotifications().filter(n=>!readNotifications.includes(n.key));
    if(!unread.length) homeEmpty(body,"Je hebt geen ongelezen vermeldingen.");
    else unread.slice(0,6).forEach(n=>{
      const button=actionButton("",()=>{
        if (!readNotifications.includes(n.key)) readNotifications.push(n.key);
        saveSettings();
        if(n.subitem){expandSubitemPath(n.task,n.subitem.id);expandedSubComments.add(n.subitem.id);}
        homeOpenBoard(n.project,n.task);
      },"home-task-row");
      const info=element("span","home-row-info");
      info.append(element("strong","",n.comment.author+" heeft je getagd"),element("small","",n.project.name+" · "+n.task.name));
      button.append(info,element("span","home-disclosure","›"));
      body.appendChild(button);
    });
    body.appendChild(actionButton("Alle meldingen bekijken",()=>document.getElementById("notification-button").click(),"home-text-link"));
  } else if (id === "status") {
    const total=data.mine.length;
    const counts=[
      ["Afgerond",data.mine.filter(({task})=>task.status==="done").length,"#3d9164"],
      ["In uitvoering",data.mine.filter(({task})=>task.status==="working"||task.status.startsWith("step-")).length,"#d4a343"],
      ["Geblokkeerd",data.mine.filter(({task})=>task.status==="blocked").length,"#c66a64"],
      ["Te doen",data.mine.filter(({task})=>!["done","working","blocked"].includes(task.status)&&!task.status.startsWith("step-")).length,"#b8c8bd"]
    ];
    const done=counts[0][1]; const pct=total?Math.round(done/total*100):0;
    const block=element("div","home-status-layout"); const ring=element("div","home-donut");
    let offset=0; const segments=counts.filter(x=>x[1]).map(([label,count,color])=>{const start=offset; offset+=count/total*100;return color+" "+start+"% "+offset+"%";});
    ring.style.background=segments.length?"conic-gradient("+segments.join(",")+")":"#e7eee8";
    ring.appendChild(element("strong","",pct+"%"));
    const legend=element("div","home-legend");
    counts.forEach(([label,count,color])=>{const row=element("div","home-legend-row");const dot=element("span","home-legend-dot");dot.style.background=color;row.append(dot,element("span","",label),element("strong","",String(count)));legend.appendChild(row);});
    block.append(ring,legend);body.appendChild(block);
  }
}
function updateHomeWidgets(mutator) {
  const config=homeConfig(); mutator(config.widgets); saveHome(); renderHome();
}
function renderHome() {
  const config=homeConfig(), data=homeData();
  const grid=document.getElementById("home-grid");
  const now=new Date();
  const hour=now.getHours();
  document.getElementById("home-greeting").textContent=(hour<12?"Goedemorgen":hour<18?"Goedemiddag":"Goedenavond")+", "+currentUser+".";
  document.getElementById("home-date").textContent=now.toLocaleDateString("nl-NL",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  document.getElementById("home-edit").textContent=editingHome?"✓ Klaar":"✎ Indelen";
  document.getElementById("home-edit").setAttribute("aria-pressed",String(editingHome));
  document.getElementById("home-edit-tools").hidden=!editingHome;
  grid.classList.toggle("editing",editingHome);
  grid.replaceChildren();
  config.widgets.forEach((widget,index)=>{
    const def=homeWidgets[widget.id];
    const card=element("article","home-widget"+(widget.wide?" home-widget-wide":""));
    card.dataset.widgetId=widget.id;card.dataset.widgetSpan=String(widget.span||6);card.style.setProperty("--widget-span",widget.span||6);
    const header=element("div","home-widget-heading");
    const label=element("div","home-widget-label");
    label.append(element("span","home-widget-icon",def.icon),element("h3","",def.title));
    header.appendChild(label);
    if(editingHome){
      const controls=element("div","home-widget-controls");
      const handle=element("span","home-drag-handle","⠿");
      handle.title="Sleep om te verplaatsen";handle.draggable=true;
      handle.addEventListener("dragstart",e=>{dragHomeId=widget.id;e.dataTransfer.setData("text/plain",widget.id);e.dataTransfer.effectAllowed="move";});
      handle.addEventListener("dragend",()=>{dragHomeId=null;grid.querySelectorAll(".home-drop-target").forEach(el=>el.classList.remove("home-drop-target"));});
      card.addEventListener("dragover",e=>{if(dragHomeId && dragHomeId!==widget.id){e.preventDefault();e.dataTransfer.dropEffect="move";card.classList.add("home-drop-target");}});
      card.addEventListener("dragleave",()=>card.classList.remove("home-drop-target"));
      card.addEventListener("drop",e=>{e.preventDefault();card.classList.remove("home-drop-target");const id=dragHomeId;dragHomeId=null;if(!id||id===widget.id)return;updateHomeWidgets(items=>{const from=items.findIndex(i=>i.id===id);const to=items.findIndex(i=>i.id===widget.id);if(from<0||to<0)return;const [m]=items.splice(from,1);items.splice(to,0,m);});});
      const up=actionButton("↑",()=>updateHomeWidgets(items=>{if(index>0)[items[index-1],items[index]]=[items[index],items[index-1]];}),"home-control");
      const down=actionButton("↓",()=>updateHomeWidgets(items=>{if(index<items.length-1)[items[index+1],items[index]]=[items[index],items[index+1]];}),"home-control");
      up.disabled=index===0;down.disabled=index===config.widgets.length-1;up.title="Naar boven";down.title="Naar beneden";
      const sizes=[3,4,6,12],pos=sizes.indexOf(widget.span||6);
      const resize=direction=>updateHomeWidgets(items=>{const span=sizes[Math.max(0,Math.min(sizes.length-1,pos+direction))];items[index].span=span;items[index].wide=span===12;});
      const smaller=actionButton("−",()=>resize(-1),"home-control");smaller.title="Widget smaller";smaller.disabled=pos===0;
      const bigger=actionButton("+",()=>resize(1),"home-control");bigger.title="Widget breder";bigger.disabled=pos===sizes.length-1;
      const hide=actionButton("⊖",()=>updateHomeWidgets(items=>items.splice(index,1)),"home-control home-control-hide");hide.title="Widget verwijderen uit Home";
      [up,down,smaller,bigger,hide].forEach(b=>b.setAttribute("aria-label",b.title));
      controls.append(handle,up,down,smaller,bigger,hide);header.appendChild(controls);
    }
    const body=element("div","home-widget-body");body.appendChild(element("p","home-widget-subtitle",def.subtitle));
    fillHomeWidget(body,widget.id,data,config);
    card.append(header,body);grid.appendChild(card);
  });
  if(!config.widgets.length) homeEmpty(grid,"Geen widgets zichtbaar. Klik op Home indelen om je startpagina in te richten.");
  const picker=document.getElementById("home-widget-picker"); picker.replaceChildren();
  Object.entries(homeWidgets).filter(([id])=>!config.widgets.some(w=>w.id===id)).forEach(([id,def])=>{const opt=element("option","",def.title);opt.value=id;picker.appendChild(opt);});
  const noOptions=!picker.children.length;picker.disabled=noOptions;document.getElementById("home-add-widget").disabled=noOptions;
}
function initHome() {
  document.getElementById("home-nav").addEventListener("click",goHome);
  document.getElementById("home-edit").addEventListener("click",()=>{editingHome=!editingHome;renderHome();});
  document.getElementById("home-add-widget").addEventListener("click",()=>{
    const id=document.getElementById("home-widget-picker").value;
    if(Object.hasOwn(homeWidgets,id)&&!homeConfig().widgets.some(w=>w.id===id))updateHomeWidgets(items=>items.push({id,wide:false}));
  });
  document.getElementById("home-reset").addEventListener("click",()=>{homeConfig().widgets=homeDefault.map(w=>({...w}));saveHome();renderHome();});
}

/* Vecta Flows 1.8 — persoonlijke werkvoorraad, slim zoeken, rapportage & taaklogboek.
   Dit bestand wordt vóór script.js geladen; de data blijft in dezelfde lokale opslag. */
let premiumMode = null;
let premiumWorkScope = "mine";
let premiumWorkFilter = "open";
let premiumWorkQuery = "";
let premiumHistoryBaseline = null;

const premiumPriority = {urgent:0,high:1,normal:2,low:3};
const premiumHistoryFields = {name:"Naam",owner:"Verantwoordelijken",status:"Status",priority:"Prioriteit",date:"Deadline",group:"Groep",archived:"Archief"};
function premiumSnapshot(t) {
  return Object.fromEntries(Object.keys(premiumHistoryFields).map(k=>[k,k==="owner"?taskOwners(t).join(", "):t[k]]));
}
function resetPremiumHistory(){
  premiumHistoryBaseline=new Map(projects.flatMap(p=>p.tasks.map(t=>[t.id,premiumSnapshot(t)])));
  resetFlowAudit();
}
function premiumFieldValue(p,k,v) {
  if(k==="status")return stepOptions(p).find(([id])=>id===v)?.[1]||String(v||"—");
  if(k==="priority")return priorityOptions.find(([id])=>id===v)?.[1]||String(v||"—");
  if(k==="archived")return v?"Gearchiveerd":"Actief";
  return String(v||"—");
}
function stagePremiumHistory(){
  const changed=[];
  if(premiumHistoryBaseline)for(const p of projects)for(const t of p.tasks){
    const previous=premiumHistoryBaseline.get(t.id), current=premiumSnapshot(t);
    const entries=[];
    if(!previous)entries.push({action:"Taak aangemaakt",from:"",to:t.name});
    else for(const [key,label] of Object.entries(premiumHistoryFields))if(previous[key]!==current[key])entries.push({action:label,from:premiumFieldValue(p,key,previous[key]),to:premiumFieldValue(p,key,current[key])});
    if(entries.length){
      changed.push([t,t.activity]);
      const old=Array.isArray(t.activity)?t.activity:[];
      t.activity=[...old,...entries.map(e=>({...e,author:currentUser,createdAt:new Date().toISOString()}))].slice(-60);
    }
  }
  return {commit:resetPremiumHistory,rollback:()=>{for(const [t,h] of changed){if(h===undefined)delete t.activity;else t.activity=h;}}};
}
function premiumActivity(task){
  const node=detailSection("Activiteit");
  const history=Array.isArray(task.activity)?task.activity:[];
  if(!history.length)node.appendChild(element("p","muted","Wijzigingen vanaf versie 1.8 worden hier bijgehouden."));
  else [...history].reverse().forEach(log=>{
    if(!log||typeof log.action!=="string")return;
    const event=element("article","premium-activity-event");
    const txt=element("div");
    txt.append(element("strong","",String(log.action)));
    txt.append(element("p","",log.from?String(log.from)+" → "+String(log.to):String(log.to||"")));
    txt.append(element("small","muted",String(log.author||"Onbekend")+" · "+dateTime(log.createdAt)));
    event.append(element("span","premium-activity-dot",""),txt);node.appendChild(event);
  });
  const context=findTask(task.id);if(context)node.append(actionButton("Volledig activiteitenlogboek",()=>openFlowActivity(context.project,task.id),"small-button"));
  return node;
}
function premiumDetailFields(project,task){
  const grid=element("div","premium-detail-grid");
  const field=(title,control)=>{const label=element("label","",title);label.appendChild(control);grid.appendChild(label);};
  field("Status",makeSelect(task,"status",stepOptions(project)));
  field("Prioriteit",makeSelect(task,"priority",priorityOptions));
  field("Deadline",makeDeadline(task,task.archived));
  grid.querySelectorAll("select").forEach(s=>{s.disabled=task.archived;s.addEventListener("change",()=>{if(findTask(task.id))renderDetail();});});
  grid.querySelectorAll("input").forEach(i=>i.addEventListener("change",()=>{render();if(findTask(task.id))renderDetail();}));
  return grid;
}
function premiumSelect(id,options,selected=""){
  const s=element("select");if(id){s.id=id;s.setAttribute("aria-label",id);}
  fillPremiumSelect(s,options,selected);return s;
}
function fillPremiumSelect(select,options,selected){
  select.replaceChildren();
  options.forEach(([value,label])=>{const o=element("option","",label);o.value=value;select.appendChild(o);});
  select.value=options.some(([value])=>value===selected)?selected:options[0]?.[0]||"";
}
function resetPremiumFilters(){
  for(const id of ["premium-owner-filter","premium-status-filter","premium-priority-filter","premium-sort"]){
    const el=document.getElementById(id);if(el)el.value="";
  }
}
function syncPremiumFilters(){
  const p=getProject();if(!p)return;
  const owner=document.getElementById("premium-owner-filter");
  const status=document.getElementById("premium-status-filter");
  fillPremiumSelect(owner,[["","Iedereen"],["$me","Mijn taken"],["$none","Niet toegewezen"],...demoUsers.filter(u=>canAccessProjectAs(p,u)).map(u=>[u,u])],owner.value);
  fillPremiumSelect(status,[["","Alle statussen"],...stepOptions(p)],status.value);
}
function premiumHasFilters(){return ["premium-owner-filter","premium-status-filter","premium-priority-filter","deadline-filter"].some(id=>{const value=document.getElementById(id)?.value;return !!value&&value!=="all";});}
function premiumTaskMatches(t){
  const owner=document.getElementById("premium-owner-filter").value;
  const status=document.getElementById("premium-status-filter").value;
  const priority=document.getElementById("premium-priority-filter").value;
  return (!owner||(owner==="$me"?taskOwners(t).includes(currentUser):owner==="$none"?!taskOwners(t).length:taskOwners(t).includes(owner)))&&(!status||t.status===status)&&(!priority||t.priority===priority);
}
function sortPremiumTasks(tasks,by){
  if(!by)return tasks;
  const deadline=t=>t.date||"9999-12-31";
  return [...tasks].sort((a,b)=>{
    if(by==="name")return a.name.localeCompare(b.name,"nl");
    if(by==="priority")return (premiumPriority[a.priority]??4)-(premiumPriority[b.priority]??4)||deadline(a).localeCompare(deadline(b));
    return deadline(a).localeCompare(deadline(b))||(premiumPriority[a.priority]??4)-(premiumPriority[b.priority]??4);
  });
}
function premiumRows(workspace=null){
  return projects.filter(p=>canSeeProject(p)&&(!workspace||p.workspaceId===workspace.id)).flatMap(project=>project.tasks.filter(task=>!task.archived).map(task=>({project,task})));
}
function premiumCounts(rows){
  const open=rows.filter(({task})=>task.status!=="done");
  return {total:rows.length,open:open.length,done:rows.length-open.length,
    today:open.filter(({task})=>deadlineInfo(task).type==="today").length,
    late:open.filter(({task})=>deadlineInfo(task).type==="overdue").length,
    blocked:open.filter(({task})=>task.status==="blocked").length};
}
function premiumMetricGrid(target,stats){
  target.replaceChildren();
  for(const [title,value,subtitle,kind] of stats){
    const card=element("div","premium-metric "+kind);
    card.append(element("small","",title),element("strong","",String(value)),element("span","",subtitle));target.appendChild(card);
  }
}
function renderWorkspaceOverview(){
  const node=document.getElementById("workspace-overview");if(!node)return;
  const w=getWorkspace();node.hidden=!w.id||!!workspaceOpenProjectId;if(node.hidden)return;
  const count=premiumCounts(premiumRows(w));
  premiumMetricGrid(node,[["Open",count.open,"Actieve taken","neutral"],["Vandaag",count.today,"Deadline vandaag","amber"],["Te laat",count.late,"Aandacht vereist","red"],["Afgerond",count.total?Math.round(count.done/count.total*100)+"%":"—",count.done+" van "+count.total+" taken","green"]]);
}
function renderPremiumNavigation(){applySidebarPreference();}
function showPremium(){goHome();}

function premiumSearchResults(query){
  const q=query.trim().toLowerCase();const found=[];
  const match=s=>String(s||"").toLowerCase().includes(q);
  const add=(kind,title,detail,run)=>found.push({kind,title,detail,run});
  for(const w of workspaces.filter(canSeeWorkspace)){
    if(match(w.name))add("Werkruimte",w.name,w.visibility==="private"?"Privéwerkruimte":"Gedeelde werkruimte",()=>switchWorkspace(w.id));
  }
  for(const p of projects.filter(canSeeProject)){
    const path=workspaceName(p.workspaceId)+" / "+p.name;
    if(match(p.name)||match(path))add("Project",p.name,workspaceName(p.workspaceId),()=>homeOpenBoard(p));
    if(!q)continue;
    for(const t of p.tasks){
      if(match(t.name)||match(t.description)||taskOwners(t).some(match)||match(t.group))add(t.archived?"Archieftaak":"Taak",t.name,path,()=>homeOpenBoard(p,t));
      for(const sub of flattenSubitems(t))if(match(sub.name))add("Subitem",sub.name,path+" / "+t.name,()=>{expandSubitemPath(t,sub.id);homeOpenBoard(p,t);});
    }
  }
  return found;
}
function renderPremiumSearch(){
  const q=document.getElementById("global-search-input").value;
  const list=document.getElementById("global-search-results");list.replaceChildren();
  if(!q.trim()){
    for(const [name,fn] of [["Home",()=>goHome()],["Mijn werk",()=>openMyWorkWidget()],["Nieuwe taak",()=>openPremiumQuickAdd()]]){const btn=actionButton(name,()=>{document.getElementById("search-dialog").close();fn();},"premium-search-row premium-command");list.appendChild(btn);}
  }
  const found=premiumSearchResults(q);
  found.slice(0,40).forEach(r=>{
    const row=actionButton("",()=>{document.getElementById("search-dialog").close();r.run();},"premium-search-row");
    const copy=element("span");copy.append(element("strong","",r.title),element("small","",r.detail));row.append(element("span","premium-search-kind",r.kind),copy,element("span","premium-disclosure","↗"));list.appendChild(row);
  });
  if(q.trim()&&!found.length)homeEmpty(list,"Geen resultaten.");
  if(found.length>40)list.appendChild(element("p","muted","Toont 40 van "+found.length+" resultaten. Zoek specifieker."));
}
function openPremiumSearch(){
  const dialog=document.getElementById("search-dialog");if(dialog.open)return;
  const input=document.getElementById("global-search-input");input.value="";renderPremiumSearch();dialog.showModal();input.focus();
}
function openPremiumQuickAdd(){
  const accessible=projects.filter(canSeeProject);if(!accessible.length){showSiteNotice("Maak eerst een project in een werkruimte.");return;}
  const dialog=siteDialog("Nieuwe taak","Direct toevoegen aan het juiste project, vanuit elke pagina.","+");
  dialog.classList.add("premium-quick-dialog");
  const form=element("form","site-prompt-form premium-quick-form");
  const field=(title,input)=>{const label=element("label","premium-quick-label",title);label.appendChild(input);form.appendChild(label);};
  const name=element("input");name.required=true;name.maxLength=180;name.placeholder="Wat moet er gebeuren?";field("Taaknaam",name);
  const project=premiumSelect("",accessible.map(p=>[p.id,workspaceName(p.workspaceId)+" / "+p.name]),getProject()?.id||accessible[0].id);field("Project",project);
  const group=premiumSelect("",[]);field("Groep",group);
  const owner=element("div","quick-people-field");field("Verantwoordelijken",owner);let chosenOwners=[];
  const priority=premiumSelect("",priorityOptions,"normal");field("Prioriteit",priority);
  const date=element("input");date.type="date";field("Deadline",date);
  const description=element("textarea");description.maxLength=4000;description.placeholder="Optionele toelichting";field("Omschrijving",description);
  const refresh=()=>{
    const p=accessible.find(p=>p.id===project.value);
    fillPremiumSelect(group,p.groups.map(g=>[g,g]),group.value);
    chosenOwners=groupTeam(p,group.value);paintQuickPeople();
  };
  const paintQuickPeople=()=>{const p=accessible.find(p=>p.id===project.value);owner.replaceChildren(makePeopleButton(chosenOwners,()=>openPeoplePicker(p,chosenOwners,n=>{chosenOwners=n;paintQuickPeople();},"Verantwoordelijken kiezen"),false));};
  project.addEventListener("change",refresh);
  group.addEventListener("change",()=>{const p=accessible.find(p=>p.id===project.value);chosenOwners=groupTeam(p,group.value);paintQuickPeople();});
  refresh();
  const footer=element("div","delete-confirm-footer");const add=element("button","primary","Taak toevoegen");add.type="submit";footer.append(actionButton("Annuleren",()=>dialog.close(),"small-button"),add);form.appendChild(footer);dialog.appendChild(form);
  form.addEventListener("submit",e=>{
    e.preventDefault();const p=projects.find(p=>p.id===project.value&&canSeeProject(p));if(!p||!name.value.trim()||!p.groups.includes(group.value))return;
    const task={id:newId(),name:name.value.trim(),owner:chosenOwners.filter(u=>canAccessProjectAs(p,u))[0]||"",owners:chosenOwners.filter(u=>canAccessProjectAs(p,u)),status:"todo",priority:priority.value,date:date.value,group:group.value,description:description.value,subitems:[],attachments:[],comments:[],archived:false};
    p.tasks.push(task);if(!saveProjects()){p.tasks.pop();return;}dialog.close();homeOpenBoard(p,task);
  });
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();name.focus();
}
function initPremium(){
  initCalmControls();
  initCollaboration();
  document.getElementById("global-search-button").addEventListener("click",openPremiumSearch);
  document.getElementById("quick-add").addEventListener("click",openPremiumQuickAdd);
  document.getElementById("close-search").addEventListener("click",()=>document.getElementById("search-dialog").close());
  document.getElementById("global-search-input").addEventListener("input",renderPremiumSearch);
  document.getElementById("global-search-input").addEventListener("keydown",e=>{if(e.key==="Enter"){const first=document.getElementById("global-search-results").querySelector("button");if(first){e.preventDefault();first.click();}}});
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"&&!document.querySelector("dialog[open]")){e.preventDefault();openPremiumSearch();}
  });
  for(const id of ["premium-owner-filter","premium-status-filter","premium-priority-filter","premium-sort"])document.getElementById(id).addEventListener("change",renderTasks);
  document.getElementById("premium-clear-filters").addEventListener("click",()=>{resetPremiumFilters();document.getElementById("search").value="";document.getElementById("deadline-filter").value="all";renderTasks();});
}

/* Vecta Flows 1.8 · Calm workspace controls */
let boardFiltersOpen=false;
function closeBoardFilters(){
  boardFiltersOpen=false;
  const panel=document.getElementById("premium-board-filters");
  if(panel)panel.hidden=true;
  const btn=document.getElementById("board-filter-toggle");if(btn)btn.setAttribute("aria-expanded","false");
}
function boardFilterCount(){
  let count=0;
  for(const id of ["premium-owner-filter","premium-status-filter","premium-priority-filter","premium-sort","deadline-filter"]){
    const value=document.getElementById(id).value;
    if(value&&value!=="all")count++;
  }
  return count;
}
function renderBoardFilterState(n){
  const count=boardFilterCount();
  const badge=document.getElementById("board-filter-badge");badge.hidden=count===0;badge.textContent=String(count);
  const summary=document.getElementById("board-filter-summary");
  summary.hidden=!count&&!document.getElementById("search").value.trim();
  document.getElementById("premium-filter-count").textContent=n+(n===1?" taak gevonden":" taken gevonden");
  document.getElementById("premium-board-filters").hidden=!boardFiltersOpen;
  document.getElementById("board-filter-toggle").setAttribute("aria-expanded",String(boardFiltersOpen));
}
function compactBoardEnabled(){return homeConfig().boardDetails!==true;}
function visibleBoardColumns(){
  const p=getProject();const order=flowColumnOrder(p?.id);
  return order.map(key=>tableColumns.find(([k])=>k===key)).filter(([key])=>!compactBoardEnabled()||!["files","comments"].includes(key));
}
function boardColumnCount(){return visibleBoardColumns().length;}
function renderBoardColumns(){
  const compact=compactBoardEnabled();
  document.getElementById("table-view").classList.toggle("compact-board",compact);
  const group=document.getElementById("board-colgroup");
  group.replaceChildren();
  visibleBoardColumns().forEach(([key])=>{const col=element("col","col-"+key);col.dataset.columnKey=key;group.appendChild(col);});
  applyColumnWidths();
}
function applySidebarPreference(){
  const collapsed=homeConfig().sidebarCollapsed===true;
  document.body.classList.toggle("sidebar-collapsed",collapsed);
  const side=document.getElementById("app-sidebar");side.inert=collapsed;side.setAttribute("aria-hidden",String(collapsed));
  const btn=document.getElementById("sidebar-toggle");
  btn.setAttribute("aria-expanded",String(!collapsed));
  btn.setAttribute("aria-label",collapsed?"Menu uitklappen":"Menu inklappen");
  btn.title=collapsed?"Menu uitklappen":"Menu inklappen";
}
function openBoardSettings(){
  const project=getProject();if(!project)return;
  const dialog=siteDialog("Bordinstellingen",project.name+" · beheer en persoonlijke weergave","⚙");
  dialog.classList.add("calm-settings-dialog");
  const list=element("div","calm-menu");
  const menuOption=(title,desc,fn)=>{
    const button=actionButton("",()=>{dialog.close();fn();},"calm-menu-option");
    const content=element("span");content.append(element("strong","",title),element("small","",desc));button.append(content,element("span","calm-menu-arrow","›"));list.appendChild(button);
  };
  if(activeView!=="archive"){
    menuOption("Nieuwe groep","Groepeer taken op een logische manier.",addGroup);
    menuOption("Statusstappen beheren","Toevoegen, hernoemen en verwijderen.",()=>openStepManager(project));
  }
  menuOption("Automatiseringen","Automatische acties bij afgeronde taken.",()=>openFlowAutomation(project));
  menuOption("Activiteitenlogboek","Zoek door wijzigingen en bekijk wie wat heeft gedaan.",()=>openFlowActivity(project));
  menuOption("Opslaan als sjabloon","Herbruikbare groepen en taken, zonder updates en bestanden.",()=>v112SaveTemplate(project));
  menuOption(compactBoardEnabled()?"Uitgebreide kolommen tonen":"Compacte kolommen tonen",compactBoardEnabled()?"Toon aparte kolommen voor bestanden en opmerkingen.":"Bestanden en opmerkingen blijven via taakdetails bereikbaar.",()=>{
    homeConfig().boardDetails=compactBoardEnabled();saveHome();renderTasks();
  });
  const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,footer);
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function openGroupSettings(project,group){
  if(!canSeeProject(project)||!project.groups.includes(group))return;
  const dialog=siteDialog(group,"Beheer deze taakgroep.","▦");
  dialog.classList.add("calm-settings-dialog");
  const list=element("div","calm-menu");
  list.appendChild(actionButton("Naam wijzigen",()=>{dialog.close();renameGroup(group);},"calm-menu-option"));
  list.appendChild(actionButton("Verantwoordelijken",()=>{dialog.close();const control=makeGroupPeople(project,group);control.querySelector("button").click();},"calm-menu-option"));
  const remove=actionButton("Groep verwijderen",()=>{dialog.close();removeTaskGroup(project,group);},"calm-menu-option calm-danger");
  remove.disabled=project.groups.length<=1;
  if(remove.disabled)remove.title="Er moet altijd één groep overblijven.";
  list.appendChild(remove);
  const foot=element("div","delete-confirm-footer");foot.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,foot);
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
async function removeTaskGroup(project,group){
  if(!canSeeProject(project)||!project.groups.includes(group)||project.groups.length<=1){showSiteNotice("Er moet altijd minstens één groep overblijven.");return;}
  const affected=project.tasks.filter(t=>t.group===group);
  let moveTo=null;
  if(!affected.length){
    if(!await confirmDelete("Groep verwijderen?","De lege groep ‘"+group+"’ wordt verwijderd."))return;
  }else{
    moveTo=await new Promise(resolve=>{
      const dialog=siteDialog("Groep verwijderen","Verplaats eerst alle "+affected.length+" taken (inclusief archief) uit ‘"+group+"’. Subitems, opmerkingen en bestanden blijven behouden.","!");
      const form=element("form","site-prompt-form");
      const label=element("label","calm-form-label","Taken verplaatsen naar");
      const select=premiumSelect("",project.groups.filter(g=>g!==group).map(g=>[g,g]));
      label.appendChild(select);form.appendChild(label);
      const foot=element("div","delete-confirm-footer");const submit=element("button","delete-confirm-button","Verplaatsen en verwijderen");submit.type="submit";
      foot.append(actionButton("Annuleren",()=>dialog.close(),"small-button"),submit);form.appendChild(foot);dialog.appendChild(form);
      let result=null;form.addEventListener("submit",e=>{e.preventDefault();result=select.value;dialog.close();});
      dialog.addEventListener("close",()=>{dialog.remove();resolve(result);},{once:true});dialog.showModal();
    });
    if(!moveTo||!project.groups.includes(moveTo)||moveTo===group)return;
  }
  if(!canSeeProject(project)||!project.groups.includes(group)||project.groups.length<=1)return;
  const before=project.groups;const beforeOwners=project.groupOwners;
  affected.forEach(t=>{t.group=moveTo;});
  project.groups=before.filter(g=>g!==group);project.groupOwners=Object.assign(Object.create(null),beforeOwners);delete project.groupOwners[group];
  const oldRule=project.completionAutomation;if(oldRule?.group===group)project.completionAutomation={...oldRule,group:""};
  if(!saveProjects()){project.groups=before;project.groupOwners=beforeOwners;if(oldRule===undefined)delete project.completionAutomation;else project.completionAutomation=oldRule;affected.forEach(t=>{t.group=group;});return;}
  collapsedGroups.delete(project.id+"|"+group);
  render();
}
function openStepManager(project){
  if(!project||!canSeeProject(project))return;
  const dialog=siteDialog("Statusstappen","Stel zelf het proces van dit project in. Nieuwe stappen verschijnen direct in de statuskeuze én op het Kanban-bord.","◫");
  dialog.classList.add("calm-step-dialog");
  const list=element("div","calm-step-list");
  const notice=element("p","calm-step-notice","");notice.setAttribute("role","status");
  const draw=()=>{
    list.replaceChildren();
    for(const [id,label] of stepOptions(project)){
      const custom=id.startsWith("step-");
      const row=element("div","calm-step-row");
      const name=element("div","calm-step-name");
      name.append(element("span","premium-status "+stepClass(id),label),element("small","muted",custom?"Eigen stap":"Standaardstatus"));
      const rename=actionButton("✎",async()=>{
        const value=(await promptSite("Naam van de statusstap",label))?.trim();
        if(!value||!canSeeProject(project))return;
        if(stepOptions(project).some(([other,l])=>other!==id&&l.toLowerCase()===value.toLowerCase())){notice.textContent="Deze stap bestaat al.";return;}
        const previous=project.stepLabels[id];project.stepLabels[id]=value.slice(0,60);
        if(!saveProjects()){if(previous===undefined)delete project.stepLabels[id];else project.stepLabels[id]=previous;return;}
        render();draw();notice.textContent="Naam gewijzigd.";
      },"small-button");
      rename.setAttribute("aria-label","Naam wijzigen: "+label);
      row.append(name,rename);
      if(custom){
        const up=actionButton("↑",()=>moveStep(project,id,-1,draw),"small-button");
        const down=actionButton("↓",()=>moveStep(project,id,1,draw),"small-button");
        const index=project.steps.findIndex(s=>s.id===id);up.disabled=index<=0;down.disabled=index===project.steps.length-1;
        up.setAttribute("aria-label",label+" omhoog");down.setAttribute("aria-label",label+" omlaag");
        const del=actionButton("×",async()=>{if(await removeStatusStep(project,id,label)){draw();notice.textContent="Stap verwijderd; taken zijn behouden.";}},"small-button calm-danger");
        del.setAttribute("aria-label","Verwijder stap "+label);row.append(up,down,del);
      }
      list.appendChild(row);
    }
  };
  const form=element("form","calm-step-form");
  const input=element("input");input.placeholder="Bijv. Wacht op goedkeuring";input.required=true;input.maxLength=60;input.setAttribute("aria-label","Nieuwe statusstap");
  const button=element("button","primary","+ Stap toevoegen");button.type="submit";form.append(input,button);
  form.addEventListener("submit",e=>{
    e.preventDefault();const label=input.value.trim().slice(0,60);if(!label||!canSeeProject(project))return;
    if(stepOptions(project).some(([,name])=>name.toLowerCase()===label.toLowerCase())){notice.textContent="Deze stap bestaat al.";return;}
    project.steps.push({id:"step-"+newId(),label});
    if(!saveProjects()){project.steps.pop();return;}
    render();draw();notice.textContent="‘"+label+"’ toegevoegd. Nu beschikbaar in Status en Kanban.";input.value="";input.focus();
  });
  const footer=element("div","delete-confirm-footer");footer.append(actionButton("Sluiten",()=>dialog.close(),"small-button"),actionButton("Bekijk Kanban",()=>{dialog.close();activeView="kanban";renderTasks();},"primary"));
  dialog.append(list,form,notice,footer);draw();dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function moveStep(project,id,direction,draw){
  if(!canSeeProject(project))return;
  const index=project.steps.findIndex(s=>s.id===id),target=index+direction;
  if(index<0||target<0||target>=project.steps.length)return;
  const before=[...project.steps];const [step]=project.steps.splice(index,1);project.steps.splice(target,0,step);
  if(!saveProjects()){project.steps=before;return;}render();draw();
}
async function removeStatusStep(project,id,label){
  if(!canSeeProject(project)||!project.steps.some(s=>s.id===id))return false;
  const nodes=project.tasks.flatMap(t=>[t,...flattenSubitems(t)]).filter(t=>t.status===id);
  if(!await confirmSite("Statusstap verwijderen?","‘"+label+"’ wordt verwijderd. "+nodes.length+" taak/taken of subitems met deze status worden teruggezet naar "+stepOptions(project).find(([key])=>key==="todo")[1]+". Alle inhoud blijft staan.","Stap verwijderen",true))return false;
  if(!canSeeProject(project))return false;
  const previous=project.steps;const oldLabel=project.stepLabels[id];
  const old=nodes.map(t=>[t,t.status,t.done]);nodes.forEach(t=>{t.status="todo";if(Object.hasOwn(t,"done"))t.done=false;});
  project.steps=previous.filter(s=>s.id!==id);delete project.stepLabels[id];
  if(!saveProjects()){project.steps=previous;if(oldLabel!==undefined)project.stepLabels[id]=oldLabel;old.forEach(([t,status,done])=>{t.status=status;if(done!==undefined)t.done=done;});return false;}
  if(document.getElementById("premium-status-filter").value===id)document.getElementById("premium-status-filter").value="";
  render();return true;
}
function initCalmControls(){
  const toggle=document.getElementById("board-filter-toggle");toggle.addEventListener("click",()=>{boardFiltersOpen=!boardFiltersOpen;renderBoardFilterState(visibleTasks().length);});
  document.getElementById("board-filter-clear").addEventListener("click",()=>document.getElementById("premium-clear-filters").click());
  document.getElementById("board-settings-button").addEventListener("click",openBoardSettings);
  document.getElementById("sidebar-toggle").addEventListener("click",()=>{const c=homeConfig();c.sidebarCollapsed=!c.sidebarCollapsed;saveHome();applySidebarPreference();});
  applySidebarPreference();
}

/* ─── Flows 1.9: direct manipulation without losing content ─── */
let flowDragState=null;
let flowToastTimer=null;
let flowUndo=null;
const flowViewIds=["table","kanban","calendar","timeline","ideas","archive"];
function normalizedOrder(saved,ids){
  const valid=Array.isArray(saved)?saved.filter((id,i)=>ids.includes(id)&&saved.indexOf(id)===i):[];
  return [...valid,...ids.filter(id=>!valid.includes(id))];
}
function personalWorkspaces(){
  const allowed=workspaces.filter(canSeeWorkspace);
  const order=normalizedOrder(homeConfig().workspaceOrder,allowed.map(w=>w.id));
  return order.map(id=>allowed.find(w=>w.id===id));
}
function flowColumnOrder(projectId){
  const middle=tableColumns.map(([key])=>key).filter(k=>!["task","actions"].includes(k));
  const map=homeConfig().columnOrder;
  return ["task",...normalizedOrder(map&&typeof map==="object"?map[projectId]:null,middle),"actions"];
}
function flowViewOrder(projectId){
  const map=homeConfig().viewOrder;
  return normalizedOrder(map&&typeof map==="object"?map[projectId]:null,flowViewIds);
}
function reorderFlowList(items,source,target,position,key=x=>x){
  const from=items.findIndex(x=>key(x)===source),to=items.findIndex(x=>key(x)===target);
  if(from<0||to<0||source===target)return null;
  const next=[...items];const [item]=next.splice(from,1);
  const at=next.findIndex(x=>key(x)===target);next.splice(at+(position==="after"?1:0),0,item);
  if(next.every((x,i)=>x===items[i]))return null;
  return next;
}
function flowProject(desc){
  return projects.find(p=>p.id===desc.projectId&&canSeeProject(p));
}
function flowParent(p,d){
  const task=p.tasks.find(t=>t.id===d.taskId&&!t.archived);if(!task)return null;
  return d.parentId===task.id?task:flattenSubitems(task).find(t=>t.id===d.parentId)||null;
}
function flowDescriptorAllowed(desc){
  if(!desc)return false;
  if(desc.kind==="workspace")return !sidebarQuery.trim()&&personalWorkspaces().some(w=>w.id===desc.id);
  if(desc.kind==="project")return !workspaceProjectQuery.trim()&&projects.some(p=>p.id===desc.id&&p.workspaceId===desc.workspaceId&&canSeeProject(p));
  const p=flowProject(desc);if(!p||getProject()?.id!==p.id)return false;
  if(desc.kind==="view"||desc.kind==="column")return true;
  if(activeView!=="table"||boardFilterCount()||document.getElementById("search").value.trim())return false;
  if(desc.kind==="group")return p.groups.includes(desc.id);
  if(desc.kind==="task")return p.tasks.some(t=>t.id===desc.id&&!t.archived);
  if(desc.kind==="subitem")return !!flowParent(p,desc)?.subitems.some(s=>s.id===desc.id);
  return false;
}
function flowCompatible(source,target){
  if(!flowDescriptorAllowed(source)||!flowDescriptorAllowed(target)||source.id===target.id&&source.kind===target.kind)return false;
  if(source.kind==="workspace")return target.kind==="workspace";
  if(source.kind==="project")return target.kind==="project"&&source.workspaceId===target.workspaceId;
  if(source.projectId!==target.projectId)return false;
  if(source.kind==="task")return target.kind==="task"||target.kind==="group";
  if(source.kind==="subitem")return target.kind==="subitem"&&source.taskId===target.taskId&&source.parentId===target.parentId;
  return source.kind===target.kind;
}
function flowToast(message,undo=null){
  const toast=document.getElementById("flow-toast");if(!toast)return;
  clearTimeout(flowToastTimer);flowUndo=undo;toast.replaceChildren();
  toast.appendChild(element("span","flow-toast-message",message));
  if(undo)toast.appendChild(actionButton("Ongedaan maken",()=>{
    const action=flowUndo;flowUndo=null;toast.hidden=true;
    if(action&&action())flowToast("Wijziging ongedaan gemaakt.");else flowToast("Volgorde is inmiddels gewijzigd. Ongedaan maken is niet veilig.");
  },"flow-toast-undo"));
  const close=actionButton("×",()=>{toast.hidden=true;flowUndo=null;},"flow-toast-close");close.setAttribute("aria-label","Melding sluiten");toast.appendChild(close);
  toast.hidden=false;flowToastTimer=setTimeout(()=>{toast.hidden=true;flowUndo=null;},8000);
}
function flowArrayChange({before,next,read,write,save,message,signature=x=>JSON.stringify(x),extra=null,guard=()=>true}){
  if(!next)return false;
  // Do not change data under a different demo user while an undo is pending.
  const user=currentUser;
  const original=signature(before);
  write(next);if(extra)extra.apply();
  if(!save()){write(before);if(extra)extra.rollback();return false;}
  const expected=signature(read());
  render();
  flowToast(message,()=>{
    if(user!==currentUser||!guard()||signature(read())!==expected||(extra&&!extra.matches()))return false;
    const live=read();write(before);if(extra)extra.rollback();
    if(!save()){write(live);if(extra)extra.apply();return false;}
    render();return true;
  });
  return original!==expected||!!extra;
}
function flowPersonalMove(d,target,position){
  const cfg=homeConfig();let read,write,ids;
  if(d.kind==="workspace"){
    ids=personalWorkspaces().map(w=>w.id);
    read=()=>normalizedOrder(cfg.workspaceOrder,workspaces.filter(canSeeWorkspace).map(w=>w.id));
    write=order=>{cfg.workspaceOrder=[...order];};
  }else if(d.kind==="column"){
    const p=flowProject(d);if(!p||!visibleBoardColumns().some(([key])=>key===target.id))return false;
    ids=flowColumnOrder(p.id).filter(k=>!["task","actions"].includes(k));
    read=()=>flowColumnOrder(p.id).filter(k=>!["task","actions"].includes(k));
    write=order=>{if(!cfg.columnOrder||typeof cfg.columnOrder!=="object")cfg.columnOrder={};cfg.columnOrder[p.id]=[...order];};
  }else if(d.kind==="view"){
    const p=flowProject(d);if(!p)return false;
    ids=flowViewOrder(p.id);read=()=>flowViewOrder(p.id);
    write=order=>{if(!cfg.viewOrder||typeof cfg.viewOrder!=="object")cfg.viewOrder={};cfg.viewOrder[p.id]=[...order];};
  }else return false;
  const next=reorderFlowList(ids,d.id,target.id,position);
  return flowArrayChange({before:ids,next,read,write,save:saveHome,guard:()=>homeConfig()===cfg,message:"Je persoonlijke indeling is opgeslagen."});
}
function performFlowMove(d,target,position="before"){
  if(!flowCompatible(d,target))return false;
  if(["workspace","column","view"].includes(d.kind))return flowPersonalMove(d,target,position);
  if(d.kind==="project"){
    const before=[...projects];const next=reorderFlowList(before,d.id,target.id,position,x=>x.id);
    return flowArrayChange({before,next,read:()=>projects,write:order=>{projects=order;},save:saveProjects,message:"Projectvolgorde opgeslagen.",signature:arr=>JSON.stringify(arr.map(x=>[x.id,x.workspaceId]))});
  }
  const p=flowProject(d);if(!p)return false;
  if(d.kind==="group"){
    const before=[...p.groups];const next=reorderFlowList(before,d.id,target.id,position);
    return flowArrayChange({before,next,read:()=>p.groups,write:order=>{p.groups=order;},save:saveProjects,guard:()=>projects.includes(p)&&canSeeProject(p),message:"Groep verplaatst."});
  }
  if(d.kind==="subitem"){
    const parent=flowParent(p,d);if(!parent)return false;
    const before=[...parent.subitems];const next=reorderFlowList(before,d.id,target.id,position,x=>x.id);
    return flowArrayChange({before,next,read:()=>parent.subitems,write:order=>{parent.subitems=order;},save:saveProjects,guard:()=>projects.includes(p)&&canSeeProject(p)&&flowParent(p,d)===parent,message:"Subitem verplaatst.",signature:arr=>JSON.stringify(arr.map(x=>x.id))});
  }
  if(d.kind==="task"){
    const task=p.tasks.find(t=>t.id===d.id&&!t.archived);if(!task)return false;
    const targetTask=target.kind==="task"?p.tasks.find(t=>t.id===target.id&&!t.archived):null;
    const group=targetTask?.group||target.id;
    if(!p.groups.includes(group))return false;
    const before=[...p.tasks];const originalGroup=task.group;let next;
    if(targetTask)next=reorderFlowList(before,d.id,target.id,position,x=>x.id);
    else{
      next=before.filter(t=>t.id!==task.id);
      let at=-1;for(let i=0;i<next.length;i++)if(next[i].group===group)at=i;
      next.splice(at===-1?next.length:at+1,0,task);
    }
    if(!next&&originalGroup===group)return false;
    if(!next)next=before.slice();
    if(originalGroup===group&&next.every((v,i)=>v===before[i]))return false;
    return flowArrayChange({before,next,read:()=>p.tasks,write:order=>{p.tasks=order;},save:saveProjects,guard:()=>projects.includes(p)&&canSeeProject(p),message:originalGroup===group?"Taakvolgorde opgeslagen.":"Taak verplaatst naar "+group+".",signature:arr=>JSON.stringify(arr.map(x=>[x.id,x.group])),extra:{apply:()=>{task.group=group;if(originalGroup!==group)collapsedGroups.delete(p.id+"|"+group);},rollback:()=>{task.group=originalGroup;},matches:()=>task.group===group}});
  }
  return false;
}
function flowNeighbors(d){
  if(d.kind==="workspace")return personalWorkspaces().map(w=>w.id);
  if(d.kind==="project")return projects.filter(p=>p.workspaceId===d.workspaceId&&canSeeProject(p)).map(p=>p.id);
  const p=flowProject(d);if(!p)return [];
  if(d.kind==="group")return p.groups;
  if(d.kind==="task"){const t=p.tasks.find(t=>t.id===d.id);return p.tasks.filter(x=>!x.archived&&x.group===t?.group).map(x=>x.id);}
  if(d.kind==="subitem")return flowParent(p,d)?.subitems.map(t=>t.id)||[];
  if(d.kind==="column")return visibleBoardColumns().map(([k])=>k).filter(k=>!["task","actions"].includes(k));
  if(d.kind==="view")return flowViewOrder(p.id);
  return [];
}
function flowNudge(d,direction){
  const ids=flowNeighbors(d),i=ids.indexOf(d.id),target=ids[i+direction];
  if(i<0||!target)return false;
  return performFlowMove(d,{...d,id:target},direction<0?"before":"after");
}
function flowMoveMenu(d,label,horizontal=false){
  if(!flowDescriptorAllowed(d)){flowToast("Wis filters of zoektermen om de bordvolgorde te wijzigen.");return;}
  const dialog=siteDialog("Verplaatsen",label+" · sleep of gebruik de opties hieronder.","↕");
  const list=element("div","calm-menu");
  const ids=flowNeighbors(d);const i=ids.indexOf(d.id);
  const up=actionButton(horizontal?"Naar links":"Omhoog",()=>{dialog.close();flowNudge(d,-1);},"calm-menu-option");up.disabled=i<=0;
  const down=actionButton(horizontal?"Naar rechts":"Omlaag",()=>{dialog.close();flowNudge(d,1);},"calm-menu-option");down.disabled=i<0||i>=ids.length-1;
  list.append(up,down);
  if(d.kind==="task"){
    const p=flowProject(d);const group=p.tasks.find(t=>t.id===d.id).group;
    const others=p.groups.filter(g=>g!==group);
    if(others.length){
      const select=premiumSelect("",others.map(g=>[g,g]));
      const lbl=element("label","calm-form-label","Verplaatsen naar andere groep");lbl.appendChild(select);list.appendChild(lbl);
      list.appendChild(actionButton("Verplaatsen",()=>{dialog.close();performFlowMove(d,{kind:"group",projectId:p.id,id:select.value},"after");},"primary"));
    }
  }
  const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function flowClearDrag(){
  flowDragState=null;
  for(const node of document.querySelectorAll(".flow-drop-before"))node.classList.remove("flow-drop-before");
  for(const node of document.querySelectorAll(".flow-drop-after"))node.classList.remove("flow-drop-after");
  for(const node of document.querySelectorAll(".flow-dragging"))node.classList.remove("flow-dragging");
}
function flowGrip(d,label,horizontal=false){
  const grip=actionButton("⠿",()=>flowMoveMenu(d,label,horizontal),"flow-grip");
  grip.title="Sleep "+label+" · klik voor verplaatsen";
  grip.setAttribute("aria-label","Verplaats "+label);
  grip.dataset.flowKey=JSON.stringify(d);
  grip.draggable=true;
  grip.addEventListener("dragstart",e=>{
    if(!flowDescriptorAllowed(d)){e.preventDefault();flowToast("Wis filters of zoektermen om de volgorde te wijzigen.");return;}
    flowDragState=d;grip.classList.add("flow-dragging");
    if(e.dataTransfer){e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","vecta-flow-"+d.kind);}
  });
  grip.addEventListener("dragend",flowClearDrag);
  grip.addEventListener("keydown",e=>{
    if(e.key===(horizontal?"ArrowLeft":"ArrowUp")||e.key===(horizontal?"ArrowRight":"ArrowDown")){
      e.preventDefault();if(flowNudge(d,(e.key==="ArrowLeft"||e.key==="ArrowUp")?-1:1)){const next=Array.from(document.querySelectorAll(".flow-grip")).find(g=>g.dataset.flowKey===JSON.stringify(d));next?.focus();}
    }
  });
  return grip;
}
function flowDropTarget(node,d,horizontal=false){
  const getPosition=e=>{
    const rect=node.getBoundingClientRect();
    return horizontal?(e.clientX<rect.left+rect.width/2?"before":"after"):(e.clientY<rect.top+rect.height/2?"before":"after");
  };
  node.addEventListener("dragover",e=>{
    if(!flowCompatible(flowDragState,d))return;
    e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect="move";
    const pos=getPosition(e);node.classList.toggle("flow-drop-before",pos==="before");node.classList.toggle("flow-drop-after",pos==="after");
  });
  node.addEventListener("dragleave",e=>{
    if(!node.contains(e.relatedTarget)){node.classList.remove("flow-drop-before","flow-drop-after");}
  });
  node.addEventListener("drop",e=>{
    const source=flowDragState;if(!flowCompatible(source,d))return;
    e.preventDefault();e.stopPropagation();const pos=getPosition(e);flowClearDrag();performFlowMove(source,d,pos);
  });
}
function renderFlowTabs(){
  const p=getProject();if(!p)return;
  const nav=document.querySelector(".tabs");
  if(!nav)return;
  const tabs=Array.from(nav.querySelectorAll(".view-tab"));
  for(const id of flowViewOrder(p.id)){const button=tabs.find(b=>b.dataset.view===id);if(!button)continue;nav.appendChild(button);
    if(button._flowTabBound)continue;button._flowTabBound=true;button.draggable=true;
    button.title="Klik om te openen · sleep om de tab te verplaatsen";
    button.addEventListener("dragstart",e=>{
      const project=getProject();if(!project)return;
      flowDragState={kind:"view",projectId:project.id,id:button.dataset.view};
      if(e.dataTransfer){e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","vecta-flow-view");}
    });
    button.addEventListener("dragend",flowClearDrag);
    // View buttons are reused across projects, so resolve the project at event time.
    button.addEventListener("dragover",e=>{const target={kind:"view",projectId:getProject()?.id,id:button.dataset.view};if(!flowCompatible(flowDragState,target))return;e.preventDefault();nodeViewIndicator(button,e);});
    button.addEventListener("dragleave",()=>button.classList.remove("flow-drop-before","flow-drop-after"));
    button.addEventListener("drop",e=>{const target={kind:"view",projectId:getProject()?.id,id:button.dataset.view};if(!flowCompatible(flowDragState,target))return;e.preventDefault();const pos=nodeViewIndicator(button,e);const source=flowDragState;flowClearDrag();performFlowMove(source,target,pos);});
    button.addEventListener("keydown",e=>{if(e.altKey&&(e.key==="ArrowLeft"||e.key==="ArrowRight")){e.preventDefault();flowNudge({kind:"view",projectId:getProject()?.id,id:button.dataset.view},e.key==="ArrowLeft"?-1:1);}});
  }
}
function nodeViewIndicator(node,e){const rect=node.getBoundingClientRect();const pos=e.clientX<rect.left+rect.width/2?"before":"after";node.classList.toggle("flow-drop-before",pos==="before");node.classList.toggle("flow-drop-after",pos==="after");return pos;}

/* Vecta Flows 1.10 — teams, werkruimte-startpagina's, vermeldingen en ideeën. */
function cleanNames(value){
  return Array.isArray(value)?[...new Set(value.filter(n=>typeof n==="string"&&n.trim()).map(n=>n.trim().slice(0,100)))]:[];
}
function taskOwners(task){
  const names=Array.isArray(task?.owners)?cleanNames(task.owners):cleanNames([task?.owner]);
  return names;
}
function normalizeTaskOwners(task){
  task.owners=taskOwners(task);task.owner=task.owners[0]||"";
}
function normalizeProjectCollaboration(project){
  const before=project.groupOwners;
  project.groupOwners=Object.create(null);
  for(const name of project.groups){
    if(before&&typeof before==="object"&&Object.hasOwn(before,name))project.groupOwners[name]=cleanNames(before[name]);
  }
  const seen=new Set();
  project.ideas=Array.isArray(project.ideas)?project.ideas.filter(i=>i&&typeof i.id==="string"&&!seen.has(i.id)&&seen.add(i.id)&&typeof i.title==="string").map(i=>({
    ...i,title:i.title.slice(0,180),body:typeof i.body==="string"?i.body.slice(0,4000):"",status:["capture","consider","plan"].includes(i.status)?i.status:"capture",
    author:typeof i.author==="string"?i.author:"Onbekend",createdAt:typeof i.createdAt==="string"?i.createdAt:new Date().toISOString(),taskId:typeof i.taskId==="string"?i.taskId:null
  })):[];
}
function groupTeam(project,group){
  return cleanNames(project.groupOwners?.[group]).filter(u=>demoUsers.includes(u)&&canAccessProjectAs(project,u));
}
function makePeopleButton(names,click,locked=false,compact=false){
  names=cleanNames(names);
  const button=actionButton("",click,"team-people-button"+(compact?" team-people-compact":""));
  button.disabled=locked;button.title=names.length?names.join(", "):"Verantwoordelijken kiezen";
  button.setAttribute("aria-label",names.length?"Verantwoordelijken: "+names.join(", "):"Verantwoordelijken kiezen");
  const avatars=element("span","team-avatar-stack");
  names.slice(0,3).forEach(name=>{
    const avatar=element("span","person-avatar team-avatar",initials(name));avatar.title=name;
    avatar.dataset.person=name;avatars.appendChild(avatar);
  });
  if(!names.length)avatars.appendChild(element("span","team-empty-avatar","+"));
  button.appendChild(avatars);
  if(names.length>3)button.appendChild(element("span","team-more","+"+(names.length-3)));
  if(!compact){
    const text=names.length===0?"Niet toegewezen":names.length===1?names[0]:names[0]+" +"+(names.length-1);
    button.appendChild(element("span","team-people-label",text));
    if(!locked)button.appendChild(element("span","team-select-chevron","⌄"));
  }
  return button;
}
function openPeoplePicker(project,selected,save,title="Verantwoordelijken kiezen"){
  if(!project||!canSeeProject(project))return;
  const dialog=siteDialog(title,"Selecteer één of meerdere gebruikers uit deze werkruimte.","◉");
  dialog.classList.add("team-picker-dialog");
  const selection=new Set(cleanNames(selected));
  const allowed=demoUsers.filter(u=>canAccessProjectAs(project,u));
  const list=element("div","team-picker-list");
  const query=element("input","team-picker-search");query.type="search";query.placeholder="Zoek medewerker…";query.setAttribute("aria-label","Zoek medewerker");
  const count=element("small","muted");
  const refresh=()=>{
    list.replaceChildren();const q=query.value.trim().toLowerCase();
    const names=[...allowed,...[...selection].filter(u=>!allowed.includes(u))].filter(u=>u.toLowerCase().includes(q));
    names.forEach(user=>{
      const row=element("label","team-picker-row");
      const check=element("input");check.type="checkbox";check.checked=selection.has(user);check.value=user;
      const text=element("span","team-picker-name",user);if(!allowed.includes(user))text.appendChild(element("small","muted","Oude toewijzing"));
      check.addEventListener("change",()=>{if(check.checked&&allowed.includes(user))selection.add(user);else selection.delete(user);count.textContent=selection.size+" geselecteerd";});
      row.append(element("span","person-avatar",initials(user)),text,check);list.appendChild(row);
    });
    if(!names.length)list.appendChild(element("p","muted","Geen medewerkers gevonden."));
    count.textContent=selection.size+" geselecteerd";
  };
  query.addEventListener("input",refresh);
  const footer=element("div","delete-confirm-footer");
  footer.append(actionButton("Annuleren",()=>dialog.close(),"small-button"),actionButton("Opslaan",()=>{
    if(!canSeeProject(project))return;
    dialog.close();save([...selection].filter(u=>allowed.includes(u)||cleanNames(selected).includes(u)));
  },"primary"));
  dialog.append(query,list,count,footer);refresh();dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function makeTaskPeople(project,task){
  return makePeopleButton(taskOwners(task),()=>openPeoplePicker(project,taskOwners(task),names=>{
    if(task.archived||!canSeeProject(project)||!project.tasks.includes(task))return;
    const before=taskOwners(task);const primary=task.owner;
    task.owners=cleanNames(names);task.owner=task.owners[0]||"";
    if(!saveProjects()){task.owners=before;task.owner=primary;return;}
    render();if(document.getElementById("task-dialog").open)renderDetail();
  },"Verantwoordelijken · "+task.name),task.archived);
}
function makeGroupPeople(project,group){
  const names=cleanNames(project.groupOwners?.[group]);
  const wrap=element("div","group-people");
  const button=makePeopleButton(names,()=>openPeoplePicker(project,names,chosen=>{
    if(!canSeeProject(project)||!project.groups.includes(group))return;
    const old=project.groupOwners;project.groupOwners=Object.assign(Object.create(null),old);
    project.groupOwners[group]=cleanNames(chosen);
    if(!saveProjects()){project.groupOwners=old;return;}render();
  },"Groepsverantwoordelijken · "+group),false,true);
  button.title=names.length?"Groepsverantwoordelijken: "+names.join(", "):"Verantwoordelijken aan groep koppelen";
  wrap.append(button);return wrap;
}
function mentionComposer(input,project){
  const shell=element("div","mention-composer");
  const results=element("div","mention-suggestions");results.hidden=true;results.setAttribute("role","listbox");results.id="mention-list-"+newId();
  input.setAttribute("aria-autocomplete","list");input.setAttribute("aria-controls",results.id);
  let matches=[],cursor=0,token=null;
  const hide=()=>{results.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");matches=[];token=null;};
  const getToken=()=>{
    const pos=Number.isInteger(input.selectionStart)?input.selectionStart:input.value.length;
    const prefix=input.value.slice(0,pos);
    const match=prefix.match(/(?:^|[\s([{])@([\p{L}\p{N}_-]*)$/u);
    return match?{start:pos-match[1].length-1,end:pos,query:match[1].toLowerCase()}:null;
  };
  const pick=name=>{
    const t=getToken();if(!t||!project||!canAccessProjectAs(project,name))return;
    // Replace the token at the caret, not the entire comment.
    const suffix=input.value.slice(t.end).replace(/^[\p{L}\p{N}_-]+/u,"");
    const insert="@"+name+" ";
    input.value=input.value.slice(0,t.start)+insert+suffix;
    const p=t.start+insert.length;
    if(input.setSelectionRange)input.setSelectionRange(p,p);
    hide();input.focus();
  };
  const paint=()=>{
    results.replaceChildren();
    matches.forEach((name,index)=>{
      const row=actionButton("",()=>pick(name),"mention-suggestion"+(index===cursor?" selected":""));
      row.id=results.id+"-"+index;row.setAttribute("role","option");row.setAttribute("aria-selected",String(index===cursor));
      row.append(element("span","person-avatar",initials(name)),element("span","",name));
      row.addEventListener("mousedown",e=>e.preventDefault());results.appendChild(row);
    });
    if(!matches.length){hide();return;}
    results.hidden=false;input.setAttribute("aria-expanded","true");input.setAttribute("aria-activedescendant",results.id+"-"+cursor);
  };
  const refresh=()=>{
    token=getToken();if(!token||!project||!canSeeProject(project)){hide();return;}
    matches=demoUsers.filter(u=>canAccessProjectAs(project,u)&&u.toLowerCase().includes(token.query));
    cursor=0;paint();
  };
  input.addEventListener("input",refresh);input.addEventListener("click",refresh);
  input.addEventListener("keydown",e=>{
    if(results.hidden)return;
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();hide();}
    else if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();cursor=(cursor+(e.key==="ArrowDown"?1:-1)+matches.length)%matches.length;paint();}
    else if((e.key==="Enter"&&!e.shiftKey)||e.key==="Tab"){e.preventDefault();pick(matches[cursor]);}
  });
  input.addEventListener("blur",()=>setTimeout(()=>hide(),130));
  shell.append(input,results);return shell;
}
function navWorkspaceExpanded(id){
  const c=homeConfig();return Array.isArray(c.expandedWorkspaceIds)?c.expandedWorkspaceIds.includes(id):expandedWorkspaces.has(id);
}
function expandNavWorkspace(id){
  const c=homeConfig();if(!Array.isArray(c.expandedWorkspaceIds))c.expandedWorkspaceIds=[];
  if(!c.expandedWorkspaceIds.includes(id)){c.expandedWorkspaceIds.push(id);saveHome();}
}
function toggleNavWorkspace(id){
  const c=homeConfig();
  const old=Array.isArray(c.expandedWorkspaceIds)?c.expandedWorkspaceIds:[...expandedWorkspaces];
  c.expandedWorkspaceIds=old.includes(id)?old.filter(x=>x!==id):[...old,id];saveHome();
  const root=Array.from(document.querySelectorAll(".nav-workspace-root")).find(x=>x.dataset.workspaceId===id);
  if(!root){renderProjects();return;}
  const opened=c.expandedWorkspaceIds.includes(id);
  const tree=root.querySelector(".nav-board-tree"),chevron=root.querySelector(".nav-disclosure");
  tree.classList.toggle("nav-open",opened);tree.inert=!opened;tree.setAttribute("aria-hidden",String(!opened));
  chevron.textContent=opened?"▾":"▸";chevron.setAttribute("aria-expanded",String(opened));chevron.title=opened?"Borden inklappen":"Borden uitklappen";
  chevron.setAttribute("aria-label",chevron.title+" · "+workspaceName(id));
}
function renderWorkspaceNav(){
  const list=document.getElementById("project-list");list.replaceChildren();
  const q=sidebarQuery.trim().toLowerCase();
  for(const w of personalWorkspaces()){
    const projectsIn=projects.filter(p=>p.workspaceId===w.id&&canSeeProject(p));
    const matchWorkspace=w.name.toLowerCase().includes(q);
    const boards=q&&!matchWorkspace?projectsIn.filter(p=>p.name.toLowerCase().includes(q)):projectsIn;
    if(!matchWorkspace&&!boards.length)continue;
    const opened=!!q||navWorkspaceExpanded(w.id);
    const root=element("section","nav-workspace-root");root.dataset.workspaceId=w.id;
    const active=!homeMode&&activeWorkspaceId===w.id;
    const row=element("div","workspace-nav-item"+(active&&!workspaceOpenProjectId?" active-workspace":""));
    const chevron=actionButton(opened?"▾":"▸",()=>toggleNavWorkspace(w.id),"nav-disclosure");
    chevron.title=opened?"Borden inklappen":"Borden uitklappen";
    chevron.setAttribute("aria-label",chevron.title+" · "+w.name);chevron.setAttribute("aria-expanded",String(opened));chevron.disabled=!!q;
    const button=actionButton("",()=>switchWorkspace(w.id),"workspace-nav-link");
    if(active&&!workspaceOpenProjectId)button.setAttribute("aria-current","page");
    button.append(element("span","workspace-nav-icon",w.visibility==="private"?"⌑":"▦"),element("span","workspace-nav-name",w.name));
    button.title=w.name;
    const more=actionButton("⋯",()=>workspaceMenu(w),"workspace-menu-dot");more.title="Opties voor "+w.name;
    row.append(flowGrip({kind:"workspace",id:w.id},"Werkruimte "+w.name),chevron,button,more);
    flowDropTarget(row,{kind:"workspace",id:w.id});root.appendChild(row);
    const children=element("div","nav-board-tree"+(opened?" nav-open":""));children.inert=!opened;children.setAttribute("aria-hidden",String(!opened));const boardList=element("div","nav-board-list");
    if(!boards.length)boardList.appendChild(element("p","nav-tree-empty","Nog geen projecten"));
    boards.forEach(p=>{
      const selected=active&&workspaceOpenProjectId===p.id;
      const item=element("div","nav-board-item"+(selected?" selected":""));
      const link=actionButton("",()=>homeOpenBoard(p),"nav-board-link");link.title=p.name;
      if(selected)link.setAttribute("aria-current","page");
      link.append(element("span","nav-board-icon","▤"),element("span","nav-board-title",p.name));
      const grip=flowGrip({kind:"project",id:p.id,workspaceId:w.id},"Project "+p.name);
      item.append(grip,link);flowDropTarget(item,{kind:"project",id:p.id,workspaceId:w.id});boardList.appendChild(item);
    });
    children.appendChild(boardList);root.appendChild(children);list.appendChild(root);
  }
  if(!list.children.length)list.appendChild(element("p","workspace-no-projects",q?"Geen resultaten":"Geen toegankelijke werkruimtes"));
}
function openWorkspaceGroup(project,group){
  if(!canSeeProject(project))return;
  homeOpenBoard(project);collapsedGroups.delete(project.id+"|"+group);
  activeView="table";renderTasks();
  const rows=Array.from(document.querySelectorAll(".group-heading"));
  const target=rows.find(row=>row.dataset.groupName===group);
  if(target?.scrollIntoView)target.scrollIntoView({block:"start",behavior:"smooth"});
}
function renderWorkspaceHomeOrBoard(project){
  const list=document.getElementById("workspace-project-sections");
  const panel=document.getElementById("project-panel");
  document.getElementById("project-panel-parking").appendChild(panel);
  projectMetrics=new Map();list.replaceChildren();
  const visible=projects.filter(p=>p.workspaceId===activeWorkspaceId&&canSeeProject(p));
  const selected=!!project&&workspaceOpenProjectId===project.id;
  const mount=document.getElementById("workspace-board-mount");
  mount.hidden=!selected;
  document.getElementById("workspace-home-toolbar").hidden=selected;
  document.getElementById("workspace-overview").hidden=selected||!getWorkspace().id;
  list.hidden=selected;document.getElementById("workspace-empty").hidden=selected||visible.length>0;
  if(selected){
    document.getElementById("board-mount-content").appendChild(panel);
    document.getElementById("workspace-back").textContent="← "+workspaceName(project.workspaceId);
    const m=workspaceMetrics(project);
    document.getElementById("board-context-progress").textContent=m.tasks.length+" taken · "+m.done+" afgerond · "+m.progress+"%";
    return true;
  }
  const q=workspaceProjectQuery.trim().toLowerCase();
  const rows=visible.filter(p=>p.name.toLowerCase().includes(q)||p.groups.some(g=>g.toLowerCase().includes(q)));
  document.getElementById("workspace-project-count").textContent=visible.length+" project"+(visible.length===1?"":"en")+" in deze werkruimte";
  const colors=["#398960","#5680a1","#c59338","#a77eaa","#c77a5b","#568d89"];
  rows.forEach((p,index)=>{
    const card=element("article","workspace-home-project");
    card.style.setProperty("--project-accent",colors[visible.indexOf(p)%colors.length]);
    const head=element("div","workspace-home-project-heading");
    const grip=flowGrip({kind:"project",id:p.id,workspaceId:p.workspaceId},"Project "+p.name);
    const link=actionButton("",()=>homeOpenBoard(p),"workspace-home-project-link");
    const m=workspaceMetrics(p);
    link.append(element("span","workspace-project-book","▤"),element("span","workspace-home-project-name",p.name));
    const count=element("small","muted",m.done+" van "+m.tasks.length+" taken afgerond");
    const track=element("div","workspace-home-progress");const fill=element("span");fill.style.width=m.progress+"%";track.appendChild(fill);
    const metrics=element("div","workspace-home-project-progress");metrics.append(count,track);
    const gear=actionButton("⋯",()=>openProjectSettings(p),"workspace-project-gear");gear.title="Projectinstellingen";
    head.append(grip,link,metrics,gear);flowDropTarget(head,{kind:"project",id:p.id,workspaceId:p.workspaceId});
    card.appendChild(head);
    const groups=element("div","workspace-home-groups");
    p.groups.forEach((g,i)=>{
      const ts=p.tasks.filter(t=>!t.archived&&t.group===g);
      const done=ts.filter(t=>t.status==="done").length;
      const b=actionButton("",()=>openWorkspaceGroup(p,g),"workspace-home-group");
      const dot=element("span","workspace-home-group-dot");dot.style.background=groupColors[i%groupColors.length];
      b.append(dot,element("strong","",g),element("small","",done+"/"+ts.length));
      groups.appendChild(b);
    });
    card.appendChild(groups);list.appendChild(card);
  });
  if(visible.length&&!rows.length)list.appendChild(element("div","workspace-project-no-results","Geen projecten of groepen gevonden."));
  return false;
}
function renderMyWorkWidget(body,data,config){
  const bar=element("div","mywork-widget-toolbar");
  const filters=[["open","Open"],["today","Vandaag"],["late","Te laat"],["done","Afgerond"],["all","Alles"]];
  const filter=premiumSelect("mywork-widget-filter",filters,config.myWorkFilter||"open");
  const query=element("input");query.type="search";query.placeholder="Zoek mijn taken…";query.setAttribute("aria-label","Zoek mijn taken");
  bar.append(query,filter);body.appendChild(bar);
  const list=element("div","mywork-widget-list");body.appendChild(list);
  let expanded=false;
  const paint=()=>{
    list.replaceChildren();const q=query.value.trim().toLowerCase();
    const rows=data.mine.filter(({project,task})=>{
      const status=deadlineInfo(task).type;
      const allowed=filter.value==="all"||(filter.value==="open"?task.status!=="done":filter.value==="done"?task.status==="done":filter.value==="today"?status==="today":status==="overdue");
      return allowed&&[project.name,task.group,task.name].join(" ").toLowerCase().includes(q);
    }).sort((a,b)=>(a.task.date||"9999").localeCompare(b.task.date||"9999"));
    if(!rows.length){homeEmpty(list,"Geen taken in deze selectie.");return;}
    rows.slice(0,expanded?rows.length:8).forEach(({project,task})=>{
      const row=element("div","home-mywork-row");
      const check=actionButton(task.status==="done"?"✓":"",()=>{
        if(!canSeeProject(project)||task.archived)return;
        const old=task.status,previous=task.previousOpenStatus,auto=task.autoCompletedFrom,valid=id=>stepOptions(project).some(([key])=>key===id)&&id!=="done";
        if(old==="done"){task.status=valid(previous)?previous:"todo";delete task.previousOpenStatus;}
        else{task.previousOpenStatus=old;task.status="done";}delete task.autoCompletedFrom;
        if(!saveProjects()){task.status=old;if(auto!==undefined)task.autoCompletedFrom=auto;if(previous===undefined)delete task.previousOpenStatus;else task.previousOpenStatus=previous;return;}
        const expected=task.status,user=currentUser;renderHome();
        flowToast(expected==="done"?"Taak afgerond.":"Taak heropend.",()=>{if(currentUser!==user||!canSeeProject(project)||!project.tasks.includes(task)||task.status!==expected)return false;const before=task.previousOpenStatus;task.status=old;if(auto!==undefined)task.autoCompletedFrom=auto;else delete task.autoCompletedFrom;if(previous===undefined)delete task.previousOpenStatus;else task.previousOpenStatus=previous;if(!saveProjects()){task.status=expected;delete task.autoCompletedFrom;if(before===undefined)delete task.previousOpenStatus;else task.previousOpenStatus=before;return false;}renderHome();return true;});
      },"premium-check"+(task.status==="done"?" checked":""));check.setAttribute("aria-label",(task.status==="done"?"Heropen ":"Rond af ")+task.name);
      const button=actionButton("",()=>homeOpenBoard(project,task),"home-mywork-link");
      const info=element("span","home-row-info");info.append(element("strong","",task.name),element("small","",workspaceName(project.workspaceId)+" / "+project.name));
      const due=deadlineInfo(task);button.append(info,element("span","home-deadline home-deadline-"+due.type,due.label));
      row.append(check,button);list.appendChild(row);
    });
    if(rows.length>8)list.appendChild(actionButton(expanded?"Minder tonen":"Alle "+rows.length+" taken tonen",()=>{expanded=!expanded;paint();},"home-text-link"));
  };
  filter.addEventListener("change",()=>{config.myWorkFilter=filter.value;saveHome();expanded=false;paint();});
  query.addEventListener("input",()=>{expanded=false;paint();});paint();
}
function openMyWorkWidget(){
  const c=homeConfig();if(!c.widgets.some(w=>w.id==="tasks")){c.widgets.unshift({id:"tasks",wide:true});saveHome();}
  goHome();
  const card=Array.from(document.querySelectorAll(".home-widget")).find(n=>n.dataset.widgetId==="tasks");
  if(card?.scrollIntoView)card.scrollIntoView({block:"start",behavior:"smooth"});
}
function initCollaboration(){
  document.getElementById("workspace-back").addEventListener("click",()=>switchWorkspace(activeWorkspaceId));
  document.getElementById("board-context-settings").addEventListener("click",()=>{const p=getProject();if(p)openProjectSettings(p);});
}

/* ─── Ideas Studio: a live mindmap and actionable brainstorming ─── */
const ideaLanes=[["capture","Ideeën"],["consider","Uitwerken"],["plan","Gereed om te plannen"]];
let ideaDrag=null;
function getIdeasMode(project){
  const cfg=homeConfig();return cfg.ideaModes?.[project.id]==="brainstorm"?"brainstorm":"mindmap";
}
function setIdeasMode(project,mode){
  const cfg=homeConfig();if(!cfg.ideaModes||typeof cfg.ideaModes!=="object")cfg.ideaModes={};
  cfg.ideaModes[project.id]=mode;saveHome();renderIdeas(project);
}
function ideaTaskLink(project,idea){return project.tasks.find(t=>t.id===idea.taskId);}
function ideaPrompt(project, lane="capture", existing=null){
  if(!canSeeProject(project))return;
  const dialog=siteDialog(existing?"Idee bewerken":"Nieuw idee","Leg je gedachte vast. Je kunt deze later direct omzetten in een taak.","◇");
  dialog.classList.add("ideas-dialog");
  const form=element("form","site-prompt-form ideas-dialog-form");
  const title=element("input");title.required=true;title.maxLength=180;title.value=existing?.title||"";title.placeholder="Titel van je idee";title.setAttribute("aria-label","Titel idee");
  const body=element("textarea");body.maxLength=4000;body.value=existing?.body||"";body.placeholder="Toelichting, vragen of mogelijke aanpak…";body.setAttribute("aria-label","Toelichting idee");
  const stage=premiumSelect("",ideaLanes,existing?.status||lane);stage.setAttribute("aria-label","Brainstormfase");
  const footer=element("div","delete-confirm-footer");const submit=element("button","primary",existing?"Opslaan":"Idee toevoegen");submit.type="submit";
  footer.append(actionButton("Annuleren",()=>dialog.close(),"small-button"),submit);
  form.append(title,body,stage,footer);dialog.appendChild(form);
  form.addEventListener("submit",e=>{
    e.preventDefault();if(!canSeeProject(project)||!title.value.trim())return;
    if(existing&&!project.ideas.includes(existing))return;
    if(existing){
      const old={...existing};Object.assign(existing,{title:title.value.trim(),body:body.value,status:stage.value});
      if(!saveProjects()){Object.assign(existing,old);return;}
    }else{
      project.ideas.push({id:newId(),title:title.value.trim(),body:body.value,status:stage.value,author:currentUser,createdAt:new Date().toISOString(),taskId:null});
      if(!saveProjects()){project.ideas.pop();return;}
    }
    dialog.close();renderIdeas(project);
  });
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();title.focus();
}
async function deleteIdea(project,idea){
  if(!canSeeProject(project)||!project.ideas.includes(idea))return;
  if(!await confirmDelete("Idee verwijderen?","‘"+idea.title+"’ wordt uit de brainstorm verwijderd. Een eventuele gekoppelde taak blijft bestaan."))return;
  const prev=project.ideas;project.ideas=prev.filter(i=>i.id!==idea.id);
  if(!saveProjects()){project.ideas=prev;return;}renderIdeas(project);
}
function convertIdea(project,idea){
  if(!canSeeProject(project)||!project.ideas.includes(idea))return;
  const existing=ideaTaskLink(project,idea);if(existing){homeOpenBoard(project,existing);return;}
  const dialog=siteDialog("Omzetten naar taak","Maak vanuit ‘"+idea.title+"’ een taak. Het oorspronkelijke idee blijft behouden.","→");
  const form=element("form","site-prompt-form");
  const group=premiumSelect("",project.groups.map(g=>[g,g]));group.setAttribute("aria-label","Doelgroep");
  const label=element("label","calm-form-label","Taken in groep");label.appendChild(group);
  const title=element("input");title.value=idea.title;title.required=true;title.maxLength=180;title.setAttribute("aria-label","Taaknaam");
  const footer=element("div","delete-confirm-footer");const submit=element("button","primary","Taak maken");submit.type="submit";
  footer.append(actionButton("Annuleren",()=>dialog.close(),"small-button"),submit);
  form.append(title,label,footer);dialog.appendChild(form);
  form.addEventListener("submit",e=>{
    e.preventDefault();
    if(!canSeeProject(project)||ideaTaskLink(project,idea)||!title.value.trim()||!project.groups.includes(group.value))return;
    const owners=groupTeam(project,group.value);
    const task={id:newId(),name:title.value.trim(),description:idea.body,owner:owners[0]||"",owners,group:group.value,status:"todo",priority:"normal",date:"",archived:false,subitems:[],attachments:[],comments:[],ideaId:idea.id};
    const old=idea.taskId;idea.taskId=task.id;project.tasks.push(task);
    if(!saveProjects()){project.tasks.pop();idea.taskId=old;return;}
    dialog.close();renderIdeas(project);flowToast("Taak aangemaakt vanuit brainstorm.");
  });
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();title.focus();
}
function moveIdea(project,idea,lane,target=null,after=false){
  if(!canSeeProject(project)||!project.ideas.includes(idea)||!ideaLanes.some(([k])=>k===lane))return false;
  const before=[...project.ideas];const old=idea.status;let next=before.filter(i=>i!==idea);
  const idx=target?next.findIndex(i=>i.id===target.id):-1;
  if(idx>=0)next.splice(idx+(after?1:0),0,idea);else{
    let last=-1;next.forEach((v,i)=>{if(v.status===lane)last=i;});next.splice(last<0?next.length:last+1,0,idea);
  }
  if(old===lane&&next.every((v,i)=>v===before[i]))return false;
  return flowArrayChange({before,next,read:()=>project.ideas,write:order=>{project.ideas=order;},save:saveProjects,message:"Idee verplaatst.",guard:()=>projects.includes(project)&&canSeeProject(project),signature:arr=>JSON.stringify(arr.map(i=>[i.id,i.status])),extra:{apply:()=>{idea.status=lane;},rollback:()=>{idea.status=old;},matches:()=>idea.status===lane}});
}
function renderBrainstorm(project,root){
  const lanes=element("div","brainstorm-lanes");
  ideaLanes.forEach(([key,label])=>{
    const col=element("section","brainstorm-lane");
    const notes=project.ideas.filter(i=>i.status===key);
    const header=element("div","brainstorm-lane-header");header.append(element("h3","",label),element("span","brainstorm-count",String(notes.length)),actionButton("+",()=>ideaPrompt(project,key),"brainstorm-add"));col.appendChild(header);
    col.addEventListener("dragover",e=>{if(ideaDrag?.projectId===project.id){e.preventDefault();col.classList.add("idea-drop-target");}});
    col.addEventListener("dragleave",e=>{if(!col.contains(e.relatedTarget))col.classList.remove("idea-drop-target");});
    col.addEventListener("drop",e=>{
      if(ideaDrag?.projectId!==project.id)return;
      e.preventDefault();e.stopPropagation();const item=project.ideas.find(i=>i.id===ideaDrag.id);ideaDrag=null;if(item)moveIdea(project,item,key);
    });
    notes.forEach(idea=>{
      const card=element("article","brainstorm-note");
      const top=element("div","brainstorm-note-top");
      const grip=actionButton("⠿",()=>ideaPrompt(project,key,idea),"flow-grip");grip.title="Sleep idee of klik om fase te wijzigen";grip.draggable=true;
      grip.addEventListener("dragstart",e=>{ideaDrag={projectId:project.id,id:idea.id};if(e.dataTransfer){e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","brainstorm-"+idea.id);}});
      grip.addEventListener("dragend",()=>{ideaDrag=null;document.querySelectorAll(".idea-drop-target").forEach(n=>n.classList.remove("idea-drop-target"));});
      top.append(grip,element("span","brainstorm-author",idea.author),actionButton("⋯",()=>openIdeaMenu(project,idea),"brainstorm-more"));
      const link=actionButton(idea.title,()=>ideaPrompt(project,key,idea),"brainstorm-title");
      card.append(top,link);
      if(idea.body)card.appendChild(element("p","brainstorm-body",idea.body));
      const task=ideaTaskLink(project,idea);
      const bottom=element("div","brainstorm-note-foot");
      bottom.append(element("small","muted",dateTime(idea.createdAt)),actionButton(task?"↗ Taak openen":"→ Maak taak",()=>convertIdea(project,idea),"brainstorm-convert"));
      card.appendChild(bottom);
      card.addEventListener("dragover",e=>{if(ideaDrag?.projectId===project.id&&ideaDrag.id!==idea.id){e.preventDefault();e.stopPropagation();card.classList.add("idea-drop-target");}});
      card.addEventListener("dragleave",()=>card.classList.remove("idea-drop-target"));
      card.addEventListener("drop",e=>{if(ideaDrag?.projectId!==project.id||ideaDrag.id===idea.id)return;e.preventDefault();e.stopPropagation();const moved=project.ideas.find(i=>i.id===ideaDrag.id);ideaDrag=null;const rect=card.getBoundingClientRect();if(moved)moveIdea(project,moved,key,idea,e.clientY>rect.top+rect.height/2);});
      col.appendChild(card);
    });
    if(!notes.length)col.appendChild(element("p","brainstorm-empty","Sleep een idee hierheen of voeg er één toe."));
    lanes.appendChild(col);
  });
  root.appendChild(lanes);
}
function openIdeaMenu(project,idea){
  const dialog=siteDialog(idea.title,"","◇");const menu=element("div","calm-menu");
  const option=(text,fn,cls="calm-menu-option")=>menu.appendChild(actionButton(text,()=>{dialog.close();fn();},cls));
  option("Idee bewerken",()=>ideaPrompt(project,idea.status,idea));
  option(ideaTaskLink(project,idea)?"Taak openen":"Omzetten naar taak",()=>convertIdea(project,idea));
  option("Idee verwijderen",()=>deleteIdea(project,idea),"calm-menu-option calm-danger");
  const foot=element("div","delete-confirm-footer");foot.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(menu,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function renderMindmap(project,root){
  // Live structure: nodes refer to the real project, groups, tasks and subitems.
  const canvas=element("div","mindmap-canvas");
  const rootNode=element("div","mindmap-root-node");
  rootNode.append(element("small","","PROJECT"),element("strong","",project.name));canvas.appendChild(rootNode);
  const branches=element("div","mindmap-branches");
  const taskNode=(task,node,depth)=>{
    const box=element("div","mindmap-task-node");
    const button=actionButton("",()=>{
      if(node===task)homeOpenBoard(project,task);
      else{homeOpenBoard(project);openSubitem(task,node);}
    },"mindmap-node-link");
    const status=element("span","mindmap-status "+stepClass(node.status));status.title=stepOptions(project).find(([id])=>id===node.status)?.[1]||node.status;
    button.append(status,element("strong","",node.name),element("span","mindmap-open","↗"));
    box.appendChild(button);
    if(node.subitems?.length){
      const children=element("div","mindmap-children");
      node.subitems.forEach(sub=>children.appendChild(taskNode(task,sub,depth+1)));box.appendChild(children);
    }
    return box;
  };
  project.groups.forEach((group,i)=>{
    const branch=element("section","mindmap-branch");branch.style.setProperty("--mind-color",groupColors[i%groupColors.length]);
    const tasks=project.tasks.filter(t=>t.group===group&&!t.archived);
    const groupNode=actionButton("",()=>openWorkspaceGroup(project,group),"mindmap-group-node");
    groupNode.append(element("strong","",group),element("small","",tasks.length+" taken"));
    const groupHead=element("div","mindmap-group-head");
    const add=actionButton("+",async()=>{
      const name=(await promptSite("Nieuwe taak in "+group))?.trim();
      if(name&&getProject()===project&&canSeeProject(project))addTaskToGroup(name,group);
    },"mindmap-add-task");add.title="Taak toevoegen aan "+group;add.setAttribute("aria-label",add.title);
    groupHead.append(groupNode,add);branch.appendChild(groupHead);
    const children=element("div","mindmap-branch-nodes");
    tasks.forEach(t=>children.appendChild(taskNode(t,t,0)));
    if(!tasks.length)children.appendChild(element("p","mindmap-no-task","Nog geen taken"));
    branch.appendChild(children);branches.appendChild(branch);
  });
  canvas.appendChild(branches);root.appendChild(canvas);
}
function renderIdeas(project){
  if(!project||!canSeeProject(project))return;
  const root=document.getElementById("ideas-view");root.replaceChildren();
  const mode=getIdeasMode(project);
  const toolbar=element("div","ideas-toolbar");
  const nav=element("div","ideas-mode-tabs");
  for(const [id,title] of [["mindmap","Mindmap"],["brainstorm","Brainstorm"]]){
    const b=actionButton(title,()=>setIdeasMode(project,id),"ideas-mode-tab"+(mode===id?" active":""));b.setAttribute("aria-pressed",String(mode===id));nav.appendChild(b);
  }
  toolbar.append(nav,element("p","muted",mode==="mindmap"?"Een visuele kaart van de bestaande projectstructuur. Klik op een onderdeel om het te openen.":"Verzamel ideeën, werk ze uit en maak er taken van."));
  if(mode==="brainstorm")toolbar.appendChild(actionButton("+ Nieuw idee",()=>ideaPrompt(project),"primary"));
  else toolbar.appendChild(actionButton("+ Groep",addGroup,"small-button"));
  root.appendChild(toolbar);
  if(mode==="brainstorm")renderBrainstorm(project,root);else renderMindmap(project,root);
}

// V1.11 — native inline navigation, status palette, direct updates, file drops and column sizing.
function renderBreadcrumb(workspace=null,project=null){
 const loc=document.getElementById("workspace-location"),brand=document.getElementById("breadcrumb-home");
 brand.title="Naar Home";brand.setAttribute("aria-label","Vecta Flows Home");
 loc.replaceChildren();
 if(!workspace){loc.append(element("span","breadcrumb-current","Home"));return;}
 if(!project){loc.append(element("span","breadcrumb-current",workspace.name));return;}
 loc.append(actionButton(workspace.name,()=>switchWorkspace(workspace.id),"breadcrumb-link"),element("span","crumb-separator","›"),element("span","breadcrumb-current",project.name));
}
function updateBoardTitleMetrics(){
 const project=getProject(),info=document.getElementById("board-context-progress"),gear=document.getElementById("board-context-settings");
 const visible=!homeMode&&project&&workspaceOpenProjectId===project.id;
 info.hidden=!visible;gear.hidden=!visible;
 if(visible){const m=workspaceMetrics(project);info.textContent=m.tasks.length+" taken · "+m.done+" afgerond · "+m.progress+"%";}
}
const boardDefaultWidths={task:340,people:155,status:150,priority:120,deadline:165,files:100,comments:114,actions:84};
const boardMinWidths={task:200,people:100,status:105,priority:92,deadline:130,files:70,comments:70,actions:74};
function widthConfig(){
 const config=homeConfig();if(!config.columnWidths||typeof config.columnWidths!=="object"||Array.isArray(config.columnWidths))config.columnWidths={};
 const id=getProject()?.id;if(!id)return {};
 if(!config.columnWidths[id]||typeof config.columnWidths[id]!=="object")config.columnWidths[id]={};
 return config.columnWidths[id];
}
function columnWidth(key){const v=Number(widthConfig()[key]);return Number.isFinite(v)&&v>0?Math.max(boardMinWidths[key],Math.min(850,v)):boardDefaultWidths[key];}
function applyColumnWidths(){
 const group=document.getElementById("board-colgroup"),table=document.getElementById("task-list")?.parentNode;
 if(!group||!table)return;
 let total=0;for(const col of Array.from(group.children)){const w=columnWidth(col.dataset.columnKey);if(!w)continue;col.style.width=w+"px";total+=w;}
 table.style.width=total+"px";table.style.minWidth=total+"px";
}
function makeColumnResize(key,label){
 const handle=element("span","column-resize");handle.tabIndex=0;handle.setAttribute("role","separator");handle.setAttribute("aria-orientation","vertical");handle.setAttribute("aria-label","Breedte "+label+" aanpassen");handle.title="Sleep om de breedte aan te passen · dubbelklik voor standaard";
 const set=(w,persist)=>{const widths=widthConfig();widths[key]=Math.max(boardMinWidths[key],Math.min(850,Math.round(w)));applyColumnWidths();handle.setAttribute("aria-valuenow",String(widths[key]));if(persist)saveHome();};
 handle.setAttribute("aria-valuemin",String(boardMinWidths[key]));handle.setAttribute("aria-valuemax","850");handle.setAttribute("aria-valuenow",String(columnWidth(key)));
 handle.addEventListener("pointerdown",e=>{if(e.button!==undefined&&e.button!==0)return;e.preventDefault();e.stopPropagation();const start=e.clientX,w=columnWidth(key);handle.setPointerCapture?.(e.pointerId);document.body.classList.add("resizing-columns");const move=ev=>set(w+ev.clientX-start,false);const end=()=>{handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",end);handle.removeEventListener("pointercancel",end);document.body.classList.remove("resizing-columns");saveHome();};handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",end);handle.addEventListener("pointercancel",end);});
 handle.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();set(columnWidth(key)+(e.key==="ArrowLeft"?-12:12),true);}});
 handle.addEventListener("dblclick",e=>{e.preventDefault();set(boardDefaultWidths[key],true);});return handle;
}
function statusPalette(project,target,parent=null){
 const label=stepOptions(project).find(([key])=>key===target.status)?.[1]||target.status;
 const button=actionButton(label,()=>openStatusPalette(project,target,parent),"status status-palette-button "+stepClass(target.status));
 button.disabled=!!(parent?.archived||target.archived);button.setAttribute("aria-label","Status: "+label);button.setAttribute("aria-haspopup","dialog");return button;
}
function openStatusPalette(project,target,parent=null){
 if(!project||!canSeeProject(project)||target.archived||parent?.archived)return;
 const dialog=siteDialog("Status wijzigen","Kies een status voor "+target.name+".","◫");dialog.classList.add("status-palette-dialog");
 const list=element("div","status-palette-list");
 for(const [id,label] of stepOptions(project)){
   const b=actionButton("",()=>{if(!canSeeProject(project))return;if(!setHierarchyStatus(project,parent||target,target,id))return;dialog.close();render();if(document.getElementById("task-dialog").open)renderDetail();},"status-palette-choice");
   b.append(element("span","status-swatch "+stepClass(id),label),element("span","status-palette-check",target.status===id?"✓":""));b.setAttribute("aria-pressed",String(target.status===id));list.appendChild(b);
 }
 const footer=element("div","delete-confirm-footer");footer.append(actionButton("✎ Opties bewerken",()=>{dialog.close();openStepManager(project);},"small-button"),actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function updateButton(task,item=null){
 const count=(item||task).comments.length;
 const b=actionButton("",()=>{if(item){openSubitem(task,item);}else openTask(task.id,"updates");const area=item?Array.from(document.querySelectorAll(".subcomment-panel")).find(x=>x.dataset.subitemId===item.id):document.querySelector(".task-updates-section");if(area){area.scrollIntoView?.({behavior:"smooth",block:"start"});area.querySelector("textarea")?.focus();}},"task-update-bubble"+(count?" has-updates":""));
 const icon=element("span","task-update-icon","");icon.textContent="";icon.setAttribute("aria-hidden","true");b.append(icon,element("span","task-update-count",count?String(count):""));b.title=count+" updates bekijken of toevoegen";b.setAttribute("aria-label",b.title);return b;
}
function isFileDrag(e){return Array.from(e.dataTransfer?.types||[]).includes("Files")||!!e.dataTransfer?.files?.length;}
function wireFileDrop(node,task){
 if(task.archived)return;
 node.addEventListener("dragover",e=>{if(!isFileDrag(e))return;e.preventDefault();e.stopPropagation();node.classList.add("file-drop-active");if(e.dataTransfer)e.dataTransfer.dropEffect="copy";});
 node.addEventListener("dragleave",e=>{if(!node.contains(e.relatedTarget))node.classList.remove("file-drop-active");});
 node.addEventListener("drop",async e=>{if(!isFileDrag(e))return;e.preventDefault();e.stopPropagation();node.classList.remove("file-drop-active");const files=Array.from(e.dataTransfer.files||[]);let count=0;for(const file of files){if(await attachFile(task,file))count++;}if(count){renderTasks();flowToast(count+" bestand"+(count===1?"":"en")+" toegevoegd aan "+task.name+".");}});
}
function createUploadDropzone(task){
 const zone=element("div","file-drop-zone");const upload=element("input");upload.type="file";upload.multiple=true;upload.setAttribute("aria-label","Bestanden toevoegen");
 const select=actionButton("Bestanden kiezen",()=>upload.click(),"small-button");
 const hint=element("strong","","Sleep bestanden of afbeeldingen hierheen");zone.append(hint,element("small","muted","Maximaal 512 KB per bestand"),select,upload);upload.hidden=true;
 upload.addEventListener("change",async()=>{const files=Array.from(upload.files||[]);let count=0;for(const file of files)if(await attachFile(task,file))count++;upload.value="";if(count){renderTasks();flowToast(count+" bestand"+(count===1?"":"en")+" toegevoegd aan "+task.name+".");}});
 wireFileDrop(zone,task);return zone;
}
function initV111(){
 document.getElementById("breadcrumb-home").addEventListener("click",goHome);
 document.addEventListener("dragover",e=>{if(isFileDrag(e))e.preventDefault();});
 document.addEventListener("drop",e=>{if(isFileDrag(e))e.preventDefault();});
}

// V1.12 — projectautomatisering en lokaal activiteitenlogboek.
// Geen achtergrondservice; regels worden bij een geslaagde lokale bewerking verwerkt.
let flowAuditBaseline=null;
function flowCompletionRules(project) {
  const raw=project.completionAutomation;
  return {archive:raw?.archive===true,group:typeof raw?.group==="string"&&project.groups.includes(raw.group)?raw.group:""};
}
function flowCompletionReady(task) {
  return task.status==="done"&&flattenSubitems(task).every(n=>n.status==="done");
}
function flowCanManageRules(project){
  return canSeeProject(project)&&(project.owner===currentUser||workspaceForProject(project)?.owner===currentUser);
}
function flowAuditSnapshot(project) {
  function snapNode(node,task,parent,depth) {
    return {id:node.id,taskId:task.id,parentId:parent?.id||"",name:String(node.name||""),depth,
      fields:{Naam:node.name,Status:stepOptions(project).find(([id])=>id===node.status)?.[1]||node.status,
        Deadline:node.date||"",Startdatum:node.startDate||"",
        Afhankelijkheden:JSON.stringify(Array.isArray(node.dependsOn)?node.dependsOn:[]),
        ...(depth===0?{Verantwoordelijken:taskOwners(node).join(", "),Prioriteit:premiumFieldValue(project,"priority",node.priority),Groep:node.group,Archief:node.archived?"Gearchiveerd":"Actief"}:{}),
        Updates:(node.comments||[]).length,Bestanden:(node.attachments||[]).length},
      description:typeof node.description==="string"?node.description:"",
      ready:depth===0&&flowCompletionReady(node),archived:!!task.archived,
      comments:(node.comments||[]).map(c=>c.id),attachments:(node.attachments||[]).map(f=>f.id)};
  }
  const nodes=new Map();
  function visit(node,task,parent,depth){nodes.set(node.id,snapNode(node,task,parent,depth));for(const child of node.subitems||[])visit(child,task,node,depth+1);}
  for(const task of project.tasks)visit(task,task,null,0);
  const fields={Projectnaam:project.name,Werkruimte:project.workspaceId,Groepen:project.groups.join(" · "),
    "Groepsverantwoordelijken":JSON.stringify(project.groupOwners||{}),
    "Statusopties":stepOptions(project).map(([k,v])=>v).join(" · "),
    "Kolomtitels":JSON.stringify(project.columnLabels||{}),
    "Automatisch archiveren":flowCompletionRules(project).archive?"Aan":"Uit",
    "Automatisch verplaatsen":flowCompletionRules(project).group||"Uit"};
  return {fields,nodes};
}
function resetFlowAudit(){flowAuditBaseline=new Map(projects.map(p=>[p.id,flowAuditSnapshot(p)]));}
function stageFlowAutomation(){
  const changes=[];
  if(flowAuditBaseline)for(const project of projects){
    if(!canSeeProject(project))continue;
    const before=flowAuditBaseline.get(project.id);if(!before)continue;
    const rules=flowCompletionRules(project);if(!rules.archive&&!rules.group)continue;
    for(const task of project.tasks){
      const previous=before.nodes.get(task.id);
      if(!previous||previous.ready||task.archived||!flowCompletionReady(task))continue;
      const change={project,task,group:task.group,archived:task.archived,actions:[]};
      if(rules.group&&task.group!==rules.group){task.group=rules.group;change.actions.push("Verplaatst naar "+rules.group);}
      if(rules.archive){task.archived=true;change.actions.push("Gearchiveerd");}
      if(change.actions.length)changes.push(change);
    }
  }
  return {changes,rollback(){for(const c of changes){c.task.group=c.group;c.task.archived=c.archived;}},
    commit(){if(changes.length)flowToast(changes.length===1?"Automatisering · "+changes[0].actions.join(" · ")+".":changes.length+" taken automatisch verwerkt.");}};
}
function flowLogValue(value){
  if(value===undefined||value===null||value==="")return "—";
  return String(value).slice(0,240);
}
function stageFlowAudit(automationChanges=[]){
  const modified=[];
  if(flowAuditBaseline)for(const project of projects){
    if(!canSeeProject(project))continue;
    const prev=flowAuditBaseline.get(project.id),next=flowAuditSnapshot(project),events=[];
    const time=new Date().toISOString();
    const add=(action,name,taskId,from,to,actor=currentUser)=>events.push({id:newId(),action,name:flowLogValue(name),taskId:taskId||"",from:flowLogValue(from),to:flowLogValue(to),author:actor,createdAt:time});
    if(!prev){add("Project aangemaakt",project.name,"","","");}
    else{
      for(const [key,val] of Object.entries(next.fields))if(prev.fields[key]!==val){add(key,project.name,"",key==="Werkruimte"?workspaceName(prev.fields[key]):prev.fields[key],key==="Werkruimte"?workspaceName(val):val);}
      for(const [id,n] of next.nodes){
        const p=prev.nodes.get(id),kind=n.depth?"Subtaak":"Taak";
        if(!p){add(kind+" aangemaakt",n.name,n.taskId,"","");continue;}
        for(const [key,val] of Object.entries(n.fields)){
          if(key==="Updates"||key==="Bestanden"||val===p.fields[key])continue;
          if(key==="Afhankelijkheden"){
            const names=(raw,source)=>{try{return JSON.parse(raw).map(id=>source.nodes.get(id)?.name||"Verwijderde taak").join(", ");}catch{return "";}}
            add(key,n.name,n.taskId,names(p.fields[key],prev),names(val,next));
          }else add(key,n.name,n.taskId,p.fields[key],val);
        }
        if(p.description!==n.description)add("Omschrijving gewijzigd",n.name,n.taskId,"","");
        if(p.parentId!==n.parentId)add(kind+" verplaatst",n.name,n.taskId,prev.nodes.get(p.parentId)?.name||"",next.nodes.get(n.parentId)?.name||"");
        for(const key of ["comments","attachments"]){
          const added=n[key].filter(id=>!p[key].includes(id)).length,removed=p[key].filter(id=>!n[key].includes(id)).length;
          const name=key==="comments"?"Update":"Bestand";
          if(added)add(name+(added>1?"en toegevoegd":" toegevoegd"),n.name,n.taskId,"",added);
          if(removed)add(name+(removed>1?"en verwijderd":" verwijderd"),n.name,n.taskId,"",removed);
        }
      }
      for(const [id,n] of prev.nodes)if(!next.nodes.has(id))add((n.depth?"Subtaak":"Taak")+" verwijderd",n.name,n.taskId,"","");
      for(const c of automationChanges.filter(c=>c.project===project))add("Automatisering",c.task.name,c.task.id,"",c.actions.join(" · "),"Vecta Flows");
    }
    if(events.length){
      modified.push([project,project.flowActivity]);const old=Array.isArray(project.flowActivity)?project.flowActivity:[];
      project.flowActivity=[...old,...events].slice(-250);
    }
  }
  return {rollback(){for(const [p,old] of modified){if(old===undefined)delete p.flowActivity;else p.flowActivity=old;}}};
}
function openFlowAutomation(project){
  if(!flowCanManageRules(project)){showSiteNotice("Alleen de eigenaar van het project of de werkruimte kan automatiseringen wijzigen.");return;}
  const dialog=siteDialog("Automatiseringen",project.name+" · Regels voor dit bord, standaard uit.","⚡");
  dialog.classList.add("flow-automation-dialog");
  const rules=flowCompletionRules(project),form=element("form","flow-automation-form");
  const archive=element("input");archive.type="checkbox";archive.checked=rules.archive;
  const label=element("label","flow-rule-row");const copy=element("span");copy.append(element("strong","","Afronden → archief"),element("small","muted","Archiveer een taak zodra de hoofdtaak én alle onderliggende subtaken klaar zijn."));label.append(archive,copy);
  const groupLabel=element("label","flow-rule-group","Afronden → verplaatsen naar groep");
  const group=premiumSelect("",[["","Niet verplaatsen"],...project.groups.map(g=>[g,g])],rules.group);groupLabel.append(group);
  form.append(label,groupLabel,element("p","muted","De regels gelden voor nieuwe afrondingen, niet met terugwerkende kracht. Archiveren is geen verwijderen; je kunt taken vanuit het archief herstellen. Een lokale regel werkt wanneer je een wijziging opslaat."));
  const footer=element("div","delete-confirm-footer"),submit=element("button","primary","Opslaan");submit.type="submit";footer.append(actionButton("Annuleren",()=>dialog.close(),"small-button"),submit);form.append(footer);dialog.append(form);
  form.addEventListener("submit",e=>{e.preventDefault();if(!flowCanManageRules(project))return;
    const old=project.completionAutomation;project.completionAutomation={archive:archive.checked,group:project.groups.includes(group.value)?group.value:""};
    if(!saveProjects()){if(old===undefined)delete project.completionAutomation;else project.completionAutomation=old;return;}
    dialog.close();render();flowToast("Automatiseringen opgeslagen.");});
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function openFlowActivity(project,taskId=""){
  if(!canSeeProject(project))return;
  const dialog=siteDialog("Activiteitenlogboek",project.name+(taskId?" · Taakgeschiedenis":" · Laatste 250 wijzigingen in dit project"),"◷");
  dialog.classList.add("flow-audit-dialog");
  const filter=element("input");filter.type="search";filter.placeholder="Zoek wijziging, taak of gebruiker…";filter.setAttribute("aria-label","Activiteiten zoeken");
  const list=element("div","flow-audit-list");
  const paint=()=>{
    list.replaceChildren();if(!canSeeProject(project)){dialog.close();return;}
    const q=filter.value.trim().toLowerCase();
    const events=(Array.isArray(project.flowActivity)?project.flowActivity:[]).filter(e=>e&&typeof e.action==="string"&&(!taskId||e.taskId===taskId)).slice().reverse();
    const matches=events.filter(e=>[e.action,e.name,e.from,e.to,e.author].some(v=>String(v||"").toLowerCase().includes(q)));
    if(!matches.length)list.append(element("p","muted",q?"Geen passende wijzigingen.":"Nieuwe wijzigingen vanaf v1.12 verschijnen hier."));
    for(const e of matches){
      const row=element("article","flow-audit-row"),time=element("small","muted",dateTime(e.createdAt)),content=element("div");
      content.append(element("strong","",String(e.action)+" · "+String(e.name||"")),element("small","muted",String(e.author||"Onbekend")));
      if(e.from!=="—"||e.to!=="—")content.append(element("p","",e.from!=="—"?String(e.from)+" → "+String(e.to):String(e.to||"")));
      row.append(content,time);
      const task=project.tasks.find(t=>t.id===e.taskId);if(task&&!taskId)row.append(actionButton("Open taak",()=>{dialog.close();homeOpenBoard(project,task);},"small-button"));
      list.append(row);
    }
  };
  filter.addEventListener("input",paint);dialog.append(filter,list,element("p","muted","Lokaal logboek; dit is nog geen onveranderbaar server-auditlog."));const foot=element("div","delete-confirm-footer");foot.append(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(foot);
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});paint();dialog.showModal();filter.focus();
}

/* Vecta Flows 1.12 — persoonlijke meldingen (lokale versie). */
let notificationPreferences=Object.create(null);
const flowNotificationKinds={deadline:"Deadline nadert",overdue:"Deadline verstreken",assignment:"Nieuwe taak toegewezen",mention:"Vermelding via @",status:"Status gewijzigd"};
function notificationPrefs(user=currentUser){
  const value=notificationPreferences[user]||{};
  return {deadline:value.deadline===true,overdue:value.overdue===true,assignment:value.assignment===true,mention:value.mention!==false,status:value.status===true,days:Number.isInteger(value.days)&&value.days>=0&&value.days<=365?value.days:3};
}
function loadNotificationPreferences(settings){
  notificationPreferences=Object.create(null);
  const incoming=settings?.notificationPreferences;
  if(incoming&&typeof incoming==="object"&&!Array.isArray(incoming))for(const user of demoUsers){
    if(incoming[user]&&typeof incoming[user]==="object")notificationPreferences[user]={...incoming[user]};
    if(notificationPreferences[user])notificationPreferences[user]=notificationPrefs(user);
  }
}
function notificationOwnerRows(task){
  const rows=[];
  const walk=(node,parentOwners)=>{
    const direct=node===task||Array.isArray(node.owners)||typeof node.owner==="string";
    const owners=direct?taskOwners(node):parentOwners;
    rows.push({node,owners,direct});
    for(const child of node.subitems||[])walk(child,owners);
  };
  walk(task,[]);return rows;
}
function stageNotificationChanges(){
  const changed=[];
  try{
    // Compare the successfully stored snapshot rather than rendering, so a failed save never emits a notification.
    const before=JSON.parse(projectReadSnapshot||"[]");
    const oldTasks=new Map(before.flatMap(p=>(p.tasks||[]).map(t=>[t.id,t])));
    const now=new Date().toISOString();
    for(const project of projects){
      if(!canSeeProject(project))continue;
      for(const task of project.tasks){
        const old=oldTasks.get(task.id);
        if(task.archived&&old?.archived)continue;
        const oldRows=new Map(old?notificationOwnerRows(old).map(row=>[row.node.id,row]):[]);
        const entries=[];
        for(const row of notificationOwnerRows(task)){
          const {node,owners,direct}=row;
          const previous=oldRows.get(node.id);
          for(const user of owners){
            if(user===currentUser||!demoUsers.includes(user)||!canAccessProjectAs(project,user))continue;
            const prefs=notificationPrefs(user);
            if(prefs.assignment&&direct&&!previous?.owners.includes(user))
              entries.push({kind:"assignment",recipient:user,nodeId:node.id,actor:currentUser,createdAt:now,id:newId()});
            if(prefs.status&&previous&&(previous.node.status||(previous.node.done?"done":"todo"))!==node.status){
              const from=stepOptions(project).find(([id])=>id===(previous.node.status||(previous.node.done?"done":"todo")))?.[1]||"Onbekend";
              const to=stepOptions(project).find(([id])=>id===node.status)?.[1]||String(node.status);
              entries.push({kind:"status",recipient:user,nodeId:node.id,actor:currentUser,createdAt:now,id:newId(),from,to});
            }
          }
        }
        if(entries.length){
          changed.push([task,task.flowNotifications]);
          task.flowNotifications=[...(Array.isArray(task.flowNotifications)?task.flowNotifications:[]),...entries].slice(-150);
        }
      }
    }
  }catch(error){console.warn("Meldingshistorie kon niet worden bijgewerkt.",error);for(const [task,previous] of changed){if(previous===undefined)delete task.flowNotifications;else task.flowNotifications=previous;}changed.length=0;}
  return {rollback(){for(const [task,previous] of changed){if(previous===undefined)delete task.flowNotifications;else task.flowNotifications=previous;}}};
}
function flowDeadlineDays(date,now){
  if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const [y,m,d]=date.split("-").map(Number),target=new Date(y,m-1,d);
  if(dateKey(target)!==date)return null;
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  return Math.round((target-today)/86400000);
}
function getFlowNotifications(now=new Date()){
  const prefs=notificationPrefs();
  const list=[];
  for(const project of projects.filter(canSeeProject))for(const task of project.tasks){
    const rows=notificationOwnerRows(task),rowById=new Map(rows.map(row=>[row.node.id,row]));
    for(const {node,owners} of rows){
      const subitem=node===task?null:node;
      if(prefs.mention)for(const comment of node.comments||[]){
        if(comment.author!==currentUser&&(comment.mentions||[]).includes(currentUser))
          list.push({project,task,subitem,comment,kind:"mention",title:comment.author+" heeft je getagd",createdAt:comment.createdAt,key:currentUser+"|"+comment.id});
      }
      if(task.archived||node.status==="done"||!owners.includes(currentUser))continue;
      const days=flowDeadlineDays(node.date,now);
      if(days===null)continue;
      const kind=days<0?"overdue":"deadline";
      if(kind==="overdue"?!prefs.overdue:!prefs.deadline||days>prefs.days)continue;
      const title=days<0?"Deadline verstreken · "+Math.abs(days)+" d. te laat":days===0?"Vervalt vandaag":days===1?"Vervalt morgen":"Deadline over "+days+" dagen";
      let occurred=new Date(node.date+"T12:00:00");
      occurred.setDate(occurred.getDate()+(kind==="overdue"?1:-prefs.days));
      if(occurred>now)occurred=now;
      list.push({project,task,subitem,kind,title,createdAt:occurred.toISOString(),key:currentUser+"|"+kind+"|"+node.id+"|"+node.date});
    }
    for(const event of Array.isArray(task.flowNotifications)?task.flowNotifications:[]){
      if(!event||event.recipient!==currentUser||!["assignment","status"].includes(event.kind)||!prefs[event.kind])continue;
      const row=rowById.get(event.nodeId);
      if(!row||!row.owners.includes(currentUser)||typeof event.id!=="string"||typeof event.createdAt!=="string")continue;
      const title=event.kind==="assignment"?(event.actor||"Collega")+" heeft je een taak toegewezen":(event.actor||"Collega")+" · "+String(event.from||"—")+" → "+String(event.to||"—");
      list.push({project,task,subitem:row.node===task?null:row.node,kind:event.kind,title,createdAt:event.createdAt,key:currentUser+"|event|"+event.id});
    }
  }
  return [...new Map(list.map(item=>[item.key,item])).values()].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||a.key.localeCompare(b.key));
}
function openNotificationSettings(){
  const user=currentUser,configured=notificationPrefs(user);
  const dialog=siteDialog("Meldingsinstellingen","Persoonlijk voor "+user+". Kies welke meldingen je in het belletje wilt ontvangen.","⚙");
  dialog.classList.add("flow-notification-settings");
  const table=element("div","flow-notification-options");
  const heading=element("div","flow-notification-option-head");heading.append(element("strong","","Gebeurtenis"),element("strong","","Bel"));table.appendChild(heading);
  const draft={...configured};
  const descriptions={deadline:"Voor open taken en subtaken die aan jou zijn gekoppeld.",overdue:"Eenmalig per verlopen deadline.",assignment:"Wanneer een collega jou als verantwoordelijke toevoegt.",mention:"Wanneer een collega je in een opmerking noemt.",status:"Wanneer een collega de status van jouw taak of subtaak wijzigt."};
  for(const [key,label] of Object.entries(flowNotificationKinds)){
    const row=element("label","flow-notification-option");
    const meta=element("span");meta.append(element("strong","",label),element("small","muted",descriptions[key]));
    const check=element("input");check.type="checkbox";check.checked=draft[key];check.setAttribute("aria-label",label+" via het belletje");check.addEventListener("change",()=>{draft[key]=check.checked;});
    row.append(meta,check);table.appendChild(row);
  }
  const time=element("label","flow-notification-timing","Herinnering: aantal dagen vooraf");
  const daysInput=element("input");daysInput.type="number";daysInput.min="0";daysInput.max="365";daysInput.step="1";daysInput.inputMode="numeric";daysInput.value=String(draft.days);daysInput.style.width="92px";daysInput.setAttribute("aria-label","Aantal dagen voor de deadline");
  time.appendChild(daysInput);
  const timingHint=element("p","muted","0 = op de dag van de deadline. Kies zelf een geheel aantal dagen (0–365).");
  const timingError=element("p","muted","Vul een geheel getal van 0 tot en met 365 in.");timingError.hidden=true;timingError.setAttribute("role","alert");
  daysInput.addEventListener("input",()=>{timingError.hidden=true;daysInput.removeAttribute("aria-invalid");});
  const mail=element("div","flow-notification-email");
  mail.append(element("strong","","E-mail · vanaf versie 2.0"),element("p","","Met de huidige lokale demo kunnen we geen automatische mail versturen als Vecta Flows gesloten is. In 2.0 komt hiervoor een server en een apart opt-in per melding."));
  const footer=element("div","delete-confirm-footer");
  footer.append(actionButton("Annuleren",()=>dialog.close()),actionButton("Opslaan",()=>{
    if(user!==currentUser){dialog.close();return;}
    const raw=daysInput.value.trim(),days=Number(raw);
    if(!/^\d+$/.test(raw)||!Number.isInteger(days)||days<0||days>365){timingError.hidden=false;daysInput.setAttribute("aria-invalid","true");daysInput.focus();return;}
    draft.days=days;
    const old=notificationPreferences[user];notificationPreferences[user]={...draft};
    if(saveSettings()===false){if(old===undefined)delete notificationPreferences[user];else notificationPreferences[user]=old;showSiteNotice("Meldingsinstellingen konden niet worden opgeslagen.");return;}
    dialog.close();renderNotifications();flowToast("Meldingsinstellingen opgeslagen.");
  },"primary"));
  dialog.append(table,time,timingHint,timingError,mail,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function initFlowNotifications(){
  document.getElementById("notification-settings").addEventListener("click",openNotificationSettings);
  // Notifications are refreshed on open, change, reload, and every minute while this page is open.
  if(typeof window!=="undefined"&&typeof window.setInterval==="function"){
    window.setInterval(()=>{if(!document.hidden)renderNotifications();},60000);
    window.addEventListener("focus",()=>renderNotifications());
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)renderNotifications();});
  }
}

/* Vecta Flows 1.12 — projecttemplates en toegangsgebonden globale zoekfunctie. */
const v112StarterTemplates = [
  {id:"starter-sales",name:"Sales · klanttraject",groups:["Acquisitie","Offerte","Overdracht"],tasks:[{name:"Nieuwe aanvraag kwalificeren",group:"Acquisitie",subitems:[{name:"Behoefte en budget vastleggen"},{name:"Contactmoment plannen"}]},{name:"Offerte voorbereiden",group:"Offerte",subitems:[{name:"Specificaties controleren"},{name:"Prijs en levertijd bevestigen"}]},{name:"Order overdragen",group:"Overdracht",subitems:[{name:"Interne afspraken bevestigen"}]}]},
  {id:"starter-onboarding",name:"HR · onboarding",groups:["Voorbereiding","Eerste week","Evaluatie"],tasks:[{name:"Start voorbereiden",group:"Voorbereiding",subitems:[{name:"Werkplek regelen"},{name:"Accounts en benodigdheden aanvragen"}]},{name:"Introductie plannen",group:"Eerste week",subitems:[{name:"Team voorstellen"},{name:"Werkprocessen uitleggen"}]},{name:"Evaluatie voorbereiden",group:"Evaluatie"}]},
  {id:"starter-product",name:"Productontwikkeling",groups:["Onderzoek","Ontwerp","Validatie","Lancering"],tasks:[{name:"Productvereisten bepalen",group:"Onderzoek"},{name:"Concept uitwerken",group:"Ontwerp",subitems:[{name:"Concept review"},{name:"Prototype maken"}]},{name:"Prototype valideren",group:"Validatie",subitems:[{name:"Testresultaten documenteren"}]},{name:"Lancering voorbereiden",group:"Lancering"}]}
];
function v112PersonalTemplates(){
 const config=homeConfig();if(!Array.isArray(config.projectTemplates))config.projectTemplates=[];
 return config.projectTemplates.filter(x=>x&&typeof x.id==="string"&&typeof x.name==="string"&&typeof x.sourceWorkspaceId==="string"&&Array.isArray(x.groups)&&x.groups.length&&Array.isArray(x.tasks));
}
function v112TemplateSource(template){return workspaces.find(w=>w.id===template.sourceWorkspaceId&&canSeeWorkspace(w));}
function v112TemplateAllowed(template,workspace){
 if(!workspace?.id||!canSeeWorkspace(workspace))return false;
 if(v112StarterTemplates.includes(template))return true;
 const source=v112TemplateSource(template);if(!source)return false;
 return !(template.sourcePrivate||source.visibility==="private")||source.id===workspace.id;
}
function v112AvailableTemplates(workspace){return [...v112StarterTemplates,...v112PersonalTemplates()].filter(t=>v112TemplateAllowed(t,workspace));}
function v112TemplateTree(node,depth=0){
 return {name:String(node.name||"Naamloze taak").slice(0,180),priority:["low","normal","high","urgent"].includes(node.priority)?node.priority:"normal",subitems:depth<maxSubitemDepth?(node.subitems||[]).map(child=>v112TemplateTree(child,depth+1)):[]};
}
function v112TemplateSnapshot(project,name){
 const source=workspaceForProject(project);if(!source||!canSeeProject(project))return null;
 const customSteps=stepOptions(project).filter(([id])=>id.startsWith("step-")).map(([,label])=>String(label).slice(0,60));
 const defaultLabels=Object.fromEntries(stepOptions(project).filter(([id])=>!id.startsWith("step-")).map(([id,label])=>[id,String(label).slice(0,60)]));
 const columnLabels={};for(const [key,val] of Object.entries(project.columnLabels||{}))if(typeof val==="string")Object.defineProperty(columnLabels,key,{value:val.slice(0,80),enumerable:true});
 return {id:newId(),name,sourceWorkspaceId:source.id,sourcePrivate:source.visibility==="private",groups:[...project.groups],steps:customSteps,stepLabels:defaultLabels,columnLabels,tasks:project.tasks.filter(t=>!t.archived).map(t=>({...v112TemplateTree(t),group:t.group}))};
}
function v112SaveTemplate(project){
 if(!projects.includes(project)||!canSeeProject(project))return;
 const source=workspaceForProject(project);
 const dialog=siteDialog("Opslaan als projectsjabloon","Herbruikbare groepen, taak- en subitemtitels, prioriteiten en kolom-/statustitels. Geen toewijzingen, datums, opmerkingen, omschrijvingen, bestanden of historie worden gekopieerd."+(source.visibility==="private"?" Dit sjabloon blijft beperkt tot deze privéwerkruimte.":" Controleer of titels geschikt zijn voor hergebruik in andere werkruimtes."),"▤");
 dialog.classList.add("v112-template-dialog");const form=element("form","site-prompt-form");
 const input=element("input");input.required=true;input.maxLength=100;input.value=project.name;input.setAttribute("aria-label","Naam projectsjabloon");
 const label=element("label","v112-template-field","Naam sjabloon");label.appendChild(input);form.appendChild(label);
 form.appendChild(element("p","v112-template-meta",project.groups.length+" groepen · "+project.tasks.filter(t=>!t.archived).length+" actieve taken · alleen zichtbaar voor jou"));
 const foot=element("div","delete-confirm-footer");const save=element("button","primary","Sjabloon opslaan");save.type="submit";foot.append(actionButton("Annuleren",()=>dialog.close()),save);form.appendChild(foot);dialog.appendChild(form);
 form.addEventListener("submit",e=>{e.preventDefault();const name=input.value.trim();if(!name||!projects.includes(project)||!canSeeProject(project))return;
  if(v112PersonalTemplates().some(t=>v112TemplateSource(t)&&t.name.toLowerCase()===name.toLowerCase())){showSiteNotice("Je hebt al een sjabloon met deze naam.");return;}
  const snapshot=v112TemplateSnapshot(project,name);if(!snapshot)return;const cfg=homeConfig(),before=cfg.projectTemplates;cfg.projectTemplates=[...v112PersonalTemplates(),snapshot];
  if(!saveHome()){cfg.projectTemplates=before;return;}dialog.close();flowToast("Projectsjabloon opgeslagen.");
 });
 dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();input.focus();input.select();
}
function v112TemplatePreview(){
 const select=document.getElementById("v112-project-template"),preview=document.getElementById("v112-template-preview");
 const workspace=getWorkspace();const t=v112AvailableTemplates(workspace).find(x=>x.id===select.value);
 if(!t){preview.textContent="Begin met een leeg bord en maak zelf groepen en taken.";return;}
 const count=t.tasks.reduce((n,x)=>n+flattenSubitems(x).length,0);
 preview.textContent=t.groups.length+" groepen · "+t.tasks.length+" taken · "+count+" subtaken"+(v112StarterTemplates.includes(t)?" · voorbeeldstructuur":" · persoonlijk sjabloon");
}
function v112RefreshTemplates(reset=true){
 const select=document.getElementById("v112-project-template"),old=select.value;
 select.replaceChildren();const blank=element("option","","Leeg bord");blank.value="";select.appendChild(blank);
 const available=v112AvailableTemplates(getWorkspace());for(const t of available){const option=element("option","",t.name);option.value=t.id;select.appendChild(option);}
 select.value=!reset&&available.some(x=>x.id===old)?old:"";v112TemplatePreview();
}
function v112ManageTemplates(){
 const dialog=siteDialog("Mijn projectsjablonen","Standaardsjablonen blijven altijd beschikbaar. Persoonlijke sjablonen staan alleen bij jouw lokale demo-profiel.","▤");
 dialog.classList.add("v112-template-dialog");const list=element("div","v112-template-list");dialog.appendChild(list);
 const paint=()=>{list.replaceChildren();const templates=v112PersonalTemplates();if(!templates.length)list.appendChild(element("p","muted","Nog geen persoonlijke sjablonen. Sla een bestaand bord op via de bordinstellingen."));
 for(const t of templates){const row=element("div","v112-template-row");const copy=element("div");const source=v112TemplateSource(t);copy.append(element("strong","",source?t.name:"Niet langer toegankelijk"),element("small","",source?(t.sourcePrivate||source.visibility==="private"?"Privé · "+source.name:"Persoonlijk")+" · "+t.groups.length+" groepen":"Bronwerkruimte is niet toegankelijk"));
 const remove=actionButton("Verwijderen",async()=>{if(!await confirmDelete("Sjabloon verwijderen?","Bestaande projecten die uit dit sjabloon zijn aangemaakt blijven bestaan."))return;const cfg=homeConfig(),before=cfg.projectTemplates;cfg.projectTemplates=v112PersonalTemplates().filter(x=>x.id!==t.id);if(!saveHome()){cfg.projectTemplates=before;return;}paint();v112RefreshTemplates(false);},"small-button");row.append(copy,remove);list.appendChild(row);}}
 paint();const foot=element("div","delete-confirm-footer");foot.appendChild(actionButton("Sluiten",()=>dialog.close(),"primary"));dialog.appendChild(foot);
 dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function v112ApplySelectedTemplate(project,workspace){
 const selected=document.getElementById("v112-project-template")?.value||"";if(!selected)return true;
 const t=v112AvailableTemplates(workspace).find(x=>x.id===selected);if(!t){showSiteNotice("Dit sjabloon is niet meer beschikbaar in deze werkruimte.");return false;}
 project.groups=[...new Set(t.groups.filter(g=>typeof g==="string"&&g.trim()))];if(!project.groups.length)project.groups=["Algemeen"];
 project.steps=(Array.isArray(t.steps)?t.steps:[]).filter(s=>typeof s==="string").map(label=>({id:"step-"+newId(),label}));
 project.stepLabels={};for(const id of ["todo","working","done","blocked"])if(typeof t.stepLabels?.[id]==="string")project.stepLabels[id]=t.stepLabels[id];
 project.columnLabels={...t.columnLabels};project.groupOwners=Object.create(null);
 const subtree=(node,depth)=>({id:newId(),name:String(node.name||"Naamloze subtaak"),status:"todo",done:false,date:"",comments:[],subitems:depth<maxSubitemDepth?(node.subitems||[]).map(child=>subtree(child,depth+1)):[]});
 project.tasks=t.tasks.map(node=>({id:newId(),name:String(node.name||"Naamloze taak"),group:project.groups.includes(node.group)?node.group:project.groups[0],owner:"",owners:[],status:"todo",priority:["low","normal","high","urgent"].includes(node.priority)?node.priority:"normal",date:"",description:"",subitems:(node.subitems||[]).map(sub=>subtree(sub,1)),comments:[],attachments:[],archived:false}));
 return true;
}
function initV112TemplatesSearch(){
 document.getElementById("new-project").addEventListener("click",()=>v112RefreshTemplates());
 document.getElementById("v112-project-template").addEventListener("change",v112TemplatePreview);
 document.getElementById("v112-manage-templates").addEventListener("click",v112ManageTemplates);
 document.getElementById("v112-save-project-template").addEventListener("click",()=>{const p=getProject();if(!p||!canSeeProject(p))return;closeProjectSettings();v112SaveTemplate(p);});
 document.getElementById("global-search-input").placeholder="Zoek werkruimte, project, groep, taak, update of bestand…";
}
/* Alle treffers blijven gebonden aan de toegankelijke werkruimte; open de exacte bijlage of subtaak. */
function v112SearchText(value){return String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();}
function v112SearchTask(project,task,subitemId=null,fileId=null,updateId=null){
 if(!projects.includes(project)||!canSeeProject(project)||!project.tasks.includes(task))return;
 homeOpenBoard(project);
 if(task.archived){activeView="archive";renderTasks();}
 const sub=subitemId?flattenSubitems(task).find(s=>s.id===subitemId):null;
 if(sub){openSubitem(task,sub);const panel=Array.from(document.querySelectorAll(".subcomment-panel")).find(x=>x.dataset.subitemId===sub.id);panel?.scrollIntoView?.({block:"center",behavior:"smooth"});}
 else openTask(task.id,fileId?"files":updateId?"updates":"overview");
 if(fileId){const file=task.attachments.find(f=>f.id===fileId);if(!file)return;
  // Show the exact file card without automatically downloading or opening a new tab.
  const card=Array.from(document.getElementById("detail-content").querySelectorAll(".file-card")).find(x=>x.dataset.fileId===file.id);
  card?.classList.add("v112-search-focus");card?.scrollIntoView?.({block:"center",behavior:"smooth"});card?.querySelector("button")?.focus?.();
 }else if(updateId){const detail=document.getElementById("detail-content");const cards=[...detail.querySelectorAll(".comment-card"),...detail.querySelectorAll(".subcomment-card")];const card=cards.find(x=>x.dataset.commentId===updateId);card?.classList.add("v112-search-focus");card?.scrollIntoView?.({block:"center",behavior:"smooth"});}
}
function premiumSearchResults(query){
 const q=v112SearchText(query).trim(),terms=q.split(/\s+/).filter(Boolean),found=[];
 const match=(...values)=>terms.every(term=>v112SearchText(values.join(" ")).includes(term));
 const add=(kind,title,detail,run)=>found.push({kind,title,detail,run,rank:q&&v112SearchText(title)===q?0:q&&v112SearchText(title).startsWith(q)?1:2});
 for(const w of workspaces.filter(canSeeWorkspace))if(match(w.name))add("Werkruimte",w.name,w.visibility==="private"?"Privéwerkruimte":"Gedeelde werkruimte",()=>{if(canSeeWorkspace(w))switchWorkspace(w.id);});
 for(const p of projects.filter(canSeeProject)){
  const path=workspaceName(p.workspaceId)+" / "+p.name;
  if(match(p.name,path))add("Project",p.name,workspaceName(p.workspaceId),()=>homeOpenBoard(p));if(!terms.length)continue;
  for(const g of p.groups)if(match(g))add("Groep",g,path,()=>{if(canSeeProject(p)&&p.groups.includes(g))openWorkspaceGroup(p,g);});
  for(const t of p.tasks){const taskPath=path+" / "+t.group+" / "+t.name;
   if(match(t.name,t.description,...taskOwners(t),t.group))add(t.archived?"Archieftaak":"Taak",t.name,path+" / "+t.group,()=>v112SearchTask(p,t));
   for(const sub of flattenSubitems(t)){
    const subPath=(nodePath(t,sub)||[]).slice(1).map(n=>n.name).join(" / ");
    if(match(sub.name))add("Subitem",sub.name,taskPath+(subPath?" / "+subPath:""),()=>v112SearchTask(p,t,sub.id));
   }
   for(const file of t.attachments||[])if(match(file.name))add("Bestand",file.name,taskPath,()=>v112SearchTask(p,t,null,file.id));
   for(const comment of t.comments||[])if(match(comment.text,comment.author))add("Update",String(comment.text||"").slice(0,100),taskPath+" · "+comment.author,()=>v112SearchTask(p,t,null,null,comment.id));
   // Subitem comments are searchable too; open the exact nested subitem panel.
   for(const sub of flattenSubitems(t))for(const comment of sub.comments||[])if(match(comment.text,comment.author))add("Update",String(comment.text||"").slice(0,100),taskPath+" / "+sub.name+" · "+comment.author,()=>v112SearchTask(p,t,sub.id,null,comment.id));
  }
 }
 return found.sort((a,b)=>a.rank-b.rank);
}


/* V1.12 — projectplanning. Dependencies are references, never silently change dates/status. */
const planWindows = new Map();
const planDayMs = 864e5;
function planDay(value){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const ms=Date.parse(value+"T00:00:00Z");return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value?ms/planDayMs:null;
}
function planISO(day){return new Date(day*planDayMs).toISOString().slice(0,10);}
function planToday(){const parts=new Intl.DateTimeFormat("nl-NL",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:"Europe/Amsterdam"}).formatToParts(new Date());const part=k=>parts.find(p=>p.type===k).value;return planDay(part("year")+"-"+part("month")+"-"+part("day"));}
function planWeek(day){return day-((new Date(day*planDayMs).getUTCDay()+6)%7);}
function planDateLabel(day,year=false){return new Date(day*planDayMs).toLocaleDateString("nl-NL",{day:"numeric",month:"short",...(year?{year:"numeric"}:{}),timeZone:"UTC"});}
function planEntries(project){
  if(!project||!canSeeProject(project))return [];
  const rows=[];
  for(const task of project.tasks){
    const visit=(node,parts,ancestors)=>{const path=[...parts,node.name];rows.push({node,task,depth:parts.length,label:path.join(" / "),ancestors});for(const child of node.subitems||[])visit(child,path,[...ancestors,node.id]);};visit(task,[],[]);
  }
  return rows;
}
function planDependencies(node){return Array.isArray(node.dependsOn)?[...new Set(node.dependsOn.filter(id=>typeof id==="string"&&id))]:[];}
function planDependencyState(project,node){
  if(!planDependencies(node).length)return [];
  const byId=new Map(planEntries(project).map(row=>[row.node.id,row]));
  return planDependencies(node).map(id=>{const row=byId.get(id);return {id,row,done:row?.node.status==="done",missing:!row,label:row?.label||"Verwijderde of verplaatste taak"};});
}
function planCanDepend(project,node,id){
  const entries=planEntries(project),byId=new Map(entries.map(row=>[row.node.id,row]));
  const source=byId.get(node.id),target=byId.get(id);
  if(!source||source.node!==node||source.task.archived||!target||target.task.archived||id===node.id||source.ancestors.includes(id)||target.ancestors.includes(node.id))return false;
  // Include descendant completion edges: a parent completes when all children complete.
  const visited=new Set();const reaches=other=>{if(other===node.id)return true;if(visited.has(other))return false;visited.add(other);const row=byId.get(other);if(!row)return false;return [...planDependencies(row.node),...(row.node.subitems||[]).map(c=>c.id)].some(reaches);};
  return !reaches(id);
}
function planSave(project,node,start,deadline,ids){
  const context=planEntries(project).find(row=>row.node===node);if(!context||context.task.archived)return false;
  if((start&&planDay(start)===null)||(deadline&&planDay(deadline)===null)||(start&&deadline&&start>deadline))return false;
  const original=planDependencies(node),next=[...new Set(ids)];if(next.some(id=>!original.includes(id)&&!planCanDepend(project,node,id)))return false;
  const old={startDate:node.startDate,date:node.date,dependsOn:node.dependsOn};
  node.startDate=start;node.date=deadline;node.dependsOn=next;
  if(!saveProjects()){for(const [key,value] of Object.entries(old)){if(value===undefined)delete node[key];else node[key]=value;}return false;}
  return true;
}
function planBlocked(project,node){return node.status!=="done"&&planDependencyState(project,node).some(d=>!d.done);}
function planBadge(project,node,callback){
  const blockers=planDependencyState(project,node).filter(d=>!d.done);if(!blockers.length||node.status==="done")return null;
  const b=actionButton("Wacht · "+blockers.length,callback,"plan-wait-badge");b.title="Wacht op: "+blockers.map(d=>d.label).join(", ");b.setAttribute("aria-label",b.title);return b;
}
function planSummary(project,task,node=task){
  const panel=element("div","plan-summary"),heading=element("div","plan-summary-head");heading.append(element("strong","",node===task?"Planning & afhankelijkheden":"Planning subitem"));
  const editor=actionButton(task.archived?"Bekijken":"Bewerken",()=>planEditor(project,task,node),"small-button plan-edit-button");editor.setAttribute("aria-label","Planning "+node.name+" "+(task.archived?"bekijken":"bewerken"));heading.appendChild(editor);panel.appendChild(heading);
  const period=element("span","plan-summary-date",(node.startDate?"Start: "+node.startDate:"Geen startdatum")+" · "+(node.date?"Deadline: "+node.date:"Geen deadline"));panel.appendChild(period);
  const deps=planDependencyState(project,node);if(deps.length){const list=element("div","plan-dependency-brief");for(const dep of deps){const label=element("span",dep.done?"plan-dependency-done":"plan-dependency-open",(dep.done?"✓ ":"○ ")+dep.label);list.appendChild(label);}panel.appendChild(list);}
  return panel;
}
function planEditor(project,task,node=task){
  if(!planEntries(project).some(row=>row.node===node&&row.task===task))return;
  const locked=task.archived,dialog=siteDialog("Planning",node.name,"▤");dialog.classList.add("plan-editor-dialog");
  const form=element("form","plan-editor-form"),dates=element("div","plan-editor-dates");
  const field=(title,value)=>{const label=element("label","",title),input=element("input");input.type="date";input.value=value||"";input.disabled=locked;input.setAttribute("aria-label",title);label.appendChild(input);dates.appendChild(label);return input;};
  const start=field("Startdatum",node.startDate),end=field("Deadline",node.date);form.appendChild(dates);
  form.append(element("h3","","Wacht op"),element("p","muted","Koppel de taken die eerst af moeten zijn. Afhankelijkheden geven een waarschuwing; datums en statussen worden niet automatisch verschoven."));
  const selected=new Set(planDependencies(node)),chosen=element("div","plan-chosen-dependencies"),options=element("div","plan-dependency-options"),search=element("input");
  search.type="search";search.placeholder="Zoek een taak of subitem…";search.setAttribute("aria-label","Zoek afhankelijkheid");search.disabled=locked;
  const draw=()=>{
    const all=planEntries(project),byId=new Map(all.map(row=>[row.node.id,row]));chosen.replaceChildren();options.replaceChildren();
    for(const id of selected){const row=byId.get(id),item=element("div","plan-chosen-row");item.append(element("span","",(row?.node.status==="done"?"✓ ":"○ ")+(row?.label||"Verwijderde of verplaatste taak")));if(!locked)item.appendChild(actionButton("×",()=>{selected.delete(id);draw();},"delete"));chosen.appendChild(item);}
    if(!selected.size)chosen.appendChild(element("p","muted","Geen afhankelijkheden."));
    if(locked)return;
    const q=search.value.toLowerCase().trim();const candidates=all.filter(row=>!selected.has(row.node.id)&&planCanDepend(project,node,row.node.id)&&row.label.toLowerCase().includes(q));
    for(const row of candidates.slice(0,100)){const b=actionButton("",()=>{selected.add(row.node.id);draw();},"plan-dependency-option");b.append(element("span","",row.label),element("span","muted","+"));options.appendChild(b);}
    if(!candidates.length)options.appendChild(element("p","muted","Geen geschikte taken. Cyclische en hiërarchische koppelingen zijn uitgesloten."));else if(candidates.length>100)options.appendChild(element("p","muted","Verfijn je zoekopdracht voor meer resultaten."));
  };
  search.addEventListener("input",draw);form.append(chosen);if(!locked)form.append(search,options);
  const notice=element("p","plan-editor-notice");notice.setAttribute("role","status");form.appendChild(notice);
  const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton(locked?"Sluiten":"Annuleren",()=>dialog.close(),"small-button"));
  if(!locked){const submit=element("button","primary","Opslaan");submit.type="submit";footer.appendChild(submit);}
  form.appendChild(footer);dialog.appendChild(form);draw();
  form.addEventListener("submit",e=>{e.preventDefault();if(locked)return;if(start.value&&end.value&&start.value>end.value){notice.textContent="Startdatum mag niet na de deadline liggen.";return;}if(!planSave(project,node,start.value,end.value,[...selected])){notice.textContent="Niet opgeslagen. Controleer de datums, koppelingen en toegang.";return;}dialog.close();render();if(document.getElementById("task-dialog").open&&findTask(task.id))renderDetail();flowToast("Planning opgeslagen");});
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function planInterval(node){const start=planDay(node.startDate),end=planDay(node.date);if(start===null&&end===null)return null;if(start!==null&&end!==null&&start>end)return {start,end,invalid:true};return {start:start??end,end:end??start};}
function planWindow(project){const key=currentUser+"|"+project.id;if(!planWindows.has(key))planWindows.set(key,{start:planWeek(planToday()),weeks:8});return planWindows.get(key);}
function renderProjectTimeline(project,tasks){
  const root=document.getElementById("timeline-view");root.replaceChildren();if(!canSeeProject(project))return;
  const window=planWindow(project),today=planToday(),count=window.weeks*7,end=window.start+count-1;
  const heading=element("div","plan-toolbar"),title=element("div","plan-toolbar-heading");title.append(element("h3","","Projectplanning"),element("small","muted",planDateLabel(window.start,true)+" – "+planDateLabel(end,true)));heading.appendChild(title);
  const controls=element("div","plan-toolbar-actions");const nav=(label,fn)=>actionButton(label,()=>{fn();renderTasks();},"small-button");
  controls.append(nav("‹",()=>window.start-=count),nav("Vandaag",()=>window.start=planWeek(today)),nav("›",()=>window.start+=count));
  const first=nav("Eerste taak",()=>{if(dated.length)window.start=planWeek(Math.min(...dated));});controls.appendChild(first);
  const zoom=premiumSelect("",[["4","4 weken"],["8","8 weken"],["12","12 weken"],["26","26 weken"]],String(window.weeks));zoom.setAttribute("aria-label","Periode tijdlijn");zoom.addEventListener("change",()=>{window.weeks=Number(zoom.value)||8;renderTasks();});controls.appendChild(zoom);heading.appendChild(controls);root.appendChild(heading);
  const visible=new Set(tasks.map(task=>task.id)),rows=planEntries(project).filter(row=>visible.has(row.task.id)&&!row.task.archived);
  const dated=rows.flatMap(row=>{const i=planInterval(row.node);return i&&!i.invalid?[i.start]:[];});first.disabled=!dated.length;
  root.appendChild(element("p","muted plan-hint","Klik op een taak of balk om de planning aan te passen. Oranje = wacht op andere taken, groen = afgerond. Een losse datum wordt als mijlpaal getoond."));
  if(!rows.length){root.appendChild(element("p","empty","Geen taken gevonden. Pas je filters aan of voeg een taak toe."));return;}
  const scroll=element("div","plan-scroll"),grid=element("div","plan-grid");scroll.setAttribute("tabindex","0");scroll.setAttribute("aria-label","Tijdlijn, horizontaal scrollbaar");grid.style.minWidth=(230+window.weeks*82)+"px";grid.style.setProperty("--plan-week",100/window.weeks+"%");
  const calendar=element("div","plan-row plan-calendar-header");calendar.appendChild(element("div","plan-frozen plan-header-label","Taak / periode"));
  const weeks=element("div","plan-week-header");weeks.style.gridTemplateColumns="repeat("+window.weeks+",minmax(0,1fr))";
  for(let week=0;week<window.weeks;week++){const day=window.start+week*7;weeks.appendChild(element("div","plan-week-label",planDateLabel(day)));}calendar.appendChild(weeks);grid.appendChild(calendar);
  let prevGroup=null;
  for(const row of rows){const node=row.node,task=row.task,group=task.group;
    if(row.depth===0&&group!==prevGroup){const header=element("div","plan-row plan-group-row");header.append(element("div","plan-frozen",group),element("div","plan-grid-track"));grid.appendChild(header);prevGroup=group;}
    const line=element("div","plan-row"),label=element("div","plan-frozen plan-task-label"),name=actionButton((row.depth?"↳ ":"")+node.name,()=>planEditor(project,task,node),"plan-task-link");name.style.paddingLeft=Math.min(row.depth,4)*10+"px";name.title=row.label;label.appendChild(name);
    const range=planInterval(node);label.appendChild(element("small","plan-task-date",!range?"Niet ingepland":range.invalid?"Datums conflicteren":(node.startDate?planDateLabel(range.start):"")+(node.startDate&&node.date?" – ":"")+(node.date?planDateLabel(range.end):"")));
    const badge=planBadge(project,node,()=>planEditor(project,task,node));if(badge)label.appendChild(badge);line.appendChild(label);
    const track=element("div","plan-grid-track");if(today>=window.start&&today<=end){const now=element("span","plan-today-line");now.style.left=((today-window.start+.5)/count*100)+"%";now.title="Vandaag";track.appendChild(now);}
    if(range&&!range.invalid&&range.start<=end&&range.end>=window.start){const visibleStart=Math.max(range.start,window.start),visibleEnd=Math.min(range.end,end),isPoint=range.start===range.end;
      const state=node.status==="done"?"plan-bar-done":planBlocked(project,node)||node.status==="blocked"?"plan-bar-wait":"plan-bar-active";
      const bar=actionButton(isPoint?"":node.name,()=>planEditor(project,task,node),"plan-bar "+state+(isPoint?" plan-milestone":""));bar.style.left=((visibleStart-window.start+(isPoint?.5:0))/count*100)+"%";
      if(!isPoint)bar.style.width=((visibleEnd-visibleStart+1)/count*100)+"%";const desc=node.name+" · "+planDateLabel(range.start,true)+(isPoint?"":" – "+planDateLabel(range.end,true));bar.title=desc;bar.setAttribute("aria-label",desc+" · Planning openen");track.appendChild(bar);
    }else{const hint=element("span","plan-track-hint",range?.invalid?"⚠ Startdatum na deadline":range?range.end<window.start?"← Eerdere periode":"Latere periode →":"+ Inplannen");const go=actionButton(hint.textContent,()=>{if(range&&!range.invalid){window.start=planWeek(range.start);renderTasks();}else planEditor(project,task,node);},"plan-track-hint");track.appendChild(go);}
    line.appendChild(track);grid.appendChild(line);
  }
  scroll.appendChild(grid);root.appendChild(scroll);
}

// V1.12 — task drawer: five focused views, without losing direct links.
function setupDetailTabs(entries){
 const strip=document.getElementById("detail-tabs");strip.replaceChildren();
 const selected=entries.some(([key])=>key===detailTab)?detailTab:"overview";
 for(const [key,text,panel,count] of entries){
  panel.id="detail-panel-"+key;panel.dataset.detailPanel=key;panel.setAttribute("role","tabpanel");panel.setAttribute("aria-labelledby","detail-tab-"+key);
  const title=element("span","",text);
  const tab=actionButton("",()=>showDetailTab(key),"detail-tab");tab.id="detail-tab-"+key;tab.dataset.detailTab=key;tab.setAttribute("role","tab");tab.setAttribute("aria-controls",panel.id);
  tab.append(title);if(Number.isInteger(count)&&count>0)tab.append(element("span","detail-tab-count",String(count)));
  tab.addEventListener("keydown",event=>{
   const keys=entries.map(e=>e[0]),i=keys.indexOf(key);let target=null;
   if(event.key==="ArrowLeft")target=keys[(i+keys.length-1)%keys.length];
   if(event.key==="ArrowRight")target=keys[(i+1)%keys.length];
   if(event.key==="Home")target=keys[0];if(event.key==="End")target=keys[keys.length-1];
   if(target){event.preventDefault();showDetailTab(target);Array.from(strip.querySelectorAll("button")).find(b=>b.dataset.detailTab===target)?.focus();}
  });
  strip.append(tab);
 }
 showDetailTab(selected,false);
}
function showDetailTab(key,scroll=true){
 const content=document.getElementById("detail-content"),strip=document.getElementById("detail-tabs");
 const tabs=Array.from(strip.children);
 if(!tabs.some(t=>t.dataset.detailTab===key))return;
 detailTab=key;
 for(const tab of tabs){const active=tab.dataset.detailTab===key;tab.classList.toggle("active",active);tab.setAttribute("aria-selected",String(active));tab.tabIndex=active?0:-1;}
 for(const panel of Array.from(content.children))panel.hidden=panel.dataset.detailPanel!==key;
 if(scroll)content.scrollTop=0;
}
