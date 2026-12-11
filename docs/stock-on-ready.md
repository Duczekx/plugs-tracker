# Rozliczanie zamówień dopiero przy READY

- Utworzenie i edycja RESERVED nie odejmuje pługów ani części. Zamówienie może zostać zapisane bez dostępnego pługa.
- RESERVED → READY odejmuje pługi i części według BOM, wraz z dodatkami i wężami, w jednej transakcji.
- READY → SENT i ponowny zapis tego samego statusu nie odejmują pługów drugi raz.
- Powrót do RESERVED zwraca wcześniej odjęte pługi i części. Usunięcie zwraca tylko faktycznie odjęte zasoby.
- Edycja READY/SENT rozlicza różnicę między poprzednią a nową listą pługów. Brak pługa blokuje całą transakcję.
- Pole inventoryDeducted rozróżnia faktyczne odjęcie od samego statusu. Blokada wiersza zamówienia zapobiega podwójnemu odjęciu przy równoczesnych żądaniach.

## Wdrożenie i starsze zamówienia

Migracja dodaje znacznik z wartością true dla wcześniejszych zamówień, bo poprzednia wersja odejmowała wszystkie pługi przy tworzeniu. Nie zmienia ilości w magazynie podczas budowania aplikacji: poprzednia wersja może jeszcze obsługiwać użytkowników.

Po pomyślnym wdrożeniu nowej wersji należy uruchomić `node scripts/restore-reserved-inventory.mjs --apply` z produkcyjnym DATABASE_URL. Bez --apply polecenie tylko pokazuje liczbę zamówień do korekty. Skrypt zwraca pługi dla istniejących RESERVED z inventoryDeducted=true i ustawia false, blokując zamówienie w transakcji. Można uruchamiać go ponownie. Nie zmienia READY/SENT ani części.

Do czasu uruchomienia skryptu istniejące zamówienie z wcześniejszym odjęciem nie zostanie odjęte drugi raz przy READY; edycja RESERVED lub powrót do RESERVED również wyrówna jego stan.
