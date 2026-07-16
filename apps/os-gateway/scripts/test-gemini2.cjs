const { GoogleGenerativeAI } = require("@google/generative-ai");
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, "../.env.local") });

async function testGemini2() {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    try {
        const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
        const result = await model.generateContent("Hello");
        console.warn("Response for 'gemini-2.0-flash':", result.response.text());
    } catch (e) {
        console.error("Error for 'gemini-2.0-flash':", e.message);
    }
}

testGemini2();
