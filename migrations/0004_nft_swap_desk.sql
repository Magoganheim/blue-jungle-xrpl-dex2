create table if not exists nft_swap_desk (
  id text primary key,
  maker text not null,
  taker text not null,
  maker_nfts text not null,
  taker_nfts text not null,
  maker_xrp text not null default '',
  taker_xrp text not null default '',
  status text not null,
  submitter text not null default '',
  cosigner text not null default '',
  prepared_json text not null default '',
  cosigned_json text not null default '',
  outer_hash text not null default '',
  expiration integer not null default 0,
  submitter_sequence integer not null default 0,
  cosigner_sequence integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists nft_swap_desk_maker on nft_swap_desk (maker);
create index if not exists nft_swap_desk_taker on nft_swap_desk (taker);
