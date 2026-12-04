<p align="center">
  <img src="assets/icon.svg" width="88" height="88" alt="TXT to TNS Converter" />
</p>

# TXT to TNS Converter

Natywna aplikacja **offline** na **komputer PC (Windows / Linux)** oraz **telefon (Android)** do konwersji dokumentów tekstowych i biurowych na format **`.tns`** (TI-Nspire Notes) dla kalkulatorów **Texas Instruments TI-Nspire CX / CX II / CAS**.

Cała ekstrakcja tekstu, tokenizacja XML (`TIXC0100`), szyfrowanie metodą 13 (3DES) oraz pakowanie kontenera `*TIMLP0500` odbywa się **lokalnie na urządzeniu użytkownika**, bez połączenia z internetem i bez zewnętrznych programów.

---

## Pobieranie gotowej aplikacji

Gotowe paczki instalacyjne publikowane są w zakładce **[Releases](../../releases)**:

| Platforma | Plik do pobrania | Uwagi |
|---|---|---|
| **Windows PC (Portable)** | `TXT-to-TNS-Converter-*-Windows-Portable.exe` | Działa od razu po uruchomieniu, bez instalacji |
| **Windows PC (Instalator)** | `TXT-to-TNS-Converter-*-Windows-Setup.exe` | Klasyczny instalator ze skrótem na pulpicie |
| **Android (Telefon / Tablet)** | `TXT-to-TNS-Converter-*-Android.apk` | Natywna aplikacja Android z zapisem do `Dokumenty/TXT-to-TNS` i udostępnianiem |
| **Linux PC** | `TXT-to-TNS-Converter-*-Linux-x86_64.AppImage` | Przenośna paczka dla systemów Linux x64 |

> **Wskazówka (Windows):** Przy pierwszym uruchomieniu niepodpisanej certyfikatem paczki `.exe` filtr SmartScreen może wyświetlić ostrzeżenie — kliknij **Więcej informacji → Uruchom mimo to**.  
> **Wskazówka (Android):** Aby zainstalować plik `.apk`, włącz jednorazowo w systemie zezwolenie na instalację aplikacji z tego źródła.

---

## Obsługiwane formaty wejściowe

- **Dokumenty:** `.pdf` (wielostronicowe PDF z warstwą tekstową), `.docx` (akapity, nagłówki, tabele oraz równania Word OMML), `.odt`, `.rtf` (z poprawnym dekodowaniem polskich znaków `Windows-1250` oraz Unicode)
- **Tekst i notatki:** `.txt`, `.md`, `.tdp` (zarówno pliki tekstowe/XML, jak i PDF/ZIP o rozszerzeniu `.tdp`), `.log`, `.ini`, `.json`, `.xml`
- **Arkusze i tabele:** `.xlsx`, `.ods`, `.csv` (automatyczne wykrywanie `,` / `;` / `\t`), `.tsv`, `.html` / `.htm`
- **Podgląd istniejących plików kalkulatora:** `.tns` (odszyfrowanie i podgląd zawartości w aplikacji)
- **Polskie kodowanie znaków:** automatyczne rozpoznawanie `UTF-8`, `UTF-16`, `Windows-1250` oraz `ISO-8859-2`

---

## Możliwości aplikacji

- **Podgląd ekranu TI-Nspire CX przed zapisem** — dokładnie pokazuje podział na karty (`1.1`, `2.1`, …) i zawijanie tekstu na wyświetlaczu kalkulatora.
- **Automatyczny podział dużych plików** — kalkulatory TI-Nspire nie otwierają pojedynczych stron powyżej ~12 KB; aplikacja dzieli długie dokumenty na bezpieczne karty (`Problem1.xml`, `Problem2.xml`, …) bez rozrywania akapitów.
- **Tryb wzorów 2D (Math Box) i indeksy TI-Nspire** — automatycznie zamienia równania z ułamkami (`\frac{a}{b}`, proste `a/b`), wartościami bezwzględnymi (`|...|`), potęgami (`^2`, `e^{x+1}`), indeksami dolnymi (`_0`, `_{max}`, `₀`, `ₘ`) i pierwiastkami (w tym `∛`/`∜` → `0nroot` oraz równania Word OMML) na natywne ramki matematyczne i natywne atrybuty `fesub`/`fesup` kalkulatora TI-Nspire, albo pozwala wymusić czysty tekst.
- **Panel symboli, indeksów i działań TI-Nspire** — kategorie (*Greckie*, *Indeksy i potęgi*, *Pierwiastki i działania*, *Fizyka i elektronika*), wyszukiwarka po nazwach polskich/angielskich i aliasach (np. `mikro`, `ohm`, `eps`, `pierwiastek`), sekcja *Ostatnio używane* zapisywana lokalnie, wstawianie dokładnie w miejscu kursora oraz obejmowanie zaznaczonego tekstu.
- **Konwersja wielu plików naraz (Batch)** oraz możliwość edycji wyodrębnionego tekstu przed wyeksportowaniem `.tns`.
- **Wklejanie tekstu bezpośrednio** w aplikacji na telefonie lub PC.

---

## Przeniesienie pliku `.tns` na kalkulator

1. Podłącz kalkulator **TI-Nspire** do komputera kablem USB (lub prześlij plik `.tns` z telefonu na komputer).
2. Otwórz **TI-Nspire Student Software** lub darmowy program **N-Link** / **TiLP**.
3. Przeciągnij wygenerowany plik `.tns` do pamięci kalkulatora (np. do folderu `MyLib` lub dowolnego folderu z notatkami).

---

## Struktura projektu

- `src/core/` — czysty silnik TypeScript:
  - `des3.ts` — szyfr 3DES-ECB i enkoder/dekoder TI `TIEN0100` (metoda ZIP 13)
  - `tixc.ts` — kompresja/dekompresja strumienia tokenów `TIXC0100` z kodowaniem UTF-8 dla TI-Nspire
  - `zip-tns.ts` — budowanie i czytanie kontenerów `*TIMLP0500` / `TIPD`
  - `extractors.ts` — lokalne ekstraktory PDF, DOCX, ODT, XLSX, ODS, RTF, CSV, HTML, TDP, TXT, TNS
  - `notepad-xml.ts` — generator `TI.Notepad` (`1word` z natywnymi `fesub`/`fesup`, `1keyword` i natywne 2D math boxy)
  - `symbols.ts` — katalog symboli matematyczno-fizycznych z kanonicznym kodowaniem TI-Nspire i wyszukiwarką aliasów
  - `chunker.ts`, `encoding.ts`, `converter.ts`
- `src/ui/` & `src/platform/` — wspólny responsywny interfejs oraz warstwa zapisu/udostępniania (Electron IPC / Capacitor Android)
- `desktop/` — aplikacja PC (Electron + electron-builder)
- `android/` — natywny projekt Android (Capacitor + Gradle)
- `tests/` — testy jednostkowe i integracyjne (Vitest)

---

## Budowanie ze źródeł

Wymagany jest **Node.js 22+**:

```bash
npm ci
npm test
npm run build
```

### Wersja PC (Desktop Electron)

```bash
npm run desktop:prepare
cd desktop
npm ci
npm run dist:win   # buduje instalator .exe oraz Portable .exe (na Windows)
npm run dist:linux # buduje .AppImage (na Linux)
```

### Wersja Android (.apk)

Wymagany jest **JDK 21** oraz **Android SDK (API 36)**:

```bash
npm run cap:sync
cd android
./gradlew assembleRelease
```

---

## Licencja

[MIT](LICENSE)
