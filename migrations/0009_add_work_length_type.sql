-- 長編/短編の区別。既存作品は推定せず既定の長編(long)のまま。
-- 作者が公開設定で短編(short)に変更できる。
ALTER TABLE works ADD COLUMN length_type text NOT NULL DEFAULT 'long';
