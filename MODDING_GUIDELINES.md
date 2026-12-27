# Modding guidelines

Good mods keep instruments useful for longer and give musicians more reasons to buy them.

These rules cover Modwerk modules, machine ports and research, including what anyone shares about them on the site, Discord or GitHub. What you do with your own instrument or share elsewhere is between you, the maker and that space's rules.

> The maker's published terms for modding its instruments come first.

## Respect the instrument

An instrument that does exactly what it was built for is a joy to play and easy to understand. Mods add to it the way plugins add to a studio. They don't turn it into something else.

- **Build for this panel.** A feature follows the instrument's own labels, button layout and way of working, so every control still does what it says.
- **No one-to-one copies of another instrument.** A feature or workflow taken from another instrument is redesigned for this one, not carried over screen for screen. Copied unchanged, its controls stop matching their labels.
- **Keep it focused.** Make the instrument better at what it is. Don't turn it into a general-purpose machine where nobody can tell what does what.

## Never share firmware

- **Never upload, post, send or link a maker's firmware.** That means OS, update and SysEx files, code or tables taken from them, memory dumps, disassembly listings and built images that contain any of these. It includes leaked or decrypted firmware that someone else has published.
- **Everyone works from their own official download.** Modwerk builds firmware on the user's own computer from the OS file they supply, and refers to stock code only by address, length and checksum. The one exception is Modwerk's own: where the maker agreed, it hosts its prebuilt base for that maker's instruments, so the base installs without an OS file.
- Share hashes, file layouts, addresses, notes and your own code instead.

## Respect the makers

These rules protect the makers' copyright and the goodwill that lets modding exist at all. A mod that makes an instrument better is welcome. A mod that takes what a maker built for another product is not. If you think a rule is wrong, say so on Discord or GitHub rather than working around it.

- **Don't break protection.** Where a maker encrypts or signs its firmware, Modwerk does not decrypt it, re-sign it or work around the check. Such an instrument gets mods here only with its maker's agreement.
- **Don't unlock what the maker sells.** No mod switches on a feature the maker sells separately or keeps for another model, or gets around a licence, activation or region check.
- **Don't cross-port.** Code, tables and sounds from one instrument's firmware never go into another instrument, even between models from the same maker. Your own take on a technique is fine; a recognisable clone of another of the maker's current products is not.
- **Don't flip firmware.** Never run one model's firmware, in whole or in part, on another model. That holds even where the hardware is identical and the download is your own. Tools, patches and guides that do it count too.
- **Keep firmware on its instrument.** No plugin, app or emulator that lets people use a maker's firmware without the instrument. Developer emulators that run your own OS on your own computer to test modules are fine.
- **Don't pass as official.** A modified build shows that it is modified wherever the instrument allows, for example on its start-up screen. Makers' names appear only to say what something works with ("modules for the Elektron Octatrack"), never as the name of a module or a build. Modwerk is independent: it is not affiliated with, endorsed by or supported by any maker.

## Keep a way back

- An instrument gets public downloads only once its official OS restores it, with the steps written down.
- A mod never touches the maker's own recovery route: the bootloader, the start-up menu or the official updater.
- Modwerk and module authors support mods, not the maker. Go back to the official OS before contacting the maker's support, and tell them you ran modified firmware.

## Respect other people's work

- Share only original or properly licensed code, samples and artwork: no factory samples or recordings, and no code, artwork or trademarked names from other products.
- Port someone's module only with their permission or under a licence that allows it. Keep their credit and licence, and pin the exact source.
- When a module's author publishes on Modwerk, only they release it here. Someone else's port or adaptation of it goes public only if that author brings it or takes it on, even when its licence allows the port.
- Ask the author before changing a module someone else wrote.
- Other modding projects have their own rules and catalogues. Credit them, and follow their rules in their spaces.
- Ideas, techniques and published algorithms are free to use.

## How we give credit

One person works out how an instrument saves a pattern. Another writes a tool to read it. A third brings that tool to the browser. All three deserve credit.

- **Name the people and their work.** Link to the original project and describe what you used and what you added. If the work came through another project, credit the original authors and the people who adapted it along the way.
- **Keep the history through rewrites.** When you port, rename or rewrite something, keep the earlier credits and notices. Show musicians who built it and who maintains it today on the module, machine or Credits page.
- **Credit research too.** If you wrote the code independently using someone else's findings, cite those findings. Say what you measured or verified yourself.
- **Check the sources yourself.** If an AI tool helped you write or review the work, you're still responsible for checking the sources and giving credit. If the origin is unclear, ask before using it.
- **Help us fix mistakes.** If we missed someone or got their part wrong, send the page or file and the original source to [support@modwerk.app](mailto:support@modwerk.app) or [open an issue](https://github.com/repeat98/modwerk/issues).

## Talking with makers

- Before an instrument from a new maker gets its first public download, Modwerk tells that maker.
- If a maker asks for something to be changed or taken down, it is paused while we talk it through.
- Makers and rights holders can write to [support@modwerk.app](mailto:support@modwerk.app).

---

Work that breaks these guidelines is refused or taken down. The [code of conduct](https://github.com/repeat98/modwerk/blob/main/CODE_OF_CONDUCT.md) and the [community rules](https://modwerk.app/#community-rules) apply too.

The steps behind each rule are in the [developer workflow](https://github.com/repeat98/modwerk/blob/main/docs/DEVELOPER_WORKFLOW.md), [Add a module](https://github.com/repeat98/modwerk/blob/main/docs/ADD_A_MODULE.md) and [Add a machine](https://github.com/repeat98/modwerk/blob/main/docs/ADD_A_MACHINE.md).
