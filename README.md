# Dama

Gioco della dama per Android con tutte le principali varianti selezionabili dalle impostazioni:
Italiana, Inglese/Americana, Internazionale 10×10, Russa, Brasiliana, Pool, Ceca, Canadese 12×12 e Turca.

- Contro il computer (4 livelli) o in due sullo stesso telefono
- Annulla mossa, prese multiple guidate, funziona offline

## Scaricare l'APK

Vai su **Releases** (colonna a destra) e scarica `Dama.apk` dall'ultima build.
Sul telefono aprilo e consenti l'installazione da origini sconosciute quando richiesto.

## Come funziona

Il gioco è in `app/src/main/assets/index.html` (HTML + JavaScript).
L'app Android lo mostra a schermo intero. A ogni push su `main`, GitHub Actions
compila l'APK e lo pubblica in una nuova Release.
