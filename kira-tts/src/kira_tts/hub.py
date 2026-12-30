"""The private Hugging Face dataset. The only module that holds the token."""
from pathlib import Path

import httpx
from huggingface_hub import CommitOperationAdd, CommitOperationDelete, HfApi, set_client_factory
from huggingface_hub.errors import HfHubHTTPError
from huggingface_hub.utils._http import default_client_factory

REFUSED = "Hugging Face không nhận token hoặc không thấy kho."
AWAY = "Hugging Face đang lỗi."


class HubError(Exception):
    def __init__(self, message: str, permanent: bool):
        super().__init__(message)
        self.permanent = permanent


def _client_that_gives_up():
    # The library waits for ever by default, and one silent connection would stop the background round for good.
    # Uploads go through this client too: the image sets HF_HUB_DISABLE_XET, whose own client cannot be limited here.
    client = default_client_factory()
    client.timeout = 60
    return client


class HuggingFaceHub:
    def __init__(self, repo: str, token: str):
        set_client_factory(_client_that_gives_up)
        self._repo = repo
        self._api = HfApi(token=token)
        self._http = httpx.Client(headers={"Authorization": f"Bearer {token}"}, timeout=20)

    def push(self, files: dict[str, Path | bytes], message: str) -> None:
        self._commit([CommitOperationAdd(path, content if isinstance(content, bytes) else str(content))
                      for path, content in files.items()], message)

    def delete(self, paths: list[str]) -> None:
        there = self._call(lambda: self._api.get_paths_info(self._repo, paths, repo_type="dataset"))
        if there:
            self._commit([CommitOperationDelete(f.path) for f in there], "Remove audio")

    def link(self, path: str, download: bool) -> str:
        """A temporary address the browser may open without the token."""
        try:
            answer = self._http.head(f"https://huggingface.co/datasets/{self._repo}/resolve/main/{path}",
                                     params={"download": "true"} if download else None)
        except httpx.HTTPError as e:
            raise HubError(AWAY, permanent=False) from e
        if answer.status_code in (401, 403, 404):
            raise HubError(REFUSED, permanent=True)
        address = answer.headers.get("location", "")
        if not address.startswith("https://"):
            raise HubError(AWAY, permanent=False)
        return address

    def _commit(self, operations: list, message: str) -> None:
        self._call(lambda: self._api.create_commit(self._repo, operations, commit_message=message, repo_type="dataset"))

    @staticmethod
    def _call(action):
        try:
            return action()
        except HfHubHTTPError as e:
            refused = getattr(e.response, "status_code", None) in (401, 403, 404)
            raise HubError(REFUSED if refused else AWAY, permanent=refused) from e
        except Exception as e:  # anything else must end up on the page too, not in an endless silent retry
            raise HubError(AWAY, permanent=False) from e
