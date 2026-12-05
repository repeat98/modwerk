# PERL · Sprint 05 · Recupero del timing

2 dicembre 2026. **MKII NO-GO.** Parent privato `b3639ff92`, milestone VOL indipendente `7c5fdf824`. Modifiche limitate all'osservazione e alla riproduzione offline.

## Le 56 parole ESAI

**PASS_EMULATOR**, fixture storica Octabam e15d081b, stock e attivazione diagnostica del bypass al blocco 100. Il prelievo DMA precede il TX di 4160 tick modellati. Per tutti i 56 frame il seriale, l'indirizzo e il tick di prelievo coincidono fra le varianti. La scrittura di azzeramento a P:$274 precede sempre il DMA. La scrittura del campione a P:$303 segue l'azzeramento di 1243 tick in tutte le 112 osservazioni. In ciascuna coppia quella scrittura cade prima del DMA in una variante e dopo nell'altra. Lo stock arriva prima in 14 casi, il bypass in 42. A fine frame la RAM contiene lo stesso risultato calcolato. Al prelievo e sulla linea TX le parole sono realmente diverse. Sulle 822415 trame la differenza riguarda soltanto la parola 0. MAIN e CUE coincidono per indice.

La causa osservata è l'interazione fra fase del produttore e granularità dell'emulatore. Tutti i 112 segnali DSP di cambio banco arrivano mentre il ColdFire simulato salta un intervallo inattivo. Il segnale cambia di al più 6 tick fra le due varianti. Il ciclo `DspPair::tickSamples` conclude il passo prenotato prima che `Rtos::runLoop` consegni l'interrupt. L'ACK CF $41, il comando DSP $18 e la successiva scrittura possono quindi slittare rispetto al DMA. Al frame 750913 il segnale si sposta di +5 tick, l'ACK di +4157 e la scrittura di +4150. Il DMA legge X:$8000 al tick 3124538214 in entrambe le versioni. La scrittura del valore 4 arriva 4050 tick prima nello stock e 100 dopo nel bypass. Il TX emette rispettivamente 4 e 0. Le tabelle riportano tick del modello, indirizzi e valori senza riallineamento.

**Controllo negativo.** Alterando unicamente il bit 0 sul trasferimento da X:$8000 dopo l'osservazione del prelievo, il confronto rileva tutte le 29 alterazioni previste nei frame selezionati. Le altre 27 letture da X:$8080 restano identiche. Nell'intero WAV cambiano 25701 parole di un solo LSB a 24 bit, tutte nello slot 0. Le catture con le sonde passive conservano i digest WAV storici.

## Avvio stock, base e PERL inattivo

Tre cold boot del binario di laboratorio, stessa scheda Flex, nessun effetto assegnato, RTC disattivato, MAIN 64. I due canali sono attivi, picchi 15952/16111. Il playhead passa da 0 a 6 su tutte le tracce in 35312 campioni del contatore nativo per ciascun run.

| Immagine | Campioni MAIN acquisiti | Primo frame non nullo | Clock nativo al marker ready |
|---|---:|---:|---:|
| Stock | 35316 | 97 | 1019488 |
| Base | 35312 | 96 | 1049072 |
| PERL inattivo, guardia T8 | 35311 | 94 | 1048848 |

Il primo scarto assoluto stock/base è al frame MAIN 96 e quello base/PERL al 94. I tre WAV con PC watch e ring watch coincidono byte per byte con le rispettive acquisizioni senza sonde. I conteggi per canale e le code eccedenti sono in timing.json.

**Causa del ritardo al bootstrap base/PERL.** Il ColdFire deve decomprimere e verificare lo stream .run composto. Con PERL lo stream sottoposto a SHA-256 nello snapshot di boot cresce da 250883 a 257239 byte. Prima di spedire la stessa parola $030000 allo stesso registro host $2000001c, dal PC $4001fc18, il ColdFire esegue 917692 istruzioni aggiuntive nel modello diagnostico. Di queste, 782298 ricadono nei 99 blocchi SHA-256 aggiuntivi e 135208 nel decompressore mw_run_unpack. Restano 186 istruzioni nette in altri percorsi. La misura riguarda solo l'avvio.

Sul DSP A la prima divergenza nel confronto sequenziale diagnostico arriva dopo 48905481 record identici, a frame ESAI 21238. La base esce dal poll del bit HRDF in P:$30010 per leggere HORX a P:$30012, mentre PERL attende ancora la parola. L'uscita slitta di 1042354 tick. Il binario di laboratorio conferma i due contatori di arrivo a P:$30012, 106456250 e 107498604. Nel diagnostico, il primo scarto temporale nel fetch osservato da X:$8000 al frame 21249 vale un tick con entrambe le parole ancora a zero. Stock/base si separano già al frame ESAI 0 nel flusso di PC DSP A diagnostico, al record di indice 24546. Lo stock segue un avvio diverso.

**Limite.** Il binario diagnostico per l'avvio usa sorgenti Octabam f7d72906 e un adattamento delle callback del vendor locale. Il tracciamento completo base/PERL con quel binario si è arrestato dopo il bootstrap. I confronti audio finali provengono dal binario di laboratorio. La differenza di fase al bootstrap è misurata; il collegamento causale fino ai frame MAIN 96 e 94 resta aperto. Il prossimo esperimento minimo è marcare sul medesimo clock il primo trigger Flex, la prima scrittura non nulla dello stem e il corrispondente prelievo MAIN nelle due immagini base/PERL. Discriminerebbe uno spostamento del trigger da uno nel successivo percorso di rendering. Nessuna correzione di timing applicata.

## Latenza del build finale con guardia T8

**PASS_EMULATOR** per tre gesti reali a 44100 Hz. Confronto con controllo inattivo. Le due chiusure recuperate hanno WAV multitraccia grezzi identici ai run completi, sia attivi sia di controllo. La riapertura richiedeva completare la coppia interrotta.

| Rilascio F | Inizio rampa in campioni | Prima differenza sullo stem | ms |
|---|---:|---:|---:|
| T3/B chiude | 32 | 75 | 1,70 |
| T5/A chiude | 752–768 | 807 | 18,30 |
| T5/A riapre | 0–16 | 51 | 1,16 |

Tutte e tre le rampe durano 44100 campioni, con zero errori registrati. Su T3 il primo scarto MAIN e CUE è al campione 77 dal rilascio. **807 campioni è il massimo osservato su tre gesti. Il limite peggiore rimane da dimostrare.**

## Riproduzione e reperti

Usare la fixture Flex e le ricette private di Sprint 03/04 per scheda, immagini e simboli. captures.json registra gli SHA-256 di tutti gli input e dei file presenti in PERL-lab/sprint05-captures.zip. Il pacchetto contiene WAV MAIN e multicanale, eventi, marcatori e tracce. Le immagini firmware restano negli input privati del laboratorio.

1. Per l'osservatore storico costruire `producer.py OCTABAM PERL_DRAFT WORK`, poi `frame_irq.py WORK CF` e `all_windows.py WORK CF ../sprint03/stock1.ring ALL`. Eseguire `sprint03/capture.py ALL STOCK CARD DORMANT OUT stock1|late1` con cartelle separate. Il controllo negativo usa FETCH_NEGATIVE_CONTROL=1 sul run stock1 con l'osservatore di probe.py.
2. Per il confronto finale usare `sprint04/gesture.py EMU IMAGE CARD SYMBOLS OUT --play --main-only`. Per le sonde passive usare `panel_trace.py ../sprint04/gesture.py EMU IMAGE CARD SYMBOLS OUT`. Per le latenze usare il confronto di Sprint 04 con i tre gesti, attivo e controllo.
3. Per verificare i risultati storici su una nuova acquisizione usare evidence.py e causality.py con directory radice delle catture e di output. La tabella causality.csv permette di controllare direttamente ogni ordine di scrittura. boot_edge.py arresta il diagnostico all'uscita dal poll; boot_summary.py confronta le sue misure con il binario di laboratorio. I profili PC compressi sono nell'archivio.
4. cost.py e static_card.py sono reperti del lavoro interrotto. Nessun nuovo PASS di risorse, Static o hardware deriva da questa ripresa. Filtri e SYNC restano fuori dal milestone.
