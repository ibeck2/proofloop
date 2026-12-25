"use client";
import { useEffect, useRef, useState } from "react";
import Calendar from "../Calendar";
import Link from "next/link";
import { verifyKey, isSchool, isHousing } from "../../../lib/freshers/plan";
import css from "../freshers.module.css";

export default function Verify() {
  const loaded = useRef(false);
  const version = useRef(0);
  const [key, setKey] = useState<ReturnType<typeof verifyKey> | undefined>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  useEffect(() => {
    const readKey = () => {
      const hash = window.location.hash;
      if (!hash && loaded.current) return;
      loaded.current = true;
      version.current++;
      setWorking(false);
      setResult("");
      setError("");
      setKey(verifyKey(hash));
      history.replaceState(history.state, "", window.location.pathname);
    };
    readKey();
    window.addEventListener("hashchange", readKey);
    return () => window.removeEventListener("hashchange", readKey);
  }, []);
  const confirm = key?.action === "confirm";
  async function apply() {
    if (!key || working || result) return;
    const current = version.current;
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/freshers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(key),
      });
      const data = await response.json();
      if (current !== version.current) return;
      if (!response.ok || !data.ok) {
        setError(data.error || "お手続きを完了できませんでした。");
      } else if (confirm && isSchool(data.school) && isHousing(data.housing)) {
        setResult("/freshers?school=" + data.school + "&housing=" + data.housing);
      } else {
        setResult("/freshers");
      }
    } catch {
      if (current !== version.current) return;
      setError("通信が途切れました。もう一度お試しください。");
    }
    setWorking(false);
  }
  return (
    <div className={css.wrap}>
      <section className={css.verify}>
        <div className={css.brand}>
          ProofLoop <span>入学準備</span>
        </div>
        {key === undefined ? (
          <p>リンクを確認しています…</p>
        ) : !key ? (
          <>
            <h2>リンクを確認できません</h2>
            <p>
              確認メールのリンクをもう一度開いてください。期限が過ぎた場合は、リストから再度お申し込みください。
            </p>
          </>
        ) : result ? (
          <div role="status" data-testid="verify-ok">
            <h2>{confirm ? "先行登録が完了しました" : "先行登録を削除しました"}</h2>
            <p>
              {confirm
                ? "入学準備リストと削除リンクがあるメールは保存してください。大学メールが使えるようになったら在学生登録に進めます。"
                : "通常のアカウントや、この端末で付けたチェックはそのままです。"}
            </p>
            {confirm && <Calendar />}
            <Link className={css.cta} href={result}>
              準備リストを開く
            </Link>
          </div>
        ) : (
          <>
            <h2>{confirm ? "入学準備の先行登録" : "先行登録を削除しますか？"}</h2>
            <p>
              {confirm
                ? "お申し込みの内容で登録します。お心当たりがない場合は、そのまま閉じてください。"
                : "このメール宛ての先行登録と、確認待ちの申込をすべて削除します。この操作は取り消せません。"}
            </p>
            {error && <p role="alert">{error}</p>}
            <button
              type="button"
              disabled={working}
              onClick={apply}
              className={css.cta}
              data-testid="verify-submit"
            >
              {working ? "処理中…" : confirm ? "先行登録を確定する" : "先行登録を削除する"}
            </button>
          </>
        )}
        {!result && <Link href="/freshers">手続きせずに準備リストへ</Link>}
      </section>
    </div>
  );
}
