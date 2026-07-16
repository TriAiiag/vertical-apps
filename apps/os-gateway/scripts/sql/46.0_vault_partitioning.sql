-- 46.0_vault_partitioning.sql
-- Partition intelligence_vault by month

CREATE TABLE IF NOT EXISTS intelligence_vault_partitioned (
  id          UUID DEFAULT gen_random_uuid(),
  farmer_id   UUID REFERENCES farmers(id),
  prompt      TEXT,
  response    TEXT,
  embedding   vector(768),
  fts_vector  tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(prompt,''))) STORED,
  tier        TEXT,
  gold_label  BOOLEAN DEFAULT false,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- Monthly partitions
CREATE TABLE IF NOT EXISTS iv_2026_06 PARTITION OF intelligence_vault_partitioned 
  FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
CREATE TABLE IF NOT EXISTS iv_2026_07 PARTITION OF intelligence_vault_partitioned 
  FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE IF NOT EXISTS iv_2026_08 PARTITION OF intelligence_vault_partitioned 
  FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');

-- Indexes
CREATE INDEX IF NOT EXISTS idx_iv_part_embedding ON intelligence_vault_partitioned USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_iv_part_fts ON intelligence_vault_partitioned USING GIN (fts_vector);
CREATE INDEX IF NOT EXISTS idx_iv_part_pipeline ON intelligence_vault_partitioned (gold_label, tier, created_at DESC);
