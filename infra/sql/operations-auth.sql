-- Apply as the stable schema owner after application migrations.
-- Retire credential mutation entrypoints; cloud operators use one-time links.
DROP FUNCTION IF EXISTS videoq_security.smoke_create(uuid,text,boolean);
DROP FUNCTION IF EXISTS videoq_security.smoke_password(text,text);
CREATE OR REPLACE FUNCTION videoq_security.smoke_create(p_id uuid, p_ai boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  INSERT INTO public.users(id,username,email,name,role,email_verified,password_reset_required,is_over_quota,
    used_ai_answers,used_processing_seconds,used_storage_bytes,quota_source,processing_limit_minutes,
    ai_answers_limit,storage_limit_gb,monthly_upload_limit_gb)
    VALUES(p_id::text,'ops_smoke_'||p_id::text,p_id::text||'@example.invalid','VideoQ automated smoke check',
      'user',true,false,false,0,0,0,'admin',1,CASE WHEN p_ai THEN 3 ELSE 0 END,0.01,0.01);
  INSERT INTO videoq_security.smoke_identities(user_id) VALUES(p_id::text);
END $$;
CREATE OR REPLACE FUNCTION videoq_security.smoke_magic_link(p_id text, p_digest text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE owner_email text;
BEGIN
  IF p_digest IS NULL OR p_digest !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'INVALID_MAGIC_LINK_DIGEST'; END IF;
  SELECT email INTO owner_email FROM videoq_security.smoke_users WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNSAFE_SMOKE_IDENTITY'; END IF;
  INSERT INTO public.verification(id,identifier,value,expires_at)
    VALUES(gen_random_uuid()::text,'magic-link:'||p_digest,
      json_build_object('type','magic-link','email',owner_email)::text,now()+interval '1 minute');
END $$;
DROP FUNCTION IF EXISTS videoq_security.demo_prepare(uuid,text);
CREATE OR REPLACE FUNCTION videoq_security.demo_prepare(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE existing record;
BEGIN
  IF (SELECT count(*) FROM videoq_security.demo_users)>1 THEN RAISE EXCEPTION 'DEMO_OWNER_COLLISION'; END IF;
  SELECT * INTO existing FROM videoq_security.demo_users FOR UPDATE;
  IF FOUND THEN
    IF existing.id<>p_id::text OR existing.username IS DISTINCT FROM 'videoq_public_demo' OR existing.email IS DISTINCT FROM 'public-demo@videoq.jp'
      OR existing.name IS DISTINCT FROM 'VideoQ public demo' OR existing.role IS DISTINCT FROM 'user' OR existing.quota_source IS DISTINCT FROM 'admin'
      OR existing.is_over_quota IS DISTINCT FROM false THEN RAISE EXCEPTION 'DEMO_OWNER_IDENTITY_MISMATCH'; END IF;
    UPDATE public.users SET ai_answers_limit=100,processing_limit_minutes=20,storage_limit_gb=0.1,
      monthly_upload_limit_gb=0.1 WHERE id=existing.id;
  ELSE
    INSERT INTO public.users(id,username,email,name,role,email_verified,password_reset_required,is_over_quota,
      used_ai_answers,used_processing_seconds,used_storage_bytes,quota_source,processing_limit_minutes,
      ai_answers_limit,storage_limit_gb,monthly_upload_limit_gb)
      VALUES(p_id::text,'videoq_public_demo','public-demo@videoq.jp','VideoQ public demo','user',true,false,
        false,0,0,0,'admin',20,100,0.1,0.1);
  END IF;
END $$;
CREATE OR REPLACE FUNCTION videoq_security.demo_magic_link(p_id text, p_digest text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE existing record;
BEGIN
  IF p_digest IS NULL OR p_digest !~ '^[A-Za-z0-9_-]{43}$' THEN RAISE EXCEPTION 'INVALID_MAGIC_LINK_DIGEST'; END IF;
  IF (SELECT count(*) FROM videoq_security.demo_users)<>1 THEN RAISE EXCEPTION 'DEMO_OWNER_COLLISION'; END IF;
  SELECT * INTO existing FROM videoq_security.demo_users WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR existing.username IS DISTINCT FROM 'videoq_public_demo' OR existing.email IS DISTINCT FROM 'public-demo@videoq.jp'
    OR existing.name IS DISTINCT FROM 'VideoQ public demo' OR existing.role IS DISTINCT FROM 'user'
    OR existing.quota_source IS DISTINCT FROM 'admin' OR existing.is_over_quota IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'DEMO_OWNER_IDENTITY_MISMATCH';
  END IF;
  INSERT INTO public.verification(id,identifier,value,expires_at)
    VALUES(gen_random_uuid()::text,'magic-link:'||p_digest,
      json_build_object('type','magic-link','email',existing.email)::text,now()+interval '1 minute');
END $$;
REVOKE ALL ON FUNCTION videoq_security.smoke_create(uuid,boolean),videoq_security.smoke_magic_link(text,text),
  videoq_security.demo_prepare(uuid),videoq_security.demo_magic_link(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION videoq_security.smoke_create(uuid,boolean),videoq_security.smoke_magic_link(text,text) TO videoq_smoke_access;
GRANT EXECUTE ON FUNCTION videoq_security.demo_prepare(uuid),videoq_security.demo_magic_link(text,text) TO videoq_demo_access;
