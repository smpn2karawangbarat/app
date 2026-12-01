-- =============================================================================
-- 0012 — Identitas sekolah percontohan
-- Mengganti sekolah uji coba (NPSN placeholder 00000000) menjadi identitas
-- resmi SMPN 2 Karawang Barat. Idempoten dan tidak menimpa sekolah lain yang
-- sudah memakai NPSN asli.
-- =============================================================================

update public.schools s
set name = 'SMPN 2 Karawang Barat',
    npsn = '20217931',
    updated_at = now()
where s.npsn = '00000000'
  and not exists (
    select 1 from public.schools x
    where x.npsn = '20217931' and x.id <> s.id
  );

-- Jika identitas sudah dipakai (mis. instalasi lain sudah memakai NPSN asli),
-- setidaknya samakan nama tampilan untuk sekolah placeholder tersebut.
update public.schools s
set name = 'SMPN 2 Karawang Barat',
    updated_at = now()
where s.npsn = '00000000'
  and s.name in ('SMP Contoh Digital', 'SMP Uji Coba Staging');
