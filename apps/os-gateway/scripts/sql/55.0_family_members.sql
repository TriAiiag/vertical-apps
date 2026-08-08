CREATE TABLE IF NOT EXISTS family_members (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    age         integer NOT NULL CHECK (age > 0 AND age < 150),
    conditions  text[] NOT NULL DEFAULT '{}',
    dietary     text[] NOT NULL DEFAULT '{}',
    created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE family_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "family_own" ON family_members
    USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS fam_user_idx ON family_members(user_id);
