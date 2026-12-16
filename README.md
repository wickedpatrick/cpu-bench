# CPU Bench

Statyczna strona porównująca procesory: Apple (M i A), Intel, AMD, Qualcomm Snapdragon (PC i telefony) oraz pozostałe chipy Androida (MediaTek, Exynos, Tensor). Obejmuje okres od Apple M1 (listopad 2020) do dziś.

## Uruchomienie

Strona wczytuje dane przez `fetch`, więc musi być serwowana po HTTP (otwarcie przez `file://` nie zadziała):

```sh
python3 -m http.server 8000
# http://localhost:8000
```

## Struktura

```
index.html        szkielet strony
css/style.css     wygląd (jasny/ciemny motyw wg systemu)
js/app.js         wczytuje dane, filtry, sortowanie, tabela
js/compare.js     porównanie 2–4 procesorów i rekomendacja
data/cpus.json    definicje marek, segmentów, metryk i procesorów
scripts/validate.py  sprawdza poprawność data/cpus.json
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
  "bench": { "gb6_single": 0, "gb6_multi": 0, "cb2024_single": null, "cb2024_multi": null, "gpu_wlx": null, "gpu_gb6": null },
  "sources": ["https://..."],
  "notes": ""
}
```

Brakujący wynik to `null`. Każda liczba powinna mieć źródło w `sources`. Po zmianach uruchom:

```sh
python3 scripts/validate.py
```

## Widok w URL

Filtry, metryka, sortowanie i wyszukiwanie zapisują się w hashu adresu, np.
`#b=apple,intel&s=laptop&m=gb6_single&c=apple-m4,intel-core-ultra-7-365&p=dev`, więc widok można podlinkować.
Alt/Cmd + klik na chipie marki lub segmentu zostawia tylko ten jeden.

## Porównanie i rekomendacja

Pole wyboru przy wierszu dodaje procesor do porównania (maks. 4). Rekomendacja liczy wynik ważony:
każda metryka jest dzielona przez najlepszy wynik w porównaniu, a potem ważona według profilu
(biuro, programowanie, render, gry, uniwersalnie). Metryki obecne u mniej niż dwóch procesorów są pomijane.
Gdy brakuje 3DMark WLE, waga GPU przechodzi na Geekbench 6 GPU. Różnica < 3% = remis.
