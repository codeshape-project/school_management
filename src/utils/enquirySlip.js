import { slipDocument, infoTable, footBlock, esc } from "./halfSlip";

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
        ["Gender", d.gender],
        ["Date of Birth", slashDate(d.dateOfBirth)],
        ["Previous School", d.previousSchool],
        ["Father's Name", d.fatherName],
        ["Mother's Name", d.motherName],
        ["Relation", d.relation],
        ["Occupation", d.occupation],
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
   SLIP HTML  (top half of A4 - same design as the Purchase slip)
========================================================= */

export function buildEnquirySlipHtml(data) {
  const list = [
    ["Enquiry No.", data.enquiryNo, { big: true }],
    ["Date", data.date],
    ["Session", data.session],
    ["Enquiry Mode", data.mode],
    ["Enquiry Type", data.type],
    ["Enquired By", data.enquiredBy],
    { section: data.sectionTitle },
    ...data.details,
    ...(data.remark ? [["Remark", data.remark, { full: true }]] : []),
  ];

  const body = `${infoTable(list)}
  <div class="bottom"><div class="words"><div class="p">Please keep this slip safe and quote the <b>Enquiry No. ${esc(
    data.enquiryNo
  )}</b> when you visit the school for registration / further enquiry.</div></div></div>
  ${footBlock(
    ["Authorized Signatory"],
    '<div class="t1">Thank you for your enquiry!</div><div class="t2">We will contact you soon.</div>'
  )}`;

  return slipDocument({
    title: `Enquiry Slip ${data.enquiryNo}`,
    slips: [{ banner: "ENQUIRY SLIP", body }],
  });
}
