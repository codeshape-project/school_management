import { SCHOOL_INFO } from "../config/schoolInfo";

/* =========================================================
   TRANSFER CERTIFICATE  (A4, one page)
   Layout of the school's TC format:
     school logo + name + address on top, logo watermark in the middle,
     border around the whole certificate, Book No / Sr. No / Admission No,
     the 23 numbered points with a line for each answer,
     seal / class teacher / checked by / principal at the bottom.
   Only points that the TC form really asks are printed.
========================================================= */

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const text = (v) => String(v ?? "").trim();

/* 2015-04-12 -> 12-04-2015 (anything else is shown as typed) */
const dmy = (v) => {
  const s = text(v);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
};

/* date of birth in boxes:  [1][2] [0][4] [2][0][1][5] */
const dobBoxes = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(iso));
  const digits = m ? `${m[3]}${m[2]}${m[1]}`.split("") : Array(8).fill("");
  const box = (d) => `<span class="box">${esc(d)}</span>`;
  return `<span class="boxes">${digits.slice(0, 2).map(box).join("")}<i></i>${digits
    .slice(2, 4)
    .map(box)
    .join("")}<i></i>${digits.slice(4).map(box).join("")}</span>`;
};

const row = (no, label, value, { html = false } = {}) => `
  <div class="row">
    <span class="n">${no}.</span>
    <span class="l">${esc(label)}</span>
    <span class="v">${html ? value : esc(value)}</span>
  </div>`;

export function buildTcSlipHtml(data = {}) {
  const logo = SCHOOL_INFO.logo ? `${window.location.origin}${SCHOOL_INFO.logo}` : "";
  const subject = (n) => text(data[`subject${n}`]);
  const subjectCell = (n) => `<span class="sub"><b>${n})</b><span>${esc(subject(n))}</span></span>`;
  const electiveCell = (n, subjectNo) => `<span class="sub"><b>${n})</b><span>${esc(subject(subjectNo))}</span></span>`;

  const admissionLine = [text(data.dateOfAdmission) ? dmy(data.dateOfAdmission) : "", text(data.admissionInClass)]
    .filter(Boolean)
    .join("   -   ");
  const promotion = [text(data.qualifiedForPromotion), text(data.qualifiedForPromotion) === "Yes" ? text(data.promotionClass) : ""]
    .filter(Boolean)
    .join("   -   ");

  const items = [
    row(1, "Name of the pupil", data.studentName),
    row(2, "Father / Guardian's Name", data.fatherName),
    row(3, "Mother's Name", data.motherName),
    row(4, "Nationality", data.nationality),
    row(5, "Whether the candidate belongs to Schedule Caste / Schedule Tribe?", data.category),
    row(6, "Date of the first admission in school with Grade", admissionLine),
    row(7, "Date of birth (in Christian era) according to Admission Register (In figures)", dobBoxes(data.dateOfBirth), { html: true }),
    row(8, "Grade in which studying at the time of leaving", data.className),
    row(9, "School / Board Annual Examination last taken with result", data.lastClassResult),
    row(10, "Whether failed, if so once / twice in the same class", data.failedInSameClass),
    `<div class="row subjects">
       <span class="n">11.</span>
       <div class="sl">
         <div class="srow"><span class="l">Subjects studied - Compulsory</span>${[1, 2, 3].map(subjectCell).join("")}</div>
         <div class="srow"><span class="l"></span>${[4, 5, 6].map(subjectCell).join("")}</div>
         <div class="srow"><span class="l">Elective (if any)</span>${electiveCell(1, 7)}${electiveCell(2, 8)}<span class="sub"></span></div>
       </div>
     </div>`,
    row(12, "Whether qualified for promotion to higher class, if so, to which grade?", promotion),
    row(13, "Month up to which the pupil has paid school dues", data.duesPaidUpto),
    row(14, "Any fees concession availed of, if so the nature of such concession", data.feeConcession),
    row(15, "Total No. of working days", data.totalWorkingDays),
    row(16, "Total No. of working days present", data.totalPresentDays),
    row(17, "Whether NCC Cadet / Boy Scout / Girl Guide (details may be given)", data.nccScoutGuide),
    row(18, "Games played or extra / co-curricular activities in which the pupil usually took part with achievement level", data.gamesActivities),
    row(19, "General conduct", data.generalConduct),
    row(20, "Date of application for certificate", dmy(data.certificateApplicationDate)),
    row(21, "Date of issue of certificate", dmy(data.certificateIssueDate)),
    row(22, "Reason for leaving the school", data.reasonForLeaving),
    row(23, "Any other remarks", data.remarks),
  ].join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Transfer Certificate ${esc(data.admissionNo)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }

  .page { width: 210mm; height: 296.5mm; padding: 5mm; }
  .frame {
    position: relative; height: 100%; padding: 6mm 9mm 6mm; overflow: hidden;
    border: 0.45mm solid #0b2a5b; display: flex; flex-direction: column;
  }
  .frame::before { /* thin inner line = double border */
    content: ""; position: absolute; inset: 1.2mm; border: 0.2mm solid #0b2a5b; pointer-events: none;
  }
  .wm {
    position: absolute; left: 50%; top: 52%; width: 125mm; height: 125mm; object-fit: contain;
    transform: translate(-50%, -50%); opacity: 0.09; z-index: 0; pointer-events: none;
  }
  .frame > *:not(.wm) { position: relative; z-index: 1; }

  .head { display: flex; align-items: center; gap: 12px; }
  .logo-box, .logo-space { width: 24mm; flex: 0 0 24mm; }
  .logo-box img { width: 24mm; height: 24mm; object-fit: contain; display: block; }
  .titles { flex: 1; text-align: center; }
  .titles h1 { margin: 0; font-family: Georgia, "Times New Roman", serif; font-size: 29px; line-height: 1.15; color: #0b2a5b; }
  .titles p { margin: 4px 0 0; font-size: 12px; font-weight: 700; color: #0b2a5b; }
  .rule { border: 0; border-top: 0.5mm solid #0b2a5b; margin: 4mm 0 3mm; }

  .title { text-align: center; font-size: 21px; font-weight: 900; letter-spacing: 1.5px; color: #0b2a5b; margin: 1mm 0 4mm; }
  .nums { display: flex; justify-content: space-between; gap: 8mm; margin-bottom: 4mm; font-size: 13px; font-weight: 800; color: #0b2a5b; }
  .nums div { display: flex; align-items: flex-end; gap: 4px; white-space: nowrap; }
  .nums span.line { display: inline-block; min-width: 38mm; border-bottom: 0.3mm solid #0b2a5b; padding: 0 4px; color: #111; font-weight: 700; text-align: center; }

  .list { flex: 1; display: flex; flex-direction: column; justify-content: space-between; padding-bottom: 3mm; }
  .row { display: flex; align-items: flex-end; gap: 4px; font-size: 12px; line-height: 1.3; }
  .row .n { width: 7mm; flex: 0 0 7mm; color: #0b2a5b; }
  .row .l { flex: 0 1 auto; color: #0b2a5b; font-weight: 600; max-width: 118mm; }
  .row .v { flex: 1 1 28mm; min-height: 5mm; border-bottom: 0.3mm solid #0b2a5b; padding: 0 4px 0.5mm; font-weight: 700; color: #111; overflow-wrap: anywhere; }

  .boxes { display: inline-flex; align-items: center; gap: 0; }
  .box { display: inline-block; width: 6mm; height: 6mm; border: 0.3mm solid #0b2a5b; text-align: center; line-height: 5.4mm; font-size: 11px; font-weight: 800; }
  .boxes i { display: inline-block; width: 2.4mm; }

  .row.subjects { align-items: flex-start; }
  .sl { flex: 1; }
  .srow { display: flex; align-items: flex-end; gap: 3mm; margin-bottom: 1.6mm; }
  .srow .l { width: 53mm; flex: 0 0 53mm; max-width: none; text-align: left; font-weight: 600; color: #0b2a5b; }
  .sub { flex: 1; display: flex; align-items: flex-end; gap: 2px; }
  .sub b { color: #0b2a5b; font-weight: 600; }
  .sub span { flex: 1; min-height: 4.6mm; border-bottom: 0.3mm solid #0b2a5b; padding: 0 3px; font-weight: 700; }

  .foot { margin-top: 4mm; }
  .signs { display: flex; justify-content: space-between; font-size: 12px; font-weight: 800; color: #0b2a5b; padding: 0 2mm; }
  .bottomline { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8mm; font-size: 11px; color: #0b2a5b; }
  .bottomline .date { display: flex; align-items: flex-end; gap: 3px; }
  .bottomline .date span.line { display: inline-block; width: 42mm; border-bottom: 0.3mm solid #0b2a5b; }
  .bottomline .cs { font-weight: 600; padding-right: 10mm; }
</style>
</head>
<body>
<div class="page">
  <div class="frame">
    ${logo ? `<img class="wm" src="${logo}" alt="" />` : ""}

    <div class="head">
      <div class="logo-box">${logo ? `<img src="${logo}" alt="" onerror="this.style.visibility='hidden'" />` : ""}</div>
      <div class="titles">
        <h1>${esc(SCHOOL_INFO.name)}</h1>
        <p>${esc([SCHOOL_INFO.address, SCHOOL_INFO.phone].filter(Boolean).join("  |  "))}</p>
      </div>
      <div class="logo-space"></div>
    </div>
    <hr class="rule" />

    <div class="title">TRANSFER CERTIFICATE</div>

    <div class="nums">
      <div>Book No. <span class="line">${esc(text(data.bookNo) === "0" ? "" : data.bookNo)}</span></div>
      <div>Sr. No. <span class="line">${esc(text(data.serialNo) === "0" ? "" : data.serialNo)}</span></div>
      <div>Admission No. <span class="line">${esc(data.admissionNo)}</span></div>
    </div>

    <div class="list">${items}</div>

    <div class="foot">
      <div class="signs"><span>SCHOOL SEAL</span><span>CLASS TEACHER</span><span>CHECKED BY</span><span>PRINCIPAL</span></div>
      <div class="bottomline">
        <div class="date">DATE <span class="line"></span></div>
        <div class="cs">Counter signed (with seal)</div>
      </div>
    </div>
  </div>
</div>
</body>
</html>`;
}
