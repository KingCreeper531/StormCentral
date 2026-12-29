# What is in the server's archive, and where it is public

The archive (`pack.py`, 44.8 MB) doesn't go into the repository. Anybody can build it: `setup_from_public.py` takes the models from a fixed commit of `tornado-tables` (ad2ceb6f3) and the storm lists from Iowa State, checks 39 files against `SETUP-SHA256`, and `pack.py` then gives the same archive, byte for byte. Tried on 2026-12-29 from a fresh clone: the same SHA-256 as from the folder it was first built from.

**Code:** every file under `tools/` is on this branch in exactly this form. The archive's own SHA-256 belongs to one commit, because the code is in it.

## In `open-days/` since 2026-12-29
| File in `setup/` | Bytes | SHA-256 | What it is |
|---|---|---|---|
| `frozen-rows-1.csv` | 1,285,573 | `4b1cb2df508d68c3b6a1bf1f8fc4a065a862babbe6e7c0ccfc2d37a463b399bc` | version 1's rows of the three open days 2023-03-31, 2024-05-26, 2025-04-17: moment, place, motion, chance, number. No tornado |
| `frozen-rows-2.csv` | 1,855,613 | `9d60c3fe64af564386b9cfe43294cf31cea86ba388908f78adb421b79bbaad46` | the same of version 2 |
| `late.csv` | 28,186 | `ce6d19e89c9a359a419344114cda85ffd7c82d1311fe848db5ec9af9c7d5f8bd` | for each step of the three days whether a radar grid came after the frozen program's step (`late_grids.py`, from public upload times) |

They are only for judging the replays; the live program doesn't read them. The keeper said yes to them on two conditions, checked by a program before they were pushed: no other day (12 to 12 UTC), and only these columns. A few rows that belong to a day but lie outside its 24 hours were left out; the judge takes none of them, and `passes.py` says the same as before to the last digit.

`more.onnx.LICENSE` (`TORNET-LICENSE`) is the text of TorNet's MIT license, from github.com/mit-ll/tornet: the network in `more.onnx` is MIT Lincoln Laboratory's.

## Public in this form or packed
| File in `setup/` | Bytes | SHA-256 | Where |
|---|---|---|---|
| `config.json` | 575 | `bb9722df03902994edf6227ee7f2532e21459f4f1df66c6d4b6eb5c95e5fcb90` | this branch, `tools/tornado-live/both-places.json` |
| `decode.cjs` | 222,282 | `3a1cf6d0cb752ce560a354fccca5c71cb11f41480f6c834ff3b940c61326be85` | ad2ceb6f3, `storms/models/decode.cjs` |
| `early/curves.json` | 642 | `fe4ac2a758207e07d394c09e7bf1a71047efdaaba0b429ae7a626e77b9926583` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-0-0.pt` | 201,173 | `0ca7c39723f0094ad6501b34893530c2193e9e1145a768c2ae1dce0cca6a714b` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-0-1.pt` | 201,173 | `0ceaa6aacad45966df785c940911d6fb999d4e693c142413b6f4247659a35db7` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-0-2.pt` | 201,173 | `0b05d8d2b6d53c06053c3da7f8db92820c8883ae53d81f2c266d452514912219` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-0-3.pt` | 201,173 | `d91fa84711ae7f6e964a2219f480c75ed38ac474260fa526f22301f8ecaad612` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-0-4.pt` | 201,173 | `27f6377b729f2144ad2de1426700b7ce5ef8aa0fa537fbca75266d22eea9bd40` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-1-0.pt` | 201,173 | `aaff3356666555e7ff2e36b16ec86bdeba14c47234d957ebf3671a0b6d13d22e` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-1-1.pt` | 201,173 | `368818c42cf992dab6fad216750d476e668c380b24b5a8091d699a5017150551` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-1-2.pt` | 201,173 | `b7c6c86bc1ba691962c871a4dbe00dce61ba3da8506d6714088a7d0523fe002b` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-1-3.pt` | 201,173 | `1c587a20ca784baebc2954676f33bd7914adc18edbb87fc177c821013a3480a6` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/net-1-4.pt` | 201,173 | `d166ddf38877f610ad0d48e7d771b39b6f8881b3d2241e0b3344bee901e5b9a9` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-0-0.txt` | 1,430,170 | `7d95806d03bd884e3f742ca152e66a1e8c7daa7ac3501d3d6d60f96b1722cf7a` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-0-1.txt` | 1,430,607 | `5568ca00e3536162ec5542cb01d76f787ddff6988ddce1f89b27c416ba7c1327` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-0-2.txt` | 1,429,961 | `ff98f11f2eaabfac55ba0f7b44de14228e40606a8445da883e93a29dfa3c4995` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-0-3.txt` | 1,427,286 | `c58c94a3c3682b1a0c7d09d3562f4bd6637ea2f5c6aadd4d739fd1b18d26eb6b` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-0-4.txt` | 1,427,810 | `8c7265f86aebfeffa88f41e0e609f20a7c61db0d96dcf2c4f6436fdc3d9ebe12` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-1-0.txt` | 1,429,649 | `3e5691507574710bedb2c97724d6a9b296640e3aa49a528d7ef90c2888041890` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-1-1.txt` | 1,428,560 | `7eb64c66df47d84e92452c9ff5f4c03a4825dde1d30816c007d23d9b814cdc33` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-1-2.txt` | 1,430,027 | `56dc9821ebceac3946627687afb66261f4a5daa1cb7264a36513c16b71f38141` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-1-3.txt` | 1,427,605 | `271714f06689716946068b3e19464373512e364b155c2f194ee1286c2b09eec4` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-1-4.txt` | 1,429,134 | `3aacf855534781f1a3003bfe5e4f8d2f4829ef7b50578c8210f5109bad3f916c` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-2-0.txt` | 1,430,146 | `a995556a0af487904280e80d68280f8c7c1839823e652f9d5cfcac847c82dca2` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-2-1.txt` | 1,430,735 | `dafd6287292b22920cd15b80cf48b03269ef2eb3b5512746699d55bae9be7c30` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-2-2.txt` | 1,428,486 | `8201e0c4cc269e2509b1bbb408a48ccdb744806baca197e4565d7ebaad2ef52b` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-2-3.txt` | 1,427,987 | `1ee09e68e009d437ab632fd1a2f917e184fe08179f1beb923f0d08a911a05e9a` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-2-4.txt` | 1,428,004 | `d6c997118a138a967dd231b871215dc36d3b4c4bb5358949940a8c6778c1de8e` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-3-0.txt` | 1,430,077 | `35400b43b4c95e20b6f98d13f628ff339972bd6be21f6a09fd942cda538a36bc` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-3-1.txt` | 1,430,963 | `77a9a1ba8a66fa030157c576930ac0f85e5bdeb2f786e80910f9f87baa0b33fd` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-3-2.txt` | 1,428,275 | `76f14489c5034a016df4129721d5ecfb4f9561eb5e3267c7b45dc2f18205b29a` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-3-3.txt` | 1,427,928 | `4e6a8a18fc91968f5dcd4a52c8aeed597437b883cbcf9047d9959bd8a4a5cb1c` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `early/trees-3-4.txt` | 1,429,136 | `75da9db3dce9e174830897c230b3700a76e4c0c54bffbefa0c91858e6e3cb104` | ad2ceb6f3, in `version-2-models/models-4.tar.xz` |
| `first-final.txt` | 554,013 | `7286996306575daa1583dfbce741c68ce1e2b465cdb1a4a4c87132ff34885576` | this branch, `tools/tornado-ai/both-places/first-final.txt` |
| `lists/2023-03-31.parquet` | 4,013,617 | `4ec2c9dc9d9939af532c63e37050db8af314d777d25ba0f46bb08a15e7bd6a9e` | Iowa State's public archive, by `lists.py` |
| `lists/2024-05-26.parquet` | 4,524,016 | `caa32bd35c9cd4ea0b294055d0156b744cb3280a13fea368272c57991f6b5115` | Iowa State's public archive, by `lists.py` |
| `lists/2025-04-17.parquet` | 1,340,633 | `984e7bbaf45a13020190948785a9a03318a8d163986785c31dec3c08e5d0d42a` | Iowa State's public archive, by `lists.py` |
| `more.onnx` | 18,665,100 | `d490da7bfae7239ad6c617df22a7bd3e5484870532ca03bf55f665a5a1b8011f` | ad2ceb6f3, `storms/models/more.onnx.gz`, unpacked |
| `second-final.txt` | 235,490 | `340d173f6cd99aea970f85a202b989eefee5bf4344b0fe292eef31c5be167070` | this branch, `tools/tornado-ai/both-places/second-final.txt` |
