"""Writes andover.json from the edges read off the video, in its own pixels (row, left, right). For the film add: '{"sky_change":[0.955,0.9998],"fill_slope":0.07}'"""
import json,sys
k=700/300; X=lambda x:round((x-468)*k,1); Y=lambda y:round((y-26)*k,1)
C=[(-24,604,644),(0,611,644.3),(26,618,644.5),(36,622,645.5),(46,626,646.5),(56,628,647),(66,629.5,647),(76,631.5,647),(86,633,646.5),(96,634,646),(106,635.5,644.5),(116,634.5,642.5),(122,634.5,641),(128,635.3,639),(133,635.9,637.2),(138,636,636.4),(188,633.2,633.5)]
D0=[(-24,628,629),(26,636,637),(96,637,638),(106,622,650),(118,613,654),(130,609,655),(141,609,653),(146,611,649.5),(151,614,647),(156,618,645),(161,620.5,643),(166,623.5,641),(171,626,638.5),(176,630,636.5),(188,630.5,636)] # as seen; the drawn dust thins out toward its edge, so it's given wider
W=lambda y:1.06 if y<150 else 1.06-.02*min(1,(y-150)/25)
D=[(y,(l+r)/2-(r-l)/2*W(y),(l+r)/2+(r-l)/2*W(y)) for y,l,r in D0]
P=[(612,24),(617,36),(621,46),(624,56),(627,76),(629,96),(628,112),(610,124),(598,136),(596,150),(606,163),(616,172),(620,187),(646,187),(650,172),(656,160),(664,148),(666,136),(660,124),(650,112),(651,96),(652,60),(650,24)]
S={"about":"Andover, Kansas, April 29, 2022, City Hall East Camera, 180 s into the film (mean of 5 pictures in a row), looking south-southwest; City of Andover; https://commons.wikimedia.org/wiki/File:Andover_Tornado,_April_29,_2022,_City_Hall_East_Camera.webm; the part from 468, 26 to 768, 194 of the picture 768 pixels wide, enlarged to 700",
"credit":"Andover, Kansas, April 29, 2022. Video: City of Andover, Kansas","how_wrong":"Its size isn't certain, because the film's speed isn't, and a lean toward or away from the camera doesn't show.",
"source":"video","only":"Video: City of Andover, Kansas. It shows one side only; the back is a guess.","photo":"photo.png","fields":"fields.png","fov":32.2,"yaw":-1.69,"pitch":8.3,
"not_sky":[[[X(x),Y(y)] for x,y in P],[[0,Y(173)],[700,Y(173)],[700,392],[0,392]],[[X(740),Y(20)],[X(772),Y(20)],[X(772),Y(37)],[X(740),Y(37)]]],"small":[0,2],"wires":[[[17,262],[17,366],20]],
"m_per_px":1.3,"ground_row":Y(186),"foot_col":X(633.3),
"core":[[Y(y),X(l),X(r)] for y,l,r in C],"sheath":[[Y(y),X(l),X(r)] for y,l,r in D],
"cloud_base_m":470,"dust_m":[[0,30,30],[8,30,30],[16,28,28],[24,26,26],[32,24,24],[42,20,20],[55,16,16],[75,12,12]],
"sheath_thick":0.85,"cloud_white":5.2,"funnel_from":172,"dust_fades":[105,205],"dust_light":[5.2,5.3,6.9],"dust_thick":0.12,"grid":1,"own_cloud_base":.99,"things":0,"fade_m":110,"light":[1.0,.98,1.02],"sun":[130,8],"rain":-30,"denoise":3,"own_contrast":.4,"own_soft":8,"left_fade":0,"film_tint":.6,"far_level":-1.1,"far_smooth":170,"far_clouds":.34,"far_colour":.6,"own_sky_max":.8,"cloud_colour":[1.03,.95,1.02],"fields_light":.11,"zoom":.7,"gap_dark":0,**json.loads(sys.argv[1] if len(sys.argv)>1 else '{}')}
S["not_sky"]=[[[int(round(p)) for p in q] for q in s] for s in S["not_sky"]]; json.dump(S,open('andover.json','w'),indent=1)
