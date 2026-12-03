import { calculateMeasurement, WINDOW_TYPES } from "./measurement.js";

export const BACKUP_FORMAT = "window-measure-backup";
export const BACKUP_VERSION = 1;

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const validId = (value) => typeof value === "string" && value.length > 0 && value.length <= 200;
const validTimestamp = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
const validProjectDate = (value) => {
  if (value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

export function createBackup(data) {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    projects: data.projects,
    windows: data.windows
  };
}

export function validateBackup(value) {
  requireValid(isRecord(value), "The selected file is not a valid backup.");
  requireValid(value.format === BACKUP_FORMAT, "This file is not a Window Measure backup.");
  requireValid(value.version === BACKUP_VERSION, `Backup version ${String(value.version)} is not supported.`);
  requireValid(validTimestamp(value.exportedAt), "The backup is missing a valid export date.");
  requireValid(Array.isArray(value.projects) && Array.isArray(value.windows), "The backup is missing project or window data.");

  const projectIds = new Set();
  for (const project of value.projects) {
    requireValid(isRecord(project) && validId(project.id), "The backup contains a project with an invalid ID.");
    requireValid(!projectIds.has(project.id), "The backup contains duplicate project IDs.");
    projectIds.add(project.id);
    requireValid(typeof project.name === "string" && project.name.trim().length > 0 && project.name.length <= 100,
      "The backup contains a project with an invalid name.");
    requireValid(typeof project.customer === "string" && project.customer.length <= 100,
      `Project "${project.name}" has an invalid customer name.`);
    requireValid(typeof project.location === "string" && project.location.length <= 150,
      `Project "${project.name}" has an invalid location.`);
    requireValid(validProjectDate(project.date), `Project "${project.name}" has an invalid date.`);
    requireValid(validTimestamp(project.createdAt) && validTimestamp(project.updatedAt),
      `Project "${project.name}" has invalid timestamps.`);
  }

  const windowIds = new Set();
  const projectNumbers = new Set();
  for (const windowRecord of value.windows) {
    requireValid(isRecord(windowRecord) && validId(windowRecord.id), "The backup contains a window with an invalid ID.");
    requireValid(!windowIds.has(windowRecord.id), "The backup contains duplicate window IDs.");
    windowIds.add(windowRecord.id);
    requireValid(projectIds.has(windowRecord.projectId), "The backup contains a window without its project.");
    requireValid(Number.isSafeInteger(windowRecord.number) && windowRecord.number > 0,
      "The backup contains an invalid window number.");
    requireValid(WINDOW_TYPES.includes(windowRecord.type), "The backup contains an unsupported window type.");
    requireValid(validTimestamp(windowRecord.createdAt) && validTimestamp(windowRecord.updatedAt),
      "The backup contains invalid window timestamps.");
    let measurement;
    try {
      measurement = calculateMeasurement(String(windowRecord.widthMm), String(windowRecord.heightMm));
    } catch {
      throw new Error("The backup contains an invalid window measurement.");
    }
    requireValid(windowRecord.widthMm === measurement.widthMm && windowRecord.heightMm === measurement.heightMm
      && windowRecord.areaMm2 === measurement.areaMm2
      && windowRecord.areaM2 === measurement.areaM2
      && windowRecord.areaFt2 === measurement.areaFt2,
    "A window's saved dimensions and area do not match.");
    const projectNumber = `${windowRecord.projectId}:${windowRecord.number}`;
    requireValid(!projectNumbers.has(projectNumber), "The backup contains duplicate window numbers in a project.");
    projectNumbers.add(projectNumber);
  }
  return value;
}

function sameRecord(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function withoutFields(record, excludedFields) {
  return Object.fromEntries(Object.entries(record)
    .filter(([key]) => !excludedFields.has(key))
    .sort(([left], [right]) => left.localeCompare(right)));
}

function sameRestoredCopy(project, importedProject, projectWindows, importedWindows) {
  const projectFields = new Set(["id", "restoreSourceId"]);
  const windowFields = new Set(["id", "projectId"]);
  const normalizedProject = withoutFields(project, projectFields);
  const normalizedImportedProject = withoutFields(importedProject, projectFields);
  const normalizeWindows = (windows) => windows
    .sort((left, right) => left.number - right.number)
    .map((windowRecord) => withoutFields(windowRecord, windowFields));
  return sameRecord(normalizedProject, normalizedImportedProject)
    && sameRecord(normalizeWindows([...projectWindows]), normalizeWindows([...importedWindows]));
}

function createUniqueId(usedIds) {
  let id;
  do {
    id = globalThis.crypto?.randomUUID?.()
      || `restore-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  } while (usedIds.has(id));
  usedIds.add(id);
  return id;
}

export function prepareRestore(backup, currentData) {
  validateBackup(backup);
  const existingProjects = new Map(currentData.projects.map((project) => [project.id, project]));
  const existingWindows = new Map(currentData.windows.map((windowRecord) => [windowRecord.id, windowRecord]));
  const usedProjectIds = new Set(existingProjects.keys());
  const usedWindowIds = new Set(existingWindows.keys());
  const windowsByProject = new Map();
  for (const windowRecord of backup.windows) {
    const projectWindows = windowsByProject.get(windowRecord.projectId) || [];
    projectWindows.push(windowRecord);
    windowsByProject.set(windowRecord.projectId, projectWindows);
  }

  const projectsToAdd = [];
  const windowsToAdd = [];
  let skippedProjects = 0;
  for (const project of backup.projects) {
    const importedWindows = windowsByProject.get(project.id) || [];
    const existingProject = existingProjects.get(project.id);
    const existingRestoredCopy = currentData.projects.find((candidate) => candidate.restoreSourceId === project.id);
    if (existingRestoredCopy) {
      const restoredWindows = currentData.windows.filter((windowRecord) => windowRecord.projectId === existingRestoredCopy.id);
      if (sameRestoredCopy(existingRestoredCopy, project, restoredWindows, importedWindows)) {
        skippedProjects += 1;
        continue;
      }
    }
    let projectId = project.id;
    let sourceConflict = false;
    if (existingProject) {
      const existingProjectWindows = currentData.windows
        .filter((windowRecord) => windowRecord.projectId === project.id)
        .sort((a, b) => a.number - b.number);
      const sortedImportedWindows = [...importedWindows].sort((a, b) => a.number - b.number);
      if (sameRecord(existingProject, project) && sameRecord(existingProjectWindows, sortedImportedWindows)) {
        skippedProjects += 1;
        continue;
      }
      projectId = createUniqueId(usedProjectIds);
      sourceConflict = true;
    } else {
      usedProjectIds.add(projectId);
    }

    projectsToAdd.push({ ...project, id: projectId, ...(sourceConflict ? { restoreSourceId: project.id } : {}) });
    for (const windowRecord of importedWindows) {
      const windowId = projectId === project.id && !usedWindowIds.has(windowRecord.id)
        ? windowRecord.id
        : createUniqueId(usedWindowIds);
      usedWindowIds.add(windowId);
      windowsToAdd.push({ ...windowRecord, id: windowId, projectId });
    }
  }
  return { projects: projectsToAdd, windows: windowsToAdd, skippedProjects };
}
