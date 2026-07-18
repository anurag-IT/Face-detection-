// Hand-written row types mirroring the SQL in supabase/schema.sql.

export type Role = 'admin' | 'operator';
export type Priority = 'high' | 'medium' | 'low';
export type Gender = 'male' | 'female' | 'other' | 'unknown';

export interface Profile {
  id: string;
  role: Role;
  full_name: string | null;
  org: string | null;
  created_at: string;
}

export interface WatchlistEntry {
  id: string;
  created_by: string;
  name: string;
  crime: string | null;
  fir_number: string | null;
  last_known_location: string | null;
  priority: Priority;
  age: number | null;
  gender: Gender;
  mug_url: string | null;
  created_at: string;
}

export interface FaceSample {
  id: string;
  watchlist_id: string;
  image_url: string | null;
  descriptor: number[]; // float8[] length 128
  created_at: string;
}

export interface Detection {
  id: string;
  watchlist_id: string;
  operator_id: string;
  confidence: number;
  lat: number | null;
  lng: number | null;
  frame_url: string | null;
  camera_label: string | null;
  detected_at: string;
}

// Detection joined with the watchlist person, for the admin feed.
export interface DetectionWithPerson extends Detection {
  watchlist: Pick<
    WatchlistEntry,
    'name' | 'crime' | 'fir_number' | 'priority' | 'mug_url'
  > | null;
}
