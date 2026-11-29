const BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function authHeaders(extra = {}) {
  const token = localStorage.getItem("school_token");
  const headers = new Headers(extra);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return { headers, token };
}

async function fail(response, token) {
  if (response.status === 401 && token) {
    window.dispatchEvent(new Event("school:unauthorized"));
  }
  let message = `Request failed (${response.status}).`;
  try {
    message = (await response.json()).message || message;
  } catch {
    /* not json */
  }
  throw new Error(message);
}

async function send(path, options = {}) {
  const { headers, token } = authHeaders(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");

  let response;
  try {
    response = await fetch(`${BASE}/health${path}`, { ...options, headers });
  } catch {
    throw new Error("Cannot reach the server. Please check that the backend is running.");
  }
  if (!response.ok) await fail(response, token);
  return response.json();
}

const body = (method, data) => ({ method, body: JSON.stringify(data ?? {}) });
const qs = (obj = {}) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};

// PDF / Excel: fetched with the login token, then saved as a file
async function download(path, fallbackName) {
  const { headers, token } = authHeaders();
  let response;
  try {
    response = await fetch(`${BASE}/health${path}`, { headers });
  } catch {
    throw new Error("Cannot reach the server. Please check that the backend is running.");
  }
  if (!response.ok) await fail(response, token);

  const blob = await response.blob();
  const named = /filename="?([^";]+)"?/i.exec(response.headers.get("content-disposition") || "");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = named?.[1] || fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const healthApi = {
  summary: () => send("/summary"),
  searchPeople: (type, q) => send(`/people/search${qs({ type, q })}`),

  medicines: (params = {}) => send(`/medicines${qs(params)}`),
  saveStock: (data) => send("/medicines/stock", body("POST", data)),

  visits: (params = {}) => send(`/visits${qs(params)}`),
  createVisit: (data) => send("/visits", body("POST", data)),
  cancelVisit: (id) => send(`/visits/${id}/cancel`, body("POST", {})),

  reportMeta: (type) => send(`/reports/meta${qs({ type })}`),
  reportData: (params) => send(`/reports/data${qs(params)}`),
  downloadReport: (format, params) =>
    download(`/reports/${format}${qs(params)}`, `health-report.${format === "excel" ? "xlsx" : "pdf"}`),
};
