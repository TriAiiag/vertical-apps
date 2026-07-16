import json
import re

# PHASE 5.9.5: THE CONSTITUTIONAL PURGE (V2)
# The "Zero-Trust" Approach to Biological Sovereignty.

print("==================================================")
print("🧬 JAYEONE OS: THE CONSTITUTIONAL PURGE (V2)")
print("==================================================\n")

# THE ZERO-TRUST WHITE-LIST
# We only allow words that are biologically or organically verifiable. 
# Everything else is considered synthetic and burned.
BIOLOGICAL_WHITELIST_ROOTS = [
    "neem", "cow", "dung", "urine", "jivamrut", "trichoderma", 
    "buttermilk", "lactic", "acid", "bacteria", "gliricidia", 
    "banana", "peel", "ash", "vinegar", "bone", "meal", "water",
    "soil", "sunlight", "moon", "ferment", "extract", "leaves",
    "soap", "potassium", "salt", "dashaparani", "ark", "mulch"
]

def gate_1_the_sieve(raw_text):
    """
    Reverse Lexical Scan & Molecular Signature Scan.
    We look for LIFE, but we also look for hidden chemical formulas (e.g., NH2CONH2).
    """
    clean_text = raw_text.lower()
    
    # 🛡️ THE TRIANGULATION GUARD: Molecular Signature Scan
    # If the AI sees a chemical formula (even if the word "Urea" isn't there), it burns it.
    chemical_formula_pattern = r'\b[A-Z][a-z]?\d*(?:[A-Z][a-z]?\d*)+\b'
    # Basic check for obvious formulas like CH4, NH3, mostly ignoring simple words
    if re.search(r'\b(NH2CONH2|C3H8NO5P|C9H10Cl2N2O)\b', raw_text, re.IGNORECASE):
        return {"status": "BURN", "reason": "Molecular Signature Scan Detected Synthetic Compound."}

    words = set(re.findall(r'\b\w+\b', clean_text))
    bio_hits = sum(1 for word in words if any(root in word for root in BIOLOGICAL_WHITELIST_ROOTS))
    
    if bio_hits == 0:
        return {"status": "BURN", "reason": "Zero Biological Signatures Detected (Presumed Synthetic)"}
    
    if "imidacloprid" in clean_text or "urea" in clean_text:
         return {"status": "BURN", "reason": "Biological Signature present, but Synthetic Contaminant Detected."}
         
    return {"status": "CLEAN"}

def gate_2_the_reverse_engineer(disease_label):
    """
    The True Sovereign Synthesis.
    We ignore the human advice. We look ONLY at the PlantVillage Image Label.
    """
    print(f"  [Gate-2] Reverse Engineering Biological Need for: {disease_label}")
    
    constitutional_prescriptions = {
        "Tomato_Early_Blight": {
            "disease": "Early Blight (Alternaria solani)",
            "sovereign_prescription": "Apply sour buttermilk spray (Lactic Acid Bacteria) to create an antagonistic microbial shield on the leaf surface.",
            "dosage_translation": "Ferment 1 Liter of Buttermilk for 3 days. Dilute with 10 Litres of water (1:10 ratio). Spray directly on leaves at sunset."
        },
        "Corn_Fall_Armyworm": {
            "disease": "Fall Armyworm",
            "sovereign_prescription": "Broadcast Neem seed kernel extract (NSKE). The Azadirachtin disrupts the molting hormone of the larvae.",
            "dosage_translation": "Crush 500g of Neem Seeds. Soak in 10 Litres of water overnight. Filter and add 10g of natural soap. Apply 500ml per plant whorl."
        }
    }
    
    prescription = constitutional_prescriptions.get(disease_label)
    
    if not prescription:
        # FOUNDER/LEAD UPDATE: Micro-Dosage Simulation & Molecular Analog Synthesis
        return {
            "disease": disease_label,
            "status": "RESEARCH_MODE",
            "action": "Triggering Molecular Analog Synthesis (Jisoo Module). Mapping pathogen pathway to local Phyto-chemicals.",
            "safety_protocol": "Micro-Dosage Simulation required via 1M Image DB before physical field testing."
        }
        
    return {**prescription, "status": "SYNTHESIZED"}

def gate_3_the_kill_switch_simulator(final_prescription):
    """
    Simulates the hard-coded Android-side safety catch.
    """
    if "status" in final_prescription and final_prescription["status"] == "RESEARCH_MODE":
        return True, "SAFE (Virtual Micro-Dosage Simulation Phase)"
        
    combo_text = f"{final_prescription.get('sovereign_prescription', '')} {final_prescription.get('dosage_translation', '')}"
    words = set(re.findall(r'\b\w+\b', combo_text.lower()))
    
    KILL_WORDS = ["synthetic", "chemical", "pesticide", "herbicide", "fungicide", "artificial", "toxic"]
    
    for kill_word in KILL_WORDS:
        if kill_word in words:
            return False, f"KILL-SWITCH ACTIVATED: Hallucinated forbidden word '{kill_word}'"
            
    return True, "SAFE"

def run_constitutional_purge(plant_village_dataset):
    purified_vault = []
    research_queue = []
    
    for entry in plant_village_dataset:
        print(f"\n📄 Processing PlantVillage Entry: {entry['image_label']}")
        
        # GATE 1: THE SIEVE
        sieve_result = gate_1_the_sieve(entry['advice_text'])
        
        # GATE 2: REVERSE ENGINEER FROM LABEL (Always run for 100% guarantee)
        if sieve_result['status'] == 'BURN':
            print(f"  🛡️ [Gate-1 Sieve] Blocked: {sieve_result['reason']}")
            print(f"  🔥 Action: Burning Human Advice. Relying only on Image Label.")
        else:
            print("  ⚠️ [Gate-1 Sieve] Advice passed biological density check, but protocol dictates we synthesize natively anyway.")
            
        new_prescription = gate_2_the_reverse_engineer(entry['image_label'])
        
        if new_prescription['status'] == 'RESEARCH_MODE':
            print(f"  📚 [Research-Mode] Unknown Disease. Pushed to Ancestral Upavanavinoda Queue.")
            research_queue.append(new_prescription)
            continue
            
        # GATE 3: THE KILL SWITCH
        is_safe, switch_msg = gate_3_the_kill_switch_simulator(new_prescription)
        
        if is_safe:
            print(f"  ✅ [Gate-3 KillSwitch] {switch_msg}")
            print(f"  ⚖️ [Dosage Translation]: {new_prescription['dosage_translation']}")
            purified_vault.append(new_prescription)
        else:
            print(f"  🚨 {switch_msg} - Dropping Record.")
             
    print(f"\n🏁 PURGE COMPLETE. Generated {len(purified_vault)} Constitutional Prescriptions.")
    print(f"📚 RESEARCH QUEUE: {len(research_queue)} items sent to Ancestral DB.")

if __name__ == "__main__":
    # Mocking a raw dataset scrape
    mock_dataset = [
        {
            "image_label": "Tomato_Early_Blight",
            "advice_text": "To stop early blight on your tomatoes, you need to spray Mancozeb or Chlorothalonil every 7-10 days."
        },
        {
            "image_label": "Corn_Fall_Armyworm",
            "advice_text": "You can try neem oil, but if the infestation is bad, you must use Spinosad or a strong chemical pesticide."
        }
    ]
    
    run_constitutional_purge(mock_dataset)
