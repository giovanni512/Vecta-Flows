// 1. De voorbeeldgegevens van onze projecten.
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

// 2. Gegevens bewaren in de browser.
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

// Oudere opgeslagen taken blijven werken met de nieuwe functies.
projects.forEach(project => {
  project.tasks.forEach(task => {
    if (!Array.isArray(task.subitems)) task.subitems = [];
    if (typeof task.archived !== "boolean") task.archived = false;
  });
});

function saveProjects() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(projects));
    return true;
  } catch (error) {
    alert("Opslaan is niet gelukt. Maak een back-up en controleer de vrije browseropslag.");
    return false;
  }
}

function getProject() {
  return projects.find(project => project.id === activeProjectId && project.workspaceId === activeWorkspaceId && canSeeProject(project));
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// 3. De projectnavigatie tonen.
function renderProjects() {
  const list = document.getElementById("project-list");
  list.replaceChildren();

  workspaces.forEach(workspace => {
    const visible = projects.filter(project => project.workspaceId === workspace.id && canSeeProject(project));
    const active = workspace.id === activeWorkspaceId;
    const isOpen = expandedWorkspaces.has(workspace.id);
    const node = element("section", "workspace-node" + (active ? " active-workspace" : ""));
    const row = element("div", "workspace-tree-row");
    const toggle = actionButton(isOpen ? "▾" : "▸", () => {
      if (expandedWorkspaces.has(workspace.id)) expandedWorkspaces.delete(workspace.id);
      else expandedWorkspaces.add(workspace.id);
      saveWorkspaceState();
      renderProjects();
    }, "workspace-chevron");
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.setAttribute("aria-label", (isOpen ? "Inklappen: " : "Uitklappen: ") + workspace.name);
    const label = actionButton(workspace.name, () => {
      if (active) {
        if (expandedWorkspaces.has(workspace.id)) expandedWorkspaces.delete(workspace.id);
        else expandedWorkspaces.add(workspace.id);
        saveWorkspaceState();
        renderProjects();
      } else switchWorkspace(workspace.id);
    }, "workspace-name");
    label.title = workspace.name;
    row.append(toggle, label, element("span", "workspace-count", String(visible.length)));
    node.appendChild(row);
    if (isOpen) {
      const children = element("div", "workspace-children");
      if (active) {
        const tools = element("div", "workspace-node-tools");
        tools.append(actionButton("✎ Naam", renameWorkspace, "workspace-tool"),
          actionButton("× Verwijder", deleteWorkspace, "workspace-tool workspace-danger"));
        children.appendChild(tools);
      }
      if (!visible.length) children.appendChild(element("p", "workspace-no-projects", "Nog geen projecten"));
      visible.forEach(project => {
        const button = actionButton((project.visibility === "private" ? "🔒 " : "▦ ") + project.name, () => {
          activeWorkspaceId = workspace.id;
          activeProjectId = project.id;
          expandedWorkspaces.add(workspace.id);
          resetWorkspaceFilters();
          render();
        }, "project-button workspace-project");
        if (active && project.id === activeProjectId) {
          button.classList.add("active");
          button.setAttribute("aria-current", "page");
        }
        children.appendChild(button);
      });
      children.appendChild(actionButton("+ Nieuw project", () => {
        activeWorkspaceId = workspace.id;
        expandedWorkspaces.add(workspace.id);
        if (!getProject()) ensureAccessibleProject();
        resetWorkspaceFilters();
        render();
        document.getElementById("new-project").click();
      }, "workspace-add-project"));
      node.appendChild(children);
    }
    list.appendChild(node);
  });
}

// 4. De voortgang uitrekenen.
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

// 5. Velden maken die je direct kunt aanpassen.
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

// 6. Deadlines, subitems en archiveren.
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

// Subitems hebben nu dezelfde processtatussen als hoofdtaken.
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
    if (!locked) row.appendChild(actionButton("×", () => {
      if (removeNestedItem(parent, item)) refreshSubtree(task);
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
    remove.addEventListener("click", () => {
      if (!confirm("Taak definitief verwijderen, inclusief subitems?")) return;
      const project = getProject();
      project.tasks = project.tasks.filter(item => item.id !== task.id);
      expandedTasks.delete(task.id);
      saveProjects();
      render();
    });
    actions.appendChild(remove);
  }

  return actions;
}

// 7. Taken filteren en weergeven.
function visibleTasks() {
  const search = document.getElementById("search").value.toLowerCase().trim();
  const filter = document.getElementById("deadline-filter").value;

  return getProject().tasks.filter(task => {
    const inArchive = activeView === "archive";
    if (task.archived !== inArchive) return false;

    const combined = [task.name, task.owner, ...flattenSubitems(task).map(item => item.name)]
      .join(" ").toLowerCase();
    if (!combined.includes(search)) return false;
    if (inArchive || filter === "all") return true;

    const info = deadlineInfo(task);
    if (filter === "soon") {
      return info.type === "today" || info.type === "soon";
    }
    return info.type === filter;
  });
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "–";
}

// Kies een verantwoordelijke uit de gebruikers met bordtoegang.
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

  // Bewaar oudere invoer of een ingetrokken toewijzing zichtbaar,
  // maar bied deze niet opnieuw aan als geldige verantwoordelijke.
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
      addCell(row, actionButton("×", () => {
        if (removeNestedItem(parent, item)) { renderTasks(); renderNotifications(); }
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

// 8. Kanban: dezelfde taken, maar gegroepeerd per status.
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
  const tasks = visibleTasks();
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

  // Elke weergave gebruikt dezelfde opgeslagen taken.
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
  const project = getProject();
  renderWorkspaces();
  renderProjects();
  saveWorkspaceState();

  document.getElementById("project-title").textContent = project ? project.name : getWorkspace().name;
  document.getElementById("project-subtitle").textContent = project
    ? "Alle taken, deadlines en voortgang op één plek."
    : "Hier beheer je de projecten in deze werkruimte.";
  document.getElementById("workspace-empty").hidden = !!project;
  document.getElementById("project-summary").hidden = !project;
  document.getElementById("project-board").hidden = !project;
  document.getElementById("project-tools").hidden = !project;
  if (project) {
    renderPrivacy(project);
    renderGroupOptions();
    renderSummary();
    renderTasks();
  }
  renderNotifications();
}

// 9. Nieuwe taken en projecten toevoegen.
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
  document.getElementById("new-project-visibility").value = "shared";
  document.getElementById("new-project-owner").textContent = "Eigenaar: " + currentUser + " · " + getWorkspace().name;
  document.getElementById("new-project-dialog").showModal();
});

document.getElementById("close-new-project").addEventListener("click", () => {
  document.getElementById("new-project-dialog").close();
});

document.getElementById("new-project-form").addEventListener("submit", event => {
  event.preventDefault();
  const name = document.getElementById("new-project-name").value.trim();
  if (!name) return;
  const visibility = document.getElementById("new-project-visibility").value === "private" ? "private" : "shared";
  const project = {
    id: newId(), name, workspaceId: activeWorkspaceId, groups: ["Algemeen"], steps: [],
    stepLabels: {}, columnLabels: {}, tasks: [], owner: currentUser, visibility, members: []
  };
  projects.push(project);
  if (!saveProjects()) { projects.pop(); return; }
  activeProjectId = project.id;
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

// Hernoem het oorspronkelijke voorbeeldproject zonder taken te wissen.
const originalProject = projects.find(project => project.id === "p1");
if (originalProject && originalProject.name === "Managementdashboard") {
  originalProject.name = "Productontwikkeling";
  saveProjects();
}

// Start het dashboard.
initFeatures();
render();