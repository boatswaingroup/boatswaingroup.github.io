#!/usr/bin/env python3
"""Audit every remote branch for safe consolidation into the configured base.

This is intentionally audit-only. It does not merge, push, delete, or rewrite refs.
It reports ancestry, unique commits, changed paths, and whether Git can construct
a conflict-free merge tree. Human review and CI are required before any merge.
"""
from __future__ import annotations
import fnmatch
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / "automation/branch-consolidation.json").read_text())
REPORT = ROOT / CONFIG.get("report_path", "branch-consolidation-report.json")

def git(*args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    p = subprocess.run(["git", *args], cwd=ROOT, text=True, capture_output=True)
    if check and p.returncode:
        raise RuntimeError(f"git {' '.join(args)} failed: {p.stderr.strip()}")
    return p

def excluded(name: str) -> bool:
    return any(re.search(pattern, name) for pattern in CONFIG.get("exclude_branch_patterns", []))

def main() -> int:
    base = CONFIG["base_branch"]
    remote = CONFIG.get("remote", "origin")
    git("fetch", "--prune", remote)
    git("show-ref", "--verify", f"refs/remotes/{remote}/{base}")
    base_ref = f"{remote}/{base}"
    branch_rows = git("for-each-ref", "--format=%(refname:short)|%(symref)", f"refs/remotes/{remote}").stdout.splitlines()\n    # Ignore symbolic refs such as origin/HEAD; they are not real branches.\n    branches = [row.split("|", 1)[0] for row in branch_rows if not row.split("|", 1)[1]]
    report = {
        "repository": CONFIG["repository"],
        "base_branch": base,
        "mode": CONFIG.get("mode", "audit"),
        "dry_run": True,
        "branch_count": 0,
        "safe_to_review": [],
        "requires_conflict_resolution": [],
        "already_contained_or_empty": [],
        "excluded": [],
        "branches": []
    }
    for ref in sorted(branches):
        name = ref.removeprefix(remote + "/")
        if excluded(name):
            report["excluded"].append(name)
            continue
        counts = git("rev-list", "--left-right", "--count", f"{base_ref}...{ref}").stdout.strip().split()
        behind, ahead = map(int, counts)
        item = {"branch": name, "ahead_of_main": ahead, "behind_main": behind}
        if ahead == 0:
            item["classification"] = "already_contained_or_empty"
            report["already_contained_or_empty"].append(name)
        elif behind == 0:
            item["classification"] = "fast_forward_candidate"
            item["unique_commits"] = ahead
            report["safe_to_review"].append(name)
        else:
            # A clean merge tree is only a technical signal, not proof that changes
            # are semantically compatible. Never auto-merge divergent branches.
            mt = git("merge-tree", "--write-tree", base_ref, ref, check=False)
            clean = mt.returncode == 0
            changed = git("diff", "--name-status", f"{base_ref}...{ref}", check=False).stdout.splitlines()
            item["unique_commits"] = ahead
            item["changed_paths"] = changed
            item["merge_tree_clean"] = clean
            item["classification"] = "divergent_clean_review_required" if clean else "conflict_resolution_required"
            (report["safe_to_review"] if clean else report["requires_conflict_resolution"]).append(name)
        report["branches"].append(item)
    report["branch_count"] = len(report["branches"])
    REPORT.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({
        "repository": report["repository"],
        "base_branch": base,
        "branches_audited": report["branch_count"],
        "safe_to_review": len(report["safe_to_review"]),
        "requires_conflict_resolution": len(report["requires_conflict_resolution"]),
        "already_contained_or_empty": len(report["already_contained_or_empty"]),
        "excluded": len(report["excluded"]),
        "report": str(REPORT.relative_to(ROOT)),
        "action_taken": "audit_only_no_merges_or_pushes"
    }, indent=2))
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"branch audit failed: {exc}", file=sys.stderr)
        sys.exit(1)
