# Aparat i wyszukiwanie zamówienia

- Stały, pomarańczowy przycisk „Skanuj” znajduje się nad dolnym menu na telefonie oraz w prawym dolnym rogu na komputerze. Jest dostępny na głównych stronach i w panelu administratora po zalogowaniu.
- Można zrobić zdjęcie aparatem telefonu, wybrać zdjęcie z galerii lub wpisać numer ręcznie.
- Zdjęcie jest zmniejszane, przetwarzane na urządzeniu przez Tesseract.js i usuwane z podglądu po zamknięciu. Nie jest wysyłane do serwera ani do API AI. Pliki silnika i modelu są udostępniane z własnej domeny pod /ocr; nie korzystamy z zewnętrznego CDN.
- Rozpoznajemy parę typ produktu–Bau-Nr, np. `1203-778`. Daty i numery dokumentów nie są traktowane jako typ pługa. Dopasowanie wymaga zgodności obu numerów.
- Wyniki są pobierane z istniejącego, chronionego API zamówień. Otwieranie wyniku filtruje listę Wysłane i rozwija wybrane zamówienie. Skanowanie nie zmienia statusu ani magazynu.
- Przy niepewnym lub błędnym odczycie użytkownik poprawia numer ręcznie. Nie odgadujemy brakujących cyfr.
- `npm run dev` i `npm run build` przygotowują lokalne pliki OCR. Wygenerowany katalog public/ocr jest ignorowany przez Git; źródła zależności i licencje są pobierane przez npm.
- Test parsera: `node scripts/check-order-photo.cjs`. Przesłany przykładowy Lieferschein został lokalnie rozpoznany jako `1203-778`, również w przeglądarce przy widoku mobilnym.
