Fix: the Octatrack base now checks each write to a card that uses DMA and repeats one that lost data. A bank damaged that way makes its project load with PARSE ERROR, often long after the save. Ships with the next base.
- Four banks from two units were damaged like this, two of them in 2020, before Modwerk. Nobody has caught it happening on a unit, so the cause is not known.
- It does not repair a bank that is already damaged. Keep a copy of your projects on a computer.
