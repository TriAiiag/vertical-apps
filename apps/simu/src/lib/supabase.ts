import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

if (typeof process !== 'undefined') {
  const fileUrl = import.meta.url;
  const filename = fileURLToPath(fileUrl);
  const dirname = path.dirname(filename);
  
  dotenv.config({ path: path.resolve(dirname, '../../.env.local') });
  dotenv.config({ path: path.resolve(dirname, '../../../os-gateway/.env.local') });
}

// Resolve environment variables gracefully for both Vite and Node environments
const getEnv = (key: string): string => {
  if (typeof process !== 'undefined' && process.env[key]) {
    return process.env[key]!;
  }
  // @ts-ignore
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) {
    // @ts-ignore
    return import.meta.env[key];
  }
  return '';
};

const supabaseUrl = getEnv('VITE_SUPABASE_URL') || getEnv('NEXT_PUBLIC_SUPABASE_URL');
const supabaseAnonKey = getEnv('VITE_SUPABASE_ANON_KEY') || getEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const supabaseServiceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export const supabaseAdmin = supabaseServiceKey 
  ? createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false }
    })
  : supabase;
