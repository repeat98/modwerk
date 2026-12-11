#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Run a pinned Elekloader module through Modwerk's firmware codec wrapper."""
import runpy
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(REPO/'sdk'))
import firmware_codec

checkout, module, *arguments = sys.argv[1:]
firmware_codec.use_elekloader(checkout)
sys.argv = [module, *arguments]
runpy.run_module(module, run_name='__main__')
