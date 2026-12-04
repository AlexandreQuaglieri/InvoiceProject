-- Titulaire du compte bancaire, affiché à côté de l'IBAN sur factures et devis.
-- Peut différer de la raison sociale (ex. entreprise individuelle : nom propre).
-- Non destructif : colonne nullable, aucune donnée existante modifiée.
alter table public.companies
  add column if not exists bank_account_holder text;
