import { directGeminiFetch } from '../src/lib/ai/ai-clients';
import { generateVectorEmbedding } from '../src/lib/ai/intelligence-vault';
import { getSupabaseServerAdmin } from '../src/lib/supabase';

const COMMON_CROPS = ["Tomato", "Chilli", "Banana", "Gongura", "Drumstick", "Papaya", "Spinach"];
const COMMON_PROBLEMS = [
  "Nitrogen Deficiency", "Phosphorus Deficiency", "Potassium Deficiency",
  "Aphid infestation", "Leaf curl virus", "Powdery mildew", "Root rot",
  "Early blight", "Thrips attack", "Spider mite damage", "Fungal disease"
];

async function seedGlobalKnowledge() {
  console.warn("🚀 STARTING GLOBAL KNOWLEDGE SEEDING (GEMINI BATCH)");
  const supabase = getSupabaseServerAdmin();

  for (const crop of COMMON_CROPS) {
    for (const problem of COMMON_PROBLEMS) {
      console.warn(`🔍 Generating remedy for ${crop} - ${problem}...`);
      
      try {
        const systemPrompt = `You are a ZBNF (Zero Budget Natural Farming) and KNF (Korean Natural Farming) expert. 
        Provide a precise, scientifically sound natural remedy for a specific crop problem.
        Focus on molecular biological mechanisms (e.g., how lactic acid bacteria outcompete fungi).
        
        Return ONLY JSON:
        {
          "remedy": "Detailed preparation and application steps",
          "mechanism": "How it works at a biological/molecular level",
          "ingredients": ["neem", "buttermilk", etc],
          "confidence": 0.95
        }`;

        const userPrompt = `Crop: ${crop}\nProblem: ${problem}. Provide the best organic remedy.`;

        const aiRes = await directGeminiFetch(systemPrompt, [{ role: "user", content: userPrompt }]);
        const rawText = aiRes.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
        const result = JSON.parse(rawText.replace(/```json|```/g, "").trim());

        const documentContent = `Crop: ${crop}. Problem: ${problem}. Remedy: ${result.remedy}. Mechanism: ${result.mechanism}`;
        const embedding = await generateVectorEmbedding(documentContent);

        const { error } = await supabase.from('intelligence_vault').insert({
          content: documentContent,
          embedding: embedding,
          metadata: {
            crop,
            problem,
            ingredients: result.ingredients,
            type: "global_seed",
            score: Math.round(result.confidence * 100),
            source: "Gemini ZBNF Engine"
          }
        });

        if (error) console.error(`❌ Failed to seed ${crop}:`, error.message);
        else console.warn(`✅ Seeded ${crop} - ${problem}`);

      } catch (e) {
        console.error(`💥 Error seeding ${crop}:`, e);
      }
    }
  }
  
  console.warn("🏁 SEEDING COMPLETE");
}

seedGlobalKnowledge();
