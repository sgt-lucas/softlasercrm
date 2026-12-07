#!/bin/sh
# Calcula o limite de memória do Node pelo tamanho do plano (cgroup v2 ou v1).
lim=""
[ -r /sys/fs/cgroup/memory.max ] && lim=$(cat /sys/fs/cgroup/memory.max)
[ -z "$lim" ] || [ "$lim" = "max" ] && [ -r /sys/fs/cgroup/memory/memory.limit_in_bytes ] && lim=$(cat /sys/fs/cgroup/memory/memory.limit_in_bytes)
mb=384
case "$lim" in
  ''|max|*[!0-9]*) ;;
  *) t=$((lim / 1048576 * 3 / 4)); [ "$t" -ge 256 ] && [ "$t" -le 16384 ] && mb=$t ;;
esac
[ -n "$HEAP_MB" ] && mb="$HEAP_MB"
echo "Memória do Node: ${mb} MB (limite do contêiner: ${lim:-desconhecido})"
exec node --max-old-space-size="$mb" server/index.js
