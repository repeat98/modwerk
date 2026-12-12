# PERL · Sprint 02 · PCM nativo

Base privata Modwerk `3bc4ca56b8fe036c27b43b544618215134a72549`, MKII OS 1.40C. Il guadagno costante agisce sul vero PCM prima di FX1 ed è udibile su MAIN. Il punto usato è una deviazione diagnostica privata, installata dall’emulatore. Il modulo al checkpoint mantiene il pannello e gli inviluppi dello sprint 01. Il collegamento dall’encoder F al DSP resta aperto.

## Perché le prime sonde sembravano inefficaci

Nei tre WAV originali, stock, sonda +6 e sonda +10, i canali MAIN (parole ESAI 2/3) sono interamente a zero. Il picco 524288 appartiene ad altri slot. Il checksum comune è `bd30687ae375756f9b51d89143d137975200558095609d3608870d856b4ef6ee`. Le 4423 esecuzioni del codice ColdFire erano reali. Il comando batch del primo sprint ometteva `--main-level`: in Octabam il caricamento batch omette il comando di sistema 4 che popola la tabella guadagni del mix. Vedere `tools/emu/ot_emu/main.cpp`, variabile `mainLevel` e chiamata `setMainLevelLive`.

Sul medesimo file scheda, impostando `--main-level 64`, il log conferma `gain table[0] = 0xbf7fc081`. Le due vecchie sonde T1 producono ora rispettivamente **57114 e 56505 parole MAIN diverse** dal controllo. Il confronto interno chiarisce anche il significato dei parametri: sul tono persistente T3, dimezzare +6 dà un rapporto RMS 0,24999 e dimezzare +10 dà 0,70280. Per T5, +10 dà 0,70281. La finestra finale del T1 stock aveva picco 8 Q23, rendendolo poco adatto alla misura. Queste osservazioni spiegano sia il falso negativo sul mix sia la scelta di T3 e T5 per misurare il PCM. La coppia MAIN restava a zero anche nel controllo strumentato, separando il difetto della misura dagli effetti del codice ColdFire. La scheda preparata come dry coincide byte per byte con quella privata del primo sprint (SHA-256 `25bc106b188b31b343d1497398477f8ef76bd411548cd0e1647dd3ac67c56233`).

## Dal campione a FX1

Indirizzi in parole del DSP, ricavati dai due payload stock con il disassembler locale e confrontati con le tracce. Il numero assoluto di traccia è in X:$420. DSP B/core 1 serve T1–T4, DSP A/core 0 serve T5–T8. Solo A espone il flusso ESAI finale in questa emulazione.

| Punto | DSP A | DSP B | Osservazione |
|---|---:|---:|---|
| Uscita interpolatore Flex | P:$419/$41a | P:$21c/$21d | La voce usa il record puntato da X:$209 e scrive L/R interleaved in X:$000–$01f, 16 frame. |
| Ultima somma opzionale | P:$4a5/$4a6 | P:$29a/$29b | Scrive ancora sullo stesso blocco. Una deviazione precedente rischia una sovrascrittura. |
| Ingresso key bus della base | P:$4a7 | P:$29c | Il sito 0 occupa due parole. Il suo contratto pubblica l’ingresso originale di FX1. |
| Deviazione privata provata | P:$4aa | P:$29f | Dopo il sito 0 e prima del lookup FX1. Lo stub filtra per traccia, dimezza i 32 campioni signed Q23, riprende a $4ac/$2a1. |
| Due dispatch FX1 | P:$4be/$4d7 | P:$2b3/$2cc | Il prefisso opzionale parte con R0=0. Nel secondo tratto R0 e N7 vengono da X:$20e e X:$20d. Nel test, selettore FX1=0 su tutte le tracce. |
| Fine FX1; commit dopo FX2 | P:$4d8; $50e | P:$2cd; $303 | Dopo FX1 i campioni misurati sono ancora identici al suo ingresso. Il commit successivo legge il PCM da X:0 e lo reimpacchetta nel buffer puntato da X:$206. Il ritorno host arriva dopo gli effetti. |

La RAM X:0 è riutilizzata dalla traccia successiva. La cattura abbina sempre core, traccia, fase e ordine del blocco. Una prima perturbazione dal lato osservatore ha individuato il buffer. Le misure consegnate usano invece `ASR A` realmente eseguita dai due interpreti DSP. La variante di controllo esegue `NOP` al posto di `ASR`. Il tester inietta 105 parole P in memoria privata a $10000 su ogni core. Questo spazio non ha una prenotazione hardware. L’intervento non usa registri di parametro nativi né assegna uno slot FX. Nessuna modifica all’emulatore condiviso.

## Risultati

| Verifica | Esito | Misura |
|---|---|---|
| Ingresso FX1 stereo, T3/B | PASS_EMULATOR | 43680 frame; ogni canale −6,020600 dB; ogni parola uguale a signed shift di un bit. |
| Ingresso FX1 stereo, T5/A | PASS_EMULATOR | 43696 frame; stessa attenuazione e zero parole discordanti. |
| Uscita MAIN | PASS_EMULATOR | T3 a 500/550 Hz: −6,034/−6,033 dB; T5 a 700/750 Hz: −6,020/−6,019 dB, confronto tonale sull’ultimo secondo del mix. |
| Altre sei tracce | PASS_EMULATOR | Tutti i campioni all’ingresso di FX1 identici tra guadagno 1 e 0,5. |
| Trasporto | PASS_EMULATOR | 4500 blocchi completati. Su tutte e otto le tracce il playhead stock (0-based) passa da 0 a 3 a 12 ai blocchi 100, 1200 e 4400. Il contatore stock avanza di 68800 campioni in 4300 blocchi, con DSP attivo, controllo unitario e stock. |
| Bypass residente minimo contro stock | BLOCKED | Deviazione immediatamente di ritorno, nessun accesso al PCM. 820735 frame ESAI contro 820814 stock; 144186 parole MAIN diverse nel tratto comune allo stesso indice. |
| Composizione con key bus attivo | NOT_TESTED | I due intervalli P sono disgiunti, ma manca una prova con un lettore reale del key bus. Il ledger registra il sito 0 come esclusivo della base. |
| Encoder F → DSP; LP/HP/PERL end-to-end | BLOCKED | Manca una sottoscrizione pre-FX scrivibile nel contratto DSP di questa base. |
| Suite inviluppo/controlli esistente | PASS_HOST | Test C11 con UBSan, eseguito dal normale ingresso del modulo. |
| MKII fisico | NOT_TESTED | Nessuna immagine candidata. |

Il controllo unitario separa l’aritmetica dalla temporizzazione: ha stesso numero di frame e stesso contatore della prova a metà guadagno. Il bypass minimo esegue soltanto il salto di ingresso, il caricamento previsto dallo stock e il salto di ritorno. Anche così, al blocco 100 il contatore stock indica 740064 campioni e quello del bypass 739984. Entrambi avanzano al ritmo atteso durante la prova. Il confronto integrale di due avvii identici per immagine, scheda e comandi fallisce già con questo percorso minimo. La misura riguarda la temporizzazione di questo emulatore; il comportamento sull’unità fisica resta da verificare.

Il sito 5 del ledger è prima della generazione del PCM, il 2 è dopo FX2. Il precedente per un sito condiviso pre-FX fu chiuso senza merge. L’allocazione e la convivenza di un nuovo sito della base esulano dal modulo privato. [Ledger dei siti nella base](../../../machines/octatrack/dsp-sites.json) · [Decisione sul precedente #2248](https://github.com/repeat98/modwerk/pull/2248).

## Riproduzione

Dalla radice del worktree, con Python del Lab (NumPy e SciPy), l’assemblatore DSP56300 già installato e la build Octabam locale. `MAIN` è il payload stock privato verificato da `run.py`. `SIG` è il progetto a otto toni dello sprint 01; la sua preparazione a partire dal template privato è in [TESTING.md](../TESTING.md). Usare una directory temporanea nuova. Gli estratti condivisibili contengono esclusivamente i toni sintetici.

```sh
S=sdk/drafts/perl/sprint02
LAB="${LAB:?folder with python/ and upstream/ tools}"
PY="$LAB/python/bin/python"
OCT="${OCTABAM:?octabam checkout}"
OUT="$(mktemp -d)"
MAIN=/tmp/perl-stock.raw
SIG=/tmp/perl-sigproject
"$PY" "$S/prepare_card.py" "$SIG" "$OUT/card.img"
"$PY" "$S/run.py" "$OCT" "$LAB/upstream/dsp-pair/dsp_asm" "$MAIN" "$OUT/card.img" "$OUT"
"$PY" "$S/analyze.py" "$OUT" "$OUT/evidence"
python3 sdk/drafts/perl/test_host.py
```

Per ripetere le vecchie sonde, usare i comandi in TESTING.md aggiungendo `--main-level 64` allo stesso comando batch, cambiando `--offset` fra 6 e 10. Per la curva di risposta misurata su T3 o T5, aggiungere `--track 3` o `--track 5` a probe_gain.py; impostare `PERL_TRACE` a un percorso distinto e avviare l’emulatore compilato da build_spy.py. La coppia MAIN è negli slot 2/3 (indice da zero).

## Sorgenti e ascolto

Gli strumenti originali di misura PERL seguono la licenza MIT del draft. Si riutilizzano in locale `emu_card.stage_project`, `ot_project.make_clean_project`, l’interprete e il build Octabam, Sam Banks, MIT (crediti Octamax nella licenza upstream). Checkout Octabam `e15d081b3d3be9e7a257a78a5525684527b521f0`; SHA-256 di dsp.cpp `73215af924f1be5075bea3dc16b601e6508a97015c56abade57211076c0ad6ff`, del binario locale originale `5c88b3331f0885bc7b5a784a1703e12f511f0e0ec5146379a3f8354d551e120d`. Il MAIN e i dump restano privati fuori Git.

In [evidence](evidence/) i WAV pre-FX contengono mezzo secondo di T3 seguito da mezzo secondo di T5. I WAV MAIN contengono lo stesso secondo finale del mix nei due run a temporizzazione equivalente. Nessuna normalizzazione. Il JSON conserva le misure per canale, i contatori e gli hash delle catture ESAI complete.

## 2 dicembre · confronto per evento e key bus

Con il Python del Lab eseguire `python align_main.py /percorso/catture-private.zip` dalla directory di questo rapporto. I due hash WAV coincidono con l’archivio. A 44100 Hz il primo frame MAIN udibile è 748882 stock e 748642 bypass: anticipo di 240 frame (5,442 ms), contro 79 frame di differenza nella lunghezza totale. Entrambi i log indicano transport start al frame 10351. Confrontando i primi 71932 frame dal medesimo attacco, tutte le 143864 parole Q23 coincidono, picco residuo 0. La coda di 161 frame del bypass non ha un riferimento stock. Le 144186 differenze a pari indice si riproducono. PASS_EMULATOR per il contenuto allineato di questa coppia; timing di avvio diverso.

Eseguire `python -B key_check.py /percorso/al/checkout` con ELEKLOADER_DSP_ASM impostato al dsp_asm del Lab e ELEKLOADER_DSP56300 al vendor/dsp56300 del checkout Octabam compilato. Il banco resident_engines esegue il tap della base e il detector/monitor Sidechain su due DSP con memoria Y condivisa e ordine di dispatch variabile. Il controllo esegue soltanto i tre hook della base; nella variante, dopo il tap, si esegue anche la sonda nativa sprint02. Si confrontano 198 blocchi: 33 dimezzati su T3/B e T5/A, tutti gli altri invariati, inclusi 58 dump non nulli del detector/monitor. La sorgente del key bus precede PERL. Il banco simula il ritorno stock e l’ordine dei callback. L’esito qualifica questa composizione aritmetica al banco. Il caricamento da parte della base, i tempi di dispatch sotto carico e il collegamento al gesto F restano aperti.

Il ledger del checkpoint espone il sito 0 esclusivo della base, il 5 prima della sorgente e il 2 dopo FX2. Il percorso della sonda è presente solo nel processo dell’emulatore. Per trasferirlo nel modulo servono una sottoscrizione pre-FX scrivibile e spazio di stato riconosciuti dalla base su A e B. Nessun candidato hardware. Riprendere da questo contratto prima di SYNC.
