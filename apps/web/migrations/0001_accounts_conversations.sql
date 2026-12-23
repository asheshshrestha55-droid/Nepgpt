-- Applied to Neon project nepgpt, branch main.
-- Managed Better Auth tables are provisioned by Neon in the neon_auth schema.

CREATE TABLE IF NOT EXISTS public.nepgpt_conversations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New chat',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nepgpt_conversations_user_updated_idx
  ON public.nepgpt_conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.nepgpt_messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES public.nepgpt_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nepgpt_messages_conversation_created_idx
  ON public.nepgpt_messages (conversation_id, created_at);

CREATE TABLE IF NOT EXISTS public.nepgpt_account_entitlements (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  is_unlimited boolean NOT NULL DEFAULT false,
  is_admin boolean NOT NULL DEFAULT false,
  daily_message_limit integer NOT NULL DEFAULT 25 CHECK (daily_message_limit >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES neon_auth."user"(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.nepgpt_daily_usage (
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  message_count integer NOT NULL DEFAULT 0 CHECK (message_count >= 0),
  PRIMARY KEY (user_id, usage_date)
);
