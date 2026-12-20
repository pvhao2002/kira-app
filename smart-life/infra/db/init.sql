-- Runs once, on an empty data directory, as the bootstrap superuser (POSTGRES_USER=postgres).
-- It hands database smartlife to sl_migrator, which is NOT a superuser. Passwords come from Docker secrets; psql
-- backticks read them so nothing is hard-coded here (tr drops the CR a file written on Windows ends with).
\set migrator_pw `tr -d "\r\n" < /run/secrets/sl_migrator_db_password`
\set app_pw `tr -d "\r\n" < /run/secrets/sl_app_db_password`
\set backup_pw `tr -d "\r\n" < /run/secrets/sl_backup_db_password`

CREATE ROLE sl_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'migrator_pw';
CREATE ROLE sl_app LOGIN PASSWORD :'app_pw';
CREATE ROLE sl_backup LOGIN PASSWORD :'backup_pw';

-- Owner of the database is also owner of schema public (pg_database_owner, PostgreSQL 15+).
ALTER DATABASE smartlife OWNER TO sl_migrator;

-- Extensions that need a superuser; V1__foundation.sql only re-checks them with IF NOT EXISTS.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS btree_gist;

REVOKE ALL ON DATABASE smartlife FROM PUBLIC;
GRANT CONNECT ON DATABASE smartlife TO sl_migrator, sl_app, sl_backup;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO sl_app, sl_backup;

-- Tables Flyway (sl_migrator) creates later: sl_app gets DML only, sl_backup read only.
ALTER DEFAULT PRIVILEGES FOR ROLE sl_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sl_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sl_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO sl_app;
ALTER DEFAULT PRIVILEGES FOR ROLE sl_migrator IN SCHEMA public
  GRANT SELECT ON TABLES TO sl_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE sl_migrator IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO sl_backup;
