// SPDX-License-Identifier: GPL-3.0-or-later
// A C surface over the vendored DSP56300 interpreter for source_engine.py: one core, its memory, one call.
#include <cstdint>
#include "dsp56kEmu/dsp.h"
#include "dsp56kEmu/memory.h"
#include "dsp56kEmu/peripherals.h"
using namespace dsp56k;
struct Host {
	DefaultMemoryValidator validator;
	Memory mem{validator, 0x080000, 0x800000, 0x200000};
	Peripherals56362 px;
	Peripherals56367 py;
	DSP core{mem, &px, &py};
};
extern "C" {
void* se_new() { return new Host; }
void se_free(void* h) { delete static_cast<Host*>(h); }
void se_p(void* h, uint32_t at, uint32_t v) { static_cast<Host*>(h)->core.memWriteP(at, v & 0xffffff); }
void se_set(void* h, uint32_t at, uint32_t v) { static_cast<Host*>(h)->mem.set(MemArea_X, at, v & 0xffffff); }
uint32_t se_get(void* h, uint32_t at) { return static_cast<Host*>(h)->mem.get(MemArea_X, at); }
// regs: r0-r7, n0-n7, m0-m7, in and out. Calls `pc` twice nested, as the base's site and chain do, and stops at the
// return (0), at `exit` with only the site's return left (1), or after `limit` instructions (-1). *spent: executed.
int se_call(void* v, uint32_t pc, uint32_t exit, uint32_t* regs, uint32_t* spent, uint32_t limit)
{
	auto& c = static_cast<Host*>(v)->core;
	auto& r = c.regs();
	for(int i = 0; i < 8; ++i) { r.r[i].var = regs[i]; r.n[i].var = regs[8 + i]; }
	for(int i = 0; i < 8; ++i) r.m[i].var = regs[16 + i];
	const uint32_t back = 0x3f000;
	r.sp.var = r.sc.var = 0;  // SC too: it wraps after 254 calls and then ends a DO loop early
	c.setPC(back + 1);
	c.jsr(back);
	c.jsr(pc);
	const auto from = c.getInstructionCounter();
	int how = -1;
	for(uint32_t i = 0; i < limit; ++i)
	{
		const auto at = c.getPC().toWord();
		if(at == back || at == exit) { how = at == exit ? ((r.sp.var & 15) == 1 ? 1 : -2) : ((r.sp.var & 15) == 1 ? 0 : -3); break; }
		c.execInterpreter();
	}
	*spent = static_cast<uint32_t>(c.getInstructionCounter() - from);
	for(int i = 0; i < 8; ++i) { regs[i] = r.r[i].var & 0xffffff; regs[8 + i] = r.n[i].var & 0xffffff; regs[16 + i] = r.m[i].var & 0xffffff; }
	return how;
}
}
