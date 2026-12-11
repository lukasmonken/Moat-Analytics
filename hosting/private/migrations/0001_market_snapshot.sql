CREATE TABLE IF NOT EXISTS market_snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  trade_date TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  payload TEXT NOT NULL
);
