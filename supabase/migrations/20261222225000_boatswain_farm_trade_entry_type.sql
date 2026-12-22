-- Keep farm marketplace settlement distinct from manual adjustments.
ALTER TYPE public."LedgerEntryType" ADD VALUE IF NOT EXISTS 'FARM_TRADE';
