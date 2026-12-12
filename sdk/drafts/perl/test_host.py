"""Run PERL's deterministic host test through the Modwerk draft test contract."""
from pathlib import Path
import sys
import subprocess
import tempfile


def main():
    source = Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory() as work:
        executable = Path(work) / "perl-test"
        subprocess.run(["cc", "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror",
                        "-fsanitize=undefined", "audio.c", "perl.c", "panel.c", "test.c",
                        "-lm", "-o", str(executable)], cwd=source, check=True)
        subprocess.run([executable,*sys.argv[1:]], check=True)


if __name__ == "__main__":
    main()
