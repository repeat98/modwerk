# SPDX-License-Identifier: GPL-3.0-or-later
"""What a check written in Python really starts and reads: scripts/observe-units.mjs explains the record.

install() adds an audit hook that records each program a subprocess, os.system, os.exec* or os.spawn* call starts and each file
or folder opened or listed under a module folder, and counts the pairs of modules the compatibility gate compares (each call of
scripts/module-compat.py's ledger_findings with two modules, seen through sys.monitoring, not through its own count). At exit it
appends one JSON line for the process to the file MODWERK_OBSERVE names. Nothing happens without MODWERK_OBSERVE.

The budget test's probe (scripts/check-budget.mjs) loads it into every Python process of a step through a sitecustomize.py on
PYTHONPATH, which then loads the interpreter's own sitecustomize, if it has one.
"""
import atexit
import json
import os
import re
import sys

IN_MODULE = re.compile(r'^sdk/(?:[^/]+/modules|drafts)/[^/_.][^/]*(?:/|$)')
# The one function that compares two modules' DSP and stock claims (scripts/module-compat.py); renamed, the probe sees no pairs.
PAIR_FUNCTION = 'ledger_findings'


def install():
    path = os.environ.get('MODWERK_OBSERVE')
    if not path:
        return
    given = os.environ.get('MODWERK_OBSERVE_ROOT') or os.getcwd()
    roots = list(dict.fromkeys([given, os.path.realpath(given)]))  # a path may name the root either way (macOS: /var is /private/var)
    started, opened, pairs = [], set(), [0]

    def within(name):
        for root in roots:
            relative = os.path.relpath(os.path.abspath(name), root).replace(os.sep, '/')
            if not relative.startswith('..'):
                return relative
        return None

    def touch(op, name):
        if not isinstance(name, (str, bytes, os.PathLike)):
            return  # a file descriptor
        try:
            relative = within(os.fsdecode(name))
        except (TypeError, ValueError):
            return
        if relative and IN_MODULE.match(relative):
            opened.add(op + ' ' + relative)

    def program(argv):
        argv = [argv] if isinstance(argv, (str, bytes, os.PathLike)) else list(argv or ())
        return [os.path.basename(os.fsdecode(argv[0])), os.fsdecode(argv[1]) if len(argv) > 1 else None] if argv else [None, None]

    def hook(event, args):
        if event == 'open':
            touch('read', args[0])
        elif event in ('os.listdir', 'os.scandir'):
            touch('list', args[0] if args[0] is not None else '.')
        elif event == 'subprocess.Popen':  # (executable, args, cwd, env); a shell command is one string
            argv = args[1]
            started.append(program(argv.split() if isinstance(argv, str) else argv))
        elif event == 'os.system':  # the command as bytes on POSIX
            started.append(program(os.fsdecode(args[0]).split()))
        elif event in ('os.exec', 'os.spawn'):  # (path, args, env) and (mode, path, args, env)
            started.append(program(args[1] if event == 'os.exec' else args[2]))
        # shortcut: os.posix_spawn is left out, since subprocess raises it after subprocess.Popen; count it once a check calls it directly.

    sys.addaudithook(hook)

    monitoring = getattr(sys, 'monitoring', None)
    tool = next((i for i in (4, 3) if monitoring and monitoring.get_tool(i) is None), None)
    if tool is not None:
        def start(code, _offset):
            if code.co_name != PAIR_FUNCTION:
                return monitoring.DISABLE  # no further events from this function: the cost stays near nothing
            frame = sys._getframe(1)
            if frame.f_code is code and len(frame.f_locals.get('selected', ())) == 2:
                pairs[0] += 1
            return None
        monitoring.use_tool_id(tool, 'modwerk-observe-units')
        monitoring.register_callback(tool, monitoring.events.PY_START, start)
        monitoring.set_events(tool, monitoring.events.PY_START)

    def write():
        argv = getattr(sys, 'argv', None)
        script = (within(argv[0]) or argv[0]) if argv and argv[0] not in ('', '-c') else None
        line = dict(pid=os.getpid(), ppid=os.getppid(), script=script, step=os.environ.get('MODWERK_WORK_STEP'), started=started,
                    opened=sorted(opened), pairs=pairs[0])
        with open(path, 'a', encoding='utf-8') as file:
            file.write(json.dumps(line, separators=(',', ':')) + '\n')
    atexit.register(write)
