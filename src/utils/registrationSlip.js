import { slipDocument, infoTable, bottomBlock, footBlock, amountInWords, inr, slashDate, clean, esc } from "./halfSlip";

/* =========================================================
   REGISTRATION SLIP  (top half of A4 - same design as the Purchase slip)
========================================================= */

const FIELDS = [
  ["computerId", "Computer No."],
  ["admissionNo", "Admission No."],
  ["enquiryNo", "Enquiry No."],
  ["session", "Session"],
  ["formFor", "Form For"],
  ["className", "Class"],
  ["studentName", "Student Name"],
  ["gender", "Gender"],
  ["dateOfBirth", "Date of Birth", true],
  ["fatherName", "Father's Name"],
  ["fatherQualification", "Father Qualification"],
  ["motherName", "Mother's Name"],
  ["motherQualification", "Mother Qualification"],
  ["contactNo", "Contact No."],
  ["address", "Address"],
  ["city", "City"],
  ["state", "State"],
  ["entranceDate", "Entrance Date", true],
  ["upto", "Upto", true],
  ["formSubmitDate", "Form Submit Date", true],
  ["remarks", "Remarks"],
];

const num = (v) => {
  const n = Number(String(v ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export function buildRegistrationSlip(data) {
  const today = new Date().toLocaleDateString("en-GB");
  const date = slashDate(data.formDate) || today;

  const list = [
    ["Registration No.", data.formNo || "-", { big: true }],
    ["Date", date],
    ...FIELDS.filter(([key]) => clean(data[key])).map(([key, label, isDate]) => [
      label,
      isDate ? slashDate(data[key]) : clean(data[key]),
    ]),
  ];

  const fee = num(data.fee);
  const paid = num(data.amountPaid);
  const balance = Math.max(0, fee - paid);

  const rows = [];
  if (fee > 0) rows.push(["Registration Fee", `₹ ${inr(fee)}`, ""]);
  rows.push(["Amount Paid", `₹ ${inr(paid)}`, "total"]);
  if (fee > 0) rows.push(["Balance", `₹ ${inr(balance)}`, "due"]);

  const body = `${infoTable(list)}
  ${bottomBlock({
    words: `${paid > 0 ? `<div class="w">${esc(amountInWords(paid))}</div>` : ""}<div class="p">Computer generated registration slip. Please keep it safe.</div>`,
    rows,
  })}
  ${footBlock(["Parent / Guardian", "Authorized Signatory"])}`;

  return slipDocument({
    title: `Registration Slip ${data.formNo || ""}`,
    slips: [{ banner: "STUDENT REGISTRATION SLIP", body }],
  });
}
