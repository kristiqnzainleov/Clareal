<p align="center"><img src="ui/icon.svg" width="128" alt="Clareal"></p>

# Clareal 12B v3

Clareal is a local AI tutor for reading code. Ask a question like **“Can this function save an order if payment fails?”** and follow the explanation back to the lines that decide the outcome.

Paste a snippet, attach a source file or share a screenshot. You can also attach two versions of a file to explore how a change affects behavior. Choose **English** (default) or **Bulgarian** and set your experience level from **Never programmed** to **Expert**.

[Run locally](#run-locally-on-macos) · [Download the model](https://github.com/kristiqnzainleov/Clareal/releases/tag/v3) · [Read the sample code](examples/checkout.ts)

## Try a lesson

Select **Explain sample code** to open a short TypeScript [checkout function](examples/checkout.ts). Start with this question: **When does the shop save an order?**

```ts
if (payment.status !== "ok") throw new PaymentError(payment.reason);
return saveOrder(user.id, cart.items, payment.id);
```

If the payment status is anything other than `"ok"`, the function throws an error. Execution stops before `saveOrder`. An empty cart takes a different path earlier in the function and returns `null` before payment even starts.

1. **Find the evidence.** Hover over an explanation to highlight the relevant lines, or hover over code to find its explanation. Click a line or sentence to open a detailed view with the code alongside it.
2. **Follow a branch.** Choose **Flowchart** to see where the empty cart, failed payment and successful payment paths diverge.
3. **Trace the total.** Click the line with `reduce` and choose **Values**. For two items at $10 each and one at $5, the running total should go from $0 to $20 to $25.
4. **Check your understanding.** Answer the multiple-choice question. A correct answer marks the relevant code in green. If you miss it, Clareal uses your choice to explain the concept from another angle.

## Six ways to explore the same code

Switch views in the main explanation or the detail window. Clareal generates each new view on demand, so the first visit can take a moment.

| View | What it shows |
| --- | --- |
| Explain | A focused explanation linked to the source lines |
| Simpler | A shorter explanation in everyday language |
| Steps | The order of operations with line references |
| Flowchart | A diagram of decisions and possible paths |
| Values | A worked example with changing variables and charts for numeric values |
| Analogy | A familiar situation mapped back to specific parts of the code |

## Run locally on macOS

Allow 16 GB of free disk space during setup. Use Python 3.9 or newer, Homebrew and GitHub CLI. The repository is public. The download script uses GitHub CLI, so sign in if prompted.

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

## How it works and where it can be wrong

The Python app serves the chat interface and sends requests to a local `llama-server` process. The model generates explanations, quiz questions and structured data that the browser draws as diagrams and charts. Once the model and dependencies are installed, you can study code offline.

- **Scope.** A lesson covers up to 120 lines at a time. For larger files, select the section you want to understand.
- **Examples.** Values are predictions made by the model. Clareal does not execute your snippet. Use a debugger or tests to verify actual behavior.
- **Accuracy.** Clareal can misread a condition, transcribe a screenshot incorrectly or mark the wrong quiz answer as correct. Check the original source when an explanation surprises you.
