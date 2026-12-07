#!/usr/bin/env bash
# Voraussetzung: Build mit NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54331 (zeigt auf scripts/perf/delay-proxy.mjs), Start mit PORT.
# Misst Seiten gegen einen Server, der über den Verzögerungs-Proxy (20 ms je Supabase-Anfrage) läuft.
# Ausgabe: Median der Gesamtzeit aus 5 Abrufen, Anzahl Supabase-Anfragen und Tiefe der sequentiellen Kette.
PORT=${PORT:-3001}
C=$(cat ${COOKIE_FILE:-/tmp/perf-cookie.txt})
for p in ${PAGES:-/today /training /training/history /nutrition /progress /profile}; do
  times=()
  for i in 1 2 3 4 5 6; do
    curl -s localhost:54331/__log >/dev/null
    t=$(curl -s -o /dev/null -H "Cookie: $C" -w "%{time_total}" localhost:$PORT$p)
    times+=($(awk -v t=$t 'BEGIN{print int(t*1000)}'))
    log=$(curl -s localhost:54331/__log)
  done
  # Tiefe: Anzahl nicht überlappender "Wellen" im letzten Abruf
  stats=$(node -e '
    const l = JSON.parse(process.argv[1]).sort((a,b)=>a.t0-b.t0);
    let waves=0,end=-1; for(const r of l){ if(r.t0>=end){waves++; end=r.t1;} else end=Math.max(end,r.t1);} 
    console.log(l.length+" Anfragen, "+waves+" Wellen");' "$log")
  med=$(printf "%s\n" "${times[@]:1}" | sort -n | sed -n 3p)
  echo "$p  median ${med} ms  ($(echo ${times[@]:1}))  $stats"
done
