-- ベータテスター限定着せ替え
-- users.is_beta_tester: ベータ期間中に登録したユーザー。既存ユーザーは全員
-- ベータ期間中の登録者なので全員 1 にバックフィルし、正式版後も保持する。
-- 新規登録への付与は src/lib/beta.ts の BETA_SIGNUP_OPEN で切り替える。
ALTER TABLE users ADD COLUMN is_beta_tester integer NOT NULL DEFAULT 0;
UPDATE users SET is_beta_tester = 1;
