## 実装前の検証
main 2cf86fe、学生団体向け public/tokyo-venues.html のGitハッシュ一致。既存359件の保存・検索・経路を維持。全キャンパスで4用途の候補を持つこと。
## 実装
不足用途と新規大学を追加。通学経路と駅徒歩を区別。
## 実装後の検証
bash scripts/verify-change.sh before/after campus-more と Chromium の camp8.py、every6.8.py、more.py を比較。

実装前は camp8.py、every6.8.py 成功。python more.py campus.html で3校6条件が0件になることを再現。実装後は python more.py v9.html で幅1360/390の全24校×4用途が成功。every6.8.9.py で全398件の詳細・公式リンクの設定と表示を確認。保存・比較・共有の禁止事項表示も確認。旧359件は2件に学校IDを追加した以外の差分なし。ローカルChromiumで実HTMLを使用。Git作業ツリーがなく、verify-change.sh は前後ともファイル不在。全体テスト・DB権限・実予約は未確認。会員権限・DBには変更なし。
