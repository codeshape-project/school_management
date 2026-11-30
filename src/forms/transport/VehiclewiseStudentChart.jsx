import { useEffect, useState } from "react";
import { PieChart, Printer, Download } from "lucide-react";
import { transportApi } from "../../api/transportApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { reportHtml } from "../../utils/transportPrint";
import {
  FormShell, Section, SelectField, ActionButton, DataTable,
  currentSession, sessionOptions, downloadCsv,
} from "./transportUi";

export default function VehiclewiseStudentChart({ onClose }) {
  const [session, setSession] = useState(currentSession());
  const [vehicles, setVehicles] = useState([]);
  const [picked, setPicked] = useState(null); // vehicle row
  const [students, setStudents] = useState([]);
  const [preview, setPreview] = useState(null);

  async function load(ses = session) {
    try {
      setVehicles((await transportApi.reportVehicles({ session: ses })).data || []);
    } catch (e) {
      notify.error(e.message);
    }
  }
  useEffect(() => {
    setPicked(null);
    setStudents([]);
    load(session);
    // eslint-disable-next-line
  }, [session]);

  async function pick(i) {
    const v = vehicles[i];
    setPicked(v);
    try {
      setStudents((await transportApi.reportStudents({ session, month: "All", vehicleId: v.id })).data || []);
    } catch (e) {
      notify.error(e.message);
    }
  }

  const totalSeats = vehicles.reduce((t, v) => t + v.capacity, 0);
  const totalUsed = vehicles.reduce((t, v) => t + v.allotted, 0);

  const heads = ["Vehicle", "Type", "Driver", "Routes", "Capacity", "Allotted", "Vacant", "Return Trip"];
  const body = vehicles.map((v) => [v.vehicle_no, v.vehicle_type, v.driver_name || "-", v.routes || "-", v.capacity, v.allotted, v.vacant, v.return_students]);
  const summary = ["Total", "", "", "", totalSeats, totalUsed, totalSeats - totalUsed, ""];

  const printAll = () =>
    setPreview({
      title: "Vehiclewise Student Chart",
      html: reportHtml({ title: "Vehiclewise Student Chart", subtitle: `Session ${session}`, groups: [{ heads, rows: body, summary, right: [4, 5, 6, 7] }] }),
    });

  const printStudents = () =>
    setPreview({
      title: picked.vehicle_no,
      html: reportHtml({
        title: `Students of Vehicle ${picked.vehicle_no}`, subtitle: `Session ${session} | ${students.length} of ${picked.capacity} seats`,
        groups: [{
          heads: ["#", "Student", "Class", "Route / Stop", "Seat", "Phone"],
          rows: students.map((s, i) => [i + 1, s.student_name, `${s.class_name || "-"} ${s.section || ""}`.trim(), `${s.route_name} / ${s.stop_name}`, s.seat_no || "-", s.phone || "-"]),
        }],
      }),
    });

  return (
    <>
      <FormShell
        icon={<PieChart size={15} strokeWidth={2.8} />}
        title="Vehiclewise Student Chart"
        onClose={onClose}
        onSubmit={(e) => e.preventDefault()}
        width="1180px"
        footer={
          <>
            <ActionButton icon={<Printer size={14} />} text="Print Chart" onClick={printAll} disabled={!vehicles.length} />
            <ActionButton icon={<Download size={14} />} text="Export CSV" onClick={() => downloadCsv(`vehiclewise-${session.replace(/\s/g, "")}.csv`, heads, [...body, summary])} disabled={!vehicles.length} />
            {picked && <ActionButton icon={<Printer size={14} />} text={`Print ${picked.vehicle_no} Students`} onClick={printStudents} />}
          </>
        }
      >
        <Section title="Seat Usage by Vehicle">
          <div className="mb-2 max-w-[200px]">
            <SelectField label="Session" value={session} onChange={(v) => v && setSession(v)} options={sessionOptions()} placeholder="Session" />
          </div>
          {vehicles.length === 0 ? (
            <p className="py-5 text-center text-sm font-semibold text-slate-500">No active vehicles yet. Add vehicles in Vehicle Master.</p>
          ) : (
            <div className="space-y-1">
              {vehicles.map((v, i) => {
                const pct = Math.min(100, Math.round((v.allotted / v.capacity) * 100));
                return (
                  <button
                    type="button" key={v.id} onClick={() => pick(i)}
                    className={`block w-full rounded-md border px-2 py-1.5 text-left ${picked?.id === v.id ? "border-[#b8860b] bg-[#f8e8a8]" : "border-[#a2b9c8] bg-white hover:bg-[#e6f0f7]"}`}
                  >
                    <div className="flex flex-wrap items-center gap-x-3 text-[11px] font-bold text-[#173b5c]">
                      <span className="min-w-[110px]">{v.vehicle_no}</span>
                      <span className="font-semibold text-slate-600">{v.vehicle_type}{v.driver_name ? ` | ${v.driver_name}` : ""}</span>
                      <span className="ml-auto">{v.allotted} / {v.capacity} seats {v.vacant < 0 ? "(over)" : `(${v.vacant} vacant)`}</span>
                    </div>
                    <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div className={`h-full ${pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                    </div>
                    {v.routes && <div className="mt-0.5 truncate text-[10px] text-slate-600">Routes: {v.routes}</div>}
                  </button>
                );
              })}
              <p className="pt-1 text-[11px] font-black text-[#173b5c]">Total: {totalUsed} of {totalSeats} seats allotted ({totalSeats - totalUsed} vacant)</p>
            </div>
          )}
        </Section>

        {picked && (
          <Section title={`Students on ${picked.vehicle_no} - ${session}`} className="mt-2">
            <DataTable
              heads={["#", "Student", "Class", "Route", "Stop", "Seat", "Phone"]}
              rows={students.map((s, i) => [i + 1, s.student_name, `${s.class_name || "-"} ${s.section || ""}`.trim(), s.route_name, s.stop_name, s.seat_no || "-", s.phone || "-"])}
              maxHeight="260px"
              empty="No students allotted to this vehicle for this session."
            />
          </Section>
        )}
      </FormShell>
      {preview && <PrintPreview title={preview.title} html={preview.html} onClose={() => setPreview(null)} />}
    </>
  );
}
