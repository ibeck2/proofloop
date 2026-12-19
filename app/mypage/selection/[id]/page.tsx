import { redirect } from "next/navigation";

// 旧ブックマークも実際に利用できる画面へ案内する。旧URLのパラメータは引き継がない。
export default function Page() {
  redirect("/mypage/applications");
}
