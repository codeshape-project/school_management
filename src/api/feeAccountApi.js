import { apiFetch } from "./formApi";

/* Fee account: student type-ahead, ledger / dues, receipt with fee lines.
   (served by the existing /fee-receipts router)                              */

const qs = (obj = {}) => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const feeAccountApi = {
  students: async (params) => (await apiFetch(`/fee-receipts/students/search${qs(params)}`)).data || [],
  account: async (params) => (await apiFetch(`/fee-receipts/account${qs(params)}`)).data,
  dues: async (params) => (await apiFetch(`/fee-receipts/dues${qs(params)}`)).data || [],
  collect: async (body) =>
    (await apiFetch("/fee-receipts/collect", { method: "POST", body: JSON.stringify(body) })).data,
};
