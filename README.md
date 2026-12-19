# CPU Bench

Statyczna strona porównująca procesory: Apple (M i A), Intel, AMD, Qualcomm Snapdragon (PC i telefony) oraz pozostałe chipy Androida (MediaTek, Exynos, Tensor). Obejmuje okres od Apple M1 (listopad 2020) do dziś.

Druga zakładka, **Karty graficzne i AI**, porównuje karty NVIDII i AMD od 2012 roku (GTX 660, R9 270X) do RTX 5090 i RX 9070 XT z GPU Apple od M1 i akceleratorami z serwerowni (H100, H200, B200/B300, GB200/GB300, MI300X–MI355X): grafika w 3DMarku (Steel Nomad, Time Spy), lokalne AI (llama.cpp, Llama 2 7B Q4_0) i AI w serwerowni (MLPerf Llama 2 70B).

## Uruchomienie

Strona wczytuje dane przez `fetch`, więc musi być serwowana po HTTP (otwarcie przez `file://` nie zadziała):

```sh
python3 -m http.server 8000
# http://localhost:8000
```

## Deploy

`./deploy.sh` waliduje dane i wrzuca stronę na https://labs.muutex.com/cpu-bench/

## Struktura

```
index.html        szkielet strony
css/style.css     wygląd (jasny/ciemny motyw wg systemu)
js/app.js         procesory: dane, filtry, sortowanie, tabela; przełączanie zakładek
js/gpu.js         karty graficzne i AI: dane, filtry, tabela
js/ui.js          wspólne: formatowanie liczb, komórka wyniku z paskiem w tle
js/power.js       moc i poziomy „syczenia” (osobne progi dla CPU i GPU)
js/compare.js     porównanie 2–4 procesorów i rekomendacja
data/cpus.json    definicje marek, segmentów, metryk i procesorów
data/gpus.json    karty graficzne i GPU Apple
scripts/validate.py  sprawdza poprawność data/cpus.json i data/gpus.json
```

## Dane

`data/cpus.json`:

- `brands`: filtry marek (`id`, `label`, `color`)
- `segments`: laptop / desktop / phone / tablet
- `metrics`: dostępne benchmarki (`id` to klucz w `cpus[].bench`)
- `profiles`: profile rekomendacji (`weights`: waga każdej metryki, sumują się do 1)
- `cpus`: lista procesorów:

```json
{
  "id": "apple-m4",
  "name": "Apple M4",
  "vendor": "Apple",
  "brand": "apple",
  "family": "M4",
  "segment": "laptop",
  "released": "2024-05",
  "process": "TSMC N3E",
  "cores": { "total": 10, "p": 4, "e": 6, "threads": 10 },
  "maxClockGHz": 4.4,
  "gpu": "10-core GPU",
  "tdpW": null,
  "maxPowerW": 24,
  "maxPowerKind": "device",
  "bench": { "gb6_single": 0, "gb6_multi": 0, "cb2024_single": null, "cb2024_multi": null, "gpu_wlx": null, "gpu_gb6": null },
  "sources": ["https://..."],
  "notes": ""
}
```

`tdpW` to moc bazowa, `maxPowerW` to moc maksymalna, a `maxPowerKind` mówi, skąd pochodzi:
`turbo` (Intel PL2), `ppt` (limit gniazda AMD), `ctdp` (górny zakres TDP według źródła; chwilowy pobór bywa wyższy),
`device` (limit mocy z testowanych urządzeń: najwyższy albo, przy wielu laptopach, najczęstszy; u Apple sama część CPU),
`phone` (pobór całego telefonu w Geekbenchu według Notebookchecka), `estimate` (szacunek, uzasadniony w `notes`).

`devices` (opcjonalne, na razie tylko Apple) to lista urządzeń z danym chipem; szuka po niej wyszukiwarka.

Brakujący wynik to `null`. Każda liczba powinna mieć źródło w `sources`. Po zmianach uruchom:

```sh
python3 scripts/validate.py
```

## Dane kart (`data/gpus.json`)

- `bench.sn`: 3DMark Steel Nomad, mediana z [rankingu UL](https://benchmarks.ul.com/compare/best-gpus); dla Maców najlepszy Mac z daną konfiguracją GPU ([ranking Maców](https://benchmarks.ul.com/compare/best-gpus?amount=0&sortBy=SCORE&reverseOrder=true&types=MAC&minRating=0)).
- `bench.ts`: 3DMark Time Spy Graphics, mediana z rankingu UL z marca 2024 (archive.org); tylko PC, bez kart z 2024 i nowszych.
- `bench.llm_tg` / `bench.llm_pp`: llama.cpp, Llama 2 7B Q4_0, bez flash attention: tokeny/s generowania (tg128) i czytania promptu (pp512). Najlepszy wynik z tablic [CUDA](https://github.com/ggml-org/llama.cpp/discussions/15013), [Vulkan](https://github.com/ggml-org/llama.cpp/discussions/10879) i [ROCm](https://github.com/ggml-org/llama.cpp/discussions/15021); Apple z tablicy [Metal](https://github.com/ggml-org/llama.cpp/discussions/4167).
- `bench.mlperf`: MLPerf Inference v5.0–v6.0 (MLCommons, `summary_results.json`), datacenter/closed/Offline, Llama 2 70B, wynik systemu podzielony przez liczbę układów; najlepszy dostępny wynik na typ układu.
- `memory.gbMin`/`memory.gb` u Apple: zakres RAM-u do wyboru (wspólnego z GPU); `memory.bwGBs`: przepustowość pamięci.
- `powerW` (`powerKind: "board"`): moc całej karty według producenta; Apple nie podaje mocy samego GPU, więc `null`.
- `memory`, `msrpUSD`, `released`: specyfikacja producenta (premiera, cena premierowa w USD).

## Widok w URL

Filtry, wybrane benchmarki, sortowanie i wyszukiwanie zapisują się w hashu adresu, np.
`#b=apple,intel&s=laptop&cpu=cb2024&gpu=gpu_gb6&sort=single:desc&c=apple-m4,intel-core-ultra-7-365&p=dev`, więc widok można podlinkować.
Widok kart ma `v=gpu` i własne parametry: `gfx` (`sn` Steel Nomad, `ts` Time Spy), `ai` (`llm_tg` generowanie, `llm_pp` prompt, `mlperf` serwer), `sort` (`gfx`, `ai`, `power`, `price`, …), np. `#v=gpu&gfx=ts&b=nvidia&sort=ai:desc`.
Alt/Cmd + klik na chipie marki lub segmentu zostawia tylko ten jeden.

## Porównanie i rekomendacja

Pole wyboru przy wierszu dodaje procesor do porównania (maks. 4). Rekomendacja liczy wynik ważony:
każda metryka jest dzielona przez najlepszy wynik w porównaniu, a potem ważona według profilu
(biuro, programowanie, render, gry, uniwersalnie). Metryki obecne u mniej niż dwóch procesorów są pomijane.
Gdy brakuje 3DMark WLE, waga GPU przechodzi na Geekbench 6 GPU. Różnica < 3% = remis.
