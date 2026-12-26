"""Paths and model settings shared by the ML jobs."""

from functools import cache
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from fastembed import TextEmbedding

ML_DIR = Path(__file__).parent
MODELS_DIR = ML_DIR / "models"  # downloaded once, never committed

EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
EMBEDDING_DIM = 384

OLLAMA_BASE_URL = "http://127.0.0.1:11434"
OLLAMA_MODEL = "qwen3:4b"
OLLAMA_KEEP_ALIVE = "2m"  # frees its memory two minutes after the last question


@cache
def embedder() -> "TextEmbedding":
    """The search model from ml/models. It never goes online, so it also starts without internet."""
    from fastembed import TextEmbedding

    return TextEmbedding(model_name=EMBEDDING_MODEL, cache_dir=str(MODELS_DIR), local_files_only=True)
