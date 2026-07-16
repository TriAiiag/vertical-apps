const dotenv = require('dotenv');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

dotenv.config({ path: path.join(__dirname, "../.env.local") });

async function listModels() {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  try {
    // There is no direct listModels in the JS SDK's GoogleGenerativeAI class usually
    // It's often in a separate admin or via fetch
    // But let's try a different model name that is very likely to exist
    const models = ['gemini-1.5-pro', 'gemini-1.5-flash', 'gemini-1.0-pro'];
    for (const m of models) {
        try {
            const model = genAI.getGenerativeModel({ model: m });
            await model.generateContent("test");
            console.warn(`✅ Model ${m} is available.`);
        } catch (e) {
            console.warn(`❌ Model ${m} failed: ${e.message}`);
        }
    }
  } catch (err) {
    console.error("Error listing models:", err);
  }
}

listModels();
