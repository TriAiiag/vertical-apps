import * as dotenv from "dotenv";
import * as path from "path";
import fetch from "node-fetch";
import * as fs from "fs";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "../.env.local") });

const DATASETS_DIR = path.join(__dirname, "../../../datasets");

async function downloadFile(url: string, dest: string) {
    console.warn(`📡 Downloading: ${url}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.statusText}`);
    const buffer = await response.buffer();
    fs.writeFileSync(dest, buffer);
    console.warn(`✅ Saved to: ${dest}`);
}

async function fetchDatasets() {
    console.warn("🌿 Starting Jayeone OS Dataset Acquisition...");

    if (!fs.existsSync(DATASETS_DIR)) {
        fs.mkdirSync(DATASETS_DIR, { recursive: true });
    }

    // 1. PlantVillage Samples (Disease Detection)
    // We'll fetch a few representative images from the public repo
    const plantVillageSamples = [
        "https://raw.githubusercontent.com/spMohanty/PlantVillage-Dataset/master/raw/color/Tomato___Tomato_yellow_leaf_curl_virus/0a3e8952-1b1d-4f1b-a57c-2b5d49f2b80a___UF.Citl_HL_Lab_Leaf%208.1.JPG",
        "https://raw.githubusercontent.com/spMohanty/PlantVillage-Dataset/master/raw/color/Tomato___Early_blight/0a113809-51b9-4dc7-8d07-a4bb7f7f3295___RS_Erly.B%209434.JPG"
    ];

    const imagesDir = path.join(DATASETS_DIR, "images");
    if (!fs.existsSync(imagesDir)) fs.mkdirSync(imagesDir);

    for (let i = 0; i < plantVillageSamples.length; i++) {
        const dest = path.join(imagesDir, `plantvillage_sample_${i}.jpg`);
        try {
            await downloadFile(plantVillageSamples[i], dest);
        } catch (e) {
            console.error(`❌ Failed to download PlantVillage sample ${i}`);
        }
    }

    // 2. KCC (AIKosh) Placeholder / Sample
    // Since the full dataset isn't downloaded, we create a structured local set from discussed sources
    const aikoshPath = path.join(DATASETS_DIR, "aikosh_kcc_samples.json");
    const aikoshData = [
        { crop: "Tomato", problem: "Leaf curling and yellowing", kcc_advice: "Spray Monocrotophos 2ml/L and apply Urea." },
        { crop: "Gongura", problem: "Heavy aphid infestation", kcc_advice: "Apply Imidacloprid and NPK 19:19:19." },
        { crop: "Chilli", problem: "Black thrips and fruit rot", kcc_advice: "Spray Fipronil or Cypermethrin." },
        { crop: "Banana", problem: "Panama wilt symptoms", kcc_advice: "Soil drenching with Carbendazim." }
    ];
    fs.writeFileSync(aikoshPath, JSON.stringify(aikoshData, null, 2));
    console.warn(`✅ Created AIKosh KCC Sample Set at: ${aikoshPath}`);

    // 3. Satellite Context (Placeholder)
    const satPath = path.join(DATASETS_DIR, "satellite_metadata.json");
    const satMeta = {
        source: "Sentinel-2 L2A (Simulated)",
        bands: ["B04", "B08", "B11", "B12"],
        region: "Anantapur, AP",
        note: "Use scripts to fetch real data from ISRO Bhuvan or ESA Open Access Hub."
    };
    fs.writeFileSync(satPath, JSON.stringify(satMeta, null, 2));
    console.warn(`✅ Created Satellite Metadata Placeholder at: ${satPath}`);

    console.warn("\n🏁 Dataset Acquisition Step Complete.");
}

fetchDatasets().catch(console.error);
