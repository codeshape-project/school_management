

// import {
//   saveForm,
//   uploadStudentPhoto,
//   searchRecords,
//   getAdmissionByFormNo,
// } from "../../api/formApi";

// import { useEffect, useRef, useState } from "react";
// import { notify } from "../../components/Toast";
// import { printAdmissionSlip } from "../../utils/admissionSlip";

// import {
//   UserPlus, Search, Save, Printer, X, Upload, RefreshCw, Camera,
// } from "lucide-react";

// const SEARCH_KEYS = ["studentStatus", "studentSearch", "studentSearchValue"];

// export default function StudentAdmissionForm({ onClose }) {
//   const [uploadStatus, setUploadStatus] = useState(false);
//   const [saving, setSaving] = useState(false);
//   const [fetching, setFetching] = useState(false);

//   const [photo, setPhoto] = useState(null);
//   const [photoFile, setPhotoFile] = useState(null);

//   const [admissionFormNo, setAdmissionFormNo] = useState("");
//   const [loadedId, setLoadedId] = useState(null);

//   const [studentFilter, setStudentFilter] = useState("Active");
//   const [studentBy, setStudentBy] = useState("name");
//   const [studentValue, setStudentValue] = useState("");

//   const fileInputRef = useRef(null);
//   const formRef = useRef(null);
//   const loadedFormNoRef = useRef("");

//   // "By Registration No" searches the registrations table, everything else
//   // searches the students table.
//   const isRegSearch = studentBy === "registrationNo";

//   const studentSearch = useRecordSearch(
//     isRegSearch ? "registration" : "admission",
//     isRegSearch ? "formNo" : studentBy,
//     studentValue,
//     isRegSearch ? undefined : studentFilter // registrations have no Active/Inactive status
//   );

//   const collectValues = () => {
//     const data = Object.fromEntries(new FormData(formRef.current).entries());
//     SEARCH_KEYS.forEach((key) => delete data[key]);
//     data.admissionFormNo = String(
//       data.admissionFormNo || admissionFormNo || ""
//     ).trim();
//     return data;
//   };

//   const fillForm = (values) => {
//     const formEl = formRef.current;
//     if (!formEl) return;

//     Object.entries(values).forEach(([name, value]) => {
//       if (SEARCH_KEYS.includes(name)) return;
//       const element = formEl.elements.namedItem(name);
//       if (!element || value === undefined || value === null) return;
//       if (element instanceof RadioNodeList) return;
//       if (element.type === "file") return;

//       if (element.type === "checkbox") {
//         element.checked =
//           value === true ||
//           String(value).toLowerCase() === "true" ||
//           String(value) === "1";
//       } else {
//         element.value = String(value);
//       }
//     });
//   };

//   const pickStudent = (row) => {
//     const data = { ...(row.form_data || {}) };

//     formRef.current?.reset(); // clear the previous student first

//     fillForm({
//       ...data,
//       name: data.name || row.name || "",
//       admissionNo: data.admissionNo || row.admission_no || "",
//       className: data.className || row.class_name || "",
//       section: data.section || row.section || "",
//       session: data.session || row.session || "",
//     });

//     const formNo = String(data.admissionFormNo || "").trim();
//     setAdmissionFormNo(formNo);
//     loadedFormNoRef.current = formNo.toLowerCase();

//     if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
//     setPhoto(row.photo_path || data.photoUrl || null);
//     setPhotoFile(null);
//     setUploadStatus(Boolean(row.photo_path || data.photoUrl));

//     setLoadedId(row.id || null);
//     setStudentValue("");
//   };

//   // Fill a NEW admission from a saved registration record.
//   // Registration and admission forms use different field names, so map them.
//   const pickRegistration = (row) => {
//     const d = row.form_data || {};

//     formRef.current?.reset();

//     fillForm({
//       registrationNo: row.record_no || d.formNo,
//       name: row.name || d.studentName || d.name,
//       fatherName: d.fatherName,
//       motherName: d.motherName,
//       className: row.class_name || d.className,
//       session: d.session,
//       gender: d.gender,
//       dateOfBirth: d.dateOfBirth,
//       computerId: d.computerId,
//       admissionNo: d.admissionNo,
//       presentAddress: d.address,
//       presentCity: d.city,
//       presentState: d.state,
//       presentContactNo: row.phone || d.contactNo,
//       remarks: d.remarks,
//     });

//     // this is a NEW admission, not an existing student record
//     setAdmissionFormNo("");
//     loadedFormNoRef.current = "";
//     setLoadedId(null);

//     if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
//     setPhoto(null);
//     setPhotoFile(null);
//     setUploadStatus(false);
//     setStudentValue("");
//   };

//   const fetchByFormNo = async (value, { quiet = false } = {}) => {
//     const term = String(value || "").trim();
//     if (!term || fetching) return;
//     if (quiet && term.toLowerCase() === loadedFormNoRef.current) return;

//     setFetching(true);
//     try {
//       const student = await getAdmissionByFormNo(term);

//       if (!student) {
//         // not an admission yet: try a registration with this number
//         const res = await searchRecords("registration", "formNo", term);
//         const rows = Array.isArray(res) ? res : res?.data || [];
//         const t = term.toLowerCase();

//         const match = rows.find(
//           (r) =>
//             String(r.record_no || "").toLowerCase() === t ||
//             String(r.form_data?.formNo || "").toLowerCase() === t
//         );

//         if (match) {
//           pickRegistration(match);
//           notify.success(`Registration details loaded: ${match.name || term}`);
//           return;
//         }

//         if (!quiet) {
//           notify.info(`No admission or registration found for "${term}".`);
//         }
//         return;
//       }

//       pickStudent(student);
//       notify.success(`Student details loaded: ${student.name || term}`);
//     } catch (error) {
//       console.error("Fetch admission error:", error);
//       notify.error(error.message || "Unable to fetch student details.");
//     } finally {
//       setFetching(false);
//     }
//   };

//   const submit = async (e) => {
//     e.preventDefault();
//     if (saving) return;

//     const data = collectValues();

//     if (!String(data.name || "").trim()) {
//       notify.error("Student name is required.");
//       return;
//     }

//     setSaving(true);
//     try {
//       const result = await saveForm("admission", data, { silent: true });
//       const saved = result?.data || result;
//       const studentId = saved?.id;

//       if (!studentId) {
//         throw new Error("Student was saved, but the server did not return a student ID.");
//       }

//       const formNo = saved?.form_data?.admissionFormNo || data.admissionFormNo;
//       setAdmissionFormNo(formNo);
//       loadedFormNoRef.current = String(formNo).toLowerCase();
//       setLoadedId(studentId);

//       let photoFailed = "";

//       if (photoFile) {
//         setUploadStatus(false);
//         try {
//           const uploadResult = await uploadStudentPhoto(studentId, photoFile);
//           const uploaded = uploadResult?.data || uploadResult;
//           const url = uploaded?.photo_path;

//           if (url) {
//             if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
//             setPhoto(url);
//             setPhotoFile(null);
//             setUploadStatus(true);
//           }
//         } catch (uploadError) {
//           console.error("Photo upload error:", uploadError);
//           photoFailed = uploadError.message || "Photo upload failed.";
//         }
//       }

//       notify.success(
//         saved?.updated
//           ? `Admission updated successfully! Form No. ${formNo}`
//           : `Admission saved successfully! Form No. ${formNo}`
//       );

//       if (photoFailed) {
//         notify.error(`Student saved, but the photo was not uploaded: ${photoFailed}`);
//       }
//     } catch (error) {
//       console.error("Admission save error:", error);
//       notify.error(error.message || "Unable to save student data.");
//     } finally {
//       setSaving(false);
//     }
//   };

//   const printSlip = () => {
//     const values = collectValues();

//     if (!String(values.name || "").trim()) {
//       notify.info("Fetch a student by Form No. (or fill the form) before printing the slip.");
//       return;
//     }

//     printAdmissionSlip({ ...values, photoUrl: photo || "" });
//   };

//   const clearAdmissionForm = () => {
//     formRef.current?.reset();
//     if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);

//     setPhoto(null);
//     setPhotoFile(null);
//     setStudentValue("");
//     setAdmissionFormNo("");
//     setLoadedId(null);
//     setUploadStatus(false);
//     loadedFormNoRef.current = "";

//     if (fileInputRef.current) fileInputRef.current.value = "";
//   };

//   const handlePhotoChange = (e) => {
//     const file = e.target.files?.[0];
//     if (!file) return;

//     if (!file.type.startsWith("image/")) {
//       notify.error("Please select an image file.");
//       e.target.value = "";
//       return;
//     }
//     if (file.size > 5 * 1024 * 1024) {
//       notify.error("Photo size must be less than 5 MB.");
//       e.target.value = "";
//       return;
//     }

//     if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
//     setPhoto(URL.createObjectURL(file));
//     setPhotoFile(file);
//     setUploadStatus(false);
//   };

//   const openPhotoPicker = () => fileInputRef.current?.click();

//   const clearPhotoSelection = () => {
//     if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
//     setPhoto(null);
//     setPhotoFile(null);
//     setUploadStatus(false);
//     if (fileInputRef.current) fileInputRef.current.value = "";
//   };

//   const photoRef = useRef(null);
//   photoRef.current = photo;

//   useEffect(() => {
//     return () => {
//       if (photoRef.current?.startsWith("blob:")) {
//         URL.revokeObjectURL(photoRef.current);
//       }
//     };
//   }, []);

//   /* ============ RENDER ============ */
//   return (
//     <form
//       ref={formRef}
//       onSubmit={submit}
//       className="flex h-auto max-h-[calc(100vh-72px)] w-full max-w-[1180px] flex-col overflow-hidden rounded-[22px] border-2 border-[#0b2a52] bg-[#dbe9f4] p-2.5 shadow-[0_0_18px_rgba(11,42,82,0.30)]"
//     >
//       {/* keeps the source registration number with the admission */}
//       <input type="hidden" name="registrationNo" />

//       {/* HEADER */}
//       <div className="flex min-h-[38px] shrink-0 items-center justify-between gap-2 rounded-lg border border-[#5d91b2] bg-gradient-to-r from-[#174f7b] via-[#216994] to-[#174f7b] px-3 py-1.5 text-white">
//         <div className="flex min-w-0 items-center gap-2">
//           <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#d8a928] text-[#102f4b]">
//             <UserPlus size={15} strokeWidth={2.8} />
//           </div>

//           <h2 className="truncate text-sm font-black tracking-wide sm:text-base">
//             Student Admission Form
//           </h2>
//           {loadedId && (
//             <span className="shrink-0 rounded-md border border-amber-300 bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-100">
//               Saved record - Save will update it
//             </span>
//           )}
//         </div>

//         <button
//           type="button"
//           onClick={onClose}
//           title="Close"
//           className="flex h-7 w-8 shrink-0 items-center justify-center rounded-md border border-red-300 bg-red-600 text-white transition-all hover:bg-red-700"
//         >
//           <X size={16} strokeWidth={3} />
//         </button>
//       </div>

//       {/* MAIN CONTENT */}
//       <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-1.5 pb-2 scrollbar-thin">
//         <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_230px]">

//           {/* LEFT SIDE */}
//           <div className="min-w-0">

//             {/* PRIMARY INFORMATION */}
//             <section className="rounded-lg border border-[#79a9c9] bg-[#e6f0f7] p-2 shadow-sm">
//               <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b border-[#c3d8e7] pb-1.5">
//                 <div className="flex h-7 items-center rounded-md border border-[#7ca7c2] bg-[#c8dce9] px-2 text-[10px] font-black uppercase tracking-wide text-[#163d5c]">
//                   Primary Information
//                 </div>

//                 <div className="hidden gap-1 xl:flex">
//                   <SmallTab active>Primary Information</SmallTab>
//                   <SmallTab>Parents Information</SmallTab>
//                   <SmallTab>Other Information</SmallTab>
//                   <SmallTab>Scanned Document</SmallTab>
//                 </div>
//               </div>

//               {/* GENERAL */}
//               <div className="rounded-md border border-[#567b94] bg-[#e3edf5] p-1.5">
//                 <SectionTitle title="General" />

//                 <div className="grid grid-cols-1 gap-x-2 gap-y-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">

//                   <div className="min-w-0">
//                     <label className={labelClass}>Adm. / Reg. Form No (Enter to Fetch)</label>

//                     <div className="flex gap-1">
//                       <input
//                         name="admissionFormNo"
//                         value={admissionFormNo}
//                         onChange={(e) => setAdmissionFormNo(e.target.value)}
//                         onBlur={(e) => fetchByFormNo(e.target.value, { quiet: true })}
//                         onKeyDown={(e) => {
//                           if (e.key === "Enter") {
//                             e.preventDefault();
//                             fetchByFormNo(e.currentTarget.value);
//                           }
//                         }}
//                         placeholder="Form no. + Enter"
//                         autoComplete="off"
//                         className={inputClass}
//                       />

//                       <button
//                         type="button"
//                         onMouseDown={(e) => e.preventDefault()}
//                         onClick={() => fetchByFormNo(admissionFormNo)}
//                         disabled={fetching}
//                         title="Fetch student by form no."
//                         className="flex h-7 w-8 shrink-0 items-center justify-center rounded-md border border-[#5d91b2] bg-[#174f7b] text-white hover:bg-[#216994] disabled:opacity-60"
//                       >
//                         <Search size={13} strokeWidth={2.6} />
//                       </button>
//                     </div>
//                   </div>

//                   <SelectField
//                     label="Session"
//                     name="session"
//                     options={[
//                       "2026 - 27",
//                       "2025 - 26",
//                       "2024 - 25",
//                     ]}
//                   />

//                   <Field
//                     label="Computer ID"
//                     name="computerId"
//                     placeholder="Computer ID"
//                   />

//                   <Field
//                     label="Adm. No"
//                     name="admissionNo"
//                     placeholder="Admission no."
//                   />

//                   <Field
//                     label="Class Roll No"
//                     name="classRollNo"
//                     placeholder="Roll no."
//                   />

//                   <Field
//                     label="Name"
//                     name="name"
//                     placeholder="Student name"
//                     className="xl:col-span-2"
//                   />

//                   <Field
//                     label="First Name"
//                     name="firstName"
//                     placeholder="First name"
//                   />

//                   <SelectField
//                     label="Class"
//                     name="className"
//                     options={[
//                       "Select Class",
//                       "Nursery",
//                       "LKG",
//                       "UKG",
//                       "Class 1",
//                       "Class 2",
//                       "Class 3",
//                       "Class 4",
//                       "Class 5",
//                       "Class 6",
//                       "Class 7",
//                       "Class 8",
//                       "Class 9",
//                       "Class 10",
//                       "Class 11",
//                       "Class 12",
//                     ]}
//                   />

//                   <SelectField
//                     label="Section"
//                     name="section"
//                     options={["Select Section", "A", "B", "C", "D"]}
//                   />

//                   <SelectField
//                     label="Adm. Type"
//                     name="admissionType"
//                     options={["New", "Old", "Transfer"]}
//                   />

//                   <SelectField
//                     label="Adm. Category"
//                     name="admissionCategory"
//                     options={[
//                       "Regular",
//                       "RTE",
//                       "Management",
//                       "Other",
//                     ]}
//                   />

//                   <SelectField
//                     label="Gender"
//                     name="gender"
//                     options={[
//                       "Select Gender",
//                       "Male",
//                       "Female",
//                       "Other",
//                     ]}
//                   />

//                   <Field
//                     label="Sr. No."
//                     name="serialNo"
//                     placeholder="Serial no."
//                   />

//                   <SelectField
//                     label="House"
//                     name="house"
//                     options={[
//                       "Select House",
//                       "Red",
//                       "Blue",
//                       "Green",
//                       "Yellow",
//                     ]}
//                   />

//                   <SelectField
//                     label="Religion"
//                     name="religion"
//                     options={[
//                       "Select Religion",
//                       "Hindu",
//                       "Muslim",
//                       "Sikh",
//                       "Christian",
//                       "Other",
//                     ]}
//                   />

//                   <SelectField
//                     label="Category"
//                     name="category"
//                     options={["General", "OBC", "SC", "ST", "Other"]}
//                   />

//                   <SelectField
//                     label="Caste"
//                     name="caste"
//                     options={["Select Caste", "Other"]}
//                   />

//                   <Field
//                     label="Aadhar No"
//                     name="aadharNo"
//                     placeholder="Aadhar no."
//                   />

//                   <Field
//                     label="E-Mail ID"
//                     name="email"
//                     placeholder="Email"
//                     type="email"
//                   />

//                   <Field
//                     label="P.E.N."
//                     name="pen"
//                     placeholder="PEN"
//                   />

//                   <SelectField
//                     label="Is Handicapped"
//                     name="isHandicapped"
//                     options={["NO", "YES"]}
//                   />

//                   <Field
//                     label="Describe"
//                     name="describe"
//                     placeholder="Description"
//                   />

//                   <SelectField
//                     label="Blood Group"
//                     name="bloodGroup"
//                     options={[
//                       "None",
//                       "A+",
//                       "A-",
//                       "B+",
//                       "B-",
//                       "AB+",
//                       "AB-",
//                       "O+",
//                       "O-",
//                     ]}
//                   />
//                 </div>
//               </div>
//             </section>

//             {/* LOWER INFORMATION */}
//             <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-3">

//               {/* PARENTS */}
//               <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
//                 <SectionTitle title="Parents" />

//                 <div className="space-y-1.5">
//                   <Field label="Father's Name" name="fatherName" placeholder="Father's name" full />
//                   <Field label="Father's Aadhar No" name="fatherAadharNo" placeholder="Aadhar no." full />
//                   <Field label="Mother's Name" name="motherName" placeholder="Mother's name" full />
//                   <Field label="Mother's Aadhar No" name="motherAadharNo" placeholder="Aadhar no." full />
//                   <Field label="Guardian's Name" name="guardianName" placeholder="Guardian name" full />
//                 </div>
//               </section>

//               {/* DATE */}
//               <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
//                 <SectionTitle title="Date" />

//                 <div className="space-y-1.5">
//                   <Field label="Date Of Birth" name="dateOfBirth" type="date" full />
//                   <Field label="Date Of Admission" name="dateOfAdmission" type="date" full />

//                   <SelectField
//                     label="Admission In Class"
//                     name="admissionInClass"
//                     options={[
//                       "Select Class",
//                       "Nursery",
//                       "LKG",
//                       "UKG",
//                       "Class 1",
//                       "Class 2",
//                       "Class 3",
//                       "Class 4",
//                       "Class 5",
//                       "Class 6",
//                       "Class 7",
//                       "Class 8",
//                       "Class 9",
//                       "Class 10",
//                       "Class 11",
//                       "Class 12",
//                     ]}
//                   />

//                   <label className="flex items-center gap-1.5 pt-0.5 text-[10px] font-semibold text-[#173b5c]">
//                     <input
//                       type="checkbox"
//                       name="isSingleChild"
//                       value="true"
//                       className="h-3.5 w-3.5 accent-[#174f7b]"
//                     />
//                     If Single Child
//                   </label>

//                   <div className="grid grid-cols-2 gap-1.5">
//                     <Field label="Height in Cm" name="heightCm" placeholder="Height" />
//                     <Field label="Weight in Kg" name="weightKg" placeholder="Weight" />
//                   </div>
//                 </div>
//               </section>

//               {/* DOCUMENTS */}
//               <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
//                 <SectionTitle title="Document Submitted" />

//                 <div className="space-y-1.5">
//                   <Field label="Date Of Birth Certificate" name="dobCertificateDate" type="date" full />
//                   <Field label="DOB Document" name="dobDocument" placeholder="DOB document" full />

//                   <div className="grid grid-cols-2 gap-1.5">
//                     <SelectField label="TC" name="tc" options={["Select", "Yes", "No"]} />
//                     <SelectField label="TC Type" name="tcType" options={["Select", "Original", "Duplicate"]} />
//                   </div>

//                   <Field label="Document No." name="documentNo" placeholder="Document no." full />
//                   <Field label="Remarks" name="remarks" placeholder="Remarks" full />
//                 </div>
//               </section>
//             </div>

//             {/* ADDRESS */}
//             <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
//               <AddressSection title="Present Address" prefix="present" />

//               <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
//                 <SectionTitle title="Permanent Address" />

//                 <div className="space-y-1.5">
//                   <Field label="Address" name="permanentAddress" placeholder="Permanent address" full />

//                   <div className="grid grid-cols-3 gap-1.5">
//                     <Field label="City" name="permanentCity" placeholder="City" />
//                     <Field label="District" name="permanentDistrict" placeholder="District" />
//                     <Field label="State" name="permanentState" placeholder="State" />
//                   </div>

//                   <div className="grid grid-cols-3 gap-1.5">
//                     <Field label="Contact No" name="permanentContactNo" placeholder="Contact" />
//                     <Field label="PIN CODE" name="permanentPinCode" placeholder="PIN" />
//                     <SelectField
//                       label="Zone"
//                       name="permanentZone"
//                       options={["Zone", "North", "South", "East", "West"]}
//                     />
//                   </div>

//                   <label className="flex items-center gap-1.5 text-[10px] font-semibold text-[#173b5c]">
//                     <input
//                       type="checkbox"
//                       name="permanentIsIndian"
//                       value="true"
//                       defaultChecked
//                       className="h-3.5 w-3.5 accent-[#174f7b]"
//                     />
//                     Is Indian
//                   </label>
//                 </div>
//               </section>
//             </div>
//           </div>

//           {/* RIGHT SIDE */}
//           <div className="flex min-w-0 flex-col gap-2">

//             {/* SEARCH STUDENT */}
//             <section className="rounded-lg border border-[#547c98] bg-[#d3e2ed] p-1.5">
//               <SectionTitle title="Search Student" />

//               <div className="flex flex-wrap items-center gap-2">
//                 <select
//                   name="studentStatus"
//                   value={studentFilter}
//                   onChange={(e) => setStudentFilter(e.target.value)}
//                   disabled={isRegSearch}
//                   title={isRegSearch ? "Status filter does not apply to registrations" : ""}
//                   className={`${inputClass} ${isRegSearch ? "opacity-50" : ""}`}
//                 >
//                   <option value="Active">Active</option>
//                   <option value="Inactive">Inactive</option>
//                   <option value="All">All</option>
//                 </select>

//                 <RadioOption
//                   label="By Name"
//                   name="studentSearch"
//                   value="name"
//                   defaultChecked
//                   onChange={() => setStudentBy("name")}
//                 />

//                 <RadioOption
//                   label="By Contact"
//                   name="studentSearch"
//                   value="contact"
//                   onChange={() => setStudentBy("contact")}
//                 />

//                 <RadioOption
//                   label="By Computer ID"
//                   name="studentSearch"
//                   value="computerId"
//                   onChange={() => setStudentBy("computerId")}
//                 />
// {/* 
//                 <RadioOption
//                   label="By Form No"
//                   name="studentSearch"
//                   value="admissionFormNo"
//                   onChange={() => setStudentBy("admissionFormNo")}
//                 /> */}

//                 <RadioOption
//                   label="By Registration No"
//                   name="studentSearch"
//                   value="registrationNo"
//                   onChange={() => setStudentBy("registrationNo")}
//                 />
//               </div>

//               <div className="relative mt-1.5">
//                 <Search
//                   size={12}
//                   className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
//                 />

//                 <input
//                   name="studentSearchValue"
//                   type="text"
//                   value={studentValue}
//                   onChange={(e) => setStudentValue(e.target.value)}
//                   onKeyDown={(e) => {
//                     if (e.key === "Enter") e.preventDefault();
//                   }}
//                   placeholder={
//                     isRegSearch
//                       ? "Search registration no..."
//                       : "Search student..."
//                   }
//                   className={`${inputClass} pl-7`}
//                 />
//               </div>

//               <div className="mt-1.5 h-[105px] overflow-y-auto rounded-md border border-[#a2b9c8] bg-[#edf4f8] p-1">
//                 <SearchList
//                   search={studentSearch}
//                   onPick={isRegSearch ? pickRegistration : pickStudent}
//                   showRegNo={isRegSearch}
//                 />
//               </div>
//             </section>

//             {/* STUDENT PHOTO */}
//             <section className="rounded-lg border border-[#547c98] bg-[#d3e2ed] p-1.5">
//               <SectionTitle title="Student Photo" />

//               <input
//                 ref={fileInputRef}
//                 type="file"
//                 accept="image/*"
//                 onChange={handlePhotoChange}
//                 className="hidden"
//               />

//               <div className="flex h-[145px] items-center justify-center overflow-hidden rounded-md border border-[#567b94] bg-[#e3edf5]">
//                 {photo ? (
//                   <img
//                     src={photo}
//                     alt="Student"
//                     className="h-full w-full object-cover"
//                   />
//                 ) : (
//                   <div className="text-center">
//                     <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#7ca7c2] bg-[#d8a928]/25">
//                       <Camera size={24} className="text-[#173b5c]/70" />
//                     </div>

//                     <p className="mt-1 text-[10px] font-black text-[#173b5c]">
//                       STUDENT PHOTO
//                     </p>

//                     <p className="text-[9px] font-semibold text-[#173b5c]/60">
//                       No photo selected
//                     </p>
//                   </div>
//                 )}
//               </div>

//               <button
//                 type="button"
//                 onClick={openPhotoPicker}
//                 className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[#5d91b2] bg-gradient-to-r from-[#174f7b] via-[#216994] to-[#174f7b] text-[10px] font-black text-white hover:shadow-md"
//               >
//                 <Camera size={12} />
//                 Take / Select Photo
//               </button>

//               <button
//                 type="button"
//                 onClick={openPhotoPicker}
//                 className="mt-1.5 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-[#5685a6] bg-[#e4eef6] text-[10px] font-bold text-[#153b5a] hover:bg-[#d3e6f3]"
//               >
//                 <Upload size={11} />
//                 Browse
//               </button>

//               <button
//                 type="button"
//                 onClick={clearPhotoSelection}
//                 className="mt-1.5 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-[#5685a6] bg-[#e4eef6] text-[10px] font-bold text-[#153b5a] hover:bg-[#d3e6f3]"
//               >
//                 <RefreshCw size={11} />
//                 Clear Photo
//               </button>
//             </section>

//             {/* UPLOAD STATUS */}
//             <section className="rounded-lg border border-[#547c98] bg-[#d3e2ed] p-1.5">
//               <SectionTitle title="Upload Status" />

//               <p className="text-[10px] font-semibold text-[#173b5c]">
//                 {uploadStatus
//                   ? "Photo uploaded successfully."
//                   : photo
//                   ? "Photo selected. Save the form to upload."
//                   : "No photo selected."}
//               </p>
//             </section>
//           </div>
//         </div>
//       </div>

//       {/* ACTION BAR */}
//       <div className="mt-1.5 shrink-0 rounded-lg border border-[#5d8ba7] bg-[#c7dce9] p-2.5">
//         <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
//           <ActionButton
//             type="submit"
//             icon={<Save size={14} strokeWidth={2.5} />}
//             label={saving ? "Saving..." : "Save"}
//             disabled={saving}
//             green
//           />

//           <ActionButton
//             type="button"
//             icon={<Printer size={14} strokeWidth={2.5} />}
//             label="Print Slip"
//             onClick={printSlip}
//           />

//           <ActionButton
//             type="button"
//             icon={<RefreshCw size={14} />}
//             label="New / Clear"
//             onClick={clearAdmissionForm}
//           />

//           <ActionButton
//             type="button"
//             icon={<X size={14} strokeWidth={2.5} />}
//             label="Exit"
//             red
//             onClick={onClose}
//           />
//         </div>
//       </div>
//     </form>
//   );
// }

// /* =========================================================
//    SHARED FIELD STYLES
// ========================================================= */

// const inputClass = `
//   h-7
//   w-full
//   rounded-md
//   border
//   border-[#0b2a52]
//   bg-white
//   px-2
//   text-[11px]
//   font-semibold
//   text-slate-800
//   outline-none
//   transition
//   focus:border-[#061a3a]
//   focus:ring-1
//   focus:ring-[#0b2a52]/30
// `;

// const labelClass = `
//   mb-0.5
//   block
//   whitespace-nowrap
//   text-[10px]
//   font-semibold
//   text-[#173b5c]
// `;

// /* =========================================================
//    FIELD
// ========================================================= */

// function Field({
//   label,
//   name,
//   placeholder = "",
//   type = "text",
//   full = false,
//   className = "",
// }) {
//   return (
//     <div className={`${full ? "w-full" : "min-w-0"} ${className}`}>
//       <label className={labelClass}>
//         {label}
//       </label>

//       <input
//         name={name}
//         type={type}
//         placeholder={placeholder}
//         className={inputClass}
//       />
//     </div>
//   );
// }

// /* =========================================================
//    SELECT
// ========================================================= */

// function SelectField({ label, name, options = [] }) {
//   return (
//     <div className="min-w-0">
//       <label className={labelClass}>
//         {label}
//       </label>

//       <select name={name} className={inputClass}>
//         {options.map((option) => (
//           <option key={option} value={option}>
//             {option}
//           </option>
//         ))}
//       </select>
//     </div>
//   );
// }

// /* =========================================================
//    SECTION TITLE
// ========================================================= */

// function SectionTitle({ title }) {
//   return (
//     <div className="mb-1.5 flex h-7 items-center rounded-md border border-[#7ca7c2] bg-[#c8dce9] px-2 text-[10px] font-black uppercase tracking-wide text-[#163d5c]">
//       {title}
//     </div>
//   );
// }

// /* =========================================================
//    ADDRESS
// ========================================================= */

// function AddressSection({ title, prefix = "present" }) {
//   return (
//     <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
//       <SectionTitle title={title} />

//       <div className="space-y-1.5">
//         <Field
//           label="Address"
//           name={`${prefix}Address`}
//           placeholder="Enter address"
//           full
//         />

//         <div className="grid grid-cols-3 gap-1.5">
//           <Field label="City" name={`${prefix}City`} placeholder="City" />
//           <Field label="District" name={`${prefix}District`} placeholder="District" />
//           <Field label="State" name={`${prefix}State`} placeholder="State" />
//         </div>

//         <div className="grid grid-cols-3 gap-1.5">
//           <Field
//             label="Contact No"
//             name={`${prefix}ContactNo`}
//             placeholder="Contact"
//           />

//           <Field
//             label="PIN CODE"
//             name={`${prefix}PinCode`}
//             placeholder="PIN"
//           />

//           <SelectField
//             label="Zone"
//             name={`${prefix}Zone`}
//             options={["Zone", "North", "South", "East", "West"]}
//           />
//         </div>
//       </div>
//     </section>
//   );
// }

// /* =========================================================
//    RADIO
// ========================================================= */

// function RadioOption({
//   label,
//   name,
//   value,
//   defaultChecked = false,
//   onChange,
// }) {
//   return (
//     <label className="flex items-center gap-1.5">
//       <input
//         type="radio"
//         name={name}
//         value={value}
//         defaultChecked={defaultChecked}
//         onChange={onChange}
//         className="h-3.5 w-3.5 accent-[#174f7b]"
//       />

//       <span className="text-[10px] font-semibold text-[#173b5c]">
//         {label}
//       </span>
//     </label>
//   );
// }

// /* =========================================================
//    TAB
// ========================================================= */

// function SmallTab({ children, active = false }) {
//   return (
//     <button
//       type="button"
//       className={`
//         rounded-md border px-2 py-1 text-[9px] font-bold transition-all
//         ${
//           active
//             ? "border-[#f5d76e] bg-gradient-to-r from-[#f8e8a8] to-[#f3d978] text-[#061a3a]"
//             : "border-[#79a9c9] bg-white text-[#173b5c] hover:border-[#0b5fa5]"
//         }
//       `}
//     >
//       {children}
//     </button>
//   );
// }

// /* =========================================================
//    LIVE STUDENT SEARCH
// ========================================================= */

// function useRecordSearch(type, by, value, status) {
//   const [results, setResults] = useState([]);
//   const [state, setState] = useState("idle");

//   useEffect(() => {
//     const term = value.trim();

//     if (!term) {
//       setResults([]);
//       setState("idle");
//       return undefined;
//     }

//     let cancelled = false;

//     setState("loading");

//     const timer = setTimeout(async () => {
//       try {
//         const result = await searchRecords(
//           type,
//           by,
//           term,
//           status
//         );

//         if (cancelled) return;

//         // accept both [..] and { data: [..] }
//         const rows = Array.isArray(result) ? result : result?.data || [];

//         setResults(rows);
//         setState(rows.length ? "done" : "empty");
//       } catch (error) {
//         console.error("Student search error:", error);

//         if (!cancelled) {
//           setResults([]);
//           setState("error");
//         }
//       }
//     }, 350);

//     return () => {
//       cancelled = true;
//       clearTimeout(timer);
//     };
//   }, [type, by, value, status]);

//   return { results, state };
// }

// /* =========================================================
//    SEARCH RESULT LIST
// ========================================================= */

// function SearchList({ search, onPick, showRegNo = false }) {
//   if (search.state !== "done") {
//     const message =
//       search.state === "loading"
//         ? "Searching..."
//         : search.state === "empty"
//         ? "No student found."
//         : search.state === "error"
//         ? "Unable to search."
//         : "Type a name or contact no. to search";

//     return (
//       <p className="px-1 py-1 text-[9px] font-semibold text-[#173b5c]/70">
//         {message}
//       </p>
//     );
//   }

//   return (
//     <div className="space-y-1">
//       {search.results.map((row) => (
//         <button
//           type="button"
//           key={row.id}
//           onClick={() => onPick(row)}
//           className="w-full rounded-md border border-[#79a9c9] bg-white px-2 py-1 text-left transition-all hover:border-[#0b5fa5] hover:bg-[#eef6fb]"
//         >
//           <div className="flex items-center justify-between gap-2">
//             <span className="truncate text-[10px] font-bold text-[#173b5c]">
//               {row.name || row.form_data?.name || row.form_data?.studentName || "-"}
//             </span>

//             <span className="shrink-0 rounded-md bg-[#174f7b] px-1.5 py-0.5 text-[8px] font-bold text-[#ffd75a]">
//               {showRegNo
//                 ? row.record_no || row.form_data?.formNo || "-"
//                 : row.form_data?.computerId ||
//                   row.form_data?.admissionFormNo ||
//                   row.admission_no ||
//                   row.record_no ||
//                   "-"}
//             </span>
//           </div>

//           <div className="mt-0.5 truncate text-[9px] text-[#173b5c]/70">
//             {`Class: ${row.class_name || row.form_data?.className || "-"} | Contact: ${
//               row.phone ||
//               row.form_data?.presentContactNo ||
//               row.form_data?.permanentContactNo ||
//               row.form_data?.contactNo ||
//               "-"
//             }`}
//           </div>
//         </button>
//       ))}
//     </div>
//   );
// }

// /* =========================================================
//    ACTION BUTTON
// ========================================================= */
// function ActionButton({
//   type = "button", icon, label, green = false, red = false,
//   disabled = false, onClick,
// }) {
//   return (
//     <button
//       type={type}
//       onClick={onClick}
//       disabled={disabled}
//       className={`
//         flex h-9 min-w-[90px] items-center justify-center gap-1.5
//         rounded-md border px-4 text-[11px] font-extrabold
//         transition-all active:scale-[0.97] disabled:cursor-wait disabled:opacity-60
//         ${
//           red
//             ? "border-red-500 bg-red-600 text-white hover:bg-red-700"
//             : green
//             ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
//             : "border-[#5685a6] bg-[#e4eef6] text-[#153b5a] hover:border-[#0b5fa5] hover:bg-[#d3e6f3]"
//         }
//       `}
//     >
//       {icon}
//       {label}
//     </button>
//   );
// }



import {
  saveForm,
  uploadStudentPhoto,
  searchRecords,
} from "../../api/formApi";

import { useEffect, useRef, useState } from "react";
import { notify } from "../../components/Toast";
import { printAdmissionSlip } from "../../utils/admissionSlip";

import {
  UserPlus, Search, Save, Printer, X, Upload, RefreshCw, Camera,
} from "lucide-react";

const SEARCH_KEYS = ["studentStatus", "studentSearch", "studentSearchValue"];

export default function StudentAdmissionForm({ onClose }) {
  const [uploadStatus, setUploadStatus] = useState(false);
  const [saving, setSaving] = useState(false);

  const [photo, setPhoto] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);

  const [admissionFormNo, setAdmissionFormNo] = useState("");
  const [loadedId, setLoadedId] = useState(null);

  const [studentFilter, setStudentFilter] = useState("Active");
  const [studentBy, setStudentBy] = useState("name");
  const [studentValue, setStudentValue] = useState("");

  const fileInputRef = useRef(null);
  const formRef = useRef(null);
  const loadedFormNoRef = useRef("");

  // the side panel searches enquiries, registrations and admissions together
  const studentSearch = useAllStudentSearch(studentBy, studentValue, studentFilter);

  const collectValues = () => {
    const data = Object.fromEntries(new FormData(formRef.current).entries());
    SEARCH_KEYS.forEach((key) => delete data[key]);
    data.admissionFormNo = String(
      data.admissionFormNo || admissionFormNo || ""
    ).trim();
    return data;
  };

  const fillForm = (values) => {
    const formEl = formRef.current;
    if (!formEl) return;

    Object.entries(values).forEach(([name, value]) => {
      if (SEARCH_KEYS.includes(name)) return;
      const element = formEl.elements.namedItem(name);
      if (!element || value === undefined || value === null) return;
      if (element instanceof RadioNodeList) return;
      if (element.type === "file") return;

      if (element.type === "checkbox") {
        element.checked =
          value === true ||
          String(value).toLowerCase() === "true" ||
          String(value) === "1";
      } else {
        element.value = String(value);
      }
    });
  };

  const pickStudent = (row) => {
    const data = { ...(row.form_data || {}) };

    formRef.current?.reset(); // clear the previous student first

    fillForm({
      ...data,
      name: data.name || row.name || "",
      admissionNo: data.admissionNo || row.admission_no || "",
      className: data.className || row.class_name || "",
      section: data.section || row.section || "",
      session: data.session || row.session || "",
    });

    const formNo = String(data.admissionFormNo || "").trim();
    setAdmissionFormNo(formNo);
    loadedFormNoRef.current = formNo.toLowerCase();

    if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
    setPhoto(row.photo_path || data.photoUrl || null);
    setPhotoFile(null);
    setUploadStatus(Boolean(row.photo_path || data.photoUrl));

    setLoadedId(row.id || null);
    setStudentValue("");
  };

  // Fill a NEW admission from a saved registration record.
  // Registration and admission forms use different field names, so map them.
  const pickRegistration = (row) => {
    const d = row.form_data || {};

    formRef.current?.reset();

    fillForm({
      registrationNo: row.record_no || d.formNo,
      name: row.name || d.studentName || d.name,
      fatherName: d.fatherName,
      motherName: d.motherName,
      className: row.class_name || d.className,
      session: d.session,
      gender: d.gender,
      dateOfBirth: d.dateOfBirth,
      computerId: d.computerId,
      admissionNo: d.admissionNo,
      presentAddress: d.address,
      presentCity: d.city,
      presentState: d.state,
      presentContactNo: row.phone || d.contactNo,
      remarks: d.remarks,
    });

    startNewAdmission();
  };

  // this is a NEW admission, not an existing student record
  const startNewAdmission = () => {
    setAdmissionFormNo("");
    loadedFormNoRef.current = "";
    setLoadedId(null);

    if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
    setPhoto(null);
    setPhotoFile(null);
    setUploadStatus(false);
    setStudentValue("");
  };

  // Fill a NEW admission from a saved enquiry (enquiry form field names differ too).
  const pickEnquiry = (row) => {
    const d = row.form_data || {};

    formRef.current?.reset();

    fillForm({
      name: row.name || d.name,
      fatherName: d.fatherName,
      motherName: d.motherName,
      className: row.class_name || d.className,
      session: d.session,
      gender: d.gender,
      dateOfBirth: d.dateOfBirth,
      presentAddress: d.address,
      presentContactNo: row.phone || d.mobile,
      remarks: d.remark,
    });

    startNewAdmission();
  };

  // One handler for the suggestion box: enquiry, registration or admission
  const pickSuggestion = ({ src, row }) => {
    const who = row.name || row.form_data?.name || row.form_data?.studentName || "";

    if (src === "admission") {
      pickStudent(row);
      notify.success(`Student details loaded: ${who}`);
    } else if (src === "registration") {
      pickRegistration(row);
      notify.success(`Registration details loaded: ${who}`);
    } else {
      pickEnquiry(row);
      notify.success(`Enquiry details loaded: ${who}`);
    }
  };

  /* ---------- type the form number + Enter: the student's data comes in ---------- */
  const [lookingUp, setLookingUp] = useState(false);
  const [popup, setPopup] = useState(null); // centre message box

  const sameNo = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

  const lookupFormNo = async (value) => {
    const no = String(value || "").trim();
    if (!no || lookingUp) return;

    setLookingUp(true);
    try {
      /* 1) a registration form number */
      const regResult = await searchRecords("registration", "formNo", no);
      const regRows = regResult?.data || [];
      const reg =
        regRows.find((r) => sameNo(r.record_no, no) || sameNo(r.form_data?.formNo, no)) ||
        (regRows.length === 1 ? regRows[0] : null);

      if (reg) {
        // already admitted? (the admission keeps the registration number it came from)
        const admResult = await searchRecords("admission", "", reg.record_no);
        const done = (admResult?.data || []).find((a) => sameNo(a.form_data?.registrationNo, reg.record_no));

        if (done) {
          setPopup({
            type: "duplicate",
            message: `Student admission already done with admission number ${
              done.admission_no || done.form_data?.admissionNo || done.form_data?.admissionFormNo || done.record_no
            }.`,
          });
          return;
        }

        pickRegistration(reg);
        notify.success(`Registration details loaded: ${reg.name || reg.form_data?.studentName || ""}`);
        return;
      }

      /* 2) an admission form number that is already saved (to view / correct it) */
      const admResult = await searchRecords("admission", "admissionFormNo", no);
      const adm = (admResult?.data || []).find((a) => sameNo(a.form_data?.admissionFormNo, no));
      if (adm) {
        pickStudent(adm);
        notify.success(`Student details loaded: ${adm.name || ""}`);
        return;
      }

      notify.error(`No registration found with form number ${no}.`);
    } catch (error) {
      notify.error(error.message || "Unable to search the form number.");
    } finally {
      setLookingUp(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const data = collectValues();

    if (!String(data.name || "").trim()) {
      notify.error("Student name is required.");
      return;
    }

    setSaving(true);
    try {
      const result = await saveForm("admission", data, { silent: true });
      const saved = result?.data || result;
      const studentId = saved?.id;

      if (!studentId) {
        throw new Error("Student was saved, but the server did not return a student ID.");
      }

      const formNo = saved?.form_data?.admissionFormNo || data.admissionFormNo;
      setAdmissionFormNo(formNo);
      // show the computer number that the server just made
      if (saved?.form_data?.computerId) fillForm({ computerId: saved.form_data.computerId });
      loadedFormNoRef.current = String(formNo).toLowerCase();
      setLoadedId(studentId);

      let photoFailed = "";

      if (photoFile) {
        setUploadStatus(false);
        try {
          const uploadResult = await uploadStudentPhoto(studentId, photoFile);
          const uploaded = uploadResult?.data || uploadResult;
          const url = uploaded?.photo_path;

          if (url) {
            if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
            setPhoto(url);
            setPhotoFile(null);
            setUploadStatus(true);
          }
        } catch (uploadError) {
          console.error("Photo upload error:", uploadError);
          photoFailed = uploadError.message || "Photo upload failed.";
        }
      }

      setPopup({
        type: "done",
        updated: Boolean(saved?.updated),
        admissionNo: saved?.form_data?.admissionNo || saved?.admission_no || data.admissionNo || "-",
        computerId: saved?.form_data?.computerId || "-",
        name: saved?.name || data.name,
      });

      if (photoFailed) {
        notify.error(`Student saved, but the photo was not uploaded: ${photoFailed}`);
      }
    } catch (error) {
      console.error("Admission save error:", error);
      if (/already done/i.test(error.message || "")) {
        setPopup({ type: "duplicate", message: error.message });
      } else {
        notify.error(error.message || "Unable to save student data.");
      }
    } finally {
      setSaving(false);
    }
  };

  const printSlip = () => {
    const values = collectValues();

    if (!String(values.name || "").trim()) {
      notify.info("Search a student (or fill the form) before printing the slip.");
      return;
    }

    printAdmissionSlip({ ...values, photoUrl: photo || "" });
  };

  const clearAdmissionForm = () => {
    formRef.current?.reset();
    if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);

    setPhoto(null);
    setPhotoFile(null);
    setStudentValue("");
    setAdmissionFormNo("");
    setLoadedId(null);
    setUploadStatus(false);
    loadedFormNoRef.current = "";

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      notify.error("Please select an image file.");
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      notify.error("Photo size must be less than 5 MB.");
      e.target.value = "";
      return;
    }

    if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
    setPhoto(URL.createObjectURL(file));
    setPhotoFile(file);
    setUploadStatus(false);
  };

  const openPhotoPicker = () => fileInputRef.current?.click();

  const clearPhotoSelection = () => {
    if (photo?.startsWith("blob:")) URL.revokeObjectURL(photo);
    setPhoto(null);
    setPhotoFile(null);
    setUploadStatus(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const photoRef = useRef(null);
  photoRef.current = photo;

  useEffect(() => {
    return () => {
      if (photoRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(photoRef.current);
      }
    };
  }, []);

  /* ============ RENDER ============ */
  return (
    <>
    <form
      ref={formRef}
      onSubmit={submit}
      className="flex h-auto max-h-[calc(100vh-72px)] w-full max-w-[1180px] flex-col overflow-hidden rounded-[22px] border-2 border-[#0b2a52] bg-[#dbe9f4] p-2.5 shadow-[0_0_18px_rgba(11,42,82,0.30)]"
    >
      {/* HEADER */}
      <div className="flex min-h-[38px] shrink-0 items-center justify-between gap-2 rounded-lg border border-[#5d91b2] bg-gradient-to-r from-[#174f7b] via-[#216994] to-[#174f7b] px-3 py-1.5 text-white">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#d8a928] text-[#102f4b]">
            <UserPlus size={15} strokeWidth={2.8} />
          </div>

          <h2 className="truncate text-sm font-black tracking-wide sm:text-base">
            Student Admission Form
          </h2>
          {loadedId && (
            <span className="shrink-0 rounded-md border border-amber-300 bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-100">
              Saved record - Save will update it
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Close"
          className="flex h-7 w-8 shrink-0 items-center justify-center rounded-md border border-red-300 bg-red-600 text-white transition-all hover:bg-red-700"
        >
          <X size={16} strokeWidth={3} />
        </button>
      </div>

      {/* MAIN CONTENT */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-1.5 pb-2 scrollbar-thin">
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_230px]">

          {/* LEFT SIDE */}
          <div className="min-w-0">

            {/* PRIMARY INFORMATION */}
            <section className="rounded-lg border border-[#79a9c9] bg-[#e6f0f7] p-2 shadow-sm">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b border-[#c3d8e7] pb-1.5">
                <div className="flex h-7 items-center rounded-md border border-[#7ca7c2] bg-[#c8dce9] px-2 text-[10px] font-black uppercase tracking-wide text-[#163d5c]">
                  Primary Information
                </div>

                <div className="hidden gap-1 xl:flex">
                  <SmallTab active>Primary Information</SmallTab>
                  <SmallTab>Parents Information</SmallTab>
                  <SmallTab>Other Information</SmallTab>
                  <SmallTab>Scanned Document</SmallTab>
                </div>
              </div>

              {/* GENERAL */}
              <div className="rounded-md border border-[#567b94] bg-[#e3edf5] p-1.5">
                <SectionTitle title="General" />

                <div className="grid grid-cols-1 gap-x-2 gap-y-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">

                  <div className="min-w-0 sm:col-span-2">
                    <label className={labelClass}>
                      Registration / Form No. (type and press Enter)
                    </label>
                    <input
                      name="registrationNo"
                      placeholder="e.g. REG-2026-0001"
                      autoComplete="off"
                      disabled={lookingUp}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault(); // Enter must not save the form
                        lookupFormNo(e.currentTarget.value);
                      }}
                      className={inputClass}
                    />
                  </div>

                  <div className="min-w-0">
                    <label className={labelClass}>Adm. Form No</label>
                    <input
                      name="admissionFormNo"
                      value={admissionFormNo}
                      onChange={(e) => setAdmissionFormNo(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.preventDefault();
                      }}
                      placeholder="Auto"
                      autoComplete="off"
                      className={inputClass}
                    />
                  </div>

                  <SelectField
                    label="Session"
                    name="session"
                    options={[
                      "2026 - 27",
                      "2025 - 26",
                      "2024 - 25",
                    ]}
                  />

                  <Field
                    label="Computer No. (Auto)"
                    name="computerId"
                    placeholder="Generated on Save"
                    readOnly
                  />

                  <Field
                    label="Adm. No"
                    name="admissionNo"
                    placeholder="Admission no."
                  />

                  <Field
                    label="Class Roll No"
                    name="classRollNo"
                    placeholder="Roll no."
                  />

                  <Field
                    label="Name"
                    name="name"
                    placeholder="Student name"
                    className="xl:col-span-2"
                  />

                  <Field
                    label="First Name"
                    name="firstName"
                    placeholder="First name"
                  />

                  <SelectField
                    label="Class"
                    name="className"
                    options={[
                      "Select Class",
                      "Nursery",
                      "LKG",
                      "UKG",
                      "Class 1",
                      "Class 2",
                      "Class 3",
                      "Class 4",
                      "Class 5",
                      "Class 6",
                      "Class 7",
                      "Class 8",
                      "Class 9",
                      "Class 10",
                      "Class 11",
                      "Class 12",
                    ]}
                  />

                  <SelectField
                    label="Section"
                    name="section"
                    options={["Select Section", "A", "B", "C", "D"]}
                  />

                  <SelectField
                    label="Adm. Type"
                    name="admissionType"
                    options={["New", "Old", "Transfer"]}
                  />

                  <SelectField
                    label="Adm. Category"
                    name="admissionCategory"
                    options={[
                      "Regular",
                      "RTE",
                      "Management",
                      "Other",
                    ]}
                  />

                  <SelectField
                    label="Gender"
                    name="gender"
                    options={[
                      "Select Gender",
                      "Male",
                      "Female",
                      "Other",
                    ]}
                  />

                  <Field
                    label="Sr. No."
                    name="serialNo"
                    placeholder="Serial no."
                  />

                  <SelectField
                    label="House"
                    name="house"
                    options={[
                      "Select House",
                      "Red",
                      "Blue",
                      "Green",
                      "Yellow",
                    ]}
                  />

                  <SelectField
                    label="Religion"
                    name="religion"
                    options={[
                      "Select Religion",
                      "Hindu",
                      "Muslim",
                      "Sikh",
                      "Christian",
                      "Other",
                    ]}
                  />

                  <SelectField
                    label="Category"
                    name="category"
                    options={["General", "OBC", "SC", "ST", "Other"]}
                  />

                  <SelectField
                    label="Caste"
                    name="caste"
                    options={["Select Caste", "Other"]}
                  />

                  <Field
                    label="Aadhar No"
                    name="aadharNo"
                    placeholder="Aadhar no."
                  />

                  <Field
                    label="E-Mail ID"
                    name="email"
                    placeholder="Email"
                    type="email"
                  />

                  <Field
                    label="P.E.N."
                    name="pen"
                    placeholder="PEN"
                  />

                  <SelectField
                    label="Is Handicapped"
                    name="isHandicapped"
                    options={["NO", "YES"]}
                  />

                  <Field
                    label="Describe"
                    name="describe"
                    placeholder="Description"
                  />

                  <SelectField
                    label="Blood Group"
                    name="bloodGroup"
                    options={[
                      "None",
                      "A+",
                      "A-",
                      "B+",
                      "B-",
                      "AB+",
                      "AB-",
                      "O+",
                      "O-",
                    ]}
                  />
                </div>
              </div>
            </section>

            {/* LOWER INFORMATION */}
            <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-3">

              {/* PARENTS */}
              <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
                <SectionTitle title="Parents" />

                <div className="space-y-1.5">
                  <Field label="Father's Name" name="fatherName" placeholder="Father's name" full />
                  <Field label="Father's Aadhar No" name="fatherAadharNo" placeholder="Aadhar no." full />
                  <Field label="Mother's Name" name="motherName" placeholder="Mother's name" full />
                  <Field label="Mother's Aadhar No" name="motherAadharNo" placeholder="Aadhar no." full />
                  <Field label="Guardian's Name" name="guardianName" placeholder="Guardian name" full />
                </div>
              </section>

              {/* DATE */}
              <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
                <SectionTitle title="Date" />

                <div className="space-y-1.5">
                  <Field label="Date Of Birth" name="dateOfBirth" type="date" full />
                  <Field label="Date Of Admission" name="dateOfAdmission" type="date" full />

                  <SelectField
                    label="Admission In Class"
                    name="admissionInClass"
                    options={[
                      "Select Class",
                      "Nursery",
                      "LKG",
                      "UKG",
                      "Class 1",
                      "Class 2",
                      "Class 3",
                      "Class 4",
                      "Class 5",
                      "Class 6",
                      "Class 7",
                      "Class 8",
                      "Class 9",
                      "Class 10",
                      "Class 11",
                      "Class 12",
                    ]}
                  />

                  <label className="flex items-center gap-1.5 pt-0.5 text-[10px] font-semibold text-[#173b5c]">
                    <input
                      type="checkbox"
                      name="isSingleChild"
                      value="true"
                      className="h-3.5 w-3.5 accent-[#174f7b]"
                    />
                    If Single Child
                  </label>

                  <div className="grid grid-cols-2 gap-1.5">
                    <Field label="Height in Cm" name="heightCm" placeholder="Height" />
                    <Field label="Weight in Kg" name="weightKg" placeholder="Weight" />
                  </div>
                </div>
              </section>

              {/* DOCUMENTS */}
              <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
                <SectionTitle title="Document Submitted" />

                <div className="space-y-1.5">
                  <Field label="Date Of Birth Certificate" name="dobCertificateDate" type="date" full />
                  <Field label="DOB Document" name="dobDocument" placeholder="DOB document" full />

                  <div className="grid grid-cols-2 gap-1.5">
                    <SelectField label="TC" name="tc" options={["Select", "Yes", "No"]} />
                    <SelectField label="TC Type" name="tcType" options={["Select", "Original", "Duplicate"]} />
                  </div>

                  <Field label="Document No." name="documentNo" placeholder="Document no." full />
                  <Field label="Remarks" name="remarks" placeholder="Remarks" full />
                </div>
              </section>
            </div>

            {/* ADDRESS */}
            <div className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
              <AddressSection title="Present Address" prefix="present" />

              <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
                <SectionTitle title="Permanent Address" />

                <div className="space-y-1.5">
                  <Field label="Address" name="permanentAddress" placeholder="Permanent address" full />

                  <div className="grid grid-cols-3 gap-1.5">
                    <Field label="City" name="permanentCity" placeholder="City" />
                    <Field label="District" name="permanentDistrict" placeholder="District" />
                    <Field label="State" name="permanentState" placeholder="State" />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <Field label="Contact No" name="permanentContactNo" placeholder="Contact" />
                    <Field label="PIN CODE" name="permanentPinCode" placeholder="PIN" />
                    <SelectField
                      label="Zone"
                      name="permanentZone"
                      options={["Zone", "North", "South", "East", "West"]}
                    />
                  </div>

                  <label className="flex items-center gap-1.5 text-[10px] font-semibold text-[#173b5c]">
                    <input
                      type="checkbox"
                      name="permanentIsIndian"
                      value="true"
                      defaultChecked
                      className="h-3.5 w-3.5 accent-[#174f7b]"
                    />
                    Is Indian
                  </label>
                </div>
              </section>
            </div>
          </div>

          {/* RIGHT SIDE */}
          <div className="flex min-w-0 flex-col gap-2">

            {/* SEARCH STUDENT */}
            <section className="rounded-lg border border-[#547c98] bg-[#d3e2ed] p-1.5">
              <SectionTitle title="Search Student" />

              <div className="flex flex-wrap items-center gap-2">
                <select
                  name="studentStatus"
                  value={studentFilter}
                  onChange={(e) => setStudentFilter(e.target.value)}
                  title="Status filter applies to admitted students only"
                  className={inputClass}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="All">All</option>
                </select>

                <RadioOption
                  label="By Name"
                  name="studentSearch"
                  value="name"
                  defaultChecked
                  onChange={() => setStudentBy("name")}
                />

                <RadioOption
                  label="By Contact"
                  name="studentSearch"
                  value="contact"
                  onChange={() => setStudentBy("contact")}
                />

                <RadioOption
                  label="By Computer ID"
                  name="studentSearch"
                  value="computerId"
                  onChange={() => setStudentBy("computerId")}
                />
{/* 
                <RadioOption
                  label="By Form No"
                  name="studentSearch"
                  value="admissionFormNo"
                  onChange={() => setStudentBy("admissionFormNo")}
                /> */}

                <RadioOption
                  label="By Registration No"
                  name="studentSearch"
                  value="registrationNo"
                  onChange={() => setStudentBy("registrationNo")}
                />
              </div>

              <div className="relative mt-1.5">
                <Search
                  size={12}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  name="studentSearchValue"
                  type="text"
                  value={studentValue}
                  onChange={(e) => setStudentValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  placeholder="Search enquiry / registration / student..."
                  className={`${inputClass} pl-7`}
                />
              </div>

              <div className="mt-1.5 h-[105px] overflow-y-auto rounded-md border border-[#a2b9c8] bg-[#edf4f8] p-1">
                <SearchList search={studentSearch} onPick={pickSuggestion} />
              </div>
            </section>

            {/* STUDENT PHOTO */}
            <section className="rounded-lg border border-[#547c98] bg-[#d3e2ed] p-1.5">
              <SectionTitle title="Student Photo" />

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />

              <div className="flex h-[145px] items-center justify-center overflow-hidden rounded-md border border-[#567b94] bg-[#e3edf5]">
                {photo ? (
                  <img
                    src={photo}
                    alt="Student"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#7ca7c2] bg-[#d8a928]/25">
                      <Camera size={24} className="text-[#173b5c]/70" />
                    </div>

                    <p className="mt-1 text-[10px] font-black text-[#173b5c]">
                      STUDENT PHOTO
                    </p>

                    <p className="text-[9px] font-semibold text-[#173b5c]/60">
                      No photo selected
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={openPhotoPicker}
                className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[#5d91b2] bg-gradient-to-r from-[#174f7b] via-[#216994] to-[#174f7b] text-[10px] font-black text-white hover:shadow-md"
              >
                <Camera size={12} />
                Take / Select Photo
              </button>

              <button
                type="button"
                onClick={openPhotoPicker}
                className="mt-1.5 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-[#5685a6] bg-[#e4eef6] text-[10px] font-bold text-[#153b5a] hover:bg-[#d3e6f3]"
              >
                <Upload size={11} />
                Browse
              </button>

              <button
                type="button"
                onClick={clearPhotoSelection}
                className="mt-1.5 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-[#5685a6] bg-[#e4eef6] text-[10px] font-bold text-[#153b5a] hover:bg-[#d3e6f3]"
              >
                <RefreshCw size={11} />
                Clear Photo
              </button>
            </section>

            {/* UPLOAD STATUS */}
            <section className="rounded-lg border border-[#547c98] bg-[#d3e2ed] p-1.5">
              <SectionTitle title="Upload Status" />

              <p className="text-[10px] font-semibold text-[#173b5c]">
                {uploadStatus
                  ? "Photo uploaded successfully."
                  : photo
                  ? "Photo selected. Save the form to upload."
                  : "No photo selected."}
              </p>
            </section>
          </div>
        </div>
      </div>

      {/* ACTION BAR */}
      <div className="mt-1.5 shrink-0 rounded-lg border border-[#5d8ba7] bg-[#c7dce9] p-2.5">
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
          <ActionButton
            type="submit"
            icon={<Save size={14} strokeWidth={2.5} />}
            label={saving ? "Saving..." : "Save"}
            disabled={saving}
            green
          />

          <ActionButton
            type="button"
            icon={<Printer size={14} strokeWidth={2.5} />}
            label="Print Slip"
            onClick={printSlip}
          />

          <ActionButton
            type="button"
            icon={<RefreshCw size={14} />}
            label="New / Clear"
            onClick={clearAdmissionForm}
          />

          <ActionButton
            type="button"
            icon={<X size={14} strokeWidth={2.5} />}
            label="Exit"
            red
            onClick={onClose}
          />
        </div>
      </div>
    </form>

    {/* CENTRE MESSAGE BOX - stays open until the user closes it */}
    {popup && (
      <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/45 p-3">
        <div
          role="dialog"
          aria-modal="true"
          className="relative w-full max-w-[420px] rounded-2xl border-2 border-[#0b2a52] bg-white p-5 shadow-[0_0_30px_rgba(11,42,82,0.45)]"
        >
          <button
            type="button"
            onClick={() => setPopup(null)}
            title="Close"
            className="absolute right-2.5 top-2.5 flex h-7 w-8 items-center justify-center rounded-md border border-red-300 bg-red-600 text-white hover:bg-red-700"
          >
            <X size={16} strokeWidth={3} />
          </button>

          {popup.type === "done" ? (
            <>
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-3xl font-black text-emerald-600">
                ✓
              </div>
              <h3 className="mb-3 text-center text-base font-black text-[#0b2a52]">
                {popup.updated ? "Admission Updated Successfully" : "Admission Done Successfully"}
              </h3>
              <div className="space-y-1.5 rounded-lg border border-[#79a9c9] bg-[#e6f0f7] p-3 text-[12px] text-[#173b5c]">
                <p><span className="inline-block w-36 font-bold">Admission Number</span>: <b>{popup.admissionNo}</b></p>
                <p><span className="inline-block w-36 font-bold">Computer Number</span>: <b>{popup.computerId}</b></p>
                <p><span className="inline-block w-36 font-bold">Student Name</span>: <b>{popup.name}</b></p>
              </div>
            </>
          ) : (
            <>
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-3xl font-black text-red-600">
                !
              </div>
              <h3 className="mb-2 text-center text-base font-black text-[#0b2a52]">Admission Already Done</h3>
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-center text-[12px] font-bold text-red-700">
                {popup.message}
              </p>
            </>
          )}
        </div>
      </div>
    )}
    </>
  );
}

/* =========================================================
   SHARED FIELD STYLES
========================================================= */

const inputClass = `
  h-7
  w-full
  rounded-md
  border
  border-[#0b2a52]
  bg-white
  px-2
  text-[11px]
  font-semibold
  text-slate-800
  outline-none
  transition
  focus:border-[#061a3a]
  focus:ring-1
  focus:ring-[#0b2a52]/30
`;

const labelClass = `
  mb-0.5
  block
  whitespace-nowrap
  text-[10px]
  font-semibold
  text-[#173b5c]
`;

/* =========================================================
   FIELD
========================================================= */

function Field({
  label,
  name,
  placeholder = "",
  type = "text",
  full = false,
  className = "",
  readOnly = false,
}) {
  return (
    <div className={`${full ? "w-full" : "min-w-0"} ${className}`}>
      <label className={labelClass}>
        {label}
      </label>

      <input
        name={name}
        type={type}
        placeholder={placeholder}
        readOnly={readOnly}
        className={`${inputClass} ${readOnly ? "cursor-not-allowed bg-slate-100 font-bold text-[#0b2a52]" : ""}`}
      />
    </div>
  );
}

/* =========================================================
   SELECT
========================================================= */

function SelectField({ label, name, options = [] }) {
  return (
    <div className="min-w-0">
      <label className={labelClass}>
        {label}
      </label>

      <select name={name} className={inputClass}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

/* =========================================================
   SECTION TITLE
========================================================= */

function SectionTitle({ title }) {
  return (
    <div className="mb-1.5 flex h-7 items-center rounded-md border border-[#7ca7c2] bg-[#c8dce9] px-2 text-[10px] font-black uppercase tracking-wide text-[#163d5c]">
      {title}
    </div>
  );
}

/* =========================================================
   ADDRESS
========================================================= */

function AddressSection({ title, prefix = "present" }) {
  return (
    <section className="rounded-lg border border-[#547c98] bg-[#d9e7f2] p-1.5">
      <SectionTitle title={title} />

      <div className="space-y-1.5">
        <Field
          label="Address"
          name={`${prefix}Address`}
          placeholder="Enter address"
          full
        />

        <div className="grid grid-cols-3 gap-1.5">
          <Field label="City" name={`${prefix}City`} placeholder="City" />
          <Field label="District" name={`${prefix}District`} placeholder="District" />
          <Field label="State" name={`${prefix}State`} placeholder="State" />
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <Field
            label="Contact No"
            name={`${prefix}ContactNo`}
            placeholder="Contact"
          />

          <Field
            label="PIN CODE"
            name={`${prefix}PinCode`}
            placeholder="PIN"
          />

          <SelectField
            label="Zone"
            name={`${prefix}Zone`}
            options={["Zone", "North", "South", "East", "West"]}
          />
        </div>
      </div>
    </section>
  );
}

/* =========================================================
   RADIO
========================================================= */

function RadioOption({
  label,
  name,
  value,
  defaultChecked = false,
  onChange,
}) {
  return (
    <label className="flex items-center gap-1.5">
      <input
        type="radio"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        onChange={onChange}
        className="h-3.5 w-3.5 accent-[#174f7b]"
      />

      <span className="text-[10px] font-semibold text-[#173b5c]">
        {label}
      </span>
    </label>
  );
}

/* =========================================================
   TAB
========================================================= */

function SmallTab({ children, active = false }) {
  return (
    <button
      type="button"
      className={`
        rounded-md border px-2 py-1 text-[9px] font-bold transition-all
        ${
          active
            ? "border-[#f5d76e] bg-gradient-to-r from-[#f8e8a8] to-[#f3d978] text-[#061a3a]"
            : "border-[#79a9c9] bg-white text-[#173b5c] hover:border-[#0b5fa5]"
        }
      `}
    >
      {children}
    </button>
  );
}

/* =========================================================
   SIDE PANEL SEARCH (enquiry + registration + admission)
========================================================= */

function useAllStudentSearch(by, value, status) {
  const [results, setResults] = useState([]);
  const [state, setState] = useState("idle");

  useEffect(() => {
    const term = value.trim();

    if (!term) {
      setResults([]);
      setState("idle");
      return undefined;
    }

    let cancelled = false;
    setState("loading");

    const timer = setTimeout(async () => {
      try {
        const found = await searchAllStudents(term, by, status);
        if (cancelled) return;
        setResults(found);
        setState(found.length ? "done" : "empty");
      } catch (error) {
        console.error("Student search error:", error);
        if (!cancelled) {
          setResults([]);
          setState("error");
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [by, value, status]);

  return { results, state };
}

function SearchList({ search, onPick }) {
  if (search.state !== "done") {
    const message =
      search.state === "loading"
        ? "Searching..."
        : search.state === "empty"
        ? "No student found."
        : search.state === "error"
        ? "Unable to search."
        : "Type a name or contact no. to search";

    return (
      <p className="px-1 py-1 text-[9px] font-semibold text-[#173b5c]/70">
        {message}
      </p>
    );
  }

  return (
    <div className="space-y-1">
      {search.results.map((item) => {
        const { src, row } = item;
        const d = row.form_data || {};
        const meta = SOURCE_META[src];

        return (
          <button
            type="button"
            key={`${src}-${row.id}`}
            onClick={() => onPick(item)}
            className="w-full rounded-md border border-[#79a9c9] bg-white px-2 py-1 text-left transition-all hover:border-[#0b5fa5] hover:bg-[#eef6fb]"
          >
            <div className="flex items-center gap-1.5">
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[8px] font-bold ${meta.tone}`}>
                {meta.label}
              </span>

              <span className="truncate text-[10px] font-bold text-[#173b5c]">
                {rowName(row) || "-"}
              </span>

              <span className="ml-auto shrink-0 rounded-md bg-[#174f7b] px-1.5 py-0.5 text-[8px] font-bold text-[#ffd75a]">
                {src === "admission"
                  ? d.computerId || rowNumber(src, row) || "-"
                  : rowNumber(src, row) || "-"}
              </span>
            </div>

            <div className="mt-0.5 truncate text-[9px] text-[#173b5c]/70">
              {`Class: ${row.class_name || d.className || "-"} | Contact: ${
                row.phone ||
                d.presentContactNo ||
                d.permanentContactNo ||
                d.contactNo ||
                d.mobile ||
                "-"
              }`}
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* =========================================================
   FORM NO. / NAME SUGGESTION BOX
   Type a form no. or a name -> matching enquiries, registrations
   and admissions drop down -> pick one and the form fills itself.
========================================================= */

const SOURCES = ["admission", "registration", "enquiry"];

const SOURCE_META = {
  admission: { label: "Admission", tone: "bg-emerald-100 text-emerald-700" },
  registration: { label: "Registration", tone: "bg-sky-100 text-sky-700" },
  enquiry: { label: "Enquiry", tone: "bg-amber-100 text-amber-700" },
};

const lc = (v) => String(v ?? "").trim().toLowerCase();
const rowsOf = (res) => (Array.isArray(res) ? res : res?.data || []);
const rowName = (r) => r.name || r.form_data?.name || r.form_data?.studentName || "";

function rowNumber(src, r) {
  const d = r.form_data || {};
  if (src === "admission") return d.admissionFormNo || r.record_no || "";
  if (src === "registration") return r.record_no || d.formNo || "";
  return r.record_no || "";
}

async function searchAllStudents(term, by = "", status) {
  const settled = await Promise.allSettled(
    SOURCES.map((src) =>
      searchRecords(
        src,
        by,
        term,
        // registrations and enquiries have no Active/Inactive status
        src === "admission" ? status : undefined,
        { limit: 8 }
      )
    )
  );

  // only fail when every source failed
  if (settled.every((s) => s.status === "rejected")) throw settled[0].reason;

  const lists = {};
  SOURCES.forEach((src, i) => {
    lists[src] = settled[i].status === "fulfilled" ? rowsOf(settled[i].value) : [];
  });

  // a registration that already became an admission is listed once, as the admission
  const admitted = new Set(
    lists.admission.map((r) => lc(r.form_data?.registrationNo)).filter(Boolean)
  );
  lists.registration = lists.registration.filter(
    (r) => !admitted.has(lc(r.record_no)) && !admitted.has(lc(r.form_data?.formNo))
  );

  // enquiries that are not about an admission have no student in them
  lists.enquiry = lists.enquiry.filter((r) => {
    const purpose = r.form_data?.purposeType;
    return !purpose || purpose === "For Admission";
  });

  const t = lc(term);
  const rank = (src, r) => {
    const num = lc(rowNumber(src, r));
    const nm = lc(rowName(r));
    if (num === t || nm === t) return 0;
    if (num.startsWith(t) || nm.startsWith(t)) return 1;
    return 2;
  };

  return SOURCES.flatMap((src) =>
    lists[src].map((row) => ({ src, row, score: rank(src, row) }))
  )
    .sort((a, b) => a.score - b.score) // stable: ties keep admission > registration > enquiry
    .slice(0, 12);
}

function StudentSuggestBox({ onPick }) {
  const [text, setText] = useState("");
  const [items, setItems] = useState([]);
  const [state, setState] = useState("idle"); // idle | loading | done | empty | error
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const timerRef = useRef(null);
  const requestRef = useRef(0);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const change = (value) => {
    setText(value);
    setOpen(true);
    setActive(0);
    clearTimeout(timerRef.current);

    const term = value.trim();
    const id = ++requestRef.current; // ignore answers of older keystrokes

    if (!term) {
      setItems([]);
      setState("idle");
      return;
    }

    setState("loading");

    timerRef.current = setTimeout(async () => {
      try {
        const found = await searchAllStudents(term);
        if (id !== requestRef.current) return;
        setItems(found);
        setState(found.length ? "done" : "empty");
      } catch (error) {
        console.error("Student search error:", error);
        if (id !== requestRef.current) return;
        setItems([]);
        setState("error");
      }
    }, 300);
  };

  const choose = (item) => {
    requestRef.current++;
    clearTimeout(timerRef.current);
    setText("");
    setItems([]);
    setState("idle");
    setOpen(false);
    onPick(item);
  };

  const message =
    state === "loading"
      ? "Searching..."
      : state === "empty"
      ? "No enquiry, registration or admission found."
      : state === "error"
      ? "Unable to search."
      : "";

  return (
    <div className="relative min-w-0">
      <Search
        size={12}
        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"
      />

      <input
        type="text"
        value={text}
        autoComplete="off"
        placeholder="Type form no. or student name..."
        className={`${inputClass} pl-7`}
        onChange={(e) => change(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          // Enter must never submit the admission form from this box
          if (e.key === "Enter") {
            e.preventDefault();
            if (open && items[active]) choose(items[active]);
          } else if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();
            setOpen(true);
            setActive((i) => (i + 1) % items.length);
          } else if (e.key === "ArrowUp" && items.length) {
            e.preventDefault();
            setActive((i) => (i - 1 + items.length) % items.length);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />

      {open && (items.length > 0 || message) && (
        <div className="absolute left-0 right-0 top-full z-30 mt-0.5 max-h-64 overflow-auto rounded-md border border-[#0b2a52] bg-white shadow-lg">
          {items.length === 0 ? (
            <p className="px-2 py-1.5 text-[10px] font-semibold text-[#173b5c]/70">
              {message}
            </p>
          ) : (
            items.map((item, index) => {
              const { src, row } = item;
              const d = row.form_data || {};
              const meta = SOURCE_META[src];

              return (
                <button
                  type="button"
                  key={`${src}-${row.id}`}
                  // mouse down (not click) so the input does not lose focus first
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(item);
                  }}
                  onMouseEnter={() => setActive(index)}
                  className={`block w-full border-b border-[#e0ebf2] px-2 py-1.5 text-left ${
                    index === active ? "bg-[#e6f0f7]" : "bg-white"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${meta.tone}`}
                    >
                      {meta.label}
                    </span>

                    <span className="truncate text-[11px] font-bold text-slate-800">
                      {rowName(row) || "-"}
                    </span>

                    <span className="ml-auto shrink-0 rounded bg-[#174f7b] px-1.5 py-0.5 text-[9px] font-bold text-[#ffd75a]">
                      {rowNumber(src, row) || "-"}
                    </span>
                  </div>

                  <div className="mt-0.5 truncate text-[9px] text-[#173b5c]/70">
                    {`Class: ${row.class_name || d.className || "-"} | Father: ${
                      d.fatherName || "-"
                    } | Contact: ${
                      row.phone ||
                      d.presentContactNo ||
                      d.permanentContactNo ||
                      d.contactNo ||
                      d.mobile ||
                      "-"
                    }`}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

/* =========================================================
   ACTION BUTTON
========================================================= */
function ActionButton({
  type = "button", icon, label, green = false, red = false,
  disabled = false, onClick,
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`
        flex h-9 min-w-[90px] items-center justify-center gap-1.5
        rounded-md border px-4 text-[11px] font-extrabold
        transition-all active:scale-[0.97] disabled:cursor-wait disabled:opacity-60
        ${
          red
            ? "border-red-500 bg-red-600 text-white hover:bg-red-700"
            : green
            ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
            : "border-[#5685a6] bg-[#e4eef6] text-[#153b5a] hover:border-[#0b5fa5] hover:bg-[#d3e6f3]"
        }
      `}
    >
      {icon}
      {label}
    </button>
  );
}
