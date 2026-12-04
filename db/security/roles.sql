CREATE ROLE IF NOT EXISTS 'role_candidate';
CREATE ROLE IF NOT EXISTS 'role_employer';
CREATE ROLE IF NOT EXISTS 'role_bi';

GRANT SELECT ON employment_oltp.vw_job_catalog TO 'role_candidate';
GRANT SELECT ON employment_oltp.vw_candidate_gap_report TO 'role_candidate';

GRANT SELECT ON employment_oltp.vw_employer_shortlist TO 'role_employer';
GRANT SELECT ON employment_oltp.vw_application_funnel TO 'role_employer';

GRANT SELECT ON employment_oltp.vw_city_skill_demand TO 'role_bi';
GRANT SELECT ON employment_oltp.vw_application_funnel TO 'role_bi';
GRANT SELECT ON employment_oltp.vw_job_catalog TO 'role_bi';
