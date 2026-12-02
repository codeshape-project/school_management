// School details printed at the top of every Store / Account / Excel report.
// These values now come from  Settings -> School Profile  (see settings/schoolSettings.js).
// "export let" is a live binding: every file that imports SCHOOL_NAME sees the new value
// as soon as the school profile is saved - no restart needed.
export let SCHOOL_NAME = 'CodeShape Academy';
export let SCHOOL_ADDRESS = 'BHU, Lanka Varanasi, 221005';

export function setSchoolIdentity(name, address) {
  if (name) SCHOOL_NAME = name;
  if (address) SCHOOL_ADDRESS = address;
}
