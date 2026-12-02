import { catalogFor } from "./permissionCatalog";

/* =========================================================
   WHO IS LOGGED IN AND WHAT THEY MAY OPEN
   - admin  : everything, including Settings
   - staff  : only the modules / sections given in Settings -> Staff Users,
              each one either "read" (view / print) or "edit" (view + save)
========================================================= */

export const LEVEL = { none: 0, read: 1, edit: 2 };
const USER_EVENT = "school:user-changed";
const SCOPE_EVENT = "school:scope-changed";

export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("school_user") || "null");
  } catch {
    return null;
  }
}

export function saveStoredUser(user) {
  try {
    localStorage.setItem("school_user", JSON.stringify(user));
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(USER_EVENT));
}

export const isStaffUser = (user) => user?.role === "staff";
/* sessions saved before staff logins existed have no role problem: they are admin */
export const isAdminUser = (user) => !!user && !isStaffUser(user);

export function onUserChange(fn) {
  window.addEventListener(USER_EVENT, fn);
  return () => window.removeEventListener(USER_EVENT, fn);
}

/* ---- levels ---- */
export function moduleLevel(user, moduleName) {
  if (isAdminUser(user)) return LEVEL.edit;
  const sections = user?.permissions?.[moduleName];
  if (!sections) return LEVEL.none;
  let best = LEVEL.none;
  for (const value of Object.values(sections)) {
    if (value === "edit") return LEVEL.edit;
    if (value === "read") best = LEVEL.read;
  }
  return best;
}

export function canOpenModule(user, moduleName) {
  if (moduleName === "Settings") return isAdminUser(user);
  return moduleLevel(user, moduleName) > LEVEL.none;
}

export function canonicalSection(moduleName, section) {
  const entry = catalogFor(moduleName);
  if (!entry) return section;
  return entry.aliases?.[section] || section;
}

export function sectionLevel(user, moduleName, section) {
  if (isAdminUser(user)) return LEVEL.edit;
  const sections = user?.permissions?.[moduleName];
  if (!sections) return LEVEL.none;

  const name = canonicalSection(moduleName, section);
  const value = sections[name];
  if (value === "edit") return LEVEL.edit;
  if (value === "read") return LEVEL.read;

  /* a name that is not a listed section (for example a top-bar item) follows
     the module level only when the module has no listed section with that name */
  const entry = catalogFor(moduleName);
  const listed = entry?.sections?.includes(name);
  return listed ? LEVEL.none : moduleLevel(user, moduleName);
}

/* ---- the section that is open right now (used to block saving when it is read-only) ---- */
let scope = null;

export function setScope(next) {
  scope = next;
  window.dispatchEvent(new Event(SCOPE_EVENT));
}
export const getScope = () => scope;

export function onScopeChange(fn) {
  window.addEventListener(SCOPE_EVENT, fn);
  return () => window.removeEventListener(SCOPE_EVENT, fn);
}

export function scopeIsReadOnly() {
  const user = getStoredUser();
  if (!scope || !isStaffUser(user)) return false;
  return sectionLevel(user, scope.module, scope.section) < LEVEL.edit;
}

/* ---------------------------------------------------------
   Every screen talks to the server with fetch(). When a staff user has a
   READ-ONLY section open, any save / update / delete request is stopped here
   with a clear message (the server also refuses it, per module).
--------------------------------------------------------- */
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
// report preview / pdf / excel are POST requests that only read data
const READ_ONLY_POSTS = [/\/reports\/preview$/, /\/reports\/pdf(\/download)?$/, /\/reports\/excel\/download$/];

export const READ_ONLY_MESSAGE =
  "You have read-only access to this section. You can view and print, but you cannot save, change or delete data.";

let guardInstalled = false;

export function installReadOnlyGuard() {
  if (guardInstalled || typeof window === "undefined" || !window.fetch) return;
  guardInstalled = true;
  const nativeFetch = window.fetch.bind(window);

  window.fetch = (input, init) => {
    try {
      const url = typeof input === "string" ? input : input?.url || String(input);
      const method = String(init?.method || (typeof input !== "string" && input?.method) || "GET").toUpperCase();

      if (
        url.startsWith(API_BASE) &&
        !SAFE_METHODS.has(method) &&
        !READ_ONLY_POSTS.some((rx) => rx.test(url.split("?")[0])) &&
        scopeIsReadOnly()
      ) {
        return Promise.resolve(
          new Response(JSON.stringify({ success: false, message: READ_ONLY_MESSAGE }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
    } catch {
      // never let the guard break a normal request
    }
    return nativeFetch(input, init);
  };
}
