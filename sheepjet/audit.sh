#!/bin/sh
# Run on macOS. Read only. No privileged actions, downloads, or container changes.
[ "$(uname -s)" = Darwin ] || { echo "Run on the Mac mini"; exit 1; }
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
sw_vers
sysctl machdep.cpu.brand_string hw.memsize vm.swapusage
vm_stat
df -h /
command -v node && node --version
command -v ollama && ollama --version && ollama list && ollama ps
if command -v docker >/dev/null; then
  docker ps --format '{{.Names}} {{.Status}}'
  docker stats --no-stream --format '{{.Name}} {{.MemUsage}} {{.CPUPerc}}'
fi
if xcode-select -p >/dev/null 2>&1; then
  xcode-select -p
  xcrun simctl list runtimes
fi
lsof -nP -iTCP:4187 -sTCP:LISTEN || true
