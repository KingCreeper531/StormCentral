/**
 * Where the radars in Europe's shared picture stand, by the names its files list them under ("nodes"), to a tenth of a degree.
 * 149 of them are what OPERA's own interface answers for all places (api.meteogate.eu, collections/observations/locations,
 * December 28, 2026, CC BY 4.0). It leaves out those whose scans aren't handed out one by one (the United Kingdom's,
 * Portugal's and Slovenia's); these, and a few that stood still that day, are from OPERA's public table of radars.
 */
// prettier-ignore
const SITES = `
behel:51.1,5.4 bejab:51.2,3.1 bewid:49.9,5.5 chalb:47.3,8.5 chdol:46.4,6.1 chlem:46.0,8.8 chppm:46.4,7.5 chwei:46.8,9.8 czbrd:49.7,13.8 czska:49.5,16.8
deasb:53.6,6.8 deboo:54.0,10.1 dedrs:51.1,13.8 deeis:49.5,12.4 deess:51.4,7.0 defbg:47.9,8.0 defld:51.3,8.8 dehnr:52.5,9.7 deisn:48.2,12.1
demem:48.0,10.2 deneu:50.5,11.1 denhb:50.1,6.5 deoft:50.0,8.7 depro:52.6,13.9 deros:54.2,12.1 detur:48.6,9.8 deumd:52.2,11.2 dkbor:55.1,14.9
dkrom:55.2,8.6 dksam:55.8,10.6 dksin:57.5,10.1 dkste:55.3,12.4 eehar:59.4,24.6 eesur:58.5,25.5 esahr:36.6,-4.7 esatp:42.0,-4.6 esccd:43.2,-8.5
esclg:37.7,-6.3 escll:39.2,-0.3 esftn:38.3,-1.2 esgld:41.4,1.9 esgrm:41.0,-6.5 esnjr:36.8,-2.1 espdg:41.7,-0.6 essft:39.4,-6.3 essls:43.5,-6.3
essse:43.4,-2.8 estjv:40.2,-3.7 fianj:60.9,27.1 fikan:61.8,22.5 fikau:68.4,27.4 fikes:61.9,29.8 fikor:60.1,21.6 fikuo:62.9,27.4 filuo:67.1,26.9
finur:63.8,29.4 fipet:62.3,25.4 fiuta:64.8,26.3 fivih:60.6,24.5 fivim:63.1,23.8 frabb:50.1,1.8 fraja:42.0,8.7 frale:42.1,9.5 frave:50.1,3.8
frbla:47.4,4.8 frbol:44.3,4.8 frbor:44.8,-0.7 frbou:47.1,2.4 frcae:48.9,-0.1 frche:46.7,0.1 frcol:43.2,6.4 frgre:45.1,1.4 frlep:45.3,3.7 frmcl:44.0,2.6
frmom:43.6,-0.6 frmtc:47.4,7.0 frnan:48.7,6.6 frnim:43.8,4.5 frniz:46.1,4.5 fropo:42.9,2.9 frpla:48.5,-4.4 frtou:43.6,1.4 frtra:48.8,2.0
frtre:47.3,-1.7 frtro:48.5,4.3 hrbil:45.9,17.2 hrdeb:44.0,15.4 hrgol:45.0,14.1 hrgra:45.2,18.7 hrpun:45.9,16.0 hrulj:42.9,17.5 hubud:47.4,19.2
huhar:46.2,18.3 hunap:48.0,21.9 hupog:46.7,17.1 husze:46.6,20.4 iedub:53.4,-6.2 isbjo:65.3,-14.1 iskef:64.0,-22.6 isska:66.1,-20.3 ltlau:55.6,22.2
ltvil:54.6,25.1 mtgud:35.9,14.5 nldhl:53.0,4.8 nlhrw:51.8,5.1 noand:69.2,16.0 nober:70.5,29.0 nobml:59.9,5.1 nohas:70.6,22.4 nohfj:61.2,10.5
nohgb:58.4,7.2 nohur:59.6,10.6 norsa:63.7,10.2 norsg:69.2,23.4 norst:67.5,12.1 nosmn:65.2,12.0 plbrz:50.4,20.1 plgdy:54.5,18.3 plgsa:50.5,18.1
plleg:52.4,21.0 plpas:50.9,16.0 plpoz:52.4,16.8 plram:50.1,18.7 plrze:50.1,22.0 plswi:53.8,15.8 pluzr:53.9,21.4 ptfar:37.3,-8.0 ptlis:39.1,-8.4
ptprt:40.8,-8.3 robar:47.0,27.6 robob:46.4,24.2 robuc:44.5,26.1 rocra:44.3,23.9 romed:44.2,28.2 roora:47.1,21.9 rotim:45.8,21.3 seang:56.4,12.8
seatv:58.1,15.9 sebaa:59.6,17.6 sehem:57.3,18.4 sehuv:61.6,16.7 sekaa:56.3,15.6 sekrn:67.7,20.6 selek:60.7,14.9 sella:65.4,21.9 seoer:63.6,18.4
seosd:63.3,14.8 sevax:58.3,12.8 silis:46.1,15.3 sipas:46.1,14.2 skjav:48.3,17.1 skkoj:48.8,21.0 skkub:49.3,19.2 sklaz:48.2,19.3 ukcas:54.5,-6.3
ukche:51.7,-0.5 ukcle:52.4,-2.6 ukcob:51.0,-3.5 ukcyg:52.0,-4.4 ukdea:51.0,-1.7 ukdud:57.4,-2.0 ukham:53.8,-2.3 ukhhd:56.0,-4.2 ukhmy:54.8,-1.5
uking:53.3,-0.6 ukjer:49.2,-2.2 uklew:58.2,-6.2 ukmun:56.2,-3.3 ukpre:50.0,-5.2 ukthu:51.3,0.6`;

export const EUROPE_SITES: ReadonlyMap<string, readonly [lat: number, lon: number]> = new Map(
  SITES.trim()
    .split(/\s+/)
    .map((s) => {
      const [name, at] = s.split(":") as [string, string];
      const [lat, lon] = at.split(",").map(Number) as [number, number];
      return [name, [lat, lon]];
    }),
);
