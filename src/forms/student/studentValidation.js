
export function validateFullName(value, label = "Name") {
  const name = String(value || "").trim().replace(/\s+/g, " ");

  if (!name) return `${label} is required.`;

  const word = "[\\p{L}\\p{M}]+(?:[.'’\\-][\\p{L}\\p{M}]+)*";
  const pattern = new RegExp(`^${word}(?:\\s+${word})+$`, "u");

  if (!pattern.test(name)) {
    return `${label} must contain at least two words and only letters.`;
  }

  return "";
}

export function validateIndianMobile(value, label = "Phone number") {
  const digits = String(value || "").replace(/\D/g, "");

  if (!digits) return `${label} is required.`;

  if (!/^[6-9][0-9]{9}$/.test(digits)) {
    return `Enter a valid 10-digit ${label.toLowerCase()}.`;
  }

  return "";
}

export function cleanIndianMobile(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 10);
}
