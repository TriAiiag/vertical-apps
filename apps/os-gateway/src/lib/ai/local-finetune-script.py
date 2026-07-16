"""
PHASE 4.5.7: LOCAL DISTILLATION SCRIPT
Fine-tunes DeepSeek-R1-Distill-Qwen-1.5B on Jayeone Ecological Data.
"""

import os
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer, TrainingArguments, Trainer
from datasets import Dataset

# 1. SETUP MODEL & TOKENIZER
MODEL_ID = "deepseek-ai/DeepSeek-R1-Distill-Qwen-1.5B"
tokenizer = AutoTokenizer.from_pretrained(MODEL_ID)
model = AutoModelForCausalLM.from_pretrained(MODEL_ID, torch_dtype=torch.float16, device_map="auto")

# 2. LOAD GEMINI-LABELED ARCHIVE (PHASE 4.5.8: MASTER SURGEON)
def load_jayeone_training_data():
    return [
        {
            "prompt": "Identify species and signals in this frame. Include reasoning.",
            "completion": "Species: Tomato; Signal: Black Spot; Reasoning: Circular black spots with yellow halos on lower leaves suggest fungal splash. Focus on the centralized unhealthy signal while ignoring background healthy marigolds.",
            "is_golden_truth": True # Founder's 10-year legacy data
        },
        # ... 5,000+ total samples including reasoning
    ]

data = load_jayeone_training_data()
dataset = Dataset.from_list(data)

# 3. TOKENIZATION & WEIGHTING
def tokenize_function(examples):
    inputs = tokenizer(examples["prompt"], padding="max_length", truncation=True, max_length=512)
    with tokenizer.as_target_tokenizer():
        labels = tokenizer(examples["completion"], padding="max_length", truncation=True, max_length=256)

    inputs["labels"] = labels["input_ids"]
    # Phase 4.5.8: Master-Verified Lock (2x weight for Golden Truth)
    inputs["weight"] = [2.0 if gt else 1.0 for gt in examples["is_golden_truth"]]
    return inputs

tokenized_datasets = dataset.map(tokenize_function, batched=True)

# 4. TRAINING ARGUMENTS
training_args = TrainingArguments(
    output_dir="./jayeone-student-v2",
    per_device_train_batch_size=4,
    num_train_epochs=3,
    learning_rate=2e-5,
    fp16=True,
    save_strategy="epoch",
)

# 5. EXECUTE FINE-TUNING
trainer = Trainer(
    model=model,
    args=training_args,
    train_dataset=tokenized_datasets,
)

print("Starting Local Distillation Sprint...")
trainer.train()

# 6. EXPORT WEIGHTS
model.save_pretrained("./jayeone-student-final")
tokenizer.save_pretrained("./jayeone-student-final")
print("Sprint complete. Model exported to ./jayeone-student-final")
