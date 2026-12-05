# PERL · ricerca tecnica

Pagine del PDF locale, numerate da 1. I riferimenti sono stati estratti da nove PDF leggibili della biblioteca e dell’archivio personale. Le colonne distinguono ciò che descrive la fonte dalla decisione progettuale. Nessun listato dei libri è incorporato.

| Libro | Capitolo / pagina PDF | Riscontro nella fonte | Applicazione e decisione PERL |
|---|---|---|---|
| W. Pirkle, Designing Software Synthesizer Plug-ins in C++ | 7, 121, 124, 128, 130 | Stati, segmenti, condizioni di fine e retrigger dell’inviluppo | Stato per traccia, nuova origine al valore corrente, ultimo campione assegnato esattamente all’estremo |
| W. Pirkle, Designing Audio Effect Plugins in C++ | §2.5.2, 75–76 | I cambi discreti di controllo richiedono smoothing | Il gesto sceglie un bersaglio, il guadagno cambia per campione |
| V. Zavalishin, The Art of VA Filter Design | 2–4, 42, 65, 72, 107, 117 | Integratore trapezoidale, prewarping e retroazione risonante | SVF TPT come riferimento flottante. Nel DSP si quantizza la sezione equivalente a coefficienti fissi durante ogni blocco, con tabella della frequenza prewarped |
| U. Zölzer, DAFX | 2, 55, 76 | Aggiornamento dei coefficienti al variare della frequenza, esempi di filtri variabili | Prove su una traiettoria di cutoff con memoria del filtro continua, oltre alle misure statiche |
| R. Lyons, Understanding Digital Signal Processing | 6, 270–271; 12, 550 e 579; 13, 589 | Cicli limite, formati interi ed economia delle operazioni | Resto di quantizzazione conservato nel filtro, oracolo intero e rumore seguito da silenzio. Ottimizzazioni accettate dopo conteggio delle istruzioni |
| S. Smith, The Scientist and Engineer’s Guide to DSP | 4, 83; 19, 335; 28, 519 e 528 | Rappresentazione con segno, stato ricorsivo e costo dei loop DSP | Saturazione, due storie indipendenti L/R e conteggio del kernel stereo reale |
| E. White, Making Embedded Systems | 5–6, 123, 128, 173 | Gestione di eventi, interrupt e race sui dati condivisi | Configurazione distinta dallo stato in movimento. Un collegamento fra CPU e DSP deve consegnare un comando completo al confine del blocco |
| J. Grenning, Test Driven Development for Embedded C | 3–5, 77–88; 7–9, 154, 158, 174 | Test su host, sostituzione delle dipendenze e osservazione delle chiamate | Tempo iniettato avanzando campioni discreti, confronto separato con le istruzioni DSP e con il vero binario ColdFire |
| Elektron, Octatrack MKII User Manual, OS 1.40A | 20, 36–37, 53–54, 58–59, 76 | Pressione e rotazione, traccia master, scene, XVOL, AMP MAIN/SETUP, SILENCE TRACKS e START SILENT | Rilascio senza rotazione per eseguire, priorità a SCENE e ai trig, esclusione master. Verifica visiva separata sul firmware 1.40C |

## Scelta del punto audio

- **A · guadagno nativo.** Mute Modes individua nella copia DSP per frame le parole +6 e +10 che, azzerate, silenziano la sorgente lasciando avanzare la voce. +2 e +4 possono arrestarla. Il watch stock su un progetto Flex ha registrato il writer a 0x4000ced4 su 0x80000116, con valore 0x4000. Octabam documenta parole AMP impacchettate e il morph delle scene prima di 0x4000cf4a. Il test di azzeramento e il singolo valore osservato non dimostrano un moltiplicatore lineare stereo. Prima di scegliere questo percorso servono sweep di guadagno misurati su L/R, bilanciamento, scene e retrigger.
- **B · filtro nativo.** I filtri trovati sono effetti con stato legato allo slot o alla voce del modulo. Manca una seconda istanza per traccia con memoria e coefficienti di proprietà di PERL.
- **C · inserzione SDK.** Il ledger assegna il sito 0 pre-FX1 al key bus esclusivo. Core A serve T5–8, B T1–4. A P:$004a7 e B P:$0029c precedono FX1, X:$420 identifica la traccia. Il punto 2 viene dopo entrambi gli insert. Il punto 5 permette la sostituzione della sorgente prima della sua lettura. Nessuno dei tre offre l’operazione richiesta su PCM stock già prodotto con due insert liberi.
- **D · nuova integrazione.** Il percorso da qualificare è un callback componibile sul buffer dopo la sorgente, prima di FX1, sui due core. Occorre fissare l’ordine rispetto al key bus, riservare stato per traccia nel ledger e misurare il caso quattro tracce per core. I registri clobbered dai kernel sono dichiarati nei sorgenti. Gli indirizzi di banco usati dai test sono memoria privata del simulatore. Nessun nuovo sito è attivato sullo strumento.

## Scelta del kernel

Un polo richiede meno operazioni ma non realizza la risonanza richiesta. Il TPT/SVF flottante offre un riferimento controllabile durante la modulazione. La sezione biquad a due poli implementata sul 56300 usa cinque coefficienti Q2.22, quattro campioni di storia e un residuo per canale. Coefficienti ogni 16 frame, mix per campione e ritorno graduale al dry negli ultimi 5% di apertura. Il controllo dei coefficienti usa ancora double sul banco host. Il costo del suo trasferimento o di un’implementazione intera sul target rimane da misurare.

A 120 s il contatore raggiunge 5.292.000 frame. La DDA conserva quoziente e resto, quindi non perde i passi frazionari. Il kernel LINEAR può avanzare autonomamente dopo il comando. EXP e SMOOTH sul banco ricevono il profilo calcolato dal controller. I conteggi eseguiti e le verifiche di precisione sono in [TESTING.md](TESTING.md).

Gli otto libri sono nel volume locale `/Volumes/HARD DISC 03/BOOKS`. Il manuale consultato è `/Volumes/HARD DISC 03/Personal Archive/Downloads/PDF/Octatrack-MKII-User-Manual_ENG_OS1.40A_210414.pdf`. La numerazione della tabella si riferisce ai file PDF, incluse le pagine introduttive.

**Risultato sperimentale successivo per A.** Le prove strumentate di dimezzamento ai due offset sono state eseguite 4.423 volte ciascuna nel run misurato e hanno restituito il WAV stock bit per bit. PERL non adotta questa via per il volume. L’esperimento con indirizzi, comandi e hash è in TESTING.md.

## 2 dicembre 2026 · Durata musicale richiesta da Peryl

[REPORTED] Andrea riferisce che Peryl conferma il massimo di 120 secondi e chiede durate a tempo, fra cui 1/2, 1/4 e 1/8. SEC conserva 1–120 s. SYNC proposto comprende divisioni e più battute al BPM master. PAT, frazioni o multipli della lunghezza del pattern, attende chiarimento dell’artista. Conservare segno per OUT/IN, richiamo dal centro e lancio al rilascio. Il feedback riguarda la durata. Il gesto avvia la transizione anche fra due beat.

| Lettura effettiva | Riscontro | Impatto per PERL |
|---|---|---|
| Pirkle, *Designing Software Synthesizer Plug-ins in C++*, §§6.5–6.7, pp. 76–78 stampate | §6.5 associa indici discreti a durate musicali e le converte con il BPM. §6.6 quantizza il valore di un segnale. §6.7 configura una rampa con estremi, durata e frequenza di campionamento. | Usare il valore assoluto di F come indice della durata e il segno per la direzione. La griglia dei valori è indipendente dall’istante di lancio. Riutilizzare la fase e le curve esistenti. |
| Cipriani/Giri, vol. 2, Interludio C, estratto italiano 2013, §IC.1 pp. 129–134 disponibili | Il metro in quarti segue il tempo del transport. A 60 BPM il timer misura 1000 ms per quarto. L’esempio distingue clock attivo, metro attivo e intervallo misurato. Il corpo di §IC.2 manca nell’estratto locale e nell’anteprima dell’editore. | Verificare durata e istante d’avvio con misure indipendenti. La semantica di STOP è una decisione PERL ancora aperta. Nessuna deduzione attribuita a §IC.2. |
| White, *Making Embedded Systems*, cap. 4, Timer Pieces, pp. 111–115 stampate | Frequenza del clock, divisore e confronto intero fissano la risoluzione e l’errore di periodo. | Usare i campioni trascorsi e conservare il resto fra blocchi, verificando endpoint e wrap del contatore. Evitare un secondo timer periodico. |
| Manuale MKII OS 1.40A, §§11.4.6 e 12.15, pp. 59, 78–79 | AMP SYNC lega l’inviluppo AMP al BPM. In modalità per-traccia lunghezza e moltiplicatore sono indipendenti dal master. INF lascia ciclare le tracce senza riavvio generale. | Leggere il tempo effettivo in sola lettura. Non usare il bit AMP SYNC come preferenza PERL. Per PAT occorre stabilire con Peryl se intende ciclo traccia o master. Con master infinito manca una durata master finita. |

**Infrastruttura 1.40C.** Nel checkout, sdk/octabam/tools/emu/emu_frames.py identifica tempo24 e shadow; sdk/octabam/tools/harness/dsp_host/dsp_host.cpp documenta la pubblicazione nel frame FX a r6+$13. Il pannello PERL legge già il contatore campioni nativo (TESTING.md). Il descrittore binario del selettore a due stati usato anche da AMP SYNC è documentato in verify_analog_bassdrum_ui.py. Questi riscontri offrono una sorgente di BPM e un precedente UI. Resta da tracciare il calcolo di durata AMP sul firmware e verificare il valore di tempo durante clock esterno e cambi pattern prima di riutilizzarlo. Il puntatore ai parametri FX è valido nel contesto FX; il callback pre-FX richiede una propria verifica.

**Ipotesi di implementazione dopo l’integrazione.** Per una durata D in quarti, accumulare per ogni intervallo di N campioni la frazione N × BPM / (60 × sampleRate × D). Mantenere la fase al cambio di tempo, alzando o abbassando la velocità dal blocco successivo. Applicare la curva esistente alla fase. A 120 BPM, 1/8, 1/4 e 1/2 valgono 0,25, 0,5 e 1 s; una battuta di quattro quarti vale 2 s. Per più battute rendere esplicita la convenzione metrica. Test richiesti: rampa BPM continua, cambio a metà fade, avvio fuori griglia, inversione, endpoint, STOP/PLAY e clock esterno perso, scale per-traccia diverse e regressione SEC bit per bit. In STOP valutare la prosecuzione al BPM corrente per conservare la risposta live del gesto. È una proposta da verificare.

## Sprint 03 · timing, trasporto e decisione musicale definitiva

Il log Octabam associa la dicitura transport start al primo comando host al DSP. Marcare startTransportLive e il dispatch di ciascuna traccia distingue 230 frame di anticipo prima dell’ingresso nel driver e altri 10 prima dell’attacco. Con inserzione al blocco 100 il confronto MAIN/CUE copre tutta la cattura a pari indice. Le 56 differenze della parola 0 si osservano all’uscita ESAI pur con identico contenuto del ring RAM al completamento del frame. Prove e limiti in [Sprint 03](sprint03/SPRINT03.md).

La variante più piccola dimostrata sul banco chiama il key bus originale seguito da linear.asm con un unico ingresso. Il controller on-demand tiene il bus per Sidechain o per un effetto reader nominato nella banca. Il trasporto stream esistente serve righe registrate di effetti; l’ammissione slotless del controllo resta da implementare. Il fade nativo su A/B è riproducibile con comandi della fixture.

Decisione di Andrea secondo il feedback di Peryl del 2 dicembre: SEC da 1 a 120 secondi. SYNC sul master in 1/16, 1/8, 1/4, 1/2 e 1, 2, 4, 8, 16, 32, 64 battute di quattro quarti. Nessun tetto in secondi per SYNC. Gesto al rilascio, durata indipendente da scala traccia e lunghezza pattern. PAT rinviato.

## Sprint 04 · verifica sul checkout 8c9fffa73

Il brief locale del 2 dicembre (SHA-256 2b38182ee2f74023fd71a6b86e0594b8d28a617c0d7c7a76d2b8047cb67ef07f) descrive un solo proprietario del sito pre-FX1. In resident_dsp.py, assemble_resident crea il ramo dormiente hsc_tap e il descrittore CAS del key bus. Il gruppo di sctap pubblica il segnale prima della trasformazione PERL in-place. chain_layout implementa sostituzione di sorgente e uscita dallo stock. Non fornisce un contratto di trasformazione PCM.

L'allocatore mw_engines_area_claim e il trasferimento dl_upload_start sono separabili dallo slot FX. L'allocatore trattiene e restituisce 113 parole P per core nel progetto Flex con i 16 ID FX a zero. La registrazione di un consumatore al confine del blocco resta da dimostrare. Il linker di moduli espone soltanto la regione SPATIALIZER del core A. La ricomposizione della base con build_core.py consente invece di rigenerare gli stub residenti A e B.

Euclid legge il master a 0x4610757c in hooks.s e passa la fase a eu_clock_update. EU_QUANTUM vale 1323000. Il quarto vale 63504000 unità, il sedicesimo 15876000 e 64 battute 16257024000. L'accumulatore per una durata completa richiede più di 32 bit. Rimangono da qualificare wrap e correzioni prima di usare i delta nell'unico inviluppo PERL. Profilare il biquad esistente dopo VOL.

La composizione PERL riserva ora quattro record per core e consuma il comando prima di elaborare il blocco. La contesa con le letture a bit del meter spiega i 52400 campioni di attesa osservati su T5. Con il lettore sospendibile tra i bit l’attesa osservata è di 752 campioni. La lettura del flag stock MASTER a 0x80000034 ha larghezza byte. Nel test a otto tracce i tre byte successivi contengono valori estranei al flag. Misure e varianti in sprint04/SPRINT04.md.
