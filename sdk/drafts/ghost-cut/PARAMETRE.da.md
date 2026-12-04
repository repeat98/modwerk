# Ghost Cut: parametre

Ghost Cut ligger i **FX2** på et audiospor. Vælg den med **FUNC + FX2**, og tryk **FX2** for at skifte mellem hovedsiden og SETUP. Den optager løbende op til 353 ms af sporets lyd. Når du griber et stykke, gentager den det, indtil du slipper.

| Side | Parameter | Hvad den gør |
| --- | --- | --- |
| Hoved A | **LEN** | Vælger længden af det **næste** loop: 1/64, 1/32, 3/64, 1/16, 3/32, 1/8, 3/16 eller 1/4 node ved projektets tempo. En længde over 353 ms halveres, til den kan være i bufferen. Et loop, der allerede spiller, beholder sin længde. |
| Hoved B | **GRAB** | Ved **96–127** griber den et loop; ved **0–32** slipper den det med en kort fade. Værdierne imellem holder den nuværende tilstand. Lås GRAB i en scene for at gribe og slippe med crossfaderen. |
| Hoved C | **RATE** | Bestemmer afspilningshastigheden fra **¼×** til næsten **4×**. **0** er normal hastighed. I TAPE følger tonehøjden med hastigheden; i GRAIN kan PTCH styre tonehøjden særskilt. |
| Hoved D | **PTCH** | Tonehøjde i **GRAIN**, fra **−24 til +24 halvtoner**. **+12** er en oktav op. TAPE bruger ikke denne parameter. |
| Hoved E | **DRFT** | Lader et andet læsehoved vandre op til et halvt loop væk fra det første. I TAPE høres de to hoveder i venstre og højre side. **0** giver ét hoved. |
| Hoved F | **MIX** | Blander det frosne loop med den oprindelige lyd. **0** er helt tørt, **127** er kun loopet. |
| SETUP A | **ENG** | **TAPE** giver klassisk båndagtig hastighed og tonehøjde sammen. **GRAIN** holder tonehøjden fra PTCH adskilt fra hastigheden i RATE. På en privat testpakke kan de stå som **0 = TAPE** og **1 = GRAIN**. |
| SETUP B | **CAPT** | **AUTO** griber den seneste LEN. **MAN** optager den næste LEN, mens sporet fortsætter tørt, og starter derefter loopet. **OFF** stopper ringens optagelse, så GRAB bruger det, der allerede ligger i den. |
| SETUP C | **GRN** | GRAIN-motorens kornlængde, cirka **10–79 ms**, højst en fjerdedel af loopet. Kortere korn lyder mere hakkede; længere kan smøre transienter ud. TAPE bruger ikke denne parameter. |
| SETUP D | **MOTN** | Hvor langsomt DRFT bevæger sig: én trekantbevægelse over **¼, ½, 1, 2, 4, 8, 16 eller 32 takter** ved projektets tempo. |
| SETUP E | **DIR** | **FWD** spiller frem, **REV** baglæns, og **PEND** spiller frem og tilbage. |

**Hurtig start:** Lad et audiospor spille. Sæt LEN til 1/16, GRAB over 96 og MIX til 127. Drej RATE, mens loopet kører. Sæt GRAB under 32 for at vende tilbage til sporet. Prøv derefter ENG = GRAIN og PTCH = +12, eller sæt GRAB til 127 i scene B og 0 i scene A.

**På steps:** En låst GRAB kan starte loopet på en trig, og LEN vælger længden ved det næste greb. Loopet slipper ikke automatisk efter et antal sequencer-steps; slip det med GRAB eller den modsatte scene.

**Begrænsninger:** Loopet er mono, bortset fra TAPE med DRFT i stereo. RATE over 1× har intet anti-alias-filter, så høje frekvenser kan folde. GRAIN kan udglatte korte anslag.
