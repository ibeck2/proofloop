## 実装前の検証
main 9a2bfc0 の代表と部員で候補作成、回答・集計、未回答催促、確定、イベント予約・受付を確認。既存の権限と操作を維持。端末にGit作業ツリーとDockerがないため verify-change.sh before/after の代わりに同じテストをActionsの隔離DBとChromiumで実行。
## 実装
本番と同じコードに操作テストを追加。再現した不具合のみ修正する。
## 実装後の検証
npm test -- --maxWorkers=3 と bash scripts/club-e2e/run.sh。再読み込み、別アカウント、拒否、集計、出欠を照合。実機と外部配信は対象外。
