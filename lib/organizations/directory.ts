import { CATEGORIES } from "./classifyCategory";

// 運営窓口のアカウントは残し、学生団体の一覧・検索・件数には含めない。
export const OPERATIONS_ORGANIZATION_ID = "4003e084-8da8-4315-b0dc-3dcce3da42d0";

// 表示名と完全一致検索の値を共通化する。0件の分野はトップの集計時に除く。
export const DIRECTORY_CATEGORIES = [
  { category: CATEGORIES.sports, label: "運動系" },
  { category: CATEGORIES.culture, label: "文化系" },
  { category: CATEGORIES.academic, label: "学術・研究" },
  { category: "ビジネス・キャリア（起業・就活）", label: "ビジネス・キャリア" },
  { category: CATEGORIES.international, label: "国際交流・語学" },
  { category: CATEGORIES.volunteer, label: "ボランティア・NPO" },
  { category: CATEGORIES.event, label: "イベント・企画" },
  { category: CATEGORIES.media, label: "メディア・出版" },
  { category: CATEGORIES.hobby, label: "趣味・その他" },
] as const;
