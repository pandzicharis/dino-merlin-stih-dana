-- Tabele: pretplate na obavijesti (ispod) i stihovi + raspored koje uređuje
-- admin (na dnu fajla). Javni sajt stihove NE čita iz baze po posjeti — čita
-- ih regeneracija stranice, jednom po izmjeni (vidi lib/catalog.ts).
--
-- Shema je idempotentna: isti fajl se pokreće i na praznom projektu i preko
-- onog koji već radi. Nakon svake izmjene ovdje — SQL Editor → pokreni cijeli
-- fajl ponovo. Nema zasebnih migracija koje bi se raspale iz koraka.

create table if not exists push_subscriptions (
  endpoint   text primary key,
  p256dh     text not null,
  auth       text not null,
  send_hour  smallint not null default 12,          -- lokalno vrijeme korisnika
  tz         text not null default 'Europe/Sarajevo',
  created_at timestamptz not null default now(),
  last_ok    timestamptz
);

-- Sarajevski datum stiha koji je ovom uređaju STVARNO otišao.
--
-- Upisuje se tek kad push servis primi obavijest (`finish_push_batch`), nikad
-- unaprijed. Ranije je oznaku postavljalo samo preuzimanje porcije, prije
-- slanja — i to je bio tihi gubitak dana: svaki pad između preuzimanja i
-- slanja, svaki `?force=1` test i svaka pogrešna varijabla okoline označili
-- bi ljude kao "dobili su", pa bi pravi prolaz u 12 zatekao prazan red i
-- mirno javio da je sve poslano. Sada dan zatvara jedino uspjeh.
alter table push_subscriptions add column if not exists last_sent_on date;

-- Oznaka konkretnog prolaza slanja. Dispatcher generiše jedan uuid i da ga
-- svim workerima; red koji je u ovom prolazu već uzet ne može biti uzet drugi
-- put. Time i `?force=1` postaje bezopasan — bez ovoga bi force petlja vrtjela
-- iste ljude unedogled.
alter table push_subscriptions add column if not exists last_run uuid;

-- Kad je red zadnji put preuzet. Kratka posudba (vidi CLAIM_LEASE dolje):
-- dok traje, drugi prolaz ovaj red ne dira, pa se dva okidača koja se
-- preklope ne mogu sudariti. Kad istekne, red je opet na redu — zato pad
-- usred slanja više ne znači propušten dan, nego zakašnjelu obavijest.
alter table push_subscriptions add column if not exists claimed_at timestamptz;

alter table push_subscriptions add column if not exists last_error text;

-- Slanje više ne gleda ni sat ni zonu, pa indeks po `send_hour` nema koga
-- posluživati. Stariji oblik `due_idx` je bio (last_sent_on, send_hour) —
-- `create index if not exists` ga ne bi prepisao, zato prvo ispada.
drop index if exists push_subscriptions_send_hour_idx;
drop index if exists push_subscriptions_due_idx;

-- Pokriva cijeli uslov slanja: "ko još nije dobio stih za ovaj dan".
create index if not exists push_subscriptions_due_idx
  on push_subscriptions (last_sent_on);

create index if not exists push_subscriptions_last_run_idx
  on push_subscriptions (last_run);

-- Pristup ide isključivo preko service-role ključa sa servera.
alter table push_subscriptions enable row level security;


-- ─────────────────────────────────────────────────────────────────────
--  Zaštita od neispravne vremenske zone
--
--  `now() at time zone tz` PUKNE ako tz nije poznat Postgresu, i to obori
--  cijeli upit — dakle jedan red s besmislenom zonom zaustavi slanje SVIMA.
--  Zato se nepoznata zona tiho svede na Sarajevo umjesto da se pusti u tabelu.
-- ─────────────────────────────────────────────────────────────────────

create or replace function push_subscriptions_sanitize()
returns trigger
language plpgsql
as $$
begin
  -- Zona se provjerava tako što se jednom upotrijebi, a ne traženjem po
  -- `pg_timezone_names`. Ta lista ima ~600 redova i njeno prolaženje košta
  -- oko 20 ms — po redu. Ovo je obična pretraga u kešu zona, bez mjerljive cijene.
  begin
    perform now() at time zone new.tz;
  exception when others then
    new.tz := 'Europe/Sarajevo';
  end;

  if new.tz is null then
    new.tz := 'Europe/Sarajevo';
  end if;

  if new.send_hour is null or new.send_hour < 0 or new.send_hour > 23 then
    new.send_hour := 12;
  end if;

  return new;
end;
$$;

drop trigger if exists push_subscriptions_sanitize_trg on push_subscriptions;

-- `update of tz, send_hour` je ovdje bitno, ne kozmetika.
--
-- Bez toga se trigger vrti na SVAKI update reda — a slanje ne radi ništa
-- drugo nego u petlji ažurira `last_sent_on`, `last_run`, `claimed_at` i
-- `last_ok`. Provjera zone bi se tako plaćala na svaku poslanu obavijest, u
-- poslu u kojem su upravo ta ažuriranja vruća putanja.
create trigger push_subscriptions_sanitize_trg
  before insert or update of tz, send_hour on push_subscriptions
  for each row execute function push_subscriptions_sanitize();


-- ─────────────────────────────────────────────────────────────────────
--  Kad se šalje
--
--  Ruta NE odlučuje o vremenu — odlučuje okidač. Kad god se pozove, šalje
--  svima koji još nisu dobili stih za taj dan. Vrijeme se podešava
--  rasporedom crona, na jednom mjestu, umjesto da se krije u uslovu upita.
--
--  Ključ za duplikate je zato SARAJEVSKI datum, ne korisnikov lokalni dan:
--  svako ima svoj stih, ali jedan dnevno, i dan se svima mijenja po
--  sarajevskom satu (vidi lib/date.ts), pa je "dobio stih za 25.09."
--  jedina činjenica koja se pamti. Time iz vruće putanje ispada svako
--  računanje s vremenskim zonama.
--
--  Zato okidač smije biti pozvan i deset puta dnevno: prvi uspjeh zatvori
--  dan, ostali prolazi zateknu prazan red. Upravo to i koristi raspored u
--  .github/workflows/daily-push.yml — više pokušaja, da propušten okidač ne
--  znači propušten dan.
--
--  `send_hour` i `tz` ostaju u tabeli — više ne odlučuju ni o čemu, ali su
--  tu ako se ikad uvede da svako bira svoje vrijeme.
-- ─────────────────────────────────────────────────────────────────────

-- Potpisi se mijenjaju, a `create or replace` ne mijenja potpis — staro mora
-- ispasti prvo, inače bi uz nove ostale i stare funkcije. Dvije istoimene
-- funkcije nisu bezazlene: PostgREST tad ne zna koju da zove i vrati grešku.
drop function if exists claim_due_subscriptions(uuid, int, boolean);
drop function if exists count_due_subscriptions(uuid, boolean);
drop function if exists push_subscription_is_due(text, smallint, date);
drop function if exists finish_push_batch(text[], text[], text[], text);
-- potpisi bez `p_proba` (do novembra 2026)
drop function if exists claim_due_subscriptions(uuid, date, int, boolean);
drop function if exists count_due_subscriptions(uuid, date, boolean);


-- ─────────────────────────────────────────────────────────────────────
--  Lažne pretplate (proba opterećenja, scripts/proba-5000.mjs)
--
--  Adresa im je `https://<test-deploy>/api/proba-push?id=…&tip=…&p=<oznaka>`
--  i primaju ih samo preview deployi. `p_proba` dijeli posao na dva
--  odvojena svijeta:
--
--    null      pravo slanje — lažne se NIKAD ne diraju, čak i da ostanu u
--              bazi nakon prekinute probe
--    <oznaka>  proba — samo lažne s tom oznakom; pravi korisnici ne mogu
--              dobiti probnu obavijest ni kad test i produkcija dijele bazu
-- ─────────────────────────────────────────────────────────────────────


-- ─────────────────────────────────────────────────────────────────────
--  Atomsko preuzimanje porcije
--
--  `for update skip locked` je ovdje cijela poenta: više workera može zvati
--  ovu funkciju istovremeno i svaki dobije SVOJ, tuđem disjunktan skup.
--
--  Preuzimanje NE zatvara dan — samo posuđuje red na dvije minute i pamti
--  koji ga je prolaz uzeo. Dan zatvara tek `finish_push_batch`, i to samo
--  onima kojima je obavijest stvarno otišla. Dvije minute su duže od
--  najduže porcije, a kraće od razmaka između dva okidača: preklopljena
--  prolaza se zato ne mogu sudariti, a red koji ostane visiti nakon pada
--  sam se vrati u posao.
-- ─────────────────────────────────────────────────────────────────────

create or replace function claim_due_subscriptions(
  p_run   uuid,
  p_today date,
  p_limit int default 500,
  p_force boolean default false,
  p_proba text default null
)
returns table (endpoint text, p256dh text, auth text)
language sql
as $$
  with due as (
    select s.endpoint
      from push_subscriptions s
     where s.last_run is distinct from p_run
       and (p_force or s.last_sent_on is distinct from p_today)
       and (p_force or s.claimed_at is null or s.claimed_at < now() - interval '2 minutes')
       and case when p_proba is null
                then strpos(s.endpoint, '/api/proba-push?') = 0
                else strpos(s.endpoint, '/api/proba-push?') > 0
                     and right(s.endpoint, length(p_proba) + 3) = '&p=' || p_proba
           end
     order by s.endpoint
     limit p_limit
       for update skip locked
  )
  update push_subscriptions s
     set last_run   = p_run,
         claimed_at = now()
    from due
   where s.endpoint = due.endpoint
  returning s.endpoint, s.p256dh, s.auth;
$$;


create or replace function count_due_subscriptions(
  p_run   uuid,
  p_today date,
  p_force boolean default false,
  p_proba text default null
)
returns bigint
language sql
stable
as $$
  select count(*)
    from push_subscriptions s
   where s.last_run is distinct from p_run
     and (p_force or s.last_sent_on is distinct from p_today)
     and (p_force or s.claimed_at is null or s.claimed_at < now() - interval '2 minutes')
     and case when p_proba is null
              then strpos(s.endpoint, '/api/proba-push?') = 0
              else strpos(s.endpoint, '/api/proba-push?') > 0
                   and right(s.endpoint, length(p_proba) + 3) = '&p=' || p_proba
         end;
$$;


-- ─────────────────────────────────────────────────────────────────────
--  Zatvaranje porcije — jedan poziv umjesto tri
--
--  Endpointi putuju u TIJELU zahtjeva, ne u URL-u. `.in('endpoint', [...])`
--  iz supabase-js ih lijepi u query string; na par hiljada pretplatnika to
--  je URL od nekoliko megabajta i odgovor 414.
--
--  `p_today` je datum koji se upisuje uspješnima. Kad je null — a tako ga
--  šalje `?force=1` — obavijest ode, ali dan ostaje otvoren. Tako test ne
--  može pojesti pravo slanje u 12.
-- ─────────────────────────────────────────────────────────────────────

create or replace function finish_push_batch(
  p_ok    text[] default '{}',
  p_dead  text[] default '{}',
  p_retry text[] default '{}',
  p_error text    default null,
  p_today date    default null
)
returns void
language plpgsql
as $$
begin
  -- Jedino mjesto na kojem se dan zatvara, i to tek nakon što je push servis
  -- obavijest primio.
  if array_length(p_ok, 1) is not null then
    update push_subscriptions
       set last_ok      = now(),
           last_error   = null,
           last_sent_on = coalesce(p_today, last_sent_on)
     where endpoint = any(p_ok);
  end if;

  -- Uređaj je odjavljen ili obrisan (404/410). Briše se odmah — lista koja
  -- truli znači da svaki sljedeći prolaz plaća slanje na mrtve adrese.
  if array_length(p_dead, 1) is not null then
    delete from push_subscriptions where endpoint = any(p_dead);
  end if;

  -- Sve što nije prošlo: prolazna greška kod push servisa (429/5xx) i naša
  -- greška (npr. pogrešan VAPID ključ) idu istim putem — dan im ostaje
  -- otvoren, posudba se pušta odmah, pa ih sljedeći okidač pokupi.
  --
  -- `last_run` se NE dira, i to je bitno. Njega je claim postavio na tekući
  -- prolaz, pa ovako isti prolaz ovaj red više ne može uzeti — a sljedeći,
  -- s drugim uuid-om, može. Da se ovdje brisao i `last_run`, red bi odmah
  -- opet bio na redu istom workeru: push servis koji uporno vraća 503
  -- značio bi vrtnju u prazno dok ne istekne cijeli budžet funkcije.
  if array_length(p_retry, 1) is not null then
    update push_subscriptions
       set last_error = p_error,
           claimed_at = null
     where endpoint = any(p_retry);
  end if;
end;
$$;


-- ─────────────────────────────────────────────────────────────────────
--  Brava — dva slanja nikad istovremeno
--
--  Preuzimanje porcija već čuva od duplikata (`skip locked` + posudba),
--  pa brava nije tu zbog tačnosti nego zbog reda: drugi okidač u istom
--  trenutku ne udvostruči posao, a proba ne može ići uz pravo slanje.
--
--  Brava je posudba s rokom, ne sesija: funkcija koja padne ne pusti je,
--  pa je pusti vrijeme (`p_seconds`, duže od `maxDuration` rute). Ruta je
--  u produkciji zove "otvorenih vrata" — greška ovdje ne zaustavlja slanje.
-- ─────────────────────────────────────────────────────────────────────

create table if not exists push_lock (
  name   text primary key,
  holder uuid not null,
  until  timestamptz not null
);

alter table push_lock enable row level security;

-- true = brava je naša (nova, istekla tuđa, ili već naša pa produžena)
create or replace function take_push_lock(p_name text, p_holder uuid, p_seconds int default 90)
returns boolean
language sql
as $$
  with t as (
    insert into push_lock as l (name, holder, until)
    values (p_name, p_holder, now() + make_interval(secs => p_seconds))
    on conflict (name) do update
       set holder = excluded.holder,
           until  = excluded.until
     where l.until < now() or l.holder = excluded.holder
    returning 1
  )
  select exists (select 1 from t);
$$;

create or replace function release_push_lock(p_name text, p_holder uuid)
returns void
language sql
as $$
  delete from push_lock where name = p_name and holder = p_holder;
$$;


-- ─────────────────────────────────────────────────────────────────────
--  Dozvole: sve ide preko service-role ključa sa servera.
-- ─────────────────────────────────────────────────────────────────────

revoke all on function claim_due_subscriptions(uuid, date, int, boolean, text) from public, anon, authenticated;
revoke all on function count_due_subscriptions(uuid, date, boolean, text)      from public, anon, authenticated;
revoke all on function finish_push_batch(text[], text[], text[], text, date)   from public, anon, authenticated;
revoke all on function take_push_lock(text, uuid, int)                         from public, anon, authenticated;
revoke all on function release_push_lock(text, uuid)                           from public, anon, authenticated;

grant execute on function claim_due_subscriptions(uuid, date, int, boolean, text) to service_role;
grant execute on function count_due_subscriptions(uuid, date, boolean, text)      to service_role;
grant execute on function finish_push_batch(text[], text[], text[], text, date)   to service_role;
grant execute on function take_push_lock(text, uuid, int)                         to service_role;
grant execute on function release_push_lock(text, uuid)                           to service_role;


-- ─────────────────────────────────────────────────────────────────────
--  Stihovi — uređuje ih admin (/admin)
--
--  Svako izvlači svoj stih na uređaju (lib/draw.ts), iz aktivnih stihova.
--  Kalendar: `verse_schedule` — stih koji je admin izabrao za dan (manual)
--  i sidra (današnji stih upisan prije izmjene kataloga). Ostali dani idu
--  redom (lib/schedule.ts). `catalog_meta` se više ne koristi.
--
--  Dok je `verses` prazna, sajt koristi početnu listu iz data/verses.ts, a
--  prva izmjena u adminu je upiše ovdje.
-- ─────────────────────────────────────────────────────────────────────

create table if not exists verses (
  id         text primary key,
  text       text not null check (char_length(text) between 1 and 200),
  song       text not null,
  album      text not null,
  year       smallint not null,
  mood       text not null,
  youtube    text,
  sort       integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists verses_sort_idx on verses (sort, id);

create table if not exists verse_schedule (
  day      date primary key,
  -- brisanje stiha vraća njegove dane u automatsku rotaciju
  verse_id text not null references verses (id) on delete cascade
);

-- Dan koji je admin sam postavio (oznaka u kalendaru).
alter table verse_schedule add column if not exists manual boolean not null default false;

-- Arhiviran stih ne ulazi u raspored, ali ostaje za prošle dane i stare linkove.
alter table verses add column if not exists active boolean not null default true;
-- font stiha iz admina (lib/fonts.ts): "cormorant;4-6:greatvibes.b"; prazno = Fraunces
alter table verses add column if not exists font text;

-- opis uz album ili umjesto njega (pjesma bez albuma: singl, uživo…)
alter table verses add column if not exists description text;

-- Sitna podešavanja kataloga; za sada samo `plan_start` — dan od kojeg se
-- raspored računa (sve prije njega je zaključano u verse_schedule).
create table if not exists catalog_meta (
  key   text primary key,
  value text
);

alter table verses enable row level security;
alter table catalog_meta enable row level security;
alter table verse_schedule enable row level security;

-- Statistika stihova (admin → Statistika) — bez ijednog ličnog podatka:
-- koliko je koji stih otvoren, sačuvan i podijeljen, po danu. Uređaj isti
-- stih broji jednom dnevno po radnji (lib/stats-client.ts), upis ide kroz
-- /api/stats → bump_verse_stat.
create table if not exists verse_stats (
  verse_id text not null,
  day      date not null default current_date,
  opens    integer not null default 0,
  saves    integer not null default 0,
  shares   integer not null default 0,
  primary key (verse_id, day)
);

create or replace function bump_verse_stat(vid text, kind text)
returns void
language sql
as $$
  insert into verse_stats (verse_id, day, opens, saves, shares)
  values (vid, current_date, (kind = 'open')::int, (kind = 'save')::int, (kind = 'share')::int)
  on conflict (verse_id, day) do update set
    opens  = verse_stats.opens  + excluded.opens,
    saves  = verse_stats.saves  + excluded.saves,
    shares = verse_stats.shares + excluded.shares;
$$;

alter table verse_stats enable row level security;

-- Uređaji (admin → Statistika) — opet bez ličnih podataka, samo brojevi po
-- danu: prvo pokretanje instalirane aplikacije na uređaju (instalacija) i
-- dnevni dolazak, u aplikaciji ili na webu (lib/stats-client.ts trackVisit).
create table if not exists app_stats (
  day       date primary key default current_date,
  installs  integer not null default 0,
  app_opens integer not null default 0,
  web_opens integer not null default 0
);

create or replace function bump_app_stat(kind text)
returns void
language sql
as $$
  insert into app_stats (day, installs, app_opens, web_opens)
  values (current_date, (kind = 'install')::int, (kind = 'app')::int, (kind = 'web')::int)
  on conflict (day) do update set
    installs  = app_stats.installs  + excluded.installs,
    app_opens = app_stats.app_opens + excluded.app_opens,
    web_opens = app_stats.web_opens + excluded.web_opens;
$$;

alter table app_stats enable row level security;

revoke all on function bump_app_stat(text) from public, anon, authenticated;
grant execute on function bump_app_stat(text) to service_role;
