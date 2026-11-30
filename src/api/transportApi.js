const BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

async function request(path, options = {}) {
  const token = localStorage.getItem("school_token");
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body) headers.set("Content-Type", "application/json");

  let response;
  try {
    response = await fetch(`${BASE}/transport${path}`, { ...options, headers });
  } catch {
    throw new Error("Cannot reach the server. Please check that the backend is running.");
  }

  if (!response.ok) {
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
  return response.json();
}

const send = (method, data) => ({ method, body: JSON.stringify(data ?? {}) });
const qs = (obj = {}) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const transportApi = {
  vehicles: (params = {}) => request(`/vehicles${qs({ status: "all", ...params })}`),
  saveVehicle: (data, id) => request(id ? `/vehicles/${id}` : "/vehicles", send(id ? "PUT" : "POST", data)),

  routes: (params = {}) => request(`/routes${qs({ status: "all", ...params })}`),
  saveRoute: (data, id) => request(id ? `/routes/${id}` : "/routes", send(id ? "PUT" : "POST", data)),

  students: (q) => request(`/students/search${qs({ q })}`),

  allotments: (params = {}) => request(`/allotments${qs({ status: "all", ...params })}`),
  allotment: (id) => request(`/allotments/${id}`),
  saveAllotment: (data, id) => request(id ? `/allotments/${id}` : "/allotments", send(id ? "PUT" : "POST", data)),
  cancelAllotment: (id, data) => request(`/allotments/${id}/cancel`, send("POST", data)),

  collect: (data) => request("/payments", send("POST", data)),
  receipts: (params = {}) => request(`/payments${qs(params)}`),
  cancelReceipt: (id, data) => request(`/payments/${id}/cancel`, send("POST", data)),

  reportStudents: (params) => request(`/reports/students${qs(params)}`),
  reportDues: (params) => request(`/reports/dues${qs(params)}`),
  reportVehicles: (params) => request(`/reports/vehicles${qs(params)}`),

  maintenance: (params = {}) => request(`/maintenance${qs(params)}`),
  saveMaintenance: (data, id) => request(id ? `/maintenance/${id}` : "/maintenance", send(id ? "PUT" : "POST", data)),
  deleteMaintenance: (id) => request(`/maintenance/${id}`, send("DELETE")),
};
