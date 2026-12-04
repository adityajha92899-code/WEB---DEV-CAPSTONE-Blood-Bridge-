CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role          text NOT NULL CHECK (role IN ('donor','hospital','admin')),
  email         text NOT NULL,
  password_hash text NOT NULL,
  name          text NOT NULL,
  phone         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE donors (
  user_id       uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  blood_group   text NOT NULL CHECK (blood_group IN ('O-','O+','A-','A+','B-','B+','AB-','AB+')),
  sex           text NOT NULL CHECK (sex IN ('female','male')),
  date_of_birth date NOT NULL,
  weight_kg     double precision NOT NULL CHECK (weight_kg > 0 AND weight_kg < 300),
  last_donation date,
  available     boolean NOT NULL DEFAULT true,
  lat           double precision CHECK (lat BETWEEN -90 AND 90),
  lng           double precision CHECK (lng BETWEEN -180 AND 180),
  address       text
);
CREATE INDEX donors_group_idx ON donors (blood_group) WHERE available;

CREATE TABLE hospitals (
  user_id         uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  address         text NOT NULL,
  lat             double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng             double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  registration_no text,
  verified        boolean NOT NULL DEFAULT false
);

CREATE TABLE requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES hospitals(user_id) ON DELETE CASCADE,
  blood_group text NOT NULL CHECK (blood_group IN ('O-','O+','A-','A+','B-','B+','AB-','AB+')),
  units       int  NOT NULL CHECK (units BETWEEN 1 AND 10),
  urgency     text NOT NULL CHECK (urgency IN ('Critical','Urgent','Routine')),
  note        varchar(100) NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Fulfilled','Cancelled')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX requests_status_idx ON requests (status, created_at DESC);
CREATE INDEX requests_hospital_idx ON requests (hospital_id, created_at DESC);

CREATE TABLE responses (
  request_id uuid NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  donor_id   uuid NOT NULL REFERENCES donors(user_id) ON DELETE CASCADE,
  status     text NOT NULL CHECK (status IN ('accepted','declined','donated')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (request_id, donor_id)
);
CREATE INDEX responses_donor_idx ON responses (donor_id);

CREATE SEQUENCE certificate_seq START 1;
CREATE TABLE donations (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id     uuid NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  donor_id       uuid NOT NULL REFERENCES donors(user_id) ON DELETE CASCADE,
  hospital_id    uuid NOT NULL REFERENCES hospitals(user_id) ON DELETE CASCADE,
  donated_at     timestamptz NOT NULL DEFAULT now(),
  certificate_no text NOT NULL UNIQUE
    DEFAULT ('BB-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('certificate_seq')::text, 6, '0')),
  UNIQUE (request_id, donor_id)
);
CREATE INDEX donations_donor_idx ON donations (donor_id, donated_at DESC);

CREATE TABLE notifications (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       text NOT NULL,
  title      text NOT NULL,
  body       text NOT NULL DEFAULT '',
  request_id uuid REFERENCES requests(id) ON DELETE SET NULL,
  emailed    boolean NOT NULL DEFAULT false,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE FUNCTION haversine_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
RETURNS double precision LANGUAGE sql IMMUTABLE AS $$
  SELECT 12742 * asin(least(1, sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  )))
$$;
