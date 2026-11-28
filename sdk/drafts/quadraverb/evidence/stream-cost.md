# Quadraverb: the stream a program, and the ColdFire it is predicted to cost (28 November 2026)

Model: ~/.cache/modwerk-local/quadraverb/cheap-copy-cost.py's cheap() counts and its recalibration (CPI 1.2, uncached read 20, buffered store 2.3, line fill 32.7, fixed 7.4k cycles in use), with the fixed part read as the port: 7408 / 512 = 14.5 cycles a halfword the lane moves (both directions); plus the deferred record's own +2.1 points (the unit: +15.2 in use for 10 against the cheap copy's +13.1). 95,800 cycles a frame.

Halfwords a frame each way (in: to the DSP, out: from it, beside the out-block's tag and K); the lane: what the channel's transfers move with the lane sized to the program (in rounded to 32, out + 2 to 16). Points of CPU in use, Quadraverb alone on one FX2: **today** (greedy plan, lane at the record's most, 512 halfwords for every program), **plan** (knapsack plan, lane at the most, 512), **sized** (knapsack plan, lane sized to the program, as `stream_use` and the base on `work/stream-use` do once a program runs).

| Index | Program | Kind | In, out today | In, out planned | Lane sized | Today | Plan | Sized |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 00 EQ+CRS+DLY+RVB | sweep | 164, 96 | 164, 80 | 288 | 14.1 | 13.9 | 10.5 |
| 1 | 01 PRE EQ REVERB | sweep | 251, 80 | 251, 80 | 352 | 14.9 | 14.9 | 12.5 |
| 2 | 02 POST EQ REVERB | sweep | 251, 80 | 251, 80 | 352 | 14.9 | 14.9 | 12.5 |
| 3 | 04 STEREO  CHORUS | sweep | 68, 64 | 68, 64 | 176 | 12.4 | 12.4 | 7.3 |
| 4 | 05 STEREO  FLANGE | sweep | 21, 16 | 21, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 5 | 06 PINGPONG DELAY | static | 34, 32 | 34, 32 | 112 | 11.5 | 11.5 | 5.4 |
| 6 | 07 DETUNE  +12 | pitch | 82, 80 | 82, 80 | 192 | 12.9 | 12.9 | 8.0 |
| 7 | 08 LEZLY aftr tch | leslie | 130, 80 | 130, 64 | 240 | 13.5 | 13.2 | 9.1 |
| 8 | 09 5 BAND PARA EQ | sweep | 36, 32 | 36, 32 | 112 | 11.5 | 11.5 | 5.5 |
| 9 | 10 SMALL ROOM | sweep | 228, 112 | 228, 112 | 384 | 15.2 | 15.2 | 13.3 |
| 10 | 11 MEDIUM ROOM | sweep | 228, 112 | 228, 112 | 384 | 15.2 | 15.2 | 13.3 |
| 11 | 12 LARGE ROOM | sweep | 212, 96 | 212, 96 | 336 | 14.7 | 14.7 | 12.1 |
| 12 | 13 SMALL HALL | sweep | 235, 64 | 235, 64 | 336 | 14.5 | 14.5 | 11.8 |
| 13 | 14 MEDIUM HALL | static | 217, 80 | 233, 64 | 336 | 14.5 | 14.4 | 11.8 |
| 14 | 15 Concert Hall 1 | sweep | 251, 80 | 251, 80 | 352 | 14.9 | 14.9 | 12.5 |
| 15 | 16 Concert Hall 2 | sweep | 251, 80 | 251, 80 | 352 | 14.9 | 14.9 | 12.5 |
| 16 | 17 SML VOCALPLATE | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 17 | 18 MED VOCALPLATE | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 18 | 19 LRG VOCALPLATE | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 19 | 20 LO DIFUZ CHMBR | sweep | 132, 80 | 132, 80 | 256 | 13.5 | 13.5 | 9.6 |
| 20 | 21 RICH CHAMBER | sweep | 132, 80 | 132, 80 | 256 | 13.5 | 13.5 | 9.6 |
| 21 | 22 KINGS  CHAMBER | sweep | 148, 96 | 148, 96 | 272 | 13.9 | 13.9 | 10.3 |
| 22 | 30 MONO  FLANGE | sweep | 21, 16 | 21, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 23 | 33 MONO  CHORUS | sweep | 68, 64 | 68, 64 | 176 | 12.4 | 12.4 | 7.3 |
| 24 | 34 CHORUS ROOM | sweep | 100, 80 | 100, 64 | 208 | 13.1 | 12.8 | 8.2 |
| 25 | 35 CHORUS REVERB | sweep | 84, 64 | 84, 48 | 160 | 12.6 | 12.4 | 7.0 |
| 26 | 36 CHORUS DELAY | sweep | 100, 80 | 100, 64 | 208 | 13.1 | 12.8 | 8.2 |
| 27 | 37 STEREO PITCH | pitch | 83, 80 | 83, 80 | 192 | 12.9 | 12.9 | 8.1 |
| 28 | 38 LOOSE LEZLIE | leslie | 50, 48 | 50, 48 | 128 | 11.9 | 11.9 | 6.1 |
| 29 | 39 P.BEND LEZLIE | leslie | 50, 48 | 50, 48 | 128 | 11.9 | 11.9 | 6.1 |
| 30 | 40 167 ms DELAY | static | 18, 16 | 18, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 31 | 41 250 ms DELAY | static | 18, 16 | 18, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 32 | 42 500 ms DELAY | static | 18, 16 | 18, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 33 | 43 1500 ms DELAY | static | 18, 16 | 18, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 34 | 44 ECHO 2the LEFT | sweep | 165, 96 | 165, 80 | 288 | 14.2 | 13.9 | 10.5 |
| 35 | 45 ECHO-FLANGE | sweep | 21, 16 | 21, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 36 | 46 FLANGED ECHOES | sweep | 85, 64 | 101, 48 | 192 | 12.6 | 12.6 | 7.7 |
| 37 | 47 FLANGED ECHO 2 | sweep | 85, 64 | 101, 48 | 192 | 12.6 | 12.6 | 7.7 |
| 38 | 48 REVERSE ECHO | sweep | 67, 48 | 83, 32 | 144 | 12.1 | 12.1 | 6.5 |
| 39 | 49 PichReversEcho | sweep | 51, 32 | 51, 32 | 112 | 11.7 | 11.7 | 5.6 |
| 40 | 50 RAD KICK | sweep | 85, 64 | 85, 64 | 176 | 12.6 | 12.6 | 7.6 |
| 41 | 52 BALLAD SNARE 1 | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 42 | 53 BALLAD SNARE 2 | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 43 | 54 WET RHYTHM GTR | sweep | 164, 96 | 164, 80 | 288 | 14.1 | 13.9 | 10.5 |
| 44 | 55 WET ECHO STRAT | sweep | 19, 16 | 19, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 45 | 56 SKANK GUITAR | static | 35, 32 | 35, 32 | 112 | 11.5 | 11.5 | 5.5 |
| 46 | 57 LEAD GUITAR 1 | sweep | 52, 48 | 52, 48 | 128 | 12.0 | 12.0 | 6.2 |
| 47 | 58 Lead Guitar 2 | sweep | 148, 80 | 148, 64 | 240 | 13.7 | 13.4 | 9.3 |
| 48 | 59 GREASE GUITAR | pitch | 82, 64 | 82, 64 | 176 | 12.6 | 12.6 | 7.5 |
| 49 | 61 ACOUSTIC GTR | sweep | 149, 80 | 165, 64 | 272 | 13.7 | 13.6 | 10.0 |
| 50 | 62 ROCK ACOUSTIC | sweep | 85, 64 | 85, 64 | 176 | 12.6 | 12.6 | 7.6 |
| 51 | 63 CHORUSTRINGS 1 | sweep | 165, 96 | 165, 80 | 288 | 14.2 | 13.9 | 10.5 |
| 52 | 64 CHORUSTRINGS 2 | sweep | 133, 80 | 133, 64 | 240 | 13.5 | 13.2 | 9.1 |
| 53 | 65 Roadz Chorus+ | sweep | 116, 96 | 116, 80 | 224 | 13.5 | 13.3 | 8.9 |
| 54 | 66 HOLMES'Plate | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 55 | 67 SUSPEDAL LEZLY | leslie | 114, 96 | 130, 80 | 256 | 13.5 | 13.5 | 9.6 |
| 56 | 68 STEREO SPREAD1 | sweep | 85, 80 | 85, 80 | 192 | 12.9 | 12.9 | 8.1 |
| 57 | 69 STEREO SPREAD2 | sweep | 68, 48 | 68, 48 | 160 | 12.1 | 12.1 | 6.8 |
| 58 | 70 DELAYED REVERB | pitch | 98, 80 | 98, 80 | 224 | 13.1 | 13.1 | 8.7 |
| 59 | 71 DEEP SPACE EKO | sweep | 164, 96 | 164, 80 | 288 | 14.1 | 13.9 | 10.5 |
| 60 | 72 RONG WAY VERB | sweep | 19, 16 | 19, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 61 | 74 MULTI  VOCAL | sweep | 84, 64 | 84, 48 | 160 | 12.6 | 12.3 | 7.0 |
| 62 | 75 TAJ MAHAL modw | sweep | 164, 96 | 164, 80 | 288 | 14.1 | 13.9 | 10.5 |
| 63 | 76 VELOCITY ECHO+ | static | 18, 16 | 18, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 64 | 77 VELOCITY ECHO- | static | 18, 16 | 18, 16 | 64 | 11.0 | 11.0 | 4.3 |
| 65 | 78 VELOCITY+REVRB | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 66 | 79 VELOCITY-REVRB | sweep | 352, 144 | 352, 144 | 512 | 17.3 | 17.3 | 17.3 |
| 67 | 80 ROUGH TUBE ! | sweep | 163, 32 | 163, 32 | 240 | 13.1 | 13.1 | 9.0 |
| 68 | 81 ROUGH PIPE ! | sweep | 163, 32 | 163, 32 | 240 | 13.1 | 13.1 | 9.0 |
| 69 | 82 BEAM ME UP !!! | leslie | 48, 48 | 48, 48 | 128 | 11.9 | 11.9 | 6.1 |
| 70 | 83 VERBATUM DELI | sweep | 149, 96 | 149, 80 | 256 | 14.0 | 13.7 | 9.8 |
| 71 | 84 QUADREAMVERB | sweep | 132, 64 | 132, 48 | 224 | 13.2 | 12.9 | 8.6 |
| 72 | 85 ELECTRIC BLUE! | sweep | 116, 96 | 116, 80 | 224 | 13.5 | 13.3 | 8.9 |
| 73 | 89 DEMO CONFIG | sweep | 100, 80 | 100, 64 | 208 | 13.1 | 12.8 | 8.2 |

| Points (min / median / max) | Today | Plan | Sized |
| --- | --- | --- | --- |
| all 74 | 11.0 / 13.1 / 17.3 | 11.0 / 13.0 / 17.3 | 4.3 / 8.7 / 17.3 |

Halfwords a frame both ways, the 74 summed: today 15253, planned 14965; programs that need no stream at all: 0 (TIME's taps reach 140 ms of pre-delay or 400-1,500 ms of delay, past what the DSP's ring holds beside the rest).
