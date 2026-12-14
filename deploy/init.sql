\set ON_ERROR_STOP on
\getenv app_password APP_PASSWORD
CREATE ROLE jlc LOGIN PASSWORD :'app_password';
GRANT CONNECT ON DATABASE jialichi TO jlc;
GRANT USAGE, CREATE ON SCHEMA public TO jlc;
