create table if not exists wallet_messages (
  id text primary key,
  sender text not null,
  recipient text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists wallet_messages_sender on wallet_messages (sender, created_at desc);
create index if not exists wallet_messages_recipient on wallet_messages (recipient, created_at desc);
