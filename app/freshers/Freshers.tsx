"use client";
import React, { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  Mail,
  Laptop,
  Printer,
  ListChecks,
  GraduationCap,
  Building2,
  ArrowRight,
} from "lucide-react";
import {
  schools,
  housingNames,
  listFor,
  total,
  closing,
  kNurse,
  wPC,
  type Housing,
  type School,
} from "../../lib/freshers/plan";
import Calendar from "./Calendar";
import css from "./freshers.module.css";

type Options = { school: School; housing: Housing; demo: boolean };
const kCoop = encodeURI(
  "https://text.univ.coop/puk/START/nus_common/webapp/data_file_im/html_file/keio/★慶應義塾生協「学びのガイドブック2027」藤沢版_最終_1104.pdf#page=8",
);
const linkTo = (href: string, demo: boolean) =>
  demo && href.startsWith("/") ? "https://proofloop.jp" + href : href;
const yen = (n: number) => n.toLocaleString("ja-JP") + "円";

function Checklist({ school, housing, demo, now }: Options & { now: number }) {
  const items = listFor(school, housing, now);
  const key = "pl-prep-27-" + school + "-" + housing;
  const [done, setDone] = useState<string[]>([]);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(ids)) setDone(ids.filter((i) => typeof i === "string"));
    } catch {
      setSaved(false);
    }
  }, [key]);
  function change(next: string[]) {
    setDone(next);
    try {
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }
  const count = items.filter((i) => done.includes(i.id)).length;
  return (
    <section className={css.list} id="steps">
      <div className={css.row}>
        <h2>
          <ListChecks size={24} />
          入学までの準備リスト
        </h2>
        <b aria-live="polite">
          {count} / {items.length}
        </b>
      </div>
      <progress max={items.length} value={count} aria-label="完了した項目" />
      <ol>
        {items.map((e, i) => {
          const checked = done.includes(e.id);
          return (
            <li key={e.id}>
              <div className={css.eyebrow}>
                {String(i + 1).padStart(2, "0")}　
                {e.id === "entry"
                  ? "今日の最優先"
                  : e.id === "pc"
                    ? "購入の前に"
                    : e.id === "books"
                      ? "履修の前後"
                      : e.id === "club"
                        ? "新歓の準備"
                        : e.id === "student"
                          ? "入学が近づいたら"
                          : "早めに確認"}
              </div>
              <label className={css.task}>
                <input
                  data-testid={"check-" + e.id}
                  type="checkbox"
                  checked={checked}
                  onChange={() => change(checked ? done.filter((v) => v !== e.id) : [...done, e.id])}
                />
                <span>{e.title}</span>
              </label>
              <p>{e.note}</p>
              {e.link && (
                <a href={linkTo(e.link, demo)} target="_blank" rel="noopener noreferrer">
                  {e.source}
                  <ArrowUpRight size={15} />
                </a>
              )}
              {e.id === "pc" && (
                <a href="#pc">
                  PCの費用を比べる
                  <ArrowDown size={14} />
                </a>
              )}
            </li>
          );
        })}
      </ol>
      <div className={css.row}>
        <small>
          {saved
            ? "チェックはこの端末に、選んだ条件ごとに保存します。"
            : "このブラウザではチェック状況を保存できません。"}
        </small>
        <button className={css.textBtn} onClick={() => change([])}>
          チェックを外す
        </button>
      </div>
    </section>
  );
}

function Compare({ school }: { school: School }) {
  const [values, set] = useState(["", "", "", ""]);
  const a = total(values[0], values[1]),
    b = total(values[2], values[3]);
  return (
    <section id="pc" className={css.compare}>
      <h2>
        <Laptop size={24} />
        PCは買い替えが必要？
      </h2>
      {school === "keio" ? (
        <>
          <p>
            看護医療学部では、授業で使えるPCを入学前に準備することが推奨されています。手持ちのPCがあれば、新規購入は入学後にも検討できます。
          </p>
          <a href={kNurse} target="_blank" rel="noreferrer">
            看護医療学部の案内 ↗
          </a>
          <div className={css.example}>
            <strong>慶應生協の例　看護医療学部向け NEC LAVIE S13</strong>
            <dl>
              {["本体・4年保証付き", "即日貸出機サービスを追加", "さらにタブレットを追加"].map(
                (n, i) => (
                  <div key={n}>
                    <dt>{n}</dt>
                    <dd>{yen([300000, 310000, 394800][i])}</dd>
                  </div>
                ),
              )}
            </dl>
            <small>
              税込。最初と最後の差は94,800円。追加サービスと端末の合計です。市販品と比べた差額は下で計算できます。
            </small>
            <a href={kCoop} target="_blank" rel="noreferrer">
              慶應生協 2027年 藤沢版 p.14 ↗
            </a>
          </div>
        </>
      ) : school === "waseda" ? (
        <>
          <p>
            理工の学生は、まず手持ちのPCと学科指定の条件を照らし合わせましょう。条件を満たしていれば、そのまま使えます。他学部は所属学部の案内を優先してください。
          </p>
          <a href={wPC} target="_blank" rel="noreferrer">
            早稲田理工の要件を読む ↗
          </a>
        </>
      ) : (
        <p>手元のPCで指定ソフトが動くか、所属学部の案内を確認してください。</p>
      )}
      <h3>買う場合の費用を比較する</h3>
      <p>
        同じ性能・付属品で、税込の見積額を半角数字で入力。4年間の保証・貸出費がすでに含まれている、または追加しない場合は0円とします。
      </p>
      <div className={css.calc}>
        <span />
        <strong>本体・付属品</strong>
        <strong>追加保証など</strong>
        {["生協", "他店"].map((name, i) => (
          <React.Fragment key={name}>
            <strong>{name}</strong>
            {[2 * i, 2 * i + 1].map((n) => (
              <label key={n}>
                <input
                  aria-label={name + (n % 2 === 0 ? " 本体・付属品" : " 追加保証など")}
                  data-testid={"calc-" + n}
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  placeholder="未入力"
                  value={values[n]}
                  onChange={(e) => set(values.map((v, j) => (j === n ? e.target.value : v)))}
                />
                円
              </label>
            ))}
          </React.Fragment>
        ))}
      </div>
      <output data-testid="calc-diff" aria-live="polite">
        {a === null || b === null
          ? "4つの金額を入力すると、合計と差額がわかります。"
          : "生協 " +
            yen(a) +
            " ／ 他店 " +
            yen(b) +
            "　" +
            (a === b
              ? "合計は同じです"
              : (a > b ? "他店" : "生協") + "の方が" + yen(Math.abs(a - b)) + "低いです")}
      </output>
      <small>
        保証の対象・免責額・修理上限・代替機の受取日も比較しましょう。入力額は保存・送信しません。比較額に修理の自己負担や生協出資金は含めません。
      </small>
    </section>
  );
}

function Signup({ school, housing, demo, enabled, now }: Options & { enabled: boolean; now: number }) {
  const [state, setState] = useState<"form" | "wait" | "sent" | "confirmed">("form");
  const [error, setError] = useState("");
  async function request(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!enabled || state !== "form") return;
    const f = new FormData(e.currentTarget);
    setError("");
    setState("wait");
    if (demo) {
      setState("sent");
      return;
    }
    try {
      const r = await fetch("/api/freshers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request",
          school,
          housing,
          email: f.get("email"),
          consent: f.get("accept") === "on",
          website: f.get("website"),
        }),
      });
      const data = await r.json();
      if (r.ok && data.ok) {
        setState("sent");
        return;
      }
      setError(data.error || "送信できませんでした。時間をおいてお試しください。");
    } catch {
      setError("通信を確認し、メールが届いていなければ時間をおいてお試しください。");
    }
    setState("form");
  }
  return (
    <aside id="mail" className={css.signup}>
      <div className={css.eyebrow}>
        <Mail size={18} /> 無料の先行登録
      </div>
      <h2>準備リストをメールに残す</h2>
      <p className={css.chosen}>
        {schools[school]}　／　{housingNames[housing]}
      </p>
      <p>
        入学手続きから新歓まで、項目ごとの参考リンクを1通にまとめてお届けします。大学メールは不要。登録後は、次の確認日をカレンダーに保存できます。
      </p>
      {!enabled ? (
        <div className={css.notice}>
          {now >= closing ? "先行登録の受付は終了しました。" : "メールの受付は準備中です。"}{" "}
          リストはそのまま使えます。
        </div>
      ) : state === "sent" || state === "confirmed" ? (
        <div className={css.notice} role="status" data-testid="request-ok">
          {state === "confirmed" ? (
            <>
              <b>先行登録完了の見本</b>
              <p>大学メールが届いたら、改めて在学生登録をしてください。</p>
              <Calendar />
            </>
          ) : (
            <>
              <b>{demo ? "見本です。メールは送信していません。" : "届いたメールをご確認ください"}</b>
              <p>
                メール内の確認リンクを開き、確認ボタンを押すと先行登録が完了します。期限は24時間後または2027年5月末の早い方です。確認・削除用のリンクは他の人に渡さないでください。
              </p>
              {demo ? (
                <button className={css.cta} onClick={() => setState("confirmed")}>
                  確認後の画面を見る
                </button>
              ) : (
                <p>届かないときは迷惑メールを確認し、5分以上空けて再度お試しください。</p>
              )}
            </>
          )}
          <button className={css.textBtn} onClick={() => setState("form")}>
            入力に戻る
          </button>
        </div>
      ) : (
        <form onSubmit={request} method="post" action="/api/freshers">
          <label>
            普段使っているメールアドレス
            <input
              type="email"
              name="email"
              autoComplete={demo ? "off" : "email"}
              placeholder="yourname@example.com"
              required
              maxLength={254}
              readOnly={demo}
              defaultValue={demo ? "demo@example.invalid" : ""}
              data-testid="signup-email"
            />
          </label>
          <input hidden type="text" name="website" autoComplete="off" tabIndex={-1} />
          <label className={css.accept}>
            <input data-testid="signup-consent" type="checkbox" name="accept" required />
            <span>
              <a href={linkTo("/terms", demo)} target="_blank" rel="noreferrer">
                利用規約
              </a>
              ・
              <a href={linkTo("/privacy", demo)} target="_blank" rel="noreferrer">
                プライバシーポリシー
              </a>
              と、先行登録のためのメール・大学区分・住まい区分の保存に同意します。未成年の方は保護者等の同意を得てください。
            </span>
          </label>
          {error && <p role="alert">{error}</p>}
          <button
            className={css.cta}
            disabled={state === "wait"}
            data-testid="signup-submit"
            type="submit"
          >
            {state === "wait" ? "送信中…" : demo ? "先行登録を試す" : "確認メールを受け取る"}
            <ArrowRight size={18} />
          </button>
        </form>
      )}
      <small>
        メール内で確認すると登録完了です。未確認の申込は最長24時間で失効します。先行登録は2027年5月末まで。メールから削除できます。採用・広告配信には利用しません。
      </small>
      <small>チェック状況はメールに含まれません。家族にはリストの印刷版を共有してください。</small>
      <a href={linkTo("/signup", demo)} target="_blank" rel="noreferrer">
        大学メールで在学生登録する ↗
      </a>
    </aside>
  );
}

export default function Freshers({
  initialSchool,
  initialHousing,
  now,
  enabled,
  demo = false,
}: {
  initialSchool: School;
  initialHousing: Housing;
  now: number;
  enabled: boolean;
  demo?: boolean;
}) {
  const [school, setSchool] = useState(initialSchool);
  const [housing, setHousing] = useState(initialHousing);
  const settings = { school, housing, now, demo };
  const choice = school + "-" + housing;
  return (
    <div className={css.wrap}>
      {demo && (
        <div className={css.preview}>
          動作見本　｜　登録は架空のアドレスで体験できます。実際の登録・送信は行いません。
        </div>
      )}
      <div className={css.page}>
        <header className={css.head}>
          <div className={css.row}>
            <div className={css.brand}>
              ProofLoop <span>2027年 春入学</span>
            </div>
            <button className={css.print} type="button" onClick={() => window.print()}>
              <Printer size={16} />
              印刷・PDF保存
            </button>
          </div>
          <div className={css.intro}>
            <div>
              <h1>入学準備、何から始める？</h1>
              <p>
                合格おめでとうございます。大学と住まいを選ぶと、今日やることと、買う前に確かめたいことがわかります。
              </p>
            </div>
            <GraduationCap className={css.cap} size={110} strokeWidth={1.2} aria-hidden />
          </div>
          <div className={css.picker}>
            <div role="group" aria-label="進学予定の大学">
              <strong>
                <GraduationCap size={18} />
                進学予定の大学
              </strong>
              <div>
                {(Object.keys(schools) as School[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={s === school}
                    onClick={() => setSchool(s)}
                    data-testid={"school-" + s}
                  >
                    {s === school && <Check size={14} />}
                    {schools[s]}
                  </button>
                ))}
              </div>
            </div>
            <div role="group" aria-label="春からの住まい">
              <strong>
                <Building2 size={17} />
                春からの住まい
              </strong>
              <div>
                {(Object.keys(housingNames) as Housing[]).map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={h === housing}
                    onClick={() => setHousing(h)}
                    data-testid={"housing-" + h}
                  >
                    {h === housing && <Check size={14} />}
                    {housingNames[h]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <nav>
            <a href="#steps">準備リストへ ↓</a>
            <a href="#pc">PCを比較 ↓</a>
            <a href="#mail">{enabled ? "メールに残す" : "受付状況"} ↓</a>
          </nav>
        </header>
        <div className={css.grid}>
          <div>
            <Checklist {...settings} key={choice} />
            <Compare school={school} key={school} />
          </div>
          <div>
            <Signup {...settings} enabled={enabled} key={choice} />
          </div>
        </div>
        <p className={css.foot}>
          2026年12月19日
          資料確認　｜　ProofLoopは株式会社iBECKが運営する独立したサービスです。大学・生協の公式窓口ではありません。手続きの期限や購入条件は入試方式・学部により異なります。必ず最新の公式案内をご確認ください。
        </p>
      </div>
    </div>
  );
}
