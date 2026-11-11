-- B0001-02 breaking Workflow profile persistence contract.
-- Legacy model_constraints values are renamed, never translated or defaulted.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_profile_declarations' AND column_name = 'model_constraints'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_profile_declarations' AND column_name = 'agent_settings'
  ) THEN
    RAISE EXCEPTION 'workflow profile persistence contains both model_constraints and agent_settings';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_profile_declarations' AND column_name = 'model_constraints'
  ) THEN
    ALTER TABLE workflow_profile_declarations RENAME COLUMN model_constraints TO agent_settings;
  ELSIF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_profile_declarations' AND column_name = 'agent_settings'
  ) THEN
    RAISE EXCEPTION 'workflow profile persistence has no agent settings column';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION workflow_profile_agent_settings_valid(settings JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  selection JSONB;
BEGIN
  IF jsonb_typeof(settings) IS DISTINCT FROM 'object' THEN
    RETURN FALSE;
  END IF;
  IF jsonb_typeof(settings->'systemPrompt') IS DISTINCT FROM 'string'
    OR settings->>'systemPrompt' IS NULL
    OR btrim(settings->>'systemPrompt') = ''
    OR char_length(settings->>'systemPrompt') > 32000 THEN
    RETURN FALSE;
  END IF;
  IF jsonb_typeof(settings->'modelChain') IS DISTINCT FROM 'array' THEN
    RETURN FALSE;
  END IF;
  IF jsonb_array_length(settings->'modelChain') = 0 THEN
    RETURN FALSE;
  END IF;
  FOR selection IN SELECT item FROM jsonb_array_elements(settings->'modelChain') AS items(item) LOOP
    IF jsonb_typeof(selection) IS DISTINCT FROM 'object'
      OR jsonb_typeof(selection->'provider') IS DISTINCT FROM 'string'
      OR selection->>'provider' IS NULL
      OR btrim(selection->>'provider') = ''
      OR selection->>'provider' ~ '\s'
      OR char_length(selection->>'provider') > 512
      OR jsonb_typeof(selection->'model') IS DISTINCT FROM 'string'
      OR selection->>'model' IS NULL
      OR btrim(selection->>'model') = ''
      OR selection->>'model' ~ '\s'
      OR char_length(selection->>'model') > 512 THEN
      RETURN FALSE;
    END IF;
  END LOOP;
  RETURN TRUE;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'workflow_profile_declarations'::regclass
      AND conname = 'chk_workflow_profile_agent_settings_valid'
  ) THEN
    ALTER TABLE workflow_profile_declarations
      ADD CONSTRAINT chk_workflow_profile_agent_settings_valid
      CHECK (workflow_profile_agent_settings_valid(agent_settings));
  END IF;
END
$$;