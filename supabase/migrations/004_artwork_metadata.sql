-- Add metadata columns to artworks table for artistic preference analysis
-- This migration adds rich metadata to enable survey-based preference reports

-- Art movement/style (can have multiple, stored as JSONB array)
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS art_movement text[];

-- Time period
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS time_period text;

-- Genre/Subject matter
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS genre text;

-- Subject tags (flexible array for various subjects)
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS subject_tags text[];

-- Color palette attributes (stored as JSONB for flexibility)
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS color_palette jsonb;
-- Expected structure:
-- {
--   "temperature": "warm" | "cool" | "neutral" | "mixed",
--   "saturation": "vibrant" | "muted" | "monochromatic",
--   "brightness": "light" | "dark" | "high-contrast",
--   "dominantColors": ["blue", "gold", ...]
-- }

-- Composition complexity
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS complexity text;

-- How representational vs abstract
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS representational_level text;

-- Emotional mood/tone (can have multiple)
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS mood text[];

-- Medium used
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS medium text;

-- Brushwork style
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS brushwork text;

-- Year created (if known)
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS year_created integer;

-- Flag indicating if metadata was AI-analyzed
ALTER TABLE artworks ADD COLUMN IF NOT EXISTS metadata_analyzed boolean DEFAULT false;

-- Add indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_artworks_art_movement ON artworks USING GIN (art_movement);
CREATE INDEX IF NOT EXISTS idx_artworks_genre ON artworks(genre);
CREATE INDEX IF NOT EXISTS idx_artworks_time_period ON artworks(time_period);
CREATE INDEX IF NOT EXISTS idx_artworks_mood ON artworks USING GIN (mood);
CREATE INDEX IF NOT EXISTS idx_artworks_complexity ON artworks(complexity);

-- Add comments for documentation
COMMENT ON COLUMN artworks.art_movement IS 'Art movements/styles (e.g., Impressionism, Baroque)';
COMMENT ON COLUMN artworks.time_period IS 'Historical era (e.g., 19th Century, Renaissance)';
COMMENT ON COLUMN artworks.genre IS 'Subject category (e.g., Portrait, Landscape, Still Life)';
COMMENT ON COLUMN artworks.subject_tags IS 'Specific subject matter tags';
COMMENT ON COLUMN artworks.color_palette IS 'Color attributes: temperature, saturation, brightness, dominant colors';
COMMENT ON COLUMN artworks.complexity IS 'Visual complexity: simple, moderate, complex';
COMMENT ON COLUMN artworks.representational_level IS 'Abstraction level: photorealistic to abstract';
COMMENT ON COLUMN artworks.mood IS 'Emotional tone (e.g., serene, dramatic, melancholic)';
COMMENT ON COLUMN artworks.medium IS 'Artistic medium (e.g., Oil on canvas, Watercolor)';
COMMENT ON COLUMN artworks.brushwork IS 'Brushwork style: smooth, visible, impasto, flat, gestural';
COMMENT ON COLUMN artworks.year_created IS 'Year the artwork was created';
COMMENT ON COLUMN artworks.metadata_analyzed IS 'Whether AI analysis has been performed';
