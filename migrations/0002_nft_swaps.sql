create table if not exists nft_swaps (
  id text primary key,
  from_address text not null,
  from_nft text not null,
  to_address text not null,
  to_nft text not null,
  offer_id text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists nft_swaps_to_nft on nft_swaps (to_nft);
create index if not exists nft_swaps_from_nft on nft_swaps (from_nft);
create index if not exists nft_swaps_to_address on nft_swaps (to_address);
create index if not exists nft_swaps_from_address on nft_swaps (from_address);
