import { SCHOOL_INFO } from "../config/schoolInfo";
import { esc } from "./halfSlip";

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const clean = (v) => String(v ?? "").trim();

// "2026-06-29" -> "29/06/2026"
function slashDate(value) {
  const raw = clean(value);
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : raw;
}

/* =========================================================
   ENQUIRY (form values or a saved record)  ->  SLIP DATA
========================================================= */

export function buildEnquirySlipData(d, enquiryNo = "") {
  const isAdmission = clean(d.purposeType || "For Admission") !== "Other";

  const about =
    clean(d.enquiryAbout) === "Other"
      ? clean(d.enquiryAboutOther) || "Other"
      : clean(d.enquiryAbout);

  // [label, value] rows shown in the slip (empty values are skipped)
  const details = isAdmission
    ? [
        ["Student Name", d.name],
        ["Class", d.className],
        ["Mother's Name", d.motherName],
        ["Mobile No.", d.mobile],
        ["Address", d.address],
      ]
    : [
        ["Name", d.name],
        ["Enquiry About", about],
        ["Details", d.purposeDetail],
        ["Mobile No.", d.mobile],
        ["Address", d.address],
      ];

  return {
    enquiryNo: clean(enquiryNo) || "-",
    date: slashDate(d.date),
    session: clean(d.session),
    mode: clean(d.enquiryMode),
    enquiredBy: clean(d.enquiredBy),
    type: isAdmission ? "For Admission" : "Other",
    sectionTitle: isAdmission ? "Student Details" : "Enquiry Details",
    details: details
      .map(([label, value]) => [label, clean(value)])
      .filter(([, value]) => value),
    remark: clean(d.remark),
  };
}

/* =========================================================
   SLIP HTML  (ONE QUARTER of an A4 sheet = 105 x 148.5 mm)
   Four enquiry slips fit on one A4 page. "position" chooses the quarter:
     0 top-left   1 top-right   2 bottom-left   3 bottom-right
   so a sheet can be fed to the printer again for the next slip.
========================================================= */

export const SLIP_POSITIONS = [
  { value: 0, label: "Top left" },
  { value: 1, label: "Top right" },
  { value: 2, label: "Bottom left" },
  { value: 3, label: "Bottom right" },
];

export function buildEnquirySlipHtml(data, position = 0) {
  const pos = Math.min(3, Math.max(0, Number(position) || 0));
  const left = pos % 2 === 0 ? "0" : "105mm";
  const top = pos < 2 ? "0" : "148.5mm";

  const logoUrl = SCHOOL_INFO.logo ? `${window.location.origin}${SCHOOL_INFO.logo}` : "";
  const row = (label, value, big = false) =>
    `<tr><td class="l">${esc(label)}</td><td class="c">:</td><td class="v ${big ? "big" : ""}">${esc(
      String(value ?? "").trim() || "-"
    )}</td></tr>`;

  const rows = [
    row("Enquiry No.", data.enquiryNo, true),
    row("Date", data.date),
    row("Session", data.session),
  ].join("");

  const details = [
    ...data.details.map(([label, value]) => row(label, value)),
    ...(data.remark ? [row("Remark", data.remark)] : []),
  ].join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Enquiry Slip ${esc(data.enquiryNo)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { width: 210mm; height: 297mm; position: relative; font-family: Arial, Helvetica, sans-serif; color: #111;
         -webkit-print-color-adjust: exact; print-color-adjust: exact; }

  /* the slip = one quarter of the sheet */
  .slip { position: absolute; left: ${left}; top: ${top}; width: 105mm; height: 148.5mm; padding: 2.5mm; }
  .frame { height: 100%; border: 0.3mm solid #0b2a5b; padding: 3mm 4mm 3mm; display: flex; flex-direction: column; overflow: hidden; }

  .head { display: flex; align-items: center; gap: 2mm; }
  .logo-box, .logo-space { width: 13mm; flex: 0 0 13mm; }
  .logo-box img { width: 13mm; height: 13mm; object-fit: contain; display: block; }
  .titles { flex: 1; text-align: center; }
  .titles h1 { margin: 0; font-family: Georgia, "Times New Roman", serif; font-size: 14.5px; line-height: 1.15; color: #0b2a5b; }
  .titles p { margin: 1mm 0 0; font-size: 7.5px; line-height: 1.25; font-weight: 700; color: #0b2a5b; }
  .rule { border: 0; border-top: 0.4mm solid #0b2a5b; margin: 2mm 0 2mm; }

  .banner { display: table; margin: 0 auto 2.2mm; padding: 1mm 8mm; background: #0b2a5b; color: #fff; font-size: 9.5px;
            font-weight: 800; letter-spacing: 0.4px; border-radius: 4px; }

  table { width: 100%; border-collapse: collapse; }
  td { border: 0.25mm solid #0b2a5b; padding: 1.1mm 1.6mm; font-size: 8.6px; line-height: 1.25; vertical-align: top; word-break: break-word; }
  td.l { width: 27mm; font-weight: 700; color: #0b2a5b; border-right: 0; }
  td.c { width: 2.5mm; padding: 1.1mm 0; text-align: center; border-left: 0; border-right: 0; color: #0b2a5b; font-weight: 700; }
  td.v { border-left: 0; font-weight: 600; }
  td.big { font-size: 10.5px; font-weight: 800; color: #0b2a5b; }

  .sec { margin: 2mm 0 1.4mm; padding: 1.2mm 2mm; background: #dfeaf5; border: 0.25mm solid #0b2a5b; border-left: 1.2mm solid #0b2a5b;
         font-size: 8px; font-weight: 800; letter-spacing: 0.8px; color: #0b2a5b; text-transform: uppercase; }

  .note { margin-top: 2mm; font-size: 7.6px; line-height: 1.35; color: #222; }
  .foot { margin-top: auto; display: flex; justify-content: space-between; align-items: flex-end; gap: 3mm; }
  .thanks .t1 { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-weight: 700; font-size: 10px; color: #0b2a5b; }
  .thanks .t2 { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: 7.5px; color: #0b2a5b; }
  .sign { width: 33mm; text-align: center; border-top: 0.35mm solid #0b2a5b; padding-top: 0.8mm; font-size: 8px; font-weight: 700; color: #0b2a5b; }
</style>
</head>
<body>
  <div class="slip">
    <div class="frame">
      <div class="head">
        <div class="logo-box">${logoUrl ? `<img src="${logoUrl}" alt="" onerror="this.style.visibility='hidden'" />` : ""}</div>
        <div class="titles">
          <h1>${esc(SCHOOL_INFO.name)}</h1>
          <p>${esc([SCHOOL_INFO.address, SCHOOL_INFO.phone].filter(Boolean).join("  |  "))}</p>
        </div>
        <div class="logo-space"></div>
      </div>
      <hr class="rule" />
      <div class="banner">ENQUIRY SLIP</div>

      <table>${rows}</table>
      <div class="sec">${esc(data.sectionTitle)}</div>
      <table>${details}</table>

      <div class="note">Please keep this slip safe and quote the <b>Enquiry No. ${esc(data.enquiryNo)}</b> when you visit the school for registration / further enquiry.</div>

      <div class="foot">
        <div class="thanks"><div class="t1">Thank you for your enquiry!</div><div class="t2">We will contact you soon.</div></div>
        <div class="sign">Authorized Signatory</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}
