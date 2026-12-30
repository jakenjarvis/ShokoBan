# Security Policy — 証拠番（ShokoBan）

## セキュリティ設計原則
- すべての証跡・文書・メモ・AIキーはクライアント側（Web Worker隔離）で **Argon2id + HKDF-SHA-512独立2鍵 + 二重カスケードAEAD（AES-256-GCM × XChaCha20-Poly1305）** により暗号化され、サーバーやクラウドプロバイダへ平文を送信しません。
- ホストFirebaseは `firestore.rules` による `/system/instanceConfig.ownerUid` オーナー限定ロックと最小権限ルールで保護されます。
- ゼロログCORSリレー（`/api/ai/relay`）はSSRF防御（プライベートIP・ループバック・メタデータIP遮断、HTTPS限定）を強制し、リクエスト本文・APIキーを一切ログ出力・保存しません。

## 脆弱性の報告
セキュリティ上の問題を発見された場合は、公開Issueではなくリポジトリの Private Security Advisory または管理者連絡先より詳細をご報告ください。
