import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileText, FileDown, FileSpreadsheet, Printer, RefreshCw, X, Filter, ListChecks, Search } from "lucide-react";
import { healthApi } from "../../api/healthApi";
import { notify } from "../../components/Toast";
import PrintPreview from "../../components/PrintPreview";
import { SCHOOL_INFO } from "../../config/schoolInfo";
import { FormShell, Section, Field, SelectField, ActionButton, DataTable } from "../library/libraryUi";
import { StatCard } from "./healthParts";
import { toOpts, escapeHtml } from "./healthUtils";

const TYPES = [
  { value: "visits", label: "Health Records" },
  { value: "stock", label: "Medicine Stock (Available)" },
  { value: "register", label: "Stock In / Out Register" },
];

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "custom", label: "Date Range" },
];

const SORTS = {
  visits: [
    { value: "date_asc", label: "Oldest first" },
    { value: "name", label: "Name (A-Z)" },
    { value: "class", label: "Class / Section" },
  ],
  stock: [
    { value: "qty_asc", label: "Lowest stock first" },
    { value: "qty_desc", label: "Highest stock first" },
    { value: "expiry", label: "Expiry date" },
  ],
  register: [{ value: "date_asc", label: "Oldest first" }],
};

const STOCK_FILTER = [
  { value: "ok", label: "In stock" },
  { value: "low", label: "Low stock" },
  { value: "out", label: "Out of stock" },
  { value: "expiring", label: "Expiring in 30 days" },
  { value: "expired", label: "Expired" },
];

const EMPTY = {
  period: "", from: "", to: "", personType: "", session: "", className: "", section: "",
  status: "", outcome: "", medicine: "", category: "", stock: "", txnType: "", search: "", sort: "",
};

/* =========================================================
   HEALTH REPORT
   Same screen idea as the Student report: report type,
   period, filters, "Columns To Show", then Generate /
   Print / PDF / Excel (PDF + Excel carry the school name
   and address).
========================================================= */

export default function HealthReport({ onClose }) {
  const [type, setType] = useState("visits");
  const [meta, setMeta] = useState({ columns: [], sessions: [], classes: [], sections: [], medicines: [], categories: [], outcomes: [] });
  const [filters, setFilters] = useState({ ...EMPTY });
  const [picked, setPicked] = useState(() => new Set());
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState("");
  const [printHtml, setPrintHtml] = useState(null);

  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const requestId = useRef(0);

  // query sent to the server
  const params = useCallback(
    (extra = {}) => ({
      type,
      ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "")),
      ...(filters.period === "custom" ? {} : { from: "", to: "" }),
      ...extra,
    }),
    [type, filters]
  );

  /* ---------- generate ---------- */
  const generate = useCallback(
    async (override) => {
      const id = ++requestId.current;
      setLoading(true);
      try {
        const res = await healthApi.reportData(override || params());
        if (id === requestId.current) setReport(res.data);
      } catch (err) {
        if (id === requestId.current) {
          setReport(null);
          notify.error(err.message);
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [params]
  );

  /* ---------- report type changed: load its columns, reset filters, generate ---------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await healthApi.reportMeta(type);
        if (cancelled) return;
        setMeta(res.data);
        setPicked(new Set(res.data.columns.filter((c) => c.default).map((c) => c.key)));
        setFilters({ ...EMPTY });
        generate({ type });
      } catch (err) {
        if (!cancelled) notify.error(err.message);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const toggleColumn = (key) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const shownColumns = useMemo(
    () => (report?.columns || []).filter((c) => picked.has(c.key)),
    [report, picked]
  );

  const columnKeys = () => shownColumns.map((c) => c.key).join(",");

  /* ---------- downloads ---------- */
  async function download(format) {
    if (!shownColumns.length) return notify.error("Tick at least one column to show.");
    setBusy(format);
    try {
      await healthApi.downloadReport(format, params({ columns: columnKeys() }));
      notify.success(`${format === "excel" ? "Excel" : "PDF"} report downloaded.`);
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy("");
    }
  }

  /* ---------- print (school name + address on top) ---------- */
  function print() {
    if (!report) return notify.error("Generate the report first.");
    if (!shownColumns.length) return notify.error("Tick at least one column to show.");

    const landscape = shownColumns.length > 6;
    const head = shownColumns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("");
    const body = report.rows.length
      ? report.rows
          .map(
            (r, i) =>
              `<tr><td>${i + 1}</td>${shownColumns
                .map((c) => `<td class="${c.num ? "n" : ""}">${escapeHtml(r[c.key])}</td>`)
                .join("")}</tr>`
          )
          .join("")
      : `<tr><td colspan="${shownColumns.length + 1}" style="text-align:center;padding:14px">No records found for the selected filters.</td></tr>`;

    const logo = SCHOOL_INFO.logo ? `${window.location.origin}${SCHOOL_INFO.logo}` : "";

    setPrintHtml(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(report.title)}</title><style>
      @page{size:A4 ${landscape ? "landscape" : "portrait"};margin:10mm}
      *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;padding:10px;font-size:10px}
      .head{display:flex;align-items:center;gap:12px;border-bottom:2px solid #0b2a52;padding-bottom:6px}
      .head img{height:54px;width:54px;object-fit:contain}
      .head .t{flex:1;text-align:center}
      .head h1{margin:0;font-size:19px;color:#0b2a52} .head p{margin:2px 0 0;font-size:11px;color:#333}
      h2{text-align:center;font-size:13px;color:#0b2a52;margin:8px 0 2px;text-transform:uppercase}
      .meta{text-align:center;color:#444;font-size:9px;margin:1px 0}
      .sum{text-align:center;font-weight:bold;color:#0b2a52;font-size:10px;margin:4px 0 8px}
      table{width:100%;border-collapse:collapse;font-size:9px}
      th{background:#c8dce9;color:#0b2a52;text-align:left;border:1px solid #7ca7c2;padding:3px 4px}
      td{border:1px solid #c5d6e0;padding:3px 4px;vertical-align:top} td.n{text-align:right}
      tr:nth-child(even) td{background:#f1f6fa} thead{display:table-header-group} tr{page-break-inside:avoid}
    </style></head><body>
      <div class="head">${logo ? `<img src="${logo}" alt="">` : ""}
        <div class="t"><h1>${escapeHtml(SCHOOL_INFO.name)}</h1><p>${escapeHtml(SCHOOL_INFO.address)}</p></div></div>
      <h2>${escapeHtml(report.title)}</h2>
      <div class="meta">Generated: ${escapeHtml(new Date().toLocaleString("en-IN"))} &nbsp;|&nbsp; Records: ${report.total}</div>
      <div class="meta">${escapeHtml((report.filterSummary || []).join("  |  "))}</div>
      <div class="sum">${escapeHtml((report.summary || []).map((s) => `${s.label}: ${s.value}`).join("      "))}</div>
      <table><thead><tr><th>S.No</th>${head}</tr></thead><tbody>${body}</tbody></table>
    </body></html>`);
  }

  /* ---------- dropdown values ---------- */
  const isVisits = type === "visits";
  const isStock = type === "stock";
  const isRegister = type === "register";

  const clear = () => {
    setFilters({ ...EMPTY });
    generate({ type });
  };

  return (
    <>
      <FormShell
        icon={<FileText size={15} strokeWidth={2.8} />}
        title="Health Reports"
        onClose={onClose}
        onSubmit={(e) => {
          e.preventDefault();
          generate();
        }}
        width="1180px"
        footer={
          <>
            <ActionButton icon={<RefreshCw size={14} strokeWidth={2.5} />} text={loading ? "Loading..." : "Generate"} submit disabled={loading} />
            <ActionButton icon={<Printer size={14} strokeWidth={2.5} />} text="Print" onClick={print} disabled={!report} />
            <ActionButton icon={<FileDown size={14} strokeWidth={2.5} />} text={busy === "pdf" ? "Preparing..." : "Export PDF"} green onClick={() => download("pdf")} disabled={Boolean(busy)} />
            <ActionButton icon={<FileSpreadsheet size={14} strokeWidth={2.5} />} text={busy === "excel" ? "Preparing..." : "Export Excel"} green onClick={() => download("excel")} disabled={Boolean(busy)} />
            <ActionButton icon={<X size={14} strokeWidth={2.5} />} text="Exit" danger onClick={onClose} />
          </>
        }
      >
        {/* ---------------- report type ---------------- */}
        <Section title="Report Type" icon={<FileText size={13} />}>
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setType(t.value)}
                className={`h-8 rounded-md border px-4 text-[11px] font-extrabold transition-all ${
                  type === t.value
                    ? "border-[#f5d76e] bg-gradient-to-r from-[#f8e8a8] to-[#f3d978] text-[#061a3a]"
                    : "border-[#5685a6] bg-[#e4eef6] text-[#153b5a] hover:bg-[#d3e6f3]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Section>

        {/* ---------------- filters ---------------- */}
        <Section title="Filters" icon={<Filter size={13} />} className="mt-2" tone="b">
          <div className="grid grid-cols-2 gap-x-2 gap-y-2 md:grid-cols-4 xl:grid-cols-6">
            <SelectField label={isStock ? "Issued Qty Period" : "Period"} value={filters.period} onChange={set("period")} options={PERIODS} placeholder="All Dates" />
            {filters.period === "custom" && (
              <>
                <Field label="From Date" type="date" value={filters.from} onChange={set("from")} />
                <Field label="To Date" type="date" value={filters.to} onChange={set("to")} />
              </>
            )}

            {isVisits && (
              <>
                <SelectField
                  label="Student / Teacher"
                  value={filters.personType}
                  onChange={set("personType")}
                  options={[{ value: "student", label: "Students" }, { value: "staff", label: "Teachers / Staff" }]}
                  placeholder="All"
                />
                <SelectField label="Session" value={filters.session} onChange={set("session")} options={toOpts(meta.sessions)} placeholder="All Sessions" />
                <SelectField label="Class / Department" value={filters.className} onChange={set("className")} options={toOpts(meta.classes)} placeholder="All" />
                <SelectField label="Section / Designation" value={filters.section} onChange={set("section")} options={toOpts(meta.sections)} placeholder="All" />
                <SelectField label="Outcome" value={filters.outcome} onChange={set("outcome")} options={toOpts(meta.outcomes)} placeholder="All" />
                <SelectField
                  label="Status"
                  value={filters.status}
                  onChange={set("status")}
                  options={[{ value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" }]}
                  placeholder="Active"
                />
              </>
            )}

            {(isVisits || isRegister) && (
              <SelectField label="Medicine" value={filters.medicine} onChange={set("medicine")} options={toOpts(meta.medicines)} placeholder="All Medicines" />
            )}

            {(isStock || isRegister) && (
              <SelectField label="Category" value={filters.category} onChange={set("category")} options={toOpts(meta.categories)} placeholder="All Categories" />
            )}

            {isStock && (
              <>
                <SelectField label="Stock" value={filters.stock} onChange={set("stock")} options={STOCK_FILTER} placeholder="All" />
                <SelectField
                  label="Status"
                  value={filters.status}
                  onChange={set("status")}
                  options={[{ value: "inactive", label: "Inactive" }, { value: "all", label: "All" }]}
                  placeholder="Active"
                />
              </>
            )}

            {isRegister && (
              <SelectField
                label="Entry"
                value={filters.txnType}
                onChange={set("txnType")}
                options={[{ value: "in", label: "Stock In" }, { value: "out", label: "Stock Out" }]}
                placeholder="All"
              />
            )}

            <SelectField label="Sort" value={filters.sort} onChange={set("sort")} options={SORTS[type]} placeholder="Newest / A-Z" />

            <div className="col-span-2 min-w-0">
              <Field
                label={isVisits ? "Search (name / admission no / roll no / problem)" : "Search"}
                value={filters.search}
                onChange={set("search")}
                placeholder="Type to search"
              />
            </div>
          </div>

          <div className="mt-2 flex gap-2">
            <ActionButton icon={<Search size={14} strokeWidth={2.5} />} text="Show" submit />
            <ActionButton text="Clear Filters" onClick={clear} />
          </div>
        </Section>

        {/* ---------------- columns ---------------- */}
        <Section title="Columns To Show (print / PDF / Excel)" icon={<ListChecks size={13} />} className="mt-2">
          <div className="mb-1.5 flex gap-2">
            <button type="button" className="text-[10px] font-bold text-[#0b5fa5] hover:underline" onClick={() => setPicked(new Set(meta.columns.map((c) => c.key)))}>
              Select all
            </button>
            <button type="button" className="text-[10px] font-bold text-[#0b5fa5] hover:underline" onClick={() => setPicked(new Set(meta.columns.filter((c) => c.default).map((c) => c.key)))}>
              Default
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
            {meta.columns.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[#79a9c9] bg-white px-2 py-1 text-[11px] font-bold text-[#173b5c]">
                <input type="checkbox" checked={picked.has(c.key)} onChange={() => toggleColumn(c.key)} className="accent-[#174f7b]" />
                <span className="truncate">{c.label}</span>
              </label>
            ))}
          </div>
        </Section>

        {/* ---------------- result ---------------- */}
        {report && (
          <>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {report.summary.map((s, i) => (
                <StatCard key={s.label} label={s.label} value={s.value} tone={["blue", "green", "amber", "red", "blue"][i % 5]} />
              ))}
            </div>

            <Section title={`${report.title} - ${report.total} record${report.total === 1 ? "" : "s"}`} icon={<FileText size={13} />} className="mt-2">
              <p className="mb-1.5 text-[10px] font-semibold text-[#173b5c]">{report.filterSummary.join("   |   ")}</p>
              <DataTable
                maxHeight="340px"
                heads={["S.No", ...shownColumns.map((c) => c.label)]}
                rows={report.rows.map((r, i) => [i + 1, ...shownColumns.map((c) => r[c.key] ?? "")])}
              />
              {report.truncated && (
                <p className="mt-1 text-[10px] font-bold text-amber-700">Only the first rows are shown. Use filters to narrow the report.</p>
              )}
            </Section>
          </>
        )}
      </FormShell>

      {printHtml && (
        <PrintPreview
          title="Health Report"
          html={printHtml}
          pageWidth={shownColumns.length > 6 ? 1123 : 794}
          pageHeight={shownColumns.length > 6 ? 794 : 1123}
          onClose={() => setPrintHtml(null)}
        />
      )}
    </>
  );
}
