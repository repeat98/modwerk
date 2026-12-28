/* SPDX-License-Identifier: GPL-3.0-or-later
 * The host drivers stream raw frames, mailboxes and packet data. CRT text
 * translation changes every 0x0a byte, including ones inside sample words. */
#ifdef _WIN32
#include <stdio.h>
#include <stdlib.h>
#include <fcntl.h>
#include <io.h>
__attribute__((constructor)) static void dt2_binary_stdout(void)
{
    if (_setmode(_fileno(stdout), _O_BINARY) < 0) abort();
}
#endif
