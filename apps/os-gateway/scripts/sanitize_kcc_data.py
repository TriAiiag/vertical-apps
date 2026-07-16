import os
import json
import time

# Mock Gemini client setup (replace with actual 'import google.generativeai as genai' in prod)
class MockGemini:
    def generate_content(self, prompt):
        # In production this would hit the Gemini API model
        return "Apply a mixture of Neem oil (10,000 ppm) at 3ml per liter of water and sour buttermilk spray to control pests naturally, as prescribed by ZBNF."

TOXIC_KEYWORDS = [
    "urea", "dap", "pesticide", "roundup", "glyphosate", 
    "monocrotophos", "endosulfan", "chlorpyrifos", "fungicide",
    "npk", "herbicide", "insecticide"
]

def detect_toxic_advice(transcript: str) -> bool:
    """Flags if the transcript contains chemical or toxic agricultural advice."""
    lower_transcript = transcript.lower()
    return any(keyword in lower_transcript for keyword in TOXIC_KEYWORDS)

def ask_gemini_for_natural_solution(problem_description: str) -> str:
    """Invokes the 'Alchemist' function via Gemini to generate ZBNF equivalents."""
    gemini = MockGemini()
    prompt = f"""
    You are an expert in Zero Budget Natural Farming (ZBNF) and Vrikshayurveda.
    The farmer has reported the following issue:
    "{problem_description}"
    
    Previous (toxic) advice suggested chemical intervention. 
    What is the ZBNF or Vrikshayurveda equivalent for this specific issue? 
    Please provide only the natural prescription without mentioning the chemical alternative.
    """
    response = gemini.generate_content(prompt)
    return response

def process_kcc_record(record: dict) -> dict:
    """
    Processes a single KCC record.
    record expected format: {'problem': 'Leaf curling and yellowing', 'kcc_advice': 'Use Imidacloprid and Urea'}
    """
    problem = record.get('problem', '')
    kcc_advice = record.get('kcc_advice', '')
    
    if detect_toxic_advice(kcc_advice):
        print(f"[Alchemist Activated] Toxic advice detected for problem: '{problem}'")
        natural_solution = ask_gemini_for_natural_solution(problem)
        return {
            "original_problem": problem,
            "natural_solution": natural_solution,
            "source": "AIKosh KCC (Sanitized & ZBNF Transformed)",
            "timestamp": time.time()
        }
    else:
        # If no chemicals detected, retain the original advice
        print(f"[Safe Transcript] Retaining natural advice for problem: '{problem}'")
        return {
            "original_problem": problem,
            "natural_solution": kcc_advice,
            "source": "AIKosh KCC (Original)",
            "timestamp": time.time()
        }

def main():
    # Mock KCC Database/JSON feed 
    mock_kcc_data = [
        {"problem": "Heavy aphid infestation on spinach", "kcc_advice": "Spray Monocrotophos at 2ml/L immediately."},
        {"problem": "Poor growth in tomatoes", "kcc_advice": "Apply 50kg DAP and Urea per acre."},
        {"problem": "Weeds in the main field", "kcc_advice": "Manual weeding recommended, mulch heavily to suppress."}
    ]
    
    sovereign_dataset = []
    
    for record in mock_kcc_data:
        sanitized_record = process_kcc_record(record)
        sovereign_dataset.append(sanitized_record)
        
    # Output to sovereign dataset
    os.makedirs("output", exist_ok=True)
    out_path = "output/external_knowledge_kcc.json"
    
    with open(out_path, "w") as f:
        json.dump(sovereign_dataset, f, indent=4)
        
    print(f"\n[Success] Processed {len(mock_kcc_data)} KCC transcripts.")
    print(f"Sovereign Dataset exported to: {out_path}")

if __name__ == "__main__":
    main()
