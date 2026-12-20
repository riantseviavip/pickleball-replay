"""Optional macOS helper. Stream one frame at a time, without saving video files."""
import base64
import json
import os
from pathlib import Path
import select
import subprocess
import sys
from threading import Lock

SOURCE = Path(__file__).resolve().parent / "native/Poses.swift"


class Vision:
    def __init__(self):
        self.process = None
        self.lock = Lock()
        self.available = sys.platform == "darwin" and SOURCE.is_file() and (
            Path("/Library/Developer/CommandLineTools/usr/bin/swift").exists()
            or Path("/Applications/Xcode.app").exists()
        )

    def close(self):
        child, self.process = self.process, None
        if child is not None:
            if child.poll() is None:
                child.kill()
            child.wait()
            child.stdin.close()
            child.stdout.close()

    def detect(self, jpeg):
        if not self.available or not jpeg.startswith(b"\xff\xd8"):
            raise ValueError("JPEG required")
        with self.lock:
            try:
                if self.process is None:
                    self.process = subprocess.Popen(
                        ["/usr/bin/xcrun", "swift", str(SOURCE)],
                        stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                        env={k: v for k, v in os.environ.items() if k != "OPENAI_API_KEY"},
                    )
                child = self.process
                child.stdin.write(base64.b64encode(jpeg) + b"\n")
                child.stdin.flush()
                if not select.select([child.stdout], [], [], 60)[0]:
                    raise TimeoutError
                result = json.loads(child.stdout.readline())
                if not isinstance(result, list):
                    raise ValueError("Vision could not read frame")
                return result
            except (OSError, ValueError):
                self.close()
                raise
