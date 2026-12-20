-- Ravenfall starting data: ranks, Bellum Ranger roles, qualifications and the
-- standing small-platoon ORBAT (DESIGN.md §7 and §10). Safe to edit later in
-- the admin console; this only sets up a fresh database.

-- Ranks (75th Ranger Regiment / US Army) ------------------------------------
insert into public.ranks (code, name, grade, sort_order) values
  ('RCT', 'Recruit',                  null,  0),
  ('PVT', 'Private',                  'E-2', 10),
  ('PFC', 'Private First Class',      'E-3', 20),
  ('SPC', 'Specialist',               'E-4', 30),
  ('CPL', 'Corporal',                 'E-4', 40),
  ('SGT', 'Sergeant',                 'E-5', 50),
  ('SSG', 'Staff Sergeant',           'E-6', 60),
  ('SFC', 'Sergeant First Class',     'E-7', 70),
  ('2LT', 'Second Lieutenant',        'O-1', 80),
  ('1LT', 'First Lieutenant',         'O-2', 90);

-- Qualifications ------------------------------------------------------------
insert into public.qualifications (code, name, description) values
  ('RASP', 'Ravenfall Selection',     'Ravenfall Assessment and Selection. Required for promotion from Recruit to Private.'),
  ('AR',   'Automatic Rifleman',      'M249 employment: suppression, talking guns, ammunition and heat management.'),
  ('GRN',  'Grenadier',               'M320 employment: HE, thermobaric and smoke, dead space and arming distance.'),
  ('MED',  'Combat Medic',            'Triage, blood bags, stimulants and depressants, CCP operations, medical net.'),
  ('FTL',  'Fireteam Leader',         'Leading a four-soldier fireteam; B-TAK marking, claymores, reconstitution.'),
  ('SL',   'Squad Leader',            'Leading a rifle squad; reconstitution, construction items, C4, platoon net.'),
  ('PLT',  'Platoon Leadership',      'Platoon command: Patrol Base, ORP, control points, phase lines, OPORDs.'),
  ('MG',   'Machine Gun Crew',        'M240 crew drills: belts, rates of fire, interlocking sectors.'),
  ('HAT',  'Heavy Anti-Tank Crew',    'Carl Gustaf employment: HE and flechette, range estimation, displacement.'),
  ('RSTA', 'Drone Operator',          'Platoon drone operation and reporting.'),
  ('RRC',  'Ranger Reconnaissance',   'Light, fast reconnaissance ahead of the platoon.'),
  ('MORT', 'Mortar Crew',             'M224 fire missions on the command radio.'),
  ('SNOT', 'Sniper / Spotter',        'MRAD, laser range finder and range card drills.');

-- Roles (Bellum Ranger kits) --------------------------------------------------
insert into public.roles (code, name, description, is_leader) values
  ('PL',      'Platoon Leader',          'Platoon command; carries the Patrol Base.',                         true),
  ('PSG',     'Platoon Sergeant',        'Carries the Objective Rally Point (resupply).',                     true),
  ('PMED',    'Platoon Medic',           'Carries the Casualty Collection Point.',                            false),
  ('RSTA',    'Drone Operator',          'Operates the platoon drone.',                                       false),
  ('SL',      'Squad Leader',            'Rifleman kit plus B-TAK marking, construction items and C4.',       true),
  ('FTL',     'Fireteam Leader',         'Rifleman kit plus marking smoke and M18A1 Claymore.',               true),
  ('RFL',     'Rifleman',                'Rifle, sidearm, grenades, smoke, basic medical, cross-load ammo.',  false),
  ('AR',      'Automatic Rifleman',      'M249 belt-fed light machine gun.',                                  false),
  ('GRN',     'Grenadier',               'M320 grenade launcher.',                                            false),
  ('MED',     'Medic',                   'Blood bags, stimulants, depressants; medical net.',                 false),
  ('GTL',     'Gun Team Leader',         'Carbine and extra M240 belts; links belts into the gun.',           true),
  ('MG',      'Machine Gunner',          'M240 medium machine gun.',                                          false),
  ('HTL',     'HAT Team Leader',         'Carl Gustaf rounds and advanced medical supplies.',                 true),
  ('HAT',     'HAT Gunner',              'Carl Gustaf recoilless rifle.',                                     false),
  ('RRC-TL',  'Recon Team Leader',       'Leads the Ranger Reconnaissance team.',                             true),
  ('RRC-GRN', 'Recon Grenadier',         'Recon grenadier with M18A1 Claymore.',                              false),
  ('RRC-AR',  'Recon Automatic Rifleman','Recon automatic rifleman.',                                         false),
  ('RRC-MED', 'Recon Medic',             'Recon medic.',                                                      false),
  ('MTL',     'Mortar Team Leader',      'Takes fire missions on the command radio; directs the gunner.',     true),
  ('MTG',     'Mortar Gunner',           'M224 60 mm mortar.',                                                false),
  ('SPT',     'Spotter',                 'Leads the sniper team; laser range finder.',                        true),
  ('SNP',     'Sniper',                  'MRAD sniper rifle.',                                                false);

-- Which quals each role needs (Rifleman needs none, so Recruits can attend ops).
insert into public.role_requirements (role_id, qualification_id)
select r.id, q.id
  from (values
    ('PL','PLT'), ('PSG','PLT'), ('PMED','MED'), ('RSTA','RSTA'),
    ('SL','SL'), ('FTL','FTL'), ('AR','AR'), ('GRN','GRN'), ('MED','MED'),
    ('GTL','MG'), ('GTL','FTL'), ('MG','MG'), ('HTL','HAT'), ('HTL','MED'), ('HAT','HAT'),
    ('RRC-TL','RRC'), ('RRC-TL','FTL'), ('RRC-GRN','RRC'), ('RRC-GRN','GRN'),
    ('RRC-AR','RRC'), ('RRC-AR','AR'), ('RRC-MED','RRC'), ('RRC-MED','MED'),
    ('MTL','MORT'), ('MTG','MORT'), ('SPT','SNOT'), ('SNP','SNOT')
  ) as v(role_code, qual_code)
  join public.roles r on r.code = v.role_code
  join public.qualifications q on q.code = v.qual_code;

-- Which quals each rank needs before promotion.
insert into public.rank_requirements (rank_id, qualification_id)
select k.id, q.id
  from (values ('PVT','RASP'), ('SGT','FTL'), ('SSG','SL'),
               ('SFC','PLT'), ('2LT','PLT'), ('1LT','PLT')) as v(rank_code, qual_code)
  join public.ranks k on k.code = v.rank_code
  join public.qualifications q on q.code = v.qual_code;

-- Standing ORBAT: Platoon HQ + rifle squads 1-1 and 1-2 -------------------
do $$
declare
  v_plt   smallint;
  v_unit  smallint;
  v_sq    smallint;
  v_sq_no int;
  v_ft    text;
  v_i     int;
  v_role  text;
begin
  insert into public.units (name, callsign, kind, sort_order)
  values ('Ravenfall Platoon', null, 'platoon', 0) returning id into v_plt;

  insert into public.units (parent_id, name, callsign, kind, sort_order)
  values (v_plt, 'Platoon HQ', null, 'hq', 0) returning id into v_unit;

  v_i := 0;
  foreach v_role in array array['PL','PSG','PMED','RSTA'] loop
    insert into public.slots (unit_id, role_id, sort_order)
    select v_unit, id, v_i from public.roles where code = v_role;
    v_i := v_i + 1;
  end loop;

  for v_sq_no in 1..2 loop
    insert into public.units (parent_id, name, callsign, kind, sort_order)
    values (v_plt, format('1-%s Rifle Squad', v_sq_no), format('1-%s', v_sq_no), 'squad', v_sq_no)
    returning id into v_sq;

    insert into public.slots (unit_id, role_id, sort_order)
    select v_sq, id, 0 from public.roles where code = 'SL';

    foreach v_ft in array array['Alpha','Bravo'] loop
      insert into public.units (parent_id, name, callsign, kind, sort_order)
      values (v_sq, v_ft, null, 'fireteam', case v_ft when 'Alpha' then 1 else 2 end)
      returning id into v_unit;

      v_i := 0;
      foreach v_role in array case v_ft
          when 'Alpha' then array['FTL','AR','GRN','MED']
          else              array['FTL','AR','GRN','RFL'] end
      loop
        insert into public.slots (unit_id, role_id, sort_order)
        select v_unit, id, v_i from public.roles where code = v_role;
        v_i := v_i + 1;
      end loop;
    end loop;
  end loop;
end $$;

-- Starter awards (edit or replace in the console). Ribbons are drawn from
-- the colour stripes, left to right.
insert into public.awards (name, description, precedence, ribbon_colors) values
  ('Raven''s Cross',          'Exceptional valour or decisive action that changed the outcome of an operation.', 10, '{#0a0a0b,#c8102e,#ededed,#c8102e,#0a0a0b}'),
  ('Leadership Commendation', 'Sustained, outstanding leadership of a fireteam, squad or platoon.',                20, '{#c8102e,#d4a017,#c8102e}'),
  ('Combat Medic Badge',      'Kept the unit in the fight: outstanding casualty care under fire.',                 30, '{#ededed,#c8102e,#ededed,#c8102e,#ededed}'),
  ('Instructor Ribbon',       'Ran training that qualified other members.',                                        40, '{#1f4e79,#ededed,#1f4e79}'),
  ('Recruiter Ribbon',        'Brought in members who completed selection.',                                        50, '{#2a2a2e,#d4a017,#2a2a2e}'),
  ('Ravenfall Service Ribbon','Awarded on completing selection (RASP).',                                           90, '{#0a0a0b,#6b0f1a,#c8102e,#6b0f1a,#0a0a0b}');
