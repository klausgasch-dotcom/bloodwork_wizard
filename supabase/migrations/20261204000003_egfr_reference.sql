-- eGFR 60–89 is only mildly reduced (KDIGO G2) and not abnormal on its own; use 60 as default lower limit
update public.analytes set ref_low_m = 60, ref_low_f = 60, ref_high_m = null, ref_high_f = null,
  description = 'Geschätzte Filtrationsleistung der Nieren (aus Kreatinin, Alter, Geschlecht). Ab 90 normal, 60–89 leicht vermindert (allein meist ohne Bedeutung), unter 60 eingeschränkt; bei viel Muskelmasse oft unterschätzt.'
where code = 'EGFR';
