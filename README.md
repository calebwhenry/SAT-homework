# Subject & Verb Practice

SAT homework site for finding the simple subject and simple predicate. Students sign in, answer 55 sentences one at a time by clicking words, and get instant feedback with an explanation. The teacher dashboard shows each student's scores, the most-missed questions, and the decoys students fall for.

- `index.html` is the student page.
- `teacher.html` is the teacher dashboard.
- `supabase/` holds the database schema and the question bank.

## How it works

- Static files hosted on GitHub Pages, with no build step.
- Supabase handles accounts and stores answers.
- The answer key lives only in the database. Students never download it. Each submission is graded by the `submit_answer` database function, which returns the correct answer and explanation.
- A student's first submission for each question is final, so the dashboard reflects first attempts.

## One-time setup

1. **Turn off email confirmation.** Supabase's built-in email service only sends to members of your Supabase team, so students would never receive confirmation emails. In the Supabase dashboard, go to Authentication > Sign In / Providers > Email and turn off **Confirm email**.
2. **Publish on GitHub Pages.** In the repo, go to Settings > Pages, set Source to "Deploy from a branch," and choose `main` / root. The site will be at `https://<username>.github.io/SAT-homework/`.
3. **Make yourself the teacher.** Open `teacher.html` on the live site and create an account. Then, in Supabase's SQL editor, run this with your email:

   ```sql
   insert into public.teachers (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

4. Send students the main site link. They choose "Create account" the first time.

## Weekly homework

Practice sets are grouped into weekly sections ("Homework 1", "Homework 2", ...) by the `homework` column in `practice_sets`. The newest homework shows first and is marked "This week." To start a new week, add sets with the next homework number.

Set types:

- `subject_verb`: click the simple subject, then the verb (`supabase/questions.py`).
- `multiple_choice`: Educator Question Bank style A-D questions (`supabase/sets/extract_qbank.py`, `load_sql.py`).
- `trim_subject_verb`: Subject & Verb (Level 2). Students must cross out everything set off by commas, dashes, or parentheses (`extra_idx`); crossing out other extra words (`optional_idx`) is allowed but not required. Then they find the subject and verb (`supabase/sets/cross_out.py`).
- Main Idea (Homework 2) is a `multiple_choice` set loaded with `supabase/sets/load_main_idea.py` from a College Board question-bank PDF via `extract_qbank.py`. Its JSON, explanations and SQL stay out of the repo because they contain the answers.

## Design

The sign-in, home and finished screens sit on a looping dusk video (MotionSites media shelf), with `assets/dusk-poster.jpg` as the still shown while it loads and under Reduce Motion. The practice screens leave the video out so reading stays calm. Chrome follows Apple's Liquid Glass language: glass toolbars and control dock over solid content cards (`css/tokens.css`, `js/refraction.js`, MIT-licensed from the apple-liquid-glass skill). The accent color is the purple from the logo. Run `./bump-version.sh` before committing so browsers load the new files right away.

## Common tasks

- **Student forgot their password:** in Supabase, go to Authentication > Users, find them, and use "Send password recovery" (requires custom SMTP) or delete the user so they can sign up again. Deleting a user also deletes their answers.
- **Let a student redo a question:** delete their row from the `attempts` table.
- **Change or add questions:** edit `supabase/questions.py`, run `python3 questions.py` to check every answer word is found, then load the generated `seed.sql` in the SQL editor.

### Homework 3

- **Math** (`kind = math`): 30 questions typed in as LaTeX (`supabase/sets/math_bank.py`, gitignored) and drawn with KaTeX. Graphs are cropped from the PDF into `assets/math/` (the minus signs on the axis labels were redrawn because they don't survive rendering). Questions with no choices take a typed answer; `submit_choice` accepts any equivalent value from `choice_keys.accepted` (`35/2` = `17.5`, `.09` = `0.09`, and a rounded decimal with at least two places).
- **Grammar (Modifiers)** (`kind = modifier`): opens with a lesson (`#lesson` in `index.html`). Each question has three steps: "Is this a modifier question?" (`submit_modifier_spot`, graded right away), highlight the modifier in the passage (`submit_modifier_highlight`; right if it starts at the modifier's first word, stays inside it, and covers at least 3 words), then the answer (`submit_choice`). The choices are visible but locked until the first steps are done. Keys live in `modifier_keys` (`supabase/sets/modifier_bank.py`, gitignored).
- **Reading 1 / Reading 2**: extracted with `extract_qbank.py`, which now also keeps underlined text (`<u>`).
- `supabase/sets/build_hw3.py` builds the whole week into one JSON bundle. Schema: `supabase/schema_hw3.sql`.

### Homework 4

- **Inferences** (`kind = multiple_choice`, set id `inferences`): 25 hard Inferences questions from the College Board question bank, with active practice-test questions excluded and none repeated from earlier homework. They were read from the question bank's previews into `supabase/sets/inferences.json` (gitignored) and built with `supabase/sets/build_hw4.py`. No schema changes. `qbank_util.py` holds the explanation splitter shared with `build_hw3.py`.

### Homework 5

- **Math 1 (Algebra)** and **Math 2 (Geometry & Trig)** (`kind = math`): 15 hard questions each, taken from the question bank's previews. Their MathJax equations are turned into KaTeX LaTeX (MathML → `mathml-to-latex`, every formula checked with KaTeX). From all the hard, non-practice-test questions, the ones picked lean toward typed answers and long, multi-step solutions, spread across skills.
- **Reading (Command of Evidence)** and **Writing (Boundaries)** (`kind = multiple_choice`): 20 hard questions each. Command of Evidence includes 5 data-table questions; each table is drawn as an image in `assets/rw/` and appears above the passage (tap to open full size).
- None repeat earlier homework (checked against the full list of assigned IDs). Built with `supabase/sets/build_hw5.py`; `qbank_util.py` now also holds `join_verse`.
