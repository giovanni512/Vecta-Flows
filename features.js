// Home: een persoonlijke, herordenbare startpagina per lokale demo-gebruiker.
const homeKey = "vecta-flows-home-v1";
const homeWidgets = {
  workload: { title: "Werkdruk", icon: "▤", subtitle: "Geschatte uren en persoonlijke capaciteit per week." },
  overview: { title: "Mijn dag in één oogopslag", icon: "◉", subtitle: "Openstaande taken die aan jou zijn toegewezen." },
  tasks: { title: "Mijn werk", icon: "✓", subtitle: "Jouw taken en subtaken uit alle toegankelijke werkruimtes." },
  deadlines: { title: "Deadlines", icon: "◷", subtitle: "Jouw verlopen en komende deadlines binnen 7 dagen." },
  projects: { title: "Mijn borden", icon: "▦", subtitle: "Alle borden die je mag bekijken." },
  attention: { title: "Aandacht nodig", icon: "!", subtitle: "Geblokkeerde of verlopen taken op toegankelijke borden." },
  favorites: { title: "Favorieten", icon: "☆", subtitle: "Je vastgezette werkruimtes en borden, direct bereikbaar." },
  mentions: { title: "Mijn meldingen", icon: "@", subtitle: "Laatste ongelezen meldingen en vermeldingen." },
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
  const mine = v113HomeAssignedRows(all);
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
  closeMobileNavigation();
  premiumMode = null;
  homeMode = true;
  editingHome = false;
  render();
}
function homeOpenBoard(project, task = null) {
  if (!projects.includes(project) || !canSeeProject(project)) return;
  closeMobileNavigation();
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
  rows.slice(0,max).forEach(({project,task,rootTask=task,owners=taskOwners(task)}) => {
    const button = actionButton("", () => v113OpenHomeNode(project,task,rootTask), "home-task-row");
    const info = element("span", "home-row-info");
    info.append(element("strong", "", task.name), element("small", rootTask!==task?"v113-home-subitem-caption":"", project.name + (rootTask!==task?" / "+rootTask.name+" · Subtaak":"") + (owners.length ? " · " + owners.join(", ") : "")));
    const date = deadlineInfo(task);
    const chip = element("span", "home-deadline home-deadline-" + date.type, date.label);
    button.append(info, chip, element("span", "home-disclosure", "›"));
    list.appendChild(button);
  });
  parent.appendChild(list);
  if (rows.length > max) parent.appendChild(element("small", "home-caption", "Toont " + max + " van " + rows.length + " taken. Open het betreffende bord voor de volledige lijst."));
}
function toggleHomeFavorite(project) {return v115ToggleFavorite("project",project);}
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
  if (id === "workload") v115WorkloadWidget(body);
  else if (id === "overview") {
    const metrics = [
      ["Open (sub)taken", data.open.length, "◉", "neutral"],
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
  else if (id === "favorites") v115RenderHomeFavorites(body,data,config);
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
    if(!unread.length) homeEmpty(body,"Je hebt geen ongelezen meldingen.");
    else unread.slice(0,6).forEach(n=>{
      const button=actionButton("",()=>{
        if (!readNotifications.includes(n.key)) readNotifications.push(n.key);
        saveSettings();
        if(n.subitem)v113OpenHomeNode(n.project,n.subitem,n.task);
        else{homeOpenBoard(n.project,n.task);if(n.kind==="mention")showDetailTab("updates");}
      },"home-task-row");
      const info=element("span","home-row-info");
      info.append(element("strong","",n.title),element("small","",n.project.name+" · "+n.task.name+(n.subitem?" / "+n.subitem.name:"")));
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
    if(widget.id==="tasks"){
      card.classList.add("home-mywork-widget");body.id="mywork-widget-content";
      const summary=element("span","mywork-header-count",data.open.length+" open");
      summary.title="Aantal openstaande toegewezen taken en subtaken";label.appendChild(summary);
      let loaded=false;
      const toggle=actionButton("",()=>{
        if(config!==homeConfig())return;
        if(!saveMyWorkCollapsed(config,config.myWorkCollapsed!==true))return;
        paint();
      },"mywork-collapse");
      toggle.setAttribute("aria-controls",body.id);
      const paint=()=>{
        const collapsed=config.myWorkCollapsed===true;
        body.hidden=collapsed;card.classList.toggle("mywork-collapsed",collapsed);
        toggle.textContent=collapsed?"▸":"▾";toggle.title=collapsed?"Mijn werk uitklappen":"Mijn werk inklappen";
        toggle.setAttribute("aria-expanded",String(!collapsed));toggle.setAttribute("aria-label",toggle.title);
        if(!collapsed&&!loaded){loaded=true;fillHomeWidget(body,widget.id,data,config);}
        // Restore the scroll offset when the list becomes visible again.
        if(!collapsed){const list=body.querySelector(".mywork-widget-list");if(list)list.scrollTop=myWorkView(currentUser).scroll;}
      };
      header.appendChild(toggle);card.append(header,body);grid.appendChild(card);paint();
    }else{
      fillHomeWidget(body,widget.id,data,config);card.append(header,body);grid.appendChild(card);
    }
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
    else for(const [key,label] of Object.entries(premiumHistoryFields))if(previous[key]!==current[key]&&!(key==="status"&&v115OpsTransferContext?.ids.has(t.id)))entries.push({action:label,from:premiumFieldValue(p,key,previous[key]),to:premiumFieldValue(p,key,current[key])});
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
  const old=Array.from(select.children);
  if(old.length!==options.length||options.some(([value,label],i)=>old[i]?.value!==value||old[i]?.textContent!==label)){
    select.replaceChildren();options.forEach(([value,label])=>{const o=element("option","",label);o.value=value;select.appendChild(o);});
  }
  const next=options.some(([value])=>value===selected)?selected:options[0]?.[0]||"";if(select.value!==next)select.value=next;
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
  return (!priority||t.priority===priority)&&(owner?notificationOwnerRows(t).some(row=>v113OwnerRowMatch(row,owner)):(!status||t.status===status));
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
    for(const [name,fn] of [["Home",()=>goHome()],["Mijn werk",()=>openMyWorkWidget()],["Nieuwe taak",()=>openPremiumQuickAdd()],["Sneltoetsen",()=>v115ShortcutHelp()]]){const btn=actionButton(name,()=>{document.getElementById("search-dialog").close();fn();},"premium-search-row premium-command");list.appendChild(btn);}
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
  const priority=makePriorityChoice("normal");field("Prioriteit",priority);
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
  initV115Favorites();
  initCalmControls();
  initCollaboration();
  document.getElementById("global-search-button").addEventListener("click",openPremiumSearch);
  document.getElementById("quick-add").addEventListener("click",openPremiumQuickAdd);
  document.getElementById("close-search").addEventListener("click",()=>document.getElementById("search-dialog").close());
  document.getElementById("global-search-input").addEventListener("input",renderPremiumSearch);
  const searchInput=document.getElementById("global-search-input"),searchResults=document.getElementById("global-search-results");
  searchInput.addEventListener("keydown",e=>{const rows=Array.from(searchResults.querySelectorAll("button"));if(!rows.length)return;if(e.key==="Enter"){e.preventDefault();rows[0].click();}else if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();rows[e.key==="ArrowDown"?0:rows.length-1].focus();}});
  searchResults.addEventListener("keydown",e=>{const rows=Array.from(searchResults.querySelectorAll("button")),at=rows.indexOf(e.target);if(at<0)return;if(e.key==="ArrowDown"){e.preventDefault();if(at+1<rows.length)rows[at+1].focus();else searchInput.focus();}else if(e.key==="ArrowUp"){e.preventDefault();if(at>0)rows[at-1].focus();else searchInput.focus();}else if(e.key==="Home"||e.key==="End"){e.preventDefault();rows[e.key==="Home"?0:rows.length-1].focus();}});
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&String(e.key||"").toLowerCase()==="k"&&v115KeyboardAvailable(e)){e.preventDefault();openPremiumSearch();}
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
function compactBoardEnabled(){return v113ViewCompact();}
function visibleBoardColumns(){
  const p=getProject();const order=flowColumnOrder(p?.id);
  const available=[...tableColumns,...v113ColumnDefinitions(p).map(c=>[c.id,c.name])];const hidden=v113HiddenColumns(p);
  return v115OrderedBoardColumns(p,order.map(key=>available.find(([k])=>k===key)).filter(Boolean).filter(([key])=>["task","actions"].includes(key)||(!hidden.includes(key)&&!v114RemovedStandard(p).includes(key)&&(!compactBoardEnabled()||!["files","comments"].includes(key)))));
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
let mobileNavOpen=false;
const mobileNavMedia=typeof matchMedia==="function"?matchMedia("(max-width: 760px)"):null;
function applySidebarPreference(){
  const mobile=!!mobileNavMedia?.matches,collapsed=mobile?!mobileNavOpen:homeConfig().sidebarCollapsed===true;
  document.body.classList.toggle("sidebar-collapsed",collapsed);
  document.body.classList.toggle("flows-mobile-navigation",mobile);
  document.body.classList.toggle("flows-mobile-menu-open",mobile&&!collapsed);
  const side=document.getElementById("app-sidebar"),scrim=document.getElementById("mobile-nav-scrim"),close=document.getElementById("mobile-nav-close"),main=document.getElementById("app-main");
  side.inert=collapsed;side.setAttribute("aria-hidden",String(collapsed));
  scrim.hidden=!mobile; scrim.tabIndex=-1;scrim.setAttribute("aria-hidden",String(!mobile||collapsed));close.hidden=!mobile;
  if(main)main.inert=mobile&&!collapsed;
  const btn=document.getElementById("sidebar-toggle");
  btn.setAttribute("aria-expanded",String(!collapsed));btn.setAttribute("aria-label",collapsed?"Menu uitklappen":"Menu inklappen");btn.title=collapsed?"Menu uitklappen":"Menu inklappen";
}
function closeMobileNavigation(returnFocus=true){
  if(!mobileNavOpen)return;mobileNavOpen=false;applySidebarPreference();
  if(returnFocus)document.getElementById("sidebar-toggle")?.focus();
}
function toggleFlowsSidebar(){
  if(mobileNavMedia?.matches){mobileNavOpen=!mobileNavOpen;applySidebarPreference();if(mobileNavOpen)document.getElementById("mobile-nav-close")?.focus();else document.getElementById("sidebar-toggle")?.focus();return;}
  const c=homeConfig(),old=c.sidebarCollapsed;c.sidebarCollapsed=!old;if(!saveHome()){if(old===undefined)delete c.sidebarCollapsed;else c.sidebarCollapsed=old;}applySidebarPreference();
}
function initMobileNavigation(){
  document.getElementById("mobile-nav-close").addEventListener("click",()=>closeMobileNavigation(true));
  document.getElementById("mobile-nav-scrim").addEventListener("click",()=>closeMobileNavigation(true));
  const handle=()=>{mobileNavOpen=false;applySidebarPreference();};mobileNavMedia?.addEventListener?.("change",handle);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&mobileNavOpen&&!document.querySelector("dialog[open]")){e.preventDefault();closeMobileNavigation(true);}});
}
function openBoardSettings(){
  const project=getProject(),user=currentUser;if(!project)return;
  const dialog=siteDialog("Bordinstellingen",project.name,"⚙");dialog.classList.add("calm-settings-dialog","flows-board-menu");
  const list=element("div","calm-menu");
  const category=label=>list.appendChild(element("h3","flows-menu-category",label));
  const menuOption=(title,desc,fn)=>{
    const button=actionButton("",()=>{dialog.close();if(user===currentUser&&getProject()===project&&canSeeProject(project))fn();},"calm-menu-option");
    const content=element("span");content.append(element("strong","",title),element("small","",desc));button.append(content,element("span","calm-menu-arrow","›"));list.appendChild(button);
  };
  category("Mijn weergave");
  menuOption("Mijn weergaven","Filters en persoonlijke indelingen.",()=>v113OpenSavedViews(project));
  menuOption("Vaste kolommen","Kolommen links vastzetten.",()=>v115OpenPins(project));
  menuOption(compactBoardEnabled()?"Uitgebreide kolommen tonen":"Compacte kolommen tonen",compactBoardEnabled()?"Bestanden en opmerkingen in aparte kolommen.":"Bestanden en opmerkingen via taakdetails.",()=>v113ViewToggleDetails(project));
  category("Bord beheren");
  menuOption("Projectgegevens","Naam, werkruimte en projectbeheer.",()=>openProjectSettings(project));
  menuOption("Eigen kolommen en bordkolommen","Toevoegen, wijzigen, verbergen of herstellen.",()=>v113ManageColumns(project));
  if(activeView!=="archive"){
    menuOption("Nieuwe groep","Maak een taakgroep.",addGroup);
    menuOption("Statusstappen beheren","Statusnamen en stappen aanpassen.",()=>openStepManager(project));
  }
  category("Werk en historie");
  menuOption("Werkdruk","Geschatte uren en weekcapaciteit.",()=>v115OpenWorkload(project));
  menuOption("Automatiseringen","Acties bij het afronden van taken.",()=>openFlowAutomation(project));
  menuOption("Prullenbak","Herstel verwijderde items.",()=>v115OpenTrash(project));
  menuOption("Activiteitenlogboek","Bekijk wijzigingen en auteurs.",()=>openFlowActivity(project));
  menuOption("Opslaan als sjabloon","Herbruikbare projectstructuur.",()=>v112SaveTemplate(project));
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
  const user=currentUser;
  if(!canSeeProject(project)||!project.groups.includes(group)||project.groups.length<=1){showSiteNotice("Er moet altijd minstens één groep overblijven.");return;}
  const affected=project.tasks.filter(t=>t.group===group);
  let moveTo=null;
  if(!affected.length){
    if(!await confirmDelete("Groep verwijderen?","De lege groep ‘"+group+"’ gaat naar de prullenbak."))return;
  }else{
    moveTo=await new Promise(resolve=>{
      const dialog=siteDialog("Groep verwijderen","Verplaats eerst alle "+affected.length+" taken (inclusief archief) uit ‘"+group+"’. Subitems, opmerkingen en bestanden blijven behouden. De groep kan via de prullenbak worden hersteld.","!");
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
  if(!v115Accessible(project,user)||!project.groups.includes(group)||project.groups.length<=1)return;
  if(project.tasks.filter(t=>t.group===group).some(t=>!affected.includes(t))||affected.some(t=>t.group!==group||!project.tasks.includes(t)))return;
  const before=project.groups;const beforeOwners=project.groupOwners;const oldTrash=project.trash;project.trash=[...v115Trash(project),v115RecordGroup(project,group,before.indexOf(group),beforeOwners[group],affected,moveTo)];
  affected.forEach(t=>{t.group=moveTo;});
  project.groups=before.filter(g=>g!==group);project.groupOwners=Object.assign(Object.create(null),beforeOwners);delete project.groupOwners[group];
  const oldRule=project.completionAutomation;if(oldRule?.group===group)project.completionAutomation={...oldRule,group:""};
  if(!saveProjects()){project.groups=before;project.groupOwners=beforeOwners;if(oldTrash===undefined)delete project.trash;else project.trash=oldTrash;if(oldRule===undefined)delete project.completionAutomation;else project.completionAutomation=oldRule;affected.forEach(t=>{t.group=group;});return;}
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
  document.getElementById("sidebar-toggle").addEventListener("click",toggleFlowsSidebar);
  initMobileNavigation();applySidebarPreference();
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
  const project=projects.find(p=>p.id===projectId&&canSeeProject(p));const middle=[...tableColumns.map(([key])=>key),...v113ColumnDefinitions(project).map(c=>c.id)].filter(k=>!["task","actions"].includes(k));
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
function flowManualBoardOrder(){return !boardFilterCount()&&!document.getElementById("search").value.trim();}
function flowDescriptorAllowed(desc){
  if(!desc)return false;
  if(desc.kind==="workspace")return !sidebarQuery.trim()&&personalWorkspaces().some(w=>w.id===desc.id);
  if(desc.kind==="project")return !workspaceProjectQuery.trim()&&projects.some(p=>p.id===desc.id&&p.workspaceId===desc.workspaceId&&canSeeProject(p));
  const p=flowProject(desc);if(!p||getProject()?.id!==p.id)return false;
  if(desc.kind==="view")return true;
  if(desc.kind==="column")return activeView==="table"&&!["task","actions"].includes(desc.id)&&visibleBoardColumns().some(([key])=>key===desc.id);
  if(activeView!=="table")return false;
  if(desc.kind==="group")return p.groups.includes(desc.id);
  if(desc.kind==="task")return p.tasks.some(t=>t.id===desc.id&&!t.archived);
  if(desc.kind==="subitem")return flowManualBoardOrder()&&!!flowParent(p,desc)?.subitems.some(s=>s.id===desc.id);
  return false;
}
function flowSourceAllowed(desc){return flowDescriptorAllowed(desc)&&(desc.kind!=="group"||flowManualBoardOrder());}
function flowTaskTargetGroup(source,target){
  const p=flowProject(source);if(!p)return null;
  if(target.kind==="group")return p.groups.includes(target.id)?target.id:null;
  if(target.kind==="task")return p.tasks.find(t=>t.id===target.id&&!t.archived)?.group??null;
  return null;
}
function flowCompatible(source,target){
  if(!flowSourceAllowed(source)||!flowDescriptorAllowed(target)||source.id===target.id&&source.kind===target.kind)return false;
  if(source.kind==="workspace")return target.kind==="workspace";
  if(source.kind==="project")return target.kind==="project"&&source.workspaceId===target.workspaceId;
  if(source.projectId!==target.projectId)return false;
  if(source.kind==="column")return target.kind==="column"&&v115ColumnPartition(flowProject(source),source.id)===v115ColumnPartition(flowProject(source),target.id);
  if(source.kind==="task"){
    const p=flowProject(source),task=p?.tasks.find(t=>t.id===source.id&&!t.archived),group=flowTaskTargetGroup(source,target);
    if(!task||group===null||!p.groups.includes(group))return false;
    return flowManualBoardOrder()||task.group!==group;
  }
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
    const task=p.tasks.find(t=>t.id===d.id&&!t.archived),group=flowTaskTargetGroup(d,target);
    const targetTask=target.kind==="task"&&flowManualBoardOrder()?p.tasks.find(t=>t.id===target.id&&!t.archived):null;
    return flowMoveTaskWithinProject(p,task,group,targetTask,position);
  }
  return false;
}
// Group changes within the same project preserve identity, nested content, custom columns and links.
// Under sort/search/filter, append to the actual destination group without reordering visible rows.
function flowMoveTaskWithinProject(p,task,group,targetTask=null,position="after",user=currentUser){
  if(user!==currentUser||!p||!projects.includes(p)||!canSeeProject(p)||!task||!p.tasks.includes(task)||task.archived||!p.groups.includes(group))return false;
  if(targetTask&&(!p.tasks.includes(targetTask)||targetTask.archived||targetTask.group!==group||targetTask===task))return false;
  const before=[...p.tasks],originalGroup=task.group;let next;
  if(targetTask)next=reorderFlowList(before,task.id,targetTask.id,position,x=>x.id);
  else{
    // Do not reorder hidden or archived tasks relative to each other.
    next=before.filter(t=>t!==task);
    let at=-1;for(let i=0;i<next.length;i++)if(next[i].group===group&&!next[i].archived)at=i;
    next.splice(at<0?next.length:at+1,0,task);
  }
  if(!next){if(originalGroup===group)return false;next=before.slice();}
  if(originalGroup===group&&next.every((v,i)=>v===before[i]))return false;
  const key=p.id+"|"+group,wasCollapsed=collapsedGroups.has(key);
  return flowArrayChange({before,next,read:()=>p.tasks,write:order=>{p.tasks=order;},save:saveProjects,
    guard:()=>projects.includes(p)&&canSeeProject(p)&&p.groups.includes(originalGroup)&&p.groups.includes(group)&&p.tasks.includes(task)&&!task.archived,
    message:originalGroup===group?"Taakvolgorde opgeslagen.":"Taak verplaatst naar "+group+".",
    signature:arr=>JSON.stringify(arr.map(x=>[x.id,x.group])),
    extra:{apply:()=>{task.group=group;if(originalGroup!==group)collapsedGroups.delete(key);},rollback:()=>{task.group=originalGroup;if(originalGroup!==group&&wasCollapsed)collapsedGroups.add(key);},matches:()=>task.group===group}});
}
function flowNeighbors(d){
  if(d.kind==="workspace")return personalWorkspaces().map(w=>w.id);
  if(d.kind==="project")return projects.filter(p=>p.workspaceId===d.workspaceId&&canSeeProject(p)).map(p=>p.id);
  const p=flowProject(d);if(!p)return [];
  if(d.kind==="group")return p.groups;
  if(d.kind==="task"){const t=p.tasks.find(t=>t.id===d.id);return p.tasks.filter(x=>!x.archived&&x.group===t?.group).map(x=>x.id);}
  if(d.kind==="subitem")return flowParent(p,d)?.subitems.map(t=>t.id)||[];
  if(d.kind==="column")return visibleBoardColumns().map(([k])=>k).filter(k=>!["task","actions"].includes(k)&&v115ColumnPartition(p,k)===v115ColumnPartition(p,d.id));
  if(d.kind==="view")return flowViewOrder(p.id);
  return [];
}
function flowNudge(d,direction){
  const ids=flowNeighbors(d),i=ids.indexOf(d.id),target=ids[i+direction];
  if(i<0||!target)return false;
  return performFlowMove(d,{...d,id:target},direction<0?"before":"after");
}
function flowMoveMenu(d,label,horizontal=false){
  if(!flowSourceAllowed(d)){flowToast("Wis filters of zoektermen om de bordvolgorde te wijzigen.");return;}
  const dialog=siteDialog("Verplaatsen",label+" · sleep of gebruik de opties hieronder."+ (d.kind==="column"?" Gebruik het kolommenu om vaste kolommen los te maken of extra kolommen vast te zetten.":""),"↕");
  const list=element("div","calm-menu");
  const ids=flowNeighbors(d);const i=ids.indexOf(d.id);
  const sortedTask=d.kind==="task"&&!flowManualBoardOrder();
  const up=actionButton(horizontal?"Naar links":"Omhoog",()=>{dialog.close();flowNudge(d,-1);},"calm-menu-option");up.disabled=sortedTask||i<=0;
  const down=actionButton(horizontal?"Naar rechts":"Omlaag",()=>{dialog.close();flowNudge(d,1);},"calm-menu-option");down.disabled=sortedTask||i<0||i>=ids.length-1;
  if(sortedTask)list.append(element("p","muted","Wis filters of sortering om de volgorde binnen een groep te veranderen."));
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
function flowClearDropIndicators(except=null){
  for(const cls of ["flow-drop-before","flow-drop-after","flow-drop-group"]){
    for(const node of document.querySelectorAll("."+cls))if(node!==except)node.classList.remove(cls);
  }
}
function flowClearDrag(){
  flowDragState=null;flowClearDropIndicators();
  for(const node of document.querySelectorAll(".flow-dragging"))node.classList.remove("flow-dragging");
  document.body.classList.remove("flow-task-drag-active");
}
function flowGrip(d,label,horizontal=false){
  const grip=actionButton("⠿",()=>flowMoveMenu(d,label,horizontal),"flow-grip");
  grip.title=d.kind==="task"?"Sleep naar een andere groep of positie · klik voor verplaatsen":"Sleep "+label+" · klik voor verplaatsen";
  grip.setAttribute("aria-label","Verplaats "+label);
  grip.dataset.flowKey=JSON.stringify(d);
  grip.draggable=true;
  grip.addEventListener("dragstart",e=>{
    if(!flowSourceAllowed(d)){e.preventDefault();flowToast("Wis filters of zoektermen om de volgorde te wijzigen.");return;}
    e.stopPropagation?.();flowClearDrag();flowDragState=d;grip.classList.add("flow-dragging");
    if(d.kind==="task")document.body.classList.add("flow-task-drag-active");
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
function flowDropTarget(node,d,horizontal=false,taskOnly=false){
  const allowed=(source,e)=>!isFileDrag(e)&&(!taskOnly||source?.kind==="task")&&flowCompatible(source,d);
  const groupDrop=source=>source?.kind==="task"&&(d.kind==="group"||!flowManualBoardOrder());
  const getPosition=e=>{
    const rect=node.getBoundingClientRect();
    return horizontal?(e.clientX<rect.left+rect.width/2?"before":"after"):(e.clientY<rect.top+rect.height/2?"before":"after");
  };
  node.addEventListener("dragover",e=>{
    if(!allowed(flowDragState,e))return;
    e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect="move";
    flowClearDropIndicators(node);
    const into=groupDrop(flowDragState),pos=into?"after":getPosition(e);
    node.classList.toggle("flow-drop-group",into);
    node.classList.toggle("flow-drop-before",!into&&pos==="before");node.classList.toggle("flow-drop-after",!into&&pos==="after");
  });
  node.addEventListener("dragleave",e=>{
    if(!node.contains(e.relatedTarget)){node.classList.remove("flow-drop-before","flow-drop-after","flow-drop-group");}
  });
  node.addEventListener("drop",e=>{
    const source=flowDragState;if(!allowed(source,e))return;
    e.preventDefault();e.stopPropagation();const pos=groupDrop(source)?"after":getPosition(e);flowClearDrag();performFlowMove(source,d,pos);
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
function openPeoplePicker(project,selected,save,title="Verantwoordelijken kiezen",options={}){
  if(!project||!canSeeProject(project))return;
  const dialog=siteDialog(title,options.description||"Selecteer één of meerdere gebruikers uit deze werkruimte.","◉");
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
  dialog.append(query,list,count);
  if(options.inherit||options.clear){
    const choices=element("div","v113-picker-actions");
    if(options.inherit)choices.append(actionButton("Overnemen van bovenliggende taak",()=>{if(!canSeeProject(project))return;dialog.close();options.inherit();},"small-button"));
    if(options.clear)choices.append(actionButton("Niemand",()=>{selection.clear();refresh();},"small-button"));
    dialog.appendChild(choices);
  }
  dialog.append(footer);refresh();dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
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
  if(!c.expandedWorkspaceIds.includes(id)){const old=c.expandedWorkspaceIds;c.expandedWorkspaceIds=[...old,id];if(!saveHome())c.expandedWorkspaceIds=old;}
}
function toggleNavWorkspace(id){
  const c=homeConfig();
  const old=Array.isArray(c.expandedWorkspaceIds)?c.expandedWorkspaceIds:[...expandedWorkspaces];
  c.expandedWorkspaceIds=old.includes(id)?old.filter(x=>x!==id):[...old,id];if(!saveHome()){c.expandedWorkspaceIds=old;return;}
  const root=Array.from(document.querySelectorAll(".nav-workspace-root")).find(x=>x.dataset.workspaceId===id);
  if(!root){renderProjects();return;}
  const opened=c.expandedWorkspaceIds.includes(id);
  const tree=root.querySelector(".nav-board-tree"),chevron=root.querySelector(".nav-disclosure");
  tree.classList.toggle("nav-open",opened);tree.inert=!opened;tree.setAttribute("aria-hidden",String(!opened));
  chevron.textContent=opened?"▾":"▸";chevron.setAttribute("aria-expanded",String(opened));chevron.title=opened?"Borden inklappen":"Borden uitklappen";
  chevron.setAttribute("aria-label",chevron.title+" · "+workspaceName(id));
}
function renderWorkspaceNav(){
  v115RenderFavorites();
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
// Only display preferences persist; search text and scroll offset are private to the current session/user.
const myWorkViews=new Map();
function myWorkView(user=currentUser){
  if(!myWorkViews.has(user))myWorkViews.set(user,{query:"",scroll:0});
  return myWorkViews.get(user);
}
function saveMyWorkCollapsed(config,value){
  const had=Object.hasOwn(config,"myWorkCollapsed"),old=config.myWorkCollapsed;
  if(old===value)return true;
  config.myWorkCollapsed=value;
  if(saveHome())return true;
  if(had)config.myWorkCollapsed=old;else delete config.myWorkCollapsed;
  return false;
}
function renderMyWorkWidget(body,data,config){
  const bar=element("div","mywork-widget-toolbar");
  const filters=[["open","Open"],["today","Vandaag"],["late","Te laat"],["done","Afgerond"],["all","Alles"]];
  const filter=premiumSelect("mywork-widget-filter",filters,config.myWorkFilter||"open");filter.setAttribute("aria-label","Filter Mijn werk");
  const view=myWorkView(),query=element("input");query.type="search";query.placeholder="Zoek mijn taken en subtaken…";query.setAttribute("aria-label","Zoek mijn taken");query.value=view.query;
  bar.append(query,filter);body.appendChild(bar);
  const list=element("div","mywork-widget-list");list.tabIndex=0;list.setAttribute("role","region");list.setAttribute("aria-label","Scrollbare lijst Mijn werk");body.appendChild(list);
  const footer=element("div","mywork-widget-footer"),count=element("small","mywork-widget-count"),hint=element("small","mywork-widget-scroll-hint","Scroll voor meer");count.setAttribute("aria-live","polite");footer.append(count,hint);body.appendChild(footer);
  list.addEventListener("scroll",()=>{if(!body.hidden)view.scroll=list.scrollTop||0;});
  const paint=()=>{
    list.replaceChildren();const q=query.value.trim().toLowerCase();
    const rows=data.mine.filter(({project,task,rootTask=task})=>{
      const status=deadlineInfo(task).type;
      const allowed=filter.value==="all"||(filter.value==="open"?task.status!=="done":filter.value==="done"?task.status==="done":filter.value==="today"?status==="today":status==="overdue");
      return allowed&&[project.name,rootTask.group,rootTask.name,task.name].join(" ").toLowerCase().includes(q);
    }).sort((a,b)=>(a.task.date||"9999").localeCompare(b.task.date||"9999"));
    count.textContent=rows.length+" "+(rows.length===1?"taak of subtaak":"(sub)taken");hint.hidden=rows.length<=6;
    if(!rows.length){homeEmpty(list,"Geen taken in deze selectie.");list.scrollTop=0;view.scroll=0;return;}
    const rememberedScroll=view.scroll;
    rows.forEach(({project,task,rootTask=task})=>{
      const row=element("div","home-mywork-row");
      const check=actionButton(task.status==="done"?"✓":"",()=>v113ToggleHomeStatus(project,rootTask,task),"premium-check"+(task.status==="done"?" checked":""));check.setAttribute("aria-label",(task.status==="done"?"Heropen ":"Rond af ")+task.name);
      const button=actionButton("",()=>v113OpenHomeNode(project,task,rootTask),"home-mywork-link");
      const info=element("span","home-row-info");info.append(element("strong","",task.name),element("small",rootTask!==task?"v113-home-subitem-caption":"",workspaceName(project.workspaceId)+" / "+project.name+(rootTask!==task?" / "+rootTask.name+" · Subtaak":"")));
      const due=deadlineInfo(task);button.append(info,element("span","home-deadline home-deadline-"+due.type,due.label));
      row.append(check,button);list.appendChild(row);
    });
    list.scrollTop=rememberedScroll;
  };
  filter.addEventListener("change",()=>{
    const had=Object.hasOwn(config,"myWorkFilter"),old=config.myWorkFilter;
    config.myWorkFilter=filter.value;
    if(!saveHome()){if(had)config.myWorkFilter=old;else delete config.myWorkFilter;filter.value=old||"open";return;}
    view.scroll=0;paint();
  });
  query.addEventListener("input",()=>{view.query=query.value;view.scroll=0;paint();});paint();
}
function openMyWorkWidget(){
  const c=homeConfig();if(!c.widgets.some(w=>w.id==="tasks")){const prior=c.widgets;c.widgets=[{id:"tasks",wide:true},...prior];if(!saveHome())c.widgets=prior;}
  if(c.myWorkCollapsed===true)saveMyWorkCollapsed(c,false);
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
 v115UpdateFavoriteButton();
 const project=getProject(),info=document.getElementById("board-context-progress"),gear=document.getElementById("board-context-settings");
 const visible=!homeMode&&project&&workspaceOpenProjectId===project.id;
 info.hidden=!visible;gear.hidden=true; // Projectbeheer staat nu in hetzelfde bordmenu.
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
function v113DefaultWidth(key){const custom=v113Column(getProject(),key);return boardDefaultWidths[key]??(custom?v113ColumnTypes[custom.type][1]:150);}
function v113MinWidth(key){return boardMinWidths[key]??80;}
function columnWidth(key){const v=v115ColumnWidthValue(getProject(),key);return Number.isFinite(v)&&v>0?Math.max(v113MinWidth(key),Math.min(850,v)):v113DefaultWidth(key);}
function applyColumnWidths(){
 const group=document.getElementById("board-colgroup"),table=document.getElementById("task-list")?.parentNode;
 if(!group||!table)return;
 let total=0;for(const col of Array.from(group.children)){const w=columnWidth(col.dataset.columnKey);if(!w)continue;col.style.width=w+"px";total+=w;}
 table.style.width=total+"px";table.style.minWidth=total+"px";v115ApplyPinnedCells();
}
function makeColumnResize(key,label){return v115MakeColumnResize(key,label);}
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
        ...(depth===0?{Herhaling:v115RecurrenceText(node),Vervolg:node.recurrenceGeneratedId?"Aangemaakt":"",Verantwoordelijken:taskOwners(node).join(", "),Prioriteit:premiumFieldValue(project,"priority",node.priority),Groep:node.group,Archief:node.archived?"Gearchiveerd":"Actief"}:{Verantwoordelijken:v113HasExplicitOwners(node)?(taskOwners(node).join(", ")||"Niemand"):"Overgenomen"}),
        "Eigen velden":v113AllDefinitions(project).map(c=>[c,v114AuditValue(project,task,node,c)]).filter(([,v])=>v!=="").map(([c,v])=>c.name+": "+v).join(" · "),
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
    "Standaardkolommen verwijderd":v114RemovedStandard(project).map(k=>project.columnLabels[k]||tableColumns.find(([id])=>id===k)?.[1]||k).join(" · "),
    "Eigen kolommen":JSON.stringify(project.customColumns||[]),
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
        if(!p){const movedFrom=v115OpsAuditMove(project,n,"in");add(movedFrom!==null?kind+" verplaatst uit project":kind+" aangemaakt",n.name,n.taskId,movedFrom||"",movedFrom!==null?project.name:"");continue;}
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
      for(const [id,n] of prev.nodes)if(!next.nodes.has(id)){const movedTo=v115OpsAuditMove(project,n,"out"),kind=n.depth?"Subtaak":"Taak";add(movedTo!==null?kind+" verplaatst naar project":kind+" verwijderd",n.name,n.taskId,movedTo!==null?project.name:"",movedTo||"");}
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
            if(prefs.assignment&&(direct||previous?.direct)&&!previous?.owners.includes(user))
              entries.push({kind:"assignment",recipient:user,nodeId:node.id,actor:currentUser,createdAt:now,id:newId()});
            if(prefs.status&&previous&&!v115OpsTransferContext?.ids.has(node.id)&&(previous.node.status||(previous.node.done?"done":"todo"))!==node.status){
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
 return {id:newId(),name,sourceWorkspaceId:source.id,sourcePrivate:source.visibility==="private",groups:[...project.groups],steps:customSteps,stepLabels:defaultLabels,columnLabels,removedStandardColumns:v114RemovedStandard(project),customColumns:v113TemplateColumns(project),tasks:project.tasks.filter(t=>!t.archived).map(t=>({...v112TemplateTree(t),group:t.group}))};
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
 project.columnLabels={...t.columnLabels};project.removedStandardColumns=v114CleanRemovedStandard(t.removedStandardColumns);project.groupOwners=Object.create(null);project.customColumns=v113CloneTemplateColumns(t);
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
   if(match(t.name,t.description,...taskOwners(t),t.group,...v113SearchValues(p,t,t)))add(t.archived?"Archieftaak":"Taak",t.name,path+" / "+t.group,()=>v112SearchTask(p,t));
   for(const sub of flattenSubitems(t)){
    const subPath=(nodePath(t,sub)||[]).slice(1).map(n=>n.name).join(" / ");
    if(match(sub.name,...v113EffectiveOwners(t,sub),...v113SearchValues(p,sub,t)))add("Subitem",sub.name,taskPath+(subPath?" / "+subPath:""),()=>v112SearchTask(p,t,sub.id));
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
let flowRenderPlanCache=null;
function planDependencyState(project,node){
  const ids=planDependencies(node);if(!ids.length)return [];
  let byId=flowRenderPlanCache?.get(project);if(!byId){byId=new Map(planEntries(project).map(row=>[row.node.id,row]));flowRenderPlanCache?.set(project,byId);}
  return ids.map(id=>{const row=byId.get(id);return {id,row,done:row?.node.status==="done",missing:!row,label:row?.label||"Verwijderde of verplaatste taak"};});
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
  const period=element("span","plan-summary-date",(node.startDate?"Start: "+node.startDate:"Geen startdatum")+" · "+(node.date?"Deadline: "+node.date:"Geen deadline"));panel.appendChild(period);panel.appendChild(v115EstimateControl(project,task,node));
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
function planWindow(project){const key=currentUser+"|"+project.id;if(!planWindows.has(key))planWindows.set(key,{start:planWeek(planToday()),weeks:8,rangeStart:null,top:0});return planWindows.get(key);}
// Render a finite band of weeks, extending it when scrolling near either end.
// A single date anchor (fractional days) retains the viewport across edits and zoom.
function planScrollBand(state){
  const weeks=104,anchor=Math.floor(Number.isFinite(state.start)?state.start:planToday());
  if(!Number.isFinite(state.rangeStart)||anchor<state.rangeStart+28||anchor>state.rangeStart+(weeks-12)*7)state.rangeStart=planWeek(anchor)-52*7;
  return {start:state.rangeStart,weeks,end:state.rangeStart+weeks*7-1};
}
function planWeekWidth(zoom){return ({4:140,8:84,12:62,26:42})[zoom]||84;}
function renderProjectTimeline(project,tasks){
  const root=document.getElementById("timeline-view");const keepFocus=document.activeElement?.classList?.contains("plan-scroll");root.replaceChildren();if(!canSeeProject(project))return;
  const window=planWindow(project),today=planToday(),band=planScrollBand(window),count=band.weeks*7,end=band.end,weekWidth=planWeekWidth(window.weeks);

  const heading=element("div","plan-toolbar"),title=element("div","plan-toolbar-heading"),rangeLabel=element("small","muted plan-visible-period");title.append(element("h3","","Projectplanning"),rangeLabel);heading.appendChild(title);
  const controls=element("div","plan-toolbar-actions");const nav=(label,fn)=>actionButton(label,()=>{fn();renderTasks();},"small-button");
  controls.append(nav("Vandaag",()=>{window.start=planWeek(today);window.rangeStart=null;}));
  const first=nav("Eerste taak",()=>{if(dated.length){window.start=planWeek(Math.min(...dated));window.rangeStart=null;}});controls.appendChild(first);
  const zoom=premiumSelect("",[["4","Detail"],["8","Normaal"],["12","Compact"],["26","Overzicht"]],String(window.weeks));zoom.setAttribute("aria-label","Zoom tijdlijn");zoom.addEventListener("change",()=>{window.weeks=Number(zoom.value)||8;renderTasks();});controls.appendChild(zoom);heading.appendChild(controls);root.appendChild(heading);
  const visible=new Set(tasks.map(task=>task.id)),rows=planEntries(project).filter(row=>visible.has(row.task.id)&&!row.task.archived);
  const dated=rows.flatMap(row=>{const i=planInterval(row.node);return i&&!i.invalid?[i.start]:[];});first.disabled=!dated.length;
  root.appendChild(element("p","muted plan-hint","Scroll naar links of rechts door de weken (trackpad, Shift + muiswiel of pijltjestoetsen). Klik op een taak of balk om de planning aan te passen. Oranje = wacht, groen = afgerond."));
  if(!rows.length){rangeLabel.textContent=planDateLabel(Math.floor(window.start),true);root.appendChild(element("p","empty","Geen taken gevonden. Pas je filters aan of voeg een taak toe."));return;}
  const scroll=element("div","plan-scroll"),grid=element("div","plan-grid");scroll.setAttribute("tabindex","0");scroll.setAttribute("role","region");scroll.setAttribute("aria-label","Tijdlijn, horizontaal scrollbaar, pijltjestoets links en rechts");grid.style.width="calc(var(--plan-label-width) + "+(band.weeks*weekWidth)+"px)";grid.style.setProperty("--plan-week",weekWidth+"px");
  const calendar=element("div","plan-row plan-calendar-header");calendar.appendChild(element("div","plan-frozen plan-header-label","Taak / periode"));
  const weeks=element("div","plan-week-header");weeks.style.gridTemplateColumns="repeat("+band.weeks+","+weekWidth+"px)";
  for(let week=0;week<band.weeks;week++){const day=band.start+week*7;const heading=element("div","plan-week-label",planDateLabel(day));heading.title=planDateLabel(day,true);heading.dataset.week=planISO(day);weeks.appendChild(heading);}calendar.appendChild(weeks);grid.appendChild(calendar);
  let prevGroup=null;
  for(const row of rows){const node=row.node,task=row.task,group=task.group;
    if(row.depth===0&&group!==prevGroup){const header=element("div","plan-row plan-group-row");header.append(element("div","plan-frozen",group),element("div","plan-grid-track"));grid.appendChild(header);prevGroup=group;}
    const line=element("div","plan-row"),label=element("div","plan-frozen plan-task-label"),name=actionButton((row.depth?"↳ ":"")+node.name,()=>planEditor(project,task,node),"plan-task-link");name.style.paddingLeft=Math.min(row.depth,4)*10+"px";name.title=row.label;label.appendChild(name);
    const range=planInterval(node);label.appendChild(element("small","plan-task-date",!range?"Niet ingepland":range.invalid?"Datums conflicteren":(node.startDate?planDateLabel(range.start):"")+(node.startDate&&node.date?" – ":"")+(node.date?planDateLabel(range.end):"")));
    const badge=planBadge(project,node,()=>planEditor(project,task,node));if(badge)label.appendChild(badge);line.appendChild(label);
    const track=element("div","plan-grid-track");if(today>=band.start&&today<=end){const now=element("span","plan-today-line");now.style.left=((today-band.start+.5)/count*100)+"%";now.title="Vandaag";track.appendChild(now);}
    if(range&&!range.invalid&&range.start<=end&&range.end>=band.start){const visibleStart=Math.max(range.start,band.start),visibleEnd=Math.min(range.end,end),isPoint=range.start===range.end;
      const state=node.status==="done"?"plan-bar-done":planBlocked(project,node)||node.status==="blocked"?"plan-bar-wait":"plan-bar-active";
      const bar=actionButton(isPoint?"":node.name,()=>planEditor(project,task,node),"plan-bar "+state+(isPoint?" plan-milestone":""));bar.style.left=((visibleStart-band.start+(isPoint?.5:0))/count*100)+"%";
      if(!isPoint)bar.style.width=((visibleEnd-visibleStart+1)/count*100)+"%";const desc=node.name+" · "+planDateLabel(range.start,true)+(isPoint?"":" – "+planDateLabel(range.end,true));bar.title=desc;bar.setAttribute("aria-label",desc+" · Planning openen");track.appendChild(bar);
    }else{const hint=element("span","plan-track-hint",range?.invalid?"⚠ Startdatum na deadline":range?range.end<band.start?"← Eerdere periode":"Latere periode →":"+ Inplannen");const go=actionButton(hint.textContent,()=>{if(range&&!range.invalid){window.start=planWeek(range.start);window.rangeStart=null;renderTasks();}else planEditor(project,task,node);},"plan-track-hint");track.appendChild(go);}
    line.appendChild(track);grid.appendChild(line);
  }
  scroll.appendChild(grid);root.appendChild(scroll);
  const visiblePeriod=()=>{
    const frozenWidth=calendar.firstElementChild?.getBoundingClientRect?.().width||230;
    const visiblePixels=Math.max(weekWidth,(Number(scroll.clientWidth)||900)-frozenWidth);
    const first=Math.floor(window.start+1e-6),last=Math.max(first,Math.ceil(window.start+visiblePixels/weekWidth*7)-1);
    rangeLabel.textContent=planDateLabel(first,true)+" – "+planDateLabel(last,true);
  };
  // Attach before setting scrollLeft; the scroll width is only known after insertion.
  // A real horizontal scroll event updates the anchor; vertical scroll is also retained.
  scroll.scrollLeft=Math.max(0,(window.start-band.start)/7*weekWidth);
  scroll.scrollTop=window.top||0;
  visiblePeriod();
  if(keepFocus){scroll.focus?.({preventScroll:true});scroll.scrollLeft=Math.max(0,(window.start-band.start)/7*weekWidth);}
  scroll.addEventListener("scroll",()=>{
    if(!root.contains(scroll))return;
    window.start=band.start+(Number(scroll.scrollLeft)||0)/weekWidth*7;
    window.top=Number(scroll.scrollTop)||0;visiblePeriod();
    const max=(Number(scroll.scrollWidth)||0)-(Number(scroll.clientWidth)||0);
    if(max>0&&(scroll.scrollLeft<weekWidth*3||max-scroll.scrollLeft<weekWidth*3)){
      window.rangeStart=null;renderProjectTimeline(project,tasks);
    }
  });
  scroll.addEventListener("keydown",event=>{
    if(event.target!==scroll||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();scroll.scrollLeft+=event.key==='ArrowLeft'?-weekWidth:weekWidth;
  });
  scroll.addEventListener("wheel",event=>{
    if(!event.shiftKey||!event.deltaY||Math.abs(event.deltaX||0)>Math.abs(event.deltaY))return;
    event.preventDefault();const scale=event.deltaMode===1?16:event.deltaMode===2?(Number(scroll.clientWidth)||500):1;scroll.scrollLeft+=event.deltaY*scale;
  },{passive:false});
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

// V1.13 — opt-in bulk selection with one atomic project save.
let bulkScope="",bulkMode=false,bulkIds=new Set(),bulkVisible=[];
function bulkKey(project){return currentUser+"|"+project.id+"|"+activeView;}
function clearBulkSelection(){bulkScope="";bulkMode=false;bulkIds.clear();bulkVisible=[];}
function bulkAvailable(project){return !!project&&canSeeProject(project)&&(activeView==="table"||activeView==="archive");}
function bulkSelected(project){
  if(!bulkAvailable(project)||!bulkMode||bulkScope!==bulkKey(project))return [];
  const visible=new Set(bulkVisible);
  return project.tasks.filter(t=>visible.has(t.id)&&bulkIds.has(t.id)&&t.archived===(activeView==="archive"));
}
function paintBulkBar(project){
  const bar=document.getElementById("bulk-toolbar"),btn=document.getElementById("bulk-mode-button");
  if(!bar||!btn)return;
  btn.hidden=!bulkAvailable(project);btn.textContent=bulkMode?"Selectie sluiten":"Selecteren";btn.setAttribute("aria-pressed",String(!!bulkMode));
  bar.hidden=!bulkMode||!bulkAvailable(project);bar.replaceChildren();
  if(bar.hidden)return;
  const count=bulkSelected(project).length;
  const all=element("input","bulk-checkbox");all.type="checkbox";all.checked=bulkVisible.length>0&&count===bulkVisible.length;all.indeterminate=count>0&&count<bulkVisible.length;all.disabled=bulkVisible.length===0;all.setAttribute("aria-label","Alle zichtbare taken selecteren");
  all.addEventListener("change",()=>{bulkIds=new Set(all.checked?bulkVisible:[]);renderTasks();document.getElementById("bulk-toolbar").querySelector("input")?.focus();});
  const label=element("label","bulk-all-label");label.append(all,element("span","",count+" geselecteerd"));
  const actions=actionButton("Acties",()=>openBulkActions(project),"primary bulk-action-button");actions.disabled=count===0;
  const clear=actionButton("Wis selectie",()=>{bulkIds.clear();renderTasks();},"small-button");clear.disabled=count===0;
  bar.append(label,actions,clear,element("span","bulk-hint","Alleen zichtbare hoofdtaken"));
}
function prepareBulk(project,tasks){
  if(!bulkAvailable(project)||bulkScope!==bulkKey(project)){clearBulkSelection();if(bulkAvailable(project))bulkScope=bulkKey(project);}
  bulkVisible=tasks.filter(t=>!collapsedGroups.has(project.id+"|"+t.group)).map(t=>t.id);
  const allowed=new Set(bulkVisible);for(const id of bulkIds)if(!allowed.has(id))bulkIds.delete(id);
  paintBulkBar(project);
}
function bulkToggle(project){
  if(!bulkAvailable(project))return;
  if(bulkScope!==bulkKey(project))clearBulkSelection();bulkScope=bulkKey(project);bulkMode=!bulkMode;bulkIds.clear();renderTasks();
}
function bulkTaskCheckbox(project,task){
  if(!bulkMode||bulkScope!==bulkKey(project))return null;
  const check=element("input","bulk-checkbox bulk-row-checkbox");check.type="checkbox";check.dataset.bulkTaskId=task.id;check.checked=bulkIds.has(task.id);check.setAttribute("aria-label","Selecteer "+task.name);
  check.addEventListener("click",e=>e.stopPropagation?.());
  check.addEventListener("change",()=>{if(check.checked)bulkIds.add(task.id);else bulkIds.delete(task.id);renderTasks();Array.from(document.querySelectorAll(".bulk-row-checkbox")).find(b=>b.dataset.bulkTaskId===task.id)?.focus();});
  return check;
}
function bulkGroupCheckbox(project,group,members,collapsed){
  if(!bulkMode||bulkScope!==bulkKey(project)||collapsed||!members.length)return null;
  const ids=members.map(t=>t.id),count=ids.filter(id=>bulkIds.has(id)).length;
  const check=element("input","bulk-checkbox bulk-group-checkbox");check.type="checkbox";check.dataset.bulkGroup=group;check.checked=count===ids.length;check.indeterminate=count>0&&count<ids.length;check.setAttribute("aria-label","Selecteer zichtbare taken in "+group);
  check.addEventListener("change",()=>{for(const id of ids){if(check.checked)bulkIds.add(id);else bulkIds.delete(id);}renderTasks();Array.from(document.querySelectorAll(".bulk-group-checkbox")).find(b=>b.dataset.bulkGroup===group)?.focus();});
  return check;
}
function bulkApply(project,ids,kind,value,scope=bulkScope){
  if(!bulkAvailable(project)||bulkScope!==scope||bulkKey(project)!==scope)return false;
  const selected=bulkSelected(project);
  if(!ids.length||ids.some(id=>!selected.some(t=>t.id===id)))return false;
  const tasks=selected.filter(t=>ids.includes(t.id)),user=currentUser;
  if(kind==="group"&&(!project.groups.includes(value)||activeView==="archive"))return false;
  if(["addOwners","replaceOwners"].includes(kind)&&(activeView==="archive"||!Array.isArray(value)||value.some(u=>!demoUsers.includes(u)||!canAccessProjectAs(project,u))))return false;
  if(kind==="archive"&&activeView!=="table"||kind==="restore"&&activeView!=="archive")return false;
  if(!["group","addOwners","replaceOwners","archive","restore"].includes(kind))return false;
  const keys=kind==="group"?["group"]:kind==="addOwners"||kind==="replaceOwners"?["owner","owners"]:["archived"];
  const capture=t=>Object.fromEntries(keys.map(k=>[k,Array.isArray(t[k])?[...t[k]]:t[k]]));
  const apply=(t,state)=>{for(const k of keys){if(state[k]===undefined)delete t[k];else t[k]=Array.isArray(state[k])?[...state[k]]:state[k];}};
  const before=tasks.map(t=>[t,capture(t)]);
  for(const t of tasks){
    if(kind==="group")t.group=value;
    else if(kind==="archive"||kind==="restore")t.archived=kind==="archive";
    else {t.owners=kind==="addOwners"?[...new Set([...taskOwners(t),...value])]:[...new Set(value)];t.owner=t.owners[0]||"";}
  }
  if(!saveProjects()){for(const [t,state] of before)apply(t,state);return false;}
  const after=tasks.map(t=>[t,capture(t)]);
  bulkIds.clear();render();
  const labels={group:"verplaatst",addOwners:"toewijzingen toegevoegd",replaceOwners:"opnieuw toegewezen",archive:"gearchiveerd",restore:"hersteld"};
  flowToast(tasks.length+" "+(tasks.length===1?"taak":"taken")+" "+labels[kind]+".",()=>{
    if(user!==currentUser||!canSeeProject(project)||!projects.includes(project)||!canWriteProjects())return false;
    if(before.some(([t,state])=>!project.tasks.includes(t)||(kind==="group"&&!project.groups.includes(state.group))))return false;
    if(after.some(([t,state])=>JSON.stringify(capture(t))!==JSON.stringify(state)))return false;
    for(const [t,state] of before)apply(t,state);
    if(!saveProjects()){for(const [t,state] of after)apply(t,state);return false;}
    render();return true;
  });
  return true;
}
function openBulkActions(project){
  const selected=bulkSelected(project);if(!selected.length)return;
  const ids=selected.map(t=>t.id),scope=bulkScope;
  const dialog=siteDialog("Acties voor "+ids.length+" "+(ids.length===1?"taak":"taken"),"De actie geldt alleen voor de geselecteerde zichtbare hoofdtaken.","▣");dialog.classList.add("bulk-action-dialog");
  const list=element("div","calm-menu");
  const option=(title,desc,fn)=>{const copy=element("span");copy.append(element("strong","",title),element("small","muted",desc));const button=actionButton("",()=>{dialog.close();fn();},"calm-menu-option");button.append(copy,element("span","calm-menu-arrow","›"));list.append(button);};
  if(activeView==="archive"){
    option("Herstellen uit archief","Alle gegevens en subtaken blijven behouden.",()=>bulkApply(project,ids,"restore",null,scope));
  }else{
    option("Verplaatsen naar groep","Verplaats alle geselecteerde taken naar één groep.",()=>{
      const d=siteDialog("Taken verplaatsen","Kies de groep waarin de geselecteerde taken komen.","▦");
      const label=element("label","calm-form-label","Groep"),select=premiumSelect("",project.groups.map(g=>[g,g]));label.append(select);
      const foot=element("div","delete-confirm-footer");foot.append(actionButton("Annuleren",()=>d.close(),"small-button"),actionButton("Verplaatsen",()=>{if(bulkApply(project,ids,"group",select.value,scope))d.close();},"primary"));d.append(label,foot);d.addEventListener("close",()=>d.remove(),{once:true});d.showModal();
    });
    option("Verantwoordelijken toevoegen","Houd bestaande verantwoordelijken en voeg collega's toe.",()=>openPeoplePicker(project,[],names=>{if(names.length)bulkApply(project,ids,"addOwners",names,scope);},"Verantwoordelijken toevoegen"));
    option("Verantwoordelijken vervangen","Vervang alle huidige toewijzingen. Leeg kiezen verwijdert de toewijzingen.",()=>openPeoplePicker(project,[],names=>bulkApply(project,ids,"replaceOwners",names,scope),"Verantwoordelijken vervangen"));
    option("Archiveren","Verplaats de taken met alle informatie naar het archief, niet verwijderen.",async()=>{if(await confirmSite("Taken archiveren?",ids.length+" geselecteerde taken worden naar het archief verplaatst.","Archiveren"))bulkApply(project,ids,"archive",null,scope);});
  }
  const foot=element("div","delete-confirm-footer");foot.append(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function initV113Bulk(){document.getElementById("bulk-mode-button").addEventListener("click",()=>bulkToggle(getProject()));}

// Same branded choice pattern for priorities as for task status.
function makePriorityChoice(value,onChange,locked=false){
  const label=id=>priorityOptions.find(([k])=>k===id)?.[1]||"Normaal";
  const button=actionButton(label(value),()=>openPriorityPalette(button.value,next=>{
    if(onChange&&onChange(next)===false)return false;
    button.value=next;button.textContent=label(next);button.className="priority priority-palette-button "+next;button.setAttribute("aria-label","Prioriteit: "+label(next));return true;
  }),"priority priority-palette-button "+value);
  button.value=value;button.disabled=!!locked;button.setAttribute("aria-label","Prioriteit: "+label(value));button.setAttribute("aria-haspopup","dialog");return button;
}
function openPriorityPalette(value,apply){
  const dialog=siteDialog("Prioriteit wijzigen","Kies de prioriteit.","◈");dialog.classList.add("status-palette-dialog","priority-palette-dialog");
  const list=element("div","status-palette-list");
  for(const [id,title] of priorityOptions){
    const b=actionButton("",()=>{if(apply(id)!==false)dialog.close();},"status-palette-choice priority-palette-choice");
    b.append(element("span","priority status-swatch "+id,title),element("span","status-palette-check",value===id?"✓":""));b.setAttribute("aria-pressed",String(value===id));list.append(b);
  }
  const foot=element("div","delete-confirm-footer");foot.append(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function taskPriorityPicker(task){
  return makePriorityChoice(task.priority,next=>{
    const result=findTask(task.id);if(!result||result.task!==task||task.archived)return false;
    const before=task.priority;if(next===before)return true;task.priority=next;
    if(!saveProjects()){task.priority=before;return false;}
    render();if(document.getElementById("task-dialog").open&&detailTaskId===task.id)renderDetail();return true;
  },task.archived);
}

/* V1.13 — project-specific, typed columns; local per-user visibility. */
const v113ColumnTypes={text:["Tekst",180],number:["Getal",125],checkbox:["Checkbox",105],link:["Link",235],choice:["Dropdown",160],date:["Datum",160]};
const v114Extensions=Object.create(null);
function v114RegisterType(type,spec){
 if(typeof type!=="string"||!spec||typeof spec.label!=="string"||typeof spec.control!=="function")return;
 v114Extensions[type]=spec;v113ColumnTypes[type]=[spec.label,Number(spec.width)||160];
}
function v114Type(type){return v114Extensions[type]||null;}
function v114ColumnContext(project,node,task=null){
 if(task)return task;if(!project)return null;
 return project.tasks.find(t=>t===node||!!nodePath(t,node))||null;
}
function v114RefreshColumnViews(project,task){
 if(getProject()===project)renderTasks();
 if(document.getElementById("task-dialog").open&&detailTaskId===task.id&&findTask(task.id))renderDetail();
}
function v114AuditValue(project,task,node,column){
 const spec=v114Type(column.type);
 if(spec?.auditValue)return String(spec.auditValue(project,node,column,task)??"");
 return v113ValueLabel(node,column,project,task);
}
function v113AllDefinitions(project){
 const seen=new Set();return (Array.isArray(project?.customColumns)?project.customColumns:[]).filter(c=>c&&typeof c.id==="string"&&c.id.startsWith("custom-")&&!seen.has(c.id)&&seen.add(c.id)&&typeof c.name==="string"&&Object.hasOwn(v113ColumnTypes,c.type));
}
function v113ColumnDefinitions(project){return v113AllDefinitions(project).filter(c=>!c.archived);}
function v113ColumnOptions(c){const seen=new Set();return (Array.isArray(c?.options)?c.options:[]).filter(o=>o&&typeof o.id==="string"&&o.id.startsWith("choice-")&&!seen.has(o.id)&&seen.add(o.id)&&typeof o.label==="string");}
function v113Column(project,key){return v113AllDefinitions(project).find(c=>c.id===key);}
function v113HiddenColumns(project){const map=homeConfig().hiddenCustomColumns;const ids=map&&typeof map==="object"&&!Array.isArray(map)&&Array.isArray(map[project?.id])?map[project.id]:[];return ids.filter(id=>typeof id==="string"&&!["task","actions"].includes(id));}
function v113SetHidden(project,id,hidden){
 if(!projects.includes(project)||!canSeeProject(project)||!v114HideableColumn(project,id))return false;
 const cfg=homeConfig(),before=cfg.hiddenCustomColumns;const old=v113HiddenColumns(project);cfg.hiddenCustomColumns={...(before&&typeof before==="object"&&!Array.isArray(before)?before:{}),[project.id]:hidden?[...new Set([...old,id])]:old.filter(x=>x!==id)};
 if(!saveHome()){cfg.hiddenCustomColumns=before;return false;}renderTasks();return true;
}
function v113GetValue(node,column){const values=node?.customValues;return values&&typeof values==="object"&&!Array.isArray(values)&&Object.hasOwn(values,column.id)?values[column.id]:undefined;}
function v113ValueLabel(node,column,project=null,task=null){const spec=v114Type(column.type);if(spec?.valueLabel)return String(spec.valueLabel(project,node,column,v114ColumnContext(project,node,task))??"");const value=v113GetValue(node,column);if(value===undefined||value===null||value==="")return "";if(column.type==="checkbox")return value===true?"Ja":"Nee";if(column.type==="choice"){const values=Array.isArray(value)?value:[value];return values.map(id=>v113ColumnOptions(column).find(o=>o.id===id)?.label||"Onbekende keuze").join(", ");}return typeof value==="string"||typeof value==="number"?String(value):"";}
function v113SearchValues(project,node,task=null){if(!canSeeProject(project))return [];return v113ColumnDefinitions(project).map(c=>v113ValueLabel(node,c,project,task)).filter(Boolean);}
function v113SafeLink(value){try{const u=new URL(String(value));return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}}
function v113ValidValue(c,value,project=null,task=null,node=null){if(c.type==="formula")return false;if(value===undefined)return true;const spec=v114Type(c.type);if(spec?.valid)return !!spec.valid(c,value,project,task,node);switch(c.type){case "checkbox":return typeof value==="boolean";case "number":return typeof value==="number"&&Number.isFinite(value);case "date":return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&planDay(value)!==null;case "choice":{const options=v113ColumnOptions(c);const valid=id=>typeof id==="string"&&options.some(o=>o.id===id);return c.multiple===true&&Array.isArray(value)?value.length<=options.length&&new Set(value).size===value.length&&value.every(valid):valid(value);}case "link":return typeof value==="string"&&value.length<=2048&&!!v113SafeLink(value);case "text":return typeof value==="string"&&value.length<=1000;default:return false;}}
function v113SetValue(project,task,node,columnId,value){
 const current=v113ColumnDefinitions(project).find(c=>c.id===columnId);if(!current||!projects.includes(project)||!canSeeProject(project)||!project.tasks.includes(task)||task.archived||!nodePath(task,node)||!v113ValidValue(current,value,project,task,node))return false;
 if(v113GetValue(node,current)===value)return true;
 const before=node.customValues;const next=before&&typeof before==="object"&&!Array.isArray(before)?{...before}:{};if(value===undefined)delete next[columnId];else next[columnId]=value;
 node.customValues=next;if(!saveProjects()){if(before===undefined)delete node.customValues;else node.customValues=before;return false;}return true;
}
function v113ColumnControl(project,task,node,column,locked=false,fromDetail=false){
 const wrap=element("div","v113-column-control v113-type-"+column.type);wrap.dataset.customColumnId=column.id;
 const spec=v114Type(column.type);if(spec)return spec.control(project,task,node,column,locked,fromDetail,wrap)||wrap;
 if(column.type==="choice"){
  const button=actionButton("",()=>{if(task.archived||locked||!canSeeProject(project))return;
   const live=v113ColumnDefinitions(project).find(c=>c.id===column.id);if(!live)return;
   if(live.multiple===true){v114OpenMultiChoice(project,task,node,live);return;}
   const dialog=siteDialog(live.name,"Kies een waarde voor "+node.name+".","◫");dialog.classList.add("status-palette-dialog","v113-choice-dialog");const list=element("div","status-palette-list");
   for(const option of [{id:undefined,label:"Geen keuze"},...v113ColumnOptions(live).filter(o=>!o.archived)]){
    const item=actionButton("",()=>{if(!v113SetValue(project,task,node,live.id,option.id))return;dialog.close();paint();v114RefreshColumnViews(project,task);},"status-palette-choice");
    const selected=v113GetValue(node,live)===option.id;item.setAttribute("aria-pressed",String(selected));item.append(element("span","v113-choice-label",option.label),element("span","status-palette-check",selected?"✓":""));list.appendChild(item);
   }
   const foot=element("div","delete-confirm-footer");foot.appendChild(actionButton("Sluiten",()=>dialog.close()));dialog.append(list,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
  },"v113-column-input v113-choice-button");const paint=()=>{const value=v113ValueLabel(node,column);button.textContent=value||"—";button.setAttribute("aria-label",column.name+" · "+node.name+": "+(value||"Geen keuze"));};paint();button.disabled=locked||task.archived;button.setAttribute("aria-haspopup","dialog");wrap.appendChild(button);return wrap;
 }
 let input=element("input","v113-column-input");input.setAttribute("aria-label",column.name+" · "+node.name);input.disabled=locked||task.archived;
 const link=column.type==="link"?element("a","v113-link-open","↗"):null;if(link){link.target="_blank";link.rel="noopener noreferrer";link.title="Open link in nieuw tabblad";link.setAttribute("aria-label","Open link: "+column.name);}
 if(column.type==="choice"){
  const empty=element("option","","—");empty.value="";input.appendChild(empty);
  for(const o of v113ColumnOptions(column)){const option=element("option","",o.label+(o.archived?" (verborgen)":""));option.value=o.id;option.disabled=!!o.archived;input.appendChild(option);}
 }else{input.type={text:"text",number:"number",checkbox:"checkbox",link:"url",date:"date"}[column.type];if(column.type==="text")input.maxLength=1000;if(column.type==="link"){input.maxLength=2048;input.placeholder="https://…";}if(column.type==="number")input.step="any";}
 const paint=()=>{const value=v113GetValue(node,column);if(column.type==="checkbox")input.checked=value===true;else input.value=value===undefined||value===null?"":String(value);if(link){const href=v113SafeLink(value);link.hidden=!href;if(href)link.href=href;else link.removeAttribute("href");}};paint();
 input.addEventListener("change",()=>{
  let value=input.value;if(column.type==="checkbox")value=!!input.checked;else if(column.type==="number"){const raw=input.value.trim();if(input.validity?.badInput){paint();showSiteNotice("Voer een geldig getal in.");return;}value=raw===""?undefined:Number(raw);}else {value=String(input.value||"").trim()||undefined;}
  if(!v113ValidValue(column,value)){paint();showSiteNotice(column.type==="link"?"Gebruik een geldige http- of https-link, zonder inloggegevens.":"Deze waarde past niet bij het kolomtype.");return;}
  if(!v113SetValue(project,task,node,column.id,value)){paint();return;}paint();v114RefreshColumnViews(project,task);
 });wrap.appendChild(input);if(link)wrap.appendChild(link);return wrap;
}
function v113ColumnCell(project,task,node,column){const td=element("td","v113-custom-cell");td.dataset.customColumnId=column.id;td.appendChild(v113ColumnControl(project,task,node,column));return td;}
const flowExtraFieldOpen=new Map();
function v113DetailFields(project,task,node=task){
 const columns=v113ColumnDefinitions(project),key=currentUser+"|"+project.id+"|"+task.id;const root=element(node===task?"details":"div","v113-detail-custom");if(!columns.length){root.hidden=true;return root;}
 if(node===task){root.open=flowExtraFieldOpen.has(key)?flowExtraFieldOpen.get(key):columns.length<=4;const summary=element("summary","flows-extra-fields-summary");summary.append(element("strong","","Eigen velden"),element("span","muted",columns.length+" velden"));root.append(summary);root.addEventListener("toggle",()=>flowExtraFieldOpen.set(key,root.open));}
 const grid=element("div","v113-custom-grid");for(const c of columns){const label=element("label","v113-custom-label",c.name);label.appendChild(v113ColumnControl(project,task,node,c,task.archived,true));grid.appendChild(label);}root.appendChild(grid);return root;
}
function v113ColumnNameAvailable(project,name,ignoreId){const q=name.trim().toLocaleLowerCase("nl-NL");return ![...tableColumns.map(([key,title])=>({id:key,name:project.columnLabels[key]||title})),...v113AllDefinitions(project)].some(c=>c.id!==ignoreId&&c.name.trim().toLocaleLowerCase("nl-NL")===q);}
function v113SaveDefinition(project,definition){
 if(!projects.includes(project)||!canSeeProject(project)||!definition?.name?.trim()||!v113ColumnNameAvailable(project,definition.name,definition.id)||!Object.hasOwn(v113ColumnTypes,definition.type))return false;
 const prev=project.customColumns;const all=Array.isArray(prev)?prev:[];project.customColumns=all.some(c=>c.id===definition.id)?all.map(c=>c.id===definition.id?definition:c):[...all,definition];
 if(!saveProjects()){if(prev===undefined)delete project.customColumns;else project.customColumns=prev;return false;}renderTasks();return true;
}
function v113ColumnEditor(project,existing=null,onSaved=()=>{},preferredType=null){
 if(!canSeeProject(project))return;const dialog=siteDialog(existing?"Kolom aanpassen":"Eigen kolom toevoegen","Velden zijn beschikbaar in dit project, ook in de taakdetails.","▥");dialog.classList.add("v113-column-dialog");
 const form=element("form","site-prompt-form");const name=element("input");name.value=existing?.name||"";name.required=true;name.maxLength=50;name.setAttribute("aria-label","Kolomnaam");name.placeholder="Bijv. Offertenummer";
 const field=(title,control)=>{const label=element("label","v113-custom-label",title);label.appendChild(control);form.appendChild(label);};field("Kolomnaam",name);
 const type=element("select");for(const [id,[label]] of Object.entries(v113ColumnTypes)){const option=element("option","",label);option.value=id;type.appendChild(option);}type.value=existing?.type||preferredType||"text";type.disabled=!!existing||!!preferredType;type.setAttribute("aria-label","Kolomtype");field("Type",type);
 if(existing)form.appendChild(element("p","muted","Het type blijft hetzelfde, zodat bestaande gegevens niet verloren gaan."));
 let options=existing?v113ColumnOptions(existing).map(o=>({...o})):[];const optionsPanel=element("div","v113-choice-editor");const optionList=element("div","v113-option-list");const multipleLabel=element("label","v114-multiple-option");const multiple=element("input");multiple.type="checkbox";multiple.checked=existing?.multiple===true;multiple.disabled=existing?.multiple===true;multiple.setAttribute("aria-label","Meerdere opties kiezen");multipleLabel.append(multiple,element("span","","Meerdere opties per taak toestaan"));
 optionsPanel.append(element("strong","","Keuzes"),multipleLabel,optionList);const paint=()=>{optionList.replaceChildren();if(!options.length)optionList.appendChild(element("p","muted","Voeg een paar keuzemogelijkheden toe."));for(const choice of options){const row=element("div","v113-option-row");const input=element("input");input.value=choice.label;input.maxLength=60;input.placeholder="Keuze";input.disabled=!!choice.archived;input.setAttribute("aria-label","Keuzetekst");input.addEventListener("input",()=>choice.label=input.value);const toggle=actionButton(choice.archived?"Herstellen":"Verbergen",()=>{choice.archived=!choice.archived;paint();},"small-button");row.append(input,toggle);optionList.appendChild(row);}};const addChoice=actionButton("+ Keuze toevoegen",()=>{options.push({id:"choice-"+newId(),label:""});paint();optionList.querySelectorAll("input")[options.length-1]?.focus();},"small-button");optionsPanel.appendChild(addChoice);form.appendChild(optionsPanel);const extraHost=element("div","v114-extension-editor");form.appendChild(extraHost);let extensionEditor=null;
 const displayOptions=()=>{optionsPanel.hidden=type.value!=="choice";extraHost.replaceChildren();const spec=v114Type(type.value);extensionEditor=spec?.editor?spec.editor(project,existing?.type===type.value?existing:null):null;if(extensionEditor?.element)extraHost.appendChild(extensionEditor.element);extraHost.hidden=!extensionEditor?.element;};
 type.addEventListener("change",displayOptions);paint();displayOptions();
 const footer=element("div","delete-confirm-footer");const submit=element("button","primary",existing?"Opslaan":"Kolom toevoegen");submit.type="submit";footer.append(actionButton("Annuleren",()=>dialog.close()),submit);form.appendChild(footer);dialog.appendChild(form);
 form.addEventListener("submit",e=>{e.preventDefault();const title=name.value.trim();if(!title)return;if(!v113ColumnNameAvailable(project,title,existing?.id)){showSiteNotice("Er bestaat al een kolom met deze naam.");return;}
  if(type.value==="choice"){for(const o of options)o.label=o.label.trim();const active=options.filter(o=>!o.archived);if(!active.length||options.some(o=>!o.label)||new Set(active.map(o=>o.label.toLowerCase())).size!==active.length){showSiteNotice("Voeg minimaal één ingevulde, unieke actieve keuze toe.");return;}}
  const extra=extensionEditor?.read?extensionEditor.read():{};if(extra===null||extra===false)return;const definition={...(existing||{}),id:existing?.id||"custom-"+newId(),name:title,type:type.value,options:type.value==="choice"?options:[],...(type.value==="choice"?{multiple:!!multiple.checked}:{}),...(extra||{})};if(!v113SaveDefinition(project,definition))return;dialog.close();onSaved();flowToast(existing?"Kolom aangepast.":"Kolom toegevoegd.");
 });dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();name.focus();
}
function v113ManageColumns(project){
 if(!canSeeProject(project))return;
 const dialog=siteDialog("Kolommen beheren",project.name+" · Verwijderde kolommen zijn herstelbaar. Persoonlijk verborgen kolommen veranderen alleen jouw bordweergave.","▥");
 dialog.classList.add("v113-column-dialog","v114-column-manager-dialog");
 const list=element("div","v113-column-manager");dialog.append(list);
 const user=currentUser;
 const paint=()=>{
  list.replaceChildren();if(user!==currentUser||!canSeeProject(project)){dialog.close();return;}
  const heading=title=>list.append(element("h3","v114-column-section",title));
  const rowFor=(key,name,type,removed)=>{
    const row=element("div","v113-column-manager-row");row.dataset.columnId=key;
    const hidden=v113HiddenColumns(project).includes(key),compact=compactBoardEnabled()&&["files","comments"].includes(key);
    const copy=element("div");copy.append(element("strong","",name),element("small","muted",type+(removed?" · Verwijderd uit bord":hidden?" · Persoonlijk verborgen":compact?" · Compacte weergave":" · Zichtbaar")));
    const actions=element("div","v113-column-actions");
    if(removed)actions.append(actionButton("Herstellen",()=>{if(v114RestoreColumn(project,key))paint();},"small-button"));
    else{
      actions.append(actionButton("Wijzigen",()=>{const c=v113Column(project,key);if(c)v113ColumnEditor(project,c,paint);else {dialog.close();renameColumn(key,tableColumns.find(([k])=>k===key)?.[1]||name);}},"small-button"));
      const show=hidden||compact;actions.append(actionButton(show?"Tonen":"Verbergen",()=>{if(show?v114ShowColumn(project,key):v113SetHidden(project,key,true))paint();},"small-button"));
      actions.append(actionButton("Verwijderen",async()=>{if(await v114RemoveColumn(project,key,user))paint();},"small-button danger-button"));
    }
    row.append(copy,actions);list.append(row);
  };
  heading("Standaardkolommen");list.append(element("p","muted","Taaknaam en acties blijven altijd beschikbaar. Andere standaardvelden kunnen uit de tabel verdwijnen; bestaande gegevens blijven in taakdetails."));
  for(const [key,title] of tableColumns.filter(([key])=>v114StandardKeys().includes(key)))rowFor(key,project.columnLabels[key]||title,"Standaard",v114RemovedStandard(project).includes(key));
  heading("Eigen kolommen");
  const all=v113AllDefinitions(project);if(!all.length)list.append(element("p","muted","Nog geen eigen kolommen."));
  for(const col of all)rowFor(col.id,col.name,v113ColumnTypes[col.type][0],!!col.archived);
 };
 paint();const foot=element("div","delete-confirm-footer");foot.append(actionButton("Sluiten",()=>dialog.close()),actionButton("+ Kolom toevoegen",()=>v114ColumnLibrary(project,paint),"primary"));dialog.append(foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function v113TemplateColumns(project){return v113ColumnDefinitions(project).map(c=>({id:c.id,name:c.name,type:c.type,...(c.type==="choice"?{multiple:c.multiple===true}:{}),options:v113ColumnOptions(c).filter(o=>!o.archived).map(o=>o.label),...(v114Type(c.type)?.template?.(c)||{})}));}
function v113CloneTemplateColumns(template){
 const columns=(Array.isArray(template.customColumns)?template.customColumns:[]).filter(c=>c&&typeof c.name==="string"&&Object.hasOwn(v113ColumnTypes,c.type));
 const fresh=columns.map(c=>({source:c,id:"custom-"+newId()}));const idMap=new Map(fresh.filter(x=>typeof x.source.id==="string").map(x=>[x.source.id,x.id]));
 return fresh.map(({source:c,id})=>({id,name:c.name,type:c.type,...(c.type==="choice"?{multiple:c.multiple===true}:{}),options:(Array.isArray(c.options)?c.options:[]).filter(o=>typeof o==="string").map(label=>({id:"choice-"+newId(),label})),...(v114Type(c.type)?.clone?.(c,idMap)||{})}));
}


/* 1.13 — named private board views, stored alongside existing per-user Home settings. */
const v113ViewLabels={table:"Tabel",kanban:"Kanban",calendar:"Kalender",timeline:"Tijdlijn",ideas:"Ideeën",archive:"Archief"};
const v113ViewFilters={owner:"premium-owner-filter",status:"premium-status-filter",priority:"premium-priority-filter",sort:"premium-sort",deadline:"deadline-filter"};
function v113ViewProjectValue(config,field,projectId){const map=config?.[field];return map&&typeof map==="object"&&!Array.isArray(map)&&Object.hasOwn(map,projectId)?map[projectId]:undefined;}
function v113ViewSetProjectValue(config,field,projectId,value){const map=config[field];const next=Object.assign(Object.create(null),map&&typeof map==="object"&&!Array.isArray(map)?map:{});next[projectId]=value;config[field]=next;}
function v113ViewCanManage(project,user=currentUser){return user===currentUser&&!!project&&getProject()===project&&canSeeProject(project);}
function v113ViewCompact(project=getProject()){
  const config=homeConfig();const setting=project?v113ViewProjectValue(config,"boardDetailsByProject",project.id):undefined;
  return typeof setting==="boolean"?!setting:config.boardDetails!==true;
}
function v113ViewToggleDetails(project=getProject()){
  if(!v113ViewCanManage(project))return false;
  const cfg=homeConfig(),before=cfg.boardDetailsByProject;
  v113ViewSetProjectValue(cfg,"boardDetailsByProject",project.id,v113ViewCompact(project));
  if(!saveHome()){if(before===undefined)delete cfg.boardDetailsByProject;else cfg.boardDetailsByProject=before;return false;}
  renderTasks();return true;
}
function v113ViewColumns(project){return [...new Set(flowColumnOrder(project.id))];}
function v113ViewHiddenColumns(project){const hidden=v113ViewProjectValue(homeConfig(),"hiddenCustomColumns",project.id);return Array.isArray(hidden)?[...new Set(hidden.filter(id=>typeof id==="string"))]:[];}
function v113CaptureView(project=getProject()){
  if(!v113ViewCanManage(project))return null;
  const filters=Object.fromEntries(Object.entries(v113ViewFilters).map(([field,id])=>[field,String(document.getElementById(id).value||"")]));
  const columnOrder=v113ViewColumns(project),columnWidths=Object.create(null);
  for(const key of columnOrder){const width=Number(columnWidth(key));if(Number.isFinite(width)&&width>0)columnWidths[key]=width;}
  return {version:1,view:flowViewIds.includes(activeView)?activeView:"table",query:String(document.getElementById("search").value||"").slice(0,1000),filters,compact:compactBoardEnabled(),columnOrder,columnWidths,pinnedColumns:v115PinnedColumns(project),hiddenCustomColumns:v113ViewHiddenColumns(project).filter(id=>columnOrder.includes(id))};
}
function v113SavedViews(project=getProject()){
  if(!v113ViewCanManage(project))return [];
  const list=v113ViewProjectValue(homeConfig(),"savedBoardViews",project.id);
  if(!Array.isArray(list))return [];
  return list.filter(item=>item&&typeof item.id==="string"&&typeof item.name==="string"&&item.name.trim()&&item.state&&typeof item.state==="object"&&!Array.isArray(item.state)).slice(0,50);
}
function v113SaveViewList(project,list){
  if(!v113ViewCanManage(project))return false;
  const cfg=homeConfig(),before=cfg.savedBoardViews;
  v113ViewSetProjectValue(cfg,"savedBoardViews",project.id,list);
  if(!saveHome()){if(before===undefined)delete cfg.savedBoardViews;else cfg.savedBoardViews=before;return false;}
  return true;
}
function v113ViewName(name){return typeof name==="string"?name.trim().slice(0,80):"";}
function v113ViewNameTaken(list,name,except=null){return list.some(v=>v.id!==except&&v.name.trim().toLocaleLowerCase("nl-NL")===name.toLocaleLowerCase("nl-NL"));}
function v113CreateView(project,name){
  const list=v113SavedViews(project);name=v113ViewName(name);
  if(!v113ViewCanManage(project)||!name||list.length>=50||v113ViewNameTaken(list,name))return false;
  const state=v113CaptureView(project);if(!state)return false;
  return v113SaveViewList(project,[...list,{id:newId(),name,state,createdAt:new Date().toISOString()}]);
}
function v113RenameView(project,id,name){
  const list=v113SavedViews(project);name=v113ViewName(name);
  if(!name||!list.some(v=>v.id===id)||v113ViewNameTaken(list,name,id))return false;
  return v113SaveViewList(project,list.map(v=>v.id===id?{...v,name}:v));
}
function v113DeleteView(project,id){const views=v113SavedViews(project);return views.some(v=>v.id===id)&&v113SaveViewList(project,views.filter(v=>v.id!==id));}
function v113ViewApplyState(project,state){
  if(!v113ViewCanManage(project)||!state||typeof state!=="object")return {ok:false,adapted:false};
  const cfg=homeConfig(),fields=["columnOrder","columnWidths","hiddenCustomColumns","boardDetailsByProject","pinnedColumns"],before=Object.fromEntries(fields.map(field=>[field,cfg[field]]));
  const known=v113ViewColumns(project),knownSet=new Set(known),storedKeys=Array.isArray(state.columnOrder)?[...new Set(state.columnOrder.filter(key=>typeof key==="string"))]:[];let adapted=storedKeys.some(key=>!knownSet.has(key));
  // New columns are not discarded; unavailable/deleted columns are ignored.
  const order=[...storedKeys.filter(key=>knownSet.has(key)),...known.filter(key=>!storedKeys.includes(key))];
  v113ViewSetProjectValue(cfg,"columnOrder",project.id,order);
  const capturedWidths=state.columnWidths&&typeof state.columnWidths==="object"&&!Array.isArray(state.columnWidths)?state.columnWidths:{};
  const widths=Object.create(null),currentWidths=v113ViewProjectValue(cfg,"columnWidths",project.id)||{};
  for(const key of known){const width=Number(storedKeys.includes(key)?(Object.hasOwn(capturedWidths,key)?capturedWidths[key]:NaN):currentWidths[key]);if(Number.isFinite(width)&&width>0)widths[key]=Math.max(50,Math.min(850,Math.round(width)));}
  v113ViewSetProjectValue(cfg,"columnWidths",project.id,widths);
  // Old named layouts predate pins; applying them leaves current pin settings alone.
  if(Array.isArray(state.pinnedColumns)){
    const selected=new Set(state.pinnedColumns),prev=v115PinnedColumns(project);
    v113ViewSetProjectValue(cfg,"pinnedColumns",project.id,v115NormalizePins(project,[...state.pinnedColumns,...prev.filter(key=>!storedKeys.includes(key)&&!selected.has(key))]));
  }
  const savedHidden=Array.isArray(state.hiddenCustomColumns)?state.hiddenCustomColumns:[],currentHidden=v113ViewHiddenColumns(project);
  const availableCustom=known.filter(key=>v114HideableColumn(project,key));
  v113ViewSetProjectValue(cfg,"hiddenCustomColumns",project.id,availableCustom.filter(key=>storedKeys.includes(key)?savedHidden.includes(key):currentHidden.includes(key)));
  if(typeof state.compact==="boolean")v113ViewSetProjectValue(cfg,"boardDetailsByProject",project.id,!state.compact);
  if(!saveHome()){for(const field of fields){if(before[field]===undefined)delete cfg[field];else cfg[field]=before[field];}return {ok:false,adapted:false};}
  activeView=flowViewIds.includes(state.view)?state.view:"table";if(activeView!==state.view)adapted=true;
  document.getElementById("search").value=typeof state.query==="string"?state.query.slice(0,1000):"";
  syncPremiumFilters();
  for(const [field,id] of Object.entries(v113ViewFilters)){
    const control=document.getElementById(id),def=field==="deadline"?"all":"",desired=typeof state.filters?.[field]==="string"?state.filters[field]:def;
    const valid=Array.from(control.querySelectorAll("option")).some(option=>option.value===desired);
    control.value=valid?desired:def;if(!valid&&desired!==def)adapted=true;
  }
  if(activeView==="archive")document.getElementById("deadline-filter").value="all";
  closeBoardFilters();renderTasks();return {ok:true,adapted};
}
function v113OpenView(project,id){
  const entry=v113SavedViews(project).find(v=>v.id===id);if(!entry)return {ok:false,adapted:false};
  return v113ViewApplyState(project,entry.state);
}
function v113ViewDescription(state){
  const labels=[];if(state.query)labels.push("Zoekterm");
  const filterCount=Object.entries(state.filters||{}).filter(([field,v])=>field!=="sort"&&v&&v!=="all").length;
  if(filterCount)labels.push(filterCount+(filterCount===1?" filter":" filters"));
  if(state.filters?.sort)labels.push("Sortering");
  labels.push(state.compact===false?"Uitgebreide kolommen":"Compacte kolommen");
  if(Array.isArray(state.pinnedColumns)&&state.pinnedColumns.length)labels.push("Vaste kolommen");
  return (v113ViewLabels[state.view]||"Tabel")+" · "+labels.join(" · ");
}
function v113OpenSavedViews(project=getProject()){
  const user=currentUser;if(!v113ViewCanManage(project,user))return;
  const dialog=siteDialog("Mijn weergaven",project.name+" · persoonlijk en alleen voor dit bord.","▤");dialog.classList.add("v113-views-dialog");
  const intro=element("div","v113-views-intro");intro.append(element("strong","","Huidige weergave opslaan"),element("small","muted","Bewaart filters, zoekterm, sortering, tabblad en kolomindeling. Taken veranderen niet."));
  const form=element("form","v113-views-form"),input=element("input");input.placeholder="Bijv. Mijn openstaande taken";input.maxLength=80;input.required=true;input.setAttribute("aria-label","Naam nieuwe weergave");
  const submit=element("button","primary","Opslaan");submit.type="submit";form.append(input,submit);
  const notice=element("p","v113-views-notice");notice.setAttribute("role","status");
  const list=element("div","v113-views-list");
  const heading=element("h3","v113-views-heading","Opgeslagen weergaven");
  const draw=()=>{
    list.replaceChildren();if(!v113ViewCanManage(project,user)){dialog.close();return;}
    const views=v113SavedViews(project);heading.textContent="Opgeslagen weergaven ("+views.length+")";
    if(!views.length){list.appendChild(element("p","muted v113-views-empty","Nog geen weergaven. Stel eerst je bord in zoals jij wilt."));return;}
    for(const entry of views){const row=element("div","v113-view-row"),body=element("div","v113-view-row-info");body.append(element("strong","",entry.name),element("small","muted",v113ViewDescription(entry.state)));row.appendChild(body);
      const actions=element("div","v113-view-actions");
      const open=actionButton("Openen",()=>{
        if(!v113ViewCanManage(project,user))return;const result=v113OpenView(project,entry.id);if(!result.ok){notice.textContent="Niet geopend. Controleer de toegang of herlaad dit tabblad.";return;}dialog.close();flowToast("Weergave ‘"+entry.name+"’ geopend"+(result.adapted?" · verouderde opties aangepast.":"."));
      },"small-button v113-view-open");open.setAttribute("aria-label","Weergave openen: "+entry.name);
      const rename=actionButton("✎",async()=>{const name=v113ViewName(await promptSite("Naam van weergave",entry.name));if(!name||!v113ViewCanManage(project,user)||!dialog.open)return;
        if(v113ViewNameTaken(v113SavedViews(project),name,entry.id)){notice.textContent="Deze naam bestaat al. Kies een andere naam.";return;}
        if(!v113RenameView(project,entry.id,name)){notice.textContent="Naam niet opgeslagen.";return;}notice.textContent="Naam aangepast.";draw();
      },"small-button");rename.title="Naam wijzigen";rename.setAttribute("aria-label","Naam wijzigen: "+entry.name);
      const remove=actionButton("×",async()=>{if(!await confirmSite("Weergave verwijderen?","Alleen jouw opgeslagen weergave ‘"+entry.name+"’ wordt verwijderd; taken en kolommen blijven bestaan.","Verwijderen",true)||!v113ViewCanManage(project,user)||!dialog.open)return;
        if(!v113DeleteView(project,entry.id)){notice.textContent="Weergave niet verwijderd.";return;}notice.textContent="Weergave verwijderd.";draw();
      },"small-button v113-view-remove");remove.title="Weergave verwijderen";remove.setAttribute("aria-label","Weergave verwijderen: "+entry.name);
      actions.append(open,rename,remove);row.appendChild(actions);list.appendChild(row);
    }
  };
  form.addEventListener("submit",e=>{e.preventDefault();if(!v113ViewCanManage(project,user))return;const name=v113ViewName(input.value),views=v113SavedViews(project);if(!name){notice.textContent="Voer een naam in.";return;}if(v113ViewNameTaken(views,name)){notice.textContent="Deze naam bestaat al. Er wordt niets overschreven.";return;}if(views.length>=50){notice.textContent="Maximaal 50 weergaven per bord.";return;}if(!v113CreateView(project,name)){notice.textContent="Weergave niet opgeslagen. Herlaad dit tabblad.";return;}input.value="";notice.textContent="Weergave opgeslagen.";draw();});
  const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(intro,form,notice,heading,list,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();draw();
}

// Vecta design rule: interactive choices use our own accessible dialogs.
// Keep the original select solely as form/model state, never as the visible control.
const vectaChoiceProxies=new WeakMap();
function vectaChoiceOptions(select){
  return Array.from(select.options||select.querySelectorAll("option")).map(option=>({value:String(option.value),label:option.textContent||String(option.value),disabled:!!option.disabled}));
}
function vectaChoiceName(select){
  const explicit=select.getAttribute("aria-label");if(explicit)return explicit;
  const label=select.parentNode?.tagName==="LABEL"?Array.from(select.parentNode.childNodes||[]).filter(n=>n.nodeType===3).map(n=>n.textContent).join(" ").trim():"";
  return label||"Optie kiezen";
}
function syncVectaChoice(select,button){
  const options=vectaChoiceOptions(select),name=vectaChoiceName(select),value=options.find(o=>o.value===String(select.value)),label=value?.label||"Kies een optie";
  const text=button.querySelector(".vecta-choice-label");if(text.textContent!==label)text.textContent=label;
  const disabled=!!select.disabled||!options.some(o=>!o.disabled);if(button.disabled!==disabled)button.disabled=disabled;
  if(button.hidden!==!!select.hidden)button.hidden=!!select.hidden;
  const accessible=name+": "+label;if(button.getAttribute("aria-label")!==accessible)button.setAttribute("aria-label",accessible);
  if(select.id&&button.dataset.choiceTarget!==select.id)button.dataset.choiceTarget=select.id;
}
function openVectaChoice(select,button){
  if(select.disabled||select.hidden||select.isConnected===false)return;
  const options=vectaChoiceOptions(select),name=vectaChoiceName(select);
  if(!options.length)return;
  const dialog=siteDialog(name,"Selecteer een optie.","▾");dialog.classList.add("vecta-choice-dialog");
  const list=element("div","vecta-choice-list");let search=null;
  const paint=()=>{
    list.replaceChildren();const q=search?.value.trim().toLowerCase()||"";
    for(const option of options.filter(o=>o.label.toLowerCase().includes(q))){
      const choice=actionButton("",()=>{
        if(select.disabled||select.isConnected===false)return;
        if(!vectaChoiceOptions(select).some(o=>o.value===option.value&&!o.disabled))return;
        const previous=String(select.value);dialog.close();
        if(previous!==option.value){
          select.value=option.value;select.dispatchEvent(new Event("change",{bubbles:true}));syncVectaChoice(select,button);
        }
        if(button.isConnected!==false)button.focus();
      },"vecta-choice-option");
      choice.disabled=option.disabled;choice.append(element("span","",option.label),element("span","status-palette-check",option.value===String(select.value)?"✓":""));
      choice.setAttribute("aria-pressed",String(option.value===String(select.value)));list.append(choice);
    }
    if(!list.children.length)list.append(element("p","muted","Geen opties gevonden."));
  };
  if(options.length>10){search=element("input");search.type="search";search.placeholder="Zoek een optie…";search.setAttribute("aria-label","Opties zoeken");search.addEventListener("input",paint);dialog.append(search);}
  paint();const foot=element("div","delete-confirm-footer");foot.append(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,foot);
  dialog.addEventListener("close",()=>{dialog.remove();if(button.isConnected!==false)button.focus();},{once:true});dialog.showModal();if(search)search.focus();
}
function enhanceVectaChoice(select){
  if(select.multiple||!select.parentNode)return;
  let button=vectaChoiceProxies.get(select);
  if(!button){
    button=actionButton("",()=>openVectaChoice(select,button),"vecta-choice-button");
    button.append(element("span","vecta-choice-label"),element("span","vecta-choice-chevron","⌄"));
    button.setAttribute("aria-haspopup","dialog");
    select.parentNode.insertBefore(button,select.nextSibling||null);
    vectaChoiceProxies.set(select,button);
    select.classList.add("vecta-native-choice");select.setAttribute("aria-hidden","true");select.tabIndex=-1;
    select.addEventListener("change",()=>syncVectaChoice(select,button));
  }else if(button.parentNode!==select.parentNode)select.parentNode.insertBefore(button,select.nextSibling||null);
  syncVectaChoice(select,button);return button;
}
function syncVectaChoices(){
  // MutationObserver is present in supported browsers; the model-only test harness uses explicit calls.
  if(typeof MutationObserver==="undefined")return;
  for(const select of document.querySelectorAll("select"))enhanceVectaChoice(select);
}
function initVectaChoices(){
  if(typeof MutationObserver==="undefined")return;
  syncVectaChoices();
  let queued=false;
  const observer=new MutationObserver(records=>{
    // Reconcile dynamically created or changed select controls; avoid an observer feedback loop.
    if(!records.some(r=>r.type==="attributes"?r.target.tagName==="SELECT":r.target.tagName==="SELECT"||r.target.tagName==="OPTION"||Array.from(r.addedNodes||[]).some(n=>n.tagName==="SELECT"||n.querySelector?.("select"))))return;
    if(queued)return;queued=true;queueMicrotask(()=>{queued=false;syncVectaChoices();});
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["hidden","disabled"]});
}

/* Vecta Flows 1.13 — onafhankelijke, overerfbare subtaakverantwoordelijken. */
function v113HasExplicitOwners(node){return Array.isArray(node?.owners)||typeof node?.owner==="string";}
function v113EffectiveOwners(task,node=task){return notificationOwnerRows(task).find(row=>row.node===node)?.owners||[];}
function v113SubownerAllowed(project,task,node,user=currentUser){
 return user===currentUser&&projects.includes(project)&&canSeeProject(project)&&project.tasks.includes(task)&&!task.archived&&node!==task&&!!nodePath(task,node);
}
function v113SetSubowners(project,task,node,names,user=currentUser){
 if(!v113SubownerAllowed(project,task,node,user))return false;
 const oldOwners=node.owners,oldOwner=node.owner;
 if(names===null){delete node.owners;delete node.owner;}
 else{node.owners=cleanNames(names).filter(name=>demoUsers.includes(name)&&canAccessProjectAs(project,name));node.owner=node.owners[0]||"";}
 if(saveProjects())return true;
 if(oldOwners===undefined)delete node.owners;else node.owners=oldOwners;
 if(oldOwner===undefined)delete node.owner;else node.owner=oldOwner;
 return false;
}
function makeSubitemPeople(project,task,item,locked=false,detail=false){
 const wrap=element("div","v113-subowner-wrap"+(detail?" v113-subowner-detail":""));
 const inherited=!v113HasExplicitOwners(item),names=v113EffectiveOwners(task,item);
 const user=currentUser;
 const save=chosen=>{
  if(!v113SetSubowners(project,task,item,chosen,user))return;
  render();if(document.getElementById("task-dialog").open&&detailTaskId===task.id)renderDetail();
 };
 const button=makePeopleButton(names,()=>openPeoplePicker(project,names,save,"Verantwoordelijken · "+item.name,{
  description:"Deze subtaak kan eigen verantwoordelijken hebben, of de bovenliggende taak volgen. Gebruik Niemand om een eigen lege toewijzing op te slaan.",
  inherit:()=>save(null),clear:true
 }),locked||task.archived,false);
 button.classList.add("v113-subowner-button");button.setAttribute("aria-label","Verantwoordelijken subitem "+item.name+": "+(names.join(", ")||"Niemand")+(inherited?" (overgenomen)":" (eigen toewijzing)"));
 button.title=(inherited?"Overgenomen van bovenliggende taak: ":"Eigen toewijzing: ")+(names.join(", ")||"Niemand");
 if(detail)wrap.appendChild(element("small","muted v113-subowner-detail-label","Verantwoordelijken"));
 wrap.append(button,element("small","v113-subowner-mode"+(inherited?" inherited":""),inherited?"↳ Overgenomen":"Eigen"));
 return wrap;
}
// Each row is a real assigned node, not a second copy of the root task for every matching descendant.
function v113HomeAssignedRows(rows,user=currentUser){
 return rows.flatMap(({project,task})=>notificationOwnerRows(task)
  .filter(row=>row.owners.includes(user))
  .map(({node,owners})=>({project,task:node,rootTask:task,owners,subitem:node===task?null:node})));
}
function v113OpenHomeNode(project,task,rootTask=task){
 if(!canSeeProject(project)||!project.tasks.includes(rootTask))return;
 if(task===rootTask){homeOpenBoard(project,task);return;}
 if(!nodePath(rootTask,task))return;
 homeOpenBoard(project);if(rootTask.archived){activeView="archive";renderTasks();}
 openSubitem(rootTask,task);
 const panel=[...document.querySelectorAll(".subcomment-panel")].find(x=>x.dataset.subitemId===task.id);
 panel?.scrollIntoView?.({behavior:"smooth",block:"center"});
}
function v113TreeStatusSignature(snapshot){return JSON.stringify(snapshot.map(x=>[x.n.id,x.status,x.done,x.auto,x.previous]));}
function v113ToggleHomeStatus(project,task,node){
 const user=currentUser;
 if(!canSeeProject(project)||!project.tasks.includes(task)||task.archived||!nodePath(task,node)||!v113EffectiveOwners(task,node).includes(user))return;
 const before=treeStatusSnapshot(task),group=task.group,archived=task.archived;
 const valid=id=>stepOptions(project).some(([key])=>key===id)&&id!=="done";
 const next=node.status==="done"?(valid(node.previousOpenStatus)?node.previousOpenStatus:"todo"):"done";
 if(!setHierarchyStatus(project,task,node,next))return;
 const expected=treeStatusSnapshot(task),expectedSignature=v113TreeStatusSignature(expected),expectedGroup=task.group,expectedArchive=task.archived;
 renderHome();
 flowToast(next==="done"?(node===task?"Taak afgerond.":"Subtaak afgerond."):(node===task?"Taak heropend.":"Subtaak heropend."),()=>{
  if(currentUser!==user||!canSeeProject(project)||!project.tasks.includes(task)||!v113EffectiveOwners(task,node).includes(user)||task.group!==expectedGroup||task.archived!==expectedArchive)return false;
  const current=treeStatusSnapshot(task);if(current.length!==expected.length||current.some((x,i)=>x.n!==expected[i].n)||v113TreeStatusSignature(current)!==expectedSignature)return false;
  restoreTreeStatus(before);task.group=group;task.archived=archived;
  if(!saveProjects()){restoreTreeStatus(current);task.group=expectedGroup;task.archived=expectedArchive;return false;}
  renderHome();return true;
 });
}
function v113OwnerFilterValue(){return document.getElementById("premium-owner-filter")?.value||"";}
function v113OwnerRowMatch(row,owner=v113OwnerFilterValue()){
 if(!owner)return true;
 const chosen=owner==="$me"?currentUser:owner;
 const status=document.getElementById("premium-status-filter")?.value||"";
 return (chosen==="$none"?!row.owners.length:row.owners.includes(chosen))&&(!status||row.node.status===status);
}
function v113OwnerNodeMatches(task,node){
 if(!v113OwnerFilterValue())return true;
 const row=notificationOwnerRows(task).find(r=>r.node===node);return !!row&&v113OwnerRowMatch(row);
}
function v113OwnerBranchMatches(task,node){
 if(!v113OwnerFilterValue())return true;
 return notificationOwnerRows(task).some(row=>v113OwnerRowMatch(row)&&!!nodePath(node,row.node));
}
function v113OwnerExpandChildren(task,node){
 return !!v113OwnerFilterValue()&&(node.subitems||[]).some(child=>v113OwnerBranchMatches(task,child));
}

// V1.14 — compact searchable library, available from the '+' at the right of a board.
const v114CoreColumnMeta={
 text:{icon:"T",description:"Vrije tekst, klantnaam of referentie",tone:"yellow"},
 number:{icon:"123",description:"Aantal, prijs, budget of score",tone:"yellow"},
 checkbox:{icon:"✓",description:"Afvinken of een keuze vastleggen",tone:"green"},
 link:{icon:"↗",description:"Weblink naar een externe pagina",tone:"blue"},
 choice:{icon:"▾",description:"Een keuze uit je eigen opties",tone:"green"},
 date:{icon:"▦",description:"Een eigen datum of oplevermoment",tone:"purple"}
};
const v114IconTone={status:"green",people:"blue",priority:"orange",timeline:"purple",formula:"teal",files:"red",doc:"red",relation:"blue"};
function v114ColumnMeta(type){
 const basic=v114CoreColumnMeta[type],extension=v114Type(type);
 return {label:v113ColumnTypes[type]?.[0]||type,icon:basic?.icon||extension?.icon||"▥",description:basic?.description||extension?.description||"",tone:basic?.tone||v114IconTone[type]||"green"};
}
function v114ColumnLibrary(project,onSaved=()=>{}){
 if(!project||!canSeeProject(project))return;
 const user=currentUser,dialog=siteDialog("Kolom toevoegen","Kies een kolomtype voor "+project.name+".","▥");
 dialog.classList.add("v114-library-dialog");
 const search=element("input","v114-library-search");search.type="search";search.placeholder="Zoek een kolomtype…";search.setAttribute("aria-label","Zoek een kolomtype");
 const entries=element("div","v114-library-groups");
 const groups=[["Essentieel",["status","choice","text","date","people","number","priority","checkbox"]],["Meer mogelijkheden",["files","doc","formula","relation","timeline","link"]]];
 const paint=()=>{
  entries.replaceChildren();const q=search.value.trim().toLocaleLowerCase("nl-NL");let count=0;
  for(const [name,types] of groups){
   const section=element("section","v114-library-group"),tiles=element("div","v114-library-grid");let n=0;
   for(const type of types){
    if(!Object.hasOwn(v113ColumnTypes,type))continue;const meta=v114ColumnMeta(type);
    if(q&&![meta.label,meta.description,type].some(x=>String(x).toLocaleLowerCase("nl-NL").includes(q)))continue;
    const icon=element("span","v114-library-icon v114-tone-"+meta.tone,meta.icon);icon.setAttribute("aria-hidden","true");
    const text=element("span","v114-library-copy");text.append(element("strong","",meta.label),element("small","muted",meta.description));
    const tile=actionButton("",()=>{if(currentUser!==user||!canSeeProject(project))return;dialog.close();v113ColumnEditor(project,null,onSaved,type);},"v114-library-tile");tile.dataset.columnType=type;tile.setAttribute("aria-label",meta.label+" toevoegen");tile.append(icon,text);tiles.append(tile);n++;count++;
   }
   if(n){section.append(element("h3","",name),tiles);entries.append(section);}
  }
  if(!count)entries.append(element("p","muted","Geen passend kolomtype. Probeer een andere zoekterm."));
 };
 search.addEventListener("input",paint);search.addEventListener("keydown",e=>{if(e.key==="Enter"){const first=entries.querySelector("button");if(first){e.preventDefault();first.click();}}});
 const foot=element("div","delete-confirm-footer");foot.append(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(search,entries,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});paint();dialog.showModal();search.focus();
}
function v114OpenMultiChoice(project,task,node,column){
 if(!canSeeProject(project)||task.archived)return;
 const value=v113GetValue(node,column),selected=new Set(Array.isArray(value)?value:typeof value==="string"?[value]:[]);
 const dialog=siteDialog(column.name,"Kies één of meer waarden voor "+node.name+".","▾");dialog.classList.add("status-palette-dialog","v114-multiple-dialog");
 const list=element("div","status-palette-list");
 function paint(){
  list.replaceChildren();for(const option of v113ColumnOptions(column).filter(o=>!o.archived||selected.has(o.id))){
   const button=actionButton("",()=>{if(selected.has(option.id))selected.delete(option.id);else if(!option.archived)selected.add(option.id);paint();},"status-palette-choice");
   button.setAttribute("aria-pressed",String(selected.has(option.id)));button.append(element("span","",option.label+(option.archived?" (verborgen)":"")),element("span","status-palette-check",selected.has(option.id)?"✓":""));list.append(button);
  }
  if(!list.children.length)list.append(element("p","muted","Geen opties beschikbaar."));
 }
 paint();const foot=element("div","delete-confirm-footer");foot.append(actionButton("Wis selectie",()=>{selected.clear();paint();},"small-button"),actionButton("Annuleren",()=>dialog.close(),"small-button"),actionButton("Opslaan",()=>{if(!v113SetValue(project,task,node,column.id,selected.size?[...selected]:undefined))return;dialog.close();v114RefreshColumnViews(project,task);},"primary"));dialog.append(list,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}

/* 1.14 — read-only calculated fields. A bounded expression parser, never executable code. */
const v114FormulaMaxLength=2000,v114FormulaTokenLimit=250;
function v114FormulaRef(value){return "["+String(value).replace(/\\/g,"\\\\").replace(/\]/g,"\\]")+"]";}
function v114FormulaScan(source){
  if(typeof source!=="string"||!source.trim())throw new Error("Voer een formule in.");
  if(source.length>v114FormulaMaxLength)throw new Error("Deze formule is te lang.");
  const tokens=[];let i=0;
  const add=token=>{tokens.push(token);if(tokens.length>v114FormulaTokenLimit)throw new Error("Te veel onderdelen in de formule.");};
  while(i<source.length){
    const begin=i,c=source[i];if(/\s/.test(c)){i++;continue;}
    if(c==="["){
      i++;let ref="",closed=false;
      while(i<source.length){const next=source[i++];if(next==="]"){closed=true;break;}if(next==="\\"){if(i>=source.length||!["\\","]"].includes(source[i]))throw new Error("Gebruik \\] voor een ] in een kolomnaam.");ref+=source[i++];}else ref+=next;}
      if(!closed)throw new Error("Sluit de kolomnaam af met ].");if(!ref.trim())throw new Error("Een kolomnaam mag niet leeg zijn.");add({type:"ref",value:ref,start:begin,end:i});continue;
    }
    const operator=({"−":"-","×":"*","÷":"/"})[c]||c;if("+-*/()".includes(operator)){i++;add({type:operator,start:begin,end:i});continue;}
    const match=source.slice(i).match(/^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?/);
    if(match){i+=match[0].length;const value=Number(match[0].replace(",","."));if(!Number.isFinite(value))throw new Error("Getal buiten het bereik.");add({type:"number",value,start:begin,end:i});continue;}
    throw new Error("Onbekend teken. Gebruik getallen, kolommen, + − × ÷ en haakjes.");
  }
  return tokens;
}
function v114FormulaCompile(source){
  const tokens=v114FormulaScan(source);let at=0;
  const peek=()=>tokens[at]?.type;
  function atom(depth){
    if(depth>32)throw new Error("Te veel geneste haakjes.");
    let negative=false;while(peek()==="+"||peek()==="-"){if(peek()==="-")negative=!negative;at++;}
    const token=tokens[at++];let node;
    if(token?.type==="number"||token?.type==="ref")node={type:token.type,value:token.value};
    else if(token?.type==="("){node=expression(depth+1);if(peek()!==")")throw new Error("Er ontbreekt een sluithaakje ).");at++;}
    else throw new Error("Verwacht een getal, kolom of openingshaakje.");
    return negative?{type:"neg",node}:node;
  }
  function product(depth){let left=atom(depth);while(peek()==="*"||peek()==="/"){const type=tokens[at++].type;left={type,left,right:atom(depth)};}return left;}
  function expression(depth){let left=product(depth);while(peek()==="+"||peek()==="-"){const type=tokens[at++].type;left={type,left,right:product(depth)};}return left;}
  const ast=expression(0);if(at!==tokens.length)throw new Error("Er ontbreekt een rekenteken of haakje.");return {ast,tokens};
}
function v114FormulaRewrite(source,mapper){
  const {tokens}=v114FormulaCompile(source);let result="",at=0;
  for(const token of tokens){if(token.type!=="ref")continue;result+=source.slice(at,token.start)+v114FormulaRef(mapper(token.value));at=token.end;}
  return result+source.slice(at);
}
function v114FormulaEval(ast,resolve){
  let value;
  if(ast.type==="number")value=ast.value;
  else if(ast.type==="ref")value=resolve(ast.value);
  else if(ast.type==="neg")value=-v114FormulaEval(ast.node,resolve);
  else{
    const a=v114FormulaEval(ast.left,resolve),b=v114FormulaEval(ast.right,resolve);
    switch(ast.type){case "+":value=a+b;break;case "-":value=a-b;break;case "*":value=a*b;break;case "/":if(b===0)throw new Error("Delen door nul.");value=a/b;break;default:throw new Error("Ongeldige formule.");}
  }
  if(typeof value!=="number"||!Number.isFinite(value))throw new Error("Uitkomst buiten het getalbereik.");return value;
}
function v114FormulaResult(project,node,column){
  try{
    if(!project||!canSeeProject(project))throw new Error("Kolom niet beschikbaar.");
    const compiled=v114FormulaCompile(column?.formula);const numeric=new Map(v113ColumnDefinitions(project).filter(c=>c.type==="number").map(c=>[c.id,c]));
    const value=v114FormulaEval(compiled.ast,id=>{
      const field=numeric.get(id);if(!field)throw new Error("Verwezen getalkolom ontbreekt.");
      const number=v113GetValue(node,field);if(number===undefined||number===null||number==="")throw new Error("Vul ‘"+field.name+"’ in.");
      if(typeof number!=="number"||!Number.isFinite(number))throw new Error("Geen geldig getal in ‘"+field.name+"’.");return number;
    });
    return {ok:true,value};
  }catch(e){return {ok:false,error:String(e?.message||"Ongeldige formule.")};}
}
function v114FormulaFormat(value){
  const magnitude=Math.abs(value),scientific=magnitude>=1e12||(magnitude>0&&magnitude<1e-6);
  return new Intl.NumberFormat("nl-NL",{maximumSignificantDigits:12,notation:scientific?"scientific":"standard"}).format(Object.is(value,-0)?0:value);
}
function v114FormulaCanonical(project,display){
  const fields=v113ColumnDefinitions(project).filter(c=>c.type==="number");
  return v114FormulaRewrite(display,ref=>{
    if(ref.startsWith("⟪Ontbreekt:"))throw new Error("Verwezen getalkolom ontbreekt. Vervang de kolomnaam via de knoppen.");
    const found=fields.find(c=>c.name===ref)||fields.find(c=>c.name.toLocaleLowerCase("nl-NL")===ref.trim().toLocaleLowerCase("nl-NL"));
    if(!found)throw new Error("Getalkolom ‘"+ref+"’ niet gevonden. Voeg een kolom toe via de knoppen.");return found.id;
  });
}
function v114FormulaDisplay(project,source){
  if(!source)return "";
  try{return v114FormulaRewrite(source,id=>{
    const field=v113ColumnDefinitions(project).find(c=>c.type==="number"&&c.id===id);
    // Missing references must stay visibly invalid, never silently bind by name.
    return field?field.name:"⟪Ontbreekt: "+id+"⟫";
  });}catch{return String(source);}
}
function v114FormulaEditor(project,existing){
  const panel=element("div","v114-formula-editor"),field=element("label","v113-custom-label","Formule");
  const input=element("textarea","v114-formula-expression");input.setAttribute("aria-label","Formule");input.maxLength=v114FormulaMaxLength;input.rows=4;input.placeholder="Bijv. [Aantal] * [Bedrag]";input.value=v114FormulaDisplay(project,existing?.formula||"");field.appendChild(input);panel.appendChild(field);
  panel.appendChild(element("p","muted v114-formula-hint","Reken met getalkolommen, +, -, *, / en ( ). Decimalen mogen een punt of komma hebben. De uitkomst wordt per taak / subtaak berekend."));
  const labels=element("div","v114-formula-inserts");labels.appendChild(element("strong","","Getalkolom invoegen"));
  const chips=element("div","v114-formula-chips"),notice=element("p","v114-formula-notice");notice.setAttribute("role","status");
  const validate=(show=true)=>{
    try{const formula=v114FormulaCanonical(project,input.value);if(show){notice.textContent="✓ Geldige formule";notice.classList.remove("is-error");}return {formula};}
    catch(e){if(show){notice.textContent=String(e?.message||"Ongeldige formule.");notice.classList.add("is-error");}return null;}
  };
  const insert=text=>{const start=Number.isInteger(input.selectionStart)?input.selectionStart:input.value.length,end=Number.isInteger(input.selectionEnd)?input.selectionEnd:start;
    const value=input.value.slice(0,start)+text+input.value.slice(end);if(value.length>v114FormulaMaxLength)return;input.value=value;input.focus();input.setSelectionRange?.(start+text.length,start+text.length);validate();};
  for(const column of v113ColumnDefinitions(project).filter(c=>c.type==="number")){
    const chip=actionButton("+ "+column.name,()=>insert(v114FormulaRef(column.name)),"small-button v114-formula-chip");chip.title="Invoegen: "+column.name;chip.setAttribute("aria-label",chip.title);chips.appendChild(chip);
  }
  if(!chips.children.length)chips.appendChild(element("p","muted","Nog geen getalkolommen. Je kunt wel met vaste getallen rekenen."));
  labels.appendChild(chips);panel.append(labels,notice);input.addEventListener("input",()=>validate());if(input.value.trim())validate();
  return {element:panel,read:()=>validate()};
}
function v114FormulaClone(column,idMap){
  try{return {formula:v114FormulaRewrite(String(column.formula||""),id=>{
    const mapped=typeof idMap?.get==="function"?idMap.get(id):idMap&&Object.hasOwn(idMap,id)?idMap[id]:undefined;
    return typeof mapped==="string"&&mapped?mapped:"missing-reference";
  })};}catch{return {formula:""};}
}
v114RegisterType("formula",{
  label:"Formule",width:155,description:"Bereken automatisch met getalkolommen",icon:"ƒx",
  control(project,task,node,column,locked,fromDetail,wrap){
    const result=v114FormulaResult(project,node,column),title=result.ok?v114FormulaFormat(result.value):result.error;
    const cell=element("span","v114-formula-value"+(result.ok?"":" v114-formula-error"),result.ok?title:"⚠ "+title);
    cell.title=title;cell.setAttribute("aria-label",column.name+" · "+node.name+": "+title);wrap.appendChild(cell);return wrap;
  },
  valueLabel(project,node,column){const result=v114FormulaResult(project,node,column);return result.ok?v114FormulaFormat(result.value):"Fout: "+result.error;},
  valid(){return false;},
  editor:v114FormulaEditor,
  template(column){return {formula:typeof column.formula==="string"?column.formula.slice(0,v114FormulaMaxLength):""};},
  clone:v114FormulaClone
});
/* Vecta Flows 1.14 — independent custom-field status, people, priority and timeline. */
const v114StatusColors={grey:"Grijs",blue:"Blauw",green:"Groen",amber:"Amber",red:"Rood",purple:"Paars",teal:"Turkoois"};
function v114ExtraColor(value){return Object.hasOwn(v114StatusColors,value)?value:"grey";}
function v114ExtraStatusOptions(column){
 return v113ColumnOptions(column).map(option=>({...option,color:v114ExtraColor(option.color)}));
}
function v114ExtraDefaultStatus(){
 return [["Te doen","grey"],["In behandeling","blue"],["Gereed","green"]].map(([label,color])=>({id:"choice-"+newId(),label,color}));
}
function v114ExtraStatusOption(column,value){return v114ExtraStatusOptions(column).find(o=>o.id===value);}
function v114ExtraValidStatus(column,value){return typeof value==="string"&&!!v114ExtraStatusOption(column,value);}
function v114ExtraCanEdit(project,task,node,column,user=currentUser){
 return user===currentUser&&projects.includes(project)&&canSeeProject(project)&&project.tasks.includes(task)&&!task.archived&&!!nodePath(task,node)&&v113ColumnDefinitions(project).some(c=>c.id===column.id&&c.type===column.type);
}
function v114ExtraWrite(project,task,node,column,value,user=currentUser){
 if(!v114ExtraCanEdit(project,task,node,column,user))return false;
 const before=v113GetValue(node,column);
 if(JSON.stringify(before)===JSON.stringify(value))return true;
 return v113SetValue(project,task,node,column.id,value);
}
function v114ExtraRefresh(project,task){
 if(getProject()===project)renderTasks();
 if(document.getElementById("task-dialog").open&&detailTaskId===task.id&&findTask(task.id))renderDetail();
}
function v114ExtraHelp(text){
 return {element:element("p","muted v114-extra-help",text),read:()=>({})};
}
function v114ExtraColorPicker(selected,onPick){
 const dialog=siteDialog("Kleur kiezen","Gebruik een herkenbare kleur voor deze statusoptie.","◉");dialog.classList.add("v114-color-dialog");
 const list=element("div","v114-color-grid");
 for(const [color,label] of Object.entries(v114StatusColors)){
  const b=actionButton("",()=>{onPick(color);dialog.close();},"v114-color-choice");
  b.append(element("span","v114-color-dot v114-color-"+color),element("span","",label),element("small","",color===selected?"✓":""));
  b.setAttribute("aria-label",label);b.setAttribute("aria-pressed",String(color===selected));list.appendChild(b);
 }
 const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));
 dialog.append(list,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function v114ExtraStatusEditor(project,existing){
 const panel=element("div","v114-status-editor");
 panel.append(element("strong","","Statusopties"),element("small","muted","Deze statussen zijn onafhankelijk van de taakstatus. Verborgen opties blijven behouden bij bestaande waarden."));
 let options=existing?v114ExtraStatusOptions(existing):v114ExtraDefaultStatus();
 // Repair only a genuinely empty schema when the editor opens; don't alter the source on cancel.
 if(!options.length)options=v114ExtraDefaultStatus();
 const initialIds=new Set(options.map(o=>o.id));
 const list=element("div","v114-status-editor-list");panel.appendChild(list);
 const paint=()=>{
  list.replaceChildren();
  for(const entry of options){
   const row=element("div","v114-status-option-editor-row");row.classList.toggle("inactive",entry.archived===true);
   const name=element("input");name.value=entry.label;name.placeholder="Statusnaam";name.maxLength=60;name.disabled=!!entry.archived;name.setAttribute("aria-label","Statusnaam");
   name.addEventListener("input",()=>entry.label=name.value);
   const color=actionButton("",()=>v114ExtraColorPicker(entry.color,picked=>{entry.color=picked;paint();}),"v114-status-color-trigger");
   color.setAttribute("aria-label","Statuskleur: "+v114StatusColors[entry.color]);color.title="Kies statuskleur";color.disabled=!!entry.archived;
   color.append(element("span","v114-color-dot v114-color-"+entry.color),element("span","","⌄"));
   const action=actionButton(initialIds.has(entry.id)?(entry.archived?"Herstellen":"Verbergen"):"Verwijderen",()=>{
    if(initialIds.has(entry.id))entry.archived=!entry.archived;else options=options.filter(o=>o!==entry);
    paint();
   },"small-button");
   row.append(name,color,action);list.appendChild(row);
  }
  if(!options.length)list.appendChild(element("small","muted","Voeg een statusoptie toe."));
 };
 const add=actionButton("+ Status toevoegen",()=>{if(options.length>=30){showSiteNotice("Maximaal 30 statusopties per kolom.");return;}options.push({id:"choice-"+newId(),label:"",color:"grey"});paint();list.querySelectorAll("input")[options.length-1]?.focus();},"small-button");
 panel.appendChild(add);paint();
 return {element:panel,read(){
  const clean=options.map(o=>({...o,label:o.label.trim().slice(0,60),color:v114ExtraColor(o.color)}));
  const active=clean.filter(o=>!o.archived),keys=active.map(o=>o.label.toLocaleLowerCase("nl-NL"));
  if(!active.length||clean.some(o=>!o.label)||new Set(keys).size!==keys.length){showSiteNotice("Geef elke status een naam en zorg voor minimaal één unieke actieve status.");return null;}
  return {options:clean};
 }};
}
function v114ExtraStatusTemplate(column){
 return {statusOptions:v114ExtraStatusOptions(column).filter(o=>!o.archived).map(o=>({label:o.label,color:o.color}))};
}
function v114ExtraStatusClone(template){
 const source=Array.isArray(template.statusOptions)?template.statusOptions:(Array.isArray(template.options)?template.options.map(label=>({label,color:"grey"})):[]);
 const clean=source.filter(o=>o&&typeof o.label==="string"&&o.label.trim()).slice(0,30);
 return {options:clean.length?clean.map(o=>({id:"choice-"+newId(),label:o.label.trim().slice(0,60),color:v114ExtraColor(o.color)})):v114ExtraDefaultStatus()};
}
function v114ExtraPalette(project,task,node,column,locked,wrap,kind){
 const user=currentUser;
 const getOptions=live=>kind==="status"?v114ExtraStatusOptions(live).filter(o=>!o.archived):priorityOptions.map(([id,label])=>({id,label,color:{low:"grey",normal:"blue",high:"amber",urgent:"red"}[id]}));
 const selected=v113GetValue(node,column);
 const label=kind==="status"?v114ExtraStatusOption(column,selected)?.label:priorityOptions.find(([id])=>id===selected)?.[1];
 const color=kind==="status"?v114ExtraStatusOption(column,selected)?.color:({low:"grey",normal:"blue",high:"amber",urgent:"red"}[selected]);
 const b=actionButton(label||"—",()=>{
  if(locked||!v114ExtraCanEdit(project,task,node,column,user))return;
  const live=v113Column(project,column.id);if(!live||live.archived)return;
  const dialog=siteDialog(live.name,kind==="status"?"Kies een eigen status voor "+node.name+". De gewone taakstatus verandert niet.":"Kies een eigen prioriteit voor "+node.name+". De gewone taakprioriteit verandert niet.","◫");dialog.classList.add("status-palette-dialog","v114-extra-palette");
  const list=element("div","status-palette-list");
  for(const option of [{id:undefined,label:"Geen waarde",color:"grey"},...getOptions(live)]){
   const isSelected=v113GetValue(node,live)===option.id;
   const choice=actionButton("",()=>{
    if(!v114ExtraWrite(project,task,node,live,option.id,user))return;
    dialog.close();v114ExtraRefresh(project,task);
   },"status-palette-choice");
   choice.append(element("span","v114-value-chip v114-color-"+v114ExtraColor(option.color),option.label),element("span","status-palette-check",isSelected?"✓":""));
   choice.setAttribute("aria-pressed",String(isSelected));choice.setAttribute("aria-label",option.label);list.appendChild(choice);
  }
  const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
 },"v113-column-input v114-value-chip v114-extra-palette-button v114-color-"+v114ExtraColor(color));
 b.disabled=locked||task.archived;b.setAttribute("aria-haspopup","dialog");b.setAttribute("aria-label",column.name+" · "+node.name+": "+(label||"Geen waarde"));
 wrap.appendChild(b);return wrap;
}
function v114ExtraValidPeople(column,value,project){
 return Array.isArray(value)&&value.length<=demoUsers.length&&new Set(value).size===value.length&&value.every(user=>typeof user==="string"&&demoUsers.includes(user)&&(!project||canAccessProjectAs(project,user)));
}
function v114ExtraPeopleNames(project,node,column){
 const value=v113GetValue(node,column);
 return cleanNames(value).filter(user=>demoUsers.includes(user)&&(!project||canAccessProjectAs(project,user)));
}
function v114ExtraPeopleControl(project,task,node,column,locked,fromDetail,wrap){
 const user=currentUser,names=v114ExtraPeopleNames(project,node,column);
 const b=makePeopleButton(names,()=>{
  if(!v114ExtraCanEdit(project,task,node,column,user)||locked)return;
  openPeoplePicker(project,names,chosen=>{
   const live=v113Column(project,column.id);if(!live)return;
   const selected=cleanNames(chosen).filter(name=>demoUsers.includes(name)&&canAccessProjectAs(project,name));
   if(!v114ExtraWrite(project,task,node,live,selected.length?selected:undefined,user))return;
   v114ExtraRefresh(project,task);
  },column.name+" · "+node.name,{description:"Selecteer de personen voor dit extra veld. Dit wijzigt geen taakverantwoordelijken en stuurt geen toewijzingsmelding.",clear:true});
 },locked||task.archived,false);
 b.title=names.length?names.join(", "):"Personen kiezen";b.setAttribute("aria-label",column.name+" · "+node.name+": "+(names.join(", ")||"Geen personen"));
 if(!names.length){const label=b.querySelector(".team-people-label");if(label)label.textContent="Geen personen";}
 b.classList.add("v114-custom-people-button");wrap.appendChild(b);return wrap;
}
function v114ExtraValidRange(column,value){
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===2&&typeof value.start==="string"&&typeof value.end==="string"&&planDay(value.start)!==null&&planDay(value.end)!==null&&planDay(value.start)<=planDay(value.end);
}
function v114ExtraRangeLabel(value,iso=false){
 if(!v114ExtraValidRange(null,value))return "";
 if(iso)return value.start+" – "+value.end;
 const start=planDay(value.start),end=planDay(value.end),year=value.start.slice(0,4)!==value.end.slice(0,4);
 return planDateLabel(start,year)+" – "+planDateLabel(end,true);
}
function v114ExtraRangeControl(project,task,node,column,locked,fromDetail,wrap){
 const user=currentUser,value=v113GetValue(node,column);
 const b=actionButton(v114ExtraRangeLabel(value)||"— Datums kiezen",()=>{
  if(locked||!v114ExtraCanEdit(project,task,node,column,user))return;
  const live=v113Column(project,column.id);if(!live)return;
  const dialog=siteDialog(live.name,"Kies een start- en einddatum voor "+node.name+". De gewone planning en deadline veranderen niet.","◷");dialog.classList.add("v114-range-dialog");
  const form=element("form","v114-range-form");
  const current=v113GetValue(node,live),start=element("input"),end=element("input");
  start.type="date";end.type="date";start.value=v114ExtraValidRange(live,current)?current.start:"";end.value=v114ExtraValidRange(live,current)?current.end:"";
  start.setAttribute("aria-label","Startdatum eigen tijdlijn");end.setAttribute("aria-label","Einddatum eigen tijdlijn");
  const fields=element("div","v114-range-fields"),startLabel=element("label","","Startdatum"),endLabel=element("label","","Einddatum");startLabel.appendChild(start);endLabel.appendChild(end);fields.append(startLabel,endLabel);form.appendChild(fields);
  const notice=element("p","muted v114-range-notice");notice.setAttribute("role","status");form.appendChild(notice);
  const save=value=>{
   if(!v114ExtraWrite(project,task,node,live,value,user)){notice.textContent="Niet opgeslagen. Controleer toegang of herlaad dit tabblad.";return;}
   dialog.close();v114ExtraRefresh(project,task);
  };
  const footer=element("div","delete-confirm-footer"),submit=element("button","primary","Opslaan");submit.type="submit";
  footer.append(actionButton("Wissen",()=>save(undefined),"small-button"),actionButton("Annuleren",()=>dialog.close(),"small-button"),submit);form.appendChild(footer);dialog.appendChild(form);
  form.addEventListener("submit",e=>{e.preventDefault();const range={start:start.value,end:end.value};if(!start.value||!end.value){notice.textContent="Vul beide datums in of kies Wissen.";return;}if(!v114ExtraValidRange(live,range)){notice.textContent="De einddatum moet op of na de startdatum vallen.";return;}save(range);});
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
 },"v113-column-input v114-range-button");
 b.disabled=locked||task.archived;b.setAttribute("aria-haspopup","dialog");b.setAttribute("aria-label",column.name+" · "+node.name+": "+(v114ExtraRangeLabel(value,true)||"Geen periode"));
 wrap.appendChild(b);return wrap;
}
v114RegisterType("status",{
 label:"Status",width:155,description:"Eigen gekleurde statussen, los van de taakstatus.",icon:"◫",
 control(project,task,node,column,locked,fromDetail,wrap){return v114ExtraPalette(project,task,node,column,locked,wrap,"status");},
 valueLabel(project,node,column){return v114ExtraStatusOption(column,v113GetValue(node,column))?.label||"";},
 valid(column,value){return value===undefined||v114ExtraValidStatus(column,value);},editor:v114ExtraStatusEditor,template:v114ExtraStatusTemplate,clone:v114ExtraStatusClone
});
v114RegisterType("people",{
 label:"Personen",width:180,description:"Meerdere personen kiezen zonder taakverantwoordelijkheid te veranderen.",icon:"◉",
 control:v114ExtraPeopleControl,
 valueLabel(project,node,column){return v114ExtraPeopleNames(project,node,column).join(", ");},
 valid(column,value,project){return value===undefined||v114ExtraValidPeople(column,value,project);},editor(){return v114ExtraHelp("Meerdere personen uit de werkruimte. Een waarde in dit veld verandert geen verantwoordelijken, Mijn werk of taakmeldingen.");},
 template(){return {};},clone(){return {};}
});
v114RegisterType("priority",{
 label:"Prioriteit",width:135,description:"Losse prioriteit naast de ingebouwde taakprioriteit.",icon:"◈",
 control(project,task,node,column,locked,fromDetail,wrap){return v114ExtraPalette(project,task,node,column,locked,wrap,"priority");},
 valueLabel(project,node,column){return priorityOptions.find(([id])=>id===v113GetValue(node,column))?.[1]||"";},
 valid(column,value){return value===undefined||["low","normal","high","urgent"].includes(value);},
 editor(){return v114ExtraHelp("Laag, Normaal, Hoog of Urgent. Deze eigen kolom beïnvloedt de gewone taakprioriteit niet.");},
 template(){return {};},clone(){return {};}
});
v114RegisterType("timeline",{
 label:"Tijdlijn",width:225,description:"Eigen start- en einddatum, los van de taakplanning.",icon:"◷",
 control:v114ExtraRangeControl,
 valueLabel(project,node,column){return v114ExtraRangeLabel(v113GetValue(node,column),true);},
 valid(column,value){return value===undefined||v114ExtraValidRange(column,value);},editor(){return v114ExtraHelp("Een eigen periode met startdatum en einddatum. De reguliere deadline, planning en automatische herinneringen blijven ongewijzigd.");},
 template(){return {};},clone(){return {};}
});

/* V1.14 — local rich columns: files, document, relations. */
function v114RichTask(project,node,task){return task&&project?.tasks?.includes(task)&&nodePath(task,node)?task:project?.tasks?.find(t=>nodePath(t,node))||null;}
function v114RichAllowed(project,task,node,column,write=false){return !!project&&projects.includes(project)&&canSeeProject(project)&&project.tasks.includes(task)&&!!nodePath(task,node)&&!!v113Column(project,column.id)&&(!write||(!task.archived&&v113ColumnDefinitions(project).some(c=>c.id===column.id&&c.type===column.type)));}
function v114RichRefresh(task,_fromDetail){const found=findTask(task.id);if(found&&found.task===task)v114RefreshColumnViews(found.project,task);}
function v114RichButton(wrap,label,handler,buttonClass="v114-rich-button"){const button=actionButton(label,handler,buttonClass);button.setAttribute("aria-haspopup","dialog");wrap.appendChild(button);return button;}
function v114RichDialog(title,desc,icon){const dialog=siteDialog(title,desc,icon);dialog.classList.add("v114-rich-dialog");dialog.addEventListener("close",()=>dialog.remove(),{once:true});return dialog;}
function v114RichEditorText(info){return {element:element("p","v114-rich-note",info),read:()=>({})};}
/* Files are kept once, in the existing task attachments array. Metadata groups by field and nested node. */
function v114FileColumnItems(project,node,column,task=null){const parent=v114RichTask(project,node,task);if(!parent||!canSeeProject(project))return [];return parent.attachments.filter(f=>f.columnId===column.id&&f.nodeId===node.id);}
function v114FileLocationAllowed(project,task,location){
 if(!location)return true;const column=v113ColumnDefinitions(project).find(c=>c.id===location.columnId&&c.type==="files");const node=location.nodeId===task.id?task:flattenSubitems(task).find(n=>n.id===location.nodeId);return !!column&&!!node&&v114RichAllowed(project,task,node,column,true);
}
function v114AttachmentLocation(project,task,file){if(!canSeeProject(project)||!file.columnId||!file.nodeId)return "";const col=v113Column(project,file.columnId);const node=file.nodeId===task.id?task:flattenSubitems(task).find(n=>n.id===file.nodeId);return (col?.name||"Oorspronkelijke kolom")+(col?.archived?" (verwijderd)":"")+(node&&node!==task?" · "+node.name:!node?" · Oorspronkelijke subtaak niet meer beschikbaar":"");}
function v114OpenFileColumn(project,task,node,column,locked,fromDetail,onChange){
 if(!v114RichAllowed(project,task,node,column))return;
 const dialog=v114RichDialog(column.name,node.name+" · bestanden lokaal in Vecta Flows. Max. 512 KB per bestand en ca. 1,5 MB totaal.","▧");dialog.classList.add("v114-file-dialog");const list=element("div","v114-rich-list");dialog.appendChild(list);let uploading=false;
 const changed=()=>{onChange();v114RichRefresh(task,fromDetail);};
 const paint=()=>{list.replaceChildren();if(!v114RichAllowed(project,task,node,column)){list.appendChild(element("p","muted","Deze taak is niet meer toegankelijk."));return;}const files=v114FileColumnItems(project,node,column,task);if(!files.length)list.appendChild(element("p","muted","Nog geen bestanden in deze kolom."));for(const file of files){
  const row=element("article","v114-file-row");const copy=element("div","v114-rich-copy");copy.append(element("strong","",file.name),element("small","",Math.ceil(file.size/1024)+" KB · "+file.author));row.appendChild(copy);const actions=element("div","v114-rich-actions");const liveFile=()=>v114RichAllowed(project,task,node,column)&&v114FileColumnItems(project,node,column,task).find(f=>f.id===file.id);
  if(["image/png","image/jpeg","image/gif","image/webp","application/pdf"].includes(file.type))actions.appendChild(actionButton("Bekijken",()=>{const f=liveFile();if(f)viewAttachment(f);},"small-button"));actions.appendChild(actionButton("Downloaden",()=>{const f=liveFile();if(f)downloadAttachment(f);},"small-button"));
  if(!locked&&!task.archived&&v114RichAllowed(project,task,node,column,true))actions.appendChild(actionButton("Verwijderen",async()=>{if(!await confirmDelete("Bestand verwijderen?","‘"+file.name+"’ wordt definitief verwijderd."))return;if(!v114RichAllowed(project,task,node,column,true)||!liveFile())return;const before=task.attachments;task.attachments=before.filter(f=>f.id!==file.id);if(!saveProjects()){task.attachments=before;return;}paint();changed();},"small-button danger-button"));row.appendChild(actions);list.appendChild(row);
 }};
 const upload=async files=>{if(uploading||locked||!v114RichAllowed(project,task,node,column,true))return;uploading=true;let done=0;try{for(const file of Array.from(files||[])){if(await attachFile(task,file,{columnId:column.id,nodeId:node.id}))done++;}}finally{uploading=false;paint();if(done){changed();flowToast(done+" bestand"+(done===1?"":"en")+" toegevoegd.");}}};
 if(!locked&&!task.archived){const zone=element("div","v114-rich-drop");const input=element("input");input.type="file";input.multiple=true;input.hidden=true;input.setAttribute("aria-label","Bestanden voor kolom "+column.name);input.addEventListener("change",async()=>{await upload(input.files);input.value="";});zone.append(element("strong","","Sleep bestanden hierheen"),element("small","muted","of selecteer bestanden op je computer"),actionButton("Bestanden kiezen",()=>input.click(),"small-button"),input);zone.addEventListener("dragover",e=>{if(!isFileDrag(e))return;e.preventDefault();e.stopPropagation();zone.classList.add("v114-drop-active");});zone.addEventListener("dragleave",()=>zone.classList.remove("v114-drop-active"));zone.addEventListener("drop",async e=>{if(!isFileDrag(e))return;e.preventDefault();e.stopPropagation();zone.classList.remove("v114-drop-active");await upload(e.dataTransfer?.files);});dialog.appendChild(zone);}
 const foot=element("div","delete-confirm-footer");foot.appendChild(actionButton("Sluiten",()=>dialog.close(),"primary"));dialog.appendChild(foot);paint();dialog.showModal();
}
function v114FileControl(project,task,node,column,locked,fromDetail,wrap){
 const paint=()=>{const files=v114FileColumnItems(project,node,column,task);button.textContent=files.length?"▧ "+files.length+" bestand"+(files.length===1?"":"en"):"+ Bestand";button.setAttribute("aria-label",column.name+" · "+node.name+" · "+(files.length?files.length+" bestanden":"Bestand toevoegen"));button.title=files.map(f=>f.name).join(" · ");};
 const button=v114RichButton(wrap,"",()=>v114OpenFileColumn(project,task,node,column,locked,fromDetail,paint));paint();if(!locked&&!task.archived){wrap.addEventListener("dragover",e=>{if(!isFileDrag(e))return;e.preventDefault();e.stopPropagation();wrap.classList.add("v114-drop-active");});wrap.addEventListener("dragleave",()=>wrap.classList.remove("v114-drop-active"));wrap.addEventListener("drop",async e=>{if(!isFileDrag(e))return;e.preventDefault();e.stopPropagation();wrap.classList.remove("v114-drop-active");if(!v114RichAllowed(project,task,node,column,true))return;let done=0;for(const f of Array.from(e.dataTransfer?.files||[]))if(await attachFile(task,f,{columnId:column.id,nodeId:node.id}))done++;if(done){paint();v114RichRefresh(task,fromDetail);flowToast(done+" bestand"+(done===1?"":"en")+" toegevoegd.");}});}return wrap;
}
v114RegisterType("files",{label:"Bestanden",width:175,description:"Voeg bestanden toe per taak of subtaak.",icon:"▧",control:v114FileControl,valueLabel:(p,n,c,t)=>v114FileColumnItems(p,n,c,t).map(f=>f.name).join(" · "),auditValue:(p,n,c,t)=>v114FileColumnItems(p,n,c,t).length?String(v114FileColumnItems(p,n,c,t).length)+" bestand(en)":"",valid:(_c,v)=>v===undefined,editor:()=>v114RichEditorText("Meerdere lokale bestanden per veld. De bestaande bijlagenlimieten blijven van toepassing."),template:()=>({}),clone:()=>({})});
/* Document column: plain text, meaningful title, explicit save. No simulated online document sync. */
function v114DocValid(_column,value){return value===undefined||!!value&&typeof value==="object"&&!Array.isArray(value)&&typeof value.title==="string"&&value.title.trim().length>0&&value.title.length<=180&&typeof value.body==="string"&&value.body.length<=20000&&typeof value.updatedAt==="string"&&value.updatedAt.length<=60&&typeof value.author==="string"&&value.author.length<=100;}
function v114OpenDoc(project,task,node,column,locked,fromDetail,onChange){
 if(!v114RichAllowed(project,task,node,column))return;const value=v113GetValue(node,column);const existing=v114DocValid(column,value)&&value?value:null;const canEdit=!locked&&v114RichAllowed(project,task,node,column,true);
 const dialog=v114RichDialog(column.name,node.name+" · lokaal Vecta-document; wijzigingen worden hier opgeslagen, niet in Google Docs.","▤");dialog.classList.add("v114-doc-dialog");const form=element("form","site-prompt-form");const title=element("input");title.maxLength=180;title.required=true;title.placeholder="Documenttitel";title.value=existing?.title||"";title.disabled=!canEdit;title.setAttribute("aria-label","Documenttitel");const body=element("textarea");body.maxLength=20000;body.rows=12;body.placeholder="Schrijf hier je document…";body.value=existing?.body||"";body.disabled=!canEdit;body.setAttribute("aria-label","Documenttekst");const field=(label,control)=>{const box=element("label","v114-rich-field",label);box.appendChild(control);form.appendChild(box);};field("Titel",title);field("Document",body);if(existing)form.appendChild(element("small","muted","Laatst gewijzigd door "+existing.author+" · "+dateTime(existing.updatedAt)));
 const changed=()=>{onChange();v114RichRefresh(task,fromDetail);};const footer=element("div","delete-confirm-footer");if(existing&&canEdit)footer.appendChild(actionButton("Document wissen",async()=>{if(!await confirmDelete("Document wissen?","Titel en tekst van dit document worden verwijderd."))return;if(!v114RichAllowed(project,task,node,column,true))return;if(v113SetValue(project,task,node,column.id,undefined)){dialog.close();changed();}},"small-button danger-button"));footer.appendChild(actionButton(canEdit?"Annuleren":"Sluiten",()=>dialog.close()));if(canEdit){const save=element("button","primary","Document opslaan");save.type="submit";footer.appendChild(save);}form.appendChild(footer);dialog.appendChild(form);
 form.addEventListener("submit",e=>{e.preventDefault();if(!canEdit||!title.value.trim()||!v114RichAllowed(project,task,node,column,true))return;const next={title:title.value.trim(),body:String(body.value||""),updatedAt:new Date().toISOString(),author:currentUser};if(v113SetValue(project,task,node,column.id,next)){dialog.close();changed();flowToast("Document opgeslagen.");}});dialog.showModal();title.focus();
}
function v114DocControl(project,task,node,column,locked,fromDetail,wrap){const button=v114RichButton(wrap,"",()=>v114OpenDoc(project,task,node,column,locked,fromDetail,paint));const paint=()=>{const v=v113GetValue(node,column);button.textContent=v114DocValid(column,v)&&v?"▤ "+v.title:"+ Document";button.title=button.textContent;};paint();return wrap;}
v114RegisterType("doc",{label:"Document",width:220,description:"Een lokaal Vecta-document met titel en tekst.",icon:"▤",control:v114DocControl,valueLabel:(_p,n,c)=>{const v=v113GetValue(n,c);return v114DocValid(c,v)&&v?v.title+" "+v.body:"";},auditValue:(_p,n,c)=>{const v=v113GetValue(n,c);return v114DocValid(c,v)&&v?"Document opgeslagen · "+v.updatedAt:"";},valid:v114DocValid,editor:()=>v114RichEditorText("Lokale teksteditor per (sub)taak, zonder live koppeling of opmaakcode."),template:()=>({}),clone:()=>({})});
/* Relation IDs are durable; titles are always resolved dynamically under current workspace access. */
function v114RefKey(ref){return JSON.stringify([ref.projectId,ref.taskId,ref.nodeId]);}
function v114RelationShape(_column,value){return value===undefined||Array.isArray(value)&&value.length<=50&&value.every(r=>r&&typeof r==="object"&&[r.projectId,r.taskId,r.nodeId].every(id=>typeof id==="string"&&id.length>0&&id.length<=180)&&Object.keys(r).every(key=>["projectId","taskId","nodeId"].includes(key)))&&new Set(value.map(v114RefKey)).size===value.length;}
function v114Relations(node,column){const v=v113GetValue(node,column);return v114RelationShape(column,v)&&Array.isArray(v)?v:[];}
function v114ResolveRef(ref){const project=projects.find(p=>p.id===ref.projectId&&canSeeProject(p));if(!project)return null;const task=project.tasks.find(t=>t.id===ref.taskId);if(!task)return null;const node=ref.nodeId===task.id?task:flattenSubitems(task).find(n=>n.id===ref.nodeId);return node?{project,task,node}:null;}
function v114RelationText(res){return res?res.node.name:"Niet toegankelijk of verwijderd";}
function v114RelationPath(res){return res?workspaceName(res.project.workspaceId)+" / "+res.project.name+(res.node!==res.task?" / "+res.task.name:"")+(res.task.archived?" · Archief":""):"Geen toegang of taak bestaat niet meer";}
function v114RelationValid(column,refs,project=null,task=null,node=null){if(!v114RelationShape(column,refs))return false;if(!project||!task||!node||refs===undefined)return true;const before=new Set(v114Relations(node,column).map(v114RefKey));return refs.every(ref=>!(ref.projectId===project.id&&ref.taskId===task.id&&ref.nodeId===node.id)&&(before.has(v114RefKey(ref))||!!v114ResolveRef(ref)));}
function v114SetRelations(project,task,node,column,refs){if(!v114RichAllowed(project,task,node,column,true)||!v114RelationValid(column,refs))return false;const before=new Set(v114Relations(node,column).map(v114RefKey));for(const ref of refs){if(ref.projectId===project.id&&ref.taskId===task.id&&ref.nodeId===node.id)return false;if(!before.has(v114RefKey(ref))&&!v114ResolveRef(ref))return false;}return v113SetValue(project,task,node,column.id,refs.length?refs.map(r=>({projectId:r.projectId,taskId:r.taskId,nodeId:r.nodeId})):undefined);}
function v114OpenRef(ref){const resolve=v114ResolveRef(ref);if(!resolve)return false;v112SearchTask(resolve.project,resolve.task,resolve.node===resolve.task?null:resolve.node.id);return true;}
function v114OpenRelations(project,task,node,column,locked,fromDetail,onChange){
 if(!v114RichAllowed(project,task,node,column))return;const canEdit=!locked&&v114RichAllowed(project,task,node,column,true);const dialog=v114RichDialog(column.name,node.name+" · koppelingen naar taken op toegankelijke borden.","↗");dialog.classList.add("v114-relations-dialog");let selection=v114Relations(node,column).map(r=>({...r}));const chosen=element("div","v114-relations-chosen");dialog.appendChild(chosen);
 const search=element("input","v114-relation-search");search.type="search";search.placeholder="Zoek een werkruimte, project of taak…";search.setAttribute("aria-label","Zoek taken om te koppelen");const results=element("div","v114-relation-results");if(canEdit)dialog.append(search,results);
 const paint=()=>{chosen.replaceChildren();chosen.appendChild(element("strong","","Gekoppelde taken · "+selection.length));if(!selection.length)chosen.appendChild(element("p","muted","Nog geen gekoppelde taken."));for(const ref of selection){const res=v114ResolveRef(ref);const row=element("div","v114-relation-row");const text=element("div","v114-rich-copy");text.append(element("strong","",v114RelationText(res)),element("small","",v114RelationPath(res)));row.appendChild(text);const actions=element("div","v114-rich-actions");if(res)actions.appendChild(actionButton("Openen",()=>{if(!v114ResolveRef(ref)){paint();return;}if(canEdit&&JSON.stringify(selection.map(v114RefKey))!==JSON.stringify(v114Relations(node,column).map(v114RefKey))){showSiteNotice("Sla eerst de gewijzigde koppelingen op.");return;}dialog.close();v114OpenRef(ref);},"small-button"));if(canEdit)actions.appendChild(actionButton("Loskoppelen",()=>{selection=selection.filter(x=>v114RefKey(x)!==v114RefKey(ref));paint();},"small-button"));row.appendChild(actions);chosen.appendChild(row);}
  if(!canEdit)return;results.replaceChildren();const q=v112SearchText(search.value).trim();const selected=new Set(selection.map(v114RefKey));const matches=[];for(const p of projects.filter(canSeeProject))for(const t of p.tasks){if(t.archived)continue;for(const n of [t,...flattenSubitems(t)]){const ref={projectId:p.id,taskId:t.id,nodeId:n.id};if(selected.has(v114RefKey(ref))||p===project&&t===task&&n===node)continue;const res={project:p,task:t,node:n};const path=v114RelationPath(res);if(q&&!v112SearchText(n.name+" "+path).includes(q))continue;matches.push({ref,res,path});}}
  if(!matches.length)results.appendChild(element("p","muted","Geen taken gevonden."));for(const {ref,res,path} of matches.slice(0,40)){const button=actionButton("",()=>{if(!v114ResolveRef(ref)||selection.length>=50)return;selection.push(ref);paint();},"v114-relation-result");button.append(element("strong","",res.node.name),element("small","",path),element("span","","+"));results.appendChild(button);}if(matches.length>40)results.appendChild(element("p","muted","Toont 40 van "+matches.length+". Zoek specifieker."));
 };search.addEventListener("input",paint);const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton(canEdit?"Annuleren":"Sluiten",()=>dialog.close()));if(canEdit)footer.appendChild(actionButton("Koppelingen opslaan",()=>{if(v114SetRelations(project,task,node,column,selection)){dialog.close();onChange();v114RichRefresh(task,fromDetail);flowToast("Koppelingen opgeslagen.");}},"primary"));dialog.appendChild(footer);paint();dialog.showModal();if(canEdit)search.focus();
}
function v114RelationControl(project,task,node,column,locked,fromDetail,wrap){const button=v114RichButton(wrap,"",()=>v114OpenRelations(project,task,node,column,locked,fromDetail,paint));const paint=()=>{const refs=v114Relations(node,column);const labels=refs.map(ref=>v114RelationText(v114ResolveRef(ref)));button.textContent=refs.length?"↗ "+(refs.length===1?labels[0]:refs.length+" gekoppelde taken"):"+ Taak koppelen";button.title=labels.join(" · ");};paint();return wrap;}
v114RegisterType("relation",{label:"Bordrelatie",width:220,description:"Koppel taken en subtaken op toegankelijke borden.",icon:"↗",control:v114RelationControl,valueLabel:(_p,n,c)=>v114Relations(n,c).map(v114ResolveRef).filter(Boolean).map(r=>v114RelationText(r)+" "+v114RelationPath(r)).join(" · "),auditValue:(_p,n,c)=>{const refs=v114Relations(n,c);return refs.length?refs.length+" koppeling(en) · "+refs.map(v114RefKey).join(" "):"";},valid:v114RelationValid,editor:()=>v114RichEditorText("Relaties bewaren alleen taak-ID's. Namen worden alleen getoond als je toegang hebt tot het andere bord."),template:()=>({}),clone:()=>({})});

// V1.14.1 — direct column menus and reversible board-level removal of standard columns.
function v114StandardKeys(){return tableColumns.map(([key])=>key).filter(key=>!["task","actions"].includes(key));}
function v114CleanRemovedStandard(data){const allowed=v114StandardKeys();return [...new Set((Array.isArray(data)?data:[]).filter(key=>allowed.includes(key)))];}
function v114RemovedStandard(project){return v114CleanRemovedStandard(project?.removedStandardColumns);}
function v114HideableColumn(project,key){return v114StandardKeys().includes(key)||v113ColumnDefinitions(project).some(c=>c.id===key);}
function v114ColumnTitle(project,key){return v113Column(project,key)?.name||project.columnLabels[key]||tableColumns.find(([k])=>k===key)?.[1]||key;}
function v114SetRemovedStandard(project,key,removed){
 if(!projects.includes(project)||!canSeeProject(project)||!v114StandardKeys().includes(key))return false;
 const old=project.removedStandardColumns,values=v114RemovedStandard(project);
 project.removedStandardColumns=removed?[...new Set([...values,key])]:values.filter(v=>v!==key);
 if(!saveProjects()){if(old===undefined)delete project.removedStandardColumns;else project.removedStandardColumns=old;return false;}
 if(getProject()===project)renderTasks();return true;
}
async function v114RemoveColumn(project,key,user=currentUser){
 if(user!==currentUser||!projects.includes(project)||!canSeeProject(project)||!v114HideableColumn(project,key))return false;
 const title=v114ColumnTitle(project,key);
 if(!await confirmSite("Kolom verwijderen?", "‘"+title+"’ verdwijnt uit dit bord voor iedereen. De gegevens blijven behouden en je kunt de kolom herstellen via Kolommen beheren.", "Kolom verwijderen", true))return false;
 if(user!==currentUser||!canSeeProject(project))return false;
 const c=v113Column(project,key);
 const ok=c?!c.archived&&v113SaveDefinition(project,{...c,archived:true}):v114SetRemovedStandard(project,key,true);
 if(ok)flowToast("Kolom verwijderd uit bord. Je kunt deze herstellen via kolomopties.");
 return ok;
}
function v114RestoreColumn(project,key){
 if(!projects.includes(project)||!canSeeProject(project))return false;
 const c=v113Column(project,key),ok=c?c.archived&&v113SaveDefinition(project,{...c,archived:false}):v114SetRemovedStandard(project,key,false);
 if(ok){v114ShowColumn(project,key);flowToast("Kolom hersteld.");}
 return ok;
}
function v114ShowColumn(project,key){
 if(!v114HideableColumn(project,key)||!canSeeProject(project))return false;
 if(v113HiddenColumns(project).includes(key)&&!v113SetHidden(project,key,false))return false;
 if(compactBoardEnabled()&&["files","comments"].includes(key))return v113ViewToggleDetails(project);
 return true;
}
function v114OpenColumnMenu(project,key,title){
 if(!v113ViewCanManage(project)||(key!=="task"&&!v114HideableColumn(project,key)))return;
 const user=currentUser;
 const dialog=siteDialog(v114ColumnTitle(project,key),"Beheer deze kolom.","▥");dialog.classList.add("calm-settings-dialog","v114-column-menu");
 const list=element("div","calm-menu");
 const add=(name,desc,fn,danger=false)=>{const copy=element("span");copy.append(element("strong","",name),element("small","muted",desc));const b=actionButton("",()=>{dialog.close();if(user===currentUser&&canSeeProject(project))fn();},"calm-menu-option"+(danger?" calm-danger":""));b.append(copy,element("span","calm-menu-arrow","›"));list.append(b);};
 add("Kolom wijzigen","Pas de naam of de eigen kolominstellingen aan.",()=>renameColumn(key,title));
 const pinned=v115PinnedColumns(project),isPinned=pinned.includes(key);
 const pinLabel=isPinned?(key==="task"&&pinned.length>1?"Alle vaste kolommen losmaken":"Kolom losmaken"):"Kolom vastzetten";
 add(pinLabel,isPinned?"Alleen je eigen indeling verandert.":"Blijft links bij horizontaal scrollen (persoonlijk).",()=>v115TogglePin(project,key,user));
 if(key!=="task"){
   add("Verbergen voor mij","De kolom blijft voor andere gebruikers gewoon zichtbaar.",()=>{if(v113SetHidden(project,key,true))flowToast("Kolom persoonlijk verborgen.");});
   add("Verwijderen uit bord","Verdwijnt voor iedereen; herstelbaar, zonder gegevensverlies.",()=>v114RemoveColumn(project,key,user),true);
 }
 add("Alle kolommen beheren","Verborgen en verwijderde kolommen bekijken of herstellen.",()=>v113ManageColumns(project));
 const foot=element("div","delete-confirm-footer");foot.append(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.append(list,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}

/* Vecta Flows 1.15 — opt-in recurring tasks; local completion transaction. */
function v115Recurrence(task){
 const raw=task?.recurrence;
 if(!raw||!["days","weeks","months"].includes(raw.unit)||!Number.isInteger(raw.interval)||raw.interval<1||raw.interval>365)return null;
 return {interval:raw.interval,unit:raw.unit,anchorDay:Number.isInteger(raw.anchorDay)&&raw.anchorDay>=1&&raw.anchorDay<=31?raw.anchorDay:null};
}
function v115RecurrenceText(task){
 const rule=v115Recurrence(task);if(!rule)return "Uit";
 const plural={days:"dagen",weeks:"weken",months:"maanden"};
 if(rule.interval===1)return {days:"Dagelijks",weeks:"Wekelijks",months:"Maandelijks"}[rule.unit];
 return "Elke "+rule.interval+" "+plural[rule.unit];
}
function v115ShiftDay(day,rule){
 if(rule.unit!=="months")return day+rule.interval*(rule.unit==="weeks"?7:1);
 const d=new Date(day*864e5),year=d.getUTCFullYear(),month=d.getUTCMonth()+rule.interval;
 const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
 return Date.UTC(year,month,Math.min(rule.anchorDay||d.getUTCDate(),last))/864e5;
}
function v115ShiftDate(value,delta){
 const day=planDay(value);if(day===null)return "";
 try{const shifted=planISO(day+delta);return planDay(shifted)===null?"":shifted;}catch{return "";}
}
function v115CopyRecurring(project,task,rule){
 const base=planDay(task.date)??planDay(task.startDate)??planToday();
 const anchor=rule.anchorDay||new Date(base*864e5).getUTCDate();
 const nextRule={...rule,anchorDay:anchor};
 const next=v115ShiftDay(base,nextRule),delta=next-base;
 if(!Number.isFinite(delta)||delta<=0||planDay(planISO(next))===null)throw Error("Ongeldige herhaaldatum");
 const oldNodes=[task,...flattenSubitems(task)],idMap=new Map(oldNodes.map(node=>[node.id,newId()]));
 const safeOwners=node=>taskOwners(node).filter(name=>demoUsers.includes(name)&&canAccessProjectAs(project,name));
 function copyValues(node){
  const values={};
  for(const col of v113ColumnDefinitions(project)){
   const value=v113GetValue(node,col);if(value===undefined)continue;
   if(["text","number","link","choice","priority"].includes(col.type)&&v113ValidValue(col,value,project,task,node))values[col.id]=value;
   else if(col.type==="people"&&Array.isArray(value))values[col.id]=value.filter(u=>demoUsers.includes(u)&&canAccessProjectAs(project,u));
   else if(col.type==="date"){const shifted=v115ShiftDate(value,delta);if(shifted)values[col.id]=shifted;}
   else if(col.type==="timeline"&&value?.start&&value?.end){const start=v115ShiftDate(value.start,delta),end=v115ShiftDate(value.end,delta);if(start&&end)values[col.id]={start,end};}
  }
  return values;
 }
 function clone(node,root=false){
  const result={id:idMap.get(node.id),name:node.name,status:"todo",date:v115ShiftDate(node.date,delta),comments:[],subitems:(node.subitems||[]).map(child=>clone(child))};
  const start=v115ShiftDate(node.startDate,delta);if(start)result.startDate=start;
  if(root||v113HasExplicitOwners(node)){result.owners=safeOwners(node);result.owner=result.owners[0]||"";}
  if(Array.isArray(node.dependsOn))result.dependsOn=node.dependsOn.filter(id=>idMap.has(id)).map(id=>idMap.get(id));
  const values=copyValues(node);if(Object.keys(values).length)result.customValues=values;
  if(typeof node.description==="string")result.description=node.description;
  if(typeof node.estimatedHours==="number"&&Number.isFinite(node.estimatedHours)&&node.estimatedHours>=0)result.estimatedHours=node.estimatedHours;
  if(!root)result.done=false;
  else Object.assign(result,{group:project.groups.includes(task.group)?task.group:project.groups[0],priority:task.priority||"normal",archived:false,description:node.description||"",attachments:[],recurrence:nextRule,recurrencePreviousId:task.id});
  return result;
 }
 const result=clone(task,true);if(!result.date&&!result.startDate)result.date=planISO(next);
 return result;
}
function stageV115Recurrence(){
 const changes=[];
 try{
  if(flowAuditBaseline)for(const project of projects){
   if(!canSeeProject(project))continue;
   const before=flowAuditBaseline.get(project.id);if(!before)continue;
   for(const task of [...project.tasks]){
    const previous=before.nodes.get(task.id),rule=v115Recurrence(task);
    if(!previous||previous.ready||task.archived||!rule||task.recurrenceGeneratedId||!flowCompletionReady(task))continue;
    const created=v115CopyRecurring(project,task,rule),index=project.tasks.indexOf(task);
    changes.push({project,task,created,previousMarker:task.recurrenceGeneratedId});
    task.recurrenceGeneratedId=created.id;project.tasks.splice(index+1,0,created);
   }
  }
 }catch(error){for(const c of changes.reverse()){c.project.tasks=c.project.tasks.filter(t=>t!==c.created);if(c.previousMarker===undefined)delete c.task.recurrenceGeneratedId;else c.task.recurrenceGeneratedId=c.previousMarker;}throw error;}
 return {changes,rollback(){for(const c of changes){c.project.tasks=c.project.tasks.filter(t=>t!==c.created);if(c.previousMarker===undefined)delete c.task.recurrenceGeneratedId;else c.task.recurrenceGeneratedId=c.previousMarker;}},
 commit(){if(changes.length)flowToast(changes.length===1?"Herhaling · volgende taak aangemaakt.":changes.length+" volgende herhaaltaken aangemaakt.");}};
}
function v115OpenRecurrence(project,task){
 const user=currentUser;
 const guard=()=>user===currentUser&&projects.includes(project)&&canSeeProject(project)&&project.tasks.includes(task)&&!task.archived;
 if(!guard())return;
 const rule=v115Recurrence(task),dialog=siteDialog("Taak herhalen",task.name+" · De volgende taak ontstaat zodra alle subtaken en de hoofdtaak zijn afgerond.","↻");
 dialog.classList.add("v115-recurring-dialog");
 const form=element("form","v115-recurring-form"),modes=element("div","v115-recurring-modes");
 let selected=!rule?"off":rule.interval===1?({days:"daily",weeks:"weekly",months:"monthly"}[rule.unit]):"custom";
 const custom=element("div","v115-recurring-custom"),count=element("input"),unit=element("select");
 count.type="number";count.min="1";count.max="365";count.step="1";count.value=String(rule?.interval||1);count.setAttribute("aria-label","Herhaalinterval");
 for(const [id,label] of [["days","Dagen"],["weeks","Weken"],["months","Maanden"]]){const opt=element("option","",label);opt.value=id;unit.appendChild(opt);}
 unit.value=rule?.unit||"days";unit.setAttribute("aria-label","Herhaalperiode");
 custom.append(element("span","","Elke"),count,unit);
 const paint=()=>{custom.hidden=selected!=="custom";for(const b of modes.children)b.setAttribute("aria-pressed",String(b.dataset.mode===selected));};
 for(const [id,label] of [["off","Niet herhalen"],["daily","Dagelijks"],["weekly","Wekelijks"],["monthly","Maandelijks"],["custom","Aangepast"]]){
  const b=actionButton(label,()=>{selected=id;paint();},"v115-recurring-mode");b.dataset.mode=id;modes.appendChild(b);
 }
 const notice=element("p","muted v115-recurring-notice");notice.setAttribute("role","status");
 form.append(modes,custom,element("p","muted","De volgende datum volgt de huidige planning. Zonder datum wordt de volgende deadline gerekend vanaf vandaag. Subtakedatums schuiven mee. Opmerkingen, bestanden en voortgang worden niet gekopieerd. Dit werkt lokaal bij het opslaan, niet op de achtergrond."));
 if(task.recurrenceGeneratedId)form.appendChild(element("p","muted","Voor deze afgeronde taak is al een vervolg aangemaakt. Heropenen maakt geen extra kopie."));
 if(flowCompletionReady(task)&&!task.recurrenceGeneratedId)form.appendChild(element("p","muted","Deze taak is al afgerond. Heropen en rond opnieuw af om een nieuwe herhaalcyclus te starten."));
 form.appendChild(notice);
 const footer=element("div","delete-confirm-footer"),submit=element("button","primary","Opslaan");submit.type="submit";footer.append(actionButton("Annuleren",()=>dialog.close()),submit);form.appendChild(footer);dialog.appendChild(form);
 form.addEventListener("submit",e=>{
  e.preventDefault();if(!guard())return;
  const interval=selected==="custom"?Number(count.value):1,period=selected==="custom"?unit.value:({daily:"days",weekly:"weeks",monthly:"months"}[selected]);
  if(selected!=="off"&&(!Number.isInteger(interval)||interval<1||interval>365||!["days","weeks","months"].includes(period))){notice.textContent="Kies een heel interval tussen 1 en 365.";return;}
  const old=task.recurrence;
  if(selected==="off")delete task.recurrence;
  else task.recurrence={interval,unit:period,anchorDay:period==="months"&&rule?.unit==="months"?rule.anchorDay:null};
  if(!saveProjects()){if(old===undefined)delete task.recurrence;else task.recurrence=old;notice.textContent="Instelling niet opgeslagen.";return;}
  dialog.close();render();if(document.getElementById("task-dialog").open&&detailTaskId===task.id)renderDetail();
 });
 dialog.addEventListener("close",()=>dialog.remove(),{once:true});paint();dialog.showModal();syncVectaChoices();
}
function v115RecurrenceControl(project,task){
 const row=element("div","v115-recurring-control"),info=element("div");info.append(element("strong","","Herhalen"),element("small","muted",v115RecurrenceText(task)));
 const button=actionButton("↻ Instellen",()=>v115OpenRecurrence(project,task),"small-button");button.disabled=task.archived;button.setAttribute("aria-label","Herhaling instellen: "+task.name);row.append(info,button);return row;
}

/* 1.15 — workload estimates, not time tracking. Estimates on summary nodes are fallback, not additive. */
function v115Estimate(node){return typeof node?.estimatedHours==='number'&&Number.isFinite(node.estimatedHours)&&node.estimatedHours>=0?node.estimatedHours:null;}
function v115EstimateControl(project,task,node=task){
 const label=element('label','v115-estimate-label','Geschatte uren');const input=element('input');input.type='number';input.min='0';input.max='10000';input.step='any';input.placeholder='—';input.value=v115Estimate(node)??'';input.disabled=task.archived;input.setAttribute('aria-label','Geschatte uren '+node.name);label.appendChild(input);input.addEventListener('change',()=>{
  const raw=String(input.value).trim(),value=raw===''?null:Number(raw);const old=node.estimatedHours;
  if(task.archived||!canSeeProject(project)||!project.tasks.includes(task)||!nodePath(task,node)||input.validity?.badInput||(value!==null&&(!Number.isFinite(value)||value<0||value>10000))){input.value=v115Estimate(node)??'';showSiteNotice('Voer een geldig aantal geschatte uren in (0–10.000).');return;}
  if(value===null)delete node.estimatedHours;else node.estimatedHours=value;
  if(!saveProjects()){if(old===undefined)delete node.estimatedHours;else node.estimatedHours=old;input.value=v115Estimate(node)??'';return;}refreshSubtree(task);
 });return label;
}
function v115WorkloadRows(projectsInScope){
 const rows=[];for(const project of projectsInScope.filter(canSeeProject))for(const task of project.tasks){if(task.archived)continue;
  const visit=(node,ancestorEstimate=false)=>{const descendants=flattenSubitems(node),hasChildEstimate=descendants.some(c=>v115Estimate(c)!==null),value=v115Estimate(node),ownEstimate=value!==null&&!hasChildEstimate;
   if(node.status!=='done'&&ownEstimate){const owners=[...new Set(v113EffectiveOwners(task,node).filter(user=>canAccessProjectAs(project,user)))];rows.push({project,task,node,owners,hours:value,day:planDay(node.date)});}
   for(const c of node.subitems||[])visit(c,ancestorEstimate||ownEstimate);
  };visit(task);
 }return rows;
}
function v115Capacity(user,week){const config=homeSettings?.[user],map=config?.workloadCapacity,key=planISO(week);const v=map&&Object.hasOwn(map,key)?map[key]:null;return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=168?v:null;}
function v115SaveCapacity(week,value){if(!Number.isFinite(week)||(value!==null&&(!Number.isFinite(value)||value<0||value>168)))return false;const cfg=homeConfig(),before=cfg.workloadCapacity;const map={...(before&&typeof before==='object'&&!Array.isArray(before)?before:{})},key=planISO(week);if(value===null)delete map[key];else map[key]=value;cfg.workloadCapacity=map;if(!saveHome()){if(before===undefined)delete cfg.workloadCapacity;else cfg.workloadCapacity=before;return false;}return true;}
function v115HourLabel(n){return new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2}).format(n)+' u';}
function v115WorkloadData(scope,start,weeks){const projectsInScope=scope.filter(canSeeProject),users=demoUsers.filter(u=>projectsInScope.some(p=>canAccessProjectAs(p,u))),rows=v115WorkloadRows(projectsInScope),matrix=new Map(users.map(u=>[u,Array(weeks).fill(0)]));matrix.set('',Array(weeks).fill(0));let late=0,undated=0,outside=0,total=0;const detailed=[];
 for(const row of rows){const {hours,day}=row;if(day===null){undated+=hours;continue;}if(day<planToday())late+=hours;const index=Math.floor((day-start)/7);if(index<0||index>=weeks){outside+=hours;continue;}total+=hours;const owners=row.owners.length?row.owners:[''];for(const user of owners){matrix.get(user)[index]+=hours/owners.length;}detailed.push(row);}
 return {users,matrix,rows:detailed,late,undated,outside,total};}
function v115OpenWorkload(project=null){
 const user=currentUser;if(project&&!canSeeProject(project))return;
 const dialog=siteDialog('Werkdruk',project?project.name:'Alle toegankelijke werkruimtes','▤');dialog.classList.add('v115-workload-dialog');let start=planWeek(planToday()),weeks=4;
 const view=element('div','v115-workload-view');dialog.appendChild(view);
 const draw=()=>{
  if(user!==currentUser||project&&!canSeeProject(project)){dialog.close();return;}view.replaceChildren();const scope=project?[project]:projects.filter(canSeeProject),data=v115WorkloadData(scope,start,weeks);
  const toolbar=element('div','v115-workload-toolbar'),date=element('input');date.type='date';date.value=planISO(start);date.setAttribute('aria-label','Startweek werkdruk');date.addEventListener('change',()=>{const day=planDay(date.value);if(day!==null){start=planWeek(day);draw();}});
  toolbar.append(actionButton('‹',()=>{start-=weeks*7;draw();},'small-button'),date,actionButton('›',()=>{start+=weeks*7;draw();},'small-button'),actionButton('Vandaag',()=>{start=planWeek(planToday());draw();},'small-button'));
  for(const n of [1,4]){const b=actionButton(n+' '+(n===1?'week':'weken'),()=>{weeks=n;draw();},'small-button');b.setAttribute('aria-pressed',String(weeks===n));toolbar.appendChild(b);}view.appendChild(toolbar);
  view.appendChild(element('p','muted','Open werk wordt bij de deadlineweek geplaatst. Bij meerdere verantwoordelijken verdelen we uren gelijk. Een hoofdtaak telt alleen mee als er geen geschatte uren onder staan. Geen urenregistratie.'));
  const summary=element('div','v115-workload-summary');for(const [label,hours] of [['In gekozen weken',data.total],['Zonder deadline',data.undated],['Verlopen (alle weken)',data.late]]){const box=element('div');box.append(element('strong','',v115HourLabel(hours)),element('small','muted',label));summary.appendChild(box);}view.appendChild(summary);
  const scroll=element('div','v115-workload-scroll'),table=element('table','v115-workload-table'),head=element('thead'),hr=element('tr');hr.appendChild(element('th','','Medewerker'));for(let i=0;i<weeks;i++){const th=element('th','',planDateLabel(start+i*7)+' – '+planDateLabel(start+i*7+6));hr.appendChild(th);}head.appendChild(hr);table.appendChild(head);const tbody=element('tbody');
  for(const name of [...data.users,'']){const tr=element('tr');tr.appendChild(element('th','',name||'Niet toegewezen'));for(let i=0;i<weeks;i++){const week=start+i*7,hours=data.matrix.get(name)[i],cap=name?v115Capacity(name,week):null,cell=element('td','v115-workload-cell');cell.appendChild(element('strong','',v115HourLabel(hours)));if(cap!==null){const bar=element('div','v115-workload-track'),fill=element('span',hours>cap?'is-over':'');fill.style.width=(cap===0?(hours>0?100:0):Math.min(100,hours/cap*100))+'%';bar.appendChild(fill);cell.append(bar,element('small','muted',v115HourLabel(cap)+' beschikbaar'+(hours>cap?' · boven capaciteit':'')));}else cell.appendChild(element('small','muted',name?'Capaciteit niet ingesteld':'Geen eigenaar'));
   if(name===user){const input=element('input');input.type='number';input.min='0';input.max='168';input.step='any';input.value=cap??'';input.placeholder='Uren beschikbaar';input.setAttribute('aria-label','Mijn capaciteit week '+planISO(week));input.addEventListener('change',()=>{const raw=String(input.value).trim(),n=raw===''?null:Number(raw);if(user!==currentUser||input.validity?.badInput||!v115SaveCapacity(week,n)){input.value=cap??'';showSiteNotice('Capaciteit niet opgeslagen. Gebruik 0–168 uren per week.');return;}draw();});cell.appendChild(input);}tr.appendChild(cell);}tbody.appendChild(tr);}table.appendChild(tbody);scroll.appendChild(table);view.appendChild(scroll);
  const list=element('div','v115-workload-tasks');list.appendChild(element('h3','','Ingepland werk'));for(const row of data.rows.slice(0,100)){const b=actionButton('',()=>{dialog.close();v112SearchTask(row.project,row.task,row.node===row.task?null:row.node.id);},'v115-workload-task');const copy=element('span');copy.append(element('strong','',row.node.name),element('small','muted',row.project.name+' · '+planDateLabel(row.day)+' · '+(row.owners.join(', ')||'Niet toegewezen')));b.append(copy,element('strong','',v115HourLabel(row.hours)));list.appendChild(b);}if(!data.rows.length)list.appendChild(element('p','muted','Geen geschatte uren met een deadline in deze periode.'));view.appendChild(list);
 };const foot=element('div','delete-confirm-footer');foot.appendChild(actionButton('Sluiten',()=>dialog.close(),'small-button'));dialog.appendChild(foot);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();draw();
}
function v115WorkloadWidget(body){const start=planWeek(planToday()),data=v115WorkloadData(projects.filter(canSeeProject),start,1),hours=data.matrix.get(currentUser)?.[0]||0,cap=v115Capacity(currentUser,start);body.append(element('strong','',v115HourLabel(hours)),element('p','muted',cap===null?'Deze week · nog geen capaciteit ingesteld':v115HourLabel(cap)+' beschikbaar deze week'),actionButton('Werkdruk openen',()=>v115OpenWorkload(),'small-button'));}

/* V1.15 — recoverable deletion, keeping identities and all payloads in the project backup. */
function v115Trash(project){return Array.isArray(project?.trash)?project.trash:[];}
function v115Record(kind,data){return {id:newId(),kind,deletedAt:new Date().toISOString(),deletedBy:currentUser,...data};}
function v115Accessible(project,user=currentUser){return user===currentUser&&projects.includes(project)&&canSeeProject(project);}
function v115RecordGroup(project,group,position,owners,affected,moveTo){return v115Record('group',{name:group,position,owners:[...(owners||[])],movedTaskIds:affected.map(t=>t.id),destination:moveTo||null});}
async function v115DeleteTask(project,task){
 const user=currentUser;if(!v115Accessible(project,user)||!project.tasks.includes(task))return false;
 if(!await confirmSite('Taak verwijderen?', '‘'+task.name+'’ gaat inclusief subtaken, opmerkingen en bestanden naar de prullenbak. Je kunt alles herstellen.', 'Naar prullenbak',true))return false;
 if(!v115Accessible(project,user)||!project.tasks.includes(task))return false;
 const previous=project.tasks,old=project.trash,entry=v115Record('task',{name:task.name,task,position:previous.indexOf(task)});project.trash=[...v115Trash(project),entry];project.tasks=previous.filter(t=>t!==task);
 if(!saveProjects()){project.tasks=previous;if(old===undefined)delete project.trash;else project.trash=old;return false;}
 expandedTasks.delete(task.id);if(detailTaskId===task.id){const dialog=document.getElementById('task-dialog');if(dialog.open)dialog.close();detailTaskId=null;}render();flowToast('Taak verplaatst naar de prullenbak.',()=>v115Accessible(project,user)&&v115Trash(project).includes(entry)&&v115Restore(project,entry));return true;
}
async function removeNestedItem(parent,item){
 const context=findNodeContext(parent),user=currentUser;if(!context||context.task.archived||!parent.subitems.includes(item))return false;
 const {project,task}=context;if(!await confirmSite('Subitem verwijderen?','‘'+item.name+'’ en de onderliggende subtaken gaan naar de prullenbak. Bijlagen en opmerkingen blijven behouden.','Naar prullenbak',true))return false;
 if(!v115Accessible(project,user)||task.archived||!project.tasks.includes(task)||!nodePath(task,parent)||!parent.subitems.includes(item))return false;
 const previous=parent.subitems,old=project.trash,snapshot=treeStatusSnapshot(task),beforeFiles=task.attachments,ids=new Set([item,...flattenSubitems(item)].map(n=>n.id)),files=beforeFiles.filter(f=>ids.has(f.nodeId));project.trash=[...v115Trash(project),v115Record('subitem',{name:item.name,node:item,files,taskId:task.id,parentId:parent.id,position:previous.indexOf(item)})];task.attachments=beforeFiles.filter(f=>!ids.has(f.nodeId));parent.subitems=previous.filter(s=>s!==item);reconcileAncestors(project,task,parent,true);
 if(!saveProjects()){parent.subitems=previous;task.attachments=beforeFiles;restoreTreeStatus(snapshot);if(old===undefined)delete project.trash;else project.trash=old;return false;}flowToast('Subtaak verplaatst naar de prullenbak.');return true;
}
function v115ApplyRestoreStatus(project,node){const valid=new Set(stepOptions(project).map(([id])=>id));for(const n of [node,...flattenSubitems(node)])if(!valid.has(n.status)){n.restoredPreviousStatus=n.status;n.status='todo';if(Object.hasOwn(n,'done'))n.done=false;delete n.autoCompletedFrom;delete n.previousOpenStatus;}}
function v115Restore(project,entry,returnMoved=false){
 if(!v115Accessible(project)||!v115Trash(project).includes(entry))return false;const before=project.trash;const rollback=[];const undo=fn=>rollback.push(fn);
 if(entry.kind==='group'){
  if(project.groups.includes(entry.name)){showSiteNotice('Er bestaat al een groep met deze naam. Hernoem die groep eerst, zodat de oorspronkelijke groep apart kan worden hersteld.');return false;}
  const groups=project.groups,owners=project.groupOwners;undo(()=>{project.groups=groups;project.groupOwners=owners;});const next=[...groups];next.splice(Math.min(Math.max(0,Number(entry.position)||0),next.length),0,entry.name);project.groups=next;project.groupOwners=Object.assign(Object.create(null),owners);project.groupOwners[entry.name]=cleanNames(entry.owners).filter(u=>canAccessProjectAs(project,u));
  if(returnMoved){const moved=project.tasks.filter(t=>(entry.movedTaskIds||[]).includes(t.id)&&t.group===entry.destination);for(const t of moved){undo(()=>{t.group=entry.destination;});t.group=entry.name;}}
 }else if(entry.kind==='task'){
  const task=entry.task;if(!task||project.tasks.some(t=>t.id===task.id)){showSiteNotice('Deze taak kan niet worden hersteld: het taak-ID bestaat al.');return false;}
  const prior=project.tasks,group=task.group;const snapshot=treeStatusSnapshot(task);const restorePrev=[task,...flattenSubitems(task)].map(n=>[n,n.restoredPreviousStatus]);undo(()=>{project.tasks=prior;task.group=group;restoreTreeStatus(snapshot);for(const [n,v] of restorePrev){if(v===undefined)delete n.restoredPreviousStatus;else n.restoredPreviousStatus=v;}});if(!project.groups.includes(task.group))task.group=project.groups[0];v115ApplyRestoreStatus(project,task);const next=[...prior];next.splice(Math.min(Math.max(0,Number(entry.position)||0),next.length),0,task);project.tasks=next;
 }else if(entry.kind==='subitem'){
  const task=project.tasks.find(t=>t.id===entry.taskId);const parent=task&&(task.id===entry.parentId?task:flattenSubitems(task).find(n=>n.id===entry.parentId));if(!parent){showSiteNotice('Herstel eerst de oorspronkelijke hoofd- of bovenliggende subtaak.');return false;}if(!entry.node||[task,...flattenSubitems(task)].some(n=>n.id===entry.node.id)){showSiteNotice('Deze subtaak bestaat al.');return false;}
  const previous=parent.subitems,beforeFiles=task.attachments,snapshot=treeStatusSnapshot(task),deletedSnapshot=treeStatusSnapshot(entry.node),restorePrev=[entry.node,...flattenSubitems(entry.node)].map(n=>[n,n.restoredPreviousStatus]);undo(()=>{parent.subitems=previous;task.attachments=beforeFiles;restoreTreeStatus(snapshot);restoreTreeStatus(deletedSnapshot);for(const [n,v] of restorePrev){if(v===undefined)delete n.restoredPreviousStatus;else n.restoredPreviousStatus=v;}});v115ApplyRestoreStatus(project,entry.node);const next=[...previous];next.splice(Math.min(Math.max(0,Number(entry.position)||0),next.length),0,entry.node);parent.subitems=next;task.attachments=[...beforeFiles,...(Array.isArray(entry.files)?entry.files:[])];reconcileAncestors(project,task,parent,true);
 }else return false;
 project.trash=before.filter(e=>e!==entry);if(!saveProjects()){project.trash=before;rollback.reverse().forEach(fn=>fn());return false;}render();if(document.getElementById('task-dialog').open&&findTask(detailTaskId))renderDetail();flowToast('Hersteld uit de prullenbak.');return true;
}
function v115OpenTrash(project){
 if(!v115Accessible(project))return;const user=currentUser;const dialog=siteDialog('Prullenbak',project.name+' · verwijderde items blijven bewaard. Er wordt niets permanent gewist.','▣');dialog.classList.add('v115-trash-dialog');const list=element('div','v115-trash-list');dialog.appendChild(list);
 const paint=()=>{list.replaceChildren();if(!v115Accessible(project,user)){dialog.close();return;}const entries=[...v115Trash(project)].reverse();if(!entries.length)list.appendChild(element('p','muted','De prullenbak is leeg.'));for(const entry of entries){if(!entry||!['task','group','subitem'].includes(entry.kind))continue;const row=element('article','v115-trash-row');const content=element('div','v115-trash-info');const label={task:'Taak',group:'Groep',subitem:'Subtaak'}[entry.kind];content.append(element('strong','',entry.name||'Naamloos'),element('small','',label+' · '+String(entry.deletedBy||'Onbekend')+' · '+dateTime(entry.deletedAt)));if(entry.kind==='group'&&entry.movedTaskIds?.length)content.appendChild(element('small','',entry.movedTaskIds.length+' taken verplaatst naar '+entry.destination));row.appendChild(content);const actions=element('div','v115-trash-actions');actions.appendChild(actionButton('Herstellen',()=>{if(v115Accessible(project,user)&&v115Restore(project,entry,false))paint();},'small-button'));if(entry.kind==='group'&&entry.movedTaskIds?.length)actions.appendChild(actionButton('Met taken herstellen',async()=>{if(!await confirmSite('Groep met taken herstellen?','Alleen oorspronkelijke taken die nog in de oorspronkelijke bestemmingsgroep staan, gaan terug. Andere taakverplaatsingen blijven intact.','Herstellen'))return;if(v115Accessible(project,user)&&v115Restore(project,entry,true))paint();},'small-button'));row.appendChild(actions);list.appendChild(row);}};
 const foot=element('div','delete-confirm-footer');foot.append(actionButton('Verwijderde kolommen',()=>{dialog.close();v113ManageColumns(project);},'small-button'),actionButton('Sluiten',()=>dialog.close(),'primary'));dialog.appendChild(foot);dialog.addEventListener('close',()=>dialog.remove(),{once:true});paint();dialog.showModal();
}
function v115TrashFileBytes(project){return v115Trash(project).reduce((n,e)=>{const files=e?.kind==='task'?e.task?.attachments:e?.kind==='subitem'?e.files:null;return n+(Array.isArray(files)?files.reduce((m,f)=>m+(Number.isFinite(f.size)?f.size:0),0):0);},0);}
function v115ValidTrash(project,unique){if(project.trash===undefined)return true;if(!Array.isArray(project.trash))return false;const str=v=>typeof v==='string';const node=(n,depth=0)=>depth<=30&&n&&unique(n.id)&&str(n.name)&&str(n.status)&&Array.isArray(n.subitems)&&n.subitems.every(x=>node(x,depth+1))&&Array.isArray(n.comments)&&n.comments.every(c=>c&&unique(c.id)&&str(c.text)&&str(c.author)&&str(c.createdAt)&&Array.isArray(c.mentions)&&c.mentions.every(str));const validFiles=files=>Array.isArray(files)&&files.every(f=>f&&unique(f.id)&&str(f.name)&&str(f.type)&&str(f.author)&&str(f.createdAt)&&Number.isFinite(f.size)&&f.size>=0&&f.size<=maxFileSize&&str(f.data)&&/^data:[^,]*;base64,[A-Za-z0-9+/=]*$/.test(f.data));return project.trash.every(e=>e&&unique(e.id)&&str(e.name)&&str(e.deletedAt)&&str(e.deletedBy)&&Number.isFinite(e.position)&&(e.kind==='group'?Array.isArray(e.owners)&&e.owners.every(str)&&Array.isArray(e.movedTaskIds)&&e.movedTaskIds.every(str)&&(e.destination===null||str(e.destination)):e.kind==='subitem'?str(e.taskId)&&str(e.parentId)&&node(e.node)&&(e.files===undefined||validFiles(e.files)):e.kind==='task'&&node(e.task)&&str(e.task.group)&&str(e.task.owner)&&Array.isArray(e.task.attachments)&&e.task.attachments.every(f=>f&&unique(f.id)&&str(f.name)&&str(f.type)&&str(f.author)&&str(f.createdAt)&&Number.isFinite(f.size)&&f.size>=0&&f.size<=maxFileSize&&str(f.data)&&/^data:[^,]*;base64,[A-Za-z0-9+/=]*$/.test(f.data))));}


// V1.15 · Persoonlijke vastgezette werkruimtes/borden en toetsenbordnavigatie.
function v115FavoriteConfigKey(kind){return kind==="workspace"?"favoriteWorkspaces":kind==="project"?"favorites":null;}
function v115FavoriteIds(kind,config=homeConfig()){
 const key=v115FavoriteConfigKey(kind);
 return key&&Array.isArray(config[key])?[...new Set(config[key].filter(id=>typeof id==="string"&&id.length>0))]:[];
}
function v115FavoriteAccess(kind,target){
 return !!target&&typeof target.id==="string"&&((kind==="workspace"&&workspaces.includes(target)&&canSeeWorkspace(target))||(kind==="project"&&projects.includes(target)&&canSeeProject(target)));
}
function v115IsFavorite(kind,target,config=homeConfig()){return v115FavoriteAccess(kind,target)&&v115FavoriteIds(kind,config).includes(target.id);}
function v115FavoriteTargets(kind,config=homeConfig()){
 const collection=kind==="workspace"?workspaces:kind==="project"?projects:[];
 return v115FavoriteIds(kind,config).map(id=>collection.find(item=>item.id===id)).filter(item=>v115FavoriteAccess(kind,item));
}
function v115ToggleFavorite(kind,target,user=currentUser){
 if(user!==currentUser||!v115FavoriteAccess(kind,target))return false;
 const config=homeConfig(),key=v115FavoriteConfigKey(kind),old=config[key],had=Object.hasOwn(config,key);
 const ids=v115FavoriteIds(kind,config),remove=ids.includes(target.id);
 config[key]=remove?ids.filter(id=>id!==target.id):[...ids,target.id];
 if(!saveHome()){
  if(had)config[key]=old;else delete config[key];
  return false;
 }
 v115RenderFavorites();v115UpdateFavoriteButton();
 if(homeMode)renderHome();
 flowToast(remove?"Verwijderd uit je favorieten.":"Vastgezet in je favorieten.");
 return true;
}
function v115FavoriteContext(){
 if(homeMode)return null;
 const project=getProject();
 if(project&&workspaceOpenProjectId===project.id&&v115FavoriteAccess("project",project))return {kind:"project",target:project};
 const workspace=getWorkspace();
 return v115FavoriteAccess("workspace",workspace)?{kind:"workspace",target:workspace}:null;
}
function v115FavoriteLabel(kind,target){
 return (v115IsFavorite(kind,target)?"Verwijder uit favorieten":"Zet vast als favoriet")+" · "+target.name;
}
function v115UpdateFavoriteButton(){
 const btn=document.getElementById("v115-context-favorite");if(!btn)return;
 const context=v115FavoriteContext();btn.hidden=!context;
 if(!context)return;
 const selected=v115IsFavorite(context.kind,context.target);
 btn.textContent=selected?"★":"☆";btn.classList.toggle("selected",selected);
 btn.title=v115FavoriteLabel(context.kind,context.target);btn.setAttribute("aria-label",btn.title);
 btn.setAttribute("aria-pressed",String(selected));btn.setAttribute("aria-keyshortcuts","Alt+Shift+F");
}
function v115OpenFavorite(kind,target){
 if(!v115FavoriteAccess(kind,target))return false;
 if(kind==="workspace")switchWorkspace(target.id);else homeOpenBoard(target);
 return true;
}
function v115RenderFavorites(){
 const nav=document.getElementById("v115-favorite-nav"),list=document.getElementById("v115-favorite-list");if(!nav||!list)return;
 const config=homeConfig(),q=sidebarQuery.trim().toLocaleLowerCase("nl-NL");
 const rows=[...v115FavoriteTargets("workspace",config).map(target=>({kind:"workspace",target})),...v115FavoriteTargets("project",config).map(target=>({kind:"project",target}))].filter(({kind,target})=>!q||target.name.toLocaleLowerCase("nl-NL").includes(q)||(kind==="project"&&workspaceName(target.workspaceId).toLocaleLowerCase("nl-NL").includes(q)));
 nav.hidden=!rows.length;list.replaceChildren();
 const user=currentUser;
 for(const {kind,target} of rows){
  const active=!homeMode&&(kind==="workspace"?activeWorkspaceId===target.id&&!workspaceOpenProjectId:workspaceOpenProjectId===target.id&&activeWorkspaceId===target.workspaceId);
  const row=element("div","v115-favorite-item"+(active?" selected":""));
  const link=actionButton("",()=>{if(currentUser===user)v115OpenFavorite(kind,target);},"v115-favorite-link");
  if(active)link.setAttribute("aria-current","page");
  link.title=kind==="workspace"?target.name:workspaceName(target.workspaceId)+" / "+target.name;
  link.append(element("span","v115-favorite-icon",kind==="workspace"?(target.visibility==="private"?"⌑":"▦"):"▤"),element("span","v115-favorite-title",target.name));
  const remove=actionButton("★",()=>v115ToggleFavorite(kind,target,user),"v115-favorite-remove");remove.title=v115FavoriteLabel(kind,target);remove.setAttribute("aria-label",remove.title);
  row.append(link,remove);list.appendChild(row);
 }
}
function v115RenderHomeFavorites(parent,data,config){
 const pinned=v115FavoriteTargets("workspace",config),boards=v115FavoriteTargets("project",config);
 if(!pinned.length&&!boards.length){homeEmpty(parent,"Zet een werkruimte of bord vast met de ster bij de paginatitel.");return;}
 if(pinned.length){
  const list=element("div","v115-home-workspace-list");
  list.appendChild(element("small","v115-home-favorite-label","Werkruimtes"));
  const user=currentUser;
  for(const w of pinned){
   const row=element("div","v115-home-favorite-row");
   const button=actionButton("",()=>{if(currentUser===user)v115OpenFavorite("workspace",w);},"v115-home-favorite-link");
   button.append(element("span","v115-home-favorite-icon",w.visibility==="private"?"⌑":"▦"),element("strong","",w.name),element("small","muted",projects.filter(p=>p.workspaceId===w.id&&canSeeProject(p)).length+" borden"));
   const star=actionButton("★",()=>v115ToggleFavorite("workspace",w,user),"home-star selected");star.title=v115FavoriteLabel("workspace",w);star.setAttribute("aria-label",star.title);star.setAttribute("aria-pressed","true");
   row.append(button,star);list.appendChild(row);
  }
  parent.appendChild(list);
 }
 if(boards.length){
  if(pinned.length)parent.appendChild(element("small","v115-home-favorite-label","Borden"));
  homeBoardList(parent,boards,"");
 }
}
function v115KeyboardAvailable(event){
 if(event.defaultPrevented||event.isComposing||event.repeat||document.querySelector("dialog[open]"))return false;
 let target=event.target||document.activeElement;
 if(target?.isContentEditable)return false;
 while(target){
  if(["INPUT","TEXTAREA","SELECT"].includes(target.tagName)||target.getAttribute?.("role")==="textbox"||target.getAttribute?.("role")==="combobox")return false;
  const contenteditable=target.getAttribute?.("contenteditable");
  if(contenteditable===""||contenteditable==="true"||contenteditable==="plaintext-only")return false;
  target=target.parentElement||target.parentNode;
 }
 return true;
}
function v115ShortcutHelp(){
 const dialog=siteDialog("Sneltoetsen","Werk sneller zonder een menu te openen. Sneltoetsen zijn niet actief terwijl je een veld bewerkt of een venster open hebt.","⌘");
 const list=element("div","v115-shortcut-list");
 for(const [name,keys] of [["Alles zoeken","⌘ / Ctrl + K"],["Home openen","Alt / Option + Shift + H"],["Favoriet vastzetten of losmaken","Alt / Option + Shift + F"],["Zijmenu in- of uitklappen","Alt / Option + Shift + B"]]){
  const row=element("div","v115-shortcut-row");row.append(element("span","",name),element("kbd","",keys));list.appendChild(row);
 }
 const foot=element("div","delete-confirm-footer");foot.appendChild(actionButton("Sluiten",()=>dialog.close(),"primary"));
 dialog.append(list,foot);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function v115ToggleCurrentFavorite(){
 const context=v115FavoriteContext();
 return context?v115ToggleFavorite(context.kind,context.target):false;
}
function v115Keyboard(event){
 if(!v115KeyboardAvailable(event)||event.metaKey||event.ctrlKey||!event.altKey||!event.shiftKey)return;
 const key=event.code||("Key"+String(event.key||"").toUpperCase());
 if(key==="KeyH"){event.preventDefault();goHome();}
 else if(key==="KeyF"&&v115FavoriteContext()){event.preventDefault();v115ToggleCurrentFavorite();}
 else if(key==="KeyB"){
  event.preventDefault();
  const c=homeConfig(),before=c.sidebarCollapsed;c.sidebarCollapsed=!before;
  if(!saveHome()){if(before===undefined)delete c.sidebarCollapsed;else c.sidebarCollapsed=before;return;}
  applySidebarPreference();
 }
}
function initV115Favorites(){
 document.getElementById("v115-context-favorite")?.addEventListener("click",v115ToggleCurrentFavorite);
 document.getElementById("home-nav")?.setAttribute("aria-keyshortcuts","Alt+Shift+H");
 document.getElementById("sidebar-toggle")?.setAttribute("aria-keyshortcuts","Alt+Shift+B");
 document.getElementById("global-search-button")?.setAttribute("aria-keyshortcuts","Meta+K Control+K");
 document.addEventListener("keydown",v115Keyboard);
}

/* Vecta Flows 1.15 — personal column pinning and safe width adjustments.
   Pins form a contiguous left partition; requested pins that cannot fit a narrow
   viewport are temporarily not sticky (the stored layout never changes). */
function v115PinKeys(project){
  return project ? ["task",...v114StandardKeys(),...v113AllDefinitions(project).map(c=>c.id)] : [];
}
function v115NormalizePins(project,values){
  const valid=new Set(v115PinKeys(project));const clean=[...new Set((Array.isArray(values)?values:[]).filter(key=>valid.has(key)))];
  return clean.length?["task",...clean.filter(key=>key!=="task")]:[];
}
function v115PinnedColumns(project=getProject()){
  if(!project||!canSeeProject(project))return [];
  const saved=v113ViewProjectValue(homeConfig(),"pinnedColumns",project.id);
  // Start without pins, preserving older layouts and the user's current scroll habits.
  return v115NormalizePins(project,saved);
}
function v115OrderedBoardColumns(project,columns){
  const pins=new Set(v115PinnedColumns(project));
  return [...columns.filter(([key])=>pins.has(key)),...columns.filter(([key])=>!pins.has(key))];
}
function v115ColumnPartition(project,key){
  return v115PinnedColumns(project).includes(key);
}
function v115SetPins(project,values,user=currentUser){
  if(!v113ViewCanManage(project,user))return false;
  const cfg=homeConfig(),before=cfg.pinnedColumns,current=v115PinnedColumns(project),next=v115NormalizePins(project,values);
  if(JSON.stringify(current)===JSON.stringify(next))return true;
  v113ViewSetProjectValue(cfg,"pinnedColumns",project.id,next);
  if(!saveHome()){if(before===undefined)delete cfg.pinnedColumns;else cfg.pinnedColumns=before;return false;}
  renderTasks();
  const expected=JSON.stringify(v115PinnedColumns(project));
  flowToast("Persoonlijke vaste kolommen opgeslagen.",()=>{
    if(!v113ViewCanManage(project,user)||JSON.stringify(v115PinnedColumns(project))!==expected)return false;
    const live=homeConfig().pinnedColumns;v113ViewSetProjectValue(homeConfig(),"pinnedColumns",project.id,current);
    if(!saveHome()){if(live===undefined)delete homeConfig().pinnedColumns;else homeConfig().pinnedColumns=live;return false;}
    renderTasks();return true;
  });
  return true;
}
function v115TogglePin(project,key,user=currentUser){
  if(!v113ViewCanManage(project,user)||!v115PinKeys(project).includes(key))return false;
  const prev=v115PinnedColumns(project);
  if(prev.includes(key))return v115SetPins(project,key==="task"?[]:prev.filter(id=>id!==key),user);
  // No adding a removed column as a pin — restore that column first.
  if(key!=="task"&&(!v114HideableColumn(project,key)||v114RemovedStandard(project).includes(key)))return false;
  return v115SetPins(project,[...prev,key],user);
}
function v115OpenPins(project=getProject()){
  const user=currentUser;if(!v113ViewCanManage(project,user))return;
  const dialog=siteDialog("Vaste kolommen","Dit is je persoonlijke indeling.","▥");dialog.classList.add("v115-pins-dialog");
  dialog.append(element("p","v115-pins-note","Vaste kolommen staan links. De taaknaam staat altijd bij andere vaste kolommen. Op een smal scherm blijft er automatisch ruimte om te scrollen."));
  const list=element("div","v115-pins-list");
  const paint=()=>{
    list.replaceChildren();if(!v113ViewCanManage(project,user))return;
    const requested=v115PinnedColumns(project),visible=new Set(visibleBoardColumns().map(([key])=>key));
    for(const key of v115PinKeys(project)){
      const custom=v113Column(project,key),removed=custom?.archived||v114RemovedStandard(project).includes(key),pinned=requested.includes(key);
      if(removed&&!pinned)continue;
      const row=element("div","v115-pin-row"),copy=element("div","v115-pin-copy");
      copy.append(element("strong","",v114ColumnTitle(project,key)),element("small","muted",removed?"Verwijderd uit bord":!visible.has(key)?"Momenteel verborgen":"Zichtbaar op bord"));
      const button=actionButton(pinned?(key==="task"&&requested.length>1?"Alles losmaken":"Losmaken"):"Vastzetten",()=>{if(v115TogglePin(project,key,user))paint();},"small-button");
      button.setAttribute("aria-pressed",String(pinned));if(removed&&!pinned)button.disabled=true;
      row.append(copy,button);list.append(row);
    }
  };
  const footer=element("div","delete-confirm-footer");
  footer.append(actionButton("Alles losmaken",()=>{if(v115SetPins(project,[],user))paint();},"small-button"),actionButton("Sluiten",()=>dialog.close(),"primary"));
  dialog.append(list,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});paint();dialog.showModal();
}
function v115PinOffsets(keys,pins,widths,viewport){
  const positions=new Map(),budget=Math.max(0,Number(viewport)-160),set=new Set(pins);
  let left=0;
  for(const key of keys){
    if(!set.has(key))break;
    const width=Number(widths[key]);if(!Number.isFinite(width)||width<=0||left+width>budget)break;
    positions.set(key,left);left+=width;
  }
  return positions;
}
let v115PinnedObserver=null,v115ObservedTable=null;
function v115ObserveBoard(){
  const view=document.getElementById("table-view");if(!view||v115ObservedTable===view)return;
  v115ObservedTable=view;
  if(typeof ResizeObserver==="function"){v115PinnedObserver=new ResizeObserver(()=>v115ApplyPinnedCells());v115PinnedObserver.observe(view);}
  else if(typeof window!=="undefined"&&window.addEventListener)window.addEventListener("resize",v115ApplyPinnedCells);
}
function v115ApplyPinnedCells(){
  const group=document.getElementById("board-colgroup"),view=document.getElementById("table-view"),body=document.getElementById("task-list");
  if(!group||!body||!view||!getProject())return;
  if(v115ResizePreview&&(!v113ViewCanManage(v115ResizePreview.project,v115ResizePreview.user)||!body.contains(v115ResizePreview.handle))){v115ResizePreview.cancel?.();return;}
  const keys=Array.from(group.children).map(col=>col.dataset.columnKey);
  const widths=Object.create(null),header=Array.from(body.children).find(row=>row.classList.contains("group-columns")&&row.children.length===keys.length);
  for(const [i,key] of keys.entries()){
    const real=header?.children[i]?.getBoundingClientRect?.().width;
    widths[key]=Number.isFinite(real)&&real>0?real:columnWidth(key);
  }
  // Missing clientWidth occurs in lightweight tests. A real hidden board reports 0.
  const viewport=typeof view.clientWidth==="number"?view.clientWidth:100000;
  const requested=v115PinnedColumns(getProject()),positions=v115PinOffsets(keys,requested,widths,viewport),last=[...positions.keys()].at(-1);
  for(const row of body.children){
    if(!row.classList.contains("group-columns")&&!row.v113Node)continue;
    for(const [i,cell] of Array.from(row.children).entries()){
      const key=keys[i],active=positions.has(key);
      cell.classList.toggle("v115-frozen-cell",active);cell.classList.toggle("v115-frozen-edge",active&&key===last);
      cell.style.setProperty("--v115-sticky-left",active?positions.get(key)+"px":"0px");
      if(row.classList.contains("group-columns")){
        cell.classList.toggle("v115-requested-pin",requested.includes(key));
        const handle=cell.querySelector(".column-resize");if(handle)handle.setAttribute("aria-valuenow",String(columnWidth(key)));
      }
    }
  }
  v115ObserveBoard();
}
let v115ResizePreview=null;
function v115ColumnWidthValue(project,key){
  if(v115ResizePreview?.user===currentUser&&v115ResizePreview.project===project&&v115ResizePreview.key===key)return v115ResizePreview.width;
  const widths=v113ViewProjectValue(homeConfig(),"columnWidths",project?.id);
  return widths&&typeof widths==="object"&&!Array.isArray(widths)&&Object.hasOwn(widths,key)?Number(widths[key]):NaN;
}
function v115ClampWidth(key,w){return Math.max(v113MinWidth(key),Math.min(850,Math.round(Number(w)||v113DefaultWidth(key))));}
function v115PersistWidth(project,key,w,user=currentUser){
  if(!v113ViewCanManage(project,user)||!visibleBoardColumns().some(([id])=>id===key))return false;
  const cfg=homeConfig(),before=cfg.columnWidths,existing=v113ViewProjectValue(cfg,"columnWidths",project.id);
  const next=Object.assign(Object.create(null),existing&&typeof existing==="object"&&!Array.isArray(existing)?existing:{});
  next[key]=v115ClampWidth(key,w);v113ViewSetProjectValue(cfg,"columnWidths",project.id,next);
  if(saveHome())return true;
  if(before===undefined)delete cfg.columnWidths;else cfg.columnWidths=before;
  return false;
}
function v115MakeColumnResize(key,label){
  const handle=element("span","column-resize"),project=getProject(),user=currentUser;
  handle.tabIndex=0;handle.setAttribute("role","separator");handle.setAttribute("aria-orientation","vertical");
  handle.setAttribute("aria-label","Breedte "+label+" aanpassen");handle.title="Sleep of gebruik pijltjestoetsen · dubbelklik voor standaard";
  handle.setAttribute("aria-valuemin",String(v113MinWidth(key)));handle.setAttribute("aria-valuemax","850");handle.setAttribute("aria-valuenow",String(columnWidth(key)));
  const commit=w=>{if(v113ViewCanManage(project,user)){v115PersistWidth(project,key,w,user);applyColumnWidths();}};
  handle.addEventListener("pointerdown",e=>{
    if((e.button!==undefined&&e.button!==0)||!v113ViewCanManage(project,user)||v115ResizePreview)return;
    e.preventDefault();e.stopPropagation();const start=e.clientX,w=columnWidth(key),pointer=e.pointerId;
    const drag={project,user,key,width:w,handle};v115ResizePreview=drag;handle.setPointerCapture?.(pointer);document.body.classList.add("resizing-columns");
    const move=ev=>{if(v115ResizePreview!==drag||!v113ViewCanManage(project,user)||(ev.pointerId!==undefined&&ev.pointerId!==pointer))return;drag.width=v115ClampWidth(key,w+ev.clientX-start);applyColumnWidths();};
    const end=(ev,save)=>{
      if(ev?.pointerId!==undefined&&ev.pointerId!==pointer)return;
      handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",up);handle.removeEventListener("pointercancel",cancel);handle.removeEventListener("lostpointercapture",cancel);
      if(v115ResizePreview!==drag)return;
      v115ResizePreview=null;document.body.classList.remove("resizing-columns");
      if(save&&v113ViewCanManage(project,user)&&drag.width!==w)v115PersistWidth(project,key,drag.width,user);
      applyColumnWidths();
    };
    const up=ev=>end(ev,true),cancel=ev=>end(ev,false);drag.cancel=()=>end(null,false);
    handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",up);handle.addEventListener("pointercancel",cancel);handle.addEventListener("lostpointercapture",cancel);
  });
  handle.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();commit(columnWidth(key)+(e.key==="ArrowLeft"?-12:12));}else if(e.key==="Home"){e.preventDefault();commit(v113DefaultWidth(key));}});
  handle.addEventListener("dblclick",e=>{e.preventDefault();commit(v113DefaultWidth(key));});return handle;
}

/* V1.15 — safe task duplication and same-workspace transfer. */
let v115OpsTransferContext=null;
function v115OpsAllowed(project,task,user=currentUser){
 return user===currentUser&&!!project&&projects.includes(project)&&canSeeProject(project)&&project.tasks.includes(task)&&!task.archived;
}
function v115OpsClone(value){return value===undefined?undefined:JSON.parse(JSON.stringify(value));}
function v115OpsNodes(task){return [task,...flattenSubitems(task)];}
function v115OpsRelationValues(node){return Object.entries(node.customValues||{}).filter(([,v])=>Array.isArray(v)&&v.length>0&&v.every(r=>r&&typeof r==="object"&&typeof r.projectId==="string"&&typeof r.taskId==="string"&&typeof r.nodeId==="string"));}
function v115OpsRefTargets(ref,source,task,ids){return ref.projectId===source.id&&ref.taskId===task.id&&ids.has(ref.nodeId);}
function v115OpsAuditMove(project,node,direction){
 const transfer=v115OpsTransferContext;if(!transfer||!transfer.ids.has(node.id))return null;
 if(direction==="in"&&project===transfer.target)return transfer.source.name;
 if(direction==="out"&&project===transfer.source)return transfer.target.name;
 return null;
}
function v115OpsMoveHistory(task,source,target){
 task.activity=[...(Array.isArray(task.activity)?task.activity:[]),{action:"Project verplaatst",from:source.name,to:target.name,author:currentUser,createdAt:new Date().toISOString()}].slice(-60);
}
function v115OpsDuplicate(project,task,user=currentUser){
 if(!v115OpsAllowed(project,task,user)||!canWriteProjects())return null;
 const ids=new Map(v115OpsNodes(task).map(node=>[node.id,newId()]));
 const copied=v115OpsClone(task);
 const originalNodes=v115OpsNodes(task),newNodes=v115OpsNodes(copied);
 newNodes.forEach((node,i)=>{
  const original=originalNodes[i];node.id=ids.get(original.id);node.status="todo";
  if(Object.hasOwn(node,"done"))node.done=false;
  node.comments=[];
  if(Object.hasOwn(node,"attachments"))node.attachments=[];
  for(const key of ["activity","flowNotifications","autoCompletedFrom","previousOpenStatus","recurrence","recurrencePreviousId","recurrenceGeneratedId"])delete node[key];
  if(Array.isArray(node.dependsOn))node.dependsOn=node.dependsOn.map(id=>ids.get(id)||id);
  for(const [key,refs] of v115OpsRelationValues(node))node.customValues[key]=refs.map(ref=>v115OpsRefTargets(ref,project,task,ids)?{...ref,taskId:ids.get(task.id),nodeId:ids.get(ref.nodeId)}:ref);
  // Documents are copied as independent local text; their original update attribution stays in the source.
  for(const column of v113AllDefinitions(project))if(column.type==="document"||column.type==="doc"){
   const doc=node.customValues?.[column.id];if(doc&&v114DocValid(column,doc))node.customValues[column.id]={...doc,author:user,updatedAt:new Date().toISOString()};
  }
 });
 copied.name=String(task.name||"Taak")+" (kopie)";copied.archived=false;copied.comments=[];copied.attachments=[];
 const before=project.tasks,at=before.indexOf(task);project.tasks=[...before.slice(0,at+1),copied,...before.slice(at+1)];
 if(!saveProjects()){project.tasks=before;return null;}
 const expected=projectReadSnapshot;return {task:copied,undo(){
  if(currentUser!==user||!projects.includes(project)||!canSeeProject(project)||!project.tasks.includes(copied)||projectReadSnapshot!==expected||JSON.stringify(projects)!==expected||!canWriteProjects())return false;
  const live=project.tasks;project.tasks=live.filter(t=>t!==copied);if(!saveProjects()){project.tasks=live;return false;}
  expandedTasks.delete(copied.id);homeOpenBoard(project);return true;
 }};
}
function v115OpsLabel(text){return String(text??"").trim().toLocaleLowerCase("nl-NL");}
function v115OpsCompatibleColumn(source,target,columnId){
 const from=v113Column(source,columnId);if(!from)return null;
 const same=c=>c.type===from.type&&!!c.archived===!!from.archived;
 const names=v113AllDefinitions(target).filter(c=>same(c)&&v115OpsLabel(c.name)===v115OpsLabel(from.name));
 const destination=v113Column(target,columnId);const to=destination&&same(destination)?destination:names.length===1?names[0]:null;
 if(!to)return null;
 if(from.type==="choice"&&!!from.multiple!==!!to.multiple)return null;
 return {from,to};
}
function v115OpsConvertValue(from,to,value,target){
 if(["status","choice"].includes(from.type)){
  const list=v113ColumnOptions(from),options=v113ColumnOptions(to);
  const map=id=>{
   const original=list.find(o=>o.id===id);if(!original)throw Error("Oude keuze ontbreekt in kolom ‘"+from.name+"’.");
   const eligible=o=>!!o.archived===!!original.archived&&v115OpsLabel(o.label)===v115OpsLabel(original.label);
   const direct=options.find(o=>o.id===id&&eligible(o)),matches=options.filter(eligible),destination=direct||(matches.length===1?matches[0]:null);
   if(!destination)throw Error("Keuze ‘"+original.label+"’ ontbreekt in doelkolom ‘"+to.name+"’.");return destination.id;
  };
  value=Array.isArray(value)?value.map(map):map(value);
 }
 if(!v113ValidValue(to,value,target))throw Error("De waarde in ‘"+from.name+"’ past niet in de doelkolom.");
 return v115OpsClone(value);
}
function v115OpsTrashConflict(source,task,ids){
 // A deleted subtask must restore to its original root; hidden references in the trash must not become orphaned.
 for(const project of projects){for(const entry of Array.isArray(project.trash)?project.trash:[]){
  if(project===source&&entry.kind==="subitem"&&entry.taskId===task.id)return true;
  const root=entry.task||entry.node;if(!root)continue;
  for(const node of v115OpsNodes(root)){
   if(project===source&&planDependencies(node).some(id=>ids.has(id)))return true;
   if(v115OpsRelationValues(node).some(([,refs])=>refs.some(ref=>v115OpsRefTargets(ref,source,task,ids))))return true;
  }
 }}return false;
}
function v115OpsMovePlan(source,task,target,group,user=currentUser){
 const fail=reason=>({ok:false,reason});
 if(!v115OpsAllowed(source,task,user)||!target||!projects.includes(target)||!canSeeProject(target)||source===target)return fail("Kies een ander toegankelijk project.");
 if(source.workspaceId!==target.workspaceId)return fail("Verplaatsen kan alleen binnen dezelfde werkruimte; zo blijven de toegangsrechten gelijk.");
 if(!target.groups.includes(group))return fail("Kies een bestaande groep in het doelproject.");
 if(task.recurrence||task.recurrenceGeneratedId||task.recurrencePreviousId)return fail("Deze taak hoort bij een herhaalreeks. Verplaats de reeks niet naar een ander project; maak daar zo nodig een onafhankelijke kopie.");
 const nodes=v115OpsNodes(task),ids=new Set(nodes.map(n=>n.id)),patches=[];
 const add=(node,key,value)=>{const prev=node[key];if(JSON.stringify(prev)!==JSON.stringify(value))patches.push({node,key,prev,value,had:Object.hasOwn(node,key)});};
 const sourceRows=planEntries(source);
 if(nodes.some(node=>planDependencies(node).some(id=>!ids.has(id)))||sourceRows.some(row=>!ids.has(row.node.id)&&planDependencies(row.node).some(id=>ids.has(id))))return fail("Planning bevat afhankelijkheden met andere taken in het bronproject. Pas die koppelingen eerst bewust aan; onderlinge afhankelijkheden van subtaken blijven behouden.");
 if(planEntries(target).some(row=>ids.has(row.node.id)))return fail("Het doelproject bevat al een taak of subtaak met dezelfde ID.");
 // Custom statuses carry different IDs across boards. Match an unambiguous exact label, never silently change meaning.
 const fromSteps=stepOptions(source),toSteps=stepOptions(target);
 const statusMap=id=>{
  if(typeof id!=="string"||!id.startsWith("step-"))return id;
  const step=fromSteps.find(([key])=>key===id);if(!step)return null;
  const matches=toSteps.filter(([key,label])=>key.startsWith("step-")&&v115OpsLabel(label)===v115OpsLabel(step[1]));
  return matches.find(([key])=>key===id)?.[0]||(matches.length===1?matches[0][0]:null);
 };
 try{
  for(const node of nodes){
   for(const key of ["status","autoCompletedFrom","previousOpenStatus"]){const current=node[key];if(current===undefined)continue;const mapped=statusMap(current);if(mapped===null||!toSteps.some(([id])=>id===mapped))throw Error("Status ‘"+(fromSteps.find(([id])=>id===current)?.[1]||current)+"’ ontbreekt in het doelproject.");add(node,key,mapped);}
   if(node.customValues&&typeof node.customValues==="object"&&!Array.isArray(node.customValues)){
    const values=Object.create(null);
    for(const [key,value] of Object.entries(node.customValues)){
     const match=v115OpsCompatibleColumn(source,target,key);if(!match)throw Error("Maak eerst een passende kolom ‘"+(v113Column(source,key)?.name||"Oorspronkelijk veld")+"’ in het doelproject (zelfde naam, type en zichtbaarheid).");
     if(Object.hasOwn(values,match.to.id))throw Error("Meerdere bronkolommen wijzen naar dezelfde doelkolom.");
     let converted=v115OpsConvertValue(match.from,match.to,value,target);
     if(match.from.type==="relation"&&Array.isArray(converted))converted=converted.map(ref=>v115OpsRefTargets(ref,source,task,ids)?{...ref,projectId:target.id}:ref);
     values[match.to.id]=converted;
    }
    add(node,"customValues",values);
   }
  }
  const files=(task.attachments||[]).map(file=>{
   if(!file.columnId)return file;
   const match=v115OpsCompatibleColumn(source,target,file.columnId);
   if(!match||match.from.type!=="files"||match.to.type!=="files")throw Error("Maak eerst een passende bestanden­kolom ‘"+(v113Column(source,file.columnId)?.name||"Oorspronkelijke kolom")+"’ in het doelproject.");
   return match.to.id===file.columnId?file:{...file,columnId:match.to.id};
  });
  add(task,"attachments",files);
  // Keep incoming board relations pointing at the same IDs in their new project. Never edit inaccessible records.
  for(const other of projects){for(const root of other.tasks){if(root===task)continue;
   for(const node of v115OpsNodes(root)){
    const relevant=v115OpsRelationValues(node).filter(([,refs])=>refs.some(ref=>v115OpsRefTargets(ref,source,task,ids)));
    if(!relevant.length)continue;
    if(!canSeeProject(other))throw Error("Niet alle bestaande koppelingen kunnen veilig worden bijgewerkt. Verplaatsen is daarom geblokkeerd.");
    const values={...node.customValues};for(const [key,refs] of relevant)values[key]=refs.map(ref=>v115OpsRefTargets(ref,source,task,ids)?{...ref,projectId:target.id}:ref);
    add(node,"customValues",values);
   }
  }}
  if(v115OpsTrashConflict(source,task,ids))throw Error("Een herstelbare verwijderde taak heeft nog een koppeling met deze taak. Herstel die eerst zodat de koppeling behouden blijft.");
 }catch(error){return fail(error.message||"De taak past niet veilig in het doelproject.");}
 add(task,"group",group);
 return {ok:true,ids,patches};
}
function v115OpsApplyPatches(patches,forward){for(const p of patches){if(forward)p.node[p.key]=p.value;else if(!p.had)delete p.node[p.key];else p.node[p.key]=p.prev;}}
function v115OpsMove(source,task,target,group,user=currentUser){
 const plan=v115OpsMovePlan(source,task,target,group,user);if(!plan.ok)return plan;if(!canWriteProjects())return {ok:false,reason:"Herlaad dit tabblad; de gegevens zijn gewijzigd."};
 const fromBefore=source.tasks,toBefore=target.tasks,oldActivity=task.activity;
 source.tasks=fromBefore.filter(t=>t!==task);target.tasks=[...toBefore,task];v115OpsApplyPatches(plan.patches,true);v115OpsMoveHistory(task,source,target);
 const restoreActivity=old=>{if(old===undefined)delete task.activity;else task.activity=old;};
 let saved=false;v115OpsTransferContext={source,target,ids:plan.ids};try{saved=saveProjects();}finally{v115OpsTransferContext=null;}
 if(!saved){source.tasks=fromBefore;target.tasks=toBefore;v115OpsApplyPatches(plan.patches,false);restoreActivity(oldActivity);return {ok:false,reason:"Niet opgeslagen; bron en doel zijn ongewijzigd."};}
 const expected=projectReadSnapshot;
 return {ok:true,undo(){
  if(user!==currentUser||!canSeeProject(source)||!projects.includes(source)||!v115OpsAllowed(target,task,user)||projectReadSnapshot!==expected||JSON.stringify(projects)!==expected||!canWriteProjects())return false;
  const fromLive=source.tasks,toLive=target.tasks,activity=task.activity;
  source.tasks=fromBefore;target.tasks=toBefore;v115OpsApplyPatches(plan.patches,false);v115OpsMoveHistory(task,target,source);
  let undone=false;v115OpsTransferContext={source:target,target:source,ids:plan.ids};try{undone=saveProjects();}finally{v115OpsTransferContext=null;}
  if(!undone){source.tasks=fromLive;target.tasks=toLive;v115OpsApplyPatches(plan.patches,true);restoreActivity(activity);return false;}
  homeOpenBoard(source);return true;
 }};
}
function v115OpsCloseDrawer(){const drawer=document.getElementById("task-dialog");if(drawer.open)drawer.close();}
async function v115OpsDuplicateDialog(project,task,user){
 if(!v115OpsAllowed(project,task,user))return;
 if(!await confirmSite("Taak dupliceren?","Kopieert de taakstructuur, omschrijving, verantwoordelijkheden, datums, eigen veldwaarden en koppelingen. Alle statussen beginnen opnieuw op Te doen. Updates, bijlagen, historie, meldingen en herhaling worden niet gekopieerd.","Dupliceren"))return;
 const result=v115OpsDuplicate(project,task,user);if(!result)return;v115OpsCloseDrawer();collapsedGroups.delete(project.id+"|"+result.task.group);homeOpenBoard(project);flowToast("Taak gedupliceerd · "+result.task.name,result.undo);
}
function v115OpsMoveDialog(source,task,user=currentUser){
 if(!v115OpsAllowed(source,task,user))return;
 const dialog=siteDialog("Naar een ander project",task.name+" · Verplaats inclusief subtaken, updates, bestanden en bestaande IDs. Alleen binnen deze werkruimte.","↗");
 dialog.classList.add("v115-ops-dialog");const list=element("div","v115-ops-targets"),groupList=element("div","v115-ops-groups"),notice=element("p","v115-ops-notice"),search=element("input","v115-ops-search");search.type="search";search.placeholder="Zoek een project…";search.setAttribute("aria-label","Zoek doelproject");notice.setAttribute("aria-live","polite");
 let selected=null,group="";const footer=element("div","delete-confirm-footer"),submit=actionButton("Verplaatsen",()=>{if(!selected||!group)return;const result=v115OpsMove(source,task,selected,group,user);if(!result.ok){notice.textContent=result.reason;return;}dialog.close();v115OpsCloseDrawer();collapsedGroups.delete(selected.id+"|"+group);homeOpenBoard(selected);flowToast("Taak verplaatst naar "+selected.name+".",result.undo);},"primary");submit.disabled=true;
 const paintGroups=()=>{
  groupList.replaceChildren();if(!selected){submit.disabled=true;return;}
  groupList.appendChild(element("strong","v115-ops-label","Kies een groep"));
  for(const name of selected.groups){const b=actionButton(name,()=>{group=name;paintGroups();},"v115-ops-group"+(group===name?" selected":""));b.setAttribute("aria-pressed",String(group===name));groupList.appendChild(b);}
  const check=group?v115OpsMovePlan(source,task,selected,group,user):{ok:false,reason:"Kies een groep."};submit.disabled=!check.ok;notice.textContent=check.ok?"Koppelingen en veldwaarden zijn gecontroleerd. De taak verdwijnt uit het bronproject.":check.reason;
 };
 const paint=()=>{
  list.replaceChildren();if(user!==currentUser||!v115OpsAllowed(source,task,user)){dialog.close();return;}
  const matching=projects.filter(p=>p!==source&&p.workspaceId===source.workspaceId&&canSeeProject(p)&&v115OpsLabel(p.name).includes(v115OpsLabel(search.value)));
  if(!matching.length)list.append(element("p","muted","Geen andere projecten gevonden in deze werkruimte."));
  for(const p of matching){const b=actionButton("",()=>{selected=p;group=p.groups[0]||"";paint();paintGroups();},"v115-ops-target"+(p===selected?" selected":""));b.setAttribute("aria-pressed",String(p===selected));b.append(element("strong","",p.name),element("small","muted",p.groups.length+" groepen"));list.appendChild(b);}
 };
 footer.append(actionButton("Annuleren",()=>dialog.close()),submit);dialog.append(search,list,groupList,notice,footer);search.addEventListener("input",paint);dialog.addEventListener("close",()=>dialog.remove(),{once:true});paint();dialog.showModal();search.focus();
}
function flowTaskGroupDialog(project,task,user=currentUser){
 if(!v115OpsAllowed(project,task,user))return;
 const dialog=siteDialog("Naar een andere groep",task.name+" · Subitems, updates en bestanden gaan mee.","↕");
 const list=element("div","calm-menu");
 for(const group of project.groups.filter(g=>g!==task.group)){
  const b=actionButton(group,()=>{if(flowMoveTaskWithinProject(project,task,group,null,"after",user)){dialog.close();if(document.getElementById("task-dialog").open)renderDetail();}},"calm-menu-option");list.appendChild(b);
 }
 const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton("Annuleren",()=>dialog.close(),"small-button"));dialog.append(list,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function v115OpsMenu(project,task,user=currentUser){
 if(!v115OpsAllowed(project,task,user))return;const dialog=siteDialog("Taakopties",task.name,"⋯");dialog.classList.add("v115-ops-menu");
 const choices=element("div","workspace-menu-actions");const add=(label,help,callback)=>{const b=actionButton("",()=>{dialog.close();callback();},"workspace-menu-option v115-ops-menu-item");b.append(element("strong","",label),element("small","muted",help));choices.append(b);};
 add("Dupliceren","Maak een zelfstandige kopie als nieuwe taak.",()=>v115OpsDuplicateDialog(project,task,user));
 if(project.groups.length>1)add("Naar andere groep verplaatsen","Verplaats de volledige taak binnen dit project.",()=>flowTaskGroupDialog(project,task,user));
 add("Naar ander project verplaatsen","Behoud inhoud en koppelingen binnen dezelfde werkruimte.",()=>v115OpsMoveDialog(project,task,user));
 const del=actionButton("",()=>{dialog.close();if(v115OpsAllowed(project,task,user))v115DeleteTask(project,task);},"workspace-menu-option workspace-menu-danger v115-ops-menu-item");del.append(element("strong","","Naar prullenbak"),element("small","muted","Herstelbaar inclusief subtaken, updates en bestanden."));choices.append(del);
 const footer=element("div","delete-confirm-footer");footer.append(actionButton("Sluiten",()=>dialog.close()));dialog.append(choices,footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function v115OpsDetailMenu(project,task){
 const b=document.getElementById("v115-task-ops");if(!b)return;
 b.hidden=!v115OpsAllowed(project,task);b.v115OpsContext={project,task,user:currentUser};
 if(!b.v115OpsBound){b.v115OpsBound=true;b.addEventListener("click",()=>{const c=b.v115OpsContext;if(c&&!b.hidden)v115OpsMenu(c.project,c.task,c.user);});}
}
