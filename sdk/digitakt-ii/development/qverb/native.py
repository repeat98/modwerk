# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""Compile the private bank to native SHARC instruction sequences.

The operation order is fixed. Delay strides and signed multipliers are in
each voice's mutable stream, so rooms with different tuning and modulation
can share the same instructions. No code is generated or patched on the unit.
"""


def shape(steps, row, knobs):
    # For a permanently silent read with no latch we can skip the memory load.
    # Preserve return reads and every gain the controls or LFO can edit.
    dynamic = {0, 95}
    for indices, *_ in knobs.len_:
        dynamic.update(indices)
    if row:
        if row["kind"] == "sweep":
            for pair in row["params"]["pairs"]:
                dynamic.update(pair["steps"])
        else:
            # Pitch and rotor edits are confined to the first 29 steps.
            dynamic.update(range(29))
    result = []
    for i in [95, *range(95)]:
        op = steps[i]["op"] & 15
        if op < 4 and i not in dynamic and not steps[i]["c"]:
            op |= 16
        # Both 7 and 5 keep the accumulator and latch M on a read.
        result.append(5 if op == 7 else op)
    # Specializing every isolated zero splits shared paths for very little
    # benefit. Reserve extra kernels for programs with at least 1/8 silent reads.
    if sum(bool(op & 16) for op in result) < len(result)//8:
        return tuple(op & 15 for op in result)
    return tuple(result)


def operation(op, pos, *, paired=False, prefetched=False):
    """I1 post-modifies the ring. I8 streams the next stride and Q31 gain.
    Alternate M4 and M3 so each address is ready a full operation ahead.
    """
    write, latch, last = op & 8, op & 4, pos == 95
    select = op & 3
    if not write and latch and select:
        select = 1
    if write and latch and select == 1:
        select = 0
    modifier, other = ("M3", "M4") if pos & 1 else ("M4", "M3")
    x = "R1" if prefetched else "R0"
    if write:
        yield "R0 = MR1F"
        yield "R0 = MAX(R0,R3)"
        yield "R0 = MIN(R0,R12)"
        yield f"DM(I1,{modifier}) = " + ("R11" if last else "R0")
    elif op & 16:
        yield f"I1 = MODIFY(I1,{modifier})(NW)"
    elif not prefetched:
        yield f"R0 = DM(I1,{modifier})"
    if select >= 2:
        yield "MRF = 0"
        yield "MR1F = " + ("R8" if select == 2 else "R9")
    mac = ("MRF = MRF + " if select else "MRF = ") + f"{x} * R6 (SSF)"
    if op & 16:
        if select == 0:
            yield "MRF = 0"
        yield "R6 = PM(I8,M14)"
    elif paired:
        yield mac + f", R1 = DM(I1,{other}), R6 = PM(I8,M14)"
    else:
        yield mac if last else mac + ", R6 = PM(I8,M14)"
    if pos < 94:
        yield f"{modifier} = PM(I8,M14)"
    if pos < 2:
        # Original steps 95 and 0 are the right and left returns.
        yield f"DM(I0,M6) = {x}"
    if latch:
        dest = "R9" if op & 1 else "R8"
        yield dest + (" = R11" if last else f" = {x}")


def run(ops, start):
    """Issue adjacent reads together. Never move a read across a write."""
    i = 0
    while i < len(ops):
        pair = i+1 < len(ops) and not ((ops[i] | ops[i+1]) & 24)
        yield from operation(ops[i], start+i, paired=pair)
        if pair:
            i += 1
            yield from operation(ops[i], start+i, prefetched=True)
        i += 1


def compile_bank(programs):
    """Share equal beginnings as a tree and identical endings as a graph.

    A route is just a bit for each fork. Every branch target is a fixed
    label and every path consumes exactly the same number of tap words.
    """
    shapes = [shape(steps, row, knobs) for _, steps, row, knobs in programs]
    rows = list(dict.fromkeys(shapes))
    # Moving the split right adds one operation per distinct prefix and
    # removes one per distinct suffix. Choose the smallest total.
    costs = [0]
    for i in range(96):
        costs.append(costs[-1] + len({r[:i+1] for r in rows}) - len({r[i:] for r in rows}))
    split = costs.index(min(costs))
    lines, routes = [], {}
    # Each junction needs a label. Emit the long tails first to keep jumps forward.
    junctions = {r[split:] for r in rows}
    for i in range(split, 96):
        parents = {}
        for r in rows:
            parents.setdefault(r[i+1:], set()).add(r[i])
        junctions.update(tail for tail, ops in parents.items() if len(ops) > 1)
    junctions.add(())
    labels = {tail: f"qvt{i}" for i, tail in enumerate(sorted(junctions, key=lambda x: (-len(x), x)))}

    def branch(group, pos, route, bit):
        first = group[0]
        end = pos
        while end < split and all(row[end] == first[end] for row in group):
            end += 1
        lines.extend(run(first[pos:end], pos))
        if len(group) == 1:
            routes[first] = route
            lines.append("JUMP " + labels[first[split:]])
            return
        assert bit < 32
        # Keep equal prefixes together, with the larger group falling through.
        group = sorted(group)
        mid = len(group)//2 if end == split else min((i for i in range(1, len(group)) if group[i-1][end] != group[i][end]),
                  key=lambda i: abs(2*i-len(group)))
        left, right = sorted((group[:mid], group[mid:]), key=len, reverse=True)
        label = f"qvb{len(lines)}"
        lines.extend([f"BTST R2 BY {bit}", f"IF NOT SZ JUMP {label}"])
        branch(left, end, route, bit+1)
        lines.append(label + ":")
        branch(right, end, route | (1 << bit), bit+1)

    branch(rows, 0, 0, 0)
    for tail, label in labels.items():
        lines.append(label + ":")
        if tail:
            n = next(i for i in range(1, len(tail)+1) if tail[i:] in labels)
            lines.extend(run(tail[:n], 96-len(tail)))
            lines.append("JUMP " + labels[tail[n:]])
    asm = "\n".join(f'"{line}{" " if line.endswith(":") else ";"}"' for line in lines)
    assert len(set(routes.values())) == len(rows)
    return asm, [routes[row] for row in shapes]
