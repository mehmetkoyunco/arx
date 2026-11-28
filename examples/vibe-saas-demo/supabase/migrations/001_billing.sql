CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY,
  user_email text NOT NULL,
  plan text NOT NULL
);

DROP TABLE legacy_billing;
