"""The module's engine (dsp_engine.py) with the study's optional 808 onset."""
from bench import HERE
import dsp_engine


def rewrite(*, direct=False, soft=False):
    return dsp_engine.rewrite(direct=direct, onset=(HERE / 'onset.asm').read_text() if soft else '')
