CREATE TABLE IF NOT EXISTS address_book (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE address_book ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read any address (RLS bypassed by server)" ON address_book FOR SELECT USING (true);
CREATE POLICY "Anyone can insert any address (RLS bypassed by server)" ON address_book FOR INSERT WITH CHECK (true);
CREATE POLICY "Anyone can update any address (RLS bypassed by server)" ON address_book FOR UPDATE USING (true);
CREATE POLICY "Anyone can delete any address (RLS bypassed by server)" ON address_book FOR DELETE USING (true);

