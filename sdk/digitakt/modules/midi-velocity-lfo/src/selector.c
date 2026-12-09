// SPDX-License-Identifier: GPL-3.0-or-later
#include <stdint.h>

const char mvl_relative_label[] = "VEL REL";
const char mvl_absolute_label[] = "VEL ABS";

// Stock destination rows are std::strings. Use the OS constructor/destructor
// ownership, not a module-owned buffer or a pointer to a temporary C string.
void *mvl_make_destination_row(void *result, int32_t destination)
{
    char allocator = 0;
    const char *label = destination == 164 ? mvl_relative_label : mvl_absolute_label;
    ((void (*)(void *, const char *, void *))0x4017af20)(result, label, &allocator);
    return result;
}
