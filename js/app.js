import {
  deleteProject, deleteWindow, getProject, getProjects, getWindow, getWindows,
  getBackupData, restoreBackupData, saveProject, saveWindow
} from "./database.js";
import { createBackup, prepareRestore } from "./backup.js";
import {
  calculateMeasurement, formatNumber, formatProjectDate, makeDiagram, WINDOW_TYPES
} from "./measurement.js";

const app = document.querySelector("#app");
const toastElement = document.querySelector("#toast");
let toastTimer;
let currentView = { name: "home" };
let homeSearchQuery = "";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));
const newId = () => crypto.randomUUID();
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

function showToast(message) {
  toastElement.textContent = message;
  toastElement.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastElement.classList.remove("show"), 2600);
}

function setView(view) {
  currentView = view;
  render().catch(showError);
}

function showError(error) {
  console.error(error);
  app.innerHTML = `<section class="empty-state"><div class="empty-icon" aria-hidden="true">!</div>
    <h2>Something went wrong</h2><p>${escapeHtml(error.message || "The requested action could not be completed.")}</p>
    <button class="button secondary" data-action="home">Back to projects</button></section>`;
}

async function render() {
  if (currentView.name === "home") return renderHome();
  if (currentView.name === "project") return renderProject(currentView.projectId);
  if (currentView.name === "project-form") return renderProjectForm(currentView.projectId);
  if (currentView.name === "window-form") return renderWindowForm(currentView.projectId, currentView.windowId);
  if (currentView.name === "window-detail") return renderWindowDetail(currentView.projectId, currentView.windowId);
  if (currentView.name === "backup") return renderBackup();
  setView({ name: "home" });
}

async function renderHome() {
  const projects = (await getProjects()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const query = homeSearchQuery.trim().toLowerCase();
  const filteredProjects = query ? projects.filter((project) => {
    const matches = [project.name, project.customer, project.location].map((value) => String(value ?? "").trim().toLowerCase());
    return matches.some((value) => value.includes(query));
  }) : projects;
  const counts = await Promise.all(filteredProjects.map(async (project) => (await getWindows(project.id)).length));
  app.innerHTML = `
    <div class="page-heading">
      <div><p class="eyebrow">Your workspace</p><h1>Projects</h1>
        <p class="subtitle">Keep every measurement organised, right on your device.</p></div>
      <div class="heading-actions">
        <button class="button secondary" data-action="backup">Backup / Restore</button>
        <button class="button" data-action="new-project"><span aria-hidden="true">＋</span> New project</button>
      </div>
    </div>
    <div class="toolbar" aria-label="Project search tools">
      <label class="search-field" for="project-search">
        <span class="visually-hidden">Search projects</span>
        <input id="project-search" type="search" placeholder="Search projects" value="${escapeHtml(homeSearchQuery)}" autocomplete="off">
      </label>
      ${homeSearchQuery ? `<button class="button secondary small" data-action="clear-project-search">Clear</button>` : ""}
    </div>
    ${projects.length ? (filteredProjects.length ? `<section class="project-grid" aria-label="Saved projects">
      ${filteredProjects.map((project, index) => `<article class="project-card" data-action="open-project" data-id="${escapeHtml(project.id)}" tabindex="0" role="button" aria-label="Open ${escapeHtml(project.name)}">
        <div class="project-card-top"><div><p class="eyebrow">Project ${String(index + 1).padStart(2, "0")}</p><h2>${escapeHtml(project.name)}</h2></div>
          <span class="count-pill">${counts[index]} ${counts[index] === 1 ? "window" : "windows"}</span></div>
        <p class="project-location">${escapeHtml(project.location || "No location added")}</p>
        <div class="project-meta"><span>${project.customer ? `Customer: ${escapeHtml(project.customer)}` : "No customer"}</span><span>${escapeHtml(formatProjectDate(project.date))}</span></div>
      </article>`).join("")}
    </section>` : `<section class="empty-state">
      <div class="empty-icon" aria-hidden="true">⌕</div><h2>No projects match your search</h2>
      <p>Try a different customer name, location, or project title.</p>
      <button class="button secondary" data-action="clear-project-search">Clear search</button>
    </section>`) : `<section class="empty-state">
      <div class="empty-icon" aria-hidden="true">▱</div><h2>Start with a project</h2>
      <p>Create a project for a customer or site, then add as many window measurements as you need.</p>
      <button class="button" data-action="new-project">＋ Create your first project</button>
    </section>`}`;
}

function renderBackup() {
  app.innerHTML = `
    <a href="./" class="back-link" data-action="home"><span aria-hidden="true">←</span> All projects</a>
    <div class="page-heading"><div><p class="eyebrow">Keep your data safe</p><h1>Backup / Restore</h1>
      <p class="subtitle">Move your projects and measurements to another phone using a backup file.</p></div></div>
    <section class="form-card backup-card">
      <div class="backup-section">
        <div><h2>Export a backup</h2><p class="subtitle">Download all projects and windows as a JSON file. Keep it somewhere safe or share it with your other device.</p></div>
        <button class="button" data-action="export-backup">Download backup</button>
      </div>
      <hr class="divider">
      <div class="backup-section">
        <div><h2>Restore from a backup</h2><p class="subtitle">Choose a Window Measure backup file. Its projects will be merged with the ones already on this phone.</p></div>
        <button class="button secondary" data-action="select-backup">Choose backup file</button>
        <input id="backup-file" class="visually-hidden" type="file" accept=".json,application/json">
      </div>
      <p class="field-hint backup-note">Existing projects are never replaced. Exact duplicates are skipped; projects with conflicting IDs are added as separate copies.</p>
    </section>`;
}

async function renderProject(projectId) {
  const project = await getProject(projectId);
  if (!project) return setView({ name: "home" });
  const windows = await getWindows(projectId);
  const totalAreaFt2 = windows.reduce((total, windowRecord) => total + (windowRecord.areaFt2 || 0), 0);
  app.innerHTML = `
    <a href="./" class="back-link" data-action="home"><span aria-hidden="true">←</span> All projects</a>
    <section class="project-banner">
      <div><p class="eyebrow">Project details</p><h1>${escapeHtml(project.name)}</h1>
        <div class="project-details"><span>${project.customer ? `Customer · ${escapeHtml(project.customer)}` : "Customer not set"}</span>
          <span>${project.location ? `Location · ${escapeHtml(project.location)}` : "Location not set"}</span>
          <span>${escapeHtml(formatProjectDate(project.date))}</span>
          <span>Total area · ${formatNumber(totalAreaFt2)} ft²</span></div></div>
      <div class="project-banner-actions">
        <button class="button secondary small" data-action="export-project" data-id="${escapeHtml(projectId)}">Export</button>
        <button class="button danger small" data-action="delete-project" data-id="${escapeHtml(projectId)}">Delete</button>
        <button class="button secondary" data-action="edit-project" data-id="${escapeHtml(projectId)}">Edit project</button>
      </div>
    </section>
    <div class="section-heading"><h2>Windows <span class="count-pill">${windows.length}</span></h2>
      <button class="button small" data-action="new-window" data-project="${escapeHtml(projectId)}">＋ Add window</button></div>
    ${windows.length ? `<section class="window-list" aria-label="Windows in ${escapeHtml(project.name)}">
      ${windows.map((windowRecord) => `<button class="window-card" data-action="open-window" data-id="${escapeHtml(windowRecord.id)}" data-project="${escapeHtml(projectId)}" aria-label="View Window ${windowRecord.number}, ${escapeHtml(windowRecord.type)}">
        <span class="window-index">${windowRecord.number}</span><span class="window-main"><span class="window-name">Window ${windowRecord.number} · ${escapeHtml(windowRecord.type)}</span>
          <span class="window-sub">${formatNumber(windowRecord.widthMm, 0)} × ${formatNumber(windowRecord.heightMm, 0)} mm</span></span>
        <span class="window-area">${formatNumber(windowRecord.areaM2)} m²<small>${formatNumber(windowRecord.areaFt2)} ft²</small></span>
      </button>`).join("")}
    </section>` : `<section class="empty-state"><div class="empty-icon" aria-hidden="true">▱</div><h2>No windows yet</h2>
      <p>Add the first measurement to this project. Windows are numbered automatically.</p>
      <button class="button" data-action="new-window" data-project="${escapeHtml(projectId)}">＋ Add a window</button></section>`}`;
}

async function renderProjectForm(projectId) {
  const project = projectId ? await getProject(projectId) : null;
  if (projectId && !project) return setView({ name: "home" });
  const editing = Boolean(project);
  app.innerHTML = `
    <a href="./" class="back-link" data-action="${editing ? "open-project-action" : "home"}" data-id="${escapeHtml(projectId || "")}"><span aria-hidden="true">←</span> ${editing ? "Back to project" : "All projects"}</a>
    <div class="page-heading"><div><p class="eyebrow">${editing ? "Project settings" : "New workspace"}</p><h1>${editing ? "Edit project" : "New project"}</h1>
      <p class="subtitle">${editing ? "Update the customer or site details." : "Add the details for this job. You can add windows next."}</p></div></div>
    <form id="project-form" class="form-card" novalidate>
      <div class="field-grid">
        <div class="field wide"><label for="project-name">Project name <span aria-hidden="true">*</span></label><input id="project-name" name="name" required maxlength="100" placeholder="e.g. ABC House" value="${escapeHtml(project?.name || "")}" autocomplete="organization"></div>
        <div class="field"><label for="customer-name">Customer name</label><input id="customer-name" name="customer" maxlength="100" placeholder="e.g. Kumar" value="${escapeHtml(project?.customer || "")}" autocomplete="name"></div>
        <div class="field"><label for="location">Location</label><input id="location" name="location" maxlength="150" placeholder="e.g. Erode" value="${escapeHtml(project?.location || "")}" autocomplete="address-level2"></div>
        <div class="field wide"><label for="project-date">Project date</label><input id="project-date" name="date" type="date" value="${escapeHtml(project?.date || today())}"></div>
      </div>
      <p class="form-error" id="form-error" role="alert"></p>
      <div class="form-actions"><button type="button" class="button ghost" data-action="${editing ? "open-project-action" : "home"}" data-id="${escapeHtml(projectId || "")}">Cancel</button>
        <button type="submit" class="button">${editing ? "Save changes" : "Create project"}</button></div>
    </form>`;
}

async function renderWindowForm(projectId, windowId) {
  const project = await getProject(projectId);
  if (!project) return setView({ name: "home" });
  const windowRecord = windowId ? await getWindow(windowId) : null;
  if (windowId && (!windowRecord || windowRecord.projectId !== projectId)) return setView({ name: "project", projectId });
  const editing = Boolean(windowRecord);
  app.innerHTML = `
    <a href="./" class="back-link" data-action="open-project-action" data-id="${escapeHtml(projectId)}"><span aria-hidden="true">←</span> ${escapeHtml(project.name)}</a>
    <div class="page-heading"><div><p class="eyebrow">${escapeHtml(project.name)}</p><h1>${editing ? `Edit window ${windowRecord.number}` : "Add a window"}</h1>
      <p class="subtitle">${editing ? "Update the type or dimensions. The area recalculates automatically." : "Choose a type and enter dimensions in millimetres."}</p></div></div>
    <div class="measure-layout"><form id="window-form" class="form-card" novalidate data-project="${escapeHtml(projectId)}" data-window="${escapeHtml(windowId || "")}">
      <div class="field-grid">
        <div class="field wide"><label for="window-type">Window type</label><select id="window-type" name="type">${WINDOW_TYPES.map((type) => `<option ${windowRecord?.type === type ? "selected" : ""}>${type}</option>`).join("")}</select></div>
        <div class="field"><label for="window-width">Width (mm)</label><input id="window-width" name="widthMm" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="e.g. 1200" value="${windowRecord?.widthMm ?? ""}" aria-describedby="dimension-hint"></div>
        <div class="field"><label for="window-height">Height (mm)</label><input id="window-height" name="heightMm" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="e.g. 1500" value="${windowRecord?.heightMm ?? ""}" aria-describedby="dimension-hint"></div>
      </div>
      <p class="field-hint" id="dimension-hint">Enter whole numbers from 1 to 10,000 mm. Area and the drawing update as you type.</p>
      <p class="form-error" id="form-error" role="alert"></p>
      <section id="live-result" class="live-result" aria-label="Calculated measurement">
        <div class="preview-title"><strong id="preview-heading"></strong></div>
        <div class="preview-content"><div class="area-values" id="area-values"></div><div id="diagram"></div></div>
      </section>
      <div class="form-actions"><button type="button" class="button ghost" data-action="${editing ? "open-window-action" : "open-project-action"}" data-id="${escapeHtml(editing ? windowId : projectId)}" data-project="${escapeHtml(projectId)}">Cancel</button>
        <button type="submit" class="button" id="save-window" disabled>${editing ? "Save changes" : "Save window"}</button></div>
    </form></div>`;
  updateMeasurementPreview();
}

async function renderWindowDetail(projectId, windowId) {
  const [project, windowRecord] = await Promise.all([getProject(projectId), getWindow(windowId)]);
  if (!project) return setView({ name: "home" });
  if (!windowRecord || windowRecord.projectId !== projectId) return setView({ name: "project", projectId });
  app.innerHTML = `
    <a href="./" class="back-link" data-action="open-project-action" data-id="${escapeHtml(projectId)}"><span aria-hidden="true">←</span> ${escapeHtml(project.name)}</a>
    <div class="page-heading"><div><p class="eyebrow">${escapeHtml(project.name)} · Window ${windowRecord.number}</p><h1>${escapeHtml(windowRecord.type)} window</h1>
      <p class="subtitle">${formatNumber(windowRecord.widthMm, 0)} × ${formatNumber(windowRecord.heightMm, 0)} mm</p></div></div>
    <section class="form-card">
      <div class="preview-content"><div class="area-values">
        <div class="area-row"><span>Width</span><strong>${formatNumber(windowRecord.widthMm, 0)} mm</strong></div>
        <div class="area-row"><span>Height</span><strong>${formatNumber(windowRecord.heightMm, 0)} mm</strong></div>
        <hr class="divider">
        <div class="area-row"><span>Area</span><strong>${formatNumber(windowRecord.areaMm2, 0)} mm²</strong></div>
        <div class="area-row"><span>Square metres</span><strong>${formatNumber(windowRecord.areaM2)} m²</strong></div>
        <div class="area-row"><span>Square feet</span><strong>${formatNumber(windowRecord.areaFt2)} ft²</strong></div>
      </div>${makeDiagram(windowRecord.widthMm, windowRecord.heightMm)}</div>
      <div class="detail-actions">
        <button class="button danger small" data-action="delete-window" data-id="${escapeHtml(windowId)}" data-project="${escapeHtml(projectId)}">Delete</button>
        <button class="button secondary small" data-action="edit-window" data-id="${escapeHtml(windowId)}" data-project="${escapeHtml(projectId)}">Edit measurement</button>
      </div>
    </section>`;
}

function updateMeasurementPreview() {
  const form = document.querySelector("#window-form");
  if (!form) return;
  const error = document.querySelector("#form-error");
  const result = document.querySelector("#live-result");
  const saveButton = document.querySelector("#save-window");
  const width = form.elements.widthMm.value;
  const height = form.elements.heightMm.value;
  error.textContent = "";
  try {
    const measurement = calculateMeasurement(width, height);
    result.classList.add("visible");
    saveButton.disabled = false;
    document.querySelector("#preview-heading").textContent = `${form.elements.type.value} window`;
    document.querySelector("#area-values").innerHTML = `
      <div class="area-row"><span>Area</span><strong>${formatNumber(measurement.areaMm2, 0)} mm²</strong></div>
      <div class="area-row"><span>Square metres</span><strong>${formatNumber(measurement.areaM2)} m²</strong></div>
      <div class="area-row"><span>Square feet</span><strong>${formatNumber(measurement.areaFt2)} ft²</strong></div>`;
    document.querySelector("#diagram").innerHTML = makeDiagram(measurement.widthMm, measurement.heightMm);
  } catch {
    result.classList.remove("visible");
    saveButton.disabled = true;
  }
}

app.addEventListener("input", (event) => {
  if (event.target.closest("#window-form")) updateMeasurementPreview();
  if (event.target.id === "project-search") {
    homeSearchQuery = event.target.value;
    renderHome().catch(showError);
  }
});
app.addEventListener("change", (event) => {
  if (event.target.closest("#window-form")) updateMeasurementPreview();
});

app.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  try {
  if (form.id === "project-form") {
    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    const error = document.querySelector("#form-error");
    if (!name) {
      error.textContent = "Enter a project name to continue.";
      form.elements.name.focus();
      return;
    }
    const projectId = currentView.projectId || newId();
    const existing = currentView.projectId ? await getProject(projectId) : null;
    const now = new Date().toISOString();
    await saveProject({
      id: projectId, name, customer: String(data.get("customer") || "").trim(),
      location: String(data.get("location") || "").trim(), date: String(data.get("date") || ""),
      createdAt: existing?.createdAt || now, updatedAt: now
    });
    showToast(currentView.projectId ? "Project updated" : "Project created");
    return setView({ name: "project", projectId });
  }
  if (form.id === "window-form") {
    const projectId = form.dataset.project;
    const windowId = form.dataset.window;
    const error = document.querySelector("#form-error");
    try {
      const measurement = calculateMeasurement(form.elements.widthMm.value, form.elements.heightMm.value);
      const existing = windowId ? await getWindow(windowId) : null;
      if (windowId && !existing) throw new Error("This window no longer exists.");
      const windows = await getWindows(projectId);
      const now = new Date().toISOString();
      await saveWindow({
        id: windowId || newId(), projectId, number: existing?.number || (windows.reduce((max, item) => Math.max(max, item.number), 0) + 1),
        type: form.elements.type.value, ...measurement, createdAt: existing?.createdAt || now, updatedAt: now
      });
      showToast(windowId ? "Measurement updated" : "Window saved");
      return setView({ name: "project", projectId });
    } catch (validationError) {
      error.textContent = validationError.message;
    }
  }
  } catch (error) {
    showError(error);
  }
});

app.addEventListener("click", async (event) => {
  const element = event.target.closest("[data-action]");
  if (!element) return;
  const { action, id, project } = element.dataset;
  try {
    if (action === "home") return setView({ name: "home" });
    if (action === "clear-project-search") {
      homeSearchQuery = "";
      return renderHome();
    }
    if (action === "new-project") return setView({ name: "project-form" });
    if (action === "backup") return setView({ name: "backup" });
    if (action === "export-backup") {
      const data = await getBackupData();
      const backup = createBackup(data);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `window-measure-backup-${today()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Backup downloaded (${data.projects.length} ${data.projects.length === 1 ? "project" : "projects"})`);
      return;
    }
    if (action === "export-project") {
      const project = await getProject(id);
      if (!project) return;
      const projectWindows = await getWindows(id);
      const backup = createBackup({ projects: [project], windows: projectWindows });
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project"}-backup-${today()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Project exported (${projectWindows.length} ${projectWindows.length === 1 ? "window" : "windows"})`);
      return;
    }
    if (action === "select-backup") {
      document.querySelector("#backup-file").click();
      return;
    }
    if (action === "edit-project") return setView({ name: "project-form", projectId: id });
    if (action === "delete-project") {
      const projectRecord = await getProject(id);
      if (!projectRecord || !window.confirm(`Delete "${projectRecord.name}" and all its windows? This cannot be undone.`)) return;
      await deleteProject(id);
      showToast("Project and its windows deleted");
      return setView({ name: "home" });
    }
    if (action === "open-project-action") return setView({ name: "project", projectId: id });
    if (action === "open-project") return setView({ name: "project", projectId: id });
    if (action === "new-window") return setView({ name: "window-form", projectId: project });
    if (action === "open-window") return setView({ name: "window-detail", projectId: project, windowId: id });
    if (action === "edit-window") return setView({ name: "window-form", projectId: project, windowId: id });
    if (action === "open-window-action") return setView({ name: "window-detail", projectId: project, windowId: id });
    if (action === "delete-window") {
      const item = await getWindow(id);
      if (!item || !window.confirm(`Delete Window ${item.number}? This cannot be undone.`)) return;
      await deleteWindow(id);
      showToast("Window deleted");
      return setView({ name: "project", projectId: project });
    }
  } catch (error) {
    showError(error);
  }
});

app.addEventListener("change", async (event) => {
  if (event.target.id !== "backup-file") return;
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    let backup;
    try {
      backup = JSON.parse(await file.text());
    } catch {
      throw new Error("Could not read this file as a JSON backup.");
    }
    const currentData = await getBackupData();
    const restored = prepareRestore(backup, currentData);
    if (!restored.projects.length) {
      showToast("All projects in this backup are already on this phone");
      return;
    }
    const projectCount = restored.projects.length;
    const windowCount = restored.windows.length;
    const duplicateNote = restored.skippedProjects
      ? ` ${restored.skippedProjects} exact ${restored.skippedProjects === 1 ? "duplicate was" : "duplicates were"} skipped.`
      : "";
    if (!window.confirm(`Restore ${projectCount} ${projectCount === 1 ? "project" : "projects"} and ${windowCount} ${windowCount === 1 ? "window" : "windows"} by merging with existing data?${duplicateNote} Conflicting project IDs will be imported as separate copies.`)) return;
    await restoreBackupData(restored.projects, restored.windows);
    showToast(`Restored ${projectCount} ${projectCount === 1 ? "project" : "projects"}`);
    await renderBackup();
  } catch (error) {
    showError(error);
  }
});

app.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target.matches(".project-card")) event.target.click();
});

render().catch(showError);

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./service-worker.js").catch((error) => {
    console.error("Offline support could not be enabled.", error);
    showToast("Offline caching could not be enabled on this visit");
  });
}
