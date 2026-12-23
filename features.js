// Vecta Flows - groepen, kalender, taakdetails en demo-meldingen.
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

// Bestaande taken aanvullen zonder ze te wissen.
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
      if (!Array.isArray(task.subitems)) task.subitems = [];
      task.subitems.forEach(item => {
        if (typeof item.status !== "string") item.status = item.done ? "done" : "todo";
        if (!Array.isArray(item.comments)) item.comments = [];
        item.done = item.status === "done";
      });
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

function addGroup() {
  const value = prompt("Naam van de nieuwe groep:");
  const name = value?.trim();
  if (!name) return;
  const project = getProject();
  if (project.groups.some(group => group.toLowerCase() === name.toLowerCase())) {
    alert("Deze groep bestaat al.");
    return;
  }
  project.groups.push(name);
  saveProjects();
  render();
  document.getElementById("task-group").value = name;
}

function renameGroup(group) {
  const project = getProject();
  const next = prompt("Nieuwe groepsnaam:", group)?.trim();
  if (!next || next === group) return;
  if (project.groups.some(name => name.toLowerCase() === next.toLowerCase())) {
    alert("Deze groepsnaam bestaat al.");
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

function renameColumn(key, defaultName) {
  const project = getProject();
  const next = prompt("Nieuwe kolomtitel:", project.columnLabels[key] || defaultName)?.trim();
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
    if (!members.length && document.getElementById("search").value.trim()) return;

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
    const subCount = members.reduce((sum, task) => sum + task.subitems.length, 0);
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


// Werkruimtes - bestaande projecten blijven in dezelfde browseropslag.
const workspaceKey = "vecta-flows-workspaces-v1";
const standardWorkspace = { id: "ws-standard", name: "Algemene werkruimte" };
let workspaces = [{ ...standardWorkspace }];
let activeWorkspaceId = standardWorkspace.id;

function cleanWorkspaceState(state) {
  const candidates = Array.isArray(state?.workspaces) ? state.workspaces : [];
  const ids = new Set();
  const names = new Set();
  const valid = candidates.filter(item => {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string" ||
        !item.id || !item.name.trim() || ids.has(item.id) || names.has(item.name.trim().toLowerCase())) return false;
    ids.add(item.id);
    names.add(item.name.trim().toLowerCase());
    return true;
  });
  return {
    workspaces: valid.length ? valid.map(item => ({ id: item.id, name: item.name.trim() })) : [{ ...standardWorkspace }],
    activeWorkspaceId: state?.activeWorkspaceId,
    activeProjectId: state?.activeProjectId
  };
}

function loadWorkspaceState(state) {
  const result = cleanWorkspaceState(state);
  workspaces = result.workspaces;
  let changed = false;
  projects.forEach(project => {
    if (!workspaces.some(workspace => workspace.id === project.workspaceId)) {
      project.workspaceId = workspaces[0].id;
      changed = true;
    }
  });
  activeWorkspaceId = workspaces.some(w => w.id === result.activeWorkspaceId) ?
    result.activeWorkspaceId : workspaces[0].id;
  const members = projects.filter(project => project.workspaceId === activeWorkspaceId && canSeeProject(project));
  activeProjectId = members.some(project => project.id === result.activeProjectId) ?
    result.activeProjectId : members[0]?.id || null;
  if (changed) saveProjects();
}

function workspaceState() {
  return { workspaces, activeWorkspaceId, activeProjectId };
}

function saveWorkspaceState() {
  try {
    localStorage.setItem(workspaceKey, JSON.stringify(workspaceState()));
    return true;
  } catch {
    alert("Werkruimte-instellingen konden niet worden opgeslagen.");
    return false;
  }
}

function canAccessProjectAs(project, user) {
  return project.visibility !== "private" || project.owner === user ||
    (Array.isArray(project.members) && project.members.includes(user));
}

function canSeeProject(project) {
  return canAccessProjectAs(project, currentUser);
}

function allowedMentions(project, text) {
  return getMentions(text).filter(user => canAccessProjectAs(project, user));
}

function ensureAccessibleProject() {
  const visible = projects.filter(project => project.workspaceId === activeWorkspaceId && canSeeProject(project));
  if (!visible.some(project => project.id === activeProjectId)) activeProjectId = visible[0]?.id || null;
}

function renderPrivacy(project) {
  const select = document.getElementById("project-visibility");
  const label = document.getElementById("visibility-label");
  if (!project) return;
  select.value = project.visibility;
  select.disabled = project.owner !== currentUser;
  const count = project.members?.length || 0;
  label.textContent = project.visibility === "private"
    ? (count ? "🔒 " + (count + 1) + " gebruikers" : "🔒 Alleen " + project.owner)
    : "● Gedeeld";
  label.title = project.visibility === "private"
    ? "Eigenaar: " + project.owner + (count ? " · Toegang: " + project.members.join(", ") : "")
    : "Toegankelijk voor alle demo-gebruikers";
  const share = document.getElementById("share-project");
  share.hidden = project.visibility !== "private";
  share.disabled = project.owner !== currentUser;
  share.title = share.disabled ? "Alleen de eigenaar kan toegang beheren" : "Geselecteerde gebruikers uitnodigen";
  label.className = "visibility-label " + project.visibility;
  const remove = document.getElementById("delete-project");
  remove.disabled = project.owner !== currentUser;
  remove.title = remove.disabled ? "Alleen de eigenaar kan dit bord verwijderen" : "Project verwijderen";
}

function setVisibility(value) {
  const project = getProject();
  if (!project || project.owner !== currentUser || !["shared", "private"].includes(value)) return;
  const previous = project.visibility;
  project.visibility = value;
  if (!saveProjects()) project.visibility = previous;
  render();
}

// Het privébord is deelbaar met een selecte lijst demo-gebruikers.
function setBoardMembers(project, members) {
  if (!project || project.owner !== currentUser || project.visibility !== "private") return false;
  const before = project.members || [];
  const allowed = [...new Set(members.filter(user => demoUsers.includes(user) && user !== project.owner))];
  project.members = allowed;
  if (!saveProjects()) { project.members = before; return false; }
  render();
  return true;
}

function openShareDialog() {
  const project = getProject();
  if (!project || project.visibility !== "private" || project.owner !== currentUser) return;
  document.getElementById("share-title").textContent = 'Delen: ' + project.name;
  document.getElementById("share-owner").textContent = "Eigenaar: " + project.owner;
  const list = document.getElementById("share-members");
  list.replaceChildren();
  demoUsers.filter(user => user !== project.owner).forEach(user => {
    const row = element("label", "share-member");
    const avatar = element("span", "person-avatar", user.slice(0, 2).toUpperCase());
    const name = element("span", "share-name", user);
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.value = user;
    checkbox.checked = (project.members || []).includes(user);
    row.append(avatar, name, checkbox);
    list.appendChild(row);
  });
  document.getElementById("share-dialog").showModal();
}

function initSharing() {
  document.getElementById("share-project").addEventListener("click", openShareDialog);
  ["close-share", "cancel-share"].forEach(id => {
    document.getElementById(id).addEventListener("click", () => document.getElementById("share-dialog").close());
  });
  document.getElementById("share-form").addEventListener("submit", event => {
    event.preventDefault();
    const selected = [...document.getElementById("share-members").querySelectorAll('input[type="checkbox"]:checked')]
      .map(input => input.value);
    if (setBoardMembers(getProject(), selected)) document.getElementById("share-dialog").close();
  });
}

function getWorkspace() {
  return workspaces.find(workspace => workspace.id === activeWorkspaceId) || workspaces[0];
}

function workspaceName(id) {
  return workspaces.find(workspace => workspace.id === id)?.name || "Algemene werkruimte";
}

function resetWorkspaceFilters() {
  activeView = "table";
  document.getElementById("search").value = "";
  document.getElementById("deadline-filter").value = "all";
}

function switchWorkspace(id) {
  if (!workspaces.some(workspace => workspace.id === id)) return;
  activeWorkspaceId = id;
  activeProjectId = projects.find(project => project.workspaceId === id && canSeeProject(project))?.id || null;
  resetWorkspaceFilters();
  render();
}

function createWorkspace() {
  const name = prompt("Hoe heet de nieuwe werkruimte?")?.trim();
  if (!name) return;
  if (workspaces.some(w => w.name.toLowerCase() === name.toLowerCase())) {
    alert("Deze werkruimte bestaat al.");
    return;
  }
  const workspace = { id: "ws-" + newId(), name: name.slice(0, 80) };
  workspaces.push(workspace);
  switchWorkspace(workspace.id);
}

function renameWorkspace() {
  const workspace = getWorkspace();
  const name = prompt("Nieuwe naam:", workspace.name)?.trim();
  if (!name || name === workspace.name) return;
  if (workspaces.some(w => w.id !== workspace.id && w.name.toLowerCase() === name.toLowerCase())) {
    alert("Deze werkruimtenaam bestaat al.");
    return;
  }
  workspace.name = name.slice(0, 80);
  render();
}

function renameProject() {
  const project = getProject();
  if (!project) return;
  const name = prompt("Nieuwe projectnaam:", project.name)?.trim();
  if (!name) return;
  project.name = name.slice(0, 100);
  saveProjects();
  render();
}

// Verwijder bewust: eerst bevestigen, daarna persistent opslaan.
function deleteProject() {
  const project = getProject();
  if (!project || project.owner !== currentUser) return;
  const taskCount = project.tasks.length;
  const message = 'Project "' + project.name + '" verwijderen? ' +
    taskCount + ' taken, inclusief subitems, opmerkingen, archief en bestanden, worden definitief verwijderd. ' +
    'Maak zo nodig eerst een back-up.';
  if (!confirm(message)) return;
  const previous = projects;
  projects = projects.filter(item => item.id !== project.id);
  if (!saveProjects()) {
    projects = previous;
    return;
  }
  activeProjectId = null;
  expandedTasks.clear();
  expandedSubComments.clear();
  collapsedGroups.clear();
  detailTaskId = null;
  resetWorkspaceFilters();
  ensureAccessibleProject();
  render();
}

function deleteWorkspace() {
  const workspace = getWorkspace();
  // Controleer ook privéborden die niet zichtbaar zijn voor de demo-gebruiker.
  if (projects.some(project => project.workspaceId === workspace.id)) {
    alert("Verplaats of verwijder eerst alle projecten in deze werkruimte. Een werkruimte met borden kan niet worden verwijderd.");
    return;
  }
  if (workspaces.length <= 1) {
    alert("Vecta Flows heeft altijd minimaal één werkruimte nodig. Maak eerst een nieuwe werkruimte aan of wijzig de naam van deze.");
    return;
  }
  if (!confirm('De lege werkruimte "' + workspace.name + '" definitief verwijderen?')) return;
  const previous = workspaceState();
  workspaces = workspaces.filter(item => item.id !== workspace.id);
  activeWorkspaceId = workspaces[0].id;
  activeProjectId = projects.find(project => project.workspaceId === activeWorkspaceId && canSeeProject(project))?.id || null;
  if (!saveWorkspaceState()) {
    workspaces = previous.workspaces;
    activeWorkspaceId = previous.activeWorkspaceId;
    activeProjectId = previous.activeProjectId;
    return;
  }
  resetWorkspaceFilters();
  render();
}

function moveProject(id) {
  const project = getProject();
  if (!project || !id || id === project.workspaceId ||
      !workspaces.some(workspace => workspace.id === id)) return;
  const previous = project.workspaceId;
  project.workspaceId = id;
  if (!saveProjects()) {
    project.workspaceId = previous;
    render();
    return;
  }
  activeWorkspaceId = id;
  activeProjectId = project.id;
  resetWorkspaceFilters();
  render();
}

function renderWorkspaces() {
  const select = document.getElementById("workspace-select");
  const move = document.getElementById("move-project");
  select.replaceChildren();
  move.replaceChildren();
  const placeholder = element("option", "", "Verplaats project naar...");
  placeholder.value = "";
  move.appendChild(placeholder);
  workspaces.forEach(workspace => {
    const option = element("option", "", workspace.name);
    option.value = workspace.id;
    select.appendChild(option);
    if (workspace.id !== activeWorkspaceId) {
      const other = element("option", "", workspace.name);
      other.value = workspace.id;
      move.appendChild(other);
    }
  });
  select.value = activeWorkspaceId;
  move.value = "";
  move.disabled = workspaces.length < 2;
  document.getElementById("workspace-location").textContent = getWorkspace().name;
}

function initWorkspaces() {
  let state;
  try { state = JSON.parse(localStorage.getItem(workspaceKey)); }
  catch { state = null; }
  loadWorkspaceState(state);
  document.getElementById("workspace-select").addEventListener("change", event => switchWorkspace(event.target.value));
  document.getElementById("new-workspace").addEventListener("click", createWorkspace);
  document.getElementById("rename-workspace").addEventListener("click", renameWorkspace);
  document.getElementById("rename-project").addEventListener("click", renameProject);
  document.getElementById("delete-project").addEventListener("click", deleteProject);
  document.getElementById("delete-workspace").addEventListener("click", deleteWorkspace);
  document.getElementById("move-project").addEventListener("change", event => moveProject(event.target.value));
  document.getElementById("empty-new-project").addEventListener("click", () => document.getElementById("new-project").click());
}

// Projectspecifieke processtappen, naast de vier standaardstatussen.
function stepOptions(project) {
  const custom = project.steps.map(step => [step.id, step.label]);
  const options = [statusOptions[0], statusOptions[1], ...custom, statusOptions[2], statusOptions[3]];
  return options.map(([id, label]) => [id, typeof project.stepLabels[id] === "string" ? project.stepLabels[id] : label]);
}

function renameStep(id, label) {
  const project = getProject();
  const next = prompt("Nieuwe naam voor deze processtap:", label)?.trim();
  if (!next) return;
  if (stepOptions(project).some(([other, name]) => other !== id && name.toLowerCase() === next.toLowerCase())) {
    alert("Deze stap bestaat al.");
    return;
  }
  project.stepLabels[id] = next.slice(0, 60);
  saveProjects();
  render();
}

function addStep() {
  const input = prompt("Hoe heet de nieuwe processtap? Bijvoorbeeld 'Wacht op controle'.");
  const label = input?.trim();
  if (!label) return;
  const project = getProject();
  if (stepOptions(project).some(([, name]) => name.toLowerCase() === label.toLowerCase())) {
    alert("Deze stap bestaat al.");
    return;
  }
  project.steps.push({ id: "step-" + newId(), label: label.slice(0, 60) });
  saveProjects();
  render();
}

function stepClass(value) {
  return ["todo", "working", "done", "blocked"].includes(value) ? value : "custom-step";
}

// Kalender: deadlines uit hetzelfde takenbestand.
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

// Opmerkingen en @vermeldingen.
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
      controls.appendChild(actionButton("Verwijderen", () => {
        if (!confirm("Dit bestand verwijderen?")) return;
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
  // Oudste eerst: een doorlopend taaklogboek.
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
    form.append(element("p", "muted", "Plaatsen als " + currentUser + (project.visibility === "private" ? " · Privébord (demo)" : "")), message, mentionSelect, submit);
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
}

function totalFileBytes() {
  return projects.reduce((total, project) => total + project.tasks.reduce(
    (sub, task) => sub + task.attachments.reduce((sum, file) => sum + file.size, 0), 0), 0);
}

async function attachFile(task, file) {
  if (file.size > maxFileSize || totalFileBytes() + file.size > maxAttachments) {
    alert("Dit bestand is te groot voor de lokale proefversie. Maximaal 512 KB per bestand en ongeveer 1,5 MB totaal.");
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
      alert("De lokale bijlagenlimiet is bereikt.");
      return;
    }
    task.attachments.push({
      id: newId(), name: file.name, size: file.size, type: file.type || "application/octet-stream",
      createdAt: new Date().toISOString(), author, data
    });
    if (!saveProjects()) task.attachments.pop();
    if (detailTaskId === task.id) renderDetail();
  } catch (error) {
    alert("Het bestand kon niet worden gelezen.");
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
  catch { alert("Bestand kon niet worden geopend."); }
}

function viewAttachment(file) {
  const safe = ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"];
  if (!safe.includes(file.type)) return downloadAttachment(file);
  try {
    const url = URL.createObjectURL(fileBlob(file, file.type));
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { alert("Bestand kon niet worden bekeken."); }
}


// Een zelfstandig opmerkingenlogboek per subitem.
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

// Meldingen afleiden uit opmerkingen, voor de actieve demo-gebruiker.
function getNotifications() {
  const list = [];
  projects.filter(canSeeProject).forEach(project => project.tasks.forEach(task => {
    const collect = (comments, subitem = null) => comments.forEach(comment => {
      if (comment.author !== currentUser && comment.mentions.includes(currentUser)) {
        list.push({ project, task, subitem, comment, key: currentUser + "|" + comment.id });
      }
    });
    collect(task.comments);
    task.subitems.forEach(item => collect(item.comments, item));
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
        activeWorkspaceId = project.workspaceId;
        activeProjectId = project.id;
        activeView = task.archived ? "archive" : "table";
        document.getElementById("search").value = "";
        document.getElementById("deadline-filter").value = "all";
        render();
        if (subitem) {
          expandedTasks.add(task.id);
          expandedSubComments.add(subitem.id);
        }
        openTask(task.id);
      }));
    list.appendChild(card);
  });
}

// Back-ups bevatten alle projectgegevens, inclusief bijlagen.
function exportBackup() {
  if (!confirm("Deze back-up bevat ALLE lokale borden, ook privéborden. Bewaar het bestand zorgvuldig. Doorgaan?")) return;
  const backup = { version: 1, projects, workspaceState: workspaceState(), settings: { currentUser, readNotifications } };
  downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
    "vecta-flows-backup-" + dateKey(new Date()) + ".json");
}

function validBackup(data) {
  const str = value => typeof value === "string";
  const ids = new Set();
  const unique = id => str(id) && id.length > 0 && !ids.has(id) && !!ids.add(id);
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
        task.subitems.every(item => item && unique(item.id) && str(item.name) && typeof item.done === "boolean" &&
          (item.status === undefined || ["todo", "working", "done", "blocked"].includes(item.status) || (project.steps || []).some(step => step.id === item.status)) &&
          (item.comments === undefined || (Array.isArray(item.comments) && item.comments.every(comment =>
            comment && unique(comment.id) && str(comment.author) && str(comment.createdAt) &&
            str(comment.text) && Array.isArray(comment.mentions) && comment.mentions.every(str))))) &&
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
  if (file.size > 4 * 1024 * 1024) { alert("Back-up is te groot."); return; }
  try {
    const data = JSON.parse(await file.text());
    if (!validBackup(data)) { alert("Dit is geen geldige Vecta Flows-back-up."); return; }
    if (!confirm("De back-up vervangt alle huidige lokale projecten. Heb je zo nodig eerst een export gemaakt?")) return;
    const incoming = prepareProjects(data.projects);
    localStorage.setItem(storageKey, JSON.stringify(incoming));
    projects = incoming;
    currentUser = demoUsers.includes(data.settings?.currentUser) ? data.settings.currentUser : demoUsers[0];
    readNotifications = Array.isArray(data.settings?.readNotifications) ?
      data.settings.readNotifications.filter(item => typeof item === "string") : [];
    saveSettings();
    document.getElementById("demo-user").value = currentUser;
    loadWorkspaceState(data.workspaceState);
    saveWorkspaceState();
    activeView = "table";
    expandedTasks.clear();
    expandedSubComments.clear();
    collapsedGroups.clear();
    document.getElementById("search").value = "";
    document.getElementById("deadline-filter").value = "all";
    render();
  } catch { alert("Importeren is niet gelukt. Controleer het bestand en probeer opnieuw."); }
}

// Nieuwe knoppen eenmalig verbinden.
function initFeatures() {
  try {
    const settings = JSON.parse(localStorage.getItem(settingsKey));
    if (demoUsers.includes(settings?.currentUser)) currentUser = settings.currentUser;
    if (Array.isArray(settings?.readNotifications)) readNotifications = settings.readNotifications;
  } catch { /* Gebruik de standaardinstellingen. */ }
  initWorkspaces();
  initSharing();

  const user = document.getElementById("demo-user");
  demoUsers.forEach(name => {
    const option = element("option", "", name);
    option.value = name;
    user.appendChild(option);
  });
  user.value = currentUser;
  user.addEventListener("change", () => {
    currentUser = user.value;
    saveSettings();
    const detail = document.getElementById("task-dialog");
    if (detail.open) detail.close();
    const share = document.getElementById("share-dialog");
    if (share.open) share.close();
    detailTaskId = null;
    ensureAccessibleProject();
    resetWorkspaceFilters();
    render();
  });

  document.getElementById("project-visibility").addEventListener("change", event => setVisibility(event.target.value));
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