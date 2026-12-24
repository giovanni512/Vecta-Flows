/* Vecta Flows 1.8 — persoonlijke werkvoorraad, slim zoeken, rapportage & taaklogboek.
   Dit bestand wordt vóór script.js geladen; de data blijft in dezelfde lokale opslag. */
let premiumMode = null;
let premiumWorkScope = "mine";
let premiumWorkFilter = "open";
let premiumWorkQuery = "";
let premiumHistoryBaseline = null;

const premiumPriority = {urgent:0,high:1,normal:2,low:3};
const premiumHistoryFields = {name:"Naam",owner:"Verantwoordelijke",status:"Status",priority:"Prioriteit",date:"Deadline",group:"Groep",archived:"Archief"};
function premiumSnapshot(t) {
  return Object.fromEntries(Object.keys(premiumHistoryFields).map(k=>[k,t[k]]));
}
function resetPremiumHistory(){
  premiumHistoryBaseline=new Map(projects.flatMap(p=>p.tasks.map(t=>[t.id,premiumSnapshot(t)])));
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
    const previous=premiumHistoryBaseline.get(t.id);
    const entries=[];
    if(!previous)entries.push({action:"Taak aangemaakt",from:"",to:t.name});
    else for(const [key,label] of Object.entries(premiumHistoryFields))if(previous[key]!==t[key])entries.push({action:label,from:premiumFieldValue(p,key,previous[key]),to:premiumFieldValue(p,key,t[key])});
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
  return (!owner||(owner==="$me"?t.owner===currentUser:owner==="$none"?!t.owner:t.owner===owner))&&(!status||t.status===status)&&(!priority||t.priority===priority);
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
  const w=getWorkspace();node.hidden=!w.id;if(!w.id)return;
  const count=premiumCounts(premiumRows(w));
  premiumMetricGrid(node,[["Open",count.open,"Actieve taken","neutral"],["Vandaag",count.today,"Deadline vandaag","amber"],["Te laat",count.late,"Aandacht vereist","red"],["Afgerond",count.total?Math.round(count.done/count.total*100)+"%":"—",count.done+" van "+count.total+" taken","green"]]);
}
function renderPremiumNavigation(){
  const mine=premiumRows().filter(({task})=>task.owner===currentUser&&task.status!=="done").length;
  document.getElementById("my-work-count").textContent=String(mine);
  for(const [id,mode] of [["my-work-nav","work"],["insights-nav","insights"]]){
    const nav=document.getElementById(id);nav.classList.toggle("active",premiumMode===mode);
    if(premiumMode===mode)nav.setAttribute("aria-current","page");else nav.removeAttribute("aria-current");
  }
  if(premiumMode){document.getElementById("home-nav").classList.remove("active");document.getElementById("home-nav").removeAttribute("aria-current");}
}
function showPremium(mode){
  premiumMode=mode;homeMode=false;editingHome=false;render();
}
function premiumHero(title,subtitle,tag){
  const hero=element("div","premium-hero");
  const copy=element("div");copy.append(element("p","premium-kicker",tag),element("h2","",title),element("p","",subtitle));hero.appendChild(copy);
  return hero;
}
function premiumTaskRow(row){
  const {project,task}=row;
  const container=element("div","premium-task-row");
  const done=task.status==="done";
  const complete=actionButton(done?"✓":"",()=>{
    if(!canSeeProject(project)||task.archived)return;
    const prev=task.status;task.status=done?"todo":"done";
    if(!saveProjects())task.status=prev;
    render();
  },"premium-check"+(done?" checked":""));
  complete.setAttribute("aria-label",(done?"Heropen ":"Rond af ")+task.name);
  const title=actionButton("",()=>homeOpenBoard(project,task),"premium-task-link");
  title.append(element("strong","",task.name),element("small","",workspaceName(project.workspaceId)+" / "+project.name+" / "+task.group));
  const owner=element("span","premium-row-owner",task.owner||"Niet toegewezen");
  const status=element("span","premium-status "+stepClass(task.status),stepOptions(project).find(([id])=>id===task.status)?.[1]||task.status);
  const due=deadlineInfo(task);
  const deadline=element("span","home-deadline home-deadline-"+due.type,task.date?new Date(task.date+"T12:00:00").toLocaleDateString("nl-NL",{day:"numeric",month:"short"})+" · "+due.label:"Geen deadline");
  container.append(complete,title,owner,status,deadline,actionButton("↗",()=>homeOpenBoard(project,task),"premium-open-task"));return container;
}
function renderPremiumWork(root){
  const rows=premiumRows().filter(({task})=>premiumWorkScope==="all"||task.owner===currentUser);
  const stats=premiumCounts(rows);
  const hero=premiumHero(premiumWorkScope==="all"?"Alle toegankelijke taken":"Jouw werk, zonder zoeken","Over projecten heen zie je direct wat nu aandacht verdient.","WORK CENTER");
  hero.appendChild(actionButton("+ Nieuwe taak",()=>openPremiumQuickAdd(),"premium-hero-button"));root.appendChild(hero);
  const metrics=element("div","premium-metrics");
  premiumMetricGrid(metrics,[["Open taken",stats.open,"Nog af te ronden","neutral"],["Vandaag",stats.today,"Deadline vandaag","amber"],["Te laat",stats.late,"Deadline verstreken","red"],["Afgerond",stats.done,"Binnen je selectie","green"]]);
  root.appendChild(metrics);
  const section=element("section","premium-surface");
  const toolbar=element("div","premium-list-toolbar");
  const label=element("div");label.append(element("h3","","Werkvoorraad"),element("p","muted","Alles op één plek, rechtstreeks te openen."));
  const controls=element("div","premium-list-controls");
  const scope=premiumSelect("premium-scope",[["mine","Mijn taken"],["all","Alle taken"]],premiumWorkScope);scope.addEventListener("change",()=>{premiumWorkScope=scope.value;renderPremiumPage();});
  const filter=premiumSelect("premium-work-filter",[["open","Open"],["today","Vandaag"],["late","Te laat"],["done","Afgerond"],["all","Alles"]],premiumWorkFilter);filter.addEventListener("change",()=>{premiumWorkFilter=filter.value;renderPremiumPage();});
  const query=element("input");query.type="search";query.placeholder="Filter taken...";query.value=premiumWorkQuery;query.setAttribute("aria-label","Filter werkvoorraad");
  controls.append(query,scope,filter);toolbar.append(label,controls);section.appendChild(toolbar);
  const list=element("div","premium-task-list");section.appendChild(list);root.appendChild(section);
  const paint=()=>{
    list.replaceChildren();const text=premiumWorkQuery.trim().toLowerCase();
    const filtered=rows.filter(({project,task})=>{
      const d=deadlineInfo(task);
      const filterOk=premiumWorkFilter==="all"||(premiumWorkFilter==="open"?task.status!=="done":premiumWorkFilter==="done"?task.status==="done":premiumWorkFilter==="today"?d.type==="today":d.type==="overdue");
      return filterOk&&[task.name,task.owner,task.group,project.name,workspaceName(project.workspaceId),...flattenSubitems(task).map(i=>i.name)].join(" ").toLowerCase().includes(text);
    });
    const ordered=sortPremiumTasks(filtered.map(r=>r.task),"deadline").map(t=>filtered.find(r=>r.task===t));
    const groups=[
      ["Te laat",r=>deadlineInfo(r.task).type==="overdue"],["Vandaag",r=>deadlineInfo(r.task).type==="today"],
      ["Komende 7 dagen",r=>deadlineInfo(r.task).type==="soon"],["Later",r=>deadlineInfo(r.task).type==="later"],
      ["Zonder deadline",r=>r.task.status!=="done"&&!r.task.date],["Afgerond",r=>r.task.status==="done"]];
    for(const [title,match] of groups){const group=ordered.filter(match);if(!group.length)continue;
      const heading=element("div","premium-list-group");heading.append(element("strong","",title),element("span","",String(group.length)));list.appendChild(heading);group.forEach(r=>list.appendChild(premiumTaskRow(r)));}
    if(!ordered.length)homeEmpty(list,"Geen taken in deze selectie.");
  };
  query.addEventListener("input",()=>{premiumWorkQuery=query.value;paint();});paint();
}
function renderPremiumInsights(root){
  const rows=premiumRows();const c=premiumCounts(rows);
  root.appendChild(premiumHero("Grip op de voortgang","Live uit toegankelijke projecten. Geen handmatige cijfers of dubbele administratie.","TEAM INTELLIGENCE"));
  const grid=element("div","premium-metrics");premiumMetricGrid(grid,[["Werkvoorraad",c.open,"Open taken","neutral"],["Geblokkeerd",c.blocked,"Vragen om een oplossing","amber"],["Te laat",c.late,"Deadline verstreken","red"],["Voltooid",c.total?Math.round(c.done/c.total*100)+"%":"—",c.done+" van "+c.total+" taken","green"]]);root.appendChild(grid);
  const split=element("div","premium-insights-grid");
  const work=element("section","premium-surface premium-insight-card");
  work.append(element("h3","","Werkdruk per collega"),element("p","muted","Open taken met daarbinnen verlopen deadlines. Dit is geen urenregistratie."));
  const allowedUsers=new Set(projects.filter(canSeeProject).flatMap(p=>workspaceAudience(workspaceForProject(p))));
  const owners=[...new Set([...demoUsers.filter(u=>allowedUsers.has(u)),...rows.map(r=>r.task.owner).filter(Boolean),""])];
  const counts=owners.map(name=>({name,rows:rows.filter(r=>r.task.owner===name&&r.task.status!=="done")}));
  const max=Math.max(1,...counts.map(x=>x.rows.length));
  counts.forEach(({name,rows:assigned})=>{
    const late=assigned.filter(r=>deadlineInfo(r.task).type==="overdue").length;
    const row=element("div","premium-workload-row");
    const top=element("div","premium-workload-label");top.append(element("span","person-avatar",initials(name)),element("strong","",name||"Niet toegewezen"),element("span","muted",assigned.length+" open"+(late?" / "+late+" te laat":"")));
    const track=element("div","premium-workload-track");const fill=element("div","premium-workload-fill");fill.style.width=(assigned.length/max*100)+"%";const urgent=element("span","premium-workload-late");urgent.style.width=(assigned.length?late/assigned.length*100:0)+"%";fill.appendChild(urgent);track.appendChild(fill);row.append(top,track);work.appendChild(row);
  });
  const projectsCard=element("section","premium-surface premium-insight-card");projectsCard.append(element("h3","","Projectgezondheid"),element("p","muted","Verlopen en geblokkeerde taken per zichtbaar project."));
  const ps=projects.filter(canSeeProject).map(project=>({project,c:premiumCounts(rows.filter(r=>r.project===project))})).sort((a,b)=>(b.c.late+b.c.blocked)-(a.c.late+a.c.blocked)||a.project.name.localeCompare(b.project.name));
  if(!ps.length)homeEmpty(projectsCard,"Nog geen toegankelijke projecten.");
  ps.forEach(({project,c:pc})=>{
    const row=actionButton("",()=>homeOpenBoard(project),"premium-health-row");
    const name=element("span","premium-health-name");name.append(element("strong","",project.name),element("small","",workspaceName(project.workspaceId)));const progress=element("span","premium-health-progress");const track=element("span","premium-workload-track");const fill=element("span","premium-workload-fill");fill.style.width=(pc.total?pc.done/pc.total*100:0)+"%";track.appendChild(fill);progress.append(track,element("small","",pc.done+"/"+pc.total+" afgerond"));const issue=element("span",pc.late||pc.blocked?"premium-issue":"premium-ok",pc.late||pc.blocked?pc.late+" te laat · "+pc.blocked+" vast":pc.total?"Op koers":"Geen taken");row.append(name,progress,issue);projectsCard.appendChild(row);
  });
  split.append(work,projectsCard);root.appendChild(split);
  const attention=element("section","premium-surface premium-insight-card");attention.append(element("h3","","Aandacht nodig"),element("p","muted","Alle open taken met een verstreken deadline of blokkade."));
  const urgent=rows.filter(r=>r.task.status!=="done"&&(r.task.status==="blocked"||deadlineInfo(r.task).type==="overdue"));
  if(!urgent.length)homeEmpty(attention,"Geen geblokkeerde of verlopen taken.");
  else urgent.slice(0,20).forEach(r=>attention.appendChild(premiumTaskRow(r)));
  if(urgent.length>20)attention.appendChild(actionButton("Bekijk alle taken",()=>{premiumWorkScope="all";premiumWorkFilter="open";showPremium("work");},"small-button"));
  root.appendChild(attention);
}
function renderPremiumPage(){
  if(!premiumMode)return;
  const label=premiumMode==="work"?"Mijn werk":"Teamoverzicht";
  document.getElementById("workspace-location").textContent=label;
  const title=document.getElementById("project-title");title.textContent=label;title.hidden=true;
  document.getElementById("project-subtitle").hidden=true;
  const root=document.getElementById("premium-page");root.replaceChildren();
  if(premiumMode==="work")renderPremiumWork(root);else renderPremiumInsights(root);
}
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
      if(match(t.name)||match(t.description)||match(t.owner)||match(t.group))add(t.archived?"Archieftaak":"Taak",t.name,path,()=>homeOpenBoard(p,t));
      for(const sub of flattenSubitems(t))if(match(sub.name))add("Subitem",sub.name,path+" / "+t.name,()=>{expandSubitemPath(t,sub.id);homeOpenBoard(p,t);});
    }
  }
  return found;
}
function renderPremiumSearch(){
  const q=document.getElementById("global-search-input").value;
  const list=document.getElementById("global-search-results");list.replaceChildren();
  if(!q.trim()){
    for(const [name,fn] of [["Mijn werk",()=>showPremium("work")],["Teamoverzicht",()=>showPremium("insights")],["Nieuwe taak",()=>openPremiumQuickAdd()]]){const btn=actionButton(name,()=>{document.getElementById("search-dialog").close();fn();},"premium-search-row premium-command");list.appendChild(btn);}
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
  const owner=premiumSelect("",[]);field("Verantwoordelijke",owner);
  const priority=premiumSelect("",priorityOptions,"normal");field("Prioriteit",priority);
  const date=element("input");date.type="date";field("Deadline",date);
  const description=element("textarea");description.maxLength=4000;description.placeholder="Optionele toelichting";field("Omschrijving",description);
  const refresh=()=>{
    const p=accessible.find(p=>p.id===project.value);
    fillPremiumSelect(group,p.groups.map(g=>[g,g]),group.value);
    fillPremiumSelect(owner,[["","Niet toegewezen"],...demoUsers.filter(u=>canAccessProjectAs(p,u)).map(u=>[u,u])],owner.value||currentUser);
  };project.addEventListener("change",refresh);refresh();
  const footer=element("div","delete-confirm-footer");const add=element("button","primary","Taak toevoegen");add.type="submit";footer.append(actionButton("Annuleren",()=>dialog.close(),"small-button"),add);form.appendChild(footer);dialog.appendChild(form);
  form.addEventListener("submit",e=>{
    e.preventDefault();const p=projects.find(p=>p.id===project.value&&canSeeProject(p));if(!p||!name.value.trim()||!p.groups.includes(group.value))return;
    const task={id:newId(),name:name.value.trim(),owner:demoUsers.includes(owner.value)&&canAccessProjectAs(p,owner.value)?owner.value:"",status:"todo",priority:priority.value,date:date.value,group:group.value,description:description.value,subitems:[],attachments:[],comments:[],archived:false};
    p.tasks.push(task);if(!saveProjects()){p.tasks.pop();return;}dialog.close();homeOpenBoard(p,task);
  });
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();name.focus();
}
function initPremium(){
  document.getElementById("my-work-nav").addEventListener("click",()=>showPremium("work"));
  document.getElementById("insights-nav").addEventListener("click",()=>showPremium("insights"));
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
