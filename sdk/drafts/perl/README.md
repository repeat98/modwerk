# PERL · Endrew

Draft privato per Octatrack MKII, OS 1.40C. Il pannello e il processore residenti si compongono con il core del banco privato.

## Suonare

1. Su AMP MAIN, girare F da zero: a sinistra OUT, a destra IN. Ogni unità vale un secondo. Scatti consecutivi distanti meno di 90 ms si sommano; al primo aggiornamento successivo alla pausa parte un solo comando con la durata scelta. Sullo stesso lato ulteriori scatti spostano il controllo senza riavviare la rampa. Per invertire, passare dal centro. Un delta accelerato si arresta a zero.
2. A zero un OUT in corso o terminato rientra dal livello corrente con il tempo IN della traccia. Un IN già in corso prosegue. Se il giro torna al centro prima del lancio, l’OUT viene annullato. Da zero, tenere F e girarlo richiama i tempi indipendenti IN/OUT del SETUP. Il clic semplice apre PERL SETUP; il rilascio del dito non impartisce un comando audio.
3. Il clic su F apre il popup da AMP MAIN o AMP SETUP. NO torna alla pagina di origine. A regola IN, B regola OUT, C sceglie la modalità, D il cutoff, E la risonanza e F la curva. Nel disegno a sinistra allungare OUT estende la discesa verso destra. Le curve disponibili sono LIN, EXP e S.
4. Su AMP MAIN il nome resta FADE per VOL, LP o HP per i filtri puri e PERL per VOL+LP e VOL+HP. Il valore firmato indica durata e direzione. FUNC lascia visibile il parametro su AMP MAIN e mantiene la gestione stock dei gesti. SCENE conserva XVOL.
5. Le 128 posizioni di CUT coprono 20–20.000 Hz. Le sei posizioni di RES corrispondono a Q 0,5 / 0,6 / 0,75 / 1 / 1,25 / 1,5. Il filtro conserva la normalizzazione storica. I parametri spettrali entrano quando si parte da dry e restano attivi durante l’inversione. Nelle modalità combinate lo stesso inviluppo controlla anche il guadagno fino al silenzio.

I lock per step sono una proposta di estensione della base. Il prototipo host è separato dal modulo riproducibile sulla macchina. Questa versione sperimentale richiede il core privato corrispondente. Il riferimento hardware del 4 dicembre resta `40c10d68e`.

## Stato e durata di vita

L’inviluppo usa il numero di campioni trascorsi. Il banco dura per la sessione, senza scritture nei parametri AMP, nel Part o nel progetto. Per l’integrazione audio l’intenzione è proseguire su retrigger, cambio pattern o Part e STOP mentre avanzano i frame, e reinizializzare all’apertura di un progetto. Il pannello aggiorna gli otto stati dal contatore campioni nativo (incrementi di 16). Il processore agisce sullo stem pre-FX della composizione privata. Il reset su cambio progetto resta da qualificare. Il salvataggio dei default e la gestione delle altre macchine restano aperti.

[Prove, comandi e checklist](TESTING.md) · [Decisioni DSP e fonti tecniche](PERL_RESEARCH.md) · [Provenienza e licenze](PERL_PROVENANCE.md)

Il [checkpoint Sprint 03](sprint03/SPRINT03.md) include fade VOL SEC LINEAR su T3/B e T5/A nel progetto Flex con comando del banco, audio comparabile e misure di timing. Questo era il limite dello Sprint 03.

Il rilascio reale di F controlla VOL LINEAR SEC su T3/B e T5/A nel progetto Flex senza effetti. Rapporto, latenze e limiti in [Sprint 04](sprint04/SPRINT04.md).
