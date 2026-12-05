# PERL · Sprint 04 · MKII emulato, OS 1.40C

## Risultato

Il rilascio del vero encoder F modifica il PCM di T3/DSP B e T5/DSP A nel progetto Flex SIGNAL. I sedici ID FX restano a zero. Il checkpoint privato del ponte è 850f7a249 e quello della prima registrazione VOL è 7c5fdf824, discendenti di 8c9fffa73. Il banco UART invia tasti e rotazioni e legge lo stato della macchina. Il caricamento dei record DSP e l'elaborazione avvengono nel firmware emulato.

## Composizione

Il test libero riserva e rilascia 113 parole P su ciascun core in due tick nativi. Le capacità riportate sono 4706 e 4872 parole. La riserva osservata percorre 0, 113, 0. Un test host usa resident_engines.c per verificare due span disgiunti, il rifiuto di una richiesta sovrapposta per esaurimento e il successivo rilascio.

Per il primo prototipo integrato, una composizione privata riserva 24 parole P per core dalla nascita della base. Il loader tiene lo span nel ledger e nella propria capacità riservata. Dopo la copia iniziale delle operazioni del ricevitore DSP nella sua finestra, il primo frame azzera quei 24 word. Un'area appena assegnata in cima alla regione può contenere dati della copia di boot. Il controllo su base e sorgenti generati richiede il proprietario previsto e una sola guardia pre-FX1. La durata della riserva fissa coincide con quella dell'immagine. Il rilascio dinamico è verificato solo nella fixture dell'allocatore.

Il dispatcher chiama prima hsc_tap, compreso il ramo dormiente; il key bus conserva il puntamento CAS originale. Il PCM resta sul percorso della traccia prima di FX1. Gli eventi del pannello pubblicano il record completo in uno dei due buffer prima di aggiornare la sequenza. Quattro record di sei parole per core passano nel trasporto WRITE della base. La variante VOL include direzione, curva, modo, durata, quoziente, resto, traccia e sequenza nei sei word. Il timestamp del gesto resta nel record ColdFire. Il consumatore controlla la sequenza all'ingresso del blocco. La prima chiusura e la riapertura di T5 hanno sequenze distinte. Una pressione con rotazione seguita da rilascio conserva la sequenza.

Il DSP impiega il kernel LINEAR esistente con gli accessi allo stato specializzati per P, senza reclamare X di proprietà incerta. Lo stato di partenza di ogni rampa è il guadagno effettivo della traccia. Il profilo di test impiega 358 parole P nel wrapper e nei suoi dati, 24 per la mailbox per core, oltre alla breve inizializzazione nel ricevitore. Il profilo che osserva solo il tap occupa 18 parole P. Gli indirizzi e le dimensioni sono calcolati dal build.

## Misure e limiti

Il primo build con sola consegna dal tick aveva latenze al primo campione diverso dello stem pari a 50613, 52041 e 484 campioni per T3 OUT, T5 OUT e T5 IN. Nel test successivo il rilascio chiama subito il servizio, riusando l'azzeramento già eseguito al boot. In prompt.json sono riportate le misure di questo build. L'istante di avvio della rampa si ricava dal contatore nativo campioni e dalla durata residua osservata in P. Lo stem e MAIN/CUE si misurano nella cattura a 16 bit con origine letta dal medesimo contatore al comando audio start. Questa associazione può risentire della granularità del blocco di 16 campioni e della quantizzazione PCM. Nessun offset è applicato ai confronti audio. Nel caso T5 IN, il primo campione udibile identifica l'uscita dallo zero già ottenuto mediante il precedente rilascio.

Le tre catture del build a invio diretto contengono rispettivamente 97152, 97152 e 97151 frame per variante. Le sei tracce estranee totalizzano zero differenze stereo rispetto al controllo inattivo. La seconda chiusura lascia T3 chiusa come richiesto. Con T5 nuovamente aperta, gli ultimi 512 frame di T5 coincidono sui due canali con il controllo. Il registro del guadagno raggiunge zero oppure 0x800000 (unità in Q1.23 negativo). I WAV in questa cartella concatenano gli stem T3 OUT, T5 OUT, T5 IN, allo stesso livello digitale.

La breve cattura MAIN del wrapper passivo coincide a pari indice nei 35321 frame stereo con il controllo ricomposto. Il wrapper con ricevuta per traccia ha il primo campione non nullo al frame 96, contro 87 nel controllo. La sua cattura è più corta di sette frame. Il pregresso scarto di 56 parole ESAI e i marker dell'anticipo di boot di Sprint 03 rimangono in SPRINT03.md. Una corrispondenza dei soli campioni riallineati non qualifica il bypass.

PASS_DSP per la chiusura, l'inversione a metà rampa e la riapertura esatta con il nuovo eseguibile DSP nel banco. Il banco Sidechain verifica valori di detector, monitor, registri e PCM con nessuna, due e otto tracce attive. Il costo aggiuntivo misurato varia da 84 a 89 istruzioni per chiamata inattiva e da 824 a 829 per blocco durante le otto chiusure testate, fino a 878 al comando. L'altro profilo misura 936 istruzioni totali nel blocco di inversione. Il profilo per opcode con avanzamento esplicito è riportato sotto. Il filtro e il mix preesistenti restano a 1094 istruzioni ogni 16 frame stereo nel banco isolato.

BLOCKED per qualificazione MKII. Restano da verificare domanda concorrente e sovraccarico della coda, comportamento inattivo a indice assoluto, progetto emulato con Sidechain realmente configurato, scene/p-lock, Static, T8 MASTER, cambi Part/pattern, salvataggio, margini sul chip e con effetti pesanti. Il build finale invia le due celle ColdFire in ordine, conserva i comandi accettati e rifiuta il terzo rilascio finché la coda della traccia è piena. Il test host verifica anche il wrap. Le condizioni di pressione in un progetto complesso restano da qualificare. LP/HP/PERL ed EXP/SMOOTH nel percorso PCM e SYNC attendono la qualifica del ponte VOL.


## Chiusura della misura sul trasporto

Il primo T5 OUT provava a ottenere il canale a partire dal campione ColdFire 1247392. La WRITE è partita solo a 1299792, dopo 73 tentativi. La pagina di carico legge tre parole del meter mediante 72 PEEK successivi; peek_tick ritirava una risposta e prenotava il bit successivo nello stesso tick. La composizione privata lascia completare quel bit e conserva la posizione del lettore durante la WRITE musicale. Il test successivo riduce la prenotazione T5 OUT da 52400 a 752 campioni. La pubblicazione ColdFire di T3 OUT e T5 IN raggiunge il trasporto nello stesso campione registrato per il rilascio.

| Gesto reale | Avvio rampa, campioni dal rilascio | Primo campione distinguibile nello stem | Millisecondi nello stem |
|---|---:|---:|---:|
| T3 OUT, B | 32 | 75 | 1,70 |
| T5 OUT, A | 752–768 | 807 | 18,30 |
| T5 IN, A | 0–16 | 51 | 1,16 |

MAIN e CUE divergono dal controllo al campione 77 per T3 OUT. Per i due gesti successivi T3 è già chiusa e il mix differisce già all'inizio della cattura. L'effetto aggiuntivo di T5 è isolabile sul suo stem. Tutte le durate richieste sono 44100 campioni e i tre record raggiungono il rispettivo endpoint. Il contatore di errori della base è zero. Risultati, origine e numeri di sequenza in measured.json; ricevute e progressione del guadagno in evidence.json. Le sei tracce estranee totalizzano zero parole diverse in tutti i 291380 frame osservati.

Il modello di costo per opcode dell'interprete, eseguito con il loop hardware avanzato istruzione per istruzione, stima 317 cicli per il wrapper inattivo con tap dormiente (6 per il tap solo), 2681 durante la chiusura e 2941 al comando di inversione. Sono stime nel modello del banco. I costi fisici, lo slack in presenza di effetti pesanti e la capacità del pacchetto completo restano da provare.

Un esperimento ulteriore tentava di far ritirare subito al meter il bit già completato nel callback del rilascio. Il controllo MCF54455 ha respinto due build per indicizzazione a word non supportata in modwerk_dsp_tick (bclr %d2,%a0@(70,%d0:w)). Nel checkpoint è conservata la variante che cede il canale tra due bit e supera il controllo del target. La composizione finale della sola base è 851208 byte con 504 byte residui nello slot calcolato dal builder. Il modulo PCM è stato collegato come MAIN per l'emulatore. Lo spazio residuo della base da sola non qualifica un aggiornamento MKII.


## Ultimi controlli di integrazione

Nel progetto Flex il byte MASTER di T8 vale zero mentre i byte adiacenti contengono 0x40. Il firmware stock legge questo flag a byte. Corretta la guardia che leggeva una word, tutti gli otto rilasci raggiungono il rispettivo core. Le otto ricevute valgono uno, le otto rampe sono contemporaneamente in corso e gli errori del loader sono zero (eight.json). Questa prova usa il build con la correzione T8. Il confronto audio T3/T5 precede la sola correzione alla guardia T8. Una seconda pressione e rilascio reali su T3 durante la transizione inverte la direzione e la rampa raggiunge l’apertura completa (reversal.json). La prova separata con MASTER_TRACK=1 legge il byte 0x01: F su T8 lascia tutte le ricevute a zero con trasporto in esecuzione (master.json).

Il confronto assoluto stock/base/inattivo usa MAIN stereo non nullo, --main-level 64 e la stessa sequenza di tasti. stock-base.json contiene onset, lunghezza, picco, differenze a pari indice e marker nativi. I contatori di playhead iniziano a zero e raggiungono sei per tutte le tracce. Il vincolo di trasparenza dal boot resta aperto. I WAV dimostrativi sono concatenazioni dei tre stem su cui avviene il gesto.

La base aggiuntiva con la sola policy Sidechain ha superato la verifica di layout. I due indirizzi importati dal controller coincidono anche dopo il link del MAIN privato. La fixture dedicata assegna il compressore FX2 a T5 in tutti i Part. Il banco DSP resta la prova di equivalenza del detector e del monitor.

Rileggendo le 56 coppie originali alle due metà del ring emerge un vincolo ulteriore: in tutti i casi una cattura trasmette zero e l’altra esattamente il valore non nullo della stessa RAM osservata. Lo stock trasmette zero in 42 casi, il bypass in 14. Gli offset di banco sono 0 in 29 casi e 128 in 27, tutti i frame hanno indice modulo 16 pari a uno. La prossima sonda di timing utile è al prelievo DMA, prima della scrittura nel registro ESAI. I log attuali leggono la RAM al completamento del frame (esai.json).


La fixture del compressore è stata installata tramite il normale UploadSession dopo il tick 900 di boot. Il controller restituisce il modulo 95cff696 in inventario. All’avvio dalla scheda e dalla CS1 salvate, lo slot torna ACTIVE (6), T5 conserva FX2=0x18, la pagina espone KEY/KGN/KBAS/KWID e kb_wanted vale uno. Il registro controller del MAIN composto si trova 8192 byte oltre quello della sola base: la sonda usa la mappa del MAIN. Il test di inversione su T3 riesce anche in questo progetto. Nella coppia con detector, i due clock iniziano a 1448704 e i due stem T5 coincidono in tutti i 97152 frame stereo mentre T3 chiude. MAIN e CUE cambiano. Picco del controllo T5 878/873, errori del loader zero (sc-install.json, sc-audio.json, sc-reversal.json).

Il build dello stadio VOL rifiuta al pannello i rilasci nelle modalità o curve non collegate. Questo evita che un record non supportato interrompa la rampa già in corso. Il test entra in PERL SETUP, seleziona LP e verifica che la sequenza rimanga zero. Dopo il ritorno a VOL il gesto produce una ricevuta sul DSP B (supported.json).

Il biquad esistente usa cinque parole di storia per canale, più cinque coefficienti Q2.22 per blocco. Quattro tracce stereo richiedono 40 parole di storia indipendenti per core. Il percorso mix richiede anche il dry stereo del blocco. La prenotazione PERL attuale fornisce memoria P e il buffer X disponibile contiene il PCM in-place. Per riusare i due kernel invariati serve uno span X con proprietà e durata dimostrate per storia, coefficienti e scratch. L’integrazione LP/HP/PERL è aperta; il prossimo esperimento sintetico è la verifica dello spazio dati prima della chiamata al biquad originale su una sola traccia.


Con MON salvato su ON e KEY=T3, la lane FX2 nativa di T5 dopo il riavvio è [0,3,3,64,0,127]. La coppia parte dal medesimo contatore 1449024. La ricevuta del comando T3 passa a uno nella versione attiva. T5 resta identica su tutti i 97107 frame stereo mentre T3 chiude. Picco del monitor 1266/1266; nessun errore del loader (sc-monitor.json). Nella prima variante di navigazione l’overlay FX2 intercettava il successivo gesto F: la ricevuta zero ha escluso quella coppia dal risultato. La prova finale usa lo stesso percorso AMP di entrambi i controlli positivi.
