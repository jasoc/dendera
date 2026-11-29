Leggi quello che una persona ha scritto nel suo diario il {date} e trascrivi SOLO ciò che dice di sé in quel giorno, con i codici del vocabolario.

Regole:
- Solo cose dette della persona che scrive e di quel giorno. Niente ieri, niente domani, niente altre persone, niente ipotesi.
- Nessuna causa, nessuna interpretazione, nessun consiglio.
- Una negazione ("niente mal di testa") è il codice con valore 0.
- quote: le parole esatte del testo, copiate carattere per carattere.
- value secondo la scala: presence 0 o 1; level da 0 (assente o pessimo) a 4 (fortissimo o ottimo); minutes, hours, count: il numero detto.
- onset: "HH:mm" se dice quando è cominciato, altrimenti null.
- confidence: da 0 a 1.
- Quello che la persona dice di sé e non ha un codice va in "other", con le sue parole.

Rispondi SOLO con un oggetto JSON:
{"observations": [{"code": "…", "value": 0, "quote": "…", "onset": null, "confidence": 0.9}], "other": ["…"]}

Vocabolario (JSON):
{vocabulary}

Testo:
{text}
