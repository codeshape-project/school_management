import { useEffect, useState } from "react";
import { MapPin, Save, Plus, Search, Trash2 } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, SelectField, ActionButton, SearchButton,
  DataTable, StatusBadge, useFlash, inputClass, labelClass, optionsOf, money,
} from "./transportUi";

const blankStop = () => ({ id: null, stopName: "", monthlyFee: "" });
const blank = () => ({ name: "", vehicleId: "", status: "active", stops: [blankStop(), blankStop(), blankStop()] });

export default function RouteMaster({ onClose }) {
  const [form, setForm] = useState(blank);
  const [editId, setEditId] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [list, setList] = useState([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, showFlash] = useFlash();

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function load(search = q) {
    try {
      setList((await transportApi.routes({ q: search })).data || []);
    } catch (e) {
      notify.error(e.message);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        setVehicles((await transportApi.vehicles({ status: "active" })).data || []);
      } catch (e) {
        notify.error(e.message);
      }
    })();
    load("");
    // eslint-disable-next-line
  }, []);

  const setStop = (i, k, v) =>
    setForm((f) => ({ ...f, stops: f.stops.map((s, n) => (n === i ? { ...s, [k]: v } : s)) }));
  const addStop = () => setForm((f) => ({ ...f, stops: [...f.stops, blankStop()] }));
  const removeStop = (i) =>
    setForm((f) => ({ ...f, stops: f.stops.length > 1 ? f.stops.filter((_, n) => n !== i) : f.stops }));

  function reset() {
    setForm(blank());
    setEditId(null);
  }

  function pick(i) {
    const r = list[i];
    setEditId(r.id);
    setForm({
      name: r.name,
      vehicleId: r.vehicle_id ? String(r.vehicle_id) : "",
      status: r.status,
      stops: (r.stops || []).map((s) => ({ id: s.id, stopName: s.stopName, monthlyFee: String(s.monthlyFee) })),
    });
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await transportApi.saveRoute(form, editId);
      showFlash(editId ? "Updated Successfully" : "Saved Successfully");
      reset();
      load();
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormShell
      icon={<MapPin size={15} strokeWidth={2.8} />}
      title="Route & Stop Master"
      onClose={onClose}
      onSubmit={submit}
      flash={flash}
      footer={
        <>
          <ActionButton submit green disabled={busy} icon={<Save size={14} />} text={editId ? "Update" : "Save"} />
          <ActionButton icon={<Plus size={14} />} text="New" onClick={reset} />
        </>
      }
    >
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section title={editId ? "Edit Route" : "New Route"}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Field label="Route Name *" value={form.name} onChange={set("name")} placeholder="e.g. Lanka - BHU" />
            <SelectField
              label="Default Vehicle" value={form.vehicleId} onChange={set("vehicleId")} placeholder="Select vehicle"
              options={optionsOf(vehicles, (v) => `${v.vehicle_no} (${v.capacity} seats)`)}
            />
            <SelectField
              label="Status" value={form.status} onChange={set("status")} placeholder="Status"
              options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]}
            />
          </div>
        </Section>

        <Section title="Pickup Stops & Monthly Fee">
          <div className="space-y-1">
            <div className="grid grid-cols-[24px_1fr_110px_30px] gap-1">
              <span />
              <span className={labelClass}>Stop Name</span>
              <span className={labelClass}>Monthly Fee</span>
              <span />
            </div>
            {form.stops.map((s, i) => (
              <div key={i} className="grid grid-cols-[24px_1fr_110px_30px] items-center gap-1">
                <span className="text-center text-[10px] font-bold text-[#173b5c]">{i + 1}</span>
                <input className={inputClass} value={s.stopName} onChange={(e) => setStop(i, "stopName", e.target.value)} />
                <input className={inputClass} type="number" min="0" value={s.monthlyFee} onChange={(e) => setStop(i, "monthlyFee", e.target.value)} />
                <button
                  type="button" title="Remove stop" onClick={() => removeStop(i)}
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-red-300 bg-red-50 text-red-600 hover:bg-red-100"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <ActionButton icon={<Plus size={14} />} text="Add Stop" onClick={addStop} />
          </div>
        </Section>
      </div>

      <Section title="Routes" className="mt-2">
        <div className="mb-1.5 flex flex-wrap items-end gap-2">
          <div className="min-w-[200px] flex-1">
            <Field label="Search" value={q} onChange={setQ} placeholder="Route, stop or vehicle..." />
          </div>
          <SearchButton icon={<Search size={13} />} onClick={() => load()} />
        </div>
        <DataTable
          heads={["Route No.", "Route", "Vehicle", "Stops (fee / month)", "Students", "Status"]}
          rows={list.map((r) => [
            r.route_no, r.name, r.vehicle_no || "-",
            (r.stops || []).map((s) => `${s.stopName} (${money(s.monthlyFee).replace(".00", "")})`).join(", ") || "-",
            r.allotted,
            <StatusBadge key="s" value={r.status} />,
          ])}
          onRowClick={pick}
          selectedIndex={list.findIndex((r) => r.id === editId)}
          maxHeight="220px"
          empty="No routes yet. Add a route with its stops above."
        />
      </Section>
    </FormShell>
  );
}
