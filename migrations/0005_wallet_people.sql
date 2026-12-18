create table if not exists wallet_profiles (
  address text primary key,
  name text not null,
  x_handle text not null default '',
  pfp text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists wallet_friends (
  owner text not null,
  friend text not null,
  created_at timestamptz not null default now(),
  primary key (owner, friend)
);

create index if not exists wallet_friends_owner on wallet_friends (owner);
