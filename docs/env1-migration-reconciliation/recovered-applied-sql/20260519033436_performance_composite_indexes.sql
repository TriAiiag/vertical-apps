-- RECOVERED: applied SQL for remote-ledger entry 20260519033436 (ledger name: performance_composite_indexes)
-- created_by: [redacted owner identity] | recovered via chair_probe_v1 SELECT, 2026-11-09, read-only
-- provenance: source absent from reachable git refs (content-verified r324.1); forensic record only, NOT a runnable migration set
-- ─── SQL-02: Add Composite Performance Indexes ───

-- Optimize high-frequency farmer history query:
-- SELECT * FROM disease_detections WHERE v2_farmer_id = X ORDER BY created_at DESC;
CREATE INDEX IF NOT EXISTS idx_disease_detections_farmer_created 
ON public.disease_detections (v2_farmer_id, created_at DESC);

-- Optimize high-frequency webhook / payment lookup:
-- SELECT * FROM orders WHERE razorpay_order_id = X;
CREATE INDEX IF NOT EXISTS idx_orders_razorpay 
ON public.orders (razorpay_order_id);
