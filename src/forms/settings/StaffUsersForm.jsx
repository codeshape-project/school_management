import { useCallback, useEffect, useMemo, useState } from "react";
import { UserCog, Save, Plus, Trash2, KeyRound, ShieldCheck, Eye, EyeOff, X } from "lucide-react";
import { settingsApi } from "../../api/settingsApi";
import { PERMISSION_CATALOG } from "../../access/permissionCatalog";
import { moduleLevel } from "../../access/accessStore";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, SelectField, ActionButton, DataTable, StatusBadge, useFlash, inputClass,
} from "../library/libraryUi";

/* =========================================================
   STAFF USERS
   Create a login (ID + password) for a staff member and choose, for each
   module and each section inside it:
     No access   - the section is hidden
     Read only   - can open, search, view and print, cannot save
     Read & Edit - can also save, change and delete
========================================================= */

const LEVELS = [
  { value: "", label: "No access" },
  { value: "read", label: "Read only" },
  { value: "edit", label: "Read & Edit" },
];

const blank = () => ({
  id: null,
  name: "",
  loginId: "",
  password: "",
  designation: "",
  mobile: "",
  isActive: true,
  permissions: {},
});

const levelText = { 1: "Read", 2: "Edit" };

function allLevel(entry, perms) {
  const values = entry.sections.map((s) => perms?.[entry.module]?.[s] || "");
  if (values.every((v) => v === "edit")) return "edit";
  if (values.every((v) => v === "read")) return "read";
  if (values.every((v) => v === "")) return "";
  return "mixed";
}

export default function StaffUsersForm({ onClose }) {
  const [form, setForm] = useState(blank);
  const [users, setUsers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [flash, showFlash] = useFlash();

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const load = useCallback(async () => {
    try {
      const res = await settingsApi.listStaff();
      setUsers(res.data?.users || []);
    } catch (err) {
      notify.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedIndex = useMemo(() => users.findIndex((u) => u.id === form.id), [users, form.id]);

  function pick(i) {
    const u = users[i];
    if (!u) return;
    setForm({
      id: u.id,
      name: u.name,
      loginId: u.loginId,
      password: "",
      designation: u.designation || "",
      mobile: u.mobile || "",
      isActive: u.isActive,
      permissions: JSON.parse(JSON.stringify(u.permissions || {})),
    });
    setShowPassword(false);
  }

  /* ---- permission editing ---- */
  function setSection(module, section, level) {
    setForm((f) => {
      const next = { ...f.permissions, [module]: { ...(f.permissions[module] || {}) } };
      if (level) next[module][section] = level;
      else delete next[module][section];
      if (!Object.keys(next[module]).length) delete next[module];
      return { ...f, permissions: next };
    });
  }

  function setWholeModule(entry, level) {
    if (level === "mixed") return;
    setForm((f) => {
      const next = { ...f.permissions };
      if (!level) delete next[entry.module];
      else next[entry.module] = Object.fromEntries(entry.sections.map((s) => [s, level]));
      return { ...f, permissions: next };
    });
  }

  function giveEverything(level) {
    setForm((f) => ({
      ...f,
      permissions: level
        ? Object.fromEntries(PERMISSION_CATALOG.map((e) => [e.module, Object.fromEntries(e.sections.map((s) => [s, level]))]))
        : {},
    }));
  }

  /* ---- save / delete ---- */
  async function save(e) {
    e?.preventDefault();
    if (!form.name.trim()) return notify.error("Enter the staff name.");
    if (!form.loginId.trim()) return notify.error("Enter a Login ID.");
    if (!form.id && form.password.length < 6) return notify.error("Password must be at least 6 characters.");
    if (form.id && form.password && form.password.length < 6) return notify.error("Password must be at least 6 characters.");
    if (!Object.keys(form.permissions).length && form.isActive) {
      if (!window.confirm("No module is selected, so this staff member will not be able to open anything. Save anyway?")) return;
    }

    setBusy(true);
    try {
      const payload = { ...form };
      delete payload.id;
      if (form.id) {
        const res = await settingsApi.updateStaff(form.id, payload);
        showFlash("Updated Successfully");
        notify.success("Staff login updated. New permissions apply at once.");
        setForm((f) => ({ ...f, password: "" }));
        await load();
        return res;
      }
      const res = await settingsApi.createStaff(payload);
      showFlash("Saved Successfully");
      notify.success(`Login created. Staff can now sign in with ID "${res.data.loginId}".`);
      await load();
      setForm(blank());
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!form.id) return;
    if (!window.confirm(`Delete the login of ${form.name}? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await settingsApi.deleteStaff(form.id);
      notify.success("Staff login deleted.");
      setForm(blank());
      await load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const rows = users.map((u, i) => {
    const mods = PERMISSION_CATALOG
      .map((e) => [e.module, moduleLevel({ role: "staff", permissions: u.permissions }, e.module)])
      .filter(([, level]) => level > 0)
      .map(([name, level]) => `${name} (${levelText[level]})`);
    return [
      i + 1,
      u.name,
      u.loginId,
      u.designation || "-",
      mods.length ? mods.join(", ") : "-",
      <StatusBadge key={u.id} value={u.isActive ? "active" : "inactive"} />,
      u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString("en-IN") : "Never",
    ];
  });

  return (
    <FormShell
      icon={<UserCog size={16} />}
      title="Staff Users & Permissions"
      onClose={onClose}
      onSubmit={save}
      flash={flash}
      width="1180px"
      footer={
        <>
          <ActionButton
            submit green icon={<Save size={14} />} disabled={busy}
            text={busy ? "Saving..." : form.id ? "Update" : "Save"}
          />
          <ActionButton icon={<Plus size={14} />} text="New" onClick={() => setForm(blank())} />
          <ActionButton danger icon={<Trash2 size={14} />} text="Delete" onClick={remove} disabled={!form.id || busy} />
          <ActionButton danger icon={<X size={14} />} text="Close" onClick={onClose} />
        </>
      }
    >
      {/* EXISTING LOGINS */}
      <Section title={`Staff Logins (${users.length}) - click a row to edit`} icon={<UserCog size={12} />}>
        <DataTable
          heads={["#", "Name", "Login ID", "Designation", "Modules", "Status", "Last Login"]}
          rows={rows}
          onRowClick={pick}
          selectedIndex={selectedIndex}
          maxHeight="150px"
          empty="No staff login created yet."
        />
      </Section>

      {/* LOGIN DETAILS */}
      <Section title={form.id ? `Edit Login - ${form.name}` : "New Staff Login"} icon={<KeyRound size={12} />} className="mt-2" tone="b">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Staff Name *" value={form.name} onChange={set("name")} placeholder="Full name" />
          <Field label="Login ID *" value={form.loginId} onChange={set("loginId")} placeholder="Example: rahul01" autoComplete="off" />

          <div className="min-w-0">
            <label className="mb-0.5 block truncate text-[10px] font-semibold text-[#173b5c]">
              {form.id ? "New Password (leave blank to keep the old one)" : "Password * (min 6 characters)"}
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={form.password}
                onChange={(e) => set("password")(e.target.value)}
                autoComplete="new-password"
                placeholder={form.id ? "Unchanged" : "Password"}
                className={`${inputClass} pr-8`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#173b5c]"
                title={showPassword ? "Hide" : "Show"}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          <Field label="Designation" value={form.designation} onChange={set("designation")} placeholder="Example: Accountant" />
          <Field label="Mobile" value={form.mobile} onChange={set("mobile")} placeholder="Mobile number" />
          <SelectField
            label="Status"
            value={form.isActive ? "1" : "0"}
            onChange={(v) => set("isActive")(v === "1")}
            placeholder="Status"
            options={[
              { value: "1", label: "Active - can log in" },
              { value: "0", label: "Inactive - login blocked" },
            ]}
          />
        </div>
      </Section>

      {/* PERMISSIONS */}
      <Section title="Module & Section Permissions" icon={<ShieldCheck size={12} />} className="mt-2">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold text-[#173b5c]">Quick set for all modules:</span>
          <ActionButton icon={<ShieldCheck size={13} />} text="Everything: Read & Edit" onClick={() => giveEverything("edit")} />
          <ActionButton icon={<Eye size={13} />} text="Everything: Read only" onClick={() => giveEverything("read")} />
          <ActionButton danger icon={<X size={13} />} text="Clear all" onClick={() => giveEverything("")} />
        </div>

        <p className="mb-2 text-[10px] font-semibold text-[#173b5c]/80">
          <b>No access</b>: section is hidden. <b>Read only</b>: can open, search, view and print but cannot save.
          <b> Read &amp; Edit</b>: can also save, change and delete. The Settings module is only for the admin.
        </p>

        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {PERMISSION_CATALOG.map((entry) => {
            const whole = allLevel(entry, form.permissions);
            return (
              <div key={entry.module} className="rounded-lg border border-[#547c98] bg-white">
                <div className="flex items-center justify-between gap-2 rounded-t-lg bg-[#174f7b] px-2 py-1.5">
                  <span className="truncate text-[11px] font-black uppercase tracking-wide text-white">{entry.module}</span>
                  <select
                    value={whole}
                    onChange={(e) => setWholeModule(entry, e.target.value)}
                    className="h-6 rounded border border-[#f5d76e] bg-[#fff6d6] px-1 text-[10px] font-extrabold text-[#061a3a] outline-none"
                    title="Set every section of this module"
                  >
                    {whole === "mixed" && <option value="mixed">Custom</option>}
                    {LEVELS.map((l) => (
                      <option key={l.value} value={l.value}>{l.label}</option>
                    ))}
                  </select>
                </div>

                <div className="divide-y divide-[#dbe9f4] px-2 py-1">
                  {entry.sections.map((section) => (
                    <div key={section} className="flex items-center justify-between gap-2 py-1">
                      <span className="min-w-0 truncate text-[11px] font-semibold text-slate-800">{section}</span>
                      <select
                        value={form.permissions[entry.module]?.[section] || ""}
                        onChange={(e) => setSection(entry.module, section, e.target.value)}
                        className={`h-6 w-[96px] shrink-0 rounded border px-1 text-[10px] font-bold outline-none ${
                          form.permissions[entry.module]?.[section] === "edit"
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                            : form.permissions[entry.module]?.[section] === "read"
                            ? "border-sky-500 bg-sky-50 text-sky-800"
                            : "border-slate-300 bg-slate-50 text-slate-500"
                        }`}
                      >
                        {LEVELS.map((l) => (
                          <option key={l.value} value={l.value}>{l.label}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </Section>
    </FormShell>
  );
}
