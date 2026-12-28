const demoUsers = ["Giovanni", "Eelko", "Rico", "Jan-Peter"];
const settingsKey = "vecta-flows-settings-v1";
const collapsedGroups = new Set();
const maxFileSize = 512 * 1024;
const maxAttachments = 1500 * 1024;
let currentUser = demoUsers[0];
let readNotifications = [];
let detailTaskId = null;
let detailTab = "overview";
let calendarMonth = new Date();
calendarMonth.setDate(1);
function element(tag, className = "", text = "") {
const node = document.createElement(tag);
if (className) node.className = className;
if (text) node.textContent = text;
return node;
}
function actionButton(text, handler, className = "small-button") {
const button = element("button", className, text);
button.type = "button";
button.addEventListener("click", handler);
return button;
}
function siteDialog(title, message, icon = "◉") {
const dialog = element("dialog", "delete-confirm-dialog site-dialog");
const heading = element("h2", "", title);
const text = element("p", "", message || "");
heading.id = "site-title-" + newId();
text.id = "site-message-" + newId();
dialog.setAttribute("aria-labelledby", heading.id);
if (message) dialog.setAttribute("aria-describedby", text.id);
const symbol = element("div", "delete-confirm-icon site-dialog-icon", icon);
symbol.setAttribute("aria-hidden", "true");
dialog.append(symbol,heading);
if (message) dialog.appendChild(text);
document.body.appendChild(dialog);
return dialog;
}
function confirmSite(title, message, acceptLabel = "Doorgaan", danger = false) {
return new Promise(resolve => {
const dialog = siteDialog(title, message, danger ? "!" : "◉");
if (danger) dialog.classList.add("site-dialog-danger");
const footer = element("div", "delete-confirm-footer");
let confirmed = false;
const cancel = actionButton("Annuleren", () => dialog.close(), "small-button");
cancel.autofocus = true;
const accept = actionButton(acceptLabel, () => {
confirmed = true;
dialog.close();
}, danger ? "delete-confirm-button" : "primary");
footer.append(cancel,accept);
dialog.appendChild(footer);
dialog.addEventListener("close",()=>{dialog.remove();resolve(confirmed);},{once:true});
dialog.showModal();
cancel.focus();
});
}
function confirmDelete(title,message) {
return confirmSite(title,message,"Definitief verwijderen",true);
}
function promptSite(title, value = "") {
return new Promise(resolve=>{
const dialog=siteDialog(title,"","✎");
const form=element("form","site-prompt-form");
const input=element("input");
input.value=value;
input.required=true;
input.maxLength=100;
input.placeholder="Voer een naam in...";
input.setAttribute("aria-label",title);
const footer=element("div","delete-confirm-footer");
const cancel=actionButton("Annuleren",()=>dialog.close(),"small-button");
const submit=element("button","primary",value?"Opslaan":"Toevoegen");
submit.type="submit";
footer.append(cancel,submit);form.append(input,footer);dialog.appendChild(form);
let result=null;
form.addEventListener("submit",e=>{e.preventDefault();if(!input.value.trim())return;result=input.value.trim();dialog.close();});
dialog.addEventListener("close",()=>{dialog.remove();resolve(result);},{once:true});
dialog.showModal();input.focus();input.select();
});
}
function showSiteNotice(message) {
const dialog=siteDialog("Even opletten",message,"!");
dialog.classList.add("site-dialog-danger");
const footer=element("div","delete-confirm-footer");
const ok=actionButton("Begrepen",()=>dialog.close(),"primary");
footer.appendChild(ok);dialog.appendChild(footer);
dialog.addEventListener("close",()=>dialog.remove(),{once:true});
dialog.showModal();ok.focus();
}
const maxSubitemDepth = 4;
function normalizeSubitems(parent) {
if (!Array.isArray(parent.subitems)) parent.subitems = [];
parent.subitems.forEach(item => {
if (typeof item.status !== "string") item.status = item.done ? "done" : "todo";
if (!Array.isArray(item.comments)) item.comments = [];
if(typeof item.date!=="string")item.date="";
if(v113HasExplicitOwners(item))normalizeTaskOwners(item);
item.done = item.status === "done";
normalizeSubitems(item);
});
}
function flattenSubitems(parent) {
const result = [];
const visit = node => (node.subitems || []).forEach(item => {
result.push(item);
visit(item);
});
visit(parent);
return result;
}
function expandSubitemPath(task, id) {
function find(parent) {
for (const item of parent.subitems || []) {
if (item.id === id || find(item)) {
expandedTasks.add(parent.id);
return true;
}
}
return false;
}
find(task);
}
function addSubitem(parent, rawName) {
const name = rawName.trim();
if (!name) return false;
if (!Array.isArray(parent.subitems)) parent.subitems = [];
const context=findNodeContext(parent),snapshot=context?treeStatusSnapshot(context.task):null;
parent.subitems.push({ id: newId(), name, status: "todo", done: false, date:"", comments: [], subitems: [] });
if(context)reconcileAncestors(context.project,context.task,parent,true);
if (!saveProjects()) { parent.subitems.pop();if(snapshot)restoreTreeStatus(snapshot); return false; }
expandedTasks.add(parent.id);
return true;
}
function prepareProjects(data) {
data.forEach(project => {
if (!Array.isArray(project.groups) || !project.groups.length) {
project.groups = ["Algemeen"];
}
if (!Array.isArray(project.steps)) project.steps = [];
if (!demoUsers.includes(project.owner)) project.owner = demoUsers[0];
if (project.visibility !== "private") project.visibility = "shared";
project.members = Array.isArray(project.members) ?
[...new Set(project.members.filter(name => demoUsers.includes(name) && name !== project.owner))] : [];
if (!project.stepLabels || typeof project.stepLabels !== "object") project.stepLabels = {};
if (!project.columnLabels || typeof project.columnLabels !== "object") project.columnLabels = {};
normalizeProjectCollaboration(project);
project.tasks.forEach(task => {
if (!project.groups.includes(task.group)) task.group = project.groups[0];
normalizeTaskOwners(task);
if (typeof task.description !== "string") task.description = "";
if (!Array.isArray(task.comments)) task.comments = [];
if (!Array.isArray(task.attachments)) task.attachments = [];
normalizeSubitems(task);
if (typeof task.archived !== "boolean") task.archived = false;
});
});
return data;
}
function selectGroups(select, project, selected) {
select.replaceChildren();
project.groups.forEach(group => {
const option = element("option", "", group);
option.value = group;
select.appendChild(option);
});
select.value = project.groups.includes(selected) ? selected : project.groups[0];
}
function renderGroupOptions() {
const select = document.getElementById("task-group");
selectGroups(select, getProject(), select.value);
}
async function addGroup() {
const project=getProject(),user=currentUser;if(!project)return;
const value = await promptSite("Naam van de nieuwe groep:");
const name = value?.trim();
if (!name||currentUser!==user||project!==getProject()||!canSeeProject(project)) return;
if (project.groups.some(group => group.toLowerCase() === name.toLowerCase())) {
showSiteNotice("Deze groep bestaat al.");
return;
}
project.groups.push(name);
if(!saveProjects()){project.groups.pop();return;}
render();
document.getElementById("task-group").value = name;
}
async function renameGroup(group) {
const project = getProject(),user=currentUser;if(!project?.groups.includes(group))return;
const next = (await promptSite("Nieuwe groepsnaam:", group))?.trim();
if (!next || next === group||currentUser!==user||project!==getProject()||!project.groups.includes(group)) return;
if (project.groups.some(name => name.toLowerCase() === next.toLowerCase())) {
showSiteNotice("Deze groepsnaam bestaat al.");
return;
}
const previous=project.groups;const beforeOwners=project.groupOwners;
project.groups=previous.map(name=>name===group?next:name);
project.groupOwners=Object.assign(Object.create(null),beforeOwners);
if(Object.hasOwn(project.groupOwners,group)){project.groupOwners[next]=project.groupOwners[group];delete project.groupOwners[group];}
const moved=project.tasks.filter(t=>t.group===group);moved.forEach(t=>{t.group=next;});
const oldRule=project.completionAutomation;if(oldRule?.group===group)project.completionAutomation={...oldRule,group:next};
if(!saveProjects()){project.groups=previous;project.groupOwners=beforeOwners;if(oldRule===undefined)delete project.completionAutomation;else project.completionAutomation=oldRule;moved.forEach(t=>{t.group=group;});return;}
collapsedGroups.delete(project.id+"|"+group);
render();
}
const tableColumns = [
["task", "Taak"], ["people", "Verantwoordelijke"], ["status", "Status"],
["priority", "Prioriteit"], ["deadline", "Deadline"], ["files", "Bestanden"],
["comments", "Opmerkingen"], ["actions", ""]
];
const groupColors = ["#187650", "#365f9a", "#b9812d", "#8667a8", "#48888c"];
async function renameColumn(key, defaultName) {
const project = getProject(),user=currentUser;if(!project)return;
const custom=v113Column(project,key);if(custom){v113ColumnEditor(project,custom);return;}
const next = (await promptSite("Nieuwe kolomtitel:", project.columnLabels[key] || defaultName))?.trim();
if (!next||currentUser!==user||project!==getProject()) return;
const old=project.columnLabels[key];project.columnLabels[key] = next.slice(0, 40);
if(!saveProjects()){if(old===undefined)delete project.columnLabels[key];else project.columnLabels[key]=old;return;}
renderTasks();
}
function createGroupTaskRow(group, color) {
const row = element("tr", "inline-add-row");
row.style.setProperty("--group-color", color);
const cell = element("td");
cell.colSpan = boardColumnCount();
const form = element("form", "inline-task-form");
const input = element("input");
input.placeholder = "+ Voeg taak toe aan " + group;
input.setAttribute("aria-label", "Nieuwe taak in " + group);
input.required = true;
const submit = element("button", "inline-submit", "Toevoegen");
submit.type = "submit";
form.append(input, submit);
form.addEventListener("submit", event => {
event.preventDefault();
addTaskToGroup(input.value, group);
});
cell.appendChild(form);
row.appendChild(cell);
return row;
}
function renderGroupedTable(tasks, addRow) {
const list = document.getElementById("task-list");
list.replaceChildren();
const project = getProject(),visibleColumns=visibleBoardColumns(),columnsByKey=new Map(v113ColumnDefinitions(project).map(c=>[c.id,c])),groups=new Map(project.groups.map(g=>[g,[]]));
for(const task of tasks)groups.get(task.group)?.push(task);
project.groups.forEach((group, index) => {
const members = groups.get(group)||[];
if (!members.length && activeView === "archive") return;
const noFilteredMembers=!members.length&&(document.getElementById("search").value.trim()||premiumHasFilters());
if(noFilteredMembers&&(!tasks.length||activeView==="archive"))return;
const color = groupColors[index % groupColors.length];
const key = project.id + "|" + group;
const collapsed = collapsedGroups.has(key);
const headingRow = element("tr", "group-heading");headingRow.dataset.groupName=group;
headingRow.style.setProperty("--group-color", color);
const cell = element("td");
cell.colSpan = boardColumnCount();
const header = element("div", "group-title");
if(activeView!=="archive"){
const desc={kind:"group",projectId:project.id,id:group};
header.appendChild(flowGrip(desc,"Groep "+group));
flowDropTarget(headingRow,desc);
}
const toggle = actionButton(collapsed ? "▸" : "▾", () => {
if (collapsedGroups.has(key)) collapsedGroups.delete(key);
else collapsedGroups.add(key);
renderTasks();
}, "group-toggle");
toggle.setAttribute("aria-expanded", String(!collapsed));
const label = activeView === "archive" ? element("span", "group-name", group)
: actionButton(group, () => renameGroup(group), "group-name");
label.title = group + " · Klik om de groep te hernoemen";
const subCount = members.reduce((sum, task) => sum + flattenSubitems(task).length, 0);
const groupCheck=bulkGroupCheckbox(project,group,members,collapsed);if(groupCheck)header.append(groupCheck);
header.append(toggle, label, element("span", "group-count",
members.length + " taken · " + subCount + " subitems"));
if(activeView!=="archive"){
header.appendChild(makeGroupPeople(project,group));
const gear=actionButton("⋯",()=>openGroupSettings(project,group),"group-settings-button");
gear.title="Groepsopties";gear.setAttribute("aria-label","Opties voor groep "+group);header.appendChild(gear);
}
cell.appendChild(header);
headingRow.appendChild(cell);
list.appendChild(headingRow);
if (collapsed||noFilteredMembers) return;
const columns = element("tr", "group-columns");
if(activeView!=="archive")flowDropTarget(columns,{kind:"group",projectId:project.id,id:group},false,true);
columns.style.setProperty("--group-color", color);
visibleColumns.forEach(([key, title]) => {
const col = element("th");
col.scope = "col";
const text = v113Column(project,key)?.name || project.columnLabels[key] || title;
if (text && activeView !== "archive") {
if(!["task","actions"].includes(key)){const desc={kind:"column",projectId:project.id,id:key};col.appendChild(flowGrip(desc,title,true));flowDropTarget(col,desc,true);}
const button = actionButton(text, () => renameColumn(key, title), "column-name");
button.title = "Klik om kolomtitel te wijzigen";
col.appendChild(button);
if(key!=="actions"){const menu=actionButton("⋯",()=>v114OpenColumnMenu(project,key,title),"v114-column-menu-button");menu.title="Kolomopties: "+text;menu.setAttribute("aria-label","Kolomopties: "+text);menu.setAttribute("aria-haspopup","dialog");col.appendChild(menu);}
} else col.textContent = text;
if(key==="actions"&&activeView!=="archive"){const plus=actionButton("+",()=>v114ColumnLibrary(project),"v114-add-column");plus.title="Kolom toevoegen";plus.setAttribute("aria-label","Kolom toevoegen aan "+project.name);col.appendChild(plus);}
if(activeView!=="archive")col.appendChild(makeColumnResize(key,text||"Acties"));
columns.appendChild(col);
});
list.appendChild(columns);
members.forEach(task => {
const rows = addRow(task);
(Array.isArray(rows) ? rows : [rows]).forEach(row => {
if(row.children.length===8&&row.v113Node){const cells=Array.from(row.children);row.replaceChildren(...visibleColumns.map(([key])=>{const custom=columnsByKey.get(key);return custom?v113ColumnCell(project,task,row.v113Node,custom):cells[tableColumns.findIndex(([k])=>k===key)];}));}
row.style.setProperty("--group-color", color);
// A main task dropped on nested rows moves into that group; nested reordering keeps its own handler.
if(activeView!=="archive"&&!row.classList.contains("main-task-row"))flowDropTarget(row,{kind:"group",projectId:project.id,id:group},false,true);
list.appendChild(row);
});
});
if (activeView !== "archive"){const add=createGroupTaskRow(group,color);flowDropTarget(add,{kind:"group",projectId:project.id,id:group},false,true);list.appendChild(add);}
const gap = element("tr", "group-gap");
if(activeView!=="archive")flowDropTarget(gap,{kind:"group",projectId:project.id,id:group},false,true);
const gapCell = element("td");
gapCell.colSpan = boardColumnCount();
gap.appendChild(gapCell);
list.appendChild(gap);
});
if (!tasks.length && (premiumHasFilters() || document.getElementById("search").value.trim())) {
const r=element("tr");const td=element("td","premium-no-matches","Geen taken gevonden met deze filters.");td.colSpan=boardColumnCount();r.appendChild(td);list.appendChild(r);
}
if (activeView !== "archive") {
const row = element("tr", "new-group-row");
const cell = element("td");
cell.colSpan = boardColumnCount();
cell.appendChild(actionButton("+ Nieuwe groep", addGroup, "new-group-inline"));
row.appendChild(cell);
list.appendChild(row);
}
v115ApplyPinnedCells();
}
function taskDetailButton(task) {
return actionButton("↗ Details", () => openTask(task.id), "detail-link");
}
const workspaceKey = "vecta-flows-workspaces-v1";
let workspaceReadSnapshot=localStorage.getItem(workspaceKey);
const standardWorkspace = { id:"ws-standard", name:"Algemene werkruimte", owner:demoUsers[0], visibility:"shared", members:[] };
let workspaces=[{...standardWorkspace}];
let activeWorkspaceId=standardWorkspace.id;
const expandedWorkspaces=new Set([standardWorkspace.id]);
function cleanWorkspaceState(state){
const valid=[];const ids=new Set(),names=new Set();
for(const item of Array.isArray(state?.workspaces)?state.workspaces:[]){
if(!item||typeof item.id!=="string"||!item.id||typeof item.name!=="string"||!item.name.trim()||ids.has(item.id)||names.has(item.name.trim().toLowerCase()))continue;
ids.add(item.id);names.add(item.name.trim().toLowerCase());
const owner=demoUsers.includes(item.owner)?item.owner:demoUsers[0];
valid.push({id:item.id,name:item.name.trim(),owner,visibility:item.visibility==="private"?"private":"shared",members:[...new Set((Array.isArray(item.members)?item.members:[]).filter(u=>demoUsers.includes(u)&&u!==owner))]});
}
return {workspaces:valid.length?valid:[{...standardWorkspace}],activeWorkspaceId:state?.activeWorkspaceId,activeProjectId:state?.activeProjectId,permissionsVersion:state?.permissionsVersion};
}
function workspaceForProject(project){return workspaces.find(w=>w.id===project.workspaceId);}
function canAccessWorkspaceAs(w,user){return !!w&&(w.visibility!=="private"||w.owner===user||w.members.includes(user));}
function canSeeWorkspace(w){return canAccessWorkspaceAs(w,currentUser);}
function canAccessProjectAs(project,user){const w=workspaceForProject(project);return canAccessWorkspaceAs(w,user);}
function canSeeProject(project){return canAccessProjectAs(project,currentUser);}
function allowedMentions(project,text){return getMentions(text).filter(user=>canAccessProjectAs(project,user));}
function workspaceAudience(w){return demoUsers.filter(u=>canAccessWorkspaceAs(w,u));}
function uniqueWorkspaceName(base){
let name=base,n=2;while(workspaces.some(w=>w.name.toLowerCase()===name.toLowerCase()))name=base+" "+n++;
return name;
}
function migrateWorkspaceRights(){
let changed=false;
const existing=[...workspaces];
existing.forEach(w=>{
const boards=projects.filter(p=>p.workspaceId===w.id);
const groups=new Map();
for(const p of boards.filter(p=>p.visibility==="private")){
const members=[...new Set(p.members||[])].sort();
const key=JSON.stringify([p.owner,members]);
if(!groups.has(key))groups.set(key,{owner:p.owner,members,boards:[]});
groups.get(key).boards.push(p);
}
const only=groups.size===1?[...groups.values()][0]:null;
if(only&&only.boards.length===boards.length){
w.visibility="private";w.owner=only.owner;w.members=only.members;
}else if(groups.size){
for(const group of groups.values()){
const next={id:"ws-"+newId(),name:uniqueWorkspaceName(w.name+" · Privé "+group.owner),owner:group.owner,visibility:"private",members:group.members};
workspaces.push(next);group.boards.forEach(p=>{p.workspaceId=next.id;changed=true;});
}
}
});
return changed;
}
function loadWorkspaceState(state,persist=true){
const result=cleanWorkspaceState(state);workspaces=result.workspaces;
let changed=false;
projects.forEach(p=>{
if(workspaces.some(w=>w.id===p.workspaceId))return;
if(result.permissionsVersion===2){
const fallback={id:"ws-"+newId(),name:uniqueWorkspaceName("Hersteld · "+p.name.slice(0,40)),visibility:"private",owner:p.owner,members:[]};
workspaces.push(fallback);p.workspaceId=fallback.id;
}else p.workspaceId=workspaces[0].id;
changed=true;
});
if(result.permissionsVersion!==2)changed=migrateWorkspaceRights()||changed;
const previousProject=projects.find(p=>p.id===result.activeProjectId&&canSeeProject(p));
activeWorkspaceId=workspaces.some(w=>w.id===result.activeWorkspaceId&&canSeeWorkspace(w))?result.activeWorkspaceId:workspaces.find(canSeeWorkspace)?.id||null;
if(previousProject&&result.permissionsVersion!==2)activeWorkspaceId=previousProject.workspaceId;
activeProjectId=previousProject?.workspaceId===activeWorkspaceId?previousProject.id:projects.find(p=>p.workspaceId===activeWorkspaceId&&canSeeProject(p))?.id||null;
expandedWorkspaces.clear();if(activeWorkspaceId)expandedWorkspaces.add(activeWorkspaceId);
if(changed&&persist)saveProjects();
}
function workspaceState(){return {permissionsVersion:2,workspaces,activeWorkspaceId,activeProjectId,expandedIds:[...expandedWorkspaces]};}
function saveWorkspaceState(){
try{const next=JSON.stringify(workspaceState());if(localStorage.getItem(workspaceKey)!==workspaceReadSnapshot){if(next!==workspaceReadSnapshot)warnStale();return false;}if(next===workspaceReadSnapshot)return true;localStorage.setItem(workspaceKey,next);workspaceReadSnapshot=next;return true;}
catch{showSiteNotice("Werkruimte-instellingen konden niet worden opgeslagen.");return false;}
}
function ensureAccessibleProject(){
if(!workspaces.some(w=>w.id===activeWorkspaceId&&canSeeWorkspace(w))){
activeWorkspaceId=workspaces.find(canSeeWorkspace)?.id||null;
activeProjectId=null;workspaceOpenProjectId=null;
if(!activeWorkspaceId)homeMode=true;
}
const visible=projects.filter(p=>p.workspaceId===activeWorkspaceId&&canSeeProject(p));
if(!visible.some(p=>p.id===activeProjectId))activeProjectId=visible[0]?.id||null;
}
function renderPrivacy(project){
if(!project)return;
const remove=document.getElementById("delete-project");
remove.disabled=project.owner!==currentUser;
remove.title=remove.disabled?"Alleen de eigenaar kan dit project verwijderen":"Project verwijderen";
}
function workspaceAccessDialog(workspace=null){
if(workspace&&(!canSeeWorkspace(workspace)||workspace.owner!==currentUser)){showSiteNotice("Alleen de eigenaar van de werkruimte kan de toegang wijzigen.");return;}
const existing=!!workspace,owner=existing?workspace.owner:currentUser;
const dialog=siteDialog(existing?"Toegang · "+workspace.name:"Nieuwe werkruimte","Alle projecten en taken erven deze toegang.","▦");
const form=element("form","site-prompt-form workspace-access-form");
const name=element("input");name.required=true;name.maxLength=80;name.value=workspace?.name||"";name.placeholder="Naam werkruimte";name.setAttribute("aria-label","Naam werkruimte");
if(!existing)form.appendChild(name);
const label=element("label","workspace-access-label","Zichtbaarheid");
const mode=element("select");
for(const [id,title] of [["shared","Gedeeld · alle gebruikers"],["private","Privé · geselecteerde gebruikers"]]){
const opt=element("option","",title);opt.value=id;mode.appendChild(opt);
}
mode.value=workspace?.visibility||"shared";label.appendChild(mode);form.appendChild(label);
const members=element("div","share-members");
const checks=[];
demoUsers.filter(u=>u!==owner).forEach(u=>{
const row=element("label","share-member");const cb=element("input");cb.type="checkbox";cb.value=u;cb.checked=workspace?.members.includes(u)||false;
row.append(element("span","person-avatar",u.slice(0,2).toUpperCase()),element("span","share-name",u),cb);members.appendChild(row);checks.push(cb);
});
members.hidden=mode.value!=="private";mode.addEventListener("change",()=>{members.hidden=mode.value!=="private";});
form.append(element("p","muted","Eigenaar: "+owner),members,element("p","muted","Dit is een lokale demonstratie van toegang, geen echte online beveiliging."));
const footer=element("div","delete-confirm-footer");const cancel=actionButton("Annuleren",()=>dialog.close(),"small-button");
const submit=element("button","primary",existing?"Toegang opslaan":"Werkruimte maken");submit.type="submit";footer.append(cancel,submit);form.appendChild(footer);dialog.appendChild(form);
form.addEventListener("submit",async e=>{
e.preventDefault();
const next={id:workspace?.id||"ws-"+newId(),name:existing?workspace.name:name.value.trim(),owner,visibility:mode.value==="private"?"private":"shared",members:checks.filter(c=>c.checked).map(c=>c.value)};
if(!next.name)return;
if(!existing&&workspaces.some(w=>w.name.toLowerCase()===next.name.toLowerCase())){showSiteNotice("Deze werkruimte bestaat al.");return;}
if(existing){
const old=workspaceAudience(workspace);const added=workspaceAudience(next).filter(u=>!old.includes(u));
if(added.length&&!await confirmSite("Toegang uitbreiden?","Ook "+added.join(", ")+" krijgen toegang tot alle projecten in deze werkruimte.","Toegang geven"))return;
const before={...workspace};Object.assign(workspace,next);
if(!saveWorkspaceState()){Object.assign(workspace,before);return;}
dialog.close();render();
}else{
workspaces.push(next);
if(!saveWorkspaceState()){workspaces.pop();return;}
dialog.close();switchWorkspace(next.id);
}
});
dialog.addEventListener("close",()=>dialog.remove(),{once:true});
dialog.showModal();if(!existing)name.focus();
}
function getWorkspace(){return workspaces.find(w=>w.id===activeWorkspaceId&&canSeeWorkspace(w))||workspaces.find(canSeeWorkspace)||{id:null,name:"Geen werkruimtes",visibility:"private",members:[],owner:currentUser};}
function workspaceName(id){return workspaces.find(w=>w.id===id&&canSeeWorkspace(w))?.name||"Werkruimte";}
function resetWorkspaceFilters() {
activeView = "table";
resetPremiumFilters();
closeBoardFilters();
document.getElementById("search").value = "";
document.getElementById("deadline-filter").value = "all";
}
function switchWorkspace(id) {
if (!workspaces.some(workspace => workspace.id === id && canSeeWorkspace(workspace))) return;
closeMobileNavigation();
homeMode = false;
premiumMode = null;
editingHome = false;
workspaceOpenProjectId = null;
workspaceProjectQuery = "";
document.getElementById("workspace-project-search").value = "";
activeWorkspaceId = id;
expandedWorkspaces.clear();
expandedWorkspaces.add(id);
expandNavWorkspace(id);
activeProjectId = projects.find(project => project.workspaceId === id && canSeeProject(project))?.id || null;
resetWorkspaceFilters();
render();
}
function createWorkspace(){workspaceAccessDialog();}
async function renameWorkspace(id = activeWorkspaceId) {
const workspace = workspaces.find(w=>w.id===id),user=currentUser;
if (!workspace||workspace.owner!==currentUser) return;
const name = (await promptSite("Nieuwe naam:", workspace.name))?.trim();
if (!name || name === workspace.name ||currentUser!==user||!workspaces.includes(workspace)||workspace.owner!==user) return;
if (workspaces.some(w => w.id !== workspace.id && w.name.toLowerCase() === name.toLowerCase())) {
showSiteNotice("Deze werkruimtenaam bestaat al.");
return;
}
const old=workspace.name;workspace.name = name.slice(0, 80);
if(!saveWorkspaceState()){workspace.name=old;return;}
render();
}
async function renameProject() {
const project = getProject(),user=currentUser;
if (!project) return;
const name = (await promptSite("Nieuwe projectnaam:", project.name))?.trim();
if (!name||currentUser!==user||project!==getProject()) return;
const old=project.name;project.name = name.slice(0, 100);
if(!saveProjects()){project.name=old;return;}
render();
}
async function deleteProject() {
const project = getProject(),user=currentUser;
if (!project || project.owner !== user) return;
const taskCount = project.tasks.length;
const message = 'Project "' + project.name + '" verwijderen? ' +
taskCount + ' taken, inclusief subitems, opmerkingen, archief, bestanden en prullenbak, worden definitief verwijderd. ' +
'Maak zo nodig eerst een back-up.';
if (!await confirmDelete("Project verwijderen?", message)||currentUser!==user||!projects.includes(project)||!canSeeProject(project)||project.owner!==user) return;
const previous = projects;
projects = projects.filter(item => item.id !== project.id);
if (!saveProjects()) {
projects = previous;
return;
}
closeProjectSettings();
activeProjectId = null;
workspaceOpenProjectId = null;
expandedTasks.clear();
expandedSubComments.clear();
collapsedGroups.clear();
detailTaskId = null;
resetWorkspaceFilters();
ensureAccessibleProject();
render();
}
async function deleteWorkspace(id = activeWorkspaceId) {
const workspace = workspaces.find(w=>w.id===id),user=currentUser;
if (!workspace||workspace.owner!==currentUser) return;
if (projects.some(project => project.workspaceId === workspace.id)) {
showSiteNotice("Verplaats of verwijder eerst alle projecten in deze werkruimte. Een werkruimte met borden kan niet worden verwijderd.");
return;
}
if (workspaces.length <= 1) {
showSiteNotice("Vecta Flows heeft altijd minimaal één werkruimte nodig. Maak eerst een nieuwe werkruimte aan of wijzig de naam van deze.");
return;
}
if (!await confirmDelete("Werkruimte verwijderen?", "De lege werkruimte ‘" + workspace.name + "’ wordt definitief verwijderd.")||currentUser!==user||!workspaces.includes(workspace)||workspace.owner!==user||workspaces.length<=1||projects.some(p=>p.workspaceId===workspace.id)) return;
const previous = workspaceState();
workspaces = workspaces.filter(item => item.id !== workspace.id);
expandedWorkspaces.delete(workspace.id);
if (activeWorkspaceId === workspace.id) {
activeWorkspaceId = workspaces.find(canSeeWorkspace)?.id||null;
workspaceOpenProjectId = null;
workspaceProjectQuery = "";
document.getElementById("workspace-project-search").value = "";
expandedWorkspaces.clear();
expandedWorkspaces.add(activeWorkspaceId);
activeProjectId = projects.find(project => project.workspaceId === activeWorkspaceId && canSeeProject(project))?.id || null;
}
if (!saveWorkspaceState()) {
workspaces = previous.workspaces;
activeWorkspaceId = previous.activeWorkspaceId;
activeProjectId = previous.activeProjectId;
expandedWorkspaces.clear();
previous.expandedIds.forEach(id => expandedWorkspaces.add(id));
return;
}
resetWorkspaceFilters();
render();
}
async function moveProject(id) {
const project = getProject(),user=currentUser;
if (!project || !id || id === project.workspaceId ||
!workspaces.some(workspace=>workspace.id===id&&canSeeWorkspace(workspace)))return;
const target=workspaces.find(w=>w.id===id);
const added=workspaceAudience(target).filter(u=>!canAccessProjectAs(project,u));
if(added.length&&!await confirmSite("Project verplaatsen?","Ook "+added.join(", ")+" krijgen in de nieuwe werkruimte toegang tot dit project.","Verplaatsen")){render();return;}
if(currentUser!==user||project!==getProject()||!workspaces.includes(target)||!canSeeWorkspace(target))return;
const previous = project.workspaceId;
project.workspaceId = id;
if (!saveProjects()) {
project.workspaceId = previous;
render();
return;
}
closeProjectSettings();
activeWorkspaceId = id;
expandedWorkspaces.clear();
expandedWorkspaces.add(id);
activeProjectId = project.id;
workspaceOpenProjectId = project.id;
workspaceProjectQuery = "";
document.getElementById("workspace-project-search").value = "";
resetWorkspaceFilters();
render();
}
function renderWorkspaces() {
const move = document.getElementById("move-project");
move.replaceChildren();
const placeholder = element("option", "", "Verplaats project naar...");
placeholder.value = "";
move.appendChild(placeholder);
workspaces.forEach(workspace => {
if (workspace.id !== activeWorkspaceId && canSeeWorkspace(workspace)) {
const other = element("option", "", workspace.name);
other.value = workspace.id;
move.appendChild(other);
}
});
move.value = "";
move.disabled = workspaces.filter(canSeeWorkspace).length < 2;
document.getElementById("workspace-location").textContent = "Werkruimte";
}
function initWorkspaces() {
let state;
try { state = JSON.parse(localStorage.getItem(workspaceKey)); }
catch { state = null; }
loadWorkspaceState(state);
document.getElementById("new-workspace").addEventListener("click", createWorkspace);
document.getElementById("rename-project").addEventListener("click", renameProject);
document.getElementById("delete-project").addEventListener("click", deleteProject);
document.getElementById("move-project").addEventListener("change", event => moveProject(event.target.value));
document.getElementById("empty-new-project").addEventListener("click", () => document.getElementById("new-project").click());
}
function stepOptions(project) {
const custom = project.steps.map(step => [step.id, step.label]);
const options = [statusOptions[0], statusOptions[1], ...custom, statusOptions[2], statusOptions[3]];
return options.map(([id, label]) => [id, typeof project.stepLabels[id] === "string" ? project.stepLabels[id] : label]);
}
async function renameStep(id, label) {
const project = getProject(),user=currentUser;if(!project)return;
const next = (await promptSite("Nieuwe naam voor deze processtap:", label))?.trim();
if (!next||currentUser!==user||project!==getProject()||!stepOptions(project).some(([step])=>step===id)) return;
if (stepOptions(project).some(([other, name]) => other !== id && name.toLowerCase() === next.toLowerCase())) {
showSiteNotice("Deze stap bestaat al.");
return;
}
const old=project.stepLabels[id];project.stepLabels[id] = next.slice(0, 60);
if(!saveProjects()){if(old===undefined)delete project.stepLabels[id];else project.stepLabels[id]=old;return;}
render();
}
function addStep() {
openStepManager(getProject());
}
function stepClass(value) {
return ["todo", "working", "done", "blocked"].includes(value) ? value : "custom-step";
}
function dateKey(date) {
return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") +
"-" + String(date.getDate()).padStart(2, "0");
}
function renderCalendar(tasks) {
document.getElementById("calendar-title").textContent =
calendarMonth.toLocaleDateString("nl-NL", { month: "long", year: "numeric" });
const grid = document.getElementById("calendar-grid");
grid.replaceChildren();
["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"].forEach(day => {
grid.appendChild(element("div", "calendar-weekday", day));
});
const first = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
first.setDate(1 - (first.getDay() + 6) % 7);
const today = dateKey(new Date());
for (let i = 0; i < 42; i++) {
const day = new Date(first);
day.setDate(first.getDate() + i);
const cell = element("div", "calendar-day");
if (day.getMonth() !== calendarMonth.getMonth()) cell.classList.add("outside");
if (dateKey(day) === today) cell.classList.add("current");
cell.appendChild(element("span", "calendar-number", String(day.getDate())));
tasks.forEach(task=>{
  const key=dateKey(day),filter=document.getElementById("deadline-filter").value;
  if(task.date===key&&deadlineMatches(task,filter)&&v113OwnerNodeMatches(task,task))cell.appendChild(actionButton(task.name,()=>openTask(task.id),"calendar-task "+deadlineInfo(task).type));
  flattenSubitems(task).filter(item=>item.date===key&&deadlineMatches(item,filter)&&v113OwnerNodeMatches(task,item)).forEach(item=>{const b=actionButton("↳ "+item.name,()=>openSubitem(task,item),"calendar-task calendar-subitem "+deadlineInfo(item).type);b.title=task.name+" / "+item.name;cell.appendChild(b);});
});
grid.appendChild(cell);
}
}
function getMentions(text) {
const found = text.match(/@[\p{L}\p{N}_-]+/gu) || [];
return demoUsers.filter(user =>
found.some(word => word.slice(1).toLowerCase() === user.toLowerCase()));
}
function appendMentions(container, text) {
const parts = text.split(/(@[\p{L}\p{N}_-]+)/gu);
parts.forEach(part => {
if (part.startsWith("@") && getMentions(part).length) {
container.appendChild(element("span", "mention", part.slice(1)));
} else {
container.appendChild(document.createTextNode(part));
}
});
}
function dateTime(iso) {
const date = new Date(iso);
return Number.isNaN(date.getTime()) ? "Onbekende datum" :
date.toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Amsterdam" });
}
function findTask(id) {
for (const project of projects) {
if (!canSeeProject(project)) continue;
const task = project.tasks.find(item => item.id === id);
if (task) return { project, task };
}
return null;
}
function openTask(id, section = "overview") {
const result = findTask(id);
if (!result) return;
detailTaskId = id;
detailTab = section;
renderDetail();
document.getElementById("detail-content").scrollTop=0;
const dialog = document.getElementById("task-dialog");
if (!dialog.open) dialog.showModal();
}
function detailSection(title) {
const section = element("section", "detail-section");
section.appendChild(element("h3", "", title));
return section;
}
function renderDetail() {
const result = findTask(detailTaskId);
if (!result) return;
const { project, task } = result;
document.getElementById("detail-title").textContent = task.name;
v115OpsDetailMenu(project,task);
document.getElementById("detail-path").textContent=project.name+" / "+task.group+(task.archived?" · Archief":"");
const content = document.getElementById("detail-content");
const oldScroll=content.scrollTop||0;content.replaceChildren();
const info = detailSection("Taakinformatie");
info.classList.add("detail-overview");
const properties=element("div","detail-properties");
const label = element("label", "", "Groep");
const groups = element("select");
selectGroups(groups, project, task.group);
groups.disabled = task.archived;
groups.addEventListener("change", () => {
const old=task.group;if(task.archived||!project.tasks.includes(task)||!canSeeProject(project)||!project.groups.includes(groups.value)){groups.value=old;syncVectaChoices();return;}
task.group=groups.value;if(!saveProjects()){task.group=old;groups.value=old;syncVectaChoices();return;}
render();
});
label.appendChild(groups);
properties.appendChild(label);
const ownerLabel = element("label", "", "Verantwoordelijken");
const ownerSelect = makeOwnerSelect(task);
ownerSelect.addEventListener("change", renderTasks);
ownerLabel.appendChild(ownerSelect);
properties.appendChild(ownerLabel);
info.appendChild(properties);
info.appendChild(premiumDetailFields(project, task));
const notesLabel = element("label", "", "Omschrijving");
const description = element("textarea");
description.placeholder = "Beschrijf de taak...";
description.value = task.description;
description.disabled = task.archived;
description.addEventListener("change", () => {
const old=task.description;if(task.archived||!project.tasks.includes(task)||!canSeeProject(project)){description.value=old;return;}
task.description=description.value;if(!saveProjects()){task.description=old;description.value=old;}
});
notesLabel.appendChild(description);
notesLabel.classList.add("flows-task-description");info.appendChild(notesLabel);
const planning=planSummary(project,task);planning.appendChild(v115RecurrenceControl(project,task));info.appendChild(planning);info.appendChild(v113DetailFields(project,task));
if(!task.archived)wireFileDrop(info,task);
const subitems=detailSection("Subtaken");
subitems.classList.add("detail-subtasks");
const subtasks=flattenSubitems(task),done=subtasks.filter(s=>s.status==="done").length;
const progress=element("div","detail-subtask-progress");progress.append(element("strong","",done+" van "+subtasks.length+" afgerond"));
const track=element("div","detail-subtask-track"),bar=element("span");bar.style.width=(subtasks.length?Math.round(done/subtasks.length*100):0)+"%";track.append(bar);progress.append(track);subitems.append(progress);
const subtree=makeSubitems(task,task.archived,task,0,true);subtree.open=true;subtree.classList.add("detail-root-subtasks");subitems.append(subtree);
content.appendChild(info);content.appendChild(subitems);
const files = detailSection("Bestanden (" + task.attachments.length + ")");
if(!task.attachments.length)files.appendChild(element("p", "muted", "Nog geen bestanden toegevoegd."));
task.attachments.forEach(file => {
const box = element("div", "file-card");box.dataset.fileId=file.id;
box.appendChild(element("div", "file-name", file.name));
const locationLabel=v114AttachmentLocation(project,task,file);if(locationLabel)box.appendChild(element("small","v114-attachment-origin",locationLabel));
box.appendChild(element("p", "file-meta",
Math.ceil(file.size / 1024) + " KB · " + file.author + " · " + dateTime(file.createdAt)));
const controls = element("div", "file-actions");
if (["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"].includes(file.type)) {
controls.appendChild(actionButton("Bekijken", () => viewAttachment(file)));
}
controls.appendChild(actionButton("Downloaden", () => downloadAttachment(file)));
if (!task.archived) {
controls.appendChild(actionButton("Verwijderen", async () => {
if (!await confirmDelete("Bestand verwijderen?", "‘" + file.name + "’ wordt definitief verwijderd.")) return;
const old = task.attachments;
task.attachments = old.filter(item => item.id !== file.id);
if (!saveProjects()) task.attachments = old;
renderDetail();renderTasks();
}));
}
box.appendChild(controls);
files.appendChild(box);
});
if (!task.archived) {
files.appendChild(createUploadDropzone(task));
}
content.appendChild(files);
const comments = detailSection("Updates (" + task.comments.length + ")");comments.classList.add("task-updates-section");
if(!task.comments.length)comments.appendChild(element("p","muted","Nog geen updates. Plaats de eerste opmerking."));
[...task.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach(comment => {
const box = element("article", "comment-card");box.dataset.commentId=comment.id;
const meta = element("div", "comment-meta");
meta.append(element("strong", "", comment.author), element("time", "", dateTime(comment.createdAt)));
const text = element("p", "comment-text");
appendMentions(text, comment.text);
box.append(meta, text);
comments.appendChild(box);
});
if (!task.archived) {
const form = element("form");
const message = element("textarea");
message.placeholder = "Typ een update of @naam...";
message.required = true;
message.maxLength = 4000;
const submit = element("button", "primary", "Opmerking plaatsen");
submit.type = "submit";
form.append(element("p", "muted", "Plaatsen als " + currentUser + (workspaceForProject(project)?.visibility === "private" ? " · Privéwerkruimte (demo)" : "")), mentionComposer(message,project), submit);
form.addEventListener("submit", event => {
event.preventDefault();
const text = message.value.trim();
if (!text) return;
task.comments.push({
id: newId(), author: currentUser, createdAt: new Date().toISOString(),
text, mentions: allowedMentions(project, text)
});
if (!saveProjects()) {
task.comments.pop();
return;
}
renderDetail();
renderTasks();
renderNotifications();
});
comments.appendChild(form);
}
content.appendChild(comments);
const activity=premiumActivity(task);content.appendChild(activity);
setupDetailTabs([["overview","Overzicht",info],["subtasks","Subtaken",subitems,subtasks.length],["updates","Updates",comments,task.comments.length],["files","Bestanden",files,task.attachments.length],["activity","Activiteit",activity]]);
content.scrollTop=oldScroll;syncVectaChoices();
}
function totalFileBytes() {
return projects.reduce((total, project) => total + v115TrashFileBytes(project) + project.tasks.reduce(
(sub, task) => sub + task.attachments.reduce((sum, file) => sum + file.size, 0), 0), 0);
}
async function attachFile(task, file, location = null) {
const initial=findTask(task.id);if(!initial||initial.task!==task||task.archived||!v114FileLocationAllowed(initial.project,task,location)||!file||typeof file.name!=="string"||!Number.isFinite(file.size)||file.size<0)return false;
if (file.size > maxFileSize || totalFileBytes() + file.size > maxAttachments) {
showSiteNotice("Dit bestand is te groot voor de lokale proefversie. Maximaal 512 KB per bestand en ongeveer 1,5 MB totaal.");
return;
}
const author = currentUser;
try {
const data = await new Promise((resolve, reject) => {
const reader = new FileReader();
reader.onload = () => resolve(reader.result);
reader.onerror = reject;
reader.readAsDataURL(file);
});
const stillThere = findTask(task.id);
if (!stillThere || stillThere.task !== task || task.archived || currentUser!==author || !v114FileLocationAllowed(stillThere.project,task,location)) return false;
if (totalFileBytes() + file.size > maxAttachments) {
showSiteNotice("De lokale bijlagenlimiet is bereikt.");
return;
}
task.attachments.push({
id: newId(), name: file.name, size: file.size, type: file.type || "application/octet-stream",
createdAt: new Date().toISOString(), author, data, ...(location?{columnId:location.columnId,nodeId:location.nodeId}:{})
});
if (!saveProjects()) {task.attachments.pop();return false;}
if (detailTaskId === task.id) renderDetail();
return true;
} catch (error) {
showSiteNotice("Het bestand kon niet worden gelezen.");
}
}
function fileBlob(file, type = "application/octet-stream") {
const encoded = file.data.split(",")[1];
const bytes = Uint8Array.from(atob(encoded), byte => byte.charCodeAt(0));
return new Blob([bytes], { type });
}
function downloadBlob(blob, filename) {
const url = URL.createObjectURL(blob);
const link = element("a");
link.href = url;
link.download = filename;
document.body.appendChild(link);
link.click();
link.remove();
setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadAttachment(file) {
try { downloadBlob(fileBlob(file), file.name); }
catch { showSiteNotice("Bestand kon niet worden geopend."); }
}
function viewAttachment(file) {
const safe = ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"];
if (!safe.includes(file.type)) return downloadAttachment(file);
try {
const url = URL.createObjectURL(fileBlob(file, file.type));
window.open(url, "_blank", "noopener,noreferrer");
setTimeout(() => URL.revokeObjectURL(url), 60000);
} catch { showSiteNotice("Bestand kon niet worden bekeken."); }
}
const expandedSubComments = new Set();
function makeSubComments(task, item, locked) {
const section = element("details", "subcomment-panel");section.dataset.subitemId=item.id;
section.open = expandedSubComments.has(item.id);
section.addEventListener("toggle", () => {
if (section.open) expandedSubComments.add(item.id);
else expandedSubComments.delete(item.id);
});
const title = element("summary");
const list = element("div", "subcomment-list");
function update() {
title.textContent = "Opmerkingen (" + item.comments.length + ")";
list.replaceChildren();
[...item.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach(comment => {
const box = element("article", "subcomment-card");box.dataset.commentId=comment.id;
const meta = element("div", "comment-meta");
meta.append(element("strong", "", comment.author), element("time", "", dateTime(comment.createdAt)));
const text = element("p", "comment-text");
appendMentions(text, comment.text);
box.append(meta, text);
list.appendChild(box);
});
}
update();
section.append(title, list);
if (!locked) {
const form = element("form", "subcomment-form");
const input = element("textarea");
input.placeholder = "Opmerking schrijven, bijvoorbeeld @Eelko";
input.setAttribute("aria-label", "Opmerking bij subitem");
input.required = true;
input.maxLength = 4000;
const submit = element("button", "small-button", "Plaatsen");
submit.type = "submit";
form.append(mentionComposer(input,findTask(task.id)?.project), submit);
form.addEventListener("submit", event => {
event.preventDefault();
const text = input.value.trim();
if (!text) return;
item.comments.push({
id: newId(), author: currentUser, createdAt: new Date().toISOString(),
text, mentions: allowedMentions(findTask(task.id)?.project || { visibility: "private", owner: currentUser }, text)
});
if (!saveProjects()) {
item.comments.pop();
return;
}
input.value = "";
expandedSubComments.add(item.id);
update();
renderNotifications();
if (document.getElementById("task-dialog").open) renderTasks();
});
section.appendChild(form);
}
return section;
}
function getNotifications() {return getFlowNotifications();}
function saveSettings() {
try {
localStorage.setItem(settingsKey, JSON.stringify({ currentUser, readNotifications, notificationPreferences }));
return true;
} catch { console.warn("Meldingsinstellingen zijn niet opgeslagen."); return false; }
}
function renderNotifications() {
const notifications = getNotifications();
const unread = notifications.filter(item => !readNotifications.includes(item.key)).length;
const count=document.getElementById("notification-count");
count.textContent=unread;
count.hidden=unread===0;
const list = document.getElementById("notifications-list");
list.replaceChildren();
if (!notifications.length) list.appendChild(element("p", "muted", "Geen meldingen voor " + currentUser + "."));
notifications.forEach(({ project, task, subitem, title, createdAt, kind, key }) => {
const card = element("div", "notification-card" + (readNotifications.includes(key) ? "" : " unread"));
card.dataset.kind=kind;
const meta=element("div","notification-meta");
meta.append(element("small", "file-meta", dateTime(createdAt)));
meta.append(actionButton("Open taak", () => {
if (!canSeeProject(project)||!project.tasks.includes(task))return;
if (!readNotifications.includes(key)) readNotifications.push(key);
saveSettings();
document.getElementById("notification-dialog").close();
homeMode = false;
premiumMode = null;
editingHome = false;
activeWorkspaceId = project.workspaceId;
expandedWorkspaces.clear();
expandedWorkspaces.add(activeWorkspaceId);
expandNavWorkspace(activeWorkspaceId);
activeProjectId = project.id;
workspaceOpenProjectId = project.id;
workspaceProjectQuery = "";
document.getElementById("workspace-project-search").value = "";
resetPremiumFilters();
activeView = task.archived ? "archive" : "table";
document.getElementById("search").value = "";
document.getElementById("deadline-filter").value = "all";
render();
if (subitem) {
expandSubitemPath(task, subitem.id);
if(kind==="mention")expandedSubComments.add(subitem.id);
}
openTask(task.id,subitem?"subtasks":kind==="mention"?"updates":"overview");
if(subitem){const section=Array.from(document.querySelectorAll(".subcomment-panel")).find(x=>x.dataset.subitemId===subitem.id);section?.scrollIntoView?.({behavior:"smooth",block:"center"});}
}));
card.append(element("small","notification-label",flowNotificationKinds[kind]||(kind==="mention"?"Vermelding":kind)),element("strong","notification-title",title),element("p","",workspaceName(project.workspaceId)+" / "+project.name+" / "+task.name+(subitem?" / "+subitem.name:"")),meta);
list.appendChild(card);
});
}
async function exportBackup() {
if (!await confirmSite("Back-up exporteren?", "Deze back-up bevat alle lokale borden, ook privéborden. Bewaar het bestand zorgvuldig.", "Exporteren")) return;
if(projectLoadError||!canWriteProjects()||localStorage.getItem(homeKey)!==homeReadSnapshot){if(!projectLoadError)warnStale();return;}
const backup = { version: 1, projects, homeSettings, workspaceState: workspaceState(), settings: { currentUser, readNotifications, notificationPreferences } };
downloadBlob(new Blob([JSON.stringify(backup)], { type: "application/json" }),
"vecta-flows-backup-" + dateKey(new Date()) + ".json");
}
function validBackup(data) {
const str = value => typeof value === "string";
const ids = new Set();
const unique = id => str(id) && id.length > 0 && !ids.has(id) && !!ids.add(id);
const validSubitems = (items, project, depth = 1) =>
Array.isArray(items) && depth <= 30 && items.every(item =>
item && unique(item.id) && str(item.name) && typeof item.done === "boolean" &&
(item.status === undefined || ["todo", "working", "done", "blocked"].includes(item.status) ||
(project.steps || []).some(step => step.id === item.status)) &&
(item.date === undefined || str(item.date)) &&
(item.owner === undefined || str(item.owner)) && (item.owners === undefined || (Array.isArray(item.owners) && item.owners.every(str))) &&
(item.comments === undefined || (Array.isArray(item.comments) && item.comments.every(comment =>
comment && unique(comment.id) && str(comment.author) && str(comment.createdAt) &&
str(comment.text) && Array.isArray(comment.mentions) && comment.mentions.every(str)))) &&
(item.subitems === undefined || validSubitems(item.subitems, project, depth + 1))
);
return data && data.version === 1 && Array.isArray(data.projects) &&
data.projects.every(project =>
project && unique(project.id) && str(project.name) && v115ValidTrash(project,unique) &&
Array.isArray(project.groups) && project.groups.length > 0 && project.groups.every(str) &&
(project.steps === undefined || (Array.isArray(project.steps) && project.steps.every(step => step && str(step.id) && str(step.label) && step.id.startsWith("step-")))) &&
Array.isArray(project.tasks) && project.tasks.every(task =>
task && unique(task.id) && str(task.name) && str(task.owner) && (task.owners===undefined || (Array.isArray(task.owners)&&task.owners.every(str))) &&
(["todo", "working", "done", "blocked"].includes(task.status) || (project.steps || []).some(step => step.id === task.status)) &&
["low", "normal", "high", "urgent"].includes(task.priority) &&
str(task.date) && Array.isArray(task.subitems) &&
validSubitems(task.subitems, project) &&
Array.isArray(task.comments) && task.comments.every(comment =>
comment && unique(comment.id) && str(comment.author) && str(comment.createdAt) &&
str(comment.text) && Array.isArray(comment.mentions) && comment.mentions.every(str)) &&
Array.isArray(task.attachments) && task.attachments.every(file =>
file && unique(file.id) && str(file.name) && str(file.type) && str(file.author) &&
str(file.createdAt) && Number.isFinite(file.size) && file.size >= 0 &&
file.size <= maxFileSize && ((file.columnId===undefined&&file.nodeId===undefined)||(str(file.columnId)&&file.columnId.startsWith("custom-")&&str(file.nodeId)&&file.nodeId.length>0)) && str(file.data) && /^data:[^,]*;base64,[A-Za-z0-9+/=]*$/.test(file.data))
));
}
async function importBackup(file) {
if (!file) return;
if (file.size > 8 * 1024 * 1024) { showSiteNotice("Back-up is te groot voor de lokale browseropslag."); return; }
let data;
try { data = JSON.parse(await file.text()); } catch { showSiteNotice("Het back-upbestand is geen geldige JSON."); return; }
if (!validBackup(data)) { showSiteNotice("Dit is geen geldige Vecta Flows-back-up."); return; }
if (!await confirmSite("Back-up importeren?", "De back-up vervangt alle huidige lokale projecten, instellingen en werkruimtes. Maak zo nodig eerst een export.", "Vervangen", true)) return;
if ((!projectLoadError&&!canWriteProjects())||localStorage.getItem(storageKey)!==projectReadSnapshot||localStorage.getItem(workspaceKey)!==workspaceReadSnapshot||localStorage.getItem(homeKey)!==homeReadSnapshot){warnStale();return;}
const old={projects,homeSettings,workspaces,currentUser,readNotifications,notificationPreferences,activeWorkspaceId,activeProjectId,expanded:[...expandedWorkspaces],projectLoadError};
const keys=[storageKey,workspaceKey,homeKey,settingsKey], raw=new Map(keys.map(key=>[key,localStorage.getItem(key)]));
const writes=[];
try{
 projects=prepareProjects(data.projects);
 const restored={};if(data.homeSettings&&typeof data.homeSettings==="object"&&!Array.isArray(data.homeSettings))for(const name of demoUsers)if(Object.hasOwn(data.homeSettings,name))restored[name]=data.homeSettings[name];
 homeSettings=restored;
 currentUser=demoUsers.includes(data.settings?.currentUser)?data.settings.currentUser:demoUsers[0];
 homeConfig();
 readNotifications=Array.isArray(data.settings?.readNotifications)?data.settings.readNotifications.filter(item=>typeof item==="string"):[];
 loadNotificationPreferences(data.settings);
 loadWorkspaceState(data.workspaceState,false);
 const next=new Map([[storageKey,JSON.stringify(projects)],[workspaceKey,JSON.stringify(workspaceState())],[homeKey,JSON.stringify(homeSettings)],[settingsKey,JSON.stringify({currentUser,readNotifications,notificationPreferences})]]);
 for(const [key,value] of next){if(value===raw.get(key))continue;localStorage.setItem(key,value);writes.push(key);}
 projectReadSnapshot=next.get(storageKey);workspaceReadSnapshot=next.get(workspaceKey);homeReadSnapshot=next.get(homeKey);projectLoadError=false;
}catch(error){
 // Free newly written space first; restore previous values afterwards.
 let recovered=true;
 for(const key of writes)try{localStorage.removeItem(key);}catch{recovered=false;}
 for(const key of writes)try{if(raw.get(key)!==null)localStorage.setItem(key,raw.get(key));}catch{recovered=false;}
 ({projects,homeSettings,workspaces,currentUser,readNotifications,notificationPreferences,activeWorkspaceId,activeProjectId,projectLoadError}=old);
 expandedWorkspaces.clear();for(const id of old.expanded)expandedWorkspaces.add(id);
 if(!recovered){projectLoadError=true;showSiteNotice("Herstellen van de browseropslag is niet volledig gelukt. Wis niets en bewaar het oorspronkelijke back-upbestand.");}
 else showSiteNotice("De back-up is niet geïmporteerd. De oorspronkelijke gegevens zijn behouden. Controleer de vrije browseropslag.");
 return;
}
if(old.projectLoadError)return;
resetPremiumHistory();document.getElementById("demo-user").value=currentUser;
const detail=document.getElementById("task-dialog");if(detail.open)detail.close();detailTaskId=null;
homeMode=true;premiumMode=null;workspaceOpenProjectId=null;editingHome=false;activeView="table";
expandedTasks.clear();expandedSubComments.clear();collapsedGroups.clear();
document.getElementById("search").value="";document.getElementById("deadline-filter").value="all";
render();flowToast("Back-up geïmporteerd.");
}

function initFeatures() {
try {
const settings = JSON.parse(localStorage.getItem(settingsKey));
if (demoUsers.includes(settings?.currentUser)) currentUser = settings.currentUser;
if (Array.isArray(settings?.readNotifications)) readNotifications = settings.readNotifications;
loadNotificationPreferences(settings);
} catch {  }
initWorkspaces();
const user = document.getElementById("demo-user");
demoUsers.forEach(name => {
const option = element("option", "", name);
option.value = name;
user.appendChild(option);
});
user.value = currentUser;
user.addEventListener("change", () => {
flowClearDrag();clearBulkSelection();clearTimeout(flowToastTimer);flowUndo=null;document.getElementById("flow-toast").hidden=true;
closeMobileNavigation();currentUser = user.value;
premiumWorkScope="mine";premiumWorkFilter="open";premiumWorkQuery="";
document.getElementById("global-search-input").value="";
document.getElementById("global-search-results").replaceChildren();
resetPremiumFilters();
workspaceOpenProjectId = null;
editingHome = false;
saveSettings();
const detail = document.getElementById("task-dialog");
if (detail.open) detail.close();
closeProjectSettings();
detailTaskId = null;
ensureAccessibleProject();
resetWorkspaceFilters();
render();
});
document.getElementById("add-group").addEventListener("click", addGroup);
document.getElementById("add-step").addEventListener("click", addStep);
document.getElementById("close-task").addEventListener("click", () => {
document.getElementById("task-dialog").close();
});
document.getElementById("notification-button").addEventListener("click", () => {
renderNotifications();
document.getElementById("notification-dialog").showModal();
});
document.getElementById("close-notifications").addEventListener("click", () => {
document.getElementById("notification-dialog").close();
});
document.getElementById("read-all").addEventListener("click", () => {
getNotifications().forEach(item => {
if (!readNotifications.includes(item.key)) readNotifications.push(item.key);
});
saveSettings();
renderNotifications();
});
document.getElementById("calendar-prev").addEventListener("click", () => {
calendarMonth.setMonth(calendarMonth.getMonth() - 1);
renderTasks();
});
document.getElementById("calendar-next").addEventListener("click", () => {
calendarMonth.setMonth(calendarMonth.getMonth() + 1);
renderTasks();
});
document.getElementById("calendar-today").addEventListener("click", () => {
calendarMonth = new Date();
calendarMonth.setDate(1);
renderTasks();
});
document.getElementById("backup-export").addEventListener("click", exportBackup);
document.getElementById("backup-import").addEventListener("click", () => {
document.getElementById("backup-file").click();
});
document.getElementById("backup-file").addEventListener("change", async event => {
await importBackup(event.target.files[0]);
event.target.value = "";
});
}
let projectLoadError = false;
let projectReadSnapshot=null;
const storageKey = "vecta-flows-v1";
const statusOptions = [
["todo", "Te doen"],
["working", "In uitvoering"],
["done", "Afgerond"],
["blocked", "Geblokkeerd"]
];
const priorityOptions = [
["low", "Laag"],
["normal", "Normaal"],
["high", "Hoog"],
["urgent", "Urgent"]
];
function loadProjects() {
try {
const raw=localStorage.getItem(storageKey);projectReadSnapshot=raw;
if(raw===null)return [];
const saved=JSON.parse(raw);
if(Array.isArray(saved))return saved;
projectLoadError=true;
} catch(error) {
projectLoadError=true;
console.error("Opgeslagen projecten konden niet worden gelezen.",error);
}
return [];
}
let projects=[];
try{projects=prepareProjects(loadProjects());}catch(error){projectLoadError=true;console.error("Opgeslagen projecten konden niet worden voorbereid.",error);}
let activeProjectId = projects[0]?.id || null;
let activeView = "table";
const expandedTasks = new Set();
projects.forEach(project => {
project.tasks.forEach(task => {
if (!Array.isArray(task.subitems)) task.subitems = [];
if (typeof task.archived !== "boolean") task.archived = false;
});
});
function saveProjects() {
if(!canWriteProjects())return false;
let recurringStage;
try{recurringStage=stageV115Recurrence();}catch(error){showSiteNotice("De volgende herhaaltaak kon niet worden aangemaakt. De wijziging is niet opgeslagen.");return false;}
const automationStage = stageFlowAutomation();
const staged = stagePremiumHistory();
const notificationStage = stageNotificationChanges();
const auditStage = stageFlowAudit(automationStage.changes);
try {
const next=JSON.stringify(projects);localStorage.setItem(storageKey,next);projectReadSnapshot=next;
} catch (error) {
auditStage.rollback();staged.rollback();automationStage.rollback();notificationStage.rollback();recurringStage.rollback();
showSiteNotice("Opslaan is niet gelukt. Maak een back-up en controleer de vrije browseropslag.");
return false;
}
staged.commit();automationStage.commit();recurringStage.commit();
renderNotifications();
refreshWorkspaceProjectMetrics();updateBoardTitleMetrics();
if (!homeMode && !premiumMode) renderWorkspaceOverview();
return true;
}
function getProject() {
return projects.find(project => project.id === activeProjectId && project.workspaceId === activeWorkspaceId && canSeeProject(project));
}
function newId() {
return Date.now().toString(36) + Math.random().toString(36).slice(2);
}
let sidebarQuery="";
let workspaceOpenProjectId=null;
let workspaceProjectQuery="";
let projectMetrics=new Map();
function workspaceMenu(workspace) {
const dialog=siteDialog(workspace.name,"Beheer deze werkruimte.","▦");
const actions=element("div","workspace-menu-actions");
const run=fn=>()=>{dialog.close();fn();};
actions.appendChild(actionButton("Werkruimte openen",run(()=>switchWorkspace(workspace.id)),"workspace-menu-option"));
const favoriteUser=currentUser;actions.appendChild(actionButton(v115IsFavorite("workspace",workspace)?"Verwijder uit favorieten":"Zet vast als favoriet",run(()=>v115ToggleFavorite("workspace",workspace,favoriteUser)),"workspace-menu-option"));
if(workspace.owner===currentUser)actions.append(
actionButton("Toegang en delen",run(()=>workspaceAccessDialog(workspace)),"workspace-menu-option"),
actionButton("Naam wijzigen",run(()=>renameWorkspace(workspace.id)),"workspace-menu-option"),
actionButton("Werkruimte verwijderen",run(()=>deleteWorkspace(workspace.id)),"workspace-menu-option workspace-menu-danger")
);
dialog.appendChild(actions);
const footer=element("div","delete-confirm-footer");footer.appendChild(actionButton("Sluiten",()=>dialog.close(),"small-button"));dialog.appendChild(footer);
dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();
}
function renderProjects() {
renderWorkspaceNav();
}
function rollupBar(tasks, categories) {
const bar=element("div","workspace-rollup");
if(!tasks.length){bar.title="Geen taken";return bar;}
const labels=[];
categories.forEach(([label,color,match])=>{
const count=tasks.filter(match).length;
if(!count)return;
const fill=element("span");fill.style.width=(count/tasks.length*100)+"%";fill.style.background=color;
fill.title=label+": "+count;bar.appendChild(fill);labels.push(label+": "+count);
});
bar.setAttribute("role","img");bar.setAttribute("aria-label",labels.join(", "));bar.title=labels.join(" · ");
return bar;
}
function workspaceMetrics(project) {
const tasks=project.tasks.filter(t=>!t.archived);
const done=tasks.filter(t=>t.status==="done").length;
const subitems=tasks.reduce((n,t)=>n+flattenSubitems(t).length,0);
const attachments=tasks.reduce((n,t)=>n+t.attachments.length,0);
const dates=tasks.filter(t=>t.date&&t.status!=="done").map(t=>t.date).sort();
const deadline=dates.length?new Date(dates[0]+"T12:00:00").toLocaleDateString("nl-NL",{day:"numeric",month:"short"}):"—";
const progress=tasks.length?Math.round(done/tasks.length*100):0;
return {tasks,done,subitems,attachments,deadline,progress};
}
function writeProjectMetrics(project, nodes) {
const m=workspaceMetrics(project);
nodes.count.textContent=m.tasks.length+" taken"+(m.subitems?" / "+m.subitems+" subitems":"");
nodes.deadline.textContent=m.deadline;
nodes.files.textContent=String(m.attachments);
nodes.status.replaceChildren(rollupBar(m.tasks,[
["Afgerond","#4caa75",t=>t.status==="done"],["In uitvoering","#e7ad50",t=>t.status==="working"||t.status.startsWith("step-")],["Geblokkeerd","#ce746b",t=>t.status==="blocked"],["Te doen","#b5c5b9",t=>!["done","working","blocked"].includes(t.status)&&!t.status.startsWith("step-")]
]));
nodes.priority.replaceChildren(rollupBar(m.tasks,[
["Urgent","#c15d57",t=>t.priority==="urgent"],["Hoog","#e1a34b",t=>t.priority==="high"],["Normaal","#7aa18a",t=>t.priority==="normal"],["Laag","#cbd9ce",t=>!["urgent","high","normal"].includes(t.priority)]
]));
const progress=element("div","workspace-completion");const track=element("div","workspace-completion-track");const fill=element("span");fill.style.width=m.progress+"%";track.appendChild(fill);progress.append(track,element("strong","",m.progress+"%"));nodes.progress.replaceChildren(progress);
}
function refreshWorkspaceProjectMetrics() {
if(homeMode)return;
projects.filter(p=>p.workspaceId===activeWorkspaceId&&canSeeProject(p)).forEach(p=>{const nodes=projectMetrics.get(p.id);if(nodes)writeProjectMetrics(p,nodes);});
}
function closeProjectSettings() {
const dialog=document.getElementById("project-settings-dialog");
if(dialog.open)dialog.close();
}
function openProjectSettings(project) {
if(!canSeeProject(project))return;
activeProjectId=project.id;
workspaceOpenProjectId=project.id;
resetWorkspaceFilters();
render();
document.getElementById("project-settings-title").textContent=project.name;
document.getElementById("project-tools").hidden=false;
const dialog=document.getElementById("project-settings-dialog");
if(!dialog.open)dialog.showModal();
}
function renderWorkspaceSections(project) {
return renderWorkspaceHomeOrBoard(project);
}
function renderSummary() {
const tasks = getProject().tasks.filter(task => !task.archived);
const total = tasks.length;
const done = tasks.filter(task => task.status === "done").length;
const working = tasks.filter(task => task.status === "working" || task.status.startsWith("step-")).length;
const percent = total ? Math.round(done / total * 100) : 0;
document.getElementById("total-count").textContent = total;
document.getElementById("working-count").textContent = working;
document.getElementById("done-count").textContent = done;
document.getElementById("progress-value").textContent = percent + "%";
document.getElementById("progress-bar").style.width = percent + "%";
}
function makeInput(task, field, type, label) {
const input = document.createElement("input");
input.type = type;
input.value = task[field];
input.setAttribute("aria-label", label);
if (field === "name") {input.className = "task-title";input.title=String(task[field]||"");}
if (field === "owner") input.placeholder = "Niet toegewezen";
input.addEventListener("change", () => {
if (field === "name" && !input.value.trim()) {
input.value = task[field];
return;
}
const next=input.value.trim(),old=task[field];
if(field==="date"&&next&&task.startDate&&next<task.startDate){input.value=old||"";showSiteNotice("De deadline kan niet vóór de startdatum vallen.");return;}
task[field]=next;
if(!saveProjects()){task[field]=old;input.value=old||"";}
if(field==="name")input.title=String(task[field]||"");
});
return input;
}
function makeSelect(task, field, options) {
if(field==="priority")return taskPriorityPicker(task);
if(field==="status")return statusPalette(findTask(task.id)?.project||getProject(),task);
const select = document.createElement("select");
select.setAttribute("aria-label", field === "status" ? "Status" : "Prioriteit");
options.forEach(([value, label]) => {
const option = document.createElement("option");
option.value = value;
option.textContent = label;
select.appendChild(option);
});
select.value = task[field];
select.className = field + " " + (field === "status" ? stepClass(task[field]) : task[field]);
select.addEventListener("change", () => {
const old=task[field],oldClass=select.className;task[field] = select.value;
select.className = field + " " + (field === "status" ? stepClass(select.value) : select.value);
if(!saveProjects()){task[field]=old;select.value=old;select.className=oldClass;syncVectaChoices();return;}
render();
});
return select;
}
function addCell(row, element) {
const cell = document.createElement("td");
cell.appendChild(element);
row.appendChild(cell);
}
function deadlineInfo(task) {
if (!task.date) return { type: "none", label: "Geen deadline", days: null };
const [year, month, day] = task.date.split("-").map(Number);
const target = new Date(year, month - 1, day);
const today = new Date();
today.setHours(0, 0, 0, 0);
const days = Math.round((target - today) / 86400000);
if (task.status === "done") return { type: "done", label: "Afgerond", days };
if (days < 0) return { type: "overdue", label: Math.abs(days) + " d. te laat", days };
if (days === 0) return { type: "today", label: "Vervalt vandaag", days };
if (days === 1) return { type: "soon", label: "Vervalt morgen", days };
if (days <= 7) return { type: "soon", label: "Over " + days + " dagen", days };
return { type: "later", label: "Over " + days + " dagen", days };
}
function makeDeadline(task, locked = false) {
const wrapper = document.createElement("div");
const input = makeInput(task, "date", "date", "Deadline");
input.disabled = locked;
const badge = document.createElement("small");
function updateBadge() {
const info = deadlineInfo(task);
badge.className = "deadline-label " + info.type;
badge.textContent = info.label;
}
updateBadge();
input.addEventListener("change", updateBadge);
wrapper.append(input, badge);
return wrapper;
}
function makeSubitems(task, locked = false, parent = task, depth = 0, inDrawer=false) {
const details = element("details", "task-details" + (depth ? " nested-details" : ""));
details.open = expandedTasks.has(parent.id);
details.addEventListener("toggle", () => {
if(details.classList.contains("detail-root-subtasks"))return;
if (details.open) expandedTasks.add(parent.id);
else expandedTasks.delete(parent.id);
});
const summary = element("summary");
const descendants = flattenSubitems(parent);
const done = descendants.filter(item => item.status === "done").length;
summary.textContent = "Subitems " + done + "/" + descendants.length;
details.appendChild(summary);
let populated=false;
const populate=()=>{
if(populated)return;populated=true;
const list = element("div", "subitems-list");
(parent.subitems || []).forEach(item => {
const block = element("div", "subitem-block");
const row = element("div", "subitem");
const name = makeInput(item, "name", "text", "Naam subitem");
name.disabled = locked;
const status=statusPalette(findTask(task.id)?.project||getProject(),item,task);status.disabled=locked;
row.classList.toggle("checked",item.done);
row.append(name,status,makeSubitemDeadline(task,item,locked));
const subPeople=makeSubitemPeople(findTask(task.id)?.project||getProject(),task,item,locked,true);
if (!locked) row.appendChild(actionButton("×", async () => {
if (await removeNestedItem(parent, item)) refreshSubtree(task);
}, "delete"));
block.append(row,subPeople, planSummary(findTask(task.id)?.project||getProject(),task,item));if(inDrawer)block.appendChild(v113DetailFields(findTask(task.id)?.project||getProject(),task,item));block.appendChild(makeSubComments(task, item, locked));
if (item.subitems?.length || (!locked && depth + 1 < maxSubitemDepth)) {
block.appendChild(makeSubitems(task, locked, item, depth + 1,inDrawer));
}
list.appendChild(block);
});
details.appendChild(list);
if (!locked && depth < maxSubitemDepth) {
const form = element("form", "subitem-form");
const field = element("input");
field.placeholder = "Nieuw subitem...";
field.required = true;
field.setAttribute("aria-label", "Nieuw subitem onder " + parent.name);
const button = element("button", "small-button", "+");
button.type = "submit";
button.setAttribute("aria-label", "Subitem toevoegen");
form.append(field, button);
form.addEventListener("submit", event => {
event.preventDefault();
if (addSubitem(parent, field.value)) refreshSubtree(task);
});
details.appendChild(form);
}
};
// Closed Kanban subtrees only create their editors when opened. Drawer links remain immediate.
if(inDrawer||details.open)populate();else details.addEventListener("toggle",()=>{if(details.open){populate();syncVectaChoices();}});
return details;
}
function refreshSubtree(task) {
renderTasks();
if (document.getElementById("task-dialog").open && detailTaskId === task.id) renderDetail();
renderNotifications();
}
function makeActions(task) {
const actions = document.createElement("div");
actions.className = "actions";
const archive = document.createElement("button");
archive.type = "button";
archive.className = "small-button";
archive.textContent = task.archived ? "Herstellen" : "Archiveren";
archive.addEventListener("click", () => {
const before=task.archived;task.archived = !task.archived;
if(!saveProjects()){task.archived=before;return;}
render();
});
actions.appendChild(archive);
if (task.archived) {
const remove = document.createElement("button");
remove.type = "button";
remove.className = "delete";
remove.textContent = "×";
remove.setAttribute("aria-label", "Naar prullenbak");remove.title="Naar prullenbak";
remove.addEventListener("click", async () => {
const project = getProject();
if (!project || !task.archived) return;
await v115DeleteTask(project,task);
});
actions.appendChild(remove);
}
return actions;
}
function visibleTasks() {
const project=getProject();if(!project)return [];
const search=document.getElementById("search").value.toLowerCase().trim(),filter=document.getElementById("deadline-filter").value,inArchive=activeView==="archive";
const result=project.tasks.filter(task=>{
 if(task.archived!==inArchive||!premiumTaskMatches(task))return false;
 let children=null;const descendants=()=>children??(children=flattenSubitems(task));
 if(search){const combined=[task.name,...taskOwners(task),...v113SearchValues(project,task,task),...descendants().flatMap(item=>[item.name,...v113EffectiveOwners(task,item),...v113SearchValues(project,item,task)])].join(" ").toLowerCase();if(!combined.includes(search))return false;}
 if(inArchive||filter==="all")return true;
 return deadlineMatches(task,filter)||(filter!=="none"&&descendants().some(item=>deadlineMatches(item,filter)));
});
return sortPremiumTasks(result,document.getElementById("premium-sort").value);
}
function initials(name) {
return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "–";
}
function makeOwnerSelect(task) {
const project=findTask(task.id)?.project||getProject();
return makeTaskPeople(project,task);
}
function makePeople(task) {
const wrap=element("div","people-cell");
wrap.appendChild(makeOwnerSelect(task));return wrap;
}
function makeStatusRollup(task) {
const wrap = element("div", "task-status-wrap");
const select = makeSelect(task, "status", stepOptions(getProject()));
select.disabled = task.archived;
wrap.appendChild(select);
if (task.subitems.length) {
const bar = element("div", "status-rollup");
const counts = {};
flattenSubitems(task).forEach(item => { counts[item.status] = (counts[item.status] || 0) + 1; });
const text = [];
stepOptions(getProject()).forEach(([id, label]) => {
if (!counts[id]) return;
const segment = element("span", "rollup-segment " + stepClass(id));
segment.style.flexGrow = counts[id];
segment.title = label + ": " + counts[id];
text.push(segment.title);
bar.appendChild(segment);
});
bar.setAttribute("aria-label", text.join(", "));
bar.title = text.join(", ");
wrap.appendChild(bar);
}
return wrap;
}
function openSubitem(task, item) {
expandSubitemPath(task, item.id);
expandedSubComments.add(item.id);
openTask(task.id,"subtasks");
}
function subitemStatus(task,item){return statusPalette(getProject(),item,task);}
function renderSubRows(task, parent = task, depth = 1) {
const rows = [];
(parent.subitems || []).forEach(item => {
if(!v113OwnerBranchMatches(task,item))return;
const row = element("tr", "nested-task-row");row.v113Node=item;
row.style.setProperty("--sub-depth", Math.min(depth, maxSubitemDepth));
const title = element("div", "nested-task-title");
if(!task.archived){const desc={kind:"subitem",projectId:getProject().id,taskId:task.id,parentId:parent.id,id:item.id};title.appendChild(flowGrip(desc,"Subitem "+item.name));flowDropTarget(row,desc);}
const hasChildren = item.subitems?.length > 0;
const expandable = hasChildren || (!task.archived && depth < maxSubitemDepth);
if (expandable) {
const toggle = actionButton(expandedTasks.has(item.id) ? "▾" : "▸", () => {
if (expandedTasks.has(item.id)) expandedTasks.delete(item.id);
else expandedTasks.add(item.id);
renderTasks();
}, "subitem-chevron");
toggle.setAttribute("aria-expanded", String(expandedTasks.has(item.id)));
toggle.title = "Onderliggende subitems tonen of toevoegen";
title.appendChild(toggle);
} else title.appendChild(element("span", "nested-elbow", "↳"));
const name = makeInput(item, "name", "text", "Naam subitem");
name.disabled = task.archived;
title.appendChild(name);
if (hasChildren) title.appendChild(element("span", "subitem-count", String(flattenSubitems(item).length)));
title.appendChild(updateButton(task,item));
const wait = planBadge(getProject(),item,()=>planEditor(getProject(),task,item));if(wait)title.appendChild(wait);
addCell(row, title);
addCell(row,makeSubitemPeople(getProject(),task,item,task.archived));
addCell(row, subitemStatus(task, item));
addCell(row, element("span", "muted", "–"));
addCell(row, makeSubitemDeadline(task,item,task.archived));
addCell(row, element("span", "muted", "–"));
addCell(row, actionButton("💬 " + item.comments.length, () => openSubitem(task, item), "counter-button"));
if (!task.archived) {
addCell(row, actionButton("×", async () => {
if (await removeNestedItem(parent, item)) { renderTasks(); renderNotifications(); }
}, "delete"));
} else addCell(row, element("span"));
rows.push(row);
if (expandedTasks.has(item.id)||v113OwnerExpandChildren(task,item)) rows.push(...renderSubRows(task, item, depth + 1));
});
if (!task.archived && depth <= maxSubitemDepth) {
const row = element("tr", "nested-task-row nested-add-row");
row.style.setProperty("--sub-depth", depth);
const cell = element("td");
cell.colSpan = boardColumnCount();
const form = element("form", "inline-task-form");
const field = element("input");
field.placeholder = "+ Subitem onder " + parent.name;
field.required = true;
const button = element("button", "inline-submit", "Toevoegen");
button.type = "submit";
form.append(field, button);
form.addEventListener("submit", event => {
event.preventDefault();
if (addSubitem(parent, field.value)) renderTasks();
});
cell.appendChild(form);
row.appendChild(cell);
rows.push(row);
}
return rows;
}
function renderTable(tasks) {
renderGroupedTable(tasks, task => {
const rows = [];
const row = element("tr", "main-task-row");row.v113Node=task;
const title = element("div", "task-title-cell");
const bulkCheck=bulkTaskCheckbox(getProject(),task);if(bulkCheck)title.append(bulkCheck);
const expanded = expandedTasks.has(task.id)||v113OwnerExpandChildren(task,task);
const toggle = actionButton(expanded ? "▾" : "▸", () => {
if (expandedTasks.has(task.id)) expandedTasks.delete(task.id);
else expandedTasks.add(task.id);
renderTasks();
}, "subitem-chevron");
toggle.setAttribute("aria-expanded", String(expanded));
toggle.title = "Subitems tonen of toevoegen";
const name = makeInput(task, "name", "text", "Taaknaam");
name.disabled = task.archived;
const count = actionButton(String(flattenSubitems(task).length), () => toggle.click(), "subitem-count");
count.title = "Subitems";
if(!task.archived){const desc={kind:"task",projectId:getProject().id,id:task.id};title.appendChild(flowGrip(desc,"Taak "+task.name));flowDropTarget(row,desc);}
const detailButton=actionButton("↗",()=>openTask(task.id),"open-task-icon");detailButton.title="Taakdetails openen";detailButton.setAttribute("aria-label","Taakdetails openen: "+task.name);title.append(toggle,name,count,updateButton(task),detailButton);
const wait = planBadge(getProject(),task,()=>planEditor(getProject(),task));if(wait)title.appendChild(wait);
if(compactBoardEnabled()&&task.attachments.length){const detail=actionButton("📎"+task.attachments.length,()=>openTask(task.id,"files"),"compact-detail-indicator");detail.title="Bestanden";title.appendChild(detail);}
wireFileDrop(row,task);
addCell(row, title);
addCell(row, makePeople(task));
addCell(row, makeStatusRollup(task));
const priority = makeSelect(task, "priority", priorityOptions);
priority.disabled = task.archived;
addCell(row, priority);
addCell(row, makeDeadline(task, task.archived));
addCell(row, actionButton("📎 " + task.attachments.length, () => openTask(task.id,"files"), "counter-button"));
addCell(row, actionButton("💬 " + task.comments.length, () => openTask(task.id,"updates"), "counter-button"));
const actions = makeActions(task);
const archiveButton = actions.firstElementChild;
archiveButton.setAttribute("aria-label", task.archived ? "Herstellen" : "Archiveren");
archiveButton.title = task.archived ? "Herstellen" : "Archiveren";
archiveButton.textContent = task.archived ? "↶" : "▣";
addCell(row, actions);
rows.push(row);
if (expanded) rows.push(...renderSubRows(task));
return rows;
});
}
function makeCard(task) {
const card=element("article","kanban-card");card.draggable=true;card.setAttribute("aria-label",task.name);wireFileDrop(card,task);
card.addEventListener("dragstart",event=>{event.dataTransfer.setData("text/plain",task.id);event.dataTransfer.effectAllowed="move";});
const header=element("div","flows-card-heading"),name=makeInput(task,"name","text","Taaknaam");const open=actionButton("↗",()=>openTask(task.id),"open-task-icon");open.title="Taakdetails openen";open.setAttribute("aria-label","Taakdetails openen: "+task.name);header.append(name,open);
const meta=element("div","flows-card-meta"),owner=element("div","flows-card-meta-field"),deadline=element("div","flows-card-meta-field");owner.append(element("span","card-field","Verantwoordelijken"),makeOwnerSelect(task));deadline.append(element("span","card-field","Deadline"),makeDeadline(task));meta.append(owner,deadline);
const controls=element("div","card-controls");controls.append(makeSelect(task,"status",stepOptions(getProject())),makeSelect(task,"priority",priorityOptions));
const footer=element("div","flows-card-footer"),actions=makeActions(task),archive=actions.firstElementChild;archive.setAttribute("aria-label","Archiveren");archive.title="Archiveren";archive.textContent="▣";
footer.append(updateButton(task));if(task.attachments.length){const file=actionButton("📎 "+task.attachments.length,()=>openTask(task.id,"files"),"counter-button");file.title="Bestanden";file.setAttribute("aria-label","Bestanden: "+task.attachments.length);footer.append(file);}footer.append(actions);
card.append(header,element("p","flows-card-group",task.group),meta,controls,makeSubitems(task),footer);
const wait=planBadge(getProject(),task,()=>planEditor(getProject(),task));if(wait)card.insertBefore(wait,meta);
return card;
}
function renderKanban(tasks) {
const board = document.getElementById("kanban-view");
board.replaceChildren();
const options = stepOptions(getProject());
board.style.setProperty("--kanban-columns", options.length);
options.forEach(([status, label]) => {
const column = document.createElement("section");
column.className = "kanban-column";
const group = tasks.filter(task => task.status === status);
const heading = document.createElement("h3");
heading.className = "kanban-heading status " + stepClass(status);
heading.append(actionButton(label, () => renameStep(status, label), "step-name"), element("span", "step-count", String(group.length)));
column.appendChild(heading);
group.forEach(task => column.appendChild(makeCard(task)));
if (!group.length) {
const empty = document.createElement("p");
empty.className = "empty-column";
empty.textContent = "Sleep een taak hierheen";
column.appendChild(empty);
}
column.addEventListener("dragover", event => {
event.preventDefault();
event.dataTransfer.dropEffect = "move";
column.classList.add("drag-over");
});
column.addEventListener("dragleave", event => {
if (!column.contains(event.relatedTarget)) column.classList.remove("drag-over");
});
column.addEventListener("drop", event => {
event.preventDefault();
column.classList.remove("drag-over");
const id = event.dataTransfer.getData("text/plain");
const task = getProject().tasks.find(item => item.id === id && !item.archived);
if (!task) return;
if(setHierarchyStatus(getProject(),task,task,status))render();
});
board.appendChild(column);
});
}
let flowBoardScrollContext=null;
function renderTasks(){
 const project=getProject();if(!project)return;const viewport=document.getElementById(({table:"table-view",archive:"table-view",kanban:"kanban-view",calendar:"calendar-view",ideas:"ideas-view"})[activeView]||"table-view");const key=currentUser+"|"+project.id+"|"+activeView;
 const preserve=flowBoardScrollContext===key,left=preserve?(viewport.scrollLeft||0):0,top=preserve?(viewport.scrollTop||0):0;
 flowRenderPlanCache=new Map();try{renderTasksInner();}finally{flowRenderPlanCache=null;}
 if(activeView!=="timeline"){viewport.scrollLeft=left;viewport.scrollTop=top;}flowBoardScrollContext=key;
}
function renderTasksInner() {
if (!getProject()) return;
syncPremiumFilters();
const tasks = visibleTasks();
prepareBulk(getProject(),tasks);
renderBoardFilterState(tasks.length);
renderBoardColumns();
renderFlowTabs();
const isKanban = activeView === "kanban";
const isArchive = activeView === "archive";
const isCalendar = activeView === "calendar";
const isIdeas = activeView === "ideas";
const isTimeline = activeView === "timeline";
document.getElementById("timeline-view").hidden = !isTimeline;
document.getElementById("table-view").hidden = isKanban || isCalendar || isIdeas || isTimeline;
document.getElementById("kanban-view").hidden = !isKanban;
document.getElementById("calendar-view").hidden = !isCalendar;
document.getElementById("ideas-view").hidden = !isIdeas;
document.getElementById("board-filter-toggle").hidden=isIdeas;
document.getElementById("board-filter-summary").hidden=isIdeas||document.getElementById("board-filter-summary").hidden;
if(isIdeas)document.getElementById("premium-board-filters").hidden=true;
document.getElementById("search").disabled=isIdeas;
document.getElementById("task-form").hidden = isArchive || isIdeas || activeView === "table";
document.getElementById("deadline-filter").hidden = isArchive;
document.getElementById("add-group").hidden = isArchive;
document.getElementById("add-step").hidden = isArchive;
document.getElementById("archive-count").textContent =
getProject().tasks.filter(task => task.archived).length;
document.querySelectorAll(".view-tab").forEach(button => {
const active = button.dataset.view === activeView;
button.classList.toggle("active", active);
button.setAttribute("aria-pressed", active);
});
document.getElementById("task-list").replaceChildren();
document.getElementById("kanban-view").replaceChildren();
if(isIdeas){renderIdeas(getProject());}
else if(isTimeline){renderProjectTimeline(getProject(),tasks);}
else if (isKanban) {
renderKanban(tasks);
} else if (isCalendar) {
renderCalendar(tasks);
} else {
renderTable(tasks);
}
document.getElementById("empty-message").hidden =
isIdeas || isKanban || isCalendar || isTimeline || activeView === "table" || tasks.length !== 0;
syncVectaChoices();
}
function render() {
ensureAccessibleProject();
const project=getProject();
if(workspaceOpenProjectId&&(!project||project.id!==workspaceOpenProjectId))workspaceOpenProjectId=null;
renderWorkspaces();renderProjects();saveWorkspaceState();
const homeNav=document.getElementById("home-nav");
homeNav.classList.toggle("active",homeMode);
if(homeMode)homeNav.setAttribute("aria-current","page");else homeNav.removeAttribute("aria-current");
document.getElementById("home-page").hidden=!homeMode;
document.getElementById("workspace-page").hidden=homeMode;
renderPremiumNavigation();
const heading=document.getElementById("project-title");
const subtitle=document.getElementById("project-subtitle");
if(homeMode){
clearBulkSelection();renderBreadcrumb();updateBoardTitleMetrics();
heading.textContent="Home";heading.hidden=true;subtitle.hidden=true;
document.getElementById("project-panel-parking").appendChild(document.getElementById("project-panel"));
renderHome();renderNotifications();syncVectaChoices();return;
}
const workspace=getWorkspace();
heading.textContent=workspaceOpenProjectId&&project?project.name:workspace.name;heading.hidden=false;subtitle.hidden=false;
subtitle.textContent="";subtitle.hidden=true;
renderBreadcrumb(workspace,workspaceOpenProjectId&&project?project:null);updateBoardTitleMetrics();
const badge=document.getElementById("workspace-access-badge");
badge.textContent=workspace.visibility==="private"?"🔒 Privé · "+workspaceAudience(workspace).length+" gebruiker(s)":"● Gedeeld";
badge.className="workspace-access-badge "+workspace.visibility;
badge.title="Eigenaar: "+workspace.owner;
const accessButton=document.getElementById("workspace-access-button");
accessButton.disabled=workspace.owner!==currentUser;
accessButton.title=accessButton.disabled?"Alleen de eigenaar kan toegang beheren":"Toegang en delen";
renderWorkspaceOverview();
const open=renderWorkspaceSections(project);
document.getElementById("project-summary").hidden=true;
document.getElementById("project-board").hidden=!open;
document.getElementById("project-tools").hidden=!open;
if(open&&document.getElementById("project-settings-dialog").open)document.getElementById("project-settings-title").textContent=project.name;
if(open){renderPrivacy(project);renderGroupOptions();renderSummary();renderTasks();}else clearBulkSelection();
renderNotifications();syncVectaChoices();
}
function addTaskToGroup(rawName, group) {
const project = getProject();
const name = rawName.trim();
if (!project || !name || !project.groups.includes(group)) return;
project.tasks.push({
id: newId(), name, owner: groupTeam(project,group)[0]||"", owners:groupTeam(project,group), status: "todo", priority: "normal", date: "",
subitems: [], archived: false, group, description: "", comments: [], attachments: []
});
if (!saveProjects()) {
project.tasks.pop();
return;
}
collapsedGroups.delete(project.id + "|" + group);
resetPremiumFilters();
document.getElementById("deadline-filter").value = "all";
document.getElementById("search").value = "";
render();
}
document.getElementById("task-form").addEventListener("submit", event => {
event.preventDefault();
const input = document.getElementById("task-name");
const group = document.getElementById("task-group").value || getProject()?.groups[0];
addTaskToGroup(input.value, group);
input.value = "";
});
document.getElementById("new-project").addEventListener("click", () => {
document.getElementById("new-project-name").value = "";
const workspace=getWorkspace();
if(!workspace.id||!canSeeWorkspace(workspace))return;
document.getElementById("new-project-owner").textContent="Toegang overgenomen van "+workspace.name+" · "+(workspace.visibility==="private"?"Privéwerkruimte":"Gedeelde werkruimte");
document.getElementById("new-project-dialog").showModal();
});
document.getElementById("close-new-project").addEventListener("click", () => {
document.getElementById("new-project-dialog").close();
});
document.getElementById("new-project-form").addEventListener("submit", event => {
event.preventDefault();
const name = document.getElementById("new-project-name").value.trim();
if (!name) return;
const workspace=getWorkspace();
if(!workspace.id||!canSeeWorkspace(workspace))return;
const visibility=workspace.visibility;
const project = {
id: newId(), name, workspaceId: activeWorkspaceId, groups: ["Algemeen"], steps: [],
stepLabels: {}, columnLabels: {}, groupOwners:Object.create(null), ideas:[], tasks: [], owner: currentUser, visibility, members: [...workspaceAudience(workspace).filter(u=>u!==currentUser)]
};
if(!v112ApplySelectedTemplate(project,workspace))return;
projects.push(project);
if (!saveProjects()) { projects.pop(); return; }
activeProjectId = project.id;
workspaceOpenProjectId = project.id;
expandNavWorkspace(project.workspaceId);
workspaceProjectQuery = "";
document.getElementById("workspace-project-search").value = "";
homeMode = false;
premiumMode = null;
editingHome = false;
document.getElementById("new-project-dialog").close();
resetWorkspaceFilters();
render();
});
document.getElementById("search").addEventListener("input", renderTasks);
document.getElementById("deadline-filter").addEventListener("change", renderTasks);
document.querySelectorAll(".view-tab").forEach(button => {
button.addEventListener("click", () => {
activeView = button.dataset.view;
if(activeView==="archive")document.getElementById("deadline-filter").value="all";
renderTasks();
});
});
try {
if(projectLoadError){
 const backupFile=document.getElementById("backup-file");
 document.getElementById("backup-import").addEventListener("click",()=>backupFile.click());
 backupFile.addEventListener("change",async event=>{await importBackup(event.target.files[0]);event.target.value="";if(!projectLoadError&&typeof location!=="undefined")location.reload();});
 throw new Error("De bestaande gegevens konden niet worden gelezen. Wis je browseropslag niet; herstel eerst vanuit een geldige back-up.");
}
initFeatures();
initHome();
initPremium();initV113Bulk();initV111();initVectaChoices();initV112TemplatesSearch();initFlowNotifications();
resetPremiumHistory();
document.getElementById("sidebar-search").addEventListener("input",event=>{sidebarQuery=event.target.value;renderProjects();});
document.getElementById("workspace-project-search").addEventListener("input",event=>{workspaceProjectQuery=event.target.value;render();});
document.getElementById("workspace-add-project").addEventListener("click",()=>document.getElementById("new-project").click());
document.getElementById("close-project-settings").addEventListener("click",closeProjectSettings);
document.getElementById("workspace-access-button").addEventListener("click",()=>workspaceAccessDialog(getWorkspace()));
render();
} catch(error) {
console.error("Vecta Flows kon niet starten:",error);
const heading=document.getElementById("project-title");
if(heading){heading.hidden=false;heading.textContent="Vecta Flows - opstartfout";}
const subtitle=document.getElementById("project-subtitle");
if(subtitle){subtitle.hidden=false;subtitle.textContent=String(error.message||error);}
}

function canWriteProjects(){
 if(projectLoadError){showSiteNotice("De lokale gegevens konden niet veilig worden gelezen. Wis je opslag niet; herstel een geldige back-up.");return false;}
 if(localStorage.getItem(storageKey)===projectReadSnapshot&&localStorage.getItem(workspaceKey)===workspaceReadSnapshot)return true;
 warnStale();return false;
}

function warnStale(){if(document.querySelector(".stale-data-dialog"))return;const dialog=siteDialog("Wijzigingen in een ander tabblad","Deze bewerking is niet opgeslagen om nieuwere gegevens te beschermen. Sluit andere bewerktabbladen en herlaad dit tabblad. Exporteer geen verouderde gegevens over je actuele back-up.","!");dialog.classList.add("stale-data-dialog");const footer=element("div","delete-confirm-footer");footer.append(actionButton("Sluiten",()=>dialog.close(),"small-button"),actionButton("Herlaad pagina",()=>{if(typeof location!=="undefined")location.reload();},"primary"));dialog.appendChild(footer);dialog.addEventListener("close",()=>dialog.remove(),{once:true});dialog.showModal();}

function deadlineMatches(node,filter){if(filter==="all"||!filter)return true;const info=deadlineInfo(node);return filter==="soon"?["today","soon"].includes(info.type):info.type===filter;}
function makeSubitemDeadline(task,item,locked){
 const wrap=element("div","subitem-deadline");const input=element("input");input.type="date";input.value=item.date||"";input.disabled=locked;input.setAttribute("aria-label","Deadline subitem "+item.name);const badge=element("small","deadline-label "+deadlineInfo(item).type,deadlineInfo(item).label);
 input.addEventListener("change",()=>{const old=item.date;if(input.value&&item.startDate&&input.value<item.startDate){input.value=old||"";showSiteNotice("De deadline kan niet vóór de startdatum vallen.");return;}item.date=input.value;if(!saveProjects()){item.date=old;input.value=old||"";return;}refreshSubtree(task);});
 wrap.append(input,badge);return wrap;
}
function findNodeContext(node){
 for(const project of projects){if(!canSeeProject(project))continue;for(const task of project.tasks){if(task===node||flattenSubitems(task).includes(node))return {project,task};}}
 return null;
}
function treeStatusSnapshot(task){return [task,...flattenSubitems(task)].map(n=>({n,status:n.status,done:n.done,auto:n.autoCompletedFrom,previous:n.previousOpenStatus}));}
function restoreTreeStatus(snapshot){for(const x of snapshot){x.n.status=x.status;for(const [key,value] of [["done",x.done],["autoCompletedFrom",x.auto],["previousOpenStatus",x.previous]]){if(value===undefined)delete x.n[key];else x.n[key]=value;}}}
function nodePath(root,target){if(root===target)return [root];for(const child of root.subitems||[]){const result=nodePath(child,target);if(result)return [root,...result];}return null;}
function reconcileAncestors(project,task,target,includeTarget=false){
 const path=nodePath(task,target);if(!path)return;
 const valid=id=>id!=="done"&&stepOptions(project).some(([k])=>k===id);
 const ancestors=includeTarget?path:path.slice(0,-1);
 for(const node of ancestors.reverse()){
  const children=flattenSubitems(node);
  const completed=children.length>0&&children.every(x=>x.status==="done");
  if(completed&&node.status!=="done"){node.autoCompletedFrom=node.status;node.previousOpenStatus=node.status;node.status="done";if(Object.hasOwn(node,"done"))node.done=true;}
  else if(!completed&&node.status==="done"&&node.autoCompletedFrom!==undefined){node.status=valid(node.autoCompletedFrom)?node.autoCompletedFrom:"working";delete node.autoCompletedFrom;delete node.previousOpenStatus;if(Object.hasOwn(node,"done"))node.done=false;}
 }
}
function setHierarchyStatus(project,task,target,id){
 if(!project||!canSeeProject(project)||task.archived||!nodePath(task,target)||!stepOptions(project).some(([key])=>key===id))return false;
 const snapshot=treeStatusSnapshot(task);const old=target.status;
 if(old===id)return true;
 target.status=id;delete target.autoCompletedFrom;
 if(id==="done")target.previousOpenStatus=old;else delete target.previousOpenStatus;
 if(Object.hasOwn(target,"done"))target.done=id==="done";
 reconcileAncestors(project,task,target);
 if(!saveProjects()){restoreTreeStatus(snapshot);return false;}
 if(old!==id&&task!==target&&task.status==="done"&&snapshot[0].status!=="done")flowToast("Alle subtaken afgerond · hoofdtaak automatisch afgerond.");
 return true;
}
