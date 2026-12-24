const demoUsers = ["Giovanni", "Eelko", "Rico", "Jan-Peter"];
const settingsKey = "vecta-flows-settings-v1";
const collapsedGroups = new Set();
const maxFileSize = 512 * 1024;
const maxAttachments = 1500 * 1024;
let currentUser = demoUsers[0];
let readNotifications = [];
let detailTaskId = null;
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
parent.subitems.push({ id: newId(), name, status: "todo", done: false, comments: [], subitems: [] });
if (!saveProjects()) { parent.subitems.pop(); return false; }
expandedTasks.add(parent.id);
return true;
}
async function removeNestedItem(parent, item) {
const count = flattenSubitems(item).length;
if (!await confirmDelete("Subitem verwijderen?", "‘" + item.name + "’ wordt definitief verwijderd, inclusief opmerkingen en " + count + " onderliggende subitems.")) return false;
const previous = parent.subitems;
parent.subitems = previous.filter(sub => sub.id !== item.id);
if (!saveProjects()) { parent.subitems = previous; return false; }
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
project.tasks.forEach(task => {
if (!project.groups.includes(task.group)) task.group = project.groups[0];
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
const value = await promptSite("Naam van de nieuwe groep:");
const name = value?.trim();
if (!name) return;
const project = getProject();
if (project.groups.some(group => group.toLowerCase() === name.toLowerCase())) {
showSiteNotice("Deze groep bestaat al.");
return;
}
project.groups.push(name);
saveProjects();
render();
document.getElementById("task-group").value = name;
}
async function renameGroup(group) {
const project = getProject();
const next = (await promptSite("Nieuwe groepsnaam:", group))?.trim();
if (!next || next === group) return;
if (project.groups.some(name => name.toLowerCase() === next.toLowerCase())) {
showSiteNotice("Deze groepsnaam bestaat al.");
return;
}
project.groups = project.groups.map(name => name === group ? next : name);
project.tasks.forEach(task => { if (task.group === group) task.group = next; });
saveProjects();
render();
}
const tableColumns = [
["task", "Taak"], ["people", "Verantwoordelijke"], ["status", "Status"],
["priority", "Prioriteit"], ["deadline", "Deadline"], ["files", "Bestanden"],
["comments", "Opmerkingen"], ["actions", ""]
];
const groupColors = ["#187650", "#365f9a", "#b9812d", "#8667a8", "#48888c"];
async function renameColumn(key, defaultName) {
const project = getProject();
const next = (await promptSite("Nieuwe kolomtitel:", project.columnLabels[key] || defaultName))?.trim();
if (!next) return;
project.columnLabels[key] = next.slice(0, 40);
saveProjects();
renderTasks();
}
function createGroupTaskRow(group, color) {
const row = element("tr", "inline-add-row");
row.style.setProperty("--group-color", color);
const cell = element("td");
cell.colSpan = tableColumns.length;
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
const project = getProject();
project.groups.forEach((group, index) => {
const members = tasks.filter(task => task.group === group);
if (!members.length && activeView === "archive") return;
if (!members.length && (document.getElementById("search").value.trim() || premiumHasFilters())) return;
const color = groupColors[index % groupColors.length];
const key = project.id + "|" + group;
const collapsed = collapsedGroups.has(key);
const headingRow = element("tr", "group-heading");
headingRow.style.setProperty("--group-color", color);
const cell = element("td");
cell.colSpan = tableColumns.length;
const header = element("div", "group-title");
const toggle = actionButton(collapsed ? "▸" : "▾", () => {
if (collapsedGroups.has(key)) collapsedGroups.delete(key);
else collapsedGroups.add(key);
renderTasks();
}, "group-toggle");
toggle.setAttribute("aria-expanded", String(!collapsed));
const label = activeView === "archive" ? element("span", "group-name", group)
: actionButton(group, () => renameGroup(group), "group-name");
label.title = "Klik om de groep te hernoemen";
const subCount = members.reduce((sum, task) => sum + flattenSubitems(task).length, 0);
header.append(toggle, label, element("span", "group-count",
members.length + " taken · " + subCount + " subitems"));
cell.appendChild(header);
headingRow.appendChild(cell);
list.appendChild(headingRow);
if (collapsed) return;
const columns = element("tr", "group-columns");
columns.style.setProperty("--group-color", color);
tableColumns.forEach(([key, title]) => {
const col = element("th");
col.scope = "col";
const text = project.columnLabels[key] || title;
if (text && activeView !== "archive") {
const button = actionButton(text, () => renameColumn(key, title), "column-name");
button.title = "Klik om kolomtitel te wijzigen";
col.appendChild(button);
} else col.textContent = text;
columns.appendChild(col);
});
list.appendChild(columns);
members.forEach(task => {
const rows = addRow(task);
(Array.isArray(rows) ? rows : [rows]).forEach(row => {
row.style.setProperty("--group-color", color);
list.appendChild(row);
});
});
if (activeView !== "archive") list.appendChild(createGroupTaskRow(group, color));
const gap = element("tr", "group-gap");
const gapCell = element("td");
gapCell.colSpan = tableColumns.length;
gap.appendChild(gapCell);
list.appendChild(gap);
});
if (!tasks.length && (premiumHasFilters() || document.getElementById("search").value.trim())) {
const r=element("tr");const td=element("td","premium-no-matches","Geen taken gevonden met deze filters.");td.colSpan=tableColumns.length;r.appendChild(td);list.appendChild(r);
}
if (activeView !== "archive") {
const row = element("tr", "new-group-row");
const cell = element("td");
cell.colSpan = tableColumns.length;
cell.appendChild(actionButton("+ Nieuwe groep", addGroup, "new-group-inline"));
row.appendChild(cell);
list.appendChild(row);
}
}
function taskDetailButton(task) {
return actionButton("↗ Details", () => openTask(task.id), "detail-link");
}
const workspaceKey = "vecta-flows-workspaces-v1";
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
function loadWorkspaceState(state){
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
if(changed)saveProjects();
}
function workspaceState(){return {permissionsVersion:2,workspaces,activeWorkspaceId,activeProjectId,expandedIds:[...expandedWorkspaces]};}
function saveWorkspaceState(){
try{localStorage.setItem(workspaceKey,JSON.stringify(workspaceState()));return true;}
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
document.getElementById("search").value = "";
document.getElementById("deadline-filter").value = "all";
}
function switchWorkspace(id) {
if (!workspaces.some(workspace => workspace.id === id && canSeeWorkspace(workspace))) return;
homeMode = false;
premiumMode = null;
editingHome = false;
workspaceOpenProjectId = null;
workspaceProjectQuery = "";
document.getElementById("workspace-project-search").value = "";
activeWorkspaceId = id;
expandedWorkspaces.clear();
expandedWorkspaces.add(id);
activeProjectId = projects.find(project => project.workspaceId === id && canSeeProject(project))?.id || null;
resetWorkspaceFilters();
render();
}
function createWorkspace(){workspaceAccessDialog();}
async function renameWorkspace(id = activeWorkspaceId) {
const workspace = workspaces.find(w=>w.id===id);
if (!workspace||workspace.owner!==currentUser) return;
const name = (await promptSite("Nieuwe naam:", workspace.name))?.trim();
if (!name || name === workspace.name) return;
if (workspaces.some(w => w.id !== workspace.id && w.name.toLowerCase() === name.toLowerCase())) {
showSiteNotice("Deze werkruimtenaam bestaat al.");
return;
}
workspace.name = name.slice(0, 80);
render();
}
async function renameProject() {
const project = getProject();
if (!project) return;
const name = (await promptSite("Nieuwe projectnaam:", project.name))?.trim();
if (!name) return;
project.name = name.slice(0, 100);
saveProjects();
render();
}
async function deleteProject() {
const project = getProject();
if (!project || project.owner !== currentUser) return;
const taskCount = project.tasks.length;
const message = 'Project "' + project.name + '" verwijderen? ' +
taskCount + ' taken, inclusief subitems, opmerkingen, archief en bestanden, worden definitief verwijderd. ' +
'Maak zo nodig eerst een back-up.';
if (!await confirmDelete("Project verwijderen?", message)) return;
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
const workspace = workspaces.find(w=>w.id===id);
if (!workspace||workspace.owner!==currentUser) return;
if (projects.some(project => project.workspaceId === workspace.id)) {
showSiteNotice("Verplaats of verwijder eerst alle projecten in deze werkruimte. Een werkruimte met borden kan niet worden verwijderd.");
return;
}
if (workspaces.length <= 1) {
showSiteNotice("Vecta Flows heeft altijd minimaal één werkruimte nodig. Maak eerst een nieuwe werkruimte aan of wijzig de naam van deze.");
return;
}
if (!await confirmDelete("Werkruimte verwijderen?", "De lege werkruimte ‘" + workspace.name + "’ wordt definitief verwijderd.")) return;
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
const project = getProject();
if (!project || !id || id === project.workspaceId ||
!workspaces.some(workspace=>workspace.id===id&&canSeeWorkspace(workspace)))return;
const target=workspaces.find(w=>w.id===id);
const added=workspaceAudience(target).filter(u=>!canAccessProjectAs(project,u));
if(added.length&&!await confirmSite("Project verplaatsen?","Ook "+added.join(", ")+" krijgen in de nieuwe werkruimte toegang tot dit project.","Verplaatsen")){render();return;}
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
const project = getProject();
const next = (await promptSite("Nieuwe naam voor deze processtap:", label))?.trim();
if (!next) return;
if (stepOptions(project).some(([other, name]) => other !== id && name.toLowerCase() === next.toLowerCase())) {
showSiteNotice("Deze stap bestaat al.");
return;
}
project.stepLabels[id] = next.slice(0, 60);
saveProjects();
render();
}
async function addStep() {
const input = await promptSite("Hoe heet de nieuwe processtap? Bijvoorbeeld 'Wacht op controle'.");
const label = input?.trim();
if (!label) return;
const project = getProject();
if (stepOptions(project).some(([, name]) => name.toLowerCase() === label.toLowerCase())) {
showSiteNotice("Deze stap bestaat al.");
return;
}
project.steps.push({ id: "step-" + newId(), label: label.slice(0, 60) });
saveProjects();
render();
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
tasks.filter(task => task.date === dateKey(day)).forEach(task => {
cell.appendChild(actionButton(task.name, () => openTask(task.id),
"calendar-task " + deadlineInfo(task).type));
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
container.appendChild(element("span", "mention", part));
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
function openTask(id) {
const result = findTask(id);
if (!result) return;
detailTaskId = id;
renderDetail();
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
const content = document.getElementById("detail-content");
content.replaceChildren();
const info = detailSection("Taakinformatie");
info.appendChild(element("p", "muted", project.name + " · " + (task.archived ? "Archief" : "Actief")));
const label = element("label", "", "Groep");
const groups = element("select");
selectGroups(groups, project, task.group);
groups.disabled = task.archived;
groups.addEventListener("change", () => {
task.group = groups.value;
saveProjects();
render();
});
label.appendChild(groups);
info.appendChild(label);
const ownerLabel = element("label", "", "Verantwoordelijke");
const ownerSelect = makeOwnerSelect(task);
ownerSelect.addEventListener("change", renderTasks);
ownerLabel.appendChild(ownerSelect);
info.appendChild(ownerLabel);
info.appendChild(premiumDetailFields(project, task));
const notesLabel = element("label", "", "Omschrijving");
const description = element("textarea");
description.placeholder = "Beschrijf de taak...";
description.value = task.description;
description.disabled = task.archived;
description.addEventListener("change", () => {
task.description = description.value;
saveProjects();
});
notesLabel.appendChild(description);
info.appendChild(notesLabel);
info.appendChild(makeSubitems(task, task.archived));
content.appendChild(info);
const files = detailSection("Bestanden (" + task.attachments.length + ")");
files.appendChild(element("p", "muted", "Lokaal opgeslagen · maximaal 512 KB per bestand."));
task.attachments.forEach(file => {
const box = element("div", "file-card");
box.appendChild(element("div", "file-name", file.name));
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
renderDetail();
}));
}
box.appendChild(controls);
files.appendChild(box);
});
if (!task.archived) {
const upload = element("input");
upload.type = "file";
upload.setAttribute("aria-label", "Bestand toevoegen");
upload.addEventListener("change", async () => {
const file = upload.files[0];
if (file) await attachFile(task, file);
upload.value = "";
});
files.appendChild(upload);
}
content.appendChild(files);
const comments = detailSection("Opmerkingen (" + task.comments.length + ")");
[...task.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach(comment => {
const box = element("article", "comment-card");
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
const mentionSelect = element("select");
const option = element("option", "", "Iemand taggen...");
option.value = "";
mentionSelect.appendChild(option);
demoUsers.filter(user => user !== currentUser && canAccessProjectAs(project, user)).forEach(user => {
const next = element("option", "", "@" + user);
next.value = user;
mentionSelect.appendChild(next);
});
mentionSelect.addEventListener("change", () => {
if (!mentionSelect.value) return;
message.value += (message.value && !message.value.endsWith(" ") ? " " : "") +
"@" + mentionSelect.value + " ";
mentionSelect.value = "";
message.focus();
});
const submit = element("button", "primary", "Opmerking plaatsen");
submit.type = "submit";
form.append(element("p", "muted", "Plaatsen als " + currentUser + (workspaceForProject(project)?.visibility === "private" ? " · Privéwerkruimte (demo)" : "")), message, mentionSelect, submit);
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
renderNotifications();
});
comments.appendChild(form);
}
content.appendChild(comments);
content.appendChild(premiumActivity(task));
}
function totalFileBytes() {
return projects.reduce((total, project) => total + project.tasks.reduce(
(sub, task) => sub + task.attachments.reduce((sum, file) => sum + file.size, 0), 0), 0);
}
async function attachFile(task, file) {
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
if (!stillThere || stillThere.task !== task || task.archived) return;
if (totalFileBytes() + file.size > maxAttachments) {
showSiteNotice("De lokale bijlagenlimiet is bereikt.");
return;
}
task.attachments.push({
id: newId(), name: file.name, size: file.size, type: file.type || "application/octet-stream",
createdAt: new Date().toISOString(), author, data
});
if (!saveProjects()) task.attachments.pop();
if (detailTaskId === task.id) renderDetail();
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
const section = element("details", "subcomment-panel");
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
const box = element("article", "subcomment-card");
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
form.append(input, submit);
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
function getNotifications() {
const list = [];
projects.filter(canSeeProject).forEach(project => project.tasks.forEach(task => {
const collect = (comments, subitem = null) => comments.forEach(comment => {
if (comment.author !== currentUser && comment.mentions.includes(currentUser)) {
list.push({ project, task, subitem, comment, key: currentUser + "|" + comment.id });
}
});
collect(task.comments);
flattenSubitems(task).forEach(item => collect(item.comments, item));
}));
return list.sort((a, b) => b.comment.createdAt.localeCompare(a.comment.createdAt));
}
function saveSettings() {
try {
localStorage.setItem(settingsKey, JSON.stringify({ currentUser, readNotifications }));
} catch { console.warn("Meldingsinstellingen zijn niet opgeslagen."); }
}
function renderNotifications() {
const notifications = getNotifications();
const unread = notifications.filter(item => !readNotifications.includes(item.key)).length;
document.getElementById("notification-count").textContent = unread;
const list = document.getElementById("notifications-list");
list.replaceChildren();
if (!notifications.length) list.appendChild(element("p", "muted", "Geen meldingen voor " + currentUser + "."));
notifications.forEach(({ project, task, subitem, comment, key }) => {
const card = element("div", "notification-card" + (readNotifications.includes(key) ? "" : " unread"));
card.append(element("strong", "", comment.author + " heeft je getagd"),
element("p", "", workspaceName(project.workspaceId) + " / " + project.name + " / " + task.name + (subitem ? " / " + subitem.name : "")),
element("small", "file-meta", dateTime(comment.createdAt)),
actionButton("Open taak", () => {
if (!readNotifications.includes(key)) readNotifications.push(key);
saveSettings();
document.getElementById("notification-dialog").close();
homeMode = false;
premiumMode = null;
editingHome = false;
activeWorkspaceId = project.workspaceId;
expandedWorkspaces.clear();
expandedWorkspaces.add(activeWorkspaceId);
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
expandedSubComments.add(subitem.id);
}
openTask(task.id);
}));
list.appendChild(card);
});
}
async function exportBackup() {
if (!await confirmSite("Back-up exporteren?", "Deze back-up bevat alle lokale borden, ook privéborden. Bewaar het bestand zorgvuldig.", "Exporteren")) return;
const backup = { version: 1, projects, homeSettings, workspaceState: workspaceState(), settings: { currentUser, readNotifications } };
downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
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
(item.comments === undefined || (Array.isArray(item.comments) && item.comments.every(comment =>
comment && unique(comment.id) && str(comment.author) && str(comment.createdAt) &&
str(comment.text) && Array.isArray(comment.mentions) && comment.mentions.every(str)))) &&
(item.subitems === undefined || validSubitems(item.subitems, project, depth + 1))
);
return data && data.version === 1 && Array.isArray(data.projects) &&
data.projects.every(project =>
project && unique(project.id) && str(project.name) &&
Array.isArray(project.groups) && project.groups.length > 0 && project.groups.every(str) &&
(project.steps === undefined || (Array.isArray(project.steps) && project.steps.every(step => step && str(step.id) && str(step.label) && step.id.startsWith("step-")))) &&
Array.isArray(project.tasks) && project.tasks.every(task =>
task && unique(task.id) && str(task.name) && str(task.owner) &&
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
file.size <= maxFileSize && str(file.data) && /^data:[^,]*;base64,[A-Za-z0-9+/=]*$/.test(file.data))
));
}
async function importBackup(file) {
if (!file) return;
if (file.size > 4 * 1024 * 1024) { showSiteNotice("Back-up is te groot."); return; }
try {
const data = JSON.parse(await file.text());
if (!validBackup(data)) { showSiteNotice("Dit is geen geldige Vecta Flows-back-up."); return; }
if (!await confirmSite("Back-up importeren?", "De back-up vervangt alle huidige lokale projecten. Maak zo nodig eerst een export.", "Vervangen", true)) return;
const incoming = prepareProjects(data.projects);
localStorage.setItem(storageKey, JSON.stringify(incoming));
projects = incoming;
resetPremiumHistory();
if(data.homeSettings && typeof data.homeSettings==="object" && !Array.isArray(data.homeSettings)){
const restored={}; for(const name of demoUsers) if(Object.hasOwn(data.homeSettings,name)) restored[name]=data.homeSettings[name];
homeSettings=restored;homeConfig();saveHome();
}
currentUser = demoUsers.includes(data.settings?.currentUser) ? data.settings.currentUser : demoUsers[0];
readNotifications = Array.isArray(data.settings?.readNotifications) ?
data.settings.readNotifications.filter(item => typeof item === "string") : [];
saveSettings();
document.getElementById("demo-user").value = currentUser;
loadWorkspaceState(data.workspaceState);
homeMode = true;
premiumMode = null;
workspaceOpenProjectId = null;
editingHome = false;
saveWorkspaceState();
activeView = "table";
expandedTasks.clear();
expandedSubComments.clear();
collapsedGroups.clear();
document.getElementById("search").value = "";
document.getElementById("deadline-filter").value = "all";
render();
} catch { showSiteNotice("Importeren is niet gelukt. Controleer het bestand en probeer opnieuw."); }
}
function initFeatures() {
try {
const settings = JSON.parse(localStorage.getItem(settingsKey));
if (demoUsers.includes(settings?.currentUser)) currentUser = settings.currentUser;
if (Array.isArray(settings?.readNotifications)) readNotifications = settings.readNotifications;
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
currentUser = user.value;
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
const homeKey = "vecta-flows-home-v1";
const homeWidgets = {
overview: { title: "Mijn dag in één oogopslag", icon: "◉", subtitle: "Openstaande taken die aan jou zijn toegewezen." },
tasks: { title: "Mijn taken", icon: "✓", subtitle: "Jouw openstaande taken, op urgentie gesorteerd." },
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
try {
const data = JSON.parse(localStorage.getItem(homeKey));
if (data && typeof data === "object" && !Array.isArray(data)) homeSettings = data;
} catch {  }
function homeConfig() {
let config = homeSettings[currentUser];
if (!config || typeof config !== "object" || Array.isArray(config)) config = {};
const raw = Array.isArray(config.widgets) ? config.widgets : homeDefault;
const seen = new Set();
config.widgets = raw.filter(item => item && Object.hasOwn(homeWidgets, item.id) && !seen.has(item.id) && seen.add(item.id))
.map(item => ({ id: item.id, wide: !!item.wide }));
config.favorites = Array.isArray(config.favorites) ? [...new Set(config.favorites.filter(id => typeof id === "string"))] : [];
config.notes = typeof config.notes === "string" ? config.notes.slice(0, 10000) : "";
homeSettings[currentUser] = config;
return config;
}
function saveHome() {
const indicator = document.getElementById("home-save-status");
try {
localStorage.setItem(homeKey, JSON.stringify(homeSettings));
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
const mine = all.filter(({ task }) => task.owner === currentUser);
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
info.append(element("strong", "", task.name), element("small", "", project.name + (task.owner ? " · " + task.owner : "")));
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
} else if (id === "tasks") homeTaskList(body,data.open,"Alles bijgewerkt. Je hebt geen open taken.");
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
document.getElementById("home-edit").textContent=editingHome?"✓ Klaar":"⚙ Home indelen";
document.getElementById("home-edit").setAttribute("aria-pressed",String(editingHome));
document.getElementById("home-edit-tools").hidden=!editingHome;
grid.classList.toggle("editing",editingHome);
grid.replaceChildren();
config.widgets.forEach((widget,index)=>{
const def=homeWidgets[widget.id];
const card=element("article","home-widget"+(widget.wide?" home-widget-wide":""));
card.dataset.widgetId=widget.id;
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
const size=actionButton(widget.wide?"½":"↔",()=>updateHomeWidgets(items=>{items[index].wide=!items[index].wide;}),"home-control");size.title=widget.wide?"Halve breedte":"Volledige breedte";
const hide=actionButton("×",()=>updateHomeWidgets(items=>items.splice(index,1)),"home-control home-control-hide");hide.title="Widget verbergen";
[up,down,size,hide].forEach(b=>b.setAttribute("aria-label",b.title));
controls.append(handle,up,down,size,hide);header.appendChild(controls);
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
const exampleProjects = [
{
id: "p1",
name: "Productontwikkeling",
tasks: [
{ id: "t1", name: "Concept uitwerken", owner: "Giovanni", status: "done", priority: "normal", date: "2027-01-05" },
{ id: "t2", name: "Prototype voorbereiden", owner: "IT", status: "working", priority: "high", date: "2027-01-12" },
{ id: "t3", name: "Kwaliteit testen", owner: "Team", status: "todo", priority: "normal", date: "2027-01-15" }
]
},
{
id: "p2",
name: "Website",
tasks: [
{ id: "t4", name: "Productpagina verbeteren", owner: "Marketing", status: "working", priority: "high", date: "2027-01-08" },
{ id: "t5", name: "Nieuwe foto's selecteren", owner: "", status: "todo", priority: "low", date: "" }
]
},
{
id: "p3",
name: "Interne projecten",
tasks: []
}
];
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
const saved = JSON.parse(localStorage.getItem(storageKey));
if (Array.isArray(saved)) return saved;
} catch (error) {
console.warn("Opgeslagen projecten konden niet worden gelezen.", error);
}
return exampleProjects;
}
let projects = prepareProjects(loadProjects());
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
const staged = stagePremiumHistory();
try {
localStorage.setItem(storageKey, JSON.stringify(projects));
} catch (error) {
staged.rollback();
showSiteNotice("Opslaan is niet gelukt. Maak een back-up en controleer de vrije browseropslag.");
return false;
}
staged.commit();
refreshWorkspaceProjectMetrics();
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
const list=document.getElementById("project-list");list.replaceChildren();
const query=sidebarQuery.trim().toLowerCase();
workspaces.filter(w=>canSeeWorkspace(w)&&w.name.toLowerCase().includes(query)).forEach(workspace=>{
const visible=projects.filter(p=>p.workspaceId===workspace.id&&canSeeProject(p));
const active=workspace.id===activeWorkspaceId&&!homeMode&&!premiumMode;
const shell=element("section","workspace-nav-item"+(active?" active-workspace":""));
const button=actionButton("",()=>switchWorkspace(workspace.id),"workspace-nav-link");
if(active)button.setAttribute("aria-current","page");
button.append(element("span","workspace-nav-icon",workspace.visibility==="private"?"⌑":"▦"),element("span","workspace-nav-name",workspace.name),element("span","workspace-count",String(visible.length)));
button.title=workspace.name;
const more=actionButton("⋯",()=>workspaceMenu(workspace),"workspace-menu-dot");more.title="Opties voor "+workspace.name;more.setAttribute("aria-label",more.title);
shell.append(button,more);list.appendChild(shell);
});
if(query&&!list.children.length)list.appendChild(element("p","workspace-no-projects","Geen werkruimtes gevonden"));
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
const list=document.getElementById("workspace-project-sections");
const panel=document.getElementById("project-panel");
document.getElementById("project-panel-parking").appendChild(panel);
projectMetrics=new Map();
list.replaceChildren();
const visible=projects.filter(p=>p.workspaceId===activeWorkspaceId&&canSeeProject(p));
const query=workspaceProjectQuery.trim().toLowerCase();
const rows=visible.filter(p=>p.name.toLowerCase().includes(query));
document.getElementById("workspace-project-count").textContent=visible.length+" project"+(visible.length===1?"":"en")+" · klik op een project om taken te bekijken";
document.getElementById("workspace-empty").hidden=visible.length>0;
const colors=["#398960","#c59338","#5680a1","#a77eaa","#c77a5b","#568d89"];
rows.forEach((p,index)=>{
const section=element("article","workspace-project-section");
section.style.setProperty("--project-accent",colors[visible.indexOf(p)%colors.length]);
const open=workspaceOpenProjectId===p.id;
if(open)section.classList.add("expanded");
const header=element("div","workspace-project-header");
const toggle=actionButton("",()=>{
if(workspaceOpenProjectId===p.id){workspaceOpenProjectId=null;render();return;}
activeProjectId=p.id;workspaceOpenProjectId=p.id;
resetWorkspaceFilters();render();
},"workspace-project-toggle");
toggle.setAttribute("aria-expanded",String(open));toggle.setAttribute("aria-label",(open?"Inklappen ":"Uitklappen ")+p.name);
const title=element("span","workspace-project-title");
const count=element("small","workspace-project-count");
const name=element("strong","",p.name);
title.append(name,count);
toggle.append(element("span","workspace-project-arrow",open?"▾":"▸"),title);
header.appendChild(toggle);
const metric=(label)=>{const box=element("div","workspace-metric");const value=element("div","workspace-metric-value");box.append(element("span","workspace-metric-label",label),value);header.appendChild(box);return value;};
const nodes={count,deadline:metric("Deadline"),files:metric("Bestanden"),status:metric("Status"),priority:metric("Prioriteit"),progress:metric("Voortgang")};
projectMetrics.set(p.id,nodes);writeProjectMetrics(p,nodes);
const gearCell=element("div","workspace-project-gear-cell");
const gear=actionButton("⚙",()=>openProjectSettings(p),"workspace-project-gear");
gear.title="Projectinstellingen";gear.setAttribute("aria-label","Instellingen voor "+p.name);
gearCell.appendChild(gear);header.appendChild(gearCell);
section.appendChild(header);
if(open&&project&&project.id===p.id)section.appendChild(panel);
list.appendChild(section);
});
if(visible.length&&!rows.length)list.appendChild(element("div","workspace-project-no-results","Geen projecten gevonden. Pas je zoekterm aan."));
return !!project&&workspaceOpenProjectId===project.id&&rows.some(p=>p.id===project.id);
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
if (field === "name") input.className = "task-title";
if (field === "owner") input.placeholder = "Niet toegewezen";
input.addEventListener("change", () => {
if (field === "name" && !input.value.trim()) {
input.value = task[field];
return;
}
task[field] = input.value.trim();
saveProjects();
});
return input;
}
function makeSelect(task, field, options) {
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
task[field] = select.value;
select.className = field + " " + (field === "status" ? stepClass(select.value) : select.value);
saveProjects();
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
function makeSubitems(task, locked = false, parent = task, depth = 0) {
const details = element("details", "task-details" + (depth ? " nested-details" : ""));
details.open = expandedTasks.has(parent.id);
details.addEventListener("toggle", () => {
if (details.open) expandedTasks.add(parent.id);
else expandedTasks.delete(parent.id);
});
const summary = element("summary");
const descendants = flattenSubitems(parent);
const done = descendants.filter(item => item.status === "done").length;
summary.textContent = "Subitems " + done + "/" + descendants.length;
details.appendChild(summary);
const list = element("div", "subitems-list");
(parent.subitems || []).forEach(item => {
const block = element("div", "subitem-block");
const row = element("div", "subitem");
const name = makeInput(item, "name", "text", "Naam subitem");
name.disabled = locked;
const status = element("select");
status.setAttribute("aria-label", "Status subitem");
status.disabled = locked;
stepOptions(getProject()).forEach(([value, label]) => {
const option = element("option", "", label);
option.value = value;
status.appendChild(option);
});
status.value = item.status;
status.className = "status " + stepClass(item.status);
row.classList.toggle("checked", item.done);
status.addEventListener("change", () => {
item.status = status.value;
item.done = item.status === "done";
saveProjects();
refreshSubtree(task);
});
row.append(name, status);
if (!locked) row.appendChild(actionButton("×", async () => {
if (await removeNestedItem(parent, item)) refreshSubtree(task);
}, "delete"));
block.append(row, makeSubComments(task, item, locked));
if (item.subitems?.length || (!locked && depth + 1 < maxSubitemDepth)) {
block.appendChild(makeSubitems(task, locked, item, depth + 1));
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
task.archived = !task.archived;
saveProjects();
render();
});
actions.appendChild(archive);
if (task.archived) {
const remove = document.createElement("button");
remove.type = "button";
remove.className = "delete";
remove.textContent = "×";
remove.setAttribute("aria-label", "Definitief verwijderen");
remove.addEventListener("click", async () => {
const project = getProject();
if (!project || !task.archived) return;
if (!await confirmDelete("Taak verwijderen?", "‘" + task.name + "’ wordt definitief verwijderd, inclusief subitems, opmerkingen en bestanden. Dit kan niet worden teruggedraaid.")) return;
const previous = project.tasks;
project.tasks = previous.filter(item => item.id !== task.id);
if (!saveProjects()) { project.tasks = previous; return; }
expandedTasks.delete(task.id);
render();
});
actions.appendChild(remove);
}
return actions;
}
function visibleTasks() {
const search = document.getElementById("search").value.toLowerCase().trim();
const filter = document.getElementById("deadline-filter").value;
const result = getProject().tasks.filter(task => {
const inArchive = activeView === "archive";
if (task.archived !== inArchive) return false;
const combined = [task.name, task.owner, ...flattenSubitems(task).map(item => item.name)]
.join(" ").toLowerCase();
if (!combined.includes(search) || !premiumTaskMatches(task)) return false;
if (inArchive || filter === "all") return true;
const info = deadlineInfo(task);
if (filter === "soon") {
return info.type === "today" || info.type === "soon";
}
return info.type === filter;
});
return sortPremiumTasks(result, document.getElementById("premium-sort").value);
}
function initials(name) {
return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "–";
}
function makeOwnerSelect(task) {
const project = findTask(task.id)?.project || getProject();
const select = element("select", "owner-select");
select.setAttribute("aria-label", "Verantwoordelijke");
select.disabled = task.archived;
const empty = element("option", "", "Niet toegewezen");
empty.value = "";
select.appendChild(empty);
const allowed = demoUsers.filter(user => canAccessProjectAs(project, user));
allowed.forEach(user => {
const option = element("option", "", user);
option.value = user;
select.appendChild(option);
});
if (task.owner && !allowed.includes(task.owner)) {
const legacy = element("option", "", task.owner + " (oude toewijzing)");
legacy.value = task.owner;
legacy.disabled = true;
select.appendChild(legacy);
}
select.value = task.owner || "";
select.addEventListener("change", () => {
const chosen = select.value;
if (chosen && !allowed.includes(chosen)) {
select.value = task.owner || "";
return;
}
const previous = task.owner;
task.owner = chosen;
if (!saveProjects()) {
task.owner = previous;
select.value = previous || "";
}
});
return select;
}
function makePeople(task) {
const wrap = element("div", "people-cell");
const avatar = element("span", "person-avatar", initials(task.owner || ""));
const owner = makeOwnerSelect(task);
owner.addEventListener("change", () => { avatar.textContent = initials(task.owner || ""); });
wrap.append(avatar, owner);
return wrap;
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
openTask(task.id);
}
function subitemStatus(task, item) {
const status = element("select");
status.className = "status " + stepClass(item.status);
status.disabled = task.archived;
status.setAttribute("aria-label", "Status subitem");
stepOptions(getProject()).forEach(([id, label]) => {
const option = element("option", "", label);
option.value = id;
status.appendChild(option);
});
status.value = item.status;
status.addEventListener("change", () => {
item.status = status.value;
item.done = item.status === "done";
saveProjects();
renderTasks();
});
return status;
}
function renderSubRows(task, parent = task, depth = 1) {
const rows = [];
(parent.subitems || []).forEach(item => {
const row = element("tr", "nested-task-row");
row.style.setProperty("--sub-depth", Math.min(depth, maxSubitemDepth));
const title = element("div", "nested-task-title");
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
addCell(row, title);
addCell(row, element("span", "muted", depth > 1 ? "Niveau " + depth : "Subitem"));
addCell(row, subitemStatus(task, item));
addCell(row, element("span", "muted", "–"));
addCell(row, element("span", "muted", "–"));
addCell(row, element("span", "muted", "–"));
addCell(row, actionButton("💬 " + item.comments.length, () => openSubitem(task, item), "counter-button"));
if (!task.archived) {
addCell(row, actionButton("×", async () => {
if (await removeNestedItem(parent, item)) { renderTasks(); renderNotifications(); }
}, "delete"));
} else addCell(row, element("span"));
rows.push(row);
if (expandedTasks.has(item.id)) rows.push(...renderSubRows(task, item, depth + 1));
});
if (!task.archived && depth <= maxSubitemDepth) {
const row = element("tr", "nested-task-row nested-add-row");
row.style.setProperty("--sub-depth", depth);
const cell = element("td");
cell.colSpan = 8;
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
const row = element("tr", "main-task-row");
const title = element("div", "task-title-cell");
const expanded = expandedTasks.has(task.id);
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
title.append(toggle, name, count, actionButton("↗", () => openTask(task.id), "open-task-icon"));
addCell(row, title);
addCell(row, makePeople(task));
addCell(row, makeStatusRollup(task));
const priority = makeSelect(task, "priority", priorityOptions);
priority.disabled = task.archived;
addCell(row, priority);
addCell(row, makeDeadline(task, task.archived));
addCell(row, actionButton("📎 " + task.attachments.length, () => openTask(task.id), "counter-button"));
addCell(row, actionButton("💬 " + task.comments.length, () => openTask(task.id), "counter-button"));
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
const card = document.createElement("article");
card.className = "kanban-card";
card.draggable = true;
card.addEventListener("dragstart", event => {
event.dataTransfer.setData("text/plain", task.id);
event.dataTransfer.effectAllowed = "move";
});
const name = makeInput(task, "name", "text", "Taaknaam");
const owner = makeOwnerSelect(task);
const ownerLabel = document.createElement("span");
ownerLabel.className = "card-field";
ownerLabel.textContent = "Verantwoordelijke";
const deadlineLabel = document.createElement("span");
deadlineLabel.className = "card-field";
deadlineLabel.textContent = "Deadline";
const controls = document.createElement("div");
controls.className = "card-controls";
controls.append(
makeSelect(task, "status", stepOptions(getProject())),
makeSelect(task, "priority", priorityOptions)
);
card.append(name, ownerLabel, owner, deadlineLabel, makeDeadline(task),
controls, taskDetailButton(task), element("p", "muted", task.group), makeSubitems(task), makeActions(task));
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
task.status = status;
saveProjects();
render();
});
board.appendChild(column);
});
}
function renderTasks() {
if (!getProject()) return;
syncPremiumFilters();
const tasks = visibleTasks();
document.getElementById("premium-filter-count").textContent=tasks.length+" taken";
const isKanban = activeView === "kanban";
const isArchive = activeView === "archive";
const isCalendar = activeView === "calendar";
document.getElementById("table-view").hidden = isKanban || isCalendar;
document.getElementById("kanban-view").hidden = !isKanban;
document.getElementById("calendar-view").hidden = !isCalendar;
document.getElementById("task-form").hidden = isArchive || activeView === "table";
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
if (isKanban) {
renderKanban(tasks);
} else if (isCalendar) {
renderCalendar(tasks);
} else {
renderTable(tasks);
}
document.getElementById("empty-message").hidden =
isKanban || isCalendar || activeView === "table" || tasks.length !== 0;
}
function render() {
ensureAccessibleProject();
const project=getProject();
if(workspaceOpenProjectId&&(!project||project.id!==workspaceOpenProjectId))workspaceOpenProjectId=null;
renderWorkspaces();renderProjects();saveWorkspaceState();
const homeNav=document.getElementById("home-nav");
homeNav.classList.toggle("active",homeMode);
if(homeMode)homeNav.setAttribute("aria-current","page");else homeNav.removeAttribute("aria-current");
document.getElementById("home-page").hidden=!homeMode||!!premiumMode;
document.getElementById("workspace-page").hidden=homeMode||!!premiumMode;
document.getElementById("premium-page").hidden=!premiumMode;
renderPremiumNavigation();
const heading=document.getElementById("project-title");
const subtitle=document.getElementById("project-subtitle");
if(premiumMode){
document.getElementById("project-panel-parking").appendChild(document.getElementById("project-panel"));
renderPremiumPage();renderNotifications();return;
}
if(homeMode){
document.getElementById("workspace-location").textContent="Home";
heading.textContent="Home";heading.hidden=true;subtitle.hidden=true;
document.getElementById("project-panel-parking").appendChild(document.getElementById("project-panel"));
renderHome();renderNotifications();return;
}
const workspace=getWorkspace();
heading.textContent=workspace.name;heading.hidden=false;subtitle.hidden=false;
subtitle.textContent="Beheer alle projecten en taken in deze werkruimte.";
const badge=document.getElementById("workspace-access-badge");
badge.textContent=workspace.visibility==="private"?"🔒 Privé · "+workspaceAudience(workspace).length+" gebruiker(s)":"● Gedeeld";
badge.className="workspace-access-badge "+workspace.visibility;
badge.title="Eigenaar: "+workspace.owner;
const accessButton=document.getElementById("workspace-access-button");
accessButton.disabled=workspace.owner!==currentUser;
accessButton.title=accessButton.disabled?"Alleen de eigenaar kan toegang beheren":"Toegang en delen";
renderWorkspaceOverview();
const open=renderWorkspaceSections(project);
["project-summary","project-board"].forEach(id=>document.getElementById(id).hidden=!open);
document.getElementById("project-tools").hidden=!open;
if(open&&document.getElementById("project-settings-dialog").open)document.getElementById("project-settings-title").textContent=project.name;
if(open){renderPrivacy(project);renderGroupOptions();renderSummary();renderTasks();}
renderNotifications();
}
function addTaskToGroup(rawName, group) {
const project = getProject();
const name = rawName.trim();
if (!project || !name || !project.groups.includes(group)) return;
project.tasks.push({
id: newId(), name, owner: "", status: "todo", priority: "normal", date: "",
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
stepLabels: {}, columnLabels: {}, tasks: [], owner: currentUser, visibility, members: [...workspaceAudience(workspace).filter(u=>u!==currentUser)]
};
projects.push(project);
if (!saveProjects()) { projects.pop(); return; }
activeProjectId = project.id;
workspaceOpenProjectId = project.id;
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
renderTasks();
});
});
const originalProject = projects.find(project => project.id === "p1");
if (originalProject && originalProject.name === "Managementdashboard") {
originalProject.name = "Productontwikkeling";
saveProjects();
}
try {
initFeatures();
initHome();
initPremium();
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
