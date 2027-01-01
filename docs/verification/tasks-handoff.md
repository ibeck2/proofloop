## 実装前の検証
main 8899d45。新歓準備を代表が作成し、一般部員が進捗を更新、代表が完了を確認する。既存の同時更新保護、PC・スマホ同期と権限制御を維持。Docker、Git作業ツリーのない端末のため verify-change.sh before/after のコマンドをGitHub Actionsの隔離DB、Chromiumで実行する。
## 実装
本番同等のコードに操作テストを追加。不具合を再現した範囲だけ修正する。
## 実装後の検証
npm test -- --maxWorkers=3 と bash scripts/club-e2e/run.sh。4表示・編集・担当変更・コメント・ファイル・繰返し・アーカイブ復元を照合。実在ユーザーと外部へのメール配信は対象外。
