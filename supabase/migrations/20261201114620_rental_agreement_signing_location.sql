ALTER TABLE public.rental_agreements
  ADD COLUMN IF NOT EXISTS signing_location TEXT DEFAULT '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka';

ALTER TABLE public.rental_agreement_versions
  ADD COLUMN IF NOT EXISTS signing_location TEXT DEFAULT '146/5A, Dutugamunu Street, Caldera Gardens, Kohuwala, Sri Lanka';
