-- The account ledger keeps only successful deposits and withdrawals: bonuses and cancelled withdrawals are dropped.
DELETE FROM account_transactions WHERE type NOT IN ('CREDIT','DEBIT') OR status <> 'SUCCESS';
ALTER TABLE account_transactions DROP COLUMN status;
ALTER TABLE account_transactions DROP CONSTRAINT account_transactions_type_check;
ALTER TABLE account_transactions ADD CONSTRAINT account_transactions_type_check CHECK (type IN ('CREDIT','DEBIT'));
