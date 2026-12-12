# PERL · Sprint 03 · 2 dicembre 2026

Checkpoint iniziale ee474adb0. MKII virtuale, MAIN stock 1.40C, progetto Flex SIGNAL a otto tracce. Le prove distinguono il timing di avvio, il contenuto digitale e la disponibilità del modulo nel loader.

## Timing del bypass

Sei boot indipendenti, due per configurazione. Ogni boot parte dalla stessa immagine di scheda copiata di nuovo. MAIN level 64, clock interno, 4.600 blocchi dal trasporto, identici punti di campionamento. Entrambi i canali MAIN devono essere non silenziosi. All’interno di ciascuna coppia coincidono byte per byte il WAV a otto parole, i marker, i cinque contatori e gli otto playhead.

| Marker sul clock ESAI di A | Stock | Bypass dal boot | Bypass inserito al blocco 100 |
|---|---:|---:|---:|
| Prima di startTransportLive | 748782 | 748552 | 748782 |
| Al ritorno da startTransportLive | 748812 | 748734 | 748812 |
| Primo blocco pre-FX udibile T1 | 748847 | 748607 | 748847 |
| Primo frame MAIN udibile | 748882 | 748642 | 748882 |
| Lunghezza WAV | 822415 | 822335 | 822415 |

Il valore storico 10351 viene da txAtFirstCommand, il primo comando host al DSP. Il driver del trasporto chiama la routine del firmware e avvia otto tracce aspettando il task principale fra le chiamate. Nel bypass dal boot la chiamata inizia 230 frame prima e occupa 182 frame ESAI, contro 30 stock. Il primo blocco di voce si sposta di altri 10 frame rispetto all’ingresso della chiamata. Le otto tracce anticipano tutte di 240 frame; la distribuzione relativa dei loro marker occupa due frame ESAI in entrambi i casi. Il primo campione non nullo si trova alla seconda coppia stereo in tutti gli otto blocchi di attacco. La posizione assoluta cambia nel processo emulato prima della scrittura del WAV. La corrispondenza aritmetica con 15 blocchi non dimostra l’inserimento o la perdita di una coda di 15 blocchi.

Ancorando al dispatch pre-FX di T1, 73.568 frame MAIN coincidono esattamente, compresa la durata della coda che mancava in Sprint 02. La nuova registrazione bypass continua per ulteriori 160 frame dopo la fine del controllo allineato. A pari indice differiscono 147.386 parole MAIN. Ai blocchi 0/100/1200/4400/4599 il sample clock del bypass è costantemente indietro di 80 campioni. Gli otto playhead seguono 0/0/3/12/13. Il ritmo osservato è di 16 campioni per blocco per tutte le varianti.

Inserendo la stessa deviazione residente dopo il blocco 100 si ottiene un null completo su MAIN e CUE a pari indice nei 822.415 frame, con contatori e playhead identici. La sola parola 0 del ring ESAI cambia in 56 frame, tutti con indice modulo 16 uguale a 1. In due ulteriori riavvii, la sonda passiva riproduce gli hash WAV originali e confronta RAM e TX in quei 56 frame. Indirizzo DMA e contenuto RAM osservato al completamento del frame sono identici fra stock e bypass in tutti i 56 casi. La parola trasmessa differisce dalla RAM osservata 42 volte in stock, 14 volte con bypass. Il riscontro circoscrive la differenza al percorso temporale dalla lettura DMA alla cattura ESAI nel simulatore. Il valore della RAM al completamento del frame non è una lettura all’istante del trasferimento DMA. Funzione fisica della parola 0 e comportamento MKII aperti. Il confronto integrale a otto parole resta diverso.

## Inserzione e costo

| Percorso | Esito |
|---|---|
| Registrazione esistente | Il sito 0 appartiene al key bus. Il sito 5 precede la produzione del PCM e il sito 2 segue FX2. La tabella ot_dsp_effects lega la sua lane a un effetto scelto. |
| Gain del mixer | I precedenti controlli non dimostrano un moltiplicatore indipendente riscrivibile senza interagire con AMP, scene e p-lock. Il mixer finale è troppo tardi per lasciare decadere le code FX dopo aver chiuso la sorgente. |
| Inserzione separata post-tap | Il punto privato Sprint 02 consente misure sul PCM nel firmware emulato. La deviazione dal boot sposta PLAY; l’installazione a blocco 100 preserva MAIN/CUE e cambia 56 parole sul ring. Nessuna riserva di memoria sulla macchina. |
| Composizione con il tap della base | Il banco chiama il tap originale e poi il kernel VOL LINEAR da un solo ingresso, con salvataggio dei registri. La prova usa la tabella e il detector originali di Sidechain e lascia i byte del tap intatti. Non richiede un nuovo numero di hook. È la variante da portare in una composizione privata della base. |

Su due DSP, tre esecuzioni con zero, due e otto tracce armate. Per configurazione, 132 chiamate al tap e 198 blocchi confrontati nei punti di misura. Uscita PCM confrontata con un oracolo intero per campione. I dump di detector e monitor e i registri A/B/X/Y, R/N/M, SR, LA, LC, SP e SC coincidono con il percorso originale al ritorno. Il banco fa girare chiamate complete e alterna i core. Non qualifica preemption su una singola chiamata o la profondità di stack durante interrupt.

Il dispatcher e VOL LINEAR aggiungono 113 parole P e 45 X per core nel banco. Il selettore inattivo è sceso da 38 a 20 istruzioni per chiamata ritardando il salvataggio dei registri usati dal solo kernel. La rampa attiva a resto zero costa 446 istruzioni aggiuntive per traccia e blocco stereo di 16 frame. Quattro tracce in questo caso aggiungono 1.784 istruzioni per core e blocco. Sul blocco già a destinazione la prova conta 206 istruzioni se il flag è ancora attivo. I conteggi usano getInstructionCounter, che include il corpo dei DO. Un conteggio delle sole chiamate esterne all’interprete sottostima il costo. Il test esistente misura un massimo di 422 per il kernel LINEAR isolato e 1.094 per filtro più mix. Cicli fisici, margine con FX pesanti e overhead su base installata restano da misurare.

Il WAV VOL-bench usa le istruzioni reali del kernel e una sequenza di comandi del banco, con inversione di T3 e controllo separato di T5. Tutte le 460.800 parole stereo sono verificate prima di sommare le due tracce in 115.200 frame audio.

## VOL nel progetto Flex emulato

Un controllo stock e una variante con lo stesso progetto e lo stesso driver da 4.600 blocchi. Al blocco 100 la fixture arma T3/B aperta e T5/A chiusa. Il kernel linear.asm esegue un fade out e un fade in di 44.100 campioni. La chiusura iniziale di T5 è una precondizione artificiale del test. Una sonda registra ogni blocco stereo prima e dopo l’elaborazione, su ciascuna traccia. Per ognuna delle otto tracce si appaiano tutti i 72.000 frame con stock. Zero differenze fra ingressi di sorgente. Zero errori su 1.152.000 parole rispetto all’oracolo signed Q23. Dal campione 44.100 incluso, T3 è zero e T5 coincide con l’ingresso. Contatori e playhead coincidono a tutti e cinque i marker. Sul primo blocco dopo l’attivazione il dispatch di alcune tracce si sposta di un frame ESAI pur conservando i campioni. native.json conserva i marker individuali.

Questa sonda privata usa 93 parole P di programma per core, oltre alla deviazione di ingresso di due parole. Il banco inizializza una finestra di 45 parole X dopo averne controllato il contenuto zero. Il programma viene caricato solo nell’interprete e il banco prepara il record di rampa. La registrazione VOL-native.wav documenta questo percorso, stock.wav il confronto con stesso inizio, durata e guadagno. Il gesto F rimane verificato separatamente nella build del pannello. Il caricamento da parte della base, la latenza del rilascio, le scene e i p-lock durante il fade restano aperti.

## Confine di integrazione

Nel controller_board.c della base on-demand, keybus_read riconosce i reader attraverso l’effetto nominato nella banca. La sola dichiarazione requires KEYBUS non tiene il tap attivo per un modulo senza slot. mw_engines_place può attendere spazio o quiete per spostare codice e attiva solo dopo due conferme di posizionamento. Una prima pressione di F non può assumere una latenza di collocamento nulla. Serve preparare e confermare la risorsa prima di accettare il gesto. La sonda di prova non prenota X o P sulla macchina. Il runtime avrebbe bisogno di un proprietario di stato per core e di un comando pubblicato atomicamente al confine di blocco. Le lane esistenti di stream_channel.c trasportano dati su entrambi i core, accettano solo righe contribuite verificate e instradano i callback tramite slot. Il costo e l’ammissione delle lane sono condivisi con gli effetti. Non è stato assegnato un finto slot al modulo.

Il kernel di filtro e il mix restano al livello DSP isolato. SYNC segue il primo checkpoint VOL comandato da F. Musicalmente valgono 1/16, 1/8, 1/4, 1/2 e 1, 2, 4, 8, 16, 32, 64 battute di quattro quarti sul tempo master. SEC conserva 1–120 secondi e il rilascio lancia subito. PAT è rinviato.

## Riproduzione

Usare il MAIN verificato, dry.img dell’archivio privato e il Python del Lab. OCT è il checkout Octabam e REPO il worktree PERL. OUT, RING e LIVE devono essere percorsi temporanei nuovi. Gli osservatori ricompilano copie locali del target ot_emu. Su questo Mac Octabam richiede accesso a memoria POSIX condivisa.

```sh
S="$REPO/sdk/drafts/perl/sprint03"
S2="$REPO/sdk/drafts/perl/sprint02"
export ELEKLOADER_DSP_ASM="$LAB/upstream/dsp-pair/dsp_asm"
export ELEKLOADER_DSP56300="$OCT/vendor/dsp56300"
"$PY" "$S2/native_half.py" "$ELEKLOADER_DSP_ASM" "$DORMANT" --dormant
"$PY" "$S/timing.py" "$OCT" "$S2" "$MAIN" "$CARD" "$DORMANT" "$OUT"
"$PY" "$S/analyze.py" "$OUT" stock1 stock2 bypass1 bypass2 late1 late2
"$PY" "$S/ring.py" "$OUT" "$MAIN" "$CARD" "$DORMANT" "$RING"
"$PY" -B "$S/listen.py" "$REPO" "$OUT/VOL-bench.wav"
"$PY" -B "$S/live_vol.py" "$REPO" "$OUT" "$MAIN" "$CARD" "$LIVE"
"$PY" "$S/analyze_live.py" "$LIVE" "$OUT"
```
