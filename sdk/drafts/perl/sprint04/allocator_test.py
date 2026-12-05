"""Test competing PERL-sized requests with the private checkout's actual span allocator."""
import subprocess
import sys
import tempfile
from pathlib import Path
sys.path.insert(0,str(Path(sys.argv[1])/"sdk/tests"))
import test_dsp_programs as suite
case="""
    case 14:
        for (unsigned c=0;c<2;++c) {
            unsigned a=0, b=0, unused=0;
            CHECK(mw_engines_area_claim(c,24,&a)==1);
            CHECK(mw_engines_area_claim(c,24,&b)==1);
            CHECK(a+24<=b || b+24<=a);
            CHECK(mw_engines_area_claim(c,ARENA,&unused)==-1 && reserved[c]==48);
            mw_engines_area_free(c,b);
            CHECK(reserved[c]==24);
            mw_engines_area_free(c,a);
            CHECK(reserved[c]==0);
        }
        break;
"""
assert suite.FIXTURE.count("    default: return 2;")==1
suite.FIXTURE=suite.FIXTURE.replace("    default: return 2;",case+"    default: return 2;")
with tempfile.TemporaryDirectory() as work:
    binary,build=suite.build(Path(work))
    if build.returncode: sys.exit(build.stderr)
    subprocess.run([binary,"14"],check=True)
print("PASS_HOST: disjoint reservations, deterministic refusal and release on A/B")
