"""Decode a bounded CI archive without extracting links, modes or owners."""
from pathlib import Path
import re
import sys
import tarfile

allowed = re.compile(
    r"dist/[\w-]+\.js|server/migrations/\d+\.sql|package-lock\.json|site/server/inbox\.py|"
    r"site/(?:(?:guide/|feedback/)?index\.html|home\.css|(?:home|cook|feedback)\.js|"
    r"pot\.svg|img/[\w-]+\.(?:webp|ttf|txt))"
)
seen = set()
with tarfile.open(sys.argv[1], mode="r:") as tar:
    for member in tar:
        name = member.name
        if (not member.isfile() or not allowed.fullmatch(name)
                or name in seen or len(seen) >= 256 or member.size <= 0):
            raise ValueError("Invalid deployment archive")
        seen.add(name)
        path = Path(sys.argv[2], name)
        path.parent.mkdir(exist_ok=True, parents=True)
        with path.open("xb") as output:
            output.write(tar.extractfile(member).read())
