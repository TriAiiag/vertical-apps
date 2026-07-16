const fs = require('fs');
const path = require('path');

const targetFiles = [
  'src/app/api/detections/log/route.ts',
  'src/app/api/upload/route.ts',
  'src/app/api/sunday-blast/route.ts',
  'src/app/api/onboard/route.ts',
  'src/app/api/orders/checkout/route.ts',
  'src/app/api/orders/weekly/route.ts',
  'src/app/api/knowledge/ingest/route.ts',
  'src/app/api/cron/followup/route.ts',
  'src/app/api/cron/simulation/route.ts',
  'src/app/store/cart-drawer.tsx',
  'src/app/store/page.tsx',
  'src/app/store/[id]/page.tsx',
  'src/app/onboard/page.tsx',
  'src/app/journal/page.tsx',
  'src/app/admin/add-product-form.tsx',
  'src/app/admin/knowledge-pipeline.tsx',
];

const basePath = 'C:/Users/srami/TriAiiag_Jayeon_oS/apps/os-gateway';

targetFiles.forEach((relPath) => {
  const fullPath = path.join(basePath, relPath);
  if (fs.existsSync(fullPath)) {
    let content = fs.readFileSync(fullPath, 'utf8');
    
    // Replace imports
    content = content.replace(
      /import\s*{\s*createClient\s*}\s*from\s*['"]@supabase\/supabase-js['"];?/g,
      'import { getSupabaseBrowserClient, getSupabaseServerAdmin } from "@/lib/supabase";'
    );

    // Replace Server Client Initialization (often assigned to supabaseAdmin or supabase)
    content = content.replace(
      /createClient\(\s*process\.env\.NEXT_PUBLIC_SUPABASE_URL!?[,\s]+process\.env\.SUPABASE_SERVICE_ROLE_KEY!?\s*\)/g,
      'getSupabaseServerAdmin()'
    );
    content = content.replace(
      /createClient\(\s*process\.env\.NEXT_PUBLIC_SUPABASE_URL\s*\|\|\s*"",\s*process\.env\.SUPABASE_SERVICE_ROLE_KEY\s*\|\|\s*""\s*\)/g,
      'getSupabaseServerAdmin()'
    );

    // Replace Client Initialization
    content = content.replace(
      /createClient\(\s*process\.env\.NEXT_PUBLIC_SUPABASE_URL!?[,\s]+process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY!?\s*\)/g,
      'getSupabaseBrowserClient()'
    );
    content = content.replace(
      /createClient\(\s*process\.env\.NEXT_PUBLIC_SUPABASE_URL\s*\|\|\s*"",\s*process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY\s*\|\|\s*""\s*\)/g,
      'getSupabaseBrowserClient()'
    );

    // Sometimes in UI components it uses constants: supabaseUrl, supabaseKey
    content = content.replace(
      /createClient\(supabaseUrl,\s*supabaseKey\)/g,
      'getSupabaseBrowserClient()'
    );

    fs.writeFileSync(fullPath, content, 'utf8');
    console.warn(`Updated: ${relPath}`);
  }
});

console.warn("Refactoring complete.");
