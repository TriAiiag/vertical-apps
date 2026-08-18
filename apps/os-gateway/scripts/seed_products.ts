import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing Supabase credentials in environment");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const products = [
  {
    name: 'Tomato (Local)',
    price_per_unit: 45,
    unit: 'kg',
    available_quantity: 100,
    is_active: true,
    category: 'vegetable',
    image: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&q=80&w=800',
    description: 'Fresh locally grown tomatoes.'
  },
  {
    name: 'Spinach (Palak)',
    price_per_unit: 20,
    unit: 'bunch',
    available_quantity: 50,
    is_active: true,
    category: 'leafy',
    image: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?auto=format&fit=crop&q=80&w=800',
    description: 'Organic green spinach.'
  },
  {
    name: 'Drumstick',
    price_per_unit: 30,
    unit: 'bundle',
    available_quantity: 40,
    is_active: true,
    category: 'vegetable',
    image: 'https://images.unsplash.com/photo-1596489379659-19198642a8b3?auto=format&fit=crop&q=80&w=800',
    description: 'Fresh drumsticks.'
  },
  {
    name: 'Bhindi (Okra)',
    price_per_unit: 60,
    unit: 'kg',
    available_quantity: 30,
    is_active: true,
    category: 'vegetable',
    image: 'https://images.unsplash.com/photo-1425543103986-22abb7d7e8d2?auto=format&fit=crop&q=80&w=800',
    description: 'Tender green okra.'
  },
  {
    name: 'Turmeric (Raw)',
    price_per_unit: 120,
    unit: 'kg',
    available_quantity: 20,
    is_active: true,
    category: 'spice',
    image: 'https://images.unsplash.com/photo-1615486171448-4dfcb6aaeb43?auto=format&fit=crop&q=80&w=800',
    description: 'Fresh raw turmeric roots.'
  }
];

async function seed() {
  console.log("Checking existing products...");
  const { data: existing, error: err } = await supabase.from('products').select('*');
  
  if (err) {
    console.error("Error fetching products:", err);
    return;
  }
  
  if (existing && existing.length > 0) {
    console.log(`Found ${existing.length} existing products. Still inserting missing ones or keeping as is?`);
  }
  
  console.log("Inserting 5 basic products...");
  const { data, error } = await supabase.from('products').insert(products).select();
  
  if (error) {
    console.error("Failed to insert products:", error);
  } else {
    console.log("Successfully inserted products:", data?.length);
  }
}

seed();
