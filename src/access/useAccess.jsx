import { useEffect, useMemo, useState } from "react";
import { Eye, ShieldAlert, X } from "lucide-react";
import {
  LEVEL, canOpenModule, canonicalSection, getStoredUser, isStaffUser, moduleLevel,
  onScopeChange, onUserChange, scopeIsReadOnly, sectionLevel, setScope,
} from "./accessStore";

/* current logged-in user (re-reads when permissions change) */
export function useCurrentUser() {
  const [user, setUser] = useState(getStoredUser);
  useEffect(() => onUserChange(() => setUser(getStoredUser())), []);
  return user;
}

/* =========================================================
   useModuleAccess("Fee")
     access.filterItems(list)  -> only the sections this user may see
     access.canSee(section)    -> true / false
     access.level(section)     -> 0 none, 1 read, 2 edit
   Also remembers which section is open so a read-only user cannot save.
========================================================= */
export function useModuleAccess(moduleName, activeSection = null) {
  const user = useCurrentUser();

  useEffect(() => {
    setScope(activeSection ? { module: moduleName, section: activeSection } : null);
    return () => setScope(null);
  }, [moduleName, activeSection]);

  return useMemo(() => {
    const level = (section) => sectionLevel(user, moduleName, section);
    return {
      user,
      isStaff: isStaffUser(user),
      moduleLevel: moduleLevel(user, moduleName),
      level,
      canSee: (section) => level(section) > LEVEL.none,
      canEdit: (section) => level(section) >= LEVEL.edit,
      filterItems: (items) => items.filter((item) => level(item) > LEVEL.none),
      canonical: (section) => canonicalSection(moduleName, section),
    };
  }, [user, moduleName]);
}

export { canOpenModule };

/* shown instead of a screen the user has no permission for */
export function NoAccessForm({ onClose }) {
  return (
    <div className="mx-auto mt-10 flex w-[420px] max-w-full flex-col items-center gap-3 rounded-[22px] border-2 border-[#0b2a52] bg-[#dbe9f4] p-6 text-center shadow-[0_0_18px_rgba(11,42,82,0.30)]">
      <ShieldAlert size={38} className="text-[#b42323]" />
      <h2 className="text-base font-black text-[#0b2a52]">No permission</h2>
      <p className="text-xs font-semibold text-[#173b5c]">
        You do not have permission to open this section. Please ask the admin to give you access.
      </p>
      <button
        type="button"
        onClick={onClose}
        className="flex h-8 items-center gap-1.5 rounded-md border border-red-500 bg-red-600 px-4 text-[11px] font-extrabold text-white hover:bg-red-700"
      >
        <X size={14} /> Close
      </button>
    </div>
  );
}

/* small badge that tells a staff user the open section is view-only */
export function ReadOnlyBadge() {
  const [readOnly, setReadOnly] = useState(scopeIsReadOnly());

  useEffect(() => {
    const update = () => setReadOnly(scopeIsReadOnly());
    const offScope = onScopeChange(update);
    const offUser = onUserChange(update);
    return () => {
      offScope();
      offUser();
    };
  }, []);

  if (!readOnly) return null;
  return (
    <div className="pointer-events-none fixed right-4 top-[62px] z-[60] flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50/95 px-3 py-1 text-[11px] font-extrabold text-amber-800 shadow-lg">
      <Eye size={13} /> Read-only access - you can view and print, not save
    </div>
  );
}
