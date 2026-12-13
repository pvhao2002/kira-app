-- Transactions added by hand from the dashboard belong to no import.
ALTER TABLE account_transactions ALTER COLUMN import_id DROP NOT NULL;
