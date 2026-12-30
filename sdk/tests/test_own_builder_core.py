# SPDX-License-Identifier: GPL-3.0-or-later
"""sdk/firmware_builder's core modules (devices, elemod, store, dsp, syx, elek, formats, mkmod) on fixed inputs: seeded
random cases and, when present on this computer, the owner's stock OS files (never in the repository).

Each test hashes every outcome it sees (values, bytes, JSON text, and for a refusal its exception class and message)
into one SHA-256 and compares it with the digest in FROZEN. Each digest was taken when the builder's results on these
inputs were byte for byte those of the upstream builder it was written to match (6 December 2026). A change that moves
one changes what the builder does: when that is intended, put the digest the failure names in FROZEN."""
import copy
import dataclasses
import hashlib
import io
from pathlib import Path
import random
import sys
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'sdk'))
from firmware_codec import coldfire  # noqa: E402

HOME = Path.home()
STOCK = [HOME / p for p in (
    'Downloads/Digitakt_OS1.54_dist/Digitakt_OS1.54.syx',
    'Downloads/Modwerk-DigiMono-0.13.2-verification/Digitakt_OS1.53.syx',
    'Downloads/modwerk-digi-parity/Digitakt_II_OS1.17.syx',
    'Downloads/modwerk-digi-parity/Digitone_and_Digitone_Keys_OS1.43.syx',
    'Downloads/modwerk-digi-parity/Digitone_and_Digitone_Keys_OS1.44.syx',
    'Downloads/OCTATRACK_OS1.40C_dist/OCTATRACK_OS1.40C.bin')]
NAMES = ('devices', 'elemod', 'store', 'dsp', 'syx', 'elek', 'formats', 'mkmod')
FROZEN = {
    'devices': 'd519d83197b283d40dacdc96fc56e1bcc2c9161174fcf2cef123bb8e926c195b',
    'elemod versions': 'b00624decad31640afb3d8a7d133bc27bfa3c14a8f8ef5f5314343461f410b38',
    'elemod parts': 'ea060f590b304cfb2711693a6194d517addcda2788e913bdd36ddb65ce5cc82c',
    'store': 'e54229dcba159ad33c1ec119ba76868567eff1a796795e309bc02650fd512044',
    'mkmod': 'e6111eb1824a90d68ff2313991ae76b7cd719a0bc9fc9290e64889102e311e35',
    # the owner's stock OS files (STOCK)
    'files Digitakt_II_OS1.17.syx': 'be8afbdc0e5d702926c7baf5de80adfd77672c3d3cc4ecb7923f2d21ab9e607a',
    'files Digitakt_OS1.53.syx': '990965bcade1b0efad7ed51f915c4a33b6b778049ccf9073c9e0624d71eab6fd',
    'files Digitakt_OS1.54.syx': '4e167fbb58899694df30c1ab231e5a42607a20e96e3e4e294e51f39cc553f253',
    'files Digitone_and_Digitone_Keys_OS1.43.syx': '43f7c079060880cff1e110e96b714e65084f7b41106276dedf5a4b42bb36206f',
    'files Digitone_and_Digitone_Keys_OS1.44.syx': '587315a5ed7f8dd72c559c7422d1e784e1b8c1f4ab9822c2e4134a3dd28458f6',
    'files OCTATRACK_OS1.40C.bin': '543b1f42c580aced245d13cda779450d6348bb6f8832c678bba7f0fbfc7bb3fd',
    'format-1 Digitakt_II_OS1.17.syx': '5a896a5ef5fe965c6629b199c3048f638b55d31b6460a463c794ac3ffda1dcb2',
    'format-1 Digitakt_OS1.53.syx': 'cdbf5dadad7c12001e332cc2a22217ae75efa59cda5e44067adc8af46c161216',
    'format-1 Digitakt_OS1.54.syx': 'd63c15cf7c02dd5c8913cb24685019bb087d61f6758cd3eb8e961174b6c6599c',
    'format-1 Digitone_and_Digitone_Keys_OS1.43.syx': '8c7c5d228f14b4766a482be9d884da5ed41d19f1088c42d8bc0343baa7f7d69b',
    'format-1 Digitone_and_Digitone_Keys_OS1.44.syx': '5e5c7d1e7ed7f60a2efc0a3a41db33e1d93d07f78b49be66bc9c2ca293e2f829',
    'format-1 OCTATRACK_OS1.40C.bin': 'bedc483f4623dcc104440d03ea8fffa4c108ebc01d3fde15c71705ed9435009f',
}

O = None
COUNTS = {}


def setUpModule():
    global O
    import importlib
    O = {n: importlib.import_module('firmware_builder.' + n) for n in NAMES}
    _memo_pack()


def tearDownModule():
    if COUNTS:
        print('\nown builder cases: ' + ', '.join('%s %d' % kv for kv in sorted(COUNTS.items())), file=sys.stderr)


def count(what, n=1):
    COUNTS[what] = COUNTS.get(what, 0) + n


def _memo_pack():
    """Remember the codec's pack results, so a stock file's 7 s pack runs once."""
    from firmware_codec import aplib
    original, memo = aplib.pack_section, {}

    def pack_section(data):
        key = hashlib.sha256(bytes(data)).digest()
        if key not in memo:
            memo[key] = original(data)
        return memo[key]
    aplib.pack_section = pack_section


def snap(v, depth=0):
    """A comparable picture of a value: objects become their attributes, devices their key."""
    if depth > 12:
        return repr(v)
    if dataclasses.is_dataclass(v) and not isinstance(v, type):
        if hasattr(v, 'key') and hasattr(v, 'releases'):
            return ('Device', v.key)
        return ('dc', type(v).__name__, snap(dataclasses.asdict(v), depth + 1))
    if isinstance(v, dict):
        return ('dict', [(snap(k, depth + 1), snap(x, depth + 1)) for k, x in v.items()])
    if isinstance(v, (list, tuple)):
        return (type(v).__name__, [snap(x, depth + 1) for x in v])
    if isinstance(v, (set, frozenset)):
        return ('set', sorted(repr(snap(x, depth + 1)) for x in v))
    if isinstance(v, (bytes, bytearray)):
        return (type(v).__name__, hashlib.sha256(bytes(v)).hexdigest(), len(v))
    if hasattr(v, '__dict__') and not isinstance(v, type):
        return ('obj', type(v).__name__, snap({k: x for k, x in vars(v).items()}, depth + 1))
    return v


def outcome(fn, *args, **kw):
    try:
        return ('ok', snap(fn(*args, **kw)))
    except Exception as e:  # noqa: BLE001 - the refusal itself is hashed
        return ('err', type(e).__name__, str(e))


def sha(b):
    return hashlib.sha256(bytes(b)).hexdigest()


def stock_files():
    return [p for p in STOCK if p.exists()]


class Frozen(unittest.TestCase):
    """see() every outcome, then frozen() compares their digest with FROZEN."""

    def setUp(self):
        self.seen = hashlib.sha256()

    def see(self, value):
        self.seen.update(repr(value).encode() + b'\n')

    def frozen(self, name):
        got, self.seen = self.seen.hexdigest(), hashlib.sha256()
        self.assertEqual(got, FROZEN.get(name), '%s: the builder\'s results changed (FROZEN[%r] = %r)' % (name, name, got))


def mutate(doc, rnd):
    """A copy of `doc` with one value somewhere replaced by something odd."""
    doc = copy.deepcopy(doc)
    junk = [None, 0, -1, 7, 2 ** 40, '', 'zz', '0x10', [], {}, [1, 2], {'a': 1}, True, 'hex', ['hex', 'zz'],
            ['stock', '0x40000400', 4], 3.5]
    path, node = [], doc
    for _ in range(rnd.randrange(1, 6)):
        if isinstance(node, dict) and node:
            k = rnd.choice(sorted(node, key=str))
        elif isinstance(node, list) and node:
            k = rnd.randrange(len(node))
        else:
            break
        path.append((node, k))
        node = node[k]
    if not path:
        doc[rnd.choice(['x', 'id', 'sections'])] = rnd.choice(junk)
        return doc
    parent, k = rnd.choice(path)
    action = rnd.random()
    if action < 0.15 and isinstance(parent, dict):
        del parent[k]
    elif action < 0.25 and isinstance(parent, list):
        del parent[k]
    else:
        parent[k] = rnd.choice(junk)
    return doc


class Devices(Frozen):
    def test_profiles_and_lookups(self):
        o = O['devices']
        self.see(snap([dataclasses.asdict(d) for d in o.devices()]))
        self.see(o.supported())
        rnd = random.Random(1)
        hashes = [r.syx_sha256 for d in o.devices() for r in d.releases.values()]
        hashes += [r.bin_sha256 for d in o.devices() for r in d.releases.values()]
        hashes += ['%064x' % rnd.getrandbits(256) for _ in range(200)] + ['', None]
        for h in hashes:
            self.see(outcome(o.identify, h))
            count('devices')
        for sid in range(256):
            self.see(o.version_at(sid))
        targets = [o.target_of(d, r) for d in o.devices() for r in d.releases.values()]
        for t in list(targets):
            for _ in range(3):
                targets.append(mutate({'target': t}, rnd).get('target'))
        targets += [None, 3, {}, {'device': 'octatrack'}]
        for t in targets:
            self.see(outcome(o.for_target, t))
            count('devices')
        versions = ['0.1', '2.0', '3.9', '4.0', '4.0a', '10.0', '', 'x', '4', '0.3']
        for d in o.devices():
            for r in d.releases.values():
                self.see((o.target_of(d, r), d.image_end(r), snap(d.release_for(main_sha256=r.main_sha256))))
            for v in versions:
                self.see(d.ddr_for(v))
            self.see(d.linkable())
            self.assertIs(d.decoder(), coldfire)    # the one shared ColdFire decoder
        self.see(outcome(dataclasses.replace(o.devices()[0], isa='arm').decoder))
        self.frozen('devices')


class Elemod(Frozen):
    def test_versions_and_core_choice(self):
        o = O['elemod']
        rnd = random.Random(2)
        alphabet = '0123456789.ab-'
        for _ in range(5000):
            vs = [''.join(rnd.choice(alphabet) for _ in range(rnd.randrange(0, 6))) for _ in range(rnd.randrange(0, 6))]
            need = rnd.choice([None] + vs + ['2.0'])
            fits = [rnd.random() < 0.5 for _ in vs] if rnd.random() < 0.5 else None
            for v in vs:
                self.see(o.version_key(v))
            self.see(outcome(o.pick_core, vs, need, fits))
            count('elemod')
        for doc in (None, 3, {}, {'elemod': 2}, {'dtmod': 1}, {'elemod': 1, 'dtmod': 2}):
            self.see(o.format_of(doc))
        self.frozen('elemod versions')

    def test_parts_sites_and_resources(self):
        oe, od = O['elemod'], O['devices']
        rnd = random.Random(4)
        for dev in od.devices():
            rel = next(iter(dev.releases.values()))
            lo, hi = dev.main_load, dev.image_end(rel)
            for _ in range(600):
                parts = []
                for _ in range(rnd.randrange(0, 4)):
                    pick = rnd.random()
                    if pick < 0.4:
                        parts.append(['hex', rnd.randbytes(rnd.randrange(0, 5)).hex()])
                    elif pick < 0.8:
                        parts.append(['stock', hex(rnd.randrange(lo - 8, hi + 8)), rnd.randrange(-1, 16)])
                    else:
                        parts.append(rnd.choice([[], ['hex'], ['stock', 1], 'hex', None, ['raw', '00']]))
                self.see(outcome(oe.parse_parts, parts, 'w', dev, rel))
                site = {'addr': hex(rnd.randrange(lo - 4, hi + 4)), 'len': rnd.randrange(0, 5),
                        'new': rnd.randbytes(rnd.randrange(0, 5)).hex(), 'kind': rnd.choice(['code', 'data', 'x']),
                        'stock_sha256': rnd.choice(['a' * 64, 'A' * 64, None, 'ab']),
                        'relocs': [[rnd.randrange(-1, 5), rnd.choice(['abs32', 'pc16', 'dsp24', 'x', 3]), 'abs', 0]]}
                for relocs in (False, True):
                    self.see(outcome(oe.parse_sites, {'sites': [site]}, 'n', dev, rel, relocs))
                area = rnd.choice(list(dev.areas.values()) or [(0, 1)])
                region = {'name': rnd.choice(['r', None]), 'lo': hex(area[0] + rnd.randrange(-4, 8)),
                          'hi': hex(area[1] + rnd.randrange(-8, 4))}
                res = {'resources': {'regions': [region], 'names': [1, 'x'], 'core': rnd.choice([None, '3.0', 3, 'x'])}}
                self.see(outcome(oe.parse_resources, res, 'n', dev))
                self.see(outcome(oe.parse_needs_core, res, 'n'))
                count('elemod parts/sites')
        self.frozen('elemod parts')

    def test_format_one_bundles_apply(self):
        """Synthetic format-1 bundles on each stock file: random sites (code and data) and an appended blob."""
        for path in stock_files():
            with self.subTest(stock=path.name):
                stock, dev, rel = O['formats'].load(str(path))
                image = O['formats'].main_image(stock, dev)
                rnd = random.Random(path.name)
                for case in range(60):
                    mods = []
                    for k in range(rnd.randrange(1, 4)):
                        sites = []
                        for _ in range(rnd.randrange(0, 4)):
                            n = rnd.choice([2, 4, 6])
                            addr = dev.main_load + rnd.randrange(0, rel.main_len - n) // 2 * 2
                            old = image[addr - dev.main_load:addr - dev.main_load + n]
                            sites.append({'addr': hex(addr), 'len': n, 'new': rnd.randbytes(n).hex(),
                                          'kind': rnd.choice(['code', 'data']),
                                          'stock_sha256': sha(old) if rnd.random() < 0.9 else 'f' * 64})
                        doc = {'elemod': 1, 'id': 'm%d' % rnd.randrange(8), 'version': '1', 'sites': sites,
                               'target': O['devices'].target_of(dev, rel)}
                        if rnd.random() < 0.5:
                            stock_at = dev.main_load + rnd.randrange(0, 4096)
                            data = rnd.randbytes(rnd.randrange(1, 64))
                            blob = data + image[stock_at - dev.main_load:stock_at - dev.main_load + 16]
                            doc['blob'] = {'load': hex(dev.image_end(rel) + rnd.choice([0, 0, 0, 4])), 'len': len(blob),
                                           'sha256': sha(blob) if rnd.random() < 0.9 else '0' * 64,
                                           'parts': [['hex', data.hex()], ['stock', hex(stock_at), 16]]}
                        if rnd.random() < 0.1:
                            doc['requires'] = ['m9']
                        if rnd.random() < 0.3:
                            doc['ele3_version'] = rnd.choice(['1.0X', '1.0X', '1.0X', 'ABCDE', '1'])
                        mods.append(doc)

                    def run():
                        built = [O['elemod'].Mod(d, 'f%d' % i) for i, d in enumerate(mods)]
                        return O['elemod'].apply(built, image)
                    self.see(outcome(run))
                    count('format-1 applies')
                self.frozen('format-1 ' + path.name)


class Store(Frozen):
    def test_allocation_chains(self):
        s = O['store']
        rnd = random.Random(5)
        pool = [('m%d' % (i % 4), 'f%d' % i) for i in range(24)]
        for chain in range(160):
            dev = rnd.choice(['analog-rytm-mk2', 'analog-four-mk2'])
            lock = None
            shapes = {}
            for step in range(rnd.randrange(3, 12)):
                decls = []
                for mid, sym in rnd.sample(pool, rnd.randrange(0, 12)):
                    if sym not in shapes or rnd.random() < 0.15:
                        shapes[sym] = (rnd.choice(s.SCOPES), rnd.choice([1, 2, 4, 8, 16, 24, 32]))
                    decls.append((mid, sym) + shapes[sym])
                if rnd.random() < 0.05:
                    decls.append(decls[0] if decls else ('m1', 'x', 'big', 1))
                core = rnd.choice([None, '0.2', '0.3', '1.0'])
                a = outcome(s.allocate, lock, decls, dev, core)
                self.see(a)
                count('store allocations')
                if a[0] == 'ok':
                    new, _ = s.allocate(lock, decls, dev, core)
                    self.see((s.dumps(new), snap(s.symbols(new, dev)), s.trailer(new)))
                    image = rnd.randbytes(64) + s.trailer(new) + rnd.randbytes(8)
                    self.see(outcome(s.from_image, image))
                    lock = new
                    for _ in range(3):
                        bent = mutate(new, rnd)
                        self.see(outcome(s.check_lock, bent, dev))
                        self.see(outcome(s.allocate, bent, decls, dev, core))
                        count('store lockfile mutations')
        for dev in ('analog-rytm-mk2', 'analog-four-mk2', 'digitakt-mk1'):
            self.see(s.supports(dev))
            self.see(outcome(s.fresh, dev))
            for split in ({'track': 2, 'pattern': 4}, {'track': 9, 'pattern': 1}):
                for core in (None, '0.2', '0.3'):
                    self.see(outcome(s.capacity, dev, split, core))
        for m in ({'storage': 3}, {'storage': [{'sym': '1x', 'scope': 'kit', 'bits': 1}]},
                  {'storage': [{'sym': 'a', 'scope': 'kit', 'bits': True}]}, {'storage': [{'sym': 'a', 'x': 1}]},
                  {'storage': [{'sym': 'a', 'scope': 'k', 'bits': 1}]},
                  {'storage': [{'sym': 'a', 'scope': 'kit', 'bits': 1}, {'sym': 'a', 'scope': 'kit', 'bits': 2}]}):
            self.see(outcome(s.parse_decls, m))
        for image in (b'', b'ELKSTORE\x00\x00\x00\x02{}', b'ELKSTORE\x00\x00\x00\x01\xff'):
            self.see(outcome(s.from_image, image))
        self.frozen('store')


class Mkmod(Frozen):
    def test_stock_parts(self):
        rnd = random.Random(6)
        for _ in range(3000):
            stock = bytes(rnd.choice([0, 1, 2, 3, 0x4e, 0x75]) for _ in range(rnd.randrange(0, 200)))
            blob = bytearray()
            while len(blob) < rnd.randrange(0, 200):
                if stock and rnd.random() < 0.5:
                    at = rnd.randrange(len(stock))
                    blob += stock[at:at + rnd.randrange(1, 40)]
                else:
                    blob += rnd.randbytes(rnd.randrange(1, 10))
            minimum = rnd.choice([4, 6, 8])
            load = rnd.choice([0x40000400, 0])
            self.see(outcome(O['mkmod'].stock_parts, bytes(blob), stock, minimum, load))
            count('mkmod')
        self.frozen('mkmod')


def _syx_variants(raw, rnd, n):
    """Corrupted copies of an OS file: flipped bytes, cut ends, doubled messages."""
    out = []
    for _ in range(n):
        b = bytearray(raw)
        pick = rnd.random()
        if pick < 0.6:
            for _ in range(rnd.randrange(1, 4)):
                at = rnd.randrange(len(b)) if rnd.random() < 0.7 else rnd.randrange(min(len(b), 400))
                b[at] = rnd.randrange(256)
        elif pick < 0.8:
            b = b[:rnd.randrange(len(b))]
        else:
            at = rnd.randrange(len(b) - 200)
            b = b[:at] + b[at:at + rnd.randrange(1, 200)] + b[at:]
        out.append(bytes(b))
    return out


class Files(Frozen):
    def test_stock_files_read_rebuild_and_verify(self):
        found = stock_files()
        if not found:
            self.skipTest('no stock OS files on this computer')
        for path in found:
            with self.subTest(stock=path.name):
                self.seen = hashlib.sha256()
                self._one(path)
                self.frozen('files ' + path.name)
            print('files: %s done' % path.name, file=sys.stderr, flush=True)

    def _one(self, path):
        of = O['formats']
        raw = path.read_bytes()
        files = [raw]
        if path.suffix == '.bin' and path.with_suffix('.syx').exists():
            files.append(path.with_suffix('.syx').read_bytes())
        stock, dev, rel = of.load(str(path))
        self.see((snap(stock), snap((dev, rel))))
        image = of.main_image(stock, dev)
        self.see(snap(image))
        stored = stock.stored[dev.main_section]
        rebuilt = of.write(stock, stored, dev)
        self.see(snap(rebuilt))
        self.assertEqual(rebuilt['bin' if path.suffix == '.bin' else 'syx'], raw)   # stock, byte for byte
        for f in files:
            self.see(outcome(of.parse, f, dev))
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w') as z:
            z.writestr('readme.txt', 'x')
            z.writestr('OS/' + path.name, raw)
        for blob in (buf.getvalue(), b'PK\x03\x04broken', buf.getvalue()[:-30]):
            self.see(outcome(of.load, blob))
        empty = io.BytesIO()
        with zipfile.ZipFile(empty, 'w') as z:
            z.writestr('a.syx', b'\xf0\xf7')
        self.see(outcome(of.load, empty.getvalue()))
        rnd = random.Random(path.name)
        for f in files:
            for bent in _syx_variants(f, rnd, 60):
                self.see(outcome(of.parse, bent, dev))
                count('files corrupted parses')
        for version in (None, '1.0X', 'X', 'ABCDEFGHIJK', 'é', '', '1.40Z'):
            self.see(outcome(of.check_version, dev, version))
        # stock verifies against itself, and patched images write and verify
        self.see(outcome(of.verify, rebuilt, stock, image, dev))
        patched = bytearray(image)
        for _ in range(20):
            at = rnd.randrange(len(patched))
            patched[at] ^= 0xFF
        if dev.protected:
            lo = dev.protected[0][0] - dev.main_load
            prot = bytearray(patched)
            prot[lo + 5] ^= 1
        else:
            prot = None
        patched += rnd.randbytes(3000)
        version = '1.9X' if dev.container == 'ele3' else '1.40M'
        stored_new = of.pack_main(bytes(patched), dev)
        self.see(snap(stored_new))
        out = of.write(stock, stored_new, dev, version)
        self.see(snap(out))
        count('files writes')
        cases = [(out, bytes(patched), version), (out, bytes(patched), None), (out, image, version)]
        if prot is not None:
            cases.append((of.write(stock, of.pack_main(bytes(prot), dev), dev, version), bytes(prot), version))
        for outputs, want, v in cases:
            self.see(outcome(of.verify, outputs, stock, want, dev, v))
            count('files verifies')
        for bent in _syx_variants(out['syx'], rnd, 30):
            self.see(outcome(of.verify, dict(out, syx=bent), stock, bytes(patched), dev, version))
            count('files corrupted verifies')
        if 'bin' in out:
            for bent in _syx_variants(out['bin'], rnd, 15):
                self.see(outcome(of.verify, dict(out, bin=bent), stock, bytes(patched), dev, version))
                count('files corrupted verifies')
        for f in [out['syx']] + _syx_variants(out['syx'], rnd, 5):
            try:
                built = of.parse(f, dev)
            except Exception:  # noqa: BLE001 - a corrupt file, already hashed above
                continue
            self.see(outcome(of.header_problems, stock, built, dev))
        if dev.container == 'ele3':
            s = O['syx']
            self.see(outcome(s.inplace_depack, stored_new, dev))
            for sid in stock.stored:
                self.see(s.classify(stock.stored[sid]))
            if dev.trailer == 'hmac':
                self.see(s.seal_key(stock, dev))
            for v in ('12345', 'ab'):
                self.see(outcome(s.write, stock, stored_new, dev, v))
            for dev_change in ({'trailer': 'aes'}, {'stage': dev.main_load + 16}):
                self.see(outcome(s.write, stock, stored_new, dataclasses.replace(dev, **dev_change)))
                self.see(outcome(s.verify, out['syx'], stock, bytes(patched), dataclasses.replace(dev, **dev_change)))
        else:
            e = O['elek']
            for seed in (0, 0x2F1349D2, 0xFFFFFFFF, 0x12345678):
                self.see(snap(e.encode_bin(stock.container, seed)))
            for v in ('', 'ABCDEFGHIJK', '1.40C'):
                self.see(outcome(e.write, stock, stored_new, dev, v))
            dsp = O['dsp']
            for tag in ('A', 'B', 'C'):
                self.see(outcome(dsp.records, image, dev, tag))
                for lo, hi in ((0xaa8, 0xbad), (0, 1), (0x10, 0x5000), (0x7d1, 0x7d3)):
                    self.see(outcome(dsp.p_span, image, dev, tag, lo, hi))
            for _ in range(300):
                bent = bytearray(image)
                at, n = dev.dsp_payloads[rnd.choice('AB')]
                for _ in range(rnd.randrange(1, 4)):
                    bent[at - dev.main_load + rnd.randrange(min(n, 60) if rnd.random() < 0.5 else n)] = rnd.randrange(256)
                for tag in 'AB':
                    self.see(outcome(dsp.records, bytes(bent), dev, tag))
                count('dsp payloads')
            short = image[:0xE3000]
            self.see(outcome(dsp.records, short, dev, 'B'))


if __name__ == '__main__':
    unittest.main()
