-- Homework 3: Math (typed answers + figures) and Grammar (Modifiers).
-- Both reuse the multiple-choice tables; the modifier steps get their own key and attempt tables.

alter table public.practice_sets drop constraint if exists practice_sets_kind_check;
alter table public.practice_sets add constraint practice_sets_kind_check
  check (kind in ('subject_verb', 'multiple_choice', 'trim_subject_verb', 'math', 'modifier'));

-- Math: an optional figure, and typed ("student-produced") answers.
alter table public.choice_questions add column if not exists figure text;       -- path under assets/
alter table public.choice_questions add column if not exists figure_alt text;
alter table public.choice_keys add column if not exists accepted text[];        -- typed answers, e.g. {35/2, 17.5}
alter table public.choice_keys drop constraint if exists choice_keys_answer_check;
alter table public.choice_keys add constraint choice_keys_answer_check
  check (answer in ('A', 'B', 'C', 'D') or accepted is not null);
alter table public.choice_attempts drop constraint if exists choice_attempts_choice_check;
alter table public.choice_attempts add constraint choice_attempts_choice_check
  check (choice in ('A', 'B', 'C', 'D') or char_length(choice) between 1 and 12);

-- "35/2", "17.5", ".09", "-4.9" -> numeric; anything else -> null.
create or replace function public.sat_number(p text)
returns numeric language plpgsql immutable set search_path = '' as $$
declare s text := replace(replace(coalesce(p, ''), ' ', ''), '−', '-'); n numeric; d numeric;
begin
  if s ~ '^-?(\d+\.?\d*|\.\d+)$' then return s::numeric; end if;
  if s ~ '^-?\d+/\d+$' then
    n := split_part(s, '/', 1)::numeric; d := split_part(s, '/', 2)::numeric;
    if d = 0 then return null; end if;
    return n / d;
  end if;
  return null;
end $$;

-- A typed answer is right if it equals an accepted value, or rounds/truncates to one
-- when the student gave at least two decimal places and it's within one unit of their last place.
create or replace function public.sat_typed_correct(p_typed text, p_accepted text[])
returns boolean language plpgsql immutable set search_path = '' as $$
declare x numeric := public.sat_number(p_typed); v text; places int;
begin
  if x is null then return false; end if;
  places := coalesce(char_length(substring(p_typed from '\.(\d+)$')), 0);
  foreach v in array p_accepted loop
    if abs(x - public.sat_number(v)) < 1e-9 then return true; end if;
    if places >= 2 and abs(x - public.sat_number(v)) < power(10::numeric, -places) then return true; end if;
  end loop;
  return false;
end $$;

create or replace function public.submit_choice(p_question_id text, p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  k public.choice_keys;
  a public.choice_attempts;
  v_choice text := btrim(coalesce(p_choice, ''));
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into k from public.choice_keys where question_id = p_question_id;
  if not found then raise exception 'Unknown question'; end if;
  if k.accepted is null then
    if v_choice not in ('A', 'B', 'C', 'D') then raise exception 'Pick an answer first'; end if;
  else
    v_choice := replace(v_choice, ' ', '');
    if public.sat_number(v_choice) is null or char_length(v_choice) > 12 then
      raise exception 'Type a number, a decimal, or a fraction like 7/2';
    end if;
  end if;
  insert into public.choice_attempts (user_id, question_id, choice, correct)
  values (v_uid, p_question_id, v_choice,
          case when k.accepted is null then v_choice = k.answer else public.sat_typed_correct(v_choice, k.accepted) end)
  on conflict (user_id, question_id) do nothing;
  select * into a from public.choice_attempts where user_id = v_uid and question_id = p_question_id;
  return jsonb_build_object('question_id', a.question_id, 'choice', a.choice, 'correct', a.correct,
                            'answer', k.answer, 'accepted', to_jsonb(k.accepted), 'rationale', to_jsonb(k.rationale),
                            'why_right', k.why_right, 'why_wrong', k.why_wrong);
end $$;

drop function if exists public.my_choice_feedback();
create function public.my_choice_feedback()
returns table (question_id text, choice text, correct boolean, answer text, accepted text[], rationale text[], why_right text, why_wrong jsonb)
language sql stable security definer set search_path = '' as $$
  select a.question_id, a.choice, a.correct, k.answer, k.accepted, k.rationale, k.why_right, k.why_wrong
  from public.choice_attempts a join public.choice_keys k on k.question_id = a.question_id
  where a.user_id = (select auth.uid());
$$;

-- Grammar (Modifiers) --------------------------------------------------------
-- Step 1 "Is this a modifier question?", step 2 highlight the modifier (modifier questions only),
-- step 3 the multiple-choice answer (submit_choice). The first try at each step is kept.
-- Word positions count words in passage[para] after splitting on spaces, with a blank as its own word.
create table if not exists public.modifier_keys (
  question_id text primary key references public.choice_questions (id) on delete cascade,
  is_modifier boolean not null,
  para int not null,
  span_start int,
  span_end int,
  target text,            -- what the modifier describes
  note text not null      -- why it is / isn't a modifier question
);

create table if not exists public.modifier_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null references public.choice_questions (id) on delete cascade,
  said_modifier boolean not null,
  spot_correct boolean not null,
  hl_start int,
  hl_end int,
  hl_correct boolean,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index if not exists modifier_attempts_question_idx on public.modifier_attempts (question_id);

alter table public.modifier_keys enable row level security;
alter table public.modifier_attempts enable row level security;
revoke all on public.modifier_keys, public.modifier_attempts from anon, authenticated;

create or replace function public.modifier_state(p_uid uuid, p_question_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'question_id', k.question_id, 'said_modifier', a.said_modifier, 'spot_correct', a.spot_correct,
    'is_modifier', k.is_modifier, 'note', k.note, 'para', k.para,
    'hl_start', a.hl_start, 'hl_end', a.hl_end, 'hl_correct', a.hl_correct,
    -- the right span and target are revealed once the student has tried to highlight
    'span_start', case when a.hl_start is not null then k.span_start end,
    'span_end', case when a.hl_start is not null then k.span_end end,
    'target', case when a.hl_start is not null then k.target end)
  from public.modifier_keys k
  join public.modifier_attempts a on a.question_id = k.question_id and a.user_id = p_uid
  where k.question_id = p_question_id;
$$;

create or replace function public.submit_modifier_spot(p_question_id text, p_is_modifier boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); k public.modifier_keys;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if p_is_modifier is null then raise exception 'Choose Yes or No'; end if;
  select * into k from public.modifier_keys where question_id = p_question_id;
  if not found then raise exception 'Unknown question'; end if;
  insert into public.modifier_attempts (user_id, question_id, said_modifier, spot_correct)
  values (v_uid, p_question_id, p_is_modifier, p_is_modifier = k.is_modifier)
  on conflict (user_id, question_id) do nothing;
  return public.modifier_state(v_uid, p_question_id);
end $$;

create or replace function public.submit_modifier_highlight(p_question_id text, p_start int, p_end int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); k public.modifier_keys; v_ok boolean;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into k from public.modifier_keys where question_id = p_question_id;
  if not found or not k.is_modifier then raise exception 'This question has no modifier to highlight'; end if;
  if not exists (select 1 from public.modifier_attempts where user_id = v_uid and question_id = p_question_id) then
    raise exception 'Answer "Is this a modifier question?" first';
  end if;
  if p_start is null or p_end is null or p_start < 0 or p_end < p_start then raise exception 'Highlight some words first'; end if;
  -- Right: starts at the modifier's first word, stays inside it, and covers at least 3 words
  -- (or all of a shorter modifier). The core of the phrase is what matters, not every trailing word.
  v_ok := p_start = k.span_start and p_end <= k.span_end
          and p_end - p_start + 1 >= least(3, k.span_end - k.span_start + 1);
  update public.modifier_attempts set hl_start = p_start, hl_end = p_end, hl_correct = v_ok
  where user_id = v_uid and question_id = p_question_id and hl_start is null;
  return public.modifier_state(v_uid, p_question_id);
end $$;

create or replace function public.my_modifier_results()
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select public.modifier_state((select auth.uid()), a.question_id)
  from public.modifier_attempts a where a.user_id = (select auth.uid());
$$;

create or replace function public.teacher_modifier_attempts()
returns table (user_id uuid, question_id text, said_modifier boolean, spot_correct boolean, hl_correct boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_teacher() then raise exception 'Teachers only'; end if;
  return query select a.user_id, a.question_id, a.said_modifier, a.spot_correct, a.hl_correct, a.created_at
               from public.modifier_attempts a;
end $$;

create or replace function public.teacher_modifier_keys()
returns table (question_id text, is_modifier boolean, para int, span_start int, span_end int, target text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_teacher() then raise exception 'Teachers only'; end if;
  return query select k.question_id, k.is_modifier, k.para, k.span_start, k.span_end, k.target from public.modifier_keys k;
end $$;

-- teacher keys now include the figure and typed answers
drop function if exists public.teacher_choice_keys();
create function public.teacher_choice_keys()
returns table (question_id text, set_id text, q_position int, difficulty text, passage text[], stem text, choices jsonb, answer text, figure text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_teacher() then raise exception 'Teachers only'; end if;
  return query
    select q.id, q.set_id, q.position, q.difficulty, q.passage, q.stem, q.choices, k.answer, q.figure
    from public.choice_questions q join public.choice_keys k on k.question_id = q.id
    order by q.set_id, q.position;
end $$;

revoke execute on function public.sat_number(text), public.sat_typed_correct(text, text[]),
  public.modifier_state(uuid, text) from public, anon, authenticated;
revoke execute on function public.submit_choice(text, text), public.my_choice_feedback(),
  public.submit_modifier_spot(text, boolean), public.submit_modifier_highlight(text, int, int),
  public.my_modifier_results(), public.teacher_modifier_attempts(), public.teacher_modifier_keys(),
  public.teacher_choice_keys() from public, anon;
grant execute on function public.submit_choice(text, text), public.my_choice_feedback(),
  public.submit_modifier_spot(text, boolean), public.submit_modifier_highlight(text, int, int),
  public.my_modifier_results(), public.teacher_modifier_attempts(), public.teacher_modifier_keys(),
  public.teacher_choice_keys() to authenticated;
