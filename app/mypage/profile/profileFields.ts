import { resolveUniversityValue, toUniversityFormState } from "@/constants/universities";

export type Profile = {
  id: string;
  display_name: string | null;
  full_name?: string | null;
  contact_email?: string | null;
  university: string | null;
  faculty: string | null;
  enrollment_year: string | null;
  admission_year?: string | null;
  graduation_year?: string | null;
};

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function initialFields(row: Profile | null, metadata: Record<string, unknown>) {
  const university = toUniversityFormState(row?.university);
  return {
    displayName: text(row?.display_name),
    fullName: row
      ? text(row.full_name)
      : text(metadata.full_name) || text(metadata.name),
    contactEmail: text(row?.contact_email),
    university: university.selected,
    universityOther: university.other,
    faculty: text(row?.faculty),
    admissionYear: text(row?.enrollment_year) || text(row?.admission_year),
    graduationYear: text(row?.graduation_year),
  };
}

export type Fields = ReturnType<typeof initialFields>;

// Never spread the profile or Auth user into a write. Only form fields can be changed.
function editable(values: Fields, extended: boolean): Record<string, string | null> {
  const admission = text(values.admissionYear) || null;
  const base = {
    display_name: text(values.displayName) || null,
    university: resolveUniversityValue(values.university, values.universityOther) || null,
    faculty: text(values.faculty) || null,
    enrollment_year: admission,
  };
  if (!extended) return base;
  return {
    ...base,
    full_name: text(values.fullName) || null,
    contact_email: text(values.contactEmail) || null,
    admission_year: admission,
    graduation_year: text(values.graduationYear) || null,
  };
}

// Patch only changed fields so renaming a profile does not overwrite other details.
export function profileChanges(values: Fields, previous: Fields | null, extended: boolean) {
  const next = editable(values, extended);
  if (previous === null) return next;
  const before = editable(previous, extended);
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => before[key] !== value));
}

export function yearOptions(selected: string, graduation: boolean) {
  const current = new Date().getFullYear();
  const start = Math.min(graduation ? 2026 : 2022, current - 5);
  const end = Math.max(graduation ? 2030 : 2026, current + (graduation ? 8 : 2));
  const options = Array.from({ length: end - start + 1 }, (_, i) => String(end - i));
  if (selected && !options.includes(selected)) options.push(selected);
  return options;
}
