"""Download the last complete months of train records (all stations are covered from 2025-12 on)."""
import datetime, sys
from huggingface_hub import HfApi, hf_hub_download
REPO, OUT = 'piebro/deutsche-bahn-data', sys.argv[1]
this_month = datetime.date.today().strftime('%Y-%m')
names = sorted(f for f in HfApi().list_repo_files(REPO, repo_type='dataset') if f.startswith('monthly_processed_data/data-'))
names = [n for n in names if '2025-12' <= n[-15:-8] < this_month][-13:]
for n in names:
    print(n, flush=True)
    hf_hub_download(REPO, n, repo_type='dataset', local_dir=OUT)
