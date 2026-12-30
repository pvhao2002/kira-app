import pytest
from fastapi.testclient import TestClient

from fakes import FakeHub
from kira_tts.app import create_app
from kira_tts.publisher import Publisher
from kira_tts.store import Store
from test_store import Clock

KEYS = {"kira-24gb": "k" * 40, "Kira VPS": "v" * 40}


class Site:
    """The whole server with a fake hub, and a browser and a worker talking to it."""

    def __init__(self, tmp_path):
        self.clock, self.hub = Clock(), FakeHub()
        self.store = Store(tmp_path / "tts.db", self.clock)
        self.publisher = Publisher(self.store, self.hub, tmp_path)
        self.app = create_app(self.store, self.hub, self.publisher, KEYS, self.clock)
        self.page = TestClient(self.app, headers={"X-Kira-Tts": "1"})
        self.worker = TestClient(self.app, headers={"Authorization": f"Bearer {KEYS['kira-24gb']}"})

    def create(self, text="Xin chào.", voice="Mai Anh", **more):
        return self.page.post("/api/jobs", json={"text": text, "voice": voice, **more})

    def jobs(self):
        return self.page.get("/api/jobs").json()["items"]


@pytest.fixture
def site(tmp_path):
    return Site(tmp_path)
