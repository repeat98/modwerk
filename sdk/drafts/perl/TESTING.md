# PERL · verifica privata del 4 dicembre 2026

Il candidato Sprint 10 è documentato nel checkpoint privato PERL-lab/sprint10. Le misure DSP, i confronti audio e le immagini native si trovano sul T7 in outputs/PERL/sprint10. Il comando test_host.py esegue il test del controller e del riferimento audio. La bozza resta in sviluppo privato.

## Archivio Sprint 09

Il checkpoint di questo sprint è `PERL-lab/README.md` nel workspace dell’artista. Le immagini del display, gli stem, il MAIN e le mappe di questa composizione restano sul T7 privato in `outputs/PERL/sprint09`.

- Sprint 09.1: `python3 -B test_host.py --gestures` verifica il lancio su rotazione, raffiche, scatti lenti, mailbox occupata, zero durante OUT e dopo la chiusura, inversione, richiami, accesso al popup e contesti stock. Le catture Sprint 09 restano il riferimento audio della precedente interfaccia.
- Per riprodurre la sola integrazione, usare la ricetta privata Sprint 04 con `--spectral` sul core e `--command-transport --fixed-binding --native-vol` sul pannello. La composizione richiede una prenotazione DSP corrispondente. Il ricaricamento di un solo modulo non sostituisce il core.
- Il banco locale Sprint 09 usa una copia del progetto SIGNAL. `fixture.py` inserisce un accordo stereo su T3. `play.py EMU IMAGE CARD MAP OUT` registra il vero framebuffer LCD, il MAIN, gli stem e le ricevute. `measure.py OUT` confronta l’audio con la risposta dei coefficienti quantizzati e verifica le cinque celle stock, il selettore e i registri del DSP. Eseguire i comandi pesanti con il guard e la destinazione reale sul T7.
- Restano da qualificare il carico sulla macchina, la compatibilità con altre configurazioni e l’ascolto dell’artista. Gli esempi compositi provengono dal renderer offline.

## Archivio del 1 dicembre 2026


Il [rapporto Sprint 02](sprint02/SPRINT02.md) identifica la causa dei WAV identici del primo sprint e misura il guadagno PCM pre-FX su entrambi i DSP.

| Livello | Prova e risultato |
|---|---|
| PASS_HOST | C11 con UndefinedBehaviorSanitizer, 1, 2, 30, 60 e 120 s, tre curve, estremi, monotonia, inversioni, input fuori dominio, otto stati e isolamento. Banco di 416 byte sull’host. Il clock di test conta campioni e non legge BPM. |
| PASS_HOST | Risposta RMS a risonanza minima: LP 10 Hz 0,924492 e 5 kHz 0,0000449; HP 100 Hz 0,0000108 e 20 kHz 0,907180. A risonanza massima rispettivamente 0,518887 / 0,0000224 e 0,0000053 / 0,524674. Riferimento TPT flottante. |
| PASS_DSP | Gain: 262.144 parole signed verificate, 10 parole P, 114 istruzioni / 16 frame stereo. VOL LINEAR autonomo: 35 P, 7 X/traccia, picco osservato 422 istruzioni / 16 frame stereo. Inversione del comando da 120 s al frame 3.200.048. |
| PASS_DSP | Filtro e mix: 30 + 17 parole P, 1.094 istruzioni / 16 frame stereo per traccia; 5 parole di stato per canale, 5 coefficienti per blocco. Sei combinazioni di modo/tipo confrontate con un oracolo intero su impulso, rumore, silenzio e inversioni. |
| PASS_DSP | Uscita di PERL VOL immessa in SPRING REV stock sulle due ROM A/B. Ingresso nullo dopo 44.100 frame; picco della coda 8.743 unità Q23 su entrambi i core. Collegamento in serie realizzato dal banco. |
| PASS_EMULATOR | Esecuzione nativa ColdFire del test controller su MAIN stock, risposta 0x5045524c, fixture da 4.842 byte. Comprende otto tracce, inversione, controlli SETUP e condizioni di esclusione. |
| PASS_EMULATOR | Base Modwerk corrente e core-ot con UI integrata. Riproduzione di gesti sul bus di pannello: F regola FADE, SCENE restituisce XVOL, FUNC+AMP e pressione F aprono PERL SETUP, C cambia il modo, NO torna al pannello. PNG ricostruiti dall’uscita UART. |
| BLOCKED | Prova unica dal gesto al PCM del progetto, inserzione componibile pre-FX e trasporto di comandi ai due DSP. La copia del parametro stock è riscritta per frame e non ha un contratto di guadagno indipendente verificato. |
| NOT_TESTED | Null test completo stock/modulo inattivo durante playback, cambi Part/pattern e START SILENT, salvataggio/riapertura progetto, retrigger con Flex e Static, STOP/restart, altri tipi macchina, FX e automazioni contemporanei. Le esclusioni MIDI/master sono testate nel controller. |
| NOT_TESTED | Peggior caso a quattro tracce attive per core, cicli hardware, memoria fisica allocabile, latenza ai comandi e ascolto delle inversioni sul dispositivo. PASS_HARDWARE non assegnato. |

## Riprodurre

Nel worktree aprire sdk/drafts/perl. L’SDK richiede il toolchain ColdFire già configurato nel Lab. Per gli esempi seguenti esportare STOCK con il percorso al SysEx 1.40C, MAIN con un percorso temporaneo privato e EMU con il percorso al binario ot_emu MKII del Lab. I percorsi di uscita per i test UI devono essere nuovi.

```sh
export LAB='/Volumes/HARD DISC 03/Modwerk Hardware Lab'
export PY="$LAB/python/bin/python" PYTHONPATH="$LAB/upstream/elekloader"
export ELEKLOADER_CROSS=m68k-elf-
export STOCK="$HOME/Downloads/OCTATRACK_OS1.40C_dist/OCTATRACK_OS1.40C.syx"
export EMU="$HOME/Documents/ChatGPT/Modwerk & OT/CLYPS-sprint/.private-clyps/live/inputs/ot_emu"
export OUT="$(mktemp -d)" REPO="$(git rev-parse --show-toplevel)"
export MAIN="$OUT/stock.raw"
"$PY" -c 'import os,pathlib; from elekloader import formats; p,d,r=formats.load(os.environ["STOCK"]); pathlib.Path(os.environ["MAIN"]).write_bytes(formats.main_image(p,d))'
cc -std=c11 -O2 -Wall -Wextra -Werror -fsanitize=undefined audio.c perl.c test.c -o "$OUT/test"
"$OUT/test"
sh verify-dsp.sh
"$PY" stock_tail.py "$MAIN"
"$PY" cf_probe.py "$EMU" "$MAIN" --capture "$OUT/setup-T7.png"
"$PY" ui_image.py "$STOCK" "$PYTHONPATH/mods/core-ot" "$OUT/core.raw"
"$PY" capture_panel.py "$EMU" "$OUT/core.raw" "$OUT/panel"
"$PY" audition.py "$OUT/pad.wav"
# Optional stereo PCM16 input at 44100 Hz
"$PY" audition.py "$OUT/stem-perl.wav" --input "/path/to/stem.wav" --mode PERL --hp --duration 30 --reverse-at 12
```

Per ripetere il link con la base corrente Modwerk usare Node 24 e generare il suo indice locale nel worktree:

```sh
(cd "$REPO" && node scripts/module-changelogs.mjs --write)
"$PY" ui_image.py "$STOCK" "$REPO/src/engine/assets/octatrack-base.elemod" "$OUT/modwerk.raw"
"$PY" capture_panel.py "$EMU" "$OUT/modwerk.raw" "$OUT/panel-modwerk"
```

Stock verificato: SHA-256 SysEx 0a8d2d2b35c2cc78fa338576adc1af0cbc094cef973255103165c73edd87f2b6; MAIN 164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e. Il render usa assembly reale nell’interprete e tabelle di controllo preparate sull’host. I conteggi per blocco escludono l’integrazione, i trasferimenti, gli altri effetti e il dispatch. La percezione soggettiva di click resta da provare.

## Accettazione MKII dopo la qualifica in emulazione

1. Prima di generare un candidato: provare il percorso AMP → audio sui due core, dimostrare equivalenza stock a PERL inattivo e misurare il carico massimo con quattro tracce/core. Verificare che un descriptor SETUP nativo abilitato conservi il controllo di F.
2. Identificare OS installato e firmware di ritorno, verificare backup corrente della scheda e dei progetti e procedura di recupero del Lab. Concordare il test controllato con Andrea.
3. Provare T1, T5 e T8 normale, poi T8 master e MIDI. Usare Flex/Static, un pad stereo, una sorgente asimmetrica e delay/reverb lunghi. Registrare dry, wet e baseline stock anche dopo l’unmute.
4. Provare 1 e 120 s, inversioni, cambio tempo, SCENE, p-lock, LFO, cambi Part/pattern, retrigger, STOP e reload. Accettare solo con dati, ascolto e verifica del ritorno alla configurazione iniziale.

## Composizione con le due basi

La **base Modwerk corrente** core 1.0.0-modwerk-dev.1 e PERL 0.1 completano boot, AMP MAIN, SCENE, SETUP e uscita con NO. SHA-256 MAIN 12abf08e2ee9421d791a5d6740e74b4cb84c61ef81bff5b2f1634e896289700d. Su core-ot 0.3.1, la stessa sequenza passa con MAIN fc6d78f513a5a5d855e0b6d07db412cbee358caefc9d6c0b4033e3e3660182a3. Le ricevute sono captures/capture.json e captures/core-ot.json. Le immagini AMP MAIN e PERL SETUP restano private (diritti dell’interfaccia stock non chiariti); qui solo i loro SHA-256. Il primo tentativo sulla base Modwerk si arrestava nel decoder a 0x40110020. L’uso del packRun ufficiale dopo il link risolve il problema.

Il pannello usa il contatore stock 0x46104cf8, incrementato di 16 a 0x4000d92c. Il test host verifica che il recupero del tempo fra eventi di pannello dia gli stessi valori, fase e resto dell’avanzamento campione per campione per tutte le curve sui 120 s. Può recuperare anche un lungo intervallo con 24 iterazioni per traccia attiva.

Il module doctor con il Python del Lab ha superato lint, sorgenti DSP, cross-compatibilità dichiarativa, occupazione dei gesti e test host. Il gate pubblico di prenotazione sulla Board è aperto per il vincolo di sviluppo privato. Il controllo dichiarativo non installa i kernel, né collauda i moduli insieme sull’unità.

### Banco del record AMP transitorio

Con le variabili del paragrafo precedente e un progetto template locale, il generatore stock di Octabam produce otto Flex con frequenze stereo distinte. I dati musicali privati e le immagini della scheda sono esclusi dal repository.

```sh
export TEMPLATE='/Volumes/HARD DISC 03/BACKUP OT 30.09.2026/PRESETS/E2E'
"$PY" "$LAB/upstream/octabam/tools/harness/usb_sig_project.py" --source "$TEMPLATE" --out "$OUT/sig"
PYTHONPATH="$LAB/upstream/octabam/tools/emu" "$PY" -c 'from pathlib import Path; import os,emu_card; w=Path(os.environ["OUT"]); p=w/"sig"; a=[str(f)+":"+str(f.relative_to(p)) for f in (p/"AUDIO").rglob("*.wav")]; (w/"sig.img").write_bytes(emu_card.stage_project(p,"PERL","SIGNAL",tree=w/"stage",audio=a)[0])'
for shift in 0 1 2; do
  "$PY" probe_gain.py "$MAIN" "$OUT/probe-$shift.step" --offset 10 --shift "$shift"
  "$EMU" --image "$MAIN" --mkii --card "$OUT/sig.img" --mount --set PERL --project SIGNAL --dsp --frame --sequencer --frames 4500 --internal-clock --step "$(cat "$OUT/probe-$shift.step")" --step "4400:dump:0x427f0100,4=$OUT/counter-$shift.bin" --audio-out "$OUT/scale-$shift" >"$OUT/run-$shift.log" 2>&1
done
"$PY" measure_probe.py "$OUT/scale-0_core0.wav" "$OUT/scale-1_core0.wav"
"$PY" measure_probe.py "$OUT/scale-0_core0.wav" "$OUT/scale-2_core0.wav"
```

Per riprodurre la verifica della registrazione nel workflow Modwerk, dalla root del worktree:

```sh
PATH="$LAB/python/bin:$PATH" npm run module:doctor -- --draft perl
```

Dopo il build, si può pilotare il pannello anche con l’interfaccia Octabam locale: `"$PY" "$LAB/upstream/octabam/tools/panel/panel_server.py" --image "$OUT/modwerk.raw" --port-bin "$EMU"`. La prova registrata in questa sessione ha pilotato direttamente lo stesso protocollo attraverso capture_panel.py.

Il render di ascolto consegnato è stereo PCM16, 44.100 Hz, 308.700 frame (7 s). SHA-256 719971913cde79ed2db3e99cc101ec104e92596df429b36fa59a0e49b61a09bb.

**Esito della prova nativa T1.** Stock, controllo unitario e divisione per 2 o 4 della parola +10 hanno prodotto lo stesso WAV non silenzioso (819.727 frame, otto slot). In un secondo passaggio strumentato, le prove a metà valore per +6 e +10 hanno contato **4.423 esecuzioni** al blocco 4.400, in entrambi i casi. Anche qui i file erano identici byte per byte alla baseline (SHA-256 bd30687ae375756f9b51d89143d137975200558095609d3608870d856b4ef6ee). Il punto 0x4000cf4a con queste scritture non ha prodotto il guadagno richiesto nella cattura del mix. Il risultato è circoscritto al progetto e al punto di scrittura provati. Dati in evidence/transient-gain.json. Per ripetere l’altra variante sostituire --offset 10 con --offset 6. Il tentativo preliminare con codice in coda alla MAIN stock si fermava prima del caricamento progetto: il test riproducibile carica la sonda in memoria temporanea dell’emulatore dopo il load.

## Sprint 03

Timing assoluto su sei boot, confronto ring/ESAI e verifica PCM su otto tracce nel [rapporto con comandi di riproduzione](sprint03/SPRINT03.md).

Prove residenti senza slot, coda e gesti F in [Sprint 04](sprint04/TESTING.md). Il confronto con stock dal boot rimane aperto.

## Riferimento fisico

La revisione hardware citata nel manifest è il riferimento Sprint 09.1. Nel boot 94 Andrea ha confermato HP OUT/IN, T5 indipendente, un cambiamento udibile con LP RES 3 e un piccolo salto percepito durante LP IN. Il rollback a freddo coincide byte per byte con il preflight. Il MAIN Sprint 10 ha SHA-256 `32e0b6ead0b25f42365fe0054a2af14944dec8d80a31729769981d1df990f006` e richiede una nuova qualificazione fisica. I test nel dossier Sprint 10 hanno valore di sviluppo.

Per ripetere i due controlli di interazione dal modulo:

```sh
cc -std=c11 -Wall -Wextra -Werror -I. sprint10/panel_test.c perl.c panel.c -o /tmp/perl10-panel
/tmp/perl10-panel
cc -std=c11 -Wall -Wextra -Werror -I. sprint10/resolved_lock_demo.c perl.c -o /tmp/perl10-lock
/tmp/perl10-lock
```
