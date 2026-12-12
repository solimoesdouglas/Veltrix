"""Baixa CDI (série 12), Selic (11) e IPCA (433) do Banco Central (SGS) e grava data/indices.json."""
import datetime as dt, json, os, sys, time, urllib.request

BASE = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{s}/dados?formato=json&dataInicial={i}&dataFinal={f}"
hoje = dt.date.today()
ini = hoje.replace(year=hoje.year - 9)  # séries diárias aceitam no máximo 10 anos por consulta

def baixa(serie, inicio):
    url = BASE.format(s=serie, i=inicio.strftime("%d/%m/%Y"), f=hoje.strftime("%d/%m/%Y"))
    for tentativa in range(4):
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "veltrix-indices"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:
            print(f"série {serie}: tentativa {tentativa+1} falhou: {e}", file=sys.stderr)
            time.sleep(10 * (tentativa + 1))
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
