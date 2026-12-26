"""Download the AI models once, while there is internet. Afterwards everything works offline.

    python -m scripts.download_ai_models

Ollama must be installed and running: https://ollama.com/download
"""

import json
import sys

import httpx
from fastembed import TextEmbedding

from ml.config import EMBEDDING_MODEL, MODELS_DIR, OLLAMA_BASE_URL, OLLAMA_MODEL


def main() -> None:
    print(f"{EMBEDDING_MODEL} -> {MODELS_DIR}")
    TextEmbedding(model_name=EMBEDDING_MODEL, cache_dir=str(MODELS_DIR))

    print(f"{OLLAMA_MODEL} -> Ollama")
    try:
        with httpx.stream("POST", f"{OLLAMA_BASE_URL}/api/pull", json={"model": OLLAMA_MODEL}, timeout=None) as reply:
            reply.raise_for_status()
            for line in reply.iter_lines():
                if error := json.loads(line).get("error"):
                    sys.exit(f"Ollama: {error}")
    except httpx.ConnectError:
        sys.exit("Ollama is not running. Install or start it, then run this again.")
    print("Done. Both models are on this computer.")


if __name__ == "__main__":
    main()
