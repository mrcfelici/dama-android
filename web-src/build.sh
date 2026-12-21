#!/bin/bash
# genera la versione per l'app (caratteri inclusi) e quella per la pagina web
cd "$(dirname "$0")"
LOCALF="@font-face{font-family:Fraunces;font-weight:600;src:url(fonts/fraunces-latin-600-normal.woff2) format('woff2')}
@font-face{font-family:Inter;font-weight:400;src:url(fonts/inter-latin-400-normal.woff2) format('woff2')}
@font-face{font-family:Inter;font-weight:600;src:url(fonts/inter-latin-600-normal.woff2) format('woff2')}"
WEBLINK='<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600\&family=Inter:wght@400;600\&display=swap" rel="stylesheet">'
body() { cat engine_head.js engine_tail.js | sed '/^if (typeof module/d'; echo '</script>'; echo '<script>'; cat ui.js; echo '</script></body></html>'; }
python3 - "$LOCALF" <<'PY' > app.html
import sys; t=open('template.html').read().replace('/*FONTS*/',sys.argv[1]).replace('<!--FONTLINK-->\n',''); print(t,end='')
PY
body >> app.html
python3 - "$WEBLINK" <<'PY' > web.html
import sys; t=open('template.html').read().replace('/*FONTS*/\n','').replace('<!--FONTLINK-->',sys.argv[1].replace('\\&','&')); print(t,end='')
PY
body >> web.html
