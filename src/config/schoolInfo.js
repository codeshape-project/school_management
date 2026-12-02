import { useSyncExternalStore } from "react";

/* =========================================================
   SCHOOL DETAILS  (name / address / phone / logo)

   Change them in:  Main Dashboard -> Settings -> School Profile
   Every slip, report, I-Card and dashboard reads this one object, so
   a change shows everywhere without editing any file.

   SCHOOL_INFO is updated IN PLACE, so old code that reads
   SCHOOL_INFO.name / SCHOOL_INFO.logo keeps working.
========================================================= */

const DEFAULT_LOGO = "/images/logo.png";

const DEFAULTS = {
  name: "CodeShape Academy",
  address: "BHU, Lanka Varanasi ,221005",
  phone: "", // optional, example: "Ph: 0542-1234567"  (leave "" to hide)
  logo: DEFAULT_LOGO, // /public/images/logo.png, or a PNG data URL saved from Settings
};

const CACHE_KEY = "school_info_cache";
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

export const SCHOOL_INFO = { ...DEFAULTS, ...readCache() };
if (!SCHOOL_INFO.logo) SCHOOL_INFO.logo = DEFAULT_LOGO;

/* ---- tiny subscribe / version so React screens re-draw after a change ---- */
let version = 0;
const listeners = new Set();

export function subscribeSchoolInfo(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* React hook: component re-renders when the school details change */
export function useSchoolInfo() {
  useSyncExternalStore(
    subscribeSchoolInfo,
    () => version,
    () => version
  );
  return SCHOOL_INFO;
}

/* apply new details (from the server or from the Settings form) */
export function setSchoolInfo(next = {}) {
  SCHOOL_INFO.name = String(next.name ?? SCHOOL_INFO.name ?? DEFAULTS.name);
  SCHOOL_INFO.address = String(next.address ?? SCHOOL_INFO.address ?? DEFAULTS.address);
  SCHOOL_INFO.phone = String(next.phone ?? SCHOOL_INFO.phone ?? "");
  SCHOOL_INFO.logo = next.logo ? String(next.logo) : DEFAULT_LOGO;

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...SCHOOL_INFO }));
  } catch {
    // storage full / blocked - the screens still use the new values
  }

  version += 1;
  listeners.forEach((fn) => fn());
}

/* logo address that also works inside print windows:
   data URLs and full URLs are used as they are, /images/... gets the site address */
export function schoolLogoUrl() {
  const logo = SCHOOL_INFO.logo || DEFAULT_LOGO;
  if (/^(data:|https?:|blob:)/i.test(logo)) return logo;
  return `${window.location.origin}${logo.startsWith("/") ? "" : "/"}${logo}`;
}

/* read the saved details from the server (no login needed) */
export async function loadSchoolInfo() {
  try {
    const response = await fetch(`${API_BASE}/settings/school`);
    if (!response.ok) return SCHOOL_INFO;
    const body = await response.json();
    if (body?.data) setSchoolInfo(body.data);
  } catch {
    // server not reachable - keep the last saved details
  }
  return SCHOOL_INFO;
}
