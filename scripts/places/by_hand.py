"""
What a person decided about single places, where the lists are wrong, late or silent. Looked up
on December 23 and 24, 2026. Hospitals close and open faster than the lists say so: go through this again with every new edition.

A hospital's number of six is Medicare's (CCN), one of ten the archived list's of Homeland Security.
"""

# Medicare calls these acute care or children's hospitals, but they treat one thing only.
NOT_GENERAL = {
    number: what
    for what, numbers in {
        "psychiatric": "050543 250151 440231 670010 670093 493300",
        "rehabilitation": "050717 050782 250081 330405 053308 213300 213301 223300 263303 313300 313302 333301 363304 373300 373303 393304 433300 453309",
        "lung clinic": "060107",
        "geriatric": "100277",
        "state psychiatric": "100298 250134",
        "addiction": "110209 150179 220062 360245 390025 390272 390278",
        "cancer": "110233",
        "surgical (bones and joints)": "060124 150160 230301",
        "surgical, no emergency room": "050697",
        "surgical": "150166 150172 150177 170194 190241 230144 340148 530034",
        "long term": "290042 453318",
        "surgical (4 beds)": "670349",
        "state institution": "490104",
    }.items()
    for number in numbers.split()
}
# These sound as if they did, and don't.
GENERAL_ANYWAY = {
    "330182": "364 beds, all departments",
    "050714": "women's (births)",
}
# Closed, by the news, though the files still have them.
CLOSED = {
    "310016": "Heights University Hospital, Jersey City NJ, November 2025",
    "390211": "Sharon Regional, Sharon PA, license revoked November 2026",
    "140084": "Vista Medical Center East, Waukegan IL, license suspended December 2026",
    "450469": "Wilson N. Jones / AHS Sherman, Sherman TX, December 2026",
    "380005": "Ashland OR, no beds since May 2026, only an emergency room",
    "230779": "Sturgis Hospital, Sturgis MI, a rural emergency hospital, June 2026",
}
# Newer than the list of hospitals and the file of services, but enrolled with a number of their own.
NEW_NUMBER = {"100366", "100367", "100368", "100369", "170210", "390432", "420117"}
# The number has moved, or its name in the list is of two hospitals: the name now, and the address that counts.
MOVED = {
    "180040": ("UofL Health - Jewish Hospital", "200 ABRAHAM FLEXNER WAY"),  # Mary & Elizabeth is a second one, 9 km away
    "330169": ("Mount Sinai Brooklyn", "3201 KINGS HWY"),  # was Beth Israel in Manhattan, closed in April 2025
}
# The list writes them so that nobody would know them, or cuts them off.
NAMES = {
    "010029": "East Alabama Medical Center",
    "050149": "California Hospital Medical Center Los Angeles",
    "140308": "Mercyhealth Hospital and Physician Clinic - Crystal Lake",
    "220033": "Beverly Hospital",
    "220033-0008201930": "Addison Gilbert Hospital",
    "220074-0005102571": "Tobey Hospital",
    "220074-0005702720": "Charlton Memorial Hospital",
    "34017F": "W.G. (Bill) Hefner Salisbury VA Medical Center",
    "521325": "Marshfield Medical Center - Park Falls",
    "151329": "Margaret Mary Health Hospital",
    "010780": "EAMC-Lanier",
    "040780": "Eureka Springs Hospital",
    "040783": "DeWitt Hospital & Nursing Home",
    "050228": "Zuckerberg San Francisco General Hospital and Trauma Center",
    "050561": "Kaiser Permanente West Los Angeles Medical Center",
    "050763": "LA Downtown Medical Center",
    "053302": "Children's Hospital Los Angeles",
    "053311": "Shriners Hospitals for Children Northern California",
    "061325": "Pioneers Medical Center",
    "070010": "Bridgeport Hospital - Milford Campus",
    "100006": "Orlando Health Orlando Regional Medical Center",
    "100022": "Jackson Memorial Hospital",
    "100029-0028233313": "Florida Medical Center",
    "100212": "HCA Florida Ocala Hospital",
    "113300": "Children's Healthcare of Atlanta Arthur M. Blank Hospital",
    "143301": "La Rabida Children's Hospital",
    "150035-0000000103": "Northwest Health - Porter, Portage Campus",
    "190779": "Our Lady of the Lake Assumption Community Hospital",
    "240080-0000000058": "M Health Fairview University of Minnesota Medical Center - East Bank",
    "243302": "Children's Minnesota - Minneapolis",
    "250042": "Northwest Mississippi Regional Medical Center",
    "250067": "North Mississippi Medical Center - West Point",
    "26023F": "Harry S. Truman Memorial Veterans' Hospital",
    "330005": "Buffalo General Medical Center",
    "340075": "UNC Health Blue Ridge",
    "360211": "Trinity Medical Center West",
    "363300-0000000095": "Cincinnati Children's Liberty Campus",
    "370093-0000000078": "OU Health Edmond Medical Center",
    "370171": "Cherokee Nation W. W. Hastings Hospital",
    "380009": "OHSU Hospital and Clinics",
    "390111-0009619143": "Hospital of the University of Pennsylvania - Cedar Avenue",
    "390174-0000000116": "Jefferson Methodist Hospital",
    "390333": "AHN Hempfield Neighborhood Hospital",
    "400127": "ASEM, Centro Médico de Puerto Rico",
    "430779": "Landmann-Jungman Memorial Hospital",
    "440185": "Bradley Medical Center",
    "450033": "Valley Baptist Medical Center",
    "450213": "University Hospital",
    "450289": "Ben Taub Hospital",
    "500054": "Providence Sacred Heart Medical Center and Children's Hospital",
}
# Where the address can't be looked up ("corner of ...", "km 11.7") or leads to the wrong place: the list the point is from,
# and a second one has the hospital there too. "picture": read off a satellite picture. "births": Medicare's own points of
# birthing-friendly hospitals.
POINTS = {
    "39004F": ("archive", 39.99759, -75.79757),  # Coatesville Va Medical Center, PA
    "39012F": ("archive", 40.44678, -79.96172),  # Va Pittsburgh Healthcare System - Univ Dr, PA
    "44016F": ("archive", 36.30914, -82.37021),  # Mountain Home Va Medical Center, TN
    "45068F": ("archive", 31.83452, -106.32635),  # William Beaumont Amg (Ft Bliss), TX
    "261330": ("archive", 37.96934, -90.05465),  # Ste Genevieve County Memorial Hospital, MO
    "400015": ("archive", 18.39504, -66.07465),  # San Juan Municipality Hospital, PR
    "400019": ("archive", 18.44465, -66.06956),  # Hospital Pavia Santurce, PR
    "21010F": ("overture", 39.54908, -76.05638),  # Va Maryland Healthcare System - Perry Point, MD
    "030195": ("overture", 36.70407, -110.2337),  # Kayenta Alternative Rural Hospital, AZ
    "400006": ("overture", 18.44613, -66.0735),  # Doctors' Center Hospital San Juan, PR
    "400016": ("overture", 18.40926, -66.05175),  # Auxilio Mutuo Hospital, PR
    "400137": ("overture", 18.45447, -66.28333),  # Doctors Center Hospital Orlando Health Dorado, PR
    "400138": ("overture", 18.39656, -66.16353),  # Puerto Rico Women And Children Hospital Llc, PR
    "400141": ("overture", 18.33704, -65.65535),  # Centro Medico Del Noreste, PR
    "110237": ("overture", 34.460387, -83.971136),  # Northeast Georgia Medical Center Lumpkin, GA
    "060009": ("overture", 39.771839, -105.145467),  # Intermountain Health Lutheran Hospital, CO
    "400115": ("overture", 18.446657, -66.399298),  # Centro Medico Wilma N Vazquez, PR
    "351306": ("overture", 47.437058, -98.117859),  # Cooperstown Medical Center, ND
    "161366": ("picture", 40.7531, -95.36896),  # Shenandoah Medical Center, IA
    "161319": ("picture", 42.86, -91.4155),  # Mercyone Elkader Medical Center, IA
    "281328": ("picture", 41.10394, -98.01875),  # Merrick Medical Center, NE
    "450015": ("picture", 32.8128, -96.8354),  # Parkland Health & Hospital System, TX
    "310012": ("picture", 40.96489, -74.07138),  # Valley Hospital, NJ
    "191326": ("picture", 32.81484, -92.66066),  # Reeves Memorial Medical Center, LA
    "440049": ("address", 35.1367, -90.0195),  # Methodist Hospitals Of Memphis, TN
    "050152": ("address", 37.78958, -122.41696),  # Ucsf Health Hyde Hospital, CA
    "041333": ("address", 34.10639, -94.31987),  # Sevier County Medical Center, AR
    "271330": ("address", 45.64284, -109.24218),  # Stillwater Billings Clinic, MT
    "220031": ("overture", 42.334781, -71.073319),  # Boston Medical Center, MA
    "050047": ("address", 37.785845, -122.421749),  # California Pacific Medical Center- Van Ness Campus, CA
    "171349": ("picture", 39.553, -97.6592),  # Cloud County Health Center, KS
    "350006": ("address", 48.194486, -101.329219),  # Trinity Hospitals, ND
    "330195": ("archive", 40.75383, -73.70741),  # Long Island Jewish Medical Center, NY
    "390067": ("archive", 40.25768, -76.88066),  # Upmc Pinnacle Hospitals, PA
    "500033": ("address", 47.105675, -119.258647),  # Samaritan Hospital, WA
    "150006": ("overture", 41.60918, -86.72793),  # Northwest Health-La Porte, IN
    "261312": ("overture", 40.26593, -94.01461),  # Harrison County Community Hospital, MO
    "171301": ("overture", 38.357211, -98.592362),  # Ellinwood District Hospital, KS
    "281301": ("picture", 40.52614, -97.58613),  # Fillmore County Hospital, NE
    "351302": ("picture", 47.80412, -103.27019),  # Mckenzie County Healthcare Systems Inc, ND
    "370093": ("archive", 35.48078, -97.50156),  # O U Medical Center, OK
    "400014": ("archive", 18.18676, -67.1192),  # Bella Vista Hospital, PR
    "400139": ("archive", 18.3726, -66.0462),  # Hospital Episcopal  San Lucas Metro, PR
    "400087": ("archive", 18.467, -66.7311),  # Hospital Pavia Arecibo, PR
    "431383": ("overture", 44.991806, -101.243657),  # Eagle Butte Indian Health Service Hospital, SD
    "100366": ("address", 27.206993, -80.330855),  # FLORIDA COAST MEDICAL CENTER, FL
    "100367": ("address", 27.993959, -81.920299),  # ORLANDO HEALTH WATSON CLINIC LAKELAND HIGHLANDS HOSPITAL, FL
    "100368": ("address", 28.200947, -82.330341),  # FLORIDA MEDICAL CLINIC ORLANDO HEALTH WIREGRASS RANCH HOSPITAL, FL
    "241326": ("picture", 45.9731, -94.843),  # Centracare - Long Prairie Hospital, MN: the archive has it on apartments nearby
    "100369": ("picture", 26.8739, -80.12087),  # Alan B. Miller Medical Center, FL: the middle of its building site
    "021305": ("address", 56.462811, -132.371804),  # Searhc Wrangell Medical Center & Ltc, AK
    "351332": ("address", 48.356441, -99.983045),  # Heart Of America Medical Center, ND
    "501312": ("overture", 46.22389, -119.785286),  # Prosser Memorial Hospital, WA
    "370171": ("address", 35.911253, -94.945355),  # W. W. Hastings, Tahlequah OK: the new building, since July 2026
    "503301": ("address", 47.259714, -122.454509),  # Mary Bridge Children's Hospital, Tacoma WA: the new building, since May 2026
    "400127": ("overture", 18.395532, -66.073749),  # Asem, San Juan PR: its emergency room
    "400142": ("archive", 18.20322, -67.14087),  # Mayaguez Medical Center-San Antonio, PR
    "403301": ("overture", 18.39741, -66.072258),  # University Pediatric Hospital, San Juan PR
    "521328": ("overture", 45.4553, -91.116),  # Marshfield Medical Center - Ladysmith, WI: 1200 Port Arthur Rd; Medicare still has the old building
    "521312": ("picture", 42.6595, -90.1293),  # Lafayette Hospital, Darlington WI: the new building of 2025, by the corner of Highway 23 and County K
    "453321": ("address", 26.25393, -98.20275),  # Driscoll Children's Hospital Rio Grande Valley, Edinburg TX: its street
    "230069": ("overture", 42.56799, -83.80279),  # Trinity Health Livingston Hospital, Brighton MI: the new building, since April 2026
    "151329": ("overture", 39.31519, -85.20738),  # Margaret Mary Health, Batesville IN: the new building, since August 2026
    "351313": ("overture", 46.18509, -103.40692),  # Southwest Healthcare Services, Bowman ND: the new building
    "390336": ("births", 40.2943, -76.98754),  # Penn State Health Hampden Medical Center, PA
    "400113": ("births", 18.03998, -66.54696),  # Hospital Menonita Ponce, PR
}

# Big hospitals share one number among several sites, and Medicare lists only one of them.
# Sites that every list still calls a hospital, but that keep nobody overnight any more.
NOT_A_HOSPITAL_NOW = {
    "0188586336": "only an emergency room",  # Verde Valley Medical Center - Sedona Campus, AZ
    "0004794118": "closed, moved to Van Ness",  # California Pacific Med Ctr-California East, CA
    "0004894118": "closed, moved to Van Ness",  # California Pacific Med Ctr-California West, CA
    "0196784374": "outpatients, moved to Van Ness",  # California Pacific Medical Center, CA
    "0000721223": "no general beds",  # Grace Medical Center, Inc, MD
    "0002720707": "only an emergency room",  # Laurel Regional Medical Center, MD
    "0001106066": "general beds ended",  # Rockville General Hospital, CT
    "0006702143": "no general beds",  # Cambridge Health Alliance - Somerville Campus, MA
    "0012707450": "moved to Paramus in 2024",  # The Valley Hospital, NJ
    "0008917745": "beds ended in 2023",  # Upmc Lock Haven, PA
    "0020170112": "moved out in 2024",  # Tulane Medical Center, LA
    "0013263031": "only an emergency room",  # Christian Hospital Northeast - Northwest, MO
    "0006764131": "no general beds",  # Research Medical Center - Brookside C, MO
    "0002637148": "only an emergency room",  # Tristar Portland Medical Park, TN
    "0035932091": "only an emergency room",  # North Florida Regional Medical Center Starke Campus, FL
    "0035732060": "only an emergency room",  # Lake City Medical Center Suwannee Campus, FL
    "0118413838": "only an emergency room",  # A.O. Fox Memorial Hospital - Tri - Town Campus, NY
    "0119614420": "outpatients",  # Urmc Strong West, NY
    "0002312204": "outpatients",  # Albany Medical Center - South Clinical Campus, NY
    "0003712883": "only an emergency room",  # The University Of Vermont Health Network - Elizabethtown Community Hospital Moses Ludington, NY
    "0010341014": "only an emergency room",  # St. Elizabeth Covington, KY
    "0014267152": "closed in 2020",  # Sumner Community Hospital, KS
    "0000297520": "no beds since May 2026",  # Asante Ashland Community Hospital, OR
    "0030433707": "ends at the end of 2026",  # Palms Of Pasadena Hospital, FL
    "0196785084": "only an emergency room",  # Christus Hospital - Orange, TX
    "0196784890": "only an emergency room",  # Swedish - Mill Creek, WA
    "0196784165": "long term",  # Carolinas Continuecare Hospital At Pineville, NC
    "0013319401": "psychiatric since July 2025",  # Suburban Community Hospital, PA
    "0007601830": "general beds ending",  # Holy Fmly Hosp At Merrimack Vlly A S, MA
    "0196785336": "general beds gone, as far as known",  # Samaritan Hospital - Albany Memorial Campus, NY
    "0000000119": "psychiatric and an emergency room",  # Temple University-Episcopal Hosp-Er, PA
    "0196784741": "part of the same medical center",  # University Of Cincinnati Medical Center Llc, OH
    "0007117105": "the main hospital itself",  # Pinnaclehealth Harrisburg Campus, PA
    "0018610032": "shares its number with Columbia, 150 m away",  # NewYork-Presbyterian Morgan Stanley Children's Hospital, NY
    "0004953143": "beds and emergency room moved to Pleasant Prairie in 2022",  # Froedtert South - Kenosha, WI
    "0005870563": "rehabilitation, psychiatric and outpatients",  # Dauterive, now Iberia Medical Center North Campus, LA
    "0001639301": "rehabilitation, no emergency room",  # Anderson Regional Medical Center South, Meridian MS
    "0196784302": "only an emergency room",  # Ochsner Medical Complex - Iberville, LA
    "0005864089": "no emergency room since 2019",  # Saint Luke's North Hospital - Smithville, MO
    "0011228690": "general beds gone, as far as known",  # Blue Ridge - Valdese, NC
    "0012448602": "part of the same medical center",  # Covenant Medical Center - Cooper, Saginaw MI: one emergency room, 320 m away
    "0002254303": "addiction",  # Libertas Green Bay, WI
    "0008498837": "moved to a new building",  # Samaritan Healthcare, WA
    "0006599350": "moved to a new building",  # Prosser Memorial Health, WA
}
# General, children's or women's hospitals with beds, under the name they have now. In when Overture or OpenStreetMap shows
# them there today.
SITES = {
    "0015330904": "Piedmont Augusta Summerville Campus",
    "0001801960": "Lahey Medical Center, Peabody",
    "0025190712": "UCI Health - Lakewood",
    "0001392120": "UC San Diego Health East Campus Medical Center",
    "0044592595": "Inland Valley Hospital",
    "0074693060": "Santa Paula Hospital",
    "0059294158": "UCSF Medical Center at Mission Bay",
    "0019694804": "Kaiser Permanente Richmond Medical Center",
    "0021395356": "Kaiser Permanente Modesto Medical Center",
    "0021891761": "Kaiser Permanente Ontario Medical Center",
    "0192092123": "Kaiser Permanente San Diego Medical Center",
    "0046295020": "Saint Louise Regional Hospital",
    "0037295116": "Regional Medical Center of San Jose",
    "0010386314": "Yavapai Regional Medical Center East",
    "0196785317": "Northwest Medical Center Houghton",
    "0139878738": "Baylor Scott & White Medical Center - Lakeway",
    "0081176109": "Texas Health Hospital Clearfork",
    "0196784917": "UTMB Health Clear Lake Campus Hospital",
    "0051977380": "Memorial Hermann The Woodlands Medical Center",
    "0051577591": "HCA Houston Healthcare Mainland",
    "0000000053": "Lyndon B. Johnson Hospital",
    "0051775501": "CHRISTUS Health Pine Street",
    "0009170605": "Lake Charles Memorial Hospital for Women",
    "0018470737": "Our Lady of the Lake Ascension",
    "0013370056": "Ochsner Medical Center - West Bank",
    "0009672762": "Willow Creek Women's Hospital",
    "0196784943": "Primary Children's Hospital, Lehi",
    "0196785171": "Children's Hospital Colorado, North Campus",
    "0010068022": "Methodist Women's Hospital",
    "0004155912": "Mayo Clinic Health System - Austin",
    "0009998133": "UW Medical Center - Northwest",
    "0175058103": "Sanford Medical Center Fargo",
    "0031534114": "Physicians Regional - Collier Boulevard",
    "0036434987": "Cleveland Clinic Tradition Hospital",
    "0196784566": "Orlando Health Horizon West Hospital",
    "0174932218": "UF Health North",
    "0196784562": "AdventHealth Apopka",
    "0010532701": "AdventHealth Altamonte Springs",
    "0027734110": "NCH North Hospital",
    "0006833407": "HCA Florida JFK North Hospital",
    "0037634609": "Tampa General Hospital Spring Hill",
    "0013038017": "Baptist Memorial Hospital - Collierville",
    "0007237343": "CHI Memorial Hospital Hixson",
    "0011540508": "UK HealthCare Good Samaritan Hospital",
    "0196784119": "Northeast Georgia Medical Center Braselton",
    "0001929621": "AnMed Women's and Children's Hospital",
    "0196784987": "Piedmont Medical Center - Fort Mill",
    "0006728379": "FirstHealth Moore Regional Hospital - Richmond",
    "0004228207": "Atrium Health Mercy",
    "0000000126": "Novant Health Kernersville Medical Center",
    "0002727320": "Annie Penn Hospital",
    "0003127889": "ECU Health Beaufort Hospital",
    "0007435476": "Northport Medical Center",
    "0007335976": "Marshall Medical Center North",
    "0007135758": "Madison Hospital",
    "0000860025": "Glenbrook Hospital",
    "0001060035": "Highland Park Hospital",
    "0000000100": "IU Health University Hospital",
    "0003149120": "Corewell Health Lakeland Hospitals Niles",
    "0196784910": "ProHealth Waukesha Memorial Hospital - Mukwonago",
    "0196784900": "Aurora Medical Center - Mount Pleasant",
    "0196784129": "Mercy Health - Perrysburg Hospital",
    "0009543623": "Mercy Health - St. Anne Hospital",
    "0006365101": "MU Health Care Capital Region Medical Center",
    "0007217105": "UPMC Community Osteopathic",
    "0000519801": "ChristianaCare Wilmington Hospital",
    "0008119111": "Jeanes Hospital",
    "0005619114": "Jefferson Frankford Hospital",
    "0005519114": "Jefferson Bucks Hospital",
    "0028418045": "St. Luke's Hospital - Anderson Campus",
    "0119310038": "NewYork-Presbyterian Lower Manhattan Hospital",
    "0118810032": "NewYork-Presbyterian / Columbia University Irving Medical Center",
    "0120511501": "NYU Langone Hospital - Long Island",
    "0118012601": "MidHudson Regional Hospital",
    "0000901752": "UMass Memorial Health - Marlborough Hospital",
    "0001204005": "MaineHealth Maine Medical Center Biddeford",
    "0011660429": "Advocate South Suburban Hospital",
    "0005261350": "OSF Saint Elizabeth Medical Center - Ottawa",
    "0013338120": "Baptist Memorial Hospital for Women",
    "0188838801": "North Mississippi Medical Center Women's Hospital",
    "0000000130": "Huntsville Hospital for Women & Children",
    # Beside a hospital with another number.
    "0006973104": "OU Health Oklahoma Children's Hospital",
    "0014863104": "SSM Health Cardinal Glennon Children's Hospital",
    "0015610467": "NYC Health + Hospitals/North Central Bronx",
    "0041033136": "UHealth Tower",
    "0196784120": "Children's Healthcare of Atlanta Hughes Spalding Hospital",
    # Under another hospital's number, and until December 2026 nobody had looked. The archive calls some of them closed,
    # special or psychiatric.
    "0005580446": "Middle Park Health - Granby",
    "0002956538": "Lake Region Healthcare",
    "0018216830": "Penn Highlands Clearfield",
    "0011911901": "Stony Brook Eastern Long Island Hospital",
    "0008728086": "Atrium Health Kings Mountain",
    "0155583642": "St. Luke's Meridian Medical Center",
    "0177827006": "Davie Medical Center",
    "0017111213": "Interfaith Medical Center",
    "0021970508": "Lourdes Women's & Children's Hospital",
    "0191245069": "The Christ Hospital - Liberty Township",
    "0196785180": "AdventHealth Winter Garden",
    "0056877488": "OakBend Medical Center - Wharton",
    "0075677479": "OakBend Medical Center - Williams Way",
    "0002661008": "UW Health Belvidere Hospital",
    "0015332127": "Halifax Health Medical Center of Port Orange",
    "0196785103": "Medical City Argyle",
    "0196784852": "Medical City Sachse",
    "0196785092": "Methodist Hospital Landmark",
    "0072990231": "Southern California Hospital at Culver City",
    "0196784317": "Abrazo Surprise Hospital",
    "0000000059": "Mayo Clinic Hospital, Methodist Campus",
    "0003314225": "Sisters of Charity Hospital, St. Joseph Campus",
    "0026133021": "Memorial Regional Hospital South",
    "0000000109": "UPMC Passavant - Cranberry",
    "0000000117": "Lehigh Valley Hospital - 17th Street",
    "0012318102": "St. Luke's Hospital - Sacred Heart Campus",
    "0196785091": "Dell Children's Medical Center North Campus",
    "0005624503": "Virginia Baptist Hospital",
    "0019731602": "SGMC Health Smith Northview",
    "0196784412": "UCHealth Parkview Pueblo West Hospital",
    "0011312309": "Bellevue Woman's Center",
    "0032533880": "Winter Haven Women's Hospital",
    "0005198206": "Providence Regional Medical Center Everett - Pacific Campus",
    # Neighborhood hospitals: an emergency room and 8 to 16 beds.
    "0071472858": "Baptist Neighborhood Hospital - Overlook",
    "0073778154": "Baptist Neighborhood Hospital - Schertz",
    "0071678224": "Baptist Neighborhood Hospital - Zarzamora",
    "0080576063": "Baylor Scott & White Emergency Hospital - Mansfield",
    "0080376248": "Baylor Scott & White Emergency Hospital - Keller",
    "0080676034": "Baylor Scott & White Emergency Hospital - Colleyville",
    "0073075094": "Baylor Scott & White Emergency Hospital - Murphy",
    "0080175087": "Baylor Scott & White Emergency Hospital - Rockwall",
    "0196784162": "Valley Baptist Micro-Hospital Weslaco",
    "0014767220": "Wesley Woodlawn Hospital & ER",
    "0194779934": "The Hospitals of Providence Northeast Campus",
    "0176289139": "St. Rose Dominican Hospital - Blue Diamond",
    "0189989147": "St. Rose Dominican Hospital - West Flamingo",
    "0168089146": "St. Rose Dominican Hospital - Sahara",
    "0169375703": "CHRISTUS Mother Frances Hospital - South Tyler",
    "0076277389": "St. Luke's Health - Springwoods Village Hospital",
    "0196784901": "Froedtert Community Hospital - Mequon",
    "0196784902": "Froedtert Community Hospital - Oak Creek",
    "0196784903": "Froedtert Community Hospital - Pewaukee",
    "0196784897": "Ascension Wisconsin Hospital - Greenfield",
    "0196784121": "Aspirus Plover Hospital",
}
# Hospitals with beds that the archive doesn't have, or has in the wrong place or as another kind. Some are small
# neighborhood hospitals: an emergency room and 6 to 16 beds.
# (number they share, name, state, city, ZIP code, list the point is from, latitude, longitude, and the street if known)
NEW_SITES = [
    ("", "U.S. Naval Hospital Guam", "GU", "Agana Heights", "96910", "archive", 13.47521, 144.73661),
    ("030006", "Tucson Medical Center Rincon", "AZ", "Tucson", "85747", "address", 32.146842, -110.770505),
    ("100022", "Jackson West Medical Center", "FL", "Doral", "33122", "address", 25.799882, -80.323105),
    ("100088", "Baptist Medical Center Clay", "FL", "Fleming Island", "32003", "address", 30.079395, -81.710822),
    ("100006", "Orlando Health Lake Mary Hospital", "FL", "Lake Mary", "32746", "overture", 28.768416, -81.349412),
    ("110034", "Wellstar Columbia County Medical Center", "GA", "Grovetown", "30813", "overture", 33.479661, -82.186745),
    ("170104", "AdventHealth Lenexa City Center", "KS", "Lenexa", "66219", "overture", 38.974248, -94.781605),
    ("180040", "UofL Health - South Hospital", "KY", "Shepherdsville", "40165", "overture", 38.061507, -85.696842),
    ("340130", "Atrium Health Union West", "NC", "Matthews", "28104", "overture", 35.09446, -80.67639),
    ("340071", "Cape Fear Valley Central Harnett Hospital", "NC", "Lillington", "27546", "overture", 35.426187, -78.808253),
    ("340090", "UNC Health Johnston Clayton", "NC", "Clayton", "27520", "overture", 35.631396, -78.503959),
    ("340061", "UNC Hospitals Hillsborough Campus", "NC", "Hillsborough", "27278", "overture", 36.036965, -79.091433),
    ("340014", "Novant Health Clemmons Medical Center", "NC", "Clemmons", "27012", "overture", 36.028374, -80.398016),
    ("360017", "OhioHealth Pickerington Methodist Hospital", "OH", "Pickerington", "43147", "overture", 39.91176, -82.782776),
    ("390067", "UPMC West Shore", "PA", "Mechanicsburg", "17050", "overture", 40.284028, -76.974801),
    ("390049", "St. Luke's Hospital - Allentown Campus", "PA", "Allentown", "18104", "overture", 40.595496, -75.492785),
    ("390133", "Lehigh Valley Hospital - Carbon", "PA", "Lehighton", "18235", "overture", 40.810862, -75.746364),
    ("390133", "Lehigh Valley Hospital - Muhlenberg", "PA", "Bethlehem", "18017", "overture", 40.644833, -75.408133),
    ("670055", "Methodist Hospital Westover Hills", "TX", "San Antonio", "78251", "address", 29.483974, -98.70422),
    ("060022", "UCHealth Memorial Hospital North", "CO", "Colorado Springs", "80920", "overture", 38.96801, -104.75306),
    ("050348", "UCI Health - Irvine", "CA", "Irvine", "92612", "address", 33.663745, -117.855943),
    ("050025", "UC San Diego Health La Jolla - Jacobs Medical Center", "CA", "La Jolla", "92037", "archive", 32.878, -117.2256),
    ("22010F", "VA Boston Healthcare System - West Roxbury", "MA", "West Roxbury", "02132", "archive", 42.27463, -71.1717),
    ("450054", "Baylor Scott & White McLane Children's Medical Center", "TX", "Temple", "76502", "address", 31.072682, -97.37419),
    ("360180", "Cleveland Clinic Mentor Hospital", "OH", "Mentor", "44060", "address", 41.651941, -81.342981),
    ("180088", "Norton West Louisville Hospital", "KY", "Louisville", "40211", "address", 38.246179, -85.799589),
    ("370240", "INTEGRIS Health Community Hospital - Moore", "OK", "Moore", "73160", "overture", 35.306112, -97.490876),
    ("370240", "INTEGRIS Health Community Hospital - Del City", "OK", "Del City", "73115", "overture", 35.449813, -97.42905),
    ("370240", "INTEGRIS Health Community Hospital - OKC West", "OK", "Oklahoma City", "73128", "overture", 35.463254, -97.635869),
    ("390333", "AHN Harmar Neighborhood Hospital", "PA", "Pittsburgh", "15238", "overture", 40.534221, -79.844762),
    ("390333", "AHN Brentwood Neighborhood Hospital", "PA", "Pittsburgh", "15227", "overture", 40.375516, -79.983924),
    ("390333", "AHN McCandless Neighborhood Hospital", "PA", "Pittsburgh", "15237", "overture", 40.568019, -80.025399),
    ("670078", "Baptist Neighborhood Hospital - Westover Hills", "TX", "San Antonio", "78251", "overture", 29.461692, -98.690101),
    ("670078", "Baptist Neighborhood Hospital - Shavano Park", "TX", "San Antonio", "78249", "overture", 29.600343, -98.564922),
    ("670078", "Baptist Neighborhood Hospital - Converse", "TX", "San Antonio", "78244", "overture", 29.48536, -98.347463),
    ("670078", "Baptist Neighborhood Hospital - Kelly", "TX", "San Antonio", "78237", "overture", 29.403035, -98.548352),
    ("670078", "Baptist Neighborhood Hospital - Hausman", "TX", "San Antonio", "78249", "overture", 29.571015, -98.64929),
    ("670107", "Baylor Scott & White Emergency Hospital - Grand Prairie", "TX", "Grand Prairie", "75052", "overture", 32.661061, -97.061091),
    ("150058", "Beacon Granger Hospital", "IN", "Granger", "46530", "overture", 41.733796, -86.150089),
    ("150059", "Riverview Health Westfield Hospital", "IN", "Westfield", "46074", "overture", 40.043443, -86.134204),
    # Not in the archive, or not there, and until December 2026 nobody had looked.
    ("390006", "Geisinger Medical Center Muncy", "PA", "Muncy", "17756", "archive", 41.23993, -76.80798, "255 ROUTE 220 HIGHWAY"),
    ("520098", "UW Health East Madison Hospital", "WI", "Madison", "53718", "overture", 43.15511, -89.30143, "4602 EASTPARK BLVD"),
    ("520160", "ThedaCare Medical Center - Oshkosh", "WI", "Oshkosh", "54902", "overture", 44.01344, -88.54504, "250 W 6TH AVE"),
    ("520160", "ThedaCare Medical Center - Fond du Lac", "WI", "Fond du Lac", "54935", "address", 43.78448, -88.47465, "755 W JOHNSON ST"),
    ("520198", "Aurora Medical Center - Fond du Lac", "WI", "Fond du Lac", "54937", "overture", 43.7819, -88.39842, "210 WISCONSIN AMERICAN DR"),
    ("360112", "Mercy Health - St. Charles Hospital", "OH", "Oregon", "43616", "overture", 41.63392, -83.48437, "2600 NAVARRE AVE"),
    ("190111", "Willis-Knighton Pierremont", "LA", "Shreveport", "71115", "overture", 32.43262, -93.70855, "8001 YOUREE DR"),
    ("190064", "Our Lady of the Lake Children's Hospital", "LA", "Baton Rouge", "70809", "overture", 30.40063, -91.09793, "8300 CONSTANTIN BLVD"),
    ("340032", "CaroMont Regional Medical Center - Belmont", "NC", "Belmont", "28012", "overture", 35.25833, -81.03268, "1000 CAROMONT PKWY"),
    ("340166", "Atrium Health Lake Norman", "NC", "Cornelius", "28031", "overture", 35.457, -80.8704, "1130 TREE OF LIFE LN"),
    ("340114", "UNC Health Rex Holly Springs Hospital", "NC", "Holly Springs", "27540", "overture", 35.64271, -78.83632, "850 S MAIN ST"),
    ("340141", "Novant Health Scotts Hill Medical Center", "NC", "Wilmington", "28411", "overture", 34.31593, -77.76802, "151 SCOTTS HILL MEDICAL DR"),
    ("420105", "McLeod Health Carolina Forest", "SC", "Myrtle Beach", "29579", "overture", 33.75749, -78.85257, "101 MCLEOD HEALTH BLVD"),
    ("100007", "AdventHealth Minneola", "FL", "Minneola", "34715", "overture", 28.6026, -81.71889, "1800 N HANCOCK RD"),
    ("100154", "Baptist Health Doral Hospital", "FL", "Doral", "33178", "overture", 25.82565, -80.35126, "9500 NW 58TH ST"),
    ("010033", "UAB Hospital-Highlands", "AL", "Birmingham", "35205", "overture", 33.49479, -86.80684, "1201 11TH AVE S"),
    ("390133", "Lehigh Valley Hospital - Hecktown Oaks", "PA", "Easton", "18045", "overture", 40.69783, -75.28228, "3780 HECKTOWN RD"),
    ("390430", "Lehigh Valley Hospital - Gilbertsville", "PA", "Gilbertsville", "19525", "address", 40.3092, -75.63186, "1109 GROSSER RD"),
    ("393303", "CHOP King of Prussia Hospital", "PA", "King of Prussia", "19406", "overture", 40.08728, -75.40768, "550 S GODDARD BLVD"),
    ("390056", "Penn Highlands State College", "PA", "State College", "16803", "overture", 40.8161, -77.90217, "239 COLONNADE BLVD"),
    ("390046", "WellSpan Shrewsbury Hospital", "PA", "New Freedom", "17349", "overture", 39.77371, -76.66229, "13515 WOLFE RD"),
    ("520037", "Marshfield Medical Center - Wisconsin Rapids", "WI", "Wisconsin Rapids", "54494", "picture", 44.3866, -89.7982, "440 24TH ST S"),
    ("520037", "Marshfield Medical Center - Stevens Point", "WI", "Stevens Point", "54482", "archive", 44.54293, -89.54425, "4100 STATE HIGHWAY 66"),
    ("", "Aspirus Chippewa Falls Hospital", "WI", "Chippewa Falls", "54729", "overture", 44.92437, -91.3664, "1326 CHIPPEWA CROSSING BLVD"),
    ("100204", "HCA Florida Gainesville Hospital", "FL", "Gainesville", "32608", "overture", 29.6155, -82.3877, "4094 SW 41ST BLVD"),
    ("", "ChristianaCare Hospital, Aston", "PA", "Aston", "19014", "overture", 39.8567, -75.42244, "700 TURNER INDUSTRIAL WAY"),
    ("", "WellSpan Carlisle Hospital", "PA", "Carlisle", "17015", "address", 40.17978, -77.21984),
    ("390027", "Temple Women & Families Hospital", "PA", "Philadelphia", "19124", "overture", 40.01982, -75.09875, "1331 E WYOMING AVE"),
    ("390100", "Lancaster General Health Women & Babies Hospital", "PA", "Lancaster", "17601", "overture", 40.06471, -76.35086, "690 GOOD DR"),
    ("033302", "Phoenix Children's Hospital - Arrowhead Campus", "AZ", "Glendale", "85306", "overture", 33.60955, -112.18264),
    ("243302", "Children's Minnesota - St. Paul", "MN", "Saint Paul", "55102", "overture", 44.94188, -93.10878, "345 SMITH AVE N"),
    ("150082", "Deaconess Gateway Hospital", "IN", "Newburgh", "47630", "overture", 37.97456, -87.4444, "4011 GATEWAY BLVD"),
    ("150005", "Hendricks Regional Health Brownsburg Hospital", "IN", "Brownsburg", "46112", "overture", 39.8442, -86.35772, "5492 N RONALD REAGAN PKWY"),
    ("450018", "UTMB Health League City Campus Hospital", "TX", "League City", "77573", "overture", 29.48115, -95.09857, "2240 GULF FWY S"),
    ("450686", "UMC Health & Wellness Hospital", "TX", "Lubbock", "79424", "archive", 33.49342, -101.92069, "11011 SLIDE RD"),
    ("450869", "DHR Health Brownsville", "TX", "Brownsville", "78526", "archive", 25.97336, -97.51404, "4750 N EXPRESSWAY 77"),
    ("290058", "St. Rose Dominican Hospital - Centennial", "NV", "Las Vegas", "89149", "overture", 36.28222, -115.28803, "6675 N DURANGO DR"),
]

# Private schools of the last surveys (2021, 2023) that have closed since: by the news, their own page or Private School
# Review. Guidepost's owner went bankrupt in June 2025 and about 60 of its schools closed. Of the 37 on the list these six
# are gone (the last two only by Overture's mark), the others are said to be open, or nothing was found.
CLOSED_SCHOOLS = {
    "PA0509211": "The Oxbow School, Napa CA, 2024",
    "P00925649": "St. Matthias Catholic Academy, Ridgewood NY, June 2024",
    "P00516487": "Hayfield Montessori School, Louisville KY, 2024",
    "PA1904160": "Restoring Hope Christian Academy, Hendersonville TN, 2025",
    "PA9503791": "Cedar Grove School, Murfreesboro TN, 2025",
    "PA0507134": "Guidepost Montessori of Aurora, Aurora CO, 2025",
    "PA1303611": "Guidepost Montessori at Aldie, Aldie VA, 2025",
    "PA2190094": "Guidepost Montessori at Las Flores, Rancho Santa Margarita CA, 2025",
    "PA2100390": "Guidepost Montessori at Fort Mason, San Francisco CA, 2024",
    "PA2102618": "Guidepost Montessori at Museum Mile, New York NY",
    "PA2302870": "Guidepost Montessori at Green Hills, Nashville TN",
}
# Assisted living homes of the archived list that have closed.
CLOSED_HOMES = {
    "13445": "The Cohen Home, Johns Creek GA, by the Atlanta Jewish Times",
    "13525": "Tapestry House, 2725 Holcomb Bridge Rd, Alpharetta GA",
    "37678": "Oliver House, Wendell NC",
    "361058": "Lockport Presbyterian Home, Lockport NY: apartments now",
}

# Mobile home parks that are on the archived list and gone. The number is the list's own (OBJECTID).
#
# Paradise, California: the Camp Fire of November 2018 took nearly all of its 36 parks, and six had opened again by
# November 2023 (Associated Press). Five are known and stay: Paradise Mobile Estates, Quail Trails, Edgewood/Sawmill,
# Pine Grove and Sherwood Forest. Whoever finds the sixth, or a later one, takes it out of here.
PARADISE = """9369 9347 9380 9381 9372 9374 9370 9379 9353 9371 9351 9360 9354 9383 9365 9373 9361 9352 9357 9364 9362 9376
    9368 9382 9356 9358 9359 9377"""
GONE_PARKS = {
    **dict.fromkeys(PARADISE.split(), "burned down in 2018, Paradise CA"),
    "11994": "Ranch Estates, 2855 W Indian Hills Rd, Norman OK: empty lanes on satellite pictures",
    "19236": "6149 Crosspointe Dr, Oklahoma City OK: empty lanes on satellite pictures",
    "18191": "Debusk Trailer Park, 622 Croley Dr, Nashville TN: townhouses now",
}
