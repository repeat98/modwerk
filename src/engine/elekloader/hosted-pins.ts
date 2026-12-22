// SPDX-License-Identifier: GPL-3.0-or-later
// Complete file digests from the local release build. Never take new pins from the public index.
// Only the off step base was also published with the old ten-character container label.
type Pin = { layout: string; step: boolean; identity: string; size: number; sha256: string; legacy?: string }
export const hostedPins: readonly Pin[] = [
  { layout: 'off', step: false, identity: '488c081e3d240b953efdb8ff1587bff545334355417a2b40eaa306073688f0e7', size: 846396, sha256: '8b2dd6756234dd397c368ce93a4fcfab2b6139ce0c42e22d111f06b98057ed8a' },
  { layout: 'tracks-main-cue', step: true, identity: '4e9a87ea6d84077ed4d5e592211a2206a665b0c72ae577e38be6bb133b33104d', size: 787440, sha256: '157db886188c3eab960f0bac175d89784ccf80b01bed70a177888aac63254240' },
  { layout: 'tracks', step: true, identity: '44078eb9c5e26df2728edc20fdb4c73e2cb9f6b7a6b57df68ccbb30e1f30123c', size: 787296, sha256: 'b0e98d47ad94a837e2b7bcac0b0f6bf4b0d189c9f68e0703b015617a2b624595' },
  { layout: 'tracks-post', step: true, identity: '73c2da347f659b2fd38755de830cb78433117bf2792de3db23e57a23d5d1eff4', size: 789056, sha256: 'ae1a009a93846b4c3d9f709c657626cced5bc48738db535c3aed64bf7aece615' },
  { layout: 'main-cue', step: true, identity: 'e290dd3697bb75906617a65a7d828c86858cfb2c51b3ce77103b9556dbb51e35', size: 787204, sha256: '04fce0dbb21dee85d096ee64a13fe6bf24a22ac1c8aef930ddcb8d4c2e909f86' },
  { layout: 'main', step: true, identity: '74164d5280044dca299aeec7cdebd318109f7f0ebcb80f4ec3da702b0412156c', size: 787044, sha256: '09d88f21ce09d6c91d3c4eec4d24cf4bb6b56ec257009d021d5e916aebc7e6e8' },
  { layout: 'master', step: true, identity: '41d73ef255cb3759a94b53d657e9ca84544a5297e556abf82d4e4fea7846c559', size: 787112, sha256: 'b2e54b0b4b97716997cfef163817e8ac6826fb87c2c75dd4ff2cace2cfbbcf33' },
  { layout: 'off', step: true, identity: 'c1f21351db3ec855bde25c177a986a209eb3d95d2f0f1778579ae373108d8716', size: 785428, sha256: '350f05f829bc5433f51fe5bc9d14aef6e3403c60665b9d48482384d8a7189807', legacy: 'f773514dd3876a042b08f4233fd1bc022515b1a689e5ec08fdedf597dd064e71' },
]

export function approvedImage(image: { machine: string; layout?: string; step?: boolean; stock?: boolean; identity: string; size: number; sha256: string }) {
  return image.machine === 'octatrack' && !image.stock && hostedPins.some(pin =>
    pin.identity === image.identity && pin.layout === image.layout && pin.step === (image.step ?? false) &&
    pin.size === image.size && (pin.sha256 === image.sha256 || (!!pin.legacy && pin.legacy === image.sha256)))
}
