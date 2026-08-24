"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { Input, Button } from "@/components/ui";
import {
  UNIVERSITY_OPTIONS,
  UNIVERSITY_OTHER,
  resolveUniversityValue,
  toUniversityFormState,
} from "@/constants/universities";

type ProfileRow = {
  id: string;
  email: string | null;
  display_name?: string | null;
  full_name?: string | null;
  university: string | null;
  faculty: string | null;
  enrollment_year?: string | null;
  admission_year?: string | null;
  graduation_year?: string | null;
  contact_email?: string | null;
};

const ADMISSION_YEAR_OPTIONS = [
  { value: "", label: "選択してください" },
  { value: "2026", label: "2026年度" },
  { value: "2025", label: "2025年度" },
  { value: "2024", label: "2024年度" },
  { value: "2023", label: "2023年度" },
  { value: "2022", label: "2022年度" },
];

const GRADUATION_YEAR_OPTIONS = [
  { value: "", label: "選択してください" },
  { value: "2030", label: "2030年度" },
  { value: "2029", label: "2029年度" },
  { value: "2028", label: "2028年度" },
  { value: "2027", label: "2027年度" },
  { value: "2026", label: "2026年度" },
];

export default function MypageProfilePage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [userEmail, setUserEmail] = useState<string>("");
  const [fullName, setFullName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [university, setUniversity] = useState("");
  const [universityOther, setUniversityOther] = useState("");
  const [faculty, setFaculty] = useState("");
  const [admissionYear, setAdmissionYear] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [isProfileSaving, setIsProfileSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (authError || !authUser) {
        setAuthChecked(true);
        setIsLoading(false);
        return;
      }
      setUserId(authUser.id);
      setAuthChecked(true);

      const authEmail =
        authUser.email?.trim() ||
        (typeof authUser.new_email === "string" ? authUser.new_email.trim() : "") ||
        "";
      setUserEmail(authEmail);

      const metaName =
        (authUser.user_metadata?.full_name as string | undefined)?.trim() ||
        (authUser.user_metadata?.name as string | undefined)?.trim() ||
        "";

      // 019 追加列を優先取得し、未適用環境では 006 基本列へフォールバック
      let profileRow: unknown = null;
      let profileError: { message?: string; code?: string } | null = null;
      {
        const fullSelect = await supabase
          .from("profiles")
          .select(
            "id, email, display_name, full_name, university, faculty, enrollment_year, admission_year, graduation_year, contact_email"
          )
          .eq("id", authUser.id)
          .maybeSingle();
        profileRow = fullSelect.data;
        profileError = fullSelect.error;

        if (fullSelect.error) {
          const msg = (fullSelect.error.message || "").toLowerCase();
          const likelyMissingColumn =
            msg.includes("column") ||
            msg.includes("does not exist") ||
            msg.includes("schema cache") ||
            fullSelect.error.code === "PGRST204";
          if (likelyMissingColumn) {
            const baseSelect = await supabase
              .from("profiles")
              .select("id, email, display_name, university, faculty, enrollment_year")
              .eq("id", authUser.id)
              .maybeSingle();
            profileRow = baseSelect.data;
            profileError = baseSelect.error;
          }
        }
      }

      if (cancelled) return;

      if (profileRow) {
        const p = profileRow as ProfileRow;
        setFullName(
          String(p.display_name ?? metaName ?? "").trim() || metaName
        );
        const uniState = toUniversityFormState(p.university);
        setUniversity(uniState.selected);
        setUniversityOther(uniState.other);
        setFaculty(p.faculty ?? "");
        setAdmissionYear(p.enrollment_year ?? p.admission_year ?? "");
        setGraduationYear(p.graduation_year ?? "");
        setContactEmail((p.contact_email ?? "").trim() || authEmail);
        if (authEmail && !(p.email ?? "").trim()) {
          setUserEmail(authEmail);
        }
      } else {
        setFullName(metaName);
        setUniversity("");
        setUniversityOther("");
        setFaculty("");
        setAdmissionYear("");
        setGraduationYear("");
        setContactEmail(authEmail);
        const msg =
          profileError &&
          typeof profileError === "object" &&
          ("message" in profileError || "code" in profileError)
            ? String(
                (profileError as { message?: string; code?: string }).message ||
                  (profileError as { code?: string }).code ||
                  ""
              ).trim()
            : "";
        if (msg) {
          console.warn("mypage/profile profiles fetch:", msg);
        }
      }

      setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsProfileSaving(true);
    try {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr) {
        console.error("Profile save error (auth):", authErr);
        toast.error(authErr.message || "ログイン情報を取得できませんでした");
        return;
      }
      const authUser = authData.user;
      if (!authUser?.id) {
        console.error("Profile save error: no user id on session");
        toast.error("ログイン情報を取得できませんでした");
        return;
      }

      const profileId = authUser.id;
      const sessionEmail = authUser.email?.trim() || "";
      const emailForProfile = sessionEmail || userEmail.trim() || null;
      const contact = contactEmail.trim() || emailForProfile || null;
      const nameTrim = fullName.trim() || null;

      const resolvedUniversity = resolveUniversityValue(university, universityOther);
      const basePayload: Record<string, unknown> = {
        id: profileId,
        email: emailForProfile,
        display_name: nameTrim,
        university: resolvedUniversity || null,
        faculty: faculty.trim() || null,
        enrollment_year: admissionYear.trim() || null,
      };

      const fullPayload: Record<string, unknown> = {
        ...basePayload,
        full_name: nameTrim,
        contact_email: contact,
        admission_year: admissionYear.trim() || null,
        graduation_year: graduationYear.trim() || null,
        updated_at: new Date().toISOString(),
      };

      let upsertError = (await supabase.from("profiles").upsert(fullPayload, { onConflict: "id" }))
        .error;

      if (upsertError) {
        const msg = (upsertError.message || "").toLowerCase();
        const likelyMissingColumn =
          msg.includes("column") ||
          msg.includes("does not exist") ||
          msg.includes("schema cache") ||
          upsertError.code === "PGRST204";

        if (likelyMissingColumn) {
          upsertError = (await supabase.from("profiles").upsert(basePayload, { onConflict: "id" }))
            .error;
        }
      }

      if (upsertError) {
        console.error("Profile save error:", JSON.stringify(upsertError), upsertError);
        toast.error(
          typeof upsertError.message === "string" && upsertError.message
            ? upsertError.message
            : "保存に失敗しました"
        );
        return;
      }

      if (profileId !== userId) {
        setUserId(profileId);
      }
      if (emailForProfile && userEmail !== emailForProfile) {
        setUserEmail(emailForProfile);
      }
      toast.success("プロフィールを保存しました");
    } catch (err) {
      console.error("Profile save error:", err);
      toast.error(err instanceof Error ? err.message : "保存に失敗しました");
    } finally {
      setIsProfileSaving(false);
    }
  };

  if (isLoading) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite/70 text-sm">読み込み中...</p>
      </main>
    );
  }

  if (authChecked && !userId) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-8 md:py-12">
        <p className="text-graphite text-sm">ログインが必要です。</p>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 py-8 md:py-12">
      <h1 className="text-ink text-2xl font-bold font-mincho mb-8">プロフィール編集</h1>
      <form onSubmit={handleProfileSave} className="bg-paper border border-rule rounded-lg p-6 shadow-sm">
        <div className="space-y-5">
          <div>
            <label htmlFor="profile-email" className="block text-graphite font-bold text-sm mb-2">
              メールアドレス
            </label>
            <Input
              id="profile-email"
              type="email"
              value={userEmail}
              readOnly
              disabled
              className="w-full bg-mist text-graphite cursor-not-allowed"
            />
            <p className="text-graphite/70 text-xs mt-1">Supabase Authで登録したメールアドレスです</p>
          </div>
          <div>
            <label htmlFor="profile-full-name" className="block text-graphite font-bold text-sm mb-2">
              氏名
            </label>
            <Input
              id="profile-full-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="例: 山田 太郎"
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="profile-contact-email" className="block text-graphite font-bold text-sm mb-2">
              連絡用メールアドレス
            </label>
            <Input
              id="profile-contact-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="Gmail等"
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="profile-university" className="block text-graphite font-bold text-sm mb-2">
              大学名
            </label>
            <select
              id="profile-university"
              value={university}
              onChange={(e) => {
                const v = e.target.value;
                setUniversity(v);
                if (v !== UNIVERSITY_OTHER) setUniversityOther("");
              }}
              className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
            >
              <option value="">選択してください</option>
              {UNIVERSITY_OPTIONS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            {university === UNIVERSITY_OTHER && (
              <Input
                id="profile-university-other"
                type="text"
                value={universityOther}
                onChange={(e) => setUniversityOther(e.target.value)}
                placeholder="大学名を入力"
                className="w-full mt-2"
              />
            )}
          </div>
          <div>
            <label htmlFor="profile-faculty" className="block text-graphite font-bold text-sm mb-2">
              学部・学科
            </label>
            <Input
              id="profile-faculty"
              type="text"
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
              placeholder="例: 文学部 心理学科"
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="profile-enrollment-year" className="block text-graphite font-bold text-sm mb-2">
              入学年度
            </label>
            <select
              id="profile-enrollment-year"
              value={admissionYear}
              onChange={(e) => setAdmissionYear(e.target.value)}
              className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
            >
              {ADMISSION_YEAR_OPTIONS.map((opt) => (
                <option key={opt.value || "blank"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="profile-graduation-year" className="block text-graphite font-bold text-sm mb-2">
              卒業予定年度
            </label>
            <select
              id="profile-graduation-year"
              value={graduationYear}
              onChange={(e) => setGraduationYear(e.target.value)}
              className="w-full border border-rule rounded px-3 py-2 text-graphite focus:ring-1 focus:ring-ink focus:border-ink"
            >
              {GRADUATION_YEAR_OPTIONS.map((opt) => (
                <option key={opt.value || "blank"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Button type="submit" variant="primary" className="mt-6 w-full" disabled={isProfileSaving}>
          {isProfileSaving ? "保存中..." : "保存する"}
        </Button>
      </form>
    </main>
  );
}
