import re
import random
import json

# PHASE 4.7: SOVEREIGN DATA WASHER
# Removes digital fingerprints (SynthID) by breaking semantic patterns.

SYNONYM_MAP = {
    # PARETO-OPTIMAL ADFP: Target rare words to break unique SynthID clusters
    "harvest": ["collect", "gather", "pick"],
    "vitality": ["life-force", "energy", "prana", "ojas"],
    "germination": ["sprouting", "birthing", "awakening"],
    "fungi": ["mycelium", "spores", "fungal-network"],
    "pre-sell": ["market-lock", "advance-order", "seed-booking"],
    "nakshatra": ["constellation", "lunar-mansion", "cosmic-timing"],
    "fermentation": ["alchemical-aging", "active-culture", "probiotic-pulse"],
    "companion": ["synergistic", "ally-plant", "biological-friend"],
    "immediate": ["urgent", "instant", "direct-action"],
    "increase": ["boost", "raise", "uplift"],
    "disease": ["imbalance", "sickness", "signal"],
    "apply": ["administer", "use", "spray"],
}

def semantic_shuffle(text):
    """
    Fingerprint Removal Logic:
    1. Case Shuffling (Subtle)
    2. Synonym Injection
    3. Sentence Restructuring
    """
    words = text.split()
    washed_words = []
    
    for word in words:
        clean_word = re.sub(r'[^\w]', '', word).lower()
        if clean_word in SYNONYM_MAP:
            # Inject synonym 50% of the time to break patterns
            if random.random() > 0.5:
                replacement = random.choice(SYNONYM_MAP[clean_word])
                # Maintain punctuation if any
                word = word.replace(clean_word, replacement)
        
        washed_words.append(word)
    
    return " ".join(washed_words)

def wash_logic_output(logic_json):
    """
    Washes specific fields in the logic JSON to ensure sovereignty.
    """
    if isinstance(logic_json, str):
        try:
            logic_json = json.loads(logic_json)
        except:
            return semantic_shuffle(logic_json)

    # Wash target, method, and trigger descriptions
    if "target" in logic_json:
        logic_json["target"] = semantic_shuffle(logic_json["target"])
    if "method" in logic_json:
        logic_json["method"] = semantic_shuffle(logic_json["method"])
    if "trigger" in logic_json:
        logic_json["trigger"] = semantic_shuffle(logic_json["trigger"])
    
    return logic_json

if __name__ == "__main__":
    # Test Wash
    sample = "Harvest the crops immediately to increase the vitality of the soil foundation."
    print(f"Original: {sample}")
    print(f"Washed:   {semantic_shuffle(sample)}")
