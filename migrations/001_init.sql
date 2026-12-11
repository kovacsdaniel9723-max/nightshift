create table pairs (
  id uuid primary key,
  invite_code text not null unique,
  xp integer not null default 0,
  created_at timestamptz not null default now(),
  constraint pairs_invite_code_len check (char_length(invite_code) = 8),
  constraint pairs_xp_nonnegative check (xp >= 0)
);

create table players (
  id uuid primary key,
  pair_id uuid not null references pairs (id),
  display_name text not null,
  created_at timestamptz not null default now(),
  constraint players_name_len check (char_length(display_name) between 1 and 32)
);

create index players_pair_id_idx on players (pair_id);

create table missions (
  id uuid primary key,
  pair_id uuid not null references pairs (id),
  slug text,
  title text not null,
  place_name text not null,
  body text not null,
  lat double precision not null,
  lng double precision not null,
  xp_reward integer not null,
  is_surprise boolean not null default false,
  author_player_id uuid references players (id),
  recipient_player_id uuid references players (id),
  accepted_at timestamptz,
  xp_awarded boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint missions_title_len check (char_length(title) between 1 and 80),
  constraint missions_place_len check (char_length(place_name) between 1 and 80),
  constraint missions_body_len check (char_length(body) between 1 and 700),
  constraint missions_xp_reward check (xp_reward > 0 and xp_reward <= 200),
  constraint missions_lat check (lat between 47.3 and 47.7),
  constraint missions_lng check (lng between 18.8 and 19.4)
);

create index missions_pair_id_idx on missions (pair_id, sort_order);

create table mission_marks (
  mission_id uuid not null references missions (id),
  player_id uuid not null references players (id),
  created_at timestamptz not null default now(),
  primary key (mission_id, player_id)
);

create table journal_entries (
  id uuid primary key,
  pair_id uuid not null references pairs (id),
  player_id uuid not null references players (id),
  body text not null,
  created_at timestamptz not null default now(),
  constraint journal_body_len check (char_length(body) between 1 and 400)
);

create index journal_entries_pair_id_idx on journal_entries (pair_id, created_at desc);
