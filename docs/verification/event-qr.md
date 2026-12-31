## 実装前の検証
main 9ee2741。新歓の予約者と代表が対象。予約URLのQRと手動出席を維持。予約済みの個別QR、権限、二重読取、再読込を確認。
## 実装
予約者のQRから既存の出欠更新を利用。役職・DBは変更しない。
## 実装後の検証
bash scripts/verify-change.sh before/after event-qr、node --experimental-strip-types、club-acceptance。
旧版は予約用QR生成（49行）に成功、参加者用QRの表示なし。変更後は本番・www・ローカルのURLで予約ID照合とQR生成に成功。Git作業ツリーがないためverify-change.shは前後とも未実行。画面とDBの検証はGitHub Actionsのguest.mjsで実行。実機カメラは未確認。
