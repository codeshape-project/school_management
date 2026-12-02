import { useEffect, useRef, useState } from "react";
import { Building2, Save, RotateCcw, Upload, ImageOff, MapPin, Phone, ImageIcon } from "lucide-react";
import { settingsApi } from "../../api/settingsApi";
import { SCHOOL_INFO, schoolLogoUrl, setSchoolInfo } from "../../config/schoolInfo";
import { notify } from "../../components/Toast";
import {
  FormShell, Section, Field, TextAreaField, ActionButton, useFlash,
} from "../library/libraryUi";

/* =========================================================
   SCHOOL PROFILE
   School name, address, phone and logo. Saved once, then used on
   every dashboard, fee receipt, slip, report, I-Card, PDF and Excel file.
========================================================= */

const MAX_LOGO_SIDE = 400; // px - keeps the saved logo small and sharp

/* any image (png / jpg / webp ...) -> small PNG data URL */
function imageFileToPng(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("Please choose an image file (PNG or JPG)."));
    if (file.size > 8 * 1024 * 1024) return reject(new Error("Image is too big. Please choose one under 8 MB."));

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("This file is not a valid image."));
      img.onload = () => {
        const scale = Math.min(1, MAX_LOGO_SIDE / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function SchoolProfileForm({ onClose }) {
  const [form, setForm] = useState({
    name: SCHOOL_INFO.name,
    address: SCHOOL_INFO.address,
    phone: SCHOOL_INFO.phone,
  });
  // undefined = logo not touched, "" = back to default logo, "data:..." = new logo
  const [newLogo, setNewLogo] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [flash, showFlash] = useFlash();
  const fileRef = useRef(null);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  /* open with the latest saved values */
  useEffect(() => {
    let alive = true;
    settingsApi
      .getSchool()
      .then((res) => {
        if (alive && res?.data) {
          setForm({ name: res.data.name, address: res.data.address, phone: res.data.phone || "" });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const previewLogo =
    newLogo === undefined ? schoolLogoUrl() : newLogo || `${window.location.origin}/images/logo.png`;

  async function pickLogo(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setNewLogo(await imageFileToPng(file));
    } catch (err) {
      notify.error(err.message);
    }
  }

  async function save(e) {
    e?.preventDefault();
    if (!form.name.trim()) return notify.error("School name is required.");
    if (!form.address.trim()) return notify.error("School address is required.");

    setBusy(true);
    try {
      const payload = { name: form.name, address: form.address, phone: form.phone };
      if (newLogo !== undefined) payload.logo = newLogo;
      const res = await settingsApi.saveSchool(payload);
      setSchoolInfo(res.data);
      setNewLogo(undefined);
      showFlash("Saved Successfully");
      notify.success("School profile saved. It is now used on every slip and report.");
    } catch (err) {
      notify.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setForm({ name: SCHOOL_INFO.name, address: SCHOOL_INFO.address, phone: SCHOOL_INFO.phone });
    setNewLogo(undefined);
  }

  return (
    <FormShell
      icon={<Building2 size={16} />}
      title="School Profile"
      onClose={onClose}
      onSubmit={save}
      flash={flash}
      width="920px"
      footer={
        <>
          <ActionButton submit green icon={<Save size={14} />} text={busy ? "Saving..." : "Save"} disabled={busy} />
          <ActionButton icon={<RotateCcw size={14} />} text="Reset" onClick={reset} />
          <ActionButton danger icon={<ImageOff size={14} />} text="Close" onClick={onClose} />
        </>
      }
    >
      <div className="grid gap-2 lg:grid-cols-[1fr_280px]">
        {/* DETAILS */}
        <Section title="School Details" icon={<Building2 size={12} />}>
          <div className="grid gap-2">
            <Field label="School Name *" value={form.name} onChange={set("name")} maxLength={200} placeholder="Example: CodeShape Academy" />
            <TextAreaField label="School Address *" value={form.address} onChange={set("address")} rows={3} placeholder="Village / Area, City, PIN" />
            <Field label="Phone (optional)" value={form.phone} onChange={set("phone")} maxLength={100} placeholder="Example: Ph: 0542-1234567" />
            <p className="text-[10px] font-semibold text-[#173b5c]/80">
              These details are printed in the header of every fee receipt, slip, report, I-Card, PDF and Excel file,
              and shown in the sidebar of every dashboard.
            </p>
          </div>
        </Section>

        {/* LOGO */}
        <Section title="School Logo" icon={<ImageIcon size={12} />}>
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-2 border-[#0b2a52] bg-white p-1">
              <img src={previewLogo} alt="School logo" className="h-full w-full rounded-full object-contain" />
            </div>

            <input ref={fileRef} type="file" accept="image/*" onChange={pickLogo} className="hidden" />

            <div className="flex flex-wrap justify-center gap-1.5">
              <ActionButton icon={<Upload size={13} />} text="Upload Logo" onClick={() => fileRef.current?.click()} />
              <ActionButton icon={<ImageOff size={13} />} text="Use Default" onClick={() => setNewLogo("")} />
            </div>

            <p className="text-center text-[10px] font-semibold text-[#173b5c]/80">
              PNG or JPG. A square image with a clear background looks best. It is resized automatically.
              {newLogo !== undefined && <b className="block text-amber-700">Not saved yet - press Save.</b>}
            </p>
          </div>
        </Section>
      </div>

      {/* PREVIEW */}
      <Section title="How it looks on a slip" icon={<MapPin size={12} />} className="mt-2" tone="b">
        <div className="flex items-center gap-3 rounded-md border border-dashed border-[#547c98] bg-white px-4 py-3">
          <img src={previewLogo} alt="" className="h-14 w-14 shrink-0 object-contain" />
          <div className="min-w-0 flex-1 text-center">
            <p className="truncate text-lg font-black uppercase tracking-wide text-[#0b2a52]">{form.name || "School Name"}</p>
            <p className="text-[11px] font-semibold text-slate-700">{form.address || "School address"}</p>
            {form.phone && (
              <p className="flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-700">
                <Phone size={11} /> {form.phone}
              </p>
            )}
          </div>
          <span className="h-14 w-14 shrink-0" />
        </div>
      </Section>
    </FormShell>
  );
}
