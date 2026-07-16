import { getSupabaseServerAdmin } from '../src/lib/supabase';

async function verifyCensus() {
  const supabase = getSupabaseServerAdmin();
  
  // 1. Count Farmers
  const { count: farmerCount, error: farmerError } = await supabase
    .from('farmers')
    .select('*', { count: 'exact', head: true });
    
  // 2. Count Remedies in Vault
  const { count: vaultCount, error: vaultError } = await supabase
    .from('knowledge_vault')
    .select('*', { count: 'exact', head: true });
    
  // 3. Count Intelligence Vault (pgvector)
  const { count: intelCount, error: intelError } = await supabase
    .from('intelligence_vault')
    .select('*', { count: 'exact', head: true });

  console.warn("--- JAYEONE OS CENSUS ---");
  console.warn(`Farmers: ${farmerCount} (Target: 80)`);
  console.warn(`Legacy Remedies: ${vaultCount} (Target: 50+)`);
  console.warn(`Global Intel (pgvector): ${intelCount}`);
  
  if (farmerError) console.error("Farmer Error:", farmerError);
  if (vaultError) console.error("Vault Error:", vaultError);
  if (intelError) console.error("Intel Error:", intelError);
}

verifyCensus();
