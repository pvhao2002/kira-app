import pytest
from fastapi.testclient import TestClient

from fakes import FakeHub
from kira_tts.app import create_app
from kira_tts.pictures import Pictures
from kira_tts.publisher import PicturePublisher, Publisher, VideoMaker, VideoPublisher
from kira_tts.store import Store
from kira_tts.videos import Videos
from test_store import Clock

PASSWORD = "mật khẩu của chủ"
KEYS = {"kira-24gb": "k" * 40, "Kira VPS": "v" * 40}


class Site:
    """The whole server with a fake hub, and a browser and a worker talking to it."""

    def __init__(self, tmp_path):
        self.clock, self.hub = Clock(), FakeHub()
        self.store = Store(tmp_path / "tts.db", self.clock)
        self.publisher = Publisher(self.store, self.hub, tmp_path)
        self.pictures = Pictures(tmp_path / "pictures.db", self.clock)
        self.picture_publisher = PicturePublisher(self.pictures, self.hub, tmp_path)
        self.videos = Videos(tmp_path / "tts.db", self.clock)
        self.video_publisher = VideoPublisher(self.videos, self.hub, tmp_path)
        self.video_maker = VideoMaker(self.videos, self.video_publisher)
        self.app = create_app(self.store, self.pictures, self.videos, self.hub, self.publisher, self.picture_publisher,
                              self.video_publisher, KEYS, PASSWORD, self.clock)
        self.page = self.visitor()
        self.page.post("/api/login", json={"password": PASSWORD}).raise_for_status()
        self.worker = TestClient(self.app, headers={"Authorization": f"Bearer {KEYS['kira-24gb']}"})

    def visitor(self):
        """A browser that has not signed in. https, because the cookie is only sent there."""
        return TestClient(self.app, base_url="https://testserver", headers={"X-Kira-Tts": "1"}, follow_redirects=False)

    def create(self, text="Xin chào.", voice="Mai Anh", **more):
        return self.page.post("/api/jobs", json={"text": text, "voice": voice, **more})

    def jobs(self):
        return self.page.get("/api/jobs").json()["items"]


@pytest.fixture
def site(tmp_path):
    return Site(tmp_path)
