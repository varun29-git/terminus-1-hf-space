"""Hugging Face Space demo for Terminus 1.

Deploy as a Gradio Space with a GPU. The model is loaded once at startup
and reused across requests.
"""
import gradio as gr
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL_ID = "compactintelligence-ai/Terminus-1"

tok = AutoTokenizer.from_pretrained(MODEL_ID, trust_remote_code=True)
model = AutoModelForCausalLM.from_pretrained(
    MODEL_ID, trust_remote_code=True, dtype=torch.bfloat16, device_map="auto")
model.eval()


def chat(message, history, thinking):
    messages = [{"role": "user", "content": message}]
    prompt = tok.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True,
        enable_thinking=bool(thinking))
    inputs = tok(prompt, return_tensors="pt").to(model.device)
    with torch.no_grad():
        out = model.generate(
            **inputs, max_new_tokens=1024 if thinking else 256,
            do_sample=False, temperature=None, top_p=None)
    text = tok.decode(out[0][inputs["input_ids"].shape[1]:], skip_special_tokens=True)
    return text.strip()


demo = gr.ChatInterface(
    chat,
    additional_inputs=[gr.Checkbox(label="Thinking mode", value=False)],
    title="Terminus 1",
    description=(
        "1.7B dense multilingual model for English and eight Indic languages, "
        "developed by Compact Intelligence."
    ),
    examples=[
        "Who are you?",
        "आप कौन हैं?",
        "Explain photosynthesis in one paragraph.",
        "Solve: 3x + 7 = 22.",
    ],
)

if __name__ == "__main__":
    demo.launch()
