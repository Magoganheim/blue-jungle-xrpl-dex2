alter table nft_swap_desk add column if not exists cosign_payload text not null default '';
