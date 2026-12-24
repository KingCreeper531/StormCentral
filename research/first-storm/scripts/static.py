"""Height, land and land cover on the grid, from one HRRR file."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, fetch
o = fetch.hrrr('20230715', True)
np.savez_compressed(os.environ.get('FS_RAW', 'raw') + '/static.npz', **{k: v for k, v in o.items() if k[3:] in ('HGT_surface', 'LAND_surface', 'VGTYP_surface')})
