// ../../wt/pressed/src/lib/place-search/format.ts
var KIND = { place: 0, part: 1, county: 2, state: 3, country: 4, airport: 5, water: 6, landmark: 7 };
var WORD = {
  /** Its name. */
  name: 0,
  /** Another name ("NYC", "Nueva York"). */
  other: 1,
  /** All of a landmark's name but the words that say what it is ("Grand Canyon" of the National Park, "Heathrow"). */
  core: 3,
  /** The end of its name ("Tahoe" of "Lake Tahoe"). */
  end: 2
};
var CELLS = 180 * 360;
var cellOf = (lat, lon) => Math.min(179, Math.max(0, Math.floor(lat + 90))) * 360 + Math.min(359, Math.max(0, Math.floor(lon + 180)));
var SIZES = { u8: 1, u16: 2, u32: 4 };
var others = () => new Promise((go) => setImmediate(go));
var NAMES_APART = 32;
var WORDS_APART = 64;
var WordReader = class {
  constructor(share, rest, tails, starts, shared) {
    this.share = share;
    this.rest = rest;
    this.tails = tails;
    this.starts = starts;
    this.shared = shared;
  }
  share;
  rest;
  tails;
  starts;
  shared;
  word = new Uint8Array(512);
  length = 0;
  i = -1;
  from = 0;
  open(i) {
    const block = Math.floor(i / WORDS_APART);
    this.i = block * WORDS_APART - 1;
    this.from = this.starts[block];
    const at = block * SHARED;
    for (let k = 0; k < SHARED; k++) this.word[k] = this.shared[at + k];
    while (this.i < i) this.next();
  }
  next() {
    const i = ++this.i;
    const { word, tails } = this;
    const share = this.share[i];
    const rest = this.rest[i];
    let from = this.from;
    const end = share + rest;
    for (let k = share; k < end; k++) word[k] = tails[from++];
    this.from = from;
    this.length = end;
  }
  /** Passes over the words that share `letters` or more with the one before, and gives the number of the next, for next() to read. */
  skip(letters, end) {
    const { share, rest } = this;
    let { i, from } = this;
    for (i++; i < end && share[i] >= letters; i++) from += rest[i];
    this.from = from;
    this.i = i - 1;
    return i;
  }
  /** The last word that is first of its 64 and for which `before` holds, or 0: from there on it is looked for one by one. */
  near(before) {
    let lo = 0;
    let hi = this.starts.length;
    while (hi - lo > 1) {
      const mid = lo + hi >> 1;
      this.open(mid * WORDS_APART);
      if (before()) lo = mid;
      else hi = mid;
    }
    return lo * WORDS_APART;
  }
};
var SHARED = 96;
function sums(lengths, count) {
  const out = new Uint32Array(count + 1);
  for (let i = 0; i < count; i++) out[i + 1] = out[i] + lengths(i);
  return out;
}
async function readList(file) {
  const end = 4 + new DataView(file.buffer, file.byteOffset, 4).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(file.subarray(4, end)));
  const at = /* @__PURE__ */ new Map();
  let from = end;
  for (const { name, type, length } of head.columns) {
    at.set(name, { from, type, length });
    from += length * SIZES[type];
  }
  if (from !== file.length) throw new Error("The list of places is cut short");
  const bytes = (name) => file.subarray(at.get(name).from, at.get(name).from + at.get(name).length);
  const numbers = (name) => {
    const { from: a, length: n, type } = at.get(name);
    const [b, c, d] = [a + n, a + 2 * n, a + 3 * n];
    return type === "u16" ? (i) => file[a + i] | file[b + i] << 8 : (i) => (file[a + i] | file[b + i] << 8 | file[c + i] << 16 | file[d + i] << 24) >>> 0;
  };
  const names = bytes("names");
  const nameLen = bytes("nameLen");
  const nameStart = new Uint32Array(Math.ceil(nameLen.length / NAMES_APART));
  for (let i = 0, sum = 0; i < nameLen.length; i++) {
    if (i % NAMES_APART === 0) nameStart[i / NAMES_APART] = sum;
    sum += nameLen[i];
  }
  await others();
  const wordShare = bytes("wordShare");
  const wordRest = bytes("wordRest");
  const tails = bytes("text");
  const words = wordShare.length;
  const starts = new Uint32Array(Math.ceil(words / WORDS_APART));
  const shared = new Uint8Array(starts.length * SHARED);
  const word = new Uint8Array(512);
  for (let i = 0, sum = 0; i < words; i++) {
    if (i % 2e5 === 0) await others();
    const share = wordShare[i];
    if (i % WORDS_APART === 0) {
      if (share > SHARED) throw new Error("A word shares too much with the one before");
      starts[i / WORDS_APART] = sum;
      shared.set(word.subarray(0, share), i / WORDS_APART * SHARED);
    }
    for (let k = 0; k < wordRest[i]; k++) word[share + k] = tails[sum + k];
    sum += wordRest[i];
  }
  const step = numbers("zipStep");
  const zip = new Uint32Array(at.get("zipStep").length);
  for (let i = 0, z = 0; i < zip.length; i++) zip[i] = z += step(i);
  const text = new TextDecoder();
  return {
    head,
    count: at.get("weight").length,
    cells: sums(numbers("cellCount"), at.get("cellCount").length),
    lat: numbers("lat"),
    lon: numbers("lon"),
    weight: bytes("weight"),
    kind: bytes("kind"),
    region: numbers("region"),
    county: numbers("county"),
    name: (i) => {
      const block = Math.floor(i / NAMES_APART);
      let start = nameStart[block];
      for (let k = block * NAMES_APART; k < i; k++) start += nameLen[k];
      return text.decode(names.subarray(start, start + nameLen[i]));
    },
    words,
    reader: () => new WordReader(wordShare, wordRest, tails, starts, shared),
    wordShare,
    wordPlace: numbers("wordPlace"),
    wordHow: bytes("wordHow"),
    zip,
    zipCell: numbers("zipCell"),
    zipLat: numbers("zipLat"),
    zipLon: numbers("zipLon"),
    zipRegion: numbers("zipRegion"),
    zipName: numbers("zipName")
  };
}

// ../../wt/pressed/src/lib/place-search/flights.ts
var LINES = `
ABE 40.652 -75.440 840
ABI 32.411 -99.682 0
ABQ 35.039 -106.608 4710
ABR 45.447 -98.422 0
ABY 31.536 -84.194 0
ACK 41.253 -70.061 270
ACT 31.612 -97.230 0
ACV 40.978 -124.108 0
ACY 39.458 -74.577 830
ADQ PADQ 57.750 -152.494 0
AEX 31.328 -92.548 0
AGS 33.370 -81.964 530
AIA 42.053 -102.804 0
AKN PAKN 58.676 -156.649 0
ALB 42.749 -73.802 2630
ALO 42.558 -92.401 0
ALS 37.435 -105.868 0
ALW 46.093 -118.284 0
AMA 35.219 -101.706 720
ANC PANC 61.174 -149.998 5270
AOO 40.296 -78.320 0
APF 26.152 -81.776 0
APN 45.078 -83.560 0
ART 43.992 -76.019 0
ASE 39.222 -106.868 600
ATL 33.637 -84.428 93700
ATW 44.258 -88.519 830
ATY 44.914 -97.155 0
AUS 30.195 -97.670 21090
AVL 35.436 -82.542 1840
AVP 41.338 -75.723 380
AZO 42.234 -85.551 0
BBG 36.532 -93.201 0
BDL 41.939 -72.684 5780
BED 42.470 -71.289 0
BET PABE 60.779 -161.837 270
BFD 41.803 -78.640 0
BFF 41.874 -103.596 0
BFL 35.434 -119.058 280
BFM 30.627 -88.068 0
BGM 42.208 -75.980 0
BGR 44.807 -68.828 670
BHM 33.564 -86.752 2690
BIH 37.373 -118.364 0
BIL 45.808 -108.544 780
BIS 46.773 -100.746 480
BJC 39.909 -105.117 0
BJI 47.511 -94.935 0
BKW 37.787 -81.124 0
BLI 48.793 -122.538 650
BLV 38.545 -89.835 320
BMI 40.477 -88.916 340
BNA 36.124 -86.678 21650
BOI 43.564 -116.223 4500
BOS 42.363 -71.006 36110
BPT 29.951 -94.021 0
BQK 31.259 -81.466 0
BQN TJBQ 18.495 -67.129 0
BRD 46.404 -94.134 0
BRO 25.906 -97.426 0
BRW PABR 71.285 -156.769 0
BTM 45.955 -112.497 0
BTR 30.533 -91.151 650
BTV 44.472 -73.153 1220
BUF 42.940 -78.731 3980
BUR 34.201 -118.359 5900
BWI 39.176 -76.669 27000
BZN 45.777 -111.150 2260
CAE 33.939 -81.120 1060
CAK 40.915 -81.444 530
CDB PACD 55.206 -162.726 0
CDC 37.701 -113.099 0
CDV PACV 60.492 -145.478 0
CGI 37.225 -89.571 0
CHA 35.035 -85.204 860
CHO 38.140 -78.452 520
CHS 32.899 -80.041 5320
CID 41.885 -91.711 1220
CIU 46.251 -84.472 0
CKB 39.298 -80.228 0
CLE 41.409 -81.855 8690
CLL 30.588 -96.363 0
CLT 35.213 -80.951 47760
CMH 39.997 -82.892 7450
CMI 40.039 -88.277 0
CMX 47.168 -88.489 0
CNM 32.337 -104.263 0
CNY 38.758 -109.753 0
COD 44.520 -109.024 0
COS 38.806 -104.701 2130
COU 38.818 -92.218 0
CPR 42.906 -106.464 0
CRP 27.772 -97.502 630
CRQ 33.128 -117.280 0
CRW 38.376 -81.593 320
CSG 32.516 -84.939 0
CVG 39.049 -84.668 7570
CVN 34.427 -103.078 0
CWA 44.778 -89.666 0
CYS 41.156 -104.810 0
DAB 29.180 -81.058 550
DAL 32.846 -96.851 15970
DAY 39.902 -84.219 1120
DBQ 42.402 -90.709 0
DCA 38.851 -77.038 23940
DDC 37.763 -99.965 0
DEC 39.835 -88.866 0
DEN 39.862 -104.673 69280
DFW 32.897 -97.038 73360
DHN 31.321 -85.449 0
DIK 46.800 -102.804 0
DJT 26.683 -80.096 6630
DLG PADL 59.045 -158.506 0
DLH 46.842 -92.193 0
DRO 37.152 -107.754 360
DRT 29.374 -100.927 0
DSM 41.534 -93.663 2810
DTW 42.212 -83.353 28160
DUJ 41.178 -78.899 0
DUT PADU 53.899 -166.545 0
DVL 48.117 -98.910 0
EAR 40.727 -99.007 0
EAT 47.399 -120.207 0
EAU 44.866 -91.484 0
ECP 30.358 -85.796 1520
EGE 39.643 -106.916 430
EKO 40.825 -115.791 0
ELM 42.160 -76.892 0
ELP 31.807 -106.376 3670
ENA PAEN 60.573 -151.245 0
ERI 42.083 -80.174 0
ESC 45.723 -87.094 0
EUG 44.125 -123.212 1570
EVV 38.041 -87.528 300
EWN 35.073 -77.043 0
EWR 40.692 -74.169 43580
EYW 24.556 -81.760 1380
FAI PAFA 64.815 -147.857 1000
FAQ NSFQ -14.216 -169.424 0
FAR 46.921 -96.816 910
FAT 36.777 -119.719 2180
FAY 34.991 -78.880 330
FKL 41.377 -79.861 0
FLG 35.140 -111.669 0
FLL 26.072 -80.150 31680
FLO 34.185 -79.724 0
FMN 36.741 -108.230 0
FNL 40.452 -105.011 0
FNT 42.965 -83.745 600
FOD 42.551 -94.192 0
FPR 27.497 -80.373 0
FSD 43.582 -96.742 1210
FSM 35.337 -94.366 0
FWA 40.978 -85.195 730
GCC 44.349 -105.539 0
GCK 37.928 -100.724 0
GCN 35.952 -112.147 0
GEG 47.619 -117.535 3920
GFK 47.948 -97.176 0
GGG 32.384 -94.712 0
GJT 39.121 -108.525 440
GLH 33.485 -90.984 0
GNV 29.690 -82.272 520
GPI 48.310 -114.256 840
GPT 30.407 -89.070 480
GRB 44.485 -88.130 590
GRI 40.968 -98.310 0
GRK 31.067 -97.829 0
GRO PGRO 14.174 145.241 0
GRR 42.881 -85.523 3470
GSN PGSN 15.120 145.730 0
GSO 36.101 -79.941 1560
GSP 34.896 -82.219 2120
GST PAGS 58.425 -135.707 0
GTF 47.482 -111.370 280
GTR 33.448 -88.591 0
GUC 38.534 -106.932 0
GUM PGUM 13.484 144.797 3800
HDN 40.481 -107.218 400
HEF 38.721 -77.515 0
HEZ 31.614 -91.297 0
HGR 39.709 -77.727 0
HIB 47.387 -92.839 0
HKY 35.741 -81.390 0
HLN 46.607 -111.983 0
HNL PHNL 21.318 -157.920 18470
HOB 32.687 -103.218 0
HOM PAHO 59.646 -151.477 0
HOT 34.478 -93.096 0
HOU 29.646 -95.277 13110
HPN 41.067 -73.708 1770
HRL 26.227 -97.655 860
HSV 34.637 -86.775 1200
HTS 38.369 -82.560 0
HVN 41.264 -72.888 680
HXD 32.224 -80.697 0
HYA 41.669 -70.280 0
HYS 38.842 -99.273 0
IAD 38.947 -77.460 21230
IAG 43.108 -78.946 0
IAH 29.984 -95.341 40970
ICT 37.650 -97.433 1530
IDA 43.514 -112.071 610
IFP 35.155 -114.559 0
ILG 39.679 -75.607 0
ILM 34.271 -77.903 1080
IMT 45.818 -88.115 0
IND 39.717 -86.295 8690
INL 48.566 -93.402 0
IPT 41.242 -76.922 0
ISO 35.331 -77.609 0
ISP 40.796 -73.101 1350
ITH 42.491 -76.459 0
ITO PHTO 19.720 -155.048 1280
IWA 33.308 -111.655 1830
IWD 46.527 -90.131 0
JAC 43.607 -110.738 800
JAN 32.311 -90.076 1200
JAX 30.494 -81.688 6570
JFK 40.640 -73.779 55280
JHM PHJH 20.963 -156.673 0
JHW 42.153 -79.258 0
JKA 30.290 -87.672 0
JLN 37.153 -94.499 0
JMS 46.930 -98.678 0
JNU PAJN 58.355 -134.578 730
JQF 35.388 -80.709 0
JST 40.316 -78.835 0
KOA PHKO 19.739 -156.046 4130
KTN PAKT 55.354 -131.711 280
LAN 42.779 -84.586 0
LAR 41.312 -105.675 0
LAS 36.080 -115.152 52690
LAW 34.568 -98.417 0
LAX 33.942 -118.408 65920
LBB 33.664 -101.821 950
LBE 40.273 -79.410 0
LBF 41.126 -100.684 0
LBL 37.044 -100.960 0
LCH 30.126 -93.223 0
LCK 39.814 -82.928 290
LEX 38.037 -84.609 1200
LFT 30.205 -91.988 450
LGA 40.777 -73.873 29000
LGB 33.818 -118.152 3240
LIH PHLI 21.976 -159.339 3540
LIT 34.729 -92.225 2020
LNK 40.851 -96.759 0
LNS 40.122 -76.294 0
LNY PHNY 20.786 -156.951 0
LRD 27.544 -99.462 0
LSE 43.879 -91.257 0
LWB 37.858 -80.399 0
LWS 46.374 -117.015 0
LYH 37.325 -79.201 0
MAF 31.943 -102.202 1270
MBS 43.533 -84.080 0
MCI 39.298 -94.714 9860
MCN 32.692 -83.650 0
MCO 28.429 -81.309 50170
MCW 43.158 -93.331 0
MDT 40.193 -76.763 1250
MDW 41.786 -87.753 19920
MEI 32.333 -88.752 0
MEM 35.042 -89.977 4350
MFE 26.176 -98.239 850
MFR 42.375 -122.873 1000
MGM 32.301 -86.394 300
MGW 39.644 -79.918 0
MHK 39.141 -96.672 0
MHT 42.933 -71.436 1300
MIA 25.795 -80.290 50680
MKE 42.947 -87.897 5450
MKG 43.168 -86.235 0
MKK PHMK 21.153 -157.096 0
MKL 35.600 -88.916 0
MLB 28.103 -80.645 430
MLI 41.448 -90.508 530
MLU 32.511 -92.036 0
MMH 37.624 -118.839 0
MOB 30.691 -88.243 520
MOT 48.258 -101.278 280
MRY 36.587 -121.843 440
MSL 34.745 -87.610 0
MSN 43.140 -89.338 1830
MSO 46.916 -114.091 840
MSP 44.882 -93.222 30620
MSS 44.936 -74.845 0
MSY 29.993 -90.259 11890
MTJ 38.510 -107.894 460
MVY 41.393 -70.614 0
MYR 33.680 -78.928 3460
NYL 32.656 -114.606 0
OAJ 34.829 -77.612 270
OAK 37.721 -122.221 11140
OGD 41.195 -112.012 0
OGG PHOG 20.899 -156.430 8470
OGS 44.682 -75.463 0
OKC 35.393 -97.601 3950
OMA 41.303 -95.894 4500
OME PAOM 64.513 -165.444 0
ONT 34.056 -117.601 5730
ORD 41.977 -87.908 68340
ORF 36.896 -76.199 4110
ORH 42.267 -71.876 0
OTH 43.417 -124.247 0
OTZ PAOT 66.885 -162.598 0
OWB 37.739 -87.167 0
PAE 47.907 -122.282 520
PAH 37.060 -88.773 0
PBG 44.651 -73.468 0
PDX 45.589 -122.597 14820
PGA 36.926 -111.448 0
PGD 26.919 -81.991 1850
PGV 35.636 -77.384 0
PHF 37.132 -76.493 0
PHL 39.872 -75.241 25200
PHX 33.434 -112.012 44400
PIA 40.664 -89.693 560
PIB 31.467 -89.337 0
PIE 27.909 -82.687 2440
PIH 42.910 -112.596 0
PIR 44.383 -100.286 0
PIT 40.491 -80.233 8110
PKB 39.345 -81.439 0
PLN 45.571 -84.797 0
PNS 30.473 -87.187 2420
PPG NSTU -14.332 -170.712 0
PQI 46.689 -68.045 0
PRC 34.655 -112.419 0
PSC 46.265 -119.119 780
PSE TJPS 18.009 -66.565 0
PSG PAPG 56.801 -132.946 0
PSM 43.078 -70.823 0
PSP 33.830 -116.507 2980
PUB 38.290 -104.498 0
PUW 46.742 -117.112 0
PVD 41.722 -71.428 3170
PVU 40.219 -111.723 420
PWM 43.646 -70.309 1970
RAP 44.045 -103.057 660
RDD 40.509 -122.293 0
RDM 44.254 -121.150 1030
RDU 35.878 -78.787 11840
RFD 42.195 -89.097 0
RHI 45.631 -89.467 0
RIC 37.505 -77.320 4070
RIW 43.064 -108.460 0
RKS 41.594 -109.065 0
RNO 39.499 -119.768 4310
ROA 37.325 -79.975 600
ROC 43.119 -77.672 2320
ROW 33.300 -104.529 0
RST 43.908 -92.500 0
RSW 26.536 -81.755 10340
SAN 32.734 -117.190 22000
SAT 29.534 -98.469 9460
SAV 32.128 -81.202 3530
SAW 46.349 -87.396 0
SBA 34.426 -119.841 1210
SBD 34.095 -117.235 0
SBN 41.708 -86.317 730
SBP 35.237 -120.643 540
SBY 38.340 -75.508 0
SCC PASC 70.195 -148.465 0
SCK 37.894 -121.239 0
SDF 38.174 -85.736 3880
SDP PASD 55.314 -160.521 0
SDY 47.707 -104.193 0
SEA 47.450 -122.312 45960
SFB 28.777 -81.235 2800
SFO 37.619 -122.375 42210
SGF 37.246 -93.389 1090
SGU 37.036 -113.510 0
SHD 38.264 -78.896 0
SHR 44.769 -106.980 0
SHV 32.447 -93.826 540
SIT PASI 57.047 -135.361 0
SJC 37.363 -121.929 11330
SJT 31.358 -100.496 0
SJU TJSJ 18.439 -66.002 10770
SLC 40.788 -111.978 26750
SLE 44.910 -123.002 0
SLK 44.385 -74.206 0
SLN 38.791 -97.652 0
SMF 38.695 -121.591 12310
SMX 34.900 -120.458 0
SNA 33.676 -117.868 11360
SOW 34.265 -110.006 0
SPI 39.845 -89.678 0
SPS 33.989 -98.492 0
SRQ 27.395 -82.554 3850
STC 45.546 -94.059 0
STL 38.749 -90.370 14660
STS 38.510 -122.813 600
STT TIST 18.337 -64.973 1430
STX TISX 17.702 -64.802 0
SUN 43.504 -114.296 0
SUX 42.401 -96.384 0
SVC 32.637 -108.156 0
SWF 41.504 -74.105 300
SWO 36.161 -97.086 0
SYR 43.111 -76.106 2530
TBN 37.742 -92.141 0
TEX 37.954 -107.909 0
TKI 33.177 -96.589 0
TLH 30.397 -84.351 820
TNI PGWT 14.999 145.619 0
TOL 41.587 -83.808 0
TPA 27.975 -82.533 21630
TRI 36.475 -82.407 380
TTN 40.277 -74.813 660
TUL 36.198 -95.888 2800
TUP 34.269 -88.770 0
TUS 32.117 -110.941 3320
TVC 44.742 -85.582 580
TVF 48.066 -96.185 0
TWF 42.482 -114.488 0
TXK 33.454 -93.991 0
TYR 32.354 -95.403 0
TYS 35.811 -83.994 2490
UNV 40.850 -77.848 0
VCT 28.854 -96.919 0
VDZ PAVD 61.134 -146.245 0
VEL 40.436 -109.511 0
VLD 30.781 -83.276 0
VPS 30.483 -86.526 2000
VRB 27.656 -80.418 0
WRG PAWG 56.484 -132.370 0
WYS 44.688 -111.118 0
XNA 36.282 -94.308 1680
XWA 48.260 -103.751 0
YAK PAYA 59.503 -139.660 0
YKM 46.568 -120.544 0
`;
var FLIGHTS = new Map(
  LINES.trim().split("\n").flatMap((line) => {
    const [, code, icao, lat, lon, passengers] = /^(\w{3}) (?:(\w{4}) )?(\S+) (\S+) (\d+)$/.exec(line);
    const airport = { code, lat: Number(lat), lon: Number(lon), passengers: Number(passengers) };
    return [code, icao ?? `K${code}`].map((c) => [c.toLowerCase(), airport]);
  })
);

// ../../wt/pressed/src/lib/place-search/text.ts
var LETTERS = { \u00DF: "ss", \u00F8: "o", \u00E6: "ae", \u0153: "oe", \u0142: "l", \u0111: "d", \u00F0: "d", \u00FE: "th", \u0131: "i", \u0259: "e" };
function fold(s) {
  return s.toLowerCase().normalize("NFKD").replace(/[\p{M}'’‘ʻʼʽ`´.]/gu, "").replace(/[ßøæœłđðþıə]/g, (c) => LETTERS[c]).replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
var LONG = { st: "saint", ste: "sainte", ft: "fort", mt: "mount", mtn: "mountain", pt: "point", intl: "international", natl: "national", twp: "township", hts: "heights", spgs: "springs", vly: "valley", vlg: "village", jct: "junction" };
function spellOut(folded, whole = true) {
  const words = folded.split(" ");
  return words.map((w, i) => Object.hasOwn(LONG, w) && (whole || i < words.length - 1) ? LONG[w] : w).join(" ");
}
var nameKey = (name) => spellOut(fold(name));

// ../../wt/pressed/src/lib/place-search/search.ts
var WHOLE = 60;
var WHOLE_WORDS = 15;
var OTHER_NAME = -30;
var OTHER_NAME_ALONE = -75;
var OTHER_NAME_BEGUN = -75;
var FAR_BIGGER = 70;
var AIRPORT_CODE = 60;
var FLIGHTS_CODE = 120;
var CODED_KM = 3;
var TOWN = 60;
var NAME_END = -55;
var IN_REGION = 70;
var IN_REGION_BEGUN = 40;
var NAMED_SO = 50;
var TOWN_IN_STATE = 20;
var BY_CITY = 60;
var BY_CITY_KM = 40;
var OF_KIND = 40;
var FLOWN_FROM = 130;
var PER_TENFOLD = 12;
var CALLED_SO = 60;
var OWN_FIELD = 122;
var FLIGHT_MEANT = 159;
var OPEN = /\b(?:Municipal|Regional|County|Executive|City|Metropolitan|International|Memorial)\b/;
var KNOWN_FIELD = 60;
var BASE = /\b(?:Air (?:National Guard|Force|Reserve)|Space Force|Naval|Army|Marine Corps|Joint Reserve|Coast Guard)\b/;
var IN_TOWN_KM = 5;
var WIDER_KM = 0.2;
var nearness = (km) => 95 * Math.exp(-km / 45) + 20 * Math.exp(-km / 800);
var MOSTLY_US = 12;
var SAME_COUNTRY = 40;
var MOST_NEAR = 115 + SAME_COUNTRY;
var slipCost = (length) => length <= 5 ? 70 : length <= 6 ? 58 : 45;
var slipsAllowed = (length) => length < 4 ? 0 : length < 8 ? 1 : 2;
var FIRST_LETTER = 25;
var SURE = 120;
var KNOWN = 90;
var SAME_TOWN_KM = 5;
var NOT_FAR_BIGGER = 25;
var KEEP = 24;
var KM = 111.2;
var HALF_CELL_KM = 80;
function roughKm(a, lat, lon) {
  const dx = Math.abs(a.lon - lon);
  return KM * Math.hypot(a.lat - lat, Math.min(dx, 360 - dx) * Math.cos((a.lat + lat) / 2 * Math.PI / 180));
}
var utf8 = new TextEncoder();
var SPANISH = [
  [/^aeropuerto (?:internacional )?(?:de(?: la| el| los| las)? |del )?(.+)$/, "$1 airport"],
  [/^condado (?:de |del )?(.+)$/, "$1 county"],
  [/^parque nacional (?:de |del )?(.+)$/, "$1 national park"],
  [/^lago (.+)$/, "lake $1"]
];
function placeSearch(list) {
  const { head, weight, kind, region, cells, wordShare, wordPlace, wordHow } = list;
  const reader = list.reader();
  const bytes = reader.word;
  const cellAt = new Uint16Array(list.count);
  for (let c = 0; c + 1 < cells.length; c++) cellAt.fill(c, cells[c], cells[c + 1]);
  const inCell = (cell, y, x) => ({ lat: Math.floor(cell / 360) - 90 + y / 65536, lon: cell % 360 - 180 + x / 65536 });
  const at = (place) => inCell(cellAt[place], list.lat(place), list.lon(place));
  const nameOf = (i) => list.name(i).normalize("NFC");
  function bound(key, after) {
    const before = () => {
      const n = Math.min(key.length, reader.length);
      for (let i2 = 0; i2 < n; i2++) if (bytes[i2] !== key[i2]) return bytes[i2] < key[i2];
      return n < key.length || after;
    };
    let i = reader.near(before);
    for (reader.open(i); i < list.words && before(); ) if (++i < list.words) reader.next();
    return i;
  }
  const regionWords = /* @__PURE__ */ new Map();
  head.regions.forEach((r, i) => {
    for (const w of r.words) regionWords.set(w, [...regionWords.get(w) ?? [], i]);
  });
  const countryWords = /* @__PURE__ */ new Map();
  for (const [cc, c] of Object.entries(head.countries)) for (const w of c.words) countryWords.set(w, [...countryWords.get(w) ?? [], cc]);
  const homeWords = [...regionWords].filter(([w, list2]) => w.length > 2 && list2.some((i) => head.regions[i].cc === "US" || head.regions[i].cc === "CA"));
  const countryNames = [...countryWords.keys()].filter((w) => w.length > 3);
  function regionsFor(words) {
    const regions = regionWords.get(words);
    const countries = countryWords.get(words);
    if (regions || countries) return { regions: new Set(regions), countries: new Set(countries), begun: false };
    const begun = new Set(homeWords.filter(([w]) => w.startsWith(words)).flatMap(([, list2]) => list2.filter((i) => head.regions[i].cc === "US" || head.regions[i].cc === "CA")));
    const abroad = new Set(words.length > 2 ? countryNames.filter((w) => w.startsWith(words)).flatMap((w) => countryWords.get(w)) : []);
    if (begun.size || abroad.size) return { regions: begun, countries: abroad, begun: true };
    if (words.length < 6) return null;
    const meant = homeWords.filter(([w]) => slips(words, w) === 1).flatMap(([, list2]) => list2);
    return meant.length ? { regions: new Set(meant), countries: /* @__PURE__ */ new Set(), begun: true } : null;
  }
  function fromSpanish(typed) {
    const known = SPANISH.find(([from]) => from.test(typed));
    if (!known) return typed;
    const words = typed.split(" ");
    for (let k = 1; k <= Math.min(3, words.length - 2); k++) {
      const where = words.slice(-k).join(" ");
      const name = words.slice(0, -k).join(" ");
      if ((regionWords.has(where) || countryWords.has(where)) && known[0].test(name)) return `${name.replace(...known)} ${where}`;
    }
    return typed.replace(...known);
  }
  function city(name, where) {
    const least = where ? KNOWN : 140;
    const there = (p) => !where || !!where.regions?.has(region(p)) || !!where.countries?.has(head.regions[region(p)].cc);
    const key = utf8.encode(spellOut(name));
    let best = -1;
    const start = bound(key, false);
    const to = bound(key, true);
    if (start < to) reader.open(start);
    for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) {
      const p = wordPlace(i);
      if (kind[p] === KIND.place && weight[p] >= least && there(p) && (best < 0 || weight[p] > weight[best])) best = p;
    }
    return best < 0 ? null : { ...at(best), km: BY_CITY_KM, cc: head.regions[region(best)].cc, name, wide: IN_TOWN_KM + WIDER_KM * Math.max(0, weight[best] - SURE), big: weight[best] >= FLIGHT_MEANT };
  }
  function readings(typed, comma) {
    const out = [];
    const add = (name2, rest) => {
      const long = spellOut(name2, false);
      out.push({ text: long, ...rest });
      const whole = spellOut(name2);
      if (whole !== long) out.push({ text: whole, ...rest });
      const side = /^([nsew]) (?=.)/.exec(long);
      if (side) out.push({ text: long.replace(side[1], { n: "north", s: "south", e: "east", w: "west" }[side[1]]), ...rest });
    };
    add(typed, { bonus: 0 });
    const airport = /^(.+) (?:international )?(?:airport|intl|airfield)$/.exec(typed)?.[1];
    if (airport) {
      add(airport, { bonus: OF_KIND, kind: KIND.airport });
      const around = city(airport);
      if (around) out.push({ text: "", bonus: OF_KIND, kind: KIND.airport, around });
    }
    const [, name, after] = /^(.+?) (?:(?:international|intl) )?(?:airport|airfield)(?: (.+))?$/.exec(typed) ?? [];
    if (name && (after || !regionWords.has(name))) {
      const bits = name.split(" ");
      const splits = after ? [[name, after]] : [1, 2, 3].filter((k) => k < bits.length).map((k) => [bits.slice(0, -k).join(" "), bits.slice(-k).join(" ")]);
      for (const [town, where] of splits) {
        const r = regionsFor(where);
        if (!r || r.begun && !after) continue;
        const { regions, countries } = r;
        const bonus = OF_KIND + (r.begun ? IN_REGION_BEGUN : IN_REGION);
        add(town, { bonus, kind: KIND.airport, regions, countries });
        const around = city(town, r);
        if (around) out.push({ text: "", bonus, kind: KIND.airport, around });
      }
    }
    let words = typed.split(" ");
    let abroad;
    for (let k = Math.min(3, words.length - 2); k >= 1 && !abroad; k--) {
      const where = words.slice(-k).join(" ");
      const cc = countryWords.get(where);
      if (cc && !regionWords.get(where)?.some((i) => head.regions[i].cc === "US")) {
        abroad = new Set(cc);
        words = words.slice(0, -k);
        add(words.join(" "), { bonus: IN_REGION, countries: abroad, regions: /* @__PURE__ */ new Set() });
      }
    }
    for (let k = 1; k <= Math.min(5, words.length - 1); k++) {
      const name2 = words.slice(0, -k).join(" ");
      const where = words.slice(-k).join(" ");
      if (comma > 0 && name2.length < comma) break;
      const r = regionsFor(where);
      if (r) add(name2, { bonus: r.begun ? IN_REGION_BEGUN : IN_REGION, regions: r.regions, countries: r.countries, whole: r.begun });
      const around = k <= 3 && where.length > 3 ? city(where) : null;
      if (around) add(name2, { bonus: BY_CITY, around, whole: true });
    }
    return out;
  }
  let flown;
  function flownFrom() {
    if (!flown) {
      flown = /* @__PURE__ */ new Map();
      for (const flights of new Set(FLIGHTS.values())) {
        const { airport } = byCode(flights.code.toLowerCase(), flights);
        if (airport !== void 0) flown.set(airport, FLOWN_FROM + PER_TENFOLD * Math.log10(Math.max(1, flights.passengers)));
      }
    }
    return flown;
  }
  const atMost = new Float32Array(CELLS);
  return function search(query, near, limit = 8) {
    const zip = /(?:^|\s)(\d{5})(?:-?\d{4})?$/.exec(query.trim());
    if (zip) return zips(Number(zip[1]), 1);
    if (/^\d{3,4}$/.test(query.trim())) return begunZips(query.trim(), limit, near);
    const folded = fold(query.slice(0, 80));
    if (!folded) return [];
    const typed = fromSpanish(folded);
    const comma = query.includes(",") ? fold(query.slice(0, query.indexOf(","))).length : 0;
    const home = near ? countryAt(near) : "";
    if (near) atMost.fill(0);
    const nearnessIn = (cell) => {
      let v = atMost[cell];
      if (!v) atMost[cell] = v = nearness(Math.max(0, roughKm(near, Math.floor(cell / 360) - 89.5, cell % 360 - 179.5) - HALF_CELL_KM)) + 0.01;
      return v;
    };
    const best = /* @__PURE__ */ new Map();
    let least = -Infinity;
    let sure = false;
    const note = (place, score) => {
      const had = best.get(place);
      if (had !== void 0) {
        if (score > had) best.set(place, score);
        return;
      }
      if (best.size >= KEEP * 4) {
        const sorted2 = [...best].sort((a, b) => b[1] - a[1]).slice(0, KEEP);
        best.clear();
        for (const [p, s] of sorted2) best.set(p, s);
        least = sorted2.at(-1)[1];
      }
      if (score > least) best.set(place, score);
    };
    const fits = (place, wish) => {
      if (wish.kind !== void 0 && kind[place] !== wish.kind) return false;
      if (wish.regions || wish.countries) {
        const r = region(place);
        if (!wish.regions?.has(r) && !wish.countries?.has(head.regions[r].cc)) return false;
        if (kind[place] === KIND.state || kind[place] === KIND.country) return false;
      }
      if (wish.around) {
        const p = at(place);
        if (roughKm(wish.around, p.lat, p.lon) > wish.around.km) return false;
      }
      return true;
    };
    const here = (p, cc) => near ? nearness(roughKm(near, p.lat, p.lon)) + (cc === home ? SAME_COUNTRY : 0) : cc === "US" ? MOSTLY_US : 0;
    const consider = (place, wish, match) => {
      const flights2 = wish.kind === KIND.airport ? flownFrom().get(place) : void 0;
      const homes = flights2 && match > 0 ? wish.homes : void 0;
      const calledSo = !!homes?.some((h) => roughKm(h, at(place).lat, at(place).lon) <= BY_CITY_KM);
      const plain = (flights2 ? flights2 + (calledSo ? CALLED_SO : 0) : weight[place]) + wish.bonus + match;
      if (plain + MOST_NEAR <= least || near && plain + SAME_COUNTRY + nearnessIn(cellAt[place]) <= least || !fits(place, wish)) return false;
      note(place, plain + here(at(place), head.regions[region(place)].cc));
      return true;
    };
    const wishes = readings(typed, comma);
    if (wishes.some((w) => w.kind === KIND.airport)) flownFrom();
    let whole = false;
    for (const wish of wishes) {
      if (!wish.text) {
        for (const [place, weighs] of ofCity(wish.around)) {
          if (!fits(place, wish)) continue;
          note(place, weighs + wish.bonus + WHOLE + here(wish.around, wish.around.cc));
          sure = true;
        }
        continue;
      }
      const key = utf8.encode(wish.text);
      const to = bound(key, true);
      const start = bound(key, false);
      if (wish.kind === KIND.airport) wish.homes = townsCalled(key, start, to).map(at);
      let town2 = 0;
      if (start < to) reader.open(start);
      for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) if (wordHow[i] === WORD.name && kind[wordPlace(i)] <= KIND.part) town2 = Math.max(town2, weight[wordPlace(i)]);
      const code = town2 < TOWN && !wish.bonus && /^[a-z]{3,4}$/.test(wish.text);
      if (start < to) reader.open(start);
      for (let i = start; i < to; i++, i < to && reader.next()) {
        const length = reader.length;
        const how = wordHow[i];
        const full = length === key.length;
        const words = full || bytes[key.length] === 32;
        if (wish.whole && !full) continue;
        if (how === WORD.other && !full && length < 5) continue;
        const place = wordPlace(i);
        if (how === WORD.other && !full && (kind[place] === KIND.state || kind[place] === KIND.country)) continue;
        const named = full && how === WORD.name && wish.bonus === IN_REGION && !!wish.regions?.size && !whole;
        if (full && how !== WORD.end && !wish.bonus && weight[place] >= SURE) whole = true;
        const other = code && full && kind[place] === KIND.airport ? AIRPORT_CODE : !full ? OTHER_NAME_BEGUN : !wish.bonus && town2 + FAR_BIGGER >= weight[place] ? OTHER_NAME_ALONE : kind[place] > KIND.part ? OTHER_NAME_ALONE : OTHER_NAME;
        const match = (full ? WHOLE : words ? WHOLE_WORDS : 0) + (named ? NAMED_SO : whole && wish.regions ? -NAMED_SO : 0) + (wish.bonus === IN_REGION && kind[place] <= KIND.part ? TOWN_IN_STATE : 0) + (how === WORD.other ? other : how === WORD.end ? NAME_END : 0);
        if (consider(place, wish, match) && how !== WORD.end && (weight[place] >= SURE || full && wish.regions)) sure = true;
      }
    }
    if (!sure) {
      const inPlace = wishes.some((w) => w.bonus === IN_REGION);
      const tried = /* @__PURE__ */ new Set();
      const wanted = wishes.filter((w) => {
        const id = `${w.text}|${w.regions ? [...w.regions].join() : ""}|${w.countries ? [...w.countries].join() : ""}|${w.kind}`;
        if (w.around || tried.has(id) || tried.size >= 5 || inPlace && !w.regions && !w.countries) return false;
        tried.add(id);
        return true;
      });
      for (let slack = 1; slack <= 2; slack++) {
        let found2 = false;
        for (const wish of wanted)
          if (slipsAllowed(wish.text.length) >= slack) mistyped(wish, slack, (place, w, match) => found2 = consider(place, w, match) && weight[place] >= KNOWN || found2);
        if (found2) break;
      }
    }
    const sorted = [...best].sort((a, b) => b[1] - a[1]);
    const flights = FLIGHTS.get(typed);
    if (!flights) return shown(sorted, limit);
    const { airport, towns } = byCode(typed, flights);
    if (airport === void 0) return shown(sorted, limit);
    const [town] = towns.map((p) => [p, weight[p] + here(at(p), head.regions[region(p)].cc)]).sort((a, b) => b[1] - a[1]);
    const before = town && town[1] > FLIGHTS_CODE + here(flights, "US") ? [town] : [];
    const rest = sorted.filter(([p]) => p !== airport && p !== before[0]?.[0]);
    const found = shown([[airport, 0]], 1)[0];
    const others2 = shown([...before, ...rest], limit - 1);
    return [...others2.slice(0, before.length), found, ...others2.slice(before.length)];
  };
  function townsCalled(key, start, to) {
    const towns = [];
    if (start < to) reader.open(start);
    for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) if (wordHow[i] === WORD.name && kind[wordPlace(i)] <= KIND.part) towns.push(wordPlace(i));
    return towns;
  }
  function byCode(typed, flights) {
    const key = utf8.encode(typed);
    const towns = [];
    let airport;
    let least = CODED_KM;
    const to = bound(key, true);
    const start = bound(key, false);
    if (start < to) reader.open(start);
    for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) {
      const p = wordPlace(i);
      if (kind[p] === KIND.airport) {
        const q = at(p);
        const km = roughKm(flights, q.lat, q.lon);
        if (km < least) {
          least = km;
          airport = p;
        }
      } else if (wordHow[i] === WORD.name && kind[p] <= KIND.part) towns.push(p);
    }
    return { airport, towns };
  }
  function ofCity(city2) {
    const called = ` ${spellOut(city2.name)} `;
    const found = [];
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(city2.lat + y, city2.lon + x);
        for (let place = cells[c]; place < cells[c + 1]; place++) {
          if (kind[place] !== KIND.airport) continue;
          const p = inCell(c, list.lat(place), list.lon(place));
          const km = roughKm(city2, p.lat, p.lon);
          if (km > city2.km) continue;
          const named = ` ${nameKey(nameOf(place))} `.includes(called);
          const flights = flownFrom().get(place);
          const open = weight[place] >= KNOWN_FIELD || OPEN.test(nameOf(place));
          const own = flights ? named || km <= city2.wide : (open || city2.wide === IN_TOWN_KM) && !BASE.test(nameOf(place)) && (named || km <= city2.wide && !nearerTown(p, km));
          found.push({ place, km, flights, named, open, own });
        }
      }
    const flownHere = city2.cc !== "US" || !found.some((a) => a.own) || found.some((a) => a.flights && a.own);
    const byFlights = (flights, named) => flights + (named ? CALLED_SO : 0);
    const first = city2.big ? Math.max(0, ...found.map((a) => a.flights ? byFlights(a.flights, a.named) : 0)) : 0;
    return found.map(({ place, km, flights, named, open, own }) => {
      const known = city2.cc === "US" ? Math.min(weight[place], FLOWN_FROM - 1) : weight[place];
      if (!flownHere && first && own) return [place, first - 1 + known / 1e3];
      if (flownHere || first) return [place, flights ? byFlights(flights, named) : known];
      if (flights) return [place, OWN_FIELD - 1 - km];
      return [place, own ? OWN_FIELD + (known + (named ? 60 : 0) + (open ? 40 : 0) - 2 * km) / 8 : known / 2.5];
    });
  }
  function nearerTown(p, km) {
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(p.lat + y, p.lon + x);
        for (let i = cells[c]; i < cells[c + 1] && weight[i] >= SURE; i++) if (kind[i] === KIND.place && roughKm(p, inCell(c, list.lat(i), list.lon(i)).lat, inCell(c, list.lat(i), list.lon(i)).lon) < km - 0.1) return true;
      }
    return false;
  }
  function countryAt(p) {
    let nearest = Infinity;
    let cc = "";
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(p.lat + y, (p.lon + x + 540) % 360 - 180);
        for (let i = cells[c]; i < cells[c + 1]; i++) {
          if (kind[i] !== KIND.place) continue;
          const q = inCell(c, list.lat(i), list.lon(i));
          const km = roughKm(p, q.lat, q.lon);
          if (km < nearest) {
            nearest = km;
            cc = head.regions[region(i)].cc;
          }
        }
      }
    return cc;
  }
  function mistyped(wish, slack, consider) {
    const key = utf8.encode(wish.text);
    const m = key.length;
    const wide = m + 1;
    const deep = m + slack + 1;
    const table = new Uint8Array((deep + 1) * wide);
    for (let j = 0; j <= m; j++) table[j] = j;
    const cost = slipCost(m);
    let known = 0;
    let dead = 0;
    const begins = slack > 1 ? key.subarray(0, 1) : null;
    const end = begins ? bound(begins, true) : list.words;
    const begin = begins ? bound(begins, false) : 0;
    if (begin < end) reader.open(begin);
    for (let i = begin; i < end; i = dead ? reader.skip(dead, end) : i + 1, i < end && reader.next()) {
      const share = wordShare[i];
      const length = reader.length;
      const same = Math.min(share, known);
      known = same;
      dead = 0;
      const deepest = Math.min(length, deep);
      for (let d = same + 1; d <= deepest; d++) {
        const c = bytes[d - 1];
        const row = d * wide;
        const low = Math.max(1, d - slack);
        const high = Math.min(m, d + slack);
        table[row + low - 1] = low === 1 ? Math.min(255, d) : 255;
        if (high < m) table[row + high + 1] = 255;
        let min = table[row + low - 1];
        for (let j = low; j <= high; j++) {
          const hit = key[j - 1] === c;
          let v = Math.min(table[row - wide + j - 1] + (hit ? 0 : 1), table[row - wide + j] + 1, table[row + j - 1] + 1);
          if (!hit && d > 1 && j > 1 && key[j - 2] === c && key[j - 1] === bytes[d - 2]) v = Math.min(v, table[row - 2 * wide + j - 2] + 1);
          table[row + j] = v;
          if (v < min) min = v;
        }
        known = d;
        if (min > slack) {
          dead = d;
          break;
        }
      }
      const reached = known;
      if (wordHow[i] === WORD.other && length < 5) continue;
      const first = bytes[0] === key[0] ? 0 : FIRST_LETTER;
      const whole = !dead && Math.abs(length - m) <= slack ? table[length * wide + m] : 255;
      if (whole <= slack) {
        consider(wordPlace(i), wish, WHOLE - whole * cost - first + (wordHow[i] === WORD.other ? OTHER_NAME_ALONE : wordHow[i] === WORD.end ? NAME_END : 0));
        continue;
      }
      let begun = 255;
      for (let d = Math.max(1, m - slack); d <= reached; d++) begun = Math.min(begun, table[d * wide + m]);
      if (begun <= slack && m > 4) consider(wordPlace(i), wish, -begun * cost - first + (wordHow[i] === WORD.name ? 0 : NAME_END));
    }
  }
  function shown(sorted, limit) {
    const out = [];
    const town = (place) => kind[place] <= KIND.part;
    for (const [place] of sorted) {
      const p = at(place);
      const r = head.regions[region(place)];
      const found = {
        place,
        id: `own-${place}`,
        name: nameOf(place),
        region: r.name,
        country: kind[place] === KIND.country ? "" : head.countries[r.cc]?.name ?? "",
        countryCode: r.cc,
        lat: round(p.lat),
        lon: round(p.lon)
      };
      const twin = out.find((o) => fold(o.name) === fold(found.name) && o.countryCode === found.countryCode && (o.region === found.region || o.region.endsWith(`, ${found.region}`)));
      if (twin) {
        const same = roughKm(p, twin.lat, twin.lon) < SAME_TOWN_KM;
        if (town(place) && !town(twin.place) && (kind[place] === KIND.place || weight[place] >= TOWN)) {
          out[out.indexOf(twin)] = found;
          continue;
        }
        const county = head.counties[list.county(place)];
        const theirs = head.counties[list.county(twin.place)];
        const first = town(twin.place) && kind[place] === KIND.place && kind[twin.place] !== KIND.place && weight[twin.place] - weight[place] < NOT_FAR_BIGGER;
        if (same || !county || !town(place)) {
          if (same && first) out[out.indexOf(twin)] = { ...found, region: twin.region, beside: twin.beside };
          continue;
        }
        if (theirs && twin.region === r.name) twin.region = `${theirs}, ${r.name}`;
        found.region = `${county}, ${r.name}`;
        const alike = out.filter((o) => fold(o.name) === fold(found.name) && o.region === found.region);
        if (alike.some((o) => roughKm(p, o.lat, o.lon) < SAME_TOWN_KM)) continue;
        if (alike.length) for (const o of [...alike, found]) o.beside ??= townBeside(o);
        if (first) {
          out.splice(out.indexOf(twin), 0, found);
          if (out.length >= limit) break;
          continue;
        }
      }
      out.push(found);
      if (out.length >= limit) break;
    }
    return out.map(({ id, name, region: region2, country, countryCode, lat, lon, beside }) => ({ id, name, region: region2, country, countryCode, lat, lon, ...beside && { beside } }));
  }
  function townBeside(of) {
    let least = Infinity;
    let name;
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(of.lat + y, of.lon + x);
        for (let i = cells[c]; i < cells[c + 1]; i++) {
          if (kind[i] !== KIND.place || weight[i] < TOWN) continue;
          const q = inCell(c, list.lat(i), list.lon(i));
          const far = roughKm(of, q.lat, q.lon) * (weight[i] < 90 ? 1.5 : 1);
          if (far < least && fold(nameOf(i)) !== fold(of.name)) {
            least = far;
            name = nameOf(i);
          }
        }
      }
    return name;
  }
  function zipAt(i) {
    const p = inCell(list.zipCell(i), list.zipLat(i), list.zipLon(i));
    return { id: `zip-${list.zip[i]}`, name: nameOf(list.zipName(i)), region: head.regions[list.zipRegion(i)].name, country: "United States", countryCode: "US", lat: round(p.lat), lon: round(p.lon) };
  }
  function firstZip(code) {
    let lo = 0;
    let hi = list.zip.length;
    while (lo < hi) {
      const mid = lo + hi >> 1;
      if (list.zip[mid] < code) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function zips(code, most) {
    const i = firstZip(code);
    return list.zip[i] === code ? Array.from({ length: most }, () => zipAt(i)) : [];
  }
  function begunZips(typed, limit, near) {
    const span = 10 ** (5 - typed.length);
    const out = [];
    for (let i = firstZip(Number(typed) * span); i < list.zip.length && list.zip[i] < (Number(typed) + 1) * span; i++) {
      const z = zipAt(i);
      if (!out.some((o) => o.name === z.name)) out.push(z);
    }
    if (near) out.sort((a, b) => roughKm(near, a.lat, a.lon) - roughKm(near, b.lat, b.lon));
    return out.slice(0, limit);
  }
}
var round = (v) => Math.round(v * 1e4) / 1e4;
function slips(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return 1;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2) ? 1 : 2;
}
export {
  placeSearch,
  readList
};
