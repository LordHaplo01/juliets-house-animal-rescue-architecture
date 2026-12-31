-- How a photo is turned and which part of it matters. The photo itself never changes,
-- so this can be redone at any time. Without a row, the whole photo matters.

CREATE TABLE foster_care.photo_framing (
    photo_id uuid PRIMARY KEY REFERENCES foster_care.update_photo (id),
    -- Quarter turns to the right
    turns    smallint NOT NULL CHECK (turns BETWEEN 0 AND 3),
    -- The chosen area, as parts of the turned photo's width and height
    x        double precision NOT NULL CHECK (x BETWEEN 0 AND 1),
    y        double precision NOT NULL CHECK (y BETWEEN 0 AND 1),
    width    double precision NOT NULL CHECK (width > 0),
    height   double precision NOT NULL CHECK (height > 0),
    CHECK (x + width <= 1.0001 AND y + height <= 1.0001)
);

GRANT SELECT, INSERT ON foster_care.photo_framing TO foster_care_app;
GRANT UPDATE (turns, x, y, width, height) ON foster_care.photo_framing TO foster_care_app;
