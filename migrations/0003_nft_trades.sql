create table if not exists nft_trades (
  id text primary key,
  from_address text not null,
  to_address text not null,
  to_nft text not null,
  give_ids text not null,
  from_sequence integer not null,
  to_sequence integer not null,
  expiration integer not null,
  batch_json text not null,
  created_at timestamptz not null default now()
);

create index if not exists nft_trades_to_address on nft_trades (to_address);
create index if not exists nft_trades_from_address on nft_trades (from_address);
create index if not exists nft_trades_to_nft on nft_trades (to_nft);
