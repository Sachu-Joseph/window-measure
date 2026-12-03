const DATABASE_NAME = "window-measure";
const DATABASE_VERSION = 1;
const PROJECTS_STORE = "projects";
const WINDOWS_STORE = "windows";

let databasePromise;

function openDatabase() {
  if (!("indexedDB" in window)) {
    return Promise.reject(new Error("This browser does not support local project storage."));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(WINDOWS_STORE)) {
        const windows = db.createObjectStore(WINDOWS_STORE, { keyPath: "id" });
        windows.createIndex("projectId", "projectId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      databasePromise = undefined;
      reject(request.error || new Error("Could not open local project storage."));
    };
    request.onblocked = () => {
      databasePromise = undefined;
      reject(new Error("Close other Window Measure tabs to update local storage."));
    };
  });
  return databasePromise;
}

async function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("The storage request failed."));
  });
}

async function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("The storage transaction was aborted."));
    transaction.onerror = () => reject(transaction.error || new Error("The storage transaction failed."));
  });
}

export async function getProjects() {
  const db = await openDatabase();
  const transaction = db.transaction(PROJECTS_STORE, "readonly");
  const result = await requestResult(transaction.objectStore(PROJECTS_STORE).getAll());
  await transactionDone(transaction);
  return result;
}

export async function getProject(id) {
  const db = await openDatabase();
  const transaction = db.transaction(PROJECTS_STORE, "readonly");
  const result = await requestResult(transaction.objectStore(PROJECTS_STORE).get(id));
  await transactionDone(transaction);
  return result;
}

export async function saveProject(project) {
  const db = await openDatabase();
  const transaction = db.transaction(PROJECTS_STORE, "readwrite");
  transaction.objectStore(PROJECTS_STORE).put(project);
  await transactionDone(transaction);
}

export async function deleteProject(id) {
  const db = await openDatabase();
  const transaction = db.transaction([PROJECTS_STORE, WINDOWS_STORE], "readwrite");
  const projectRequest = transaction.objectStore(PROJECTS_STORE).delete(id);
  const windowRequest = transaction.objectStore(WINDOWS_STORE).index("projectId").getAllKeys(id);
  const done = transactionDone(transaction);
  windowRequest.onsuccess = () => {
    for (const key of windowRequest.result) transaction.objectStore(WINDOWS_STORE).delete(key);
  };
  await Promise.all([requestResult(projectRequest), done]);
}

export async function getWindows(projectId) {
  const db = await openDatabase();
  const transaction = db.transaction(WINDOWS_STORE, "readonly");
  const result = await requestResult(transaction.objectStore(WINDOWS_STORE).index("projectId").getAll(projectId));
  await transactionDone(transaction);
  return result.sort((a, b) => a.number - b.number);
}

export async function getWindow(id) {
  const db = await openDatabase();
  const transaction = db.transaction(WINDOWS_STORE, "readonly");
  const result = await requestResult(transaction.objectStore(WINDOWS_STORE).get(id));
  await transactionDone(transaction);
  return result;
}

export async function saveWindow(windowRecord) {
  const db = await openDatabase();
  const transaction = db.transaction(WINDOWS_STORE, "readwrite");
  transaction.objectStore(WINDOWS_STORE).put(windowRecord);
  await transactionDone(transaction);
}

export async function deleteWindow(id) {
  const db = await openDatabase();
  const transaction = db.transaction(WINDOWS_STORE, "readwrite");
  transaction.objectStore(WINDOWS_STORE).delete(id);
  await transactionDone(transaction);
}

export async function getBackupData() {
  const db = await openDatabase();
  const transaction = db.transaction([PROJECTS_STORE, WINDOWS_STORE], "readonly");
  const done = transactionDone(transaction);
  const projectsRequest = requestResult(transaction.objectStore(PROJECTS_STORE).getAll());
  const windowsRequest = requestResult(transaction.objectStore(WINDOWS_STORE).getAll());
  const [projects, windows] = await Promise.all([projectsRequest, windowsRequest, done]);
  return { projects, windows };
}

export async function restoreBackupData(projects, windows) {
  const db = await openDatabase();
  const transaction = db.transaction([PROJECTS_STORE, WINDOWS_STORE], "readwrite");
  const done = transactionDone(transaction);
  const projectStore = transaction.objectStore(PROJECTS_STORE);
  const windowStore = transaction.objectStore(WINDOWS_STORE);
  for (const project of projects) projectStore.put(project);
  for (const windowRecord of windows) windowStore.put(windowRecord);
  await done;
}
