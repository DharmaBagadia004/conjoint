"""Prepare or execute the approved 10 sets x 5 personas x 2 models x 3 repeats."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import random
import sqlite3
import sys
import time
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dotenv import load_dotenv
load_dotenv(ROOT / '.env')
from app import create_app
from app.extensions import db
from app.llm import call_choice, select_model
from app.models import ConjointSurvey, ConjointPersona, ConjointRespondent, ConjointChoice
from app.routes import _generate_task_options


def now():
    return datetime.now(timezone.utc).isoformat()


def save(path, data):
    temporary = path.with_suffix('.tmp')
    payload = json.dumps(data, indent=2)
    # Editors, file indexers and antivirus can briefly deny replacement on Windows.
    # Keep the old checkpoint intact; never truncate it to bypass a sharing lock.
    for attempt in range(40):
        try:
            temporary.write_text(payload, encoding='utf-8')
            temporary.replace(path)
            return
        except PermissionError:
            if attempt == 39:
                raise
            if attempt == 0:
                print('Checkpoint file temporarily locked; retrying save (no new API call).', flush=True)
            time.sleep(0.5)


def prepare(folder):
    folder.mkdir(parents=True, exist_ok=False)
    survey = db.session.get(ConjointSurvey, 7)
    assert survey and 'pizza' in survey.title.lower()
    personas = ConjointPersona.query.filter_by(survey_id=7).order_by(ConjointPersona.id).all()
    assert len(personas) == 5
    models = [select_model(name) for name in ['openai:gpt-6-luna', 'ollama:qwen3:8b']]
    seed = 20261202
    random.seed(seed)
    sets, seen = [], set()
    while len(sets) < 10:
        tasks = [_generate_task_options(survey, survey.attributes) for _ in range(8)]
        digest = hashlib.sha256(json.dumps(tasks, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        if digest not in seen:
            seen.add(digest)
            sets.append({'id': len(sets)+1, 'question_set_id': digest, 'tasks': tasks})
    jobs = [{'set': s['id'], 'persona': p.id, 'model': m['id'], 'repeat': repeat,
             'choices': [], 'status': 'pending', 'run_id': None}
            for s in sets for p in personas for m in models for repeat in range(1, 4)]
    random.Random(seed).shuffle(jobs)
    for i, job in enumerate(jobs, 1):
        job['job'] = i
    assert len(jobs) == 300
    source = ROOT / 'app' / 'llm.py'
    (folder / 'llm_snapshot.py').write_bytes(source.read_bytes())
    with sqlite3.connect(db.engine.url.database) as src, sqlite3.connect(folder / 'database-before.db') as dest:
        src.backup(dest)
    plan = {'created_at': now(), 'status': 'prepared', 'seed': seed, 'survey_id': 7,
            'survey_title': survey.title, 'sets': sets, 'jobs': jobs,
            'personas': [{'id': p.id, 'name': p.name, 'attributes': p.attributes} for p in personas],
            'llm_sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
            'settings': {'ollama_reasoning_effort': os.getenv('OLLAMA_REASONING_EFFORT', ''),
                         'ollama_timeout_seconds': os.getenv('OLLAMA_TIMEOUT_SECONDS', '120'),
                         'gpt_reasoning_effort': 'none', 'sampling': 'provider defaults'}}
    save(folder / 'experiment.json', plan)
    print('Prepared 300 runs / 2400 questions:', folder, flush=True)


def execute(folder):
    import msvcrt
    lock = (folder / 'worker.lock').open('a+b')
    lock.seek(0)
    if not lock.read(1):
        lock.write(b'0'); lock.flush()
    lock.seek(0)
    msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
    path = folder / 'experiment.json'
    plan = json.loads(path.read_text(encoding='utf-8'))
    assert hashlib.sha256((ROOT / 'app' / 'llm.py').read_bytes()).hexdigest() == plan['llm_sha256'], 'LLM code changed since preparation'
    assert os.getenv('OLLAMA_REASONING_EFFORT', '') == plan['settings']['ollama_reasoning_effort']
    models = {name: select_model(name) for name in {j['model'] for j in plan['jobs']}}
    people = {p['id']: SimpleNamespace(name=p['name'], attributes=p['attributes']) for p in plan['personas']}
    survey = SimpleNamespace(title=plan['survey_title'])
    plan['status'] = 'running'
    plan['pid'] = os.getpid()
    save(path, plan)
    try:
        for job in plan['jobs']:
            if job['status'] == 'completed':
                continue
            if (folder / 'STOP').exists():
                plan['status'] = 'stopped'; save(path, plan); return
            tasks = plan['sets'][job['set']-1]['tasks']
            if job['run_id']:
                existing = db.session.get(ConjointRespondent, job['run_id'])
                if existing:
                    assert existing.persona_id == job['persona'] and len(existing.choices) == 8
                    assert [(c.option_a, c.option_b, c.chosen_option) for c in sorted(existing.choices, key=lambda c:c.task_number)] == [(a,b,v) for (a,b),v in zip(tasks,job['choices'])]
                    job['status'] = 'completed'; save(path, plan); continue
            job['status'] = 'running'
            print(f"Job {job['job']}/300: persona {job['persona']} / {job['model']} / set {job['set']} / repeat {job['repeat']}", flush=True)
            for i in range(len(job['choices']), len(tasks)):
                if (folder / 'STOP').exists():
                    plan['status'] = 'stopped'; save(path, plan); return
                plan['in_flight'] = {'job': job['job'], 'task': i+1, 'started_at': now()}
                save(path, plan)
                a, b = tasks[i]
                choice = call_choice(survey, people[job['persona']], i+1, a, b, models[job['model']])
                job['choices'].append(choice)
                plan['in_flight'] = None
                save(path, plan)
                print(f"  task {i+1}/8 saved", flush=True)
            model = models[job['model']]
            run = ConjointRespondent(survey_id=7, source='llm', persona_id=job['persona'], llm_provider=model['provider'], llm_model=model['model'])
            db.session.add(run); db.session.flush()
            for number, ((a,b), choice) in enumerate(zip(tasks, job['choices']), 1):
                db.session.add(ConjointChoice(respondent_id=run.id, task_number=number, option_a=a, option_b=b, chosen_option=choice))
            job['run_id'] = run.id; job['status'] = 'committing'
            save(path, plan)
            db.session.commit()
            job['status'] = 'completed'; job['completed_at'] = now()
            save(path, plan)
            print(f"Completed run #{run.id}", flush=True)
        plan['status'] = 'completed'; plan['completed_at'] = now(); save(path, plan)
    except Exception as exc:
        db.session.rollback()
        plan['status'] = 'failed'; plan['error'] = str(exc)
        print('STOPPED:', str(exc), flush=True)
        try:
            save(path, plan)
        except OSError as checkpoint_error:
            print('Could not update checkpoint status:', str(checkpoint_error), flush=True)
        raise
    finally:
        lock.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['prepare', 'run'])
    parser.add_argument('folder', type=Path)
    args = parser.parse_args()
    with create_app().app_context():
        (prepare if args.action == 'prepare' else execute)(args.folder.resolve())
