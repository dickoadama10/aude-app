BEGIN;

LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.profiles IN EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS public.app_bootstrap_state (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    first_superadmin_claimed BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT INTO public.app_bootstrap_state (singleton, first_superadmin_claimed)
VALUES (TRUE, EXISTS (SELECT 1 FROM public.profiles))
ON CONFLICT (singleton) DO NOTHING;

ALTER TABLE public.profiles DISABLE TRIGGER protect_profile_roles_before_update;
UPDATE public.profiles AS profile
SET role = 'superadmin',
    permissions_json = '{}'::jsonb,
    updated_at = NOW()
WHERE profile.id = (
    SELECT id
    FROM public.profiles
    WHERE is_active AND role IN ('membre', 'admin')
    ORDER BY created_at, id
    LIMIT 1
)
AND NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE role = 'superadmin'
);
UPDATE public.profiles
SET permissions_json = COALESCE(permissions_json, '{}'::jsonb) || '{"manage_members":true}'::jsonb,
    updated_at = NOW()
WHERE role = 'admin';
ALTER TABLE public.profiles ENABLE TRIGGER protect_profile_roles_before_update;

CREATE OR REPLACE FUNCTION public.can_manage_finance()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE auth_user_id = auth.uid() AND is_active AND (
            role = 'superadmin' OR bureau_role IN ('tresorier', 'tresorier-adjoint') OR
            (role = 'admin' AND permissions_json ->> 'manage_finance' = 'true')
        )
    )
$$;

UPDATE public.app_bootstrap_state
SET first_superadmin_claimed = EXISTS (SELECT 1 FROM public.profiles)
WHERE singleton;

DROP INDEX IF EXISTS public.profiles_one_bureau_role;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_unique_bureau_role
ON public.profiles (bureau_role)
WHERE bureau_role NOT IN ('', 'conseil-administration', 'adjoint');

CREATE OR REPLACE FUNCTION public.create_member_profile()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    supplied_username TEXT;
    is_first_superadmin BOOLEAN := FALSE;
BEGIN
    supplied_username := COALESCE(NEW.raw_user_meta_data ->> 'username', split_part(NEW.email, '@', 1));
    IF supplied_username !~ '^[A-Za-z0-9._-]{3,32}$' THEN
        RAISE EXCEPTION 'Nom d’utilisateur invalide.';
    END IF;

    UPDATE public.app_bootstrap_state
    SET first_superadmin_claimed = TRUE
    WHERE singleton AND NOT first_superadmin_claimed
    RETURNING TRUE INTO is_first_superadmin;

    INSERT INTO public.profiles (auth_user_id, username, name, email, phone, role)
    VALUES (
        NEW.id,
        supplied_username,
        COALESCE(NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'name'), ''), supplied_username),
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data ->> 'phone', ''),
        CASE WHEN COALESCE(is_first_superadmin, FALSE) THEN 'superadmin' ELSE 'membre' END
    );
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_roles()
RETURNS TRIGGER
LANGUAGE PLPGSQL
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.email IS DISTINCT FROM OLD.email AND NOT EXISTS (
        SELECT 1 FROM auth.users WHERE id = OLD.auth_user_id AND email = NEW.email
    ) THEN
        RAISE EXCEPTION 'L’adresse e-mail doit être modifiée via Supabase Auth.';
    END IF;
    IF NOT public.is_superadmin() AND OLD.role <> 'membre' AND
        OLD.auth_user_id IS DISTINCT FROM auth.uid() AND (
            NEW.username IS DISTINCT FROM OLD.username OR
            NEW.name IS DISTINCT FROM OLD.name OR
            NEW.phone IS DISTINCT FROM OLD.phone OR
            NEW.profile_json IS DISTINCT FROM OLD.profile_json OR
            NEW.bureau_role IS DISTINCT FROM OLD.bureau_role OR
            NEW.is_active IS DISTINCT FROM OLD.is_active
        ) THEN
        RAISE EXCEPTION 'Seul le super-administrateur peut gérer les comptes administrateurs.';
    END IF;
    IF NOT public.is_superadmin() AND (
        NEW.role IS DISTINCT FROM OLD.role OR
        (NEW.bureau_role IS DISTINCT FROM OLD.bureau_role AND NOT public.has_permission('manage_members')) OR
        NEW.permissions_json IS DISTINCT FROM OLD.permissions_json OR
        NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id OR
        (NEW.is_active IS DISTINCT FROM OLD.is_active AND NEW.is_active)
    ) THEN
        RAISE EXCEPTION 'Seul le super-administrateur peut modifier les rôles d’accès et autorisations.';
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

ALTER TABLE public.app_bootstrap_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_bootstrap_state FROM PUBLIC, anon, authenticated;

COMMIT;
