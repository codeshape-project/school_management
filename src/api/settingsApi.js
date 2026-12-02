import { apiFetch } from "./formApi";

/* Settings module API  (school profile + staff logins). Admin only, except reading the profile. */
export const settingsApi = {
  getSchool: () => apiFetch("/settings/school"),

  saveSchool: (data) =>
    apiFetch("/settings/school", { method: "PUT", body: JSON.stringify(data) }),

  listStaff: () => apiFetch("/settings/staff-users"),

  createStaff: (data) =>
    apiFetch("/settings/staff-users", { method: "POST", body: JSON.stringify(data) }),

  updateStaff: (id, data) =>
    apiFetch(`/settings/staff-users/${id}`, { method: "PUT", body: JSON.stringify(data) }),

  deleteStaff: (id) =>
    apiFetch(`/settings/staff-users/${id}`, { method: "DELETE" }),
};
