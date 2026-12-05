# Sprint 04 · esperimenti privati per OS 1.40C

REPO è la worktree PERL. PY è il Python del Lab, EMU il binario adattato ot_emu, CARD la dry.img Flex di Sprint 02 e STOCK la copia locale originale. Ogni output va in una directory temporanea nuova. Questi comandi creano input locali dell'emulatore.

```sh
P="$REPO/sdk/drafts/perl"
S="$P/sprint04"
export ELEKLOADER_DSP_ASM="$LAB/upstream/dsp-pair/dsp_asm"
export ELEKLOADER_CROSS=m68k-elf-
export PYTHONPATH="$LAB/upstream/elekloader"
"$PY" "$P/test_host.py"
"$PY" -B "$S/allocator_test.py" "$REPO"
"$PY" "$P/ui_image.py" "$STOCK" "$REPO/src/engine/assets/octatrack-base.elemod" "$OUT/probe.raw" --probe-map "$OUT/probe.json" --allocator-probe
"$PY" "$S/gesture.py" "$EMU" "$OUT/probe.raw" "$CARD" "$OUT/probe.json" "$OUT/area"
"$PY" "$P/ui_image.py" "$STOCK" "$REPO/src/engine/assets/octatrack-base.elemod" "$OUT/transport.raw" --probe-map "$OUT/transport.json" --command-transport
"$PY" "$S/gesture.py" "$EMU" "$OUT/transport.raw" "$CARD" "$OUT/transport.json" "$OUT/transport"
"$PY" "$S/check.py" "$OUT/transport/events.json" --delivery
```

Per l'osservatore usare owner_probe.py. Per la lettura delle sequenze nel consumer usare bound_base.py. La seconda ricetta riserva dalla composizione lo span superiore per i quattro record locali. Il ricevitore azzera le parole dopo il trasferimento della sezione coldops al primo frame. Il normale allocatore continua a escludere l'area. Il rilascio del processo emulato termina la vita della composizione fissa.

```sh
"$PY" "$S/bound_base.py" "$REPO" --stock "$STOCK" --upstream "$LAB/upstream/elekloader" --output "$OUT/base" --dsp-loader --dev --usb-midi --packaged-usb-audio --site-events --table-owners "$REPO/sdk/machines/octatrack/module-adapters/table-owners.json" --resident-stock-hooks --resident-on-demand --cached-modules --module-sets --sample-editor --module-ui-roots --part-menu
"$PY" "$P/ui_image.py" "$STOCK" "$OUT/base/base.elemod" "$OUT/owner.raw" --command-transport --fixed-binding --probe-map "$OUT/owner.json"
"$PY" "$S/gesture.py" "$EMU" "$OUT/owner.raw" "$CARD" "$OUT/owner.json" "$OUT/owner" --play
"$PY" "$S/check.py" "$OUT/owner/events.json" --delivery
```

Per la variante VOL, aggiungere --vol a bound_base.py e --native-vol a ui_image.py. Eseguire gesture.py con --play --ramps e ripetere a parità d'immagine con --play --ramps --control. Ogni file s16le raccoglie 24 parole little-endian per frame secondo il contratto audio tracks dell'emulatore. Gli otto canali ESAI precedono le otto coppie stereo di traccia. Le letture P e ColdFire sono passive. Non distribuire immagini rigenerate, scheda o dump prima dell'azzeramento.


Per riprodurre le misure pubblicate servono la dry.img con tutti i 16 ID FX zero e il binario del Lab CLYPS-sprint/.private-clyps/live/inputs/ot_emu, usato in sola lettura. Il suo log di boot indica 4532 istruzioni DSP per campione nel modello. Eseguire ogni variante in una directory nuova. I test --eight e --reverse usano gesti reali, il secondo su T3. --master richiede una copia del progetto con MASTER_TRACK=1 nei file project.work e project.strd prima di generare la scheda.

```sh
"$PY" "$S/gesture.py" "$EMU" "$OUT/owner.raw" "$CARD" "$OUT/owner.json" "$OUT/eight" --play --eight
"$PY" "$S/gesture.py" "$EMU" "$OUT/owner.raw" "$CARD" "$OUT/owner.json" "$OUT/reversal" --play --reverse
cc -std=c99 -I"$P" -I"$REPO/sdk/octabam/platform/dsp-dynload-transport" "$S/queue_test.c" -o "$OUT/queue_test"
"$OUT/queue_test"
```

La fixture Sidechain è separata dal progetto senza effetti. Nel generatore di scheda di Sprint 02, prima dello staging, ot_project.set_fx(dry, "fx2", 5, "0x18", page=[4,30,18,80,0,127], page2=[0,0,3,64,0,127], guard=False) configura il compressore su tutti i Part. Usare una policy del solo modulo sidechain-compressor con il normale controllo --controller-layout e verificare gli import dopo il link del MAIN. Avviare il banco batch con --usb-host SOCKET --usb-hold-ms 600000 --card-out INSTALLED --mem-dump 0x10000000,0x100000=CS1. install_sidechain.mjs attende il tick 900 prima di stage/activate/trial/accept attraverso il trasporto normale dell’emulatore. Dopo il riavvio controllare il registro controller nella mappa del MAIN composto, la pagina KEY del compressore e il lettore attivo. Gli indirizzi BSS della sola base possono differire.

```sh
node "$S/install_sidechain.mjs" "$REPO" "$SOCKET" "$PACKAGE"
"$PY" "$S/gesture.py" "$EMU" "$MAIN" "$INSTALLED" "$MAP" "$OUT/sc-on" --cs1 "$CS1" --play --ramps --key-test
"$PY" "$S/gesture.py" "$EMU" "$MAIN" "$INSTALLED" "$MAP" "$OUT/sc-off" --cs1 "$CS1" --play --ramps --key-test --control
"$PY" "$S/compare_key.py" "$OUT/sc-off" "$OUT/sc-on"
```

Per MON ON, creare una copia della scheda già installata con emu_card.extract_image, impostare la sola pagina 2 del compressore con MON=3 e KEY=3 tramite ot_project.set_fx come sopra, e ricomporla con emu_card.build_image. Verificare che elenco file e contenuti diversi dai bank siano identici. Ripetere i due comandi gesture.py con la copia e la stessa CS1. Nei due eventi di chiusura deve risultare t5_fx2_setup=[0,3,3,64,0,127]. Il confronto richiede una ricevuta reale su T3, controller ACTIVE, key bus richiesto, clock uguali e zero differenze sulle altre sette tracce.
