## 実装前の検証
main f139622b、東京の会場を探す学生・幹部向け。本番 /tokyo-venues.html は404。添付v5で保存、比較、経路、検索を維持する。python check5.py、python precision.py。bash scripts/verify-change.sh before tokyo-venues は非公開Gitのclone認証不可でローカル一式未実行。PRでは既存のclub-acceptanceを確認。
## 実装
公開静的HTMLとフッター導線。料金と面数の空欄、学生登録条件を出典付きで補い、DB・団体権限は変更しない。
## 実装後の検証
同じChromiumで画面幅1360、820、390、320。料金・面数・学生団体登録制限の一覧、比較、共有、再読み込み。bash scripts/verify-change.sh after tokyo-venues は同じ制約のためローカル一式未実行。

実測結果：旧版で学生団体登録制限の一覧表示テストが想定どおり失敗。新HTMLのpython check6.pyは4幅、python precision6.pyとpython guard6.pyは1360・390で成功。全192件のID・名称・予約先・施設IDと既存の注意タグを照合。都内全件の料金・空き・予約成立、実端末、会員ERPの本番操作は対象外。
