-- =============================================================================
-- SafMove Production Hardening Migration
-- Idempotency, Atomic Trip Claim RPC, State-Transition Guard, and Indexes
-- Safe to run in Supabase SQL Editor (idempotent where possible)
-- =============================================================================

-- 1. Idempotency column on public.trips for retry-safe booking creation
ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS client_request_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_client_request_id_unique
  ON public.trips (client_request_id)
  WHERE client_request_id IS NOT NULL;

-- 2. Unique checkpoint index on driver_locations for single-row upsert per driver
CREATE UNIQUE INDEX IF NOT EXISTS idx_driver_locations_driver_id_unique
  ON public.driver_locations (driver_id);

-- 3. Composite performance indexes (hot paths: online radar, dispatch feed, GPS)
CREATE INDEX IF NOT EXISTS idx_drivers_status_is_online
  ON public.drivers (status, "isOnline");

CREATE INDEX IF NOT EXISTS idx_trips_status_created_at_desc
  ON public.trips (status, "createdAt" DESC);

CREATE INDEX IF NOT EXISTS idx_driver_locations_driver_id_is_active
  ON public.driver_locations (driver_id, is_active);

-- 4. Trip state-transition guard trigger
-- Supports both app status aliases (arriving/in_progress) and canonical names (arrived/started)
CREATE OR REPLACE FUNCTION public.enforce_trip_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_old text := lower(coalesce(OLD.status, ''));
  v_new text := lower(coalesce(NEW.status, ''));
BEGIN
  IF v_old = v_new THEN
    RETURN NEW;
  END IF;

  IF v_old = 'completed' THEN
    RAISE EXCEPTION 'Invalid trip status transition: completed trip cannot change to %', v_new
      USING ERRCODE = '22023';
  END IF;

  IF v_old = 'cancelled' THEN
    RAISE EXCEPTION 'Invalid trip status transition: cancelled trip cannot change to %', v_new
      USING ERRCODE = '22023';
  END IF;

  -- Allow cancellation from any active pre-completion state
  IF v_new = 'cancelled' AND v_old IN ('requested', 'accepted', 'arrived', 'arriving', 'started', 'in_progress') THEN
    RETURN NEW;
  END IF;

  -- Valid forward transitions
  IF (v_old = 'requested' AND v_new = 'accepted')
     OR (v_old = 'accepted' AND v_new IN ('arrived', 'arriving', 'started', 'in_progress'))
     OR (v_old IN ('arrived', 'arriving') AND v_new IN ('started', 'in_progress'))
     OR (v_old IN ('started', 'in_progress') AND v_new = 'completed')
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid trip status transition from % to %', v_old, v_new
    USING ERRCODE = '22023';
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_trip_status_transition ON public.trips;
CREATE TRIGGER trg_enforce_trip_status_transition
  BEFORE UPDATE OF status ON public.trips
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_trip_status_transition();

-- 5. Atomic trip acceptance RPC (prevents double-bookings under concurrent taps)
-- Uses TEXT IDs to match SafMove schema; if your live table uses UUID IDs,
-- change parameter types to (p_trip_id uuid, p_driver_id uuid).
CREATE OR REPLACE FUNCTION public.accept_trip(
  p_trip_id uuid,
  p_driver_id uuid
)
RETURNS public.trips
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_driver public.drivers%ROWTYPE;
  v_trip   public.trips%ROWTYPE;
BEGIN
  SELECT * INTO v_driver
  FROM public.drivers
  WHERE id::text = p_driver_id::text
    AND status = 'approved'
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver % is not approved or does not exist', p_driver_id
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.trips
  SET
    status = 'accepted',
    "driverId" = v_driver.id,
    "driverName" = v_driver."fullName",
    "driverPhone" = v_driver.phone,
    "driverPlate" = v_driver."motorcyclePlate",
    "driverPhoto" = v_driver."avatarUrl",
    "updatedAt" = NOW()
  WHERE id::text = p_trip_id::text
    AND status = 'requested'
    AND ("driverId" IS NULL OR "driverId"::text = '')
  RETURNING * INTO v_trip;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TRIP_ALREADY_CLAIMED: Trip % has already been accepted or is no longer available', p_trip_id
      USING ERRCODE = 'P0001';
  END IF;

  RETURN v_trip;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_trip(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_trip(uuid, uuid) TO authenticated;

-- 6. Fix RLS infinite recursion on public.profiles
-- Use a SECURITY DEFINER helper so policies can check admin status without querying profiles under RLS.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_admin FROM public.profiles WHERE id::text = auth.uid()::text),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Drop any recursive admin policies on profiles and recreate non-recursive ones
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users and admins can read profiles"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id::text = auth.uid()::text OR public.is_admin());

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (id::text = auth.uid()::text);

CREATE POLICY "Users and admins can update profiles"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id::text = auth.uid()::text OR public.is_admin())
  WITH CHECK (id::text = auth.uid()::text OR public.is_admin());

-- Ensure Realtime broadcasts new passenger sign-ups to AdminPortal
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'profiles'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'passengers' AND table_type = 'BASE TABLE'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'passengers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.passengers;
  END IF;
END $$;

-- 7. RLS Policies for public.passengers (only if it is a BASE TABLE) and Admin driver edits
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'passengers' AND table_type = 'BASE TABLE'
  ) THEN
    EXECUTE 'ALTER TABLE public.passengers ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "Passengers and admins can read passengers" ON public.passengers';
    EXECUTE 'CREATE POLICY "Passengers and admins can read passengers"
      ON public.passengers FOR SELECT
      TO authenticated
      USING (auth.uid()::text = user_id::text OR public.is_admin())';

    EXECUTE 'DROP POLICY IF EXISTS "Passengers can insert own passenger row" ON public.passengers';
    EXECUTE 'CREATE POLICY "Passengers can insert own passenger row"
      ON public.passengers FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid()::text = user_id::text OR public.is_admin())';

    EXECUTE 'DROP POLICY IF EXISTS "Passengers and admins can update passengers" ON public.passengers';
    EXECUTE 'CREATE POLICY "Passengers and admins can update passengers"
      ON public.passengers FOR UPDATE
      TO authenticated
      USING (auth.uid()::text = user_id::text OR public.is_admin())
      WITH CHECK (auth.uid()::text = user_id::text OR public.is_admin())';

    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS idx_passengers_user_id_unique
      ON public.passengers (user_id)
      WHERE user_id IS NOT NULL AND user_id <> ''''';
  END IF;
END $$;

DROP POLICY IF EXISTS "Admins can update drivers" ON public.drivers;
CREATE POLICY "Admins can update drivers"
  ON public.drivers FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
