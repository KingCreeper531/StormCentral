cd "$(dirname "$0")"; ../venv/bin/python env.py $(../venv/bin/python -c "
import json;print(' '.join(c['hour'][:13].replace('-','').replace('T','') for c in json.load(open('../data/cases.json')) if c['kind']=='hail'))")
