"""Host gate: test_macros.py, against a model of the memory macros.c reads."""
import os, subprocess, sys
raise SystemExit(subprocess.run([sys.executable, '-B', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test_macros.py')]).returncode)
