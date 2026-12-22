// SPDX-License-Identifier: GPL-3.0-or-later
// A C surface over upstream ot_emu's ColdFire V4e for coldfire_core.py: memory, registers, run to an address.
#include <cstdint>
#include <vector>
#include "machine.h"
#include "mc68k/Musashi/m68k.h"
#include "mc68k/cpuState.h"
extern "C" {
void* cf_new() { return new ot::Machine(std::vector<uint8_t>{}); }
void cf_free(void* m) { delete static_cast<ot::Machine*>(m); }
void cf_put(void* m, uint32_t at, const uint8_t* from, uint32_t n) { for(uint32_t i = 0; i < n; ++i) static_cast<ot::Machine*>(m)->write8(at + i, from[i]); }
void cf_get(void* m, uint32_t at, uint8_t* to, uint32_t n) { for(uint32_t i = 0; i < n; ++i) to[i] = static_cast<ot::Machine*>(m)->read8(at + i); }
// Musashi's register numbers: D0-D7 0-7, A0-A7 8-15, PC 16, SR 17.
void cf_set(void* m, int reg, uint32_t v) { m68k_set_reg(static_cast<ot::Machine*>(m)->getCpuState(), m68k_register_t(M68K_REG_D0 + reg), v); }
uint32_t cf_reg(void* m, int reg) { return m68k_get_reg(static_cast<ot::Machine*>(m)->getCpuState(), m68k_register_t(M68K_REG_D0 + reg)); }
// Runs to one of `stops`; returns its place, -1 on a fault, -2 after `limit`. *spent grows by the instructions run.
int cf_run(void* p, const uint32_t* stops, int n, uint32_t* spent, uint32_t limit)
{
	auto& m = *static_cast<ot::Machine*>(p);
	for(uint32_t i = 0; i < limit; ++i)
	{
		for(int k = 0; k < n; ++k) if(m.pc() == stops[k]) return k;
		++*spent;
		if(!m.step()) return -1;
	}
	return -2;
}
}
