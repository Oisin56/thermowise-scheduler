-- ===========================================================================
-- TEMPORARY SAMPLE DATA — for testing only
-- ===========================================================================
-- 25 jobs already "in the system" (varied wait times, job types, statuses)
-- + 5 emails waiting in the Inbox for review (drafts, status 'received').
--
-- HOW TO ADD: Supabase → SQL Editor → New query → paste all of this → Run.
-- (Run migration 002 first if you haven't — this uses the multi-house columns.)
--
-- HOW TO DELETE later (paste + Run):
--     delete from job_events where job_id in
--       (select id from jobs where raw_message like '%[SAMPLE DATA]%');
--     delete from jobs where raw_message like '%[SAMPLE DATA]%';
--
-- Every sample row is tagged with "[SAMPLE DATA]" in raw_message, and that
-- field is never changed by the app's edit form, so the delete above always
-- catches them — even jobs you approve or edit during testing.
-- ===========================================================================

-- ---- 25 jobs on the board (approved / scheduled / confirmed / done / lost) ----
insert into jobs
  (contractor, job_ref, homeowner_name, homeowner_phone, address_text, eircode,
   lat, lng, job_type, house_count, attic_sqm, walls_sqm, area_sqm, est_hours,
   status, confirm_with, priority_flag, received_at, scheduled_date,
   confirmed_at, completed_at, raw_message)
values
  ('EnergyFirst OSS','EF-2417','M. Ryan','087 234 1111','Clontarf Rd, Tullamore, Co. Offaly','R35 XY12',53.274,-7.493,'attic',1,95,null,95,2.9,'approved','homeowner',true, now()-interval '49 days', null, null, null, 'Attic top-up allocation. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0881','P. O''Brien','086 555 2222','Dublin Rd, Nenagh, Co. Tipperary','E45 AB34',52.862,-8.197,'both',1,90,140,230,9.1,'approved','homeowner',false, now()-interval '44 days', null, null, null, 'Cavity + attic. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2440','S. Walsh','085 111 3333','Kilminchy, Portlaoise, Co. Laois','R32 CD56',53.034,-7.298,'walls',1,null,110,110,5.15,'approved','homeowner',false, now()-interval '26 days', null, null, null, 'Cavity wall pump. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-559','A. Kennedy','083 999 4444','Retreat Rd, Athlone, Co. Westmeath','N37 EF78',53.424,-7.940,'attic',1,80,null,80,2.5,'approved','homeowner',false, now()-interval '19 days', null, null, null, 'Attic insulation. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0902','D. Maher','089 222 5555','Birr Rd, Roscrea, Co. Tipperary','E53 GH90',52.956,-7.799,'attic',1,70,null,70,2.25,'approved','homeowner',false, now()-interval '9 days', null, null, null, 'Attic. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2451','C. Lonergan','087 777 6666','Castlecomer Rd, Kilkenny','R95 JK12',52.654,-7.252,'walls',1,null,120,120,5.55,'approved','homeowner',false, now()-interval '6 days', null, null, null, 'Walls. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-571','N. Power','086 333 7777','Lynn Rd, Mullingar, Co. Westmeath','N91 LM34',53.526,-7.338,'both',1,120,150,270,10.25,'scheduled','homeowner',false, now()-interval '12 days', (CURRENT_DATE + 2), null, null, 'Attic + walls. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0910','B. Quirke','085 444 8888','Sallins Rd, Naas, Co. Kildare','W91 NP56',53.219,-6.660,'attic',1,88,null,88,2.7,'confirmed','homeowner',false, now()-interval '15 days', (CURRENT_DATE + 3), now()-interval '1 day', null, 'Attic. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2460','T. Hogan','087 121 3434','Bansha Rd, Tipperary Town, Co. Tipperary','E34 QR78',52.473,-8.160,'attic_storage',1,100,null,100,3.0,'approved','homeowner',false, now()-interval '33 days', null, null, null, 'Attic with storage area retained. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0930',null,null,'Canal View housing scheme, Portarlington, Co. Laois','R32 XH77',53.163,-7.190,'new_build',3,300,210,510,24,'approved','contractor',true, now()-interval '21 days', null, null, null, 'New build - 3 units. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-580','G. Molloy','083 565 7878','Main St, Ferbane, Co. Offaly','R42 K2W8',53.267,-7.828,'attic',1,65,null,65,2.1,'approved','homeowner',false, now()-interval '58 days', null, null, null, 'Attic. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2470','H. Egan','086 787 9090','Ballycumber Rd, Clara, Co. Offaly','R35 TT21',53.340,-7.616,'walls',1,null,130,130,5.95,'approved','homeowner',false, now()-interval '40 days', null, null, null, 'Walls. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0941','R. Fox','085 909 1212','JKL St, Edenderry, Co. Offaly','R45 UU32',53.343,-7.048,'both',1,85,95,180,7.2,'approved','homeowner',false, now()-interval '7 days', null, null, null, 'Attic + walls. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2475','J. Coughlan','087 232 3434','Cuba Ave, Banagher, Co. Offaly','R42 VV43',53.189,-7.987,'attic',1,75,null,75,2.4,'approved','homeowner',true, now()-interval '63 days', null, null, null, 'Attic - long waiting. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-588','F. Delaney','083 454 5656','Slievenamon Rd, Thurles, Co. Tipperary','E41 WW54',52.681,-7.805,'walls',1,null,140,140,6.35,'scheduled','homeowner',false, now()-interval '30 days', (CURRENT_DATE + 5), null, null, 'Walls. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0955','E. Grady','086 676 7878','Cabra Rd, Templemore, Co. Tipperary','E41 XX65',52.792,-7.837,'attic',1,90,null,90,2.75,'done','homeowner',false, now()-interval '38 days', (CURRENT_DATE - 6), null, now()-interval '4 days', 'Attic - completed. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2480',null,null,'Riverside Manor, Mountmellick, Co. Laois','R32 YY76',53.115,-7.323,'new_build',5,500,400,900,40,'approved','contractor',false, now()-interval '18 days', null, null, null, 'New build - 5 units. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-592','S. Nolan','085 898 9090','Ballacolla Rd, Abbeyleix, Co. Laois','R32 ZZ87',52.916,-7.348,'attic_storage',1,110,null,110,3.25,'approved','homeowner',false, now()-interval '47 days', null, null, null, 'Attic with storage. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0960','L. Kavanagh','086 010 1212','Battery Rd, Longford, Co. Longford','N39 AB98',53.727,-7.795,'both',1,100,120,220,8.55,'scheduled','homeowner',false, now()-interval '11 days', (CURRENT_DATE + 7), null, null, 'Attic + walls. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2490','D. Byrne','087 343 4545','Tullow St, Carlow','R93 BC09',52.836,-6.926,'walls',1,null,150,150,6.75,'confirmed','homeowner',false, now()-interval '22 days', (CURRENT_DATE + 4), now()-interval '1 day', null, 'Walls. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-599','M. Whelan','083 121 2323','Woodstock St, Athy, Co. Kildare','R14 CD10',52.992,-6.983,'attic',1,82,null,82,2.55,'done','homeowner',false, now()-interval '34 days', (CURRENT_DATE - 9), null, now()-interval '7 days', 'Attic - completed. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0972','K. Doyle','086 434 5656','Ballymany, Newbridge, Co. Kildare','W12 DE21',53.181,-6.800,'attic',1,95,null,95,2.9,'approved','homeowner',true, now()-interval '70 days', null, null, null, 'Attic - oldest job. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2495','A. Flynn','087 545 6767','Circular Rd, Roscommon Town, Co. Roscommon','F42 EF32',53.628,-8.189,'both',1,110,130,240,9.2,'scheduled','homeowner',false, now()-interval '27 days', (CURRENT_DATE + 9), null, null, 'Attic + walls. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-605','B. Gaffney','085 656 7878','Society St, Ballinasloe, Co. Galway','H53 FG43',53.329,-8.226,'attic',1,78,null,78,2.45,'confirmed','homeowner',false, now()-interval '35 days', (CURRENT_DATE + 6), now()-interval '2 days', null, 'Attic. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-0980','C. Naughton','086 767 8989','Palmerstown, Portumna, Co. Galway','H53 GH54',53.091,-8.221,'walls',1,null,100,100,4.75,'lost','homeowner',false, now()-interval '52 days', null, null, null, 'Walls - lost, homeowner cancelled. [SAMPLE DATA]');

-- ---- 5 emails waiting in the Inbox for review (drafts, status 'received') ----
insert into jobs
  (contractor, job_ref, homeowner_name, homeowner_phone, address_text, eircode,
   job_type, house_count, attic_sqm, walls_sqm, area_sqm,
   status, confirm_with, received_at, raw_message)
values
  ('EnergyFirst OSS','EF-2501','K. Brennan','087 100 2001','Main St, Cloghan, Co. Offaly','R42 AB11','attic',1,100,null,100,'received','homeowner', now()-interval '2 days',
   'From: dispatch@energyfirst.ie
Subject: New job allocation EF-2501

Hi Thermowise, new attic job. Homeowner Kevin Brennan, Main St, Cloghan, Co. Offaly, R42 AB11. Phone 087 100 2001. Attic approx 100 sqm, 300mm top-up. Please schedule within 3 weeks. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-1001','L. Dunne','086 200 3002','Church Rd, Shinrone, Co. Offaly','R42 CD22','both',1,85,110,195,'received','homeowner', now()-interval '1 days',
   'From: ops@greenhomeretrofit.ie
Subject: GH-1001 cavity + attic Shinrone

Job GH-1001. Combined cavity wall pump and attic. Client Laura Dunne, Church Rd, Shinrone, Co. Offaly, R42 CD22, 086 200 3002. Walls approx 110 m2, attic 85 m2. [SAMPLE DATA]'),
  ('RetroFit Direct','RD-701',null,null,'Rathdowney housing scheme, Co. Laois','R32 EE33','new_build',8,640,520,1160,'received','contractor', now()-interval '4 days',
   'From: allocations@retrofitdirect.ie
Subject: RD-701 new build estate Rathdowney (8 units)

Lads, big one - 8 unit new build scheme in Rathdowney, Co. Laois, R32 EE33. Attic approx 80 m2 each (640 total), cavity walls approx 65 m2 each (520 total). Site contact only, no individual homeowners yet. [SAMPLE DATA]'),
  ('EnergyFirst OSS','EF-2510','M. Carroll','085 300 4003','The Green, Durrow, Co. Laois','R32 FF44','walls',1,null,125,125,'received','homeowner', now()-interval '6 hours',
   'From: dispatch@energyfirst.ie
Subject: EF-2510 cavity walls Durrow

New cavity wall job. Michael Carroll, The Green, Durrow, Co. Laois, R32 FF44, 085 300 4003. Approx 125 m2 walls. Access weekdays. [SAMPLE DATA]'),
  ('GreenHome Retrofit','GH-1010','P. Guinan','089 400 5004','Kinnitty village, Co. Offaly','R42 GG55','attic_storage',1,115,null,115,'received','homeowner', now()-interval '3 days',
   'From: ops@greenhomeretrofit.ie
Subject: GH-1010 attic (keep storage) Kinnitty

Attic job, homeowner wants to keep a floored storage area. Patrick Guinan, Kinnitty village, Co. Offaly, R42 GG55, 089 400 5004. Attic approx 115 m2. [SAMPLE DATA]');
