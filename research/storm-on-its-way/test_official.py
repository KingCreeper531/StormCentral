import pandas as pd
from official import out


def e(p, s, a, b):
    return dict(phenomena=p, significance=s, issue=a, expire=b)


T = pd.Timestamp("2021-02-15T06:00")
END = T + pd.Timedelta(minutes=40)


def test_in_force():
    assert out([e("WS", "W", "2021-02-14T00:00:00Z", "2021-02-16T00:00:00Z")], T, END) == (True, True)
    assert out([e("WS", "A", "2021-02-14T00:00:00Z", "2021-02-16T00:00:00Z")], T, END) == (False, False)
    assert out([e("WW", "Y", "2021-02-15T06:30:00Z", "2021-02-16T00:00:00Z")], T, END) == (False, True)


def test_over_or_never_begun():
    assert out([e("BZ", "W", "2021-02-14T00:00:00Z", "2021-02-15T05:59:00Z")], T, END) == (False, False)
    assert out([e("BZ", "W", "2021-02-15T06:20:00Z", "2021-02-15T06:10:00Z")], T, END) == (False, False)
    assert out([], T, END) == (False, False)
