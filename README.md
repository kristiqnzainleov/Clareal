<p align="center"><img src="ui/icon.svg" width="128" alt="Clareal"></p>

# Clareal 12B v3

A local code tutor based on Gemma 4 12B IT. Explore code through linked explanations, flowcharts, worked examples and analogies.

## Run locally on macOS

Allow 16 GB of free disk space during setup. Use Python 3.9 or newer, Homebrew and a GitHub account with access to this private repository.

```bash
brew install llama.cpp gh
gh auth login  # skip if already signed in
gh repo clone kristiqnzainleov/Clareal
cd Clareal
bash download.sh
python3 app.py
```

Open [Clareal](http://127.0.0.1:8898). Keep the terminal open while using the app. The local model server uses port 8899.

## Model files

[Release v3](https://github.com/kristiqnzainleov/Clareal/releases/tag/v3) contains the LoRA fine-tuned Q4_K_M model in eight ordered parts and a separate BF16 vision projector. The download script joins the parts, checks both SHA-256 hashes against this repository and installs them under `model/`.

Based on [Gemma 4 12B IT](https://huggingface.co/google/gemma-4-12B-it), with the [GGUF vision projector](https://huggingface.co/ggml-org/gemma-4-12B-it-GGUF). See licenses/ for Apache 2.0 and the font licenses for Sofia Sans and JetBrains Mono.

Clareal can misread control flow or give incorrect quiz answers. Verify explanations with tests before relying on them.
