import type { Metadata } from "next";
import StudentMail from "../StudentMail";

export const metadata: Metadata = {
  title: "大学メールの認証",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Page() {
  return <StudentMail kind="confirm" />;
}
