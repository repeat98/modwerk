"""Exercise the actual NRPN core on the host without firmware or hardware."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "runtime"))
import m68k_codegen
from test_nrpn_hooks import NrpnHooks  # included in this draft's test command

CC = shutil.which("cc")
M68K_CC = shutil.which("m68k-elf-gcc")
M68K_NM = shutil.which("m68k-elf-nm")
M68K_AS = shutil.which("m68k-elf-as")
M68K_OBJDUMP = shutil.which("m68k-elf-objdump")


@unittest.skipUnless(CC, "host C compiler unavailable")
class NrpnCore(unittest.TestCase):
    def test_core(self):
        with tempfile.TemporaryDirectory() as folder:
            executable = Path(folder) / "nrpn-test"
            subprocess.run(
                [CC, "-std=c99", "-Wall", "-Wextra", "-Werror", "-O2", "-pthread", "-DNRPN_HOST",
                 str(HERE / "nrpn.c"), str(HERE / "nrpn_device.c"),
                 str(HERE / "nrpn_runtime.c"), str(HERE / "nrpn_storage.c"),
                 str(HERE / "test_nrpn.c"), "-o", str(executable)],
                check=True,
            )
            result = subprocess.run([str(executable)], check=True, capture_output=True, text=True)
            self.assertIn("NRPN core host checks passed", result.stdout)


@unittest.skipUnless(M68K_CC and M68K_NM and M68K_AS and M68K_OBJDUMP, "ColdFire toolchain unavailable")
class NrpnColdFire(unittest.TestCase):
    def test_core_has_no_unresolved_dependencies(self):
        with tempfile.TemporaryDirectory() as folder:
            obj = Path(folder) / "nrpn.o"
            subprocess.run(
                [M68K_CC, "-mcpu=54455", "-Os", "-std=c99", "-ffreestanding",
                 "-fno-builtin", "-fno-tree-loop-distribute-patterns", "-Wall", "-Wextra",
                 "-Werror", *m68k_codegen.FLAGS, "-c", str(HERE / "nrpn.c"), "-o", str(obj)],
                check=True,
            )
            result = subprocess.run([M68K_NM, "-u", str(obj)], check=True, capture_output=True, text=True)
            self.assertEqual(result.stdout.strip(), "")
            device_obj = Path(folder) / "nrpn-device.o"
            runtime_obj = Path(folder) / "nrpn-runtime.o"
            storage_obj = Path(folder) / "nrpn-storage.o"
            hooks_obj = Path(folder) / "nrpn-ui-hooks.o"
            combined = Path(folder) / "nrpn-combined.o"
            subprocess.run(
                [M68K_CC, "-mcpu=54455", "-Os", "-std=c99", "-ffreestanding",
                 "-fno-builtin", "-fno-tree-loop-distribute-patterns", "-Wall", "-Wextra",
                 "-Werror", *m68k_codegen.FLAGS, "-c", str(HERE / "nrpn_device.c"), "-o", str(device_obj)],
                check=True,
            )
            m68k_codegen.check_mcf54455((obj, device_obj), M68K_OBJDUMP)
            subprocess.run(
                [M68K_CC, "-mcpu=54455", "-Os", "-std=c99", "-ffreestanding",
                 "-fno-builtin", "-Wall", "-Wextra", "-Werror", *m68k_codegen.FLAGS,
                 "-c", str(HERE / "nrpn_runtime.c"), "-o", str(runtime_obj)],
                check=True,
            )
            m68k_codegen.check_mcf54455((runtime_obj,), M68K_OBJDUMP)
            subprocess.run(
                [M68K_CC, "-mcpu=54455", "-Os", "-std=c99", "-ffreestanding",
                 "-fno-builtin", "-Wall", "-Wextra", "-Werror", *m68k_codegen.FLAGS,
                 "-c", str(HERE / "nrpn_storage.c"), "-o", str(storage_obj)],
                check=True,
            )
            m68k_codegen.check_mcf54455((storage_obj,), M68K_OBJDUMP)
            subprocess.run(
                [M68K_AS, "-mcpu=54455", str(HERE / "nrpn_ui_hooks.s"), "-o", str(hooks_obj)],
                check=True,
            )
            subprocess.run(
                [M68K_CC, "-nostdlib", "-r", str(obj), str(device_obj), str(runtime_obj), str(storage_obj),
                 str(hooks_obj), "-o", str(combined)],
                check=True,
            )
            result = subprocess.run([M68K_NM, "-u", str(combined)], check=True, capture_output=True, text=True)
            self.assertEqual(result.stdout.strip(), "")


if __name__ == "__main__":
    unittest.main()
