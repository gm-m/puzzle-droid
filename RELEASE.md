# Puzzle Droid 1.0 · Pubblicazione Android

## Prima di distribuire

- [ ] Inserire il nome del titolare e un recapito di assistenza verificato nelle impostazioni e nell’informativa. Verificare che il link per le segnalazioni sia accessibile senza permessi sul repository.
- [ ] Verificare l’informativa sul pacchetto firmato, pubblicarla a un URL pubblico stabile e inserirlo in Play Console. Verificare il comportamento di Android Auto Backup. Compilare la [sezione Sicurezza dei dati](https://support.google.com/googleplay/android-developer/answer/10787469?hl=it), target di età, classificazione, pubblicità e accesso all’app.
- [ ] Documentare i diritti sui set di pezzi, temi, annotazioni e raccolta storica. Le 100 composizioni originali possono essere rigenerate con `node scripts/generate-mates.mjs`.
- [ ] Per ogni versione rendere disponibili ai destinatari i sorgenti corrispondenti, gli script di compilazione e le licenze. Verificare il link pubblico in `public/licenses.html` e la corrispondenza tra tag pubblicato e bundle. Riferimenti per [Chessground](https://github.com/lichess-org/chessground/tree/v9.2.1) e [Stockfish.js](https://github.com/nmrugg/stockfish.js/tree/v17.1.0).
- [ ] Verificare ID applicazione e disponibilità del nome. Incrementare versionCode prima degli aggiornamenti. Firmare con la chiave di caricamento custodita fuori dal repository, quindi configurare [Play App Signing](https://developer.android.com/studio/publish/app-signing?hl=it).

## Verifiche locali

Eseguire in sequenza, con il server di sviluppo fermo. L’ultimo build web deve essere di produzione perché i test end-to-end generano una build di sviluppo.

```powershell
$env:VITEST_MAX_WORKERS = '1'
$env:NG_BUILD_MAX_WORKERS = '1'
npm run test:ci
npm run e2e
npm run build
npm run cap:sync
Set-Location android
.\gradlew.bat :app:bundleRelease --max-workers=1
```

La configurazione del repository produce un AAB non firmato. Usare Android Studio per generare e verificare la versione firmata prima del caricamento.

## Prove sul canale interno

- [ ] Telefono piccolo, dispositivo con poca RAM e tablet. Ruotare durante una partita e una promozione. Provare gesti, pulsanti Android, testo grande, TalkBack e tema scuro.
- [ ] Installazione pulita senza rete. Avviare cinque puzzle, sbagliare, chiedere un aiuto, interrompere, riaprire, verificare ripresa e riepilogo. Verificare Stockfish senza rete.
- [ ] Aprire una raccolta grande e un PGN misto. Verificare scarti, duplicati, tempo di risposta e memoria. Controllare uso CPU in background.
- [ ] In Rush provare le tre modalità, filtri, pausa e tasto Indietro. Completare un ciclo Woodpecker, confrontare le metriche e controllare il ripasso.
- [ ] Esportare JSON e PGN in locale e con un provider documenti. Annullare la selezione, simulare spazio esaurito, ripristinare su una seconda installazione. Verificare anche la conservazione dei dati dopo aggiornamento.
- [ ] Verificare il rapporto pre-lancio. Per gli account personali creati dopo il 13 novembre 2023 organizzare il [test chiuso richiesto](https://support.google.com/googleplay/android-developer/answer/14151465?hl=it) con almeno 12 tester iscritti per 14 giorni consecutivi.

## Bozza della scheda italiana

**Puzzle Droid**

Allena la tattica, studia i tuoi PGN e analizza con Stockfish offline.

Inizia con cinque matti in una mossa oppure importa le tue partite. Ripeti le posizioni con il metodo Woodpecker, rivedi gli errori e confronta i risultati dei cicli. Sfida il cronometro in Puzzle Rush, prepara le aperture e gioca una posizione contro Stockfish. Le raccolte e i progressi restano sul dispositivo. Puoi esportare un backup per trasferirli.

Immagini consigliate per la scheda: allenamento guidato, puzzle con turno visibile, analisi con varianti, sfida a tempo e statistiche di un ciclo reale. Acquisirle dalla build finale senza dati personali.
