"""
CPU int8 Whisper transcription with serialized inference.
"""
from pathlib import Path
import logging
import asyncio
from threading import Lock
from app.config import settings

logger = logging.getLogger(__name__)

class Transcript(str):
    """A plain transcript string with segment bounds for consumers that need them."""
    def __new__(cls, text, segments):
        instance = super().__new__(cls, text)
        instance.segments = segments
        return instance


class TranscriptionService:
    def __init__(self, model_size: str = None):
        """
        Initialize the transcription service with a specified Whisper model.
        
        Args:
            model_size: Size of the Whisper model to use (tiny, base, small, medium, large)
        """
        self.model_size = model_size or settings.whisper_model
        self.model = None
        self._inference_lock = Lock()

    def _load_model(self):
        """Lazy load the Whisper model only when needed."""
        if self.model is None:
            # CTranslate2 int8 avoids the PyTorch weight-loading memory spike.
            # Never retry with a larger model after a load failure.
            logger.info("Loading CPU int8 Whisper model: %s", self.model_size)
            from faster_whisper import WhisperModel
            self.model = WhisperModel(
                self.model_size, device="cpu", compute_type="int8",
                cpu_threads=1, num_workers=1,
            )
            logger.info("Whisper model loaded successfully")

    def _transcribe_file(self, path: str):
        # Consume the lazy segment iterator inside the lock and background thread.
        # This keeps inference serialized and the API event loop responsive.
        with self._inference_lock:
            self._load_model()
            segments, _ = self.model.transcribe(path, beam_size=1)
            parts, bounds = [], []
            offset = 0
            for segment in segments:
                text = segment.text.strip()
                if not text:
                    continue
                start, end = round(segment.start * 1000), round(segment.end * 1000)
                if 0 <= start < end:
                    bounds.append([offset, offset + len(text), start, end])
                parts.append(text)
                offset += len(text) + 1
            return {"text": " ".join(parts), "segments": bounds}

    async def transcribe(self, audio_path: Path) -> str:
        """
        Transcribe an audio file using the loaded Whisper model.
        
        Args:
            audio_path: Path to the audio file to transcribe
            
        Returns:
            Transcribed text
        """
        try:
            logger.info(f"Transcribing audio file: {audio_path}")
            result = await asyncio.to_thread(self._transcribe_file, str(audio_path))
            transcript = result["text"].strip()
            logger.info(f"Transcription completed: {len(transcript)} characters")
            
            # Handle empty or very short transcriptions
            if not transcript or len(transcript) < 3:
                logger.warning(f"Transcription result too short or empty: '{transcript}'")
                return "No speech detected in audio file."
            
            return Transcript(transcript, result["segments"])
        except Exception as e:
            logger.error(f"Transcription failed: {e}")
            raise Exception(f"Transcription failed: {str(e)}")

    async def transcribe_chunk(self, audio_bytes: bytes) -> str:
        """
        Transcribe a chunk of audio bytes using Whisper.
        For demonstration, treat each chunk as a complete short audio segment.
        TODO: Implement buffering and proper streaming for real-time transcription.
        Args:
            audio_bytes: Raw audio bytes (e.g., PCM or WAV)
        Returns:
            Transcribed text for the chunk
        """
        try:
            import tempfile
            with tempfile.NamedTemporaryFile(suffix='.wav', delete=True) as tmp:
                tmp.write(audio_bytes)
                tmp.flush()
                result = await asyncio.to_thread(self._transcribe_file, tmp.name)
                return result["text"]
        except Exception as e:
            logger.error(f"Chunk transcription failed: {e}")
            raise Exception(f"Chunk transcription failed: {str(e)}")

# Singleton instance
transcription_service = TranscriptionService()
