"""The days of the test (TEST.md)."""
from datetime import date, timedelta

def every(first, last, step):
    a, b = date.fromisoformat(first), date.fromisoformat(last)
    return [(a + timedelta(i)).strftime("%Y%m%d") for i in range(0, (b - a).days + 1, step)]

TRAIN = every("2021-01-03", "2024-12-10", 6)
CHOOSE = every("2025-01-08", "2025-12-24", 14)
PROVE = every("2026-01-09", "2026-12-15", 10)
SETS = {"train": TRAIN, "choose": CHOOSE, "prove": PROVE}
MINUTES = (0, 10, 14, 20, 30, 40, 50)  # 14 is both "16 minutes before" and "44 minutes after" half past
