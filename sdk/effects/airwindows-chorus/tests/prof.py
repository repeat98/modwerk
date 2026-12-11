import sys, pathlib, subprocess, os
repo = pathlib.Path(sys.argv[1]); sys.path.insert(0, str(repo/"sdk/tests"))
import test_effects as T
folder, src = sys.argv[2], sys.argv[3]; extra = sys.argv[4:]
doc = dict(T.effects())[folder]
class R(T.HostAgainstSelsim):
    def runTest(self):
        main = self.work / (folder + "_bench.c")
        main.write_text(T.unit(folder, doc).replace('#include "insert_vectors.c"', '#include "%s"' % src))
        env = dict(os.environ, SELCC_NO="simd_edges"); libsel = repo/"vendor/selache/libsel"
        flags = [*T.PROC, *extra, "-I"+str(T.EFFECTS/folder/"src"), "-I"+str(T.INCLUDE), "-I"+str(T.TESTS), "-I"+str(libsel/"include")]
        objs = []
        for k, s in enumerate([main, T.TESTS/"selsim_putchar.c", *(T.EFFECTS/folder/x for x in doc["sound"]["sources"])]):
            o = self.work/("b%d.doj" % k)
            subprocess.run([str(self.bin/"selcc"), *flags, "-S", "-o", str(o)+".s", str(s)], check=True, env=env)
            subprocess.run([str(self.bin/"selcc"), *flags, "-c", "-o", str(o), str(s)], check=True, env=env); objs.append(str(o))
        out = pathlib.Path(os.environ.get("OUT") or pathlib.Path(__file__).resolve().parents[1] / "build"); out.mkdir(exist_ok=True)
        for k in range(len(objs)): (out/("b%d.s" % k)).write_text(pathlib.Path(objs[k]+".s").read_text())
        dxe = self.work/"b.dxe"
        subprocess.run([str(self.bin/"seld"), *T.PROC, "-T", str(libsel/"link.ldf"), "-Map", str(out/"b.map"), "-o", str(dxe), *objs, *map(str, self.runtime)], check=True)
        r = subprocess.run([str(self.bin/"selsim"), "-max", "2000000000", "-stats", "-profile", str(dxe)], capture_output=True, text=True)
        print(r.stdout); print(r.stderr[:6000])
R.setUpClass()
try: R().runTest()
finally: R.tearDownClass()
