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
    branch_rows = git("for-each-ref", "--format=%(refname:short)|%(symref)|%(objectname)", f"refs/remotes/{remote}").stdout.splitlines()
    # Ignore symbolic refs such as origin/HEAD; preserve every real branch ref and SHA.
    branches = []
    for row in branch_rows:
        ref, symref, sha = row.split("|", 2)
        if not symref:
            branches.append({"ref": ref, "name": ref.removeprefix(remote + "/"), "sha": sha})
    report = {
        "repository": CONFIG["repository"],
        "base_branch": base,
        "mode": CONFIG.get("mode", "audit"),
        "dry_run": True,
        "branch_count": len(branches),
        "audited_branch_count": 0,
        "branch_inventory": [],
        "safe_to_review": [],
        "requires_conflict_resolution": [],
        "already_contained_or_empty": [],
        "excluded": [],
        "branches": []
    }
    for branch in sorted(branches, key=lambda value: value["name"]):
        ref, name, sha = branch["ref"], branch["name"], branch["sha"]
        inventory = {"branch": name, "ref": ref, "head_sha": sha}
        if excluded(name):
            inventory["classification"] = "excluded_by_policy"
            report["excluded"].append(name)
            report["branch_inventory"].append(inventory)
            continue
        counts = git("rev-list", "--left-right", "--count", f"{base_ref}...{ref}").stdout.strip().split()
        behind, ahead = map(int, counts)
        item = {"branch": name, "head_sha": sha, "ahead_of_main": ahead, "behind_main": behind}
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
        inventory["classification"] = item["classification"]
        inventory["ahead_of_main"] = ahead
        inventory["behind_main"] = behind
        report["branch_inventory"].append(inventory)
    report["audited_branch_count"] = len(report["branches"])
    REPORT.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({
        "repository": report["repository"],
        "base_branch": base,
        "remote_branch_refs": report["branch_count"],
        "branches_audited": report["audited_branch_count"],
        "branch_inventory_entries": len(report["branch_inventory"]),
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
