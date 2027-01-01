"""The page Tạo video, from the files to the MP4 on Hugging Face."""
import os

import pytest

from fakes import tone
from kira_tts import publisher, video
from test_video import film, photo
from test_voices import add, clip  # noqa: F401

TEXT = "Chiếc máy này rất gọn và nhẹ. Giá chỉ có một trăm nghìn thôi!"


def send(site, content, piece=100_000):
    file_id = site.page.post("/api/uploads").json()["id"]
    for at in range(0, len(content), piece):
        assert site.page.put(f"/api/uploads/{file_id}?at={at}", content=content[at:at + piece]).status_code == 204
    return file_id


def ask(site, files, text=TEXT, voice="Mai Anh", **more):
    return site.page.post("/api/videos", json={"text": text, "voice": voice, "files": files, **more})


@pytest.fixture(autouse=True)
def small_videos(monkeypatch):
    """test_video.py makes one of the real size."""
    monkeypatch.setattr(video, "WIDTH", 270)
    monkeypatch.setattr(video, "HEIGHT", 480)


@pytest.fixture
def picture(tmp_path):
    return photo(tmp_path / "photo").read_bytes()


def videos(site):
    return site.page.get("/api/videos").json()["items"]


def read_all(site, tmp_path):
    sound = tone(tmp_path / "sound", seconds=0.5).read_bytes()
    while (claim := site.worker.post("/worker/claim")).status_code == 200:
        site.worker.put(f"/worker/segments/{claim.json()['segment_id']}/audio", content=sound)


def test_from_files_to_a_video(site, tmp_path, picture):
    answer = ask(site, [send(site, picture), send(site, film(tmp_path / "x.mp4").read_bytes(), 100_000)])
    assert answer.status_code == 201
    video_id = answer.json()["id"]
    assert site.jobs() == [] and [v["state"] for v in videos(site)] == ["waiting"]
    read_all(site, tmp_path)
    assert videos(site)[0]["state"] == "rendering" and videos(site)[0]["total"] == 2
    site.publisher.tick()
    assert site.hub.files == {}, "the audio of a video is not pushed as an audio"
    site.video_publisher.tick()
    assert site.hub.files == {}, "not before it is rendered"
    site.video_maker.tick()
    assert videos(site)[0]["state"] == "pushing" and videos(site)[0]["seconds"] > 1
    site.video_publisher.tick()
    assert videos(site)[0]["state"] == "done"
    path = next(p for p in site.hub.files if p.endswith(".mp4"))
    assert path.startswith("video/") and site.hub.files[path][4:8] == b"ftyp" and path[:-3] + "txt" in site.hub.files
    assert site.page.get(f"/api/videos/{video_id}/file?download=1").json()["url"].endswith("download=1")
    assert site.page.get(f"/api/videos/{video_id}/preview").content[:2] == b"\xff\xd8"
    assert not (tmp_path / "jobs" / video_id).exists()
    assert site.page.delete(f"/api/videos/{video_id}").status_code == 204
    site.video_publisher.tick()
    assert videos(site) == [] and site.hub.files == {} and site.page.get(f"/api/videos/{video_id}/preview").status_code == 404


def test_what_is_refused(site, picture, tmp_path):
    good = send(site, picture)
    for files, text, word in [([], TEXT, "hợp lệ"), ([good] * 2, TEXT, "hai lần"), (["0" * 16], TEXT, "File thứ 1"), ([good], "  ", "chữ"),
                              (["../../tts.db"], TEXT, "hợp lệ"), ([good], "a " * 1001, "2.000"),
                              ([good, send(site, b"not a picture")], TEXT, "File thứ 2")]:
        answer = ask(site, files, text)
        assert answer.status_code == 422 and word in answer.json()["message"], (answer.json(), word)
    assert ask(site, [good], voice="Không có").status_code == 422
    assert ask(site, [good]).status_code == 201, "a refusal leaves the files for the next try"
    assert ask(site, [good]).status_code == 422, "and then they belong to that video"


def test_a_piece_may_come_twice_but_none_may_be_missing(site, tmp_path):
    file_id = site.page.post("/api/uploads").json()["id"]
    put = lambda at, content: site.page.put(f"/api/uploads/{file_id}?at={at}", content=content).status_code  # noqa: E731
    assert [put(0, b"abc"), put(3, b"def"), put(3, b"def"), put(9, b"x")] == [204, 204, 204, 409]
    assert (tmp_path / "uploads" / file_id).read_bytes() == b"abcdef"
    assert put(200 * 2**20, b"x") in (409, 413)
    assert site.page.put("/api/uploads/0000000000000000?at=0", content=b"x").status_code == 404
    assert site.page.put("/api/uploads/..%2Ftts.db?at=0", content=b"x").status_code in (404, 405, 422)


def test_files_nobody_used_go_after_a_day(site, picture, tmp_path):
    old = send(site, picture)
    os.utime(tmp_path / "uploads" / old, (site.clock.now - 90_000,) * 2)
    new = send(site, picture)
    assert [p.name for p in (tmp_path / "uploads").iterdir()] == [new]


def test_a_video_that_fails_says_so_and_can_be_tried_again(site, picture, tmp_path, monkeypatch):
    video_id = ask(site, [send(site, picture)]).json()["id"]
    read_all(site, tmp_path)
    real = publisher.render

    def broken(*_):
        raise publisher.Broken("hết bộ nhớ")
    monkeypatch.setattr(publisher, "render", broken)
    site.video_maker.tick()
    assert videos(site)[0]["state"] == "error" and "hết bộ nhớ" in videos(site)[0]["error"]
    monkeypatch.setattr(publisher, "render", real)
    assert site.page.post(f"/api/videos/{video_id}/retry").status_code == 204
    site.video_maker.tick()
    assert videos(site)[0]["state"] == "pushing"


def test_deleted_while_it_is_rendered(site, picture, tmp_path, monkeypatch):
    video_id = ask(site, [send(site, picture)]).json()["id"]
    read_all(site, tmp_path)

    def slow(media, parts, out, on_scene):
        site.page.delete(f"/api/videos/{video_id}")
        site.video_publisher.tick()
        out.parent.mkdir(exist_ok=True)
        out.write_bytes(b"late")
        return 1.0
    monkeypatch.setattr(publisher, "render", slow)
    site.video_maker.tick()
    assert videos(site) == [] and not (tmp_path / "jobs" / video_id).exists()
    assert list((tmp_path / "video-previews").iterdir()) == []


def test_lost_audio_is_read_again(site, picture, tmp_path):
    video_id = ask(site, [send(site, picture)]).json()["id"]
    read_all(site, tmp_path)
    (tmp_path / "jobs" / video_id / "0001.flac").write_bytes(b"")
    site.video_maker.tick()
    assert videos(site)[0]["state"] == "reading"
    read_all(site, tmp_path)
    site.video_maker.tick()
    assert videos(site)[0]["state"] == "pushing"


def test_an_own_voice_in_a_video(site, picture, clip):  # noqa: F811
    voice = add(site, clip()).json()["id"]
    assert ask(site, [send(site, picture)], voice="", clip=voice).status_code == 201
    assert site.worker.post("/worker/claim").status_code == 204
    assert site.worker.post("/worker/claim?clips=1").json()["clip"] == voice
    assert site.page.delete(f"/api/voices/{voice}").status_code == 409


def test_another_site_cannot_ask_for_one(site):
    page = site.page
    del page.headers["X-Kira-Tts"]
    assert [page.post("/api/uploads").status_code, page.put("/api/uploads/0000000000000000?at=0", content=b"x").status_code,
            page.post("/api/videos", json={}).status_code, page.delete("/api/videos/x").status_code] == [403] * 4
