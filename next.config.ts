import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // 型エラーはビルドを止める。以前は ignoreBuildErrors: true にしていたため、
  // 型が壊れたコードでもデプロイされてしまう状態だった（2026-07-24 に解消）。
  // ここを再び true にすると、本番に壊れたコードが出る経路が復活する。
  eslint: { ignoreDuringBuilds: true },
  outputFileTracingRoot: path.resolve(__dirname),

  async redirects() {
    return [
      {
        // 旧ルートのスペルミス（dashborad → dashboard）を修正した際の後方互換。
        // 企業側のログイン後ページなのでブックマークされている可能性があり、
        // 恒久リダイレクト(308)で新URLへ寄せる。
        source: "/companydashborad",
        destination: "/companydashboard",
        permanent: true,
      },
      {
        // /guide構造統一（2026-08-23）：/gpaを/guide/gpa配下へ移動。
        // 「主要SEO施策」ページのため、旧URLへのインデックス・被リンクを
        // 恒久リダイレクト(308)で新URLへ引き継ぐ。
        source: "/gpa",
        destination: "/guide/gpa",
        permanent: true,
      },
      {
        // /guide構造統一（2026-08-23）：/baito・/baito/simulatorを
        // /guide/baito配下へ移動。恒久リダイレクト(308)で新URLへ引き継ぐ。
        source: "/baito",
        destination: "/guide/baito",
        permanent: true,
      },
      {
        source: "/baito/simulator",
        destination: "/guide/baito/simulator",
        permanent: true,
      },
      {
        // /club構造統一（2026-08-24）：clubXXXの13区分・16ページを/club/xxx配下へ移動。
        // 恒久リダイレクト(308)で旧URL（ブックマーク・メール内リンク等）を新URLへ引き継ぐ。
        source: "/clubdashboard",
        destination: "/club/dashboard",
        permanent: true,
      },
      {
        source: "/clubdashboard/reviews",
        destination: "/club/dashboard/reviews",
        permanent: true,
      },
      {
        source: "/clubats",
        destination: "/club/ats",
        permanent: true,
      },
      {
        source: "/clubevents",
        destination: "/club/events",
        permanent: true,
      },
      {
        source: "/clubfinance",
        destination: "/club/finance",
        permanent: true,
      },
      {
        source: "/clubfinance/budget",
        destination: "/club/finance/budget",
        permanent: true,
      },
      {
        source: "/clubfinance/report",
        destination: "/club/finance/report",
        permanent: true,
      },
      {
        source: "/clubfinance/settings",
        destination: "/club/finance/settings",
        permanent: true,
      },
      {
        source: "/clubmessages",
        destination: "/club/messages",
        permanent: true,
      },
      {
        source: "/clubphotos",
        destination: "/club/photos",
        permanent: true,
      },
      {
        source: "/clubposts",
        destination: "/club/posts",
        permanent: true,
      },
      {
        source: "/clubprofile",
        destination: "/club/profile",
        permanent: true,
      },
      {
        source: "/clubschedule",
        destination: "/club/schedule",
        permanent: true,
      },
      {
        source: "/clubschedule/:id",
        destination: "/club/schedule/:id",
        permanent: true,
      },
      {
        source: "/clubsettings/members",
        destination: "/club/settings/members",
        permanent: true,
      },
      {
        source: "/clubtasks",
        destination: "/club/tasks",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
