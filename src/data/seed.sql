-- Seed data for Slice 1 with relative future dates
-- NOTE: 
-- 1. This seed script assumes a clean/empty database. It uses fixed UUIDs 
--    and relies on ON CONFLICT DO NOTHING with unique keys (email, code). 
--    If records with matching email/code but different UUIDs exist, foreign key 
--    dependencies may fail; therefore, reset the database before seeding.
-- 2. The bcrypt hash below is currently UNCONFIRMED until verified with 
--    bcrypt.compare() once dependencies are installed in the next step.

INSERT INTO users (id, email, password_hash)
VALUES (
    'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    'test@example.com',
    '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'
) ON CONFLICT (email) DO NOTHING;

INSERT INTO courses (id, name, code)
VALUES 
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22', 'Web Development', 'CS101'),
    ('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33', 'Advanced Databases', 'CS202')
ON CONFLICT (code) DO NOTHING;

INSERT INTO study_groups (id, name, course_id, owner_id, max_capacity)
VALUES 
    ('d0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44', 'Node.js Study Hub', 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 10),
    ('e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55', 'PostgreSQL Masters', 'c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a33', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 15)
ON CONFLICT (id) DO NOTHING;

INSERT INTO memberships (id, user_id, group_id, status)
VALUES 
    ('f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a66', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44', 'active'),
    ('10eebc99-9c0b-4ef8-bb6d-6bb9bd380a77', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55', 'active')
ON CONFLICT (id) DO NOTHING;

-- Future meetings relative to current time (NOW()), fully idempotent
INSERT INTO meetings (id, group_id, meeting_at, location)
VALUES 
    ('20eebc99-9c0b-4ef8-bb6d-6bb9bd380a88', 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44', NOW() + INTERVAL '1 day', 'Central Library, Room 402'),
    ('30eebc99-9c0b-4ef8-bb6d-6bb9bd380a99', 'e0eebc99-9c0b-4ef8-bb6d-6bb9bd380a55', NOW() + INTERVAL '3 days', 'Computer Lab 3B'),
    ('40eebc99-9c0b-4ef8-bb6d-6bb9bd380aaa', 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a44', NOW() + INTERVAL '5 days', 'Student Center Lounge')
ON CONFLICT (id) DO NOTHING;
