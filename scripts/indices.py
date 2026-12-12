"""Baixa CDI (série 12), Selic (11) e IPCA (433) do Banco Central (SGS) e grava data/indices.json."""
import datetime as dt, json, os, subprocess, sys, time

BASE = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{s}/dados?formato=json&dataInicial={i}&dataFinal={f}"
hoje = dt.date.today()
ini = hoje.replace(year=hoje.year - 9)  # séries diárias aceitam no máximo 10 anos por consulta

UAS = ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "curl/8.5.0"]

def baixa(serie, inicio):
    url = BASE.format(s=serie, i=inicio.strftime("%d/%m/%Y"), f=hoje.strftime("%d/%m/%Y"))
    for tentativa in range(6):
        ua = UAS[tentativa % len(UAS)]
        try:
            r = subprocess.run(["curl", "-sS", "-L", "--compressed", "-A", ua, "-H", "Cache-Control: no-cache",
                                "-w", "\n%{http_code}", url], capture_output=True, text=True, timeout=90)
            corpo, _, cod = r.stdout.rpartition("\n")
            if cod == "200":
                dados = json.loads(corpo)
                if isinstance(dados, list) and dados:
                    return dados
            print(f"série {serie}: tentativa {tentativa+1}: HTTP {cod} {corpo[:200]!r} {r.stderr[:200]}", file=sys.stderr)
        except Exception as e:
            print(f"série {serie}: tentativa {tentativa+1} falhou: {e}", file=sys.stderr)
        time.sleep(8 * (tentativa + 1))
    raise SystemExit(f"não consegui baixar a série {serie}")

def iso(d):
    dd, mm, aa = d.split("/")
    return f"{aa}-{mm}-{dd}"

cdi = {iso(x["data"]): float(x["valor"]) for x in baixa(12, ini)}
selic = {iso(x["data"]): float(x["valor"]) for x in baixa(11, ini)}
ipca = {iso(x["data"])[:7]: float(x["valor"]) for x in baixa(433, ini)}
if len(cdi) < 100:
    raise SystemExit("CDI veio vazio; mantendo o arquivo anterior")

out = {"atualizado": hoje.isoformat(), "fonte": "Banco Central do Brasil (SGS)", "cdi": cdi, "selic": selic, "ipca": ipca}
dest = os.path.join(os.path.dirname(__file__), "..", "data", "indices.json")
with open(dest, "w", encoding="utf-8") as f:
    json.dump(out, f, separators=(",", ":"), sort_keys=True)
print(f"ok: {len(cdi)} dias de CDI, {len(ipca)} meses de IPCA")
