"""Runs while the worker image is built: the model files at fixed revisions, where the SDK looks for them offline."""
from pathlib import Path

from huggingface_hub import snapshot_download

MODELS = {
    "pnnbao-ump/VieNeu-TTS-v3-Turbo": ("b5daee790bf7f94da74232259b4d8388dd2b80a7",
                                       ["config.json", "denoiser.onnx", "speaker_encoder.onnx", "onnx_update/*"]),
    "OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX": ("ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae", None),
}
for repo, (revision, files) in MODELS.items():
    folder = Path(snapshot_download(repo, revision=revision, allow_patterns=files))
    # The SDK always asks for "main"; this makes that name mean the revision above.
    main = folder.parents[1] / "refs" / "main"
    main.parent.mkdir(exist_ok=True)
    main.write_text(revision)
