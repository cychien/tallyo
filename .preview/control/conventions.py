"""What this workflow shares with land/policy, generated from land's policy.py by `make-preview vendor`."""
import re

WORKFLOW = 'land-preview'
WORKFLOW_PATH = '.github/workflows/land-preview.yml'
BOOT_CHECK = 'preview/boot'
ENVIRONMENT_PREFIX = 'land-preview/pr-'
TASK = 'land-preview'
SKIP_REASONS = ('fork', 'missing-secret')
OWNER_NO_PREVIEW = ('land:no-review', 'land:no-preview')
DOCS_ROOT_FILE = re.compile('(?:README|CONTRIBUTING|CHANGELOG|LICENSE|AGENTS)(?:\\.(?:md|markdown|rst|txt))?')


def docs_only(files: tuple[str, ...]) -> bool:
    """Every path, both names of a rename included, is documentation: under `docs/`, or a root README, CONTRIBUTING,
    CHANGELOG, LICENSE, or AGENTS file. An empty diff is not docs-only. The installer vendors this function into CI."""
    return bool(files) and all(path.startswith("docs/") or DOCS_ROOT_FILE.fullmatch(path) for path in files)
