import sys, pathlib, unittest
repo = pathlib.Path(sys.argv[1]); sys.path.insert(0, str(repo/"sdk/tests"))
import test_effects as T
folder = sys.argv[2]
doc = dict(T.effects())[folder]
main_src = sys.argv[3] if len(sys.argv) > 3 else None
class R(T.HostAgainstSelsim):
    def runTest(self):
        main = self.work / (folder + "_vectors.c")
        text = T.unit(folder, doc)
        if main_src: text = text.replace('#include "insert_vectors.c"', '#include "%s"' % main_src)
        main.write_text(text)
        h = self.host(folder, doc, main); print("HOST\n" + h)
        s = self.selsim(folder, doc, main); print("SELSIM\n" + s)
        print("IDENTICAL" if h == s else "DIFFER")
R.setUpClass()
try: R().runTest()
finally: R.tearDownClass()
