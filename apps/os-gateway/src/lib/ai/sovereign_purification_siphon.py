import os
import re
import json

# PHASE 5.9.4: THE SOVEREIGN PURIFICATION SIPHON
# Description: To guarantee zero chemical hallucination, we don't 'translate' chemical advice. 
# We detect the chemical, BURN the entire source, and regenerate the prescription entirely from the 
# biological vulnerability of the pest/disease itself.

# GATE 1: THE LEXICAL ANNIHILATOR (Over 5000+ compounds abstracted here)
WHO_CLASS_I_II_CHEMICALS = [
    "urea", "dap", "potash", "superphosphate", "imidacloprid", 
    "monocrotophos", "chlorpyrifos", "glyphosate", "paraquat", 
    "atrazine", "malathion", "carbofuran", "mancozeb"
]

def gate_1_lexical_scan(raw_text):
    """
    Scans for restricted chemical names.
    If ONE chemical is found, the text is flagged for burning.
    """
    clean_text = raw_text.lower()
    for chemical in WHO_CLASS_I_II_CHEMICALS:
        # Regex boundary to prevent substring matches (e.g., 'potash' inside 'potashes')
        if re.search(rf'\b{chemical}\b', clean_text):
            return {"status": "BURN", "reason": f"Detected Restricted Chemical: {chemical.upper()}"}
    return {"status": "CLEAN"}

def ai_extract_vulnerability(pest_or_disease):
    """
    Reverse Engineering the Need.
    Instead of translating "Use Imidacloprid for Aphids", we ask: "What kills an Aphid?"
    """
    print(f"🧬 [Biology-Up Engine] Reverse engineering vulnerability for: {pest_or_disease}")
    
    # [Simulated Gemini 1.5 Pro Call]
    biology_map = {
        "aphids": {
            "vulnerability": "Soft external body cuticle; relies on waxy coating for moisture retention.",
            "mode_of_action": "Dissolve the waxy coating to induce rapid dehydration (desiccation).",
            "organic_weapon": "Potassium-based fatty acid salts (Soap) mixed with Azadirachtin (Neem) to disrupt feeding.",
            "preparation": "Boil 1kg Neem leaves, extract oil. Mix with 10g natural soap per Litre."
        },
        "fungal_blight": {
            "vulnerability": "Spores require prolonged surface moisture to germinate.",
            "mode_of_action": "Alter leaf surface pH and create an antagonistic microbial shield.",
            "organic_weapon": "Sour Buttermilk (Lactic Acid Bacteria) spray.",
            "preparation": "Ferment buttermilk for 3 days in a copper vessel. Dilute 1:10."
        }
    }
    
    pest_key = pest_or_disease.lower().replace(" ", "_")
    return biology_map.get(pest_key, {
        "vulnerability": "Microbial imbalance in soil.",
        "organic_weapon": "Jivamrut application."
    })

def gate_2_reasoning_auditor(prescription):
    """
    Gemini 1.5 Pro signs off on the final output to ensure zero synthetic slip-ups.
    """
    prescription_text = str(prescription).lower()
    for chemical in WHO_CLASS_I_II_CHEMICALS:
        if chemical in prescription_text:
            return False # Security Validation Failed!
            
    # [Simulated Gemini Sign-off]
    return True

def gate_3_molecular_specialist(organic_weapon):
    """
    Validates if the generated natural twin has a synthetic signature disguised as organic.
    """
    if "synthetic" in organic_weapon.lower() or "artificial" in organic_weapon.lower():
        return False
    return True

def run_purification_siphon(raw_database_entries):
    print("==================================================")
    print("🔥 JAYEONE OS: SOVEREIGN PURIFICATION SIPHON 🔥")
    print("==================================================\n")
    
    pure_vault = []
    
    for entry in raw_database_entries:
        text = entry["text"]
        target = entry["target"]
        
        print(f"📄 Analyzing Document ID: {entry['id']}")
        
        # GATE 1
        lexical_result = gate_1_lexical_scan(text)
        
        if lexical_result["status"] == "BURN":
            print(f"  ❌ {lexical_result['reason']} - BURNING SOURCE DOCUMENT.")
            
            # Initiate "Biology-Up" Reverse Engineering
            bio_prescription = ai_extract_vulnerability(target)
            
            # GATE 2
            is_verified = gate_2_reasoning_auditor(bio_prescription)
            if not is_verified:
                print("  🚨 FATAL: Generated prescription failed reasoning audit. Dropping completely.")
                continue
                
            # GATE 3
            is_molecular_safe = gate_3_molecular_specialist(bio_prescription["organic_weapon"])
            if not is_molecular_safe:
                print("  🚨 FATAL: Pseudo-organic synthetic detected. Dropping completely.")
                continue
                
            print("  ✅ 3-Gate Verification Passed. Newly Synthesized Pure Knowledge secured.")
            pure_vault.append({
                "origin_id": entry['id'],
                "prescription": bio_prescription,
                "status": "PURIFIED"
            })
            
        else:
            print("  ✅ Source Document Clean. Adding directly to Vault.")
            pure_vault.append({
                "origin_id": entry['id'],
                "prescription": text,
                "status": "PASS-THROUGH"
            })
            
        print("-" * 50)
            
    print(f"\n🏁 SIPHON COMPLETE. Recovered {len(pure_vault)} purified records for the Jayeone Knowledge Base.")
    return pure_vault

if __name__ == "__main__":
    # Mock Database of incoming scrape data (e.g. from PlantVillage)
    mock_plantvillage_data = [
        {
            "id": "PV_1001",
            "target": "Aphids",
            "text": "For severe aphid infestations on tomatoes, the standard global protocol recommends applying 5ml of Imidacloprid per liter of water."
        },
        {
            "id": "PV_2022",
            "target": "fruiting",
            "text": "Traditional Vrikshayurveda recommends applying wood ash around the base of the plant to encourage fruiting."
        }
    ]
    
    run_purification_siphon(mock_plantvillage_data)
