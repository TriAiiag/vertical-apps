#!/usr/bin/env bash
# Local pre-commit hook for Stage 1 DB governance
# Catches issues before pushing to GitHub.

set -euo pipefail

# Colors
if [ -t 1 ]; then
    RED='\033[0;31m'
    GREEN='\033[0;32m'
    YELLOW='\033[0;33m'
    BLUE='\033[0;34m'
    NC='\033[0m'
else
    RED=''; GREEN=''; YELLOW=''; BLUE=''; NC=''
fi

echo -e "${BLUE}Running pre-commit DB governance checks...${NC}"

# 1. Find changed SQL files (staged)
CHANGED_SQL=$(git diff --cached --name-only --diff-filter=AM -- '*.sql' || true)

if [ -z "$CHANGED_SQL" ]; then
    echo -e "${GREEN}No SQL files in this commit. Skipping SQL checks.${NC}"
else
    echo -e "${BLUE}SQL files changed:${NC}"
    echo "$CHANGED_SQL" | sed 's/^/  /'
fi

# 2. Quick secrets check (gitleaks)
if command -v gitleaks >/dev/null 2>&1; then
    echo -e "${BLUE}Running gitleaks on staged files...${NC}"
    if ! gitleaks protect --staged --redact --verbose; then
        echo -e "${RED}❌ gitleaks detected secrets in staged changes.${NC}"
        exit 1
    fi
    echo -e "${GREEN}✅ gitleaks passed.${NC}"
fi

# 3. SQL lint with sqlfluff (ratchet: only changed files)
if [ -n "$CHANGED_SQL" ]; then
    if command -v sqlfluff >/dev/null 2>&1; then
        echo -e "${BLUE}Running sqlfluff on changed SQL files...${NC}"
        if ! sqlfluff lint --rules L001,L002,L003,L010,L019,L040 --dialect postgres $CHANGED_SQL; then
            echo -e "${RED}❌ sqlfluff found violations in changed SQL files.${NC}"
            echo -e "${YELLOW}   Auto-fix with:${NC}"
            echo -e "${YELLOW}   sqlfluff fix --rules L001,L002,L003,L010,L019,L040 --dialect postgres -f $CHANGED_SQL${NC}"
            exit 1
        fi
        echo -e "${GREEN}✅ sqlfluff passed.${NC}"
    fi
fi

# 4. Supabase types sync check
if [ -n "$CHANGED_SQL" ]; then
    if command -v supabase >/dev/null 2>&1; then
        echo -e "${BLUE}Checking TypeScript types are in sync...${NC}"
        tmp_file=$(mktemp)
        trap "rm -f $tmp_file" EXIT

        if supabase gen types typescript --local > "$tmp_file" 2>/dev/null; then
            if [ -f supabase/types/database.types.ts ]; then
                if diff -q supabase/types/database.types.ts "$tmp_file" > /dev/null; then
                    echo -e "${GREEN}✅ Types are in sync.${NC}"
                else
                    echo -e "${RED}❌ Types are out of sync with schema.${NC}"
                    echo -e "${YELLOW}   Run: supabase gen types typescript --local > supabase/types/database.types.ts${NC}"
                    exit 1
                fi
            fi
        fi
    fi
fi

echo -e "${GREEN}✅ All pre-commit checks passed.${NC}"
exit 0
