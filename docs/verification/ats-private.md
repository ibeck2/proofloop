## 実装前の検証
feature/event-ticket-qr 3b61a25（main 9ee2741）。club-acceptance 52978639378 成功。既存の列移動は applications.current_step を変更。採用担当者のリスト操作、本人に非公開の選考判定とメモ保存を検証する。
## 実装
内部データを別テーブルに保存。予約者と代表の受付、面接予定と本人向けメッセージを維持。
## 実装後の検証
npm test -- --maxWorkers=3 と bash scripts/club-e2e/run.sh をActionsで実行。権限制御、保存、再読込、リストとカンバンの一致、QR受付を確認。ローカルにGit作業ツリーとDockerがなく verify-change.sh before/after は実行不可。実機カメラと実団体は対象外。
旧版で getLaneId に新規応募と内部判定 hold を渡すと new を返し、保留を表示できない。テスト先行版 6ed499b は既存の面接同時登録テスト（live.cjs:103）で停止し、画面の事前確認には未到達。変更後は同じ制約と成功件数を確認する。
