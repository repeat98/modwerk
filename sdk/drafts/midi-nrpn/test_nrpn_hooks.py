"""Exercise the NRPN take adapters with generated ColdFire dispatchers, without stock code."""
import importlib.util
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
TOOLS = all(shutil.which(name) for name in ("m68k-elf-as", "m68k-elf-ld", "m68k-elf-objcopy", "m68k-elf-nm"))
UNICORN = importlib.util.find_spec("unicorn") is not None
RETURN = 0x7FFE0

CASES = (
    (0x4009eec8, "nrpn_value_hook", 99, None, (5, 24, 109, 1), (5, 24, 109)),
    (0x4003a7f4, "nrpn_c1_turn_hook", 93, None, (3, 0xfffffffe), (1, 3, 0xfffffffe)),
    (0x4003a700, "nrpn_c2_turn_hook", 94, None, (5, 2), (2, 5, 2)),
    (0x4003fc44, "nrpn_c1_press_hook", 97, None, (60, 0), (1, 60, 0)),
    (0x4003f71c, "nrpn_c2_press_hook", 98, None, (59, 0), (2, 59, 0)),
    (0x4003fb32, "nrpn_c1_text_hook", 95, "d6", (), (1, 3, 127)),
    (0x4003f60c, "nrpn_c2_text_hook", 96, "d6", (), (2, 3, 127)),
)


@unittest.skipUnless(TOOLS and UNICORN, "ColdFire binutils or Unicorn unavailable")
class NrpnHooks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = HERE.parents[1] / "machines/octatrack/events.py"
        spec = importlib.util.spec_from_file_location("nrpn_test_events", source)
        events = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(events)
        registry = {"sites": {}, "events": []}
        for at, hook, index, arg, _, _ in CASES:
            length = 6 if arg else 8
            registry["sites"][at] = {"head": [], "tail": [{"stock": length}], "done": []}
            registry["events"].append({"site": at, "event": "ev_" + hook, "index": index,
                                       "kind": "take", "entry": "jmp", "length": length, "arg": arg})
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "dispatcher.s").write_text(events.asm(registry))
            (root / "stub.s").write_text("""
        .text
        .globl nrpn_device_send_value, nrpn_device_turn, nrpn_device_press, nrpn_device_text
nrpn_device_send_value:
nrpn_device_turn:
nrpn_device_press:
nrpn_device_text:
        move.l 4(%sp),%d0
        move.l %d0,seen
        move.l 8(%sp),%d0
        move.l %d0,seen+4
        move.l 12(%sp),%d0
        move.l %d0,seen+8
        move.l answer,%d0
        rts
        .data
        .globl seen,answer,modwerk_runtime_event_row
seen:   .space 12
answer: .long 1
modwerk_runtime_event_row:
        .space 436
""")
            for name, path in (("dispatcher", root / "dispatcher.s"), ("stub", root / "stub.s"),
                               ("hooks", HERE / "nrpn_ui_hooks.s")):
                subprocess.run(["m68k-elf-as", "-mcpu=54455", "-o", str(root / (name + ".o")), str(path)],
                               check=True)
            elf = root / "fixture"
            subprocess.run(["m68k-elf-ld", "-Ttext=0x10000", "-e", "modwerk_site_4009eec8",
                            "-o", str(elf), *(str(root / (name + ".o")) for name in ("dispatcher", "stub", "hooks"))],
                           check=True)
            binary = root / "fixture.bin"
            subprocess.run(["m68k-elf-objcopy", "-O", "binary", str(elf), str(binary)], check=True)
            cls.image = binary.read_bytes()
            cls.symbols = {name: int(value, 16) for value, _, name in
                           (line.split() for line in subprocess.check_output(
                               ["m68k-elf-nm", str(elf)], text=True).splitlines())}

    def test_take_claims_and_stock_fallback(self):
        from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN
        from unicorn import m68k_const as m

        for at, hook, index, arg, args, expected in CASES:
            for claimed in (False, True):
                with self.subTest(hook=hook, claimed=claimed):
                    uc = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
                    uc.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
                    for address, length in ((0x10000, 0x10000), (0x70000, 0x10000),
                                            (0x4003f000, 0x1000)):
                        uc.mem_map(address, length)
                    uc.mem_write(0x10000, self.image)
                    answer = (0x1e000 if arg else 1) if claimed else 0
                    uc.mem_write(self.symbols["answer"], struct.pack(">I", answer))
                    uc.mem_write(self.symbols["modwerk_runtime_event_row"] + 4 * (index - 4),
                                 struct.pack(">I", 0x1f000))
                    uc.mem_write(0x1f000, struct.pack(">II", self.symbols[hook], 0))
                    uc.reg_write(m.UC_M68K_REG_SR, 0x2000)
                    uc.reg_write(m.UC_M68K_REG_A7, 0x7ff00)
                    uc.reg_write(m.UC_M68K_REG_D4, 3)
                    uc.reg_write(m.UC_M68K_REG_D6, 127)
                    uc.mem_write(0x7ff00, struct.pack(">" + "I" * (len(args) + 1), RETURN, *args))
                    end = ((at + 6 if arg else RETURN) if claimed else
                           self.symbols["modwerk_stock_%08x_%d" % (at, 6 if arg else 8)])
                    uc.emu_start(self.symbols["modwerk_site_%08x" % at], end, count=10000)
                    self.assertEqual(uc.reg_read(m.UC_M68K_REG_PC), end)
                    self.assertEqual(struct.unpack(">III", uc.mem_read(self.symbols["seen"], 12)), expected)
                    self.assertEqual(uc.reg_read(m.UC_M68K_REG_A7), 0x7ff04 if claimed and not arg else 0x7ff00)
                    if claimed and arg:
                        self.assertEqual(uc.reg_read(m.UC_M68K_REG_A0), self.symbols["nrpn_text_table"])
                        self.assertEqual(struct.unpack(">I", uc.mem_read(self.symbols["nrpn_text_cell"], 4))[0], answer)


if __name__ == "__main__":
    unittest.main()
