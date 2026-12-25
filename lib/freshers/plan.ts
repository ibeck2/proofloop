export const schools = { waseda: "早稲田大学", keio: "慶應義塾大学", other: "その他の大学" };
export const housingNames = { home: "実家から通う", solo: "一人暮らし", undecided: "まだ未定" };
export type School = keyof typeof schools;
export type Housing = keyof typeof housingNames;
export const isSchool = (s: unknown): s is School => typeof s === "string" && Object.hasOwn(schools, s);
export const isHousing = (s: unknown): s is Housing =>
  typeof s === "string" && Object.hasOwn(housingNames, s);
export const closing = Date.parse("2027-06-01T00:00:00+09:00");
export function verifyKey(hash: string) {
  const parts = /^#(confirm|remove)=([0-9a-f]{64})$/.exec(hash);
  return parts ? { action: parts[1] as "confirm" | "remove", token: parts[2] } : null;
}
export interface Entry {
  id: string;
  title: string;
  note: string;
  link?: string;
  source?: string;
}
const wGuide = encodeURI(
  "https://admission.waseda.jp/documents/2027年4月入学　早稲田大学入学手続の手引き.pdf",
);
const kGuide = "https://www.keio.ac.jp/ja/admissions/faculty/for-new-students/hiyoshi-april/";
export const kPC = "https://text.univ.coop/puk/START/keio/hiyoshi/hiyoshi_602.html";
export const wPC =
  "https://www.waseda.jp/fsci/assets/uploads/2026/12/e9596a4d632a78fc1a0b47943e6c5be5.pdf";
export const kNurse =
  "https://www.keio.ac.jp/files/2bd17a6b4e9ae87fcd33720349c401ef0f2c4bc9133f89a74d69c62a71e7514c";
export const kPauseEnd = Date.parse("2027-01-04T09:00:00+09:00");
export function listFor(s: School, h: Housing, now: number): Entry[] {
  const w = s === "waseda",
    k = s === "keio";
  const steps: Entry[] = [
    {
      id: "entry",
      title: "入学金・書類・オンライン手続きの期限を分けてメモする",
      note: "合格通知の入試方式と学部を確認。振込日、郵送の必着・消印、手続き完了画面の控えを家族とも確認しましょう。",
      ...(w
        ? { source: "早稲田大学｜2027年4月の入学手続", link: wGuide }
        : k
          ? { source: "慶應義塾｜日吉へ通う学部の案内", link: kGuide }
          : {}),
    },
    h === "home"
      ? {
          id: "commute",
          title: "1限に間に合う経路と通学費を調べる",
          note: "学年・曜日で校舎が変わる場合があります。定期券の購入前に、通学証明書の受け取り方と区間を確認しましょう。",
        }
      : h === "solo"
        ? {
            id: "housing",
            title: "キャンパスと入居可能日を先に確かめる",
            note: w
              ? "早大生協は11月14日に2027年春の合格前予約分の受付終了を発表。対象物件限定です。大学寮と一般募集も並行して確認しましょう。"
              : "寮・学生会館・一般賃貸を、家賃と初期費用、通学時間、入居できる日で比較しましょう。",
            ...(w
              ? {
                  source: "早大生協｜合格前予約の対象物件",
                  link: "https://wcoop-sumai.re-ws.jp/info/11584/",
                }
              : { source: "一人暮らしの初期費用を確認", link: "/guide/living-alone" }),
          }
        : {
            id: "undecided",
            title: "実家通学と一人暮らしの両方を試算する",
            note: "朝の通学時間と定期代、家賃・初期費用を家族で比較。入寮の申込期限だけは先にチェック。",
            source: "生活費を比べる",
            link: "/guide/living-alone",
          },
    {
      id: "pc",
      title: "手持ちのPCが使えるか、学科の条件に照らす",
      note: w
        ? "早稲田理工では条件を満たすPCがあれば新調不要。基幹理工で機械科学・航空宇宙学科への進学を希望する方は、Windowsやグラフィック性能の指定にも注意。他学部は所属先の案内を確認。"
        : k
          ? "看護医療学部では入学前のPC準備を推奨。手持ちの機種がある場合などは、入学後に買い替えを検討できます。他学部は各学部の案内を確認。"
          : "学部指定のOS・メモリ・必須ソフトを確認。大学から利用権が提供されるソフトの重複購入にも注意しましょう。",
      ...(w
        ? { source: "早稲田理工｜学科別の注意事項", link: wPC }
        : k
          ? { source: "慶應看護医療｜PCの準備", link: kNurse }
          : {}),
    },
  ];
  if (w && h !== "home" && now < Date.parse("2027-03-05T10:00:00+09:00")) {
    const second = now < Date.parse("2027-01-29T16:00:00+09:00");
    steps.splice(2, 0, {
      id: second ? "wDorm2" : "wDorm3",
      title: second
        ? "早稲田の学生寮｜第2期は1月12日10時〜29日16時"
        : "早稲田の学生寮｜第3期は2月16日10時〜3月5日10時",
      note: "2027年4月入学者向け。早大生協の物件予約とは別の申請です。直営・提携・専用寮への申請は合格後、1人1回まで。WISHを希望する場合はエッセイの準備も確認しましょう。",
      link: "https://www.waseda.jp/inst/rlc/application/",
      source: "早稲田大学｜入寮の条件と募集日程",
    });
  }
  if (k && h !== "home" && now < Date.parse("2027-03-09T00:00:00+09:00")) {
    steps.splice(2, 0, {
      id: "kDorm",
      title: "慶應の学生寮｜入試方式とキャンパス別に確認する",
      note: "2027年4月入学者向け。総合型・学校推薦型などの第1期は12月16日で受付終了。一般選抜・一貫教育校卒業生などの第2期は2月26日9時〜3月2日15時。医学部は別日程です。申込期間を過ぎた場合は、案内の空室問い合わせ方法を確認しましょう。",
      link: "https://www.keio.ac.jp/files/e7bcdb894986723d4eb01407754f24315c242d2c0a7ba0b519ef5c8a8f37b724#page=26",
      source: "慶應義塾｜学生寮のご案内 2027",
    });
  }
  if (k && now < kPauseEnd)
    steps.push({
      id: "keioPause",
      title: "生協に加入するなら受付休止の時間を確認",
      note: "2026年12月28日17時〜2027年1月4日9時は生協加入のWeb受付が休止予定。大学の入学手続きとは別です。",
      link: "https://text.univ.coop/puk/START/keio/news/news_detail_165.html",
      source: "慶應生協｜年末年始のお知らせ",
    });
  if (h === "solo")
    steps.push({
      id: "measure",
      title: "大きな家電は、設備と置き場所を確認してから",
      note: "冷蔵庫置き場、洗濯機の防水パン、搬入口を採寸。寮の共用設備や備え付け家電、ネット回線を先に確認します。",
      source: "家具・家電の準備リスト",
      link: "/guide/living-alone#checklist",
    });
  steps.push(
    {
      id: "books",
      title: "教科書は授業で指定された版を確認する",
      note: "先に指定された必修教材は期日を優先。選択科目は履修できることを確認し、版・ISBNを照合してから購入しましょう。",
      link: "/guide/credits",
      source: "履修の進め方",
    },
    {
      id: "club",
      title: "気になるサークルを3つ選ぶ",
      note: "活動場所・費用・曜日を見比べ、今年の新歓日程は各団体の公式情報で確かめましょう。",
      source: "サークルを探す",
      link: s === "other" ? "/search" : "/search?university=" + encodeURIComponent(schools[s]),
    },
    {
      id: "student",
      title: "大学メールが使えるようになったら在学生登録へ",
      note: w
        ? "早稲田の手引きではメール取得開始は3月下旬の予定。Waseda ID 利用者控にあるログイン可能日時を確認しましょう。"
        : "大学の案内に沿って初期設定を済ませてから、大学メールでProofLoopの在学生登録に進めます。",
      link: "/signup",
      source: "大学メールで在学生登録",
    },
  );
  return steps;
}
export function total(price: string, support: string) {
  if (![price, support].every((s) => /^\d{1,7}$/.test(s))) return null;
  return Number(price) + Number(support);
}
