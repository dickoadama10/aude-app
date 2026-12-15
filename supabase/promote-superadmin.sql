BEGIN;

DO $$
DECLARE
    member_count INTEGER;
    superadmin_count INTEGER;
BEGIN
    SELECT COUNT(*)
    INTO member_count
    FROM public.profiles
    WHERE LOWER(username) = LOWER('dickoadama');

    IF member_count <> 1 THEN
        RAISE EXCEPTION 'Promotion refusee : le profil dickoadama doit exister exactement une fois.';
    END IF;

    SELECT COUNT(*)
    INTO superadmin_count
    FROM public.profiles
    WHERE role = 'superadmin' AND is_active;

    IF superadmin_count > 0 THEN
        RAISE EXCEPTION 'Promotion refusee : un super-administrateur existe deja.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE LOWER(username) = LOWER('dickoadama')
          AND role = 'membre'
          AND is_active
    ) THEN
        RAISE EXCEPTION 'Promotion refusee : dickoadama doit etre un membre actif.';
    END IF;
END;
$$;

ALTER TABLE public.profiles DISABLE TRIGGER protect_profile_roles_before_update;

UPDATE public.profiles
SET role = 'superadmin',
    permissions_json = '{}'::jsonb,
    updated_at = NOW()
WHERE LOWER(username) = LOWER('dickoadama')
  AND role = 'membre'
  AND is_active;

ALTER TABLE public.profiles ENABLE TRIGGER protect_profile_roles_before_update;

COMMIT;
