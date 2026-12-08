"""Git intelligence.

Read-only repository inspection through the Git CLI. Commands are always passed
as an argument list (never through a shell), have a timeout, and never mutate the
repository. Only metadata is returned: branch names, commit subjects, file
paths and line statistics. File contents are never read.
"""

from __future__ import annotations

import logging
import re
import shutil
import subprocess
from datetime import datetime, timezone
from pathlib import Path

from ..config import get_settings

logger = logging.getLogger("relay.git")

FIELD = "\x1f"
RECORD = "\x1e"
MAX_FILES = 400
SHORTSTAT_RE = re.compile(
    r"(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?"
)

STATUS_LABELS = {
    "M": "Modified",
    "A": "Added",
    "D": "Deleted",
    "R": "Renamed",
    "C": "Copied",
    "U": "Conflicted",
    "T": "Type changed",
    "?": "Untracked",
    "!": "Ignored",
}


class GitUnavailable(RuntimeError):
    pass


def git_available() -> bool:
    return shutil.which("git") is not None


def run_git(repo_path: str | Path, args: list[str], timeout: float | None = None) -> tuple[int, str, str]:
    if not git_available():
        raise GitUnavailable("Git is not installed or not on PATH")
    settings = get_settings()
    cmd = ["git", "-C", str(repo_path), *args]
    try:
        completed = subprocess.run(  # noqa: S603 - fixed binary, list args, no shell
            cmd,
            capture_output=True,
            timeout=timeout or settings.git_timeout_seconds,
            check=False,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=_git_env(),
        )
    except subprocess.TimeoutExpired as exc:
        raise TimeoutError("Git command timed out") from exc
    return completed.returncode, completed.stdout, completed.stderr


def _git_env() -> dict[str, str]:
    """Prevent Git from prompting or paging when invoked by the server."""
    import os

    env = {**os.environ}
    env.update(
        {
            "GIT_TERMINAL_PROMPT": "0",
            "GIT_PAGER": "cat",
            "GIT_OPTIONAL_LOCKS": "0",
            "LC_ALL": "C.UTF-8",
        }
    )
    env.pop("GIT_DIR", None)
    env.pop("GIT_WORK_TREE", None)
    return env


def _short_error(stderr: str) -> str:
    text = (stderr or "").strip().splitlines()
    return text[0][:300] if text else "unknown Git error"


def _parse_shortstat(text: str) -> dict:
    match = SHORTSTAT_RE.search(text)
    if not match:
        return {"files_changed": 0, "insertions": 0, "deletions": 0}
    return {
        "files_changed": int(match.group(1)),
        "insertions": int(match.group(2) or 0),
        "deletions": int(match.group(3) or 0),
    }


def _status_entry(code: str, path: str) -> dict:
    index = code[0]
    worktree = code[1]
    if code == "??":
        state = "Untracked"
    elif "U" in code or code in {"AA", "DD"}:
        state = "Conflicted"
    else:
        state = STATUS_LABELS.get(worktree if worktree != " " else index, "Modified")
    return {
        "path": path,
        "index": index,
        "worktree": worktree,
        "state": state,
        "staged": index not in {" ", "?"},
        "unstaged": worktree not in {" ", "?"},
        "untracked": code == "??",
    }


def parse_status(output: str) -> list[dict]:
    entries: list[dict] = []
    for line in output.splitlines():
        if len(line) < 4:
            continue
        code = line[:2]
        path = line[3:]
        if " -> " in path:
            path = path.split(" -> ", 1)[1]
        path = path.strip().strip('"')
        if not path:
            continue
        entries.append(_status_entry(code, path))
    return entries


def inspect_repository(raw_path: str) -> dict:
    """Return a metadata snapshot of a repository. Never raises for bad repos."""
    base = {
        "path": str(raw_path),
        "git_available": git_available(),
        "is_repo": False,
        "error": None,
        "branch": None,
        "head": None,
        "detached": False,
        "empty_repo": False,
        "commits": [],
        "files": [],
        "files_truncated": False,
        "counts": {"staged": 0, "unstaged": 0, "untracked": 0, "conflicted": 0, "total": 0},
        "diffstat": {"files_changed": 0, "insertions": 0, "deletions": 0},
        "upstream": None,
        "ahead": None,
        "behind": None,
        "dirty": False,
        "inspected_at": datetime.now(timezone.utc).isoformat(),
    }

    path = Path(raw_path)
    if not path.exists() or not path.is_dir():
        base["error"] = "Repository path is missing or is not a directory"
        return base
    if not git_available():
        base["error"] = "Git is not installed or not available on PATH"
        return base

    try:
        code, out, err = run_git(path, ["rev-parse", "--is-inside-work-tree"])
        if code != 0 or out.strip() != "true":
            base["error"] = "Path is not a Git repository"
            return base
        base["is_repo"] = True

        code, out, _ = run_git(path, ["symbolic-ref", "--short", "HEAD"])
        if code == 0:
            base["branch"] = out.strip() or None
        if not base["branch"]:
            code, out, _ = run_git(path, ["rev-parse", "--short", "HEAD"])
            if code == 0:
                base["head"] = out.strip()
                base["detached"] = True
            else:
                base["empty_repo"] = True

        code, out, _ = run_git(path, ["rev-parse", "HEAD"])
        has_head = code == 0 and out.strip() != ""
        if has_head:
            base["head"] = out.strip()

        settings = get_settings()
        if has_head:
            fmt = f"%H{FIELD}%h{FIELD}%an{FIELD}%aI{FIELD}%s{RECORD}"
            code, out, _ = run_git(
                path, ["log", f"-n{settings.git_max_commits}", f"--pretty=format:{fmt}"]
            )
            if code == 0:
                commits = []
                for record in out.split(RECORD):
                    record = record.strip()
                    if not record:
                        continue
                    parts = record.split(FIELD)
                    if len(parts) < 5:
                        continue
                    commits.append(
                        {
                            "hash": parts[0],
                            "short_hash": parts[1],
                            "author": parts[2],
                            "date": parts[3],
                            "subject": parts[4],
                        }
                    )
                base["commits"] = commits

        code, out, _ = run_git(path, ["status", "--porcelain=v1"])
        if code == 0:
            entries = parse_status(out)
            base["files"] = entries[:MAX_FILES]
            base["files_truncated"] = len(entries) > MAX_FILES
            counts = base["counts"]
            counts["total"] = len(entries)
            for entry in entries:
                if entry["untracked"]:
                    counts["untracked"] += 1
                elif entry["state"] == "Conflicted":
                    counts["conflicted"] += 1
                else:
                    if entry["staged"]:
                        counts["staged"] += 1
                    if entry["unstaged"]:
                        counts["unstaged"] += 1
            base["dirty"] = bool(entries)

        if has_head:
            code, out, _ = run_git(path, ["diff", "HEAD", "--shortstat"])
            if code == 0:
                base["diffstat"] = _parse_shortstat(out)
        else:
            stats = {"files_changed": 0, "insertions": 0, "deletions": 0}
            for extra in (["diff", "--shortstat"], ["diff", "--cached", "--shortstat"]):
                code, out, _ = run_git(path, extra)
                if code == 0:
                    parsed = _parse_shortstat(out)
                    stats["files_changed"] = max(stats["files_changed"], parsed["files_changed"])
                    stats["insertions"] += parsed["insertions"]
                    stats["deletions"] += parsed["deletions"]
            base["diffstat"] = stats

        code, out, _ = run_git(path, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
        if code == 0 and out.strip():
            base["upstream"] = out.strip()
            code, out, _ = run_git(path, ["rev-list", "--left-right", "--count", "@{u}...HEAD"])
            if code == 0:
                parts = out.split()
                if len(parts) == 2:
                    base["behind"] = int(parts[0])
                    base["ahead"] = int(parts[1])
    except (TimeoutError, GitUnavailable, OSError, ValueError) as exc:
        base["error"] = str(exc)
        logger.warning("git inspection failed for %s: %s", raw_path, exc)
    return base


def changed_paths(repo_path: str) -> list[str]:
    """File paths from the working tree state, used to enrich sessions."""
    snapshot = inspect_repository(repo_path)
    return [entry["path"] for entry in snapshot.get("files", [])]
